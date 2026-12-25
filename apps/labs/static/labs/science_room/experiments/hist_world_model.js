// Dünya tarixi · model: dövrlər, zaman şkalası, bir ildə görünən dövlətlər və hadisələr, tapşırıqların yoxlanması.
// DOM yoxdur. Məlumat hist_world_data.json faylındadır; createModel(data) onu yoxlayıb hazır funksiyalar qaytarır.

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** İlin yazılışı: mənfi il — «e.ə.». */
export const yearText = y => { const n = Math.round(y); return n < 0 ? `e.ə. ${-n}` : String(n); };
/** «1501», «e.ə. 65», «-65», «65 e.ə.» → il; tanınmırsa null. */
export function parseYear(text, first, last) {
    const s = String(text).trim().toLocaleLowerCase("az").replace(/\s+/g, " "), m = s.match(/^(e\.?\s?ə\.?\s*|-)?(\d{1,4})(\s*e\.?\s?ə\.?)?$/);
    if (!m) return null;
    const y = Number(m[2]) * (m[1] || m[3] ? -1 : 1);
    return y >= first && y <= last ? y : null;
}
/** Keçid rəqəmi 0…1: yumşaq başlayıb yumşaq bitir. */
export const smooth = t => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** Məlumatdakı səhvlərin siyahısı (boşdursa, hər şey qaydasındadır). */
export function problems(data) {
    const out = [], eras = data.eras || [], regions = new Set((data.regions || []).map(r => r.id)), seen = new Set();
    const coord = at => Array.isArray(at) && at.length === 2 && at[0] >= -180 && at[0] <= 180 && at[1] >= -60 && at[1] <= 82;
    if (!eras.length || eras[0].from !== data.first || eras.at(-1).to !== data.last) out.push("dövrlər bütün şkalanı örtmür");
    eras.forEach((e, i) => { if (!(e.from < e.to) || (i && e.from !== eras[i - 1].to)) out.push(`dövr ${e.id}: ardıcıllıq pozulub`); if (!e.name || !e.short || !e.text) out.push(`dövr ${e.id}: mətn yoxdur`); });
    for (const kind of ["events", "powers"]) for (const row of data[kind] || []) {
        if (seen.has(kind + row.id)) out.push(`${row.id}: təkrar açar`); seen.add(kind + row.id);
        if (!/^[a-z0-9]{2,20}$/.test(row.id || "") || !row.name || !regions.has(row.region) || !coord(row.at)) out.push(`${row.id}: açar, ad, bölgə və ya koordinat səhvdir`);
        if (!/^(az|en):\S/.test(row.wiki || "")) out.push(`${row.id}: mənbə yoxdur`);
    }
    (data.events || []).forEach((e, i, all) => {
        if (!Number.isInteger(e.year) || e.year < data.first || e.year > data.last) out.push(`${e.id}: il şkaladan kənardır`);
        if (i && all[i - 1].year > e.year) out.push(`${e.id}: hadisələr il sırası ilə deyil`);
        if (!e.text || e.text.length < 30 || /[.!?]$/.test(e.text)) out.push(`${e.id}: mətn qısadır və ya nöqtə ilə bitir`);
    });
    for (const p of data.powers || []) if (!(p.from < p.to) || p.from < data.first || p.to > data.last || !(p.size?.[0] > 0 && p.size?.[1] > 0) || !/^#[0-9a-f]{6}$/.test(p.color || "")) out.push(`${p.id}: illər, ölçü və ya rəng səhvdir`);
    const byId = new Map((data.events || []).map(e => [e.id, e]));
    for (const q of data.quiz || []) for (const id of [q.about, q.right, ...(q.wrong || [])]) if (!byId.has(id)) out.push(`sual: ${id} hadisəsi yoxdur`);
    for (const id of data.order || []) if (!byId.has(id)) out.push(`sıra: ${id} hadisəsi yoxdur`);
    return out;
}

export function createModel(data) {
    const bad = problems(data);
    if (bad.length) throw new Error(`hist_world_data.json: ${bad.slice(0, 3).join("; ")}`);
    const {first: FIRST, last: LAST, eras, regions, powers, events} = data, N = eras.length;
    const eventById = new Map(events.map(e => [e.id, e])), regionName = Object.fromEntries(regions.map(r => [r.id, r.name]));

    /** İlin düşdüyü dövrün sıra nömrəsi; sərhəd ili yeni dövrə aiddir. */
    function eraIndex(year) { const y = clamp(year, FIRST, LAST); for (let i = N - 1; i >= 0; i--) if (y >= eras[i].from) return i; return 0; }
    const eraOf = year => eras[eraIndex(year)];
    /** Zaman lenti: hər dövrə bərabər yer verilir, dövrün içində il bərabər addımla gedir. */
    function posOf(year) { const y = clamp(year, FIRST, LAST), i = eraIndex(y), e = eras[i]; return (i + (y - e.from) / (e.to - e.from)) / N; }
    function yearOf(pos) { const p = clamp(pos, 0, 1) * N, i = Math.min(N - 1, Math.floor(p)), e = eras[i]; return e.from + (p - i) * (e.to - e.from); }
    const whole = year => clamp(Math.round(year), FIRST, LAST);

    /** Dövlətin bu ildəki görünmə dərəcəsi (0…1): yaranarkən tədricən çıxır, süqut edərkən tədricən sönür. */
    function presence(p, year) {
        if (year < p.from || year > p.to) return 0;
        const fade = clamp((p.to - p.from) * 0.12, 2, 60), end = p.to >= LAST ? 1 : (p.to - year) / fade;
        return smooth(Math.min(1, (year - p.from) / fade + 0.45, end + 0.45));
    }
    const powersAt = year => powers.map(p => ({p, a: presence(p, year)})).filter(q => q.a > 0);
    /** Hadisənin «yaxınlıq pəncərəsi»: qədim dövrdə illər seyrəkdir, ona görə pəncərə dövrün uzunluğundan asılıdır. */
    const windowOf = year => { const e = eraOf(year); return clamp((e.to - e.from) * 0.05, 2, 140); };
    /** Bu il ətrafındakı hadisələr, ən yaxından başlayaraq; «home» bölgəsi eyni məsafədə öndə gəlir. */
    function eventsNear(year, limit = 6) {
        const w = windowOf(year);
        return events.map(e => ({e, d: Math.abs(e.year - year)})).filter(q => q.d <= w)
            .sort((a, b) => a.d - b.d || (b.e.region === data.home) - (a.e.region === data.home)).slice(0, limit).map(q => q.e);
    }
    const eventsOfEra = (era, region = "") => events.filter(e => eraOf(e.year) === era && (!region || e.region === region));
    const spanText = p => p.span || `${yearText(p.from)} – ${p.to >= LAST ? "bu gün" : yearText(p.to)}`;

    // ── tapşırıqlar ───────────────────────────────────────────────────────
    /** Sualın variantları: sabit, amma qarışıq sırada (sual nömrəsinə görə dönür). */
    function options(i) { const q = data.quiz[i], all = [q.right, ...q.wrong], k = (i * 2 + 1) % all.length; return [...all.slice(k), ...all.slice(0, k)]; }
    const quizRight = answers => data.quiz.filter((q, i) => answers[i] === q.right).length;
    const rightOrder = list => list.length === data.order.length && list.every((id, i) => !i || eventById.get(list[i - 1]).year <= eventById.get(id).year) && new Set(list).size === list.length;
    const erasDone = seen => eras.filter(e => seen.includes(e.id)).length, regionsDone = seen => regions.filter(r => seen.includes(r.id)).length;

    return {FIRST, LAST, eras, regions, powers, events, home: data.home, quiz: data.quiz, order: data.order, eventById, regionName,
        eraIndex, eraOf, posOf, yearOf, whole, presence, powersAt, windowOf, eventsNear, eventsOfEra, spanText, options, quizRight, rightOrder, erasDone, regionsDone};
}
