// Hazır sərgi «Təbiət tarixi»: şəkillər photos_nature.js-dədir (Wikimedia Commons), mətnlər exhibit_nature_data.js-də.
import {NATURE} from "./exhibit_nature_data.js";
import {museumWork} from "./photos.js";

export const natureHall = {id: "nature", title: "Təbiət tarixi", theme: "wood", unit_name: "Hazır sərgi",
    description: "Zal Günəş sistemi yaranan vaxtdan bu günə qədər gedir: Namibiya meteoriti, ilk iri canlılar, bütün qitələrdən dinozavrlar, insanın əcdadları, buz dövrünün heyvanları və bu gün qorunmalı olan növlər. Azərbaycandan Azıx çənəsi, Binəqədi kərgədanı, palçıq vulkanı və Xəzər suitisi var. Surət göstərilən yerdə kartda bu yazılıb."};
export const natureWorks = NATURE.map(([region, row]) => ({...museumWork("n", row), region}));
