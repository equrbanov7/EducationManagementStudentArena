// İnterfeys dizaynı — təmiz model: telefon ekranının komponentləri (dp), toxunma hədəfləri, aralıq, baş barmaq zonası,
// WCAG kontrastı, ekranlar arası axın (ən qısa yol) və şərti istifadəçi modeli. DOM yoxdur.
// Hədlər: Apple HIG — ən azı 44 pt, Material Design — ən azı 48 dp və aralıqda 8 dp; mətn kontrastı WCAG 2 — 4,5 : 1.
// İstifadəçi modeli ŞƏRTİDİR: vaxt Fitts qanununun formasındadır (t = a + b·log₂(D/W + 1)), əmsallar sadələşdirilib.
import {clamp, contrast, num} from "./design_color_model.js";
export {clamp, contrast};

export const SCREEN = {w: 360, h: 600}, STEP = 4;
export const MIN_TAP = 44, MIN_MAIN = 48, MIN_GAP = 8, MIN_CONTRAST = 4.5;
export const INKS = ["#1f2a37", "#ffffff", "#8d98a5", "#c2452d", "#1f5f8b", "#e2b13c"];
export const FILLS = ["#ffffff", "#f3e9d8", "#f2b632", "#c2452d", "#1f5f8b", "#26323e"];
export const TYPES = {
    title: {name: "Başlıq", text: ["Çinar kafesi"], min: [120, 28], tap: false},
    field: {name: "Sahə", text: ["Masa nömrəsi"], min: [90, 24], tap: true},
    list: {name: "Siyahı", text: ["Çay", "Qəhvə", "Limonad"], min: [120, 72], tap: true},
    button: {name: "Düymə", text: ["Sifariş et"], min: [64, 24], tap: true},
    nav: {name: "Naviqasiya", text: ["Ana", "Menyu", "Səbət", "Profil"], min: [200, 24], tap: true},
};
export const KEYS = Object.keys(TYPES);
/** Komponent ekrana ilk dəfə belə düşür: hər şey xırda, sıx və solğundur. */
const RAW = {
    title: {x: 16, y: 20, w: 200, h: 40, ink: 0, fill: 0}, button: {x: 232, y: 24, w: 112, h: 28, ink: 1, fill: 2}, field: {x: 16, y: 72, w: 200, h: 28, ink: 2, fill: 0},
    list: {x: 16, y: 104, w: 328, h: 96, ink: 2, fill: 1}, nav: {x: 0, y: 204, w: 360, h: 32, ink: 5, fill: 0},
};
export const raw = k => ({...RAW[k]});
export const ROUGH = () => Object.fromEntries(KEYS.map(k => [k, raw(k)]));
export const START = () => ({title: raw("title"), button: raw("button"), list: raw("list")});

const snap = v => Math.round(v / STEP) * STEP;
/** Ölçü və yeri ekranın içində, 4 dp addımla saxlayır. */
export function fit(k, c) {
    const [mw, mh] = TYPES[k].min, w = clamp(snap(c.w), mw, SCREEN.w), h = clamp(snap(c.h), mh, 360);
    return {...c, w, h, x: clamp(snap(c.x), 0, SCREEN.w - w), y: clamp(snap(c.y), 0, SCREEN.h - h)};
}
export function restore(saved) {
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return START();
    const out = {};
    for (const k of KEYS) { const s = saved[k], d = RAW[k]; if (!s || typeof s !== "object") continue; out[k] = fit(k, {x: num(s.x, 0, 360, d.x), y: num(s.y, 0, 600, d.y), w: num(s.w, 0, 360, d.w), h: num(s.h, 0, 360, d.h), ink: Math.round(num(s.ink, 0, 5, d.ink)), fill: Math.round(num(s.fill, 0, 5, d.fill))}); }
    return out;
}

/** Barmağın dəyməli olduğu düzbucaqlılar: siyahının hər sətri və naviqasiyanın hər bəndi ayrıca hədəfdir. */
export function targets(lay) {
    const out = [];
    for (const k of KEYS) {
        const c = lay[k]; if (!c || !TYPES[k].tap) continue; const n = TYPES[k].text.length;
        TYPES[k].text.forEach((text, i) => out.push({id: n > 1 ? k + i : k, k, text, x: k === "nav" ? c.x + i * c.w / n : c.x, y: k === "list" ? c.y + i * c.h / n : c.y, w: k === "nav" ? c.w / n : c.w, h: k === "list" ? c.h / n : c.h}));
    }
    return out;
}
export const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const distance = (a, b) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));

