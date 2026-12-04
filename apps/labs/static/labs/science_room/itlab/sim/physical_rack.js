// İT laboratoriyası — fiziki qat: 42U rəf (quraşdırma qaydaları). DOM yoxdur.
// Yer modeli: dev.place = {rack, u, side}
//   u ≥ 1   — cihazın ALT vahidi (1 = rəfin dibi); hündürlük kataloqdan (rack.u).
//   side    — "front" | "rear": qısa (short) cihaz rəfin yalnız bir tərəfini tutur, ona görə eyni U-da
//             öndə patch panel, arxada üfüqi PDU ola bilər. Tam dərinlikli (full) cihaz hər iki tərəfi tutur.
//   u === 0 — «0U» şaquli PDU: side = "left" | "right" (rəfin arxa yan dirəyində, U tutmur).
// Boş panellər (blanking): rack.blanks = [u, …] — ön tərəfdə boş U-nu bağlayır (isti havanın qayıtmasının qarşısı).

export const U_MM = 44.45;
export const HEAVY_KG = 20;          // bundan ağır cihaz rəfin aşağı hissəsində olmalıdır
export const HEAVY_MAX_U = 12;       // «aşağı hissə» = ilk 12 U

const KIND_WEIGHT = {server: 18, nas: 9, ups: 32, l3switch: 6, switch: 4.5, router: 5, firewall: 5, pbx: 4, pdu: 3, patchpanel: 1.5, kvm: 3};

export const MOUNT_TEXT = {
    "no-device": "Cihaz tapılmadı.",
    "no-rack": "Rəf tapılmadı.",
    "not-rackable": "Bu cihaz rəfə quraşdırılmır — masaüstü/divar cihazıdır.",
    "out-of-range": "Cihaz rəfin hüdudlarından kənara çıxır.",
    "overlap": "Bu vahidlər artıq tutulub.",
    "side-busy": "Rəfin bu yan dirəyində artıq şaquli PDU var.",
    "bad-side": "Yanlış tərəf göstərilib.",
    "heavy-high": "Ağır cihaz yuxarıda quraşdırılıb — rəf aşa bilər. Ağır avadanlığı (UPS, server) aşağı vahidlərə qoyun.",
    "cabled": "Cihazın kabelləri taxılı qalıb — çıxararkən kabelləri dartmayın.",
    "live": "Cihaz işlək vəziyyətdə rəfdən çıxarıldı.",
};

export function rackSpecOf(lab, dev) {
    return lab.model(dev)?.rack || null;
}
export function heightOf(lab, dev) {
    return Math.max(1, Math.round(rackSpecOf(lab, dev)?.u || 1));
}
export function isShort(lab, dev) {
    return rackSpecOf(lab, dev)?.depth === "short";
}
export function weightOf(lab, dev) {
    const m = lab.model(dev);
    return m?.weightKg ?? KIND_WEIGHT[dev.kind] ?? 3;
}
export function isZeroU(dev) {
    return !!dev.place?.rack && dev.place.u === 0;
}
export function isMounted(dev) {
    return !!dev?.place?.rack && Number.isInteger(dev.place.u);
}

/** Rəfdəki cihazlar (aşağıdan yuxarı). */
export function devicesIn(lab, rackId) {
    return Object.values(lab.world.devices)
        .filter(d => d.place?.rack === rackId && Number.isInteger(d.place.u))
        .sort((a, b) => a.place.u - b.place.u);
}

/** Tutulma xəritəsi: occ[u] = {front: devId|"blank"|null, rear: devId|null}; ignore — nəzərə alınmayan cihaz. */
export function occupancy(lab, rackId, ignore = null) {
    const rack = lab.world.racks[rackId];
    const occ = [];
    if (!rack) return occ;
    for (let u = 1; u <= rack.units; u++) occ[u] = {front: null, rear: null};
    for (const u of rack.blanks || []) if (occ[u]) occ[u].front = "blank";
    for (const dev of devicesIn(lab, rackId)) {
        if (dev.id === ignore || dev.place.u < 1) continue;
        const h = heightOf(lab, dev), short = isShort(lab, dev), side = dev.place.side === "rear" ? "rear" : "front";
        for (let u = dev.place.u; u < dev.place.u + h && u <= rack.units; u++) {
            if (!short || side === "front") occ[u].front = occ[u].front && occ[u].front !== "blank" ? occ[u].front : dev.id;
            if (!short || side === "rear") occ[u].rear = occ[u].rear || dev.id;
        }
    }
    return occ;
}

