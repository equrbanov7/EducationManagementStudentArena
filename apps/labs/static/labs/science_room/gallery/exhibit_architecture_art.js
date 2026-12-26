// «Azərbaycan memarlığı»: müəllif hüququ qorunan binalar üçün simvolik çertyojlar. Foto və ya layihə sənədi deyil:
// hər vərəq binanın əsas ideyasını (pilləli qüllə, alov, dalğa, bükülmüş xalça) mavi kağız üzərində xətlərlə göstərir. Vərəq 1200 × 900, kətan koordinatları.
const TAU = Math.PI * 2, W = 1200, H = 900, GROUND = 668;
const INK = "#eaf4fb", SOFT = "rgba(208,230,245,.5)", FAINT = "rgba(208,230,245,.2)", GOLD = "#f0c878", FILL = "rgba(150,200,232,.16)";

const path = (g, build) => { g.beginPath(); build(g); };
function line(g, color, width, ...p) { g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = "round"; path(g, () => p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))); g.stroke(); }
function rect(g, x, y, w, h, width = 3, fill = FILL) { if (fill) { g.fillStyle = fill; g.fillRect(x, y, w, h); } g.strokeStyle = INK; g.lineWidth = width; g.strokeRect(x, y, w, h); }
/** Tağ: alt nöqtədən yuxarı, yarımdairə başlıqla. */
function arch(g, x, bottom, w, h, width = 2.5) { g.strokeStyle = INK; g.lineWidth = width; path(g, () => { g.moveTo(x, bottom); g.lineTo(x, bottom - h + w / 2); g.arc(x + w / 2, bottom - h + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, bottom); }); g.stroke(); }
const windows = (g, x, y, w, h, cols, rows) => { g.fillStyle = "rgba(234,244,251,.55)"; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) g.fillRect(x + (c + 0.3) * w / cols, y + (r + 0.25) * h / rows, 0.4 * w / cols, 0.5 * h / rows); };
function dashed(g, ...p) { g.setLineDash([14, 7, 3, 7]); line(g, GOLD, 2, ...p); g.setLineDash([]); }
/** Forma: dolğu və kontur; `inside` konturun içində çəkilir. */
function solid(g, build, inside) { g.fillStyle = FILL; path(g, build); g.fill(); if (inside) { g.save(); path(g, build); g.clip(); inside(); g.restore(); } g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = "round"; path(g, build); g.stroke(); }

