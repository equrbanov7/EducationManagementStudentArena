// Heykəl düzəltmə · ölçmələr: həcm, səth, kütlə mərkəzi, dayaq sahəsi, siluet, hamarlıq, simmetriya, tapşırıqlar
// və saxlama üçün sıxlaşdırma. TƏMİZ riyaziyyat — THREE və DOM yoxdur.
import {topo, TOP} from "./design_sculpt_mesh.js";
export const CM = 20;                                       // 1 vahid = 20 sm
/** Sıxlıqlar q/sm³ (orta qiymətlər; daş və ağacda növdən asılı dəyişir). */
export const MATERIALS = {
    clay: {label: "Gil", rho: 1.9, color: "#b5735a", note: "yaş gil"}, bronze: {label: "Bürünc", rho: 8.8, color: "#8a5f3a", note: "mis və qalay ərintisi"},
    marble: {label: "Mərmər", rho: 2.7, color: "#e9e6df", note: "kristallaşmış əhəng daşı"}, limestone: {label: "Əhəng daşı", rho: 2.3, color: "#cdb78d", note: "məsaməli daş"},
    wood: {label: "Qoz ağacı", rho: 0.65, color: "#7a5236", note: "quru ağac"},
};
export const NEED = {strokes: 5, changed: 10, sym: 98, iou: 88, reach: 12, tip: 12, smooth: 90, smoothVase: 80, keep: 85, mass: 5, name: 3, work: 8};
export const TASKS = [
    {id: "guzgu-forma", text: `«Güzgü» açıq olanda ən azı ${NEED.strokes} cizgi ilə iki tərəfli forma qur: səthin ${NEED.changed} %-i dəyişsin, simmetriya ${NEED.sym} %-dən az olmasın`},
    {id: "amfora-siluet", text: `Hədəf kimi «Amfora gövdəsi» seç və siluetlə ən azı ${NEED.iou} % üst-üstə düş (dulus çarxı kömək edir)`},
    {id: "agirliq-dayaq", text: `Formanı bir tərəfə digərindən ən azı ${NEED.reach} sm çox uzat, amma aşma bucağı ${NEED.tip}°-dən az olmasın`},
    {id: "hamar-seth", text: `Kələ-kötür özəyi hamarla: hamarlıq ən azı ${NEED.smooth} % (vazada ${NEED.smoothVase} %), həcmin isə ən azı ${NEED.keep} %-i qalsın`},
    {id: "kutle-proqnoz", text: `Gildən başqa material seç, həcm və sıxlıqdan kütləni hesabla və ±${NEED.mass} % dəqiqliklə yaz`},
    {id: "eser-lovhe", text: "Formanı dəyiş, əsərə ad ver və heykəl dayanıqlı olanda «Əsəri tamamla» düyməsini bas"},
];

/** Nöqtələrin qabarıq örtüyü (monoton zəncir). */
export function hull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = list => { const h = []; for (const q of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; };
    return [...half(p), ...half(p.reverse())];
}
/** Nöqtədən örtüyün ən yaxın kənarına məsafə; mənfi — nöqtə örtükdən kənardadır. */
export function margin(h, x, z) {
    if (h.length < 3) return -1; let inside = Infinity;
    for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length], dx = b[0] - a[0], dz = b[1] - a[1]; inside = Math.min(inside, (dx * (z - a[1]) - dz * (x - a[0])) / (Math.hypot(dx, dz) || 1)); }
    return inside;
}

