// Tağ və günbəz — təmiz model: zəncir əyrisi, daş tağın təzyiq xətti (Heyman: daş dartılmır, sürüşmür,
// əzilmir), dayağın aşması, dörd oynaqlı uçma, yarımkürə günbəzin membran qüvvələri. Ölçülər metr, kN; dərinlik 1 m.
const {PI, sin, cos, tan, acos, asinh, cosh, sinh, sqrt, abs, max, min, hypot, atan2} = Math;
export const RAD = PI / 180, SPAN = 8, HALF = 4, GAMMA = 21.6;        // mişar daşı/əhəngdaşı 2200 kg/m³ → 21,6 kN/m³
export const SIDE = 11;                                                // hər yarımda daşların sayı
export const FT = 0.1;                                                 // hörgünün dartılma həddi, MPa (qəbul edilmiş)
export const SHAPES = {round: "Yarımdairə", pointed: "Sivri", chain: "Zəncir əyrisi"};
export const LIMITS = {t: [0.3, 1.5], rise: [1.2, 4.6], pier: [0.8, 3], tall: [1, 5.5], load: [0, 200], R: [3, 15], shell: [0.15, 0.6], edge: [30, 90]};
export const clamp = (v, a, b) => max(a, min(b, v));

// ── zəncir ────────────────────────────────────────────────────────────────
/** Aşırımı span, salxılığı f olan zəncir: y = a·ch(x/a). */
export function catenaryA(f, span = SPAN) {
    let lo = 0.05, hi = 1e4;
    for (let i = 0; i < 90; i++) { const a = sqrt(lo * hi), s = span / 2 / a > 300 ? Infinity : a * (cosh(span / 2 / a) - 1); if (s > f) lo = a; else hi = a; }
    return sqrt(lo * hi);
}
export const chainLength = (f, span = SPAN) => { const a = catenaryA(f, span); return 2 * a * sinh(span / 2 / a); };
export function sagOf(length, span = SPAN) { let lo = 0.01, hi = length; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (chainLength(m, span) < length) lo = m; else hi = m; } return (lo + hi) / 2; }
export function createRope(length, n = 40, span = SPAN) {
    const f = sagOf(length, span), a = catenaryA(f, span), nodes = [];
    for (let i = 0; i <= n; i++) { const s = -length / 2 + length * i / n, x = a * asinh(s / a), y = -f + a * (cosh(x / a) - 1); nodes.push({x, y, px: x, py: y}); }
    const rope = {n, length, nodes, grab: null, setLength(L) { rope.length = L; },
        step(dt) {
            const h = min(dt, 0.02), seg = rope.length / n;
            for (let i = 1; i < n; i++) { const p = nodes[i], vx = (p.x - p.px) * 0.992, vy = (p.y - p.py) * 0.992; p.px = p.x; p.py = p.y; p.x += vx; p.y += vy - 9.81 * h * h; }
            for (let k = 0; k < 60; k++) {
                for (let i = 0; i < n; i++) {
                    const p = nodes[i], q = nodes[i + 1], dx = q.x - p.x, dy = q.y - p.y, d = hypot(dx, dy) || 1e-9, e = (d - seg) / d, wp = i === 0 ? 0 : 1, wq = i === n - 1 ? 0 : 1, w = wp + wq;
                    p.x += dx * e * wp / w; p.y += dy * e * wp / w; q.x -= dx * e * wq / w; q.y -= dy * e * wq / w;
                }
                if (rope.grab) { const g = nodes[rope.grab.i]; g.x += (rope.grab.x - g.x) * 0.5; g.y += (rope.grab.y - g.y) * 0.5; }
            }
        },
        sag: () => -min(...nodes.map(p => p.y))};
    return rope;
}

