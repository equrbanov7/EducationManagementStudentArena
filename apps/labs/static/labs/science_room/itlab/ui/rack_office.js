// İT laboratoriyası — «İş yerləri / ofis» zonası: rəfə qoyulmayan cihazlar (kompüter, noutbuk, telefon,
// Wi-Fi nöqtəsi, printer, masaüstü kommutator, provayder və şəhər telefon xətti qutuları) detallı rəsmlərlə.
// Hər cihazın portları onun altındakı «port lövhəsi»ndədir (arxa portlara əl çatsın deyə).
import {s} from "./dom.js";
import * as K from "./faceplate_parts.js";
import {portNode} from "./faceplate.js";

const CEIL = new Set(["ap"]);
const WALL = new Set(["isp", "pstn", "wallport"]);
const SLOT = 330;

const screen = (x, y, w, h) => s("rect", {class: "itl-rack-screen", "data-led": "screen", "data-s": "off", x, y, width: w, height: h, rx: 3});

const GLYPH = {
    pc(uid) {
        const g = s("g");
        g.append(s("rect", {x: -150, y: -210, width: 190, height: 124, rx: 6, fill: "#16191d", stroke: "#3c434b", "stroke-width": 2}), screen(-143, -203, 176, 106),
            s("path", {d: "M-70 -86h30l6 62h-42z", fill: "#2b3138"}), s("rect", {x: -98, y: -26, width: 86, height: 8, rx: 3, fill: "#3c434b"}),
            s("rect", {x: 62, y: -196, width: 78, height: 178, rx: 5, fill: K.paint(uid, "black"), stroke: "#3c434b", "stroke-width": 1.5}),
            K.vent(uid, 70, -120, 62, 90, "hex"), s("rect", {x: 70, y: -186, width: 62, height: 14, rx: 2, fill: "#0a0c0e"}),
            s("circle", {class: "itl-rack-led", "data-led": "pwr", "data-s": "off", cx: 101, cy: -150, r: 4.5}),
            s("rect", {x: -128, y: -12, width: 120, height: 9, rx: 3, fill: "#22262b", stroke: "#3c434b", "stroke-width": 1}));
        return {node: g, h: 214};
    },
    laptop() {
        const g = s("g");
        g.append(s("rect", {x: -96, y: -128, width: 192, height: 118, rx: 6, fill: "#22262b", stroke: "#4a525b", "stroke-width": 2}), screen(-88, -120, 176, 100),
            s("path", {d: "M-112 -10h224l-10 8h-204z", fill: "#8b97a6", stroke: "#3c434b", "stroke-width": 1}),
            s("circle", {class: "itl-rack-led", "data-led": "pwr", "data-s": "off", cx: 96, cy: -6, r: 2.2}));
        return {node: g, h: 132};
    },
    phone() {
        const g = s("g");
        g.append(s("path", {d: "M-58 -14l14 -76h96l14 76z", fill: "#22262b", stroke: "#4a525b", "stroke-width": 2}),
            s("rect", {x: -84, y: -92, width: 30, height: 84, rx: 12, fill: "#16191d", stroke: "#4a525b", "stroke-width": 2}),
            screen(-22, -82, 62, 26));
        for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) g.append(s("rect", {x: -16 + c * 18, y: -50 + r * 9, width: 13, height: 6, rx: 1.5, fill: "#3c434b"}));
        g.append(s("circle", {class: "itl-rack-led", "data-led": "pwr", "data-s": "off", cx: 46, cy: -48, r: 3}));
        return {node: g, h: 96};
    },
    printer(uid) {
        const g = s("g");
        g.append(s("path", {d: "M-70 -150h140l-10 44h-120z", fill: "#eef1f4", stroke: "#8b97a6", "stroke-width": 1.5}),
            s("rect", {x: -104, y: -110, width: 208, height: 96, rx: 8, fill: "#d5dae0", stroke: "#6d7680", "stroke-width": 2}),
            s("rect", {x: -84, y: -52, width: 168, height: 10, rx: 3, fill: "#22262b"}), s("rect", {x: -74, y: -46, width: 148, height: 26, fill: "#f8f9fa", stroke: "#aab3bd", "stroke-width": 1}),
            s("rect", {x: 40, y: -100, width: 50, height: 26, rx: 3, fill: K.paint(uid, "lcd")}),
            s("circle", {class: "itl-rack-led", "data-led": "pwr", "data-s": "off", cx: -84, cy: -88, r: 4}));
        return {node: g, h: 154};
    },
    ap() {
        const g = s("g");
        g.append(s("rect", {x: -8, y: 0, width: 16, height: 26, fill: "#3c434b"}),
            s("ellipse", {cx: 0, cy: 46, rx: 92, ry: 24, fill: "#eef1f4", stroke: "#8b97a6", "stroke-width": 2}), s("ellipse", {cx: 0, cy: 42, rx: 60, ry: 12, fill: "#fff", "fill-opacity": 0.5}),
            s("circle", {class: "itl-rack-led", "data-led": "pwr", "data-s": "off", cx: 0, cy: 58, r: 4}));
        const arcs = s("g", {class: "itl-rack-wifi", "data-led": "wifi", "data-s": "off"});
        for (const r of [34, 58, 82]) arcs.append(s("path", {d: `M${-r * 0.8} ${80 + r * 0.5}a${r} ${r} 0 0 0 ${r * 1.6} 0`, fill: "none", "stroke-width": 5, "stroke-linecap": "round"}));
        g.append(arcs);
        return {node: g, h: 170, hang: true};
    },
    cloud(uid, dev) {
        const isp = dev.kind === "isp";
        const g = s("g");
        g.append(s("rect", {x: -120, y: -200, width: 240, height: 190, rx: 10, fill: K.paint(uid, "steel"), stroke: "#07090b", "stroke-width": 2}),
            s("rect", {x: -120, y: -200, width: 240, height: 190, rx: 10, fill: K.paint(uid, "brush")}),
            s("rect", {x: -106, y: -188, width: 212, height: 34, rx: 4, fill: isp ? "#17456e" : "#5a3d17"}),
            K.text(0, -164, isp ? "PROVAYDER · İNTERNET" : "ŞƏHƏR TELEFON XƏTTİ", {size: 15, bold: true, fill: "#fff"}),
            s("path", {d: isp ? "M-46 -84a26 26 0 0 1 8 -50a36 36 0 0 1 68 -6a28 28 0 0 1 16 56z" : "M-44 -128c0 -20 88 -20 88 0v14h-24v-12h-40v12h-24zM-34 -106h68l10 34h-88z",
                fill: isp ? "#9fd0ff" : "#f0c98a", "fill-opacity": 0.9}),
            s("circle", {class: "itl-rack-led", "data-led": "pwr", "data-s": "off", cx: 96, cy: -34, r: 5}));
        return {node: g, h: 204, wall: true};
    },
    wallport() {
        const g = s("g");
        g.append(s("rect", {x: -44, y: -100, width: 88, height: 88, rx: 8, fill: "#eef1f4", stroke: "#8b97a6", "stroke-width": 2}),
            s("circle", {cx: 0, cy: -90, r: 3, fill: "#aab3bd"}), s("circle", {cx: 0, cy: -22, r: 3, fill: "#aab3bd"}));
        return {node: g, h: 104, wall: true};
    },
    deskswitch(uid, dev, ctx, reg) {
        const g = s("g");
        const ports = dev.ports.filter(p => (p.face || "front") === "front" && p.media === "rj45");
        const w = Math.max(200, ports.length * 22 + 70);
        g.append(s("rect", {x: -w / 2, y: -52, width: w, height: 46, rx: 5, fill: K.paint(uid, "steel"), stroke: "#07090b", "stroke-width": 1.5}),
            s("rect", {x: -w / 2, y: -52, width: w, height: 46, rx: 5, fill: K.paint(uid, "brush")}),
            s("rect", {x: -w / 2 + 14, y: -6, width: 22, height: 6, fill: "#0b0d0f"}), s("rect", {x: w / 2 - 36, y: -6, width: 22, height: 6, fill: "#0b0d0f"}),
            K.led(-w / 2 + 14, -38, "pwr", {r: 2.4}), K.text(-w / 2 + 20, -35.5, "PWR", {size: 5, anchor: "start", fill: "#93a0ad"}),
            K.text(-w / 2 + 10, -14, ctx.lab.model(dev)?.line || dev.model, {size: 7.5, anchor: "start", bold: true, fill: "#e4eaf0"}));
        const inner = s("g", {transform: `translate(${-w / 2 + 62} -29) scale(1.45)`});
        ports.forEach((p, i) => {
            inner.append(portNode(ctx, dev, p, i * 15 + 7, 0).node, K.text(i * 15 + 7, 11.5, String(i + 1), {size: 3, fill: "#9aa5b1"}));
            reg(p.id, -w / 2 + 62 + (i * 15 + 7) * 1.45, -29);
        });
        g.append(inner);
        return {node: g, h: 56, own: new Set(ports.map(p => p.id))};
    },
    box(uid, dev, ctx) {
        const g = s("g");
        g.append(s("rect", {x: -90, y: -110, width: 180, height: 104, rx: 8, fill: K.paint(uid, "black"), stroke: "#3c434b", "stroke-width": 2}),
            K.text(0, -52, ctx.lab.model(dev)?.line || dev.kind, {size: 16, bold: true, fill: "#c5ced8"}),
            s("circle", {class: "itl-rack-led", "data-led": "pwr", "data-s": "off", cx: 70, cy: -92, r: 4}));
        return {node: g, h: 114};
    },
};

