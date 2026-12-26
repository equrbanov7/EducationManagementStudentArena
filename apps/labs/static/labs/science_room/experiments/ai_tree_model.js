// «Qərar ağacı və kNN» modeli (DOM yoxdur): iki əlamətli uydurma təsnifat dəstləri (öyrətmə + yoxlama),
// Cini qeyri-təmizliyi, ən yaxşı kəsim, ağacın böyüməsi, kNN, qarışıqlıq matrisi, dəqiqlik və tamlıq.
// Bütün təsadüfilik toxumludur. Rəqəmlər şərtidir.
import {gauss, mulberry} from "./ai_util.js";

export const DOM = [0, 10, 0, 10];
export const DEPTH_MAX = 8, K_MAX = 25, N_EACH = 100;
export const CLASSES = ["alma", "armud"];                             // 0 — alma, 1 — armud («müsbət» sinif)
export const FEATURES = ["Çəki", "Rəng çaları"];
export const DATASETS = {
    fruit: {label: "Meyvələr", brief: "Almalar yüngül və qırmızıya çalır, armudlar ağır və yaşıldır — amma iki bulud üst-üstə düşür, yəni səhvsiz ayırmaq mümkün deyil."},
    checker: {label: "Dama", brief: "Siniflər dörd xanada çarpaz yerləşib. Tək kəsim heç nə qazandırmır: acgöz alqoritm ilk addımda çaşır."},
    moons: {label: "Aypara", brief: "İki əyri zolaq bir-birinin içinə girir. Düz kəsimlərlə əyri sərhədi pillə-pillə yığmaq lazım gəlir."},
};

const clip = v => Math.max(0.15, Math.min(9.85, v));
function sample(id, rng) {
    const c = rng() < 0.5 ? 0 : 1;
    if (id === "checker") {
        const x = 0.4 + rng() * 9.2, y = 0.4 + rng() * 9.2, quad = (x > 5) !== (y > 5) ? 1 : 0;
        return {x, y, c: rng() < 0.1 ? 1 - quad : quad};
    }
    if (id === "moons") {
        const a = rng() * Math.PI, n = () => gauss(rng) * 0.62;
        return c ? {x: clip(6.3 + 2.7 * Math.cos(a) + n()), y: clip(5.9 - 2.9 * Math.sin(a) + n()), c} : {x: clip(3.7 + 2.7 * Math.cos(a) + n()), y: clip(4.1 + 2.9 * Math.sin(a) + n()), c};
    }
    return c ? {x: clip(6.3 + gauss(rng) * 1.5), y: clip(3.8 + gauss(rng) * 1.5), c} : {x: clip(3.7 + gauss(rng) * 1.5), y: clip(6.2 + gauss(rng) * 1.5), c};
}
/** {train, val}: hərəsində N_EACH nöqtə {x, y, c}; eyni paylanmadan, ayrı-ayrı çəkilib. */
export function makeData(id, seed = 12) {
    const rng = mulberry(seed * 7001 + id.charCodeAt(0) * 13 + id.length);
    const draw = () => Array.from({length: N_EACH}, () => sample(id, rng));
    return {train: draw(), val: draw()};
}

// ── Cini və kəsimlər ─────────────────────────────────────────────────────
/** Cini qeyri-təmizliyi: 1 − p₀² − p₁² (0 — təmiz, 0,5 — yarıbayarı). */
export function gini(n0, n1) { const n = n0 + n1; return n ? 1 - (n0 / n) ** 2 - (n1 / n) ** 2 : 0; }
const count = (pts, idx) => { const n = [0, 0]; for (const i of idx) n[pts[i].c]++; return n; };
const val = (p, f) => (f ? p.y : p.x);

