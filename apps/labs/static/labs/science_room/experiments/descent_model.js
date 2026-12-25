// Qradiyent enişi — saf model: itki səthləri (funksiya, analitik qradiyent, minimum), dörd
// optimallaşdırıcı və xətti reqressiya. Təsadüfilik yalnız ötürülən rng ilə gəlir.
//   GD:       w ← w − η·∇f
//   Momentum: v ← β·v − η·∇f,  w ← w + v
//   Adam:     m, s hərəkətli ortalar (β₁ = 0,9; β₂ = 0,999), w ← w − η·m̂/(√ŝ + 10⁻⁸)
//   SGD:      GD, lakin qradiyent küylüdür (səthdə Qauss küyü σ, reqressiyada bir təsadüfi nöqtə)

export const TOL = 1e-3;              // f − f* bundan kiçikdirsə, minimuma çatılıb
export const FLAT = 1e-3;             // |∇f| bundan kiçikdirsə, səth düzdür
export const LIMIT = 500;             // bir buraxılışda ən çox addım
export const OPTS = ["gd", "mom", "adam", "sgd"];

const quad = (a, b) => ({f: (x, y) => 0.5 * (a * x * x + b * y * y), g: (x, y) => [a * x, b * y], min: [0, 0], L: Math.max(a, b), mu: Math.min(a, b)});
const D2 = [-2, 2, -2, 2];
export const SURF = {
    bowl: {...quad(2.5, 2.5), dom: D2, start: [-1.5, 1.2], p: 1},
    valley: {...quad(0.4, 8), dom: D2, start: [-1.7, 0.9], p: 1},
    wells: {f: (x, y) => 1.2 * (x * x - 1) ** 2 + 0.35 * x + 1.2 * y * y, g: (x, y) => [4.8 * x * (x * x - 1) + 0.35, 2.4 * y], dom: [-1.8, 1.8, -1.8, 1.8], start: [1.55, 0.7], p: 0.8, min: [-1.0349, 0], local: [0.9615, 0]},
    saddle: {f: (x, y) => 0.8 * x * x - 0.9 * y * y + 0.45 * y ** 4, g: (x, y) => [1.6 * x, -1.8 * y + 1.8 * y ** 3], dom: [-1.6, 1.6, -1.6, 1.6], start: [1.3, 0], p: 1, min: [0, 1], min2: [0, -1]},
    rosen: {f: (x, y) => (1 - x) ** 2 + 10 * (y - x * x) ** 2, g: (x, y) => [-2 * (1 - x) - 40 * x * (y - x * x), 20 * (y - x * x)], dom: [-2, 2, -1, 3], start: [-1.3, 0.6], p: 0.32, min: [1, 1]},
};
for (const s of Object.values(SURF)) {                                  // minimumu Nyutonla dəqiqləşdiririk
    for (const k of ["min", "local"]) if (s[k]) for (let i = 0; i < 30; i++) {
        const [x, y] = s[k], [a, b] = s.g(x, y), e = 1e-5, [a1, b1] = s.g(x + e, y), [a2, b2] = s.g(x, y + e);
        const h11 = (a1 - a) / e, h12 = (a2 - a) / e, h21 = (b1 - b) / e, h22 = (b2 - b) / e, d = h11 * h22 - h12 * h21;
        s[k] = [x - (h22 * a - h12 * b) / d, y - (h11 * b - h21 * a) / d];
    }
    s.f0 = s.f(...s.min);
}

