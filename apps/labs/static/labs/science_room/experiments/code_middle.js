// Kod otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {codeExperiment} from "../codelab/app.js";

export default codeExperiment({
    id: "code_middle", set: "middle", title: "Kod: sətirlər və siyahılar",
    goal: "Kodu yazın, «İşlət» ilə sınayın, «Yoxla» ilə bütün testlərdən keçirin.",
    tasks: [
        {id: "fizzbuzz", text: "FizzBuzz"},
        {id: "palindrom", text: "Palindrom"},
        {id: "sait", text: "Saitləri say"},
        {id: "sade", text: "Sadə ədəd"},
        {id: "sirala", text: "Ədədləri sırala"},
        {id: "tez_soz", text: "Ən çox təkrarlanan söz"},
    ],
});
