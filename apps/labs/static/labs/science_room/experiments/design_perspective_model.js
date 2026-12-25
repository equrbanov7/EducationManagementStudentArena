// Perspektiva masası — təmiz model. Kamera birləşmə nöqtələrindən qurulur: şəkil müstəvisində baş nöqtə p, məsafə f.
// Dünya oxları: A (sağa / sağ nöqtəyə), B (dərinliyə / sol nöqtəyə), U (yuxarı). o — lövbər nöqtənin kamera koordinatı, metr.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);
const unit = v => { const n = Math.hypot(...v); return v.map(x => x / n); }, neg = v => v.map(x => -x);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const EYE = 1.7, NEAR = 0.35;

/** 1 nöqtə: B oxu birbaşa dərinliyə gedir; f — baxış məsafəsi (piksel). */
export function onePoint({vx, hy, f, ax, ay, S}) { return {A: [1, 0, 0], B: [0, 0, 1], U: [0, -1, 0], p: [vx, hy], f, o: [(ax - vx) / S, (ay - hy) / S, f / S]}; }
/** 2 nöqtə: düzbucaqlı künc üçün (x₁−p)(p−x₂) = f². */
export function twoPoint({x1, x2, hy, ax, ay, S}) {
    const px = clamp(ax, x1 + 20, x2 - 20), f = Math.sqrt((px - x1) * (x2 - px));
    return {A: unit([x2 - px, 0, f]), B: unit([x1 - px, 0, f]), U: [0, -1, 0], p: [px, hy], f, o: [(ax - px) / S, (ay - hy) / S, f / S]};
}
/** 3 nöqtə: baş nöqtə birləşmə nöqtələri üçbucağının ortosentridir. */
export function threePoint({x1, x2, hy, x3, y3, ax, ay, S}) {
    const px = clamp(x3, x1 + 20, x2 - 20), py = hy + (px - x1) * (x2 - px) / (y3 - hy), f2 = (py - hy) * (y3 - py); if (!(f2 > 1)) return null;
    const f = Math.sqrt(f2), v = unit([0, y3 - py, f]);
    return {A: unit([x2 - px, hy - py, f]), B: unit([x1 - px, hy - py, f]), U: y3 > hy ? neg(v) : v, p: [px, py], f, o: [(ax - px) / S, (ay - py) / S, f / S]};
}
export const toCam = (c, [a, b, y]) => [0, 1, 2].map(i => c.o[i] + a * c.A[i] + b * c.B[i] + y * c.U[i]);
export const toScreen = (c, q) => [c.p[0] + c.f * q[0] / q[2], c.p[1] + c.f * q[1] / q[2]];
export const project = (c, pt) => { const q = toCam(c, pt); return q[2] > 1e-6 ? toScreen(c, q) : null; };
/** Çoxbucaqlını yaxın müstəvi ilə kəsib ekrana salır. */
export function polygon(c, pts) {
    const q = pts.map(p => toCam(c, p)), out = [];
    q.forEach((a, i) => { const b = q[(i + 1) % q.length], ia = a[2] >= NEAR, ib = b[2] >= NEAR; if (ia) out.push(a); if (ia !== ib) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push(a.map((v, k) => v + t * (b[k] - v))); } });
    return out.length > 2 ? out.map(a => toScreen(c, a)) : [];
}
/** Ekran nöqtəsi → yerdəki (a, b); üfüqdən yuxarıda null. */
export function ground(c, x, y, level = 0) { const r = [x - c.p[0], y - c.p[1], c.f], k = dot(r, c.U), t = (dot(c.o, c.U) + level) / k; return t > 0 && Number.isFinite(t) ? {a: t * dot(r, c.A) - dot(c.o, c.A), b: t * dot(r, c.B) - dot(c.o, c.B)} : null; }
export const eyeHeight = (hy, G, S) => (G - hy) / S;

// ── küçə və otaq əşyaları: w (en, A üzrə), l (dərinlik, B üzrə), h, metr ──
export const ITEMS = {
    house: {name: "Ev", w: 5, l: 7, h: 4.6, scene: "street"}, tower: {name: "Hündür ev", w: 6, l: 7, h: 9.5, scene: "street"}, tree: {name: "Ağac", w: 1.6, l: 1.6, h: 4.2, scene: "street"},
    lamp: {name: "Fənər", w: 0.5, l: 0.5, h: 3.8, scene: "street"}, person: {name: "Adam", w: 0.6, l: 0.4, h: 1.7, scene: "street"},
    table: {name: "Masa", w: 1.4, l: 0.8, h: 0.75, scene: "room"}, chair: {name: "Stul", w: 0.45, l: 0.45, h: 0.9, scene: "room"}, bed: {name: "Çarpayı", w: 1.4, l: 2, h: 0.55, scene: "room"}, wardrobe: {name: "Şkaf", w: 0.6, l: 1.4, h: 2.1, scene: "room"}, sofa: {name: "Divan", w: 0.9, l: 1.9, h: 0.8, scene: "room"},
};
export const ROOM = {w: 5, l: 5.5, h: 2.8}, ROAD = 3, FACADE = 5;
export const isBuilding = k => k === "house" || k === "tower";
/** Əşyanı icazəli yerə salır: ev fasad xəttinə yapışır, ağac və fənər səkiyə, mebel divarların içində qalır. */
export function place(kind, a, b) {
    const t = ITEMS[kind]; if (t.scene === "room") return {a: clamp(a, -ROOM.w / 2 + t.w / 2, ROOM.w / 2 - t.w / 2), b: clamp(b, t.l / 2, ROOM.l - t.l / 2)};
    const s = a < 0 ? -1 : 1; if (isBuilding(kind)) return {a: s * (FACADE + t.w / 2), b: clamp(b, 0.5 + t.l / 2, 60)};
    if (kind !== "person") return {a: s * clamp(Math.abs(a), ROAD + 0.6, FACADE - 0.6), b: clamp(b, 0.6, 60)}; return {a: clamp(a, -FACADE + 0.4, FACADE - 0.4), b: clamp(b, 0.2, 60)};
}
export const overlap = (p, q) => { const s = ITEMS[p.k], t = ITEMS[q.k]; return Math.abs(p.a - q.a) < (s.w + t.w) / 2 - 0.02 && Math.abs(p.b - q.b) < (s.l + t.l) / 2 - 0.02; };
export const clashes = list => { const s = new Set(); list.forEach((p, i) => list.forEach((q, j) => { if (i !== j && overlap(p, q)) s.add(i); })); return s; };
export function streetReport(list, eye) {
    const n = f => list.filter(f).length, people = list.filter(o => o.k === "person").map(o => o.b), spread = people.length ? Math.max(...people) - Math.min(...people) : 0;
    const r = {left: n(o => isBuilding(o.k) && o.a < 0), right: n(o => isBuilding(o.k) && o.a > 0), green: n(o => o.k === "tree" || o.k === "lamp"), people: people.length, spread, eye, clash: clashes(list).size};
    r.ok = r.left > 0 && r.right > 0 && r.green >= 2 && r.people >= 3 && spread >= 8 && Math.abs(eye - EYE) <= 0.05 && !r.clash; return r;
}
/** Otaq: qarşı divarın iki yanında sol və sağ divarın şəkildəki eni. */
export function wallWidths(c) { const x = (a, b) => project(c, [a, b, 0])[0], h = ROOM.w / 2; return {left: x(-h, ROOM.l) - x(-h, 0), right: x(h, 0) - x(h, ROOM.l)}; }

