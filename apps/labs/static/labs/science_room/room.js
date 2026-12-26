// Laboratoriya otağı v2 — qabıq: kataloq, təcrübənin açılması, alət paneli (fasilə, sürət,
// sıfırla, tam ekran), saxlama / avtomatik saxlama / saxlanmışlar siyahısı.
// Təcrübə modulları experiments/<id>.js-dədir; hər biri `export default {id, title, goal, mount(ctx)}`.
// Statik URL-lər (hash-li) şablondan data-atributlarla gəlir; bölmə AJAX ilə də yüklənə bilər.
// Dəhliz / qapılar / otaq görünüşü room_lobby.js-dədir. DOM təcrübələri (İT laboratoriyası):
// meta.renderer === "dom" → kətan yoxdur, ctx.stage = null, ctx.viewport = səhnədəki boş .sr-dom qutusu;
// meta.layout === "wide" → [data-work][data-layout="wide"]; meta.exports === false → «İxrac» gizlənir.
import {createLobby} from "./room_lobby.js";
import {canShow, createShow} from "./room_show.js";

const mounted = new WeakSet();

/** CSRF: EMSCore → kuki → səhifənin öz tokeni (ayrıca səhifədə kuki hələ olmaya bilər). */
function csrf() {
    const m = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/);
    return window.EMSCore?.getCsrfToken?.() || (m ? decodeURIComponent(m[1]) : "") || document.querySelector("[data-science-room]")?.dataset.csrf || "";
}

async function api(url, {method = "GET", data, keepalive = false} = {}) {
    const headers = {"X-Requested-With": "XMLHttpRequest", Accept: "application/json"};
    let body;
    if (data !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(data); }
    if (method !== "GET") headers["X-CSRFToken"] = csrf();
    const res = await fetch(url, {method, headers, body, credentials: "same-origin", keepalive});
    let payload = null;
    try { payload = await res.json(); } catch { payload = null; }
    if (!res.ok) { const err = new Error(payload?.message || res.statusText); err.status = res.status; err.payload = payload; throw err; }
    if (payload?.race) document.dispatchEvent(new window.CustomEvent("lab:race", {detail: payload.race}));   // qazanılan xal → race/app.js
    return payload;
}

