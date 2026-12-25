// DNT ekspertizası — saf model: PZR (dövrlər, səmərə, plato, səhv praymer bağlanması) və
// aqaroza gelində miqrasiya. DOM və təsadüfi ədəd yoxdur (təsadüf toxumla verilir).
//   PZR:  Nᵢ₊₁ = Nᵢ·(1 + E·A·(1 − Nᵢ/K));   gel:  d = μ₀·exp(−k·T·√(N/1000))·∫E dt
// Sadələşdirmələr: profil VNTR tiplidir (uzunluğu fərqlənən fraqmentlər), çünki həqiqi STR
// allelləri 4 bp fərqlənir və aqaroza gelində ayrılmır — orada kapilyar elektroforez işlədilir.

export const PRIMERS = {F: "AGTCCTGATGCAATCGGTAC", R: "TGCATCGAACCTGTTGACCA"};
export const N0 = 1000;                 // dəlildəki başlanğıc nüsxə sayı
export const PLATEAU = 1e12;            // praymer/dNTP tükənir
export const TARGET = 1080;             // ən uzun hədəf fraqment, bp
export const GEL = {len: 8, gap: 15, mu0: 1.08, k: 0.93, lanes: 6};   // sm, sm, sm/saat hər V/sm üçün
export const LADDER = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1200, 1500];
export const SAMPLES = ["marker", "evidence", "A", "B", "C"];
const ALLELES = [180, 250, 330, 430, 550, 690, 870, 1080];
const sig = x => 1 / (1 + Math.exp(-x));

/** Praymerin ərimə temperaturu: Tm = 64,9 + 41·(G + C − 16,4)/N (14 nukleotiddən uzun praymerlər üçün). */
export function tm(seq) {
    const gc = [...seq].filter(c => c === "G" || c === "C").length;
    return 64.9 + (41 * (gc - 16.4)) / seq.length;
}
export const TM = Math.min(tm(PRIMERS.F), tm(PRIMERS.R));

/** Taq-polimerazanın yarımparçalanma müddəti, dəq (92,5 °C — 130; 95 °C — 40; 97,5 °C — 9). */
export function taqHalfLife(T) {
    const pts = [[90, 400], [92.5, 130], [95, 40], [97.5, 9], [100, 2]];
    return logInterp(pts, T);
}
/** Taq sürəti, nt/s (22 °C — 0,25; 37 °C — 1,5; 55 °C — 24; 70–75 °C — 60 və daha çox; yuxarıda düşür). */
export function taqRate(T) { return logInterp([[22, 0.25], [37, 1.5], [55, 24], [70, 60], [75, 90], [80, 60], [85, 8], [95, 0.1]], T); }
function logInterp(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
        const [a, b] = [pts[i - 1], pts[i]], t = (x - a[0]) / (b[0] - a[0]);
        return Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * t);
    }
    return pts.at(-1)[1];
}

/** Üç temperaturun ayrı-ayrı payları və bir dövrün səmərəsi (0…0,97). */
export function pcrFactors({den, ann, ext}) {
    const melt = sig((den - 90) / 0.9);                               // zəncirlərin ayrılması
    const bind = sig((TM + 3 - ann) / 1.3);                           // praymerin bağlanması
    const wrong = sig((TM - 9 - ann) / 1.4);                          // səhv yerə bağlanma
    const grow = Math.min(1, (taqRate(ext) * 30) / (TARGET * 1.2));   // 30 s-də tamamlanan pay
    return {melt, bind, wrong, grow, eff: 0.97 * melt * bind * grow};
}

/** Bütün proqram: hər dövrün sonunda nüsxə sayı. */
export function pcr(p) {
    const f = pcrFactors(p), half = taqHalfLife(p.den), curve = [N0];
    let n = N0, act = 1;
    for (let i = 0; i < p.cycles; i++) {
        n *= 1 + f.eff * Math.min(1, act * 3) * (1 - n / PLATEAU);     // ferment ~3 dəfə artıq götürülür
        act *= Math.pow(0.5, 0.75 / half);                            // hər dövrdə ~45 s yüksək temperatur
        curve.push(n);
    }
    const dirty = f.wrong > 0.12;
    return {curve, copies: n, taq: act, ...f, dirty, ok: n >= 1e11 && !dirty};
}
/** Gel zolağının parlaqlığı 0…1: ~10⁹ nüsxə hələ görünmür, 10¹¹ parlaqdır. */
export const brightness = copies => Math.max(0, Math.min(1, (Math.log10(Math.max(1, copies)) - 9) / 2));

