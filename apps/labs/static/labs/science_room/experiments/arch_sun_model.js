// Günəş və kölgə — təmiz model (DOM yoxdur): Günəşin yeri, kölgə çoxbucaqlıları, pəncərənin və
// həyətin günəş saatları, kölgəlik. Koordinatlar: x — şərq, y — şimal, z — yuxarı (metr). Vaxt — Günəş vaxtı.
const {PI, sin, cos, tan, asin, acos, atan2, max, min, hypot, abs} = Math;
export const RAD = PI / 180;
export const BAKU = 40.4, TILT = 23.44;
export const DAYS = {march: 80, june: 172, sept: 266, dec: 355};
export const PLOT = {x0: -23, x1: 23, y0: -18, y1: 18};
export const YARD = {x0: -13, x1: 9, y0: 5, y1: 16};
export const NEIGHBOUR = {x: 8, y: -13, w: 14, d: 6, h: 12, rot: 0};
export const TREES = [{x: -11, y: 14, r: 1.7, z: 4}, {x: -4.5, y: 14.6, r: 1.3, z: 3.2}, {x: 6.5, y: 13.6, r: 1.8, z: 4.2}, {x: 7.4, y: 7, r: 1.2, z: 3}, {x: -11.4, y: 7.4, r: 1.3, z: 3.1}];
export const SIZE = {w: 12, d: 8};                      // tələbənin binası (planda)
export const WINDOW = {w: 3, h: 1.8, sill: 0.9, gap: 0.3};   // baxılan pəncərə; gap — üst kənardan kölgəliyə qədər
export const LIMITS = {h: [6, 24], rot: [-90, 90], over: [0, 2.5], lat: [0, 66]};

export const clamp = (v, a, b) => max(a, min(b, v));
/** İlin n-ci günündə Günəşin meyli, dərəcə (Kuper düsturu). */
export const declination = n => TILT * sin(2 * PI * (284 + n) / 365);

/** Günəşin yeri: alt — hündürlük, az — azimut (şimaldan saat əqrəbi ilə), v — Günəşə yönələn vahid vektor. */
export function sun(lat, day, hour) {
    const f = lat * RAD, d = declination(day) * RAD, H = 15 * (hour - 12) * RAD;
    const x = -cos(d) * sin(H), y = sin(d) * cos(f) - cos(d) * sin(f) * cos(H), z = sin(f) * sin(d) + cos(f) * cos(d) * cos(H);
    return {alt: asin(clamp(z, -1, 1)) / RAD, az: (atan2(x, y) / RAD + 360) % 360, v: {x, y, z}};
}
export const noonAltitude = (lat, day) => sun(lat, day, 12).alt;
/** Günorta hündürlüyündən enlik (Günəş cənubdadırsa): φ = 90° − h + δ. */
export const latitudeFrom = (alt, day) => 90 - alt + declination(day);
export function dayLength(lat, day) {
    const c = -tan(lat * RAD) * tan(declination(day) * RAD);
    return c <= -1 ? 24 : c >= 1 ? 0 : 2 * acos(c) / RAD / 15;
}
export const shadowRatio = alt => (alt > 0 ? 1 / tan(alt * RAD) : Infinity);

const NAMES = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"], LEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export function dateText(n) {
    let k = clamp(Math.round(n), 1, 365), m = 0;
    while (k > LEN[m]) { k -= LEN[m]; m++; }
    return `${k} ${NAMES[m]}`;
}
export const clock = h => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

