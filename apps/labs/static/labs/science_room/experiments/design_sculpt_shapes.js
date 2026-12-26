// Heykəl düzəltmə · formalar: kürə, büst özəyi, vaza, qoç heykəli özəyi və hədəf nümunələri (büst, amfora gövdəsi, qoç).
// Büst və qoç məsafə funksiyası (SDF) ilə yazılıb: seyrək ikosfera səthə «büzülür», sonra hər səviyyədə sıxlaşdırılır.
// DİQQƏT: saxlanmış işlər başlanğıc formadan FƏRQ kimi yazılır — formanın riyaziyyatı dəyişərsə SHAPE_V artırılmalıdır.
import {topo, createClay} from "./design_sculpt_mesh.js";
export const SHAPE_V = 1;
export const STARTS = {sphere: "Kürə", bust: "Büst özəyi", vase: "Vaza", ram: "Qoç özəyi"};
export const TARGETS = {none: "Yoxdur", amphora: "Amfora gövdəsi", bust: "Büst", ram: "Qoç heykəli"};

const len = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c), smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, cx, cy, cz, a, b, c) => { x -= cx; y -= cy; z -= cz; const k0 = len(x / a, y / b, z / c), k1 = len(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
/** Uclarının radiusu fərqli kapsul. */
const cap = (x, y, z, ax, ay, az, bx, by, bz, r1, r2) => { const ux = bx - ax, uy = by - ay, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz))); return len(x - ax - ux * t, y - ay - uy * t, z - az - uz * t) - r1 - (r2 - r1) * t; };
const box = (x, y, z, cx, cy, cz, a, b, c, r) => { const qx = Math.abs(x - cx) - a + r, qy = Math.abs(y - cy) - b + r, qz = Math.abs(z - cz) - c + r; return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r; };

