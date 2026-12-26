// «Zaman xətti»nin məlumat hissəsi (DOM-suz): il mətnini rəqəmə çevirir, əsərləri əsr və aidiyyət üzrə bölür.

const ROMAN = {I: 1, V: 5, X: 10, L: 50, C: 100}, ORDINAL = "(?:-(?:ci|cı|cu|cü))?", NUMERAL = "(?:[IVXLC]+|\\d{1,2})";
const BEFORE = "(?:e\\.\\s?ə\\.?|m\\.\\s?ö\\.?|eramızdan əvvəl|miladdan əvvəl)";
const ERA = new RegExp(BEFORE, "iu"), ERA_AFTER = new RegExp(`^\\s*\\(?${BEFORE}`, "iu");
const CENTURY = new RegExp(`(?<![\\p{L}\\d])(${NUMERAL})${ORDINAL}(?:\\s*[–-]\\s*${NUMERAL}${ORDINAL})?\\s*(əsr|minillik|minilliy)\\p{L}*`, "u");
const YEAR = /(?<![\p{L}\d.,])(\d{1,4})(?![\d.,]*\d)((?:-(?:ci|cı|cu|cü))?\s+illər\p{L}*)?/gu;
const MONTHS = "yanvar|fevral|mart|aprel|may|iyun|iyul|avqust|sentyabr|oktyabr|noyabr|dekabr";
/** Dövrün hansı hissəsi: mətnin davamına görə 0…1. Göstərilməyibsə, null. */
function partOf(rest) {
    const word = rest.trim().toLocaleLowerCase("az");
    if (/^(əvvəl|başlanğıc)/.test(word)) return 0.1;
    if (/^(birinci|ilk|i) yarı/.test(word)) return 0.25;
    if (/^orta/.test(word)) return 0.5;
    if (/^(ikinci|son|ii|ıı) yarı/.test(word)) return 0.75;
    if (/^(son|axır)/.test(word)) return 0.9;
    return null;
}
const numeral = s => (/^\d+$/.test(s) ? Number(s) : [...s].reduce((sum, c, i) => sum + (ROMAN[c] < (ROMAN[s[i + 1]] || 0) ? -ROMAN[c] : ROMAN[c]), 0));

/**
 * İl mətni → il (eramızdan əvvəl mənfi) və ya null. Aralıqda başlanğıc götürülür: «1520–1530» → 1520.
 * Yalnız əsr yazılıbsa, əsrin ortası (və ya «əvvəli», «sonu»): «XIX əsr» → 1850, «e.ə. II əsr» → -150.
 * Tarix tapılmırsa («Antik dövr»), null qaytarır: uydurma il yoxdur.
 */
