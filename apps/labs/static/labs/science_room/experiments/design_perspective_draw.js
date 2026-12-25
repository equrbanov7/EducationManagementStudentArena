// Perspektiva masası — rəsm: kağız, akvarel boyaq, küçə, otaq, bina, qüllə. Hər səth modelin proyeksiyasından keçir.
import * as M from "./design_perspective_model.js";
import {ACCENT, INK, offscreen} from "./design_ui.js";

const SEPIA = "#3d3126", RED = ACCENT, BLUE = "#2f6f9f";
const WALLS = ["#e9cfa3", "#d9a88a", "#c9d2c0", "#e6dcc6", "#c7b0a0", "#d6c08a"];

export function createDraw(ctx, ui) {
    const {kit, stage} = ctx, {mix} = kit.fx, {W, H} = stage, {small} = ui;
    let paper = null;
    function sheet(g) {
        paper ??= (() => { const c = offscreen(W, H), q = c.getContext("2d"), k = q.createLinearGradient(0, 0, 0, H); k.addColorStop(0, "#fbf7ec"); k.addColorStop(1, "#efe6d3"); q.fillStyle = k; q.fillRect(0, 0, W, H); const r = M.rng(5); for (let i = 0; i < 5200; i++) { q.fillStyle = r() > 0.5 ? "rgba(120,90,50,.045)" : "rgba(255,255,255,.35)"; q.fillRect(r() * W, r() * H, 1 + r() * 2, 1); } return c; })();
        g.drawImage(paper, 0, 0);
    }
    function poly(g, c, pts, fill, {stroke = "rgba(61,49,38,.75)", lw = 1.4} = {}) { const p = M.polygon(c, pts); if (!p.length) return; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.lineJoin = "round"; g.stroke(); } }
    const wash = (g, x0, y0, x1, y1, a, b) => { const k = g.createLinearGradient(x0, y0, x1, y1); k.addColorStop(0, a); k.addColorStop(1, b); return k; };
    /** Düzbucaqlı qutu; yalnız kameraya baxan üzlər. col: [üst, A üzü, B üzü]. */
    function box(g, c, a0, a1, b0, b1, y0, y1, col, o) {
        const eye = [M.dot(c.o, c.A), M.dot(c.o, c.B), M.dot(c.o, c.U)].map(v => -v), [ea, eb, ey] = eye;
        if (ey < y0) poly(g, c, [[a0, b0, y0], [a1, b0, y0], [a1, b1, y0], [a0, b1, y0]], mix(col[0], "#000000", 0.35), o);
        if (eb > b1) poly(g, c, [[a0, b1, y0], [a1, b1, y0], [a1, b1, y1], [a0, b1, y1]], col[2], o); if (eb < b0) poly(g, c, [[a0, b0, y0], [a1, b0, y0], [a1, b0, y1], [a0, b0, y1]], col[2], o);
        if (ea < a0) poly(g, c, [[a0, b0, y0], [a0, b1, y0], [a0, b1, y1], [a0, b0, y1]], col[1], o); if (ea > a1) poly(g, c, [[a1, b0, y0], [a1, b1, y0], [a1, b1, y1], [a1, b0, y1]], col[1], o);
        if (ey > y1) poly(g, c, [[a0, b0, y1], [a1, b0, y1], [a1, b1, y1], [a0, b1, y1]], col[0], o);
    }
    const tones = h => [mix(h, "#ffffff", 0.25), h, mix(h, "#4a3a55", 0.22)];

    // ── küçə ──
    function sky(g, hy, bottom) {
        g.fillStyle = wash(g, 0, 90, 0, hy, "#a9cfe0", "#f6ead2"); g.fillRect(0, 0, W, hy); const r = M.rng(11);
        g.fillStyle = "rgba(255,255,255,.55)"; for (let i = 0; i < 5; i++) { const x = r() * W, y = 100 + r() * Math.max(20, hy - 230); for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(x + k * 24 - 60, y + 8 * Math.sin(k * 2.1), 34, 12, 0, 0, 6.3); g.fill(); } }
        g.fillStyle = "rgba(120,140,160,.4)"; g.beginPath(); g.moveTo(0, hy); for (let x = 0; x <= W; x += 24) g.lineTo(x, hy - 14 - 13 * Math.sin(x / 95) - 8 * Math.sin(x / 37 + 1)); g.lineTo(W, hy); g.fill();
        g.fillStyle = wash(g, 0, hy, 0, bottom, "#cfc7a6", "#b9b08c"); g.fillRect(0, hy, W, H - hy);
    }
    function road(g, c) {
        const L = 400, n = -4; poly(g, c, [[-M.FACADE, n, 0], [M.FACADE, n, 0], [M.FACADE, L, 0], [-M.FACADE, L, 0]], "#d8d0bf", {stroke: null}); poly(g, c, [[-M.ROAD, n, 0], [M.ROAD, n, 0], [M.ROAD, L, 0], [-M.ROAD, L, 0]], "#8d8c8b", {lw: 2});
        for (let b = -2; b < 60; b += 3.2) poly(g, c, [[-0.07, b, 0], [0.07, b, 0], [0.07, b + 1.6, 0], [-0.07, b + 1.6, 0]], "#f4efe2", {stroke: null});
        for (let b = 0; b < 40; b += 2) for (const s of [-1, 1]) { const p = M.project(c, [s * M.ROAD, b, 0]), q = M.project(c, [s * M.FACADE, b, 0]); if (p && q) { g.strokeStyle = "rgba(61,49,38,.16)"; g.lineWidth = 1; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); } }
    }
    function building(g, c, o, i) {
        const t = M.ITEMS[o.k], s = Math.sign(o.a), a0 = o.a - t.w / 2, a1 = o.a + t.w / 2, b0 = o.b - t.l / 2, b1 = o.b + t.l / 2, col = WALLS[(i * 7 + (o.k === "tower" ? 2 : 0)) % WALLS.length], T = tones(col);
        const H0 = t.h; if (o.k === "tower") box(g, c, a0 - 0.15, a1 + 0.15, b0 - 0.15, b1 + 0.15, H0, H0 + 0.35, tones("#efe5d0")); const face = s < 0 ? a1 : a0, visible = s < 0 ? -M.dot(c.o, c.A) > a1 : -M.dot(c.o, c.A) < a0; box(g, c, a0, a1, b0, b1, 0, H0, T);
        const F = (b, y, w, h, fill, lw = 1.1) => poly(g, c, [[face, b, y], [face, b + w, y], [face, b + w, y + h], [face, b, y + h]], fill, {lw}), floors = o.k === "tower" ? 4 : 2, fh = H0 / floors;
        if (visible) {
            for (let f = 0; f < floors; f++) for (let k = 0; k < 3; k++) { const b = b0 + 0.7 + k * 2.15; if (f === 0 && k === 1) { F(b, 0, 1.2, 2.1, "#7a4a30"); F(b + 0.12, 1.75, 0.96, 0.28, "#f0dca8"); continue; } F(b, f * fh + fh * 0.36, 1.25, fh * 0.46, "#8fb3c4"); F(b + 0.6, f * fh + fh * 0.36, 0.06, fh * 0.46, "#f7f1e2", 0.6); }
            for (let f = 1; f < floors; f++) F(b0, f * fh, t.l, 0.1, mix(col, "#ffffff", 0.45), 0.8);
        }
        const N = b => (x, y, w, h, fill) => poly(g, c, [[x, b, y], [x + w, b, y], [x + w, b, y + h], [x, b, y + h]], fill, {lw: 1.1}); for (let f = 0; f < floors; f++) for (const x of [a0 + 0.8, a1 - 2]) N(b0)(x, f * fh + fh * 0.36, 1.2, fh * 0.46, "#7fa3b5");
        if (o.k === "house") { const m = (a0 + a1) / 2, top = H0 + 1.5; poly(g, c, [[a0 - 0.2, b0 - 0.2, H0], [a1 + 0.2, b0 - 0.2, H0], [m, b0 - 0.2, top]], mix(col, "#6b3a2a", 0.35)); const e = -M.dot(c.o, c.A) > m ? a1 + 0.2 : a0 - 0.2; poly(g, c, [[e, b0 - 0.2, H0], [e, b1 + 0.2, H0], [m, b1 + 0.2, top], [m, b0 - 0.2, top]], "#a9563c"); }
    }
    const px = (c, a, b, y) => M.project(c, [a, b, y]);
    function shade(g, c, o, r) { const p = [], n = 14; for (let i = 0; i < n; i++) p.push([o.a + r * Math.cos(i / n * 6.283), o.b + r * Math.sin(i / n * 6.283), 0]); poly(g, c, p, "rgba(50,40,30,.25)", {stroke: null}); }
    function tree(g, c, o) { shade(g, c, o, 1); const p = px(c, o.a, o.b, 0), q = px(c, o.a, o.b, 4.2); if (!p || !q) return; const h = p[1] - q[1], r = M.rng(Math.round(o.b * 10) + 3); g.strokeStyle = "#6f4e35"; g.lineWidth = Math.max(1.5, h * 0.045); g.lineCap = "round"; g.beginPath(); g.moveTo(...p); g.lineTo(p[0], p[1] - h * 0.55); g.stroke(); for (let i = 0; i < 16; i++) { const a = r() * 6.28, d = r() * h * 0.2; g.fillStyle = ["#6f8f4e", "#88a55c", "#5b7a45", "#a3b66a"][i % 4]; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(p[0] + d * Math.cos(a) * 1.05, p[1] - h * 0.7 + d * Math.sin(a) * 1.25, h * 0.13, h * 0.11, 0, 0, 6.3); g.fill(); } g.globalAlpha = 1; }
    function lamp(g, c, o) { shade(g, c, o, 0.35); const p = px(c, o.a, o.b, 0), q = px(c, o.a, o.b, 3.8); if (!p || !q) return; const h = p[1] - q[1], s = o.a < 0 ? 1 : -1; g.strokeStyle = "#2c3a40"; g.lineCap = "round"; g.lineWidth = Math.max(1.3, h * 0.022); g.beginPath(); g.moveTo(...p); g.lineTo(p[0], q[1] + h * 0.08); g.quadraticCurveTo(p[0], q[1], p[0] + s * h * 0.12, q[1]); g.stroke(); g.fillStyle = "#f4c95d"; g.beginPath(); g.ellipse(p[0] + s * h * 0.13, q[1] + h * 0.03, h * 0.035, h * 0.045, 0, 0, 6.3); g.fill(); g.lineWidth = 1; g.stroke(); }
    function person(g, c, o, i) { shade(g, c, o, 0.35); const p = px(c, o.a, o.b, 0), q = px(c, o.a, o.b, 1.7); if (!p || !q) return; const h = p[1] - q[1], x = p[0], y = p[1], col = ["#b5472f", "#2f6f9f", "#4f7a57", "#8a5a9e", "#c98b2b"][(i + Math.floor(i / 5)) % 5]; g.lineCap = "round"; g.strokeStyle = "#3a3f4a"; g.lineWidth = h * 0.085; g.beginPath(); g.moveTo(x - h * 0.05, y - h * 0.45); g.lineTo(x - h * 0.08, y - h * 0.03); g.moveTo(x + h * 0.04, y - h * 0.45); g.lineTo(x + h * 0.09, y - h * 0.03); g.stroke(); g.fillStyle = col; g.beginPath(); g.moveTo(x - h * 0.12, y - h * 0.78); g.quadraticCurveTo(x, y - h * 0.86, x + h * 0.12, y - h * 0.78); g.lineTo(x + h * 0.1, y - h * 0.4); g.lineTo(x - h * 0.1, y - h * 0.4); g.closePath(); g.fill(); g.strokeStyle = mix(col, "#000000", 0.2); g.lineWidth = h * 0.05; g.beginPath(); g.moveTo(x - h * 0.12, y - h * 0.76); g.lineTo(x - h * 0.15, y - h * 0.48); g.moveTo(x + h * 0.12, y - h * 0.76); g.lineTo(x + h * 0.15, y - h * 0.48); g.stroke(); g.fillStyle = "#e0b08c"; g.beginPath(); g.arc(x, y - h * 0.925, h * 0.072, 0, 6.3); g.fill(); g.fillStyle = "#3b2a20"; g.beginPath(); g.arc(x, y - h * 0.94, h * 0.074, 3.2, 6.2); g.fill(); }
    // ── otaq ──
    function room(g, c) {
        const {w, l, h} = M.ROOM, a = w / 2; g.fillStyle = "#e5dcc8"; poly(g, c, [[-a, 0, h], [a, 0, h], [a, l, h], [-a, l, h]], "#f7f1e4"); poly(g, c, [[-a, 0, 0], [-a, l, 0], [-a, l, h], [-a, 0, h]], "#d9c7a6"); poly(g, c, [[a, 0, 0], [a, l, 0], [a, l, h], [a, 0, h]], "#c8b48f"); poly(g, c, [[-a, l, 0], [a, l, 0], [a, l, h], [-a, l, h]], "#e7d9bd"); poly(g, c, [[-a, 0, 0], [a, 0, 0], [a, l, 0], [-a, l, 0]], "#c49a6a");
        for (let i = 1; i < 10; i++) { const x = -a + i * w / 10; poly(g, c, [[x, 0, 0], [x + 0.001, 0, 0], [x + 0.001, l, 0], [x, l, 0]], null, {stroke: "rgba(80,45,20,.4)", lw: 1}); } for (let i = 1; i < 11; i++) { const b = i * l / 11; poly(g, c, [[-a, b, 0], [a, b, 0], [a, b + 0.001, 0], [-a, b + 0.001, 0]], null, {stroke: "rgba(80,45,20,.22)", lw: 1}); }
        poly(g, c, [[-0.9, l, 0.9], [0.9, l, 0.9], [0.9, l, 2.3], [-0.9, l, 2.3]], "#b9dcea", {lw: 3, stroke: "#fffaf0"}); poly(g, c, [[-0.02, l, 0.9], [0.02, l, 0.9], [0.02, l, 2.3], [-0.02, l, 2.3]], "#fffaf0", {stroke: null}); poly(g, c, [[-0.9, l, 0], [0.9, l, 0], [1.3, l - 3, 0], [-0.5, l - 3, 0]], "rgba(255,240,190,.35)", {stroke: null});
        poly(g, c, [[-a, 3.4, 0], [-a, 4.4, 0], [-a, 4.4, 2.1], [-a, 3.4, 2.1]], "#8a5a3c"); poly(g, c, [[a, 1.4, 1.2], [a, 2.7, 1.2], [a, 2.7, 2.1], [a, 1.4, 2.1]], "#fffaf0", {lw: 2}); poly(g, c, [[a, 1.55, 1.32], [a, 2.55, 1.32], [a, 2.55, 1.98], [a, 1.55, 1.98]], "#7f9fb0", {lw: 1});
    }
    function furniture(g, c, o) {
        const t = M.ITEMS[o.k], a0 = o.a - t.w / 2, a1 = o.a + t.w / 2, b0 = o.b - t.l / 2, b1 = o.b + t.l / 2, wood = tones("#a8713f"), cloth = tones("#4f7c8c"); poly(g, c, [[a0 - 0.05, b0 - 0.08, 0], [a1 + 0.12, b0 - 0.08, 0], [a1 + 0.12, b1, 0], [a0 - 0.05, b1, 0]], "rgba(50,28,10,.28)", {stroke: null});
        if (o.k === "table" || o.k === "chair") { const e = 0.06, top = o.k === "chair" ? 0.45 : t.h; if (o.k === "chair") box(g, c, a0, a1, b1 - 0.05, b1, 0.45, t.h, wood); for (const [x, z] of [[a0, b1 - e], [a1 - e, b1 - e], [a0, b0], [a1 - e, b0]]) box(g, c, x, x + e, z, z + e, 0, top - 0.05, wood, {lw: 1}); box(g, c, a0, a1, b0, b1, top - 0.05, top, wood); }
        else if (o.k === "bed") { box(g, c, a0, a1, b1, b1 + 0.06, 0, 1, wood); box(g, c, a0, a1, b0, b1, 0, 0.3, wood); box(g, c, a0 + 0.04, a1 - 0.04, b0 + 0.04, b1 - 0.04, 0.3, t.h, tones("#f1ead9")); box(g, c, a0 + 0.2, a1 - 0.2, b1 - 0.55, b1 - 0.15, t.h, t.h + 0.12, tones("#ffffff")); box(g, c, a0 + 0.03, a1 - 0.03, b0 + 0.03, b1 - 0.7, 0.34, t.h + 0.03, tones("#b5583f")); }
        else if (o.k === "sofa") { const l = o.a < 0; box(g, c, a0, a1, b0, b1, 0.08, 0.42, cloth); box(g, c, a0, a1, b1 - 0.18, b1, 0.42, 0.6, cloth); box(g, c, l ? a0 : a1 - 0.22, l ? a0 + 0.22 : a1, b0, b1, 0.42, t.h, cloth); box(g, c, a0, a1, b0, b0 + 0.18, 0.42, 0.6, cloth); }
        else { box(g, c, a0, a1, b0, b1, 0, t.h, wood); const x = -M.dot(c.o, c.A) > a1 ? a1 : a0; for (const b of [b0 + 0.04, o.b + 0.02]) poly(g, c, [[x, b, 0.1], [x, b + t.l / 2 - 0.06, 0.1], [x, b + t.l / 2 - 0.06, t.h - 0.08], [x, b, t.h - 0.08]], "rgba(255,230,190,.18)"); }
    }
    function scene(g, c, kind, list) {
        const order = list.map((o, i) => ({o, i, d: M.toCam(c, [o.a, o.b - (M.isBuilding(o.k) ? M.ITEMS[o.k].l / 2 : 0), 0])[2]})).sort((p, q) => q.d - p.d);
        for (const {o, i} of order) (kind === "room" ? furniture : {tree, lamp, person}[o.k] || building)(g, c, o, i);
    }
    // ── 2 nöqtə: künc bina; 3 nöqtə: qüllələr ──
    function block(g, c, B) {
        const T = tones("#dfc08f"); box(g, c, -0.18, B.a + 0.18, -0.18, B.b + 0.18, B.h, B.h + 0.28, tones("#efe0bf")); box(g, c, 0, B.a, 0, B.b, 0, B.h, T); const fl = 3, fh = B.h / fl, eyeA = -M.dot(c.o, c.A), eyeB = -M.dot(c.o, c.B);
        for (let f = 0; f < fl; f++) { if (eyeB < 0) for (let k = 0; k < 4; k++) { const a = 0.4 + k * (B.a - 0.5) / 4, y = f * fh + fh * 0.3; if (f === 0) archA(g, c, a, 0, 0.95, 1.35); else poly(g, c, [[a, 0, y], [a + 0.75, 0, y], [a + 0.75, 0, y + fh * 0.5], [a, 0, y + fh * 0.5]], "#86a9bb"); } if (eyeA < 0) for (let k = 0; k < 3; k++) { const b = 0.45 + k * (B.b - 0.5) / 3, y = f * fh + fh * 0.3; poly(g, c, [[0, b, y], [0, b + 0.75, y], [0, b + 0.75, y + fh * 0.5], [0, b, y + fh * 0.5]], "#9cc0cf"); } }
    }
    function archA(g, c, a, y, w, h) { const p = [[a, 0, y], [a + w, 0, y]]; for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI; p.push([a + w / 2 + w / 2 * Math.cos(t), 0, y + h - w / 2 + w / 2 * Math.sin(t)]); } poly(g, c, p, "#8a5e42"); }
    function towers(g, c) {
        const down = c.U[2] < 0, t = M.TOWER, all = [[2.9, 2.9, 1.7, 1.7, -2.6, "#c7b0a0"], [0, 3, 1.9, 1.6, -3.2, "#c9d2c0"], [3, 0, 1.7, 1.9, -2.9, "#d9a88a"], [0, 0, t.a, t.b, 0, "#e3cfa6"]];
        if (down) poly(g, c, [[-0.8, -0.8, -t.h], [5.4, -0.8, -t.h], [5.4, 5.4, -t.h], [-0.8, 5.4, -t.h]], "#c9c2ac", {lw: 1}); for (const [a, b, w, l, top, col] of all) { const y0 = -t.h, y1 = top; box(g, c, a, a + w, b, b + l, y0, y1, tones(col), {lw: 1.6}); const n = Math.round((y1 - y0) / 0.62); for (let f = 0; f < n; f++) { const y = y0 + (f + 0.3) * (y1 - y0) / n, h = 0.45 * (y1 - y0) / n; for (let k = 0; k < 3; k++) { const s = w / 3, r = l / 3; poly(g, c, [[a + (k + 0.2) * s, b, y], [a + (k + 0.8) * s, b, y], [a + (k + 0.8) * s, b, y + h], [a + (k + 0.2) * s, b, y + h]], "rgba(70,105,125,.65)", {stroke: null}); poly(g, c, [[a, b + (k + 0.2) * r, y], [a, b + (k + 0.8) * r, y], [a, b + (k + 0.8) * r, y + h], [a, b + (k + 0.2) * r, y + h]], "rgba(110,150,170,.65)", {stroke: null}); } } }
    }
    function ghost(g, c) { const t = M.TOWER, P = (a, b, y) => M.project(c, [a, b, y]), seg = (p, q) => { if (p && q) { g.moveTo(...p); g.lineTo(...q); } }; g.strokeStyle = RED; g.lineWidth = small ? 4 : 3; g.setLineDash([10, 7]); g.beginPath(); for (const y of [0, -t.h]) { seg(P(0, 0, y), P(t.a, 0, y)); seg(P(0, 0, y), P(0, t.b, y)); } seg(P(t.a, 0, 0), P(t.a, t.b, 0)); seg(P(0, t.b, 0), P(t.a, t.b, 0)); for (const [a, b] of [[0, 0], [t.a, 0], [0, t.b]]) seg(P(a, b, 0), P(a, b, -t.h)); g.stroke(); g.setLineDash([]); }
    // ── köməkçi xətlər ──
    function line(g, x1, y1, x2, y2, {color = RED, dash = [7, 6], lw = 1.5, alpha = 0.75} = {}) { g.save(); g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = lw; g.setLineDash(dash); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore(); }
    function horizon(g, y, text) { line(g, 0, y, W, y, {lw: 2, dash: [14, 7], alpha: 0.95}); if (text) kit.draw.tag(g, text, W - 14, y - (small ? 46 : 20), {align: "right", size: small ? 20 : 15, color: "#8c2c18"}); }
    function guides(g, c, o, vps) { const t = o.box || M.ITEMS[o.k], a0 = o.box ? 0 : o.a - t.w / 2, a1 = o.box ? t.a : o.a + t.w / 2, b0 = o.box ? 0 : o.b - t.l / 2, h = t.h; for (const [a, b, y, v] of vps(a0, a1, b0, h)) { const p = M.project(c, [a, b, y]); if (p) line(g, p[0], p[1], v[0], v[1], {alpha: 0.6}); } }
    function poles(g, c, z, sel) { z.forEach((b, i) => { const p = M.project(c, [M.POLE.a, b, 0]), q = M.project(c, [M.POLE.a, b, M.POLE.h]); if (!p || !q) return; const lw = Math.max(3, (p[1] - q[1]) * 0.035); g.strokeStyle = i < 2 ? SEPIA : i === sel ? RED : BLUE; g.lineWidth = lw; g.lineCap = "round"; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); g.fillStyle = "#f4c95d"; g.beginPath(); g.arc(q[0], q[1], lw * 1.1, 0, 6.3); g.fill(); }); }
    return {sheet, sky, road, room, scene, block, towers, ghost, line, horizon, guides, poles, poly, box, tones, INK, SEPIA, RED, BLUE};
}
