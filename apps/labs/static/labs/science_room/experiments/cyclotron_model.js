// Yüklü zərrəcik maqnit sahəsində — təmiz model (DOM yoxdur). Relyativistik düsturlar.
// Vahidlər: enerji və kütlə — MeV, impuls — MeV/c, B — T, E — V/m, uzunluq — m, vaxt — s.
export const C = 299792458, E0 = 1.602176634e-19, U_MEV = 931.49410242, U_KG = 1.66053906660e-27;
export const PARTICLES = {
    e: {name: "elektron e⁻", short: "e⁻", q: -1, m: 0.51099895, color: "#7dd3fc", weak: true},
    p: {name: "proton p⁺", short: "p⁺", q: 1, m: 938.27208816, color: "#fca5a5"},
    d: {name: "deyteron d⁺", short: "d⁺", q: 1, m: 1875.61294257, color: "#c4b5fd"},
    a: {name: "alfa zərrəciyi α²⁺", short: "α²⁺", q: 2, m: 3727.3794066, color: "#fcd34d"},
    ne: {name: "neon ionu Ne⁺", short: "Ne⁺", q: 1, m: 19.9924402 * U_MEV - 0.511, color: "#86efac"},
};
/** İzotoplar: kütlə (a.k.v.), təbii pay (%). */
export const ELEMENTS = {
    ne: {name: "Neon", iso: [[19.9924, 90.48], [20.9938, 0.27], [21.9914, 9.25]], color: "#fb923c"},
    cl: {name: "Xlor", iso: [[34.9689, 75.76], [36.9659, 24.24]], color: "#a3e635"},
    u: {name: "Uran", iso: [[235.0439, 0.72], [238.0508, 99.28]], color: "#5eead4"},
    // Zənginləşdirilmiş uran: 235-in payı böyükdür ki, zirvə tez görünsün.
    ue: {name: "Zəngin uran", iso: [[235.0439, 40], [238.0508, 60]], color: "#5eead4"},
};
export const clampTo = (v, lo, hi, def) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);

export const momentum = (T, m) => Math.sqrt(T * T + 2 * T * m);
export const gamma = (T, m) => 1 + T / m;
export const speed = (T, m) => C * momentum(T, m) / (T + m);
/** r = p/(|q|B); p — MeV/c. */
export const radius = (T, m, q, B) => (B === 0 ? Infinity : momentum(T, m) * 1e6 / (C * Math.abs(q) * Math.abs(B)));
export const energyAt = (r, m, q, B) => { const p = r * C * Math.abs(q) * Math.abs(B) / 1e6; return Math.sqrt(p * p + m * m) - m; };
/** Siklotron tezliyi, Hz (T — kinetik enerji; T = 0 → qB/2πm). */
export const cycFreq = (m, q, B, T = 0) => (Math.abs(q * B) * C * C) / (2 * Math.PI * (m + T) * 1e6);
/** Xüsusi yük q/m, C/kq — diametrdən: 8U/(B²D²). */
export const chargeToMass = (U, B, D) => (8 * U) / (B * B * D * D);
export const trueQm = p => (Math.abs(p.q) * C * C) / (p.m * 1e6);
/** Kütlə-spektrometrdə kütlə (a.k.v.): m = qB²D²/(8U). */
export const massFromD = (U, B, D, q = 1) => (q * E0 * B * B * D * D) / (8 * U) / U_KG;
export const spotD = (massU, U, B, q = 1) => 2 * radius(U * q * 1e-6, massU * U_MEV, q, B);

/**
 * Relyativistik Boris addımı. s: {x, y, ux, uy} (u = γv, m/s; y yuxarı). B > 0 — lövhənin içinə (⊗).
 * F = q(E + v×B): sağa uçan müsbət yük yuxarı əyilir.
 */
