// Naxış · model: simmetriya əməlləri (affin matris [a,b,c,d,e,f]: x' = ax + cy + e, y' = bx + dy + f), qrupların qurulması,
// çəkilmiş naxışın QRUPUNUN ÖLÇÜLMƏSİ (nöqtələri əməllərlə üst-üstə salaraq) və sınaq üçün naxış. Kətan yoxdur.
export const TAU = Math.PI * 2, H3 = Math.sqrt(3) / 2, EPS = 0.012;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);
export const I = [1, 0, 0, 1, 0, 0];
export const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
export const app = (A, x, y) => [A[0] * x + A[2] * y + A[4], A[1] * x + A[3] * y + A[5]];
export const rot = (deg, x = 0, y = 0) => { const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]; };
/** Güzgü: ox (x,y) nöqtəsindən deg bucağı ilə keçir. */
export const mir = (deg, x = 0, y = 0) => { const t = 2 * deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [c, s, s, -c, x - c * x - s * y, y - s * x + c * y]; };
export const shift = (x, y) => [1, 0, 0, 1, x, y];
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

// ── qruplar ──────────────────────────────────────────────────────────────
export function rosette(n, mirror) { const out = []; for (let k = 0; k < n; k++) out.push(rot(360 * k / n)); if (mirror) for (let k = 0; k < n; k++) out.push(mir(90 + 180 * k / n)); return out; }
const MX = mir(90), MY = mir(0), R2 = rot(180), half = shift(0.5, 0);
export const FRIEZE = {p1: [I], p11g: [I, mul(half, MY)], p1m1: [I, MX], p2: [I, R2], p2mg: [I, R2, mul(half, MY), mul(half, MX)], p11m: [I, MY], p2mm: [I, R2, MX, MY]};
export const FRIEZE_TEXT = {p1: "yalnız sürüşmə", p11g: "sürüşən güzgü", p1m1: "şaquli güzgü", p2: "180° dönmə", p2mg: "dönmə, şaquli və sürüşən güzgü", p11m: "üfüqi güzgü", p2mm: "dönmə, iki güzgü"};
const SQ = [[1, 0], [0, 1]], HX = [[1, 0], [0.5, H3]], C = shift(0.5, 0.5);
const GEN = {
    p1: [SQ], p2: [SQ, R2], pm: [SQ, MX], pg: [SQ, mul(shift(0, 0.5), MX)], cm: [SQ, MX, C], pmm: [SQ, MX, MY], pmg: [SQ, R2, mul(half, MX)], pgg: [SQ, R2, mul(C, MY)], cmm: [SQ, MX, MY, C],
    p4: [SQ, rot(90)], p4m: [SQ, rot(90), MX], p4g: [SQ, rot(90), mul(C, MX)], p3: [HX, rot(120)], p3m1: [HX, rot(120), MX], p31m: [HX, rot(120), MY], p6: [HX, rot(60)], p6m: [HX, rot(60), MX],
};
export const WALL = Object.keys(GEN);
export const WALL_TEXT = {p1: "yalnız sürüşmə", p2: "180° dönmə", pm: "bir istiqamətdə güzgü", pg: "sürüşən güzgü", cm: "güzgü və arada sürüşən güzgü", pmm: "iki istiqamətdə güzgü, 180°", pmg: "güzgü, sürüşən güzgü, 180°", pgg: "iki sürüşən güzgü, 180°", cmm: "iki güzgü, arada 180° mərkəzlər", p4: "90° dönmə, güzgü yoxdur", p4m: "90° dönmə, dörd güzgü", p4g: "90° dönmə, mərkəzdən kənar güzgü", p3: "120° dönmə", p3m1: "120° dönmə, mərkəzlər güzgüdə", p31m: "120° dönmə, bəzi mərkəzlər güzgüdən kənar", p6: "60° dönmə, güzgü yoxdur", p6m: "60° dönmə, altı güzgü"};
/** Vektorun qəfəsdəki kəsr koordinatları. */
const inv = lat => { const [a, b] = lat, d = a[0] * b[1] - a[1] * b[0]; return (x, y) => [(x * b[1] - y * b[0]) / d, (y * a[0] - x * a[1]) / d]; };
const frac = v => { const f = v - Math.floor(v + 1e-7); return f < 0 ? 0 : f; };
const same = (A, B) => A.every((v, i) => Math.abs(v - B[i]) < 1e-5);
function fold(A, lat) { const [u, v] = inv(lat)(A[4], A[5]), p = frac(u), q = frac(v); return [A[0], A[1], A[2], A[3], p * lat[0][0] + q * lat[1][0], p * lat[0][1] + q * lat[1][1]]; }
/** Generatorlardan bütün əməllər (bir xanaya qədər): qrup bağlanana kimi vurulur. */
export function wall(name) {
    const [lat, ...gens] = GEN[name], ops = [I]; for (let i = 0; i < ops.length; i++) for (const G of gens) { const M = fold(mul(G, ops[i]), lat); if (!ops.some(o => same(o, M)) && ops.length < 32) ops.push(M); }
    return {lat, ops};
}

