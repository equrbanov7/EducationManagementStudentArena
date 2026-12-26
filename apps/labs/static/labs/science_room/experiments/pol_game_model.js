// «Etimad oyunu» — təmiz model (DOM yoxdur). İki dövlətin təkrarlanan 2×2 oyunu.
// Strategiyalar «bir raund yaddaşlı»dır: əvvəlki raundun nəticəsinə (mən, o) görə əməkdaşlıq ehtimalı.
// Küy ε — niyyətin səhv icrası / səhv anlaşılması; w — oyunun davam etmə ehtimalı («gələcəyin kölgəsi»).
// Gözlənilən qazanc Markov zənciri ilə dəqiq hesablanır; addım-addım oyun toxumlu generatorla gedir.

/** Vəziyyət indeksi (mənim gedişim, onun gedişi): 0 = ƏƏ, 1 = ƏX, 2 = XƏ, 3 = XX. */
export const STATES = ["ƏƏ", "ƏX", "XƏ", "XX"];
const SWAP = [0, 2, 1, 3];
export const GAMES = {
    pd: {id: "pd", name: "Məhbus dilemması", R: 3, S: 0, T: 5, P: 1},
    stag: {id: "stag", name: "Maral ovu", R: 4, S: 0, T: 3, P: 2},
    chicken: {id: "chicken", name: "Toyuq oyunu", R: 3, S: 1, T: 5, P: 0},
};
export const STRATS = [
    {id: "allc", name: "Həmişə əməkdaşlıq", short: "Əməkdaş", p0: 1, p: [1, 1, 1, 1], color: "#4fae7a", nice: true},
    {id: "alld", name: "Həmişə xəyanət", short: "Xəyanət", p0: 0, p: [0, 0, 0, 0], color: "#d9605a", nice: false},
    {id: "tft", name: "Gözə göz", short: "Gözə göz", p0: 1, p: [1, 0, 1, 0], color: "#4f8fd6", nice: true},
    {id: "gtft", name: "Bağışlayan gözə göz", short: "Bağışlayan", p0: 1, p: [1, 1 / 3, 1, 1 / 3], color: "#49b8c4", nice: true},
    {id: "grim", name: "Kinli", short: "Kinli", p0: 1, p: [1, 0, 0, 0], color: "#8d7bc9", nice: true},
    {id: "pavlov", name: "Uddun — qal, uduzdun — dəyiş", short: "Uddun — qal", p0: 1, p: [1, 0, 0, 1], color: "#e0a23a", nice: true},
    {id: "rnd", name: "Təsadüfi", short: "Təsadüfi", p0: 0.5, p: [0.5, 0.5, 0.5, 0.5], color: "#9aa3ad", nice: false},
];
export const strat = id => STRATS.find(s => s.id === id) || STRATS[2];
/** «Gizli rəqib» yalnız birmənalı tanınan strategiyalardan seçilir. */
export const HIDDEN = ["allc", "alld", "tft", "grim", "pavlov"];
/** n-ci gizli rəqib: beş strategiya 3 addımla dövr edir (ardıcıl iki rəqib eyni olmur). */
export const hiddenOf = n => HIDDEN[(((Math.round(n) * 3 + 1) % HIDDEN.length) + HIDDEN.length) % HIDDEN.length];
export const GENS = 60, W_MAX = 0.98, EPS_MAX = 0.2;

