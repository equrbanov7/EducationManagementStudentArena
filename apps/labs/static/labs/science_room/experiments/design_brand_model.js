// «Brend kitabçası» — təmiz məntiq (DOM yoxdur): nişanın həndəsəsi, kiçik ölçüdə aydınlığı, uzaqdan görünməsi,
// qoruyucu sahə, palitra payları, şrift cütü, istehsal smetası və «uyğunsuzluğu tap» dəsti. Qiymətlər və müddətlər şərtidir.
import {contrast, diff, isHex} from "./design_color_model.js";

export {contrast, diff};
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ── nişanın forması və işarəsi: vahid kvadrat [−1; 1], y aşağı ──
const ring = (n, f) => Array.from({length: n}, (_, i) => f((i / n) * Math.PI * 2));
const mirror = right => [...right, ...right.slice().reverse().map(([x, y]) => [-x, y])];
export const SHAPES = {
    circle: {name: "Dairə", pts: ring(56, a => [Math.cos(a), Math.sin(a)])},
    square: {name: "Kvadrat", pts: ring(56, a => { const c = Math.cos(a), s = Math.sin(a), k = 0.96 / (Math.abs(c) ** 7 + Math.abs(s) ** 7) ** (1 / 7); return [c * k, s * k]; })},
    hexagon: {name: "Altıbucaq", pts: ring(6, a => [Math.cos(a + Math.PI / 6), Math.sin(a + Math.PI / 6)])},
    shield: {name: "Qalxan", pts: mirror([[0, -0.98], [0.45, -0.88], [0.9, -0.84], [0.9, -0.1], [0.78, 0.32], [0.48, 0.7], [0, 1]])},
};