function node(pts, idx, box, depth) { return {idx, n: count(pts, idx), box, depth, split: null, kids: null}; }
export const root = pts => node(pts, pts.map((_, i) => i), DOM.slice(), 0);
export function leaves(t, out = []) { if (t.kids) { leaves(t.kids[0], out); leaves(t.kids[1], out); } else out.push(t); return out; }
export function nodes(t, out = []) { out.push(t); if (t.kids) { nodes(t.kids[0], out); nodes(t.kids[1], out); } return out; }
export const depth = t => Math.max(...leaves(t).map(l => l.depth));
export const splits = t => nodes(t).filter(n => n.kids).length;
export function leafAt(t, x, y) { while (t.kids) t = (t.split.f ? y : x) < t.split.t ? t.kids[0] : t.kids[1]; return t; }
/** Kəsimin Cini qazancı: valideynin qeyri-təmizliyi − uşaqların çəkili ortası. */
export function gain(leaf, pts, f, t) {
    const a = [0, 0], b = [0, 0];
    for (const i of leaf.idx) (val(pts[i], f) < t ? a : b)[pts[i].c]++;
    const na = a[0] + a[1], nb = b[0] + b[1], n = na + nb;
    if (!na || !nb) return 0;
    return gini(leaf.n[0], leaf.n[1]) - (na / n) * gini(a[0], a[1]) - (nb / n) * gini(b[0], b[1]);
}
/** Yarpaq üçün ən yaxşı kəsim (bütün qonşu nöqtələrin ortaları yoxlanır) və ya null (bölünmür). */
export function bestSplit(leaf, pts) {
    if (!leaf.n[0] || !leaf.n[1]) return null;
    let best = null;
    for (const f of [0, 1]) {
        const vs = [...new Set(leaf.idx.map(i => val(pts[i], f)))].sort((a, b) => a - b);
        for (let j = 1; j < vs.length; j++) {
            const t = (vs[j - 1] + vs[j]) / 2, g = gain(leaf, pts, f, t);
            if (!best || g > best.gain + 1e-12) best = {f, t, gain: g};
        }
    }
    return best;
}
/** Yarpağı kəs: f = 0 (çəki, şaquli xətt) və ya 1 (rəng, üfüqi xətt). Bir tərəf boş qalırsa — false. */
export function splitLeaf(leaf, pts, f, t, manual = false) {
    if (leaf.kids) return false;
    const a = leaf.idx.filter(i => val(pts[i], f) < t), b = leaf.idx.filter(i => val(pts[i], f) >= t);
    if (!a.length || !b.length) return false;
    const [x0, x1, y0, y1] = leaf.box;
    leaf.split = {f, t, manual, gain: gain(leaf, pts, f, t)};
    leaf.kids = [node(pts, a, f ? [x0, x1, y0, t] : [x0, t, y0, y1], leaf.depth + 1), node(pts, b, f ? [x0, x1, t, y1] : [t, x1, y0, y1], leaf.depth + 1)];
    return true;
}
/** Bütün yarpaqları bir səviyyə böyüt (yalnız dərinliyi < limit olanları). Neçə kəsim qoyuldu. */
export function growLevel(t, pts, limit = DEPTH_MAX) {
    let made = 0;
    for (const leaf of leaves(t)) {
        if (leaf.depth >= limit) continue;
        const s = bestSplit(leaf, pts);
        if (s && splitLeaf(leaf, pts, s.f, s.t)) made++;
    }
    return made;
}
/** Acgöz (CART) ağac: verilən dərinliyə qədər. */
export function grow(pts, maxDepth) {
    const t = root(pts);
    for (let d = 0; d < maxDepth; d++) if (!growLevel(t, pts, maxDepth)) break;
    return t;
}
/** Sonuncu qoyulmuş kəsimi sil (ən dərin, sağdakı daxili düyün). */
export function undo(t) {
    const inner = nodes(t).filter(n => n.kids && !n.kids[0].kids && !n.kids[1].kids);
    if (!inner.length) return false;
    const last = inner.sort((a, b) => a.depth - b.depth).pop();
    last.kids = null; last.split = null;
    return true;
}
export const plain = t => (t.kids ? {f: t.split.f, t: t.split.t, m: t.split.manual ? 1 : 0, l: plain(t.kids[0]), r: plain(t.kids[1])} : null);
export function fromPlain(pts, p) {
    const t = root(pts);
    (function build(n, q, d) {
        if (!q || typeof q !== "object" || d >= DEPTH_MAX + 4 || !Number.isFinite(q.t)) return;
        if (splitLeaf(n, pts, q.f ? 1 : 0, q.t, q.m === 1)) { build(n.kids[0], q.l, d + 1); build(n.kids[1], q.r, d + 1); }
    })(t, p, 0);
    return t;
}

