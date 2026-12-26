// «Sosial işçinin həftəsi» modeli (saf JS): 7 uydurma iş (ailə / şəxs), 5 ehtiyac sahəsi (0–3 dərəcə), risk səviyyəsi,
// həftəlik vaxt (saat) və xidmət yerləri. Dövr: qiymətləndirmə → plan (yönləndirmə) → müdaxilə → monitorinq → işin bağlanması.
// Bu, sadələşdirilmiş tədris modelidir; adlar, vəziyyətlər və rəqəmlər uydurmadır. Təsadüf toxumludur (həftə və iş üzrə).

export const BASE_SEED = 2026;                     // ilk ay şablondakı kimidir; «Yeni ay»da bir-iki gizli ehtiyac dəyişir
export const WEEKS = 4, HOURS = 28, SLOTS = 2, GOAL = 85, CLOSE_GOAL = 2, MATCH_GOAL = 8;
export const COST = {assess: 3, visit: 2, crisis: 5, refer: 1, close: 1};
export const DOMAINS = [
    {id: "housing", name: "Mənzil", service: "Mənzil yardımı", color: "#c98a3c"},
    {id: "health", name: "Sağlamlıq", service: "Tibb məntəqəsi", color: "#d1495b"},
    {id: "school", name: "Təhsil", service: "Təhsil dəstəyi", color: "#3a86c8"},
    {id: "income", name: "Gəlir", service: "Məşğulluq mərkəzi", color: "#2a9d8f"},
    {id: "social", name: "Sosial əlaqə", service: "İcma mərkəzi", color: "#8e6bbf"},
];
export const RISKS = ["aşağı", "orta", "yüksək"];
export const ACTIONS = {assess: "Ehtiyac qiymətləndirməsi", visit: "Monitorinq (baş çəkmə)", crisis: "Böhran müdaxiləsi", refer: "Xidmətə yönləndirmə", close: "İşin bağlanması"};
// [ad, qısa təsvir, müraciət səbəbi olan sahə, ehtiyaclar: mənzil, sağlamlıq, təhsil, gəlir, sosial əlaqə]
const TEMPLATES = [
    ["Səbinə və uşaqları", "tək valideynli ailə, iki məktəbli", 3, [1, 1, 1, 2, 0]],
    ["Rauf baba", "tək yaşayan yaşlı, 74 yaş", 4, [0, 2, 0, 1, 3]],
    ["Dağlı ailəsi", "çoxuşaqlı ailə, kirayədən çıxarılma xəbərdarlığı", 0, [3, 1, 1, 2, 1]],
    ["Tofiq", "19 yaş, dövlət qayğısından yeni çıxıb", 3, [1, 0, 1, 1, 0]],
    ["Xədicə xanım və oğlu", "əlilliyi olan övladına qayğı göstərən ana", 1, [0, 2, 0, 1, 2]],
    ["Sahil ailəsi", "rayondan yeni köçüb, tanışları yoxdur", 4, [0, 0, 1, 0, 1]],
    ["Elşən", "işini itirmiş ata", 3, [0, 1, 0, 2, 1]],
];
export const NCASE = TEMPLATES.length;

export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const sum = a => a.reduce((x, y) => x + Math.max(0, y), 0);
/** Risk: 2 — yüksək (kəskin ehtiyac və ya cəmi ≥ 6), 1 — orta (2-ci dərəcə və ya cəmi ≥ 3), 0 — aşağı. */
export function risk(sev) { const m = Math.max(...sev), s = sum(sev); return m >= 3 || s >= 6 ? 2 : m >= 2 || s >= 3 ? 1 : 0; }
export const welfare = sev => Math.max(0, 100 - 12.5 * sum(sev));
export const meanWelfare = state => state.cases.reduce((a, c) => a + welfare(c.true), 0) / state.cases.length;
/** İşçinin gördüyü risk: qiymətləndirmə aparılmayıbsa, müraciət vərəqindəki riskdən aşağı sayılmır. */
export const shownRisk = c => (c.assessed ? risk(c.known) : Math.max(risk(c.known), c.intake));

