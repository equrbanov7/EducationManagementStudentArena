// «Layihə qrafiki» modeli (saf JS): yeni filialın açılışı — 9 iş, asılılıqlar, kritik yol üsulu (CPM).
//   irəli keçid:  ES = max(sələflərin EF),  EF = ES + müddət
//   geri keçid:   LF = min(xələflərin LS),  LS = LF − müddət
//   tam ehtiyat = LS − ES; ehtiyatı 0 olan işlər kritik yoldur.
// Qısaltma (crashing): hər iş əlavə pulla müəyyən həddə qədər qısalır. Günlər iş günüdür, rəqəmlər şərtidir.

/** dur — normal müddət (gün), min — ən qısa müddət, crash — bir gün qısaltmağın qiyməti (₼), crew — işçi sayı. */
export const TASKS = [
    {id: "A", short: "İcarə", name: "İcarə müqaviləsi", dur: 3, min: 2, crash: 400, crew: 1, pred: []},
    {id: "B", short: "Layihə", name: "Layihə və smeta", dur: 4, min: 3, crash: 300, crew: 2, pred: ["A"]},
    {id: "C", short: "Təmir", name: "Təmir işləri", dur: 8, min: 5, crash: 250, crew: 4, pred: ["B"]},
    {id: "D", short: "Avadanlıq", name: "Avadanlığın gətirilməsi", dur: 9, min: 7, crash: 150, crew: 1, pred: ["A"]},
    {id: "E", short: "İşçilər", name: "İşçilərin seçilməsi", dur: 5, min: 3, crash: 100, crew: 2, pred: ["A"]},
    {id: "F", short: "Quraşdırma", name: "Avadanlığın qurulması", dur: 3, min: 2, crash: 500, crew: 3, pred: ["C", "D"]},
    {id: "G", short: "Təlim", name: "İşçilərin təlimi", dur: 4, min: 3, crash: 350, crew: 2, pred: ["E", "F"]},
    {id: "H", short: "Reklam", name: "Reklam kampaniyası", dur: 6, min: 4, crash: 100, crew: 2, pred: ["B"]},
    {id: "I", short: "Açılış", name: "Açılış", dur: 1, min: 1, crash: 0, crew: 3, pred: ["G", "H"]},
];
export const IDS = TASKS.map(t => t.id), BY_ID = Object.fromEntries(TASKS.map(t => [t.id, t]));
export const HORIZON = 44, CREW_LIMIT = 6, LIMIT_GOAL = 24, CRASH_GOAL = 19, CRASH_BUDGET = 1100, DELAY = {id: "D", days: 4}, SLACK_TASK = "H";
export const normalDurs = () => Object.fromEntries(TASKS.map(t => [t.id, t.dur]));
const succ = id => TASKS.filter(t => t.pred.includes(id)).map(t => t.id);
const clampInt = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : d);

export function cleanDurs(o) { return Object.fromEntries(TASKS.map(t => [t.id, clampInt(o?.[t.id], t.min, t.dur, t.dur)])); }
export function cleanStarts(o, durs) { const s = serial(durs); return Object.fromEntries(TASKS.map(t => [t.id, clampInt(o?.[t.id], 0, HORIZON - durs[t.id], s[t.id])])); }

/** Kritik yol üsulu. TASKS topoloji sıradadır (sələf həmişə əvvəl gəlir). */
export function cpm(durs = normalDurs()) {
    const es = {}, ef = {}, ls = {}, lf = {}, slack = {};
    for (const t of TASKS) { es[t.id] = Math.max(0, ...t.pred.map(p => ef[p])); ef[t.id] = es[t.id] + durs[t.id]; }
    const length = Math.max(...IDS.map(id => ef[id]));
    for (const t of TASKS.slice().reverse()) { const next = succ(t.id); lf[t.id] = next.length ? Math.min(...next.map(n => ls[n])) : length; ls[t.id] = lf[t.id] - durs[t.id]; slack[t.id] = ls[t.id] - es[t.id]; }
    return {es, ef, ls, lf, slack, length, critical: IDS.filter(id => slack[id] === 0)};
}

