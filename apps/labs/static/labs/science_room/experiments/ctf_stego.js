// CTF otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {ctfExperiment} from "../ctf/app.js";

export default ctfExperiment({
    id: "ctf_stego", category: "stego", title: "Steqanoqrafiya",
    goal: "Materialda gizlənmiş cavabı tapın və yoxlayın. Hər şey uydurmadır, kənar sayta sorğu getmir.",
    tasks: [
        {id: "meta", text: "Şəklin arxa üzü"},
        {id: "bits", text: "Günbatımının son biti"},
        {id: "invisible", text: "Boş görünən yer"},
    ],
});
