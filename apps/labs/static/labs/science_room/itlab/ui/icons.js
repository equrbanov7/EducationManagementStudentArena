// İT laboratoriyası — cihaz nişanları (orijinal, yastı-izometrik üslub; heç bir istehsalçı nişanı yoxdur).
// icon("router") → <svg viewBox="0 0 64 64">; bütün fiqurlar `s()` ilə qurulur (innerHTML yoxdur).
// Koordinatlar: izometrik proyeksiya — pt(x, y, z); üst üz üçün topG(), ön üzlər üçün leftG()/rightG().
import {s} from "./dom.js";
import {drawHostIcon} from "./icons_hosts.js";

export const KX = 0.866, KY = 0.5, CX = 32, CY = 37;
export const pt = (x, y, z = 0) => [CX + (x - y) * KX, CY + (x + y) * KY - z];
export const pts = arr => arr.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");

// [üst, sol ön, sağ ön, kontur/qlif]
export const PAL = {
    net: ["#72c4ff", "#2f88d6", "#1f62a3", "#0b2a4a"],
    l3: ["#a3a9ff", "#5a63dc", "#3d45a8", "#171b55"],
    fw: ["#ffa183", "#e25b3e", "#ab3f2a", "#4d150b"],
    srv: ["#c1ccd9", "#7b8ca1", "#526276", "#1c2530"],
    host: ["#dbe3ec", "#9aa9bb", "#6c7b90", "#243040"],
    voice: ["#86e8bb", "#31b37d", "#1f8159", "#0b3a26"],
    power: ["#ffd98c", "#dca035", "#a67520", "#4a3206"],
    passive: ["#aab4c0", "#6d7986", "#4d5863", "#1d242b"],
    cloud: ["#e9f3ff", "#b9d6f5", "#8fb9e6", "#2c5c8f"],
};

export function poly(points, fill, extra = {}) { return s("polygon", {points: pts(points), fill, ...extra}); }

/** İzometrik qutu: mərkəz (0,0), en w (x oxu), dərinlik d (y oxu), hündürlük t, döşəmədən z. */
export function box(g, w, d, t, pal, z = 0) {
    const a = w / 2, b = d / 2;
    g.append(
        poly([pt(-a, b, z), pt(a, b, z), pt(a, b, z + t), pt(-a, b, z + t)], pal[1]),
        poly([pt(a, b, z), pt(a, -b, z), pt(a, -b, z + t), pt(a, b, z + t)], pal[2]),
        poly([pt(-a, -b, z + t), pt(a, -b, z + t), pt(a, b, z + t), pt(-a, b, z + t)], pal[0]),
        s("polyline", {points: pts([pt(-a, b, z + t), pt(a, b, z + t), pt(a, -b, z + t)]), fill: "none", stroke: "#fff", "stroke-opacity": 0.35, "stroke-width": 0.6}),
    );
    return g;
}
export const topG = z => s("g", {transform: `matrix(${KX} ${KY} ${-KX} ${KY} ${CX} ${CY - z})`});
export const leftG = (b, z = 0) => s("g", {transform: `matrix(${KX} ${KY} 0 -1 ${(CX - b * KX).toFixed(2)} ${(CY + b * KY - z).toFixed(2)})`});
export const rightG = (a, z = 0) => s("g", {transform: `matrix(${-KX} ${KY} 0 -1 ${(CX + a * KX).toFixed(2)} ${(CY + a * KY - z).toFixed(2)})`});

export function shadow(g, w, d) {
    const a = w / 2 + 1.5, b = d / 2 + 1.5;
    g.append(poly([pt(-a, -b, -1.5), pt(a, -b, -1.5), pt(a, b, -1.5), pt(-a, b, -1.5)], "#000", {opacity: 0.28}));
}

/** Yastı müstəvidə ox (üst üz qrupunun içində çəkilir). */
export function arrow(g, x1, y1, x2, y2, color = "#fff", width = 2.2) {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, hd = 4.2;
    const bx = x2 - ux * hd, by = y2 - uy * hd;
    g.append(
        s("line", {x1, y1, x2: bx, y2: by, stroke: color, "stroke-width": width, "stroke-linecap": "round"}),
        s("polygon", {points: `${x2},${y2} ${bx - uy * 2.9},${by + ux * 2.9} ${bx + uy * 2.9},${by - ux * 2.9}`, fill: color}),
    );
}

