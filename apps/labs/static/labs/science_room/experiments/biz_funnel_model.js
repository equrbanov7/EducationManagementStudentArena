// «Marketinq hunisi» modeli (saf JS): onlayn mağazanın reklam büdcəsi və A/B sınağı.
//   kanalın əhatəsi doyur:  baxış(b) = R · (1 − e^(−b / k))        (azalan gəlir: hər növbəti manat az baxış gətirir)
//   huni:  klik = baxış · CTR,  səbət = klik · c,  alış = səbət · a · keyfiyyət
//   CAC = xərc ÷ yeni müştəri,  ROAS = gəlir ÷ xərc,  LTV = orta çek · marja · müştərinin ömürlük sifariş sayı
//   A/B: iki payın z-sınağı, z = (p_B − p_A) / √(p̄(1 − p̄)(1/n_A + 1/n_B)), ikitərəfli p-dəyəri. Rəqəmlər şərtidir.

export const CHANNELS = [
    {id: "search", name: "Axtarış reklamı", short: "Axtarış", reach: 150000, k: 5000, ctr: 0.04, q: 1.2, color: "#3b82c4"},
    {id: "social", name: "Sosial şəbəkə", short: "Sosial", reach: 750000, k: 8000, ctr: 0.012, q: 0.7, color: "#d4573e"},
    {id: "blog", name: "Bloqer", short: "Bloqer", reach: 200000, k: 3000, ctr: 0.02, q: 0.9, color: "#8b5fbf"},
    {id: "mail", name: "E-poçt", short: "E-poçt", reach: 18750, k: 800, ctr: 0.08, q: 1.5, color: "#3f9b6c"},
];
export const IDS = CHANNELS.map(c => c.id), BASE = {cart: 0.10, buy: 0.30};
export const AOV = 40, MARGIN = 0.5, REPEAT = 5, LTV = AOV * MARGIN * REPEAT;
export const BUDGET = 10000, STEP = 100, BMAX = 10000, SHARE_GOAL = 0.97, RATIO_GOAL = 3;
export const START = {search: 1000, social: 6000, blog: 2000, mail: 1000};
/** Bir təkmilləşdirmə: hansı pilləyə neçə faiz bəndi əlavə olunur. */
export const FIXES = {
    none: {name: "Yoxdur", ctr: 0, cart: 0, buy: 0},
    ad: {name: "Reklam mətni: klik +0,4 bənd", ctr: 0.004, cart: 0, buy: 0},
    page: {name: "Məhsul səhifəsi: səbət +3 bənd", ctr: 0, cart: 0.03, buy: 0},
    pay: {name: "Ödəniş səhifəsi: alış +6 bənd", ctr: 0, cart: 0, buy: 0.06},
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function seeded(seed) {
    let s = (Math.floor(seed) >>> 0) || 1;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function cleanAlloc(o) { return Object.fromEntries(CHANNELS.map(c => [c.id, Number.isFinite(o?.[c.id]) ? Math.round(clamp(o[c.id], 0, BMAX) / STEP) * STEP : START[c.id]])); }
export const cleanFix = f => (Object.prototype.hasOwnProperty.call(FIXES, f) ? f : "none");
export const spend = alloc => IDS.reduce((s, id) => s + alloc[id], 0);

/** Bir kanalın hunisi verilmiş büdcədə. */
export function channel(c, b, fix = "none") {
    const f = FIXES[fix], views = c.reach * (1 - Math.exp(-b / c.k)), clicks = views * (c.ctr + f.ctr), carts = clicks * (BASE.cart + f.cart), orders = carts * (BASE.buy + f.buy) * c.q;
    return {views, clicks, carts, orders};
}
/** Bütün huni və göstəricilər. */
export function funnel(alloc, fix = "none") {
    const per = {}, tot = {views: 0, clicks: 0, carts: 0, orders: 0};
    for (const c of CHANNELS) { per[c.id] = channel(c, alloc[c.id], fix); for (const k of Object.keys(tot)) tot[k] += per[c.id][k]; }
    const cost = spend(alloc), revenue = tot.orders * AOV, cac = tot.orders > 0 ? cost / tot.orders : Infinity;
    return {per, ...tot, cost, revenue, cac, roas: cost > 0 ? revenue / cost : 0, ratio: cost > 0 ? LTV / cac : Infinity,
        rates: {ctr: tot.views ? tot.clicks / tot.views : 0, cart: tot.clicks ? tot.carts / tot.clicks : 0, buy: tot.carts ? tot.orders / tot.carts : 0}};
}
/** Kanalda növbəti 100 ₼-ın gətirdiyi əlavə alış. */
export const marginal = (c, b, fix = "none") => channel(c, b + STEP, fix).orders - channel(c, b, fix).orders;

/** Büdcənin ən yaxşı bölgüsü: əyrilər qabarıq olduğu üçün hər 100 ₼ ən çox alış gətirən kanala verilir. */
export function optimal(total = BUDGET, fix = "none") {
    const alloc = Object.fromEntries(IDS.map(id => [id, 0]));
    for (let left = Math.round(total / STEP); left > 0; left--) {
        let best = null, top = -1;
        for (const c of CHANNELS) { if (alloc[c.id] >= BMAX) continue; const m = marginal(c, alloc[c.id], fix); if (m > top) { top = m; best = c.id; } }
        if (!best) break; alloc[best] += STEP;
    }
    return {alloc, orders: funnel(alloc, fix).orders};
}
export const shareOfBest = (alloc, fix = "none") => funnel(alloc, fix).orders / optimal(spend(alloc), fix).orders;
export const splitDone = (alloc, fix = "none") => spend(alloc) === BUDGET && shareOfBest(alloc, fix) >= SHARE_GOAL;

/** LTV : CAC ≥ 3 şərti ilə toplana bilən ən çox müştəri (bölgü optimal olanda) — tapşırığın həddi bunun 95 %-idir. */
export function ratioPlan(fix = "none") {
    let best = {total: 0, orders: 0};
    for (let t = STEP; t <= BMAX * 2; t += STEP) { const o = optimal(t, fix); if (LTV / (t / o.orders) >= RATIO_GOAL) best = {total: t, orders: o.orders}; else break; }
    return {...best, need: Math.floor(best.orders * 0.95)};
}
export const ratioDone = (alloc, fix = "none") => { const f = funnel(alloc, fix); return f.cost > 0 && f.ratio >= RATIO_GOAL && f.orders >= ratioPlan(fix).need; };

/** Hansı təkmilləşdirmə indiki bölgüdə ən çox alış gətirir? */
export function fixGains(alloc) { const base = funnel(alloc, "none").orders; return Object.fromEntries(Object.keys(FIXES).filter(k => k !== "none").map(k => [k, funnel(alloc, k).orders - base])); }
export function bestFix(alloc) { const g = fixGains(alloc); return Object.keys(g).sort((a, b) => g[b] - g[a])[0]; }

// ── A/B sınağı ──────────────────────────────────────────────────────────
export const AB = {perDay: 500, need: 8000, maxDays: 30, alpha: 0.05};
export const SCENARIOS = {
    button: {name: "Sınaq 1: yeni «Səbətə at» düyməsi", pA: 0.05, pB: 0.06},
    title: {name: "Sınaq 2: yeni başlıq", pA: 0.05, pB: 0.05},
};
export const NEED_DAYS = AB.need / AB.perDay;
/** Standart normal paylanma funksiyası (Abramovits–Stiqan yaxınlaşması, xəta < 1e-7). */
export function phi(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989422804014327 * Math.exp(-z * z / 2);
    const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z >= 0 ? 1 - p : p;
}
/** İki payın müqayisəsi. Qaytarır: paylar, z, ikitərəfli p-dəyəri, 95 %-lik intervallar. */
export function compare(cA, nA, cB, nB) {
    if (!(nA > 0 && nB > 0)) return {pA: 0, pB: 0, z: 0, p: 1, ciA: [0, 0], ciB: [0, 0], lift: 0};
    const pA = cA / nA, pB = cB / nB, pool = (cA + cB) / (nA + nB), se = Math.sqrt(pool * (1 - pool) * (1 / nA + 1 / nB)), z = se > 0 ? (pB - pA) / se : 0;
    const ci = (p, n) => { const h = 1.96 * Math.sqrt(p * (1 - p) / n); return [Math.max(0, p - h), p + h]; };
    return {pA, pB, z, p: 2 * (1 - phi(Math.abs(z))), ciA: ci(pA, nA), ciB: ci(pB, nB), lift: pA > 0 ? pB / pA - 1 : 0};
}
/** Lazımi seçmə (hər variantda): n ≈ 16 · p(1 − p) / δ² (80 % güc, 5 % əhəmiyyət). */
export const sampleSize = (p, delta) => Math.ceil(16 * p * (1 - p) / (delta * delta));

/** Toxumlu sınaq: gün-gün yığılan ziyarətçi və alışlar. */
export function abRun(key, seed, days = AB.maxDays) {
    const sc = SCENARIOS[key], rng = seeded(seed * 48271 + (key === "title" ? 7 : 3)), out = [];
    let a = 0, b = 0;
    for (let d = 1; d <= days; d++) {
        for (let i = 0; i < AB.perDay; i++) { if (rng() < sc.pA) a++; if (rng() < sc.pB) b++; }
        out.push({day: d, n: d * AB.perDay, a, b, ...compare(a, d * AB.perDay, b, d * AB.perDay)});
    }
    return out;
}
/** Dərs üçün yararlı toxumlar: 1-ci sınaqda real fərq lazımi seçmədə görünür; 2-cidə erkən günlərdə yalançı «qalib» çıxır, sonda yox olur. */
export function teaches(key, run) {
    const end = run[NEED_DAYS - 1];
    if (key === "button") return end.p < AB.alpha && end.pB > end.pA && run.slice(NEED_DAYS).every(r => r.p < AB.alpha);
    return run.slice(1, 7).some(r => r.p < AB.alpha && r.pB > r.pA) && run.slice(NEED_DAYS - 1).every(r => r.p >= AB.alpha);
}
export function abSeed(key, k = 0) {
    let found = -1;
    for (let s = 1; s < 5000; s++) if (teaches(key, abRun(key, s)) && ++found === k) return s;
    return 1;
}
/** Qərarın qiymətləndirilməsi. verdict: "A" | "B" | "none". Qaytarır: "win" | "early" | "trap" | "wrong" | "wait". */
export function judge(key, row, verdict) {
    if (!row) return "wait";
    const enough = row.n >= AB.need, sig = row.p < AB.alpha, leader = row.pB > row.pA ? "B" : "A";
    if (verdict === "none") return !enough ? "wait" : sig ? "wrong" : "win";
    if (!enough) return sig && verdict === leader ? "trap" : "early";
    return sig && verdict === leader ? "win" : "wrong";
}
export const cacClose = (answer, alloc, fix = "none") => Number.isFinite(answer) && Math.abs(answer - funnel(alloc, fix).cac) <= 0.5;
export function parseNum(text) {
    const s = String(text ?? "").replace(/[\s₼%]/g, "").replace("−", "-").replace(",", ".");
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
