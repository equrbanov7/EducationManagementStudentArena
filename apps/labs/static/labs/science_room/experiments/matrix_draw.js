// Matris təcrübəsinin rəsmləri: kətan üstündə toxunma xalça (butalar), xətti çevrilmə ilə əyilən tor,
// bazis vektorları, sınaq vektoru və sağda lövhələr. Xalça bir dəfə çəkilir, sonra matrislə çevrilir.
import {apply} from "./matrix_model.js";

export const F = {x: 34, y: 54, w: 768, h: 632}, O = {x: 418, y: 370}, U = 78, B = {x: 832, w: 334};
export const sx = ([x, y]) => [O.x + x * U, O.y - y * U], wx = p => [(p.x - O.x) / U, (O.y - p.y) / U];
export const COL = {i: "#e8402f", j: "#12915a", v: "#22314f", w: "#c77700"};

export function createDraw(kit, stage) {
    const {draw} = kit, TAU = Math.PI * 2; let bg = null, rug = null;
    const small = () => stage.canvas.width / Math.min(window.devicePixelRatio || 1, 2) < 560, fs = n => (small() ? Math.round(n * 1.75) : n), fmt = (v, d) => kit.fmt(Math.abs(v) < 0.5 * 10 ** -(d ?? 2) ? 0 : v, d).replace("-", "−");
    const text = (g, t, x, y, size, color, align = "center", w = 700) => { g.font = draw.font(fs(size), w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
    const lin = (g, x0, y0, x1, y1, c) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((v, i) => q.addColorStop(i / (c.length - 1), v)); return q; };
    const layer = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

    /** Buta: Azərbaycan xalçasının damcı naxışı. */
    function buta(b, x, y, s, a, c1, c2) { b.save(); b.translate(x, y); b.rotate(a); b.scale(s, s); for (const [k, c] of [[1, c1], [0.72, c2], [0.42, c1]]) { b.save(); b.translate(0, 4 * (1 - k)); b.scale(k, k); b.fillStyle = c; b.beginPath(); b.moveTo(6, -27); b.bezierCurveTo(-6, -27, -20, -6, -18, 9); b.bezierCurveTo(-16, 24, 14, 26, 17, 8); b.bezierCurveTo(19, -7, 2, -12, 6, -27); b.fill(); b.restore(); } b.restore(); }
    function weave() {
        rug = layer(1000, 760); const b = rug.getContext("2d"), W = 1000, H = 760, navy = "#223a68", ivory = "#f3e6c8", clay = "#b8543a", ochre = "#d9a441"; b.fillStyle = clay; b.fillRect(0, 0, W, H); b.fillStyle = ivory; b.fillRect(22, 22, W - 44, H - 44); b.fillStyle = navy; b.fillRect(34, 34, W - 68, H - 68);
        for (let i = 0; i < 31; i++) for (const y of [54, H - 54]) { b.fillStyle = i % 2 ? ochre : clay; b.beginPath(); const x = 50 + i * 30; b.moveTo(x, y - 14); b.lineTo(x + 14, y); b.lineTo(x, y + 14); b.lineTo(x - 14, y); b.fill(); } for (let i = 1; i < 22; i++) for (const x of [54, W - 54]) { b.fillStyle = i % 2 ? clay : ochre; const y = 54 + i * 30; b.beginPath(); b.moveTo(x, y - 14); b.lineTo(x + 14, y); b.lineTo(x, y + 14); b.lineTo(x - 14, y); b.fill(); }
        b.fillStyle = ivory; b.fillRect(74, 74, W - 148, H - 148); b.fillStyle = "#2c4a80"; b.fillRect(82, 82, W - 164, H - 164);
        for (let r = 0; r < 6; r++) for (let c = 0; c < 9; c++) { const x = 128 + c * 93, y = 136 + r * 98; if (Math.hypot((x - 500) / 250, (y - 380) / 190) < 1) continue; buta(b, x, y, 0.95, (r + c) % 2 ? 0.25 : -0.25, r % 2 ? ochre : ivory, r % 2 ? navy : clay); }
        for (const [k, c] of [[1, ivory], [0.93, clay], [0.72, ochre], [0.66, navy], [0.36, ivory], [0.28, clay]]) { b.fillStyle = c; b.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU, q = k * (1 + 0.07 * Math.cos(a * 12)); b.lineTo(500 + Math.cos(a) * 235 * q, 380 + Math.sin(a) * 175 * q); } b.fill(); } for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; buta(b, 500 + Math.cos(a) * 192, 380 + Math.sin(a) * 143, 0.62, a + Math.PI / 2, ivory, navy); }
        // düz və tərs üzü ayıran işarə: «Q» formalı quş (güzgü əksi dərhal görünür)
        b.fillStyle = navy; b.beginPath(); b.ellipse(495, 384, 40, 24, -0.2, 0, TAU); b.fill(); b.beginPath(); b.arc(540, 356, 14, 0, TAU); b.fill(); b.beginPath(); b.moveTo(552, 352); b.lineTo(572, 358); b.lineTo(552, 363); b.fill(); b.beginPath(); b.moveTo(464, 378); b.lineTo(424, 356); b.lineTo(432, 398); b.fill(); b.fillStyle = ochre; b.beginPath(); b.arc(543, 353, 3.4, 0, TAU); b.fill();
        b.strokeStyle = "rgba(255,255,255,.07)"; b.lineWidth = 1; for (let y = 0; y < H; y += 5) { b.beginPath(); b.moveTo(0, y); b.lineTo(W, y); b.stroke(); } b.strokeStyle = "rgba(0,0,0,.08)"; for (let x = 0; x < W; x += 5) { b.beginPath(); b.moveTo(x, 0); b.lineTo(x, H); b.stroke(); }
    }
    function room(g, W, H) {
        if (!bg) {
            bg = layer(W, H); const b = bg.getContext("2d"); b.fillStyle = lin(b, 0, 0, W, H, ["#5b3f2c", "#4a3222", "#35231a"]); b.fillRect(0, 0, W, H); b.strokeStyle = "rgba(255,220,170,.05)"; b.lineWidth = 2; for (let i = 0; i < 40; i++) { b.beginPath(); b.moveTo(0, i * 19); b.bezierCurveTo(400, i * 19 + 12, 800, i * 19 - 12, W, i * 19 + 5); b.stroke(); }
            b.fillStyle = "rgba(0,0,0,.4)"; draw.roundRect(b, F.x - 6, F.y - 2, F.w + 18, F.h + 16, 10); b.fill(); b.fillStyle = lin(b, F.x, F.y, F.x, F.y + F.h, ["#c79a63", "#8f6234", "#b88850"]); draw.roundRect(b, F.x - 12, F.y - 12, F.w + 24, F.h + 24, 10); b.fill();
            b.fillStyle = lin(b, F.x, F.y, F.x + F.w, F.y + F.h, ["#f7f2e6", "#ece3d0"]); b.fillRect(F.x, F.y, F.w, F.h); b.save(); b.beginPath(); b.rect(F.x, F.y, F.w, F.h); b.clip(); b.strokeStyle = "rgba(120,95,60,.08)"; b.lineWidth = 1; for (let x = F.x; x < F.x + F.w; x += 4) { b.beginPath(); b.moveTo(x, F.y); b.lineTo(x, F.y + F.h); b.stroke(); }
            b.strokeStyle = "rgba(90,70,45,.24)"; for (let i = -5; i <= 5; i++) { b.beginPath(); b.moveTo(O.x + i * U, F.y); b.lineTo(O.x + i * U, F.y + F.h); b.moveTo(F.x, O.y + i * U); b.lineTo(F.x + F.w, O.y + i * U); b.stroke(); } b.restore();
        }
        g.drawImage(bg, 0, 0);
    }
    const clip = g => { g.beginPath(); g.rect(F.x, F.y, F.w, F.h); g.clip(); };
    function plane(g, A, o) {
        g.save(); clip(g);
        if (o.rug) { if (!rug) weave(); g.save(); g.globalAlpha = o.alpha ?? 0.95; g.translate(O.x, O.y); g.transform(A[0] * U, -A[2] * U, -A[1] * U, A[3] * U, 0, 0); g.drawImage(rug, -2.5, -1.9, 5, 3.8); g.restore(); }
        g.strokeStyle = o.rug ? "rgba(20,45,95,.4)" : "rgba(20,45,95,.5)"; g.lineWidth = 1.5; g.beginPath(); const N = 9; for (let i = -N; i <= N; i++) { const a = sx(apply(A, [i, -N])), b = sx(apply(A, [i, N])), c = sx(apply(A, [-N, i])), d = sx(apply(A, [N, i])); g.moveTo(...a); g.lineTo(...b); g.moveTo(...c); g.lineTo(...d); } g.stroke(); g.restore();
    }
    /** Vahid kvadratın surəti; sahəsi |det A|. */
    function cell(g, A, d) { const p = [[0, 0], [1, 0], [1, 1], [0, 1]].map(v => sx(apply(A, v))); g.save(); clip(g); g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fillStyle = d >= 0 ? "rgba(255,206,84,.62)" : "rgba(120,190,255,.62)"; g.fill(); g.strokeStyle = d >= 0 ? "#8a5a00" : "#134a86"; g.lineWidth = 2.5; g.stroke(); g.restore(); }
    function outline(g, A, color) { g.save(); clip(g); g.beginPath(); [[-2.5, -1.9], [2.5, -1.9], [2.5, 1.9], [-2.5, 1.9]].forEach((v, i) => { const q = sx(apply(A, v)); if (i) g.lineTo(...q); else g.moveTo(...q); }); g.closePath(); g.setLineDash([11, 7]); g.lineWidth = 7; g.strokeStyle = "rgba(255,255,255,.85)"; g.stroke(); g.lineWidth = 3.5; g.strokeStyle = color; g.stroke(); g.restore(); }
    function arrow(g, v, color, name, o = {}) {
        const [x, y] = sx(v), l = Math.hypot(x - O.x, y - O.y), a = Math.atan2(y - O.y, x - O.x); g.save(); clip(g); if (o.dash) g.setLineDash([9, 7]);
        if (l > 3) for (const [w, c] of [[o.w ? o.w + 5 : 11, "rgba(255,255,255,.95)"], [o.w ?? 5.5, color]]) { g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(O.x, O.y); g.lineTo(x - Math.cos(a) * Math.min(14, l), y - Math.sin(a) * Math.min(14, l)); g.stroke(); }
        g.setLineDash([]); if (l > 14) { g.fillStyle = color; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 22 * Math.cos(a - 0.42), y - 22 * Math.sin(a - 0.42)); g.lineTo(x - 22 * Math.cos(a + 0.42), y - 22 * Math.sin(a + 0.42)); g.closePath(); g.stroke(); g.fill(); } else { g.fillStyle = color; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); }
        if (o.grip) { g.fillStyle = "rgba(255,255,255,.9)"; g.strokeStyle = color; g.lineWidth = o.hot ? 5 : 3; g.beginPath(); g.arc(x, y, o.hot ? 15 : 12, 0, TAU); g.fill(); g.stroke(); g.fillStyle = color; g.beginPath(); g.arc(x, y, 4.5, 0, TAU); g.fill(); }
        g.restore(); if (name) { const k = (small() ? 40 : 27), px = Math.max(F.x + 30, Math.min(F.x + F.w - 30, x + (l < 3 ? -k * 1.3 : Math.cos(a) * k))), py = Math.max(F.y + 22, Math.min(F.y + F.h - 22, y + (l < 3 ? k : Math.sin(a) * k))); draw.tag(g, name, px, py, {size: fs(16), color, bg: "rgba(255,255,255,.95)"}); }
    }
    function line(g, u, color, w = 4) { g.save(); clip(g); g.strokeStyle = color; g.lineWidth = w; g.setLineDash([2, 9]); g.lineCap = "round"; g.beginPath(); g.moveTo(O.x - u[0] * 900, O.y + u[1] * 900); g.lineTo(O.x + u[0] * 900, O.y - u[1] * 900); g.stroke(); g.restore(); }
    function pins(g, list, t) { for (const p of list) { const [x, y] = sx(p); g.strokeStyle = `rgba(34,49,79,${0.5 + 0.3 * Math.sin(t * 4)})`; g.lineWidth = 3; g.setLineDash([5, 5]); g.beginPath(); g.arc(x, y, 20, 0, TAU); g.stroke(); g.setLineDash([]); } }

    // ── sağ lövhələr ───────────────────────────────────────────────────────
    function card(g, y, h) { g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, B.x + 4, y + 7, B.w, h, 14); g.fill(); g.fillStyle = "#fbf6ea"; draw.roundRect(g, B.x, y, B.w, h, 14); g.fill(); g.strokeStyle = "#c79a63"; g.lineWidth = 3; g.stroke(); }
    function matrix(g, A, x, y, k, o = {}) { if (small()) { k *= 0.86; y += 12; } const w = 62 * k, h = 46 * k; g.strokeStyle = "#22314f"; g.lineWidth = 3.4 * Math.sqrt(k); g.beginPath(); for (const s of [-1, 1]) { g.moveTo(x + s * (w * 1.3 - 9 * k), y - h * 1.06); g.lineTo(x + s * w * 1.3, y - h * 1.06); g.lineTo(x + s * w * 1.3, y + h * 1.06); g.lineTo(x + s * (w * 1.3 - 9 * k), y + h * 1.06); } g.stroke(); A.forEach((v, i) => { g.font = draw.font((o.d === 2 ? 24 : 30) * k, 800); g.textAlign = "center"; g.fillStyle = o.plain ? "#22314f" : i % 2 ? COL.j : COL.i; g.fillText(o.hide ? "?" : fmt(v, o.d ?? 1), x + (i % 2 ? 1 : -1) * w * 0.63, y + (i < 2 ? -h * 0.5 : h * 0.5) + 11 * k); }); }
    /** Kiçik lövhədə iki kvadrat: əvvəlki və sonrakı sahə. */
    function detCard(g, d, y) { card(g, y, 150); text(g, "det A", B.x + 24, y + fs(28), 16, "#5b4632", "left"); g.font = draw.font(46, 800); g.textAlign = "left"; g.fillStyle = d >= 0 ? "#8a5a00" : "#134a86"; g.fillText(fmt(d, 2), B.x + 24, y + (small() ? 97 : 88)); text(g, Math.abs(d) < 0.02 ? "müstəvi xəttə yığıldı" : d < 0 ? "tərs üzü çevrildi" : `sahə × ${fmt(d, 2)}`, B.x + 24, y + (small() ? 134 : 128), small() ? 13 : 16, "#5b4632", "left"); if (small()) return; const s = Math.min(96, 34 * Math.sqrt(Math.abs(d))); g.strokeStyle = "rgba(90,70,45,.5)"; g.lineWidth = 2; g.setLineDash([4, 4]); g.strokeRect(B.x + 280 - 17, y + 66 - 17, 34, 34); g.setLineDash([]); g.fillStyle = d >= 0 ? "rgba(255,206,84,.75)" : "rgba(120,190,255,.75)"; g.fillRect(B.x + 280 - s / 2, y + 66 - s / 2, s, s); g.strokeStyle = d >= 0 ? "#8a5a00" : "#134a86"; g.strokeRect(B.x + 280 - s / 2, y + 66 - s / 2, s, s); }
    return {room, plane, cell, outline, arrow, line, pins, card, matrix, detCard, text, small, fs, fmt};
}
