// İT laboratoriyası — ortaq kabelləmə vəziyyəti: `ui.cable` (CONTRACT §5).  SHELL: ui.cable = createCabling(ui)
//   cable.type   — əldəki kabel növü (kataloq açarı) və ya null
//   cable.sfp    — əldəki SFP modulu (açar) və ya null: kabel seçilməyibsə boş yuvaya klik → modul taxılır;
//                  kabel də seçilibsə, kabel taxılan boş yuvaya əvvəlcə bu modul oturdulur
//   cable.from   — birinci seçilmiş uc {dev, port} və ya null
//   pick(key|null) · pickSfp(key|null) · cancel() · click(devId, portId) → {ok, action, …}
//   subscribe(fn) → off   (vəziyyət dəyişəndə; əlavə olaraq ui.emit("cable", cable) varsa o da çağırılır)
//   lengthFor(a, b) → metr  (otaq görünüşü öz həndəsəsinə görə əvəz edə bilər)
// Fiziki cəhətdən MÜMKÜN olmayan birləşmə (məs. qida ucluğu RJ45 yuvasına) rədd edilir; qalan hər şey taxılır —
// link qalxmasa, səbəbi LED-lərdən və kabelə baxmaqla tapılır (lab.physical.cableIssues).

const FAMILY = {rj45: "modular", console: "modular", fxo: "modular", fxs: "modular", sfp: "cage", "sfp+": "cage",
    power: "iec-in", "power-out": "iec-out", usb: "usb", wifi: "none"};
const CABLE_FAMILIES = {                                             // kabel ucluğunun girə bildiyi yuva ailələri
    data: ends => (ends.includes("rj45") ? ["modular"] : ["cage"]),
    console: () => ["modular", "usb"],
    power: () => ["iec-in", "iec-out"],
    voice: () => ["modular"],
};
const REJECT = {
    modular: "Bu ucluq yuvaya oturmur.",
    cage: "Optik/DAC ucluğu yalnız SFP yuvasına (modula) taxılır.",
    "iec-in": "Qida kabeli yalnız qida girişinə və PDU/UPS rozetkasına taxılır.",
    usb: "Bu kabelin USB ucluğu yoxdur.",
};

