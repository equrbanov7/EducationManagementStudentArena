// «İzlər danışır» — saf model: ayaqqabı → boy, tam addım → sürət (Alexander), əyləc izi → sürət, kəsişmələr → hadisələrin sırası.
export const G = 9.81;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function rngOf(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (rng, l) => l[Math.floor(rng() * l.length) % l.length], round = (v, s) => Math.round(v / s) * s;
export function shuffle(rng, list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ── ayaqqabı və boy ────────────────────────────────────────────────────────
export const SOLE_EXTRA = 1.5;                                               // sm: altlıq ayaqdan bu qədər uzundur
export const FOOT_RATIO = 0.15;                                              // ayağın uzunluğu boyun təxminən 15 %-i
export const HEIGHT_ERR = 5;                                                 // sm: insanların fərqindən gələn xəta
export const heightFrom = sole => (sole - SOLE_EXTRA) / FOOT_RATIO;
export const soleFrom = height => height * FOOT_RATIO + SOLE_EXTRA;
export const SOLES = ["ziqzaq", "halqalı", "zolaqlı"];

// ── addım və sürət: v = 0,25·√g·SL^1,67·h^−1,17 (Alexander, 1976) ───────────
export const hipOf = height => 0.53 * height;                                 // m → m
export const relStride = (SL, height) => SL / hipOf(height);
export const gaitSpeed = (SL, height) => 0.25 * Math.sqrt(G) * SL ** 1.67 * hipOf(height) ** -1.17;
/** Nisbi tam addım: 2,0-dan az yeriş, 2,9-dan çox qaçış, arası yortma. */
export const gaitOf = rel => (rel < 2 ? "walk" : rel > 2.9 ? "run" : "trot");

// ── təkərlər və əyləc ──────────────────────────────────────────────────────
export const TREADS = {zig: "ziqzaq naxış", block: "kərpic naxış"};
export const CARS = [{id: "compact", name: "Kompakt", track: 1.42, tread: "zig"}, {id: "sedan", name: "Sedan", track: 1.55, tread: "zig"}, {id: "van", name: "Miniven", track: 1.55, tread: "block"}, {id: "cargo", name: "Furqon", track: 1.68, tread: "block"}];
export const SURF = [{id: "dry", name: "Quru asfalt", mu: 0.75}, {id: "wet", name: "Yaş asfalt", mu: 0.5}, {id: "gravel", name: "Yaş çınqıl", mu: 0.4}, {id: "grass", name: "Yaş ot", mu: 0.25}];
export const MU = {asphalt: 0.5, gravel: 0.4};
/** Sürtünmə işi kinetik enerjiyə bərabərdir: v² = 2g(μ₁d₁ + μ₂d₂), m/s. parts: [[μ, d], …] */
export const skidSpeed = parts => Math.sqrt(2 * G * parts.reduce((s, [mu, d]) => s + mu * d, 0));

// ── həyətin planı (metr) və dörd iz ─────────────────────────────────────────
export const YARD = {w: 24, h: 12.4};
export const EVENTS = {A: "Piyada velosipedə yaxınlaşdı", B: "Velosiped sürülüb aparıldı", C: "Avtomobil kəskin əyləc etdi", D: "Bağban arxasınca qaçdı"};
export const ORDERS = [["A", "B", "C", "D"], ["A", "B", "D", "C"], ["A", "C", "B", "D"], ["C", "A", "B", "D"]];   // əvvəl piyada gəlir, sonra velosiped gedir, sonra qovurlar
const NODES = {A: [[23.9, 8], [17, 8.25], [12, 6.4], [6.4, 5.3], [3.7, 3.7]], B: [[4.3, 3.6], [5.2, 6.4], [8, 9], [14, 9.5], [24, 9.7]], C: [[24, 7.95], [12, 7.95], [0, 7.95]], D: [[10.4, 1.9], [10.2, 4.4], [11.2, 7.6], [15.4, 10.3], [20, 9], [24, 8.8]]};
/** Düyünlərdən hamar xətt (Catmull–Rom). */
export function smooth(nodes, n = 24) {
    const out = [];
    for (let i = 0; i < nodes.length - 1; i++) { const p = [nodes[i - 1] || nodes[i], nodes[i], nodes[i + 1], nodes[i + 2] || nodes[i + 1]]; for (let k = 0; k < n; k++) { const t = k / n, f = d => 0.5 * (2 * p[1][d] + (p[2][d] - p[0][d]) * t + (2 * p[0][d] - 5 * p[1][d] + 4 * p[2][d] - p[3][d]) * t * t + (3 * p[1][d] - p[0][d] - 3 * p[2][d] + p[3][d]) * t ** 3); out.push([f(0), f(1)]); } }
    out.push(nodes.at(-1)); return out;
}
export const PATHS = Object.fromEntries(Object.entries(NODES).map(([k, v]) => [k, smooth(v)]));
function crossOf(P, Q) {
    for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) {
        const [a, b] = P[i - 1], [c, d] = P[i], [e, f] = Q[j - 1], [g, h] = Q[j], den = (c - a) * (h - f) - (d - b) * (g - e); if (Math.abs(den) < 1e-9) continue;
        const t = ((e - a) * (h - f) - (f - b) * (g - e)) / den, u = ((e - a) * (d - b) - (f - b) * (c - a)) / den;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return {x: a + (c - a) * t, y: b + (d - b) * t, a1: Math.atan2(d - b, c - a), a2: Math.atan2(h - f, g - e)};
    }
    return null;
}
export const PAIRS = ["AB", "AC", "AD", "BC", "BD", "CD"];
/** Kəsişmə nöqtələri; avtomobilin yalnız bir təkər xətti (yuxarıdakı) götürülür. */
export function crossings(track) { const C = PATHS.C.map(([x, y]) => [x, y - track / 2]), way = {...PATHS, C}; return PAIRS.map(id => ({id, ...crossOf(way[id[0]], way[id[1]])})); }
/** Kəsişmədə üstdəki (sonrakı) iz. */
export const later = (pair, order) => (order.indexOf(pair[0]) > order.indexOf(pair[1]) ? pair[0] : pair[1]);
/** Baxılmış kəsişmələr sıranı birmənalı müəyyən edirmi? Qonşu hadisələrin hər cütü görünməlidir. */
export const proven = (order, seen) => order.slice(1).every((e, i) => seen.includes([order[i], e].sort().join("")));

// ── iş (variant) ───────────────────────────────────────────────────────────
const MEN = ["Rüfət", "Tural", "Elçin", "Kənan"], WOMEN = ["Səma", "Nigar", "Aysu", "Lalə"];
export function makeCase(seed) {
    const r = rngOf(Math.imul(seed, 2654435761) + 17), height = 160 + Math.floor(r() * 29), sole = round(soleFrom(height), 0.1), print = Math.floor(r() * 3), runner = 1.72;
    const walk = round(hipOf(height / 100) * (1.5 + r() * 0.3), 0.01), run = round(hipOf(runner) * (3.05 + r() * 0.35), 0.01), car = pick(r, CARS), d1 = round(3 + r() * 3, 0.1), d2 = round(2.4 + r() * 2, 0.1), order = pick(r, ORDERS);
    const other = (print + 1 + Math.floor(r() * 2)) % 3, far = height > 174 ? height - 14 - Math.floor(r() * 4) : height + 14 + Math.floor(r() * 4), far2 = far + (far > height ? 3 : -3), names = [shuffle(r, MEN), shuffle(r, WOMEN)];
    const people = shuffle(r, [{height: height + Math.round(r() * 4 - 2), sole: print, guilty: true}, {height: height + Math.round(r() * 4 - 2), sole: other}, {height: far, sole: print}, {height: far2, sole: 3 - print - other}]).map((p, i) => ({...p, name: names[i % 2][i], look: i}));
    return {seed, height, sole, print, tilt: (r() - 0.5) * 0.3, walk, run, runner, car, d1, d2, order, people};
}
export const speedOf = c => skidSpeed([[MU.asphalt, c.d1], [MU.gravel, c.d2]]);
export const guiltyOf = c => c.people.findIndex(p => p.sole === c.print && Math.abs(p.height - heightFrom(c.sole)) <= HEIGHT_ERR);

/** Sıra sayı: 1-ci, 3-cü, 6-cı, 9-cu, 10-cu, 40-cı, 100-cü. Son rəqəm həll edir, 0-la bitəndə onluq. */
export function nth(n) { const a = "ci ci ci cü cü ci cı ci ci cu".split(" "), t = " cu ci cu cı ci cı ci ci cı".split(" "); return `${n}-${n === 0 ? "cı" : n % 10 ? a[n % 10] : n % 100 ? t[(n % 100) / 10] : "cü"}`; }
