// İT laboratoriyası — FİZİKİ QAT (server otağı): rəf, qida, istilik, kabel/SFP. `install(lab)` → lab.physical
// DOM yoxdur. Alt modullar: physical_rack / physical_power / physical_thermal / physical_cable / physical_checks.
//
// NASAZLIQLAR (lab.physical.fault(spec) ilə yaradılır, clearFault(spec) ilə silinir; ssenari birbaşa
// dev.faults-a da yaza bilər — * ilə işarələnənlər oradan oxunur):
//   {type:"cable-cut", link}            kabel qırılıb → link.ok=false, link.fault="cut"; həll: replaceCable / yeni kabel   *
//   {type:"loose", link}                birləşdirici boşdur → link dövri düşür (flap); həll: reseat(link) / yenidən taxmaq *
//   {type:"psu-fail", dev, psu}         qida bloku sıradan çıxıb; həll: pullPsu + insertPsu (isti dəyişmə)                 *
//   {type:"fan-fail", dev}              ventilyator dayanıb → qızma → ~40 san-yə qoruyucu sönmə; həll: replaceFan(dev)     *
//   {type:"airflow-blocked", dev}       hava yolu bağlıdır (eyni nəticə, bir az yavaş)                                     *
//   {type:"sfp-fail", dev, port}        SFP modulu ölüb; həll: removeSfp + insertSfp                                       *
//   {type:"mains-fail", feed:"A"|"B"}   şəhər xətti kəsilib (world.room.faults); yalnız o xətdəki avadanlıq sönür          *
//   {type:"cooling-fail"}               kondisioner dayanıb → otaq tədricən 38 °C-yə qalxır (world.room.faults)
//   {type:"ups-fail", dev} / {type:"battery-fail", dev}   UPS / batareya nasazdır                                          *
//   {type:"breaker-trip", dev}          PDU avtomatı açılıb (power.tripped); həll: press(pdu)
//   {type:"thermal-shutdown"}           (özü yaranır) cihaz qızıb söndü; soyuyandan sonra güc düyməsi ilə yandırılır
//
// Hadisələr: lab.changed("power" | "mount" | "unmount" | "sfp" | "label" | "thermal" | "link-flap" | "fault" | …).
import * as R from "./physical_rack.js";
import * as P from "./physical_power.js";
import * as T from "./physical_thermal.js";
import * as C from "./physical_cable.js";
import * as G from "./physical_geo.js";
import {registerChecks} from "./physical_checks.js";

const ROOM_FAULTS = new Set(["mains-fail", "cooling-fail"]);

