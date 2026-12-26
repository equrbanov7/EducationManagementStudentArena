// «Materiallar»ın görünüş parçaları: pəncərə, material kartı, yükləmə forması. Mətn həmişə textContent ilə yazılır.
import {el, segmented} from "../shared/dom.js";
import {ACCEPT, FILE_MAX, kindOf, nameOf, sizeText} from "./api.js";

export const APPROVERS = "Kafedra müdiri, dekan və ya RİM təsdiqləyəndən sonra hamı görəcək.";
const STATUS = {pending: "Təsdiq gözləyir", rejected: "Qəbul olunmayıb"};
const KINDS = {image: "Şəkil", text: "Mətn", video: "Video", file: "Fayl", link: "Keçid"};

export const button = (label, onclick, kind = "") => el(`button.mt-btn${kind ? `.is-${kind}` : ""}`, {onclick}, label);

/** Pəncərə: native <dialog> — fokus və Esc hazırdır, tam ekranda da üstdədir. */
export function sheet(host, title, {wide = false, onClose} = {}) {
    const body = el("div.mt-body"), box = el(`dialog.mt-sheet${wide ? ".is-wide" : ""}`, {"aria-label": title, lang: "az"});
    const close = () => { if (box.open) box.close(); };
    box.append(el("header.mt-head", {}, el("h3", {}, title), el("button.mt-x", {"aria-label": "Bağla", onclick: close}, "×")), body);
    box.addEventListener("keydown", e => e.stopPropagation());
    box.addEventListener("click", e => { if (e.target === box) close(); });
    box.addEventListener("close", () => { box.remove(); onClose?.(); });
    host.append(box);
    box.showModal();
    return {body, close, box};
}

/** Şəkil və ya video — bütün ekranda. Video yalnız düymə basılanda yüklənir. */
function lightbox(host, row, api) {
    const box = el("dialog.mt-light", {"aria-label": row.title, lang: "az"});
    const media = row.kind === "video"
        ? el("iframe", {src: row.embed, title: row.title, allow: "autoplay; fullscreen; encrypted-media; picture-in-picture", referrerPolicy: "strict-origin-when-cross-origin"})
        : el("img", {src: api.fileUrl(row.id), alt: row.title});
    box.append(media, el("div.mt-light-foot", {}, el("span", {}, el("strong", {}, row.title), row.source ? ` — ${row.source}` : ""), button("Bağla", () => box.close())));
    box.addEventListener("keydown", e => e.stopPropagation());
    box.addEventListener("click", e => { if (e.target === box) box.close(); });
    box.addEventListener("close", () => box.remove());
    host.append(box); box.showModal();
}

const mainLabel = row => (row.place.startsWith("hall:") ? "Zalda yeni lövhə" : row.kind === "text" ? "Lövhənin yeni mətni" : "Lövhənin əsas şəkli");

