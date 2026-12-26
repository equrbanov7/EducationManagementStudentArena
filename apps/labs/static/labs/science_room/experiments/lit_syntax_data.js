// «Cümlə üzvləri»nin cümlələri (bu laboratoriya üçün yazılıb, birmənalı təhlil olunanlar seçilib).
// Hər söz: [mətn, üzv, bağlandığı sözün nömrəsi, sual]. Üzvlər: M — mübtəda, X — xəbər, T — tamamlıq, Y — təyin, Z — zərflik.
// Bağlantı: təyin aid olduğu ismə, tamamlıq və zərflik xəbərə bağlanır; mübtəda ilə xəbər cümlənin qrammatik əsasıdır (xəbər: −1).

export const ROLES = [
    {id: "M", name: "Mübtəda", line: "bir düz xətt", color: "#2f6fb5"},
    {id: "X", name: "Xəbər", line: "iki düz xətt", color: "#c0392b"},
    {id: "T", name: "Tamamlıq", line: "qırıq xətt", color: "#2e8b57"},
    {id: "Y", name: "Təyin", line: "dalğalı xətt", color: "#b8860b"},
    {id: "Z", name: "Zərflik", line: "nöqtə-tire", color: "#7d4fb0"},
];

export const SENTENCES = [
    {id: "s01", w: [["Balaca", "Y", 1, "necə?"], ["qız", "M", 4, "kim?"], ["maraqlı", "Y", 3, "necə?"], ["kitab", "T", 4, "nə?"], ["oxuyur", "X", -1, "nə edir?"]]},
    {id: "s02", w: [["Uşaqlar", "M", 2, "kimlər?"], ["həyətdə", "Z", 2, "harada?"], ["oynayırlar", "X", -1, "nə edirlər?"]]},
    {id: "s03", w: [["Müəllim", "M", 4, "kim?"], ["dünən", "Z", 4, "nə vaxt?"], ["tələbələrə", "T", 4, "kimlərə?"], ["tapşırıq", "T", 4, "nə?"], ["verdi", "X", -1, "nə etdi?"]]},
    {id: "s04", w: [["Qoca", "Y", 1, "necə?"], ["bağban", "M", 3, "kim?"], ["ağacları", "T", 3, "nələri?"], ["suladı", "X", -1, "nə etdi?"]]},
    {id: "s05", w: [["Sərin", "Y", 1, "necə?"], ["külək", "M", 3, "nə?"], ["yavaş-yavaş", "Z", 3, "necə?"], ["əsirdi", "X", -1, "nə edirdi?"]]},
    {id: "s06", w: [["Aysel", "M", 3, "kim?"], ["sabah", "Z", 3, "nə vaxt?"], ["Bakıya", "Z", 3, "hara?"], ["gedəcək", "X", -1, "nə edəcək?"]]},
    {id: "s07", w: [["Ana", "M", 4, "kim?"], ["körpəyə", "T", 4, "kimə?"], ["ilıq", "Y", 3, "necə?"], ["süd", "T", 4, "nə?"], ["verdi", "X", -1, "nə etdi?"]]},
    {id: "s08", w: [["Çalışqan", "Y", 1, "necə?"], ["tələbə", "M", 4, "kim?"], ["imtahanı", "T", 4, "nəyi?"], ["asanlıqla", "Z", 4, "necə?"], ["verdi", "X", -1, "nə etdi?"]]},
    {id: "s09", w: [["Quşlar", "M", 4, "nələr?"], ["payızda", "Z", 4, "nə vaxt?"], ["isti", "Y", 3, "necə?"], ["ölkələrə", "Z", 4, "hara?"], ["uçurlar", "X", -1, "nə edirlər?"]]},
    {id: "s10", w: [["Rəssam", "M", 3, "kim?"], ["gözəl", "Y", 2, "necə?"], ["mənzərə", "T", 3, "nə?"], ["çəkdi", "X", -1, "nə etdi?"]]},
    {id: "s11", w: [["Biz", "M", 3, "kim?"], ["axşam", "Z", 3, "nə vaxt?"], ["parkda", "Z", 3, "harada?"], ["gəzdik", "X", -1, "nə etdik?"]]},
    {id: "s12", w: [["Kiçik", "Y", 1, "necə?"], ["qardaşım", "M", 3, "kim?"], ["məktəbə", "Z", 3, "hara?"], ["gedir", "X", -1, "nə edir?"]]},
    {id: "s13", w: [["Nənə", "M", 4, "kim?"], ["nəvələrinə", "T", 4, "kimlərə?"], ["maraqlı", "Y", 3, "necə?"], ["nağıl", "T", 4, "nə?"], ["danışdı", "X", -1, "nə etdi?"]]},
    {id: "s14", w: [["Güclü", "Y", 1, "necə?"], ["yağış", "M", 3, "nə?"], ["yolları", "T", 3, "nələri?"], ["yudu", "X", -1, "nə etdi?"]]},
    {id: "s15", w: [["Fermer", "M", 3, "kim?"], ["taxılı", "T", 3, "nəyi?"], ["yayda", "Z", 3, "nə vaxt?"], ["biçdi", "X", -1, "nə etdi?"]]},
    {id: "s16", w: [["Tələbələr", "M", 3, "kimlər?"], ["kitabxanada", "Z", 3, "harada?"], ["sakitcə", "Z", 3, "necə?"], ["oxuyurdular", "X", -1, "nə edirdilər?"]]},
    {id: "s17", w: [["Usta", "M", 4, "kim?"], ["köhnə", "Y", 2, "necə?"], ["evi", "T", 4, "nəyi?"], ["tez", "Z", 4, "necə?"], ["təmir etdi", "X", -1, "nə etdi?"]]},
    {id: "s18", w: [["Bu", "Y", 1, "hansı?"], ["çay", "M", 3, "nə?"], ["dağlardan", "Z", 3, "haradan?"], ["axır", "X", -1, "nə edir?"]]},
    {id: "s19", w: [["Həkim", "M", 3, "kim?"], ["xəstəni", "T", 3, "kimi?"], ["diqqətlə", "Z", 3, "necə?"], ["müayinə etdi", "X", -1, "nə etdi?"]]},
    {id: "s20", w: [["Kiçik", "Y", 1, "necə?"], ["uşaq", "M", 4, "kim?"], ["topu", "T", 4, "nəyi?"], ["uzağa", "Z", 4, "hara?"], ["atdı", "X", -1, "nə etdi?"]]},
];

