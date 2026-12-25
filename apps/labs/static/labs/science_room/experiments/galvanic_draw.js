// Qalvanik elementin rəsmləri: işıqlı kimya masası, metal lövhələrin rəfi, iki stəkan, duz körpüsü,
// voltmetr, ventilyator, naqildə elektronlar, məhlulda ionlar.
import {METALS} from "./galvanic_model.js";

export const BX = {L: 330, R: 730}, BK = {w: 210, y0: 336, y1: 592, lv: 384}, SL = {L: 280, R: 780};     // stəkan, lövhənin x-i
export const RACK = {zn: [70, 84], cu: [156, 84], fe: [70, 284], ag: [156, 284], ni: [70, 484], pb: [156, 484]}, ST = {w: 42, h: 136};
export const SW = {x: 412, y: 252}, FAN = {x: 530, y: 252, r: 37}, MT = {x: 412, y: 60, w: 236, h: 126}, REST = {x: 1010, y: 616}, PM = {dx: 88, y: 656, r: 23}, BD = {x: 872, y: 60, w: 306, h: 480};

export function createDraw(kit, stage) {
    const {draw, fx} = kit, TAU = Math.PI * 2; let bg = null;
    const small = () => stage.canvas.width / Math.min(window.devicePixelRatio || 1, 2) < 560, fs = n => (small() ? Math.round(n * 1.75) : n), fmt = (v, d) => kit.fmt(v, d).replace("-", "−");
    const text = (g, t, x, y, size, color, align = "center", w = 700) => { g.font = draw.font(fs(size), w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
    const lin = (g, x0, y0, x1, y1, c) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((v, i) => q.addColorStop(i / (c.length - 1), v)); return q; };
    const conc = c => (c >= 0.1 ? fmt(c, 2) : c >= 0.01 ? fmt(c, 3) : fmt(c, c >= 0.001 ? 4 : 5));

    function room(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d"); b.fillStyle = lin(b, 0, 0, 0, 560, ["#dcebe9", "#c3dad7"]); b.fillRect(0, 0, W, H); b.strokeStyle = "rgba(255,255,255,.6)"; b.lineWidth = 2; for (let y = 40; y < 560; y += 65) for (let x = (y / 65 | 0) % 2 ? -60 : 0; x < W; x += 120) b.strokeRect(x, y - 40, 120, 65);
            b.fillStyle = lin(b, 0, 548, 0, H, ["#f4f1ea", "#d9d2c4", "#b9ae9b"]); b.fillRect(0, 556, W, H - 556); b.fillStyle = "rgba(70,60,45,.25)"; b.fillRect(0, 553, W, 4);
            b.fillStyle = "rgba(40,50,50,.25)"; draw.roundRect(b, 22, 56, 188, 636, 14); b.fill(); b.fillStyle = lin(b, 16, 0, 204, 0, ["#a87a4d", "#d2a778", "#b98a5a"]); draw.roundRect(b, 18, 48, 188, 636, 14); b.fill(); for (const y of [226, 426, 626]) { b.fillStyle = "rgba(70,40,15,.45)"; b.fillRect(28, y - 4, 168, 9); b.fillStyle = "rgba(255,240,215,.5)"; b.fillRect(28, y + 5, 168, 2); }
            b.fillStyle = "rgba(40,50,50,.25)"; draw.roundRect(b, BD.x + 4, BD.y + 7, BD.w, BD.h, 16); b.fill(); b.fillStyle = "#fbfdfc"; draw.roundRect(b, BD.x, BD.y, BD.w, BD.h, 16); b.fill(); b.strokeStyle = "#7fa8a3"; b.lineWidth = 3; b.stroke();
        }
        g.drawImage(bg, 0, 0);
    }
    /** Metal lövhə: y yuxarı kənarıdır; corr — nə qədər yeyilib (0…1), grow — çöküntü. */
    function strip(g, id, x, y, h, o = {}) {
        const m = METALS[id], w = ST.w - 22 * (o.corr || 0); g.save(); g.fillStyle = "rgba(30,40,40,.22)"; g.fillRect(x - ST.w / 2 + 4, y + 5, ST.w, h); const cut = o.corr ? Math.max(0, BK.lv - y) : h; g.fillStyle = lin(g, x - 21, 0, x + 21, 0, [fx.mix(m.color, "#000000", 0.28), fx.mix(m.color, "#ffffff", 0.55), m.color, fx.mix(m.color, "#000000", 0.35)]); draw.roundRect(g, x - ST.w / 2, y, ST.w, cut, 3); g.fill();
        if (o.corr) { g.beginPath(); g.moveTo(x - ST.w / 2, y + cut); for (let i = 0; i <= 14; i++) g.lineTo(x - w / 2 + Math.sin(i * 2.7) * 3 * o.corr, y + cut + 8 + i * (h - cut - 8) / 14); for (let i = 14; i >= 0; i--) g.lineTo(x + w / 2 + Math.sin(i * 3.9) * 3 * o.corr, y + cut + 8 + i * (h - cut - 8) / 14); g.lineTo(x + ST.w / 2, y + cut); g.fill(); }
        if (o.grow) for (let i = 0; i < 46 * o.grow; i++) { const a = Math.sin(i * 12.9) * 43758.5, r = a - Math.floor(a), s = i % 2 ? 1 : -1; g.fillStyle = fx.mix(m.color, i % 3 ? "#ffffff" : "#000000", 0.22); g.beginPath(); g.arc(x + s * (ST.w / 2 + r * 4 * o.grow), BK.lv + 14 + (i * 37 % 150), 3 + 4 * r * o.grow, 0, TAU); g.fill(); }
        if (o.label) { g.font = draw.font(small() ? 25 : 18, 800); g.textAlign = "center"; g.fillStyle = "#14232b"; g.fillText(m.sym, x, y + 44); } if (o.hot) { g.strokeStyle = "#1d6fd8"; g.lineWidth = 3; draw.roundRect(g, x - ST.w / 2 - 4, y - 4, ST.w + 8, h + 8, 6); g.stroke(); } g.restore();
    }
    function hook(g, x, y) { g.strokeStyle = "#5f6b70"; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 10); g.stroke(); }
    function beaker(g, side, e, o) {
        const x = BX[side] - BK.w / 2, {w, y0, y1, lv} = BK; g.fillStyle = "rgba(60,60,50,.25)"; g.beginPath(); g.ellipse(BX[side] + 8, y1 + 3, w / 2 + 8, 14, 0, 0, TAU); g.fill();
        const m = e ? METALS[e.id] : null, k = m ? fx.clamp(1 + Math.log10(e.c) / 4.5, 0.1, 1) : 0, c = m ? m.sol : "#e4f1f6"; g.save(); draw.roundRect(g, x + 5, lv, w - 10, y1 - lv - 5, 20); g.clip(); g.fillStyle = "rgba(225,240,246,.75)"; g.fillRect(x, lv, w, y1 - lv); g.globalAlpha = 0.18 + 0.62 * k; g.fillStyle = lin(g, 0, lv, 0, y1, [fx.mix(c, "#ffffff", 0.25), c, fx.mix(c, "#0a2a40", 0.18)]); g.fillRect(x, lv, w, y1 - lv); g.globalAlpha = 1; g.restore(); g.fillStyle = "rgba(255,255,255,.65)"; g.beginPath(); g.ellipse(BX[side], lv, w / 2 - 6, 7, 0, 0, TAU); g.fill(); o.inside?.();
        g.strokeStyle = "rgba(90,125,135,.75)"; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 6, y0); g.quadraticCurveTo(x + 2, y0 + 2, x + 2, y0 + 16); g.lineTo(x + 2, y1 - 20); g.quadraticCurveTo(x + 2, y1, x + 24, y1); g.lineTo(x + w - 24, y1); g.quadraticCurveTo(x + w - 2, y1, x + w - 2, y1 - 20); g.lineTo(x + w - 2, y0); g.stroke(); g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(x + 12, y0 + 24, 7, y1 - y0 - 60); if (o.hot) { g.strokeStyle = "#1d6fd8"; g.lineWidth = 3; g.setLineDash([8, 6]); draw.roundRect(g, x - 10, y0 - 12, w + 20, y1 - y0 + 24, 18); g.stroke(); g.setLineDash([]); }
        if (!m) { text(g, "metal lövhəni", BX[side], 476, 16, "#45646c"); text(g, "bura salın", BX[side], 476 + fs(20), 16, "#45646c"); }
        else draw.tag(g, o.secret ? "CuSO₄" : m.salt, BX[side] + (side === "L" ? 34 : -34), y1 - 26, {size: fs(15)});
        const t = m ? (o.secret ? "c = ?" : `${conc(e.c)} mol/L`) : "—"; draw.tag(g, t, BX[side], PM.y, {size: small() ? 23 : 17}); if (m && !o.secret) for (const s of [-1, 1]) { const px = BX[side] + s * (PM.dx + (small() ? 14 : 0)); g.fillStyle = "rgba(50,50,40,.25)"; g.beginPath(); g.arc(px + 1, PM.y + 4, PM.r, 0, TAU); g.fill(); g.fillStyle = "#fff"; g.strokeStyle = "#2a6f8f"; g.lineWidth = 3; g.beginPath(); g.arc(px, PM.y, PM.r, 0, TAU); g.fill(); g.stroke(); g.fillStyle = "#1c5672"; g.fillRect(px - 10, PM.y - 2.5, 20, 5); if (s > 0) g.fillRect(px - 2.5, PM.y - 10, 5, 20); }
    }
    const U = {L: 398, R: 662, top: 306, bot: 520};
    function bridgePath(g, x, y) { const w = (U.R - U.L) / 2, h = U.bot - U.top; g.beginPath(); g.moveTo(x - w, y + h); g.lineTo(x - w, y + 26); g.quadraticCurveTo(x - w, y, x - w + 26, y); g.lineTo(x + w - 26, y); g.quadraticCurveTo(x + w, y, x + w, y + 26); g.lineTo(x + w, y + h); }
    function bridge(g, pos, o = {}) {
        g.save(); g.lineJoin = "round"; const on = pos === "on"; if (on) bridgePath(g, (U.L + U.R) / 2, U.top); else { g.translate(pos.x, pos.y); if (!o.held) { g.scale(0.92, 0.36); } bridgePath(g, 0, o.held ? -20 : -110); } for (const [w, c] of [[24, "rgba(80,110,120,.8)"], [18, "#f7eccd"], [6, "rgba(255,255,255,.6)"]]) { g.strokeStyle = c; g.lineWidth = w; g.stroke(); } g.restore();
        if (on) draw.tag(g, "KNO₃", 530, U.top + (small() ? 32 : 26), {size: fs(14)}); else if (!o.held) draw.tag(g, "duz körpüsü (KNO₃)", pos.x, pos.y + (small() ? 62 : 58), {size: small() ? 22 : 16});
        if (on && o.flow) for (let i = 0; i < 8; i++) { const cat = i % 2, k = ((o.t * 0.12 + i / 8) % 1), dir = o.anode === "L" ? 1 : -1, s = cat === (dir > 0 ? 1 : 0) ? k : 1 - k, L0 = U.bot - U.top - 13, L1 = U.R - U.L, d = s * (2 * L0 + L1); const x = d < L0 ? U.L : d < L0 + L1 ? U.L + d - L0 : U.R, y = d < L0 ? U.bot - d : d < L0 + L1 ? U.top : U.top + d - L0 - L1; ion(g, x, y, cat ? "#8e5bd0" : "#2f9e63", cat ? "+" : "−", 8.5); }
    }
    function ion(g, x, y, c, s, r = 10) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1.5; g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x - r * 0.5, y); g.lineTo(x + r * 0.5, y); if (s === "+") { g.moveTo(x, y - r * 0.5); g.lineTo(x, y + r * 0.5); } g.stroke(); }
    /** Anoddan ayrılan və katoda çökən ionlar. */
    function ions(g, side, e, anode, t) { const m = METALS[e.id], x0 = SL[side], s = side === "L" ? 1 : -1; for (let i = 0; i < 6; i++) { const k = (t * 0.28 + i / 6) % 1, q = anode ? k : 1 - k, y = 420 + (i * 61 % 130) + Math.sin(t + i) * 5, x = x0 + s * (i % 3 === 0 && !small() ? -1 : 1) * (22 + q * (i % 3 === 0 ? 22 : 84)); g.globalAlpha = Math.min(1, (anode ? 1 - k : k) * 3); ion(g, x, y, fx.mix(m.color, "#000000", 0.25), "+"); g.globalAlpha = 1; } }
    function wires(g, o) {
        const w = (pts, c) => { for (const [lw, col] of [[8, fx.mix(c, "#000000", 0.4)], [5, c]]) { g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = "round"; g.lineCap = "round"; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); } }, K = "#3a4248", Rr = "#d23a2e";
        w([[SL.L, 292], [SL.L, 124], [MT.x, 124]], K); w([[SL.R, 292], [SL.R, 124], [MT.x + MT.w, 124]], Rr); w([[SL.L, SW.y], [SW.x - 30, SW.y]], K); w([[SW.x + 30, SW.y], [FAN.x - FAN.r, SW.y]], K); w([[FAN.x + FAN.r, SW.y], [SL.R, SW.y]], Rr);
        for (const s of ["L", "R"]) { g.fillStyle = s === "L" ? "#2b3237" : "#b52a20"; draw.roundRect(g, SL[s] - 13, 280, 26, 34, 6); g.fill(); g.fillStyle = "rgba(255,255,255,.3)"; g.fillRect(SL[s] - 8, 284, 4, 26); }
        g.fillStyle = "#e9ecee"; g.strokeStyle = "#69757c"; g.lineWidth = 2.5; draw.roundRect(g, SW.x - 38, SW.y - 23, 76, 46, 10); g.fill(); g.stroke(); g.strokeStyle = o.on ? "#1f9d57" : "#a33a2c"; g.lineWidth = 8; g.beginPath(); g.moveTo(SW.x - 22, SW.y + 5); if (o.on) g.lineTo(SW.x + 22, SW.y + 5); else g.lineTo(SW.x + 14, SW.y - 17); g.stroke(); for (const s of [-22, 22]) { g.fillStyle = "#39434a"; g.beginPath(); g.arc(SW.x + s, SW.y + 5, 6, 0, TAU); g.fill(); }
        // ventilyator
        g.fillStyle = "#f5f8f9"; g.strokeStyle = "#5f6f78"; g.lineWidth = 5; g.beginPath(); g.arc(FAN.x, FAN.y, FAN.r, 0, TAU); g.fill(); g.stroke(); g.save(); g.translate(FAN.x, FAN.y); g.rotate(o.spin); for (let i = 0; i < 3; i++) { g.rotate(TAU / 3); g.fillStyle = "#e2902f"; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-14, -12, -10, -32, 4, -31); g.bezierCurveTo(13, -26, 8, -10, 0, 0); g.fill(); } g.fillStyle = "#33414a"; g.beginPath(); g.arc(0, 0, 6.5, 0, TAU); g.fill(); g.restore();
        if (o.flow) { const d = SL.R - SL.L, n = 15; for (let i = 0; i < n; i++) { const k = (o.t * 0.22 + i / n) % 1, q = o.anode === "L" ? k : 1 - k, len = d + 80, s = q * len, x = s < 40 ? SL.L : s > len - 40 ? SL.R : SL.L + s - 40, y = s < 40 ? 292 - s : s > len - 40 ? SW.y + (s - len + 40) : SW.y; if (Math.abs(x - FAN.x) < FAN.r || Math.abs(x - SW.x) < 20) continue; ion(g, x, y, "#1f6fe0", "−", 8); } }
    }
    function meter(g, V, on, T) {
        const {x, y, w, h} = MT; g.fillStyle = "rgba(40,50,50,.3)"; draw.roundRect(g, x + 4, y + 7, w, h, 16); g.fill(); g.fillStyle = lin(g, x, y, x, y + h, ["#ffcf4d", "#eda91c"]); draw.roundRect(g, x, y, w, h, 16); g.fill(); g.strokeStyle = "#8c6210"; g.lineWidth = 2.5; g.stroke(); g.fillStyle = "#c9d8bd"; draw.roundRect(g, x + 16, y + 14, w - 32, 70, 8); g.fill(); g.strokeStyle = "#5d6b52"; g.stroke(); g.font = draw.font(40, 800); g.textAlign = "center"; g.fillStyle = on ? "#1a2a18" : "#7e8c76"; g.fillText(`${on && V > 0.0005 ? "+" : ""}${fmt(on ? (Math.abs(V) < 0.0005 ? 0 : V) : 0, 3)} V`, x + w / 2, y + 63); text(g, "−", x + 26, y + 112, 20, "#2b3237", "center", 800); text(g, "+", x + w - 26, y + 112, 20, "#a3271d", "center", 800); g.font = draw.font(small() ? 23 : 15, 700); g.fillStyle = "#4a3408"; g.fillText(`${fmt(T, 0)} °C`, x + w / 2, y + 113);
    }
    function board(g, o) {
        const x = BD.x + BD.w / 2, l = BD.x + 22, r = BD.x + BD.w - 22; text(g, small() ? o.title.replace("Elektronlar", "e⁻") : o.title, x, BD.y + 38, small() ? 16 : 18, "#1f4a47", "center", 800); if (!o.k) { o.lines.forEach((t, i) => text(g, t, x, BD.y + 100 + i * fs(27), small() ? 14 : 17, "#47615f")); return; }
        const k = o.k, a = METALS[k.an.id], c = METALS[k.ca.id], e = n => (n > 1 ? `${n}e⁻` : "e⁻"), row = (y, h, t, eq, col) => { g.fillStyle = fx.mix(col, "#ffffff", 0.86); draw.roundRect(g, BD.x + 14, y, BD.w - 28, h, 10); g.fill(); text(g, t, l + 4, y + fs(20) + 4, 15, col, "left"); g.font = draw.font(small() ? 28 : 22, 800); g.fillStyle = "#1b2b30"; g.textAlign = "center"; g.fillText(eq, x, y + h - 18); };
        row(BD.y + 56, 86, `Anod (−): ${o.anode === "L" ? "sol" : "sağ"} stəkan`, `${a.sym} → ${a.ion} + ${e(a.n)}`, "#b8431f"); row(BD.y + 152, 86, `Katod (+): ${o.anode === "L" ? "sağ" : "sol"} stəkan`, `${c.ion} + ${e(c.n)} → ${c.sym}`, "#1f5fae");
        const Y = i => BD.y + 280 + i * (small() ? 50 : 40), put = (i, t, v) => { text(g, t, l, Y(i), 16, "#47615f", "left"); text(g, v, r, Y(i), 17, "#16282c", "right", 800); }; put(0, "e⁻ sayı n", String(k.n)); put(1, "Cərəyan", `${fmt(o.I * 1000, 0)} mA`); put(2, "Anod", `${fmt(-o.ma, 1)} mq`); put(3, "Katod", `+${fmt(o.mc, 1)} mq`); if (!small()) put(4, "Keçən yük", `${fmt(o.q, 0)} Kl`);
    }
    return {room, strip, hook, beaker, bridge, ions, wires, meter, board, text, small, fmt, conc};
}
