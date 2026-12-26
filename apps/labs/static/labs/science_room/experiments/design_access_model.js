// Rəng əlçatanlığı — təmiz model: dörd səhnə, görmə növlərinin simulyasiyası, itən fərqlər, WCAG yoxlaması. DOM yoxdur.
// Simulyasiyanın mənbəyi: G. M. Machado, M. M. Oliveira, L. A. F. Fernandes, «A Physiologically-based Model for Simulation
// of Color Vision Deficiency», IEEE Transactions on Visualization and Computer Graphics, 2009 — tam dərəcə (1,0) üçün
// 3×3 matrislər, xətti RGB-də (design_color_model.js → VISION). Monoxrom görünüş: yalnız nisbi parlaqlıq Y (WCAG əmsalları).
// Kontrast: WCAG 2, (L₁ + 0,05) / (L₂ + 0,05). ΔE — CIEDE2000. ΔE ≥ 15 həddi bu məşqin öz şərtidir, standart deyil.
import {VISION, clamp, contrast, deltaE, hexLab, isHex, linHex, luminance, num, simulate} from "./design_color_model.js";
export {clamp, contrast, isHex, luminance, num};

export const KINDS = ["deutan", "protan", "tritan", "mono"], COLOR_KINDS = KINDS.slice(0, 3), ALL = ["normal", ...KINDS], SEEN = 15, TEXT = 4.5, GRAPHIC = 3;
export const NAMES = {normal: "Adi görünüş", deutan: "Deyteranopiya", protan: "Protanopiya", tritan: "Tritanopiya", mono: "Monoxrom"};
export const ABOUT = {
    deutan: "Yaşıla həssas (M) kolbacıqlar işləmir: qırmızı, yaşıl və qəhvəyi bir-birinə yaxınlaşır.", protan: "Qırmızıya həssas (L) kolbacıqlar işləmir: qırmızı həm də xeyli tünd görünür.",
    tritan: "Göyə həssas (S) kolbacıqlar işləmir: göy ilə yaşıl, sarı ilə çəhrayı yaxınlaşır. Çox nadirdir.", mono: "Rəng tonu qalmır, yalnız açıq-tünd fərqi görünür. Çox nadirdir, amma ağ-qara çap da belədir.",
};
const memo = new Map();
/** Rəngin seçilmiş görmə növündə görünüşü. */
export function see(hex, kind) {
    if (kind === "normal") return hex; const k = kind + hex; let v = memo.get(k);
    if (!v) { if (kind === "mono") { const y = luminance(hex); v = linHex([y, y, y]); } else v = simulate(hex, VISION[kind] ? kind : "normal"); if (memo.size > 4000) memo.clear(); memo.set(k, v); }
    return v;
}
export const differ = (a, b, kind = "normal") => deltaE(hexLab(see(a, kind)), hexLab(see(b, kind)));

