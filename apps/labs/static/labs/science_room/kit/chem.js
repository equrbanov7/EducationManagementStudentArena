// Kimyəvi düstur və tənlik oxuyucusu + əmsal tarazlayıcı.
//   parseFormula("Fe2(SO4)3")  → {ok, atoms: {Fe: 2, S: 3, O: 12}, charge, state, text: "Fe₂(SO₄)₃", mass}
//   parseEquation("Zn + HCl -> ZnCl2 + H2") → {ok, left: [{formula, coef}], right: […], arrow}
//   balance(left, right) → {ok, coefs: [1, 2, 1, 1]} — element (və yük) balansı matrisinin tam ədədli
//     sıfır fəzası (kəsrlərlə Qauss); həll yeganə deyilsə və ya yoxdursa {ok: false, reason}.
//   equationText(terms) — «Zn + 2HCl → ZnCl₂ + H₂↑» yazılışı; molarMass(atoms).
// Hidratlar («CuSO4·5H2O», «*»), kvadrat mötərizə, hal işarələri (b/m/q/s/l/g/aq, ↑ ↓), yük («Fe^3+», «SO4^2-»).

// Atom kütləsi (q/mol), Azərbaycan dilində ad, CPK rəngi, nisbi radius (molekul modeli üçün).
export const ELEMENTS = {
    H: [1.008, "hidrogen", "#f2f4f7", 0.62], He: [4.003, "helium", "#d9ffff", 0.6], Li: [6.94, "litium", "#cc80ff", 1.2],
    Be: [9.012, "berillium", "#c2ff00", 0.95], B: [10.81, "bor", "#ffb5b5", 0.85], C: [12.011, "karbon", "#3d4450", 0.9],
    N: [14.007, "azot", "#3b6ff5", 0.86], O: [15.999, "oksigen", "#f0453a", 0.84], F: [18.998, "flüor", "#8fe04f", 0.74],
    Ne: [20.18, "neon", "#b3e3f5", 0.7], Na: [22.99, "natrium", "#ab5cf2", 1.35], Mg: [24.305, "maqnezium", "#8aff00", 1.2],
    Al: [26.982, "alüminium", "#bfa6a6", 1.15], Si: [28.085, "silisium", "#f0c8a0", 1.05], P: [30.974, "fosfor", "#ff8000", 1.02],
    S: [32.06, "kükürd", "#f5d93a", 1.0], Cl: [35.45, "xlor", "#32d24a", 0.98], Ar: [39.948, "arqon", "#80d1e3", 0.9],
    K: [39.098, "kalium", "#8f40d4", 1.5], Ca: [40.078, "kalsium", "#3dff00", 1.35], Ti: [47.867, "titan", "#bfc2c7", 1.25],
    Cr: [51.996, "xrom", "#8a99c7", 1.2], Mn: [54.938, "manqan", "#9c7ac7", 1.2], Fe: [55.845, "dəmir", "#e06633", 1.2],
    Co: [58.933, "kobalt", "#f090a0", 1.18], Ni: [58.693, "nikel", "#50d050", 1.18], Cu: [63.546, "mis", "#c88033", 1.2],
    Zn: [65.38, "sink", "#7d80b0", 1.2], Br: [79.904, "brom", "#a62929", 1.1], Sr: [87.62, "stronsium", "#00ff00", 1.45],
    Ag: [107.868, "gümüş", "#c0c0c0", 1.3], Sn: [118.71, "qalay", "#668080", 1.3], I: [126.904, "yod", "#940094", 1.25],
    Ba: [137.327, "barium", "#00c900", 1.5], W: [183.84, "volfram", "#2194d6", 1.3], Pt: [195.084, "platin", "#d0d0e0", 1.3],
    Au: [196.967, "qızıl", "#ffd123", 1.3], Hg: [200.592, "civə", "#b8b8d0", 1.3], Pb: [207.2, "qurğuşun", "#575961", 1.4],
};

const SUB = {"₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9"};
const SUP = {"⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁺": "+", "⁻": "-"};
const TO_SUB = "₀₁₂₃₄₅₆₇₈₉", TO_SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const STATES = {s: "b", b: "b", l: "m", m: "m", g: "q", q: "q", aq: "məh", "məh": "məh"};

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
const fail = (error, pos = 0) => ({ok: false, error, pos});

function normalize(text) {
    return String(text ?? "").replace(/[₀-₉]/g, c => SUB[c]).replace(/[⁰¹²³⁴-⁹⁺⁻]+/g, m => "^" + [...m].map(c => SUP[c]).join(""))
        .replace(/−|–/g, "-").replace(/\s+/g, "");
}