/** Baş barmağın çatması (şərti): telefon bir əldədir, barmaq aşağı küncdən dönür. 0 — rahat, 1 — uzanmaqla, 2 — çətin. */
export const REACH = [300, 440];
export const pivot = hand => ({x: hand === "left" ? 0 : SCREEN.w, y: SCREEN.h - 40});
export function reach(x, y, hand = "right") { const p = pivot(hand), d = Math.hypot(x - p.x, y - p.y); return d <= REACH[0] ? 0 : d <= REACH[1] ? 1 : 2; }
export const middle = r => ({x: r.x + r.w / 2, y: r.y + r.h / 2});

export function inspect(lay) {
    const have = KEYS.filter(k => lay[k]), missing = KEYS.filter(k => !lay[k]), T = targets(lay);
    const small = T.filter(t => { const need = t.k === "button" ? MIN_MAIN : MIN_TAP; return t.w < need || t.h < need; });
    const least = T.length ? T.reduce((a, t) => (Math.min(t.w, t.h) < Math.min(a.w, a.h) ? t : a)) : null, hits = [];
    let gap = {d: Infinity, a: null, b: null};
    have.forEach((a, i) => have.slice(i + 1).forEach(b => { if (overlap(lay[a], lay[b])) hits.push([a, b]); if (TYPES[a].tap && TYPES[b].tap) { const d = overlap(lay[a], lay[b]) ? 0 : distance(lay[a], lay[b]); if (d < gap.d) gap = {d, a, b}; } }));
    const m = lay.button && middle(lay.button), thumb = m ? {right: reach(m.x, m.y, "right"), left: reach(m.x, m.y, "left")} : null;
    const ratios = have.map(k => ({k, c: contrast(INKS[lay[k].ink], FILLS[lay[k].fill])})), weak = ratios.filter(r => r.c < MIN_CONTRAST);
    const ok = {whole: !missing.length, size: T.length > 0 && !small.length, gap: have.length > 1 && !hits.length && gap.d >= MIN_GAP, thumb: !!thumb && thumb.right === 0 && thumb.left === 0, contrast: have.length > 0 && !weak.length};
    return {missing, small, least, hits, gap, thumb, ratios, weak, ok, passed: Object.values(ok).filter(Boolean).length};
}

// ── axın ──
/** work — ekranın içində lazım olan toxunuşlar (xananı doldurmaq, seçim, təsdiq); rəqəmlər şərtidir. */
export const SCREENS = [
    {id: "home", name: "Ana səhifə", work: 0}, {id: "menu", name: "Menyu", work: 0}, {id: "item", name: "Məhsul", work: 1}, {id: "cart", name: "Səbət", work: 0},
    {id: "promo", name: "Kampaniya", work: 1}, {id: "reg", name: "Qeydiyyat", work: 6}, {id: "pay", name: "Ödəniş", work: 1}, {id: "done", name: "Hazırdır", work: 0},
];
export const screen = id => SCREENS.find(s => s.id === id);
export const MUST = ["item", "cart", "pay"], FLOW_MAX = 7, EXIT_MAX = 3;
export const FLOW0 = () => ["home>promo", "home>reg", "home>cart", "promo>menu", "promo>home", "menu>item", "menu>promo", "item>cart", "cart>reg", "reg>pay", "reg>home", "pay>done"];
export const isEdge = e => { if (typeof e !== "string") return false; const [a, b, c] = e.split(">"); return c === undefined && a !== b && a !== "done" && !!screen(a) && !!screen(b); };
/** Başlanğıcdan «Hazırdır»a ən az toxunuşlu yol; məhsul → səbət → ödəniş bu sıra ilə keçilməlidir. */
export function shortest(edges) {
    const key = (id, p) => id + p, best = new Map([[key("home", 0), {cost: 0, path: ["home"], id: "home", p: 0}]]), open = [best.get("home0")];
    while (open.length) {
        open.sort((a, b) => a.cost - b.cost); const cur = open.shift(); if (cur.id === "done") return {cost: cur.cost, path: cur.path};
        for (const e of edges) {
            const [a, b] = e.split(">"); if (a !== cur.id || (b === "done" && cur.p < MUST.length)) continue;
            const p = b === MUST[cur.p] ? cur.p + 1 : cur.p, cost = cur.cost + 1 + screen(b).work, old = best.get(key(b, p));
            if (!old || cost < old.cost) { const n = {cost, path: [...cur.path, b], id: b, p}; best.set(key(b, p), n); open.push(n); }
        }
    }
    return null;
}
export function flowReport(edges) {
    const way = shortest(edges), exits = Object.fromEntries(SCREENS.map(s => [s.id, edges.filter(e => e.startsWith(s.id + ">")).length]));
    const seen = new Set(["home"]), queue = ["home"]; while (queue.length) { const a = queue.shift(); for (const e of edges) { const [x, y] = e.split(">"); if (x === a && !seen.has(y)) { seen.add(y); queue.push(y); } } }
    const dead = [...seen].filter(id => id !== "done" && !exits[id]), crowded = SCREENS.filter(s => exits[s.id] > EXIT_MAX).map(s => s.id), back = edges.includes("cart>menu");
    return {way, exits, seen, dead, crowded, back, ok: !!way && way.cost <= FLOW_MAX && back && !dead.length && !crowded.length};
}

