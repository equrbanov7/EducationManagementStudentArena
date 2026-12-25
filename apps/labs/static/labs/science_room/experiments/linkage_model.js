// Dördbəndli mexanizm: təmiz model (DOM yoxdur). Uzunluqlar mm, bucaqlar radian (daxildə), y yuxarı müsbətdir.
// O2 = (0,0) — dirsəyin dayağı, O4 = (d, 0) — ləngərin dayağı; A dirsəyin ucu, B şatunla ləngərin oynağı,
// P — şatun üstündəki nöqtə: A-dan AB boyunca u, ona perpendikulyar v.
export const TAU = Math.PI * 2, DEG = 180 / Math.PI;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);

/** Vəziyyət (dairələrin kəsişməsi). side = ±1: yığılma variantı. Qurulmursa null. */
export function pose(m, th, side = m.side ?? 1) {
    const A = {x: m.a * Math.cos(th), y: m.a * Math.sin(th)}, dx = m.d - A.x, dy = -A.y, s = Math.hypot(dx, dy);
    if (s > m.b + m.c + 1e-9 || s < Math.abs(m.b - m.c) - 1e-9 || s < 1e-9) return null;
    const k = (m.b * m.b - m.c * m.c + s * s) / (2 * s), h = Math.sqrt(Math.max(0, m.b * m.b - k * k)), ex = dx / s, ey = dy / s;
    const B = {x: A.x + ex * k - side * ey * h, y: A.y + ey * k + side * ex * h}, ux = (B.x - A.x) / m.b, uy = (B.y - A.y) / m.b;
    return {A, B, P: {x: A.x + ux * m.u - uy * m.v, y: A.y + uy * m.u + ux * m.v}, mu: Math.acos(clamp((m.b * m.b + m.c * m.c - s * s) / (2 * m.b * m.c), -1, 1)), rock: Math.atan2(B.y, B.x - m.d)};
}
/** Dirsək tam dövr edə bilirmi? */
export const canTurn = m => m.a + m.d <= m.b + m.c + 1e-9 && Math.abs(m.d - m.a) >= Math.abs(m.b - m.c) - 1e-9;
/** Qrashof şərti və mexanizmin növü. */
export function classify(m) {
    const all = [m.a, m.b, m.c, m.d].sort((x, y) => x - y), gap = all[1] + all[2] - all[0] - all[3], s = all[0];
    if (gap < -1e-9) return {grashof: false, gap, kind: "triple"}; if (Math.abs(gap) <= 1e-9) return {grashof: true, gap: 0, kind: "change"};
    return {grashof: true, gap, kind: m.d === s ? "drag" : m.a === s ? "crank" : m.c === s ? "rockercrank" : "rocker"};
}
export const KIND = {triple: "Üçləngərli (Qrashof deyil)", change: "Sərhəd halı", drag: "İkidirsəkli", crank: "Dirsək-ləngər", rockercrank: "Ləngər-dirsək", rocker: "İkiləngərli"};

/** Ötürmə bucağının iti qiyməti (0…90°): 90° ən yaxşıdır. */
export const sharp = mu => (mu > Math.PI / 2 ? Math.PI - mu : mu) * DEG;
/** Tam dövrün xülasəsi: P-nin yolu, μmin, ləngərin yellənməsi, geri qayıtma əmsalı. */
export function cycle(m, n = 720) {
    if (!canTurn(m)) return null; const pts = []; let mu = 90, pr = null, acc = 0, lo = 0, hi = 0;
    for (let i = 0; i < n; i++) { const p = pose(m, i / n * TAU); if (!p) return null; pts.push(p.P); mu = Math.min(mu, sharp(p.mu)); if (pr != null) { let d = p.rock - pr; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; acc += d; lo = Math.min(lo, acc); hi = Math.max(hi, acc); } pr = p.rock; }
    return {pts, mu, swing: Math.min(360, (hi - lo) * DEG)};
}

