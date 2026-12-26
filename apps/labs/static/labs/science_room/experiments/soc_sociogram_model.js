// «Sosiometriya» modeli (saf JS): uydurma sinif, sosiometrik sorğu (hər şagird 3 nəfəri seçir, ən çox 1 nəfəri seçmir),
// göstəricilər (alınan seçimlər, status, qarşılıqlı cütlər, ulduz / təcrid olunmuş / rədd edilən, qruplaşmalar, birlik indeksi)
// və müdaxilə: masaları dəyişəndə ortaq marağı olan masa yoldaşları bir-birini daha yaxşı tanıyır. Bütün adlar uydurmadır.

export const N = 24, PICKS = 3, TABLES = 6, SEATS = 4, MAX_SURVEYS = 4;
export const STAR = 6, REJECT = 3;                 // ulduz: ≥ 6 seçim alır; rədd edilən: ≥ 3 «seçmirəm» və bu, aldığı seçimdən çoxdur
export const MOVES = 6, DROP = 2;                  // «nöqtəli müdaxilə»: ən çox 6 şagirdin masası dəyişir, təcrid olunmuşlar ən azı 2 nəfər azalır
export const NAMES = ["Aylin", "Tunar", "Nərgiz", "Kənan", "Ləman", "Murad", "Səma", "Elçin", "Fidan", "Rəşad", "Günay", "Orxan",
    "Zəhra", "Tural", "Mələk", "Emil", "Sevinc", "Nihad", "Aysu", "Cavid", "Lalə", "Samir", "Nigar", "İlkin"];
export const INTERESTS = ["idman", "musiqi", "rəsm", "kitab", "oyun", "texnika"];
const NOW = 2.4, MEMORY = 0.4;                       // indiki masa yoldaşı ilə ortaq maraq güclü yaxınlaşdırır; köhnə masa yoldaşlığı zəif iz qoyur
const NEG_T = -1.7;                                // bundan aşağı münasibət «seçmirəm» cavabına çevrilir

export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = rng => (rng() + rng() + rng() + rng() - 2) * 1.732;
const shuffle = (list, rng) => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
const range = n => Array.from({length: n}, (_, i) => i);

export const shared = (cls, i, j) => cls.interests[i].filter(x => cls.interests[j].includes(x)).length;
export const tableOf = (seats, i) => Math.floor(seats.indexOf(i) / SEATS);
export const mates = (seats, i) => { const t = tableOf(seats, i); return seats.slice(t * SEATS, t * SEATS + SEATS).filter(j => j !== i); };
export function cleanSeats(x, fallback) {
    const ok = Array.isArray(x) && x.length === N && x.every(v => Number.isInteger(v) && v >= 0 && v < N) && new Set(x).size === N;
    return ok ? x.slice() : fallback.slice();
}
export function swap(seats, a, b) { const s = seats.slice(), ia = s.indexOf(a), ib = s.indexOf(b); if (ia < 0 || ib < 0) return s; [s[ia], s[ib]] = [s[ib], s[ia]]; return s; }

function build(seed) {
    const rng = seeded(seed), who = shuffle(range(N), rng);
    const cluster = Array(N).fill(-1), pop = Array(N).fill(0), interests = Array(N).fill(null), role = Array(N).fill("");
    let k = 0; const groups = [5, 5, 4, 4].map(size => who.slice(k, (k += size)));
    const free = who.slice(k), loners = free.slice(0, 3), target = free[3];
    groups.forEach((g, c) => g.forEach((i, n) => {
        cluster[i] = c; pop[i] = 0.35 * gauss(rng) + (n === 0 && c < 2 ? 1.25 : 0);
        const main = rng() < 0.8 ? c : Math.floor(rng() * 6); let other = Math.floor(rng() * 6); if (other === main) other = (main + 1 + Math.floor(rng() * 5)) % 6;
        interests[i] = [main, other].sort();
    }));
    free.forEach((i, n) => {
        const a = 4 + Math.floor(rng() * 2), b = n < 4 ? 9 - a : Math.floor(rng() * 4);     // azsaylı maraqlar: oyun, texnika
        interests[i] = [a, b].sort(); pop[i] = loners.includes(i) ? -0.5 : 0.25 * gauss(rng); role[i] = loners.includes(i) ? "loner" : i === target ? "target" : "";
    });
    const base = range(N).map(i => range(N).map(j => (i === j ? -99 : (cluster[i] >= 0 && cluster[i] === cluster[j] ? 1 : 0) + pop[j] + 0.4 * gauss(rng))));
    for (const i of shuffle(groups.flat(), rng).slice(0, 5)) base[i][target] -= 3.4;       // köhnə inciklik: bir masada oturmaqla öz-özünə keçmir
    // ilk oturma planı: dost qrupları əsasən bir yerdədir, qrupa düşməyənlər masalara səpələnib
    const [a, b, c, d] = groups, seats0 = [...a.slice(0, 3), free[0], ...b.slice(0, 3), free[1], ...c.slice(0, 3), free[2], ...d.slice(0, 3), free[3], a[3], a[4], b[3], b[4], c[3], d[3], free[4], free[5]];
    return {seed, n: N, names: NAMES, cluster, interests, role, base, seats0};
}

