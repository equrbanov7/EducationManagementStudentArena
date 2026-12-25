// Körpü — mənzərə: səhər işığında dağ dərəsi, qaya yarğanları, yol və çay. Fon bir dəfə gizli kətana
// çəkilir; hər kadrda yalnız buludlar, su parıltısı və quşlar yenilənir.
import {CELL, COLS, ROW_MAX, ROW_MIN, SPAN} from "./truss_model.js";
import {WATER} from "./truss_fall.js";

export const PX = 30, X0 = 240, Y0 = 372;
export const sx = m => X0 + m * PX;
export const sy = m => Y0 - m * PX;
export const joint = (c, r) => ({x: sx(c * CELL), y: sy(r * CELL)});
export const RIVER_Y = sy(WATER);
const XR = sx(SPAN);

/** Təkrarlanan təsadüfi ədədlər (mənzərə hər dəfə eyni çəkilsin). */
export function seeded(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function createScene(kit, W, H) {
    const {fx} = kit;
    const back = layer(W, H, paintBack), front = layer(W, H, paintBanks);
    function layer(w, h, paint) {
        const c = document.createElement("canvas");
        c.width = w * 2; c.height = h * 2;
        const g = c.getContext("2d");
        g.scale(2, 2);
        paint(g);
        return c;
    }

    function ridge(g, rnd, base, amp, rough, fill, snow) {
        const pts = [];
        for (let x = -20; x <= W + 20; x += 10) {
            const y = base - amp * (0.5 + 0.5 * Math.sin(x * 0.0061 * rough + base)) - amp * 0.42 * Math.sin(x * 0.017 * rough + base * 2) - amp * 0.16 * Math.sin(x * 0.047 * rough + 1) - rnd() * amp * 0.09;
            pts.push([x, y]);
        }
        g.beginPath(); g.moveTo(-20, H);
        pts.forEach(p => g.lineTo(p[0], p[1])); g.lineTo(W + 20, H); g.closePath();
        g.fillStyle = fill; g.fill();
        if (!snow) return pts;
        g.save(); g.clip();
        // yamacların işıqlı və kölgəli üzləri
        pts.forEach(([x, y], i) => {
            if (i % 3) return;
            const len = 60 + rnd() * 120, lean = 18 + rnd() * 34;
            g.fillStyle = "rgba(52,84,112,.10)";
            g.beginPath(); g.moveTo(x, y); g.lineTo(x - lean, y + len); g.lineTo(x + 6, y + len * 0.9); g.closePath(); g.fill();
        });
        // qar örtüyü: zirvədən dişli kənara qədər
        const edge = x => snow - 26 + 20 * Math.sin(x * 0.045) + 11 * Math.sin(x * 0.13 + 1) + (Math.floor(x / 9) % 2 ? 9 : -7);
        g.fillStyle = "rgba(255,255,255,.9)";
        g.beginPath(); g.moveTo(-20, 0); g.lineTo(W + 20, 0);
        for (let x = W + 20; x >= -20; x -= 9) g.lineTo(x, edge(x));
        g.closePath(); g.fill();
        g.fillStyle = "rgba(120,158,188,.34)";                              // qarın kölgəli üzü
        pts.forEach(([x, y], i) => { if (i % 4 || y > snow - 40) return; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 26, y + 74); g.lineTo(x - 4, y + 70); g.closePath(); g.fill(); });
        g.restore();
        return pts;
    }
    function pine(g, x, y, h, c) {
        g.fillStyle = c;
        for (let k = 0; k < 3; k++) {
            const t = y - h + k * h * 0.26, w = h * (0.15 + k * 0.075);
            g.beginPath(); g.moveTo(x, t); g.lineTo(x + w, t + h * 0.42); g.lineTo(x - w, t + h * 0.42); g.closePath(); g.fill();
        }
    }

    function paintBack(g) {
        const rnd = seeded(7);
        const sky = g.createLinearGradient(0, 0, 0, 430);
        sky.addColorStop(0, "#9ccbe6"); sky.addColorStop(0.55, "#d9ecf2"); sky.addColorStop(1, "#fbeed6");
        g.fillStyle = sky; g.fillRect(0, 0, W, H);
        const sun = g.createRadialGradient(880, 210, 10, 880, 210, 360);
        sun.addColorStop(0, "rgba(255,248,222,.95)"); sun.addColorStop(0.12, "rgba(255,240,200,.55)"); sun.addColorStop(1, "rgba(255,236,196,0)");
        g.fillStyle = sun; g.fillRect(0, 0, W, 600);
        ridge(g, rnd, 330, 118, 1, "#9db9cd", 262);
        haze(g, 250, 390, "rgba(250,240,222,.62)");
        ridge(g, rnd, 392, 74, 1.5, "#7d9fa9");
        haze(g, 330, 440, "rgba(246,240,222,.5)");
        const hill = ridge(g, rnd, 452, 60, 1.9, "#5d8576");
        for (const [x, y] of hill) for (let k = 0; k < 3; k++) pine(g, x + rnd() * 10, y + 8 + rnd() * 60, 16 + rnd() * 10, fx.mix("#4b7466", "#6b9280", rnd()));
        haze(g, 440, 560, "rgba(222,232,214,.55)");
        // dərənin dibi: uzaq sahil və meşə
        const far = g.createLinearGradient(0, 500, 0, RIVER_Y);
        far.addColorStop(0, "#6f9a74"); far.addColorStop(1, "#8fae7f");
        g.fillStyle = far;
        g.beginPath(); g.moveTo(180, H); g.lineTo(180, 545);
        for (let x = 180; x <= 1020; x += 20) g.lineTo(x, 556 + 14 * Math.sin(x * 0.011) + rnd() * 4);
        g.lineTo(1020, H); g.closePath(); g.fill();
        for (let i = 0; i < 90; i++) { const x = 200 + rnd() * 800; pine(g, x, 566 + 14 * Math.sin(x * 0.011) + rnd() * 26, 24 + rnd() * 20, fx.mix("#355c4c", "#547f61", rnd())); }
        const shore = g.createLinearGradient(0, RIVER_Y - 14, 0, RIVER_Y + 10);
        shore.addColorStop(0, "#c9c2a6"); shore.addColorStop(1, "#a59e86");
        g.fillStyle = shore; g.beginPath(); g.moveTo(180, RIVER_Y + 8);
        for (let x = 180; x <= 1020; x += 14) g.lineTo(x, RIVER_Y - 9 + rnd() * 5);
        g.lineTo(1020, RIVER_Y + 8); g.closePath(); g.fill();
        const river = g.createLinearGradient(0, RIVER_Y, 0, H);
        river.addColorStop(0, "#8fc3c6"); river.addColorStop(0.25, "#4f969f"); river.addColorStop(1, "#1f5a68");
        g.fillStyle = river; g.fillRect(180, RIVER_Y, 840, H - RIVER_Y);
    }
    function haze(g, y0, y1, color) {
        const h = g.createLinearGradient(0, y0, 0, y1);
        h.addColorStop(0, "rgba(255,255,255,0)"); h.addColorStop(1, color);
        g.fillStyle = h; g.fillRect(0, y0, W, y1 - y0 + 200);
    }

    function paintBanks(g) {
        const rnd = seeded(21);
        for (const side of [-1, 1]) {
            const edge = side < 0 ? X0 : XR, out = side < 0 ? -10 : W + 10;
            const cliff = [[out, Y0 + 14], [edge, Y0 + 14]];
            for (let y = Y0 + 40; y < H + 20; y += 26) cliff.push([edge + side * (rnd() * 7 + (y > 600 ? -(y - 600) * 0.16 : 0)), y]);
            cliff.push([out, H + 20]);
            const path = () => { g.beginPath(); cliff.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); };
            const rock = g.createLinearGradient(edge + side * 240, 0, edge, 0);
            rock.addColorStop(0, "#8b8271"); rock.addColorStop(0.75, "#a2967f"); rock.addColorStop(1, side < 0 ? "#c0b294" : "#7d7466");
            path(); g.fillStyle = rock; g.fill();
            g.save(); path(); g.clip();
            for (let y = Y0 + 34; y < H; y += 17 + rnd() * 15) {            // laylar
                g.strokeStyle = `rgba(64,54,42,${0.14 + rnd() * 0.16})`; g.lineWidth = 1 + rnd() * 2;
                g.beginPath();
                for (let x = Math.min(edge, out) - 10; x <= Math.max(edge, out) + 10; x += 22) g.lineTo(x, y + (x - edge) * 0.05 * side + Math.sin(x * 0.05 + y) * 3);
                g.stroke();
                g.fillStyle = `rgba(255,246,222,${rnd() * 0.12})`;
                g.fillRect(Math.min(edge, out), y + 3, 260, 5 + rnd() * 7);
            }
            for (let i = 0; i < 30; i++) {                                   // çatlar
                let x = edge + side * rnd() * 230, y = Y0 + 30 + rnd() * 300;
                g.strokeStyle = "rgba(52,44,34,.26)"; g.lineWidth = 1.1; g.beginPath(); g.moveTo(x, y);
                for (let k = 0; k < 4; k++) { x += (rnd() - 0.5) * 12; y += 8 + rnd() * 9; g.lineTo(x, y); }
                g.stroke();
            }
            const deep = g.createLinearGradient(0, 520, 0, H);
            deep.addColorStop(0, "rgba(28,44,48,0)"); deep.addColorStop(1, "rgba(28,44,48,.5)");
            g.fillStyle = deep; g.fillRect(0, 520, W, 200);
            g.restore();
            // beton dayaq
            const ax = side < 0 ? edge - 62 : edge;
            const con = g.createLinearGradient(ax, 0, ax + 62, 0);
            con.addColorStop(0, "#b9bcb8"); con.addColorStop(0.5, "#dfe0dc"); con.addColorStop(1, "#a7aaa7");
            g.fillStyle = con;
            g.beginPath(); g.moveTo(ax, Y0 + 8); g.lineTo(ax + 62, Y0 + 8); g.lineTo(ax + (side < 0 ? 62 : 48), Y0 + 82); g.lineTo(ax + (side < 0 ? 14 : 0), Y0 + 82); g.closePath(); g.fill();
            g.strokeStyle = "rgba(60,66,66,.35)"; g.lineWidth = 1; g.stroke();
            g.fillStyle = "rgba(60,66,66,.18)"; g.fillRect(ax, Y0 + 8, 62, 5);
            // ot və yol
            const x0 = side < 0 ? 0 : edge, w = side < 0 ? edge : W - edge;
            g.fillStyle = "#6f9355"; g.beginPath(); g.moveTo(x0, Y0 + 26);
            for (let x = x0; x <= x0 + w; x += 7) g.lineTo(x, Y0 + 12 + (side < 0 ? (x > edge - 62 ? -9 : 0) : (x < edge + 62 ? -9 : 0)) + rnd() * 9);
            g.lineTo(x0 + w, Y0 + 2); g.lineTo(x0, Y0 + 2); g.closePath(); g.fill();
            const road = g.createLinearGradient(0, Y0 - 11, 0, Y0 + 8);
            road.addColorStop(0, "#6a7078"); road.addColorStop(1, "#3d434b");
            g.fillStyle = road; g.fillRect(x0, Y0 - 11, w, 17);
            g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(x0, Y0 - 11, w, 1.5);
            // məhəccər
            g.fillStyle = "#dfe4e8"; g.strokeStyle = "rgba(60,70,80,.5)"; g.lineWidth = 1;
            for (let x = x0 + 14; x < x0 + w - 4; x += 34) { g.fillRect(x, Y0 - 30, 4, 19); }
            g.fillRect(x0, Y0 - 32, w, 5); g.fillRect(x0, Y0 - 23, w, 3);
        }
        for (const [x, y, h] of [[30, Y0 - 9, 92], [62, Y0 - 9, 66], [1160, Y0 - 9, 100], [1118, Y0 - 9, 62]]) { g.fillStyle = "#5b4634"; g.fillRect(x - 3, y - 12, 6, 12); pine(g, x, y - 8, h, "#3f6b52"); pine(g, x - 2, y - 10, h * 0.86, "#4f7e5f"); }
    }

    const birds = [0, 1, 2, 3].map(i => ({k: i, x: 300 + i * 34, y: 150 + (i % 2) * 14}));
    return {
        background(g, t) {
            g.drawImage(back, 0, 0, W, H);
            for (let i = 0; i < 4; i++) {
                const x = ((i * 370 + t * (4 + i)) % (W + 320)) - 160, y = 96 + (i % 3) * 44;
                g.fillStyle = "rgba(255,255,255,.36)";
                for (const [dx, dy, rx, ry] of [[0, 0, 62, 13], [-34, 6, 44, 10], [36, 7, 50, 9], [6, -8, 32, 11]]) { g.beginPath(); g.ellipse(x + dx, y + dy, rx, ry, 0, 0, 6.283); g.fill(); }
            }
            g.strokeStyle = "rgba(50,70,84,.55)"; g.lineWidth = 1.6; g.lineCap = "round";
            for (const b of birds) {
                const x = ((b.x + t * 17) % (W + 100)) - 50, y = b.y + Math.sin(t * 0.7 + b.k) * 10, f = Math.sin(t * 7 + b.k * 1.3) * 5;
                g.beginPath(); g.moveTo(x - 8, y - f); g.quadraticCurveTo(x - 3, y - 2, x, y); g.quadraticCurveTo(x + 3, y - 2, x + 8, y - f); g.stroke();
            }
            river(g, t);
        },
        banks(g) { g.drawImage(front, 0, 0, W, H); },
        /** Su qatı: batan hissələrin üstündən yarımşəffaf çəkilir. */
        water(g, t) {
            g.fillStyle = "rgba(46,120,132,.42)"; g.fillRect(X0 - 14, RIVER_Y, XR - X0 + 28, H - RIVER_Y);
            g.fillStyle = "rgba(236,250,250,.6)";
            g.beginPath(); g.moveTo(X0 - 14, RIVER_Y + 2);
            for (let x = X0 - 14; x <= XR + 14; x += 12) g.lineTo(x, RIVER_Y + Math.sin(x * 0.05 + t * 2.2) * 1.5);
            for (let x = XR + 14; x >= X0 - 14; x -= 12) g.lineTo(x, RIVER_Y + 2.4 + Math.sin(x * 0.05 + t * 2.2) * 1.5);
            g.closePath(); g.fill();
        },
    };
    function river(g, t) {
        g.lineCap = "round";
        for (let i = 0; i < 46; i++) {
            const row = i % 9, y = RIVER_Y + 8 + row * 10, sp = 16 + row * 5, len = 16 + (i * 37 % 40) + row * 3;
            const x = X0 - 60 + ((i * 131 + t * sp) % (XR - X0 + 120));
            g.strokeStyle = `rgba(230,248,248,${0.1 + 0.16 * (0.5 + 0.5 * Math.sin(t * 1.3 + i))})`; g.lineWidth = 1.4 + row * 0.14;
            g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + len / 2, y + 2.5 * Math.sin(t * 2 + i), x + len, y); g.stroke();
        }
    }
}

