// İT laboratoriyası — IP telefonların SIP qeydiyyatı (REGISTER) və avtomatik sazlanması (DHCP opsiya 150/66).
// Qeydiyyat TÖRƏMƏ vəziyyətdir: dünyanın hər dəyişikliyindən sonra yenidən hesablanır (real telefon da dövri
// olaraq yenidən qeydiyyatdan keçir) — kabel çıxarılsa telefon «Xidmət yoxdur» göstərir, taxılsa özü bərpa olur.
import {eng, primaryPort, isIp, isApipa, resolveName, deliveredTo, mediaState, dhcpAcquire, findByIp, leaseOptions} from "./pc_net.js";
import {isPowered, poeSource} from "./voice_poe.js";
import {pbxCfg, pbxRuntime, pbxList} from "./voice_pbx.js";

export const phoneList = lab => Object.values(lab.world.devices).filter(d => d.kind === "phone");

export function phoneRuntime(phone) {
    const rt = phone.voice && typeof phone.voice === "object" ? phone.voice : (phone.voice = {});
    rt.reg ??= {state: "none", reason: "", detail: ""};
    rt.history ??= [];
    rt.missed ??= 0;
    return rt;
}

/** Telefonun işlətdiyi SIP server: əl ilə yazılan, yoxdursa DHCP-nin verdiyi (opsiya 150, sonra 66). */
export function sipServer(lab, phone) {
    const manual = String(phone.cfg?.sip?.server || "").trim();
    if (manual) return {server: manual, source: "manual"};
    const port = primaryPort(phone);
    const opts = port?.l3?.dhcp && port.l3.ip ? leaseOptions(lab, port, null) : {};
    const auto = opts["150"] ?? opts[150] ?? opts["66"] ?? opts[66] ?? opts.tftp ?? opts.sip ?? "";
    const value = String(Array.isArray(auto) ? auto[0] || "" : auto).trim();
    return value ? {server: value, source: "dhcp"} : {server: "", source: ""};
}

export function phoneNet(lab, phone) {
    const port = primaryPort(phone);
    const l3 = port?.l3 || {ip: "", mask: 0, dhcp: true};
    return {port, ip: l3.ip || "", prefix: l3.mask || 0, dhcp: !!l3.dhcp, gateway: phone.cfg?.gateway || "", link: port ? mediaState(lab, phone, port).up : false,
        vlan: phone.cfg?.voiceVlan ?? null};
}

const FAIL = {
    "power-off": "Telefon sönülüdür — PoE qidası yoxdur.",
    "link-down": "Şəbəkə bağlantısı yoxdur (kabel / port).",
    "no-ip": "Telefonun IP ünvanı yoxdur — DHCP cavab vermir və ya statik ünvan yazılmayıb.",
    "no-server": "SIP server (ATS) ünvanı məlum deyil — DHCP opsiya 150 gəlməyib, əl ilə də yazılmayıb.",
    "no-ext": "Telefonda daxili nömrə yazılmayıb.",
    "dns-fail": "SIP serverin adı IP ünvana çevrilmədi.",
    "unreachable": "ATS-ə çatmaq olmur (UDP 5060).",
    "not-pbx": "Bu ünvanda ATS yoxdur — SIP server ünvanını yoxlayın.",
    "service-down": "ATS-də SIP xidməti işləmir.",
    "no-such-ext": "ATS-də belə daxili nömrə yoxdur (404 Not Found).",
    "bad-secret": "SIP parolu yanlışdır (403 Forbidden).",
    "ext-in-use": "Bu daxili nömrə artıq başqa telefonda qeydiyyatdadır.",
    "no-engine": "Şəbəkə mühərriki qoşulmayıb.",
};
const fail = (reason, extra = "") => ({ok: false, reason, detail: FAIL[reason] + (extra ? " " + extra : "")});

