// Divarın istiliyi — hesab modeli (DOM-suz). Qatlar otaqdan küçəyə doğru sıralanır, qalınlıq mm.
// Stasionar istilik keçirmə (R, U, temperatur profili), Maqnus düsturu ilə şeh nöqtəsi və Qlazer üsulu ilə
// divarın içində kondensasiya. Təzyiq Pa, istilik seli W/m².

export const RSI = 0.13, RSE = 0.04, MAX_MM = 600, MAX_LAYERS = 7, DELTA = 2e-10, SLAB = 0.2, STOREY = 3, SLAB_L = 2.3;
/** l — λ, W/(m·K); mu — buxara müqavimət əmsalı; rho — kq/m³; dərsliklərdəki tipik qiymətlər. */
export const MATERIALS = {
    stone: {label: "Əhəngdaşı", l: 1.1, mu: 40, rho: 2000, min: 100, max: 500, d: 200, heavy: true},
    brick: {label: "Kərpic", l: 0.7, mu: 10, rho: 1700, min: 120, max: 510, d: 250, heavy: true},
    concrete: {label: "Beton", l: 2.3, mu: 100, rho: 2400, min: 100, max: 400, d: 200, heavy: true},
    wool: {label: "Mineral pambıq", l: 0.038, mu: 1, rho: 60, min: 20, max: 250, d: 100, ins: true},
    foam: {label: "Penoplast", l: 0.036, mu: 60, rho: 20, min: 20, max: 250, d: 100, ins: true},
    plaster: {label: "Suvaq", l: 0.8, mu: 15, rho: 1800, min: 10, max: 50, d: 20},
    air: {label: "Hava boşluğu", R: 0.18, sd: 0.01, rho: 1.2, min: 20, max: 60, d: 40},
    film: {label: "Buxar pərdəsi", R: 0, sd: 100, rho: 900, min: 1, max: 1, d: 1},
};
/** Dərəcə-gün: isitmə mövsümü üzrə (20 °C − orta küçə temperaturu) · gün, təxmini. */
export const CITIES = {baku: {label: "Bakı", hdd: 1800}, ganja: {label: "Gəncə", hdd: 2200}, nakhchivan: {label: "Naxçıvan", hdd: 2800}};
export const AREA = 100, GAS_KWH = 9.3, BOILER = 0.9;
export const START = Object.freeze({layers: [["plaster", 20], ["brick", 380], ["plaster", 20]], ti: 20, te: -5, rh: 50, slab: false, city: "baku", price: 0.125});
export const EXAM = {ti: 22, te: -15, rh: 55, U: 0.25, mm: 400, heavy: 190};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);
export const total = w => w.layers.reduce((a, l) => a + l[1], 0);
export const fit = (m, d) => clamp(Math.round(d / 10) * 10 || 1, MATERIALS[m].min, MATERIALS[m].max);
export function cleanWall(o) {
    const s = o && typeof o === "object" ? o : {}, D = START; let layers = (Array.isArray(s.layers) ? s.layers : []).filter(l => Array.isArray(l) && typeof l[0] === "string" && Object.hasOwn(MATERIALS, l[0]) && Number.isFinite(l[1])).slice(0, MAX_LAYERS).map(l => [l[0], fit(l[0], l[1])]);
    if (!layers.length) layers = D.layers.map(l => [...l]); while (total({layers}) > MAX_MM && layers.length > 1) layers.pop();
    return {layers, ti: num(s.ti, 16, 26, D.ti), te: num(s.te, -25, 10, D.te), rh: num(s.rh, 20, 90, D.rh), slab: s.slab === true, city: Object.hasOwn(CITIES, String(s.city)) ? s.city : D.city, price: num(s.price, 0.05, 1, D.price)};
}
export const layerR = ([m, d]) => (MATERIALS[m].l ? d / 1000 / MATERIALS[m].l : MATERIALS[m].R);
export const layerSd = ([m, d]) => (MATERIALS[m].mu ? d / 1000 * MATERIALS[m].mu : MATERIALS[m].sd);
/** Maqnus: doymuş buxarın təzyiqi (Pa) və şeh nöqtəsi (°C). */
export const psat = t => 611.2 * Math.exp(17.62 * t / (243.12 + t));
export function dewPoint(t, rh) { const g = Math.log(rh / 100) + 17.62 * t / (243.12 + t); return 243.12 * g / (17.62 - g); }
export const resistance = w => RSI + w.layers.reduce((a, l) => a + layerR(l), 0) + RSE;
/** Döşəmə plitəsinin en kəsiyi: otaqdan son daşıyıcı qata qədər hər şeyi deşir, yalnız ondan bayırdakı qatlar örtür. */
export function slabPath(w) { let k = -1; w.layers.forEach((l, i) => { if (MATERIALS[l[0]].heavy) k = i; }); const mm = w.layers.slice(0, k + 1).reduce((a, l) => a + l[1], 0), R = RSI + mm / 1000 / SLAB_L + w.layers.slice(k + 1).reduce((a, l) => a + layerR(l), 0) + RSE; return {mm, R, last: k}; }
/** Temperatur səthlərdə: otaq səthi, qatların sərhədləri, küçə səthi. */
export function temps(w) { const q = (w.ti - w.te) / resistance(w), out = [w.ti - q * RSI]; for (const l of w.layers) out.push(out.at(-1) - q * layerR(l)); return out; }
/** Divarın x mm dərinliyində temperatur. */
export function tempAt(w, x) { const t = temps(w); let a = 0; for (let i = 0; i < w.layers.length; i++) { const d = w.layers[i][1]; if (x <= a + d) return t[i] + (t[i + 1] - t[i]) * Math.max(0, x - a) / d; a += d; } return t.at(-1); }
/** Şeh nöqtəsi temperaturunun divardakı dərinliyi, mm; divarda yoxdursa null. */
export function dewDepth(w) { const td = dewPoint(w.ti, w.rh), t = temps(w); let a = 0; if (td >= t[0]) return null; for (let i = 0; i < w.layers.length; i++) { const d = w.layers[i][1]; if (td >= t[i + 1]) return a + d * (t[i] - td) / (t[i] - t[i + 1]); a += d; } return null; }
/** Qlazer üsulu: buxar təzyiqi xətti doyma əyrisini keçə bilmir (ən aşağı qabarıq zərf). {nodes, spots, rate q/(m²·gün), surface} */
export function glaser(w) {
    const t = temps(w), nodes = [{x: 0, s: 0, ps: psat(t[0])}]; let x = 0, s = 0;
    w.layers.forEach((l, i) => { const n = Math.max(1, Math.min(24, Math.ceil(l[1] / 10))), sd = layerSd(l); for (let k = 1; k <= n; k++) nodes.push({x: x + l[1] * k / n, s: s + sd * k / n, ps: psat(t[i] + (t[i + 1] - t[i]) * k / n), layer: i, edge: k === n}); x += l[1]; s += sd; });
    const pi = psat(w.ti) * w.rh / 100, pe = psat(w.te) * 0.8, pts = nodes.map(n => ({n, s: n.s, p: n.ps})); pts[0].p = Math.min(pi, pts[0].p); pts[pts.length - 1].p = Math.min(pe, pts.at(-1).p);
    const hull = []; for (const q of pts) { while (hull.length > 1) { const a = hull.at(-2), b = hull.at(-1); if ((b.p - a.p) * (q.s - a.s) >= (q.p - a.p) * (b.s - a.s) - 1e-9) hull.pop(); else break; } hull.push(q); }
    let j = 0; for (const n of nodes) { while (j < hull.length - 2 && n.s > hull[j + 1].s) j++; const a = hull[j], b = hull[j + 1]; n.p = Math.min(n.ps, b.s > a.s ? a.p + (b.p - a.p) * (n.s - a.s) / (b.s - a.s) : a.p); }
    const spots = []; for (let i = 1; i < hull.length - 1; i++) { const a = hull[i - 1], b = hull[i], c = hull[i + 1], g = DELTA * ((a.p - b.p) / (b.s - a.s) - (b.p - c.p) / (c.s - b.s)) * 8.64e7; if (g > 0.05) spots.push({x: b.n.x, g, layer: b.n.layer}); }
    return {nodes, spots, rate: spots.reduce((a, q) => a + q.g, 0), pi, pe, dry: pi};
}
export const WET = 1;                                                // bundan az kondensat (q/m²·gün) nəzərə alınmır
/** Bütün nəticələr. */
export function solve(w) {
    const R = resistance(w), U0 = 1 / R, dT = w.ti - w.te, b = slabPath(w), share = w.slab ? SLAB / STOREY : 0, U = (1 - share) * U0 + share / b.R, td = dewPoint(w.ti, w.rh), g = glaser(w), ts = w.ti - dT * U0 * RSI, tb = w.ti - dT / b.R * RSI;
    const year = U * CITIES[w.city].hdd * 24 / 1000, gas = year * AREA / BOILER / GAS_KWH;
    return {R, U0, U, q: U * dT, ts, tb, td, dew: dewDepth(w), g, surface: ts < td, slabWet: w.slab && tb < td, inside: g.rate >= WET, year, gas, cost: gas * w.price, mm: total(w), mass: w.layers.reduce((a, l) => a + l[1] / 1000 * MATERIALS[l[0]].rho, 0), slab: b, temps: temps(w)};
}
export const sameClimate = (a, b) => ["ti", "te", "rh"].every(k => a[k] === b[k]);
export const sameLayers = (a, b) => { const k = w => w.layers.map(l => l.join(":")).sort().join(); return k(a) === k(b); };
export const sameOrder = (a, b) => a.layers.map(l => l.join(":")).join() === b.layers.map(l => l.join(":")).join();
export const hasInsulation = w => w.layers.some(l => MATERIALS[l[0]].ins);
export const isExam = w => w.ti === EXAM.ti && w.te === EXAM.te && w.rh === EXAM.rh && w.slab;
/** İmtahanda çatışmayan şərtlər; boşdursa layihə qəbul olunur. */
export function examFaults(w) {
    const r = solve(w), f = []; if (r.U > EXAM.U) f.push("U hələ böyükdür"); if (r.mm > EXAM.mm) f.push("divar çox qalındır"); if (w.layers.filter(l => MATERIALS[l[0]].heavy).reduce((a, l) => a + l[1], 0) < EXAM.heavy) f.push("daşıyıcı qat nazikdir");
    if (r.surface || r.slabWet) f.push("otaq səthində şeh var"); if (r.inside) f.push("divarın içində kondensat yığılır"); return f;
}
