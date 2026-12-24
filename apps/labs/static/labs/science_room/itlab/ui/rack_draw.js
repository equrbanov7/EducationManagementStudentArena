// İT laboratoriyası — 42U rəfin çəkilməsi (ön / arxa görünüş) və quraşdırılmamış avadanlıq üçün stend.
// Hər funksiya {node, …həndəsə} qaytarır; port lövbərləri (kabel ucları) səhnə koordinatlarında `anchors`
// xəritəsinə yazılır: "dev:port" → {x, y, by /*cihazın alt kənarı*/, elev, kind}.
import {s} from "./dom.js";
import * as K from "./faceplate_parts.js";
import {drawFaceplate, portNode} from "./faceplate.js";
import {drawVerticalPdu} from "./faceplate_rear.js";

export const RACK = {W: 720, TOP: 74, BOTTOM: 84, DEV_X: (720 - K.FACE_W) / 2, RAIL: 16, PDU_W: 50};
export const rackHeight = rack => RACK.TOP + rack.units * K.U + RACK.BOTTOM;

function devAttrs(dev, extra) {
    return {class: ["itl-rack-dev", extra], "data-dev": dev.id, tabindex: 0, role: "button", "aria-label": `${dev.name} (${dev.model})`};
}

function register(scene, dev, anchors, ox, oy, by, elev, kind) {
    for (const [pid, a] of Object.entries(anchors)) {
        scene.anchors.set(`${dev.id}:${pid}`, {x: ox + a.x, y: oy + a.y, by, elev, kind});
    }
}

function shortOf(lab, dev) { return lab.model(dev)?.rack?.depth === "short"; }
function heightOf(lab, dev) { return Math.max(1, lab.model(dev)?.rack?.u || 1); }

/**
 * Rəfin bir görünüşü. scene = {anchors: Map, devNodes: Map}; (x, y) — rəfin sol üst küncü (səhnədə).
 * → {id, node, rack, face, x, y, w, h, top, units, yOf(u,h), uAt(y), laneL, laneR, floorY}
 */
