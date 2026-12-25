// Furye sirləri — saf model: qapalı xəttin kompleks DFT-si (fırlanan dairələr) və periodik
// siqnalın harmonikləri. DOM, kətan və təsadüfi ədəd yoxdur — Node testləri birbaşa işlədir.
//   z(t) = Σ cₖ·e^{2πikt};   f(t) = Σ sₙ·sin(2πnt + φₙ);   Parseval: ⟨f²⟩ = Σ sₙ²/2.

export const SAMPLES = 512;          // xətt üzrə nöqtə sayı
export const MAX_CIRCLES = 200;
export const MAX_N = 99;             // siqnalda harmoniklərin ən böyük nömrəsi
export const BARS = 20;              // əllə çəkilən sütunlar
export const GIBBS = 0.0894898722;   // sıçrayışın payı: Si(π)/π − 1/2
const TAU = Math.PI * 2;

// ── fiqurlar ───────────────────────────────────────────────────────────

/** Nöqtələri xəttin uzunluğu üzrə bərabər addımlarla yenidən götürür (qapalı xətt). */
export function resample(points, n = SAMPLES) {
    const pts = points.filter((p, i) => !i || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 1e-9);
    if (pts.length < 3) return null;
    const len = [0];
    for (let i = 1; i <= pts.length; i++) {
        const a = pts[i - 1], b = pts[i % pts.length];
        len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = len[pts.length];
    if (!(total > 1e-6)) return null;
    const out = [];
    let j = 0;
    for (let i = 0; i < n; i++) {
        const s = (total * i) / n;
        while (j < pts.length - 1 && len[j + 1] < s) j++;
        const a = pts[j], b = pts[(j + 1) % pts.length], d = len[j + 1] - len[j];
        const k = d > 0 ? (s - len[j]) / d : 0;
        out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
    return out;
}

/** Qapalı xəttin uzunluğu. */
export function perimeter(points) {
    let s = 0;
    for (let i = 0; i < points.length; i++) { const a = points[i], b = points[(i + 1) % points.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    return s;
}

/** Fiquru verilmiş yarımölçüyə sığdırır, mərkəzi (0,0) olur. */
export function fit(points, half = 1) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = (2 * half) / Math.max(x1 - x0, y1 - y0, 1e-9);
    return points.map(p => [(p[0] - (x0 + x1) / 2) * k, (p[1] - (y0 + y1) / 2) * k]);
}

/** Qapalı hamar əyri (Katmull–Rom) nəzarət nöqtələrindən keçir. */
export function smooth(ctrl, per = 14) {
    const n = ctrl.length, out = [];
    for (let i = 0; i < n; i++) {
        const [a, b, c, d] = [ctrl[(i + n - 1) % n], ctrl[i], ctrl[(i + 1) % n], ctrl[(i + 2) % n]];
        for (let j = 0; j < per; j++) {
            const t = j / per, t2 = t * t, t3 = t2 * t;
            out.push([0, 1].map(q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)));
        }
    }
    return out;
}

const BUTA = [[0.05, 1], [-0.38, 0.93], [-0.66, 0.6], [-0.7, 0.2], [-0.5, -0.22], [-0.12, -0.55], [0.22, -0.82], [0.62, -0.98],
    [0.84, -0.82], [0.8, -0.6], [0.62, -0.56], [0.5, -0.66], [0.42, -0.46], [0.5, -0.12], [0.66, 0.26], [0.62, 0.66], [0.4, 0.92]];
const ISLAND = [[-0.95, 0.05], [-0.8, -0.18], [-0.86, -0.4], [-0.62, -0.46], [-0.5, -0.66], [-0.28, -0.58], [-0.12, -0.74], [0.08, -0.62],
    [0.2, -0.7], [0.42, -0.5], [0.38, -0.36], [0.6, -0.3], [0.7, -0.42], [0.9, -0.22], [0.98, 0.02], [0.8, 0.06], [0.72, 0.24], [0.84, 0.4],
    [0.6, 0.5], [0.44, 0.4], [0.32, 0.58], [0.4, 0.74], [0.16, 0.7], [0.02, 0.5], [-0.14, 0.56], [-0.2, 0.36], [-0.42, 0.44], [-0.5, 0.62], [-0.72, 0.5], [-0.66, 0.26]];

function star() {
    return Array.from({length: 10}, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1;
        return [Math.cos(a) * r, Math.sin(a) * r];
    });
}
function heart() {
    return Array.from({length: 240}, (_, i) => {
        const t = (i / 240) * TAU;
        return [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))];
    });
}
/** «Ə»: qalın xəttin konturu — mərkəz xətti yuxarı soldan sağa dolanıb sol ortaya, sonra köndələn çubuğa keçir. */
function schwa() {
    const rx = 0.72, ry = 0.86, w = 0.13, outer = [], inner = [];
    const from = -156, to = 180;                                  // dərəcə, saat əqrəbi istiqaməti (y aşağı)
    for (let a = from; a <= to; a += 4) {
        const c = Math.cos(a / 57.29578), s = Math.sin(a / 57.29578);
        outer.push([c * (rx + w), s * (ry + w)]);
        inner.push([c * (rx - w), s * (ry - w)]);
    }
    const y1 = 0.02, y0 = y1 - 2 * w, xr = Math.sqrt(1 - (y1 / (ry - w)) ** 2) * (rx - w) - 0.03;
    // xarici qövs → sol künc → çubuğun üstü → çubuğun altı → daxili qövs geriyə
    return [...outer, [-(rx + w), y0], [xr, y0], [xr, y1], ...inner.reverse()];
}

