// Mənzil planı — təmiz model: tor üzərində divarlar, otaqların tapılması, sahə, pəncərə payı, gün işığı,
// çıxış yolu (Deykstra), əlil arabasının keçidi və dönmə dairəsi, yaş zona. Ölçülər metrdir.
const {abs, min, max, hypot, floor, round} = Math;
export const W = 12, H = 8, STEP = 0.5, NX = W / STEP, NY = H / STEP;          // xarici ölçü, tor addımı
export const THICK = 0.1, FINE = 0.25, FX = W / FINE, FY = H / FINE;           // divar qalınlığı; yol toru
export const WIN_H = 1.5, HEAD = 2.4, REACH = 2 * HEAD;                        // pəncərənin hündürlüyü, üst kənarı, işığın çatdığı dərinlik
export const ZONE = {x0: 7.5, y0: 4, x1: 11.5, y1: 8};                          // aşağı mərtəbənin yaş zonası
export const ENTRY = {o: "h", x: 6, y: H, w: 1};
export const TYPES = {
    living: {label: "Qonaq otağı", area: 16, light: true}, bed: {label: "Yataq otağı", area: 10, light: true}, kitchen: {label: "Mətbəx", area: 8, light: true},
    bath: {label: "Hamam", area: 3.5, light: false}, hall: {label: "Dəhliz", area: 0, light: false},
};
export const NORM = {ratio: 1 / 8, lit: 0.7, hall: 1.2, exit: 14, wet: 0.8, turn: 1.5, person: 0.3, chair: 0.42};
export const ITEMS = {
    bed2: {label: "Çarpayı", w: 1.6, d: 2}, sofa: {label: "Divan", w: 2.2, d: 0.9}, table: {label: "Masa", w: 1.4, d: 0.8}, wardrobe: {label: "Dolab", w: 1.8, d: 0.6},
    counter: {label: "Dəzgah", w: 2.4, d: 0.6}, tub: {label: "Vanna", w: 1.7, d: 0.75}, toilet: {label: "Unitaz", w: 0.4, d: 0.7}, sink: {label: "Əlüzyuyan", w: 0.6, d: 0.5},
};
export const NEED = {living: ["sofa"], bed: ["bed2"], kitchen: ["counter"], bath: ["tub", "toilet"], hall: []};
export const DOORS = [0.7, 0.8, 0.9, 1], WINDOWS = [0.9, 1.5, 2.1, 2.7];
export const clamp = (v, a, b) => max(a, min(b, v)), snap = (v, s) => round(v / s) * s;
const E = 1e-6;

export const empty = () => ({walls: new Set(), doors: [], windows: [], tags: [], items: []});
export const starter = () => { const p = empty(); addWall(p, 0, 4.5, 3.5, 4.5); addWindow(p, "h", 2.5, 0, 1.5); return p; };

