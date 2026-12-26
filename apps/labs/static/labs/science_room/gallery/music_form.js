// Zalın musiqisi: «Yeni zal» və «Zalı redaktə et» formalarının bölməsi, hazır zal üçün ayrıca pəncərə.
import {el} from "../shared/dom.js";

export const MUSIC_MB = 15;
const TYPES = /\.(mp3|m4a|ogg)$/i;
const nice = name => name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 120);

/** Seçilmiş faylın problemi (yoxdursa ""): server də eyni qaydanı yoxlayır. */
export function fileProblem(file) {
    if (!TYPES.test(file.name)) return "Musiqi MP3, M4A və ya OGG formatında olmalıdır.";
    return file.size > MUSIC_MB * 1024 * 1024 ? `Musiqinin həcmi ${MUSIC_MB} MB-dan çox olmamalıdır.` : "";
}

/**
 * music — indiki musiqi ({title, source}) və ya null. change() → null (dəyişiklik yoxdur), {remove: true}
 * və ya {title, source, file?}; fayl var, ad yoxdursa xəta atır. free() — önizləmə ünvanını buraxır.
 */
export function musicField(music, url = "") {
    let file = null, preview = "", removed = false;
    const title = el("input", {value: music?.title || "", maxLength: 120, placeholder: "Məsələn: Bayatı-Şiraz"});
    const source = el("input", {value: music?.source || "", maxLength: 120, placeholder: "İfaçı və ya icazənin mənbəyi"});
    const player = el("audio.gx-player", {controls: true, preload: "none", hidden: !music});
    if (music) player.src = url;
    const wrong = el("p.gx-error", {role: "alert"}), hint = el("b", {}, music ? "Musiqini dəyişmək üçün basın" : "Musiqi faylını bura atın və ya seçin");
    const input = el("input", {type: "file", accept: ".mp3,.m4a,.ogg,audio/mpeg,audio/mp4,audio/ogg", "aria-label": "Zalın musiqisi", onchange: () => take(input.files[0])});
    const drop = el("label.gx-drop.is-small", {
        ondragover: e => { e.preventDefault(); drop.classList.add("is-over"); }, ondragleave: () => drop.classList.remove("is-over"),
        ondrop: e => { e.preventDefault(); drop.classList.remove("is-over"); take(e.dataTransfer.files[0]); },
    }, input, el("span", {}, hint, el("small", {}, `MP3, M4A, OGG, ən çoxu ${MUSIC_MB} MB`)));
    const more = el("div.gx-two", {hidden: !music}, el("label.gx-field", {}, el("span", {}, "Musiqinin adı"), title), el("label.gx-field", {}, el("span", {}, "İfaçı / mənbə"), source));
    const off = el("button.gx-link", {hidden: !music, onclick: () => { removed = !!music; file = null; input.value = ""; title.value = source.value = ""; show(false); hint.textContent = "Musiqi faylını bura atın və ya seçin"; }}, "Musiqini sil");
    const free = () => { if (preview) URL.revokeObjectURL(preview); preview = ""; };
    function show(on) { player.pause?.(); player.hidden = more.hidden = off.hidden = !on; }
    function take(next) {
        if (!next) return;
        wrong.textContent = fileProblem(next);
        if (wrong.textContent) return;
        free(); file = next; removed = false;
        player.src = preview = URL.createObjectURL(next); show(true);
        if (!title.value || title.value === music?.title) { title.value = nice(next.name); if (music) source.value = ""; }
        hint.textContent = "Başqa musiqi seçmək üçün basın";
    }
    return {
        node: el("div.gx-field", {}, el("span", {}, "Zalın musiqisi (istəyə bağlı)"), drop, wrong, player, more, off,
            el("small", {}, "Ziyarətçi «Musiqi» düyməsini açanda səslənir. Yalnız istifadəsinə icazəniz olan yazını yükləyin.")),
        change() {
            if (removed) return {remove: true};
            const next = {title: title.value.trim(), source: source.value.trim()};
            if (!file && (!music || (next.title === music.title && next.source === music.source))) return null;
            if (!next.title) { title.focus(); throw new Error("Musiqinin adını yazın."); }
            return file ? {...next, file} : next;
        },
        free,
    };
}