/** Dirsək-sürgü: a dirsək, b şatun, e yerdəyişmə (sürgü oxu y = e). */
export function slider(m, th) { const A = {x: m.a * Math.cos(th), y: m.a * Math.sin(th)}, h = m.e - A.y; if (Math.abs(h) > m.b) return null; return {A, B: {x: A.x + Math.sqrt(m.b * m.b - h * h), y: m.e}, mu: Math.acos(clamp(Math.abs(h) / m.b, 0, 1))}; }
export const sliderTurns = m => m.b >= m.a + Math.abs(m.e) + 1e-9;
/** Gediş uzunluğu və sürətli qayıtma əmsalı K = (180° + α)/(180° − α). */
export function sliderInfo(m) {
    if (!sliderTurns(m)) return null; const e = Math.abs(m.e), t1 = Math.asin(e / (m.b + m.a)), t2 = Math.asin(e / (m.b - m.a)), al = t2 - t1;
    return {stroke: Math.sqrt((m.b + m.a) ** 2 - e * e) - Math.sqrt((m.b - m.a) ** 2 - e * e), alpha: al * DEG, K: (Math.PI + al) / (Math.PI - al), mu: Math.acos((m.a + e) / m.b) * DEG};
}

/** Əyrinin ən uzun düz hissəsi: dirsəyin ən azı minDeg dönməsi, kənarlaşma ≤ tol·uzunluq. */
export function straight(pts, minDeg = 150, tol = 0.01) {
    const n = pts.length, w = Math.round(n * minDeg / 360), st = Math.max(1, Math.floor(n / 180)); let best = null;
    for (let i = 0; i < n; i += st) {
        const A = pts[i], B = pts[(i + w) % n], L = Math.hypot(B.x - A.x, B.y - A.y); if (L < 1) continue; const ux = (B.x - A.x) / L, uy = (B.y - A.y) / L; let lo = 0, hi = 0, along = 0, back = false;
        for (let k = 0; k <= w; k += st) { const p = pts[(i + k) % n], q = -(p.x - A.x) * uy + (p.y - A.y) * ux, t = (p.x - A.x) * ux + (p.y - A.y) * uy; if (t < along - L * 0.02) { back = true; break; } along = Math.max(along, t); lo = Math.min(lo, q); hi = Math.max(hi, q); }
        if (back) continue; const dev = (hi - lo) / L; if (!best || dev < best.dev) best = {i, w, L, dev};
    }
    return best && {...best, ok: best.dev <= tol};
}

/** Yeriyən maşın: iki ayaq yarım dövr fərqlə; yerdə ən aşağıdakı ayaq durur. tilt — mexanizmin çevrilməsi. */
export function walk(pts, tilt = 0, legs = 2) {
    const n = pts.length, c = Math.cos(tilt), s = Math.sin(tilt), Q = pts.map(p => ({x: p.x * c - p.y * s, y: p.x * s + p.y * c})), off = Array.from({length: legs}, (_, k) => Math.round(n * k / legs));
    const low = i => { let b = 0; for (let k = 1; k < legs; k++) if (Q[(i + off[k]) % n].y < Q[(i + off[b]) % n].y) b = k; return b; };
    let x = 0, hmin = Infinity, hmax = -Infinity, slip = 0; const body = [];
    for (let i = 0; i < n; i++) { const k = low(i), p = Q[(i + off[k]) % n], q = Q[(i + 1 + off[k]) % n], dx = p.x - q.x; body.push({x, h: -p.y, k}); hmin = Math.min(hmin, -p.y); hmax = Math.max(hmax, -p.y); x += dx; slip += Math.abs(dx); }
    const step = Math.abs(x) / legs; return {Q, body, step, dir: Math.sign(x), bob: step > 1 ? (hmax - hmin) / step : 9, smooth: slip > 0 ? Math.abs(x) / slip : 0, off};
}
