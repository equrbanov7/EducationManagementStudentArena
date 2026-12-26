// Virtual sərgi — idarəedici: hansı zal açıqdır, gəzinti / siyahı görünüşü, əsər kartı, yükləmə və təsdiq.
import {copyText, el, segmented} from "../shared/dom.js";
import {createAmbience} from "./ambience.js";
import {BUILTIN, demoCanvas} from "./demo.js";
import {confirmSheet, hallForm, musicSheet, workForm} from "./forms.js";
import {createCompare} from "./compare.js";
import {createExtras} from "./extras.js";
import {createFind} from "./find.js";
import {createGuide} from "./guide.js";
import {createListen} from "./listen.js";
import {createFreeWall} from "./free_wall.js";
import {createHall} from "./hall3d.js";
import {createHunt} from "./hunt.js";
import {step} from "./layout.js";
import {createLobby, createMenu, MEMORIAL} from "./lobby.js";
import {canWalk, createAtrium} from "./atrium.js";
import {creditOf, drawn, loadPhotos, photoOf, wikiUrl} from "./photos.js";
import {themeOf} from "./themes.js";
import {createIllusionLab} from "./illusion_lab.js";
import {createNight} from "./night.js";
import {createPassport} from "./passport.js";
import {createSpin} from "./spin.js";
import {createTimeline} from "./timeline.js";
import {createTours} from "./tours.js";
import {createTracks} from "./track.js";
import {createVote} from "./vote.js";
import {openWall} from "./wall.js";

const STATUS = {pending: "Yoxlanılır", rejected: "Qəbul olunmayıb"};
/** Hazır zalların giriş zalındakı sırası. */
const TABS = ["heroes", "history", "sculpture", "painting", "architecture", "carpet", "instruments", "ancient", "wonders", "cultures", "nature", "space", "inventions", "it", "ai", "illusions", "demo"];
const fold = s => String(s || "").toLocaleLowerCase("az");

