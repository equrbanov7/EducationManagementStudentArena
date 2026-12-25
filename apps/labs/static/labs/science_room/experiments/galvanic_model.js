// Qalvanik elementin saf modeli: standart elektrod potensialları (25 °C, V), Nernst tənliyi, yük altında boşalma, Faradey qanunu.
export const R = 8.314, F = 96485, VOL = 0.1;                    // hər stəkanda 0,1 L məhlul
export const METALS = {
    zn: {id: "zn", name: "Sink", sym: "Zn", ion: "Zn²⁺", n: 2, E: -0.762, M: 65.38, color: "#a9b6c2", sol: "#dfeaf0", salt: "ZnSO₄"},
    fe: {id: "fe", name: "Dəmir", sym: "Fe", ion: "Fe²⁺", n: 2, E: -0.447, M: 55.85, color: "#79818a", sol: "#c8dfc0", salt: "FeSO₄"},
    ni: {id: "ni", name: "Nikel", sym: "Ni", ion: "Ni²⁺", n: 2, E: -0.257, M: 58.69, color: "#c9c4b4", sol: "#58b987", salt: "NiSO₄"},
    pb: {id: "pb", name: "Qurğuşun", sym: "Pb", ion: "Pb²⁺", n: 2, E: -0.126, M: 207.2, color: "#6c7486", sol: "#e6e9ef", salt: "Pb(NO₃)₂"},
    cu: {id: "cu", name: "Mis", sym: "Cu", ion: "Cu²⁺", n: 2, E: 0.342, M: 63.55, color: "#c97a45", sol: "#2f8fdc", salt: "CuSO₄"},
    ag: {id: "ag", name: "Gümüş", sym: "Ag", ion: "Ag⁺", n: 1, E: 0.800, M: 107.87, color: "#e3e7ec", sol: "#eef1f5", salt: "AgNO₃"},
};
export const IDS = Object.keys(METALS), CLIM = [1e-4, 1], TLIM = [5, 80];
export const NEED = 1.5, RINT = 5, RLOAD = 20;                   // yükün işə düşmə gərginliyi, V; daxili və xarici müqavimət, Ω
export const clampC = c => Math.max(CLIM[0], Math.min(CLIM[1], c));
/** Yarımelementin potensialı: E = E° + (RT/nF)·ln[ion]. */
export const half = (id, c, tC = 25) => { const m = METALS[id]; return m.E + R * (tC + 273.15) / (m.n * F) * Math.log(c); };
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** Element: soldakı və sağdakı yarımelement {id, c}. Voltmetrin qırmızı ucu sağdadır: V = E(sağ) − E(sol). */
export function cell(L, Rr, tC = 25) {
    const el = half(L.id, L.c, tC), er = half(Rr.id, Rr.c, tC), V = er - el, left = V >= 0;           // left: anod soldadır
    const an = left ? L : Rr, ca = left ? Rr : L, na = METALS[an.id].n, nc = METALS[ca.id].n, n = na * nc / gcd(na, nc), pa = n / na, pc = n / nc;
    const lgQ = pa * Math.log10(an.c) - pc * Math.log10(ca.c), E0 = METALS[ca.id].E - METALS[an.id].E;
    return {V, E: Math.abs(V), E0, n, lgQ, anode: left ? "L" : "R", an, ca, pa, pc, dead: Math.abs(V) < 5e-4};
}
export const nernstSlope = (n, tC = 25) => -R * (tC + 273.15) * Math.LN10 / (n * F);
export const deltaG = (n, E) => -n * F * E / 1000;                // kC/mol
/** Yük altında dt saniyə: cərəyan I = E/(r + R); ionların miqdarı və elektrodların kütləsi dəyişir (Faradey). */
export function discharge(L, Rr, dt, tC = 25) {
    const k = cell(L, Rr, tC); if (k.dead) return {I: 0, q: 0, dma: 0, dmc: 0, E: k.E};
    const I = k.E / (RINT + RLOAD), an = METALS[k.an.id], ca = METALS[k.ca.id]; let q = I * dt;
    q = Math.min(q, Math.max(0, k.ca.c - CLIM[0] / 10) * VOL * ca.n * F);
    const ma = q / (an.n * F), mc = q / (ca.n * F); k.an.c = k.an.c + ma / VOL; k.ca.c = Math.max(CLIM[0] / 10, k.ca.c - mc / VOL);
    return {I: q / Math.max(dt, 1e-9), q, dma: ma * an.M * 1000, dmc: mc * ca.M * 1000, E: k.E};      // mq
}
export const faraday = (q, id) => q * METALS[id].M / (METALS[id].n * F) * 1000;                       // mq
export function fit(pts) { const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n; let a = 0, b = 0; for (const [x, y] of pts) { a += (x - mx) * (y - my); b += (x - mx) ** 2; } return {m: b ? a / b : 0, b: my - (b ? a / b : 0) * mx}; }
/** Eyni metal cütü və temperatur üçün E – lgQ xətti; ən azı 4 nöqtə və lgQ fərqi ≥ 2 olanda meyl qaytarılır. */
export function nernstLine(rows, key) {
    const p = rows.filter(r => r.key === key).map(r => [r.lgQ, r.E]), xs = [...new Set(p.map(a => a[0].toFixed(2)))].map(Number);
    return xs.length >= 4 && Math.max(...xs) - Math.min(...xs) >= 1.95 ? fit(p) : null;
}
/** Naməlum Cu²⁺ qatılıqları (mol/L). */
export const SECRET = [0.0032, 0.021, 0.0075, 0.00058, 0.046];
