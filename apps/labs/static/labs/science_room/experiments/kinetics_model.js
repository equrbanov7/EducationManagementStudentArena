// Reaksiya sürətinin saf modeli. Sabitlər: NASA/JPL atmosfer kinetikası cədvəlinin yuvarlaq qiymətləri
// k = A·exp(−(E/R)/T), sm³/(molekul·s). Zərrəciklər — elastik disklər; mərkəzlər xətti üzrə enerji Ea-dan böyükdürsə, reaksiya gedir.
export const R = 8.314;
export const TLIM = [200, 450], CLIM = [1, 10];
export const REACTIONS = {
    no: {id: "no", a: "NO", b: "O₃", eq: "NO + O₃ → NO₂ + O₂", A: 3.0e-12, ER: 1500, m: 1, n: 1},
    o: {id: "o", a: "O", b: "O₃", eq: "O + O₃ → 2O₂", A: 8.0e-12, ER: 2060, m: 1, n: 1, cat: {name: "Cl", A: 2.3e-11, ER: 200, c: 2e11}},
};
/** Naməlum reaksiyalar: tərtiblər və Ea gizlidir. k birinci iki tərtib üçün elə miqyaslanıb ki, müddət saniyələrdə olsun. */
export const UNKNOWN = [[2, 1, 1100], [1, 2, 1650], [2, 0, 1350], [1, 0, 1800], [0, 2, 1200]];
export function unknown(i) {
    const [m, n, ER] = UNKNOWN[((i % UNKNOWN.length) + UNKNOWN.length) % UNKNOWN.length];
    return {id: "x", a: "X", b: "Y", eq: "X + Y → məhsul", m, n, ER, A: 0.55 * Math.exp(ER / 300) / Math.pow(4e13, m + n - 1), hidden: true};
}
export const kOf = (r, T) => r.A * Math.exp(-r.ER / T);
export const eaOf = r => r.ER * R / 1000;                       // kJ/mol
export const boltz = (r, T) => Math.exp(-r.ER / T);
/** Sürət, molekul/(sm³·s). a, b — 10¹³ molekul/sm³ vahidində. */
export function rate(r, T, a, b, cat = false) {
    const ca = a * 1e13, cb = b * 1e13; let v = kOf(r, T) * Math.pow(ca, r.m) * Math.pow(cb, r.n);
    if (cat && r.cat) v += r.cat.A * Math.exp(-r.cat.ER / T) * r.cat.c * cb; return v;
}
/** [B] (və [A]) zamanla: sürət qanununun RK4 həlli; 240 nöqtə. Qaytarır {t:[], a:[], b:[], v0, tmax}. */
export function run(r, T, a0, b0, cat = false) {
    const v0 = rate(r, T, a0, b0, cat) / 1e13, lim = Math.min(a0, b0), want = 3.2 * lim / v0, tmax = nice(want), N = 240, sub = 6, h = tmax / N / sub, t = [0], A = [a0], B = [b0];
    let a = a0, b = b0; const f = (x, y) => (x <= 0 || y <= 0 ? 0 : rate(r, T, Math.max(0, x), Math.max(0, y), cat) / 1e13);
    for (let i = 1; i <= N; i++) {
        for (let j = 0; j < sub; j++) { const k1 = f(a, b), k2 = f(a - h / 2 * k1, b - h / 2 * k1), k3 = f(a - h / 2 * k2, b - h / 2 * k2), k4 = f(a - h * k3, b - h * k3), d = h / 6 * (k1 + 2 * k2 + 2 * k3 + k4); a = Math.max(0, a - d); b = Math.max(0, b - d); }
        t.push(i * tmax / N); A.push(a); B.push(b);
    }
    return {t, a: A, b: B, v0, tmax, c0: b0};
}
export function nice(v) { const e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 3 ? 3 : m <= 5 ? 5 : 10) * e; }
export function atTime(q, t) { const x = Math.max(0, Math.min(1, t / q.tmax)) * 240, i = Math.min(239, Math.floor(x)); return q.b[i] + (q.b[i + 1] - q.b[i]) * (x - i); }
export function timeAt(q, c) { for (let i = 1; i < q.b.length; i++) if (q.b[i] <= c) return q.t[i - 1] + (q.b[i - 1] - c) / (q.b[i - 1] - q.b[i]) * (q.t[i] - q.t[i - 1]); return null; }
export function fit(pts) { const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n; let a = 0, b = 0; for (const [x, y] of pts) { a += (x - mx) * (y - my); b += (x - mx) ** 2; } const m = b ? a / b : 0; return {m, b: my - m * mx}; }
/** Arrenius: ln k – 1/T meylindən Ea (kJ/mol). pts: [{T, k}] */
export const eaFrom = pts => -fit(pts.map(p => [1 / p.T, Math.log(p.k)])).m * R / 1000;
/** Tərtib: iki təcrübədə yalnız bir qatılıq dəyişib. rows: {rid, T, a, b, v, cat} */
export function orders(rows) {
    const out = {a: null, b: null};
    for (const p of rows) for (const q of rows) {
        if (p.T !== q.T || !!p.cat !== !!q.cat) continue;
        if (p.b === q.b && q.a / p.a >= 1.9) out.a = Math.log(q.v / p.v) / Math.log(q.a / p.a);
        if (p.a === q.a && q.b / p.b >= 1.9) out.b = Math.log(q.v / p.v) / Math.log(q.b / p.b);
    }
    return out;
}

