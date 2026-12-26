// Zaman xəritəsi · mənbələr: hər dövlət və hadisə üçün Vikipediya məqaləsi, «dil:məqalənin adı».
// Əsasən az.wikipedia.org; məqalə yoxdursa və ya çox qısadırsa, en. Məqalələrin mövcudluğu 25.12.2026-da yoxlanıb.
const STATE_SRC = {
    atropat: "az:Atropatena", selevk: "az:Selevkilər imperiyası", alban: "az:Qafqaz Albaniyası", ermen: "az:Ermənistan krallığı (antik)", kolxida: "en:Colchis",
    iber: "en:Kingdom of Iberia", parfiya: "az:Parfiya dövləti", roma: "az:Roma imperiyası", sasani: "az:Sasanilər imperiyası", bizans: "az:Bizans imperiyası",
    mehrani: "az:Mehranilər", xezer: "az:Xəzərlər", xilafet: "az:Xilafət", tiflis: "en:Emirate of Tbilisi", abxaz: "az:Abxaziya çarlığı",
    sirvan: "az:Şirvanşahlar dövləti", saci: "az:Sacilər", baqrat: "en:Bagratid Armenia", derbendi: "az:Dərbənd əmirliyi", samani: "az:Samanilər dövləti",
    salari: "az:Salarilər", buveyhi: "az:Büveyhilər", seddadi: "az:Şəddadilər", revvadi: "az:Rəvvadilər", gurcu: "az:Gürcüstan çarlığı",
    selcuq: "az:Böyük Səlcuq imperiyası", rumsel: "az:Rum sultanlığı", eldeniz: "az:Eldənizlər", xarezm: "az:Xarəzmşahlar", trabzon: "en:Empire of Trebizond",
    monqol: "az:Monqol imperiyası", qizilorda: "az:Qızıl Orda", elxani: "az:Elxanilər", memluk: "az:Məmlük dövləti", coban: "az:Çobanilər",
    celairi: "az:Cəlairilər sultanlığı", teymuri: "az:Teymurilər dövləti", osmanli: "az:Osmanlı imperiyası", qaraq: "az:Qaraqoyunlular", aqq: "az:Ağqoyunlular",
    gurcular: "en:Collapse of the Kingdom of Georgia", sefevi: "az:Səfəvilər", rusiya: "az:Rusiya imperiyası", hotaki: "az:Hotakilər", efsar: "az:Əfşar imperiyası",
    quba: "az:Quba xanlığı", seki: "az:Şəki xanlığı", samaxi: "az:Şirvan xanlığı", baki: "az:Bakı xanlığı", gence: "az:Gəncə xanlığı", qarabag: "az:Qarabağ xanlığı",
    irevan: "az:İrəvan xanlığı", naxcivan: "az:Naxçıvan xanlığı", lenkeran: "az:Talış xanlığı", tebriz: "az:Təbriz xanlığı", urmiya: "az:Urmiya xanlığı",
    xoy: "az:Xoy xanlığı", erdebil: "az:Ərdəbil xanlığı", qaradag: "az:Qaradağ xanlığı", maraga: "az:Marağa xanlığı", zend: "az:Zəndlər",
    kartli: "az:Kartli-Kaxeti çarlığı", qacar: "az:Qacar dövləti", axc: "az:Azərbaycan Xalq Cümhuriyyəti", gdr: "en:Democratic Republic of Georgia",
    ermr: "az:Ermənistan Demokratik Respublikası", mubahise: "az:Qars müqaviləsi", rsfsr: "en:Russian Soviet Federative Socialist Republic",
    azssr: "az:Azərbaycan Sovet Sosialist Respublikası", gurssr: "en:Georgian Soviet Socialist Republic", ermssr: "en:Armenian Soviet Socialist Republic",
    turkiye: "az:Türkiyə", iraq: "az:İraq", suriya: "az:Suriya", iran: "az:İran", azer: "az:Azərbaycan", gurcustan: "az:Gürcüstan", ermenistan: "az:Ermənistan",
    rf: "az:Rusiya",
};
/** Açar — hadisənin ili (EVENTS-də illər təkrarlanmır). 1192: zəlzələnin ayrıca məqaləsi yoxdur. */
const EVENT_SRC = {
    "-65": "en:Caucasian campaign of Pompey", 224: "en:Battle of Hormozdgan", 642: "az:Nəhavənd döyüşü", 837: "az:Bəzz qalası", 944: "az:Rusların Xəzər yürüşləri",
    1071: "az:Malazgird döyüşü", 1121: "az:Didqori döyüşü", 1139: "az:Gəncə zəlzələsi (1139)", 1192: "az:Şirvanşahlar dövləti", 1243: "en:Battle of Köse Dağ",
    1467: "az:Səncəq döyüşü", 1473: "az:Otluqbeli döyüşü", 1500: "az:Cabanı döyüşü (1500)", 1501: "az:Şərur döyüşü", 1514: "az:Çaldıran döyüşü",
    1555: "az:Amasya sülh müqaviləsi", 1639: "az:Qəsri-Şirin sülh müqaviləsi", 1735: "az:Gəncə müqaviləsi", 1736: "az:Muğan qurultayı", 1804: "az:Gəncə qalasının işğalı",
    1813: "az:Gülüstan müqaviləsi", 1828: "az:Türkmənçay müqaviləsi", 1918: "az:Azərbaycanın İstiqlal Bəyannaməsi", 1920: "az:Aprel işğalı",
    1991: "az:Azərbaycan Respublikasının Dövlət Müstəqilliyi haqqında Konstitusiya Aktı",
};
/** «dil:məqalə» → keçid. Dünya tarixi təcrübəsi də bunu işlədir. */
export function link(ref) {
    if (!ref) return null;
    const lang = ref.slice(0, 2), title = ref.slice(3);
    return {lang, title, label: lang === "az" ? "Mənbə: Vikipediya" : "Mənbə: Vikipediya (ingiliscə)", url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`};
}
export const stateSource = id => link(STATE_SRC[id]);
export const eventSource = year => link(EVENT_SRC[year]);
