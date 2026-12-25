// Qlobus və dünya — saf model: kürə həndəsəsi, böyük çevrə və loksodrom, proyeksiyalar və Tisso
// ellipsi, günəşin vəziyyəti, gün uzunluğu, saat qurşaqları, tapmaca xalları. DOM yoxdur, təsadüf verilir.
export const R = 6371, RAD = Math.PI / 180, DEG = 180 / Math.PI, TAU = Math.PI * 2;
const {sin, cos, tan, asin, acos, atan2, sqrt, abs, max, min, log, PI} = Math;
export const clamp = (v, a, b) => max(a, min(b, v));
export const wrap = lon => ((lon + 180) % 360 + 360) % 360 - 180;
export const num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);

// ── vektorlar ────────────────────────────────────────────────────────
export const vec = (lat, lon) => { const p = lat * RAD, l = lon * RAD, c = cos(p); return [c * cos(l), c * sin(l), sin(p)]; };
export const geo = v => ({lat: asin(clamp(v[2] / Math.hypot(...v), -1, 1)) * DEG, lon: atan2(v[1], v[0]) * DEG});
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const angle = (a, b) => atan2(Math.hypot(...cross(a, b)), dot(a, b));
/** Baxış bazisi: mərkəz c, şərq e, şimal n. */
export function basis(lat, lon) { const p = lat * RAD, l = lon * RAD; return {c: vec(lat, lon), e: [-sin(l), cos(l), 0], n: [-sin(p) * cos(l), -sin(p) * sin(l), cos(p)]}; }
/** Ortoqrafik proyeksiyanın tərsi: diskdəki (x, y), vahid radius → enlik/uzunluq, kənarda null. */
export function unproject(B, x, y) { const r2 = x * x + y * y; if (r2 > 1) return null; const z = sqrt(1 - r2); return geo([0, 1, 2].map(i => B.c[i] * z + B.e[i] * x + B.n[i] * y)); }

// ── məsafə və istiqamət ──────────────────────────────────────────────
export function haversine(a, b) { const dp = (b.lat - a.lat) * RAD, dl = (b.lon - a.lon) * RAD, h = sin(dp / 2) ** 2 + cos(a.lat * RAD) * cos(b.lat * RAD) * sin(dl / 2) ** 2; return 2 * R * asin(min(1, sqrt(h))); }
export function bearing(a, b) { const p1 = a.lat * RAD, p2 = b.lat * RAD, dl = (b.lon - a.lon) * RAD; return (atan2(sin(dl) * cos(p2), cos(p1) * sin(p2) - sin(p1) * cos(p2) * cos(dl)) * DEG + 360) % 360; }
export const finalBearing = (a, b) => (bearing(b, a) + 180) % 360;
const psi = p => log(tan(PI / 4 + p / 2));
/** Loksodrom: sabit azimutlu yol (qısa uzunluq fərqi tərəfi). */
export function rhumb(a, b) {
    const p1 = a.lat * RAD, p2 = b.lat * RAD, dl = wrap(b.lon - a.lon) * RAD, dp = p2 - p1, ds = psi(p2) - psi(p1), q = abs(ds) > 1e-10 ? dp / ds : cos(p1);
    return {d: Math.hypot(dp, q * dl) * R, course: (atan2(dl, ds) * DEG + 360) % 360};
}
export function rhumbPath(a, b, n = 64) {
    const s1 = psi(a.lat * RAD), s2 = psi(b.lat * RAD), dl = wrap(b.lon - a.lon);
    return Array.from({length: n + 1}, (_, i) => { const t = i / n, s = s1 + (s2 - s1) * t; return {lat: (2 * Math.atan(Math.exp(s)) - PI / 2) * DEG, lon: a.lon + dl * t}; });
}
export function slerp(a, b, t) { const w = angle(a, b); if (w < 1e-9) return a.slice(); const s = sin(w), k = sin((1 - t) * w) / s, m = sin(t * w) / s; return [a[0] * k + b[0] * m, a[1] * k + b[1] * m, a[2] * k + b[2] * m]; }
export function greatPath(a, b, n = 64) { const u = vec(a.lat, a.lon), v = vec(b.lat, b.lon); return Array.from({length: n + 1}, (_, i) => geo(slerp(u, v, i / n))); }
export const threadLength = (a, m, b) => haversine(a, m) + haversine(m, b);
/** Sapın ən qısa yoldan artıqlığı, hissə (0 = böyük çevrə). */
export const slack = (a, m, b) => threadLength(a, m, b) / haversine(a, b) - 1;
export const flightHours = km => Math.max(1, Math.round(km / 850 + 0.5));

