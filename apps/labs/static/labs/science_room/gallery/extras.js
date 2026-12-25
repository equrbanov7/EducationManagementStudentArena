// Sərgidə «Materiallar»: hazır zalların şəkil, mətn, video və faylları, lövhə kartındakı bölmə. Görünmə qaydası serverdədir.
import {el} from "../shared/dom.js";
import {createApi} from "../materials/api.js";
import {materialList, placeSheet} from "../materials/ui.js";
import {replacePhotos} from "./photos.js";

/** Lövhədə göstərilən əsas şəkillər: yalnız təsdiqlənmiş və «əsas» seçilmiş; siyahıda birinci gələn götürülür. */
export function mainImages(works, rows) {
    return works.filter(w => w.photo).flatMap(w => {
        const row = rows.find(r => r.place === `exhibit:${w.id}` && r.kind === "image" && r.is_main && r.status === "approved");
        return row ? [{key: w.photo, row}] : [];
    });
}
/** «Bütün zal»a əlavə olunan təsdiqlənmiş şəkillər divarda ayrıca əsər kimi asılır. */
export const wallImages = (hall, rows, url) => rows.filter(r => r.place === `hall:${hall.id}` && r.kind === "image" && r.status === "approved").map(r => ({
    id: `m-${r.id}`, material: r.id, title: r.title, author: r.source, technique: "", year: null, description: r.body, embed: "", video: "", own: false, review_note: "", submitted_by: "", status: "approved",
    width_cm: r.ratio > 1.15 ? 130 : 190, ratio: r.ratio, src: url(r.id), thumb: url(r.id, true),
}));

export function createExtras({ctx, root, reload}) {
    const api = ctx.urls.materials ? createApi({base: ctx.urls.materials, csrf: ctx.csrf, readOnly: ctx.readOnly}) : null;
    let rows = [], canAdd = false, hall = null, turn = 0;
    const options = {toast: ctx.toast, onChange: () => reload()};
    const openPlace = (place, title) => placeSheet(root, api, place, title, {toast: ctx.toast, onClose: touched => { if (touched) reload(); }});
    return {
        /** Hazır zalın materiallarını gətirir və divara asılacaq əsərlərin tam siyahısını qaytarır. */
        async load(next, works) {
            hall = next; rows = []; canAdd = false;
            if (!api || !hall.builtin || hall.id === "demo") return works;
            const mine = ++turn;
            try { const data = await api.hall(hall.id); if (mine === turn) ({materials: rows, can_add: canAdd} = data); } catch { /* zal materialsız da açılır */ }
            await replacePhotos(works.map(w => w.photo).filter(Boolean), mainImages(works, rows).map(({key, row}) => ({key, id: row.id, url: api.fileUrl(row.id), source: row.source || row.title})));
            return [...works, ...wallImages(hall, rows, api.fileUrl)];
        },
        get hallButton() { const n = rows.filter(r => r.place === `hall:${hall?.id}`).length; return !!api && !!hall?.builtin && hall.id !== "demo" && (n > 0 || canAdd) ? `Materiallar${n ? ` (${n})` : ""}` : ""; },
        openHall: () => openPlace(`hall:${hall.id}`, `Materiallar: ${hall.title}`),
        /** Kartın bölməsi. Öz zalının əsəri üçün siyahı kart açılanda gəlir. */
        section(work, managed) {
            const box = el("section.gx-extras");
            if (!api || !hall || hall.id === "demo" || work.material) return box;
            const place = hall.builtin ? `exhibit:${work.id}` : `work:${work.id}`;
            const draw = (list, add) => box.replaceChildren(...(list.length ? [el("h4", {}, "Əlavə materiallar"), materialList(root, api, list, options)] : []), ...(add ? [el("button.gx-btn", {onclick: () => openPlace(place, `Materiallar: ${work.title}`)}, "+ Material")] : []));
            if (hall.builtin) draw(rows.filter(r => r.place === place), canAdd);
            else api.place(place).then(data => draw(data.materials, data.can_add && managed)).catch(() => {});
            return box;
        },
    };
}
