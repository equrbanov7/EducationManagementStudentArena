// İT laboratoriyası — tətbiq çərçivəsi. `mountItLab(ctx, scenario)` laboratoriya səhnəsinə (ctx.viewport) bunları qurur:
// ssenari zolağı · sol rəf · mərkəzdə görünüş tabları · sağda tapşırıq paneli · aşağıda hadisə/paket paneli · üzən cihaz pəncərələri.
// `experimentFor(scenario)` — science-room təcrübə müqaviləsi: {id, title, goal, tasks, renderer:"dom", layout:"wide", mount(ctx)}.
import {h, s, clear, disposer} from "./dom.js";
import {icon, glyph} from "./icons.js";
import {createWindows} from "./windows.js";
import {createDialogs} from "./windows_dialogs.js";
import {createShelf} from "./shelf.js";
import {createCabling} from "./cabling.js";
import {createTaskPanel} from "./tasks.js";
import {showSolution} from "./tasks_help.js";
import {createDock} from "./trace.js";
import {createActions} from "./topology_actions.js";
import {buildBar, showBrief} from "./tasks_bar.js";
import {createHistory} from "./history.js";
import * as R from "./scenario_runner.js";
import {createFullLab} from "../sim/index.js";
import {installAllUi} from "./index.js";

/** Laboratoriya qutusu bundan dardırsa panellər çekməcə olur (core3.css-dəki @container həddi ilə eyni). */
const NARROW_PX = 1000;
const now = () => (typeof performance !== "undefined" ? performance.now() : 0);