export function createMonth(seed) {
    const rng = seeded(seed * 2654435761), cases = TEMPLATES.map(([name, about, reason, sev], id) => ({id, name, about, reason, true: sev.slice(), known: sev.map((v, d) => (d === reason ? v : -1)), assessed: false, stale: false, closed: false, intake: risk(sev)}));
    // toxuma görə kiçik fərq: bir işdə gizli ehtiyac ağırlaşır, başqa birində yüngülləşir
    const a = cases[Math.floor(rng() * NCASE)], da = Math.floor(rng() * 5), b = cases[Math.floor(rng() * NCASE)], db = Math.floor(rng() * 5);
    if (seed !== BASE_SEED) { if (da !== a.reason && a.true[da] < 2) a.true[da]++; if (b !== a && db !== b.reason && b.true[db] === 1) b.true[db]--; for (const c of [a, b]) c.intake = risk(c.true); }
    return {seed, week: 1, cases, history: [{week: 0, welfare: cases.reduce((x, c) => x + welfare(c.true), 0) / NCASE, hours: 0}], totals: {mismatch: 0, matched: 0, neglect: 0, acuteMissed: 0, closed: 0, firstAssess: false, bestMatch: 0}, log: []};
}

const key = a => `${a.t}:${a.c}:${a.t === "refer" ? a.d : ""}`;
export const hoursOf = plan => plan.reduce((h, a) => h + (COST[a.t] || 0), 0);
export const slotsOf = plan => DOMAINS.map((_, d) => plan.filter(a => a.t === "refer" && a.d === d).length);
/** Planda bu addım mümkündürmü? Səbəbi mətnlə qaytarır (mümkündürsə, boş sətir). */
export function why(state, plan, a) {
    const c = state.cases[a.c];
    if (state.week > WEEKS) return "Ay bitib. «Yeni ay» basın.";
    if (!c || !COST[a.t] || (a.t === "refer" && !DOMAINS[a.d])) return "Belə addım yoxdur.";
    if (c.closed) return "Bu iş bağlanıb.";
    if (plan.some(b => key(b) === key(a))) return "Bu addım artıq həftənin planındadır.";
    if (hoursOf(plan) + COST[a.t] > HOURS) return `Vaxt çatmır: həftədə ${HOURS} saat var.`;
    if (a.t === "assess" && c.assessed) return "Bu işin ehtiyacları artıq qiymətləndirilib; dəyişikliyi baş çəkməklə izləyin.";
    if (a.t === "crisis" && !c.known.some(v => v >= 3)) return "Böhran müdaxiləsi yalnız məlum kəskin (3-cü dərəcə) ehtiyac üçündür.";
    if (a.t === "refer" && slotsOf(plan)[a.d] >= SLOTS) return `«${DOMAINS[a.d].service}» bu həftə yalnız ${SLOTS} nəfər qəbul edir.`;
    if (a.t === "close" && !(c.assessed && !c.stale && c.known.every(v => v === 0))) return "İşi bağlamaq üçün ehtiyaclar qiymətləndirilməli, son məlumat təzə olmalı və bütün ehtiyaclar həll olunmalıdır.";
    if (a.t === "close" && plan.some(b => b.c === a.c)) return "Bağlanan iş üçün bu həftə başqa addım planlaşdırılmır.";
    if (plan.some(b => b.c === a.c && b.t === "close")) return "Bu iş həftənin planında bağlanır.";
    return "";
}
export const cleanPlan = (state, list) => { const plan = []; for (const a of Array.isArray(list) ? list.slice(0, 60) : []) { const b = {t: String(a?.t), c: Number(a?.c), d: Number(a?.d)}; if (Number.isInteger(b.c) && !why(state, plan, b)) plan.push(b.t === "refer" ? b : {t: b.t, c: b.c}); } return plan; };

