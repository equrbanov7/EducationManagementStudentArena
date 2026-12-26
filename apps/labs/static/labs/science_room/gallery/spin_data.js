// «3D bax» üçün heykəl skanları. Fayl: models/<açar>.bin, açar heykəlin exhibit_sculpture_data.js-dəki açarıdır.
// Mənbələr Wikimedia Commons-dakı STL fayllarıdır; üçbucaqların sayı azaldılıb. Çevirmə skripti və tam mənbə siyahısı: EMSArena-data/muzey-2026-12-26 (model-skript, model-menbeler.json).
const COMMONS = "https://commons.wikimedia.org/wiki/File:";
const SMK = "Danimarka Milli Qalereyası (SMK)", STW = "Scan the World", PD = "ictimai mülkiyyət", SA = "CC BY-SA 4.0";
const CAST = "Skan Kopenhagendəki gips nüsxədən çıxarılıb.";
export const LICENSE_URL = {[SA]: "https://creativecommons.org/licenses/by-sa/4.0/deed.az", [PD]: "https://creativecommons.org/publicdomain/mark/1.0/deed.az"};

// tone: ilk açılan material; file: Commons-dakı faylın adı
export const MODELS = {
    discobolus: {tone: "marble", author: SMK, license: PD, file: "Ubekendt,_Diskoskasteren,_rekonstrueret_med_torso_i_Vatikanet,_og_hoved_i_Museo_Nazionale_Romano,_,_KAS1074,_Statens_Museum_for_Kunst,_3D_model.stl",
        note: `${CAST} Gövdə Vatikandakı, baş isə Roma Milli Muzeyindəki mərmər nüsxəyə görədir.`},
    milo: {tone: "marble", author: SMK, license: PD, file: "Ubekendt,_Stående_kvinde,_Afrodite_fra_Melos_Venus_fra_Milo,_,_KAS434,_Statens_Museum_for_Kunst,_3D_model.stl", note: CAST},
    laocoon: {tone: "marble", author: SMK, license: PD, file: "Ubekendt,_Laokoon_og_hans_to_sønner_dræbes_af_slanger,_,_KAS385,_Statens_Museum_for_Kunst,_3D_model.stl",
        note: `${CAST} Atanın sağ qolu burada köhnə bərpadakı kimi yuxarı uzanıb, Vatikandakı heykəldə isə bükülüdür.`},
    aurelius: {tone: "bronze", author: SMK, license: PD, file: "Ubekendt,_Marcus_Aurelius_fra_rytterstatuen_på_Capitol,_,_KAS1133-1,_Statens_Museum_for_Kunst,_3D_model.stl",
        note: `${CAST} Bu, atlı heykəlin yalnız baş hissəsidir.`},
    wolf: {tone: "bronze", author: SMK, license: PD, file: "Ubekendt,_Ulvinde,_,_KAS837,_Statens_Museum_for_Kunst,_3D_model.stl", note: `${CAST} Bu nüsxədə əkiz uşaqlar yoxdur, yalnız qurd var.`},
    pieta: {tone: "marble", author: SMK, license: PD, file: "Michelangelo_Buonarroti,_Maria_med_den_døde_Jesus,_Peterskirkepietà,_,_KAS115,_Statens_Museum_for_Kunst,_3D_model.stl", note: CAST},
    david: {tone: "marble", author: STW, license: SA, file: "David_(Michelangelo).stl", note: "Skan foto ölçmə və işıq skaneri ilə hazırlanıb."},
    thinker: {tone: "bronze", author: STW, license: SA, file: "Scan_the_World_-_The_Thinker_(Auguste_Rodin).stl", note: ""},
};

/** Əsərin 3D modeli: {key, src, page, licenseUrl, …} və ya null. Yalnız hazır «Heykəllər muzeyi»nin əsərləri («s_<açar>» şəkli) tanınır. */
export function modelOf(work) {
    const key = /^s_([a-z]+)$/.exec(work?.photo || "")?.[1];
    if (!key || !Object.hasOwn(MODELS, key)) return null;
    const row = MODELS[key];
    return {...row, key, src: new URL(`./models/${key}.bin`, import.meta.url).href, page: COMMONS + encodeURIComponent(row.file), licenseUrl: LICENSE_URL[row.license]};
}
