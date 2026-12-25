// Ekzoplanet ovu — təmiz model: ulduzlar, tranzit işıq itkisi, ölçmə səsi, qatlama, Kepler qanunu.
// Vahidlər: vaxt — gün, a — a.v., R* — Günəş radiusu, Rp — Yer radiusu, M — Günəş kütləsi, T — K.
export const CAD = 1 / 96;                 // hər 15 dəqiqədən bir ölçmə
export const TMAX = 120;                   // müşahidənin ən çox müddəti
export const RSUN_AU = 0.00465047, RSUN_RE = 109.08, YEAR = 365.25;
export const LIMB = {u1: 0.32, u2: 0.18};
const MEAN = 1 - LIMB.u1 / 3 - LIMB.u2 / 6;
export const clampTo = (v, lo, hi, def) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);

export const STARS = [
    {id: "safaq", name: "Şəfəq-3", T: 5900, R: 1.1, M: 1.1, sigma: 0.0011, spot: 0.0010, rot: 21, seed: 11, planets: [{P: 3.524, t0: 1.62, Rp: 12, b: 0.2}]},
    {id: "qumru", name: "Qumru-7", T: 3400, R: 0.32, M: 0.3, sigma: 0.0006, spot: 0.0022, rot: 34, seed: 23, planets: [{P: 7.318, t0: 2.95, Rp: 1.35, b: 0.15}, {P: 31.42, t0: 9.37, Rp: 1.7, b: 0.25}]},
    {id: "tovuz", name: "Tovuz-12", T: 6200, R: 1.3, M: 1.25, sigma: 0.0015, spot: 0.0008, rot: 12, seed: 37, planets: [], binary: {P: 2.874, t0: 1.18, k: 0.4, b: 0.98, T: 4700, M2: 0.72}},
    {id: "sedef", name: "Sədəf-5", T: 4900, R: 0.82, M: 0.84, sigma: 0.0009, spot: 0.0110, rot: 9.7, seed: 41, planets: []},
    {id: "nergiz", name: "Nərgiz-9", T: 4700, R: 0.74, M: 0.77, sigma: 0.0008, spot: 0.0030, rot: 17, seed: 59, planets: [{P: 11.86, t0: 5.21, Rp: 4.6, b: 0.3}]},
];
export const starOf = id => STARS.find(s => s.id === id) || STARS[0];

// ── həndəsə və fizika ──────────────────────────────────────────────────────
/** Keplerin 3-cü qanunu: a³ = M·P² (a.v., Günəş kütləsi, il). */
export const orbitA = (P, M) => Math.cbrt(M * (P / YEAR) ** 2);
export const luminosity = s => s.R ** 2 * (s.T / 5772) ** 4;
/** Tarazlıq temperaturu, albedo 0,3. */
export const teq = (s, a, A = 0.3) => s.T * Math.sqrt(s.R * RSUN_AU / (2 * a)) * Math.pow(1 - A, 0.25);
/** Yaşayış zonası: Günəş sistemi üçün 0,95–1,67 a.v., işıqlığın kökü ilə miqyaslanır. */
export function zone(s) { const q = Math.sqrt(luminosity(s)); return [0.95 * q, 1.67 * q]; }
export const inZone = (s, P) => { const a = orbitA(P, s.M), [lo, hi] = zone(s); return a >= lo && a <= hi; };
/** Dərinlikdən radius (Yer radiusu ilə), kənar qaralması mərkəzi tranzit üçün düzəldilir. */
export const radiusFromDepth = (s, d) => s.R * RSUN_RE * Math.sqrt(Math.max(0, d) * MEAN);

export const limb = r2 => { const m = 1 - Math.sqrt(Math.max(0, 1 - r2)); return 1 - LIMB.u1 * m - LIMB.u2 * m * m; };
/** Radiusu k olan disk z məsafəsində (ulduz radiusu ilə) işığın hansı payını örtür. */
export function blocked(z, k, dark = true) {
    if (z >= 1 + k) return 0;
    const nr = 36, na = 72; let s = 0;
    for (let i = 0; i < nr; i++) { const r = k * (i + 0.5) / nr; for (let j = 0; j < na; j++) { const t = 2 * Math.PI * (j + 0.5) / na, x = z + r * Math.cos(t), y = r * Math.sin(t), q = x * x + y * y; if (q < 1) s += r * (dark ? limb(q) : 1); } }
    return s * (k / nr) * (2 * Math.PI / na) / (Math.PI * (dark ? MEAN : 1));
}
const table = (k, dark) => { const n = 160, a = new Float64Array(n + 2); for (let i = 0; i <= n; i++) a[i] = blocked((1 + k) * i / n, k, dark); return z => { const q = z / (1 + k) * n; if (q >= n) return 0; const i = Math.floor(q); return a[i] + (a[i + 1] - a[i]) * (q - i); }; };

