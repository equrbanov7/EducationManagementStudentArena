// İT laboratoriyası — panellərin CANLI vəziyyəti: LED-lər və ekran mətnləri.
// applyState(root, lab, dev, opts) yalnız dəyişən [data-led]/[data-txt] qovşaqlarını yeniləyir (60 fps üçün).
// LED vəziyyətləri (data-s): off | g | gb (yanıb-sönən yaşıl) | a | ab | r | rb | b | bb; avtomat: on | trip;
// xətt nişanı: A | B | U (UPS-dən) | off.  Rənglər rack.css-dədir.

const up = dev => !!dev && dev.power.on && dev.power.fed !== false;
const fmt = (n, d = 1) => n.toFixed(d).replace(".", ",");

/** Portun link vəziyyəti: mühərrik varsa ondan, yoxdursa fiziki qatdan. → {oper:"up"|"down"|"admin-down"|"err", speed} */
export function portOper(lab, dev, port) {
    if (lab.engine?.portState) {
        try {
            const st = lab.engine.portState(dev.id, port.id);
            if (st && st.oper) return {oper: st.oper, speed: st.speed || port.speed, reason: st.reason};
        } catch (err) { /* mühərrik hələ hazır deyil — fiziki qiymətə keç */ }
    }
    if (!up(dev)) return {oper: "down"};
    if (port.admin === false) return {oper: "admin-down"};
    if (!port.link) return {oper: "down"};
    const P = lab.physical;
    let end = null, issues = [];
    if (P) {
        const tr = P.trace(dev.id, port.id);
        end = tr.end; issues = tr.issues;
    } else {
        const link = lab.world.links[port.link];
        end = link ? (link.a.dev === dev.id && link.a.port === port.id ? link.b : link.a) : null;
        if (link && link.ok === false) issues = ["damaged"];
    }
    const peer = end ? lab.world.devices[end.dev] : null;
    const pp = peer?.ports.find(p => p.id === end.port);
    if (!peer || !pp || issues.length || !up(peer) || pp.admin === false) return {oper: "down"};
    return {oper: "up", speed: Math.min(port.speed || 1000, pp.speed || port.speed || 1000)};
}

function psuIds(dev) { return Object.keys(dev.power.psus || {}); }

/** Bir cihazın bütün LED / mətn vəziyyətləri. opts.selected → UID (yer göstərici) LED-i yanıb-sönür. */
export function deviceState(lab, dev, opts = {}) {
    const P = lab.physical, on = up(dev), fed = dev.power.fed !== false;
    const faults = dev.faults || [];
    const has = t => faults.some(f => f.type === t);
    const paths = P ? P.powerPath(dev.id) : [];
    const temp = typeof dev._tempC === "number" ? dev._tempC : 0;
    const quiet = ["server", "nas", "ups"].includes(dev.kind);       // «!» LED-i yalnız nasazlıqda yanır
    const led = {}, txt = {};
    led.pwr = on ? "g" : fed && quiet && dev.kind !== "ups" ? "a" : "off";
    const psuBad = psuIds(dev).some(id => dev.power.psus[id].present !== false && (dev.power.psus[id].ok === false || has("psu-fail") && faults.some(f => f.type === "psu-fail" && (!f.psu || f.psu === id))));
    const boot = dev.os && ["post", "booting", "installer", "setup"].includes(dev.os.state);
    if (!on) led.sys = has("thermal-shutdown") && fed ? "rb" : "off";
    else if (has("fan-fail") || has("airflow-blocked") || temp >= 85 || dev.os?.state === "panic" || has("ups-fail")) led.sys = "r";
    else if (psuBad || temp >= 70 || has("battery-fail")) led.sys = "a";
    else if (boot) led.sys = "gb";
    else led.sys = quiet ? "off" : "g";
    led.fan = on ? (has("fan-fail") ? "r" : "g") : "off";
    led.uid = opts.selected ? "bb" : "off";
    led.screen = on ? (dev.os && dev.os.state && dev.os.state !== "running" ? "boot" : "on") : "off";
    led.wifi = on && dev.cfg?.ssids?.length ? "on" : "off";
    psuIds(dev).forEach((id, i) => {
        const st = dev.power.psus[id], path = paths.find(p => p.psu === id);
        const bad = st.ok === false || faults.some(f => f.type === "psu-fail" && (!f.psu || f.psu === id));
        let s = "off";
        if (st.present === false) s = "off";
        else if (bad) s = fed ? "a" : "off";
        else if (path?.live) s = "g";
        else if (fed) s = "ab";                                      // ikinci blok işləyir, bunda giriş yoxdur
        led[`psu:${id}`] = led[`psu:${i}`] = s;
    });
    for (const port of dev.ports) {
        if (port.media === "power" || port.media === "power-out") continue;
        if (port.role === "bmc") {                                    // BMC gözləmə qidasında da canlıdır
            const st = fed && port.link ? portOper(lab, {...dev, power: {...dev.power, on: true}}, port) : {oper: "down"};
            led[`link:${port.id}`] = st.oper === "up" ? "g" : "off";
            led[`act:${port.id}`] = st.oper === "up" ? "ab" : "off";
            continue;
        }
        const st = portOper(lab, dev, port);
        led[`link:${port.id}`] = st.oper === "up" ? (st.speed && port.speed && st.speed < port.speed ? "a" : "g") : st.oper === "err" ? "r" : "off";
        led[`act:${port.id}`] = st.oper === "up" ? "gb" : "off";
    }
    for (const bay of dev.hw?.bays || []) {
        const d = bay.disk;
        const rebuilding = (dev.hw.raid?.arrays || []).some(a => a.state === "rebuilding" && a.disks?.includes(bay.slot));
        led[`disk-act:${bay.slot}`] = d && on ? (dev.os?.state === "running" || rebuilding ? "gb" : "g") : "off";
        led[`disk-fault:${bay.slot}`] = d && on ? (d.ok === false ? "a" : rebuilding ? "ab" : "off") : "off";
    }
    if (dev.kind === "pdu" || dev.kind === "ups") {
        const l = P ? P.load(dev.id) : {watts: 0, pct: 0, live: false};
        const inlet = dev.ports.find(p => p.media === "power");
        const feed = inlet?.link ? "U" : dev.cfg?.feed === "A" || dev.cfg?.feed === "B" ? dev.cfg.feed : "off";
        led.feed = feed;
        txt.feed = feed === "off" ? "–" : feed === "U" ? "↯" : feed;
        led.breaker = dev.power.tripped ? "trip" : "on";
        led.pwr = dev.kind === "pdu" ? (fed ? "g" : "off") : led.pwr;
        for (const port of dev.ports) if (port.media === "power-out") led[`out:${port.id}`] = l.live ? "g" : "off";
        txt.amps = dev.power.tripped ? "OFF" : l.live ? fmt(l.watts / 230) : "--";
        if (dev.kind === "ups") {
            led["ups-line"] = fed ? "g" : "off";
            led["ups-batt"] = l.onBattery ? "ab" : dev.power.on ? "g" : "off";
            if (dev.power.tripped) led.sys = "r";
            const show = dev.power.on && (fed || (l.battPct ?? 0) > 0);
            txt.lcd1 = show ? (fed ? "GİRİŞ  230 V" : "GİRİŞ  YOXDUR") : "";
            txt.lcd2 = show ? (dev.power.tripped ? "HƏDDƏN ARTIQ YÜK" : `YÜK  ${l.pct} %  ${l.watts} Vt`) : "";
            txt.lcd3 = show ? `BATAREYA  ${l.battPct ?? 100} %` : "";
            txt.lcd4 = show ? (l.onBattery ? `QALIB ≈ ${l.runtimeMin} dəq` : "ŞƏBƏKƏ REJİMİ") : "";
        }
    }
    return {led, txt, on, fed, fans: has("fan-fail") ? "fail" : on ? "run" : "stop"};
}