const line = (p, m = 3, o = {}) => ({k: "line", p, m, n: 0, ...o}), fill = (p, n = 0, m = 3) => ({k: "fill", p, m, n}), hoop = (x, y, r, m = 3) => ({k: "ring", x, y, r, m, n: 0}), dot = (x, y, r, m = 3) => ({k: "dot", x, y, r, m, n: 0});
const glass = mirror([[0.44, -0.5], [0.34, -0.2], [0.27, 0], [0.4, 0.22], [0.42, 0.38], [0.24, 0.58]]);
const leafAt = (t, side) => { const x = -0.62 + 1.3 * t, y = 0.62 - 1.3 * t, w = Math.sin(Math.PI * t ** 0.85) * 0.5; return [x + side * w * 0.707, y + side * w * 0.707]; };
const leaf = [...Array.from({length: 13}, (_, i) => leafAt(i / 12, 1)), ...Array.from({length: 11}, (_, i) => leafAt(1 - (i + 1) / 12, -1))];
const vein = (t, side) => { const [x, y] = leafAt(t, 0), [u, v] = leafAt(Math.min(1, t + 0.16), side * 0.72); return line([[x, y], [u, v]], 0); };
const spokes = x => Array.from({length: 4}, (_, i) => { const a = (i * Math.PI) / 4, r = 0.36; return line([[x - Math.cos(a) * r, 0.35 - Math.sin(a) * r], [x + Math.cos(a) * r, 0.35 + Math.sin(a) * r]], 0); });
const peaks = [[-0.9, 0.6], [-0.25, -0.55], [0.1, 0.08], [0.38, -0.25], [0.9, 0.6]];
/** m — işarənin göründüyü son sadələşdirmə pilləsi, n — ilk pillə (0 ətraflı … 3 ən sadə). */
export const SIGNS = {
    cup: {name: "Armudu stəkan", parts: [line(glass, 1, {c: 1}), fill(glass, 2), line([[-0.7, 0.76], [0.7, 0.76]]), line([[-0.32, -0.16], [0.32, -0.16]], 1), line([[-0.18, -0.95], [-0.08, -0.82], [-0.18, -0.68]], 1), line([[0.12, -0.95], [0.22, -0.82], [0.12, -0.68]], 1), line([[-0.3, 0.22], [0.3, 0.22]], 0), line([[-0.33, 0.36], [0.33, 0.36]], 0), line([[0.52, 0.62], [0.78, -0.3]], 0), hoop(0.8, -0.42, 0.1, 0)]},
    leaf: {name: "Yarpaq", parts: [line(leaf, 1, {c: 1}), fill(leaf, 2), line([[-0.88, 0.88], [-0.6, 0.6]]), line([leafAt(0, 0), leafAt(0.92, 0)], 1), ...[0.2, 0.38, 0.56].flatMap(t => [vein(t, 1), vein(t, -1)])]},
    bike: {name: "Velosiped", parts: [hoop(-0.55, 0.35, 0.36), hoop(0.55, 0.35, 0.36), line([[-0.55, 0.35], [-0.15, -0.3], [0.36, -0.3], [0.55, 0.35]]), line([[-0.55, 0.35], [0, 0.35], [0.36, -0.3]], 1), line([[0, 0.35], [-0.15, -0.3]], 1), line([[0.36, -0.3], [0.3, -0.56], [0.52, -0.56]], 2), line([[-0.3, -0.42], [-0.02, -0.42]], 1), ...spokes(-0.55), ...spokes(0.55), hoop(0, 0.35, 0.1, 0)]},
    road: {name: "Yol", parts: [line([[-0.72, 0.8], [-0.16, -0.6]], 2), line([[0.72, 0.8], [0.16, -0.6]], 2), fill([[-0.72, 0.8], [-0.2, -0.75], [0.2, -0.75], [0.72, 0.8]], 3), line([[0, 0.75], [0, 0.4]], 2), line([[0, 0.12], [0, -0.12]], 2), line([[0, -0.34], [0, -0.46]], 1), line([[-0.9, -0.6], [0.9, -0.6]], 1), hoop(0.55, -0.82, 0.14, 0), line([[-0.75, -0.1], [-0.75, 0.25]], 0), dot(-0.75, -0.2, 0.12, 0), line([[0.75, -0.1], [0.75, 0.25]], 0), dot(0.75, -0.2, 0.12, 0)]},
    mountain: {name: "Dağ", parts: [line(peaks, 1, {c: 1}), fill(peaks, 2), dot(0.5, -0.66, 0.15, 2), line([[-0.45, -0.18], [-0.3, -0.06], [-0.2, -0.2], [-0.05, -0.16]], 1), line([[0.24, -0.06], [0.38, 0.04], [0.52, -0.04]], 0), line([[-0.6, 0.32], [-0.2, 0.2], [0.2, 0.36], [0.62, 0.26]], 0), line([[-0.7, 0.47], [-0.2, 0.38], [0.3, 0.5], [0.74, 0.42]], 0)]},
    flag: {name: "Bayraq", parts: [line([[-0.42, -0.82], [-0.42, 0.85]]), line([[-0.42, -0.8], [0.68, -0.45], [-0.42, -0.1]], 1), fill([[-0.42, -0.85], [0.72, -0.45], [-0.42, -0.05]], 2), line([[-0.75, 0.85], [0.7, 0.85]], 2), line([[-0.42, -0.6], [0.3, -0.45], [-0.42, -0.3]], 0), line([[0, 0.8], [0.3, 0.35], [0.65, 0.8]], 1), line([[-0.42, 0.1], [-0.7, 0.82]], 0), line([[0.18, 0.58], [0.3, 0.64], [0.42, 0.56]], 0)]},
};
export const LEVELS = ["ətraflı", "seyrək", "sadə", "ən sadə"];
export const LIMIT = {level: [0, 3], weight: [0.05, 0.26], scale: [0.4, 0.85]};
export const partsOf = mark => SIGNS[mark.sign].parts.filter(e => mark.level <= e.m && mark.level >= e.n);

