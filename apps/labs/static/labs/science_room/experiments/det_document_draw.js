// Saxta sənəd: vərəqin dörd işıqda görünüşü, otaq, lampa seçimi, xromatoqrafiya kamerası.
import * as M from "./det_document_model.js";
import {advance, write} from "./det_document_hand.js";

export const PAGE = {x: 34, y: 62, w: 600, h: 640}, Z = 1.95, LY = i => 214 + i * 60, LX = 48;
export const LIGHTS = [["normal", "Adi işıq"], ["uv", "UB lampa"], ["rake", "Yandan işıq"], ["trans", "Alt işıq"]];
export const lampRect = i => ({x: 666 + (i % 2) * 262, y: 66 + Math.floor(i / 2) * 74, w: 252, h: 64}), ARC = {x: 922, y: 440, r: 168};
export const TANK = {x: 120, y: 92, w: 470, h: 560}, PL = {x: 170, w: 370, y0: 600, mm: 4.4}, laneX = i => PL.x + 36 + i * 60;
export const inside = (b, p) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
const INK_OLD = "#26355c", INK_NEW = "#2b3a66";
export const lineBox = i => ({x: LX - 12, y: LY(i) - 44, w: PAGE.w - 2 * LX + 24, h: 58});
export const wordX = (c, i) => LX + advance(c.lines[i][0], c.clerk, Z);

