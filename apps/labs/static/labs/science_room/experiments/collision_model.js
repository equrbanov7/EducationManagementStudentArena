// Toqquşmalar — fizika modeli (təmiz funksiyalar, DOM və kətan yoxdur; node ilə ayrıca yoxlanır).
//
// 1) Hava yolu — birölçülü toqquşma, bərpa əmsalı e (0 — tam qeyri-elastik, 1 — tam elastik):
//      v1' = (m1·v1 + m2·v2 − m2·e·(v1 − v2)) / (m1 + m2)
//      v2' = (m1·v1 + m2·v2 + m1·e·(v1 − v2)) / (m1 + m2)
//    İmpuls həmişə saxlanır; itən kinetik enerji ΔE = ½·μ·(1 − e²)·(v1 − v2)²,  μ = m1·m2/(m1 + m2).
//    Hərəkət hadisədən-hadisəyə (toqquşma anına qədər dəqiq) inteqrallanır — heç bir sürətdə və heç bir
//    dt-də arabacıqlar bir-birinin içindən keçmir. e = 0 olduqda arabacıqlar birləşir (bir cisim kimi gedir).
//    Sürtünmə (seçimlə): a = −μ_s·g·sign(v), ≤ 4 ms-lik alt addımlarla. Uc tamponları elastikdir (v → −v);
//    onlar söndürüləndə yolun ucundakı tutucu arabacığı saxlayır (xarici qüvvə — Σp artıq saxlanmır).
// 2) Partlayış — arabacıqlar birlikdədir, aralarındakı yay/atımlıq E enerjisini buraxır:
//      u1 = V − √(2E·m2 / (m1·(m1 + m2))),   u2 = V + √(2E·m1 / (m2·(m1 + m2)))   ⇒   Σp dəyişmir.
// 3) Nyuton beşiyi — 5 eyni riyazi rəqqas: θ'' = −(g/L)·sinθ − c·θ'; qonşu kürələr toxunanda bərabər kütləli
//    1-ölçülü toqquşma (e = 1 — sürətlər mübadilə olunur) ardıcıl həll edilir: n kürə gəlir → n kürə çıxır.
// 4) 2D bilyard — iki şayba: impuls mərkəzlər xətti boyunca ötürülür, J = (1 + e)·μ·(v_nis · n).
export const G = 9.81;
export const LEN = 4;                 // yolun uzunluğu, m
export const BODY = 0.44;             // arabacığın gövdəsi, m
export const BUMP_MIN = 0.03;         // tam sıxılmış tampon, m
export const BUMP_NAT = 0.075;        // sərbəst tampon, m
export const HALF = BODY / 2 + BUMP_MIN;   // toqquşma üçün yarım uzunluq (0,25 m)
export const M_MIN = 0.5, M_MAX = 5, V_MAX = 3;

export const ke = (m, v) => 0.5 * m * v * v;

/** Bərpa əmsalı e olan 1-ölçülü toqquşma → [v1', v2']. */
export function collide1D(m1, v1, m2, v2, e) {
    const M = m1 + m2, P = m1 * v1 + m2 * v2, d = v1 - v2;
    return [(P - m2 * e * d) / M, (P + m1 * e * d) / M];
}

/** Partlayış: E enerjisi (C) iki cismə impuls saxlanmaqla bölünür → kütlə mərkəzinə nəzərən [u1, u2]. */
export function explodeSpeeds(m1, m2, E) {
    return [-Math.sqrt((2 * E * m2) / (m1 * (m1 + m2))), Math.sqrt((2 * E * m1) / (m2 * (m1 + m2)))];
}

/** Dünya: carts soldan sağa düzülüb (sıra heç vaxt dəyişmir). grp — birləşmiş (yapışmış) qrup. */
export function createWorld(carts, {e = 1, sticky = false, walls = false, mu = 0} = {}) {
    return {
        t: 0, e, sticky, walls, mu,
        carts: carts.map((c, i) => ({id: i, x: c.x, v: c.v, w: c.v, m: c.m, grp: c.grp ?? i, caught: false})),
    };
}

const members = (w, grp) => w.carts.filter(c => c.grp === grp);
const massOf = list => list.reduce((s, c) => s + c.m, 0);
function setGroup(w, grp, v, caught) {
    for (const c of w.carts) if (c.grp === grp) { c.v = v; c.w = v; if (caught) c.caught = true; }
}

