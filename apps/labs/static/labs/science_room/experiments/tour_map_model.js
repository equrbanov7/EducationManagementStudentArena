// «Xəritə və relyef» — təmiz model (DOM yoxdur): hündürlük toru, horizontallar (gəzən kvadratlar), kəsik, maillik,
// su axını (prioritetli doldurma + D8), hövzə, zirvələrin nisbi hündürlüyü və görünmə sahəsi.
export const NX = 97, NY = 65, CELL = 50, W = (NX - 1) * CELL, H = (NY - 1) * CELL, ZMAX = 1500, EARTH = 6371000, REFRACTION = 0.13;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const id = (i, j) => j * NX + i;
export const grid = f => { const z = new Float32Array(NX * NY); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) z[id(i, j)] = clamp(f(i * CELL, j * CELL), 0, ZMAX); return z; };
const bump = (x, y, cx, cy, sx, sy, a = 0) => { const c = Math.cos(a), s = Math.sin(a), u = ((x - cx) * c + (y - cy) * s) / sx, v = (-(x - cx) * s + (y - cy) * c) / sy; return Math.exp(-0.5 * (u * u + v * v)); };
const ripple = (x, y) => 14 * Math.sin(x / 260 + 1.3 * Math.sin(y / 340)) + 11 * Math.sin(y / 210 + x / 520) + 6 * Math.sin((x + y) / 130);
export const PRESETS = {
    ridge: {name: "Dağ silsiləsi", f: (x, y) => 130 + (H - y) * 0.055 + 760 * bump(x, y, 2150, 1150, 1250, 420, 0.32) + 230 * bump(x, y, 3750, 700, 520, 420) - 90 * bump(x, y, 2900, 2500, 1500, 260, -0.2) + ripple(x, y)},
    valley: {name: "Çay dərəsi", f: (x, y) => { const c = H / 2 + 380 * Math.sin(x / 780), d = (y - c) / 620; return 160 + x * 0.05 + 720 * (1 - Math.exp(-0.5 * d * d)) + ripple(x, y); }},
    flat: {name: "Düz qum", f: (x, y) => 200 + (H - y) * 0.02 + x * 0.004},
};
export function sample(z, x, y) { const u = clamp(x / CELL, 0, NX - 1.0001), v = clamp(y / CELL, 0, NY - 1.0001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = id(i, j); return (z[k] * (1 - a) + z[k + 1] * a) * (1 - b) + (z[k + NX] * (1 - a) + z[k + NX + 1] * a) * b; }
/** Səthin qradiyenti (m/m) və mailliyi: faiz = 100·tan α. */
export function gradient(z, x, y, h = CELL) { const x1 = clamp(x - h, 0, W), x2 = clamp(x + h, 0, W), y1 = clamp(y - h, 0, H), y2 = clamp(y + h, 0, H), gx = (sample(z, x2, y) - sample(z, x1, y)) / (x2 - x1), gy = (sample(z, x, y2) - sample(z, x, y1)) / (y2 - y1); return {gx, gy, tan: Math.hypot(gx, gy)}; }
export const degrees = tan => Math.atan(tan) * 180 / Math.PI;
export const percent = tan => 100 * tan;

// ── yoğurmaq ───────────────────────────────────────────────────
export function sculpt(z, x, y, r, dz) { const R = r * 2, i0 = Math.max(0, Math.floor((x - R) / CELL)), i1 = Math.min(NX - 1, Math.ceil((x + R) / CELL)), j0 = Math.max(0, Math.floor((y - R) / CELL)), j1 = Math.min(NY - 1, Math.ceil((y + R) / CELL)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d2 = ((i * CELL - x) ** 2 + (j * CELL - y) ** 2) / (r * r); if (d2 < 4) z[id(i, j)] = clamp(z[id(i, j)] + dz * (Math.exp(-d2 * 1.6) - 0.00166), 0, ZMAX); } }
export function smooth(z, x, y, r, k) { const old = z.slice(); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const d2 = ((i * CELL - x) ** 2 + (j * CELL - y) ** 2) / (r * r); if (d2 >= 4) continue; let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < NX && q < NY) { s += old[id(p, q)]; n++; } } z[id(i, j)] += (s / n - old[id(i, j)]) * clamp(k * Math.exp(-d2), 0, 1); } }

