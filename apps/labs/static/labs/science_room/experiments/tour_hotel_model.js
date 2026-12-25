// «Otel müdiri» — təmiz model (DOM yoxdur): iki seqmentin tələbi, sifariş əyrisi, gəlməyənlər, artıq satış (nyusvendor),
// ADR / RevPAR / doluluq, 28 gecəlik mövsüm. Təsadüf yalnız toxumlu generatordan gəlir.
export const ROOMS = 60, COST = 18, WALK = 160, NOSHOW = 0.12, NIGHTS = 28, LEAD = 14, PMIN = 40, PMAX = 260, KMAX = 16;
// a — qiymət 0 olsaydı gecəlik maraq, p0 — ödəmə həvəsinin orta qiyməti (₼), lead — neçə gün qabaq sifariş edir
export const SEG = {
    tour: {name: "Turist", a: 230, p0: 45, lead: [14, 3]},
    biz: {name: "İşgüzar qonaq", a: 48, p0: 110, lead: [3, 0]},
};
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function poisson(mean, rng) { if (mean > 60) { const half = Math.floor(mean / 2); return poisson(half, rng) + poisson(mean - half, rng); } const L = Math.exp(-mean); let k = 0, p = 1; do { k++; p *= rng(); } while (p > L); return k - 1; }

// ── tələb ──────────────────────────────────────────────────────
export const WEEK = ["B.e.", "Ç.a.", "Ç.", "C.a.", "C.", "Ş.", "B."];
export const EVENTS = {12: "Musiqi festivalı", 13: "Musiqi festivalı", 23: "Beynəlxalq konfrans"};
/** Gecənin növü: gün 1–28, həftə bazar ertəsindən başlayır. */
export function dayType(d) {
    const w = (d - 1) % 7, trend = 0.7 + 0.7 * (d - 1) / (NIGHTS - 1), ev = EVENTS[d];
    const base = w === 4 || w === 5 ? {tour: 1.8, biz: 0.5} : w === 6 ? {tour: 1, biz: 0.6} : {tour: 0.75, biz: 1.2};
    if (ev) { if (d === 23) base.biz *= 3; else { base.tour *= 2.6; base.biz *= 1.6; } }
    return {week: WEEK[w], weekend: w === 4 || w === 5, event: ev || "", tour: base.tour * trend, biz: base.biz * trend};
}
export const PLAIN = {tour: 1, biz: 1};
/** Tələb əyrisi: D(p) = Σ a·k·e^(−p/p₀) — p qiymətinə razı olanların orta sayı. */
export const demand = (p, t = PLAIN) => SEG.tour.a * t.tour * Math.exp(-p / SEG.tour.p0) + SEG.biz.a * t.biz * Math.exp(-p / SEG.biz.p0);
/** Nöqtə elastikliyi E = (dD/dp)·p/D. */
export function elasticity(p, t = PLAIN) { const a = SEG.tour.a * t.tour * Math.exp(-p / SEG.tour.p0), b = SEG.biz.a * t.biz * Math.exp(-p / SEG.biz.p0); return -p * (a / SEG.tour.p0 + b / SEG.biz.p0) / (a + b); }
/** Qövs elastikliyi (orta nöqtə üsulu): iki ölçmədən. */
export const arc = (p1, q1, p2, q2) => ((q2 - q1) / ((q1 + q2) / 2)) / ((p2 - p1) / ((p1 + p2) / 2));
export const plainProfit = p => Math.min(ROOMS, demand(p)) * (p - COST);
export function bestPlain() { let b = PMIN; for (let p = PMIN; p <= PMAX; p++) if (plainProfit(p) > plainProfit(b)) b = p; return b; }
/** Qiymət sınağı: n adi gecədə gələn sifarişlərin orta sayı (otaq limiti olmadan). */
export function probe(p, n, rng) { let q = 0; for (let i = 0; i < n; i++) q += poisson(demand(p), rng); return q / n; }

