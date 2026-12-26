// Parça və divar kağızı · model: bir plitə, üç təkrar növü, tikiş, zolaqlanma, rəng yolu və rulonun kəsilməsi.
// Motivin yeri plitənin payı ilə (0…1), ölçüsü u = √(en · hündürlük) vahidi ilə saxlanır; plitənin ölçüsü sm-dir.
export const TAU = Math.PI * 2, N = 48, MAX = 24;
export const TYPES = {straight: "Düz", brick: "Kərpic", half: "Yarım addım"};
export const LIMIT = {w: [12, 60], h: [20, 110], s: [0.08, 0.7]};
export const GOAL = {seam: 1, cross: 3, motifs: 7, cover: [25, 45], band: 15, drop: 1.6, dL: 25, ground: 40, waste: 10, kinds: 3};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);
export const mod = (v, m = 1) => { const r = ((v % m) + m) % m; return m - r < 1e-9 ? 0 : r; };

// ── motivlər: yerli koordinatda çoxbucaqlı, uzunluğu təxminən 1 ─────────
const ring = (n, f) => Array.from({length: n}, (_, i) => f((i / n) * TAU));
const leaf = [...Array.from({length: 13}, (_, i) => { const t = i / 12; return [Math.sin(t * Math.PI) * 0.23 * (1.25 - 0.5 * t), 0.5 - t]; }),
    ...Array.from({length: 11}, (_, i) => { const t = 1 - (i + 1) / 12; return [-Math.sin(t * Math.PI) * 0.23 * (1.25 - 0.5 * t), 0.5 - t]; })];
export const SHAPES = {
    leaf: {name: "Yarpaq", poly: leaf},
    flower: {name: "Gül", poly: ring(60, a => { const r = 0.36 + 0.14 * Math.cos(6 * a); return [Math.sin(a) * r, -Math.cos(a) * r]; })},
    romb: {name: "Romb", poly: [[0, -0.5], [0.33, 0], [0, 0.5], [-0.33, 0]]},
    tri: {name: "Üçbucaq", poly: [[0, -0.5], [0.45, 0.32], [-0.45, 0.32]]},
    dot: {name: "Dairə", poly: ring(28, a => [Math.sin(a) * 0.4, -Math.cos(a) * 0.4])},
};
export const KINDS = [...Object.keys(SHAPES), "pen"], PEN_W = 0.13;
export const kindName = k => (k === "pen" ? "Qələm" : SHAPES[k].name);

function inPoly(poly, x, y) {
    let on = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
    }
    return on;
}
function nearLine(pts, x, y, r) {
    for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, q = dx * dx + dy * dy;
        const t = q ? clamp(((x - ax) * dx + (y - ay) * dy) / q, 0, 1) : 0;
        if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= r) return true;
    }
    return false;
}
/** Motiv (dx, dy) nöqtəsini örtürmü; dx, dy — motivin mərkəzindən, u vahidi ilə. pad — barmaq üçün ehtiyat. */
export function covers(m, dx, dy, pad = 0) {
    const s = m.s + pad, c = Math.cos(m.r), k = Math.sin(m.r), x = (dx * c + dy * k) / s, y = (-dx * k + dy * c) / s;
    if (Math.abs(x) > 0.6 || Math.abs(y) > 0.6) return false;
    return m.k === "pen" ? nearLine(m.p, x, y, PEN_W / 2) : inPoly(SHAPES[m.k].poly, x, y);
}
const outline = m => { const c = Math.cos(m.r) * m.s, k = Math.sin(m.r) * m.s; return (m.k === "pen" ? m.p : SHAPES[m.k].poly).map(([x, y]) => [x * c - y * k, x * k + y * c]); };
/** Qələm cizgisini yerli vahidə gətirir: {p, x, y, s}. pts — u vahidi ilə. */
export function normalizePen(pts) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const s = Math.max(x1 - x0, y1 - y0), step = Math.max(1, Math.ceil(pts.length / 24)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (!(s > 0.04)) return null;
    const p = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map(q => [+((q[0] - cx) / s).toFixed(3), +((q[1] - cy) / s).toFixed(3)]);
    return {p, x: cx, y: cy, s: clamp(s, ...LIMIT.s)};
}

