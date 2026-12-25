// Aerodinamik boru — saf model. Jukovski profili ətrafında potensial axın (Kutta şərti ilə), axının qopması
// (Kirxhof modeli: qopma nöqtəsi f), qopma izini yaradan mənbə (Parkinson–Yandali üsulu), Cl, Cd, qüvvələr.
// Axın hesabı ölçüsüzdür: uzunluq vahidi xorda, sürət vahidi borunun sürətidir. Bucaqlar dərəcə ilə.

export const RHO = 1.225, NU = 1.46e-5, G = 9.81;             // hava, 15 °C
export const SPAN = 0.5;                                      // borudakı qanadın eni, m
export const LIMITS = {t: [6, 20], f: [0, 6], v: [10, 70], c: [0.15, 0.4], a: [-8, 22], m: [500, 1200]};
export const PLANE = {S: 16, AR: 7.4};                        // kiçik təyyarə: qanad sahəsi m², uzanma
const D = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Profil həndəsəsi: t — qalınlıq (xordanın %-i), f — əyrilik (%). */
export function section(t, f) {
    const e = t / 100 / 1.18, h = 2 * f / 100;                  // çevrənin mərkəzi (−e, h), z = ζ + 1/ζ
    const R = Math.hypot(1 + e, h), beta = Math.asin(h / R), outline = [];
    let xmin = 0;
    for (let i = 0; i < 160; i++) {
        const th = -beta + i / 160 * 2 * Math.PI, x = -e + R * Math.cos(th), y = h + R * Math.sin(th), r = x * x + y * y;
        const p = [x + x / r, y - y / r]; outline.push(p); xmin = Math.min(xmin, p[0]);
    }
    const chord = 2 - xmin, xq = xmin + chord / 4;
    return {t, f, e, h, R, beta, chord, xq, outline: outline.map(([x, y]) => [(x - xq) / chord, y / chord])};   // mərkəz: xordanın dörddə biri
}

/** Kritik bucaq (Cl-in maksimumu yaxınlığı), dərəcə. */
export function stallAngle(t, f, re) {
    const T = t / 100, base = T < 0.13 ? 14.5 - 1100 * (0.13 - T) ** 2 : 14.5 + 10 * (T - 0.13);
    return base - 0.55 * f + 1.5 * Math.log10(clamp(re, 1e5, 3e6) / 1e6);
}
/** Qopma nöqtəsi: 1 — axın tam yapışıb, 0 — qabaq kənardan qopub. */
export function attached(alpha, t, f, re) {
    const a1 = alpha >= 0 ? stallAngle(t, f, re) : stallAngle(t, -f, re), a = Math.abs(alpha), s2 = 1.2 + 9 * (t / 100);
    return a <= a1 ? 1 - 0.3 * Math.exp((a - a1) / 2.6) : 0.04 + 0.66 * Math.exp((a1 - a) / s2);
}
/** Cl, Cd, qopma nöqtəsi. sec — section(), alpha °, re — Reynolds ədədi. */
export function coefficients(sec, alpha, re) {
    const pot = 8 * Math.PI * sec.R / sec.chord * Math.sin(alpha * D + sec.beta);
    const s = attached(alpha, sec.t, sec.f, re), deep = Math.max(0, Math.abs(alpha) - stallAngle(sec.t, alpha < 0 ? -sec.f : sec.f, re) - 4);
    const cl = 0.93 * pot * ((1 + Math.sqrt(s)) / 2) ** 2 / (1 + 0.025 * deep);
    const T = sec.t / 100, cf = 0.074 / re ** 0.2 - 1050 / re, form = 1 + 2 * T + 60 * T ** 4;
    const cd = 2 * cf * form + 0.0045 * (cl - 0.1 * sec.f) ** 2 + 2.2 * (1 - s) ** 1.5 * Math.sin(alpha * D) ** 2;
    return {cl, cd, s, pot, ratio: cl / cd, stalled: s < 0.68};
}
export const reynolds = (v, c) => v * c / NU;
export const pressure = v => RHO * v * v / 2;
/** Borudakı qanada düşən qüvvələr, N. */
export function forces(sec, {alpha, v, c}) {
    const k = coefficients(sec, alpha, reynolds(v, c)), q = pressure(v) * c * SPAN;
    return {...k, L: q * k.cl, D: q * k.cd, q: pressure(v), re: reynolds(v, c)};
}
export const zeroLift = sec => -sec.beta / D;
/** Təyyarə: sonlu qanadda Cl azalır (1 + 2/AR). Xorda ≈ 1,5 m. */
export function flight(sec, {alpha, v, m}) {
    const k = coefficients(sec, alpha, reynolds(Math.max(v, 1), 1.5)), cl = k.cl / (1 + 2 / PLANE.AR);
    const L = pressure(v) * PLANE.S * cl, W = m * G;
    return {...k, clw: cl, L, W, vTake: cl > 0 ? Math.sqrt(2 * W / (RHO * PLANE.S * cl)) : Infinity};
}
export function bestRatio(sec, re) {
    let best = {ratio: -1, alpha: 0};
    for (let a = -8; a <= 22; a += 0.1) { const k = coefficients(sec, a, re); if (k.ratio > best.ratio) best = {ratio: k.ratio, alpha: a}; }
    return best;
}

