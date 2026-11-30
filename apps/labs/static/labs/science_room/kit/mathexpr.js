// Riyazi ifadə oxuyucusu (eval YOXDUR — CSP-də unsafe-eval verilmir və istifadəçi mətni icra edilmir).
// «y = 2x² − 3x + 1», «sin(2x) + |x|», «√(x+1)», «a·x^2 + b» kimi məktəb yazılışını qəbul edir:
//   • onluq vergül («0,5») və nöqtə; gizli vurma (2x, 3sin x, (x+1)(x−2), kx);
//   • + − · × * / : ÷ ^ və ² ³ üstləri; mötərizə və |modul|;
//   • sin cos tg/tan ctg/cot arcsin arccos arctg, sqrt/√, abs, ln, lg, log, log2, exp, sgn; π (pi), e;
//   • x-dən başqa tək hərflər parametrdir (a, b, k, m …) — dəyərləri `scope` ilə verilir.
// compile(text) → {ok, fn(x, scope), params, text, error}. Rəqəmsal köməkçilər: asLinear, zeros,
// extrema, derivative, integrate, segments (qrafik üçün qırılma nöqtələrində kəsilən hissələr).

const FUNCS = {
    sin: Math.sin, cos: Math.cos, tg: Math.tan, tan: Math.tan,
    ctg: x => 1 / Math.tan(x), cot: x => 1 / Math.tan(x),
    arcsin: Math.asin, arccos: Math.acos, arctg: Math.atan, arctan: Math.atan, arcctg: x => Math.PI / 2 - Math.atan(x),
    sqrt: x => (x < 0 ? NaN : Math.sqrt(x)), cbrt: Math.cbrt, abs: Math.abs,
    ln: x => (x <= 0 ? NaN : Math.log(x)), lg: x => (x <= 0 ? NaN : Math.log10(x)),
    log: x => (x <= 0 ? NaN : Math.log10(x)), log2: x => (x <= 0 ? NaN : Math.log2(x)),
    exp: Math.exp, sgn: Math.sign, sign: Math.sign, floor: Math.floor, ceil: Math.ceil, round: Math.round,
};
const CONSTS = {pi: Math.PI, "π": Math.PI, e: Math.E};
const NAMES = [...Object.keys(FUNCS), "pi"].sort((a, b) => b.length - a.length);
const SUPER = {"⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9"};

class ExprError extends Error {
    constructor(message, pos) { super(message); this.pos = pos; }
}

