// Zaman xəritəsi · model: il → xanaların sahibləri, cəbhənin gedişi (keçid), sahələr, zaman şkalası, tapşırıqların yoxlanması.
// DOM və təsadüfi ədəd yoxdur; Node testləri bu faylı yoxlayır.
import {build, cellAt, clipDisk, proj, ringArea, WORLD} from "./hist_map_topo.js";
import {CITIES} from "./hist_map_geo.js";
import {DISPUTED, EVENTS, KEYS, LAST, ROADS, TRADE} from "./hist_map_data.js";
import {STATES_A} from "./hist_map_states_a.js";
import {STATES_B} from "./hist_map_states_b.js";
import {STATES_C} from "./hist_map_states_c.js";
import {eventSource, stateSource} from "./hist_map_sources.js";

export {eventSource, stateSource, CITIES, DISPUTED, EVENTS, KEYS, LAST, ROADS, TRADE, WORLD, proj, cellAt};
export const STATES = {...STATES_A, ...STATES_B, ...STATES_C};
export const topo = build();
export const FIRST = KEYS[0].y;
const LAND = Object.values(topo.cells).filter(c => !c.sea).map(c => c.id);

/** Hər açar ildən sonra xanaların sahibi (yoxdursa «-»). */
export const SNAPS = (() => { const out = []; let cur = Object.fromEntries(LAND.map(c => [c, "-"])); for (const k of KEYS) { cur = {...cur}; for (const [s, list] of Object.entries(k.set)) for (const c of list.split(" ")) cur[c] = s; out.push(cur); } return out; })();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** İlin yeri: i — son tamamlanmış açar, t — növbəti keçidin gedişi (0 — keçid yoxdur). */
export function phase(year) {
    let i = 0; while (i + 1 < KEYS.length && KEYS[i + 1].y <= year) i++;
    const n = KEYS[i + 1], from = n ? Math.max(n.y - n.over, KEYS[i].y) : 1e9;
    return {i, t: n && year > from ? (year - from) / (n.y - from) : 0};
}
/** Paytaxt: ilin son qeydi. {id, name, xy} — id yalnız xəritədəki şəhər üçün. */
export function capitalOf(sid, year) {
    const list = STATES[sid]?.cap; if (!list) return null; let c = list[0]; for (const q of list) if (q[0] <= year) c = q;
    const city = CITIES[c[1]]; return {id: city ? c[1] : null, name: city ? city[0] : c[1], xy: city ? proj([city[1], city[2]]) : null, since: c[0]};
}
export function origin(sid, year) { const s = STATES[sid]; if (s?.w) return proj(s.w); return capitalOf(sid, year)?.xy || proj([47, 39.5]); }

// ── keçid: hər dəyişən xana dairəvi cəbhə ilə bölünür (daxili / xarici sahib) ──
const waves = new Map();
function wave(j) {
    if (waves.has(j)) return waves.get(j);
    const A = SNAPS[j - 1], B = SNAPS[j], groups = {}, cells = {};
    for (const c of LAND) if (A[c] !== B[c]) { const grow = B[c] !== "-", key = (grow ? "+" : "-") + (grow ? B[c] : A[c]); (groups[key] ||= {grow, sid: grow ? B[c] : A[c], list: []}).list.push(c); }
    for (const g of Object.values(groups)) {
        g.o = origin(g.sid, KEYS[j].y); g.r0 = 1e9; g.r1 = 0;
        for (const c of g.list) { for (const p of topo.cells[c].ring) { const d = Math.hypot(p[0] - g.o[0], p[1] - g.o[1]); g.r0 = Math.min(g.r0, d); g.r1 = Math.max(g.r1, d); } if (cellAt(topo, ...g.o)?.id === c) g.r0 = 0; cells[c] = g; }
    }
    waves.set(j, cells); return cells;
}
/** Xəritənin vəziyyəti: [{cell, outer, inner?, o, r, loops}] — xarici sahib bütün xana, daxili onun üstündəki dairə hissəsi. */
let memo = {year: null};
export function regions(year) {
    if (memo.year === year) return memo.list;
    const {i, t} = phase(year), A = SNAPS[i], B = SNAPS[i + 1], W = t > 0 ? wave(i + 1) : null;
    const list = LAND.map(id => {
        if (!W || !W[id]) return {id, outer: A[id]};
        const g = W[id], k = t * t * (3 - 2 * t), r = g.grow ? g.r0 + (g.r1 - g.r0) * k : g.r1 - (g.r1 - g.r0) * k;
        return {id, outer: g.grow ? A[id] : B[id], inner: g.grow ? B[id] : A[id], o: g.o, r, loops: clipDisk(topo.cells[id].ring, g.o, r)};
    });
    memo = {year, list, map: Object.fromEntries(list.map(q => [q.id, q]))}; return list;
}
const regionMap = year => { regions(year); return memo.map; };
export function ownerAt(year, x, y, cellId) {
    const id = cellId ?? cellAt(topo, x, y)?.id, q = id && regionMap(year)[id]; if (!q) return null;
    return q.inner && Math.hypot(x - q.o[0], y - q.o[1]) < q.r ? q.inner : q.outer;
}
export const cityXY = id => proj([CITIES[id][1], CITIES[id][2]]);
export const holder = (city, year) => ownerAt(year, ...cityXY(city));
export const present = year => [...new Set(regions(year).flatMap(q => (q.inner ? [q.outer, q.inner] : [q.outer])))].filter(s => s !== "-");
/** Dövlətin xəritə daxilində sahəsi, km². */
export function area(sid, year) {
    let s = 0;
    for (const q of regions(year)) { const full = topo.cells[q.id].km2, inn = q.inner ? q.loops.reduce((a, l) => a + ringArea(l), 0) : 0; if (q.outer === sid) s += full - inn; if (q.inner === sid) s += inn; }
    return s;
}
export function disputedAt(year, cellId) { return DISPUTED.find(d => year >= d.from && year < d.to && d.cells.includes(cellId)) || null; }

