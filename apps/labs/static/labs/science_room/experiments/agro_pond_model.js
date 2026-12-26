// Balıq gölməçəsi · model: 1000 m² × 1,5 m akvakultura hovuzu, saatlıq kütlə balansı. Həll olmuş oksigen
// (fotosintez, tənəffüs, aerasiya, su dəyişimi), ümumi ammonyak azotu və onun zəhərli NH₃ hissəsi, yosun,
// üzvi çöküntü, balığın iştahı və çəki artımı (yem əmsalı FCR), oksigen azlığından itki. DOM və təsadüf yoxdur.
export const AREA = 1000, DEPTH = 1.5, VOL = AREA * DEPTH, DAYS = 120, W0 = 50, PH = 8;
export const PRICE = {fish: 5, fry: 0.3, feed: 1.2, power: 0.3, water: 0.03, fixed: 300};   // ₼/kq, ₼/ədəd, ₼/kq, ₼/saat, ₼/m³, ₼
export const AER = {off: "Söndürülüb", night: "Gecə (20–07)", always: "Daim"};
export const LIMIT = {doKill: 2, doSafe: 3, nh3: 0.05, feedFrom: 8, feedTo: 18};
export const GOAL = {w: 350, swing: 4, fcr: 1.82, dens: 4, nightDO: 4, nh3: 0.03, profit: 2900};
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Suyun temperaturu: mövsüm boyu 20 → 26 → 20 °C, gün ərzində ±1,5 °C (ən isti saat 15:00). */
export const temp = (day, hour) => 20 + 6 * Math.sin((Math.PI * clamp(day, 0, DAYS)) / DAYS) + 1.5 * Math.sin((2 * Math.PI * (hour - 9)) / 24);
/** Oksigenin doyma qatılığı, mq/l (şirin su, 1 atm; Benson–Krauze düsturu, APHA). */
export function satDO(T) { const K = T + 273.15; return Math.exp(-139.34411 + 1.575701e5 / K - 6.642308e7 / K ** 2 + 1.2438e10 / K ** 3 - 8.621949e11 / K ** 4); }
/** Gün işığı 0–1 (06:00–18:00). */
export const light = hour => Math.max(0, Math.sin((Math.PI * (hour - 6)) / 12));
/** Ümumi ammonyak azotunun zəhərli NH₃ payı (Emerson düsturu). */
export const nh3Share = (T, pH = PH) => 1 / (1 + Math.pow(10, 0.09018 + 2729.92 / (T + 273.15) - pH));
const fT = T => clamp((T - 10) / 15, 0, 1);
/** Ən böyük gündəlik yem payı (bədən çəkisinin %-i): kiçik balıq nisbətən çox yeyir; soyuqda, oksigen azlığında və NH₃-də iştah düşür. */
export const appetite = (w, T, DO, nh3) => 6 * Math.pow(w / W0, -0.3) * fT(T) * clamp((DO - 1.5) / 3, 0, 1) * clamp(1 - (nh3 - LIMIT.nh3) / 0.25, 0, 1);
/** Yeyilən yemin çəkiyə çevrilmə payı: doyana qədər yedirdikdə səmərə düşür. */
export const conversion = s => 0.9 * (1 - 0.35 * s * s);
export const aeratorOn = (mode, hour) => mode === "always" || (mode === "night" && (hour >= 20 || hour < 7));
export const cleanCtl = c => ({feed: clamp(Number(c?.feed) || 0, 0, 8), aer: Object.hasOwn(AER, c?.aer) ? c.aer : "off", exch: clamp(Number(c?.exch) || 0, 0, 30)});
export const cleanDensity = d => clamp(Math.round((Number(d) || 2) * 2) / 2, 0.5, 6);

export function createPond(density = 2) {
    const dens = cleanDensity(density), n = dens * AREA, T = temp(0, 0);
    return {dens, n0: n, n, w: W0, t: 0, DO: 0.9 * satDO(T), TAN: 0.05, alg: 2, org: 4, T, dead: 0, feed: 0, eaten: 0, aerH: 0, water: 0, minDO: 99, maxNH3: 0, on: false, gasp: 0, hours: [], days: [], dayMin: 99, dayMax: 0};
}
export const done = S => S.t >= DAYS * 24;
export const dayOf = S => Math.min(DAYS, Math.floor(S.t / 24) + 1), hourOf = S => S.t % 24;
export const biomass = S => (S.n * S.w) / 1000;                       // kq
export const nh3 = S => S.TAN * nh3Share(S.T);

