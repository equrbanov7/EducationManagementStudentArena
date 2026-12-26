// «Koalisiya hökuməti» — təmiz model (DOM yoxdur). Uydurma 101 yerlik parlament, 7 partiya, ideoloji ox 0…10.
// Qalib və minimal qalib koalisiyalar, ideoloji bağlılıq (Akselrod), portfellərin mütənasib bölgüsü (Qemson qaydası),
// Banzaf güc indeksi və etimad səsverməsi. Partiyalar və rəqəmlər uydurmadır.

export const SEATS = 101, QUOTA = 51, PORTFOLIOS = 12;
export const PARTIES = [
    {id: "yarpaq", name: "Yarpaq", pos: 1, color: "#4fae7a"},
    {id: "cinar", name: "Çinar", pos: 3, color: "#d9605a"},
    {id: "korpu", name: "Körpü", pos: 4.5, color: "#e0a23a"},
    {id: "bulaq", name: "Bulaq", pos: 5.5, color: "#49b8c4"},
    {id: "gunes", name: "Günəş", pos: 6.5, color: "#f0c14b"},
    {id: "dag", name: "Dağ", pos: 8, color: "#4f8fd6"},
    {id: "deniz", name: "Dəniz", pos: 9.5, color: "#8d7bc9"},
];
export const IDS = PARTIES.map(p => p.id);
const DEFAULT = [9, 27, 12, 6, 24, 15, 8];
const N = PARTIES.length, idx = id => IDS.indexOf(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function seeded(seed) { let a = (Math.abs(Math.round(seed)) % 2147483646) + 1; for (let k = 0; k < 3; k++) a = (a * 16807) % 2147483647; return () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646; }; }

