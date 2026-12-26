// «Müqayisə et»: iki əsər yan-yana — eyni vaxtda böyüyən şəkillər, məlumat cədvəli, əsas rənglər və real ölçü nisbəti.
import {el, segmented} from "../shared/dom.js";
import {drawn, loadPhotos} from "./photos.js";
import {openHalls, yearOf} from "./timeline_data.js";

/** Hazır cütlüklər: [birinci, ikinci, ad, nəyə baxmalı]. Fikirlər əsərlərin öz izahlarına əsaslanır. */
export const PAIRS = [
    ["painting-wave", "painting-ninth", "İki dalğa", "Biri kağızda çap, o biri yağlı boya. Hansı dalğada insan daha kiçik görünür?"],
    ["painting-starry", "painting-scream", "Göy üzü hərəkətdə", "İki əsərin arasında dörd il var. Göyün xətlərini və rənglərini tutuşdurun."],
    ["painting-monalisa", "painting-pearl", "İki baxış", "Birində işıq kölgəyə tüstü kimi keçir, o birində tünd fonda parlayır."],
    ["painting-gayumars", "painting-athens", "İki məclis", "Təbriz miniatürü və İtaliya freskası: adamlar səhnəyə necə yerləşdirilib, dərinlik necə qurulub?"],
    ["sculpture-azad", "sculpture-statue", "Azadlığın iki obrazı", "Bakıda və Nyu-Yorkda azadlığı qadın fiquru göstərir. Hərəkətləri nə deyir?"],
    ["painting-adam", "sculpture-david", "Bir ustanın iki işi", "Mikelancelo eyni bədəni boya ilə və mərmərlə necə qurur?"],
    ["sculpture-nike", "sculpture-milo", "İtmiş qollar", "İki yunan heykəli, ikisi də Luvrdadır. Biri hərəkətdə, o biri sakit durur."],
    ["painting-impression", "painting-lilies", "Mone 34 il sonra", "Birində üfüq və günəş var, o birində nə sahil, nə üfüq. Su necə çəkilib?"],
];
const PAGE = 24, HUMAN = 170, MAX = 8;
const LETTERS = {ə: "e", ı: "i", ö: "o", ü: "u", ş: "s", ç: "c", ğ: "g"};
/** Axtarış açarı: böyük-kiçik hərf və «ə/e», «ı/i» fərqi nəzərə alınmır. */
export const foldText = s => String(s || "").toLocaleLowerCase("az").replace(/[əıöüşçğ]/g, c => LETTERS[c]).normalize("NFD").replace(/\p{M}/gu, "");

// ── ölçü ──────────────────────────────────────────────────────────────────────
const num = s => Number(s.replace(",", "."));
const cm = (n, unit) => Math.round(num(n) * {mm: 0.1, sm: 1, m: 100}[unit] * 100) / 100;
/**
 * Ölçü mətnindən santimetrlə real ölçü: {h, w (bilinmirsə 0), flat} və ya null. «A × B» — hündürlük × en;
 * yastı əsərdə (tablo, xalça) sıra şəklin nisbəti ilə yoxlanır. Brauzerdə çəkilmiş lövhənin real ölçüsü yoxdur.
 */
