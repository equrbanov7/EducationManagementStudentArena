// Fırça emalatxanası — təmiz model (DOM yoxdur): boyaların Kubelka–Munk qarışığı, fırça ucunun eni, boya ehtiyatı,
// çəkişin yığcam yazılışı, vərəqin xana toru və altı tapşırığın yoxlanması. Kətan rəsmi design_brush_draw.js-dədir.
import {NM, clamp, hexHsv, hexLab, ks, num, spectrumHex, unks} from "./design_color_model.js";
export {clamp, num};

// ── vərəq: vahid koordinatlar (ekran ölçüsündən asılı deyil) və yoxlama toru ──
export const UW = 1000, UH = 736, CELL = 8, GW = UW / CELL, GH = UH / CELL;
export const SPACING = 10, MAX_POINTS = 150, MAX_STROKES = 40, MAX_SHEET_POINTS = 1800, SIZE_MIN = 14, SIZE_MAX = 64;

// ── boyalar: [sarı, qırmızı, göy, ağ, qara] ──
const sig = (x, c, w) => 1 / (1 + Math.exp(-(x - c) / w)), bell = (x, c, w) => Math.exp(-0.5 * ((x - c) / w) ** 2);
export const PAINTS = [
    {id: "yellow", name: "Sarı", S: 0.6, c: 2.2, R: l => 0.05 + 0.85 * sig(l, 500, 10)},
    {id: "red", name: "Qırmızı", S: 0.35, c: 0.55, R: l => 0.03 + 0.11 * bell(l, 435, 30) + 0.85 * sig(l, 605, 10)},
    {id: "blue", name: "Göy", S: 0.3, c: 0.5, R: l => 0.03 + 0.55 * bell(l, 462, 38) + 0.3 * sig(l, 685, 14)},
    {id: "white", name: "Ağ", S: 1, c: 1, R: l => 0.12 + 0.82 * sig(l, 397, 7)},
    {id: "black", name: "Qara", S: 0.35, c: 0.15, R: () => 0.03},
];
export const Y = 0, R = 1, B = 2, W = 3, K = 4, DISH_MAX = 12;
const table = PAINTS.map(p => ({S: p.S * p.c, K: NM.map(l => p.S * p.c * ks(p.R(l)))}));
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export const total = parts => parts.reduce((a, b) => a + b, 0);
/** Resept: beş tam ədəd; ən kiçik nisbətə gətirilir (2 sarı + 2 qırmızı = 1 + 1). Boşdursa null. */
export function reduce(parts) {
    if (!Array.isArray(parts) || parts.length !== 5 || parts.some(v => !Number.isInteger(v) || v < 0 || v > 99)) return null;
    const g = parts.reduce(gcd, 0);
    return g ? parts.map(v => v / g) : null;
}
export const unit = i => PAINTS.map((_, j) => (i === j ? 1 : 0));
const cache = new Map();
/** Qarışığın rəngi: hər dalğa uzunluğunda udma K və səpilmə S hissələrə görə toplanır. */
export function mixHex(parts) {
    const key = parts.join();
    if (!cache.has(key)) {
        if (cache.size > 400) cache.clear();
        cache.set(key, spectrumHex(NM.map((_, i) => { let k = 0, s = 0; parts.forEach((c, j) => { k += c * table[j].K[i]; s += c * table[j].S; }); return unks(k / s); })));
    }
    return cache.get(key);
}
export const TUBES = PAINTS.map((_, i) => mixHex(unit(i)));
export const recipeText = parts => (parts ? parts.map((v, i) => (v ? `${v} ${PAINTS[i].name.toLowerCase()}` : "")).filter(Boolean).join(" + ") : "—");
export const lightness = hex => hexLab(hex)[0];
/** Rəngin «istiliyi»: +1 narıncı tərəf, −1 göy tərəf; boz rənglər 0-a yaxındır. */
export function temperature(hex) {
    const [, a, b] = hexLab(hex), chroma = Math.hypot(a, b);
    return Math.cos((hexHsv(hex).h - 25) * Math.PI / 180) * Math.min(1, chroma / 25);
}