export function drawRack(ctx, rack, face, x, y, scene, opts = {}) {
    const lab = ctx.lab, uid = ctx.uid, U = K.U, H = rackHeight(rack), inner = rack.units * U;
    const top = RACK.TOP, id = `${rack.id}:${face}`;
    const g = s("g", {class: ["itl-rack-rack", `itl-rack-rack--${face}`], "data-rack": rack.id, "data-face": face, transform: `translate(${x} ${y})`});
    const yOf = (u, h = 1) => top + (rack.units - (u + h - 1)) * U;
    g.append(
        s("ellipse", {cx: RACK.W / 2, cy: H + 4, rx: RACK.W * 0.56, ry: 16, fill: "#000", "fill-opacity": 0.4}),
        s("rect", {x: 0, y: 0, width: RACK.W, height: H, rx: 5, fill: K.paint(uid, "frame"), stroke: "#07090b", "stroke-width": 1.4}),
        s("rect", {x: 14, y: top - 4, width: RACK.W - 28, height: inner + 8, rx: 2, fill: K.paint(uid, "cavity")}),
        K.vent(uid, 40, 14, RACK.W - 80, 20), s("rect", {x: 0, y: top - 14, width: RACK.W, height: 3, fill: "#000", "fill-opacity": 0.4}));
    // ad lövhəsi
    const title = `${rack.name} · ${face === "front" ? "ÖN" : "ARXA"}`;
    g.append(s("rect", {x: RACK.W / 2 - 110, y: 38, width: 220, height: 24, rx: 3, fill: "#e9edf1", stroke: "#00000060", "stroke-width": 0.6}),
        s("text", {class: "itl-rack-txt", x: RACK.W / 2, y: 55.5, "font-size": 15, "text-anchor": "middle", fill: "#12161a", "font-weight": 700}, title));
    // yan kanallar: öndə kabel daraqları, arxada qida/kabel nimçəsi
    for (const sx of [22, RACK.W - 22 - 78]) {
        if (face === "front") {
            g.append(s("rect", {x: sx + 30, y: top + 6, width: 18, height: inner - 12, rx: 3, fill: "#16191d", stroke: "#2b3138", "stroke-width": 0.8}));
            for (let u = 0; u < rack.units; u++) {
                g.append(s("rect", {x: sx + (sx < 100 ? 8 : 34), y: top + u * U + 18, width: 36, height: 6, rx: 3, fill: "#262b32", stroke: "#0c0e10", "stroke-width": 0.5}));
            }
        } else {
            g.append(s("rect", {x: sx + 6, y: top + 6, width: 66, height: inner - 12, rx: 2, fill: "#0e1114", stroke: "#22272e", "stroke-width": 0.8}));
        }
    }
    // dirəklər (rails) + U nömrələri
    for (const rx of [RACK.DEV_X, RACK.DEV_X + K.FACE_W - RACK.RAIL]) {
        g.append(s("g", {transform: `translate(${rx} ${top})`},
            s("rect", {x: 0, y: 0, width: RACK.RAIL, height: inner, fill: K.paint(uid, "rail")}),
            s("rect", {x: 0, y: 0, width: RACK.RAIL, height: inner, fill: K.paint(uid, "holes")})));
    }
    const nums = s("g", {class: "itl-rack-unums"});
    for (let u = 1; u <= rack.units; u++) {
        const ny = yOf(u) + U / 2 + 3;
        nums.append(s("text", {x: RACK.DEV_X - 5, y: ny, "font-size": 9.5, "text-anchor": "end"}, String(u)),
            s("text", {x: RACK.DEV_X + K.FACE_W + 5, y: ny, "font-size": 9.5, "text-anchor": "start"}, String(u)));
        if (u > 1) g.append(s("path", {d: `M${RACK.DEV_X + RACK.RAIL} ${yOf(u) + U}H${RACK.DEV_X + K.FACE_W - RACK.RAIL}`, stroke: "#ffffff", "stroke-opacity": 0.035, "stroke-width": 0.6}));
    }
    g.append(nums);
    // altlıq
    g.append(s("rect", {x: 0, y: H - RACK.BOTTOM + 8, width: RACK.W, height: RACK.BOTTOM - 26, fill: "#000", "fill-opacity": 0.28}),
        K.vent(uid, 60, H - RACK.BOTTOM + 22, RACK.W - 120, 22),
        s("rect", {x: 30, y: H - 16, width: 70, height: 16, rx: 3, fill: "#0b0d0f"}), s("rect", {x: RACK.W - 100, y: H - 16, width: 70, height: 16, rx: 3, fill: "#0b0d0f"}));
    // açıq qapı (kənardan görünən)
    if (face === "front" && opts.door !== false) {
        g.append(s("g", {class: "itl-rack-door"},
            s("rect", {x: -20, y: top - 30, width: 14, height: inner + 60, rx: 2, fill: "#1b2027", stroke: "#07090b", "stroke-width": 1}),
            s("rect", {x: -17, y: top - 20, width: 8, height: inner + 40, fill: K.paint(uid, "mesh")}),
            s("rect", {x: -8, y: top + 60, width: 8, height: 26, rx: 2, fill: "#59616b"}), s("rect", {x: -8, y: top + inner - 90, width: 8, height: 26, rx: 2, fill: "#59616b"})));
    }
    const elev = {id, node: g, rack, face, x, y, w: RACK.W, h: H, top: y + top, units: rack.units,
        yOf: (u, h) => y + yOf(u, h), uAt: py => rack.units - Math.floor((py - y - top) / U),
        devX: x + RACK.DEV_X, laneL: x + RACK.DEV_X - 14, laneR: x + RACK.DEV_X + K.FACE_W + 14, floorY: y + H};

    // cihazlar
    const devs = Object.values(lab.world.devices).filter(d => d.place?.rack === rack.id && Number.isInteger(d.place.u));
    const flush = [], recessed = [];
    for (const dev of devs) {
        if (dev.place.u < 1) continue;
        const side = dev.place.side === "rear" ? "rear" : "front";
        (!shortOf(lab, dev) || side === face ? flush : recessed).push(dev);
    }
    const covered = new Set();
    for (const dev of flush) for (let u = dev.place.u; u < dev.place.u + heightOf(lab, dev); u++) covered.add(u);
    const layer = s("g", {class: "itl-rack-devs"});
    g.append(layer);
    const place = (dev, isRecessed) => {
        const h = heightOf(lab, dev), dy = yOf(dev.place.u, h) + 0.4;
        const fp = drawFaceplate(ctx, dev, face, {units: h});
        const node = s("g", {...devAttrs(dev, isRecessed ? "itl-rack-dev--recessed" : ""), transform: `translate(${RACK.DEV_X} ${dy})`}, fp.node);
        if (isRecessed) node.append(s("rect", {class: "itl-rack-dev__shade", x: RACK.RAIL, y: 0, width: K.FACE_W - 2 * RACK.RAIL, height: fp.h, "pointer-events": "none"}));
        layer.append(node);
        scene.devNodes.set(`${dev.id}@${id}`, {node, dev, elev: id, flush: !isRecessed, box: {x: x + RACK.DEV_X, y: y + dy, w: fp.w, h: fp.h}});
        register(scene, dev, fp.anchors, x + RACK.DEV_X, y + dy, y + dy + fp.h, id, "rack");
    };
    for (const dev of recessed) {
        let hidden = false;
        for (let u = dev.place.u; u < dev.place.u + heightOf(lab, dev); u++) if (covered.has(u)) hidden = true;
        if (!hidden) place(dev, true);
    }
    for (const dev of flush) place(dev, false);
    // boş panellər
    if (face === "front") {
        for (const u of rack.blanks || []) {
            if (covered.has(u)) continue;
            const by = yOf(u) + 0.4;
            layer.append(s("g", {class: "itl-rack-blank", "data-blank": u, transform: `translate(${RACK.DEV_X} ${by})`},
                s("rect", {x: 0, y: 0, width: K.FACE_W, height: U - 0.8, rx: 1, fill: K.paint(uid, "black"), stroke: "#07090b", "stroke-width": 0.5}),
                s("rect", {x: 0, y: 0, width: K.FACE_W, height: U - 0.8, fill: K.paint(uid, "brush")}),
                K.screw(9.5, 6.6), K.screw(9.5, U - 7.4), K.screw(K.FACE_W - 9.5, 6.6), K.screw(K.FACE_W - 9.5, U - 7.4)));
        }
    }
    // şaquli 0U PDU-lar (yalnız arxa görünüşdə)
    if (face === "rear") {
        for (const dev of devs) {
            if (dev.place.u !== 0) continue;
            const ph = Math.min(inner - 160, 1500), px = dev.place.side === "right" ? RACK.W - 22 - 64 : 36, py = top + (inner - ph) / 2;
            const fp = drawVerticalPdu(ctx, dev, ph, portNode);
            const node = s("g", {...devAttrs(dev, "itl-rack-dev--vertical"), transform: `translate(${px} ${py})`}, fp.node);
            layer.append(node);
            scene.devNodes.set(`${dev.id}@${id}`, {node, dev, elev: id, box: {x: x + px, y: y + py, w: fp.w, h: fp.h}});
            register(scene, dev, fp.anchors, x + px, y + py, null, id, "side");
            for (const a of Object.keys(fp.anchors)) scene.anchors.get(`${dev.id}:${a}`).sideX = x + px + (dev.place.side === "right" ? -8 : RACK.PDU_W + 8);
        }
    }
    elev.slots = s("g", {class: "itl-rack-slots"});
    g.append(elev.slots);
    return elev;
}