/** Ulduzun ətrafındakı cisimlər: {P, t0, k, b, ar} — ar = a/R*. */
const cache = new Map();
export function bodies(s) {
    if (!cache.has(s.id)) {
        const list = s.planets.map(p => ({...p, k: p.Rp / (s.R * RSUN_RE), ar: orbitA(p.P, s.M) / (s.R * RSUN_AU)}));
        if (s.binary) { const b = s.binary; list.push({...b, star: true, ar: orbitA(b.P, s.M + b.M2) / (s.R * RSUN_AU), f2: b.k ** 2 * (b.T / s.T) ** 4}); }
        for (const b of list) { b.loss = table(b.k, true); if (b.star) b.area = table(b.k, false); b.dur = b.P / Math.PI * Math.asin(Math.min(1, Math.sqrt(Math.max(0, (1 + b.k) ** 2 - b.b ** 2)) / b.ar)); }
        cache.set(s.id, list);
    }
    return cache.get(s.id);
}
/** Cismin göydəki yeri (ulduz radiusu ilə); front — bizimlə ulduz arasındadır. */
export function place(b, t) { const f = 2 * Math.PI * (t - b.t0) / b.P; return {x: b.ar * Math.sin(f), y: b.b * Math.cos(f), front: Math.cos(f) > 0}; }
export const transiting = (b, t) => { const p = place(b, t); return Math.hypot(p.x, p.y) < 1 + b.k && (p.front || !!b.star); };
export function cleanFlux(s, t) {
    let f = 1, extra = 0;
    for (const b of bodies(s)) {
        const p = place(b, t), z = Math.hypot(p.x, p.y);
        if (b.star) { extra = b.f2; if (z < 1 + b.k) { if (p.front) f -= b.loss(z); else extra *= 1 - Math.min(1, b.area(z) / (b.k * b.k)); } }
        else if (p.front && z < 1 + b.k) f -= b.loss(z);
    }
    const f2 = s.binary ? bodies(s)[0].f2 : 0;
    return (f + extra) / (1 + f2);
}
export const spotTrend = (s, t) => -s.spot * (0.5 + 0.5 * Math.sin(2 * Math.PI * t / s.rot + s.seed)) * (0.8 + 0.2 * Math.sin(2 * Math.PI * t / (s.rot * 4.3)));

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Bütün müşahidə: Float32Array, i-ci ölçmənin vaxtı i·CAD. */
const curves = new Map();
export function curve(s) {
    if (!curves.has(s.id)) {
        const n = Math.round(TMAX / CAD), out = new Float32Array(n), r = rng(s.seed * 7919);
        for (let i = 0; i < n; i++) { const g = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); out[i] = cleanFlux(s, i * CAD) + spotTrend(s, i * CAD) + s.sigma * g; }
        curves.set(s.id, out);
    }
    return curves.get(s.id);
}
const median = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 1; };
/** Yavaş dəyişməni (ləkələri) silir: 6 saatlıq medianların medianı, aralıqda xətti. */
export function detrend(y, n) {
    const w = 24, m = Math.max(1, Math.floor(n / w)), raw = [], out = new Float32Array(n);
    for (let i = 0; i < m; i++) raw.push(median(y.slice(i * w, Math.min(n, (i + 1) * w))));
    const md = raw.map((_, i) => median(raw.slice(Math.max(0, i - 2), i + 3)));
    for (let i = 0; i < n; i++) { const q = Math.max(0, Math.min(m - 1, i / w - 0.5)), a = Math.floor(q), b = Math.min(m - 1, a + 1); out[i] = y[i] - (md[a] + (md[b] - md[a]) * (q - a)); }
    return out;
}
/** t ətrafında real enmə varsa, onun mərkəzini tapır; yoxdursa null. */
export function findDip(d, n, t, sigma, half = 0.3) {
    const i0 = Math.max(1, Math.round((t - half) / CAD)), i1 = Math.min(n - 2, Math.round((t + half) / CAD)); let best = 0, at = -1;
    for (let i = i0; i <= i1; i++) { const m = (d[i - 1] + d[i] + d[i + 1]) / 3; if (m < best) { best = m; at = i; } }
    if (at < 0 || best > -2.7 * sigma) return null;
    let sw = 0, st = 0; for (let i = Math.max(0, at - 16); i <= Math.min(n - 1, at + 16); i++) { const v = Math.max(0, -d[i] - 1.2 * sigma); if (v > -best * 0.3) { sw += v; st += v * i; } }
    return sw ? st / sw * CAD : at * CAD;
}
export const phaseDays = (t, P, t0) => { const q = (t - t0) / P; return (q - Math.round(q)) * P; };
/** Qatlanmış siqnalın gücü (σ vahidində) — nöqtələr üst-üstə düşəndə böyüyür. */
export function score(d, n, P, t0, sigma, half = 0.045) {
    let s = 0, c = 0; const k0 = Math.ceil(-t0 / P - 0.01), k1 = Math.floor((n * CAD - t0) / P + 0.01);
    for (let k = k0; k <= k1; k++) { const c0 = t0 + k * P, a = Math.max(0, Math.ceil((c0 - half) / CAD)), b = Math.min(n - 1, Math.floor((c0 + half) / CAD)); for (let i = a; i <= b; i++) { s -= d[i]; c++; } }
    return c ? s / c / (sigma / Math.sqrt(c)) : 0;
}
/** Tələbənin P qiyməti hansı real siqnala uyğundur: {body, factor} və ya null. */
export function match(s, P, tMark, tol = 0.005) {
    for (const [factor, name] of [[1, "ok"], [2, "double"], [0.5, "half"]]) for (const b of bodies(s)) {
        if (Math.abs(P / (b.P * factor) - 1) <= tol && Math.min(Math.abs(phaseDays(tMark, b.P, b.t0)), b.star ? Math.abs(phaseDays(tMark, b.P, b.t0 + b.P / 2)) : 9) < 0.09) return {body: b, kind: name};
    }
    return null;
}
export const transitsSeen = (b, T) => Math.max(0, Math.floor((T - b.t0) / b.P) + 1);