export function leds(g, group, xs, y, colors) {
    xs.forEach((x, i) => group.append(s("circle", {cx: x, cy: y, r: 0.95, fill: colors[i % colors.length]})));
    g.append(group);
}

function portRow(face, x0, n, y, step = 3.1) {
    for (let i = 0; i < n; i++) face.append(s("rect", {x: x0 + i * step, y, width: 2.1, height: 1.9, rx: 0.3, fill: "#0b1420", opacity: 0.85}));
}

// ── şəbəkə avadanlığı ────────────────────────────────────────────────────────
function router(g) {
    const r = 15, rx = r * 1.2247, ry = r * 0.7071, t = 9, P = PAL.net, cy = CY - 2;
    g.append(s("ellipse", {cx: CX, cy: cy + 2.5, rx: rx + 1.5, ry: ry + 1.2, fill: "#000", opacity: 0.28}));
    g.append(s("path", {d: `M${CX - rx} ${cy - t} v${t} a${rx} ${ry} 0 0 0 ${rx * 2} 0 v${-t} z`, fill: P[1]}));
    g.append(s("path", {d: `M${CX} ${cy - t} v${t + ry} a${rx} ${ry} 0 0 0 ${rx} ${-ry} v${-t} z`, fill: P[2], opacity: 0.75}));
    g.append(s("ellipse", {cx: CX, cy: cy - t, rx, ry, fill: P[0]}));
    g.append(s("ellipse", {cx: CX, cy: cy - t, rx: rx - 0.4, ry: ry - 0.3, fill: "none", stroke: "#fff", "stroke-opacity": 0.4, "stroke-width": 0.6}));
    const top = s("g", {transform: `matrix(${KX} ${KY} ${-KX} ${KY} ${CX} ${cy - t})`});
    arrow(top, -3, 0, -12, 0, P[3]); arrow(top, 3, 0, 12, 0, P[3]);
    arrow(top, 0, -12, 0, -4, P[3]); arrow(top, 0, 12, 0, 4, P[3]);
    g.append(top);
}

function switchIcon(g, pal = PAL.net, l3 = false) {
    const w = 34, d = 26, t = 8;
    shadow(g, w, d);
    box(g, w, d, t, pal);
    const top = topG(t);
    if (l3) {
        top.append(s("circle", {cx: 0, cy: 0, r: 6.2, fill: "none", stroke: pal[3], "stroke-width": 2}));
        for (const a of [0, 90, 180, 270]) {
            const rad = (a * Math.PI) / 180, c = Math.cos(rad), n = Math.sin(rad);
            arrow(top, c * 6.2, n * 6.2, c * 14.5, n * 11.2, pal[3], 2);
        }
    } else {
        arrow(top, -3, -6.5, 13, -6.5, pal[3]); arrow(top, 3, -2.2, -13, -2.2, pal[3]);
        arrow(top, -3, 2.2, 13, 2.2, pal[3]); arrow(top, 3, 6.5, -13, 6.5, pal[3]);
    }
    g.append(top);
    const left = leftG(d / 2);
    portRow(left, -w / 2 + 2.5, 9, 4.6); portRow(left, -w / 2 + 2.5, 9, 1.6);
    g.append(left);
    leds(g, rightG(w / 2), [-9, -6, -3], 4, ["#3ddc84", "#3ddc84", "#ffb020"]);
}

