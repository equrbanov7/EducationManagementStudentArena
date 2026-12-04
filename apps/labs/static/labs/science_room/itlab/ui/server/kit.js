// SERVER UI — ortaq kiçik hissələr: saxta brauzer çərçivəsi, LED, ölçü zolağı, sahə, çip qrupu (native select yoxdur).
import {h, s} from "../dom.js";

export const fmtGB = n => (n >= 1000 ? `${String(Math.round(n / 10) / 100).replace(".", ",")} TB` : `${String(Math.round(n * 10) / 10).replace(".", ",")} GB`);
export const simTime = t => { const s = Math.max(0, Math.floor(t)); return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

/** Saxta brauzer pəncərəsi: ünvan sətri + məzmun. secure=false → «təhlükəsiz deyil» nişanı. */
export function browserFrame({url, title, secure = true, onReload}, ...content) {
    const body = h("div", {class: "itl-srv-web-body"}, content);
    const frame = h("div", {class: "itl-srv-web"},
        h("div", {class: "itl-srv-web-bar"},
            h("span", {class: "itl-srv-web-dots", "aria-hidden": "true"}, h("i"), h("i"), h("i")),
            h("button", {type: "button", class: "itl-srv-web-reload", "aria-label": "Səhifəni yenilə", title: "Yenilə", onClick: onReload}, "↻"),
            h("div", {class: ["itl-srv-web-url", secure ? "is-secure" : "is-open"], title: title || ""}, lockIcon(secure), h("span", {class: "itl-selectable"}, url))),
        body);
    return {el: frame, body};
}

/** PC brauzerinin içində (ui.pages) göstəriləndə: çərçivəsiz eyni gövdə. */
export function embedFrame() {
    const body = h("div", {class: "itl-srv-web-body"});
    return {el: h("div", {class: "itl-srv-web is-embed"}, body), body};
}

function lockIcon(secure) {
    return s("svg", {class: "itl-srv-web-lock", viewBox: "0 0 16 16", width: 12, height: 12, "aria-hidden": "true"},
        secure ? [s("rect", {x: 3, y: 7, width: 10, height: 7, rx: 1.5, fill: "currentColor"}), s("path", {d: "M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2", fill: "none", stroke: "currentColor", "stroke-width": 1.6})]
            : [s("path", {d: "M8 1.5 15 14H1z", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linejoin": "round"}), s("path", {d: "M8 6v4M8 11.6v.8", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round"})]);
}

export const led = (state, label) => h("span", {class: ["itl-srv-led", `is-${state}`], role: "img", "aria-label": label || state, title: label || ""});
export const badge = (text, kind = "") => h("span", {class: ["itl-srv-badge", kind && `is-${kind}`]}, text);

export function meter(label, value, max, text, kind = "") {
    const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
    return h("div", {class: "itl-srv-meter"}, h("div", {class: "itl-srv-meter-top"}, h("span", null, label), h("b", null, text)),
        h("div", {class: ["itl-srv-meter-bar", kind && `is-${kind}`, pct > 90 && "is-hot"], role: "img", "aria-label": `${label}: ${text}`}, h("i", {vars: {"--p": `${pct}%`}})));
}

/** Mətn sahəsi. → {el, input, value(), set(v), error(text)} */
export function field(label, {value = "", type = "text", placeholder = "", hint = "", mono = false, width} = {}) {
    const input = h("input", {class: ["itl-input", mono && "itl-mono"], type, value, placeholder, autocomplete: "off", spellcheck: "false", "aria-label": label});
    const note = h("small", null, hint);
    const el = h("label", {class: "itl-field itl-srv-field", vars: width ? {"--w": width} : null}, h("span", null, label), input, hint ? note : null);
    return {el, input, value: () => input.value.trim(), set: v => { input.value = v; }, error(text) { input.setAttribute("aria-invalid", text ? "true" : "false"); if (text) { note.textContent = text; if (!note.parentNode) el.append(note); } }};
}

/** Tək seçimli çip qrupu (select əvəzinə). options: [{v, label, disabled?}] → {el, value(), set(v)} */
export function choice(label, options, value, onChange) {
    let cur = value;
    const group = h("div", {class: "itl-chips is-wrap", role: "radiogroup", "aria-label": label});
    const paint = () => {
        group.replaceChildren(...options.map(o => h("button", {type: "button", class: ["itl-chip", o.v === cur && "is-on"], role: "radio", "aria-checked": o.v === cur ? "true" : "false", disabled: !!o.disabled,
            onClick: () => { cur = o.v; paint(); onChange?.(cur); }}, o.label)));
    };
    paint();
    return {el: h("div", {class: "itl-field itl-srv-field"}, h("span", null, label), group), value: () => cur, set(v) { cur = v; paint(); }};
}

export function btn(label, onClick, kind = "", extra = {}) {
    return h("button", {type: "button", class: ["itl-btn", "is-small", kind && `is-${kind}`], onClick, ...extra}, label);
}

export function section(title, ...kids) {
    return h("section", {class: "itl-srv-sec"}, title ? h("h4", {class: "itl-srv-sec-title"}, title) : null, kids);
}

export function kv(rows) {
    return h("dl", {class: "itl-srv-kv"}, rows.filter(Boolean).flatMap(([k, v]) => [h("dt", null, k), h("dd", {class: "itl-selectable"}, v)]));
}