/** Bir horizontalın parçaları: [x1, y1, x2, y2, …] metrlə. */
export function contour(z, level) {
    const out = [], L = level + 1e-4;
    for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
        const a = z[id(i, j)], b = z[id(i + 1, j)], c = z[id(i + 1, j + 1)], d = z[id(i, j + 1)], m = (a > L) | ((b > L) << 1) | ((c > L) << 2) | ((d > L) << 3); if (!m || m === 15) continue;
        const t = (p, q) => (L - p) / (q - p), T = [i + t(a, b), j], R = [i + 1, j + t(b, c)], B = [i + t(d, c), j + 1], F = [i, j + t(a, d)], add = (p, q) => out.push(p[0] * CELL, p[1] * CELL, q[0] * CELL, q[1] * CELL);
        if (m === 5 || m === 10) { const up = (a + b + c + d) / 4 > L; if ((m === 5) === up) { add(T, R); add(B, F); } else { add(T, F); add(R, B); } }
        else if (m === 1 || m === 14) add(F, T); else if (m === 2 || m === 13) add(T, R); else if (m === 4 || m === 11) add(R, B); else if (m === 8 || m === 7) add(B, F); else if (m === 3 || m === 12) add(F, R); else add(T, B);
    }
    return out;
}

// ── yol və kəsik ───────────────────────────────────────────────
/** Sınıq xətt üzrə kəsik. pts: [[x, y], …], m. Qaytarır: üfüqi və yer üzrə uzunluq, qalxma, orta/ən böyük maillik. */
export function profile(z, pts, step = 25) {
    const out = []; let flat = 0, ground = 0, up = 0, down = 0;
    for (let k = 1; k < pts.length; k++) {
        const [x1, y1] = pts[k - 1], [x2, y2] = pts[k], L = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.round(L / step));
        for (let i = k === 1 ? 0 : 1; i <= n; i++) { const x = x1 + ((x2 - x1) * i) / n, y = y1 + ((y2 - y1) * i) / n, h = sample(z, x, y), p = out[out.length - 1]; if (p) { const ds = L / n, dh = h - p.h; flat += ds; ground += Math.hypot(ds, dh); if (dh > 0) up += dh; else down -= dh; } out.push({s: flat, h, x, y}); }
    }
    // ən böyük maillik 100 m-lik pəncərədə ölçülür: yol belə hiss olunur
    let worst = 0, at = 0; for (let a = 0, b = 0; b < out.length; b++) { while (out[b].s - out[a + 1]?.s >= 100 - 1e-6) a++; const d = out[b].s - out[a].s; if (d < Math.min(99, flat - 1e-6)) continue; const g = Math.abs(out[b].h - out[a].h) / (d || 1); if (g > worst) { worst = g; at = (out[a].s + out[b].s) / 2; } }
    const dh = out.length ? out[out.length - 1].h - out[0].h : 0; return {pts: out, flat, ground, up, down, dh, mean: flat ? Math.abs(dh) / flat : 0, worst, at, stretch: flat ? ground / flat - 1 : 0};
}
export const onMap = (meters, scale) => (100 * meters) / scale;             // sm

// ── su ─────────────────────────────────────────────────────────
const NB = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
/** Çökəklər kənardan içəri doldurulur (Barns, prioritetli növbə); hər xananın suyu hansı qonşuya getdiyi yazılır. */
export function flow(z) {
    const n = NX * NY, fill = new Float32Array(n), to = new Int32Array(n).fill(-1), seen = new Uint8Array(n), order = [], heap = [];
    const less = (a, b) => fill[a] < fill[b] || (fill[a] === fill[b] && a < b);
    const push = v => { heap.push(v); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
    const pop = () => { const r = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], heap[i])) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return r; };
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (!i || !j || i === NX - 1 || j === NY - 1) { const k = id(i, j); fill[k] = z[k]; seen[k] = 1; push(k); }
    while (heap.length) { const k = pop(), i = k % NX, j = (k - i) / NX; order.push(k); for (const [a, b] of NB) { const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= NX || q >= NY) continue; const m = id(p, q); if (seen[m]) continue; seen[m] = 1; fill[m] = Math.max(z[m], fill[k] + 1e-3); to[m] = k; push(m); } }
    // dik enişli xanada su ən dik qonşuya gedir (D8), doldurulmuş yerdə isə çıxışa doğru
    for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) { const k = id(i, j); let best = 0; for (const [a, b] of NB) { const m = id(i + a, j + b), s = (fill[k] - fill[m]) / (a && b ? Math.SQRT2 : 1); if (s > best) { best = s; to[k] = m; } } }
    const acc = new Float32Array(n).fill(1); order.sort((a, b) => fill[b] - fill[a]); for (const k of order) if (to[k] >= 0) acc[to[k]] += acc[k];
    return {fill, to, acc};
}
export const cellAt = (x, y) => id(clamp(Math.round(x / CELL), 0, NX - 1), clamp(Math.round(y / CELL), 0, NY - 1));
export const cellXY = k => [(k % NX) * CELL, Math.floor(k / NX) * CELL];
export function trickle(F, x, y) { let k = cellAt(x, y); const out = [k]; while (F.to[k] >= 0 && out.length < NX * NY) { k = F.to[k]; out.push(k); } return out; }
/** Verilmiş çıxışa suyu gedən bütün xanalar. */
export function basin(F, outlet) { const n = NX * NY, mark = new Int8Array(n); mark[outlet] = 1; for (let s = 0; s < n; s++) { if (mark[s]) continue; const path = []; let k = s; while (k >= 0 && !mark[k]) { mark[k] = 2; path.push(k); k = F.to[k]; } const v = k >= 0 && mark[k] === 1 ? 1 : -1; for (const q of path) mark[q] = v; } let count = 0; for (let i = 0; i < n; i++) if (mark[i] === 1) count++; return {mark, area: count * CELL * CELL}; }