export const BUILDINGS = {
    // Simmetrik fasad: ortada pilləli qüllə, yanlarda tağlı uzun qanadlar, qarşıda pilləkən.
    hokumet(g) {
        for (const x of [150, 760]) { rect(g, x, 372, 290, 256, 4); windows(g, x + 10, 384, 270, 130, 12, 5); line(g, SOFT, 2, [x, 520], [x + 290, 520]); for (let i = 0; i < 6; i++) arch(g, x + 14 + i * 45, 628, 32, 92); }
        for (const x of [120, 390, 740, 1010]) { rect(g, x, 316, 70, 312, 4, "rgba(23,57,92,1)"); windows(g, x + 6, 336, 58, 170, 3, 6); arch(g, x + 16, 628, 38, 96); for (let i = 0; i < 4; i++) line(g, INK, 3, [x + 8 + i * 18, 316], [x + 8 + i * 18, 300]); line(g, INK, 4, [x - 4, 300], [x + 74, 300]); }
        rect(g, 460, 270, 280, 358, 5, "rgba(23,57,92,1)"); rect(g, 494, 190, 212, 80, 4); rect(g, 528, 130, 144, 60, 4); rect(g, 566, 92, 68, 38, 3);
        windows(g, 474, 290, 252, 170, 9, 6); windows(g, 504, 202, 192, 56, 8, 2); windows(g, 538, 142, 124, 38, 5, 1);
        arch(g, 548, 628, 104, 146, 4); for (const x of [482, 672]) arch(g, x, 628, 46, 110); line(g, GOLD, 4, [600, 92], [600, 62]);
        for (let i = 0; i < 4; i++) line(g, INK, 3, [470 - i * 26, 636 + i * 10], [730 + i * 26, 636 + i * 10]);
        dashed(g, [600, 48], [600, 700]);
    },
    // Üç alov dili: hər qüllə aşağıda enli, yuxarıda əyilib itiləşir; mərtəbə xətləri formanın içindədir.
    alov(g) {
        const flame = (x, y, k, m) => { g.moveTo(x - 92 * k * m, GROUND); g.bezierCurveTo(x - 150 * k * m, y + 330 * k, x - 80 * k * m, y + 150 * k, x + 34 * k * m, y); g.bezierCurveTo(x + 22 * k * m, y + 130 * k, x + 132 * k * m, y + 250 * k, x + 96 * k * m, GROUND); g.closePath(); };
        const tower = (x, y, k, m) => solid(g, () => flame(x, y, k, m), () => {
            for (let r = GROUND - 14; r > y; r -= 15) line(g, SOFT, 1.6, [x - 170, r], [x, r + 7], [x + 170, r]);
            for (let i = -4; i < 5; i++) { g.strokeStyle = FAINT; g.lineWidth = 2; path(g, () => { g.moveTo(x + i * 24, GROUND); g.quadraticCurveTo(x + i * 34, (y + GROUND) / 2, x + 34 * k * m, y); }); g.stroke(); }
        });
        tower(600, 96, 1.1, 1); tower(318, 196, 0.95, 1); tower(882, 236, 0.9, -1);
        line(g, SOFT, 3, [60, GROUND], [180, 640], [330, GROUND]); line(g, SOFT, 3, [860, GROUND], [1010, 636], [1140, GROUND]);
        g.strokeStyle = GOLD; g.lineWidth = 3; for (const [x, y, t] of [[126, 212, 0], [92, 270, -2.1], [160, 270, 2.1]]) { g.save(); g.translate(x, y); g.rotate(t); path(g, () => { g.moveTo(0, -38); g.quadraticCurveTo(28, 0, 0, 24); g.quadraticCurveTo(-28, 0, 0, -38); }); g.stroke(); g.restore(); }
    },
    // Yerdən qalxıb yenə yerə qayıdan dalğa: künc yoxdur, damla divar bir xətdir.
    heydar(g) {
        const top = k => { g.moveTo(96 + k * 30, GROUND - k * 4); g.bezierCurveTo(250 + k * 14, GROUND - k * 8, 300 + k * 12, 440 + k * 22, 420 + k * 8, 300 + k * 36); g.bezierCurveTo(520, 176 + k * 50, 650, 150 + k * 56, 716 - k * 6, 300 + k * 38); g.bezierCurveTo(770 - k * 6, 420 + k * 24, 830 - k * 8, 420 + k * 24, 900 - k * 12, 396 + k * 26); g.bezierCurveTo(1000 - k * 16, 366 + k * 28, 1050 - k * 20, 560 + k * 8, 1120 - k * 26, GROUND - k * 4); };
        solid(g, () => { top(0); g.closePath(); }, () => {
            for (let k = 1; k < 8; k++) { g.strokeStyle = k % 2 ? SOFT : FAINT; g.lineWidth = 2.4; path(g, () => top(k)); g.stroke(); }
            for (let i = 0; i < 22; i++) { g.strokeStyle = FAINT; g.lineWidth = 1.6; path(g, () => { g.moveTo(120 + i * 48, GROUND); g.quadraticCurveTo(210 + i * 40, 440, 330 + i * 30, 130); }); g.stroke(); }
        });
        g.strokeStyle = INK; g.lineWidth = 4; path(g, () => { g.moveTo(452, GROUND); g.bezierCurveTo(470, 500, 540, 372, 604, 372); g.bezierCurveTo(668, 372, 694, 500, 706, GROUND); }); g.fillStyle = "rgba(23,57,92,.86)"; g.fill(); g.stroke();
        for (let i = 1; i < 6; i++) line(g, SOFT, 2, [452 + i * 42, GROUND], [500 + i * 34, 372 + Math.abs(i - 3) * 46]); for (const y of [470, 540, 610]) line(g, SOFT, 2, [486 - (y - 470) / 7, y], [688 + (y - 470) / 12, y]);
        for (let i = 0; i < 5; i++) line(g, SOFT, 2, [60 + i * 20, GROUND + 10 + i * 9], [1140 - i * 20, GROUND + 10 + i * 9]);
    },
    // Yarımaçıq bükülmüş xalça: yan tərəfdən spiral, gövdədə göl və haşiyə.
    xalca(g) {
        const cy = 420, r = 206, x0 = 318, x1 = 1010, body = () => { g.moveTo(x0, cy - r); g.lineTo(x1, cy - r); g.bezierCurveTo(x1 + 104, cy - r, x1 + 104, cy + r, x1, cy + r); g.lineTo(x0, cy + r); g.closePath(); };
        solid(g, body, () => {
            for (const y of [cy - 168, cy - 128, cy + 128, cy + 168]) line(g, SOFT, 3, [x0, y], [x1 + 90, y]);
            for (let i = 0; i < 26; i++) for (const y of [cy - 148, cy + 148]) line(g, GOLD, 2.5, [330 + i * 30, y + 12], [345 + i * 30, y - 12], [360 + i * 30, y + 12]);
            for (let i = 0; i < 4; i++) { const x = 590 + i * 142; for (const [s, c] of [[104, INK], [74, SOFT], [44, GOLD], [18, INK]]) line(g, c, 3, [x, cy - s], [x + s * 0.62, cy], [x, cy + s], [x - s * 0.62, cy], [x, cy - s]); for (const d of [-1, 1]) line(g, SOFT, 3, [x - 71, cy + d * 100], [x - 53, cy + d * 78], [x - 71, cy + d * 56], [x - 89, cy + d * 78], [x - 71, cy + d * 100]); }
        });
        g.fillStyle = "#17395c"; g.strokeStyle = INK; g.lineWidth = 5; path(g, () => g.ellipse(x0, cy, 150, r, 0, 0, TAU)); g.fill(); g.stroke();
        g.strokeStyle = INK; g.lineWidth = 6; path(g, () => { for (let a = 0; a <= TAU * 3.2; a += 0.08) { const k = 1 - a / (TAU * 3.7); g.lineTo(x0 + Math.cos(a + 1.57) * 150 * k, cy + Math.sin(a + 1.57) * r * k); } }); g.stroke();
        g.strokeStyle = GOLD; g.lineWidth = 2; path(g, () => { for (let a = 0; a <= TAU * 3.1; a += 0.08) { const k = 0.94 - a / (TAU * 3.7); g.lineTo(x0 + Math.cos(a + 1.57) * 150 * k, cy + Math.sin(a + 1.57) * r * k); } }); g.stroke();
        line(g, INK, 5, [x0, cy + r], [180, GROUND - 26], [90, GROUND - 6]); for (let i = 0; i < 6; i++) line(g, SOFT, 2.5, [92 + i * 16, GROUND - 6 - i * 3], [84 + i * 16, GROUND + 14 - i * 3]);
        for (const x of [430, 640, 850, 1000]) { line(g, INK, 4, [x - 12, cy + r], [x - 12, GROUND]); line(g, INK, 4, [x + 12, cy + r], [x + 12, GROUND]); }
    },
};

