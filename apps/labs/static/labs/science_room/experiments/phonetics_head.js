// Saitlərin səsi — danışan başın sagital kəsiyi: üz profili, burun boşluğu, damaq, dil, dodaqlar,
// çənə, qırtlaq və səs telləri. Dil, dodaq və çənə hər kadrda artikulyasiyaya görə qurulur.
const TAU = Math.PI * 2, OX = 70, OY = 62;                       // rəsmin öz koordinatından səhnəyə sürüşmə
const PAL = [[146, 374], [158, 362], [172, 346], [200, 326], [236, 316], [276, 318], [312, 328], [340, 346], [364, 382], [368, 402]];
const palY = x => { for (let i = 1; i < PAL.length; i++) if (x <= PAL[i][0]) { const [a, b] = PAL[i - 1], [c, d] = PAL[i]; return b + ((d - b) * (x - a)) / (c - a); } return 402; };
const LOW = 422, lerp = (a, b, t) => a + (b - a) * t;
/** Dilin ən hündür nöqtəsi (rəsm koordinatında). */
function tongueTop(q) { const x = lerp(212, 312, q.b); return {x, y: lerp(LOW, palY(x) + 15, q.h)}; }
export const jawOf = q => (1 - q.h) * 32 + 2;
export const tongueHandle = q => { const t = tongueTop(q); return {x: t.x + OX, y: t.y + 30 + OY}; };
/** Səhnə nöqtəsi → {h, b}. */
export function fromTongue(p) { const x = p.x - OX, y = p.y - OY - 30, b = Math.max(0, Math.min(1, (x - 212) / 100)), px = lerp(212, 312, b), top = palY(px) + 15; return {b, h: Math.max(0, Math.min(1, (LOW - y) / (LOW - top)))}; }
export const lipHandle = q => ({x: 118 - 22 * q.r + OX, y: 392 + jawOf(q) * 0.45 + OY});
export const LARYNX = {x: 366 + OX, y: 556 + OY};

/** Catmull–Rom əyrisi. */
function curve(g, P, closed) {
    const n = P.length, at = i => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
    g.moveTo(P[0][0], P[0][1]);
    for (let i = 0; i < (closed ? n : n - 1); i++) { const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); }
}

