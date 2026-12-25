// Spektrofotometrin rəsmləri: işıqlı kimya laboratoriyası, açıq korpuslu cihaz, küvetlər, şüşələr, pipet.
import {CAP, SUBS} from "./spectro_model.js";

export const DV = {y: 236, lamp: 112, prism: 282, wall: 474, cuv: 620, det: 772, nm: 0.42, base: 274};
export const RACK = {x: 84, dx: 76, y: 676, n: 5};
export const CH = 100;                                   // 3 mL məhlulun hündürlüyü
export const BOT = {stock: 528, water: 640, unknown: 752, mixture: 864};
export const BY = 696, PIP = {x: 984, y: 646}, WASTE = {x: 1104, y: 694};

export function createDraw(kit) {
    const {draw, fx} = kit; let bg = null;
    const lin = (g, x0, y0, x1, y1, c) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((v, i) => q.addColorStop(i / (c.length - 1), v)); return q; };
    const STEEL = ["#7d8b98", "#eef3f6", "#c2ccd4", "#76838f"], rgb = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
    const ray = nm => (nm > 745 ? "#8f2b2b" : nm < 385 ? "#6f4fc0" : fx.wavelengthToHex(nm));

    function room(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d");
            b.fillStyle = lin(b, 0, 0, W, 400, ["#dfeae8", "#c9dcd9", "#b3ccc9"]); b.fillRect(0, 0, W, 420);
            b.strokeStyle = "rgba(255,255,255,.55)"; b.lineWidth = 2; for (let x = 0; x <= W; x += 80) { b.beginPath(); b.moveTo(x, 0); b.lineTo(x, 400); b.stroke(); } for (let y = 40; y < 400; y += 80) { b.beginPath(); b.moveTo(0, y); b.lineTo(W, y); b.stroke(); }
            const sun = b.createLinearGradient(0, 0, 700, 420); sun.addColorStop(0, "rgba(255,248,225,.6)"); sun.addColorStop(1, "rgba(255,248,225,0)"); b.fillStyle = sun; b.beginPath(); b.moveTo(0, 0); b.lineTo(420, 0); b.lineTo(760, 400); b.lineTo(100, 400); b.fill();
            b.fillStyle = lin(b, 0, 384, 0, H, ["#e9d6b8", "#d9be95", "#b8946a"]); b.fillRect(0, 384, W, H); b.fillStyle = "rgba(255,255,255,.6)"; b.fillRect(0, 384, W, 3);
            b.strokeStyle = "rgba(110,70,30,.10)"; b.lineWidth = 1.5; for (let i = 0; i < 15; i++) { const y = 402 + i * 22; b.beginPath(); b.moveTo(0, y); b.bezierCurveTo(350, y + 9, 760, y - 8, W, y + 5); b.stroke(); }
            // cihazın korpusu
            b.fillStyle = "rgba(60,40,15,.28)"; b.beginPath(); b.ellipse(600, 392, 580, 15, 0, 0, 6.283); b.fill();
            b.fillStyle = lin(b, 0, 78, 0, 390, ["#fbfcfc", "#d8dfe3", "#aab5bc"]); draw.roundRect(b, 32, 78, 1136, 312, 20); b.fill(); b.strokeStyle = "rgba(50,70,80,.35)"; b.lineWidth = 1.5; b.stroke();
            b.fillStyle = "#0f7d78"; b.fillRect(32, 366, 1136, 7);
            b.fillStyle = "#8a969e"; draw.roundRect(b, 50, 96, 808, 260, 12); b.fill(); b.fillStyle = lin(b, 0, 100, 0, 352, ["#1b2329", "#11171b", "#1d262c"]); draw.roundRect(b, 55, 101, 798, 250, 9); b.fill();
            for (const x of [44, 864, 1156]) for (const y of [90, 356]) { b.fillStyle = "#7b8790"; b.beginPath(); b.arc(x, y, 3.6, 0, 6.283); b.fill(); }
            b.font = draw.font(14, 700); b.textAlign = "center"; b.fillStyle = "#c9d6db"; for (const [t, x] of [["lampa", DV.lamp], ["linza", 188], ["prizma", DV.prism], ["yarıq", DV.wall], ["küvet yuvası", DV.cuv], ["detektor", DV.det]]) b.fillText(t, x, 342);
            // qara divar: çıxış yarığı
            b.fillStyle = "#38454d"; b.fillRect(DV.wall, 112, 12, 118); b.fillRect(DV.wall, 242, 12, 80);
            // ştativ arxası və şüşələrin kölgəsi
            b.fillStyle = "rgba(80,50,15,.25)"; b.beginPath(); b.ellipse(236, 706, 206, 9, 0, 0, 6.283); b.fill(); for (const x of Object.values(BOT)) { b.beginPath(); b.ellipse(x + 4, BY + 2, 54, 8, 0, 0, 6.283); b.fill(); }
            b.fillStyle = lin(b, 0, 590, 0, 602, ["#f7f9fa", "#a7b3ba"]); draw.roundRect(b, 36, 590, 400, 12, 4); b.fill();
            // pipet dayağı
            b.fillStyle = lin(b, 1018, 0, 1028, 0, STEEL); b.fillRect(1018, 470, 9, 226); b.fillRect(988, 500, 34, 8); b.fillStyle = "#55626b"; draw.roundRect(b, 966, 686, 84, 13, 5); b.fill();
        }
        g.drawImage(bg, 0, 0);
    }

    /** Optika: ağ şüa, prizma, göy qurşağı, yarıqdan çıxan şüa. strength — küvetdən sonrakı pay. */
    function optics(g, o) {
        const {y, lamp, prism, wall, cuv, det, nm} = DV, t = o.t, sel = o.lam;
        const hal = g.createRadialGradient(lamp, y, 2, lamp, y, 62); hal.addColorStop(0, "rgba(255,246,214,.95)"); hal.addColorStop(0.3, "rgba(255,226,160,.4)"); hal.addColorStop(1, "rgba(255,226,160,0)"); g.fillStyle = hal; g.fillRect(56, y - 62, 118, 124);
        g.fillStyle = "rgba(255,250,232,.86)"; g.beginPath(); g.moveTo(lamp + 8, y - 5); g.lineTo(188, y - 15); g.lineTo(prism - 12, y - 6); g.lineTo(prism - 12, y + 6); g.lineTo(188, y + 15); g.lineTo(lamp + 8, y + 5); g.fill();
        g.fillStyle = lin(g, lamp - 20, 0, lamp + 20, 0, ["rgba(255,255,255,.35)", "rgba(255,255,255,.08)", "rgba(255,255,255,.3)"]); g.beginPath(); g.arc(lamp, y, 21, 0, 6.283); g.fill(); g.strokeStyle = "#ffdf9a"; g.lineWidth = 2.6; g.beginPath(); for (let i = 0; i <= 8; i++) g.lineTo(lamp - 9 + i * 2.25, y + (i % 2 ? -5 : 5)); g.stroke(); g.fillStyle = "#8d99a1"; g.fillRect(lamp - 9, y + 20, 18, 40);
        g.fillStyle = "rgba(185,225,240,.5)"; g.strokeStyle = "rgba(230,248,255,.85)"; g.lineWidth = 1.5; g.beginPath(); g.ellipse(188, y, 8, 40, 0, 0, 6.283); g.fill(); g.stroke();
        g.save(); g.beginPath(); g.rect(prism, 112, wall - prism, 210); g.clip();
        for (let l = 350; l < 900; l += 5) { const a = y + (l - sel) * nm, b = a + 5 * nm + 0.6; if (b < 100 || a > 334) continue; g.fillStyle = fx.rgba(ray(l + 2), l > 745 || l < 385 ? 0.3 : 0.6); g.beginPath(); g.moveTo(prism + 14, y - 1.5); g.lineTo(wall, a); g.lineTo(wall, b); g.lineTo(prism + 14, y + 1.5); g.fill(); }
        g.restore(); for (let l = 350; l < 900; l += 5) { const a = y + (l - sel) * nm; if (a < 113 || a > 319 || Math.abs(a - y) < 6) continue; g.fillStyle = ray(l + 2); g.fillRect(wall - 4, a, 4, 5 * nm + 0.5); }
        g.save(); g.translate(prism, y); g.rotate((sel - 560) * 0.0006); g.fillStyle = lin(g, -30, -30, 30, 30, ["rgba(240,252,255,.75)", "rgba(150,200,215,.35)", "rgba(230,248,255,.6)"]); g.beginPath(); g.moveTo(0, -44); g.lineTo(40, 28); g.lineTo(-40, 28); g.closePath(); g.fill(); g.strokeStyle = "rgba(245,253,255,.9)"; g.lineWidth = 1.6; g.stroke(); g.restore();
        const c = ray(sel), pulse = 0.06 * Math.sin(t * 14), beam = (x0, x1, a) => { if (a <= 0.004) return; g.fillStyle = fx.rgba(c, Math.min(1, a) * 0.35); g.fillRect(x0, y - 7, x1 - x0, 14); g.fillStyle = fx.rgba(c, Math.min(1, a)); g.fillRect(x0, y - 3, x1 - x0, 6); g.fillStyle = `rgba(255,255,255,${Math.min(1, a) * 0.5})`; g.fillRect(x0, y - 1, x1 - x0, 2); };
        const k = sel > 745 || sel < 385 ? 0.5 : 1; beam(wall + 2, o.cuvette ? cuv - 21 : det - 22, k * (0.92 + pulse)); if (o.cuvette) beam(cuv + 21, det - 22, k * Math.sqrt(o.T) * (0.92 + pulse));
        if (k < 1) { g.font = draw.font(13, 700); g.textAlign = "center"; g.fillStyle = "#e8b4a8"; g.fillText(sel > 745 ? "infraqırmızı: gözlə görünmür" : "ultrabənövşəyi: gözlə görünmür", 620, 130); }
        g.fillStyle = lin(g, 0, y - 34, 0, y + 34, ["#5d6b74", "#aeb9c0", "#46535b"]); draw.roundRect(g, det - 22, y - 34, 56, 68, 6); g.fill(); g.fillStyle = "#0a1013"; g.fillRect(det - 22, y - 13, 9, 26); const q = Math.sqrt(o.cuvette ? o.T : 1) * k; g.fillStyle = fx.rgba(c, 0.85 * q); g.fillRect(det - 22, y - 9, 9, 18); g.strokeStyle = "#d9a441"; g.lineWidth = 3; g.beginPath(); g.moveTo(det + 34, y); g.lineTo(852, y); g.stroke();
        g.fillStyle = "#4a575f"; g.fillRect(cuv - 40, DV.base, 80, 10); g.fillRect(cuv - 34, DV.base - 26, 8, 28); g.fillRect(cuv + 26, DV.base - 26, 8, 28);
    }
    const ink = "ui-monospace, Menlo, monospace";
    function screen(g, o) {
        g.fillStyle = "#59666e"; draw.roundRect(g, 874, 100, 276, 250, 12); g.fill(); g.fillStyle = lin(g, 0, 106, 0, 300, ["#c9e6cf", "#a9cfb2"]); draw.roundRect(g, 882, 108, 260, 186, 7); g.fill();
        g.fillStyle = "#12301c"; g.textAlign = "left"; g.font = draw.font(14, 800); g.fillText("Udma A", 896, 131); g.textAlign = "right"; g.fillText(o.blank ? "sıfırlanıb" : "sıfırlanmayıb", 1128, 131);
        g.font = `700 52px ${ink}`; g.fillText(o.A == null ? "—" : kit.fmt(o.A, 3).replace("-", "−"), 1128, 187); g.fillStyle = "rgba(18,48,28,.35)"; g.fillRect(896, 202, 232, 1.5);
        g.fillStyle = "#12301c"; g.font = `700 21px ${ink}`; g.textAlign = "left"; g.fillText("T", 896, 232); g.fillText("λ", 896, 262); g.textAlign = "right"; g.fillText(o.A == null ? "—" : `${kit.fmt(Math.max(0, 100 * 10 ** -o.A), 1)} %`, 1128, 232); g.fillText(`${kit.fmt(o.lam, 0)} nm`, 1128, 262);
        g.font = draw.font(13, 700); g.textAlign = "center"; g.fillText(o.msg, 1012, 284);
        g.fillStyle = "#2b353b"; draw.roundRect(g, 886, 306, 252, 34, 6); g.fill(); for (let x = 350; x <= 900; x += 4) { g.fillStyle = ray(x); g.globalAlpha = x > 745 || x < 385 ? 0.6 : 1; g.fillRect(894 + (x - 350) / 550 * 236, 316, 2.2, 14); } g.globalAlpha = 1; const m = 894 + (o.lam - 350) / 550 * 236; g.fillStyle = "#fff"; g.beginPath(); g.moveTo(m, 315); g.lineTo(m - 6, 307); g.lineTo(m + 6, 307); g.fill();
    }
    /** Küvet: x — mərkəz, y — dib. */
    function cuvette(g, x, y, c, col, no, {sel, hot, lit} = {}) {
        const h = c.v / CAP * CH, w = 42, H = 116; g.fillStyle = "rgba(235,248,252,.35)"; g.fillRect(x - w / 2, y - H, w, H);
        if (h > 0.5) { const a = col.every(v => v > 250) ? "rgba(196,226,238,.55)" : rgb(col, 0.9); g.fillStyle = a; g.fillRect(x - w / 2 + 3, y - 3 - h, w - 6, h); g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(x - w / 2 + 3, y - 3 - h, w - 6, 2); }
        if (lit) { const q = g.createLinearGradient(x - 18, 0, x + 18, 0); q.addColorStop(0, fx.rgba(lit.c, 0.95)); q.addColorStop(1, fx.rgba(lit.c, 0.95 * Math.sqrt(lit.T))); g.fillStyle = q; g.fillRect(x - 18, DV.y - 4, 36, 8); }
        g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(x - w / 2 + 5, y - H + 6, 4, H - 14); g.strokeStyle = hot ? "#0f7d78" : sel ? "#12897f" : "rgba(80,110,122,.8)"; g.lineWidth = sel || hot ? 3 : 1.8; g.beginPath(); g.moveTo(x - w / 2, y - H); g.lineTo(x - w / 2, y); g.lineTo(x + w / 2, y); g.lineTo(x + w / 2, y - H); g.stroke();
        g.fillStyle = sel ? "#0f7d78" : "#4d5d66"; g.beginPath(); g.arc(x, y - H - 4, 12, 0, 6.283); g.fill(); g.fillStyle = "#fff"; g.font = draw.font(14, 800); g.textAlign = "center"; g.fillText(String(no), x, y - H + 1);
    }
    function rackFront(g, labels) {
        g.fillStyle = lin(g, 0, 644, 0, 704, ["#fbfcfd", "#cfd8dd", "#98a5ad"]); draw.roundRect(g, 36, 652, 400, 52, 6); g.fill(); g.strokeStyle = "rgba(60,80,90,.35)"; g.lineWidth = 1; g.stroke();
        labels.forEach((t, i) => { g.font = draw.font(13, 700); g.textAlign = "center"; g.fillStyle = "#22333c"; g.fillText(t[0], RACK.x + i * RACK.dx, 674); g.fillStyle = "#455a65"; g.fillText(t[1], RACK.x + i * RACK.dx, 692); });
    }
    function bottle(g, x, col, l1, l2, hot) {
        const y = BY, w = 94, h = 116, body = () => { g.beginPath(); g.moveTo(x - 17, y - h - 18); g.lineTo(x - 17, y - h + 2); g.bezierCurveTo(x - 20, y - h + 20, x - w / 2, y - h + 18, x - w / 2, y - h + 42); g.lineTo(x - w / 2, y - 8); g.quadraticCurveTo(x - w / 2, y, x - w / 2 + 9, y); g.lineTo(x + w / 2 - 9, y); g.quadraticCurveTo(x + w / 2, y, x + w / 2, y - 8); g.lineTo(x + w / 2, y - h + 42); g.bezierCurveTo(x + w / 2, y - h + 18, x + 20, y - h + 20, x + 17, y - h + 2); g.lineTo(x + 17, y - h - 18); };
        body(); g.fillStyle = "rgba(235,248,252,.55)"; g.fill(); g.save(); body(); g.clip(); g.fillStyle = col.every(v => v > 250) ? "rgba(190,222,236,.7)" : rgb(col, 0.95); g.fillRect(x - w / 2, y - h + 34, w, h); g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(x - w / 2 + 7, y - h + 30, 6, h - 44); g.fillStyle = "rgba(0,0,0,.10)"; g.fillRect(x + w / 2 - 14, y - h, 14, h); g.restore();
        body(); g.strokeStyle = hot ? "#0f7d78" : "rgba(75,105,118,.85)"; g.lineWidth = hot ? 3.4 : 2; g.stroke(); g.fillStyle = lin(g, x - 21, 0, x + 21, 0, STEEL); draw.roundRect(g, x - 21, y - h - 24, 42, 9, 3); g.fill();
        g.fillStyle = "#fffdf6"; draw.roundRect(g, x - w / 2 + 3, y - 58, w - 6, 42, 3); g.fill(); g.strokeStyle = "rgba(120,90,40,.4)"; g.lineWidth = 1; g.stroke(); g.textAlign = "center"; g.fillStyle = "#1f2d33"; g.font = draw.font(13, 800); g.fillText(l1, x, y - 41); g.font = draw.font(13, 600); g.fillStyle = "#41535c"; g.fillText(l2, x, y - 24);
    }
    function pipette(g, x, y, load, vol, hovered) {
        const T = y - 190; if (load) { g.fillStyle = load.water ? "rgba(150,200,225,.8)" : rgb(load.col, 0.95); g.beginPath(); g.moveTo(x - 2, y); g.lineTo(x - 7, y - 20 - 46 * Math.min(1, load.v / 3)); g.lineTo(x + 7, y - 20 - 46 * Math.min(1, load.v / 3)); g.lineTo(x + 2, y); g.fill(); }
        g.strokeStyle = "rgba(85,115,128,.9)"; g.lineWidth = 1.6; g.fillStyle = "rgba(240,250,253,.4)"; g.beginPath(); g.moveTo(x - 2, y); g.lineTo(x - 9, y - 72); g.lineTo(x + 9, y - 72); g.lineTo(x + 2, y); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = lin(g, x - 14, 0, x + 14, 0, ["#c7d2d8", "#ffffff", "#e3eaed", "#93a1a9"]); draw.roundRect(g, x - 13, T + 22, 26, 100, 8); g.fill(); g.fillStyle = hovered ? "#12a398" : "#0f7d78"; draw.roundRect(g, x - 9, T, 18, 26, 6); g.fill(); g.fillStyle = "#1d2a30"; draw.roundRect(g, x - 32, T + 44, 64, 24, 4); g.fill(); g.fillStyle = "#b9f2c8"; g.font = `700 14px ${ink}`; g.textAlign = "center"; g.fillText(`${kit.fmt(vol, 1)} mL`, x, T + 61);
    }
    function waste(g, hot) { const {x, y} = WASTE; g.fillStyle = "rgba(200,214,200,.45)"; g.fillRect(x - 40, y - 40, 80, 40); g.strokeStyle = hot ? "#b4452c" : "rgba(75,105,118,.85)"; g.lineWidth = hot ? 3.4 : 2; g.beginPath(); g.moveTo(x - 46, y - 92); g.lineTo(x - 41, y - 88); g.lineTo(x - 41, y); g.lineTo(x + 41, y); g.lineTo(x + 41, y - 92); g.stroke(); g.font = draw.font(13, 700); g.textAlign = "center"; g.fillStyle = "#33444c"; g.fillText("tullantı", x, y - 15); }
    return {room, optics, screen, cuvette, rackFront, bottle, pipette, waste, ray, name: id => SUBS[id].name};
}
