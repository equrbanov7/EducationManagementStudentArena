// Kod otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {codeExperiment} from "../codelab/app.js";

export default codeExperiment({
    id: "code_start", set: "start", title: "Kod: ilk addımlar",
    goal: "Kodu yazın, «İşlət» ilə sınayın, «Yoxla» ilə bütün testlərdən keçirin.",
    tasks: [
        {id: "salam", text: "Adla salamlama"},
        {id: "cem", text: "İki ədədin cəmi"},
        {id: "cut_tek", text: "Cüt, yoxsa tək"},
        {id: "boyuk", text: "Üç ədədin ən böyüyü"},
        {id: "cem_n", text: "1-dən n-ə qədər cəm"},
        {id: "vurma", text: "Vurma cədvəli"},
    ],
});
