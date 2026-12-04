// İT laboratoriyası — fiziki qat: otağın «plan»ı və yeni kabelin təxmini uzunluğu (metr). DOM yoxdur.
//
// Plan «Server otağı» səhnəsi ilə eynidir: rəflər bir sırada durur (addım 0,6 m; rack.x metrlə verilibsə o
// götürülür), rəflər arası kabel yuxarıdakı kanaldan keçir. Rəfə bərkidilməmiş rəf avadanlığı serverxanadakı
// stenddədir; provayder / şəhər xətti girişi (demarkasiya) də oradadır; qalan hər şey (PC, telefon, divar
// rozetkası, AP…) iş otaqlarındadır — serverxanadan üfüqi kabel məsafəsi world.room.officeRunM (standart 30 m).
//
// Ssenari metadata-sı (lab.physical.setRun(a, b, metr) ilə yazılır): world.room.runs {"ra|rb": 1200, …}.
// Açar — əlifba sırası ilə iki ad: rəf id-si, cihaz id-si və ya "office" / "bench" / "demarc".
// Əvvəl cihaz cütü, sonra yer cütü axtarılır; tapılmasa həndəsədən hesablanır.
// Ssenarinin özü qoyduğu link.len-ə toxunulmur — bu yalnız əl ilə taxılan YENİ kabelin başlanğıc uzunluğudur.
import {roomOf} from "./physical_power.js";

const U_M = 0.04445, RACK_PITCH_M = 0.6, OFFICE_RUN_M = 30;
export const LENGTH_PRESETS = [1, 3, 5, 10, 30, 100, 300, 1200];
const DEMARC = new Set(["isp", "pstn"]);

const key = (a, b) => [String(a), String(b)].sort().join("|");
const endOf = e => (typeof e === "string" ? {dev: e.split(":")[0], port: e.split(":")[1]} : e || {});

/** Cihaz haradadır: rəf id-si | "bench" (serverxana stendi) | "demarc" | "office". */
export function siteOf(lab, dev) {
    if (!dev) return "office";
    if (dev.place?.rack && lab.world.racks[dev.place.rack]) return dev.place.rack;
    if (dev.place?.host && lab.world.devices[dev.place.host]) return siteOf(lab, lab.world.devices[dev.place.host]);
    if (DEMARC.has(dev.kind)) return "demarc";
    return lab.model(dev)?.rack ? "bench" : "office";
}

/** Standart uzunluğa yuvarlaqlaşdırma (yuxarı): 5 m-ə qədər 0,5 addımla, 20 m-ə qədər 1, sonra 5 m addımla. */
export function roundLength(m) {
    const step = m <= 5 ? 0.5 : m <= 20 ? 1 : 5;
    return Math.max(0.5, Math.round(Math.ceil(m / step - 1e-9) * step * 10) / 10);
}

function rackX(lab, rackId) {
    const rack = lab.world.racks[rackId];
    return typeof rack?.x === "number" ? rack.x : Object.keys(lab.world.racks).indexOf(rackId) * RACK_PITCH_M;
}
function centerU(lab, dev) {
    const h = lab.model(dev)?.rack?.u || 1;
    return dev.place.u ? dev.place.u + (h - 1) / 2 : null;           // u = 0 → şaquli PDU: bütün hündürlük boyu
}
function faceOf(dev, portId) {
    const rear = (dev.ports.find(p => p.id === portId)?.face || "front") === "rear";
    return rear !== (dev.place?.side === "rear") ? "rear" : "front";
}

/** İki yer (və ya cihaz) arasındakı trassanın uzunluğunu yazır; metr boş/0 olsa silir. */
export function setRun(lab, a, b, metres) {
    const room = roomOf(lab.world);
    if (!room.runs || typeof room.runs !== "object") room.runs = {};
    const n = Number(metres);
    if (Number.isFinite(n) && n > 0) room.runs[key(a, b)] = Math.round(n * 10) / 10;
    else delete room.runs[key(a, b)];
    lab.changed("run", {a, b});
    return room.runs[key(a, b)] ?? null;
}

/** a, b = {dev, port} | "dev:port". Yeni kabel üçün təxmini uzunluq (metr). */
export function suggestLength(lab, a, b) {
    const ea = endOf(a), eb = endOf(b), w = lab.world;
    const da = w.devices[ea.dev], db = w.devices[eb.dev];
    if (!da || !db) return 2;
    const room = roomOf(w), runs = room.runs || {};
    const sa = siteOf(lab, da), sb = siteOf(lab, db);
    const fixed = runs[key(da.id, db.id)] ?? (sa !== sb ? runs[key(sa, sb)] : undefined);
    if (typeof fixed === "number" && fixed > 0) return fixed;
    if (da === db) return 0.5;
    const ra = w.racks[sa], rb = w.racks[sb];
    if (ra && rb && sa === sb) {                                     // eyni rəf: yan kabel yoluna çıxıb qayıdır
        const ua = centerU(lab, da), ub = centerU(lab, db);
        const du = ua === null || ub === null ? 0 : Math.abs(ua - ub) * U_M;
        return roundLength(du + 0.4 + (faceOf(da, ea.port) !== faceOf(db, eb.port) ? 1 : 0));
    }
    if (ra && rb) {                                                  // qonşu rəflər: yuxarı kanala qalxır, üfüqi, enir
        const up = (rack, dev) => (rack.units - (centerU(lab, dev) ?? rack.units / 2)) * U_M + 0.3;
        return roundLength(up(ra, da) + up(rb, db) + Math.abs(rackX(lab, sa) - rackX(lab, sb)) + 0.5);
    }
    const office = typeof room.officeRunM === "number" && room.officeRunM > 0 ? room.officeRunM : OFFICE_RUN_M;
    if (sa === "office" && sb === "office") return 3;                // iş yerində: PC ↔ rozetka / telefon
    if (sa === "office" || sb === "office") return roundLength(office);   // üfüqi kabel serverxanaya qədər
    if (ra || rb) return sa === "demarc" || sb === "demarc" ? 5 : 3; // stend / giriş qutusu ↔ rəf
    return 2;                                                        // stenddə iki cihaz
}