// ── artıq satış ────────────────────────────────────────────────
export function binom(n, p) { const out = new Array(n + 1).fill(0); out[0] = 1; for (let i = 1; i <= n; i++) for (let k = i; k >= 0; k--) out[k] = (k ? out[k - 1] * p : 0) + out[k] * (1 - p); return out; }
/** B sifariş götürüləndə gecənin gözlənilən mənfəəti (r — qiymət). */
export function overbookProfit(k, r, q = NOSHOW) { const pmf = binom(ROOMS + k, 1 - q); return pmf.reduce((s, w, n) => s + w * (Math.min(n, ROOMS) * (r - COST) - Math.max(0, n - ROOMS) * WALK), 0); }
export const critical = r => (r - COST) / (r - COST + WALK);
/** Nyusvendor qaydası: P(gələnlər ≥ otaqlar) ≤ Cu/(Cu + Co) olduqca bir sifariş də götür. */
export function bestOverbook(r, q = NOSHOW) { let k = 0; while (k < KMAX) { const pmf = binom(ROOMS + k, 1 - q); let full = 0; for (let n = ROOMS; n < pmf.length; n++) full += pmf[n]; if (full > critical(r)) break; k++; } return k; }
export function overbookTrial(k, r, n, rng) { const hist = {}; let sum = 0, empty = 0, walked = 0; for (let i = 0; i < n; i++) { let c = 0; for (let j = 0; j < ROOMS + k; j++) if (rng() >= NOSHOW) c++; hist[c] = (hist[c] || 0) + 1; const w = Math.max(0, c - ROOMS); walked += w; empty += Math.max(0, ROOMS - c); sum += Math.min(c, ROOMS) * (r - COST) - w * WALK; } return {k, r, n, hist, profit: sum / n, empty: empty / n, walked: walked / n}; }