export function totals(w) {
    let p = 0, E = 0, M = 0, mx = 0;
    for (const c of w.carts) { p += c.m * c.v; E += ke(c.m, c.v); M += c.m; mx += c.m * c.x; }
    return {p, E, M, xcm: mx / M, vcm: p / M};
}

/** Ən yaxın cüt toqquşmasına qədər vaxt (yavaş çəkiliş üçün) → {t, x} və ya null. */
export function nextImpact(w) {
    let best = null;
    for (let i = 0; i < w.carts.length - 1; i++) {
        const a = w.carts[i], b = w.carts[i + 1];
        if (a.grp === b.grp || a.caught || b.caught) continue;
        const closing = a.v - b.v;
        if (closing <= 1e-6) continue;
        const t = Math.max(0, b.x - a.x - 2 * HALF) / closing;
        if (!best || t < best.t) best = {t, x: a.x + HALF + a.v * t, i};
    }
    return best;
}

/**
 * Dünyanı dt qədər irəli aparır. Hadisələr events massivinə yazılır:
 *   {type:"hit", i, j, x, t, mA, mB, vA, vB, uA, uB, e, stuck, J, lost, ia, ib, pre, post} — iki qrup toqquşdu
 *       (ia/ib — qrupların üzvləri, pre/post — bütün arabacıqların toqquşmadan əvvəl/sonra sürətləri)
 *   {type:"wall", side, x, J, v}                                          — elastik uc tamponu
 *   {type:"catch", side, x, v, M}                                         — tutucu arabacığı saxladı
 */
export function step(w, dt, events = []) {
    const cs = w.carts, n = cs.length;
    let left = dt, guard = 0;
    while (left > 1e-10 && guard < 400) {
        const h = w.mu > 0 ? Math.min(left, 0.004) : left;
        if (w.mu > 0) {
            const dv = w.mu * G * h;
            for (const c of cs) {
                if (c.caught) continue;
                const s = Math.abs(c.v);
                if (s <= dv) { c.w = s > 0 ? (c.v * (s / dv)) / 2 : 0; c.v = 0; }
                else { const nv = c.v - Math.sign(c.v) * dv; c.w = (c.v + nv) / 2; c.v = nv; }
            }
        } else for (const c of cs) c.w = c.v;
        let rem = h;
        while (rem > 1e-10 && guard++ < 400) {
            let tMin = rem, hit = null;
            for (let i = 0; i < n - 1; i++) {
                const a = cs[i], b = cs[i + 1];
                if (a.grp === b.grp) continue;
                const closing = a.w - b.w;
                if (closing <= 1e-9) continue;
                const gap = b.x - a.x - 2 * HALF;
                const t = gap <= 0 ? 0 : gap / closing;
                if (t < tMin) { tMin = t; hit = {pair: i}; }
            }
            const first = cs[0], last = cs[n - 1];
            if (!first.caught && first.w < -1e-9) {
                const t = Math.max(0, first.x - HALF) / -first.w;
                if (t < tMin) { tMin = t; hit = {end: -1, c: first}; }
            }
            if (!last.caught && last.w > 1e-9) {
                const t = Math.max(0, LEN - HALF - last.x) / last.w;
                if (t < tMin) { tMin = t; hit = {end: 1, c: last}; }
            }
            for (const c of cs) c.x += c.w * tMin;
            w.t += tMin; rem -= tMin;
            if (!hit) break;
            if (hit.pair != null) resolvePair(w, hit.pair, events);
            else resolveEnd(w, hit.c, hit.end, events);
        }
        left -= h;
    }
    return events;
}