// ── təkrar şəbəkəsi (plitə payı ilə) ────────────────────────────────────
export const lattice = type => (type === "half" ? [[1, 0.5], [0, 1]] : type === "brick" ? [[1, 0], [0.5, 1]] : [[1, 0], [0, 1]]);
/** Müstəvidəki nöqtəni əsas plitəyə qaytarır. */
export function home(type, x, y) {
    if (type === "half") { const i = Math.floor(x); return [mod(x - i), mod(y - i * 0.5)]; }
    if (type === "brick") { const j = Math.floor(y); return [mod(x - j * 0.5), mod(y - j)]; }
    return [mod(x), mod(y)];
}
export function images(type) {
    const [a, b] = lattice(type), out = [];
    for (let i = -1; i <= 1; i++) for (let j = -2; j <= 2; j++) out.push([i * a[0] + j * b[0], i * a[1] + j * b[1]]);
    return type === "brick" ? [...out, [2, 0], [-2, 0], [1.5, 1], [-1.5, -1], [1.5, -1], [-1.5, 1]] : out;
}
export const unit = st => Math.sqrt(st.w * st.h);
/** (x, y) nöqtəsindəki rəng (0 — fon). Kəsik motiv yalnız öz plitəsində, o birilər bütün təkrarlarda görünür. */
export function hitAt(st, x, y, pad = 0) {
    const u = unit(st), sx = st.w / u, sy = st.h / u, list = images(st.type);
    for (let i = st.els.length - 1; i >= 0; i--) {
        const m = st.els[i];
        if (m.cut) { if (covers(m, (x - m.x) * sx, (y - m.y) * sy, pad)) return {i, dx: 0, dy: 0}; continue; }
        for (const [a, b] of list) if (covers(m, (x - m.x - a) * sx, (y - m.y - b) * sy, pad)) return {i, dx: a, dy: b};
    }
    return null;
}
export const colorAt = (st, x, y) => { const h = hitAt(st, x, y); return h ? st.els[h.i].c : 0; };

export function raster(st, n = N) {
    const u = unit(st), sx = st.w / u, sy = st.h / u, out = new Uint8Array(n * n), list = images(st.type);
    for (const m of st.els) for (const [a, b] of m.cut ? [[0, 0]] : list) {
        const cx = m.x + a, cy = m.y + b, rx = (m.s * 0.75) / sx, ry = (m.s * 0.75) / sy;
        for (let j = Math.max(0, Math.floor((cy - ry) * n)); j < Math.min(n, Math.ceil((cy + ry) * n)); j++) for (let i = Math.max(0, Math.floor((cx - rx) * n)); i < Math.min(n, Math.ceil((cx + rx) * n)); i++)
            if (covers(m, ((i + 0.5) / n - cx) * sx, ((j + 0.5) / n - cy) * sy)) out[j * n + i] = m.c;
    }
    return out;
}

// ── tikiş ────────────────────────────────────────────────────────────────
/** Kənarın hər iki tərəfindəki rəngləri tutuşdurur: uyğun gəlməyən yerlərin payı (%) və yerləri. */
export function seam(st, n = 80) {
    const e = 1e-4, right = [], bottom = [];
    for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, a = home(st.type, 1 + e, t), b = home(st.type, t, 1 + e);
        if (colorAt(st, 1 - e, t) !== colorAt(st, ...a)) right.push({t, o: a[1]});
        if (colorAt(st, t, 1 - e) !== colorAt(st, ...b)) bottom.push({t, o: b[0]});
    }
    return {pct: ((right.length + bottom.length) / (2 * n)) * 100, right, bottom, n};
}
export function crosses(st, m) {
    const u = unit(st), sx = st.w / u, sy = st.h / u;
    return outline(m).some(([x, y]) => { const X = m.x + x / sx, Y = m.y + y / sy; return X < -0.004 || X > 1.004 || Y < -0.004 || Y > 1.004; });
}

