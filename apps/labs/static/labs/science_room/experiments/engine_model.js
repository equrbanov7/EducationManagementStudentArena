// İstilik mühərriki — təmiz model (DOM yoxdur): 1 mol ideal qaz, kvazistatik proseslər.
// Vahidlər: V — L, T — K, p — kPa (kPa·L = J), iş və istilik — J.
export const R = 8.314462618;
export const VLIM = [2, 55];
export const GASES = {mono: {name: "bir atomlu (He, Ar)", cv: 1.5 * R, g: 5 / 3}, di: {name: "iki atomlu (N₂, O₂)", cv: 2.5 * R, g: 7 / 5}};
export const clampTo = (v, lo, hi, def) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);

export const pressure = (V, T) => R * T / V;
export const carnot = (Th, Tc) => 1 - Tc / Th;
export const ottoEta = (r, g) => 1 - Math.pow(r, 1 - g);
export const dieselEta = (r, rho, g) => 1 - Math.pow(r, 1 - g) * (Math.pow(rho, g) - 1) / (g * (rho - 1));
/** Entropiya (J/K), hesablama nöqtəsi 300 K, 24 L. */
export const entropy = (V, T, gas) => gas.cv * Math.log(T / 300) + R * Math.log(V / 24);
/** Verilmiş (V0, T0) adiabatında T olan həcm. */
export const adiabatV = (V0, T0, T, gas) => V0 * Math.pow(T0 / T, 1 / (gas.g - 1));

// ── addımlar: qazın halını dəyişir, {W, Q} qaytarır (W — qazın gördüyü iş, Q — aldığı istilik) ──
export function isotherm(s, V1) { const W = R * s.T * Math.log(V1 / s.V); s.V = V1; return {W, Q: W}; }
export function adiabat(s, V1, gas) { const T1 = s.T * Math.pow(s.V / V1, gas.g - 1), W = gas.cv * (s.T - T1); s.V = V1; s.T = T1; return {W, Q: 0}; }
export function isochor(s, T1, gas) { const Q = gas.cv * (T1 - s.T); s.T = T1; return {W: 0, Q}; }
export function isobar(s, T1, gas) { const V1 = s.V * T1 / s.T, W = R * (T1 - s.T), Q = (gas.cv + R) * (T1 - s.T); s.V = V1; s.T = T1; return {W, Q}; }

/** Dövrün hesabı: başlanğıc nöqtə, cəm W, alınan Qh, verilən Qc, qapanma. */
export function newCycle(s) { return {V0: s.V, T0: s.T, W: 0, Qh: 0, Qc: 0, far: 0, len: 0}; }
export function track(c, s, d) {
    c.W += d.W; if (d.Q > 0) c.Qh += d.Q; else c.Qc -= d.Q;
    const m = Math.hypot(Math.log(s.V / c.V0), 1.5 * Math.log(s.T / c.T0));
    c.len += Math.abs(m - (c.last ?? 0)); c.last = m; c.far = Math.max(c.far, m);
    return m;
}
/** Uzaqlaşıb başlanğıca qayıdanda dövr bağlanır. */
export const closes = (c, m) => c.far > 0.2 && m < 0.022;
export function result(c, Th, Tc) {
    const W = c.Qh - c.Qc;
    return {W, Qh: c.Qh, Qc: c.Qc, eta: W > 0 && c.Qh > 0 ? W / c.Qh : 0, etaC: carnot(Th, Tc)};
}
/** Əl ilə çəkəndə «dayaq» həcmləri: izolyasiyada T = Th, Tc; izotermdə — başlanğıc adiabatı. */
export function detents(s, contact, set, cyc, gas) {
    if (contact === "ins") return [set.Th, set.Tc].map(T => adiabatV(s.V, s.T, T, gas));
    if ((contact === "hot" || contact === "cold") && cyc && cyc.far > 0.05) return [adiabatV(cyc.V0, cyc.T0, s.T, gas)];
    return [];
}

/**
 * Avtomatik dövrlər. Genişlənmə və sıxılma yarımları həcmin funksiyasıdır, izoxorlar ölü nöqtələrdədir.
 * Qaytarır: {Vmin, Vmax, exp(V)→{T,k}, cmp(V)→{T,k}, top, bottom (izoxor və ya null), W, Qh, Qc, eta, note}
 */
