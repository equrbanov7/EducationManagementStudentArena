// İT laboratoriyası · «Yekun layihə» — mərhələ yoxlamaları (scenario.fns). Hər funksiya {ok, detail, items} qaytarır:
// items «Niyə alınmır?» pəncərəsində sətir-sətir göstərilir, detail isə ilk uğursuz şərtin AZ izahıdır.
// Yoxlamalar mümkün qədər funksionaldır (ping / tcp / dns / brauzer / zəng); konfiqa yalnız «nə» tələb olunanda baxılır
// (VLAN adı, port rejimi). DHCP-nin harada işlədiyi (nüvə və ya Linux server + relay) yoxlamaya təsir etmir.
import * as D from "./it_campus_data.js";

const nameOf = (lab, id) => lab.dev(id)?.name || id;
const item = (ok, text, detail) => ({ok: !!ok, text, detail: ok ? "" : detail});
export function verdict(items) {
    const bad = items.find(i => !i.ok);
    return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, detail: "", items};
}
const in24 = (ip, gw) => !!ip && String(ip).split(".").slice(0, 3).join(".") === gw.split(".").slice(0, 3).join(".");

function ping(lab, from, to, want = true) {
    const r = lab.engine.ping(from, to, {count: 1, quiet: true});
    const label = `${nameOf(lab, from)} → ${nameOf(lab, to)}`;
    return want ? {...item(r.ok, `ping ${label}`, `${label}: ${r.detail || "cavab yoxdur"}`), ping: {from, to}}
        : item(!r.ok, `${label} BAĞLI olmalıdır`, `${label}: ping çatır — bu trafik bağlanmalıdır.`);
}
function tcp(lab, from, to, port, want = true, what = "") {
    const r = lab.engine.tcp(from, to, port, {quiet: true});
    const label = `${nameOf(lab, from)} → ${to}:${port}${what ? ` (${what})` : ""}`;
    return want ? item(r.ok, `${label} açıqdır`, `${label}: ${r.detail || "bağlantı qurulmur"}`)
        : item(!r.ok, `${label} BAĞLIDIR`, `${label}: bağlantı qurulur — bu port buradan bağlı olmalıdır.`);
}
function http(lab, from, url, expect) {
    const r = lab.checks.run({type: "http", from, url, expect});
    return item(r.ok, `${nameOf(lab, from)}: brauzerdə ${url}`, `${nameOf(lab, from)} → ${url}: ${r.detail}`);
}
const run = (lab, check, text) => { const r = lab.checks.run(check); return item(r.ok, text, r.detail || text); };

/** Passiv keçidlərdən (patch panel) keçib cihaz portunun taxıldığı kommutator portunu tapır. */
export function switchPortOf(lab, devId, portId) {
    let cur = {dev: devId, port: portId};
    for (let i = 0; i < 6; i++) {
        const peer = lab.peer(cur);
        if (!peer) return null;
        if (peer.dev.kind !== "patchpanel" && peer.dev.kind !== "wallport") return peer;
        const id = String(peer.port.id), twin = /^R\d+$/.test(id) ? id.slice(1) : `R${id}`;
        cur = {dev: peer.dev.id, port: twin};
    }
    return null;
}
function portVlan(lab, devId, portId, vlan, what) {
    const sp = switchPortOf(lab, devId, portId), who = nameOf(lab, devId);
    if (!sp || !["switch", "l3switch"].includes(sp.dev.kind)) return item(false, `${who}: kommutator portu`, `${who}: kabeli heç bir kommutatora çatmır — patch paneldə ön portdan kommutatora patch kabel taxılıbmı?`);
    const l2 = sp.port.l2, where = `${sp.dev.name} ${sp.port.id}`;
    let detail = "";
    if (!l2) detail = `${where} (${who}): marşrutlanan portdur — ${what} üçün access port lazımdır.`;
    else if (l2.mode !== "access") detail = `${where} (${who}): rejim «${l2.mode}» — son cihaz portu access olmalıdır.`;
    else if (Number(l2.vlan) !== vlan) detail = `${where} (${who}): VLAN ${l2.vlan}, olmalıdır VLAN ${vlan} (${D.VLANS[vlan]}).`;
    return item(!detail, `${who} → ${where}: VLAN ${vlan}`, detail);
}
const carries = (l2, ids) => l2?.mode === "trunk" && (l2.allowed === "all" || ids.every(id => [].concat(l2.allowed || []).map(Number).includes(id)));