// ── sıxlıq və zolaqlanma ────────────────────────────────────────────────
export function profiles(ras, type, n = N) {
    const row = new Float64Array(n), col = new Float64Array(n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (ras[j * n + i]) { row[j] += 100 / n; col[i] += 100 / n; }
    const fold = a => a.map((v, i) => (v + a[(i + n / 2) % n]) / 2), w = n / 6;
    const smooth = a => a.map((_, i) => { let s = 0; for (let k = 0; k < w; k++) s += a[(i + k - w / 2 + n) % n]; return s / w; });
    return {row: smooth(type === "half" ? fold(row) : row), col: smooth(type === "brick" ? fold(col) : col)};
}
const span = a => Math.max(...a) - Math.min(...a);
/** Zolaqlanma: ən dolu və ən boş zolağın örtüm fərqi, faiz bəndi. rows — üfüqi, cols — şaquli zolaq. */
export function bands(ras, type) { const p = profiles(ras, type); return {rows: span(p.row), cols: span(p.col), max: Math.max(span(p.row), span(p.col)), ...p}; }
/** Ən böyük boş dairə: {x, y, d} — d sm ilə. */
export function widestGap(st, ras, n = N) {
    const q = n / 2, full = [], list = images(st.type), m = [], best = {x: 0.5, y: 0.5, d: 0};
    for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) m.push(ras[2 * j * n + 2 * i] || ras[2 * j * n + 2 * i + 1] || ras[(2 * j + 1) * n + 2 * i] ? 1 : 0);
    for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) if (m[j * q + i]) for (const [a, b] of list) { const x = (i + 0.5) / q + a, y = (j + 0.5) / q + b; if (x > -0.6 && x < 1.6 && y > -0.6 && y < 1.6) full.push(x * st.w, y * st.h); }
    if (!full.length) return {...best, d: Math.min(st.w, st.h)};
    for (let j = 0; j < q; j += 1) for (let i = 0; i < q; i++) {
        if (m[j * q + i]) continue;
        const x = ((i + 0.5) / q) * st.w, y = ((j + 0.5) / q) * st.h; let d = Infinity;
        for (let k = 0; k < full.length && d > best.d * best.d / 4; k += 2) { const e = (full[k] - x) ** 2 + (full[k + 1] - y) ** 2; if (e < d) d = e; }
        if (2 * Math.sqrt(d) > best.d) Object.assign(best, {x: x / st.w, y: y / st.h, d: 2 * Math.sqrt(d)});
    }
    return best;
}

// ── rəng yolu ───────────────────────────────────────────────────────────
export const DYES = ["#fbf6ea", "#efe0c2", "#f2c46d", "#e8954a", "#d4573e", "#8f2f3a", "#e7a9a4", "#a9c7b0", "#4f8f6b", "#1f5145", "#9cc4dc", "#3b78a8", "#1d3557", "#2a2430"];
export const DYE_NAMES = ["süd", "qum", "zəfəran", "narıncı", "kərpic", "nar", "gül", "adaçayı", "yaşıl", "küknar", "səma", "göy", "gecə", "kömür"];
export const WAY_A = [0, 9, 4, 2, 10], WAY_B0 = [1, 7, 6, 2, 10];
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
/** CIE L*: 0 — qara, 100 — ağ. */
export function light(hex) { const v = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16))), y = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (y * 24389) / 27; }
export const L = i => light(DYES[i]);
export function wayCheck(st) {
    const used = [...new Set(st.els.map(m => m.c))].sort(), d = way => used.map(c => Math.abs(L(way[c]) - L(way[0]))), a = d(WAY_A), b = d(st.wayB);
    let order = true;
    used.forEach((_, i) => used.forEach((__, j) => { if (a[i] - a[j] > 5 && b[i] - b[j] <= 0) order = false; }));
    const ground = Math.abs(L(WAY_A[0]) - L(st.wayB[0])), weak = used.filter((_, i) => b[i] < GOAL.dL);
    return {used, a, b, order, ground, weak, ok: used.length >= 3 && order && !weak.length && ground >= GOAL.ground};
}

// ── rulon ───────────────────────────────────────────────────────────────
export const JOBS = {
    paper: {name: "Divar kağızı", roll: 53, len: 1005, wide: 424, tall: 240, trim: 10, piece: "zolaq", target: "divar"},
    cloth: {name: "Pərdə parçası", roll: 140, len: 1500, wide: 560, tall: 260, trim: 20, piece: "parça", target: "pərdə"},
};
/** Qonşu zolaqların naxışı birləşirmi və hər növbəti zolaq şaquli neçə sm sürüşməlidir. */
export function joint(st, roll) {
    const n = roll / st.w, near = (v, q) => Math.abs(v / q - Math.round(v / q)) * q < 0.012;
    if (st.type === "half" && near(n, 1)) return {ok: true, n, shift: Math.round(n) % 2 ? st.h / 2 : 0, period: st.h};
    if (st.type === "brick" && near(n, 0.5)) return {ok: true, n, shift: Math.round(n * 2) % 2 ? st.h : 0, period: 2 * st.h};
    if (st.type === "straight" && near(n, 1)) return {ok: true, n, shift: 0, period: st.h};
    return {ok: false, n, shift: 0, period: st.type === "brick" ? 2 * st.h : st.h};
}
/** Zolaqlar rulondan ardıcıl kəsilir: hər biri naxışın lazım olan yerindən başlayır, arada qalan hissə itkidir. */
export function cut(st, job) {
    const J = joint(st, job.roll), count = Math.ceil(job.wide / job.roll - 1e-9), need = job.tall + job.trim, strips = [];
    let roll = 0, p = 0;
    for (let i = 0; i < count; i++) {
        const phase = mod(-i * J.shift, J.period);
        let start = p + mod(phase - p, J.period);
        if (start + need > job.len + 1e-6) { roll++; start = phase; }
        strips.push({i, roll, start, end: start + need, phase});
        p = start + need;
    }
    const rolls = roll + 1, waste = (1 - (job.wide * job.tall) / (rolls * job.roll * job.len)) * 100;
    return {...J, strips, rolls, need, waste, fits: strips.every(s => s.end <= job.len + 1e-6)};
}
/** Eni rulona tam bölünən ölçüyə yapışdırır. */
export function snapW(w, type, roll) {
    const q = type === "brick" ? 0.5 : 1, n = Math.round(roll / w / q) * q, v = roll / Math.max(q, n);
    return Math.abs(v - w) <= 0.35 && v >= LIMIT.w[0] && v <= LIMIT.w[1] ? v : w;
}

