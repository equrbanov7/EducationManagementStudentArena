// Hazır sərgilərin portretləri: Wikimedia Commons-dan götürülmüş açıq lisenziyalı şəkillər (kəsilib, ölçüsü dəyişib).
// Şəkli dəyişmək üçün: portraits/<açar>.webp faylını əvəz edin və buradakı mənbə sətrini yeniləyin.
import {FIGURE_PHOTOS} from "./photos_figures.js";
import {MUSEUM_PHOTOS as ART_PHOTOS} from "./photos_museum.js";
import {CARPET_PHOTOS} from "./photos_carpet.js";
import {CULTURES_PHOTOS} from "./photos_cultures.js";
import {INVENTION_PHOTOS} from "./photos_inventions.js";
import {ANCIENT_PHOTOS} from "./photos_ancient.js";
import {NATURE_PHOTOS} from "./photos_nature.js";
import {INSTRUMENT_PHOTOS} from "./photos_instruments.js";
import {ARCHITECTURE_PHOTOS} from "./photos_architecture.js";
import {WONDER_PHOTOS} from "./photos_wonders.js";
import {SPACE_PHOTOS} from "./photos_space.js";

// Muzey zallarının hər birinin öz şəkil siyahısı var. (ALL_MUSEUM)
const MUSEUM_PHOTOS = {...ART_PHOTOS, ...CARPET_PHOTOS, ...CULTURES_PHOTOS, ...INVENTION_PHOTOS, ...ANCIENT_PHOTOS, ...NATURE_PHOTOS, ...INSTRUMENT_PHOTOS, ...ARCHITECTURE_PHOTOS, ...WONDER_PHOTOS, ...SPACE_PHOTOS};

