// Atılan cismin hərəkəti — fizika modeli (DOM/kətandan asılı deyil).
// Cisim (0, h₀) nöqtəsindən v₀ sürəti ilə üfüqə θ bucaq altında atılır (x — üfüqi, y — yuxarı, metr).
//   Havasız:   a = (0, −g)  →  x = v₀cosθ·t,  y = h₀ + v₀sinθ·t − g t²/2
//              T = (v₀sinθ + √((v₀sinθ)² + 2gh₀)) / g,  R = v₀cosθ·T,  H = h₀ + (v₀sinθ)²/(2g)
//              ən böyük məsafə bucağı: tgθ* = v₀ / √(v₀² + 2gh₀)   (h₀ = 0 → 45°)
//   Havalı:    kvadratik müqavimət F = ½ρC_d A v²  (A = πd²/4), sürətə əks yönəlib:
//              a = (0, −g) − (k/m)|v|·v,  k = ½ρC_d A.  Analitik həll yoxdur — RK4, addım 2 ms;
//              yerə dəymə anı (y = 0) son addım daxilində xətti interpolyasiya ilə tapılır.
export const X0 = 214;          // səhnədə x = 0 (topun oxu) — piksel
export const GROUND = 588;      // səhnədə y = 0 (yer səthi) — piksel
export const AVAIL_W = 1200 - X0 - 44;
export const AVAIL_H = GROUND - 96;
export const LIM = {angle: [-20, 90], v0: [1, 40], h0: [0, 20], target: [2, 1200]};
export const TARGET_R = 1.5;    // hədəfin yarıeni, m
export const DEG = Math.PI / 180;
/** Sabitlər üçün vergüllü yazı (17.6 → «17,6»). */
export const dec = v => String(v).replace(".", ",");

export const PLANETS = [
    {value: "earth", label: "Yer", g: 9.81, rho: 1.225},
    {value: "moon", label: "Ay", g: 1.62, rho: 0},
    {value: "mars", label: "Mars", g: 3.71, rho: 0.020},
    {value: "jupiter", label: "Yupiter", g: 24.79, rho: 0.16},
];

// d — diametr (pianino üçün ekvivalent diametr), cd — müqavimət əmsalı.
export const PROJECTILES = [
    {id: "ball", label: "Tennis topu", m: 0.057, d: 0.067, cd: 0.55, px: 6, color: "#d4e157"},
    {id: "cannonball", label: "Top güllə", m: 17.6, d: 0.18, cd: 0.47, px: 8, color: "#3f4650"},
    {id: "pumpkin", label: "Balqabaq", m: 5, d: 0.37, cd: 0.6, px: 10, color: "#f08a24"},
    {id: "piano", label: "Pianino", m: 400, d: 2.2, cd: 1.2, px: 18, color: "#3b2a22"},
];

export const planetOf = v => PLANETS.find(p => p.value === v) || PLANETS[0];
export const projOf = id => PROJECTILES.find(p => p.id === id) || PROJECTILES[1];

/** Kütlə vahidinə düşən müqavimət sabiti k/m (1/m). Hava yoxdursa 0. */
export function dragPerMass(proj, planet, air) {
    if (!air || !planet.rho) return 0;
    const A = Math.PI * proj.d * proj.d / 4;
    return 0.5 * planet.rho * proj.cd * A / proj.m;
}

/** Havasız analitik həll. */
export function theory(angle, v0, h0, g) {
    const s = Math.sin(angle * DEG), c = Math.cos(angle * DEG);
    const vy = v0 * s;
    const T = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g;
    return {T, R: v0 * c * T, H: vy > 0 ? h0 + vy * vy / (2 * g) : h0, tApex: Math.max(0, vy / g)};
}
export const maxRangeNoDrag = (v0, h0, g) => (v0 / g) * Math.sqrt(v0 * v0 + 2 * g * h0);
export const bestAngle = (v0, h0, g) => Math.atan(v0 / Math.sqrt(v0 * v0 + 2 * g * h0)) / DEG;

/**
 * RK4 inteqrasiyası. Qaytarır: {samples: Float64Array [t,x,y,vx,vy]×n (hər 10 ms), n, T, R, H, apex, land}.
 */
