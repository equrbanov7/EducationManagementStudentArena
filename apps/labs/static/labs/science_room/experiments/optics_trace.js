// İşığın sınması · fizika modeli (2D şüa izləmə).
// Materiallar: Koşi düsturu n(λ) = A + B/λ² (λ mkm-lə) — dispersiya prizmada spektr verir.
// Hər səthdə: Snellius qanunu n₁·sin i = n₂·sin r (vektor şəklində), Frenel düsturları
// (qütbləşməmiş işıq: R = (Rs + Rp)/2, T = 1 − R), sin r > 1 olduqda tam daxili qayıdış (R = 1).
// Şüa budaqlanır (əks olunan + sınan), intensivlik I < 0,004 və ya dərinlik > 14 olduqda dayanır.
// Linzalar həqiqi sferik səthlərdir (sferik aberrasiya da görünür); fokus məsafəsi paraksial
// qalın linza düsturu ilə: 1/F = (m−1)[1/R₁ − 1/R₂ + (m−1)d/(m·R₁R₂)], m = n_linza/n_mühit.
// Xəyal (göstərici ox) nazik linza düsturu ilə: 1/d + 1/f = 1/F, Γ = −f/d. 10 piksel = 1 sm.

export const PX_PER_CM = 10;
export const MATERIALS = [
    {value: "air", label: "Hava", A: 1.000293, B: 0, tint: "#dbeafe"},
    {value: "water", label: "Su", A: 1.3242, B: 0.00309, tint: "#60a5fa"},
    {value: "glass", label: "Şüşə", A: 1.5046, B: 0.0042, tint: "#67e8f9"},
    {value: "flint", label: "Flint şüşə", A: 1.5814, B: 0.0124, tint: "#c4b5fd"},
    {value: "diamond", label: "Almaz", A: 2.378, B: 0.013, tint: "#f1f5f9"},
];
const MAT = Object.fromEntries(MATERIALS.map(m => [m.value, m]));
export const matOf = v => MAT[v] || MAT.glass;
export function nOf(mat, nm) { const m = matOf(mat), um = nm / 1000; return m.A + m.B / (um * um); }

export const TYPES = {
    rect: {label: "Düzbucaqlı lövhə", short: "Lövhə"},
    semi: {label: "Yarımdairəvi lövhə", short: "Yarımdairə"},
    prism: {label: "Üçbucaqlı prizma", short: "Prizma"},
    convex: {label: "Toplayıcı linza", short: "Toplayıcı linza"},
    concave: {label: "Səpici linza", short: "Səpici linza"},
    mirror: {label: "Müstəvi güzgü", short: "Güzgü"},
};
export const isLens = t => t === "convex" || t === "concave";

// ── həndəsə (yerli koordinatlar, mərkəz 0,0) ─────────────────────────────
const cache = new Map();
const seg = (ax, ay, bx, by, role) => ({k: "seg", ax, ay, bx, by, role});
const circ = (cx, cy, r, valid, role) => ({k: "circ", cx, cy, r, valid, role});