// ── fırçalar ──
export const FLAT_ANGLE = -Math.PI / 4;
export const BRUSHES = [
    {id: "round", name: "Dəyirmi", cap: 60000},
    {id: "flat", name: "Yastı", cap: 80000},
    {id: "dry", name: "Quru fırça", cap: 36000},
];
/** Ucun vərəqdəki eni. pressure 0…1 (qələmin təzyiqi və ya yavaş hərəkət), dir — hərəkət istiqaməti (rad) və ya null. */
export function tipWidth(b, size, pressure, dir) {
    const p = clamp(pressure, 0, 1);
    if (b === 1) return size * (dir == null ? 0.6 : Math.max(0.2, Math.abs(Math.sin(dir - FLAT_ANGLE)))) * (0.85 + 0.15 * p);
    return b === 2 ? size * (0.7 + 0.3 * p) : size * (0.25 + 0.75 * p);
}
/** Siçan və barmaqda təzyiq yoxdur: yavaş çəkiş bərk basmaq kimidir. v — vahid/saniyə. */
export const pressureFromSpeed = v => clamp(1.08 - v / 1600, 0.1, 1);
/** Boyanın axını: ehtiyat dörddə birdən azalanda iz seyrəlir; quru fırça həmişə yarımçıq örtür. */
export const flow = (b, load) => (b === 2 ? 0.5 : 1) * (load >= 0.25 ? 1 : Math.max(0, load) / 0.25);
const cost = (p, q, cap) => Math.hypot(q.x - p.x, q.y - p.y) * (p.w + q.w) / 2 / cap;
const dab = (p, cap) => p.w * p.w * 0.5 / cap;

// ── çəkişin yazılışı: hər nöqtə 5 simvol (x, y — 2 simvol, en — 1 simvol; 36-lıq say) ──
const OFF = 100, LIM = 1295;
const qw = w => clamp(Math.round(w / 2), 1, 35) * 2;
const qp = (x, y, w) => ({x: clamp(Math.round(x), -OFF, LIM - OFF), y: clamp(Math.round(y), -OFF, LIM - OFF), w: qw(w)});
const two = v => (v + OFF).toString(36).padStart(2, "0");
export const encode = pts => pts.map(p => two(p.x) + two(p.y) + (p.w / 2).toString(36)).join("");
export function decode(text) {
    const out = [];
    for (let i = 0; i + 5 <= text.length; i += 5) out.push({x: parseInt(text.slice(i, i + 2), 36) - OFF, y: parseInt(text.slice(i + 2, i + 4), 36) - OFF, w: parseInt(text[i + 4], 36) * 2});
    return out;
}
/** Saxlanmış çəkişi yoxlayır: {b, s, r, l, p}. Yararsızdırsa null. */
export function cleanStroke(s) {
    if (!s || typeof s !== "object" || ![0, 1, 2].includes(s.b) || typeof s.p !== "string") return null;
    const r = reduce(s.r);
    if (!r || !/^([0-9a-z]{4}[1-9a-z])+$/.test(s.p) || s.p.length > 5 * MAX_POINTS) return null;
    return {b: s.b, s: Math.round(num(s.s, SIZE_MIN, SIZE_MAX, 36)), r, l: Math.round(num(s.l, 1, 100, 100)), p: s.p};
}
/** Çəkişin nöqtələri boya ehtiyatı ilə: [{x, y, w, load}]. Rəsm və tor eyni hesabı işlədir. */
export function walk(stroke) {
    const pts = decode(stroke.p), cap = BRUSHES[stroke.b].cap;
    let load = stroke.l / 100;
    pts.forEach((p, i) => { load -= i ? cost(pts[i - 1], p, cap) : dab(p, cap); p.load = Math.max(0, load); });
    return pts;
}
/**
 * Canlı çəkiş: add(x, y, təzyiq) nöqtə əlavə edir, boya sərf olunur. Boya və ya yer qurtaranda `ended` dolur.
 * Testlər də çəkişləri bununla qurur — səhnə ilə eyni yol.
 */