export function install(lab) {
    let state = null, stateRev = -1, busy = false;

    function recompute() {
        if (busy) return state;
        busy = true;
        try {
            C.syncLinkFaults(lab);
            for (let i = 0; i < 4; i++) {
                const res = P.recompute(lab);
                state = res.state;
                if (!res.changed) break;
                lab.changed("power");
            }
            stateRev = lab.world.rev;
        } finally { busy = false; }
        return state;
    }
    const current = () => (state && stateRev === lab.world.rev ? state : recompute());
    const dev = id => lab.world.devices[id] || null;
    const draw = d => current().draw[d.id] || 0;
    const rackOf = d => (d.place?.rack && lab.world.racks[d.place.rack] ? d.place.rack : null);
    const inletOf = d => (rackOf(d) ? T.rackThermal(lab, rackOf(d), draw).inletC : P.roomOf(lab.world).ambientC);

    function press(devId) {
        const d = dev(devId);
        if (!d) return {ok: false, error: "no-device"};
        if (P.isProvider(d) && d.power.tripped) {                  // avtomatı yenidən qoşmaq
            d.power.tripped = false;
            delete d.power.tripW;
            lab.log(`${d.name}: avtomat yenidən qoşuldu.`, {dev: devId});
            lab.changed("power-button", {dev: devId});
            return {ok: true, on: true, reset: true, tripped: !!d.power.tripped};
        }
        if (d.kind === "pdu") return {ok: true, on: true};          // PDU-da güc düyməsi yoxdur
        return setPower(devId, !d.power.on);
    }

    function setPower(devId, on) {
        const d = dev(devId);
        if (!d) return {ok: false, error: "no-device"};
        if (d.power.on === !!on) return {ok: true, on: d.power.on};
        d.power.on = !!on;
        if (on) d.faults = (d.faults || []).filter(f => f.type !== "thermal-shutdown");
        lab.log(`${d.name}: güc düyməsi — ${on ? "yandırıldı" : "söndürüldü"}${on && d.power.fed === false ? " (qida yoxdur, cihaz susur)" : ""}.`, {dev: devId});
        lab.changed("power-button", {dev: devId});
        return {ok: true, on: d.power.on, fed: d.power.fed};
    }

    function pullPsu(devId, psuId) {
        const d = dev(devId);
        if (!d?.power.psus?.[psuId]) return {ok: false, error: "no-psu"};
        d.power.psus[psuId].present = false;
        lab.log(`${d.name}: ${psuId} qida bloku çıxarıldı.`, {level: "warn", dev: devId});
        lab.changed("psu", {dev: devId, psu: psuId});
        return {ok: true};
    }
    function insertPsu(devId, psuId) {
        const d = dev(devId);
        if (!d?.power.psus?.[psuId]) return {ok: false, error: "no-psu"};
        d.power.psus[psuId] = {ok: true};                           // yeni blok sağlamdır
        d.faults = (d.faults || []).filter(f => !(f.type === "psu-fail" && (!f.psu || f.psu === psuId)));
        lab.log(`${d.name}: ${psuId} yerinə yeni qida bloku taxıldı.`, {dev: devId});
        lab.changed("psu", {dev: devId, psu: psuId});
        return {ok: true};
    }

    function fault(spec) {
        const room = P.roomOf(lab.world);
        const type = spec?.type === "loose-connector" ? "loose" : spec?.type;
        const link = spec?.link ? lab.world.links[spec.link] : null;
        const d = spec?.dev ? dev(spec.dev) : null;
        if (ROOM_FAULTS.has(type)) {
            if (type === "mains-fail" && !["A", "B"].includes(spec.feed)) return false;
            if (!room.faults.some(f => f.type === type && f.feed === spec.feed)) room.faults.push(type === "mains-fail" ? {type, feed: spec.feed} : {type});
            lab.log(type === "mains-fail" ? `Şəhər xətti ${spec.feed} kəsildi!` : "Kondisioner dayandı — otaq qızır.", {level: "err"});
        } else if (type === "cable-cut") {
            if (!link) return false;
            link.fault = "cut"; link.ok = false;
        } else if (type === "loose") {
            if (!link) return false;
            link.loose = {phase: spec.phase || 0};
        } else if (type === "breaker-trip") {
            if (!d || !P.isProvider(d)) return false;
            d.power.tripped = true;
        } else if (["psu-fail", "fan-fail", "airflow-blocked", "sfp-fail", "ups-fail", "battery-fail"].includes(type)) {
            if (!d) return false;
            if (type === "psu-fail") {
                const psu = spec.psu || Object.keys(d.power.psus || {})[0];
                if (!d.power.psus?.[psu]) return false;
                d.power.psus[psu].ok = false;
                d.faults.push({type, psu});
            } else if (!d.faults.some(f => f.type === type && f.port === spec.port)) {
                d.faults.push(spec.port ? {type, port: spec.port} : {type});
            }
        } else return false;
        lab.changed("fault", {fault: type, dev: d?.id, link: link?.id});
        return true;
    }

    function clearFault(spec) {
        const room = P.roomOf(lab.world);
        const type = spec?.type === "loose-connector" ? "loose" : spec?.type;
        const d = spec?.dev ? dev(spec.dev) : null;
        if (ROOM_FAULTS.has(type)) {
            room.faults = room.faults.filter(f => !(f.type === type && (type !== "mains-fail" || !spec.feed || f.feed === spec.feed)));
            if (type === "mains-fail") {
                for (const f of ["A", "B"]) if (!spec.feed || spec.feed === f) room.feeds[f].ok = true;
                lab.log(`Şəhər xətti ${spec.feed || "A/B"} bərpa olundu.`);
            }
        } else if (type === "cable-cut") return C.replaceCable(lab, spec.link);
        else if (type === "loose") return C.reseat(lab, spec.link);
        else if (type === "breaker-trip") { if (d) { d.power.tripped = false; } }
        else if (type === "psu-fail") return d ? insertPsu(d.id, spec.psu || Object.keys(d.power.psus || {})[0]).ok : false;
        else if (d) d.faults = (d.faults || []).filter(f => !(f.type === type && (!spec.port || f.port === spec.port)));
        else return false;
        lab.changed("fault-clear", {fault: type, dev: d?.id});
        return true;
    }

    /** Nasaz ventilyator modulunu yenisi ilə əvəz edir (isti dəyişmə). dev — id və ya cihaz obyekti. */
    function replaceFan(target) {
        const d = dev(typeof target === "string" ? target : target?.id);
        if (!d) return {ok: false, error: "no-device", detail: "Cihaz tapılmadı."};
        if (!(d.faults || []).some(f => f.type === "fan-fail")) return {ok: false, error: "no-fault", detail: `${d.name}: ventilyatorlar işləyir — dəyişməyə ehtiyac yoxdur.`};
        clearFault({type: "fan-fail", dev: d.id});
        const shut = d.faults.some(f => f.type === "thermal-shutdown");
        lab.log(`${d.name}: nasaz ventilyator modulu yenisi ilə əvəz olundu${shut ? " — cihaz soyuyandan sonra güc düyməsi ilə yandırın" : ""}.`, {dev: d.id});
        return {ok: true, shutdown: shut};
    }

    function load(id) {
        const st = current(), d = dev(id);
        if (d && P.isProvider(d)) {
            const watts = st.loads[id] || 0, maxWatts = P.capacityOf(lab, d);
            const out = {watts, maxWatts, pct: maxWatts ? Math.round(watts / maxWatts * 100) : 0, tripped: !!d.power.tripped, live: !!st.prov[id]?.live};
            if (d.kind === "ups") {
                out.runtimeMin = P.runtimeMin(lab, d, watts);
                out.battPct = Math.round(d.power.batt?.pct ?? 100);
                out.onBattery = !!st.prov[id]?.onBattery;
            }
            return out;
        }
        if (lab.world.racks[id]) {
            let watts = 0, maxWatts = 0;
            for (const x of R.devicesIn(lab, id)) {
                if (P.isProvider(x) && !(st.prov[x.id]?.chain || []).some(el => !el.startsWith("feed:"))) maxWatts += P.capacityOf(lab, x);
                watts += st.draw[x.id] || 0;
            }
            return {watts: Math.round(watts), maxWatts, pct: maxWatts ? Math.round(watts / maxWatts * 100) : 0, btu: Math.round(watts * 3.412)};
        }
        if (id === "A" || id === "B") {
            const watts = st.loads[`feed:${id}`] || 0;
            let maxWatts = 0;
            for (const x of Object.values(lab.world.devices)) if (P.isProvider(x) && st.prov[x.id]?.chain[0] === `feed:${id}`) maxWatts += P.capacityOf(lab, x);
            return {watts, maxWatts, pct: maxWatts ? Math.round(watts / maxWatts * 100) : 0, ok: P.feedOk(lab.world, id)};
        }
        return {watts: 0, maxWatts: 0, pct: 0};
    }

    function powerPath(devId) {
        return (current().paths[devId] || []).map(p => ({psu: p.psu, pdu: p.pdu, ups: p.ups, feed: p.feed, live: p.live,
            implicit: !!p.implicit, poe: !!p.poe, from: p.from}));
    }

    /** HUD üçün bütün xəbərdarlıqlar: [{level:"warn"|"err", code, text, dev?, rack?, link?}] */
    function warnings() {
        const st = current(), out = [], room = P.roomOf(lab.world);
        const push = (level, code, text, extra) => out.push({level, code, text, ...extra});
        for (const f of ["A", "B"]) if (!P.feedOk(lab.world, f)) push("err", "mains-fail", `Şəhər xətti ${f} kəsilib.`, {feed: f});
        if (room.faults.some(f => f.type === "cooling-fail")) push("err", "cooling-fail", `Kondisioner işləmir — otaq ${Math.round(room.ambientC)} °C.`, {});
        for (const d of Object.values(lab.world.devices)) {
            const paths = st.paths[d.id] || [];
            if (R.isMounted(d) && R.heavyTooHigh(lab, d)) push("warn", "heavy-high", `${d.name}: ağır cihaz yuxarıdadır (U${d.place.u}).`, {dev: d.id});
            if (P.isProvider(d)) {
                const l = load(d.id);
                if (d.power.tripped) push("err", "tripped", `${d.name}: avtomat açılıb (həddən artıq yük${d.power.tripW ? ` ${d.power.tripW} Vt` : ""}). Yükü azaldıb yenidən qoşun.`, {dev: d.id});
                else if (l.pct > 80) push("warn", "load-high", `${d.name}: yük ${l.pct} % — 80 % həddini keçib.`, {dev: d.id});
                if (d.kind === "ups" && l.onBattery) push("warn", "on-battery", `${d.name}: batareyadan işləyir (${l.battPct} %, ≈ ${l.runtimeMin} dəq).`, {dev: d.id});
                if (d.kind === "ups" && !d.power.on && R.isMounted(d)) push("warn", "ups-off", `${d.name}: UPS söndürülüb — çıxışlarda gərginlik yoxdur.`, {dev: d.id});
                const feedDead = !d.ports.find(p => p.media === "power")?.link && ["A", "B"].includes(d.cfg?.feed);   // xətt kəsilib — yuxarıda deyilib
                if (!st.fed[d.id] && R.isMounted(d) && !feedDead && !(d.kind === "ups" && l.onBattery)) push("warn", "no-input", `${d.name}: girişə qida gəlmir (xətt seçilməyib və ya kabel yoxdur).`, {dev: d.id});
                continue;
            }
            if (d.power.on && st.fed[d.id] === false) push("err", "no-power", `${d.name}: qida yoxdur.`, {dev: d.id});
            for (const p of paths) if (!p.poe && !p.psuOk && d.power.psus?.[p.psu]?.present !== false) push("err", "psu-fail", `${d.name}: ${p.psu} qida bloku nasazdır.`, {dev: d.id});
            const real = paths.filter(p => !p.poe && !p.implicit);
            if (real.length >= 2 && st.fed[d.id] && !st.implicit[d.id] && !P.isRedundant(paths)) {
                const live = real.filter(p => p.live).length;
                push("warn", "no-redundancy", live >= 2 ? `${d.name}: hər iki qida bloku eyni mənbədədir — ehtiyat yoxdur.` : `${d.name}: yalnız bir qida bloku işləyir — ehtiyat yoxdur.`, {dev: d.id});
            }
            if (d.faults?.some(f => f.type === "thermal-shutdown")) push("err", "thermal-shutdown", `${d.name}: qızdığı üçün özünü söndürüb.`, {dev: d.id});
            else if (typeof d._tempC === "number" && d._tempC >= T.T_WARN) push(d._tempC >= T.T_CRIT ? "err" : "warn", "overheat", `${d.name}: temperatur ${Math.round(d._tempC)} °C.`, {dev: d.id});
        }
        for (const rackId of Object.keys(lab.world.racks)) {
            const th = T.rackThermal(lab, rackId, draw);
            if (th.level !== "ok") push(th.level === "crit" ? "err" : "warn", "inlet-hot", `${lab.world.racks[rackId].name}: giriş havası ${String(th.inletC).replace(".", ",")} °C (tövsiyə ≤ 27 °C).`, {rack: rackId});
            if (R.overlaps(lab, rackId).length) push("err", "overlap", `${lab.world.racks[rackId].name}: cihazlar üst-üstə düşür.`, {rack: rackId});
        }
        for (const link of Object.values(lab.world.links)) {
            const issues = C.cableIssues(lab, link.id);
            if (issues.length) push(issues.includes("damaged") ? "err" : "warn", "cable", `${dev(link.a.dev)?.name || link.a.dev} ${link.a.port} ↔ ${dev(link.b.dev)?.name || link.b.dev} ${link.b.port}: ${C.ISSUE_TEXT[issues[0]] || issues[0]}`, {link: link.id, dev: link.a.dev});
        }
        return out;
    }

    lab.physical = {
        // rəf
        mount: (devId, rackId, u, opts) => R.mount(lab, devId, rackId, u, opts),
        unmount: devId => R.unmount(lab, devId),
        fits: (devId, rackId, u, opts) => R.fits(lab, devId, rackId, u, opts),
        freeUnits: (rackId, opts) => R.freeUnits(lab, rackId, opts),
        occupancy: rackId => R.occupancy(lab, rackId),
        setBlank: (rackId, u, on) => R.setBlank(lab, rackId, u, on),
        fillBlanks: rackId => R.fillBlanks(lab, rackId),
        heightOf: devId => (dev(devId) ? R.heightOf(lab, dev(devId)) : 0),
        // qida
        recompute, press, setPower, pullPsu, insertPsu, powerPath, load,
        redundant: devId => P.isRedundant(current().paths[devId]),
        watts: devId => current().draw[devId] || 0,
        setFeed(devId, feed) {
            const d = dev(devId);
            if (!d || !P.isProvider(d)) return false;
            if (feed === "A" || feed === "B") d.cfg.feed = feed; else delete d.cfg.feed;
            lab.changed("feed", {dev: devId});
            return true;
        },
        strict(on) {
            const room = P.roomOf(lab.world);
            if (on === undefined) return room.strictPower;
            room.strictPower = !!on;
            lab.changed("power-mode");
            return room.strictPower;
        },
        room: () => P.roomOf(lab.world),
        // istilik
        thermal: rackId => T.rackThermal(lab, rackId, draw),
        temp: devId => (dev(devId) ? Math.round(T.tempOf(lab, dev(devId), inletOf(dev(devId)))) : null),
        // kabel / SFP
        insertSfp: (devId, portId, sfpKey) => C.insertSfp(lab, devId, portId, sfpKey),
        removeSfp: (devId, portId) => C.removeSfp(lab, devId, portId),
        cableIssues: linkId => C.cableIssues(lab, linkId),
        cableOk: linkId => C.cableOk(lab, linkId),
        issueText: code => C.ISSUE_TEXT[code] || R.MOUNT_TEXT[code] || C.SFP_TEXT[code] || code,
        setLabel: (linkId, text) => C.setLabel(lab, linkId, text),
        setLength: (linkId, len) => C.setLength(lab, linkId, len),
        reseat: linkId => C.reseat(lab, linkId),
        replaceCable: (linkId, cableKey) => C.replaceCable(lab, linkId, cableKey),
        trace: (devId, portId) => C.trace(lab, devId, portId),
        suggestLength: (a, b) => G.suggestLength(lab, a, b),
        setRun: (a, b, metres) => G.setRun(lab, a, b, metres),
        lengthPresets: () => [...G.LENGTH_PRESETS],
        // nasazlıqlar və ümumi vəziyyət
        fault, clearFault, replaceFan, warnings,
    };

    lab.on("change", () => { if (!busy) recompute(); });
    lab.onTick(dt => {
        const st = current();
        let dirty = P.tickBatteries(lab, dt, st);
        const flipped = C.tickLoose(lab);
        const th = T.tickThermal(lab, dt, inletOf);
        for (const ev of th.events) {
            const d = dev(ev.dev);
            if (ev.type === "shutdown") lab.log(`${d.name}: temperatur həddi keçdi — cihaz qoruyucu rejimdə söndü.`, {level: "err", dev: d.id});
            else if (ev.type === "crit") lab.log(`${d.name}: kritik temperatur (${Math.round(d._tempC)} °C)!`, {level: "err", dev: d.id});
            else if (ev.type === "warn") lab.log(`${d.name}: temperatur yüksəkdir (${Math.round(d._tempC)} °C) — ventilyatorları və hava axınını yoxlayın.`, {level: "warn", dev: d.id});
        }
        if (flipped.length) for (const id of flipped) lab.changed("link-flap", {link: id});
        else if (th.events.length || th.roomMoved) lab.changed("thermal");
        else if (dirty) lab.changed("power");
    });
    registerChecks(lab);
    recompute();
    return lab.physical;
}