/** Axın sahəsi: {velocity(x, y) → [u, v], cp, lines, wake, surface}. Oxlar: külək +x, yuxarı +y, vahid — xorda. */
export function flow(sec, alpha, k) {
    const {R, e, h, beta, chord, xq} = sec, a = alpha * D, ca = Math.cos(a), sa = Math.sin(a);
    const kutta = 4 * Math.PI * R * Math.sin(a + beta), gam = k.cl * chord / 2, up = a + beta >= 0 ? 1 : -1;
    const ths = up * Math.acos(clamp(2 * k.s - 1, -0.96, 0.97)), del = Math.abs(ths + beta);
    const m = clamp(Math.abs(kutta - gam) * Math.tan(Math.min(del, 2.6) / 2), 0, 0.34 * chord * (1 - k.s) + 0.03 * chord);
    const sx = R * Math.cos(ths), sy = R * Math.sin(ths), g2 = gam / (2 * Math.PI), m2 = m / (2 * Math.PI);
    const out = [0, 0];
    /** (sx, sy) — çevrə mərkəzindən olan nöqtə; dW/dζ. */
    function dW(px, py) {
        const r2 = px * px + py * py, ix = px / r2, iy = -py / r2;                       // 1/s
        const jx = ix * ix - iy * iy, jy = 2 * ix * iy;                                 // 1/s²
        let wr = ca - R * R * (ca * jx - sa * jy), wi = -sa - R * R * (ca * jy + sa * jx);
        wr += -g2 * iy; wi += g2 * ix;                                                  // iΓ/2πs
        const qx = px - sx, qy = py - sy, q2 = Math.max(1e-4, qx * qx + qy * qy);
        wr += m2 * (2 * qx / q2 - ix); wi += m2 * (-2 * qy / q2 - iy);
        out[0] = wr; out[1] = wi; return out;
    }
    const res = {u: 0, v: 0, inside: false, px: 0, py: 0};
    function at(x, y) {
        const X = (x * ca - y * sa) * chord + xq, Y = (x * sa + y * ca) * chord;          // gövdənin oxlarına keçid
        // ζ = (z ± √(z² − 4)) / 2
        const re = X * X - Y * Y - 4, im = 2 * X * Y, mod = Math.hypot(re, im);
        let rx = Math.sqrt(Math.max(0, (mod + re) / 2)), ry = Math.sqrt(Math.max(0, (mod - re) / 2)); if (im < 0) ry = -ry;
        let zx = (X + rx) / 2, zy = (Y + ry) / 2; const qx = (X - rx) / 2, qy = (Y - ry) / 2;
        if ((zx + e) ** 2 + (zy - h) ** 2 < (qx + e) ** 2 + (qy - h) ** 2) { zx = qx; zy = qy; }
        let px = zx + e, py = zy - h; const r = Math.hypot(px, py);
        res.inside = r < R * 0.9995; res.px = px; res.py = py;
        if (r < R * 1.002) { const f = R * 1.002 / (r || 1); px *= f; py *= f; zx = px - e; zy = py + h; }
        const [wr, wi] = dW(px, py), d = zx * zx + zy * zy, ix = zx / d, iy = -zy / d;
        const dx = 1 - (ix * ix - iy * iy), dy = -2 * ix * iy, dd = Math.max(1e-3, dx * dx + dy * dy);
        const u = (wr * dx + wi * dy) / dd, v = -(wi * dx - wr * dy) / dd;                 // w = dW/dζ : dz/dζ, sürət = w*
        res.u = u * ca + v * sa; res.v = v * ca - u * sa;
        const V = Math.hypot(res.u, res.v); if (V > 3.5) { res.u *= 3.5 / V; res.v *= 3.5 / V; }
        return res;
    }
    /** ζ müstəvisindəki nöqtədən küləyin oxlarına. */
    function toWind(px, py) {
        const x = px - e, y = py + h, d = x * x + y * y, X = (x + x / d - xq) / chord, Y = (y - y / d) / chord;
        return [X * ca + Y * sa, Y * ca - X * sa];
    }
    /** Axın xətti: bərabər zaman addımları ilə nöqtələr (Float32Array x, y, x, y…). */
    function line(x, y, x1, dt, max = 220) {
        const p = [x, y];
        for (let i = 0; i < max && x < x1; i++) {
            for (let j = 0; j < 3; j++) {
                const H = dt / 3; let q = at(x, y); const u = q.u, v = q.v;
                q = at(x + u * H / 2, y + v * H / 2); x += q.u * H; y += q.v * H;
                q = at(x, y);
                if (q.inside) { const f = R * 1.004 / Math.hypot(q.px, q.py); [x, y] = toWind(q.px * f, q.py * f); }
            }
            p.push(x, y);
        }
        return Float32Array.from(p);
    }
    // Səthdə: təzyiq əmsalı. Qopmadan sonra təzyiq sabit qalır.
    const vt = th => { const [wr, wi] = dW(R * Math.cos(th), R * Math.sin(th)); return -(wr * Math.sin(th) + wi * Math.cos(th)); };
    let th0 = ths + up * 0.03;
    for (let i = 0; i < 60; i++) { const t = ths + up * (0.03 + i * 0.02); if (vt(t) * up < 0 || i === 59) { th0 = i === 59 ? ths + up * 0.05 : t; break; } }
    const surface = [], speed = th => { const x = R * Math.cos(th) - e, y = R * Math.sin(th) + h, d = x * x + y * y, jx = x / d, jy = -y / d; return Math.abs(vt(th)) / Math.max(0.05, Math.hypot(1 - jx * jx + jy * jy, 2 * jx * jy)); };
    const wide = clamp((0.85 - k.s) / 0.5, 0, 1), floor = -1.8 * wide - 9 * (1 - wide);      // qopmuş axında qabaq kənarın sorması itir
    const base = clamp(1 - speed(ths + up * 0.45) ** 2, -1.1, 0.1) * (1 - wide) - 0.65 * wide;
    for (let i = 0; i < 40; i++) {
        const th = -beta + (i + 0.5) / 40 * 2 * Math.PI, w = Math.atan2(Math.sin(th - ths), Math.cos(th - ths)) * up, dead = w < 0.25 && w > -del;
        const p = toWind(R * Math.cos(th), R * Math.sin(th)), q = toWind(R * 1.01 * Math.cos(th), R * 1.01 * Math.sin(th)), n = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        surface.push({x: p[0], y: p[1], nx: (q[0] - p[0]) / n, ny: (q[1] - p[1]) / n, dead, cp: dead ? base : clamp(1 - speed(th) ** 2, floor, 1)});
    }
    return {
        at, line, surface, base, up, m: m / chord,
        separation: toWind(R * Math.cos(th0), R * Math.sin(th0)), start: toWind(R * 1.03 * Math.cos(th0), R * 1.03 * Math.sin(th0)), tail: toWind(R * 1.01 * Math.cos(-beta), R * 1.01 * Math.sin(-beta)),
        cp(x, y) { const q = at(x, y); return q.inside ? NaN : clamp(1 - q.u * q.u - q.v * q.v, -4, 1); },
    };
}