/** root altındakı LED / mətn qovşaqlarını yeniləyir. Qovşaq siyahısı root-da keşlənir (struktur dəyişəndə root yenidən qurulur). */
export function applyState(root, lab, dev, opts = {}) {
    const st = deviceState(lab, dev, opts);
    const cache = root._itlState || (root._itlState = {
        leds: [...root.querySelectorAll("[data-led]")].map(el => [el, el.getAttribute("data-led")]),
        txts: [...root.querySelectorAll("[data-txt]")].map(el => [el, el.getAttribute("data-txt")]),
    });
    for (const [el, key] of cache.leds) {
        const v = st.led[key] || "off";
        if (el.getAttribute("data-s") !== v) el.setAttribute("data-s", v);
    }
    for (const [el, key] of cache.txts) {
        const v = st.txt[key] ?? "";
        if (el.textContent !== v) el.textContent = v;
    }
    const power = st.on ? "on" : st.fed ? "standby" : "dead";
    if (root.getAttribute("data-power") !== power) root.setAttribute("data-power", power);
    if (root.getAttribute("data-fans") !== st.fans) root.setAttribute("data-fans", st.fans);
    return st;
}

const MEDIA_AZ = {rj45: "RJ45 (mis)", sfp: "SFP yuvası (1G)", "sfp+": "SFP+ yuvası (10G)", console: "Konsol portu", usb: "USB", power: "Qida girişi (C14)",
    "power-out": "Qida çıxışı (C13)", fxo: "FXO — şəhər xətti", fxs: "FXS — analoq telefon", wifi: "Wi-Fi radio"};
const SPEED = v => (v >= 10000 ? "10 Gbit/s" : v >= 1000 ? "1 Gbit/s" : v ? `${v} Mbit/s` : "");

/** Portun üzərinə gələndə göstərilən məlumat — yalnız GÖZLƏ görünənlər (LED, taxılı kabel, modul). */
export function describePort(lab, dev, port) {
    const lines = [MEDIA_AZ[port.media] || port.media];
    if (port.role === "vga") lines[0] = "VGA (monitor)";
    if (port.poe && dev.kind !== "phone" && dev.kind !== "ap") lines.push("PoE+ verir");
    if (port.media === "sfp" || port.media === "sfp+") lines.push(port.sfp ? `Modul: ${lab.sfps[port.sfp]?.title || port.sfp}` : "Yuva boşdur (modul yoxdur)");
    const link = port.link ? lab.world.links[port.link] : null;
    if (link) {
        const other = link.a.dev === dev.id && link.a.port === port.id ? link.b : link.a;
        lines.push(`Kabel: ${lab.cables[link.cable]?.title || link.cable}${link.label ? ` «${link.label}»` : ""}`);
        lines.push(`O biri uc: ${lab.world.devices[other.dev]?.name || other.dev} ${other.port}`);
    } else lines.push("Kabel taxılmayıb");
    if (["rj45", "sfp", "sfp+"].includes(port.media) && port.role !== "pass") {
        const st = portOper(lab, dev, port);
        lines.push(st.oper === "up" ? `LED: yaşıl — link var${st.speed ? `, ${SPEED(st.speed)}` : ""}` : st.oper === "err" ? "LED: qırmızı — port xəta vəziyyətindədir" : "LED: sönülü — link yoxdur");
    }
    if (port.media === "power" && dev.power.psus?.[port.id]) {
        const st = dev.power.psus[port.id];
        if (st.present === false) lines.push("Qida bloku çıxarılıb");
    }
    return {title: `${dev.name} · ${port.id}`, lines};
}