export function sizeOf(work) {
    const text = String(work.dims || ""), flat = !/^(sculpture|architecture|instruments)-/.test(String(work.id)), N = "(\\d+(?:,\\d+)?)";
    if (!text) return work.draw || !(work.width_cm > 0) || !(work.ratio > 0) ? null : {h: Math.round(work.width_cm * work.ratio), w: Number(work.width_cm), flat: true};
    const two = text.match(new RegExp(`${N}\\s*[×x]\\s*${N}(?:\\s*[×x]\\s*${N})?\\s*(mm|sm|m)(?!\\p{L})`, "u"));
    if (two) {
        const h = cm(two[1], two[4]), w = cm(two[2], two[4]), off = (a, b) => Math.abs(Math.log(a / b / work.ratio));
        return flat && work.ratio > 0 && off(w, h) + 0.05 < off(h, w) ? {h: w, w: h, flat} : {h, w, flat};
    }
    const part = word => text.match(new RegExp(`${word}\\s+(?:təx\\.\\s*)?${N}\\s*(mm|sm|m)(?!\\p{L})`, "u"));
    const wide = part("(?:eni|uzunluğu)"), tall = part("(?:hündürlüyü|heykəl|ucası|postamentlə|altlıqla)"), w = wide ? cm(wide[1], wide[2]) : 0;
    if (tall) return {h: cm(tall[1], tall[2]), w, flat};
    return w && flat && work.ratio > 0 ? {h: Math.round(w * work.ratio), w, flat} : null;
}
export const lengthText = v => (v >= 100 ? `${String(Math.round(v) / 100).replace(".", ",")}\u00a0m` : `${String(Math.round(v * 10) / 10).replace(".", ",")}\u00a0sm`);
/** Ən böyük miqyas (piksel / sm): hamısı eni və hündürlüyü ilə sığır, dar sütunun da yazısına yer qalır. */
export function fitScale(boxes, width, height, least = 0) {
    let low = 0, high = height / Math.max(...boxes.map(b => b.h));
    const wide = k => boxes.reduce((sum, b) => sum + Math.max(least, b.w * k), 0);
    if (wide(high) <= width) return high;
    for (let i = 0; i < 40; i++) { const mid = (low + high) / 2; if (wide(mid) <= width) low = mid; else high = mid; }
    return low;
}

// ── rəng ──────────────────────────────────────────────────────────────────────
function lab(r, g, b) {
    const [x, y, z] = [r, g, b].map(v => { const c = v / 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; }), f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const X = f((0.4124 * x + 0.3576 * y + 0.1805 * z) / 0.95047), Y = f(0.2126 * x + 0.7152 * y + 0.0722 * z), Z = f((0.0193 * x + 0.1192 * y + 0.9505 * z) / 1.08883);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
/** Rəngin sadə adı (ekran oxuyucusu və ipucu üçün). */
export function colorName([r, g, b]) {
    const [L, A, B] = lab(r, g, b), chroma = Math.hypot(A, B), hue = (Math.atan2(B, A) * 180 / Math.PI + 360) % 360;
    if (chroma < 9) return L < 18 ? "qara" : L > 88 ? "ağ" : L < 40 ? "tünd boz" : L > 68 ? "açıq boz" : "boz";
    const warm = hue >= 20 && hue < 95, base = warm && L < 50 && chroma < 55 ? "qəhvəyi" : hue < 20 || hue >= 345 ? (L > 62 ? "çəhrayı" : "qırmızı") : hue < 45 ? "qırmızı" : hue < 72 ? "narıncı" : hue < 105 ? "sarı" : hue < 175 ? "yaşıl" : hue < 225 ? "firuzəyi" : hue < 312 ? "göy" : "bənövşəyi";
    return `${L < 30 ? "tünd " : L > 72 ? "açıq " : ""}${base}`;
}
/** Piksellərdən (RGBA) əsas rənglər: {colors: [{rgb, share}] çoxdan aza, light: orta işıqlıq 0…100}. Boş şəkildə null. */
export function paletteOf(data, count = 6) {
    const bins = new Map();
    let total = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4), bin = bins.get(key) || [0, 0, 0, 0];
        bin[0] += data[i]; bin[1] += data[i + 1]; bin[2] += data[i + 2]; bin[3] += 1; bins.set(key, bin); total += 1;
    }
    if (!total) return null;
    const all = [...bins.values()].map(([r, g, b, n]) => ({sum: [r, g, b], n, lab: lab(r / n, g / n, b / n)})).sort((a, b) => b.n - a.n), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const picks = [];
    for (const gap of [24, 14]) for (const bin of all) if (picks.length < count && picks.every(p => far(p.lab, bin.lab) > gap)) picks.push({lab: bin.lab, sum: [0, 0, 0], n: 0});
    for (const bin of all) { const p = picks.reduce((best, c) => (far(c.lab, bin.lab) < far(best.lab, bin.lab) ? c : best)); p.n += bin.n; bin.sum.forEach((v, i) => { p.sum[i] += v; }); }
    return {colors: picks.map(p => ({rgb: p.sum.map(v => Math.round(v / p.n)), share: p.n / total})).sort((a, b) => b.share - a.share), light: all.reduce((sum, b) => sum + b.lab[0] * b.n, 0) / total};
}
/** Şəkil node-undan rənglər. Başqa originin şəkli oxunmur: xəta yox, null. */
function readColors(node) {
    try {
        const w = node.naturalWidth || node.width, h = node.naturalHeight || node.height, k = Math.min(1, 96 / Math.max(w, h));
        if (!w || !h) return null;
        const c = el("canvas", {width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k))}), g = c.getContext("2d", {willReadFrequently: true});
        g.drawImage(node, 0, 0, c.width, c.height);
        return paletteOf(g.getImageData(0, 0, c.width, c.height).data);
    } catch { return null; }
}
const loaded = node => (node.tagName !== "IMG" || (node.complete && node.naturalWidth) ? Promise.resolve() : new Promise(done => { node.addEventListener("load", done, {once: true}); node.addEventListener("error", done, {once: true}); }));

