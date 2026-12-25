// Faza portretinin saf modeli: üç sistem, RK4 addımı, Yakobi matrisinin məxsusi ədədləri, tarazlığın növü,
// trayektoriyanın dövrünün və amplitudunun ölçülməsi. DOM və təsadüf yoxdur.
export const GRAV = 9.81;
const PI = Math.PI;

export const SYSTEMS = {
    lv: {
        id: "lv", x: [0, 12], y: [0, 7], beta: 0.5, delta: 0.2,
        f: (x, y, p) => [x * (p.alpha - 0.5 * y), y * (0.2 * x - p.gamma)],
        J: (x, y, p) => [p.alpha - 0.5 * y, -0.5 * x, 0.2 * y, 0.2 * x - p.gamma],
        eq: p => [[0, 0], [p.gamma / 0.2, p.alpha / 0.5]],
    },
    pend: {
        id: "pend", x: [-2 * PI, 2 * PI], y: [-9, 9],
        f: (x, y, p) => [y, -(GRAV / p.L) * Math.sin(x) - p.c * y],
        J: (x, y, p) => [0, 1, -(GRAV / p.L) * Math.cos(x), -p.c],
        eq: () => [[0, 0], [PI, 0], [-PI, 0], [2 * PI, 0], [-2 * PI, 0]],
    },
    vdp: {
        id: "vdp", x: [-4.5, 4.5], y: [-7, 7],
        f: (x, y, p) => [y, p.mu * (1 - x * x) * y - x],
        J: (x, y, p) => [0, 1, -2 * p.mu * x * y - 1, p.mu * (1 - x * x)],
        eq: () => [[0, 0]],
    },
};
export const LIMITS = {alpha: [0.4, 2], gamma: [0.4, 1.6], L: [1, 4], c: [0, 8], mu: [0, 3]};
export const clampTo = (v, [a, b], d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

export function rk4(f, x, y, p, h) {
    const a = f(x, y, p), b = f(x + h / 2 * a[0], y + h / 2 * a[1], p), c = f(x + h / 2 * b[0], y + h / 2 * b[1], p), d = f(x + h * c[0], y + h * c[1], p);
    return [x + h / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]), y + h / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1])];
}

/** Yakobi matrisindən məxsusi ədədlər və tarazlığın növü. */
export function classify([a, b, c, d]) {
    const tr = a + d, det = a * d - b * c, disc = tr * tr / 4 - det, eps = 1e-9;
    const re = tr / 2, im = disc < 0 ? Math.sqrt(-disc) : 0, s = disc > 0 ? Math.sqrt(disc) : 0;
    const type = det < -eps ? "saddle" : Math.abs(tr) < eps && disc < 0 ? "center" : disc < -eps ? (tr < 0 ? "focus-in" : "focus-out") : tr < 0 ? "node-in" : "node-out";
    return {type, tr, det, l1: re + s, l2: re - s, re, im};
}
export const criticalC = L => 2 * Math.sqrt(GRAV / L);
export const separatrixW = L => 2 * Math.sqrt(GRAV / L);
/** Lotka–Volterra: trayektoriya boyu saxlanan kəmiyyət. */
export const lvInvariant = (x, y, p) => 0.2 * x - p.gamma * Math.log(x) + 0.5 * y - p.alpha * Math.log(y);

/** Zonda ən yaxın tarazlıq (ekran nisbətində), yoxdursa null. */
export function nearEq(sys, p, x, y, tol = 0.025) {
    const w = sys.x[1] - sys.x[0], h = sys.y[1] - sys.y[0]; let best = null;
    sys.eq(p).forEach(([ex, ey], i) => { const d = Math.hypot((x - ex) / w, (y - ey) / h); if (d < tol && (!best || d < best.d)) best = {i, x: ex, y: ey, d}; });
    return best && {...best, ...classify(sys.J(best.x, best.y, p))};
}

