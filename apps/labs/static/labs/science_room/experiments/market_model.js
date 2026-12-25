// «Canlı bazar» modeli (saf JS: DOM, kətan və Math.random yoxdur — təsadüf rng ilə verilir).
// 24 alıcı və 24 satıcı, hərəyə bir yeşik (10 kq) nar. Alıcının şəxsi dəyəri v, satıcının xərci c (₼/kq):
//   v_i = P0 + şokD + sD·(14,5 − i),   c_i = P0 + şokS − sS·(14,5 − i),   i = 1…24
// Fasiləsiz əyrilər D(q) = P0 + şokD + sD·(14 − q), S(q) = P0 + şokS − sS·(14 − q) pillələrin ortasından keçir.
// Vergi t (subsidiya t < 0): alıcı pb verir, satıcı ps = pb − t alır. Tavan/döşəmə etiketdəki qiymətə qoyulur.
// Tacirlər «sıfır zəkalı, məhdudiyyətli» (Gode, Sunder 1993) qaydaya tabedir: heç kim öz dəyərindən baha almır,
// xərcindən ucuz satmır; üstəlik hər görüşdən sonra təklifini bir az düzəldir (ZIP, Cliff 1997)
// və dünənki orta qiyməti eşidir.

export const N = 24, KG = 10, P0 = 3, Q0 = 14, PMAX = 6;
export const SLOPES = {elastic: 0.04, normal: 0.1, rigid: 0.2};
export const SHOCK = 0.8;                       // bayram / pis məhsul: əyri 0,80 ₼ yuxarı sürüşür
export const DEFAULTS = {demand: "normal", supply: "normal", tax: 0, payer: "seller", ceiling: null, floor: null, holiday: false, harvest: false};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const round2 = v => Math.round(v * 100) / 100;