function glyphFor(dev) {
    if (GLYPH[dev.kind]) return GLYPH[dev.kind];
    if (dev.kind === "isp" || dev.kind === "pstn") return GLYPH.cloud;
    if (dev.kind === "switch" || dev.kind === "router") return GLYPH.deskswitch;
    return GLYPH.box;
}

/** Bir cihazın plitəsi: rəsm + ad lenti + port lövhəsi. (cx, baseY) — rəsmin oturduğu nöqtə. */
function tile(ctx, dev, cx, baseY, scene, kind) {
    const uid = ctx.uid;
    const node = s("g", {class: ["itl-rack-dev", "itl-rack-dev--office", `itl-rack-dev--${dev.kind}`], "data-dev": dev.id, tabindex: 0, role: "button",
        "aria-label": `${dev.name} (${ctx.lab.model(dev)?.title || dev.model})`, transform: `translate(${cx} ${baseY})`});
    const anchors = {};
    const reg = (pid, x, y) => { anchors[pid] = {x, y}; };
    const gl = glyphFor(dev)(uid, dev, ctx, reg);
    const hang = !!gl.hang;
    // port lövhəsi: asılan cihazda rəsmin altında, qalanlarında masanın önündə
    const ports = dev.ports.filter(p => p.media !== "wifi" && !(p.media === "power" && !p.link) && !gl.own?.has(p.id));
    const pitch = 30, bw = Math.max(64, ports.length * pitch + 16), by = hang ? gl.h + 14 : 34;
    const bar = s("g", {class: "itl-rack-portbar"});
    if (ports.length) {
        bar.append(s("rect", {x: -bw / 2, y: by, width: bw, height: 50, rx: 6, fill: "#12161b", stroke: "#3a4049", "stroke-width": 1.2}),
            s("path", {d: `M0 ${by}v${hang ? -14 : -28}`, stroke: "#3a4049", "stroke-width": 3}));
        const inner = s("g", {transform: `translate(${-(ports.length - 1) * pitch / 2} ${by + 20}) scale(1.5)`});
        ports.forEach((p, i) => {
            const k = p.media === "power" ? 0.5 : 1;
            inner.append(portNode(ctx, dev, p, i * pitch / 1.5, 0, {k}).node, K.text(i * pitch / 1.5, 14.6, p.id, {size: 3.4, fill: "#9aa5b1"}));
            reg(p.id, -(ports.length - 1) * pitch / 2 + i * pitch, by + 20);
        });
        bar.append(inner);
    }
    const top = hang ? -6 : -gl.h - 8, bottom = by + (ports.length ? 56 : 0);
    const label = K.tape(0, 0, dev.name, {size: 13});
    const lw = Number(label.firstChild.getAttribute("width"));
    label.setAttribute("transform", `translate(${-lw / 2} ${hang ? gl.h - 16 : 6})`);
    label.setAttribute("data-name", "1");
    node.append(s("rect", {class: "itl-rack-tilebg", x: -SLOT / 2 + 12, y: top, width: SLOT - 24, height: bottom - top + 6, rx: 12}), gl.node, bar, label,
        s("rect", {class: "itl-rack-face__sel", x: -SLOT / 2 + 10, y: top - 2, width: SLOT - 20, height: bottom - top + 10, rx: 14, "pointer-events": "none"}));
    scene.devNodes.set(`${dev.id}@office`, {node, dev, elev: "office", box: {x: cx - SLOT / 2, y: baseY + top, w: SLOT, h: bottom - top}});
    for (const [pid, a] of Object.entries(anchors)) {
        scene.anchors.set(`${dev.id}:${pid}`, {x: cx + a.x, y: baseY + a.y, by: baseY + bottom + 8, elev: "office", kind, tray: hang ? "ceil" : "floor"});
    }
}

