// Giriş zalı (2026-12-27): hər sərgi zalı öz üslubunda bir qapıdır. Xatirə zalı sərgi sayılmır: ayrıca, ən yuxarıda, öz portalı ilə.
import {el} from "../shared/dom.js";

/** Qapının arxasında görünən şəkil. Zalın öz əsərlərindəndir ki, qapı içəridəkini düzgün göstərsin. */
export const VIEWS = {
    history: ["portraits/natavan"], sculpture: ["museum/s_nike"], painting: ["museum/p_pearl"], it: ["portraits/ada"], ai: ["portraits/turing"],
    architecture: ["museum/a_qizqalasi"],
    space: ["museum/k_door"],
    wonders: ["museum/w_door"],
    instruments: ["museum/i_tar"],
    nature: ["museum/n_door"],
    ancient: ["museum/q_door"],
    inventions: ["museum/x_door"],
    cultures: ["museum/u_door"],
    carpet: ["museum/c_door"],
};
export const MEMORIAL = "Xatirə zalı";
const fileUrl = name => new URL(`./${name}.webp`, import.meta.url).href;

/** Zalın qapı altındakı qeydi: əsər sayı, sahibi və (kurator üçün) vəziyyəti. */
export function noteOf(h) {
    const state = h.is_open === false ? "bağlıdır" : h.is_approved === false ? "təsdiq gözləyir" : "";
    return [h.builtin ? "" : h.unit_name || h.curator || "Ümumi zal", h.works ? `${h.works} ${h.solemn ? "lövhə" : "əsər"}` : "hələ boşdur", state].filter(Boolean).join(" · ");
}

export function createLobby({calm, picture, onOpen, onCreate, onWalk, onFreeRoom}) {
    let busy = false;
    const node = el("section.gx-lobby", {hidden: true, "aria-label": "Zallar", tabIndex: -1});

    function view(h) {
        const files = h.view ? [h.view] : VIEWS[h.id], sample = !files && h.sample ? picture(h.sample) : null;
        if (sample) sample.setAttribute("aria-hidden", "true");
        return el("span.gx-door-room", {"aria-hidden": "true"}, ...(files || []).map(name => el("img", {src: name.includes(":") || name.startsWith("/") ? name : fileUrl(name), alt: "", loading: "lazy", decoding: "async", onerror: e => e.currentTarget.remove()})), sample || (files ? "" : el("b", {})));
    }
    /** Qapı açılır, içəri keçid göstərilir, sonra zal yüklənir. */
    async function enter(h, door) {
        if (busy) return;
        busy = true; door.classList.add("is-opening"); node.classList.add("is-leaving"); door.setAttribute("aria-busy", "true");
        if (!calm) await new Promise(done => { setTimeout(done, 420); });
        try { await onOpen(h.id); } finally { busy = false; door.classList.remove("is-opening"); node.classList.remove("is-leaving"); door.removeAttribute("aria-busy"); }
    }
    const door = (h, last) => el(`button.gx-door.is-${h.theme}`, {onclick: e => enter(h, e.currentTarget), "data-hall": h.id},
        el("span.gx-door-sign", {}, el("strong", {}, h.title)),
        el("span.gx-door-frame", {"aria-hidden": "true"}, view(h), el("i.gx-leaf"), el("i.gx-leaf.is-right")),
        el("span.gx-door-note", {}, h.id === last ? el("em", {}, "Son dəfə burada idiniz") : "", el("small", {}, noteOf(h)), h.pending ? el("u", {}, `${h.pending} yoxlanılmalı`) : ""));

    return {
        node,
        get open() { return !node.hidden; },
        /** builtin / halls: zal sətirləri; honor: giriş zalında göstəriləcək əlavə node (ayın işi) və ya null. */
        show({builtin, halls, canCreate, last, honor}) {
            const memorial = builtin.find(h => h.solemn), own = builtin.filter(h => !h.solemn);
            node.replaceChildren(
                memorial ? el("button.gx-portal", {onclick: e => enter(memorial, e.currentTarget), "data-hall": memorial.id},
                    el("span.gx-portal-gate", {"aria-hidden": "true"}, el("img", {src: fileUrl("portraits/xiyaban"), alt: ""}), el("i.gx-leaf"), el("i.gx-leaf.is-right")),
                    el("span.gx-portal-text", {}, el("small", {}, MEMORIAL), el("strong", {}, memorial.title), el("span", {}, "Vətən uğrunda canından keçənlərin xatirəsinə"), el("em", {}, "Zala daxil ol"))) : "",
                el("div.gx-foyer", {},
                    el("div.gx-foyer-head", {}, el("h3", {}, "Sərgi zalları"), el("p", {}, "Qapını seçin və içəri keçin."), onWalk ? el("button.gx-btn.is-primary", {onclick: onWalk}, "Muzeydə gəz") : "", onFreeRoom ? el("button.gx-btn", {onclick: onFreeRoom}, "Sərbəst otaq") : "", canCreate ? el("button.gx-btn", {onclick: onCreate}, "+ Yeni zal") : ""),
                    honor || "",
                    el("div.gx-doors", {}, ...own.map(h => door(h, last)))),
                halls.length ? el("div.gx-foyer", {}, el("div.gx-foyer-head", {}, el("h3", {}, "Müəllim və tələbə zalları")), el("div.gx-doors", {}, ...halls.map(h => door(h, last)))) : "");
            node.hidden = false; node.scrollTop = 0;
        },
        hide() { node.hidden = true; },
    };
}

/** Başlıqdakı açılan menyu. Bütün bəndləri gizlidirsə özü də gizlənir. */
export function createMenu(label, items) {
    const list = el("div.gx-menu-list", {hidden: true}, ...items);
    const set = open => { list.hidden = !open; button.setAttribute("aria-expanded", String(open)); };
    const button = el("button.gx-btn.gx-menu-toggle", {"aria-expanded": "false", onclick: () => set(list.hidden)}, label, el("i", {"aria-hidden": "true"}, "▾"));
    const node = el("div.gx-menu", {}, button, list);
    list.addEventListener("click", e => { if (e.target.closest("button")) set(false); });
    node.addEventListener("keydown", e => { if (e.key === "Escape" && !list.hidden) { e.stopPropagation(); set(false); button.focus(); } });
    node.addEventListener("focusout", e => { if (e.relatedTarget && !node.contains(e.relatedTarget)) set(false); });
    const away = e => { if (!node.contains(e.target)) set(false); };
    document.addEventListener("pointerdown", away);
    return {node, add(item) { list.append(item); }, sync() { node.hidden = [...list.children].every(item => item.hidden); }, destroy() { document.removeEventListener("pointerdown", away); }};
}