function firewall(g) {
    const w = 30, d = 12, t = 26, P = PAL.fw;
    shadow(g, w, d);
    box(g, w, d, t, P);
    const left = leftG(d / 2);
    for (let row = 0; row < 5; row++) {
        const y = 2 + row * 5;
        left.append(s("line", {x1: -w / 2, y1: y + 3.4, x2: w / 2, y2: y + 3.4, stroke: P[3], "stroke-width": 0.9, opacity: 0.75}));
        for (let x = -w / 2 + (row % 2 ? 5 : 10); x < w / 2; x += 10) left.append(s("line", {x1: x, y1: y - 1.6, x2: x, y2: y + 3.4, stroke: P[3], "stroke-width": 0.9, opacity: 0.75}));
    }
    g.append(left);
    const right = rightG(w / 2);
    for (let row = 0; row < 5; row++) right.append(s("line", {x1: -d / 2, y1: row * 5 + 5.4, x2: d / 2, y2: row * 5 + 5.4, stroke: P[3], "stroke-width": 0.9, opacity: 0.6}));
    g.append(right);
    g.append(s("path", {d: "M44 8c3 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-7 1 2 2 3 3 3 0-3-1-5 0-7z", fill: "#ffcf5a", stroke: P[3], "stroke-width": 0.8}));
}

function accessPoint(g) {
    const P = PAL.net, r = 13, rx = r * 1.2247, ry = r * 0.7071, cy = CY + 6;
    g.append(s("ellipse", {cx: CX, cy: cy + 2.2, rx: rx + 1.5, ry: ry + 1, fill: "#000", opacity: 0.28}));
    g.append(s("path", {d: `M${CX - rx} ${cy - 4} v4 a${rx} ${ry} 0 0 0 ${rx * 2} 0 v-4 z`, fill: "#9aa9bb"}));
    g.append(s("ellipse", {cx: CX, cy: cy - 4, rx, ry, fill: "#eef3f8"}));
    g.append(s("ellipse", {cx: CX, cy: cy - 4, rx: 3.2, ry: 1.9, fill: "#3ddc84"}));
    for (const [r2, op] of [[9, 0.95], [15, 0.7], [21, 0.45]]) {
        g.append(s("path", {d: `M${CX - r2 * 0.72} ${cy - 13 - r2 * 0.42} a${r2} ${r2} 0 0 1 ${r2 * 1.44} 0`, fill: "none", stroke: P[0], "stroke-width": 2.2, "stroke-linecap": "round", opacity: op}));
    }
}

function cloud(g, pal = PAL.cloud, glyph = "globe") {
    g.append(s("ellipse", {cx: 32, cy: 52, rx: 20, ry: 3.4, fill: "#000", opacity: 0.25}));
    g.append(s("path", {d: "M17 45a10 10 0 0 1-1-20 13 13 0 0 1 25-4 10.5 10.5 0 0 1 9 24z", fill: pal[1]}));
    g.append(s("path", {d: "M17 42.5a8.6 8.6 0 0 1-.6-17.2 12 12 0 0 1 23.4-3.4 9.6 9.6 0 0 1 8.6 20.6z", fill: pal[0]}));
    if (glyph === "globe") {
        const c = pal[3];
        g.append(s("circle", {cx: 31, cy: 31, r: 7.4, fill: "none", stroke: c, "stroke-width": 1.5}));
        g.append(s("path", {d: "M23.6 31h14.8M31 23.6c-4.6 4.4-4.6 10.4 0 14.8M31 23.6c4.6 4.4 4.6 10.4 0 14.8", fill: "none", stroke: c, "stroke-width": 1.3}));
    } else {
        g.append(s("path", {d: "M22 29c5-5.5 13-5.5 18 0l-2.8 3.2c-1.5-1.2-2.4-1.6-3-3.2h-6.4c-.6 1.6-1.5 2-3 3.2z", fill: pal[3]}));
        for (const [x, y] of [[27, 35], [31, 35], [35, 35], [27, 38.6], [31, 38.6], [35, 38.6]]) g.append(s("rect", {x: x - 1.1, y: y - 1.1, width: 2.2, height: 2.2, rx: 0.5, fill: pal[3]}));
    }
}

function pbx(g) {
    const w = 34, d = 24, t = 9, P = PAL.voice;
    shadow(g, w, d);
    box(g, w, d, t, P);
    const top = topG(t);
    top.append(s("path", {d: "M-9 -2c5-6 13-6 18 0l-3 3.2c-1.6-1.3-2.6-1.8-3.2-3.4h-5.6c-.6 1.6-1.6 2.1-3.2 3.4z", fill: P[3]}));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) top.append(s("rect", {x: -4.4 + i * 3.4, y: 3 + j * 3.2, width: 2.2, height: 2.2, rx: 0.5, fill: P[3]}));
    g.append(top);
    const left = leftG(d / 2);
    portRow(left, -w / 2 + 3, 6, 3.2, 3.4);
    g.append(left);
    leds(g, rightG(w / 2), [-7, -4], 4.5, ["#3ddc84", "#ffb020"]);
}