/** Təxminən neçə il ara var; şəxslərin portretində (il doğum tarixidir) və ili bilinməyəndə null. */
export function yearsApart(a, b) {
    const x = a.role ? null : yearOf(a.year), y = b.role ? null : yearOf(b.year);
    return x === null || y === null ? null : Math.round(Math.abs(x - y)) - (x < 0 !== y < 0 ? 1 : 0);
}
const between = (v, a, b) => Math.min(b, Math.max(a, v));

/** İki şəkli birlikdə böyüdür: eyni miqyas və şəklin eyni nisbi nöqtəsi. onScale(k) düymələri yeniləyir. */
function syncZoom(panes, pictures, onScale) {
    const state = {k: 1, x: 0.5, y: 0.5}, touches = new Map();
    let pinch = 0;
    const slack = (pane, pic, side) => { const size = pic[side === "x" ? "offsetWidth" : "offsetHeight"] * state.k, room = pane[side === "x" ? "clientWidth" : "clientHeight"]; return size > room ? room / size / 2 : 0.5; };
    const hold = (v, side) => { const s = Math.min(...panes.map((p, i) => slack(p, pictures[i], side))); return between(v, s, 1 - s); };
    function put() {
        state.x = hold(state.x, "x"); state.y = hold(state.y, "y");
        panes.forEach((pane, i) => {
            const pic = pictures[i], sx = slack(pane, pic, "x"), sy = slack(pane, pic, "y"), x = between(state.x, sx, 1 - sx), y = between(state.y, sy, 1 - sy);
            pic.style.setProperty("transform", `translate(${(0.5 - x) * pic.offsetWidth * state.k}px, ${(0.5 - y) * pic.offsetHeight * state.k}px) scale(${state.k})`);
            pane.classList.toggle("is-zoomed", state.k > 1);
        });
        onScale(state.k);
    }
    /** (dx, dy) — nöqtənin çərçivənin mərkəzindən məsafəsi; böyüdəndə həmin nöqtə yerində qalır. */
    function scale(to, i = 0, dx = 0, dy = 0) {
        const k = between(to, 1, MAX), pic = pictures[i], w = pic.offsetWidth || 1, h = pic.offsetHeight || 1;
        state.x += dx / w * (1 / state.k - 1 / k); state.y += dy / h * (1 / state.k - 1 / k); state.k = k; put();
    }
    const move = (i, dx, dy) => { state.x -= dx / ((pictures[i].offsetWidth || 1) * state.k); state.y -= dy / ((pictures[i].offsetHeight || 1) * state.k); put(); };
    panes.forEach((pane, i) => {
        const centre = e => { const r = pane.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
        const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
        pane.addEventListener("wheel", e => { e.preventDefault(); scale(state.k * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)), i, ...centre(e)); }, {passive: false});
        pane.addEventListener("dblclick", e => scale(state.k > 1.5 ? 1 : 3, i, ...centre(e)));
        pane.addEventListener("pointerdown", e => { if (e.button) return; pane.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size === 2) pinch = spread(); });
        pane.addEventListener("pointermove", e => {
            const last = touches.get(e.pointerId);
            if (!last) return;
            touches.set(e.pointerId, [e.clientX, e.clientY]);
            if (touches.size === 1) move(i, e.clientX - last[0], e.clientY - last[1]);
            else if (touches.size === 2) { const now = spread(); scale(state.k * now / pinch, i); pinch = now; }
        });
        for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) pane.addEventListener(name, e => { touches.delete(e.pointerId); });
        pane.addEventListener("keydown", e => {
            const run = {"+": () => scale(state.k * 1.5), "=": () => scale(state.k * 1.5), "-": () => scale(state.k / 1.5), 0: () => scale(1), ArrowLeft: () => move(i, 60, 0), ArrowRight: () => move(i, -60, 0), ArrowUp: () => move(i, 0, 60), ArrowDown: () => move(i, 0, -60)}[e.key];
            if (run && !e.ctrlKey && !e.metaKey) { e.preventDefault(); run(); }
        });
    });
    return {put, scale: by => scale(state.k * by), reset: () => scale(1)};
}

