// İT laboratoriyası — son istifadəçi cihazlarının UI-si üçün ortaq kiçik hissələr (ikonlar, seçim qrupları, sahələr).
// Native <select> YOXDUR: seqment düymələri (radiogroup) və öz açılan siyahımız (listbox) işlədilir.
import {h, s, clear} from "../dom.js";

const ICONS = {
    eth: "M4 6h16v9h-3v3h-2v-3h-6v3H7v-3H4z M7 9v3 M10 9v3 M14 9v3 M17 9v3",
    globe: "M12 3a9 9 0 100 18 9 9 0 000-18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18",
    term: "M3 5h18v14H3z M7 10l3 2.5L7 15 M12.5 15H17",
    gear: "M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2",
    serial: "M3 8h18l-2.500 8h-13z M7.500 11h.5 M12 11h.5 M16 11h.5 M9.800 13.500h.5 M14 13.500h.5",
    lock: "M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 017 0v3",
    unlock: "M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 016.6-1.6",
    back: "M14 6l-6 6 6 6", fwd: "M10 6l6 6-6 6",
    reload: "M19 12a7 7 0 11-2.1-5 M19 4v4h-4",
    close: "M6 6l12 12 M18 6L6 18", min: "M6 18h12", max: "M6 6h12v12H6z",
    home: "M4 11l8-7 8 7 M6 10v9h12v-9",
    warn: "M12 4l9 16H3z M12 10v5 M12 17.5v.5",
    check: "M5 12.5l4.5 4.5L19 7.5",
    plus: "M12 5v14 M5 12h14", trash: "M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13",
    edit: "M4 20l4-1L19 8l-3-3L5 16z M14 7l3 3",
    phone: "M6 3h4l1.5 5-2.5 1.5a11 11 0 005.5 5.5L16 12.5l5 1.5v4a2 2 0 01-2 2A16 16 0 014 5a2 2 0 012-2z",
    hangup: "M3 14c5-5 13-5 18 0l-2.5 2.5-3.5-1.5v-3c-2-.7-4-.7-6 0v3L5.5 16.5z",
    speaker: "M4 9.5h4l5-4v13l-5-4H4z M16 9c1.5 1.5 1.5 4.5 0 6 M18.5 6.5c3 3 3 8 0 11",
    mute: "M4 9.5h4l5-4v13l-5-4H4z M16 9l5 6 M21 9l-5 6",
    hold: "M8 5v14 M16 5v14", transfer: "M4 8h13l-3-3 M20 16H7l3 3",
    redial: "M5 12a7 7 0 112.1 5 M5 20v-4h4", menu: "M4 6h16 M4 12h16 M4 18h16",
    list: "M8 6h12 M8 12h12 M8 18h12 M4 6h.5 M4 12h.5 M4 18h.5",
    mail: "M3 6h18v12H3z M3 7l9 6 9-6", user: "M12 4a4 4 0 100 8 4 4 0 000-8z M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7",
    users: "M9 5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z M2 20c0-4 3-6 7-6s7 2 7 6 M16.5 5.5a3 3 0 010 6 M18 14.5c2.5.6 4 2.300 4 5.500",
    dash: "M4 4h7v9H4z M13 4h7v5h-7z M13 11h7v9h-7z M4 15h7v5H4z",
    route: "M5 5h6a4 4 0 010 8H9a3 3 0 000 6h10 M16 16l3 3-3 3", trunk: "M3 12h5l2-5 4 10 2-5h5",
    printer: "M7 8V4h10v4 M5 8h14a1 1 0 011 1v7h-3 M7 16H4V9 M7 13h10v7H7z", power: "M12 3v8 M7 6.500a8 8 0 1010 0",
    wifi0: "M12 18.5v.5", up: "M6 14l6-6 6 6", down: "M6 10l6 6 6-6", dot: "M12 11.5v1",
    info: "M12 3a9 9 0 100 18 9 9 0 000-18z M12 11v6 M12 7.5v.5", bolt: "M13 3L5 13h6l-1 8 8-10h-6z", ivr: "M5 4h14v6H5z M12 10v4 M6 20v-3h12v3 M6 17v-3h12",
};

/** Xətt ikonu (24×24, currentColor). */
export function ico(name, {size = 18, cls = ""} = {}) {
    return s("svg", {viewBox: "0 0 24 24", width: size, height: size, class: ["itl-ep-ico", cls], fill: "none", stroke: "currentColor",
        "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"}, s("path", {d: ICONS[name] || ICONS.dot}));
}

