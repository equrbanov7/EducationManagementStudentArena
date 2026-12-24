// CTF otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {ctfExperiment} from "../ctf/app.js";

export default ctfExperiment({
    id: "ctf_web", category: "web", title: "Veb təhlükəsizlik",
    goal: "Materialda gizlənmiş cavabı tapın və yoxlayın. Hər şey uydurmadır, kənar sayta sorğu getmir.",
    tasks: [
        {id: "robots", text: "Robotlara demə"},
        {id: "idor", text: "Qonşunun arayışı"},
        {id: "cookie", text: "Mən adminəm, inan"},
        {id: "sqli", text: "Dırnaq işarəsi"},
    ],
});