// ── gel ────────────────────────────────────────────────────────────────
/** Nisbi yürüklük (0…1): qatı geldə uzun fraqment daha çox ləngiyir. */
export const mobility = (bp, pct) => Math.exp(-GEL.k * pct * Math.sqrt(bp / 1000));
export const DYE = {blue: 250, cyan: 3000};    // boyaların getdiyi fraqment ölçüsü (təqribən)

/** ∫E dt (V·saat/sm) toplanmış yola görə məsafə, sm; heat — kənar zolaqların ləngiməsi, x — −1…1. */
export function distance(bp, pct, charge, heat = 0, x = 0) {
    return GEL.mu0 * mobility(bp, pct) * charge * (1 - heat * x * x);
}
/** Gərginlik artanda qızma: ≈ 9 V/sm-dən yuxarı «təbəssüm» effekti. */
export const heatOf = V => Math.max(0, Math.min(0.2, (V / GEL.gap - 9) * 0.045));
export const laneX = i => (i - (GEL.lanes - 1) / 2) / ((GEL.lanes - 1) / 2);
/** Zolağın yarımeni, sm: diffuziya və qızma. */
export const bandSigma = (hours, heat) => 0.035 + 0.018 * Math.sqrt(hours) + heat * 0.35;

/** Mövqedən ölçüyə: marker nöqtələri arasında lg(bp) üzrə xətti interpolyasiya. */
export function sizeAt(points, d) {
    const p = points.slice().sort((a, b) => a.d - b.d);
    if (p.length < 2) return null;
    let i = 1; while (i < p.length - 1 && d > p[i].d) i++;
    const a = p[i - 1], b = p[i], t = (d - a.d) / (b.d - a.d);
    if (t < -0.6 || t > 1.6) return null;
    return Math.pow(10, Math.log10(a.bp) + (Math.log10(b.bp) - Math.log10(a.bp)) * t);
}

// ── iş ─────────────────────────────────────────────────────────────────
export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const shared = (a, b) => a.filter(x => b.includes(x)).length;

/** İşin profilləri: dəlil bir şəxslə tam uyğundur, digər ikisi 1–3 zolaqla fərqlənir. */
export function makeCase(seed) {
    const rng = seeded(seed), pick = () => {
        const pool = ALLELES.slice(), out = [];
        while (out.length < 4) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
        return out.sort((a, b) => a - b);
    };
    const evidence = pick(), who = "ABC"[Math.floor(rng() * 3)], p = {evidence, who};
    const used = [evidence];
    for (const id of "ABC") {
        if (id === who) { p[id] = evidence.slice(); continue; }
        let c; do c = pick(); while (used.some(u => u.join() === c.join()) || shared(c, evidence) < 1 || shared(c, evidence) > 3);
        used.push(c); p[id] = c;
    }
    return p;
}

/** Quyudakı nümunənin fraqmentləri: [{bp, k: parlaqlıq}], smear — yad məhsul fonu. */
export function fragments(sample, kase, result) {
    if (sample === "marker") return {bands: LADDER.map(bp => ({bp, k: bp === 500 || bp === 1000 ? 1 : 0.62})), smear: 0};
    if (sample !== "evidence") return {bands: (kase[sample] || []).map(bp => ({bp, k: 0.9})), smear: 0};
    if (!result) return {bands: [], smear: 0};
    const k = brightness(result.copies), bands = kase.evidence.map(bp => ({bp, k: 0.9 * k}));
    if (result.dirty) { const w = k * Math.min(0.8, result.wrong + 0.2); bands.push({bp: 290, k: w}, {bp: 480, k: w * 0.8}, {bp: 780, k: w * 0.7}); }
    return {bands: bands.filter(b => b.k > 0.03), smear: result.dirty ? 0.35 * k : 0};
}