export function setupRoom(root) {
    if (!root || mounted.has(root)) return;
    mounted.add(root);
    const $ = sel => root.querySelector(sel);
    const t = JSON.parse($("[data-i18n]")?.textContent || "{}");
    const catalog = $("[data-catalog]"), work = $("[data-work]"), stageEl = $("[data-stage]");
    const sideEl = $("[data-side]"), bottomEl = $("[data-bottom]"), notes = $("[data-notes]");
    const hintEl = $("[data-hint]"), toastsEl = $("[data-toasts]"), autosaveEl = $("[data-autosave]");
    const playBtn = $("[data-play]"), saveDialog = $("[data-save-dialog]"), savesDialog = $("[data-saves-dialog]");
    const savesUrl = root.dataset.savesUrl;
    // Kod və CTF otaqları (2026-12-25): server API-si və redaktorun faylları.
    const urls = {code: root.dataset.codeUrl, ctf: root.dataset.ctfUrl, exhibitions: root.dataset.exhibitionsUrl, materials: root.dataset.materialsUrl};
    const assets = JSON.parse($("[data-assets]")?.textContent || "{}");
    const cards = Array.from(root.querySelectorAll(".sr-card"));
    const time = {paused: false, scale: 1};
    let kit = null, three = null, sound = null;
    let cur = null;          // {id, meta, inst, stage, card, ctx}
    // View-as altında yazı bağlıdır — heç POST etmirik (server də rədd edir).
    let dirty = false, timer = 0, writeBlocked = root.dataset.viewAs === "1", pending = 0;

    const loadKit = async () => (kit ??= (await import(root.dataset.kitUrl)).kit);
    // Ünvandakı əlavə parametrlər dəhliz ünvanı yeniləməzdən əvvəl götürülür (məsələn, sərgi zalının keçidi: &hall=…).
    const startQuery = new URLSearchParams(window.location.search);
    const loadThree = async () => (three ??= await import(root.dataset.threeUrl));
    const cardTitle = id => cards.find(c => c.dataset.experiment === id)?.querySelector("strong")?.textContent || id;
    /** Kartın təcrübəsi. data-hall — başqa otaqdan birbaşa sərgi zalına aparan kart (öz təcrübəsi yoxdur). */
    const labOf = card => (card.dataset.hall ? "design_gallery" : card.dataset.experiment);
    const pad = n => String(n).padStart(2, "0");
    const clock = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const stamp = d => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${clock(d)}`;

    function announce(text) { $("[data-announce]").textContent = text; }
    function hint(text) { hintEl.textContent = text || ""; hintEl.hidden = !text; }
    function toast(text, {kind = "", action, duration = 3800} = {}) {
        const box = document.createElement("div");
        box.className = "sr-toast" + (kind ? " is-" + kind : "");
        box.append(document.createTextNode(text));
        if (action) {
            const b = document.createElement("button");
            b.type = "button"; b.textContent = action.label;
            b.addEventListener("click", () => { box.remove(); action.onClick(); });
            box.append(b);
        }
        toastsEl.append(box);
        while (toastsEl.children.length > 2) toastsEl.firstElementChild.remove();
        window.setTimeout(() => box.classList.add("is-out"), duration);
        window.setTimeout(() => box.remove(), duration + 400);
    }

    // ── avtomatik saxlama ────────────────────────────────────────────────
    function envelope() {
        let data = {};
        try { data = cur?.inst?.save?.() ?? {}; } catch (e) { console.error(e); }
        return {v: 1, data, notes: notes.value.slice(0, 4000), tasks: cur ? [...cur.done] : []};
    }
    function markDirty() {
        if (!cur) return;
        dirty = true;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => autosave(), 2500);
    }
    async function autosave({keepalive = false} = {}) {
        window.clearTimeout(timer);
        if (!cur || !dirty || writeBlocked) return;
        dirty = false;
        const id = cur.id;
        const state = envelope();
        // Brauzer keepalive gövdəsini ~64 KB ilə məhdudlaşdırır; böyük vəziyyət adi sorğu ilə gedir.
        if (keepalive && JSON.stringify(state).length > 60000) keepalive = false;
        try {
            await api(savesUrl, {method: "POST", data: {experiment: id, autosave: true, state}, keepalive});
            if (cur?.id === id) autosaveEl.textContent = `${t.autosaved} · ${clock(new Date())}`;
        } catch (err) {
            if (err.status === 403) {
                // view-as (view və ya middleware) / bölmə bağlı — təkrar cəhd etmə.
                writeBlocked = true;
                autosaveEl.textContent = err.payload?.error === "forbidden" ? (err.payload.message || "") : t.viewAs;
                return;
            }
            dirty = true;
        }
    }

    // ── təcrübənin qurulması ──────────────────────────────────────────────
    function teardown() {
        if (!cur) return;
        try { cur.inst?.destroy?.(); } catch (e) { console.error(e); }
        sound?.stopAll();
        cur.stage?.destroy();
        stageEl.querySelectorAll("canvas, .sr-dom").forEach(c => c.remove());
        delete work.dataset.layout; delete work.dataset.renderer;
        sideEl.replaceChildren(); bottomEl.replaceChildren(); toastsEl.replaceChildren();
        hint("");
        closeExport();
        cur = null;
        renderTasks();
        announceLab("");
    }
    /** Açıq təcrübə (və ya boş) — yarış «ilk tapanlar» sətrini bununla yeniləyir. */
    function announceLab(id) {
        work.dataset.experiment = id;
        root.dispatchEvent(new window.CustomEvent("lab:open", {detail: {experiment: id}}));
    }

    async function open(card, {saved, restoredFrom} = {}) {
        const id = labOf(card);
        if (card.dataset.hall) startQuery.set("hall", card.dataset.hall);
        const request = ++pending;
        const feedback = $("[data-feedback]");
        feedback.textContent = t.loading;
        catalog.setAttribute("aria-busy", "true");
        try {
            const [k, mod] = await Promise.all([loadKit(), import(card.querySelector("[data-open]").dataset.src)]);
            const meta = mod.default;
            let state = saved;
            let fromAuto = false;
            if (state === undefined) {
                try {
                    const res = await api(`${savesUrl}?experiment=${encodeURIComponent(id)}`);
                    state = res.autosave?.state ?? null;
                    fromAuto = !!state;
                } catch { state = null; }
            }
            const dom = meta.renderer === "dom";
            const THREE = meta.renderer === "three" ? await loadThree() : null;
            if (request !== pending || !root.isConnected) return;
            if (cur) { await autosave(); teardown(); }
            work.dataset.subject = card.dataset.subject;
            $("[data-context]").textContent = card.querySelector(".sr-subject").textContent;
            $("[data-title]").textContent = meta.title || cardTitle(id);
            $("[data-goal]").textContent = meta.goal || "";
            notes.value = state?.notes || "";
            autosaveEl.textContent = writeBlocked ? t.viewAs : "";
            if (dom) work.dataset.renderer = "dom";
            if (meta.layout === "wide") work.dataset.layout = "wide";
            $("[data-speed]").hidden = dom;
            $("[data-export]").hidden = meta.exports === false;
            $("[data-export-show]").hidden = !urls.exhibitions || !canShow(card.dataset.subject, meta, root.dataset.viewAs === "1");
            openGoal(false);
            playBtn.hidden = meta.pausable === false;
            work.hidden = false; catalog.hidden = true;
            lobby.attach(card.dataset.subject, id);
            setPaused(false);
            let stage = null, viewport = stageEl;
            if (dom) {
                // Təcrübə öz DOM-unu bu boş qutuya qurur (ipucu / bildiriş qatları səhnədə qalır).
                viewport = document.createElement("div");
                viewport.className = "sr-dom";
                stageEl.prepend(viewport);
            } else if (meta.renderer !== "three") {
                const canvas = document.createElement("canvas");
                canvas.className = "sr-canvas";
                canvas.tabIndex = 0;
                canvas.setAttribute("role", "application");
                canvas.setAttribute("aria-label", meta.title || id);
                stageEl.prepend(canvas);
                stage = k.createStage(canvas, {width: meta.width ?? 1200, height: meta.height ?? 720, onChange: markDirty});
                stage.timeScale = time.scale;
            }
            const ctx = {
                kit: k, stage, THREE, viewport, time,
                side: k.createPanel(sideEl), bottom: k.createPanel(bottomEl),
                saved: state?.data ?? null,
                changed: markDirty, toast, hint, announce,
                api, urls, assets, csrf, loadThree, startQuery, readOnly: root.dataset.viewAs === "1",
                sound: soundOf(k),
            };
            const tasks = Array.isArray(meta.tasks) ? meta.tasks.filter(x => x && x.id && x.text) : [];
            const known = new Set(tasks.map(x => x.id));
            cur = {id, meta, card, stage, ctx, inst: null, tasks, done: new Set((Array.isArray(state?.tasks) ? state.tasks : []).filter(x => known.has(x)))};
            ctx.complete = (taskId, options) => complete(taskId, options);
            renderTasks();
            announceLab(id);
            cur.inst = meta.mount(ctx) || {};
            hintEl.parentElement.toggleAttribute("data-nohint", hintEl.hidden);   // göstərişsiz təcrübədə boş sıra qalmır
            if (soundBtn) soundBtn.hidden = !!cur.inst.toggleSound;      // təcrübənin öz səs düyməsi varsa, ikincisi göstərilmir
            dirty = false;
            feedback.textContent = "";
            $("[data-title]").focus({preventScroll: true});
            root.scrollIntoView?.({block: "start", behavior: "smooth"});
            if (fromAuto && meta.restoreToast !== false) toast(t.restored, {action: {label: t.fresh, onClick: () => { cur.inst.reset?.(); notes.value = ""; cur.done.clear(); renderTasks(); markDirty(); }}, duration: 7000});
            else if (restoredFrom) toast(`${t.saved}: ${restoredFrom}`);
        } catch (err) {
            console.error(err);
            if (request === pending) {
                if (cur?.id === id) teardown();      // yarımçıq qurulmuş təcrübə qalmasın
                feedback.textContent = t.error; work.hidden = true; catalog.hidden = false;
            }
        } finally {
            if (request === pending) catalog.removeAttribute("aria-busy");
        }
    }

    async function back() {
        ++pending;
        await autosave();
        const card = cur?.card;
        teardown();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        work.classList.remove("is-immersive");
        work.hidden = true; catalog.hidden = false;
        lobby.attach(card?.dataset.subject, null);
        refreshBadges();
        (card && !card.hidden ? card : cards.find(c => !c.hidden))?.querySelector("[data-open]").focus({preventScroll: true});
    }

    function setPaused(p) {
        time.paused = p;
        if (cur?.stage) cur.stage.paused = p;
        sound?.setPaused(p);
        playBtn.setAttribute("aria-pressed", String(p));
        playBtn.querySelector("[data-play-label]").textContent = p ? t.resume : t.pause;
        playBtn.firstElementChild.className = p ? "sr-ico-play" : "sr-ico-pause";
        try { cur?.inst?.onPause?.(p); } catch (e) { console.error(e); }
    }

    // ── tapşırıqlar (meta.tasks + ctx.complete) ───────────────────────────
    const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? "");
    function renderTasks() {
        const box = $("[data-tasks]"), pill = $("[data-task-pill]");
        const tasks = cur?.tasks || [];
        box.hidden = pill.hidden = !tasks.length;
        if (!tasks.length) return;
        const done = tasks.filter(x => cur.done.has(x.id)).length;
        const label = fill(t.tasksShort || "{done}/{total}", {done, total: tasks.length});
        $("[data-tasks-count]").textContent = `${done}/${tasks.length}`;
        $("[data-task-pill-label]").textContent = label;
        pill.classList.toggle("is-complete", done === tasks.length);
        $("[data-tasks-bar]").style.width = `${Math.round((done / tasks.length) * 100)}%`;
        const list = $("[data-tasks-list]");
        list.replaceChildren(...tasks.map(task => {
            const li = document.createElement("li");
            li.className = "sr-task" + (cur.done.has(task.id) ? " is-done" : "");
            li.dataset.task = task.id;
            const mark = document.createElement("span"); mark.className = "sr-task-mark"; mark.setAttribute("aria-hidden", "true");
            const text = document.createElement("span"); text.className = "sr-task-text"; text.textContent = task.text;
            li.append(mark, text);
            if (cur.done.has(task.id)) { const sr = document.createElement("span"); sr.className = "sr-visually-hidden"; sr.textContent = ` — ${t.taskDone || ""}`; li.append(sr); }
            return li;
        }));
    }
    /** `quiet` — serverdə əvvəl həll olunmuş tapşırıq: işarələnir, bildiriş göstərilmir. */
    function complete(taskId, {quiet = false} = {}) {
        if (!cur || cur.done.has(taskId)) return;
        const task = cur.tasks.find(x => x.id === taskId);
        if (!task) return;
        cur.done.add(taskId);
        renderTasks();
        if (quiet) { markDirty(); return; }
        const row = $(`[data-tasks-list] [data-task="${CSS.escape(taskId)}"]`);
        row?.classList.add("is-new");
        const all = cur.done.size === cur.tasks.length;
        toast(all ? t.allTasks : `${t.taskDone} (${cur.done.size}/${cur.tasks.length})`, {kind: "ok"});   // qısa: uzun mətn səhnəni örtməsin, siyahıda onsuz da var
        announce(all ? t.allTasks : `${t.taskDone}: ${task.text}`);
        markDirty();
    }

    // ── ixrac: jurnal cədvəlləri (CSV) və səhnə (PNG) ─────────────────────
    const fileStem = () => `${(cur?.meta.title || cur?.id || "lab").replace(/[\\/:*?"<>|]+/g, " ").trim()} ${stamp(new Date()).replace(/[.:]/g, "-")}`;
    function download(blob, name) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.append(a); a.click(); a.remove();
        window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast(`${t.exported}: ${name}`, {kind: "ok"});
    }
    const csvCell = v => { const x = String(v ?? "").replace(/\s+/g, " ").trim(); return /[";\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    function exportCsv() {
        const tables = [...bottomEl.querySelectorAll("table")].filter(tb => tb.tBodies[0]?.rows.length && !tb.querySelector("td[colspan]"));
        if (!tables.length) { toast(t.noTable, {kind: "warn"}); return; }
        const lines = [];
        tables.forEach((tb, i) => {
            if (i) lines.push("");
            const caption = tb.closest("figure, section, .lab-sec")?.querySelector("figcaption, h4")?.textContent;
            if (tables.length > 1 && caption) lines.push(csvCell(caption));
            for (const tr of tb.rows) lines.push([...tr.cells].map(c => csvCell(c.textContent)).join(";"));
        });
        // «;» ayırıcı + BOM — Excel az/ru lokalında vergüllü onluqları düzgün açır.
        download(new Blob(["\ufeff" + lines.join("\r\n")], {type: "text/csv;charset=utf-8"}), `${fileStem()}.csv`);
    }
    function exportPng() {
        const canvas = stageEl.querySelector("canvas");
        if (!canvas) { toast(t.noImage, {kind: "warn"}); return; }
        // WebGL (three.js) buferi kadr təqdim olunandan sonra silinir — şəkli eyni kadrın içində götürürük.
        requestAnimationFrame(() => {
            try {
                canvas.toBlob(blob => (blob ? download(blob, `${fileStem()}.png`) : toast(t.noImage, {kind: "warn"})), "image/png");
            } catch (e) { console.error(e); toast(t.noImage, {kind: "warn"}); }
        });
    }
    function openGoal(on) {
        $("[data-goal]").classList.toggle("is-open", on);
        $("[data-goal-toggle]").setAttribute("aria-expanded", String(on));
    }
    function closeExport() {
        const menu = $("[data-export-menu]");
        if (!menu || menu.hidden) return;
        menu.hidden = true;
        $("[data-export-toggle]").setAttribute("aria-expanded", "false");
    }

    // ── dəhliz + otaq görünüşü (room_lobby.js) ────────────────────────────
    const lobby = createLobby(root, {t, cards, fill, getSound: () => sound});

    // ── saxlanmışlar ──────────────────────────────────────────────────────
    async function refreshBadges() {
        try {
            const res = await api(savesUrl);
            const auto = new Map((res.autosaves || []).map(s => [s.experiment, s]));
            lobby.setProgress(auto);
            cards.forEach(c => {
                const save = auto.get(c.dataset.experiment);
                c.querySelector("[data-resume]").hidden = !save;
                const total = Number(c.dataset.taskTotal) || 0;
                let badge = c.querySelector(".sr-card-progress");
                if (!save || !total || !save.tasks_done) { badge?.remove(); return; }
                if (!badge) {
                    badge = document.createElement("span"); badge.className = "sr-card-progress";
                    badge.append(document.createElement("span"), document.createElement("b"));
                    c.querySelector(".sr-card-copy").append(badge);
                }
                const done = Math.min(save.tasks_done, total);
                badge.classList.toggle("is-complete", done === total);
                badge.firstChild.style.setProperty("--p", `${Math.round((done / total) * 100)}%`);
                badge.lastChild.textContent = fill(t.tasksShort || "{done}/{total}", {done, total});
            });
        } catch { /* rozetlər məcburi deyil */ }
    }

    async function showSaves() {
        const list = $("[data-save-list]");
        list.replaceChildren();
        savesDialog.showModal();
        let saves = [];
        try { saves = (await api(savesUrl)).saves || []; } catch { saves = []; }
        if (!saves.length) {
            const li = document.createElement("li"); li.className = "sr-save-empty"; li.textContent = t.noSaves; list.append(li);
            return;
        }
        for (const s of saves) {
            const li = document.createElement("li");
            li.className = "sr-save-item";
            const info = document.createElement("div");
            const name = document.createElement("strong"); name.textContent = s.title;
            const sub = document.createElement("span"); sub.textContent = `${cardTitle(s.experiment)} · ${stamp(new Date(s.updated_at))}`;
            info.append(name, sub);
            const openBtn = document.createElement("button");
            openBtn.type = "button"; openBtn.className = "sr-btn"; openBtn.textContent = t.open;
            openBtn.addEventListener("click", async () => {
                const card = cards.find(c => c.dataset.experiment === s.experiment);
                if (!card) return;
                try {
                    const detail = await api(`${savesUrl}${s.id}/`);
                    savesDialog.close();
                    await open(card, {saved: detail.save.state, restoredFrom: s.title});
                } catch { toast(t.error, {kind: "error"}); }
            });
            const del = document.createElement("button");
            del.type = "button"; del.className = "sr-btn sr-btn-ghost is-danger"; del.textContent = t.delete;
            del.addEventListener("click", async () => {
                if (del.dataset.confirm !== "1") { del.dataset.confirm = "1"; del.textContent = t.confirmDelete; return; }
                try { await api(`${savesUrl}${s.id}/delete/`, {method: "POST", data: {}}); li.remove(); }
                catch (err) { toast(err.payload?.message || t.saveFailed, {kind: "error"}); }
            });
            li.append(info, openBtn, del);
            list.append(li);
        }
    }

    function openSaveDialog() {
        if (!cur) return;
        const input = $("[data-save-title]");
        input.value = `${$("[data-title]").textContent} — ${stamp(new Date())}`;
        $("[data-save-error]").textContent = "";
        saveDialog.showModal();
        input.select();
    }

    // ── hadisələr ─────────────────────────────────────────────────────────
    $("[data-export-toggle]").addEventListener("click", e => {
        const menu = $("[data-export-menu]");
        menu.hidden = !menu.hidden;
        e.currentTarget.setAttribute("aria-expanded", String(!menu.hidden));
        if (!menu.hidden) menu.querySelector("button")?.focus();
    });
    $("[data-export-csv]").addEventListener("click", () => { closeExport(); exportCsv(); });
    $("[data-export-png]").addEventListener("click", () => { closeExport(); exportPng(); });
    const show = createShow({root, api, url: urls.exhibitions, csrf, toast, openHall: id => { startQuery.set("hall", id); open(cards.find(c => c.dataset.experiment === "design_gallery")); }});
    $("[data-export-show]").addEventListener("click", () => { closeExport(); show.send({canvas: cur?.inst?.picture ? cur.inst.picture() : stageEl.querySelector("canvas"), title: $("[data-title]").textContent}); });
    root.querySelectorAll("[data-show-works]").forEach(b => b.addEventListener("click", show.mine));
    // Telefonda təsvir bir sətirdir: düymə onu açıb-bağlayır (room_phone.css).
    $("[data-goal-toggle]").addEventListener("click", e => openGoal(e.currentTarget.getAttribute("aria-expanded") !== "true"));
    document.addEventListener("click", e => { if (!e.target.closest?.("[data-export]")) closeExport(); });
    $("[data-export]").addEventListener("keydown", e => { if (e.key === "Escape") { closeExport(); $("[data-export-toggle]").focus(); } });
    $("[data-task-pill]").addEventListener("click", () => {
        const box = $("[data-tasks]");
        if (work.dataset.layout === "wide") return;   // geniş səhnədə tapşırıq paneli təcrübənin öz içindədir
        box.scrollIntoView?.({block: "center", behavior: "smooth"});
        box.classList.remove("is-flash"); void box.offsetWidth; box.classList.add("is-flash");
    });
    // Klaviatura: Boşluq (fasilə), R (sıfırla), F (tam ekran), S (saxla) — yazı sahəsində deyilsə.
    document.addEventListener("keydown", e => {
        if (!cur || work.hidden || !root.isConnected || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.target.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true'], dialog[open]")) return;
        if (document.querySelector("dialog[open]")) return;
        // DOM təcrübələrində (terminal, formalar) qısayollar YALNIZ fokus alət panelində / səhifənin özündə olanda işləyir:
        // səhnədə «s» və ya boşluq yazmaq heç vaxt saxlama / fasilə açmamalıdır.
        if (cur.meta.renderer === "dom" && e.target !== document.body && e.target !== document.documentElement && !e.target.closest?.(".sr-topbar")) return;
        const key = e.key.length === 1 ? e.key.toLocaleLowerCase("az") : e.key;
        const action = {" ": () => { if (!playBtn.hidden) setPaused(!time.paused); }, r: () => $("[data-reset]").click(), f: () => $("[data-fullscreen]").click(), s: openSaveDialog, m: () => (cur?.inst?.toggleSound ? cur.inst.toggleSound() : soundBtn?.click())}[key];
        if (!action || (key === " " && e.target.closest?.("button, a, [role='radio'], [role='button']"))) return;
        e.preventDefault();
        action();
    });
    // Kabinet bölməsində kart kliki təcrübəni YENİ TABDA, yan menyusuz tam pəncərəli səhifədə açır
    // (2026-12-05, sahib: «tapşırığa klik edəndə yeni tabda, geniş açılsın»). Tam pəncərəli səhifənin özündə — yerində.
    // Yeni tab bloklanarsa (popup qadağası) — əvvəlki kimi elə burada açılır. Avtomatik saxlama yeni tabda bərpa olunur.
    const standalone = root.dataset.standalone === "1";
    function openCard(card) {
        const pageUrl = root.dataset.pageUrl;
        if (standalone || !pageUrl) return open(card);
        const params = new URLSearchParams({room: card.dataset.subject || "", open: labOf(card) || ""});
        if (card.dataset.hall) params.set("hall", card.dataset.hall);
        const tab = window.open(`${pageUrl}?${params}`, "_blank");
        if (!tab) return open(card);
        try { tab.opener = null; } catch { /* noopener — köhnə tab yeni tabdan idarə olunmasın */ }
        return null;
    }
    cards.forEach(card => card.querySelector("[data-open]").addEventListener("click", () => openCard(card)));
    // Dəhlizin ən üstündəki xatirə lövhəsi: Tarix otağındakı eyni zal kartını açır.
    root.querySelectorAll("[data-hall-link]").forEach(b => b.addEventListener("click", () => openCard(cards.find(c => c.dataset.hall === b.dataset.hallLink))));
    $("[data-back]").addEventListener("click", back);
    playBtn.addEventListener("click", () => setPaused(!time.paused));
    $("[data-speed]").addEventListener("click", e => {
        const b = e.target.closest("[data-rate]");
        if (!b) return;
        time.scale = Number(b.dataset.rate);
        if (cur?.stage) cur.stage.timeScale = time.scale;
        $("[data-speed]").querySelectorAll("[data-rate]").forEach(x => x.setAttribute("aria-checked", String(x === b)));
    });
    $("[data-reset]").addEventListener("click", () => {
        if (!cur) return;
        try { cur.inst.reset?.(); } catch (e) { console.error(e); }
        setPaused(false);
        markDirty();
    });
    $("[data-save]").addEventListener("click", openSaveDialog);
    root.querySelectorAll("[data-show-saves]").forEach(b => b.addEventListener("click", showSaves));
    root.querySelectorAll("[data-dialog-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));
    $("[data-save-form]").addEventListener("submit", async e => {
        e.preventDefault();
        if (!cur) return;
        const title = $("[data-save-title]").value.trim();
        if (!title) return;
        try {
            await api(savesUrl, {method: "POST", data: {experiment: cur.id, title, state: envelope()}});
            saveDialog.close();
            toast(`${t.saved}: ${title}`, {kind: "ok"});
        } catch (err) {
            $("[data-save-error]").textContent = err.payload?.message || err.payload?.detail || t.saveFailed;
        }
    });
    // Səs açarı: seçim kit/sound.js-də localStorage-də qalır; kit yüklənməyibsə açarı özümüz oxuyuruq.
    const soundBtn = $("[data-sound]");
    const soundOn = () => { try { return sound ? sound.enabled : localStorage.getItem("ems-lab-sound") !== "0"; } catch { return true; } };
    const showSound = () => soundBtn?.setAttribute("aria-pressed", String(soundOn()));
    // Səsi təcrübənin özü də aça bilər (sərgidə «Musiqi»), ona görə düymə hər dəyişiklikdə yenilənir.
    function soundOf(k) {
        if (!sound) { sound = k.createSound(); sound.onChange(showSound); }
        return sound;
    }
    soundBtn?.addEventListener("click", async () => {
        soundOf(await loadKit());
        sound.setEnabled(!sound.enabled);
        if (sound.enabled) sound.play("ding");
        announce(sound.enabled ? t.soundOn : t.soundOff);
    });
    showSound();
    // iPhone brauzerində element üçün tam ekran yoxdur: iş sahəsi pəncərəni CSS ilə tutur, eyni düymə geri qaytarır.
    const immerse = () => { work.classList.toggle("is-immersive"); cur?.stage?.resize(); };
    $("[data-fullscreen]").addEventListener("click", () => {
        const lab = $("[data-lab]");
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        // Telefonda səhnə enlidir: tam ekranda ekran üfüqi çevrilir (dəstəkləyən brauzerdə).
        else if (lab.requestFullscreen) lab.requestFullscreen().then(() => window.screen.orientation?.lock?.("landscape")?.catch?.(() => {}), immerse);
        else immerse();
    });
    document.addEventListener("fullscreenchange", () => cur?.stage?.resize());
    notes.addEventListener("input", markDirty);
    // «Yeni tabda aç» (təcrübə açıqkən): iş əvvəlcə saxlanılır, bu tabda otağa qayıdılır — eyni iş iki tabda paralel dəyişməsin.
    root.querySelectorAll("[data-newtab]").forEach(a => a.addEventListener("click", () => {
        if (!cur) return;
        autosave({keepalive: true});
        window.setTimeout(back, 0);
    }));
    window.addEventListener("pagehide", () => autosave({keepalive: true}));
    document.addEventListener("visibilitychange", () => { if (document.hidden) autosave({keepalive: true}); });
    refreshBadges();
    // Dərin keçid (?room=<fənn>&open=<təcrübə>): server yalnız tanınan dəyərləri data-initial-*-a yazır.
    const deepHall = root.dataset.initialOpen === "design_gallery" && startQuery.get("hall");
    const deepCard = cards.find(c => deepHall && c.dataset.hall === deepHall && c.dataset.subject === root.dataset.initialRoom) || cards.find(c => c.dataset.experiment && c.dataset.experiment === root.dataset.initialOpen);
    const deepRoom = deepCard?.dataset.subject || root.dataset.initialRoom;
    if (deepRoom) lobby.enter(deepRoom, {animate: false, focus: false, quiet: true});
    if (deepCard) open(deepCard);
}

document.querySelectorAll("[data-science-room]").forEach(setupRoom);
document.addEventListener("profile:section:loaded", event => {
    if (event.detail?.section === "science-room") setupRoom(event.detail.panel);
});