// ── dərinlik: bərabər aralıqlı dirəklər ──
export const POLE = {a: 3.4, h: 3.8, first: 1, step: 3.2, n: 5};
export const poleTrue = i => POLE.first + i * POLE.step;
/** Hər aralığın birinci (düzgün) aralığa görə fərqi, hissə ilə. */
export const poleErrors = z => z.slice(1).map((v, i) => (v - z[i]) / POLE.step - 1).slice(1);
/** Diaqonal üsulu: (k−1)-ci dirəyin başından k-cının ortasına çəkilən xətt yerdə növbəti dirəyi verir. */
export const nextByDiagonal = (z0, z1) => 2 * z1 - z0;
export const POLE_OK = 0.12;

// ── 60° baxış konusu ──
export const coneRadius = f => f * Math.tan(Math.PI / 6);
export const BLOCK = {a: 5.2, b: 4.2, h: 4.8};
export const corners = ({a, b, h}, y0 = 0) => [[0, 0], [a, 0], [a, b], [0, b]].flatMap(([x, z]) => [[x, z, y0], [x, z, y0 + h]]);
export function coneReport(c) { const r = coneRadius(c.f), far = Math.max(...corners(BLOCK).filter((_, i) => i < 4 || i > 5).map(p => { const s = project(c, p); return s ? Math.hypot(s[0] - c.p[0], s[1] - c.p[1]) : Infinity; })); return {r, far, angle: 2 * Math.atan(far / c.f) * 180 / Math.PI, ok: far <= r}; }

// ── 3 nöqtə: eskizə uyğunlaşdırma ──
export const TOWER = {a: 2.1, b: 2.1, h: 5};
export function matchError(c, target) { if (!c || !target) return Infinity; const s = y => (y ? -TOWER.h : 0); let sum = 0, n = 0; for (const [a, b, y] of [[0, 0, 0], [TOWER.a, 0, 0], [0, TOWER.b, 0], [TOWER.a, TOWER.b, 0], [0, 0, 1], [TOWER.a, 0, 1], [0, TOWER.b, 1]]) { const p = project(c, [a, b, s(y)]), q = project(target, [a, b, s(y)]); if (!p || !q) return Infinity; sum += Math.hypot(p[0] - q[0], p[1] - q[1]); n++; } return sum / n; }
export const MATCH_OK = 6;

// ── səhvi tap ──
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** İki fasadlı binanın üfüqi xətləri; biri (bad) birləşmə nöqtəsindən yayınır. skew — hündürlük fərqi, metr. */
export function puzzle(seed, level = 0) {
    const r = rng(seed * 7919 + 13), floors = 4 + Math.floor(r() * 2), h = 5.4, lines = [];
    for (const side of ["a", "b"]) for (let i = 0; i <= floors; i++) lines.push({side, y: h * i / floors, dy: 0});
    const inner = lines.map((l, i) => i).filter(i => lines[i].y > 0 && lines[i].y < h), bad = inner[Math.floor(r() * inner.length)], skew = (r() < 0.5 ? -1 : 1) * Math.max(0.24, 0.42 - 0.06 * level);
    lines[bad].dy = skew; return {lines, bad, h, len: {a: 5.6, b: 4.6}, x1: 0.05 + 0.13 * r(), x2: 0.82 + 0.13 * r(), hy: 0.5 + 0.28 * r()};
}
export const lineEnds = (pz, i) => { const l = pz.lines[i], n = pz.len[l.side], at = (t, y) => (l.side === "a" ? [t, 0, y] : [0, t, y]); return [at(0, l.y - l.dy / 2), at(n, l.y + l.dy / 2)]; };
export function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(p.x - a[0] - t * dx, p.y - a[1] - t * dy); }
/** Xəttin davamı birləşmə nöqtəsindən nə qədər kənardan keçir (piksel). */
export const missDistance = (a, b, v) => Math.abs((b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
