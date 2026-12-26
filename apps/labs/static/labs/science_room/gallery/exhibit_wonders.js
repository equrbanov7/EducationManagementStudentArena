// Hazır sərgi «Dünyanın möcüzələri»: fotolar photos_wonders.js-dədir, mətnlər exhibit_wonders_data.js-də.
import {WONDERS} from "./exhibit_wonders_data.js";
import {museumWork} from "./photos.js";

export const wondersHall = {id: "wonders", title: "Dünyanın möcüzələri", theme: "marble", unit_name: "Hazır sərgi", region: "world",
    description: "Gizədən Paris qülləsinə, Maçu-Pikçudan Mikroneziyanın daş adacıqlarına qədər insan əlinin böyük işləri, sonda isə təbiətin öz möcüzələri. İtmiş Babil bağları və İsgəndəriyyə mayakı köhnə rəsmlərlə göstərilir, bu, müəlliflərin təsəvvürüdür. Hər əsərin kartında nəyə baxmaq lazım olduğu yazılıb."};
export const wondersWorks = WONDERS.map(row => ({...museumWork("w", row), region: "world"}));
