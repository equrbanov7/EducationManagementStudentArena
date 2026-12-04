// İT laboratoriyası — cihaz ön/arxa panellərinin SVG «detalları» (yuvalar, LED-lər, vintlər, barmaqlıqlar).
// Ölçü vahidi ≈ millimetr: 1U = 44,45; 19" panel = 482,6. Rənglər avadanlıq rəngidir (mövzu tokeni deyil);
// LED-lərin rəngi CSS-dədir ([data-s] atributu ilə) — beləcə vəziyyət dəyişəndə yalnız atribut yenilənir.
import {s} from "./dom.js";

export const U = 44.45;
export const FACE_W = 482.6;

export const CABLE_STYLE = {
    "cat6": {color: "#2f8fe6", w: 5.2},
    "cat6x": {color: "#f08a24", w: 5.2, stripe: "#fff4e0"},
    "fiber-mm": {color: "#19c5c9", w: 3.2},
    "fiber-sm": {color: "#f5d21f", w: 3.2},
    "dac": {color: "#1a1d21", w: 5.8, edge: "#59626e"},
    "console": {color: "#8fd3f4", w: 7.5, flat: true},
    "power-c13": {color: "#101215", w: 8.6, edge: "#4a525d"},
    "phone-rj11": {color: "#d7dbe0", w: 3.6},
};
export function cableStyle(lab, key) {
    return CABLE_STYLE[key] || {color: lab?.cables?.[key]?.color || "#9aa3ad", w: 5};
}

const SFP_LATCH = {"sfp-sx": "#1c1f23", "sfp-lx": "#2f6fd6", "sfp-t": "#c9a227", "sfpp-sr": "#d9cfa8", "sfpp-lr": "#1f4fa8"};

/** Bir SVG kökü üçün qradiyent və naxışlar. uid — sənəddə unikal prefiks (bir neçə SVG eyni vaxtda ola bilər). */
export function defs(uid) {
    const grad = (id, x2, y2, stops) => s("linearGradient", {id: `${uid}-${id}`, x1: 0, y1: 0, x2, y2},
        stops.map(([o, c, a]) => s("stop", {offset: o, "stop-color": c, "stop-opacity": a ?? 1})));
    const pat = (id, w, h, kids) => s("pattern", {id: `${uid}-${id}`, width: w, height: h, patternUnits: "userSpaceOnUse"}, kids);
    return s("defs", null,
        grad("steel", 0, 1, [[0, "#3b434e"], [0.08, "#2c333c"], [0.9, "#22282f"], [1, "#171b20"]]),
        grad("black", 0, 1, [[0, "#30353b"], [0.1, "#1e2226"], [0.92, "#16191c"], [1, "#0c0e10"]]),
        grad("silver", 0, 1, [[0, "#dfe5eb"], [0.15, "#aab3bd"], [0.6, "#8c96a2"], [1, "#69727d"]]),
        grad("cage", 0, 1, [[0, "#e3e8ed"], [0.5, "#a9b2bc"], [1, "#7b8590"]]),
        grad("frame", 1, 0, [[0, "#0f1215"], [0.2, "#2a3038"], [0.5, "#343b45"], [0.8, "#2a3038"], [1, "#0f1215"]]),
        grad("cavity", 1, 0, [[0, "#050607"], [0.5, "#0d1014"], [1, "#050607"]]),
        grad("rail", 1, 0, [[0, "#6f7883"], [0.5, "#a3acb6"], [1, "#5b636d"]]),
        grad("lcd", 0, 1, [[0, "#0b2a3a"], [1, "#06202c"]]),
        grad("wood", 0, 1, [[0, "#6b5646"], [1, "#4a3a2e"]]),
        grad("gloss", 0, 1, [[0, "#ffffff", 0.16], [0.35, "#ffffff", 0.02], [1, "#000000", 0.12]]),
        grad("wall", 0, 1, [[0, "#141d28"], [1, "#101820"]]),
        pat("vent", 9, 5, [s("rect", {x: 0.8, y: 1.2, width: 7.2, height: 2.4, rx: 1.2, fill: "#07090b"})]),
        pat("hex", 5, 4.4, [s("circle", {cx: 1.25, cy: 1.1, r: 1.05, fill: "#06080a"}), s("circle", {cx: 3.75, cy: 3.3, r: 1.05, fill: "#06080a"})]),
        pat("mesh", 7, 7, [s("circle", {cx: 3.5, cy: 3.5, r: 2.2, fill: "#000", "fill-opacity": 0.55})]),
        pat("holes", 16, U, [0, 1, 2].map(i => s("rect", {x: 5.2, y: 4.6 + i * 14.8, width: 5.6, height: 5.6, rx: 0.6, fill: "#0a0c0e"}))),
        pat("brush", 40, 1.6, [s("rect", {x: 0, y: 0, width: 40, height: 0.5, fill: "#fff", "fill-opacity": 0.035})]),
        pat("floor", 600, 600, [s("rect", {x: 0, y: 0, width: 600, height: 600, fill: "#1a232e"}),
            s("path", {d: "M0 0H600M0 0V600", stroke: "#0c1218", "stroke-width": 5})]),
        pat("idc", 7, 12, [s("rect", {x: 1.4, y: 1, width: 1.6, height: 10, fill: "#d6dbe0"}), s("rect", {x: 4.4, y: 1, width: 1.6, height: 10, fill: "#b9c0c7"})]),
    );
}
export const paint = (uid, name) => `url(#${uid}-${name})`;