export function makeCycle(kind, {Th, Tc, r, Qin, regen}, gas, Vmax = 50) {
    const Vmin = Vmax / r, {cv, g} = gas, e = g - 1;
    const ad = (V0, T0) => V => T0 * Math.pow(V0 / V, e);
    if (kind === "carnot") {
        const k = Math.pow(Th / Tc, 1 / e), V2 = Vmax / k, V4 = Vmin * k;
        if (V2 <= Vmin * 1.02) return {error: `Karno dövrü üçün sıxma dərəcəsi ən azı ${(k * 1.05).toFixed(1).replace(".", ",")} olmalıdır.`, Vmin, Vmax};
        const down = ad(Vmin, Th), up = ad(Vmax, Tc), Qh = R * Th * Math.log(V2 / Vmin), Qc = R * Tc * Math.log(Vmax / V4);
        return {kind, Vmin, Vmax, exp: V => (V <= V2 ? {T: Th, k: "hot"} : {T: up(V), k: "ins"}), cmp: V => (V >= V4 ? {T: Tc, k: "cold"} : {T: down(V), k: "ins"}), top: null, bottom: null, Qh, Qc, W: Qh - Qc, eta: 1 - Qc / Qh, Tmax: Th, Tmin: Tc};
    }
    if (kind === "stirling") {
        const a = R * Math.log(r), Qreg = cv * (Th - Tc), Qh = Th * a + (regen ? 0 : Qreg), Qc = Tc * a + (regen ? 0 : Qreg);
        return {kind, Vmin, Vmax, exp: () => ({T: Th, k: "hot"}), cmp: () => ({T: Tc, k: "cold"}), top: {T0: Tc, T1: Th, k: regen ? "regen" : "hot"}, bottom: {T0: Th, T1: Tc, k: regen ? "regen" : "cold"}, Qh, Qc, W: Qh - Qc, eta: 1 - Qc / Qh, Tmax: Th, Tmin: Tc, Qreg};
    }
    const T1 = Tc, T2 = T1 * Math.pow(r, e), cmp = V => ({T: ad(Vmax, T1)(V), k: "ins"});
    if (kind === "otto") {
        const T3 = T2 + Qin / cv, ex = ad(Vmin, T3), T4 = ex(Vmax), Qc = cv * (T4 - T1);
        return {kind, Vmin, Vmax, exp: V => ({T: ex(V), k: "ins"}), cmp, top: {T0: T2, T1: T3, k: "spark"}, bottom: {T0: T4, T1, k: "cold"}, Qh: Qin, Qc, W: Qin - Qc, eta: 1 - Qc / Qin, Tmax: T3, Tmin: T1};
    }
    const T3 = T2 + Qin / (cv + R), rho = T3 / T2, V3 = Vmin * rho;
    if (V3 > Vmax * 0.9) return {error: "Yanacaq çoxdur: istiliyi azaldın.", Vmin, Vmax};
    const ex = ad(V3, T3), T4 = ex(Vmax), Qc = cv * (T4 - T1);
    return {kind, Vmin, Vmax, rho, exp: V => (V <= V3 ? {T: T2 * V / Vmin, k: "spark"} : {T: ex(V), k: "ins"}), cmp, top: null, bottom: {T0: T4, T1, k: "cold"}, Qh: Qin, Qc, W: Qin - Qc, eta: 1 - Qc / Qin, Tmax: T3, Tmin: T1};
}
/** Çarxqolu: φ ∈ [0,1) dövr fazası; ölü nöqtələrdə izoxor üçün qısa dayanma. crank — bucaq (rad), x — gedişin payı 0…1. */
export const DWELL = 0.07;
export function cycleState(c, phi) {
    const f = ((phi % 1) + 1) % 1, d1 = c.top ? DWELL : 0, d2 = c.bottom ? DWELL : 0, half = (1 - d1 - d2) / 2;
    const slider = a => { const q = c.q ?? 0.45; return (1 - Math.cos(a)) / 2 + (1 - Math.sqrt(1 - q * q * Math.sin(a) ** 2)) / (2 * q); };   // q = R/l, sürüngəc mexanizmi
    const span = c.Vmax - c.Vmin, iso = (o, k) => ({T: o.T0 + (o.T1 - o.T0) * k, k: o.k});
    if (f < d1) return {V: c.Vmin, crank: 0, ...iso(c.top, f / d1)};
    if (f < d1 + half) { const a = Math.PI * (f - d1) / half, V = c.Vmin + span * Math.min(1, slider(a)); return {V, crank: a, ...c.exp(V)}; }
    if (f < d1 + half + d2) return {V: c.Vmax, crank: Math.PI, ...iso(c.bottom, (f - d1 - half) / d2)};
    const a = Math.PI + Math.PI * (f - d1 - half - d2) / half, V = c.Vmin + span * Math.max(0, Math.min(1, slider(a)));
    return {V, crank: a, ...c.cmp(V)};
}
/** Dövrün qapalı əyrisi: [{V, T, k}]. */
export function cyclePath(c, n = 240) { const out = []; for (let i = 0; i <= n; i++) { const s = cycleState(c, (i % n) / n); out.push({V: s.V, T: s.T, k: s.k}); } return out; }
/** Çoxbucaqlının sahəsi = dövrün işi (J). */
export function loopWork(path) { let A = 0; for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i]; A += (b.V - a.V) * (pressure(a.V, a.T) + pressure(b.V, b.T)) / 2; } return A; }
