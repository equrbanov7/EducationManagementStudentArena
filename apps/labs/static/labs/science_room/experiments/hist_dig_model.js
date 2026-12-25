// «Qazıntı və yaş» modeli (DOM-suz): uydurma «Çinarlı yamac» yaşayış yerinin təbəqələri, onları kəsən quyu,
// səthin qazılması, tapıntıların sınması, radiokarbon yaşı, çirklənmə və sadələşdirilmiş kalibrləmə.
// Uzunluqlar sm, yaşlar «il BP» (1950-dən əvvəl), təqvim illəri tam ədəddir (e.ə. — mənfi).

export const WIDTH = 600, MAX_DEPTH = 212, COLS = 120, STEP = WIDTH / COLS;
export const SQUARES = ["A", "B", "C", "D", "E", "F"];
export const LIBBY = 8033, PHYSICAL = 5730 / Math.LN2;       // Libbi ortalama ömrü; fiziki yarımparçalanma 5730 il → 8267
export const UNITS = {
    L1: {name: "1-ci qat", note: "çim və müasir torpaq", color: "#6f5a3c"},
    L2: {name: "2-ci qat", note: "boz-sarı, əhəng qırıntılı", color: "#b39a6b"},
    P: {name: "Quyunun dolğusu", note: "tünd, yumşaq, qarışıq", color: "#54483c"},
    L3: {name: "3-cü qat", note: "yanğın: qara kül, qırmızı kərpic", color: "#8c4a34"},
    L4: {name: "4-cü qat", note: "açıq sarı gilli", color: "#c9a765"},
    L5: {name: "5-ci qat", note: "boz-qonur, sıx", color: "#8d7f6c"},
    S: {name: "Ana torpaq", note: "insan izi yoxdur", color: "#dcc08a"},
};
export const CONTEXTS = ["L1", "L2", "P", "L3", "L4", "L5"];

export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ── Sahə ────────────────────────────────────────────────────────
// kind → {ad, qat, növ, tip}; sample — karbon nümunəsi (kömür, sümük, toxum)
export const KINDS = {
    glass: {name: "Şüşə butulka", unit: "L1", r: 8, about: "zavod istehsalı, XX əsr"},
    bowl: {name: "Şirli kasa", unit: "L2", r: 9, vessel: "sgraffito"},
    whorl: {name: "İy başlığı", unit: "L2", r: 7, about: "ip əyirmək üçün gil dairə; min illərlə dəyişməyib, yaş vermir"},
    coin: {name: "Mis sikkə", unit: "P", r: 7, about: "üstündə kəsilmə ili oxunur"},
    beam: {name: "Kömürləşmiş tir", unit: "P", r: 7, sample: true},
    dish: {name: "Qırmızı badya", unit: "L3", r: 9, vessel: "red"},
    ash: {name: "Yanğın kömürü", unit: "L3", r: 7, sample: true},
    jug: {name: "Novlu küpə", unit: "L4", r: 11, vessel: "grey"},
    bone: {name: "Heyvan sümüyü", unit: "L4", r: 7, sample: true},
    cup: {name: "Qara cilalı qab", unit: "L5", r: 9, vessel: "black"},
    pin: {name: "Tunc sancaq", unit: "L5", r: 7, about: "tunc: dəmirdən əvvəlki və erkən dəmir dövrü"},
    seeds: {name: "Yanmış buğda", unit: "L5", r: 7, sample: true, roots: 0.06},
};
export const TYPES = {
    black: {name: "Qara cilalı, ağ naxışlı", from: -1300, to: -900},
    grey: {name: "Boz, uzun novlu küpə", from: -700, to: -300},
    red: {name: "Qırmızı anqoblu badya", from: 100, to: 400},
    sgraffito: {name: "Şirli, cızma naxışlı kasa", from: 1100, to: 1300},
    blue: {name: "Ağ-mavi naxışlı kasa", from: 1500, to: 1700},
    pithos: {name: "Qalın divarlı təsərrüfat küpü", from: -800, to: 1200},
};
export const VESSELS = Object.keys(KINDS).filter(k => KINDS[k].vessel);
export const SAMPLES = Object.keys(KINDS).filter(k => KINDS[k].sample);

