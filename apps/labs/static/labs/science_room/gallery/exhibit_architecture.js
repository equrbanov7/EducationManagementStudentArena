// Hazır sərgi «Azərbaycan memarlığı»: fotolar photos_architecture.js-dədir (Wikimedia Commons), mətnlər exhibit_architecture_data.js-də.
// Müəllif hüququ qorunan binalar foto ilə deyil, simvolik çertyojla göstərilir (exhibit_architecture_art.js).
import {BUILDINGS, blueprint} from "./exhibit_architecture_art.js";
import {MONUMENTS} from "./exhibit_architecture_data.js";
import {museumWork} from "./photos.js";
import {wrapText} from "./themes.js";

export const architectureHall = {id: "architecture", title: "Azərbaycan memarlığı", theme: "heritage", unit_name: "Hazır sərgi",
    description: "Alban məbədlərindən Alov qüllələrinə qədər min beş yüz ildən artıq yol. Naxçıvan türbələri, Abşeron qalaları, Şuşa, Gəncə, Şəki və neft dövrünün Bakısı dövr sırası ilə düzülüb. Hər abidənin kartında nəyə diqqət etmək lazım olduğu yazılıb; tarixi mübahisəli olan yerdə bu da qeyd edilib."};
const SIGN = "Simvolik çertyoj: binanın fotosu və ya layihəsi deyil, ideyasını göstərir";
export const architectureWorks = MONUMENTS.map(([key, wiki, title, author, year, technique, dims, width_cm, site, unesco, description]) => {
    const work = {...museumWork("a", [key, wiki, title, author, year, technique, dims, width_cm, [site, unesco].filter(Boolean).join(". "), description]), site, unesco}, building = BUILDINGS[key];
    if (!building) return work;
    const remake = (name, years) => blueprint(name, years, building, wrapText);
    return {...work, src: "", thumb: "", size: [1200, 900], sign: SIGN, draw: remake(title, year), remake};
});
