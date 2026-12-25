// Bakteriyalar və antibiotik — təmiz model (DOM yoxdur): böyümə əyrisi, durulaşdırma və koloniya sayı,
// disk-diffuziya və MİK, müalicə kursunda həssas və davamlı populyasiya. Təsadüf yalnız verilən rng-dən gəlir.
export function rng(seed) {
    let a = (Math.abs(Math.round(seed)) || 1) >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());

// ── 1. Böyümə ─────────────────────────────────────────────────────────
export const G = {N0: 1e5, Nmax: 2e9, muOpt: Math.LN2 / (25 / 60), Tmin: 7, Topt: 37, Tmax: 46, h0: 1.5, points: 41};
/** Rosso kardinal temperatur modeli: sürət μ, 1/saat. */
export function mu(T) {
    const {Tmin, Topt, Tmax, muOpt} = G; if (T <= Tmin || T >= Tmax) return 0;
    return muOpt * (T - Tmax) * (T - Tmin) ** 2 / ((Topt - Tmin) * ((Topt - Tmin) * (T - Topt) - (Topt - Tmax) * (Topt + Tmin - 2 * T)));
}
export const doubling = T => (60 * Math.LN2) / mu(T);                // dəqiqə
/** Baranyi–Roberts: lag, üstlü və durğun faza. t saatla, nəticə hüceyrə/ml. */
export function cells(t, T) {
    const m = mu(T); if (!(m > 0) || t <= 0) return G.N0;
    const A = t + Math.log(Math.exp(-m * t) + Math.exp(-G.h0) - Math.exp(-m * t - G.h0)) / m, e = Math.exp(m * A);
    return (G.N0 * e) / (1 + (e - 1) * G.N0 / G.Nmax);
}
export const span = T => Math.ceil(((G.h0 + Math.log(G.Nmax / G.N0)) / mu(T)) * 1.35);
/** Ölçülən nöqtələr: hər sayımda ≈ 4 % təsadüfi xəta. */
export function samples(T, seed) {
    const r = rng(seed), s = span(T);
    return Array.from({length: G.points}, (_, i) => { const t = (s * i) / (G.points - 1); return {t, N: cells(t, T) * Math.exp(0.04 * gauss(r))}; });
}
/** İki nöqtədən ikiləşmə vaxtı (dəqiqə) və ikiləşmələrin sayı. */
export function fromPair(a, b) { const n = Math.log2(b.N / a.N); return {n, td: n > 0 ? (60 * (b.t - a.t)) / n : Infinity}; }

// ── 2. Durulaşdırma ───────────────────────────────────────────────────
export const VOLUME = 0.1, STEPS = 7;                                 // ml; sınaq şüşələri 10⁰ … 10⁻⁶
export const stock = seed => 5e7 + rng(seed)() * 1.7e8;               // KƏV/ml
export function poisson(m, r) {
    if (m > 60) return Math.max(0, Math.round(m + Math.sqrt(m) * gauss(r)));
    let k = 0, p = Math.exp(-m), s = p; const u = r(); while (u > s && k < 400) { k++; p *= m / k; s += p; } return k;
}
/** Kasadakı koloniya sayı: orta qiymət C·10⁻ᵏ·V olan Puasson. */
export const plate = (C, k, r) => poisson(C * 10 ** -k * VOLUME, r);
export const cfu = (count, k) => count / (10 ** -k * VOLUME);
export const countable = n => n >= 30 && n <= 300;

// ── 3. Antibioqram ────────────────────────────────────────────────────
export const DISC = 6, MICS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];        // mm; mq/l
export const DRUGS = [
    {id: "A", d0: 26, k: 3, S: 20, R: 14}, {id: "B", d0: 27, k: 3.1, S: 21, R: 16},
    {id: "C", d0: 24, k: 2.6, S: 18, R: 13}, {id: "D", d0: 25, k: 2.8, S: 19, R: 15},
];
export const STRAINS = [{A: 1, B: 2, C: 8, D: 32}, {A: 32, B: 2, C: 2, D: 16}];
/** Zona diametri MİK-in loqarifmi ilə xətti azalır (regressiya xətti), diskdən kiçik ola bilməz. */
export const zone = (drug, mic) => Math.max(DISC, drug.d0 - drug.k * Math.log2(mic));
export const classify = (drug, d) => (d >= drug.S ? "S" : d <= drug.R ? "R" : "I");
export const grows = (conc, mic) => conc < mic;                       // çuxurda bulanıqlıq
export const readMic = mic => MICS.find(c => !grows(c, mic));

// ── 4. Müalicə kursu ──────────────────────────────────────────────────
export const B = {S0: 1e8, R0: 1000, K: 1e10, gS: 0.3, gR: 0.27, E: 0.4, micR: 4, half: 4, peak: 8, every: 12, imm: 0.4, sat: 3e5, days: 20, dt: 0.1};
const hill = (c, mic) => { const x = (c / mic) ** 2; return x / (1 + x); };
/** Kurs: courseDays gün, gündə iki qəbul, dose — adi dozanın misli. Vaxt saatla, addım dt; hər saat bir nöqtə. */
export function course(courseDays, dose) {
    let S = B.S0, R = B.R0, C = 0; const pts = [], ke = Math.LN2 / B.half, per = Math.round(1 / B.dt), end = B.days * 24, every = B.every * per;
    for (let i = 0; i <= end * per; i++) {
        const h = i * B.dt; if (i % every === 0 && h < courseDays * 24) C += B.peak * dose;
        if (i % per === 0) pts.push({d: h / 24, S, R, C});
        const N = S + R, room = 1 - N / B.K, im = (B.imm * B.sat) / (N + B.sat);
        S *= Math.exp((B.gS * room - B.E * hill(C, 1) - im) * B.dt); R *= Math.exp((B.gR * room - B.E * hill(C, B.micR) - im) * B.dt); C *= Math.exp(-ke * B.dt);
        if (S < 1) S = 0; if (R < 1) R = 0;
    }
    const last = pts[pts.length - 1], total = last.S + last.R, clear = pts.find(p => p.S + p.R === 0);
    return {pts, courseDays, dose, cured: total === 0, clearDay: clear ? clear.d : null, share: total ? last.R / total : 0, share0: B.R0 / (B.S0 + B.R0)};
}
/** Son tapşırıq: eyni dozada yarımçıq kurs (yenidən artım) və tam kurs (sıfır). */
export const courseDone = log => log.some(a => a.cured && log.some(b => !b.cured && b.dose === a.dose && b.days >= 1 && b.days < a.days));
