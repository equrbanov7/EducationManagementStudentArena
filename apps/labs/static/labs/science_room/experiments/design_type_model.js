// Şrift emalatxanası — məntiq (DOM yoxdur): hərflərin optik arası, mətn blokunun yığımı və oxunaqlılıq göstəricisi,
// elan vərəqinin iyerarxiyası, Azərbaycan hərflərinin düzgün yığılması. Ölçülər em, pt və mm ilədir.
export const PT = 25.4 / 72;                       // 1 pt = 0,3528 mm
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ── 1. Hərfarası ─────────────────────────────────────────────────────────
export const WORDS = ["AVTO", "Toy", "Yəhər", "FAYTON"], EYE_WORD = 3;
export const ROWS = 48, BAND = 0.72;               // xətt başına sətirlər: baza xəttindən baş hərfin təpəsinə qədər (em)
export const KERN = {min: -0.4, max: 0.4, step: 0.005}, AVTO_GOAL = 92, EYE_GOAL = 80;
const SLOPE = 0.7;                                 // göz dar girintiyə tam girmir: kənar 1 em hündürlükdə 0,7 em-dən tez dəyişmir

/** Toxumlu təsadüfi ədəd (0…1). */
export function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
/** Yığım qarışdırılır: hər cütə ±(0,03…0,09) em əlavə olunur. */
export function scramble(word, seed) { const r = rng(seed + 7 * word + 1); return Array.from({length: [...WORDS[word]].length - 1}, (_, i) => Math.round(((i + seed) % 2 ? 1 : -0.35) * (0.05 + 0.05 * r()) / KERN.step) * KERN.step); }

/** Xam kənarlardan (null = bu hündürlükdə boya yoxdur) gözün gördüyü zərf. side: 1 — sağ kənar, −1 — sol kənar. */
export function envelope(raw, side) {
    const dy = BAND / ROWS;
    return raw.map((_, i) => { let best = null; raw.forEach((v, j) => { if (v == null) return; const q = v - side * Math.abs(i - j) * dy * SLOPE; if (best == null || (q - best) * side > 0) best = q; }); return best ?? 0; });
}
/** glif: {adv, l[], r[]} — em ilə; l/r xam kənarlardır. */
export function glyph(adv, l, r) { return {adv, l, r, el: envelope(l, -1), er: envelope(r, 1)}; }
/** Optik ara (em): aradakı sahənin orta eni ilə ən yaxın nöqtədəki məsafənin ortası — göz hər ikisini görür. */
export function optical(a, b, kern) { const d = a.er.map((r, i) => a.adv + kern + b.el[i] - r); return (d.reduce((s, v) => s + v, 0) / ROWS + Math.min(...d)) / 2; }
export const nearest = (a, b, kern) => Math.min(...a.r.map((r, i) => (r == null || b.l[i] == null ? 9 : a.adv + kern + b.l[i] - r)));
/** Sözün balı: aralar bir-birinə nə qədər yaxındırsa, bir o qədər yüksək. 0,01 em orta kvadratik fərq 8 bal aparır. */
export function rate(glyphs, kerns) {
    const gaps = kerns.map((k, i) => optical(glyphs[i], glyphs[i + 1], k)), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const rms = Math.sqrt(gaps.reduce((s, v) => s + (v - mean) ** 2, 0) / gaps.length), hit = kerns.findIndex((k, i) => nearest(glyphs[i], glyphs[i + 1], k) < 0.008);
    const state = hit >= 0 ? "touch" : mean > 0.3 ? "loose" : mean < 0.05 ? "tight" : "ok";
    let score = clamp(100 - rms * 800, 0, 100); if (state !== "ok") score = Math.min(score, 45);
    return {gaps, mean, rms, score: Math.round(score), state, hit};
}
/** Hər cütün arasını verilən optik ölçüyə gətirən düzəliş (xətti olduğu üçün birbaşa hesablanır). */
export const solve = (glyphs, target) => glyphs.slice(1).map((b, i) => target - optical(glyphs[i], b, 0));