function tokenize(src) {
    const out = [];
    let i = 0;
    const push = (type, value, pos) => out.push({type, value, pos});
    while (i < src.length) {
        const ch = src[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (/[0-9]/.test(ch) || ((ch === "." || ch === ",") && /[0-9]/.test(src[i + 1] || ""))) {
            let j = i, seenDot = false;
            while (j < src.length && (/[0-9]/.test(src[j]) || (!seenDot && (src[j] === "." || src[j] === ",") && /[0-9]/.test(src[j + 1] || "")))) {
                if (src[j] === "." || src[j] === ",") seenDot = true;
                j++;
            }
            push("num", parseFloat(src.slice(i, j).replace(",", ".")), i);
            i = j; continue;
        }
        if (SUPER[ch]) {
            let j = i, digits = "";
            while (j < src.length && SUPER[src[j]]) digits += SUPER[src[j++]];
            push("op", "^", i); push("num", parseFloat(digits), i);
            i = j; continue;
        }
        if (ch === "√") { push("func", "sqrt", i); i++; continue; }
        if (ch === "π") { push("const", "π", i); i++; continue; }
        if (/[a-zA-ZəƏıİöÖüÜğĞşŞçÇ]/.test(ch)) {
            const rest = src.slice(i).toLowerCase();
            const name = NAMES.find(n => rest.startsWith(n));
            if (name) { push(name === "pi" ? "const" : "func", name, i); i += name.length; continue; }
            const letter = ch.toLowerCase();
            if (!/[a-z]/.test(letter)) throw new ExprError(`«${ch}» simvolu tanınmadı`, i);
            push(letter === "e" ? "const" : "var", letter, i);
            i++; continue;
        }
        const op = {"+": "+", "-": "-", "−": "-", "–": "-", "—": "-", "*": "*", "·": "*", "×": "*", "⋅": "*", "/": "/", ":": "/", "÷": "/", "^": "^"}[ch];
        if (op) { push("op", op, i); i++; continue; }
        if (ch === "(" || ch === "[" || ch === "{") { push("(", "(", i); i++; continue; }
        if (ch === ")" || ch === "]" || ch === "}") { push(")", ")", i); i++; continue; }
        if (ch === "|") { push("|", "|", i); i++; continue; }
        throw new ExprError(`«${ch}» simvolu tanınmadı`, i);
    }
    return out;
}

function parse(tokens, srcLength) {
    let p = 0, barDepth = 0;
    const peek = () => tokens[p];
    const eat = () => tokens[p++];
    const fail = (msg, tok) => { throw new ExprError(msg, tok ? tok.pos : srcLength); };
    const startsValue = t => t && (t.type === "num" || t.type === "var" || t.type === "const" || t.type === "func" || t.type === "(" || (t.type === "|" && barDepth === 0));

    function expr() {
        let node = term();
        while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
            const op = eat().value;
            node = {t: op, a: node, b: term()};
        }
        return node;
    }
    function term() {
        let node = unary();
        for (;;) {
            const t = peek();
            if (t && t.type === "op" && (t.value === "*" || t.value === "/")) { eat(); node = {t: t.value, a: node, b: unary()}; }
            else if (startsValue(t)) node = {t: "*", a: node, b: power(), implicit: true};
            else return node;
        }
    }
    function unary() {
        const t = peek();
        if (t && t.type === "op" && (t.value === "-" || t.value === "+")) { eat(); const v = unary(); return t.value === "-" ? {t: "neg", a: v} : v; }
        return power();
    }
    function power() {
        const base = primary();
        if (peek() && peek().type === "op" && peek().value === "^") { eat(); return {t: "^", a: base, b: unary()}; }
        return base;
    }
    function primary() {
        const t = eat();
        if (!t) fail("İfadə yarımçıq qalıb");
        if (t.type === "num") return {t: "num", v: t.value};
        if (t.type === "var") return {t: "var", name: t.value};
        if (t.type === "const") return {t: "num", v: CONSTS[t.value], name: t.value === "e" ? "e" : "π"};
        if (t.type === "func") {
            let pow = null;
            if (peek() && peek().type === "op" && peek().value === "^") { eat(); pow = unary(); }   // sin²x
            const next = peek();
            if (!next) fail(`${t.value} funksiyasının arqumenti yoxdur`, t);
            let arg;
            if (next.type === "(") { eat(); arg = expr(); if (!peek() || peek().type !== ")") fail("Mötərizə bağlanmayıb", peek()); eat(); }
            else arg = funcArg();
            const call = {t: "call", name: t.value, a: arg};
            return pow ? {t: "^", a: call, b: pow} : call;
        }
        if (t.type === "(") { const v = expr(); if (!peek() || peek().type !== ")") fail("Mötərizə bağlanmayıb", peek()); eat(); return {t: "grp", a: v}; }
        if (t.type === "|") {
            barDepth++;
            const v = expr();
            if (!peek() || peek().type !== "|") fail("Modul işarəsi | bağlanmayıb", peek());
            eat(); barDepth--;
            return {t: "call", name: "abs", a: v, bars: true};
        }
        if (t.type === ")") fail("Artıq bağlayan mötərizə", t);
        fail(`«${t.value}» burada gözlənilmirdi`, t);
        return null;
    }
    // «sin 2x», «√x» — mötərizəsiz arqument: işarəyə qədər gizli vurmalar.
    function funcArg() {
        let node = power();
        while (peek() && (peek().type === "num" || peek().type === "var" || peek().type === "const")) node = {t: "*", a: node, b: power(), implicit: true};
        return node;
    }

    if (!tokens.length) fail("Funksiyanı yazın, məsələn: 2x + 1");
    const tree = expr();
    if (p < tokens.length) fail(tokens[p].type === ")" ? "Artıq bağlayan mötərizə" : `«${tokens[p].value}» burada gözlənilmirdi`, tokens[p]);
    return tree;
}

function build(node, variable) {
    switch (node.t) {
        case "num": { const v = node.v; return () => v; }
        case "var": { const n = node.name; return n === variable ? x => x : (x, s) => (s && n in s ? s[n] : NaN); }
        case "grp": return build(node.a, variable);
        case "neg": { const a = build(node.a, variable); return (x, s) => -a(x, s); }
        case "call": { const f = FUNCS[node.name], a = build(node.a, variable); return (x, s) => f(a(x, s)); }
        case "^": {
            const a = build(node.a, variable), b = build(node.b, variable);
            return (x, s) => {
                const base = a(x, s), exp = b(x, s);
                if (base < 0 && !Number.isInteger(exp)) {            // (−8)^(1/3) kimi tək köklər
                    const q = Math.round(1 / exp);
                    return Number.isInteger(q) && Math.abs(1 / q - exp) < 1e-12 && q % 2 ? -Math.pow(-base, exp) : NaN;
                }
                return Math.pow(base, exp);
            };
        }
        default: {
            const a = build(node.a, variable), b = build(node.b, variable);
            if (node.t === "+") return (x, s) => a(x, s) + b(x, s);
            if (node.t === "-") return (x, s) => a(x, s) - b(x, s);
            if (node.t === "*") return (x, s) => a(x, s) * b(x, s);
            return (x, s) => { const d = b(x, s); return d === 0 ? NaN : a(x, s) / d; };
        }
    }
}

