// «Stroop effekti» modeli (saf JS): sınaq ardıcıllığı, reaksiya vaxtının statistikası, Uelç t-testi, Hik qanunu.
// Tək iştirakçının sınaqları müqayisə olunur, yəni nəticə yalnız həmin adam haqqındadır, bütün insanlar haqqında yox.

export const COLORS = [
    {id: 0, word: "QIRMIZI", name: "qırmızı", ink: "#ff5148", safe: "#ff7a1f"},
    {id: 1, word: "YAŞIL", name: "yaşıl", ink: "#2fc86b", safe: "#12b890"},
    {id: 2, word: "GÖY", name: "göy", ink: "#4f92ff", safe: "#3f9be8"},
    {id: 3, word: "SARI", name: "sarı", ink: "#ffd43b", safe: "#f7ec55"},
];
export const NEUTRAL = ["MASA", "QAPI", "KİTAB", "PƏNCƏRƏ"];
export const TYPES = [
    {id: "con", name: "Uyğun", color: "#35b57a"}, {id: "neu", name: "Neytral", color: "#8fa3b8"}, {id: "inc", name: "Uyğunsuz", color: "#ef6a4a"},
];
export const FAST = 200, SLOW = 2500;              // ms: bundan tez cavab gözləmədir, bundan gec cavab sayılmır
export const PRACTICE = 8, BLOCK = 30, HICK_N = [1, 2, 4], HICK_TRIALS = 12;

export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (list, rng) => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
/** Eyni açar iki dəfə dalbadal gəlməsin (təkrar reaksiyanı süni sürətləndirir). */
function spread(list, rng, key) {
    for (let tries = 0; tries < 200; tries++) {
        const rest = shuffle(list.slice(), rng), out = [];
        while (rest.length) {
            const left = {}; for (const x of rest) left[key(x)] = (left[key(x)] || 0) + 1;
            const free = rest.filter(x => !out.length || key(x) !== key(out[out.length - 1])); if (!free.length) break;
            const must = free.find(x => left[key(x)] * 2 > rest.length);      // çox qalan rəng gecikməsin
            const pick = must || free[0]; out.push(pick); rest.splice(rest.indexOf(pick), 1);
        }
        if (!rest.length) return out;
    }
    return list;
}
/** Tarazlı blok: hər növdən n/3, boya rəngləri bərabər paylanır. word — sözün mənası (neytralda −1). target — düzgün açar.
 *  reading = true: tapşırıq sözü oxumaqdır, neytral növ rəngsiz (ağ) yazılmış rəng adıdır (ink = −1). */
export function makeBlock(n, seed, reading = false) {
    const rng = seeded(seed), list = [];
    for (let k = 0; k < n; k++) {
        const type = TYPES[k % 3].id, base = Math.floor(k / 3) % 4, other = (base + 1 + Math.floor(rng() * 3)) % 4;
        const t = {type, ink: base, word: type === "con" ? base : type === "inc" ? other : -1, text: ""};
        if (reading) { t.word = base; t.ink = type === "con" ? base : type === "inc" ? other : -1; }
        t.text = t.word < 0 ? NEUTRAL[Math.floor(rng() * NEUTRAL.length)] : COLORS[t.word].word;
        t.target = reading ? t.word : t.ink; list.push(t);
    }
    return spread(list, rng, t => t.target);
}
export function hickBlock(n, seed) {
    const rng = seeded(seed), list = Array.from({length: HICK_TRIALS}, (_, k) => ({n, target: k % n}));
    shuffle(list, rng); for (const t of list) t.wait = 700 + Math.round(rng() * 1100);     // təxmin etməmək üçün təsadüfi gözləmə
    return list;
}

// ── statistika ──────────────────────────────────────────────────────
export const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
export function sd(v) { if (v.length < 2) return 0; const m = mean(v); return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)); }

function lnGamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, s = 1.000000000190015; const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
    for (const k of c) s += k / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
}
/** Natamam beta funksiyası I_x(a, b) — kəsilməz kəsr (Lents üsulu). */
export function betaInc(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    if (x > (a + 1) / (a + b + 2)) return 1 - betaInc(1 - x, b, a);
    const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    const tiny = 1e-300; let c = 1, d = 1 - (a + b) * x / (a + 1); d = 1 / (Math.abs(d) < tiny ? tiny : d); let h = d;
    for (let m = 1; m < 300; m++) {
        for (const k of [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))]) {
            d = 1 + k * d; d = 1 / (Math.abs(d) < tiny ? tiny : d); c = 1 + k / c; if (Math.abs(c) < tiny) c = tiny; h *= d * c;
        }
        if (Math.abs(d * c - 1) < 1e-13) break;
    }
    return front * h / a;
}
export const tCdf = (t, df) => { const p = betaInc(df / (df + t * t), df / 2, 0.5) / 2; return t > 0 ? 1 - p : p; };
/** Uelç t-testi (dispersiyalar bərabər sayılmır) və Koen d (birləşmiş standart kənarlaşma ilə). */
export function welch(a, b) {
    if (a.length < 5 || b.length < 5) return null;
    const va = sd(a) ** 2 / a.length, vb = sd(b) ** 2 / b.length, diff = mean(a) - mean(b), se = Math.sqrt(va + vb);
    if (!(se > 0)) return null;
    const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1)), t = diff / se;
    const pooled = Math.sqrt(((a.length - 1) * sd(a) ** 2 + (b.length - 1) * sd(b) ** 2) / (a.length + b.length - 2));
    return {diff, t, df, p: Math.min(1, 2 * (1 - tCdf(Math.abs(t), df))), d: diff / pooled, lo: diff - quantileT(df) * se, hi: diff + quantileT(df) * se};
}
export function quantileT(df, p = 0.975) { let lo = 0, hi = 60; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (tCdf(m, df) < p) lo = m; else hi = m; } return (lo + hi) / 2; }

/** sınaq: [növ indeksi, RT, düzgün 0/1]. Orta vaxta yalnız düzgün və 200–2500 ms arası cavablar girir. */
export function analyse(trials) {
    const out = {n: trials.length};
    TYPES.forEach((type, i) => {
        const all = trials.filter(t => t[0] === i), rts = all.filter(t => t[2] === 1 && t[1] >= FAST && t[1] <= SLOW).map(t => t[1]);
        out[type.id] = {n: all.length, rts, mean: rts.length ? mean(rts) : null, sd: sd(rts), err: all.length ? all.filter(t => t[2] !== 1).length / all.length : 0};
    });
    out.correct = trials.length ? trials.filter(t => t[2] === 1).length / trials.length : 0;
    out.test = welch(out.inc.rts, out.con.rts);
    return out;
}
export const sizeClass = d => (Math.abs(d) < 0.5 ? "small" : Math.abs(d) < 0.8 ? "medium" : "large");
/** Skripka forması üçün Qauss nüvəli sıxlıq (Silverman eni). */
export function density(v, grid) {
    if (v.length < 2) return grid.map(() => 0);
    const h = Math.max(15, 1.06 * sd(v) * v.length ** -0.2);
    return grid.map(x => v.reduce((s, q) => s + Math.exp(-0.5 * ((x - q) / h) ** 2), 0) / (v.length * h * 2.5066282746));
}
/** Hik qanunu: RT = a + b·log₂n, ən kiçik kvadratlar. points: [[n, RT]…] */
export function hickFit(points) {
    if (points.length < 2) return null;
    const xs = points.map(p => Math.log2(p[0])), ys = points.map(p => p[1]), mx = mean(xs), my = mean(ys);
    const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0), b = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / sxx;
    return {a: my - b * mx, b};
}
/** Saxlanmış sınaqları yoxlayır. */
export const cleanTrials = raw => (Array.isArray(raw) ? raw.filter(t => Array.isArray(t) && t.length === 3 && [0, 1, 2].includes(t[0]) && Number.isFinite(t[1]) && t[1] >= 0 && (t[2] === 0 || t[2] === 1)).slice(0, 2 * BLOCK) : []);