// ── konturlar ────────────────────────────────────────────────────────
/** Uzunluqları kəsilməz edir (180°-dən keçəndə sıçrayış olmasın). */
export function unwrap(pts) { const out = [pts[0].slice()]; for (let i = 1; i < pts.length; i++) out.push([out[i - 1][0] + wrap(pts[i][0] - out[i - 1][0]), pts[i][1]]); return out; }
/** Qapalı Katmull-Rom hamarlanması: hər tərəf n hissəyə bölünür. Verilən nöqtələr yerində qalır. */
export function smooth(pts, n = 3) {
    const m = pts.length, out = [], turn = Math.round((pts[0][0] - pts[m - 1][0]) / 360) * 360, at = i => { const k = ((i % m) + m) % m, w = Math.floor(i / m); return [pts[k][0] - w * turn, pts[k][1]]; };
    for (let i = 0; i < m; i++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; for (let j = 0; j < n; j++) { const t = j / n, T = 0.7, f = k => { const v1 = (c[k] - a[k]) / 2 * T, v2 = (d[k] - b[k]) / 2 * T, t2 = t * t, t3 = t2 * t; return b[k] * (2 * t3 - 3 * t2 + 1) + c[k] * (3 * t2 - 2 * t3) + v1 * (t3 - 2 * t2 + t) + v2 * (t3 - t2); }; out.push([f(0), clamp(f(1), -89.9, 89.9)]); } }
    return out;
}
/** Kürə çoxbucaqlısının işarəli sahəsi (steradian); müsbət = daxili tərəf solda. Yarımkürədən kiçik fiqurlar üçün. */
export function solidAngle(ring) {
    let c = [0, 0, 0]; for (const v of ring) c = [c[0] + v[0], c[1] + v[1], c[2] + v[2]]; c = unit(c);
    let s = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; s += 2 * atan2(dot(c, cross(a, b)), 1 + dot(a, b) + dot(b, c) + dot(c, a)); } return s;
}
/** Vektor halqası: həmişə daxili tərəf solda. */
export function ringOf(pts) { const v = pts.map(([lon, lat]) => vec(lat, lon)); return solidAngle(v) < 0 ? v.reverse() : v; }
export const areaKm2 = ring => abs(solidAngle(ring)) * R * R;
/** Bucaq radiusu r (radian) olan kiçik çevrə. */
export function capRing(center, r, n = 48) { const c = vec(center.lat, center.lon), h = abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u = unit(cross(h, c)), w = cross(c, u); return Array.from({length: n}, (_, i) => { const t = i / n * TAU, a = cos(r), b = sin(r) * cos(t), d = sin(r) * sin(t); return [0, 1, 2].map(k => c[k] * a + u[k] * b + w[k] * d); }); }
/** Fiquru kürə üzərində yeni mərkəzə aparır (ölçü və forma dəyişmir, şimal istiqaməti saxlanır). */
export function moveRing(ring, from, to) { const A = basis(from.lat, from.lon), B = basis(to.lat, to.lon); return ring.map(v => { const x = dot(v, A.e), y = dot(v, A.n), z = dot(v, A.c); return [0, 1, 2].map(i => B.e[i] * x + B.n[i] * y + B.c[i] * z); }); }
export const ringGeo = ring => unwrap(ring.map(v => { const q = geo(v); return [q.lon, q.lat]; }));
/** Halqanın mərkəzi. */
export function centroid(ring) { let c = [0, 0, 0]; for (const v of ring) c = [c[0] + v[0], c[1] + v[1], c[2] + v[2]]; return geo(c); }
/** Halqanın görünən yarımkürədəki hissəsi: disk koordinatlarında (vahid radius) qapalı konturlar. */
export function clipDisc(ring, B) {
    const n = ring.length, X = new Array(n), Y = new Array(n), Z = new Array(n); let vis = 0;
    for (let i = 0; i < n; i++) { const v = ring[i]; X[i] = dot(v, B.e); Y[i] = dot(v, B.n); Z[i] = dot(v, B.c); if (Z[i] >= 0) vis++; }
    if (!vis) return []; if (vis === n) return [X.map((x, i) => [x, Y[i]])];
    const edge = (i, j) => { const t = Z[i] / (Z[i] - Z[j]), x = X[i] + (X[j] - X[i]) * t, y = Y[i] + (Y[j] - Y[i]) * t, l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    const segs = []; let s = 0; while (!(Z[s] < 0 && Z[(s + 1) % n] >= 0)) s++;
    for (let k = 0, cur = null; k < n; k++) { const i = (s + k) % n, j = (i + 1) % n; if (Z[i] < 0 && Z[j] >= 0) cur = [edge(i, j)]; if (Z[j] >= 0) cur?.push([X[j], Y[j]]); if (Z[i] >= 0 && Z[j] < 0) { cur.push(edge(i, j)); segs.push(cur); cur = null; } }
    const A = segs.map(q => ({p: q, a: atan2(q[0][1], q[0][0]), b: atan2(q.at(-1)[1], q.at(-1)[0]), used: false})), out = [];
    for (const first of A) {
        if (first.used) continue; let q = first; const path = [];
        do { q.used = true; path.push(...q.p); let best = null, bd = 9; for (const r of A) { if (r.used && r !== first) continue; const d = ((r.a - q.b) % TAU + TAU) % TAU; if (d < bd) { bd = d; best = r; } } for (let t = 0.06; t < bd; t += 0.06) path.push([cos(q.b + t), sin(q.b + t)]); q = best; } while (q && q !== first);
        out.push(path);
    }
    return out;
}

// ── proyeksiyalar (radian, vahid kürə; ekvatorda miqyas 1) ───────────
function theta(p) { if (abs(p) > PI / 2 - 1e-6) return Math.sign(p) * PI / 2; let t = p; for (let i = 0; i < 12; i++) { const d = (2 * t + sin(2 * t) - PI * sin(p)) / (2 + 2 * cos(2 * t)); t -= d; if (abs(d) < 1e-9) break; } return t; }
export const MERC_MAX = 82;
export const PROJ = {
    merc: {name: "Merkator", keeps: "bucaqları saxlayır", w: TAU, h: 2 * psi(MERC_MAX * RAD), f: (lat, lon) => [lon * RAD, psi(clamp(lat, -89.5, 89.5) * RAD)], inv: (x, y) => ({lon: x * DEG, lat: (2 * Math.atan(Math.exp(y)) - PI / 2) * DEG})},
    equi: {name: "Düzbucaqlı (1° = 1°)", keeps: "meridian boyunca məsafəni saxlayır", w: TAU, h: PI, f: (lat, lon) => [lon * RAD, lat * RAD], inv: (x, y) => ({lon: x * DEG, lat: y * DEG})},
    moll: {name: "Molveyde", keeps: "sahələri saxlayır", w: 4 * sqrt(2), h: 2 * sqrt(2), oval: true, f: (lat, lon) => { const t = theta(lat * RAD); return [2 * sqrt(2) / PI * lon * RAD * cos(t), sqrt(2) * sin(t)]; }, inv: (x, y) => { const t = asin(clamp(y / sqrt(2), -1, 1)); return {lat: asin(clamp((2 * t + sin(2 * t)) / PI, -1, 1)) * DEG, lon: x * PI / (2 * sqrt(2) * max(1e-6, cos(t))) * DEG}; }},
};
/** Tisso göstəriciləri: a, b yarımoxlar, sahə miqyası, ən böyük bucaq təhrifi ω (dərəcə). */
export function tissot(id, lat, lon = 0) {
    const f = PROJ[id].f, h = 0.01, c = cos(lat * RAD), [x1, y1] = f(lat, lon + h), [x0, y0] = f(lat, lon - h), [x3, y3] = f(lat + h, lon), [x2, y2] = f(lat - h, lon), k = 2 * h * RAD;
    const xe = (x1 - x0) / k / c, ye = (y1 - y0) / k / c, xn = (x3 - x2) / k, yn = (y3 - y2) / k, s = abs(xe * yn - ye * xn), q = xe * xe + ye * ye + xn * xn + yn * yn, u = sqrt(max(0, q + 2 * s)), v = sqrt(max(0, q - 2 * s)), a = (u + v) / 2, b = (u - v) / 2;
    return {a, b, area: s, omega: 2 * asin(clamp((a - b) / (a + b), 0, 1)) * DEG};
}
/** Fiqurun xəritədəki görünən sahəsi / həqiqi sahəsi. */
export function inflation(id, ring) { const f = PROJ[id].f, p = ringGeo(ring).map(([lon, lat]) => f(lat, lon)); let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - a[1] * b[0]; } return abs(s / 2) / abs(solidAngle(ring)); }