// ── motivlər: qırıq xətlər (y aşağı), ölçü ≈ 1 ──────────────────────────
const poly = (n, r, a0 = 0, r2 = r) => Array.from({length: n}, (_, i) => { const a = a0 + i / n * TAU, q = i % 2 ? r2 : r; return [Math.cos(a) * q, Math.sin(a) * q]; });
function buta(k) {   // gövdəsi yumru, ucu yana əyilən damcı: onurğa əyrisi boyunca daralan qalınlıq
    const L = [], R = [], n = 14, B = (t, a, b, c, d) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
    for (let i = 0; i <= n; i++) { const t = i / n, x = B(t, 0, -0.16, -0.1, 0.27), y = B(t, 0.17, -0.12, -0.52, -0.4), dx = B(t + 0.01, 0, -0.16, -0.1, 0.27) - x, dy = B(t + 0.01, 0.17, -0.12, -0.52, -0.4) - y, l = Math.hypot(dx, dy), r = 0.31 * (1 - t) ** 0.85; L.push([x + dy / l * r, y - dx / l * r]); R.push([x - dy / l * r, y + dx / l * r]); }
    const a0 = Math.atan2(R[0][1] - 0.17, R[0][0]), arc = Array.from({length: 9}, (_, i) => { const a = a0 + (i + 1) / 10 * Math.PI; return [Math.cos(a) * 0.31, 0.17 + Math.sin(a) * 0.31]; }); const all = [...L, ...R.reverse(), ...arc]; return k === 1 ? all : all.map(([x, y]) => [x * k + 0.0, 0.17 + (y - 0.17) * k]);
}
const horn = s => Array.from({length: 17}, (_, i) => { const t = i / 16, a = -Math.PI / 2 + t * 4.6, r = 0.2 * (1 - 0.72 * t); return [s * (0.21 - Math.cos(a + Math.PI / 2 + 1.57) * r * 0 + Math.cos(a) * r), -0.12 + Math.sin(a) * r]; });
export const STAMPS = {
    buta: {name: "Buta", polys: [{fill: 1, pts: buta(1)}, {fill: 2, pts: buta(0.66)}, {fill: 1, pts: poly(10, 0.09).map(([x, y]) => [x, y + 0.17])}]},
    romb: {name: "Romb", polys: [{fill: 1, pts: [[0, -0.5], [0.34, 0], [0, 0.5], [-0.34, 0]]}, {fill: 2, pts: [[0, -0.31], [0.21, 0], [0, 0.31], [-0.21, 0]]}, {fill: 1, pts: [[0, -0.14], [0.095, 0], [0, 0.14], [-0.095, 0]]}]},
    hook: {name: "Qarmaq", polys: [{fill: 1, pts: [[-0.4, 0.42], [-0.4, -0.42], [0.4, -0.42], [0.4, 0.14], [-0.08, 0.14], [-0.08, -0.12], [0.1, -0.12], [0.1, -0.02], [0.24, -0.02], [0.24, -0.26], [-0.24, -0.26], [-0.24, 0.42]]}]},
    horn: {name: "Qoç buynuzu", polys: [{line: 1, pts: horn(1)}, {line: 1, pts: horn(-1)}, {line: 1, pts: [[-0.21, -0.32], [0, -0.1], [0.21, -0.32]]}, {line: 1, pts: [[0, -0.1], [0, 0.46]]}]},
    star: {name: "Ulduz", polys: [{fill: 1, pts: poly(16, 0.48, 0, 0.27)}, {fill: 2, pts: poly(8, 0.15)}]},
    bird: {name: "Quş", polys: [{fill: 1, pts: [[-0.5, -0.2], [-0.3, -0.42], [-0.16, -0.34], [-0.1, -0.04], [0.2, -0.04], [0.5, -0.36], [0.44, 0.1], [0.18, 0.26], [0.06, 0.26], [0.06, 0.46], [-0.04, 0.46], [-0.04, 0.26], [-0.2, 0.2], [-0.3, 0.0], [-0.3, -0.2]]}, {fill: 2, pts: [[-0.29, -0.33], [-0.23, -0.33], [-0.23, -0.27], [-0.29, -0.27]]}]},
};
/** Element → çoxbucaqlılar. Ştamp: {k, x, y, r (radian), s, c}; xətt: {k: "pen", p: [[x,y]…], c}. */
export function shape(e) {
    if (e.k === "pen") return [{line: 1, pts: e.p, c: e.c, w: e.w ?? 0.035}];
    const c = Math.cos(e.r) * e.s, s = Math.sin(e.r) * e.s; return STAMPS[e.k].polys.map(q => ({...q, c: e.c, w: 0.09 * e.s, pts: q.pts.map(([x, y]) => [e.x + c * x - s * y, e.y + s * x + c * y])}));
}
/** Xətti n bərabər parçaya bölür (hər iki ucdan eyni nöqtələr alınır — simmetriya itmir). */
export function resample(p, n = 20) {
    const L = [0]; for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); const T = L.at(-1); if (T < 1e-9) return [p[0].slice(), p[0].slice()];
    const out = []; for (let k = 0, j = 1; k <= n; k++) { const d = T * k / n; while (j < p.length - 1 && L[j] < d) j++; const u = (d - L[j - 1]) / Math.max(1e-12, L[j] - L[j - 1]); out.push([p[j - 1][0] + (p[j][0] - p[j - 1][0]) * u, p[j - 1][1] + (p[j][1] - p[j - 1][1]) * u]); } return out;
}
/** Ulduz {n/k}: uc bucağı 180°(1 − 2k/n), ayrı-ayrı xətlərin sayı ƏBOB(n, k). */
export const star = (n, k) => ({tip: 180 * (1 - 2 * k / n), parts: gcd(n, k)});
export function starLines(n, k, r) { const g = gcd(n, k), out = []; for (let q = 0; q < g; q++) { const p = []; for (let i = 0; i <= n / g; i++) { const a = -Math.PI / 2 + (q + i * k) / n * TAU; p.push([Math.cos(a) * r, Math.sin(a) * r]); } out.push(p); } return out; }