/** Bir telefonun qeydiyyat cəhdi. `claimed` — Map("pbxId:ext" → phoneId), artıq tutulmuş nömrələr. */
export function evaluate(lab, phone, claimed = new Map()) {
    if (!isPowered(lab, phone)) return fail("power-off", poeSource(lab, phone).detail);
    const net = phoneNet(lab, phone);
    if (!net.link) return fail("link-down");
    if (!isIp(net.ip) || isApipa(net.ip)) return fail("no-ip");
    const {server, source} = sipServer(lab, phone);
    if (!server) return fail("no-server");
    const ext = String(phone.cfg?.sip?.ext || "").trim();
    if (!ext) return fail("no-ext");
    const name = resolveName(lab, phone.id, server);
    if (!name.ok) return fail("dns-fail");
    const res = eng(lab, "udp", phone.id, name.ip, 5060, {quiet: true});
    if (!res) return fail("no-engine");
    if (!res.ok && res.reason !== "service-down") return {...fail("unreachable", res.detail || ""), net: res.reason};
    const pbx = deliveredTo(lab, res, name.ip) || findByIp(lab, name.ip);
    if (!pbx || pbx.kind !== "pbx") return fail("not-pbx");
    if (!res.ok || (pbx.services || []).some(sv => sv.name === "sip" && sv.up === false)) return fail("service-down");
    const cfg = pbxCfg(pbx);
    const entry = cfg.extensions.find(e => e.num === ext);
    if (!entry) return {...fail("no-such-ext"), pbx: pbx.id};
    if (entry.secret !== String(phone.cfg?.sip?.secret ?? "")) return {...fail("bad-secret"), pbx: pbx.id};
    const holder = claimed.get(`${pbx.id}:${ext}`);
    if (holder && holder !== phone.id) return {...fail("ext-in-use"), pbx: pbx.id};
    return {ok: true, reason: "ok", detail: `Qeydiyyatdan keçdi: ${ext} (${entry.name}).`, pbx: pbx.id, ext, name: entry.name, server: name.ip, source, ip: net.ip};
}

/** Telefon açılanda: DHCP ilə ünvan (və opsiya 150) almağa çalışır. */
export function bootPhone(lab, phone, {force = false} = {}) {
    if (!isPowered(lab, phone)) return {ok: false, reason: "power-off"};
    const port = primaryPort(phone);
    if (!port?.l3?.dhcp) return {ok: true, reason: "static"};
    if (!mediaState(lab, phone, port).up) return {ok: false, reason: "link-down"};
    if (!force && port.l3.ip) return {ok: true, reason: "has-ip"};
    return dhcpAcquire(lab, phone, port, {apipa: false});
}

/** Bütün telefonların qeydiyyatını yenidən hesablayır; dəyişiklik varsa jurnal yazır. → dəyişdimi */
export function syncRegistrations(lab) {
    const phones = phoneList(lab);
    const order = [...phones].sort((a, b) => {
        const ra = phoneRuntime(a).reg, rb = phoneRuntime(b).reg;
        const wa = ra.state === "registered" ? 0 : 1, wb = rb.state === "registered" ? 0 : 1;
        return wa - wb || (ra.at ?? 0) - (rb.at ?? 0) || a.id.localeCompare(b.id);
    });
    const claimed = new Map();
    const perPbx = new Map(pbxList(lab).map(p => [p.id, {}]));
    let changed = false;
    for (const phone of order) {
        const rt = phoneRuntime(phone);
        const was = rt.reg;
        const res = evaluate(lab, phone, claimed);
        if (res.ok) {
            claimed.set(`${res.pbx}:${res.ext}`, phone.id);
            const same = was.state === "registered" && was.pbx === res.pbx && was.ext === res.ext;
            rt.reg = {state: "registered", reason: "ok", detail: res.detail, pbx: res.pbx, ext: res.ext, name: res.name, server: res.server, source: res.source,
                at: same ? was.at : lab.world.clock};
            (perPbx.get(res.pbx) || {})[res.ext] = {phone: phone.id, ip: res.ip, at: rt.reg.at};
            if (!same) { changed = true; lab.log(`${phone.name}: ATS-də qeydiyyatdan keçdi — daxili ${res.ext}.`, {dev: phone.id}); }
        } else {
            const state = res.reason === "power-off" ? "off" : ["no-server", "no-ext"].includes(res.reason) ? "none" : "failed";
            if (was.state === "registered") { changed = true; lab.log(`${phone.name}: qeydiyyat itdi — ${res.detail}`, {dev: phone.id, level: "warn"}); }
            else if (was.reason !== res.reason) changed = true;
            rt.reg = {state, reason: res.reason, detail: res.detail, pbx: res.pbx || null, ext: String(phone.cfg?.sip?.ext || "")};
        }
    }
    for (const pbx of pbxList(lab)) pbxRuntime(pbx).regs = perPbx.get(pbx.id) || {};
    return changed;
}

/** Telefonun aid olduğu ATS (qeydiyyatdadırsa). */
export function pbxOf(lab, phone) {
    const reg = phoneRuntime(phone).reg;
    return reg.state === "registered" ? lab.dev(reg.pbx) : null;
}

export function extName(pbx, ext) {
    return pbxCfg(pbx).extensions.find(e => e.num === ext)?.name || "";
}