/** Sərhəd xətləri: [{pts, a, b, coast}] — iki tərəfin sahibi fərqli olan qövs hissələri və hərəkətdə olan cəbhə. */
const still = new Map();
export function borders(year) {
    const {i, t} = phase(year); if (!t && still.has(i)) return still.get(i);
    const map = regionMap(year), out = [];
    for (const A of topo.arcs) {
        if (A.frame) continue;
        const L = map[A.left], R = map[A.right], moving = L?.inner || R?.inner, at = (q, m) => (!q ? null : q.inner && Math.hypot(m[0] - q.o[0], m[1] - q.o[1]) < q.r ? q.inner : q.outer);
        if (!moving) { if (L?.outer !== R?.outer) out.push({pts: A.pts, a: L?.outer ?? null, b: R?.outer ?? null, coast: A.coast}); continue; }
        let run = null;
        for (let k = 1; k < A.pts.length; k++) {
            const p = A.pts[k - 1], q = A.pts[k], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], a = at(L, m), b = at(R, m);
            if (a === b) { run = null; continue; }
            if (run && run.a === a && run.b === b) run.pts.push(q); else out.push(run = {pts: [p, q], a, b, coast: A.coast});
        }
    }
    if (t) for (const q of regions(year)) for (const loop of q.loops || []) {
        let run = null; const on = p => Math.abs(Math.hypot(p[0] - q.o[0], p[1] - q.o[1]) - q.r) < 0.02;
        for (let k = 0; k < loop.length; k++) { const p = loop[k], n = loop[(k + 1) % loop.length]; if (on(p) && on(n)) { if (run) run.pts.push(n); else out.push(run = {pts: [p, n], a: q.inner, b: q.outer, front: true}); } else run = null; }
    }
    if (!t) still.set(i, out);
    return out;
}

// ── etiket yerləri: dövlətin içində sərhəddən ən uzaq nöqtələr ──────────────
const STEP = 11, GRID = (() => { const g = []; for (let y = STEP / 2; y < WORLD.h; y += STEP) for (let x = STEP / 2; x < WORLD.w; x += STEP) { const c = cellAt(topo, x, y); if (c && !c.sea) g.push({x, y, c: c.id}); } return g; })();
const spots = new Map();
export function labelSpots(i, sid) {
    const key = i + sid; if (spots.has(key)) return spots.get(key);
    const S = SNAPS[i], mine = GRID.filter(p => S[p.c] === sid), edge = [], row = new Map();
    for (const b of borders(KEYS[i].y)) if (b.a === sid || b.b === sid) for (const p of b.pts) edge.push(p);
    for (const p of mine) { if (!row.has(p.y)) row.set(p.y, new Set()); row.get(p.y).add(Math.round(p.x / STEP - 0.5)); }
    const out = mine.map(p => {
        let r = Math.min(p.x, WORLD.w - p.x, p.y, WORLD.h - p.y) ** 2; for (const e of edge) { const d = (e[0] - p.x) ** 2 + (e[1] - p.y) ** 2; if (d < r) r = d; }
        const set = row.get(p.y), k = Math.round(p.x / STEP - 0.5); let L = 0, R = 0; while (set.has(k - L - 1)) L++; while (set.has(k + R + 1)) R++;
        r = Math.sqrt(r); const w = (2 * Math.min(L, R) + 1) * STEP; return {x: p.x, y: p.y, r, w, score: Math.min(r * 3, 260) + Math.min(w, 260) * 0.6};
    }).sort((a, b) => b.score - a.score);
    spots.set(key, out); return out;
}

