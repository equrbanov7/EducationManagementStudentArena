// «İnfoqrafika» — təmiz məntiq (DOM yoxdur): qrafik növünün seçimi, yalan əmsalı, mürəkkəb payı, oxucu simulyasiyası
// və buraxılış şərtləri. Bütün cədvəl rəqəmləri şərtidir (uydurma şəhər və müəssisələr).
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const normal = rnd => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const sum = a => a.reduce((x, y) => x + y, 0);

// ── 1. növ seçimi ──
export const TYPES = {bar: "Sütun", line: "Xətt", pie: "Dairə", scatter: "Nöqtə", hist: "Histoqram"};
const months = ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"];
const waits = (() => { const r = seeded(11); return Array.from({length: 60}, () => Math.round(clamp(9 + 3.4 * normal(r) + (r() < 0.16 ? 9 : 0), 1, 29))); })();
const pairs = (() => { const r = seeded(5); return Array.from({length: 24}, (_, i) => { const t = 12 + i; return [t, Math.round(20 + (t - 12) * 5.2 + 13 * normal(r))]; }); })();
/** fit: hansı növ suala cavab verir; why — uyğun olmayan növün səbəbi. */
export const QUESTIONS = [
    {id: "compare", goal: "Müqayisə", ask: "Hansı parkda daha çox ağac əkilib?", cols: ["Park", "Ağac"], names: ["Çinarlı", "Göllü", "Yamac", "Körpü", "Səhər", "Bulaq"], values: [420, 610, 380, 545, 290, 470], fit: "bar", why: {line: "Parkların arasında ardıcıllıq yoxdur: xətt olmayan keçidi göstərir.", pie: "Yaxın payları bucaqla ayırmaq çətindir, sual isə paylar haqqında deyil.", scatter: "Bir ölçü var, ikinci ox üçün rəqəm yoxdur.", hist: "Histoqram adları itirir, yalnız neçə parkın hansı aralığa düşdüyünü göstərir."}},
    {id: "time", goal: "Zaman", ask: "Kitabxanaya gələnlər il boyu necə dəyişib?", cols: ["Ay", "Nəfər"], names: months, values: [310, 335, 380, 420, 465, 390, 240, 210, 440, 520, 560, 500], fit: "line", why: {bar: "Sütun da oxunur, amma on iki ayın gedişini xətt daha aydın göstərir.", pie: "Aylar bir bütövün payı kimi göstəriləndə gediş itir.", scatter: "Nöqtələr birləşmədiyinə görə gedişi göz özü qurmalı olur.", hist: "Histoqram ayların sırasını itirir."}},
    {id: "share", goal: "Pay", ask: "Büdcənin yarıdan çoxu bir işə gedir?", cols: ["Xərc", "%"], names: ["Maaş", "İcarə", "Təmir", "Digər"], values: [54, 23, 14, 9], fit: "pie", why: {bar: "Sütun rəqəmləri müqayisə edir, bütövün yarısını isə göstərmir.", line: "Xərc növləri zaman deyil, onları xətt birləşdirmir.", scatter: "Bir ölçü var, ikinci ox üçün rəqəm yoxdur.", hist: "Dörd rəqəmin paylanması bu suala cavab vermir."}},
    {id: "relation", goal: "Əlaqə", ask: "Hava isti olanda dondurma çox satılır?", cols: ["°C", "Ədəd"], pairs, fit: "scatter", why: {bar: "Sütunlar yalnız satışı göstərir, istilik yox olur.", line: "Xətt günləri birləşdirir, iki ölçünün əlaqəsi bulud kimi görünməlidir.", pie: "Günlər bütövün payı deyil.", hist: "Histoqram bir ölçünü göstərir, burada iki ölçü var."}},
    {id: "spread", goal: "Paylanma", ask: "Növbədə adətən neçə dəqiqə gözləyirlər?", cols: ["Müştəri", "Dəqiqə"], values: waits, fit: "hist", why: {bar: "Altmış ayrı sütunda adi gözləmə müddəti görünmür.", line: "Müştərilərin sırası gediş deyil, xətt yalnız səs-küy verir.", pie: "Altmış dilimi oxumaq olmur.", scatter: "Nöqtələr yayılıb, hansı aralığın sıx olduğu çətin görünür."}},
].map(q => (q.pairs ? {...q, names: q.pairs.map(p => String(p[0])), values: q.pairs.map(p => p[1])} : {...q, names: q.names || q.values.map((_, i) => String(i + 1))}));
export const SLIPS = 2;
export const bins = (values, step = 3) => { const n = Math.floor(Math.max(...values) / step) + 1, out = Array(n).fill(0); for (const v of values) out[Math.floor(v / step)]++; return out.map((count, i) => ({from: i * step, to: (i + 1) * step, count})); };
/** Cavab: true düzdür. Səhv sayılır; hamısı düz tapılanda və səhv ≤ 2 olanda tapşırıq bağlanır. */
export function answer(pick, i, type) { if (pick.right.includes(i)) return null; if (QUESTIONS[i].fit === type) { pick.right.push(i); return true; } pick.slips++; return false; }
export const chooseDone = p => p.right.length === QUESTIONS.length && p.slips <= SLIPS;