/** Həftəni bağlayır: state dəyişir, hesabat qaytarılır. */
export function step(state, plan) {
    if (state.week > WEEKS) return null;
    const week = state.week, contact = new Set(plan.filter(a => a.t !== "refer" && a.t !== "close").map(a => a.c)), rep = {week, hours: hoursOf(plan), matched: 0, mismatch: 0, neglect: [], acuteMissed: [], events: [], closed: [], eased: []};
    const before = state.cases.map(c => ({shown: c.closed ? -1 : shownRisk(c), real: risk(c.true), acute: c.known.map((v, d) => (v >= 3 ? d : -1)).filter(d => d >= 0)}));
    const high = state.cases.filter(c => c.intake === 2).map(c => c.id);
    if (week === 1 && high.length && high.every(id => plan.some(a => a.t === "assess" && a.c === id))) state.totals.firstAssess = true;
    for (const a of plan) {
        const c = state.cases[a.c];
        if (a.t === "crisis") c.true.forEach((v, d) => { if (v >= 3) { c.true[d] = 2; rep.eased.push([c.id, d]); } });
        if (a.t === "refer") { if (c.true[a.d] > 0) { c.true[a.d]--; rep.matched++; if (c.known[a.d] >= 0 || contact.has(c.id)) c.known[a.d] = c.true[a.d]; } else { rep.mismatch++; rep.events.push({c: c.id, d: a.d, kind: "mismatch"}); } }
        if (a.t === "close") { c.closed = true; rep.closed.push(c.id); }
    }
    state.cases.forEach((c, i) => {
        if (c.closed) return;
        if (before[i].shown === 2 && !contact.has(i)) rep.neglect.push(i);
        for (const d of before[i].acute) if (!plan.some(a => a.c === i && a.t === "crisis")) rep.acuteMissed.push([i, d]);
        // vəziyyətin dəyişməsi: təmas olmayanda və risk yüksək olanda ehtimal böyükdür
        const rng = seeded(state.seed * 7919 + week * 104729 + i * 1299709), u = rng(), v = rng(), p = (contact.has(i) ? [0.05, 0.12, 0.25] : [0.15, 0.4, 0.75])[before[i].real];
        if (u < p) { const w = c.true.map(s => (s >= 3 ? 0 : s > 0 ? 3 : 1)), tot = sum(w); let x = v * tot, d = 0; while (d < 4 && (x -= w[d]) >= 0) d++; if (tot > 0) { c.true[d]++; rep.events.push({c: i, d, kind: "worse", seen: contact.has(i)}); } }
        if (contact.has(i)) { c.known = c.known.map((k, d) => (k >= 0 || plan.some(a => a.t === "assess" && a.c === i) ? c.true[d] : -1)); c.stale = false; if (plan.some(a => a.t === "assess" && a.c === i)) c.assessed = true; } else c.stale = true;
    });
    const t = state.totals; t.mismatch += rep.mismatch; t.matched += rep.matched; t.neglect += rep.neglect.length; t.acuteMissed += rep.acuteMissed.length; t.closed += rep.closed.length; if (!rep.mismatch) t.bestMatch = Math.max(t.bestMatch, rep.matched);
    state.week++; rep.welfare = meanWelfare(state); state.history.push({week, welfare: rep.welfare, hours: rep.hours}); state.log.push(rep);
    return rep;
}
/** Eyni toxum + eyni planlar = eyni ay (yaddaşdan bərpa üçün). */
export function replay(seed, plans) { const state = createMonth(seed); for (const p of (Array.isArray(plans) ? plans : []).slice(0, WEEKS)) step(state, cleanPlan(state, p)); return state; }
export const done = state => state.week > WEEKS;

// ── tapşırıqlar ──
export const taskAssess = s => s.totals.firstAssess;
export const taskMatch = s => s.totals.bestMatch >= MATCH_GOAL;
export const taskWatch = s => done(s) && s.totals.neglect === 0;
export const taskAcute = s => done(s) && s.totals.acuteMissed === 0;
export const taskClose = s => s.totals.closed >= CLOSE_GOAL;
export const taskWelfare = s => done(s) && meanWelfare(s) >= GOAL;
