// «İnvestisiya portfeli» modeli (saf JS). Uydurma aktivlər, illik göstəricilər (%): orta gəlir μ, risk σ (standart kənarlaşma).
//   portfel gəliri  μp = Σ wᵢμᵢ,   riski  σp = √(Σᵢ Σⱼ wᵢ wⱼ σᵢ σⱼ ρᵢⱼ),   Şarp əmsalı S = (μp − rf)/σp.
// Səmərəli sərhəd (paylar mənfi ola bilməz) dəqiq tapılır: 5 riskli aktivin 31 alt çoxluğunun hər birində
// Laqranj şərtləri xətti sistem kimi həll olunur, uyğun gələnlərdən ən az risklisi götürülür.

export const ASSETS = [
    {id: "stock", name: "Səhm", mu: 10, sd: 18, color: "#3f7fc4"},
    {id: "bond", name: "İstiqraz", mu: 6, sd: 6, color: "#5fa777"},
    {id: "gold", name: "Qızıl", mu: 6.5, sd: 16, color: "#e0ad3a"},
    {id: "oil", name: "Neft şirkəti", mu: 11, sd: 28, color: "#6d5a4c"},
    {id: "tech", name: "Texnologiya", mu: 14, sd: 30, color: "#b5567a"},
    {id: "cash", name: "Nağd", mu: 4, sd: 0, color: "#b9c4c9"},
];
export const RF = 4, N = ASSETS.length, RISKY = 5, MONTHS = 120, START = 10000;
const CORR = [
    [1, 0.10, 0.00, 0.50, 0.75],
    [0.10, 1, 0.20, -0.10, 0.00],
    [0.00, 0.20, 1, 0.15, -0.05],
    [0.50, -0.10, 0.15, 1, 0.30],
    [0.75, 0.00, -0.05, 0.30, 1],
];
const STORM = {k: 0.7, members: [0, 3, 4], vol: [1.6, 1.2, 1.3, 1.6, 1.6], mu: [-35, 1, 4, -45, -45, 4]};   // böhran ilinin orta gəliri

export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const gauss = rng => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(6.283185307179586 * rng());

/** Korrelyasiya: böhranda səhm, neft və texnologiya birlikdə hərəkət edir (ρ → 0,3ρ + 0,7); pair — səhm–qızıl üçün öz dəyəri. */
export function correlation({storm = false, pair = null} = {}) {
    const r = CORR.map(row => row.slice());
    if (storm) for (const i of STORM.members) for (const j of STORM.members) if (i !== j) r[i][j] = (1 - STORM.k) * r[i][j] + STORM.k;
    if (pair != null) { r[0][2] = r[2][0] = pair; }
    return r;
}
export function covariance(opts = {}) {
    const r = correlation(opts), s = ASSETS.slice(0, RISKY).map((a, i) => a.sd * (opts.storm ? STORM.vol[i] : 1));
    return r.map((row, i) => row.map((v, j) => v * s[i] * s[j]));
}
/** w — faizlə (cəmi 100). */
export function stats(w, cov) {
    let mu = 0, v = 0;
    for (let i = 0; i < N; i++) mu += w[i] / 100 * ASSETS[i].mu;
    for (let i = 0; i < RISKY; i++) for (let j = 0; j < RISKY; j++) v += w[i] * w[j] / 1e4 * cov[i][j];
    const sd = Math.sqrt(Math.max(0, v));
    return {mu, sd, sharpe: sd > 0.05 ? (mu - RF) / sd : 0};
}
export function solve(A, b) {
    const n = b.length, m = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
        let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
        if (Math.abs(m[p][c]) < 1e-10) return null;
        [m[c], m[p]] = [m[p], m[c]];
        for (let r = 0; r < n; r++) if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k]; }
    }
    return m.map((r, i) => r[n] / r[i]);
}
const SUBSETS = Array.from({length: 31}, (_, k) => [0, 1, 2, 3, 4].filter(i => (k + 1) >> i & 1));
const expand = (sub, x) => { const w = Array(N).fill(0); sub.forEach((i, k) => { w[i] = 100 * x[k]; }); return w; };
const okay = x => x && x.every(v => v >= -1e-9 && Number.isFinite(v));

/** Verilmiş gəlir üçün ən az riskli portfel (yalnız riskli aktivlər, qısa satış yoxdur). target = null → qlobal minimum. */
export function minRisk(cov, target = null) {
    let best = null;
    for (const s of SUBSETS) {
        const n = s.length, k = target == null ? 1 : 2;
        if (n < k && Math.abs(ASSETS[s[0]].mu - target) > 1e-9) continue;
        let x;
        if (n < k) x = [1];
        else {
            const A = [], b = [];
            for (let i = 0; i < n; i++) { A.push([...s.map(j => cov[s[i]][j]), 1, ...(k === 2 ? [ASSETS[s[i]].mu] : [])]); b.push(0); }
            A.push([...s.map(() => 1), ...Array(k).fill(0)]); b.push(1);
            if (k === 2) { A.push([...s.map(i => ASSETS[i].mu), 0, 0]); b.push(target); }
            x = solve(A, b)?.slice(0, n);
        }
        if (!okay(x)) continue;
        const w = expand(s, x), st = stats(w, cov);
        if (!best || st.sd < best.sd - 1e-12) best = {w, ...st};
    }
    return best;
}
/** Ən böyük Şarp əmsallı (toxunma) portfeli. */
export function tangency(cov) {
    let best = null;
    for (const s of SUBSETS) {
        const x = solve(s.map(i => s.map(j => cov[i][j])), s.map(i => ASSETS[i].mu - RF));
        if (!okay(x)) continue;
        const sum = x.reduce((a, b) => a + b, 0), w = expand(s, x.map(v => v / sum)), st = stats(w, cov);
        if (!best || st.sharpe > best.sharpe) best = {w, ...st};
    }
    return best;
}
export function frontier(cov, steps = 48) {
    const g = minRisk(cov), top = 14, out = [];
    for (let k = 0; k <= steps; k++) { const p = minRisk(cov, g.mu + (top - g.mu) * k / steps); if (p) out.push(p); }
    return out;
}
export function cloud(cov, count, rng) {
    return Array.from({length: count}, () => {
        const keep = 2 + Math.floor(rng() * 4), w = Array(N).fill(0);
        for (let k = 0; k < keep; k++) w[Math.floor(rng() * RISKY)] += -Math.log(1 - rng());
        const s = w.reduce((a, b) => a + b, 0);
        const st = stats(w.map(v => 100 * v / s), cov);
        return [st.sd, st.mu, st.sharpe];
    });
}