/** Həcm və kütlə mərkəzi divergensiya teoremi ilə (tetraedrlərin cəmi) — qapalı şəbəkə üçün dəqiqdir. */
export function solid(pos, faces) {
    let V = 0, A = 0, X = 0, Y = 0, Z = 0;
    for (let f = 0; f < faces.length; f += 3) {
        const a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3, ax = pos[a], ay = pos[a + 1], az = pos[a + 2], bx = pos[b], by = pos[b + 1], bz = pos[b + 2], cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
        const v = (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6; V += v; X += v * (ax + bx + cx) / 4; Y += v * (ay + by + cy) / 4; Z += v * (az + bz + cz) / 4;
        const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az; A += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
    }
    const k = Math.abs(V) > 1e-9 ? 1 / V : 0; return {V, A, com: [X * k, Y * k, Z * k]};
}
const low = S => topo(Math.min(5, S.level));                // ölçü səviyyədən asılı olmasın deyə
/** Hamarlıq %: əyriliyin qonşular arasında dəyişməsi (kürədə 100). */
export function smoothness(S) {
    const T = low(S), p = S.pos, h = new Float64Array(T.n), L = new Float64Array(T.n);
    for (let v = 0; v < T.n; v++) {
        let x = 0, y = 0, z = 0, l = 0; const o = v * 3, s = T.no[v], e = T.no[v + 1];
        for (let j = s; j < e; j++) { const q = T.nb[j] * 3, a = p[q] - p[o], b = p[q + 1] - p[o + 1], c = p[q + 2] - p[o + 2]; x += a; y += b; z += c; l += a * a + b * b + c * c; }
        h[v] = 2 * (x * S.nor[o] + y * S.nor[o + 1] + z * S.nor[o + 2]) / (l || 1); L[v] = l / (e - s);
    }
    let sum = 0, w = 0;
    for (let v = 0; v < T.n; v++) {
        if (p[v * 3 + 1] < 0.05) continue;                   // postamentə toxunan alt kənar sayılmır
        let a = 0; const s = T.no[v], e = T.no[v + 1]; for (let j = s; j < e; j++) a += h[T.nb[j]];
        sum += Math.min(30, Math.abs(h[v] - a / (e - s))) * L[v]; w += L[v];
    }
    return 100 * Math.exp(-0.3 * sum / (w || 1));
}
/** Simmetriya %: güzgü cütü 2 mm-dən yaxın olan təpələrin payı. */
export function symmetry(S) {
    const T = S.T, p = S.pos; let ok = 0;
    for (let v = 0; v < T.n; v++) { const a = v * 3, b = T.mirror[v] * 3; if (Math.hypot(p[a] + p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) < 0.01) ok++; }
    return 100 * ok / T.n;
}
/** Başlanğıcdan 6 mm-dən çox uzaqlaşmış təpələrin payı, %. */
export function changed(S) {
    const p = S.pos, s = S.start; let k = 0; for (let o = 0; o < p.length; o += 3) if (Math.hypot(p[o] - s[o], p[o + 1] - s[o + 1], p[o + 2] - s[o + 2]) > 0.03) k++;
    return 300 * k / p.length;
}
export function measure(S) {
    const {V, A, com} = solid(S.pos, S.T.faces), p = S.pos, foot = []; let top = 0, x0 = 9, x1 = -9, z0 = 9, z1 = -9;
    for (let o = 0; o < p.length; o += 3) { const x = p[o], y = p[o + 1], z = p[o + 2]; if (y > top) top = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y < 0.02) foot.push([x, z]); }
    const base = hull(foot), m = margin(base, com[0], com[2]), tip = Math.atan2(m, Math.max(0.05, com[1])) * 180 / Math.PI;
    return {V, A, com, base, litres: V * CM ** 3 / 1000, height: top * CM, width: (x1 - x0) * CM, depth: (z1 - z0) * CM, tip, stable: tip > 0, reach: Math.max(Math.abs(x0 + x1), Math.abs(z0 + z1)) * CM};
}
/** Bütöv kütlə, kq; hollow — divarı 5 mm olan boş tökmənin təxmini kütləsi. */
export const mass = (m, mat) => m.litres * MATERIALS[mat].rho;
export const hollow = (m, mat) => Math.min(mass(m, mat), m.A * CM * CM * 0.5 * MATERIALS[mat].rho / 1000);

// ── siluet ───────────────────────────────────────────────────────────────
export const SIL = {w: 118, h: 104, cell: 0.03};
/** Paralel proyeksiya: axis 0 — öndən (x, y), 2 — yandan (z, y). */
export function silhouette(pos, faces, axis) {
    const {w, h, cell} = SIL, out = new Uint8Array(w * h), half = w / 2;
    for (let f = 0; f < faces.length; f += 3) {
        const a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
        const ax = pos[a + axis] / cell + half, ay = pos[a + 1] / cell, bx = pos[b + axis] / cell + half, by = pos[b + 1] / cell, cx = pos[c + axis] / cell + half, cy = pos[c + 1] / cell, area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9) continue; const s = area > 0 ? 1 : -1;
        const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), j1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = i + 0.5, y = j + 0.5; if (((bx - ax) * (y - ay) - (by - ay) * (x - ax)) * s >= 0 && ((cx - bx) * (y - by) - (cy - by) * (x - bx)) * s >= 0 && ((ax - cx) * (y - cy) - (ay - cy) * (x - cx)) * s >= 0) out[j * w + i] = 1; }
    }
    return out;
}
export const views = (S, pos = S.pos) => { const F = low(S).faces; return [silhouette(pos, F, 0), silhouette(pos, F, 2)]; };
/** Üst-üstə düşmə: ortaq sahə / birgə sahə (Jakkar), iki görünüşün ortası, %. */
export function overlap(a, b) {
    let s = 0; for (let k = 0; k < a.length; k++) { let i = 0, u = 0; for (let q = 0; q < a[k].length; q++) { i += a[k][q] & b[k][q]; u += a[k][q] | b[k][q]; } s += u ? i / u : 0; }
    return 100 * s / a.length;
}