function patchPanel(g) {
    const w = 38, d = 10, t = 7, P = PAL.passive;
    shadow(g, w, d);
    box(g, w, d, t, P);
    const left = leftG(d / 2);
    portRow(left, -w / 2 + 2.4, 11, 3.8); portRow(left, -w / 2 + 2.4, 11, 0.9);
    g.append(left);
    const top = topG(t);
    for (let i = 0; i < 11; i++) top.append(s("line", {x1: -w / 2 + 3.4 + i * 3.1, y1: -3, x2: -w / 2 + 3.4 + i * 3.1, y2: 3, stroke: P[3], "stroke-width": 0.8, opacity: 0.6}));
    g.append(top);
}

function pdu(g, ups = false) {
    const P = PAL.power, w = ups ? 28 : 38, d = ups ? 22 : 9, t = ups ? 20 : 6;
    shadow(g, w, d);
    box(g, w, d, t, P);
    const left = leftG(d / 2);
    if (ups) {
        left.append(s("rect", {x: -8, y: 9, width: 16, height: 7, rx: 1, fill: "#0b1420"}));
        left.append(s("rect", {x: -6.6, y: 10.4, width: 9, height: 4.2, fill: "#3ddc84"}));
        left.append(s("rect", {x: 8, y: 11, width: 1.6, height: 3, fill: "#0b1420"}));
        left.append(s("circle", {cx: -9, cy: 4, r: 1.3, fill: "#3ddc84"}));
    } else {
        for (let i = 0; i < 7; i++) left.append(s("rect", {x: -w / 2 + 5 + i * 4.3, y: 1.4, width: 3, height: 3.2, rx: 0.6, fill: "#0b1420", opacity: 0.85}));
        left.append(s("circle", {cx: -w / 2 + 2.4, cy: 3, r: 1, fill: "#3ddc84"}));
    }
    g.append(left);
    const top = topG(t);
    top.append(s("path", {d: "M1.5 -6 -3.5 0.6h3.4l-1.6 5.4 5.2-6.8H0.2z", fill: P[3]}));
    g.append(top);
}

const DRAW = {
    router, switch: g => switchIcon(g), l3switch: g => switchIcon(g, PAL.l3, true), firewall, ap: accessPoint,
    isp: g => cloud(g), pstn: g => cloud(g, ["#e7f9ef", "#b5e6cb", "#86d3a9", "#1f6b47"], "phone"),
    pbx, patchpanel: patchPanel, pdu: g => pdu(g), ups: g => pdu(g, true),
};

export const ICON_KINDS = ["router", "switch", "l3switch", "firewall", "server", "vm", "nas", "pc", "laptop", "phone", "ap", "pbx",
    "printer", "isp", "pstn", "patchpanel", "pdu", "ups", "kvm", "wallport"];

/** Cihaz nişanı. `kind` — cihaz növü (Device.kind) və ya ICON_KINDS-dən ad; naməlum növ üçün ümumi qutu. */
export function icon(kind, {size = 48, title = ""} = {}) {
    const svg = s("svg", {viewBox: "0 0 64 64", width: size, height: size, class: `itl-icon itl-icon-${kind}`, "aria-hidden": title ? null : "true", role: title ? "img" : null, focusable: "false"});
    if (title) svg.append(s("title", {}, title));
    const g = s("g");
    if (DRAW[kind]) DRAW[kind](g);
    else if (!drawHostIcon(kind, g)) { shadow(g, 26, 26); box(g, 26, 26, 12, PAL.passive); }
    svg.append(g);
    return svg;
}

