// Kod və CTF otağının kiçik DOM köməkçiləri. Mətn həmişə textContent ilə yazılır — heç bir yerdə innerHTML yoxdur.

/** el("button.cl-btn.is-on", {type: "button", onclick: fn, "aria-label": "…"}, "mətn", uşaq…) */
export function el(spec, attrs = {}, ...children) {
    const [tag, ...classes] = spec.split(".");
    const node = document.createElement(tag || "div");
    if (classes.length) node.className = classes.join(" ");
    for (const [key, value] of Object.entries(attrs || {})) {
        if (value === undefined || value === null || value === false) continue;
        if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
        else if (key in node && !key.startsWith("aria") && key !== "list" && key !== "role") node[key] = value;
        else node.setAttribute(key, value === true ? "" : value);
    }
    if (tag === "button" && !attrs?.type) node.type = "button";
    node.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
    return node;
}

/** Bir seçimli düymə qrupu (native select əvəzinə): oxlarla gəzilir. */
export function segmented(cls, label, options, value, onPick) {
    const buttons = options.map(([id, text]) => el(`button.${cls}-seg`, {role: "radio", "data-value": id, onclick: () => pick(id, true)}, text));
    const box = el(`div.${cls}-segs`, {role: "radiogroup", "aria-label": label}, buttons);
    function mark(id) {
        buttons.forEach(b => {
            const on = b.dataset.value === String(id);
            b.setAttribute("aria-checked", String(on));
            b.tabIndex = on ? 0 : -1;
        });
    }
    function pick(id, notify) { mark(id); if (notify) onPick(id); }
    box.addEventListener("keydown", e => {
        const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
        const at = buttons.indexOf(e.target);
        if (!step || at < 0) return;
        e.preventDefault();
        const next = buttons[(at + step + buttons.length) % buttons.length];
        next.focus();
        pick(next.dataset.value, true);
    });
    mark(value);
    return {node: box, set: id => mark(id)};
}

export async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* icazə yoxdur — köhnə üsul */ }
    const area = el("textarea", {value: text, readOnly: true, "aria-hidden": "true"});
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    area.remove();
    return ok;
}

/** Çətinlik: 1–3 nöqtə + oxunan ad. */
export const LEVELS = {1: "Asan", 2: "Orta", 3: "Çətin"};
export function levelDots(cls, level) {
    return el(`span.${cls}-level`, {title: LEVELS[level]}, [1, 2, 3].map(n => el(`i${n <= level ? ".is-on" : ""}`, {"aria-hidden": "true"})), el("span.sr-visually-hidden", {}, LEVELS[level]));
}
