// Kompozisiya və tor — rəsm: kadr və elementlər, dəniz şəkli, köməkçi xətlər, ağırlıq mərkəzi, kadrın altındakı tərəzi.
import * as M from "./design_layout_model.js";
import {ACCENT, INK, MUTED, PAPER, offscreen} from "./design_ui.js";

export const GREEN = "#2f7d5b", RED = "#b8391f", BLUE = "#2b6ca3";
const TAU = Math.PI * 2;

export function createScene(ctx, ui, L) {
    const {kit, stage} = ctx, {draw, fmt} = kit, {mix} = kit.fx, {small} = ui, {F, P} = L, U = F.w / M.W, X = x => F.x + x * U, Y = y => F.y + y * U;
    let wall = null;
    const line = (g, x1, y1, x2, y2, color, w = 1.5, dash = []) => { g.save(); g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore(); };
    function card(g, r, fill) { g.save(); g.shadowColor = "rgba(31,42,55,.28)"; g.shadowBlur = 14; g.shadowOffsetY = 5; g.fillStyle = fill; draw.roundRect(g, r.x, r.y, r.w, r.h, r.r ?? 10); g.fill(); g.restore(); }
    function background(g) {
        wall ??= (() => { const c = offscreen(stage.W, stage.H), q = c.getContext("2d"), k = q.createLinearGradient(0, 0, 0, stage.H); k.addColorStop(0, "#dfe5df"); k.addColorStop(1, "#c5cfc8"); q.fillStyle = k; q.fillRect(0, 0, stage.W, stage.H); q.strokeStyle = "rgba(40,70,60,.09)"; q.lineWidth = 1; for (let x = 0; x < stage.W; x += 20) { q.beginPath(); q.moveTo(x, 0); q.lineTo(x, stage.H); q.stroke(); } for (let y = 0; y < stage.H; y += 20) { q.beginPath(); q.moveTo(0, y); q.lineTo(stage.W, y); q.stroke(); } return c; })();
        g.drawImage(wall, 0, 0, stage.W, stage.H); card(g, P, "#fffdf8");
    }

    // ── kadrın içi (məntiqi vahidlərlə: g artıq U dəfə böyüdülüb) ──
    function fitText(g, text, x, y, w, h, color, align = "left", weight = 800) { let s = h; g.font = draw.font(s, weight); const m = g.measureText(text).width; if (m > w) { s *= w / m; g.font = draw.font(s, weight); } g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(text, align === "center" ? x + w / 2 : x, y); g.textBaseline = "alphabetic"; }
    function photo(g, e) {
        g.save(); g.beginPath(); g.rect(e.x, e.y, e.w, e.h); g.clip(); g.translate(e.x, e.y); g.scale(e.w / 44, e.h / 30);
        const k = g.createLinearGradient(0, 0, 0, 30); k.addColorStop(0, "#5f86a6"); k.addColorStop(0.62, "#e8c9a0"); g.fillStyle = k; g.fillRect(0, 0, 44, 30); g.fillStyle = "#f4e3a8"; g.beginPath(); g.arc(22, 14, 4.4, 0, TAU); g.fill();
        g.fillStyle = "#6c8a78"; g.beginPath(); g.moveTo(0, 22); g.quadraticCurveTo(10, 13, 22, 20); g.quadraticCurveTo(34, 14, 44, 19); g.lineTo(44, 30); g.lineTo(0, 30); g.fill(); g.fillStyle = "#3e5d4f"; g.beginPath(); g.moveTo(0, 27); g.quadraticCurveTo(14, 19, 30, 25); g.quadraticCurveTo(38, 22, 44, 25); g.lineTo(44, 30); g.lineTo(0, 30); g.fill();
        g.globalAlpha = Math.abs(e.tone - 0.6) * 0.9; g.fillStyle = e.tone > 0.6 ? INK : PAPER; g.fillRect(0, 0, 44, 30); g.restore();
    }
    function element(g, e) {
        const col = mix(PAPER, INK, e.tone), mid = e.y + e.h / 2;
        if (e.kind === "photo") return photo(g, e);
        if (e.kind === "circle") { g.fillStyle = mix(PAPER, "#8f2f1c", Math.min(1, e.tone * 1.1)); g.beginPath(); g.ellipse(M.cx(e), mid, e.w / 2, e.h / 2, 0, 0, TAU); g.fill(); return; }
        if (e.kind === "title") return fitText(g, e.text, e.x, mid, e.w, e.h * 0.98, col, e.mid ? "center" : "left");
        if (e.kind === "text") { const n = Math.max(2, Math.round(e.h / 3.6)), s = e.h / n; g.fillStyle = col; for (let i = 0; i < n; i++) g.fillRect(e.x, e.y + i * s + s * 0.2, e.w * (i === n - 1 ? 0.62 : 1 - (i * 7 % 5) * 0.025), s * 0.5); return; }
        if (e.kind === "button") { g.fillStyle = mix(PAPER, ACCENT, Math.min(1, e.tone * 1.2)); g.beginPath(); g.roundRect(e.x, e.y, e.w, e.h, e.h * 0.28); g.fill(); return fitText(g, e.text, e.x + e.w * 0.1, mid + 0.2, e.w * 0.8, e.h * 0.55, e.tone > 0.45 ? "#fff" : INK, "center", 750); }
        if (e.kind === "chip") { g.fillStyle = "#e9e2d0"; g.beginPath(); g.roundRect(e.x, e.y, e.w, e.h, 1.4); g.fill(); return fitText(g, e.text, e.x + 1.2, mid + 0.2, e.w - 2.4, small ? 4.9 : 4.4, INK, "center", 700); }
        g.fillStyle = col; g.fillRect(e.x, e.y, e.w, e.h);
    }
    /** Dəniz şəkli: kadrdan böyükdür və altında sürüşür. */
    function sea(g, pan, t) {
        const {w, h, fx, fy} = M.PHOTO, hz = fy + 2; g.save(); g.translate(pan.x, pan.y);
        let k = g.createLinearGradient(0, 0, 0, hz); k.addColorStop(0, "#6f9dbd"); k.addColorStop(0.7, "#e9d3ae"); k.addColorStop(1, "#f3dcae"); g.fillStyle = k; g.fillRect(0, 0, w, hz + 1);
        g.fillStyle = "rgba(255,255,255,.55)"; for (const [x, y, s] of [[22, 20, 9], [64, 12, 7], [120, 26, 10], [168, 16, 8]]) for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(x + i * s * 0.75, y + Math.sin(i * 2) * 1.2, s, s * 0.26, 0, 0, TAU); g.fill(); }
        g.fillStyle = "#8f9fa0"; g.beginPath(); g.moveTo(132, hz); g.quadraticCurveTo(150, hz - 11, 164, hz - 7); g.quadraticCurveTo(178, hz - 13, w, hz - 9); g.lineTo(w, hz); g.fill();
        k = g.createLinearGradient(0, hz, 0, h); k.addColorStop(0, "#5d93a6"); k.addColorStop(1, "#1f4f66"); g.fillStyle = k; g.fillRect(0, hz, w, h - hz);
        g.lineWidth = 0.35; for (let i = 0; i < 46; i++) { const y = hz + 1.5 + (i / 46) ** 1.5 * (h - hz - 2), x = (i * 41.7) % w, l = 3 + (y - hz) * 0.12; g.strokeStyle = `rgba(235,246,247,${0.18 + (i % 4) * 0.07})`; const q = x + Math.sin(t * 0.8 + i) * 1.2; g.beginPath(); g.moveTo(q, y); g.quadraticCurveTo(q + l / 2, y - 0.6, q + l, y); g.stroke(); }
        const by = hz + Math.sin(t * 1.6) * 0.25; g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 0.4; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(fx - 7 - i, by + 0.6 + i * 0.7); g.lineTo(fx - 16 - i * 4, by + 0.9 + i * 1.1); g.stroke(); }
        g.fillStyle = "#6d2f22"; g.beginPath(); g.moveTo(fx - 7, by - 1); g.lineTo(fx + 8.5, by - 1.4); g.quadraticCurveTo(fx + 6, by + 1.8, fx + 3, by + 1.8); g.lineTo(fx - 5.4, by + 1.8); g.fill(); g.strokeStyle = "#4b3322"; g.lineWidth = 0.5; g.beginPath(); g.moveTo(fx, by - 1); g.lineTo(fx, by - 18); g.stroke();
        g.fillStyle = "#fff8ea"; g.beginPath(); g.moveTo(fx - 0.5, by - 17.5); g.quadraticCurveTo(fx - 6.5, by - 8, fx - 7, by - 2.6); g.lineTo(fx - 0.5, by - 2.6); g.fill(); g.fillStyle = "#d9583c"; g.beginPath(); g.moveTo(fx + 0.5, by - 16.5); g.quadraticCurveTo(fx + 6, by - 9, fx + 8.3, by - 2); g.lineTo(fx + 0.5, by - 2.6); g.fill(); g.restore();
    }
    /** Kadr: yalnız əsərin özü. */
    function frame(g, st, t) {
        g.fillStyle = PAPER; g.fillRect(0, 0, M.W, M.H); g.save(); g.beginPath(); g.rect(0, 0, M.W, M.H); g.clip();
        if (st.scene === "focus") sea(g, st.pan, t); else st.items[st.scene].forEach(e => element(g, e)); g.restore();
    }
    function canvas(g, st, t) { card(g, {...F, r: 3}, PAPER); g.save(); g.translate(F.x, F.y); g.scale(U, U); frame(g, st, t); g.restore(); }
    function picture(st) { const k = 1600 / M.W, c = offscreen(1600, M.H * k), g = c.getContext("2d"); g.scale(k, k); frame(g, st, 0); return c; }

    // ── köməkçi xətlər və ölçmə qatları ──
    function guides(g, kind) {
        if (kind === "none") return; g.save(); g.beginPath(); g.rect(F.x, F.y, F.w, F.h); g.clip(); const col = "rgba(43,108,163,.85)", halo = "rgba(255,255,255,.55)", L2 = (a, b, dash) => { line(g, X(a.x), Y(a.y), X(b.x), Y(b.y), halo, 4); line(g, X(a.x), Y(a.y), X(b.x), Y(b.y), col, 1.8, dash); };
        if (kind === "diag") { const d = M.diagonals(); d.main.forEach(([a, b]) => L2(a, b, [])); d.perp.forEach(([a, b]) => L2(a, b, [7, 6])); }
        else { M.cuts(kind).forEach(c => { L2({x: c * M.W, y: 0}, {x: c * M.W, y: M.H}, []); L2({x: 0, y: c * M.H}, {x: M.W, y: c * M.H}, []); }); M.powerPoints(kind).forEach(p => { g.fillStyle = "#fff"; g.beginPath(); g.arc(X(p.x), Y(p.y), 7, 0, TAU); g.fill(); g.strokeStyle = BLUE; g.lineWidth = 3; g.stroke(); }); }
        g.restore();
    }
    function layers(g, st, sel, bal, rows) {
        const items = st.items[st.scene], k = st.scene;
        if (k === "sym" || k === "asym") line(g, X(60), F.y, X(60), F.y + F.h, "rgba(184,57,31,.6)", 2, [9, 7]);
        if (k === "sym" && sel) { g.save(); g.setLineDash([5, 5]); g.strokeStyle = "rgba(184,57,31,.55)"; g.lineWidth = 2; g.strokeRect(X(M.W - sel.x - sel.w), Y(sel.y), sel.w * U, sel.h * U); g.restore(); }
        if (k === "align" || k === "page") for (const x of M.lines(k === "page" ? items.filter(e => "txb".includes(e.id)) : items)) line(g, X(x), F.y, X(x), F.y + F.h, "rgba(184,57,31,.75)", 2, [3, 5]);
        if (k === "group") items.forEach(a => { const b = items.filter(o => o !== a).sort((p, q) => M.gap(a, p) - M.gap(a, q))[0], near = M.gap(a, b); g.globalAlpha = kit.fx.clamp(1.15 - near / 9, 0.12, 0.9); line(g, X(M.cx(a)), Y(M.cy(a)), X(M.cx(b)), Y(M.cy(b)), a.group === b.group ? GREEN : RED, 5); g.globalAlpha = 1; });
        if (k === "group") { g.save(); g.translate(F.x, F.y); g.scale(U, U); items.forEach(e => element(g, e)); g.restore(); }
        if (sel) { g.strokeStyle = BLUE; g.lineWidth = 2.5; g.strokeRect(X(sel.x) - 3, Y(sel.y) - 3, sel.w * U + 6, sel.h * U + 6); }
        if (k === "sym" || k === "asym" || k === "page") { const x = X(bal.gx), y = Y(bal.gy), r = small ? 13 : 11; g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, r + 3, 0, TAU); g.fill(); g.fillStyle = Math.abs(bal.offset) <= 0.05 ? GREEN : ACCENT; for (const a of [0, Math.PI]) { g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a, a + Math.PI / 2); g.fill(); } g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); }
        if (k === "focus") { const b = M.boat(st.pan), ok = rows[0][0], r = 20 + Math.sin(stage.time * 3) * 2; g.lineWidth = 4; g.strokeStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(X(b.x), Y(b.y), r, 0, TAU); g.stroke(); g.lineWidth = 2.5; g.strokeStyle = ok ? GREEN : ACCENT; g.beginPath(); g.arc(X(b.x), Y(b.y), r, 0, TAU); g.stroke(); }
    }
    /** Kadrın altında tərəzi: hər elementin çəkisi öz üfüqi yerində durur. */
    function scale(g, st, bal, tilt) {
        const items = st.items[st.scene], px = X(60), top = L.beam, size = small ? 22 : 16, half = F.w / 2;
        g.fillStyle = "#4a5a55"; g.beginPath(); g.moveTo(px, top + 3); g.lineTo(px - 22, top + 40); g.lineTo(px + 22, top + 40); g.fill(); g.save(); g.translate(px, top); g.rotate(tilt); g.fillStyle = "#7a5a36"; draw.roundRect(g, -half, -4, F.w, 9, 4); g.fill(); g.fillStyle = "#c99a52"; g.fillRect(-half + 3, -3, F.w - 6, 2.5);
        for (let i = -5; i <= 5; i++) if (i) line(g, i * 10 * U, 5, i * 10 * U, 11, "rgba(60,40,20,.6)", 1.5);
        items.forEach(e => { const s = Math.min(small ? 34 : 38, 4 + Math.sqrt(M.mass(e)) * (small ? 4.4 : 5)), x = (M.cx(e) - 60) * U; g.fillStyle = mix("#c9cfd2", INK, e.tone); draw.roundRect(g, x - s / 2, -4 - s, s, s, 3); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.2; g.stroke(); }); g.restore(); g.fillStyle = "#e9b949"; g.beginPath(); g.arc(px, top, 6, 0, TAU); g.fill();
        const y = top + (small ? 42 : 40); ui.label(g, `Sol moment ${fmt(bal.left, 0)}`, F.x, y, {size}); ui.label(g, `Sağ moment ${fmt(bal.right, 0)}`, F.x + F.w, y, {size, align: "right"});
    }
    /** Baxış istiqaməti: yelkənlinin qabağındakı və arxasındakı yer. */
    function lead(g, st) {
        const b = M.boat(st.pan), y = L.beam - 6, x = X(b.x), size = small ? 22 : 16; g.fillStyle = "#b9c3bd"; draw.roundRect(g, F.x, y - 9, Math.max(4, x - F.x - 3), 18, 5); g.fill(); g.fillStyle = b.x < 60 ? GREEN : ACCENT; draw.roundRect(g, x + 3, y - 9, Math.max(4, F.x + F.w - x - 3), 18, 5); g.fill();
        g.fillStyle = "#fff"; for (let i = 0; i < 3; i++) { const q = x + 24 + i * 16; g.beginPath(); g.moveTo(q, y - 6); g.lineTo(q + 8, y); g.lineTo(q, y + 6); g.fill(); } ui.label(g, `Arxada ${fmt(b.x, 0)} vahid`, F.x, y + 40, {size}); ui.label(g, `Qabaqda ${fmt(M.W - b.x, 0)} vahid`, F.x + F.w, y + 40, {size, align: "right"});
    }
    function checks(g, rows, x, y, w, step) { rows.forEach(([ok, text], i) => { const cy = y + i * step; g.beginPath(); g.arc(x + 11, cy + 9, 10, 0, TAU); g.fillStyle = ok ? GREEN : "#e9e1d0"; g.fill(); if (ok) { g.strokeStyle = "#fff"; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x + 6, cy + 9); g.lineTo(x + 10, cy + 13); g.lineTo(x + 17, cy + 4); g.stroke(); } ui.para(g, text, x + 30, cy + (small ? 17 : 14), w - 30, {size: small ? 22 : 15.5, color: ok ? GREEN : INK, weight: 650, lh: 1.2}); }); }
    return {U, X, Y, background, canvas, picture, guides, layers, scale, lead, checks, MUTED};
}
