// «Sərgiyə göndər» və «Sərgidəki işlərim» (2026-12-26): dizayn otağında çəkilən iş virtual sərginin açıq zalına təsdiqə gedir.
// Qaydalar serverdədir (apps/labs/exhibition/service.py): göndərilən iş təsdiqə qədər yalnız müəllifə və təsdiqləyənə görünür.
import {el} from "./shared/dom.js";

const SUBJECTS = new Set(["design", "architecture"]);
const STATUS = {approved: "Divardadır", pending: "Təsdiq gözləyir", rejected: "Geri qaytarılıb"};
const MIN_SIDE = 200;

/** Bu təcrübədən iş göndərmək olarmı: otaq uyğundur, səhnə kətandır, yazmaq icazəsi var. */
export const canShow = (subject, meta, readOnly) => SUBJECTS.has(subject) && meta?.renderer !== "dom" && meta?.exports !== false && !readOnly;

/** Səhnənin şəkli. WebGL buferi kadrdan sonra silinir, ona görə şəkil eyni kadrın içində götürülür. */
export function snapshot(canvas) {
    return new Promise((done, fail) => requestAnimationFrame(() => {
        if (!canvas || Math.min(canvas.width, canvas.height) < MIN_SIDE) { fail(new Error("Səhnənin şəkli alınmadı.")); return; }
        try { canvas.toBlob(blob => (blob ? done(blob) : fail(new Error("Səhnənin şəkli alınmadı."))), "image/png"); } catch (e) { fail(e); }
    }));
}

/** Kətan: təcrübə `picture()` verirsə, yalnız işin özü (panelsiz), yoxsa bütün səhnə. createShow({root, api, url, csrf, toast, openHall}) → {send({canvas, title}), mine()} */
export function createShow({root, api, url, csrf, toast, openHall}) {
    function dialog(title, wide = false) {
        const box = el(`dialog.sr-dialog.sr-show${wide ? ".sr-dialog-wide" : ""}`, {"aria-label": title, lang: "az"});
        const close = () => box.close(), body = el("div.sr-dialog-body", {}, el("div.sr-dialog-head", {}, el("h3", {}, title), el("button.sr-btn.sr-btn-ghost", {onclick: close}, "Bağla")));
        box.append(body);
        box.addEventListener("close", () => box.remove());
        (root.querySelector(".sr-room") || root).append(box); box.showModal();
        return {box, body, close};
    }
    const field = (label, input) => el("label.sr-field", {}, el("span", {}, label), input);

    async function upload(hall, fields, blob) {
        const form = new FormData();
        Object.entries(fields).forEach(([key, value]) => form.append(key, value));
        form.append("image", new File([blob], "is.png", {type: "image/png"}));
        const res = await fetch(`${url}${hall}/works/`, {method: "POST", body: form, credentials: "same-origin", headers: {"X-CSRFToken": csrf(), "X-Requested-With": "XMLHttpRequest", Accept: "application/json"}});
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.message || "Göndərmək alınmadı. Yenidən cəhd edin.");
        return data.work;
    }

    async function send({canvas, title}) {
        if (!canvas) { toast("Göndərmək üçün əvvəl işi hazırlayın.", {kind: "warn"}); return; }
        const {box, body, close} = dialog("İşi sərgiyə göndər");
        const wait = el("p", {role: "status"}, "Yüklənir…"); body.append(wait);
        let blob, list;
        try { [blob, list] = await Promise.all([snapshot(canvas), api(url)]); } catch (e) { wait.textContent = e.message; return; }
        if (!box.isConnected) return;
        const halls = (list.halls || []).filter(h => h.accepts_works && h.is_open && h.is_approved !== false);
        if (!halls.length) { wait.textContent = "Hazırda iş qəbul edən açıq sərgi zalı yoxdur. Müəllim və ya kafedra zal açanda buradan göndərə bilərsiniz."; return; }
        let hall = halls[0].id;
        const photo = URL.createObjectURL(blob);
        box.addEventListener("close", () => URL.revokeObjectURL(photo));
        const options = halls.map(h => el("label.sr-show-hall", {}, el("input", {type: "radio", name: "sr-show-hall", value: h.id, checked: h.id === hall, onchange: () => { hall = h.id; }}), el("span", {}, el("strong", {}, h.title), el("small", {}, h.unit_name || "Ümumi zal"))));
        const name = el("input", {value: title || "", maxLength: 120, required: true}), author = el("input", {value: list.me || "", maxLength: 120, required: true});
        const about = el("textarea", {rows: 3, maxLength: 1500, placeholder: "İdeya nədir, hansı qaydanı tətbiq etdiniz?"});
        const error = el("p.sr-dialog-error", {role: "alert"}), go = el("button.sr-btn", {type: "submit"}, "Təsdiqə göndər");
        const form = el("form.sr-show-form", {noValidate: true, onsubmit: async e => {
            e.preventDefault();
            if (go.disabled) return;
            go.disabled = true; error.textContent = "";
            try {
                const work = await upload(hall, {title: name.value, author: author.value, technique: "Rəqəmsal", year: String(new Date().getFullYear()), width_cm: "120", description: about.value}, blob);
                close();
                toast(work.status === "approved" ? "İş sərgidə asıldı." : "İş təsdiqə göndərildi. Cavab bildirişlə gələcək.", {kind: "ok"});
            } catch (err) { error.textContent = err.message; go.disabled = false; }
        }}, el("img.sr-show-photo", {src: photo, alt: "Göndəriləcək iş"}), el("fieldset.sr-show-halls", {}, el("legend", {}, "Zal"), options), field("İşin adı", name), field("Müəllif", author), field("Haqqında", about),
        el("p.sr-show-note", {}, "Yalnız öz işinizi göndərin. Kafedra müdiri, dekan və ya RİM təsdiqləyəndən sonra hamı görəcək."), error, el("div.sr-dialog-actions", {}, go));
        wait.replaceWith(form); name.focus();
    }

    /** Şəxsi portfolio: istifadəçinin bütün zallardakı işləri, vəziyyəti və rəyi ilə. */
    async function mine() {
        const {box, body, close} = dialog("Sərgidəki işlərim", true);
        const wait = el("p", {role: "status"}, "Yüklənir…"); body.append(wait);
        let works;
        try { works = (await api(`${url}mine/`)).works || []; } catch (e) { wait.textContent = e.message; return; }
        if (!box.isConnected) return;
        if (!works.length) { wait.textContent = "Hələ işiniz yoxdur. Dizayn otağında iş hazırlayın və «İxrac» → «Sərgiyə göndər» seçin."; return; }
        const on = works.filter(w => w.status === "approved").length;
        wait.textContent = `${works.length} iş, divarda: ${on}`;
        body.append(el("ul.sr-folio", {}, works.map(w => el(`li.is-${w.status}`, {},
            el("img", {src: `${url}works/${w.id}/image/?size=thumb&v=${w.version}`, alt: w.title, loading: "lazy"}),
            el("div", {}, el("b", {}, STATUS[w.status] || ""), el("strong", {}, w.title), el("small", {}, [w.hall_title, w.year].filter(Boolean).join(" · ")), w.review_note ? el("p", {}, w.review_note) : null,
                el("div.sr-folio-acts", {},
                    w.hall_open ? el("button.sr-btn.sr-btn-ghost", {onclick: () => { close(); openHall(w.hall); }}, "Zalda bax") : null,
                    el("a.sr-btn.sr-btn-ghost", {href: `${url}works/${w.id}/image/?v=${w.version}`, download: `${w.title}.jpg`}, "Şəkli yüklə")))))));
    }
    return {send, mine};
}
