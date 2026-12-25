// «Yaddaş laboratoriyası» səhnəsi: köhnə kitabxananın kataloq dolabı. Hər siyirmə yaddaşda bir yerdir: söz gələndə işıqlanır,
// xatırlananda açılır. Sağda kağız vərəq (stimullar və ya unutma əyrisi), mis cavab düymələri və qum saatı.
import {EXAM, LAST, LIST, retention, reviewed} from "./memspan_model.js";

export const CAB = {x: 44, y: 96, w: 716, h: 500, cw: 140, ch: 158};
export const PAPER = {x: 800, y: 92, w: 368, h: 300};
export const GRAPH = {L: 852, R: 1146, T: 152, B: 402};
export const buttonBox = (i, n) => { const w = n === 3 ? 114 : 174, gap = 13; return {x: PAPER.x + i * (w + gap), y: 424, w, h: 62}; };
export const cell = k => ({x: CAB.x + 14 + (k % 5) * CAB.cw, y: CAB.y + 14 + Math.floor(k / 5) * CAB.ch});
export const dayX = d => GRAPH.L + d / EXAM * (GRAPH.R - GRAPH.L);

export function createScene(kit) {
    const {draw, fx, fmt} = kit, {mix, clamp} = fx;
    const layer = (w, h) => { const c = document.createElement("canvas"); c.width = w * 2; c.height = h * 2; const g = c.getContext("2d"); if (g) g.scale(2, 2); return [c, g]; };
    const [base, bg] = layer(1200, 720), [face, fg] = layer(128, 128), [paper, pg] = layer(392, 440);
    const serif = (s, w = 700) => `${w} ${s}px Georgia, 'Times New Roman', serif`;

    if (bg) {
        const g = bg; let a = 5; const r = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
        const wall = g.createLinearGradient(0, 0, 0, 620); wall.addColorStop(0, "#1d3a36"); wall.addColorStop(1, "#14282a"); g.fillStyle = wall; g.fillRect(0, 0, 1200, 720);
        for (let x = 0; x < 1200; x += 60) for (let y = 0; y < 600; y += 60) { g.strokeStyle = "rgba(214,190,130,.07)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x + 30, y + 8); g.quadraticCurveTo(x + 48, y + 30, x + 30, y + 52); g.quadraticCurveTo(x + 12, y + 30, x + 30, y + 8); g.stroke(); }
        const warm = g.createRadialGradient(984, 210, 40, 984, 260, 520); warm.addColorStop(0, "rgba(255,214,140,.40)"); warm.addColorStop(1, "rgba(255,214,140,0)"); g.fillStyle = warm; g.fillRect(420, 0, 780, 720);
        // dolab
        const {x, y, w, h} = CAB; g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(x - 8, y + 8, w + 30, h + 26);
        const wood = g.createLinearGradient(x, 0, x + w, 0); wood.addColorStop(0, "#4a2a15"); wood.addColorStop(0.5, "#6d4021"); wood.addColorStop(1, "#54301a"); g.fillStyle = wood; g.beginPath(); g.roundRect(x - 16, y - 8, w + 32, h + 22, 6); g.fill();
        g.fillStyle = "#7d4c29"; g.beginPath(); g.roundRect(x - 28, y - 22, w + 56, 20, 5); g.fill(); g.fillStyle = "rgba(255,226,170,.35)"; g.fillRect(x - 26, y - 21, w + 52, 2);
        for (let k = 0; k < LIST; k++) { const c = cell(k); g.fillStyle = "#1b0f07"; g.beginPath(); g.roundRect(c.x - 1, c.y - 1, 130, 145, 5); g.fill(); const d = g.createLinearGradient(0, c.y, 0, c.y + 145); d.addColorStop(0, "rgba(0,0,0,.6)"); d.addColorStop(1, "rgba(90,52,26,.35)"); g.fillStyle = d; g.fillRect(c.x, c.y, 128, 143); }
        // masa
        const desk = g.createLinearGradient(0, 612, 0, 720); desk.addColorStop(0, "#94602f"); desk.addColorStop(0.1, "#744621"); desk.addColorStop(1, "#3c220f"); g.fillStyle = desk; g.fillRect(0, 612, 1200, 108); g.fillStyle = "rgba(255,230,180,.4)"; g.fillRect(0, 612, 1200, 2);
        for (let k = 0; k < 18; k++) { g.strokeStyle = `rgba(35,18,6,${0.1 + r() * 0.12})`; g.lineWidth = 1; const yy = 620 + k * 5.6; g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(350, yy + r() * 6 - 3, 800, yy + r() * 6 - 3, 1200, yy); g.stroke(); }
        // kitablar
        [["#7d2f2b", 150, 24], ["#2f5a5e", 132, 20], ["#b98a3c", 144, 18]].reduce((yy, [c, ww, hh]) => { const xx = 1018 + (150 - ww) / 2; g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(xx + 4, yy - hh + 4, ww, hh); g.fillStyle = c; g.beginPath(); g.roundRect(xx, yy - hh, ww, hh, 3); g.fill(); g.fillStyle = "#efe3c4"; g.fillRect(xx + ww - 9, yy - hh + 3, 7, hh - 6); g.fillStyle = "rgba(255,226,160,.6)"; g.fillRect(xx + 14, yy - hh + 4, 3, hh - 8); g.fillRect(xx + 22, yy - hh + 4, 3, hh - 8); return yy - hh; }, 662);
    }
    if (fg) {
        const g = fg, w = g.createLinearGradient(0, 0, 0, 128); w.addColorStop(0, "#b57a45"); w.addColorStop(0.08, "#9a6233"); w.addColorStop(1, "#7a4a25"); g.fillStyle = w; g.beginPath(); g.roundRect(0, 0, 128, 128, 5); g.fill();
        for (let k = 0; k < 15; k++) { g.strokeStyle = `rgba(50,26,10,${0.1 + (k % 4) * 0.04})`; g.lineWidth = 1; g.beginPath(); g.moveTo(3, 6 + k * 8.4); g.bezierCurveTo(40, 2 + k * 8.4 + (k % 3) * 3, 90, 11 + k * 8.4 - (k % 4) * 2, 125, 6 + k * 8.4); g.stroke(); }
        g.strokeStyle = "rgba(255,220,160,.35)"; g.lineWidth = 1.6; g.strokeRect(5, 5, 118, 118); g.strokeStyle = "rgba(30,14,4,.55)"; g.strokeRect(7, 7, 114, 114);
        const br = g.createLinearGradient(20, 24, 108, 66); br.addColorStop(0, "#f7dc97"); br.addColorStop(0.5, "#b58538"); br.addColorStop(1, "#e9c675"); g.fillStyle = br; g.beginPath(); g.roundRect(17, 20, 94, 46, 5); g.fill(); g.fillStyle = "#f8efd8"; g.fillRect(23, 26, 82, 34);
        g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(65, 101, 22, 8, 0, 0, 6.283); g.fill(); g.strokeStyle = "#d8aa55"; g.lineWidth = 6; g.beginPath(); g.arc(64, 84, 18, 0.25, Math.PI - 0.25); g.stroke(); g.strokeStyle = "rgba(255,245,210,.7)"; g.lineWidth = 1.6; g.beginPath(); g.arc(64, 82, 18, 0.5, Math.PI - 0.5); g.stroke();
    }
    function sheet(h) {
        const g = pg; if (!g) return; g.clearRect(0, 0, 392, 440); g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.roundRect(8, 10, 374, h, 5); g.fill();
        const p = g.createLinearGradient(0, 0, 374, h); p.addColorStop(0, "#fffaf0"); p.addColorStop(1, "#ecdfc2"); g.fillStyle = p; g.beginPath(); g.roundRect(2, 2, 374, h, 5); g.fill();
        g.strokeStyle = "rgba(166,61,47,.5)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(2, 40); g.lineTo(376, 40); g.stroke();
        g.fillStyle = "#b5382f"; g.beginPath(); g.arc(189, 12, 6, 0, 6.283); g.fill(); g.fillStyle = "rgba(255,255,255,.6)"; g.beginPath(); g.arc(187, 10, 2, 0, 6.283); g.fill();
    }
    sheet(PAPER.h); let sheetH = PAPER.h;

    /** d: {glow, open, label, word, tone: "ok"|"bad"|"", level} */
    function drawer(g, k, d) {
        const c = cell(k), o = d.open || 0, glow = d.glow || 0;
        if (o > 0.02) { g.fillStyle = d.tone === "bad" ? "#f3d9cf" : "#fff6de"; g.beginPath(); g.roundRect(c.x + 8, c.y + 32 - o * 27, 112, 60, 4); g.fill(); g.strokeStyle = "rgba(90,50,20,.4)"; g.lineWidth = 1; g.stroke(); let size = 18; g.font = draw.font(size, 800); while (g.measureText(d.word).width > 104 && size > 13) g.font = draw.font(--size, 800); g.textAlign = "center"; g.fillStyle = d.tone === "bad" ? "#9b2c1c" : "#1f5a3a"; g.fillText(d.word, c.x + 64, c.y + 53 - o * 27); }
        const y = c.y + 6 + o * 33, s = 1 + o * 0.05, w = 128 * s, x = c.x + 64 - w / 2;
        if (o > 0.02) { g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(x + 4, y + 6, w, 108); }
        g.drawImage(face, 0, 0, 256, 256 - o * 40, x, y, w, 128 * s - o * 20);
        if (glow > 0.01) { g.fillStyle = `rgba(255,214,120,${glow * 0.34})`; g.beginPath(); g.roundRect(x, y, w, 128 * s - o * 20, 5); g.fill(); g.strokeStyle = `rgba(255,232,160,${glow})`; g.lineWidth = 3; g.stroke(); }
        const label = d.label ?? String(k + 1); g.textAlign = "center"; g.fillStyle = d.tone === "bad" ? "#9b2c1c" : "#40280f"; g.font = draw.font(label.length > 5 ? 14 : 20, 800); g.fillText(label, c.x + 64, y + (label.length > 5 ? 48 : 50) * s);
        if (d.level != null && o < 0.05) { g.fillStyle = "rgba(20,10,4,.6)"; g.fillRect(x + 14, y + 114, w - 28, 6); g.fillStyle = "#ffd98a"; g.fillRect(x + 14, y + 114, (w - 28) * d.level, 6); }
    }
    function note(g, h) { if (h !== sheetH) { sheet(h); sheetH = h; } g.drawImage(paper, PAPER.x - 2, PAPER.y - 2, 392, 440); }
    const mid = PAPER.x + PAPER.w / 2;
    function page(g, {head, big, lines = [], bigSize = 60, color = "#2d2115"}) {
        note(g, PAPER.h); g.textAlign = "center"; g.fillStyle = "#6b4a26"; g.font = draw.font(15, 700); g.fillText(head, mid, PAPER.y + 32);
        if (big) { let s = bigSize; g.font = serif(s); while (g.measureText(big).width > PAPER.w - 40 && s > 20) g.font = serif(--s); g.fillStyle = color; g.textBaseline = "middle"; g.fillText(big, mid, PAPER.y + (lines.length ? 128 : 172)); g.textBaseline = "alphabetic"; }
        g.fillStyle = "#4b3823"; g.font = draw.font(17, 500); lines.forEach((l, i) => g.fillText(l, mid, PAPER.y + (big ? 204 : 92) + i * 28));
    }
    function buttons(g, labels, down) {
        labels.forEach((l, i) => { const b = buttonBox(i, labels.length), y = b.y + (down === i ? 4 : 0); g.fillStyle = "rgba(0,0,0,.45)"; g.beginPath(); g.roundRect(b.x + 1, b.y + 6, b.w, b.h, 12); g.fill(); const gr = g.createLinearGradient(0, y, 0, y + b.h); gr.addColorStop(0, "#f9e0a0"); gr.addColorStop(0.5, "#d3a24a"); gr.addColorStop(1, "#a97a2c"); g.fillStyle = gr; g.beginPath(); g.roundRect(b.x, y, b.w, b.h, 12); g.fill(); g.strokeStyle = "rgba(80,48,10,.7)"; g.lineWidth = 1.6; g.stroke(); g.fillStyle = "#2f1c05"; g.textAlign = "center"; g.font = draw.font(24, 800); g.fillText(l, b.x + b.w / 2 + 8, y + 40); g.font = draw.font(13, 800); g.fillText(String(i + 1), b.x + 16, y + 20); });
    }
    function hourglass(g, f, running, t) {
        const x = 850, y = 590; g.save(); g.translate(x, y); g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(4, 72, 48, 9, 0, 0, 6.283); g.fill();
        g.fillStyle = "#8a5a2c"; g.fillRect(-38, -62, 76, 9); g.fillRect(-38, 61, 76, 9); g.fillRect(-35, -56, 5, 120); g.fillRect(30, -56, 5, 120);
        const bulb = () => { g.beginPath(); g.moveTo(-25, -53); g.bezierCurveTo(-27, -18, -4, -12, -3, 4); g.bezierCurveTo(-4, 20, -27, 26, -25, 61); g.lineTo(25, 61); g.bezierCurveTo(27, 26, 4, 20, 3, 4); g.bezierCurveTo(4, -12, 27, -18, 25, -53); g.closePath(); };
        bulb(); g.fillStyle = "rgba(220,240,240,.22)"; g.fill(); g.save(); bulb(); g.clip(); g.fillStyle = "#e9bf66"; const up = 50 * f; g.fillRect(-30, 2 - up, 60, up); g.beginPath(); g.moveTo(-30, 62); g.lineTo(-30, 62 - 16 * (1 - f)); g.quadraticCurveTo(0, 62 - 56 * (1 - f), 30, 62 - 16 * (1 - f)); g.lineTo(30, 62); g.fill(); if (running && f > 0) { g.fillRect(-1.2, 0, 2.4, 60); g.fillRect(-1 + Math.sin(t * 40), 40, 2, 3); } g.restore();
        bulb(); g.strokeStyle = "rgba(235,250,250,.6)"; g.lineWidth = 1.6; g.stroke(); g.restore();
    }
    /** Unutma əyrisi: mavi — təkrarlarla, qırmızı qırıq — təkrarsız; sancaqlar çəkilir. */
    function forgetting(g, {days, s0, day, hot}) {
        note(g, 400); const {L, R, T, B} = GRAPH, Y = v => B - v * (B - T); g.fillStyle = "#6b4a26"; g.font = draw.font(15, 700); g.textAlign = "center"; g.fillText("Yaddaşda qalan hissə, %", mid, PAPER.y + 32);
        g.fillStyle = "rgba(47,120,90,.10)"; g.fillRect(L, T, dayX(LAST) - L, B - T);
        g.font = draw.font(13, 600); for (let v = 0; v <= 100; v += 25) { g.strokeStyle = "rgba(90,60,30,.16)"; g.lineWidth = 1; g.beginPath(); g.moveTo(L, Y(v / 100)); g.lineTo(R, Y(v / 100)); g.stroke(); g.textAlign = "right"; g.fillStyle = "#4b3823"; g.fillText(String(v), L - 7, Y(v / 100) + 4); }
        g.textAlign = "center"; for (let d = 0; d <= EXAM; d += 10) g.fillText(String(d), dayX(d), B + 38); g.fillText("təkrar üçün günlər", dayX(LAST / 2), T - 6); g.fillText("imtahan", R - 14, T - 6); g.textAlign = "right"; g.fillText("gün", R + 4, B + 56);
        const line = (fn, color, w, dash) => { g.strokeStyle = color; g.lineWidth = w; g.lineJoin = "round"; g.setLineDash(dash); g.beginPath(); for (let k = 0; k <= 200; k++) { const d = k * EXAM / 200; k ? g.lineTo(dayX(d), Y(fn(d))) : g.moveTo(dayX(d), Y(fn(d))); } g.stroke(); g.setLineDash([]); };
        line(d => retention(d, [], s0), "#b5382f", 2, [6, 5]); line(d => retention(d, days, s0), "#1c5f86", 3.2, []);
        g.strokeStyle = "rgba(40,30,20,.55)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(dayX(day), T); g.lineTo(dayX(day), B); g.stroke(); const now = retention(day, days, s0); g.fillStyle = "#1c5f86"; g.beginPath(); g.arc(dayX(day), Y(now), 6, 0, 6.283); g.fill();
        draw.tag(g, `${fmt(day, 0)}-ci gün: ${fmt(100 * now, 0)} %`.replace("-ci", "."), clamp(dayX(day) + (day > 24 ? -62 : 62), L + 58, R - 52), clamp(Y(now) - 20, T + 16, B - 16), {bg: "#1c5f86", color: "#fff", size: 13});
        g.strokeStyle = "#8a6a40"; g.lineWidth = 4; g.lineCap = "round"; g.beginPath(); g.moveTo(L, B + 14); g.lineTo(dayX(LAST), B + 14); g.stroke();
        days.forEach((d, i) => { const x = dayX(d); g.fillStyle = hot === i ? "#2f9a6c" : "#237a55"; g.beginPath(); g.moveTo(x, B + 2); g.lineTo(x - 11, B + 15); g.arc(x, B + 16, 11, Math.PI, 0, true); g.closePath(); g.fill(); g.strokeStyle = "#fffaf0"; g.lineWidth = 1.6; g.stroke(); g.fillStyle = "#fff"; g.font = draw.font(13, 800); g.textAlign = "center"; g.fillText(String(i + 1), x, B + 21); });
        return reviewed(days, s0);
    }
    return {base, drawer, page, buttons, hourglass, forgetting};
}
