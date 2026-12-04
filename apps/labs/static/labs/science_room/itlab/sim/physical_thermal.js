// İT laboratoriyası — fiziki qat: istilik (rəfin giriş temperaturu, cihazın daxili temperaturu, qoruyucu sönmə).
// Sadələşdirilmiş, lakin istiqaməti düzgün model:
//   giriş °C = otaq (room.ambientC, soyutma qəzasında yüksəlir) + rəfin yükü (hər kVt ≈ +1,2 °C)
//              + isti havanın qayıtması (cihazlar arasındakı boş panelsiz açıq vahidlərin payı × yük × 1,6)
//   cihazın daxili °C → hədəfə eksponensial yaxınlaşır (τ ≈ 20 sim. saniyə):
//     hədəf = giriş + 18 + hündürlük payı + nasazlıqlar (fan-fail +55, airflow-blocked +50)
//   ≥ 70 °C xəbərdarlıq, ≥ 85 °C kritik, ≥ 90 °C-də 10 san qalarsa cihaz özünü söndürür
//   (power.on = false, fault {type:"thermal-shutdown"}). Temperatur dev._tempC keşində saxlanır.
import {devicesIn, gapInfo} from "./physical_rack.js";
import {roomOf, isProvider} from "./physical_power.js";

export const T_WARN = 70, T_CRIT = 85, T_SHUT = 90;
export const INLET_WARN = 27, INLET_CRIT = 32;          // tövsiyə olunan giriş ≤ 27 °C
const TAU = 20, SHUT_HOLD = 10, COOL_FAIL_MAX = 38;
const NO_HEAT = new Set(["patchpanel", "isp", "pstn", "wallport"]);

const hasFault = (dev, type) => !!dev.faults?.some(f => f.type === type);
const running = dev => dev.power.on && dev.power.fed !== false;

/** Rəfin istilik vəziyyəti. draw(dev) → Vt (fiziki qatın güc hesabı). */
export function rackThermal(lab, rackId, draw) {
    const room = roomOf(lab.world);
    const devs = devicesIn(lab, rackId);
    let watts = 0;
    for (const d of devs) watts += draw(d);
    const kw = watts / 1000;
    const {gaps, fraction} = gapInfo(lab, rackId);
    const recirc = Math.min(8, kw * 1.6 * fraction);
    const inletC = Math.round((room.ambientC + kw * 1.2 + recirc) * 10) / 10;
    const hotspots = [];
    for (const d of devs) {
        const t = d._tempC;
        if (typeof t === "number" && t >= T_WARN) hotspots.push({dev: d.id, tempC: Math.round(t), level: t >= T_CRIT ? "crit" : "warn"});
    }
    return {inletC, watts: Math.round(watts), btu: Math.round(watts * 3.412), gaps, recircC: Math.round(recirc * 10) / 10, hotspots,
        level: inletC >= INLET_CRIT ? "crit" : inletC >= INLET_WARN ? "warn" : "ok"};
}

export function targetTemp(lab, dev, inletC) {
    if (!running(dev) || isProvider(dev) && dev.kind === "pdu") return inletC;
    let t = inletC + 18 + Math.max(0, dev.place?.u || 0) * 0.08;
    if (hasFault(dev, "fan-fail")) t += 55;
    if (hasFault(dev, "airflow-blocked")) t += 50;
    return t;
}

export function tempOf(lab, dev, inletC) {
    return typeof dev._tempC === "number" ? dev._tempC : targetTemp(lab, {...dev, faults: []}, inletC);
}

/**
 * Zaman addımı. inletOf(dev) → giriş °C. Qaytarır: {events:[{dev, type:"warn"|"crit"|"cool"|"shutdown"}], shut:boolean}
 * (dünyanı dəyişir: _tempC, _tLevel, _hotT; sönmədə power.on və faults).
 */
export function tickThermal(lab, dt, inletOf) {
    const room = roomOf(lab.world);
    const cooling = room.faults.some(f => f.type === "cooling-fail");
    if (room.baseC === undefined) room.baseC = room.ambientC;
    const goal = cooling ? COOL_FAIL_MAX : room.baseC;
    let roomMoved = false;
    if (Math.abs(room.ambientC - goal) > 0.05) {
        const before = Math.round(room.ambientC);
        room.ambientC += Math.sign(goal - room.ambientC) * Math.min(Math.abs(goal - room.ambientC), dt * (cooling ? 0.12 : 0.3));
        roomMoved = Math.round(room.ambientC) !== before;
    }
    const k = 1 - Math.exp(-dt / TAU);
    const events = [];
    for (const dev of Object.values(lab.world.devices)) {
        if (NO_HEAT.has(dev.kind)) continue;
        const inlet = inletOf(dev);
        const target = targetTemp(lab, dev, inlet);
        if (typeof dev._tempC !== "number") dev._tempC = targetTemp(lab, {...dev, faults: []}, inlet);
        dev._tempC += (target - dev._tempC) * k;
        const level = dev._tempC >= T_CRIT ? "crit" : dev._tempC >= T_WARN ? "warn" : "ok";
        if (level !== (dev._tLevel || "ok")) {
            events.push({dev: dev.id, type: level === "ok" ? "cool" : level});
            dev._tLevel = level;
        }
        if (dev._tempC >= T_SHUT && running(dev)) {
            dev._hotT = (dev._hotT || 0) + dt;
            if (dev._hotT >= SHUT_HOLD) {
                dev.power.on = false;
                dev._hotT = 0;
                dev.faults = (dev.faults || []).filter(f => f.type !== "thermal-shutdown");
                dev.faults.push({type: "thermal-shutdown", at: Math.round(lab.world.clock), tempC: Math.round(dev._tempC)});
                events.push({dev: dev.id, type: "shutdown"});
            }
        } else dev._hotT = 0;
    }
    return {events, roomMoved};
}