// ── divarlar ──────────────────────────────────────────────────────────────
/** Tor xətti üzrə divar: başlanğıc və son nöqtə metrlə. Əlavə olunan vahid parçaların sayını qaytarır. */
export function edgesOf(x0, y0, x1, y1) {
    const a = round(x0 / STEP), b = round(y0 / STEP), c = round(x1 / STEP), d = round(y1 / STEP), out = [];
    if (abs(c - a) >= abs(d - b)) { for (let i = min(a, c); i < max(a, c); i++) if (b > 0 && b < NY && i >= 0 && i < NX) out.push(`h:${i}:${b}`); } else for (let j = min(b, d); j < max(b, d); j++) if (a > 0 && a < NX && j >= 0 && j < NY) out.push(`v:${a}:${j}`);
    return out;
}
export function addWall(p, x0, y0, x1, y1) { let n = 0; for (const k of edgesOf(x0, y0, x1, y1)) if (!p.walls.has(k)) { p.walls.add(k); n++; } if (n) { p.doors = p.doors.filter(d => !crossed(p, d)); p.windows = p.windows.filter(d => !crossed(p, d)); } return n; }
/** Açılışın içinə köndələn divar dirənirmi? */
export function crossed(p, d) {
    const c = d.o === "h" ? d.x : d.y, line = round((d.o === "h" ? d.y : d.x) / STEP);
    for (let i = floor((c - d.w / 2) / STEP + E) + 1; i * STEP < c + d.w / 2 - E; i++) for (const s of [line - 1, line]) if (s >= 0 && s < (d.o === "h" ? NY : NX) && isWall(p, d.o === "h" ? "v" : "h", d.o === "h" ? i : s, d.o === "h" ? s : i)) return true;
    return false;
}
export const isWall = (p, o, i, j) => (o === "h" ? j === 0 || j === NY : i === 0 || i === NX) || p.walls.has(`${o}:${i}:${j}`);
export function removeWall(p, key) { if (!p.walls.delete(key)) return false; p.doors = p.doors.filter(d => holds(p, d)); return true; }
/** Açılışın bütün eni divarın üstündədirmi? */
export function holds(p, d) {
    const along = d.o === "h" ? d.x : d.y, line = round((d.o === "h" ? d.y : d.x) / STEP), n = d.o === "h" ? NX : NY, a = along - d.w / 2, b = along + d.w / 2;
    if (a < 0.05 || b > n * STEP - 0.05) return false;
    for (let i = floor(a / STEP + E); i * STEP < b - E; i++) if (!(d.o === "h" ? isWall(p, "h", i, line) : isWall(p, "v", line, i))) return false;
    return true;
}
const clash = (list, d, self) => list.some(q => q !== self && q.o === d.o && abs((q.o === "h" ? q.y : q.x) - (d.o === "h" ? d.y : d.x)) < E && abs((q.o === "h" ? q.x : q.y) - (d.o === "h" ? d.x : d.y)) < (q.w + d.w) / 2 + 0.05);
export const outer = d => (d.o === "h" ? d.y < E || d.y > H - E : d.x < E || d.x > W - E);
export function canDoor(p, d, self) { return !outer(d) && holds(p, d) && !crossed(p, d) && !clash(p.doors, d, self); }
export function canWindow(p, d, self) { return outer(d) && !(d.o === "h" && d.y > H - E) && holds(p, d) && !crossed(p, d) && !clash(p.windows, d, self); }
export function addDoor(p, o, x, y, w = 0.9) { const d = {o, x: snap(x, FINE), y: snap(y, FINE), w, flip: 0}; if (!canDoor(p, d)) return null; p.doors.push(d); return d; }
export function addWindow(p, o, x, y, w = 1.5) { const d = {o, x: snap(x, FINE), y: snap(y, FINE), w}; if (!canWindow(p, d)) return null; p.windows.push(d); return d; }
export const sizeOf = it => { const k = ITEMS[it.k]; return it.r % 2 ? {w: k.d, h: k.w} : {w: k.w, h: k.d}; };

// ── otaqlar ───────────────────────────────────────────────────────────────
export function rooms(p) {
    const id = new Int16Array(NX * NY).fill(-1), list = [];
    for (let s = 0; s < id.length; s++) {
        if (id[s] >= 0) continue;
        const n = list.length, cells = [], q = [s]; id[s] = n;
        while (q.length) {
            const c = q.pop(), i = c % NX, j = floor(c / NX); cells.push(c);
            if (i > 0 && !isWall(p, "v", i, j) && id[c - 1] < 0) { id[c - 1] = n; q.push(c - 1); } if (i < NX - 1 && !isWall(p, "v", i + 1, j) && id[c + 1] < 0) { id[c + 1] = n; q.push(c + 1); }
            if (j > 0 && !isWall(p, "h", i, j) && id[c - NX] < 0) { id[c - NX] = n; q.push(c - NX); } if (j < NY - 1 && !isWall(p, "h", i, j + 1) && id[c + NX] < 0) { id[c + NX] = n; q.push(c + NX); }
        }
        list.push({n, cells, area: cells.length * STEP * STEP, type: null});
    }
    const at = (x, y) => id[clamp(floor(y / STEP + E), 0, NY - 1) * NX + clamp(floor(x / STEP + E), 0, NX - 1)];
    for (const t of p.tags) { const r = list[at(t.x, t.y)]; if (!r.type) r.type = t.type; }
    return {id, list, at};
}
export function setTag(p, x, y, type) { const R = rooms(p), n = R.at(x, y); p.tags = p.tags.filter(t => R.at(t.x, t.y) !== n); if (type) p.tags.push({x, y, type}); }
/** Otağın ən dar yeri: hər xanada üfüqi və şaquli açıqlığın kiçiyi. */
export function narrowest(p, room) {
    let best = Infinity; const run = (c, dx, dy) => { let n = 0, i = c % NX, j = floor(c / NX); for (;;) { const wall = dx > 0 ? isWall(p, "v", i + 1, j) : dx < 0 ? isWall(p, "v", i, j) : dy > 0 ? isWall(p, "h", i, j + 1) : isWall(p, "h", i, j); if (wall) return n; i += dx; j += dy; n++; } };
    for (const c of room.cells) best = min(best, min(1 + run(c, 1, 0) + run(c, -1, 0), 1 + run(c, 0, 1) + run(c, 0, -1)) * STEP); return best;
}

