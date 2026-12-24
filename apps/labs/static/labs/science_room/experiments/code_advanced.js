// Kod otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {codeExperiment} from "../codelab/app.js";

export default codeExperiment({
    id: "code_advanced", set: "advanced", title: "Kod: alqoritmlər",
    goal: "Kodu yazın, «İşlət» ilə sınayın, «Yoxla» ilə bütün testlərdən keçirin.",
    tasks: [
        {id: "moterize", text: "Mötərizələr düzgündürmü"},
        {id: "sezar", text: "Sezar şifrini aç"},
        {id: "qepik", text: "Ən az sikkə"},
        {id: "artan", text: "Ən uzun artan ardıcıllıq"},
        {id: "labirint", text: "Labirintdən çıxış"},
    ],
});