/** Standart normal paylanma funksiyası (Abramovits–Stiqan 7.1.26 erf, xəta < 1,5·10⁻⁷). */
export function normCdf(z) {
    const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
    const e = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? (1 + e) / 2 : (1 - e) / 2;
}
/** Bir ildə ziyan ehtimalı və 95 % VaR (10 000 ₼-dan). */
export const lossProb = s => (s.sd < 1e-6 ? (s.mu < 0 ? 1 : 0) : normCdf(-s.mu / s.sd));
export const valueAtRisk = (s, money = START) => Math.max(0, money * (1.6448536 * s.sd - s.mu) / 100);

/** 10 illik Monte-Karlo: aylıq normal gəlir, hər ay paylar bərpa olunur; storm — birinci il böhrandır. */
export function simulate(w, {storm = false, pair = null, paths = 2000, seed = 1} = {}) {
    const calm = stats(w, covariance({pair})), bad = stats(w, covariance({storm: true, pair}));
    const badMu = w.reduce((s, v, i) => s + v / 100 * STORM.mu[i], 0), rng = seeded(seed);
    const cols = Array.from({length: MONTHS + 1}, () => new Float64Array(paths)), sample = [];
    let lossYear = 0;
    for (let p = 0; p < paths; p++) {
        let v = START; cols[0][p] = v; const line = p < 6 ? [v] : null;
        for (let m = 1; m <= MONTHS; m++) {
            const s = storm && m <= 12 ? {mu: badMu, sd: bad.sd} : calm;
            v *= Math.max(0.02, 1 + s.mu / 1200 + s.sd / 100 / Math.sqrt(12) * gauss(rng));
            cols[m][p] = v; if (line) line.push(v);
            if (m === 12 && v < START) lossYear++;
        }
        if (line) sample.push(line);
    }
    const fan = cols.map(c => { const s = c.sort(), q = k => s[Math.min(paths - 1, Math.floor(k * paths))]; return [q(0.05), q(0.25), q(0.5), q(0.75), q(0.95)]; });
    return {fan, sample, lossYear: lossYear / paths, end: fan[MONTHS]};
}

/** Payları düzgün hala gətirir: 0…100, cəmi 100, tam faiz. */
export function cleanWeights(raw, fallback) {
    if (!Array.isArray(raw) || raw.length !== N || !raw.every(v => Number.isFinite(v) && v >= 0)) return fallback.slice();
    const sum = raw.reduce((a, b) => a + b, 0);
    if (sum <= 0) return fallback.slice();
    const w = raw.map(v => Math.round(100 * v / sum));
    w[w.indexOf(Math.max(...w))] += 100 - w.reduce((a, b) => a + b, 0);
    return w;
}
/** Bir payı dəyişir, qalanları öz nisbətində uyğunlaşdırır. */
export function setWeight(w, i, value, allowed = null) {
    const v = Math.max(0, Math.min(100, Math.round(value))), can = k => k !== i && (!allowed || allowed.includes(k));
    let rest = w.reduce((s, x, k) => s + (can(k) ? x : 0), 0); const out = Array(N).fill(0); out[i] = v;
    const idx = w.map((_, k) => k).filter(can);
    if (!idx.length) { out[i] = 100; return out; }
    const exact = idx.map(k => (rest > 0 ? w[k] / rest : 1 / idx.length) * (100 - v));
    idx.forEach((k, j) => { out[k] = Math.floor(exact[j]); });
    let left = 100 - out.reduce((a, b) => a + b, 0);
    for (const j of exact.map((x, q) => q).sort((a, b) => (exact[b] % 1) - (exact[a] % 1))) { if (left-- <= 0) break; out[idx[j]]++; }
    return out;
}

// ── tapşırıqlar ─────────────────────────────────────────────────────
export function diversified(w, cov) {
    const held = ASSETS.map((a, i) => i).filter(i => i < RISKY && w[i] >= 10);
    if (held.length < 2 || w[5] > 0 || w.some((v, i) => i < RISKY && v > 0 && v < 10)) return false;
    return stats(w, cov).sd <= Math.min(...held.map(i => Math.sqrt(cov[i][i]))) - 1;
}
export const nearMinimum = (w, cov) => w[5] === 0 && stats(w, cov).sd <= minRisk(cov).sd * 1.02;
export const nearTangency = (w, cov) => w[5] < 100 && stats(w, cov).sharpe >= 0.98 * tangency(cov).sharpe;
export const stormProof = w => { const s = stats(w, covariance({storm: true})); return s.sd <= 9 && s.mu >= 7; };
export const fiveLoss = (w, cov) => { const s = stats(w, cov), p = lossProb(s); return p >= 0.045 && p <= 0.055 && s.mu >= 5.3; };
export const perfectHedge = (w, pair) => pair <= -0.999 && w[0] >= 10 && w[2] >= 10 && w[0] + w[2] === 100 && stats(w, covariance({pair})).sd < 0.5;