// ── 2. Mətn bloku ────────────────────────────────────────────────────────
export const TEXT = "Çap ustası hərfi əli ilə yığırdı: hər söz arası, hər sətir onun barmaqlarından keçirdi. Yaxşı yığılmış mətn özünü göstərmir, oxucu yalnız mənanı görür. Sətir çox uzananda göz növbəti sətrin başını itirir, çox qısa olanda isə tez-tez geri qayıdıb yorulur. Sətirlərin arası dar olsa, mətn qaralır; həddən artıq geniş olsa, ayrı-ayrı zolaqlara dağılır. Ona görə ölçü, ara və en həmişə birlikdə seçilir.";
export const LIMIT = {size: [6, 16], lead: [0.9, 2], width: [35, 110]}, ALIGNS = [{value: "left", label: "Sola"}, {value: "justify", label: "İki kənara"}, {value: "center", label: "Ortaya"}, {value: "right", label: "Sağa"}];
export const HOLE = 1.8, BOOK_GOAL = 85, COLUMN_GOAL = 85, COLUMN_MAX = 60;
export const BLOCK0 = () => ({size: 7.5, lead: 1, width: 110, align: "center", hyphen: false});
const VOWEL = /[aeəiıoöuü]/i, LETTER = /\p{L}/u;

/** Sözün keçirilə bilən yerləri: hər hecada bir sait, saitdən əvvəlki tək samit sonrakı hecaya keçir; tək hərf qalmır. */
export function breaks(word) {
    const c = [...word], v = c.map((ch, i) => (VOWEL.test(ch) || ch === "İ" ? i : -1)).filter(i => i >= 0), out = [];
    for (let k = 0; k + 1 < v.length; k++) { const p = v[k + 1] - v[k] === 1 ? v[k + 1] : v[k + 1] - 1; if (c.slice(0, p).filter(x => LETTER.test(x)).length >= 2 && c.slice(p).filter(x => LETTER.test(x)).length >= 2 && LETTER.test(c[p - 1]) && LETTER.test(c[p])) out.push(p); }
    return out;
}
/** Sətirlərə bölür. em(mətn) — enin em ilə ölçüsü. Hər sətir: {text, w (em), gaps, stretch (söz arasının adi araya nisbəti), last}. */
export function setBlock(b, em, text = TEXT) {
    const W = b.width / PT / b.size, sp = em(" "), queue = text.split(" "), lines = []; let cur = [], w = 0;
    const push = last => { const slack = Math.max(0, W - w), n = cur.length - 1; lines.push({text: cur.join(" "), w, gaps: n, last, stretch: last || b.align !== "justify" ? 1 : 1 + slack / Math.max(1, n) / sp}); cur = []; w = 0; };
    while (queue.length) {
        const word = queue[0], q = em(word), add = cur.length ? sp + q : q;
        if (w + add <= W + 1e-9) { cur.push(word); w += add; queue.shift(); continue; }
        if (b.hyphen) {
            const p = breaks(word).filter(i => w + (cur.length ? sp : 0) + em([...word].slice(0, i).join("") + "-") <= W).pop();
            if (p) { const head = [...word].slice(0, p).join("") + "-"; w += (cur.length ? sp : 0) + em(head); cur.push(head); queue[0] = [...word].slice(p).join(""); push(false); continue; }
        }
        if (!cur.length) { cur.push(word); w = q; queue.shift(); }
        if (queue.length) push(false);
    }
    if (cur.length) push(true); else if (lines.length) lines.at(-1).last = true;
    const full = lines.slice(0, -1), chars = full.length ? full.reduce((s, l) => s + l.text.length, 0) / full.length : lines[0]?.text.length || 0;
    return {lines, W, chars, worst: Math.max(1, ...lines.map(l => l.stretch))};
}
const ramp = (v, a, b, c, d) => (v <= a || v >= d ? 0 : v < b ? (v - a) / (b - a) : v > c ? (d - v) / (d - c) : 1);
/** Uzun sətir daha geniş sətirarası istəyir: 45 işarədə 120 %, 75 işarədə 140 %. */
export const idealLead = chars => 1.2 + 0.2 * clamp((chars - 45) / 30, -0.25, 1.25);
export const PARTS = [{k: "chars", label: "Sətrin eni", max: 35}, {k: "lead", label: "Sətirarası", max: 25}, {k: "size", label: "Hərf ölçüsü", max: 20}, {k: "even", label: "Düzləndirmə", max: 20}];
/** Oxunaqlılıq göstəricisi (0–100): dörd tövsiyənin cəmi. Bu, ölçülmüş oxu sürəti deyil, bələdçidir. */
export function readability(b, set) {
    const ideal = idealLead(set.chars), off = Math.abs(b.lead - ideal), p = {
        chars: 35 * ramp(set.chars, 20, 45, 75, 115), lead: 25 * clamp(1 - (off - 0.08) / 0.27, 0, 1), size: 20 * ramp(b.size, 5.5, 9, 12, 18),
        even: 20 * (b.align === "left" ? 1 : b.align === "justify" ? clamp(1 - (set.worst - HOLE) / 2, 0, 1) : 0.3)};
    return {...p, ideal, total: Math.round(p.chars + p.lead + p.size + p.even)};
}
export const bookOk = (b, set, r) => b.align === "justify" && set.chars >= 55 && set.chars <= 75 && set.worst <= HOLE && r.total >= BOOK_GOAL;
export const columnOk = (b, _set, r) => b.width <= COLUMN_MAX && r.total >= COLUMN_GOAL;