export function geom(el) {
    const R = el.R || 180;
    const key = el.type + ":" + (isLens(el.type) ? R : "");
    if (cache.has(key)) return cache.get(key);
    let g;
    switch (el.type) {
        case "rect": {
            const w = 220, h = 130, x = w / 2, y = h / 2;
            g = {
                surfaces: [seg(-x, -y, x, -y), seg(x, -y, x, y), seg(x, y, -x, y), seg(-x, y, -x, -y)],
                inside: (px, py) => Math.abs(px) < x && Math.abs(py) < y,
                box: [-x, -y, x, y],
                path: p => p.rect(-x, -y, w, h),
            };
            break;
        }
        case "semi": {
            const r = 110;
            g = {
                surfaces: [seg(0, -r, 0, r, "flat"), circ(0, 0, r, (px) => px <= 0.001)],
                inside: (px, py) => px < 0 && px * px + py * py < r * r,
                box: [-r, -r, 0, r], r,
                path: p => { p.moveTo(0, -r); p.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, true); p.closePath(); },
            };
            break;
        }
        case "prism": {
            const s = 170, h = s * Math.sqrt(3) / 2;
            const A = [0, -2 * h / 3], B = [s / 2, h / 3], C = [-s / 2, h / 3];
            const side = (p, a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
            g = {
                surfaces: [seg(...A, ...B), seg(...B, ...C), seg(...C, ...A)],
                inside: (px, py) => { const p = [px, py]; return side(p, A, B) > 0 && side(p, B, C) > 0 && side(p, C, A) > 0; },
                box: [-s / 2, -2 * h / 3, s / 2, h / 3], verts: [A, B, C],
                path: p => { p.moveTo(...A); p.lineTo(...B); p.lineTo(...C); p.closePath(); },
            };
            break;
        }
        case "convex": {
            const a = Math.min(60, 0.55 * R), sag = R - Math.sqrt(R * R - a * a), e = 2, t = sag + e;
            const c1 = t - R, c2 = R - t;          // c1 — sağ səthin, c2 — sol səthin mərkəzi
            const al = Math.asin(a / R);
            g = {
                surfaces: [
                    circ(c2, 0, R, (px, py) => px < 0 && Math.abs(py) <= a),
                    circ(c1, 0, R, (px, py) => px > 0 && Math.abs(py) <= a),
                    seg(-e, -a, e, -a, "edge"), seg(e, a, -e, a, "edge"),
                ],
                inside: (px, py) => Math.abs(py) < a && (px - c1) ** 2 + py * py < R * R && (px - c2) ** 2 + py * py < R * R,
                box: [-t, -a, t, a], a, d: 2 * t,
                path: p => { p.arc(c2, 0, R, Math.PI + al, Math.PI - al, true); p.arc(c1, 0, R, al, -al, true); p.closePath(); },
            };
            break;
        }
        case "concave": {
            const a = Math.min(60, 0.55 * R), sag = R - Math.sqrt(R * R - a * a), hc = 3, he = hc + sag;
            const cl = -hc - R, cr = hc + R, al = Math.asin(a / R);
            g = {
                surfaces: [
                    circ(cl, 0, R, (px, py) => px > cl && Math.abs(py) <= a),
                    circ(cr, 0, R, (px, py) => px < cr && Math.abs(py) <= a),
                    seg(-he, -a, he, -a, "edge"), seg(he, a, -he, a, "edge"),
                ],
                inside: (px, py) => Math.abs(py) < a && Math.abs(px) < he && (px - cl) ** 2 + py * py > R * R && (px - cr) ** 2 + py * py > R * R,
                box: [-he, -a, he, a], a, d: 2 * hc,
                path: p => { p.moveTo(-he, -a); p.lineTo(he, -a); p.arc(cr, 0, R, Math.PI + al, Math.PI - al, true); p.lineTo(-he, a); p.arc(cl, 0, R, al, -al, true); p.closePath(); },
            };
            break;
        }
        default: { // mirror — ön üz (−x) əks etdirir, arxa üz udur
            const L = 90, th = 4;
            g = {
                surfaces: [seg(-th, L, -th, -L, "mirror"), seg(th, -L, th, L, "absorb"), seg(-th, -L, th, -L, "absorb"), seg(th, L, -th, L, "absorb")],
                inside: () => false, mirror: true,
                box: [-th, -L, th, L], L,
                path: p => p.rect(-th, -L, 2 * th, 2 * L),
            };
        }
    }
    const p2 = new Path2D(); g.path(p2); g.p2 = p2;
    cache.set(key, g);
    return g;
}

// ── koordinat çevirmələri ───────────────────────────────────────────────
export function toLocal(el, x, y) {
    const c = Math.cos(el.rot), s = Math.sin(el.rot), dx = x - el.x, dy = y - el.y;
    return [c * dx + s * dy, -s * dx + c * dy];
}
export function toWorld(el, lx, ly) {
    const c = Math.cos(el.rot), s = Math.sin(el.rot);
    return [el.x + c * lx - s * ly, el.y + s * lx + c * ly];
}
const rotDir = (el, dx, dy, inv) => {
    const c = Math.cos(el.rot), s = inv ? -Math.sin(el.rot) : Math.sin(el.rot);
    return [c * dx - s * dy, s * dx + c * dy];
};

// ── kəsişmə ──────────────────────────────────────────────────────────────
const EPS = 1e-6;
function hitSurface(sf, ox, oy, dx, dy) {
    if (sf.k === "seg") {
        const ex = sf.bx - sf.ax, ey = sf.by - sf.ay;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) return null;
        const wx = sf.ax - ox, wy = sf.ay - oy;
        const t = (wx * ey - wy * ex) / den, u = (wx * dy - wy * dx) / den;
        if (t <= EPS || u < 0 || u > 1) return null;
        const len = Math.hypot(ex, ey);
        return {t, nx: ey / len, ny: -ex / len};
    }
    const fx = ox - sf.cx, fy = oy - sf.cy;
    const b = fx * dx + fy * dy, c = fx * fx + fy * fy - sf.r * sf.r;
    const disc = b * b - c;
    if (disc < 0) return null;
    const sq = Math.sqrt(disc);
    for (const t of [-b - sq, -b + sq]) {
        if (t <= EPS) continue;
        const px = ox + dx * t, py = oy + dy * t;
        if (sf.valid && !sf.valid(px, py)) continue;
        return {t, nx: (px - sf.cx) / sf.r, ny: (py - sf.cy) / sf.r};
    }
    return null;
}