export function text(x, y, str, opts = {}) {
    return s("text", {x, y, class: ["itl-rack-txt", opts.cls], "font-size": opts.size || 4.2, "text-anchor": opts.anchor || "middle",
        fill: opts.fill || "#c5ced8", "font-weight": opts.bold ? 700 : null, "data-txt": opts.key || null}, str);
}

/** LED: key — vəziyyət açarı (məs. "pwr", "link:Gi0/1"); rəngi CSS [data-s] verir. */
export function led(x, y, key, opts = {}) {
    const attrs = {class: ["itl-rack-led", opts.cls], "data-led": key, "data-s": "off"};
    if (opts.rect) return s("rect", {...attrs, x: x - opts.rect[0] / 2, y: y - opts.rect[1] / 2, width: opts.rect[0], height: opts.rect[1], rx: 0.4});
    if (opts.tri) return s("path", {...attrs, d: `M${x - 1.6} ${y + (opts.tri > 0 ? -1.2 : 1.2)}h3.2l-1.6 ${opts.tri > 0 ? 2.4 : -2.4}z`});
    return s("circle", {...attrs, cx: x, cy: y, r: opts.r || 1.5});
}

export function screw(x, y, r = 3.1) {
    return s("g", {class: "itl-rack-screw"},
        s("circle", {cx: x, cy: y, r, fill: "#aeb6bf", stroke: "#3c434b", "stroke-width": 0.5}),
        s("path", {d: `M${x - r * 0.6} ${y}h${r * 1.2}M${x} ${y - r * 0.6}v${r * 1.2}`, stroke: "#4a525b", "stroke-width": 0.7}));
}

export function vent(uid, x, y, w, h, kind = "vent") {
    return s("rect", {x, y, width: w, height: h, rx: 1.2, fill: paint(uid, kind), stroke: "#0a0c0e", "stroke-width": 0.4});
}

/** Ventilyator barmaqlığı (arxa panel). */
export function fan(x, y, r) {
    const g = s("g", {class: "itl-rack-fan"}, s("circle", {cx: x, cy: y, r, fill: "#0a0c0e", stroke: "#3a4049", "stroke-width": 0.8}));
    for (const k of [0.3, 0.55, 0.8]) g.append(s("circle", {cx: x, cy: y, r: r * k, fill: "none", stroke: "#3a4049", "stroke-width": 0.7}));
    g.append(s("path", {d: `M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}`, stroke: "#3a4049", "stroke-width": 0.7}),
        s("circle", {cx: x, cy: y, r: r * 0.16, fill: "#4a525b"}));
    return g;
}

