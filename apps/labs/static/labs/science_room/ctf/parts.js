// CTF materialının görünüşləri: mətn, kod, lampalar, paketlər, şəkil (bit qatları), fayl (hex / mətnlər).
import {copyText, el, segmented} from "../shared/dom.js";
import {SIGNATURES, repair, strings} from "./codec.js";

const PAGE = 512;                        // hex görünüşündə bir səhifə (32 sətir)
const hex = (n, w = 2) => n.toString(16).padStart(w, "0");
const head = (label, ...actions) => el("div.cf-part-head", {}, el("strong", {}, label), el("span.cf-gap"), ...actions);
const copyButton = (ctx, get, text = "Köçür") => el("button.cf-link", {onclick: async () => ctx.toast((await copyText(get())) ? "Köçürüldü" : "Köçürmək alınmadı")}, text);
const toTools = (ctx, get) => el("button.cf-link", {onclick: () => ctx.tools.load(get())}, "Alətə qoy");

function text(part, ctx) {
    const size = part.invisible ? el("p.cf-muted", {}, `Görünən simvol: ${[...part.body].filter(c => !/[\u200b\u200c]/.test(c)).length}. Fayldakı simvol: ${[...part.body].length}.`) : null;
    return el("section.cf-part", {}, head(part.label, toTools(ctx, () => part.body), copyButton(ctx, () => part.body)), el(`pre.cf-text${part.wide ? ".is-wide" : ""}`, {tabIndex: 0}, part.body), size);
}
function code(part, ctx) {
    const lines = part.body.replace(/\n$/, "").split("\n");
    return el("section.cf-part", {}, head(part.label, copyButton(ctx, () => part.body)),
        el("ol.cf-code", {tabIndex: 0}, lines.map(l => el("li", {}, l || " "))));
}
function lamps(part, ctx) {
    const rows = part.rows.map((bits, n) => el("div.cf-lamps", {role: "img", "aria-label": `Sətir ${n + 1}: ${bits}`}, el("small", {}, String(n + 1)), [...bits].map(b => el(`i${b === "1" ? ".is-on" : ""}`))));
    return el("section.cf-part", {}, head(part.label, copyButton(ctx, () => part.rows.join(" "), "Mətn kimi köçür")), el("div.cf-lampbox", {tabIndex: 0}, rows));
}

function packets(part) {
    const detail = el("pre.cf-text", {tabIndex: 0}, "Paketi seçin — məzmunu burada açılacaq.");
    const body = el("tbody"), count = el("span.cf-muted", {role: "status"});
    const filter = el("input.cf-input", {type: "search", placeholder: "Süzgəc: dns, syn, 10.30…", "aria-label": "Paket süzgəci", oninput: draw});
    let picked = 0;
    function open(row) {
        picked = row.no;
        detail.textContent = `Paket ${row.no}  ·  ${row.time} s  ·  ${row.length} bayt\n${row.src} → ${row.dst}  (${row.proto})\n${row.info}\n\n${row.data || "Məzmun yoxdur."}`;
        body.querySelectorAll("tr").forEach(tr => tr.classList.toggle("is-on", Number(tr.dataset.no) === picked));
    }
    function draw() {
        const q = filter.value.trim().toLowerCase();
        const rows = part.rows.filter(r => !q || `${r.src} ${r.dst} ${r.proto} ${r.info} ${r.data}`.toLowerCase().includes(q));
        count.textContent = `${rows.length} / ${part.rows.length} paket`;
        body.replaceChildren(...rows.map(r => el(`tr${r.no === picked ? ".is-on" : ""}`, {"data-no": String(r.no), onclick: () => open(r)},
            el("td", {}, el("button.cf-link", {"aria-label": `Paket ${r.no} — aç`}, String(r.no))), [r.time, r.src, r.dst, r.proto, r.info].map(v => el("td", {}, v)))));
    }
    draw();
    return el("section.cf-part", {}, head(part.label, count), filter,
        el("div.cf-tablebox", {tabIndex: 0}, el("table.cf-table", {}, el("thead", {}, el("tr", {}, ["№", "Vaxt", "Haradan", "Hara", "Protokol", "Məlumat"].map(h => el("th", {scope: "col"}, h)))), body)), detail);
}

// ── fayl: bir dəfə yüklənir, şəkil və hex görünüşü eyni baytları işlədir ─────────────
const blobUrl = (ctx, bytes, mime) => { const url = URL.createObjectURL(new Blob([bytes], {type: mime})); ctx.onDestroy(() => URL.revokeObjectURL(url)); return url; };

