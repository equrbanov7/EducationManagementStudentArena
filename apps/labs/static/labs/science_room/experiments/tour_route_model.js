// «İpək Yolu marşrutu» — təmiz model (DOM yoxdur): yol şəbəkəsi, ən qısa yollar (Floyd–Uorşell), turun üç axtarış
// üsulu (ən yaxın qonşu, 2-opt, Held–Karp), günlük gediş, yorğunluq, məmnunluq, tutum (Sifuentes) və zərərsizlik.
// Məsafələr yuvarlaqlaşdırılmış tədris qiymətləridir, naviqasiya üçün deyil.

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const N = (name, lon, lat, more = {}) => ({name, lon, lat, ...more});
// a — cazibə balı (0–100), v — baxış, saat; hotel — bir gecə, ₼/nəfər; fee — biletlər, ₼; t — orta illik t° və illik amplitud, °C;
// peak — turist mövsümü [ay, en, ən çox ziyarətçi/gün]; cap — [yararlı sahə m², nəfərə m², açıq saat, baxış saatı, düzəliş əmsalı]
export const NODES = {
    baku: N("Bakı", 49.87, 40.39),
    qobustan: N("Qobustan", 49.30, 40.12, {stop: 1, a: 78, v: 3, hotel: 55, fee: 12, t: [15, 11], peak: [5, 2.6, 520], cap: [5200, 12, 8, 3, 0.52]}),
    shamakhi: N("Şamaxı", 48.60, 40.60, {stop: 1, a: 66, v: 3, hotel: 50, fee: 6, t: [11, 11], peak: [6, 2.6, 380], cap: [6000, 14, 9, 3, 0.55]}),
    lahij: N("Lahıc", 48.38, 40.87, {stop: 1, a: 84, v: 3, hotel: 45, fee: 5, t: [9, 11], peak: [7.6, 1.7, 430], cap: [2400, 10, 9, 3, 0.45], narrow: 1}),
    qabala: N("Qəbələ", 47.85, 40.98, {stop: 1, a: 86, v: 5, hotel: 80, fee: 25, t: [12, 11], peak: [7.4, 2, 1500], cap: [16000, 12, 10, 5, 0.6]}),
    sheki: N("Şəki", 47.17, 41.20, {stop: 1, a: 95, v: 5, hotel: 60, fee: 14, t: [12.5, 11.5], peak: [6.6, 2.2, 700], cap: [6400, 10, 9, 5, 0.7]}),
    ganja: N("Gəncə", 46.36, 40.68, {stop: 1, a: 72, v: 4, hotel: 60, fee: 8, t: [14, 12], peak: [5.4, 2.8, 640], cap: [14000, 12, 10, 4, 0.5]}),
    goygol: N("Göygöl", 46.33, 40.40, {stop: 1, a: 92, v: 4, hotel: 55, fee: 6, t: [8, 10], peak: [7.8, 1.6, 620], cap: [9000, 25, 8, 4, 0.65]}),
    shusha: N("Şuşa", 46.75, 39.76, {stop: 1, a: 94, v: 5, hotel: 85, fee: 10, t: [9.5, 10.5], peak: [6.8, 2, 760], cap: [9600, 12, 10, 5, 0.55]}),
    lankaran: N("Lənkəran", 48.85, 38.76, {stop: 1, a: 74, v: 4, hotel: 55, fee: 6, t: [14.5, 11], peak: [7, 2.2, 600], cap: [12000, 14, 10, 4, 0.5]}),
    quba: N("Quba", 48.51, 41.36, {stop: 1, a: 76, v: 3, hotel: 60, fee: 6, t: [10.5, 11], peak: [6.4, 2.6, 640], cap: [7200, 12, 9, 3, 0.5]}),
    khinalig: N("Xınalıq", 48.13, 41.18, {stop: 1, a: 96, v: 4, hotel: 40, fee: 5, t: [5, 10.5], peak: [7.7, 1.3, 260], cap: [2600, 14, 8, 4, 0.45], narrow: 1, closed: [12, 1, 2, 3]}),
    alat: N("Ələt", 49.40, 39.94), hajiqabul: N("Hacıqabul", 48.93, 40.04), kurdamir: N("Kürdəmir", 48.15, 40.34), yevlakh: N("Yevlax", 47.15, 40.62),
    barda: N("Bərdə", 47.13, 40.37), agdam: N("Ağdam", 46.93, 39.99), fuzuli: N("Füzuli", 47.14, 39.60), ismayilli: N("İsmayıllı", 48.15, 40.79),
    siyazan: N("Siyəzən", 49.11, 41.08), bilasuvar: N("Biləsuvar", 48.54, 39.46),
};
export const START = "baku";
export const STOPS = Object.keys(NODES).filter(k => NODES[k].stop);
// [a, b, km, növ]: h — magistral, m — adi yol, d — dağ yolu
export const ROADS = [
    ["baku", "qobustan", 65, "h"], ["qobustan", "alat", 15, "h"], ["alat", "hajiqabul", 45, "h"], ["hajiqabul", "kurdamir", 75, "h"], ["kurdamir", "yevlakh", 90, "h"],
    ["yevlakh", "ganja", 80, "h"], ["ganja", "goygol", 45, "d"], ["yevlakh", "sheki", 75, "m"], ["yevlakh", "barda", 20, "m"], ["ganja", "barda", 75, "m"], ["barda", "agdam", 45, "m"],
    ["agdam", "shusha", 45, "m"], ["hajiqabul", "fuzuli", 160, "h"], ["fuzuli", "shusha", 100, "m"], ["alat", "lankaran", 190, "h"], ["lankaran", "bilasuvar", 85, "m"],
    ["bilasuvar", "fuzuli", 125, "m"], ["baku", "shamakhi", 120, "m"], ["shamakhi", "ismayilli", 65, "m"], ["ismayilli", "lahij", 35, "d"], ["ismayilli", "qabala", 40, "m"],
    ["qabala", "sheki", 95, "m"], ["shamakhi", "kurdamir", 70, "m"], ["baku", "siyazan", 100, "h"], ["siyazan", "quba", 70, "h"], ["quba", "khinalig", 55, "d"],
];
export const SPEED = {h: 80, m: 65, d: 35};                              // orta sürət, km/saat
export const VEHICLES = {
    car: {name: "Avtomobil", seats: 4, speed: 1, day: 70, km: 0.2, tire: 1},
    van: {name: "Mikroavtobus", seats: 16, speed: 0.92, day: 170, km: 0.3, tire: 1.08},
    bus: {name: "Avtobus", seats: 44, speed: 0.84, day: 380, km: 0.6, tire: 0.9},
};
export const GUIDE = 120, OFFICE = 300, FOOD = 35, JEEP = 15, DAY_LIMIT = 13;
export const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];

