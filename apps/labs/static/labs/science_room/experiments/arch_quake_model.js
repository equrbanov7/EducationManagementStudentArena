// Zəlzələ və bina — hesab modeli (DOM-suz). Çoxmərtəbəli «sürüşmə» modeli: hər döşəmə bir kütlədir,
// hər mərtəbənin sütunları üfüqi yaydır. M·ü + C·u̇ + K·u = −M·a(yer), addım-addım Nyumark üsulu ilə
// (orta təcil, γ = 1/2, β = 1/4). u — təməl masasına nisbətən yerdəyişmədir. SI vahidləri.

export const G = 9.81, H = 3, H_TALL = 4.5, COLS = 6, E_C = 25e9, CRACKED = 0.5, ZETA = 0.03, STEP = 0.005;
/** Mərtəbənin nisbi əyilmə hədləri (FEMA 356, dəmir-beton karkas): çat, ağır zədə, uçma. */
export const LIMITS = [0.01, 0.02, 0.04];
const LEFT = [1, 0.7, 0.35, 0.05];                                  // zədədən sonra qalan sərtlik payı
export const FLOORS = [2, 7], ISO_T = 2.5, ISO_ZETA = 0.15, ISO_MAX = 0.35, DAMPER_C = 2.5e6;
export const COST = {brace: 15, damper: 20, tmd: 90, iso: 180};       // min ₼, bir mərtəbə / bir qurğu üçün
export const SOILS = {
    rock: {label: "Qaya", f: 3.6, z: 0.55},
    firm: {label: "Orta qrunt", f: 2.2, z: 0.45},
    soft: {label: "Yumşaq qrunt", f: 0.85, z: 0.25},
};
export const DEFAULT = Object.freeze({floors: 5, col: 40, mass: 100, tall: false, braces: [], dampers: [], iso: false, tmd: false, tmdT: 0.5, tmdMu: 3});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);

/** Yadda saxlanmış (bəlkə də xarab) təsviri etibarlı hala salır. */
export function cleanConfig(c) {
    const s = c && typeof c === "object" ? c : {}, D = DEFAULT, n = Math.round(num(s.floors, ...FLOORS, D.floors));
    const list = a => (Array.isArray(a) ? [...new Set(a)].filter(i => Number.isInteger(i) && i >= 0 && i < n).sort((x, y) => x - y) : []);
    return {floors: n, col: Math.round(num(s.col, 35, 60, D.col)), mass: Math.round(num(s.mass, 60, 180, D.mass)), tall: s.tall === true, braces: list(s.braces), dampers: list(s.dampers), iso: s.iso === true, tmd: s.tmd === true, tmdT: num(s.tmdT, 0.2, 2, D.tmdT), tmdMu: num(s.tmdMu, 1, 5, D.tmdMu)};
}
export const heightOf = (c, i) => (i === 0 && c.tall ? H_TALL : H);
/** Sütunların üfüqi sərtliyi: k = n · 12·E·I / h³, I = a⁴/12 (betonun çatlaması üçün 0,5·E·I). */
export const columnK = (col, h) => COLS * 12 * E_C * CRACKED * (col / 100) ** 4 / 12 / h ** 3;
/** Polad çarpaz dayaq (iki boru, A = 40 sm²): k = 2·E·A·cos²θ / L, aşırım 6 m. */
export function braceK(h) { const L = Math.hypot(6, h); return 2 * 200e9 * 40e-4 * (6 / L) ** 2 / L; }
export const storeyK = (c, i) => columnK(c.col, heightOf(c, i)) + (c.braces.includes(i) ? braceK(heightOf(c, i)) : 0);
export const costOf = c => c.braces.length * COST.brace + c.dampers.length * COST.damper + (c.tmd ? COST.tmd : 0) + (c.iso ? COST.iso : 0);