export function push(s, qm, Ey, B, dt) {
    const h = qm * dt / 2;
    const ux = s.ux, uy = s.uy + h * Ey;
    const g = Math.sqrt(1 + (ux * ux + uy * uy) / (C * C));
    const t = h * B / g, k = 2 * t / (1 + t * t);         // B = −B ẑ → saat əqrəbinin əksinə fırlanma
    const px = ux - uy * t, py = uy + ux * t;
    s.ux = ux - py * k; s.uy = uy + px * k + h * Ey;
    const g2 = Math.sqrt(1 + (s.ux * s.ux + s.uy * s.uy) / (C * C));
    s.x += s.ux / g2 * dt; s.y += s.uy / g2 * dt;
}
export function launch(T, m, angle = 0) { const v = speed(T, m) * gamma(T, m); return {x: 0, y: 0, ux: v * Math.cos(angle), uy: v * Math.sin(angle)}; }

/** Selektor: uçuş məsafəsi len-də şaquli sapma (m). */
export function selectorDrift(p, U, B, E, len = 0.6) {
    const T = U * Math.abs(p.q) * 1e-6, s = launch(T, p.m), qm = Math.sign(p.q) * trueQm(p), dt = len / speed(T, p.m) / 600;
    for (let i = 0; i < 1500 && s.x < len && s.x > -0.01 && Math.abs(s.y) < 1; i++) push(s, qm, -E, B, dt);
    return s.x >= len ? s.y : Infinity;
}

/** Təsadüfi izotop seçimi; u ∈ [0,1). */
export function pickIsotope(el, u) {
    const total = el.iso.reduce((n, i) => n + i[1], 0); let c = 0;
    for (const i of el.iso) { c += i[1] / total; if (u < c) return i[0]; }
    return el.iso.at(-1)[0];
}
export function gauss(rng) { return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng()); }
/** Zirvənin ətrafında (±win) olan ionların payı və orta diametri. hits — D qiymətləri (m). */
export function peakAt(hits, D, win) {
    let n = 0, sum = 0; for (const h of hits) if (Math.abs(h - D) <= win) { n++; sum += h; }
    return {n, share: hits.length ? n / hits.length : 0, mean: n ? sum / n : D};
}
/** İki izotopun ləkələri ayrılırmı (zirvələr arası > 2,5σ·2)? */
export const separated = (m1, m2, U, B, sigma) => Math.abs(spotD(m2, U, B) - spotD(m1, U, B)) > 5 * sigma;

export const RING = {R: 0.5};
/**
 * Siklotron zərrəciyi: hadisə modeli. Hər yarımdövrədən sonra aralıqda enerji
 * ΔT = |q|V·cos(φ), φ — zərrəciyin generator fazasından geri qalması. V — MV, f — Hz.
 */
export function newIon(ion, set, phase0 = 0) { return kick({ion, T: 0.0001, t: 0, n: 0, r: 0, x: 0, phase: phase0, phase0, dir: 1, out: false, lost: false}, set); }
export function kick(s, {V, f, B}) {
    const ph = 2 * Math.PI * f * s.t + s.phase0 - Math.PI * s.n;       // hər yarımdövrədə gərginliyin işarəsi dəyişməlidir
    const gain = Math.abs(s.ion.q) * V * Math.cos(ph);
    s.phase = Math.atan2(Math.sin(ph), Math.cos(ph)); s.gain = gain;
    if (s.T + gain <= 0) { s.T = 0; s.lost = true; s.half = 1e-9; return s; }
    s.T += gain; s.r = radius(s.T, s.ion.m, s.ion.q, B);
    s.half = 0.5 / cycFreq(s.ion.m, s.ion.q, B, s.T);
    return s;
}
/** Yarımçevrəni bitir və aralığa çatanda yenidən sürətləndir. */
export function advance(s, set) {
    s.t += s.half; s.n++; s.dir = -s.dir;
    if (s.r >= RING.R && s.dir === 1) { s.out = true; return s; }
    return kick(s, set);
}
/** Tam uçuş: {out, T, turns, peak}. Zərrəcik faza itirsə out = false. */
export function fly(ion, set, phase0 = 0, max = 800) {
    const s = newIon(ion, set, phase0); let peak = s.T;
    while (!s.out && !s.lost && s.n < max) { advance(s, set); peak = Math.max(peak, s.T); }
    return {out: s.out, T: s.T, turns: s.n / 2, peak, lost: s.lost};
}