export function createHead(kit) {
    const {draw, fx} = kit, {mix} = fx; let wall = null;
    const text = (g, s, x, y, size = 14, color = "#fff", align = "left", weight = 650) => { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };
    /** Səs studiyasının divarı: akustik panellər və lampanın işığı. */
    function paintWall(W, H) {
        const c = document.createElement("canvas"); c.width = W * 1.5; c.height = H * 1.5; const g = c.getContext("2d"); g.scale(1.5, 1.5);
        g.fillStyle = "#17393b"; g.fillRect(0, 0, W, H);
        for (let j = 0; j < 9; j++) for (let i = 0; i < 15; i++) {                    // piramida formalı köpük
            const x = i * 82 - 6, y = j * 82 - 6, m = 41; [["#2a5a5a", 0, 0, 82, 0], ["#1d4648", 82, 0, 82, 82], ["#0f2c2f", 82, 82, 0, 82], ["#1a4042", 0, 82, 0, 0]].forEach(([col, a, b, d, e]) => { g.fillStyle = col; g.beginPath(); g.moveTo(x + a, y + b); g.lineTo(x + d, y + e); g.lineTo(x + m, y + m); g.closePath(); g.fill(); });
            g.strokeStyle = "rgba(5,20,22,.7)"; g.lineWidth = 2; g.strokeRect(x, y, 82, 82);
        }
        const l = g.createRadialGradient(330, 230, 40, 380, 330, 760); l.addColorStop(0, "rgba(255,226,180,.36)"); l.addColorStop(0.45, "rgba(60,110,108,.12)"); l.addColorStop(1, "rgba(4,16,18,.74)"); g.fillStyle = l; g.fillRect(0, 0, W, H); return c;
    }
    const V = ["#fbd9bd", "#e9a583", "#c97560"];                                   // dəri: işıq, orta, kölgə

    function draw_(g, q, o) {
        const j = jawOf(q), r = q.r, T = tongueTop(q), lipX = 116 - 20 * r, gapTop = 384, gap = lerp(8 + j * 0.62, 9 + j * 0.16, r), upY = gapTop - gap * 0.18 + 2 * r, loY = upY + gap;
        g.save(); g.translate(OX, OY);
        // profil: alın → burun → üst dodaq … alt dodaq → çənə → boyun
        const front = [[250, 30], [176, 58], [132, 118], [122, 176], [126, 206], [108, 248], [80, 296], [78, 314], [96, 326], [120, 330], [124, 346], [lipX + 10, upY - 22]];
        const chin = [[lipX + 14, loY + 20], [126, loY + 34], [118, 462 + j * 0.9], [130, 490 + j * 0.9], [168, 506 + j * 0.8], [224, 516 + j * 0.5], [258, 548], [266, 600], [262, 660]];
        const back = [[522, 660], [508, 560], [512, 480], [540, 400], [556, 290], [540, 180], [486, 84], [380, 26], [250, 30]];
        g.beginPath(); curve(g, front); g.lineTo(150, upY); g.lineTo(150, loY); g.lineTo(chin[0][0], chin[0][1]); { const P = chin; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); } } g.lineTo(522, 660); { const P = back; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); } } g.closePath();
        const sk = g.createLinearGradient(70, 60, 560, 420); sk.addColorStop(0, V[0]); sk.addColorStop(0.35, "#f0b896"); sk.addColorStop(1, V[2]); g.fillStyle = sk; g.fill(); g.strokeStyle = "#fff0df"; g.lineWidth = 2.4; g.stroke();
        g.save(); g.clip();
        // kəsiyin içi: kəllə və beyin boşluğu, boyun toxuması
        const tis = g.createLinearGradient(140, 0, 540, 0); tis.addColorStop(0, "#e8988a"); tis.addColorStop(1, "#c96f6c"); g.fillStyle = tis; g.beginPath(); curve(g, [[262, 48], [196, 72], [152, 126], [144, 200], [150, 250], [140, 300], [146, 344], [154, 420 + j * 0.5], [140, 470 + j * 0.8], [176, 492 + j * 0.7], [244, 506 + j * 0.4], [280, 560], [282, 680], [500, 680], [490, 560], [494, 470], [520, 396], [536, 290], [520, 188], [470, 98], [376, 44]], true); g.fill();
        g.fillStyle = "#f2e6cf"; g.beginPath(); curve(g, [[262, 58], [202, 82], [164, 132], [158, 196], [176, 214], [260, 222], [350, 236], [420, 262], [470, 300], [512, 300], [520, 230], [500, 160], [452, 104], [372, 58]], true); g.fill();
        const br = g.createRadialGradient(300, 120, 20, 340, 170, 190); br.addColorStop(0, "#f3c3bd"); br.addColorStop(1, "#bf7d86"); g.fillStyle = br; g.beginPath(); curve(g, [[268, 74], [212, 96], [180, 142], [182, 188], [262, 204], [356, 218], [430, 246], [482, 276], [500, 220], [480, 160], [436, 114], [366, 74]], true); g.fill();
        g.strokeStyle = "rgba(120,55,70,.38)"; g.lineWidth = 3; g.lineCap = "round"; for (const P of [[[206, 130], [240, 118], [250, 148], [286, 140]], [[232, 182], [262, 160], [300, 178], [330, 160]], [[300, 92], [316, 122], [352, 112], [366, 146]], [[352, 198], [376, 170], [410, 188], [424, 158]], [[398, 110], [404, 140], [444, 142], [456, 176]], [[440, 238], [452, 208], [482, 220]], [[208, 168], [220, 156], [214, 146]]]) { g.beginPath(); curve(g, P); g.stroke(); }
        // boyun fəqərələri
        for (let i = 0; i < 6; i++) { const y = 372 + i * 52, x = 454 - Math.sin(i * 0.5) * 7; g.fillStyle = "#d9c4a0"; draw.roundRect(g, x - 20, y + 3, 44, 38, 9); g.fill(); g.fillStyle = "#f4e8cf"; draw.roundRect(g, x - 22, y, 44, 38, 9); g.fill(); g.fillStyle = "#a9c4cf"; draw.roundRect(g, x - 18, y + 40, 36, 9, 4); g.fill(); }
        // hava yolu
        const air = g.createLinearGradient(150, 0, 420, 0); air.addColorStop(0, "#4a1f2e"); air.addColorStop(1, "#33131f"); g.fillStyle = air;
        g.beginPath(); curve(g, [[92, 322], [118, 312], [140, 268], [196, 240], [270, 238], [340, 254], [392, 290], [412, 340], [410, 380], [388, 396], [370, 372], [342, 334], [300, 314], [230, 302], [160, 316], [124, 330]], true); g.fill();
        g.strokeStyle = "#c8707a"; g.lineWidth = 7; for (const [a, b, c, d] of [[168, 262, 300, 268], [160, 282, 318, 292], [166, 302, 300, 304]]) { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + c) / 2, b - 12, c, d); g.stroke(); }
        g.fillStyle = air; g.beginPath(); g.moveTo(lipX - 26, upY); g.lineTo(150, upY - 4); for (const [x, y] of PAL) g.lineTo(x, y); g.lineTo(386, 392); g.lineTo(412, 372); g.bezierCurveTo(420, 430, 416, 500, 410, 540); g.lineTo(398, 700); g.lineTo(338, 700); g.lineTo(336, 540); g.lineTo(330, 500); g.lineTo(240, 484 + j * 0.4); g.lineTo(168, 462 + j * 0.8); g.lineTo(150, loY + 4); g.lineTo(lipX - 26, loY); g.closePath(); g.fill();
        // sərt və yumşaq damaq
        g.lineJoin = "round"; g.strokeStyle = "#f6ead2"; g.lineWidth = 11; g.beginPath(); curve(g, PAL.slice(2, 7).map(([x, y]) => [x, y - 10])); g.stroke(); g.strokeStyle = "#d9707a"; g.lineWidth = 7; g.beginPath(); curve(g, PAL.slice(1, 8)); g.stroke(); g.strokeStyle = "#e07f86"; g.lineWidth = 14; g.beginPath(); curve(g, [[306, 320], [340, 340], [362, 372], [368, 396]]); g.stroke();
        // üst və alt dişlər
        const tooth = (x, y, s) => { const t = g.createLinearGradient(x, y, x, y + 26 * s); t.addColorStop(0, "#efe4cc"); t.addColorStop(1, "#ffffff"); g.fillStyle = t; g.beginPath(); g.moveTo(x - 7, y); g.quadraticCurveTo(x - 9, y + 20 * s, x - 2, y + 27 * s); g.quadraticCurveTo(x + 6, y + 14 * s, x + 7, y); g.closePath(); g.fill(); g.strokeStyle = "rgba(120,80,70,.4)"; g.lineWidth = 1; g.stroke(); };
        tooth(149, 356, 1); 
        g.fillStyle = "#e8d8b8"; g.beginPath(); g.ellipse(158, 468 + j, 14, 22, 0.35, 0, TAU); g.fill(); tooth(151, 450 + j, -1);
        // dil
        const tipY = Math.min(444 + j * 0.72, lerp(430, 400, q.h * (1 - q.b)) + j * 0.7), S = [[170, tipY + 6], [184, tipY - 6], [T.x - 44, Math.min(tipY - 4, T.y + 24 + 10 * q.b)], [T.x - 16, T.y + 3], [T.x + 16, T.y + 2], [Math.min(362, T.x + 50), T.y + 28], [lerp(346, 368, q.b), lerp(440, 446, q.h)], [350, 498], [334, 526], [286, 520], [220, 500 + j * 0.4], [178, 474 + j * 0.8]];
        const tg = g.createLinearGradient(0, T.y - 10, 0, 520); tg.addColorStop(0, "#ff9d96"); tg.addColorStop(0.35, "#e96d72"); tg.addColorStop(1, "#a83f50"); g.beginPath(); curve(g, S, true); g.fillStyle = tg; g.fill(); g.strokeStyle = "#ffc9c0"; g.lineWidth = 2.4; g.stroke();
        g.save(); g.clip(); g.strokeStyle = "rgba(130,30,50,.26)"; g.lineWidth = 2; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(236 + i * 9, 522); g.quadraticCurveTo(lerp(210, 268, i / 8), 460, lerp(T.x - 62, T.x + 62, i / 8), T.y + 12 + Math.abs(i - 4) * 5); g.stroke(); } g.restore();
        // qırtlaq qapağı, qalxanabənzər qığırdaq, səs telləri
        g.strokeStyle = "#f0b3a4"; g.lineWidth = 9; g.beginPath(); g.moveTo(342, 524); g.quadraticCurveTo(356, 498, 358, 470); g.stroke(); g.fillStyle = "#cfdde0"; g.beginPath(); g.ellipse(322, 566, 9, 34, 0.1, 0, TAU); g.fill(); g.beginPath(); g.ellipse(416, 572, 8, 26, 0, 0, TAU); g.fill();
        const buzz = o.voice ? Math.sin(o.time * 60) * 3 : 0; g.fillStyle = "#ffd9c2"; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s < 0 ? 336 : 402, 548); g.quadraticCurveTo(367 + s * (3 + (o.voice ? 2 : 6)) + buzz * s, 556, s < 0 ? 336 : 402, 566); g.fill(); }
        g.strokeStyle = "rgba(200,221,224,.7)"; g.lineWidth = 5; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(336, 600 + i * 17); g.lineTo(326, 600 + i * 17); g.stroke(); }
        g.restore();
        // dodaqlar
        const lip = (P) => { g.beginPath(); curve(g, P, true); const c = g.createLinearGradient(lipX - 14, 0, lipX + 36, 0); c.addColorStop(0, "#f07f80"); c.addColorStop(1, "#b8434f"); g.fillStyle = c; g.fill(); g.strokeStyle = "rgba(255,225,215,.7)"; g.lineWidth = 1.6; g.stroke(); };
        lip([[134, upY - 24], [lipX + 6, upY - 17], [lipX - 7, upY - 6], [lipX + 4, upY + 1], [138, upY + 1], [146, upY - 10]]); lip([[138, loY], [lipX + 6, loY - 1], [lipX - 5, loY + 8], [lipX + 6, loY + 20], [132, loY + 24], [146, loY + 12]]);
        // göz və burun pəri
        g.strokeStyle = "#8d4a42"; g.lineWidth = 3; g.beginPath(); g.moveTo(124, 214); g.quadraticCurveTo(142, 206, 156, 216); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(120, 186); g.quadraticCurveTo(140, 176, 162, 186); g.stroke();
        // hava axını: qırtlaqdan dodaqlara nöqtələr
        if (o.voice) { const way = [[367, 640], [367, 556], [388, 480], [388, 420], [Math.min(372, T.x + 56), Math.min(T.y + 6, palY(Math.min(364, T.x + 56)) + 24)], [T.x, (T.y + palY(T.x)) / 2], [Math.max(172, T.x - 46), lerp(palY(Math.max(172, T.x - 46)), T.y + 16, 0.55)], [150, (upY + loY) / 2], [lipX - 16, (upY + loY) / 2]]; g.fillStyle = "#ffe08a"; for (let i = 0; i < 16; i++) { const u = ((i / 16 + o.time * 0.45) % 1) * (way.length - 1), k = Math.floor(u), f = u - k; g.globalAlpha = 0.85; g.beginPath(); g.arc(lerp(way[k][0], way[k + 1][0], f), lerp(way[k][1], way[k + 1][1], f), 3.2, 0, TAU); g.fill(); } g.globalAlpha = 1; }
        g.restore(); return {mouth: {x: lipX - 16 + OX, y: (upY + loY) / 2 + OY}};
    }
    return {
        text,
        wall(g, W, H) { if (!wall) wall = paintWall(W, H); g.drawImage(wall, 0, 0, W, H); },
        head: draw_,
        labels(g, q) { const st = {bg: "rgba(9,30,32,.82)", color: "#ffeeda", size: 13, border: "rgba(255,255,255,.2)"}, t = tongueTop(q); draw.tag(g, "burun boşluğu", 270 + OX, 226 + OY, st); draw.tag(g, "damaq", 262 + OX, 292 + OY, st); draw.tag(g, "dil", t.x + OX, t.y + 66 + OY, st); draw.tag(g, "qırtlaq", 288 + OX, 612 + OY, st); },
        grip(g, p, hot, time, kind) { const s = 1 + (hot ? 0.12 : 0.05 * Math.sin(time * 3)); g.save(); g.translate(p.x, p.y); g.scale(s, s); g.fillStyle = "rgba(255,250,240,.95)"; g.beginPath(); g.arc(0, 0, 17, 0, TAU); g.fill(); g.strokeStyle = hot ? "#e2622f" : "#2b6f70"; g.lineWidth = 3; g.stroke(); g.fillStyle = "#1f5557"; for (const a of kind === "lip" ? [0, Math.PI] : [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(13, 0); g.lineTo(6, -5); g.lineTo(6, 5); g.closePath(); g.fill(); g.restore(); } g.restore(); },
        /** Mikrofon və ağızdan çıxan dalğalar. */
        mic(g, m, voice, time, f0) {
            if (voice) { g.lineWidth = 3; for (let i = 0; i < 5; i++) { const k = (i / 5 + time * 0.8) % 1; g.strokeStyle = `rgba(255,224,138,${0.75 * (1 - k)})`; g.beginPath(); g.arc(m.x, m.y, 14 + k * 96, Math.PI * 0.8, Math.PI * 1.2); g.stroke(); } }
            const x = 46, y = 452; g.strokeStyle = "#20292b"; g.lineWidth = 9; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y + 50); g.lineTo(x - 6, y + 76); g.stroke(); const b = g.createLinearGradient(x - 26, 0, x + 26, 0); b.addColorStop(0, "#5c6a6d"); b.addColorStop(0.4, "#d8e2e3"); b.addColorStop(1, "#3b4648"); g.fillStyle = b; draw.roundRect(g, x - 24, y - 44, 48, 96, 23); g.fill(); g.strokeStyle = "rgba(20,30,32,.55)"; g.lineWidth = 1.4; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(x - 22, y - 30 + i * 8); g.lineTo(x + 22, y - 30 + i * 8); g.stroke(); } g.fillStyle = "#c9553a"; g.fillRect(x - 24, y + 28, 48, 5); g.fillStyle = voice ? "#7dffa8" : "#4b5a5c"; g.beginPath(); g.arc(x, y + 42, 4, 0, TAU); g.fill();
        },
        /** Səs tellərinin yuxarıdan görünüşü; hərəkət yavaşıdılıb. */
        glottis(g, voice, time, f0) {
            const x = 84, y = 640, R = 46; g.strokeStyle = "rgba(255,238,218,.6)"; g.lineWidth = 1.5; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(x + R, y - 12); g.lineTo(LARYNX.x - 34, LARYNX.y); g.stroke(); g.setLineDash([]);
            g.fillStyle = "rgba(9,30,32,.9)"; g.beginPath(); g.arc(x, y, R + 4, 0, TAU); g.fill(); g.save(); g.beginPath(); g.arc(x, y, R, 0, TAU); g.clip(); const q = g.createRadialGradient(x, y, 6, x, y, R); q.addColorStop(0, "#d4636a"); q.addColorStop(1, "#8a2f40"); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
            const w = voice ? 1 + 9 * Math.max(0, Math.sin(time * f0 * 0.09)) : 15; g.fillStyle = "#1d0a12"; g.beginPath(); g.moveTo(x, y - 34); g.quadraticCurveTo(x + w * 1.4, y + 8, x + w, y + 30); g.lineTo(x - w, y + 30); g.quadraticCurveTo(x - w * 1.4, y + 8, x, y - 34); g.fill(); g.strokeStyle = "#ffeade"; g.lineWidth = 6; g.lineCap = "round"; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, y - 34); g.quadraticCurveTo(x + s * (w * 1.4 + 3), y + 8, x + s * (w + 3), y + 30); g.stroke(); } g.restore(); g.strokeStyle = "#ffeeda"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, R + 2, 0, TAU); g.stroke();
            draw.tag(g, "səs telləri", x, 704, {bg: "rgba(9,30,32,.82)", color: "#ffeeda", size: 13, border: "rgba(255,255,255,.2)"});
        },
    };
}
