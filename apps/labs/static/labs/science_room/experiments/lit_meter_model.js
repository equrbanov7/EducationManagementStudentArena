// «Heca vəzni» modeli (saf JS): Azərbaycan sözlərini hecalara bölmək, misranın heca sayı, bölgü (fasilə yerləri),
// qafiyə sxemi və tapşırıqların yoxlanması. Nümunə misralar bu laboratoriya üçün yazılıb — heç bir şairdən sitat deyil.

export const VOWELS = "aəeıioöuü";
export const MAX_LINE = 90, MAX_CUTS = 2, MARKS = ["a", "b", "c", "d"];
export const lower = s => String(s).replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase().replace(/i\u0307/g, "i");
const WORD = /[A-Za-zÇçƏəĞğIıİiÖöŞşÜüÂâÎîÛû]+/g;
const isVowel = c => (VOWELS + "âîû").includes(lower(c));

/**
 * Sözü hecalara bölür. Qayda: hər hecada bir sait; iki sait arasında bir samit varsa, o, sonrakı hecaya keçir (ki-tab);
 * iki və daha çox samit varsa, yalnız sonuncusu keçir (dəf-tər, dörd-lük); yanaşı saitlər ayrılır (sa-at).
 */
export function syllabifyWord(word) {
    const cs = Array.from(String(word)), v = [];
    cs.forEach((c, i) => { if (isVowel(c)) v.push(i); });
    if (!v.length) return [];
    const out = []; let from = 0;
    for (let k = 0; k < v.length - 1; k++) {
        const between = v[k + 1] - v[k] - 1, cut = between <= 1 ? v[k] + 1 : v[k + 1] - 1;
        out.push(cs.slice(from, cut).join("")); from = cut;
    }
    out.push(cs.slice(from).join(""));
    return out;
}

/** Misranın təhlili: sözlər, hecalar, heca sayı və söz sərhədləri (neçənci hecadan sonra söz bitir). */
export function analyse(line) {
    const words = [], sylls = [], bounds = [];
    for (const m of String(line ?? "").normalize("NFC").slice(0, MAX_LINE).matchAll(WORD)) {
        const s = syllabifyWord(m[0]);
        if (!s.length) continue;                      // saitsiz parça (məsələn, ixtisar) heca yaratmır
        s.forEach((t, j) => sylls.push({t, word: words.length, last: j === s.length - 1}));
        words.push({t: m[0], n: s.length});
        bounds.push(sylls.length);
    }
    bounds.pop();
    return {words, sylls, n: sylls.length, bounds};
}
export const count = line => analyse(line).n;

/** Fasilə yerlərini təmizləyir: 1…n−1 aralığında, artan, təkrarsız, ən çox MAX_CUTS. */
export function cleanCuts(cuts, n) {
    const ok = (Array.isArray(cuts) ? cuts : []).map(Number).filter(k => Number.isInteger(k) && k >= 1 && k < n);
    return [...new Set(ok)].sort((a, b) => a - b).slice(0, MAX_CUTS);
}
/** Bölgü: fasilələr arasındakı heca sayları, məsələn 11 heca və [4, 8] → [4, 4, 3]. */
export function sizes(n, cuts) { const c = [0, ...cuts, n]; return c.slice(1).map((v, i) => v - c[i]); }
export const label = parts => parts.join("+");
export const cutsOf = parts => parts.slice(0, -1).reduce((a, v) => [...a, (a[a.length - 1] || 0) + v], []);
/** Fasilə sözün ortasına düşmür. */
export const onBounds = (a, cuts) => cuts.every(k => a.bounds.includes(k));

/** Qafiyə işarələri (0…3, −1 = boş) → sxem: ilk görünən rəng «a», sonrakı «b»… Boş misra varsa — null. */
export function scheme(marks) {
    if (!Array.isArray(marks) || !marks.length || marks.some(m => !(m >= 0))) return null;
    const seen = []; return marks.map(m => { if (!seen.includes(m)) seen.push(m); return MARKS[seen.indexOf(m)]; }).join("");
}
/** Misranın son sözü (kiçik hərflə) və iki sözün ortaq sonluğunun uzunluğu. */
export const lastWord = line => { const w = analyse(line).words; return w.length ? lower(w[w.length - 1].t) : ""; };
export function tail(a, b) { let k = 0; while (k < a.length && k < b.length && a[a.length - 1 - k] === b[b.length - 1 - k]) k++; return k; }