/** Büst. D = 0 — kobud özək (əsas müstəvilər), D = 1 — işlənmiş nümunə. */
function bustSdf(D) {
    return (x, y, z) => {
        x = Math.abs(x);
        // döş, çiyinlər, altlıq
        let d = ell(x, y, z, 0, 0.6, -0.02, 0.7, 0.36, 0.34);
        d = smin(d, cap(x, y, z, 0.12, 0.92, -0.1, 0.6, 0.74, -0.07, 0.15, 0.2), 0.2);
        d = smin(d, ell(x, y, z, 0.24, 0.6, 0.18, 0.26, 0.17, 0.15), 0.12);
        d = smin(d, cap(x, y, z, 0, 0.1, 0, 0, 0.45, 0, 0.33, 0.4), 0.2);
        d = smin(d, box(x, y, z, 0, -0.1, 0, 0.46, 0.25, 0.4, 0.05), 0.05);
        d = smin(d, cap(x, y, z, 0.04, 0.82, 0.24, 0.42, 0.87, 0.12, 0.04, 0.05), 0.12);
        // boyun
        d = smin(d, cap(x, y, z, 0, 0.8, -0.08, 0, 1.34, -0.02, D ? 0.235 : 0.265, D ? 0.2 : 0.24), 0.2);
        d = smin(d, cap(x, y, z, 0.05, 0.9, 0.2, 0.25, 1.42, -0.08, 0.045, 0.06), 0.07);
        // kəllə, üz, çənə
        let h = ell(x, y, z, 0, 1.86, -0.08, 0.375, 0.42, 0.46);
        h = smin(h, ell(x, y, z, 0, 1.62, 0.1, 0.295, 0.4, 0.33), 0.1);
        h = smin(h, cap(x, y, z, 0.25, 1.46, 0, 0.05, 1.3, 0.3, 0.08, 0.085), 0.16);
        h = smin(h, ell(x, y, z, 0.2, 1.62, 0.26, 0.1, 0.09, 0.1), 0.15);
        // göz yuvası, qaş, burun, dodaq
        h = smax(h, -ell(x, y, z, 0.145, 1.715, 0.47, 0.115, 0.075, 0.1), 0.05);
        h = smin(h, cap(x, y, z, 0.05, 1.795, 0.42, 0.25, 1.79, 0.3, 0.04, 0.035), 0.06);
        h = smin(h, cap(x, y, z, 0, 1.78, 0.42, 0, 1.575, 0.53, 0.035, 0.055), 0.05);
        h = smin(h, ell(x, y, z, 0.05, 1.56, 0.46, 0.045, 0.036, 0.055), 0.03);
        h = smin(h, ell(x, y, z, 0, 1.46, 0.4, 0.12, 0.05, 0.07), 0.05);
        h = smin(h, ell(x, y, z, 0.395, 1.65, -0.04, 0.045, 0.115, 0.075), 0.04);
        if (!D) h -= 0.018;                                  // özək bir az artıqdır: yonmağa material qalsın
        else {
            h = smin(h, ell(x, y, z, 0.142, 1.712, 0.335, 0.075, 0.05, 0.07), 0.015);
            h = smax(h, -cap(x, y, z, 0, 1.458, 0.485, 0.11, 1.452, 0.43, 0.007, 0.004), 0.02);
            h = smax(h, -ell(x, y, z, 0.43, 1.655, -0.02, 0.025, 0.07, 0.035), 0.02);
        }
        // saç kütləsi
        let hair = ell(x, y, z, 0, 1.92, -0.13, 0.425, 0.42, 0.485);
        hair = smax(hair, 0.62 * (z - 0.2) - 0.78 * (y - 1.93) * 0.9, 0.06);
        hair -= (0.008 + 0.012 * D) * Math.sin(z * 24 + Math.sin(y * 9) * 1.6) * Math.sin(y * 17 + x * 9);
        if (D) hair = smin(hair, ell(x, y, z, 0, 1.78, -0.64, 0.17, 0.17, 0.15), 0.06);   // arxada yığılmış saç
        h = smin(h, hair, 0.025);
        return smin(d, h, 0.07);
    };
}
/** Qoç: Azərbaycanın daş qoç heykəlləri kimi yığcam gövdə, ayaqlar arasında bütöv daş, yanlarda burulmuş buynuz. */
function ramSdf(D) {
    const horn = [];
    for (let i = 0; i <= 13; i++) { const t = i / 13, a = 1.9 + t * 6.6, r = 0.29 - 0.2 * t; horn.push([0.17 + 0.17 * Math.min(1, t * 2.2), 1.56 + Math.sin(a) * r, 0.9 + Math.cos(a) * r, 0.1 - 0.05 * t]); }
    return (x, y, z) => {
        x = Math.abs(x); z = z / 0.9 + 0.12;
        let d = box(x, y, z, 0, 0.98, -0.12, 0.4, 0.36, 0.98, 0.3);
        d = smin(d, box(x, y, z, 0, 0.42, -0.12, 0.27, 0.6, 0.9, 0.1), 0.1);
        d = smin(d, box(x, y, z, 0.26, 0.42, 0.56, 0.15, 0.5, 0.19, 0.1), 0.07);
        d = smin(d, box(x, y, z, 0.26, 0.42, -0.82, 0.15, 0.5, 0.21, 0.1), 0.07);
        d = smin(d, ell(x, y, z, 0.2, 0.88, -0.78, 0.24, 0.36, 0.3), 0.12);
        d = smin(d, cap(x, y, z, 0, 1.1, 0.55, 0, 1.55, 0.86, 0.36, 0.25), 0.2);
        d = smin(d, cap(x, y, z, 0, 1.63, 0.92, 0, 1.33, 1.28, 0.21, 0.125), 0.2);
        d = smin(d, ell(x, y, z, 0, 0.95, -1.08, 0.2, 0.3, 0.12), 0.08);
        d = smin(d, box(x, y, z, 0, -0.1, -0.12, 0.5, 0.23, 1.1, 0.1), 0.05);
        let h = 9; for (let i = 0; i < 13; i++) { const a = horn[i], b = horn[i + 1]; h = Math.min(h, cap(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3])); }
        if (D) h -= 0.008 * Math.sin(Math.atan2(y - 1.56, z - 0.9) * 26);
        d = smin(d, h, D ? 0.03 : 0.07);
        if (D) d = smin(d, ell(x, y, z, 0.13, 1.6, 1.12, 0.045, 0.035, 0.05), 0.02);
        return (D ? d : d - 0.02) * 0.9;
    };
}