function inPoly(p, x, y) { let on = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) on = !on; return on; }
function toSeg(x, y, [ax, ay], [bx, by]) { const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)); return Math.hypot(x - ax - t * dx, y - ay - t * dy); }
/** (x, y) nöqtəsini işarənin neçə hissəsi örtür (0 — heç biri). */
function onSign(parts, half, x, y) {
    let hits = 0;
    for (const e of parts) {
        if (e.k === "fill") { hits += inPoly(e.p, x, y); continue; }
        if (e.k === "dot") { hits += Math.hypot(x - e.x, y - e.y) < e.r; continue; }
        if (e.k === "ring") { hits += Math.abs(Math.hypot(x - e.x, y - e.y) - e.r) < half; continue; }
        const n = e.p.length; for (let i = 0; i < n - (e.c ? 0 : 1); i++) if (toSeg(x, y, e.p[i], e.p[(i + 1) % n]) < half) { hits++; break; }
    }
    return hits;
}
export const RES = 120;
/** RES×RES nümunə (cells): −1 formadan kənar, 0 forma, 1 işarə. keep — cizgilərin bir-birinə yapışmayan payı. */
export function sample(mark) {
    const cells = new Int8Array(RES * RES), parts = partsOf(mark), half = mark.weight / 2 / mark.scale, shape = SHAPES[mark.shape].pts; let union = 0, sum = 0;
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) { const x = ((i + 0.5) / RES) * 2 - 1, y = ((j + 0.5) / RES) * 2 - 1, inS = inPoly(shape, x, y), hits = inS ? onSign(parts, half, x / mark.scale, y / mark.scale) : 0; cells[j * RES + i] = !inS ? -1 : hits ? 1 : 0; sum += hits; union += hits > 0; }
    return {cells, keep: sum ? union / sum : 0};
}
/** Nişanın n×n piksellik görünüşü: hər pikseldə formanın və işarənin payı. */
export function pixels(grid, n) {
    const ink = new Float64Array(n * n), sign = new Float64Array(n * n), all = new Float64Array(n * n);
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) { const q = Math.floor((j * n) / RES) * n + Math.floor((i * n) / RES), v = grid.cells[j * RES + i]; all[q]++; if (v >= 0) ink[q]++; if (v === 1) sign[q]++; }
    return {n, cover: Array.from(ink, (v, q) => v / all[q]), sign: Array.from(sign, (v, q) => (ink[q] ? v / ink[q] : 0))};
}
/** Aydınlıq: 1 — hər cizgi yerindədir, 0 — işarə boz ləkəyə çevrilib; bir-birinə yapışan cizgilər də çıxılır. Öz ölçümüzdür, standart deyil. */
export function clarity(grid, n) {
    const px = pixels(grid, n).sign; let err = 0, on = 0, total = 0;
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) { const v = grid.cells[j * RES + i]; if (v < 0) continue; total++; on += v; err += Math.abs(v - px[Math.floor((j * n) / RES) * n + Math.floor((i * n) / RES)]); }
    const p = on / total; return p <= 0 || p >= 1 ? 0 : clamp(1 - err / total / (2 * p * (1 - p))) * grid.keep;
}
export const CLEAR = 0.68, SMALL = 16;
/** Aydınlığın həddi keçdiyi ən kiçik ölçü (px); ondan böyüklər də keçməlidir. */
export function minSize(grid) { let best = null; for (let n = 60; n >= 6; n -= 2) { if (clarity(grid, n) < CLEAR) break; best = n; } return best; }
/** Normal göz təxminən 1 bucaq dəqiqəsini ayırır: H (sm) lövhə D (m) məsafədən neçə belə «göz pikseli» tutur. */
export const eyePixels = (cm, m) => (2 * Math.atan(cm / 200 / m) * 180 / Math.PI) * 60;
export const maxDistance = (cm, px) => (px ? cm / 200 / Math.tan((px / 120) * Math.PI / 180) : 0);

// ── qoruyucu sahə: 90×50 mm kart, nişan sürüşdürülür ──
export const CARD = {w: 90, h: 50}, GUARD_MIN = 0.25, MARK_MIN = 16;
export const LAYOUTS = [
    [{x: 60, y: 0, w: 30, h: 50, t: "Şəkil"}, {x: 6, y: 36, w: 46, h: 9, t: "Ünvan və telefon"}, {x: 6, y: 5, w: 13, h: 8, t: "Tərəfdaş"}],
    [{x: 0, y: 0, w: 28, h: 50, t: "Şəkil"}, {x: 36, y: 5, w: 48, h: 9, t: "Ünvan və telefon"}, {x: 70, y: 37, w: 15, h: 8, t: "Tərəfdaş"}],
    [{x: 0, y: 34, w: 90, h: 16, t: "Şəkil"}, {x: 48, y: 5, w: 36, h: 14, t: "Ünvan və telefon"}, {x: 5, y: 24, w: 9, h: 7, t: "Tərəfdaş"}],
];
/** Sahəyə girən əşyaların adları (kartın kənarı da daxil). pos: {x, y — nişanın mərkəzi, s — hündürlüyü, mm}. */
export function intruders(pos, guard, layout) {
    const r = pos.s * (0.5 + guard), out = [], e = 1e-6; if (pos.x - r < -e || pos.y - r < -e || pos.x + r > CARD.w + e || pos.y + r > CARD.h + e) out.push("Kartın kənarı");
    for (const o of LAYOUTS[layout]) if (pos.x + r > o.x + e && pos.x - r < o.x + o.w - e && pos.y + r > o.y + e && pos.y - r < o.y + o.h - e) out.push(o.t);
    return out;
}
export const guardOk = st => st.guard >= GUARD_MIN - 1e-9 && st.pos.s >= MARK_MIN - 1e-9 && !intruders(st.pos, st.guard, st.brief).length;

