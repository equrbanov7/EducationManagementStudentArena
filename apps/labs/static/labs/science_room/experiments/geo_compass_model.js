// Kompas və azimut — saf model: relyef (toxumlu), nişangahlar, görünmə, azimut və meyl, əks azimut,
// kəsişdirmə ilə yerin tapılması, əqrəbin sönən rəqsi, dəmirin təsiri, addım və Tobler sürəti, marşrut.
export const RAD = Math.PI / 180, DEG = 180 / Math.PI, HALF = 1800, MAP = 1200, CELL = 20, N = (HALF * 2) / CELL + 1, EYE = 1.7;
const {sin, cos, atan2, hypot, abs, max, min, floor, exp, PI} = Math;
export const clamp = (v, a, b) => max(a, min(b, v));
export const num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);
export const norm = a => ((a % 360) + 360) % 360;
/** İşarəli bucaq fərqi a − b, −180…180. */
export const diff = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ── azimut hesabı (x şərqə, y şimala; dərəcə saat əqrəbi istiqamətində) ──
export const bearing = (a, b) => norm(atan2(b.x - a.x, b.y - a.y) * DEG);
export const dist = (a, b) => hypot(b.x - a.x, b.y - a.y);
export const step = (p, az, d) => ({x: p.x + sin(az * RAD) * d, y: p.y + cos(az * RAD) * d});
/** Meyl D: şərq müsbət. Həqiqi = maqnit + D. */
export const toTrue = (mag, D) => norm(mag + D), toMag = (tru, D) => norm(tru - D), back = az => norm(az + 180);
/** İki nişangahdan çəkilən (nişangahdan sizə doğru) xətlərin kəsişməsi; paralel olsa null. */
export function resect(L1, b1, L2, b2) { const d1 = [sin(b1 * RAD), cos(b1 * RAD)], d2 = [sin(b2 * RAD), cos(b2 * RAD)], det = d1[0] * d2[1] - d1[1] * d2[0]; if (abs(det) < 0.05) return null; const dx = L2.x - L1.x, dy = L2.y - L1.y, t = (dx * d2[1] - dy * d2[0]) / det; return {x: L1.x + d1[0] * t, y: L1.y + d1[1] * t}; }

// ── kompas ───────────────────────────────────────────────────────────
export const BH = 25, IRON = 0.5;   // Yer sahəsinin üfüqi hissəsi, µT; baltanın maqnit momenti, A·m²
/** Dəmirin sahəsi (oxu boyunca dipol), µT: B = 2·10⁻⁷·m/r³. r — sm. */
export const ironField = r => 2e-7 * IRON / (max(4, r) / 100) ** 3 * 1e6;
/** Əqrəbin sapması, dərəcə: rel — dəmirin maqnit şimalına nəzərən istiqaməti. */
export function deviation(r, rel) { const b = ironField(r) / BH; return atan2(b * sin(rel * RAD), 1 + b * cos(rel * RAD)) * DEG; }
/** Əqrəb: bucaq a (həqiqi şimaldan, dərəcə), sürət w. turn — kapsulun fırlanma sürəti (maye əqrəbi aparır). */
export function needleStep(s, eq, dt, turn = 0) { const w0 = 5.2, z = 0.2; let t = Math.min(dt, 0.1); while (t > 0) { const h = Math.min(t, 0.008); s.w += (-w0 * w0 * sin(diff(s.a, eq) * RAD) * DEG - 2 * z * w0 * (s.w - turn * 0.8)) * h; s.a = norm(s.a + s.w * h); t -= h; } return s; }

// ── yeriş ────────────────────────────────────────────────────────────
/** Tobler düsturu: sürət, km/saat; s — yolun mailliyi. */
export const tobler = s => 6 * exp(-3.5 * abs(s + 0.05));
export const paces = (d, pair) => floor(d / pair + 1e-9);