// ── qrupun ölçülməsi ────────────────────────────────────────────────────
/** Elementlərin bütün surətlərinin nöqtələri (bir xanaya qədər). Tip: rəng + forma, yəni rəng də simmetriyaya daxildir. */
export function cloud(els, ops, extra = []) { const out = []; for (const e of els) for (const q of shape(e)) for (const O of ops) for (const [x, y] of q.pts) { const [X, Y] = app(O, x, y); out.push({x: X, y: Y, t: `${q.c}${q.fill || ""}${q.line ? "l" : ""}${e.k}`}); } for (const p of extra) for (const [x, y] of p) out.push({x, y, t: "star"}); return out; }
function indexer(pts, lat, eps) {
    const N = 40, map = new Map(), key = (i, j, t) => i + ":" + j + ":" + t, f = lat.length === 2 ? inv(lat) : lat.length === 1 ? (x, y) => [x / lat[0][0], y] : (x, y) => [x, y], wx = lat.length > 0, wy = lat.length === 2;
    const cell = (u, v) => [wx ? ((Math.floor(frac(u) * N) % N) + N) % N : Math.floor(u * N), wy ? ((Math.floor(frac(v) * N) % N) + N) % N : Math.floor(v * N)], uniq = [];
    const near = (p, q) => { let [u, v] = f(p.x - q.x, p.y - q.y); if (wx) u -= Math.round(u); if (wy) v -= Math.round(v); return lat.length === 2 ? Math.hypot(u * lat[0][0] + v * lat[1][0], u * lat[0][1] + v * lat[1][1]) < eps : lat.length === 1 ? Math.hypot(u * lat[0][0], v) < eps : Math.hypot(u, v) < eps; };
    const has = (x, y, t, e = near) => { const [u, v] = f(x, y), [i, j] = cell(u, v); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = map.get(key(wx ? (i + a + N) % N : i + a, wy ? (j + b + N) % N : j + b, t)); if (l) for (const q of l) if (e({x, y}, q)) return true; } return false; };
    for (const p of pts) if (!has(p.x, p.y, p.t, (a, b) => { let [u, v] = f(a.x - b.x, a.y - b.y); if (wx) u -= Math.round(u); if (wy) v -= Math.round(v); return Math.abs(u) + Math.abs(v) < 1e-4; })) { const [i, j] = cell(...f(p.x, p.y)), k = key(i, j, p.t); (map.get(k) ?? map.set(k, []).get(k)).push(p); uniq.push(p); }
    return {uniq, has};
}
const matches = (A, ix) => ix.uniq.every(p => ix.has(...app(A, p.x, p.y), p.t));
/** Əməl naxışı nə qədər öz üstünə salır: 0…1 (kalka üçün). */
export function overlap(A, pts, lat, eps = 0.03) { const ix = indexer(pts, lat, eps); if (!ix.uniq.length) return 0; return ix.uniq.filter(p => ix.has(...app(A, p.x, p.y), p.t)).length / ix.uniq.length; }
function rarest(uniq) { const by = {}; for (const p of uniq) (by[p.t] ??= []).push(p); return Object.values(by).sort((a, b) => a.length - b.length)[0]; }

