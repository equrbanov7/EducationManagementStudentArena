// «Bələdiyyə büdcəsi» — təmiz model (DOM yoxdur). Uydurma Çinarlı şəhərinin 8 illik müddəti:
// gəlir = əmlak vergisi + biznes rüsumu (Laffer əyrisi) + transfert; xərc = 5 xidmət + ehtiyat fondu + borc faizi.
// Xidmətin keyfiyyəti maliyyəyə gecikmə ilə çatır; dörd sakin qrupu fərqli xidmətlərə və vergilərə həssasdır
// (məmnuniyyət keyfiyyətin kvadratı ilə artır: yarımçıq xidmət sakini yarı qədər də razı salmır).
// Bütün məbləğlər mln ₼-dır və şərtidir.

export const YEARS = 8, TRANSFER = 20, RATE = 0.05, DEBT0 = 40, PROP_BASE = 2000, BIZ_BASE = 400;
export const LIMITS = {t1: [0.5, 3, 0.1], t2: [0, 14, 0.5], spend: [0, 30, 1], save: [0, 15, 1]};
export const GOAL = {group: 75, debt: 25, calm: 55, floor: 0.6, avg: 75, end: 0.8};

export const AREAS = [
    {id: "roads", name: "Yollar və işıqlar", short: "Yollar", need: 20, speed: 0.5, start: 0.5, color: "#e0a23a"},
    {id: "schools", name: "Məktəblər", short: "Məktəblər", need: 24, speed: 0.5, start: 0.6, color: "#4f8fd6"},
    {id: "health", name: "Səhiyyə", short: "Səhiyyə", need: 22, speed: 0.6, start: 0.6, color: "#d9605a"},
    {id: "waste", name: "Tullantı", short: "Tullantı", need: 10, speed: 0.9, start: 0.7, color: "#8d7bc9"},
    {id: "parks", name: "Parklar", short: "Parklar", need: 8, speed: 0.6, start: 0.5, color: "#4fae7a"},
];
export const GROUPS = [
    {id: "fam", name: "Ailələr", w: {schools: 0.45, health: 0.2, parks: 0.2, waste: 0.15}, prop: 10, biz: 0, color: "#4f8fd6"},
    {id: "old", name: "Təqaüdçülər", w: {health: 0.5, waste: 0.2, roads: 0.15, parks: 0.15}, prop: 18, biz: 0, color: "#d9605a"},
    {id: "biz", name: "Sahibkarlar", w: {roads: 0.5, waste: 0.2, schools: 0.1, health: 0.1, parks: 0.1}, prop: 6, biz: 6, color: "#e0a23a"},
    {id: "young", name: "Gənclər", w: {parks: 0.35, schools: 0.3, roads: 0.2, waste: 0.15}, prop: 5, biz: 1.5, color: "#4fae7a"},
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = v => Math.round(v * 100) / 100;
const snap = (v, [a, b, s], d) => (Number.isFinite(v) ? r2(clamp(Math.round(v / s) * s, a, b)) : d);

export const defaultPlan = () => ({t1: 1.5, t2: 5, save: 0, spend: {roads: 16, schools: 22, health: 20, waste: 10, parks: 8}});
/** İstənilən (saxlanmış, zədəli) planı hədlərə salır. */
export function cleanPlan(p) {
    const d = defaultPlan(), out = {t1: snap(p?.t1, LIMITS.t1, d.t1), t2: snap(p?.t2, LIMITS.t2, d.t2), save: snap(p?.save, LIMITS.save, 0), spend: {}};
    for (const a of AREAS) out.spend[a.id] = snap(p?.spend?.[a.id], LIMITS.spend, d.spend[a.id]);
    return out;
}

/** Selin ili müddətin nömrəsindən (toxumdan) asılıdır: 4, 5 və ya 6-cı il — təsadüf yoxdur, eyni toxum eyni ili verir. */
export const floodYear = seed => 4 + (((Math.round(seed) % 3) + 3) % 3);
export function createCity(seed = 1) {
    return {seed, year: 0, debt: DEBT0, reserve: 0, flood: floodYear(seed), q: Object.fromEntries(AREAS.map(a => [a.id, a.start])), history: []};
}

/** Biznes rüsumu: dərəcə artdıqca baza kiçilir (firmalar köçür) — Laffer əyrisi, zirvə 8,75 %-dədir; yaxşı yol bazanı böyüdür. */
export const bizBase = (t2, roads) => BIZ_BASE * Math.max(0, 1.4 - 0.08 * t2) * (0.8 + 0.25 * roads);
export const bizRevenue = (t2, roads) => (t2 / 100) * bizBase(t2, roads);
export const propRevenue = t1 => (t1 / 100) * PROP_BASE;
export const BIZ_PEAK = 8.75;

/** Xərcin təmin etdiyi hədəf keyfiyyət: ehtiyacdan artığı fayda vermir. */
export const target = (area, money) => clamp(money / area.need, 0, 1);
export function nextQuality(q, spend) {
    const out = {};
    for (const a of AREAS) out[a.id] = clamp(q[a.id] + a.speed * (target(a, spend[a.id]) - q[a.id]), 0, 1);
    return out;
}
export function satisfaction(group, q, plan) {
    let s = 0;
    for (const [k, w] of Object.entries(group.w)) s += w * q[k] * q[k];
    const tax = clamp(group.prop * (plan.t1 - 1.5) + group.biz * (plan.t2 - 5), -8, 60);
    return clamp(100 * s - tax, 0, 100);
}
export const floodDamage = roads => 14 + 12 * (1 - roads);

/** İlin hesabı (vəziyyəti dəyişmir): gəlirlər, xərclər, saldo, yeni keyfiyyət və məmnuniyyət. */
export function preview(city, rawPlan) {
    const plan = cleanPlan(rawPlan), prop = propRevenue(plan.t1), biz = bizRevenue(plan.t2, city.q.roads);
    const revenue = prop + biz + TRANSFER, services = AREAS.reduce((s, a) => s + plan.spend[a.id], 0), interest = RATE * city.debt;
    const spending = services + plan.save + interest, balance = revenue - spending, q = nextQuality(city.q, plan.spend);
    const sat = Object.fromEntries(GROUPS.map(g => [g.id, satisfaction(g, q, plan)]));
    const mood = GROUPS.reduce((s, g) => s + sat[g.id], 0) / GROUPS.length;
    return {plan, prop, biz, transfer: TRANSFER, revenue, services, interest, save: plan.save, spending, balance, q, sat, mood};
}

/** İli bağlayır: borc/ehtiyat yenilənir, sel ilində zərər əvvəl fonddan, çatmayanı borcdan ödənir. */
export function closeYear(city, rawPlan) {
    if (city.year >= YEARS) return null;
    const p = preview(city, rawPlan), year = city.year + 1;
    let debt = city.debt - p.balance, reserve = city.reserve + p.save, flood = null;
    const q = {...p.q};
    if (year === city.flood) {
        const damage = floodDamage(q.roads), fromFund = Math.min(reserve, damage), loan = damage - fromFund;
        reserve -= fromFund; debt += loan;
        q.roads = clamp(q.roads - (loan > 0.005 ? 0.3 : 0.1), 0, 1);
        if (loan > 0.005) q.parks = clamp(q.parks - 0.2, 0, 1);
        flood = {damage, fromFund, loan, covered: loan <= 0.005};
    }
    if (debt < 0) { reserve += -debt; debt = 0; }
    const row = {year, plan: p.plan, prop: p.prop, biz: p.biz, revenue: p.revenue, spending: p.spending, balance: p.balance, sat: p.sat, mood: p.mood, q, debt, reserve, flood};
    city.year = year; city.debt = debt; city.reserve = reserve; city.q = q; city.history.push(row);
    return row;
}
/** Saxlanmış planlardan şəhəri bərpa edir. */
export function replay(seed, plans) {
    const city = createCity(seed);
    for (const p of (Array.isArray(plans) ? plans : []).slice(0, YEARS)) closeYear(city, p);
    return city;
}

// ── tapşırıqların yoxlanması (hər biri bağlanmış illərin sətirləri üzərində) ──
export const minQ = row => Math.min(...AREAS.map(a => row.q[a.id]));
export const minSat = row => Math.min(...GROUPS.map(g => row.sat[g.id]));
export const balanced = row => !!row && row.balance >= -0.005 && minQ(row) >= GOAL.floor;
export const allHappy = row => !!row && row.balance >= -0.005 && minSat(row) >= GOAL.group;
/** Laffer: ən azı 3 fərqli dərəcə sınanıb və sonuncu il zirvənin ±0,5 bəndindədir. */
export function lafferFound(rows) {
    const last = rows[rows.length - 1];
    return !!last && new Set(rows.map(r => r.plan.t2)).size >= 3 && Math.abs(last.plan.t2 - BIZ_PEAK) <= 0.5;
}
export const floodCovered = row => !!row?.flood?.covered;
/** Borc azalıb, amma şəhər «ac saxlanmayıb»: heç bir qrup həddən aşağı deyil. */
export const debtCut = row => !!row && row.debt <= GOAL.debt && minSat(row) >= GOAL.calm;
export function termWon(city) {
    if (city.year < YEARS) return false;
    const h = city.history, last = h[h.length - 1];
    return last.debt <= DEBT0 && h.reduce((s, r) => s + r.mood, 0) / h.length >= GOAL.avg && minQ(last) >= GOAL.end;
}
export const termMood = city => (city.history.length ? city.history.reduce((s, r) => s + r.mood, 0) / city.history.length : 0);