function resolvePair(w, i, events) {
    const a = w.carts[i], b = w.carts[i + 1];
    const x = a.x + HALF;
    if (a.caught || b.caught) {                       // tutucuda dayanmış arabacığa dəyən də dayanır
        const mover = a.caught ? b : a;
        const M = massOf(members(w, mover.grp));
        events.push({type: "catch", side: a.caught ? -1 : 1, x, v: mover.v, M, soft: true});
        setGroup(w, mover.grp, 0, true);
        return;
    }
    const A = members(w, a.grp), B = members(w, b.grp), pre = w.carts.map(c => c.v);
    const mA = massOf(A), mB = massOf(B);
    const vA = a.v, vB = b.v;
    let [uA, uB] = collide1D(mA, vA, mB, vB, w.e);
    const stuck = w.sticky || uB - uA < 1e-4;
    if (stuck) uA = uB = (mA * vA + mB * vB) / (mA + mB);
    const ga = a.grp, gb = b.grp;
    setGroup(w, ga, uA); setGroup(w, gb, uB);
    if (stuck) for (const c of w.carts) if (c.grp === gb) c.grp = ga;
    events.push({
        type: "hit", i, j: i + 1, x, t: w.t, mA, mB, vA, vB, uA, uB, e: w.e, stuck,
        J: mA * Math.abs(uA - vA), lost: ke(mA, vA) + ke(mB, vB) - ke(mA, uA) - ke(mB, uB),
        ia: A.map(c => c.id), ib: B.map(c => c.id), pre, post: w.carts.map(c => c.v),
    });
}

function resolveEnd(w, c, side, events) {
    const M = massOf(members(w, c.grp));
    const x = side < 0 ? 0 : LEN;
    if (w.walls) {
        events.push({type: "wall", side, x, v: c.v, J: 2 * M * Math.abs(c.v)});
        setGroup(w, c.grp, -c.v);
    } else {
        events.push({type: "catch", side, x, v: c.v, M});
        setGroup(w, c.grp, 0, true);
    }
}

/** Partlayış: i və i+1 arabacıqları (və onlara yapışmış qonşuları) E enerjisi ilə ayrılır. */
export function explode(w, i, E) {
    const a = w.carts[i], b = w.carts[i + 1];
    const right = w.carts.filter(c => c.grp === b.grp && c.id > i);
    const gNew = Math.max(...w.carts.map(c => c.grp)) + 1;
    for (const c of right) c.grp = gNew;
    const left = members(w, a.grp), mA = massOf(left), mB = massOf(right), pre = w.carts.map(c => c.v);
    const V = a.v;
    const [d1, d2] = explodeSpeeds(mA, mB, E);
    setGroup(w, a.grp, V + d1); setGroup(w, gNew, V + d2);
    return {
        type: "boom", i, j: i + 1, x: a.x + HALF, t: w.t, mA, mB, vA: V, vB: V, uA: V + d1, uB: V + d2, E, J: mA * Math.abs(d1), lost: -E,
        ia: left.map(c => c.id), ib: right.map(c => c.id), pre, post: w.carts.map(c => c.v),
    };
}

// ── Nyuton beşiyi ───────────────────────────────────────────────────────────
export function createCradle(n = 5) {
    return {n, th: new Array(n).fill(0), om: new Array(n).fill(0), L: 0.34, r: 0.03, m: 0.11, e: 1, damp: 0, t: 0};
}

/** onHit(i, bağlanma bucaq sürəti) — hər real toqquşmada çağırılır (səs/qığılcım üçün). */
export function cradleStep(c, dt, onHit) {
    if (dt <= 0) return;
    const steps = Math.max(1, Math.ceil(dt / 0.0005)), h = dt / steps, k = G / c.L, n = c.n;
    const {th, om} = c, pre = new Array(n);
    for (let s = 0; s < steps; s++) {
        for (let i = 0; i < n; i++) {
            om[i] += (-k * Math.sin(th[i]) - c.damp * om[i]) * h;
            th[i] += om[i] * h;
            pre[i] = Math.abs(om[i]);
        }
        for (let pass = 0; pass < 2 * n; pass++) {
            let any = false;
            for (let i = 0; i < n - 1; i++) {
                if (th[i] < th[i + 1] - 1e-7 || om[i] - om[i + 1] <= 1e-7) continue;
                const a = om[i], b = om[i + 1];
                om[i] = ((1 - c.e) * a + (1 + c.e) * b) / 2;
                om[i + 1] = ((1 + c.e) * a + (1 - c.e) * b) / 2;
                onHit?.(i, a - b);
                any = true;
            }
            if (!any) break;
        }
        for (let pass = 0; pass < n; pass++) {          // nüfuzu düzəlt: gələn kürə dayananın yanına qayıdır
            let any = false;
            for (let i = 0; i < n - 1; i++) {
                if (th[i] <= th[i + 1]) continue;
                if (pre[i] >= pre[i + 1]) th[i] = th[i + 1]; else th[i + 1] = th[i];
                any = true;
            }
            if (!any) break;
        }
        c.t += h;
    }
}

