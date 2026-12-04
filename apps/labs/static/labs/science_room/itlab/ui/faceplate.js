// İT laboratoriyası — cihaz panellərinin generatoru: kataloqdakı port siyahısından ön panel çəkir.
// drawFaceplate(ctx, dev, face) → {node:<g>, w, h, anchors:{[portId]:{x,y}}}   (ctx = {lab, uid, stubs?})
// Arxa panel və şaquli (0U) PDU: faceplate_rear.js. Vəziyyət (LED, ekran mətni) faceplate_state.js-də yenilənir:
// burada yalnız [data-led] / [data-txt] / [data-act] / [data-bay] / [data-psu] işarələri qoyulur.
import {s} from "./dom.js";
import * as K from "./faceplate_parts.js";
import {drawRear} from "./faceplate_rear.js";

export const ACCENT = {router: "#e58a2b", switch: "#19a7b8", l3switch: "#3d7fe6", firewall: "#d84a3a", server: "#9aa5b1", nas: "#7a6fd6",
    pbx: "#3bb273", ups: "#d6b03a", pdu: "#6b7480", patchpanel: "#59616b", kvm: "#8b97a6"};
const CAGE = new Set(["sfp", "sfp+"]);
const MGMT_ROLES = new Set(["mgmt", "bmc", "console"]);

const shortId = id => {
    const m = /(\d+)$/.exec(id);
    return m ? m[1] : id;
};
const roleLabel = p => (p.role && !["usb", "psu", "pass", "outlet", "inlet", "serial", "line", "kvm", "uplink", "radio", "vnic"].includes(p.role) ? p.role.toUpperCase() : "");

/** Bir portun tam qovşağı: yuva + (varsa) taxılmış ucluq + LED-lər + klik sahəsi. → {node, w, h} */
export function portNode(ctx, dev, p, cx, cy, o = {}) {
    const lab = ctx.lab;
    const g = s("g", {class: "itl-rack-port", "data-dev": dev.id, "data-port": p.id, "data-media": p.media, tabindex: -1, role: "button",
        "aria-label": `${dev.name} — ${p.id}${p.role ? ` (${p.role})` : ""}`});
    let shape;
    if (CAGE.has(p.media)) shape = K.cage(ctx.uid, cx, cy, {sfp: p.sfp});
    else if (p.media === "rj45") shape = K.rj45(cx, cy, {flip: o.flip, tint: p.role === "bmc" || p.role === "mgmt" ? "#2c3a2f" : null, edge: p.poe ? "#c9a227" : null});
    else if (p.media === "console") shape = K.rj45(cx, cy, {flip: o.flip, tint: "#6fb8de", edge: "#a9d8f0"});
    else if (p.media === "fxo" || p.media === "fxs") shape = K.rj11(cx, cy, {tint: p.media === "fxo" ? "#3a2c2c" : "#2c3a2f"});
    else if (p.media === "power") shape = K.c14(cx, cy, o.k || 1);
    else if (p.media === "power-out") shape = K.c13(cx, cy, o.k || 1);
    else if (p.role === "vga") shape = K.vga(cx, cy);
    else shape = K.usbA(cx, cy);
    g.append(shape.node);
    if (shape.ledY !== undefined && o.leds !== false && p.role !== "pass") {
        g.append(K.led(cx - shape.ledDx, shape.ledY, `link:${p.id}`, {rect: [2.6, 1.5]}), K.led(cx + shape.ledDx, shape.ledY, `act:${p.id}`, {rect: [2.6, 1.5], cls: "itl-rack-led--act"}));
    }
    const link = p.link ? lab.world.links[p.link] : null;
    if (link) {
        const st = K.cableStyle(lab, link.cable);
        const copper = (lab.cables[link.cable]?.ends || []).includes("rj45");
        g.append(K.plug(cx, cy, p.media, st, {stub: !!ctx.stubs, dac: link.cable === "dac", copper}));
        g.setAttribute("data-link", link.id);
    }
    g.append(s("rect", {class: "itl-rack-port__ring", x: cx - shape.w / 2 - 1.2, y: cy - shape.h / 2 - 1.2, width: shape.w + 2.4, height: shape.h + 2.4, rx: 1.6}));
    return {node: g, w: shape.w, h: shape.h};
}