const COMMONS = "https://commons.wikimedia.org/wiki/File:", PD = "ictimai mülkiyyət", SA = "CC BY-SA 4.0", SA3 = "CC BY-SA 3.0", BY = "CC BY 4.0", BY3 = "CC BY 3.0", BY25 = "CC BY 2.5";
// Universitetin şəhidləri: portretlər Qərbi Kaspi Universitetinin hazırladığı xatirə plakatlarından kəsilib; keçid universitetin öz səhifəsinədir.
const WCU = "https://wcu.edu.az/az/page/our-heroes-of-the-patriotic-war", OWN = "universitetin öz materialı", POSTER = "Qərbi Kaspi Universitetinin xatirə plakatından";
const PHOTOS = {
    ...FIGURE_PHOTOS,
    wcuroyad: [POSTER, OWN, WCU], wcualirza: [POSTER, OWN, WCU], wcupervin: [POSTER, OWN, WCU], wcuilkin: [POSTER, OWN, WCU], wcucelal: [POSTER, OWN, WCU],
    mehseti: ["Sultan Səncər və Məhsəti, əlyazma miniatürü, 1552", PD, "Soltan_Sanjar_surprises_his_beloved_entertaining_Mahsati_in_his_tent.jpg"],
    nizami: ["Nizami oğlu Məhəmmədə nəsihət verir, Behzada aid edilən miniatür, 1482", PD, "Nezami_(detail)_Addressing_his_Son_Mohammad._Attributed_to_Behzad,_Leyli_and_Majnun_(Nizami_Ganjavi)_1482.jpg"],
    tusi: ["İran poçt markası, ölümünün 700 illiyinə", PD, "Nasir_al-Din_Tusi.jpg"],
    nesimi: ["SSRİ poçt markasındakı təsəvvür portreti, 1973", PD, "Portrait_of_Nasimi.jpg"],
    xetai: ["Behzada aid edilən rəsm, XVI əsr", PD, "Shah_Ismail_I_Safavid,_Behzad.jpg"],
    fuzuli: ["Aşıq Çələbinin təzkirəsindən miniatür, 1568", PD, "Fuzûlî.jpg"],
    natavan: ["Fotoşəkil, XIX əsr, Əlyazmalar İnstitutu", PD, "Natavan.jpg"],
    axundzade: ["Fotoşəkil, XIX əsr, Əlyazmalar İnstitutu", PD, "Mirzə_Fətəli_Axundov.jpg"],
    zerdabi: ["Georgi Şamxarov, Bakı, 1894", PD, "Hasan_bey_Zardabi_2.jpg"],
    tagiyev: ["Fotoşəkil, XX əsrin əvvəli", PD, "Haji_Zeynalabdin_Taghiyev.jpg"],
    memmedquluzade: ["Fotoşəkil, təxminən 1920", PD, "Jalil_Mammadguluzadeh,_c._1920.jpg"],
    hacibeyli: ["Fotoşəkil, 1940-cı illər", PD, "Üzeyir_Hacıbəyov_(cropped).jpg"],
    resulzade: ["Fotoşəkil, 1950-ci illər, Dilqəm Əhməd kolleksiyası", PD, "Mahammad_Amin_Rasulzade_5.jpg"],
    xarezmi: ["Madriddəki abidə, foto: Zarateman, 2022", "CC0", "Madrid_-_Ciudad_Universitaria,_Monumento_a_Muhammad_al-Juarismi_(cropped).jpg"],
    ada: ["Dagerotip: Antuan Klode, təxminən 1843", PD, "Ada_Lovelace_daguerreotype_by_Antoine_Claudet_1843_-_cropped.png"],
    turing: ["Elliott & Fry, 1951", PD, "Alan_turing_header.jpg"],
    shannon: ["Bell laboratoriyası, təxminən 1956", PD, "C.E._Shannon._Tekniska_museet_43069_(2x3_crop).jpg"],
    hopper: ["Ceyms Devis, ABŞ Hərbi Dəniz Qüvvələri, 1984", PD, "Commodore_Grace_M._Hopper,_USN_(covered)_head_and_shoulders_crop.jpg"],
    zadeh: ["BBR100, 2005 (kəsilib)", SA, "Zadeh,_L.A._2005.jpg"],
    heydar: ["Azərbaycan Respublikası Prezidentinin Mətbuat Xidməti (kəsilib)", BY, "Heydar_Aliyev_(crop).jpg"],
    ilham: ["Azərbaycan Respublikası Prezidentinin Mətbuat Xidməti, dekabr 2025 (kəsilib)", BY, "Ilham_Aliyev,_December_2025_(cropped).jpg"],
    // «Şəhidlər və Milli Qəhrəmanlar» zalı: abidə, lövhə və məzar şəkilləri.
    albert: ["Qırmızı Qəsəbədəki xatirə lövhəsi, foto: Aykhan Zayedzadeh, 2025 (kəsilib)", BY, "Qırmızı_Qəsəbə_in_November_2025_(86506).jpg"],
    bagirov: ["Ağdamdakı məzarı, foto: UzeyirMikayil, 2025 (kəsilib)", BY, "Allahverdi_Bağırov.jpg"],
    polad: ["Sumqayıt, 28 nömrəli məktəbdəki büstü, foto: TarPas, 2021 (kəsilib)", SA, "Sumqayıt,_28_nömrəli_məktəb,_Polad_Həşimovun_büstü.jpg"],
    xiyaban: ["Urek Meniashvili, 2013 (kəsilib)", SA3, "Martyrs'_Lane_common_view.JPG"],
    yanvar: ["20 Yanvar abidəsi, foto: Rəcəb Həsənbəyov, 2020 (kəsilib)", SA, "20_yanvar_abidəsi.jpg"],
    xocali: ["Haaqadakı Xocalı abidəsi, foto: Mursel, 2012 (kəsilib)", "CC0", "Khojaly_Genocide_memorial_3.JPG"],
    zefer: ["Bakı, Bülbül prospekti, 10 noyabr 2020, foto: Toghrul Rahimli (kəsilib)", SA, "Azerbaijani_people_celebrating_victory_in_Karabakh._Bulbul_avenue2.jpg"],
};
const LICENSE = {
    "CC BY-SA 3.0 IGO": "https://creativecommons.org/licenses/by-sa/3.0/igo/",
    [SA]: "https://creativecommons.org/licenses/by-sa/4.0/deed.az", [SA3]: "https://creativecommons.org/licenses/by-sa/3.0/deed.az",
    [BY]: "https://creativecommons.org/licenses/by/4.0/deed.az", [BY3]: "https://creativecommons.org/licenses/by/3.0/", [BY25]: "https://creativecommons.org/licenses/by/2.5/", CC0: "https://creativecommons.org/publicdomain/zero/1.0/deed.az",
};
/** az.wikipedia məqaləsi; «en:» ilə başlayan ad ingiliscə səhifədir. */
export function wikiUrl(name) {
    const [, lang, title] = String(name).match(/^(?:(en):)?(.+)$/);
    return `https://${lang || "az"}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
}
const loaded = new Map(), waiting = new Map(), replaced = new Map();   // replaced: «Materiallar»dan gələn əsas şəkil

export const photoKeys = Object.keys(PHOTOS);
const rowOf = key => PHOTOS[key] || MUSEUM_PHOTOS[key];
/** «Materiallar»dan təsdiqlənmiş əsas şəkil qoyulubmu. */
export const isReplaced = key => replaced.has(key);
/** Əsər kətanda çəkilir (true), yoxsa hazır şəkil faylı birbaşa göstərilir. */
export const drawn = work => Boolean(work.draw) && !(work.src && !isReplaced(work.photo));
const museumUrl = key => new URL(`./museum/${key}.webp`, import.meta.url).href;
/** Muzey zalının əsəri. row: [açar, məqalə, ad, müəllif, il, texnika, ölçü, divardakı eni, harada, izah]. `draw` yalnız şəkil dəyişəndə və nüsxə çıxaranda işləyir. */
export function museumWork(prefix, [key, wiki, title, author, year, technique, dims, width_cm, place, description]) {
    const photo = `${prefix}_${key}`, size = MUSEUM_PHOTOS[photo]?.[3], src = size ? museumUrl(photo) : "";
    const draw = (g, w, h) => {
        g.fillStyle = "#efeae0"; g.fillRect(0, 0, w, h);
        const image = photoOf(photo); if (!image) return;
        const k = Math.min(w / image.width, h / image.height), iw = image.width * k, ih = image.height * k; g.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
    };
    return {key, wiki, title, author, year, technique, dims, width_cm, place, description, photo, size, src, thumb: src, draw, remake: () => draw};
}
export const photoOf = key => replaced.get(key)?.image || loaded.get(key) || null;
/** Hansı şəkil göstərilir (kətan keşi üçün); şəkil yoxdursa boş sətir. */
export const photoVersion = key => replaced.get(key)?.id || (loaded.has(key) ? "foto" : "");
/** Şəklin mənbəyi: mətn, lisenziya və mənbə səhifəsi (Commons və ya universitetin səhifəsi) (yüklənmiş şəkildə yalnız mətn). */
export function creditOf(key) {
    const own = replaced.get(key), row = rowOf(key);
    if (own) return own.source ? {text: own.source, license: "", licenseUrl: "", url: ""} : null;
    if (row?.[2] === WCU) return {text: row[0], license: row[1], licenseUrl: "", url: WCU, label: "universitetin səhifəsi"};
    if (/^https:/.test(row?.[2])) return {text: row[0], license: row[1], licenseUrl: LICENSE[row[1]] || "", url: row[2], label: "muzeyin səhifəsi"};
    return row ? {text: row[0], license: row[1], licenseUrl: LICENSE[row[1]] || "", url: COMMONS + encodeURIComponent(row[2]), label: "Wikimedia Commons"} : null;
}
/** Şəkli çərçivəni dolduracaq qədər kəsib çəkir (üz yuxarıda qalsın deyə artıq hissə əsasən altdan gedir). */
export function drawCover(g, image, x, y, w, h) {
    const k = Math.max(w / image.width, h / image.height), sw = w / k, sh = h / k;
    g.drawImage(image, (image.width - sw) / 2, (image.height - sh) * 0.25, sw, sh, x, y, w, h);
}
const fetchImage = url => new Promise(done => { const image = new Image(); image.onload = () => done(image); image.onerror = () => done(null); image.src = url; });
function load(key) {
    if (!waiting.has(key)) waiting.set(key, fetchImage(PHOTOS[key] ? new URL(`./portraits/${key}.webp`, import.meta.url).href : museumUrl(key)).then(image => { if (image) loaded.set(key, image); else waiting.delete(key); }));
    return waiting.get(key);
}
const capped = (jobs, limit) => (jobs.length ? Promise.race([Promise.all(jobs), new Promise(done => { setTimeout(done, limit); })]) : Promise.resolve());
/** Zal açılmazdan əvvəl şəkilləri gətirir; ləngisə, gözləmir — lövhə simvolla çəkilir. */
export function loadPhotos(works, limit = 5000) {
    return capped(works.map(w => w.photo).filter(key => rowOf(key) && !loaded.has(key)).map(load), limit);
}
/** Təsdiqlənmiş əsas şəkilləri lövhələrə qoyur: [{key, id, url, source}]. Siyahıda olmayan lövhə öz şəklinə qayıdır. */
export function replacePhotos(keys, rows, limit = 6000) {
    const wanted = new Map(rows.map(row => [row.key, row]));
    keys.forEach(key => { if (replaced.has(key) && replaced.get(key).id !== wanted.get(key)?.id) replaced.delete(key); });
    return capped([...wanted.values()].filter(row => !replaced.has(row.key)).map(row => fetchImage(row.url).then(image => { if (image) replaced.set(row.key, {...row, image}); })), limit);
}
