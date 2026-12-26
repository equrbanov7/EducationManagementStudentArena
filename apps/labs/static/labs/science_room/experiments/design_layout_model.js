// Kompozisiya və tor — məntiq (DOM yoxdur): vizual çəki və moment, tarazlıq, güc nöqtələri, hizalanma xətləri, boşluqla qruplar.
// Kadr 120 × 80 vahiddir (3 : 2). Element: {id, x, y — sol üst künc, w, h, tone — tündlük 0…1, kind, text}.
export const W = 120, H = 80, MARGIN = 4;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PHI = (Math.sqrt(5) - 1) / 2;                 // 0,618
export const cx = e => e.x + e.w / 2, cy = e => e.y + e.h / 2;
const FILL = {circle: Math.PI / 4, text: 0.55, title: 0.7};   // qutunun nə qədəri boyadır (mətn üçün təxmini)

// ── çəki ─────────────────────────────────────────────────────────────────
/** Vizual çəki (şərti vahid): sahə × tündlük. */
export const mass = e => e.w * e.h * (FILL[e.kind] ?? 1) * e.tone / 10;
/** Oxa görə momentlər: çəki × məsafə. offset — ağırlıq mərkəzinin oxdan sürüşməsi, kadrın yarı eninə nisbətdə (−1…1). */
export function balance(items) {
    let left = 0, right = 0, m = 0, my = 0; for (const e of items) { const k = mass(e), d = cx(e) - W / 2; m += k; my += k * cy(e); if (d < 0) left -= k * d; else right += k * d; }
    return {left, right, m, offset: m ? (right - left) / m / (W / 2) : 0, gx: m ? W / 2 + (right - left) / m : W / 2, gy: m ? my / m : H / 2};
}

// ── bölgülər ─────────────────────────────────────────────────────────────
export const GUIDES = [{value: "none", label: "Xətsiz"}, {value: "third", label: "Üçdə bir"}, {value: "gold", label: "Qızıl"}, {value: "diag", label: "Diaqonal"}];
export const cuts = kind => (kind === "gold" ? [1 - PHI, PHI] : [1 / 3, 2 / 3]);
export const powerPoints = kind => cuts(kind).flatMap(a => cuts(kind).map(b => ({x: a * W, y: b * H})));
/** Diaqonallar və hər künc üçün qarşı diaqonala endirilən perpendikulyar. */
export function diagonals() {
    const foot = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy); return {x: a.x + t * dx, y: a.y + t * dy}; };
    const A = {x: 0, y: 0}, B = {x: W, y: 0}, C = {x: W, y: H}, D = {x: 0, y: H};
    return {main: [[A, C], [D, B]], perp: [[B, foot(B, A, C)], [D, foot(D, A, C)], [A, foot(A, D, B)], [C, foot(C, D, B)]]};
}
export const toPoint = (p, kind) => Math.min(...powerPoints(kind).map(q => Math.hypot(q.x - p.x, q.y - p.y)));

// ── yerləşmə ─────────────────────────────────────────────────────────────
/** İki düzbucağın arasındakı ən qısa məsafə (üst-üstədirsə 0). */
export const gap = (a, b) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
export const overlaps = items => items.some((a, i) => items.slice(i + 1).some(b => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.3 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.3));
export const inFrame = (items, m = MARGIN) => items.every(e => e.x >= m - 0.05 && e.y >= m - 0.05 && e.x + e.w <= W - m + 0.05 && e.y + e.h <= H - m + 0.05);
/** Sol kənarların əmələ gətirdiyi hizalanma xətləri (0,6 vahidə qədər fərq bir xətt sayılır). */
export function lines(items) { const out = []; for (const x of items.map(e => e.x).sort((a, b) => a - b)) if (!out.length || x - out.at(-1) > 0.6) out.push(x); return out; }
/** Boş sahənin payı: 1 vahidlik damalarla, üst-üstə düşən yer bir dəfə sayılır. */
export function blank(items) { let used = 0; for (let y = 0.5; y < H; y++) for (let x = 0.5; x < W; x++) if (items.some(e => (e.kind === "circle" ? Math.hypot((x - cx(e)) / e.w, (y - cy(e)) / e.h) <= 0.5 : x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h))) used++; return 1 - used / (W * H); }
/** Qruplar: inner — qrupu bir yerdə saxlayan ən böyük ara, outer — qruplararası ən kiçik ara. */
export function grouping(items) {
    let inner = 0, outer = Infinity; const names = [...new Set(items.map(e => e.group))];
    for (const n of names) { const all = items.filter(e => e.group === n), inn = [all[0]], rest = all.slice(1); while (rest.length) { let best = [Infinity, 0]; rest.forEach((r, i) => inn.forEach(a => { const d = gap(a, r); if (d < best[0]) best = [d, i]; })); inner = Math.max(inner, best[0]); inn.push(...rest.splice(best[1], 1)); } }
    items.forEach((a, i) => items.slice(i + 1).forEach(b => { if (a.group !== b.group) outer = Math.min(outer, gap(a, b)); }));
    return {inner, outer, times: outer / Math.max(inner, 0.5)};
}
/** Güzgü cütü: eyni hündürlük, oxdan eyni məsafə. Qayıdan ədəd — ən böyük fərq (vahid). */
export const mirrorError = (a, b) => Math.max(Math.abs(cy(a) - cy(b)), Math.abs(cx(a) + cx(b) - W));

