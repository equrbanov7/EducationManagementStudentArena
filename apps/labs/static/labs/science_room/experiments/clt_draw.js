// Mərkəzi limit teoreminin rəsmləri: taxta seçmə maşını — yuxarıda paylanma taxtası (dayaq üstündə tarazlanır),
// ortada düşən kürələr və ortalama sikkəsi, aşağıda ortalamaların histoqramı, sağda intervallar lövhəsi.
import {BINS, normal} from "./clt_model.js";

export const X0 = 70, X1 = 770, PX = (X1 - X0) / 10, TOP = {y: 246, h: 158}, RAIL = 398, HB = {y: 638, h: 184}, CI = {x: 838, y: 112, w: 322, h: 418, n: 21};
export const xOf = v => X0 + v * PX, vOf = x => (x - X0) / PX;

export function createDraw(kit, stage) {
    const {draw, fx} = kit, TAU = Math.PI * 2; let bg = null;
    const small = () => stage.canvas.width / Math.min(window.devicePixelRatio || 1, 2) < 560, fs = n => (small() ? Math.round(n * 1.75) : n), fmt = kit.fmt;
    const text = (g, t, x, y, size, color, align = "center", w = 700) => { g.font = draw.font(fs(size), w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
    const lin = (g, x0, y0, x1, y1, c) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((v, i) => q.addColorStop(i / (c.length - 1), v)); return q; };
    const INK = "#3a2a1b";

    function room(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d");
            b.fillStyle = lin(b, 0, 0, W, H, ["#8fb3ad", "#7ba29c", "#5f8781"]); b.fillRect(0, 0, W, H); b.fillStyle = "rgba(255,255,255,.05)"; for (let x = 0; x < W; x += 60) b.fillRect(x, 0, 30, H);
            const sun = b.createLinearGradient(0, 0, 800, 600); sun.addColorStop(0, "rgba(255,246,214,.4)"); sun.addColorStop(1, "rgba(255,246,214,0)"); b.fillStyle = sun; b.beginPath(); b.moveTo(0, 0); b.lineTo(520, 0); b.lineTo(980, H); b.lineTo(220, H); b.fill();
            const wood = (x, y, w, h, r, c) => { b.fillStyle = "rgba(20,45,40,.32)"; draw.roundRect(b, x + 5, y + 9, w, h, r); b.fill(); b.fillStyle = lin(b, x, y, x, y + h, c); draw.roundRect(b, x, y, w, h, r); b.fill(); b.save(); b.clip(); b.strokeStyle = "rgba(120,72,24,.13)"; b.lineWidth = 1.4; for (let i = 0; i < h / 11; i++) { b.beginPath(); b.moveTo(x, y + i * 11); b.bezierCurveTo(x + w * 0.3, y + i * 11 + 7, x + w * 0.6, y + i * 11 - 6, x + w, y + i * 11 + 4); b.stroke(); } b.restore(); b.strokeStyle = "rgba(90,52,14,.35)"; b.lineWidth = 1.5; b.stroke(); };
            wood(26, 54, 788, 640, 18, ["#e8c896", "#d9b27a", "#c39a60"]); wood(826, 54, 348, 640, 18, ["#e8c896", "#d9b27a", "#c39a60"]);
            const well = (x, y, w, h, c) => { b.fillStyle = "rgba(90,52,14,.5)"; draw.roundRect(b, x - 4, y - 4, w + 8, h + 8, 10); b.fill(); b.fillStyle = lin(b, x, y, x, y + h, c); draw.roundRect(b, x, y, w, h, 7); b.fill(); b.fillStyle = "rgba(60,35,10,.12)"; b.fillRect(x, y, w, 6); };
            well(48, 306, 744, 362, ["#fbf5e8", "#f3ead6"]); well(CI.x, CI.y - 10, CI.w, CI.h + 18, ["#fbf5e8", "#f3ead6"]);
            for (const [x, y] of [[40, 68], [800, 68], [40, 682], [800, 682], [840, 68], [1160, 68], [840, 682], [1160, 682]]) { b.fillStyle = "#8a6a2c"; b.beginPath(); b.arc(x, y, 5, 0, TAU); b.fill(); b.fillStyle = "#f0d48a"; b.beginPath(); b.arc(x - 1, y - 1, 3.4, 0, TAU); b.fill(); }
        }
        g.drawImage(bg, 0, 0);
    }
    function axis(g, y, lo, hi, color) { const step = hi - lo > 6 ? 1 : hi - lo > 2.5 ? 0.5 : hi - lo > 1 ? 0.2 : hi - lo > 0.5 ? 0.1 : 0.05, k = small() ? 2 : 1; g.strokeStyle = color; g.lineWidth = 1.4; for (let i = Math.ceil(lo / step); i * step <= hi + 1e-9; i++) { const x = X0 + (i * step - lo) / (hi - lo) * (X1 - X0); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 6); g.stroke(); if (i % k === 0) text(g, fmt(Math.round(i * step * 100) / 100), x, y + (small() ? 27 : 21), small() ? 12.5 : 14, color); } }

    /** Paylanma taxtası: dayaq ətrafında əyilir; tilt radianla. */
    function board(g, w, piv, tilt, o) {
        const y = TOP.y, px = xOf(piv); g.fillStyle = "rgba(60,35,10,.25)"; g.beginPath(); g.ellipse(px, 300, 40, 5, 0, 0, TAU); g.fill();
        g.save(); g.translate(px, y + 14); g.rotate(tilt); g.translate(-px, -y - 14);
        const bw = (X1 - X0) / BINS; for (let i = 0; i < BINS; i++) { const h = w[i] * TOP.h; if (h < 0.5) continue; const x = X0 + i * bw; g.fillStyle = lin(g, x, 0, x + bw, 0, ["#e98a5e", "#c65a34"]); draw.roundRect(g, x + 1, y - h, bw - 2, h, 3); g.fill(); g.fillStyle = "rgba(255,240,220,.5)"; g.fillRect(x + 3, y - h + 2, 2.5, Math.max(0, h - 4)); }
        g.fillStyle = lin(g, 0, y, 0, y + 15, ["#5b6d7a", "#e7eef2", "#8696a1", "#44525c"]); draw.roundRect(g, X0 - 12, y, X1 - X0 + 24, 14, 5); g.fill();
        if (o.hover) { g.strokeStyle = "rgba(58,42,27,.55)"; g.setLineDash([5, 5]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(o.hover.x, y - TOP.h); g.lineTo(o.hover.x, y); g.stroke(); g.setLineDash([]); }
        g.restore();
        g.fillStyle = lin(g, px - 26, 0, px + 26, 0, o.ok ? ["#2f7d5b", "#7fd0a7", "#256349"] : ["#25507a", "#6fa3d2", "#1d3f61"]); g.beginPath(); g.moveTo(px, y + 14); g.lineTo(px + 27, 300); g.lineTo(px - 27, 300); g.closePath(); g.fill(); g.strokeStyle = o.active ? "#fff6d8" : "rgba(20,30,40,.6)"; g.lineWidth = o.active ? 3 : 1.5; g.stroke();
        draw.tag(g, o.ok ? `μ = ${fmt(piv, 2)}` : fmt(piv, 2), px + (px > 680 ? -32 : 32), 282, {align: px > 680 ? "right" : "left", size: fs(14), bg: o.ok ? "#e6fff2" : "#fffaf0"});
    }
    function ball(g, x, y, r) { const q = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); q.addColorStop(0, "#ffd9c4"); q.addColorStop(0.4, "#e27a4c"); q.addColorStop(1, "#a23f1c"); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    function coin(g, x, y, r) { const q = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 1, x, y, r); q.addColorStop(0, "#cfe6fb"); q.addColorStop(0.5, "#4f8fc7"); q.addColorStop(1, "#1f4f7d"); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = "#163a5c"; g.lineWidth = 1.4; g.stroke(); if (r > 9) text(g, "x̄", x, y + 5, small() ? 9 : 14, "#fff"); }
    function rail(g) { g.fillStyle = lin(g, 0, RAIL + 8, 0, RAIL + 15, ["#dfe6ea", "#74828c"]); draw.roundRect(g, X0 - 8, RAIL + 8, X1 - X0 + 16, 7, 3); g.fill(); }

    /** Ortalamaların histoqramı və normal əyri. h: {lo, hi, bins, max, total}, m: {mu, se} */
    function hist(g, h, m, show) {
        const n = h.bins.length, tot = Math.max(30, h.total), bw = (X1 - X0) / n, dv = (h.hi - h.lo) / n, peak = Math.max(h.max / tot / dv, normal(0, 0, m.se)), Y = d => HB.y - d / peak * (HB.h - fs(20)); g.fillStyle = "rgba(58,42,27,.55)"; g.fillRect(X0 - 8, HB.y, X1 - X0 + 16, 2.5);
        if (h.total) { g.fillStyle = "#3f7fb5"; g.beginPath(); for (let i = 0; i < n; i++) if (h.bins[i]) { const y = Y(h.bins[i] / tot / dv); g.rect(X0 + i * bw + 0.7, y, bw - 1.4, HB.y - y); } g.fill(); }
        if (show) { g.save(); g.beginPath(); g.rect(X0, HB.y - HB.h - 6, X1 - X0, HB.h + 6); g.clip(); g.strokeStyle = "#c22f24"; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 260; i++) { const v = h.lo + (h.hi - h.lo) * i / 260, y = Y(normal(v, m.mu, m.se)); if (i) g.lineTo(X0 + (X1 - X0) * i / 260, y); else g.moveTo(X0, y); } g.stroke(); g.restore(); }
    }
    /** İntervallar: son 21 seçmə; μ xəttini tutmayanlar qırmızıdır. */
    function intervals(g, list, mu, o) {
        const span = o.span, X = v => CI.x + CI.w / 2 + (v - mu) / span * (CI.w / 2 - 16), dy = (CI.h - 40) / CI.n; g.save(); g.beginPath(); g.rect(CI.x, CI.y - 8, CI.w, CI.h + 14); g.clip();
        list.forEach((q, i) => { const y = CI.y + CI.h - 16 - i * dy, a = X(q.m - q.h), b = X(q.m + q.h), c = q.ok ? "#2b7f5c" : "#cf2f22"; g.strokeStyle = c; g.lineWidth = i === 0 ? 5 : 3.2; g.globalAlpha = 1 - i / CI.n * 0.45; g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); for (const x of [a, b]) { g.moveTo(x, y - 5); g.lineTo(x, y + 5); } g.stroke(); g.fillStyle = c; g.beginPath(); g.arc(X(q.m), y, 4.6, 0, TAU); g.fill(); }); g.globalAlpha = 1;
        g.strokeStyle = "#1f3b57"; g.lineWidth = 2.4; g.setLineDash([8, 5]); g.beginPath(); g.moveTo(X(mu), CI.y + 24); g.lineTo(X(mu), CI.y + (list.length ? CI.h : 130)); g.stroke(); g.setLineDash([]); g.restore(); text(g, "μ", X(mu), CI.y + 16, 18, "#1f3b57", "center", 800); if (!list.length) { text(g, "Hər seçmə bir", CI.x + CI.w / 2, CI.y + 180, 17, "#6b5a45"); text(g, "interval verir", CI.x + CI.w / 2, CI.y + 180 + fs(24), 17, "#6b5a45"); }
        text(g, `${o.conf} % etibarlılıq intervalı`, CI.x + CI.w / 2, 90, small() ? 13 : 16, INK, "center", 800);
        const y = 566; g.fillStyle = "#1c2f33"; draw.roundRect(g, CI.x, y, CI.w, 108, 10); g.fill(); text(g, o.total ? `${fmt(o.cover * 100, 1)} %` : "— %", CI.x + CI.w / 2, y + 52, small() ? 26 : 40, o.total ? "#ffe2a0" : "#8fa5a5", "center", 800); text(g, small() ? `μ-nü tutub: ${o.hit}/${o.total}` : `interval μ-nü tutub: ${o.hit} / ${o.total}`, CI.x + CI.w / 2, y + 90, 14, "#d6e6e4");
    }
    return {room, axis, board, ball, coin, rail, hist, intervals, text, small, fs, INK};
}