// ── 2. yalan əmsalı (E. Tafti): qrafikdəki effekt / datadakı effekt; effekt = (son − ilk) / ilk, mənfi əmsal — tərs istiqamət ──
export const effect = (a, b) => (b - a) / Math.abs(a);
export const lie = (shown, real) => effect(...shown) / effect(...real);
export const HONEST = [0.95, 1.05];
export const honest = v => v >= HONEST[0] - 1e-9 && v <= HONEST[1] + 1e-9;
export const AXIS = {title: "Bilet satışı", names: ["Bahar", "Yay", "Payız", "Qış"], values: [520, 545, 570, 598], top: 640, max: 510};
export const axisShown = base => [AXIS.values[0] - base, AXIS.values[3] - base];
export const axisLie = base => lie(axisShown(base), [AXIS.values[0], AXIS.values[3]]);
/** 3D dairə: dilimin gözə dəyən sahəsi = üst səth + görünən yan divar. tilt — əyilmə (dərəcə), turn — dilimlərin dönməsi. */
export const PIE = {title: "Çörək satışı, %", names: ["Dəyirman", "Təndir", "Qalan"], values: [22, 33, 45], depth: 0.42};
export function pieAreas(tilt, turn = 0, depth = PIE.depth) {
    const c = Math.cos((tilt * Math.PI) / 180), d = depth * Math.sin((tilt * Math.PI) / 180), total = sum(PIE.values); let a = turn;
    return PIE.values.map(v => { const da = (v / total) * 2 * Math.PI, top = (da / 2) * c, n = 240; let wall = 0; for (let i = 0; i < n; i++) { const t = a + ((i + 0.5) / n) * da; if (Math.sin(t) > 0) wall += (Math.abs(Math.sin(t)) * d * da) / n; } const from = a; a += da; return {from, to: a, area: top + wall}; });
}
/** Ön dilim (Dəyirman) ilə Təndir arasında göstərilən effekt. */
export const PIE_TURN = 0.88;
export const pieShown = tilt => pieAreas(tilt, PIE_TURN).slice(0, 2).map(p => p.area);
export const pieLie = tilt => lie(pieShown(tilt), PIE.values.slice(0, 2));
/** İkon: hündürlük dəyərin e dərəcəsi ilə böyüyür, sahə isə hündürlüyün kvadratı ilə. */
export const ICON = {title: "Velosiped icarəsi, min", names: ["Keçən il", "Bu il"], values: [2, 4]};
export const ICON_MODES = {height: {name: "Hündürlüyü böyüt", e: 1}, area: {name: "Sahəni böyüt", e: 0.5}, repeat: {name: "İkonu təkrarla", e: null}};
export const iconShown = mode => { const {e} = ICON_MODES[mode]; return e == null ? ICON.values.slice() : ICON.values.map(v => v ** (2 * e)); };
export const iconLie = mode => lie(iconShown(mode), ICON.values);
/** Qarışıq sıra: aylar yerini dəyişib. Oxucu birinci və sonuncu sütunu tutuşdurur. */
export const ORDER = {title: "Muzeyə gələnlər", names: ["Yan", "Fev", "Mar", "Apr", "May", "İyn"], values: [480, 455, 430, 410, 380, 360], start: [5, 3, 4, 1, 2, 0]};
export const orderLie = seq => lie([ORDER.values[seq[0]], ORDER.values[seq[5]]], [ORDER.values[0], ORDER.values[5]]);
export const orderOk = seq => seq.every((v, i) => v === i);
export const FIXES = {axis: "Kəsilmiş ox", order: "Qarışıq sıra", pie: "3D dairə", icon: "Böyüyən ikon"};
export const fixLie = (k, st) => ({axis: () => axisLie(st.base), order: () => orderLie(st.seq), pie: () => pieLie(st.tilt), icon: () => iconLie(st.icon)}[k]());
/** [qrafikdəki effekt, datadakı effekt] — oxucunun gördüyü və həqiqət. */
export const fixEffects = (k, st) => ({axis: () => [effect(...axisShown(st.base)), effect(AXIS.values[0], AXIS.values[3])], order: () => [effect(ORDER.values[st.seq[0]], ORDER.values[st.seq[5]]), effect(ORDER.values[0], ORDER.values[5])], pie: () => [effect(...pieShown(st.tilt)), effect(PIE.values[0], PIE.values[1])], icon: () => [effect(...iconShown(st.icon)), effect(...ICON.values)]}[k]());
export const fixOk = (k, st) => (k === "order" ? orderOk(st.seq) : honest(fixLie(k, st)));

