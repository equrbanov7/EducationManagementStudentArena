// İT laboratoriyası — kompüterin / noutbukun «İş masası» tabı: divar kağızı, ikonlar, pəncərələr, tapşırıq zolağı,
// saat və şəbəkənin REAL vəziyyətini göstərən tepsi ikonu (qoşulub / internet yoxdur / kabel taxılmayıb / Wi‑Fi).
import {h, clear, disposer} from "../dom.js";
import {ico, wifiIco, btn, dot, clockOf} from "./widgets.js";
import {netApp} from "./desk_net.js";
import {cmdApp, serialApp} from "./desk_term.js";
import {browserApp} from "./desk_browser.js";
import {deviceUp} from "../../sim/world.js";

const memory = new WeakMap();        // lab → Map(devId → {open:{appId:{x,y,w,h,max}}, order:[appId]})
function remembered(lab, devId) {
    if (!memory.has(lab)) memory.set(lab, new Map());
    const map = memory.get(lab);
    if (!map.has(devId)) map.set(devId, {open: {}, order: []});
    return map.get(devId);
}

const TRAY_TEXT = {connected: "Qoşulub", "no-internet": "İnternet yoxdur", limited: "Məhdud bağlantı", unplugged: "Qoşulmayıb", off: ""};

function trayIcon(status) {
    const wifi = status.via === "wifi";
    const base = status.state === "unplugged" ? ico("globe", {size: 18}) : wifi ? wifiIco(status.active?.ip ? 3 : 1, {size: 18}) : ico("eth", {size: 18});
    const mark = status.state === "unplugged" ? h("span", {class: "itl-ep-tray-mark is-x"}, "×")
        : status.state === "connected" ? null : h("span", {class: "itl-ep-tray-mark is-warn"}, "!");
    return h("span", {class: ["itl-ep-tray-net", `is-${status.state}`]}, base, mark);
}