/** Wi‑Fi siqnal ikonu: bars 0–4 (0 = qoşulmayıb); `lock` → kiçik qıfıl. */
export function wifiIco(bars = 0, {size = 18, lock = false} = {}) {
    const arcs = ["M12 18.5v.5", "M8.500 15.500a5 5 0 017 0", "M5.500 12.300a9.300 9.300 0 0113 0", "M2.500 9a13.500 13.500 0 0119 0"];
    return s("svg", {viewBox: "0 0 24 24", width: size, height: size, class: "itl-ep-ico itl-ep-wifi", fill: "none", stroke: "currentColor",
        "stroke-width": 2, "stroke-linecap": "round", "aria-hidden": "true"},
    arcs.map((d, i) => s("path", {d, class: i < bars || (i === 0 && bars > 0) ? "is-on" : "is-dim"})),
    lock && s("path", {d: "M16.500 17h5v4h-5z M17.500 17v-1.200a1.500 1.500 0 013 0V17", class: "is-on", "stroke-width": 1.4}));
}

export function btn(label, onClick, {kind = "", icon = "", title = "", small = false, disabled = false} = {}) {
    return h("button", {type: "button", class: ["itl-ep-btn", kind && `is-${kind}`, small && "is-small"], title: title || null, disabled: disabled || null,
        "aria-label": !label && title ? title : null, onClick}, icon && ico(icon, {size: small ? 14 : 16}), label);
}

/** Seqment düymələri (radio qrupu): options [{value, label, title?}] → {el, value(), set(v)} */
export function segmented(options, value, onChange, {label = ""} = {}) {
    let cur = value;
    const el = h("div", {class: "itl-ep-seg", role: "radiogroup", "aria-label": label || null});
    const paint = () => {
        clear(el);
        for (const opt of options) {
            const on = opt.value === cur;
            el.append(h("button", {type: "button", role: "radio", class: ["itl-ep-seg-btn", on && "is-on"], "aria-checked": String(on), title: opt.title || null,
                tabindex: on || (cur == null && opt === options[0]) ? "0" : "-1",
                onClick: () => { if (cur === opt.value) return; cur = opt.value; paint(); el.querySelector(".is-on")?.focus(); onChange?.(cur); },
                onKeydown: ev => {
                    if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
                    ev.preventDefault();
                    const i = options.findIndex(o => o.value === cur);
                    cur = options[(i + (ev.key === "ArrowRight" ? 1 : options.length - 1)) % options.length].value;
                    paint(); el.querySelector(".is-on")?.focus(); onChange?.(cur);
                }}, opt.icon && ico(opt.icon, {size: 14}), opt.label));
        }
    };
    paint();
    return {el, value: () => cur, set(v) { cur = v; paint(); }};
}

export function toggle(label, value, onChange, {hint = ""} = {}) {
    let cur = !!value;
    const knob = h("span", {class: "itl-ep-switch-knob"});
    const sw = h("button", {type: "button", role: "switch", class: ["itl-ep-switch", cur && "is-on"], "aria-checked": String(cur), "aria-label": label,
        onClick: () => { cur = !cur; sw.classList.toggle("is-on", cur); sw.setAttribute("aria-checked", String(cur)); onChange?.(cur); }}, knob);
    const el = h("div", {class: "itl-ep-toggle"}, sw, h("span", {class: "itl-ep-toggle-text"}, label, hint && h("small", {}, hint)));
    return {el, value: () => cur, set(v) { cur = !!v; sw.classList.toggle("is-on", cur); sw.setAttribute("aria-checked", String(cur)); }};
}

let uid = 0;
/** Etiketli mətn sahəsi: {el, input, value(), set(v), error(text|"")} */
export function field(label, {value = "", placeholder = "", type = "text", mono = false, hint = "", width = "", onEnter = null, onInput = null, maxLength = null} = {}) {
    const id = `itl-ep-f${++uid}`;
    const err = h("small", {class: "itl-ep-field-err", role: "alert"});
    const input = h("input", {id, class: ["itl-ep-input", mono && "is-mono"], type, value, placeholder: placeholder || null, autocomplete: "off", spellcheck: "false",
        maxlength: maxLength, "aria-describedby": hint ? id + "h" : null,
        onKeydown: ev => { if (ev.key === "Enter" && onEnter) { ev.preventDefault(); onEnter(); } },
        onInput: () => { api.error(""); onInput?.(input.value); }});
    const el = h("div", {class: ["itl-ep-field", width && `is-${width}`]}, h("label", {for: id}, label), input, hint && h("small", {id: id + "h", class: "itl-ep-field-hint"}, hint), err);
    const api = {
        el, input, value: () => input.value.trim(), set(v) { input.value = v ?? ""; },
        error(text) { err.textContent = text || ""; el.classList.toggle("has-error", !!text); input.setAttribute("aria-invalid", text ? "true" : "false"); },
    };
    return api;
}