export function createDraw(kit) {
    const F = kit.draw.font;
    const text = (g, s, x, y, size = 14, col = "#e9e4d8", align = "left", w = 600, max) => { g.font = F(size, w); g.textAlign = align; g.fillStyle = col; if (max) g.fillText(s, x, y, max); else g.fillText(s, x, y); };
    const box = (g, x, y, w, h, r, f, s, lw = 1.5) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (f) { g.fillStyle = f; g.fill(); } if (s) { g.strokeStyle = s; g.lineWidth = lw; g.stroke(); } };
    const button = (g, b, label, on = true, main = true) => { const k = g.createLinearGradient(0, b.y, 0, b.y + b.h); (on ? main ? ["#5bb3a4", "#2b7d70"] : ["#5a5f6c", "#3d414c"] : ["#44474f", "#363840"]).forEach((c, i) => k.addColorStop(i, c)); box(g, b.x, b.y, b.w, b.h, 9, k, "rgba(255,255,255,.28)"); text(g, label, b.x + b.w / 2, b.y + b.h / 2 + 5, 14, on ? "#fff" : "#b4b7be", "center", 800, b.w - 12); };
    const make = (w, h, fn) => { const c = document.createElement("canvas"); c.width = w * 1.5; c.height = h * 1.5; const g = c.getContext("2d"); g.scale(1.5, 1.5); fn(g); return c; };
    const room = make(1200, 720, g => { const k = g.createLinearGradient(0, 0, 1200, 720); k.addColorStop(0, "#3a3340"); k.addColorStop(1, "#1d1b24"); g.fillStyle = k; g.fillRect(0, 0, 1200, 720); const r = M.rng(3); for (let i = 0; i < 90; i++) { const y = r() * 720; g.strokeStyle = `rgba(255,235,210,${0.01 + r() * 0.025})`; g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(400, y + 14 * r(), 800, y - 14 * r(), 1200, y + 6); g.stroke(); } const q = g.createRadialGradient(330, 300, 60, 330, 340, 760); q.addColorStop(0, "rgba(255,214,150,.17)"); q.addColorStop(1, "rgba(0,0,0,.25)"); g.fillStyle = q; g.fillRect(0, 0, 1200, 720); });

    /** Vərəq bir işıqda. Silinmiş söz UB-də, çökük yazı yandan işıqda, su nişanı alt işıqda üzə çıxır. */
    function page(c, light) {
        return make(PAGE.w, PAGE.h, g => {
            const r = M.rng(c.seed + 1), uv = light === "uv", tr = light === "trans", rk = light === "rake", base = {normal: "#ece0c2", uv: "#3b3a5e", rake: "#c9a873", trans: "#f6cf8c"}[light], W = PAGE.w, H = PAGE.h; g.fillStyle = base; g.fillRect(0, 0, W, H);
            for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? `rgba(90,60,20,${0.03 + r() * 0.07})` : `rgba(255,250,230,${0.03 + r() * 0.08})`; const l = 1 + r() * (tr ? 12 : 5); g.fillRect(r() * W, r() * H, l, 0.8 + r()); }
            if (tr) for (let y = 6; y < H; y += 7) { g.fillStyle = "rgba(150,96,30,.13)"; g.fillRect(0, y, W, 1.4); }
            const e = g.createRadialGradient(W / 2, H / 2, 220, W / 2, H / 2, 470); e.addColorStop(0, "rgba(120,80,30,0)"); e.addColorStop(1, uv ? "rgba(10,8,30,.5)" : "rgba(120,80,30,.36)"); g.fillStyle = e; g.fillRect(0, 0, W, H);
            // çay ləkəsi (oğurluğa yox, köhnəliyə aid yalan iz)
            g.strokeStyle = uv ? "rgba(190,196,120,.55)" : tr ? "rgba(120,70,20,.25)" : "rgba(130,84,34,.35)"; g.lineWidth = 6; g.beginPath(); g.arc(494, 556, 44, 0.3, 5.9); g.stroke(); g.lineWidth = 2; g.beginPath(); g.arc(494, 556, 37, 1, 5); g.stroke();
            const wx = wordX(c, c.kind), wy = LY(c.kind), ww = Math.max(advance(c.was, c.clerk, Z), advance(c.now, c.hand, Z)) + 20;
            if (light !== "normal") { g.save(); g.translate(wx + ww / 2 - 8, wy - 14); const k = g.createRadialGradient(0, 0, 8, 0, 0, ww * 0.62); const col = uv ? "176,206,255" : tr ? "255,248,214" : "236,206,150"; k.addColorStop(0, `rgba(${col},${uv ? 0.5 : tr ? 0.85 : 0.3})`); k.addColorStop(0.7, `rgba(${col},${uv ? 0.32 : tr ? 0.5 : 0.18})`); k.addColorStop(1, `rgba(${col},0)`); g.scale(1, 0.42); g.fillStyle = k; g.beginPath(); g.arc(0, 0, ww * 0.62, 0, 6.283); g.fill(); g.restore(); }
            else { g.save(); g.globalAlpha = 0.16; g.strokeStyle = "#fffaf0"; g.lineWidth = 1; for (let i = 0; i < 16; i++) { const y = wy - 32 + r() * 38; g.beginPath(); g.moveTo(wx + r() * 20, y); g.lineTo(wx + ww - r() * 30, y - 4 + r() * 8); g.stroke(); } g.restore(); }
            const pr = uv ? "#14122c" : "#4a3524"; g.fillStyle = pr; g.textAlign = "center"; g.font = "700 23px Georgia, serif"; g.fillText("ULDUZLU DƏRƏ SƏYYAHLAR KLUBU", W / 2, 62); g.font = "italic 600 16px Georgia, serif"; g.fillText("Kəşflər dəftəri, vərəq 47", W / 2, 90); g.strokeStyle = pr; g.lineWidth = 1.6; g.beginPath(); g.moveTo(70, 106); g.lineTo(W - 70, 106); g.moveTo(70, 110); g.lineTo(W - 70, 110); g.stroke();
            g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, q = i % 2 ? 5 : 13; g.lineTo(W / 2 + Math.cos(a) * q, 128 + Math.sin(a) * q); } g.closePath(); g.stroke();
            for (let i = 0; i < 5; i++) { g.strokeStyle = uv ? "rgba(20,18,44,.5)" : "rgba(110,80,40,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(LX - 6, LY(i) + 6); g.lineTo(W - LX + 6, LY(i) + 6); g.stroke(); }
            c.lines.forEach(([a, b], i) => {
                const x = LX + 0, w = write(g, a, x, LY(i), Z, c.clerk, uv ? "#0e0c26" : INK_OLD, 2.5, tr ? 0.85 : 1);
                if (i !== c.kind) return void write(g, b, x + w, LY(i), Z, c.clerk, uv ? "#0e0c26" : INK_OLD, 2.5, tr ? 0.85 : 1);
                if (uv) { write(g, c.was, x + w, LY(i), Z, c.clerk, "#10102e", 3, 0.92); write(g, b, x + w, LY(i) + 1, Z, c.hand, "#e0604e", 2, 0.42); }
                else { if (rk) { write(g, c.was, x + w - 1, LY(i) - 1, Z, c.clerk, "#fff1cc", 1.6, 0.32); write(g, c.was, x + w + 1, LY(i) + 1, Z, c.clerk, "#6a4313", 1.6, 0.34); } write(g, b, x + w, LY(i), Z, c.hand, INK_NEW, 2.5, tr ? 0.95 : 1); }
            });
            const pen = uv ? "#0e0c26" : INK_OLD; write(g, "katib", 60, 570, 1.5, c.clerk, pen, 1.8); g.strokeStyle = pen; g.lineWidth = 2; g.beginPath(); g.moveTo(140, 566); g.bezierCurveTo(170, 520, 190, 600, 214, 556); g.bezierCurveTo(226, 530, 236, 590, 262, 560); g.lineTo(300, 552); g.stroke();
            if (tr) { g.save(); g.translate(300, 356); g.globalAlpha = 0.55; g.strokeStyle = "#fffbe8"; g.fillStyle = "#fffbe8"; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 118, 0, 6.283); g.stroke(); g.lineWidth = 5; g.beginPath(); g.moveTo(-84, 40); g.lineTo(-30, -44); g.lineTo(4, 10); g.lineTo(30, -26); g.lineTo(84, 40); g.stroke(); g.textAlign = "center"; g.font = "800 34px Georgia, serif"; g.fillText("DAĞ KAĞIZI", 0, 174); g.font = "800 44px Georgia, serif"; g.fillText("1930", 0, 92); g.restore(); }
        });
    }
    /** Çökük yazı ayrıca qatdır: görünməsi yan işığın bucağından asılıdır. */
    const dent = c => make(PAGE.w, PAGE.h, g => { const h = c.hand, put = (s, x, y, z) => { write(g, s, x + 1.5, y + 1.6, z, h, "#4a2c0a", 2.4, 0.75); write(g, s, x - 1, y - 1.1, z, h, "#fff6d8", 2, 0.9); }; put(c.now, 96, 512, 1.5); put(`dolab ${c.locker}`, 250, 530, 1.8); });

    function lampCard(g, i, on, seen) {
        const r = lampRect(i), id = LIGHTS[i][0]; box(g, r.x, r.y, r.w, r.h, 11, on ? "#f3e3bd" : "#33313d", on ? "#fff6da" : "rgba(255,255,255,.22)", on ? 2.5 : 1.5); const cx = r.x + 34, cy = r.y + 32; g.fillStyle = {normal: "#ffd98a", uv: "#8a6bff", rake: "#ffb45e", trans: "#fff0bd"}[id]; g.strokeStyle = on ? "#3b2a10" : "#d8d2c4"; g.lineWidth = 2.4;
        g.beginPath(); if (id === "trans") { g.fillRect(cx - 18, cy + 8, 36, 7); for (const d of [-10, 0, 10]) { g.moveTo(cx + d, cy + 4); g.lineTo(cx + d, cy - 14); } } else if (id === "rake") { g.fillRect(cx - 20, cy + 2, 12, 9); g.moveTo(cx - 4, cy + 4); g.lineTo(cx + 18, cy - 1); g.moveTo(cx - 4, cy + 10); g.lineTo(cx + 18, cy + 11); } else { g.save(); g.beginPath(); g.moveTo(cx - 9, cy - 14); g.lineTo(cx + 9, cy - 14); g.lineTo(cx + 15, cy); g.lineTo(cx - 15, cy); g.fill(); g.restore(); g.beginPath(); for (const d of [-9, 0, 9]) { g.moveTo(cx + d, cy + 5); g.lineTo(cx + d * 1.5, cy + 16); } } g.stroke();
        text(g, LIGHTS[i][1], r.x + 66, r.y + 30, 16, on ? "#2d200c" : "#f1ecdf", "left", 800); text(g, seen, r.x + 66, r.y + 50, 13, on ? "#5f4a22" : "#b9b4a8", "left", 500, r.w - 74);
    }
    function arc(g, deg, hot) {                                                   // yan işığın bucaq ölçəni
        const {x, y, r} = ARC; g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, Math.PI, 1.5 * Math.PI); g.stroke(); for (let a = 0; a <= 90; a += 5) { const q = Math.PI + a * Math.PI / 180, l = a % 15 ? 7 : 13; g.beginPath(); g.moveTo(x + Math.cos(q) * r, y + Math.sin(q) * r); g.lineTo(x + Math.cos(q) * (r + l), y + Math.sin(q) * (r + l)); g.stroke(); if (a % 30 === 0) text(g, `${a}°`, x + Math.cos(q) * (r + 30), y + Math.sin(q) * (r + 24) + 4, 13, "#d8d2c4", "center"); }
        const q = Math.PI + deg * Math.PI / 180, lx = x + Math.cos(q) * r, ly = y + Math.sin(q) * r, k = g.createLinearGradient(lx, ly, x + 60, y); k.addColorStop(0, "rgba(255,200,110,.55)"); k.addColorStop(1, "rgba(255,200,110,0)"); g.fillStyle = k; g.beginPath(); g.moveTo(lx, ly); g.lineTo(x - 90, y); g.lineTo(x + 60, y); g.fill();
        g.fillStyle = "#e6d6ae"; g.fillRect(x - 170, y, 360, 9); g.fillStyle = "#1d1b24"; g.beginPath(); g.moveTo(x - 12, y - 1); g.lineTo(x, y + 7); g.lineTo(x + 12, y - 1); g.fill(); const L = Math.min(150, M.shadow(9, deg)); g.fillStyle = "rgba(60,34,8,.75)"; g.fillRect(x, y + 1, L, 7);
        text(g, "çökək", x - 2, y + 28, 13, "#d8d2c4", "center"); text(g, `kölgə = ${kit.fmt(M.shadow(1, deg), 1)} × dərinlik`, x + 34, y - 26, 14, "#ffd98a", "left", 700); text(g, `α = ${Math.round(deg)}°`, x + 34, y - 56, 24, "#fff", "left", 800);
        g.save(); g.translate(lx, ly); g.rotate(q + Math.PI); g.fillStyle = hot ? "#ffd257" : "#c8963e"; g.beginPath(); g.roundRect(-26, -13, 34, 26, 6); g.fill(); g.strokeStyle = "#fff3cf"; g.lineWidth = 2; g.stroke(); g.fillStyle = "#fff6d8"; g.fillRect(6, -11, 6, 22); g.restore();
    }
    /** Kamera və lövhə. o: {h: cəbhə mm, lanes: [{name, dyes}], ruler, run, time, sel} */
    function tank(g, o) {
        g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.ellipse(TANK.x + TANK.w / 2, 660, 260, 14, 0, 0, 6.283); g.fill(); box(g, TANK.x, TANK.y, TANK.w, TANK.h, 16, "rgba(190,225,230,.13)", "rgba(220,245,248,.6)", 3); g.fillStyle = "rgba(150,205,215,.35)"; g.fillRect(TANK.x + 4, 626, TANK.w - 8, 22); g.strokeStyle = "rgba(235,255,255,.7)"; g.lineWidth = 2; g.beginPath(); for (let x = 0; x <= TANK.w - 8; x += 12) g.lineTo(TANK.x + 4 + x, 626 + Math.sin(x * 0.05 + o.time * 2) * 1.4); g.stroke(); box(g, TANK.x - 8, TANK.y - 16, TANK.w + 16, 18, 6, "rgba(200,230,235,.35)", "rgba(230,250,252,.7)");
        const Y = mm => PL.y0 - mm * PL.mm, top = Y(M.PLATE.len); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(PL.x + 5, top + 6, PL.w, 640 - top); const k = g.createLinearGradient(PL.x, 0, PL.x + PL.w, 0); k.addColorStop(0, "#fbfaf4"); k.addColorStop(1, "#e9e6da"); g.fillStyle = k; g.fillRect(PL.x, top, PL.w, 636 - top); g.fillStyle = "rgba(120,160,170,.20)"; g.fillRect(PL.x, Y(o.h), PL.w, 636 - Y(o.h)); g.strokeStyle = "#6a6354"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(PL.x, Y(0)); g.lineTo(PL.x + PL.w, Y(0)); g.stroke(); if (o.h > 0) { g.strokeStyle = "#2b7d70"; g.lineWidth = 2; g.beginPath(); g.moveTo(PL.x, Y(o.h)); g.lineTo(PL.x + PL.w, Y(o.h)); g.stroke(); text(g, `cəbhə ${kit.fmt(o.h, 1)} mm`, PL.x + PL.w - 6, Y(o.h) - 6, 13, "#1f5f55", "right", 800); }
        o.lanes.forEach((l, i) => { const x = laneX(i); if (i === 2) { g.strokeStyle = "rgba(106,99,84,.5)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(x - 30, top + 4); g.lineTo(x - 30, 632); g.stroke(); g.setLineDash([]); } text(g, l.name, x, 621, 13, "#3c372c", "center", 800); l.dyes.forEach((d, j) => { const y = Y(d.rf * o.h), s = 7 + o.h * 0.045; g.globalAlpha = 0.24; g.fillStyle = d.color; g.fillRect(x - 5, y, 10, Math.min(26, Y(0) - y)); for (const [q, a] of [[1.5, 0.22], [1.15, 0.4], [0.75, 0.75]]) { g.globalAlpha = a; g.beginPath(); g.ellipse(x + (o.h < 3 ? (j - 1) * 2 : 0), y, s * 1.35 * q, s * 0.8 * q, 0, 0, 6.283); g.fill(); } g.globalAlpha = 1; }); });
        for (let mm = 0; mm <= 100; mm += 5) { g.strokeStyle = "rgba(235,245,248,.8)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(PL.x - 8, Y(mm)); g.lineTo(PL.x - (mm % 10 ? 14 : 20), Y(mm)); g.stroke(); if (mm % 20 === 0) text(g, String(mm), PL.x - 24, Y(mm) + 5, 13, "#e9f3f5", "right"); }
        if (o.h > 0 && !o.run) { const y = Y(o.ruler); g.strokeStyle = "#c0392b"; g.lineWidth = 1.8; g.setLineDash([7, 4]); g.beginPath(); g.moveTo(PL.x - 20, y); g.lineTo(PL.x + PL.w + 8, y); g.stroke(); g.setLineDash([]); box(g, PL.x + PL.w + 6, y - 17, 62, 34, 8, o.hot ? "#ffd257" : "#e8604c", "#fff"); text(g, kit.fmt(o.ruler, 1), PL.x + PL.w + 37, y + 5, 14, o.hot ? "#3b1408" : "#fff", "center", 800); }
    }
    return {text, box, button, room, page, dent, lampCard, arc, tank};
}
