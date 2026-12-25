// Naxış · şəbəkə: düzgün çoxbucaqlılar bir düyün ətrafında (bucaqların cəmi 360°), 11 Arximed örtüyü və Hankin üsulu ilə
// ulduz naxışı (hər tilin ortasından θ bucağı ilə iki çubuq çıxır). Tilin uzunluğu 1.
import {H3, TAU, rot, app} from "./design_ornament_model.js";
export const TILES = [3, 4, 5, 6, 8, 10, 12];
export const angle = n => 180 - 360 / n, sum = list => list.reduce((s, n) => s + angle(n), 0), R = n => 0.5 / Math.sin(Math.PI / n), apothem = n => 0.5 / Math.tan(Math.PI / n);
const S3 = Math.sqrt(3), S2 = Math.SQRT2, D = Math.PI / 180;
export const corners = t => Array.from({length: t.n}, (_, i) => { const a = t.r * D + i / t.n * TAU; return [t.x + Math.cos(a) * R(t.n), t.y + Math.sin(a) * R(t.n)]; });
/** Düyünün adı: dövri ardıcıllığın (hər iki istiqamətdə) ən kiçik yazılışı. */
export function canon(list) { let best = null; for (const l of [list, list.slice().reverse()]) for (let i = 0; i < l.length; i++) { const q = [...l.slice(i), ...l.slice(0, i)]; if (!best || q.some((v, k) => v < best[k] && q.slice(0, k).every((w, m) => w === best[m]))) best = q; } return best ? best.join(".") : ""; }
const hexLat = L => [[L, 0], [L / 2, L * H3]], T = (n, x, y, r) => ({n, x, y, r}), holes = (L, n, r1, r2) => [T(n, L / 2, L * H3 / 3, r1), T(n, L, 2 * L * H3 / 3, r2)], sq3 = L => [0, 60, 120].map(d => T(4, Math.cos(d * D) * L / 2, Math.sin(d * D) * L / 2, d + 45));
function snubHex() {   // vahid üçbucaq qəfəsi; hər 7 nöqtədən biri altıbucaqlının mərkəzidir
    const e = (i, j) => [i + j / 2, j * H3], a = e(2, 1), b = app(rot(60), ...a), centre = (i, j) => (((i - 2 * j) % 7) + 7) % 7 === 0, tiles = [T(6, 0, 0, 0)];   // (2,1) və (−1,3): i − 2j ≡ 0 (mod 7)
    const det = a[0] * b[1] - a[1] * b[0], cell = (x, y) => [(x * b[1] - y * b[0]) / det, (y * a[0] - x * a[1]) / det]; for (let i = -4; i <= 6; i++) for (let j = -2; j <= 6; j++) for (const up of [true, false]) { const v = up ? [[i, j], [i + 1, j], [i, j + 1]] : [[i + 1, j], [i + 1, j + 1], [i, j + 1]]; if (v.some(q => centre(...q))) continue; const p = v.map(q => e(...q)), x = (p[0][0] + p[1][0] + p[2][0]) / 3, y = (p[0][1] + p[1][1] + p[2][1]) / 3, [s, t] = cell(x, y); if (s >= -1e-9 && s < 1 - 1e-9 && t >= -1e-9 && t < 1 - 1e-9) tiles.push(T(3, x, y, up ? 90 : -90)); }
    return {lat: [a, b], tiles};
}
function snubSquare() { const L = Math.sqrt(2 + S3), A = T(4, 0, 0, 60), q = 0.5 + H3 / 3; return {lat: [[L, 0], [0, L]], tiles: [A, T(4, L / 2, L / 2, 30), ...[0, 1, 2, 3].map(i => { const d = 60 + 45 + i * 90; return T(3, Math.cos(d * D) * q, Math.sin(d * D) * q, d); })]}; }
export const TILINGS = {
    "4.4.4.4": {lat: [[1, 0], [0, 1]], tiles: [T(4, 0, 0, 45)]}, "6.6.6": {lat: hexLat(S3), tiles: [T(6, 0, 0, 30)]}, "3.3.3.3.3.3": {lat: hexLat(1), tiles: holes(1, 3, 90, -90).map((t, i) => (i ? {...t, x: 1, y: 2 * H3 / 3} : t))},
    "3.6.3.6": {lat: hexLat(2), tiles: [T(6, 0, 0, 0), ...holes(2, 3, -90, 90)]}, "4.8.8": {lat: [[1 + S2, 0], [0, 1 + S2]], tiles: [T(8, 0, 0, 22.5), T(4, (1 + S2) / 2, (1 + S2) / 2, 0)]}, "3.12.12": {lat: hexLat(2 + S3), tiles: [T(12, 0, 0, 15), ...holes(2 + S3, 3, -90, 90)]},
    "4.6.12": {lat: hexLat(3 + S3), tiles: [T(12, 0, 0, 15), ...sq3(3 + S3), ...holes(3 + S3, 6, 0, 0)]}, "3.4.6.4": {lat: hexLat(1 + S3), tiles: [T(6, 0, 0, 30), ...sq3(1 + S3), ...holes(1 + S3, 3, 90, -90)]},
    "3.3.3.4.4": {lat: [[1, 0], [0.5, 1 + H3]], tiles: [T(4, 0, 0, 45), T(3, 0, 0.5 + H3 / 3, 90), T(3, 0.5, 0.5 + 2 * H3 / 3, -90)]}, "3.3.4.3.4": snubSquare(), "3.3.3.3.6": snubHex(),
};
/** Hankin ulduzu: tilin ortaları (uclar) və onların arasındakı çökük nöqtələr. θ — çubuqla til arasındakı bucaq, dərəcə. */
export function starOf(t, theta) {
    const r = apothem(t.n), h = Math.PI / t.n, th = theta * D, out = []; // çubuq ortadan təpəyə tərəf gedib «mərkəz–təpə» xəttini kəsir
    const k = r * Math.sin(h) / Math.cos(h - th + 0), px = r - Math.max(0, k) * Math.sin(th), py = Math.max(0, k) * Math.cos(th), q = Math.hypot(px, py); // k: orta nöqtədən kəsişməyə qədər
    for (let i = 0; i < t.n; i++) { const a = t.r * D + (i + 0.5) / t.n * TAU; out.push([t.x + Math.cos(a) * r, t.y + Math.sin(a) * r], [t.x + Math.cos(a + h) * q, t.y + Math.sin(a + h) * q]); } return out;
}
/** Verilən pəncərəni örtən plitələr. */
export function cover(key, w, h) { const {lat: [a, b], tiles} = TILINGS[key], out = [], N = Math.ceil((w + h) / Math.min(Math.hypot(...a), Math.hypot(...b))) + 2; for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) for (const t of tiles) { const x = t.x + i * a[0] + j * b[0], y = t.y + i * a[1] + j * b[1], r = R(t.n); if (Math.abs(x) < w / 2 + r && Math.abs(y) < h / 2 + r) out.push({n: t.n, x, y, r: t.r}); } return out; }
/** Bir düyün ətrafına ardıcıl düzülən plitələr: təpəsi (0,0)-da, birinci tili a0 istiqamətində. */
export function fan(list, a0 = 0) { let a = a0; return list.map(n => { const w = angle(n), d = (a + w / 2) * D; const t = {n, x: Math.cos(d) * R(n), y: Math.sin(d) * R(n), r: a + w / 2 + 180, a, w}; a += w; return t; }); }
export function verdict(list) { const s = sum(list), k = canon(list); if (s < 360 - 1e-6) return {state: "open", sum: s, left: 360 - s}; return s > 360 + 1e-6 ? {state: "over", sum: s} : {state: TILINGS[k] ? "tiles" : "alone", sum: s, key: k}; }
