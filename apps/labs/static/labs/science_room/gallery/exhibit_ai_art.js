// «Süni intellektin tarixi» zalının lövhə rəsmləri: hər mövzunun öz sxemi brauzerdə çəkilir (şəkil faylı deyil).
// Hər funksiya 1200 × 706 sahəyə çəkir; i — lövhənin sıra nömrəsi, eyni sxem hər lövhədə bir az fərqli görünsün deyə.
const TAU = Math.PI * 2, MONO = "ui-monospace, Menlo, Consolas, monospace", INK = "#e9f3ff";
const C = "#5fe6ff", V = "#a78bff", G = "#6ef0a8", A = "#ffc857", R = "#ff7a8a", HUES = [C, V, G, A, R];
const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const line = (g, c, lw, ...p) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); p.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const box = (g, x, y, w, h, stroke, fill, r = 14) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 4; g.stroke(); } };
const say = (g, text, x, y, size, c, align = "center") => { g.fillStyle = c; g.font = `700 ${size}px ${MONO}`; g.textAlign = align; g.textBaseline = "middle"; g.fillText(text, x, y); };

/** Laylı neyron şəbəkəsi. */
function net(g, i) {
    const layers = [3 + (i % 3), 6, 7 - (i % 2), 5, 2 + (i % 3)].map((n, l) => Array.from({length: n}, (_, k) => [150 + l * 225, 350 + (k - (n - 1) / 2) * 84]));
    layers.slice(1).forEach((layer, l) => layer.forEach((b, j) => layers[l].forEach((a, k) => line(g, `rgba(95,230,255,${0.12 + (((k * 5 + j * 3 + l + i) % 7) / 7) * 0.45})`, 3, a, b))));
    layers.forEach((layer, l) => layer.forEach(([x, y]) => { dot(g, x, y, 28, HUES[(l + i) % 5]); dot(g, x, y, 15, "#0b1428"); }));
}
/** İnsan və maşının yazışması. */
function chat(g, i) {
    [[90, 80, 620, V, 3], [430, 250, 680, C, 4], [90, 440, 560, V, 2], [430, 580, 680, C, 2]].forEach(([x, y, w, c, n], k) => {
        const h = 40 + n * 30; box(g, x, y, w, h, c, k % 2 ? "#0f2a3d" : "#241a3f", 26);
        for (let q = 0; q < n; q++) { g.fillStyle = "rgba(233,243,255,.55)"; g.fillRect(x + 34, y + 28 + q * 30, (w - 70) * (q === n - 1 ? 0.35 + ((i + k) % 4) * 0.12 : 0.8 + ((q + i) % 3) * 0.09), 12); }
    });
}
/** Şəklin piksellərə və çərçivəyə ayrılması. */
function vision(g, i) {
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) { const d = Math.hypot(c - 4, r - 4 + (i % 3) * 0.4); g.fillStyle = `hsl(${200 + d * 26} 70% ${62 - d * 8}%)`; g.fillRect(90 + c * 62, 70 + r * 62, 56, 56); }
    g.setLineDash([16, 12]); line(g, A, 6, [200, 180], [530, 180], [530, 520], [200, 520], [200, 180]); g.setLineDash([]); line(g, INK, 6, [680, 350], [790, 350]); line(g, INK, 6, [765, 325], [792, 350], [765, 375]);
    [0.92, 0.41, 0.23, 0.12].forEach((v, k) => { box(g, 830, 150 + k * 110, 290, 62, null, "rgba(233,243,255,.12)", 10); box(g, 830, 150 + k * 110, 290 * v, 62, null, HUES[(k + i) % 5], 10); });
}
const table = g => box(g, 270, 36, 660, 634, A, "#3a2c14", 10);
/** Qo taxtası. */
function board(g) {
    const n = 9, s = 620 / n; table(g);
    for (let r = 0; r < n; r++) { line(g, "rgba(255,220,160,.5)", 2, [290 + s / 2, 44 + s * (r + 0.5)], [290 + s * (n - 0.5), 44 + s * (r + 0.5)]); line(g, "rgba(255,220,160,.5)", 2, [290 + s * (r + 0.5), 44 + s / 2], [290 + s * (r + 0.5), 44 + s * (n - 0.5)]); }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const k = (r * 7 + c * 5 + r * c) % 11; if (k < 3) dot(g, 290 + s * (c + 0.5), 44 + s * (r + 0.5), s * 0.42, k === 1 ? "#f4efe2" : "#17191d"); }
}
/** Şahmat taxtası: başlanğıc düzülüş. */
function chess(g) {
    const s = 77.5; table(g);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const x = 290 + c * s, y = 44 + r * s, piece = r === 0 || r === 7 ? "♜♞♝♛♚♝♞♜"[c] : r === 1 || r === 6 ? "♟" : ""; g.fillStyle = (r + c) % 2 ? "#a9753a" : "#e6c791"; g.fillRect(x, y, s, s);
        if (piece) { g.font = '64px "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "DejaVu Sans", serif'; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 5; g.strokeStyle = r < 2 ? "#17191d" : "#4a3214"; g.strokeText(`${piece}\uFE0E`, x + s / 2, y + s / 2 + 3); g.fillStyle = r < 2 ? "#17191d" : "#fffaf0"; g.fillText(`${piece}\uFE0E`, x + s / 2, y + s / 2 + 3); }
    }
}
/** Sözlər arasında diqqət əlaqələri (növbəti sözün seçilməsi). */
function words(g, i) {
    const w = ["Dil", "modeli", "növbəti", "sözü", "seçir"]; w.forEach((t, k) => { box(g, 40 + k * 228, 440, 212, 96, HUES[k], "#0f1d33"); say(g, t, 146 + k * 228, 490, 38, INK); });
    for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) { g.strokeStyle = HUES[(a + i) % 5]; g.globalAlpha = 0.35 + ((a + b + i) % 3) * 0.25; g.lineWidth = 3 + ((a * b + i) % 4) * 2; g.beginPath(); g.moveTo(146 + a * 228, 436); g.quadraticCurveTo(146 + ((a + b) / 2) * 228, 436 - (b - a) * 180, 146 + b * 228, 436); g.stroke(); g.globalAlpha = 1; }
    say(g, "▮", 1090, 610, 56, G);
}
/** Səs dalğası və cavab. */
function voice(g, i) {
    for (let k = 0; k < 46; k++) { const h = 30 + Math.abs(Math.sin(k * 0.42 + i) * Math.cos(k * 0.13)) * 330; box(g, 60 + k * 24, 330 - h / 2, 13, h, null, HUES[Math.floor(k / 10) % 5], 6); }
    line(g, "rgba(233,243,255,.35)", 3, [40, 330], [1160, 330]);
}
/** Qaydalar ağacı: «əgər … onda …». */
function rules(g, i) {
    const p = [[600, 110], [330, 330], [870, 330], [190, 560], [470, 560], [730, 560], [1010, 560]];
    [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]].forEach(([a, b], k) => line(g, (k + i) % 2 ? G : "rgba(233,243,255,.4)", 6, p[a], p[b])); p.forEach(([x, y], k) => { box(g, x - 112, y - 46, 224, 92, HUES[(k + i) % 5], "#101d33"); say(g, k < 3 ? "əgər…?" : "onda", x, y + 2, 34, INK); });
}
/** «Qış»: maraq və vəsait qalxır, enir, yenə qalxır; üstündən qar yağır. */
function winter(g) {
    line(g, "rgba(233,243,255,.35)", 3, [80, 600], [1130, 600]); g.strokeStyle = C; g.lineWidth = 10; g.beginPath();
    for (let x = 0; x <= 1040; x += 8) { const u = x / 1040, y = 470 - 300 * (Math.exp(-(((u - 0.18) / 0.1) ** 2)) + 0.85 * Math.exp(-(((u - 0.55) / 0.09) ** 2)) + 1.1 * Math.max(0, u - 0.82) * 5); g.lineTo(85 + x, y); } g.stroke();
    for (let k = 0; k < 70; k++) { const lane = k % 2 ? 390 : 790; dot(g, lane - 70 + ((k * 53) % 170), 60 + ((k * 97) % 500), 3 + (k % 4), "rgba(233,243,255,.8)"); }
    [["1974–1980", 400], ["1987–2000", 810]].forEach(([t, x]) => say(g, t, x, 645, 36, INK));
}
/** Zülal zəncirinin fəza quruluşuna bükülməsi. */
function fold(g) {
    for (let k = 0; k < 9; k++) { if (k) line(g, INK, 5, [70 + (k - 1) * 46, 350 + (k % 2 ? -34 : 34)], [70 + k * 46, 350 + (k % 2 ? 34 : -34)]); dot(g, 70 + k * 46, 350 + (k % 2 ? 34 : -34), 17, HUES[k % 5]); }
    line(g, A, 7, [490, 350], [580, 350]); line(g, A, 7, [555, 325], [582, 350], [555, 375]);
    for (let k = 0; k < 150; k++) { const u = k / 149, a = u * 26, r = 120 + 60 * Math.sin(u * 9); g.globalAlpha = 0.55 + 0.45 * Math.sin(a); dot(g, 870 + Math.cos(a) * r * (0.5 + u * 0.7), 110 + u * 480 + Math.sin(a) * 34, 17, HUES[Math.floor(u * 5) % 5]); } g.globalAlpha = 1;
}
/** Küydən şəklə: dörd addımda mənzərə ortaya çıxır. */
function paint(g) {
    for (let p = 0; p < 4; p++) for (let r = 0; r < 14; r++) for (let c = 0; c < 9; c++) {
        const sun = Math.hypot(c - 6, r - 3) < 2, hill = r > 8 + Math.sin(c * 0.8) * 1.6, hue = sun ? 45 : hill ? 150 : 215, k = p / 3, q = ((r * 37 + c * 91 + p * 17) % 100) / 100;
        g.fillStyle = `hsl(${hue * k + q * 360 * (1 - k)} ${40 + k * 25}% ${(sun ? 66 : hill ? 34 : 56) * k + (20 + q * 60) * (1 - k)}%)`; g.fillRect(50 + p * 285 + c * 27, 130 + r * 27, 26, 26);
    }
    say(g, "küy", 172, 570, 38, INK); say(g, "şəkil", 1027, 570, 38, INK); line(g, A, 6, [270, 570], [900, 570]); line(g, A, 6, [875, 548], [902, 570], [875, 592]);
}
/** Kod redaktoru: solğun sətirlər — təklif. */
function code(g) {
    box(g, 110, 50, 980, 590, C, "#0c1830", 20); [R, A, G].forEach((c, k) => dot(g, 155 + k * 38, 92, 11, c));
    [["# iki ədədin ortası", G, 0], ["def orta(a, b):", INK, 0], ["return (a + b) / 2", "rgba(233,243,255,.45)", 1], ["", INK, 0], ["print(orta(4, 10))", "rgba(233,243,255,.45)", 0]].forEach(([t, c, tab], k) => { say(g, String(k + 1), 165, 180 + k * 84, 34, "rgba(233,243,255,.3)"); say(g, t, 215 + tab * 70, 180 + k * 84, 42, c, "left"); });
}
/** Buraxılışların siyahısı: [[tarix, ad], …]. */
const list = rows => g => { const h = Math.min(104, 640 / rows.length), top = 353 - (rows.length * h) / 2; line(g, "rgba(233,243,255,.35)", 5, [372, top + h / 2], [372, top + h * (rows.length - 0.5)]); rows.forEach(([d, t], k) => { const y = top + h * (k + 0.5); dot(g, 372, y, 15, HUES[k % 5]); say(g, d, 336, y, 34, HUES[k % 5], "right"); say(g, t, 412, y, 44, INK, "left"); }); };
/** Parametr sayı: sahəsi saya mütənasib dairələr. */
function params(g) { [[150, 5, "GPT-1", "117 mln"], [370, 17, "GPT-2", "1,5 mlrd"], [830, 185, "GPT-3", "175 mlrd"]].forEach(([x, r, t, n], k) => { dot(g, x, 330, r, HUES[k]); say(g, t, x, 575, 44, INK); say(g, n, x, 635, 36, HUES[k]); }); }
export const ART = {net, chat, vision, board, chess, words, voice, rules, winter, fold, paint, code, list, params};