export const SHAPES = {
    buta: {label: "Buta", make: () => smooth(BUTA)},
    star: {label: "Ulduz", make: star},
    schwa: {label: "Ə hərfi", make: schwa},
    heart: {label: "Ürək", make: heart},
    island: {label: "Ada xəritəsi", make: () => smooth(ISLAND, 8)},
};

// ── kompleks DFT ──────────────────────────────────────────────────────

/** Nöqtələr → {dc, circles:[{k, re, im, amp, phase}] amplituda üzrə azalan sırada, total: Σ|c|²}. */
export function dft(points) {
    const M = points.length, circles = [];
    let dc = [0, 0], total = 0;
    const cos = new Float64Array(M), sin = new Float64Array(M);
    for (let i = 0; i < M; i++) { cos[i] = Math.cos((TAU * i) / M); sin[i] = Math.sin((TAU * i) / M); }
    for (let k = -M / 2; k < M / 2; k++) {
        let re = 0, im = 0;
        const step = ((k % M) + M) % M;
        for (let i = 0, q = 0; i < M; i++, q = (q + step) % M) {
            const x = points[i][0], y = points[i][1];
            re += x * cos[q] + y * sin[q];
            im += y * cos[q] - x * sin[q];
        }
        re /= M; im /= M;
        if (k === 0) { dc = [re, im]; continue; }
        const amp = Math.hypot(re, im);
        total += amp * amp;
        circles.push({k, re, im, amp, phase: Math.atan2(im, re)});
    }
    circles.sort((a, b) => b.amp - a.amp || Math.abs(a.k) - Math.abs(b.k));
    return {dc, circles, total};
}

/** İlk N dairənin t anında (0…1) ucu; muted — söndürülmüş tezliklər. */
export function tip(spec, N, t, muted) {
    let x = spec.dc[0], y = spec.dc[1];
    for (let i = 0; i < N && i < spec.circles.length; i++) {
        const c = spec.circles[i];
        if (muted?.has(c.k)) continue;
        const a = TAU * c.k * t, co = Math.cos(a), si = Math.sin(a);
        x += c.re * co - c.im * si; y += c.re * si + c.im * co;
    }
    return [x, y];
}

export function trace(spec, N, muted, M = SAMPLES) {
    return Array.from({length: M}, (_, i) => tip(spec, N, i / M, muted));
}

/** Nisbi orta kvadratik xəta: atılmış dairələrin enerjisi / bütün enerji (Parseval), 0…1. */
export function shapeError(spec, N, muted) {
    if (!(spec.total > 0)) return 0;
    let kept = 0;
    for (let i = 0; i < N && i < spec.circles.length; i++) if (!muted?.has(spec.circles[i].k)) kept += spec.circles[i].amp ** 2;
    return Math.sqrt(Math.max(0, 1 - kept / spec.total));
}

/** Xətanı həddən aşağı salan ən az dairə sayı. */
export function minCircles(spec, limit) {
    let kept = 0;
    for (let i = 0; i < spec.circles.length; i++) {
        kept += spec.circles[i].amp ** 2;
        if (Math.sqrt(Math.max(0, 1 - kept / spec.total)) <= limit) return i + 1;
    }
    return spec.circles.length;
}

// ── periodik siqnal ───────────────────────────────────────────────────

/** Hazır siqnalların n-ci harmoniki (sinus sırası, yüksəklik ±1). */
export const WAVES = {
    square: {label: "Kvadrat", s: n => (n % 2 ? 4 / (Math.PI * n) : 0), power: 1,
        f: t => (frac(t) < 0.5 ? 1 : -1)},
    saw: {label: "Mişar", s: n => (2 / Math.PI) * (n % 2 ? 1 : -1) / n, power: 1 / 3,
        f: t => { const x = frac(t + 0.5); return 2 * x - 1; }},
    triangle: {label: "Üçbucaq", s: n => (n % 2 ? (8 / Math.PI ** 2) * (n % 4 === 1 ? 1 : -1) / (n * n) : 0), power: 1 / 3,
        f: t => { const x = frac(t); return x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4; }},
};
const frac = t => t - Math.floor(t);