function builder(ctx, dev, face, W, H) {
    const model = ctx.lab.model(dev) || {ports: dev.ports, line: dev.model};
    const g = s("g", {class: ["itl-rack-face", `itl-rack-face--${dev.kind}`, `itl-rack-face--${face}`]});
    const B = {ctx, dev, model, face, g, W, H, anchors: {}, x: 24, right: W - 24,
        ports: dev.ports.filter(p => (p.face || "front") === face && p.media !== "wifi"),
        add(...nodes) { g.append(...nodes); },
        port(p, cx, cy, o) {
            const r = portNode(ctx, dev, p, cx, cy, o);
            g.append(r.node);
            B.anchors[p.id] = {x: cx, y: cy};
            return r;
        },
    };
    return B;
}

/** Şassi: gövdə, qulaqlar, vintlər, parıltı. dark=true → qara panel (server, patch panel). */
export function chassis(B, opts = {}) {
    const {W, H, ctx} = B, uid = ctx.uid;
    B.add(s("rect", {class: "itl-rack-face__body", x: 0, y: 0, width: W, height: H, rx: 1.2, fill: K.paint(uid, opts.dark ? "black" : "steel"), stroke: "#0a0c0e", "stroke-width": 0.6}),
        s("rect", {x: 0, y: 0, width: W, height: H, rx: 1.2, fill: K.paint(uid, "brush"), "pointer-events": "none"}),
        s("rect", {x: 0, y: 0, width: 19, height: H, rx: 1.2, fill: "#000", "fill-opacity": 0.22}),
        s("rect", {x: W - 19, y: 0, width: 19, height: H, rx: 1.2, fill: "#000", "fill-opacity": 0.22}));
    const units = Math.max(1, Math.round(H / K.U));
    for (let u = 0; u < units; u++) {
        for (const x of [9.5, W - 9.5]) B.add(K.screw(x, u * K.U + 6.6), K.screw(x, u * K.U + K.U - 7.4));
    }
}

/** Cihazın adı — sağ yuxarı küncdə yapışqan lent (kabellər aşağıdan keçir, ad örtülməsin). */
function nameTape(B) {
    const size = 5.4, w = Math.max(18, String(B.dev.name).length * size * 0.6 + 6);
    const tape = K.tape(B.W - 23 - w, 2.6, B.dev.name, {size});
    tape.setAttribute("data-name", "1");
    B.tapeW = w + 4;
    B.nameTape = tape;
}

function ident(B, opts = {}) {
    const {dev, model, H} = B, x = B.x;
    const line = model.line || dev.model;
    B.add(s("rect", {x, y: 5, width: 2.2, height: H - 10, rx: 1, fill: ACCENT[dev.kind] || "#8b97a6"}),
        K.text(x + 5.5, 11.2, line, {size: 5.4, anchor: "start", bold: true, fill: "#e4eaf0"}));
    const leds = opts.leds || [["pwr", "PWR"], ["sys", "SYS"]];
    leds.forEach(([key, label], i) => {
        const lx = x + 7.5 + (i % 2) * 24, ly = 18.6 + Math.floor(i / 2) * 6.2;
        B.add(K.led(lx, ly, key), K.text(lx + 3.4, ly + 1.4, label, {size: 3.2, anchor: "start", fill: "#93a0ad"}));
    });
    nameTape(B);
    B.x = x + Math.max(58, line.length * 3.5 + 12);
}