/** Bir saat. ctl: {feed (% bədən çəkisi / gün), aer, exch (% / gün)}. */
export function step(S, rawCtl) {
    if (done(S)) return S;
    const ctl = cleanCtl(rawCtl), day = S.t / 24, hour = hourOf(S), T = temp(day, hour + 0.5), Cs = satDO(T), L = light(hour + 0.5), on = aeratorOn(ctl.aer, hour);
    const B = biomass(S), feeding = hour >= LIMIT.feedFrom && hour < LIMIT.feedTo, slots = LIMIT.feedTo - LIMIT.feedFrom;
    const offered = feeding ? (ctl.feed / 100) * B / slots : 0;                     // kq / saat
    const want = feeding ? (appetite(S.w, T, S.DO, nh3(S)) / 100) * B / slots : 0, eat = Math.min(offered, want), sat = want > 0 ? eat / want : 0;
    const maint = (0.007 * fT(T) * B) / 24, gain = Math.max(conversion(sat) * (eat - maint * (feeding ? 24 / slots : 0)), -0.002 * B / 24);
    const SUB = 4, h = 1 / SUB, k = 1000 / VOL;                                     // kq → mq/l
    for (let i = 0; i < SUB; i++) {
        const nlim = S.TAN / (S.TAN + 0.05), grow = 0.14 * L * nlim * (1 - S.alg / 40) * S.alg, die = 0.012 * S.alg;
        const photo = 1.6 * grow, rAlg = 1.1 * die, rFish = 0.2 * fT(T) * (1 + sat) * (B / VOL), decay = (0.3 / 24) * fT(T) * S.org, nitr = (0.25 / 24) * S.TAN;
        const kx = ctl.exch / 100 / 24, air = (0.025 + (on ? 0.18 : 0)) * (Cs - S.DO);
        const dDO = photo - rAlg - rFish - decay - 4.57 * nitr + air + kx * (0.85 * Cs - S.DO);
        const dTAN = 0.03 * eat * k + 0.04 * decay - nitr - 0.08 * grow + kx * (0.02 - S.TAN);
        const dOrg = (offered - eat) * k + 0.25 * eat * k + 0.5 * die - decay + kx * (2 - S.org);
        S.DO = clamp(S.DO + dDO * h, 0, 2.2 * Cs); S.TAN = Math.max(0, S.TAN + dTAN * h); S.org = Math.max(0, S.org + dOrg * h);
        S.alg = clamp(S.alg + (grow - die + kx * (1 - S.alg)) * h, 0.5, 40);
    }
    S.T = T; S.on = on;
    const tox = nh3(S), rate = (S.DO < LIMIT.doKill ? 0.04 * (LIMIT.doKill - S.DO) ** 2 : 0) + (tox > 0.3 ? 0.005 * (tox - 0.3) / 0.3 : 0), lost = Math.min(S.n, S.n * rate);
    S.n -= lost; S.dead += lost; S.gasp = S.DO < LIMIT.doSafe ? clamp((LIMIT.doSafe - S.DO) / 1.5, 0, 1) : 0;
    if (S.n > 0.5) S.w = Math.max(10, S.w + (gain * 1000) / Math.max(1, S.n + lost)); else S.n = 0;
    S.feed += offered; S.eaten += eat; if (on) S.aerH += 1; S.water += (ctl.exch / 100 / 24) * VOL;
    S.minDO = Math.min(S.minDO, S.DO); S.maxNH3 = Math.max(S.maxNH3, tox); S.dayMin = Math.min(S.dayMin, S.DO); S.dayMax = Math.max(S.dayMax, S.DO);
    S.t += 1;
    S.hours.push([S.t / 24, S.DO, Cs]); if (S.hours.length > 24 * 6) S.hours.shift();
    if (S.t % 24 === 0) { S.days.push({day: S.t / 24, w: S.w, B: biomass(S), min: S.dayMin, max: S.dayMax, TAN: S.TAN, nh3: tox, alg: S.alg, dead: S.dead}); S.dayMin = 99; S.dayMax = 0; }
    return S;
}
/** Mövsümün yekunu (istənilən anda). FCR = verilən yem / çəki artımı. */
export function summary(S) {
    const B = biomass(S), start = (S.n0 * W0) / 1000, gain = B - start, dead = Math.round(S.dead);
    const cost = PRICE.fixed + S.n0 * PRICE.fry + S.feed * PRICE.feed + S.aerH * PRICE.power + S.water * PRICE.water, income = B * PRICE.fish;
    return {dens: S.dens, done: done(S), n: Math.round(S.n), dead, w: S.w, B, gain, feed: S.feed, fcr: gain > 1 ? S.feed / gain : Infinity, minDO: S.minDO, maxNH3: S.maxNH3, cost, income, profit: income - cost};
}
/** Bütün mövsümü sabit (və ya gündən asılı) idarə ilə keçir. plan: ctl və ya (gün, S) → ctl. */
export function runSeason(density, plan) { const S = createPond(density); while (!done(S)) step(S, typeof plan === "function" ? plan(dayOf(S), S) : plan); return S; }
/** Qərarlar jurnalından hovuzu yenidən qurur. log: [{t, feed, aer, exch}] — t saatından etibarən qüvvədə olan idarə. */
export function replay(density, log, hours) {
    const S = createPond(density), list = (Array.isArray(log) ? log : []).filter(e => e && Number.isFinite(e.t)).sort((a, b) => a.t - b.t);
    let i = 0, ctl = cleanCtl(null);
    while (S.t < Math.min(hours, DAYS * 24)) { while (i < list.length && list[i].t <= S.t) ctl = cleanCtl(list[i++]); step(S, ctl); }
    return S;
}

// ── tapşırıqlar ───────────────────────────────────────────────
/** Bitmiş mövsümün yekunundan bağlanan tapşırıqlar. */
export function seasonTasks(s) {
    if (!s.done) return [];
    const out = [], good = s.dead === 0 && s.w >= GOAL.w, dense = good && s.dens >= GOAL.dens;
    if (good) out.push("season");
    if (good && s.fcr <= GOAL.fcr) out.push("fcr");
    if (dense && s.minDO >= GOAL.nightDO) out.push("night");
    if (dense && s.maxNH3 <= GOAL.nh3) out.push("ammonia");
    if (s.profit >= GOAL.profit) out.push("profit");
    return out;
}
/** Jurnal: eyni günün sübh (04–07) və günortadan sonrakı (14–18) ölçmələri arasında fərq ≥ 4 mq/l. */
export function swingFound(rows) {
    return rows.some(a => a.hour >= 4 && a.hour <= 7 && rows.some(b => b.day === a.day && b.hour >= 14 && b.hour <= 18 && b.DO - a.DO >= GOAL.swing));
}
