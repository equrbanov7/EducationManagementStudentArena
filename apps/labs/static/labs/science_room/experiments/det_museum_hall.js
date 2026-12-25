// Muzeydə oğurluq: gecə zalı. Zal bir dəfə çəkilir (işıqlı, UB, yan işıq və qaranlıq nüsxələr), sonra şüa yalnız öz dairəsini açır.
import {rng} from "./det_museum_model.js";

const W = 1200, H = 720, Q = 1.5, FLOOR = 486;
export const BEAM = {torch: 158, uv: 138, rake: 168, lens: 104}, ZOOM = 2.3;
const make = (w, h) => { const c = document.createElement("canvas"); c.width = Math.ceil(w * Q); c.height = Math.ceil(h * Q); const g = c.getContext("2d"); g.scale(Q, Q); return [c, g]; };

/** İzin öz şəkli (mərkəz 0,0). Zalda, böyüdücüdə və lövhədəki kartda eyni rəsm işlənir. */
export function drawTrace(g, id, c) {
    g.save(); g.lineCap = "round"; g.lineJoin = "round"; const r = rng(c.seed + id.length * 13);
    if (id === "shoe") {
        g.rotate(-0.42);
        const sole = (dx, dy, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(dx, -15 + dy, 13, 22, 0, 0, 6.283); g.fill(); g.beginPath(); g.ellipse(1 + dx, 24 + dy, 9.5, 12, 0, 0, 6.283); g.fill(); };
        sole(2.4, 1.6, "rgba(20,10,4,.55)"); sole(-1.6, -1.2, "rgba(255,236,200,.75)"); sole(0, 0, "#8a6d4c");
        g.lineWidth = 2; for (let i = -5; i <= 2; i++) { g.strokeStyle = "rgba(255,240,210,.8)"; g.beginPath(); g.moveTo(-9, i * 5 - 6); g.lineTo(0, i * 5 - 2); g.lineTo(9, i * 5 - 6); g.stroke(); g.strokeStyle = "rgba(30,16,6,.6)"; g.beginPath(); g.moveTo(-9, i * 5 - 4.2); g.lineTo(0, i * 5 - 0.2); g.lineTo(9, i * 5 - 4.2); g.stroke(); }
        for (let i = 0; i < 3; i++) { g.strokeStyle = "rgba(30,16,6,.6)"; g.beginPath(); g.moveTo(-6, 19 + i * 5); g.lineTo(8, 19 + i * 5); g.stroke(); }
    } else if (id === "lock") {
        for (let i = 0; i < 7; i++) { const a = -0.5 + r() * 0.5, x = -16 + r() * 22, y = -7 + r() * 13, l = 9 + r() * 14, w = c.truth.lock / 3; g.lineWidth = w + 1; g.strokeStyle = "rgba(40,18,0,.75)"; g.beginPath(); g.moveTo(x + 1, y + 1.4); g.lineTo(x + l * Math.cos(a) + 1, y + l * Math.sin(a) + 1.4); g.stroke(); g.lineWidth = w; g.strokeStyle = "#fff3c9"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l * Math.cos(a), y + l * Math.sin(a)); g.stroke(); }
    } else if (id === "fibre" || id === "hair") {
        const old = id === "hair", col = old ? "#b9b5aa" : c.truth.fibre.color;
        for (let s = 0; s < (old ? 1 : 3); s++) { g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 2.2; const o = s * 2.1; const path = d => { g.beginPath(); g.moveTo(-14, 5 + o * 0.6 + d); g.bezierCurveTo(-6, -12 + o + d, 2, 14 - o + d, 7, -2 + o + d); g.bezierCurveTo(9, -9 + d, 14, -6 + o + d, 15, 3 - o + d); g.stroke(); }; path(1.2); g.strokeStyle = col; g.lineWidth = old ? 1.1 : 1.5; path(0); }
        if (old) dust(g, r, 20, 13, 46);
        else { g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 0.5; g.beginPath(); g.moveTo(-11, 0); g.bezierCurveTo(-5, -9, 2, 10, 6, -2); g.stroke(); }
    } else if (id === "box") {
        const [a, b] = c.truth.box, w = a * 1.55, d = b * 0.62; dust(g, r, 48, 13, 150, "rgba(236,222,190,.8)", [w / 2, d / 2]);
        g.fillStyle = "#4a2c17"; g.beginPath(); g.moveTo(-w / 2 + 4, -d / 2); g.lineTo(w / 2 - 4, -d / 2); g.lineTo(w / 2, d / 2); g.lineTo(-w / 2, d / 2); g.closePath(); g.fill(); g.strokeStyle = "rgba(255,238,200,.95)"; g.lineWidth = 1.6; g.stroke();
    } else if (id === "ink") {
        for (const [x, y, w, h, a, o] of [[-9, -7, 6, 12, 0.3, 1], [2, -10, 6, 13, 0.15, 0.85], [12, -5, 5.5, 11, -0.1, 0.65], [-1, 11, 15, 6, 0.4, 0.4]]) { g.save(); g.translate(x, y); g.rotate(a); const k = g.createRadialGradient(0, 0, 1, 0, 0, h); k.addColorStop(0, c.truth.ink.color); k.addColorStop(0.62, c.truth.ink.color); k.addColorStop(1, "rgba(0,0,0,0)"); g.globalAlpha = o; g.fillStyle = k; g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, 6.283); g.fill(); g.restore(); }
    } else if (id === "glass") {
        const shard = (pts, f) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = f; g.fill(); g.strokeStyle = "rgba(235,255,252,.95)"; g.lineWidth = 0.7; g.stroke(); };
        g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(1, 7, 14, 4, 0, 0, 6.283); g.fill();
        shard([[-12, 5], [-3, -10], [6, -3], [2, 7]], "rgba(170,225,220,.55)"); shard([[-3, -10], [6, -3], [-2, 0]], "rgba(235,255,255,.75)"); shard([[8, 6], [13, 0], [15, 7]], "rgba(190,240,235,.7)");
    } else if (id === "varnish") {
        const k = g.createRadialGradient(0, 0, 3, 0, 0, 26); k.addColorStop(0, "rgba(196,214,120,.75)"); k.addColorStop(0.75, "rgba(150,170,90,.5)"); k.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = k; g.beginPath(); g.ellipse(0, 0, 26, 17, 0.3, 0, 6.283); g.fill(); dust(g, r, 24, 15, 40, "rgba(40,30,70,.8)");
    } else if (id === "crack") {
        for (let i = 0; i < 9; i++) { let x = 0, y = 0, a = i * 0.7 + r() * 0.4; for (const [col, o] of [["rgba(20,10,4,.8)", 0.9], ["rgba(255,236,200,.7)", 0]]) { x = y = 0; const s = rng(c.seed + i * 7); let b = a; g.strokeStyle = col; g.lineWidth = 0.9; g.beginPath(); g.moveTo(o, o); for (let j = 0; j < 4; j++) { b += (s() - 0.5) * 1.1; x += Math.cos(b) * 6; y += Math.sin(b) * 5; g.lineTo(x + o, y + o); } g.stroke(); } }
        dust(g, r, 26, 18, 40, "rgba(240,226,196,.7)");
    }
    g.restore();
}
function dust(g, r, w, h, n, col = "rgba(214,206,190,.85)", hole) { g.fillStyle = col; for (let i = 0; i < n; i++) { const x = (r() * 2 - 1) * w, y = (r() * 2 - 1) * h, s = 0.4 + r() * 0.8; if (hole && Math.abs(x) < hole[0] && Math.abs(y) < hole[1]) continue; g.fillRect(x, y, s, s); } }