// «Sadə, yoxsa mürəkkəb?»: sadə cümlədə bir qrammatik əsas (mübtəda + xəbər) olur, mürəkkəb cümlədə iki və daha çox.
export const CLASSIFY = [
    {id: "c01", t: "Günəş çıxdı, quşlar oxudu.", simple: false, bases: ["günəş çıxdı", "quşlar oxudu"], note: "İki qrammatik əsas var, hərəsinin öz mübtədası və xəbəri: tabesiz mürəkkəb cümlədir."},
    {id: "c02", t: "Yağış yağdı, amma hava soyumadı.", simple: false, bases: ["yağış yağdı", "hava soyumadı"], note: "İki sadə cümlə «amma» bağlayıcısı ilə birləşib: tabesiz mürəkkəb cümlədir."},
    {id: "c03", t: "Mən bilirəm ki, sən gələcəksən.", simple: false, bases: ["mən bilirəm", "sən gələcəksən"], note: "«Ki» bağlayıcısı budaq cümləni baş cümləyə bağlayır: tabeli mürəkkəb cümlədir."},
    {id: "c04", t: "Zəng çalındı və dərs başladı.", simple: false, bases: ["zəng çalındı", "dərs başladı"], note: "«Və» burada iki ayrı cümləni birləşdirir: hərəsinin öz mübtədası və xəbəri var."},
    {id: "c05", t: "Kim çox oxuyur, o çox bilir.", simple: false, bases: ["kim oxuyur", "o bilir"], note: "Budaq cümlə (kim çox oxuyur) baş cümləyə bağlanıb: tabeli mürəkkəb cümlədir."},
    {id: "c06", t: "Qış gəldi, çöllər ağardı.", simple: false, bases: ["qış gəldi", "çöllər ağardı"], note: "İki qrammatik əsas intonasiya ilə birləşib: tabesiz mürəkkəb cümlədir."},
    {id: "c07", t: "Uşaqlar həyətdə qaçdılar və oynadılar.", simple: true, bases: ["uşaqlar qaçdılar və oynadılar"], note: "Mübtəda birdir, xəbərlər isə həmcinsdir. Həmcins üzvlər cümləni mürəkkəb etmir: sadə cümlədir."},
    {id: "c08", t: "Aysel kitabı oxuyub rəfə qoydu.", simple: true, bases: ["Aysel qoydu"], note: "«Oxuyub» feli bağlamadır, ayrıca xəbər deyil. Qrammatik əsas birdir: sadə cümlədir."},
    {id: "c09", t: "Leyla və Aynur kitabxanaya getdilər.", simple: true, bases: ["Leyla və Aynur getdilər"], note: "Mübtədalar həmcinsdir, xəbər birdir. Qrammatik əsas bir olduğu üçün cümlə sadədir."},
    {id: "c10", t: "Qoca bağban səhər ağacları suladı.", simple: true, bases: ["bağban suladı"], note: "Bir mübtəda, bir xəbər; qalan sözlər ikinci dərəcəli üzvlərdir. Sadə geniş cümlədir."},
];
