// CTF otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {ctfExperiment} from "../ctf/app.js";

export default ctfExperiment({
    id: "ctf_forensics", category: "forensics", title: "Rəqəmsal ekspertiza",
    goal: "Materialda gizlənmiş cavabı tapın və yoxlayın. Hər şey uydurmadır, kənar sayta sorğu getmir.",
    tasks: [
        {id: "signature", text: "Adsız fayl"},
        {id: "log", text: "Gecə növbəsinin jurnalı"},
        {id: "carve", text: "Şəklin quyruğu"},
    ],
});
