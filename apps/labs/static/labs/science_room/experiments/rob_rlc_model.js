// RLC dövrə · model: ardıcıl RLC-nin kompleks müqaviməti, ötürmə əmsalı, keçid prosesi və iki kanallı ossiloqraf siqnalı.
export const RMIN = 10, RMAX = 5000;                           // Ω — dəyişən rezistor (loqarifmik)
export const LS = [{v: 1e-3, r: 1, label: "1 mH"}, {v: 10e-3, r: 6, label: "10 mH"}, {v: 47e-3, r: 18, label: "47 mH"}];
export const CS = [{v: 10e-9, label: "10 nF"}, {v: 47e-9, label: "47 nF"}, {v: 220e-9, label: "220 nF"}];
export const PROBES = ["R", "L", "C"], FMIN = 100, FMAX = 100000, TAU = 2 * Math.PI, U0 = 1;   // generator amplitudu 1 V
/** Dövrə: o = {R, li, ci} → fiziki kəmiyyətlər (rL — sarğacın öz müqaviməti). */
export function circuit(o) {
    const L = LS[o.li].v, rL = LS[o.li].r, C = CS[o.ci].v, Rt = o.R + rL, w0 = 1 / Math.sqrt(L * C);
    return {R: o.R, L, C, rL, Rt, w0, f0: w0 / TAU, Z0: Math.sqrt(L / C), Q: Math.sqrt(L / C) / Rt, zeta: Rt / 2 * Math.sqrt(C / L)};
}
/** Ötürmə H = U_element / U_generator, kompleks {re, im}. */
export function transfer(c, probe, f) {
    const w = TAU * f, X = w * c.L - 1 / (w * c.C), d = c.Rt * c.Rt + X * X, n = probe === "R" ? [c.R, 0] : probe === "L" ? [c.rL, w * c.L] : [0, -1 / (w * c.C)];
    return {re: (n[0] * c.Rt + n[1] * X) / d, im: (n[1] * c.Rt - n[0] * X) / d};
}
export const mag = h => Math.hypot(h.re, h.im);
export const phase = h => Math.atan2(h.im, h.re) * 180 / Math.PI;
export const db = m => 20 * Math.log10(Math.max(1e-9, m));
export const gain = (c, p, f) => mag(transfer(c, p, f));
export const impedance = (c, f) => { const w = TAU * f; return Math.hypot(c.Rt, w * c.L - 1 / (w * c.C)); };
/** Yarımgüc tezlikləri (R üzərində gərginlik maksimumun 1/√2-si): f₂ − f₁ = R/(2πL). */
export function band(c) { const a = c.Rt / (2 * c.L), s = Math.sqrt(a * a + c.w0 * c.w0); return [(s - a) / TAU, (s + a) / TAU]; }
/** −3 dB kəsim tezliyi (aşağı tezlik süzgəci, C üzərində). */
export function cutoff(c, p = "C") {
    if (p === "R") return null; const up = p === "C"; let a = FMIN / 10, b = FMAX * 10;
    for (let i = 0; i < 70; i++) { const m = Math.sqrt(a * b), on = gain(c, p, m) > Math.SQRT1_2; if (on === up) a = m; else b = m; } return Math.sqrt(a * b);
}
export const peak = (c, p) => { let best = 0; for (let i = 0; i <= 600; i++) best = Math.max(best, gain(c, p, FMIN * 1000 ** (i / 600))); return best; };
/** Pillə cavabı: kondensatorun gərginliyi, 0 → 1 V, t saniyə. */
export function stepC(c, t) {
    if (t <= 0) return 0; const a = c.zeta * c.w0, z = c.zeta;
    if (Math.abs(z - 1) < 1e-4) return 1 - Math.exp(-a * t) * (1 + a * t);
    if (z < 1) { const w = c.w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-a * t) * (Math.cos(w * t) + a / w * Math.sin(w * t)); }
    const s = c.w0 * Math.sqrt(z * z - 1), p = a - s, q = a + s; return 1 - (q * Math.exp(-p * t) - p * Math.exp(-q * t)) / (q - p);
}
export const overshoot = c => (c.zeta >= 1 ? 0 : Math.exp(-Math.PI * c.zeta / Math.sqrt(1 - c.zeta * c.zeta)));
/** Generatorun spektri: [tezlik, amplitud, faza]. mix — 1 kHz siqnal + 20 kHz küy. */
export const MIX = {signal: 1000, noise: 20000, A: 1, N: 0.45};
export function spectrum(wave, f) {
    if (wave === "mix") return [[MIX.signal, MIX.A, 0], [MIX.noise, MIX.N, 0]];
    if (wave === "square") { const out = []; for (let k = 1; k <= 151; k += 2) out.push([f * k, 4 / (Math.PI * k) * Math.sin(Math.PI * k / 152) / (Math.PI * k / 152), 0]); return out; }   // Lanczos hamarlaması
    return [[f, U0, 0]];
}
/** Qərarlaşmış siqnallar: n nöqtə, [0, T] aralığı → {a: generator, b: zond}. */
export function traces(c, probe, wave, f, T, n = 400) {
    const sp = spectrum(wave, f).map(([q, A]) => { const h = c ? transfer(c, probe, q) : {re: 0, im: 0}; return [TAU * q, A, A * h.re, A * h.im]; }), a = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = T * i / (n - 1); let x = 0, y = 0; for (const [w, A, re, im] of sp) { const s = Math.sin(w * t), k = Math.cos(w * t); x += A * s; y += re * s + im * k; } a[i] = x; b[i] = y; } return {a, b};
}
export const FILTER = {R: "zolaq süzgəci", L: "yuxarı tezlik süzgəci", C: "aşağı tezlik süzgəci"};
/** Səs tapşırığı: siqnal azı 90 % (və ən çox 115 %), küy ən çox 2 %. */
export function cleaned(c, p) { const s = gain(c, p, MIX.signal), n = gain(c, p, MIX.noise); return {s, n, ok: s >= 0.9 && s <= 1.15 && n <= 0.02}; }
/** Jurnaldan keyfiyyət əmsalı: pik və iki yarımgüc nöqtəsi. */
export function qFromLog(rows) {
    const top = rows.reduce((a, r) => (!a || r.U > a.U ? r : a), null); if (!top) return null;
    const side = s => rows.filter(r => s * (r.f - top.f) > 0 && Math.abs(r.U / top.U / Math.SQRT1_2 - 1) <= 0.04).sort((a, b) => Math.abs(a.U / top.U - Math.SQRT1_2) - Math.abs(b.U / top.U - Math.SQRT1_2))[0];
    const lo = side(-1), hi = side(1); return lo && hi ? {f0: top.f, f1: lo.f, f2: hi.f, Q: top.f / (hi.f - lo.f)} : null;
}
