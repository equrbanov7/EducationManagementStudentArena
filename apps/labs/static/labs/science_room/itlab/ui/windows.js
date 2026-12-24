// İT laboratoriyası — üzən cihaz pəncərələri: başlıqdan sürüklənir, küncdən ölçülənir, bir neçəsi eyni anda açıq qalır,
// aşağıdakı zolağa yığılır (minimize). Tablar `ui.registerDeviceTab` ilə qeyd olunur və `match(dev)` ilə süzülür.
import {h, clear, disposer} from "./dom.js";
import {icon, glyph} from "./icons.js";

const MIN_W = 420, MIN_H = 280;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function powerState(lab, dev) {
    if (!dev) return {cls: "off", text: "yoxdur"};
    if (!dev.power?.on) return {cls: "off", text: "söndürülüb"};
    if (dev.power.fed === false) return {cls: "err", text: "qida yoxdur"};
    if (dev.os && dev.os.state && dev.os.state !== "running") return {cls: "warn", text: dev.os.state === "off" ? "OS işləmir" : `OS: ${dev.os.state}`};
    return {cls: "ok", text: "işləyir"};
}

export function createWindows(ui, layer, strip) {
    const wins = new Map();
    const d = disposer();
    let zTop = 30, focused = null, cascade = 0;

    const tabsFor = dev => ui.deviceTabs
        .filter(t => { try { return !t.match || t.match(dev); } catch (err) { console.error(err); return false; } })
        .sort((a, b) => (a.order ?? 50) - (b.order ?? 50));

    function bounds() {
        const r = layer.getBoundingClientRect();
        return {w: r.width || 1280, h: r.height || 720};
    }

    function place(win) {
        const b = bounds();
        const minW = Math.min(MIN_W, b.w - 16), minH = Math.min(MIN_H, b.h - 16);          // telefonda pəncərə ekrandan enli olmasın
        win.w = clamp(win.w, minW, Math.max(minW, b.w - 16));
        win.h = clamp(win.h, minH, Math.max(minH, b.h - 16));
        win.x = clamp(win.x, 8 - win.w + 120, Math.max(8, b.w - 120));
        win.y = clamp(win.y, 4, Math.max(4, b.h - 44));
        Object.assign(win.el.style, {left: `${win.x}px`, top: `${win.y}px`, width: `${win.w}px`, height: `${win.h}px`});
    }

    function focus(win, {keyboard = true} = {}) {
        if (!win) return;
        if (focused && focused !== win) focused.el.classList.remove("is-focused");
        focused = win;
        win.el.style.zIndex = String(++zTop);
        win.el.classList.add("is-focused");
        renderStrip();
        if (keyboard && !win.el.contains(document.activeElement)) {
            if (win.handle?.focus) { try { win.handle.focus(); } catch (err) { console.error(err); } } else win.el.focus({preventScroll: true});
        }
    }

    function drag(win, ev, mode) {
        if (ev.button !== 0) return;
        ev.preventDefault();
        focus(win, {keyboard: false});
        const start = {px: ev.clientX, py: ev.clientY, x: win.x, y: win.y, w: win.w, h: win.h};
        win.el.classList.add("is-dragging");
        const move = e => {
            const dx = e.clientX - start.px, dy = e.clientY - start.py;
            if (mode === "move") { win.x = start.x + dx; win.y = start.y + dy; }
            else { win.w = start.w + dx; win.h = start.h + dy; }
            place(win);
        };
        const up = () => {
            win.el.classList.remove("is-dragging");
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            remember(win);
            win.handle?.refresh?.();
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    }

    function remember(win) {
        ui.state.windows[win.dev] = {x: Math.round(win.x), y: Math.round(win.y), w: Math.round(win.w), h: Math.round(win.h), tab: win.tab, min: !!win.min};
        ui.touch();
    }

    function setTab(win, tabId, {keyboard = false} = {}) {
        const dev = ui.lab.dev(win.dev);
        if (!dev) return;
        const tabs = tabsFor(dev);
        const tab = tabs.find(t => t.id === tabId) || tabs[0];
        try { win.handle?.dispose?.(); } catch (err) { console.error(err); }
        win.handle = null;
        clear(win.body);
        win.tab = tab?.id || null;
        win.tabIds = tabs.map(t => t.id).join("|");
        clear(win.tabsEl);
        for (const t of tabs) {
            const on = t.id === win.tab;
            win.tabsEl.append(h("button", {type: "button", role: "tab", class: ["itl-win-tab", on && "is-active"], "aria-selected": String(on), tabindex: on ? "0" : "-1",
                dataset: {tab: t.id}, onClick: () => setTab(win, t.id, {keyboard: true})}, t.title));
        }
        if (!tab) {
            win.body.append(h("p", {class: "itl-empty"}, "Bu cihaz üçün hələ panel yoxdur."));
        } else {
            win.body.dataset.tab = tab.id;
            try { win.handle = tab.render(win.body, dev) || null; }
            catch (err) { console.error(err); win.body.append(h("p", {class: "itl-empty"}, "Panel açılmadı: " + String(err?.message || err))); }
            ui.flag(`tab:${tab.id}`);
        }
        remember(win);
        if (keyboard) focus(win);
    }

    function header(win) {
        const dev = ui.lab.dev(win.dev);
        if (!dev) return;
        const model = ui.lab.model(dev);
        const st = powerState(ui.lab, dev);
        win.nameEl.textContent = dev.cfg?.hostname || dev.name;
        win.subEl.textContent = [model?.line || dev.model, st.text].filter(Boolean).join(" · ");
        win.led.className = `itl-led is-${st.cls}`;
        win.el.setAttribute("aria-label", `${dev.name} — cihaz pəncərəsi`);
    }

    function build(devId, saved) {
        const dev = ui.lab.dev(devId);
        const b = bounds();
        const win = {dev: devId, x: 0, y: 0, w: 0, h: 0, tab: null, min: false, handle: null, tabIds: ""};
        const [prefW, prefH] = ["server", "vm", "nas", "pc", "laptop"].includes(dev.kind) ? [880, 600] : dev.kind === "phone" ? [800, 680] : [820, 540];
        // susmaya görə mərkəzi iş sahəsinin üstündə və onun eninə sığaraq açılır (rəf və tapşırıq paneli açıq qalsın)
        const center = layer.parentElement?.querySelector(".itl-center")?.getBoundingClientRect();
        const lr = layer.getBoundingClientRect();
        const area = center && center.width > 300 ? {x: center.left - lr.left, y: center.top - lr.top, w: center.width, h: center.height} : {x: 0, y: 0, w: b.w, h: b.h};
        const step = cascade % 5;
        win.w = saved?.w || Math.min(prefW, Math.max(MIN_W, (area.w >= 560 ? area.w : b.w) - 16));
        win.h = saved?.h || Math.min(prefH, Math.max(MIN_H, b.h - 110));
        const slack = Math.max(0, area.w - win.w - 16);
        win.x = saved?.x ?? clamp(area.x + 8 + clamp(slack / 2 + (step - 1) * 26, 0, slack), 8, Math.max(8, b.w - win.w - 8));
        win.y = saved?.y ?? clamp(area.y + 46 + step * 24, 8, Math.max(8, b.h - win.h - 12));
        cascade++;
        win.nameEl = h("strong", {class: "itl-win-name"});
        win.subEl = h("small", {class: "itl-win-sub"});
        win.led = h("span", {class: "itl-led"});
        const bar = h("header", {class: "itl-win-bar", onPointerdown: ev => { if (!ev.target.closest("button")) drag(win, ev, "move"); },
            onDblclick: ev => { if (!ev.target.closest("button")) maximize(win); }},
            h("span", {class: "itl-win-ico"}, icon(dev.kind, {size: 26})),
            h("div", {class: "itl-win-title"}, win.nameEl, win.subEl), win.led,
            h("button", {type: "button", class: "itl-iconbtn", "aria-label": "Kiçilt", title: "Kiçilt", onClick: () => minimize(win, true)}, glyph("min")),
            h("button", {type: "button", class: "itl-iconbtn", "aria-label": "Böyüt / bərpa et", title: "Böyüt / bərpa et", onClick: () => maximize(win)}, glyph("expand")),
            h("button", {type: "button", class: "itl-iconbtn is-close", "aria-label": "Bağla", title: "Bağla (Esc)", onClick: () => close(devId)}, glyph("close")));
        win.tabsEl = h("div", {class: "itl-win-tabs", role: "tablist", onKeydown: ev => tabKeys(win, ev)});
        win.body = h("div", {class: "itl-win-body", role: "tabpanel"});
        win.el = h("section", {class: "itl-win", role: "dialog", tabindex: "-1", dataset: {dev: devId},
            onPointerdown: () => focus(win, {keyboard: false}),
            onKeydown: ev => { if (ev.key === "Escape" && !ev.defaultPrevented) { ev.stopPropagation(); close(devId); } }},
            bar, win.tabsEl, win.body,
            h("span", {class: "itl-win-grip", "aria-hidden": "true", onPointerdown: ev => { ev.stopPropagation(); drag(win, ev, "size"); }}));
        layer.append(win.el);
        wins.set(devId, win);
        place(win);
        header(win);
        return win;
    }

    function tabKeys(win, ev) {
        if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
        const ids = win.tabIds.split("|").filter(Boolean);
        const i = ids.indexOf(win.tab);
        const next = ids[(i + (ev.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length];
        if (next) { setTab(win, next); win.tabsEl.querySelector(`[data-tab="${next}"]`)?.focus(); }
    }

    function maximize(win) {
        const b = bounds();
        if (win.restore) { Object.assign(win, win.restore); win.restore = null; }
        else { win.restore = {x: win.x, y: win.y, w: win.w, h: win.h}; Object.assign(win, {x: 8, y: 6, w: b.w - 16, h: b.h - 52}); }
        place(win);
        remember(win);
        win.handle?.refresh?.();
    }

    function minimize(win, on) {
        win.min = on;
        win.el.hidden = on;
        if (on && focused === win) focused = null;
        if (!on) { place(win); focus(win); win.handle?.refresh?.(); }
        remember(win);
        renderStrip();
    }

    function renderStrip() {
        if (!strip) return;
        clear(strip);
        strip.hidden = !wins.size;
        for (const win of wins.values()) {
            const dev = ui.lab.dev(win.dev);
            if (!dev) continue;
            strip.append(h("button", {type: "button", class: ["itl-strip-item", win.min && "is-min", focused === win && !win.min && "is-active"],
                title: win.min ? "Pəncərəni aç" : "Pəncərəni kiçilt", onClick: () => (win.min ? minimize(win, false) : focused === win ? minimize(win, true) : focus(win))},
            icon(dev.kind, {size: 20}), h("span", {}, dev.name)));
        }
    }

    function open(devId, tabId) {
        const dev = ui.lab.dev(devId);
        if (!dev) return null;
        let win = wins.get(devId);
        const saved = ui.state.windows[devId];
        if (!win) {
            win = build(devId, saved);
            setTab(win, tabId || saved?.tab || ui.state.lastTab[dev.kind]);
        } else if (tabId && tabId !== win.tab) setTab(win, tabId);
        if (win.min) minimize(win, false);
        focus(win);
        if (win.tab) ui.state.lastTab[dev.kind] = win.tab;
        ui.flag("window");
        return win;
    }

    function close(devId) {
        const win = wins.get(devId);
        if (!win) return;
        if (win.tab) { const dev = ui.lab.dev(devId); if (dev) ui.state.lastTab[dev.kind] = win.tab; remember(win); }
        try { win.handle?.dispose?.(); } catch (err) { console.error(err); }
        win.el.remove();
        wins.delete(devId);
        if (focused === win) focused = null;
        const rest = [...wins.values()].filter(w => !w.min).sort((a, b) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex))[0];
        if (rest) focus(rest, {keyboard: false});
        renderStrip();
        ui.touch();
    }

    /** Dünya dəyişəndə: silinmiş cihazların pəncərələri bağlanır, başlıq və aktiv tab yenilənir. */
    function refresh() {
        for (const win of [...wins.values()]) {
            const dev = ui.lab.dev(win.dev);
            if (!dev) { close(win.dev); continue; }
            header(win);
            if (win.min) continue;
            const ids = tabsFor(dev).map(t => t.id).join("|");
            if (ids !== win.tabIds) setTab(win, win.tab);
            else { try { win.handle?.refresh?.(); } catch (err) { console.error(err); } }
        }
        renderStrip();
    }

    d.on(window, "resize", () => { for (const win of wins.values()) if (!win.min) place(win); });

    return {
        open, close, refresh,
        isOpen: devId => wins.has(devId),
        closeAll() { for (const id of [...wins.keys()]) close(id); },
        /** Saxlama üçün: açıq pəncərələrin siyahısı (sıra = z-sırası). */
        serialize() {
            return [...wins.values()].sort((a, b) => Number(a.el.style.zIndex) - Number(b.el.style.zIndex))
                .map(w => ({dev: w.dev, tab: w.tab, x: Math.round(w.x), y: Math.round(w.y), w: Math.round(w.w), h: Math.round(w.h), min: !!w.min}));
        },
        restore(list) {
            for (const item of Array.isArray(list) ? list.slice(0, 8) : []) {
                if (!item || !ui.lab.dev(item.dev)) continue;
                ui.state.windows[item.dev] = {x: item.x, y: item.y, w: item.w, h: item.h, tab: item.tab, min: !!item.min};
                const win = open(item.dev, item.tab);
                if (win && item.min) minimize(win, true);
            }
        },
        dispose() { for (const id of [...wins.keys()]) close(id); d.dispose(); },
    };
}
