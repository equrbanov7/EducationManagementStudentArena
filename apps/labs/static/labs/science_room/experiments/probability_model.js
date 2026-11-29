// Riyaziyyat · Ehtimal təcrübəsi — riyazi model: kriptoqrafik təsadüfi ədədlər (crypto.getRandomValues,
// rədd-seçmə ilə qərəzsiz tam ədəd), aparatların elementar nəticələr fəzası (zər: 6ⁿ bərabər ehtimallı
// cütlük/üçlük, sikkə: 2ⁿ, fırfıra: sektor bucağı/360°, qab: rəngin sayı/ümumi say — qaytarmaqla çəkiliş),
// hadisələr və onların klassik ehtimalı P(A) = Σ p(ω), ω ∈ A — dəqiq kəsr kimi.
const buf = new Uint32Array(128);
let bi = buf.length;
function u32() {
    if (bi >= buf.length) { crypto.getRandomValues(buf); bi = 0; }
    return buf[bi++];
}
export const rng = {
    /** [0, n) aralığında qərəzsiz tam ədəd (modul qərəzi rədd-seçmə ilə aradan qaldırılır). */
    int(n) { const lim = Math.floor(4294967296 / n) * n; let x; do x = u32(); while (x >= lim); return x % n; },
    /** [0, 1) aralığında bərabər paylanmış ədəd. */
    float() { return u32() / 4294967296; },
};

export const SECTOR_COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b", "#a855f7", "#14b8a6"];
export const SECTOR_NAMES = ["Qırmızı", "Göy", "Yaşıl", "Sarı", "Bənövşəyi", "Firuzəyi"];
export const BALLS = [
    {name: "Qırmızı", color: "#dc2626"}, {name: "Göy", color: "#2563eb"},
    {name: "Yaşıl", color: "#16a34a"}, {name: "Sarı", color: "#eab308"},
];
export const KINDS = {dice: "zər", coins: "sikkə", spinner: "fırfıra", urn: "qab"};

export function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; }
export function fracText(num, den) {
    if (!den) return "—";
    if (num === 0) return "0";
    const g = gcd(num, den);
    return num === den ? "1" : `${num / g}/${den / g}`;
}

/** Aparatın nəticələr fəzası: size, p(i) = w(i)/den, cat(i) — histoqram sütunu, cats — sütun etiketləri. */
export function space(setup) {
    const k = setup.kind;
    if (k === "dice") {
        const n = setup.n, size = 6 ** n;
        const faces = i => Array.from({length: n}, (_, j) => Math.floor(i / 6 ** j) % 6 + 1);
        return {
            size, den: size, w: () => 1, faces,
            cat: i => faces(i).reduce((a, b) => a + b, 0) - n,
            cats: Array.from({length: 5 * n + 1}, (_, j) => ({label: String(j + n)})),
            axis: n === 1 ? "Düşən xal" : "Xalların cəmi",
            text: i => (n === 1 ? String(faces(i)[0]) : `${faces(i).join(" + ")} = ${faces(i).reduce((a, b) => a + b, 0)}`),
        };
    }
    if (k === "coins") {
        const n = setup.n, size = 2 ** n;
        const faces = i => Array.from({length: n}, (_, j) => (i >> j) & 1);   // 1 = gerb
        const heads = i => faces(i).reduce((a, b) => a + b, 0);
        return {
            size, den: size, w: () => 1, faces,
            cat: i => (n === 1 ? 1 - heads(i) : heads(i)),
            cats: n === 1 ? [{label: "Gerb"}, {label: "Rəqəm"}] : Array.from({length: n + 1}, (_, j) => ({label: String(j)})),
            axis: n === 1 ? "Üz" : "Gerb sayı",
            text: i => faces(i).map(f => (f ? "Gerb" : "Rəqəm")).join(", "),
        };
    }
    if (k === "spinner") {
        const s = setup.sectors;
        return {
            size: s.length, den: 360, w: i => s[i], cat: i => i,
            cats: s.map((d, i) => ({label: SECTOR_NAMES[i], color: SECTOR_COLORS[i]})),
            axis: "Sektor", text: i => SECTOR_NAMES[i],
        };
    }
    const u = setup.urn, total = u.reduce((a, b) => a + b, 0);
    return {
        size: u.length, den: total, w: i => u[i], cat: i => i,
        cats: BALLS.map(b => ({label: b.name, color: b.color})),
        axis: "Kürənin rəngi", text: i => `${BALLS[i].name} kürə`,
    };
}

/** Bir sınaq: nəticənin indeksi (fəzadakı ω). */
export function sample(setup) {
    if (setup.kind === "dice") return rng.int(6 ** setup.n);
    if (setup.kind === "coins") return rng.int(2 ** setup.n);
    if (setup.kind === "spinner") return sectorAt(setup.sectors, rng.float() * 360);
    const u = setup.urn, total = u.reduce((a, b) => a + b, 0);
    let r = rng.int(total);
    for (let i = 0; i < u.length; i++) { if (r < u[i]) return i; r -= u[i]; }
    return 0;
}
export function sectorAt(sectors, deg) {
    let c = 0;
    for (let i = 0; i < sectors.length; i++) { c += sectors[i]; if (deg < c) return i; }
    return sectors.length - 1;
}