/** Stend: rəfə hələ quraşdırılmamış (rəf tipli) avadanlıq masanın üstündə üst-üstə. */
export function drawBench(ctx, devs, face, x, floorY, scene) {
    const lab = ctx.lab, uid = ctx.uid, W = K.FACE_W + 90, tableY = floorY - 620;
    const g = s("g", {class: "itl-rack-bench", transform: `translate(${x} 0)`});
    g.append(s("rect", {x: 0, y: tableY, width: W, height: 26, rx: 4, fill: K.paint(uid, "wood"), stroke: "#221a14", "stroke-width": 1}),
        s("rect", {x: 26, y: tableY + 26, width: 22, height: 594, fill: "#2a3038"}), s("rect", {x: W - 48, y: tableY + 26, width: 22, height: 594, fill: "#2a3038"}),
        s("rect", {x: 26, y: tableY + 300, width: W - 52, height: 14, fill: "#222830"}),
        s("text", {class: "itl-rack-txt itl-rack-caption", x: W / 2, y: tableY + 110, "font-size": 60, "text-anchor": "middle"}, "Stend"),
        s("text", {class: "itl-rack-txt itl-rack-caption itl-rack-caption--sub", x: W / 2, y: tableY + 168, "font-size": 34, "text-anchor": "middle"}, "quraşdırılmamış avadanlıq"));
    let cy = tableY - 3;
    for (const dev of devs) {
        const h = heightOf(lab, dev);
        const fp = drawFaceplate(ctx, dev, face, {units: h});
        cy -= fp.h + 5;
        const node = s("g", {...devAttrs(dev, "itl-rack-dev--bench"), transform: `translate(45 ${cy})`},
            s("rect", {x: 2, y: fp.h, width: fp.w - 4, height: 5, fill: "#000", "fill-opacity": 0.45}), fp.node);
        g.append(node);
        scene.devNodes.set(`${dev.id}@bench`, {node, dev, elev: "bench", box: {x: x + 45, y: cy, w: fp.w, h: fp.h}});
        register(scene, dev, fp.anchors, x + 45, cy, cy + fp.h, "bench", "bench");
    }
    if (!devs.length) g.append(s("text", {class: "itl-rack-txt itl-rack-caption itl-rack-caption--sub", x: W / 2, y: tableY - 30, "font-size": 34, "text-anchor": "middle"}, "boşdur"));
    return {id: "bench", node: g, x, y: cy, w: W, h: floorY - cy, top: cy, tableY, floorY, laneL: x + 20, laneR: x + W - 20};
}