function mgmtCluster(B) {
    const ports = B.ports.filter(p => MGMT_ROLES.has(p.role) || p.media === "console" || p.media === "usb");
    if (!ports.length) return;
    const cy = B.H / 2 + 1.5;
    let x = B.x + 4;
    for (const p of ports) {
        const usb = p.media === "usb" && p.role !== "vga";
        const w = p.role === "vga" ? 26 : usb ? 13 : 13.4;
        const r = B.port(p, x + w / 2, cy, {leds: p.media === "rj45"});
        const label = p.media === "console" ? "CON" : p.role === "vga" ? "VGA" : usb ? "USB" : p.role.toUpperCase();
        B.add(K.text(x + w / 2, cy - r.h / 2 - 2.2, label, {size: 3.1, fill: p.media === "console" ? "#8fd3f4" : "#93a0ad"}));
        x += w + 4.2;
    }
    B.x = x + 2;
}

/** RJ45 qrupu: 8+ port → iki sıra (tək nömrələr üstdə), 6 sütunluq bloklarla; az port → bir sıra, rol etiketi ilə. */
function rj45Grid(B, ports) {
    if (!ports.length) return;
    const {H} = B;
    if (ports.length >= 8) {
        const cols = Math.ceil(ports.length / 2), pitch = 14.6, x0 = B.x + 4;
        const xOf = c => x0 + c * pitch + Math.floor(c / 6) * 5 + pitch / 2;
        const top = H / 2 - 6.6, bot = H / 2 + 6.2;
        for (let gI = 0; gI * 6 < cols; gI++) {
            const n = Math.min(6, cols - gI * 6);
            B.add(s("rect", {x: xOf(gI * 6) - pitch / 2 - 1, y: top - 7.2, width: n * pitch + 2, height: bot - top + 14.2, rx: 1, fill: "#101316", stroke: "#3a4049", "stroke-width": 0.4}));
        }
        ports.forEach((p, i) => {
            const c = Math.floor(i / 2), up = i % 2 === 0;
            B.port(p, xOf(c), up ? top : bot, {flip: up});
            B.add(K.text(xOf(c), up ? top - 8.3 : bot + 10.9, shortId(p.id), {size: 3, fill: p.poe ? "#d9b84a" : "#9aa5b1"}));
        });
        B.x = xOf(cols - 1) + pitch / 2 + 5;
        return;
    }
    const pitch = 18, cy = H / 2 + 2.4;
    let x = B.x + 4;
    for (const p of ports) {
        B.port(p, x + pitch / 2, cy);
        B.add(K.text(x + pitch / 2, cy - 8.4, roleLabel(p) || p.id, {size: roleLabel(p) ? 3.4 : 3, fill: p.role === "wan" ? "#f0a35a" : "#aab4bf", bold: !!roleLabel(p)}));
        if (roleLabel(p)) B.add(K.text(x + pitch / 2, cy + 10.6, p.id, {size: 2.7, fill: "#7d8793"}));
        x += pitch;
    }
    B.x = x + 5;
}

function cageRow(B, ports) {
    if (!ports.length) return;
    const pitch = 16.2, two = ports.length > 4, cols = two ? Math.ceil(ports.length / 2) : ports.length;
    const x0 = B.x + 4, cyTop = two ? B.H / 2 - 6 : B.H / 2 + 1.5, cyBot = B.H / 2 + 6.4;
    B.add(s("rect", {x: x0 - 1, y: (two ? cyTop : cyTop) - 9.8, width: cols * pitch + 2, height: two ? 30 : 20.4, rx: 1, fill: "#101316", stroke: "#3a4049", "stroke-width": 0.4}));
    ports.forEach((p, i) => {
        const c = two ? Math.floor(i / 2) : i, up = !two || i % 2 === 0;
        const cx = x0 + c * pitch + pitch / 2, cy = up ? cyTop : cyBot;
        B.port(p, cx, cy);
        B.add(K.led(cx - 3.6, up ? cy - 6.6 : cy + 6.6, `link:${p.id}`, {tri: up ? -1 : 1}),
            K.text(cx + 1.6, up ? cy - 5.6 : cy + 8.2, shortId(p.id), {size: 2.9, fill: p.media === "sfp+" ? "#8fb6f0" : "#9aa5b1"}));
    });
    B.add(K.text(x0 + cols * pitch / 2, (two ? cyBot : cyTop) + 9.4, ports[0].media === "sfp+" ? "SFP+ 10G" : "SFP 1G", {size: 2.8, fill: "#7d8793"}));
    B.x = x0 + cols * pitch + 6;
}

