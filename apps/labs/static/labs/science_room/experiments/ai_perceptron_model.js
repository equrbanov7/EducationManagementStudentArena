// «Neyron şəbəkə meydançası» modeli (DOM yoxdur): kiçik çoxqatlı perseptron (2 giriş → 0–2 gizli qat → 1 çıxış),
// irəli keçid, geri yayılma (backprop) əl ilə yazılıb, tam dəstlə qradiyent enişi, toxumlu çəkilər və dəstlər.
// Çıxış sigmoiddir, itki — ikili çarpaz entropiya. Rəqəmlər şərtidir.
import {gauss, mulberry} from "./ai_util.js";

export const DOM = [-1, 1, -1, 1];
export const H_MAX = 6, LAYERS_MAX = 2, N = 120;
export const LR_MIN = 0.001, LR_MAX = 30;
export const ACTS = {
    sigmoid: {label: "Sigmoid", f: z => 1 / (1 + Math.exp(-z)), d: a => a * (1 - a)},
    tanh: {label: "Tanh", f: z => Math.tanh(z), d: a => 1 - a * a},
    relu: {label: "ReLU", f: z => (z > 0 ? z : 0), d: a => (a > 0 ? 1 : 0)},
};
export const DATASETS = {
    linear: {label: "Xətti", brief: "İki bulud bir düz xətlə ayrılır: tək neyron bəs edir."},
    xor: {label: "XOR", brief: "Siniflər çarpaz künclərdədir. Heç bir düz xətt onları ayırmır."},
    circle: {label: "Dairə", brief: "Bir sinif ortada, o biri ətrafında halqa kimidir: sərhəd qapalı əyridir."},
    spiral: {label: "Spiral", brief: "İki qol bir-birinə sarılıb. Ən çətin dəstdir: iki gizli qat və səbir lazımdır."},
};

/** Dəst: [[x, y, sinif]…], x, y ∈ (−1, 1). */
export function makeData(id, seed = 3) {
    const rng = mulberry(seed * 4099 + id.charCodeAt(0) * 7 + id.length), out = [];
    const clip = v => Math.max(-0.97, Math.min(0.97, v));
    for (let i = 0; i < N; i++) {
        const c = i % 2;
        if (id === "xor") { const sx = rng() < 0.5 ? -1 : 1, sy = c ? -sx : sx; out.push([clip(sx * (0.5 + gauss(rng) * 0.17)), clip(sy * (0.5 + gauss(rng) * 0.17)), c]); }
        else if (id === "circle") { const a = rng() * 2 * Math.PI, r = c ? 0.72 + gauss(rng) * 0.07 : Math.sqrt(rng()) * 0.36; out.push([clip(r * Math.cos(a)), clip(r * Math.sin(a)), c]); }
        else if (id === "spiral") { const t = 0.15 + 0.85 * ((Math.floor(i / 2) + 0.5) / (N / 2)), a = t * 2.6 * Math.PI + (c ? Math.PI : 0), r = 0.1 + 0.8 * t; out.push([clip(r * Math.cos(a) + gauss(rng) * 0.025), clip(r * Math.sin(a) + gauss(rng) * 0.025), c]); }
        else { const s = c ? 1 : -1; out.push([clip(s * 0.42 + gauss(rng) * 0.2), clip(s * 0.36 + gauss(rng) * 0.24), c]); }
    }
    return out;
}

