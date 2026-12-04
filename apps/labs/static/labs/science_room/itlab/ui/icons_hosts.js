// İT laboratoriyası — son cihazların və serverlərin nişanları (icons.js-in davamı, eyni izometrik dil).
import {s} from "./dom.js";
import {PAL, box, shadow, topG, leftG, rightG, leds, poly} from "./icons.js";

function bays(face, x0, y0, cols, rows, w = 5.2, h = 2.6, gap = 0.9) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        face.append(s("rect", {x: x0 + c * (w + gap), y: y0 + r * (h + gap), width: w, height: h, rx: 0.4, fill: "#0e1722", opacity: 0.9}));
        face.append(s("circle", {cx: x0 + c * (w + gap) + w - 0.9, cy: y0 + r * (h + gap) + h / 2, r: 0.45, fill: "#3ddc84"}));
    }
}

function server(g) {
    const w = 26, d = 20, t = 30, P = PAL.srv;
    shadow(g, w, d);
    box(g, w, d, t, P);
    const left = leftG(d / 2);
    bays(left, -w / 2 + 2, 17, 4, 3);
    left.append(s("rect", {x: -w / 2 + 2, y: 4, width: w - 4, height: 9.5, rx: 0.8, fill: "#0e1722", opacity: 0.55}));
    for (let i = 0; i < 6; i++) left.append(s("line", {x1: -w / 2 + 4 + i * 3.6, y1: 5.5, x2: -w / 2 + 4 + i * 3.6, y2: 12, stroke: P[0], "stroke-width": 0.8, opacity: 0.55}));
    g.append(left);
    leds(g, rightG(w / 2), [-6, -3], 25, ["#3ddc84", "#3ea6ff"]);
}

function vm(g) {
    const P = ["#b9f0ff", "#4fc3e8", "#2b93b8", "#0c3c50"];
    shadow(g, 22, 22);
    for (const [z, op] of [[0, 1], [11, 0.9]]) {
        const grp = s("g", {opacity: op});
        box(grp, 22, 22, 8, P, z);
        g.append(grp);
    }
    const top = topG(19);
    top.append(s("rect", {x: -6, y: -6, width: 12, height: 12, rx: 1.2, fill: "none", stroke: P[3], "stroke-width": 1.6, "stroke-dasharray": "3 2"}));
    top.append(s("rect", {x: -2.6, y: -2.6, width: 5.2, height: 5.2, fill: P[3]}));
    g.append(top);
}

function nas(g) {
    const w = 24, d = 20, t = 22, P = PAL.srv;
    shadow(g, w, d);
    box(g, w, d, t, P);
    const left = leftG(d / 2);
    for (let i = 0; i < 4; i++) {
        left.append(s("rect", {x: -w / 2 + 2 + i * 5.2, y: 5, width: 4.2, height: 14, rx: 0.6, fill: "#0e1722", opacity: 0.88}));
        left.append(s("circle", {cx: -w / 2 + 4.1 + i * 5.2, cy: 17.2, r: 0.6, fill: i === 3 ? "#ffb020" : "#3ddc84"}));
    }
    g.append(left);
    const top = topG(t);
    top.append(s("ellipse", {cx: 0, cy: 0, rx: 6, ry: 6, fill: "none", stroke: P[3], "stroke-width": 1.5}));
    top.append(s("circle", {cx: 0, cy: 0, r: 1.6, fill: P[3]}));
    g.append(top);
}

function screenShape(g, cx, cy, w, hgt, pal, glow = "#3ea6ff") {
    g.append(s("rect", {x: cx - w / 2, y: cy - hgt / 2, width: w, height: hgt, rx: 2, fill: pal[2]}));
    g.append(s("rect", {x: cx - w / 2 + 1.6, y: cy - hgt / 2 + 1.6, width: w - 3.2, height: hgt - 3.2, rx: 1, fill: "#0e1b2b"}));
    g.append(s("path", {d: `M${cx - w / 2 + 4} ${cy - 2}h${w * 0.42}M${cx - w / 2 + 4} ${cy + 2}h${w * 0.28}`, stroke: glow, "stroke-width": 1.4, "stroke-linecap": "round", fill: "none"}));
    g.append(s("path", {d: `M${cx - w / 2 + 4} ${cy - 6}h${w * 0.2}`, stroke: "#3ddc84", "stroke-width": 1.4, "stroke-linecap": "round", fill: "none"}));
}

function pc(g) {
    const P = PAL.host;
    g.append(s("ellipse", {cx: 32, cy: 53, rx: 21, ry: 3.6, fill: "#000", opacity: 0.25}));
    screenShape(g, 27, 26, 32, 23, P);
    g.append(s("path", {d: "M23 38h8l1.6 6h-11.2z", fill: P[2]}));
    g.append(s("rect", {x: 16, y: 44, width: 22, height: 2.8, rx: 1.2, fill: P[1]}));
    g.append(s("rect", {x: 46, y: 18, width: 11, height: 31, rx: 1.6, fill: P[1]}));
    g.append(s("rect", {x: 46, y: 18, width: 3.2, height: 31, rx: 1.2, fill: P[0], opacity: 0.55}));
    g.append(s("rect", {x: 50.4, y: 22, width: 5, height: 1.6, rx: 0.6, fill: P[3]}));
    g.append(s("rect", {x: 50.4, y: 25.4, width: 5, height: 1.6, rx: 0.6, fill: P[3]}));
    g.append(s("circle", {cx: 52.9, cy: 43, r: 1.5, fill: "#3ddc84"}));
}

