// Rəqəmsal sxemlər — çap lövhəsi, elementlərin görünüşü, naqillər və məntiq analizatorunun ekranı.
import {TYPES} from "./logicgates_model.js";

export const TRAY = {x: 1050, y: 0, w: 150, h: 720};
export const BOARD = {x: 14, y: 14, w: 1024, h: 536};
export const SCOPE = {x: 14, y: 562, w: 1024, h: 146};
export const ORDER = ["and", "or", "not", "xor", "nand", "nor", "dff", "switch", "clock", "led", "seg7"];
const SIZE = {not: [80, 50], dff: [96, 84], switch: [78, 46], clock: [88, 52], led: [48, 48], seg7: [104, 142]};
export const sizeOf = type => SIZE[type] || [94, 66];
const HOT = "#ffb52b", COLD = "#5f8f7c";

export function pin(p, side, i) {
    const [w, h] = sizeOf(p.type), n = TYPES[p.type][side], gap = p.type === "seg7" ? 32 : 34;
    return {x: p.x + (side === "in" ? -w / 2 - 12 : w / 2 + 12), y: p.y + (i - (n - 1) / 2) * gap + (h > 0 ? 0 : 0)};
}
/** Naqilin nöqtələri: hamar əyri; geriyə gedən naqil elementlərin altından dolanır. */
export function route(a, b) {
    const out = [], back = b.x < a.x + 30, d = back ? 70 : Math.max(36, Math.min(150, (b.x - a.x) * 0.5));
    const lift = back ? (Math.abs(b.y - a.y) < 40 ? 86 : (b.y - a.y) * 0.18) : 0;
    const c = back ? [a, {x: a.x + d, y: a.y + lift}, {x: b.x - d, y: b.y + (Math.abs(b.y - a.y) < 40 ? 86 : -lift)}, b] : [a, {x: a.x + d, y: a.y}, {x: b.x - d, y: b.y}, b];
    let len = 0;
    for (let i = 0; i <= 30; i++) {
        const t = i / 30, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        const x = c.reduce((s, q, j) => s + q.x * k[j], 0), y = c.reduce((s, q, j) => s + q.y * k[j], 0);
        if (i) len += Math.hypot(x - out[i - 1].x, y - out[i - 1].y);
        out.push({x, y, s: len});
    }
    return {pts: out, len};
}
export function along(r, k) {
    const s = r.len * k;
    let i = 1;
    while (i < r.pts.length - 1 && r.pts[i].s < s) i++;
    const a = r.pts[i - 1], b = r.pts[i], t = (s - a.s) / (b.s - a.s || 1);
    return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t};
}