/** Ofis zonası. → {node, x, w, laneL, laneR} */
export function drawOffice(ctx, devs, x, floorY, scene) {
    const uid = ctx.uid;
    const ceil = devs.filter(d => CEIL.has(d.kind)), wall = devs.filter(d => WALL.has(d.kind)), desk = devs.filter(d => !CEIL.has(d.kind) && !WALL.has(d.kind));
    const perRow = Math.max(3, Math.ceil(desk.length / 2));
    const rows = [desk.slice(0, perRow), desk.slice(perRow)];
    const cols = Math.max(3, ceil.length, wall.length, rows[0].length, rows[1].length);
    const W = cols * SLOT + 80;
    const g = s("g", {class: "itl-rack-office"});
    g.append(s("rect", {x, y: 96, width: W, height: floorY - 101, rx: 6, fill: "#ffffff", "fill-opacity": 0.05, stroke: "#ffffff", "stroke-opacity": 0.16, "stroke-width": 2, "stroke-dasharray": "14 10"}),
        s("text", {class: "itl-rack-txt itl-rack-caption", x: x + W / 2, y: floorY + 92, "font-size": 60, "text-anchor": "middle"}, "İş yerləri / ofis"));
    const deskY = [floorY - 560, floorY - 1210];
    rows.forEach((row, r) => {
        if (!row.length && r > 0) return;
        const y = deskY[r], w = Math.max(row.length, r === 0 ? cols : 1) * SLOT;
        g.append(s("rect", {x: x + 30, y, width: w + 20, height: 22, rx: 5, fill: K.paint(uid, "wood"), stroke: "#221a14", "stroke-width": 1.5}),
            s("rect", {x: x + 52, y: y + 22, width: 20, height: r === 0 ? 538 : 120, fill: "#2a3038"}), s("rect", {x: x + w + 8, y: y + 22, width: 20, height: r === 0 ? 538 : 120, fill: "#2a3038"}));
        if (r > 0) g.append(s("rect", {x: x + 30, y: y + 142, width: w + 20, height: 8, fill: "#1b2027"}));
    });
    const front = s("g");
    g.append(front);
    const put = (dev, i, baseY, kind) => {
        const before = scene.devNodes.size;
        tile(ctx, dev, x + 40 + SLOT / 2 + i * SLOT, baseY, scene, kind);
        if (scene.devNodes.size > before) front.append(scene.devNodes.get(`${dev.id}@office`).node);
    };
    ceil.forEach((d, i) => put(d, i, 150, "office"));
    wall.forEach((d, i) => put(d, i, 600, "office"));
    rows.forEach((row, r) => row.forEach((d, i) => put(d, i, deskY[r], "office")));
    if (!devs.length) {
        g.append(s("text", {class: "itl-rack-txt itl-rack-caption itl-rack-caption--sub", x: x + W / 2, y: floorY - 660, "font-size": 40, "text-anchor": "middle"},
            "kompüter, telefon,", s("tspan", {x: x + W / 2, dy: "1.3em"}, "Wi-Fi nöqtəsi bura düşür")));
    }
    return {id: "office", node: g, x, w: W, top: 96, floorY, laneL: x + 16, laneR: x + W - 16};
}