// ── tağın həndəsəsi ───────────────────────────────────────────────────────
const polyArea = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;
function centroid(p) { let x = 0, y = 0; const A = polyArea(p); p.forEach((a, i) => { const b = p[(i + 1) % p.length], c = a.x * b.y - b.x * a.y; x += (a.x + b.x) * c; y += (a.y + b.y) * c; }); return {x: x / 6 / A, y: y / 6 / A}; }
/** Oynaqlar (daşlararası tikişlər) soldan sağa: a — daxili, b — xarici uc. Aşırım mərkəz xətti üzrə 8 m-dir. */
export function buildArch({shape = "round", t = 0.6, rise = 4}) {
    const right = [];
    if (shape === "chain") {
        const a = catenaryA(rise), L = a * sinh(HALF / a);
        for (let i = 0; i <= SIDE; i++) { const x = a * asinh((L * (1 - i / SIDE)) / a), y = rise - a * (cosh(x / a) - 1), m = sinh(x / a), k = hypot(1, m), nx = m / k, ny = 1 / k; right.push({a: {x: x - nx * t / 2, y: y - ny * t / 2}, b: {x: x + nx * t / 2, y: y + ny * t / 2}}); }
    } else {
        const r = shape === "pointed" ? SPAN : HALF, c = r - HALF, th = shape === "pointed" ? acos(c / r) : PI / 2;
        for (let i = 0; i <= SIDE; i++) { const u = th * i / SIDE, p = q => ({x: q * cos(u) - c, y: q * sin(u)}); right.push(i === SIDE ? {a: {x: 0, y: sqrt((r - t / 2) ** 2 - c * c)}, b: {x: 0, y: sqrt((r + t / 2) ** 2 - c * c)}} : {a: p(r - t / 2), b: p(r + t / 2)}); }
    }
    const flip = j => ({a: {x: -j.a.x, y: j.a.y}, b: {x: -j.b.x, y: j.b.y}}), joints = [...right.slice(0, SIDE).map(flip), ...right.slice().reverse()];
    joints.forEach(j => { j.m = {x: (j.a.x + j.b.x) / 2, y: (j.a.y + j.b.y) / 2}; });
    const stones = [];
    for (let i = 0; i + 1 < joints.length; i++) { const p = [joints[i].a, joints[i].b, joints[i + 1].b, joints[i + 1].a], c = centroid(p); stones.push({poly: p, c, w: abs(polyArea(p)) * GAMMA}); }
    return {shape, t, joints, stones, weight: stones.reduce((s, q) => s + q.w, 0), top: joints[SIDE].b.y};
}
/** Yük (kN) x nöqtəsində: hansı daşa düşürsə, onun üstündə. */
export function loadsOf(arch, P = 0, x = 0) {
    const out = arch.stones.map(s => ({w: s.w, x: s.c.x}));
    if (P > 0) { const k = clamp(arch.joints.findIndex((j, i) => i && x <= (j.b.x)) - 1, 0, out.length - 1), o = out[k], w = o.w + P; o.x = (o.x * o.w + x * P) / w; o.w = w; }
    return out;
}

