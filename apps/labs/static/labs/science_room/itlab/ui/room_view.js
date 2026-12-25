// İT laboratoriyası — «Server otağı» görünüşü (PHYS): 42U rəflər (ön / arxa / hər ikisi), stend, iş yerləri,
// kabellər, HUD.  installUi(ui) görünüşü və hər cihaz üçün «Fiziki» tabını qeyd edir.
//   ui.room = {beginPlace({dev}|{model}), focus(devId), setFace("front"|"rear"|"both"), fit()}  — digər modullar üçün
// Yenilənmə: struktur imzası dəyişəndə səhnə yenidən qurulur; əks halda yalnız LED/ekran atributları dəyişir.
import {h, s, clear, disposer} from "./dom.js";
import * as K from "./faceplate_parts.js";
import {drawRack, drawBench, drawRoomShell, rackHeight, RACK} from "./rack_draw.js";
import {drawOffice} from "./rack_office.js";
import {drawCables, cablePanel, pullCable} from "./cabling_draw.js";
import {applyState, describePort} from "./faceplate_state.js";
import {createZoom} from "./room_zoom.js";
import {createDnd} from "./rack_dnd.js";
import {createHud} from "./rack_hud.js";
import {chip, createPopover, cablePalette, portPanel, actionBar, CABLE_SHORT, SFP_SHORT} from "./room_view_kit.js";
import {renderPhysicalTab} from "./faceplate_tab.js";

export {createCabling} from "./cabling.js";