/** Şəbəkə: hidden = gizli qatların neyron sayları, məs. [] (tək neyron), [4], [6, 6]. W[l][j][i] — l-ci qatın j-ci neyronuna i-ci girişdən çəki. */
export function createNet(hidden = [], act = "tanh", seed = 1) {
    const sizes = [2, ...hidden.slice(0, LAYERS_MAX).map(h => Math.max(1, Math.min(H_MAX, Math.round(h)))), 1], rng = mulberry(seed * 2654435 + sizes.length * 97 + sizes.reduce((a, b) => a * 7 + b, 0));
    const W = [], B = [];
    for (let l = 1; l < sizes.length; l++) {
        const scale = (act === "relu" ? Math.sqrt(2) : 1) / Math.sqrt(sizes[l - 1]);
        W.push(Array.from({length: sizes[l]}, () => Array.from({length: sizes[l - 1]}, () => gauss(rng) * scale)));
        B.push(Array.from({length: sizes[l]}, () => (act === "relu" && l < sizes.length - 1 ? 0.1 : 0)));
    }
    return {sizes, act: Object.hasOwn(ACTS, act) ? act : "tanh", W, B, steps: 0};
}
export const clone = net => ({sizes: net.sizes.slice(), act: net.act, W: net.W.map(l => l.map(r => r.slice())), B: net.B.map(b => b.slice()), steps: net.steps});
export const paramCount = net => net.W.reduce((s, l) => s + l.length * (l[0].length + 1), 0);
const sig = z => 1 / (1 + Math.exp(-z));

/** İrəli keçid: bütün qatların çıxışları (a[0] — giriş, sonuncu — ehtimal). */
export function forward(net, x, y) {
    const a = [[x, y]], f = ACTS[net.act].f, L = net.W.length;
    for (let l = 0; l < L; l++) {
        const prev = a[l], Wl = net.W[l], out = new Array(Wl.length);
        for (let j = 0; j < Wl.length; j++) {
            let z = net.B[l][j];
            for (let i = 0; i < prev.length; i++) z += Wl[j][i] * prev[i];
            out[j] = l === L - 1 ? sig(z) : f(z);
        }
        a.push(out);
    }
    return a;
}
export const predict = (net, x, y) => { const a = forward(net, x, y); return a[a.length - 1][0]; };
/** Tək neyronun çıxışı (layer ≥ 1): həmin neyronun «gördüyü» səth üçün. */
export const unit = (net, x, y, layer, j) => forward(net, x, y)[layer][j];
const EPS = 1e-7;
const bce = (p, c) => -(c ? Math.log(Math.max(EPS, p)) : Math.log(Math.max(EPS, 1 - p)));
export function loss(net, data) { let s = 0; for (const d of data) s += bce(predict(net, d[0], d[1]), d[2]); return s / data.length; }
export function accuracy(net, data) { let ok = 0; for (const d of data) if ((predict(net, d[0], d[1]) >= 0.5 ? 1 : 0) === d[2]) ok++; return ok / data.length; }

