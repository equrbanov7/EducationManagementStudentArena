// SERVER UI — «nano» redaktor örtüyü: qabıq `nano <fayl>` əmrinə `editor:{path,text,readonly}` qaytarır, UI bu örtüyü açır.
// Ctrl+O / «Yaz» — yadda saxla (sessiya üzərindən: icazə və disk sahəsi yoxlanır), Ctrl+X / Esc — çıx.
import {h} from "../dom.js";

export function openNano(host, session, editor, onClose) {
    const status = h("div", {class: "itl-srv-nano-status", role: "status"}, editor.readonly ? `[ File '${editor.path}' is unwritable ]` : editor.isNew ? "[ New File ]" : `[ Read ${editor.text.split("\n").length - (editor.text.endsWith("\n") ? 1 : 0)} lines ]`);
    const area = h("textarea", {class: "itl-srv-nano-area", spellcheck: "false", autocapitalize: "off", autocomplete: "off", wrap: "off", "aria-label": `Redaktor: ${editor.path}`});
    area.value = editor.text;
    let saved = editor.text;
    const mod = h("span", {class: "itl-srv-nano-mod"});
    const mark = () => { mod.textContent = area.value !== saved ? "Modified" : ""; };
    function save() {
        if (editor.readonly) { status.textContent = `[ Error writing ${editor.path}: Permission denied ]  (sudo nano ilə açın)`; status.classList.add("is-err"); return false; }
        const err = (editor.write || session.writeFile)(editor.path, area.value);
        status.classList.toggle("is-err", !!err);
        if (err) { status.textContent = `[ ${err} ]`; return false; }
        saved = area.value; mark();
        status.textContent = `[ Wrote ${area.value.split("\n").length} lines ]`;
        return true;
    }
    function close() { root.remove(); onClose?.(); }
    function exit() {
        if (area.value === saved || editor.readonly) return close();
        status.textContent = "Save modified buffer?  Y — bəli · N — xeyr · Esc — ləğv";
        pending = true;
        return null;
    }
    let pending = false;
    const key = (label, text, fn) => h("button", {type: "button", class: "itl-srv-nano-key", onClick: () => { fn(); area.focus(); }}, h("b", null, label), ` ${text}`);
    const root = h("div", {class: "itl-srv-nano", role: "dialog", "aria-label": `nano ${editor.path}`},
        h("div", {class: "itl-srv-nano-head"}, h("span", null, "  GNU nano 7.2"), h("span", {class: "itl-srv-nano-file"}, editor.path), mod),
        area, status,
        h("div", {class: "itl-srv-nano-keys"}, key("^O", "Yaz", save), key("^X", "Çıx", exit), key("^K", "Sətri kəs", () => {
            const start = area.value.lastIndexOf("\n", area.selectionStart - 1) + 1, end = area.value.indexOf("\n", area.selectionStart);
            area.value = area.value.slice(0, start) + area.value.slice(end < 0 ? area.value.length : end + 1); area.selectionStart = area.selectionEnd = start; mark();
        })));
    area.addEventListener("input", mark);
    area.addEventListener("keydown", evt => {
        evt.stopPropagation();
        const k = evt.key.toLowerCase();
        if (pending) {
            evt.preventDefault();
            if (k === "y") { pending = false; if (save()) close(); } else if (k === "n") close(); else if (k === "escape" || (evt.ctrlKey && k === "c")) { pending = false; status.textContent = "[ Cancelled ]"; }
            return;
        }
        if (evt.ctrlKey && (k === "o" || k === "s")) { evt.preventDefault(); save(); }
        else if ((evt.ctrlKey && k === "x") || k === "escape") { evt.preventDefault(); exit(); }
        else if (k === "tab") { evt.preventDefault(); area.setRangeText("    ", area.selectionStart, area.selectionEnd, "end"); mark(); }
    });
    host.append(root);
    area.focus();
    area.setSelectionRange(0, 0);
    return {close};
}
