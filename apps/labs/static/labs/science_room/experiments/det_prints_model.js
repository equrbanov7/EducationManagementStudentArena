// Barmaq izi: istiqamət sahəsindən (nüvə və delta nöqtələri) xətlərin böyüdülməsi, minusiyalar, xətt sayı, tutuşdurma.
// Üsul: Şerlok–Monro istiqamət sahəsi + yönlü süzgəcin təkrarı (SFinGe ideyası). DOM yoxdur, hər şey seed-dən alınır.
export function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const GW = 160, GH = 200, WAVE = 8;                                        // tor (piksel) və xətlərin aralığı
export const TOL = 5, TOL_A = 0.5, NEED = 8, MARKS = 10;                          // uyğunluq: yer (piksel), bucaq (rad); hədd; ən azı işarə
export const PATTERNS = [{id: "loop", name: "İlgək"}, {id: "whorl", name: "Burulğan"}, {id: "arch", name: "Qövs"}];
const PI = Math.PI, wrapA = a => { while (a > PI) a -= 2 * PI; while (a <= -PI) a += 2 * PI; return a; };
export const lineDiff = (a, b) => { let d = Math.abs(a - b) % PI; return d > PI / 2 ? PI - d : d; };

/** Nüvə və delta nöqtələri (tor koordinatları). side: ilgəyin deltası sağda (+1) və ya solda (−1). */
export function shape(type, r) {
    const j = v => (r() - 0.5) * v, cx = GW / 2;
    if (type === "arch") return {type, cores: [], deltas: [], h: 30 + j(8)};
    if (type === "loop") { const side = r() < 0.5 ? -1 : 1; return {type, side, cores: [{x: cx - side * 6 + j(6), y: 84 + j(8)}], deltas: [{x: cx + side * (39 + j(6)), y: 142 + j(8)}]}; }
    return {type, cores: [{x: cx + j(6), y: 74 + j(5)}, {x: cx + j(6), y: 98 + j(5)}], deltas: [{x: cx - 46 + j(6), y: 146 + j(6)}, {x: cx + 46 + j(6), y: 146 + j(6)}]};
}
/** Xəttin istiqaməti (rad, ekran koordinatlarında, y aşağı). Nüvə ətrafında +π, delta ətrafında −π dönür. */
export function angle(s, x, y) {
    if (s.type === "arch") { const u = (x - GW / 2) / 30, w = Math.exp(-(((y - 108) / 46) ** 2)); return Math.atan(2 * u * Math.exp(-u * u) * s.h / 30 * w * 1.5); }
    let a = 0; for (const c of s.cores) a += Math.atan2(y - c.y, x - c.x); for (const d of s.deltas) a -= Math.atan2(y - d.y, x - d.x); return a / 2;
}
const BINS = 24, KR = 6;
let kernels = null;
function kernel() {
    if (kernels) return kernels; kernels = [];
    for (let b = 0; b < BINS; b++) { const n = b * PI / BINS + PI / 2, k = new Float32Array((2 * KR + 1) ** 2); let s = 0, i = 0; for (let y = -KR; y <= KR; y++) for (let x = -KR; x <= KR; x++) { const v = Math.exp(-(x * x + y * y) / 15) * Math.cos(2 * PI / WAVE * (x * Math.cos(n) + y * Math.sin(n))); k[i++] = v; s += v; } const m = s / k.length; let e = 0; for (i = 0; i < k.length; i++) { k[i] -= m; e += Math.abs(k[i]); } for (i = 0; i < k.length; i++) k[i] /= e; kernels.push(k); }
    return kernels;
}
export const inFinger = (x, y) => ((x - GW / 2) / 76) ** 2 + ((y - 100) / 97) ** 2 < 1;
/** İz: {f: sahə (−1…1, müsbət = xətt), s, min: [minusiya]}. */
export function makePrint(seed, type) {
    const r = rng(seed), s = shape(type, r), K = kernel(), n = GW * GH; let f = new Float32Array(n), g = new Float32Array(n); const bin = new Uint8Array(n);
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const i = y * GW + x; f[i] = r() * 2 - 1; bin[i] = Math.round((((angle(s, x, y) % PI) + PI) % PI) / PI * BINS) % BINS; }
    for (let it = 0; it < 13; it++) {
        for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
            const i = y * GW + x; if (!inFinger(x, y)) { g[i] = 0; continue; }
            const k = K[bin[i]]; let v = 0; const y0 = Math.max(-KR, -y), y1 = Math.min(KR, GH - 1 - y), x0 = Math.max(-KR, -x), x1 = Math.min(KR, GW - 1 - x);
            for (let dy = y0; dy <= y1; dy++) { let p = (dy + KR) * (2 * KR + 1) + x0 + KR, q = i + dy * GW + x0; for (let dx = x0; dx <= x1; dx++) v += k[p++] * f[q++]; }
            g[i] = Math.max(-1, Math.min(1, v * 5));
        }
        [f, g] = [g, f];
    }
    return {seed, type, f, s, min: minutiae(f, s)};
}
export const at = (f, x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y); if (x0 < 0 || y0 < 0 || x0 >= GW - 1 || y0 >= GH - 1) return -1; const u = x - x0, v = y - y0, i = y0 * GW + x0; return (f[i] * (1 - u) + f[i + 1] * u) * (1 - v) + (f[i + GW] * (1 - u) + f[i + GW + 1] * u) * v; };

