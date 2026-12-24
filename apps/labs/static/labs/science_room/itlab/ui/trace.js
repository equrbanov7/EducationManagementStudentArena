// İT laboratoriyası — aşağı panel: «Hadisələr» jurnalı (lab "log" hadisələri; səviyyə və cihaz süzgəci) və
// «Paket izi» aləti (trace_tool.js), «IP kalkulyatoru» (ipcalc.js). Panel yığıla bilir; yeni xəta gələndə tabda sayğac görünür.
import {h, clear, disposer} from "./dom.js";
import {glyph} from "./icons.js";
import {chips} from "./windows_dialogs.js";
import {createTraceTool} from "./trace_tool.js";
import {createIpCalc} from "./ipcalc.js";

const LEVEL_AZ = {info: "Məlumat", warn: "Xəbərdarlıq", err: "Xəta"};

export function simClock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    return `${hh ? String(hh).padStart(2, "0") + ":" : ""}${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

export function createDock(ui, container) {
    const lab = ui.lab, d = disposer();
    let level = "all", onlySel = false, unseen = 0, raf = 0;
    const tabsEl = h("div", {class: "itl-seg", role: "tablist", "aria-label": "Aşağı panel"});
    const toolsEl = h("div", {class: "itl-dock-tools"});
    const logEl = h("div", {class: "itl-log", role: "log", "aria-live": "off", tabindex: "0", "aria-label": "Hadisələr jurnalı"});
    const traceEl = h("div", {class: "itl-trace"});
    const calcEl = h("div", {class: "itl-calc"});
    const body = h("div", {class: "itl-dock-body"}, logEl, traceEl, calcEl);
    const grip = h("div", {class: "itl-dock-resize", role: "separator", "aria-orientation": "horizontal", "aria-label": "Aşağı panelin hündürlüyü", tabindex: "0"});
    const setHeight = px => {
        const max = Math.max(180, (ui.root.clientHeight || 800) - 260);
        const v = Math.round(Math.max(130, Math.min(max, px)));
        ui.root.style.setProperty("--itl-dock-h", `${v}px`);
        ui.state.panels.dockH = v;
    };
    if (ui.state.panels.dockH) setHeight(ui.state.panels.dockH);
    grip.addEventListener("pointerdown", ev => {
        ev.preventDefault();
        const y0 = ev.clientY, h0 = container.getBoundingClientRect().height;
        grip.classList.add("is-active");
        const move = e => setHeight(h0 + (y0 - e.clientY));
        const up = () => { grip.classList.remove("is-active"); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); ui.touch(); ui.showView(ui.currentView()); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    });
    grip.addEventListener("keydown", ev => {
        if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
        ev.preventDefault();
        setHeight(container.getBoundingClientRect().height + (ev.key === "ArrowUp" ? 24 : -24));
        ui.touch();
    });
    container.append(grip, h("header", {class: "itl-dock-head"}, tabsEl, toolsEl,
        h("button", {type: "button", class: "itl-iconbtn", "aria-label": "Aşağı paneli yığ / aç", title: "Aşağı paneli yığ / aç", onClick: () => ui.togglePanel("dock")}, glyph("chevron"))), body);
    const tool = createTraceTool(ui, traceEl, {show: () => setTab("trace")});
    const calc = createIpCalc(ui, calcEl);
    const levelChips = chips([{value: "all", label: "Hamısı"}, {value: "warn", label: "Xəbərdarlıq+"}, {value: "err", label: "Xəta"}], level, v => { level = v; renderLog(); }, {label: "Səviyyə"});

    function setTab(id, {open = true} = {}) {
        ui.state.dockTab = id;
        if (open && !ui.panelOpen("dock")) ui.togglePanel("dock", true);
        if (id === "log") unseen = 0;
        // «Paket izi» cədvəli üçün panel bir az hündür olur (istifadəçi özü ölçü verməyibsə)
        if (!ui.state.panels.dockH) { if (id !== "log") ui.root.style.setProperty("--itl-dock-h", "248px"); else ui.root.style.removeProperty("--itl-dock-h"); }
        ui.touch();
        paint();
    }

    function paint() {
        const tab = ["trace", "calc"].includes(ui.state.dockTab) ? ui.state.dockTab : "log";
        clear(tabsEl);
        const btn = (id, icon, label, badge) => h("button", {type: "button", role: "tab", class: ["itl-seg-btn", tab === id && "is-on"], "aria-selected": String(tab === id), onClick: () => setTab(id)},
            glyph(icon, {size: 14}), label, badge ? h("span", {class: "itl-badge is-err"}, String(badge)) : null);
        tabsEl.append(btn("log", "list", "Hadisələr", tab === "log" ? 0 : unseen), btn("trace", "pulse", "Paket izi"), btn("calc", "grid", "IP kalkulyatoru"));
        logEl.hidden = tab !== "log";
        traceEl.hidden = tab !== "trace";
        calcEl.hidden = tab !== "calc";
        clear(toolsEl);
        if (tab === "log") {
            toolsEl.append(levelChips.el,
                h("button", {type: "button", class: ["itl-chip", onlySel && "is-on"], "aria-pressed": String(onlySel), title: "Yalnız seçilmiş cihazın hadisələri", onClick: () => { onlySel = !onlySel; paint(); }}, glyph("target", {size: 13}), "Seçilmiş cihaz"),
                h("button", {type: "button", class: "itl-chip", title: "Jurnalı təmizlə", onClick: () => { lab.world.log.length = 0; ui.touch(); renderLog(); }}, glyph("trash", {size: 13}), "Təmizlə"));
            renderLog();
        } else if (tab === "trace") tool.refresh();
    }

    function renderLog() {
        const stick = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 24;
        const sel = ui.selected();
        const rows = lab.world.log.filter(r => (level === "all" || r.level === "err" || (level === "warn" && r.level === "warn")) && (!onlySel || !sel || r.dev === sel));
        clear(logEl);
        if (!rows.length) { logEl.append(h("p", {class: "itl-empty"}, lab.world.log.length ? "Süzgəcə uyğun hadisə yoxdur." : "Hələ hadisə yoxdur. Cihazları yandırın, kabel taxın — baş verənlər burada görünəcək.")); return; }
        for (const r of rows.slice(-120)) {
            const dev = r.dev ? lab.dev(r.dev) : null;
            logEl.append(h("div", {class: `itl-log-row is-${r.level || "info"}`},
                h("time", {class: "itl-mono"}, simClock(r.t)),
                h("span", {class: "itl-log-level", title: LEVEL_AZ[r.level] || ""}, r.level === "err" ? "XƏTA" : r.level === "warn" ? "DİQQƏT" : "info"),
                dev ? h("button", {type: "button", class: "itl-tag is-link", title: "Cihazı seç", onClick: () => { ui.select(dev.id); ui.topology?.center(dev.id); }}, dev.name) : h("span", {class: "itl-tag is-muted"}, "sistem"),
                h("span", {class: "itl-log-text"}, r.text)));
        }
        if (stick) logEl.scrollTop = logEl.scrollHeight;
    }

    d.add(lab.on("log", row => {
        if (row.level === "err" && (ui.state.dockTab !== "log" || !ui.panelOpen("dock"))) unseen++;
        if (raf || typeof requestAnimationFrame !== "function") return;
        raf = requestAnimationFrame(() => { raf = 0; paint(); });
    }));
    d.add(ui.on("select", () => { if (onlySel && ui.state.dockTab === "log") renderLog(); }));
    d.add(ui.on("mode", () => { if (ui.sim) setTab("trace"); else tool.refresh(); }));
    paint();

    return {
        setTab, tool,
        refresh() { if (ui.state.dockTab === "trace") tool.refresh(); },
        dispose() { if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf); tool.dispose(); calc.dispose(); d.dispose(); clear(container); },
    };
}