/** Eksponat (sərgi və lövhə üçün), aşağı kənarı 0-da. */
export function drawItem(g, id) {
    g.save();
    if (id === "bowl") { const k = g.createLinearGradient(-34, 0, 34, 0); k.addColorStop(0, "#6d7780"); k.addColorStop(0.3, "#f4f8fa"); k.addColorStop(0.6, "#a5b0b8"); k.addColorStop(1, "#56606a"); g.fillStyle = k; g.beginPath(); g.moveTo(-34, -38); g.bezierCurveTo(-32, -8, -14, -8, -9, -5); g.lineTo(-14, 0); g.lineTo(14, 0); g.lineTo(9, -5); g.bezierCurveTo(14, -8, 32, -8, 34, -38); g.closePath(); g.fill(); g.fillStyle = "#4c565e"; g.beginPath(); g.ellipse(0, -38, 34, 7, 0, 0, 6.283); g.fill(); g.strokeStyle = "#f7fbfd"; g.lineWidth = 1.6; g.stroke(); g.strokeStyle = "rgba(50,60,70,.6)"; g.lineWidth = 1.2; for (let i = -4; i <= 4; i++) { g.beginPath(); g.arc(i * 6, -22 + Math.abs(i) * -0.6, 2.4, 0, 6.283); g.stroke(); } }
    else if (id === "coin") { g.translate(0, -24); const k = g.createRadialGradient(-8, -9, 2, 0, 0, 26); k.addColorStop(0, "#fff3bd"); k.addColorStop(0.5, "#e2b23f"); k.addColorStop(1, "#8a5f12"); g.fillStyle = k; g.beginPath(); g.arc(0, 0, 24, 0, 6.283); g.fill(); g.strokeStyle = "#7c5410"; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 0, 19, 0, 6.283); g.stroke(); g.beginPath(); for (let i = 0; i <= 16; i++) { const a = i * Math.PI / 8, q = i % 2 ? 5.5 : 13; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.stroke(); }
    else { g.translate(0, -19); g.strokeStyle = "#8a5f12"; g.lineWidth = 8; g.beginPath(); g.arc(0, 0, 15, 0, 6.283); g.stroke(); g.strokeStyle = "#f1c860"; g.lineWidth = 5; g.stroke(); g.fillStyle = "#1c8f92"; g.beginPath(); g.ellipse(0, -19, 13, 9, 0, 0, 6.283); g.fill(); g.strokeStyle = "#f6d98a"; g.lineWidth = 2; g.stroke(); g.fillStyle = "rgba(220,255,252,.7)"; g.beginPath(); g.ellipse(-4, -22, 4, 2, -0.4, 0, 6.283); g.fill(); }
    g.restore();
}

