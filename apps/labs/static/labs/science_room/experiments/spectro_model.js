// Spektrofotometr — təmiz model: udma spektrləri, Buger–Lambert–Ber qanunu, səpilən işıq, reqressiya, rəng.
// Qatılıq — mol/L, ε — L/(mol·sm), l = 1 sm, həcm — mL.
export const LAM = [350, 900], CAP = 3, MINV = 1.2, STRAY = 0.003;
export const clampTo = (v, lo, hi, def) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
// zolaqlar: [mərkəz nm, eni σ nm, ε]
export const SUBS = {
    kmno4: {name: "KMnO₄", full: "kalium permanqanat", unit: "mmol/L", k: 1e3, digits: 3, stock: 1.2e-3, bands: [[526, 12, 1650], [546, 10, 1450], [506, 14, 1150], [486, 17, 480], [570, 10, 330], [350, 38, 1500]]},
    cuso4: {name: "CuSO₄", full: "mis(II) sulfat", unit: "mmol/L", k: 1e3, digits: 0, stock: 0.25, bands: [[812, 88, 12]]},
    e133: {name: "Göy boya E133", full: "parlaq göy FCF", unit: "µmol/L", k: 1e6, digits: 2, stock: 24e-6, bands: [[630, 17, 1.2e5], [592, 23, 3.2e4], [409, 13, 1.35e4], [380, 40, 6e3]]},
    e102: {name: "Sarı boya E102", full: "tartrazin", unit: "µmol/L", k: 1e6, digits: 1, stock: 110e-6, bands: [[427, 36, 2.5e4], [350, 25, 6e3]]},
};
export const IDS = Object.keys(SUBS);
export const eps = (id, lam) => SUBS[id].bands.reduce((s, [m, w, e]) => s + e * Math.exp(-0.5 * ((lam - m) / w) ** 2), 0);
export function lamMax(id) { let best = 0, at = 0; for (let l = 370; l <= LAM[1]; l += 0.5) { const e = eps(id, l); if (e > best) { best = e; at = l; } } return at; }
/** Həqiqi optik sıxlıq: A = Σ ε·l·c. conc — {maddə: mol/L}. */
export const absorb = (conc, lam, l = 1) => IDS.reduce((s, id) => s + (conc?.[id] ? eps(id, lam) * conc[id] * l : 0), 0);
/** Cihazın gördüyü: səpilən işıq çox tünd məhlulda A-nı ~2,5-də saxlayır. */
export const seen = A => -Math.log10((10 ** -A + STRAY) / (1 + STRAY));
/** Sıfırlanmamış cihazın sürüşməsi: lampa, küvet divarı, detektor. */
export const drift = lam => 0.09 + 0.3 * ((lam - 560) / 300) ** 2;
export const display = (conc, blank, lam) => seen(absorb(conc, lam)) + drift(lam) - (blank ? seen(absorb(blank, lam)) + drift(lam) : 0);

// ── küvet: v — mL, n — {maddə: µmol·10⁻³ = mL·mol/L}, known — naməlum məhlul qatılmayıb ──
export const emptyCuvette = () => ({v: 0, n: {}, tag: ""});
/** conc məhlulundan v mL əlavə edir (tutumdan artıq sığmır). Qaytarır: əlavə olunan həcm. */
export function pour(c, conc, v, tag = "") {
    const add = Math.max(0, Math.min(v, CAP - c.v)); if (add < 1e-6) return 0;
    for (const id of IDS) if (conc[id]) c.n[id] = (c.n[id] || 0) + conc[id] * add;
    c.v += add; if (tag) c.tag = c.tag && c.tag !== tag ? "mix" : tag; return add;
}
export const concOf = c => { const o = {}; if (c.v > 0) for (const id of IDS) if (c.n[id]) o[id] = c.n[id] / c.v; return o; };
/** Bir maddənin məlum qatılığı; su üçün 0; naməlum və ya qarışıqda null. */
export function knownConc(c, id) { if (c.tag === "unknown" || c.tag === "mixture" || c.tag === "mix") return null; const o = concOf(c), k = Object.keys(o); return k.length === 0 ? 0 : k.length === 1 && k[0] === id ? o[id] : null; }

export function regression(pts) {
    const n = pts.length; if (n < 2) return null; const mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n; let xx = 0, xy = 0, yy = 0;
    for (const [x, y] of pts) { xx += (x - mx) ** 2; xy += (x - mx) * (y - my); yy += (y - my) ** 2; } if (xx < 1e-30 || yy < 1e-30) return null;
    const k = xy / xx; return {k, b: my - k * mx, R2: xy * xy / (xx * yy)};
}
/** Yaxşı kalibrləmə: ən azı 4 fərqli qatılıq, ən böyüyü ən kiçiyindən 2 dəfə çox, R² > 0,995. */
export function goodLine(pts) { const xs = [...new Set(pts.map(p => p[0].toPrecision(2)))].map(Number).filter(x => x > 0), r = regression(pts); return !!(r && r.k > 0 && r.R2 > 0.995 && xs.length >= 4 && Math.max(...xs) >= 2 * Math.min(...xs)); }
/** İki komponentli qarışıq: iki dalğada ölçülən A-dan iki qatılıq. */
export function solveMix(A1, A2, l1, l2, p = "e133", q = "e102") { const a = eps(p, l1), b = eps(q, l1), c = eps(p, l2), d = eps(q, l2), D = a * d - b * c; return [(A1 * d - b * A2) / D, (a * A2 - c * A1) / D]; }
export function secrets(rnd) { const o = {}; for (const id of IDS) o[id] = SUBS[id].stock * (0.2 + 0.32 * rnd()); return {...o, mix: {e133: (3.5 + 4 * rnd()) * 1e-6, e102: (18 + 20 * rnd()) * 1e-6}}; }

/** Ağ işıqda məhlulun rəngi: keçən spektrin R, G, B zolaqlarında payı. */
export function colorOf(conc, path = 1) {
    const out = [[600, 34], [545, 30], [452, 24]].map(([m, w]) => { let s = 0, t = 0; for (let l = m - 2 * w; l <= m + 2 * w; l += w / 4) { const g = Math.exp(-0.5 * ((l - m) / w) ** 2); t += g; s += g * 10 ** -absorb(conc, l, path); } return s / t; });
    return out.map(v => Math.round(255 * Math.pow(v, 1 / 1.6)));
}
/** Təkrarlana bilən təsadüfi ədədlər (toxum kənardan verilir). */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