// ── 3. mürəkkəb payı: datanı göstərən mürəkkəb / bütün mürəkkəb (px², 620×340 çərçivəsində təxmini sahə) ──
export const INK = {title: "Kafedə satış, stəkan", names: ["Qara çay", "Qəhvə", "Limonad", "Kakao", "Şirə"], values: [340, 265, 180, 120, 95], hero: 1, message: "Qəhvə ikinci yerə qalxıb"};
export const PARTS = {frame: {name: "Çərçivə", ink: 7680}, back: {name: "Fon rəngi", ink: 21000}, grid: {name: "Qalın tor", ink: 13640}, shade: {name: "Sütun kölgəsi", ink: 15000}, rainbow: {name: "Alabəzək rənglər", ink: 6000}, legend: {name: "Rəng açarı", ink: 5200}, axis: {name: "Şaquli ox", ink: 3100}, labels: {name: "Birbaşa rəqəmlər", ink: 1500, data: true}, names: {name: "Sütun adları", ink: 1800, data: true}};
export const JUNK = ["frame", "back", "grid", "shade", "rainbow", "legend", "axis"];
export const inkStart = () => ({frame: true, back: true, grid: true, shade: true, rainbow: true, legend: true, axis: true, labels: false, names: false, hero: -1});
export const BAR_INK = sum(INK.values) * 30;
export function inkShare(on) { let data = BAR_INK, all = BAR_INK; for (const [k, p] of Object.entries(PARTS)) if (on[k]) { all += p.ink; if (p.data) data += p.ink; } return data / all; }
export const INK_GOAL = 0.9;
export function inkChecks(on) { return {share: inkShare(on) >= INK_GOAL, value: on.labels || (on.axis && on.grid), who: on.names || (on.legend && on.rainbow), hero: !on.rainbow && on.hero === INK.hero}; }
export const inkDone = on => Object.values(inkChecks(on)).every(Boolean) && on.names && on.labels;

// ── 4. oxucu: iki kəmiyyətin nisbəti müxtəlif kodlaşdırmalarla ──
/** pow — göstərilən nisbətin duyulan nisbətə keçidi (sahədə ≈ 0,7 — Stivens), noise — oxunuşun yayılması, bənd (şərti). */
export const CODES = {
    position: {name: "Ümumi xətt", pow: 1, noise: 2.5}, length: {name: "Ayrı uzunluq", pow: 1, noise: 5}, angle: {name: "Bucaq", pow: 0.95, noise: 7}, area: {name: "Dairə sahəsi", pow: 0.7, noise: 9}, shade: {name: "Tündlük", pow: 0.6, noise: 14},
};
export const CODE_KEYS = Object.keys(CODES), READERS = 40, EYE_OK = 5;
export function readerRound(round) { const r = seeded(301 + round * 17); return CODE_KEYS.map(code => ({code, truth: Math.round(r() < 0.5 ? 26 + r() * 15 : 61 + r() * 23), swap: r() < 0.5})); }
export function simulate(code, truth, seed = 1) { const {pow, noise} = CODES[code], r = seeded(seed * 977 + CODE_KEYS.indexOf(code) * 131 + truth), mid = 100 * (truth / 100) ** pow; return Array.from({length: READERS}, () => clamp(mid + noise * normal(r), 1, 100)); }
export const spreadOf = (list, truth) => sum(list.map(v => Math.abs(v - truth))) / list.length;
export const eyeDone = (guess, truth) => CODE_KEYS.every(k => Number.isFinite(guess[k])) && Math.abs(guess.position - truth.find(q => q.code === "position").truth) <= EYE_OK;