export function seeded(seed) { let a = (Math.abs(Math.round(seed)) % 2147483646) + 1; for (let k = 0; k < 3; k++) a = (a * 16807) % 2147483647; return () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const noisy = (p, eps) => p * (1 - eps) + (1 - p) * eps;
/** Mənim qazancım vəziyyətə görə: [R, S, T, P]. */
export const payoffs = game => [game.R, game.S, game.T, game.P];

/** Birdəfəlik oyunun xalis strategiyalı Neş tarazlıqları: vəziyyət indekslərinin siyahısı. */
export function nashCells(game) {
    const u = payoffs(game), out = [];
    for (let s = 0; s < 4; s++) {
        const me = s >> 1, him = s & 1;                      // 0 = əməkdaşlıq, 1 = xəyanət
        const mine = u[s], alt = u[((1 - me) << 1) | him];    // mən gedişimi dəyişsəm
        const his = u[SWAP[s]], hisAlt = u[SWAP[(me << 1) | (1 - him)]];
        if (mine >= alt && his >= hisAlt) out.push(s);
    }
    return out;
}
/** «Gözə göz»ə qarşı xəyanətin sərfəsiz olduğu ən kiçik w: (T − R) / (T − P). */
export const shadowLimit = game => (game.T - game.R) / (game.T - game.P);

/** İki strategiyanın dəqiq gözlənilən nəticəsi: raund başına orta qazanc və əməkdaşlıq payı (w ilə diskontlanmış). */
export function exact(a, b, {game = GAMES.pd, eps = 0, w = 0.9} = {}) {
    const e = clamp(eps, 0, 0.5), ww = clamp(w, 0, W_MAX), u = payoffs(game);
    const pa = noisy(a.p0, e), pb = noisy(b.p0, e);
    let v = [pa * pb, pa * (1 - pb), (1 - pa) * pb, (1 - pa) * (1 - pb)];
    const d = [0, 0, 0, 0];
    let weight = 1 - ww;
    for (let t = 0; t < 4000 && weight > 1e-12; t++) {
        const next = [0, 0, 0, 0];
        for (let s = 0; s < 4; s++) {
            d[s] += weight * v[s];
            if (!v[s]) continue;
            const ca = noisy(a.p[s], e), cb = noisy(b.p[SWAP[s]], e);
            next[0] += v[s] * ca * cb; next[1] += v[s] * ca * (1 - cb); next[2] += v[s] * (1 - ca) * cb; next[3] += v[s] * (1 - ca) * (1 - cb);
        }
        v = next; weight *= ww;
    }
    const sum = d[0] + d[1] + d[2] + d[3] || 1;
    for (let s = 0; s < 4; s++) d[s] /= sum;
    return {
        a: d.reduce((acc, x, s) => acc + x * u[s], 0), b: d.reduce((acc, x, s) => acc + x * u[SWAP[s]], 0),
        coopA: d[0] + d[1], coopB: d[0] + d[2], dist: d,
    };
}

/** Qazanc cədvəli A[i][j] = i-nin j-yə qarşı orta qazancı; C[i][j] = i-nin əməkdaşlıq payı. */
export function payoffMatrix(opts, list = STRATS) {
    const A = list.map(() => []), C = list.map(() => []);
    list.forEach((x, i) => list.forEach((y, j) => { const r = exact(x, y, opts); A[i][j] = r.a; C[i][j] = r.coopA; }));
    return {A, C};
}
/** Dairəvi turnir: hər kəs hər kəslə (özünün əkizi ilə də). Nəticə xala görə düzülür. */
export function tournament(opts, list = STRATS) {
    const {A} = payoffMatrix(opts, list);
    return list.map((s, i) => ({id: s.id, score: A[i].reduce((x, y) => x + y, 0) / list.length})).sort((x, y) => y.score - x.score);
}
/** ALLD-nin payı verilir, qalan pay digər strategiyalar arasında bərabər bölünür. */
export function startShares(defectors, list = STRATS) {
    const d = clamp(defectors, 0, 1), rest = (1 - d) / (list.length - 1);
    return list.map(s => (s.id === "alld" ? d : rest));
}
/** Replikator dinamikası: pay orta qazancdan yaxşı olana doğru böyüyür. Hər nəslin payları və əməkdaşlıq səviyyəsi. */
export function evolve(shares, opts, gens = GENS, list = STRATS) {
    const {A, C} = payoffMatrix(opts, list), out = [];
    let x = shares.slice();
    const base = 1 - Math.min(0, ...A.flat());                  // mənfi qazanc olsa da uyğunluq müsbət qalsın
    for (let g = 0; g <= gens; g++) {
        const fit = x.map((_, i) => x.reduce((s, xj, j) => s + xj * A[i][j], 0)), avg = x.reduce((s, xi, i) => s + xi * fit[i], 0);
        const coop = x.reduce((s, xi, i) => s + xi * x.reduce((q, xj, j) => q + xj * C[i][j], 0), 0);
        out.push({gen: g, shares: x.slice(), avg, coop});
        const nx = x.map((xi, i) => xi * (fit[i] + base)), tot = nx.reduce((s, v) => s + v, 0) || 1;
        x = nx.map(v => v / tot);
    }
    return out;
}

// ── addım-addım oyun (toxumlu) ───────────────────────────────────────
export function createMatch({a = "tft", b = "tft", game = GAMES.pd, eps = 0, seed = 1} = {}) {
    return {a, b, game, eps: clamp(eps, 0, 0.5), rng: seeded(seed), last: null, hist: [], score: [0, 0]};
}
const intent = (id, view, rng) => { const s = strat(id); return rng() < (view == null ? s.p0 : s.p[view]); };
/** Bir raund. manual: true/false — A-nın əl ilə seçdiyi gediş (true = əməkdaşlıq); verilməsə A strategiya ilə oynayır. */
export function step(m, manual) {
    const ra = m.rng(), rb = m.rng(), na = m.rng(), nb = m.rng();
    let ca = typeof manual === "boolean" ? manual : intent(m.a, m.last, () => ra), cb = intent(m.b, m.last == null ? null : SWAP[m.last], () => rb);
    const slipA = na < m.eps, slipB = nb < m.eps;
    if (slipA) ca = !ca;
    if (slipB) cb = !cb;
    const s = (ca ? 0 : 2) + (cb ? 0 : 1), u = payoffs(m.game), row = {n: m.hist.length + 1, s, ca, cb, ua: u[s], ub: u[SWAP[s]], slipA, slipB};
    m.last = s; m.hist.push(row); m.score[0] += row.ua; m.score[1] += row.ub;
    return row;
}
export const average = m => (m.hist.length ? [m.score[0] / m.hist.length, m.score[1] / m.hist.length] : [0, 0]);

// ── tapşırıqların yoxlanması ─────────────────────────────────────────
export const sameSet = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
export const nashRight = (game, marks) => sameSet(nashCells(game), marks);
/** Hədd: məhbus dilemması, küysüz; w həddən kiçik deyil və ondan ən çox 0,02 böyükdür. */
export function shadowFound(gameId, eps, w) {
    const lim = shadowLimit(GAMES.pd);
    return gameId === "pd" && eps === 0 && w >= lim - 1e-9 && w <= lim + 0.02 + 1e-9;
}
export const NOISE = {eps: 0.05, w: 0.9, drop: 0.3, keep: 2.75};
/** Jurnal: küylü şəraitdə «gözə göz» cütü küysüzdən ən azı 0,3 xal itirir, «bağışlayan» cüt isə 2,75-dən aşağı düşmür. */
export function noiseShown(rows) {
    const ok = r => r.game === "pd" && r.eps >= NOISE.eps - 1e-9 && r.w >= NOISE.w - 1e-9 && r.a === r.b;
    return rows.some(r => ok(r) && r.a === "tft" && r.ua <= GAMES.pd.R - NOISE.drop) && rows.some(r => ok(r) && r.a === "gtft" && r.ua >= NOISE.keep);
}
const RECIPROCAL = ["tft", "gtft", "grim", "pavlov"];
/** Eyni oyunda iki turnir: birini «həmişə xəyanət», o birini qarşılıq verən strategiya udub. */
export function bothWinners(rows) {
    return ["pd", "stag", "chicken"].some(g => rows.some(r => r.game === g && r.winner === "alld") && rows.some(r => r.game === g && RECIPROCAL.includes(r.winner)));
}
export const EVO = {start: 0.5, coop: 0.9};
export const evolutionWon = (defectors, trail) => defectors >= EVO.start - 1e-9 && trail[trail.length - 1].coop >= EVO.coop;