// ── şərti istifadəçi ──
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const STEPS = [{id: "field", text: "Masa nömrəsinə toxunur"}, {id: "list1", text: "«Qəhvə» seçir"}, {id: "nav2", text: "Səbəti açır"}, {id: "button", text: "«Sifariş et» basır"}];
export const PEOPLE = 60, SIGMA = {sit: 7.5, walk: 10.5}, FAR = [1, 1.2, 1.45], WAIT = [0, 0.2, 0.5];
export const TRIAL_GAIN = 0.5, TRIAL_ERR = 0.05, WALK_ERR = 0.08;
const inBox = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
/** 60 şərti istifadəçi 4 addımlıq tapşırığı yerinə yetirir. Eyni maket həmişə eyni nəticəni verir (toxum sabitdir). */
export function trial(lay, {pose = "sit", hand = "right"} = {}) {
    const T = targets(lay); if (STEPS.some(s => !T.some(t => t.id === s.id))) return null;
    const next = rng(20261), gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()), touches = [], per = STEPS.map(s => ({id: s.id, n: 0, miss: 0, time: 0}));
    let total = 0;
    for (let u = 0; u < PEOPLE; u++) {
        let from = {x: SCREEN.w / 2, y: SCREEN.h * 0.75};
        STEPS.forEach((s, i) => {
            const t = T.find(q => q.id === s.id), m = middle(t), far = reach(m.x, m.y, hand), c = lay[t.k], ratio = contrast(INKS[c.ink], FILLS[c.fill]), look = ratio < MIN_CONTRAST ? 0.3 * (MIN_CONTRAST / ratio) : 0;
            const move = 0.35 + 0.16 * Math.log2(Math.hypot(m.x - from.x, m.y - from.y) / Math.min(t.w, t.h) + 1) + WAIT[far], sd = SIGMA[pose] * FAR[far]; let time = move + look;
            for (let k = 0; k < 6; k++) {
                const x = clamp(m.x + gauss() * sd, 0, SCREEN.w), y = clamp(m.y + gauss() * sd, 0, SCREEN.h), hit = inBox(t, x, y), other = hit ? null : T.find(q => q.id !== t.id && inBox(q, x, y)); per[i].n++;
                touches.push({u, i, x, y, hit, other: other?.id || null}); if (hit) break; per[i].miss++; time += (other ? 1.4 : 0.4) + move * 0.6;
            }
            per[i].time += time / PEOPLE; total += time; from = m;
        });
    }
    const miss = touches.filter(t => !t.hit).length;
    return {touches, per, n: touches.length, miss, wrong: touches.filter(t => t.other).length, err: miss / touches.length, time: total / PEOPLE};
}
