// Kinetika təcrübəsinin rəsmləri: vakuum kamerasının pəncərəsi (toqquşan molekullar, xemilüminessensiya işığı),
// toqquşma enerjilərinin payı, özüyazan cihazın kağızı, qaz balonları, termostat və start düyməsi.
export const K = {x: 52, y: 66, w: 500, h: 400}, E = {x: 52, y: 516, w: 500, h: 168}, Q = {x: 652, y: 92, w: 490, h: 296};
export const CYL = {a: 664, b: 792, w: 88, y0: 660, y1: 520}, TH = {x: 918, y0: 660, y1: 512}, GO = {x: 1078, y: 590, r: 50};
export const EMAX = 24;                                            // enerji oxunun sonu, kC/mol

export function createDraw(kit, stage) {
    const {draw, fx} = kit, TAU = Math.PI * 2; let bg = null, glow = null; const spr = {};
    const small = () => stage.canvas.width / Math.min(window.devicePixelRatio || 1, 2) < 560, fs = n => (small() ? Math.round(n * 1.75) : n), fmt = (v, d) => kit.fmt(v, d).replace("-", "−");
    const text = (g, t, x, y, size, color, align = "center", w = 700) => { g.font = draw.font(fs(size), w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
    const lin = (g, x0, y0, x1, y1, c) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((v, i) => q.addColorStop(i / (c.length - 1), v)); return q; };
    const layer = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
    const STEEL = ["#eef2f4", "#b4bfc6", "#dfe5e8", "#7d8a93"];

    function atom(b, x, y, r, c) { const q = b.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); q.addColorStop(0, "#ffffff"); q.addColorStop(0.35, c); q.addColorStop(1, fx.mix(c, "#000000", 0.5)); b.fillStyle = q; b.beginPath(); b.arc(x, y, r, 0, TAU); b.fill(); }
    function sprite(kind) {
        if (spr[kind]) return spr[kind]; const c = layer(64, 64), b = c.getContext("2d"), N = "#5d9bff", O = "#ff6a55";
        if (kind === "NO") { atom(b, 22, 32, 17, N); atom(b, 42, 32, 16, O); } else if (kind === "O₃") { atom(b, 16, 40, 13, "#ffb36b"); atom(b, 48, 40, 13, "#ffb36b"); atom(b, 32, 25, 14, "#ffcf8f"); } else if (kind === "O") atom(b, 32, 32, 17, O); else if (kind === "Cl") atom(b, 32, 32, 24, "#58d68d"); else if (kind === "X") atom(b, 32, 32, 23, "#6fc7d9"); else { atom(b, 23, 32, 16, "#f0cf6a"); atom(b, 43, 32, 15, "#e0a63c"); } return (spr[kind] = c);
    }
    function room(g, W, H) {
        if (!bg) {
            bg = layer(W, H); const b = bg.getContext("2d"); b.fillStyle = lin(b, 0, 0, 0, H, ["#47586a", "#33414f", "#222c36"]); b.fillRect(0, 0, W, H); b.strokeStyle = "rgba(255,255,255,.045)"; b.lineWidth = 2; for (let x = 0; x < W; x += 75) { b.beginPath(); b.moveTo(x, 0); b.lineTo(x, H); b.stroke(); }
            // borular
            for (const [x0, y0, x1, y1] of [[566, 200, 612, 200], [566, 330, 612, 330]]) { b.strokeStyle = "#1c242c"; b.lineWidth = 20; b.beginPath(); b.moveTo(x0, y0 + 4); b.lineTo(x1, y1 + 4); b.stroke(); b.strokeStyle = "#a9b5bd"; b.lineWidth = 14; b.beginPath(); b.moveTo(x0, y0); b.lineTo(x1, y1); b.stroke(); b.strokeStyle = "rgba(255,255,255,.6)"; b.lineWidth = 3; b.beginPath(); b.moveTo(x0, y0 - 3); b.lineTo(x1, y1 - 3); b.stroke(); }
            const body = (x, y, w, h, r) => { b.fillStyle = "rgba(0,0,0,.4)"; draw.roundRect(b, x + 5, y + 9, w, h, r); b.fill(); b.fillStyle = lin(b, x, y, x + w * 0.4, y + h, STEEL); draw.roundRect(b, x, y, w, h, r); b.fill(); b.strokeStyle = "rgba(20,30,38,.55)"; b.lineWidth = 1.5; b.stroke(); };
            body(26, 42, 552, 448, 30); for (let i = 0; i < 10; i++) for (const y of [54, 478]) { b.fillStyle = "#66727b"; b.beginPath(); b.arc(62 + i * 53, y, 5, 0, TAU); b.fill(); b.fillStyle = "#cfd7dc"; b.beginPath(); b.arc(61 + i * 53, y - 1, 2.8, 0, TAU); b.fill(); }
            body(602, 42, 572, 398, 18); b.fillStyle = "#fffaf0"; b.fillRect(618, 58, 540, 366); b.strokeStyle = "rgba(200,90,60,.18)"; b.lineWidth = 1; for (let x = 0; x <= 49; x++) { b.lineWidth = x % 5 ? 0.6 : 1.3; b.beginPath(); b.moveTo(Q.x + x * 10, Q.y); b.lineTo(Q.x + x * 10, Q.y + Q.h); b.stroke(); } for (let y = 0; y <= 29; y++) { b.lineWidth = y % 5 ? 0.6 : 1.3; b.beginPath(); b.moveTo(Q.x, Q.y + Q.h - y * 10); b.lineTo(Q.x + Q.w, Q.y + Q.h - y * 10); b.stroke(); }
            b.strokeStyle = "#4b3a2f"; b.lineWidth = 2; b.beginPath(); b.moveTo(Q.x, Q.y - 6); b.lineTo(Q.x, Q.y + Q.h); b.lineTo(Q.x + Q.w + 6, Q.y + Q.h); b.stroke();
            body(602, 456, 572, 244, 18); body(26, 500, 552, 200, 18); b.fillStyle = "#141c24"; draw.roundRect(b, 38, 510, 528, 180, 10); b.fill();
        }
        g.drawImage(bg, 0, 0);
    }
    function chamber(g, gas, r, T, flash) {
        const k = (T - 200) / 250, c0 = fx.mix("#0c1a38", "#451a10", k), c1 = fx.mix("#050b1a", "#1d0a07", k); g.save(); draw.roundRect(g, K.x, K.y, K.w, K.h, 18); g.clip(); const q = g.createRadialGradient(K.x + K.w / 2, K.y + K.h / 2, 40, K.x + K.w / 2, K.y + K.h / 2, 340); q.addColorStop(0, c0); q.addColorStop(1, c1); g.fillStyle = q; g.fillRect(K.x, K.y, K.w, K.h);
        if (!glow) { glow = layer(128, 128); const b = glow.getContext("2d"), a = b.createRadialGradient(64, 64, 2, 64, 64, 62); a.addColorStop(0, "rgba(255,236,190,1)"); a.addColorStop(0.25, "rgba(255,130,70,.75)"); a.addColorStop(1, "rgba(255,70,30,0)"); b.fillStyle = a; b.fillRect(0, 0, 128, 128); }
        g.globalCompositeOperation = "lighter"; for (const f of flash) { g.globalAlpha = Math.max(0, 1 - f.t); const s = 60 + 110 * f.t; g.drawImage(glow, K.x + f.x - s / 2, K.y + f.y - s / 2, s, s); } g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
        const A = sprite(r.a), B = sprite(r.b), C = sprite("Cl"); for (const p of gas.list) { const a = Math.atan2(p.vy, p.vx) + p.id, im = p.k === "a" ? A : p.k === "b" ? B : C, x = K.x + p.x, y = K.y + p.y, c = Math.cos(a), s = Math.sin(a); g.save(); g.transform(c, s, -s, c, x, y); g.drawImage(im, -12, -12, 24, 24); g.restore(); }
        g.fillStyle = "rgba(255,255,255,.07)"; g.beginPath(); g.moveTo(K.x + 30, K.y); g.lineTo(K.x + 150, K.y); g.lineTo(K.x + 40, K.y + K.h); g.lineTo(K.x - 80, K.y + K.h); g.fill(); g.restore(); g.strokeStyle = "rgba(15,22,30,.75)"; g.lineWidth = 6; draw.roundRect(g, K.x, K.y, K.w, K.h, 18); g.stroke();
    }
    function counter(g, gas, viaCl) { const y = K.y + K.h - 24; draw.tag(g, `${gas.hits} toqquşma`, K.x + 14, y, {align: "left", size: fs(15)}); draw.tag(g, viaCl == null ? `${gas.good} effektiv` : `Cl ilə effektiv: ${viaCl}`, K.x + K.w - 14, y, {align: "right", size: fs(15), bg: "#ffe3d3", color: "#8f2d12"}); }
    /** Toqquşma enerjisinin bölgüsü (20 sütun) və Ea həddi; əyri — nəzəri e^(−E/RT). */
    function energy(g, h, o) {
        const {x, y, w} = E, H = 118, b = y + 140, n = h.length, dE = EMAX / n, RT = 8.314e-3 * o.T, X = v => x + 8 + v / EMAX * (w - 16), tot = Math.max(1, o.total), top = 1 - Math.exp(-dE / RT), Y = f => b - Math.min(1, Math.sqrt(f / top)) * (H - fs(16));
        for (let i = 0; i < n; i++) { const f = h[i] / tot; if (!f) continue; g.fillStyle = (i + 0.5) * dE > o.Ea && !o.hidden ? "#ff8a4d" : "#6fa8dc"; g.fillRect(X(i * dE) + 1, Y(f), X(dE) - X(0) - 2, b - Y(f)); }
        g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); for (let i = 0; i < n; i++) { const v = (i + 0.5) * dE, f = Math.exp(-i * dE / RT) * top; if (i) g.lineTo(X(v), Y(f)); else g.moveTo(X(v), Y(f)); } g.stroke(); g.setLineDash([]); g.strokeStyle = "#93a5b5"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, b); g.lineTo(x + w, b); g.stroke();
        for (const v of small() ? [0, 10, 20] : [0, 4, 8, 12, 16, 20, 24]) text(g, String(v), Math.min(X(v), x + w - 14), b + fs(17) - (small() ? 3 : 0), small() ? 12 : 14, "#c6d3de"); text(g, "enerji, kC/mol", x + w - 6, y + fs(16) + (small() ? 2 : 0), 14, "#c6d3de", "right");
        if (!o.hidden) { g.strokeStyle = "#ffb27f"; g.lineWidth = 3; g.beginPath(); g.moveTo(X(o.Ea), y + 6); g.lineTo(X(o.Ea), b); g.stroke(); text(g, "Ea", X(o.Ea) - 8, y + fs(18), 17, "#ffb27f", "right", 800); }
    }
    function paper(g, q, o) {
        const X = t => Q.x + t / q.tmax * Q.w, Y = c => Q.y + Q.h - c / o.cmax * Q.h, INK = "#4b3a2f"; for (let i = 0; i <= 5; i += small() ? 2.5 : 1) if (!(o.n >= 240 && Math.abs(X(q.tmax * i / 5) - X(o.cur)) < (small() ? 44 : 26))) text(g, fmt(+(q.tmax * i / 5).toPrecision(3)), X(q.tmax * i / 5) - (i === 5 ? 8 : 0), Q.y + Q.h + fs(18), small() ? 12.5 : 14, INK); for (let i = 1; i <= 4; i++) if (!small() || i % 2 === 0) text(g, fmt(+(o.cmax * i / 5).toPrecision(2)), Q.x - 6, Y(o.cmax * i / 5) + 5, small() ? 11 : 14, INK, "right"); text(g, `[${o.b}], 10¹³ sm⁻³`, Q.x + 10, Q.y + (small() ? 14 : 2), 15, INK, "left"); if (!small()) text(g, "vaxt, s", Q.x + Q.w, Q.y + Q.h - 10, 15, INK, "right");
        if (!o.n) { text(g, "Qazları qarışdırın:", Q.x + Q.w / 2, Q.y + 130, 18, "#8a7563"); text(g, "cihaz qatılığı yazacaq", Q.x + Q.w / 2, Q.y + 130 + fs(26), 18, "#8a7563"); return; }
        g.strokeStyle = "#1f56a8"; g.lineWidth = 3; g.lineJoin = "round"; g.beginPath(); for (let i = 0; i <= o.n; i++) { const x = X(q.t[i]), y = Y(q.b[i] * (1 + o.noise[i])); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
        if (o.n < 240) { const x = X(q.t[o.n]), y = Y(q.b[o.n]); g.fillStyle = "#2c3844"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 26, y - 15); g.lineTo(x + 34, y - 6); g.fill(); g.strokeStyle = "#7c8a96"; g.lineWidth = 6; g.beginPath(); g.moveTo(x + 30, y - 11); g.lineTo(Math.min(Q.x + Q.w + 12, x + 170), y - 60); g.stroke(); return; }
        // toxunan
        const tEnd = Math.min(q.tmax, q.c0 / o.slope); g.strokeStyle = "#d1361f"; g.lineWidth = 2.6; g.setLineDash([10, 5]); g.beginPath(); g.moveTo(X(0), Y(q.c0)); g.lineTo(X(tEnd), Y(q.c0 - o.slope * tEnd)); g.stroke(); g.setLineDash([]); const [hx, hy] = o.handle; g.fillStyle = "#fff"; g.strokeStyle = "#d1361f"; g.lineWidth = o.hot === "tan" ? 6 : 4; g.beginPath(); g.arc(hx, hy, 12, 0, TAU); g.fill(); g.stroke(); draw.tag(g, `v₀ = ${fmt(+o.slope.toPrecision(3))}`, Math.min(hx + 20, Q.x + Q.w - fs(90)), Math.max(Q.y + 40, hy - 20), {align: "left", size: fs(15), color: "#a3271d"});
        // kursor
        const cx = X(o.cur), cy = Y(o.cc); g.strokeStyle = "rgba(20,110,80,.75)"; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, Q.y + Q.h); g.lineTo(cx, cy); g.lineTo(Q.x, cy); g.stroke(); g.fillStyle = "#147052"; g.beginPath(); g.arc(cx, cy, 5, 0, TAU); g.fill(); g.beginPath(); g.moveTo(cx, Q.y + Q.h - 4); g.lineTo(cx + 13, Q.y + Q.h + 16); g.lineTo(cx - 13, Q.y + Q.h + 16); g.closePath(); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = o.hot === "cur" ? 3 : 1.5; g.stroke(); const right = cx < Q.x + Q.w - fs(170); draw.tag(g, `${fmt(o.cc / q.c0 * 100, 0)} %, t = ${fmt(+o.cur.toPrecision(3))} s`, cx + (right ? 12 : -12), Math.min(Q.y + Q.h - fs(20), cy + (small() ? 40 : 26)), {align: right ? "left" : "right", size: fs(14), color: "#0f5b42"});
    }
    function cylinder(g, id, name, v, col, hot) {
        const x = CYL[id], w = CYL.w, y = CYL.y0 - (v - 1) / 9 * (CYL.y0 - CYL.y1); g.fillStyle = "rgba(20,30,38,.25)"; draw.roundRect(g, x + 4, 500, w, 182, 22); g.fill(); g.fillStyle = lin(g, x, 0, x + w, 0, [fx.mix(col, "#000000", 0.45), fx.mix(col, "#ffffff", 0.25), col, fx.mix(col, "#000000", 0.5)]); draw.roundRect(g, x, 494, w, 184, 22); g.fill(); g.fillStyle = "#4a555e"; g.fillRect(x + w / 2 - 12, 478, 24, 18); g.fillStyle = "#c23b2a"; draw.roundRect(g, x + w / 2 - 22, 470, 44, 10, 5); g.fill();
        g.fillStyle = "rgba(10,16,22,.75)"; draw.roundRect(g, x + w / 2 - 9, CYL.y1 - 8, 18, CYL.y0 - CYL.y1 + 16, 9); g.fill(); g.fillStyle = "#fff6d8"; draw.roundRect(g, x + w / 2 - 5, y, 10, CYL.y0 - y + 4, 5); g.fill(); g.fillStyle = "#fff"; g.strokeStyle = "#22303c"; g.lineWidth = hot ? 5 : 3; draw.roundRect(g, x + 6, y - 14, w - 12, 28, 9); g.fill(); g.stroke(); g.font = draw.font(small() ? 24 : 16, 800); g.fillStyle = "#16202a"; g.textAlign = "center"; g.fillText(fmt(v, 1), x + w / 2, y + (small() ? 8 : 6)); draw.tag(g, name, x + w / 2, 684, {size: fs(15)});
    }
    function thermostat(g, T, hot) {
        const {x, y0, y1} = TH, y = y0 - (T - 200) / 250 * (y0 - y1); g.fillStyle = "#f7f9fa"; draw.roundRect(g, x - 12, y1 - 18, 24, y0 - y1 + 34, 12); g.fill(); g.strokeStyle = "#7d8a93"; g.lineWidth = 2; g.stroke(); g.fillStyle = "#d8402c"; g.beginPath(); g.arc(x, y0 + 12, 15, 0, TAU); g.fill(); g.fillRect(x - 5, y, 10, y0 - y + 8); g.strokeStyle = "#4b5963"; g.lineWidth = 1.5; for (let i = 0; i <= 5; i++) { const q = y0 - i * (y0 - y1) / 5; g.beginPath(); g.moveTo(x + 13, q); g.lineTo(x + 21, q); g.stroke(); if (!small()) text(g, String(200 + i * 50), x + 26, q + 5, 14, "#26323b", "left"); }
        g.fillStyle = "#fff"; g.strokeStyle = "#a3271d"; g.lineWidth = hot ? 5 : 3; g.beginPath(); g.arc(x, y, 14, 0, TAU); g.fill(); g.stroke(); draw.tag(g, `${fmt(T, 0)} K`, x + (small() ? 0 : -8), 482, {size: fs(15), color: "#a3271d"});
    }
    function start(g, on, hot) { const {x, y, r} = GO; g.fillStyle = "rgba(10,20,28,.35)"; g.beginPath(); g.arc(x + 2, y + 8, r + 8, 0, TAU); g.fill(); g.fillStyle = lin(g, x, y - r, x, y + r, STEEL); g.beginPath(); g.arc(x, y, r + 9, 0, TAU); g.fill(); g.fillStyle = lin(g, x, y - r, x, y + r, on ? ["#5b6670", "#39434b"] : hot ? ["#ffb27a", "#e0592a"] : ["#ff9a5c", "#c8441a"]); g.beginPath(); g.arc(x, y + (on ? 3 : 0), r, 0, TAU); g.fill(); g.fillStyle = "#fff"; if (on) { g.fillRect(x - 14, y - 12, 9, 28); g.fillRect(x + 5, y - 12, 9, 28); } else { g.beginPath(); g.moveTo(x - 13, y - 20); g.lineTo(x + 24, y); g.lineTo(x - 13, y + 20); g.fill(); } draw.tag(g, on ? "yazılır" : "Qarışdır", x, 680, {size: fs(15)}); }
    return {room, chamber, counter, energy, paper, cylinder, thermostat, start, text, small, fmt};
}
