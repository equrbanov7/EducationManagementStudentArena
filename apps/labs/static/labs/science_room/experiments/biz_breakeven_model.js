// «Zərərsizlik nöqtəsi» modeli (saf JS): qəhvəxananın bir ayı. Xərc–həcm–mənfəət (CVP) təhlili.
//   töhfə marjası      m = p − v                     (bir fincanın sabit xərcləri örtməyə verdiyi pay)
//   zərərsizlik nöqtəsi Q* = F / m ədəd,  gəlirlə  F / (m / p)
//   hədəf mənfəət T     Q = (F + T) / m
//   təhlükəsizlik marjası (Q − Q*) / Q
//   iki məhsul          m̄ = s·m₁ + (1 − s)·m₂  (s — qəhvənin satışdakı payı),  Q* = F / m̄
// Gündəlik tələb qiymətdən asılıdır: orta 260 − 40·p fincan, həftənin günü və təsadüf ilə dəyişir. Rəqəmlər şərtidir.

export const STD = {p: 3, v: 1.2, F: 6000}, DAYS = 30;
export const LIM = {p: [2, 6, 0.05], v: [0.6, 2.5, 0.05], F: [3000, 12000, 100], share: [0.4, 0.95, 0.05], target: [500, 6000, 100]};
export const PASTRY = {p: 6, v: 3};                       // ikinci məhsul: şirniyyat
export const MACHINE = {F: 1500, v: 0.4};                  // avtomat qəhvə maşını: sabit xərc +1 500 ₼, hər fincana −0,40 ₼
export const PROFIT_GOAL = 2100, TARGET = 3000, QMAX = 7000;
const WEEK = [0.92, 0.92, 0.96, 1, 1.06, 1.2, 0.94];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const snap = (v, [a, b, s]) => (Number.isFinite(v) ? Math.round(clamp(v, a, b) / s) * s : a);

export function seeded(seed) {
    let s = (Math.floor(seed) >>> 0) || 1;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Parametrləri hədlərə salır. mix — iki məhsul rejimi, machine — qəhvə maşını variantı. */
export function clean(o = {}) {
    const r2 = v => Math.round(v * 100) / 100;
    return {p: r2(snap(o?.p ?? STD.p, LIM.p)), v: r2(snap(o?.v ?? STD.v, LIM.v)), F: snap(o?.F ?? STD.F, LIM.F), mix: o?.mix === true, share: r2(snap(o?.share ?? 0.8, LIM.share)), machine: o?.machine === true};
}
export const isStandard = o => Math.abs(o.v - STD.v) < 1e-9 && o.F === STD.F && !o.mix && !o.machine;

/** Orta gündəlik tələb (fincan). */
export const demand = p => Math.max(0, 260 - 40 * p);

/** CVP göstəriciləri. Qarışıqda qiymət və xərc satış payı ilə ölçülmüş ortadır. */
export function cvp(o) {
    const v1 = o.v - (o.machine ? MACHINE.v : 0), F = o.F + (o.machine ? MACHINE.F : 0), s = o.mix ? o.share : 1;
    const price = s * o.p + (1 - s) * PASTRY.p, vc = s * v1 + (1 - s) * PASTRY.v, cm = price - vc;
    const bepUnits = cm > 0 ? F / cm : Infinity;
    return {price, vc, cm, ratio: cm / price, F, bepUnits, bepRevenue: bepUnits * price, bepCoffee: bepUnits * s, share: s};
}
export const profitAt = (o, q) => { const c = cvp(o); return c.cm * q - c.F; };
export const targetUnits = (o, T) => { const c = cvp(o); return c.cm > 0 ? (c.F + T) / c.cm : Infinity; };
export const targetRevenue = (o, T) => targetUnits(o, T) * cvp(o).price;
/** Təhlükəsizlik marjası: satış neçə faiz düşsə, zərər başlayır. */
export const safety = (o, q) => (q > 0 ? (q - cvp(o).bepUnits) / q : 0);
/** Əməliyyat lingi: satış 1 % artanda mənfəət neçə faiz artır. */
export const leverage = (o, q) => { const c = cvp(o), pr = c.cm * q - c.F; return pr > 0 ? (c.cm * q) / pr : Infinity; };
/** Maşınlı və maşınsız variantın mənfəətinin bərabərləşdiyi aylıq həcm. */
export const indifference = () => MACHINE.F / MACHINE.v;
/** Gözlənilən aylıq satış və mənfəət (təsadüfsüz). */
export const expected = o => { const q = demand(o.p) * DAYS; return {q, profit: profitAt(o, q)}; };
/** Standart xərclərlə gözlənilən mənfəəti ən böyük edən qiymət. */
export function bestPrice(o = STD) {
    let best = LIM.p[0], top = -Infinity;
    for (let p = LIM.p[0]; p <= LIM.p[1] + 1e-9; p += LIM.p[2]) { const e = expected({...clean(o), p}).profit; if (e > top) { top = e; best = Math.round(p * 100) / 100; } }
    return best;
}

/** Bir ayın toxumlu simulyasiyası: günlük satış, yığılan mənfəət, zərərsizliyə çatılan gün. */
export function simulate(o, seed) {
    const rng = seeded(seed * 2654435 + 17), c = cvp(o), mean = demand(o.p), days = [], cum = [];
    let q = 0, bepDay = 0;
    for (let d = 0; d < DAYS; d++) {
        const noise = 1 + 0.07 * (rng() + rng() + rng() - 1.5) / 0.5;      // ≈ normal, σ ≈ 7 %
        const n = Math.max(0, Math.round(mean * WEEK[d % 7] * noise)); days.push(n); q += n;
        const pr = c.cm * q - c.F; cum.push(pr); if (!bepDay && pr >= 0) bepDay = d + 1;
    }
    const coffee = Math.round(q * c.share);
    return {days, cum, q, coffee, pastry: q - coffee, revenue: c.price * q, varCost: c.vc * q, profit: c.cm * q - c.F, bepDay, bep: c.bepUnits, safety: safety(o, q), p: o.p, v: o.v, F: o.F, std: isStandard(o)};
}

/** Cavabların yoxlanması: nisbi xəta (1 %) və ya faiz bəndi. */
export const closeRel = (answer, truth, tol = 0.01) => Number.isFinite(answer) && Number.isFinite(truth) && Math.abs(answer - truth) <= Math.max(1, Math.abs(truth) * tol);
export const closeAbs = (answer, truth, tol = 1) => Number.isFinite(answer) && Number.isFinite(truth) && Math.abs(answer - truth) <= tol;
export function parseNum(text) {
    const s = String(text ?? "").replace(/[\s₼%]/g, "").replace("−", "-").replace(",", ".");
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
export const monthWon = r => !!r && r.std && r.profit >= PROFIT_GOAL;
export const machineFound = (o, q) => o.machine && !o.mix && Math.abs(q - indifference()) <= 50;