// ── gün işığı ─────────────────────────────────────────────────────────────
/** İki nöqtə arasında divar yoxdurmu (vahid parçalarla kəsişmə). */
export function sees(p, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    for (let i = floor(min(x0, x1) / STEP) + 1; i * STEP < max(x0, x1) - E; i++) { const y = y0 + dy * (i * STEP - x0) / dx; if (isWall(p, "v", i, clamp(floor(y / STEP), 0, NY - 1))) return false; }
    for (let j = floor(min(y0, y1) / STEP) + 1; j * STEP < max(y0, y1) - E; j++) { const x = x0 + dx * (j * STEP - y0) / dy; if (isWall(p, "h", clamp(floor(x / STEP), 0, NX - 1), j)) return false; }
    return true;
}
/** Hər xananın işığı 0…1 (pəncərədən 4,8 m-ə qədər, birbaşa görünməklə). */
export function daylight(p) {
    const out = new Float32Array(NX * NY);
    for (const w of p.windows) for (const f of [-0.35, 0, 0.35]) {
        const n = w.o === "h" ? {x: 0, y: 1} : {x: w.x < E ? 1 : -1, y: 0}, sx = w.x + (w.o === "h" ? f * w.w : 0) + n.x * 0.02, sy = w.y + (w.o === "v" ? f * w.w : 0) + n.y * 0.02;
        for (let c = 0; c < out.length; c++) { const x = (c % NX + 0.5) * STEP, y = (floor(c / NX) + 0.5) * STEP, d = hypot(x - sx, y - sy), cos = ((x - sx) * n.x + (y - sy) * n.y) / d; if (d > REACH || cos < 0.12) continue; const k = (1 - d / REACH) * (0.35 + 0.65 * cos) * min(1.4, w.w / 1.5) + 0.04; if (k > out[c] && sees(p, sx, sy, x, y)) out[c] = min(1, k); }
    }
    return out;
}

// ── maneələr, yollar ──────────────────────────────────────────────────────
export function obstacles(p) {
    const out = [], h = THICK / 2, doors = [...p.doors, ENTRY], runs = [];
    for (let j = 0; j <= NY; j++) for (let i = 0; i < NX; i++) if (isWall(p, "h", i, j)) { const l = runs.at(-1); if (l && l.o === "h" && l.j === j && l.b === i) l.b++; else runs.push({o: "h", j, a: i, b: i + 1}); }
    for (let j = 0; j <= NX; j++) for (let i = 0; i < NY; i++) if (isWall(p, "v", j, i)) { const l = runs.at(-1); if (l && l.o === "v" && l.j === j && l.b === i) l.b++; else runs.push({o: "v", j, a: i, b: i + 1}); }
    for (const r of runs) {
        const holes = doors.filter(d => d.o === r.o && round((d.o === "h" ? d.y : d.x) / STEP) === r.j).map(d => [(d.o === "h" ? d.x : d.y) - d.w / 2, (d.o === "h" ? d.x : d.y) + d.w / 2]).filter(q => q[1] > r.a * STEP && q[0] < r.b * STEP).sort((a, b) => a[0] - b[0]);
        let s = r.a * STEP; const put = (a, b) => { if (b - a > E) out.push(r.o === "h" ? {x0: a, x1: b, y0: r.j * STEP - h, y1: r.j * STEP + h} : {x0: r.j * STEP - h, x1: r.j * STEP + h, y0: a, y1: b}); };
        for (const q of holes) { put(s, q[0]); s = q[1]; } put(s, r.b * STEP);
    }
    for (const it of p.items) { const s = sizeOf(it); out.push({x0: it.x - s.w / 2, x1: it.x + s.w / 2, y0: it.y - s.h / 2, y1: it.y + s.h / 2, item: it}); }
    return out;
}
const N = (FX + 1) * (FY + 1), idx = (i, j) => j * (FX + 1) + i;
/** Hər yol düyünündə ən yaxın maneəyə qədər məsafə. */
export function clearance(p) {
    const f = new Float32Array(N).fill(9);
    for (const o of obstacles(p)) for (let j = max(0, floor((o.y0 - 1.6) / FINE)); j <= min(FY, (o.y1 + 1.6) / FINE); j++) for (let i = max(0, floor((o.x0 - 1.6) / FINE)); i <= min(FX, (o.x1 + 1.6) / FINE); i++) { const x = i * FINE, y = j * FINE, d = hypot(max(o.x0 - x, 0, x - o.x1), max(o.y0 - y, 0, y - o.y1)), k = idx(i, j); if (d < f[k]) f[k] = d; }
    return f;
}
/** Giriş qapısından bütün nöqtələrə ən qısa yol (radiusu r olan adam və ya araba). */
export function distances(field, r) {
    const D = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), start = idx(round(ENTRY.x / FINE), FY), heap = [[0, start]]; D[start] = 0;
    const pop = () => { const t = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return t; };
    const push = v => { let i = heap.push(v) - 1; while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= v[0]) break; heap[i] = heap[q]; i = q; } heap[i] = v; };
    while (heap.length) {
        const [d, k] = pop(); if (d > D[k] + E) continue; const i = k % (FX + 1), j = floor(k / (FX + 1));
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const x = i + a, y = j + b; if (x < 0 || y < 0 || x > FX || y > FY) continue; const q = idx(x, y); if (field[q] < r) continue; const n = d + FINE * (a && b ? Math.SQRT2 : 1); if (n < D[q] - E) { D[q] = n; prev[q] = k; push([n, q]); } }
    }
    return {D, prev};
}
export function pathTo(res, k) { const out = []; while (k >= 0) { out.push({x: (k % (FX + 1)) * FINE, y: floor(k / (FX + 1)) * FINE}); k = res.prev[k]; } return out; }