/** Tikinti toru: düyün nöqtələri və ox adları (A–I, 1–6). */
export function drawGrid(g, draw, alpha, near) {
    if (alpha <= 0.02) return;
    g.save(); g.globalAlpha = alpha;
    g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 1; g.beginPath();
    for (let c = 0; c <= COLS; c++) { const a = joint(c, ROW_MAX), b = joint(c, ROW_MIN); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
    for (let r = ROW_MIN; r <= ROW_MAX; r++) { const a = joint(0, r), b = joint(COLS, r); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
    g.stroke();
    for (let c = 0; c <= COLS; c++) for (let r = ROW_MIN; r <= ROW_MAX; r++) {
        const p = joint(c, r), hot = near && near.c === c && near.r === r;
        g.fillStyle = hot ? "#ffffff" : "rgba(255,255,255,.85)"; g.strokeStyle = "rgba(30,58,76,.55)"; g.lineWidth = 1.2;
        g.beginPath(); g.arc(p.x, p.y, hot ? 7 : 3.2, 0, 6.283); g.fill(); g.stroke();
    }
    g.font = draw.font(13, 700); g.textAlign = "center"; g.fillStyle = "#17364a";
    for (let c = 0; c <= COLS; c++) g.fillText("ABCDEFGHI"[c], joint(c, 0).x, joint(0, ROW_MAX).y - 13);
    g.restore();
}
