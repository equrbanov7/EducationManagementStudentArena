// Xatirə divarı: Vətən müharibəsi şəhidlərinin tam siyahısı, şəkil və axtarışla. Zalın üstündə ayrıca səhifə kimi açılır.
// Siyahı memorial/people.json-dadır: [şəkil nömrəsi (0 — şəkil yoxdur), ad, rütbə, qoşun növü, doğum, vəfat]; əvvəl universitetin şəhidləri, sonda itkin düşənlər.
import {el} from "../shared/dom.js";
import {carnation} from "./exhibit_heroes.js";
import {sheet} from "./forms.js";

const STEP = 60;
const DATA = new URL("./memorial/people.json", import.meta.url).href;
const photo = id => new URL(`./memorial/p/${id}.webp`, import.meta.url).href;
const PLAIN = {ə: "e", ı: "i", ş: "s", ç: "c", ö: "o", ü: "u", ğ: "g"};
/** Azərbaycan hərfi olmayan klaviatura ilə də tapılsın: «Celal Islamov» = «Cəlal İslamov». */
export const plain = text => String(text || "").toLocaleLowerCase("az").replace(/[əışçöüğ]/g, c => PLAIN[c]).trim();
/** Hər yazılan söz adın hansısa sözünün əvvəli olmalıdır; sözlərin sırası vacib deyil. */
export function matcher(query) {
    const words = plain(query).split(/\s+/).filter(Boolean);
    return key => words.every(w => key.includes(` ${w}`));
}
const year = date => String(date || "").slice(-4);
export const lifespan = p => (p.missing ? `${year(p.birth)} doğumlu` : `${year(p.birth)}–${year(p.death)}`);

export function readPeople({ours, missing, branches, people}) {
    return people.map(([id, name, rank, branch, birth, death], i) => ({id, name, rank, branch: branches[branch], birth, death, ours: i < ours, missing: i >= people.length - missing, key: ` ${plain(name)}`}));
}

let ready = null;
function loadPeople() {
    ready ??= fetch(DATA, {credentials: "same-origin"}).then(res => { if (!res.ok) throw new Error(String(res.status)); return res.json(); }).then(readPeople);
    ready.catch(() => { ready = null; });
    return ready;
}

function face(p, attrs = {}) {
    if (!p.id) {
        const flower = el("canvas.gx-wall-flower", {width: 320, height: 320, role: "img", "aria-label": `${p.name}, şəkli yoxdur`}), g = flower.getContext("2d");
        if (g) carnation(g, 160, 100, 0.42);
        return flower;
    }
    return el("img", {alt: p.name, width: 320, height: 320, decoding: "async", ...attrs, src: photo(p.id)});
}

function openPerson(root, p) {
    sheet(root, p.name, body => body.append(el("div.gx-wall-person", {}, face(p), el("dl", {}, [
        ["Rütbəsi", p.rank], ["Qoşun növü", p.branch], ["Doğulub", p.birth], [p.missing ? "Taleyi" : "Şəhid olub", p.missing ? "itkin düşüb" : p.death],
    ].filter(([, v]) => v).flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)])), p.ours ? el("p.gx-note", {}, "Universitetimizin şəhidi. Haqqında ətraflı məlumat zaldakı lövhəsindədir.") : null)));
}

export function openWall(root) {
    const box = el("dialog.gx-wall", {"aria-label": "Xatirə divarı"}), close = () => { if (box.open) box.close(); };
    const count = el("p.gx-wall-count", {role: "status"}, "Siyahı açılır…"), grid = el("div.gx-wall-grid");
    const more = el("button.gx-btn", {hidden: true, onclick: () => grow()}, "Daha çox göstər");
    const find = el("input", {type: "search", placeholder: "Ad, soyad və ya ata adı", "aria-label": "Şəhid axtar", autocomplete: "off", oninput: () => draw()});
    const page = el("div.gx-wall-page", {}, el("p.gx-wall-lead", {}, "Allah bütün şəhidlərimizə rəhmət eləsin. 27 sentyabr – 10 noyabr 2020-ci il Vətən müharibəsinin şəhidləri."), grid, more);
    let people = [], rows = [], shown = 0;
    box.append(el("header.gx-wall-head", {}, el("div", {}, el("h3", {}, "Xatirə divarı"), count), find, el("button.gx-x", {"aria-label": "Bağla", onclick: close}, "×")), page);
    const tile = p => el("button.gx-wall-tile", {onclick: () => openPerson(root, p)}, face(p, {loading: "lazy"}), el("strong", {}, p.name), el("span", {}, p.rank), el("span", {}, lifespan(p)), p.ours ? el("em", {}, "Universitetimizin şəhidi") : null);
    function grow() {
        const next = rows.slice(shown, shown + STEP), nodes = [];
        next.forEach((p, i) => { if (p.missing && !rows[shown + i - 1]?.missing) nodes.push(el("h4", {}, "İtkin düşənlər")); nodes.push(tile(p)); });
        shown += next.length; grid.append(...nodes); more.hidden = shown >= rows.length;
        eye?.unobserve(more); eye?.observe(more);      // sürətli sürüşdürəndə düymə hələ görünürsə, növbəti hissə də gəlsin
    }
    function draw() {
        const hit = matcher(find.value), asked = !!find.value.trim();
        rows = asked ? people.filter(p => hit(p.key)) : people; shown = 0; grid.replaceChildren(); page.scrollTop = 0; grow();
        const lost = people.filter(p => p.missing).length;
        count.textContent = !asked ? `${people.length - lost} şəhid, ${lost} itkin` : rows.length ? `${rows.length} nəfər tapıldı` : "Bu adla heç kim tapılmadı. Yalnız soyadı yazıb yoxlayın.";
    }
    async function start() {
        find.disabled = true;
        try { people = await loadPeople(); }
        catch { count.textContent = "Siyahı açılmadı. İnterneti yoxlayın."; grid.replaceChildren(el("button.gx-btn", {onclick: () => { grid.replaceChildren(); count.textContent = "Siyahı açılır…"; start(); }}, "Yenidən yoxla")); return; }
        if (!box.isConnected) return;
        find.disabled = false; draw();
    }
    const eye = window.IntersectionObserver ? new window.IntersectionObserver(seen => { if (seen.some(s => s.isIntersecting) && !more.hidden) grow(); }, {root: page, rootMargin: "900px"}) : null;
    box.addEventListener("close", () => { eye?.disconnect(); box.remove(); });
    box.addEventListener("keydown", e => e.stopPropagation());      // oxlar arxadakı zalı tərpətməsin
    root.append(box); box.showModal();
    return start();
}
