// İT laboratoriyası — «Topologiya» görünüşü: məntiqi iş sahəsi (SVG; sürüşdürmə/yaxınlaşdırma, tor, cihaz düyünləri,
// port etiketli və canlı vəziyyət nöqtəli kabel xətləri, kabel çəkmə, çərçivə ilə seçim, avto-düzülüş, paket animasiyası).
import {h, s, clear, disposer} from "./dom.js";
import {glyph} from "./icons.js";
import {drawNode, drawLink, linkLayout, gridDefs, primaryIp} from "./topology_draw.js";
import {autoLayout, ensurePositions, visibleDevices, boundsOf, freeSpot} from "./topology_layout.js";
import {createFx} from "./topology_fx.js";
import {createNotes} from "./topology_notes.js";
import {powerState} from "./windows.js";

const K_MIN = 0.3, K_MAX = 2.4;
let uid = 0;

export function installUi(ui) {
    ui.registerView({id: "topology", title: "Topologiya", order: 20, render: container => renderTopology(ui, container)});
}

function renderTopology(ui, container) {
    const lab = ui.lab, d = disposer(), opt = ui.state.topo;
    const gridId = `itl-grid-${++uid}`;
    const T = ui.state.positions.topo ? {...ui.state.positions.topo} : {x: 0, y: 0, k: 1, auto: true};
    const sel = new Set();
    let selLink = null, tool = "pan", raf = 0, band = null, disposed = false;
    const nodeCache = new Map();

    // ── DOM ──
    const gGrid = s("rect", {class: "itl-topo-grid", x: -6000, y: -6000, width: 12000, height: 12000, fill: `url(#${gridId}-l)`});
    const gAreas = s("g"), gLinks = s("g"), gNodes = s("g"), gNotes = s("g"), gFx = s("g", {class: "itl-topo-fx"});
    const viewport = s("g", {}, gGrid, gAreas, gLinks, gFx, gNodes, gNotes);
    const marquee = s("rect", {class: "itl-topo-marquee", hidden: true});
    const svg = s("svg", {class: "itl-topo-svg", tabindex: "0", role: "application", "aria-label": "Şəbəkə topologiyası: cihazları sürükləyin, iki kliklə açın"}, gridDefs(gridId), viewport, marquee);
    const hint = h("div", {class: "itl-topo-hint", hidden: true, role: "status"});
    const empty = h("div", {class: "itl-topo-empty", hidden: true}, glyph("layout", {size: 34}),
        h("strong", {}, "İş sahəsi boşdur"), h("span", {}, "Soldakı anbardan cihazı bura sürükləyin və ya üzərinə klikləyin."));
    const legend = h("div", {class: "itl-topo-legend"});
    const zoomLabel = h("span", {class: "itl-topo-zoom"}, "100%");
    const toolBtn = (name, icon, title, onClick, pressed) => h("button", {type: "button", class: "itl-iconbtn", title, "aria-label": title, "aria-pressed": pressed === undefined ? null : String(!!pressed), dataset: {tool: name}, onClick}, glyph(icon));
    const tools = h("div", {class: "itl-topo-tools", role: "toolbar", "aria-label": "Topologiya alətləri"});
    const root = h("div", {class: "itl-topo"}, svg, tools, hint, legend, empty);
    container.append(root);

    const fx = createFx(gFx, id => lab.dev(id)?.pos || null);
    const notes = createNotes(ui, {areas: gAreas, notes: gNotes, toWorld, changed: () => { ui.touch(); }});

    function paintTools() {
        clear(tools);
        tools.append(
            h("div", {class: "itl-toolgroup"},
                toolBtn("pan", "pointer", "Seç və sürüşdür", () => { tool = "pan"; paintTools(); }, tool === "pan"),
                toolBtn("marquee", "marquee", "Çərçivə ilə seç (Shift + sürüklə)", () => { tool = "marquee"; paintTools(); }, tool === "marquee")),
            h("div", {class: "itl-toolgroup"},
                toolBtn("zoom-out", "minus", "Uzaqlaşdır (−)", () => zoomBy(1 / 1.2)), zoomLabel,
                toolBtn("zoom-in", "plus", "Yaxınlaşdır (+)", () => zoomBy(1.2)),
                toolBtn("fit", "fit", "Hamısını sığdır (0)", () => { fit(); render(); })),
            h("div", {class: "itl-toolgroup"},
                toolBtn("layout", "layout", "Avto-düzülüş: internet → firewall → nüvə → giriş → son cihazlar", doLayout),
                toolBtn("grid", "grid", "Tor", () => { opt.grid = !opt.grid; ui.touch(); paintTools(); render(); }, opt.grid),
                toolBtn("labels", "list", "Port etiketləri", () => { opt.labels = !opt.labels; ui.touch(); paintTools(); render(); }, opt.labels),
                toolBtn("power", "plug", "Enerji avadanlığı və güc kabelləri", () => { opt.power = !opt.power; ui.touch(); paintTools(); render(); }, opt.power)),
            h("div", {class: "itl-toolgroup"},
                toolBtn("note", "note", "Qeyd əlavə et", () => notes.add("note", center())),
                toolBtn("area", "area", "Rəngli sahə əlavə et", () => notes.add("area", center()))));
        zoomLabel.textContent = `${Math.round(T.k * 100)}%`;
    }

    // ── koordinatlar ──
    function size() { const r = svg.getBoundingClientRect(); return {w: r.width || 1000, h: r.height || 600, left: r.left, top: r.top}; }
    function toWorld(cx, cy) { const r = size(); return {x: (cx - r.left - T.x) / T.k, y: (cy - r.top - T.y) / T.k}; }
    function center() { const r = size(); return {x: (r.w / 2 - T.x) / T.k, y: (r.h / 2 - T.y) / T.k}; }
    function applyT(save = true) {
        viewport.setAttribute("transform", `translate(${T.x.toFixed(1)} ${T.y.toFixed(1)}) scale(${T.k.toFixed(3)})`);
        zoomLabel.textContent = `${Math.round(T.k * 100)}%`;
        // uzaqdan baxanda adlar böyüyür (ekranda oxunaqlı qalsın), port yazıları isə sıx sxemdə yalnız üstünə gələndə görünür
        const zoom = Math.max(1, Math.min(1.75, 0.86 / T.k));
        svg.style.setProperty("--itl-lbl", zoom.toFixed(2));
        svg.dataset.far = T.k < 0.55 || (T.k < 0.7 && Object.keys(lab.world.links).length > 9) ? "1" : "";
        svg.dataset.tiny = T.k < 0.55 ? "1" : "";                    // IP yazıları bir-birinə dəyərdi: yalnız seçilən / üstünə gələn cihazda qalır
        if (save) { ui.state.positions.topo = {x: Math.round(T.x), y: Math.round(T.y), k: Number(T.k.toFixed(3))}; ui.touch(); }
    }
    function zoomBy(f, cx, cy) {
        const r = size(), px = cx ?? r.w / 2, py = cy ?? r.h / 2;
        const k = Math.max(K_MIN, Math.min(K_MAX, T.k * f));
        T.x = px - ((px - T.x) / T.k) * k; T.y = py - ((py - T.y) / T.k) * k; T.k = k; T.auto = false;
        applyT();
    }
    function fit() {
        const r = size();
        const pts = visibleDevices(lab.world, opt).filter(dv => dv.pos).map(dv => dv.pos).concat(notes.points());
        const b = boundsOf(pts, r.w < 520 ? 110 : 70, 44, 74);       // dar ekranda adlar böyük çəkilir — kənarda yer lazımdır
        const top = tools.offsetHeight + 14, foot = legend.offsetHeight + 12;     // alət zolağı və işarələr sxemi örtməsin
        T.k = Math.max(K_MIN, Math.min(1.15, Math.min(r.w / b.w, (r.h - top - foot) / b.h)));
        T.x = r.w / 2 - (b.x + b.w / 2) * T.k; T.y = top + (r.h - top - foot) / 2 - (b.y + b.h / 2) * T.k;
        applyT(false);
    }
    function doLayout() {
        const pos = autoLayout(lab.world, opt);
        for (const [id, p] of Object.entries(pos)) lab.dev(id).pos = p;
        T.auto = true;
        ui.state.topo.manual = false;
        lab.changed("layout");
        ui.flag("topology:layout");
    }

    // ── çəkim ──
    function render() {
        if (disposed) return;
        const fresh = Object.values(lab.world.devices).some(dv => !dv.pos);
        if (fresh && T.auto && !ui.state.topo.manual) { for (const [id, p] of Object.entries(autoLayout(lab.world, {power: true}))) lab.dev(id).pos = p; }
        ensurePositions(lab.world);
        const devs = visibleDevices(lab.world, opt);
        const ids = new Set(devs.map(dv => dv.id));
        for (const id of [...sel]) if (!ids.has(id)) sel.delete(id);
        if (selLink && !lab.world.links[selLink]) selLink = null;
        paintLegend();
        if (T.auto) fit();
        gGrid.style.display = opt.grid ? "" : "none";
        const focusDev = document.activeElement?.closest?.(".itl-node")?.dataset.dev;
        for (const [id, c] of nodeCache) if (!ids.has(id)) { c.el.remove(); nodeCache.delete(id); }
        for (const dev of devs) {
            const sig = [dev.name, primaryIp(lab, dev), powerState(lab, dev).cls, sel.has(dev.id), dev.kind, !!dev.place?.rack].join("|");
            let c = nodeCache.get(dev.id);
            if (!c || c.sig !== sig) {
                const el = drawNode(ui, dev, {selected: sel.has(dev.id)});
                if (c) c.el.replaceWith(el); else gNodes.append(el);
                c = {sig, el};
                nodeCache.set(dev.id, c);
            } else c.el.setAttribute("transform", `translate(${dev.pos.x} ${dev.pos.y})`);
        }
        if (focusDev && nodeCache.has(focusDev) && document.activeElement?.dataset?.dev !== focusDev) nodeCache.get(focusDev).el.focus({preventScroll: true});
        clear(gLinks);
        for (const row of linkLayout(lab, ids, opt)) gLinks.append(drawLink(ui, row.link, row.a, row.b, row.index, row.total, {labels: opt.labels, selected: row.link.id === selLink, virtual: row.virtual, degA: row.degA, degB: row.degB}));
        notes.render();
        empty.hidden = devs.length > 0;
        paintHint();
    }
    function schedule() { if (!raf && !disposed) raf = requestAnimationFrame(() => { raf = 0; render(); }); }

    function paintLegend() {
        clear(legend);
        const used = new Set(Object.values(lab.world.links).map(l => l.cable));
        legend.append(h("span", {class: "itl-legend-item"}, h("span", {class: "itl-led is-ok"}), "qalxıb"), h("span", {class: "itl-legend-item"}, h("span", {class: "itl-led is-warn"}), "problem"),
            h("span", {class: "itl-legend-item"}, h("span", {class: "itl-led is-off"}), "düşüb"), h("span", {class: "itl-legend-item"}, h("span", {class: "itl-led is-err"}), "nasaz"));
        for (const key of used) {
            const c = lab.cables[key];
            if (c && (opt.power || c.kind !== "power")) legend.append(h("span", {class: "itl-legend-item"}, h("span", {class: "itl-legend-line", vars: {"--dot": c.color === "#111827" ? "#6b7280" : c.color}}), c.title.split(" (")[0]));
        }
    }

    function paintHint() {
        const c = ui.cable;
        let text = "";
        if (ui.picking) text = ui.picking.label || "Cihazı seçin";
        else if (ui.tool === "delete") text = "Silmə aləti: cihaza və ya kabelə klikləyin";
        else if (c.sfp && !c.type) text = `SFP modulu ${c.sfp}: cihazı klikləyib boş yuvanı seçin`;
        else if (c.type) {
            const title = lab.cables[c.type]?.title || c.type;
            const short = title.split(/[,(]/)[0].trim();
            text = c.from ? `${short}: ${lab.dev(c.from.dev)?.name}:${c.from.port} → ikinci cihazı klikləyin` : `${short}: birinci cihazı klikləyin`;
        }
        clear(hint);
        hint.hidden = !text;
        root.dataset.mode = ui.picking ? "pick" : ui.tool === "delete" ? "delete" : c.type || c.sfp ? "cable" : "";
        if (!text) { band?.remove(); band = null; return; }
        hint.append(glyph(ui.tool === "delete" ? "trash" : ui.picking ? "target" : "cable"), h("span", {}, text),
            h("button", {type: "button", class: "itl-btn is-small is-ghost", onClick: cancelModes}, "Ləğv et"));
    }
    function cancelModes() {
        if (ui.picking) ui.endPick(null);
        if (ui.cable.from) ui.cable.cancel();
        if (ui.cable.type || ui.cable.sfp) ui.cable.cancel();
        if (ui.tool === "delete") ui.setTool("select");
        paintHint();
    }

    // ── seçim ──
    function setSel(ids, primary) {
        sel.clear();
        for (const id of ids) sel.add(id);
        selLink = null;
        ui.select(primary ?? [...sel][0] ?? null);
        schedule();
    }

    async function cableClick(devId, ev) {
        const port = await ui.actions.choosePort(devId, ev.clientX + 12, ev.clientY + 8);
        svg.focus({preventScroll: true});
        if (!port) return;
        ui.cable.click(devId, port);
        paintHint();
    }

    function nodeDown(ev, id) {
        if (ui.picking) { ui.endPick(id); return; }
        if (ui.tool === "delete") { ui.actions.remove(id); return; }
        if (ui.cable.type || ui.cable.sfp) { cableClick(id, ev); return; }
        if (ev.shiftKey || ev.ctrlKey || ev.metaKey) { if (sel.has(id)) sel.delete(id); else sel.add(id); selLink = null; ui.select(id); schedule(); }
        else if (!sel.has(id)) setSel([id], id);
        else ui.select(id);
        const start = toWorld(ev.clientX, ev.clientY);
        const origin = new Map([...sel].map(sid => [sid, {...lab.dev(sid).pos}]));
        let moved = false;
        const move = e => {
            const p = toWorld(e.clientX, e.clientY), dx = p.x - start.x, dy = p.y - start.y;
            if (!moved && Math.hypot(dx, dy) * T.k < 4) return;
            moved = true;
            for (const [sid, o] of origin) { const dv = lab.dev(sid); if (dv) dv.pos = {x: Math.round(o.x + dx), y: Math.round(o.y + dy)}; }
            schedule();
        };
        const up = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            if (moved) { T.auto = false; ui.state.topo.manual = true; lab.changed("move"); }
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    }

    function backgroundDown(ev) {
        const box = ev.shiftKey || tool === "marquee";
        const r = size(), sx = ev.clientX, sy = ev.clientY, t0 = {x: T.x, y: T.y};
        let moved = false;
        const move = e => {
            const dx = e.clientX - sx, dy = e.clientY - sy;
            if (!moved && Math.hypot(dx, dy) < 4) return;
            moved = true;
            if (!box) { T.x = t0.x + dx; T.y = t0.y + dy; T.auto = false; applyT(false); return; }
            const x = Math.min(sx, e.clientX) - r.left, y = Math.min(sy, e.clientY) - r.top;
            marquee.removeAttribute("hidden");
            for (const [k, v] of Object.entries({x, y, width: Math.abs(dx), height: Math.abs(dy)})) marquee.setAttribute(k, v);
        };
        const up = e => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            marquee.setAttribute("hidden", "");
            if (!moved) { if (sel.size || selLink || ui.selected()) { selLink = null; setSel([]); } notes.select(null); return; }
            if (!box) { applyT(); return; }
            const a = toWorld(sx, sy), b = toWorld(e.clientX, e.clientY);
            const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
            setSel(visibleDevices(lab.world, opt).filter(dv => dv.pos.x >= x1 && dv.pos.x <= x2 && dv.pos.y >= y1 && dv.pos.y <= y2).map(dv => dv.id));
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    }

    d.on(svg, "pointerdown", ev => {
        if (ev.button !== 0) return;
        if (ev.target.closest(".itl-anno")) return;                       // qeyd/sahə özü idarə edir
        const node = ev.target.closest(".itl-node"), link = ev.target.closest(".itl-link[data-link]");
        if (node) { ev.preventDefault(); node.focus({preventScroll: true}); nodeDown(ev, node.dataset.dev); return; }
        if (link) {
            if (ui.tool === "delete") { ui.actions.removeLink(link.dataset.link); return; }
            sel.clear(); selLink = link.dataset.link; notes.select(null); svg.focus({preventScroll: true}); schedule(); return;
        }
        svg.focus({preventScroll: true});
        backgroundDown(ev);
    });
    d.on(svg, "pointermove", ev => {
        const from = ui.cable.from && lab.dev(ui.cable.from.dev)?.pos;
        if (!from) { if (band) { band.remove(); band = null; } return; }
        const p = toWorld(ev.clientX, ev.clientY);
        if (!band) { band = s("line", {class: "itl-topo-band"}); gFx.append(band); }
        for (const [k, v] of Object.entries({x1: from.x, y1: from.y, x2: p.x, y2: p.y})) band.setAttribute(k, v);
        band.setAttribute("stroke", lab.cables[ui.cable.type]?.color || "#3ea6ff");
    });
    d.on(svg, "dblclick", ev => {
        const node = ev.target.closest(".itl-node");
        if (node && !ui.cable.type && ui.tool !== "delete") ui.openDevice(node.dataset.dev);
    });
    d.on(svg, "contextmenu", ev => {
        ev.preventDefault();
        const node = ev.target.closest(".itl-node"), link = ev.target.closest(".itl-link[data-link]");
        if (node) { if (!sel.has(node.dataset.dev)) setSel([node.dataset.dev]); ui.actions.deviceMenu(node.dataset.dev, ev.clientX, ev.clientY); }
        else if (link) ui.actions.linkMenu(link.dataset.link, ev.clientX, ev.clientY);
        else if (!ev.target.closest(".itl-anno")) {
            const p = toWorld(ev.clientX, ev.clientY);
            ui.menu(ev.clientX, ev.clientY, [
                {label: "Qeyd əlavə et", icon: "note", onClick: () => notes.add("note", p)}, {label: "Rəngli sahə əlavə et", icon: "area", onClick: () => notes.add("area", p)}, "-",
                {label: "Avto-düzülüş", icon: "layout", onClick: doLayout}, {label: "Hamısını sığdır", icon: "fit", onClick: () => { fit(); render(); }}]);
        }
    });
    d.on(svg, "wheel", ev => {
        ev.preventDefault();
        const r = size();
        zoomBy(Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0016)), ev.clientX - r.left, ev.clientY - r.top);
    }, {passive: false});
    d.on(svg, "keydown", ev => {
        const node = ev.target.closest?.(".itl-node");
        const id = node?.dataset.dev;
        if (ev.key === "Escape") { cancelModes(); if (sel.size || selLink) { selLink = null; setSel([]); } return; }
        if (ev.key === "Delete" || ev.key === "Backspace") {
            ev.preventDefault();
            if (selLink) ui.actions.removeLink(selLink);
            else if (notes.selected()) notes.remove(notes.selected());
            else if (sel.size) ui.actions.remove([...sel]);
            else if (id) ui.actions.remove(id);
            return;
        }
        if (id && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); if (ui.picking) ui.endPick(id); else if (ui.cable.type) { const r = node.getBoundingClientRect(); cableClick(id, {clientX: r.right, clientY: r.top}); } else ui.openDevice(id); return; }
        if (id && (ev.key === "ContextMenu" || (ev.key === "F10" && ev.shiftKey))) { ev.preventDefault(); const r = node.getBoundingClientRect(); ui.actions.deviceMenu(id, r.right, r.top); return; }
        const step = {ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12]}[ev.key];
        if (step) {
            ev.preventDefault();
            if (id) { const dv = lab.dev(id); dv.pos = {x: dv.pos.x + step[0], y: dv.pos.y + step[1]}; T.auto = false; lab.changed("move"); }
            else { T.x -= step[0] * 3; T.y -= step[1] * 3; T.auto = false; applyT(); }
            return;
        }
        if (ev.key === "+" || ev.key === "=") zoomBy(1.2);
        else if (ev.key === "-") zoomBy(1 / 1.2);
        else if (ev.key === "0") { fit(); render(); }
        else if (ev.key === "a" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); setSel(visibleDevices(lab.world, opt).map(dv => dv.id)); }
    });
    d.on(svg, "focusin", ev => { const node = ev.target.closest?.(".itl-node"); if (node && !sel.has(node.dataset.dev) && !ui.cable.type) ui.select(node.dataset.dev); });

    // ── rəfdən sürükləmə ──
    d.on(svg, "dragover", ev => { if (ui.drag) { ev.preventDefault(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy"; } });
    d.on(svg, "drop", ev => {
        if (!ui.drag) return;
        ev.preventDefault();
        const p = toWorld(ev.clientX, ev.clientY), spot = freeSpot(lab.world, Math.round(p.x), Math.round(p.y), 60);
        if (ui.drag.model) { const dev = ui.addDevice(ui.drag.model, {pos: spot}); if (dev) setSel([dev.id]); }
        else if (ui.drag.dev && lab.dev(ui.drag.dev)) { lab.dev(ui.drag.dev).pos = spot; lab.changed("move"); }
        ui.drag = null;
        T.auto = false;
        ui.state.topo.manual = true;
    });

    d.add(ui.on("select", id => { if (id && !sel.has(id)) { sel.clear(); sel.add(id); selLink = null; } else if (!id && sel.size === 1) sel.clear(); schedule(); }));
    d.add(ui.on("cable", () => { paintHint(); }));
    d.add(ui.on("mode", () => { paintHint(); }));
    d.add(ui.on("pick", () => { paintHint(); }));
    d.add(ui.on("cable-from", ({dev, x, y}) => cableClick(dev, {clientX: x, clientY: y})));
    if (typeof ResizeObserver === "function") { const ro = new ResizeObserver(() => { if (T.auto) schedule(); }); ro.observe(root); d.add(() => ro.disconnect()); }

    ui.topology = {
        fx,
        animate: (path, o) => fx.animate(path, o),
        showStep: (path, i, o) => fx.showStep(path, i, o),
        clearStep: () => fx.clearStep(),
        center(devId) { const p = lab.dev(devId)?.pos; if (!p) return; const r = size(); T.x = r.w / 2 - p.x * T.k; T.y = r.h / 2 - p.y * T.k; T.auto = false; applyT(); },
        fit() { fit(); render(); },
        layout: doLayout,
        /** Kliklə əlavə olunan cihaz üçün yer: istifadəçi sxemi əl ilə düzübsə — görünən sahənin ortasına yaxın boş nöqtə. */
        spot() { if (T.auto && !ui.state.topo.manual) return null; const c = center(); return freeSpot(lab.world, Math.round(c.x), Math.round(c.y), 110); },
    };

    paintTools();
    applyT(false);
    render();
    if (ui.state.sel && lab.dev(ui.state.sel)) sel.add(ui.state.sel);

    return {
        refresh: render,
        dispose() {
            disposed = true;
            if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
            fx.clear(); notes.dispose(); d.dispose();
            if (ui.topology?.fx === fx) ui.topology = null;
            root.remove();
        },
    };
}
