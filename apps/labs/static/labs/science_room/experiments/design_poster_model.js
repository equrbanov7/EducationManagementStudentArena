// Plakat · model: ölçü vahidi mm (A2, 420×594), şrift ölçüsü pt. Kətan yoxdur: hərflərin eni kənardan verilən
// em(mətn, blok) funksiyası ilə gəlir (brauzerdə real şriftdən ölçülür, testdə sadə funksiyadır).
export const A2 = {w: 420, h: 594}, PT = 0.352778, KEYS = ["title", "sub", "date", "body", "place"], ALL = ["art", ...KEYS];
export const NAMES = {art: "Şəkil", title: "Başlıq", sub: "Alt başlıq", date: "Tarix", body: "Oxu mətni", place: "Yer"};
export const RATIOS = [{v: 1.25, name: "tersiya"}, {v: 1.333, name: "kvarta"}, {v: 1.5, name: "kvinta"}, {v: 1.618, name: "qızıl"}];
export const LIMIT = {size: [10, 260], lead: [0.9, 2], margin: [5, 60], cols: [2, 12], gut: [2, 14], base: [14, 36], w: [40, 420], art: [60, 420]};
export const STEPS = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8], MARGIN_OK = 20, LINE = [45, 75], LEAD = [1.2, 1.5], WEAK = 4.5, STRONG = 7, FOCUS_OK = 15, GAP = 5, LEADER = 1.2;

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);
export const isHex = h => typeof h === "string" && /^#[0-9a-f]{6}$/i.test(h);

