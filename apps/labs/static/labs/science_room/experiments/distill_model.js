// Neftin distilləsi — saf model. Neft həqiqi qaynama temperaturu (HQT) əyrisi ilə 10 °C-lik psevdokomponentlərə
// bölünür. Sobada buxarlanma, kolonda Fenske tipli ayrılma (boşqab sayı × flegma), məhsulların keyfiyyəti,
// kokslaşma və iqtisadiyyat. Temperatur °C, paylar həcm %-i, xam neft min barel/gün.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sig = x => 1 / (1 + Math.exp(clamp(x, -60, 60)));
export const CRUDES = {
    light: {label: "Azəri Light", price: 68, tbp: [[-40, 0], [0, 1], [20, 2.5], [70, 7], [100, 11], [150, 18.5], [180, 23], [240, 34], [300, 46], [360, 57.5], [400, 64], [450, 72], [540, 84], [650, 94], [750, 100]]},
    heavy: {label: "Ağır neft", price: 62, tbp: [[-40, 0], [0, 0.3], [20, 0.8], [70, 2.2], [100, 3.8], [150, 7.5], [180, 10.5], [240, 18], [300, 27], [360, 37], [400, 44], [450, 52], [540, 66], [650, 80], [750, 100]]},
};
export const PRODUCTS = [
    {id: "gas", label: "Qaz", price: 36, color: "#cfe3ee"}, {id: "petrol", label: "Benzin", price: 84, color: "#f2d25c"}, {id: "kero", label: "Kerosin", price: 106, color: "#7fd0c4"},
    {id: "diesel", label: "Dizel", price: 102, color: "#d08a2e"}, {id: "residue", label: "Mazut", price: 55, color: "#2b2018"},
];
export const LIMITS = {furnace: [200, 420], reflux: [0.5, 8], trays: [16, 48], c1: [110, 200], c2: [205, 290], c3: [300, 390], feed: [60, 200]};
export const START = {crude: "light", furnace: 350, reflux: 1.5, trays: 30, c1: 140, c2: 260, c3: 350, feed: 120};
export const SPEC = {flash: 38, freeze: -47, dieselFlash: 55, dieselT95: 360, coke: 370};
const T0 = -40, STEP = 10, N = 79, KG = 136;                      // 1 barel ≈ 136 kq
export const temps = Array.from({length: N}, (_, i) => T0 + STEP * (i + 0.5));

