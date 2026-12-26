// Rəng əlçatanlığı · rəsm: metro xəritəsi, qrafik, qeydiyyat forması və xəbərdarlıq düymələri. Hər səhnə eyni funksiya ilə
// iki dəfə çəkilir: adi rənglərlə və C(hex) çevirməsi ilə (simulyasiya); aralarında sürüşən pərdə var.
import * as M from "./design_access_model.js";
import {INK, MUTED, PAPER} from "./design_ui.js";

const TAU = Math.PI * 2;
// WEAVE — metro xəttinin naxışı: [addım, ağ hissənin xəttə nisbətən eni, ucu]; DASH — qrafik sırası (4-cü sıra qoşa xətdir). Hamısı fərqlidir.
const METRO = [[[0.03, 0.2], [0.34, 0.2], [0.6, 0.56], [0.97, 0.56]], [[0.03, 0.8], [0.3, 0.8], [0.62, 0.34], [0.97, 0.34]], [[0.19, 0.05], [0.19, 0.62], [0.44, 0.93], [0.94, 0.93]], [[0.8, 0.05], [0.8, 0.7], [0.56, 0.78]], [[0.44, 0.05], [0.44, 0.44], [0.07, 0.95]]];
const DATA = [[30, 42, 38, 55, 60, 72, 86], [70, 64, 68, 58, 48, 44, 36], [16, 26, 45, 40, 53, 50, 61], [50, 46, 30, 27, 20, 22, 12]], DAYS = ["B.e.", "Ç.a.", "Ç.", "C.a.", "C.", "Ş.", "B."];
const WEAVE = [[[16, 12], 0.36, "round"], [[0.1, 13], 0.5, "round"], [[], 0.3, "round"], [[3, 8], 1, "butt"], [[12, 26], 1, "butt"]], DASH = [[18, 11], [0.1, 11], [26, 11, 0.1, 11], []], DEVICE = ["Lift", "Nasos", "Qapı", "Ventilyator"];

