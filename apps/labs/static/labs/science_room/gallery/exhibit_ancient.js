// Hazır sərgi «Qədim dünya»: fotolar photos_ancient.js-dədir, mətnlər exhibit_ancient_data.js-də.
import {ANCIENT} from "./exhibit_ancient_data.js";
import {museumWork} from "./photos.js";

export const ancientHall = {id: "ancient", title: "Qədim dünya", theme: "heritage", unit_name: "Hazır sərgi",
    description: "Yazı, qanun, pul, təqvim, xəritə və oyun necə yaranıb? Girişdə Qobustan və Azərbaycan arxeologiyası, irəlidə isə Mesopotamiya, Misir, Hind vadisi, Çin, Yunanıstan, Roma, Afrika və Amerika var. Mübahisəli tarixlər kartda ayrıca qeyd olunub."};
export const ancientWorks = ANCIENT.map(([region, ...row]) => ({...museumWork("q", row), region}));