// ── günəş və vaxt (2027-ci il, UTC) ──────────────────────────────────
export const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
const LEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export function dateOf(day) { let d = ((Math.floor(day) - 1) % 365 + 365) % 365, m = 0; while (d >= LEN[m]) d -= LEN[m++]; return {d: d + 1, m}; }
export const dateText = day => { const {d, m} = dateOf(day); return `${d} ${MONTHS[m]}`; };
/** Günəşin meyli (δ) və zenitdə olduğu uzunluq. day = 1…365, utc saatla. */
export function sun(day, utc) {
    const n = 9861.5 + day - 1 + (utc - 0) / 24, g = (357.529 + 0.98560028 * n) * RAD, L = 280.459 + 0.98564736 * n, lam = (L + 1.915 * sin(g) + 0.02 * sin(2 * g)) * RAD, eps = 23.437 * RAD, ra = atan2(cos(eps) * sin(lam), cos(lam)) * DEG, eot = wrap(L - ra) * 4;
    return {lat: asin(sin(eps) * sin(lam)) * DEG, lon: wrap(-15 * (utc - 12 + eot / 60)), eot};
}
/** Gün uzunluğu, saat (refraksiya və günəş diski daxil: −0,833°). */
export function dayLength(lat, dec) { const c = (sin(-0.833 * RAD) - sin(lat * RAD) * sin(dec * RAD)) / (cos(lat * RAD) * cos(dec * RAD)); return c >= 1 ? 0 : c <= -1 ? 24 : 2 * acos(c) * DEG / 15; }
export const sunAltitude = (p, s) => 90 - angle(vec(p.lat, p.lon), vec(s.lat, s.lon)) * DEG;
/** Yerli vaxt: {day, h} — day tam gün nömrəsi, h 0…24. */
export function localTime(day, utc, tz) { const t = day * 24 + utc + tz, d = Math.floor(t / 24 + 1e-9); return {day: d, h: t - d * 24}; }
export const clockText = h => { const m = Math.round(h * 60) % 1440, t = (m + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
export const zoneOf = lon => Math.round(wrap(lon) / 15);
/** Uçuş: gediş yerli saatı və müddət → təyinatda yerli saat və təqvim günü fərqi. */
export function arrival(f, from, to) { const t = f.dep - from.tz + f.dur + to.tz; return {h: ((t % 24) + 24) % 24, shift: Math.floor(t / 24)}; }
/** Yol tarix xəttindən keçirmi (180° meridian, qısa tərəf). */
export const crossesDateLine = (a, b) => abs(b.lon - a.lon) > 180;
const PAIRS = [["tokyo", "honolulu"], ["auckland", "losangeles"], ["sydney", "honolulu"], ["honolulu", "tokyo"], ["losangeles", "tokyo"], ["honolulu", "auckland"], ["beijing", "losangeles"]];
export function makeFlight(cities, rng, prev) {
    let p; do p = PAIRS[Math.floor(rng() * PAIRS.length)]; while (prev && p[0] === prev.a && p[1] === prev.b);
    const a = cities.find(c => c.id === p[0]), b = cities.find(c => c.id === p[1]); return {a: a.id, b: b.id, dep: 6 + Math.floor(rng() * 17), dur: flightHours(haversine(a, b)), day: 1 + Math.floor(rng() * 360)};
}

// ── tapmaca ──────────────────────────────────────────────────────────
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const QUIZ = {hit: 750, need: 5}, LETTER_KM = 400, LETTERS = 3;
export const quizScore = d => Math.round(1000 * Math.exp(-max(0, d - 100) / 1800));
export function quizStep(q, d) { const ok = d <= QUIZ.hit, streak = ok ? q.streak + 1 : 0; return {streak, best: max(q.best, streak), total: q.total + quizScore(d), n: q.n + 1, ok}; }
/** Son yerləri təkrarlamadan növbəti indeks. */
export function nextPlace(n, recent, rng) { let i; do i = Math.floor(rng() * n); while (recent.includes(i)); return i; }
export const latText = (v, d = 1) => `${abs(v).toFixed(d).replace(".", ",")}° ${v >= 0 ? "şm. e." : "c. e."}`;
export const lonText = (v, d = 1) => { const w = wrap(v); return `${abs(w).toFixed(d).replace(".", ",")}° ${w >= 0 ? "ş. u." : "q. u."}`; };