export function waveHarmonics(id) {
    const s = new Array(MAX_N + 1).fill(0), phi = new Array(MAX_N + 1).fill(0);
    if (WAVES[id]) for (let n = 1; n <= MAX_N; n++) s[n] = WAVES[id].s(n);
    return {s, phi};
}

export function partial(h, N, t) {
    let y = 0;
    for (let n = 1; n <= N; n++) if (h.s[n]) y += h.s[n] * Math.sin(TAU * n * t + h.phi[n]);
    return y;
}

/** Əllə çəkilmiş period (bərabər addımlı qiymətlər) → harmoniklər; sabit hədd atılır. */
export function analyse(values) {
    const M = values.length, s = new Array(MAX_N + 1).fill(0), phi = new Array(MAX_N + 1).fill(0);
    const mean = values.reduce((a, b) => a + b, 0) / M;
    for (let n = 1; n <= MAX_N && n < M / 2; n++) {
        let a = 0, b = 0;
        for (let i = 0; i < M; i++) { const w = (TAU * n * i) / M, v = values[i] - mean; a += v * Math.cos(w); b += v * Math.sin(w); }
        a *= 2 / M; b *= 2 / M;
        s[n] = Math.hypot(a, b); phi[n] = Math.atan2(a, b);
    }
    return {s, phi, mean, power: values.reduce((q, v) => q + (v - mean) ** 2, 0) / M};
}

export function power(h, N = MAX_N) { let e = 0; for (let n = 1; n <= N; n++) e += (h.s[n] * h.s[n]) / 2; return e; }

/** Enerjinin payını verən ən kiçik N. */
export function minHarmonic(h, total, share = 0.95) {
    let e = 0;
    for (let n = 1; n <= MAX_N; n++) { e += (h.s[n] * h.s[n]) / 2; if (e >= share * total - 1e-12) return n; }
    return MAX_N;
}

/** Qismi cəmin ən böyük qiyməti (sıçrayışın yanındakı zirvə sıx yoxlanır). */
export function peak(h, N) {
    let best = -Infinity, bt = 0;
    for (let i = 0; i < 1600; i++) { const v = partial(h, N, i / 1600); if (v > best) { best = v; bt = i / 1600; } }
    for (let d = 1 / 3200; d > 1e-7; d /= 2) for (const t of [bt - d, bt + d]) { const v = partial(h, N, t); if (v > best) { best = v; bt = t; } }
    return {t: bt, y: best};
}

/** Kvadrat əl ilə qurulub? İlk 4 tək harmonik 4/(πn) ± tol, cütlər və 9–20 arası artıqlar ≈ 0. */
export function isHandSquare(h, tol = 0.04) {
    for (let n = 1; n <= 8; n++) if (Math.abs(h.s[n] - WAVES.square.s(n)) > tol) return false;
    for (let n = 9; n <= MAX_N; n++) if (Math.abs(h.s[n]) > tol && Math.abs(h.s[n] - WAVES.square.s(n)) > tol) return false;
    return true;
}

// ── sirli siqnal: sadələşdirilmiş alət spektrləri ─────────────────────
export const TIMBRES = {
    ney: {label: "Ney", clue: "demək olar tək 1-ci harmonik", rule: n => (n === 1 ? 1 : 0.16 / (n * n))},
    klarnet: {label: "Klarnet", clue: "tək nömrələr güclü, cütlər zəif", rule: n => (n % 2 ? 0.95 / Math.pow(n, 0.8) : 0.05)},
    kamanca: {label: "Kamança", clue: "bütün nömrələr var, 1/n kimi azalır", rule: n => 0.8 / n},
    zurna: {label: "Zurna", clue: "3–5-ci harmoniklər 1-cidən güclüdür", rule: n => 0.62 * Math.exp(-((n - 4) ** 2) / 7) + 0.18 / n},
};

export function mystery(rng) {
    const ids = Object.keys(TIMBRES), id = ids[Math.floor(rng() * ids.length) % ids.length];
    const s = new Array(MAX_N + 1).fill(0), phi = new Array(MAX_N + 1).fill(0);
    for (let n = 1; n <= BARS; n++) { s[n] = TIMBRES[id].rule(n) * (0.92 + 0.16 * rng()); phi[n] = rng() * TAU; }
    return {id, h: {s, phi}};
}

/** Kiçik toxumlu təsadüfi ədəd generatoru (mulberry32). */
export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