export function nearestHit(elements, ox, oy, dx, dy) {
    let best = null;
    for (const el of elements) {
        const g = geom(el);
        const [lx, ly] = toLocal(el, ox, oy);
        const [ldx, ldy] = rotDir(el, dx, dy, true);
        g.surfaces.forEach((sf, si) => {
            const h = hitSurface(sf, lx, ly, ldx, ldy);
            if (h && (!best || h.t < best.t)) {
                const [nx, ny] = rotDir(el, h.nx, h.ny, false);
                best = {t: h.t, el, si, sf, nx, ny};
            }
        });
    }
    return best;
}

/** Masa kənarına qədər məsafə (şüa heç nəyə dəymirsə). */
function toBounds(b, ox, oy, dx, dy) {
    let t = 4000;
    if (dx > 1e-9) t = Math.min(t, (b.x1 - ox) / dx); else if (dx < -1e-9) t = Math.min(t, (b.x0 - ox) / dx);
    if (dy > 1e-9) t = Math.min(t, (b.y1 - oy) / dy); else if (dy < -1e-9) t = Math.min(t, (b.y0 - oy) / dy);
    return Math.max(0, t);
}

export function fresnel(n1, n2, cosi) {
    const s2 = (n1 / n2) ** 2 * (1 - cosi * cosi);
    if (s2 >= 1) return {R: 1, cost: 0, tir: true};
    const cost = Math.sqrt(1 - s2);
    const rs = (n1 * cosi - n2 * cost) / (n1 * cosi + n2 * cost);
    const rp = (n2 * cosi - n1 * cost) / (n2 * cosi + n1 * cost);
    return {R: (rs * rs + rp * rp) / 2, cost, tir: false};
}

/**
 * Bir şüanı (və bütün budaqlarını) izləyir.
 * scene: {elements, ambient, bounds}; ray: {x, y, dx, dy, nm, I}
 * out.segs-ə {x1,y1,x2,y2,I,nm,tag, n (parçanın mühiti), opl (mənbədən optik yol Σn·l), edge (masanın
 * kənarında bitir)} əlavə edir; əsas yolun (sınan, yoxdursa əks olunan) hadisələrini qaytarır.
 */
export function traceRay(scene, ray, out, tag = 0) {
    const events = [];
    const inEl = scene.elements.find(el => geom(el).inside(...toLocal(el, ray.x, ray.y)));
    const stack = [{...ray, depth: 0, primary: true, n: nOf(inEl ? inEl.mat : scene.ambient, ray.nm), opl: 0}];
    let budget = 90;
    while (stack.length && budget-- > 0) {
        const r = stack.pop();
        const h = nearestHit(scene.elements, r.x, r.y, r.dx, r.dy);
        const tEnd = h ? h.t : toBounds(scene.bounds, r.x, r.y, r.dx, r.dy);
        const px = r.x + r.dx * tEnd, py = r.y + r.dy * tEnd;
        out.segs.push({x1: r.x, y1: r.y, x2: px, y2: py, I: r.I, nm: r.nm, tag, n: r.n, opl: r.opl, edge: !h});
        if (!h) continue;
        const opl = r.opl + tEnd * r.n;
        out.spots.push({x: px, y: py, I: r.I, nm: r.nm});
        if (r.depth >= 14) continue;
        const role = h.sf.role;
        let nx = h.nx, ny = h.ny;
        let cosi = -(r.dx * nx + r.dy * ny);
        if (cosi < 0) { nx = -nx; ny = -ny; cosi = -cosi; }
        cosi = Math.min(1, cosi);
        const rdx = r.dx + 2 * cosi * nx, rdy = r.dy + 2 * cosi * ny;
        const iAng = Math.acos(cosi);
        if (role === "absorb") {
            if (r.primary) events.push({el: h.el, si: h.si, x: px, y: py, nx, ny, dx: r.dx, dy: r.dy, i: iAng, absorbed: true});
            continue;
        }
        if (role === "mirror") {
            const I = r.I * 0.92;
            if (r.primary) events.push({el: h.el, si: h.si, x: px, y: py, nx, ny, dx: r.dx, dy: r.dy, i: iAng, mirror: true, r: iAng, R: 0.92, odx: rdx, ody: rdy});
            if (I > 0.004) stack.push({x: px + rdx * 0.05, y: py + rdy * 0.05, dx: rdx, dy: rdy, nm: r.nm, I, depth: r.depth + 1, primary: r.primary, n: r.n, opl});
            continue;
        }
        const [ax, ay] = toLocal(h.el, px + r.dx * 0.3, py + r.dy * 0.3);
        const entering = geom(h.el).inside(ax, ay);
        const nIn = nOf(h.el.mat, r.nm), nAmb = nOf(scene.ambient, r.nm);
        const n1 = entering ? nAmb : nIn, n2 = entering ? nIn : nAmb;
        const f = fresnel(n1, n2, cosi);
        let tdx = 0, tdy = 0;
        if (!f.tir) {
            const eta = n1 / n2, k = eta * cosi - f.cost;
            tdx = eta * r.dx + k * nx; tdy = eta * r.dy + k * ny;
            const L = Math.hypot(tdx, tdy); tdx /= L; tdy /= L;
        }
        if (r.primary) {
            events.push({
                el: h.el, si: h.si, x: px, y: py, nx, ny, dx: r.dx, dy: r.dy, n1, n2, entering,
                i: iAng, r: f.tir ? null : Math.acos(Math.min(1, f.cost)), R: f.R, tir: f.tir,
                odx: f.tir ? rdx : tdx, ody: f.tir ? rdy : tdy,
            });
        }
        const IR = r.I * f.R, IT = r.I * (1 - f.R);
        if (IR > 0.004) stack.push({x: px + rdx * 0.05, y: py + rdy * 0.05, dx: rdx, dy: rdy, nm: r.nm, I: IR, depth: r.depth + 1, primary: r.primary && f.tir, n: n1, opl});
        if (!f.tir && IT > 0.004) stack.push({x: px + tdx * 0.05, y: py + tdy * 0.05, dx: tdx, dy: tdy, nm: r.nm, I: IT, depth: r.depth + 1, primary: r.primary, n: n2, opl});
    }
    return events;
}

