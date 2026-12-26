// «Müəllimin turu»: müəllim 3–10 əsərdən gəzinti qurur, keçidini paylaşır; açan dayanacaqdan dayanacağa gedir.
// Tur kafedra müdiri, dekan və ya RİM təsdiqindən sonra başqalarına açılır. Kim qurur, hansı əsər görünür: server qərar verir (apps/labs/exhibition/tours.py). Sual yalnız oxunur, cavab toplanmır.
import {copyText, el} from "../shared/dom.js";
import {confirmSheet, sheet} from "./forms.js";

export const MIN_STOPS = 3, MAX_STOPS = 10;
const fold = s => String(s || "").toLocaleLowerCase("az");
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const solemn = hall => !!hall && (!!hall.solemn || hall.theme === "memorial");
/** Tura düşə bilən əsər: hamıya açıq zalda, təsdiqlənmiş; sonradan əlavə olunmuş lövhə və material yox. */
export const fits = (hall, work) => !!hall && !!work && work.status === "approved" && !work.material && !work.plaque && (hall.builtin || (!!hall.is_open && !!hall.is_approved));
const stopOf = (hall, work) => ({hall: hall.id, work: work.id, title: work.title, hall_title: hall.title, solemn: solemn(hall), available: true, note: "", question: ""});
export const move = (list, from, to) => { if (to < 0 || to >= list.length) return list; const out = [...list]; out.splice(to, 0, ...out.splice(from, 1)); return out; };
export const emptyDraft = () => ({id: "", title: "", intro: "", stops: []});
/** Saxlanmış qaralama: pozuq məlumat turu sındırmır. */
export function readDraft(value) {
    const d = value && typeof value === "object" ? value : {}, text = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
    const stops = (Array.isArray(d.stops) ? d.stops : []).filter(s => s && typeof s.work === "string" && typeof s.hall === "string").slice(0, MAX_STOPS);
    return {id: UUID.test(d.id) ? d.id : "", title: text(d.title, 120), intro: text(d.intro, 600), stops: stops.map(s => ({
        hall: s.hall, work: s.work, title: text(s.title, 120), hall_title: text(s.hall_title, 120), solemn: !!s.solemn, available: s.available !== false, note: text(s.note, 600), question: s.solemn ? "" : text(s.question, 300)}))};
}

/**
 * createTours(host) → {button (üst zolaq), panel (gəzinti paneli), cardButton(work), openLink(): Promise<bool>, open(id), save(), hallChanged(), destroy()}
 */