/** Simmetrik matrisin məxsusi qiymətləri (Yakobi fırlanmaları): [{w2, v}], artan sıra ilə. */
export function eigen(A0) {
    const n = A0.length, A = A0.map(r => r.slice()), V = A.map((_, i) => A.map((__, j) => +(i === j)));
    for (let sweep = 0; sweep < 60; sweep++) {
        let off = 0, diag = 0;
        for (let i = 0; i < n; i++) { diag += A[i][i] ** 2; for (let j = i + 1; j < n; j++) off += A[i][j] ** 2; }
        if (off <= 1e-22 * diag) break;
        for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
            if (!A[p][q]) continue;
            const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
            for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
            for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
            for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
        }
    }
    return A.map((_, i) => ({w2: A[i][i], v: V.map(r => r[i])})).sort((a, b) => a.w2 - b.w2);
}
function inverse(A0) {
    const n = A0.length, A = A0.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
    for (let i = 0; i < n; i++) {
        let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
        [A[i], A[p]] = [A[p], A[i]];
        const d = A[i][i]; for (let j = i; j < 2 * n; j++) A[i][j] /= d;
        for (let r = 0; r < n; r++) if (r !== i && A[r][i]) { const f = A[r][i]; for (let j = i; j < 2 * n; j++) A[r][j] -= f * A[i][j]; }
    }
    return A.map(r => r.slice(n));
}
const zeros = n => Array.from({length: n}, () => new Array(n).fill(0));
const spring = (K, i, j, k) => { K[j][j] += k; if (i >= 0) { K[i][i] += k; K[i][j] -= k; K[j][i] -= k; } };

/** Binanın matrisləri. Sərbəstlik sırası: [izolyator plitəsi?] döşəmələr [dam kütləsi?]. damage — mərtəbələrin zədəsi 0…3. */
export function assemble(cfg, damage = []) {
    const n = cfg.floors, b = cfg.iso ? 1 : 0, dof = n + b + (cfg.tmd ? 1 : 0), m = cfg.mass * 1000;
    const M = new Array(dof).fill(m), K = zeros(dof), C = zeros(dof), total = m * (n + b);
    const f0 = frame(cfg), a0 = 2 * ZETA * f0.w1 * f0.w2 / (f0.w1 + f0.w2), a1 = 2 * ZETA / (f0.w1 + f0.w2);   // Reley sönümü: 1-ci və 2-ci formada 3 %
    if (b) { const w = 2 * Math.PI / ISO_T; spring(K, -1, 0, w * w * total); spring(C, -1, 0, 2 * ISO_ZETA * w * total); }
    for (let i = 0; i < n; i++) {
        const lo = i + b - 1, k = storeyK(cfg, i);
        spring(K, lo, i + b, k * LEFT[damage[i] || 0]);
        spring(C, lo, i + b, k * a1 + (cfg.dampers.includes(i) ? DAMPER_C : 0));
        spring(C, b - 1, i + b, a0 * m);
    }
    if (cfg.tmd) {                                                    // Den-Hartoq sönümü, köklənmə periodunu istifadəçi verir
        const mu = cfg.tmdMu / 100, md = mu * m * n, w = 2 * Math.PI / cfg.tmdT, z = Math.sqrt(3 * mu / (8 * (1 + mu) ** 3));
        M[dof - 1] = md; spring(K, n + b - 1, dof - 1, md * w * w); spring(C, n + b - 1, dof - 1, 2 * z * md * w);
    }
    return {M, K, C, dof, b, n};
}
const modesOf = (M, K) => eigen(K.map((r, i) => r.map((v, j) => v / Math.sqrt(M[i] * M[j])))).map(e => {
    const v = e.v.map((x, i) => x / Math.sqrt(M[i])), top = v.reduce((a, x) => (Math.abs(x) > Math.abs(a) ? x : a), 0);
    return {T: 2 * Math.PI / Math.sqrt(e.w2), f: Math.sqrt(e.w2) / 2 / Math.PI, shape: v.map(x => x / top)};
});
/** Çılpaq karkasın (izolyatorsuz, kütləsiz) ilk iki bucaq tezliyi. */
function frame(cfg) {
    const n = cfg.floors, K = zeros(n), M = new Array(n).fill(cfg.mass * 1000);
    for (let i = 0; i < n; i++) spring(K, i - 1, i, storeyK(cfg, i));
    const e = modesOf(M, K);
    return {w1: 2 * Math.PI * e[0].f, w2: 2 * Math.PI * e[1].f, modes: e};
}
export const frameModes = cfg => frame(cfg).modes;
/** Məxsusi formalar. Dam kütləsi binanın öz perioduna qarışmasın deyə tmd nəzərə alınmır. */
export function modes(cfg, damage) { const s = assemble({...cfg, tmd: false}, damage); return modesOf(s.M, s.K).map(q => ({...q, shape: s.b ? q.shape : q.shape.slice()})); }

