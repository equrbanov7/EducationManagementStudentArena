// Redaktor: imtahandakı CodeMirror-un özü (static/vendor/codemirror) — sətir nömrələri, sintaksis rəngi, mötərizə uyğunluğu.
// Skriptlər yalnız kod otağı açılanda yüklənir. Yüklənməsə adi mətn sahəsi qalır — kod yazmaq heç vaxt bloklanmır.
import {el} from "../shared/dom.js";
import {LANGUAGES} from "./languages.js";

let loading = null;
function addScript(src) {
    return new Promise((resolve, reject) => {
        const node = el("script", {src, async: false, onload: resolve, onerror: () => reject(new Error(src))});
        document.head.append(node);
    });
}
export function loadCodeMirror(assets) {
    if (window.CodeMirror?.modes?.python) return Promise.resolve(window.CodeMirror);
    loading ??= (async () => {
        for (const href of assets?.css || []) if (!document.querySelector(`link[href="${href}"]`)) document.head.append(el("link", {rel: "stylesheet", href}));
        for (const src of assets?.js || []) await addScript(src);
        if (!window.CodeMirror) throw new Error("CodeMirror");
        return window.CodeMirror;
    })().catch(err => { loading = null; throw err; });
    return loading;
}

export function createEditor(parent, {assets, onInput, onRun, label}) {
    const area = el("textarea.cl-plain", {spellcheck: false, autocapitalize: "off", autocomplete: "off", "aria-label": label});
    parent.append(area);
    let cm = null, dead = false, silent = false, lang = "python";
    area.addEventListener("input", () => onInput(area.value));
    area.addEventListener("keydown", e => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onRun(); }
    });
    const applyLang = () => {
        if (!cm) return;
        const {mode, indent} = LANGUAGES[lang];
        cm.setOption("mode", mode); cm.setOption("indentUnit", indent); cm.setOption("tabSize", indent);
    };
    const spaces = editor => {
        if (editor.somethingSelected()) editor.indentSelection("add");
        else editor.replaceSelection(" ".repeat(editor.getOption("indentUnit")), "end");
    };
    loadCodeMirror(assets).then(CodeMirror => {
        if (dead) return;
        const focused = document.activeElement === area;
        cm = CodeMirror.fromTextArea(area, {
            lineNumbers: true, theme: "monokai", matchBrackets: true, autoCloseBrackets: true, styleActiveLine: true, lineWrapping: false,
            // Tab girinti qoyur; Esc-dən sonra Tab fokusu redaktordan çıxarır (klaviatura ilə gəzənlər üçün).
            extraKeys: {
                Tab: spaces, "Shift-Tab": "indentLess", "Ctrl-Enter": onRun, "Cmd-Enter": onRun, "Ctrl-/": "toggleComment", "Cmd-/": "toggleComment",
                Esc: editor => { editor.setOption("extraKeys", {...editor.getOption("extraKeys"), Tab: false, "Shift-Tab": false}); },
            },
        });
        const keys = {...cm.getOption("extraKeys")};
        cm.on("focus", () => cm.setOption("extraKeys", keys));
        cm.getInputField().setAttribute("aria-label", label);
        cm.on("change", () => { if (!silent) onInput(cm.getValue()); });
        applyLang();
        cm.refresh();
        if (focused) cm.focus();
    }).catch(err => console.warn("Redaktor sadə rejimdədir:", err.message));
    return {
        get: () => (cm ? cm.getValue() : area.value),
        /** CodeMirror yazılanı öz girişindən qısa gecikmə ilə oxuyur (telefonda ~100 ms). Yazan kimi basılan «İşlət»
         *  köhnə kodu göndərməsin deyə oxunuşu gözləyirik. */
        settle: () => new Promise(resolve => window.setTimeout(resolve, cm ? 130 : 0)),
        set(value, language) {
            lang = language;
            if (!cm) { area.value = value; return; }
            silent = true;
            applyLang();
            cm.setValue(value); cm.clearHistory();
            silent = false;
        },
        focus: () => (cm || area).focus(),
        refresh: () => cm?.refresh(),
        destroy() { dead = true; cm?.toTextArea(); area.remove(); },
    };
}