// ── nümunə bəndlər (tədris üçün yazılıb) ──────────────────────────────
export const STANZAS = [
    {id: "bayati", name: "Bayatı", kind: "7 hecalı, dörd misra", meter: 7, parts: [4, 3], scheme: "aaba", lines: [
        "Səhər günəş oyanar,", "Dağlar nura boyanar.", "Zəhmət çəkən insanın", "Ocağı da gur yanar."]},
    {id: "gerayli", name: "Gəraylı", kind: "8 hecalı", meter: 8, parts: [4, 4], scheme: "abab", lines: [
        "Bahar gəldi, güldü çöllər,", "Dağdan sellər coşub axdı.", "Açdı min rəng, min cür güllər,", "Günəş göydən bizə baxdı."]},
    {id: "qosma1", name: "Qoşma I", kind: "11 hecalı", meter: 11, parts: [6, 5], scheme: "abab", lines: [
        "Yenə gəldi yurda ilin baharı,", "Çəmənlərdə açdı qızıl lalələr.", "Əridi dağların ağappaq qarı,", "Yamacdan töküldü gur şəlalələr."]},
    {id: "qosma2", name: "Qoşma II", kind: "11 hecalı", meter: 11, parts: [4, 4, 3], scheme: "abab", lines: [
        "Ana yurdum, sənsən mənim dayağım,", "Hər daşında min bir nağıl yaşayır.", "Sənsən mənim sönməz odum, ocağım,", "Səhər mehi saçlarımı oxşayır."]},
    {id: "pozulmus", name: "Pozulmuş bənd", kind: "bir misranın ölçüsü qəsdən pozulub", meter: 7, parts: [4, 3], scheme: "aaba", broken: 2, lines: [
        "Kitabım var, dəftərim,", "Elm yolunda səfərim.", "Oxuyan heç vaxt yorulmaz,", "Bilikdir öz hünərim."]},
];
export const stanza = id => STANZAS.find(s => s.id === id) || null;
/** Ən çox işlənən bölgülər. */
export const STANDARD = {7: [[4, 3], [3, 4]], 8: [[4, 4], [5, 3]], 11: [[6, 5], [4, 4, 3]]};
export const METER_NAMES = {7: "7 hecalı (bayatı ölçüsü)", 8: "8 hecalı (gəraylı ölçüsü)", 11: "11 hecalı (qoşma ölçüsü)"};

/** Bəndin iş vəziyyəti: hansı misralar hecalanıb, fasilələr, qafiyə rəngləri. */
export function blank(lines = 4) { return {open: Array(lines).fill(false), cuts: Array.from({length: lines}, () => []), marks: Array(lines).fill(-1)}; }
export function clean(saved, lines) {
    const d = blank(lines.length); if (!saved || typeof saved !== "object") return d;
    lines.forEach((line, i) => {
        d.open[i] = Array.isArray(saved.open) && saved.open[i] === true;
        d.cuts[i] = d.open[i] ? cleanCuts(saved.cuts?.[i], count(line)) : [];
        const m = Number(saved.marks?.[i]); d.marks[i] = Number.isInteger(m) && m >= 0 && m < MARKS.length ? m : -1;
    });
    return d;
}
/** Bütün misralar hecalanıb və hamısında fasilələr eynidir (söz sərhədində) → bölgü, əks halda null. */
export function uniform(st, d) {
    if (!d.open.every(Boolean)) return null;
    const key = d.cuts[0].join(","); if (!key) return null;
    for (let i = 0; i < st.lines.length; i++) { const a = analyse(st.lines[i]); if (d.cuts[i].join(",") !== key || !onBounds(a, d.cuts[i])) return null; }
    return sizes(count(st.lines[0]), d.cuts[0]);
}
export const bolguRight = (st, d) => { const u = uniform(st, d); return !!u && label(u) === label(st.parts); };
export const schemeRight = (st, d) => scheme(d.marks) === st.scheme;
/** Pozulmuş misra: heca sayı bənddəki çoxluqdan fərqlənən misra. */
export function oddLine(lines) {
    const n = lines.map(count), freq = new Map(); n.forEach(v => freq.set(v, (freq.get(v) || 0) + 1));
    const odd = n.findIndex(v => freq.get(v) === 1 && freq.size === 2); return odd;
}
/** Öz misra: 7, 8 və ya 11 heca, ən azı iki söz, fasilələr söz sərhədində və bölgü adət olunmuşlardan biridir. */
export function ownCheck(line, cuts) {
    const a = analyse(line);
    if (a.words.length < 2) return {ok: false, why: "short"};
    if (!STANDARD[a.n]) return {ok: false, why: "meter", n: a.n};
    const c = cleanCuts(cuts, a.n); if (!c.length) return {ok: false, why: "nocut", n: a.n};
    if (!onBounds(a, c)) return {ok: false, why: "inside", n: a.n};
    const parts = sizes(a.n, c); if (!STANDARD[a.n].some(p => label(p) === label(parts))) return {ok: false, why: "parts", n: a.n, parts};
    return {ok: true, n: a.n, parts};
}
/** Ritm: hər hecaya bir vuruş, fasilədən sonra qısa dayanma. [{k, at}] — saniyə ilə. */
export function beats(n, cuts, step = 0.3, pause = 0.26) {
    const out = []; let t = 0; for (let k = 0; k < n; k++) { if (cuts.includes(k)) t += pause; out.push({k, at: t}); t += step; } return out;
}
