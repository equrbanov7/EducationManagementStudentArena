// CTF otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {ctfExperiment} from "../ctf/app.js";

export default ctfExperiment({
    id: "ctf_reverse", category: "reverse", title: "Tərs mühəndislik",
    goal: "Materialda gizlənmiş cavabı tapın və yoxlayın. Hər şey uydurmadır, kənar sayta sorğu getmir.",
    tasks: [
        {id: "check", text: "Parol kodun içindədir"},
        {id: "license", text: "Lisenziya açarı"},
        {id: "machine", text: "Kiçik maşın"},
    ],
});
