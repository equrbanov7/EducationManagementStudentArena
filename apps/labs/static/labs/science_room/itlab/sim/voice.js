// İT laboratoriyası — telefoniya: install(lab) → lab.voice (IP‑ATS + IP telefonlar) və yoxlamalar `registered`, `call`.
// Ssenari müəllifləri üçün (build()/solve() içində):
//   lab.voice.pbx.addExtension("pbx1", {num:"101", name:"Qəbul", secret:"s101"})
//   lab.voice.setSip("ph1", {server:"192.168.20.5", ext:"101", secret:"s101"})   // və ya DHCP opsiya 150 → server avtomatik
//   lab.voice.register("ph1") → {ok, reason, detail}        lab.voice.status("ph1").registered
//   const r = lab.voice.dial("ph1", "102"); lab.voice.answer(r.callId); lab.voice.hangup(r.callId)
//   lab.voice.pbx.setTrunk("pbx1", {name:"Şəhər", port:"fxo1", prefix:"9"}); lab.connect("pbx1:fxo1", "pstn1:line1", "phone-rj11")
// Nəticələrdə `reason` — kod, `detail` — azərbaycanca izah (şəbəkə mühərrikindəki kimi).
import {deviceUp} from "./world.js";
import {primaryPort} from "./pc_net.js";
import {installPoe, isPowered, poeSource} from "./voice_poe.js";
import {pbxCfg, pbxRuntime, pbxList, pbxApi, trunkStatus, SERVICE_CODES, PSTN_NUMBERS} from "./voice_pbx.js";
import {phoneList, phoneRuntime, phoneNet, sipServer, bootPhone, syncRegistrations, pbxOf} from "./voice_reg.js";
import * as Calls from "./voice_calls.js";

const RETRY_SEC = 5;