// ── 3. İyerarxiya ────────────────────────────────────────────────────────
export const ROLES = [{k: "title", label: "Başlıq", step: 3}, {k: "sub", label: "Alt başlıq", step: 1}, {k: "body", label: "Mətn", step: 0}, {k: "note", label: "Qeyd", step: -1}];
export const SHEET = [
    {text: "Şəhər kitab günü", role: "title"}, {text: "Oxu, görüş və mübadilə", role: "sub"}, {text: "Oxuduğunuz kitabı gətirin, əvəzinə başqasını götürün.", role: "body"},
    {text: "Vaxt və yer", role: "sub"}, {text: "Şənbə, 11:00–18:00, şəhər bağı", role: "body"}, {text: "Giriş sərbəstdir.", role: "note"}];
export const RATIOS = [1.067, 1.125, 1.2, 1.25, 1.333, 1.414, 1.5, 1.618], FAMS = [{value: "serif", label: "Serif"}, {value: "sans", label: "Sans"}, {value: "mono", label: "Mono"}];
export const PAGE = {w: 210, h: 190, m: 12, base: 10, lead: 1.3}, CONTRAST = 1.7, NEAR = 1.5;
export const DOC0 = () => ({roles: ["body", "title", "sub", "body", "body", "title"], head: "mono", text: "mono", ratio: 1.067, before: 0.3, after: 0.9});
export const roleSize = (role, ratio) => PAGE.base * ratio ** ROLES.find(r => r.k === role).step;
/** Vərəqi yığır: hər abzasın yeri (pt). em(mətn, ailə, qalın) — en, em ilə. before/after — mətn sətri ilə ölçülən aralar. */
export function setSheet(d, em) {
    const unit = PAGE.base * PAGE.lead, W = PAGE.w - 2 * PAGE.m, rows = []; let y = PAGE.m;
    SHEET.forEach((s, i) => {
        const role = d.roles[i], head = role === "title" || role === "sub", size = roleSize(role, d.ratio), fam = head ? d.head : d.text, lh = size * (head ? 1.15 : PAGE.lead);
        if (i) { const prev = d.roles[i - 1], ph = prev === "title" || prev === "sub"; y += unit * (head && !ph ? d.before : ph ? d.after : 0.4); }
        const lines = []; let line = ""; for (const word of s.text.split(" ")) { const t = line ? line + " " + word : word; if (line && em(t, fam, head) * size > W) { lines.push(line); line = word; } else line = t; } lines.push(line);
        rows.push({i, role, head, size, fam, lh, y, lines, h: lines.length * lh, wide: lines.some(l => em(l, fam, head) * size > W + 0.01)}); y += lines.length * lh;
    });
    return {rows, bottom: y, fits: y <= PAGE.h - PAGE.m + 0.01 && rows.every(r => !r.wide)};
}
export function checkSheet(d, set) {
    const right = SHEET.filter((s, i) => s.role === d.roles[i]).length, times = d.ratio ** 3;
    return {right, times, roles: right === SHEET.length, contrast: times >= CONTRAST, pair: d.head !== d.text && d.text !== "mono", near: d.before >= NEAR * d.after && d.after >= 0.1, fits: set.fits};
}
export const SHEET_KEYS = ["roles", "contrast", "pair", "near", "fits"];

