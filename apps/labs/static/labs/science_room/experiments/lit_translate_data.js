// «Tərcümə emalatxanası»nın cümlələri. en — ingiliscə cümlə; az — düzgün tərcümənin kartları (neytral sıra ilə);
// alt — qəbul olunan başqa sıralar (az-dakı indekslərlə); extra — artıq kartlar (yalançı dost, hərfi tərcümə, səhv şəkilçi);
// note — izah. Cümlələr bu laboratoriya üçün yazılıb. Kartlar kiçik hərflədir (xüsusi adlardan başqa): baş hərfi model özü böyüdür.

export const KINDS = [
    {id: "order", name: "Söz sırası", color: "#3f8fd0"},
    {id: "friend", name: "Yalançı dostlar", color: "#d0643f"},
    {id: "idiom", name: "İdiomlar", color: "#8a5ab8"},
    {id: "agree", name: "Uzlaşma", color: "#3f9a6a"},
];

export const ITEMS = [
    // ── söz sırası: ingilis dilində mübtəda – xəbər – tamamlıq, Azərbaycan dilində xəbər sonda ──
    {id: "o1", kind: "order", en: "The student reads a book.", az: ["tələbə", "kitab", "oxuyur"], extra: ["oxuyuram"],
        note: "Azərbaycan dilində neytral cümlədə xəbər sonda gəlir: mübtəda, tamamlıq, xəbər. «A» və «the» artikllərinin ayrıca sözlə qarşılığı yoxdur. «Oxuyuram» birinci şəxsdir (mən oxuyuram), tələbə isə üçüncü şəxsdir: oxuyur."},
    {id: "o2", kind: "order", en: "My sister drinks tea every morning.", az: ["bacım", "hər səhər", "çay", "içir"], alt: [[1, 0, 2, 3]], extra: ["içirəm"],
        note: "«My sister» bir sözlə verilir: bacım (mənsubiyyət şəkilçisi). Zaman zərfliyi mübtədadan əvvəl də, sonra da gələ bilər, xəbər isə yenə sonda qalır."},
    {id: "o3", kind: "order", en: "The children are playing in the garden.", az: ["uşaqlar", "bağda", "oynayırlar"], extra: ["bağa"],
        note: "«In the garden» yerlik halla verilir: bağda (harada?). «Bağa» yönlük haldır (hara?) və «to the garden» deməkdir. İngilis dilinin sözönü Azərbaycan dilində hal şəkilçisinə çevrilir."},
    {id: "o4", kind: "order", en: "I will write a letter tomorrow.", az: ["mən", "sabah", "məktub", "yazacağam"], alt: [[1, 0, 2, 3]], extra: ["yazacaq"],
        note: "Gələcək zaman «will» köməkçi feli ilə yox, feldəki -acaq, -əcək şəkilçisi ilə düzəlir; birinci şəxsdə: yazacağam. «Yazacaq» üçüncü şəxsdir. Qeyri-müəyyən tamamlıq (məktub) xəbərin düz qarşısında durur."},
    {id: "o5", kind: "order", en: "Leyla did not come to the lesson yesterday.", az: ["Leyla", "dünən", "dərsə", "gəlmədi"], alt: [[1, 0, 2, 3]], extra: ["gəlmədim"],
        note: "İnkar «did not» kimi ayrıca sözlərlə yox, feldəki -ma, -mə şəkilçisi ilə verilir: gəl-mə-di. «Gəlmədim» birinci şəxsdir (mən gəlmədim)."},
    {id: "o6", kind: "order", en: "Where do you live?", az: ["sən", "harada", "yaşayırsan"], extra: ["yaşayırsınız"], end: "?",
        note: "İngilis dilində sual sözü əvvələ çıxır və «do» köməkçi feli tələb olunur. Azərbaycan dilində köməkçi fel yoxdur, sual sözü xəbərin qarşısında durur. «Sən» ilə xəbər -san, -sən şəkilçisi alır; «yaşayırsınız» isə «siz» üçündür."},
    // ── yalançı dostlar: oxşar səslənir, mənası başqadır ──
    {id: "f1", kind: "friend", en: "I bought a magazine.", az: ["mən", "jurnal", "aldım"], extra: ["mağaza"],
        note: "Magazine jurnal deməkdir. Oxşar səslənən «mağaza» sözünün ingiliscə qarşılığı: shop, store."},
    {id: "f2", kind: "friend", en: "This fabric is very soft.", az: ["bu", "parça", "çox", "yumşaqdır"], extra: ["fabrik"],
        note: "Fabric parça deməkdir. «Fabrik» sözünün ingiliscə qarşılığı: factory."},
    {id: "f3", kind: "friend", en: "My family lives in Ganja.", az: ["ailəm", "Gəncədə", "yaşayır"], extra: ["familiyam"],
        note: "Family ailə deməkdir. «Familiya» (soyad) sözünün ingiliscə qarşılığı: surname, last name."},
    {id: "f4", kind: "friend", en: "The artist painted a portrait.", az: ["rəssam", "portret", "çəkdi"], extra: ["artist"],
        note: "İngiliscə artist ilk növbədə rəssam, sənətkar deməkdir. Azərbaycan dilində «artist» deyəndə aktyor başa düşülür, onun ingiliscə qarşılığı: actor."},
    {id: "f5", kind: "friend", en: "Rashad worked here for a decade.", az: ["Rəşad", "burada", "on il", "işlədi"], alt: [[0, 2, 1, 3]], extra: ["bir dekada"],
        note: "Decade onillik, yəni on il deməkdir. Azərbaycan dilində «dekada» on günlük müddətdir."},
    {id: "f6", kind: "friend", en: "This is the actual reason.", az: ["əsl", "səbəb", "budur"], extra: ["aktual"],
        note: "Actual əsl, həqiqi deməkdir. «Aktual» (bu gün üçün vacib) sözünün ingiliscə qarşılığı: topical, relevant."},
    {id: "f7", kind: "friend", en: "The nurse was very sympathetic.", az: ["tibb bacısı", "çox", "mərhəmətli", "idi"], extra: ["simpatik"],
        note: "Sympathetic başqasının halına yanan, mərhəmətli deməkdir. «Simpatik» (xoşagələn) sözünün ingiliscə qarşılığı: nice, likeable."},
    // ── idiomlar: hərfi yox, mənaca ──
    {id: "i1", kind: "idiom", en: "It is raining cats and dogs.", az: ["şıdırğı", "yağış", "yağır"], extra: ["it və pişik"],
        note: "İdiom sözbəsöz tərcümə olunmur: «it və pişik yağır» mənasızdır. Mənası «çox güclü yağış yağır» deməkdir: şıdırğı yağış yağır."},
    {id: "i2", kind: "idiom", en: "This task is a piece of cake.", az: ["bu", "tapşırıq", "su içmək kimi", "asandır"], extra: ["bir dilim tortdur"],
        note: "«A piece of cake» çox asan iş deməkdir. Azərbaycan dilində eyni mənanı «su içmək kimi asan» ifadəsi verir."},
    {id: "i3", kind: "idiom", en: "Tom let the cat out of the bag.", az: ["Tom", "sirri", "açdı"], extra: ["pişiyi"],
        note: "«To let the cat out of the bag» sirri açmaq, ağzından qaçırmaq deməkdir. Tərcümədə nə pişik qalır, nə çanta."},
    {id: "i4", kind: "idiom", en: "We meet once in a blue moon.", az: ["biz", "ayda-ildə bir dəfə", "görüşürük"], extra: ["mavi ayda bir dəfə"],
        note: "«Once in a blue moon» çox nadir hallarda deməkdir. Azərbaycan dilində hazır qarşılığı var: ayda-ildə bir dəfə."},
    {id: "i5", kind: "idiom", en: "This car costs an arm and a leg.", az: ["bu", "maşın", "od qiymətinədir"], extra: ["qol və ayaq qiymətinədir"],
        note: "«To cost an arm and a leg» həddindən artıq baha olmaq deməkdir. Azərbaycan dilində belə deyilir: od qiymətinədir."},
    // ── uzlaşma: şəxs, kəmiyyət, hal şəkilçiləri ──
    {id: "a1", kind: "agree", en: "We are students.", az: ["biz", "tələbəyik"], extra: ["tələbəyəm", "tələbədirlər"],
        note: "İngiliscə «are» ayrıca sözdür. Azərbaycan dilində xəbərlik şəkilçisi şəxsə görə dəyişir: mən tələbəyəm, biz tələbəyik, onlar tələbədirlər."},
    {id: "a2", kind: "agree", en: "My brother and I are going to school.", az: ["qardaşım və mən", "məktəbə", "gedirik"], extra: ["gedir", "gedirlər"],
        note: "«Qardaşım və mən» birlikdə «biz» deməkdir, ona görə xəbər birinci şəxsin cəmində olur: gedirik."},
    {id: "a3", kind: "agree", en: "I have two brothers.", az: ["mənim", "iki", "qardaşım", "var"], extra: ["qardaşlarım"],
        note: "Saydan sonra isim təkdə qalır: iki qardaş (two brothers). «To have» feli «mənim … var» quruluşu ilə verilir."},
    {id: "a4", kind: "agree", en: "I am reading the book.", az: ["mən", "kitabı", "oxuyuram"], extra: ["kitab", "oxuyur"],
        note: "Müəyyənlik artikli «the» Azərbaycan dilində təsirlik hal şəkilçisi ilə verilir: kitabı (məlum kitab). «Mən kitab oxuyuram» isə «I am reading a book» deməkdir."},
    {id: "a5", kind: "agree", en: "The teacher's book is new.", az: ["müəllimin", "kitabı", "təzədir"], extra: ["kitab"],
        note: "İngiliscə 's sahibliyi bildirir. Azərbaycan dilində sahib yiyəlik halda, ona məxsus əşya isə mənsubiyyət şəkilçisi ilə işlənir: müəllimin kitabı."},
    {id: "a6", kind: "agree", en: "Are you a teacher, madam?", az: ["siz", "müəllimsiniz"], extra: ["müəllimsən", "müəllimdir"], end: "?",
        note: "İngiliscə «you» həm «sən», həm «siz» deməkdir. Hörmətlə müraciətdə «siz» seçilir və xəbər ona uyğunlaşır: siz müəllimsiniz. «Müəllimsən» yalnız «sən» ilə işlənir."},
];