export function yearOf(value) {
    const text = String(value ?? "").replace(/[—−]/g, "–").replace(/hicri\p{L}*\s*\d+(\s*[–/-]\s*\d+)?/giu, " ")
        .replace(/(\d[\d.,]*\s*[–-]\s*)?\d[\d.,]*\s+((min|milyon|milyard)\s+il\p{L}*|il\s+(əvvəl|qabaq))/giu, " ")   // «567–550 milyon il əvvəl» təqvim ili deyil
        .replace(/(?<!\d)\d{1,2}\.\d{1,2}\.(\d{4})(?!\d)/g, "$1").replace(new RegExp(`(?<!\\d)\\d{1,2}\\s+(?=${MONTHS})`, "giu"), "");
    const before = (at, end) => ERA.test(text.slice(0, at)) || ERA_AFTER.test(text.slice(end));
    const century = CENTURY.exec(text);
    let year = null;
    for (const m of text.matchAll(YEAR)) {
        const bc = before(m.index, m.index + m[0].length), n = Number(m[1]);
        if (n > 0 && (bc || (n <= 2100 && m[1].length > 2))) { year = {at: m.index, n, bc, decade: m[2], rest: text.slice(m.index + m[0].length)}; break; }
    }
    if (century && (!year || century.index <= year.at)) {
        const end = century.index + century[0].length, span = century[2] === "əsr" ? 100 : 1000, n = numeral(century[1]), share = (partOf(text.slice(end)) ?? 0.5) * span;
        if (n > 0) return before(century.index, end) ? -n * span + share : (n - 1) * span + share;
    }
    if (!year) return null;
    const shift = year.decade ? Math.round((partOf(year.rest) ?? 0) * 10) : 0;
    return year.bc ? -year.n + shift : year.n + shift;
}
/** Əsrin nömrəsi: 1850 → 19, -150 → -2. */
export const centuryOf = year => (year < 0 ? -Math.ceil(-year / 100) : Math.ceil(year / 100));
export function roman(n) {
    let left = n, out = "";
    for (const [v, s] of [[100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]) while (left >= v) { out += s; left -= v; }
    return out;
}
export const centuryName = c => `${c < 0 ? "e.ə. " : ""}${roman(Math.abs(c))} əsr`;

// ── aidiyyət: təxmin yoxdur, hər əsər siyahı ilə bölünür ──────────────────────
export const REGIONS = {az: "Azərbaycan", world: "Dünya", other: "Aidiyyəti göstərilməyib"};
/** Bütövlükdə bir sıraya aid olan zallar. */
const HALLS = {history: "az", it: "world", ai: "world"};
/** Qarışıq zallar: Azərbaycan və dünya əsərlərinin açarları ayrıca yazılır. */
const WORKS = {
    sculpture: {
        az: ["nizami", "ram", "azad", "natavan", "fuzuli", "horse", "uzeyir", "nesimi", "settar", "idols", "cavid", "qorqud"],
        world: ["sphinx", "nefertiti", "discobolus", "terracotta", "nike", "milo", "laocoon", "aurelius", "wolf", "moai", "kamakura", "stgeorge", "pieta", "david", "daphne", "horseman", "statue", "thinker"],
    },
    painting: {
        az: ["gayumars", "momine", "qacqin", "sada", "fathali", "maral", "camp", "heyat", "koskosa", "tonqal", "majnun"],
        world: ["venus", "supper", "monalisa", "adam", "athens", "hunters", "nightwatch", "meninas", "pearl", "wanderer", "liberty", "wave", "ninth", "volga", "impression", "jatte", "sunflowers", "starry", "scream", "lilies", "kiss"],
    },
};
/** "az", "world" və ya "other". Yeni zal `region: "az" | "world"` sahəsini əsərdə və ya zalda verir; heç biri yoxdursa, ayrıca sırada durur. */
export function regionOf(hall, work) {
    const lists = WORKS[hall.id] || {}, listed = Object.keys(lists).find(r => lists[r].includes(work.key));
    return [work.region, listed, hall.region, HALLS[hall.id]].find(r => r === "az" || r === "world") || "other";
}

/** Müqayisə və zaman xətti üçün açıq olan zallar: ciddi zal (şəhidlər və qəhrəmanlar) heç vaxt düşmür. */
export const openHalls = builtin => (builtin || []).filter(b => b?.hall && !b.hall.solemn && b.hall.id !== "heroes");

/** {items: ili bilinənlər (tarix sırası ilə), undated: ili rəqəmə çevrilməyənlər}. */
export function collect(builtin) {
    const items = [], undated = [];
    for (const {hall, works} of openHalls(builtin)) for (const work of works) {
        const year = yearOf(work.year), item = {hall, work, year, region: regionOf(hall, work)};
        if (year === null) undated.push(item); else items.push({...item, century: centuryOf(year)});
    }
    return {items: items.sort((a, b) => a.year - b.year), undated};
}
const index = c => (c < 0 ? c : c - 1);      // sıfırıncı əsr yoxdur
/** Əsrlər sırası: [{century, name, skipped: əvvəlkindən sonra boş qalan əsrlərin sayı, rows: {az, world, other}, total}]. */
export function byCentury(items) {
    const groups = [];
    for (const item of items) {
        let last = groups.at(-1);
        if (last?.century !== item.century) {
            last = {century: item.century, name: centuryName(item.century), skipped: last ? index(item.century) - index(last.century) - 1 : 0, rows: {az: [], world: [], other: []}, total: 0};
            groups.push(last);
        }
        last.rows[item.region].push(item); last.total += 1;
    }
    return groups;
}
