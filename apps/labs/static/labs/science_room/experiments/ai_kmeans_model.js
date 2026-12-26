// «Klasterləşdirmə» modeli (DOM yoxdur): hazır nöqtə dəstləri, k-orta (Lloyd) addımları, daxili məsafə cəmi,
// təsadüfi və k-orta++ başlanğıcı, dirsək əyrisi, təmizlik. Bütün təsadüfilik toxumludur. Rəqəmlər şərtidir.
import {gauss, mulberry} from "./ai_util.js";

export const DOM = [0, 10, 0, 10];
export const K_MAX = 8;
export const DATASETS = {
    blobs: {label: "Ayrı buludlar", groups: 4, brief: "Dörd sıx, bir-birindən aralı bulud. k-orta üçün ən rahat hal — amma pis başlanğıc onu da çaşdırır."},
    long: {label: "Uzunsov", groups: 2, brief: "İki uzun, paralel zolaq. k-orta dairəvi qruplar axtarır, ona görə zolaqları eninə kəsməyə meyllidir."},
    ring: {label: "Halqa", groups: 2, brief: "Ortada bulud, ətrafında halqa. Mərkəzə görə bölən üsul halqanı ayıra bilmir."},
    density: {label: "Müxtəlif sıxlıq", groups: 3, brief: "Bir sıx, iki seyrək bulud. Dirsək qrafiki ilə k-nı seçmək üçün yaxşı dəstdir."},
};

const clip = v => Math.max(0.25, Math.min(9.75, v));
/** Dəst: {pts: [[x, y]…], truth: [qrup nömrəsi…]}. Eyni id + toxum → eyni nöqtələr. */
export function makeData(id, seed = 7) {
    const rng = mulberry(seed * 1009 + id.length * 31 + id.charCodeAt(0)), pts = [], truth = [];
    const blob = (cx, cy, sx, sy, n, g) => { for (let i = 0; i < n; i++) { pts.push([clip(cx + gauss(rng) * sx), clip(cy + gauss(rng) * sy)]); truth.push(g); } };
    if (id === "long") { blob(5, 6.7, 2.1, 0.33, 70, 0); blob(5, 3.3, 2.1, 0.33, 70, 1); }
    else if (id === "ring") {
        blob(5, 5, 0.55, 0.55, 60, 0);
        for (let i = 0; i < 110; i++) { const a = rng() * 2 * Math.PI, r = 3.6 + gauss(rng) * 0.22; pts.push([clip(5 + r * Math.cos(a)), clip(5 + r * Math.sin(a))]); truth.push(1); }
    } else if (id === "density") { blob(2.6, 7.2, 0.42, 0.42, 90, 0); blob(7.3, 6.6, 0.95, 0.95, 32, 1); blob(4.6, 2.5, 0.95, 0.8, 32, 2); }
    else { blob(2.3, 7.6, 0.55, 0.55, 38, 0); blob(7.4, 8.0, 0.55, 0.5, 38, 1); blob(3.0, 2.6, 0.6, 0.55, 38, 2); blob(7.8, 3.3, 0.5, 0.6, 38, 3); }
    return {pts, truth};
}

const d2 = (p, c) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2;
export function nearest(p, cents) {
    let best = 0, bd = Infinity;
    for (let j = 0; j < cents.length; j++) { const d = d2(p, cents[j]); if (d < bd) { bd = d; best = j; } }
    return best;
}
/** Təyinat addımı: hər nöqtə ən yaxın mərkəzə. */
export const assign = (pts, cents) => pts.map(p => nearest(p, cents));
/** Yeniləmə addımı: hər mərkəz öz nöqtələrinin ortasına; nöqtəsiz qalan mərkəz yerində qalır. */
export function update(pts, labels, cents) {
    const sum = cents.map(() => [0, 0, 0]);
    pts.forEach((p, i) => { const s = sum[labels[i]]; if (s) { s[0] += p[0]; s[1] += p[1]; s[2]++; } });
    return cents.map((c, j) => (sum[j][2] ? [sum[j][0] / sum[j][2], sum[j][1] / sum[j][2]] : c.slice()));
}
/** Daxili məsafə cəmi (inertia): nöqtələrin öz mərkəzinə məsafələrinin kvadratları cəmi. */
export function inertia(pts, labels, cents) { let s = 0; for (let i = 0; i < pts.length; i++) s += d2(pts[i], cents[labels[i]]); return s; }
export const sizes = (labels, k) => { const n = Array(k).fill(0); for (const l of labels) n[l]++; return n; };
export const moved = (a, b) => Math.max(0, ...a.map((c, j) => Math.hypot(c[0] - b[j][0], c[1] - b[j][1])));

/** Yığılana qədər: {cents, labels, iters, J, trace: [hər iterasiyadan sonrakı J]}. */
export function run(pts, start, maxIter = 100) {
    let cents = start.map(c => c.slice()), labels = assign(pts, cents), iters = 0;
    const trace = [inertia(pts, labels, cents)];
    while (iters < maxIter) {
        const next = update(pts, labels, cents), nl = assign(pts, next);
        iters++; trace.push(inertia(pts, nl, next));
        const same = nl.every((l, i) => l === labels[i]) && moved(cents, next) < 1e-9;
        cents = next; labels = nl;
        if (same) break;
    }
    return {cents, labels, iters, J: inertia(pts, labels, cents), trace};
}
/** Lloyd alqoritmi öz dayanıqlı nöqtəsindədirmi (bir də təyin et + yenilə heç nə dəyişmir). */
export function converged(pts, labels, cents) {
    if (labels.length !== pts.length) return false;
    const a = assign(pts, cents);
    return a.every((l, i) => l === labels[i]) && moved(cents, update(pts, a, cents)) < 1e-6;
}

