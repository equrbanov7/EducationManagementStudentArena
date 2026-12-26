// Hazır sərgi «Dünya xalqları»: son əsrlərin geyimi, maskası, saxsısı, zərgərliyi və yaşayan ənənələri. Mətnlər exhibit_cultures_data.js-də, şəkillər photos_cultures.js-dədir.
import {CULTURES} from "./exhibit_cultures_data.js";
import {museumWork} from "./photos.js";

export const culturesHall = {id: "cultures", title: "Dünya xalqları", theme: "wood", unit_name: "Hazır sərgi",
    description: "Kəlağayıdan başlayıb Yaponiya, Yava, Venesiya, Qana, Meksika və Marşall adalarına aparan yol: paltar, maska, saxsı, muncuq, kukla və dalğa xəritəsi. Hər əşyanı kimin hazırladığı, necə işləndiyi və nəyə baxmaq lazım olduğu kartında yazılıb."};
export const culturesWorks = CULTURES.map(row => ({...museumWork("u", row), region: row[10]}));
