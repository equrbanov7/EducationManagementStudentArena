// Hazır sərgi «Dünyanı dəyişən ixtiralar»: şəkillər photos_inventions.js-də (Wikimedia Commons, açıq lisenziya), mətnlər exhibit_inventions_data.js-dədir.
import {INVENTIONS} from "./exhibit_inventions_data.js";
import {museumWork} from "./photos.js";

export const inventionsHall = {id: "inventions", title: "Dünyanı dəyişən ixtiralar", theme: "brick", unit_name: "Hazır sərgi",
    description: "Girişdə Bakının neft tarixi, sonra Çinin kağızı və kompası, İslam dünyasının üstürlabı, Avropanın buxar maşını, Amerikanın təyyarəsi, Yaponiyanın sürət qatarı. Çox ixtiranın bir müəllifi yoxdur: mübahisəni və şəkildəkinin orijinal, yoxsa nüsxə olduğunu hər əsərin kartı deyir."};
export const inventionsWorks = INVENTIONS.map(row => ({...museumWork("x", row), region: row[10]}));