/** Çertyoj vərəqi: mavi kağız, tor, yer xətti, aşağıda ad və il lövhəciyi. */
export function blueprint(title, years, building, wrapText) {
    return g => {
        const paper = g.createRadialGradient(W / 2, 360, 80, W / 2, 420, 860); paper.addColorStop(0, "#22507c"); paper.addColorStop(1, "#122e4b");
        g.fillStyle = paper; g.fillRect(0, 0, W, H);
        for (let x = 30; x < W; x += 30) line(g, `rgba(190,220,240,${x % 150 ? 0.06 : 0.13})`, 1, [x, 0], [x, H]);
        for (let y = 30; y < H; y += 30) line(g, `rgba(190,220,240,${y % 150 ? 0.06 : 0.13})`, 1, [0, y], [W, y]);
        g.save(); g.beginPath(); g.rect(30, 30, W - 60, 700); g.clip(); building(g); line(g, INK, 5, [48, GROUND], [W - 48, GROUND]); g.restore();
        g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(24, 24, W - 48, H - 48); g.fillStyle = "#102843"; g.fillRect(24, 736, W - 48, 140); g.strokeRect(24, 736, W - 48, 140); line(g, GOLD, 3, [24, 748], [W - 24, 748]);
        g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = "#ffffff"; g.font = '700 50px Georgia, "Times New Roman", serif';
        const [row] = wrapText(g, title, W - 120, 1); g.fillText(row, W / 2, 808);
        g.fillStyle = GOLD; g.font = '400 34px Georgia, "Times New Roman", serif'; g.fillText(years ? `${years} · simvolik çertyoj` : "Simvolik çertyoj", W / 2, 856);
    };
}