let uidSeq = 0;
const esc = v => (globalThis.CSS?.escape ? globalThis.CSS.escape(String(v)) : String(v).replace(/["\\\]]/g, "\\$&"));
const FACES = {front: ["front"], rear: ["rear"], both: ["front", "rear"]};

function signature(lab, mode) {
    const w = lab.world, out = [mode];
    for (const r of Object.values(w.racks)) out.push(r.id, r.name, r.units, (r.blanks || []).join("."));
    for (const d of Object.values(w.devices)) {
        out.push(d.id, d.name, d.model, d.place?.rack || "", d.place?.u ?? "", d.place?.side || "");
        for (const [k, v] of Object.entries(d.power.psus || {})) out.push(k, v.present === false ? 0 : 1);
        for (const b of d.hw?.bays || []) out.push(b.disk ? `${b.disk.id || 1}:${b.disk.sizeGB}:${b.disk.type}` : "-");
        for (const p of d.ports) if (p.link || p.sfp) out.push(p.id, p.link || "", p.sfp || "");
    }
    for (const l of Object.values(w.links)) out.push(l.id, l.cable, l.label || "");
    return out.join("|");
}

/** Rəf adlarını miqyasa görə aralayır: ekranda iki ad arasında ən azı 12 px qalır, sıra pozulmur. */
export function spreadCallouts(root, k) {
    const cols = new Map();
    for (const n of root.querySelectorAll(".itl-rack-callout")) {
        const key = n.getAttribute("x");
        if (!cols.has(key)) cols.set(key, []);
        cols.get(key).push({n, y: Number(n.dataset.y)});
    }
    const gap = 12 / k;
    for (const list of cols.values()) {
        list.sort((a, b) => a.y - b.y);
        // bir-birinə toxunan adlar dəstə olur; dəstə öz cihazlarının ortasında qalır
        const runs = [];
        for (const it of list) {
            runs.push({items: [it], mid: it.y});
            while (runs.length > 1) {
                const b = runs[runs.length - 1], a = runs[runs.length - 2];
                if (b.mid - a.mid >= (a.items.length + b.items.length) / 2 * gap) break;
                const items = a.items.concat(b.items);
                runs.splice(-2, 2, {items, mid: items.reduce((sum, one) => sum + one.y, 0) / items.length});
            }
        }
        for (const run of runs) run.items.forEach((it, i) => it.n.setAttribute("y", (run.mid + (i - (run.items.length - 1) / 2) * gap).toFixed(1)));
    }
}

function renderRoom(ui, container) {
    const lab = ui.lab, d = disposer(), uid = `itlr${++uidSeq}`, ctx = {lab, uid, stubs: false};
    const saved = ui.state && (ui.state.room || (ui.state.room = {}));
    let mode = saved?.face || (container.clientWidth >= 1500 ? "both" : "front");
    let sig = "", cableIds = null, size = {x: 0, y: 0, w: 3000, h: 2300}, rebuildTimer = 0, alive = true;

    const svg = s("svg", {class: "itl-rack-svg", tabindex: 0, role: "group", "aria-label": "Server otağı: rəflər, avadanlıq və kabellər. Böyütmək üçün + / −, sürüşdürmək üçün ox düymələri."});
    const world = s("g", {class: "itl-rack-world"});
    const overlay = s("g", {class: "itl-rack-overlay"});
    const rubber = s("path", {class: "itl-rack-rubber", d: ""});
    svg.append(K.defs(uid), world);
    const stage = h("div", {class: "itl-rack-stage"}, svg);
    const tip = h("div", {class: "itl-rack-tip", role: "tooltip", hidden: true});
    const bar = h("div", {class: "itl-rack-bar", role: "toolbar", "aria-label": "Server otağı alətləri"});
    const tool = h("div", {class: "itl-rack-tool", "aria-live": "polite"});
    const root = h("div", {class: "itl-rack-view"}, bar, stage, tip);
    container.append(root);
    const pop = createPopover(root);
    const view = {ui, svg, overlay, scene: {anchors: new Map(), devNodes: new Map(), elevs: {}}, zoom: null, rebuildSoon, onPlace: () => { actions.refresh(); }};
    const zoom = view.zoom = createZoom(svg, world, () => size, k => spreadCallouts(svg, k));
    const dnd = createDnd(view);
    const hud = createHud(ui, stage, {onToggle: () => { if (zoom.state.fitted) zoom.fit(); }, focus: w => { if (w.dev) { ui.select?.(w.dev); focus(w.dev); } }});
    const actions = actionBar(ui, stage, {placing: () => dnd.placing(), endPlace: () => dnd.endPlace(), beginPlace: src => dnd.beginPlace(src), toBench: id => dnd.toBench(id), focus});

    // ── alətlər zolağı ──
    let paletteOpen = false;
    const palette = h("div", {class: "itl-rack-palettewrap", hidden: true});
    function paintBar() {
        clear(bar);
        const faces = h("div", {class: "itl-rack-seg", role: "group", "aria-label": "Rəfin hansı tərəfi"});
        for (const [key, label] of [["front", "Ön"], ["rear", "Arxa"], ["both", "Hər ikisi"]]) faces.append(chip(label, mode === key, () => setFace(key)));
        const gaps = Object.keys(lab.world.racks).some(r => (lab.physical?.thermal(r).gaps || 0) > 0);
        const blanks = Object.values(lab.world.racks).some(r => r.blanks?.length);
        bar.append(faces,
            h("div", {class: "itl-rack-seg", role: "group", "aria-label": "Miqyas"},
                chip("−", false, () => zoom.zoomBy(0.8), {plain: true, aria: "Kiçilt"}), chip("+", false, () => zoom.zoomBy(1.25), {plain: true, aria: "Böyüt"}),
                chip("Sığdır", false, () => zoom.fit(), {plain: true, title: "Bütün otağı ekrana sığdır (0)"})),
            gaps || !blanks
                ? chip("Boşluqları bağla", false, () => { let n = 0; for (const r of Object.keys(lab.world.racks)) n += lab.physical.fillBlanks(r); ui.toast?.(n ? `${n} boş panel taxıldı.` : "Bağlanacaq boşluq yoxdur.", n ? "ok" : ""); },
                    {plain: true, disabled: !gaps, title: "Cihazlar arasındakı açıq vahidlərə boş panel taxır — isti hava önə qayıtmır"})
                : chip("Boş panelləri çıxar", false, () => { for (const r of Object.values(lab.world.racks)) for (const u of [...(r.blanks || [])]) lab.physical.setBlank(r.id, u, false); }, {plain: true}),
            h("button", {type: "button", class: ["itl-rack-chip", paletteOpen && "is-on"], "aria-expanded": String(paletteOpen), onClick: () => { paletteOpen = !paletteOpen; paintBar(); }}, "Kabel və modullar"),
            tool);
        palette.hidden = !paletteOpen;
        if (paletteOpen) { clear(palette); palette.append(cablePalette(ui)); }
        paintTool();
    }
    function paintTool() {
        clear(tool);
        const c = ui.cable;
        if (!c) return;
        if (c.type) {
            const st = K.cableStyle(lab, c.type);
            tool.append(h("span", {class: "itl-rack-swatch", vars: {"--c": st.color === "#101215" || st.color === "#1a1d21" ? "#59626e" : st.color}}),
                h("strong", null, `${CABLE_SHORT[c.type] || c.type}${c.sfp ? ` + ${SFP_SHORT[c.sfp] || c.sfp}` : ""}`),
                h("span", {class: "itl-rack-note"}, c.from ? `${lab.dev(c.from.dev)?.name || ""} ${c.from.port} → ikinci portu seçin` : "birinci portu seçin"),
                chip("Ləğv", false, () => c.cancel(), {plain: true, title: "Esc"}));
        } else if (c.sfp) {
            tool.append(h("strong", null, `Modul: ${SFP_SHORT[c.sfp] || c.sfp}`), h("span", {class: "itl-rack-note"}, "boş SFP yuvasına klikləyin"), chip("Ləğv", false, () => c.cancel(), {plain: true}));
        }
        svg.dataset.cable = c.type || (c.sfp ? "sfp" : "");
        for (const m of ["rj45", "console", "usb", "sfp", "sfpp", "power", "powerout", "fxo", "fxs"]) delete svg.dataset[`fit${m}`];
        const ends = c.type ? lab.cables[c.type]?.ends || [] : c.sfp ? ["sfp", "sfp+"] : [];
        for (const m of ends) svg.dataset[`fit${m.replace("+", "p").replace("-", "")}`] = "1";
        if (c.type && ends.includes("rj45")) svg.dataset.fitsfp = svg.dataset.fitsfpp = "1";      // mis modul taxılmış yuva
        for (const n of svg.querySelectorAll(".itl-rack-port[data-armed]")) n.removeAttribute("data-armed");
        if (c.from) for (const n of portNodes(c.from.dev, c.from.port)) n.setAttribute("data-armed", "1");
        if (!c.from) rubber.setAttribute("d", "");
    }
    root.insertBefore(palette, stage);

    // ── səhnə ──
    const portNodes = (devId, portId) => [...svg.querySelectorAll(`.itl-rack-port[data-dev="${esc(devId)}"][data-port="${esc(portId)}"]`)];
    function build() {
        const w = lab.world, scene = view.scene = {anchors: new Map(), devNodes: new Map(), elevs: {}};
        clear(world);
        clear(overlay);
        const racks = Object.values(w.racks);
        const maxH = Math.max(2025, ...racks.map(rackHeight)), floorY = 120 + maxH;
        const parts = [], callouts = s("g", {class: "itl-rack-callouts"});
        let x = 110;
        for (const rack of racks) {
            for (const face of FACES[mode]) {
                const e = drawRack(ctx, rack, face, x, floorY - rackHeight(rack), scene);
                scene.elevs[e.id] = e;
                parts.push(e.node);
                x += RACK.W + (FACES[mode].length > 1 && face === "front" ? 70 : 150);
            }
        }
        const devs = Object.values(w.devices).filter(dv => dv.kind !== "vm" && !(dv.place?.rack && w.racks[dv.place.rack] && Number.isInteger(dv.place.u)));
        const benchDevs = devs.filter(dv => lab.model(dv)?.rack), officeDevs = devs.filter(dv => !lab.model(dv)?.rack);
        const bench = drawBench(ctx, benchDevs, mode === "rear" ? "rear" : "front", x, floorY, scene);
        scene.elevs.bench = bench;
        x += bench.w + 120;
        const office = drawOffice(ctx, officeDevs, x, floorY, scene);
        scene.elevs.office = office;
        x += office.w + 90;
        const longest = Math.max(0, ...Object.values(w.devices).filter(dv => dv.place?.rack).map(dv => (dv.name || "").length));
        size = {x: 0, y: 0, w: x, h: floorY + 170, labelPx: Math.min(110, longest ? longest * 7 + 8 : 0), right: () => (hud.isOpen() ? 274 : 0)};
        for (const [key, it] of scene.devNodes) {                    // uzaqdan oxunan adlar (rəf yanında)
            const e = scene.elevs[it.elev];
            if (!e?.rack || !(it.flush || mode === "rear") || !it.box) continue;
            const left = e.face === "front" || mode === "rear";  // «Arxa»da da kabelin hansı cihaza getdiyi bilinsin
            callouts.append(s("text", {class: "itl-rack-callout", "data-dev": it.dev.id, "data-y": it.box.y + it.box.h / 2, x: left ? e.x - 34 : e.x + e.w + 20, y: it.box.y + it.box.h / 2, "text-anchor": left ? "end" : "start", "dominant-baseline": "middle"}, it.dev.name));
            void key;
        }
        const cables = drawCables(ui, scene, cableIds);
        cableIds = cables.ids;
        overlay.append(rubber);
        world.append(drawRoomShell(ctx, size.w, floorY, size.h), ...parts, bench.node, office.node, callouts, cables.node, overlay);
        if (zoom.state.fitted) zoom.fit(); else zoom.apply();
        if (dnd.placing()) dnd.repaint();
        paintTool();
    }
    function applyAll() {
        const sel = ui.selected?.() || null;
        for (const it of view.scene.devNodes.values()) {
            const dev = lab.dev(it.dev.id);
            if (!dev) continue;
            applyState(it.node, lab, dev, {selected: sel === dev.id});
            const on = sel === dev.id;
            if (it.node.hasAttribute("data-sel") !== on) { if (on) it.node.setAttribute("data-sel", "1"); else it.node.removeAttribute("data-sel"); }
        }
        for (const n of svg.querySelectorAll(".itl-rack-callout")) n.classList.toggle("is-sel", n.getAttribute("data-dev") === sel);
    }
    function refresh() {
        if (!alive) return;
        const next = signature(lab, mode);
        if (next !== sig && !dnd.active()) { sig = next; build(); paintBar(); }
        applyAll();
        hud.refresh();
        actions.refresh();
    }
    function rebuildSoon() {
        if (rebuildTimer) return;
        rebuildTimer = setTimeout(() => { rebuildTimer = 0; refresh(); }, 0);
    }
    function setFace(next) {
        if (!FACES[next] || next === mode) return;
        mode = next;
        if (saved) saved.face = mode;
        zoom.state.fitted = true;
        ui.touch?.();
        refresh();
        paintBar();
    }
    function focus(devId) {
        const it = [...view.scene.devNodes.values()].find(v => v.dev.id === devId && v.box);
        if (!it) {                                                    // cihaz o biri üzdədir
            const dev = lab.dev(devId);
            if (dev?.place?.rack && mode !== "both") { setFace(mode === "front" ? "rear" : "front"); return focus(devId); }
            return;
        }
        const e = view.scene.elevs[it.elev];
        if (e?.rack) zoom.focus(e.x, it.box.y - 140, e.w, it.box.h + 280, 0.05);
        else zoom.focus(it.box.x, it.box.y, it.box.w, it.box.h, 0.5);
    }

    // ── kabel və port əməliyyatları ──
    const pull = linkId => pullCable(svg, linkId, () => (ui.cable?.unplug ? ui.cable.unplug(linkId) : lab.disconnect(linkId)));
    function openCable(linkId, x, y) {
        const r = stage.getBoundingClientRect();
        pop.open(x ?? r.left + r.width / 2, y ?? r.top + 80, cablePanel(ui, linkId, () => pop.close(), pull), "Kabel");
    }
    function onPort(node, ev) {
        const devId = node.getAttribute("data-dev"), portId = node.getAttribute("data-port");
        if (ui.cable?.type || ui.cable?.sfp) { ui.cable.click(devId, portId); return; }
        ui.select?.(devId);
        const r = node.getBoundingClientRect();
        pop.open(ev.clientX || r.right, ev.clientY || r.bottom, portPanel(ui, devId, portId, {close: () => pop.close(), pull, openCable: id => openCable(id, r.right, r.bottom)}), "Port");
    }
    /** Göstəricinin altındakı port (kabel üstündən keçsə belə): port kabeldən üstündür. */
    function portUnder(ev) {
        if (!ev || !ev.clientX || !svg.ownerDocument.elementsFromPoint) return null;
        for (const el of svg.ownerDocument.elementsFromPoint(ev.clientX, ev.clientY)) {
            const port = el.closest?.(".itl-rack-port");
            if (port && svg.contains(port)) return port;
        }
        return null;
    }
    /** Əldə kabel/modul var, amma klik portun yanına düşüb (uzaqdan port 4–5 px-dir): topologiyadakı port seçicisi açılır. */
    async function cableToDevice(devId, node, ev) {
        const r = node.getBoundingClientRect();
        const port = await ui.actions.choosePort(devId, (ev.clientX || r.right) + 12, (ev.clientY || r.top) + 8);
        if (port && alive) ui.cable.click(devId, port);
    }
    function activate(target, ev, viaKey) {
        const port = target.closest(".itl-rack-port") || (target.closest(".itl-rack-cable") && !viaKey ? portUnder(ev) : null);
        if (port) return onPort(port, ev);
        const devNode = target.closest(".itl-rack-dev");
        const act = target.closest("[data-act]");
        if (act && devNode) { lab.physical?.press(devNode.getAttribute("data-dev")); ui.flag?.("power-button"); return; }
        const cable = target.closest(".itl-rack-cable");
        if (cable) {
            const id = cable.getAttribute("data-link");
            if (ui.tool === "delete") return pull(id);
            const r = cable.getBoundingClientRect();
            return openCable(id, ev.clientX || r.left + r.width / 2, ev.clientY || r.top + r.height / 2);
        }
        if (devNode) {
            const id = devNode.getAttribute("data-dev");
            ui.select?.(id);
            if ((ui.cable?.type || ui.cable?.sfp) && ui.actions?.choosePort) return void cableToDevice(id, devNode, ev);
            if (viaKey && ev.key === "Enter") ui.openDevice?.(id, "physical");
            return;
        }
        if (!viaKey) ui.select?.(null);
    }
    d.on(svg, "click", ev => { if (!dnd.justDragged() && !zoom.wasPan() && !ev.target.closest("[data-slot]")) activate(ev.target, ev, false); });
    d.on(svg, "dblclick", ev => {
        const devNode = ev.target.closest(".itl-rack-dev");
        if (devNode && !ev.target.closest(".itl-rack-port, [data-act]")) ui.openDevice?.(devNode.getAttribute("data-dev"), "physical");
    });
    d.on(svg, "keydown", ev => {
        if (ev.target === svg) return;
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); activate(ev.target, ev, true); }
        else if ((ev.key === "Delete" || ev.key === "Backspace") && ev.target.closest(".itl-rack-cable")) { ev.preventDefault(); pull(ev.target.closest(".itl-rack-cable").getAttribute("data-link")); }
    });
    d.on(root, "keydown", ev => {
        if (ev.key === "Escape" && !ev.defaultPrevented && (ui.cable?.type || ui.cable?.sfp || ui.cable?.from)) { ui.cable.cancel(); ev.preventDefault(); ev.stopPropagation(); }
    });
    // üzərinə gələndə: port məlumatı, kabelin hər iki ucunun işıqlanması, «rezin» xətt
    let hot = null, moveRaf = 0, lastMove = null;
    function onMove() {
        moveRaf = 0;
        const ev = lastMove;
        if (!ev || !alive) return;
        const c = ui.cable;
        if (c?.from && c.type) {
            const a = view.scene.anchors.get(`${c.from.dev}:${c.from.port}`);
            if (a) {
                const p = zoom.toScene(ev.clientX, ev.clientY), sag = 30 + Math.abs(p.x - a.x) * 0.12;
                rubber.setAttribute("d", `M${a.x} ${a.y}C${a.x} ${a.y + sag} ${p.x} ${p.y + sag} ${p.x} ${p.y}`);
                rubber.setAttribute("stroke", K.cableStyle(lab, c.type).edge || K.cableStyle(lab, c.type).color);
            }
        }
        const overCable = ev.target.closest?.(".itl-rack-cable");
        const port = ev.target.closest?.(".itl-rack-port") || (overCable ? portUnder(ev) : null), cable = port ? null : overCable;
        const key = port ? `p:${port.getAttribute("data-dev")}:${port.getAttribute("data-port")}` : cable ? `c:${cable.getAttribute("data-link")}` : null;
        if (key !== hot) {
            hot = key;
            for (const n of svg.querySelectorAll("[data-hl]")) n.removeAttribute("data-hl");
            const linkId = cable?.getAttribute("data-link") || port?.getAttribute("data-link");
            if (linkId) for (const n of svg.querySelectorAll(`[data-link="${esc(linkId)}"]`)) n.setAttribute("data-hl", "1");
            tip.hidden = !port;
            if (port) {
                const dev = lab.dev(port.getAttribute("data-dev")), p = dev?.ports.find(q => q.id === port.getAttribute("data-port"));
                clear(tip);
                if (p) {
                    const info = describePort(lab, dev, p);
                    const why = ui.cable?.type && !p.link ? ui.cable.problem?.(dev.id, p.id) : null;
                    tip.append(h("strong", null, info.title), ...info.lines.map(l => h("span", null, l)));
                    if (why) tip.append(h("span", {class: "is-bad"}, why));
                }
            }
        }
        if (!tip.hidden) {
            const r = root.getBoundingClientRect();
            tip.style.left = `${Math.min(ev.clientX - r.left + 14, r.width - 250)}px`;
            tip.style.top = `${Math.min(ev.clientY - r.top + 16, r.height - 120)}px`;
        }
    }
    d.on(svg, "pointermove", ev => { lastMove = ev; if (!moveRaf) moveRaf = requestAnimationFrame(onMove); });
    d.on(svg, "pointerleave", () => { tip.hidden = true; hot = null; for (const n of svg.querySelectorAll("[data-hl]")) n.removeAttribute("data-hl"); });

    d.add(ui.on ? ui.on("cable", () => { paintBar(); }) : ui.cable?.subscribe?.(() => paintBar()));
    d.add(ui.on?.("select", id => {
        applyAll();
        actions.refresh();
        for (const n of svg.querySelectorAll('.itl-rack-port[tabindex="0"]')) n.setAttribute("tabindex", "-1");
        if (id) for (const n of svg.querySelectorAll(`.itl-rack-port[data-dev="${esc(id)}"]`)) n.setAttribute("tabindex", "0");
    }));
    const timer = setInterval(() => { if (alive && root.isConnected) { applyAll(); hud.refresh(); } }, 1000);   // batareya / temperatur
    timer.unref?.();                                                 // node (testlər): taymer prosesi saxlamasın
    ui.room = {beginPlace: src => dnd.beginPlace(src), focus, setFace, fit: () => zoom.fit(), mode: () => mode};
    paintBar();
    refresh();
    requestAnimationFrame(() => { if (alive) zoom.fit(); });
    return {
        refresh,
        dispose() {
            alive = false;
            clearInterval(timer);
            clearTimeout(rebuildTimer);
            pop.close();
            dnd.dispose();
            zoom.dispose();
            hud.dispose();
            d.dispose();
            if (ui.room?.focus === focus) ui.room = null;
            root.remove();
        },
    };
}

export function installUi(ui) {
    ui.registerView({id: "room", title: "Server otağı", order: 10, render: container => renderRoom(ui, container)});
    ui.registerDeviceTab({id: "physical", title: "Fiziki", order: 10, match: dev => dev.kind !== "vm",
        render: (container, dev) => renderPhysicalTab(ui, container, dev)});
}