/** Bir material. `where` — növbədə və «Mənimkilər»də yerin adı; `onChange` — siyahını yeniləyir. */
export function materialCard(host, api, row, {where = "", onChange, toast}) {
    const note = el("input", {maxLength: 300, placeholder: "Rəy (istəyə bağlı)", "aria-label": "Rəy"});
    const run = (work, done) => async e => {
        const b = e.currentTarget; b.disabled = true;
        try { await work(); if (done) toast(done, {kind: "ok"}); await onChange(); } catch (err) { toast(err.message, {kind: "warn"}); b.disabled = false; }
    };
    const open = {
        image: () => el("button.mt-pic", {"aria-label": `${row.title}: böyüt`, onclick: () => lightbox(host, row, api)}, el("img", {src: api.fileUrl(row.id, true), alt: "", loading: "lazy", width: 400, height: Math.round(400 * (row.ratio || 1))})),
        video: () => button("▶ Videoya bax", () => lightbox(host, row, api), "ghost"),
        file: () => el("a.mt-file", {href: api.fileUrl(row.id), download: row.file_name}, el("b", {}, (row.file_name.split(".").pop() || "fayl").toUpperCase()), el("span", {}, "Yüklə", el("small", {}, sizeText(row.file_size)))),
        link: () => el("a.mt-link", {href: row.url, target: "_blank", rel: "noopener noreferrer"}, "Keçidi aç ↗"),
    }[row.kind];
    const actions = [];
    if (row.can_approve && row.status === "pending") actions.push(
        button("Təsdiqlə", run(() => api.review(row.id, "approved", note.value), "Material hamıya açıldı")), button("Qəbul etmə", run(() => api.review(row.id, "rejected", note.value), "Göndərənə bildiriş getdi"), "ghost"));
    const sure = el("span.mt-sure", {hidden: true}, "Silinsin?", button("Sil", run(() => api.remove(row.id), "Material silindi"), "danger"), button("Yox", () => { sure.hidden = true; }, "ghost"));
    if (row.can_edit) actions.push(button("Redaktə", () => editSheet(host, api, row, {onChange, toast}), "text"), button("Sil", () => { sure.hidden = false; sure.querySelector("button").focus(); }, "text"), sure);
    const meta = [where, KINDS[row.kind], row.submitted_by, row.unit_name].filter(Boolean).join(" · ");
    return el(`article.mt-card.is-${row.kind}`, {},
        STATUS[row.status] ? el(`p.mt-state.is-${row.status}`, {}, STATUS[row.status], row.review_note ? `: ${row.review_note}` : "") : "",
        row.kind === "image" ? open() : "", el("h4", {}, row.title), where || row.submitted_by ? el("p.mt-meta", {}, meta) : "",
        row.body ? el("p.mt-text", {}, row.body) : "", open && row.kind !== "image" ? open() : "",
        row.source ? el("p.mt-meta", {}, `Mənbə: ${row.source}`) : "", row.is_main ? el("p.mt-meta", {}, [mainLabel(row), row.role, row.years].filter(Boolean).join(" · ")) : "",
        row.can_approve && row.status === "pending" ? note : "", actions.length ? el("div.mt-actions", {}, actions) : "");
}

export const materialList = (host, api, rows, options) => el("div.mt-list", {}, rows.map(row => materialCard(host, api, row, {...options, where: options.placeName?.(row.place) || ""})));

export const field = (label, input, hint) => el("label.mt-field", {}, el("span", {}, label), input, hint ? el("small", {}, hint) : "");
const mainCheck = checked => { const input = el("input", {type: "checkbox", checked}); return {input, node: el("label.mt-check", {}, input, el("span", {}, "Bu şəkil lövhənin əsas şəkli olsun"))}; };

function editSheet(host, api, row, {onChange, toast}) {
    const {body, close} = sheet(host, "Materialı redaktə et");
    const title = el("input", {value: row.title, maxLength: 120}), text = el("textarea", {rows: row.kind === "text" ? 10 : 3, maxLength: 6000, value: row.body});
    const url = el("input", {value: row.url, maxLength: 300, inputMode: "url"}), source = el("input", {value: row.source, maxLength: 300}), main = mainCheck(row.is_main);
    const error = el("p.mt-error", {role: "alert"}), hasUrl = row.kind === "video" || row.kind === "link", canMain = row.kind === "image" && row.place.startsWith("exhibit:");
    const save = button("Yadda saxla", async () => {
        save.disabled = true; error.textContent = "";
        try {
            const res = await api.update(row.id, {title: title.value, body: text.value, source: source.value, ...(hasUrl ? {url: url.value} : {}), ...(canMain ? {is_main: main.input.checked} : {})});
            close(); toast(res.material.status === "pending" ? "Saxlanıldı. Yenidən təsdiqə göndərildi." : "Saxlanıldı", {kind: "ok"}); await onChange();
        } catch (err) { error.textContent = err.message; save.disabled = false; }
    });
    body.append(field("Adı", title), hasUrl ? field("Keçid", url) : "", field(row.kind === "text" ? "Mətn" : "İzah", text), field("Mənbə", source), canMain ? main.node : "",
        row.can_approve ? "" : el("p.mt-hint", {}, "Dəyişəndən sonra material yenidən təsdiqə gedir."), error, el("div.mt-actions.is-end", {}, button("Ləğv et", close, "ghost"), save));
}

