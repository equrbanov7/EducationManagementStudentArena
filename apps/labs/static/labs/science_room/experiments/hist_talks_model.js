// «Danışıqlar masası» modeli (DOM-suz): iki uydurma ölkə, dörd məsələ, gizli çəkilər, ehtiyat həddi (BATNA),
// bütün paketlərin sadalanması, Pareto sərhədi, Neş həlli, suallara cavab, etibar və parlament səsverməsi.

export const SIDES = ["Z", "L"];
export const COUNTRY = {Z: {name: "Zirvəstan", short: "Zirvə", color: "#b5542f", about: "dağlıq, çayın başı, dənizə çıxışı yoxdur"}, L: {name: "Limanya", short: "Liman", color: "#1f6f8b", about: "düzənlik, çayın mənsəbi, liman"}};
// good — hansı istiqamət sərfəlidir (+1: böyük qiymət); pow — azalan fayda dərəcəsi
export const ISSUES = [
    {id: "water", name: "Su", label: "Buraxılan su", unit: "m³/s", min: 40, max: 120, step: 10, Z: -1, L: 1},
    {id: "transit", name: "Tranzit haqqı", label: "Tranzit haqqı", unit: "ş.p./ton", min: 2, max: 18, step: 2, Z: -1, L: 1},
    {id: "tariff", name: "Gömrük tarifi", label: "Gömrük tarifi", unit: "%", min: 0, max: 20, step: 4, Z: 1, L: -1},
    {id: "post", name: "Məntəqə", label: "Sərhəd məntəqəsi", unit: "saat", min: 8, max: 24, step: 4, Z: 1, L: 1},
];
export const issue = id => ISSUES.find(i => i.id === id);
const POW = 1.35;                                              // v = 1 − (1 − s)^1,35: ilk güzəşt daha dəyərlidir
export const START = {water: 80, transit: 10, tariff: 12, post: 8, fund: false, phase: false};
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const snap = (id, v) => { const i = issue(id); return clamp(i.min + Math.round((v - i.min) / i.step) * i.step, i.min, i.max); };
export function cleanPack(p) { const out = {}; for (const i of ISSUES) out[i.id] = snap(i.id, Number.isFinite(p?.[i.id]) ? p[i.id] : START[i.id]); out.fund = !!p?.fund; out.phase = !!p?.phase; return out; }

const BASES = [
    {w: {Z: {water: 14, transit: 48, tariff: 24, post: 14}, L: {water: 46, transit: 12, tariff: 30, post: 12}}, r: {Z: 46, L: 44}},
    {w: {Z: {water: 44, transit: 18, tariff: 14, post: 24}, L: {water: 16, transit: 26, tariff: 46, post: 12}}, r: {Z: 44, L: 46}},
];
export const CASES = BASES.length;
/** Ssenari: çəkilər cəmi 100; toxum onları bir az tərpədir, sıra dəyişmir. */
export function createCase(n = 0) {
    const base = BASES[n % CASES], rnd = seeded(77 + n), w = {};
    for (const s of SIDES) { const d = Math.round((rnd() * 2 - 1) * 2), ids = ISSUES.map(i => i.id).sort((a, b) => base.w[s][b] - base.w[s][a]); w[s] = {...base.w[s]}; w[s][ids[0]] += d; w[s][ids[1]] -= d; }
    return {n, w, r: {Z: base.r.Z + Math.round(rnd() * 2), L: base.r.L + Math.round(rnd() * 2)}};
}
/** Tərəf üçün məsələnin dəyəri 0…1. */
export function value(side, id, x) { const i = issue(id), s = (x - i.min) / (i.max - i.min), t = i[side] > 0 ? s : 1 - s; return 1 - (1 - t) ** POW; }
export const SIDE_COST = 3;                                     // fond və ya mərhələli keçid öz ölkəsinə 3 xala başa gəlir
export function utility(cs, side, p) { let u = 0; for (const i of ISSUES) u += cs.w[side][i.id] * value(side, i.id, p[i.id]); return u - (side === "Z" && p.fund ? SIDE_COST : 0) - (side === "L" && p.phase ? SIDE_COST : 0); }