function laptop(g) {
    const P = PAL.host;
    g.append(s("ellipse", {cx: 32, cy: 51.5, rx: 23, ry: 3.4, fill: "#000", opacity: 0.25}));
    screenShape(g, 32, 28, 34, 23, P);
    g.append(poly([[13, 41], [51, 41], [57, 49], [7, 49]], P[0]));
    g.append(poly([[7, 49], [57, 49], [56, 51.4], [8, 51.4]], P[2]));
    g.append(s("path", {d: "M16 43.4h32M14.6 45.6h34.8", stroke: P[2], "stroke-width": 1.1, fill: "none", "stroke-dasharray": "2 1.1"}));
    g.append(s("rect", {x: 27, y: 46.6, width: 10, height: 1.6, rx: 0.7, fill: P[2]}));
}

function phone(g) {
    const P = PAL.voice, H = PAL.host;
    g.append(s("ellipse", {cx: 32, cy: 53, rx: 21, ry: 3.4, fill: "#000", opacity: 0.25}));
    g.append(poly([[14, 24], [52, 24], [56, 50], [10, 50]], H[2]));
    g.append(poly([[15.4, 25.6], [50.6, 25.6], [54, 48.2], [12, 48.2]], H[3]));
    g.append(s("rect", {x: 29, y: 27.6, width: 20, height: 8.4, rx: 1.2, fill: "#0e1b2b"}));
    g.append(s("path", {d: "M31.4 30.4h9M31.4 33.2h5.6", stroke: P[0], "stroke-width": 1.3, "stroke-linecap": "round", fill: "none"}));
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) g.append(s("rect", {x: 30 + c * 5 + r * 0.5, y: 38.6 + r * 3.2, width: 3.4, height: 2, rx: 0.6, fill: H[0], opacity: 0.9}));
    g.append(s("rect", {x: 11.5, y: 18, width: 13, height: 31, rx: 5.2, fill: P[1], transform: "rotate(-5 18 34)"}));
    g.append(s("rect", {x: 12.8, y: 19.4, width: 5, height: 28.2, rx: 2.5, fill: P[0], opacity: 0.6, transform: "rotate(-5 18 34)"}));
}

function printer(g) {
    const P = PAL.host;
    g.append(s("ellipse", {cx: 32, cy: 52.5, rx: 22, ry: 3.4, fill: "#000", opacity: 0.25}));
    g.append(poly([[21, 12], [43, 12], [45, 28], [19, 28]], "#f4f7fa"));
    g.append(s("path", {d: "M24 17h16M23.4 21h17.2", stroke: "#9aa9bb", "stroke-width": 1.1, fill: "none"}));
    g.append(s("rect", {x: 10, y: 26, width: 44, height: 18, rx: 3, fill: P[1]}));
    g.append(s("rect", {x: 10, y: 26, width: 44, height: 6, rx: 3, fill: P[0], opacity: 0.6}));
    g.append(s("rect", {x: 16, y: 36, width: 32, height: 3, rx: 1.2, fill: P[3]}));
    g.append(poly([[17, 39], [47, 39], [50, 50], [14, 50]], "#f4f7fa"));
    g.append(s("path", {d: "M20 43.4h24M19 46.6h26", stroke: "#3ea6ff", "stroke-width": 1.1, fill: "none", opacity: 0.8}));
    g.append(s("circle", {cx: 48.6, cy: 30, r: 1.4, fill: "#3ddc84"}));
}

function kvm(g) {
    const w = 34, d = 16, t = 6, P = PAL.srv;
    shadow(g, w, d);
    box(g, w, d, t, P);
    const left = leftG(d / 2);
    for (let i = 0; i < 8; i++) left.append(s("circle", {cx: -w / 2 + 4 + i * 3.7, cy: 3, r: 1.05, fill: i === 2 ? "#3ddc84" : "#0e1722"}));
    g.append(left);
    const top = topG(t);
    top.append(s("rect", {x: -7, y: -4, width: 14, height: 8, rx: 1, fill: "none", stroke: P[3], "stroke-width": 1.4}));
    top.append(s("path", {d: "M-3 0h6M0 -2.4v4.8", stroke: P[3], "stroke-width": 1.3, fill: "none"}));
    g.append(top);
}

function wallport(g) {
    g.append(s("ellipse", {cx: 32, cy: 52, rx: 15, ry: 2.8, fill: "#000", opacity: 0.22}));
    g.append(s("rect", {x: 17, y: 14, width: 30, height: 36, rx: 3.5, fill: "#eef3f8"}));
    g.append(s("rect", {x: 17, y: 14, width: 30, height: 36, rx: 3.5, fill: "none", stroke: "#9aa9bb", "stroke-width": 1.2}));
    for (const y of [22, 36]) {
        g.append(s("path", {d: `M25 ${y}h14v8h-3.4v2.4h-7.2V${y + 8}H25z`, fill: "#1c2530"}));
        g.append(s("path", {d: `M28.4 ${y}v2.6M32 ${y}v2.6M35.6 ${y}v2.6`, stroke: "#ffd98c", "stroke-width": 0.9, fill: "none"}));
    }
}

const DRAW = {server, vm, nas, pc, laptop, phone, printer, kvm, wallport};

/** Naməlum növ üçün false qaytarır (icons.js ümumi qutu çəkir). */
export function drawHostIcon(kind, g) {
    if (!DRAW[kind]) return false;
    DRAW[kind](g);
    return true;
}
