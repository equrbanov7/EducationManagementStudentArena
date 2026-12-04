// İT laboratoriyası — «Konfiq» tabının ortaq dəsti: ünvan yoxlamaları və forma elementləri (mətn sahəsi, açar, kart, cədvəl).
import {h} from "./dom.js";
import {glyph} from "./icons.js";

// ── ünvan köməkçiləri (yalnız forma yoxlaması üçün; şəbəkə məntiqi NET mühərrikindədir) ──
export const isIp = t => /^\d{1,3}(\.\d{1,3}){3}$/.test(String(t || "")) && String(t).split(".").every(o => Number(o) <= 255);
export function prefixToMask(n) {
    const bits = "1".repeat(n).padEnd(32, "0");
    return [0, 8, 16, 24].map(i => parseInt(bits.slice(i, i + 8), 2)).join(".");
}
export function maskToPrefix(m) {
    const text = String(m ?? "").trim().replace(/^\//, "");
    if (/^\d{1,2}$/.test(text)) return Number(text) <= 32 ? Number(text) : null;
    if (!isIp(text)) return null;
    const bits = text.split(".").map(o => Number(o).toString(2).padStart(8, "0")).join("");
    return /^1*0*$/.test(bits) ? (bits + "0").indexOf("0") : null;
}
/** "10.0.0.1/24" | "10.0.0.1 255.255.255.0" → {ip, mask} | null */
export function parseCidr(text) {
    const m = String(text || "").trim().match(/^(\S+?)(?:\s*\/\s*|\s+)(\S+)$/);
    if (!m || !isIp(m[1])) return null;
    const mask = maskToPrefix(m[2]);
    return mask === null ? null : {ip: m[1], mask};
}
export function networkOf(ip, mask) {
    const n = ip.split(".").reduce((a, o) => (a << 8) + Number(o), 0) >>> 0;
    const net = mask === 0 ? 0 : (n & (0xffffffff << (32 - mask))) >>> 0;
    return [24, 16, 8, 0].map(sh => (net >>> sh) & 255).join(".");
}
export const cidr = (ip, mask) => (ip ? `${ip}/${mask}` : "");

// ── forma elementləri ──
/** Mətn sahəsi: dəyər Enter və ya fokusdan çıxanda təsdiqlənir; validate(text) → xəta mətni və ya "" */
export function textInput({value = "", placeholder = "", onCommit, validate, mono = true, width, label, disabled = false}) {
    const el = h("input", {class: ["itl-input", mono && "itl-mono"], type: "text", value, placeholder, "aria-label": label || placeholder || null, autocomplete: "off", spellcheck: "false", disabled: disabled || null});
    if (width) el.style.width = width;
    let last = value;
    const commit = () => {
        const text = el.value.trim();
        if (text === last) { el.removeAttribute("aria-invalid"); el.title = ""; return; }
        const error = validate ? validate(text) : "";
        if (error) { el.setAttribute("aria-invalid", "true"); el.title = error; return; }
        el.removeAttribute("aria-invalid"); el.title = "";
        last = text;
        onCommit?.(text);
    };
    el.addEventListener("change", commit);
    el.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); commit(); } if (ev.key === "Escape" && el.value !== last) { ev.stopPropagation(); el.value = last; el.removeAttribute("aria-invalid"); } });
    return el;
}
export function toggle(on, onChange, label, {disabled = false, onText = "açıq", offText = "bağlı"} = {}) {
    return h("button", {type: "button", role: "switch", class: ["itl-switch", on && "is-on"], "aria-checked": String(!!on), "aria-label": label, title: label, disabled: disabled || null,
        onClick: () => onChange(!on)}, h("span", {class: "itl-switch-knob"}), h("span", {class: "itl-switch-text"}, on ? onText : offText));
}
export function field(label, control, hint) {
    return h("label", {class: "itl-field"}, h("span", {}, label), control, hint ? h("small", {}, hint) : null);
}
export function card(title, desc, ...children) {
    return h("section", {class: "itl-cfg-card"}, title ? h("h5", {}, title) : null, desc ? h("p", {class: "itl-cfg-desc"}, desc) : null, children);
}
export function table(heads, rows, {empty = "Yazı yoxdur."} = {}) {
    if (!rows.length) return h("p", {class: "itl-empty"}, empty);
    return h("div", {class: "itl-tablewrap"}, h("table", {class: "itl-table"}, h("thead", {}, h("tr", {}, heads.map(t => h("th", {scope: "col"}, t)))), h("tbody", {}, rows)));
}
export const delBtn = (label, onClick) => h("button", {type: "button", class: "itl-iconbtn is-small is-danger", "aria-label": label, title: label, onClick}, glyph("trash", {size: 13}));
export const addBtn = (label, onClick) => h("button", {type: "button", class: "itl-btn is-small is-primary", onClick}, glyph("plus", {size: 13}), label);

/** Cihazın L3 interfeys adları (NAT / zona seçimi üçün): ünvan daşıya bilən portlar + SVI + subinterfeyslər. */
export function l3Interfaces(dev) {
    return [...dev.ports.filter(p => p.l3).map(p => p.id), ...Object.keys(dev.cfg?.svis || {}).map(id => `Vlan${id}`), ...Object.keys(dev.cfg?.subifs || {})];
}
