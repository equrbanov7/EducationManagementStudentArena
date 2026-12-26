// «Sorğu və seçmə» modeli (saf JS): uydurma Sərinçay şəhərinin 5 000 sakini (5 məhəllə, hərəsində fikir payı başqadır),
// dörd seçmə üsulu (sadə təsadüfi, təbəqəli, rahat, könüllü cavab), sualın ifadəsi, qiymət və 95 %-lik etibarlılıq intervalı,
// təkrar sorğular seriyası (orta, səpələnmə, sürüşmə, intervalın tutma payı). Təsadüf çağırandan (rng) gəlir; rəqəmlər şərtidir.

export const POP = 5000, Z = 1.96, REPS = 300, SOFT = 0.22;      // SOFT: qəti fikri olmayan, sualın ifadəsinə uyan sakinlərin payı
export const NMIN = 20, NMAX = 1000, MARGIN = 0.04, MARGIN_N = 700;
export const DISTRICTS = [
    {id: "centre", name: "Mərkəz", share: 0.16, p: 0.9, x: 0.5, y: 0.47, r: 0.105, visit: 8, color: "#f2c66d"},
    {id: "north", name: "Şimal bağları", share: 0.22, p: 0.7, x: 0.36, y: 0.17, r: 0.13, visit: 1.2, color: "#a8d5a2"},
    {id: "river", name: "Çaykənarı", share: 0.2, p: 0.45, x: 0.8, y: 0.3, r: 0.12, visit: 1.5, color: "#9ccbe8"},
    {id: "works", name: "Fəhlə qəsəbəsi", share: 0.24, p: 0.12, x: 0.25, y: 0.76, r: 0.14, visit: 0.4, color: "#d9b8a0"},
    {id: "hills", name: "Təpəbaşı", share: 0.18, p: 0.25, x: 0.76, y: 0.78, r: 0.12, visit: 0.3, color: "#c9b7e2"},
];
export const METHODS = [
    {id: "srs", name: "Sadə təsadüfi", note: "Siyahıdan hər sakinin seçilmə şansı eynidir."},
    {id: "strat", name: "Təbəqəli", note: "Hər məhəllədən onun əhalidəki payına görə təsadüfi seçilir."},
    {id: "conv", name: "Rahat (mərkəzdə)", note: "Sorğuçu mərkəzi meydanda dayanır: ora çox gələnlər daha çox düşür."},
    {id: "vol", name: "Könüllü cavab", note: "Sorğu elan edilir, kim istəyir özü cavab verir: narazılar daha fəaldır."},
];
export const WORDINGS = [
    {id: 0, name: "Neytral", text: "Mərkəzi küçənin piyada zonasına çevrilməsini dəstəkləyirsinizmi?"},
    {id: 1, name: "Lehinə yönləndirən", text: "Uşaqların təhlükəsizliyi və təmiz hava üçün mərkəzi küçənin piyada zonasına çevrilməsini dəstəkləyirsinizmi?"},
    {id: -1, name: "Əleyhinə yönləndirən", text: "Tıxacı artıracaq və dükanlara ziyan vuracaq piyada zonasını dəstəkləyirsinizmi?"},
];
const FAIR = ["srs", "strat"];

export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = rng => (rng() + rng() + rng() + rng() - 2) * 1.732;

