// İT laboratoriyası — şəbəkə mühərrikinin «anlıq görüntüsü» (snapshot).
// Bütün hesablamalar tənbəldir və `world.rev`-ə bağlı keşlənir: dünya dəyişəndə (lab.changed) köhnə görüntü atılır.
// Dünyanın özünə heç nə yazılmır — keşlər modul səviyyəli WeakMap-dədir (dünya saf JSON qalır).
import {deviceUp} from "./world.js";

const snaps = new WeakMap();      // world → snap
const runtimes = new WeakMap();   // world → {nat, dhcp, counters}  (rev-dən asılı olmayan iş vaxtı vəziyyəti; saxlamaya yazılmır)

/**
 * Cihazların «həyat əlamətləri»nin ucuz izi (qida düyməsi, qida, ƏS vəziyyəti). Bəzi altsistemlər yoxlama zamanı
 * ƏS vəziyyətini müvəqqəti dəyişir və `lab.changed` çağırmır — bu iz sayəsində keş yenə düzgün qalır.
 */
function vitals(world) {
    let h = 7;
    for (const id in world.devices) {
        const d = world.devices[id], s = d.os ? String(d.os.state || "") : "", b = d.boot ? String(d.boot.state || "") : "";
        const bits = (d.power?.on ? 1 : 0) | (d.power?.fed === false ? 2 : 0) | (s.length << 2) | ((s.charCodeAt(0) || 0) << 7) |
            ((s.charCodeAt(s.length - 1) || 0) << 14) | (b.length << 21);
        h = (Math.imul(h, 31) + bits) | 0;
    }
    return h;
}

export function getSnap(lab) {
    const world = lab.world, v = vitals(world);
    let snap = snaps.get(world);
    if (!snap || snap.rev !== world.rev || snap.vitals !== v) {
        snap = {lab, world, rev: world.rev, vitals: v, memo: new Map()};
        snaps.set(world, snap);
    }
    return snap;
}

export function invalidate(lab) { snaps.delete(lab.world); }

/** Görüntü daxilində bir dəfə hesablanan dəyər. */
export function memo(snap, key, build) {
    if (snap.memo.has(key)) return snap.memo.get(key);
    const value = build();
    snap.memo.set(key, value);
    return value;
}

export function runtime(lab) {
    let rt = runtimes.get(lab.world);
    if (!rt) { rt = {nat: new Map(), dhcp: new Map(), counters: new Map()}; runtimes.set(lab.world, rt); }
    return rt;
}

export const modelOf = (snap, dev) => snap.lab.models[dev?.model] || null;
export const hasCap = (snap, dev, cap) => !!modelOf(snap, dev)?.caps?.includes(cap);
export const displayName = dev => dev?.cfg?.hostname || dev?.name || dev?.id || "?";

/**
 * Cihaz elektrik baxımından işləyirmi. Bulud cihazları (provayder, PSTN) həmişə işləyir;
 * virtual maşın yalnız ana serveri işləyəndə (qida + hipervizor yüklənib) və özü «açıq» olanda işləyir.
 */
export function powered(snap, dev) {
    if (!dev) return false;
    if (hasCap(snap, dev, "always-on")) return true;
    if (dev.place?.host) {
        const host = snap.world.devices[dev.place.host];
        return !!host && deviceUp(host) && (!host.os || host.os.state === "running") && dev.power?.on !== false;
    }
    return deviceUp(dev);
}

/** Hostun L3 səviyyəsində cavab verməsi: qida var + (ƏS yoxdur və ya ƏS işləyir) + yüklənmə bitib. */
export function liveness(snap, dev) {
    if (!powered(snap, dev)) return {alive: false, why: "power-off"};
    if (dev.os && dev.os.state !== "running") return {alive: false, why: "not-booted"};
    if (dev.boot && dev.boot.state && dev.boot.state !== "ready") return {alive: false, why: "not-booted"};
    return {alive: true, why: "ok"};
}