export function createSite(seed = 1) {
    const rnd = seeded(seed), j = a => (rnd() * 2 - 1) * a, wave = [1, 2, 3, 4, 5].map(() => [rnd() * 6.283, rnd() * 6.283]);
    const base = [24 + j(3), 66 + j(4), 96 + j(4), 142 + j(4), 190 + j(4)];
    const boundary = (i, x) => base[i] + 4 * Math.sin(x / 95 + wave[i][0]) + 2 * Math.sin(x / 37 + wave[i][1]);
    // quyu 3-cü qatın üstündən (2-ci qatın altından) qazılıb, 5-ci qata qədər enir
    const pit = {x: (rnd() < 0.5 ? 215 : 375) + j(18), top: 58, bottom: 36, depth: 178 + j(4)};
    const inPit = (x, d) => {
        const up = boundary(1, x);
        if (d < up || d > pit.depth) return false;
        const k = (d - 62) / (pit.depth - 62), half = pit.top + (pit.bottom - pit.top) * clamp(k, 0, 1);
        return Math.abs(x - pit.x) < half * (k > 0.86 ? Math.sqrt(Math.max(0, 1 - ((k - 0.86) / 0.14) ** 2)) * 0.35 + 0.65 : 1);
    };
    function unitAt(x, d) {
        if (d < boundary(0, x)) return "L1";
        if (inPit(x, d)) return "P";
        for (let i = 1; i < 5; i++) if (d < boundary(i, x)) return "L" + (i + 1);
        return "S";
    }
    // tapıntılar: hər qatda sütunlar üzrə səpələnir, quyuya düşmür, üst-üstə durmur
    const finds = [];
    const place = (kind, x, d) => finds.push({kind, x: Math.round(x), d: Math.round(d), r: KINDS[kind].r});
    place("coin", pit.x + 14 + j(4), 160 + j(3)); place("beam", pit.x - 18 + j(4), 124 + j(5));
    const spots = {L1: ["glass"], L2: ["bowl", "whorl"], L3: ["dish", "ash"], L4: ["jug", "bone"], L5: ["cup", "pin", "seeds"]};
    CONTEXTS.filter(u => u !== "P").forEach(u => {
        const i = Number(u[1]) - 1;
        for (const kind of spots[u]) {
            for (let n = 0; n < 400; n++) {
                const x = 30 + rnd() * (WIDTH - 60), a = i ? boundary(i - 1, x) : 4, b = boundary(i, x), r = KINDS[kind].r, d = (a + b) / 2 + j(Math.max(0, (b - a) / 2 - r - 3));
                if (i >= 2 && Math.abs(x - pit.x) < pit.top + 22) continue;
                if (Math.abs(x % 100 - 50) > 42) continue;                                 // kvadratın sərhədində qalmasın
                if (finds.some(f => Math.abs(f.x - x) < 27 && Math.abs(f.d - d) < 60) || unitAt(x, d) !== u) continue;
                place(kind, x, d); break;
            }
        }
    });
    // həqiqi tarixlər (təqvim ili) — nümunənin öldüyü il
    const dates = {beam: 1095 + Math.round(j(20)), ash: 250 + Math.round(j(25)), bone: -560 + Math.round(j(30)), seeds: -1250 + Math.round(j(25))};
    return {seed, base, boundary, pit, inPit, unitAt, finds, dates, coin: 1186 + Math.round(j(9))};
}

export const squareOf = x => SQUARES[clamp(Math.floor(x / 100), 0, 5)];