export function createTrace(b, size, recipe, load) {
    const cap = BRUSHES[b].cap, start = Math.round(clamp(load, 0, 1) * 100), pts = [];
    const api = {
        load: start / 100, ended: "",
        get count() { return pts.length; },
        add(x, y, pressure = 0.55) {
            if (api.ended) return false;
            const last = pts[pts.length - 1];
            if (!last) {
                const p = qp(x, y, tipWidth(b, size, pressure, null)), left = api.load - dab(p, cap);
                if (left <= 0) { api.ended = "empty"; return false; }
                pts.push(p); api.load = left;
                return true;
            }
            const dx = x - last.x, dy = y - last.y;
            if (Math.hypot(dx, dy) < SPACING) return false;
            const want = tipWidth(b, size, pressure, Math.atan2(dy, dx)), p = qp(x, y, last.w + (want - last.w) * (pts.length === 1 && b === 1 ? 1 : 0.5));
            if (pts.length === 1 && b === 1) last.w = p.w;                       // yastı fırça: ilk nöqtənin eni istiqamət bilinəndə düzəlir
            const left = api.load - cost(last, p, cap);
            if (left <= 0) { api.load = 0; api.ended = "empty"; return false; }
            pts.push(p); api.load = left;
            if (pts.length >= MAX_POINTS) api.ended = "long";
            return true;
        },
        stroke: () => ({b, s: size, r: recipe.slice(), l: start, p: encode(pts)}),
    };
    return api;
}
/** İzin uzunluğu və eninin dəyişməsi: əvvəlki və sonuncu dörddəbirin orta enləri. */
export function strokeStats(stroke) {
    const pts = decode(stroke.p);
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const q = Math.max(1, Math.floor(pts.length / 4)), avg = a => a.reduce((s, p) => s + p.w, 0) / a.length;
    const a = avg(pts.slice(0, q)), z = avg(pts.slice(-q));
    return {len, start: a, end: z, ratio: Math.max(a, z) / Math.min(a, z)};
}

// ── tor: hər xanada örtük (0…1) və sonuncu çəkişin nömrəsi ──
export const newGrid = () => ({cov: new Float32Array(GW * GH), own: new Int16Array(GW * GH).fill(-1)});
const scratch = new Float32Array(GW * GH);
export function deposit(grid, stroke, index) {
    const pts = walk(stroke), hit = [];
    for (let i = 0; i < pts.length; i++) {
        const q = pts[i], p = pts[Math.max(0, i - 1)], r = Math.max(p.w, q.w) / 2, dx = q.x - p.x, dy = q.y - p.y, L2 = dx * dx + dy * dy;
        const x0 = Math.max(0, Math.floor((Math.min(p.x, q.x) - r) / CELL)), x1 = Math.min(GW - 1, Math.floor((Math.max(p.x, q.x) + r) / CELL));
        const y0 = Math.max(0, Math.floor((Math.min(p.y, q.y) - r) / CELL)), y1 = Math.min(GH - 1, Math.floor((Math.max(p.y, q.y) + r) / CELL));
        for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
            const px = (cx + 0.5) * CELL, py = (cy + 0.5) * CELL, t = L2 ? clamp(((px - p.x) * dx + (py - p.y) * dy) / L2, 0, 1) : 1;
            if (Math.hypot(px - p.x - t * dx, py - p.y - t * dy) > (p.w + (q.w - p.w) * t) / 2) continue;
            const a = flow(stroke.b, p.load + (q.load - p.load) * t), k = cy * GW + cx;
            if (a > scratch[k]) { if (!scratch[k]) hit.push(k); scratch[k] = a; }
        }
    }
    for (const k of hit) {
        const a = scratch[k]; scratch[k] = 0;
        if (a >= 0.4 || grid.own[k] < 0) grid.own[k] = index;
        grid.cov[k] = Math.min(1, grid.cov[k] + a);
    }
    return grid;
}
export function rasterize(strokes) { const g = newGrid(); strokes.forEach((s, i) => deposit(g, s, i)); return g; }

// ── fiqurlar (vahid koordinatlarda); grow > 0 — kənara çıxma payı ──
const rect = (x, y, w, h) => ({kind: "rect", x, y, w, h, inside: (px, py, g = 0) => px >= x - g && px <= x + w + g && py >= y - g && py <= y + h + g});
export const WHEEL = {x: 500, y: 368, r0: 105, r1: 300};
const sector = k => ({kind: "sector", k, inside(px, py) { const d = Math.hypot(px - WHEEL.x, py - WHEEL.y); if (d < WHEEL.r0 || d > WHEEL.r1) return false; const a = ((Math.atan2(py - WHEEL.y, px - WHEEL.x) * 180 / Math.PI + 120) % 360 + 360) % 360; return Math.floor(a / 60) === k; }});
/** Çarxın altı dilimi yuxarıdan saat əqrəbi istiqamətində: sarı, narıncı, qırmızı, bənövşəyi, göy, yaşıl. */
export const SECTORS = [{paint: Y}, {name: "Narıncı", mix: [Y, R]}, {paint: R}, {name: "Bənövşəyi", mix: [R, B]}, {paint: B}, {name: "Yaşıl", mix: [B, Y]}].map((s, k) => ({...s, ...sector(k)}));
export const LEAF = {x: 500, y: 368, r: 260, d: 120, kind: "leaf", inside: (px, py, g = 0) => Math.hypot(px - 500, py - 368 + 120) <= 260 + g && Math.hypot(px - 500, py - 368 - 120) <= 260 + g};
export const COLS = Array.from({length: 5}, (_, i) => rect(125 + 150 * i, 268, 150, 200));
export const STEPS = Array.from({length: 5}, (_, i) => rect(110 + 160 * i, 298, 140, 140));
export const TEXTURE = rect(150, 258, 700, 220);