// ── ən qısa yollar ─────────────────────────────────────────────
const KEYS = Object.keys(NODES), IDX = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const D = KEYS.map((_, i) => KEYS.map((__, j) => (i === j ? 0 : Infinity))), NEXT = KEYS.map(() => KEYS.map(() => -1)), KIND = {};
for (const [a, b, km, kind] of ROADS) { const i = IDX[a], j = IDX[b]; D[i][j] = D[j][i] = km; NEXT[i][j] = j; NEXT[j][i] = i; KIND[a + "|" + b] = KIND[b + "|" + a] = kind; }
for (let k = 0; k < KEYS.length; k++) for (let i = 0; i < KEYS.length; i++) for (let j = 0; j < KEYS.length; j++) if (D[i][k] + D[k][j] < D[i][j]) { D[i][j] = D[i][k] + D[k][j]; NEXT[i][j] = NEXT[i][k]; }
export const dist = (a, b) => D[IDX[a]][IDX[b]];
export function path(a, b) { const out = [a]; let i = IDX[a]; const j = IDX[b]; while (i !== j) { i = NEXT[i][j]; out.push(KEYS[i]); } return out; }
export const roadKind = (a, b) => KIND[a + "|" + b];
/** Bir gediş: km, saat, dağ yolunun saatı. */
export function leg(a, b, vehicle = "van") {
    const p = path(a, b), v = VEHICLES[vehicle]; let hours = 0, rough = 0;
    for (let i = 1; i < p.length; i++) { const kind = roadKind(p[i - 1], p[i]), h = dist(p[i - 1], p[i]) / (SPEED[kind] * v.speed); hours += h; if (kind === "d") rough += h; }
    return {km: dist(a, b), hours, rough, path: p};
}
export function tourKm(order) { if (!order.length) return 0; let s = dist(START, order[0]); for (let i = 1; i < order.length; i++) s += dist(order[i - 1], order[i]); return s + dist(order[order.length - 1], START); }
export function cleanOrder(list) { const seen = new Set(); return (Array.isArray(list) ? list : []).filter(k => typeof k === "string" && STOPS.includes(k) && !seen.has(k) && seen.add(k)); }