// ── səhnələr ─────────────────────────────────────────────────────────────
const el = (id, x, y, w, h, tone, kind = "rect", more = {}) => ({id, x, y, w, h, tone, kind, ...more});
export const PHOTO = {w: 190, h: 126, fx: 99, fy: 62};    // dəniz şəkli kadrdan böyükdür; fx, fy — yelkənli
export const SCENES = [
    {k: "sym", label: "Simmetriya", title: "Simmetrik tarazlıq", items: () => [el("a1", 10, 8, 20, 24, 0.85, "rect", {pair: "a"}), el("a2", 40, 46, 20, 24, 0.85, "rect", {pair: "a"}), el("b1", 66, 10, 14, 14, 0.5, "circle", {pair: "b"}), el("b2", 92, 52, 14, 14, 0.5, "circle", {pair: "b"}), el("t", 6, 38, 34, 8, 0.7, "title", {text: "GÜZGÜ", mid: true})]},
    {k: "asym", label: "Asimmetriya", title: "Asimmetrik tarazlıq", tone: true, items: () => [el("big", 10, 22, 32, 32, 0.6, "circle", {lock: true}), el("s1", 46, 10, 13, 13, 0.9), el("s2", 48, 56, 16, 12, 0.5), el("s3", 44, 34, 8, 14, 0.35)]},
    {k: "focus", label: "Diqqət", title: "Diqqət nöqtəsi", items: () => [], photo: true},
    {k: "align", label: "Hizalanma", title: "Hizalanma xətləri", items: () => [el("t", 14, 6, 38, 9, 0.85, "title", {text: "Bağ evi"}), el("p", 23, 20, 44, 27, 0.6, "photo"), el("x1", 71, 9, 38, 11, 0.45, "text"), el("x2", 78, 25, 34, 11, 0.45, "text"), el("x3", 8, 53, 42, 14, 0.45, "text"), el("b", 84, 56, 26, 11, 0.8, "button", {text: "Baxın"})]},
    {k: "group", label: "Qruplar", title: "Boşluqla qruplaşdırma", items: () => {
        const t = [["Rəsm dərsi", 0], ["Şənbə", 1], ["8 manat", 2], ["saat 11:00", 1], ["tələbəyə 5", 2], ["Suluboya", 0], ["Bilet al", 2], ["Natürmort", 0], ["Sənət evi", 1]];
        return t.map(([text, group], i) => el("g" + i, 8 + (i % 3) * 37, 11 + Math.floor(i / 3) * 24, 30, 10, 0.5, "chip", {text, group})); }},
    {k: "page", label: "Vərəq", title: "Yekun vərəq", tone: true, size: true, items: () => [el("p", 34, 26, 46, 32, 0.6, "photo"), el("t", 8, 6, 46, 9, 0.85, "title", {text: "Açıq səma"}), el("x", 62, 62, 40, 13, 0.45, "text"), el("b", 12, 63, 24, 9, 0.8, "button", {text: "Gəlin"}), el("c", 94, 12, 14, 14, 0.7, "circle")]},
];
export const sceneOf = k => SCENES.find(s => s.k === k);
export const GOALS = {balance: 0.03, page: 0.05, mirror: 1.2, away: 15, focus: 2, art: 2.5, times: 2};
/** Yelkənlinin kadrdakı yeri; pan — şəklin sol üst küncünün yeri (≤ 0). */
export const boat = pan => ({x: PHOTO.fx + pan.x, y: PHOTO.fy + pan.y});
export const clampPan = p => ({x: clamp(p.x, W - PHOTO.w, 0), y: clamp(p.y, H - PHOTO.h, 0)});