function hall(g, solved, c) {
    const r = rng(41), lin = (x0, y0, x1, y1, ...s) => { const k = g.createLinearGradient(x0, y0, x1, y1); s.forEach((v, i) => k.addColorStop(i / (s.length - 1), v)); return k; };
    const rect = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); }, poly = (p, f) => { g.fillStyle = f; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
    const shade = (x, y, w, a = 0.5) => { const k = g.createRadialGradient(x, y, 0, x, y, w); k.addColorStop(0, `rgba(10,5,2,${a})`); k.addColorStop(1, "rgba(10,5,2,0)"); g.save(); g.translate(0, y * 0.82); g.scale(1, 0.18); g.fillStyle = k; g.fillRect(x - w, y - w, w * 2, w * 2); g.restore(); };
    // divar: naxışlı yaşıl kağız
    rect(0, 0, W, FLOOR, lin(0, 0, 0, FLOOR, "#2f6a63", "#3c7d73"));
    g.strokeStyle = "rgba(200,232,214,.13)"; g.lineWidth = 1.5;
    for (let row = 0; row < 9; row++) for (let i = 0; i < 21; i++) { const x = i * 60 + (row % 2) * 30, y = 62 + row * 44; g.beginPath(); g.moveTo(x, y - 15); g.quadraticCurveTo(x + 14, y, x, y + 15); g.quadraticCurveTo(x - 14, y, x, y - 15); g.moveTo(x, y + 15); g.quadraticCurveTo(x + 4, y + 21, x + 10, y + 19); g.moveTo(x, y + 15); g.quadraticCurveTo(x - 4, y + 21, x - 10, y + 19); g.stroke(); }
    rect(0, 0, W, 46, lin(0, 0, 0, 46, "#d8c9a2", "#f0e4c4", "#a6946a")); for (let x = 6; x < W; x += 26) rect(x, 33, 14, 9, "rgba(90,70,36,.45)"); rect(0, 46, W, 7, "rgba(0,0,0,.25)");
    // panel (ağac)
    rect(0, 398, W, 88, lin(0, 398, 0, 486, "#7b4b28", "#5b3318")); rect(0, 392, W, 8, "#a8703f"); rect(0, 398, W, 3, "rgba(0,0,0,.35)"); rect(0, 474, W, 12, "#4a2912");
    for (let x = 14; x < W; x += 118) { g.strokeStyle = "rgba(30,14,4,.6)"; g.lineWidth = 2; g.strokeRect(x, 410, 100, 54); g.strokeStyle = "rgba(230,170,110,.3)"; g.strokeRect(x + 3, 413, 94, 48); }
    // döşəmə: parket perspektivdə
    rect(0, FLOOR, W, H - FLOOR, lin(0, FLOOR, 0, H, "#8d5a30", "#b87a44"));
    for (let i = 0; i < 9; i++) { const a = FLOOR + (H - FLOOR) * (i / 9) ** 1.55, b = FLOOR + (H - FLOOR) * ((i + 1) / 9) ** 1.55; for (let j = -14; j < 28; j++) { const X = (u, y) => 600 + (u * 88 - 600 + 0) * (0.62 + 0.62 * (y - FLOOR) / (H - FLOOR)), o = (i % 2) * 0.5; poly([[X(j + o, a), a], [X(j + o + 1, a), a], [X(j + o + 1, b), b], [X(j + o, b), b]], `rgba(${r() < 0.5 ? "60,28,8" : "255,205,140"},${0.05 + r() * 0.13})`); g.strokeStyle = "rgba(50,24,8,.4)"; g.lineWidth = 1; g.stroke(); } }
    rect(0, FLOOR, W, 26, lin(0, FLOOR, 0, FLOOR + 26, "rgba(0,0,0,.45)", "rgba(0,0,0,0)"));
    // pəncərə
    const arch = (x, y, w, h) => { g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); };
    g.fillStyle = "#e3d6b2"; arch(30, 78, 176, 322); g.fill(); g.strokeStyle = "rgba(60,40,16,.5)"; g.lineWidth = 2; g.stroke();
    g.fillStyle = lin(0, 90, 0, 390, "#1c3a68", "#527fae"); arch(46, 94, 144, 292); g.fill(); g.save(); g.clip();
    for (let i = 0; i < 40; i++) rect(46 + r() * 144, 94 + r() * 180, 1.4, 1.4, "rgba(255,255,255,.8)"); g.fillStyle = "#f7f3dc"; g.beginPath(); g.arc(142, 156, 21, 0, 6.283); g.fill(); g.fillStyle = "rgba(170,165,140,.4)"; g.beginPath(); g.arc(148, 150, 5, 0, 6.283); g.arc(134, 162, 4, 0, 6.283); g.fill();
    poly([[40, 390], [40, 330], [62, 330], [62, 305], [84, 305], [84, 340], [110, 340], [110, 318], [118, 300], [126, 318], [126, 350], [160, 350], [160, 326], [196, 326], [196, 390]], "#14253f"); g.restore();
    g.strokeStyle = "#efe4c4"; g.lineWidth = 6; g.beginPath(); g.moveTo(118, 94); g.lineTo(118, 388); for (const y of [168, 242, 316]) { g.moveTo(46, y); g.lineTo(190, y); } g.stroke(); rect(20, 390, 196, 14, lin(0, 390, 0, 404, "#f3e9cd", "#a8976c"));
    for (const s of [-1, 1]) { const x = s < 0 ? 12 : 196; g.fillStyle = lin(x, 0, x + 34, 0, "#6e1d26", "#b13a43", "#7a222b", "#b13a43", "#5f1820"); g.beginPath(); g.moveTo(x, 66); g.lineTo(x + 34, 66); g.quadraticCurveTo(x + 34 - s * 8, 250, x + 32, 430); g.lineTo(x + 2, 430); g.quadraticCurveTo(x - s * 6, 250, x, 66); g.fill(); } rect(4, 60, 236, 8, "#c79a4d");
    // tablolar
    const frame = (x, y, w, h) => { g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(x - 10, y - 6, w + 26, h + 26); g.fillStyle = lin(x, y, x + w, y + h, "#f0cf7f", "#a9772a", "#ecc568", "#8a5e1c"); g.fillRect(x - 13, y - 13, w + 26, h + 26); g.strokeStyle = "rgba(80,48,8,.7)"; g.lineWidth = 2; g.strokeRect(x - 7, y - 7, w + 14, h + 14); };
    frame(262, 106, 158, 140); rect(262, 106, 158, 140, lin(0, 106, 0, 246, "#f0c98d", "#d98f63", "#4a6a72")); g.fillStyle = "#fff0c4"; g.beginPath(); g.arc(376, 158, 12, 0, 6.283); g.fill(); poly([[262, 200], [298, 160], [322, 182], [350, 150], [392, 190], [420, 172], [420, 246], [262, 246]], "#5b5a72"); poly([[262, 214], [310, 196], [360, 214], [420, 200], [420, 246], [262, 246]], "#3d5a4c"); g.strokeStyle = "rgba(255,226,170,.6)"; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(345 + r() * 40, 222 + i * 4); g.lineTo(365 + r() * 40, 222 + i * 4); g.stroke(); }
    frame(800, 98, 128, 168); rect(800, 98, 128, 168, lin(0, 98, 0, 266, "#6b4d35", "#38261c")); poly([[808, 266], [822, 222], [848, 206], [880, 206], [906, 222], [920, 266]], "#7a2631"); poly([[850, 206], [878, 206], [864, 238]], "#efe3cb"); g.fillStyle = "#d9a883"; g.beginPath(); g.ellipse(864, 168, 23, 30, 0, 0, 6.283); g.fill(); rect(856, 192, 16, 18, "#c9946d"); g.fillStyle = "#2c1a12"; g.beginPath(); g.ellipse(864, 146, 27, 18, 0, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(841, 160, 6, 18, 0.1, 0, 6.283); g.ellipse(887, 160, 6, 18, -0.1, 0, 6.283); g.fill(); g.strokeStyle = "#3a2014"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(850, 164); g.lineTo(858, 164); g.moveTo(870, 164); g.lineTo(878, 164); g.moveTo(864, 166); g.lineTo(862, 178); g.moveTo(857, 185); g.quadraticCurveTo(864, 188, 871, 185); g.stroke();
    for (const [x, y] of [[312, 266], [836, 286]]) { rect(x, y, 58, 15, lin(0, y, 0, y + 15, "#f0d692", "#b98d3c")); g.fillStyle = "rgba(60,36,6,.6)"; g.fillRect(x + 8, y + 5, 42, 1.6); g.fillRect(x + 14, y + 9, 30, 1.4); }
    // büst
    shade(338, 566, 80); rect(292, 420, 92, 146, lin(292, 0, 384, 0, "#8d9698", "#eef1ee", "#8b9496")); rect(284, 410, 108, 14, lin(284, 0, 392, 0, "#a1a9aa", "#fbfcf9", "#9aa2a4")); rect(284, 556, 108, 14, lin(284, 0, 392, 0, "#7c8587", "#e2e6e3", "#7a8385"));
    g.fillStyle = lin(296, 0, 384, 0, "#a9aea9", "#fdfdf8", "#8f958f"); g.beginPath(); g.moveTo(294, 410); g.quadraticCurveTo(296, 364, 326, 358); g.lineTo(326, 338); g.quadraticCurveTo(308, 330, 310, 302); g.quadraticCurveTo(312, 272, 340, 272); g.quadraticCurveTo(366, 274, 366, 302); g.lineTo(371, 316); g.lineTo(364, 319); g.quadraticCurveTo(363, 340, 350, 342); g.lineTo(350, 358); g.quadraticCurveTo(380, 364, 382, 410); g.closePath(); g.fill(); g.strokeStyle = "rgba(80,86,82,.55)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(350, 302); g.quadraticCurveTo(356, 299, 361, 302); g.moveTo(354, 330); g.lineTo(364, 329); for (let i = 0; i < 6; i++) { g.moveTo(312 + i * 9, 290 - (i % 2) * 5); g.arc(317 + i * 8, 284 - (i % 3) * 3, 6, 0.4, 3.4); } g.moveTo(300, 402); g.quadraticCurveTo(330, 372, 376, 400); g.stroke();
    // vitrin
    shade(600, 604, 160, 0.6); poly([[496, 418], [704, 418], [704, 600], [496, 600]], lin(496, 0, 704, 0, "#4a4f57", "#a7adb3", "#4b5058")); rect(486, 596, 228, 14, "#3a3e45"); g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(500 + r() * 60, 430 + r() * 150); g.bezierCurveTo(560 + r() * 40, 430 + r() * 150, 620, 430 + r() * 150, 700, 430 + r() * 150); g.stroke(); }
    rect(488, 398, 224, 22, lin(0, 398, 0, 420, "#ffe7a3", "#c4953f", "#7c5716")); rect(548, 450, 104, 30, lin(0, 450, 0, 480, "#f2dca0", "#c29a4c")); g.fillStyle = "#3a2608"; g.font = "700 14px Georgia, serif"; g.textAlign = "center"; g.fillText(c.item.name, 600, 470, 98);
    rect(505, 214, 190, 184, lin(505, 214, 695, 398, "rgba(214,240,238,.22)", "rgba(180,214,214,.10)", "rgba(226,246,244,.2)"));
    g.fillStyle = lin(0, 372, 0, 398, "#a92b38", "#5f121b"); g.beginPath(); g.moveTo(524, 398); g.quadraticCurveTo(526, 372, 556, 371); g.quadraticCurveTo(600, 380, 644, 371); g.quadraticCurveTo(674, 372, 676, 398); g.closePath(); g.fill(); if (solved) { g.save(); g.translate(600, 380); g.scale(1.5, 1.5); drawItem(g, c.item.id); g.restore(); } else { g.fillStyle = "rgba(40,4,8,.55)"; g.beginPath(); g.ellipse(600, 379, 30, 5, 0, 0, 6.283); g.fill(); }
    g.strokeStyle = "rgba(232,252,250,.85)"; g.lineWidth = 2; g.beginPath(); g.moveTo(505, 398); g.lineTo(505, 214); g.lineTo(672, 214); g.lineTo(678, 224); g.lineTo(686, 219); g.lineTo(695, 236); g.lineTo(695, 398); g.stroke(); g.lineWidth = 1; g.beginPath(); g.moveTo(678, 224); g.lineTo(664, 262); g.lineTo(670, 290); g.moveTo(664, 262); g.lineTo(640, 270); g.moveTo(686, 219); g.lineTo(684, 268); g.stroke();
    poly([[520, 224], [560, 224], [524, 388], [512, 388]], "rgba(255,255,255,.12)"); rect(590, 402, 20, 14, "#5e4210"); g.fillStyle = "#1b1204"; g.beginPath(); g.arc(600, 407, 2.6, 0, 6.283); g.fill(); g.fillRect(599, 407, 2, 6);
    rect(576, 190, 48, 12, "#3a3e45"); rect(597, 53, 6, 138, "#4a4e55"); g.fillStyle = "#54585f"; g.beginPath(); g.moveTo(580, 202); g.lineTo(620, 202); g.lineTo(630, 212); g.lineTo(570, 212); g.fill();
    // konsol, vaza, amfora
    shade(870, 592, 120); poly([[800, 418], [940, 418], [956, 446], [784, 446]], lin(0, 418, 0, 446, "#7d4d2a", "#a56b3c")); rect(784, 446, 172, 18, lin(0, 446, 0, 464, "#8a5530", "#4f2c13")); for (const x of [792, 936]) { g.fillStyle = lin(x, 0, x + 12, 0, "#8a5530", "#4a280f"); g.beginPath(); g.moveTo(x, 464); g.lineTo(x + 12, 464); g.lineTo(x + 9, 592); g.lineTo(x + 3, 592); g.fill(); }
    const vase = (x, y, s, a, b, d) => { g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = lin(-26, 0, 26, 0, a, b, d); g.beginPath(); g.moveTo(-9, 0); g.bezierCurveTo(-38, -30, -26, -62, -9, -70); g.lineTo(-12, -86); g.lineTo(12, -86); g.lineTo(9, -70); g.bezierCurveTo(26, -62, 38, -30, 9, 0); g.closePath(); g.fill(); g.strokeStyle = "rgba(255,240,210,.5)"; g.lineWidth = 2; g.beginPath(); g.moveTo(-25, -40); g.quadraticCurveTo(0, -32, 25, -40); g.moveTo(-23, -48); g.quadraticCurveTo(0, -40, 23, -48); g.stroke(); g.restore(); };
    vase(756, 590, 1.3, "#5a2c18", "#d2794a", "#4e2412");
    // qapı və lampa
    rect(972, 112, 192, 374, "#c9b684"); rect(986, 126, 164, 360, "#2a160a"); for (const x of [988, 1069]) { rect(x, 128, 79, 358, lin(x, 0, x + 79, 0, "#5f3518", "#8a5229", "#5a3115")); for (const [y, h] of [[142, 118], [274, 60], [348, 122]]) { g.strokeStyle = "rgba(25,10,2,.65)"; g.lineWidth = 2; g.strokeRect(x + 11, y, 57, h); g.strokeStyle = "rgba(240,180,120,.35)"; g.strokeRect(x + 14, y + 3, 51, h - 6); } }
    for (const x of [1058, 1080]) { rect(x - 5, 306, 10, 44, lin(x - 5, 0, x + 5, 0, "#8f6a24", "#ffe49a", "#8f6a24")); g.strokeStyle = "#f3cf74"; g.lineWidth = 4; g.beginPath(); g.moveTo(x, 322); g.lineTo(x + (x < 1069 ? -16 : 16), 324); g.stroke(); }
    // ip və dirəklər
    for (const x of [440, 760]) { shade(x, 636, 34); rect(x - 4, 520, 8, 112, lin(x - 4, 0, x + 4, 0, "#8a6420", "#ffe8a8", "#7c5718")); g.fillStyle = "#f0cd74"; g.beginPath(); g.arc(x, 516, 8, 0, 6.283); g.ellipse(x, 634, 20, 6, 0, 0, 6.283); g.fill(); } g.strokeStyle = "#7c1c28"; g.lineWidth = 8; g.beginPath(); g.moveTo(440, 532); g.quadraticCurveTo(600, 606, 760, 532); g.stroke(); g.strokeStyle = "rgba(255,150,150,.35)"; g.lineWidth = 2; g.stroke();
}

