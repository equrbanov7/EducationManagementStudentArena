// Robot əl · model: üç oynaqlı müstəvi əlin düz və tərs kinematikası, Yakobian, ağırlıq momentləri,
// sürət profilləri, hərəkət planı və toqquşma yoxlaması. DOM və təsadüf yoxdur.
// Koordinatlar metrlə, çiyin oynağı (0, 0), z yuxarı. Bucaqlar radianla, saat əqrəbinin əksinə müsbət.
export const L1 = 0.50, L2 = 0.42, L3 = 0.14, DEG = Math.PI / 180, DOWN = -Math.PI / 2, G = 9.81;
export const LIMIT = [[-60 * DEG, 240 * DEG], [-165 * DEG, 165 * DEG], [-Math.PI, Math.PI]];
export const VMAX = [150 * DEG, 180 * DEG, 320 * DEG], AMAX = [600 * DEG, 700 * DEG, 1400 * DEG];
export const TAU_MAX = [75, 40, 12];
/** Kütlələr, kq: bud (ortada), dirsək mühərriki, said (ortada), bilək, tutacaq (L₃-ün ortasında). */
export const MASS = {upper: 4, elbow: 1.5, fore: 2.5, wrist: 0.8, tool: 0.6};
export const wrap = a => { while (a > Math.PI + 1e-12) a -= 2 * Math.PI; while (a < -Math.PI - 1e-12) a += 2 * Math.PI; return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Düz kinematika: bucaqlar → dirsək e, bilək w, tutacaq t nöqtələri və tutacağın istiqaməti phi. */
export function fk(q) {
    const a = q[0], b = a + q[1], c = b + q[2], e = {x: L1 * Math.cos(a), z: L1 * Math.sin(a)}, w = {x: e.x + L2 * Math.cos(b), z: e.z + L2 * Math.sin(b)};
    return {e, w, t: {x: w.x + L3 * Math.cos(c), z: w.z + L3 * Math.sin(c)}, phi: wrap(c)};
}
/** Tərs kinematika. branch — θ₂-nin işarəsi; reach = false: nöqtə iş zonasından kənardır, ən yaxın duruş qaytarılır. */
export function ik(p, branch = -1, phi = DOWN) {
    let x = p.x - L3 * Math.cos(phi), z = p.z - L3 * Math.sin(phi), d = Math.hypot(x, z);
    const lo = Math.sqrt(L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(LIMIT[1][1])) + 1e-6, hi = L1 + L2 - 1e-7, r = clamp(d, lo, hi), reach = d <= hi + 1e-6 && d >= lo - 1e-6;
    if (d < 1e-9) { x = 1; z = 0; d = 1; }
    x *= r / d; z *= r / d;
    const c2 = clamp((r * r - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1), t2 = branch * Math.acos(c2);
    let t1 = Math.atan2(z, x) - Math.atan2(L2 * Math.sin(t2), L1 + L2 * Math.cos(t2));
    while (t1 < -Math.PI / 2) t1 += 2 * Math.PI;
    while (t1 >= 1.5 * Math.PI) t1 -= 2 * Math.PI;
    return {q: [t1, t2, wrap(phi - t1 - t2)], reach};
}
export const inLimits = q => q.every((a, i) => Number.isFinite(a) && a >= LIMIT[i][0] - 1e-9 && a <= LIMIT[i][1] + 1e-9);
/** Dirsək çiyin–bilək xəttindən yuxarıdadırmı? */
export function elbowUp(q) { const {w} = fk(q); return w.x >= 0 ? q[1] < 0 : q[1] > 0; }

/** Biləyin Yakobianı (2×2) və determinantı L₁L₂·sin θ₂; sıfır — tək (sinqulyar) vəziyyət. */
export function jacobian(q) {
    const {e, w} = fk(q), bx = w.x - e.x, bz = w.z - e.z;
    return [[-w.z, -bz], [w.x, bx]];
}
export const det = q => L1 * L2 * Math.sin(q[1]);
/** Bilək (vx, vz) sürəti ilə getsin deyə lazım olan θ₁, θ₂ sürətləri, rad/s. */
export function jointRates(q, vx, vz) {
    const [[a, b], [c, d]] = jacobian(q), D = a * d - b * c;
    return Math.abs(D) < 1e-9 ? [Infinity, Infinity] : [(d * vx - b * vz) / D, (a * vz - c * vx) / D];
}
/** Biləyi çiyindən v sürəti ilə uzaqlaşdırmaq üçün ən böyük oynaq sürəti, dərəcə/s. */
export function radialRate(q, v = 0.1) { const {w} = fk(q), d = Math.hypot(w.x, w.z) || 1; return Math.max(...jointRates(q, v * w.x / d, v * w.z / d).map(Math.abs)) / DEG; }
/** Sürət ellipsi: oynaqlar vahid sürətlə fırlananda biləyin sürəti. a ≥ b — yarımoxlar, angle — böyük oxun istiqaməti. */
export function ellipse(q) {
    const [[a, b], [c, d]] = jacobian(q), xx = a * a + b * b, zz = c * c + d * d, xz = a * c + b * d, m = (xx + zz) / 2, r = Math.hypot((xx - zz) / 2, xz);
    return {a: Math.sqrt(m + r), b: Math.sqrt(Math.max(0, m - r)), angle: Math.atan2(2 * xz, xx - zz) / 2};
}
/** Əli yerində saxlayan momentlər, N·m (statik, yalnız ağırlıq). load — tutulan detal, kq. */
export function torques(q, load = 0) {
    const {e, w, t} = fk(q), m = [[MASS.upper, e.x / 2, 0], [MASS.elbow, e.x, 0], [MASS.fore, (e.x + w.x) / 2, 1], [MASS.wrist, w.x, 1], [MASS.tool, (w.x + t.x) / 2, 2], [load, t.x, 2]];
    return [0, e.x, w.x].map((x0, j) => G * m.reduce((s, [k, x, from]) => s + (from >= j ? k * (x - x0) : 0), 0));
}
export const overload = tau => tau.findIndex((v, i) => Math.abs(v) > TAU_MAX[i]);

// ── iş yeri ─────────────────────────────────────────────────────────────────
export const TABLE = -0.60, PART = 0.09, PICK = {x: 0.70, z: TABLE + PART / 2}, PLACE = {x: 0.26, z: TABLE + PART / 2};
export const WALL = {x: 0.445, z: TABLE, w: 0.05, h: 0.38}, POST = {x: -0.09, z: TABLE, w: 0.18, h: 0.46};
export const A = {x: 0.61, z: 0.49}, B = {x: -0.50, z: 0.10}, P = {x: 0.72, z: 0.16}, Q = {x: 0.22, z: 0.52};
export const HOME = [100 * DEG, -75 * DEG, -115 * DEG];
const rectDist = (p, r) => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.z - p.z, 0, p.z - r.z - r.h));
/** Tutulan detalın küncləri: tutacaqla birlikdə fırlanır. */
export function partCorners(q) {
    const {t, phi} = fk(q), h = PART / 2, c = Math.cos(phi - DOWN), s = Math.sin(phi - DOWN);
    return [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, z]) => ({x: t.x + x * c - z * s, z: t.z + x * s + z * c}));
}
/** İlk toqquşma nöqtəsi {x, z, what} və ya null. what: "table" | "wall" | "post". */
export function collision(q, held = false) {
    const f = fk(q), o = {x: 0, z: 0}, N = 14;
    for (const [a, b, r, link] of [[o, f.e, 0.04, 0], [f.e, f.w, 0.035, 1], [f.w, f.t, 0.018, 2]]) {
        for (let i = 0; i <= N; i++) {
            const p = {x: a.x + (b.x - a.x) * i / N, z: a.z + (b.z - a.z) * i / N};
            if (p.z - (link === 2 ? 0.012 : r) < TABLE) return {...p, what: "table"};
            if (rectDist(p, WALL) < r) return {...p, what: "wall"};
            if (link && rectDist(p, POST) < r) return {...p, what: "post"};
        }
    }
    if (held) {
        const c = partCorners(q);
        for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) {
            const a = c[k], b = c[(k + 1) % 4], p = {x: a.x + (b.x - a.x) * i / 6, z: a.z + (b.z - a.z) * i / 6};
            if (p.z < TABLE - 0.004) return {...p, what: "table"};
            for (const [r, what] of [[WALL, "wall"], [POST, "post"]]) if (rectDist(p, r) < 1e-6) return {...p, what};
        }
    }
    return null;
}
/** Detalı tutmaq olar: tutacaq mərkəzdən ≤ 2,5 sm aralıda və şaquldan ≤ 20° meyllidir. */
export function canGrip(q, part) { const {t, phi} = fk(q); return Math.abs(t.x - part.x) <= 0.025 && Math.abs(t.z - part.z) <= 0.025 && Math.abs(wrap(phi - DOWN)) <= 20 * DEG; }