/** Sinif toxumdan qurulur. SEEDS — öyrədici olduğu yoxlanmış siniflər (təcrid olunmuş, ulduz, rədd edilən var; plan dəyişmədən düzəlmir). */
export const SEEDS = [2033, 2052, 2092, 2139, 2177, 2208, 2220, 2258];
export function createClass(seed) { const cls = build((Math.imul(seed | 0, 7919) + 104729) >>> 0); cls.seed = seed; return cls; }
export function teachable(cls) {
    const a = stats(survey(cls, [cls.seats0]));
    if (a.isolates.length < 3 || a.isolates.length > 4 || a.stars.length < 1 || a.stars.length > 3 || a.rejected.length !== 1) return false;
    if (!a.cliques.length || a.cliques[0].length === (a.cliques[1]?.length || 0) || a.cliques[0].length > 7 || a.cohesion < 0.3 || a.cohesion > 0.62) return false;
    const lazy = stats(survey(cls, [cls.seats0, cls.seats0, cls.seats0, cls.seats0]));
    return lazy.isolates.length >= a.isolates.length;
}

/** Masa yoldaşlığı: now[i][j] — son dövrdə bir masadadırlar; past[i][j] — ondan əvvəl neçə dövr bir masada olublar. */
export function familiarity(hist) {
    const now = range(N).map(() => Array(N).fill(0)), past = range(N).map(() => Array(N).fill(0));
    hist.forEach((seats, k) => { const m = k === hist.length - 1 ? now : past; for (let t = 0; t < TABLES; t++) { const g = seats.slice(t * SEATS, t * SEATS + SEATS); for (const i of g) for (const j of g) if (i !== j) m[i][j]++; } });
    return {now, past};
}
export function affinity(cls, f, i, j) {
    const sh = shared(cls, i, j); if (!sh) return cls.base[i][j];
    return cls.base[i][j] + (f.now[i][j] ? NOW + 0.6 * (sh - 1) : MEMORY * Math.min(2, f.past[i][j]));
}
/** Planda masa yoldaşları arasındakı ortaq maraq bağlarının sayı (ən çoxu 36) və heç bir bağı olmayan şagirdlər. */
export function links(cls, seats) {
    let count = 0; const alone = [];
    for (let i = 0; i < N; i++) { const k = mates(seats, i).filter(j => shared(cls, i, j) > 0).length; count += k; if (!k) alone.push(i); }
    return {count: count / 2, alone};
}
export const movedCount = (a, b) => range(N).filter(i => tableOf(a, i) !== tableOf(b, i)).length;