function voiceRow(B, ports) {
    for (const media of ["fxo", "fxs"]) {
        const list = ports.filter(p => p.media === media);
        if (!list.length) continue;
        const pitch = 12.8, x0 = B.x + 4, cy = B.H / 2 + 2;
        B.add(s("rect", {x: x0 - 1, y: cy - 8, width: list.length * pitch + 2, height: 16, rx: 1, fill: "#101316", stroke: media === "fxo" ? "#7a3a3a" : "#3a7a4a", "stroke-width": 0.5}),
            K.text(x0 + list.length * pitch / 2, cy - 10, media.toUpperCase(), {size: 3.4, bold: true, fill: media === "fxo" ? "#e08a8a" : "#8ad6a0"}));
        list.forEach((p, i) => {
            B.port(p, x0 + i * pitch + pitch / 2, cy);
            B.add(K.text(x0 + i * pitch + pitch / 2, cy + 12, shortId(p.id), {size: 2.8, fill: "#9aa5b1"}));
        });
        B.x = x0 + list.length * pitch + 6;
    }
}

function fillVent(B, kind = "vent") {
    const w = B.right - B.x - 6, top = B.nameTape ? 15 : 8;
    if (w >= 28) B.add(K.vent(B.ctx.uid, B.x + 4, top, w, B.H - top - 8, kind));
    if (B.nameTape) B.add(B.nameTape);
}

function frontNetwork(B) {
    chassis(B);
    const dual = Object.keys(B.dev.power.psus || {}).length >= 2;
    ident(B, {leds: dual ? [["pwr", "PWR"], ["sys", "SYS"], ["psu:0", "PS1"], ["psu:1", "PS2"]] : [["pwr", "PWR"], ["sys", "SYS"]]});
    mgmtCluster(B);
    const data = B.ports.filter(p => !MGMT_ROLES.has(p.role));
    rj45Grid(B, data.filter(p => p.media === "rj45"));
    cageRow(B, data.filter(p => CAGE.has(p.media)));
    voiceRow(B, data);
    fillVent(B);
}

function frontServer(B) {
    const {dev, W, H, ctx} = B, uid = ctx.uid;
    chassis(B, {dark: true});
    // idarə bloku (sol): güc düyməsi, LED-lər, ön USB
    B.add(K.powerButton(31, H > 60 ? 16 : 13.6), K.led(27, H - 13, "sys"), K.text(27, H - 6.6, "!", {size: 3.4, fill: "#93a0ad"}),
        K.led(35, H - 13, "uid", {cls: "itl-rack-led--uid"}), K.text(35, H - 6.6, "ID", {size: 3, fill: "#93a0ad"}));
    const usb = B.ports.filter(p => p.media === "usb");
    usb.forEach((p, i) => B.port(p, 51, (H > 60 ? 14 : 11.5) + i * 8.6));
    // disk yuvaları
    const bays = dev.hw?.bays || Array.from({length: B.model.bays || 0}, (_, slot) => ({slot, disk: null}));
    const rows = H > 60 ? Math.min(3, Math.ceil(bays.length / 4)) : 1, cols = Math.max(1, Math.ceil(bays.length / rows));
    const x0 = 62, x1 = W - 112, bw = (x1 - x0) / cols - 2, bh = (H - 8) / rows - 2;
    bays.forEach((bay, i) => {
        const c = i % cols, r = Math.floor(i / cols);
        B.add(K.diskBay(uid, x0 + c * (bw + 2), 4 + r * (bh + 2), bw, bh, bay.slot ?? i, bay.disk));
    });
    // sağ blok: model, ad etiketi, hava girişi
    const rx = W - 108;
    B.add(K.vent(uid, rx, 4, 84, H - 8, "hex"),
        s("rect", {x: rx + 6, y: 5.6, width: 60, height: 9.4, rx: 1, fill: "#0e1114", "fill-opacity": 0.92}),
        s("rect", {x: rx + 8, y: 7.2, width: 2, height: 6.2, fill: ACCENT[dev.kind]}),
        K.text(rx + 13, 12.6, B.model.line || dev.model, {size: 5.2, anchor: "start", bold: true, fill: "#e4eaf0"}));
    const tape = K.tape(rx + 6, H - 14, dev.name, {size: 5.6});
    tape.setAttribute("data-name", "1");
    B.add(tape);
}

