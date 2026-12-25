// Naxış · rəsm: emalatxana, dəzgah çərçivəsi, naxışın bütün surətləri (yaddaş kətanına), ilmə toxunuşu, simmetriya oxları,
// şəbəkə pəncərəsi (taxta çubuq + rəngli şüşə) və düyün masası.
import * as M from "./design_ornament_model.js";
import * as S from "./design_ornament_tiles.js";
import {offscreen} from "./design_ui.js";

const TAU = Math.PI * 2;
export const INKS = ["#f1e2c1", "#d9a441", "#cf5a3e", "#7fb0b8", "#6f9a63", "#1d1413"], FIELD = {rosette: "#1f2f4d", frieze: "#6d1f24", wall: "#6d1f24", quiz: "#24403c"};
export const GLASS = {3: "#dd7d33", 4: "#e2ad3b", 5: "#8c9a3a", 6: "#2f8464", 8: "#2b6ea8", 10: "#5c93a8", 12: "#b93a30"};

export function createDraw(ctx, ui, L) {
    const {stage, kit} = ctx, {draw, fx} = kit, small = ui.small, W = stage.W, H = stage.H, C = L.cloth, Q = 2;
    const wall = offscreen(W * Q, H * Q); {
        const g = wall.getContext("2d"); g.scale(Q, Q); const b = g.createLinearGradient(0, 0, W, H); b.addColorStop(0, "#ece1cc"); b.addColorStop(1, "#d6c6a8"); g.fillStyle = b; g.fillRect(0, 0, W, H); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 1500; i++) { g.fillStyle = r() > 0.5 ? "rgba(255,255,255,.12)" : "rgba(120,90,50,.07)"; g.beginPath(); g.ellipse(r() * W, r() * H, 1 + r() * 5, 0.6 + r() * 2, r() * 3, 0, TAU); g.fill(); }
        const p = 15, w = (x, y, ww, hh, v) => { const k = v ? g.createLinearGradient(x, 0, x + ww, 0) : g.createLinearGradient(0, y, 0, y + hh); k.addColorStop(0, "#8d5f38"); k.addColorStop(0.45, "#74492a"); k.addColorStop(1, "#4f301b"); g.fillStyle = k; draw.roundRect(g, x, y, ww, hh, 5); g.fill(); g.strokeStyle = "rgba(255,225,180,.16)"; g.lineWidth = 1; for (let i = 1; i < 4; i++) { g.beginPath(); if (v) { g.moveTo(x + ww * i / 4, y + 8); g.lineTo(x + ww * i / 4 + 1, y + hh - 8); } else { g.moveTo(x + 8, y + hh * i / 4); g.lineTo(x + ww - 8, y + hh * i / 4 + 1); } g.stroke(); } };
        g.fillStyle = "rgba(60,38,14,.25)"; draw.roundRect(g, C.x - p + 5, C.y - p + 9, C.w + 2 * p, C.h + 2 * p, 8); g.fill(); w(C.x - p, C.y - p, p + 2, C.h + 2 * p, true); w(C.x + C.w - 2, C.y - p, p + 2, C.h + 2 * p, true); w(C.x - p, C.y - p, C.w + 2 * p, p + 2); w(C.x - p, C.y + C.h - 2, C.w + 2 * p, p + 2);
    }
    const background = g => g.drawImage(wall, 0, 0, W, H);
    function sheet(g, r) { g.fillStyle = "rgba(60,40,16,.18)"; draw.roundRect(g, r.x + 3, r.y + 5, r.w, r.h, 12); g.fill(); g.fillStyle = "#fdfaf3"; draw.roundRect(g, r.x, r.y, r.w, r.h, 12); g.fill(); g.strokeStyle = "rgba(90,66,32,.22)"; g.lineWidth = 1; g.stroke(); }

    // ── naxış ──
    const trace = (g, pts, close) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
    function paint(g, e, field, mono) { for (const q of M.shape(e)) { const col = mono || INKS[q.c]; if (q.fill) { trace(g, q.pts, true); if (q.fill === 2 && mono) continue; g.fillStyle = q.fill === 2 ? field : col; g.fill(); } else { trace(g, q.pts); g.strokeStyle = col; g.lineWidth = q.w; g.lineCap = "round"; g.lineJoin = "round"; g.stroke(); } } }
    /** Görünən bütün surətlər: əməllər × qəfəsin sürüşmələri. v: {ox, oy, u} — modelin (0,0) nöqtəsi və miqyas. */
    function copies(g, els, ops, lat, v, r, field, {mono} = {}) {
        const x0 = (r.x - v.ox) / v.u - 0.6, x1 = (r.x + r.w - v.ox) / v.u + 0.6, y0 = (r.y - v.oy) / v.u - 0.6, y1 = (r.y + r.h - v.oy) / v.u + 0.6, sh = [];
        if (!lat.length) sh.push([0, 0]); else if (lat.length === 1) for (let i = Math.floor(x0) - 1; i <= x1; i++) sh.push([i, 0]); else { const [a, b] = lat; for (let j = Math.floor(y0 / b[1]) - 1; j <= y1 / b[1]; j++) for (let i = Math.floor(x0 - j * b[0]) - 1; i <= x1 - j * b[0]; i++) sh.push([i * a[0] + j * b[0], j * b[1]]); }
        g.save(); g.translate(v.ox, v.oy); g.scale(v.u, v.u); for (const e of els) for (const O of ops) for (const [sx, sy] of sh) { g.save(); g.transform(O[0], O[1], O[2], O[3], O[4] + sx, O[5] + sy); paint(g, e, field, mono); g.restore(); } g.restore();
    }
    const pat = offscreen(C.w * Q, C.h * Q), knot = offscreen(C.w * Q, C.h * Q), KN = 5, low = offscreen(C.w / KN, C.h / KN);
    const knotTile = offscreen(KN * Q, KN * Q); { const g = knotTile.getContext("2d"), k = KN * Q; g.strokeStyle = "rgba(0,0,0,.34)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(k / 2, k * 0.55); g.lineTo(k, 0); g.moveTo(0, k); g.lineTo(k, k); g.stroke(); g.strokeStyle = "rgba(255,255,255,.2)"; g.beginPath(); g.moveTo(0, k * 0.3); g.lineTo(k / 2, k * 0.85); g.lineTo(k, k * 0.3); g.stroke(); }
    const flood = (g, col) => { g.fillStyle = col; g.fillRect(0, 0, C.w, C.h); const s = g.createRadialGradient(C.w / 2, C.h * 0.4, 40, C.w / 2, C.h / 2, C.w * 0.7); s.addColorStop(0, "rgba(255,255,255,.07)"); s.addColorStop(1, "rgba(0,0,0,.2)"); g.fillStyle = s; g.fillRect(0, 0, C.w, C.h); };
    function begin(col) { const g = pat.getContext("2d"); g.setTransform(Q, 0, 0, Q, 0, 0); flood(g, col); return g; }
    const loc = v => ({ox: v.ox - C.x, oy: v.oy - C.y, u: v.u});
    function renderRosette(els, ops, v, n, mirror, k) {
        const f = FIELD.rosette, g = begin(f), q = loc(v); g.save(); g.translate(q.ox, q.oy); const ring = (r, w, c) => { g.beginPath(); g.arc(0, 0, r * q.u, 0, TAU); g.lineWidth = w; g.strokeStyle = c; g.stroke(); };
        g.fillStyle = "rgba(255,240,210,.045)"; g.beginPath(); g.arc(0, 0, q.u * 0.98, 0, TAU); g.fill(); ring(1.0, 5, INKS[1]); ring(1.035, 1.5, INKS[0]); g.setLineDash([2, 9]); g.lineCap = "round"; ring(0.965, 3, INKS[2]); g.setLineDash([]); g.strokeStyle = "rgba(241,226,193,.1)"; g.lineWidth = 1; for (let i = 0; i < (mirror ? 2 * n : n); i++) { const a = -Math.PI / 2 + i / (mirror ? 2 * n : n) * TAU; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * q.u * 0.95, Math.sin(a) * q.u * 0.95); g.stroke(); }
        if (k > 0) { g.lineJoin = "miter"; for (const [w, c] of [[9, "#0e1626"], [5, INKS[1]], [1.4, INKS[0]]]) { g.strokeStyle = c; g.lineWidth = w; for (const p of M.starLines(n, k, 0.4 * q.u)) { trace(g, p, true); g.stroke(); } } }
        g.restore(); copies(g, els, ops, [], q, {x: 0, y: 0, w: C.w, h: C.h}, f); texture(FIELD.rosette);
    }
    function border(g, x, y, w, h, t) { const band = (d, ww, c) => { g.strokeStyle = c; g.lineWidth = ww; g.strokeRect(x + d, y + d, w - 2 * d, h - 2 * d); }; band(t / 2, t, "#22324f"); band(t - 1.5, 3, INKS[1]); band(2, 4, INKS[1]); const s = t - 8, nx = Math.round((w - t) / (s * 1.35)), ny = Math.round((h - t) / (s * 1.35)), d = (cx, cy, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(cx, cy - s / 2.6); g.lineTo(cx + s / 2.6, cy); g.lineTo(cx, cy + s / 2.6); g.lineTo(cx - s / 2.6, cy); g.fill(); }; for (let i = 0; i <= nx; i++) for (const yy of [y + t / 2, y + h - t / 2]) d(x + t / 2 + (w - t) * i / nx, yy, i % 2 ? INKS[0] : INKS[2]); for (let i = 1; i < ny; i++) for (const xx of [x + t / 2, x + w - t / 2]) d(xx, y + t / 2 + (h - t) * i / ny, i % 2 ? INKS[0] : INKS[2]); }
    function renderWall(els, ops, lat, v, col = FIELD.wall) { const g = begin(col); copies(g, els, ops, lat, loc(v), {x: 0, y: 0, w: C.w, h: C.h}, col); if (!small) border(g, 0, 0, C.w, C.h, 26); else border(g, 0, 0, C.w, C.h, 20); texture(col); }
    /** Haşiyə: üstdə işlək zolaq, altda toxunmuş zolaqların rəfi. */
    function renderFrieze(els, ops, v, strip, shelf, slots, col = FIELD.frieze) {
        const g = begin("#d9ccb2"), one = (r, E, O, vv, c) => { g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); g.fillStyle = c; g.fillRect(r.x, r.y, r.w, r.h); copies(g, E, O, [[1, 0]], vv, r, c); const t = Math.max(3, r.h * 0.035); g.fillStyle = INKS[1]; g.fillRect(r.x, r.y, r.w, t); g.fillRect(r.x, r.y + r.h - t, r.w, t); g.fillStyle = "#22324f"; g.fillRect(r.x, r.y + t, r.w, t); g.fillRect(r.x, r.y + r.h - 2 * t, r.w, t); g.restore(); };
        const s = {x: strip.x - C.x, y: strip.y - C.y, w: strip.w, h: strip.h}; g.strokeStyle = "rgba(120,95,60,.35)"; g.lineWidth = 1; for (let x = 4; x < C.w; x += 7) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, C.h); g.stroke(); } one(s, els, ops, loc(v), col);
        slots?.forEach((q, i) => { const r = {x: q.x - C.x, y: q.y - C.y, w: q.w, h: q.h}, it = shelf[i]; if (it) one(r, it.els, M.FRIEZE[it.ops], {ox: r.x, oy: r.y + r.h / 2, u: r.h / 1.16}, FIELD.frieze); else { g.fillStyle = "rgba(255,250,238,.6)"; g.fillRect(r.x, r.y, r.w, r.h); g.strokeStyle = "rgba(90,66,32,.5)"; g.setLineDash([6, 5]); g.strokeRect(r.x, r.y, r.w, r.h); g.setLineDash([]); } }); texture(col);
    }
    function texture() { const l = low.getContext("2d"); l.imageSmoothingEnabled = true; l.imageSmoothingQuality = "high"; l.drawImage(pat, 0, 0, low.width, low.height); const g = knot.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(low, 0, 0, knot.width, knot.height); g.fillStyle = g.createPattern(knotTile, "repeat"); g.fillRect(0, 0, knot.width, knot.height); }
    /** k: 0 — cizgi, 1 — tam toxunub; arada daraq aşağıdan yuxarı qalxır. */
    function cloth(g, k, clip) { const r = clip || C; g.save(); g.beginPath(); g.rect(C.x, C.y, C.w, C.h); g.clip(); g.drawImage(pat, C.x, C.y, C.w, C.h); if (k > 0) { const h = Math.round(r.h * Math.min(1, k) / KN) * KN, y = r.y + r.h - h; g.save(); g.beginPath(); g.rect(r.x, y, r.w, h); g.clip(); g.drawImage(knot, C.x, C.y, C.w, C.h); g.restore(); if (k < 1) { g.fillStyle = "#3a2415"; g.fillRect(r.x, y - 16, r.w, 12); g.fillStyle = "#c9a26b"; g.fillRect(r.x, y - 20, r.w, 6); g.fillStyle = "#e8d9b8"; for (let x = r.x + 3; x < r.x + r.w; x += 9) g.fillRect(x, y - 8, 2.4, 11); } } g.restore(); }

    // ── simmetriya elementləri (ölçülmüş qrupdan) ──
    function symbol(g, x, y, n, R) { g.fillStyle = "#ffffff"; g.strokeStyle = "#1d1413"; g.lineWidth = 2; g.beginPath(); if (n === 2) { g.ellipse(x, y, R * 0.55, R, 0, 0, TAU); } else { for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i / n * TAU + (n === 4 ? Math.PI / 4 : 0); g.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R); } g.closePath(); } g.fill(); g.stroke(); }
    function axes(g, el, v, r) {
        g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); const line = (m, dash) => { const x = v.ox + m.x * v.u, y = v.oy + m.y * v.u, c = Math.cos(m.a) * 1600, s = Math.sin(m.a) * 1600; for (const [w, col] of [[5, "rgba(20,14,12,.55)"], [2.4, dash ? "#8fe0ea" : "#ffe9a8"]]) { g.setLineDash(dash ? [10, 8] : []); g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.moveTo(x - c, y - s); g.lineTo(x + c, y + s); g.stroke(); } };
        el.glides.forEach(m => line(m, true)); el.mirrors.forEach(m => line(m, false)); g.setLineDash([]); el.centers.forEach(c => symbol(g, v.ox + c.x * v.u, v.oy + c.y * v.u, Math.min(c.n, 12), small ? 13 : 11)); g.restore();
    }

    // ── şəbəkə ──
    const win = offscreen(C.w * Q, C.h * Q); let winKey = "";
    function bars(g, seg, w) { g.lineCap = "round"; g.lineJoin = "round"; for (const [ww, c, dx] of [[w + 3, "rgba(20,8,0,.45)", 1.5], [w, "#4a2a15", 0], [w * 0.42, "#96653a", -w * 0.14]]) { g.strokeStyle = c; g.lineWidth = ww; g.save(); g.translate(dx, dx); for (const p of seg) { trace(g, p, true); g.stroke(); } g.restore(); } }
    function renderWindow(key, theta) {
        if (winKey === key + theta) return; winKey = key + theta; const g = win.getContext("2d"), a = S.TILINGS[key].lat[0], e = fx.clamp((small ? 190 : 235) / Math.hypot(...a), 46, 120); g.setTransform(Q, 0, 0, Q, 0, 0); const sun = g.createRadialGradient(C.w * 0.62, C.h * 0.3, 20, C.w / 2, C.h / 2, C.w * 0.75); sun.addColorStop(0, "#fffdf0"); sun.addColorStop(0.5, "#ffe9b8"); sun.addColorStop(1, "#d9a865"); g.fillStyle = sun; g.fillRect(0, 0, C.w, C.h);
        const tiles = S.cover(key, C.w / e, C.h / e), px = p => p.map(([x, y]) => [C.w / 2 + x * e, C.h / 2 + y * e]), stars = tiles.map(t => px(S.starOf(t, theta))); g.globalAlpha = 0.8; tiles.forEach((t, i) => { const c = GLASS[t.n]; trace(g, px(S.corners(t)), true); g.fillStyle = fx.mix(c, "#fff3cf", 0.68); g.fill(); trace(g, stars[i], true); g.fillStyle = c; g.fill(); }); g.globalAlpha = 1;
        const v = g.createRadialGradient(C.w * 0.6, C.h * 0.35, 60, C.w / 2, C.h / 2, C.w * 0.72); v.addColorStop(0, "rgba(255,250,225,.3)"); v.addColorStop(0.5, "rgba(255,240,200,0)"); v.addColorStop(1, "rgba(60,20,0,.35)"); g.fillStyle = v; g.fillRect(0, 0, C.w, C.h); bars(g, stars, fx.clamp(e * 0.1, 5, 9));
    }
    function shebeke(g, t) { g.save(); g.beginPath(); g.rect(C.x, C.y, C.w, C.h); g.clip(); g.drawImage(win, C.x, C.y, C.w, C.h); const x = C.x + ((t * 45) % (C.w + 500)) - 250, b = g.createLinearGradient(x, 0, x + 200, 90); b.addColorStop(0, "rgba(255,255,240,0)"); b.addColorStop(0.5, "rgba(255,255,240,.2)"); b.addColorStop(1, "rgba(255,255,240,0)"); g.fillStyle = b; g.fillRect(C.x, C.y, C.w, C.h); g.restore(); }
    function piece(g, t, cx, cy, e, theta, {alpha = 1, label = true} = {}) { const p = q => q.map(([x, y]) => [cx + x * e, cy + y * e]); g.save(); g.globalAlpha = alpha; trace(g, p(S.corners(t)), true); g.fillStyle = fx.mix(GLASS[t.n], "#fff3cf", 0.62); g.fill(); trace(g, p(S.starOf(t, theta)), true); g.fillStyle = GLASS[t.n]; g.fill(); bars(g, [p(S.corners(t))], Math.max(2.5, e * 0.06)); g.restore(); if (label) { const d = Math.atan2(t.y, t.x), r = 0.33 * e, x = cx + Math.cos(d) * r, y = cy + Math.sin(d) * r; draw.tag(g, `${kit.fmt(S.angle(t.n), 0)}°`, x, y, {size: small ? 20 : 14}); } }
    function node(g, list, v, theta, t, pop) {
        g.save(); g.beginPath(); g.rect(C.x, C.y, C.w, C.h); g.clip(); g.fillStyle = "#e6d7bb"; g.fillRect(C.x, C.y, C.w, C.h); g.strokeStyle = "rgba(120,90,50,.14)"; g.lineWidth = 1; for (let i = 1; i < 12; i++) { g.beginPath(); g.arc(C.x + C.w / 2, C.y + C.h / 2, i * 40, 0, TAU); g.stroke(); } const cx = C.x + C.w / 2, cy = C.y + C.h / 2, e = small ? 72 : 80, f = S.fan(list, -90);
        if (v.state === "open") { const a0 = (-90 + v.sum) * Math.PI / 180, a1 = 1.5 * Math.PI, R = e * 1.25 + Math.sin(t * 2.5) * 5; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a0, a1); g.closePath(); g.fillStyle = "rgba(194,69,45,.15)"; g.fill(); g.setLineDash([7, 6]); g.strokeStyle = "#a3341e"; g.lineWidth = 2; g.stroke(); g.setLineDash([]); const m = (a0 + a1) / 2; draw.tag(g, list.length ? `qalır ${kit.fmt(v.left, 0)}°` : "Buraya çoxbucaqlı qoyun: 360°", cx + Math.cos(m) * e * (list.length ? 0.8 : 0), cy + Math.sin(m) * e * (list.length ? 0.8 : 0), {size: small ? 21 : 15, color: "#8a2a17"}); }
        f.forEach((q, i) => { const k = i === f.length - 1 ? fx.ease.outBack(Math.min(1, pop)) : 1; g.save(); g.translate(cx, cy); g.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k); g.translate(-cx, -cy); piece(g, q, cx, cy, e, theta); g.restore(); }); if (list.length) { g.fillStyle = "#1d1413"; g.beginPath(); g.arc(cx, cy, 7, 0, TAU); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); } g.restore();
    }
    /** Alət nişanı: ştampın kiçik şəkli və ya karandaş xətti. */
    function icon(g, k, x, y, s, c) { g.save(); g.translate(x, y); g.scale(s, s); if (k === "pen") paint(g, {k: "pen", c, w: 0.11, p: [[-0.4, 0.2], [-0.2, -0.24], [0.02, 0.18], [0.24, -0.2], [0.42, 0.1]]}); else paint(g, {k, x: 0, y: 0, r: 0, s: 0.95, c}, "#33423f"); g.restore(); }
    return {background, sheet, copies, paint, renderRosette, renderWall, renderFrieze, cloth, axes, renderWindow, shebeke, piece, node, icon, pat, trace};
}
