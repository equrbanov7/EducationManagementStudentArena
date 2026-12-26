// Sərgidə «Materiallar»: hazır zalların şəkil, mətn, video və faylları, lövhə kartındakı bölmə. Görünmə qaydası serverdədir.
import {el} from "../shared/dom.js";
import {confirmSheet} from "./forms.js";
import {createApi} from "../materials/api.js";
import {materialList, placeSheet, sheet} from "../materials/ui.js";
import {replacePhotos} from "./photos.js";
import {plaqueForm} from "./plaque_form.js";
import {editOf, hang, newPlaques, withEdits} from "./plaques.js";

/** Lövhədə göstərilən əsas şəkillər: yalnız təsdiqlənmiş və «əsas» seçilmiş; ən son əlavə olunan götürülür. */
export function mainImages(works, rows) {
    return works.filter(w => w.photo).flatMap(w => {
        const row = editOf(w, rows, "image");
        return row ? [{key: w.photo, row}] : [];
    });
}
/** «Bütün zal»a əlavə olunan təsdiqlənmiş şəkillər divarda ayrıca əsər kimi asılır. */
export const wallImages = (hall, rows, url) => rows.filter(r => r.place === `hall:${hall.id}` && r.kind === "image" && !r.is_main && r.status === "approved").map(r => ({
    id: `m-${r.id}`, material: r.id, title: r.title, author: r.source, technique: "", year: null, description: r.body, embed: "", video: "", own: false, review_note: "", submitted_by: "", status: "approved",
    width_cm: r.ratio > 1.15 ? 130 : 190, ratio: r.ratio, src: url(r.id), thumb: url(r.id, true),
}));

