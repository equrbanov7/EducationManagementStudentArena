// «Sillogizm və Venn dairələri» — təmiz məntiq (DOM yoxdur). Üç termin: S (kiçik), M (orta), P (böyük).
// Venn diaqramının 7 sahəsi bit maskası ilə nömrələnir (S = 1, M = 2, P = 4; məsələn 3 = S və M, P yox).
// Keçərlilik CƏDVƏLDƏN OXUNMUR: sahələrin boş / dolu olduğu bütün 128 «dünya» yoxlanılır (Bul şərhi: boş çoxluq mümkündür).
export const S = 1, M = 2, P = 4;
export const REGIONS = [1, 2, 3, 4, 5, 6, 7];
export const TYPES = ["A", "E", "I", "O"];
const BIT = {S, M, P};
/** Fiqur: [böyük müqəddimənin (subyekt, predikat)], [kiçik müqəddimənin (subyekt, predikat)]. */
export const FIGURES = {1: [["M", "P"], ["S", "M"]], 2: [["P", "M"], ["S", "M"]], 3: [["M", "P"], ["M", "S"]], 4: [["P", "M"], ["M", "S"]]};
export const universal = t => t === "A" || t === "E";
export const negative = t => t === "E" || t === "O";
const okType = t => (TYPES.includes(t) ? t : "A");

export function form(fig, major, minor, concl) {
    const f = FIGURES[fig] ? Number(fig) : 1, [a, b] = FIGURES[f];
    major = okType(major); minor = okType(minor); concl = okType(concl);
    return {fig: f, major: {type: major, s: a[0], p: a[1]}, minor: {type: minor, s: b[0], p: b[1]}, concl: {type: concl, s: "S", p: "P"}, name: `${major}${minor}${concl}-${f}`};
}
/** Hökmün danışdığı sahələr: A və O — «subyektdə olub predikatda olmayan», E və I — «hər ikisində olan». */
export function cells(prop) {
    const s = BIT[prop.s], p = BIT[prop.p], inside = prop.type === "E" || prop.type === "I";
    return REGIONS.filter(r => (r & s) && (inside ? (r & p) : !(r & p)));
}
/** world: bit r = 1 → r sahəsində ən azı bir əşya var. */
export function holds(prop, world) {
    const any = cells(prop).some(r => (world >> r) & 1);
    return universal(prop.type) ? !any : any;
}
const termFilled = (world, bit) => REGIONS.some(r => (r & bit) && ((world >> r) & 1));
/** Sillogizm keçərlidir ⇔ müqəddimələrin doğru olduğu HƏR dünyada nəticə də doğrudur. */
export function valid(f, {existential = false} = {}) {
    for (let w = 0; w < 256; w += 2) {
        if (existential && !(termFilled(w, S) && termFilled(w, M) && termFilled(w, P))) continue;
        if (holds(f.major, w) && holds(f.minor, w) && !holds(f.concl, w)) return false;
    }
    return true;
}
export function allForms() {
    const out = [];
    for (const fig of [1, 2, 3, 4]) for (const a of TYPES) for (const b of TYPES) for (const c of TYPES) out.push(form(fig, a, b, c));
    return out;
}
export const validForms = opts => allForms().filter(f => valid(f, opts));
export const VALID_TOTAL = validForms().length;

// ── klassik qaydalar (bölünmə) ───────────────────────────────────────────
/** Termin hökmdə «bölünüb» (bütöv götürülüb): ümumi hökmün subyekti, inkar hökmün predikatı. */
export const distributed = (prop, term) => (prop.s === term && universal(prop.type)) || (prop.p === term && negative(prop.type));
export function faults(f) {
    const out = [], {major, minor, concl} = f;
    if (!distributed(major, "M") && !distributed(minor, "M")) out.push("middle");
    if (distributed(concl, "P") && !distributed(major, "P")) out.push("major");
    if (distributed(concl, "S") && !distributed(minor, "S")) out.push("minor");
    if (negative(major.type) && negative(minor.type)) out.push("negatives");
    else if ((negative(major.type) || negative(minor.type)) !== negative(concl.type)) out.push("link");
    if (universal(major.type) && universal(minor.type) && !universal(concl.type)) out.push("existential");
    return out;
}
export const FAULT_TEXT = {
    middle: "Bölünməmiş orta termin: M heç bir müqəddimədə bütöv götürülməyib, ona görə S ilə P-ni bağlaya bilmir.",
    major: "Böyük terminin qanunsuz genişlənməsi: P nəticədə bütöv götürülür, müqəddimədə isə yox.",
    minor: "Kiçik terminin qanunsuz genişlənməsi: S nəticədə bütöv götürülür, müqəddimədə isə yox.",
    negatives: "İki inkar müqəddimədən nəticə çıxmır.",
    link: "İnkar müqəddimə inkar nəticə tələb edir, təsdiq müqəddimələrdən isə inkar nəticə çıxmır.",
    existential: "Ekzistensial səhv: iki ümumi müqəddimə heç nəyin mövcudluğunu demir, «bəzi» nəticəsi üçün isə x lazımdır.",
};
export const FAULT_SHORT = {middle: "bölünməmiş orta termin", major: "böyük terminin genişlənməsi", minor: "kiçik terminin genişlənməsi", negatives: "iki inkar müqəddimə", link: "inkar uyğunsuzluğu", existential: "ekzistensial səhv"};