export function allPackages(cs) {
    const out = [], range = i => Array.from({length: Math.round((i.max - i.min) / i.step) + 1}, (_, k) => i.min + k * i.step), [A, B, C, D] = ISSUES.map(range);
    for (const water of A) for (const transit of B) for (const tariff of C) for (const post of D) { const p = {water, transit, tariff, post}; out.push({p, z: utility(cs, "Z", p), l: utility(cs, "L", p)}); }
    return out;
}
/** Pareto sərhədi: heç bir başqa paket hər iki tərəfə eyni anda ən azı eyni, birinə isə çox vermir. */
export function pareto(all) {
    const s = all.slice().sort((a, b) => b.z - a.z || b.l - a.l), out = []; let best = -Infinity;
    for (const q of s) if (q.l > best + 1e-9) { out.push(q); best = q.l; }
    return out;
}
/** Sərhədə qədər məsafə: hər iki tərəfə eyni anda neçə xal əlavə etmək olar. */
export function slack(front, z, l) { let m = 0; for (const f of front) m = Math.max(m, Math.min(f.z - z, f.l - l)); return m; }
export const nashProduct = (z, l, r) => (z > r.Z && l > r.L ? (z - r.Z) * (l - r.L) : 0);
export function nash(all, r) { let best = null, m = 0; for (const q of all) { const v = nashProduct(q.z, q.l, r); if (v > m) { m = v; best = q; } } return {...best, product: m}; }
export function analyse(cs) { const all = allPackages(cs), front = pareto(all); return {all, front, nash: nash(all, cs.r)}; }

// ── Suallar ─────────────────────────────────────────────────────
export const levelOf = w => (w >= 38 ? 2 : w >= 20 ? 1 : 0);
/** Gizli çəki haqqında bilinən aralıq. asked: 0 — heç nə, 1 — «nə qədər vacibdir», 2 — «niyə». */
export function known(cs, side, id, asked) {
    const w = cs.w[side][id]; if (!asked) return [0, 60];
    if (asked >= 2) return [w, w];
    const off = (id.length * 3 + side.charCodeAt(0) + cs.n) % 9 - 4; return [Math.max(0, w + off - 9), w + off + 9];
}
/** Faydanın bilinən aralığı (çəkilər dəqiqləşdikcə daralır). */
export function utilityRange(cs, side, p, asked) {
    let lo = 0, hi = 0, mid = 0, sum = 0; const parts = ISSUES.map(i => { const [a, b] = known(cs, side, i.id, asked[i.id]); return {v: value(side, i.id, p[i.id]), a, b, m: (a + b) / 2}; });
    for (const q of parts) { lo += q.a * q.v; hi += q.b * q.v; mid += q.m * q.v; sum += q.m; }
    const cost = (side === "Z" && p.fund) || (side === "L" && p.phase) ? SIDE_COST : 0, c = clamp(mid * 100 / sum, 0, 100) - cost, exact = parts.every(q => q.a === q.b);
    return exact ? {mid: c, lo: c, hi: c, exact} : {mid: c, lo: clamp(Math.min(lo, c), 0, 100), hi: clamp(Math.max(hi, c), 0, 100), exact};
}
export const TRUST_NEEDED = 60, BLUFF = 16;
/** «Razılaşma alınmasa?»: etibar azdırsa, tərəf həddini şişirdir. */
export const batnaAnswer = (cs, side, trust) => (trust >= TRUST_NEEDED ? {value: cs.r[side], honest: true} : {value: cs.r[side] + BLUFF, honest: false});
export const trustAfter = (trust, u, r) => clamp(trust + (u >= r ? 6 : u < r - 10 ? -8 : -2), 0, 100);