// ── 4. Azərbaycan hərfləri ───────────────────────────────────────────────
const GROUPS = [["ə", "ǝ", "e"], ["Ə", "Ǝ", "E"], ["ğ", "ǧ", "g"], ["ı", "i", "l"], ["I", "İ", "l"], ["ş", "ș", "s"], ["Ş", "Ș", "S"]];
export const LINES = [
    {ask: "«qızıl ildırım» sözlərini böyük hərflərlə yığın", right: "QIZIL İLDIRIM", start: "QİZİL ILDİRİM"},
    {ask: "«ışıqlı iş» sözlərini böyük hərflərlə yığın", right: "IŞIQLI İŞ", start: "İŞİQLİ IŞ"},
    {ask: "«içərişəhər» xüsusi addır, baş hərflə yığın", right: "İçərişəhər", start: "Içǝrişəhǝr"},
    {ask: "«dagin yagisi» yad klaviaturada yazılıb, düzəldin", right: "dağın yağışı", start: "daǧin yaǧiși"},
    {ask: "«Elifba gecesi» yad klaviaturada yazılıb, düzəldin", right: "Əlifba gecəsi", start: "Ǝlifba gecǝsi"}];
/** Yerdəki hərfin oxşarları; oxşarı olmayan hərf üçün null. Qrup düzgün hərfə görə seçilir ki, səhv seçimdən qayıtmaq olsun. */
export const variants = (line, i) => GROUPS.find(g => g.includes([...LINES[line].right][i])) || null;
export const firstSlot = line => [...LINES[line].right].findIndex((_, i) => variants(line, i));
export const wrongCount = (line, text) => { const t = [...text]; return [...LINES[line].right].filter((c, i) => c !== t[i]).length; };
export const putLetter = (text, i, ch) => { const t = [...text]; t[i] = ch; return t.join(""); };
export const codeOf = ch => "U+" + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0");

// ── bərpa ────────────────────────────────────────────────────────────────
const num = (v, [a, b], d) => (Number.isFinite(v) ? clamp(v, a, b) : d), pick = (v, list, d) => (list.includes(v) ? v : d);
export const MODES = ["kern", "block", "sheet", "letters"];
export const START = () => ({mode: "kern", word: 0, fam: "sans", eye: false, kerns: {}, block: BLOCK0(), doc: DOC0(), line: 0, lines: LINES.map(l => l.start), solved: LINES.map(() => false)});
export const kernKey = s => `${s.word}-${s.fam}${s.eye ? "-e" : ""}`;
export function kernsOf(s) { return (s.kerns[kernKey(s)] ??= scramble(s.word, s.eye ? 2 : 1)); }
export function restore(raw) {
    const s = START(); if (!raw || typeof raw !== "object") return s;
    s.mode = pick(raw.mode, MODES, s.mode); s.word = pick(raw.word, [0, 1, 2, 3], 0); s.fam = pick(raw.fam, ["sans", "serif"], "sans"); s.eye = raw.eye === true;
    if (raw.kerns && typeof raw.kerns === "object") for (const w of WORDS.keys()) for (const f of ["sans", "serif"]) for (const e of ["", "-e"]) { const k = `${w}-${f}${e}`, v = raw.kerns[k]; if (Array.isArray(v) && v.length === [...WORDS[w]].length - 1 && v.every(Number.isFinite)) s.kerns[k] = v.map(q => clamp(q, KERN.min, KERN.max)); }
    const b = raw.block || {}, d = raw.doc || {};
    s.block = {size: num(b.size, LIMIT.size, s.block.size), lead: num(b.lead, LIMIT.lead, s.block.lead), width: num(b.width, LIMIT.width, s.block.width), align: pick(b.align, ALIGNS.map(a => a.value), s.block.align), hyphen: b.hyphen === true};
    const fams = FAMS.map(f => f.value); s.doc = {roles: s.doc.roles.map((r, i) => pick(d.roles?.[i], ROLES.map(q => q.k), r)), head: pick(d.head, fams, s.doc.head), text: pick(d.text, fams, s.doc.text), ratio: pick(d.ratio, RATIOS, s.doc.ratio), before: num(d.before, [0, 2], s.doc.before), after: num(d.after, [0, 2], s.doc.after)};
    s.line = pick(raw.line, [0, 1, 2, 3, 4], 0);
    if (Array.isArray(raw.lines)) LINES.forEach((l, i) => { const t = raw.lines[i]; if (typeof t === "string" && [...t].length === [...l.right].length && [...t].every((c, j) => c === [...l.right][j] || variants(i, j)?.includes(c))) s.lines[i] = t; });
    s.solved = LINES.map((_, i) => raw.solved?.[i] === true && wrongCount(i, s.lines[i]) === 0);
    return s;
}