/** Boyu 170 sm olan insan silueti. */
function human() {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
    svg.setAttribute("viewBox", "0 0 60 170"); svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", "M30 0a11.5 12.5 0 0 1 0 25a11.5 12.5 0 0 1 0-25ZM20 29h20q11 1 12 13l3 45q0 5-4 5t-4-5l-4-34l-1 40l-2 72q0 5-5 5t-5-5l0-66l0 66q0 5-5 5t-5-5l-2-72l-1-40l-4 34q0 5-4 5t-4-5l3-45q1-12 12-13Z");
    svg.append(path);
    return svg;
}

export function createCompare(host) {
    let box = null, pair = [null, null], view = "pictures", turn = 0, watch = null;
    const solemn = () => { const hall = host.hall?.(); return Boolean(hall?.solemn || hall?.id === "heroes"); };
    const ready = () => openHalls(host.builtin).flatMap(({hall, works}) => works.map(work => ({hall, work})));
    const hallOf = work => ready().find(r => r.work.id === work.id)?.hall || host.hall?.();
    const close = () => box?.close();

    /** Kartdakı düymə. Ciddi zalda və təsdiqlənməmiş əsərdə boş sətir qaytarır. */
    function button(work) {
        if (!work || solemn() || (work.status && work.status !== "approved")) return "";
        return el("button.gx-btn", {onclick: () => open(work)}, "Müqayisə et");
    }
    function open(first, second = null) {
        if (!first || solemn()) return;
        host.stopTour?.();
        pair = [first, second]; view = "pictures";
        if (!box) {
            box = el("dialog.gx-cmp", {"aria-label": "Əsərlərin müqayisəsi"});
            const mine = box;
            box.addEventListener("keydown", e => e.stopPropagation());       // 3D zalın düymələri işləməsin
            box.addEventListener("close", () => { turn += 1; watch?.disconnect(); mine.remove(); box = null; });
            host.root.append(box); box.showModal();
        }
        if (second) show(); else choose(1);
    }
    const head = (title, ...tools) => el("header.gx-cmp-head", {}, el("h3", {tabIndex: -1}, title), ...tools, el("button.gx-x", {"aria-label": "Müqayisəni bağla", onclick: close}, "×"));
    function fill(...nodes) { turn += 1; watch?.disconnect(); watch = null; box.replaceChildren(...nodes); box.querySelector("h3").focus({preventScroll: true}); }

    // ── ikinci əsərin seçimi ──────────────────────────────────────────────
    /** side: hansı tərəf dəyişir (0 və ya 1). */
    function choose(side) {
        const keep = pair[1 - side], home = hallOf(keep)?.id, rank = r => (r.hall.id === home ? 0 : r.hall.id === "demo" ? 2 : 1), all = ready().sort((p, q) => rank(p) - rank(q)), byId = new Map(all.map(r => [r.work.id, r.work]));
        const take = work => { pair[side] = work; show(); };
        const rows = all.filter(r => r.work.id !== keep.id).map(r => ({...r, key: foldText([r.work.title, r.work.author, r.work.technique, r.work.year, r.work.place, r.hall.title].join(" "))}));
        const halls = [...new Map(rows.map(r => [r.hall.id, r.hall])).values()];
        let hall = "all", limit = PAGE;
        const count = el("p.gx-note", {role: "status"}), grid = el("div.gx-cmp-results"), more = el("button.gx-btn", {onclick: () => { const from = limit; limit += PAGE; list(); grid.children[from]?.focus(); }}, "Daha çox göstər");
        // Çəkilmiş lövhələrin kətanı böyükdür: siyahıda yüz kətan yaratmamaq üçün onlar baş hərflə göstərilir.
        const tile = ({work, hall: from}) => el("button.gx-cmp-pick", {onclick: () => take(work)}, drawn(work) ? el("i", {"aria-hidden": "true"}, work.title.slice(0, 1)) : el("img", {alt: "", loading: "lazy", decoding: "async", src: host.imageUrl(work, true)}), el("span", {}, el("strong", {}, work.title), el("small", {}, [work.author, work.year].filter(Boolean).join(", ")), el("small", {}, from.title)));
        const find = el("input", {type: "search", placeholder: "Əsər, müəllif, texnika və ya yer", "aria-label": "İkinci əsəri axtar", oninput: () => { limit = PAGE; list(); }});
        const filter = segmented("gx-cmp", "Zal", [["all", "Bütün zallar"], ...halls.map(h => [h.id, h.title])], "all", id => { hall = id; limit = PAGE; list(); });
        function list() {
            const words = foldText(find.value).split(/\s+/).filter(Boolean), hits = rows.filter(r => (hall === "all" || r.hall.id === hall) && words.every(w => r.key.includes(w)));
            grid.replaceChildren(...hits.slice(0, limit).map(tile)); more.hidden = hits.length <= limit; pool.hidden = !ideas.length || words.length > 0 || hall !== "all";
            count.textContent = hits.length ? `${hits.length} əsər` : "Belə əsər tapılmadı. Başqa söz yazın və ya zalı dəyişin.";
        }
        // Açıq əsərin öz cütü birinci gəlir.
        const pairs = PAIRS.filter(([a, b]) => byId.has(a) && byId.has(b)).sort((p, q) => q.slice(0, 2).includes(keep.id) - p.slice(0, 2).includes(keep.id));
        const ideas = pairs.map(([a, b, name, look]) => el("button.gx-cmp-idea", {onclick: () => { pair = b === keep.id ? [keep, byId.get(a)] : [a === keep.id ? keep : byId.get(a), byId.get(b)]; show(); }}, el("strong", {}, name), el("small", {}, `${byId.get(a).title} və ${byId.get(b).title}`), el("span", {}, look)));
        const pool = el("section.gx-cmp-ideas", {"aria-label": "Hazır cütlüklər"}, el("h4", {}, "Maraqlı cütlüklər"), el("div", {}, ideas));
        fill(head("Nə ilə müqayisə edək?", pair[side] ? el("button.gx-btn", {onclick: show}, "Geri") : null), el("div.gx-cmp-body", {},
            el("p.gx-cmp-lead", {}, "Seçilmiş əsər: ", el("strong", {}, keep.title), keep.author ? `, ${keep.author}` : ""),
            find, pool, filter.node, count, grid, more));
        list();
        if (window.matchMedia?.("(pointer: fine)").matches) find.focus();
    }

    // ── yan-yana ──────────────────────────────────────────────────────────
    function show() {
        const [a, b] = pair, sizes = pair.map(sizeOf), real = sizes.every(Boolean);
        if (view === "size" && !real) view = "pictures";
        const stage = el("div.gx-cmp-stage"), colors = el("div.gx-cmp-colors", {hidden: true});
        const modes = segmented("gx", "Görünüş", [["pictures", "Şəkillər"], ["size", "Real ölçü"]], view, id => { view = id; paint(); });
        const titles = pair.map((work, i) => el("div.gx-cmp-title", {}, el("strong", {}, work.title), el("button.gx-link", {onclick: () => choose(i), "aria-label": `${work.title}: başqa əsərlə əvəz et`}, "Dəyiş")));
        fill(head("Müqayisə", real ? modes.node : null), el("div.gx-cmp-body", {}, el("div.gx-cmp-pair", {}, titles), stage, real ? null : el("p.gx-note", {}, "Real ölçü görünüşü hər iki əsərin ölçüsü məlum olanda açılır."), colors, table(a, b)));
        const mine = turn;
        paint();
        async function paint() {
            watch?.disconnect(); watch = null;
            await Promise.all(pair.map(w => (drawn(w) ? loadPhotos([w]) : null)));     // başqa zalın portreti hələ yüklənməyib
            if (mine !== turn || !box) return;
            const pictures = pair.map(w => host.picture(w, true));
            if (view === "size") drawSize(stage, pictures, sizes); else drawPictures(stage, pictures);
            if (!colors.hidden) return;
            await Promise.all(pictures.map(loaded));
            if (mine === turn) drawColors(colors, pictures.map(readColors));
        }
    }
    function drawPictures(stage, pictures) {
        const out = el("span", {role: "status"}, "100%");
        const panes = pictures.map((pic, i) => { pic.draggable = false; return el("div.gx-cmp-pane", {tabIndex: 0, role: "group", "aria-label": `${pair[i].title}. Böyütmək üçün + və −, sürüşdürmək üçün oxlar`}, pic); });
        const zoom = syncZoom(panes, pictures, k => { out.textContent = `${Math.round(k * 100)}%`; });
        stage.replaceChildren(el("div.gx-cmp-pair", {}, panes), el("div.gx-cmp-zoom", {}, el("button.gx-round", {"aria-label": "İkisini də kiçilt", onclick: () => zoom.scale(1 / 1.5)}, "−"), out, el("button.gx-round", {"aria-label": "İkisini də böyüt", onclick: () => zoom.scale(1.5)}, "+"), el("button.gx-btn", {onclick: zoom.reset}, "Tam göstər")));
        pictures.forEach(pic => loaded(pic).then(zoom.put));
        watchSize(stage, zoom.put);
    }
    function watchSize(node, run) { if (typeof ResizeObserver === "function") { watch = new ResizeObserver(run); watch.observe(node); } }

    /** Eyni miqyas: tablo öz ölçüsündə, heykəl isə hündürlüyü qədər çərçivədə; ortada 170 sm insan. */
    function drawSize(stage, pictures, sizes) {
        const boxes = sizes.map((s, i) => ({h: s.h, w: s.w || s.h / (pair[i].ratio || 1.3)})), order = [boxes[0], {h: HUMAN, w: 60}, boxes[1]];
        const things = [pictures[0], human(), pictures[1]].map((node, i) => el(`div.gx-cmp-thing${i === 1 ? ".is-human" : sizes[i / 2].flat ? "" : ".is-solid"}`, {}, node));
        const label = (name, h) => el("p", {}, el("strong", {}, name), el("small", {}, `hündürlüyü ${lengthText(h)}`));
        const columns = things.map(node => el("div.gx-cmp-column", {}, node)), field = el("div.gx-cmp-field", {}, columns);
        const labels = [label(pair[0].title, sizes[0].h), label("İnsan", HUMAN), label(pair[1].title, sizes[1].h)];
        const times = Math.max(sizes[0].h, sizes[1].h) / Math.min(sizes[0].h, sizes[1].h), solid = sizes.some(s => !s.flat);
        stage.replaceChildren(field, el("div.gx-cmp-labels", {}, labels),
            el("p.gx-note", {}, times < 1.05 ? "Hündürlükləri, demək olar ki, eynidir." : `Hündürlük fərqi: təxminən ${String(Math.round(times * 10) / 10).replace(".", ",")} dəfə.`, solid ? " Qırıq xətli çərçivə əsərin hündürlüyüdür; içindəki şəkil əsərin yalnız bir hissəsini göstərə bilər." : ""));
        const put = () => {
            const room = field.clientWidth - 48, least = Math.min(150, room / 3.6), k = fitScale(order, room, field.clientHeight - 8, least);
            things.forEach((node, i) => { for (const n of [columns[i], labels[i]]) n.style.setProperty("--col", `${Math.max(least, order[i].w * k)}px`); node.style.setProperty("--w", `${Math.max(2, order[i].w * k)}px`); node.style.setProperty("--h", `${Math.max(2, order[i].h * k)}px`); });
        };
        put(); watchSize(field, put);
    }

    function drawColors(node, found) {
        if (!found.some(Boolean)) return;
        const bars = found.map((p, i) => {
            if (!p) return el("div");
            const words = p.colors.filter(c => c.share >= 0.03).map(c => `${colorName(c.rgb)} ${Math.round(c.share * 100)}%`), bar = el("div.gx-cmp-bar", {role: "img", "aria-label": `${pair[i].title}. Əsas rənglər: ${words.join(", ")}`});
            p.colors.forEach(c => { const part = el("i", {title: `${colorName(c.rgb)}, ${Math.round(c.share * 100)}%`}); part.style.setProperty("--c", `rgb(${c.rgb.join(" ")})`); part.style.setProperty("--share", String(c.share)); bar.append(part); });
            const light = el("div.gx-cmp-light", {"aria-hidden": "true"}, el("i")); light.style.setProperty("--light", String(p.light / 100));
            return el("div", {}, bar, light, el("small", {}, `İşıqlıq: 100-dən ${Math.round(p.light)}`));
        });
        const gap = found.every(Boolean) ? found[0].light - found[1].light : null;
        node.replaceChildren(el("h4", {}, "Şəklin əsas rəngləri"), el("div.gx-cmp-pair", {}, bars),
            gap === null ? "" : el("p.gx-note", {}, Math.abs(gap) < 3 ? "İki şəklin işıqlığı, demək olar ki, eynidir." : `«${pair[gap > 0 ? 0 : 1].title}» daha işıqlıdır, fərq ${Math.round(Math.abs(gap))} vahiddir.`));
        node.hidden = false;
    }
    function table(a, b) {
        const own = w => !w.dims && !w.draw && sizeOf(w), dims = w => w.dims || (own(w) ? `${lengthText(own(w).h)} × ${lengthText(own(w).w)}` : "");
        const rows = [["Dövr", w => w.year], ["Müəllif", w => (w.role ? "" : w.author)], ["Haqqında", w => w.role], ["Texnika", w => w.technique], ["Ölçü", dims], ["Yer", w => w.place], ["Zal", w => hallOf(w)?.title]];
        const cell = value => el(`td${value ? "" : ".is-empty"}`, {}, value ? String(value) : "Göstərilməyib"), apart = yearsApart(a, b);
        return el("div", {}, el("table.gx-cmp-table", {}, el("caption.sr-visually-hidden", {}, "Məlumatların müqayisəsi"),
            el("thead.sr-visually-hidden", {}, el("tr", {}, el("th", {scope: "col"}, a.title), el("td"), el("th", {scope: "col"}, b.title))),
            el("tbody", {}, rows.filter(([, get]) => get(a) || get(b)).map(([name, get]) => el("tr", {}, cell(get(a)), el("th", {scope: "row"}, name), cell(get(b)))))),
        apart ? el("p.gx-note", {}, `Aralarında təxminən ${apart} il var.`) : null);
    }
    return {button, open, hallChanged: close, destroy: close};
}
