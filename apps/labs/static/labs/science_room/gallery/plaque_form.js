// Lövhə forması: yeni lövhə və hazır lövhənin düzəlişi — şəkil, ad, illər, haqqında, mənbə, yer.
import {el} from "../shared/dom.js";
import {APPROVERS, button, field, placePicker, sheet} from "../materials/ui.js";
import {spots} from "./plaques.js";

function photoField(url) {
    let file = null, preview = "";
    const image = el("img", {alt: "", hidden: !url}), hint = el("b", {}, url ? "Şəkli dəyişmək üçün basın və ya yenisini bura atın" : "Şəkli bura atın və ya seçin");
    if (url) image.src = url;
    const input = el("input", {type: "file", accept: "image/jpeg,image/png,image/webp", "aria-label": "Lövhənin şəkli", onchange: () => take(input.files[0])}), wrong = el("p.mt-error", {role: "alert"});
    const drop = el("label.mt-drop.gx-plaque-drop", {
        ondragover: e => { e.preventDefault(); drop.classList.add("is-over"); }, ondragleave: () => drop.classList.remove("is-over"),
        ondrop: e => { e.preventDefault(); drop.classList.remove("is-over"); take(e.dataTransfer.files[0]); },
    }, input, image, hint, el("small", {}, "JPG, PNG, WEBP. Böyük foto avtomatik kiçildilir. Şəkilsiz lövhə zalın öz naxışı ilə çəkilir."));
    const free = () => { if (preview) URL.revokeObjectURL(preview); preview = ""; };
    function take(next) {
        if (!next) return;
        if (!/^image\/(jpeg|png|webp)$/.test(next.type)) { wrong.textContent = "Şəkil JPG, PNG və ya WEBP formatında olmalıdır."; return; }
        free(); file = next; wrong.textContent = "";
        image.src = preview = URL.createObjectURL(next); image.hidden = false; hint.textContent = "Başqa şəkil seçmək üçün basın";
    }
    return {node: el("div.mt-fields", {}, drop, wrong), free, get file() { return file; }};
}

/**
 * `value`: {title, years, role, body, source, after}; `places`: yer seçimi olacaqsa zalın lövhələri.
 * `onSave(data, file)` serverə yazır; `onReset` varsa, lövhəni ilkin halına qaytarır.
 */
export function plaqueForm(root, {heading, value = {}, photo = "", hall, works = null, approver, note = "", onSave, onReset}) {
    const picture = photoField(photo), {body, close} = sheet(root, heading, {wide: true, onClose: picture.free});
    const text = (key, limit, hint = "") => el("input", {value: value[key] || "", maxLength: limit, placeholder: hint});
    const title = text("title", 120), years = text("years", 40, "Məsələn: 1885–1948"), role = text("role", 120, "Məsələn: Bəstəkar"), source = text("source", 300, "Kitab, arxiv, sayt; şəklin müəllifi və lisenziyası");
    const about = el("textarea", {rows: 6, maxLength: 1500, value: value.body || ""}), place = works ? placePicker(spots(hall, works), value.after || "end", "Zalda yeri", "Lövhənin adını yazın") : null;
    const error = el("p.mt-error", {role: "alert"});
    async function run(from, work) {
        from.disabled = true; error.textContent = "";
        try { await work(); close(); } catch (err) { error.textContent = err.message; from.disabled = false; error.scrollIntoView?.({block: "nearest"}); }
    }
    const save = button(approver ? "Divara as" : "Təsdiqə göndər", () => run(save, async () => {
        for (const [input, message] of [[title, "Lövhənin adını yazın."], [about, "Lövhənin mətnini yazın."]]) if (!input.value.trim()) { input.focus(); throw new Error(message); }
        await onSave({title: title.value, years: years.value, role: role.value, body: about.value, source: source.value, ...(place ? {after: place.value === "end" ? "" : place.value} : {})}, picture.file);
    }));
    const reset = onReset ? button("İlkin halına qaytar", () => { sure.hidden = false; sure.querySelector("button").focus(); }, "text") : "";
    const sure = onReset ? el("span.mt-sure", {hidden: true}, "Səhifədən edilən dəyişiklik silinsin?", button("Qaytar", e => run(e.currentTarget, onReset), "danger"), button("Yox", () => { sure.hidden = true; }, "ghost")) : "";
    body.append(note ? el("p.mt-state.is-pending", {}, note) : "", picture.node, field("Ad", title), field("İllər (istəyə bağlı)", years), field("Kim və ya nə olub (istəyə bağlı)", role), field("Haqqında", about), field("Mənbə", source), place ? place.node : "",
        el("p.mt-hint", {}, `Yalnız dəqiq məlumatı və paylaşmaq hüququnuz olan şəkli yükləyin.${approver ? "" : ` ${APPROVERS}`}`), error, el("div.mt-actions.is-end", {}, reset, sure, button("Ləğv et", close, "ghost"), save));
}