// ── yuvalar: hər biri (cx, cy) mərkəzinə çəkilir və {node, w, h} qaytarır ──

/** RJ45 yuvası. flip=true → dilçək yuxarıda (ikiqat sıranın üst sırası). tint — çərçivə rəngi (konsol: açıq mavi). */
export function rj45(cx, cy, opts = {}) {
    const w = opts.w || 13.4, h = opts.h || 11, f = opts.flip ? -1 : 1;
    const ow = w - 2.8, oh = h - 4.4;                               // açıqlıq
    const oy = cy - f * 0.9;
    const g = s("g", null,
        s("rect", {x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 0.9, fill: opts.tint || "#23272c", stroke: opts.edge || "#4d555e", "stroke-width": 0.5}),
        s("rect", {x: cx - ow / 2, y: oy - oh / 2, width: ow, height: oh, fill: "#050607"}),
        s("rect", {x: cx - 2.5, y: f > 0 ? oy + oh / 2 - 0.1 : oy - oh / 2 - 1.9, width: 5, height: 2, fill: "#050607"}));
    const py = f > 0 ? oy - oh / 2 + 0.3 : oy + oh / 2 - 2.3;
    for (let i = 0; i < 8; i++) g.append(s("rect", {x: cx - ow / 2 + 1 + i * ((ow - 2.6) / 7), y: py, width: 0.6, height: 2, fill: "#c9a227"}));
    return {node: g, w, h, ledY: cy + f * (h / 2 - 1.1), ledDx: w / 2 - 1.9};
}

/** RJ11 (telefon) yuvası — RJ45-dən ensiz, 4 kontakt. */
export function rj11(cx, cy, opts = {}) {
    const w = 10.4, h = 10.4, ow = 7, oh = 5.6;
    const g = s("g", null,
        s("rect", {x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 0.9, fill: opts.tint || "#2a2e33", stroke: "#4d555e", "stroke-width": 0.5}),
        s("rect", {x: cx - ow / 2, y: cy - oh / 2 - 0.8, width: ow, height: oh, fill: "#050607"}),
        s("rect", {x: cx - 1.8, y: cy + oh / 2 - 0.9, width: 3.6, height: 1.8, fill: "#050607"}));
    for (let i = 0; i < 4; i++) g.append(s("rect", {x: cx - 2.4 + i * 1.4, y: cy - oh / 2 - 0.5, width: 0.6, height: 1.8, fill: "#c9a227"}));
    return {node: g, w, h};
}

/** SFP/SFP+ yuvası; sfpKey verilibsə modul taxılıdır. */
export function cage(uid, cx, cy, opts = {}) {
    const w = 14, h = 9.4;
    const g = s("g", null,
        s("rect", {x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 0.5, fill: paint(uid, "cage"), stroke: "#59616b", "stroke-width": 0.45}),
        s("rect", {x: cx - w / 2 + 1, y: cy - h / 2 + 1, width: w - 2, height: h - 2, fill: "#07090b"}));
    if (!opts.sfp) {
        for (let i = 0; i < 5; i++) g.append(s("rect", {x: cx - w / 2 + 1.8 + i * 2.3, y: cy - h / 2 + 1, width: 1.1, height: 0.9, fill: "#8d96a0"}));
        return {node: g, w, h};
    }
    const latch = SFP_LATCH[opts.sfp] || "#444";
    g.append(s("rect", {x: cx - w / 2 + 1.2, y: cy - h / 2 + 1.2, width: w - 2.4, height: h - 2.4, rx: 0.4, fill: "#b8c0c9", stroke: "#6d7680", "stroke-width": 0.3}),
        s("rect", {x: cx - w / 2 + 1.2, y: cy + h / 2 - 2.6, width: w - 2.4, height: 1.4, fill: latch}));
    if (opts.sfp === "sfp-t") {
        g.append(s("rect", {x: cx - 4.4, y: cy - h / 2 + 1.9, width: 8.8, height: 4, fill: "#050607"}));
        for (let i = 0; i < 8; i++) g.append(s("rect", {x: cx - 3.7 + i * 0.95, y: cy - h / 2 + 2.1, width: 0.45, height: 1.4, fill: "#c9a227"}));
    } else {
        for (const dx of [-2.9, 2.9]) {
            g.append(s("rect", {x: cx + dx - 2.2, y: cy - h / 2 + 1.9, width: 4.4, height: 4, rx: 0.4, fill: "#0b0d10"}),
                s("circle", {cx: cx + dx, cy: cy - h / 2 + 3.9, r: 1, fill: "#2a3037", stroke: "#e8edf2", "stroke-width": 0.3}));
        }
    }
    return {node: g, w, h};
}

