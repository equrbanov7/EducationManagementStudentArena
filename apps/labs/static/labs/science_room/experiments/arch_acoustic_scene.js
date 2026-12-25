// Zalın akustikası — səhnə: konsert zalının kəsiyi, material toxumaları, tamaşaçılar, səs dalğası və şüalar.
import * as A from "./arch_acoustic_model.js";

export const PX = 28, BASE = 462;
export const X = (h, x) => 600 - h.L * PX / 2 + x * PX, Y = y => BASE - y * PX, invX = (h, px) => (px - 600 + h.L * PX / 2) / PX;
export const SHELF = {x: 16, y: 498, w: 420, h: 210}, swatch = i => ({x: SHELF.x + 14 + (i % 3) * 133, y: SHELF.y + 38 + Math.floor(i / 3) * 84, w: 126, h: 76});

export function createScene(kit) {
    const {draw, fx} = kit, tiles = {};
    let bg = null, key = "";
    const grad = (g, x0, y0, x1, y1, cols) => { const q = g.createLinearGradient(x0, y0, x1, y1); cols.forEach((c, i) => q.addColorStop(i / (cols.length - 1), c)); return q; };
    function tile(id) {
        if (tiles[id]) return tiles[id]; const c = document.createElement("canvas"); c.width = c.height = 192; const g = c.getContext("2d"); g.scale(2, 2);
        if (id === "plaster") { g.fillStyle = "#e6d9be"; g.fillRect(0, 0, 96, 96); g.strokeStyle = "rgba(140,112,66,.55)"; g.lineWidth = 2; g.strokeRect(9, 9, 78, 78); g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1.2; g.strokeRect(11.5, 11.5, 78, 78); g.strokeStyle = "rgba(190,150,80,.6)"; g.strokeRect(17, 17, 62, 62); }
        else if (id === "concrete") { g.fillStyle = "#9aa09f"; g.fillRect(0, 0, 96, 96); for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(${i % 2 ? "255,255,255" : "0,0,0"},.05)`; g.fillRect(0, i * 24, 96, 24); g.fillStyle = "rgba(40,46,46,.35)"; g.fillRect(0, i * 24, 96, 1.2); } for (const [x, y] of [[20, 12], [68, 36], [32, 62], [80, 84]]) { g.fillStyle = "rgba(40,46,46,.5)"; g.beginPath(); g.arc(x, y, 2.4, 0, 6.283); g.fill(); } }
        else if (id === "wood") for (let i = 0; i < 8; i++) { g.fillStyle = grad(g, i * 12, 0, i * 12 + 12, 0, ["#7a4a24", ["#b5793f", "#a96c35", "#bd8248", "#a36530"][i % 4], "#8a5529"]); g.fillRect(i * 12, 0, 11, 96); g.fillStyle = "#3b2210"; g.fillRect(i * 12 + 11, 0, 1, 96); }
        else if (id === "glass") { g.fillStyle = grad(g, 0, 0, 96, 96, ["#8cc3cd", "#4f8f9e", "#79b4c0"]); g.fillRect(0, 0, 96, 96); g.fillStyle = "rgba(255,255,255,.28)"; g.beginPath(); g.moveTo(10, 48); g.lineTo(34, 4); g.lineTo(44, 4); g.lineTo(18, 48); g.fill(); g.strokeStyle = "#dfe9ea"; g.lineWidth = 3; g.strokeRect(0, 0, 48, 48); g.strokeRect(48, 0, 48, 48); g.strokeRect(0, 48, 48, 48); g.strokeRect(48, 48, 48, 48); }
        else if (id === "curtain") for (let i = 0; i < 6; i++) { g.fillStyle = grad(g, i * 16, 0, i * 16 + 16, 0, ["#4c0f12", "#a92a2c", "#d9524a", "#8d1f22", "#4c0f12"]); g.fillRect(i * 16, 0, 16, 96); }
        else for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = i * 24, y = j * 24, q = (i + j) % 2; g.fillStyle = "#3f5a56"; g.fillRect(x, y, 24, 24); for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? "#5f827b" : "#2c423f"; if (q) g.fillRect(x + k * 6, y + 1, 5, 22); else g.fillRect(x + 1, y + k * 6, 22, 5); } }
        return (tiles[id] = c);
    }
    const paint = (g, id, s = 0.5) => { const p = g.createPattern(tile(id), "repeat"); p.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0])); return p; };
    /** Zalın daxili konturu. */
    function outline(g, h) {
        const c = h.shape === "concave" ? A.arc(h) : null; g.moveTo(X(h, 0), Y(A.STAGE_H)); g.lineTo(X(h, 0), Y(h.H));
        if (c) { g.lineTo(X(h, c.cx + c.R * Math.cos(c.a1)), Y(h.H)); g.arc(X(h, c.cx), Y(c.cy), c.R * PX, -c.a1, -c.a0); } else { g.lineTo(X(h, h.L), Y(h.H)); g.lineTo(X(h, h.L), Y(A.rise(h))); }
        g.lineTo(X(h, A.STAGE), Y(0)); g.lineTo(X(h, A.STAGE), Y(A.STAGE_H)); g.closePath();
    }
    function person(g, x, y, i) {
        const c = ["#2f4a57", "#7a3b2e", "#3d5a3f", "#8a6a3a", "#4a3f4a", "#5d6b73"][i % 6], skin = ["#e3b48e", "#c98f66", "#f0c8a4"][i % 3];
        g.fillStyle = c; g.beginPath(); g.moveTo(x - 6, y - 2); g.lineTo(x - 5, y - 15); g.quadraticCurveTo(x, y - 20, x + 5, y - 15); g.lineTo(x + 6, y - 2); g.closePath(); g.fill(); g.fillStyle = skin; g.beginPath(); g.arc(x - 1, y - 23, 5, 0, 6.283); g.fill(); g.fillStyle = ["#2a1c14", "#5b3a20", "#8c8a86"][i % 3]; g.beginPath(); g.arc(x, y - 24.5, 5, -2.6, 0.7); g.fill();
    }
    function render(h, W, H) {
        const k = JSON.stringify([h.L, h.H, h.W, h.ceiling, h.side, h.back, h.front, h.shape, h.R, h.seats, h.people]); if (k === key) return; key = k;
        bg ??= document.createElement("canvas"); bg.width = W * 2; bg.height = H * 2; const g = bg.getContext("2d"); g.scale(2, 2);
        g.fillStyle = grad(g, 0, 0, 0, H, ["#0f1d25", "#17303a", "#13242b"]); g.fillRect(0, 0, W, H); g.fillStyle = "rgba(255,255,255,.5)"; for (let i = 0; i < 46; i++) g.fillRect((i * 263) % W, 8 + (i * 97) % 300, 1.4, 1.4);
        const x0 = X(h, 0), x1 = X(h, h.L), top = Y(h.H), T = 17; g.fillStyle = "#1b1713"; g.fillRect(0, BASE + 4, W, H); g.fillStyle = "#2b241d"; g.fillRect(0, BASE + 4, W, 3);
        // kəsilmiş qalın divarlar
        g.fillStyle = "#4b4238"; g.fillRect(x0 - T - 10, top - T - 9, x1 - x0 + 2 * T + 20, BASE + 24 - top + T); g.strokeStyle = "rgba(255,240,210,.09)"; g.lineWidth = 1; g.beginPath(); for (let q = x0 - 500; q < x1 + 60; q += 9) { g.moveTo(q, BASE + 14); g.lineTo(q + 460, BASE - 446); } g.save(); g.beginPath(); g.rect(x0 - T - 10, top - T - 9, x1 - x0 + 2 * T + 20, BASE + 24 - top + T); g.clip(); g.beginPath(); for (let q = x0 - 500; q < x1 + 60; q += 9) { g.moveTo(q, BASE + 20); g.lineTo(q + 460, BASE - 440); } g.stroke(); g.restore();
        g.fillStyle = "#6a3a26"; g.fillRect(x0 - T - 16, top - T - 14, x1 - x0 + 2 * T + 32, 7);
        // səthlərin üzlüyü
        const c = h.shape === "concave" ? A.arc(h) : null; g.save(); g.beginPath(); outline(g, h); g.lineWidth = 2 * T; g.lineJoin = "bevel"; g.strokeStyle = "#5c4026"; g.stroke(); g.restore();
        g.fillStyle = paint(g, h.ceiling, 0.3); g.fillRect(x0 - T, top - T, x1 - x0 + 2 * T, T); g.fillStyle = paint(g, h.front, 0.3); g.fillRect(x0 - T, top, T, Y(A.STAGE_H) - top);
        g.strokeStyle = paint(g, h.back, 0.3); g.lineWidth = T; g.beginPath(); if (c) g.arc(X(h, c.cx), Y(c.cy), c.R * PX + T / 2, -c.a1, -c.a0); else { g.moveTo(x1 + T / 2, top); g.lineTo(x1 + T / 2, Y(A.rise(h))); } g.stroke();
        if (h.shape === "diffuse") { g.fillStyle = "#8a5529"; for (let y = top + 6, i = 0; y < Y(A.rise(h)) - 12; y += 15, i++) { const d = [7, 14, 10, 17, 5][i % 5]; g.fillStyle = i % 2 ? "#a56b36" : "#7d4c25"; draw.roundRect(g, x1 - d, y, d, 13, 2); g.fill(); } }
        // uzaq yan divar
        g.save(); g.beginPath(); outline(g, h); g.clip(); g.fillStyle = paint(g, h.side, 0.62); g.fillRect(x0, top, x1 - x0, BASE - top);
        g.fillStyle = grad(g, 0, top, 0, BASE, ["rgba(14,14,18,.72)", "rgba(24,17,12,.5)", "rgba(14,10,8,.74)"]); g.fillRect(x0, top, x1 - x0, BASE - top);
        const sp = g.createRadialGradient(x0 + 96, Y(3), 20, x0 + 96, Y(3), 330); sp.addColorStop(0, "rgba(255,226,160,.62)"); sp.addColorStop(1, "rgba(255,220,150,0)"); g.fillStyle = sp; g.fillRect(x0, top, x1 - x0, BASE - top);
        for (let x = 11; x < h.L - 2; x += 5) { const lx = X(h, x), ly = Y(Math.min(h.H - 2.2, A.floorY(h, x) + 4.6)), q = g.createRadialGradient(lx, ly, 1, lx, ly, 62); q.addColorStop(0, "rgba(255,226,160,.6)"); q.addColorStop(1, "rgba(255,220,150,0)"); g.fillStyle = q; g.fillRect(lx - 62, ly - 62, 124, 124); g.fillStyle = "#d9b26a"; g.fillRect(lx - 2, ly, 4, 11); g.fillStyle = "#fff4cf"; g.beginPath(); g.arc(lx, ly - 2, 4, 0, 6.283); g.fill(); }
        // sıralar: maili döşəmə, kürsülər, tamaşaçılar
        g.fillStyle = grad(g, 0, BASE - 60, 0, BASE + 20, ["#6d4527", "#3f2614"]); g.beginPath(); g.moveTo(X(h, A.STAGE), Y(0)); g.lineTo(x1 + 4, Y(A.rise(h))); g.lineTo(x1 + 4, BASE + 24); g.lineTo(X(h, A.STAGE), BASE + 24); g.fill();
        g.restore(); g.fillStyle = "#4f3119"; g.beginPath(); g.moveTo(X(h, A.STAGE), Y(0)); g.lineTo(x1 + T, Y(A.rise(h)) - 1); g.lineTo(x1 + T, BASE + 15); g.lineTo(X(h, A.STAGE), BASE + 15); g.fill();
        let i = 0; for (let x = A.STAGE + 1.6; x < h.L - 0.8; x += 0.92, i++) {
            const px = X(h, x), py = Y(A.floorY(h, x)), soft = h.seats === "soft"; g.fillStyle = soft ? "#8e2a2a" : "#a8743d"; draw.roundRect(g, px + 3, py - 17, soft ? 6 : 3.4, 17, 2); g.fill(); draw.roundRect(g, px - 7, py - 9, 13, soft ? 5 : 3, 2); g.fill(); g.fillStyle = "#2b1b0e"; g.fillRect(px - 5, py - 5, 2, 5);
            if ((i * 37 + 11) % 100 < h.people) person(g, px - 1, py - 3, i);
        }
        // səhnə
        g.fillStyle = grad(g, 0, Y(A.STAGE_H), 0, BASE + 14, ["#c98d4c", "#8a5427", "#4c2c14"]); g.fillRect(x0 - T, Y(A.STAGE_H), A.STAGE * PX + T, A.STAGE_H * PX + 14); g.fillStyle = "rgba(255,236,190,.6)"; g.fillRect(x0, Y(A.STAGE_H), A.STAGE * PX, 2); g.fillStyle = "rgba(0,0,0,.25)"; for (let x = x0 + 14; x < X(h, A.STAGE); x += 22) g.fillRect(x, Y(A.STAGE_H) + 5, 1.5, 34);
        piano(g, x0 + 38, Y(A.STAGE_H));
        g.strokeStyle = "rgba(255,238,205,.75)"; g.lineWidth = 1.6; g.beginPath(); outline(g, h); g.stroke();
    }
    function piano(g, x, y) {
        g.fillStyle = "#0d0f12"; g.fillRect(x - 24, y - 22, 4, 22); g.fillRect(x + 18, y - 22, 4, 22); g.fillStyle = grad(g, 0, y - 36, 0, y - 20, ["#3a4048", "#14171b"]); draw.roundRect(g, x - 28, y - 34, 56, 14, 3); g.fill(); g.fillStyle = "#f2ead8"; g.fillRect(x + 20, y - 26, 11, 3);
        g.fillStyle = "#1b1f25"; g.beginPath(); g.moveTo(x - 27, y - 34); g.quadraticCurveTo(x - 6, y - 62, x + 22, y - 62); g.lineTo(x + 18, y - 57); g.quadraticCurveTo(x - 4, y - 54, x - 20, y - 34); g.fill(); g.strokeStyle = "rgba(255,226,160,.5)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - 27, y - 34); g.quadraticCurveTo(x - 6, y - 62, x + 22, y - 62); g.stroke();
    }
    function hall(g, h, W, H) { render(h, W, H); g.drawImage(bg, 0, 0, W, H); }

    /** İfaçı (mənbə) və dinləyici işarəsi. */
    function performer(g, h, t, hot, ring) {
        const s = A.source(h), x = X(h, s.x), y = Y(A.STAGE_H), sing = Math.sin(t * 2) * 1.2; draw.shadow(g, x, y, 46, 0.5);
        for (let k = 0; k < 2; k++) { const q = (t * 0.6 + k * 0.5) % 1; g.strokeStyle = `rgba(255,214,120,${(ring ? 0.8 : 0.4) * (1 - q)})`; g.lineWidth = 2; g.beginPath(); g.arc(x, Y(s.y), 12 + q * 24, 0, 6.283); g.stroke(); }
        g.fillStyle = hot ? "#e24a38" : "#b52c25"; g.beginPath(); g.moveTo(x - 5, y - 32); g.quadraticCurveTo(x, y - 36, x + 5, y - 32); g.lineTo(x + 13, y); g.lineTo(x - 13, y); g.closePath(); g.fill(); g.strokeStyle = "#e9bd96"; g.lineWidth = 3.6; g.lineCap = "round"; g.beginPath(); g.moveTo(x - 5, y - 30); g.lineTo(x - 15, y - 26 + sing); g.moveTo(x + 5, y - 30); g.lineTo(x + 16, y - 33 + sing); g.stroke(); g.lineCap = "butt"; g.fillStyle = "#efc7a2"; g.beginPath(); g.arc(x, y - 41, 5.6, 0, 6.283); g.fill(); g.fillStyle = "#2b1a12"; g.beginPath(); g.arc(x - 1, y - 43, 5.8, 2.6, 6.1); g.fill();
    }
    function ear(g, h, hot, pulse) {
        const p = A.listener(h), x = X(h, p.x), y = Y(p.y), r = hot ? 17 : 14; g.fillStyle = "rgba(20,120,150,.28)"; g.beginPath(); g.arc(x, y, r + 5 + pulse * 10, 0, 6.283); g.fill(); g.fillStyle = "#1a7f9c"; g.strokeStyle = "#eaf8fb"; g.lineWidth = 2.4; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); g.stroke();
        g.lineWidth = 2.2; g.lineCap = "round"; g.beginPath(); g.arc(x, y - 1, 6, 2.7, 6.9); g.quadraticCurveTo(x + 3, y + 5, x + 1, y + 8); g.quadraticCurveTo(x - 2, y + 10, x - 3, y + 7); g.stroke(); g.beginPath(); g.arc(x, y - 1, 2.5, 3, 6.6); g.stroke(); g.lineCap = "butt";
    }
    /** Dalğa cəbhəsi: s — səsin keçdiyi yol, m. */
    function wave(g, h, rays, s) {
        g.lineCap = "round";
        for (const r of rays) {
            let a = 0; for (let i = 1; i < r.length; i++) {
                const p = r[i - 1], q = r[i], l = Math.hypot(q.x - p.x, q.y - p.y); if (s < a + l || i === r.length - 1) { const u1 = Math.min(1, (s - a) / l); if (s > a + l + 1.4) break; const u0 = Math.max(0, (s - 1.5 - a) / l), e = p.e; g.globalAlpha = fx.clamp(0.25 + e * 0.75, 0.15, 1); g.strokeStyle = e > 0.75 ? "#ffd977" : e > 0.4 ? "#ff9d52" : "#d8604a"; g.lineWidth = 1.4 + 2.2 * e; g.beginPath(); g.moveTo(X(h, p.x + (q.x - p.x) * u0), Y(p.y + (q.y - p.y) * u0)); g.lineTo(X(h, p.x + (q.x - p.x) * u1), Y(p.y + (q.y - p.y) * u1)); g.stroke(); break; }
                a += l;
            }
        }
        g.globalAlpha = 1; g.lineCap = "butt";
    }
    /** Arxa divara dəyən şüalar: fokus və ya səpilmə görünür. */
    function fan(g, h, rays) { g.lineWidth = 1.2; for (const r of rays) { g.strokeStyle = "rgba(255,226,150,.28)"; g.beginPath(); r.slice(0, 2).forEach((p, i) => g[i ? "lineTo" : "moveTo"](X(h, p.x), Y(p.y))); g.stroke(); if (r[2]) { g.strokeStyle = "rgba(255,170,90,.62)"; g.beginPath(); g.moveTo(X(h, r[1].x), Y(r[1].y)); g.lineTo(X(h, r[2].x), Y(r[2].y)); g.stroke(); } } }
    function path(g, h, pts, t, color = "#7fe3ff") {
        g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 6; g.lineJoin = "round"; const line = () => { g.beginPath(); pts.forEach((p, i) => g[i ? "lineTo" : "moveTo"](X(h, p.x), Y(p.y))); g.stroke(); }; line(); g.strokeStyle = color; g.lineWidth = 3; g.setLineDash([12, 7]); g.lineDashOffset = -t * 40; line(); g.setLineDash([]); g.lineDashOffset = 0;
        for (const p of pts.slice(1, -1)) { g.fillStyle = color; g.beginPath(); g.arc(X(h, p.x), Y(p.y), 5, 0, 6.283); g.fill(); }
    }
    function shelf(g, hot, sel) {
        const s = SHELF; g.fillStyle = "rgba(0,0,0,.4)"; draw.roundRect(g, s.x + 3, s.y + 5, s.w, s.h, 12); g.fill(); g.fillStyle = grad(g, 0, s.y, 0, s.y + s.h, ["#5b3d24", "#3a2514"]); draw.roundRect(g, s.x, s.y, s.w, s.h, 12); g.fill();
        g.font = draw.font(14, 800); g.textAlign = "left"; g.fillStyle = "#fbe9cc"; g.fillText("Material nümunələri", s.x + 14, s.y + 25); g.font = draw.font(13, 600); g.textAlign = "right"; g.fillStyle = "#e6c99c"; g.fillText("səthin üstünə sürüşdürün", s.x + s.w - 14, s.y + 25);
        Object.entries(A.MATERIALS).forEach(([id, m], i) => { const r = swatch(i), on = hot === "mat:" + id; card(g, id, r.x, r.y, r.w, r.h, on, sel === id); });
    }
    function card(g, id, x, y, w, h, on, sel) {
        const m = A.MATERIALS[id]; g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(x + 2, y + 3, w, h); g.save(); g.translate(x, y); g.fillStyle = paint(g, id, 0.42); g.fillRect(0, 0, w, h - 26); g.restore(); g.fillStyle = "#fbf3e2"; g.fillRect(x, y + h - 26, w, 26); g.strokeStyle = on || sel ? "#ffd669" : "rgba(255,240,210,.5)"; g.lineWidth = on || sel ? 3 : 1; g.strokeRect(x, y, w, h);
        g.font = draw.font(13, 700); g.textAlign = "left"; g.fillStyle = "#2b1d0e"; g.fillText(m.label, x + 5, y + h - 9); const a = `α ${kit.fmt((m.a[2] + m.a[3]) / 2, 2)}`; g.font = draw.font(13, 800); const tw = g.measureText(a).width + 10; g.fillStyle = "rgba(25,17,8,.82)"; g.fillRect(x + w - tw - 4, y + 4, tw, 19); g.fillStyle = "#ffe7a8"; g.fillText(a, x + w - tw + 1, y + 18);
    }
    /** Səthin üstündəki seçim çərçivəsi. */
    function mark(g, h, id, label) {
        const c = h.shape === "concave" ? A.arc(h) : null; g.strokeStyle = "#ffd669"; g.lineWidth = 5; g.beginPath(); let p;
        if (id === "ceiling") { g.moveTo(X(h, 0), Y(h.H) - 8); g.lineTo(X(h, h.L), Y(h.H) - 8); p = [600, Y(h.H) + 22]; } else if (id === "front") { g.moveTo(X(h, 0) - 8, Y(h.H)); g.lineTo(X(h, 0) - 8, Y(A.STAGE_H)); p = [X(h, 0) + 74, Y(h.H * 0.7)]; } else if (id === "back") { if (c) g.arc(X(h, c.cx), Y(c.cy), c.R * PX + 8, -c.a1, -c.a0); else { g.moveTo(X(h, h.L) + 8, Y(h.H)); g.lineTo(X(h, h.L) + 8, Y(A.rise(h))); } p = [X(h, h.L) - 76, Y(h.H * 0.62)]; } else { outline(g, h); p = [600, Y(h.H * 0.55)]; }
        g.stroke(); draw.tag(g, label, p[0], p[1], {size: 14, bg: "#ffd669", color: "#2b1d00", border: "#8a5b00"});
    }
    return {hall, performer, ear, wave, fan, path, shelf, card, mark, grad};
}
