// CTF otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {ctfExperiment} from "../ctf/app.js";

export default ctfExperiment({
    id: "ctf_logic", category: "logic", title: "Məntiq",
    goal: "Materialda gizlənmiş cavabı tapın və yoxlayın. Hər şey uydurmadır, kənar sayta sorğu getmir.",
    tasks: [
        {id: "lamps", text: "Səkkiz lampa"},
        {id: "safe", text: "Seyfin kodu"},
        {id: "switches", text: "On açar"},
    ],
});