export function install(lab) {
    const poe = installPoe(lab);
    let syncing = false, seenRev = -1, seenWorld = null;

    function defaults() {
        for (const dev of Object.values(lab.world.devices)) {
            if (dev.kind === "phone") {
                phoneRuntime(dev);
                if (!dev.cfg.sip || typeof dev.cfg.sip !== "object") dev.cfg.sip = {server: "", ext: "", secret: ""};
            } else if (dev.kind === "pbx") { pbxCfg(dev); pbxRuntime(dev); }
        }
    }

    /** Qeydiyyatları dünyanın cari vəziyyətinə uyğunlaşdırır (dünya dəyişməyibsə heç nə etmir). */
    function sync(force = false) {
        if (syncing) return;
        if (!force && seenWorld === lab.world && seenRev === lab.world.rev) return;
        syncing = true;
        try {
            defaults();
            syncRegistrations(lab);
            Calls.tickCalls(lab, 0);
            seenWorld = lab.world;
            seenRev = lab.world.rev;
        } finally { syncing = false; }
    }

    /** Telefonlar üçün «vaxt keçdi» addımı: DHCP gözləyənlər ünvan istəyir, sonra qeydiyyat yenilənir. */
    function settle(only = null) {
        for (const phone of phoneList(lab)) {
            if (only && phone.id !== only) continue;
            const port = primaryPort(phone);
            if (port?.l3 && !port.l3.ip && !port.l3.dhcp) port.l3.dhcp = true;      // yeni telefon DHCP rejimində gəlir
            if (port?.l3?.dhcp && !port.l3.ip) bootPhone(lab, phone);
        }
        sync(true);
    }

    function phoneStatus(phone) {
        const rt = phoneRuntime(phone), net = phoneNet(lab, phone), srv = sipServer(lab, phone);
        const cur = Calls.callOf(lab, phone.id, {ended: true});
        const pbx = pbxOf(lab, phone);
        const powered = isPowered(lab, phone);
        return {
            kind: "phone", id: phone.id, name: phone.name, powered, poe: poeSource(lab, phone), link: net.link, ip: net.ip, prefix: net.prefix, dhcp: net.dhcp,
            gateway: net.gateway, mac: net.port?.mac || "", server: srv.server, serverSource: srv.source, ext: String(phone.cfg?.sip?.ext || ""),
            extName: rt.reg.name || "", registered: powered && rt.reg.state === "registered", state: powered ? rt.reg.state : "off",
            reason: powered ? rt.reg.reason : "power-off", detail: powered ? rt.reg.detail : poeSource(lab, phone).detail, pbx: pbx?.id || null,
            call: cur ? {...cur.call, role: cur.role} : null, missed: rt.missed, dnd: !!phone.cfg.dnd,
            mwi: pbx ? (pbxRuntime(pbx).vm[rt.reg.ext] || []).length : 0, history: rt.history, lastDialed: rt.lastDialed || "",
        };
    }

    function pbxStatus(pbx) {
        const cfg = pbxCfg(pbx), rt = pbxRuntime(pbx);
        const port = primaryPort(pbx);
        const up = deviceUp(pbx);
        return {
            kind: "pbx", id: pbx.id, name: pbx.name, up, ip: port?.l3?.ip || "", prefix: port?.l3?.mask || 0,
            extensions: cfg.extensions.map(e => {
                const reg = up ? rt.regs[e.num] : null;
                const phone = reg ? lab.dev(reg.phone) : null;
                return {num: e.num, name: e.name, registered: !!reg, phone: reg?.phone || null, phoneName: phone?.name || "", ip: reg?.ip || "",
                    busy: !!reg && !!Calls.callOf(lab, reg.phone)};
            }),
            groups: cfg.groups, dialplan: cfg.dialplan,
            calls: Object.values(rt.calls).filter(c => c.state !== "ended"),
            trunks: trunkStatus(lab, pbx), cdr: rt.cdr, voicemail: rt.vm,
        };
    }

    defaults();
    lab.on("change", evt => { if (evt?.kind !== "call") sync(); });

    let acc = 0;
    lab.onTick(dt => {
        acc += dt;
        if (acc >= RETRY_SEC) {
            acc = 0;
            for (const phone of phoneList(lab)) {
                const port = primaryPort(phone);
                if (port?.l3?.dhcp && !port.l3.ip) bootPhone(lab, phone);
            }
        }
        sync();
        Calls.tickCalls(lab, dt);
    });

    lab.voice = {
        /** Telefonu (yenidən) qeydiyyatdan keçirir: lazım olsa DHCP ilə ünvan alır. → {ok, reason, detail} */
        register(phoneId) {
            const phone = lab.dev(phoneId);
            if (!phone || phone.kind !== "phone") return {ok: false, reason: "no-phone", detail: "Telefon tapılmadı."};
            settle(phoneId);
            const reg = phoneRuntime(phone).reg;
            return {ok: reg.state === "registered", reason: reg.reason, detail: reg.detail, ext: reg.ext || ""};
        },
        /** Telefonun SIP hesabı (telefon menyusundakı «SIP hesabı»). Boş `server` → DHCP opsiya 150-dən götürülür. */
        setSip(phoneId, {server, ext, secret} = {}) {
            const phone = lab.dev(phoneId);
            if (!phone || phone.kind !== "phone") return {ok: false, reason: "no-phone", detail: "Telefon tapılmadı."};
            const sip = (phone.cfg.sip ??= {server: "", ext: "", secret: ""});
            if (server !== undefined) sip.server = String(server).trim();
            if (ext !== undefined) sip.ext = String(ext).trim();
            if (secret !== undefined) sip.secret = String(secret);
            lab.changed("sip", {dev: phoneId});
            return lab.voice.register(phoneId);
        },
        /** {kind:"phone"|"pbx", …} — ekran və panellər üçün tam vəziyyət. */
        status(devId) {
            const dev = lab.dev(devId);
            if (!dev) return null;
            sync();
            return dev.kind === "phone" ? phoneStatus(dev) : dev.kind === "pbx" ? pbxStatus(dev) : null;
        },
        dial(phoneId, number) { sync(); return Calls.dial(lab, phoneId, number); },
        answer(callId, phoneId) { sync(); return Calls.answer(lab, callId, phoneId); },
        hangup: (callId, phoneId) => Calls.hangup(lab, callId, phoneId),
        hold: (callId, on) => Calls.hold(lab, callId, on),
        transfer(callId, number, byPhone) { sync(); return Calls.transfer(lab, callId, number, byPhone); },
        dtmf: (callId, key) => Calls.dtmf(lab, callId, key),
        /** Şəhərdən gələn zəng: lab.voice.incoming("pbx1", "0125550101") */
        incoming(pbxId, from) { sync(); return Calls.incoming(lab, pbxId, from); },
        calls(opts) { sync(); return Calls.allCalls(lab, opts); },
        call: callId => Calls.findCall(lab, callId),
        callOf: (phoneId, opts) => Calls.callOf(lab, phoneId, opts),
        /** Nömrə hara gedəcək (zəng yaratmadan). */
        route(phoneId, number) {
            const phone = lab.dev(phoneId);
            sync();
            const pbx = phone && pbxOf(lab, phone);
            if (!pbx) return {ok: false, state: "unreachable", reason: "not-registered", detail: "Telefon ATS-də qeydiyyatda deyil."};
            return Calls.route(lab, pbx, phoneId, number);
        },
        setDnd(phoneId, on) { const p = lab.dev(phoneId); if (!p) return false; if (on) p.cfg.dnd = true; else delete p.cfg.dnd; lab.changed("sip", {dev: phoneId}); return true; },
        clearMissed(phoneId) { const p = lab.dev(phoneId); if (p?.kind === "phone" && phoneRuntime(p).missed) { phoneRuntime(p).missed = 0; lab.changed("call", {phone: phoneId}); } },
        phones: () => phoneList(lab).map(p => p.id),
        pbxs: () => pbxList(lab).map(p => p.id),
        settle, sync,
        pbx: pbxApi(lab),
        poe,
        codes: SERVICE_CODES, pstnNumbers: PSTN_NUMBERS, resultText: Calls.RESULT_TEXT,
    };

    lab.checks.register("registered", (l, check) => {
        const phone = l.dev(check.phone || check.dev);
        if (!phone || phone.kind !== "phone") return {ok: false, detail: "Telefon tapılmadı."};
        if (phoneRuntime(phone).reg.state !== "registered") settle(phone.id); else sync();
        const reg = phoneRuntime(phone).reg;
        if (reg.state !== "registered") return {ok: false, detail: reg.detail || "Telefon qeydiyyatda deyil."};
        if (check.ext && String(check.ext) !== reg.ext) return {ok: false, detail: `Telefon ${reg.ext} nömrəsi ilə qeydiyyatdadır, ${check.ext} gözlənilir.`};
        return {ok: true, detail: reg.detail};
    });
    lab.checks.register("call", (l, check) => {
        const phone = l.dev(check.from);
        if (!phone || phone.kind !== "phone") return {ok: false, detail: "Zəng edən telefon tapılmadı."};
        settle();
        const pbx = pbxOf(l, phone);
        if (!pbx) return {ok: false, detail: `${phone.name}: ${phoneRuntime(phone).reg.detail || "qeydiyyatda deyil."}`};
        const r = Calls.route(l, pbx, phone.id, check.to);
        // hədəf hazırda danışırsa da zəng «qurula bilən» sayılır — yoxlama konfiqurasiyanı ölçür, anlıq məşğulluğu yox
        if (!r.ok && r.reason === "busy" && check.strict !== true) return {ok: true, detail: "Marşrut var (abunəçi hazırda məşğuldur)."};
        return r.ok ? {ok: true, detail: `${check.to} nömrəsinə zəng etmək olur${r.label ? " — " + r.label : ""}.`} : {ok: false, detail: r.detail};
    });
    return lab.voice;
}