export function renderDesktop(ui, container, dev) {
    const {lab} = ui;
    const d = disposer();
    const mem = remembered(lab, dev.id);
    const wins = new Map();
    let z = 10, flyout = null, wasOn = null;

    const apps = [netApp(ui, dev), cmdApp(ui, dev), browserApp(ui, dev), serialApp(ui, dev)];
    const wall = h("div", {class: "itl-ep-desk-wall"});
    const layer = h("div", {class: "itl-ep-desk-wins"});
    const tasks = h("div", {class: "itl-ep-task-apps", role: "toolbar", "aria-label": "Tətbiqlər"});
    const trayBtn = h("button", {type: "button", class: "itl-ep-tray-btn", "aria-haspopup": "dialog", onClick: () => toggleFlyout()});
    const clock = h("div", {class: "itl-ep-clock", "aria-label": "Saat"});
    const taskbar = h("div", {class: "itl-ep-taskbar"},
        h("span", {class: "itl-ep-start", "aria-hidden": "true"}, h("i"), h("i"), h("i"), h("i")), tasks,
        h("div", {class: "itl-ep-tray"}, trayBtn, clock));
    const screen = h("div", {class: "itl-ep-desk-screen"}, wall, layer, taskbar);
    const off = h("div", {class: "itl-ep-desk-off"});
    const root = h("div", {class: ["itl-ep-desk", dev.kind === "laptop" && "is-laptop"]}, screen, off);
    container.append(root);

    d.on(root, "keydown", ev => {
        if (ev.key !== "Escape") return;
        if (flyout) { ev.preventDefault(); toggleFlyout(false); trayBtn.focus(); return; }
        if (ev.target.closest?.(".itl-ep-win") || ev.target.matches?.("input, textarea")) ev.preventDefault();   // Esc cihaz pəncərəsini bağlamasın
    });
    d.on(root, "pointerdown", ev => { if (flyout && !ev.target.closest(".itl-ep-flyout, .itl-ep-tray-btn")) toggleFlyout(false); });

    for (const app of apps) {
        wall.append(h("button", {type: "button", class: "itl-ep-deskicon", onClick: () => openApp(app.id)},
            h("span", {class: `itl-ep-deskicon-img is-${app.id}`}, ico(app.icon, {size: 26})), h("span", {}, app.title)));
    }

    function bounds() { return {w: layer.clientWidth || 820, h: layer.clientHeight || 430}; }
    function place(win) {
        const b = bounds();
        if (win.max) Object.assign(win.el.style, {left: "0px", top: "0px", width: "100%", height: "100%"});
        else {
            win.w = Math.max(320, Math.min(win.w, b.w)); win.h = Math.max(200, Math.min(win.h, b.h));
            win.x = Math.max(-win.w + 90, Math.min(win.x, b.w - 90)); win.y = Math.max(0, Math.min(win.y, b.h - 34));
            Object.assign(win.el.style, {left: `${win.x}px`, top: `${win.y}px`, width: `${win.w}px`, height: `${win.h}px`});
        }
        win.el.classList.toggle("is-max", !!win.max);
        mem.open[win.app.id] = {x: win.x, y: win.y, w: win.w, h: win.h, max: win.max};
    }
    function focusWin(win, keyboard = false) {
        for (const other of wins.values()) other.el.classList.toggle("is-active", other === win);
        win.el.style.zIndex = String(++z);
        win.el.hidden = false;
        mem.order = mem.order.filter(id => id !== win.app.id).concat(win.app.id);
        paintTasks();
        if (keyboard) { try { win.handle?.focus?.(); } catch (err) { console.error(err); } }
    }
    function dragWin(win, ev) {
        if (ev.button !== 0 || ev.target.closest("button") || win.max) return;
        ev.preventDefault();
        focusWin(win);
        const start = {px: ev.clientX, py: ev.clientY, x: win.x, y: win.y};
        const move = e => { win.x = start.x + e.clientX - start.px; win.y = start.y + e.clientY - start.py; place(win); };
        const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    }
    function openApp(id, keyboard = true) {
        const app = apps.find(a => a.id === id);
        if (!app) return null;
        let win = wins.get(id);
        if (win) { focusWin(win, keyboard); return win; }
        const b = bounds(), saved = mem.open[id], n = wins.size;
        win = {app, max: saved?.max ?? (b.w < 560), w: saved?.w || Math.min(app.w, b.w - 16), h: saved?.h || Math.min(app.h, b.h - 12), handle: null};
        win.x = saved?.x ?? Math.max(6, Math.min(b.w - win.w - 6, 28 + n * 34));
        win.y = saved?.y ?? Math.max(4, Math.min(b.h - win.h - 4, 14 + n * 26));
        const title = h("span", {class: "itl-ep-win-title"}, app.title);
        win.body = h("div", {class: "itl-ep-win-body"});
        win.el = h("section", {class: "itl-ep-win", role: "group", "aria-label": app.title, dataset: {app: id}, onPointerdown: () => focusWin(win)},
            h("header", {class: "itl-ep-win-bar", onPointerdown: ev => dragWin(win, ev), onDblclick: ev => { if (!ev.target.closest("button")) { win.max = !win.max; place(win); win.handle?.refresh?.(); } }},
                h("span", {class: "itl-ep-win-ico"}, ico(app.icon, {size: 15})), title,
                h("button", {type: "button", class: "itl-ep-win-btn", "aria-label": "Kiçilt", title: "Kiçilt", onClick: () => { win.el.hidden = true; win.el.classList.remove("is-active"); paintTasks(); }}, ico("min", {size: 14})),
                h("button", {type: "button", class: "itl-ep-win-btn", "aria-label": "Böyüt", title: "Böyüt / bərpa et", onClick: () => { win.max = !win.max; place(win); win.handle?.refresh?.(); }}, ico("max", {size: 13})),
                h("button", {type: "button", class: "itl-ep-win-btn is-close", "aria-label": "Bağla", title: "Bağla", onClick: () => closeApp(id)}, ico("close", {size: 14}))),
            win.body);
        layer.append(win.el);
        wins.set(id, win);
        place(win);
        const api = {close: () => closeApp(id), setTitle: text => { title.textContent = text; }, open: other => openApp(other)};
        try { win.handle = app.render(win.body, api) || null; }
        catch (err) { console.error(err); win.body.append(h("p", {class: "itl-ep-empty"}, "Tətbiq açılmadı: " + String(err?.message || err))); }
        focusWin(win, keyboard);
        return win;
    }
    function closeApp(id) {
        const win = wins.get(id);
        if (!win) return;
        try { win.handle?.dispose?.(); } catch (err) { console.error(err); }
        win.el.remove();
        wins.delete(id);
        delete mem.open[id];
        mem.order = mem.order.filter(x => x !== id);
        paintTasks();
    }
    function paintTasks() {
        clear(tasks);
        for (const app of apps) {
            const win = wins.get(app.id);
            const active = !!win && !win.el.hidden && win.el.classList.contains("is-active");
            tasks.append(h("button", {type: "button", class: ["itl-ep-task", win && "is-open", active && "is-active"], title: app.title, "aria-label": app.title, "aria-pressed": String(active),
                onClick: () => { if (!win) openApp(app.id); else if (active) { win.el.hidden = true; win.el.classList.remove("is-active"); paintTasks(); } else focusWin(win, true); }},
            ico(app.icon, {size: 18})));
        }
    }

    function toggleFlyout(on = !flyout) {
        flyout?.remove();
        flyout = null;
        trayBtn.setAttribute("aria-expanded", String(!!on));
        if (!on) return;
        const st = lab.pc?.status(dev.id) || {state: "off", adapters: []};
        flyout = h("div", {class: "itl-ep-flyout", role: "dialog", "aria-label": "Şəbəkə vəziyyəti"},
            h("div", {class: "itl-ep-flyout-head"}, trayIcon(st), h("div", {}, h("strong", {}, TRAY_TEXT[st.state] || ""), h("small", {}, st.text || ""))),
            st.detail && h("p", {class: "itl-ep-hint"}, st.detail),
            h("ul", {class: "itl-ep-rows"}, st.adapters.map(a => h("li", {class: "itl-ep-rowitem"}, dot(a.up ? (a.ip && !a.apipa ? "ok" : "warn") : "off"),
                h("div", {class: "itl-ep-rowmain"}, h("strong", {}, a.label + (a.ssid && a.up ? ` — ${a.ssid}` : "")), h("small", {class: "is-mono"}, a.up ? (a.ip ? `${a.ip}/${a.prefix}` : "IP yoxdur") : "qoşulmayıb"))))),
            h("div", {class: "itl-ep-actions"}, btn("Şəbəkə parametrləri", () => { toggleFlyout(false); openApp("net"); }, {kind: "primary", icon: "gear", small: true})));
        screen.append(flyout);
    }

    function paintTray() {
        const st = lab.pc?.status(dev.id) || {state: "off", adapters: []};
        clear(trayBtn);
        trayBtn.append(trayIcon(st));
        const label = `Şəbəkə: ${TRAY_TEXT[st.state] || ""}${st.text ? " — " + st.text : ""}`;
        trayBtn.title = label;
        trayBtn.setAttribute("aria-label", label);
        trayBtn.dataset.state = st.state;
    }
    function paintClock() {
        const c = clockOf(lab.world);
        clear(clock);
        clock.append(h("span", {}, c.time), h("small", {}, c.date));
    }
    function paintPower() {
        const on = deviceUp(dev) && (!dev.os || dev.os.state === "running");
        if (on === wasOn) return on;
        wasOn = on;
        root.classList.toggle("is-off", !on);
        screen.inert = !on;
        clear(off);
        if (!on) {
            const noFeed = dev.power.on && dev.power.fed === false;
            off.append(h("div", {class: "itl-ep-desk-offbox"}, ico("power", {size: 40}),
                h("strong", {}, noFeed ? "Qida yoxdur" : "Kompüter sönülüdür"),
                h("p", {}, noFeed ? "Qida kabelini və rozetkanı (PDU / UPS) yoxlayın." : "Yandırmaq üçün qida düyməsini basın."),
                !noFeed && btn("Yandır", () => {
                    if (lab.physical?.press) lab.physical.press(dev.id);
                    if (!dev.power.on) { dev.power.on = true; lab.changed("power", {dev: dev.id}); }
                }, {kind: "primary", icon: "power"})));
        } else {
            root.classList.add("is-booting");
            setTimeout(() => root.classList.remove("is-booting"), 900);
        }
        return on;
    }

    d.add(lab.on("tick", () => { if (root.isConnected) paintClock(); }));
    paintPower();
    paintTasks();
    paintTray();
    paintClock();
    for (const id of mem.order.slice()) if (mem.open[id]) openApp(id, false);

    return {
        refresh() {
            if (!paintPower()) return;
            paintTray();
            paintClock();
            if (flyout) toggleFlyout(true);
            for (const win of wins.values()) { try { win.handle?.refresh?.(); } catch (err) { console.error(err); } }
        },
        focus() { const top = [...wins.values()].find(w => w.el.classList.contains("is-active")); if (top) top.handle?.focus?.(); else wall.querySelector("button")?.focus(); },
        dispose() {
            for (const win of wins.values()) { try { win.handle?.dispose?.(); } catch (err) { console.error(err); } }
            d.dispose();
            root.remove();
        },
        open: openApp,
    };
}