// ── Qazma ───────────────────────────────────────────────────────
export const TOOLS = {
    trowel: {name: "Mala", radius: 24, rate: 0.16, limit: 190, soft: 3.5},
    brush: {name: "Fırça", radius: 27, rate: 0.055, limit: 430, soft: 1.2},
};
/** Xəndək: surf[i] — i-ci sütunda açılmış dərinlik. items — tapıntıların vəziyyəti. */
export function createTrench(site, saved) {
    const ok = saved && Array.isArray(saved.surf) && saved.surf.length === COLS;
    const surf = Array.from({length: COLS}, (_, i) => (ok && Number.isFinite(saved.surf[i]) ? clamp(saved.surf[i], 0, MAX_DEPTH) : 0));
    const items = site.finds.map(f => {
        const s = saved?.items?.[f.kind] || {};
        return {...f, health: Number.isFinite(s.h) ? clamp(s.h, 0, 1) : 1, context: CONTEXTS.includes(s.c) ? s.c : null};
    });
    const col = x => clamp(Math.floor(x / STEP), 0, COLS - 1);
    const depthAt = x => surf[col(x)];
    const exposure = it => clamp((depthAt(it.x) - (it.d - it.r)) / (2 * it.r), 0, 1);
    const isOpen = it => exposure(it) >= 0.8;
    /** Tapıntı götürülməyincə altı qazılmır. */
    const floorAt = i => { let limit = MAX_DEPTH; for (const it of items) if (!it.context && Math.abs(it.x - (i + 0.5) * STEP) < it.r + 2) limit = Math.min(limit, it.d + it.r * 0.85); return limit; };
    /** x (sm) üzərində alətin travel (sm) qədər sürtülməsi; speed — ekran sürəti (px/s). Qaytarır {removed, contact, over, broke}. */
    function stroke(tool, x, travel, speed) {
        const T = TOOLS[tool], out = {removed: 0, contact: null, near: null, over: Math.max(0, speed / T.limit - 1), broke: null};
        for (const it of items) {
            if (it.context || Math.abs(it.x - x) > T.radius + it.r * 0.6) continue;
            const gap = it.d - it.r - depthAt(it.x);
            if (gap < 9 && gap > 0) out.near = it;
            if (gap <= T.soft) {
                out.contact = it;
                if (out.over > 0 && it.health > 0 && !KINDS[it.kind].sample) {
                    it.health = Math.max(0, it.health - out.over * travel * 0.012 * (tool === "trowel" ? 2 : 1));
                    if (it.health === 0) out.broke = it;
                }
            }
        }
        const a = col(x - T.radius), b = col(x + T.radius);
        for (let i = a; i <= b; i++) {
            const cx = (i + 0.5) * STEP, k = 1 - Math.abs(cx - x) / (T.radius + 3);
            if (k <= 0) continue;
            const limit = floorAt(i);
            const before = surf[i];
            surf[i] = Math.max(before, Math.min(limit, before + travel * T.rate * Math.min(1, k * 1.6)));
            out.removed += surf[i] - before;
        }
        for (const dir of [1, -1]) for (let i = dir > 0 ? 1 : COLS - 2; i >= 0 && i < COLS; i += dir) {     // dik kənar tökülür
            const need = surf[i - dir] - 13; if (surf[i] < need) surf[i] = Math.max(surf[i], Math.min(need, floorAt(i)));
        }
        return out;
    }
    /** Klaviatura üçün: bir kvadratdan h sm ehtiyatla götür; tapıntıya çatanda dayanır. */
    function lower(square, h) {
        const s = SQUARES.indexOf(square) * 20, found = [];
        for (let i = s; i < s + 20; i++) {
            surf[i] = Math.max(surf[i], Math.min(floorAt(i), surf[i] + h));
        }
        for (const it of items) if (!it.context && squareOf(it.x) === square && isOpen(it)) found.push(it);
        return found;
    }
    return {site, surf, items, col, depthAt, exposure, isOpen, stroke, lower, get: k => items.find(i => i.kind === k),
        safeOpen: () => items.filter(it => (it.context || isOpen(it)) && it.health > 0).length,
        save: () => ({surf: surf.map(v => Math.round(v)), items: Object.fromEntries(items.map(i => [i.kind, {h: Math.round(i.health * 100) / 100, c: i.context}]))})};
}

// ── Radiokarbon ─────────────────────────────────────────────────
/** Şərti radiokarbon yaşı: t = −8033 · ln F (Libbi). */
export const ageOf = F => -LIBBY * Math.log(F);
export const fractionOf = t => Math.exp(-t / LIBBY);
/** Fiziki yarımparçalanma dövrü (5730 il) ilə yoxlama. */
export const physicalAge = F => -PHYSICAL * Math.log(F);
export const sigmaAge = (F, sF) => LIBBY * sF / F;
/** c payı qədər müasir karbon (F = 1) qarışsa. */
export const contaminate = (F, c) => F * (1 - c) + c;
/** AMS sayı: dəqiqədə 1100·F ion; nisbi xəta 1/√N və cihazın 0,2 %-i. */
export function countError(F, minutes) { const n = 1100 * F * minutes; return F * Math.hypot(1 / Math.sqrt(n), 0.002); }