// ── M6: running ↔ startup müqayisəsi (NOS-un write memory görüntüsü ilə eyni açarlar) ──
const OWNED = ["hostname", "vlans", "svis", "subifs", "ipRouting", "routes", "gateway", "dns", "dhcp", "helpers", "nat",
    "acls", "aclMeta", "aclBind", "zones", "policies", "enableSecret", "banner", "domain", "users", "lines", "stp", "stpPriority", "ifx"];
const PORT_KEYS = ["admin", "desc", "l2", "l3"];
const norm = (key, v) => JSON.stringify(key === "dhcp" && v ? {...v, leases: {}} : v ?? null);
export function unsavedKeys(dev) {
    const start = dev?.nv?.startup;
    if (!start) return ["startup-config"];
    const out = [];
    for (const key of new Set([...OWNED, ...Object.keys(start.cfg || {})])) if (norm(key, dev.cfg[key]) !== norm(key, start.cfg?.[key])) out.push(key);
    for (const row of start.ports || []) {
        const port = dev.ports.find(p => p.id === row.id);
        if (port && PORT_KEYS.some(k => JSON.stringify(port[k] ?? null) !== JSON.stringify(row[k] ?? null))) out.push(row.id);
    }
    return out;
}

export const fns = {
    /** M1 (a) — montaj və rəf qaydaları. */
    rack(lab) {
        const items = D.GEAR.map(([id]) => {
            const d = lab.dev(id), on = d?.place?.rack === D.RACK && Number.isInteger(d.place.u);
            const zeroU = d?.kind === "pdu";
            const bad = !on ? `${d.name} hələ stenddədir — onu RƏF-01-ə quraşdırın${zeroU ? " (şaquli 0U PDU — arxa yan dirəyə)" : ""}.` : zeroU && d.place.u !== 0 ? `${d.name} şaquli (0U) PDU-dur — rəfin arxa yan dirəyinə bərkidin.` : "";
            return item(!bad, `${d.name}: ${on ? (d.place.u ? `U${d.place.u}` : "0U") : "stenddə"}`, bad);
        });
        if (items.every(i => i.ok)) items.push(run(lab, {type: "rackok", rack: D.RACK, maxLoadPct: 80}, "RƏF-01 qəbul aktı: üst-üstə düşmə yox, yük ≤ 80 %, ağır cihazlar aşağıda, hava axını"));
        return verdict(items);
    },
    /** M1 (b) — A/B qida zəncirləri, UPS, PSU ehtiyatı, düymələr. */
    power(lab) {
        const P = lab.physical, ups = lab.dev("ups1"), items = [];
        const upsPaths = id => P.powerPath(id).filter(p => p.live && !p.poe);
        const upsDirect = !lab.peer({dev: "ups1", port: "in"}) && (ups.cfg.feed === "A" || ups.cfg.feed === "B");
        items.push(item(ups.power.on && upsDirect && P.load("ups1").live, `UPS-01: ${ups.power.on ? "yanılıdır" : "sönülüdür"}`,
            !upsDirect ? "UPS-01-in girişi birbaşa divardakı xəttə (A və ya B) qoşulmalıdır." : !ups.power.on ? "UPS-01 sönülüdür — ön paneldəki güc düyməsini basın." : "UPS-01-in çıxışında gərginlik yoxdur."));
        const feedOf = id => { const peer = lab.peer({dev: id, port: "in"}); return peer ? (peer.dev.kind === "ups" ? `UPS:${peer.dev.cfg.feed || "?"}` : null) : lab.dev(id).cfg.feed || null; };
        const [fa, fb] = ["pdua", "pdub"].map(feedOf);
        const mains = f => String(f || "").replace("UPS:", "");
        items.push(item(fa && fb && mains(fa) !== mains(fb) && [fa, fb].some(f => f.startsWith("UPS:")), "PDU-A və PDU-B fərqli xətlərdədir, biri UPS arxasındadır",
            !fa || !fb ? "Hər iki PDU-nun girişi qidalanmalıdır: biri UPS-01-in çıxışına, digəri o biri divar xəttinə." : mains(fa) === mains(fb) ? `Hər iki PDU eyni xətdən (${mains(fa)}) qidalanır — o xətt kəsiləndə rəf qaranlıq qalacaq.` : "PDU-lardan biri UPS-01-in çıxışından qidalanmalıdır (A xətti tez-tez kəsilir)."));
        for (const id of D.DUAL) items.push(run(lab, {type: "powered", dev: id, redundant: true}, `${nameOf(lab, id)}: iki müstəqil mənbə, yanılıdır`));
        for (const id of D.SINGLE) {
            const r = lab.checks.run({type: "powered", dev: id});
            const safe = upsPaths(id).some(p => p.ups);
            items.push(item(r.ok && safe, `${nameOf(lab, id)}: UPS arxasında, yanılıdır`, !r.ok ? r.detail : `${nameOf(lab, id)}-in tək qida bloku UPS-siz xəttə taxılıb — xətt kəsiləndə sönəcək. Onu UPS arxasındakı PDU-ya taxın.`));
        }
        return verdict(items);
    },
    /** M2 — VLAN-lar, uplink trunk, otaq portları, VLAN-lar arası marşrutlaşdırma. */
    campus(lab) {
        const items = [];
        for (const [sw, ids] of [["core", [10, 20, 30, 40, 99]], ["acc", D.ACCESS_VLANS]]) {
            const miss = ids.filter(id => !lab.checks.run({type: "vlan", dev: sw, id, name: D.VLANS[id]}).ok);
            items.push(item(!miss.length, `${nameOf(lab, sw)}: VLAN ${ids.join(", ")}`, `${nameOf(lab, sw)}: VLAN ${miss.map(id => `${id} «${D.VLANS[id]}»`).join(", ")} yoxdur və ya adı fərqlidir.`));
        }
        const ups = Object.values(lab.world.links).filter(l => [l.a.dev, l.b.dev].sort().join() === "acc,core");
        if (!ups.length) items.push(item(false, "CORE-01 ↔ SW-ACC-1 uplink", "CORE-01 ilə SW-ACC-1 arasında kabel yoxdur."));
        for (const l of ups) {
            const st = lab.engine.linkState(l.id);
            items.push(item(st.up, `Uplink ${l.a.port} ↔ ${l.b.port}: link`, `CORE-01 ↔ SW-ACC-1 uplinki qalxmır: ${lab.physical.cableIssues(l.id).map(c => lab.physical.issueText(c)).join(" ") || st.reason || "səbəbə portun LED-indən baxın"}.`));
            for (const end of [l.a, l.b]) {
                const l2 = lab.port(end)?.l2;
                items.push(item(carries(l2, D.ACCESS_VLANS), `${nameOf(lab, end.dev)} ${end.port}: trunk, VLAN 10/20/30/99`, `${nameOf(lab, end.dev)} ${end.port}: ${l2?.mode === "trunk" ? `trunk VLAN 10, 20, 30, 99-u daşımır (allowed: ${[].concat(l2.allowed).join(",")})` : "trunk deyil — uplink bir neçə VLAN-ı daşımalıdır"}.`));
            }
        }
        for (const o of D.STAFF) items.push(portVlan(lab, o.id, o.port, 10, "kompüter"));
        items.push(portVlan(lab, "pcit", "eth0", 99, "İT kompüteri"));
        items.push(portVlan(lab, "srv", "eno1", 40, "server"));
        for (const to of [D.CORE_MGMT, D.ACC_MGMT, D.GW[10], D.GW[20], D.GW[30], D.GW[40]]) items.push(ping(lab, "pcit", to));
        return verdict(items);
    },
    /** M3 — işçilər DHCP-dən ünvan alır, ad həll olunur, portal açılır. */
    services(lab) {
        const items = [ping(lab, "pcit", D.SRV_IP)];
        for (const o of D.STAFF) {
            const lease = lab.checks.run({type: "dhcp", dev: o.id}), l3 = lab.port({dev: o.id, port: "eth0"})?.l3, cfg = lab.dev(o.id).cfg;
            let detail = "";
            if (!lease.ok) detail = `${o.name}: DHCP-dən ünvan almayıb${l3?.ip ? ` (indi ${l3.ip})` : ""} — VLAN 10 üçün hovuz (nüvədə) və ya relay + server hovuzu lazımdır.`;
            else if (!in24(l3.ip, D.GW[10])) detail = `${o.name}: ${l3.ip} — VLAN 10 (10.20.10.0/24) ünvanı deyil.`;
            else if (cfg.gateway !== D.GW[10]) detail = `${o.name}: şlüz ${cfg.gateway || "yoxdur"} — ${D.GW[10]} olmalıdır.`;
            else if (!(cfg.dns || []).includes(D.SRV_IP)) detail = `${o.name}: DNS server ${(cfg.dns || []).join(", ") || "verilməyib"} — daxili adlar üçün ${D.SRV_IP} verilməlidir.`;
            items.push(item(!detail, `${o.name}: DHCP, 10.20.10.x, şlüz .1, DNS ${D.SRV_IP}`, detail));
        }
        const dns = lab.checks.run({type: "dns", from: "pc1", name: D.WEB, expect: D.SRV_IP});
        items.push(item(dns.ok, `PC-DEKANLIQ: nslookup ${D.WEB} → ${D.SRV_IP}`, `PC-DEKANLIQ: ${dns.detail}`));
        items.push(http(lab, "pc2", D.WEB, "daxili portal"));
        return verdict(items);
    },
    /** M4 — internet (PAT), portal və idarəetmə xaricdən bağlı, SSH yalnız idarəetmə VLAN-ından. */
    internet(lab) {
        const items = [http(lab, "pc1", D.NET_SITE), tcp(lab, "srv", "198.51.100.80", 443, true, "yeniləmələr")];
        const outside = http(lab, "isp1", D.FW_WAN);
        items.push(item(items[0].ok && !outside.ok, `İnternetdən ${D.FW_WAN} — portal görünmür`, items[0].ok ? `İnternetdən ${D.FW_WAN} ünvanında veb səhifə açılır — portal yalnız daxildən olmalıdır (port yönləndirməni silin).` : "Əvvəl internet çıxışını qurun."));
        for (const [port, what] of [[22, "SSH"], [23, "telnet"], [443, "veb panel"]]) items.push(tcp(lab, "isp1", D.FW_WAN, port, false, `FW-01 ${what}`));
        for (const [to, who] of [[D.CORE_MGMT, "CORE-01"], [D.ACC_MGMT, "SW-ACC-1"], [D.FW_IN, "FW-01"]]) items.push(tcp(lab, "pcit", to, 22, true, `${who} SSH`));
        for (const to of [D.CORE_MGMT, D.ACC_MGMT]) items.push(tcp(lab, "pcit", to, 23, false, "telnet — şifrəsiz"));
        for (const to of [D.GW[10], D.ACC_MGMT, D.FW_IN]) items.push(tcp(lab, "pc1", to, 22, false, "işçi VLAN-ından SSH"));
        return verdict(items);
    },
    /** M5 (a) — tələbə Wi‑Fi: SSID, ünvan, internet + portal, daxili şəbəkə və digər tələbələr bağlı. */
    wifi(lab) {
        const ssid = (lab.dev("ap1")?.cfg?.ssids || []).find(s => s.name === D.SSID.name);
        let d = "";
        if (!ssid) d = `AP-FOYE: «${D.SSID.name}» SSID-i yoxdur.`;
        else if (ssid.security !== "wpa2") d = `AP-FOYE: «${D.SSID.name}» açıqdır — WPA2 ilə qorunmalıdır.`;
        else if (Number(ssid.vlan) !== 20) d = `AP-FOYE: «${D.SSID.name}» VLAN ${ssid.vlan}-a düşür, 20 olmalıdır.`;
        else if (!ssid.isolate) d = `AP-FOYE: «${D.SSID.name}» üçün müştəri izolyasiyası söndürülüb — tələbələr bir-birinin noutbukunu görəcək.`;
        const items = [item(!d, `AP-FOYE: «${D.SSID.name}» (WPA2, VLAN 20, izolyasiya)`, d)];
        for (const [id, name] of D.LAPTOPS) {
            const w = lab.checks.run({type: "wifi", dev: id, ssid: D.SSID.name});
            const ip = lab.port({dev: id, port: "wifi"})?.l3?.ip;
            items.push(item(w.ok, `${name} → «${D.SSID.name}»`, `${name}: ${w.detail}`));
            items.push(item(w.ok && lab.checks.run({type: "dhcp", dev: id, port: "wifi"}).ok && in24(ip, D.GW[20]), `${name}: DHCP, 10.20.20.x`, `${name}: Wi‑Fi ünvanı ${ip || "yoxdur"} — VLAN 20 hovuzundan (10.20.20.0/24) gəlməlidir.`));
        }
        items.push(http(lab, "nb1", D.NET_SITE), http(lab, "nb2", D.WEB, "daxili portal"));
        items.push(ping(lab, "nb1", "pc1", false), tcp(lab, "nb1", D.CORE_MGMT, 22, false, "CORE-01 SSH"), tcp(lab, "nb2", D.SRV_IP, 22, false, "server SSH"), ping(lab, "nb1", "nb2", false));
        return verdict(items);
    },
    /** M5 (b) — telefonlar, qəbul qrupu, şəhər xətti. */
    voice(lab) {
        const items = D.PHONES.map(p => run(lab, {type: "registered", phone: p.id, ext: p.ext}, `${p.name}: ${p.ext} nömrəsi ilə qeydiyyatdadır`));
        const g = (lab.dev("pbx")?.cfg?.pbx?.groups || []).find(x => String(x.num) === "600");
        const members = (g?.members || []).map(String).sort().join(",");
        items.push(item(members === "101,102", "ATS-01: 600 «Qəbul» = 101 + 102", g ? `ATS-01: 600 qrupunun üzvləri ${members || "yoxdur"} — yalnız 101 və 102 olmalıdır.` : "ATS-01-də 600 nömrəli zəng qrupu yoxdur."));
        items.push(run(lab, {type: "call", from: "tel3", to: "600"}, "TEL-DEKAN → 600 (qəbul qrupu)"));
        const inbound = String(lab.dev("pbx")?.cfg?.pbx?.dialplan?.inbound || "");
        items.push(item(inbound === "600", "Şəhərdən gələn zənglər → 600", `ATS-01: gələn şəhər zəngləri ${inbound || "heç yerə"} düşür — 600 olmalıdır.`));
        items.push(run(lab, {type: "call", from: "tel3", to: `9${D.OUT_NUMBER}`}, `TEL-DEKAN → 9${D.OUT_NUMBER} (şəhər)`));
        return verdict(items);
    },
    /** M6 — konfiqlər yadda saxlanılıb, xidmətlər açılışda qalxır, hər seqmentdən qəbul testi. */
    handover(lab) {
        const items = D.NOS.map(id => {
            const dev = lab.dev(id), diff = unsavedKeys(dev);
            return item(!diff.length, `${dev.name}: running-config = startup-config`, `${dev.name}: yadda saxlanmamış dəyişiklik var (${diff.slice(0, 4).join(", ")}${diff.length > 4 ? "…" : ""}) — elektrik kəsilsə itəcək («write memory»).`);
        });
        for (const svc of ["nginx", "named"]) items.push(run(lab, {type: "service", dev: "srv", name: svc, enabled: true}, `SRV-01: ${svc} açılışda avtomatik qalxır`));
        items.push(http(lab, "pc2", D.WEB, "daxili portal"), http(lab, "nb2", D.NET_SITE), http(lab, "pcit", D.NET_SITE));
        items.push(run(lab, {type: "call", from: "tel1", to: "103"}, "TEL-QEBUL1 → 103 (dekan)"), run(lab, {type: "call", from: "tel2", to: `9${D.OUT_NUMBER}`}, "TEL-QEBUL2 → şəhər"));
        items.push(tcp(lab, "pcit", D.CORE_MGMT, 22, true, "CORE-01 SSH"));
        return verdict(items);
    },
};