/** Otağın fonu: divar, döşəmə (qaldırılmış döşəmə plitələri), tavan kabel nimçəsi. */
export function drawRoomShell(ctx, W, floorY, H) {
    const uid = ctx.uid, M = 6000;                                  // kənarlara doğru uzanır ki, sürüşdürəndə boşluq görünməsin
    const g = s("g", {class: "itl-rack-shell"},
        s("rect", {x: -M, y: -M, width: W + 2 * M, height: floorY + M, fill: K.paint(uid, "wall")}),
        s("rect", {x: -M, y: floorY, width: W + 2 * M, height: H - floorY + M, fill: K.paint(uid, "floor")}),
        s("rect", {x: -M, y: floorY, width: W + 2 * M, height: H - floorY + M, fill: "#000", "fill-opacity": 0.25}),
        s("rect", {x: -M, y: floorY - 5, width: W + 2 * M, height: 10, fill: "#1b2530"}),
        // tavan nimçəsi (kabel kanalı)
        s("rect", {x: -M, y: 52, width: W + 2 * M, height: 22, fill: "#46566a", stroke: "#1b2530", "stroke-width": 1.5}),
        s("rect", {x: -M, y: 58, width: W + 2 * M, height: 10, fill: K.paint(uid, "vent"), "fill-opacity": 0.6}));
    return g;
}