export function makeTraj(sys, p, x, y) {
    return {sys: sys.id, x0: x, y0: y, x, y, t: 0, pts: [[x, y]], loops: [], cross: null, sx: 0, sy: 0, rotates: false, out: false, turned: 0, max: 0};
}
const H = 0.005;
/** Trayektoriyanı dt qədər irəli aparır; hər tam dövrün müddətini, ən böyük x-i və orta qiymətləri yazır. */
export function advance(tr, p, dt) {
    const sys = SYSTEMS[tr.sys]; let left = dt;
    while (left > 1e-9 && !tr.out) {
        const h = Math.min(H, left); left -= h;
        const [x, y] = rk4(sys.f, tr.x, tr.y, p, h), px = tr.x, py = tr.y;
        tr.sx += (x + px) / 2 * h; tr.sy += (y + py) / 2 * h;
        let k = null;
        if (tr.sys === "lv") { const [ex, ey] = sys.eq(p)[1]; if (px < ex && x >= ex && y < ey) k = (ex - px) / (x - px); }
        else if (py > 0 && y <= 0) k = py / (py - y);
        if (k != null) {
            const tc = tr.t + k * h, amp = tr.sys === "lv" ? tr.max : px + k * (x - px), rest = (1 - k) * h;
            if (tr.cross != null) { const T = tc - tr.cross; tr.loops.push({T, amp, mx: (tr.sx - x * rest) / T, my: (tr.sy - y * rest) / T}); }
            tr.cross = tc; tr.sx = x * rest; tr.sy = y * rest; tr.max = x;
        }
        tr.max = Math.max(tr.max, x); tr.x = x; tr.y = y; tr.t += h;
        if (tr.sys === "pend") {
            if (Math.abs(x - tr.x0) > 2 * PI) tr.rotates = true;
            if (Math.abs(tr.x) > 2 * PI) { const s = Math.sign(tr.x) * 4 * PI; tr.pts.push([tr.x, tr.y], null); tr.x -= s; tr.x0 -= s; tr.turned++; tr.pts.push([tr.x, tr.y]); }
        }
        if (!Number.isFinite(x + y) || Math.abs(x) > 60 || Math.abs(y) > 60) tr.out = true;
        const l = tr.pts.at(-1); if (!l || Math.abs(l[0] - tr.x) > 0.03 || Math.abs(l[1] - tr.y) > 0.03) tr.pts.push([tr.x, tr.y]);
    }
    if (tr.pts.length > 2600) tr.pts.splice(0, tr.pts.length - 2600);
    return tr;
}
/** Rəqsin fırlanmadan ayrılması üçün enerji: E = ω²/2 − (g/L)·cosθ; sərhəd g/L. */
export const pendEnergy = (x, y, L) => y * y / 2 - (GRAV / L) * Math.cos(x);
/** Limit dövrü: iki trayektoriya (içəridən və çöldən) eyni amplituda çatıb? */
export function sameCycle(a, b, tol = 0.02) {
    const inside = t => Math.hypot(t.x0, t.y0) < 1.5, outside = t => Math.hypot(t.x0, t.y0) > 3, A = a.loops.at(-1), B = b.loops.at(-1);
    return !!(A && B && a.loops.length > 1 && b.loops.length > 1 && (inside(a) && outside(b) || inside(b) && outside(a)) && Math.abs(A.amp - B.amp) < tol * A.amp && Math.abs(A.amp - a.loops.at(-2).amp) < tol * A.amp && Math.abs(B.amp - b.loops.at(-2).amp) < tol * B.amp);
}
/** Separatris qısqacı: θ = 0-dan atılan ən sürətli rəqs və ən yavaş fırlanma. */
export function bracket(shots) {
    const osc = shots.filter(s => !s.rot).map(s => s.w), rot = shots.filter(s => s.rot).map(s => s.w);
    return osc.length && rot.length ? {lo: Math.max(...osc), hi: Math.min(...rot), gap: Math.min(...rot) - Math.max(...osc)} : null;
}