// ── tapşırıqlar ──────────────────────────────────────────────────────────
/** Səthin öz vəziyyətindən asılı tapşırıqlar. iou — «amfora» hədəfi seçiləndə faiz, yoxsa null. */
export function judge(S, m, {iou = null, V0, smooth = smoothness(S), sym = symmetry(S), share = changed(S)}) {
    const out = [];
    if (S.mirrored >= NEED.strokes && share >= NEED.changed && sym >= NEED.sym) out.push("guzgu-forma");
    if (iou != null && iou >= NEED.iou) out.push("amfora-siluet");
    if (m.reach >= NEED.reach && m.tip >= NEED.tip) out.push("agirliq-dayaq");
    // Vazanın ağız kənarı özü əyrilikdir: ideal hamar vaza da təxminən 84 % verir.
    if (smooth >= (S.kind === "vase" ? NEED.smoothVase : NEED.smooth) && m.V >= V0 * NEED.keep / 100) out.push("hamar-seth");
    return out;
}
/** Kütlə proqnozu → {ok, ratio, why}. Düz cavab özü deyilmir, yalnız istiqamət. */
export function guess(text, m, mat) {
    const v = parseFloat(String(text).replace(/\s/g, "").replace(",", "."));
    if (!(v > 0)) return {ok: false, why: "Kütləni kiloqramla, rəqəmlə yazın."};
    if (mat === "clay") return {ok: false, why: "Əvvəlcə gildən başqa material seçin."};
    const r = v / mass(m, mat); if (Math.abs(r - 1) <= NEED.mass / 100) return {ok: true, ratio: r};
    return {ok: false, ratio: r, why: `Proqnoz ${r > 1 ? "çoxdur" : "azdır"}. Kütlə (kq) = həcm (l) × sıxlıq (q/sm³).`};
}
export const cleanName = s => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 36);
/** Tamamlamağa mane olan səbəb və ya "" (hazırdır). */
export function finishBlock(name, share, m) {
    if (cleanName(name).length < NEED.name) return "Əvvəlcə əsərə ad verin (ən azı 3 hərf).";
    if (share < NEED.work) return `Forma hələ az dəyişib: ${Math.round(share)} %, lazımdır ${NEED.work} %.`;
    if (m.tip < 5) return "Heykəl dayanıqsızdır: kütlə mərkəzini dayağın üstünə gətirin.";
    return "";
}