// ── rəng ─────────────────────────────────────────────────────────────────
export const toLin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const toByte = l => 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
export const hexLin = h => [1, 3, 5].map(i => toLin(parseInt(h.slice(i, i + 2), 16)));
const Y = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const ratioY = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** WCAG 2 kontrastı: (L1 + 0,05) / (L2 + 0,05). */
export const contrast = (a, b) => ratioY(Y(...hexLin(a)), Y(...hexLin(b)));
const f3 = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
function lab(r, g, b, out) { const x = f3((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047), y = f3(Y(r, g, b)), z = f3((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883); out[0] = 116 * y - 16; out[1] = 500 * (x - y); out[2] = 200 * (y - z); return out; }
export const hexLab = h => lab(...hexLin(h), [0, 0, 0]);

// ── tipoqrafika ──────────────────────────────────────────────────────────
export const mm = pt => pt * PT;
export const stepSize = (base, ratio, n) => base * ratio ** n;
/** Ölçü şkalanın hansı pilləsindədir: {n, off} — off pillədən fərqdir (0 — tam üstündə). */
export function stepOf(size, base, ratio) { const e = Math.log(size / base) / Math.log(ratio), n = Math.round(e); return {n, off: Math.abs(size / stepSize(base, ratio, n) - 1)}; }
export const onScale = (size, base, ratio) => { const s = stepOf(size, base, ratio); return s.off <= 0.012 && s.n >= STEPS[0] && s.n <= STEPS.at(-1); };

export function wrap(text, wmm, b, em) {
    const max = wmm / mm(b.size), out = []; let line = "";
    for (const word of text.split(" ")) { const t = line ? line + " " + word : word; if (line && em(t, b) > max) { out.push(line); line = word; } else line = t; }
    if (line) out.push(line); return out;
}
/** Mətn blokunun yerləşməsi: sətirlər, hər sətrin mürəkkəb düzbucağı və blokun real hüdudu (mm). */
export function layout(b, text, em, cap = 0.71) {
    const s = mm(b.size), lh = s * b.lead, lines = wrap(text, b.w, b, em);
    const rows = lines.map((t, i) => { const w = em(t, b) * s, x = b.align === "center" ? b.x + (b.w - w) / 2 : b.align === "right" ? b.x + b.w - w : b.x, base = b.y + i * lh + lh / 2 + cap * s / 2; return {t, x, w, base, y: base - cap * s * 1.08, h: cap * s * 1.08 + 0.22 * s}; });
    const x0 = Math.min(...rows.map(r => r.x)), x1 = Math.max(...rows.map(r => r.x + r.w));
    return {lines, rows, h: lines.length * lh, x0, x1, y0: rows[0].y, y1: rows.at(-1).y + rows.at(-1).h, s, lh};
}
/** Sətirdə orta işarə sayı (boşluqlar daxil). Son, yarımçıq sətir sayılmır. */
export function lineLength(lines) { const l = lines.length > 1 ? lines.slice(0, -1) : lines; return l.reduce((a, t) => a + t.length, 0) / l.length; }
/** Rahat oxuma məsafəsi, m: baş hərf 20 bucaq dəqiqəsi görünür (gözün həddi 5′-dir, ehtiyat 4 dəfədir). */
export const readFrom = (pt, cap = 0.71) => mm(pt) * cap / Math.tan(20 / 60 * Math.PI / 180) / 1000;

// ── tor ──────────────────────────────────────────────────────────────────
export function columns({margin, cols, gut}) { const w = (A2.w - 2 * margin - gut * (cols - 1)) / cols; return Array.from({length: cols}, (_, i) => ({x: margin + i * (w + gut), w, r: margin + i * (w + gut) + w})); }
const nearest = (list, v) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
export const snapX = (x, grid, tol = 9) => { const q = nearest(columns(grid).map(c => c.x), x); return Math.abs(q - x) <= tol ? q : x; };
export const snapRight = (r, grid, tol = 9) => { const q = nearest(columns(grid).map(c => c.r), r); return Math.abs(q - r) <= tol ? q : r; };
export const onGrid = (b, grid) => { const c = columns(grid); return c.some(k => Math.abs(k.x - b.x) <= 0.6) && c.some(k => Math.abs(k.r - b.x - b.w) <= 0.6); };
export const anchor = b => (b.align === "center" ? b.x + b.w / 2 : b.align === "right" ? b.x + b.w : b.x);
/** Göz neçə şaquli xətt görür: mətnlərin dayaq nöqtələri (1 mm dəqiqliklə qruplaşır). */
export function axes(blocks) { const out = []; for (const k of KEYS) { const a = anchor(blocks[k]); if (!out.some(v => Math.abs(v - a) <= 1)) out.push(a); } return out.sort((a, b) => a - b); }
export const PHI = 1.618034;
export function powerPoints(kind) { const t = kind === "gold" ? 1 - 1 / PHI : 1 / 3; return [t, 1 - t].flatMap(u => [t, 1 - t].map(v => ({x: u * A2.w, y: v * A2.h}))); }
/** Şəklin mərkəzindən ən yaxın güc nöqtəsinə (üçdə bir və ya qızıl bölgü) qədər, mm. */
export const focusDist = art => Math.min(...["third", "gold"].flatMap(powerPoints).map(p => Math.hypot(p.x - art.x - art.w / 2, p.y - art.y - art.w / 2)));

// ── boşluq ───────────────────────────────────────────────────────────────
export function whiteSpace(boxes, step = 3) {
    const nx = Math.round(A2.w / step), ny = Math.round(A2.h / step), m = new Uint8Array(nx * ny); let n = 0;
    for (const b of boxes) for (let j = Math.max(0, Math.floor(b.y / step)); j < Math.min(ny, Math.ceil((b.y + b.h) / step)); j++) for (let i = Math.max(0, Math.floor(b.x / step)); i < Math.min(nx, Math.ceil((b.x + b.w) / step)); i++) {
        if (m[j * nx + i]) continue; if (b.round) { const r = b.w / 2; if (Math.hypot((i + 0.5) * step - b.x - r, (j + 0.5) * step - b.y - r) > r) continue; }
        m[j * nx + i] = 1; n++;
    }
    return {free: 1 - n / (nx * ny), mask: m, nx, ny, step};
}
/** Mətn blokları arasında ən kiçik ara, mm (üst-üstə düşürsə 0). */
export function minGap(lay) { let best = Infinity, pair = null; KEYS.forEach((a, i) => KEYS.slice(i + 1).forEach(b => { const A = lay[a], B = lay[b], d = Math.hypot(Math.max(0, A.x0 - B.x1, B.x0 - A.x1), Math.max(0, A.y0 - B.y1, B.y0 - A.y1)); if (d < best) { best = d; pair = [a, b]; } })); return {d: best, pair}; }

// ── «gözü qıymaq»: bulanıqlıq xətti işıqda, fərq Lab-da ─────────────────
function box1(src, dst, w, h, r) { const n = 2 * r + 1; for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let i = -r; i <= r; i++) s += src[o + clamp(i, 0, w - 1)]; for (let x = 0; x < w; x++) { dst[x * h + y] = s / n; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; } } }
/** Üç dəfə qutu süzgəci ≈ Qauss bulanıqlığı (σ ≈ √(r(r+1))). f: hər f×f piksel əvvəl xətti işıqda ortalanır (nazik hərf də düzgün boz verir). */
export function blur(rgba, w, h, r, f = 1) {
    const T = blur.lut ??= Float32Array.from({length: 256}, (_, i) => toLin(i)), out = [], W = Math.floor(w / f), H = Math.floor(h / f);
    for (let c = 0; c < 3; c++) {
        let a = new Float32Array(W * H), b = new Float32Array(W * H);
        for (let y = 0; y < H * f; y++) { const o = Math.floor(y / f) * W; for (let x = 0, i = y * w * 4 + c; x < W * f; x++, i += 4) a[o + (x / f | 0)] += T[rgba[i]]; }
        for (let i = 0; i < a.length; i++) a[i] /= f * f;
        for (let k = 0; k < 3 && r > 0; k++) { box1(a, b, W, H, r); box1(b, a, H, W, r); } out.push(a);
    }
    return out;
}
/** İki bulanıq şəklin fərqi: (ΣΔE⁴)^¼ (Minkovski cəmi, β = 4) — blok yox olsaydı, göz nə qədər dəyişiklik görərdi.
 *  Üst 4 olduğu üçün iri və tünd ləkə çox yer tutan boz mətndən ağır gəlir. */
