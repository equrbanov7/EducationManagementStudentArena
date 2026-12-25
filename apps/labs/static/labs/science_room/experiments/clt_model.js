// Mərkəzi limit teoreminin saf modeli: 0–10 aralığında 50 sütunlu paylanma, seçmə, ortalamaların statistikası,
// normal və Styudent kvantilləri, etibarlılıq intervalı. Təsadüf çağırandan (rng) gəlir.
export const BINS = 50, XMAX = 10, BW = XMAX / BINS;
export const NS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25, 30, 36, 40, 45, 50, 56, 64, 72, 80, 90, 100, 120, 144, 160, 180, 200];
export function makeRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const bump = (x, m, s) => Math.exp(-((x - m) ** 2) / (2 * s * s));
const SHAPES = {
    uniform: x => (x > 1 && x < 9 ? 0.6 : 0),
    wait: x => Math.exp(-x / 1.7),
    two: x => bump(x, 2.2, 0.7) + 0.75 * bump(x, 7.6, 0.9),
    ushape: x => 0.06 + 0.9 * Math.pow(Math.abs(x - 5) / 5, 3),
};
export const preset = id => Array.from({length: BINS}, (_, i) => (SHAPES[id] || SHAPES.uniform)((i + 0.5) * BW));
export const validShape = w => Array.isArray(w) && w.length === BINS && w.every(v => Number.isFinite(v) && v >= 0 && v <= 1) && w.reduce((a, b) => a + b, 0) > 0.2;

/** Paylanmanın μ, σ, çəplik və ekssesi (sütun daxilində bərabər paylanma nəzərə alınır). */
export function moments(w) {
    const S = w.reduce((a, b) => a + b, 0); let mu = 0, v = 0, m3 = 0, m4 = 0; const q = BW * BW / 12;
    w.forEach((p, i) => { mu += p / S * (i + 0.5) * BW; });
    w.forEach((p, i) => { const d = (i + 0.5) * BW - mu; v += p / S * (d * d + q); m3 += p / S * (d ** 3 + 3 * d * q); m4 += p / S * (d ** 4 + 6 * d * d * q + BW ** 4 / 80); });
    const sd = Math.sqrt(v); return {mu, sd, skew: m3 / sd ** 3, kurt: m4 / (v * v) - 3};
}
export function sampler(w) {
    const S = w.reduce((a, b) => a + b, 0), cdf = []; let c = 0; for (const p of w) { c += p / S; cdf.push(c); } cdf[BINS - 1] = 1;
    return rng => { const u = rng(); let lo = 0, hi = BINS - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] > u) hi = m; else lo = m + 1; } return (lo + rng()) * BW; };
}
export function sample(draw, n, rng, keep) {
    let s = 0, s2 = 0; for (let i = 0; i < n; i++) { const x = draw(rng); s += x; s2 += x * x; if (keep) keep.push(x); }
    const mean = s / n; return {mean, sd: n > 1 ? Math.sqrt(Math.max(0, (s2 - n * mean * mean) / (n - 1))) : 0};
}
/** Axan statistika (Uelford): say, orta, standart kənarlaşma, çəplik. */
export const newRun = () => ({n: 0, mean: 0, m2: 0, m3: 0});
export function push(r, x) { r.n++; const d = x - r.mean, dn = d / r.n, t = d * dn * (r.n - 1); r.m3 += t * dn * (r.n - 2) - 3 * dn * r.m2; r.m2 += t; r.mean += dn; }
export const runSd = r => (r.n > 1 ? Math.sqrt(r.m2 / (r.n - 1)) : 0);
export const runSkew = r => (r.n > 2 && r.m2 > 0 ? Math.sqrt(r.n) * r.m3 / Math.pow(r.m2, 1.5) : 0);
export const normal = (x, m, s) => Math.exp(-((x - m) ** 2) / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));

/** Standart normal kvantil (Eykləm düsturu, xəta < 1e-8 nisbi). */
export function zq(p) {
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - 0.02425) return -zq(1 - p);
    const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
/** Styudent kvantili: sıxlığın ədədi inteqralı üzrə ikiyə bölmə. */
export function tq(p, nu) {
    if (nu > 400) return zq(p);
    // x = √ν·tanθ əvəzləməsi: F(t) = ½ + C·∫cos^(ν−1)θ dθ
    const f = th => Math.pow(Math.cos(th), nu - 1), N = 400, integ = b => { const h = b / N; let s = f(0) + f(b); for (let i = 1; i < N; i++) s += f(i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
    const full = integ(Math.PI / 2 - 1e-12); let lo = 0, hi = Math.PI / 2 - 1e-9;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (0.5 + integ(m) / (2 * full) < p) lo = m; else hi = m; }
    return Math.sqrt(nu) * Math.tan((lo + hi) / 2);
}
export const quantile = (conf, n, known) => (known ? zq(0.5 + conf / 2) : tq(0.5 + conf / 2, Math.max(1, n - 1)));
export const halfWidth = (q, sd, n) => q * sd / Math.sqrt(n);
/** Xəta həddi E üçün ən kiçik seçmə həcmi. */
export const needN = (sd, E, conf) => Math.ceil((zq(0.5 + conf / 2) * sd / E) ** 2 - 1e-9);
/** Ortalamaların çəpliyi hədd qiymətindən kiçik olsun deyə lazım olan n (çəplik/√n). */
export const needSkew = (skew, lim = 0.3) => Math.max(1, Math.ceil((skew / lim) ** 2));
/** ln SE – ln n meyli: nəzəriyyə −0,5. */
export function slope(pts) { const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n; let a = 0, b = 0; for (const [x, y] of pts) { a += (x - mx) * (y - my); b += (x - mx) ** 2; } return b ? a / b : 0; }
