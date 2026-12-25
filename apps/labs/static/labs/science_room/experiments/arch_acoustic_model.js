// Zalın akustikası — hesab modeli (DOM-suz). Zalın uzununa kəsiyi: xəyali mənbələr və şüalar (güzgü əksi),
// Sebin / Eyrinq əks-səda müddəti, Barron düsturu ilə səsin enerji payları. Uzunluq m, vaxt s, enerji 10 m-dəki
// birbaşa səsə nisbətən faizlə (Barron): birbaşa d = 100/r².

export const C = 343, BANDS = [125, 250, 500, 1000, 2000, 4000], STAGE = 8, STAGE_H = 1.2, RAKE = 0.07, EAR = 1.2;
/** Udma əmsalları (125 … 4000 Hs), dərsliklərdəki tipik qiymətlər. */
export const MATERIALS = {
    plaster: {label: "Suvaq", a: [0.013, 0.015, 0.02, 0.03, 0.04, 0.05]},
    concrete: {label: "Beton", a: [0.01, 0.01, 0.015, 0.02, 0.02, 0.02]},
    wood: {label: "Taxta panel", a: [0.28, 0.22, 0.17, 0.09, 0.1, 0.11]},
    glass: {label: "Şüşə", a: [0.35, 0.25, 0.18, 0.12, 0.07, 0.04]},
    curtain: {label: "Qalın pərdə", a: [0.14, 0.35, 0.55, 0.72, 0.7, 0.65]},
    panel: {label: "Səsuducu panel", a: [0.17, 0.55, 0.8, 0.9, 0.85, 0.8]},
};
export const SEATS = {wood: {label: "Taxta stul", a: [0.15, 0.19, 0.22, 0.39, 0.38, 0.3]}, soft: {label: "Yumşaq kreslo", a: [0.19, 0.37, 0.56, 0.67, 0.61, 0.59]}};
export const PEOPLE = [0.39, 0.57, 0.8, 0.94, 0.92, 0.87], FLOOR = [0.15, 0.11, 0.1, 0.07, 0.06, 0.07];
/** Havanın udması 4m, 1/m (20 °C, 50 % rütubət). */
export const AIR = [0.0004, 0.0012, 0.0025, 0.0043, 0.0091, 0.0274];
export const WALLS = {flat: "Düz", concave: "Çökük", diffuse: "Səpici"}, SCATTER = 0.75, ECHO_MS = 50, ECHO_DB = -15;
export const SURFACES = {ceiling: "Tavan", side: "Yan divarlar", back: "Arxa divar", front: "Səhnə arxası"};
export const LECTURE = [0.8, 1], CONCERT = [1.8, 2.2];
export const DEFAULT = Object.freeze({L: 30, H: 11, W: 20, ceiling: "plaster", side: "plaster", back: "plaster", front: "wood", shape: "flat", R: 12, seats: "wood", people: 0, sx: 4, rx: 18});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);
export function cleanHall(o) {
    const s = o && typeof o === "object" ? o : {}, D = DEFAULT, mat = k => (Object.hasOwn(MATERIALS, String(s[k])) ? s[k] : D[k]), L = Math.round(num(s.L, 18, 40, D.L));
    return {L, H: Math.round(num(s.H, 6, 14, D.H) * 2) / 2, W: Math.round(num(s.W, 10, 30, D.W)), ceiling: mat("ceiling"), side: mat("side"), back: mat("back"), front: mat("front"), shape: Object.hasOwn(WALLS, String(s.shape)) ? s.shape : D.shape, R: num(s.R, 8, 24, D.R), seats: Object.hasOwn(SEATS, String(s.seats)) ? s.seats : D.seats, people: Math.round(num(s.people, 0, 100, D.people)), sx: num(s.sx, 1, STAGE - 1, D.sx), rx: num(s.rx, STAGE + 1.5, L - 2, Math.min(D.rx, L - 2))};
}
export const rise = h => (h.L - STAGE) * RAKE;
export const floorY = (h, x) => (x < STAGE ? STAGE_H : (x - STAGE) * RAKE);
export const source = h => ({x: h.sx, y: STAGE_H + 1.7});
export const listener = h => ({x: h.rx, y: floorY(h, h.rx) + EAR});
export const area = h => { const t = STAGE_H * STAGE + rise(h) * (h.L - STAGE) / 2; return h.L * h.H - t; };
export const volume = h => area(h) * h.W;
export const seatAlpha = (h, b) => SEATS[h.seats].a[b] * (1 - h.people / 100) + PEOPLE[b] * h.people / 100;
export function surfaces(h) {
    const A = area(h), seats = (h.L - STAGE - 2) * h.W * 0.85, floor = h.L * h.W - seats;
    return {ceiling: h.L * h.W, side: 2 * A, back: (h.H - rise(h)) * h.W, front: (h.H - STAGE_H) * h.W, seats, floor};
}
/** Bir zolaqda: {S, A, mean, sabine, eyring}. */
export function reverb(h, b) {
    const s = surfaces(h), V = volume(h), al = {ceiling: MATERIALS[h.ceiling].a[b], side: MATERIALS[h.side].a[b], back: MATERIALS[h.back].a[b], front: MATERIALS[h.front].a[b], seats: seatAlpha(h, b), floor: FLOOR[b]};
    let S = 0, A = 0; for (const k in s) { S += s[k]; A += s[k] * al[k]; }
    const m = AIR[b] * V, mean = A / S; return {S, A, mean, V, sabine: 0.161 * V / (A + m), eyring: 0.161 * V / (-S * Math.log(1 - mean) + m)};
}
/** Orta tezliklər (500 və 1000 Hs) üzrə əks-səda müddəti — zallar bununla müqayisə olunur. */
export const T60 = h => (reverb(h, 2).eyring + reverb(h, 3).eyring) / 2;
export const T60sabine = h => (reverb(h, 2).sabine + reverb(h, 3).sabine) / 2;
const mid = a => (a[2] + a[3]) / 2, keep = (h, w) => 1 - (w === "floor" ? (mid(SEATS[h.seats].a) * (100 - h.people) + mid(PEOPLE) * h.people) / 100 : w === "stage" ? mid(FLOOR) : mid(MATERIALS[h[w]].a));