export function createExtras({ctx, root, reload}) {
    const api = ctx.urls.materials ? createApi({base: ctx.urls.materials, csrf: ctx.csrf, readOnly: ctx.readOnly}) : null;
    let rows = [], canAdd = false, approver = false, hall = null, turn = 0;
    const options = {toast: ctx.toast, onChange: () => reload()};
    const openPlace = (place, title) => placeSheet(root, api, place, title, {toast: ctx.toast, onClose: touched => { if (touched) reload(); }});
    const waiting = () => (approver ? rows.filter(r => r.status === "pending" && r.can_approve) : []);
    const done = (row, focus) => { ctx.toast(row.status === "approved" ? "Lövhə divardadır" : "Təsdiqə göndərildi. Təsdiqlənəndən sonra hamı görəcək.", {kind: "ok"}); return reload(row.status === "approved" ? focus : ""); };
    return {
        /** Hazır zalın materiallarını gətirir və divara asılacaq əsərlərin tam siyahısını qaytarır. */
        async load(next, works) {
            hall = next; rows = []; canAdd = false; approver = false;
            if (!api || !hall.builtin || hall.id === "demo") return works;
            const mine = ++turn;
            try { const data = await api.hall(hall.id); if (mine === turn) ({materials: rows, can_add: canAdd, is_approver: approver = false} = data); } catch { /* zal materialsız da açılır */ }
            const shown = withEdits(works, rows), fresh = newPlaques(hall, rows);
            const photo = (key, row) => ({key, id: `${row.id}:${row.version}`, url: api.fileUrl(row.id, false, row.version), source: row.place.startsWith("exhibit:") ? row.source || row.title : ""});
            await replacePhotos(works.map(w => w.photo).filter(Boolean), [...mainImages(works, rows).map(({key, row}) => photo(key, row)), ...fresh.flatMap(w => { const row = rows.find(r => r.id === w.plaque); return row.kind === "image" ? [photo(w.photo, row)] : []; })]);
            return [...hang(hall, shown, fresh), ...wallImages(hall, rows, api.fileUrl)];
        },
        get canPlaque() { return !!api && canAdd && !!hall?.builtin && hall.id !== "demo"; },
        /** Yeni lövhə: zalın öz üslubunda, seçilən yerdə. */
        addPlaque(works) {
            plaqueForm(root, {heading: `Yeni lövhə: ${hall.title}`, hall, works, approver, onSave: async (data, file) => {
                const row = await api.add({...data, place: `hall:${hall.id}`, kind: file ? "image" : "text", is_main: "1"}, file);
                done(row, `m-${row.id}`);
            }});
        },
        /** Əlavə edilmiş lövhə və ya hazır lövhənin yazısı / şəkli. */
        editPlaque(work, works) {
            if (work.plaque) {
                const row = rows.find(r => r.id === work.plaque);
                return plaqueForm(root, {heading: "Lövhəni redaktə et", note: row.can_approve ? "" : "Dəyişiklikdən sonra lövhə yenidən təsdiqə gedir və təsdiqə qədər divarda görünmür.", value: row, photo: row.kind === "image" ? api.fileUrl(row.id, true, row.version) : "", hall, works, approver: row.can_approve, onSave: async (data, file) => done((await api.update(row.id, data, file)).material, work.id)});
            }
            const place = `exhibit:${work.id}`, mine = kind => rows.filter(r => r.place === place && r.kind === kind && r.is_main && r.own && r.status === "pending").pop();
            // Təsdiqləyən göstərilən düzəlişin özünü dəyişir; müəllim yeni nüsxə göndərir ki, təsdiqə qədər lövhə olduğu kimi qalsın.
            const target = kind => { const now = editOf(work, rows, kind); return now?.can_approve ? now : mine(kind); };
            const text = target("text"), image = target("image"), changes = rows.filter(r => r.place === place && r.is_main && r.can_edit && r.status !== "rejected");
            const value = text || {title: work.title, years: work.years ?? work.year ?? "", role: work.role ?? work.author, body: work.description, source: work.source || ""};
            return plaqueForm(root, {
                heading: `Lövhəni redaktə et: ${work.title}`, value, photo: image ? api.fileUrl(image.id, true, image.version) : "", hall, approver, note: text?.status === "pending" || image?.status === "pending" ? "Əvvəlki dəyişikliyiniz təsdiq gözləyir." : "",
                onSave: async (data, file) => {
                    const same = ["title", "years", "role", "body", "source"].every(key => (data[key] || "").trim() === (value[key] || "").trim()), saved = [];
                    if (same && !file) throw new Error("Heç nə dəyişməyib.");
                    if (file) { const about = {title: data.title, source: data.source}; saved.push(image ? (await api.update(image.id, about, file)).material : await api.add({...about, place, kind: "image", is_main: "1"}, file)); }
                    if (!same) saved.push(text ? (await api.update(text.id, data)).material : await api.add({...data, place, kind: "text", is_main: "1"}));
                    done(saved.at(-1), work.id);
                },
                onReset: changes.length ? async () => { for (const row of changes) await api.remove(row.id); ctx.toast("Lövhə ilkin halına qayıtdı", {kind: "ok"}); await reload(work.id); } : null,
            });
        },
        /** Kartdakı düymələr. */
        plaqueTools(work, works) {
            const row = work.plaque && rows.find(r => r.id === work.plaque);
            if (row ? !row.can_edit : !this.canPlaque || !work.remake) return "";
            return el("div.gx-tools", {}, el("button.gx-btn", {onclick: () => this.editPlaque(work, works)}, "Lövhəni redaktə et"),
                row ? el("button.gx-link", {onclick: () => confirmSheet(root, "Lövhəni sil", `«${work.title}» zaldan və serverdən silinəcək. Bunu geri qaytarmaq olmur.`, "Sil", async () => { await api.remove(row.id); ctx.toast("Lövhə silindi", {kind: "ok"}); await reload(); })}, "Lövhəni sil") : "");
        },
        get hallButton() { const n = rows.filter(r => r.place === `hall:${hall?.id}` && !(r.is_main && r.status === "approved")).length; return !!api && !!hall?.builtin && hall.id !== "demo" && (n > 0 || canAdd) ? `Materiallar${n ? ` (${n})` : ""}` : ""; },
        /** Təsdiqləyən üçün: bu zalın gözləyənləri, zaldan çıxmadan. */
        get waitingButton() { const n = waiting().length; return n ? `Təsdiq gözləyir (${n})` : ""; },
        openWaiting(works) {
            const names = new Map(works.map(w => [`exhibit:${w.id}`, w.title])), title = hall.title;
            let touched = false;
            const {body} = sheet(root, `Təsdiq gözləyənlər: ${title}`, {wide: true, onClose: () => { if (touched) reload(); }});
            const draw = () => {
                const list = waiting();
                body.replaceChildren(list.length ? materialList(root, api, list, {toast: ctx.toast, placeName: id => names.get(id) || title, onChange: async () => { touched = true; ({materials: rows} = await api.hall(hall.id)); draw(); }}) : el("p.mt-empty", {}, "Hamısı yoxlanıldı."));
            };
            draw();
        },
        openHall: () => openPlace(`hall:${hall.id}`, `Materiallar: ${hall.title}`),
        /** Kartın bölməsi. Öz zalının əsəri üçün siyahı kart açılanda gəlir. */
        section(work, managed) {
            const box = el("section.gx-extras");
            if (!api || !hall || hall.id === "demo" || work.material || work.plaque) return box;
            const place = hall.builtin ? `exhibit:${work.id}` : `work:${work.id}`;
            const draw = (list, add) => box.replaceChildren(...(list.length ? [el("h4", {}, "Əlavə materiallar"), materialList(root, api, list, options)] : []), ...(add ? [el("button.gx-btn", {onclick: () => openPlace(place, `Materiallar: ${work.title}`)}, "+ Material")] : []));
            if (hall.builtin) draw(rows.filter(r => r.place === place && !(r.is_main && r.status === "approved")), canAdd);
            else api.place(place).then(data => draw(data.materials, data.can_add && managed)).catch(() => {});
            return box;
        },
    };
}
