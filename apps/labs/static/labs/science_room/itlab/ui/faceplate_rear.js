// İT laboratoriyası — arxa panellər (PSU modulları, ventilyatorlar, arxa portlar, PDU/UPS rozetkaları,
// patch panelin arxa kontakt blokları) və rəfin yan dirəyinə bərkidilən şaquli (0U) PDU.
import {s} from "./dom.js";
import * as K from "./faceplate_parts.js";

const CAGE = new Set(["sfp", "sfp+"]);

function sticker(B, x, y) {
    const dev = B.dev;
    const mac = dev.ports.find(p => p.mac)?.mac || "";
    const g = s("g", {class: "itl-rack-sticker"}, s("rect", {x, y, width: 46, height: 15, rx: 0.8, fill: "#f4f4ee", stroke: "#00000040", "stroke-width": 0.3}));
    let bx = x + 2.5, seed = 0;
    for (const ch of dev.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    while (bx < x + 43) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const w = 0.5 + (seed >>> 30) * 0.4;
        g.append(s("rect", {x: bx, y: y + 1.8, width: w, height: 5, fill: "#111"}));
        bx += w + 0.5 + ((seed >>> 27) & 3) * 0.3;
    }
    g.append(K.text(x + 23, y + 10.2, `S/N ${serialOf(dev)}`, {size: 2.6, fill: "#111", cls: "itl-rack-txt--mono"}),
        K.text(x + 23, y + 13.4, mac, {size: 2.4, fill: "#333", cls: "itl-rack-txt--mono"}));
    return g;
}