// ── hadisələr ────────────────────────────────────────────────────────────
export function eventOptions(setup) {
    const n = setup.n;
    if (setup.kind === "dice") return [
        {value: "sumEq", label: n === 1 ? "Xal = s" : "Cəm = s"},
        {value: "sumGe", label: n === 1 ? "Xal ≥ s" : "Cəm ≥ s"},
        {value: "even", label: n === 1 ? "Cüt ədəd" : "Cəm cütdür"},
        {value: "six", label: n === 1 ? "6 düşür" : "Ən azı bir 6"},
        ...(n > 1 ? [{value: "same", label: "Hamısı eyni"}] : []),
    ];
    if (setup.kind === "coins") return n === 1
        ? [{value: "head", label: "Gerb"}, {value: "tail", label: "Rəqəm"}]
        : [{value: "headsEq", label: "Gerb sayı = s"}, {value: "anyHead", label: "Ən azı bir gerb"}, {value: "same", label: "Hamısı eyni"}];
    if (setup.kind === "spinner") return setup.sectors.map((d, i) => ({value: "c" + i, label: SECTOR_NAMES[i], color: SECTOR_COLORS[i]}));
    return BALLS.map((b, i) => ({value: "c" + i, label: `${b.name} kürə`, color: b.color}));
}
export function eventParam(setup, id) {
    if (setup.kind === "dice" && (id === "sumEq" || id === "sumGe")) return {min: setup.n, max: 6 * setup.n};
    if (setup.kind === "coins" && id === "headsEq") return {min: 0, max: setup.n};
    return null;
}
/** Hadisəni aparata uyğunlaşdır (aparat dəyişəndə). */
export function fixEvent(setup, ev) {
    const opts = eventOptions(setup);
    const id = opts.some(o => o.value === ev.id) ? ev.id : opts[0].value;
    const p = eventParam(setup, id);
    let s = Number(ev.s);
    if (p) s = Number.isFinite(s) ? Math.min(p.max, Math.max(p.min, Math.round(s))) : Math.round((p.min + p.max) / 2);
    return {id, s};
}
export function predicate(setup, ev, sp = space(setup)) {
    const {id, s} = ev;
    if (setup.kind === "dice") {
        const sum = i => sp.faces(i).reduce((a, b) => a + b, 0);
        return {
            sumEq: i => sum(i) === s, sumGe: i => sum(i) >= s, even: i => sum(i) % 2 === 0,
            six: i => sp.faces(i).includes(6), same: i => new Set(sp.faces(i)).size === 1,
        }[id] || (() => false);
    }
    if (setup.kind === "coins") {
        const h = i => sp.faces(i).reduce((a, b) => a + b, 0);
        return {head: i => h(i) === 1, tail: i => h(i) === 0, headsEq: i => h(i) === s,
            anyHead: i => h(i) > 0, same: i => h(i) === 0 || h(i) === setup.n}[id] || (() => false);
    }
    const c = Number(id.slice(1));
    return i => i === c;
}
export function eventLabel(setup, ev) {
    const o = eventOptions(setup).find(x => x.value === ev.id);
    return o ? o.label.replace(/ s$/, " " + ev.s) : "—";
}
/** Nəzəri ehtimal: {num, den, p}. */
export function theory(setup, ev) {
    const sp = space(setup), pr = predicate(setup, ev, sp);
    let num = 0;
    for (let i = 0; i < sp.size; i++) if (pr(i)) num += sp.w(i);
    return {num, den: sp.den, p: sp.den ? num / sp.den : 0};
}
/** Hər histoqram sütununun nəzəri ehtimalı və sütunun hadisəyə tam daxil olub-olmaması. */
export function catTheory(setup, ev) {
    const sp = space(setup), pr = predicate(setup, ev, sp);
    const p = sp.cats.map(() => 0), all = sp.cats.map(() => true), any = sp.cats.map(() => false);
    for (let i = 0; i < sp.size; i++) {
        const c = sp.cat(i), w = sp.w(i) / sp.den;
        if (w <= 0) continue;
        p[c] += w;
        if (pr(i)) any[c] = true; else all[c] = false;
    }
    return {p, fav: sp.cats.map((_, c) => any[c] && all[c])};
}
export function setupLabel(setup) {
    if (setup.kind === "dice") return `${setup.n} zər`;
    if (setup.kind === "coins") return `${setup.n} sikkə`;
    if (setup.kind === "spinner") return `Fırfıra (${setup.sectors.length} sektor)`;
    return `Qab (${setup.urn.join("-")})`;
}
/** Nəticə ardıcıllığını mətnə sıxışdır (save üçün): hər nəticə bir simvol. */
export const encode = seq => String.fromCharCode(...seq.map(i => 48 + i));
export const decode = s => (typeof s === "string" ? Array.from(s, ch => ch.charCodeAt(0) - 48) : []);