export function createSim(cfg) {
    let s, Ki, P;
    const sim = {
        t: 0, cfg, damage: new Array(cfg.floors).fill(0), peak: new Array(cfg.floors).fill(0), isoPeak: 0, fallen: -1, u: [], v: [], a: [],
        /** i-ci döşəmənin (0 — birinci mərtəbənin tavanı) yerə nisbətən yerdəyişməsi, m; i = −1 — təməl plitəsi. */
        floor: i => (i < 0 ? (s.b ? sim.u[0] : 0) : sim.u[i + s.b]),
        get roof() { return sim.floor(cfg.floors - 1); },
        get mass() { return cfg.tmd ? sim.u[s.dof - 1] - sim.roof : 0; },
        drift: i => (sim.floor(i) - sim.floor(i - 1)) / heightOf(cfg, i),
        build, rest() { sim.u = P.map(() => 0); sim.v = P.map(() => 0); sim.a = P.map(() => 0); },
        clearPeaks() { sim.peak.fill(0); sim.isoPeak = 0; sim.t = 0; },
        repair() { sim.damage.fill(0); sim.fallen = -1; build(); sim.rest(); sim.clearPeaks(); },
        /** Damı x qədər dartıb saxlamaq: dama qoyulmuş üfüqi qüvvənin statik forması. */
        pull(x) {
            const L = inverse(s.K), r = cfg.floors - 1 + s.b, f = x / L[r][r];
            sim.u = L.map(q => q[r] * f); sim.v.fill(0); sim.a.fill(0); sim.a[r] = -f / s.M[r];
        },
        step(ag, dt = STEP) {
            const {u, v, a} = sim, n = s.dof, k0 = 4 / dt / dt, k1 = 2 / dt, p = new Array(n);
            for (let i = 0; i < n; i++) { let q = -s.M[i] * ag + s.M[i] * (k0 * u[i] + 2 * k1 * v[i] + a[i]); for (let j = 0; j < n; j++) q += s.C[i][j] * (k1 * u[j] + v[j]); p[i] = q; }
            for (let i = 0; i < n; i++) {
                let x = 0; for (let j = 0; j < n; j++) x += Ki[i][j] * p[j];
                P[i] = x;
            }
            for (let i = 0; i < n; i++) { const d = P[i] - u[i], an = k0 * d - 2 * k1 * v[i] - a[i]; v[i] = k1 * d - v[i]; a[i] = an; u[i] = P[i]; }
            sim.t += dt;
            return check();
        },
    };
    function build() {
        s = assemble(cfg, sim.damage); const k0 = 4 / STEP / STEP, k1 = 2 / STEP;
        Ki = inverse(s.K.map((r, i) => r.map((v, j) => v + k1 * s.C[i][j] + (i === j ? k0 * s.M[i] : 0)))); P = new Array(s.dof).fill(0);
    }
    /** Yeni zədələr: [{i, level}]. */
    function check() {
        const out = [];
        for (let i = 0; i < cfg.floors; i++) {
            const d = Math.abs(sim.drift(i)); if (d > sim.peak[i]) sim.peak[i] = d;
            const lv = d >= LIMITS[2] ? 3 : d >= LIMITS[1] ? 2 : d >= LIMITS[0] ? 1 : 0;
            if (lv > sim.damage[i]) { sim.damage[i] = lv; out.push({i, level: lv}); if (lv === 3 && sim.fallen < 0) sim.fallen = i; }
        }
        if (s.b) sim.isoPeak = Math.max(sim.isoPeak, Math.abs(sim.u[0]));
        if (out.length) build();
        return out;
    }
    build(); sim.rest();
    return sim;
}