// ── yekun yoxlama ─────────────────────────────────────────────────────────
export function evaluate(p) {
    const R = rooms(p), light = daylight(p), field = clearance(p), walk = distances(field, NORM.person), roll = distances(field, NORM.chair), bad = new Set(), list = R.list;
    for (const r of list) {
        r.label = r.type ? TYPES[r.type].label : "Adsız"; r.window = 0; r.lit = r.cells.filter(c => light[c] > 0).length / r.cells.length; r.far = 0; r.farAt = -1; r.reach = false; r.turnAt = null; r.items = []; r.narrow = narrowest(p, r);
        r.cx = r.cells.reduce((s, c) => s + c % NX + 0.5, 0) / r.cells.length * STEP; r.cy = r.cells.reduce((s, c) => s + floor(c / NX) + 0.5, 0) / r.cells.length * STEP;
        const c = r.cells.reduce((b, q) => { const x = (q % NX + 0.5) * STEP, y = (floor(q / NX) + 0.5) * STEP, d = hypot(x - r.cx, y - r.cy) - 4 * min(0.8, field[floor(y / FINE) * (FX + 1) + floor(x / FINE)]); return d < b.d ? {d, q} : b; }, {d: 99, q: 0}).q; r.cx = (c % NX + 0.5) * STEP; r.cy = (floor(c / NX) + 0.5) * STEP;
    }
    for (const w of p.windows) { const n = R.at(w.o === "h" ? w.x : w.x < E ? 0.1 : W - 0.1, w.o === "h" ? 0.1 : w.y); list[n].window += w.w * WIN_H; }
    for (let k = 0; k < N; k++) {
        const i = k % (FX + 1), j = floor(k / (FX + 1)); if (i % 2 === 0 && isWall(p, "v", i / 2, min(NY - 1, j >> 1)) || j % 2 === 0 && isWall(p, "h", min(NX - 1, i >> 1), j / 2)) continue;
        const r = list[R.at(i * FINE, j * FINE)]; if (field[k] >= NORM.person) { if (walk.D[k] < Infinity) { r.reach = true; if (walk.D[k] > r.far) { r.far = walk.D[k]; r.farAt = k; } } }
        if (field[k] >= NORM.turn / 2 - 1e-4 && roll.D[k] < Infinity) { const s = min(0.9, field[k]) + 0.3 * min(1.4, hypot(i * FINE - r.cx, j * FINE - r.cy)); if (!r.turnAt || s > r.turnAt.s) r.turnAt = {x: i * FINE, y: j * FINE, f: field[k], s}; }
    }
    const solid = obstacles(p).filter(o => !o.item);
    p.items.forEach((it, n) => { const s = sizeOf(it), b = {x0: it.x - s.w / 2 + 0.02, x1: it.x + s.w / 2 - 0.02, y0: it.y - s.h / 2 + 0.02, y1: it.y + s.h / 2 - 0.02}, hit = o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0; list[R.at(it.x, it.y)].items.push(it.k); if (b.x0 < 0 || b.y0 < 0 || b.x1 > W || b.y1 > H || solid.some(hit)) bad.add(n); p.items.forEach((q, m) => { if (m === n) return; const z = sizeOf(q); if (hit({x0: q.x - z.w / 2, x1: q.x + z.w / 2, y0: q.y - z.h / 2, y1: q.y + z.h / 2})) bad.add(n); }); });
    const of = t => list.filter(r => r.type === t), types = Object.keys(TYPES), named = types.every(t => of(t).length) && list.every(r => r.type), typed = list.filter(r => r.type);
    for (const r of typed) { const t = TYPES[r.type]; r.okArea = r.area >= t.area - E; r.ratio = r.window / r.area; r.okLight = !t.light || (r.ratio >= NORM.ratio - E && r.lit >= NORM.lit - E); r.okItems = NEED[r.type].every(k => r.items.includes(k)); }
    const far = list.reduce((b, r) => (r.far > b.far ? r : b), list[0]), wet = c => { const x = (c % NX + 0.5) * STEP, y = (floor(c / NX) + 0.5) * STEP; return x > ZONE.x0 && x < ZONE.x1 && y > ZONE.y0 && y < ZONE.y1; }, share = r => r.cells.filter(wet).length / r.cells.length;
    const narrow = of("hall").length ? min(...of("hall").map(r => r.narrow)) : 0, wetShare = of("bath").length ? min(...of("bath").map(share)) : 0;
    const checks = {
        rooms: named, area: named && typed.every(r => r.okArea), light: named && typed.every(r => r.okLight), hall: named && narrow >= NORM.hall - E,
        exit: named && list.every(r => r.reach) && far.far <= NORM.exit, wet: named && wetShare >= NORM.wet - E && of("kitchen").every(r => share(r) > 0), items: named && !bad.size && typed.every(r => r.okItems), chair: named && list.every(r => r.turnAt),
    };
    return {...R, light, walk, roll, field, bad, far, narrow, wetShare, checks, all: Object.values(checks).every(Boolean), path: far.farAt >= 0 ? pathTo(walk, far.farAt) : []};
}

