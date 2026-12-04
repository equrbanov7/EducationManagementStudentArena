// NOS CLI — cihazın konsol jurnalı (%LINK-3-UPDOWN, %LINEPROTO-5-UPDOWN, %SYS-5-CONFIG_I …).
// Vəziyyət dünyada saxlanmır: modul-lokal WeakMap (cihaz obyekti üzrə) — saxlamada itir, yükləmədə sıfırdan başlayır.
import {longName} from "./ifnames.js";
import {stamp} from "./util.js";
import {ifRows} from "./view.js";

const trackers = new WeakMap();

/** {states: Map<ifId,{status,proto}>|null, buf: string[], boots: number} */
export function tracker(dev) {
    let trk = trackers.get(dev);
    if (!trk) trackers.set(dev, trk = {states: null, buf: [], boots: 0});
    return trk;
}

function uptime(lab, dev) {
    return lab.world.clock - (dev.nv?.bootAt || 0);
}

export function logMsg(lab, dev, facility, text) {
    const trk = tracker(dev);
    trk.buf.push(`${stamp(uptime(lab, dev))}: %${facility}: ${text}`);
    if (trk.buf.length > 200) trk.buf.splice(0, trk.buf.length - 200);
}

/**
 * İnterfeys vəziyyətlərini əvvəlki baxışla müqayisə edir və dəyişənlər üçün jurnal sətirləri yazır.
 * Tənbəl işləyir (sessiya əmrdən sonra / terminal yenilənəndə çağırır) — aradakı qısa «flap»-lar görünmür.
 */
export function syncLinks(lab, dev) {
    const trk = tracker(dev);
    const now = new Map(ifRows(lab, dev).map(r => [r.id, {status: r.status, proto: r.proto}]));
    const prev = trk.states;
    trk.states = now;
    if (!prev) return;
    for (const [id, cur] of now) {
        const old = prev.get(id);
        if (!old) continue;
        const name = longName(id);
        if (old.status !== cur.status) {
            if (cur.status === "administratively down") logMsg(lab, dev, "LINK-5-CHANGED", `Interface ${name}, changed state to administratively down`);
            else logMsg(lab, dev, "LINK-3-UPDOWN", `Interface ${name}, changed state to ${cur.status}`);
        }
        if (old.proto !== cur.proto) logMsg(lab, dev, "LINEPROTO-5-UPDOWN", `Line protocol on Interface ${name}, changed state to ${cur.proto}`);
    }
}

/** Yenidən yüklənmə: sayğac artır (açıq sessiyalar bunu görüb başlanğıc vəziyyətinə qayıdır), keçid izləri sıfırlanır. */
export function markBoot(dev) {
    const trk = tracker(dev);
    trk.boots++;
    trk.states = null;
    trk.buf.length = 0;
}