/** Bir addım: qonşuların ortasına çəkil (N verilibsə — yalnız səth boyunca, yoxsa kənarlar «kəsilir»), sonra səthə proyeksiya et. */
function wrapStep(T, p, q, N, slide, sdf, amount) {
    const e = 0.004;
    for (let v = 0, o = 0; v < T.n; v++, o += 3) {
        let x = 0, y = 0, z = 0; const s = T.no[v], m = T.no[v + 1];
        for (let j = s; j < m; j++) { const k = T.nb[j] * 3; x += p[k]; y += p[k + 1]; z += p[k + 2]; }
        const k = 1 / (m - s); x = (x * k - p[o]) * amount; y = (y * k - p[o + 1]) * amount; z = (z * k - p[o + 2]) * amount;
        if (slide) { const t = x * N[o] + y * N[o + 1] + z * N[o + 2]; x -= t * N[o]; y -= t * N[o + 1]; z -= t * N[o + 2]; }
        x += p[o]; y += p[o + 1]; z += p[o + 2];
        const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e);
        let gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d; const g = len(gx, gy, gz) || 1, dist = Math.max(-0.12, Math.min(0.12, (a + b + c + d) / 4));
        gx /= g; gy /= g; gz /= g; N[o] = gx; N[o + 1] = gy; N[o + 2] = gz; q[o] = x - gx * dist; q[o + 1] = y - gy * dist; q[o + 2] = z - gz * dist;
    }
}
/** Sol və sağ yarım hesablama xətası ilə ayrılmasın: hər təpə güzgü cütü ilə ortalanır. */
function even(T, p) {
    for (let v = 0; v < T.n; v++) {
        const m = T.mirror[v]; if (m < v) continue; const a = v * 3, b = m * 3, x = (p[a] - p[b]) / 2, y = (p[a + 1] + p[b + 1]) / 2, z = (p[a + 2] + p[b + 2]) / 2;
        p[a] = x; p[b] = -x; p[a + 1] = p[b + 1] = y; p[a + 2] = p[b + 2] = z;
    }
}
function wrap(level, sdf, init) {
    const low = Math.min(3, level); let T = topo(low), p = new Float64Array(T.n * 3), q;
    for (let v = 0; v < T.n; v++) p.set(init(T.dir[v * 3], T.dir[v * 3 + 1], T.dir[v * 3 + 2]), v * 3);
    for (let l = low; ; l++) {
        q = new Float64Array(p.length); const steps = [120, 40, 14, 4][l - low], N = new Float64Array(p.length), free = l === low ? 40 : 1;   // əvvəl sərbəst, sonra səth boyunca
        for (let i = 0; i < steps; i++) { wrapStep(T, p, q, N, i >= free, sdf, i === steps - 1 || (l > low && !i) ? 0 : 0.6); [p, q] = [q, p]; even(T, p); }
        if (l === level) break;
        const U = topo(l + 1), up = new Float64Array(U.n * 3); up.set(p);
        for (let e = 0; e < T.ne; e++) for (let c = 0; c < 3; c++) up[(T.n + e) * 3 + c] = (p[T.ea[e] * 3 + c] + p[T.eb[e] * 3 + c]) / 2;
        T = U; p = up;
    }
    return p;
}
/** Fırlanma səthi: [r, y] nöqtələri alt qütbdən üst qütbə (vazada — ağızdan içəri), Katmull–Rom əyrisi. */
export function lathe(level, pts) {
    const T = topo(level), fine = [], n = pts.length - 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < 16; j++) {
        const t = j / 16, P = k => pts[Math.max(0, Math.min(n, i + k))], f = c => { const a = P(-1)[c], b = P(0)[c], d = P(1)[c], e = P(2)[c]; return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); };
        fine.push([Math.max(0, f(0)), Math.max(0, f(1))]);
    }
    fine.push(pts[n]);
    const L = [0]; for (let i = 1; i < fine.length; i++) L.push(L[i - 1] + len(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
    const p = new Float64Array(T.n * 3), all = L[L.length - 1];
    for (let v = 0, o = 0; v < T.n; v++, o += 3) {
        const x = T.dir[o], y = T.dir[o + 1], z = T.dir[o + 2], h = len(x, z), s = Math.acos(Math.max(-1, Math.min(1, -y))) / Math.PI * all;
        let a = 0, b = L.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L[m] <= s) a = m; else b = m; }
        const t = (s - L[a]) / (L[b] - L[a] || 1), r = fine[a][0] + (fine[b][0] - fine[a][0]) * t;
        p[o] = h > 1e-9 ? x / h * r : 0; p[o + 1] = fine[a][1] + (fine[b][1] - fine[a][1]) * t; p[o + 2] = h > 1e-9 ? z / h * r : 0;
    }
    return p;
}
export const VASE = [[0, 0], [0.2, 0], [0.38, 0], [0.4, 0.06], [0.36, 0.14], [0.52, 0.4], [0.76, 0.85], [0.74, 1.25], [0.52, 1.6], [0.36, 1.82], [0.38, 2], [0.52, 2.14], [0.5, 2.18], [0.44, 2.15], [0.29, 1.98], [0.28, 1.82], [0.44, 1.56], [0.65, 1.22], [0.67, 0.86], [0.44, 0.44], [0.2, 0.24], [0, 0.2]];
export const AMPHORA = [[0, 0], [0.12, 0], [0.22, 0], [0.23, 0.07], [0.15, 0.15], [0.24, 0.36], [0.46, 0.78], [0.62, 1.25], [0.6, 1.62], [0.42, 1.92], [0.23, 2.1], [0.19, 2.3], [0.21, 2.5], [0.32, 2.64], [0.3, 2.7], [0.15, 2.7], [0, 2.7]];