/** Rəfdə üst-üstə düşən cihaz cütləri (ssenari dünyanı birbaşa yazıbsa belə aşkar olunur). */
export function overlaps(lab, rackId) {
    const rack = lab.world.racks[rackId];
    const seen = {}, out = [];
    if (!rack) return out;
    for (const dev of devicesIn(lab, rackId)) {
        if (dev.place.u < 1) continue;
        const h = heightOf(lab, dev), short = isShort(lab, dev), side = dev.place.side === "rear" ? "rear" : "front";
        for (let u = dev.place.u; u < dev.place.u + h; u++) {
            for (const s of short ? [side] : ["front", "rear"]) {
                const key = `${u}:${s}`;
                if (seen[key] && seen[key] !== dev.id && !out.some(p => p[0] === seen[key] && p[1] === dev.id)) out.push([seen[key], dev.id]);
                seen[key] = seen[key] || dev.id;
            }
            if (u > rack.units) out.push([dev.id, dev.id]);
        }
    }
    return out;
}

function fail(error, extra = {}) {
    return {ok: false, error, detail: MOUNT_TEXT[error] || error, ...extra};
}

/** Cihaz bu yerə sığırmı? → {ok, error?, detail?, with?, warnings:[code]} (dünyanı dəyişmir). */
export function fits(lab, devId, rackId, u, opts = {}) {
    const dev = lab.world.devices[devId], rack = lab.world.racks[rackId];
    if (!dev) return fail("no-device");
    if (!rack) return fail("no-rack");
    if (!rackSpecOf(lab, dev)) return fail("not-rackable");
    if (u === 0) {                                              // 0U şaquli PDU
        if (dev.kind !== "pdu") return fail("not-rackable");
        const side = opts.side === "right" ? "right" : opts.side === "left" || !opts.side ? "left" : null;
        if (!side) return fail("bad-side");
        const taken = devicesIn(lab, rackId).find(d => d.id !== devId && d.place.u === 0 && d.place.side === side);
        if (taken) return fail("side-busy", {with: taken.id});
        return {ok: true, warnings: [], side};
    }
    const h = heightOf(lab, dev), short = isShort(lab, dev);
    const side = short && opts.side === "rear" ? "rear" : "front";
    if (opts.side && !["front", "rear"].includes(opts.side)) return fail("bad-side");
    if (!Number.isInteger(u) || u < 1 || u + h - 1 > rack.units) return fail("out-of-range");
    const occ = occupancy(lab, rackId, devId);
    for (let i = u; i < u + h; i++) {
        const cell = occ[i];
        const front = cell.front && cell.front !== "blank" ? cell.front : null;
        const hit = short ? (side === "front" ? front : cell.rear) : front || cell.rear;
        if (hit) {
            const other = lab.world.devices[hit];
            return fail("overlap", {with: hit, detail: `${MOUNT_TEXT.overlap} U${i}: ${other?.name || hit}.`});
        }
    }
    const warnings = [];
    if (heavyTooHigh(lab, dev, rackId, u)) warnings.push("heavy-high");
    return {ok: true, warnings, side};
}

export function mount(lab, devId, rackId, u, opts = {}) {
    const res = fits(lab, devId, rackId, u, opts);
    if (!res.ok) return res;
    const dev = lab.world.devices[devId], rack = lab.world.racks[rackId];
    dev.place = {...dev.place, rack: rackId, u, side: res.side};
    if (u > 0 && rack.blanks?.length) {                         // cihazın yerindəki boş panellər çıxarılır
        const h = heightOf(lab, dev);
        rack.blanks = rack.blanks.filter(b => b < u || b >= u + h || res.side === "rear");
    }
    if (dev.kind === "pdu") dev.power.on = true;                 // PDU-da ayrıca güc düyməsi yoxdur
    for (const w of res.warnings) lab.log(`${dev.name}: ${MOUNT_TEXT[w]}`, {level: "warn", dev: devId});
    lab.changed("mount", {dev: devId, rack: rackId});
    return res;
}

