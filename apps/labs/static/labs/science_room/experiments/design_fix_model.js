// Əvvəl və sonra · ölçmə: kontrast (WCAG 2 düsturu), düzülmə xətləri, boşluq, iyerarxiya və şrift sayı.
// Hərflərin eni kənardan verilən em(sətir, şrift, qalın, ölçü) funksiyası ilə gəlir (ölçüyə bölünmüş en; brauzerdə real şrift, yoxlamada sadə funksiya).
import {WORKS} from "./design_fix_works.js";
export {WORKS};
export const FONTS = ["sans", "serif", "mono", "hand", "wide"], FONT_NAMES = {sans: "Sans", serif: "Serif", mono: "Mono", hand: "Əl yazısı", wide: "İri"};
export const CRITERIA = ["contrast", "align", "space", "order", "fonts"], NAMES = {contrast: "Kontrast", align: "Hizalanma", space: "Boşluq", order: "İyerarxiya", fonts: "Şrift sayı"};
export const KINDS = {contrast: "Zəif kontrast", photo: "Şəkil üstündə itən mətn", crowd: "Sıxlıq, kənara yapışma", align: "Hizadan kənar", fonts: "Artıq şrift", order: "Səhv iyerarxiya"};
export const LH = 1.25, STEP = 1.25, VEIL = 0.6, LINES = 2, TOL = 4;
export const GOAL = {find: 5, kinds: 4, miss: 2, each: 80, total: 90, diff: 3};
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);

// ── rəng ────────────────────────────────────────────────────────────────
export const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** WCAG 2: (açıq + 0,05) / (tünd + 0,05). */
export const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** İşin şəkli düsturla qurulur (u, v — 0…1): kətan da, kontrast ölçüsü də eyni rəngi alır. */
export function imageAt(kind, u, v) {
    if (kind === "hills") {
        if (v > 0.86 + 0.03 * Math.sin(u * 9 + 1)) return [24, 23, 42];
        if (v > 0.7 + 0.06 * Math.sin(u * 5 + 0.4) + 0.02 * Math.sin(u * 17)) return [52, 44, 76];
        if (v > 0.53 + 0.09 * Math.sin(u * 4 + 2.6) + 0.015 * Math.sin(u * 23)) return [134, 88, 108];
        const d = Math.hypot(u - 0.74, v - 0.2), sky = mix([248, 231, 190], [241, 172, 122], clamp(v / 0.6, 0, 1));
        return d < 0.085 ? [255, 249, 226] : mix(sky, [255, 246, 214], clamp(1 - (d - 0.085) / 0.16, 0, 1) * 0.6);
    }
    let c = mix([58, 34, 84], [20, 12, 34], v);
    for (const [x, tilt] of [[0.16, 0.24], [0.5, 0], [0.86, -0.26]]) { const half = 0.03 + v * 0.13, d = Math.abs(u - x - tilt * v) / half; if (d < 1) c = mix(c, [255, 222, 150], (1 - d * d * 0.55) * (0.95 - 0.35 * v)); }
    return v > 0.9 ? mix(c, [92, 54, 40], 0.75) : c;
}
/** Bu nöqtədə mətnin altındakı rəng: kağız və ya şəkil, üstəlik örtük (müsbət — tünd, mənfi — açıq). */
export function under(W, d, x, y) {
    const im = W.image, paper = W.papers ? rgb(W.papers[d.bg]) : [255, 255, 255];
    if (!im || x < im.x || y < im.y || x > im.x + im.w || y > im.y + im.h) return paper;
    const c = imageAt(im.kind, (x - im.x) / im.w, (y - im.y) / im.h);
    return d.veil ? mix(c, d.veil > 0 ? [12, 10, 20] : [255, 255, 255], Math.abs(d.veil)) : c;
}

