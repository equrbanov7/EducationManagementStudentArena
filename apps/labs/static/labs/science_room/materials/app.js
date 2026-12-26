// «Materiallar» — dəhlizdəki sətir (yükləmə və təsdiq növbəsi) və təcrübə səhifəsindəki düymə.
// Qabıqdan (room.js) yalnız «lab:open» hadisəsini dinləyir; sərgi zalı eyni hissələri özü çağırır.
import {el} from "../shared/dom.js";
import {createApi} from "./api.js";
import {button, materialList, placeSheet, sheet, uploader} from "./ui.js";

const mounted = new WeakSet();
const HALL_NAMES = {history: "Tariximizin simaları", heroes: "Şəhidlər və Milli Qəhrəmanlar", sculpture: "Heykəllər muzeyi", painting: "Məşhur tablolar", it: "Rəqəmsal əsr", ai: "Süni intellektin yolu", carpet: "Azərbaycan xalçaları", cultures: "Dünya xalqları", inventions: "Dünyanı dəyişən ixtiralar", ancient: "Qədim dünya", nature: "Təbiət tarixi", instruments: "Musiqi alətləri", architecture: "Azərbaycan memarlığı", wonders: "Dünyanın möcüzələri", illusions: "İllüziyalar otağı", space: "Kosmos zalı"};

export function setupMaterials(root) {
    const strip = root?.querySelector("[data-materials]"), tool = root?.querySelector("[data-materials-tool]");
    if (!strip || !tool || mounted.has(strip)) return;
    mounted.add(strip);
    const asked = new URLSearchParams(location.search).get("materials") === "1";   // bildirişdən gələn keçid; qabıq ünvanı sonra təmizləyir
    const host = root.querySelector(".sr-room"), count = strip.querySelector("[data-materials-waiting]"), badge = tool.querySelector("[data-materials-count]");
    const csrf = () => window.EMSCore?.getCsrfToken?.() || document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] || root.dataset.csrf || "";
    const api = createApi({base: root.dataset.materialsUrl, csrf, readOnly: root.dataset.viewAs === "1"});
    const labs = [...root.querySelectorAll(".sr-card[data-experiment]")].map(card => ({id: `lab:${card.dataset.experiment}`, name: card.querySelector("strong")?.textContent.trim() || card.dataset.experiment, group: card.querySelector(".sr-subject")?.textContent.trim() || ""}));
    let info = {counts: {}, can_add: false, is_approver: false, waiting: 0}, current = "", places = null;

    function toast(text, {kind = ""} = {}) {
        const box = el(`div.mt-toast${kind ? `.is-${kind}` : ""}`, {role: "status"}, text);
        ([...document.querySelectorAll("dialog[open]")].pop() || document.fullscreenElement || host).append(box);
        window.setTimeout(() => box.remove(), 4200);
    }
    function mark() {
        strip.hidden = !(info.can_add || info.is_approver);
        count.hidden = !info.waiting; count.textContent = info.waiting ? `${info.waiting} təsdiq gözləyir` : "";
        const n = info.counts[current] || 0;
        tool.hidden = !current || current === "design_gallery" || !(n || info.can_add);   // sərginin öz düyməsi var
        badge.hidden = !n; badge.textContent = String(n);
    }
    async function reload() { try { info = await api.summary(); mark(); } catch { /* otaq materialsız da işləyir */ } }

    /** Bütün yerlər: hazır zallar, onların lövhələri və təcrübələr (sərgi faylları yalnız pəncərə açılanda yüklənir). */
    async function allPlaces() {
        if (places) return places;
        const {BUILTIN} = await import("../gallery/demo.js");
        const halls = Object.keys(HALL_NAMES).flatMap(key => [{id: `hall:${key}`, name: "Bütün zal", group: `Sərgi: ${HALL_NAMES[key]}`}, ...BUILTIN[key].works.map(w => ({id: `exhibit:${w.id}`, name: w.title, group: `Sərgi: ${HALL_NAMES[key]}`}))]);
        return (places = [...halls, ...labs]);
    }
    const placeName = id => { const p = places?.find(x => x.id === id); return p ? `${p.group}, ${p.name}` : id.startsWith("work:") ? "Sərgi əsəri" : id; };

    function hallRow(hall) {
        const url = new URL(root.dataset.pageUrl, location.origin);
        url.search = new URLSearchParams({room: "design", open: "design_gallery", hall: hall.id});
        const state = [hall.is_approved ? "" : "zal təsdiq gözləyir", hall.pending ? `${hall.pending} əsər yoxlanılmalı` : ""].filter(Boolean).join(", ");
        return el("article.mt-card.is-hall", {}, el("h4", {}, hall.title), el("p.mt-meta", {}, ["Sərgi zalı", hall.curator, hall.unit_name].filter(Boolean).join(" · ")), el("p.mt-state.is-pending", {}, state), el("a.mt-link", {href: url.href, target: "_blank", rel: "noopener"}, "Zala bax və təsdiqlə ↗"));
    }
    function manager(tab = info.is_approver && info.waiting ? "queue" : "add") {
        const {body} = sheet(host, "Materiallar", {wide: true, onClose: reload});
        const tabs = [info.is_approver && ["queue", "Təsdiq gözləyənlər"], info.can_add && ["add", "Yeni material"], info.can_add && ["mine", "Yüklədiklərim"]].filter(Boolean);
        const bar = el("div.mt-tabs", {role: "tablist"}), panel = el("div.mt-panel", {role: "tabpanel"});
        const views = {
            async queue() {
                const data = await api.queue(), n = data.halls.length + data.materials.length;
                return n ? [...(data.halls.length ? [el("div.mt-list", {}, data.halls.map(hallRow))] : []), materialList(host, api, data.materials, {placeName, toast, onChange: () => show("queue")})] : [el("p.mt-empty", {}, "Təsdiq gözləyən material yoxdur.")];
            },
            add: () => [uploader(api, {places, toast, onDone: () => show("mine")})],
            async mine() {
                const {materials} = await api.mine();
                return [materials.length ? materialList(host, api, materials, {placeName, toast, onChange: () => show("mine")}) : el("p.mt-empty", {}, "Hələ material yükləməmisiniz.")];
            },
        };
        async function show(id) {
            bar.replaceChildren(...tabs.map(([key, label]) => el("button.mt-tab", {role: "tab", "aria-selected": String(key === id), onclick: () => show(key)}, label)));
            panel.replaceChildren(el("p.mt-hint", {role: "status"}, "Yüklənir…"));
            try { await allPlaces(); panel.replaceChildren(...await views[id]()); } catch (err) { panel.replaceChildren(el("p.mt-error", {}, err.message), button("Yenidən cəhd et", () => show(id), "ghost")); }
        }
        body.append(bar, panel);
        show(tabs.some(([key]) => key === tab) ? tab : tabs[0][0]);
    }

    strip.querySelector("[data-materials-open]").addEventListener("click", () => manager());
    tool.addEventListener("click", () => placeSheet(host, api, `lab:${current}`, `Materiallar: ${labs.find(l => l.id === `lab:${current}`)?.name || ""}`, {toast, onClose: touched => { if (touched) reload(); }}));
    root.addEventListener("lab:open", e => { current = e.detail.experiment; mark(); });
    reload().then(() => {
        if (asked && !strip.hidden) manager();
    });
}

document.querySelectorAll("[data-science-room]").forEach(setupMaterials);
document.addEventListener("profile:section:loaded", event => {
    if (event.detail?.section === "science-room") setupMaterials(event.detail.panel);
});