export function createHall() {
    const [lit, L] = make(W, H), [dark, D] = make(W, H), [uv, U] = make(W, H), [rake, K] = make(W, H), [tmp, T] = make(360, 360), motes = Array.from({length: 26}, (_, i) => ({a: i * 2.4, r: 20 + (i * 37) % 120, s: 0.2 + (i % 5) * 0.09, z: 0.7 + (i % 4) * 0.4}));
    function build(c, solved) {
        L.clearRect(0, 0, W, H); hall(L, solved, c);
        const tint = (g, mul, add) => { g.globalCompositeOperation = "source-over"; g.drawImage(lit, 0, 0, W, H); g.globalCompositeOperation = "multiply"; g.fillStyle = mul; g.fillRect(0, 0, W, H); if (add) { g.globalCompositeOperation = "lighter"; g.fillStyle = add; g.fillRect(0, 0, W, H); } g.globalCompositeOperation = "source-over"; };
        tint(U, "#5a45c0", "#140636"); tint(K, "#c99a62"); tint(D, solved ? "#b9a88c" : "#1c2a44", solved ? null : "#02050b");
        const k = D.createLinearGradient(120, 380, 330, 700); k.addColorStop(0, "rgba(150,190,240,.26)"); k.addColorStop(1, "rgba(150,190,240,0)"); D.fillStyle = k; D.beginPath(); D.moveTo(60, 500); D.lineTo(190, 500); D.lineTo(420, 720); D.lineTo(190, 720); D.fill();
        const w = D.createRadialGradient(118, 230, 20, 118, 230, 260); w.addColorStop(0, "rgba(130,175,235,.34)"); w.addColorStop(1, "rgba(130,175,235,0)"); D.fillStyle = w; D.fillRect(0, 0, 400, 520);
        const e = D.createRadialGradient(1068, 86, 8, 1068, 86, 190); e.addColorStop(0, "rgba(60,230,150,.38)"); e.addColorStop(1, "rgba(60,230,150,0)"); D.fillStyle = e; D.fillRect(860, 0, 340, 300);
        for (const g of [L, U, K, D]) { g.fillStyle = "#0b7a4b"; g.beginPath(); g.roundRect(1018, 70, 100, 32, 5); g.fill(); g.fillStyle = "#d9ffea"; g.font = "800 18px system-ui, sans-serif"; g.textAlign = "center"; g.fillText("ÇIXIŞ", 1068, 92); }
    }
    /** Şüa: alətin dairəsi zalın uyğun nüsxəsini və yalnız bu alətin göstərdiyi izləri açır. */
    function beam(g, tool, x, y, traces, c, time) {
        const R = BEAM[tool], z = tool === "lens" ? ZOOM : 1, img = tool === "uv" ? uv : tool === "rake" ? rake : lit;
        const ax = 600 + (x - 600) * 0.45, cone = g.createLinearGradient(ax, 760, x, y), col = tool === "uv" ? "140,96,255" : "255,226,166";
        cone.addColorStop(0, `rgba(${col},.20)`); cone.addColorStop(1, `rgba(${col},.02)`); const a = Math.atan2(y - 760, x - ax), px = -Math.sin(a) * R * 0.85, py = Math.cos(a) * R * 0.85; g.fillStyle = cone; g.beginPath(); g.moveTo(ax - 8, 760); g.lineTo(x + px, y + py); g.lineTo(x - px, y - py); g.lineTo(ax + 8, 760); g.fill();
        if (tool === "lens") spot(g, lit, x, y, 150, 1, [], c, 0.5);
        spot(g, img, x, y, R, z, traces, c, 1, tool);
        if (tool === "lens") {
            g.save(); g.translate(x, y); g.strokeStyle = "#5a3d10"; g.lineWidth = 15; g.beginPath(); g.arc(0, 0, R + 3, 0, 6.283); g.stroke(); const k = g.createLinearGradient(-R, -R, R, R); k.addColorStop(0, "#fff0bd"); k.addColorStop(0.5, "#b98a35"); k.addColorStop(1, "#f3d480"); g.strokeStyle = k; g.lineWidth = 9; g.stroke();
            g.rotate(0.72); g.fillStyle = "#c79a43"; g.fillRect(R + 8, -7, 22, 14); const h = g.createLinearGradient(0, -12, 0, 12); h.addColorStop(0, "#8c5a30"); h.addColorStop(0.4, "#5a3216"); h.addColorStop(1, "#2c1606"); g.fillStyle = h; g.beginPath(); g.roundRect(R + 28, -12, 118, 24, 12); g.fill(); g.rotate(-0.72);
            g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.arc(0, 0, R - 16, 3.5, 4.4); g.stroke(); g.restore();
        } else for (const m of motes) { const d = (m.r + time * m.s * 14) % (R * 0.9), b = m.a + time * m.s * 0.3; g.fillStyle = `rgba(${col},${0.5 * (1 - d / R)})`; g.fillRect(x + Math.cos(b) * d, y + Math.sin(b) * d * 0.8, m.z, m.z); }
    }
    function spot(g, img, x, y, R, z, traces, c, alpha, tool) {
        const S = 180, ky = tool === "rake" ? 0.72 : 1; T.globalCompositeOperation = "source-over"; T.clearRect(0, 0, 360, 360); T.save(); T.beginPath(); T.arc(S, S, R, 0, 6.283); T.clip();
        T.save(); T.translate(S, S); T.scale(z, z); T.translate(-x, -y); T.drawImage(img, 0, 0, W, H); for (const t of traces) { T.save(); T.translate(t.x, t.y); if (t.done) T.globalAlpha = 0.45; drawTrace(T, t.id, c); T.restore(); } T.restore(); T.restore();
        if (tool !== "lens") { T.globalCompositeOperation = "destination-in"; T.save(); T.translate(S, S); T.scale(1, ky); const k = T.createRadialGradient(0, 0, 0, 0, 0, R); k.addColorStop(0, "#000"); k.addColorStop(0.62, "rgba(0,0,0,.94)"); k.addColorStop(0.85, "rgba(0,0,0,.4)"); k.addColorStop(1, "rgba(0,0,0,0)"); T.fillStyle = k; T.fillRect(-S, -S / ky, 360, 360 / ky); T.restore(); }
        g.globalAlpha = alpha; g.drawImage(tmp, x - S, y - S, 360, 360); g.globalAlpha = 1;
    }
    return {build, beam, lit, dark: g => g.drawImage(dark, 0, 0, W, H)};
}
