// «Cümlə üzvləri» modeli (saf JS): toxumlu dəstə, üzvlərin və bağlantıların (asılılıq ağacı) yoxlanması, sadə / mürəkkəb cümlə, sayğaclar.
import {CLASSIFY, ROLES, SENTENCES} from "./lit_syntax_data.js";

export {CLASSIFY, ROLES, SENTENCES};
export const GOALS = {core: 3, roles: 5, tree: 4, clean: 3, classFirst: 8};
export const ROLE_IDS = ROLES.map(r => r.id);
export const role = id => ROLES.find(r => r.id === id) || null;
export const sentence = id => SENTENCES.find(s => s.id === id) || null;
export const classItem = id => CLASSIFY.find(c => c.id === id) || null;
export const text = s => s.w.map(x => x[0]).join(" ") + ".";

/** Toxumlu təsadüfi ədəd generatoru (mulberry32). */
export function seeded(seed) {
    let a = (Math.round(Number(seed) || 0) >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle(list, rng) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const deck = seed => shuffle(SENTENCES.map(s => s.id), seeded(seed * 7919 + 11));
export const classDeck = seed => shuffle(CLASSIFY.map(c => c.id), seeded(seed * 104729 + 3));

/** Bağlantının açarı: istiqamətdən asılı deyil («2-4»). */
export const key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
/** Düzgün ağac: hər söz (xəbərdən başqa) bağlandığı sözlə. */
export const links = s => s.w.map((x, i) => (x[2] >= 0 ? key(i, x[2]) : null)).filter(Boolean).sort();
export const hasAll = s => ROLE_IDS.every(r => s.w.some(x => x[1] === r));
/** Saxlanmış işin təmizlənməsi: üzvlər (söz sayı qədər, tanınmayan → null) və oxlar ([hardan, hara] cütləri, təkrarsız). */
export function cleanWork(saved, n) {
    const roles = Array.from({length: n}, (_, i) => (ROLE_IDS.includes(saved?.roles?.[i]) ? saved.roles[i] : null)), seen = new Set(), ln = [];
    for (const p of Array.isArray(saved?.links) ? saved.links : []) {
        if (!Array.isArray(p)) continue; const a = Number(p[0]), b = Number(p[1]);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || a < 0 || b < 0 || a >= n || b >= n || seen.has(key(a, b))) continue;
        seen.add(key(a, b)); ln.push([a, b]);
    }
    return {roles, links: ln};
}
/**
 * Təhlilin yoxlanması. core — qrammatik əsas (mübtəda və xəbər düzdür, başqa söz belə işarələnməyib);
 * roles — bütün üzvlər düzdür; tree — oxlar düzgün ağacla üst-üstə düşür (istiqamət nəzərə alınmır).
 */
export function check(s, work) {
    const w = cleanWork(work, s.w.length), want = s.w.map(x => x[1]), wrong = [];
    want.forEach((r, i) => { if (w.roles[i] !== r) wrong.push(i); });
    const main = r => r === "M" || r === "X", core = want.every((r, i) => (main(r) ? w.roles[i] === r : !main(w.roles[i])));
    const mine = w.links.map(p => key(p[0], p[1])), need = links(s), extra = mine.filter(k => !need.includes(k)), missing = need.filter(k => !mine.includes(k));
    return {core, roles: !wrong.length, tree: !extra.length && !missing.length, wrong, marked: wrong.filter(i => w.roles[i]), extra, missing, right: want.length - wrong.length, linked: need.length - missing.length, need: need.length};
}
/** Düzgün cavab (izah cədvəli üçün): [{t, role, q, head}] */
export const solution = s => s.w.map(x => ({t: x[0], role: x[1], q: x[3], head: x[2] >= 0 ? s.w[x[2]][0] : "—"}));

/** Jurnal: {id: {core, roles, tree, clean}}. Yoxlamanın nəticəsi əlavə olunur; clean — ilk yoxlamada hər şey düz idi. */
export function record(log, s, r) {
    const first = !log[s.id], e = log[s.id] || {core: false, roles: false, tree: false, clean: false};
    e.core = e.core || r.core; e.roles = e.roles || r.roles; e.tree = e.tree || r.tree; if (first) e.clean = r.roles && r.tree;
    log[s.id] = e; return e;
}
export function cleanLog(log) {
    const out = {}; if (!log || typeof log !== "object") return out;
    for (const s of SENTENCES) { const e = log[s.id]; if (e && typeof e === "object") out[s.id] = {core: e.core === true, roles: e.roles === true, tree: e.tree === true, clean: e.clean === true && e.roles === true && e.tree === true}; }
    return out;
}
export function cleanClass(log) {
    const out = {}; if (!log || typeof log !== "object") return out;
    for (const c of CLASSIFY) if (log[c.id] && typeof log[c.id] === "object") out[c.id] = {first: log[c.id].first === true};
    return out;
}
export function tally(log, clog = {}) {
    const t = {core: 0, roles: 0, tree: 0, clean: 0, five: 0, klass: 0, first: 0};
    for (const s of SENTENCES) { const e = log[s.id]; if (!e) continue; if (e.core) t.core++; if (e.roles) t.roles++; if (e.tree) t.tree++; if (e.clean) t.clean++; if (e.roles && e.tree && hasAll(s)) t.five++; }
    for (const c of CLASSIFY) if (clog[c.id]) { t.klass++; if (clog[c.id].first) t.first++; }
    return t;
}
export function goals(log, clog) {
    const t = tally(log, clog);
    return {core: t.core >= GOALS.core, roles: t.roles >= GOALS.roles, tree: t.tree >= GOALS.tree, clean: t.clean >= GOALS.clean, five: t.five >= 1, klass: t.klass === CLASSIFY.length && t.first >= GOALS.classFirst};
}
