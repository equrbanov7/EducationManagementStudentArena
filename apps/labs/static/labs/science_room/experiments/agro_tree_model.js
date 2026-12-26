// Ağac ölçmə (taksasiya) · model: klinometrlə hündürlük (triqonometriya), 1,3 m-də diametr, en kəsiyi sahəsi,
// gövdənin həcmi V = g·h·f və sınaq meydançasından hektara ehtiyat. DOM yoxdur; təsadüf toxumludur.
export const EYE = 1.6, BH = 1.3, XMAX = 60, DMIN = 3, COUNT = 7;
export const PLOT = {x0: 17, x1: 42, depth: 20, ha: 0.05};        // 25 m × 20 m = 0,05 ha
export const TOL = {h: 0.05, d: 0.02, v: 0.08, stock: 0.08, tape: 0.05};
export const SPECIES = [
    {id: "sam", label: "Şam", f: 0.46, conifer: true}, {id: "palid", label: "Palıd", f: 0.5, conifer: false},
    {id: "fistiq", label: "Fıstıq", f: 0.48, conifer: false}, {id: "veles", label: "Vələs", f: 0.47, conifer: false},
];
export const species = id => SPECIES.find(s => s.id === id) || SPECIES[0];
export function seeded(n) { let a = n >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453; return s - Math.floor(s); };
const round = (v, step) => Math.round(v / step) * step;
const deg = r => (r * 180) / Math.PI, rad = d => (d * Math.PI) / 180;

/** Sınaq meydançası: COUNT ağac. Hər ağac: {i, x (m), sp, H (m), d (sm, 1,3 m-də)}. */
export function createPlot(seed = 1) {
    const rnd = seeded(seed), trees = [], gap = (PLOT.x1 - PLOT.x0 - 2) / (COUNT - 1);
    for (let i = 0; i < COUNT; i++) {
        const sp = SPECIES[Math.floor(rnd() * SPECIES.length)], H = round(14 + rnd() * 16, 0.1);
        trees.push({i, x: round(PLOT.x0 + 1 + i * gap + (rnd() - 0.5) * 1.2, 0.1), sp: sp.id, H, d: round(H * (1.2 + rnd() * 0.5), 0.1)});
    }
    return trees;
}
/** Gövdənin h hündürlüyündəki diametri, sm: dibdə qalınlaşma, yuxarıda nazilmə. */
export function diameterAt(tree, h) {
    if (h <= BH) return tree.d * (1 + 0.35 * ((BH - h) / BH) ** 2);
    return tree.d * Math.pow(Math.max(0, (tree.H - h) / (tree.H - BH)), 0.75);
}
/** Lentin göstərdiyi çevrə uzunluğu, sm (0,1 sm dəqiqliklə). */
export const tape = (tree, h) => round(Math.PI * diameterAt(tree, h), 0.1);

/**
 * Klinometrin göstəricisi. xo — müşahidəçinin yeri (m). Qayıdır: {D, top, base (°), topP, baseP (%)}.
 * Əl cihazının xətası ±0,5°; ağaca çox yaxın duranda (bucaq 58°-dən dik) təpə budaqların arxasında qalır,
 * baxış yaxın budağa düşür və bucaq şişir.
 */
export function measure(tree, xo) {
    const D = Math.max(DMIN, round(Math.abs(xo - tree.x), 0.1)), key = Math.round(D * 10);
    let top = deg(Math.atan((tree.H - EYE) / D)) + (hash(tree.i + 1, key) - 0.5);
    if (top > 58) top += 0.15 * (top - 58);
    const base = deg(Math.atan(-EYE / D)) + (hash(tree.i + 31, key) - 0.5) * 0.4;
    return {D, top: round(top, 0.5), base: round(base, 0.5), topP: Math.round(100 * Math.tan(rad(top))), baseP: Math.round(100 * Math.tan(rad(base)))};
}
/** h = D·(tg α − tg β); faiz şkalası 100·tg-dir. */
export const heightFrom = (D, topP, baseP) => (D * (topP - baseP)) / 100;
/** En kəsiyi sahəsi, m² (d sm ilə). */
export const basal = d => (Math.PI * (d / 100) ** 2) / 4;
/** Gövdənin həcmi, m³: V = g·h·f. */
export const volume = (d, h, f) => basal(d) * h * f;
export const trueVolume = tree => volume(tree.d, tree.H, species(tree.sp).f);
export const stockPerHa = trees => trees.reduce((s, t) => s + trueVolume(t), 0) / PLOT.ha;
export const basalPerHa = trees => trees.reduce((s, t) => s + basal(t.d), 0) / PLOT.ha;
export const relErr = (got, want) => (got - want) / want;
const within = (got, want, tol) => Number.isFinite(got) && Math.abs(relErr(got, want)) <= tol + 1e-9;

/** Jurnal sətri: {t, D, top, topP, baseP, th, C, h, d, v} — h, d, v tələbənin yazdığı ədədlərdir (və ya null). */
export function makeRow(tree, xo, th, entry = {}) {
    const m = measure(tree, xo), n = v => (Number.isFinite(v) && v > 0 ? v : null);
    return {t: tree.i, D: m.D, top: m.top, topP: m.topP, baseP: m.baseP, th: round(th, 0.05), C: tape(tree, th), h: n(entry.h), d: n(entry.d), v: n(entry.v)};
}
export const heightOk = (row, trees) => !!trees[row.t] && within(row.h, trees[row.t].H, TOL.h);
export const dbhOk = (row, trees) => !!trees[row.t] && Math.abs(row.th - BH) <= TOL.tape + 1e-9 && within(row.d, trees[row.t].d, TOL.d);
export const volumeOk = (row, trees) => !!trees[row.t] && within(row.v, trueVolume(trees[row.t]), TOL.v);
/** Eyni ağac: 40–50°-dən düzgün ölçmə və 68°-dən dik baxışla (öz göstəricilərinə görə düz hesablanmış) ölçmə. */
export function angleTask(rows, trees) {
    return trees.some(t => {
        const mine = rows.filter(r => r.t === t.i && r.h != null);
        return mine.some(r => r.top >= 40 && r.top <= 50 && heightOk(r, trees)) && mine.some(r => r.top >= 68 && within(r.h, heightFrom(r.D, r.topP, r.baseP), 0.03));
    });
}
export const tallyDone = (rows, trees) => trees.every(t => rows.some(r => r.t === t.i && heightOk(r, trees) && dbhOk(r, trees)));
export const stockOk = (value, trees) => within(value, stockPerHa(trees), TOL.stock);
/** Onluq vergüllə yazılmış ədədi oxuyur; alınmasa NaN. */
export function parseNum(text) {
    const s = String(text ?? "").trim().replace(/\s+/g, "").replace(",", ".");
    return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