/** Şəhər: hər sakinin məhəlləsi, xəritədəki yeri, əsl fikri, qətiliyi, mərkəzə gəlmə və könüllü cavab çəkisi. */
export function createCity(seed) {
    const rng = seeded(seed), d = new Uint8Array(POP), yes = new Uint8Array(POP), firm = new Float32Array(POP), visit = new Float32Array(POP), loud = new Float32Array(POP), x = new Float32Array(POP), y = new Float32Array(POP);
    const sizes = DISTRICTS.map(q => Math.round(q.share * POP)); sizes[sizes.length - 1] += POP - sizes.reduce((a, b) => a + b, 0);
    let i = 0; const strata = [];
    DISTRICTS.forEach((q, k) => {
        const from = i, want = Math.round(q.p * sizes[k]);
        for (let n = 0; n < sizes[k]; n++, i++) {
            d[i] = k; yes[i] = n < want ? 1 : 0; firm[i] = rng(); visit[i] = q.visit * (0.5 + rng()); loud[i] = (yes[i] ? 1 : 3.2) * (0.5 + rng());
            const a = rng() * 6.2832, r = q.r * Math.sqrt(rng()) * (0.75 + 0.25 * Math.abs(gauss(rng))); x[i] = Math.max(0.02, Math.min(0.98, q.x + Math.cos(a) * r * 1.15)); y[i] = Math.max(0.03, Math.min(0.97, q.y + Math.sin(a) * r));
        }
        strata.push({from, size: sizes[k], p: want / sizes[k]});
    });
    let total = 0; for (let k = 0; k < POP; k++) total += yes[k];
    return {seed, n: POP, d, yes, firm, visit, loud, x, y, strata, p: total / POP};
}
/** Sakinin cavabı: yönləndirən sual qəti fikri olmayanları öz tərəfinə çəkir. */
export const answer = (city, i, w) => (w > 0 ? (city.yes[i] || city.firm[i] < SOFT ? 1 : 0) : w < 0 ? (city.yes[i] && city.firm[i] >= SOFT ? 1 : 0) : city.yes[i]);
export function shareUnder(city, w) { let s = 0; for (let i = 0; i < city.n; i++) s += answer(city, i, w); return s / city.n; }

function take(from, size, n, rng, out) {                       // from…from+size aralığından təkrarsız n nəfər
    const pool = new Int32Array(size); for (let i = 0; i < size; i++) pool[i] = from + i;
    for (let k = 0; k < n; k++) { const j = k + Math.floor(rng() * (size - k)), t = pool[k]; pool[k] = pool[j]; pool[j] = t; out.push(pool[k]); }
}
function weighted(weights, n, rng) {                           // çəkiyə mütənasib, təkrarsız (eksponensial saat üsulu)
    const key = new Float64Array(weights.length), order = new Int32Array(weights.length);
    for (let i = 0; i < weights.length; i++) { key[i] = -Math.log(1 - rng()) / weights[i]; order[i] = i; }
    return Array.from(order.sort((a, b) => key[a] - key[b]).subarray(0, n));
}
/** Təbəqəli seçmədə hər məhəllənin payı (ən böyük qalıq üsulu, cəmi n). */
export function allocate(city, n) {
    const raw = city.strata.map(s => n * s.size / city.n), out = raw.map(Math.floor); let left = n - out.reduce((a, b) => a + b, 0);
    raw.map((v, k) => [v - out[k], k]).sort((a, b) => b[0] - a[0]).forEach(([, k]) => { if (left-- > 0) out[k]++; });
    return out;
}
export const cleanN = n => Math.max(NMIN, Math.min(NMAX, Math.round((Number.isFinite(n) ? n : 100) / 20) * 20));
export function sample(city, method, n, rng) {
    const out = [];
    if (method === "strat") allocate(city, n).forEach((k, s) => take(city.strata[s].from, city.strata[s].size, k, rng, out));
    else if (method === "conv") return weighted(city.visit, n, rng);
    else if (method === "vol") return weighted(city.loud, n, rng);
    else take(0, city.n, n, rng, out);
    return out;
}
const fpc = (n, N) => Math.max(0, 1 - n / N);
/** Qiymət və 95 %-lik interval. Təbəqəli seçmədə xəta hər məhəllə üzrə ayrıca toplanır. */
export function estimate(city, idx, w, method) {
    const n = idx.length; let yes = 0; for (const i of idx) yes += answer(city, i, w);
    const p = yes / n; let v = p * (1 - p) / n * fpc(n, city.n);
    if (method === "strat") {
        const cnt = city.strata.map(() => [0, 0]); for (const i of idx) { cnt[city.d[i]][0]++; cnt[city.d[i]][1] += answer(city, i, w); }
        v = 0; city.strata.forEach((s, k) => { const [m, a] = cnt[k]; if (m > 1) { const q = a / m, W = s.size / city.n; v += W * W * q * (1 - q) / (m - 1) * fpc(m, s.size); } });
    }
    const se = Math.sqrt(v), margin = Z * se;
    return {n, yes, p, se, margin, lo: Math.max(0, p - margin), hi: Math.min(1, p + margin)};
}
/** Nəzəri səpələnmə (sadə təsadüfi seçmə): √(p(1−p)/n · (1 − n/N)). */
export const theorySd = (p, n, N = POP) => Math.sqrt(p * (1 - p) / n * fpc(n, N));