export function cumulative(crude, T) {
    const p = CRUDES[crude].tbp; if (T <= p[0][0]) return 0;
    for (let i = 1; i < p.length; i++) if (T <= p[i][0]) return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (T - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
    return 100;
}
const slices = Object.fromEntries(Object.keys(CRUDES).map(k => [k, temps.map(T => cumulative(k, T + STEP / 2) - cumulative(k, T - STEP / 2))]));

/** Məhsulun p %-i qaynayan temperatur. */
export function percentile(dist, p) {
    const sum = dist.reduce((a, b) => a + b, 0); if (sum < 0.05) return NaN;
    let c = 0; const goal = sum * p / 100;
    for (let i = 0; i < N; i++) { if (c + dist[i] >= goal) return T0 + STEP * (i + (goal - c) / (dist[i] || 1)); c += dist[i]; }
    return T0 + STEP * N;
}
/** Alışma temperaturu, °C: Riazi–Daubert düsturu, T10 kelvinlə. */
export function flashPoint(t10) { const K = t10 + 8 + 273.15; return 1 / (-0.024209 + 2.84947 / K + 3.4254e-3 * Math.log(K)) - 273.15; }
export const freezePoint = t95 => -47 + 0.55 * (t95 - 258);
/** Koksun yığılma sürəti, %/s (təcrübə vaxtı ilə). 370 °C-dən aşağıda sıfırdır. */
export const cokeRate = T => (T <= SPEC.coke ? 0 : 0.9 * (Math.exp((T - SPEC.coke) / 13) - 0.6));

/** Bir rejimin hesabı. o — START formasında; o.furnace sobanın həqiqi temperaturudur. */
export function distil(o) {
    const src = slices[o.crude], {c1, c2, c3} = o, R = o.reflux;
    let V = 0; const vap = temps.map((T, i) => { const v = sig((T - o.furnace - 12) / 13); V += src[i] * v; return v; });
    const load = o.feed / 120 * (V / 60) * (1 + 0.35 * R) / 1.525 * 60;               // kolonun yüklənməsi, %
    const eff = 0.65 * (load <= 88 ? 1 : Math.max(0.2, 1 - (load - 88) / 22));
    const stages = Math.max(0.5, o.trays * 0.24 * eff * R / (1 + R)), w = 1 / (0.03 * stages);   // Fenske: ln α ≈ 0,03 / °C
    const dist = PRODUCTS.map(() => new Array(N).fill(0));
    temps.forEach((T, i) => {
        const v = src[i] * vap[i], g = sig((T - 30) / Math.min(w, 9)), a = Math.max(g, sig((T - c1) / w)), b = Math.max(a, sig((T - c2) / w)), d = Math.max(b, sig((T - c3) / w));
        dist[0][i] = v * g; dist[1][i] = v * (a - g); dist[2][i] = v * (b - a); dist[3][i] = v * (d - b); dist[4][i] = src[i] - v * d;
    });
    const crack = clamp((o.furnace - SPEC.coke) / 60, 0, 1) * 5; dist[0][4] += crack; let left = crack;   // krekinq: ağır hissə qaza çevrilir
    for (let i = N - 1; i >= 0 && left > 0; i--) { const q = Math.min(left, dist[4][i]); dist[4][i] -= q; left -= q; }
    const yields = dist.map(d => d.reduce((a, b) => a + b, 0)), pc = (k, p) => percentile(dist[k], p);
    const kero = {t10: pc(2, 10), t95: pc(2, 95)}, diesel = {t10: pc(3, 10), t95: pc(3, 95)};
    const flash = flashPoint(kero.t10), freeze = freezePoint(kero.t95), dieselFlash = flashPoint(diesel.t10);
    const keroOk = yields[2] > 0.5 && flash >= SPEC.flash && freeze <= SPEC.freeze, dieselOk = yields[3] > 0.5 && diesel.t95 <= SPEC.dieselT95 && dieselFlash >= SPEC.dieselFlash;
    // iqtisadiyyat, $/barel: normadan kənar məhsul ucuz satılır
    const price = PRODUCTS.map((p, i) => p.price - (i === 2 && !keroOk ? 22 : i === 3 && !dieselOk ? 18 : 0));
    const income = yields.reduce((s, y, i) => s + y / 100 * price[i], 0);
    const heat = KG * (2.7 * Math.max(0, o.furnace - 240) + 270 * V / 100 * (1 + 0.45 * R)) / 1e6;       // GJ/barel
    const energy = heat / 0.85 * 11, fixed = 3.2 + 0.03 * o.trays, margin = income - CRUDES[o.crude].price - energy - fixed;
    return {dist, yields, vapour: V, load, flood: load > 88, stages, width: w, flash, freeze, kero, diesel, dieselFlash, keroOk, dieselOk, overlap: kero.t95 - pc(3, 5), income, heat, energy, margin, profit: margin * o.feed};
}

// ── jurnal üzrə tapşırıqlar ───────────────────────────────────────────────
// Sətir: {crude, furnace, reflux, trays, c1, c2, c3, feed, y: [5], flash, freeze, overlap, profit, keroOk, dieselOk, coke}
export const GOAL = 820;                                          // «Azəri Light» üçün mənfəət hədəfi, min $/gün
const same = (a, b, keys) => keys.every(k => (typeof a[k] === "string" ? a[k] === b[k] : Math.abs(a[k] - b[k]) < (k === "furnace" ? 3 : 1e-6)));
export function checkRows(rows, seenCoke = false) {
    const done = new Set(), rest = ["furnace", "trays", "c1", "c2", "c3", "feed"];
    for (const r of rows) {
        if (r.y[1] >= 5 && r.y[2] >= 5 && r.y[3] >= 8) done.add("first");
        if (r.keroOk && r.y[2] >= 12) done.add("kerosene");
        if (r.crude === "light" && r.keroOk && r.dieselOk && r.furnace <= SPEC.coke && r.profit >= GOAL) done.add("profit");
        for (const q of rows) if (q.crude !== r.crude && r.y[3] > 5 && same(r, q, [...rest, "reflux"])) done.add("crudes");
        const set = rows.filter(q => same(q, r, ["crude", ...rest])), R = set.map(q => q.reflux);
        if (new Set(R).size >= 3 && Math.max(...R) - Math.min(...R) >= 3) { const lo = set.find(q => q.reflux === Math.min(...R)), hi = set.find(q => q.reflux === Math.max(...R)); if (Math.abs(lo.overlap - hi.overlap) >= 5) done.add("sharp"); }
    }
    const last = rows.at(-1);
    if (seenCoke && last && last.furnace <= SPEC.coke && last.furnace > 300) done.add("coking");
    return [...done];
}