// Əl ilə yoğrulmuş gilin kələ-kötürlüyü: toxumlu dəyər küyü; |x| götürülür ki, sol və sağ eyni olsun.
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
function noise(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k), m = (a, b, t) => a + (b - a) * t;
    return m(m(m(hash(i, j, k), hash(i + 1, j, k), u), m(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v), m(m(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), m(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w) * 2 - 1;
}
function lumps(level, p, amp) {
    const S = createClay(level, "", Float32Array.from(p));
    for (let o = 0; o < p.length; o += 3) {
        const a = Math.abs(p[o]) * 7, b = p[o + 1] * 7, c = p[o + 2] * 7, x = 0.36 * a + 0.48 * b - 0.8 * c + 40, y = 0.6 * b - 0.8 * a + 40, z = 0.48 * a + 0.64 * b + 0.6 * c + 40, h = amp * (noise(x, y, z) + 0.45 * noise(x * 2.1, y * 2.1, z * 2.1)) * Math.min(1, p[o + 1] / 0.1);
        for (let c = 0; c < 3; c++) p[o + c] += S.nor[o + c] * h;
    }
    return p;
}
/** Büst və qoç postamentin altında da davam edir: ora düşən təpələr düz alt üzə yığılır — alt kənar kəskin və dəqiq qalır. */
const flat = p => { for (let o = 0; o < p.length; o += 3) if (p[o + 1] < 0) { const k = Math.max(0, 1 + p[o + 1] / 0.36); p[o] *= k; p[o + 2] *= k; p[o + 1] = 0; } return p; };
const done = p => { const out = Float32Array.from(p); for (let o = 1; o < out.length; o += 3) if (out[o] < 0.004) out[o] = 0; return out; };
/** Forma öz ölçüsünün ortasına gətirilir ki, postamentin mərkəzində dursun. */
function centre(p) { let a = 9, b = -9; for (let o = 2; o < p.length; o += 3) { a = Math.min(a, p[o]); b = Math.max(b, p[o]); } for (let o = 2; o < p.length; o += 3) p[o] -= (a + b) / 2; return p; }

/** Qoç üçün ilkin zərf: dəyirmi qutu (altlığın küncləri itməsin). */
const block = (x, y, z) => { const k = 1 / (x ** 6 + y ** 6 + z ** 6) ** (1 / 6); return [x * k * 0.52, 0.72 + y * k * 1.02, z * k * 1.12]; };
export function startShape(kind, level) {
    if (kind === "vase") return done(lumps(level, lathe(level, VASE), 0.009));
    if (kind === "bust") return done(lumps(level, centre(flat(wrap(level, bustSdf(0), (x, y, z) => [x * 0.8, 1 + y * 1.3, z * 0.6]))), 0.0065));
    if (kind === "ram") return done(lumps(level, centre(flat(wrap(level, ramSdf(0), block))), 0.0075));
    return done(lumps(level, Float64Array.from(topo(level).dir, (v, i) => v * 0.95 + (i % 3 === 1 ? 0.9 : 0)), 0.016));
}
export function targetShape(kind, level) {
    if (kind === "bust") return done(centre(flat(wrap(level, bustSdf(1), (x, y, z) => [x * 0.8, 1 + y * 1.3, z * 0.6]))));
    if (kind === "ram") return done(centre(flat(wrap(level, ramSdf(1), block))));
    return done(lathe(level, AMPHORA));
}