// ── yerin hərəkəti ─────────────────────────────────────────────────────────
export const STROKE = 0.1;                                            // masanın gedişi, ±m
/** Sinus silkələmə: təcil tələbi masanın gedişinə sığmırsa, azaldılır. Qaytarır {a, x, amp, disp}. */
export function sine(f, g) {
    const w = 2 * Math.PI * f, amp = Math.min(g * G, STROKE * w * w);
    return {amp, disp: amp / w / w, limited: g * G > STROKE * w * w, at: t => { const e = Math.min(1, t / 1.5), s = Math.sin(w * t); return {a: amp * e * s, x: -amp / w / w * e * s}; }};
}
export const SWEEP = {f0: 0.4, f1: 5, T: 120, g: 0.012};
/** Tezliyin loqarifmik süpürülməsi: 0,4 → 5 Hs, 40 s. */
export function sweep({f0, f1, T, g} = SWEEP) {
    const k = Math.log(f1 / f0) / T, f = t => f0 * Math.exp(k * t);
    return {dur: T, f, at(t) { const w = 2 * Math.PI * f(t), amp = Math.min(g * G, 0.02 * w * w), s = Math.sin(2 * Math.PI * (f(t) - f0) / k); return {a: amp * s, x: -amp / w / w * s}; }};
}
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Kanai–Tacimi spektri × Klou–Penzien süzgəci: qruntun hakim tezliyinə uyğun güc payı. */
export function soilPower(f, soil) {
    const {f: fg, z} = SOILS[soil], r = (f / fg) ** 2, q = (f / 0.25) ** 2;
    return (1 + 4 * z * z * r) / ((1 - r) ** 2 + 4 * z * z * r) * q * q / ((1 - q) ** 2 + 4 * 0.36 * q);
}
export const QUAKE_T = 20;
const envelope = t => (t < 3 ? (t / 3) ** 2 : t < 10 ? 1 : Math.exp(-0.32 * (t - 10)));
/** Süni zəlzələ yazısı: təsadüfi fazalı 90 harmonika. Eyni toxum — eyni yazı. pga — ən böyük təcil, g payı. */
export function quake(seed, soil, pga) {
    const r = rng(seed), N = 90, n = Math.round(QUAKE_T / STEP) + 1, a = new Float64Array(n), x = new Float64Array(n);
    let max = 0;
    for (let k = 0; k < N; k++) {
        const f = 0.15 * (60 ** ((k + r()) / N)), w = 2 * Math.PI * f, A = Math.sqrt(soilPower(f, soil) * f), ph = r() * 6.2832;
        for (let i = 0; i < n; i++) { const q = A * Math.sin(w * i * STEP + ph); a[i] += q; x[i] -= q / w / w; }
    }
    for (let i = 0; i < n; i++) { const e = envelope(i * STEP); a[i] *= e; x[i] *= e; max = Math.max(max, Math.abs(a[i])); }
    const s = pga * G / max; for (let i = 0; i < n; i++) { a[i] *= s; x[i] *= s; }
    return {dur: QUAKE_T, a, x, at(t) { const i = Math.min(n - 1, Math.round(t / STEP)); return {a: a[i], x: x[i]}; }};
}
/** Reaksiya spektri: periodu T olan tək kütlənin ən böyük mütləq təcili, g (sönüm 5 %). */
export function spectrum(rec, T, zeta = 0.05) {
    const w = 2 * Math.PI / T, k = w * w, c = 2 * zeta * w, h = STEP, ke = k + 2 * c / h + 4 / h / h;
    let u = 0, v = 0, a = 0, top = 0;
    for (let i = 0; i < rec.a.length; i++) {
        const p = -rec.a[i] + 4 / h / h * u + 4 / h * v + a + c * (2 / h * u + v), un = p / ke, d = un - u;
        a = 4 / h / h * d - 4 / h * v - a; v = 2 / h * d - v; u = un; top = Math.max(top, Math.abs(u));
    }
    return top * k / G;
}
/** Zəlzələni sonadək hesablayır (səhnəsiz): ən böyük əyilmələr. */
export function runQuake(cfg, rec) {
    const s = createSim(cfg);
    for (let i = 0; i < rec.a.length && s.fallen < 0; i++) s.step(rec.a[i]);
    return {peak: s.peak.slice(), max: Math.max(...s.peak), iso: s.isoPeak, damage: s.damage.slice(), fallen: s.fallen};
}
/** Qərarlaşmış sinus rejimində damın masaya nisbətən amplitudu / masanın amplitudu (addım-addım hesabla). */
export function steadyGain(cfg, f, g = 0.01, cycles = 60) {
    const s = createSim(cfg), q = sine(f, g), n = Math.round(cycles / f / STEP); let top = 0;
    for (let i = 0; i < n; i++) { s.step(q.at(i * STEP).a); if (i > n * 0.8) top = Math.max(top, Math.abs(s.roof)); }
    return top / q.disp;
}
/** Eyni bina, eyni silkələmə — yalnız göstərilən sahələr fərqlidir. */
export function same(a, b, except = []) { return Object.keys(DEFAULT).every(k => except.includes(k) || JSON.stringify(a[k]) === JSON.stringify(b[k])); }
export const EXAM = {floors: 6, col: 40, mass: 100, tall: true, pga: 0.3, seed: 4, limit: LIMITS[0], budget: 80};
/** Baş sınağın binası: 6 mərtəbə, hündür açıq birinci mərtəbə. */
export const isExam = c => c.floors === EXAM.floors && c.col === EXAM.col && c.mass === EXAM.mass && c.tall;