/** Kiçik, sabit toxumlu təsadüfi ədədlər (mulberry32). */
export function seeded(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** İstənilən (o cümlədən korlanmış) obyektdən düzgün şərtlər. */
export function cleanPolicy(raw) {
    const o = raw && typeof raw === "object" ? raw : {};
    const num = (v, a, b) => (Number.isFinite(v) ? round2(clamp(v, a, b)) : null);
    const p = {
        demand: SLOPES[o.demand] ? o.demand : "normal", supply: SLOPES[o.supply] ? o.supply : "normal",
        tax: num(o.tax, -1.5, 2) ?? 0, payer: o.payer === "buyer" ? "buyer" : "seller",
        ceiling: num(o.ceiling, 1, 5), floor: num(o.floor, 1, 5), holiday: o.holiday === true, harvest: o.harvest === true,
    };
    if (p.ceiling != null) p.floor = null;       // eyni vaxtda yalnız biri
    return p;
}

export function curves(p) {
    const sD = SLOPES[p.demand], sS = SLOPES[p.supply];
    const topD = P0 + (p.holiday ? SHOCK : 0), topS = P0 + (p.harvest ? SHOCK : 0);
    const D = q => topD + sD * (Q0 - q), S = q => topS - sS * (Q0 - q);
    return {
        sD, sS, D, S,
        values: Array.from({length: N}, (_, i) => round2(D(i + 0.5))),
        costs: Array.from({length: N}, (_, i) => round2(Math.max(0.05, S(i + 0.5)))),
    };
}

/** Fasiləsiz əyrilərlə tarazlıq. taxed = false → siyasətsiz bazar. */
export function equilibrium(p, taxed = true) {
    const c = curves(p), t = taxed ? p.tax : 0;
    const q = clamp(Q0 + ((p.holiday ? SHOCK : 0) - (p.harvest ? SHOCK : 0) - t) / (c.sD + c.sS), 0, N);
    const pb = c.D(q), ps = pb - t;
    return {q, pb, ps, tag: p.payer === "buyer" ? ps : pb};
}

/** Etiket qiyməti belə olanda neçə nəfər almaq / satmaq istəyir. */
export function wanted(p, tag) {
    const c = curves(p);
    const pb = p.payer === "buyer" ? tag + p.tax : tag, ps = pb - p.tax;
    return {demand: c.values.filter(v => v >= pb - 1e-9).length, supply: c.costs.filter(x => x <= ps + 1e-9).length};
}

/** Verginin alıcıya düşən payı (0…1): sD/(sD + sS) — kim daha çətin imtina edirsə, o çox ödəyir. */
export function taxShare(p) { const c = curves(p); return c.sD / (c.sD + c.sS); }

/** Siyasətsiz mümkün olan ən böyük ümumi fayda, ₼. */
export function maxSurplus(p) {
    const c = curves(p);
    return KG * c.values.reduce((s, v, i) => s + Math.max(0, v - c.costs[i]), 0);
}

/** Sövdələşmələrdən faydalar (₼): alıcı, satıcı, vergi, itki. trades: [{v, c, pb, ps}] */
export function welfare(p, trades) {
    let cs = 0, gain = 0, tax = 0;
    for (const t of trades) { cs += KG * (t.v - t.pb); gain += KG * (t.ps - t.c); tax += KG * (t.pb - t.ps); }
    return {cs, gain, tax, loss: Math.max(0, maxSurplus(p) - cs - gain - tax), total: cs + gain + tax};
}

/** Bazar günü: tacirlərin təklifləri günlər arası yadda qalır (öyrənmə). */
export function createMarket(policy, rng) {
    const m = {policy: cleanPolicy(policy), day: 0, buyers: [], sellers: [], trades: [], failed: 0, news: null};
    const order = Array.from({length: N}, (_, i) => i);
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let i = 0; i < N; i++) {
        m.buyers.push({i, v: 0, bid: 0, open: true});
        m.sellers.push({i, c: 0, ask: 0, open: true, slot: order[i]});
    }
    const tagRange = () => ({lo: m.policy.floor ?? 0, hi: m.policy.ceiling ?? 99});
    const pbOf = tag => (m.policy.payer === "buyer" ? tag + m.policy.tax : tag);
    const tagOf = pb => (m.policy.payer === "buyer" ? pb - m.policy.tax : pb);
    /** Alıcının verə biləcəyi / satıcının razı ola biləcəyi hədd (tavan və döşəmə nəzərə alınır). */
    // Dünənki orta qiymət hamıya məlumdur: heç kim ondan zolaq qədər uzağa getmir; zolaq günbəgün daralır.
    const band = () => Math.max(0.05, 0.4 * Math.pow(0.55, m.day - 1));
    const bidMax = b => Math.min(b.v, pbOf(tagRange().hi), m.news == null ? 99 : m.news + band());
    const askMin = s => Math.max(s.c, pbOf(tagRange().lo) - m.policy.tax, m.news == null ? 0 : m.news - m.policy.tax - band());
    m.canBuy = b => b.v >= pbOf(tagRange().lo) - 1e-9;
    m.canSell = s => s.c <= pbOf(tagRange().hi) - m.policy.tax + 1e-9;
    /** Satıcının etiketi (alıcının gördüyü qiymət). */
    m.tag = s => clamp(tagOf(s.ask + m.policy.tax), tagRange().lo, tagRange().hi);

    m.setPolicy = next => {
        m.policy = cleanPolicy(next);
        const c = curves(m.policy);
        m.buyers.forEach((b, i) => { b.v = c.values[i]; b.bid = clamp(b.bid, 0, bidMax(b)); });
        m.sellers.forEach((s, i) => { s.c = c.costs[i]; s.ask = Math.max(s.ask, askMin(s)); });
    };
    m.forget = () => {
        const c = curves(m.policy);
        m.buyers.forEach((b, i) => { b.v = c.values[i]; b.bid = Math.min(bidMax(b), b.v * (0.55 + 0.45 * rng())); });
        m.sellers.forEach((s, i) => { s.c = c.costs[i]; s.ask = Math.max(askMin(s), s.c + 1.6 * rng()); });
        m.day = 0; m.trades = []; m.failed = 0; m.news = null;
    };
    m.startDay = () => {
        // Səhər xəbəri: dünənki orta qiymət; əliboş qalan alıcı çoxdursa yuxarı, satılmayan mal çoxdursa aşağı.
        if (m.trades.length) {
            const p = m.trades.reduce((s, t) => s + t.pb, 0) / m.trades.length;
            const short = m.buyers.filter(b => b.open && b.v >= p).length - m.sellers.filter(s => s.open && s.c + m.policy.tax <= p).length;
            m.news = clamp(p + clamp(0.035 * short, -0.2, 0.2), pbOf(tagRange().lo), pbOf(tagRange().hi));   // tavandan / döşəmədən kənara çıxmır
        }
        m.day++; m.trades = []; m.failed = 0;
        const hold = m.news == null ? 0 : 0.09;                 // səhər hamı xəbərdən bir az sərfəli qiymətdən başlayır
        for (const b of m.buyers) b.bid = Math.min(b.bid, bidMax(b), b.v - hold);
        for (const s of m.sellers) s.ask = Math.max(s.ask, askMin(s), s.c + hold);
        for (const b of m.buyers) b.open = m.canBuy(b);
        for (const s of m.sellers) s.open = m.canSell(s);
    };
    /** Alıcı açıq köşklərdən təsadüfi üçünə baxır, ən ucuzuna yaxınlaşır. */
    m.choose = (b, avoid = -1) => {
        const open = m.sellers.filter(s => s.open && s.i !== avoid);
        if (!open.length) return null;
        let best = null;
        for (let k = 0; k < 3; k++) {
            const s = open[Math.floor(rng() * open.length)];
            if (!best || s.ask < best.ask) best = s;
        }
        return best;
    };
    /** Görüş: razılaşma olarsa sövdələşmə, olmazsa hər ikisi bir az güzəştə gedir. */
    m.meet = (b, s) => {
        if (!b.open || !s.open) return null;
        const t = m.policy.tax;
        if (b.bid - s.ask >= t - 1e-9) {
            const pb = clamp((b.bid + s.ask + t) / 2, pbOf(tagRange().lo), pbOf(tagRange().hi));
            const tr = {n: m.trades.length + 1, b: b.i, s: s.i, v: b.v, c: s.c, pb, ps: pb - t, tag: tagOf(pb)};
            b.open = s.open = false;
            m.trades.push(tr);
            // növbəti dəfə: alıcı bir az ucuz, satıcı bir az baha istəyir
            // (tavanda növbə var — alıcı endirim gözləmir; döşəmədə mal qalır — satıcı bahalaşdırmır)
            b.bid = clamp(pb - (m.policy.ceiling != null ? 0 : 0.06) * rng(), 0, bidMax(b));
            s.ask = Math.max(askMin(s), pb - t + (m.policy.floor != null ? 0 : 0.06) * rng());
            return tr;
        }
        m.failed++;
        // çox qazanacaq adam tez güzəştə gedir, qazancı cüzi olan axıra qədər tərəddüd edir
        const eager = gain => clamp(gain / 0.25, 0.12, 1), gap = s.ask + t - b.bid;
        b.bid = Math.min(bidMax(b), b.bid + eager(b.v - b.bid) * Math.max(0.03, 0.35 * gap));
        s.ask = Math.max(askMin(s), s.ask - eager(s.ask - s.c) * Math.max(0.03, 0.35 * gap));
        return null;
    };
    /** Bu gün hələ sövdələşmə mümkündürmü (qalan alıcı və satıcılar arasında)? */
    m.possible = () => {
        const v = m.buyers.filter(b => b.open).map(bidMax), c = m.sellers.filter(s => s.open).map(askMin);
        return v.length > 0 && c.length > 0 && Math.max(...v) - Math.min(...c) >= m.policy.tax - 1e-9;
    };
    m.summary = () => {
        const n = m.trades.length, avg = k => (n ? m.trades.reduce((s, t) => s + t[k], 0) / n : null);
        const tag = avg("tag"), ref = m.policy.ceiling ?? m.policy.floor;
        const w = wanted(m.policy, ref ?? equilibrium(m.policy).tag);
        return {
            day: m.day, q: n, pb: avg("pb"), ps: avg("ps"), tag, ...welfare(m.policy, m.trades),
            shortage: m.policy.ceiling != null ? Math.max(0, w.demand - n) : 0,
            glut: m.policy.floor != null ? Math.max(0, w.supply - n) : 0,
        };
    };
    /** Başlanmış günü sona qədər bir anda oynayır. */
    m.finishDay = () => {
        for (let k = 0; k < 900 && m.possible() && m.failed <= 260; k++) {
            const open = m.buyers.filter(b => b.open);
            const b = open[Math.floor(rng() * open.length)], s = m.choose(b);
            if (b && s) m.meet(b, s);
        }
        return m.summary();
    };
    m.runDay = () => { m.startDay(); return m.finishDay(); };
    m.setPolicy(m.policy);
    m.forget();
    return m;
}