export function usbA(cx, cy) {
    const w = 13, h = 5.6;
    return {w, h, node: s("g", null,
        s("rect", {x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 0.5, fill: "#b9c1ca", stroke: "#59616b", "stroke-width": 0.4}),
        s("rect", {x: cx - w / 2 + 1, y: cy - h / 2 + 1, width: w - 2, height: h - 2, fill: "#07090b"}),
        s("rect", {x: cx - w / 2 + 1.6, y: cy - 0.2, width: w - 3.2, height: 1.5, fill: "#e8edf2"}))};
}

export function vga(cx, cy) {
    const w = 18, h = 8.4;
    const g = s("g", null,
        s("path", {d: `M${cx - w / 2} ${cy - h / 2}h${w}l-1.8 ${h}h${-(w - 3.6)}z`, fill: "#2456a6", stroke: "#9fb4d6", "stroke-width": 0.5}));
    for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) g.append(s("circle", {cx: cx - 5 + i * 2.5 + (r % 2 ? 1.2 : 0), cy: cy - 2 + r * 2, r: 0.5, fill: "#0b1730"}));
    g.append(s("circle", {cx: cx - w / 2 - 2.4, cy, r: 1.6, fill: "#aeb6bf"}), s("circle", {cx: cx + w / 2 + 2.4, cy, r: 1.6, fill: "#aeb6bf"}));
    return {node: g, w: w + 8, h};
}

/** C14 giriş (cihazın PSU-su, PDU/UPS girişi). */
export function c14(cx, cy, k = 1) {
    const w = 24 * k, h = 17 * k;
    const g = s("g", null,
        s("rect", {x: cx - w / 2 - 2, y: cy - h / 2 - 2, width: w + 4, height: h + 4, rx: 1.6, fill: "#15181b", stroke: "#3c434b", "stroke-width": 0.5}),
        s("path", {d: `M${cx - w / 2 + 3 * k} ${cy - h / 2}h${w - 6 * k}l${3 * k} ${3 * k}v${h - 3 * k}h${-w}v${-(h - 3 * k)}z`, fill: "#050607", stroke: "#2b3037", "stroke-width": 0.5}));
    for (const dx of [-6.5, 0, 6.5]) g.append(s("rect", {x: cx + dx * k - 1 * k, y: cy - 3 * k + (dx === 0 ? -1.6 * k : 1 * k), width: 2 * k, height: 6 * k, fill: "#c5ccd4"}));
    return {node: g, w: w + 4, h: h + 4};
}