/** Səhnənin şərtləri: [ödənibmi, mətn]. fmt — ədəd yazılışı. */
export function check(k, items, pan, fmt = String) {
    const b = balance(items), by = id => items.find(e => e.id === id), pc = v => `${fmt(Math.abs(v) * 100, 1)} %`, tidy = [!overlaps(items) && inFrame(items), "Üst-üstə düşmür, kənardan 4 vahid qalır"];
    if (k === "sym") {
        const p = n => mirrorError(...items.filter(e => e.pair === n)), a = p("a"), c = p("b"), t = Math.abs(cx(by("t")) - W / 2);
        return [[a <= GOALS.mirror, `Düzbucaqlılar güzgü kimidir (fərq ${fmt(a, 1)})`], [c <= GOALS.mirror, `Dairələr güzgü kimidir (fərq ${fmt(c, 1)})`], [t <= GOALS.mirror, `Başlıq oxun üstündədir (fərq ${fmt(t, 1)})`], tidy];
    }
    if (k === "asym") { const d = Math.abs(cx(by("big")) - W / 2); return [[d >= GOALS.away, `Böyük dairə oxdan ≥ 15 vahid (${fmt(d, 0)})`], [Math.abs(b.offset) <= GOALS.balance, `Sürüşmə ən çoxu 3 % (${pc(b.offset)})`], tidy]; }
    if (k === "focus") { const q = boat(pan), d = toPoint(q, "third"); return [[d <= GOALS.focus, `Yelkənli üçdə bir kəsişməsindədir (${fmt(d, 1)})`], [q.x < W / 2, `Qabağında yer arxadan çoxdur (${fmt((1 - q.x / W) * 100, 0)} %)`]]; }
    if (k === "align") { const n = lines(items).length; return [[n <= 2, `Sol kənarlar ən çoxu 2 xətdədir (indi ${n})`], tidy]; }
    if (k === "group") { const g = grouping(items); return [[g.times >= GOALS.times, `Qrup arası ən azı 2 dəfə genişdir (${fmt(g.times, 1)})`], tidy]; }
    const p = by("p"), d = Math.min(toPoint({x: cx(p), y: cy(p)}, "third"), toPoint({x: cx(p), y: cy(p)}, "gold")), free = blank(items), n = lines([by("t"), by("x"), by("b")]).length;
    return [[d <= GOALS.art, `Şəklin mərkəzi güc nöqtəsindədir (${fmt(d, 1)})`], [Math.abs(b.offset) <= GOALS.page, `Sürüşmə ən çoxu 5 % (${pc(b.offset)})`], [n === 1, `Başlıq, mətn, düymə bir xətdə (indi ${n})`], [free >= 0.5 && free <= 0.75, `Boşluq 50–75 % (${fmt(free * 100, 0)} %)`], tidy];
}
const KIND = {rect: "Düzbucaqlı", circle: "Dairə", photo: "Şəkil", text: "Mətn"};
export function nameOf(items, e) { if (e.text) return e.text; const same = items.filter(o => o.kind === e.kind && !o.text); return KIND[e.kind] + (same.length > 1 ? " " + (same.indexOf(e) + 1) : ""); }
export const done = rows => rows.every(r => r[0]);
/** Yapışma: sol kənar başqa elementin sol kənarına 1,4 vahiddən yaxındırsa, onun üstünə düşür. */
export function snapLeft(items, e, x, reach = 1.4) { let best = null; for (const o of items) if (o !== e && Math.abs(o.x - x) <= reach && (best == null || Math.abs(o.x - x) < Math.abs(best - x))) best = o.x; return best; }

// ── bərpa ────────────────────────────────────────────────────────────────
export const PAN0 = {x: -40, y: -23};
export const START = () => ({scene: "sym", guide: "none", items: Object.fromEntries(SCENES.map(s => [s.k, s.items()])), pan: {...PAN0}});
export const LIMIT = {tone: [0.15, 1], size: [0.7, 1.4]};
export function restore(raw) {
    const s = START(); if (!raw || typeof raw !== "object") return s;
    if (sceneOf(raw.scene)) s.scene = raw.scene; if (GUIDES.some(g => g.value === raw.guide)) s.guide = raw.guide;
    if (Number.isFinite(raw.pan?.x) && Number.isFinite(raw.pan?.y)) s.pan = clampPan(raw.pan);
    for (const sc of SCENES) s.items[sc.k].forEach((e, i) => {
        const r = raw.items?.[sc.k]?.[i]; if (!r || r.id !== e.id) return; const k = sc.size && Number.isFinite(r.w) ? clamp(r.w / e.w, ...LIMIT.size) : 1; e.w *= k; e.h *= k;
        if (sc.tone && !e.lock && Number.isFinite(r.tone)) e.tone = clamp(r.tone, ...LIMIT.tone); if (Number.isFinite(r.x)) e.x = clamp(r.x, 0, W - e.w); if (Number.isFinite(r.y)) e.y = clamp(r.y, 0, H - e.h);
    });
    return s;
}