// ── saxlama ──────────────────────────────────────────────────────────────
// Başlanğıc formadan fərq səviyyə-səviyyə yazılır: hər yeni təpə «kəpənək» şablonu ilə qonşulardan proqnozlaşdırılır,
// yalnız qalıq kvantlanıb adaptiv ikilik arifmetik kodla sıxılır. Həddi keçərsə, kvant addımı böyüdülür.
export const MAX_BYTES = 36000, STEP = 1 / 2048;            // 36 000 bayt → 48 000 simvol base64
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function toB64(a) { let s = ""; for (let i = 0; i < a.length; i += 3) { const v = (a[i] << 16) | ((a[i + 1] || 0) << 8) | (a[i + 2] || 0); s += B64[v >> 18] + B64[(v >> 12) & 63] + (i + 1 < a.length ? B64[(v >> 6) & 63] : "=") + (i + 2 < a.length ? B64[v & 63] : "="); } return s; }
export function fromB64(s) { const out = []; let v = 0, b = 0; for (const c of s) { const k = B64.indexOf(c); if (k < 0) break; v = ((v << 6) | k) & 0xffffff; b += 6; if (b >= 8) { b -= 8; out.push((v >> b) & 255); } } return Uint8Array.from(out); }
const contexts = () => new Uint16Array(8 * 3 * 64).fill(32768);
/** Ortaq kodlayıcı / açıcı: bit(ctx, b) kodlayanda b-ni yazır, açanda oxuyub qaytarır. */
function coder(input) {
    let lo = 0, hi = 0xffffffff, x = 0, at = 0; const out = [], P = contexts();
    if (input) for (let i = 0; i < 4; i++) x = ((x << 8) | (input[at++] || 0)) >>> 0;
    return {out, bit(c, b) {
        const r = hi - lo, p = P[c], mid = lo + Math.floor(r / 65536) * p + Math.floor((r % 65536) * p / 65536);
        if (input) b = x <= mid ? 1 : 0;
        if (b) { hi = mid; P[c] += (65535 - p) >> 5; } else { lo = mid + 1; P[c] -= p >> 5; if (P[c] < 32) P[c] = 32; }
        if (P[c] > 65500) P[c] = 65500;
        while (((lo ^ hi) & 0xff000000) === 0) { if (!input) out.push(hi >>> 24); else x = ((x << 8) | (input[at++] || 0)) >>> 0; lo = (lo << 8) >>> 0; hi = ((hi << 8) | 255) >>> 0; }
        return b;
    }, end() { for (let i = 0; i < 4; i++) { out.push(lo >>> 24); lo = (lo << 8) >>> 0; } return Uint8Array.from(out); }};
}
/** İşarəli tam ədəd: sıfır bayrağı, işarə, Exp-Golomb (uzunluq unar, sonra bitlər). near — qonşu qalıqların böyüklüyü (0…2). */
function number(C, base, near, v) {
    if (C.bit(base + near, v === 0 ? 1 : 0)) return 0;
    const neg = C.bit(base + 3, v < 0 ? 1 : 0), m = Math.abs(v); let k = 0;
    while (k < 20 && C.bit(base + 4 + near * 20 + k, (m >> (k + 1)) > 0 ? 1 : 0)) k++;
    let r = 1; for (let i = k - 1; i >= 0; i--) r = (r << 1) | C.bit(base + 63, (m >> i) & 1);
    return neg ? -r : r;
}
function walk(C, level, step, src) {
    const T = topo(level), D = new Float32Array(T.n * 3), mag = new Uint8Array(T.n);
    for (let l = 0; l <= level; l++) {
        const t = topo(l), from = l ? t.base : 0;
        for (let v = from; v < t.n; v++) {
            const s = l ? (v - from) * 8 : 0, q = t.st, a = l ? q[s] : 0, b = l ? q[s + 1] : 0; let near = l ? Math.min(2, mag[a] + mag[b]) : 2, big = 0;
            for (let c = 0; c < 3; c++) {
                const g = i => D[q[s + i] * 3 + c], guessed = l ? (g(0) + g(1)) / 2 + (g(2) + g(3)) / 8 - (g(4) + g(5) + g(6) + g(7)) / 16 : 0;
                const r = number(C, (l * 3 + c) * 64, near, src ? Math.max(-9e5, Math.min(9e5, Math.round((src[v * 3 + c] - guessed) / step))) : 0);
                D[v * 3 + c] = guessed + r * step; if (r) big = Math.max(big, Math.abs(r) > 2 ? 2 : 1); if (r) near = Math.max(near, 1);
            }
            mag[v] = big;
        }
    }
    return D;
}
/** → {l, q, d}; dəyişməyibsə d = "". */
export function encode(S, max = MAX_BYTES) {
    const src = new Float32Array(S.pos.length); let any = false; for (let i = 0; i < src.length; i++) { src[i] = S.pos[i] - S.start[i]; if (src[i]) any = true; }
    if (!any) return {l: S.level, q: 0, d: ""};
    for (let q = 0; ; q++) { const C = coder(null); walk(C, S.level, STEP * 1.6 ** q, src); const out = C.end(); if (out.length <= max || q > 14) return {l: S.level, q, d: toB64(out)}; }
}
/** Saxlanmış fərqi başlanğıc formanın üstünə qoyur → Float32Array və ya null (pozulmuş yazı). */
export function decode(e, start) {
    if (!e || !Number.isInteger(e.l) || e.l < 4 || e.l > 6 || typeof e.d !== "string" || !(e.q >= 0 && e.q <= 15)) return null;
    const out = Float32Array.from(start); if (!e.d) return out; if (out.length !== topo(e.l).n * 3) return null;
    const D = walk(coder(fromB64(e.d)), e.l, STEP * 1.6 ** e.q, null);
    for (let v = 0, o = 0; o < out.length; v++, o += 3) {
        for (let c = 0; c < 3; c++) { const x = out[o + c] + D[o + c]; if (!Number.isFinite(x) || Math.abs(x) > 4) return null; out[o + c] = x; }
        out[o + 1] = Math.max(0, Math.min(TOP, out[o + 1]));
    }
    return out;
}
