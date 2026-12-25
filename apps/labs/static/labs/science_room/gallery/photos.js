// Hazır sərgilərin portretləri: Wikimedia Commons-dan götürülmüş açıq lisenziyalı şəkillər (kəsilib, ölçüsü dəyişib).
// Şəkli dəyişmək üçün: portraits/<açar>.webp faylını əvəz edin və buradakı mənbə sətrini yeniləyin.
const COMMONS = "https://commons.wikimedia.org/wiki/File:", PD = "ictimai mülkiyyət", SA = "CC BY-SA 4.0";
const PHOTOS = {
    mehseti: ["Sultan Səncər və Məhsəti, əlyazma miniatürü, 1552", PD, "Soltan_Sanjar_surprises_his_beloved_entertaining_Mahsati_in_his_tent.jpg"],
    nizami: ["Nizami oğlu Məhəmmədə nəsihət verir, Behzada aid edilən miniatür, 1482", PD, "Nezami_(detail)_Addressing_his_Son_Mohammad._Attributed_to_Behzad,_Leyli_and_Majnun_(Nizami_Ganjavi)_1482.jpg"],
    tusi: ["İran poçt markası, ölümünün 700 illiyinə", PD, "Nasir_al-Din_Tusi.jpg"],
    nesimi: ["SSRİ poçt markasındakı təsəvvür portreti, 1973", PD, "Portrait_of_Nasimi.jpg"],
    xetai: ["Behzada aid edilən rəsm, XVI əsr", PD, "Shah_Ismail_I_Safavid,_Behzad.jpg"],
    fuzuli: ["Aşıq Çələbinin təzkirəsindən miniatür, 1568", PD, "Fuzûlî.jpg"],
    natavan: ["Fotoşəkil, XIX əsr, Əlyazmalar İnstitutu", PD, "Natavan.jpg"],
    axundzade: ["Fotoşəkil, XIX əsr, Əlyazmalar İnstitutu", PD, "Mirzə_Fətəli_Axundov.jpg"],
    zerdabi: ["Foto: Georgi Şamxarov, Bakı, 1894", PD, "Hasan_bey_Zardabi_2.jpg"],
    tagiyev: ["Fotoşəkil, XX əsrin əvvəli", PD, "Haji_Zeynalabdin_Taghiyev.jpg"],
    memmedquluzade: ["Fotoşəkil, təxminən 1920", PD, "Jalil_Mammadguluzadeh,_c._1920.jpg"],
    hacibeyli: ["Fotoşəkil, 1940-cı illər", PD, "Üzeyir_Hacıbəyov_(cropped).jpg"],
    resulzade: ["Fotoşəkil, 1950-ci illər, Dilqəm Əhməd kolleksiyası", PD, "Mahammad_Amin_Rasulzade_5.jpg"],
    xarezmi: ["Madriddəki abidə, foto: Zarateman, 2022", "CC0", "Madrid_-_Ciudad_Universitaria,_Monumento_a_Muhammad_al-Juarismi_(cropped).jpg"],
    ada: ["Dagerotip: Antuan Klode, təxminən 1843", PD, "Ada_Lovelace_daguerreotype_by_Antoine_Claudet_1843_-_cropped.png"],
    turing: ["Foto: Elliott & Fry, 1951", PD, "Alan_turing_header.jpg"],
    shannon: ["Foto: Bell laboratoriyası, təxminən 1956", PD, "C.E._Shannon._Tekniska_museet_43069_(2x3_crop).jpg"],
    hopper: ["Foto: Ceyms Devis, ABŞ Hərbi Dəniz Qüvvələri, 1984", PD, "Commodore_Grace_M._Hopper,_USN_(covered)_head_and_shoulders_crop.jpg"],
    zadeh: ["Foto: BBR100, 2005 (kəsilib)", SA, "Zadeh,_L.A._2005.jpg"],
};
const LICENSE = {[SA]: "https://creativecommons.org/licenses/by-sa/4.0/deed.az", CC0: "https://creativecommons.org/publicdomain/zero/1.0/deed.az"};
const loaded = new Map(), waiting = new Map();

export const photoKeys = Object.keys(PHOTOS);
export const photoOf = key => loaded.get(key) || null;
/** Şəklin mənbəyi: mətn, lisenziya və Commons səhifəsi. */
export function creditOf(key) {
    const row = PHOTOS[key];
    return row ? {text: row[0], license: row[1], licenseUrl: LICENSE[row[1]] || "", url: COMMONS + encodeURIComponent(row[2])} : null;
}
function load(key) {
    if (!waiting.has(key)) waiting.set(key, new Promise(done => {
        const image = new Image();
        image.onload = () => { loaded.set(key, image); done(); };
        image.onerror = () => { waiting.delete(key); done(); };
        image.src = new URL(`./portraits/${key}.webp`, import.meta.url).href;
    }));
    return waiting.get(key);
}
/** Zal açılmazdan əvvəl şəkilləri gətirir; ləngisə, gözləmir — lövhə simvolla çəkilir. */
export function loadPhotos(works, limit = 5000) {
    const keys = works.map(w => w.photo).filter(key => key && !loaded.has(key));
    return keys.length ? Promise.race([Promise.all(keys.map(load)), new Promise(done => { setTimeout(done, limit); })]) : Promise.resolve();
}