function parseGroup(src, start, close) {
    const atoms = {};
    let i = start;
    const add = (sym, n) => { atoms[sym] = (atoms[sym] || 0) + n; };
    const count = () => { let j = i; while (/[0-9]/.test(src[j] || "")) j++; const n = j > i ? parseInt(src.slice(i, j), 10) : 1; i = j; return n; };
    while (i < src.length) {
        const ch = src[i];
        if (ch === close) return {atoms, end: i};
        if (ch === "(" || ch === "[") {
            const inner = parseGroup(src, i + 1, ch === "(" ? ")" : "]");
            if (inner.error) return inner;
            if (src[inner.end] !== (ch === "(" ? ")" : "]")) return {error: "Mötərizə bağlanmayıb", pos: i};
            i = inner.end + 1;
            const n = count();
            for (const [sym, k] of Object.entries(inner.atoms)) add(sym, k * n);
            continue;
        }
        if (/[A-Z]/.test(ch)) {
            let sym = ch;
            if (/[a-z]/.test(src[i + 1] || "") && ELEMENTS[ch + src[i + 1]]) sym += src[i + 1];
            if (!ELEMENTS[sym]) return {error: `«${ch + (/[a-z]/.test(src[i + 1] || "") ? src[i + 1] : "")}» elementi tanınmadı`, pos: i};
            i += sym.length;
            add(sym, count());
            continue;
        }
        if (ch === ")" || ch === "]") return {error: "Artıq bağlayan mötərizə", pos: i};
        return {error: /[a-z]/.test(ch) ? "Element simvolu böyük hərflə başlayır (məsələn: NaCl)" : `«${ch}» simvolu tanınmadı`, pos: i};
    }
    return close ? {error: "Mötərizə bağlanmayıb", pos: start} : {atoms, end: i};
}

export function molarMass(atoms) {
    return Object.entries(atoms).reduce((sum, [sym, n]) => sum + ELEMENTS[sym][0] * n, 0);
}

/** «H2SO4» → «H₂SO₄»; yük varsa üst indekslə («Fe³⁺»). */
export function formulaText(src) {
    const [body, charge] = normalize(src).split("^");
    const text = body.replace(/([A-Za-z)\]])(\d+)/g, (m, a, n) => a + [...n].map(d => TO_SUB[d]).join("")).replace(/[*.]/g, "·");
    if (!charge) return text;
    const m = charge.match(/^(\d*)([+-])$/);
    return m ? text + [...m[1]].map(d => TO_SUP[d]).join("") + (m[2] === "+" ? "⁺" : "⁻") : text;
}

export function parseFormula(source) {
    let src = normalize(source), state = "", mark = "";
    if (!src) return fail("Düstur boşdur");
    const arrow = src.match(/[↑↓]$/);
    if (arrow) { mark = arrow[0]; src = src.slice(0, -1); }
    const st = src.match(/\((aq|s|l|g|b|m|q|məh)\)$/i);
    if (st) { state = STATES[st[1].toLowerCase()]; src = src.slice(0, -st[0].length); }
    let charge = 0;
    const ch = src.match(/\^(\d*)([+-])$/);
    if (ch) { charge = (ch[1] ? parseInt(ch[1], 10) : 1) * (ch[2] === "+" ? 1 : -1); src = src.slice(0, -ch[0].length); }
    if (src === "e" && charge === -1) return {ok: true, atoms: {}, charge: -1, state, mark, text: "e⁻", mass: 0, source: "e^-"};
    const atoms = {};
    let pos = 0;
    for (const part of src.split(/[·*.]/)) {
        const lead = part.match(/^\d+/);
        const k = lead ? parseInt(lead[0], 10) : 1;
        const body = lead ? part.slice(lead[0].length) : part;
        if (!body) return fail("Düstur yarımçıqdır", pos);
        const res = parseGroup(body, 0, "");
        if (res.error) return fail(res.error, pos + res.pos);
        for (const [sym, n] of Object.entries(res.atoms)) atoms[sym] = (atoms[sym] || 0) + n * k;
        pos += part.length + 1;
    }
    const clean = src + (charge ? "^" + (Math.abs(charge) > 1 ? Math.abs(charge) : "") + (charge > 0 ? "+" : "-") : "");
    return {ok: true, atoms, charge, state, mark, text: formulaText(clean), mass: molarMass(atoms), source: clean};
}