/** Yer seçimi: axtarışlı siyahı. `places`: [{id, name, group}] */
export function placePicker(places, value = "", label = "Hara əlavə olunsun?", hint = "Məsələn: Nizami, sarkaç, şəhidlər") {
    let picked = value;
    const fold = s => s.toLocaleLowerCase("az"), list = el("div.mt-places", {role: "radiogroup", "aria-label": "Yer"});
    const find = el("input", {type: "search", placeholder: hint, "aria-label": "Yer axtar", oninput: draw});
    function draw() {
        const q = fold(find.value.trim()), rows = places.filter(p => !q || p.id === picked || fold(`${p.name} ${p.group}`).includes(q)).slice(0, 80);
        let group = "";
        list.replaceChildren(...rows.flatMap(p => {
            const head = p.group === group ? [] : [el("strong", {"aria-hidden": "true"}, p.group)]; group = p.group;
            return [...head, el("button.mt-place", {role: "radio", "aria-checked": String(p.id === picked), "aria-label": `${p.group}: ${p.name}`, onclick: () => { picked = p.id; draw(); list.querySelector('[aria-checked="true"]')?.focus(); node.dispatchEvent(new Event("change")); }}, p.name)];
        }));
        if (!rows.length) list.replaceChildren(el("p.mt-hint", {}, "Uyğun yer tapılmadı."));
    }
    const node = el("div.mt-field", {}, el("span", {}, label), find, list);
    draw();
    return {node, get value() { return picked; }};
}

