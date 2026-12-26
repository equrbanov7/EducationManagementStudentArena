// «Arqument xəritəsi» — təmiz məntiq (DOM, təsadüfi ədəd və saat çağırışı yoxdur): toxumlu qarışdırma, xəritənin yoxlanması, cavabın hesabı,
// statistikadan tapşırıqların çıxarılması. Vəziyyət sadə obyektdir və olduğu kimi saxlanılır.
export const ROLES = [
    {id: "thesis", name: "Tezis", hint: "əsas iddia"}, {id: "reason", name: "Dəlil", hint: "tezisi dəstəkləyir"},
    {id: "objection", name: "Etiraz", hint: "tezisə qarşı çıxır"}, {id: "reply", name: "Cavab", hint: "etiraza yönəlir"},
];
export const ROLE_IDS = ROLES.map(r => r.id);
export const ROLE_NAME = Object.fromEntries(ROLES.map(r => [r.id, r.name]));
export const KINDS = [
    {id: "person", name: "Şəxsə hücum", hint: "fikrin əvəzinə onu deyən adam tənqid olunur"},
    {id: "straw", name: "Saman müqəvva", hint: "qarşı tərəfin fikri dəyişdirilib zəiflədilir, sonra o təkzib olunur"},
    {id: "dilemma", name: "Yalançı dilemma", hint: "yalnız iki seçim göstərilir, halbuki başqaları da var"},
    {id: "slope", name: "Sürüşkən yamac", hint: "bir addımın sübutsuz olaraq fəlakət zəncirinə aparacağı deyilir"},
    {id: "circle", name: "Dairəvi sübut", hint: "sübut ediləcək fikir dəlilin içində artıq qəbul olunub"},
    {id: "crowd", name: "Kütləyə müraciət", hint: "«hamı belə edir» fikrin doğruluğuna dəlil sayılır"},
    {id: "hasty", name: "Tələsik ümumiləşdirmə", hint: "bir-iki haldan hamı haqqında nəticə çıxarılır"},
    {id: "after", name: "Post hoc", hint: "«sonra oldu, deməli, ona görə oldu»"},
];
export const KIND_IDS = KINDS.map(k => k.id);
export const KIND_NAME = Object.fromEntries(KINDS.map(k => [k.id, k.name]));