// ── relyef ───────────────────────────────────────────────────────────
const smooth = t => t * t * (3 - 2 * t);
function noise(rng) { const p = Float32Array.from({length: 4096}, rng), at = (i, j) => p[((i & 63) << 6) | (j & 63)]; return (x, y) => { const i = floor(x), j = floor(y), u = smooth(x - i), v = smooth(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }; }
export const KINDS = [["tower", "Gözətçi qülləsi", 30], ["mast", "Radio dirəyi", 55], ["fort", "Köhnə qala", 24], ["oak", "Tək palıd", 26], ["water", "Su qülləsi", 32], ["rock", "Şiş qaya", 42]];
function build(seed) {
    const rng = mulberry(seed), n1 = noise(rng), n2 = noise(rng), n3 = noise(rng), turn = rng() * 60, order = KINDS.slice(); for (let i = order.length - 1; i > 0; i--) { const j = floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const marks = order.map(([id, name, h], i) => { const a = turn + i * 60 + (rng() - 0.5) * 26, r = 760 + rng() * 260, p = step({x: 0, y: 0}, a, r); return {id, name, h, x: p.x, y: p.y, hill: 62 + rng() * 60, s: 190 + rng() * 70}; });
    const ph = rng() * 6.28, side = rng() < 0.5 ? -1 : 1, river = y => side * 260 + 130 * sin(y / 420 + ph) + 40 * sin(y / 170 + ph * 2);
    const H = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = i * CELL - HALF, y = j * CELL - HALF, r = hypot(x, y); let h = 320 + 60 * n1(x / 620 + 20, y / 620 + 20) + 22 * n2(x / 210 + 9, y / 210 + 9) + 5 * n3(x / 70, y / 70) + 70 * smooth(clamp((r - 1050) / 800, 0, 1));
        for (const m of marks) { const q = ((x - m.x) ** 2 + (y - m.y) ** 2) / (2 * m.s * m.s); if (q < 8) h += m.hill * exp(-q); }
        const w = abs(x - river(y)); h -= 16 * exp(-(w * w) / 5000); H[j * N + i] = h;
    }
    const world = {seed, H, marks, river, rng}; world.wood = (x, y) => n2(x / 330 + 31, y / 330 + 31) > 0.56 && abs(x - river(y)) > 26 && hypot(x, y) > 130 && marks.every(m => hypot(x - m.x, y - m.y) > 95);
    world.trees = []; for (let k = 0; k < 9000 && world.trees.length < 1500; k++) { const x = (rng() * 2 - 1) * 1300, y = (rng() * 2 - 1) * 1300; if (world.wood(x, y)) world.trees.push({x, y, h: 7 + rng() * 6, k: rng() < 0.6 ? 0 : 1}); }
    return world;
}
export function heightAt(w, x, y) { const u = clamp((x + HALF) / CELL, 0, N - 1.001), v = clamp((y + HALF) / CELL, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i, H = w.H; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b; }
export const slopeAlong = (w, p, az, d = 15) => { const q = step(p, az, d); return (heightAt(w, q.x, q.y) - heightAt(w, p.x, p.y)) / d; };
/** Nişangahın yuxarı hissəsi p nöqtəsindən görünürmü? */
export function sees(w, p, m) { const e = heightAt(w, p.x, p.y) + EYE, t = heightAt(w, m.x, m.y) + m.h * 0.7, d = dist(p, m); for (let s = 15; s < d - 12; s += 15) { const k = s / d; if (heightAt(w, p.x + (m.x - p.x) * k, p.y + (m.y - p.y) * k) > e + (t - e) * k) return false; } return true; }
export const seen = (w, p) => w.marks.filter(m => dist(p, m) > 60 && sees(w, p, m));
/** Yaxşı kəsişmə üçün iki görünən nişangah (bucaq 40°–140°). */
export function goodPair(w, p) { const s = seen(w, p); for (const a of s) for (const b of s) { const d = abs(diff(bearing(p, a), bearing(p, b))); if (a !== b && d >= 40 && d <= 140) return [a, b]; } return null; }
const dry = (w, p) => abs(p.x - w.river(p.y)) > 45;
/** Naməlum yer: ən azı 3 nişangah görünür. */
export function hiddenSpot(w, rng) { for (let k = 0; k < 400; k++) { const p = step({x: 0, y: 0}, rng() * 360, 180 + rng() * 420); if (dry(w, p) && !w.wood(p.x, p.y) && seen(w, p).length >= 3 && goodPair(w, p)) return p; } return null; }
export const LEGS = 4;
/** Marşrut: başlanğıcdan 4 keçid; sonuncusu gizli sandıqdır. */
export function makeCourse(w, rng) {
    for (let k = 0; k < 200; k++) { const pts = [{x: 0, y: 0}], turn = rng() < 0.5 ? 1 : -1; let az = rng() * 360, ok = true; for (let i = 0; i < LEGS && ok; i++) { const d = 280 + Math.round(rng() * 18) * 10, q = step(pts[i], Math.round(az), d); ok = max(abs(q.x), abs(q.y)) < 900 && dry(w, q) && w.marks.every(m => dist(q, m) > 130) && pts.every(o => dist(o, q) > 200); pts.push(q); az += turn * (65 + rng() * 45); } if (ok) return pts; } return null;
}
export const legOf = (pts, i) => ({az: Math.round(bearing(pts[i], pts[i + 1])) % 360, d: Math.round(dist(pts[i], pts[i + 1]) / 10) * 10});
/** Yararlı dünya: başlanğıcdan ≥ 3 nişangah görünür, gizli yer və marşrut mövcuddur. */
export function makeWorld(seed) {
    for (let k = 0; ; k++) { const w = build((seed + k * 7919) >>> 0); if (!goodPair(w, {x: 0, y: 0}) || seen(w, {x: 0, y: 0}).length < 3) continue; const spot = hiddenSpot(w, w.rng), course = makeCourse(w, w.rng); if (!spot || !course) continue; w.seed = seed; w.spot = spot; w.course = course; w.pair = 1.36 + Math.round(w.rng() * 14) * 0.02; w.lane = Math.round(bearing({x: 0, y: 0}, goodPair(w, {x: 0, y: 0})[0]) + 25) % 360; return w; }
}
export const OK = {aim: 1.5, align: 3, sight: 2, decl: 2, resect: 75, pace: 0.04, see: 40, punch: 12};
/** Nişan alınmış nişangah: mərkəz xəttinə ən yaxın, 1,5° daxilində. */
export function aimed(list, p, heading) { let best = null, bd = OK.aim; for (const m of list) { const d = abs(diff(bearing(p, m), heading)); if (d <= bd) { bd = d; best = m; } } return best; }
export const hms = s => `${floor(s / 60)}:${String(floor(s % 60)).padStart(2, "0")}`;
/** Horizontalların xana parçaları (marching squares): [x1,y1,x2,y2] xana payı ilə. */
export function crossings(a, b, c, d, L) { const p = [], e = (u, v, x1, y1, x2, y2) => { if (u < L !== v < L) { const t = (L - u) / (v - u); p.push(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t); } }; e(a, b, 0, 0, 1, 0); e(b, c, 1, 0, 1, 1); e(c, d, 1, 1, 0, 1); e(d, a, 0, 1, 0, 0); return p; }
export {PI};