/** Rəfdən çıxarır. Kabellər taxılı qala bilər (real həyatda da belədir) — xəbərdarlıq qaytarılır. */
export function unmount(lab, devId) {
    const dev = lab.world.devices[devId];
    if (!dev) return fail("no-device");
    if (!isMounted(dev)) return {ok: true, warnings: []};
    const warnings = [];
    if (dev.ports.some(p => p.link)) warnings.push("cabled");
    if (dev.power.on && dev.power.fed !== false && dev.kind !== "pdu" && dev.kind !== "patchpanel") warnings.push("live");
    const rackId = dev.place.rack;
    dev.place = {...dev.place, rack: null, u: null};
    delete dev.place.side;
    for (const w of warnings) lab.log(`${dev.name}: ${MOUNT_TEXT[w]}`, {level: "warn", dev: devId});
    lab.changed("unmount", {dev: devId, rack: rackId});
    return {ok: true, warnings};
}

/**
 * Boş yerlər: h hündürlüklü cihazın ALT vahidi ola biləcək U-lar (aşağıdan yuxarı).
 * opts: {h=1, side:"front"|"rear"|"both"(default), ignore: devId}
 */
export function freeUnits(lab, rackId, opts = {}) {
    const rack = lab.world.racks[rackId];
    if (!rack) return [];
    const h = opts.h || 1, side = opts.side || "both";
    const occ = occupancy(lab, rackId, opts.ignore || null);
    const free = u => {
        const c = occ[u];
        if (!c) return false;
        const front = !c.front || c.front === "blank";
        return side === "front" ? front : side === "rear" ? !c.rear : front && !c.rear;
    };
    const out = [];
    for (let u = 1; u + h - 1 <= rack.units; u++) {
        let ok = true;
        for (let i = u; i < u + h; i++) if (!free(i)) { ok = false; break; }
        if (ok) out.push(u);
    }
    return out;
}

/** Ağır cihaz yuxarıdadır, halbuki aşağıda (ilk 12 U-da) ona yer var → rəfin ağırlıq mərkəzi lazımsız qalxır. */
export function heavyTooHigh(lab, dev, rackId = dev.place?.rack, u = dev.place?.u) {
    if (!rackId || !(u > HEAVY_MAX_U) || weightOf(lab, dev) < HEAVY_KG) return false;
    const h = heightOf(lab, dev);
    return freeUnits(lab, rackId, {h, ignore: dev.id}).some(x => x + h - 1 <= HEAVY_MAX_U);
}

/** Boş panel taxır/çıxarır (yalnız boş ön vahidə). */
export function setBlank(lab, rackId, u, on = true) {
    const rack = lab.world.racks[rackId];
    if (!rack || u < 1 || u > rack.units) return false;
    const set = new Set(rack.blanks || []);
    if (on) {
        if (occupancy(lab, rackId)[u].front && !set.has(u)) return false;
        set.add(u);
    } else set.delete(u);
    rack.blanks = [...set].sort((a, b) => a - b);
    lab.changed("blank", {rack: rackId});
    return true;
}

/** Cihazlar arasındakı açıq (boş panelsiz) ön vahidlərin sayı — isti havanın önə qayıtması üçün yol. */
export function openGaps(lab, rackId) {
    return gapInfo(lab, rackId).gaps;
}

/** {gaps, span, fraction}: avadanlıq tutan zonada açıq vahidlərin payı (0…1). */
export function gapInfo(lab, rackId) {
    const occ = occupancy(lab, rackId);
    let lo = 0, hi = 0;
    for (let u = 1; u < occ.length; u++) if (occ[u].front && occ[u].front !== "blank") { lo = lo || u; hi = u; }
    let gaps = 0;
    for (let u = lo + 1; u < hi; u++) if (!occ[u].front) gaps++;
    const span = lo ? hi - lo + 1 : 0;
    return {gaps, span, fraction: span ? gaps / span : 0};
}

/** Bütün aralıq boşluqları boş panellə bağlayır → taxılan panel sayı. */
export function fillBlanks(lab, rackId) {
    const rack = lab.world.racks[rackId];
    if (!rack) return 0;
    const occ = occupancy(lab, rackId);
    let lo = 0, hi = 0, n = 0;
    for (let u = 1; u < occ.length; u++) if (occ[u].front && occ[u].front !== "blank") { lo = lo || u; hi = u; }
    const set = new Set(rack.blanks || []);
    for (let u = lo + 1; u < hi; u++) if (!occ[u].front) { set.add(u); n++; }
    if (n) { rack.blanks = [...set].sort((a, b) => a - b); lab.changed("blank", {rack: rackId}); }
    return n;
}
