// «Doğruluq cədvəli» — təmiz məntiq (DOM yoxdur): kiçik leksik təhlil, rekursiv enişli parser və qiymətləndirici (eval işlənmir).
// Əməllərin üstünlüyü: ¬ > ∧ > ∨ > → (sağdan birləşir) > ↔.
export const SYM = {not: "¬", and: "∧", or: "∨", imp: "→", iff: "↔"};
export const VARS = ["p", "q", "r"];
export const MAX_TOKENS = 21;
const ALIAS = [["<->", "iff"], ["->", "imp"], ["↔", "iff"], ["→", "imp"], ["¬", "not"], ["~", "not"], ["!", "not"], ["∧", "and"], ["&", "and"], ["∨", "or"], ["|", "or"]];

export function tokenize(src) {
    const out = [], s = String(src ?? "");
    for (let i = 0; i < s.length;) {
        const ch = s[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (VARS.includes(ch)) { out.push({t: "var", v: ch, at: i}); i++; continue; }
        if (ch === "(" || ch === ")") { out.push({t: ch, at: i}); i++; continue; }
        const a = ALIAS.find(([k]) => s.startsWith(k, i));
        if (!a) return {ok: false, error: `Tanınmayan işarə: «${ch}»`, at: i};
        out.push({t: "op", v: a[1], at: i}); i += a[0].length;
    }
    return {ok: true, tokens: out};
}
/** Düsturu ağaca çevirir: {ok: true, ast} və ya {ok: false, error}. Ağac: {op: "var", name} | {op: "not", a} | {op, a, b}. */
export function parse(src) {
    const lex = tokenize(src); if (!lex.ok) return lex;
    const tk = lex.tokens; let i = 0;
    if (!tk.length) return {ok: false, error: "Düstur boşdur: düymələrlə yığın."};
    if (tk.length > MAX_TOKENS) return {ok: false, error: `Düstur çox uzundur (ən çoxu ${MAX_TOKENS} işarə).`};
    const fail = msg => { const e = new Error(msg); e.logic = true; throw e; };
    const isOp = v => tk[i]?.t === "op" && tk[i].v === v;
    const bin = (next, v) => () => { let a = next(); while (isOp(v)) { i++; a = {op: v, a, b: next()}; } return a; };
    function atom() {
        const t = tk[i];
        if (!t) fail("Düstur yarımçıqdır: dəyişən və ya mötərizə gözlənilir.");
        if (t.t === "var") { i++; return {op: "var", name: t.v}; }
        if (t.t === "(") { i++; const a = iff(); if (tk[i]?.t !== ")") fail("Mötərizə bağlanmayıb."); i++; return a; }
        if (t.t === ")") fail("Artıq bağlanan mötərizə və ya boş mötərizə.");
        return fail(`«${SYM[t.v]}» işarəsindən əvvəl mülahizə çatmır.`);
    }
    const unary = () => { if (isOp("not")) { i++; return {op: "not", a: unary()}; } return atom(); };
    const and = bin(unary, "and"), or = bin(and, "or");
    function imp() { const a = or(); if (isOp("imp")) { i++; return {op: "imp", a, b: imp()}; } return a; }
    const iff = bin(imp, "iff");
    try {
        const ast = iff();
        if (i < tk.length) fail(tk[i].t === ")" ? "Artıq bağlanan mötərizə." : "İki mülahizə arasında əməl işarəsi çatmır.");
        return {ok: true, ast};
    } catch (e) { if (e.logic) return {ok: false, error: e.message}; throw e; }
}
export function evaluate(ast, env) {
    switch (ast.op) {
        case "var": return !!env[ast.name];
        case "not": return !evaluate(ast.a, env);
        case "and": return evaluate(ast.a, env) && evaluate(ast.b, env);
        case "or": return evaluate(ast.a, env) || evaluate(ast.b, env);
        case "imp": return !evaluate(ast.a, env) || evaluate(ast.b, env);
        default: return evaluate(ast.a, env) === evaluate(ast.b, env);
    }
}
const walk = (ast, fn) => { fn(ast); if (ast.a) walk(ast.a, fn); if (ast.b) walk(ast.b, fn); };
export function vars(...asts) { const set = new Set(); for (const a of asts) if (a) walk(a, n => { if (n.op === "var") set.add(n.name); }); return VARS.filter(v => set.has(v)); }
export const uses = (ast, op) => { let hit = false; walk(ast, n => { if (n.op === op) hit = true; }); return hit; };
/** i-ci sətrin qiymətləri: birinci sətirdə hamısı doğru, sonuncuda hamısı yalan. */
export function envAt(names, i) { const env = {p: false, q: false, r: false}; names.forEach((v, j) => { env[v] = !((i >> (names.length - 1 - j)) & 1); }); return env; }
export function rowOf(names, env) { let i = 0; names.forEach((v, j) => { if (!env[v]) i |= 1 << (names.length - 1 - j); }); return i; }
/** Bir neçə düsturun ortaq cədvəli: {names, rows: [{env, out: [bool, …]}]}. */
export function table(asts) {
    const names = vars(...asts), rows = [];
    for (let i = 0; i < 1 << names.length; i++) { const env = envAt(names, i); rows.push({env, out: asts.map(a => evaluate(a, env))}); }
    return {names, rows};
}
export function classify(ast) { const col = table([ast]).rows.map(r => r.out[0]); return col.every(Boolean) ? "taut" : col.some(Boolean) ? "cont" : "contra"; }
export const equivalent = (a, b) => table([a, b]).rows.every(r => r.out[0] === r.out[1]);
/** Arqument keçərlidir ⇔ müqəddimələrin hamısı doğru olan heç bir sətirdə nəticə yalan deyil. counter — əks-nümunə sətirləri. */
export function argument(premises, concl) {
    const t = table([...premises, concl]), n = premises.length, counter = [];
    t.rows.forEach((r, i) => { if (r.out.slice(0, n).every(Boolean) && !r.out[n]) counter.push(i); });
    return {valid: counter.length === 0, counter, names: t.names};
}
const RANK = {iff: 1, imp: 2, or: 3, and: 4, not: 5, var: 6};
/** Ağacı ən az mötərizə ilə yazır (parse(show(a)) eyni ağacı verir). */
export function show(ast) {
    if (ast.op === "var") return ast.name;
    const wrap = (n, need) => (need ? `(${show(n)})` : show(n)), me = RANK[ast.op];
    if (ast.op === "not") return SYM.not + wrap(ast.a, RANK[ast.a.op] < me);
    const left = RANK[ast.a.op] < me || (ast.op === "imp" && ast.a.op === "imp"), right = RANK[ast.b.op] < me || (ast.op !== "imp" && ast.b.op === ast.op);
    return `${wrap(ast.a, left)} ${SYM[ast.op]} ${wrap(ast.b, right)}`;
}
export const same = (a, b) => !!a && !!b && show(a) === show(b);

// ── rejimlər və tapşırıqlar ──────────────────────────────────────────────
export const SLOTS = {one: ["a"], eq: ["a", "b"], arg: ["p1", "p2", "c"]};
export const SLOT_NAME = {a: "A düsturu", b: "B düsturu", p1: "1-ci müqəddimə", p2: "2-ci müqəddimə", c: "Nəticə"};
export const SLOT_SHORT = {a: "A", b: "B", p1: "M1", p2: "M2", c: "∴"};
/** Cari rejimin hökmü: {kind, text, good}. asts — rejimin sırası ilə ağaclar. */
export function verdict(mode, asts) {
    if (mode === "one") { const k = classify(asts[0]); return {kind: k, good: k === "taut", text: k === "taut" ? "Tavtologiya: bütün sətirlərdə doğrudur." : k === "contra" ? "Ziddiyyət: heç bir sətirdə doğru deyil." : "Yerinə yetirilən: bəzi sətirlərdə doğru, bəzilərində yalandır."}; }
    if (mode === "eq") { const diff = table(asts).rows.filter(r => r.out[0] !== r.out[1]).length; return {kind: diff ? "differ" : "equal", good: !diff, text: diff ? `Ekvivalent deyil: ${diff} sətirdə qiymətlər fərqlənir.` : "Ekvivalentdir: iki sütun bütün sətirlərdə eynidir."}; }
    const a = argument(asts.slice(0, -1), asts[asts.length - 1]);
    return {kind: a.valid ? "valid" : "invalid", good: a.valid, text: a.valid ? "Arqument keçərlidir: müqəddimələrin hamısı doğru olan hər sətirdə nəticə də doğrudur." : `Arqument keçərsizdir: ${a.counter.length} sətirdə müqəddimələr doğru, nəticə isə yalandır.`};
}
const neg = n => n?.op === "not";
/**
 * Hansı tapşırıqlar bağlanır. s: {mode, asts: {a, b, p1, p2, c}, full (cədvəl tam dolub), claim (şagirdin göstərdiyi əks-nümunə sətri və ya null)}.
 */
export function judge(s) {
    const out = [], {a, b, p1, p2, c} = s.asts || {};
    if (s.mode === "one" && s.full && a) {
        const k = classify(a), n = vars(a).length;
        if (k === "taut" && n >= 2 && uses(a, "imp")) out.push("tautology");
        if (k === "contra" && n >= 2) out.push("contradiction");
    }
    if (s.mode === "eq" && s.full && a && b && equivalent(a, b)) {
        if (neg(a) && (a.a.op === "and" || a.a.op === "or") && (b.op === "and" || b.op === "or") && b.op !== a.a.op && neg(b.a) && neg(b.b)) out.push("de-morgan");
        if (a.op === "imp" && !neg(a.a) && b.op === "imp" && neg(b.a) && neg(b.b) && same(b.a.a, a.b) && same(b.b.a, a.a)) out.push("contrapositive");
    }
    if (s.mode === "arg" && p1 && p2 && c) {
        const arg = argument([p1, p2], c);
        for (const [imp, other] of [[p1, p2], [p2, p1]]) {
            if (imp.op !== "imp" || same(imp.a, imp.b)) continue;
            if (s.full && arg.valid && neg(other) && same(other.a, imp.b) && neg(c) && same(c.a, imp.a)) out.push("modus-tollens");
            if (!arg.valid && same(other, imp.b) && same(c, imp.a) && s.claim != null && arg.counter.includes(s.claim)) out.push("affirming");
        }
    }
    return [...new Set(out)];
}
/** Hazır nümunələr (heç biri tapşırığı öz-özünə bağlamır). */
export const SAMPLES = [
    {id: "ponens", label: "Modus ponens", mode: "arg", f: {p1: "p→q", p2: "p", c: "q"}},
    {id: "double", label: "İkiqat inkar", mode: "eq", f: {a: "¬¬p", b: "p"}},
    {id: "converse", label: "Tərsinə çevirmə", mode: "eq", f: {a: "p→q", b: "q→p"}},
];