// ── tək köşk (inhisarçı) ───────────────────────────────────────────────
export const MONO_COST = 2;                      // nar başa gəlir: 2,00 ₼/kq
export function monopolySales(price) { return curves(DEFAULTS).values.filter(v => v >= price - 1e-9).length; }
export function monopolyProfit(price) { return KG * (price - MONO_COST) * monopolySales(price); }
export function bestMonopoly() {
    let best = {price: 0, profit: -Infinity, q: 0};
    for (let k = 100; k <= 500; k++) { const pr = monopolyProfit(k / 100); if (pr > best.profit + 1e-9) best = {price: k / 100, profit: pr, q: monopolySales(k / 100)}; }
    return best;
}

// ── tapşırıq yoxlamaları (jurnal sətirləri üzərində) ───────────────────────
// sətir: {policy, day, q, pb, ps, loss, shortage}
export const taxedShare = r => (r.pb - equilibrium(r.policy, false).pb) / r.policy.tax;
const sameCurves = (a, b) => ["demand", "supply", "holiday", "harvest"].every(k => a.policy[k] === b.policy[k]);
const plain = p => p.ceiling == null && p.floor == null;
export function incidenceShown(rows) {
    const r = rows.filter(x => x.policy.tax >= 0.5 && plain(x.policy) && x.day >= 3 && x.q > 0);
    return r.some(a => r.some(b => (a.policy.demand !== b.policy.demand || a.policy.supply !== b.policy.supply) && taxedShare(a) - taxedShare(b) >= 0.2));
}
export function squareLawShown(rows) {
    const r = rows.filter(x => x.policy.tax >= 0.3 && plain(x.policy) && x.day >= 3);
    return r.some(a => r.some(b => sameCurves(a, b) && Math.abs(b.policy.tax / a.policy.tax - 2) < 0.07 && a.loss > 0.5 && b.loss / a.loss >= 2.6));
}
export function shocksShown(rows) {
    const base = rows.filter(x => !x.policy.tax && plain(x.policy) && x.day >= 3);
    const eq = r => equilibrium({...r.policy, holiday: false, harvest: false}, false);
    const both = base.some(r => r.policy.holiday && !r.policy.harvest && r.pb > eq(r).pb + 0.1 && r.q > eq(r).q);
    const split = base.some(r => r.policy.harvest && !r.policy.holiday && r.pb > eq(r).pb + 0.1 && r.q < eq(r).q);
    return both && split;
}