function frontPatch(B) {
    chassis(B, {dark: true});
    const ports = B.ports, pitch = 16.4, groups = Math.ceil(ports.length / 6);
    const total = ports.length * pitch + (groups - 1) * 7, x0 = (B.W - total) / 2, cy = B.H / 2 + 5.2;
    for (let gI = 0; gI < groups; gI++) {
        const gx = x0 + gI * (6 * pitch + 7), n = Math.min(6, ports.length - gI * 6);
        B.add(s("rect", {x: gx, y: 4.2, width: n * pitch, height: 8.6, rx: 0.6, fill: "#eceae0", stroke: "#00000050", "stroke-width": 0.3}),
            s("rect", {x: gx - 0.6, y: cy - 7.2, width: n * pitch + 1.2, height: 14.4, rx: 0.8, fill: "#0b0d0f", stroke: "#3a4049", "stroke-width": 0.4}));
    }
    ports.forEach((p, i) => {
        const gI = Math.floor(i / 6), cx = x0 + i * pitch + gI * 7 + pitch / 2;
        B.port(p, cx, cy, {leds: false});
        B.add(K.text(cx, 10.6, p.id, {size: 4.4, fill: "#16191c", bold: true}));
    });
    B.add(K.text(26, B.H - 4.6, B.model.line || "", {size: 3.2, anchor: "start", fill: "#7d8793"}),
        K.text(B.W - 26, B.H - 4.6, B.dev.name, {size: 3.6, anchor: "end", fill: "#c5ced8", bold: true}));
}

function frontUps(B) {
    const {W, H, ctx} = B, uid = ctx.uid;
    chassis(B, {dark: true});
    B.add(K.vent(uid, 24, 6, W * 0.56, H - 12, "hex"));
    const px = W * 0.56 + 34, pw = W - px - 26;
    B.add(s("rect", {x: px, y: 8, width: pw, height: H - 16, rx: 2.4, fill: "#16191d", stroke: "#3c434b", "stroke-width": 0.6}),
        s("rect", {x: px + 6, y: 14, width: 74, height: H - 28, rx: 1.6, fill: K.paint(uid, "lcd"), stroke: "#020a0e", "stroke-width": 0.8}),
        K.text(px + 10, 26, "", {size: 6.4, anchor: "start", key: "lcd1", cls: "itl-rack-txt--lcd", fill: "#7fe9ff"}),
        K.text(px + 10, 37, "", {size: 6.4, anchor: "start", key: "lcd2", cls: "itl-rack-txt--lcd", fill: "#7fe9ff"}),
        K.text(px + 10, 48, "", {size: 6.4, anchor: "start", key: "lcd3", cls: "itl-rack-txt--lcd", fill: "#7fe9ff"}),
        K.text(px + 10, 59, "", {size: 6.4, anchor: "start", key: "lcd4", cls: "itl-rack-txt--lcd", fill: "#7fe9ff"}),
        K.powerButton(px + 100, 26, 6),
        K.led(px + 92, 46, "ups-line"), K.text(px + 96, 47.6, "ŞƏBƏKƏ", {size: 3.2, anchor: "start", fill: "#93a0ad"}),
        K.led(px + 92, 54, "ups-batt"), K.text(px + 96, 55.6, "BATAREYA", {size: 3.2, anchor: "start", fill: "#93a0ad"}),
        K.led(px + 92, 62, "sys"), K.text(px + 96, 63.6, "NASAZLIQ", {size: 3.2, anchor: "start", fill: "#93a0ad"}),
        s("rect", {x: px + 6, y: H - 12.4, width: 2, height: 6, fill: ACCENT.ups}),
        K.text(px + 11, H - 7.4, B.model.line || "UPS", {size: 4.6, anchor: "start", bold: true, fill: "#e4eaf0"}));
    const tape = K.tape(px + pw - 46, H - 15.5, B.dev.name, {size: 5.2});
    tape.setAttribute("data-name", "1");
    B.add(tape);
}

