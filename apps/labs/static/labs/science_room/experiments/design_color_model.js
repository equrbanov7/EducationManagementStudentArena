// Rəng laboratoriyası — təmiz model: sRGB ↔ xətti işıq, CIE XYZ/Lab, CIEDE2000, Kubelka–Munk boya qarışığı,
// WCAG kontrastı, harmoniya sxemləri, rəng korluğu (Machado və b., 2009). DOM yoxdur.
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);
export {num};
export const toLin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const toGam = c => { c = clamp(c); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; };
export const hexToRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
export const rgbToHex = rgb => "#" + rgb.map(v => Math.round(clamp(v) * 255).toString(16).padStart(2, "0")).join("");
export const isHex = v => typeof v === "string" && /^#[0-9a-f]{6}$/.test(v);
export const linHex = lin => rgbToHex(lin.map(toGam));
export const hexLin = h => hexToRgb(h).map(toLin);

// ── HSL / HSV ──
export function hslHex(h, s, l) { const f = n => { const k = (n + ((h % 360) + 360) % 360 / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return rgbToHex([f(0), f(8), f(4)]); }
export function hsvHex(h, s, v) { const f = n => { const k = (n + ((h % 360) + 360) % 360 / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return rgbToHex([f(5), f(3), f(1)]); }
export function hexHsv(hex) {
    const [r, g, b] = hexToRgb(hex), v = Math.max(r, g, b), d = v - Math.min(r, g, b);
    const h = d === 0 ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return {h: h * 60, s: v ? d / v : 0, v};
}

// ── CIE ──
const M = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]];
const MI = [[3.2404542, -1.5371385, -0.4985314], [-0.969266, 1.8760108, 0.041556], [0.0556434, -0.2040259, 1.0572252]];
const mul = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
export const WHITE = [0.95047, 1, 1.08883];
export const linXyz = lin => mul(M, lin), xyzLin = xyz => mul(MI, xyz);
export function xyzLab(xyz) { const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116), [x, y, z] = xyz.map((v, i) => f(v / WHITE[i])); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
export const hexLab = h => xyzLab(linXyz(hexLin(h)));
export function grayHex(L) { const y = L > 8 ? ((L + 16) / 116) ** 3 : L * 27 / 24389; return linHex([y, y, y]); }
const rad = Math.PI / 180;
/** CIEDE2000 (Sharma, Wu, Dalal, 2005). */
export function deltaE(a, b) {
    const [L1, a1, b1] = a, [L2, a2, b2] = b, C = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = 0.5 * (1 - Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)));
    const A1 = a1 * (1 + G), A2 = a2 * (1 + G), C1 = Math.hypot(A1, b1), C2 = Math.hypot(A2, b2), hue = (x, y) => (x === 0 && y === 0 ? 0 : (Math.atan2(y, x) / rad + 360) % 360), h1 = hue(A1, b1), h2 = hue(A2, b2);
    let dh = h2 - h1; if (C1 * C2 === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
    const dH = 2 * Math.sqrt(C1 * C2) * Math.sin(dh / 2 * rad), dL = L2 - L1, dC = C2 - C1, Lm = (L1 + L2) / 2, Cm = (C1 + C2) / 2;
    let hm = h1 + h2; if (C1 * C2 !== 0) hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : hm < 360 ? (hm + 360) / 2 : (hm - 360) / 2;
    const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
    const Sl = 1 + 0.015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2), Sc = 1 + 0.045 * Cm, Sh = 1 + 0.015 * Cm * T, Rt = -2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
    return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}
export const diff = (h1, h2) => deltaE(hexLab(h1), hexLab(h2));

// ── işıq: xətti toplanma ──
export const LAMPS = [{id: "r", name: "Qırmızı", lin: [1, 0, 0], hex: "#ff3b30"}, {id: "g", name: "Yaşıl", lin: [0, 1, 0], hex: "#31c45a"}, {id: "b", name: "Göy", lin: [0, 0, 1], hex: "#3b6dff"}];
export const lightMix = powers => linHex(powers.map(p => clamp(p)));