/** Fiqurun içindəki xanalar: örtülmüş pay, toxunulmuş pay, orta örtük, üstün resept və quru fırçanın payı. */
export function regionStats(grid, strokes, shape) {
    let cells = 0, covered = 0, touched = 0, sum = 0, dry = 0;
    const tally = new Map();
    for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++) {
        if (!shape.inside((cx + 0.5) * CELL, (cy + 0.5) * CELL)) continue;
        const k = cy * GW + cx, c = grid.cov[k], s = strokes[grid.own[k]];
        cells++; sum += c;
        if (c > 0 && s) { touched++; if (s.b === 2) dry++; }
        if (c >= 0.5 && s) { covered++; const key = s.r.join(); tally.set(key, (tally.get(key) || 0) + 1); }
    }
    let top = null, best = 0;
    for (const [key, n] of tally) if (n > best) { best = n; top = key.split(",").map(Number); }
    return {cells, cover: cells ? covered / cells : 0, touch: cells ? touched / cells : 0, mean: cells ? sum / cells : 0, dry: touched ? dry / touched : 0, recipe: top};
}
/** Fiqurdan kənarda boyanmış xanalar (kənarın `grow` vahidlik zolağı sayılmır). */
export function spill(grid, shape, grow = 10) {
    let n = 0;
    for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++) if (grid.cov[cy * GW + cx] >= 0.5 && !shape.inside((cx + 0.5) * CELL, (cy + 0.5) * CELL, grow)) n++;
    return n;
}
/** Qarışıq yalnız bu iki boyadandır və hər birinin payı beşdə birdən az deyil. */
export const isMixOf = (r, a, b) => !!r && r[a] > 0 && r[b] > 0 && r.every((v, i) => v === 0 || i === a || i === b) && Math.min(r[a], r[b]) / (r[a] + r[b]) >= 0.2;
const chroma = r => reduce([r[Y], r[R], r[B], 0, 0]);