export function createDraw(kit, W, H) {
    const {draw, fx} = kit;
    const back = document.createElement("canvas");
    back.width = W * 2; back.height = H * 2;
    paintBack(back.getContext("2d"));

    function paintBack(g) {
        g.scale(2, 2);
        const desk = g.createLinearGradient(0, 0, W, H);
        desk.addColorStop(0, "#2a2f36"); desk.addColorStop(1, "#1a1e23");
        g.fillStyle = desk; g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(255,255,255,.022)"; g.lineWidth = 1;
        for (let y = 0; y < H; y += 5) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y + 2); g.stroke(); }
        // element qutusu
        const tray = g.createLinearGradient(TRAY.x, 0, W, 0);
        tray.addColorStop(0, "#3b434c"); tray.addColorStop(1, "#2f363e");
        g.fillStyle = tray; g.fillRect(TRAY.x, 0, TRAY.w, H);
        g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(TRAY.x - 5, 0, 5, H);
        const cell = H / ORDER.length;
        for (let i = 0; i < ORDER.length; i++) {
            g.fillStyle = "rgba(12,16,20,.42)"; draw.roundRect(g, TRAY.x + 7, i * cell + 4, TRAY.w - 14, cell - 7, 9); g.fill();
            g.strokeStyle = "rgba(255,255,255,.07)"; g.stroke();
        }
        // çap lövhəsi
        const {x, y, w, h} = BOARD;
        g.fillStyle = "rgba(0,0,0,.4)"; draw.roundRect(g, x + 4, y + 7, w, h, 16); g.fill();
        const pcb = g.createLinearGradient(x, y, x + w, y + h);
        pcb.addColorStop(0, "#17594a"); pcb.addColorStop(0.5, "#114639"); pcb.addColorStop(1, "#0c382e");
        g.fillStyle = pcb; draw.roundRect(g, x, y, w, h, 16); g.fill();
        g.save(); g.clip();
        g.fillStyle = "rgba(190,235,215,.17)";
        for (let gx = x + 32; gx < x + w - 20; gx += 20) for (let gy = y + 26; gy < y + h - 16; gy += 20) { g.beginPath(); g.arc(gx, gy, 1.15, 0, 6.283); g.fill(); }
        g.strokeStyle = "rgba(120,200,170,.10)"; g.lineWidth = 3;     // boyanın altındakı mis yollar
        for (let i = 0; i < 9; i++) { const yy = y + 40 + i * 58; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + 40 + i * 9, yy); g.lineTo(x + 70 + i * 9, yy + 30); g.lineTo(x + w - 90 - i * 6, yy + 30); g.lineTo(x + w - 60 - i * 6, yy); g.lineTo(x + w, yy); g.stroke(); }
        const shine = g.createLinearGradient(x, y, x + 500, y + 420);
        shine.addColorStop(0, "rgba(255,255,255,.10)"); shine.addColorStop(0.45, "rgba(255,255,255,.02)"); shine.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = shine; g.fillRect(x, y, w, h);
        g.restore();
        g.strokeStyle = "rgba(235,250,242,.35)"; g.lineWidth = 1.5; draw.roundRect(g, x + 9, y + 9, w - 18, h - 18, 9); g.stroke();
        for (const [cx, cy] of [[x + 24, y + 24], [x + w - 24, y + 24], [x + 24, y + h - 24], [x + w - 24, y + h - 24]]) {
            g.fillStyle = "#d9b45c"; g.beginPath(); g.arc(cx, cy, 10, 0, 6.283); g.fill();
            g.fillStyle = "#1a1e23"; g.beginPath(); g.arc(cx, cy, 5.5, 0, 6.283); g.fill();
        }
        g.font = draw.font(13, 700); g.fillStyle = "rgba(235,250,242,.72)"; g.textAlign = "right";
        g.fillText("MƏNTİQ LÖVHƏSİ · 5 V · 74HC", x + w - 44, y + h - 19);
        // analizatorun korpusu
        g.fillStyle = "#11151a"; draw.roundRect(g, SCOPE.x, SCOPE.y, SCOPE.w, SCOPE.h, 12); g.fill();
        g.strokeStyle = "#4b5560"; g.lineWidth = 2; g.stroke();
        g.fillStyle = "#08130f"; draw.roundRect(g, SCOPE.x + 8, SCOPE.y + 8, SCOPE.w - 16, SCOPE.h - 16, 7); g.fill();
    }

    function shape(g, type, w, h) {
        const l = -w / 2, r = w / 2, t = -h / 2, b = h / 2, bubble = type === "nand" || type === "nor" || type === "not";
        const R = bubble ? r - 10 : r;
        g.beginPath();
        if (type === "and" || type === "nand") { g.moveTo(l, t); g.lineTo(R - h / 2, t); g.arc(R - h / 2, 0, h / 2, -Math.PI / 2, Math.PI / 2); g.lineTo(l, b); g.closePath(); }
        else if (type === "not") { g.moveTo(l, t); g.lineTo(R, 0); g.lineTo(l, b); g.closePath(); }
        else { g.moveTo(l, t); g.quadraticCurveTo(R - 26, t, R, 0); g.quadraticCurveTo(R - 26, b, l, b); g.quadraticCurveTo(l + 17, 0, l, t); g.closePath(); }
    }
    const lead = (g, x1, y1, x2, y2) => { g.strokeStyle = "#cdd3d8"; g.lineWidth = 4; g.lineCap = "butt"; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };

    /** o: {out: [..], in: [..], name, hot, sel, small, t} */
    function part(g, p, o = {}) {
        const T = TYPES[p.type], [w, h] = sizeOf(p.type), l = -w / 2, r = w / 2, high = !!o.out?.[0];
        g.save(); g.translate(p.x, p.y); if (o.small) g.scale(o.small, o.small);
        if (!o.small) for (const side of ["in", "out"]) for (let i = 0; i < T[side]; i++) {
            const q = pin(p, side, i), py = q.y - p.y, px = q.x - p.x;
            lead(g, side === "in" ? px : r - 12, py, side === "in" ? l + 14 : px, py);
        }
        if (o.sel || o.hot) { g.strokeStyle = o.sel ? "#ffd64a" : "rgba(255,255,255,.7)"; g.lineWidth = 2.5; g.setLineDash(o.sel ? [] : [5, 5]); draw.roundRect(g, l - 8, -h / 2 - 8, w + 16, h + 16, 11); g.stroke(); g.setLineDash([]); }
        g.fillStyle = "rgba(0,0,0,.3)";
        if (T.gate && p.type !== "dff") { g.save(); g.translate(3, 6); shape(g, p.type, w, h); g.restore(); } else draw.roundRect(g, l + 3, -h / 2 + 6, w, h, 10);
        g.fill();
        if (p.type === "switch") {
            box(g, w, h, "#e9edf0", "#b9c1c8");
            g.fillStyle = "#2b333b"; draw.roundRect(g, l + 9, -11, w - 18, 22, 11); g.fill();
            g.fillStyle = o.on ? "#ffb52b" : "#71808d"; draw.roundRect(g, o.on ? 2 : l + 11, -9, w / 2 - 13, 18, 9); g.fill();
            g.fillStyle = "rgba(255,255,255,.55)"; draw.roundRect(g, o.on ? 5 : l + 14, -7, w / 2 - 19, 4, 2); g.fill();
            if (!o.small) { g.fillStyle = "#fff"; g.font = draw.font(13, 800); g.textAlign = "center"; g.fillText(o.on ? "1" : "0", o.on ? l + 21 : r - 21, 5); }
        } else if (p.type === "clock") {
            box(g, w, h, "#d9dee3", "#98a4af");
            g.strokeStyle = high ? "#b05a00" : "#33404c"; g.lineWidth = 3; g.lineJoin = "miter"; g.beginPath();
            for (let i = 0; i < 3; i++) { const x = l + 14 + i * 20; g.lineTo(x, 11); g.lineTo(x, -11); g.lineTo(x + 10, -11); g.lineTo(x + 10, 11); } g.lineTo(r - 12, 11); g.stroke();
        } else if (p.type === "led") {
            const on = o.lit;
            g.fillStyle = "#e7e2d6"; g.beginPath(); g.arc(0, 0, 23, 0, 6.283); g.fill();
            if (on) { const gl = g.createRadialGradient(0, 0, 8, 0, 0, 62); gl.addColorStop(0, "rgba(255,70,48,.6)"); gl.addColorStop(1, "rgba(255,70,48,0)"); g.fillStyle = gl; g.beginPath(); g.arc(0, 0, 62, 0, 6.283); g.fill(); }
            const d = g.createRadialGradient(-6, -7, 1, 0, 0, 18);
            d.addColorStop(0, on ? "#fff1e6" : "#c98d86"); d.addColorStop(0.45, on ? "#ff4b32" : "#7e2f2a"); d.addColorStop(1, on ? "#c91607" : "#481513");
            g.fillStyle = d; g.beginPath(); g.arc(0, 0, 18, 0, 6.283); g.fill();
            g.fillStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.ellipse(-6, -8, 5, 3, -0.7, 0, 6.283); g.fill();
        } else if (p.type === "seg7") {
            box(g, w, h, "#262b31", "#14171b"); seg(g, 10, 0, o.value ?? 8, o.value == null);
            if (!o.small) { g.font = draw.font(13, 700); g.fillStyle = "#c4ccd3"; g.textAlign = "left"; TYPES.seg7.pins.forEach((t, i) => g.fillText(t, l + 7, (i - 1.5) * 32 + 5)); }
        } else if (p.type === "dff") {
            box(g, w, h, "#3f4a55", "#1c232a", high);
            g.font = draw.font(14, 800); g.fillStyle = "#fff"; g.textAlign = "left"; if (!o.small) g.fillText("D", l + 10, -12); g.textAlign = "right"; if (!o.small) { g.fillText("Q", r - 10, -12); g.fillText("Q", r - 10, 23); g.fillRect(r - 21, 9, 11, 1.8); }
            g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(l, 9); g.lineTo(l + 13, 17); g.lineTo(l, 25); g.stroke();
        } else {
            shape(g, p.type, w, h);
            const c = g.createLinearGradient(0, -h / 2, 0, h / 2);
            c.addColorStop(0, "#56636f"); c.addColorStop(0.35, "#333e49"); c.addColorStop(1, "#1a2128");
            g.fillStyle = c; g.fill(); g.strokeStyle = high ? HOT : "#dfe7ee"; g.lineWidth = 2.2; g.lineJoin = "round"; g.stroke();
            if (p.type === "xor") { g.beginPath(); g.moveTo(l - 8, -h / 2); g.quadraticCurveTo(l + 9, 0, l - 8, h / 2); g.stroke(); }
            if (["nand", "nor", "not"].includes(p.type)) { g.fillStyle = "#1a2128"; g.beginPath(); g.arc(r - 5, 0, 5, 0, 6.283); g.fill(); g.stroke(); }
            g.font = draw.font(o.small ? 17 : p.type === "not" ? 13 : 15, 800); g.fillStyle = "#ffffff"; g.textAlign = "center";
            g.fillText(T.label, p.type === "not" ? -15 : T.label.length > 4 ? -3 : -4, 5);
        }
        if (!o.small) {
            for (const side of ["in", "out"]) for (let i = 0; i < T[side]; i++) {
                const q = pin(p, side, i), v = side === "in" ? o.in?.[i] : o.out?.[i];
                g.fillStyle = "#8b6a1f"; g.beginPath(); g.arc(q.x - p.x, q.y - p.y, 8, 0, 6.283); g.fill();
                g.fillStyle = v ? HOT : "#e6cf8f"; g.beginPath(); g.arc(q.x - p.x, q.y - p.y, 5.6, 0, 6.283); g.fill();
            }
            if (o.name) { g.font = draw.font(13, 700); g.fillStyle = "rgba(240,252,246,.92)"; g.textAlign = "center"; g.fillText(o.name, 0, -h / 2 - 13); }
        }
        g.restore();
    }
    function box(g, w, h, a, b, hot) {
        const c = g.createLinearGradient(0, -h / 2, 0, h / 2);
        c.addColorStop(0, a); c.addColorStop(1, b);
        g.fillStyle = c; draw.roundRect(g, -w / 2, -h / 2, w, h, 9); g.fill();
        g.strokeStyle = hot ? HOT : "rgba(255,255,255,.35)"; g.lineWidth = hot ? 2.2 : 1.2; g.stroke();
    }
    const DIG = [0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b, 0x77, 0x1f, 0x4e, 0x3d, 0x4f, 0x47];
    function seg(g, x, y, v, dim) {
        const w = 40, h = 78, s = [[-w / 2, -h / 2, w / 2, -h / 2], [w / 2, -h / 2, w / 2, 0], [w / 2, 0, w / 2, h / 2], [-w / 2, h / 2, w / 2, h / 2], [-w / 2, 0, -w / 2, h / 2], [-w / 2, -h / 2, -w / 2, 0], [-w / 2, 0, w / 2, 0]];
        g.lineCap = "round"; g.lineWidth = 8;
        s.forEach(([a, b, c, d], i) => {
            const on = !dim && DIG[v & 15] >> (6 - i) & 1, k = 7, dx = Math.sign(c - a) * k, dy = Math.sign(d - b) * k;
            g.strokeStyle = on ? "#ff4a2e" : "rgba(255,120,90,.10)"; g.beginPath(); g.moveTo(x + a + dx, y + b + dy); g.lineTo(x + c - dx, y + d - dy); g.stroke();
        });
    }

    /** Naqil: v — indiki səviyyə, head — yeni səviyyənin irəlilədiyi yer (0…1). */
    function wire(g, r, v, head, t, sel) {
        const path = () => { g.beginPath(); r.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); };
        g.lineCap = "round"; g.lineJoin = "round";
        g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 6.5; g.save(); g.translate(0, 3); path(); g.stroke(); g.restore();
        if (sel) { path(); g.strokeStyle = "#ffffff"; g.lineWidth = 9; g.stroke(); }
        const level = (hot, dash) => {
            if (dash) g.setLineDash(dash);
            path();
            if (hot) { g.strokeStyle = "rgba(255,181,43,.26)"; g.lineWidth = 12; g.stroke(); }
            g.strokeStyle = hot ? HOT : COLD; g.lineWidth = 4.4; g.stroke();
            if (hot) { g.strokeStyle = "#ffe9b8"; g.lineWidth = 1.4; g.stroke(); }
            g.setLineDash([]);
        };
        if (head < 1) { level(!v); level(!!v, [Math.max(0.1, r.len * head), 1e4]); const p = along(r, head); g.fillStyle = "#fff8e2"; g.beginPath(); g.arc(p.x, p.y, 6.5, 0, 6.283); g.fill(); return; }
        level(!!v);
        if (v) for (let k = (t * 60 / r.len) % (70 / r.len); k < 1; k += 70 / r.len) { const p = along(r, k); g.fillStyle = "rgba(255,250,232,.95)"; g.beginPath(); g.arc(p.x, p.y, 2.6, 0, 6.283); g.fill(); }
    }

    /** Məntiq analizatoru. ch: [{name, ev: [[t, v]…], out}], now — vaxt, span — pəncərə (gecikmə vahidi). */
    function scope(g, ch, now, span, ns) {
        const x0 = SCOPE.x + 84, x1 = SCOPE.x + SCOPE.w - 22, y0 = SCOPE.y + 14, h = SCOPE.h - 44, X = t => x1 - (now - t) / span * (x1 - x0);
        g.save();
        g.strokeStyle = "rgba(120,255,190,.12)"; g.lineWidth = 1; g.beginPath();
        const st = span / 10, first = Math.ceil((now - span) / st) * st;
        g.font = draw.font(13, 600); g.fillStyle = "#8fc9ad"; g.textAlign = "center";
        for (let t = first, i = 0; t <= now; t += st, i++) { const x = X(t); g.moveTo(x, y0); g.lineTo(x, y0 + h); if (t >= 0 && x > x0 + 24 && x < x1 - 64) g.fillText(String(Math.round(t * ns)), x, y0 + h + 17); }
        g.stroke();
        g.textAlign = "right"; g.fillText("t, ns", x1, y0 + h + 17);
        if (!ch.length) { g.textAlign = "center"; g.fillText("Açar, takt və LED qoyun: siqnalları burada görünəcək.", (x0 + x1) / 2, y0 + h / 2); }
        const row = Math.min(30, h / Math.max(1, ch.length)), a = Math.min(18, row - 5);
        ch.forEach((c, i) => {
            const base = y0 + row * (i + 1) - 3, Y = v => base - v * a;
            g.font = draw.font(13, 700); g.textAlign = "right"; g.fillStyle = c.out ? "#ff8d79" : "#ffd277"; g.fillText(c.name, x0 - 14, base - a / 2 + 5);
            g.save(); g.beginPath(); g.rect(x0, y0 - 2, x1 - x0, h + 6); g.clip();
            g.strokeStyle = c.out ? "#ff6a52" : "#ffc04a"; g.lineWidth = 2; g.lineJoin = "miter"; g.beginPath();
            let v = 0;
            for (const e of c.ev) { if (e[0] <= now - span) v = e[1]; }
            g.moveTo(x0, Y(v));
            for (const [t, w] of c.ev) if (t > now - span && t <= now) { g.lineTo(X(t), Y(v)); g.lineTo(X(t), Y(w)); v = w; }
            g.lineTo(x1, Y(v)); g.stroke(); g.restore();
        });
        g.restore();
    }
    return {back: g => g.drawImage(back, 0, 0, W, H), part, wire, scope, cell: H / ORDER.length, HOT};
}