/** Determinik «seriya nömrəsi» (id-dən). */
export function serialOf(dev) {
    let h = 2166136261;
    for (const ch of `${dev.model}:${dev.id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    return `WL${(dev.model || "").replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 4)}${h.toString(36).toUpperCase().padStart(7, "0").slice(0, 7)}`;
}

/** Çıxarıla bilən qida bloku modulu (sağdan sola düzülür). */
function psuModule(B, p, x, w, portNode) {
    const {H, dev, ctx} = B, uid = ctx.uid;
    const st = dev.power.psus?.[p.id] || {};
    const g = s("g", {class: ["itl-rack-psu", st.present === false ? "itl-rack-psu--out" : ""], "data-psu": p.id});
    B.add(g);
    if (st.present === false) {
        g.append(s("rect", {x, y: 3, width: w, height: H - 6, rx: 1.2, fill: "#050607", stroke: "#3a4049", "stroke-width": 0.5, "stroke-dasharray": "3 2"}),
            K.text(x + w / 2, H / 2 + 1.6, `${p.id.toUpperCase()} — boş yuva`, {size: 3.6, fill: "#5b6570"}));
        return;
    }
    const tall = H > 60;
    g.append(s("rect", {x, y: 3, width: w, height: H - 6, rx: 1.2, fill: K.paint(uid, "silver"), stroke: "#2b3037", "stroke-width": 0.5}),
        s("rect", {x, y: 3, width: w, height: H - 6, rx: 1.2, fill: K.paint(uid, "brush")}),
        K.fan(x + (tall ? w / 2 : 17), tall ? 24 : H / 2, tall ? 17 : 13.5),
        s("path", {d: `M${x + w - 5} ${H / 2 - 9}h3.4v18h-3.4`, fill: "none", stroke: "#22262b", "stroke-width": 1.6, "stroke-linejoin": "round"}),
        K.led(x + (tall ? 8 : 35.5), tall ? H - 9 : 8.6, `psu:${p.id}`, {r: 1.6}),
        K.text(x + (tall ? 12 : 39), tall ? H - 7.4 : 10.2, p.id.toUpperCase(), {size: 3.2, anchor: "start", fill: "#22262b", bold: true}));
    const r = portNode(ctx, dev, p, x + (tall ? w / 2 : w - 24), tall ? H - 30 : H / 2 + 3.4, {k: 0.92});
    g.append(r.node);
    B.anchors[p.id] = {x: x + (tall ? w / 2 : w - 24), y: tall ? H - 30 : H / 2 + 3.4};
}

function rearPorts(B) {
    const {H} = B;
    const ports = B.ports.filter(p => p.media !== "power" && p.media !== "power-out");
    const mgmt = ports.filter(p => ["bmc", "mgmt"].includes(p.role) || p.media === "console");
    const rj = ports.filter(p => p.media === "rj45" && !mgmt.includes(p));
    const cages = ports.filter(p => CAGE.has(p.media));
    const misc = ports.filter(p => !mgmt.includes(p) && !rj.includes(p) && !cages.includes(p));
    const cy = H / 2 + 2.4;
    let x = B.x + 4;
    const label = (cx, str, fill) => B.add(K.text(cx, cy - 8.6, str, {size: 3, fill: fill || "#9aa5b1"}));
    for (const p of mgmt) {
        B.port(p, x + 7, cy);
        label(x + 7, p.media === "console" ? "CON" : p.role.toUpperCase(), p.role === "bmc" ? "#8ad6a0" : null);
        x += 17.5;
    }
    if (mgmt.length) x += 4;
    if (rj.length > 8) {
        const cols = Math.ceil(rj.length / 2);
        rj.forEach((p, i) => {
            const c = Math.floor(i / 2), up = i % 2 === 0;
            B.port(p, x + c * 14.6 + 7.3, up ? H / 2 - 6.6 : H / 2 + 6.2, {flip: up});
        });
        x += cols * 14.6 + 6;
    } else {
        for (const p of rj) { B.port(p, x + 7.3, cy); label(x + 7.3, p.id); x += 16.6; }
        if (rj.length) x += 4;
    }
    for (const p of cages) {
        B.port(p, x + 8, cy);
        label(x + 8, p.id, "#8fb6f0");
        B.add(K.led(x + 8, cy + 7.6, `link:${p.id}`, {tri: 1}));
        x += 18.5;
    }
    if (cages.length) x += 4;
    for (const p of misc) {
        const vga = p.role === "vga";
        const r = B.port(p, x + (vga ? 13 : 6.5), cy);
        label(x + (vga ? 13 : 6.5), vga ? "VGA" : p.role === "kvm" ? p.id : "USB");
        x += r.w + 4.5;
    }
    B.x = x + 2;
}

function outletRow(B, outs) {
    if (!outs.length) return;
    const {H} = B, two = H > 60 && outs.length > 4, cols = two ? Math.ceil(outs.length / 2) : outs.length, pitch = 27.5;
    const x0 = B.x + 6;
    B.add(s("rect", {x: x0 - 2, y: two ? 5 : H / 2 - 13.5, width: cols * pitch + 4, height: two ? H - 10 : 29, rx: 1.6, fill: "#0b0d0f", stroke: "#3a4049", "stroke-width": 0.5}));
    outs.forEach((p, i) => {
        const c = two ? i % cols : i, r = two ? Math.floor(i / cols) : 0;
        const cx = x0 + c * pitch + pitch / 2, cy = two ? H * 0.27 + r * H * 0.46 : H / 2 + 2.2;
        B.port(p, cx, cy, {k: 0.9});
        B.add(K.text(cx - 6, cy - 9.6, p.id.replace(/\D/g, ""), {size: 3.4, fill: "#c5ced8", bold: true}), K.led(cx + 6, cy - 10.8, `out:${p.id}`, {r: 1.1}));
    });
    B.x = x0 + cols * pitch + 6;
}

/** Arxa panel. deps = {chassis, portNode} (dövri import olmasın deyə faceplate.js ötürür). */
export function drawRear(B, deps) {
    const {dev, W, H, ctx} = B, uid = ctx.uid;
    deps.chassis(B, {dark: dev.kind === "patchpanel" || dev.kind === "pdu"});
    if (dev.kind === "patchpanel") {                                 // arxa: IDC kontakt blokları (üfüqi kabel bura «vurulur»)
        const ports = B.ports, pitch = 16.4, groups = Math.ceil(ports.length / 6);
        const total = ports.length * pitch + (groups - 1) * 7, x0 = (W - total) / 2, cy = H / 2 + 2;
        ports.forEach((p, i) => {
            const cx = x0 + i * pitch + Math.floor(i / 6) * 7 + pitch / 2;
            const g = s("g", {class: "itl-rack-port", "data-dev": dev.id, "data-port": p.id, "data-media": p.media, tabindex: -1, role: "button", "aria-label": `${dev.name} — ${p.id} (arxa)`},
                s("rect", {x: cx - 6.6, y: cy - 9, width: 13.2, height: 18, rx: 0.8, fill: "#e7e2cf", stroke: "#7d7767", "stroke-width": 0.4}),
                s("rect", {x: cx - 5.2, y: cy - 6.6, width: 10.4, height: 13.2, fill: K.paint(uid, "idc")}));
            const link = p.link ? ctx.lab.world.links[p.link] : null;
            if (link) {
                g.append(s("rect", {x: cx - 5.6, y: cy - 2.2, width: 11.2, height: 4.4, rx: 2, fill: K.cableStyle(ctx.lab, link.cable).color, stroke: "#00000066", "stroke-width": 0.4}));
                g.setAttribute("data-link", link.id);
            }
            g.append(s("rect", {class: "itl-rack-port__ring", x: cx - 7.8, y: cy - 10.2, width: 15.6, height: 20.4, rx: 1.6}));
            B.add(g, K.text(cx, cy + 14.4, p.id.replace("R", ""), {size: 3, fill: "#9aa5b1"}));
            B.anchors[p.id] = {x: cx, y: cy};
        });
        B.add(K.text(26, 6.6, "ARXA — üfüqi kabellər", {size: 3, anchor: "start", fill: "#7d8793"}));
        return;
    }
    B.add(s("circle", {cx: 26, cy: H - 7.5, r: 2.4, fill: "#c9a227", stroke: "#5c4a12", "stroke-width": 0.4}), K.text(31, H - 6.2, "⏚", {size: 4.2, anchor: "start", fill: "#93a0ad"}));
    const provider = dev.kind === "pdu" || dev.kind === "ups";
    const inlets = B.ports.filter(p => p.media === "power");
    if (provider) {
        B.x = 34;
        if (dev.kind === "ups") B.add(K.text(B.x + 2, 9, B.model.line || "UPS", {size: 4.2, anchor: "start", bold: true, fill: "#c5ced8"}));
        outletRow(B, B.ports.filter(p => p.media === "power-out"));
        rearPorts(B);
        const ix = W - 60;
        for (const p of inlets) {
            B.port(p, ix, H / 2 + 1.5);
            B.add(K.text(ix, H / 2 - 12.4, "GİRİŞ", {size: 3.4, bold: true, fill: "#e4eaf0"}),
                s("rect", {class: "itl-rack-feedtag", "data-led": "feed", "data-s": "off", x: ix - 38, y: H / 2 - 7.5, width: 17, height: 15, rx: 1.6}),
                K.text(ix - 29.5, H / 2 + 4.2, "", {size: 9, key: "feed", bold: true, fill: "#fff"}));
        }
        if (dev.kind === "pdu") {
            B.add(s("g", {class: "itl-rack-breaker", "data-act": "power", role: "button", tabindex: -1},
                s("rect", {x: W - 128, y: H / 2 - 11, width: 20, height: 22, rx: 1.6, fill: "#22262b", stroke: "#59616b", "stroke-width": 0.5}),
                s("rect", {class: "itl-rack-breaker__sw", "data-led": "breaker", "data-s": "off", x: W - 124.5, y: H / 2 - 8, width: 13, height: 16, rx: 1.2})),
                K.text(W - 118, H / 2 + 16.6, "AVTOMAT", {size: 2.6, fill: "#7d8793"}));
        }
        return;
    }
    // PSU modulları sağda
    const tall = H > 60, pw = tall ? 62 : 78;
    let right = W - 22;
    for (const p of [...inlets].reverse()) { right -= pw; psuModule(B, p, right, pw, deps.portNode); right -= 3; }
    B.right = right - 2;
    B.x = 38;
    rearPorts(B);
    // ortada: ventilyatorlar + seriya etiketi
    const room = B.right - B.x;
    const active = (B.model.watts?.max || 0) > 0;
    let fx = B.x + 6;
    if (room > 62) { B.add(sticker(B, B.x + 6, H > 60 ? H - 22 : H / 2 - 7.5)); if (H <= 60) fx += 52; }
    if (active) {
        const r = Math.min(15, H / 2 - 5.5);
        const n = Math.max(0, Math.min(4, Math.floor((B.right - fx - 4) / (2 * r + 5))));
        for (let i = 0; i < n; i++) {                              // sistem ventilyator modulları (isti dəyişmə: «Fiziki» tabı)
            const f = K.fan(fx + r + i * (2 * r + 5), H > 60 ? 22 : H / 2, r);
            f.classList.add("itl-rack-fan--sys");
            f.setAttribute("data-fan", String(i + 1));
            B.add(f);
        }
        if (n) B.add(K.led(fx + n * (2 * r + 5) + 2, 7.5, "fan", {r: 1.3}), K.text(fx + n * (2 * r + 5) + 5, 9, "FAN", {size: 2.8, anchor: "start", fill: "#93a0ad"}));
    }
}

/** Şaquli (0U) PDU: w × h zolaq; çıxışlar yuxarıdan aşağı, giriş aşağıda. → {node, w, h, anchors} */
export function drawVerticalPdu(ctx, dev, h, portNode) {
    const w = 50, uid = ctx.uid;
    const g = s("g", {class: "itl-rack-face itl-rack-face--pdu itl-rack-face--vertical"});
    const anchors = {};
    g.append(s("rect", {class: "itl-rack-face__body", x: 0, y: 0, width: w, height: h, rx: 3, fill: K.paint(uid, "black"), stroke: "#0a0c0e", "stroke-width": 0.8}),
        s("rect", {x: 0, y: 0, width: w, height: h, rx: 3, fill: K.paint(uid, "brush")}),
        K.screw(w / 2, 9, 2.6), K.screw(w / 2, h - 9, 2.6),
        s("rect", {class: "itl-rack-feedtag", "data-led": "feed", "data-s": "off", x: 7, y: 20, width: 36, height: 30, rx: 3}),
        K.text(w / 2, 43, "", {size: 22, key: "feed", bold: true, fill: "#fff"}),
        s("rect", {x: 5, y: 56, width: 40, height: 22, rx: 1.4, fill: "#0a0c0e", stroke: "#3c434b", "stroke-width": 0.5}),
        K.text(w / 2, 72, "", {size: 12, key: "amps", cls: "itl-rack-txt--seg", fill: "#ff5d4a"}),
        K.text(w / 2, 84.5, "A", {size: 4, fill: "#7d8793"}),
        s("g", {class: "itl-rack-breaker", "data-act": "power", role: "button", tabindex: -1},
            s("rect", {x: 12, y: 90, width: 26, height: 30, rx: 2, fill: "#22262b", stroke: "#59616b", "stroke-width": 0.6}),
            s("rect", {class: "itl-rack-breaker__sw", "data-led": "breaker", "data-s": "off", x: 16.5, y: 94, width: 17, height: 22, rx: 1.4})));
    const outs = dev.ports.filter(p => p.media === "power-out"), inlet = dev.ports.find(p => p.media === "power");
    const y0 = 150, y1 = h - 120, pitch = outs.length > 1 ? (y1 - y0) / (outs.length - 1) : 0;
    outs.forEach((p, i) => {
        const cy = y0 + i * pitch;
        const r = portNode(ctx, dev, p, w / 2, cy, {k: 1});
        g.append(r.node, K.text(8, cy - 12, p.id.replace(/\D/g, ""), {size: 5, fill: "#c5ced8", bold: true}), K.led(w - 8, cy - 13.5, `out:${p.id}`, {r: 1.5}));
        anchors[p.id] = {x: w / 2, y: cy};
    });
    if (inlet) {
        const r = portNode(ctx, dev, inlet, w / 2, h - 50, {k: 1});
        g.append(r.node, K.text(w / 2, h - 68, "GİRİŞ", {size: 4.6, bold: true, fill: "#e4eaf0"}));
        anchors[inlet.id] = {x: w / 2, y: h - 50};
    }
    g.append(K.text(w / 2, 133, String(dev.name).slice(0, 9), {size: 6.4, bold: true, fill: "#e4eaf0"}), s("rect", {x: 0, y: 0, width: w, height: h, rx: 3, fill: K.paint(uid, "gloss"), "pointer-events": "none"}),
        s("rect", {class: "itl-rack-face__sel", x: -1.5, y: -1.5, width: w + 3, height: h + 3, rx: 4, "pointer-events": "none"}));
    return {node: g, w, h, anchors};
}