// ── üç üsul ────────────────────────────────────────────────────
export function nearest(set) {
    const left = cleanOrder(set).sort(), out = []; let at = START;
    while (left.length) { let b = 0; for (let i = 1; i < left.length; i++) if (dist(at, left[i]) < dist(at, left[b])) b = i; at = left.splice(b, 1)[0]; out.push(at); }
    return out;
}
/** 2-opt: hər addımda ən çox qazandıran parçanı tərsinə çevirir. Qaytarır: {order, steps: [{order, km, i, j}]}. */
export function twoOpt(start) {
    let order = cleanOrder(start); const steps = [];
    for (let guard = 0; guard < 200; guard++) {
        const km = tourKm(order); let best = null;
        for (let i = 0; i < order.length - 1; i++) for (let j = i + 1; j < order.length; j++) {
            const next = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)], k = tourKm(next);
            if (k < (best?.km ?? km) - 1e-9) best = {order: next, km: k, i, j};
        }
        if (!best) break;
        order = best.order; steps.push(best);
    }
    return {order, steps};
}
/** Held–Karp dinamik proqramlaşdırması: dəqiq ən qısa dövrə, O(2ⁿ·n²). */
export function exact(set) {
    const s = cleanOrder(set).sort(), n = s.length; if (n < 2) return s;
    const full = 1 << n, cost = new Float64Array(full * n).fill(Infinity), from = new Int8Array(full * n).fill(-1);
    for (let i = 0; i < n; i++) cost[(1 << i) * n + i] = dist(START, s[i]);
    for (let m = 1; m < full; m++) for (let i = 0; i < n; i++) {
        const c = cost[m * n + i]; if (!(m & (1 << i)) || c === Infinity) continue;
        for (let j = 0; j < n; j++) { if (m & (1 << j)) continue; const q = (m | (1 << j)) * n + j, v = c + dist(s[i], s[j]); if (v < cost[q] - 1e-9) { cost[q] = v; from[q] = i; } }
    }
    let m = full - 1, at = 0;
    for (let i = 1; i < n; i++) if (cost[m * n + i] + dist(s[i], START) < cost[m * n + at] + dist(s[at], START)) at = i;
    const out = [];
    while (at >= 0) { out.push(s[at]); const p = from[m * n + at]; m ^= 1 << at; at = p; }
    return out.reverse();
}
export const tours = n => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return n < 2 ? 1 : f / 2; };

// ── mövsüm və tutum ────────────────────────────────────────────
/** Günorta temperaturu: orta illik + amplitud·cos + 5 °C. */
export const noon = (id, month) => { const [m, a] = NODES[id].t; return m + a * Math.cos((2 * Math.PI * (month - 7.4)) / 12) + 5; };
export const comfort = T => 0.3 + 0.7 * Math.exp(-(((T - 23) / 13) ** 2));
export function visitors(id, month) { const [m, w, top] = NODES[id].peak; let d = Math.abs(month - m); d = Math.min(d, 12 - d); return Math.round(top * (0.12 + 0.88 * Math.exp(-0.5 * (d / w) ** 2))); }
/** Sifuentes üsulu: PCC = (A/a)·(H/t), RCC = PCC·cf. */
export function capacity(id) { const [A, a, H, t, cf] = NODES[id].cap; const pcc = (A / a) * (H / t); return {A, a, H, t, cf, pcc, rcc: pcc * cf}; }
export const load = (id, month, group = 0) => (visitors(id, month) + group) / capacity(id).rcc;
export const crowdFactor = x => (x <= 1 ? 1 : Math.max(0.45, 1 - 0.8 * (x - 1)));
export const isClosed = (id, month) => !!NODES[id].closed?.includes(month);