export function cradleEnergy(c) {
    let E = 0;
    for (let i = 0; i < c.n; i++) E += 0.5 * c.m * (c.L * c.om[i]) ** 2 + c.m * G * c.L * (1 - Math.cos(c.th[i]));
    return E;
}

// ── 2D bilyard (iki şayba) ──────────────────────────────────────────────────
/** İki dairənin toqquşma anı (xətti hərəkət) — t ∈ [0, dt] və ya null. */
export function puckToi(a, b, dt) {
    const dx = b.x - a.x, dy = b.y - a.y, dvx = b.vx - a.vx, dvy = b.vy - a.vy, R = a.r + b.r;
    const A = dvx * dvx + dvy * dvy, B = 2 * (dx * dvx + dy * dvy), C = dx * dx + dy * dy - R * R;
    if (B >= 0 || A < 1e-12) return null;              // uzaqlaşırlar
    if (C <= 0) return 0;
    const D = B * B - 4 * A * C;
    if (D < 0) return null;
    const t = (-B - Math.sqrt(D)) / (2 * A);
    return t >= 0 && t <= dt ? t : null;
}

/** Mərkəzlər xətti boyunca impuls mübadiləsi; qaytarır {J, lost, nx, ny, x, y}. */
export function puckCollide(a, b, e) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-9, nx = dx / d, ny = dy / d;
    const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (rel <= 0) return null;
    const mu = (a.m * b.m) / (a.m + b.m), J = (1 + e) * mu * rel;
    const E0 = ke(a.m, Math.hypot(a.vx, a.vy)) + ke(b.m, Math.hypot(b.vx, b.vy));
    a.vx -= (J / a.m) * nx; a.vy -= (J / a.m) * ny;
    b.vx += (J / b.m) * nx; b.vy += (J / b.m) * ny;
    const E1 = ke(a.m, Math.hypot(a.vx, a.vy)) + ke(b.m, Math.hypot(b.vx, b.vy));
    return {J, lost: E0 - E1, nx, ny, x: a.x + nx * a.r, y: a.y + ny * a.r};
}

/** Stol [0,W]×[0,H] (m), elastik bortlar. Hadisələr: {type:"hit",…} | {type:"wall", x, y, v}. */
export function pucksStep(pucks, W, H, e, dt, events = []) {
    let left = dt, guard = 0;
    while (left > 1e-9 && guard++ < 60) {
        let tMin = left, what = null;
        const t0 = pucks.length > 1 ? puckToi(pucks[0], pucks[1], left) : null;
        if (t0 != null && t0 < tMin) { tMin = t0; what = {pair: true}; }
        for (const p of pucks) {
            const cand = [
                p.vx < 0 ? [(p.x - p.r) / -p.vx, "x"] : p.vx > 0 ? [(W - p.r - p.x) / p.vx, "x"] : null,
                p.vy < 0 ? [(p.y - p.r) / -p.vy, "y"] : p.vy > 0 ? [(H - p.r - p.y) / p.vy, "y"] : null,
            ];
            for (const c of cand) if (c && c[0] < tMin) { tMin = Math.max(0, c[0]); what = {wall: p, axis: c[1]}; }
        }
        for (const p of pucks) { p.x += p.vx * tMin; p.y += p.vy * tMin; }
        left -= tMin;
        if (!what) break;
        if (what.pair) {
            const [a, b] = pucks, before = {ax: a.vx, ay: a.vy, bx: b.vx, by: b.vy};
            const r = puckCollide(a, b, e);
            if (r) events.push({type: "hit", ...r, before, after: {ax: a.vx, ay: a.vy, bx: b.vx, by: b.vy}});
        } else {
            const p = what.wall;
            events.push({type: "wall", x: p.x, y: p.y, v: Math.hypot(p.vx, p.vy), axis: what.axis, p});
            if (what.axis === "x") p.vx = -p.vx; else p.vy = -p.vy;
        }
    }
    return events;
}