function createApp(ctx, scenario, host, deps, saved, {skipBrief = false} = {}) {
    const lab = (deps.createLab || createFullLab)();
    const state = R.freshUiState();
    const d = disposer();
    const bus = new Map();
    let alive = true, mounting = true, restored = false, buildError = null;
    lab.scenario = scenario;
    if (saved) restored = R.restoreSave(lab, scenario, saved, state);
    if (!restored) {
        Object.assign(state, R.freshUiState(), {briefSeen: skipBrief});
        try { state.baseline = R.buildWorld(lab, scenario); } catch (err) { console.error(err); buildError = err; }
        state.locked = Object.keys(lab.world.devices);
    }

    // ── DOM skeleti ──
    const barEl = h("header", {class: "itl-bar"});
    const shelfEl = h("aside", {class: "itl-shelf", "aria-label": "Avadanlıq anbarı"});
    const tabsEl = h("div", {class: "itl-tabs", role: "tablist", "aria-label": "Görünüşlər"});
    const viewEl = h("div", {class: "itl-view", role: "tabpanel"});
    const sideEl = h("aside", {class: "itl-side", "aria-label": "Tapşırıqlar"});
    const dockEl = h("section", {class: "itl-dock", "aria-label": "Hadisələr və paket izi"});
    const stripEl = h("div", {class: "itl-strip", hidden: true, role: "toolbar", "aria-label": "Açıq cihaz pəncərələri"});
    const layerEl = h("div", {class: "itl-layer"});
    const edge = (panel, label, ico) => h("button", {type: "button", class: `itl-edge is-${panel}`, title: label, "aria-label": label, onClick: () => ui.togglePanel(panel, true)}, glyph(ico), h("span", {}, label));
    const root = h("div", {class: "itl-app", lang: "az", dataset: {mode: scenario.mode || "build"}},
        barEl,
        h("div", {class: "itl-main"}, shelfEl,
            h("section", {class: "itl-center"}, h("div", {class: "itl-center-head"}, tabsEl, stripEl), viewEl),
            sideEl, edge("shelf", "Anbar", "grid"), edge("side", "Tapşırıqlar", "list")),
        dockEl, layerEl);
    host.append(root);
    const dialogs = createDialogs(root);
    // Dar pəncərədə panellərin öz vəziyyəti var (başlanğıcda bağlı, saxlanmır) — telefonda baxmaq kompüterdəki düzümü pozmur.
    const drawers = {shelf: false, side: false, dock: false};
    let narrow = root.clientWidth > 0 && root.clientWidth <= NARROW_PX;
    const panelStore = () => (narrow ? drawers : state.panels);

    // ── ui obyekti (CONTRACT §5) ──
    const ui = {
        lab, ctx, scenario, h, s, clear, disposer, root, state, dialogs,
        views: [], deviceTabs: [], shelfSections: [],
        tool: "select", sim: false, muted: 0, drag: null, picking: null, topology: null, runner: null, tasks: null,
        registerView(view) { if (!view?.id || ui.views.some(v => v.id === view.id)) return; ui.views.push(view); if (!mounting) { paintTabs(); if (!curView) showView(state.view); } },
        registerDeviceTab(tab) { if (tab?.id && !ui.deviceTabs.some(t => t.id === tab.id)) { ui.deviceTabs.push(tab); if (!mounting) windows.refresh(); } },
        registerShelfSection(sec) { if (sec?.id && !ui.shelfSections.some(x => x.id === sec.id)) { ui.shelfSections.push(sec); if (!mounting) shelf.refreshSections(); } },
        select(devId) { const id = devId && lab.dev(devId) ? devId : null; if (state.sel === id) return; state.sel = id; ui.emit("select", id); },
        selected: () => (state.sel && lab.dev(state.sel) ? state.sel : null),
        on(evt, fn) { if (!bus.has(evt)) bus.set(evt, new Set()); bus.get(evt).add(fn); return () => bus.get(evt)?.delete(fn); },
        emit(evt, payload) { for (const fn of [...(bus.get(evt) || [])]) { try { fn(payload); } catch (err) { console.error(err); } } },
        openDevice: (devId, tabId) => windows.open(devId, tabId),
        toast(text, kind = "") { try { ctx.toast?.(text, {kind: kind === "err" ? "error" : kind}); } catch (err) { console.error(err); } },
        confirm: (text, opts) => dialogs.confirm(text, opts),
        prompt: (text, opts) => dialogs.prompt(text, opts),
        modal: opts => dialogs.modal(opts),
        menu: (x, y, items, opts) => dialogs.menu(x, y, items, opts),
        popover: (x, y, content, opts) => dialogs.popover(x, y, content, opts),
        closeFloating: () => dialogs.closeFloating(),
        cable: null,
        flag(name) { lab.flag?.(name); },
        icon: (kind, opts) => icon(kind, opts),
        glyph: (name, opts) => glyph(name, opts),
        /** UI vəziyyəti dəyişdi (pəncərə yeri, qeyd, ipucu) → avtomatik saxlama. */
        touch() { markDirty(); },
        currentView: () => curView?.id || null,
        showView: id => showView(id),
        setTool(tool) { if (ui.tool === tool) return; ui.tool = tool; if (tool === "delete" && ui.cable?.type) ui.cable.cancel(); root.dataset.tool = tool; ui.emit("mode", {tool: ui.tool, sim: ui.sim}); },
        setSim(on) { if (ui.sim === !!on) return; ui.sim = !!on; root.dataset.sim = on ? "1" : "0"; ui.flag("sim"); ui.emit("mode", {tool: ui.tool, sim: ui.sim}); bar.refresh(); },
        isNarrow: () => narrow,
        panelOpen: name => !!panelStore()[name],
        togglePanel(name, on) {
            const store = panelStore();
            store[name] = on === undefined ? !store[name] : !!on;
            if (narrow && store[name] && name !== "dock") drawers[name === "shelf" ? "side" : "shelf"] = false;
            applyPanels(); bar?.refresh(); markDirty(); curView?.handle?.refresh?.();
        },
        /** Dar pəncərədə açıq çekməcələri yığır (rəfdən cihaz / kabel seçiləndə iş sahəsi görünsün). */
        closeDrawers() { if (narrow && (drawers.shelf || drawers.side)) { drawers.shelf = drawers.side = false; applyPanels(); bar?.refresh(); } },
        pickDevice(label) {
            if (ui.picking) ui.endPick(null);
            if (curView?.id !== "topology" && ui.views.some(v => v.id === "topology")) showView("topology");
            return new Promise(resolve => { ui.picking = {label, resolve}; ui.emit("pick", ui.picking); });
        },
        endPick(devId) { const p = ui.picking; if (!p) return; ui.picking = null; p.resolve(devId || null); ui.emit("pick", null); },
        addDevice(model, opts = {}) {
            const row = R.inventory(lab, scenario, state.baseline).find(r => r.model === model);
            if (!row) { ui.toast("Bu avadanlıq bu tapşırığın anbarında yoxdur.", "warn"); return null; }
            if (row.left <= 0) { ui.toast(`${row.spec.line || row.spec.title}: anbarda qalmayıb.`, "warn"); return null; }
            const dev = lab.add(model, {name: R.autoName(lab, row.spec.kind), pos: opts.pos || (curView?.id === "topology" ? ui.topology?.spot?.() : null) || null});
            lab.log(`${dev.name} (${row.spec.line || row.spec.title}) anbardan götürüldü.`, {dev: dev.id});
            ui.flag("device-add");
            return dev;
        },
        history: null,
        undo() { ui.toast(ui.history?.undo() ? "Son əməliyyat geri alındı." : "Geri alınacaq əməliyyat yoxdur."); },
        redo() { ui.toast(ui.history?.redo() ? "Əməliyyat təkrar edildi." : "Təkrar ediləcək əməliyyat yoxdur."); },
        showBrief: () => showBrief(ui),
    };
    ui.cable = createCabling(ui);                    // ortaq kabelləmə vəziyyəti (PHYS, CONTRACT §5)
    ui.actions = createActions(ui);
    lab.flags = lab.flags || {};
    if (!lab.flag) lab.flag = name => { lab.flags[name] = true; lab.emit("flag", {name}); };

    // ── tapşırıqlar ──
    const runner = R.createTaskRunner(lab, scenario, {
        completed: state.completed,
        onComplete(taskId) { state.completed = [...new Set([...state.completed, taskId])]; try { ctx.complete?.(taskId); } catch (err) { console.error(err); } },
        onUpdate() { tasks?.refresh(); bar?.refresh(); if (!mounting) markDirty(); },
    });
    ui.runner = runner;
    let evalTimer = 0, lastEval = -1e9;
    function evaluateNow() {
        lastEval = now();
        ui.muted++;
        try { runner.evaluate(); } finally { ui.muted--; }
    }
    function scheduleEval() {
        if (evalTimer || !alive) return;
        evalTimer = setTimeout(() => { evalTimer = 0; if (alive) evaluateNow(); }, Math.max(0, 300 - (now() - lastEval)));
    }

    // ── saxlama bildirişi: ctx.changed() ən çox 3 saniyədə bir (shell özü 2,5 s gözləyib saxlayır) ──
    let dirtyTimer = 0, dirtyAgain = false;
    function markDirty() {
        if (mounting || !alive) return;
        if (dirtyTimer) { dirtyAgain = true; return; }
        try { ctx.changed?.(); } catch (err) { console.error(err); }
        dirtyTimer = setTimeout(() => { dirtyTimer = 0; if (dirtyAgain) { dirtyAgain = false; markDirty(); } }, 3000);
    }

    // ── görünüşlər ──
    let curView = null;
    const sortedViews = () => [...ui.views].sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
    function paintTabs() {
        clear(tabsEl);
        for (const v of sortedViews()) {
            const on = curView?.id === v.id;
            tabsEl.append(h("button", {type: "button", role: "tab", class: ["itl-tab", on && "is-active"], "aria-selected": String(on), tabindex: on ? "0" : "-1", dataset: {view: v.id}, onClick: () => showView(v.id)}, v.title));
        }
    }
    function showView(id) {
        const list = sortedViews();
        const view = list.find(v => v.id === id) || list.find(v => v.id === scenario.startView) || list[0];
        if (!view) { clear(viewEl); viewEl.append(h("p", {class: "itl-empty"}, "Görünüş modulu yüklənməyib.")); return; }
        if (curView?.id === view.id) return;
        try { curView?.handle?.dispose?.(); } catch (err) { console.error(err); }
        clear(viewEl);
        curView = {id: view.id, handle: null};
        viewEl.dataset.view = view.id;
        root.dataset.view = view.id;
        try { curView.handle = view.render(viewEl) || {}; }
        catch (err) { console.error(err); viewEl.append(h("p", {class: "itl-empty"}, "Görünüş açılmadı: " + String(err?.message || err))); }
        state.view = view.id;
        paintTabs();
        ui.flag(`view:${view.id}`);
        ui.emit("view", view.id);
        markDirty();
    }
    d.on(tabsEl, "keydown", ev => {
        if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
        const list = sortedViews(), i = list.findIndex(v => v.id === curView?.id);
        const next = list[(i + (ev.key === "ArrowRight" ? 1 : list.length - 1)) % list.length];
        if (next) { showView(next.id); tabsEl.querySelector(`[data-view="${next.id}"]`)?.focus(); }
    });

    function applyPanels() {
        for (const name of ["shelf", "side", "dock"]) root.dataset[name] = panelStore()[name] ? "1" : "0";
        root.dataset.narrow = narrow ? "1" : "0";
    }
    if (typeof ResizeObserver === "function") {
        const ro = new ResizeObserver(() => {
            const next = root.clientWidth > 0 && root.clientWidth <= NARROW_PX;
            if (!alive || next === narrow) return;
            narrow = next;
            applyPanels();
            bar?.refresh();
        });
        ro.observe(root);
        d.add(() => ro.disconnect());
    }

    // ── yenilənmə (rAF ilə seyrəldilir) ──
    let refreshRaf = 0;
    function refreshAll() {
        refreshRaf = 0;
        if (!alive) return;
        if (state.sel && !lab.dev(state.sel)) ui.select(null);
        for (const part of [curView?.handle, windows, shelf, dock, bar]) { try { part?.refresh?.(); } catch (err) { console.error(err); } }
    }
    function scheduleRefresh() {
        if (refreshRaf || !alive) return;
        refreshRaf = typeof requestAnimationFrame === "function" ? requestAnimationFrame(refreshAll) : setTimeout(refreshAll, 16);
    }

    // ── modulların qoşulması və panellər ──
    try { (deps.installUi || installAllUi)(ui); } catch (err) { console.error(err); }
    const windows = createWindows(ui, layerEl, stripEl);
    const bar = buildBar(ui, barEl, {onHint: () => { ui.togglePanel("side", true); tasks.nextHint(); }, onSolution: () => showSolution(ui), onTasks: () => { state.sideTab = "tasks"; ui.togglePanel("side", true); tasks.refresh(); }});
    const shelf = createShelf(ui, shelfEl);
    const tasks = createTaskPanel(ui, sideEl);
    ui.tasks = tasks;
    const dock = createDock(ui, dockEl);
    ui.dock = dock;
    applyPanels();
    showView(state.view);
    if (buildError) viewEl.prepend(h("p", {class: "itl-empty is-err"}, "Ssenarini qurmaq alınmadı: " + String(buildError?.message || buildError)));

    d.add(lab.on("change", () => { scheduleRefresh(); if (!runner.busy) scheduleEval(); markDirty(); }));
    d.add(lab.on("flag", () => { scheduleEval(); markDirty(); }));
    d.add(ui.on("drag", drag => { root.dataset.dragging = drag ? "1" : "0"; }));
    d.on(root, "pointerdown", ev => { if (narrow && ev.target.closest?.(".itl-center")) ui.closeDrawers(); });
    d.on(document, "keydown", ev => {
        if (ev.key !== "Escape" || ev.defaultPrevented || !(ev.target === document.body || root.contains(ev.target))) return;
        if (ev.target.closest?.(".itl-overlay, .itl-menu, .itl-popover")) return;
        if (ui.picking) { ui.endPick(null); ev.preventDefault(); }
        else if (ui.cable?.type || ui.cable?.from) { ui.cable.cancel(); ev.preventDefault(); }
        else if (ui.tool === "delete") { ui.setTool("select"); ev.preventDefault(); }
        else if (narrow && (drawers.shelf || drawers.side)) { ui.closeDrawers(); ev.preventDefault(); }
    });

    ui.history = createHistory(lab, {
        onChange: () => bar.refresh(),
        // dünya obyekti dəyişib: görünüş və açıq pəncərələr təzə obyektlə yenidən qurulur
        onRestore() {
            const opened = windows.serialize(), view = curView?.id;
            ui.cable?.cancel?.();
            if (state.sel && !lab.dev(state.sel)) ui.select(null);
            windows.closeAll();
            try { curView?.handle?.dispose?.(); } catch (err) { console.error(err); }
            curView = null;
            showView(view);
            windows.restore(opened.filter(w => lab.dev(w.dev || w.id || w)));
            evaluateNow();
        },
    });
    d.add(() => ui.history.dispose());
    d.on(document, "keydown", ev => {
        if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.defaultPrevented || String(ev.key).toLowerCase() !== "z") return;
        // yazı sahəsində və terminalda Ctrl+Z öz işini görür
        if (!(ev.target === document.body || root.contains(ev.target)) || ev.target.closest?.("input, textarea, [contenteditable], .itl-term, .itl-overlay")) return;
        ev.preventDefault();
        if (ev.shiftKey) ui.redo(); else ui.undo();
    });

    evaluateNow();
    windows.restore(state.openWindows);
    mounting = false;
    if (!state.briefSeen) showBrief(ui, {first: true});

    // ── zaman: lab.tick(dt × sürət), fasilədə dayanır ──
    let rafId = 0, lastT = now();
    function frame(t) {
        if (!alive) return;
        rafId = requestAnimationFrame(frame);
        const cur = typeof t === "number" ? t : now();
        const dt = Math.min(0.25, Math.max(0, (cur - lastT) / 1000));
        lastT = cur;
        if (dt > 0 && !ctx.time?.paused) { try { lab.tick(dt * (ctx.time?.scale ?? 1)); } catch (err) { console.error(err); } }
    }
    if (typeof requestAnimationFrame === "function") rafId = requestAnimationFrame(frame);

    return {
        lab, ui, runner, windows,
        evaluate: evaluateNow,
        save() {
            state.openWindows = windows.serialize();
            state.completed = runner.completed();
            return R.packSave(lab, state);
        },
        confirmReset: () => dialogs.confirm(["Bütün dəyişikliklər silinəcək və tapşırıq ilkin vəziyyətinə qayıdacaq.", "Açılmış ipucular və qeydlər də sıfırlanacaq."], {title: "Tapşırığı sıfırla", ok: "Sıfırla", danger: true}),
        onPause(paused) { root.dataset.paused = paused ? "1" : "0"; lastT = now(); },
        destroy() {
            alive = false;
            if (rafId && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
            if (refreshRaf) (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : clearTimeout)(refreshRaf);
            clearTimeout(evalTimer); clearTimeout(dirtyTimer);
            if (ui.picking) ui.endPick(null);
            for (const part of [curView?.handle, windows, shelf, tasks, dock, bar, dialogs]) { try { part?.dispose?.(); } catch (err) { console.error(err); } }
            d.dispose();
            bus.clear();
            root.remove();
        },
    };
}

