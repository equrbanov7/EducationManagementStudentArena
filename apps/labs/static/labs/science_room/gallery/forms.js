// Sərginin pəncərələri: zalların siyahısı, yeni zal / redaktə, əsər əlavə etmək. Mətn həmişə textContent ilə yazılır.
import {el} from "../shared/dom.js";
import {shrink} from "../shared/image.js";
import {musicField} from "./music_form.js";
import {THEMES} from "./themes.js";

/** Pəncərə (native <dialog>: fokus tələsi və Esc hazırdır, tam ekranda da üstdə qalır). */
export function sheet(root, title, build, {wide = false} = {}) {
    const box = el(`dialog.gx-sheet${wide ? ".is-wide" : ""}`, {"aria-label": title});
    const close = () => { if (box.open) box.close(); };
    const body = el("div.gx-sheet-body");
    box.append(el("header.gx-sheet-head", {}, el("h3", {}, title), el("button.gx-x", {"aria-label": "Bağla", onclick: close}, "×")), body);
    box.addEventListener("close", () => box.remove());
    box.addEventListener("keydown", e => e.stopPropagation());
    box.addEventListener("click", e => { if (e.target === box) close(); });
    root.append(box);
    build(body, close);
    box.showModal();
    return {close, body};
}

export function confirmSheet(root, title, text, action, run, look = "is-danger") {
    sheet(root, title, (body, close) => {
        const error = el("p.gx-error", {role: "alert"});
        const go = el(`button.gx-btn.${look}`, {onclick: async () => { go.disabled = true; try { await run(); close(); } catch (e) { error.textContent = e.message; go.disabled = false; } }}, action);
        body.append(el("p", {}, text), error, el("div.gx-actions", {}, el("button.gx-btn", {onclick: close}, "Ləğv et"), go));
    });
}

const field = (label, input, note) => el("label.gx-field", {}, el("span", {}, label), input, note ? el("small", {}, note) : null);
const check = (label, note, checked) => { const input = el("input", {type: "checkbox", checked}); return {input, node: el("label.gx-check", {}, input, el("span", {}, el("b", {}, label), el("small", {}, note)))}; };

/** Göndərmə: düymə bağlanır, xəta pəncərədə qalır. */
function submitForm(body, close, label, fields, run) {
    const error = el("p.gx-error", {role: "alert"}), go = el("button.gx-btn.is-primary", {type: "submit"}, label);
    const form = el("form.gx-form", {noValidate: true, onsubmit: async e => {
        e.preventDefault();
        if (go.disabled) return;
        go.disabled = true; error.textContent = ""; go.textContent = "Göndərilir…";
        try { await run(); close(); } catch (err) { error.textContent = err.message || "Alınmadı. Yenidən cəhd edin."; go.disabled = false; go.textContent = label; error.scrollIntoView({block: "nearest"}); }
    }}, ...fields, error, el("div.gx-actions", {}, el("button.gx-btn", {onclick: close}, "Ləğv et"), go));
    body.append(form);
}

/** Bölmə seçimi: axtarışlı siyahı (native select əvəzinə). */
function unitPicker(units, value) {
    let picked = value || "";
    const list = el("div.gx-units", {role: "radiogroup", "aria-label": "Bölmə"});
    const find = el("input", {type: "search", placeholder: "Kafedra və ya fakültə axtarın", "aria-label": "Bölmə axtar", oninput: draw, hidden: units.length < 7});
    function draw() {
        const q = find.value.trim().toLocaleLowerCase("az");
        const rows = [{id: "", name: "Ümumi (bölməsiz)"}, ...units].filter(u => !q || u.id === picked || u.name.toLocaleLowerCase("az").includes(q)).slice(0, 60);
        list.replaceChildren(...rows.map(u => el("button.gx-unit", {role: "radio", "aria-checked": String(u.id === picked), onclick: () => { picked = u.id; draw(); list.querySelector('[aria-checked="true"]')?.focus(); }}, u.name)));
    }
    draw();
    return {node: el("div.gx-field", {}, el("span", {}, "Bölmə"), find, list, el("small", {}, "Bölmənin rəhbəri də bu zalı idarə edə bilir.")), get value() { return picked; }};
}

