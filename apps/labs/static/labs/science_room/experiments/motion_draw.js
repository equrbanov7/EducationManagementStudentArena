// Avtomobilin hərəkəti — rəsm dəsti: səma və uzaq mənzərə (bir dəfə çəkilən təkrarlanan lövhələr),
// nəqliyyat vasitələri (şəhər avtomobili, idman avtomobili, yük maşını, velosiped), yol kənarı
// əşyaları (ağac, dirək, məsafə nişanı, svetofor, konus, qutu, top, finiş tağı).
// Maşınların koordinatı: (0, 0) — ön bamperin altındakı yol nöqtəsi; maşın sola uzanır, y yuxarı mənfidir.
import {hash} from "./motion_model.js";

const TAU = Math.PI * 2;
export const HORIZON = 410, TILE_W = 1600;
export const PAL = {
    dry: {sky: ["#4fa6ec", "#aedcf9", "#e8f6fd"], sun: 1, cloud: "255,255,255", clouds: 6, far: ["#7f9cc4", "#b4c8e2"], cap: "#f5f9fd",
        hill: ["#8ccb72", "#63a85a"], hill2: ["#6db45c", "#4c9446"], field: ["#86c56a", "#6fae58"], bank: "#79b75e", verge: ["#7cba60", "#5f9f4d"],
        road: ["#5b616b", "#474d56"], edge: "#f3f1e7", dash: "#f7f4e3", leaf: ["#2f7d3f", "#48a155", "#74c16c"], trunk: "#6f4c30", gloss: 0},
    wet: {sky: ["#6f8296", "#a9b8c6", "#d5dde4"], sun: 0, cloud: "226,232,240", clouds: 9, far: ["#6d7f95", "#98a8b9"], cap: "#dfe6ec",
        hill: ["#6ea463", "#4f8a50"], hill2: ["#56924f", "#3f7a40"], field: ["#68a55a", "#588f4c"], bank: "#5f9a53", verge: ["#5f9a53", "#4b8243"],
        road: ["#3a4049", "#2b3038"], edge: "#d9dde0", dash: "#e2e2d6", leaf: ["#27693a", "#3c8a4b", "#5aa35c"], trunk: "#5d4029", gloss: 0.5, rain: 1},
    snow: {sky: ["#a9bfd4", "#d8e4ee", "#f3f7fa"], sun: 0, cloud: "255,255,255", clouds: 8, far: ["#b7c7d9", "#e3ebf3"], cap: "#ffffff",
        hill: ["#f4f8fb", "#dbe6ef"], hill2: ["#e8f0f6", "#cfdce8"], field: ["#f6f9fc", "#e3ecf3"], bank: "#eaf1f7", verge: ["#f1f6fa", "#d9e4ee"],
        road: ["#c6d0da", "#aebbc8"], edge: "#f6f9fb", dash: "#eef3f7", leaf: ["#2f6b45", "#4d8f5e", "#f4f8fb"], trunk: "#5b4330", gloss: 0, snow: 1, frost: 1},
    ice: {sky: ["#6fa8dc", "#c4e0f5", "#eef8fd"], sun: 1, cloud: "255,255,255", clouds: 4, far: ["#9fbbd8", "#d6e6f3"], cap: "#ffffff",
        hill: ["#e6f1f8", "#c6dcec"], hill2: ["#d6e8f3", "#b5d0e4"], field: ["#e9f3f9", "#cfe2ee"], bank: "#d5e7f2", verge: ["#e2eff7", "#c3dbea"],
        road: ["#b7d9ec", "#93c1dd"], edge: "#f2fafe", dash: "#e9f6fc", leaf: ["#2f6b4d", "#4f9270", "#e8f4fa"], trunk: "#5b4330", gloss: 0.8, frost: 1},
};