export function detectRosette(pts, eps = EPS) {
    const ix = indexer(pts, [], eps); if (!ix.uniq.length) return {group: null}; let n = 1; for (let k = 48; k > 1; k--) if (matches(rot(360 / k), ix)) { n = k; break; }
    const cand = rarest(ix.uniq.filter(p => Math.hypot(p.x, p.y) > 0.05)) || [], p0 = cand[0]; let axis = null; if (p0) for (const q of cand) { if (Math.abs(Math.hypot(q.x, q.y) - Math.hypot(p0.x, p0.y)) > eps) continue; const a = (Math.atan2(p0.y, p0.x) + Math.atan2(q.y, q.x)) / 2 * 180 / Math.PI; if (matches(mir(a), ix)) { axis = a; break; } }
    return {group: (axis == null ? "C" : "D") + n, order: n, mirrors: axis == null ? 0 : n, axis};
}
export function detectFrieze(pts, eps = EPS) {
    const ix0 = indexer(pts, [[1, 0]], eps); if (!ix0.uniq.length) return {group: null}; const c0 = rarest(ix0.uniq); let period = 1; for (const q of c0) { const d = frac(q.x - c0[0].x); if (d > 0.02 && d < period - 1e-6 && Math.abs(1 / d - Math.round(1 / d)) < 0.02 && matches(shift(d, 0), ix0)) period = 1 / Math.round(1 / d); }
    const lat = [[period, 0]], ix = indexer(pts, lat, eps), c = rarest(ix.uniq), p = c[0], try_ = R => { for (const q of c) { const [x] = app(R, p.x, p.y), A = mul(shift(q.x - x, 0), R); if (matches(A, ix)) return A; } return null; };
    const mid = yMid(ix.uniq), hor = mir(0, 0, mid), h = matches(hor, ix) ? hor : null, g = !h && matches(mul(shift(period / 2, 0), hor), ix) ? mul(shift(period / 2, 0), hor) : null, v = try_(MX), r = try_(rot(180, 0, mid));
    return {group: r ? (h ? "p2mm" : v ? "p2mg" : "p2") : h ? "p11m" : g ? "p11g" : v ? "p1m1" : "p1", period, mid, rot: r, v, h, g, ops: [I, r, v, h, g].filter(Boolean), lat};
}
const yMid = u => { let a = Infinity, b = -Infinity; for (const p of u) { a = Math.min(a, p.y); b = Math.max(b, p.y); } return (a + b) / 2; };
/** Müstəvi naxışı: əvvəl əsl (ən kiçik) qəfəs, sonra dönmə və güzgülər; ad 17 qrupun seçmə sxemi ilə verilir. */
export function detectWall(pts, lat0, eps = EPS) {
    let ix = indexer(pts, lat0, eps); if (!ix.uniq.length) return {group: null}; let c = rarest(ix.uniq), p = c[0];
    const T = c.map(q => shift(q.x - p.x, q.y - p.y)).filter(A => matches(A, ix)), all = []; for (const t of T) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const v = [t[4] + i * lat0[0][0] + j * lat0[1][0], t[5] + i * lat0[0][1] + j * lat0[1][1]]; if (Math.hypot(...v) > 0.03) all.push(v); }
    all.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)); const area = Math.abs(lat0[0][0] * lat0[1][1] - lat0[0][1] * lat0[1][0]) / T.length, a = all[0], b = all.find(v => Math.abs(Math.abs(a[0] * v[1] - a[1] * v[0]) - area) < area * 0.08); const lat = b ? [a, b] : lat0;
    ix = indexer(pts, lat, eps); c = rarest(ix.uniq); p = c[0]; const F = inv(lat), whole = v => F(...v).every(q => Math.abs(q - Math.round(q)) < 0.04), keeps = R => lat.every(v => whole(app(R, ...v))), ops = [];
    const find = R => { if (!keeps(R)) return []; const [x, y] = app(R, p.x, p.y); return c.map(q => mul(shift(q.x - x, q.y - y), R)).filter(A => matches(A, ix)); };
    let n = 1; for (const k of [6, 4, 3, 2]) if (find(rot(360 / k)).length) { n = k; break; } if (n > 1) for (let k = 0; k < n; k++) ops.push(...find(rot(360 * k / n))); else ops.push(I);
    const dirs = []; for (let d = 0; d < 180; d += 15) for (const A of find(mir(d))) { const u = [Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180)], along = v => v[0] * u[0] + v[1] * u[1], L = []; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) L.push([i * lat[0][0] + j * lat[1][0], i * lat[0][1] + j * lat[1][1]]);
        const tol = 0.03, pure = L.some(v => Math.abs(along([A[4] + v[0], A[5] + v[1]])) < tol), step = Math.min(...L.filter(v => Math.hypot(...v) > 0.03 && Math.abs(v[0] * u[1] - v[1] * u[0]) < tol).map(v => Math.abs(along(v)))), centred = L.some(v => { const k = along(v) / step; return Math.abs(k - Math.round(k)) > 0.1; }); ops.push(A); dirs.push({d, pure, centred, step}); }
    const m = dirs.filter(d => d.pure), mirrors = new Set(m.map(d => d.d)).size, glide = dirs.some(d => !d.pure || d.centred), cen = m.some(d => d.centred), perp = m.some(d => { const s = Math.atan2(lat[0][1], lat[0][0]) * 180 / Math.PI, q = (((d.d - s) % 60) + 60) % 60; return Math.abs(q - 30) < 5; });
    const group = n === 6 ? (mirrors ? "p6m" : "p6") : n === 4 ? (mirrors >= 4 ? "p4m" : mirrors ? "p4g" : "p4") : n === 3 ? (mirrors ? (perp ? "p3m1" : "p31m") : "p3") : n === 2 ? (mirrors >= 2 ? (cen ? "cmm" : "pmm") : mirrors ? "pmg" : glide ? "pgg" : "p2") : mirrors ? (cen ? "cm" : "pm") : glide ? "pg" : "p1";
    return {group, order: n, mirrors, glide, ops, lat, area};
}
/** Əməllərdən həndəsi elementlər: dönmə mərkəzləri, güzgü və sürüşən güzgü oxları (|x|,|y| ≤ ext pəncərəsində). */
export function elements(ops, lat, x0, y0, x1, y1) {
    const cen = new Map(), mirr = new Map(), gl = new Map(), R = lat.length === 2 ? 9 : lat.length ? 12 : 0, put = (m, k, v) => { if (!m.has(k)) m.set(k, v); };
    for (const A of ops) for (let i = -R; i <= R; i++) for (let j = lat.length === 2 ? -R : 0; j <= (lat.length === 2 ? R : 0); j++) {
        const e = A[4] + (lat[0] ? i * lat[0][0] : 0) + (lat[1] ? j * lat[1][0] : 0), f = A[5] + (lat[0] ? i * lat[0][1] : 0) + (lat[1] ? j * lat[1][1] : 0), det = A[0] * A[3] - A[1] * A[2];
        if (det > 0) { const D = (1 - A[0]) * (1 - A[3]) - A[1] * A[2]; if (Math.abs(D) < 1e-6) continue; const x = ((1 - A[3]) * e + A[2] * f) / D, y = (A[1] * e + (1 - A[0]) * f) / D; if (x < x0 || x > x1 || y < y0 || y > y1) continue; const n = Math.round(TAU / Math.abs(Math.atan2(A[1], A[0]))), k = Math.round(x * 200) + ":" + Math.round(y * 200); if (n > (cen.get(k)?.n ?? 0)) cen.set(k, {x, y, n}); }
        else { let a = Math.atan2(A[1], A[0]) / 2; if (a < 1e-6 - Math.PI / 2) a += Math.PI; const u = [Math.cos(a), Math.sin(a)], g = e * u[0] + f * u[1], off = (-e * u[1] + f * u[0]) / 2, k = Math.round(a * 180 / Math.PI) + ":" + Math.round(off * 200), v = {a, x: -off * u[1], y: off * u[0]}; if (Math.abs(g) < 0.02) put(mirr, k, v); else put(gl, k, v); }
    }
    for (const k of mirr.keys()) gl.delete(k); return {centers: [...cen.values()], mirrors: [...mirr.values()], glides: [...gl.values()]};
}