export function createTours(host) {
    const {ctx, root} = host, url = ctx.urls?.tours || "/labs/exhibitions/tours/";
    let canCreate = false, approver = false, mine = [], pending = [], draft = readDraft(host.saved?.tours), dead = false, card = null;
    const say = (text, kind = "ok") => ctx.toast(text, {kind});
    const send = (path, data) => host.api(url + path, {method: "POST", data});

    // ── üst zolaq və kart düyməsi ─────────────────────────────────────────
    const button = el("button.gx-btn", {hidden: true, onclick: openList, title: "Seçdiyiniz əsərlərdən gəzinti qurun və keçidini paylaşın"});
    const has = id => draft.stops.some(s => s.work === id);
    function draw() {
        button.hidden = !(canCreate || approver); button.textContent = pending.length ? `Turlar: ${pending.length} təsdiq gözləyir` : draft.stops.length ? `Turlar (${draft.stops.length})` : "Turlar";
        if (!card) return;
        const hall = host.hall(), on = has(card.work.id);
        card.node.hidden = !canCreate || !(on || fits(hall, card.work));
        card.node.textContent = on ? "✓ Turdadır, çıxar" : "+ Tura əlavə et"; card.node.setAttribute("aria-pressed", String(on));
    }
    function toggle(hall, work) {
        if (has(work.id)) draft.stops = draft.stops.filter(s => s.work !== work.id);
        else if (draft.stops.length >= MAX_STOPS) { say(`Bir turda ən çox ${MAX_STOPS} əsər olur.`, "warn"); return false; }
        else draft.stops.push(stopOf(hall, work));
        draw(); host.changed();
        return true;
    }
    async function refresh() {
        const data = await host.api(url);
        if (dead) return;
        mine = data.tours; pending = data.pending || []; approver = !!data.is_approver && !host.readOnly; canCreate = data.can_create && !host.readOnly; draw();
    }
    const ready = refresh().catch(() => { /* turlar açılmasa da sərgi işləyir */ });

    // ── turlarım ──────────────────────────────────────────────────────────
    function link(id) {
        const page = new URL(document.querySelector("[data-science-room]")?.dataset.pageUrl || location.pathname, location.origin);
        page.search = new URLSearchParams({room: "design", open: "design_gallery", tour: id});
        return page.href;
    }
    async function copy(id) { const href = link(id); say((await copyText(href)) ? "Turun keçidi kopyalandı" : href); }
    function openList() {
        host.stopTour();
        sheet(root, "Müəllim turları", (body, close) => {
            const list = el("ul.gx-tours"), error = el("p.gx-error", {role: "alert"});
            const show = () => list.replaceChildren(...mine.map(t => el("li", {}, el("div", {}, el("strong", {}, t.title), el("small", {}, `${t.stops} əsər${t.is_approved ? "" : ", təsdiq gözləyir"}`)), el("div.gx-tours-tools", {},
                el("button.gx-btn", {onclick: () => { close(); open(t.id); }}, "Gəz"), el("button.gx-btn", {onclick: () => copy(t.id)}, "Keçidi kopyala"),
                el("button.gx-btn", {onclick: () => edit(t.id).then(close, err => { error.textContent = err.message; })}, "Redaktə"),
                el("button.gx-link", {"aria-label": `${t.title}: sil`, onclick: () => confirmSheet(root, "Turu sil", `«${t.title}» silinəcək, paylaşdığınız keçid işləməyəcək. Əsərlər yerində qalır.`, "Sil", async () => {
                    await send(`${t.id}/delete/`, {}); mine = mine.filter(x => x.id !== t.id);
                    if (draft.id === t.id) draft = emptyDraft();
                    if (tour?.id === t.id) end();
                    draw(); show(); host.changed(); say("Tur silindi");
                })}, "Sil")))));
            show();
            const queue = pending.length ? [el("h4", {}, "Təsdiq gözləyən turlar"), el("ul.gx-tours", {}, pending.map(t => el("li", {}, el("div", {}, el("strong", {}, t.title), el("small", {}, [t.author, `${t.stops} əsər`].filter(Boolean).join(" · "))),
                el("div.gx-tours-tools", {}, el("button.gx-btn.is-primary", {"aria-label": `${t.title}: bax və təsdiqlə`, onclick: () => review(t.id).then(close, err => { error.textContent = err.message; })}, "Bax və təsdiqlə")))))] : [];
            if (!canCreate) { body.append(...queue, error, queue.length ? "" : el("p.gx-note", {}, "Təsdiq gözləyən tur yoxdur.")); return; }
            const waiting = draft.stops.length || draft.title;
            body.append(el("p", {}, `${MIN_STOPS}–${MAX_STOPS} əsər seçin, hər birinə qeyd və ya sual yazın, keçidi tələbələrə göndərin. Keçid yalnız universitetin sistemə daxil olmuş istifadəçilərinə açılır.${approver ? "" : " Turu əvvəl kafedra müdiri, dekan və ya RİM təsdiqləyir; dəyişiklikdən sonra təsdiq yenidən lazımdır."}`), ...queue,
                el("div.gx-tours-tools", {}, waiting ? el("button.gx-btn.is-primary", {onclick: () => { close(); build(); }}, draft.id ? "Redaktəyə davam et" : "Qaralamaya davam et") : null,
                    el(`button.gx-btn${waiting ? "" : ".is-primary"}`, {onclick: () => { const start = () => { draft = emptyDraft(); draw(); host.changed(); close(); build(); }; if (waiting) confirmSheet(root, "Yeni tur", "Yadda saxlanmamış qaralama silinəcək.", "Yeni tur", async () => start(), "is-primary"); else start(); }}, "+ Yeni tur")),
                error, mine.length ? el("h4", {}, "Turlarım") : el("p.gx-note", {}, "Hələ turunuz yoxdur."), list);
        }, {wide: true});
    }
    /** Təsdiqləyən bütün qeydləri və sualları bir pəncərədə oxuyur; serverə gördüyü versiya gedir. */
    async function review(id) {
        const {tour: data} = await host.api(`${url}${id}/`);
        sheet(root, "Turu təsdiqlə", (body, close) => {
            const error = el("p.gx-error", {role: "alert"});
            const ok = el("button.gx-btn.is-primary", {onclick: async () => {
                ok.disabled = true;
                try { await send(`${id}/approve/`, {version: data.version}); } catch (err) { error.textContent = err.message; ok.disabled = err.status === 409; return; }
                if (dead) return;
                pending = pending.filter(t => t.id !== id);
                if (tour?.id === id) { tour.can_approve = false; tour.is_approved = true; write(tour.stops[at]); }
                draw(); close(); say("Tur təsdiqləndi, keçid hamıya açıqdır");
            }}, "Təsdiqlə");
            body.append(el("h4", {}, data.title), el("p.gx-credit", {}, `Turu quran: ${data.author}`), data.intro ? el("p", {}, data.intro) : "",
                el("ol.gx-stops", {}, data.stops.map(named).map((s, i) => el("li", {}, el("div", {}, el("strong", {}, `${i + 1}. ${s.title}`), " ", el("small", {}, s.available ? s.hall_title : "Əsər hazırda bağlıdır")), s.note ? el("p.gx-text", {}, s.note) : null, s.question ? el("p.gx-text", {}, el("b", {}, "Sual: "), s.question) : null))),
                error, el("div.gx-actions", {}, el("button.gx-btn", {onclick: () => { close(); open(id); }}, "Turu gəz"), data.can_approve ? ok : null));
        }, {wide: true});
    }
    async function edit(id) {
        const {tour: data} = await host.api(`${url}${id}/`);
        draft = readDraft({...data, stops: data.stops.map(named)}); draw(); build();
    }
    /** Hazır zalın lövhəsinin adı brauzerdədir, server yalnız açarını saxlayır. */
    function named(stop) {
        const pack = host.builtin.find(b => b.hall.id === stop.hall), work = pack?.works.find(w => w.id === stop.work);
        if (pack) return {...stop, title: work?.title || "Lövhə", hall_title: pack.hall.title, solemn: solemn(pack.hall)};
        return {...stop, title: stop.title || "Bağlı əsər"};
    }

    // ── turu qurmaq ───────────────────────────────────────────────────────
    function build() {
        sheet(root, draft.id ? "Turu redaktə et" : "Yeni tur", (body, close) => {
            const keep = (key, node) => { node.addEventListener("input", () => { draft[key] = node.value; }); return node; };
            const title = keep("title", el("input", {value: draft.title, maxLength: 120, placeholder: "Məsələn: Kompozisiyada qızıl bölgü"})), intro = keep("intro", el("textarea", {rows: 2, maxLength: 600, value: draft.intro, placeholder: "Tur nə haqqındadır? İlk dayanacaqda göstərilir."}));
            const list = el("ol.gx-stops"), count = el("p.gx-note", {role: "status"}), error = el("p.gx-error", {role: "alert"});
            const save = el("button.gx-btn.is-primary", {onclick: store}, "Yadda saxla");
            function show(focus) {
                count.textContent = `${draft.stops.length} / ${MAX_STOPS} əsər${draft.stops.length < MIN_STOPS ? `. Ən azı ${MIN_STOPS} əsər lazımdır.` : ""}`;
                const shift = (i, to, way) => { draft.stops = move(draft.stops, i, to); show([to, way]); };
                list.replaceChildren(...draft.stops.map((s, i) => el("li", {},
                    el("div.gx-stop-top", {}, el("div", {}, el("strong", {}, `${i + 1}. ${s.title}`), el("small", {}, s.available ? s.hall_title : "Hazırda bağlıdır, başqalarına göstərilmir")),
                        el("div.gx-stop-tools", {}, el("button.gx-round", {"aria-label": `${s.title}: yuxarı`, "data-way": "up", disabled: i === 0, onclick: () => shift(i, i - 1, "up")}, "↑"), el("button.gx-round", {"aria-label": `${s.title}: aşağı`, "data-way": "down", disabled: i === draft.stops.length - 1, onclick: () => shift(i, i + 1, "down")}, "↓"),
                            el("button.gx-round", {"aria-label": `${s.title}: turdan çıxar`, "data-way": "off", onclick: () => { draft.stops.splice(i, 1); draw(); show([Math.min(i, draft.stops.length - 1), "off"]); }}, "×"))),
                    el("label.gx-field", {}, el("span", {}, "Qeyd (istəyə bağlı)"), el("textarea", {rows: 2, maxLength: 600, value: s.note, placeholder: "Nəyə diqqət yetirsinlər?", oninput: e => { s.note = e.target.value; }})),
                    s.solemn ? el("p.gx-note", {}, "Xatirə zalının lövhəsinə sual yazılmır.") : el("label.gx-field", {}, el("span", {}, "Sual (istəyə bağlı, cavab toplanmır)"), el("input", {maxLength: 300, value: s.question, oninput: e => { s.question = e.target.value; }})))));
                if (focus) { const row = list.children[focus[0]], node = row?.querySelector(`[data-way="${focus[1]}"]:not(:disabled)`) || row?.querySelector("button:not(:disabled)") || pickBtn; node.focus(); }
            }
            const pickBtn = el("button.gx-btn", {onclick: () => pick(() => show())}, "+ Əsər seç");
            async function store() {
                error.textContent = !draft.title.trim() ? "Turun adını yazın." : draft.stops.length < MIN_STOPS ? `Ən azı ${MIN_STOPS} əsər seçin.` : "";
                if (error.textContent) { if (!draft.title.trim()) title.focus(); return; }
                save.disabled = true;
                try {
                    const data = {title: draft.title, intro: draft.intro, stops: draft.stops.map(({work, note, question}) => ({work, note, question}))};
                    const {tour: made} = await send(draft.id ? `${draft.id}/` : "", data);
                    if (dead) return;
                    draft = emptyDraft(); close(); draw(); host.changed();
                    await refresh().catch(() => {});
                    sheet(root, made.is_approved === false ? "Tur təsdiqə göndərildi" : "Tur hazırdır", (box, shut) => box.append(el("p", {}, `«${made.title}»: ${made.stops.length} əsər. ${made.is_approved === false ? "Tur təsdiqə göndərildi. Təsdiqlənənə qədər keçid yalnız sizə və təsdiqləyənə açılır." : "Keçidi tələbələrə göndərin."}`), el("input", {readOnly: true, value: link(made.id), "aria-label": "Turun keçidi", onfocus: e => e.target.select()}),
                        el("div.gx-actions", {}, el("button.gx-btn", {onclick: () => { shut(); open(made.id); }}, "Turu gəz"), el("button.gx-btn.is-primary", {onclick: () => copy(made.id)}, "Keçidi kopyala"))));
                } catch (err) { error.textContent = err.message || "Yadda saxlanmadı. Yenidən cəhd edin."; save.disabled = false; }
            }
            body.append(el("label.gx-field", {}, el("span", {}, "Turun adı"), title), el("label.gx-field", {}, el("span", {}, "Giriş sözü (istəyə bağlı)"), intro), count, list, pickBtn, error,
                el("div.gx-actions", {}, el("button.gx-btn", {onclick: close}, "Bağla"), save));
            body.closest("dialog").addEventListener("close", () => { if (!dead) host.changed(); });     // yarımçıq tur qaralamada qalır
            show();
        }, {wide: true});
    }
    /** Əsər seçimi: zal düymələri, axtarış və siyahı. */
    function pick(done) {
        sheet(root, "Tura əsər seçin", (body, close) => {
            const halls = el("div.gx-chips", {role: "group", "aria-label": "Zal"}), rows = el("div.gx-units.gx-pick"), count = el("p.gx-note", {role: "status"});
            const find = el("input", {type: "search", placeholder: "Əsər və ya müəllif", "aria-label": "Əsər axtar", oninput: draw2});
            let pack = null, turn = 0;
            function draw2() {
                const q = fold(find.value.trim()), {hall, works} = pack || {works: []};
                count.textContent = `${draft.stops.length} / ${MAX_STOPS} seçilib`;
                const shown = works.filter(w => fits(hall, w) && fold(`${w.title} ${w.author}`).includes(q));
                rows.replaceChildren(...shown.map(w => el("button.gx-unit", {"aria-pressed": String(has(w.id)), onclick: e => { if (toggle(hall, w)) { e.currentTarget.setAttribute("aria-pressed", String(has(w.id))); count.textContent = `${draft.stops.length} / ${MAX_STOPS} seçilib`; } }}, el("b", {}, w.title), el("small", {}, w.author || ""))));
                if (pack && !shown.length) rows.append(el("p.gx-note", {}, "Uyğun əsər yoxdur."));
            }
            async function choose(hall, chip) {
                const mark = ++turn;
                [...halls.children].forEach(c => c.setAttribute("aria-pressed", String(c === chip)));
                pack = host.builtin.find(b => b.hall.id === hall.id) || null;
                if (!pack) {
                    rows.replaceChildren(el("p.gx-note", {}, "Yüklənir…"));
                    try { const data = await host.api(`${host.base}${hall.id}/`); if (mark !== turn) return; pack = {hall: data.hall, works: data.works}; } catch (err) { if (mark === turn) rows.replaceChildren(el("p.gx-error", {}, err.message)); return; }
                }
                find.value = ""; draw2();
            }
            const chipOf = hall => { const chip = el("button.gx-chip", {"aria-pressed": "false", onclick: () => choose(hall, chip)}, hall.title); return chip; };
            const now = host.hall()?.id, ready = host.builtin.map(b => b.hall);
            halls.append(...ready.map(chipOf));
            const start = ready.findIndex(h => h.id === now);
            choose(ready[Math.max(0, start)], halls.children[Math.max(0, start)]);
            host.api(host.base).then(data => {
                const open = data.halls.filter(h => h.is_open && h.is_approved), chips = open.map(chipOf), at = open.findIndex(h => h.id === now);
                halls.append(...chips);
                if (at >= 0 && turn === 1) choose(open[at], chips[at]);
            }).catch(() => {});
            body.append(halls, find, count, rows, el("div.gx-actions", {}, el("button.gx-btn.is-primary", {onclick: close}, "Hazırdır")));
            body.closest("dialog").addEventListener("close", () => done());
        }, {wide: true});
    }

    // ── turu gəzmək ───────────────────────────────────────────────────────
    let tour = null, at = 0, step = 0;
    const count = el("small"), head = el("strong"), text = el("div.gx-walk-text", {tabIndex: -1}), back = el("button.gx-btn", {onclick: () => go(at - 1)}, "‹ Əvvəlki"), next = el("button.gx-btn.is-primary", {onclick: () => (at + 1 < tour.stops.length ? go(at + 1) : end(true))});
    const fold2 = el("button.gx-link", {"aria-expanded": "true", onclick: () => { const on = panel.classList.toggle("is-small"); fold2.setAttribute("aria-expanded", String(!on)); fold2.textContent = on ? "Mətni göstər" : "Mətni gizlət"; }}, "Mətni gizlət");
    const panel = el("section.gx-walk", {hidden: true, "aria-label": "Müəllimin turu"}, el("div.gx-walk-top", {}, el("div", {}, count, head), el("button.gx-x", {"aria-label": "Turdan çıx", onclick: () => end()}, "×")), text,
        el("div.gx-walk-tools", {}, back, next, el("button.gx-btn", {onclick: () => go(at)}, "Əsərə qayıt")), el("div.gx-walk-tools", {}, fold2, el("button.gx-link", {onclick: () => copy(tour.id)}, "Keçidi kopyala")));
    async function open(id) {
        let data;
        try { ({tour: data} = await host.api(`${url}${id}/`)); } catch (err) { if (!dead) say(err.message || "Tur açılmadı.", "warn"); return false; }
        if (dead) return false;
        if (!data.stops.length) { say("Bu turda hazırda açıq əsər yoxdur.", "warn"); return false; }
        host.stopTour(); tour = {...data, stops: data.stops.map(named)};
        panel.hidden = false; root.classList.add("is-touring");
        await go(0);
        return true;
    }
    async function go(index) {
        if (!tour || index < 0 || index >= tour.stops.length) return;
        const mark = ++step, stop = tour.stops[index];
        at = index; host.stopTour(); write(stop);
        if (!stop.available) { host.hide(); return; }
        const place = () => (host.hall()?.id === stop.hall ? host.works().findIndex(w => w.id === stop.work) : -1);
        const near = place();
        if (near >= 0) host.show(near); else await host.openHall(stop.hall, {focus: stop.work});
        if (dead || mark !== step || !tour) return;
        if (place() < 0) { host.hide(); text.prepend(el("p.gx-error", {}, "Bu əsər indi zalda tapılmadı. Növbəti dayanacağa keçin.")); }
    }
    function write(stop) {
        const last = at + 1 === tour.stops.length;
        count.textContent = `${tour.title} · ${at + 1} / ${tour.stops.length}`; head.textContent = stop.title;
        text.replaceChildren(...[
            tour.is_approved === false ? el("p.gx-state", {}, "Təsdiq gözləyir. ", tour.can_approve ? el("button.gx-link", {onclick: () => review(tour.id).catch(err => say(err.message, "warn"))}, "Bax və təsdiqlə") : null) : null,
            at === 0 && tour.author ? el("p.gx-credit", {}, `Turu quran: ${tour.author}`) : null, at === 0 && tour.intro ? el("p", {}, tour.intro) : null,
            stop.available ? el("p.gx-credit", {}, stop.hall_title) : el("p.gx-note", {}, "Bu əsər hazırda bağlıdır. Başqa istifadəçilər bu dayanacağı görmür."),
            stop.note ? el("p", {}, stop.note) : null, stop.question && !stop.solemn ? el("p.gx-ask", {}, el("b", {}, "Düşünün: "), stop.question) : null].filter(Boolean));
        text.scrollTop = 0; back.disabled = at === 0; next.textContent = last ? "Turu bitir" : "Növbəti ›";
        ctx.announce?.(`${at + 1} / ${tour.stops.length}. ${stop.title}. ${stop.note} ${stop.solemn ? "" : stop.question}`.trim());
    }
    function end(done) {
        if (!tour) return;
        tour = null; step += 1; panel.hidden = true; root.classList.remove("is-touring");
        if (done) say("Tur bitdi");
    }

    return {
        button, panel, ready, open,
        /** Kartdakı «Tura əlavə et» düyməsi (yalnız tur qura bilənə görünür). */
        cardButton(work) { card = {work, node: el("button.gx-btn", {hidden: true, onclick: () => toggle(host.hall(), work)})}; draw(); return card.node; },
        /** Keçiddəki ?tour= bir dəfə işləyir. Tur açılmayıbsa false: adi başlanğıc zal göstərilir. */
        async openLink() {
            const id = ctx.startQuery?.get("tour") || "";
            ctx.startQuery?.delete("tour");
            return UUID.test(id) ? open(id) : false;
        },
        hallChanged: draw,
        save: () => (draft.title || draft.intro || draft.stops.length ? draft : undefined),
        destroy() { dead = true; tour = null; card = null; root.classList.remove("is-touring"); panel.remove(); button.remove(); },
    };
}