// ── diaqram: {shade: [sahələr], xs: [[sahə] və ya [sahə, sahə]]} ─────────
const bits = n => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1);
export const adjacent = (a, b) => REGIONS.includes(a) && REGIONS.includes(b) && bits(a ^ b) === 1;
export function clean(d) {
    const shade = [...new Set((Array.isArray(d?.shade) ? d.shade : []).filter(r => REGIONS.includes(r)))].sort((a, b) => a - b), seen = new Set(), xs = [];
    for (const g of Array.isArray(d?.xs) ? d.xs : []) {
        if (!Array.isArray(g)) continue;
        const u = [...new Set(g.filter(r => REGIONS.includes(r)))].sort((a, b) => a - b);
        if (!u.length || u.length > 2 || (u.length === 2 && !adjacent(u[0], u[1])) || seen.has(u.join())) continue;
        seen.add(u.join()); xs.push(u);
    }
    xs.sort((a, b) => a.join().localeCompare(b.join()));
    return {shade, xs: xs.slice(0, 6)};
}
/** Müqəddimələrin düzgün diaqramı: ümumi hökmlər ştrixləyir, «bəzi» hökmü x-i açıq qalan sahəyə (ikisi açıqdırsa, xəttə) qoyur. */
export function canonical(f) {
    const shade = new Set(), xs = [];
    for (const p of [f.major, f.minor]) if (universal(p.type)) cells(p).forEach(r => shade.add(r));
    for (const p of [f.major, f.minor]) if (!universal(p.type)) xs.push(cells(p).filter(r => !shade.has(r)));
    return clean({shade: [...shade], xs});
}
export const sameDiagram = (a, b) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));
/** Diaqramdan hökm oxunurmu: ştrixli sahələr boş, hər x qrupunda ən azı bir sahə dolu olan bütün dünyalarda doğrudursa. */
export function reads(d, prop) {
    const c = clean(d); let some = false;
    for (let w = 0; w < 256; w += 2) {
        if (c.shade.some(r => (w >> r) & 1) || !c.xs.every(g => g.some(r => (w >> r) & 1))) continue;
        some = true; if (!holds(prop, w)) return false;
    }
    return some;
}
/** Diaqram düzgün deyilsə, nəyin çatmadığını deyir: "shade-missing" | "shade-extra" | "x-missing" | "x-extra" | null. */
export function diagnose(d, f) {
    const a = clean(d), b = canonical(f), keys = c => c.xs.map(g => g.join());
    if (b.shade.some(r => !a.shade.includes(r))) return "shade-missing";
    if (a.shade.some(r => !b.shade.includes(r))) return "shade-extra";
    if (keys(b).some(k => !keys(a).includes(k))) return "x-missing";
    if (keys(a).some(k => !keys(b).includes(k))) return "x-extra";
    return null;
}
export const DIAG_TEXT = {
    "shade-missing": "Ştrixlənməli sahə qalıb: «Bütün …» və «Heç bir …» müqəddimələri boş olan sahələri ştrixləyir.",
    "shade-extra": "Artıq sahə ştrixlənib: müqəddimələr həmin sahənin boş olduğunu demir.",
    "x-missing": "«Bəzi …» müqəddiməsinin x işarəsi yerində deyil. Əvvəl ştrixləyin; açıq qalan sahə birdirsə, x ora, ikidirsə, aralarındakı xəttə qoyulur.",
    "x-extra": "Artıq x işarəsi var: müqəddimələr orada əşya olduğunu demir.",
};
export function toggleShade(d, r) { const c = clean(d); return clean({shade: c.shade.includes(r) ? c.shade.filter(v => v !== r) : [...c.shade, r], xs: c.xs}); }
/** x-i bir sahəyə, yaxud (r2 qonşu sahədirsə) iki sahənin arasındakı xəttə qoyur; ikinci toxunuş silir. */
export function toggleX(d, r, r2 = r) {
    const c = clean(d), g = (r2 !== r && adjacent(r, r2) ? [r, r2] : [r]).sort((a, b) => a - b), k = g.join();
    if (!REGIONS.includes(r)) return c;
    return clean({shade: c.shade, xs: c.xs.some(v => v.join() === k) ? c.xs.filter(v => v.join() !== k) : [...c.xs, g]});
}
export function erase(d, r) { const c = clean(d); return {shade: c.shade.filter(v => v !== r), xs: c.xs.filter(g => !g.includes(r))}; }

// ── mətn ─────────────────────────────────────────────────────────────────
export function sentence(prop) {
    const {s, p} = prop;
    return prop.type === "A" ? `Bütün ${s}-lər ${p}-dir` : prop.type === "E" ? `Heç bir ${s} ${p} deyil` : prop.type === "I" ? `Bəzi ${s}-lər ${p}-dir` : `Bəzi ${s}-lər ${p} deyil`;
}
export const TYPE_NAME = {A: "A: bütün", E: "E: heç bir", I: "I: bəzi", O: "O: bəzi … deyil"};

// ── tapşırıqlar: düzgün diaqramla yoxlanmış forma hansıları bağlayır ─────
/** checked: {"AAA-1": 1, …} — indiyədək düzgün diaqramla yoxlanmış formalar (cari forma daxil). */
export function earned(f, checked) {
    const out = [], ok = valid(f), fl = faults(f), names = Object.keys(checked || {}), good = new Set(validForms().map(v => v.name));
    if (f.name === "AAA-1") out.push("barbara");
    if (ok && (!universal(f.major.type) || !universal(f.minor.type))) out.push("particular");
    if (canonical(f).xs.some(g => g.length === 2)) out.push("bar-x");
    if (!ok && fl.includes("middle")) out.push("undistributed");
    if (!ok && fl.length === 1 && fl[0] === "existential") out.push("existential");
    if (names.filter(n => good.has(n)).length >= 8) out.push("eight-valid");
    return out;
}
export function parseName(name) {
    const m = /^([AEIO])([AEIO])([AEIO])-([1-4])$/.exec(String(name));
    return m ? form(Number(m[4]), m[1], m[2], m[3]) : null;
}