/** C13 çıxış (PDU/UPS rozetkası). */
export function c13(cx, cy, k = 1) {
    const w = 22 * k, h = 15.5 * k;
    const g = s("g", null,
        s("rect", {x: cx - w / 2 - 1.6, y: cy - h / 2 - 1.6, width: w + 3.2, height: h + 3.2, rx: 1.4, fill: "#101214", stroke: "#3c434b", "stroke-width": 0.5}),
        s("path", {d: `M${cx - w / 2 + 2.6 * k} ${cy - h / 2}h${w - 5.2 * k}l${2.6 * k} ${2.6 * k}v${h - 2.6 * k}h${-w}v${-(h - 2.6 * k)}z`, fill: "#1b1e22", stroke: "#343a42", "stroke-width": 0.5}));
    for (const dx of [-6, 0, 6]) g.append(s("rect", {x: cx + dx * k - 0.9 * k, y: cy - 2.6 * k + (dx === 0 ? -1.6 * k : 1 * k), width: 1.8 * k, height: 5.2 * k, rx: 0.3, fill: "#040506"}));
    return {node: g, w: w + 3.2, h: h + 3.2};
}

/** Taxılmış kabelin ucluğu (porta öndən baxanda görünən hissə) + aşağı sallanan qısa kabel parçası. */
export function plug(cx, cy, media, style, opts = {}) {
    const g = s("g", {class: "itl-rack-plug"});
    const col = style.color, edge = style.edge || "#00000055";
    if (opts.stub !== false) {
        g.append(s("path", {class: "itl-rack-plug__stub", d: `M${cx} ${cy}v${opts.stubLen || 13}`, stroke: col, "stroke-width": style.w * 0.85, "stroke-linecap": "round"}));
    }
    if (media === "power" || media === "power-out") {
        g.append(s("rect", {x: cx - 12.5, y: cy - 9, width: 25, height: 18, rx: 3.2, fill: "#17191c", stroke: "#4a525d", "stroke-width": 0.6}),
            s("rect", {x: cx - 8, y: cy - 5.5, width: 16, height: 11, rx: 2, fill: "#0a0b0d", stroke: "#2d3239", "stroke-width": 0.5}),
            s("circle", {cx, cy, r: style.w / 2, fill: col, stroke: "#4a525d", "stroke-width": 0.5}));
    } else if (media === "sfp" || media === "sfp+") {
        if (opts.dac) {
            g.append(s("rect", {x: cx - 6, y: cy - 3.6, width: 12, height: 7.2, rx: 0.8, fill: "#22262b", stroke: "#59626e", "stroke-width": 0.4}),
                s("rect", {x: cx - 2.4, y: cy + 2.4, width: 4.8, height: 3.4, rx: 1, fill: "#2f6fd6"}));
        } else if (opts.copper) {
            g.append(s("rect", {x: cx - 4.6, y: cy - 3.4, width: 9.2, height: 5, rx: 0.8, fill: col, stroke: edge, "stroke-width": 0.4}));
        } else {
            for (const dx of [-2.9, 2.9]) g.append(s("rect", {x: cx + dx - 2.3, y: cy - 3.6, width: 4.6, height: 5.2, rx: 0.7, fill: col, stroke: "#00000066", "stroke-width": 0.35}));
            g.append(s("rect", {x: cx - 5.2, y: cy - 4.2, width: 10.4, height: 1.3, rx: 0.5, fill: "#f1f4f7", "fill-opacity": 0.85}));
        }
    } else if (media === "usb") {
        g.append(s("rect", {x: cx - 6.8, y: cy - 3.4, width: 13.6, height: 6.8, rx: 1, fill: "#2a2e33", stroke: "#5a626c", "stroke-width": 0.4}),
            s("rect", {x: cx - 3, y: cy - 1.4, width: 6, height: 2.8, rx: 0.6, fill: col}));
    } else {
        const w = media === "rj45" || media === "console" ? 10.4 : 7.2;
        g.append(s("rect", {x: cx - w / 2, y: cy - 4.4, width: w, height: 8.2, rx: 1.3, fill: col, stroke: edge, "stroke-width": 0.45}),
            s("rect", {x: cx - w / 2 + 1.6, y: cy - 3.2, width: w - 3.2, height: 2.2, rx: 0.5, fill: "#ffffff", "fill-opacity": 0.3}));
        if (style.stripe) g.append(s("path", {d: `M${cx - w / 2 + 1} ${cy + 1.6}h${w - 2}`, stroke: style.stripe, "stroke-width": 1.1, "stroke-dasharray": "1.6 1.4"}));
    }
    return g;
}

