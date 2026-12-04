// İT laboratoriyası — interfeys xəta sayğacları (`show interfaces`: input errors / CRC / interface resets).
// Boş birləşdirici (link.loose) linki dövri salır: hər düşmədə yarımçıq kadrlar CRC xətası verir, link qalxmış
// olanda da təmas pis olduğu üçün xətalar yavaş-yavaş artır — link «up» görünsə belə sayğac problemi göstərir.
// Sayğaclar iş vaxtı yaddaşındadır (saxlamaya yazılmır; real cihazda da yenidən yüklənəndə sıfırlanır) və
// determinikdir: yalnız dünya saatından və hadisələrin sayından asılıdır.
import {getSnap, runtime} from "./net_snapshot.js";
import {segments, isPassive, DATA_MEDIA} from "./l1.js";

const seedOf = port => parseInt(String(port?.mac || "0").replace(/[^0-9a-f]/gi, "").slice(-4) || "0", 16) || 0;
const keyOf = (devId, portId) => `${devId}:${portId}`;

function rowOf(lab, devId, portId) {
    const map = runtime(lab).counters, key = keyOf(devId, portId);
    if (!map.has(key)) map.set(key, {crc: 0, input: 0, resets: 0, flaps: 0});
    return map.get(key);
}

/** Kabelin (patch paneldən keçən seqmentin) aktiv data ucları: [{dev, port, spec}] */
function dataEnds(lab, linkId) {
    const world = lab.world, link = world.links[linkId];
    if (!link) return [];
    const seg = segments(getSnap(lab)).byLink.get(linkId);
    const out = [];
    for (const end of seg ? [seg.a, seg.b] : [link.a, link.b]) {
        const dev = end ? world.devices[end.dev] : null, spec = dev?.ports.find(p => p.id === end.port);
        if (dev && spec && !isPassive(dev) && DATA_MEDIA.has(spec.media)) out.push({dev: dev.id, port: spec.id, spec});
    }
    return out;
}

/** Link düşdü / qalxdı (fiziki qatın «link-flap» hadisəsi). */
function onFlap(lab, linkId) {
    const link = lab.world.links[linkId];
    if (!link) return;
    for (const end of dataEnds(lab, linkId)) {
        const row = rowOf(lab, end.dev, end.port);
        if (link.ok === false) {                              // düşmə anı: yarımçıq kadrlar
            row.flaps++;
            const burst = 6 + ((seedOf(end.spec) + row.flaps * 7) % 19);
            row.crc += burst;
            row.input += burst + (row.flaps % 4);
        } else row.resets++;                                  // qalxma: interfeys yenidən başladı
    }
}

/** Boş birləşdiricili, amma hazırda qalxmış linkdə fon xətaları. */
function noise(lab, dt) {
    const secs = Math.max(1, Math.round(Number(dt) || 0));
    let segs = null;
    for (const link of Object.values(lab.world.links)) {
        if (!link.loose || link.ok === false || link.fault === "cut") continue;
        segs = segs || segments(getSnap(lab));
        if (!segs.byLink.get(link.id)?.up) continue;
        for (const end of dataEnds(lab, link.id)) {
            const row = rowOf(lab, end.dev, end.port), n = secs * (1 + (seedOf(end.spec) % 3));
            row.crc += n;
            row.input += n;
        }
    }
}

export function installCounters(lab) {
    lab.on("change", evt => { if (evt?.kind === "link-flap" && evt.link) onFlap(lab, evt.link); });
    lab.onTick(dt => noise(lab, dt));
}

/** counters(devId, portId) → {crc, input, resets, flaps} (heç nə olmayıbsa sıfırlar). */
export function countersOf(lab, devId, portId) {
    const row = runtime(lab).counters.get(keyOf(devId, portId));
    return row ? {...row} : {crc: 0, input: 0, resets: 0, flaps: 0};
}

/** `clear counters`: cihazın (və ya hamının) sayğaclarını sıfırlayır. */
export function clearCounters(lab, devId) {
    const map = runtime(lab).counters;
    for (const key of [...map.keys()]) if (!devId || key.startsWith(`${devId}:`)) map.delete(key);
}