/** Zhang–Suen incəltməsi: xətlər bir piksellik skeletə enir. */
export function thin(b, W = GW, H = GH) {
    const N = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1]; let again = true;
    while (again) { again = false; for (const pass of [0, 1]) { const del = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!b[i]) continue; const p = N.map(o => b[i + o]), sum = p.reduce((a, c) => a + c, 0); if (sum < 2 || sum > 6) continue; let t = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) t++; if (t !== 1) continue; if (pass ? p[0] * p[2] * p[6] || p[0] * p[4] * p[6] : p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) continue; del.push(i); } if (del.length) { again = true; for (const i of del) b[i] = 0; } } }
    return b;
}
/** Kəsişmə ədədi: 1 — xəttin ucu, 3 — haça. Kənar və bir-birinə çox yaxın (saxta) nöqtələr atılır. */
function minutiae(f, s) {
    const b = new Uint8Array(GW * GH); for (let i = 0; i < b.length; i++) b[i] = f[i] > 0 ? 1 : 0; thin(b);
    const N = [-GW, -GW + 1, 1, GW + 1, GW, GW - 1, -1, -GW - 1], out = [];
    for (let y = 8; y < GH - 8; y++) for (let x = 8; x < GW - 8; x++) {
        const i = y * GW + x; if (!b[i] || ((x - GW / 2) / 66) ** 2 + ((y - 100) / 87) ** 2 > 1) continue; let c = 0; for (let k = 0; k < 8; k++) c += Math.abs(b[i + N[k]] - b[i + N[(k + 1) % 8]]); c /= 2;
        if (c !== 1 && c !== 3) continue; if ([...s.cores, ...s.deltas].some(q => Math.hypot(q.x - x, q.y - y) < 9)) continue; out.push({x, y, t: c === 1 ? "end" : "fork", a: angle(s, x, y)});
    }
    return out.filter((m, i) => !out.some((q, j) => j !== i && Math.hypot(q.x - m.x, q.y - m.y) < 7));
}
/** Nüvə ilə delta arasındakı düz xəttin kəsdiyi qabarıq xətlər. */
export function profile(f, a, b, n = 400) { return Array.from({length: n + 1}, (_, i) => at(f, a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)); }
export function ridgeCount(f, a, b) { let c = 0, on = false; for (const v of profile(f, a, b)) { if (!on && v > 0.12) { c++; on = true; } else if (on && v < -0.12) on = false; } return c; }