/** Geri yayılma: itkinin bütün çəkilərə və sürüşmələrə görə orta qradiyenti. {W, B, loss} */
export function grad(net, data) {
    const L = net.W.length, dAct = ACTS[net.act].d;
    const gW = net.W.map(l => l.map(r => r.map(() => 0))), gB = net.B.map(b => b.map(() => 0));
    let total = 0;
    for (const d of data) {
        const a = forward(net, d[0], d[1]), p = a[L][0];
        total += bce(p, d[2]);
        let delta = [p - d[2]];                                    // sigmoid + çarpaz entropiya: ∂L/∂z = p − y
        for (let l = L - 1; l >= 0; l--) {
            const prev = a[l], Wl = net.W[l];
            for (let j = 0; j < Wl.length; j++) {
                gB[l][j] += delta[j];
                for (let i = 0; i < prev.length; i++) gW[l][j][i] += delta[j] * prev[i];
            }
            if (l > 0) {                                            // xətanı əvvəlki qata ötür: δᵢ = f′(aᵢ) · Σⱼ wⱼᵢ δⱼ
                const next = new Array(prev.length);
                for (let i = 0; i < prev.length; i++) { let s = 0; for (let j = 0; j < Wl.length; j++) s += Wl[j][i] * delta[j]; next[i] = s * dAct(prev[i]); }
                delta = next;
            }
        }
    }
    const n = data.length;
    for (let l = 0; l < L; l++) for (let j = 0; j < gW[l].length; j++) { gB[l][j] /= n; for (let i = 0; i < gW[l][j].length; i++) gW[l][j][i] /= n; }
    return {W: gW, B: gB, loss: total / n};
}
/** Ədədi qradiyent (mərkəzi fərq) — geri yayılmanı yoxlamaq üçün. */
export function numGrad(net, data, h = 1e-5) {
    const probe = (arr, i) => { const old = arr[i]; arr[i] = old + h; const up = loss(net, data); arr[i] = old - h; const dn = loss(net, data); arr[i] = old; return (up - dn) / (2 * h); };
    return {W: net.W.map(l => l.map(r => r.map((_, i) => probe(r, i)))), B: net.B.map(b => b.map((_, i) => probe(b, i)))};
}
/** Bir addım qradiyent enişi (tam dəst): w ← w − η·∂L/∂w. Addımdan ƏVVƏLKİ itkini qaytarır. */
export function step(net, data, lr) {
    const g = grad(net, data);
    for (let l = 0; l < net.W.length; l++) for (let j = 0; j < net.W[l].length; j++) {
        net.B[l][j] -= lr * g.B[l][j];
        for (let i = 0; i < net.W[l][j].length; i++) net.W[l][j][i] -= lr * g.W[l][j][i];
    }
    net.steps++;
    return g.loss;
}
/** n addım öyrət; {loss, acc} — sondakı vəziyyət. */
export function train(net, data, lr, n) { for (let i = 0; i < n; i++) step(net, data, lr); return {loss: loss(net, data), acc: accuracy(net, data)}; }
export const maxWeight = net => Math.max(0, ...net.W.flat(2).map(Math.abs), ...net.B.flat().map(Math.abs));
export const finite = net => net.W.flat(2).every(Number.isFinite) && net.B.flat().every(Number.isFinite);

// ── tapşırıqların yoxlaması ──────────────────────────────────────────────
export const GOAL = {linear: 0.97, linearSteps: 100, xorFailSteps: 300, xorFail: 0.8, xor: 0.97, xorUnits: 4, circle: 0.95, circleUnits: 3, spiral: 0.95, recover: 0.15};
/** Dağılma: itki sonsuz/qeyri-müəyyəndir və ya son 8 addımın ortası təsadüfi cavabdan (0,69) xeyli pisdir və əvvəlki minimumdan 2,5 dəfə böyükdür (tək sıçrayış sayılmır). */
export const BLOW_WINDOW = 8, BLOW_LEVEL = 1.2;
export function diverged(history) {
    const n = history.length;
    if (!n) return false;
    if (!Number.isFinite(history[n - 1])) return true;
    if (n < BLOW_WINDOW + 1) return false;
    let mean = 0, low = Infinity;
    for (let i = n - BLOW_WINDOW; i < n; i++) mean += history[i] / BLOW_WINDOW;
    for (let i = 0; i < n - BLOW_WINDOW; i++) if (history[i] < low) low = history[i];
    return mean >= BLOW_LEVEL && mean >= 2.5 * low;
}
const units = s => s.hidden.reduce((a, b) => a + b, 0);
export const checks = {
    /** s = {ds, hidden: [..], steps, acc, loss} */
    "linear": s => s.ds === "linear" && s.hidden.length === 0 && s.steps <= GOAL.linearSteps && s.steps > 0 && s.acc >= GOAL.linear,
    "xor-fail": s => s.ds === "xor" && s.hidden.length === 0 && s.steps >= GOAL.xorFailSteps && s.acc < GOAL.xorFail,
    "xor-solve": s => s.ds === "xor" && s.hidden.length === 1 && units(s) <= GOAL.xorUnits && s.acc >= GOAL.xor,
    "circle-min": s => s.ds === "circle" && s.hidden.length === 1 && units(s) <= GOAL.circleUnits && s.acc >= GOAL.circle,
    "spiral": s => s.ds === "spiral" && s.hidden.length === 2 && s.acc >= GOAL.spiral,
};
