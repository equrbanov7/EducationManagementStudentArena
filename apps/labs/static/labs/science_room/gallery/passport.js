// «Muzey pasportu»: hər hazır zal üçün bir möhür. Zalda ən azı 5 fərqli əsərin kartı açılanda vurulur; xal və yarış yoxdur.
// Hər şey otağın adi vəziyyəti ilə saxlanılır (host.saved.passport), zalların siyahısı və sayı host.builtin-dən gəlir. Xatirə zalı pasportda yoxdur.
import {el} from "../shared/dom.js";
import {canvasOf, wrapText} from "./themes.js";

export const NEED = 5, PER_PAGE = 4;
const NS = "http://www.w3.org/2000/svg", INKS = ["#a63d22", "#24507a", "#2f6b4a"], SERIF = 'Georgia, "Times New Roman", serif', NOTE_MS = 5000;
const dot = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
/** Zalların işarələri: 48 × 48 sahədə xətlə çəkilir. Burada olmayan zal muzey binasını alır. */
const SIGNS = {
    history: "M15 8h22a4 4 0 0 1 4 4v3h-8M33 15v21a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4v-3h18v3a4 4 0 0 0 4 4M15 8a4 4 0 0 0-4 4v21M17 16h10M17 22h10M17 28h7",
    sculpture: `${dot(24, 13, 7)}M20 19v5c-5 1-10 4-10 12h28c0-8-5-11-10-12v-5M17 36v6h14v-6`,
    painting: `M6 9h36v30H6zM10 13h28v22H10zM10 31l9-9 7 7 5-4 7 6${dot(31, 19, 2.5)}`,
    it: "M14 14h20v20H14zM20 20h8v8h-8zM18 14V7M24 14V7M30 14V7M18 41v-7M24 41v-7M30 41v-7M14 18H7M14 24H7M14 30H7M41 18h-7M41 24h-7M41 30h-7",
    ai: `${dot(9, 14, 3.5)}${dot(9, 34, 3.5)}${dot(24, 9, 3.5)}${dot(24, 24, 3.5)}${dot(24, 39, 3.5)}${dot(39, 24, 3.5)}M12 13l9-3M12 16l9 6M11 17l11 19M12 32l9-6M12 35l9 3M11 31l11-19M27 11l10 10M28 24h7M27 37l10-10`,
    demo: `${dot(15, 16, 8)}M27 8h15v15H27zM24 27l10 15H14z`,
    carpet: "M9 8h30v32H9zM13 12h22v24H13zM24 14l8 10-8 10-8-10zM24 20l3 4-3 4-3-4zM12 8V4M18 8V4M24 8V4M30 8V4M36 8V4M12 44v-4M18 44v-4M24 44v-4M30 44v-4M36 44v-4",
    architecture: "M6 42h36M10 42V21C10 12 19 9 24 4c5 5 14 8 14 17v21M17 42V27c0-5 5-7 7-10 2 3 7 5 7 10v15",
    instruments: `M24 21c-5 0-7 3-5 7-8 2-8 15 5 15s13-13 5-15c2-4 0-7-5-7zM24 21V4M20 4h8M18 8h12M18 12h12${dot(24, 35, 3)}`,
    space: `${dot(24, 24, 10)}M15.500 29C8 34 4 38 5.500 40 8 43 19 36 29 27S45 10 42.500 7.500C41 6 36 9 30.500 13M9 8v6M6 11h6M39 34v6M36 37h6`,
    nature: "M9 39C5 18 18 7 41 7c1 23-10 36-32 32zM5 43l25-25M17 31V20M17 31h12M23 25v-9M23 25h9",
    ancient: "M18 5h12M20 5v8c-11 4-11 17 0 27h8c11-10 11-23 0-27V5M17 43h14M20 9c-9-2-11 7-8 12M28 9c9-2 11 7 8 12M13 24h22M14 29h20",
    inventions: "M18 33c0-5-7-7-7-15a13 13 0 0 1 26 0c0 8-7 10-7 15zM19 38h10M21 43h6M19 20l5 4 5-4M24 24v9",
    wonders: `M3 41l17-28 17 28zM20 13l6 28M29 27l5-8 12 22h-9${dot(38, 9, 3.5)}`,
    cultures: `${dot(24, 12, 6)}M13 40c0-11 4-18 11-18s11 7 11 18z${dot(8, 19, 4)}${dot(40, 19, 4)}M13 27c-1-1-3-2-5-2-4 0-6 5-6 12h7M35 27c1-1 3-2 5-2 4 0 6 5 6 12h-7`,
    illusions: `M5 5h38v38H5zM24 5l19 19-19 19L5 24zM14.500 14.500h19v19h-19zM24 14.500l9.500 9.500-9.500 9.500-9.500-9.500z${dot(24, 24, 2)}`,
};
const OTHER = "M5 18L24 6l19 12zM10 18v18M19 18v18M29 18v18M38 18v18M7 36h34M4 42h40";
export const signOf = id => (Object.hasOwn(SIGNS, id) ? SIGNS[id] : OTHER);