// ── yadda saxlama ─────────────────────────────────────────────────────────
export const pack = p => ({walls: [...p.walls], doors: p.doors.map(d => [d.o, d.x, d.y, d.w, d.flip]), windows: p.windows.map(d => [d.o, d.x, d.y, d.w]), tags: p.tags.map(t => [t.x, t.y, t.type]), items: p.items.map(i => [i.k, i.x, i.y, i.r])});
export function unpack(s) {
    if (!s || typeof s !== "object" || !Array.isArray(s.walls)) return null;
    const p = empty(), arr = v => (Array.isArray(v) ? v.filter(Array.isArray).slice(0, 60) : []), num = (...v) => v.every(Number.isFinite);
    for (const k of s.walls.slice(0, 800)) { const m = /^([hv]):(\d{1,2}):(\d{1,2})$/.exec(k); if (!m) continue; const i = +m[2], j = +m[3]; if (m[1] === "h" ? i < NX && j > 0 && j < NY : i > 0 && i < NX && j < NY) p.walls.add(k); }
    for (const [o, x, y, w, flip] of arr(s.doors)) if (["h", "v"].includes(o) && num(x, y) && DOORS.includes(w)) { const d = addDoor(p, o, x, y, w); if (d) d.flip = [0, 1, 2, 3].includes(flip) ? flip : 0; }
    for (const [o, x, y, w] of arr(s.windows)) if (["h", "v"].includes(o) && num(x, y) && WINDOWS.includes(w)) addWindow(p, o, x, y, w);
    for (const [x, y, t] of arr(s.tags)) if (num(x, y) && x >= 0 && x <= W && y >= 0 && y <= H && Object.hasOwn(TYPES, String(t))) p.tags.push({x, y, type: t});
    for (const [k, x, y, r] of arr(s.items)) if (Object.hasOwn(ITEMS, String(k)) && num(x, y)) p.items.push({k, x: clamp(x, 0, W), y: clamp(y, 0, H), r: r === 1 || r === 2 || r === 3 ? r : 0});
    return p;
}