/** Hazır zalın musiqisi (RİM): ad və lövhələr burada dəyişmir. */
export function musicSheet(root, {hall, music, url, onSave}) {
    sheet(root, `Zalın musiqisi: ${hall.title}`, (body, close) => {
        const field = musicField(music, url);
        body.closest("dialog").addEventListener("close", field.free);
        submitForm(body, close, "Yadda saxla", [field.node], () => { const change = field.change(); return change ? onSave(change) : null; });
    });
}

export function hallForm(root, {hall, units, musicUrl = "", onSave}) {
    sheet(root, hall ? "Zalı redaktə et" : "Yeni sərgi zalı", (body, close) => {
        const music = musicField(hall?.music, musicUrl);
        body.closest("dialog").addEventListener("close", music.free);
        const title = el("input", {value: hall?.title || "", maxLength: 120, required: true, placeholder: "Məsələn: Buraxılış işləri 2026"});
        const about = el("textarea", {rows: 4, maxLength: 1500, value: hall?.description || "", placeholder: "Sərgi nə haqqındadır? Bu mətn girişdəki divarda görünür."});
        let theme = hall?.theme || "plaster";
        const looks = Object.entries(THEMES).filter(([, t]) => !t.builtin).map(([id, t]) => el(`button.gx-look.is-${id}`, {role: "radio", "aria-checked": String(id === theme), onclick: e => { theme = id; looks.forEach(b => b.setAttribute("aria-checked", String(b === e.currentTarget))); }}, el("i", {"aria-hidden": "true"}, el("b", {})), t.name));
        const unit = unitPicker(units, hall?.unit ?? units[0]?.id);
        const open = check("Zal açıqdır", hall && !hall.can_approve && !hall.is_approved ? "Zal kafedra müdiri, dekan və ya RİM təsdiqləyəndən sonra hamıya açılır." : "Söndürsəniz, zalı yalnız onu idarə edənlər görür.", hall ? hall.is_open : true);
        const accept = check("Hamı əsər göndərə bilər", "Göndərilən əsər təsdiqdən sonra divarda görünür.", hall ? hall.accepts_works : true);
        submitForm(body, close, hall ? "Yadda saxla" : "Zalı yarat", [
            field("Sərginin adı", title), field("Haqqında", about),
            el("div.gx-field", {}, el("span", {}, "Zalın görünüşü"), el("div.gx-looks", {role: "radiogroup", "aria-label": "Zalın görünüşü"}, looks)),
            music.node, unit.node, open.node, accept.node,
        ], () => { const change = music.change(); return onSave({title: title.value, description: about.value, theme, unit: unit.value, is_open: open.input.checked, accepts_works: accept.input.checked}, change); });
        setTimeout(() => title.focus(), 30);
    });
}

const TECHNIQUES = ["Yağlı boya", "Akvarel", "Karandaş", "Qrafika", "Rəqəmsal", "Fotoqrafiya", "Plakat", "Keramika", "Maket", "3D model"];

