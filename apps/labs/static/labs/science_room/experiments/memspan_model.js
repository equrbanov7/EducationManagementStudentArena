// «Yaddaş laboratoriyası» modeli (saf JS): söz siyahıları, dözümlü müqayisə, rəqəm diapazonu, Sternberq axtarışı, unutma əyrisi.

export const LIST = 15, WORD_MS = 1000, DISTRACT_MS = 15000;
export const WORDS = ("alma armud balıq bulud çadır çanta çörək dağ dəftər dəmir dəniz divar dovşan düymə fənər gəmi güzgü günəş xalça heykəl ildırım kağız " +
    "kərpic körpü külək qala qartal çəkic qayıq qələm qəzet limon lampa maşın mehtər meşə musiqi nağara nərdivan ördək palıd pəncərə pişik saat sabun samovar sandıq " +
    "sərçə stəkan süpürgə şamdan şəkər tarla tısbağa top torpaq turac üzük ulduz uşaq vağzal velosiped vərəq yelkən yorğan yumurta zəng zanbaq zürafə bıçaq").split(" ");

export function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const shuffle = (list, rng) => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
/** Yeni siyahı; avoid — əvvəlki siyahıların sözləri (qarışmasın). */
export function makeList(seed, avoid = []) {
    const free = WORDS.filter(w => !avoid.includes(w)); return shuffle((free.length >= LIST ? free : WORDS).slice(), seeded(seed)).slice(0, LIST);
}

// ── yazılan sözün müqayisəsi ───────────────────────────────────────────
const PLAIN = {ə: "e", ı: "i", ö: "o", ü: "u", ğ: "g", ş: "s", ç: "c", w: "v"};
/** İ/I hərflərini Azərbaycan qaydası ilə kiçildir və hərf işarələrini sadələşdirir: «QƏLƏM», «qelem» → «qelem». */
export const plain = s => String(s).replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase().normalize("NFC").replace(/[əıöüğşçw]/g, c => PLAIN[c]).replace(/[^a-z0-9]/g, "");
export function distance(a, b) {
    let prev = Array.from({length: b.length + 1}, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { const row = [i]; for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = row; }
    return prev[b.length];
}
/** Yazılan sözün siyahıdakı yeri (−1 — yoxdur). Beş hərfdən uzun sözdə bir hərf səhvi bağışlanır. */
export function matchWord(typed, list) {
    const t = plain(typed); if (t.length < 2) return -1;
    const keys = list.map(plain), exact = keys.indexOf(t); if (exact >= 0) return exact;
    return t.length < 5 ? -1 : keys.findIndex(k => k.length >= 5 && distance(t, k) === 1);
}
export const splitWords = s => String(s).split(/[\s,;.]+/).filter(Boolean).slice(0, 40);

/** hits: siyahı üzrə [0/1 × 15]. Mövqe üzrə orta xatırlama. */
export const curve = lists => Array.from({length: LIST}, (_, k) => (lists.length ? lists.reduce((s, h) => s + h[k], 0) / lists.length : 0));
export const thirds = c => [0, 5, 10].map(a => c.slice(a, a + 5).reduce((s, v) => s + v, 0) / 5);
export const cleanLists = raw => (Array.isArray(raw) ? raw.filter(h => Array.isArray(h) && h.length === LIST && h.every(v => v === 0 || v === 1)).slice(-20) : []);
/** Yayındırma tapşırığı: 3-3 geri sayma, üç cavab variantı. */
export function countdown(seed) {
    const rng = seeded(seed); let n = 80 + Math.floor(rng() * 19);
    return Array.from({length: 40}, () => { const right = n - 3, opts = shuffle([right, right - 1 - Math.floor(rng() * 2), right + 1 + Math.floor(rng() * 1.999)], rng), q = {from: n, right, opts}; n = right > 12 ? right : 97; return q; });
}

// ── rəqəm diapazonu ────────────────────────────────────────────────────
export function digits(len, seed) { const rng = seeded(seed), out = []; while (out.length < len) { const d = 1 + Math.floor(rng() * 9); if (d !== out[out.length - 1] && d !== out[out.length - 2]) out.push(d); } return out; }
export const digitsRight = (seq, typed, backward) => (backward ? seq.slice().reverse() : seq).join("") === String(typed).replace(/\D/g, "");
/** Pilləli ölçmə: hər uzunluqda iki cəhd, biri düzgündürsə uzunluq artır, ikisi də səhvdirsə dayanır. */
export const spanStart = () => ({len: 3, miss: 0, best: 0, over: false});
export function spanStep(s, ok) {
    if (ok) return {len: Math.min(12, s.len + 1), miss: 0, best: s.len, over: s.len >= 12};
    return s.miss ? {...s, miss: 2, over: true} : {...s, miss: 1};
}

// ── Sternberq ──────────────────────────────────────────────────────────
export const SIZES = [2, 4, 6], PER = 8;
export function sternberg(seed) {
    const rng = seeded(seed), out = [];
    for (const n of SIZES) for (let k = 0; k < PER; k++) { const all = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng), set = all.slice(0, n), yes = k % 2 === 0; out.push({n, set, yes, probe: yes ? set[Math.floor(rng() * n)] : all[n]}); }
    return shuffle(out, rng);
}
/** trials: [n, RT, düzgün]. Meyl ən kiçik kvadratlarla; 2, 4, 6 üçün (RT₆ − RT₂)/4-ə bərabərdir. */
export function searchFit(trials) {
    const means = SIZES.map(n => { const v = trials.filter(t => t[0] === n && t[2] && t[1] >= 150 && t[1] <= 4000).map(t => t[1]); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null; });
    if (means.some(m => m == null)) return null;
    const slope = (means[2] - means[0]) / 4; return {means, slope, base: (means[0] + means[1] + means[2]) / 3 - 4 * slope};
}

// ── unutma əyrisi ──────────────────────────────────────────────────────
// R = e^(−t/S); təkrar R-i 1-ə qaytarır və möhkəmliyi artırır: S → S·(1 + G·(1 − R)). Bir az unudandan sonra edilən
// təkrar daha çox kömək edir (aralıqlı təkrar effekti), amma tamam unudulan material (R < 0,2) təzədən öyrənilir.
export const GAIN = 3, LOST = 0.2, EXAM = 40, LAST = 20, S0 = 2;
export function reviewed(days, s0 = S0) {
    let s = s0, last = 0; const steps = [{day: 0, s}];
    for (const d of days.slice().sort((a, b) => a - b)) { const r = Math.exp(-(d - last) / s); s = r < LOST ? s0 : s * (1 + GAIN * (1 - r)); last = d; steps.push({day: d, s, r}); }
    return steps;
}
export function retention(t, days, s0 = S0) { const st = reviewed(days.filter(d => d <= t), s0).at(-1); return Math.exp(-(t - st.day) / st.s); }
export const halfLife = s0 => s0 * Math.LN2;
export function bestPlan(s0 = S0, step = 0.5) {
    let best = {r: 0}; for (let a = step; a <= LAST; a += step) for (let b = a; b <= LAST; b += step) for (let c = b; c <= LAST; c += step) { const r = retention(EXAM, [a, b, c], s0); if (r > best.r) best = {r, days: [a, b, c]}; }
    return best;
}