export function createCabling(ui) {
    const subs = new Set();
    const lab = () => ui.lab;
    const say = (text, kind) => { try { ui.toast?.(text, kind); } catch (err) { /* toast yoxdur */ } };
    const notify = () => {
        for (const fn of [...subs]) { try { fn(cable); } catch (err) { console.error(err); } }
        try { ui.emit?.("cable", cable); } catch (err) { /* SHELL-in emit-i yoxdur */ }
    };
    const portOf = (devId, portId) => lab().world.devices[devId]?.ports.find(p => p.id === portId) || null;
    const nameOf = (devId, portId) => `${lab().world.devices[devId]?.name || devId} ${portId}`;

    /** Ucluq bu yuvaya fiziki girirmi? → null (girir) və ya səbəb mətni. */
    function shapeProblem(port, cableKey) {
        const spec = lab().cables[cableKey];
        if (!spec || !port) return null;
        const fam = FAMILY[port.media] || "modular";
        if (fam === "none") return "Bu simsiz interfeysdir — kabel taxılmır.";
        const fits = (CABLE_FAMILIES[spec.kind] || (() => ["modular"]))(spec.ends || []);
        if (fam === "cage") {
            if (fits.includes("cage")) return port.sfp && cableKey === "dac" ? "Yuvada modul var — DAC kabeli üçün əvvəlcə modulu çıxarın." : null;
            if (fits.includes("modular") && spec.kind === "data") {
                const sfp = port.sfp ? lab().sfps[port.sfp] : null;
                return sfp && !sfp.fiber ? null : "RJ45 ucluğu SFP yuvasına oturmur — əvvəlcə mis (1G-T) modul taxın.";
            }
            return "Bu kabel SFP yuvasına taxılmır.";
        }
        if (fits.includes(fam)) return null;
        if (fam === "modular" && fits.includes("cage")) return REJECT.cage;
        if (fam.startsWith("iec") || fits[0].startsWith("iec")) return REJECT["iec-in"];
        if (fam === "usb") return REJECT.usb;
        return REJECT.modular;
    }

    function defaultLength(a, b) {
        const w = lab().world, da = w.devices[a.dev], db = w.devices[b.dev];
        const ra = da?.place?.rack || null, rb = db?.place?.rack || null;
        if (ra && rb && ra === rb) {
            const du = Math.abs((da.place.u || 0) - (db.place.u || 0));
            return Math.max(0.5, Math.round((0.6 + du * 0.045 + (da.place.u === 0 || db.place.u === 0 ? 0.3 : 0)) * 2) / 2);
        }
        if (ra && rb) return 5;                                      // qonşu rəf
        if (!ra && !rb) return 3;                                    // masa üstü / stend
        return 20;                                                   // rəf ↔ iş yeri (üfüqi kabel)
    }

    const cable = {
        type: null, sfp: null, from: null,
        subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
        lengthFor: null,
        pick(key) {
            cable.type = key && lab().cables[key] ? key : null;
            cable.from = null;
            notify();
        },
        pickSfp(key) {
            cable.sfp = key && lab().sfps[key] ? key : null;
            notify();
        },
        cancel() {
            if (cable.from) cable.from = null;
            else { cable.type = null; cable.sfp = null; }
            notify();
        },
        problem: (devId, portId, key = cable.type) => shapeProblem(portOf(devId, portId), key),
        click(devId, portId) {
            const port = portOf(devId, portId);
            if (!port) return {ok: false, action: "none", error: "no-port"};
            if (cable.sfp && !cable.type) {                          // əldə modul var
                if (port.media !== "sfp" && port.media !== "sfp+") { say("Modul yalnız SFP yuvasına taxılır.", "warn"); return {ok: false, action: "sfp"}; }
                const res = lab().physical ? lab().physical.insertSfp(devId, portId, cable.sfp) : {ok: false, detail: "Fiziki qat yüklənməyib."};
                say(res.ok ? `${lab().sfps[cable.sfp]?.title || cable.sfp} → ${nameOf(devId, portId)}` : res.detail, res.ok ? "ok" : "warn");
                return {...res, action: "sfp"};
            }
            if (!cable.type) return {ok: false, action: "none", error: "no-cable"};
            if (cable.from && cable.from.dev === devId && cable.from.port === portId) {
                cable.from = null;
                notify();
                return {ok: true, action: "unpick"};
            }
            if (port.link) { say(`${nameOf(devId, portId)}: portda artıq kabel var — əvvəlcə onu çıxarın.`, "warn"); return {ok: false, action: "busy", error: "port-busy"}; }
            // əldə həm kabel, həm modul var: boş yuvaya əvvəlcə modul taxılır (DAC-a modul lazım deyil)
            if (cable.sfp && cable.type !== "dac" && (port.media === "sfp" || port.media === "sfp+") && !port.sfp && lab().physical) {
                lab().physical.insertSfp(devId, portId, cable.sfp);
            }
            const why = shapeProblem(port, cable.type);
            if (why) { say(why, "warn"); return {ok: false, action: "reject", error: "shape", detail: why}; }
            if (!cable.from) {
                cable.from = {dev: devId, port: portId};
                notify();
                return {ok: true, action: "from", pending: true};
            }
            const a = cable.from, b = {dev: devId, port: portId};
            const len = (cable.lengthFor && cable.lengthFor(a, b)) || defaultLength(a, b);
            const res = lab().connect(a, b, cable.type, {len});
            cable.from = null;
            if (res.ok) {
                const text = `${lab().cables[cable.type]?.title || cable.type}: ${nameOf(a.dev, a.port)} ↔ ${nameOf(b.dev, b.port)}`;
                say(text, "ok");
                lab().log(`Kabel taxıldı — ${text}`);
                try { ui.flag?.("cable"); } catch (err) { /* telemetriya yoxdur */ }
                try { ui.ctx?.sound?.("click"); } catch (err) { /* səs yoxdur */ }
            } else say(res.error === "port-busy" ? "Port məşğuldur." : "Kabeli taxmaq olmadı.", "err");
            notify();
            return {...res, action: "connect"};
        },
        /** Kabeli çıxarır (linki silir). */
        unplug(linkId) {
            const link = lab().world.links[linkId];
            if (!link) return false;
            const text = `Kabel çıxarıldı: ${nameOf(link.a.dev, link.a.port)} ↔ ${nameOf(link.b.dev, link.b.port)}`;
            const ok = lab().disconnect(linkId);
            if (ok) { say(text, ""); lab().log(text); }
            return ok;
        },
    };
    return cable;
}