/** Açılan siyahı (öz listbox-umuz): options [{value, label, sub?}] → {el, value(), set(v), setOptions(list)} */
export function listbox(options, value, onChange, {label = "", placeholder = "Seçin…"} = {}) {
    let cur = value, opts = options, open = false;
    const text = h("span", {class: "itl-ep-lb-text"});
    const button = h("button", {type: "button", class: "itl-ep-lb-btn", "aria-haspopup": "listbox", "aria-expanded": "false", "aria-label": label || null,
        onClick: () => show(!open),
        onKeydown: ev => { if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); show(true); } }}, text, ico("down", {size: 14}));
    const list = h("ul", {class: "itl-ep-lb-list", role: "listbox", hidden: true, tabindex: "-1"});
    const el = h("div", {class: "itl-ep-lb", onFocusout: ev => { if (!el.contains(ev.relatedTarget)) show(false); }}, button, list);
    const paint = () => {
        const hit = opts.find(o => o.value === cur);
        text.textContent = hit ? hit.label : placeholder;
        text.classList.toggle("is-empty", !hit);
    };
    function pick(v) { cur = v; paint(); show(false); button.focus(); onChange?.(cur); }
    function show(on) {
        open = on;
        list.hidden = !on;
        button.setAttribute("aria-expanded", String(on));
        if (!on) return;
        clear(list);
        for (const o of opts) {
            list.append(h("li", {role: "option", tabindex: "0", class: ["itl-ep-lb-item", o.value === cur && "is-on"], "aria-selected": String(o.value === cur),
                onClick: () => pick(o.value),
                onKeydown: ev => {
                    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pick(o.value); }
                    else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); show(false); button.focus(); }
                    else if (ev.key === "ArrowDown") { ev.preventDefault(); (ev.currentTarget.nextElementSibling || list.firstElementChild)?.focus(); }
                    else if (ev.key === "ArrowUp") { ev.preventDefault(); (ev.currentTarget.previousElementSibling || list.lastElementChild)?.focus(); }
                }}, h("span", {}, o.label), o.sub && h("small", {}, o.sub)));
        }
        (list.querySelector(".is-on") || list.firstElementChild)?.focus();
    }
    paint();
    return {el, value: () => cur, set(v) { cur = v; paint(); }, setOptions(next) { opts = next; paint(); }};
}

export function badge(text, kind = "") { return h("span", {class: ["itl-ep-badge", kind && `is-${kind}`]}, text); }
export function dot(kind = "") { return h("span", {class: ["itl-ep-dot", kind && `is-${kind}`], "aria-hidden": "true"}); }

/** Sadə cədvəl: head [mətn], rows [[xana|Node]] */
export function table(head, rows, {empty = "Məlumat yoxdur", cls = ""} = {}) {
    if (!rows.length) return h("p", {class: "itl-ep-empty"}, empty);
    return h("div", {class: "itl-ep-tablewrap"}, h("table", {class: ["itl-ep-table", cls]},
        h("thead", {}, h("tr", {}, head.map(t => h("th", {scope: "col"}, t)))),
        h("tbody", {}, rows.map(r => h("tr", {}, r.map(c => h("td", {}, c)))))));
}

/** Dünya saatı → ekran saatı (simulyasiya 04.12.2026 09:00-da başlayır). */
export function clockOf(world) {
    const t = Math.floor(world?.clock || 0) + 9 * 3600;
    const day = 4 + Math.floor(t / 86400);
    const p = n => String(n).padStart(2, "0");
    return {time: `${p(Math.floor(t / 3600) % 24)}:${p(Math.floor(t / 60) % 60)}`, date: `${p(Math.min(day, 31))}.12.2026`, sec: p(t % 60)};
}
export const mmss = sec => `${String(Math.floor(Math.max(0, sec) / 60)).padStart(2, "0")}:${String(Math.floor(Math.max(0, sec)) % 60).padStart(2, "0")}`;

/** Səs (varsa): ui.ctx.sound.play(name, opts) — səssiz mühitdə heç nə etmir. */
export function beep(ui, name = "tick", opts = {}) {
    try { ui.ctx?.sound?.play?.(name, opts); } catch { /* səs məcburi deyil */ }
}