// ── palitra və şrift ──
export const MAINS = ["#f2b84b", "#e2725b", "#a23b2a", "#1f5f5b", "#24466b", "#5b3a78", "#7fb8a4", "#2f3a2c"], ACCENTS = ["#e9a23b", "#d4573e", "#3f9a6b", "#5aa9e6", "#c98bb9", "#24466b"], NEUTRALS = ["#fbf8f1", "#ece4d4", "#e6ecef", "#c9c2b4", "#2b2f36"];
/** az — «ə, ğ, ş, ı» hərfləri varmı; price — lisenziya (şərti manat). «Bəzək» uydurma şriftdir. */
export const FONTS = {
    sans: {name: "Sadə", css: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", az: true, price: 0},
    serif: {name: "Dişli", css: "Georgia, 'Times New Roman', serif", az: true, price: 40},
    mono: {name: "Makina", css: "ui-monospace, Menlo, Consolas, monospace", az: true, price: 25},
    decor: {name: "Bəzək", css: "'Snell Roundhand', 'Brush Script MT', cursive", az: false, price: 120},
};
/** Şriftdə olmayan hərflər boş qutu kimi görünür. */
export const typeset = (text, font) => (FONTS[font].az ? text : text.replace(/[əƏğĞşŞıİ]/g, "□"));
export const DELTA = 25, TEXT = 4.5;
export function paletteChecks(st) {
    const b = BRIEFS[st.brief], [n, m] = [st.cuts[0], st.cuts[1] - st.cuts[0]], share = {neutral: n, main: m, accent: 1 - n - m}, con = contrast(st.main, st.neutral), d = diff(st.main, st.accent), into = k => share[k] >= b.share[k][0] - 1e-6 && share[k] <= b.share[k][1] + 1e-6;
    return {share, con, d, conOk: con >= TEXT, dOk: d >= DELTA, shareOk: ["neutral", "main", "accent"].every(into), into: Object.fromEntries(["neutral", "main", "accent"].map(k => [k, into(k)])), azOk: FONTS[st.head].az && FONTS[st.body].az, pairOk: st.head !== st.body};
}
export const paletteOk = c => c.conOk && c.dOk && c.shareOk, fontsOk = c => c.azOk && c.pairOk;

// ── istehsal (şərti qiymətlər, manat; müddət, gün) ──
export const MAKE = {
    card: [{name: "Rəqəmsal çap", cost: 40, days: 1}, {name: "Ofset", cost: 90, days: 3}, {name: "Qabartma", cost: 170, days: 5}],
    cup: [{name: "Yapışqan", cost: 30, days: 1}, {name: "Bir rəngli çap", cost: 85, days: 3}, {name: "Sobada bişmiş", cost: 160, days: 6}],
    sign: [{name: "Plyonka", cost: 50, days: 2, cm: 1}, {name: "İşıq qutusu", cost: 110, days: 5, cm: 2.5}, {name: "Həcmli hərf", cost: 190, days: 9, cm: 5}],
};
export function estimate(st) {
    const draft = 3 - st.mark.level, rows = [{name: "Nişanın çəkilişi", cost: 100 + 45 * draft, days: 2 + draft}, {name: "Şrift lisenziyası", cost: [...new Set([st.head, st.body])].reduce((a, f) => a + FONTS[f].price, 0), days: 0}];
    for (const [k, name] of [["card", "Vizit kartı"], ["cup", "Stəkan"], ["sign", "Lövhə"]]) { const o = MAKE[k][st.make[k]]; rows.push({name: `${name}: ${o.name.toLowerCase()}`, cost: Math.round(o.cost + (o.cm || 0) * st.board), days: o.days}); }
    return {rows, cost: rows.reduce((a, r) => a + r.cost, 0), days: rows[0].days + Math.max(...rows.slice(2).map(r => r.days))};
}
export const BRIEFS = [
    {name: "Büllur", what: "çay evi", slogan: "Dəmdə olan söhbət", signs: ["cup", "leaf"], ask: "Çay stəkanı və ya yarpaq işarəsi, yuyulan stəkan, gecə işıqlanan lövhə", need: {cup: [1, 2], sign: [1, 2]}, dist: 100, maxBoard: 60, cost: 560, days: 8, share: {neutral: [0.55, 0.7], main: [0.2, 0.35], accent: [0.05, 0.15]}},
    {name: "Təkər", what: "velosiped icarəsi", slogan: "Şəhəri iki təkərlə gəz", signs: ["bike", "road"], ask: "Velosiped və ya yol işarəsi, ofset və ya qabartma kart, uzaqdan görünən lövhə", need: {card: [1, 2]}, dist: 140, maxBoard: 80, cost: 430, days: 6, share: {neutral: [0.4, 0.55], main: [0.3, 0.45], accent: [0.1, 0.2]}},
    {name: "Aşırım", what: "dağ yürüşü klubu", slogan: "Zirvəyə birlikdə", signs: ["mountain", "flag"], ask: "Dağ və ya bayraq işarəsi, sobada bişmiş stəkan, işıqlı və ya həcmli lövhə", need: {cup: [2], sign: [1, 2]}, dist: 120, maxBoard: 70, cost: 640, days: 9, share: {neutral: [0.5, 0.65], main: [0.25, 0.4], accent: [0.05, 0.15]}},
];
export const boardOk = (st, min) => !!min && st.board <= BRIEFS[st.brief].maxBoard && maxDistance(st.board, min) >= BRIEFS[st.brief].dist;
export const CHECKS = ["ask", "small", "board", "guard", "palette", "fonts", "cost", "days"];
export function review(st, m) {
    const b = BRIEFS[st.brief], c = paletteChecks(st), e = estimate(st), ok = {
        ask: b.signs.includes(st.mark.sign) && Object.entries(b.need).every(([k, list]) => list.includes(st.make[k])), small: m.small >= CLEAR, board: boardOk(st, m.min), guard: guardOk(st),
        palette: paletteOk(c), fonts: fontsOk(c), cost: e.cost <= b.cost, days: e.days <= b.days,
    };
    return {ok, passed: CHECKS.filter(k => ok[k]).length, est: e, pal: c};
}
export function measure(mark) { const grid = sample(mark); return {grid, small: clarity(grid, SMALL), min: minSize(grid)}; }

// ── «uyğunsuzluğu tap» ──
export const KINDS = ["card", "cup", "sign", "phone"], KIND_NAMES = {card: "Vizit kartı", cup: "Stəkan", sign: "Lövhə", phone: "Telefon nişanı"};
export const FAULTS = {stretch: "Nisbət pozulub", color: "Rəng başqadır", guard: "Sahəyə girilib", font: "Şrift başqadır", tilt: "Nişan əyilib", faint: "Kontrast azdır"};
export const WHY = {stretch: "Nişan yalnız bərabər nisbətlə böyüyür: eni uzadılanda forma tanınmır.", color: "Kitabçadakı əsas rəng əvəzinə başqa rəng işlənib.", guard: "Ad nişana yapışıb: qoruyucu sahə boş qalmalıdır.", font: "Ad kitabçadakı başlıq şrifti ilə yazılmayıb.", tilt: "Nişan düz qoyulur, əyilmir.", faint: "Nişan fonla qarışır: kitabçadakı rəng cütü saxlanmalıdır."};
export const BOOKS = [
    {name: "Büllur", mark: {shape: "circle", sign: "cup", level: 3, weight: 0.18, scale: 0.7}, main: "#1f5f5b", accent: "#e9a23b", neutral: "#fbf8f1", wrong: "#a23b2a", faint: "#cfe0d8", head: "serif", body: "sans"},
    {name: "Təkər", mark: {shape: "square", sign: "bike", level: 3, weight: 0.18, scale: 0.75}, main: "#24466b", accent: "#d4573e", neutral: "#e6ecef", wrong: "#3f7a3a", faint: "#b9c8d4", head: "sans", body: "serif"},
    {name: "Aşırım", mark: {shape: "hexagon", sign: "mountain", level: 2, weight: 0.16, scale: 0.7}, main: "#a23b2a", accent: "#24466b", neutral: "#ece4d4", wrong: "#5b3a78", faint: "#e2bfae", head: "serif", body: "sans"},
];
export const AUDIT = {items: 8, bad: 5, slips: 2};
/** Telefon nişanında yazı yoxdur, ona görə şrift və sahə səhvi ora düşmür. */
export function auditSet(round) {
    const rnd = seeded(97 + round * 31), shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const items = shuffle([...KINDS, ...KINDS]).map(kind => ({kind, fault: null}));
    for (const f of shuffle(Object.keys(FAULTS)).slice(0, AUDIT.bad).sort((a, b) => (b === "font" || b === "guard") - (a === "font" || a === "guard"))) { const free = items.filter(it => !it.fault && !(it.kind === "phone" && (f === "font" || f === "guard"))); free[Math.floor(rnd() * free.length)].fault = f; }
    return {book: round % BOOKS.length, items};
}
export const newAudit = round => ({round, fixed: [], slips: 0});
/** Nəticə: "hit" düz tapıntı, "slip" səhv, "done" artıq düzəldilib. */
export function accuse(a, i, fault) { const it = auditSet(a.round).items[i]; if (!it || a.fixed.includes(i)) return "done"; if (it.fault === fault) { a.fixed.push(i); return "hit"; } a.slips++; return "slip"; }
export const auditDone = a => a.fixed.length === AUDIT.bad && a.slips <= AUDIT.slips;

// ── başlanğıc və bərpa ──
export const START = () => ({brief: 0, mark: {shape: "shield", sign: "flag", level: 0, weight: 0.06, scale: 0.55}, board: 30, dist: 100, guard: 0.05, pos: {x: 48, y: 26, s: 24}, main: MAINS[0], accent: ACCENTS[0], neutral: NEUTRALS[0], cuts: [0.34, 0.67], head: "decor", body: "decor", make: {card: 2, cup: 0, sign: 2}, audit: newAudit(0)});
export function restore(saved) {
    const st = START(), s = saved && typeof saved === "object" ? saved : {}, num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d), has = (o, k) => typeof k === "string" && Object.hasOwn(o, k);
    if (Number.isInteger(s.brief) && BRIEFS[s.brief]) st.brief = s.brief;
    const m = s.mark || {}; if (has(SHAPES, m.shape)) st.mark.shape = m.shape; if (has(SIGNS, m.sign)) st.mark.sign = m.sign; st.mark.level = Math.round(num(m.level, 0, 3, st.mark.level)); for (const k of ["weight", "scale"]) st.mark[k] = num(m[k], ...LIMIT[k], st.mark[k]);
    st.board = num(s.board, 20, 120, st.board); st.dist = num(s.dist, 10, 200, st.dist); st.guard = num(s.guard, 0, 0.5, st.guard); const p = s.pos || {}; st.pos = {x: num(p.x, 0, CARD.w, st.pos.x), y: num(p.y, 0, CARD.h, st.pos.y), s: num(p.s, 8, 40, st.pos.s)};
    for (const k of ["main", "accent", "neutral"]) if (isHex(s[k])) st[k] = s[k]; if (Array.isArray(s.cuts)) { const a = num(s.cuts[0], 0.05, 0.9, 0.34); st.cuts = [a, num(s.cuts[1], a + 0.05, 0.95, Math.min(0.95, a + 0.33))]; }
    for (const k of ["head", "body"]) if (has(FONTS, s[k])) st[k] = s[k]; for (const k of ["card", "cup", "sign"]) if (MAKE[k][s.make?.[k]]) st.make[k] = s.make[k];
    const a = s.audit; if (a && Number.isInteger(a.round) && a.round >= 0 && a.round < 1000) { const bad = auditSet(a.round).items; st.audit = {round: a.round, slips: Math.round(num(a.slips, 0, 99, 0)), fixed: Array.isArray(a.fixed) ? [...new Set(a.fixed)].filter(i => bad[i]?.fault) : []}; }
    return st;
}
