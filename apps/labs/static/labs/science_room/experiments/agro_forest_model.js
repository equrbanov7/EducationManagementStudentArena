// Meşə idarəsi · model: 60 hektarlıq meşə (hər sahə 1 ha) il-il böyüyür. Tam sıxlıqlı meşəliyin ehtiyatı
// Çepmen–Riçards əyrisi ilə gedir, artım sıxlıqdan asılıdır; seyrəltmə, baş kəsim, zərərverici və yanğın.
// DOM yoxdur; təsadüf (toxum, il, sahə) üçlüyündən hesablanır, ona görə eyni plan həmişə eyni nəticəni verir.
export const COLS = 10, ROWS = 6, N = COLS * ROWS, YEARS = 100;
export const VMAX = 620, K = 0.035;                       // m³/ha, 1/il
export const DENSE = 0.9, DENSE_AGE = 30, OLD = 90, THIN_FROM = 20;
export const CLASSES = [{to: 19, label: "0–19"}, {to: 39, label: "20–39"}, {to: 59, label: "40–59"}, {to: 999, label: "60 +"}];
export const GOAL = {thinYears: 25, thinDense: 2, thinVol: 1500, decades: 3, lo: 0.8, hi: 1.05, calmYears: 50, calmShare: 0.05, balLo: 17, balHi: 23, balOld: 4, total: 46000, keep: 8000, maiTol: 6};
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Tam sıxlıqlı meşəliyin ehtiyatı, m³/ha (yaş a, il). */
export const vfull = a => VMAX * Math.pow(1 - Math.exp(-K * a), 3);
/** Tam sıxlıqda bir ilin cari artımı (a → a + 1). */
export const caiFull = a => vfull(a + 1) - vfull(a);
/** Orta artım: V / yaş. */
export const mai = (V, a) => (a > 0 ? V / a : 0);
/** Orta artımın ən böyük olduğu yaş (kəmiyyət yetişkənliyi). */
export function culmination() { let best = 1; for (let a = 2; a <= 200; a++) if (mai(vfull(a), a) > mai(vfull(best), best)) best = a; return best; }
/** Nisbi sıxlıq: sahənin ehtiyatı / tam sıxlıqlı ehtiyat. */
export const density = c => (c.age > 0 ? clamp(c.V / vfull(c.age), 0, 1) : 1);
/** Sıxlığın artıma təsiri: 0,65–0,9 arasında artım ən yaxşıdır, seyrək meşə yeri boş saxlayır. */
export const phi = r => (r < 0.65 ? 1.1 * Math.pow(Math.max(0, r) / 0.65, 0.8) : 1.1 - 0.1 * ((r - 0.65) / 0.35) ** 2);
export const classOf = age => CLASSES.findIndex(c => age <= c.to);
export function seeded(n) { let a = n >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** (toxum, il, sahə, növ) → [0, 1): keçmiş qərarlardan asılı olmayan təsadüf. */
export const chance = (seed, year, cell, salt) => seeded(((seed * 7919 + year * 104729 + cell * 1299709 + salt * 15485863) >>> 0) ^ 0x9E3779B9)();
export const cleanPlan = p => ({rot: Math.round(clamp(Number(p?.rot) || 80, 30, 120)), cap: Math.round(clamp(Number(p?.cap) || 0, 0, 6)), thin: !!p?.thin, trig: clamp(Number(p?.trig) || 0.9, 0.7, 1), target: clamp(Number(p?.target) || 0.7, 0.5, 0.9)});

export function createForest(seed = 1) {
    const rnd = seeded(seed), cells = [];
    for (let i = 0; i < N; i++) {
        const r = rnd(), age = r < 0.1 ? Math.floor(rnd() * 20) : r < 0.3 ? 20 + Math.floor(rnd() * 25) : 45 + Math.floor(rnd() * 31);
        cells.push({age, V: vfull(age) * (0.85 + 0.15 * rnd()), mark: "", when: -9, grew: 0});
    }
    const S = {seed, year: 0, cells, hist: [], pending: 0, start: 0};
    S.start = stock(S);
    return S;
}
export const stock = S => S.cells.reduce((s, c) => s + c.V, 0);
export const classes = S => { const n = CLASSES.map(() => 0); for (const c of S.cells) n[classOf(c.age)]++; return n; };
const isDense = c => c.age >= DENSE_AGE && density(c) > DENSE;
const isFuel = c => isDense(c) || c.age > OLD;
export const denseCount = S => S.cells.filter(isDense).length;
const neighbours = i => { const x = i % COLS, y = Math.floor(i / COLS), out = []; if (x > 0) out.push(i - 1); if (x < COLS - 1) out.push(i + 1); if (y > 0) out.push(i - COLS); if (y < ROWS - 1) out.push(i + COLS); return out; };
/** Sahənin zərərverici riski (ildə ehtimal). */
export const pestRisk = c => 0.001 + (isDense(c) ? 0.025 : 0) + (c.age > OLD ? 0.03 : 0);

/** Sahəni əl ilə kəsmək: həcm növbəti ilin kəsiminə yazılır. */
export function fell(S, i) {
    const c = S.cells[i]; if (!c || S.year >= YEARS || c.V <= 0) return 0;
    const v = c.V; S.pending += v; Object.assign(c, {age: 0, V: 0, mark: "cut", when: S.year, grew: 0}); return v;
}
/** Bir il: böyümə → zərərverici və yanğın → seyrəltmə → baş kəsim. Qayıdır: ilin qeydi. */
export function step(S, rawPlan) {
    if (S.year >= YEARS) return null;
    const plan = cleanPlan(rawPlan), year = ++S.year, ev = [];
    let inc = 0, loss = 0, thin = 0, cut = S.pending; S.pending = 0;
    for (const c of S.cells) {
        const r = density(c), before = c.V; c.V = Math.min(vfull(c.age + 1), c.V + caiFull(c.age) * phi(r)); c.age += 1; c.grew = c.V - before; inc += c.grew;
    }
    S.cells.forEach((c, i) => { if (chance(S.seed, year, i, 1) < pestRisk(c)) { const v = 0.4 * c.V; c.V -= v; loss += v; c.mark = "pest"; c.when = year; ev.push({kind: "pest", cell: i, v}); } });
    const drought = chance(S.seed, year, 998, 2) < 0.14;
    if (drought) {
        const start = Math.floor(chance(S.seed, year, 997, 3) * N);
        if (isFuel(S.cells[start])) {
            const seen = new Set([start]), queue = [start];
            while (queue.length && seen.size < 6) for (const j of neighbours(queue.shift())) if (!seen.has(j) && seen.size < 6 && isFuel(S.cells[j])) { seen.add(j); queue.push(j); }
            for (const j of seen) { const c = S.cells[j]; loss += c.V; ev.push({kind: "fire", cell: j, v: c.V}); Object.assign(c, {age: 0, V: 0, mark: "fire", when: year, grew: 0}); }
        }
    }
    if (plan.thin) for (const c of S.cells) {
        if (c.age < THIN_FROM || c.age >= plan.rot || density(c) < plan.trig) continue;
        const keep = Math.min(plan.target, plan.trig) * vfull(c.age); if (keep >= c.V) continue;
        thin += c.V - keep; c.V = keep; c.mark = "thin"; c.when = year;
    }
    const ripe = S.cells.map((c, i) => i).filter(i => S.cells[i].age >= plan.rot).sort((a, b) => S.cells[b].age - S.cells[a].age || a - b).slice(0, plan.cap);
    for (const i of ripe) { const c = S.cells[i]; cut += c.V; Object.assign(c, {age: 0, V: 0, mark: "cut", when: year, grew: 0}); }
    const rec = {year, stock: stock(S), inc, loss, thin, cut, dense: denseCount(S), cls: classes(S), drought, ev};
    S.hist.push(rec);
    return rec;
}
const sum = (list, f) => list.reduce((s, r) => s + f(r), 0);
const windows = (hist, n) => Array.from({length: Math.max(0, hist.length - n + 1)}, (_, i) => hist.slice(i, i + n));
export const harvest = r => r.cut + r.thin;

// ── tapşırıqlar ───────────────────────────────────────────────
/** Jurnal: [{age, V}] — ən azı 4 sahə, yaşların fərqi 30 ildən çox; dövriyyə yaşı orta artımın maksimumuna yaxın. */
export function maiFound(rows, rot) {
    const ages = [...new Set(rows.map(r => r.age))];
    return ages.length >= 4 && Math.max(...ages) - Math.min(...ages) >= 30 && Math.abs(rot - culmination()) <= GOAL.maiTol;
}
export const thinDone = hist => windows(hist, GOAL.thinYears).some(w => w.every(r => r.dense <= GOAL.thinDense) && sum(w, r => r.thin) >= GOAL.thinVol);
/** Dalbadal üç onillik: kəsim xalis artımın 80–105 %-i. */
export function sustained(hist) {
    return windows(hist, 10 * GOAL.decades).some(w => [0, 1, 2].slice(0, GOAL.decades).every(d => {
        const part = w.slice(d * 10, d * 10 + 10), net = sum(part, r => r.inc - r.loss), h = sum(part, harvest);
        return net > 0 && h >= GOAL.lo * net && h <= GOAL.hi * net;
    }));
}
export const calm = hist => windows(hist, GOAL.calmYears).some(w => sum(w, r => r.loss) <= GOAL.calmShare * sum(w, r => r.inc));
export const balanced = cls => !!cls && cls.slice(0, 3).every(n => n >= GOAL.balLo && n <= GOAL.balHi) && cls[3] <= GOAL.balOld;
export const totalHarvest = S => sum(S.hist, harvest) + S.pending;
export const centuryDone = S => S.year >= YEARS && totalHarvest(S) >= GOAL.total && stock(S) >= GOAL.keep;
/** Son n ilin xülasəsi. */
export function recent(S, n = 10) { const w = S.hist.slice(-n); return {inc: sum(w, r => r.inc - r.loss) / Math.max(1, w.length), cut: sum(w, harvest) / Math.max(1, w.length), loss: sum(w, r => r.loss)}; }
