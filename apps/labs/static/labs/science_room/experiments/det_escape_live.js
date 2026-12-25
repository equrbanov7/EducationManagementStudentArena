// «Kilidli otaq» — otağın canlı təbəqəsi: siyirmə, kitab, qlobus, qapı, rəsm, saat, lampa işığı və alt zolaq (tapılan əşyalar, rəqəmlər).
import {FILTERS} from "./det_escape_model.js";
import {C, SPOTS, SYM} from "./det_escape_room.js";

export const STRIP = {y: 654, h: 58};
export const BACK = {x: 14, y: 12, w: 160, h: 42}, HINT = {x: 1012, y: 660, w: 168, h: 46};
export const digitBox = d => ({x: 500 + d * 50, y: 660, w: 45, h: 46});
export const MINE = [["filters", "Rəngli şüşələr"], ["weights", "Daşlar"], ["magnet", "Maqnit"], ["key", "Açar"]];

export function createLive(kit, P) {
    const {draw, fx} = kit, {roundRect, font} = draw, {mix, rgba} = fx;
    const text = (g, s, x, y, size, color, align = "center", weight = 700) => { g.font = font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); };

    function magnetIcon(g, x, y, s, a = 0) {
        g.save(); g.translate(x, y); g.rotate(a); g.lineCap = "butt"; g.lineWidth = s * 0.46; const q = g.createLinearGradient(-s, 0, s, 0); q.addColorStop(0, "#e4574b"); q.addColorStop(0.5, "#b52a25"); q.addColorStop(1, "#7f1714"); g.strokeStyle = q;
        g.beginPath(); g.moveTo(-s * 0.6, -s * 0.5); g.lineTo(-s * 0.6, s * 0.1); g.arc(0, s * 0.1, s * 0.6, Math.PI, 0, true); g.lineTo(s * 0.6, -s * 0.5); g.stroke();
        g.fillStyle = "#e2e7ec"; for (const d of [-1, 1]) g.fillRect(d * s * 0.6 - s * 0.23, -s * 0.95, s * 0.46, s * 0.46); g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(-s * 0.78, -s * 0.48, s * 0.1, s * 0.6); g.restore();
    }
    function keyIcon(g, x, y, s, a = 0) { g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = C.brass; g.lineWidth = s * 0.2; g.beginPath(); g.arc(-s * 0.55, 0, s * 0.32, 0, 6.284); g.moveTo(-s * 0.23, 0); g.lineTo(s * 0.9, 0); g.moveTo(s * 0.55, 0); g.lineTo(s * 0.55, s * 0.34); g.moveTo(s * 0.8, 0); g.lineTo(s * 0.8, s * 0.42); g.stroke(); g.restore(); }
    function weight(g, x, y, m, s = 1) {
        const w = (m === 200 ? 54 : m === 100 ? 45 : 36) * s, h = w * 1.05, q = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); q.addColorStop(0, "#8d6322"); q.addColorStop(0.3, "#f4d791"); q.addColorStop(0.65, C.brass); q.addColorStop(1, "#6d4a18");
        g.strokeStyle = "#c79a45"; g.lineWidth = 3.4 * s; g.beginPath(); g.arc(x, y - h - 5 * s, 6 * s, 0, 6.284); g.stroke(); g.fillStyle = q; roundRect(g, x - w * 0.2, y - h - 1, w * 0.4, 9 * s, 2); g.fill(); roundRect(g, x - w / 2, y - h + 7 * s, w, h - 7 * s, 5 * s); g.fill(); g.strokeStyle = "rgba(60,35,8,.6)"; g.lineWidth = 1; g.stroke();
        if (s > 0.7) text(g, String(m), x, y - h * 0.32, 15 * s, "#3b240a", "center", 800);
    }
    function lens(g, x, y, r, k, on = true) { g.beginPath(); g.arc(x, y, r, 0, 6.284); if (k === "none") { g.fillStyle = "rgba(235,240,245,.10)"; g.fill(); } else { const q = g.createRadialGradient(x - r * 0.4, y - r * 0.4, 1, x, y, r); q.addColorStop(0, mix(FILTERS[k].color, "#ffffff", 0.55)); q.addColorStop(1, mix(FILTERS[k].color, "#000000", on ? 0.25 : 0.55)); g.fillStyle = q; g.fill(); } g.lineWidth = Math.max(2, r * 0.16); g.strokeStyle = C.brass; g.stroke(); }

    // ── otaqdakı canlı əşyalar ────────────────────────────────────────────
    function painting(g, S) {
        P.wood(g, 600, 108, 160, 184, "#a67a32", {r: 3, seed: 71, grain: 0.1}); g.strokeStyle = "#f3d88f"; g.lineWidth = 2; g.strokeRect(606, 114, 148, 172); g.fillStyle = "#17120e"; g.fillRect(614, 122, 132, 156);
        if (S.mini) { g.globalAlpha = S.solved.light ? 1 : 0.34; g.drawImage(S.mini, 616, 124, 128, 152); g.globalAlpha = 1; }
        P.brass(g, 640, 96, 80, 9, 4); g.fillStyle = "rgba(255,226,160,.07)"; g.beginPath(); g.moveTo(645, 105); g.lineTo(715, 105); g.lineTo(770, 300); g.lineTo(590, 300); g.fill();
    }
    function miniScale(g, S) {
        const a = S.solved.balance ? 0 : -0.13 + Math.sin(S.t * 0.8) * 0.012; P.brass(g, 632, 422, 64, 7, 3); P.brass(g, 660, 340, 7, 84, 2, true); g.save(); g.translate(663.5, 342); g.rotate(a); P.brass(g, -52, -3, 104, 6, 3); g.restore(); P.ball(g, 663.5, 342, 6, "#f0cf85", "#6b4a18");
        const L = [663.5 - Math.cos(a) * 34, 342 - Math.sin(a) * 34], R = [663.5 + Math.cos(a) * 46, 342 + Math.sin(a) * 46]; g.strokeStyle = "#c9b58a"; g.lineWidth = 1.3; g.beginPath(); g.moveTo(...L); g.lineTo(L[0], L[1] + 26); g.moveTo(...R); g.lineTo(R[0], R[1] + 22); g.stroke(); P.wood(g, L[0] - 13, L[1] + 26, 26, 21, "#4a4d52", {r: 2, seed: 81}); g.strokeStyle = "#c79a45"; g.lineWidth = 1.5; g.strokeRect(L[0] - 13, L[1] + 32, 26, 6); if (S.found.weights) weight(g, R[0], R[1] + 40, 50, 0.42);
    }
    function miniTank(g, S) {
        g.strokeStyle = "#a98144"; g.lineWidth = 3; g.beginPath(); g.moveTo(804, 428); g.lineTo(804, 316); g.lineTo(770, 316); g.stroke(); g.lineWidth = 1; g.strokeStyle = "#ddd2b8"; g.beginPath(); g.moveTo(774, 316); g.lineTo(774, 344); g.stroke(); P.owl(g, 774, 374, 0.25);
        g.fillStyle = "rgba(90,165,200,.55)"; g.fillRect(756, 390 + Math.sin(S.t * 2) * 0.6, 36, 36); g.strokeStyle = "rgba(215,238,248,.75)"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(754, 366); g.lineTo(755, 427); g.lineTo(793, 427); g.lineTo(794, 366); g.stroke();
    }
    function deskLamp(g, S) {
        P.brass(g, 838, 420, 48, 9, 4); P.brass(g, 859, 356, 6, 66, 2, true); const q = g.createLinearGradient(0, 328, 0, 360); q.addColorStop(0, "#4fae7a"); q.addColorStop(1, "#17553a"); g.fillStyle = q; g.beginPath(); g.moveTo(822, 360); g.quadraticCurveTo(826, 330, 862, 328); g.quadraticCurveTo(898, 330, 902, 360); g.closePath(); g.fill(); g.fillStyle = "#ffedb8"; g.fillRect(826, 358, 72, 4);
        const fl = 0.92 + Math.sin(S.t * 7.3) * 0.02 + Math.sin(S.t * 2.1) * 0.03, w = g.createRadialGradient(862, 372, 6, 862, 390, 250); w.addColorStop(0, `rgba(255,222,150,${0.5 * fl})`); w.addColorStop(0.35, `rgba(255,200,110,${0.16 * fl})`); w.addColorStop(1, "rgba(255,190,90,0)"); g.globalCompositeOperation = "lighter"; g.fillStyle = w; g.fillRect(600, 130, 520, 520); g.globalCompositeOperation = "source-over";
    }
    function drawer(g, S) {
        const k = S.anim.drawer, y = 456 + k * 26; if (k > 0.02) { g.fillStyle = "#120805"; g.fillRect(642, 456, 126, 20 + k * 20); if (S.found.filters < 1 || k > 0.5) for (const [i, c] of ["red", "green", "blue"].entries()) lens(g, 676 + i * 29, 474 + k * 4, 10, c); }
        P.wood(g, 641, y, 128, 47, "#6b3e27", {along: "x", r: 3, seed: 91}); g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 1.5; g.strokeRect(648, y + 7, 114, 33); P.brass(g, 688, y + 19, 34, 7, 3);
    }
    function book(g, S) {
        const k = S.anim.book, x = 332, y = 274; if (k > 0.02) { g.fillStyle = "#090403"; g.fillRect(326, 186, 44, 88); if (S.anim.bookItem > 0) for (const [i, m] of [50, 100, 200].entries()) weight(g, 335 + i * 13, y, m, 0.34); }
        g.save(); g.translate(x, y); g.rotate(-k * 0.42); g.translate(-k * 10, 0); const q = g.createLinearGradient(0, 0, 32, 0); q.addColorStop(0, "#7d1717"); q.addColorStop(0.35, "#d8463a"); q.addColorStop(1, "#7a1616"); g.fillStyle = q; roundRect(g, 0, -86, 32, 86, 2); g.fill(); g.fillStyle = "#f0cd7c"; g.fillRect(2, -76, 28, 2.4); g.fillRect(2, -14, 28, 2.4); g.strokeStyle = "#f0cd7c"; g.lineWidth = 2; g.beginPath(); g.arc(16, -45, 8, 0, 6.284); g.moveTo(16, -58); g.lineTo(16, -32); g.stroke(); g.restore();
    }
    function globe(g, S) {
        const x = 526, y = 462, r = 41, k = S.anim.globe; g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.ellipse(x, 638, 50, 9, 0, 0, 6.284); g.fill(); for (const d of [-1, 0, 1]) { g.save(); g.translate(x, 520); g.rotate(d * 0.2); P.wood(g, -4, 0, 8, 116, "#7a482c", {seed: 101 + d}); g.restore(); } P.wood(g, x - 50, 510, 100, 13, "#7a482c", {along: "x", r: 5, seed: 104});
        g.save(); if (k > 0.02) { g.fillStyle = "#1a0d07"; g.beginPath(); g.ellipse(x, y, r, 9, 0, 0, 6.284); g.fill(); if (S.anim.globeItem > 0) magnetIcon(g, x, y - 6, 15, 0.2); }
        for (const top of [true, false]) {
            g.save(); if (top) { g.translate(x - r, y); g.rotate(-k * 1.15); g.translate(-(x - r), -y); } g.beginPath(); g.arc(x, y, r, top ? Math.PI : 0, top ? 0 : Math.PI); g.closePath(); g.clip(); P.ball(g, x, y, r, "#6fa3b0", "#16323f"); g.fillStyle = "rgba(196,164,96,.88)";
            for (let i = 0; i < 6; i++) { const u = ((i / 6 + S.spin * 0.16) % 1) * 2 - 0.5, px = x + (u - 0.5) * r * 2, sq = Math.sqrt(Math.max(0, 1 - ((px - x) / r) ** 2)); g.beginPath(); g.ellipse(px, y - 16 + (i * 37) % 34, 13 * sq + 0.1, 8 + (i % 3) * 4, 0.3 * i, 0, 6.284); g.fill(); }
            g.fillStyle = "rgba(255,255,255,.16)"; g.beginPath(); g.ellipse(x - 14, y - 17, 13, 8, -0.6, 0, 6.284); g.fill(); g.restore();
        }
        g.restore(); g.strokeStyle = C.brass; g.lineWidth = 3.4; g.beginPath(); g.arc(x, y, r + 5, -0.3, Math.PI + 0.3); g.stroke();
    }
    function mazeBox(g, S) {
        P.wood(g, 296, 402, 146, 64, "#8a5630", {along: "x", r: 4, seed: 111}); P.brass(g, 296, 402, 12, 12, 2); P.brass(g, 430, 402, 12, 12, 2); P.brass(g, 296, 454, 12, 12, 2); P.brass(g, 430, 454, 12, 12, 2); g.fillStyle = "#1b2a2b"; g.fillRect(314, 414, 110, 40); g.strokeStyle = "#cfa75c"; g.lineWidth = 2; g.beginPath(); for (const [a, b, c, d] of [[332, 414, 332, 440], [350, 428, 350, 454], [368, 414, 368, 440], [368, 440, 388, 440], [388, 426, 406, 426], [406, 426, 406, 446]]) { g.moveTo(a, b); g.lineTo(c, d); } g.stroke(); P.ball(g, S.found.key ? 416 : 322, S.found.key ? 446 : 422, 5, "#e6ebf0", "#4a525c"); g.fillStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.moveTo(314, 414); g.lineTo(360, 414); g.lineTo(336, 454); g.lineTo(314, 454); g.fill();
    }
    function clock(g, S) {
        const a = Math.sin(S.t * Math.PI * 1.25) * 0.11; g.save(); g.beginPath(); g.rect(934, 268, 62, 262); g.clip(); g.strokeStyle = "#c9a45c"; g.lineWidth = 3; g.beginPath(); g.moveTo(965, 262); g.lineTo(965 + Math.sin(a) * 196, 262 + Math.cos(a) * 196); g.stroke(); P.ball(g, 965 + Math.sin(a) * 206, 262 + Math.cos(a) * 206, 17, "#f2d288", "#7a561e"); g.fillStyle = "rgba(180,215,225,.10)"; g.fillRect(934, 268, 62, 262); g.fillStyle = "rgba(255,255,255,.07)"; g.beginPath(); g.moveTo(938, 268); g.lineTo(960, 268); g.lineTo(944, 530); g.lineTo(938, 530); g.fill(); g.restore();
        g.strokeStyle = C.ink; g.lineCap = "round"; for (const [r, w, k] of [[20, 4, 0.8], [30, 2.6, 2.4]]) { g.lineWidth = w; g.beginPath(); g.moveTo(965, 182); g.lineTo(965 + Math.cos(k + S.t * 0.002) * r, 182 + Math.sin(k + S.t * 0.002) * r); g.stroke(); } if (!S.found.key || !S.anim.clockOpen) { P.brass(g, 988, 392, 11, 17, 3); g.fillStyle = "#1a0f06"; g.fillRect(992, 397, 3, 7); }
    }
    function door(g, S) {
        if (S.opened) { const q = g.createRadialGradient(1112, 330, 8, 1112, 360, 230); q.addColorStop(0, "#fffbe6"); q.addColorStop(0.4, "#f9d694"); q.addColorStop(1, "#a9673c"); g.fillStyle = q; g.fillRect(1043, 150, 132, 450); P.wood(g, 1043, 150, 24, 450, "#6a3b24", {seed: 121}); return; }
        P.wood(g, 1043, 150, 132, 450, "#6a3b24", {seed: 121}); for (const [y, h] of [[168, 150], [430, 150]]) { g.strokeStyle = "rgba(0,0,0,.5)"; g.lineWidth = 3; g.strokeRect(1058, y, 102, h); g.strokeStyle = "rgba(255,210,150,.16)"; g.lineWidth = 1.4; g.strokeRect(1061, y + 3, 102, h); }
        P.brass(g, 1054, 344, 110, 62, 6); S.order.forEach((k, i) => { const x = 1069 + i * 27; P.symbol(g, k, x, 357, 7, "#3d270c"); g.fillStyle = "#1a120a"; roundRect(g, x - 10, 368, 20, 29, 3); g.fill(); text(g, S.solved[k] ? String(S.digits[k]) : "•", x, 389, 17, S.solved[k] ? "#ffdf8f" : "#8b7a5e"); }); P.ball(g, 1154, 424, 8, "#f0cf85", "#6b4a18");
    }
    /** Göstəricinin altındakı və hələ yoxlanmamış yerlər: künc işarələri. */
    function spot(g, s, k, label) {
        g.strokeStyle = rgba("#ffe2a0", 0.25 + 0.65 * k); g.lineWidth = 2.4; const q = 13; g.beginPath(); for (const [x, y, a, b] of [[s.x, s.y, 1, 1], [s.x + s.w, s.y, -1, 1], [s.x, s.y + s.h, 1, -1], [s.x + s.w, s.y + s.h, -1, -1]]) { g.moveTo(x + a * q, y); g.lineTo(x, y); g.lineTo(x, y + b * q); } g.stroke();
        if (label) draw.tag(g, label, fx.clamp(s.x + s.w / 2, 90, 1110), Math.max(s.y - 18, 92), {bg: "rgba(20,14,9,.92)", color: "#ffe9bd", size: 16, border: "rgba(222,184,110,.6)"});
    }
    function room(g, S) { P.nightView(g, S.t, S.flash); painting(g, S); mazeBox(g, S); book(g, S); globe(g, S); clock(g, S); door(g, S); miniTank(g, S); miniScale(g, S); drawer(g, S); P.cat(g, S.t, S.catLook, S.anim.cat); deskLamp(g, S); }

    // ── alt zolaq ─────────────────────────────────────────────────────────
    function button(g, b, label, hot, kind = "") {
        g.fillStyle = "rgba(0,0,0,.35)"; roundRect(g, b.x + 2, b.y + 4, b.w, b.h, 9); g.fill(); if (kind === "dark") { g.fillStyle = hot ? "#4b3322" : "#33211a"; roundRect(g, b.x, b.y, b.w, b.h, 9); g.fill(); g.strokeStyle = "rgba(222,184,110,.65)"; g.lineWidth = 1.6; g.stroke(); } else P.brass(g, b.x, b.y - (hot ? 1 : 0), b.w, b.h, 9);
        text(g, label, b.x + b.w / 2, b.y + b.h / 2 + 6, 17, kind === "dark" ? "#ffe6b5" : "#2d1b08");
    }
    function strip(g) { const q = g.createLinearGradient(0, 646, 0, 720); q.addColorStop(0, "rgba(16,9,6,.86)"); q.addColorStop(1, "rgba(8,4,3,.97)"); g.fillStyle = q; g.fillRect(0, 646, 1200, 74); P.brass(g, 0, 645, 1200, 2.5, 0); }
    function inventory(g, S) {
        strip(g); MINE.forEach(([k, label], i) => { const x = 470 + i * 114; g.fillStyle = S.found[k] ? "rgba(217,173,88,.16)" : "rgba(255,255,255,.04)"; roundRect(g, x, 656, 107, 54, 9); g.fill(); g.strokeStyle = S.found[k] ? "rgba(233,196,120,.75)" : "rgba(255,255,255,.18)"; g.lineWidth = 1.4; g.setLineDash(S.found[k] ? [] : [5, 5]); g.stroke(); g.setLineDash([]);
            if (!S.found[k]) return text(g, "tapılmayıb", x + 53, 688, 14, "#b8a78c", "center", 600);
            if (k === "filters") ["red", "green", "blue"].forEach((c, j) => lens(g, x + 30 + j * 23, 673, 9, c)); else if (k === "weights") [50, 100, 200].forEach((m, j) => weight(g, x + 28 + j * 25, 688, m, 0.4)); else if (k === "magnet") magnetIcon(g, x + 53, 674, 13); else keyIcon(g, x + 50, 674, 20); text(g, label, x + 53, 704, 13, "#f3dcae", "center", 650); });
        S.order.forEach((k, i) => { const x = 942 + i * 66; P.symbol(g, k, x, 682, 12, S.solved[k] ? "#ffd987" : "#a18f72"); g.fillStyle = "#120b07"; roundRect(g, x + 17, 662, 30, 42, 5); g.fill(); g.strokeStyle = "rgba(222,184,110,.5)"; g.lineWidth = 1.4; g.stroke(); text(g, S.solved[k] ? String(S.digits[k]) : "?", x + 32, 691, 23, S.solved[k] ? "#ffe29a" : "#94836a"); });
    }
    function tools(g, S) {
        strip(g); button(g, BACK, "‹ Otağa qayıt", S.hot === "back", "dark"); button(g, HINT, S.level ? `İpucu ${S.level}/3` : "İpucu", S.hot === "hint", "dark"); if (!(S.view in S.digits)) return;
        if (S.solved[S.view]) { P.symbol(g, S.view, 720, 683, 15, "#ffd987"); text(g, `${SYM[S.view]}: rəqəm ${S.digits[S.view]}`, 752, 690, 21, "#ffe6b5", "left"); return; }
        text(g, "Rəqəm:", 490, 689, 16, "#e8cf9d", "right"); for (let d = 0; d < 10; d++) button(g, digitBox(d), String(d), S.hot === "d" + d);
    }
    return {room, spot, inventory, tools, button, magnetIcon, keyIcon, weight, lens, text, SPOTS};
}
