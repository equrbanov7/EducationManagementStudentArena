// Hazır sərgi «Məşhur tablolar»: şəkillər photos_museum.js-dədir (Wikimedia Commons), mətnlər exhibit_painting_data.js-də.
import {PAINTINGS} from "./exhibit_painting_data.js";
import {museumWork} from "./photos.js";

export const paintingHall = {id: "painting", title: "Məşhur tablolar", theme: "museum", unit_name: "Hazır sərgi",
    description: "Təbriz miniatürlərindən Klimtin «Öpüş»ünə qədər dörd yüz ildən artıq rəsm tarixi. Əvvəldə Azərbaycan ustaları, sonra dünya muzeylərinin ən tanınmış əsərləri asılıb. Hər tabloya yaxınlaşın: kartda nəyə diqqət etmək lazım olduğu yazılıb."};
export const paintingWorks = PAINTINGS.map(row => museumWork("p", row));