// ── yerləşmə ─────────────────────────────────────────────────────────────
export function box(e, em) {
    const w = Math.max(...e.text.map(t => em(t, e.font, e.bold, e.size))) * e.size, x = e.align === "center" ? e.x - w / 2 : e.align === "right" ? e.x - w : e.x;
    return {x, y: e.y + 0.12 * e.size, w, h: e.text.length * e.size * LH - 0.24 * e.size};
}
/** Düzülmə növü dəyişəndə mətn yerində qalır, yalnız dayaq xətti köçür. */
export function realign(e, align, em) { const b = box(e, em); e.align = align; e.x = align === "center" ? b.x + b.w / 2 : align === "right" ? b.x + b.w : b.x; }
export const distance = (a, b) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
/** Mətnin altında ən zəif 10 %-lik yerdəki kontrast. */
export function contrastOf(W, d, e, b) {
    const ink = lum(rgb(W.inks[e.color])), v = [];
    for (let j = 0; j < 6; j++) for (let i = 0; i < 30; i++) v.push(ratio(ink, lum(under(W, d, clamp(b.x + (b.w * (i + 0.5)) / 30, 0, W.w), clamp(b.y + (b.h * (j + 0.5)) / 6, 0, W.h)))));
    v.sort((p, q) => p - q); return v[Math.floor(v.length * 0.1)];
}
export const isLarge = (W, e) => e.size >= W.large || (e.bold && e.size >= (W.large * 14) / 18);
const onImage = (W, b) => { const i = W.image; return !!i && b.x < i.x + i.w && b.x + b.w > i.x && b.y < i.y + i.h && b.y + b.h > i.y; };
export function axes(els) {
    const out = [];
    for (const e of els) { const a = out.find(q => q.align === e.align && Math.abs(q.x - e.x) <= TOL); if (a) a.ids.push(e.id); else out.push({align: e.align, x: e.x, ids: [e.id]}); }
    return out;
}

/** İşin beş meyar üzrə ölçüsü: hər biri 0…100, ümumi qiymət onların ortasıdır. d: {els, bg, veil}. */
export function measure(id, d, em) {
    const W = WORKS[id], E = d.els, B = Object.fromEntries(E.map(e => [e.id, box(e, em)])), n = E.length, issue = Object.fromEntries(E.map(e => [e.id, new Set()]));
    // kontrast
    const con = {}; for (const e of E) { const v = contrastOf(W, d, e, B[e.id]), need = isLarge(W, e) ? 3 : 4.5; con[e.id] = {v, need, ok: v >= need}; if (v < need) issue[e.id].add(onImage(W, B[e.id]) ? "photo" : "contrast"); }
    const pass = E.filter(e => con[e.id].ok).length, weak = E.reduce((a, e) => (con[e.id].v / con[e.id].need < con[a.id].v / con[a.id].need ? e : a));
    // hizalanma
    const ax = axes(E), extra = Math.max(0, ax.length - LINES); if (extra) for (const a of ax) if (a.ids.length === 1) issue[a.ids[0]].add("align");
    // boşluq
    const M = W.margin - 0.5, out = E.filter(e => { const b = B[e.id]; return b.x < M || b.y < M || b.x + b.w > W.w - M || b.y + b.h > W.h - M; }).map(e => e.id);
    const tight = new Set(); E.forEach((a, i) => E.slice(i + 1).forEach(b => { if (distance(B[a.id], B[b.id]) < W.gap) { tight.add(a.id); tight.add(b.id); } }));
    for (const k of [...out, ...tight]) issue[k].add("crowd");
    const groups = [...new Set(E.map(e => e.grp))].filter(g => E.filter(e => e.grp === g).length > 1), loose = groups.filter(g => {
        const mine = E.filter(e => e.grp === g), rest = E.filter(e => e.grp !== g), inner = Math.max(...mine.map(a => Math.min(...mine.filter(b => b !== a).map(b => distance(B[a.id], B[b.id]))))), outer = Math.min(...mine.flatMap(a => rest.map(b => distance(B[a.id], B[b.id]))));
        return outer < Math.max(inner, 1) * 1.3;
    });
    const space = (100 * ((n - out.length) / n + (n - tight.size) / n + (groups.length - loose.length) / groups.length)) / 3;
    // iyerarxiya
    const bad = {}; let pairs = 0, good = 0; E.forEach(a => E.forEach(b => { if (a.lvl >= b.lvl) return; pairs++; if (a.size >= b.size * STEP - 1e-6) good++; else for (const e of [a, b]) { bad[e.id] = (bad[e.id] || 0) + 1; if (a.size < b.size) issue[e.id].add("order"); } }));
    for (const e of E) if (bad[e.id] >= E.filter(q => q.lvl !== e.lvl).length / 2) issue[e.id].add("order");
    // şriftlər
    const used = {}; E.forEach(e => { used[e.font] = (used[e.font] || 0) + 1; }); const fam = Object.keys(used).sort((a, b) => used[b] - used[a]), top = used[fam[0]];
    if (fam.length > 2) for (const e of E) if (used[e.font] < top || top === 1) issue[e.id].add("fonts");
    const score = {contrast: (100 * pass) / n, align: Math.max(0, 100 - 25 * extra), space, order: (100 * good) / pairs, fonts: [100, 100, 100, 60, 30, 0][fam.length]};
    return {score, total: CRITERIA.reduce((s, k) => s + score[k], 0) / CRITERIA.length, boxes: B, contrast: con, weak: weak.id, pass, axes: ax, out, tight: [...tight], groups, loose, good, pairs, fams: fam, issue, n};
}
export const ready = r => r.total >= GOAL.total && CRITERIA.every(k => r.score[k] >= GOAL.each);