// ── təsnifat və ölçülər ──────────────────────────────────────────────────
/** Yarpaqda «armud» payı; boş ola bilməz (hər yarpaqda ən azı bir öyrətmə nöqtəsi var). */
export const leafProb = leaf => leaf.n[1] / (leaf.n[0] + leaf.n[1]);
export const treeProb = (t, x, y) => leafProb(leafAt(t, x, y));
/** k ən yaxın qonşu arasında «armud» payı. */
export function knnProb(train, x, y, k) {
    const d = train.map(p => [(p.x - x) ** 2 + (p.y - y) ** 2, p.c]).sort((a, b) => a[0] - b[0]);
    let s = 0;
    const n = Math.min(k, d.length);
    for (let i = 0; i < n; i++) s += d[i][1];
    return s / n;
}
/** Qərar səthi üçün tor: n×n xananın hər birində ən yaxın K qonşunun sinifləri (yaxından uzağa). */
export function knnGrid(train, n = 40, K = K_MAX) {
    const out = new Uint8Array(n * n * K);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = DOM[0] + ((i + 0.5) / n) * (DOM[1] - DOM[0]), y = DOM[3] - ((j + 0.5) / n) * (DOM[3] - DOM[2]);
        const d = train.map(p => [(p.x - x) ** 2 + (p.y - y) ** 2, p.c]).sort((a, b) => a[0] - b[0]);
        for (let q = 0; q < K; q++) out[(j * n + i) * K + q] = d[q]?.[1] ?? 0;
    }
    return out;
}
export function neighbours(train, x, y, k) {
    return train.map((p, i) => [(p.x - x) ** 2 + (p.y - y) ** 2, i]).sort((a, b) => a[0] - b[0]).slice(0, k).map(d => d[1]);
}
/** Qarışıqlıq matrisi («armud» müsbətdir): prob(x, y) ≥ tau → armud. */
export function confusion(prob, pts, tau = 0.5) {
    const m = {tp: 0, fp: 0, fn: 0, tn: 0};
    for (const p of pts) { const hat = prob(p.x, p.y) >= tau ? 1 : 0; m[p.c ? (hat ? "tp" : "fn") : (hat ? "fp" : "tn")]++; }
    return m;
}
export const accuracy = m => (m.tp + m.tn) / Math.max(1, m.tp + m.tn + m.fp + m.fn);
/** Dəqiqlik (precision): «armud» deyilənlərin neçəsi doğrudan armuddur. Heç nə deyilməyibsə — 1. */
export const precision = m => (m.tp + m.fp ? m.tp / (m.tp + m.fp) : 1);
/** Tamlıq (recall): bütün armudların neçəsi tapılıb. */
export const recall = m => (m.tp + m.fn ? m.tp / (m.tp + m.fn) : 1);

/** Acgöz ağacın dərinlik əyrisi: [{d, train, val}] d = 0…DEPTH_MAX. */
export function depthCurve(data) {
    const out = [];
    for (let d = 0; d <= DEPTH_MAX; d++) {
        const t = grow(data.train, d), f = (x, y) => treeProb(t, x, y);
        out.push({d, train: accuracy(confusion(f, data.train)), val: accuracy(confusion(f, data.val))});
    }
    return out;
}
export function knnScore(data, k) {
    const f = (x, y) => knnProb(data.train, x, y, k);
    return {k, train: accuracy(confusion(f, data.train)), val: accuracy(confusion(f, data.val))};
}

// ── tapşırıqların yoxlaması ──────────────────────────────────────────────
export const MANUAL_SLACK = 0.02, GINI_SHARE = 0.95, OVERFIT_TRAIN = 0.98, OVERFIT_DROP = 0.05, KNN_GAIN = 0.04, KNN_TRIED = 5;
export const PR = {recall: [0.95, 0.6], precision: [0.95, 0.5]};     // [hədəf, o birinin aşağı həddi]
export const checks = {
    /** Yalnız əl kəsimləri (ən çoxu 3): öyrətmə dəqiqliyi alqoritmin 2 səviyyəli ağacından ən çoxu 2 bənd geri qalır. */
    "manual-split": s => s.ds === "fruit" && s.mode === "tree" && s.splits >= 1 && s.splits <= 3 && s.manualOnly && s.train >= s.ref2 - MANUAL_SLACK - 1e-9,
    /** Kökün əl kəsiminin Cini qazancı ən yaxşının ≥ 95 %-i. */
    "gini": s => s.ds === "fruit" && s.mode === "tree" && s.rootManual && s.rootGain >= GINI_SHARE * s.bestGain,
    "overfit": s => s.mode === "tree" && s.train >= OVERFIT_TRAIN && s.val <= s.bestVal - OVERFIT_DROP + 1e-9,
    "knn": s => s.mode === "knn" && s.tried.includes(1) && s.tried.length >= KNN_TRIED && s.k !== 1 && s.val >= s.val1 + KNN_GAIN - 1e-9,
};
/** Dərinlik sualı: 1…8-in hamısı yoxlanıb və cavab yoxlama dəqiqliyi ən yüksək olan dərinlikdir (bərabərlikdə hər biri). */
export function bestDepths(curve) { const c = curve.filter(p => p.d >= 1), top = Math.max(...c.map(p => p.val)); return c.filter(p => p.val >= top - 1e-9).map(p => p.d); }
export const depthsSeen = seen => [1, 2, 3, 4, 5, 6, 7, 8].every(d => seen.includes(d));
/** Dəqiqlik–tamlıq: m — yoxlama dəstinin matrisi. → "recall" | "precision" | null */
export function prGoal(m) {
    const p = precision(m), r = recall(m);
    if (m.tp + m.fp === 0 || m.tn + m.fn === 0) return null;     // hamısına eyni cavab — sayılmır
    if (r >= PR.recall[0] && p >= PR.recall[1]) return "recall";
    if (p >= PR.precision[0] && r >= PR.precision[1]) return "precision";
    return null;
}