/** Laboratoriyanı səhnəyə qurur. deps (testlər/harness üçün): {createLab, installUi}. */
export function mountItLab(ctx, scenario, deps = {}) {
    const host = ctx.viewport;
    if (!host) throw new Error("mountItLab: ctx.viewport tələb olunur (renderer:\"dom\")");
    let app = createApp(ctx, scenario, host, deps, ctx.saved);
    return {
        save: () => (app ? app.save() : null),
        /** Təsdiqdən sonra ssenarini ilkin vəziyyətinə qaytarır. opts.force — təsdiqsiz (testlər). */
        async reset(opts = {}) {
            if (!app) return false;
            if (!opts.force && !(await app.confirmReset())) return false;
            app.destroy();
            app = createApp(ctx, scenario, host, deps, null, {skipBrief: true});
            try { ctx.changed?.(); } catch (err) { console.error(err); }
            return true;
        },
        destroy() { app?.destroy(); app = null; },
        onPause(paused) { app?.onPause(paused); },
        get lab() { return app?.lab || null; },
        get ui() { return app?.ui || null; },
        evaluate() { app?.evaluate(); },
    };
}

/** Ssenari → science-room təcrübəsi (experiments/<id>.js sarğısı bunu ixrac edir). */
export function experimentFor(scenario, deps) {
    return {...R.experimentMeta(scenario), mount: ctx => mountItLab(ctx, scenario, deps)};
}