// ── hərəkət ─────────────────────────────────────────────────────────────────
/** Normallaşmış profil: u = t/T → keçilən yolun payı. Trapes: sürətlənmə və yavaşlama T/4. */
export function profile(kind, u) {
    if (u <= 0) return 0; if (u >= 1) return 1;
    if (kind === "cubic") return u * u * (3 - 2 * u);
    const r = 0.25, v = 1 / (1 - r);
    return u < r ? v * u * u / (2 * r) : u <= 1 - r ? v * (u - r / 2) : 1 - v * (1 - u) ** 2 / (2 * r);
}
/** Ən böyük sürətin orta sürətə nisbəti: trapes 4/3, kubik 3/2. */
export const PEAK = {trap: 4 / 3, cubic: 3 / 2};
/** Plan: way "joint" (oynaqlar sinxron) və ya "line" (tutacaq düz xəttlə). at(u) → q; tmin — hədlərə sığan ən qısa vaxt, s. */
export function plan(way, q0, q1, prof = "trap") {
    const a = fk(q0), b = fk(q1), dPhi = wrap(b.phi - a.phi), branch = Math.sign(q0[1]) || -1, line = way === "line" && Math.sign(q1[1] || branch) === branch;
    const d = [q1[0] - q0[0], q1[1] - q0[1], wrap(q1[2] - q0[2])];
    let ok = true;
    const at = u => {
        const k = profile(prof, u);
        if (!line) return [q0[0] + d[0] * k, q0[1] + d[1] * k, wrap(q0[2] + d[2] * k)];
        const s = ik({x: a.t.x + (b.t.x - a.t.x) * k, z: a.t.z + (b.t.z - a.t.z) * k}, branch, a.phi + dPhi * k);
        if (!s.reach || !inLimits(s.q)) ok = false;
        return s.q;
    };
    const N = 160, qs = Array.from({length: N + 1}, (_, i) => at(i / N)), rate = [0, 0, 0], acc = [0, 0, 0];
    for (let j = 0; j < 3; j++) for (let i = 1, last = 0; i <= N; i++) {
        const v = wrap(qs[i][j] - qs[i - 1][j]) * N;
        rate[j] = Math.max(rate[j], Math.abs(v)); if (i > 1) acc[j] = Math.max(acc[j], Math.abs(v - last) * N); last = v;
    }
    return {way: line ? "line" : "joint", prof, at, ok, rate, tmin: Math.max(0.05, ...rate.map((r, j) => r / VMAX[j]), ...acc.map((r, j) => Math.sqrt(r / AMAX[j])))};
}
/** Planın T saniyəlik icrası: tutacağın yolu, ən böyük sürəti və düz xətdən ən böyük sapması. */
export function measure(pl, T, n = 200) {
    const pts = Array.from({length: n + 1}, (_, i) => fk(pl.at(i / n)).t), a = pts[0], b = pts[n], L = Math.hypot(b.x - a.x, b.z - a.z) || 1e-9, speed = []; let dev = 0, len = 0, vmax = 0;
    pts.forEach((p, i) => {
        dev = Math.max(dev, Math.abs((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / L); if (!i) return;
        const s = Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z), v = s * n / T; len += s; vmax = Math.max(vmax, v); speed.push([(i - 0.5) * T / n, v]);
    });
    return {pts, dev, len, vmax, speed, ratio: vmax * T / len};
}
/** Yol boyu ilk toqquşma: {u, hit} və ya null. */
export function sweep(pl, held, n = 90) { for (let i = 0; i <= n; i++) { const hit = collision(pl.at(i / n), held); if (hit) return {u: i / n, hit}; } return null; }
/** q0-dan q1-ə toqquşmasız keçid: birbaşa, alınmasa hər iki ucda tutacağı şaquli qaldırmaqla. Planlar siyahısı və ya null. */
export function route(q0, q1, held = false) {
    const lift = q => { const f = fk(q), z = 0.02; if (f.t.z >= z) return q; const s = ik({x: f.t.x, z}, Math.sign(q[1]) || -1, f.phi); return s.reach && inLimits(s.q) ? s.q : q; };
    const a = lift(q0), b = lift(q1), up = [95 * DEG, 0, 0], ways = [[q0, q1]];
    ways.push([q0, a, b, q1], [q0, a, up, b, q1]);
    for (const w of ways) {
        const plans = w.slice(1).map((q, i) => [w[i], q]).filter(([p, q]) => p !== q).map(([p, q], i, all) => plan(all.length > 1 && fk(p).t.x.toFixed(4) === fk(q).t.x.toFixed(4) ? "line" : "joint", p, q, "cubic"));
        if (plans.every(p => p.ok && !sweep(p, held))) return plans;
    }
    return null;
}
export const TAKT = 5, GRIP_T = 0.3;
/** Bütün proqramı ekransız icra edir (yoxlama üçün): {T, hit, placed}. points: [{q, grip, way}]. */
export function simulate(points, {prof = "trap", speed = 1, load = 2} = {}) {
    let held = false, grip = false, part = {...PICK}, T = 0;
    for (let i = 0; i < points.length; i++) {
        const w = points[i];
        if (i) {
            const p = plan(w.way, points[i - 1].q, w.q, prof), s = sweep(p, held); if (s) return {T, hit: s.hit, placed: false};
            for (let k = 0; k <= 40; k++) if (overload(torques(p.at(k / 40), held ? load : 0)) >= 0) return {T, over: true, placed: false};
            T += p.tmin / speed;
        }
        if (w.grip !== grip) { grip = w.grip; T += GRIP_T; if (grip) held = canGrip(w.q, part); else if (held) { held = false; part = fk(w.q).t; } }
    }
    return {T, hit: null, held, part, placed: !held && Math.abs(part.x - PLACE.x) <= 0.03};
}