// ── boya: Kubelka–Munk, 380–730 nm, 10 nm addım ──
export const NM = Array.from({length: 36}, (_, i) => 380 + 10 * i);
const sig = (x, c, w) => 1 / (1 + Math.exp(-(x - c) / w)), bell = (x, c, w) => Math.exp(-0.5 * ((x - c) / w) ** 2);
export const PIGMENTS = [
    {id: "white", name: "Ağ", S: 1, R: l => 0.12 + 0.82 * sig(l, 397, 7)},
    {id: "yellow", name: "Sarı", S: 0.45, R: l => 0.05 + 0.83 * sig(l, 503, 10)},
    {id: "red", name: "Qırmızı", S: 0.4, R: l => 0.035 + 0.8 * sig(l, 602, 9)},
    {id: "magenta", name: "Al-bənövşəyi", S: 0.3, R: l => 0.03 + 0.3 * bell(l, 430, 32) + 0.78 * sig(l, 618, 11)},
    {id: "blue", name: "Göy", S: 0.3, R: l => 0.025 + 0.44 * bell(l, 465, 34) + 0.06 * bell(l, 520, 28)},
    {id: "black", name: "Qara", S: 0.35, R: () => 0.03},
];
export const ks = R => (1 - R) ** 2 / (2 * R), unks = q => 1 + q - Math.sqrt(q * q + 2 * q);
const table = PIGMENTS.map(p => ({S: p.S, K: NM.map(l => p.S * ks(p.R(l)))}));
/** Boya hissələri [ağ, sarı, …] → qarışığın əks etdirmə spektri R(λ): K və S hissələrə görə toplanır. */
export function paintSpectrum(parts) { const total = parts.reduce((a, b) => a + b, 0); if (!total) return null; return NM.map((_, i) => { let K = 0, S = 0; parts.forEach((c, j) => { K += c * table[j].K[i]; S += c * table[j].S; }); return unks(K / S); }); }
// CIE 1931 müşahidəçisi (Wyman, Sloan, Shirley, 2013 yaxınlaşması) və D65 işığı
const lobe = (x, a, m, s1, s2) => a * Math.exp(-0.5 * ((x - m) * (x < m ? s1 : s2)) ** 2);
const cmf = l => [lobe(l, 0.362, 442, 0.0624, 0.0374) + lobe(l, 1.056, 599.8, 0.0264, 0.0323) - lobe(l, 0.065, 501.1, 0.049, 0.0382), lobe(l, 0.821, 568.8, 0.0213, 0.0247) + lobe(l, 0.286, 530.9, 0.0613, 0.0322), lobe(l, 1.217, 437, 0.0845, 0.0278) + lobe(l, 0.681, 459, 0.0385, 0.0725)];
const D65 = [50, 54.6, 82.8, 91.5, 93.4, 86.7, 104.9, 117, 117.8, 114.9, 115.9, 108.8, 109.4, 107.8, 104.8, 107.7, 104.4, 104, 100, 96.3, 95.8, 88.7, 90, 89.6, 87.7, 83.3, 83.7, 80, 80.2, 82.3, 78.3, 69.7, 71.6, 74.3, 61.6, 69.9];
const W3 = NM.map((l, i) => cmf(l).map(v => v * D65[i])), WS = [0, 1, 2].map(k => W3.reduce((a, w) => a + w[k], 0));
export const spectrumXyz = R => [0, 1, 2].map(k => R.reduce((a, r, i) => a + r * W3[i][k], 0) / WS[k] * WHITE[k]);
export const spectrumHex = R => linHex(xyzLin(spectrumXyz(R)));
export const paintHex = parts => { const R = paintSpectrum(parts); return R ? spectrumHex(R) : null; };
export const TUBES = PIGMENTS.map((_, i) => paintHex(PIGMENTS.map((__, j) => (i === j ? 1 : 0))));
/** Hədəf nümunələri: hamısı bu boyalardan alınır (resept istifadəçiyə göstərilmir). */
export const TARGETS = [{name: "Yarpaq yaşılı", parts: [2, 4, 0, 0, 1, 0]}, {name: "Ərik", parts: [4, 2, 1, 0, 0, 0]}, {name: "Yasəmən", parts: [6, 0, 0, 2, 1, 0]}, {name: "Dəniz dalğası", parts: [5, 1, 0, 0, 2, 0]}, {name: "Kərpic", parts: [2, 2, 4, 0, 0, 1]}].map(t => ({...t, hex: paintHex(t.parts)}));
export const PAINT_OK = 5;