// ── Daxili siyasət: parlament ───────────────────────────────────
export const FACTIONS = {
    Z: [{id: "ind", name: "Sənaye", seats: 38, issue: "transit", need: 0.5}, {id: "farm", name: "Fermerlər", seats: 34, issue: "tariff", need: 0.5, soften: "fund"}, {id: "vil", name: "Dağ kəndləri", seats: 28, issue: "water", need: 0.4}],
    L: [{id: "agr", name: "Suvarma", seats: 40, issue: "water", need: 0.5}, {id: "port", name: "Limançılar", seats: 33, issue: "transit", need: 0.45, soften: "phase"}, {id: "tra", name: "Tacirlər", seats: 27, issue: "tariff", need: 0.45}],
};
export function ratify(p) {
    const out = {};
    for (const s of SIDES) { const votes = FACTIONS[s].map(f => ({...f, yes: value(s, f.issue, p[f.issue]) >= f.need - 1e-9 || !!(f.soften && p[f.soften])})); out[s] = {votes, yes: votes.reduce((a, f) => a + (f.yes ? f.seats : 0), 0)}; out[s].pass = out[s].yes >= 51; }
    out.pass = out.Z.pass && out.L.pass; return out;
}

// ── Tapşırıq şərtləri ───────────────────────────────────────────
/** Jurnalda iki təklif: ikincisi hər iki tərəfə ən azı gap xal çox verir. */
export const mutualGain = (rows, gap = 8) => rows.some((a, i) => rows.slice(i + 1).some(b => b.z >= a.z + gap - 1e-9 && b.l >= a.l + gap - 1e-9));
export const accepted = (cs, z, l) => z >= cs.r.Z && l >= cs.r.L;

const SAY = {
    Z: {
        water: ["Bəndimiz köhnədir, suyu saxlasaq da, elektrik az artır.", "Qış üçün anbarda su lazımdır, yayda isə buraxa bilərik.", "Elektrikin çoxunu bu bənd verir: su azalsa, şəhərlər işıqsız qalar."],
        transit: ["Yükümüzün az hissəsi dəmir yolu ilə gedir.", "Haqq qalxanda taxılın qiyməti də qalxır, amma dözürük.", "Dənizə çıxışımız yoxdur: hər ton filiz sizin limandan keçir."],
        tariff: ["Bazarımız kiçikdir, tarif büdcəyə az gəlir verir.", "Fermerlərimiz ucuz idxaldan qorxur, onlara vaxt lazımdır.", "Tarif büdcənin əsas gəliridir."],
        post: ["Məntəqə uzun işləsə, pis olmaz.", "Sürücülərimiz növbədə gecələyir, uzun iş saatı istəyirik.", "Məntəqə bağlananda bütün ticarət dayanır."],
    },
    L: {
        water: ["Quyularımız var, çaydan az asılıyıq.", "Suvarma üçün yay aylarında su vacibdir.", "Tarlaların hamısı bu çaydan içir: su azalsa, məhsul quruyur."],
        transit: ["Tranzit haqqı limanın gəlirində kiçik paydır.", "Limançıların maaşı bu haqdan ödənir.", "Limanın bütün büdcəsi tranzitdən gəlir."],
        tariff: ["Meyvəmizi başqa bazara da satırıq.", "Tacirlərimiz tarifə görə hər il mal itirir.", "İxracımızın çoxu sizin bazara gedir: tarif fabriklərimizi bağlayır."],
        post: ["Məntəqənin saatı bizi az narahat edir, uzun olsa, yaxşıdır.", "Yük maşınlarımız səhəri gözləyir, uzun saat istəyirik.", "Məntəqə bağlananda meyvə xarab olur."],
    },
};
export const VAGUE = ["Bu, bizim üçün həlledici deyil.", "Vacibdir, amma danışmaq olar.", "Bu, bizim üçün çox vacibdir!"];
export const reason = (cs, side, id) => SAY[side][id][levelOf(cs.w[side][id])];
export const topIssue = (cs, side) => ISSUES.map(i => i.id).sort((a, b) => cs.w[side][b] - cs.w[side][a])[0];