// ── həndəsə ───────────────────────────────────────────────────────────────
/** Qutunun plandakı küncləri (saat əqrəbinin əksinə); rot — dərəcə. İlk tərəf (0→1) — əsas fasaddır. */
export function footprint(b) {
    const c = cos(b.rot * RAD), s = sin(b.rot * RAD), w = b.w / 2, d = b.d / 2;
    return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => ({x: b.x + x * c - y * s, y: b.y + x * s + y * c}));
}
export const facadeNormal = b => ({x: sin(b.rot * RAD), y: -cos(b.rot * RAD)});
export function hull(points) {
    const p = points.slice().sort((a, b) => a.x - b.x || a.y - b.y), cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    if (p.length < 3) return p;
    const half = list => { const h = []; for (const q of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; };
    return [...half(p), ...half(p.reverse())];
}
export const area = poly => poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;
/** Qutunun yerdəki kölgəsi (özünün oturacağı ilə birlikdə). */
export function boxShadow(b, v) {
    if (v.z <= 0.01) return [];
    const f = footprint(b), k = b.h / v.z;
    return hull([...f, ...f.map(p => ({x: p.x - v.x * k, y: p.y - v.y * k}))]);
}
export function treeShadow(t, v, n = 18) {
    if (v.z <= 0.01) return [];
    const cx = t.x - v.x * t.z / v.z, cy = t.y - v.y * t.z / v.z, h = hypot(v.x, v.y) || 1e-9, ux = v.x / h, uy = v.y / h, out = [];
    for (let i = 0; i < n; i++) { const a = 2 * PI * i / n, p = cos(a) * t.r / v.z, q = sin(a) * t.r; out.push({x: cx + ux * p - uy * q, y: cy + uy * p + ux * q}); }
    return out;
}
/** Başqa qutunun (o) düz üzdəki kölgəsi. Üz: başlanğıc a, üfüqi vahid vektor u, normal n. Nəticə: {s, z} nöqtələri. */
export function shadowOnFace(o, a, u, n, v) {
    const facing = v.x * n.x + v.y * n.y;
    if (facing <= 1e-4 || v.z <= 0) return [];
    const f = footprint(o), pts = [], dist = p => (p.x - a.x) * n.x + (p.y - a.y) * n.y;
    const put = (p, z) => { const k = dist(p) / facing, x = p.x - v.x * k, y = p.y - v.y * k; pts.push({x: (x - a.x) * u.x + (y - a.y) * u.y, y: z - v.z * k}); };
    f.forEach((p, i) => {
        const q = f[(i + 1) % 4], dp = dist(p), dq = dist(q);
        if (dp > 0) { put(p, 0); put(p, o.h); }
        if (dp * dq < 0) { const t = dp / (dp - dq), m = {x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t}; put(m, 0); put(m, o.h); }
    });
    return pts.length > 2 ? hull(pts) : [];
}
/** p nöqtəsindən Günəşə gedən şüa qutuya dəyirmi? */
export function hitsBox(p, v, b) {
    const c = cos(b.rot * RAD), s = sin(b.rot * RAD), dx = p.x - b.x, dy = p.y - b.y;
    const o = [dx * c + dy * s, -dx * s + dy * c, p.z], d = [v.x * c + v.y * s, -v.x * s + v.y * c, v.z], lo = [-b.w / 2, -b.d / 2, 0], hi = [b.w / 2, b.d / 2, b.h];
    let t0 = 1e-4, t1 = Infinity;
    for (let i = 0; i < 3; i++) {
        if (abs(d[i]) < 1e-9) { if (o[i] <= lo[i] || o[i] >= hi[i]) return false; continue; }
        const a = (lo[i] - o[i]) / d[i], e = (hi[i] - o[i]) / d[i];
        t0 = max(t0, min(a, e)); t1 = min(t1, max(a, e));
    }
    return t1 > t0 + 1e-6;
}
export function hitsTree(p, v, t) {
    const x = t.x - p.x, y = t.y - p.y, z = t.z - p.z, k = x * v.x + y * v.y + z * v.z;
    return k > 0 && x * x + y * y + z * z - k * k < t.r * t.r;
}
/** İki döndərilmiş düzbucaqlının üst-üstə düşməsi (ayıran ox üsulu); m — tələb olunan məsafə. */
export function overlaps(a, b, m = 0) {
    const A = footprint(a), B = footprint(b);
    for (const P of [A, B]) for (let i = 0; i < 2; i++) {
        const e = {x: P[i + 1].x - P[i].x, y: P[i + 1].y - P[i].y}, L = hypot(e.x, e.y), n = {x: -e.y / L, y: e.x / L}, on = Q => Q.map(q => q.x * n.x + q.y * n.y), p = on(A), q = on(B);
        if (max(...p) + m <= min(...q) || max(...q) + m <= min(...p)) return false;
    }
    return true;
}
const yardBox = {x: (YARD.x0 + YARD.x1) / 2, y: (YARD.y0 + YARD.y1) / 2, w: YARD.x1 - YARD.x0, d: YARD.y1 - YARD.y0, h: 0, rot: 0};
/** Bina sahədən çıxmır, qonşuya və həyətə girmir. */
export const fits = b => footprint(b).every(p => p.x >= PLOT.x0 && p.x <= PLOT.x1 && p.y >= PLOT.y0 && p.y <= PLOT.y1) && !overlaps(b, NEIGHBOUR, 2) && !overlaps(b, yardBox, 0.01);

// ── pəncərə və kölgəlik ───────────────────────────────────────────────────
/** Fasada görə «profil» bucağı: kəsikdə şüanın üfüqlə bucağı. Günəş fasadın arxasındadırsa null. */
export function profile(b, v) {
    const n = facadeNormal(b), c = v.x * n.x + v.y * n.y;
    return c > 1e-3 && v.z > 0 ? atan2(v.z, c) / RAD : null;
}
/** Kölgəlik pəncərənin hansı hissəsini örtür (0…1); kölgəlik yanlara doğru uzun sayılır. */
export function covered(over, tanP) { return clamp((over * tanP - WINDOW.gap) / WINDOW.h, 0, 1); }
/** Pəncərənin birbaşa günəş düşən payı 0…1. */
export function windowLit(b, over, v) {
    const p = profile(b, v);
    if (p == null) return 0;
    const n = facadeNormal(b), u = {x: -n.y, y: n.x}, top = WINDOW.sill + WINDOW.h, cut = top - covered(over, tan(p * RAD)) * WINDOW.h;
    let open = 0;
    for (const s of [-1, 0, 1]) for (let i = 0; i < 6; i++) {
        const z = WINDOW.sill + WINDOW.h * (i + 0.5) / 6;
        if (z > cut) continue;
        const q = {x: b.x + n.x * b.d / 2 + u.x * s * 1.2, y: b.y + n.y * b.d / 2 + u.y * s * 1.2, z};
        if (!hitsBox(q, v, NEIGHBOUR)) open++;
    }
    const part = (cut - WINDOW.sill) / WINDOW.h, cells = [0, 1, 2, 3, 4, 5].filter(i => WINDOW.sill + WINDOW.h * (i + 0.5) / 6 <= cut).length * 3;
    return cells ? part * open / cells : 0;
}
/** Gün ərzində pəncərə: list — [saat, pay]; hours — pəncərənin yarıdan çoxu işıqlı olan saatlar. */
export function windowDay(b, over, lat, day, step = 1 / 12) {
    const list = []; let hours = 0;
    for (let t = step / 2; t < 24; t += step) { const s = sun(lat, day, t); if (s.v.z <= 0) continue; const k = windowLit(b, over, s.v); list.push([t, k]); if (k >= 0.5) hours += step; }
    return {list, hours: min(hours, dayLength(lat, day))};
}
/** Yerin günəş saatları xəritəsi: 2 m-lik xanalar; yard — həyətin orta qiyməti. */
export const CELL = 2, NX = (PLOT.x1 - PLOT.x0) / CELL, NY = (PLOT.y1 - PLOT.y0) / CELL;
export function sunMap(b, lat, day, step = 1 / 3) {
    const map = new Float32Array(NX * NY), rays = [];
    for (let t = step / 2; t < 24; t += step) { const s = sun(lat, day, t); if (s.v.z > 0.01) rays.push(s.v); }
    let sum = 0, cnt = 0;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const p = {x: PLOT.x0 + (i + 0.5) * CELL, y: PLOT.y0 + (j + 0.5) * CELL, z: 0.02}; let h = 0;
        for (const v of rays) if (!hitsBox(p, v, b) && !hitsBox(p, v, NEIGHBOUR) && !TREES.some(t => hitsTree(p, v, t))) h += step;
        map[j * NX + i] = h;
        if (p.x > YARD.x0 && p.x < YARD.x1 && p.y > YARD.y0 && p.y < YARD.y1) { sum += h; cnt++; }
    }
    return {map, yard: sum / cnt, max: rays.length * step};
}
/** Kölgəliyin yoxlanması: verilmiş enlikdə yay və qış günortası. */
export function shadeTest(b, over, lat = BAKU) {
    return {summer: windowLit(b, over, sun(lat, DAYS.june, 12).v), winter: windowLit(b, over, sun(lat, DAYS.dec, 12).v)};
}
/** Cənub fasadı üçün analitik həddlər: yayda tam kölgə üçün ən kiçik, qışda tam işıq üçün ən böyük çıxıntı. */
export function overhangRange(lat) {
    return {min: (WINDOW.gap + WINDOW.h) / tan(noonAltitude(lat, DAYS.june) * RAD), max: WINDOW.gap / tan(noonAltitude(lat, DAYS.dec) * RAD)};
}
export const START = {x: 4, y: -2, rot: 0, h: 18, over: 0, lat: BAKU, day: DAYS.dec, hour: 9};
export const cityFrom = rnd => { let lat; do { lat = Math.round(25 + rnd() * 35); } while (abs(lat - 40) < 4); return lat; };