export const COLORS = ["#d13b2a", "#c8641b", "#e0a021", "#f2d23c", "#5a8f1e", "#1f7a4d", "#1b9a9a", "#5aa9e6", "#2f6fd0", "#1d3461", "#7d4fc4", "#b03a78", "#7a4a21", "#7b8794", "#14181d", "#8c1f33"];
export const COLOR_NAMES = ["Qırmızı", "Narıncı", "Kəhrəba", "Sarı", "Yaşıl", "Tünd yaşıl", "Firuzəyi", "Mavi", "Göy", "Tünd göy", "Bənövşəyi", "Moruq", "Qəhvəyi", "Boz", "Qara", "Tünd qırmızı"];
/** Rəngdən başqa nişan: naxış (qırıq xətt, ştrix), forma (nişan), yazı. */
export const CUES = {none: "Yalnız rəng", pattern: "Naxış", shape: "Forma", text: "Yazı"};
const el = (id, name, color, need, against, cue = true) => ({id, name, color, need, against, cue});
export const SCENES = {
    metro: {name: "Metro xəritəsi", noun: "xətt", els: [el("a", "Sahil xətti", 0, GRAPHIC, "#fbf8f1"), el("b", "Bağ xətti", 4, GRAPHIC, "#fbf8f1"), el("c", "Liman xətti", 8, GRAPHIC, "#fbf8f1"), el("d", "Qala xətti", 10, GRAPHIC, "#fbf8f1"), el("e", "Park xətti", 2, GRAPHIC, "#fbf8f1")]},
    chart: {name: "Qrafik", noun: "sıra", els: [el("a", "Çay", 5, GRAPHIC, "#ffffff"), el("b", "Qəhvə", 12, GRAPHIC, "#ffffff"), el("c", "Şirə", 1, GRAPHIC, "#ffffff"), el("d", "Su", 7, GRAPHIC, "#ffffff")]},
    form: {name: "Forma", noun: "hissə", pairs: [["ok", "bad"]], els: [el("ok", "Düzgün sahə", 4, GRAPHIC, "#ffffff"), el("bad", "Səhv sahə", 1, GRAPHIC, "#ffffff"), el("note", "İzah mətni", 7, TEXT, "#ffffff", false), el("send", "«Göndər» düyməsi", 6, TEXT, "#ffffff", false)]},
    alert: {name: "Düymələr", noun: "düymə", els: [el("a", "Normal", 4, TEXT, "#ffffff"), el("b", "Diqqət", 2, TEXT, "#ffffff"), el("c", "Təhlükə", 0, TEXT, "#ffffff"), el("d", "Söndürülüb", 13, TEXT, "#ffffff")]},
};
export const SCENE_KEYS = Object.keys(SCENES);
export const START = () => Object.fromEntries(SCENE_KEYS.map(s => [s, Object.fromEntries(SCENES[s].els.map(e => [e.id, {color: e.color, cue: "none"}]))]));
export function restore(saved) {
    const out = START(); if (!saved || typeof saved !== "object") return out;
    for (const s of SCENE_KEYS) for (const e of SCENES[s].els) { const v = saved[s]?.[e.id]; if (!v || typeof v !== "object") continue; out[s][e.id] = {color: Math.round(num(v.color, 0, COLORS.length - 1, e.color)), cue: e.cue && typeof v.cue === "string" && Object.hasOwn(CUES, v.cue) ? v.cue : "none"}; }
    return out;
}
export function pairs(scene) { const S = SCENES[scene]; if (S.pairs) return S.pairs; const id = S.els.map(e => e.id); return id.flatMap((a, i) => id.slice(i + 1).map(b => [a, b])); }
export const hasPair = (scene, a, b) => pairs(scene).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
/** Bir cüt: adi və simulyasiya olunmuş ΔE; hər elementin nişanı özünə məxsusdur, ona görə birində nişan varsa, cüt rəngsiz də ayrılır. */
export function pairInfo(state, a, b, kind) {
    const A = state[a], B = state[b], normal = differ(COLORS[A.color], COLORS[B.color]), d = differ(COLORS[A.color], COLORS[B.color], kind), cue = A.cue !== "none" || B.cue !== "none";
    return {normal, d, cue, lost: normal >= SEEN && d < SEEN && !cue, apart: cue || d >= SEEN};
}
export function inspect(scene, state) {
    const S = SCENES[scene], list = pairs(scene), kinds = Object.fromEntries(ALL.map(k => { const rows = list.map(([a, b]) => ({a, b, ...pairInfo(state, a, b, k)})), bad = rows.filter(r => !r.apart); return [k, {bad, min: Math.min(...rows.map(r => r.d))}]; }));
    const ratios = S.els.map(e => ({id: e.id, need: e.need, c: contrast(COLORS[state[e.id].color], e.against)})), weak = ratios.filter(r => r.c < r.need);
    const cued = S.els.filter(e => state[e.id].cue !== "none").length, moves = S.els.reduce((n, e) => n + (state[e.id].color !== e.color ? 1 : 0) + (state[e.id].cue !== "none" ? 1 : 0), 0);
    return {kinds, ratios, weak, cued, moves, clear: k => !kinds[k].bad.length, colorOk: ["normal", ...COLOR_KINDS].every(k => !kinds[k].bad.length), allOk: ALL.every(k => !kinds[k].bad.length)};
}
export const FIND = 3, FIND_KINDS = 2, FEW = 5;
/** Tapşırıqların şərti: hansı səhnə hansı tapşırığı bağlayır. */
export const PASS = {
    metro: r => r.colorOk && !r.weak.length, chart: r => r.colorOk && !r.weak.length && r.cued === 0,
    form: (r, s) => (s.bad.cue === "text" || s.bad.cue === "shape") && r.allOk && !r.weak.length, alert: r => r.allOk && !r.weak.length,
};
export const few = r => r.allOk && !r.weak.length && r.moves <= FEW;