export function mountGallery(ctx) {
    const base = ctx.urls.exhibitions, saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let halls = [], units = [], canCreate = false, hallMusic = {}, canMusic = false, me = "", {hall, works} = BUILTIN.demo, canSubmit = false;
    let view = saved.view === "list" ? "list" : "walk", scene = null, THREE = null, no3d = false, at = -1, dead = false, turnNo = 0, lastPlace = Number(saved.place) || 0, lastHall = String(saved.hall || "");

    // ── quruluş ───────────────────────────────────────────────────────────
    const name = el("strong", {}), under = el("small", {});
    const hallBtn = el("button.gx-title", {onclick: () => openLobby(), title: "Bütün zallara qayıt"}, el("i", {"aria-hidden": "true"}, "‹"), el("span", {}, name, under));
    const mode = segmented("gx", "Görünüş", [["walk", "Gəzinti"], ["list", "Siyahı"]], view, setView);
    const addBtn = el("button.gx-btn.is-primary", {onclick: () => addWork(), hidden: true});
    const plaqueBtn = el("button.gx-btn.is-primary", {onclick: () => extras.addPlaque(works), hidden: true}, "+ Yeni lövhə");
    const editBtn = el("button.gx-btn", {onclick: editHall, hidden: true, title: "Zalın adı, təsviri, görünüşü və musiqisi"}, "Zalı redaktə et");
    const musicBtn = el("button.gx-btn", {onclick: editMusic, hidden: true}, "Zalın musiqisi");
    const wallBtn = el("button.gx-btn.is-primary.gx-wall-open", {onclick: () => { stopTour(); openWall(root); }, hidden: true, title: "Vətən müharibəsi şəhidlərinin siyahısı: şəkil və axtarış"}, "Xatirə divarı");
    const checkBtn = el("button.gx-btn", {onclick: () => nextPending(), hidden: true}, "Yoxla");
    const linkBtn = el("button.gx-btn", {onclick: shareHall}, "Keçid");
    const copyBtn = el("button.gx-btn", {onclick: copyHall, hidden: true, title: "Redaktə olunan nüsxə yaradır: mətn, video və lövhə dəyişmək olur"}, "Öz zalım kimi köçür");
    const hunt = createHunt({
        works: () => works, hall: () => hall, scene: () => scene, sideOf: i => scene?.sideOf(i), toast: ctx.toast, announce: ctx.announce, changed: () => ctx.changed(),
        sound: (id, options) => { if (music.on) ctx.sound?.play(id, options); }, onFound: () => { if (at >= 0) hide(); },
        onState: on => { root.classList.toggle("is-hunting", on); huntBtn.setAttribute("aria-pressed", String(on)); if (at >= 0) show(at); },
    }, saved.hunt);
    const huntBtn = el("button.gx-btn", {onclick: () => { if (hunt.on) hunt.end(); else { stopTour(); hide(); help.hidden = true; hunt.begin(); } }, "aria-pressed": "false", title: "Gizli buta: ipucunu oxuyun, əsəri tanıyın, yanındakı butanı tapın"}, "Gizli buta");
    const moreBtn = el("button.gx-btn", {onclick: () => extras.openHall(), hidden: true});
    const queueBtn = el("button.gx-btn.is-primary", {onclick: () => extras.openWaiting(works), hidden: true});
    const openBtn = el("button.gx-btn.is-primary", {onclick: approveHall, hidden: true}, "Zalı təsdiqlə");
    const music = createAmbience({el, calm, sound: ctx.sound, track: createTracks()});     // fon musiqisi: yalnız düymə basılandan sonra səslənir
    // Hər zalda lazım olan düymələr göz qabağındadır, qalanı iki menyudadır ki, səhnəyə yer qalsın.
    const explore = createMenu("Kəşf et", [huntBtn]), more = createMenu("Seçimlər", [moreBtn, linkBtn, plaqueBtn, copyBtn, editBtn, musicBtn]);
    const bar = el("header.gx-bar", {}, hallBtn, mode.node, el("span.gx-gap"), checkBtn, queueBtn, openBtn, addBtn, wallBtn, music.button, explore.node, more.node);
    // Giriş iki cürdür: gəzilən muzey binası və ya qapılar siyahısı; seçim yadda qalır.
    let walkIn = saved.walk !== false;
    const enterBy = on => { walkIn = on; ctx.changed(); openLobby(); };
    const lobby = createLobby({calm, picture: work => thumb(work), onOpen: id => openHall(id), onCreate: createNew, onWalk: !calm && canWalk() ? () => enterBy(true) : null, onFreeRoom: () => wall.open()});
    const atrium = createAtrium({ctx, calm, picture: work => thumb(work), onOpen: id => openHall(id), onList: () => enterBy(false), onFreeRoom: () => wall.open()});
    const stage = el("div.gx-stage"), tip = el("span.gx-tip", {hidden: true, "aria-hidden": "true"}, "Yaxından bax");
    const track = el("input.gx-track", {type: "range", min: 0, max: 100, step: 0.5, value: 0, "aria-label": "Zalda yer", oninput: () => scene?.goTo(track.value / 100)});
    const prev = el("button.gx-round", {"aria-label": "Əvvəlki əsər", onclick: () => go(-1)}, "‹"), next = el("button.gx-round", {"aria-label": "Növbəti əsər", onclick: () => go(1)}, "›");
    const help = el("p.gx-help", {}, window.matchMedia?.("(pointer: coarse)").matches ? "«İrəli» düyməsini basılı saxlayın. Ətrafa baxmaq üçün yana sürüşdürün, yaxınlaşmaq üçün əsərə toxunun." : "Gəzmək üçün sürüşdürün və ya ↑ ↓ basılı saxlayın. Əsərə yaxınlaşmaq üçün üstünə basın.");
    const tourBtn = el("button.gx-btn.gx-tour", {onclick: () => toggleTour(), "aria-pressed": "false", title: "Bələdçi gəzintisi: zalı özü gəzdirir"}, "▶ Tur");
    // Telefon: sürgü əvəzinə basılı saxlanan «İrəli» / «Geri».
    const strideBtn = (label, sign, way) => {
        const stop = () => scene?.stride(0);
        return el("button.gx-btn.gx-stride", {onpointerdown: e => { help.hidden = true; e.currentTarget.setPointerCapture?.(e.pointerId); scene?.stride(way); }, onpointerup: stop, onpointercancel: stop, onlostpointercapture: stop,
            onmousedown: e => e.preventDefault(), oncontextmenu: e => e.preventDefault(), onclick: e => { if (!e.detail) scene?.walk(way * 2.5); }}, el("i", {"aria-hidden": "true"}, sign), label);
    };
    const controls = el("div.gx-controls", {}, prev, strideBtn("Geri", "↓", -1), track, strideBtn("İrəli", "↑", 1), next, tourBtn);
    const list = el("div.gx-list"), card = el("aside.gx-card", {hidden: true, "aria-label": "Əsər haqqında"});
    const main = el("div.gx-main", {}, stage, list, tip, help, controls, hunt.panel, card);
    const root = el("div.gx-app", {}, bar, main, lobby.node, atrium.node);
    ctx.viewport.append(root); music.watch(root);
    const heading = root.closest("[data-work]")?.querySelector("[data-title]");     // otağın başlığı: xatirə zalı «sərgi» adlanmır
    const extras = createExtras({ctx, root, reload: focus => openHall(hall.id, {place: scene?.place ?? lastPlace, focus: focus || works[at]?.id})});

    // ── əlavə imkanlar: hər biri öz modulundadır, menyuda və ya əsərin kartında düyməsi var ──
    const host = {
        ctx, root, main, el, calm, saved, readOnly: !!ctx.readOnly, base, builtin: TABS.map(id => BUILTIN[id]),
        hall: () => hall, works: () => works, at: () => at, scene: () => scene, show, hide, stopTour, openHall, openLobby,
        picture: thumb, imageUrl: (work, small) => imageUrl(work, small), duck: on => music.duck(on || Boolean(listen.playing)), changed: () => ctx.changed(),
        api: (url, {method, data} = {}) => ctx.api(url, method ? {method, data} : undefined),
    };
    const find = createFind(host), vote = createVote(host), tours = createTours(host), passport = createPassport(host), wall = createFreeWall(host);
    const features = [find, createCompare(host), createTimeline(host), tours, vote, createSpin(host), createIllusionLab(host), passport, createNight(host), wall];
    main.append(tours.panel);
    features.forEach(f => { if (f.button instanceof Node) explore.add(f.button); });
    /** Əsərin kartındakı əlavə düymələr (modul bu əsərə aid deyilsə boş qaytarır). */
    const cardTools = work => features.flatMap(f => (typeof f.button === "function" ? f.button(work) || [] : f.cardButton?.(work) || []));
    // Alətin səsi və bələdçi eyni anda danışmır.
    const listen = createListen({...host, stopTour: () => { stopTour(); guide.stop(); }});
    const guide = createGuide({...host, duck: on => { if (on) listen.stop(); host.duck(on); }});

    // ── server ────────────────────────────────────────────────────────────
    const send = (path, data) => ctx.api(base + path, {method: "POST", data});
    async function sendForm(path, data, key, file, fail) {
        const form = new FormData();
        Object.entries(data).forEach(([k, v]) => form.append(k, v ?? ""));
        if (file) form.append(key, file, file.name);
        const res = await fetch(base + path, {method: "POST", body: form, credentials: "same-origin", headers: {"X-CSRFToken": ctx.csrf(), "X-Requested-With": "XMLHttpRequest", Accept: "application/json"}});
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.message || `${fail} İnterneti yoxlayıb yenidən cəhd edin.`);
        return payload;
    }
    const upload = async (hallId, data, file) => (await sendForm(`${hallId}/works/`, data, "image", file, "Şəkil göndərilmədi.")).work;
    /** Zalın öz musiqisi: hazır zalda ayrıca siyahıdan, istifadəçi zalında zalın məlumatından. */
    const musicOf = h => (h.builtin ? hallMusic[h.id] : h.music) || null;
    const musicUrl = h => (musicOf(h) ? `${base}music/${h.id}/file/?v=${musicOf(h).version}` : "");
    const saveMusic = (id, {file, remove, ...data}) => (remove ? send(`music/${id}/delete/`, {}) : sendForm(`music/${id}/`, data, "file", file, "Musiqi göndərilmədi."));
    const imageUrl = (work, thumb) => (drawn(work) ? "" : work.src ? (thumb ? work.thumb : work.src) : `${base}works/${work.id}/image/?${thumb ? "size=thumb&" : ""}v=${work.version || 0}`);

    async function loadHalls() {
        const res = await ctx.api(base);
        ({halls, units, me, music: hallMusic = {}} = res); canCreate = res.can_create && !ctx.readOnly; canMusic = !!res.can_music && !ctx.readOnly;
    }
    async function openHall(id, {place = 0, focus = ""} = {}) {
        const mine = ++turnNo;
        stopTour();
        if (BUILTIN[id]) {
            await loadPhotos(BUILTIN[id].works.filter(w => !w.src));
            if (dead || mine !== turnNo) return;
            const ready = await extras.load(BUILTIN[id].hall, BUILTIN[id].works);
            if (dead || mine !== turnNo) return;
            hall = BUILTIN[id].hall; works = ready; canSubmit = false;
        }
        else {
            try {
                const res = await ctx.api(`${base}${id}/`);
                if (dead || mine !== turnNo) return;
                hall = res.hall; works = res.works; canSubmit = res.can_submit; extras.load(hall, works);
            } catch (err) {
                if (dead || mine !== turnNo) return;
                ctx.toast(err.message, {kind: "warn"});
                if (!lobby.open && !atrium.open) openLobby();
                return;
            }
        }
        lastPlace = place; lobby.hide(); atrium.hide(); root.classList.remove("in-lobby"); music.setPaused(!musicOf(hall));
        lastHall = hall.id; if (hunt.on) hunt.end();
        ctx.changed();
        await render();
        const index = works.findIndex(w => w.id === focus);
        if (index >= 0) show(index);
        ctx.announce(`${hall.title}. ${works.length} əsər.`);
    }
    async function refresh(focus) {
        const place = scene?.place ?? lastPlace;
        await loadHalls().catch(() => {});
        await openHall(hall.id, {place, focus});
    }

    // ── görünüş ───────────────────────────────────────────────────────────
    async function render() {
        const managed = hall.can_manage && !ctx.readOnly, waiting = managed ? works.filter(w => w.status === "pending").length : 0;
        name.textContent = hall.title; if (heading) heading.textContent = hall.solemn ? MEMORIAL : "Virtual sərgi";
        under.textContent = [hall.unit_name, `${works.length} ${hall.solemn ? "lövhə" : "əsər"}`, hall.is_open ? (hall.is_approved === false ? "təsdiq gözləyir" : "") : "bağlı zal", waiting ? `${waiting} yoxlanılmalı` : ""].filter(Boolean).join(" · ");
        addBtn.hidden = !canSubmit; plaqueBtn.hidden = !extras.canPlaque; openBtn.hidden = !(managed && hall.can_approve && hall.is_open && !hall.is_approved); moreBtn.hidden = !extras.hallButton; moreBtn.textContent = extras.hallButton; queueBtn.hidden = !extras.waitingButton; queueBtn.textContent = extras.waitingButton;
        addBtn.textContent = managed ? "+ Əsər əlavə et" : "+ Əsər göndər";
        checkBtn.hidden = !waiting; checkBtn.textContent = `Yoxla (${waiting})`; editBtn.hidden = !managed; musicBtn.hidden = !(hall.builtin && canMusic); copyBtn.hidden = !(hall.builtin && canCreate); wallBtn.hidden = hall.id !== "heroes";
        root.dataset.theme = hall.theme; music.setHall(musicOf(hall) ? {...hall, music: {...musicOf(hall), url: musicUrl(hall)}} : hall); music.button.hidden = !musicOf(hall);      // öz yazısı olmayan zal səssizdir: yaradılan səs çalınmır
        huntBtn.hidden = !!hall.solemn || !hunt.ready(); features.forEach(f => f.hallChanged?.()); explore.sync(); more.sync();
        hide();
        scene?.destroy(); scene = null;
        drawList();
        root.dataset.view = no3d ? "list" : view; mode.set(root.dataset.view);
        if (view === "walk" && !no3d) await build();
    }
    async function build() {
        const mine = turnNo;
        try {
            THREE ??= await ctx.loadThree();
            if (dead || mine !== turnNo || scene) return;
            scene = createHall(THREE, stage, {
                hall, works, calm, picture: w => (drawn(w) ? demoCanvas(w) : imageUrl(w, true)), detail: w => (drawn(w) ? "" : imageUrl(w)),
                onMove: v => { lastPlace = v; if (document.activeElement !== track) track.value = v * 100; },
                onHover: (index, e) => { tip.hidden = index < 0; if (index >= 0) { const r = main.getBoundingClientRect(); tip.style.transform = `translate(${Math.round(e.clientX - r.left + 14)}px, ${Math.round(e.clientY - r.top + 16)}px)`; } },
            });
            scene.onPick = index => { help.hidden = true; if (index < 0) hide(); else show(index); };
            scene.onStep = go; scene.onCharm = index => hunt.search(index);
            hunt.place();
            if (lastPlace) scene.place = lastPlace;
        } catch (err) {
            console.warn("Sərgi zalı 3D açılmadı", err);
            no3d = true; root.dataset.view = "list"; mode.set("list");
            ctx.toast("Bu cihazda üçölçülü zal açılmır. Əsərlər siyahıda göstərilir.", {kind: "warn"});
        }
    }
    function setView(id) {
        if (id === "walk" && no3d) { mode.set("list"); ctx.toast("Bu cihazda üçölçülü zal açılmır.", {kind: "warn"}); return; }
        view = id; stopTour(); hide(); root.dataset.view = id; ctx.changed();
        if (id === "walk" && !scene) build();
    }

    function thumb(work, big) {
        if (drawn(work)) { const c = el("canvas", {width: big ? work.size[0] : Math.round(work.size[0] / 2), height: big ? work.size[1] : Math.round(work.size[1] / 2), role: "img", "aria-label": work.title}); c.getContext("2d").drawImage(demoCanvas(work), 0, 0, c.width, c.height); return c; }
        const img = el("img", {alt: work.title, loading: big ? "eager" : "lazy", decoding: "async", src: imageUrl(work, !big)});
        img.width = 400; img.height = Math.round(400 * work.ratio);
        return img;
    }
    function drawList() {
        const even = works.every(w => Math.abs(w.ratio - works[0].ratio) < 0.01), grid = el(`div.gx-grid${even ? ".is-even" : ""}`), count = el("p.gx-note", {role: "status"});
        const tiles = works.map((work, i) => ({key: fold([work.title, work.author, work.technique, work.year].join(" ")), node: el(`button.gx-tile${work.status === "approved" ? "" : `.is-${work.status}`}`, {onclick: () => show(i)},
            thumb(work), el("strong", {}, work.title), el("span", {}, [work.author, work.year].filter(Boolean).join(", ")), STATUS[work.status] ? el("em", {}, STATUS[work.status]) : null)}));
        const find = el("input", {type: "search", placeholder: "Əsər, müəllif və ya texnika", "aria-label": "Əsər axtar", oninput: () => {
            const q = fold(find.value.trim()); let shown = 0;
            tiles.forEach(t => { t.node.hidden = !t.key.includes(q); shown += !t.node.hidden; });
            count.textContent = q ? `${shown} əsər tapıldı` : "";
        }, onkeydown: e => e.stopPropagation()});
        grid.append(...tiles.map(t => t.node));
        const empty = el("div.gx-empty", {}, el("strong", {}, "Bu zalda hələ əsər yoxdur"), el("p", {}, canSubmit ? "İlk əsəri siz əlavə edə bilərsiniz." : "Tezliklə burada əsərlər görünəcək."), canSubmit ? el("button.gx-btn.is-primary", {onclick: () => addWork()}, addBtn.textContent) : null);
        list.replaceChildren(el("div.gx-about", {}, el("h3", {}, hall.title), el("p", {}, hall.description), musicOf(hall) ? el("p.gx-credit", {}, `Musiqi: ${[musicOf(hall).title, musicOf(hall).source].filter(Boolean).join(", ")}`) : null), works.length > 5 ? find : "", count, works.length ? grid : empty);
    }

    // ── əsər kartı ────────────────────────────────────────────────────────
    function show(index) {
        const work = works[index];
        if (!work) return;
        at = index; help.hidden = true;
        const managed = hall.can_manage && !ctx.readOnly, mineWaiting = work.own && work.status !== "approved" && !ctx.readOnly;
        const act = (label, run, cls = "") => el(`button.gx-btn${cls}`, {onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await run(); } catch (err) { ctx.toast(err.message, {kind: "warn"}); b.disabled = false; } }}, label);
        const builds = hall.id === "architecture", facts = work.facts ? work.facts : work.plaque ? [] : work.material ? [["Mənbə", work.author]] : [[builds ? "Memar" : "Müəllif", work.role ? "" : work.author], [builds ? "Üslub və material" : "Texnika", work.technique], ["İl", work.role ? "" : work.year], ["Ölçü", work.role ? "" : work.dims ?? `${work.width_cm} × ${Math.round(work.width_cm * work.ratio)} sm`], ["Harada", work.place], ["Göndərən", work.submitted_by]].filter(f => f[1]);
        const credit = creditOf(work.photo) || (work.sign ? {text: work.sign} : null), link = (href, label) => el("a", {href, target: "_blank", rel: "noopener noreferrer"}, label);
        const note = el("input", {maxLength: 300, placeholder: "Rəy (istəyə bağlı)", "aria-label": "Rəy", value: work.review_note || "", onkeydown: e => e.stopPropagation()});
        const judge = status => async () => { await send(`works/${work.id}/review/`, {status, note: note.value}); ctx.toast(status === "approved" ? "Əsər divara asıldı" : "Göndərənə bildiriş getdi", {kind: "ok"}); await refresh(work.id); };
        const move = delta => async () => { await send(`works/${work.id}/move/`, {step: delta}); await refresh(work.id); };
        card.replaceChildren(
            el("div.gx-card-top", {}, el("small", {}, `${index + 1} / ${works.length}`), el("button.gx-x", {"aria-label": "Kartı bağla", onclick: hide}, "×")),
            el("button.gx-photo", {"aria-label": `${work.title}: böyüt`, onclick: () => zoom(work)}, thumb(work)),
            STATUS[work.status] ? el(`p.gx-state.is-${work.status}`, {}, STATUS[work.status], work.review_note ? `: ${work.review_note}` : "") : "",
            el("h3", {}, work.title), work.role || work.plaque ? el("p.gx-who", {}, [work.role, work.years].filter(Boolean).join(" · ")) : "", work.embed ? el("button.gx-btn.is-primary", {onclick: () => play(work)}, "▶ Videoya bax") : "", listen.button(work) || "", guide.cardButton(work), work.description ? el("p.gx-text", {}, work.description) : "",
            work.wiki ? el("p.gx-credit", {}, "Mənbə: ", link(wikiUrl(work.wiki), "Vikipediya")) : "", work.source ? el("p.gx-credit", {}, `Mənbə: ${work.source}`) : "",
            credit ? el("p.gx-credit", {}, `Şəkil: ${credit.text}`, ...(credit.url ? [". Lisenziya: ", credit.licenseUrl ? link(credit.licenseUrl, credit.license) : credit.license, ". ", link(credit.url, credit.label || "Wikimedia Commons")] : [])) : "",
            el("dl", {}, facts.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, String(v))])),
            hunt.active() ? el("button.gx-btn.is-primary", {onclick: () => hunt.search(index)}, "Butanı burada axtar") : "",
            el("button.gx-btn", {onclick: () => zoom(work)}, "Böyüt və detallara bax"), ...cardTools(work), extras.plaqueTools(work, works), extras.section(work, managed),
            managed && work.status !== "approved" ? el("div.gx-review", {}, note, el("div.gx-actions", {}, work.status === "pending" ? act("Qəbul etmə", judge("rejected")) : null, hall.can_approve ? act("Divara as", judge("approved"), ".is-primary") : null),
                hall.can_approve ? null : el("p.gx-note", {}, "Divara asılması üçün kafedra müdiri, dekan və ya RİM təsdiqləməlidir.")) : "",
            managed || (mineWaiting && work.status === "pending") ? el("div.gx-tools", {},
                el("button.gx-btn", {onclick: () => workForm(root, {work, photo: imageUrl(work, true), managed, approver: hall.can_approve, onSave: async (data, file) => { await (file ? sendForm(`works/${work.id}/`, data, "image", file, "Şəkil göndərilmədi.") : send(`works/${work.id}/`, data)); await refresh(work.id); }})}, "Redaktə"),
                managed ? act("← Əvvələ", move(-1)) : null, managed ? act("Sona →", move(1)) : null) : "",
            managed || mineWaiting ? el("button.gx-link", {onclick: () => confirmSheet(root, "Əsəri sil", `«${work.title}» zaldan və serverdən silinəcək. Bunu geri qaytarmaq olmur.`, "Sil", async () => { await send(`works/${work.id}/delete/`, {}); ctx.toast("Əsər silindi", {kind: "ok"}); await refresh(); })}, work.own && !managed ? "Geri götür" : "Əsəri sil") : "",
            el("div.gx-pager", {hidden: works.length < 2}, el("button.gx-btn", {onclick: () => go(-1)}, "‹ Əvvəlki"), el("button.gx-btn", {onclick: () => go(1)}, "Növbəti ›")),
        );
        card.hidden = false; card.scrollTop = 0; root.classList.add("has-card");
        if (scene && root.dataset.view === "walk") scene.focusOn(index, main.clientWidth > 760 ? card.offsetWidth : card.offsetHeight);
        ctx.announce(`${work.title}, ${work.author}`);
    }
    function hide() {
        guide.stop();
        if (card.hidden) return;
        card.hidden = true; at = -1; root.classList.remove("has-card");
        scene?.release();
    }
    /** Kurator üçün: açıq əsərdən sonrakı yoxlanılmamış işə aparır. */
    function nextPending() {
        const waits = works.map((w, i) => (w.status === "pending" ? i : -1)).filter(i => i >= 0);
        if (waits.length) show(waits.find(i => i > at) ?? waits[0]);
    }
    function go(delta) {
        if (!works.length) return;
        if (at < 0 && scene) { const first = scene.ahead(); show(delta > 0 ? Math.max(0, first) : step(Math.max(0, first), -1, works.length)); return; }
        show(step(at, delta, works.length));
    }

    /** Tam ekran baxış: böyütmə (təkər, düymə, iki dəfə basmaq) və sürüşdürmə. */
    function zoom(work) {
        const box = el("dialog.gx-zoom", {"aria-label": work.title}), pic = thumb(work, true);
        let k = 1, x = 0, y = 0, drag = null;
        const put = () => { const r = box.getBoundingClientRect(); const mx = Math.max(0, (pic.offsetWidth * k - r.width) / 2), my = Math.max(0, (pic.offsetHeight * k - r.height) / 2); x = Math.min(mx, Math.max(-mx, x)); y = Math.min(my, Math.max(-my, y)); pic.style.transform = `translate(${x}px, ${y}px) scale(${k})`; out.textContent = `${Math.round(k * 100)}%`; };
        const scale = (to, cx = 0, cy = 0) => { const n = Math.min(6, Math.max(1, to)); x = cx - ((cx - x) * n) / k; y = cy - ((cy - y) * n) / k; k = n; put(); };
        const out = el("span", {role: "status"}, "100%");
        const centre = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
        box.append(pic, el("div.gx-zoom-bar", {}, el("button.gx-round", {"aria-label": "Kiçilt", onclick: () => scale(k / 1.5)}, "−"), out, el("button.gx-round", {"aria-label": "Böyüt", onclick: () => scale(k * 1.5)}, "+"), el("button.gx-btn", {onclick: () => box.close()}, "Bağla")));
        pic.draggable = false;
        box.addEventListener("wheel", e => { e.preventDefault(); scale(k * Math.exp(-e.deltaY * 0.0022), ...centre(e)); }, {passive: false});
        box.addEventListener("dblclick", e => scale(k > 1.5 ? 1 : 3, ...centre(e)));
        pic.addEventListener("pointerdown", e => { drag = [e.clientX - x, e.clientY - y]; pic.setPointerCapture(e.pointerId); });
        pic.addEventListener("pointermove", e => { if (drag) { x = e.clientX - drag[0]; y = e.clientY - drag[1]; put(); } });
        pic.addEventListener("pointerup", () => { drag = null; });
        pic.addEventListener("pointercancel", () => { drag = null; });
        box.addEventListener("keydown", e => { e.stopPropagation(); const f = {"+": () => scale(k * 1.5), "=": () => scale(k * 1.5), "-": () => scale(k / 1.5), ArrowLeft: () => { x += 80; put(); }, ArrowRight: () => { x -= 80; put(); }, ArrowUp: () => { y += 80; put(); }, ArrowDown: () => { y -= 80; put(); }}[e.key]; if (f) { e.preventDefault(); f(); } });
        box.addEventListener("close", () => box.remove());
        root.append(box); box.showModal();
    }

    /** Video yalnız düymə basılanda yüklənir (ünvanı server qurur, yalnız YouTube / Vimeo). */
    function play(work) {
        stopTour(); guide.stop();
        const box = el("dialog.gx-zoom.gx-video", {"aria-label": `${work.title}: video`});
        const frame = el("iframe", {src: work.embed, title: work.title, allow: "autoplay; fullscreen; encrypted-media; picture-in-picture", referrerPolicy: "strict-origin-when-cross-origin"});
        box.append(frame, el("button.gx-btn", {onclick: () => box.close()}, "Bağla"));
        box.addEventListener("keydown", e => e.stopPropagation());
        box.addEventListener("close", () => box.remove());
        root.append(box); box.showModal();
    }

    // ── bələdçi gəzintisi: əsərdən əsərə özü aparır ───────────────────────
    let tour = 0, tourNo = 0;
    function stopTour() { clearTimeout(tour); tour = 0; tourNo += 1; tourBtn.textContent = "▶ Tur"; tourBtn.setAttribute("aria-pressed", "false"); }
    function toggleTour() {
        if (tour) { stopTour(); guide.stop(); return; }
        if (!works.length) return;
        let index = at >= 0 ? at : 0;
        const mine = tourNo, later = ms => { if (tour && mine === tourNo) tour = setTimeout(visit, ms); };
        const visit = () => {
            if (dead || index >= works.length) { stopTour(); return; }
            const work = works[index], read = Math.min(16000, 5500 + (work.description || "").length * 38);
            show(index); index += 1;
            if (!guide.has(work) || ctx.sound?.enabled === false) { later(read); return; }
            guide.speak(work).then(how => { if (how !== "stopped") later(how === "ended" ? 1200 : read); else if (tour && mine === tourNo) stopTour(); });
        };
        tour = 1; visit(); tourBtn.textContent = "■ Dayan"; tourBtn.setAttribute("aria-pressed", "true");
    }
    // Gəzən özü nəyəsə toxunanda tur dayanır.
    main.addEventListener("pointerdown", e => { if (tour && !tourBtn.contains(e.target)) stopTour(); }, true);
    main.addEventListener("keydown", e => { if (tour && !tourBtn.contains(e.target)) stopTour(); }, true);
    main.addEventListener("wheel", e => { if (tour && !card.contains(e.target)) stopTour(); }, {capture: true, passive: true});

    // ── hərəkətlər ────────────────────────────────────────────────────────
    const honor = el("div.gx-honor");
    /** Keçən ayın seçilmiş işi: giriş zalında ayrıca çərçivədə. */
    const honorOf = best => best.works.slice(0, 3).map(w => el("button.gx-honor-work", {onclick: () => openHall(w.hall, {focus: w.id})}, el("img", {src: imageUrl(w, true), alt: "", loading: "lazy"}),
        el("span", {}, el("small", {}, `Ayın tələbə işi, ${best.label}`), el("strong", {}, w.title), el("span", {}, [w.author, w.hall_title].filter(Boolean).join(", ")))));
    /** Giriş zalı: bütün qapılar. Açıq zalın səhnəsi boşaldılır ki, arxada kart və yaddaş işləməsin. */
    function openLobby() {
        turnNo += 1; stopTour(); hide(); if (hunt.on) hunt.end();
        scene?.destroy(); scene = null; music.setPaused(true);
        if (heading) heading.textContent = `${MEMORIAL} və sərgi`;
        root.classList.add("in-lobby");
        const rows = {builtin: TABS.map(id => ({...BUILTIN[id].hall, works: BUILTIN[id].works.length, sample: BUILTIN[id].works[0]})), halls, last: lastHall}, walking = walkIn && atrium.supported;
        if (walking) { lobby.hide(); atrium.show(rows); } else { atrium.hide(); lobby.show({...rows, canCreate, honor}); }
        vote.ready.then(() => { const best = vote.winner(); if (!dead && best && !honor.childElementCount) honor.append(...honorOf(best)); }).catch(() => {});
        (walking ? atrium : lobby).node.focus({preventScroll: true}); ctx.announce(walking ? "Muzey. Qapıya yaxınlaşın və ya planı açın." : "Giriş zalı. Qapını seçin.");
    }
    function createNew() {
        hallForm(root, {units, onSave: async (data, change) => {
            const res = await send("", data);
            // Zal artıq var: musiqi alınmasa forma təkrar göndərilib ikinci zal yaratmasın.
            if (change?.file) await saveMusic(res.hall.id, change).catch(err => ctx.toast(`Zal yaradıldı, musiqi yüklənmədi: ${err.message}`, {kind: "warn", duration: 8000}));
            await loadHalls(); await openHall(res.hall.id); ctx.toast(res.hall.is_approved ? "Zal hazırdır. İndi əsər əlavə edin." : "Zal yaradıldı. Əsərləri əlavə edin; təsdiqdən sonra hamıya açılacaq.", {kind: "ok"}); }});
    }
    function editHall() {
        hallForm(root, {hall, units: units.some(u => u.id === hall.unit) || !hall.unit ? units : [{id: hall.unit, name: hall.unit_name}, ...units], musicUrl: musicUrl(hall), onSave: async (data, change) => { await send(`${hall.id}/`, data); if (change) await saveMusic(hall.id, change); await refresh(); }});
        const body = root.querySelector("dialog.gx-sheet[open] .gx-form");
        body?.append(el("button.gx-link", {onclick: () => confirmSheet(root, "Zalı arxivlə", `«${hall.title}» zalı siyahıdan çıxacaq və heç kim onu görməyəcək.`, "Arxivlə", async () => { await send(`${hall.id}/archive/`, {}); root.querySelectorAll("dialog.gx-sheet").forEach(d => d.close()); await loadHalls(); lastHall = ""; openLobby(); })}, "Zalı arxivlə"));
    }
    function editMusic() { musicSheet(root, {hall, music: musicOf(hall), url: musicUrl(hall), onSave: async change => { await saveMusic(hall.id, change); ctx.toast("Zalın musiqisi yeniləndi", {kind: "ok"}); await refresh(); }}); }
    /** Zal və ekranda görünən yoxlanılmamış əsərlər birlikdə açılır (sonradan gələn iş bura düşmür). */
    function approveHall() {
        const waits = works.filter(w => w.status === "pending");
        confirmSheet(root, "Zalı təsdiqlə", `«${hall.title}» hamıya açılacaq.${waits.length ? ` Yoxlanılmalı ${waits.length} əsər də divara asılacaq.` : ""}`, "Təsdiqlə", async () => { await send(`${hall.id}/approve/`, {works: waits.map(w => w.id)}); ctx.toast("Zal hamıya açıldı", {kind: "ok"}); await refresh(); }, "is-primary");
    }
    function addWork() {
        const managed = hall.can_manage && !ctx.readOnly;
        workForm(root, {managed, approver: hall.can_approve, me: managed ? "" : me, onSave: async (data, file) => { const work = await upload(hall.id, data, file); await refresh(work.id); ctx.toast(work.status === "approved" ? "Əsər divardadır" : "Əsər təsdiqə göndərildi", {kind: "ok"}); }});
    }
    /** Hazır sərginin redaktə olunan nüsxəsi: lövhələr şəkil kimi serverə yüklənir. */
    function copyHall() {
        const from = hall, list = works.filter(w => w.draw);
        confirmSheet(root, "Öz zalım kimi köçür", `«${from.title}» sərgisinin nüsxəsi yaranacaq (${list.length} lövhə). Nüsxə siz açana qədər bağlı qalır; mətni, videonu və lövhələri dəyişə bilərsiniz.`, "Köçür", async () => {
            await loadPhotos(list.filter(w => w.src), 60000);          // muzey şəkilləri zalda ayrıca faylla gedir, nüsxə üçün hamısı lazımdır
            if (list.some(w => w.src && !photoOf(w.photo))) throw new Error("Şəkillərin hamısı yüklənmədi. İnterneti yoxlayıb yenidən cəhd edin.");
            const res = await send("", {title: from.title, description: from.description, theme: themeOf(from.theme).copyAs || from.theme, unit: units[0]?.id || "", is_open: false, accepts_works: false});
            let done = 0;
            try {
                for (const work of list) {
                    const blob = await new Promise(ok => demoCanvas(work).toBlob(ok, "image/jpeg", 0.92));
                    const museum = "place" in work, who = (museum ? [work.year, work.dims, work.place] : [work.role, work.years]).filter(Boolean).join(", "), credit = creditOf(work.photo), source = credit && `Şəkil: ${credit.text}. ${credit.license ? `Lisenziya: ${credit.license}. ${credit.url}` : ""}`.trim();
                    await upload(res.hall.id, {title: work.title, author: museum ? work.author : "WCU E-Universitet", technique: work.technique || "Qrafik lövhə", width_cm: work.width_cm, description: [who, work.description, work.wiki && `Mənbə: ${wikiUrl(work.wiki)}`, source].filter(Boolean).join("\n")}, new File([blob], "lovhe.jpg", {type: "image/jpeg"}));
                    done += 1;
                }
                ctx.toast("Nüsxə hazırdır. «Zalı redaktə et» ilə aça bilərsiniz.", {kind: "ok"});
            } catch (err) { ctx.toast(`${list.length} lövhədən ${done}-i köçürüldü: ${err.message}`, {kind: "warn"}); }
            await loadHalls().catch(() => {}); await openHall(res.hall.id);
        });
    }
    async function shareHall() {
        const url = new URL(document.querySelector("[data-science-room]").dataset.pageUrl, location.origin);
        url.search = new URLSearchParams({room: "design", open: "design_gallery", hall: hall.id});
        ctx.toast((await copyText(url.href)) ? "Zalın keçidi kopyalandı" : url.href, {kind: "ok"});
    }

    // ── başlanğıc ─────────────────────────────────────────────────────────
    (async () => {
        const asked = ctx.startQuery?.get("hall") || "";
        ctx.startQuery?.delete("hall");                          // keçid bir dəfə işləyir, sonra istifadəçinin öz seçimi
        if (asked) { view = "walk"; mode.set("walk"); }
        try { await loadHalls(); } catch (err) { ctx.toast(err.message, {kind: "warn"}); }
        if (dead) return;
        if (await tours.openLink()) return;
        if (asked && (BUILTIN[asked] || halls.some(h => h.id === asked))) await openHall(asked);
        else openLobby();
    })();

    return {
        save: () => ({walk: walkIn, hunt: hunt.save(), find: find.save(), tours: tours.save(), passport: passport.save(), wall: wall.save(), hall: lastHall, view, place: Math.round((scene?.place ?? lastPlace) * 1000) / 1000}),
        reset() { view = "walk"; mode.set("walk"); openLobby(); },
        onPause: paused => { if (paused) { stopTour(); guide.stop(); listen.stop(); } music.setPaused(paused || lobby.open || atrium.open || !musicOf(hall)); },
        toggleSound: () => music.button.click(),       // sərgidə səsin tək düyməsi «Musiqi»dir
        destroy() { dead = true; atrium.destroy(); stopTour(); guide.destroy(); listen.destroy(); features.forEach(f => f.destroy()); explore.destroy(); more.destroy(); music.destroy(); scene?.destroy(); root.querySelectorAll("dialog").forEach(d => d.close()); root.remove(); },
    };
}
