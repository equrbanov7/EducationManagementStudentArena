// «Kilidli otaq» — yaxın planlar, 2-ci hissə: maqnitli labirint, rəqqaslı saat, şifrəli qapı və səhərə açılan dəhliz.
import {LLIM, MAZE, mazeGoal} from "./det_escape_model.js";
import {C, SYM} from "./det_escape_room.js";

export const CLK = {x: 612, y: 104, s: 440};                                  // rəqqasın asılma nöqtəsi, 1 m = 440 px
export const WATCH = {x: 1010, y: 442, r: 82};
export const WHEEL = i => ({x: 474 + i * 66, y: 322, w: 56, h: 104});
export const HANDLE = {x: 756, y: 500, r: 46};

export function createCase(kit, P, L, B) {
    const {draw} = kit, {roundRect} = draw, {text} = L;

    // ── 4. labirint ───────────────────────────────────────────────────────
    let mz = null, mzKey = null; const M = MAZE, MW = M.cols * M.cell, MH = M.rows * M.cell;
    function mazeStatic(maze, id) {
        if (mzKey === id) return mz; mzKey = id; mz = P.bake(1200, 720, g => {
            g.drawImage(B.back, 0, 0); B.lampLight(g, 600, 300, 680, 0.24); g.drawImage(B.table, 0, 0); P.wood(g, M.x - 54, M.y - 60, MW + 108, MH + 114, "#8c5832", {along: "x", r: 12, seed: 301}); for (const [x, y] of [[M.x - 54, M.y - 60], [M.x + MW + 22, M.y - 60], [M.x - 54, M.y + MH + 22], [M.x + MW + 22, M.y + MH + 22]]) P.brass(g, x, y, 32, 32, 6);
            text(g, "POLAD KÜRƏ YUVAYA ÇATANDA QUTU AÇILIR", 600, M.y - 24, 17, "#ffe6b5", "center", 800); g.fillStyle = "#10090a"; roundRect(g, M.x - 8, M.y - 8, MW + 16, MH + 16, 6); g.fill(); P.wood(g, M.x, M.y, MW, MH, "#c79a62", {along: "x", seed: 302, grain: 0.1});
            g.fillStyle = "rgba(70,40,10,.10)"; for (let y = 0; y < M.rows; y++) for (let x = 0; x < M.cols; x++) if ((x + y) % 2) g.fillRect(M.x + x * M.cell, M.y + y * M.cell, M.cell, M.cell);
            const q = mazeGoal(), s = g.createRadialGradient(q.x, q.y, 3, q.x, q.y, 27); s.addColorStop(0, "#0b0604"); s.addColorStop(0.75, "#2a170b"); s.addColorStop(1, "#6b431f"); g.fillStyle = s; g.beginPath(); g.arc(q.x, q.y, 27, 0, 6.284); g.fill(); g.strokeStyle = C.brass; g.lineWidth = 3; g.stroke();
            g.lineCap = "round"; for (const [dx, dy, c, w] of [[4, 6, "rgba(40,18,4,.4)", 11], [0, 0, "#4f2c14", 10], [-1, -1.5, "#a06b3a", 5]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (const e of maze.segs) { g.moveTo(e.x1 + dx, e.y1 + dy); g.lineTo(e.x2 + dx, e.y2 + dy); } g.stroke(); }
        }, 2); return mz;
    }
    function magnet(g, S) {
        const {maze, ball, mag, t} = S, k = S.anim.box; g.drawImage(mazeStatic(maze, S.room.magnet.maze), 0, 0, 1200, 720);
        if (S.found.magnet) { const d = Math.hypot(mag.x - ball.x, mag.y - ball.y); for (let i = 0; i < 3; i++) { const r = 26 + ((t * 26 + i * 22) % 66); g.strokeStyle = `rgba(196,40,32,${0.42 * (1 - r / 94)})`; g.lineWidth = 2.4; g.beginPath(); g.arc(mag.x, mag.y, r, 0, 6.284); g.stroke(); } g.globalAlpha = 0.82; L.magnetIcon(g, mag.x, mag.y, S.hot === "mag" || S.grab ? 27 : 24, 0); g.globalAlpha = 1; if (S.F > 22) { g.strokeStyle = `rgba(255,235,190,${Math.min(0.8, S.F / 160)})`; g.lineWidth = 1.6; for (const o of [-7, 0, 7]) { const nx = -(mag.y - ball.y) / (d || 1), ny = (mag.x - ball.x) / (d || 1); g.beginPath(); g.moveTo(ball.x, ball.y); g.quadraticCurveTo((ball.x + mag.x) / 2 + nx * o * 3, (ball.y + mag.y) / 2 + ny * o * 3, mag.x, mag.y); g.stroke(); } } }
        g.fillStyle = "rgba(30,12,2,.45)"; g.beginPath(); g.ellipse(ball.x + 5, ball.y + 8, 16, 12, 0, 0, 6.284); g.fill(); P.ball(g, ball.x, ball.y, M.ball, "#dfe6ec", "#39414b");
        g.fillStyle = "rgba(255,255,255,.055)"; g.beginPath(); g.moveTo(M.x, M.y); g.lineTo(M.x + 220, M.y); g.lineTo(M.x + 60, M.y + MH); g.lineTo(M.x, M.y + MH); g.fill();
        if (!S.found.magnet) draw.tag(g, "Kürə şüşənin altındadır. Onu uzaqdan tərpədən bir şey lazımdır.", 600, 390, {bg: "rgba(20,12,8,.92)", color: "#ffe6b5", size: 18, border: C.brass});
        if (k > 0.01) { const y = 612 - k * 72; g.save(); g.globalAlpha = Math.min(1, k * 1.4); P.wood(g, 470, y, 260, 92, "#6b3e27", {along: "x", r: 8, seed: 311}); g.fillStyle = "#4e1a22"; roundRect(g, 484, y + 12, 232, 62, 6); g.fill(); L.keyIcon(g, 596, y + 40, 46 * (0.7 + 0.3 * k)); g.restore(); }
    }

    // ── 5. saat ───────────────────────────────────────────────────────────
    const caseBg = P.bake(1200, 720, g => {
        g.drawImage(B.back, 0, 0); P.wood(g, 430, 0, 368, 660, "#5d3620", {seed: 321}); g.fillStyle = "#0c0705"; roundRect(g, 464, 46, 300, 594, 10); g.fill(); g.strokeStyle = C.brass; g.lineWidth = 3; g.stroke(); const q = g.createLinearGradient(464, 0, 764, 0); q.addColorStop(0, "rgba(90,50,24,.55)"); q.addColorStop(0.5, "rgba(120,70,34,.25)"); q.addColorStop(1, "rgba(60,30,12,.6)"); g.fillStyle = q; g.fillRect(468, 50, 292, 586);
        P.brass(g, 572, 90, 80, 18, 4); g.fillStyle = "#efe2c2"; g.fillRect(708, 110, 44, 510); for (let cm = 0; cm <= 114; cm++) { const y = CLK.y + cm / 100 * CLK.s; if (y > 616 || y < 110) continue; const big = cm % 10 === 0; g.strokeStyle = C.ink; g.lineWidth = big ? 2 : 1; g.beginPath(); g.moveTo(708, y); g.lineTo(708 + (big ? 17 : cm % 5 ? 7 : 11), y); g.stroke(); if (big && cm && cm < 115) text(g, String(cm), 751, y + 5, 14, C.ink, "right"); }
        P.wood(g, 60, 74, 330, 560, "#64391f", {r: 10, seed: 322}); P.ball(g, 225, 236, 136, "#e3c078", "#5f4013"); g.fillStyle = "#f8efda"; g.beginPath(); g.arc(225, 236, 120, 0, 6.284); g.fill(); ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((n, i) => { const a = i * Math.PI / 6 - Math.PI / 2; text(g, n, 225 + Math.cos(a) * 98, 236 + Math.sin(a) * 98 + 7, 19, C.ink, "center", 800); });
        P.brass(g, 844, 100, 320, 156, 10); g.strokeStyle = "rgba(60,35,8,.7)"; g.lineWidth = 2; roundRect(g, 854, 110, 300, 136, 6); g.stroke();
    });
    function clock(g, S) {
        const {pend, room, L: len, t} = S, c = room.clock, a = pend.a; g.drawImage(caseBg, 0, 0, 1200, 720); text(g, "Bu saat düz işləyəndə", 1004, 150, 18, "#35210a", "center", 650); text(g, `dəqiqədə ${c.beats} dəfə`, 1004, 186, 25, "#2b1a08", "center", 800); text(g, "tıqqıldayır", 1004, 216, 18, "#35210a", "center", 650);
        g.save(); g.beginPath(); g.roundRect(466, 48, 296, 590, 9); g.clip(); g.translate(CLK.x, CLK.y); g.rotate(-a); const y = len * CLK.s; g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(4, 0, 6, LLIM[1] * CLK.s + 26); P.brass(g, -3, 0, 6, LLIM[1] * CLK.s + 26, 2, true); P.brass(g, -9, y + 34, 18, 11, 3); P.ball(g, 0, y, 38, "#f7dc98", "#76521c"); g.strokeStyle = "rgba(90,58,16,.5)"; g.lineWidth = 2; g.beginPath(); g.arc(0, y, 27, 0, 6.284); g.stroke(); g.strokeStyle = S.hot === "bob" || S.grab ? "#fff3c4" : "rgba(255,240,190,.55)"; g.lineWidth = 3; g.beginPath(); g.moveTo(-9, y - 7); g.lineTo(0, y - 16); g.lineTo(9, y - 7); g.moveTo(-9, y + 7); g.lineTo(0, y + 16); g.lineTo(9, y + 7); g.stroke(); g.restore();
        const my = CLK.y + len * CLK.s; g.strokeStyle = "#b3261e"; g.lineWidth = 2; g.beginPath(); g.moveTo(690, my); g.lineTo(730, my); g.stroke(); g.fillStyle = "#b3261e"; g.beginPath(); g.moveTo(708, my); g.lineTo(696, my - 7); g.lineTo(696, my + 7); g.fill();
        g.strokeStyle = C.ink; g.lineCap = "round"; const m = S.hands; for (const [r, w, k] of [[58, 7, m / 12], [84, 4.5, m]]) { g.lineWidth = w; g.beginPath(); g.moveTo(225, 236); g.lineTo(225 + Math.sin(k) * r, 236 - Math.cos(k) * r); g.stroke(); } P.ball(g, 225, 236, 8, "#f5dc96", "#5f4013");
        // kiçik pəncərə
        const o = S.anim.hatch, x = 145, yy = 424, w = 160, h = 176; g.fillStyle = "#0a0504"; roundRect(g, x, yy, w, h, 8); g.fill(); if (o > 0.03) { const q = g.createRadialGradient(225, 506, 5, 225, 506, 90); q.addColorStop(0, "#ffe9b0"); q.addColorStop(1, "#7a4a18"); g.fillStyle = q; g.globalAlpha = o; roundRect(g, x, yy, w, h, 8); g.fill(); text(g, String(c.digit), 225, 548 + Math.sin(t * 2) * 2, 110, "#4a1610", "center", 800); g.globalAlpha = 1; }
        for (const d of [-1, 1]) { const lw = (w / 2) * (1 - o * 0.86), px = d < 0 ? x : x + w - lw; P.wood(g, px, yy, lw, h, "#8a5630", {r: 3, seed: 331 + d}); if (o < 0.5) P.ball(g, 225 + d * 9, 512, 5, "#f5dc96", "#5f4013"); } g.strokeStyle = C.brass; g.lineWidth = 4; roundRect(g, x, yy, w, h, 8); g.stroke();
        for (let i = 0; i < 6; i++) { g.fillStyle = i < S.streak ? "#ffd76f" : "rgba(255,226,160,.22)"; g.beginPath(); g.arc(170 + i * 22, 616, 6, 0, 6.284); g.fill(); }
        watch(g, S);
    }
    function watch(g, S) {
        const {x, y, r} = WATCH; draw.shadow(g, x, y + r + 12, 190, 0.5); P.brass(g, x - 13, y - r - 26, 26, 26, 5); P.ball(g, x, y, r, "#dfe5ea", "#4b545f"); g.fillStyle = "#fbf6ea"; g.beginPath(); g.arc(x, y, r - 13, 0, 6.284); g.fill(); g.strokeStyle = "#2b2f36"; for (let i = 0; i < 60; i += 5) { const a = i / 30 * Math.PI; g.lineWidth = i % 15 ? 1.4 : 3; g.beginPath(); g.moveTo(x + Math.sin(a) * (r - 17), y - Math.cos(a) * (r - 17)); g.lineTo(x + Math.sin(a) * (r - 25), y - Math.cos(a) * (r - 25)); g.stroke(); } const a = S.watch.t / 30 * Math.PI; g.strokeStyle = "#b3261e"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a) * (r - 24), y - Math.cos(a) * (r - 24)); g.stroke(); P.ball(g, x, y, 6, "#f5dc96", "#5f4013");
        text(g, `${kit.fmt(S.watch.t, 1)} s`, x - 62, y + r + 44, 22, "#ffe6b5"); text(g, `${S.watch.n} tıqqıltı`, x + 58, y + r + 44, 20, "#ffe6b5"); text(g, S.watch.on ? "Dayandırmaq üçün basın" : S.watch.n ? "Yenidən ölçmək üçün basın" : "Başlamaq üçün basın", x, y + r + 74, 15, "#d8c39a", "center", 600);
    }

    // ── 6. qapı ───────────────────────────────────────────────────────────
    const dawn = P.bake(1200, 720, g => {
        const q = g.createLinearGradient(0, 40, 0, 640); q.addColorStop(0, "#fbe6b8"); q.addColorStop(0.5, "#f8c98a"); q.addColorStop(1, "#c77f4c"); g.fillStyle = q; g.fillRect(330, 40, 520, 610); const s = g.createRadialGradient(600, 260, 10, 600, 260, 300); s.addColorStop(0, "#fffdf0"); s.addColorStop(0.25, "rgba(255,240,190,.9)"); s.addColorStop(1, "rgba(255,220,150,0)"); g.fillStyle = s; g.fillRect(330, 40, 520, 610);
        g.fillStyle = "#8b5a3a"; g.beginPath(); g.moveTo(340, 650); g.lineTo(500, 390); g.lineTo(700, 390); g.lineTo(840, 650); g.fill(); for (let i = 0; i < 9; i++) { const k = i / 9; g.strokeStyle = "rgba(60,30,12,.35)"; g.lineWidth = 2; g.beginPath(); g.moveTo(340 + 160 * k * k ** 0.2, 650 - 260 * k); g.lineTo(840 - 140 * k * k ** 0.2, 650 - 260 * k); g.stroke(); }
        g.fillStyle = "#76503a"; g.beginPath(); g.moveTo(330, 40); g.lineTo(500, 150); g.lineTo(500, 392); g.lineTo(330, 650); g.fill(); g.beginPath(); g.moveTo(850, 40); g.lineTo(700, 150); g.lineTo(700, 392); g.lineTo(850, 650); g.fill(); g.fillStyle = "rgba(255,232,180,.32)"; for (const d of [0, 1]) { const X = v => (d ? 1190 - v : v); g.beginPath(); g.moveTo(X(372), 170); g.lineTo(X(430), 200); g.lineTo(X(430), 400); g.lineTo(X(372), 460); g.fill(); g.beginPath(); g.moveTo(X(454), 210); g.lineTo(X(484), 224); g.lineTo(X(484), 370); g.lineTo(X(454), 390); g.fill(); }
    });
    const leaf = P.bake(420, 620, g => {
        P.wood(g, 0, 0, 420, 620, "#6d3d25", {r: 3, seed: 341}); for (const [y, h] of [[34, 196], [420, 170]]) { g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(44, y, 332, h); P.wood(g, 54, y + 10, 312, h - 20, "#7c472c", {r: 3, seed: 342 + y}); g.strokeStyle = "rgba(255,215,160,.2)"; g.lineWidth = 2; g.strokeRect(54, y + 10, 312, h - 20); }
        P.brass(g, 58, 206, 304, 208, 12); g.strokeStyle = "rgba(60,35,8,.75)"; g.lineWidth = 2; roundRect(g, 68, 216, 284, 188, 8); g.stroke(); for (const [x, y] of [[78, 226], [342, 226], [78, 394], [342, 394]]) P.ball(g, x, y, 5, "#f7dc98", "#4b330f");
    });
    function door(g, S) {
        const k = S.anim.open, {room, wheels, t} = S; g.drawImage(B.back, 0, 0, 1200, 720); P.wood(g, 356, 34, 34, 612, "#4a2919", {seed: 351}); P.wood(g, 810, 34, 34, 612, "#4a2919", {seed: 352}); P.wood(g, 344, 18, 512, 24, "#6b3f27", {along: "x", r: 4, seed: 353});
        g.save(); g.beginPath(); g.rect(390, 42, 420, 604); g.clip(); g.drawImage(dawn, 0, 0, 1200, 720); g.restore();
        if (k > 0) { g.globalCompositeOperation = "lighter"; for (let i = 0; i < 7; i++) { const a = -1.1 + i * 0.37 + Math.sin(t * 0.3 + i) * 0.04; g.fillStyle = `rgba(255,226,160,${0.07 * k})`; g.beginPath(); g.moveTo(600, 260); g.lineTo(600 + Math.sin(a) * 900, 260 + Math.cos(a) * 900); g.lineTo(600 + Math.sin(a + 0.16) * 900, 260 + Math.cos(a + 0.16) * 900); g.fill(); } g.globalCompositeOperation = "source-over"; }
        const sx = 1 - 0.86 * k; g.save(); g.translate(390 + (S.rattle || 0), 42); g.transform(sx, -0.09 * k, 0, 1, 0, 0); g.drawImage(leaf, 0, 0, 420, 604);
        g.translate(-390, -42); if (k < 0.6) { room.order.forEach((p, i) => { const w = WHEEL(i); P.symbol(g, p, w.x + w.w / 2, 284, 15, "#3d270c"); wheel(g, w, S, i); }); const hx = HANDLE.x, hy = HANDLE.y; P.brass(g, hx - 12, hy - 34, 24, 68, 6, true); g.save(); g.translate(hx, hy); g.rotate(S.anim.handle * 0.7); P.brass(g, -84, -9, 92, 18, 8); g.restore(); P.ball(g, hx, hy, 13, "#f7dc98", "#5f4013"); }
        g.restore(); if (k < 0.05) { text(g, "Dəstəyi basın", HANDLE.x - 60, 556, 15, "#ffe6b5", "center", 650); note(g, S); } else if (k > 0.75) letter(g, S, (k - 0.75) * 4);
    }
    function wheel(g, w, S, i) {
        g.save(); roundRect(g, w.x, w.y, w.w, w.h, 7); g.fillStyle = "#120b07"; g.fill(); g.clip(); const v = S.roll[i], b = Math.round(v); for (let d = b - 2; d <= b + 2; d++) { const off = (d - v) * 50, y = w.y + w.h / 2 + off, q = Math.max(0, 1 - Math.abs(off) / 72); g.globalAlpha = q; text(g, String(((d % 10) + 10) % 10), w.x + w.w / 2, y + 15, 40, "#ffe5a8", "center", 800); } g.globalAlpha = 1; const s = g.createLinearGradient(0, w.y, 0, w.y + w.h); s.addColorStop(0, "rgba(0,0,0,.85)"); s.addColorStop(0.35, "rgba(0,0,0,0)"); s.addColorStop(0.65, "rgba(0,0,0,0)"); s.addColorStop(1, "rgba(0,0,0,.85)"); g.fillStyle = s; g.fillRect(w.x, w.y, w.w, w.h); g.restore(); g.strokeStyle = S.hot === "w" + i ? "#fff0bd" : C.brassD; g.lineWidth = 3; roundRect(g, w.x, w.y, w.w, w.h, 7); g.stroke();
    }
    function note(g, S) {
        P.paper(g, 66, 150, 236, 292); text(g, "Dəftərçəniz", 184, 186, 21, C.ink, "center", 800); ["light", "balance", "water", "clock"].forEach((k, i) => { const y = 226 + i * 50; P.symbol(g, k, 100, y, 13, "#6b4a2a"); text(g, SYM[k], 128, y + 6, 18, C.ink, "left", 650); text(g, S.solved[k] ? String(S.digits[k]) : "?", 270, y + 8, 25, S.solved[k] ? "#8f2a1b" : "#8a6c48", "center", 800); });
        P.paper(g, 902, 180, 236, 176); text(g, "Rəqəmlərin sırası", 1020, 216, 19, C.ink, "center", 800); text(g, "kilidin üstündəki", 1020, 248, 17, "#4c3015", "center", 600); text(g, "işarələrlə eynidir:", 1020, 272, 17, "#4c3015", "center", 600); S.room.order.forEach((k, i) => P.symbol(g, k, 948 + i * 48, 316, 14, "#6b4a2a"));
    }
    function letter(g, S, a) {
        g.save(); g.globalAlpha = Math.min(1, a); P.paper(g, 836, 120, 316, 400, "#f7ecd2"); text(g, "Afərin!", 994, 172, 32, "#7a1f18", "center", 800); ["Qapını güclə yox,", "ölçmə ilə açdınız:", "güzgü, qol, su, maqnit", "və rəqqas sizə tabe oldu.", "Dəhlizdə çay hazırdır."].forEach((s, i) => text(g, s, 994, 216 + i * 32, 19, C.ink, "center", 600)); text(g, "Professor Ziya Qaranquş", 994, 402, 18, "#4c3015", "center", 750); g.strokeStyle = "rgba(90,58,16,.4)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(866, 424); g.lineTo(1122, 424); g.stroke(); text(g, `Şifrə ${S.room.code.join(" ")}`, 994, 458, 20, "#7a1f18", "center", 800); text(g, S.hintSum ? `İpucu: ${S.hintSum}` : "Heç bir ipucu alınmadı", 994, 490, 16, "#4c3015", "center", 650); g.restore();
    }
    return {magnet, clock, door};
}