// ── jurnal üzrə tapşırıqlar ───────────────────────────────────────────────
// Sətir: {t, f, c, v, a, L, D}
const same = (p, q, keys) => keys.every(k => Math.abs(p[k] - q[k]) < 1e-6);
const coef = p => { const q = pressure(p.v) * p.c * SPAN; return {cl: p.L / q, cd: p.D / q}; };
export function fitSlope(rows) {
    const n = rows.length, xs = rows.map(r => r.a), ys = rows.map(r => coef(r).cl), mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0), k = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / (sxx || 1);
    return {k, zero: mx - my / k, perRad: k / D};
}
export function checkRows(rows) {
    const done = new Set();
    for (const r of rows) if (r.f >= 2 && Math.abs(coef(r).cl) < 0.03) done.add("zero");
    for (const r of rows) {
        const set = rows.filter(q => same(q, r, ["t", "f", "c", "v"])), lin = new Map(set.filter(q => q.a >= -5 && q.a <= 8).map(q => [q.a, q]));
        if (lin.size >= 4 && Math.max(...lin.keys()) - Math.min(...lin.keys()) >= 6) done.add("slope");
        for (const q of set) if (r.a > 5 && q.a > r.a && coef(q).cl < 0.9 * coef(r).cl) done.add("stall");
        for (const q of rows) if (same(q, r, ["t", "f", "c", "a"]) && q.v >= 1.95 * r.v && Math.abs(r.L) > 2 && Math.abs(q.L / r.L / (q.v / r.v) ** 2 - 1) < 0.12) done.add("square");
        const ang = [...new Set(set.map(q => q.a))];
        if (ang.length >= 5) {
            const best = bestRatio(section(r.t, r.f), reynolds(r.v, r.c)), top = set.reduce((p, q) => (q.L / q.D > p.L / p.D ? q : p));
            if (top.L / top.D > 0.96 * best.ratio && ang.some(a => a < top.a) && ang.some(a => a > top.a)) done.add("ratio");
        }
    }
    return [...done];
}
