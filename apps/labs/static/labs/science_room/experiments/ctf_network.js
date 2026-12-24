// CTF otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {ctfExperiment} from "../ctf/app.js";

export default ctfExperiment({
    id: "ctf_network", category: "network", title: "Şəbəkə paketləri",
    goal: "Materialda gizlənmiş cavabı tapın və yoxlayın. Hər şey uydurmadır, kənar sayta sorğu getmir.",
    tasks: [
        {id: "http", text: "Kilidsiz qapı"},
        {id: "scan", text: "Qapıları döyən kim"},
        {id: "dnsleak", text: "DNS-in pıçıltısı"},
    ],
});