/** İki həll nə qədər fərqlidir: yeri, ölçüsü, rəngi, şrifti və ya düzülüşü dəyişən mətnlər, üstəlik fon. */
export function difference(id, a, b) {
    const W = WORKS[id]; let n = a.bg !== b.bg || Math.abs(a.veil - b.veil) > 0.2 ? 1 : 0;
    a.els.forEach((p, i) => { const q = b.els[i]; if (p.color !== q.color || p.font !== q.font || p.align !== q.align || Math.abs(p.x - q.x) > W.w * 0.08 || Math.abs(p.y - q.y) > W.h * 0.08 || Math.max(p.size, q.size) / Math.min(p.size, q.size) > 1.15) n++; });
    return n;
}
export const original = id => ({els: WORKS[id].els.map(e => ({...e, text: e.text.slice()})), bg: WORKS[id].bg, veil: WORKS[id].veil});
const KEYS = ["x", "y", "size", "font", "bold", "color", "align"];
export const slim = d => ({bg: d.bg, veil: d.veil, els: d.els.map(e => Object.fromEntries(KEYS.map(k => [k, e[k]])))});
export function revive(id, s) {
    const W = WORKS[id], d = original(id); if (!s || typeof s !== "object") return d;
    if (W.papers) d.bg = Math.round(num(s.bg, 0, W.papers.length - 1, d.bg)); if (W.image) d.veil = num(s.veil, -VEIL, VEIL, 0);
    if (Array.isArray(s.els)) d.els.forEach((e, i) => { const q = s.els[i]; if (!q || typeof q !== "object") return; e.x = num(q.x, 0, W.w, e.x); e.y = num(q.y, -20, W.h, e.y); e.size = num(q.size, ...W.size, e.size); if (FONTS.includes(q.font)) e.font = q.font; if (typeof q.bold === "boolean") e.bold = q.bold; e.color = Math.round(num(q.color, 0, 5, e.color)); if (["left", "center", "right"].includes(q.align)) e.align = q.align; });
    return d;
}
/** Hansı tapşırıqlar bağlanır. S: {now, found, miss, slots} — hər biri iş üzrə. */
export function solved(id, r, S, em) {
    const out = [], s = r.score, f = S.found[id] || [], full = k => s[k] > 99.9;
    if (f.length >= GOAL.find && new Set(f.map(q => q.split(":")[1])).size >= GOAL.kinds && (S.miss[id] || 0) <= GOAL.miss) out.push("find");
    if (id === "post" && full("contrast")) out.push("photo");
    if (id === "card" && full("align") && full("fonts") && full("space")) out.push("card");
    if (id === "menu" && full("space") && full("order")) out.push("menu");
    if (id === "poster" && ready(r)) out.push("poster");
    const [a, b] = S.slots[id] || []; if (a && b && ready(measure(id, a, em)) && ready(measure(id, b, em)) && difference(id, a, b) >= GOAL.diff) out.push("two-ways");
    return out;
}