export function mulberry(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const gauss = rng => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

/** Yeni qaçışçı. p: {opt, lr, beta, sigma}; fn: səth və ya reqressiya. */
export function runner(fn, start, p) {
    return {p: {...p}, x: start[0], y: start[1], vx: 0, vy: 0, sx: 0, sy: 0, n: 0, f: fn.f(...start) - fn.f0, path: [[start[0], start[1]]], loss: [fn.f(...start) - fn.f0], state: "run", start: [start[0], start[1]]};
}
export function slope(fn, r) { const [a, b] = fn.g(r.x, r.y); return Math.hypot(a, b); }

/** Bir addım. state: run → ok (minimum) | flat (dayandı, amma ən dərin yer deyil) | off (uçdu) | limit. */
export function step(fn, r, rng) {
    if (r.state !== "run") return r;
    const {opt, lr, beta = 0.9, sigma = 0} = r.p;
    let [gx, gy] = opt === "sgd" && fn.sample ? fn.sample(r.x, r.y, rng) : fn.g(r.x, r.y);
    if (opt === "sgd" && !fn.sample) { gx += sigma * gauss(rng); gy += sigma * gauss(rng); }
    r.n++;
    if (opt === "mom") { r.vx = beta * r.vx - lr * gx; r.vy = beta * r.vy - lr * gy; r.x += r.vx; r.y += r.vy; }
    else if (opt === "adam") {
        const b1 = 0.9, b2 = 0.999, c1 = 1 - b1 ** r.n, c2 = 1 - b2 ** r.n;
        r.vx = b1 * r.vx + (1 - b1) * gx; r.vy = b1 * r.vy + (1 - b1) * gy; r.sx = b2 * r.sx + (1 - b2) * gx * gx; r.sy = b2 * r.sy + (1 - b2) * gy * gy;
        r.x -= (lr * (r.vx / c1)) / (Math.sqrt(r.sx / c2) + 1e-8); r.y -= (lr * (r.vy / c1)) / (Math.sqrt(r.sy / c2) + 1e-8);
    } else { r.x -= lr * gx; r.y -= lr * gy; }
    r.f = fn.f(r.x, r.y) - fn.f0; r.path.push([r.x, r.y]); r.loss.push(r.f);
    const [x0, x1, y0, y1] = fn.dom, mx = (x1 - x0) * 0.25, my = (y1 - y0) * 0.25;
    if (!Number.isFinite(r.f) || r.x < x0 - mx || r.x > x1 + mx || r.y < y0 - my || r.y > y1 + my) r.state = "off";
    else if (fn.hit ? fn.hit(r.x, r.y) : r.f < TOL) r.state = "ok";
    else if (opt !== "sgd" && slope(fn, r) < FLAT && (opt === "gd" || Math.hypot(r.vx, r.vy) < FLAT)) r.state = "flat";
    else if (r.n >= LIMIT) r.state = "limit";
    return r;
}
export function run(fn, start, p, rng) { const r = runner(fn, start, p); while (r.state === "run") step(fn, r, rng); return r; }
/** Kritik addım: kvadratik səthdə η < 2/L olanda yığılır. */
export const critical = fn => (fn.L ? 2 / fn.L : null);
/** Yarışın qalibi: ən az addımla çatan; heç kim çatmasa, ən aşağıda qalan. */
export function winner(rs) { const ok = rs.filter(r => r.state === "ok"); return ok.length ? ok.reduce((a, b) => (b.n < a.n ? b : a)) : rs.filter(r => r.state !== "off").reduce((a, b) => (!a || b.f < a.f ? b : a), null); }

// ── xətti reqressiya: y ≈ k·x + b, itki MSE ────────────────────────────
export function fit(pts) {
    const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
    const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0), sxy = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0);
    if (n < 2 || sxx < 1e-6) return null;
    return {k: sxy / sxx, b: my - (sxy / sxx) * mx};
}
export const near = (v, t) => Math.abs(v - t) <= Math.max(0.01 * Math.abs(t), 0.01);
export function regression(pts) {
    const s = fit(pts); if (!s) return null;
    const n = pts.length, X2 = pts.reduce((a, p) => a + p[0] * p[0], 0) / n, X = pts.reduce((a, p) => a + p[0], 0) / n;
    const f = (k, b) => pts.reduce((a, p) => a + (k * p[0] + b - p[1]) ** 2, 0) / n;
    const g = (k, b) => { let u = 0, v = 0; for (const p of pts) { const e = k * p[0] + b - p[1]; u += e * p[0]; v += e; } return [(2 * u) / n, (2 * v) / n]; };
    const tr = 2 * (X2 + 1), det = 4 * (X2 - X * X), root = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    return {
        f, g, f0: f(s.k, s.b), min: [s.k, s.b], L: tr / 2 + root, mu: tr / 2 - root, dom: [-3, 3, -4, 9], p: 0.3,
        sample: (k, b, rng) => { const p = pts[Math.floor(rng() * n)], e = k * p[0] + b - p[1]; return [2 * e * p[0], 2 * e]; },
        hit: (k, b) => near(k, s.k) && near(b, s.b),
    };
}