// ── iş: gizli iz bir şübhəlinin izinin dönmüş hissəsidir ───────────
const NAMES = ["Elşən K.", "Günel V.", "Tofiq A.", "Zəhra M.", "İlqar B.", "Röya S.", "Samir D.", "Jalə N."];
export const move = (p, t) => { const c = Math.cos(t.r), s = Math.sin(t.r), x = p.x - GW / 2, y = p.y - GH / 2; return {x: GW / 2 + x * c - y * s + t.x, y: GH / 2 + x * s + y * c + t.y}; };   // gizli iz → şübhəlinin izi
export const back = (p, t) => { const c = Math.cos(t.r), s = Math.sin(t.r), x = p.x - GW / 2 - t.x, y = p.y - GH / 2 - t.y; return {x: GW / 2 + x * c + y * s, y: GH / 2 - x * s + y * c}; };
export function caseInfo(seed) {
    const r = rng(seed * 7 + 3), main = r() < 0.6 ? "loop" : "whorl", other = main === "loop" ? "whorl" : "loop", types = [main, main, other, "arch"], order = [0, 1, 2, 3].map(i => [r(), i]).sort((a, b) => a[0] - b[0]).map(v => v[1]), names = NAMES.map(n => [r(), n]).sort((a, b) => a[0] - b[0]).map(v => v[1]).slice(0, 4);
    return {seed, types: order.map(i => types[i]), seeds: order.map(i => seed * 11 + i * 101 + 17), thief: order.indexOf(0), names, t: {r: (r() < 0.5 ? -1 : 1) * (0.14 + r() * 0.2), x: Math.round((r() - 0.5) * 14), y: Math.round((r() - 0.5) * 14)}, spot: Math.floor(r() * 4)};
}
export const suspect = (c, i) => makePrint(c.seeds[i], c.types[i]);
/** Səthdə qalan hissə: barmağın yalnız bir hissəsi toxunub (1 — aydın, 0 — heç nə). Koordinatlar şübhəlinin izində. */
export const mask = (x, y) => { const d = Math.sqrt(((x - 84) / 64) ** 2 + ((y - 104) / 74) ** 2), w = 1 + 0.05 * Math.sin(x * 0.13 + y * 0.09) + 0.04 * Math.sin(y * 0.21); return Math.max(0, Math.min(1, (w - d) * 9)); };
export function latent(c, print) {
    const f = new Float32Array(GW * GH), m = new Float32Array(GW * GH); for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const q = move({x, y}, c.t), k = mask(q.x, q.y); m[y * GW + x] = k; f[y * GW + x] = k > 0 ? at(print.f, q.x, q.y) : -1; }
    const keep = p => mask(p.x, p.y) > 0.75 && p.x > 3 && p.y > 3, tr = p => ({...p, ...back(p, c.t)}), inside = p => p.x > 5 && p.y > 5 && p.x < GW - 5 && p.y < GH - 5;
    return {f, m, type: print.type, cores: print.s.cores.filter(keep).map(tr), deltas: print.s.deltas.filter(keep).map(tr).filter(inside), min: print.min.filter(keep).map(p => ({...tr(p), a: p.a - c.t.r})).filter(inside)};
}
export const seedOk = L => L.min.length >= 14 && L.deltas.length > 0 && L.min.filter(m => m.t === "end").length >= 4 && L.min.filter(m => m.t === "fork").length >= 4;

// ── tutuşdurma ────────────────────────────────────────────────────────
/** Hər işarə üçün uyğun minusiya (bir-bir). t: gizli izin yerləşdirilməsi. */
export function pairs(marks, min, t, tol = TOL) {
    const used = new Set(), out = []; for (let i = 0; i < marks.length; i++) { const p = move(marks[i], t), a = marks[i].a + t.r; let best = -1, bd = tol; for (let j = 0; j < min.length; j++) { if (used.has(j) || min[j].t !== marks[i].t) continue; const d = Math.hypot(min[j].x - p.x, min[j].y - p.y); if (d <= bd && lineDiff(min[j].a, a) < TOL_A) { bd = d; best = j; } } if (best >= 0) { used.add(best); out.push([i, best]); } } return out;
}
/** Bütün mümkün yerləşdirmələrdən ən çox uyğunluq verəni (fırlanma ±35°). */
export function best(marks, min, stop = Infinity) {
    let top = {n: 0, t: {r: 0, x: 0, y: 0}}; for (const m of marks) for (const q of min) { if (m.t !== q.t) continue; let r = wrapA(q.a - m.a); if (r > PI / 2) r -= PI; if (r < -PI / 2) r += PI; if (Math.abs(r) > 0.61) continue; const p = move(m, {r, x: 0, y: 0}), t = {r, x: q.x - p.x, y: q.y - p.y}, n = pairs(marks, min, t).length; if (n > top.n) { top = {n, t}; if (n >= stop) return top; } } return top;
}
/** Yad adamın minusiyaları: ilgək sahəsi üzərində təsadüfi 38 nöqtə (bazanı sürətlə yaratmaq üçün xətlərsiz). */
export function stranger(i) { const r = rng(i * 7919 + 13), s = shape(r() < 0.65 ? "loop" : "whorl", r), out = []; while (out.length < 38) { const x = 8 + r() * (GW - 16), y = 8 + r() * (GH - 16); if (((x - 80) / 66) ** 2 + ((y - 100) / 87) ** 2 > 1 || out.some(q => Math.hypot(q.x - x, q.y - y) < 7)) continue; out.push({x, y, t: r() < 0.55 ? "end" : "fork", a: angle(s, x, y)}); } return out; }
export const BASE = 1000;
/** Parça (n işarə) bazadakı i-ci yad adama tam uyğun gəlirmi? */
export const falseHit = (marks, i) => best(marks, stranger(i), marks.length).n >= marks.length;
/** Yoxlanmış işlər: gizli izdə nüvə, delta, ən azı 14 minusiya var və yad şəxs heç bir yerləşdirmədə həddə çatmır (test bunu təkrar yoxlayır). */
export const SEEDS = [2,3,6,9,11,13,14,15,16,19,20,22,23,30,31,34,36,38,39,42,43,44,45,48,49,50,51,53,54,55,57,58,59,62,64,66,67,69,71,77,78,81,84,86,87,89,90,93];