// ── təzyiq xətti: məchullar H, V, M₀ (sol dayağın itələməsi, reaksiyası, momenti) ─────────────
/** Oynağın q nöqtəsinə nəzərən moment = coef·(H, V, M₀) + free; sıfırdırsa, əvəzləyici məhz q-dən keçir. */
function rowsOf(arch, loads) {
    let S = 0, X = 0;
    return arch.joints.map((j, i) => { if (i) { S += loads[i - 1].w; X += loads[i - 1].w * loads[i - 1].x; } const s = S, m = X; return q => ({a: [q.y, -q.x, 1], c: q.x * s - m}); });
}
const at = (j, s) => ({x: j.m.x + (j.b.x - j.m.x) * s, y: j.m.y + (j.b.y - j.m.y) * s});
/** Verilmiş üç oynaq nöqtəsindən (sol dayaq, təpə, sağ dayaq; s = −1…1) keçən xətt. */
export function lineThrough(arch, loads, s) {
    const R = rowsOf(arch, loads), idx = [0, SIDE, arch.joints.length - 1], e = idx.map((i, k) => R[i](at(arch.joints[i], s[k])));
    const x = solve3(e.map(q => q.a), e.map(q => -q.c));
    return x && x[0] > 0 ? describe(arch, loads, x, R) : null;
}
function solve3(A, b) {
    const M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < 3; i++) { let p = i; for (let k = i + 1; k < 3; k++) if (abs(M[k][i]) > abs(M[p][i])) p = k; if (abs(M[p][i]) < 1e-12) return null; [M[i], M[p]] = [M[p], M[i]]; for (let k = 0; k < 3; k++) if (k !== i) { const f = M[k][i] / M[i][i]; for (let c = i; c < 4; c++) M[k][c] -= f * M[i][c]; } }
    return M.map((r, i) => r[3] / r[i]);
}
/** s — təzyiq mərkəzinin qalınlıqdakı yeri: −1 daxili, +1 xarici üz, |s| ≤ 1/3 — orta üçdəbir. */
function describe(arch, loads, [H, V, M0], R = rowsOf(arch, loads)) {
    const total = loads.reduce((q, l) => q + l.w, 0), ev = (r, q) => { const k = r(q); return k.a[0] * H + k.a[1] * V + M0 + k.c; };
    const s = arch.joints.map((j, i) => { const m = ev(R[i], j.m), b = ev(R[i], j.b); return -m / (b - m); });
    return {H, V, Vr: total - V, s, pts: arch.joints.map((j, i) => at(j, s[i])), worst: max(...s.map(abs))};
}
/** Üç dəyişənli xətti proqram (Zaydel): max c·x, a·x ≤ b, |x| ≤ BIG. Uyğun nöqtə yoxdursa null. */
const BIG = 60, EPS = 1e-9;
export function lp(c, rows) {
    const n = c.length;
    if (n === 1) { let lo = -BIG, hi = BIG; for (const {a, b} of rows) { if (abs(a[0]) < 1e-12) { if (b < -EPS) return null; } else if (a[0] > 0) hi = min(hi, b / a[0]); else lo = max(lo, b / a[0]); } return lo > hi + EPS ? null : [c[0] >= 0 ? hi : lo]; }
    let x = c.map(v => (v >= 0 ? BIG : -BIG));
    for (let i = 0; i < rows.length; i++) {
        const r = rows[i]; if (r.a.reduce((s, v, k) => s + v * x[k], 0) <= r.b + EPS) continue;
        let k = 0; r.a.forEach((v, j) => { if (abs(v) > abs(r.a[k])) k = j; }); if (abs(r.a[k]) < 1e-12) return null;
        const cut = (a, b) => { const f = a[k] / r.a[k]; return {a: a.map((v, j) => v - f * r.a[j]).filter((_, j) => j !== k), b: b - f * r.b}; };
        const unit = c.map((_, j) => (j === k ? 1 : 0)), sub = rows.slice(0, i).map(q => cut(q.a, q.b)); sub.push(cut(unit, BIG), cut(unit.map(v => -v), BIG));
        const y = lp(cut(c, 0).a, sub); if (!y) return null;
        const z = [...y.slice(0, k), 0, ...y.slice(k)]; z[k] = (r.b - r.a.reduce((s, v, j) => s + (j === k ? 0 : v * z[j]), 0)) / r.a[k]; x = z;
    }
    return x;
}
function region(arch, loads, lam) {
    const W = loads.reduce((s, l) => s + l.w, 0), R = rowsOf(arch, loads), rows = [{a: [-1, 0, 0], b: -1e-4}], n = arch.joints.length;
    for (let q = 0; q < n; q++) { const i = (q * 7) % n, j = arch.joints[i]; for (const e of [1, -1]) { const k = R[i](at(j, e * lam)), g = hypot(k.a[0], k.a[1], 1); rows.push({a: k.a.map(v => -e * v / g), b: e * k.c / W / g}); } }
    return {W, rows};
}
const pick = (arch, loads, lam, c) => { const {W, rows} = region(arch, loads, lam), x = lp(c, rows); return x && x.map(v => v * W); };
/** Tağın vəziyyəti: need — xəttin sığması üçün lazım olan qalınlıq payı (≤ 1 dayanır), best — ən mərkəzi xətt, Hmin/Hmax. */
export function analyse(arch, loads) {
    let lo = 0, hi = 1;
    while (!pick(arch, loads, hi, [-1, 0, 0]) && hi < 40) { lo = hi; hi *= 1.7; }
    for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (pick(arch, loads, m, [-1, 0, 0])) hi = m; else lo = m; }
    const best = describe(arch, loads, pick(arch, loads, hi, [-1, 0, 0])), ok = hi <= 1, a = ok && pick(arch, loads, 1, [-1, 0, 0]), b = ok && pick(arch, loads, 1, [1, 0, 0]);
    return {need: hi, safety: 1 / hi, ok, best, low: a ? describe(arch, loads, a) : best, high: b ? describe(arch, loads, b) : best};
}
/** Yarımdairəvi tağın dayanma həddi t/R (öz çəkisi altında). */
export function limitRatio(shape = "round") { let lo = 0.02, hi = 0.3; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2, a = buildArch({shape, t: m * HALF}); if (analyse(a, loadsOf(a)).ok) hi = m; else lo = m; } return hi; }

