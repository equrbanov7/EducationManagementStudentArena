// Kimya · Qaz qabarcıqları — kinetika və stexiometriya modeli (səhnədən asılı deyil).
//
//   Mg + 2HCl → MgCl₂ + H₂↑        Zn + 2HCl → ZnCl₂ + H₂↑        Fe + 2HCl → FeCl₂ + H₂↑
//   CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑                             Cu + HCl → reaksiya yoxdur
// Hər mol bərk maddə 2 mol HCl sərf edir və 1 mol qaz verir; qazın molyar həcmi 24 L/mol (otaq şəraiti).
// Sürət (mol qaz / s):  r = k · S · [HCl]ⁿ · exp(−Ea/R · (1/T − 1/293 K)),
//   k — maddəyə və formasına görə (toz > qranul: səth sahəsi böyükdür), S = (n/n₀)^(2/3) — kiçilən
//   hissəciyin səthi, [HCl] = n(HCl)/V hər addımda azalır (turşu da limitləyici ola bilər).
export const VM = 24000;          // mL/mol
export const R = 8.314;
export const CAP = 100;           // mL — şprisin və silindrin tutumu

export const SOLIDS = [
    {id: "mg", name: "Mg lent", formula: "Mg", form: "lent", M: 24.31, mass: 0.05, gas: "H2", k: 8.3e-5, n: 1, Ea: 35000, color: "#c9ced6"},
    {id: "zng", name: "Zn qranul", formula: "Zn", form: "qranul", M: 65.38, mass: 0.2, gas: "H2", k: 1.5e-5, n: 1, Ea: 45000, color: "#a3aab3"},
    {id: "znp", name: "Zn tozu", formula: "Zn", form: "toz", M: 65.38, mass: 0.2, gas: "H2", k: 1.0e-4, n: 1, Ea: 45000, color: "#8d949c"},
    {id: "fe", name: "Fe ovuntusu", formula: "Fe", form: "ovuntu", M: 55.85, mass: 0.15, gas: "H2", k: 9.0e-6, n: 1, Ea: 50000, color: "#5b5f66"},
    {id: "cu", name: "Cu qırıntısı", formula: "Cu", form: "qırıntı", M: 63.55, mass: 0.2, gas: null, k: 0, n: 1, Ea: 0, color: "#c8773e"},
    {id: "caco3", name: "CaCO₃ mərmər", formula: "CaCO₃", form: "mərmər parçası", M: 100.09, mass: 0.25, gas: "CO2", k: 4.2e-5, n: 1, Ea: 40000, color: "#eeeae2"},
];
export const SOLID = Object.fromEntries(SOLIDS.map(s => [s.id, s]));
export const GAS_NAME = {H2: "H₂", CO2: "CO₂"};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Təzə kolba: c (mol/L), V (mL). */
export function freshFlask(c, V) {
    return {V, hcl: (c * V) / 1000, solid: null, n: 0, n0: 0, mass: 0, made: 0, fe: 0};
}
export const acidConc = f => (f.V > 0 ? f.hcl / (f.V / 1000) : 0);

export function arrhenius(Ea, Tc) {
    return Math.exp((-Ea / R) * (1 / (Tc + 273.15) - 1 / 293.15));
}
/** Ani sürət, mol/s. */
export function rate(f, Tc) {
    const s = SOLID[f.solid];
    if (!s || !s.gas || f.n <= 0 || f.hcl <= 1e-9 || f.n0 <= 0) return 0;
    const S = Math.pow(f.n / f.n0, 2 / 3);
    return s.k * S * Math.pow(acidConc(f), s.n) * arrhenius(s.Ea, Tc);
}
/** dt addımı: qaytarır yaranan qazın miqdarını (mol). Kiçik alt addımlarla inteqrasiya. */
export function step(f, Tc, dt) {
    let made = 0;
    const steps = Math.max(1, Math.ceil(dt / 0.02));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
        const r = rate(f, Tc);
        if (r <= 0) break;
        const dn = Math.min(r * h, f.n, f.hcl / 2);
        f.n -= dn; f.hcl -= 2 * dn; f.made += dn; made += dn;
        if (f.solid === "fe") f.fe += dn;
    }
    if (f.n < 1e-10) f.n = 0;
    if (f.hcl < 1e-10) f.hcl = 0;
    return made;
}
/** Bərk maddə əlavə et (bir porsiya). */
export function addSolid(f, id) {
    const s = SOLID[id];
    const mol = s.mass / s.M;
    f.solid = id; f.n += mol; f.n0 += mol; f.mass += s.mass;
}
/** Nəzəri maksimum qaz həcmi (mL) — limitləyici reagentə görə. */
export function theoreticalV(f) {
    const s = SOLID[f.solid];
    if (!s?.gas) return 0;
    return Math.min(f.n0, (f.hcl + 2 * f.made) / 2) * VM;
}
export function limiting(f) {
    const s = SOLID[f.solid];
    if (!s?.gas) return "—";
    return f.n0 <= (f.hcl + 2 * f.made) / 2 ? s.formula : "HCl";
}
export function done(f) {
    const s = SOLID[f.solid];
    return !s || !s.gas || f.n <= 1e-9 || f.hcl <= 1e-9;
}

/** Run nöqtələrindən başlanğıc sürət (mL/s): ilk 10 s-də toplanan həcm / vaxt. */
export function initialRate(points) {
    if (!points || points.length < 2) return 0;
    const t0 = points[0][0];
    const end = points.find(p => p[0] - t0 >= 10) || points.at(-1);
    const dt = end[0] - t0;
    return dt > 0 ? (end[1] - points[0][1]) / dt : 0;
}