// ── «Tap» sınağı ─────────────────────────────────────────────────────────
export function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const ASYM = ["buta", "hook", "bird"];
/** Toxumdan (seed) asılı naxış: qrup əvvəl seçilir, motiv qoyulur və cavab mütləq ölçmə ilə təsdiqlənir. */
export function quiz(kind, seed) {
    const r = rng(seed * 7919 + (kind === "wall" ? 5 : 1)); for (let i = 0; i < 9; i++) r(); const names = kind === "wall" ? ["p1", "p2", "pg", "pm", "pmm", "pgg", "p4", "p4m", "p3", "p6"] : Object.keys(FRIEZE);
    for (let guard = 0; guard < 40; guard++) {
        const name = names[Math.floor(r() * names.length)], w = kind === "wall" ? wall(name) : {lat: [[1, 0]], ops: FRIEZE[name]}, k = w.ops.length, els = [0, 1].map(i => ({k: i ? ["romb", ...ASYM][Math.floor(r() * 4)] : ASYM[Math.floor(r() * 3)], x: kind === "wall" ? 0.12 + r() * 0.3 : 0.08 + r() * 0.34, y: kind === "wall" ? 0.1 + r() * 0.3 : (i ? 0.1 : 0.2) + r() * 0.1, r: r() * TAU, s: (i ? 0.16 : 0.27) * (kind === "wall" && k > 4 ? 0.72 : 1), c: i ? 2 : 0}));
        if (Math.hypot(els[0].x - els[1].x, els[0].y - els[1].y) < 0.16) continue; const pts = cloud(els, w.ops), res = kind === "wall" ? detectWall(pts, w.lat) : detectFrieze(pts); if (res.group !== name) continue;
        const pool = names.filter(n => n !== name), opts = kind === "wall" ? [name] : names.slice(); while (kind === "wall" && opts.length < 6) opts.push(pool.splice(Math.floor(r() * pool.length), 1)[0]); if (kind === "wall") opts.sort((a, b) => names.indexOf(a) - names.indexOf(b));
        return {kind, seed, name, els, ...w, pts, options: opts};
    }
    return null;
}
