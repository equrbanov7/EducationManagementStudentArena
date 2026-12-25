// Dalğa optikası — təmiz model (DOM yoxdur). Fraunhofer difraksiyası, kiçik bucaqlar:
//   I(x) = sinc²(α)·[sin(Nβ)/(N·sin β)]²,  α = π·a·x/(λL),  β = π·d·x/(λL)
// Vahidlər: λ — nm, d və a — mm, L — m, x — mm.
export const LIMITS = {lam: [400, 700], d: [0.1, 0.5], a: [0.02, 0.16], L: [0.5, 3], N: [3, 40]};
export const HALF = 29;                     // ekranın yarısı, mm
export const DUAL = [620, 650];             // «qoşa lazer» xətləri, nm

export const clampTo = (v, [lo, hi], def) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(lo, Math.min(hi, Number(v))) : def);

/** Ölçüsüz faza: s·x/(λL) — s və x mm, λ nm, L m. */
export const phase = (s, x, lam, L) => (s * x * 1e3) / (lam * L);

export function sinc(z) { return Math.abs(z) < 1e-7 ? 1 : Math.sin(z) / z; }

/** N yarığın normalanmış çoxşüalı amplitudu (işarəli), baş maksimumda ±1. */
export function comb(N, b) {
    const s = Math.sin(b);
    if (Math.abs(s) < 1e-6) return Math.cos(N * b) / Math.cos(b);
    return Math.sin(N * b) / (N * s);
}

/** İşarəli amplitud; q = x/(λL) miqyassız deyil, 1/mm (d·q — yol fərqi/λ). */
export function amplitude(N, d, a, q) {
    return sinc(Math.PI * a * q) * (N > 1 ? comb(N, Math.PI * d * q) : 1);
}

/** Bir dalğa uzunluğu üçün nisbi intensivlik (mərkəzdə 1). detect: yarıq bilinirsə müdaxilə yoxdur. */
export function intensity({N, d, a, L, detect}, lam, x) {
    const q = 1e3 * x / (lam * L);
    const e = sinc(Math.PI * a * q) ** 2;
    if (N < 2 || detect) return e;
    return e * comb(N, Math.PI * d * q) ** 2;
}

/** Qonşu parlaq zolaqların məsafəsi, mm. */
export const fringe = ({d, L}, lam) => (lam * L) / (d * 1e3);
/** Tək yarığın mərkəzi maksimumunun eni, mm. */
export const centralWidth = ({a, L}, lam) => (2 * lam * L) / (a * 1e3);
/** Ölçülən Δx-dən λ, nm. */
export const lambdaFrom = (dx, {d, L}) => (dx * d * 1e3) / L;

/** m-ci maksimum itirmi (difraksiya minimumu üstünə düşür)? */
export function isMissing(m, {d, a}) { return m > 0 && sinc(Math.PI * a * m / d) ** 2 < 5e-4; }

/** Reley şərti: m·N ≥ λ/Δλ. */
export function resolves(m, N, [l1, l2] = DUAL) { return m * N >= ((l1 + l2) / 2) / Math.abs(l2 - l1); }

/** Ekran sütunu: n piksel üzrə orta intensivlik (hər pikseldə `ss` nöqtə) — dar zirvələr itmir. */
export function profile(st, lam, n, ss = 8) {
    const out = new Float32Array(n), step = (2 * HALF) / n;
    for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = 0; k < ss; k++) s += intensity(st, lam, -HALF + (i + (k + 0.5) / ss) * step);
        out[i] = s / ss;
    }
    return out;
}

/** Ehtimal paylanmasından foton seçən funksiya: rng() → x, mm. */
export function sampler(st, lam, n = 1160) {
    const p = profile(st, lam, n, 4), cdf = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) cdf[i + 1] = cdf[i] + p[i];
    const total = cdf[n];
    return u => {
        const t = Math.max(0, Math.min(0.999999, u)) * total;
        let lo = 0, hi = n;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cdf[m] <= t) lo = m; else hi = m; }
        const f = (t - cdf[lo]) / Math.max(1e-12, cdf[lo + 1] - cdf[lo]);
        return -HALF + ((lo + f) * 2 * HALF) / n;
    };
}

/** Zolaqların görünmə dərəcəsi V (0…1): iki yarıqda <cos(2πx/Δx)> = V/2. */
export function visibility(sumCos, n) { return n ? Math.max(0, Math.min(1, (2 * sumCos) / n)) : 0; }

/** Kiçik təkrarlana bilən təsadüfi ədəd mənbəyi. */
export function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