/** Barron: mövqedə enerji payları. Qaytarır {d, early50, late50, D50 %, G dB}. */
export function barron(h, T = T60(h)) {
    const s = source(h), r = Math.hypot(h.rx - s.x, listener(h).y - s.y), d = 100 / r / r, V = volume(h), k = 31200 * T / V, at = t => k * Math.exp(-13.8 * (r / C + t) / T);
    const early50 = at(0) - at(0.05), late50 = at(0.05), early80 = at(0) - at(0.08), late80 = at(0.08);
    return {r, d, early50, late50, D50: 100 * (d + early50) / (d + early50 + late50), C80: 10 * Math.log10((d + early80) / late80), G: 10 * Math.log10(d + at(0))};
}

// ── kəsiyin həndəsəsi ──────────────────────────────────────────────────────
export function planes(h) {
    const L = h.L, H = h.H, q = rise(h), n = Math.hypot(1, RAKE);
    return [
        {id: "ceiling", a: {x: 0, y: H}, b: {x: L, y: H}, n: {x: 0, y: -1}},
        {id: "back", a: {x: L, y: q}, b: {x: L, y: H}, n: {x: -1, y: 0}},
        {id: "front", a: {x: 0, y: STAGE_H}, b: {x: 0, y: H}, n: {x: 1, y: 0}},
        {id: "floor", a: {x: STAGE, y: 0}, b: {x: L, y: q}, n: {x: -RAKE / n, y: 1 / n}},
        {id: "stage", a: {x: 0, y: STAGE_H}, b: {x: STAGE, y: STAGE_H}, n: {x: 0, y: 1}},
    ];
}
/** Çökük arxa divarın qövsü: təpəsi x = L, mərkəzi son sıranın qulağı hündürlüyündə, yuxarıda tavana qovuşur. a0…a1 — bucaqlar. */
export function arc(h) { const y0 = rise(h), cy = y0 + EAR, R = Math.max(h.R, (h.H - cy) * 1.05); return {cx: h.L - R, cy, R, y0, a0: Math.asin((y0 - cy) / R), a1: Math.asin((h.H - cy) / R)}; }
const dot = (a, b) => a.x * b.x + a.y * b.y, mirror = (p, w) => { const d = (p.x - w.a.x) * w.n.x + (p.y - w.a.y) * w.n.y; return {x: p.x - 2 * d * w.n.x, y: p.y - 2 * d * w.n.y}; };
function hitPlane(p, q, w) {                                          // p→q parçasının divarla kəsişməsi
    const d1 = (p.x - w.a.x) * w.n.x + (p.y - w.a.y) * w.n.y, d2 = (q.x - w.a.x) * w.n.x + (q.y - w.a.y) * w.n.y; if (d1 * d2 >= 0) return null;
    const t = d1 / (d1 - d2), x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t, ab = {x: w.b.x - w.a.x, y: w.b.y - w.a.y}, u = ((x - w.a.x) * ab.x + (y - w.a.y) * ab.y) / dot(ab, ab);
    return u >= -1e-9 && u <= 1 + 1e-9 ? {x, y} : null;
}
/** Çökük divardan birinci tərtib əkslər: yol uzunluğunun stasionar nöqtələri. */
function arcHits(h, s, r) {
    const A = arc(h), N = 240, out = [], at = t => ({x: A.cx + A.R * Math.cos(t), y: A.cy + A.R * Math.sin(t)}), D = t => { const p = at(t), tx = -Math.sin(t), ty = Math.cos(t), ls = Math.hypot(p.x - s.x, p.y - s.y), lr = Math.hypot(p.x - r.x, p.y - r.y); return ((p.x - s.x) * tx + (p.y - s.y) * ty) / ls + ((p.x - r.x) * tx + (p.y - r.y) * ty) / lr; };
    const step = (A.a1 - A.a0) / N; let prev = D(A.a0);
    for (let i = 1; i <= N; i++) {
        let lo = A.a0 + step * (i - 1), hi = lo + step; const cur = D(hi);
        if (prev * cur < 0) { for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (D(m) * prev > 0) lo = m; else hi = m; } const p = at(lo), ls = Math.hypot(p.x - s.x, p.y - s.y), lr = Math.hypot(p.x - r.x, p.y - r.y), cos = Math.abs(((p.x - s.x) * Math.cos(lo) + (p.y - s.y) * Math.sin(lo)) / ls); out.push({p, ls, lr, gain: Math.min(12, (1 + lr / ls) / Math.max(1e-6, Math.abs(1 + lr / ls - 2 * lr / (A.R * cos))))}); }
        prev = cur;
    }
    return out;
}
/** Dinləyiciyə çatan ilk əkslər: [{walls, pts, dist, dt (s), e, dB}], birbaşa səs birincidir. */
export function reflections(h, order = 3) {
    const S = source(h), P = listener(h), W = planes(h), list = [], direct = Math.hypot(P.x - S.x, P.y - S.y), hall = 100 / direct ** 2;
    const push = (walls, pts, d2, e, k = 0) => { const dist = Math.hypot(d2, k * h.W), q = e / dist ** 2 * 100 * (k ? 2 * keep(h, "side") : 1); list.push({walls: k ? [...walls, "side"] : walls, pts, dist, dt: (dist - direct) / C, e: q, dB: 10 * Math.log10(q / hall)}); };
    const both = (walls, pts, d2, e) => { push(walls, pts, d2, e); if (walls.length < order) push(walls, pts, d2, e, 1); };
    both([], [S, P], direct, 1);
    const dfs = (img, seq) => {
        if (seq.length) {
            let to = P, ok = true; const pts = [P];
            for (let i = seq.length - 1; i >= 0 && ok; i--) { const q = hitPlane(to, img[i + 1], seq[i]); if (!q) ok = false; else { pts.unshift(q); to = q; } }
            const curved = h.shape === "concave" && seq.length === 1 && seq[0].id === "back";
            if (ok && !curved) { pts.unshift(S); const im = img.at(-1), e = seq.reduce((a, w) => a * keep(h, w.id) * (w.id === "back" && h.shape === "diffuse" ? 1 - SCATTER : 1), 1); both(seq.map(w => w.id), pts, Math.hypot(P.x - im.x, P.y - im.y), e); }
        }
        if (seq.length < order) for (const w of W) if (w !== seq.at(-1)) { const im = img.at(-1); if ((im.x - w.a.x) * w.n.x + (im.y - w.a.y) * w.n.y > 1e-9) dfs([...img, mirror(im, w)], [...seq, w]); }
    };
    dfs([S], []);
    if (h.shape === "concave") for (const q of arcHits(h, S, P)) both(["back"], [S, q.p, P], q.ls + q.lr, keep(h, "back") * q.gain);
    return list.filter(q => q.dB > -40).sort((a, b) => a.dt - b.dt);
}
/** Arxa divarın birinci əksi: səviyyə (birbaşa səsə nisbətən dB), gecikmə və düz divara nisbətən qazanc, dB. */
export function backWall(h) {
    const sum = q => { const l = reflections(q, 1).filter(r => r.walls.join() === "back"); return {e: l.reduce((a, r) => a + r.e, 0), dt: l.length ? l[0].dt : 0, dB: l.length ? 10 * Math.log10(l.reduce((a, r) => a + r.e, 0) / l.reduce((a, r) => a, 100 / barron(q, 1).r ** 2)) : -99}; };
    const me = sum(h), flat = sum({...h, shape: "flat"}); return {...me, gain: me.e && flat.e ? 10 * Math.log10(me.e / flat.e) : 0};
}
/** Quyruğun (Barron) t anındakı 10 ms-lik enerjisi. */
export function tail10(h, t) { const T = T60(h), k = 31200 * T / volume(h), r = barron(h, T).r; return k * Math.exp(-13.8 * (r / C + t) / T) * (1 - Math.exp(-0.138 / T)); }
/** Eşidilən əks-səda: 50 ms-dən gec gələn, −15 dB-dən güclü və quyruğun eyni andakı 10 ms-lik enerjisindən seçilən tək əks. */
export function echo(h) {
    let best = null; for (const q of reflections(h)) if (q.dt > ECHO_MS / 1000 && q.dB >= ECHO_DB && q.e > tail10(h, q.dt) && (!best || q.dB > best.dB)) best = q;
    return best;
}
/** Bir şüanın zalda yolu: [{x, y, e}] — e: əksdən sonra qalan enerji payı. Çökük divar qövsdür. */
export function trace(h, angle, bounces = 6, jitter = 0) {
    const W = planes(h), A = h.shape === "concave" ? arc(h) : null; let p = {...source(h)}, d = {x: Math.cos(angle), y: Math.sin(angle)}, e = 1; const out = [{...p, e}];
    for (let k = 0; k < bounces; k++) {
        let best = null;
        for (const w of W) { if (A && w.id === "back") continue; const v = dot(d, w.n); if (v >= -1e-9) continue; const t = -((p.x - w.a.x) * w.n.x + (p.y - w.a.y) * w.n.y) / v; if (t > 1e-6 && (!best || t < best.t)) best = {t, n: w.n, id: w.id}; }
        if (A) { const ox = p.x - A.cx, oy = p.y - A.cy, b = ox * d.x + oy * d.y, c = ox * ox + oy * oy - A.R ** 2, q = b * b - c; if (q > 0) { const t = -b + Math.sqrt(q), x = p.x + d.x * t, y = p.y + d.y * t; if (t > 1e-6 && x > A.cx && y >= A.y0 - 1e-6 && y <= h.H + 1e-6 && (!best || t < best.t + 1e-9)) best = {t, n: {x: (A.cx - x) / A.R, y: (A.cy - y) / A.R}, id: "back"}; } }
        if (!best) break;
        p = {x: p.x + d.x * best.t, y: p.y + d.y * best.t}; e *= keep(h, best.id); out.push({...p, e, id: best.id});
        const v = 2 * dot(d, best.n); d = {x: d.x - v * best.n.x, y: d.y - v * best.n.y};
        if (best.id === "back" && h.shape === "diffuse") { const a = Math.atan2(d.y, d.x) + Math.sin(angle * 97.3 + k * 5.1) * 0.9, q = {x: Math.cos(a), y: Math.sin(a)}; if (q.x < -0.1) d = q; }
        if (e < 0.06) break;
    }
    return out;
}
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Ölçülmüş sönmə əyrisi: [t, dB] — T-yə uyğun düz xətt, kiçik dalğalanma və −50 dB fon küyü. */
export function decayCurve(h, seed = 1) {
    const T = T60(h), r = rng(seed), out = []; let w = 0;
    for (let i = 0; i <= 160; i++) { const t = i / 160 * Math.max(1, 1.15 * T); w = w * 0.8 + (r() - 0.5) * 1.1; out.push([t, 10 * Math.log10(10 ** ((-60 * t / T + (t > 0 ? w : 0)) / 10) + 1e-5)]); }
    return out;
}
/** Çalınan impuls: birbaşa səs, ilk əkslər və üç zolaqda öz müddəti ilə sönən küy quyruğu. */
export function impulse(h, rate, seed = 7) {
    const Ts = [reverb(h, 1).eyring, T60(h), reverb(h, 5).eyring], n = Math.round(rate * Math.min(5, Math.max(...Ts) * 1.05 + 0.1)), x = new Float32Array(n), r = rng(seed), b = barron(h), kick = (t, a) => { const i0 = Math.round(t * rate); for (let i = 0; i < rate * 0.004 && i0 + i < n; i++) x[i0 + i] += a * (r() * 2 - 1) * Math.exp(-i / rate / 0.0012); };
    for (const q of reflections(h)) kick(q.dt, Math.sqrt(q.e / b.d) * 0.8);
    const lp = [0, 0], amp = Math.sqrt((b.early50 + b.late50) / b.d) * 0.55, c1 = 1 - Math.exp(-2 * Math.PI * 350 / rate), c2 = 1 - Math.exp(-2 * Math.PI * 2500 / rate);
    for (let i = 0; i < n; i++) { const t = i / rate, w = r() * 2 - 1; lp[0] += c1 * (w - lp[0]); lp[1] += c2 * (w - lp[1]); const on = Math.min(1, t / 0.02); x[i] += amp * on * Math.sqrt(13.8 / Math.max(0.3, Ts[1]) * 0.004) * (lp[0] * 3 * Math.exp(-6.91 * t / Ts[0]) + (lp[1] - lp[0]) * 1.4 * Math.exp(-6.91 * t / Ts[1]) + (w - lp[1]) * 0.6 * Math.exp(-6.91 * t / Ts[2])); }
    let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) x[i] /= m || 1; return x;
}
export const isLecture = h => { const T = T60(h); return T >= LECTURE[0] && T <= LECTURE[1] && barron(h).D50 >= 50 && !echo(h); };
export const isConcert = h => { const T = T60(h); return T >= CONCERT[0] && T <= CONCERT[1] && h.people >= 80 && !echo(h); };
/** Zalın dəyişməz hissəsi eynidirmi (ölçülər, oturacaqlar)? */
export const sameHall = (a, b) => ["L", "H", "W", "seats"].every(k => a[k] === b[k]);
/** İki zal yalnız bir səthin materialı ilə fərqlənirmi? */
export const oneSurface = (a, b) => sameHall(a, b) && ["people", "shape", "R"].every(k => a[k] === b[k]) && Object.keys(SURFACES).filter(k => a[k] !== b[k]).length === 1;