export function makeArt(kit) {
    const {draw, fx} = kit;
    const tiles = {}, grads = new Map();
    const circle = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    /** Şaquli qradiyent (lokal koordinatda) — bir dəfə yaranır, sonra keşdən götürülür. */
    function vgrad(g, key, y0, y1, c0, c1) {
        let gr = grads.get(key);
        if (!gr) { gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, c0); gr.addColorStop(1, c1); grads.set(key, gr); }
        return gr;
    }

    // ── uzaq mənzərə lövhələri: dağlar (far) və təpələr (hill) ─────────────
    function tile(id, kind) {
        const key = id + kind;
        if (tiles[key]) return tiles[key];
        const p = PAL[id], h = kind === "far" ? 210 : 150, k = 1.5;
        const c = document.createElement("canvas");
        c.width = TILE_W * k; c.height = h * k;
        const g = c.getContext("2d");
        g.scale(k, k);
        const ridge = (fn, c0, c1) => {
            g.beginPath(); g.moveTo(0, h);
            for (let x = 0; x <= TILE_W; x += 4) g.lineTo(x, h - fn((x / TILE_W) * TAU));
            g.lineTo(TILE_W, h); g.closePath();
            const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, c0); gr.addColorStop(1, c1);
            g.fillStyle = gr; g.fill();
        };
        if (kind === "far") {
            const m1 = a => 62 + 58 * Math.abs(Math.sin(1.5 * a + 1.3)) + 34 * Math.abs(Math.sin(3.5 * a + 0.4)) + 12 * Math.sin(9 * a + 2) + 5 * Math.sin(23 * a);
            const m2 = a => 40 + 44 * Math.abs(Math.sin(2.5 * a + 2.6)) + 16 * Math.sin(5 * a + 1) + 6 * Math.sin(17 * a + 3);
            ridge(m1, p.far[0], p.far[1]);
            g.save(); g.clip();                                         // qar papaqları
            g.fillStyle = p.cap; g.globalAlpha = 0.9;
            g.beginPath(); g.moveTo(0, 0);
            for (let x = 0; x <= TILE_W; x += 6) g.lineTo(x, h - 118 - 7 * Math.sin(x * 0.23) - 5 * Math.sin(x * 0.071));
            g.lineTo(TILE_W, 0); g.closePath(); g.fill();
            g.restore();
            g.globalAlpha = 0.85; ridge(m2, fx.mix(p.far[0], p.far[1], 0.45), p.far[1]); g.globalAlpha = 1;
        } else {
            const h1 = a => 78 + 30 * Math.sin(2 * a + 0.5) + 14 * Math.sin(5 * a + 2) + 6 * Math.sin(11 * a + 1);
            const h2 = a => 40 + 18 * Math.sin(3 * a + 4) + 9 * Math.sin(7 * a) + 4 * Math.sin(13 * a + 2);
            ridge(h1, p.hill[0], p.hill[1]);
            for (let i = 0; i < 46; i++) {                              // uzaq ağaclar və evlər
                const x = hash(i, 3) * TILE_W, y = h - h1((x / TILE_W) * TAU) + 3 + hash(i, 4) * 26, r = 4 + hash(i, 5) * 5;
                if (i % 9 === 4) {
                    g.fillStyle = "#f8fafc"; g.fillRect(x - 8, y - 9, 16, 10);
                    g.fillStyle = p.snow ? "#e2e8f0" : "#c2553f"; g.beginPath(); g.moveTo(x - 11, y - 9); g.lineTo(x, y - 18); g.lineTo(x + 11, y - 9); g.closePath(); g.fill();
                    g.fillStyle = "#64748b"; g.fillRect(x - 2, y - 6, 4, 7);
                } else {
                    g.fillStyle = p.leaf[0]; g.globalAlpha = 0.85; circle(g, x, y - r, r); circle(g, x + r * 0.8, y - r * 0.7, r * 0.75);
                    if (p.frost) { g.fillStyle = "#ffffff"; circle(g, x - 1, y - r * 1.5, r * 0.6); }
                    g.globalAlpha = 1;
                }
            }
            ridge(h2, p.hill2[0], p.hill2[1]);
        }
        return (tiles[key] = c);
    }

    /** Səma, günəş, buludlar, quşlar, dağlar və təpələr. camX — metr. */
    function backdrop(g, W, id, camX, t) {
        const p = PAL[id];
        let sky = grads.get("sky" + id);
        if (!sky) { sky = g.createLinearGradient(0, 0, 0, HORIZON); sky.addColorStop(0, p.sky[0]); sky.addColorStop(0.62, p.sky[1]); sky.addColorStop(1, p.sky[2]); grads.set("sky" + id, sky); }
        g.fillStyle = sky; g.fillRect(0, 0, W, HORIZON + 4);
        if (p.sun) {
            let sun = grads.get("sun");
            if (!sun) { sun = g.createRadialGradient(948, 104, 6, 948, 104, 120); sun.addColorStop(0, "rgba(255,250,214,1)"); sun.addColorStop(0.26, "rgba(255,240,170,.95)"); sun.addColorStop(0.3, "rgba(255,236,160,.42)"); sun.addColorStop(1, "rgba(255,236,160,0)"); grads.set("sun", sun); }
            g.fillStyle = sun; g.fillRect(828, 0, 240, 226);
        }
        for (let i = 0; i < p.clouds; i++) {
            const span = W + 420, s = 0.7 + hash(i, 11) * 0.9;
            const x = (((hash(i, 12) * span + t * (5 + 6 * hash(i, 13)) - camX * 0.6) % span) + span) % span - 210, y = 44 + hash(i, 14) * 150;
            g.fillStyle = `rgba(${p.cloud},${p.sun ? 0.9 : 0.75})`;
            g.beginPath();
            g.ellipse(x, y, 44 * s, 15 * s, 0, 0, TAU); g.ellipse(x - 24 * s, y - 9 * s, 22 * s, 15 * s, 0, 0, TAU);
            g.ellipse(x + 8 * s, y - 16 * s, 28 * s, 20 * s, 0, 0, TAU); g.ellipse(x + 34 * s, y - 6 * s, 20 * s, 13 * s, 0, 0, TAU);
            g.fill();
        }
        if (p.sun && id === "dry") {
            g.strokeStyle = "rgba(30,41,59,.55)"; g.lineWidth = 1.6; g.lineCap = "round";
            for (let i = 0; i < 3; i++) {
                const x = ((t * (14 + i * 3) + i * 410 - camX * 0.9) % (W + 80) + W + 80) % (W + 80) - 40, y = 96 + i * 34 + Math.sin(t * 0.7 + i) * 8, f = Math.sin(t * 7 + i * 2) * 4;
                g.beginPath(); g.moveTo(x - 8, y - f); g.quadraticCurveTo(x - 3, y - 3, x, y); g.quadraticCurveTo(x + 3, y - 3, x + 8, y - f); g.stroke();
            }
        }
        const far = tile(id, "far"), hill = tile(id, "hill");
        let off = ((camX * 1.1) % TILE_W + TILE_W) % TILE_W;
        g.drawImage(far, -off, HORIZON - 206, TILE_W, 210); g.drawImage(far, TILE_W - off, HORIZON - 206, TILE_W, 210);
        off = ((camX * 3.4) % TILE_W + TILE_W) % TILE_W;
        g.drawImage(hill, -off, HORIZON - 142, TILE_W, 150); g.drawImage(hill, TILE_W - off, HORIZON - 142, TILE_W, 150);
        for (let i = Math.floor((camX * 3.4 - 40) / 520); i * 520 < camX * 3.4 + W + 40; i++) {   // külək turbinləri
            const x = i * 520 + 180 - camX * 3.4, y = HORIZON - 58 - hash(i, 21) * 30, a = t * (1.1 + hash(i, 22)) + i;
            g.strokeStyle = "rgba(248,250,252,.95)"; g.lineWidth = 2.4; g.lineCap = "round";
            g.beginPath(); g.moveTo(x, y + 50); g.lineTo(x, y); g.stroke();
            g.lineWidth = 2;
            for (let b = 0; b < 3; b++) { const ang = a + b * TAU / 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * 22, y + Math.sin(ang) * 22); g.stroke(); }
        }
        g.fillStyle = vgrad(g, "field" + id, HORIZON, 600, p.field[0], p.field[1]);
        g.fillRect(0, HORIZON, W, 200);
    }

    // ── nəqliyyat ─────────────────────────────────────────────────────────
    function wheel(g, x, r, ang, blur, thin) {
        const y = -r;
        g.fillStyle = "#1a1f26"; circle(g, x, y, r);
        if (thin) {                                                     // velosiped təkəri
            g.fillStyle = "#e5e9ee"; circle(g, x, y, r - 2.2);
            g.fillStyle = "rgba(203,213,225,.45)"; circle(g, x, y, r - 3);
            g.strokeStyle = `rgba(100,116,139,${1 - blur * 0.75})`; g.lineWidth = 0.8;
            g.beginPath();
            for (let k = 0; k < 10; k++) { const a = ang + k * TAU / 10; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (r - 2.4), y + Math.sin(a) * (r - 2.4)); }
            g.stroke();
            g.fillStyle = "#475569"; circle(g, x, y, 1.8);
            return;
        }
        g.fillStyle = "#2c333c"; circle(g, x, y, r * 0.8);
        g.fillStyle = "#d5dbe2"; circle(g, x, y, r * 0.64);
        g.strokeStyle = `rgba(90,102,117,${1 - blur * 0.8})`; g.lineWidth = Math.max(1.6, r * 0.2); g.lineCap = "butt";
        g.beginPath();
        for (let k = 0; k < 5; k++) { const a = ang + k * TAU / 5; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6); }
        g.stroke();
        if (blur > 0.05) { g.fillStyle = `rgba(160,172,186,${blur * 0.6})`; circle(g, x, y, r * 0.6); }
        g.fillStyle = "#f8fafc"; circle(g, x, y, r * 0.17);
    }
    function glass(g) { g.fillStyle = vgrad(g, "glass", -60, -30, "#e3f3fd", "#86bfe6"); g.fill(); g.strokeStyle = "rgba(15,23,42,.35)"; g.lineWidth = 1; g.stroke(); }
    function lamps(g, o, hx, hy, tx, ty, th) {
        g.fillStyle = o.lights ? "#fffbe0" : "#f5efc4"; g.beginPath(); g.ellipse(hx, hy, 4.5, 3.4, 0, 0, TAU); g.fill();
        if (o.lights) { g.fillStyle = "rgba(255,246,190,.16)"; g.beginPath(); g.moveTo(hx, hy - 3); g.lineTo(hx + 150, hy - 16); g.lineTo(hx + 150, hy + 26); g.lineTo(hx, hy + 3); g.closePath(); g.fill(); }
        g.fillStyle = o.brake ? "#ff2a2a" : "#9b1c1c"; g.fillRect(tx, ty, 4, th);
        if (o.brake) { g.fillStyle = "rgba(255,40,40,.32)"; circle(g, tx, ty + th / 2, 13); g.fillStyle = "rgba(255,90,90,.2)"; circle(g, tx - 3, ty + th / 2, 22); }
    }
    const BODY = {
        city(g, o) {
            g.beginPath(); g.moveTo(-149, -9); g.lineTo(-151, -24); g.quadraticCurveTo(-151, -35, -141, -38);
            g.lineTo(-126, -54); g.quadraticCurveTo(-122, -58, -112, -58); g.lineTo(-68, -58); g.quadraticCurveTo(-60, -58, -55, -53);
            g.lineTo(-40, -39); g.quadraticCurveTo(-20, -37, -8, -33); g.quadraticCurveTo(0, -30, 0, -18); g.lineTo(-1, -9); g.closePath();
            g.fillStyle = vgrad(g, "b" + o.color, -58, -9, fx.mix(o.color, "#ffffff", 0.3), fx.mix(o.color, "#000000", 0.28)); g.fill();
            g.strokeStyle = "rgba(15,23,42,.45)"; g.lineWidth = 1.2; g.stroke();
            g.beginPath(); g.moveTo(-122, -53); g.lineTo(-136, -40); g.lineTo(-93, -40); g.lineTo(-93, -54); g.closePath(); glass(g);
            g.beginPath(); g.moveTo(-88, -54); g.lineTo(-88, -40); g.lineTo(-45, -40); g.lineTo(-58, -53); g.lineTo(-63, -54); g.closePath(); glass(g);
            g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-140, -37); g.lineTo(-12, -33.5); g.stroke();
            g.strokeStyle = "rgba(15,23,42,.3)"; g.lineWidth = 1; g.beginPath(); g.moveTo(-90.5, -40); g.lineTo(-90.5, -12); g.moveTo(-44, -38); g.lineTo(-42, -12); g.stroke();
            g.fillStyle = "rgba(15,23,42,.55)"; g.fillRect(-85, -34, 9, 2); g.fillRect(-130, -34, 9, 2);
            g.fillStyle = fx.mix(o.color, "#000000", 0.35); draw.roundRect(g, -50, -44, 7, 5, 2); g.fill();
            g.fillStyle = "#262b33"; draw.roundRect(g, -150, -14, 149, 6, 3); g.fill();
            lamps(g, o, -5, -27, -151.5, -32, 8);
        },
        sport(g, o) {
            g.fillStyle = "#1f242b"; g.fillRect(-156, -38, 3, 8); draw.roundRect(g, -166, -41, 24, 4, 2); g.fill();
            g.beginPath(); g.moveTo(-160, -8); g.lineTo(-162, -22); g.quadraticCurveTo(-162, -31, -152, -32);
            g.lineTo(-128, -34); g.quadraticCurveTo(-112, -45, -96, -45); g.lineTo(-84, -45); g.quadraticCurveTo(-74, -44, -60, -33);
            g.quadraticCurveTo(-30, -30, -8, -23); g.quadraticCurveTo(0, -20, 0, -13); g.lineTo(-2, -8); g.closePath();
            g.fillStyle = vgrad(g, "b" + o.color, -45, -8, fx.mix(o.color, "#ffffff", 0.32), fx.mix(o.color, "#000000", 0.3)); g.fill();
            g.strokeStyle = "rgba(15,23,42,.45)"; g.lineWidth = 1.2; g.stroke();
            g.beginPath(); g.moveTo(-124, -35); g.quadraticCurveTo(-110, -43, -96, -43); g.lineTo(-86, -43); g.lineTo(-66, -34); g.closePath(); glass(g);
            g.strokeStyle = "rgba(15,23,42,.3)"; g.lineWidth = 1; g.beginPath(); g.moveTo(-96, -43); g.lineTo(-96, -12); g.moveTo(-58, -32); g.lineTo(-56, -12); g.stroke();
            g.fillStyle = "rgba(255,255,255,.9)"; g.fillRect(-148, -18, 136, 2.4);
            g.fillStyle = "#1f242b"; draw.roundRect(g, -160, -12, 158, 5, 2.5); g.fill(); draw.roundRect(g, -26, -19, 16, 4, 2); g.fill();
            lamps(g, o, -7, -21, -162.5, -29, 6);
        },
        truck(g, o) {
            g.fillStyle = "#2a3038"; g.fillRect(-318, -26, 316, 9);
            draw.roundRect(g, -160, -26, 46, 14, 4); g.fill();
            g.fillStyle = "#4b5563"; g.fillRect(-82, -128, 5, 104);
            g.fillStyle = vgrad(g, "tbox", -126, -24, "#fbfcfd", "#cfd8e1"); draw.roundRect(g, -322, -126, 236, 102, 4); g.fill();
            g.strokeStyle = "rgba(15,23,42,.4)"; g.lineWidth = 1.2; g.stroke();
            g.strokeStyle = "rgba(100,116,139,.35)"; g.lineWidth = 1; g.beginPath();
            for (let x = -296; x < -90; x += 26) { g.moveTo(x, -124); g.lineTo(x, -26); }
            g.stroke();
            g.fillStyle = o.color; g.fillRect(-322, -64, 236, 12); g.fillStyle = fx.mix(o.color, "#000000", 0.25); g.fillRect(-322, -52, 236, 3);
            g.beginPath(); g.moveTo(-74, -17); g.lineTo(-74, -98); g.quadraticCurveTo(-74, -106, -64, -106); g.lineTo(-30, -106);
            g.quadraticCurveTo(-18, -106, -13, -92); g.lineTo(-3, -60); g.quadraticCurveTo(0, -54, 0, -46); g.lineTo(0, -17); g.closePath();
            g.fillStyle = vgrad(g, "b" + o.color, -106, -17, fx.mix(o.color, "#ffffff", 0.3), fx.mix(o.color, "#000000", 0.25)); g.fill();
            g.strokeStyle = "rgba(15,23,42,.45)"; g.lineWidth = 1.2; g.stroke();
            g.beginPath(); g.moveTo(-52, -98); g.lineTo(-28, -98); g.quadraticCurveTo(-23, -98, -20, -90); g.lineTo(-11, -64); g.lineTo(-52, -64); g.closePath(); glass(g);
            g.strokeStyle = "rgba(15,23,42,.3)"; g.lineWidth = 1; g.beginPath(); g.moveTo(-56, -100); g.lineTo(-56, -22); g.stroke();
            g.fillStyle = "rgba(15,23,42,.55)"; g.fillRect(-52, -56, 9, 2.4);
            g.fillStyle = "#262b33"; draw.roundRect(g, -14, -26, 16, 12, 3); g.fill();
            lamps(g, o, -4, -34, -323.5, -40, 12);
        },
        bike(g, o) {
            const bb = {x: -36, y: -12}, a = o.wheelAngle * 0.42, hip = {x: -42, y: -41};
            g.lineCap = "round"; g.lineJoin = "round";
            const leg = (ph, shade) => {
                const fxp = bb.x + Math.cos(a + ph) * 7, fyp = bb.y + Math.sin(a + ph) * 7;
                const dx = fxp - hip.x, dy = fyp - hip.y, d = Math.min(33.5, Math.hypot(dx, dy)), hgt = Math.sqrt(17 * 17 - d * d / 4);
                const kx = hip.x + dx / 2 + (dy / d) * hgt, ky = hip.y + dy / 2 - (dx / d) * hgt;
                g.strokeStyle = shade; g.lineWidth = 5; g.beginPath(); g.moveTo(hip.x, hip.y); g.lineTo(kx, ky); g.lineTo(fxp, fyp); g.stroke();
                g.strokeStyle = "#111827"; g.lineWidth = 3; g.beginPath(); g.moveTo(fxp - 4, fyp + 1); g.lineTo(fxp + 5, fyp + 1); g.stroke();
            };
            leg(Math.PI, "#1e293b");
            g.strokeStyle = o.color; g.lineWidth = 2.6;
            g.beginPath(); g.moveTo(bb.x, bb.y); g.lineTo(-42, -36); g.lineTo(-18, -34); g.lineTo(bb.x, bb.y); g.lineTo(-53, -12); g.lineTo(-42, -34); g.stroke();
            g.strokeStyle = "#475569"; g.beginPath(); g.moveTo(-12, -12); g.lineTo(-19, -38); g.lineTo(-17, -43); g.lineTo(-10, -42); g.stroke();
            g.fillStyle = "#111827"; draw.roundRect(g, -48, -40, 13, 3.2, 1.6); g.fill();
            g.strokeStyle = "#94a3b8"; g.lineWidth = 1.2; g.beginPath(); g.arc(bb.x, bb.y, 4, 0, TAU); g.stroke();
            g.strokeStyle = fx.mix(o.color, "#ffffff", 0.15); g.lineWidth = 8; g.beginPath(); g.moveTo(hip.x + 1, hip.y - 2); g.lineTo(-25, -58); g.stroke();
            g.strokeStyle = "#e8b48c"; g.lineWidth = 3.6; g.beginPath(); g.moveTo(-25, -57); g.lineTo(-18, -48); g.lineTo(-11, -43); g.stroke();
            g.fillStyle = "#e8b48c"; circle(g, -20, -66, 5.6);
            g.fillStyle = "#f8fafc"; g.beginPath(); g.arc(-20.5, -67, 6.4, Math.PI * 0.95, Math.PI * 2.05); g.closePath(); g.fill();
            g.fillStyle = o.color; g.fillRect(-26, -69, 11, 2);
            leg(0, "#334155");
            if (o.brake) { g.fillStyle = "#ff2a2a"; circle(g, -50, -37, 2.6); g.fillStyle = "rgba(255,40,40,.3)"; circle(g, -50, -37, 8); }
        },
    };
    const AXLES = {city: {r: 11.5, xs: [-30, -124]}, sport: {r: 12.5, xs: [-31, -131]}, truck: {r: 18, xs: [-36, -238, -280]}, bike: {r: 12, xs: [-12, -53], thin: true}};

    /** o: {color, wheelAngle, pitch (rad), bob (px), brake, lights, blur 0..1, alpha} */
    function vehicle(g, kind, o) {
        const ax = AXLES[kind], cx = (ax.xs[0] + ax.xs[ax.xs.length - 1]) / 2;
        g.save();
        if (o.alpha != null) g.globalAlpha = o.alpha;
        g.fillStyle = "rgba(10,16,24,.3)"; g.beginPath(); g.ellipse(cx, 2, -cx + 14, 5, 0, 0, TAU); g.fill();
        if (kind !== "bike") {                                          // təkər yuvaları gövdədən əvvəl
            g.save(); g.translate(cx, -ax.r - 4); g.rotate(o.pitch || 0); g.translate(-cx, ax.r + 4 - (o.bob || 0));
            BODY[kind](g, o);
            g.fillStyle = "#12161c";
            for (const x of ax.xs) { g.beginPath(); g.arc(x, -ax.r + 1, ax.r + 3.5, Math.PI, 0); g.closePath(); g.fill(); }
            g.restore();
            for (const x of ax.xs) wheel(g, x, ax.r, o.wheelAngle, o.blur || 0, false);
        } else {
            for (const x of ax.xs) wheel(g, x, ax.r, o.wheelAngle, o.blur || 0, true);
            BODY.bike(g, o);
        }
        g.restore();
    }

    // ── yol kənarı əşyaları (lokal koordinat: (0,0) — dibi) ────────────────
    function tree(g, type, s, p, sway) {
        g.fillStyle = p.trunk; g.fillRect(-3 * s, -22 * s, 6 * s, 24 * s);
        const [dark, mid, light] = p.leaf;
        if (type === 1) {                                               // şam
            for (let k = 0; k < 3; k++) {
                const w = (26 - k * 6) * s, y = (-16 - k * 20) * s;
                g.fillStyle = k === 2 ? mid : dark; g.beginPath(); g.moveTo(-w + sway * k, y); g.lineTo(sway * (k + 1), y - 30 * s); g.lineTo(w + sway * k, y); g.closePath(); g.fill();
                if (p.frost) { g.fillStyle = light; g.beginPath(); g.moveTo(-w * 0.5 + sway * k, y - 14 * s); g.lineTo(sway * (k + 1), y - 30 * s); g.lineTo(w * 0.5 + sway * k, y - 14 * s); g.closePath(); g.fill(); }
            }
        } else if (type === 2) {                                        // qovaq
            g.fillStyle = dark; g.beginPath(); g.ellipse(sway, -58 * s, 13 * s, 44 * s, 0, 0, TAU); g.fill();
            g.fillStyle = mid; g.beginPath(); g.ellipse(-3 * s + sway, -62 * s, 7 * s, 34 * s, 0, 0, TAU); g.fill();
            if (p.frost) { g.fillStyle = light; g.beginPath(); g.ellipse(sway, -92 * s, 8 * s, 10 * s, 0, 0, TAU); g.fill(); }
        } else {                                                        // enliyarpaq
            g.fillStyle = dark; circle(g, sway, -44 * s, 24 * s); circle(g, -16 * s + sway, -32 * s, 16 * s); circle(g, 17 * s + sway, -32 * s, 15 * s);
            g.fillStyle = mid; circle(g, -6 * s + sway, -50 * s, 16 * s); circle(g, 12 * s + sway, -40 * s, 10 * s);
            g.fillStyle = light; g.globalAlpha *= 0.7; circle(g, -9 * s + sway, -56 * s, 9 * s); g.globalAlpha /= 0.7;
        }
    }
    function lamp(g, lit) {
        g.strokeStyle = "#64748b"; g.lineWidth = 3; g.lineCap = "round";
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -96); g.quadraticCurveTo(0, -112, 20, -112); g.stroke();
        g.fillStyle = "#475569"; draw.roundRect(g, 16, -115, 20, 6, 3); g.fill();
        g.fillStyle = lit ? "#fff3b0" : "#e2e8f0"; g.fillRect(19, -110, 14, 2.5);
        if (lit) { g.fillStyle = "rgba(255,240,170,.22)"; circle(g, 26, -106, 20); }
    }
    function marker(g, text, big) {
        if (big) {
            g.fillStyle = "#64748b"; g.fillRect(-2, -44, 4, 44);
            g.fillStyle = "#1d4ed8"; draw.roundRect(g, -30, -70, 60, 28, 5); g.fill();
            g.strokeStyle = "#ffffff"; g.lineWidth = 2; draw.roundRect(g, -27, -67, 54, 22, 3.5); g.stroke();
            g.fillStyle = "#ffffff"; g.font = draw.font(13, 800); g.textAlign = "center"; g.fillText(text, 0, -51);
        } else {
            g.fillStyle = "#f8fafc"; draw.roundRect(g, -4, -30, 8, 30, 2); g.fill();
            g.fillStyle = "#dc2626"; g.fillRect(-4, -26, 8, 6);
            g.fillStyle = "#334155"; g.font = draw.font(10, 800); g.textAlign = "center"; g.fillText(text, 0, -34);
        }
    }
    /** Svetofor: state "red" | "amber" | "green" | "off" (sarı yanıb-sönür). */
    function light(g, state, t, reach) {
        g.strokeStyle = "#374151"; g.lineWidth = 6; g.lineCap = "round";
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -150); g.lineTo(-reach, -150); g.stroke();
        g.fillStyle = "#111827"; draw.roundRect(g, -reach - 13, -152, 26, 66, 7); g.fill();
        const on = {red: [1, 0, 0], amber: [0, 1, 0], green: [0, 0, 1], off: [0, Math.sin(t * 5) > 0 ? 1 : 0, 0]}[state] || [0, 0, 0];
        [["#ef4444", "#4a1616"], ["#fbbf24", "#4a3a10"], ["#22c55e", "#123d22"]].forEach(([c, d], i) => {
            const y = -140 + i * 20;
            if (on[i]) { g.fillStyle = fx.rgba(c, 0.3); circle(g, -reach, y, 17); }
            g.fillStyle = on[i] ? c : d; circle(g, -reach, y, 7.5);
        });
    }
    function cone(g) {
        g.fillStyle = "#c2410c"; draw.roundRect(g, -11, -4, 22, 4, 1.5); g.fill();
        g.fillStyle = "#f97316"; g.beginPath(); g.moveTo(-8, -4); g.lineTo(-2, -28); g.lineTo(2, -28); g.lineTo(8, -4); g.closePath(); g.fill();
        g.fillStyle = "#ffffff"; g.beginPath(); g.moveTo(-5.6, -13); g.lineTo(-4.2, -19); g.lineTo(4.2, -19); g.lineTo(5.6, -13); g.closePath(); g.fill();
    }
    function box(g, s = 1) {
        const w = 24 * s;
        g.fillStyle = "#c99a5b"; g.fillRect(-w / 2, -w, w, w);
        g.strokeStyle = "#8a6233"; g.lineWidth = 1.2; g.strokeRect(-w / 2, -w, w, w);
        g.fillStyle = "#e7c890"; g.fillRect(-w / 2, -w * 0.58, w, w * 0.16);
        g.strokeStyle = "rgba(138,98,51,.6)"; g.beginPath(); g.moveTo(0, -w); g.lineTo(0, -w * 0.58); g.stroke();
    }
    function ball(g) {
        g.fillStyle = "#ffffff"; circle(g, 0, -9, 9);
        g.fillStyle = "#ef4444"; g.beginPath(); g.moveTo(0, -9); g.arc(0, -9, 9, -0.5, 0.55); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(0, -9); g.arc(0, -9, 9, 1.6, 2.65); g.closePath(); g.fill();
        g.fillStyle = "#2563eb"; g.beginPath(); g.moveTo(0, -9); g.arc(0, -9, 9, 3.7, 4.75); g.closePath(); g.fill();
        g.strokeStyle = "rgba(15,23,42,.35)"; g.lineWidth = 1; g.beginPath(); g.arc(0, -9, 9, 0, TAU); g.stroke();
    }
    /** Yol kənarında iki dirək arasında lövhə (START / FİNİŞ), üstündə dama-dama zolaq. */
    function banner(g, text, color) {
        g.fillStyle = "#475569"; g.fillRect(-58, -112, 5, 112); g.fillRect(53, -112, 5, 112);
        g.fillStyle = color; draw.roundRect(g, -62, -118, 124, 40, 6); g.fill();
        for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "#111827" : "#ffffff"; g.fillRect(-56 + i * 7, -114, 7, 6); g.fillStyle = i % 2 ? "#ffffff" : "#111827"; g.fillRect(-56 + i * 7, -108, 7, 6); }
        g.fillStyle = "#ffffff"; g.font = draw.font(16, 900); g.textAlign = "center"; g.fillText(text, 0, -84);
    }
    /** Yolun eninə dama-dama xətt (Y0..Y1 arasında). */
    function checker(g, y0, y1) {
        for (let y = y0, r = 0; y < y1; y += 7, r++) for (let c = 0; c < 2; c++) { g.fillStyle = (r + c) % 2 ? "#111827" : "#f8fafc"; g.fillRect(c * 7 - 7, y, 7, Math.min(7, y1 - y)); }
    }
    return {backdrop, vehicle, tree, lamp, marker, light, cone, box, ball, banner, checker, circle, vgrad, AXLES};
}