export function simulate(angle, v0, h0, g, kpm) {
    const h = 0.002, every = 5, tMax = 240;
    const cap = Math.ceil(tMax / (h * every)) + 4;
    let buf = new Float64Array(5 * Math.min(cap, 4096));
    let n = 0;
    const push = (t, x, y, vx, vy) => {
        if (5 * (n + 1) > buf.length) { const nb = new Float64Array(buf.length * 2); nb.set(buf); buf = nb; }
        buf.set([t, x, y, vx, vy], 5 * n); n++;
    };
    let x = 0, y = h0, vx = v0 * Math.cos(angle * DEG), vy = v0 * Math.sin(angle * DEG), t = 0;
    let apex = {t: 0, x: 0, y: h0};
    push(0, x, y, vx, vy);
    if (h0 <= 0 && vy <= 0) {
        return {samples: buf, n, T: 0, R: 0, H: h0, apex, land: {t: 0, x: 0, y: 0, vx, vy}};
    }
    const ax = (ux, uy) => -kpm * Math.hypot(ux, uy) * ux;
    const ay = (ux, uy) => -g - kpm * Math.hypot(ux, uy) * uy;
    let step = 0, land = null;
    while (t < tMax) {
        const k1x = vx, k1y = vy, k1u = ax(vx, vy), k1v = ay(vx, vy);
        const u2 = vx + h / 2 * k1u, v2 = vy + h / 2 * k1v;
        const k2u = ax(u2, v2), k2v = ay(u2, v2);
        const u3 = vx + h / 2 * k2u, v3 = vy + h / 2 * k2v;
        const k3u = ax(u3, v3), k3v = ay(u3, v3);
        const u4 = vx + h * k3u, v4 = vy + h * k3v;
        const k4u = ax(u4, v4), k4v = ay(u4, v4);
        const nx = x + h / 6 * (k1x + 2 * u2 + 2 * u3 + u4);
        const ny = y + h / 6 * (k1y + 2 * v2 + 2 * v3 + v4);
        const nvx = vx + h / 6 * (k1u + 2 * k2u + 2 * k3u + k4u);
        const nvy = vy + h / 6 * (k1v + 2 * k2v + 2 * k3v + k4v);
        if (ny <= 0) {
            const f = y / (y - ny);
            land = {t: t + f * h, x: x + f * (nx - x), y: 0, vx: vx + f * (nvx - vx), vy: vy + f * (nvy - vy)};
            break;
        }
        if (vy > 0 && nvy <= 0) {
            const f = vy / (vy - nvy);
            apex = {t: t + f * h, x: x + f * (nx - x), y: y + f * (ny - y)};
        }
        x = nx; y = ny; vx = nvx; vy = nvy; t += h; step++;
        if (step % every === 0) push(t, x, y, vx, vy);
    }
    if (!land) land = {t, x, y, vx, vy};
    push(land.t, land.x, 0, land.vx, land.vy);
    if (apex.y < h0) apex = {t: 0, x: 0, y: h0};
    return {samples: buf, n, T: land.t, R: land.x, H: Math.max(h0, apex.y), apex, land};
}

/** t anındakı vəziyyət (nümunələr arasında xətti interpolyasiya). */
export function stateAt(sim, t, out = {}) {
    const s = sim.samples, n = sim.n;
    if (t <= 0) { out.t = 0; out.x = s[1]; out.y = s[2]; out.vx = s[3]; out.vy = s[4]; return out; }
    const tLast = s[5 * (n - 1)];
    if (t >= tLast) { const i = 5 * (n - 1); out.t = s[i]; out.x = s[i + 1]; out.y = s[i + 2]; out.vx = s[i + 3]; out.vy = s[i + 4]; return out; }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[5 * mid] <= t) lo = mid; else hi = mid; }
    const a = 5 * lo, b = 5 * hi, f = (t - s[a]) / Math.max(1e-9, s[b] - s[a]);
    out.t = t;
    out.x = s[a + 1] + (s[b + 1] - s[a + 1]) * f;
    out.y = s[a + 2] + (s[b + 2] - s[a + 2]) * f;
    out.vx = s[a + 3] + (s[b + 3] - s[a + 3]) * f;
    out.vy = s[a + 4] + (s[b + 4] - s[a + 4]) * f;
    return out;
}

/** İz üçün seyrəldilmiş [t,x,y] massivi (≤ max nöqtə). */
export function decimate(sim, max = 420) {
    const n = sim.n, stride = Math.max(1, Math.ceil(n / max)), out = [];
    for (let i = 0; i < n; i += stride) out.push(sim.samples[5 * i], sim.samples[5 * i + 1], sim.samples[5 * i + 2]);
    const l = 5 * (n - 1);
    if ((n - 1) % stride !== 0) out.push(sim.samples[l], sim.samples[l + 1], sim.samples[l + 2]);
    return out;
}

/** Seyrəldilmiş izdə t anına uyğun nöqtə. */
export function trailAt(pts, t) {
    const m = pts.length / 3;
    if (m === 0) return {x: 0, y: 0};
    if (t <= pts[0]) return {x: pts[1], y: pts[2]};
    for (let i = 1; i < m; i++) {
        if (pts[3 * i] >= t) {
            const a = 3 * (i - 1), b = 3 * i, f = (t - pts[a]) / Math.max(1e-9, pts[b] - pts[a]);
            return {x: pts[a + 1] + (pts[b + 1] - pts[a + 1]) * f, y: pts[a + 2] + (pts[b + 2] - pts[a + 2]) * f};
        }
    }
    return {x: pts[3 * m - 2], y: pts[3 * m - 1]};
}

/** Zaman nişanları arasındakı addım: ≤ 24 nişan. */
export function markerStep(T) {
    for (const s of [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10]) if (T / s <= 24) return s;
    return 20;
}

/** Ox bölgüsü üçün «gözəl» addım (1-2-5 sırası). */
export function niceStep(span, maxTicks = 10) {
    const raw = span / maxTicks, p = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const k of [1, 2, 5, 10]) if (k * p >= raw) return k * p;
    return 10 * p;
}

const VIEWS = [8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000];
/** Görünən sahənin eni (m): bütün bucaqlar üçün havasız uçuş, hədəf və uçan cisimlər sığmalıdır. */
export function fitView(v0, h0, g, extraX = 0, extraY = 0) {
    const needW = Math.max(maxRangeNoDrag(v0, h0, g) * 1.06, extraX * 1.08 + 2, 6);
    const needH = Math.max(h0 + v0 * v0 / (2 * g), extraY, h0 + 2, 3) * 1.04;
    const want = Math.max(needW, needH * AVAIL_W / AVAIL_H);
    return VIEWS.find(v => v >= want) || VIEWS.at(-1);
}