// ── vərəqlər və tapşırıqlar ──
const pct = v => `${Math.round(v * 100)} %`, sgn = v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1).replace(".", ",");
export const LIMIT = {len: 400, ratio: 2, cover: 0.6, fill: 0.9, spill: 0.05, tempStep: 0.1, lightStep: 2, dryMin: 0.3, dryMax: 0.75};
export const SHEETS = [
    {id: "line", task: "stroke", name: "İz", hint: "Dəyirmi fırça ilə bir çəkişdə nazikdən qalına keçin: sürətli çəkəndə iz nazilir, yavaş çəkəndə (qələmi bərk basanda) qalınlaşır."},
    {id: "wheel", task: "wheel", name: "Çarx", hint: "Sarı, qırmızı və göy çarxda hazırdır. Qonşu iki əsas rəngi qabda qarışdırıb aralarındakı boş dilimi boyayın."},
    {id: "leaf", task: "fill", name: "Forma", hint: "Yarpağı doldurun, amma konturdan çıxmayın: kənarlarda fırçanı kiçildin."},
    {id: "warm", task: "gradient", name: "Keçid", hint: "Beş zolağı soldan sağa isti rəngdən soyuq rəngə düzün: məsələn narıncı, sarı, sarı-yaşıl, yaşıl, göy."},
    {id: "tone", task: "tint", name: "Çalar", hint: "Ortaya təmiz rəng çəkin. Sola ağ qatıb açın (ən solda daha açıq), sağa qara qatıb tündləşdirin (ən sağda daha tünd)."},
    {id: "tex", task: "dry", name: "Faktura", hint: "Quru fırça ilə zolağı bir dəfə keçin: tüklərin arasından kağız görünməlidir. Eyni yeri təkrar boyasanız faktura itər."},
    {id: "free", task: null, name: "Sərbəst", hint: "Boş vərəq: öyrəndiklərinizlə istədiyinizi çəkin."},
];
const line = (text, ok) => ({text, ok});
const CHECK = {
    line(grid, strokes) {
        let best = null;
        for (const s of strokes) { if (s.b !== 0) continue; const q = strokeStats(s); if (q.len >= LIMIT.len && (!best || q.ratio > best.ratio)) best = q; }
        if (!best) return [line(strokes.some(s => s.b === 0) ? "İz qısadır: vərəqin eninin ən azı 40 %-i qədər çəkin" : "Dəyirmi fırça ilə uzun bir iz çəkin", false)];
        return [line("İz kifayət qədər uzundur", true), line(`Qalın ucu nazik ucundan ${(Math.round(best.ratio * 10) / 10).toString().replace(".", ",")} dəfə enlidir (ən azı ${LIMIT.ratio} dəfə olmalıdır)`, best.ratio >= LIMIT.ratio)];
    },
    wheel(grid, strokes) {
        return SECTORS.filter(s => s.mix).map(s => {
            const q = regionStats(grid, strokes, s), mixed = isMixOf(q.recipe, s.mix[0], s.mix[1]);
            return line(`${s.name}: ${pct(q.cover)} boyanıb` + (q.recipe ? (mixed ? ", qarışıq düzgündür" : `, qarışıq uyğun deyil (${recipeText(q.recipe)})`) : ""), q.cover >= LIMIT.cover && mixed);
        });
    },
    leaf(grid, strokes) {
        const q = regionStats(grid, strokes, LEAF), out = spill(grid, LEAF) / q.cells;
        return [line(`Yarpağın ${pct(q.cover)}-i boyanıb (ən azı 90 %)`, q.cover >= LIMIT.fill), line(`Kənara çıxan boya: ${pct(out)} (ən çoxu 5 %)`, q.cover > 0 && out <= LIMIT.spill)];
    },
    warm(grid, strokes) {
        const t = COLS.map(c => { const q = regionStats(grid, strokes, c); return q.cover >= LIMIT.cover && q.recipe ? temperature(mixHex(q.recipe)) : null; }), n = t.filter(v => v != null).length;
        const out = [line(`Boyanmış zolaq: ${n} / 5`, n === 5)];
        if (n) out.push(line(`İstilik: ${t.map(v => (v == null ? "…" : sgn(v))).join(" → ")}`, n === 5 && t.every((v, i) => !i || t[i - 1] - v >= LIMIT.tempStep)));
        if (n === 5) out.push(line("Solda isti (+0,5-dən çox), sağda soyuq (−0,5-dən az) rəng", t[0] >= 0.5 && t[4] <= -0.5));
        return out;
    },
    tone(grid, strokes) {
        const r = STEPS.map(c => { const q = regionStats(grid, strokes, c); return q.cover >= LIMIT.cover ? q.recipe : null; }), n = r.filter(Boolean).length, out = [line(`Boyanmış xana: ${n} / 5`, n === 5)];
        if (n < 5) return out;
        const base = chroma(r[2]), pure = !!base && !r[2][W] && !r[2][K], same = !!base && r.every(x => { const c = chroma(x); return !!c && c.join() === base.join(); }), L = r.map(x => lightness(mixHex(x)));
        out.push(line("Ortada ağsız və qarasız təmiz rəng, hər xanada eyni əsas rəng", pure && same));
        out.push(line("Solda yalnız ağ, sağda yalnız qara qatılıb", [0, 1].every(i => r[i][W] > 0 && !r[i][K]) && [3, 4].every(i => r[i][K] > 0 && !r[i][W])));
        out.push(line(`Açıqlıq L*: ${L.map(v => Math.round(v)).join(" → ")} (hər addım ən azı ${LIMIT.lightStep})`, L.every((v, i) => !i || L[i - 1] - v >= LIMIT.lightStep)));
        return out;
    },
    tex(grid, strokes) {
        const q = regionStats(grid, strokes, TEXTURE);
        return [line(`Zolağın ${pct(q.touch)}-nə fırça dəyib (ən azı 85 %)`, q.touch >= 0.85), line(`Örtük: ${pct(q.mean)} (30–75 % arası: kağız görünməlidir)`, q.mean >= LIMIT.dryMin && q.mean <= LIMIT.dryMax), line("İz quru fırça ilə çəkilib", q.touch > 0 && q.dry >= 0.8)];
    },
    free: () => [],
};
/** Vərəqin vəziyyəti: {done, lines: [{text, ok}]}. */
export function check(sheetId, grid, strokes) {
    const lines = CHECK[sheetId](grid, strokes);
    return {done: lines.length > 0 && lines.every(l => l.ok), lines};
}
export const points = strokes => strokes.reduce((n, s) => n + s.p.length / 5, 0);