/** Ən böyük qalıq üsulu: `total` yeri çəkilərə mütənasib bölür. */
export function largestRemainder(weights, total) {
    const sum = weights.reduce((a, b) => a + b, 0) || 1, quota = weights.map(w => (w * total) / sum), out = quota.map(Math.floor);
    const order = quota.map((q, i) => [q - Math.floor(q), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (let k = 0, left = total - out.reduce((a, b) => a + b, 0); k < left; k++) out[order[k][1]]++;
    return out;
}
/** Parlament: seçki 0 — sabit nümunə; başqa nömrələr toxumdan yaranır (tək partiya çoxluq almır, bütün tapşırıqlar həll olunur). */
export function parliament(election = 0) {
    if (!election) return {election: 0, seats: DEFAULT.slice()};
    for (let k = 0; k < 400; k++) {
        const rng = seeded(election * 7919 + k * 104729), weights = PARTIES.map(() => 0.25 + rng() * rng() * 2.2), seats = largestRemainder(weights, SEATS);
        const par = {election, seats};
        const top = Math.max(...seats);
        if (Math.min(...seats) >= 3 && top <= 40 && seats.filter(v => v === top).length === 1 && solvable(par)) return par;
    }
    return {election, seats: DEFAULT.slice()};
}
export const seatOf = (par, id) => par.seats[idx(id)] || 0;
const mask = ids => ids.reduce((m, id) => (idx(id) >= 0 ? m | (1 << idx(id)) : m), 0);
const idsOf = m => IDS.filter((_, i) => m & (1 << i));
const seatsM = (par, m) => par.seats.reduce((s, v, i) => (m & (1 << i) ? s + v : s), 0);
export const seatsOf = (par, ids) => seatsM(par, mask(ids));
export const winning = (par, ids) => seatsOf(par, ids) >= QUOTA;
/** Minimal qalib: hər üzv lazımdır — hansını çıxarsan, çoxluq itir. */
export function minimal(par, ids) {
    const m = mask(ids);
    return seatsM(par, m) >= QUOTA && idsOf(m).every(id => seatsM(par, m & ~(1 << idx(id))) < QUOTA);
}
/** Bağlı: üzvlər ideoloji oxda qonşudur, aralarında kənarda qalan partiya yoxdur. */
export function connected(ids) {
    const at = ids.map(idx).filter(i => i >= 0).sort((a, b) => a - b);
    return at.length > 0 && at[at.length - 1] - at[0] === at.length - 1 && new Set(at).size === at.length;
}
/** Minimal bağlı qalib (Akselrod): bağlı və qalibdir, kənar partiyalardan hər hansını çıxaranda çoxluq itir. */
export function minimalConnected(par, ids) {
    if (!connected(ids) || !winning(par, ids)) return false;
    const at = ids.map(idx).sort((a, b) => a - b), m = mask(ids);
    return at.length === 1 || (seatsM(par, m & ~(1 << at[0])) < QUOTA && seatsM(par, m & ~(1 << at[at.length - 1])) < QUOTA);
}
export function range(ids) {
    const pos = ids.map(id => PARTIES[idx(id)]?.pos).filter(Number.isFinite);
    return pos.length ? Math.max(...pos) - Math.min(...pos) : 0;
}
export const largest = par => IDS[par.seats.indexOf(Math.max(...par.seats))];
const all = () => Array.from({length: (1 << N) - 1}, (_, i) => i + 1);
/** Qalib koalisiyalar içində ən az yer sayı. */
export const minimumSeats = par => Math.min(...all().map(m => seatsM(par, m)).filter(s => s >= QUOTA));
/** Minimal bağlı qalib koalisiyaların ən kiçik ideoloji diapazonu. */
export const bestRange = par => Math.min(...all().map(idsOf).filter(ids => minimalConnected(par, ids)).map(range));

/** Qemson qaydası: portfellər koalisiya daxilindəki yer payına mütənasibdir (ən böyük qalıq üsulu). */
export function gamson(par, ids, total = PORTFOLIOS) {
    const list = IDS.filter(id => ids.includes(id)), got = largestRemainder(list.map(id => seatOf(par, id)), total);
    return Object.fromEntries(list.map((id, i) => [id, got[i]]));
}
export const allocated = (alloc, ids) => ids.reduce((s, id) => s + (Math.round(alloc?.[id]) || 0), 0);
/** Bölgü Qemson qaydasına uyğundurmu (qalıqlar bərabər olanda istənilən ədalətli variant qəbul olunur). */
export function isGamson(par, ids, alloc, total = PORTFOLIOS) {
    const list = IDS.filter(id => ids.includes(id)), sum = seatsOf(par, list);
    if (!list.length || allocated(alloc, list) !== total) return false;
    const rows = list.map(id => { const q = (seatOf(par, id) * total) / sum, n = Math.round(alloc[id]) || 0; return {q, n, rem: q - Math.floor(q), up: n - Math.floor(q)}; });
    if (rows.some(r => r.up !== 0 && r.up !== 1)) return false;
    const got = rows.filter(r => r.up === 1).map(r => r.rem), missed = rows.filter(r => r.up === 0).map(r => r.rem);
    return !got.length || !missed.length || Math.min(...got) >= Math.max(...missed) - 1e-9;
}

/** Banzaf: partiyanın «həlledici» olduğu koalisiyaların sayı və normallaşdırılmış güc payı. */
export function banzhaf(par) {
    const swings = Array(N).fill(0);
    for (const m of all()) if (seatsM(par, m) >= QUOTA) for (let i = 0; i < N; i++) if (m & (1 << i) && seatsM(par, m & ~(1 << i)) < QUOTA) swings[i]++;
    const total = swings.reduce((a, b) => a + b, 0) || 1;
    return IDS.map((id, i) => ({id, seats: par.seats[i], seatShare: par.seats[i] / SEATS, swings: swings[i], power: swings[i] / total}));
}
/** Yerləri fərqli, gücü bərabər iki partiya. */
export function equalPower(par, a, b) {
    const t = banzhaf(par), x = t.find(r => r.id === a), y = t.find(r => r.id === b);
    return !!x && !!y && a !== b && x.seats !== y.seats && x.swings === y.swings;
}

/** Etimad səsverməsi. Müxalifət əleyhinədir; koalisiya deputatlarının bir hissəsi hökumətin mərkəzindən ideoloji uzaqlığa
 *  və partiyanın payına düşəndən az portfel almasına görə əleyhinə səs verir. */
export function vote(par, ids, alloc) {
    const list = IDS.filter(id => ids.includes(id)), total = seatsOf(par, list);
    if (!list.length) return {yes: 0, no: SEATS, rebels: {}, pass: false, centre: 5, total: 0};
    const centre = list.reduce((s, id) => s + seatOf(par, id) * PARTIES[idx(id)].pos, 0) / total, given = allocated(alloc, list) || 1, rebels = {};
    let yes = 0;
    for (const id of list) {
        const seats = seatOf(par, id), fair = seats / total, got = (Math.round(alloc?.[id]) || 0) / given;
        const rate = clamp(0.05 * Math.max(0, Math.abs(PARTIES[idx(id)].pos - centre) - 1) + 0.8 * Math.max(0, fair - got), 0, 0.6);
        rebels[id] = Math.round(seats * rate); yes += seats - rebels[id];
    }
    return {yes, no: SEATS - yes, rebels, pass: yes >= QUOTA, centre, total};
}

// ── tapşırıqların yoxlanması ─────────────────────────────────────────
export const withoutLargest = (par, ids) => winning(par, ids) && !ids.includes(largest(par));
export const isMinimum = (par, ids) => winning(par, ids) && seatsOf(par, ids) === minimumSeats(par);
export const isBestConnected = (par, ids) => minimalConnected(par, ids) && range(ids) <= bestRange(par) + 1e-9;
export const gamsonDone = (par, ids, alloc) => ids.length >= 3 && winning(par, ids) && isGamson(par, ids, alloc);
export const confidenceWon = (par, ids, alloc) => minimal(par, ids) && allocated(alloc, ids) === PORTFOLIOS && vote(par, ids, alloc).pass;
/** Parlamentdə bütün tapşırıqların həlli varmı (yaradılan seçkilər üçün süzgəc). */
export function solvable(par) {
    const sets = all().map(idsOf);
    return sets.some(ids => withoutLargest(par, ids)) && Number.isFinite(bestRange(par))
        && IDS.some(a => IDS.some(b => equalPower(par, a, b))) && sets.some(ids => confidenceWon(par, ids, gamson(par, ids)));
}