// ── dayaq ─────────────────────────────────────────────────────────────────
/** Dayağın aşmaya qarşı ehtiyatı: xarici alt kənara nəzərən momentlərin nisbəti. */
export function pierSafety(arch, line, {pier, tall, tie}, side = -1) {
    const V = side < 0 ? line.V : line.Vr, p = side < 0 ? line.pts[0] : line.pts.at(-1), inner = abs(side < 0 ? arch.joints[0].a.x : arch.joints.at(-1).a.x), toe = inner + pier;
    const hold = GAMMA * pier * tall * pier / 2 + V * (toe - abs(p.x)), turn = line.H * (tall + p.y);
    return {hold, turn: tie ? 0 : turn, n: tie ? Infinity : hold / turn, tie: tie ? line.H : 0};
}

// ── uçma: əvvəl oynaqlar açılır (mexanizm), sonra daşlar sərbəst düşür ─────
/** Oynaqların yeri: kritik xəttin üzlərə toxunduğu tikişlər (simmetrik halda 5, yük yandadırsa 4). */
export function hingesOf(arch, res) {
    const s = res.best.s, n = s.length, lim = res.need * 0.93, sym = s.every((v, i) => abs(v - s[n - 1 - i]) < 0.02), list = [];
    s.forEach((v, i) => { if (abs(v) < lim) return; const last = list.at(-1); if (last && Math.sign(s[last]) === Math.sign(v)) { if (abs(v) > abs(s[last])) list[list.length - 1] = i; } else list.push(i); });
    if (sym) { let k = 1; for (let i = 1; i < SIDE; i++) if (s[i] < s[k]) k = i; return [0, k, SIDE, n - 1 - k, n - 1]; }
    return list.length >= 4 ? list.slice(0, 4) : [0, Math.round(n / 3), Math.round(2 * n / 3), n - 1];
}
export function createCollapse(arch, res, {tall, spread = false} = {}) {
    const n = arch.joints.length, h = spread ? [0, SIDE, n - 1] : hingesOf(arch, res), P = h.map(i => (res.best.s[i] >= 0 ? {...arch.joints[i].b} : {...arch.joints[i].a}));
    const body = arch.stones.map((s, i) => ({i, x: s.c.x, y: s.c.y, x0: s.c.x, y0: s.c.y, r: 0, vx: 0, vy: 0, w: 0, free: false, rest: false}));
    const link = i => { let k = 0; while (k < h.length - 2 && i >= h[k + 1]) k++; return k; };
    const meet = (A, ra, B, rb, near) => { const d = hypot(B.x - A.x, B.y - A.y), a = (d * d + ra * ra - rb * rb) / 2 / d, q = ra * ra - a * a; if (q < 0) return null; const t = sqrt(q), mx = A.x + (B.x - A.x) * a / d, my = A.y + (B.y - A.y) * a / d, c = [1, -1].map(e => ({x: mx - e * t * (B.y - A.y) / d, y: my + e * t * (B.x - A.x) / d})); return hypot(c[0].x - near.x, c[0].y - near.y) < hypot(c[1].x - near.x, c[1].y - near.y) ? c[0] : c[1]; };
    const D = (a, b) => hypot(a.x - b.x, a.y - b.y), spin = (p, o, a) => ({x: o.x + (p.x - o.x) * cos(a) - (p.y - o.y) * sin(a), y: o.y + (p.x - o.x) * sin(a) + (p.y - o.y) * cos(a)});
    /** a bucağında oynaqların yeni yerləri. */
    function pose(a) {
        if (spread) { const g = abs(a) * 3, L = {x: P[0].x - g, y: P[0].y}, R = {x: P[2].x + g, y: P[2].y}, c = meet(L, D(P[0], P[1]), R, D(P[2], P[1]), P[1]); return c && [L, c, R]; }
        if (h.length === 5) { const q = spin(P[1], P[0], a), r = {x: -q.x, y: q.y}, c = meet(q, D(P[1], P[2]), r, D(P[2], P[3]), P[2]); return c && [P[0], q, c, r, P[4]]; }
        const q = spin(P[1], P[0], a), r = meet(q, D(P[1], P[2]), P[3], D(P[2], P[3]), P[2]); return r && [P[0], q, r, P[3]];
    }
    const place = Q => body.map((b, i) => { const k = link(i), a = atan2(Q[k + 1].y - Q[k].y, Q[k + 1].x - Q[k].x) - atan2(P[k + 1].y - P[k].y, P[k + 1].x - P[k].x), c = spin({x: b.x0, y: b.y0}, P[k], a); return {x: c.x + Q[k].x - P[k].x, y: c.y + Q[k].y - P[k].y, r: a}; });
    const energy = a => { const Q = pose(a); return Q ? place(Q).reduce((s, p, i) => s + p.y * arch.stones[i].w, 0) : Infinity; }, dir = energy(0.01) < energy(-0.01) ? 1 : -1;
    const run = {hinges: h, body, t: 0, ang: 0, w: 0.05, loose: false, done: false,
        step(dt) {
            run.t += dt; const hit = [];
            if (!run.loose) {
                run.w += dt * (0.25 + run.ang * 9); run.ang += run.w * dt; const Q = pose(dir * run.ang);
                if (!Q || run.ang > 0.22) { run.loose = true; for (const b of body) b.w = b.vr || 0; return hit; }
                place(Q).forEach((p, i) => { const b = body[i]; b.vx = (p.x - b.x) / dt; b.vy = (p.y - b.y) / dt; b.vr = (p.r - b.r) / dt; b.x = p.x; b.y = p.y; b.r = p.r; }); return hit;
            }
            let moving = false;
            for (const b of body) {
                if (b.rest) continue; moving = true; b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.w * dt;
                const pile = 0.24 + 0.3 * ((b.i * 7) % 4) * max(0, 1 - abs(b.x) / 3.4);
                if (b.y < -tall + pile) { const v = abs(b.vy); b.y = -tall + pile; b.vy = v > 2.2 ? v * 0.22 : 0; b.vx *= 0.5; b.w *= 0.35; if (v > 1.5) hit.push({x: b.x, y: b.y, v}); if (b.vy === 0) b.rest = true; }
            }
            run.done = !moving; return hit;
        }};
    return run;
}