/** Təsadüfi başlanğıc: k fərqli nöqtə mərkəz kimi götürülür. */
export function initRandom(pts, k, rng) {
    const idx = new Set();
    while (idx.size < Math.min(k, pts.length)) idx.add(Math.floor(rng() * pts.length));
    return [...idx].map(i => pts[i].slice());
}
/** k-orta++: növbəti mərkəz mövcud mərkəzlərdən uzaq nöqtələrdən D² ehtimalı ilə seçilir. */
export function initPlusPlus(pts, k, rng) {
    const cents = [pts[Math.floor(rng() * pts.length)].slice()];
    while (cents.length < Math.min(k, pts.length)) {
        const w = pts.map(p => Math.min(...cents.map(c => d2(p, c))));
        let r = rng() * w.reduce((a, b) => a + b, 0), pick = pts.length - 1;
        for (let i = 0; i < pts.length; i++) { r -= w[i]; if (r <= 0) { pick = i; break; } }
        cents.push(pts[pick].slice());
    }
    return cents;
}
/** Bu nöqtələr və k üçün tapıla bilən ən kiçik J (k-orta++ ilə bir neçə cəhdin ən yaxşısı). */
export function best(pts, k, tries = 14, seed = 99) {
    const rng = mulberry(seed + k * 17);
    let b = Infinity;
    for (let t = 0; t < tries; t++) b = Math.min(b, run(pts, initPlusPlus(pts, k, rng)).J);
    return b;
}
/** Dirsək: əyri [[k, J]…] üzərində iki uc nöqtəni birləşdirən xətdən ən uzaq k. */
export function elbowK(curve) {
    if (curve.length < 3) return null;
    const pts = curve.slice().sort((a, b) => a[0] - b[0]), a = pts[0], b = pts[pts.length - 1];
    const jmax = Math.max(...pts.map(p => p[1])) || 1, kspan = b[0] - a[0] || 1;
    let pick = null, far = -1;
    for (const p of pts) {
        const x = (p[0] - a[0]) / kspan, y = p[1] / jmax, y0 = a[1] / jmax, y1 = b[1] / jmax;
        const d = Math.abs((y1 - y0) * x - y + y0) / Math.hypot(y1 - y0, 1);
        if (d > far) { far = d; pick = p[0]; }
    }
    return pick;
}
/** Təmizlik: hər klaster öz çoxluq qrupuna yazılsa, düz düşən nöqtələrin payı (0…1). */
export function purity(labels, truth, k) {
    const groups = Math.max(0, ...truth) + 1, tab = Array.from({length: k}, () => Array(groups).fill(0));
    let n = 0;
    labels.forEach((l, i) => { if (truth[i] >= 0 && tab[l]) { tab[l][truth[i]]++; n++; } });
    return n ? tab.reduce((s, row) => s + Math.max(...row), 0) / n : 0;
}
/** Əlavə edilmiş nöqtələr (flags[i] = true) ayrıca klaster olubmu: klasterin ≥ 90 %-i onlardır və onların ≥ 90 %-i oradadır. */
export function ownCluster(labels, flags, k) {
    const total = flags.filter(Boolean).length;
    if (!total) return false;
    for (let j = 0; j < k; j++) {
        let n = 0, own = 0;
        labels.forEach((l, i) => { if (l === j) { n++; if (flags[i]) own++; } });
        if (n && own / n >= 0.9 && own / total >= 0.9) return true;
    }
    return false;
}

// ── tapşırıqların yoxlaması (təmiz funksiyalar: səhnə də, sınaqlar da bunları çağırır) ──────────────
export const NEAR_BEST = 1.02, LOCAL_MIN = 1.5, ADD_MIN = 12, RUNS_EACH = 5;
export const checks = {
    /** s = {ds, k, conv, J, best, steps, manualSteps (əl ilə atılan addımlar), dragged, extra, own} */
    "converge": s => s.ds === "blobs" && s.k === 4 && s.conv && s.manualSteps >= 2 && s.manualSteps === s.steps && s.J <= s.best * NEAR_BEST,
    "local-min": s => s.ds === "blobs" && s.k === 4 && s.conv && s.dragged && s.J >= s.best * LOCAL_MIN,
    "own-cluster": s => s.conv && s.extra >= ADD_MIN && s.own,
};
/** Başlanğıc müqayisəsi: jurnal [{ds, k, init, hit}] → {rand, pp, answer}; hər üsuldan RUNS_EACH lazımdır. */
export function compareInits(log, ds = "blobs", k = 4) {
    const of = init => log.filter(r => r.ds === ds && r.k === k && r.init === init);
    const rand = of("rand"), pp = of("pp"), hr = rand.filter(r => r.hit).length / (rand.length || 1), hp = pp.filter(r => r.hit).length / (pp.length || 1);
    return {rand: rand.length, pp: pp.length, hitRand: hr, hitPp: hp, ready: rand.length >= RUNS_EACH && pp.length >= RUNS_EACH, answer: Math.abs(hr - hp) < 1e-9 ? "same" : hp > hr ? "pp" : "rand"};
}
/** Dirsək tapşırığı: k = 1…6-nın hamısı ölçülüb və cavab dəstin həqiqi qrup sayıdır. */
export function elbowReady(map) { return [1, 2, 3, 4, 5, 6].every(k => Number.isFinite(map?.[k])); }