/** Disk daşıyıcısı (isti dəyişən yuva). disk=null → boş yuva (tıxac). */
export function diskBay(uid, x, y, w, h, slot, disk) {
    const g = s("g", {class: ["itl-rack-bay", disk ? "" : "itl-rack-bay--empty"], "data-bay": slot});
    g.append(s("rect", {x, y, width: w, height: h, rx: 1.4, fill: disk ? paint(uid, "black") : "#0b0d0f", stroke: "#4a525b", "stroke-width": 0.5}));
    if (disk) {
        g.append(vent(uid, x + 16, y + 2.6, w - 34, h - 5.2, "hex"),
            s("rect", {x: x + 2, y: y + 2, width: 11, height: h - 4, rx: 1, fill: paint(uid, "silver"), stroke: "#4a525b", "stroke-width": 0.35}),
            s("rect", {x: x + 4.6, y: y + h / 2 - 3.4, width: 5.8, height: 6.8, rx: 0.9, fill: disk.type === "ssd" ? "#b3312b" : "#2b5fb3"}),
            text(x + w - 9.5, y + h / 2 + 4.6, disk.sizeGB >= 1000 ? `${Math.round(disk.sizeGB / 100) / 10}T` : `${disk.sizeGB}G`, {size: 3.3, fill: "#9aa5b1"}),
            led(x + w - 13, y + 5.4, `disk-act:${slot}`, {r: 1.25}), led(x + w - 6.5, y + 5.4, `disk-fault:${slot}`, {r: 1.25}));
    } else {
        g.append(s("rect", {x: x + 3, y: y + 3, width: w - 6, height: h - 6, rx: 1, fill: "none", stroke: "#2b3138", "stroke-width": 0.5, "stroke-dasharray": "3 2"}),
            text(x + w / 2, y + h / 2 + 1.4, "boş", {size: 3.6, fill: "#4c5661"}));
    }
    g.append(text(x + 7.4, y + h - 2.2, String(slot), {size: 2.8, fill: disk ? "#1b1f23" : "#4c5661"}));
    return g;
}

/** Güc düyməsi (LED halqalı). */
export function powerButton(cx, cy, r = 4.6) {
    return s("g", {class: "itl-rack-pbtn", "data-act": "power", role: "button", tabindex: -1},
        s("circle", {cx, cy, r: r + 1.4, fill: "#0c0e10", stroke: "#59616b", "stroke-width": 0.5}),
        s("circle", {class: "itl-rack-led itl-rack-led--ring", "data-led": "pwr", "data-s": "off", cx, cy, r, "fill-opacity": 0}),
        s("circle", {cx, cy, r: r - 1.5, fill: "#22262b", stroke: "#3c434b", "stroke-width": 0.4}),
        s("path", {d: `M${cx} ${cy - 2.3}v2.2M${cx - 1.7} ${cy - 1.3}a2.3 2.3 0 1 0 3.4 0`, fill: "none", stroke: "#aab3bd", "stroke-width": 0.7, "stroke-linecap": "round"}));
}

/** Etiket lenti (ağ yapışqan lent üzərində ad). */
export function tape(x, y, str, opts = {}) {
    const size = opts.size || 6.2, w = Math.max(18, String(str).length * size * 0.6 + 6), h = size + 3.4;
    return s("g", {class: "itl-rack-tape"},
        s("rect", {x, y, width: w, height: h, rx: 0.8, fill: opts.fill || "#f2f0e6", stroke: "#00000040", "stroke-width": 0.3}),
        s("text", {x: x + w / 2, y: y + h - 2.6, class: "itl-rack-txt itl-rack-txt--mono", "font-size": size, "text-anchor": "middle", fill: opts.ink || "#16191c", "font-weight": 700}, str));
}