// ── yarımkürə günbəz (membran nəzəriyyəsi, öz çəkisi q, kN/m²) ─────────────
export const PHI0 = acos((sqrt(5) - 1) / 2) / RAD;                    // həlqəvi qüvvənin sıfır olduğu bucaq: 51,83°
/** φ — təpədən bucaq. merid, hoop — kN/m, müsbət: dartılma. */
export function shell(phi, R, t) { const c = cos(phi * RAD), q = GAMMA * t; return {merid: -q * R / (1 + c), hoop: q * R * (c * -1 + 1 / (1 + c)), q}; }
/** Kəsilmiş günbəzin kənar həlqəsi: üfüqi itələmədən dartılma, kN. */
export const edgeRing = (edge, R, t) => GAMMA * t * R * R * cos(edge * RAD) * tan(edge * RAD / 2);
/** Çatlamış hörgüdə dəmir həlqələrin götürməli olduğu bütün dartılma, kN. */
export function ringForce(edge, R, t) { const F = p => tan(p * RAD / 2) - sin(p * RAD), k = GAMMA * t * R * R; return edgeRing(edge, R, t) + (edge > PHI0 ? k * (F(edge) - F(PHI0)) : 0); }
export const RODS = [16, 20, 25, 32, 40, 50], STEEL = 160;             // polad üçün buraxılan gərginlik, MPa
export const rodForce = d => PI * d * d / 4 * STEEL / 1000;            // kN
export const rodFor = F => RODS.find(d => rodForce(d) >= F) ?? null;
/** Ən böyük həlqəvi gərginlik, MPa (kənarda). */
export const hoopStress = (edge, R, t) => shell(edge, R, t).hoop / t / 1000;