// ── turun gedişi ───────────────────────────────────────────────
export const NIGHT_KEEP = 0.35;                                          // bir gecədən sonra yorğunluğun 35 %-i qalır
export const tiredFactor = f => 1 - 0.6 * clamp((f - 30) / 70, 0, 1);
/** Bütün tur: günlər, yorğunluq əyrisi, hər yerin təəssüratı, xərclər. nights: {id: 0..3}. */
export function simulate({order, nights = {}, vehicle = "van", month = 6, group = 12, price = 700}) {
    const V = VEHICLES[vehicle]; let day = 1, clock = 0, driven = 0, f = 0, peak = 0, hours = 0, at = START, jeep = 0, slept = 0, longest = 0;
    const curve = [[0, 0]], log = [], stops = [], over = [], shut = [];
    const now = () => day - 1 + clamp(clock / 24, 0, 0.98), track = (kind, more, run) => { const t0 = now(), f0 = f; run(); log.push({kind, ...more, t0, t1: now(), f0, f1: f}); };
    const point = () => { peak = Math.max(peak, f); curve.push([now(), f]); };
    const work = (h, rate) => { for (let left = h; left > 1e-9;) { const step = Math.min(0.25, left); f = Math.min(100, f + step * rate() * (clock > 10 ? 1.5 : 1)); clock += step; left -= step; } point(); };
    const drive = l => { const easy = (l.hours - l.rough) / (l.hours || 1), k = V.tire * (easy + 1.4 * (1 - easy)); hours += l.hours; let d = driven; work(l.hours, () => { const r = d < 4 ? 5 : 9; d += 0.25; return r * k; }); driven += l.hours; };
    const sleep = n => { for (let i = 0; i < n; i++) { longest = Math.max(longest, clock); day++; clock = 0; driven = 0; f *= NIGHT_KEEP; slept++; curve.push([day - 1, f]); } };
    order.forEach((id, i) => {
        const nd = NODES[id], l = leg(at, id, vehicle); track("drive", {from: at, to: id, hours: l.hours}, () => drive(l));
        const byJeep = nd.narrow && vehicle === "bus"; if (byJeep) { jeep++; clock += 0.5; }
        const arrive = f, T = noon(id, month), x = load(id, month, group), closed = isClosed(id, month);
        const parts = {weather: comfort(T), tired: tiredFactor(arrive), crowd: crowdFactor(x)};
        const score = closed ? 0 : parts.weather * parts.tired * parts.crowd;
        if (x > 1) over.push(id); if (closed) shut.push(id);
        if (!closed) track("visit", {id, score}, () => work(nd.v, () => 2.5));
        const next = order[i + 1], more = next ? leg(id, next, vehicle).hours + NODES[next].v : leg(id, START, vehicle).hours;
        const asked = clamp(Math.round(nights[id] ?? 0), 0, 3), stay = asked || (clock + more > DAY_LIMIT ? 1 : 0);
        stops.push({id, day, arrive, T, load: x, score, parts, nights: stay, forced: !asked && stay > 0, jeep: byJeep, km: l.km, hours: l.hours});
        if (stay) track("night", {id, n: stay}, () => sleep(stay)); at = id;
    });
    if (order.length) { const l = leg(at, START, vehicle); track("drive", {from: at, to: START, hours: l.hours}, () => drive(l)); }
    longest = Math.max(longest, clock);
    const km = tourKm(order), days = order.length ? day : 0, sumA = order.reduce((s, id) => s + NODES[id].a, 0);
    const quality = sumA ? stops.reduce((s, p) => s + NODES[p.id].a * p.score, 0) / sumA : 0;
    const richness = 1 - Math.exp(-sumA / 200);
    const c = costs({stops, km, days, nights: slept, jeep, vehicle, group, price});
    return {order: order.slice(), km, hours, days, nights: slept, peak, longest, curve, log, stops, over, shut, quality, richness, joy: 100 * quality * richness, ...c, vehicle, month, group, price};
}
/** Sabit xərc (maşın sayı ilə pillə-pillə artır) və hər qonağa düşən dəyişən xərc. */
export function costs({stops, km, days, jeep, vehicle, group, price}) {
    const V = VEHICLES[vehicle], fixedFor = n => (days ? OFFICE + days * GUIDE + Math.max(1, Math.ceil(n / V.seats)) * (days * V.day + km * V.km) : 0);
    const each = stops.reduce((s, p) => s + p.nights * NODES[p.id].hotel + NODES[p.id].fee, 0) + days * FOOD + jeep * JEEP;
    const fixed = fixedFor(group), profitFor = n => n * (price - each) - fixedFor(n);
    return {fixed, each, fixedFor, profitFor, profit: profitFor(group), perGuest: group ? each + fixed / group : 0, cars: Math.max(1, Math.ceil(group / V.seats))};
}
/** Zərərsizlik nöqtəsi: mənfəətin mənfi olmadığı ən kiçik qrup (120 nəfərə qədər), yoxdursa null. */
export function breakEven(r) { if (!r.order.length) return null; for (let n = 1; n <= 120; n++) if (r.profitFor(n) >= 0) return n; return null; }

// ── tapşırıqların şərtləri ─────────────────────────────────────
export const sameSet = (a, b) => a.length === b.length && a.every(k => b.includes(k));
export const handOk = (order, byHand) => byHand && order.length >= 7 && tourKm(order) <= 1.05 * tourKm(exact(order)) + 1e-9;
export const GREED = 0.15;
export const greedGap = order => { const e = tourKm(exact(order)); return e ? tourKm(nearest(order)) / e - 1 : 0; };
export const restOk = r => r.order.length >= 6 && r.peak <= 45 && r.joy >= 75;
/** Eyni yerlər, iki ay: birində tutum aşılır, o birində yox və məmnunluq ən azı 5 bal çoxdur. */
export function seasonShown(rows) { return rows.some(a => a.over > 0 && rows.some(b => b.over === 0 && b.shut === 0 && b.month !== a.month && sameSet(a.order, b.order) && a.order.length >= 5 && b.joy >= a.joy + 5)); }
export const MASTER = {stops: 8, days: 9, peak: 50, joy: 86, price: 1050, margin: 0.1};
export const masterOk = r => r.order.length >= MASTER.stops && r.days <= MASTER.days && r.peak <= MASTER.peak && r.joy >= MASTER.joy && !r.over.length && !r.shut.length && r.price <= MASTER.price && r.profit >= MASTER.margin * r.group * r.price;