// Təqvim yaşı (il BP) → radiokarbon yaşı. IntCal əyrisinin kobud, hamarlanmış təxmini (tədris üçün).
export const CURVE = [[300, 230], [400, 340], [550, 570], [650, 680], [750, 860], [850, 945], [950, 1035], [1250, 1290], [1500, 1590], [1700, 1790], [1950, 1990], [2150, 2160], [2350, 2340], [2420, 2430], [2700, 2500], [2750, 2620], [2950, 2840], [3200, 3010], [3450, 3230], [3700, 3450], [4150, 3770]];
const interp = (v, a, b) => {
    const T = CURVE; let i = 1; while (i < T.length - 1 && v > T[i][a]) i++;
    const p = T[i - 1], q = T[i]; return p[b] + (q[b] - p[b]) * (v - p[a]) / (q[a] - p[a]);
};
export const carbonFromCal = bp => interp(bp, 0, 1);
export const calFromCarbon = t => interp(clamp(t, CURVE[0][1], CURVE[CURVE.length - 1][1]), 1, 0);
export const yearOf = bp => { const y = Math.round(1950 - bp); return y > 0 ? y : y - 1; };       // 0-cı il yoxdur
export const bpOf = year => 1950 - (year > 0 ? year : year + 1);
/** ≈95 % aralıq: t ± 2σ əyridən təqvimə köçürülür. */
export function calibrate(t, s) { return {from: yearOf(calFromCarbon(t + 2 * s)), to: yearOf(calFromCarbon(t - 2 * s)), mid: yearOf(calFromCarbon(t))}; }

function gauss(rnd) { return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283185 * rnd()); }
/** Nümunənin ölçülməsi. clean — turşu–qələvi–turşu təmizləməsi aparılıb. */
export function measure(site, kind, {clean = false, minutes = 20} = {}, rnd) {
    const F0 = fractionOf(carbonFromCal(bpOf(site.dates[kind]))), c = clean ? 0 : KINDS[kind].roots || 0, F = contaminate(F0, c), sF = countError(F, minutes);
    const m = Math.round((F + clamp(gauss(rnd), -1.8, 1.8) * sF) * 1e4) / 1e4;
    return {kind, clean, minutes, F: m, sF: Math.round(sF * 1e4) / 1e4};
}
/** İstifadəçinin hesabladığı yaş ölçmə xətası daxilində düzdürmü. */
export const ageRight = (m, t) => Math.abs(t - ageOf(m.F)) <= Math.max(12, sigmaAge(m.F, m.sF) * 0.5);

// ── Ardıcıllıq ──────────────────────────────────────────────────
export const EVENTS = {
    l5: "5-ci qat yığılır", l4: "4-cü qat yığılır", l3: "Yanğın, 3-cü qat", cut: "Quyu qazılır", fill: "Quyu dolur", l2: "2-ci qat yığılır", l1: "Müasir torpaq, 1-ci qat",
};
export const ORDER = ["l5", "l4", "l3", "cut", "fill", "l2", "l1"];
export const RULES = [
    ["l5", "l4", "4-cü qat 5-cinin üstündədir: üstdəki qat alt qatdan cavandır."],
    ["l4", "l3", "3-cü qat 4-cünün üstündədir: üstdəki qat alt qatdan cavandır."],
    ["l3", "cut", "Quyu 3-cü qatı kəsib: kəsən iz kəsilən qatdan cavandır."],
    ["cut", "fill", "Quyu əvvəl qazılır, sonra dolur."],
    ["fill", "l2", "2-ci qat quyunun ağzını örtüb: örtən qat ondan cavandır."],
    ["l2", "l1", "1-ci qat hamısının üstündədir."],
];
/** Pozulmuş ilk qayda (mətn) və ya null. order — ən qədimdən ən cavana. */
export function violated(order) {
    if (order.length !== ORDER.length || new Set(order).size !== ORDER.length) return "Bütün hadisələri yerinə qoyun.";
    for (const [a, b, why] of RULES) if (order.indexOf(a) > order.indexOf(b)) return why;
    return null;
}
export const yearText = y => (y < 0 ? `e.ə. ${-y}` : String(y));
export const spanText = (a, b) => (a < 0 && b < 0 ? `e.ə. ${-a}–${-b}` : `${yearText(a)}–${yearText(b)}`);
/** Kartların masadakı qarışıq düzülüşü. */
export const shuffled = ["fill", "l2", "l5", "cut", "l1", "l4", "l3"];
