// «Korpus və Zipf qanunu» modeli (saf JS): Azərbaycan əlifbasına uyğun sözlərə bölmə, tezliklər, Zipf xətti, lüğət zənginliyi,
// konkordans, təxmini kök qrupları, üslub göstəriciləri və sadələşdirilmiş Börrouz Deltası.

export const MAX_CHARS = 40000, SAVE_CHARS = 8000, WINDOW = 50;
export const ALPHABET = "abcçdeəfgğhxıijkqlmnoöprsştuüvyz";
export const lower = s => s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase().replace(/i\u0307/g, "i");
const WORD = /[a-zçəğıöşüâîû]+(?:['’\-][a-zçəğıöşüâîû]+)*/g;
/** Sözlər və mətndəki yerləri. Kiçiltmə uzunluğu dəyişmir (İ → i, I → ı bir simvoldur). */
export function tokenise(text) {
    const src = String(text).normalize("NFC").slice(0, MAX_CHARS), low = Array.from(src, c => { const l = lower(c); return l.length === c.length ? l : c; }).join(""), out = [];
    for (const m of low.matchAll(WORD)) out.push({w: m[0].replace(/’/g, "'"), a: m.index, b: m.index + m[0].length});
    return {src, tokens: out};
}
export function sentenceLengths(text) {
    return String(text).split(/[.!?…]+(?=[\s»"”)]|$)|\n{2,}/).map(s => tokenise(s).tokens.length).filter(n => n > 0);
}
export function frequencies(words) {
    const map = new Map(); for (const w of words) map.set(w, (map.get(w) || 0) + 1);
    return [...map].map(([w, n]) => ({w, n})).sort((a, b) => b.n - a.n || a.w.localeCompare(b.w, "az"));
}
/** f(r) = C / r^α. Loqarifmik oxlarda düz xətt, ən kiçik kvadratlar; yalnız ən azı iki dəfə işlənən sözlər. */
export function zipf(freq) {
    const use = freq.filter(f => f.n >= 2); if (use.length < 5) return null;
    const xs = use.map((_, i) => Math.log10(i + 1)), ys = use.map(f => Math.log10(f.n)), n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
    let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    if (!(syy > 0)) return null;
    const b = sxy / sxx; return {alpha: -b, c: 10 ** (my - b * mx), r2: sxy ** 2 / (sxx * syy), used: n};
}
/** Sürüşən pəncərədə TTR ortası: mətnin uzunluğundan az asılıdır. */
export function mattr(words, win = WINDOW) {
    if (!words.length) return 0; if (words.length <= win) return new Set(words).size / words.length;
    const m = new Map(); let types = 0, sum = 0, k = 0;
    for (let i = 0; i < words.length; i++) {
        const c = m.get(words[i]) || 0; if (!c) types++; m.set(words[i], c + 1);
        if (i >= win) { const o = words[i - win], q = m.get(o) - 1; if (!q) types--; m.set(o, q); }
        if (i >= win - 1) { sum += types / win; k++; }
    }
    return sum / k;
}
export function letters(words) { const c = Object.fromEntries([...ALPHABET].map(l => [l, 0])); let n = 0; for (const w of words) for (const l of w) if (l in c) { c[l]++; n++; } return [...ALPHABET].map(l => ({l, share: n ? c[l] / n : 0})); }

export const FUNCTION = ("və bu bir ki da də ilə üçün isə o mən biz onun onu ona mənə bizə amma lakin çünki ancaq hər heç nə kimi sonra daha çox ən həm yalnız bütün həmin elə belə görə ya " +
    "olur olan olar idi var dedi əsasında müddətində tərəfindən barədə digər").split(" ");
const FSET = new Set(FUNCTION);

export function analyse(text) {
    const {src, tokens} = tokenise(text), words = tokens.map(t => t.w), freq = frequencies(words), n = words.length, sl = sentenceLengths(src), hapax = freq.filter(f => f.n === 1).length;
    return {src, tokens, words, freq, n, types: freq.length, ttr: n ? freq.length / n : 0, mattr: mattr(words), hapax, hapaxShare: freq.length ? hapax / freq.length : 0,
        wordLen: n ? words.reduce((s, w) => s + w.replace(/['-]/g, "").length, 0) / n : 0, sentLen: sl.length ? n / sl.length : 0, sentences: sl.length,
        func: n ? words.filter(w => FSET.has(w)).length / n : 0, top10: n ? freq.slice(0, 10).reduce((s, f) => s + f.n, 0) / n : 0, zipf: zipf(freq)};
}
/** Konkordans: sözün hər işlənməsi sol və sağ kontekstlə. */
export function kwic(a, word, span = 34) {
    return a.tokens.filter(t => t.w === word).map(t => ({left: (t.a > span ? "…" : "") + a.src.slice(Math.max(0, t.a - span), t.a).replace(/\s+/g, " "), key: a.src.slice(t.a, t.b), right: a.src.slice(t.b, t.b + span).replace(/\s+/g, " ") + (t.b + span < a.src.length ? "…" : "")}));
}

// ── təxmini kök ────────────────────────────────────────────────────────
const SUFFIX = ("larından lərindən larının lərinin larında lərində larına lərinə larını lərini ların lərin ları ləri lardan lərdən larda lərdə lara lərə lar lər " +
    "sından sindən sında sində sının sinin sına sinə sını sini ından indən undan ündən ında ində unda ündə nın nin nun nün ının inin unun ünün ına inə una ünə ını ini unu ünü " +
    "dan dən da də ın in un ün ımız imiz umuz ümüz ım im um üm sı si su sü ı i u ü a ə ya yə").split(" ").sort((x, y) => y.length - x.length);
const VOWEL = /[aıoueəiöü]/;
/** Şəkilçini kəsir (ən çoxu iki dəfə), kök ən azı 3 hərf və saitli qalır. Lüğət yoxdur, ona görə səhvlər mümkündür. */
export function stem(word) {
    let w = word;
    for (let k = 0; k < 2; k++) { const s = SUFFIX.find(x => w.endsWith(x) && w.length - x.length >= 3 && VOWEL.test(w.slice(0, -x.length))); if (!s) break; w = w.slice(0, -s.length); }
    return w.replace(/ğ$/, "q").replace(/([aıoueəiöü])y$/, "$1k");
}
export function family(freq, word) { const s = stem(word); return FSET.has(word) ? freq.filter(f => f.w === word) : freq.filter(f => !FSET.has(f.w) && stem(f.w) === s); }

// ── üslub ──────────────────────────────────────────────────────────────
export const AXES = [
    {id: "wordLen", name: "söz uzunluğu", lo: 4, hi: 8, digits: 1}, {id: "sentLen", name: "cümlə uzunluğu", lo: 4, hi: 16, digits: 1}, {id: "mattr", name: "MATTR", lo: 0.6, hi: 0.95, digits: 2},
    {id: "hapaxShare", name: "bir dəfəlik sözlər", lo: 0.5, hi: 0.95, digits: 2}, {id: "func", name: "köməkçi sözlər", lo: 0, hi: 0.4, digits: 2}, {id: "top10", name: "ilk 10 sözün payı", lo: 0.05, hi: 0.35, digits: 2},
];
export const radar = a => AXES.map(x => Math.max(0, Math.min(1, (a[x.id] - x.lo) / (x.hi - x.lo))));
const share = words => { const n = words.length || 1, c = new Map(); for (const w of words) if (FSET.has(w)) c.set(w, (c.get(w) || 0) + 1); return FUNCTION.map(w => 100 * (c.get(w) || 0) / n); };
/** Etalon: hər əsas mətn üç hissəyə bölünür; hər köməkçi sözün orta tezliyi və hissələr üzrə yayılması. */
export function reference(analyses) {
    const chunks = analyses.flatMap(a => [0, 1, 2].map(k => share(a.words.slice(Math.floor(a.n * k / 3), Math.floor(a.n * (k + 1) / 3)))));
    const mean = FUNCTION.map((_, i) => chunks.reduce((s, c) => s + c[i], 0) / chunks.length), sd = FUNCTION.map((_, i) => Math.sqrt(chunks.reduce((s, c) => s + (c[i] - mean[i]) ** 2, 0) / (chunks.length - 1)));
    return {mean, sd, own: analyses.map(a => share(a.words))};
}
/** Delta = köməkçi sözlərin z-qiymətləri arasındakı orta mütləq fərq. Kiçik Delta — yaxın üslub. */
export function delta(words, ref) {
    const s = share(words), use = FUNCTION.map((_, i) => i).filter(i => ref.sd[i] > 1e-9);
    return ref.own.map(o => use.reduce((t, i) => t + Math.abs((s[i] - o[i]) / ref.sd[i]), 0) / use.length);
}