// ── WCAG 2 ──
export const luminance = hex => { const [r, g, b] = hexLin(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
export const grade = c => (c >= 7 ? "AAA" : c >= 4.5 ? "AA" : c >= 3 ? "yalnız iri mətn" : "oxunmur");
export const isColored = hex => hexHsv(hex).s >= 0.2 && hexHsv(hex).v >= 0.12;

// ── harmoniya ──
export const SCHEMES = {
    comp: {name: "Tamamlayıcı", off: [0, 180]}, analog: {name: "Qonşu", off: [0, -30, 30]}, triad: {name: "Üçlük", off: [0, 120, 240]},
    split: {name: "Bölünmüş", off: [0, 150, 210]}, square: {name: "Dördlük", off: [0, 90, 180, 270]},
};
// Rəssam çarxı (qırmızı–sarı–göy) → ekran çarxı: hissə-hissə xətti keçid
const RYB = [[0, 0], [60, 30], [120, 60], [180, 120], [240, 220], [300, 280], [360, 360]];
const piece = (t, x, a, b) => { x = ((x % 360) + 360) % 360; for (let i = 1; i < t.length; i++) if (x <= t[i][a]) { const p = t[i - 1], q = t[i]; return p[b] + (x - p[a]) / (q[a] - p[a]) * (q[b] - p[b]); } return 0; };
export const rybToHue = a => piece(RYB, a, 0, 1), hueToRyb = h => piece(RYB, h, 1, 0);
export const wheelHue = (angle, painter) => (painter ? rybToHue(angle) : ((angle % 360) + 360) % 360);
export const scheme = (id, angle, sat, light, painter) => SCHEMES[id].off.map(o => hslHex(wheelHue(angle + o, painter), sat, light));

// ── rəng korluğu, tam dərəcə (xətti RGB) ──
export const VISION = {
    normal: {name: "Adi görmə", m: null},
    protan: {name: "Protanopiya", m: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]]},
    deutan: {name: "Deyteranopiya", m: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]]},
    tritan: {name: "Tritanopiya", m: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]]},
};
export const simulate = (hex, kind) => (VISION[kind].m ? linHex(mul(VISION[kind].m, hexLin(hex)).map(v => clamp(v))) : hex);
export function closest(list, kind = "normal") { const s = list.map(h => hexLab(simulate(h, kind))); let best = {d: Infinity, i: -1, j: -1}; for (let i = 0; i < s.length; i++) for (let j = 0; j < i; j++) { const d = deltaE(s[i], s[j]); if (d < best.d) best = {d, i: j, j: i}; } return best; }
export const PAL_MIN = 15;
export function paletteReport(list) {
    const rows = Object.keys(VISION).map(k => ({kind: k, ...closest(list, k)})); let c = 1; for (const a of list) for (const b of list) c = Math.max(c, contrast(a, b));
    return {rows, contrast: c, ok: list.length >= 4 && c >= 4.5 && rows.every(r => r.d >= PAL_MIN)};
}
/** Göz aldanışı: soldakı nümunənin açıqlığı (CIE L*) və bərabərlik həddi. */
export const EYE_L = 55, EYE_OK = 1;