/** İlkin qrafik: işlər bir-birinin ardınca (heç bir paralellik yoxdur). */
export function serial(durs = normalDurs()) { const out = {}; let t = 0; for (const k of TASKS) { out[k.id] = t; t += durs[k.id]; } return out; }
export const finish = (starts, durs) => Math.max(...IDS.map(id => starts[id] + durs[id]));
/** Asılılıq pozuntuları: iş sələfi bitməmiş başlayır. */
export function violations(starts, durs) {
    const out = [];
    for (const t of TASKS) for (const p of t.pred) if (starts[t.id] < starts[p] + durs[p]) out.push({task: t.id, pred: p});
    return out;
}
export const valid = (starts, durs) => violations(starts, durs).length === 0;
/** Gün-gün lazım olan işçi sayı. */
export function profile(starts, durs) {
    const n = Math.max(1, finish(starts, durs)), out = Array(n).fill(0);
    for (const t of TASKS) for (let d = starts[t.id]; d < starts[t.id] + durs[t.id]; d++) out[d] += t.crew;
    return out;
}
export const peak = (starts, durs) => Math.max(...profile(starts, durs));
export const crashCost = durs => TASKS.reduce((s, t) => s + (t.dur - durs[t.id]) * t.crash, 0);

/** Verilmiş müddətə çatmağın ən ucuz qısaltması (tam seçmə: 1 728 variant). */
export function cheapestCrash(target) {
    let best = null;
    const walk = (i, durs) => {
        if (i === TASKS.length) { const c = crashCost(durs); if (cpm(durs).length <= target && (!best || c < best.cost)) best = {cost: c, durs: {...durs}}; return; }
        const t = TASKS[i]; for (let d = t.dur; d >= t.min; d--) { durs[t.id] = d; walk(i + 1, durs); }
        durs[t.id] = t.dur;
    };
    walk(0, normalDurs());
    return best;
}

/** İşçi həddi ilə ən qısa qrafik (budaq-sərhəd axtarışı; kiçik layihə üçün dəqiqdir). */
export function bestLeveled(limit = CREW_LIMIT, durs = normalDurs(), cap = HORIZON) {
    let best = null;
    const load = Array(cap + 1).fill(0), starts = {};
    const walk = (i, end) => {
        if (best && end >= best.length) return;                    // daha yaxşı ola bilməz
        if (i === TASKS.length) { if (!best || end < best.length) best = {length: end, starts: {...starts}}; return; }
        const t = TASKS[i], lo = Math.max(0, ...t.pred.map(p => starts[p] + durs[p])), hi = (best ? best.length - 1 : cap) - durs[t.id];
        for (let s = lo; s <= hi; s++) {
            let ok = true; for (let d = s; d < s + durs[t.id]; d++) if (load[d] + t.crew > limit) { ok = false; break; }
            if (!ok) continue;
            for (let d = s; d < s + durs[t.id]; d++) load[d] += t.crew; starts[t.id] = s;
            walk(i + 1, Math.max(end, s + durs[t.id]));
            for (let d = s; d < s + durs[t.id]; d++) load[d] -= t.crew;
        }
    };
    walk(0, 0);
    return best;
}

/** Bir iş gecikəndə layihənin yeni müddəti. */
export function delayed(durs, id, days) { const d = {...durs, [id]: durs[id] + days}; return cpm(d).length; }

// ── tapşırıqların yoxlanması ────────────────────────────────────────────
const isNormal = durs => TASKS.every(t => durs[t.id] === t.dur);
export const earliestDone = (starts, durs) => isNormal(durs) && valid(starts, durs) && finish(starts, durs) === cpm(durs).length;
export const criticalDone = (marks, durs) => { const c = cpm(durs).critical; return marks.length === c.length && c.every(id => marks.includes(id)); };
export const latestDone = (starts, durs, id = SLACK_TASK) => { const c = cpm(durs); return valid(starts, durs) && finish(starts, durs) === c.length && c.slack[id] > 0 && starts[id] === c.ls[id]; };
export const levelDone = (starts, durs) => isNormal(durs) && valid(starts, durs) && peak(starts, durs) <= CREW_LIMIT && finish(starts, durs) <= LIMIT_GOAL;
export const crashDone = (starts, durs) => valid(starts, durs) && finish(starts, durs) <= CRASH_GOAL && crashCost(durs) <= CRASH_BUDGET;