export function energy(A, B) { let s = 0; const p = [0, 0, 0], q = [0, 0, 0]; for (let i = 0; i < A[0].length; i++) { if (A[0][i] === B[0][i] && A[1][i] === B[1][i] && A[2][i] === B[2][i]) continue; lab(A[0][i], A[1][i], A[2][i], p); lab(B[0][i], B[1][i], B[2][i], q); const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; s += d * d; } return s ** 0.25; }
export const rank = weights => KEYS.slice().sort((a, b) => weights[b] - weights[a]);
/** Mətnin altındakı real piksellərlə kontrast: ən zəif 5 %-lik yerdə. rgba — mətnsiz plakat. */
export function textContrast(color, rows, rgba, w, h) {
    const y0 = Y(...hexLin(color)), k = w / A2.w, v = [];
    for (const r of rows) { const nx = Math.max(6, Math.ceil(r.w * k)), ny = Math.max(2, Math.ceil(r.h * k)); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const px = Math.floor((r.x + r.w * (i + 0.5) / nx) * k), py = Math.floor((r.y + r.h * (j + 0.5) / ny) * k); if (px < 0 || py < 0 || px >= w || py >= h) continue; const o = (py * w + px) * 4; v.push(ratioY(y0, Y(toLin(rgba[o]), toLin(rgba[o + 1]), toLin(rgba[o + 2])))); } }
    if (!v.length) return 1; v.sort((a, b) => a - b); return v[Math.floor(v.length * 0.05)];
}

// ── yoxlama ──────────────────────────────────────────────────────────────
/** st: {blocks, grid, base, ratio}; m: {lay, contrast, weights, free}; brief: {order, title, body, free}. */
export function inspect(st, m, brief) {
    const {blocks: B, grid} = st, L = m.lay, big = grid.margin >= MARGIN_OK - 1e-6;
    const out = KEYS.filter(k => L[k].x0 < grid.margin - 0.6 || L[k].x1 > A2.w - grid.margin + 0.6 || L[k].y0 < grid.margin - 0.6 || L[k].y1 > A2.h - grid.margin + 0.6), ax = axes(B), offGrid = KEYS.filter(k => !onGrid(B[k], grid));
    const offScale = KEYS.filter(k => !onScale(B[k].size, st.base, st.ratio)), steps = new Set(KEYS.map(k => stepOf(B[k].size, st.base, st.ratio).n)).size, chars = lineLength(L.body.lines);
    const weak = KEYS.filter(k => m.contrast[k] < (k === "body" ? STRONG : WEAK)), order = rank(m.weights), gap = minGap(L), lead = m.weights[order[1]] > 0 ? m.weights[order[0]] / m.weights[order[1]] : 0;
    const dT = readFrom(B.title.size, m.cap?.title), dB = readFrom(B.body.size, m.cap?.body), focus = focusDist(B.art);
    return {out, axes: ax, offGrid, offScale, steps, chars, weak, order, gap, lead, dT, dB, focus, ok: {
        margin: big && !out.length, align: !offGrid.length && ax.length <= 2, scale: !offScale.length && steps >= 4,
        line: L.body.lines.length > 1 && chars >= LINE[0] && chars <= LINE[1] && B.body.lead >= LEAD[0] - 1e-6 && B.body.lead <= LEAD[1] + 1e-6,
        contrast: !weak.length, order: brief.order.every((k, i) => order[i] === k) && lead >= LEADER, space: m.free >= brief.free && gap.d >= GAP, far: dT >= brief.title && dB >= brief.body, focus: focus <= FOCUS_OK,
    }};
}
export const CHECKS = ["margin", "align", "scale", "line", "contrast", "order", "space", "far", "focus"];

