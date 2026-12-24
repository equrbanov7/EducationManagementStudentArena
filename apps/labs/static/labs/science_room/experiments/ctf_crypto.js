// CTF otağı · kartın sarğısı. Tapşırıq id-ləri və adları serverdəki siyahı ilə eynidir (test yoxlayır).
import {ctfExperiment} from "../ctf/app.js";

export default ctfExperiment({
    id: "ctf_crypto", category: "crypto", title: "Kriptoqrafiya",
    goal: "Materialda gizlənmiş cavabı tapın və yoxlayın. Hər şey uydurmadır, kənar sayta sorğu getmir.",
    tasks: [
        {id: "caesar", text: "Sezarın məktubu"},
        {id: "onion", text: "Soğan qatları"},
        {id: "xor", text: "Bir baytlıq sirr"},
        {id: "vigenere", text: "Vijener və unudulmuş açar"},
        {id: "rsa", text: "Kiçik RSA"},
    ],
});