export function createScene(ctx, ui) {
    const {stage, kit} = ctx, {draw} = kit, small = ui.small, W = stage.W, H = stage.H, F = small ? 22 : 17;
    const L = small ? {frame: {x: 10, y: 288, w: 580, h: 400}, card: {x: 10, y: 696, w: 580, h: 376}} : {frame: {x: 16, y: 104, w: 812, h: 522}, card: {x: 844, y: 70, w: 340, h: 636}}, w = L.frame.w, h = L.frame.h;
    const paper = g => { g.fillStyle = PAPER; g.fillRect(0, 0, W, H); g.fillStyle = "rgba(120,90,40,.10)"; for (let x = 20; x < W; x += 28) for (let y = 20; y < H; y += 28) g.fillRect(x, y, 2, 2); };
    function sheet(g, r) { g.save(); g.shadowColor = "rgba(60,40,10,.16)"; g.shadowBlur = 14; g.shadowOffsetY = 4; g.fillStyle = "#fffdf8"; draw.roundRect(g, r.x, r.y, r.w, r.h, 16); g.fill(); g.restore(); g.strokeStyle = "rgba(31,42,55,.14)"; g.lineWidth = 1; draw.roundRect(g, r.x, r.y, r.w, r.h, 16); g.stroke(); }
    const text = (g, t, x, y, {size = F, color = INK, align = "left", weight = 650} = {}) => { g.font = ui.font(size, weight); g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(t, x, y + 1); g.textBaseline = "alphabetic"; };
    /** Hər elementin öz forması: dairə, kvadrat, üçbucaq, romb, ulduz. */
    function shape(g, i, x, y, r, fill, line = INK) { g.beginPath(); if (i === 0) g.arc(x, y, r, 0, TAU); else if (i === 1) g.rect(x - r * 0.88, y - r * 0.88, r * 1.76, r * 1.76); else { const n = [3, 4, 10][i - 2], q = i === 2 ? 1.2 : 1.15; for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + k * TAU / n, d = r * (i === 4 && k % 2 ? 0.55 : q); g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } g.closePath(); } g.fillStyle = fill; g.fill(); g.lineWidth = 2.5; g.strokeStyle = line; g.stroke(); }
    function icon(g, i, x, y, r, color) { g.save(); g.strokeStyle = color; g.lineWidth = r * 0.28; g.lineCap = g.lineJoin = "round"; g.translate(x, y); g.scale(r, r); g.lineWidth = 0.24; g.beginPath(); if (i === 0) { g.moveTo(-0.6, 0.05); g.lineTo(-0.15, 0.5); g.lineTo(0.65, -0.5); } if (i === 1) { g.moveTo(0, -0.85); g.lineTo(0.9, 0.7); g.lineTo(-0.9, 0.7); g.closePath(); g.moveTo(0, -0.3); g.lineTo(0, 0.15); g.moveTo(0, 0.43); g.lineTo(0, 0.45); } if (i === 2) { g.moveTo(-0.6, -0.6); g.lineTo(0.6, 0.6); g.moveTo(0.6, -0.6); g.lineTo(-0.6, 0.6); } if (i === 3) { g.arc(0, 0.05, 0.7, -Math.PI * 0.3, Math.PI * 1.3); g.moveTo(0, -0.85); g.lineTo(0, -0.1); } g.stroke(); g.restore(); }
    const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
    const along = (pts, t) => { const d = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])), all = d.reduce((a, b) => a + b, 0); let s = t * all; for (let i = 0; i < d.length; i++) { if (s <= d[i] || i === d.length - 1) { const k = Math.min(1, s / d[i]); return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k]; } s -= d[i]; } return pts[0]; };
    const near = (p, pts) => { let best = Infinity; for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], q = (bx - ax) ** 2 + (by - ay) ** 2, t = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / q)); best = Math.min(best, Math.hypot(p.x - ax - t * (bx - ax), p.y - ay - t * (by - ay))); } return best; };
    const box = (p, r, pad = 0) => p.x > r.x - pad && p.x < r.x + r.w + pad && p.y > r.y - pad && p.y < r.y + r.h + pad;

    // ── yerləşmə ──
    /** Açıqlama (legend) xanaları: geniş ekranda bir cərgə, telefonda iki. */
    const legend = (n, i) => { const cols = small ? (n > 4 ? 3 : 2) : n, r = Math.floor(i / cols), cw = (w - 32) / cols; return {x: 16 + (i % cols) * cw, y: h - (small ? 80 : 44) + r * 38, w: cw, h: 36}; };
    const map = {x: 14, y: small ? 12 : 18, w: w - 28, h: h - (small ? 104 : 80)}, lines = METRO.map(l => l.map(([x, y]) => [map.x + x * map.w, map.y + y * map.h]));
    const plot = small ? {x: 54, y: 24, w: w - 150, h: h - 148} : {x: 60, y: 54, w: w - 170, h: h - 160}, rows = DATA.map(d => d.map((v, i) => [plot.x + i / 6 * plot.w, plot.y + plot.h * (1 - v / 100)]));
    const u = h / 400, fx = small ? 24 : 150, fw = w - fx * 2, form = {ok: {x: fx, y: 78 * u, w: fw, h: 46 * u}, bad: {x: fx, y: 186 * u, w: fw, h: 46 * u}, note: {x: fx, y: 268 * u, w: fw, h: 34 * u}, send: {x: fx, y: 326 * u, w: small ? 240 : 260, h: 52 * u}};
    const tile = i => { const tw = (w - 48) / 2, th = small ? 116 : 170; return {x: 16 + (i % 2) * (tw + 16), y: (small ? 52 : 62) + Math.floor(i / 2) * (th + 14), w: tw, h: th}; };

    const PAINT = {
        metro(g, st, C, t) {
            g.fillStyle = C("#fbf8f1"); g.fillRect(0, 0, w, h); g.fillStyle = C("#d9e8ee"); g.beginPath(); g.moveTo(w, map.y + map.h * 0.62); g.quadraticCurveTo(w * 0.8, map.h * 0.7, w * 0.88, map.h + 20); g.lineTo(w, map.h + 20); g.fill();
            const els = M.SCENES.metro.els, lw = small ? 13 : 14; g.lineCap = g.lineJoin = "round";
            const stroke = (pts, i, e) => { const c = C(M.COLORS[e.color]); poly(g, pts); g.setLineDash([]); g.strokeStyle = c; g.lineWidth = lw; g.stroke(); if (e.cue === "pattern") { const [dash, k, cap] = WEAVE[i]; g.strokeStyle = "#ffffff"; g.lineWidth = lw * k; g.lineCap = cap; g.setLineDash(dash); g.stroke(); g.setLineDash([]); g.lineCap = "round"; } };
            lines.forEach((pts, i) => stroke(pts, i, st[els[i].id]));
            lines.forEach((pts, i) => { const e = st[els[i].id], c = C(M.COLORS[e.color]); for (const q of [0, 0.17, 0.36, 0.55, 0.78, 1]) { const [x, y] = along(pts, q); if (e.cue === "shape") shape(g, i, x, y, small ? 11 : 10, "#ffffff"); else { g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fillStyle = "#ffffff"; g.fill(); g.lineWidth = 2.5; g.strokeStyle = C(INK); g.stroke(); } }
                if (e.cue === "text") for (const q of [0.08, 0.66]) { const [x, y] = along(pts, q); g.beginPath(); g.arc(x, y, small ? 17 : 14, 0, TAU); g.fillStyle = "#ffffff"; g.fill(); g.lineWidth = 3; g.strokeStyle = c; g.stroke(); text(g, els[i].name[0], x, y, {align: "center", weight: 800, size: small ? 22 : 17, color: C(INK)}); }
                const k = (t * 0.05 + i * 0.21) % 2, [tx, ty] = along(pts, k > 1 ? 2 - k : k); g.fillStyle = C(INK); draw.roundRect(g, tx - 9, ty - 6, 18, 12, 4); g.fill(); g.fillStyle = "#ffffff"; g.fillRect(tx - 5, ty - 3, 4, 4); g.fillRect(tx + 1, ty - 3, 4, 4); });
            els.forEach((e, i) => { const r = legend(5, i), y = r.y + 18, s = small ? 40 : 46; stroke([[r.x + 10, y], [r.x + s, y]], i, st[e.id]); if (st[e.id].cue === "shape") shape(g, i, r.x + 10 + (s - 10) / 2, y, 10, "#ffffff"); if (st[e.id].cue === "text") { g.beginPath(); g.arc(r.x + 5 + s / 2, y, 14, 0, TAU); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 2; g.strokeStyle = C(M.COLORS[st[e.id].color]); g.stroke(); text(g, e.name[0], r.x + 5 + s / 2, y, {align: "center", weight: 800, size: small ? 20 : 16, color: C(INK)}); } text(g, e.name, r.x + s + 14, y, {color: C(INK)}); });
        },
        chart(g, st, C, t) {
            g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h); if (!small) text(g, "Kafedə bir həftənin satışı, stəkan (rəqəmlər şərtidir)", plot.x, 28, {weight: 800, color: C(INK)});
            g.lineWidth = 1; for (let i = 0; i <= 4; i++) { const y = plot.y + plot.h * i / 4; g.strokeStyle = C("#d8dee5"); g.beginPath(); g.moveTo(plot.x, y); g.lineTo(plot.x + plot.w, y); g.stroke(); text(g, String(100 - i * 25), plot.x - 10, y, {align: "right", color: C(MUTED), size: small ? 20 : 15}); } DAYS.forEach((d, i) => text(g, d, plot.x + i / 6 * plot.w, plot.y + plot.h + 20, {align: "center", color: C(MUTED), size: small ? 20 : 15}));
            const els = M.SCENES.chart.els; g.lineCap = g.lineJoin = "round"; const stroke = (pts, i, e) => { poly(g, pts); g.lineWidth = 5; g.strokeStyle = C(M.COLORS[e.color]); g.setLineDash(e.cue === "pattern" ? DASH[i] : []); if (e.cue === "pattern" && i === 3) { g.lineWidth = 9; g.stroke(); g.strokeStyle = "#ffffff"; g.lineWidth = 3; } g.stroke(); g.setLineDash([]); };
            rows.forEach((pts, i) => { const e = st[els[i].id], c = C(M.COLORS[e.color]); stroke(pts, i, e); for (const [x, y] of pts) { if (e.cue === "shape") shape(g, i, x, y, small ? 10 : 9, c); else { g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fillStyle = c; g.fill(); } } if (e.cue === "text") text(g, els[i].name, pts[6][0] + 14, pts[6][1], {weight: 800, color: C(INK)}); const k = t * 0.1 % 1, [px, py] = along(pts, k); g.beginPath(); g.arc(px, py, 8, 0, TAU); g.globalAlpha = 0.35; g.fillStyle = c; g.fill(); g.globalAlpha = 1; });
            els.forEach((e, i) => { const r = legend(4, i), y = r.y + 18; stroke([[r.x + 14, y], [r.x + 62, y]], i, st[e.id]); if (st[e.id].cue === "shape") shape(g, i, r.x + 38, y, 9, C(M.COLORS[st[e.id].color])); text(g, e.name, r.x + 78, y, {color: C(INK)}); });
        },
        form(g, st, C, t) {
            g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h); text(g, "Kitabxanaya yazılma", fx, 28 * u, {size: small ? 26 : 22, weight: 800, color: C(INK)});
            const field = (id, i, label, value, words) => { const r = form[id], e = st[id], c = C(M.COLORS[e.color]); text(g, label, r.x, r.y - 16 * u, {color: C(INK)}); g.lineWidth = 4; g.strokeStyle = c; g.setLineDash(e.cue === "pattern" && i ? [12, 8] : []); draw.roundRect(g, r.x, r.y, r.w, r.h, 9); g.stroke(); g.setLineDash([]); if (e.cue === "pattern" && !i) { g.lineWidth = 2; draw.roundRect(g, r.x + 6, r.y + 6, r.w - 12, r.h - 12, 5); g.stroke(); } text(g, value, r.x + 18, r.y + r.h / 2, {weight: 550, color: C(INK)}); if (i && Math.sin(t * 5) > 0) { g.font = ui.font(F, 550); g.fillStyle = C(INK); g.fillRect(r.x + 22 + g.measureText(value).width, r.y + r.h * 0.24, 2, r.h * 0.52); } if (e.cue === "shape") { icon(g, i ? 1 : 0, r.x + r.w - 32, r.y + r.h / 2, small ? 14 : 15, C(INK)); } if (e.cue === "text") text(g, words, r.x, r.y + r.h + 17 * u, {weight: 700, color: C(INK), size: small ? 22 : 16}); };
            field("ok", 0, "Ad", "Aysel", "Düzdür"); field("bad", 1, "Telefon", "050 123", "Nömrədə 3 rəqəm çatmır"); text(g, "Hər iki xana doldurulmalıdır", form.note.x, form.note.y + form.note.h / 2, {color: C(M.COLORS[st.note.color])});
            const b = form.send; g.fillStyle = C(M.COLORS[st.send.color]); draw.roundRect(g, b.x, b.y, b.w, b.h, 12); g.fill(); text(g, "Göndər", b.x + b.w / 2, b.y + b.h / 2, {align: "center", weight: 800, color: "#ffffff"});
        },
        alert: function (g, st, C, t) {
            g.fillStyle = C("#e9edf1"); g.fillRect(0, 0, w, h); text(g, "Binanın idarə paneli", 18, small ? 28 : 32, {size: small ? 24 : 20, weight: 800, color: C(INK)}); const els = M.SCENES.alert.els;
            const hatch = (r, i) => { g.save(); draw.roundRect(g, r.x, r.y, r.w, r.h, 6); g.clip(); g.strokeStyle = "#ffffff"; g.lineWidth = 5; for (let k = -r.h; k < r.w + r.h; k += 16) { g.beginPath(); if (i === 0) { g.moveTo(r.x + k, r.y); g.lineTo(r.x + k, r.y + r.h); } if (i === 1 || i === 2) { g.moveTo(r.x + k, r.y); g.lineTo(r.x + k + r.h, r.y + r.h); } if (i === 2) { g.moveTo(r.x + k + r.h, r.y); g.lineTo(r.x + k, r.y + r.h); } if (i === 3) { g.moveTo(r.x, r.y + k); g.lineTo(r.x + r.w, r.y + k); } g.stroke(); } g.restore(); };
            els.forEach((e, i) => { const r = tile(i), s = st[e.id]; g.fillStyle = "rgba(20,30,40,.25)"; draw.roundRect(g, r.x, r.y + 5, r.w, r.h, 16); g.fill(); g.fillStyle = C(M.COLORS[s.color]); draw.roundRect(g, r.x, r.y, r.w, r.h, 16); g.fill(); if (i === 2) { g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 6); g.lineWidth = 4; g.strokeStyle = "#ffffff"; draw.roundRect(g, r.x + 5, r.y + 5, r.w - 10, r.h - 10, 12); g.stroke(); g.globalAlpha = 1; }
                text(g, DEVICE[i], r.x + 22, r.y + r.h * (s.cue === "text" ? 0.34 : 0.5), {size: small ? 26 : 24, weight: 800, color: "#ffffff"}); if (s.cue === "text") text(g, e.name, r.x + 22, r.y + r.h * 0.68, {size: small ? 23 : 19, color: "#ffffff", weight: 700}); if (s.cue === "shape") icon(g, i, r.x + r.w - 46, r.y + r.h / 2, small ? 24 : 30, "#ffffff"); if (s.cue === "pattern") hatch({x: r.x + r.w - 82, y: r.y + 18, w: 62, h: r.h - 36}, i); });
            els.forEach((e, i) => { const r = legend(4, i), s = st[e.id], q = {x: r.x + 6, y: r.y + 3, w: 44, h: 30}; g.fillStyle = C(M.COLORS[s.color]); draw.roundRect(g, q.x, q.y, q.w, q.h, 7); g.fill(); if (s.cue === "shape") icon(g, i, q.x + 22, q.y + 15, 11, "#ffffff"); if (s.cue === "pattern") hatch(q, i); text(g, e.name, r.x + 62, r.y + 18, {color: C(INK)}); });
        },
    };
    /** Səhnə iki dəfə: pərdədən sola adi, sağa simulyasiya. */
    function split(g, key, st, kind, k, t) {
        const r = L.frame, x = r.x + r.w * k; for (const [from, to, C] of [[r.x, x, c => c], [x, r.x + r.w, c => M.see(c, kind)]]) { if (to - from < 1) continue; g.save(); g.beginPath(); g.rect(from, r.y, to - from, r.h); g.clip(); g.translate(r.x, r.y); PAINT[key](g, st, C, t); g.restore(); }
        g.strokeStyle = "rgba(31,42,55,.45)"; g.lineWidth = 2; g.strokeRect(r.x, r.y, r.w, r.h); g.strokeStyle = "#ffffff"; g.lineWidth = 7; g.beginPath(); g.moveTo(x, r.y); g.lineTo(x, r.y + r.h); g.stroke(); g.strokeStyle = INK; g.lineWidth = 2.5; g.stroke();
    }
    function hit(key, p0) {
        const p = {x: p0.x - L.frame.x, y: p0.y - L.frame.y}, els = M.SCENES[key].els; if (!box(p, {x: 0, y: 0, w, h})) return null;
        if (key === "form") return els.find(e => box(p, form[e.id], 5))?.id || null; const leg = els.findIndex((_, i) => box(p, legend(els.length, i))); if (leg >= 0) return els[leg].id;
        if (key === "alert") return els.find((_, i) => box(p, tile(i)))?.id || null; const d = (key === "metro" ? lines : rows).map(l => near(p, l)), i = d.indexOf(Math.min(...d)); return d[i] < (small ? 30 : 20) ? els[i].id : null;
    }
    /** Seçilmiş elementin nömrə nişanı. */
    function badge(g, key, id, n) {
        const i = M.SCENES[key].els.findIndex(e => e.id === id), r = key === "form" ? form[id] : key === "alert" ? tile(i) : null, pts = key === "metro" ? lines[i] : rows[i], q = r ? [r.x + r.w - 6, r.y + 4] : along(pts, key === "metro" ? 0.27 : 0.25), x = L.frame.x + q[0], y = L.frame.y + q[1], R = small ? 18 : 14;
        g.fillStyle = "#1769a0"; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill(); g.lineWidth = 3; g.strokeStyle = "#ffffff"; g.stroke(); text(g, String(n), x, y, {align: "center", size: small ? 22 : 16, weight: 800, color: "#ffffff"});
    }
    /** Kontrast şkalası 1…21 (loqarifmik), 3 və 4,5 hədləri. */
    function meter(g, x, y, mw, c, need) {
        const X = v => x + Math.log(v) / Math.log(21) * mw; g.fillStyle = "#f3d9d2"; draw.roundRect(g, x, y, mw, 14, 7); g.fill(); g.fillStyle = "#cfe6d8"; draw.roundRect(g, X(need), y, x + mw - X(need), 14, 7); g.fill();
        for (const v of [3, 4.5, 7]) { g.fillStyle = v === need ? INK : "#8d98a5"; g.fillRect(X(v) - 1, y - 4, 2, 22); } for (const [v, s] of [[3, "3"], [4.5, "4,5"], [7, "7"]]) text(g, s, X(v), y + 31, {align: "center", size: 15, weight: v === need ? 800 : 600, color: v === need ? INK : MUTED}); g.fillStyle = c >= need ? "#1d6b45" : "#c2452d"; g.beginPath(); g.arc(X(c), y + 7, 9, 0, TAU); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.stroke();
    }
    /** İşin özü, pərdəsiz və düyməsiz: seçilmiş səhnə adi rənglərlə (w × h koordinatında). */
    const art = (g, key, st) => { g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); PAINT[key](g, st, c => c, 3); g.restore(); };
    return {L, art, paper, sheet, text, split, hit, badge, meter, spot: (key, id) => { const f = L.frame, i = M.SCENES[key].els.findIndex(e => e.id === id), r = key === "form" ? form[id] : key === "alert" ? tile(i) : legend(M.SCENES[key].els.length, i); return {x: f.x + r.x + r.w / 2, y: f.y + r.y + r.h / 2}; }};
}