/** Yükləmə forması: bir neçə fayl birdən, mətn, video və ya keçid. `place` verilibsə, yer soruşulmur. */
export function uploader(api, {place = "", places = [], onDone, toast}) {
    let kind = "files", rows = [];
    const picker = place ? null : placePicker(places), at = () => place || picker.value;
    const title = el("input", {maxLength: 120}), text = el("textarea", {rows: 7, maxLength: 6000}), about = el("textarea", {rows: 2, maxLength: 6000}), url = el("input", {maxLength: 300, inputMode: "url"});
    const source = el("input", {maxLength: 300, placeholder: "Kitab, arxiv, sayt və ya müəllif"}), main = mainCheck(false);
    const error = el("p.mt-error", {role: "alert"}), queue = el("div.mt-queue"), form = el("div.mt-fields"), send = button("Göndər", submit);
    const input = el("input", {type: "file", multiple: true, accept: ACCEPT, "aria-label": "Fayllar", onchange: () => { take([...input.files]); input.value = ""; }});
    const drop = el("label.mt-drop", {
        ondragover: e => { e.preventDefault(); drop.classList.add("is-over"); }, ondragleave: () => drop.classList.remove("is-over"),
        ondrop: e => { e.preventDefault(); drop.classList.remove("is-over"); take([...e.dataTransfer.files]); },
    }, input, el("b", {}, "Faylları bura atın və ya seçin"), el("small", {}, "Şəkil (JPG, PNG, WEBP), PDF, Word, PowerPoint, Excel. Bir neçəsini birdən seçmək olar. Sənəd 25 MB-a qədər."));
    function take(files) {
        const wrong = [];
        for (const file of files) {
            const type = kindOf(file.name);
            if (!type) wrong.push(`${file.name}: bu format qəbul olunmur.`);
            else if (type === "file" && file.size > FILE_MAX) wrong.push(`${file.name}: 25 MB-dan böyükdür.`);
            else if (rows.length < 20) rows.push(row(file, type));
        }
        error.textContent = wrong.join(" "); draw();
    }
    function row(file, type) {
        const name = el("input", {value: nameOf(file.name), maxLength: 120, placeholder: "Adını yazın", "aria-label": `${file.name}: ad`}), state = el("small", {role: "status"}, sizeText(file.size));
        const preview = type === "image" ? URL.createObjectURL(file) : "";
        const item = {file, type, name, state, node: null, drop() { if (preview) URL.revokeObjectURL(preview); rows = rows.filter(r => r !== item); draw(); }};
        item.node = el("div.mt-row", {}, preview ? el("img", {src: preview, alt: ""}) : el("b", {}, file.name.split(".").pop().toUpperCase()), el("div", {}, name, state), el("button.mt-x", {"aria-label": `${file.name}: siyahıdan çıxar`, onclick: () => item.drop()}, "×"));
        return item;
    }
    function draw() {
        queue.replaceChildren(...rows.map(r => r.node));
        const wants = kind === "files" && rows.some(r => r.type === "image") && at().startsWith("exhibit:");
        // Funksiya kimi: sahələr ortaqdır, yalnız seçilmiş növün formasına köçürülür.
        form.replaceChildren(...{
            files: () => [drop, queue, rows.length ? field("İzah (istəyə bağlı)", about) : "", wants ? main.node : ""],
            text: () => [field("Başlıq", title), field("Mətn", text)],
            video: () => [field("Videonun adı", title), field("Keçid", url, "YouTube və ya Vimeo ünvanı"), field("İzah (istəyə bağlı)", about)],
            link: () => [field("Adı", title), field("Keçid", url, "https:// ilə başlayan ünvan"), field("İzah (istəyə bağlı)", about)],
        }[kind]().filter(Boolean));
        send.textContent = kind === "files" && rows.length > 1 ? `Göndər (${rows.length})` : "Göndər";
    }
    async function submit() {
        error.textContent = "";
        const where = at();
        if (!where) { error.textContent = "Əvvəl yeri seçin."; return; }
        if (kind === "files" && !rows.length) { error.textContent = "Fayl seçin."; return; }
        if (kind === "files" && rows.some(r => !r.name.value.trim())) { error.textContent = "Hər fayla ad yazın."; rows.find(r => !r.name.value.trim()).name.focus(); return; }
        send.disabled = true;
        const common = {place: where, source: source.value}, saved = [];
        try {
            if (kind === "files") {
                let first = main.input.checked && where.startsWith("exhibit:");
                for (const item of [...rows]) {
                    item.state.textContent = "Göndərilir…";
                    try { saved.push(await api.add({...common, kind: item.type, title: item.name.value, body: about.value, is_main: first && item.type === "image" ? "1" : ""}, item.file)); }
                    catch (err) { item.state.textContent = err.message; throw err; }
                    if (item.type === "image") first = false;
                    item.drop();
                }
            } else saved.push(await api.add({...common, kind, title: title.value, body: kind === "text" ? text.value : about.value, url: kind === "text" ? "" : url.value}));
        } catch (err) { error.textContent = err.message; }
        send.disabled = false;
        if (!saved.length) return;
        toast(saved.every(m => m.status === "approved") ? "Material əlavə olundu" : "Material təsdiqə göndərildi", {kind: "ok"});
        if (!error.textContent) [title, text, about, url].forEach(input => { input.value = ""; });
        await onDone(saved);
    }
    picker?.node.addEventListener("change", draw);
    const kinds = segmented("mt", "Materialın növü", [["files", "Şəkil və fayl"], ["text", "Mətn"], ["video", "Video"], ["link", "Keçid"]], kind, id => { kind = id; error.textContent = ""; draw(); });
    draw();
    return el("div.mt-form", {}, picker?.node, kinds.node, form, field("Mənbə", source), el("p.mt-hint", {}, `Yalnız paylaşmaq hüququnuz olan materialı yükləyin. ${APPROVERS}`), error, el("div.mt-actions.is-end", {}, send));
}

/** Bir yerin materialları: siyahı və «+ Material». */
export function placeSheet(host, api, place, title, {toast, onClose}) {
    let adding = false, touched = false;
    const {body} = sheet(host, title, {wide: true, onClose: () => onClose?.(touched)});
    async function draw() {
        body.replaceChildren(el("p.mt-hint", {role: "status"}, "Yüklənir…"));
        try {
            const data = await api.place(place), changed = async () => { touched = true; await draw(); };
            const add = data.can_add ? button(adding ? "Siyahıya qayıt" : "+ Material əlavə et", () => { adding = !adding; draw(); }, adding ? "ghost" : "") : "";
            body.replaceChildren(add, adding ? uploader(api, {place, toast, onDone: async () => { adding = false; await changed(); }})
                : data.materials.length ? materialList(host, api, data.materials, {onChange: changed, toast}) : el("p.mt-empty", {}, "Burada hələ əlavə material yoxdur."));
        } catch (err) { body.replaceChildren(el("p.mt-error", {}, err.message), button("Yenidən cəhd et", draw, "ghost")); }
    }
    draw();
}
