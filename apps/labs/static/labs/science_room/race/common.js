// Yarışın ortaq hissəsi: API, mətnlər, otaq / təcrübə adları (kartlardan) və kiçik görünüş parçaları.
import {el} from "../shared/dom.js";

export const fill = (text, values) => String(text || "").replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");

export function createContext(root, strip) {
    const t = JSON.parse(strip.querySelector("#sr-race-strings").textContent);
    const base = strip.dataset.raceUrl;
    const names = new Map(), rooms = new Map();
    root.querySelectorAll(".sr-card[data-experiment]").forEach(card => {
        names.set(card.dataset.experiment, card.querySelector("strong")?.textContent || card.dataset.experiment);
        if (!rooms.has(card.dataset.subject)) rooms.set(card.dataset.subject, card.querySelector(".sr-subject")?.textContent || card.dataset.subject);
    });
    function csrf() {
        const m = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/);
        return window.EMSCore?.getCsrfToken?.() || (m ? decodeURIComponent(m[1]) : "") || root.dataset.csrf || "";
    }
    async function api(path = "", data) {
        const headers = {"X-Requested-With": "XMLHttpRequest", Accept: "application/json"};
        const options = {credentials: "same-origin", headers};
        if (data !== undefined) { options.method = "POST"; headers["Content-Type"] = "application/json"; headers["X-CSRFToken"] = csrf(); options.body = JSON.stringify(data); }
        const res = await fetch(base + path, options);
        let payload = null;
        try { payload = await res.json(); } catch { payload = null; }
        if (!res.ok || !payload) { const err = new Error(payload?.message || t.error); err.code = payload?.error; err.status = res.status; throw err; }
        return payload;
    }
    return {
        root, t, api, rooms, readOnly: strip.dataset.viewAs === "1",
        lab: id => names.get(id) || id,
        room: id => rooms.get(id) || id,
        number: n => Number(n || 0).toLocaleString(document.documentElement.lang || "az").replace(/,/g, " "),
    };
}

export const button = (label, onclick, kind = "") => el(`button.rc-btn${kind ? ".is-" + kind : ""}`, {type: "button", onclick}, label);

/** 1–3-cü yerin nişanı; qalanlarda sadə rəqəm. */
export const medal = place => el(`span.rc-medal${place <= 3 ? ".is-" + place : ""}`, {}, String(place));

/** Bərabər seçimlər (tablist yox, filtr): oxlarla gəzilir. */
export function choices(label, options, value, onPick) {
    const items = options.map(([id, text, off]) => el("button.rc-seg", {type: "button", role: "radio", disabled: !!off, "data-value": id, onclick: () => pick(id)}, text));
    const box = el("div.rc-segs", {role: "radiogroup", "aria-label": label}, items);
    function mark(id) { items.forEach(b => { const on = b.dataset.value === id; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; }); }
    function pick(id) { mark(id); onPick(id); }
    box.addEventListener("keydown", e => {
        const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
        const live = items.filter(b => !b.disabled), at = live.indexOf(e.target);
        if (!step || at < 0) return;
        e.preventDefault();
        const next = live[(at + step + live.length) % live.length];
        next.focus(); pick(next.dataset.value);
    });
    mark(value);
    return box;
}

/** Yüklənmə / xəta / məzmun: `load()` nəticəsini `draw(data)` düyününə çevirir. */
export async function panel(box, ctx, load, draw) {
    const turn = box._turn = (box._turn || 0) + 1;
    box.setAttribute("aria-busy", "true");
    if (!box.childElementCount) box.replaceChildren(el("p.rc-note", {role: "status"}, ctx.t.loading));
    try {
        const data = await load();
        if (box._turn === turn) box.replaceChildren(...[draw(data)].flat().filter(Boolean));
    } catch (err) {
        if (box._turn === turn) box.replaceChildren(el("div.rc-problem", {role: "alert"}, el("p", {}, err.message || ctx.t.error), button(ctx.t.retry, () => panel(box, ctx, load, draw), "ghost")));
    } finally {
        if (box._turn === turn) box.removeAttribute("aria-busy");
    }
}