export function seeded(seed) {
    let s = (Math.floor(Number(seed) || 1) >>> 0) || 1;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle(list, rng) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** Halların sırası: hər dövrədə (round) yeni, amma toxuma görə həmişə eyni qarışdırma. */
export const deck = (seed, round, n) => shuffle(Array.from({length: n}, (_, i) => i), seeded(seed * 7919 + round * 104729 + 3));
/** Cümlələrin masadakı sırası (rol sırasını gizlətmək üçün). */
export const tray = st => shuffle(ROLE_IDS, seeded(st.seed * 31 + st.round * 977 + st.pos * 131 + 5));
const emptyStats = () => ({maps: 0, clean: 0, weak: 0, named: {}, streak: 0, best: 0, solved: 0});
const emptyTurn = () => ({place: {thesis: null, reason: null, objection: null, reply: null}, tries: 0, mapped: false, weak: null, kind: null, result: null});
export const fresh = (seed = 2026) => ({seed, round: 0, pos: 0, ...emptyTurn(), stats: emptyStats()});
export const caseIndex = (st, n) => deck(st.seed, st.round, n)[st.pos % n];

/** Kartı (card — cümlənin əsl rolu) xanaya (slot) qoyur və ya masaya qaytarır (slot = null). Xanadakı əvvəlki kart masaya qayıdır. */
export function put(st, card, slot) {
    if (st.mapped || !ROLE_IDS.includes(card) || (slot !== null && !ROLE_IDS.includes(slot))) return false;
    if (slot) for (const c of ROLE_IDS) if (st.place[c] === slot) st.place[c] = null;
    st.place[card] = slot; return true;
}
/** Xəritəni yoxlayır. Hamısı yerində deyilsə — {ok: false, missing}; səhv kartlar masaya qayıdır. */
export function checkMap(st) {
    if (st.mapped) return {ok: true, wrong: [], missing: 0};
    const missing = ROLE_IDS.filter(c => !st.place[c]).length; if (missing) return {ok: false, wrong: [], missing};
    st.tries++; const wrong = ROLE_IDS.filter(c => st.place[c] !== c);
    if (wrong.length) { for (const c of wrong) st.place[c] = null; return {ok: false, wrong, missing: 0}; }
    st.mapped = true; st.stats.maps++; if (st.tries === 1) st.stats.clean++;
    return {ok: true, wrong: [], missing: 0};
}
/** Zəif həlqə və səhvin növü. Tam düzgün hal: xəritə ilk cəhddə + həlqə + növ. */
export function answer(st, item) {
    if (!st.mapped || st.result || !ROLE_IDS.includes(st.weak) || !KIND_IDS.includes(st.kind)) return null;
    const weakOk = st.weak === item.weak, kindOk = st.kind === item.kind, clean = st.tries === 1, perfect = weakOk && kindOk && clean, s = st.stats;
    if (weakOk) s.weak++; if (kindOk) s.named[item.kind] = (s.named[item.kind] || 0) + 1;
    s.streak = perfect ? s.streak + 1 : 0; s.best = Math.max(s.best, s.streak); s.solved++;
    st.result = {weakOk, kindOk, clean, perfect};
    return st.result;
}
export function next(st, n) {
    if (!st.result) return false;
    st.pos++; if (st.pos >= n) { st.pos = 0; st.round++; }
    Object.assign(st, emptyTurn()); return true;
}
export const namedCount = stats => KIND_IDS.filter(k => stats.named[k] > 0).length;
export function earned(stats) {
    const out = [];
    if (stats.maps >= 1) out.push("first-map");
    if (stats.clean >= 3) out.push("clean-maps");
    if (stats.weak >= 5) out.push("weak-link");
    if (namedCount(stats) >= 5) out.push("name-five");
    if (stats.best >= 4) out.push("streak-four");
    if (namedCount(stats) >= KIND_IDS.length) out.push("all-eight");
    return out;
}
/** Saxlanmış vəziyyəti təmizləyir (pozulmuş yaddaş səhnəni sındırmasın). */
export function restore(s, n) {
    const st = fresh(), int = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.floor(v))) : d);
    if (!s || typeof s !== "object") return st;
    st.seed = int(s.seed, 1, 1e6, 2026); st.round = int(s.round, 0, 1e4, 0); st.pos = int(s.pos, 0, n - 1, 0); st.tries = int(s.tries, 0, 99, 0);
    const used = new Set();
    for (const c of ROLE_IDS) { const v = s.place?.[c]; if (ROLE_IDS.includes(v) && !used.has(v)) { st.place[c] = v; used.add(v); } }
    st.mapped = s.mapped === true && ROLE_IDS.every(c => st.place[c] === c);
    if (st.mapped) { st.weak = ROLE_IDS.includes(s.weak) ? s.weak : null; st.kind = KIND_IDS.includes(s.kind) ? s.kind : null; const r = s.result; if (r && typeof r === "object" && st.weak && st.kind) st.result = {weakOk: !!r.weakOk, kindOk: !!r.kindOk, clean: !!r.clean, perfect: !!r.weakOk && !!r.kindOk && !!r.clean}; }
    const q = s.stats && typeof s.stats === "object" ? s.stats : {};
    for (const k of ["maps", "clean", "weak", "streak", "best", "solved"]) st.stats[k] = int(q[k], 0, 1e5, 0);
    for (const k of KIND_IDS) { const v = int(q.named?.[k], 0, 1e5, 0); if (v) st.stats.named[k] = v; }
    return st;
}
