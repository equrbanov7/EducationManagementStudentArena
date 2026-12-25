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
/** Oyun taxtası: ardıcıl gedişlər. */
function board(g, i) {
    const n = i % 2 ? 8 : 9, s = 620 / n; box(g, 270, 36, 660, 634, A, "#3a2c14", 10);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const x = 290 + c * s, y = 44 + r * s; if (n === 8 && (r + c) % 2) { g.fillStyle = "#c99a55"; g.fillRect(x, y, s, s); }
        if (n === 9) line(g, "rgba(255,220,160,.5)", 2, [x, y + s / 2], [x + s, y + s / 2]); if (n === 9) line(g, "rgba(255,220,160,.5)", 2, [x + s / 2, y], [x + s / 2, y + s]);
        const k = (r * 7 + c * 5 + r * c) % 11; if (k < 3) { dot(g, x + s / 2, y + s / 2, s * 0.38, k === 1 ? "#f4efe2" : "#17191d"); }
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
/** Modelin sadə şəkildə böyüməsi: nəsil-nəsil pillələr. */
function steps(g, i) {
    for (let k = 0; k < 6; k++) { const h = 70 + k * k * 15 + (i % 3) * 14; box(g, 110 + k * 168, 620 - h, 132, h, HUES[(k + i) % 5], "rgba(95,230,255,.12)", 10); for (let q = 0; q < 1 + k; q++) dot(g, 142 + k * 168 + (q % 3) * 34, 592 - Math.floor(q / 3) * 40, 9, HUES[(k + i) % 5]); }
    line(g, A, 6, [90, 640], [1120, 640]);
}
export const ART = {net, chat, vision, board, words, voice, rules, steps};