// ── sifarişlər və ilk (tələsik yığılmış) plakat ─────────────────────────
export const BRIEFS = [
    {id: "novruz", name: "Novruz konserti", client: "Tələbə klubu", order: ["title", "date"], title: 5, body: 1, free: 0.5, papers: ["#f8f1de", "#ffffff", "#1d3b34"], inks: ["#173a31", "#1c1c1c", "#c33b22", "#e2a42b", "#7fa58d", "#fdf7e8"],
        text: {title: "Novruz konserti", sub: "Tələbə orkestri və muğam ansamblı", date: "20 mart, 18:00", place: "Böyük akt zalı, giriş pulsuzdur", body: "Səməni göyərib, tonqal hazırdır! Universitetin orkestri və muğam ansamblı bayram axşamında bir səhnədə çıxış edir. Proqramda Üzeyir Hacıbəylinin və Qara Qarayevin əsərləri, xalq mahnıları və yallı var. Dostlarınızla gəlin, yerlər məhduddur."}},
    {id: "robot", name: "Robotlar gecəsi", client: "Mühəndislik fakültəsi", order: ["title", "place"], title: 6, body: 1, free: 0.5, papers: ["#eef3f6", "#ffffff", "#132433"], inks: ["#132433", "#1c1c1c", "#d9480f", "#1f78a4", "#8fb0c2", "#f5f8fa"],
        text: {title: "Robotlar gecəsi", sub: "Tələbə layihələrinin canlı nümayişi", date: "14 may, 19:00", place: "Yeni yer: 3 saylı laboratoriya", body: "Bir gecədə iyirmi robot: xətt izləyən arabalar, manipulyator qolları və dron komandası. Qurğuları özünüz idarə edə, tərtibatçılara sual verə bilərsiniz. Ən maraqlı layihəni tamaşaçılar seçir, qalib komanda yay məktəbinə dəvət alır."}},
    {id: "carpet", name: "Xalçanın dili", client: "Dizayn kafedrası", order: ["title", "date"], title: 4, body: 1, free: 0.55, papers: ["#f6ead6", "#ffffff", "#3a1720"], inks: ["#3a1720", "#1c1c1c", "#a5282c", "#234a6b", "#c79a4b", "#fbf3e4"],
        text: {title: "Xalçanın dili", sub: "Naxışlar, rənglər və mənalar sərgisi", date: "5–25 aprel", place: "Universitetin sərgi zalı, 1-ci mərtəbə", body: "Quba, Şirvan, Qarabağ və Təbriz məktəblərinin xalçaları bir zalda. Hər naxışın yanında onun mənası və qurulma sxemi göstərilir. Hər şənbə günü toxucu ustalar dəzgah arxasında işləyir, istəyənlər ilmə salmağı öyrənə bilər."}},
];
const T = (x, y, w, size, color, more) => ({x, y, w, size, color, align: "left", lead: 1.2, font: "sans", bold: true, ...more});
export const START = () => ({brief: 0, paper: 0, grid: {margin: 14, cols: 6, gut: 6}, base: 24, ratio: 1.333, blocks: {
    art: {x: 40, y: 172, w: 196, color: 2}, title: T(31, 38, 330, 58, 4, {lead: 1.05}), sub: T(58, 58, 340, 47, 0), date: T(252, 250, 150, 37, 3), body: T(9, 432, 400, 19, 0, {bold: false, lead: 1}), place: T(118, 516, 280, 52, 2, {align: "right"}),
}});
/** Saxlanmış vəziyyəti yoxlayır: hər sahə sıxılır, zədəli olan ilkin dəyərə qayıdır. */
export function restore(sv) {
    const s = START(), o = v => (v && typeof v === "object" ? v : {}); sv = o(sv); const g = o(sv.grid), int = (v, a, b, d) => Math.round(num(v, a, b, d));
    s.brief = int(sv.brief, 0, BRIEFS.length - 1, 0); s.paper = int(sv.paper, 0, 2, 0); s.grid = {margin: num(g.margin, ...LIMIT.margin, s.grid.margin), cols: int(g.cols, ...LIMIT.cols, 6), gut: num(g.gut, ...LIMIT.gut, 6)};
    s.base = num(sv.base, ...LIMIT.base, s.base); if (RATIOS.some(r => r.v === sv.ratio)) s.ratio = sv.ratio;
    for (const k of ALL) { const d = s.blocks[k], b = o(o(sv.blocks)[k]); d.x = num(b.x, -200, 400, d.x); d.y = num(b.y, -200, 580, d.y); d.color = int(b.color, 0, 5, d.color); if (k === "art") { d.w = num(b.w, ...LIMIT.art, d.w); continue; } d.w = num(b.w, ...LIMIT.w, d.w); d.size = num(b.size, ...LIMIT.size, d.size); d.lead = num(b.lead, ...LIMIT.lead, d.lead); if (["left", "center", "right"].includes(b.align)) d.align = b.align; if (["sans", "serif"].includes(b.font)) d.font = b.font; if (typeof b.bold === "boolean") d.bold = b.bold; }
    return s;
}