// ── ümumi yoxlama ───────────────────────────────────────────────────────
export function inspect(st) {
    const ras = raster(st), own = bands(ras, st.type), flat = st.type === "straight" ? own : bands(ras, "straight"), sm = seam(st), job = cut(st, JOBS.paper), way = wayCheck(st);
    let full = 0; for (const v of ras) if (v) full++;
    const cover = (full / ras.length) * 100, cross = st.els.filter(m => !m.cut && crosses(st, m)).length, kinds = new Set(st.els.map(m => m.k)).size;
    const ok = {
        seam: sm.pct <= GOAL.seam && cross >= GOAL.cross, cover: cover >= GOAL.cover[0] && cover <= GOAL.cover[1], bands: own.max <= GOAL.band && st.els.length >= GOAL.motifs,
        kinds: kinds >= GOAL.kinds, way: way.ok, match: job.ok, waste: job.ok && job.waste <= GOAL.waste,
    };
    return {ras, bands: own, flat, seam: sm, cover, cross, kinds, job, way, ok, gain: flat.rows / Math.max(own.rows, 0.5)};
}
export const CHECKS = ["seam", "cover", "bands", "kinds", "way", "match", "waste"];
/** Hansı tapşırıqlar bu vəziyyətdə yerinə yetirilib («order» ayrıca, təhvil düyməsi ilə). */
export function solved(st, r) {
    const out = [], clean = r.seam.pct <= GOAL.seam;
    if (r.ok.seam) out.push("seam");
    if (clean && r.ok.cover && r.ok.bands) out.push("even");
    if (clean && st.type === "half" && st.els.length >= 4 && r.flat.rows >= 20 && r.gain >= GOAL.drop) out.push("half-drop");
    if (r.ok.way) out.push("colorway");
    if (r.ok.waste) out.push("roll");
    return out;
}

const el = (k, x, y, s, r, c, cut) => ({k, x, y, s, r, c, ...(cut ? {cut: true} : {})});
export const start = () => ({type: "straight", w: 24, h: 44, wayB: WAY_B0.slice(), els: [
    el("flower", 0.98, 0.25, 0.4, 0, 2, true), el("leaf", 0.4, 0.23, 0.32, 0.6, 1), el("leaf", 0.03, 0.74, 0.36, -0.8, 1, true),
    el("flower", 0.55, 0.76, 0.34, 0.2, 2), el("dot", 0.72, 0.985, 0.2, 0, 3, true), el("dot", 0.3, 0.76, 0.12, 0, 3),
]});
export function restore(sv) {
    const st = start(); if (!sv || typeof sv !== "object") return st;
    if (Object.hasOwn(TYPES, sv.type)) st.type = sv.type;
    st.w = num(sv.w, ...LIMIT.w, st.w); st.h = num(sv.h, ...LIMIT.h, st.h);
    if (Array.isArray(sv.wayB) && sv.wayB.length === 5 && sv.wayB.every(v => Number.isInteger(v) && v >= 0 && v < DYES.length)) st.wayB = sv.wayB.slice();
    if (Array.isArray(sv.els)) st.els = sv.els.slice(0, MAX).map(e => {
        if (!e || typeof e !== "object" || !KINDS.includes(e.k)) return null;
        const o = {k: e.k, x: num(e.x, 0, 1, 0.5), y: num(e.y, 0, 1, 0.5), s: num(e.s, ...LIMIT.s, 0.25), r: num(e.r, -99, 99, 0), c: Math.round(num(e.c, 1, 4, 1))};
        if (e.k === "pen") { o.p = Array.isArray(e.p) ? e.p.slice(0, 30).filter(q => Array.isArray(q) && q.length === 2 && q.every(v => Number.isFinite(v) && Math.abs(v) <= 1)).map(q => q.slice()) : []; if (o.p.length < 2) return null; }
        if (e.cut === true) o.cut = true;
        return o;
    }).filter(Boolean);
    return st;
}