// ── qaydalar (DOM-suz) ────────────────────────────────────────────────────────
const plain = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
/** Pasporta düşən zallar: bütün hazır zallar, xatirə zalından başqa. */
export const hallsOf = builtin => (builtin || []).filter(b => b?.hall && !b.hall.solemn && b.hall.id !== "heroes" && b.works?.length);
/** Saxlanan vəziyyət: {seen: {zal: [əsər id-ləri]}, stamps: {zal: "2026-12-27"}}, pozuq dəyərlər atılır. */
export function cleanPassport(saved) {
    const src = plain(saved), seen = {}, stamps = {}, good = id => id.length < 64 && id !== "heroes";
    for (const [id, day] of Object.entries(plain(src.stamps)).slice(0, 60)) if (good(id) && /^\d{4}-\d{2}-\d{2}$/.test(day)) stamps[id] = day;
    for (const [id, list] of Object.entries(plain(src.seen)).slice(0, 60)) if (good(id) && !stamps[id] && Array.isArray(list)) { const ids = [...new Set(list)].filter(x => typeof x === "string" && x.length < 80).slice(0, NEED); if (ids.length) seen[id] = ids; }
    return {seen, stamps};
}
export const needOf = works => Math.min(NEED, works.length);
export const dayText = iso => iso.split("-").reverse().join(".");
export function pagesOf(list, size = PER_PAGE) { const out = []; for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size)); return out; }