/** Sorğu: hər şagirdin 3 seçimi (pos) və ən çox bir «seçmirəm» cavabı (neg, yoxdursa −1). hist — yaşanmış oturma planları (birincisi ilkin plandır). */
export function survey(cls, hist) {
    const f = familiarity(hist), pos = [], neg = [];
    for (let i = 0; i < N; i++) {
        const order = range(N).filter(j => j !== i).map(j => [affinity(cls, f, i, j), j]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
        pos.push(order.slice(0, PICKS).map(o => o[1])); const worst = order[order.length - 1]; neg.push(worst[0] < NEG_T ? worst[1] : -1);
    }
    return {pos, neg, round: hist.length};
}

export const cohesionOf = (pairs, n = N, picks = PICKS) => pairs / (n * picks / 2);
export function stats(S) {
    const rp = Array(N).fill(0), rn = Array(N).fill(0), pairs = [];
    S.pos.forEach((list, i) => list.forEach(j => { rp[j]++; if (i < j && S.pos[j].includes(i)) pairs.push([i, j]); }));
    S.neg.forEach(j => { if (j >= 0) rn[j]++; });
    const kind = rp.map((p, i) => (rn[i] >= REJECT && rn[i] > p ? "rejected" : p === 0 ? "isolated" : p >= STAR ? "star" : "accepted"));
    const pick = k => range(N).filter(i => kind[i] === k);
    // qruplaşma: qarşılıqlı seçimlərlə bir-birinə bağlanan ≥ 3 şagird
    const root = range(N), find = x => (root[x] === x ? x : (root[x] = find(root[x]))); for (const [a, b] of pairs) root[find(a)] = find(b);
    const comp = {}; for (let i = 0; i < N; i++) (comp[find(i)] ||= []).push(i);
    const cliques = Object.values(comp).filter(c => c.length >= 3).sort((a, b) => b.length - a.length || a[0] - b[0]);
    return {rp, rn, pairs, kind, status: rp.map(p => p / (N - 1)), isolates: pick("isolated"), stars: pick("star"), rejected: pick("rejected"), cliques, cohesion: cohesionOf(pairs.length)};
}

export const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
/** İşarələrin yoxlanması: {ok, extra, missing}. */
export function judge(marked, truth) { const extra = marked.filter(x => !truth.includes(x)).length, missing = truth.filter(x => !marked.includes(x)).length; return {ok: !extra && !missing && truth.length > 0, extra, missing}; }
export const cliqueOk = (marked, st) => st.cliques.some(c => c.length === st.cliques[0].length && sameSet(marked, c));
export const cohesionAnswer = (pairs, pct, st) => pairs === st.pairs.length && Math.abs(pct - 100 * st.cohesion) <= 1;
export const included = (st, round) => round >= 2 && st.isolates.length === 0;
/** Nöqtəli müdaxilə: əvvəlki plandan ən çox MOVES şagirdin masası dəyişib və təcrid olunmuşlar ən azı DROP nəfər azalıb. */
export const targeted = (st, prev, moved) => moved > 0 && moved <= MOVES && prev.isolates.length - st.isolates.length >= DROP;

/** Yaylı düzülüşün bir addımı: bütün düyünlər itələnir, seçim oxları dartır. pos dəyişdirilir. */
export function relax(pos, S, box, dt = 0.016, hold = -1) {
    const fx = pos.map(() => 0), fy = pos.map(() => 0), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) { const dx = pos[i].x - pos[j].x, dy = pos[i].y - pos[j].y, d2 = Math.max(400, dx * dx + dy * dy), d = Math.sqrt(d2), k = 2.6e6 / d2; fx[i] += k * dx / d; fy[i] += k * dy / d; fx[j] -= k * dx / d; fy[j] -= k * dy / d; }
        for (const j of S.pos[i]) { const dx = pos[j].x - pos[i].x, dy = pos[j].y - pos[i].y, d = Math.hypot(dx, dy) || 1, k = (S.pos[j].includes(i) ? 3.2 : 1.1) * (d - 110); fx[i] += k * dx / d; fy[i] += k * dy / d; fx[j] -= k * dx / d; fy[j] -= k * dy / d; }
        fx[i] += (cx - pos[i].x) * 0.9; fy[i] += (cy - pos[i].y) * 1.5;
    }
    let moved = 0;
    for (let i = 0; i < N; i++) {
        if (i === hold) continue; const sx = Math.max(-260, Math.min(260, fx[i])) * dt, sy = Math.max(-260, Math.min(260, fy[i])) * dt;
        pos[i].x = Math.max(box.x, Math.min(box.x + box.w, pos[i].x + sx)); pos[i].y = Math.max(box.y, Math.min(box.y + box.h, pos[i].y + sy)); moved += Math.abs(sx) + Math.abs(sy);
    }
    return moved;
}
export function circle(seats, box) {
    const pos = Array(N); seats.forEach((i, s) => { const a = (s / N) * 6.2832 - 1.5708; pos[i] = {x: box.x + box.w / 2 + Math.cos(a) * box.w * 0.44, y: box.y + box.h / 2 + Math.sin(a) * box.h * 0.44}; }); return pos;
}
