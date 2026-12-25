// Bacadan çıxan tüstü · model: Qauss şleyfi, Pasquill dayanıqlıq sinifləri, Briggs düsturları (σy, σz və şleyfin qalxması).
export const G = 9.81, TA = 288, XMAX = 8000;
export const LIMIT = 500;                                   // SO2, µg/m³ — yol verilən birdəfəlik hədd (0,5 mq/m³)
export const CITY = [1500, 5500];
export const SRC = {Q: 600, d: 2, vs: 10, Ts: 420};         // q/s, m, m/s, K
export const CLASSES = ["A", "B", "C", "D", "E", "F"];
export const CLASS_INFO = {A: "çox dayanıqsız", B: "dayanıqsız", C: "az dayanıqsız", D: "neytral", E: "az dayanıqlı", F: "dayanıqlı"};
export const SKIES = [
    {id: "strong", label: "Güclü günəş"}, {id: "slight", label: "Zəif günəş"}, {id: "overcast", label: "Buludlu"}, {id: "night", label: "Aydın gecə"},
];
/** Pasquill cədvəli: 10 m-dəki külək və günəş işığı (sərhəd siniflərindən neytrala yaxını götürülür). */
export function stabilityClass(sky, u) {
    const row = u < 2 ? 0 : u < 3 ? 1 : u < 5 ? 2 : u < 6 ? 3 : 4;
    return {strong: "ABBCC", slight: "BCCDD", overcast: "DDDDD", night: "FFEDD"}[sky][row];
}
const WIND_P = {A: 0.07, B: 0.07, C: 0.10, D: 0.15, E: 0.35, F: 0.55};
/** Küləyin hündürlüklə artması: u = u10·(z/10)^p. */
export const windAt = (u10, z, cls) => u10 * Math.pow(Math.max(z, 10) / 10, WIND_P[cls]);

/** Briggs, açıq ərazi; x metrlə. */
export function sigmaY(cls, x) { return {A: 0.22, B: 0.16, C: 0.11, D: 0.08, E: 0.06, F: 0.04}[cls] * x / Math.sqrt(1 + 0.0001 * x); }
export function sigmaZ(cls, x) {
    switch (cls) {
        case "A": return 0.20 * x;
        case "B": return 0.12 * x;
        case "C": return 0.08 * x / Math.sqrt(1 + 0.0002 * x);
        case "D": return 0.06 * x / Math.sqrt(1 + 0.0015 * x);
        case "E": return 0.03 * x / (1 + 0.0003 * x);
        default: return 0.016 * x / (1 + 0.0003 * x);
    }
}
export const buoyancy = (s = SRC) => G * s.vs * s.d * s.d / 4 * (s.Ts - TA) / s.Ts;
/** Şleyfin son qalxması Δh, m. */
export function finalRise(cls, u, F = buoyancy()) {
    if (cls === "E" || cls === "F") {
        const s = G / TA * (cls === "E" ? 0.020 : 0.035);
        return Math.min(2.6 * Math.cbrt(F / (u * s)), 4 * Math.pow(F, 0.25) * Math.pow(s, -0.375));
    }
    return (F < 55 ? 21.425 * Math.pow(F, 0.75) : 38.71 * Math.pow(F, 0.6)) / u;
}
/** Vəziyyət → hesablanmış şərait. o: {h, sky, u, lid (m və ya 0), filter (%)} */
export function setup(o) {
    const cls = stabilityClass(o.sky, o.u), us = windAt(o.u, o.h, cls), F = buoyancy(), rise = finalRise(cls, us, F);
    return {cls, us, F, rise, H: o.h + rise, h: o.h, lid: o.lid || 0, Q: SRC.Q * (1 - (o.filter || 0) / 100)};
}
/** Şleyf oxunun hündürlüyü: əvvəl x^(2/3) ilə qalxır, sonra sabitdir. Tavandan yuxarı keçə bilmir (keçibsə, orada qalır). */
export const axisAt = (c, x) => c.h + Math.min(c.rise, 1.6 * Math.cbrt(c.F) * Math.pow(Math.max(x, 0), 2 / 3) / c.us);
export const pierces = c => c.lid > 0 && c.h >= c.lid;
/** Qatılıq, µg/m³: yerdən (və inversiya tavanından) əks olunma ilə. */
export function conc(c, x, y, z) {
    if (x < 20) return 0;
    const sy = sigmaY(c.cls, x), sz = sigmaZ(c.cls, x), L = c.lid;
    let H = axisAt(c, x), v = 0;
    const e = d => Math.exp(-d * d / (2 * sz * sz));
    if (L && c.h >= L) {                                     // baca tavandan hündürdür: tüstü yuxarıda qalır
        if (z < L) return 0;
        v = e(z - H) + e(z + H - 2 * L);
    } else if (L) {
        if (z > L) return 0;
        H = Math.min(H, L);
        if (sz > 1.6 * L) v = Math.sqrt(2 * Math.PI) * sz / L;  // tam qarışmış qat
        else for (let n = -4; n <= 4; n++) v += e(z - H + 2 * n * L) + e(z + H + 2 * n * L);
    } else v = e(z - H) + e(z + H);
    return c.Q * 1e6 / (2 * Math.PI * c.us * sy * sz) * Math.exp(-y * y / (2 * sy * sy)) * v;
}
export const ground = (c, x) => conc(c, x, 0, 0);
export function peak(c, a = 100, b = XMAX, step = 25) {
    let best = {x: a, C: 0};
    for (let x = a; x <= b + 0.1; x += step) { const C = ground(c, x); if (C > best.C) best = {x, C}; }
    return best;
}
export const cityPeak = c => peak(c, CITY[0], CITY[1]);
/** Ən pis külək: verilmiş səma üçün şəhərdə ən böyük qatılıq verən sürət. */
export function worstWind(o, lo = 1, hi = 12) {
    let best = {u: lo, C: 0};
    for (let u = lo; u <= hi + 1e-9; u += 0.1) { const C = peak(setup({...o, u})).C; if (C > best.C) best = {u: Math.round(u * 10) / 10, C}; }
    return best;
}
/** Yoxlama siyahısı: 12 hava şəraiti (tavansız) + 2 inversiya. */
export const WEATHERS = [];
for (const sky of SKIES) for (const u of [1.5, 4, 8]) WEATHERS.push({sky: sky.id, u, lid: 0});
WEATHERS.push({sky: "slight", u: 2.5, lid: 300}, {sky: "overcast", u: 3, lid: 300});
export const audit = o => WEATHERS.map(w => ({...w, C: cityPeak(setup({...o, ...w})).C}));
/** Xərc, mln manat: baca hündürlüyün kvadratı ilə, filtr isə təmizləmə dərəcəsi 100 %-ə yaxınlaşdıqca kəskin bahalaşır. */
export const cost = (h, filter) => 0.0006 * h * h + 8 * Math.log(1 / (1 - Math.min(filter, 99) / 100));
/** Filtrsiz, tavansız vəziyyətdə şəhəri normaya salan ən kiçik baca hündürlüyü. */
export function minStack(o, lo = 30, hi = 200) {
    for (let h = lo; h <= hi; h++) if (cityPeak(setup({...o, h, lid: 0, filter: 0})).C <= LIMIT) return h;
    return null;
}
export function seeded(n) { let a = n >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