// ── zirvələr ───────────────────────────────────────────────────
/** Hər zirvənin nisbi hündürlüyü: ondan hündür yerə keçmək üçün enməli olduğunuz ən az hündürlük. */
export function peaks(z, min = 60) {
    const n = NX * NY, order = Array.from({length: n}, (_, i) => i).sort((a, b) => z[b] - z[a]), root = new Int32Array(n).fill(-1), out = [], find = a => { while (root[a] !== a) { root[a] = root[root[a]]; a = root[a]; } return a; };
    for (const k of order) { const i = k % NX, j = (k - i) / NX; let top = -1; for (const [a, b] of NB) { const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= NX || q >= NY || root[id(p, q)] < 0) continue; const r = find(id(p, q)); if (top < 0) { top = r; continue; } if (r === top) continue; const [hi, lo] = z[r] > z[top] ? [r, top] : [top, r]; if (z[lo] - z[k] >= min) out.push({k: lo, h: z[lo], prom: z[lo] - z[k], saddle: k}); root[lo] = hi; top = hi; } root[k] = top < 0 ? k : top; }
    const top = order[0]; let low = z[top]; for (const v of z) low = Math.min(low, v); if (z[top] - low >= min) out.push({k: top, h: z[top], prom: z[top] - low, saddle: -1}); return out.sort((a, b) => b.h - a.h);
}

// ── görünmə ────────────────────────────────────────────────────
/** Yerin əyriliyi və şüanın sınması: d məsafəsində hədəf (1 − k)·d²/2R qədər «alçalır». */
export const drop = d => ((1 - REFRACTION) * d * d) / (2 * EARTH);
export function sees(z, x0, y0, eye, x1, y1, target = 1.7) { const d = Math.hypot(x1 - x0, y1 - y0); if (d < CELL) return true; const h0 = sample(z, x0, y0) + eye, goal = (sample(z, x1, y1) + target - drop(d) - h0) / d, n = Math.ceil(d / CELL); for (let i = 1; i < n; i++) { const t = i / n, s = d * t; if ((sample(z, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t) - drop(s) - h0) / s > goal) return false; } return true; }
export function viewshed(z, x, y, eye) { const seen = new Uint8Array(NX * NY); let n = 0; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (sees(z, x, y, eye, i * CELL, j * CELL)) { seen[id(i, j)] = 1; n++; } return {seen, share: n / (NX * NY)}; }

// ── saxlama ────────────────────────────────────────────────────
export const pack = z => Array.from(z, v => Math.round(clamp(v, 0, ZMAX) / 1.2).toString(36).padStart(2, "0")).join("");
export function unpack(s) { if (typeof s !== "string" || s.length !== 2 * NX * NY || /[^0-9a-z]/.test(s)) return null; const z = new Float32Array(NX * NY); for (let i = 0; i < z.length; i++) z[i] = clamp(parseInt(s.slice(2 * i, 2 * i + 2), 36) * 1.2, 0, ZMAX); return z; }
export const cleanPt = (p, d) => (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [clamp(p[0], 0, W), clamp(p[1], 0, H)] : d);

// ── tapşırıqların şərtləri ─────────────────────────────────────
export const ROAD = {dh: 400, worst: 0.18, max: 6500};
export const relief = z => { let a = Infinity, b = -Infinity; for (const v of z) { a = Math.min(a, v); b = Math.max(b, v); } return b - a; };
export const twinPeaks = list => list.filter(p => { const i = p.k % NX, j = (p.k - i) / NX; return i && j && i < NX - 1 && j < NY - 1 && p.h >= 900 && p.prom >= 250; }).length >= 2;
export const steepLine = r => r.flat >= 300 && Math.abs(r.mean - 1) <= 0.05;
export const stretched = (r, scale) => onMap(r.flat, scale) >= 8 && r.stretch >= 0.15;
export const roadOk = r => Math.abs(r.dh) >= ROAD.dh && r.worst <= ROAD.worst && r.ground <= ROAD.max;
/** İki damcı bir-birinə yaxındır, suları isə uzaq yerlərdən çıxır: aralarından suayırıcı keçir. */
export const divide = drops => { const n = drops.length; if (n < 2) return false; const a = drops[n - 1], b = drops[n - 2], [x1, y1] = cellXY(a.out), [x2, y2] = cellXY(b.out); return Math.hypot(a.x - b.x, a.y - b.y) <= 200 && Math.hypot(x1 - x2, y1 - y2) >= 1500; };
export const wideView = (share, z) => share >= 0.65 && relief(z) >= 700;