// ── alət nişanları (24×24, xətti) ────────────────────────────────────────────
const GLYPHS = {
    close: "M6 6l12 12M18 6 6 18", min: "M6 18h12", plus: "M12 5v14M5 12h14", minus: "M5 12h14",
    fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", layout: "M12 3v5M5 13v-2h14v2M5 13v3M19 13v3M12 11v5M3 16h4v5H3zM10 16h4v5h-4zM17 16h4v5h-4zM10 3h4",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6", cable: "M4 4v5a3 3 0 0 0 3 3h10a3 3 0 0 1 3 3v5M2 4h4M18 20h4",
    hint: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.3 1 2.1h5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3z", eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1", search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5", power: "M12 3v9M6.3 6.8a8 8 0 1 0 11.4 0",
    edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4", note: "M5 4h14v11l-5 5H5zM14 20v-5h5", area: "M4 4h16v16H4zM4 9h16", check: "M5 12.5l4.5 4.5L19 7.5",
    cross: "M7 7l10 10M17 7 7 17", warn: "M12 4 2.5 20h19zM12 10v5M12 17.5v.5", terminal: "M3 5h18v14H3zM7 10l3 2.5L7 15M12.5 15H17", list: "M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5",
    book: "M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zM4 20a2 2 0 0 0 2 2h13v-4", ticket: "M3 8V5h18v3a2.5 2.5 0 0 0 0 5v3H3v-3a2.5 2.5 0 0 0 0-5zM14 5v11", target: "M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
    prev: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", play: "M7 4.5v15l12-7.5z", stop: "M6 6h12v12H6z", grid: "M4 4h16v16H4zM4 12h16M12 4v16",
    pulse: "M2 12h5l2.5-7 4 14 2.5-7h6", pointer: "M5 3l14 8-6 1.6L16.5 19l-2.4 1.2-3.4-6.3L6 18z", marquee: "M4 4h3M10 4h4M17 4h3v3M20 10v4M20 17v3h-3M14 20h-4M7 20H4v-3M4 14v-4M4 7V4",
    chevron: "M6 9l6 6 6-6", panel: "M3 5h18v14H3zM9 5v14", dock: "M3 5h18v14H3zM3 14h18", help: "M9.2 9a3 3 0 1 1 4.6 2.6c-1 .7-1.8 1.3-1.8 2.6M12 17.6v.4M12 2.8a9.2 9.2 0 1 0 0 18.4 9.2 9.2 0 0 0 0-18.4z",
    info: "M12 2.8a9.2 9.2 0 1 0 0 18.4 9.2 9.2 0 0 0 0-18.4zM12 11v6M12 7.4v.4", gear: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
    rj45: "M5 6h14v11h-3v2H8v-2H5zM9 6v3M12 6v3M15 6v3", fiber: "M3 12h6M15 12h6M9 9h6v6H9zM11 12h2", wifi: "M3 9.5a13 13 0 0 1 18 0M6 13a8.5 8.5 0 0 1 12 0M9 16.4a4.2 4.2 0 0 1 6 0M12 19.5v.3", plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
    phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z", usb: "M12 3v15M9 6l3-3 3 3M7 10v3l5 3M17 9v3l-5 3M12 18a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z",
    envelope: "M3 6h18v12H3zM3 7l9 7 9-7", clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.5 2", user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0", flag: "M5 21V4h11l-1.5 4L16 12H5",
    undo: "M4 9h10a6 6 0 0 1 0 12H8M4 9l4-4M4 9l4 4", expand: "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5",
};

export function glyph(name, {size = 16, cls = ""} = {}) {
    const svg = s("svg", {viewBox: "0 0 24 24", width: size, height: size, class: `itl-glyph ${cls}`.trim(), "aria-hidden": "true", focusable: "false"});
    svg.append(s("path", {d: GLYPHS[name] || GLYPHS.info, fill: name === "play" || name === "stop" ? "currentColor" : "none", stroke: "currentColor", "stroke-width": 1.9, "stroke-linecap": "round", "stroke-linejoin": "round"}));
    return svg;
}

/** Port mühitinə uyğun kiçik nişan adı (port seçici üçün). */
export function mediaGlyph(media) {
    return {rj45: "rj45", sfp: "fiber", "sfp+": "fiber", console: "terminal", usb: "usb", power: "plug", "power-out": "plug", fxo: "phone", fxs: "phone", wifi: "wifi"}[media] || "rj45";
}