const SUP = {"0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹"};
const numText = v => String(Math.round(v * 1e9) / 1e9).replace(".", ",");
const PREC = {"+": 1, "-": 1, "*": 2, "/": 2, neg: 3, "^": 4};

/** Səliqəli yazılış: «2x² − 3x + 1» (vergül onluq, · yalnız lazım olanda). */
export function pretty(node, parent = 0) {
    const wrap = (text, prec) => (prec < parent ? `(${text})` : text);
    switch (node.t) {
        case "num": return node.name || numText(node.v);
        case "var": return node.name;
        case "grp": return pretty(node.a, parent);
        case "neg": return wrap("−" + pretty(node.a, PREC.neg), PREC.neg);
        case "call":
            if (node.bars) return `|${pretty(node.a)}|`;
            if (node.name === "sqrt") return `√(${pretty(node.a)})`;
            return `${node.name}(${pretty(node.a)})`;
        case "^": {
            const base = pretty(node.a, PREC["^"] + 1);
            const b = node.b.t === "grp" ? node.b.a : node.b;
            if (b.t === "num" && !b.name && Number.isInteger(b.v) && b.v >= 0 && b.v < 100) return base + String(b.v).replace(/./g, d => SUP[d]);
            return wrap(`${base}^${pretty(node.b, PREC["^"] + 1)}`, PREC["^"]);
        }
        case "+": return wrap(`${pretty(node.a, 1)} + ${pretty(node.b, 1)}`, 1);
        case "-": return wrap(`${pretty(node.a, 1)} − ${pretty(node.b, 2)}`, 1);
        case "/": return wrap(`${pretty(node.a, 2)}/${pretty(node.b, 3)}`, 2);
        default: {
            // (2/3)x — kəsr vurulanda mötərizədə qalır, yoxsa «2/3x» kimi oxunur.
            const left = node.a.t === "grp" ? node.a.a : node.a;
            const a = left.t === "/" ? `(${pretty(left)})` : pretty(node.a, 2), b = pretty(node.b, 2);
            // «a·sin(x)»: hərfdən sonra funksiya adı gəlsə nöqtə qalır, yoxsa «asin» (arksinus) kimi oxunur.
            const glued = /[a-z]$/.test(a) && /^[a-z]{2,}\(/.test(b);
            const tight = !glued && /[0-9,)πe|⁰¹²³⁴-⁹a-z]$/.test(a) && /^[a-zπ(√|]/.test(b) && !/^[0-9]/.test(b);
            return wrap(tight ? a + b : `${a}·${b}`, 2);
        }
    }
}

function collectVars(node, set) {
    if (!node || typeof node !== "object") return set;
    if (node.t === "var") set.add(node.name);
    if (node.a) collectVars(node.a, set);
    if (node.b) collectVars(node.b, set);
    return set;
}

/**
 * Mətni funksiyaya çevirir. «y = …» / «f(x) = …» başlığı atılır.
 * @returns {{ok:true, fn:(x:number, scope?:object)=>number, params:string[], text:string, ast:object}
 *          |{ok:false, error:string, pos:number}}
 */
export function compile(source, {variable = "x"} = {}) {
    const raw = String(source ?? "");
    const head = raw.match(/^\s*(?:y|[fg]\s*\(\s*x\s*\))\s*=/i);
    const body = head ? raw.slice(head[0].length) : raw;
    const offset = head ? head[0].length : 0;
    try {
        if (body.includes("=")) throw new ExprError("Yalnız bir «=» işarəsi ola bilər: y = …", offset + body.indexOf("="));
        const ast = parse(tokenize(body), body.length);
        const vars = collectVars(ast, new Set());
        if (vars.has("y")) throw new ExprError("y yalnız sol tərəfdə ola bilər: y = …", offset);
        const params = [...vars].filter(v => v !== variable).sort();
        return {ok: true, fn: build(ast, variable), params, text: pretty(ast), ast, usesVariable: vars.has(variable)};
    } catch (err) {
        if (!(err instanceof ExprError)) throw err;
        return {ok: false, error: err.message, pos: (err.pos ?? 0) + offset};
    }
}

/** f xəttidirsə {k, b}, deyilsə null (bir neçə nöqtədə kx + b ilə müqayisə). */
export function asLinear(fn, scope) {
    const b = fn(0, scope), k = fn(1, scope) - b;
    if (!Number.isFinite(k) || !Number.isFinite(b)) return null;
    for (const x of [-7.3, -2.11, 0.37, 3.9, 13.7, 41.5]) {
        const y = fn(x, scope);
        if (!Number.isFinite(y) || Math.abs(y - (k * x + b)) > 1e-9 * (1 + Math.abs(y))) return null;
    }
    return {k, b};
}

export function derivative(fn, x, scope, h = 1e-4) {
    const d = (fn(x + h, scope) - fn(x - h, scope)) / (2 * h);
    return Number.isFinite(d) ? d : NaN;
}

function bisect(g, a, b, ga, gb, iterations = 60) {
    for (let i = 0; i < iterations; i++) {
        const m = (a + b) / 2, gm = g(m);
        if (!Number.isFinite(gm)) return NaN;
        if ((ga <= 0) === (gm <= 0)) { a = m; ga = gm; } else { b = m; gb = gm; }
    }
    return (a + b) / 2;
}

const dedupe = (list, eps) => list.filter((v, i) => i === 0 || Math.abs(v - list[i - 1]) > eps);

/** [a; b] parçasında f(x) = 0 kökləri (işarə dəyişməsi + toxunma nöqtələri). */
export function zeros(fn, a, b, scope, n = 1200) {
    const g = x => fn(x, scope), out = [], step = (b - a) / n;
    let px = a, py = g(a);
    for (let i = 1; i <= n; i++) {
        const x = a + step * i, y = g(x);
        if (Number.isFinite(py) && Number.isFinite(y)) {
            if (py === 0) out.push(px);
            else if (py * y < 0) {
                const root = bisect(g, px, x, py, y);
                if (Number.isFinite(root) && Math.abs(g(root)) < 1e-6 * (1 + Math.abs(py) + Math.abs(y))) out.push(root);   // asimptotu at
            }
        }
        px = x; py = y;
    }
    if (Number.isFinite(py) && py === 0) out.push(px);
    for (const e of extrema(fn, a, b, scope, n)) if (Math.abs(e.y) < 1e-7) out.push(e.x);     // toxunma: y = x²
    return dedupe(out.sort((p, q) => p - q), step * 0.5).slice(0, 24);
}

/** Lokal maksimum və minimumlar: [{x, y, kind: "max"|"min"}]. */
export function extrema(fn, a, b, scope, n = 1200) {
    const d = x => derivative(fn, x, scope), out = [], step = (b - a) / n;
    let px = a + step * 0.5, pd = d(px);
    for (let i = 1; i < n; i++) {
        const x = a + step * (i + 0.5), dx = d(x);
        if (Number.isFinite(pd) && Number.isFinite(dx) && pd * dx < 0) {
            const root = bisect(d, px, x, pd, dx, 50), y = fn(root, scope);
            if (Number.isFinite(y) && Math.abs(d(root)) < 1e-3 * (1 + Math.abs(pd) + Math.abs(dx))) out.push({x: root, y, kind: pd > 0 ? "max" : "min"});
        }
        px = x; pd = dx;
    }
    return out.slice(0, 24);
}

/** İki funksiyanın kəsişmə nöqtələri: [{x, y}]. */
export function intersections(f, g, a, b, scope, n = 1200) {
    return zeros((x, s) => f(x, s) - g(x, s), a, b, scope, n).map(x => ({x, y: f(x, scope)}));
}

/** Simpson üsulu ilə müəyyən inteqral (kəsilməz hissədə). */
export function integrate(fn, a, b, scope, n = 400) {
    const m = n % 2 ? n + 1 : n, h = (b - a) / m;
    let sum = fn(a, scope) + fn(b, scope);
    for (let i = 1; i < m; i++) sum += fn(a + h * i, scope) * (i % 2 ? 4 : 2);
    const value = sum * h / 3;
    return Number.isFinite(value) ? value : NaN;
}

/**
 * Qrafik üçün hissələr: [[{x, y}, …], …]. Təyin olunmayan nöqtədə və asimptotda (böyük sıçrayış +
 * işarə dəyişməsi) xətt kəsilir; pəncərədən çox uzaq nöqtələr kəsilib saxlanır.
 */
export function segments(fn, xMin, xMax, yMin, yMax, scope, n = 600) {
    const out = [], span = yMax - yMin, lo = yMin - span * 4, hi = yMax + span * 4, step = (xMax - xMin) / n;
    let cur = null, prev = null;
    for (let i = 0; i <= n; i++) {
        const x = xMin + step * i, y = fn(x, scope);
        if (!Number.isFinite(y)) { cur = null; prev = null; continue; }
        const jump = prev != null && Math.abs(y - prev) > span * 1.5 && (y > hi || y < lo || prev > hi || prev < lo || y * prev < 0);
        if (jump || !cur) { cur = []; out.push(cur); }
        cur.push({x, y: Math.max(lo, Math.min(hi, y))});
        prev = y;
    }
    return out.filter(seg => seg.length > 1);
}