// ── mövsüm ─────────────────────────────────────────────────────
/** Bütün potensial qonaqlar qabaqcadan (toxumla) yaranır: gecə, neçə gün qabaq, ödəmə həvəsi, gələcəkmi. */
export function potentials(seed) {
    const rng = seeded(seed), out = [];
    for (let d = 1; d <= NIGHTS; d++) {
        const t = dayType(d), list = [];
        for (const key of ["tour", "biz"]) { const s = SEG[key], n = poisson(s.a * t[key], rng), [hi, lo] = s.lead; for (let i = 0; i < n; i++) list.push({seg: key, lead: lo + Math.floor(rng() * (hi - lo + 1)), wtp: -s.p0 * Math.log(1 - rng()), show: rng() >= NOSHOW, room: rng()}); }
        list.sort((a, b) => b.lead - a.lead || a.room - b.room); out[d] = list;
    }
    return out;
}
export const cleanPrice = p => clamp(Math.round(p / 5) * 5, PMIN, PMAX);
export function settle(list, day) {
    const come = list.filter(b => b.show), inn = come.slice(0, ROOMS), walked = come.length - inn.length, revenue = inn.reduce((s, b) => s + b.paid, 0);
    return {day, booked: list.length, come: come.length, sold: inn.length, noshow: list.length - come.length, walked, revenue, biz: inn.filter(b => b.seg === "biz").length, occ: inn.length / ROOMS, adr: inn.length ? revenue / inn.length : 0, revpar: revenue / ROOMS, profit: revenue - inn.length * COST - walked * WALK, guests: inn};
}
/** Mövsüm: prices[d], limit — turistlərə ən çox otaq, extra — otaqdan artıq qəbul olunan sifariş. */
export function createSeason(seed, start = 90) {
    const pot = potentials(seed), S = {seed, today: 1, prices: Array.from({length: NIGHTS + 1}, () => start), extra: 0, limit: ROOMS + KMAX, books: Array.from({length: NIGHTS + 1}, () => []), curve: Array.from({length: NIGHTS + 1}, () => []), results: [], turned: 0};
    /** Bu gün gələn sifarişlər: qiymət həvəsdən çox deyilsə və yer varsa, sifariş yazılır. */
    function take(today) {
        for (let d = Math.max(1, today); d <= Math.min(NIGHTS, today + LEAD); d++) {
            for (const g of pot[d]) if (g.lead === d - today && g.wtp >= S.prices[d]) { const b = S.books[d]; if (b.length >= ROOMS + S.extra || (g.seg === "tour" && b.filter(x => x.seg === "tour").length >= S.limit)) { S.turned++; continue; } b.push({...g, paid: S.prices[d]}); }
            S.curve[d][d - today] = S.books[d].length;
        }
    }
    for (let t = 1 - LEAD; t <= 1; t++) take(t);
    S.closeDay = () => { if (S.today > NIGHTS) return null; const r = settle(S.books[S.today], S.today); r.price = S.prices[S.today]; S.results.push(r); S.today++; if (S.today <= NIGHTS) take(S.today); return r; };
    S.total = () => S.results.reduce((s, r) => s + r.profit, 0);
    S.done = () => S.today > NIGHTS;
    return S;
}
/** Saxlanmış gedişi eyni qərarlarla təkrar oynadır. log: [{p: qiymətlər, x: artıq, l: limit}] hər gün üçün. */
export function replay(seed, log) { const S = createSeason(seed); for (const e of log) { apply(S, e); S.closeDay(); } return S; }
export function apply(S, e) { S.prices = S.prices.map((v, d) => (d >= S.today && Number.isFinite(e.p?.[d]) ? cleanPrice(e.p[d]) : v)); S.extra = Math.round(clamp(Number(e.x) || 0, 0, KMAX)); S.limit = Math.round(clamp(Number.isFinite(e.l) ? e.l : ROOMS + KMAX, 0, ROOMS + KMAX)); }
/** Hər gecə üçün proqnozla ən yaxşı vahid qiymət: tutum + optimal artıq satış nəzərə alınır. */
export function forecastPrice(t) { let best = PMIN, top = -1; for (let p = PMIN; p <= PMAX; p += 5) { const v = Math.min(ROOMS, demand(p, t) * (1 - NOSHOW)) * (p - COST); if (v > top) { top = v; best = p; } } return best; }
/** Keçmişi bilən müdir: hər gecə üçün qiyməti və artıq satışı sonradan seçir (yuxarı hədd). */
export function hindsight(seed) {
    const pot = potentials(seed); let sum = 0;
    for (let d = 1; d <= NIGHTS; d++) { let top = -Infinity; for (let p = PMIN; p <= PMAX; p += 5) for (let k = 0; k <= KMAX; k += 2) { const list = []; for (const g of pot[d]) if (list.length < ROOMS + k && g.wtp >= p) list.push({...g, paid: p}); top = Math.max(top, settle(list, d).profit); } sum += top; }
    return sum;
}
// ── tapşırıqların şərtləri ─────────────────────────────────────
export const GOAL = 0.9, EVENT_REVPAR = 110;
export const unitArc = tests => tests.some((a, i) => tests.slice(i + 1).some(b => { if (Math.abs(a.p - b.p) < 20) return false; const e = arc(a.p, a.q, b.p, b.q); return e <= -0.9 && e >= -1.1; }));
export const priceFound = tests => new Set(tests.map(t => t.p)).size >= 4 && tests.length > 0 && plainProfit(tests[tests.length - 1].p) >= 0.98 * plainProfit(bestPlain());
export const trap = rows => rows.some(a => rows.some(b => a.occ >= b.occ + 0.1 && a.revpar <= b.revpar - 10));
export const eventWon = r => !!r && !!EVENTS[r.day] && r.revpar >= EVENT_REVPAR;
export const overbookFound = tests => { const t = tests[tests.length - 1]; return !!t && new Set(tests.filter(x => x.r === t.r).map(x => x.k)).size >= 3 && Math.abs(t.k - bestOverbook(t.r)) <= 1; };
/** d gecəsinə, qiymət p olanda, r gün qalana qədər gözlənilən sifariş sayı (yer limiti olmadan). */
export function expectedBooked(d, r, p) { const t = dayType(d); let s = 0; for (const k of ["tour", "biz"]) { const g = SEG[k], [hi, lo] = g.lead; s += g.a * t[k] * Math.exp(-p / g.p0) * clamp((hi - r + 1) / (hi - lo + 1), 0, 1); } return s; }