/** PDU-nun ön üzü (çıxışlar arxadadırsa): göstərici + avtomat + xətt nişanı. */
function frontPdu(B) {
    chassis(B, {dark: true});
    ident(B, {leds: [["pwr", "GİRİŞ"]]});
    const x = B.x + 6;
    B.add(s("rect", {x, y: 9, width: 50, height: B.H - 18, rx: 1.4, fill: "#0a0c0e", stroke: "#3c434b", "stroke-width": 0.5}),
        K.text(x + 25, B.H / 2 + 4.6, "", {size: 11, key: "amps", cls: "itl-rack-txt--seg", fill: "#ff5d4a"}),
        K.text(x + 25, B.H - 4.4, "YÜK, A", {size: 2.8, fill: "#7d8793"}),
        s("g", {class: "itl-rack-breaker", "data-act": "power", role: "button", tabindex: -1},
            s("rect", {x: x + 62, y: 9, width: 22, height: B.H - 18, rx: 1.6, fill: "#22262b", stroke: "#59616b", "stroke-width": 0.5}),
            s("rect", {class: "itl-rack-breaker__sw", "data-led": "breaker", "data-s": "off", x: x + 66, y: 12.4, width: 14, height: B.H - 24.8, rx: 1.2})),
        K.text(x + 73, B.H - 4.4, "AVTOMAT", {size: 2.8, fill: "#7d8793"}),
        s("rect", {class: "itl-rack-feedtag", "data-led": "feed", "data-s": "off", x: x + 96, y: 11, width: 30, height: B.H - 22, rx: 2}),
        K.text(x + 111, B.H / 2 + 5, "", {size: 12, key: "feed", bold: true, fill: "#fff"}));
    B.x = x + 132;
    fillVent(B);
}

function frontGeneric(B) {
    chassis(B, {dark: true});
    ident(B);
    mgmtCluster(B);
    const rest = B.ports.filter(p => !MGMT_ROLES.has(p.role) && p.media !== "usb");
    rj45Grid(B, rest.filter(p => p.media === "rj45"));
    cageRow(B, rest.filter(p => CAGE.has(p.media)));
    if (B.dev.kind === "kvm") {
        B.add(s("rect", {x: B.x + 10, y: B.H / 2 + 2, width: B.right - B.x - 20, height: 6, rx: 3, fill: K.paint(B.ctx.uid, "silver"), stroke: "#3c434b", "stroke-width": 0.5}));
        if (B.nameTape) B.add(B.nameTape);
    } else fillVent(B);
}

const FRONT = {server: frontServer, nas: frontServer, patchpanel: frontPatch, ups: frontUps, pdu: frontPdu,
    router: frontNetwork, switch: frontNetwork, l3switch: frontNetwork, firewall: frontNetwork, pbx: frontNetwork};

/** Cihazın bir üzünü çəkir. opts.units — hündürlük (U); verilməsə kataloqdan. */
export function drawFaceplate(ctx, dev, face = "front", opts = {}) {
    const units = opts.units || Math.max(1, ctx.lab.model(dev)?.rack?.u || 1);
    const W = K.FACE_W, H = units * K.U - 0.8;
    const B = builder(ctx, dev, face, W, H);
    if (face === "rear") drawRear(B, {chassis, portNode});
    else (FRONT[dev.kind] || frontGeneric)(B);
    B.add(s("rect", {x: 0, y: 0, width: W, height: H, rx: 1.2, fill: K.paint(ctx.uid, "gloss"), "pointer-events": "none"}),
        s("rect", {class: "itl-rack-face__sel", x: -1.5, y: -1.5, width: W + 3, height: H + 3, rx: 2.4, "pointer-events": "none"}));
    return {node: B.g, w: W, h: H, anchors: B.anchors};
}
