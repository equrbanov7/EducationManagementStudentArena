// İrsiyyət — təmiz model (DOM yoxdur): noxud çarpazlaşdırması və xi-kvadrat, qan qrupları ailəsi,
// X-ə ilişik əlamətdə Bayes hesabı, populyasiyada Rayt–Fişer modeli. Təsadüf yalnız verilən rng-dən gəlir.

/** Toxumlu təsadüfi ədəd generatoru (mulberry32). */
export function rng(seed) {
    let a = (Math.abs(Math.round(seed)) || 1) >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ── 1. Noxud ──────────────────────────────────────────────────────────
export const LABS = {
    mono: {genos: ["YY", "Yy", "yy"], classes: 2, start: ["Yy", "Yy"]},
    di: {genos: ["YYRR", "YyRr", "yyrr"], classes: 4, start: ["YyRr", "YyRr"]},
    mystery: {genos: ["YYRR", "YyRr", "yyrr"], classes: 4, start: ["?", "YYRR"]},
};
export const HIDDEN = ["YYRR", "YYRr", "YyRR", "YyRr"];
export const HYPOS = {
    mono: [["3:1", [3, 1]], ["1:1", [1, 1]], ["1:0", [1, 0]]],
    di: [["9:3:3:1", [9, 3, 3, 1]], ["1:1:1:1", [1, 1, 1, 1]], ["1:0:0:0", [1, 0, 0, 0]]],
};
HYPOS.mystery = HYPOS.di;

/** Genotipin qametləri: [{g: "YR", p: 0.25}, …]; genlər müxtəlif xromosomlardadır (sərbəst paylanma). */
export function gametes(geno) {
    let out = [{g: "", p: 1}];
    for (let i = 0; i < geno.length; i += 2) {
        const a = geno[i], b = geno[i + 1], next = [];
        for (const q of out) {
            if (a === b) next.push({g: q.g + a, p: q.p});
            else next.push({g: q.g + a, p: q.p / 2}, {g: q.g + b, p: q.p / 2});
        }
        out = next;
    }
    return out;
}
/** İki qametin birləşməsi: böyük hərf əvvəl yazılır. */
export function join(g1, g2) {
    let s = "";
    for (let i = 0; i < g1.length; i++) s += [g1[i], g2[i]].sort((a, b) => (a < b ? -1 : 1)).join("");
    return s;
}
/** Fenotip sinfi: 1 əlamət → 0 sarı, 1 yaşıl; 2 əlamət → 0 sarı hamar, 1 sarı qırışıq, 2 yaşıl hamar, 3 yaşıl qırışıq. */
export function phenotype(geno) {
    const green = geno[0] === "y" && geno[1] === "y" ? 1 : 0;
    if (geno.length === 2) return green;
    return green * 2 + (geno[2] === "r" && geno[3] === "r" ? 1 : 0);
}
export function classProbs(mother, father) {
    const p = new Array(mother.length === 2 ? 2 : 4).fill(0);
    for (const a of gametes(mother)) for (const b of gametes(father)) p[phenotype(join(a.g, b.g))] += a.p * b.p;
    return p;
}
const pick = (list, r) => { let k = r; for (const q of list) { k -= q.p; if (k < 0) return q.g; } return list[list.length - 1].g; };
/** n toxum: hər toxum üçün anadan və atadan bir təsadüfi qamet. Qaytarır: genotiplər. */
export function cross(mother, father, n, rand) {
    const A = gametes(mother), B = gametes(father);
    return Array.from({length: n}, () => join(pick(A, rand()), pick(B, rand())));
}
export const expected = (ratio, n) => { const s = ratio.reduce((a, b) => a + b, 0); return ratio.map(v => (n * v) / s); };

export const CRITICAL = {1: 3.841, 2: 5.991, 3: 7.815};            // α = 0,05
function erfc(x) {                                                   // Numerical Recipes, nisbi xəta < 1,2·10⁻⁷
    const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
}
/** P(χ² ≥ x), sərbəstlik dərəcəsi 1, 2 və ya 3. */
export function chiTail(x, df) {
    if (!(x > 0)) return 1;
    if (!Number.isFinite(x)) return 0;
    if (df === 2) return Math.exp(-x / 2);
    const one = erfc(Math.sqrt(x / 2));
    return df === 1 ? one : one + Math.sqrt((2 * x) / Math.PI) * Math.exp(-x / 2);
}
export function chiPdf(x, df) { return df === 1 ? Math.exp(-x / 2) / Math.sqrt(2 * Math.PI * x) : df === 2 ? Math.exp(-x / 2) / 2 : Math.sqrt(x / (2 * Math.PI)) * Math.exp(-x / 2); }
/** Xi-kvadrat testi. small: gözlənən say 5-dən azdır — test etibarlı deyil. */
export function chiTest(counts, ratio) {
    const n = counts.reduce((a, b) => a + b, 0), e = expected(ratio, n), df = counts.length - 1;
    if (!n) return {n, e, df, x: 0, p: 1, crit: CRITICAL[df], ok: false, small: true, reject: false};
    let x = 0;
    counts.forEach((o, i) => { x += e[i] > 0 ? (o - e[i]) ** 2 / e[i] : o > 0 ? Infinity : 0; });
    const small = e.some(v => v > 0 && v < 5), reject = x > CRITICAL[df];
    return {n, e, df, x, p: chiTail(x, df), crit: CRITICAL[df], small, reject, ok: !small && !reject};
}
/** Naməlum bitki: dörd mümkün genotipin sayılan toxumlara görə ehtimalı (əvvəlcə hamısı 1/4). */
export function identify(counts, father) {
    const L = HIDDEN.map(g => { const p = classProbs(g, father); return counts.reduce((s, c, i) => s + (c ? (p[i] > 0 ? c * Math.log(p[i]) : -Infinity) : 0), 0); });
    const top = Math.max(...L); if (!Number.isFinite(top)) return HIDDEN.map(() => 0.25);
    const w = L.map(v => Math.exp(v - top)), s = w.reduce((a, b) => a + b, 0);
    return w.map(v => v / s);
}

// ── 2. Ailə ───────────────────────────────────────────────────────────
export const ABO = ["AA", "AO", "BB", "BO", "AB", "OO"], RH = ["DD", "Dd", "dd"];
export const aboType = g => (g === "OO" ? "O" : g === "AB" ? "AB" : g[0]);
export const rhType = g => (g === "dd" ? "−" : "+");
const sorted = (a, b, order) => (order.indexOf(a) <= order.indexOf(b) ? a + b : b + a);
/** Uşaq bu valideynlərdən bu genotipi ala bilərmi? */
export function canInherit(child, mother, father, order) {
    for (const a of mother) for (const b of father) if (sorted(a, b, order) === child) return true;
    return false;
}
/** Ailə: 0 baba, 1 nənə → 2 (qız), 3 (oğul); 4 — qızın əri; 2 + 4 → 5, 6. */
export const PEOPLE = [
    {name: "Kamil", m: true}, {name: "Lalə"}, {name: "Nigar", par: [1, 0]}, {name: "Tural", m: true, par: [1, 0]},
    {name: "Elçin", m: true}, {name: "Aysel", par: [2, 4]}, {name: "Murad", m: true, par: [2, 4]},
];
export function bloodFamily(seed) {
    const rand = rng(seed), from = (l) => l[Math.floor(rand() * l.length)];
    for (let guard = 0; guard < 20000; guard++) {
        const g = [];
        PEOPLE.forEach((q, i) => {
            if (!q.par) g[i] = {abo: from(ABO), rh: from(RH)};
            else { const [a, b] = q.par.map(k => g[k]); g[i] = {abo: sorted(from(a.abo), from(b.abo), "ABO"), rh: sorted(from(a.rh), from(b.rh), "Dd")}; }
        });
        const kinds = new Set(g.map(q => aboType(q.abo)));
        // maraqlı ailə: gizli O və gizli d alleli uşaqda üzə çıxır
        const shows = (key, bad) => PEOPLE.some((q, i) => q.par && g[i][key] === bad && q.par.every(k => g[k][key] !== bad));
        if (kinds.size === 4 && shows("abo", "OO") && shows("rh", "dd")) return g;
    }
    return null;
}
/** Tələbənin yazdığı genotiplərin yoxlanması: hər nəfər üçün "" (boş), "type" (qrupla uyğun deyil), "parents" (valideynlərdən keçə bilməz), "ok". */
export function checkBlood(truth, guess) {
    return PEOPLE.map((q, i) => {
        const g = guess[i], t = truth[i];
        if (g.abo && aboType(g.abo) !== aboType(t.abo) || g.rh && rhType(g.rh) !== rhType(t.rh)) return "type";
        if (!g.abo || !g.rh) return "";
        if (q.par) {
            const [a, b] = q.par.map(k => guess[k]);
            if (a.abo && b.abo && !canInherit(g.abo, a.abo, b.abo, "ABO")) return "parents";
            if (a.rh && b.rh && !canInherit(g.rh, a.rh, b.rh, "Dd")) return "parents";
        }
        return "ok";
    });
}
/** Anası dəqiq daşıyıcı olan qadın: ilkin ehtimal 1/2; hər sağlam oğul şansı daşıyıcıda 1/2, daşıyıcı olmayanda 1. */
export function carrier(sons) {
    const yes = 0.5 * 0.5 ** sons, no = 0.5, post = yes / (yes + no);
    return {yes, no, post, son: post / 2};
}

// ── 3. Populyasiya ────────────────────────────────────────────────────
export const ISLANDS = 12;
/** Seçmədən sonrakı tezlik: resessiv homoziqotun (aa) uyğunluğu 1 − s; p — A allelinin tezliyi. */
export function select(p, s) { const q = 1 - p, w = 1 - s * q * q; return w > 0 ? p / w : p; }
export function binomial(n, p, rand) {
    if (p <= 0) return 0; if (p >= 1) return n;
    let k = 0; for (let i = 0; i < n; i++) if (rand() < p) k++;
    return k;
}
/** Bir nəsil: seçmə → köç → 2N alleldən ibarət təsadüfi seçmə (Rayt–Fişer). */
export function generation(list, {N, s = 0, m = 0}, rand) {
    const after = list.map(p => select(p, s)), mean = after.reduce((a, b) => a + b, 0) / after.length;
    return after.map(p => binomial(2 * N, (1 - m) * p + m * mean, rand) / (2 * N));
}
export const hetero = list => list.reduce((a, p) => a + 2 * p * (1 - p), 0) / list.length;
export const heteroTheory = (p0, N, t) => 2 * p0 * (1 - p0) * (1 - 1 / (2 * N)) ** t;
export const fates = list => ({lost: list.filter(p => p === 0).length, fixed: list.filter(p => p === 1).length});
/** Jurnaldakı işlərdən nəticə: eyni p₀, hərəsi ≥ 50 nəsil — kiçik neytral, böyük neytral, böyük + seçmə. */
export function fateDone(runs) {
    return runs.some(a => {
        const g = runs.filter(r => Math.abs(r.p0 - a.p0) < 1e-9 && r.t >= 50 && r.m === 0);
        return g.some(r => r.N <= 20 && r.s === 0) && g.some(r => r.N >= 300 && r.s === 0) && g.some(r => r.N >= 300 && r.s >= 0.2);
    });
}