// ── möhür (SVG) ───────────────────────────────────────────────────────────────
let serial = 0;
function svg(tag, attrs, ...children) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    node.append(...children);
    return node;
}
/** Vurulmuş möhür; `day` yoxdursa boş yer: qırıq dairə və solğun işarə. Rəng atributdadır ki, PNG-də də eyni olsun. */
export function stampOf(hall, index = 0, day = "") {
    const ink = day ? INKS[index % INKS.length] : "#a2977f", sign = svg("path", {d: signOf(hall.id), transform: "translate(35 35) scale(1.04)", "stroke-width": 2, opacity: day ? 1 : 0.55});
    const root = svg("svg", {xmlns: NS, viewBox: "0 0 120 120", width: 120, height: 120, "aria-hidden": "true", fill: "none", stroke: ink, "stroke-linecap": "round", "stroke-linejoin": "round"});
    if (!day) { root.append(svg("circle", {cx: 60, cy: 60, r: 55, "stroke-width": 1.6, "stroke-dasharray": "5 6"}), sign); return root; }
    const id = `gx-pass-arc-${++serial}`, name = hall.title.toLocaleUpperCase("az"), arc = (key, d) => svg("path", {id: `${id}${key}`, d, stroke: "none"});
    const text = (key, value, size) => { const line = svg("textPath", {href: `#${id}${key}`, startOffset: "50%"}, value); return svg("text", {fill: ink, stroke: "none", "font-family": SERIF, "font-weight": 700, "font-size": size.toFixed(1), "text-anchor": "middle"}, line); };
    const rim = [{"stroke-width": 2.6}, {"stroke-width": 3.4, "stroke-dasharray": "0.1 5.4"}, {"stroke-width": 1.4}][index % 3];
    root.append(svg("g", {transform: `rotate(${[-7, 5, -3, 8, -5][index % 5]} 60 60)`},
        svg("circle", {cx: 60, cy: 60, r: 57, ...rim}), index % 3 ? svg("circle", {cx: 60, cy: 60, r: 53.5, "stroke-width": 1}) : "", svg("circle", {cx: 60, cy: 60, r: 37, "stroke-width": 1.2}),
        arc("a", "M18.700 71.100A42.800 42.800 0 1 1 101.300 71.100"), arc("b", "M22.500 91.500A49 49 0 0 0 97.500 91.500"),
        text("a", name, Math.min(8.6, 172 / Math.max(1, name.length * 0.82))), text("b", dayText(day), 8), sign));
    return root;
}
function imageOf(node) {
    return new Promise((ok, fail) => {
        const img = new Image();
        img.onload = () => ok(img); img.onerror = () => fail(new Error("Möhür çəkilmədi."));
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(node))}`;
    });
}
/** Dolu pasportun vərəqi (kətan). rows: [{hall, day}] */
async function sheetOf(rows) {
    const cols = rows.length > 12 ? 5 : rows.length > 4 ? 4 : Math.max(2, rows.length), W = 1600, cell = (W - 200) / cols, high = cell + 70, H = Math.round(330 + Math.ceil(rows.length / cols) * high + 60);
    const big = rows.map((r, i) => { const node = stampOf(r.hall, i, r.day); node.setAttribute("width", "480"); node.setAttribute("height", "480"); return imageOf(node); }), pictures = await Promise.all(big);
    return canvasOf(W, H, g => {
        g.fillStyle = "#fffdf9"; g.fillRect(0, 0, W, H);
        g.strokeStyle = INKS[0]; g.lineWidth = 6; g.strokeRect(34, 34, W - 68, H - 68); g.lineWidth = 2; g.strokeRect(48, 48, W - 96, H - 96);
        g.fillStyle = "#23201b"; g.textAlign = "center"; g.textBaseline = "top";
        g.font = `700 84px ${SERIF}`; g.fillText("Muzey pasportu", W / 2, 104);
        g.font = `400 34px ${SERIF}`; g.fillStyle = "#655e53"; g.fillText("Virtual sərgi, WCU E-Universitet", W / 2, 212);
        rows.forEach((r, i) => {
            const row = Math.floor(i / cols), inRow = Math.min(cols, rows.length - row * cols), x = W / 2 + ((i % cols) - (inRow - 1) / 2) * cell, y = 300 + row * high, size = cell * 0.84;
            g.drawImage(pictures[i], x - size / 2, y, size, size);
            g.fillStyle = "#23201b"; g.font = `700 ${cols > 4 ? 25 : 29}px ${SERIF}`; wrapText(g, r.hall.title, cell - 24, 2).forEach((line, n) => g.fillText(line, x, y + size + 14 + n * 34));
        });
    });
}

export function createPassport(host) {
    const saved = cleanPassport(host.saved?.passport), halls = hallsOf(host.builtin), ids = new Set(halls.map(b => b.hall.id));
    const button = el("button.gx-btn", {onclick: open, title: "Gəzdiyiniz zalların möhürləri"}, "Muzey pasportu");
    let box = null, note = null, timer = 0;
    const done = () => halls.filter(b => saved.stamps[b.hall.id]).length, full = () => halls.length > 0 && done() === halls.length;
    const today = () => new Date().toLocaleDateString("sv-SE");

    /** app.js kart hər açılanda cardButton(work) çağırır: pasport baxılan əsəri burada sayır, karta düymə əlavə etmir. */
    function visit(work) {
        const id = host.hall()?.id;
        if (!work || host.readOnly || !ids.has(id) || saved.stamps[id] || (work.status && work.status !== "approved")) return [];
        const seen = saved.seen[id] ||= [], key = String(work.id);
        if (seen.includes(key)) return [];
        seen.push(key);
        if (seen.length >= needOf(halls.find(b => b.hall.id === id).works)) { saved.stamps[id] = today(); delete saved.seen[id]; tell(id); }
        host.changed?.();
        return [];
    }
    function hush() { clearTimeout(timer); note?.remove(); note = null; }
    function tell(id) {
        const index = halls.findIndex(b => b.hall.id === id), {hall} = halls[index], more = full() ? "Bütün möhürlər yığıldı. Pasportu şəkil kimi yükləyə bilərsiniz." : `Pasportunuzda ${done()} / ${halls.length} möhür var.`;
        hush();
        note = el("div.gx-pass-note", {}, stampOf(hall, index, saved.stamps[id]), el("p", {}, el("strong", {}, `Yeni möhür: ${hall.title}`), el("span", {}, more)));
        host.main.append(note); timer = setTimeout(hush, NOTE_MS);
        // Kart açılanda app.js əsərin adını elan edir; möhür xəbəri ondan sonra gəlir ki, itməsin.
        setTimeout(() => host.ctx?.announce?.(`Yeni möhür: ${hall.title}. ${more}`), 1200);
    }

    // ── pasport pəncərəsi ─────────────────────────────────────────────────
    function entry({hall, works}, index) {
        const day = saved.stamps[hall.id], here = host.hall()?.id === hall.id, count = saved.seen[hall.id]?.length || 0;
        return el(`li.gx-pass-entry${day ? ".is-stamped" : ""}`, {}, stampOf(hall, index, day), el("strong", {}, hall.title),
            el("small", {}, day ? `Möhür: ${dayText(day)}` : count ? `Baxılıb: ${count} / ${needOf(works)} əsər` : "Hələ möhür yoxdur"),
            here ? el("span.gx-pass-here", {}, "Bu zaldasınız") : el("button.gx-btn", {"aria-label": `Zala keç: ${hall.title}`, onclick: () => { box?.close(); host.openHall(hall.id); }}, "Zala keç"));
    }
    function open() {
        if (box) return;
        host.stopTour?.(); hush();
        const opener = document.activeElement, indexed = halls.map((b, i) => entry(b, i)), pages = pagesOf(indexed), at = Math.max(0, halls.findIndex(b => b.hall.id === host.hall()?.id));
        const book = el("div.gx-pass-book", {tabIndex: 0, role: "group", "aria-label": "Pasportun səhifələri"}, pages.map((list, i) => el("section.gx-pass-page", {"aria-label": `Səhifə ${i + 1}`}, el("ul", {}, list), el("i", {"aria-hidden": "true"}, String(i + 1)))),
            pages.length % 2 ? el("div.gx-pass-page.is-blank", {"aria-hidden": "true"}) : null);
        const place = el("span", {role: "status"}), prev = el("button.gx-round", {"aria-label": "Əvvəlki səhifə", onclick: () => flip(-1)}, "‹"), next = el("button.gx-round", {"aria-label": "Növbəti səhifə", onclick: () => flip(1)}, "›");
        const pager = el("div.gx-pass-pager", {}, prev, place, next);
        const load = el("button.gx-btn.is-primary", {onclick: download, hidden: !full()}, "Pasportu yüklə (PNG)");
        const mine = box = el("dialog.gx-pass", {"aria-labelledby": "gx-pass-title"},
            el("header.gx-pass-head", {}, el("div", {}, el("h3", {id: "gx-pass-title", tabIndex: -1}, "Muzey pasportu"), el("p", {}, full() ? "Bütün zalların möhürü yığılıb." : `Zalda ${NEED} fərqli əsərin kartını açın, möhür özü vurulacaq.`)),
                el("strong.gx-pass-count", {}, `${done()} / ${halls.length}`, el("small", {}, "möhür")), el("button.gx-x", {"aria-label": "Pasportu bağla", onclick: () => mine.close()}, "×")),
            book, el("footer.gx-pass-foot", {}, pager, load));
        // Səhifələr adi üfüqi sürüşmədir: telefonda barmaqla, kompüterdə düymə və oxlarla çevrilir.
        const wide = () => book.clientWidth || 1, total = () => Math.max(1, Math.round(book.scrollWidth / wide())), now = () => Math.min(total() - 1, Math.round(book.scrollLeft / wide()));
        const mark = () => { const n = total(), i = now(), label = n > 1 ? `Vərəq ${i + 1} / ${n}` : ""; if (place.textContent !== label) place.textContent = label; prev.disabled = i <= 0; next.disabled = i >= n - 1; pager.hidden = n < 2; };
        const flip = way => { const to = Math.min(total() - 1, Math.max(0, now() + way)); book.scrollTo({left: to * wide(), behavior: host.calm ? "auto" : "smooth"}); };
        book.addEventListener("scroll", mark, {passive: true});
        mine.addEventListener("keydown", e => { e.stopPropagation(); const way = {ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1}[e.key]; if (way) { e.preventDefault(); flip(way); } });
        const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(mark) : null;
        mine.addEventListener("close", () => { watcher?.disconnect(); mine.remove(); box = null; if (opener?.isConnected && opener.offsetParent) opener.focus(); else host.scene?.()?.canvas?.focus({preventScroll: true}); });
        host.root.append(mine); mine.showModal(); watcher?.observe(book);
        mine.querySelector("h3").focus({preventScroll: true});
        const page = book.children[Math.floor(at / PER_PAGE)];
        if (page) book.scrollLeft = Math.floor((page.offsetLeft - book.offsetLeft) / wide() + 0.01) * wide();
        mark();
    }
    async function download(e) {
        const press = e.currentTarget;
        press.disabled = true;
        try {
            const canvas = await sheetOf(halls.map(({hall}) => ({hall, day: saved.stamps[hall.id]}))), blob = await new Promise(ok => canvas.toBlob(ok, "image/png"));
            if (!blob) throw new Error("PNG alınmadı");
            const url = URL.createObjectURL(blob), link = el("a", {href: url, download: "muzey-pasportu.png", hidden: true});
            host.root.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
        } catch (err) { console.warn("Pasport şəkli hazırlanmadı", err); box?.close(); host.ctx?.toast?.("Pasportun şəkli hazırlanmadı. Yenidən cəhd edin.", {kind: "warn"}); }
        press.disabled = false;
    }
    function hallChanged() { hush(); box?.close(); button.hidden = !halls.length || Boolean(host.hall()?.solemn); }
    hallChanged();
    return {button, cardButton: visit, open, hallChanged, save: () => saved, destroy() { hush(); box?.close(); button.remove(); }};
}
