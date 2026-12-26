// Hazır sərgi «Musiqi alətləri»: şəkillər photos_instruments.js-də, mətnlər və səs mənbələri exhibit_instruments_data.js-də; səsi listen.js oynadır.
import {INSTRUMENTS, SOUNDS} from "./exhibit_instruments_data.js";
import {INSTRUMENT_PHOTOS} from "./photos_instruments.js";
import {museumWork} from "./photos.js";

const LICENSE = {"CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/deed.az", "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0/deed.az", CC0: "https://creativecommons.org/publicdomain/zero/1.0/deed.az"};
/** Ünvan şəkillərdəki kimi bu modulun öz yerindən qurulur: statik fayllar başqa ünvandan verilsə də düz qalır. */
const soundOf = key => {
    if (!SOUNDS[key]) return null;
    const [credit, license, url, note] = SOUNDS[key];
    return {src: new URL(`./sounds/${key}.mp3`, import.meta.url).href, credit, license, licenseUrl: LICENSE[license], url, label: url.includes("freesound.org") ? "Freesound" : "Wikimedia Commons", note};
};
/** role/years: adın altındakı sətir (alətin müəllifi yoxdur). facts: kartdakı sətirlər, rəsm zalındakı «Texnika / Ölçü / Harada» əvəzinə. */
function instrument([key, wiki, title, kind, year, material, dims, width_cm, place, description, {build, players, unesco}]) {
    const photo = `i_${key}`, size = INSTRUMENT_PHOTOS[photo][3], src = new URL(`./museum/${photo}.webp`, import.meta.url).href;
    return {...museumWork("i", [key, wiki, title, kind, year, material, dims, width_cm, place, description]), size, src, thumb: src, role: kind, years: year, sound: soundOf(key),
        facts: [["Material", material], ["Quruluş", build], ["Ölçü", dims], ["Tanınmış ifaçılar", players], ["UNESCO", unesco], ["Şəkildəki alət", place]].filter(f => f[1])};
}
export const instrumentsHall = {id: "instruments", title: "Musiqi alətləri", theme: "wood", unit_name: "Hazır sərgi",
    description: "Azərbaycanın və qonşu xalqların on səkkiz aləti: muğam üçlüyündən Qobustanın səslənən daşına qədər. Alətin kartını açın və «Səsini dinlə» düyməsini basın: canlı ifadan qısa parça səslənəcək. Açıq lisenziyalı yazısı tapılmayan alətlərdə düymə yoxdur."};
export const instrumentsWorks = INSTRUMENTS.map(instrument);
