// Hazır sərgi «Azərbaycan xalçaları»: şəkillər photos_carpet.js-dədir (Wikimedia Commons), mətnlər exhibit_carpet_data.js-də.
import {CARPETS} from "./exhibit_carpet_data.js";
import {museumWork} from "./photos.js";

export const carpetHall = {id: "carpet", title: "Azərbaycan xalçaları", theme: "heritage", unit_name: "Hazır sərgi",
    description: "Bakı, Quba, Şirvan, Gəncə, Qazax, Qarabağ və Təbriz: məktəb-məktəb xovlu xalçalar, sonra kilim, zili, vərni, sumax və şəddə. Buta, əjdaha və göl naxışlarının mənası kartlarda izah olunur. Mənşəyi mübahisəli olan xalçada bu açıq yazılıb."};
export const carpetWorks = CARPETS.map(row => ({...museumWork("c", row), region: row[0] === "paziriq" ? "world" : "az"}));