// ── 5. buraxılış ──
export const STORIES = [
    {name: "Günəş panelləri", ask: "Redaktor: oxucu bir baxışda görsün ki, ən çox panel hansı kənddədir.", unit: "ədəd", names: ["Bağlı", "Dağətəyi", "Çaylı", "Düzən", "Sərin"], values: [86, 74, 152, 91, 63], fit: "bar", sort: true, hero: 2, base: 60, heads: ["Kəndlər üzrə panellər", "Ən çox panel Çaylıdadır: 152", "Çaylı hamını on dəfə keçib"], good: 1},
    {name: "Tramvay", ask: "Redaktor: oxucu yayda sərnişinin azaldığını görsün, aylar öz sırasında qalsın.", unit: "min nəfər", names: ["Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen"], values: [74, 78, 80, 61, 48, 45, 72], fit: "line", sort: false, hero: 5, base: 40, heads: ["Tramvay yayda boşalır: avqustda 45 min", "Tramvay artıq heç kimə lazım deyil", "Tramvay statistikası"], good: 0},
    {name: "Tullantı", ask: "Redaktor: oxucu görsün ki, yeməyin payı bütün tullantının yarısını keçir.", unit: "%", names: ["Yemək", "Kağız", "Plastik", "Şüşə"], values: [52, 21, 18, 9], fit: "pie", sort: true, hero: 0, base: 0, heads: ["Tullantının tərkibi", "Tullantı ancaq yeməkdir", "Tullantının yarıdan çoxu yeməkdir: 52 %"], good: 2},
];
export const STORY_TYPES = ["bar", "line", "pie"];
export const draftOf = i => ({type: i === 2 ? "line" : "pie", zero: false, sorted: false, hero: -1, head: STORIES[i].good === 0 ? 2 : 0, labels: false, note: false});
export const CHECKS = ["type", "zero", "sort", "hero", "head", "labels", "note"];
/** zero yalnız sütunda məcburidir: sütunun uzunluğu oxunur, xəttin mailliyi isə yox. */
export function review(i, d) { const s = STORIES[i], ok = {type: d.type === s.fit, zero: d.type !== "bar" || d.zero, sort: d.sorted === s.sort, hero: d.hero === s.hero, head: d.head === s.good, labels: d.labels, note: d.note}; return {ok, passed: CHECKS.filter(k => ok[k]).length}; }
export const storyOrder = (i, d) => { const o = STORIES[i].names.map((_, j) => j); return d.sorted ? o.sort((a, b) => STORIES[i].values[b] - STORIES[i].values[a]) : o; };

// ── başlanğıc və bərpa ──
export const START = () => ({q: 0, type: "pie", pick: {right: [], slips: 0}, fix: "axis", base: 500, seq: ORDER.start.slice(), tilt: 62, icon: "height", ink: inkStart(), round: 0, code: 0, guess: {}, bar: 50, story: 0, draft: draftOf(0)});
export function restore(saved) {
    const st = START(), s = saved && typeof saved === "object" ? saved : {}, int = (v, n, d) => (Number.isInteger(v) && v >= 0 && v < n ? v : d), num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d), key = (o, k, d) => (typeof k === "string" && Object.hasOwn(o, k) ? k : d);
    st.q = int(s.q, QUESTIONS.length, 0); st.type = key(TYPES, s.type, st.type); if (Array.isArray(s.pick?.right)) st.pick = {right: [...new Set(s.pick.right)].filter(i => int(i, QUESTIONS.length, -1) >= 0), slips: int(s.pick.slips, 1000, 0)};
    st.fix = key(FIXES, s.fix, st.fix); st.base = num(s.base, 0, AXIS.max, st.base); st.tilt = num(s.tilt, 0, 70, st.tilt); st.icon = key(ICON_MODES, s.icon, st.icon); if (Array.isArray(s.seq) && s.seq.length === 6 && s.seq.slice().sort().every((v, i) => v === i)) st.seq = s.seq.slice();
    for (const k of Object.keys(PARTS)) if (typeof s.ink?.[k] === "boolean") st.ink[k] = s.ink[k]; st.ink.hero = int(s.ink?.hero, INK.names.length, -1);
    st.round = int(s.round, 1000, 0); st.code = int(s.code, CODE_KEYS.length, 0); st.bar = num(s.bar, 1, 100, 50); for (const k of CODE_KEYS) if (Number.isFinite(s.guess?.[k])) st.guess[k] = clamp(s.guess[k], 1, 100);
    st.story = int(s.story, STORIES.length, 0); st.draft = draftOf(st.story); const d = s.draft || {}; if (STORY_TYPES.includes(d.type)) st.draft.type = d.type; for (const k of ["zero", "sorted", "labels", "note"]) if (typeof d[k] === "boolean") st.draft[k] = d[k]; st.draft.hero = int(d.hero, STORIES[st.story].names.length, -1); st.draft.head = int(d.head, 3, st.draft.head);
    return st;
}
