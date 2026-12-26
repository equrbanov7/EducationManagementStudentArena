// Hazır sərgi «Heykəllər muzeyi»: fotolar photos_museum.js-dədir, mətnlər exhibit_sculpture_data.js-də.
// Müəllif hüququ qorunan abidələr foto ilə deyil, simvolik rəsmlə göstərilir (exhibit_sculpture_art.js).
import {FIGURES, monument} from "./exhibit_sculpture_art.js";
import {SCULPTURES} from "./exhibit_sculpture_data.js";
import {museumWork} from "./photos.js";
import {wrapText} from "./themes.js";

export const sculptureHall = {id: "sculpture", title: "Heykəllər muzeyi", theme: "marble", unit_name: "Hazır sərgi",
    description: "Girişdə Bakının, Naxçıvanın və Əmircanın abidələri, qədim daş qoçlar, irəlidə isə Nefertiti, Nike, Davud və «Mütəfəkkir» var. Müasir abidələr rəsmlə, qədim heykəllər foto ilə göstərilir. Hər əsərin kartında nəyə baxmaq lazım olduğu yazılıb."};
const SIGN = "Simvolik rəsm: abidənin fotosu deyil, ideyasını göstərir";
export const sculptureWorks = SCULPTURES.map(row => {
    const [key, , title, , year] = row, figure = FIGURES[key];
    if (!figure) return museumWork("s", row);
    const remake = (name, years) => monument(name, years, figure, wrapText);
    return {...museumWork("s", row), src: "", thumb: "", size: [900, 1200], sign: SIGN, draw: remake(title, year), remake};
});