function image(part, ctx) {
    const box = el("div.cf-image"), section = el("section.cf-part", {}, head("Şəkil"), box);
    ctx.file().then(({bytes, name}) => {
        const url = blobUrl(ctx, bytes, "image/png");
        const picture = el("img", {src: url, alt: `Tapşırığın şəkli: ${name}`});
        box.append(picture);
        section.firstChild.append(el("a.cf-link", {href: url, download: name}, `Endir (${name})`));
        if (part.planes) section.append(planes(picture, box));
    }).catch(() => box.append(el("p.is-err", {}, "Şəkil yüklənmədi.")));
    return section;
}
function planes(picture, box) {
    const canvas = el("canvas", {hidden: true, role: "img"});
    let channel = "all", bit = "7";
    box.append(canvas);
    async function draw() {
        canvas.hidden = channel === "all"; picture.hidden = !canvas.hidden;
        if (canvas.hidden) return;
        await picture.decode?.();
        canvas.width = picture.naturalWidth; canvas.height = picture.naturalHeight;
        canvas.setAttribute("aria-label", `Kanal ${channel}, bit ${bit}`);
        const g = canvas.getContext("2d", {willReadFrequently: true, colorSpace: "srgb"});
        g.drawImage(picture, 0, 0);
        const data = g.getImageData(0, 0, canvas.width, canvas.height), px = data.data, at = {r: 0, g: 1, b: 2}[channel];
        for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = (px[i + at] >> Number(bit)) & 1 ? 255 : 0;
        g.putImageData(data, 0, 0);
    }
    const channels = segmented("cf", "Rəng kanalı", [["all", "Adi görünüş"], ["r", "Qırmızı"], ["g", "Yaşıl"], ["b", "Mavi"]], channel, v => { channel = v; draw(); });
    const bits = segmented("cf", "Bit", [7, 6, 5, 4, 3, 2, 1, 0].map(n => [String(n), String(n)]), bit, v => { bit = v; if (channel === "all") { channel = "r"; channels.set("r"); } draw(); });
    return el("div.cf-planes", {}, el("span", {}, "Bit qatı"), channels.node, bits.node);
}

function hexPart(part, ctx) {
    const box = el("div.cf-hexbox"), section = el("section.cf-part", {}, head("Fayl"), box);
    ctx.file().then(({bytes, name}) => {
        const url = blobUrl(ctx, bytes, "application/octet-stream");
        section.firstChild.append(el("a.cf-link", {href: url, download: name}, `Endir (${name}, ${bytes.length} bayt)`));
        let offset = 0, view = "hex";
        const screen = el("pre.cf-text.is-wide", {tabIndex: 0}), where = el("span.cf-muted", {role: "status"});
        const last = Math.floor((bytes.length - 1) / PAGE) * PAGE;
        const go = to => { offset = Math.min(Math.max(to, 0), last); draw(); };
        const found = strings(bytes);
        const find = el("input.cf-input", {type: "search", placeholder: "Axtar: IEND, PK, Comment…", "aria-label": "Faylda axtar", onkeydown: e => { if (e.key === "Enter") search(); }});
        function search() {
            const needle = find.value;
            if (!needle) return;
            const codes = [...needle].map(c => c.charCodeAt(0));
            const from = view === "hex" ? offset + PAGE : 0;
            const match = start => { for (let i = start; i <= bytes.length - codes.length; i++) if (codes.every((c, k) => bytes[i + k] === c)) return i; return -1; };
            const at = match(from) >= 0 ? match(from) : match(0);
            if (at < 0) { where.textContent = "Tapılmadı"; return; }
            view = "hex"; tabs.set("hex");
            go(Math.floor(at / PAGE) * PAGE);
            where.textContent = `Tapıldı: ${at}-ci bayt (0x${hex(at, 6)})`;
        }
        function draw() {
            pager.hidden = view !== "hex";
            if (view === "strings") { screen.textContent = found.map(s => `${hex(s.at, 6)}  ${s.text}`).join("\n"); where.textContent = `${found.length} oxunan sətir`; screen.scrollTop = 0; return; }
            const rows = [];
            for (let r = offset; r < Math.min(offset + PAGE, bytes.length); r += 16) {
                const row = [...bytes.slice(r, r + 16)];
                rows.push(`${hex(r, 6)}  ${row.map(b => hex(b)).join(" ").padEnd(47)}  ${row.map(b => (b >= 32 && b < 127 ? String.fromCharCode(b) : "·")).join("")}`);
            }
            screen.textContent = rows.join("\n");
            where.textContent = `${offset}–${Math.min(offset + PAGE, bytes.length) - 1} / ${bytes.length}`;
        }
        const tabs = segmented("cf", "Görünüş", [["hex", "Hex"], ["strings", "Mətnlər"]], view, v => { view = v; draw(); });
        const pager = el("div.cf-row", {}, [["Əvvəl", () => go(0)], ["‹ Geri", () => go(offset - PAGE)], ["İrəli ›", () => go(offset + PAGE)], ["Son", () => go(last)]].map(([t, fn]) => el("button.cf-btn.is-small", {onclick: fn}, t)));
        box.append(el("div.cf-row", {}, tabs.node, find, el("button.cf-btn.is-small", {onclick: search}, "Tap")), screen, el("div.cf-row", {}, pager, where));
        if (part.repair) box.append(repairBox(bytes, ctx));
        draw();
    }).catch(() => box.append(el("p.is-err", {}, "Fayl yüklənmədi.")));
    return section;
}
function repairBox(bytes, ctx) {
    const result = el("div.cf-image", {role: "status"});
    const pick = segmented("cf", "Fayl növü", Object.keys(SIGNATURES).map(k => [k, k]), "", kind => {
        const fail = () => result.replaceChildren(el("p.is-err", {}, `${kind} imzası ilə fayl açılmadı. Hex görünüşündəki adlara baxın.`));
        if (!SIGNATURES[kind].mime.startsWith("image/")) { fail(); return; }
        const picture = el("img", {alt: "Bərpa olunan şəkil", onerror: fail});
        picture.src = blobUrl(ctx, repair(bytes, kind), SIGNATURES[kind].mime);
        result.replaceChildren(picture);
    });
    pick.node.firstChild.tabIndex = 0;
    return el("div.cf-repair", {}, el("strong", {}, "İmzanı bərpa et: bu fayl hansı növdür?"), pick.node, result);
}

export const PARTS = {text, code, lamps, packets, image, hex: hexPart};
