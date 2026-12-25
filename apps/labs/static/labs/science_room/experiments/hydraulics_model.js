// Boru axınının saf modeli: kəsilməzlik, Bernulli, Reynolds, sürtünmə (Puazeyl / Haaland), yerli itkilər, Venturi.
// Boru üfüqidir, üç hissədən ibarətdir; hündürlüklər borunun oxundan metrlə ölçülür.
export const G = 9.81, LSEG = [0.5, 0.24, 0.5];                   // hissələrin uzunluğu, m
export const TAPS = [0.42, 0.56, 1.1];                             // manometrlərin yeri, m
export const TOTAL = LSEG[0] + LSEG[1] + LSEG[2];
export const FLUIDS = {
    water: {id: "water", name: "Su, 20 °C", rho: 998, mu: 1.002e-3, color: "#5cb8e6"},
    hot: {id: "hot", name: "Su, 60 °C", rho: 983, mu: 0.466e-3, color: "#7cc9d8"},
    glyc: {id: "glyc", name: "Qliserin 50 %", rho: 1126, mu: 6.0e-3, color: "#a5c98a"},
    oil: {id: "oil", name: "Mineral yağ", rho: 870, mu: 0.060, color: "#d9a53a"},
};
export const WALLS = {glass: {id: "glass", name: "Şüşə (hamar)", e: 0}, steel: {id: "steel", name: "Paslı polad", e: 0.4e-3}};
export const DLIM = [10, 50], QLIM = [0.5, 80], HMAX = 1.0, RE1 = 2300, RE2 = 4000;    // mm, L/dəq, m
export const area = D => Math.PI * D * D / 4;
export const lpm = q => q / 60000;                                // L/dəq → m³/s
export const speed = (Q, D) => lpm(Q) / area(D / 1000);           // Q L/dəq, D mm → m/s
export const reynolds = (f, v, D) => f.rho * v * D / 1000 / f.mu;
/** Darsi sürtünmə əmsalı: laminar 64/Re, turbulent Haaland, arada hamar keçid. */
export function friction(Re, rel) {
    const lam = 64 / Math.max(Re, 1e-9); if (Re <= RE1) return lam;
    const tur = r => (-1.8 * Math.log10(6.9 / r + Math.pow(rel / 3.7, 1.11))) ** -2; if (Re >= RE2) return tur(Re);
    const t = (Re - RE1) / (RE2 - RE1), s = t * t * (3 - 2 * t); return (64 / RE1) * (1 - s) + tur(RE2) * s;
}
export const regime = Re => (Re < RE1 ? "lam" : Re < RE2 ? "mid" : "tur");
/** Bütün boru: s = {Q, D: [mm×3], fluid, wall, ideal, Hout}. Çıxışda pyezometrik basqı Hout (m maye sütunu). */
export function solve(s) {
    const f = FLUIDS[s.fluid], e = WALLS[s.wall].e, seg = s.D.map((D, i) => { const v = speed(s.Q, D), Re = reynolds(f, v, D), fr = friction(Re, e / (D / 1000)); return {D, v, Re, f: fr, L: LSEG[i], dyn: v * v / (2 * G), hf: s.ideal ? 0 : fr * LSEG[i] / (D / 1000) * v * v / (2 * G), reg: regime(Re)}; });
    // yerli itki: daralma 0,05·v²/2g (hamar konus), genişlənmə 0,2·(v₁−v₂)²/2g (diffuzor)
    const joint = [0, 1].map(i => (s.ideal ? 0 : seg[i + 1].v > seg[i].v ? 0.05 * seg[i + 1].dyn : 0.2 * (seg[i].v - seg[i + 1].v) ** 2 / (2 * G)));
    /** x nöqtəsində pyezometrik basqı (statik) və tam basqı. */
    const lossTo = x => { let h = 0, a = 0; for (let i = 0; i < 3; i++) { const b = a + LSEG[i]; h += seg[i].hf * Math.max(0, Math.min(1, (x - a) / LSEG[i])); if (i < 2 && x > b) h += joint[i]; a = b; } return h; };
    const all = lossTo(TOTAL), E0 = s.Hout + seg[2].dyn + all, at = x => { const i = x <= LSEG[0] ? 0 : x <= LSEG[0] + LSEG[1] ? 1 : 2, total = E0 - lossTo(x); return {i, total, stat: total - seg[i].dyn, v: seg[i].v}; };
    const taps = TAPS.map(x => at(x).stat);
    return {f, seg, joint, at, taps, E0, loss: all, hloss: seg.reduce((a, q) => a + q.hf, 0) + joint[0] + joint[1], p: taps.map(h => f.rho * G * h)};
}
/** Venturi: iki manometrin fərqindən (m) ideal sərf, L/dəq. */
export function venturi(dh, D1, D2) { const a1 = area(D1 / 1000), a2 = area(D2 / 1000); return dh <= 0 || a2 >= a1 ? 0 : a2 * Math.sqrt(2 * G * dh / (1 - (a2 / a1) ** 2)) * 60000; }
export const critQ = (fluid, D) => RE1 * FLUIDS[fluid].mu / FLUIDS[fluid].rho * Math.PI * (D / 1000) / 4 * 60000;
/** ln y – ln x meyli. */
export function power(pts) { const p = pts.map(([x, y]) => [Math.log(x), Math.log(y)]), n = p.length, mx = p.reduce((a, q) => a + q[0], 0) / n, my = p.reduce((a, q) => a + q[1], 0) / n; let a = 0, b = 0; for (const [x, y] of p) { a += (x - mx) * (y - my); b += (x - mx) ** 2; } return b ? a / b : 0; }
/** İtki üstü: eyni maye/divar/düz boru, eyni rejim, ən azı 3 fərqli sərf, Q nisbəti ≥ 2. rows: {key, reg, Q, h} */
export function lossPower(rows, reg) {
    const by = {}; for (const r of rows) if (r.reg === reg && r.h > 1e-4) (by[r.key] ??= new Map()).set(r.Q, r.h);
    for (const m of Object.values(by)) { const q = [...m.keys()]; if (q.length >= 3 && Math.max(...q) / Math.min(...q) >= 2) return power([...m.entries()]); }
    return null;
}
/** Bernulli yoxlaması: ölçülən Δh və (v₂² − v₁²)/2g. */
export const bernoulli = s => (speed(s.Q, s.D[1]) ** 2 - speed(s.Q, s.D[0]) ** 2) / (2 * G);
export const SECRETQ = [23.5, 31, 18.2, 27.4, 35.6];
