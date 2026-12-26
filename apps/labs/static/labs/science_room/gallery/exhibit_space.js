// Hazır sərgi «Kosmos zalı»: şəkillər photos_space.js-dədir (NASA, ESA, JAXA və Wikimedia Commons), mətnlər exhibit_space_data.js-də.
import {SPACE} from "./exhibit_space_data.js";
import {museumWork} from "./photos.js";

export const spaceHall = {id: "space", title: "Kosmos zalı", theme: "night", unit_name: "Hazır sərgi",
    description: "Girişdə Şamaxı və Marağa rəsədxanaları ilə Azərbaycanın ilk peyki durur. Sonra ilk peykdən Aya qədər olan yol, Günəş və səkkiz planet, Avropa, Yaponiya, Çin və Hindistan zondları, marsoxodlar, stansiyalar və teleskop kadrları gəlir. Rəngi şərti olan şəklin kartında bu yazılıb."};
export const spaceWorks = SPACE.map(([region, row]) => ({...museumWork("k", row), region}));