export function makeRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const RAD = 8, V0 = 260;                                 // piksel; 300 K-də bir oxda orta kvadratik sürət V0
/** Kamera: w×h qutuda na + nb disk (və nc katalizator). Kütlələr eynidir; enerji vahidi kT ilə ölçülür. */
export function makeGas(w, h, na, nb, nc, T, rng) {
    const g = {w, h, T, list: [], hits: 0, good: 0, tries: 0}, s = V0 * Math.sqrt(T / 300);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(6.283185 * rng());
    const kinds = [...Array(na).fill("a"), ...Array(nb).fill("b"), ...Array(nc).fill("c")];
    for (const k of kinds) { let x, y, i = 0; do { x = RAD + rng() * (w - 2 * RAD); y = RAD + rng() * (h - 2 * RAD); } while (++i < 60 && g.list.some(o => (o.x - x) ** 2 + (o.y - y) ** 2 < 4 * RAD * RAD)); g.list.push({id: g.list.length, k, x, y, vx: gauss() * s, vy: gauss() * s, hot: 0}); }
    return g;
}
/** Bir addım. Hər a–b toqquşmasında (katalizatorla həm də c–b) enerji yoxlanır; onHit(x, y, ε, effektiv). ε = E/kT. */
export function stepGas(g, r, dt, rng, cat, onHit) {
    const L = g.list, D = 2 * RAD, s2 = V0 * V0 * g.T / 300, cols = Math.max(1, Math.floor(g.w / 32)), rows = Math.max(1, Math.floor(g.h / 32)), cells = (g.cells ??= []);
    for (let i = 0; i < cols * rows; i++) (cells[i] ??= []).length = 0;
    const wall = Math.sqrt(s2);
    for (const p of L) {
        p.x += p.vx * dt; p.y += p.vy * dt; p.hot = Math.max(0, p.hot - dt * 1.6); p.cool = Math.max(0, (p.cool || 0) - dt);
        // istilik divarı: qazın temperaturu saxlanır (normal komponent Reley, toxunan — Qauss)
        const n = () => wall * Math.sqrt(-2 * Math.log(1 - rng())), q = () => wall * Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(6.283185 * rng());
        if (p.x < RAD) { p.x = RAD; p.vx = n(); p.vy = q(); } else if (p.x > g.w - RAD) { p.x = g.w - RAD; p.vx = -n(); p.vy = q(); }
        if (p.y < RAD) { p.y = RAD; p.vy = n(); p.vx = q(); } else if (p.y > g.h - RAD) { p.y = g.h - RAD; p.vy = -n(); p.vx = q(); }
        p.cx = Math.min(cols - 1, Math.floor(p.x / g.w * cols)); p.cy = Math.min(rows - 1, Math.floor(p.y / g.h * rows)); cells[p.cy * cols + p.cx].push(p);
    }
    for (const p of L) for (let j = Math.max(0, p.cy - 1); j <= Math.min(rows - 1, p.cy + 1); j++) for (let i = Math.max(0, p.cx - 1); i <= Math.min(cols - 1, p.cx + 1); i++) for (const q of cells[j * cols + i]) {
        if (q === p || q.id < p.id) continue; const dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy; if (d2 >= D * D || d2 < 1e-6) continue;
        // toxunma anına qayıt: normal istiqamət və enerji dəqiq olsun
        const wx = q.vx - p.vx, wy = q.vy - p.vy, w2 = wx * wx + wy * wy, rw = dx * wx + dy * wy; if (rw >= 0) { const d = Math.sqrt(d2), s = (D - d) / 2 / d; p.x -= dx * s; p.y -= dy * s; q.x += dx * s; q.y += dy * s; continue; }
        const back = Math.min(dt, (rw + Math.sqrt(Math.max(0, rw * rw - w2 * (d2 - D * D)))) / w2), ex = dx - wx * back, ey = dy - wy * back, d = Math.hypot(ex, ey) || 1, nx = ex / d, ny = ey / d, u = -(wx * nx + wy * ny);
        p.x -= p.vx * back; p.y -= p.vy * back; q.x -= q.vx * back; q.y -= q.vy * back;
        if (u <= 0) continue; p.vx -= u * nx; p.vy -= u * ny; q.vx += u * nx; q.vy += u * ny;
        p.x += p.vx * back; p.y += p.vy * back; q.x += q.vx * back; q.y += q.vy * back;
        const eps = u * u / (4 * s2), pair = p.k + q.k;           // μu²/2kT, μ = m/2, kT/m = s2
        if (pair === "ab" || pair === "ba") { const ok = eps > r.ER / g.T; g.hits++; if (ok) { g.good++; p.hot = q.hot = 1; } onHit?.((p.x + q.x) / 2, (p.y + q.y) / 2, eps, ok, false); }
        else if (cat && r.cat && (pair === "cb" || pair === "bc")) { const ok = eps > r.cat.ER / g.T; g.tries++; const b = p.k === "b" ? p : q; if (ok && !b.cool) { b.hot = 1; b.cool = 1; onHit?.((p.x + q.x) / 2, (p.y + q.y) / 2, eps, true, true); } }
    }
}