/** «2H2 + O2 = 2H2O» → sol/sağ tərəf. Sağ tərəf boş ola bilər (yalnız reagentlər yazılıb). */
export function parseEquation(source) {
    const raw = String(source ?? "").replace(/−|–/g, "-").trim();
    if (!raw) return fail("Tənliyi yazın, məsələn: Zn + HCl");
    const sides = raw.split(/\s*(?:<=>|⇌|↔|-+>|→|⟶|=>|=)\s*/);
    if (sides.length > 2) return fail("Tənlikdə yalnız bir ox (→ və ya =) ola bilər");
    const out = {ok: true, left: [], right: [], reversible: /<=>|⇌|↔/.test(raw), hasArrow: sides.length === 2};
    let offset = 0;
    for (const [index, side] of sides.entries()) {
        const list = index === 0 ? out.left : out.right;
        // «+» ayırıcıdır; yükün «+»-u («Fe^3+») ayırıcı sayılmır.
        const parts = side.split(/(?<!\^\d*)\+(?!\s*(?:\+|$))|\s\+\s/).map(s => s.trim()).filter(Boolean);
        for (const part of parts) {
            const m = part.match(/^(\d+)\s*(?=[A-Z([])/);
            const coef = m ? parseInt(m[1], 10) : 1;
            const f = parseFormula(m ? part.slice(m[0].length) : part);
            if (!f.ok) return fail(`${part}: ${f.error}`, offset + raw.indexOf(part, offset));
            list.push({...f, coef});
        }
        offset += side.length + 1;
    }
    if (!out.left.length) return fail("Reagentləri yazın, məsələn: Zn + HCl");
    return out;
}

/**
 * Əmsalları tarazlayır. left/right — parseFormula nəticələri (və ya {atoms, charge}).
 * @returns {{ok:true, coefs:number[]}|{ok:false, reason:"none"|"many"|"empty"}}
 */
export function balance(left, right) {
    const species = [...left, ...right];
    if (!left.length || !right.length) return {ok: false, reason: "empty"};
    const elements = [...new Set(species.flatMap(s => Object.keys(s.atoms)))];
    const rows = elements.map(el => species.map((s, i) => (s.atoms[el] || 0) * (i < left.length ? 1 : -1)));
    if (species.some(s => s.charge)) rows.push(species.map((s, i) => (s.charge || 0) * (i < left.length ? 1 : -1)));
    const n = species.length;
    // Kəsrlərlə Qauss: hər element [surət, məxrəc].
    const M = rows.map(r => r.map(v => [v, 1]));
    const red = ([a, b]) => { const g = gcd(a, b) * (b < 0 ? -1 : 1); return [a / g, b / g]; };
    const sub = (x, y) => red([x[0] * y[1] - y[0] * x[1], x[1] * y[1]]);
    const mul = (x, y) => red([x[0] * y[0], x[1] * y[1]]);
    const div = (x, y) => red([x[0] * y[1], x[1] * y[0]]);
    const pivots = [];
    let r = 0;
    for (let c = 0; c < n && r < M.length; c++) {
        const p = M.findIndex((row, i) => i >= r && row[c][0] !== 0);
        if (p < 0) continue;
        [M[r], M[p]] = [M[p], M[r]];
        const pv = M[r][c];
        M[r] = M[r].map(v => div(v, pv));
        for (let i = 0; i < M.length; i++) {
            if (i === r || M[i][c][0] === 0) continue;
            const f = M[i][c];
            M[i] = M[i].map((v, j) => sub(v, mul(f, M[r][j])));
        }
        pivots.push(c);
        r++;
    }
    const free = [...Array(n).keys()].filter(c => !pivots.includes(c));
    if (free.length === 0) return {ok: false, reason: "none"};
    if (free.length > 1) return {ok: false, reason: "many"};
    const f = free[0];
    const sol = Array(n).fill(null);
    sol[f] = [1, 1];
    pivots.forEach((c, i) => { sol[c] = red([-M[i][f][0], M[i][f][1]]); });
    const den = sol.reduce((l, [, d]) => l * d / gcd(l, d), 1);
    let ints = sol.map(([a, d]) => a * (den / d));
    const g = ints.reduce((x, y) => gcd(x, y), 0);
    ints = ints.map(v => v / g);
    if (ints.every(v => v < 0)) ints = ints.map(v => -v);
    if (ints.some(v => v <= 0)) return {ok: false, reason: "none"};
    return {ok: true, coefs: ints};
}

/** Verilmiş əmsallarla atom (və yük) sayı hər iki tərəfdə bərabərdirmi. */
export function isBalanced(left, right, coefs) {
    const total = {};
    [...left, ...right].forEach((s, i) => {
        const sign = (i < left.length ? 1 : -1) * (coefs ? coefs[i] : s.coef ?? 1);
        for (const [el, k] of Object.entries(s.atoms)) total[el] = (total[el] || 0) + k * sign;
        total["±"] = (total["±"] || 0) + (s.charge || 0) * sign;
    });
    return Object.values(total).every(v => v === 0);
}

/** «Zn + 2HCl → ZnCl₂ + H₂↑». terms: [{text, coef, mark?}]. */
export function equationText(left, right, {coefs, reversible = false} = {}) {
    const side = (list, shift) => list.map((s, i) => {
        const c = coefs ? coefs[shift + i] : s.coef ?? 1;
        return (c === 1 ? "" : c) + s.text + (s.mark || "");
    }).join(" + ");
    return `${side(left, 0)} ${reversible ? "⇌" : "→"} ${side(right, left.length)}`;
}
