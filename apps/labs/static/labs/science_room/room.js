// Laboratoriya otağı v2 — qabıq: kataloq, təcrübənin açılması, alət paneli (fasilə, sürət,
// sıfırla, tam ekran), saxlama / avtomatik saxlama / saxlanmışlar siyahısı.
// Təcrübə modulları experiments/<id>.js-dədir; hər biri `export default {id, title, goal, mount(ctx)}`.
// Statik URL-lər (hash-li) şablondan data-atributlarla gəlir; bölmə AJAX ilə də yüklənə bilər.
const mounted = new WeakSet();

function csrf() {
    if (window.EMSCore?.getCsrfToken) return window.EMSCore.getCsrfToken() || "";
    const m = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : "";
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
    return payload;
}

function setupRoom(root) {
    if (!root || mounted.has(root)) return;
    mounted.add(root);
    const $ = sel => root.querySelector(sel);
    const t = JSON.parse($("[data-i18n]")?.textContent || "{}");
    const catalog = $("[data-catalog]"), work = $("[data-work]"), stageEl = $("[data-stage]");
    const sideEl = $("[data-side]"), bottomEl = $("[data-bottom]"), notes = $("[data-notes]");
    const hintEl = $("[data-hint]"), toastsEl = $("[data-toasts]"), autosaveEl = $("[data-autosave]");
    const playBtn = $("[data-play]"), saveDialog = $("[data-save-dialog]"), savesDialog = $("[data-saves-dialog]");
    const savesUrl = root.dataset.savesUrl;
    const cards = Array.from(root.querySelectorAll(".sr-card"));
    const time = {paused: false, scale: 1};
    let kit = null, three = null;
    let cur = null;          // {id, meta, inst, stage, card, ctx}
    // View-as altında yazı bağlıdır — heç POST etmirik (server də rədd edir).
    let dirty = false, timer = 0, writeBlocked = root.dataset.viewAs === "1", pending = 0;

    const loadKit = async () => (kit ??= (await import(root.dataset.kitUrl)).kit);
    const loadThree = async () => (three ??= await import(root.dataset.threeUrl));
    const cardTitle = id => cards.find(c => c.dataset.experiment === id)?.querySelector("strong")?.textContent || id;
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
        while (toastsEl.children.length > 3) toastsEl.firstElementChild.remove();
        window.setTimeout(() => box.classList.add("is-out"), duration);
        window.setTimeout(() => box.remove(), duration + 400);
    }

    // ── avtomatik saxlama ────────────────────────────────────────────────
    function envelope() {
        let data = {};
        try { data = cur?.inst?.save?.() ?? {}; } catch (e) { console.error(e); }
        return {v: 1, data, notes: notes.value.slice(0, 4000)};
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
        cur.stage?.destroy();
        stageEl.querySelectorAll("canvas").forEach(c => c.remove());
        sideEl.replaceChildren(); bottomEl.replaceChildren(); toastsEl.replaceChildren();
        hint("");
        cur = null;
    }

    async function open(card, {saved, restoredFrom} = {}) {
        const id = card.dataset.experiment;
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
            const THREE = meta.renderer === "three" ? await loadThree() : null;
            if (request !== pending || !root.isConnected) return;
            if (cur) { await autosave(); teardown(); }
            work.dataset.subject = card.dataset.subject;
            $("[data-context]").textContent = card.querySelector(".sr-subject").textContent;
            $("[data-title]").textContent = meta.title || cardTitle(id);
            $("[data-goal]").textContent = meta.goal || "";
            notes.value = state?.notes || "";
            autosaveEl.textContent = writeBlocked ? t.viewAs : "";
            work.hidden = false; catalog.hidden = true;
            setPaused(false);
            let stage = null;
            if (meta.renderer !== "three") {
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
                kit: k, stage, THREE, viewport: stageEl, time,
                side: k.createPanel(sideEl), bottom: k.createPanel(bottomEl),
                saved: state?.data ?? null,
                changed: markDirty, toast, hint, announce,
            };
            cur = {id, meta, card, stage, ctx, inst: null};
            cur.inst = meta.mount(ctx) || {};
            dirty = false;
            feedback.textContent = "";
            $("[data-title]").focus({preventScroll: true});
            root.scrollIntoView({block: "start", behavior: "smooth"});
            if (fromAuto) toast(t.restored, {action: {label: t.fresh, onClick: () => { cur.inst.reset?.(); notes.value = ""; markDirty(); }}, duration: 7000});
            else if (restoredFrom) toast(`${t.saved}: ${restoredFrom}`);
        } catch (err) {
            console.error(err);
            if (request === pending) { feedback.textContent = t.error; work.hidden = true; catalog.hidden = false; }
        } finally {
            if (request === pending) catalog.removeAttribute("aria-busy");
        }
    }

    async function back() {
        ++pending;
        await autosave();
        teardown();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        work.hidden = true; catalog.hidden = false;
        refreshBadges();
        const opener = root.querySelector(".sr-card [data-open]:focus") || cards[0]?.querySelector("[data-open]");
        opener?.focus({preventScroll: true});
    }

    function setPaused(p) {
        time.paused = p;
        if (cur?.stage) cur.stage.paused = p;
        playBtn.setAttribute("aria-pressed", String(p));
        playBtn.querySelector("[data-play-label]").textContent = p ? t.resume : t.pause;
        playBtn.firstElementChild.className = p ? "sr-ico-play" : "sr-ico-pause";
        try { cur?.inst?.onPause?.(p); } catch (e) { console.error(e); }
    }

    // ── saxlanmışlar ──────────────────────────────────────────────────────
    async function refreshBadges() {
        try {
            const res = await api(savesUrl);
            const auto = new Set((res.autosaves || []).map(s => s.experiment));
            cards.forEach(c => { c.querySelector("[data-resume]").hidden = !auto.has(c.dataset.experiment); });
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
    root.querySelectorAll("[data-filter]").forEach(button => button.addEventListener("click", () => {
        root.querySelectorAll("[data-filter]").forEach(f => f.setAttribute("aria-pressed", String(f === button)));
        cards.forEach(card => { card.hidden = button.dataset.filter !== "all" && card.dataset.subject !== button.dataset.filter; });
    }));
    cards.forEach(card => card.querySelector("[data-open]").addEventListener("click", () => open(card)));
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
    $("[data-fullscreen]").addEventListener("click", () => {
        const lab = $("[data-lab]");
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else lab.requestFullscreen?.().catch(() => {});
    });
    document.addEventListener("fullscreenchange", () => cur?.stage?.resize());
    notes.addEventListener("input", markDirty);
    window.addEventListener("pagehide", () => autosave({keepalive: true}));
    document.addEventListener("visibilitychange", () => { if (document.hidden) autosave({keepalive: true}); });
    refreshBadges();
}

document.querySelectorAll("[data-science-room]").forEach(setupRoom);
document.addEventListener("profile:section:loaded", event => {
    if (event.detail?.section === "science-room") setupRoom(event.detail.panel);
});