export function workForm(root, {work, photo = "", managed, approver, me, onSave}) {
    sheet(root, work ? "Əsərin məlumatı" : managed ? "Əsər əlavə et" : "Sərgiyə əsər göndər", (body, close) => {
        let picked = null, preview = "";
        const title = el("input", {value: work?.title || "", maxLength: 120, required: true});
        const author = el("input", {value: work?.author ?? me ?? "", maxLength: 120, required: true});
        const technique = el("input", {value: work?.technique || "", maxLength: 120, placeholder: "Seçin və ya yazın"});
        const year = el("input", {value: work ? work.year ?? "" : new Date().getFullYear(), inputMode: "numeric", maxLength: 4});
        const width = el("input", {value: work?.width_cm ?? 90, inputMode: "numeric", maxLength: 3});
        const about = el("textarea", {rows: 3, maxLength: 1500, value: work?.description || "", placeholder: "İdeya, material, necə hazırlanıb"});
        const video = el("input", {value: work?.video || "", maxLength: 300, inputMode: "url", placeholder: "YouTube və ya Vimeo keçidi"});
        const size = el("small", {}, "Divardakı ölçü buna görə seçilir.");
        const showSize = () => { const w = Number(width.value); size.textContent = picked && w ? `Əsərin ölçüsü: ${w} × ${Math.round((w * picked.height) / picked.width)} sm` : "Divardakı ölçü buna görə seçilir."; };
        width.addEventListener("input", showSize);
        const image = el("img", {alt: "", hidden: !photo, ...(photo ? {src: photo} : {})}), hint = el("span", {}, el("b", {}, work ? "Şəkli dəyişmək üçün basın və ya yenisini bura atın" : "Şəkli bura atın və ya seçin"), el("small", {}, "JPG, PNG, WEBP. Böyük foto avtomatik kiçildilir."));
        const wrong = el("p.gx-error", {role: "alert"});
        const input = el("input", {type: "file", accept: "image/jpeg,image/png,image/webp", "aria-label": "Əsərin şəkli", onchange: () => take(input.files[0])});
        const drop = el("label.gx-drop", {
            ondragover: e => { e.preventDefault(); drop.classList.add("is-over"); }, ondragleave: () => drop.classList.remove("is-over"),
            ondrop: e => { e.preventDefault(); drop.classList.remove("is-over"); take(e.dataTransfer.files[0]); },
        }, input, image, hint);
        if (photo) drop.classList.add("has-image");
        async function take(file) {
            if (!file) return;
            wrong.textContent = "";
            try { picked = await shrink(file); } catch (err) { wrong.textContent = err.message; return; }
            if (preview) URL.revokeObjectURL(preview);
            image.src = preview = URL.createObjectURL(picked.file); image.hidden = false; drop.classList.add("has-image");
            if (!title.value && !/^(img|dsc|image|photo|screenshot|ekran)?[\s_\-\d.]*$/i.test(file.name.replace(/\.\w+$/, ""))) title.value = file.name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").slice(0, 120);
            showSize();
        }
        submitForm(body, () => { if (preview) URL.revokeObjectURL(preview); close(); }, work ? "Yadda saxla" : approver ? "Divara as" : "Yoxlamaya göndər", [
            drop, wrong,
            el("div.gx-two", {}, field("Əsərin adı", title), field("Müəllif", author)),
            field("Texnika", technique), el("div.gx-chips", {}, TECHNIQUES.map(t => el("button.gx-chip", {onclick: () => { technique.value = t; }}, t))),
            el("div.gx-two", {}, field("İl", year), el("label.gx-field", {}, el("span", {}, "Eni, sm"), width, size)),
            field("Haqqında", about), managed ? field("Video (istəyə bağlı)", video) : null,
            work ? null : el("p.gx-note", {}, approver ? "Yalnız paylaşmaq icazəniz olan əsəri yükləyin." : managed ? "Yalnız paylaşmaq icazəniz olan əsəri yükləyin. Kafedra müdiri, dekan və ya RİM təsdiqləyəndən sonra hamı görəcək." : "Yalnız öz işinizi göndərin. Təsdiqdən sonra bildiriş alacaqsınız."),
        ].filter(Boolean), () => {
            const data = {title: title.value, author: author.value, technique: technique.value, year: year.value, width_cm: width.value, description: about.value, ...(managed ? {video: video.value} : {})};
            if (!work && !picked) throw new Error("Əsərin şəklini seçin.");
            return onSave(data, picked?.file);
        });
    }, {wide: true});
}

/** Zalların siyahısı. */
export function hallsSheet(root, {halls, builtin, current, canCreate, onOpen, onCreate}) {
    sheet(root, "Sərgi zalları", (body, close) => {
        const card = h => el(`button.gx-hall.is-${h.theme}${h.id === current ? ".is-current" : ""}`, {"aria-current": h.id === current ? "true" : null, onclick: () => { close(); onOpen(h.id); }},
            el("i", {"aria-hidden": "true"}, el("b", {})),
            el("span", {}, el("strong", {}, h.title), el("small", {}, [h.unit_name, h.curator].filter(Boolean).join(" · ") || "Ümumi zal"),
                el("em", {}, `${h.works ?? 0} əsər`, h.is_open ? (h.is_approved === false ? " · təsdiq gözləyir" : "") : " · bağlıdır", h.pending ? el("u", {}, `${h.pending} yoxlanılmalı`) : null)));
        body.append(...(canCreate ? [el("button.gx-btn.is-primary.gx-new", {onclick: () => { close(); onCreate(); }}, "+ Yeni zal")] : []),
            el("div.gx-halls", {}, [...builtin, ...halls].map(card)),
            halls.length ? "" : el("p.gx-note", {}, canCreate ? "Hələ sərgi yoxdur. İlk zalı siz aça bilərsiniz." : "Hələ açıq sərgi yoxdur. Müəllim və ya kafedra zal açanda burada görünəcək."));
    }, {wide: true});
}
