// Saitlərin səsi — saf model. Mənbə–filtr nəzəriyyəsi: səs telləri f₀ tonunu və obertonlarını verir,
// ağız-udlaq boşluğu isə onları F1…F4 formantlarında gücləndirir.
// Artikulyasiya: h — dilin hündürlüyü (0 açıq … 1 qapalı), b — arxalıq (0 ön … 1 arxa), r — dodaqlanma (0…1).
// Formantlar bu üç kəmiyyətin sadə (bixətti) funksiyasıdır; dəyərlər kişi səsi üçün təxminidir.

export const C = 350;                  // səsin sürəti nəmli isti havada (≈ 35 °C), m/s
export const VOICES = {male: {name: "Kişi", L: 17.5, f0: 120}, female: {name: "Qadın", L: 14.6, f0: 210}, child: {name: "Uşaq", L: 12.1, f0: 300}};
export const ORDER = ["a", "ı", "o", "u", "e", "ə", "i", "ö", "ü"];
/** F1, F2 — Hs (kişi, təxmini); back: qalın; round: dodaqlanan; open: açıq. */
export const VOWELS = {
    a: {F: [700, 1250], back: true, round: false, open: true}, ı: {F: [330, 1370], back: true, round: false, open: false},
    o: {F: [470, 850], back: true, round: true, open: true}, u: {F: [310, 770], back: true, round: true, open: false},
    e: {F: [450, 1980], back: false, round: false, open: true}, ə: {F: [720, 1680], back: false, round: false, open: true},
    i: {F: [290, 2250], back: false, round: false, open: false}, ö: {F: [440, 1560], back: false, round: true, open: true},
    ü: {F: [290, 1800], back: false, round: true, open: false},
};
export const BW = [60, 90, 130, 180];
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const scaleOf = voice => VOICES.male.L / VOICES[voice].L;
/** Bir ucu bağlı bircins boru (neytral ağız): Fₙ = (2n − 1)·c / 4L. L sm-lə. */
export const tube = (L, n) => ((2 * n - 1) * C) / (4 * (L / 100));

const f2plain = (h, b) => (1 - b) * (1650 + 650 * h) + b * (1200 + 170 * h);
const lipK = (h, b) => (1 - b) * 0.22 + b * (0.24 + 0.2 * h);
export function formants({h, b, r}, voice = "male") {
    const k = scaleOf(voice);
    return [(750 - 470 * h) * (1 - 0.05 * r), f2plain(h, b) * (1 - lipK(h, b) * r), 2480 + 480 * h * (1 - b) - 260 * r, 3500 - 100 * r].map(f => f * k);
}
/** F1, F2 → dilin yeri (verilmiş dodaqlanma ilə). Çatılmayan qiymətlər sərhədə gətirilir. */
export function inverse(F1, F2, r, voice = "male") {
    const k = scaleOf(voice), h = clamp((750 - F1 / k / (1 - 0.05 * r)) / 470), g = b => f2plain(h, b) * (1 - lipK(h, b) * r) - F2 / k;
    let a = 0, z = 1; if (g(0) <= 0) return {h, b: 0, r}; if (g(1) >= 0) return {h, b: 1, r};
    for (let i = 0; i < 40; i++) { const m = (a + z) / 2; if (g(m) > 0) a = m; else z = m; }
    return {h, b: (a + z) / 2, r};
}
export function pose(v) { const q = VOWELS[v]; return inverse(q.F[0], q.F[1], q.round ? 1 : 0); }
export function target(v, voice = "male") { const k = scaleOf(voice); return VOWELS[v].F.map(f => f * k); }
/** Saitə uzaqlıq: F1 və F2-nin nisbi fərqi (0,1 = 10 %). */
export function miss(F, v, voice = "male") { const t = target(v, voice); return Math.max(Math.abs(F[0] / t[0] - 1), Math.abs(F[1] / t[1] - 1)); }
export function nearest(F, voice = "male") { let best = null, d = 1e9; for (const v of ORDER) { const t = target(v, voice), q = Math.hypot(Math.log(F[0] / t[0]), Math.log(F[1] / t[1])); if (q < d) { d = q; best = v; } } return {v: best, d, ok: miss(F, best, voice) <= 0.12}; }

/** Filtrin gücləndirməsi f tezliyində, dB (dörd rezonatorun hasili). */
export function gain(f, F) { let g = 1; F.forEach((F0, i) => { g *= (F0 * F0) / Math.hypot(F0 * F0 - f * f, BW[i] * f); }); return 20 * Math.log10(g); }
/** k-cı obertonun səviyyəsi: mənbə −12 dB/oktava, dodaqdan şüalanma +6 dB/oktava. */
export const harmonic = (k, f0, F) => -6 * Math.log2(k) + gain(k * f0, F);

// ── ahəng qanunu ───────────────────────────────────────────────────────
const LETTERS = "abcçdeəfgğhxıijkqlmnoöprsştuüvyz";
export const lower = s => String(s).replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase().normalize("NFC");
/** Sözün saitləri və ahəngi. ok: true/false; null — bir saitli və ya səhv yazılmış söz. */
export function harmony(word) {
    const w = lower(word).trim(); if (!w || w.length > 24 || [...w].some(c => !LETTERS.includes(c))) return {w, vowels: [], ok: null, error: "letters"};
    const vowels = [...w].filter(c => VOWELS[c]); if (vowels.length < 2) return {w, vowels, ok: null, error: "short"};
    const back = vowels.filter(c => VOWELS[c].back).length; return {w, vowels, ok: back === 0 || back === vowels.length, back: back > 0, error: null};
}
export const features = v => { const q = VOWELS[v]; return [q.back ? "qalın" : "incə", q.round ? "dodaqlanan" : "dodaqlanmayan", q.open ? "açıq" : "qapalı"]; };