// ── zaman şkalası: aralığın eni illərin kökü ilə artır, keçid hissəsi ən azı aralığın 45 %-i ──
const SEG = (() => {
    const s = []; let x = 0;
    for (let i = 0; i < KEYS.length; i++) {
        const a = KEYS[i].y, n = KEYS[i + 1], b = n ? n.y : LAST, w = 16 + 2.4 * Math.sqrt(b - a), mid = n ? Math.max(a, b - n.over) : b, f = n ? Math.min(0.55, (mid - a) / (b - a)) : 1;
        if (mid > a) s.push({y0: a, y1: mid, x0: x, x1: x + w * f}); if (b > mid) s.push({y0: mid, y1: b, x0: x + (mid > a ? w * f : 0), x1: x + w}); x += w;
    }
    for (const q of s) { q.x0 /= x; q.x1 /= x; } return s;
})();
export function posOf(year) { const y = clamp(year, FIRST, LAST), q = SEG.find(k => y <= k.y1) || SEG.at(-1); return q.x0 + (q.x1 - q.x0) * (y - q.y0) / (q.y1 - q.y0); }
export function yearOf(pos) { const p = clamp(pos, 0, 1), q = SEG.find(k => p <= k.x1) || SEG.at(-1); return q.y0 + (q.y1 - q.y0) * (p - q.x0) / (q.x1 - q.x0); }
/** Tam il (0-cı il yoxdur). */
export function whole(y) { const r = Math.round(clamp(y, FIRST, LAST)); return r === 0 ? 1 : r; }
export const yearText = y => (whole(y) < 0 ? `e.ə. ${-whole(y)}` : String(whole(y)));
export const spanText = s => `${yearText(s.y[0])} – ${s.y[1] == null ? "bu gün" : yearText(s.y[1])}`;
/** «e.ə. 65», «-65», «1501» → il və ya null. */
export function parseYear(text) { const m = /^(e\.?\s*ə\.?\s*|-|−)?\s*(\d{1,4})$/i.exec(String(text).trim()); if (!m) return null; const y = Number(m[2]) * (m[1] ? -1 : 1); return y !== 0 && y >= FIRST && y <= LAST ? y : null; }

// ── karvan yolu ───────────────────────────────────────────────────────────
export const linked = (a, b) => ROADS.some(r => (r[0] === a && r[1] === b) || (r[0] === b && r[1] === a));
export const STOPS = [...new Set(ROADS.flat())];
export function crossed(path, year) { return [...new Set(path.map(c => holder(c, year)))]; }
export function tradeOk(path, year) { const s = crossed(path, year); return path[0] === TRADE.from && path.at(-1) === TRADE.to && path.includes(TRADE.via) && path.every((c, i) => !i || linked(path[i - 1], c)) && s.length === 2 && !s.includes("-"); }

// ── tapşırıqlar ───────────────────────────────────────────────────────────
export const HOLD = [{city: "berde", y: 900}, {city: "gence", y: 1175}, {city: "tebriz", y: 1480}];
export const holdDone = log => HOLD.filter(q => log.some(r => r.city === q.city && Math.abs(r.y - q.y) <= 1 && r.s === holder(q.city, r.y))).length;
export const ORDER = ["qaraq", "saci", "eldeniz", "seddadi"];
export const rightOrder = list => list.length === ORDER.length && list.every((s, i) => !i || STATES[list[i - 1]].y[0] < STATES[s].y[0]);
export const MOVES = STATES.sefevi.cap.slice(1);
export const movesDone = log => MOVES.filter(m => log.some(r => r.s === "sefevi" && Math.abs(r.y - m[0]) <= 1)).length;
export const GROW = {s: "aqq", a: 1430, b: 1475};
export const growRatio = () => area(GROW.s, GROW.b) / area(GROW.s, GROW.a);
export function growOk(log, answer) { const has = y => log.some(r => r.s === GROW.s && Math.abs(r.y - y) <= 1), k = growRatio(); return {rows: has(GROW.a) && has(GROW.b), ok: Math.abs(answer / k - 1) <= 0.08}; }
export const TREATY = [["qarabag", "Qarabağ", "QAR"], ["irevan", "İrəvan", "IRV"], ["seki", "Şəki", "SEK"], ["naxcivan", "Naxçıvan", "NAX"], ["lenkeran", "Lənkəran", "LEN"], ["tebriz", "Təbriz", "TBR"], ["qars", "Qars", "KAR"]];
/** Xananın Rusiyaya keçdiyi açar il cədvəldən oxunur: 1813, 1828 və ya heç biri. */
export function treatyOf(cell) { const i = SNAPS.findIndex((s, k) => KEYS[k].y > 1800 && s[cell] === "rusiya"), y = i >= 0 ? KEYS[i].y : 0; return y === 1813 || y === 1828 ? String(y) : "none"; }
export const treatyWrong = ans => TREATY.filter(([id, , cell]) => ans[id] !== treatyOf(cell)).length;