// ── linzalar ─────────────────────────────────────────────────────────────
/** Paraksial fokus məsafəsi (piksel). Toplayıcı > 0, səpici < 0. */
export function focal(el, ambient, nm = 589) {
    const g = geom(el), R = el.R, m = nOf(el.mat, nm) / nOf(ambient, nm), d = g.d;
    if (Math.abs(m - 1) < 1e-6) return Infinity;
    const inv = el.type === "convex"
        ? (m - 1) * (2 / R - (m - 1) * d / (m * R * R))
        : (m - 1) * (-2 / R - (m - 1) * d / (m * R * R));
    return Math.abs(inv) < 1e-9 ? Infinity : 1 / inv;
}

/** Nazik linza ilə nöqtənin xəyalı (dünya koordinatları). */
export function imagePoint(el, F, x, y) {
    const [lx, ly] = toLocal(el, x, y);
    const d = Math.abs(lx), side = Math.sign(lx) || -1;
    if (!Number.isFinite(F) || d < 1) return null;
    if (Math.abs(d - F) < 0.5) return {inf: true, d};
    const v = d * F / (d - F), m = -v / d;
    const [wx, wy] = toWorld(el, -side * v, ly * m);
    return {x: wx, y: wy, d, v, m};
}

/** Cisim oxunun xəyalı: {base, tip, real, d, f, m} və ya null. */
export function objectImage(lens, ambient, obj) {
    const F = focal(lens, ambient);
    const tip = imagePoint(lens, F, obj.x, obj.y - obj.h), base = imagePoint(lens, F, obj.x, obj.y);
    if (!tip || !base) return null;
    if (tip.inf || base.inf) return {inf: true, F, d: tip.d};
    return {F, tip, base, real: tip.v > 0, d: tip.d, f: tip.v, m: tip.m};
}

/** Cisim üçün ən uyğun linza: optik oxa yaxın və ən yaxın olan. */
export function lensFor(elements, obj) {
    let best = null, bestD = Infinity;
    for (const el of elements) {
        if (!isLens(el.type)) continue;
        const [lx, ly] = toLocal(el, obj.x, obj.y - obj.h / 2);
        if (Math.abs(ly) > 260 || Math.abs(lx) < 20) continue;
        if (Math.abs(lx) < bestD) { bestD = Math.abs(lx); best = el; }
    }
    return best;
}

/** sin r = k·sin i üçün koordinat başlanğıcından keçən ən kiçik kvadratlar meyli. */
export function slopeThroughOrigin(points) {
    let sxy = 0, sxx = 0;
    for (const [x, y] of points) { sxy += x * y; sxx += x * x; }
    return sxx > 0 ? sxy / sxx : NaN;
}