/** Seriya: eyni dizaynla reps sorğu. bias — orta qiymətin həqiqi paydan (neytral sual, bütün şəhər) fərqi. */
export function series(city, method, n, w, reps, rng) {
    const ests = []; let sum = 0, sq = 0, hit = 0;
    for (let r = 0; r < reps; r++) { const e = estimate(city, sample(city, method, n, rng), w, method); ests.push(e.p); sum += e.p; sq += e.p * e.p; if (e.lo <= city.p && city.p <= e.hi) hit++; }
    const mean = sum / reps, sd = Math.sqrt(Math.max(0, sq / reps - mean * mean) * reps / Math.max(1, reps - 1));
    return {m: method, n, w, reps, mean, sd, cover: hit / reps, bias: mean - city.p, ests};
}
export function histogram(ests, step = 0.02) { const bins = Array(Math.round(1 / step)).fill(0); for (const e of ests) bins[Math.min(bins.length - 1, Math.floor(e / step))]++; return bins; }

// ── tapşırıqların yoxlanması (runs — seriyaların siyahısı) ──
const pair = (runs, test) => runs.some(a => runs.some(b => a !== b && test(a, b)));
export const marginOk = (e, method, w) => !!e && FAIR.includes(method) && w === 0 && e.margin <= MARGIN + 1e-12 && e.n <= MARGIN_N;
export const rootN = runs => pair(runs, (a, b) => FAIR.includes(a.m) && a.m === b.m && a.w === b.w && b.n === 4 * a.n && a.sd / b.sd >= 1.7 && a.sd / b.sd <= 2.5);
export const biasShown = runs => pair(runs, (a, b) => a.m === "conv" && b.m === "conv" && a.w === 0 && b.w === 0 && b.n >= 2 * a.n && Math.abs(a.bias) >= 0.05 && Math.abs(b.bias) >= 0.05);
export const strataWin = runs => pair(runs, (a, b) => a.m === "srs" && b.m === "strat" && a.w === 0 && b.w === 0 && a.n === b.n && a.n >= 100 && b.sd <= 0.93 * a.sd);
export const wordingShift = runs => pair(runs, (a, b) => FAIR.includes(a.m) && a.m === b.m && a.w === 0 && b.w !== 0 && a.n === b.n && a.n >= 300 && Math.abs(b.mean - a.mean) >= 0.06);
export const coverage = runs => pair(runs, (a, b) => FAIR.includes(a.m) && a.w === 0 && a.cover >= 0.92 && a.cover <= 0.98 && b.m === "vol" && b.w === 0 && b.n >= 200 && b.cover < 0.5);
export function cleanRun(o) {
    if (!o || !METHODS.some(m => m.id === o.m) || ![0, 1, -1].includes(o.w)) return null; const f = k => Number.isFinite(o[k]);
    if (!["n", "mean", "sd", "cover", "bias"].every(f) || o.n < NMIN || o.n > NMAX || o.mean < 0 || o.mean > 1 || o.sd < 0 || o.sd > 1) return null;
    return {m: o.m, n: Math.round(o.n), w: o.w, reps: REPS, mean: o.mean, sd: o.sd, cover: Math.max(0, Math.min(1, o.cover)), bias: Math.max(-1, Math.min(1, o.bias))};
}
