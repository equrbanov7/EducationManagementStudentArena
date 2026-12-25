// Rəng laboratoriyası — səhnələrin rəsmi: işıq otağı, boya masası, rəng çarxı, mətn vərəqi, göz aldanışı, palitra cədvəli.
import * as M from "./design_color_model.js";
import {INK, MUTED, inkOn, offscreen} from "./design_ui.js";

export function createDraw(ctx, ui, L) {
    const {kit} = ctx, {draw, fmt} = kit, rr = draw.roundRect, {small} = ui;
    const cache = new Map();
    const once = (key, make) => { if (!cache.has(key)) { if (cache.size > 24) cache.delete(cache.keys().next().value); cache.set(key, make()); } return cache.get(key); };

    function studio(g, W, H, dark) {
        const k = g.createLinearGradient(0, 0, 0, H); if (dark) { k.addColorStop(0, "#1a2129"); k.addColorStop(1, "#11161c"); } else { k.addColorStop(0, "#f4efe4"); k.addColorStop(1, "#e4dccb"); }
        g.fillStyle = k; g.fillRect(0, 0, W, H);
    }
    // ── işıq ──
    function light(g, st, t) {
        const w = L.wall, R = w.R, C = st.spots.map(s => ({x: w.x + s.x * w.w, y: w.y + s.y * w.h}));
        g.save(); rr(g, w.x, w.y, w.w, w.h, 14); g.fillStyle = "#10151b"; g.fill(); g.clip();
        const plaster = once("plaster", () => { const c = offscreen(w.w, w.h), q = c.getContext("2d"); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 2600; i++) { q.fillStyle = r() > 0.5 ? "rgba(255,255,255,.02)" : "rgba(0,0,0,.035)"; q.beginPath(); q.ellipse(r() * w.w, r() * w.h, 1 + r() * 9, 0.6 + r() * 2, r() * 3, 0, 6.3); q.fill(); } return c; });
        for (let m = 1; m < 8; m++) {                                       // 7 sahə: hər biri xətti toplanmış rənglə
            g.save(); for (let i = 0; i < 3; i++) if (m & (1 << i)) { g.beginPath(); g.arc(C[i].x, C[i].y, R, 0, 6.2832); g.clip(); }
            g.fillStyle = M.lightMix(st.power.map((p, i) => (m & (1 << i) ? p : 0))); g.fillRect(w.x, w.y, w.w, w.h); g.restore();
        }
        C.forEach((c, i) => { const p = st.power[i], sx = L.lampX(i), sy = w.y + w.h + 26, a = Math.atan2(c.y - sy, c.x - sx), nx = -Math.sin(a), ny = Math.cos(a); g.globalCompositeOperation = "lighter"; const k = g.createLinearGradient(sx, sy, c.x, c.y), [r, gg, b] = kit.fx.hexToRgb(M.LAMPS[i].hex); k.addColorStop(0, `rgba(${r},${gg},${b},${0.3 * p})`); k.addColorStop(1, `rgba(${r},${gg},${b},0)`); g.fillStyle = k; g.beginPath(); g.moveTo(sx - 9, sy); g.lineTo(c.x + nx * R, c.y + ny * R); g.lineTo(c.x - nx * R, c.y - ny * R); g.lineTo(sx + 9, sy); g.fill(); g.globalCompositeOperation = "source-over"; });
        g.drawImage(plaster, w.x, w.y); g.restore();
        C.forEach((c, i) => { g.beginPath(); g.arc(c.x, c.y, R, 0, 6.2832); g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 1.5; g.setLineDash([3, 7]); g.lineDashOffset = -t * 6; g.stroke(); g.setLineDash([]); const lx = L.lampX(i), y = w.y + w.h + 18; g.save(); g.translate(lx, y); g.rotate(Math.atan2(c.y - y, c.x - lx) + Math.PI / 2); g.fillStyle = "#3a4653"; rr(g, -15, -22, 30, 40, 6); g.fill(); g.fillStyle = kit.fx.mix("#222a33", M.LAMPS[i].hex, 0.25 + 0.75 * st.power[i]); g.beginPath(); g.ellipse(0, -22, 15, 6, 0, 0, 6.3); g.fill(); g.restore(); });
    }
    function swatchCard(g, r, hex, title, sub) {
        g.fillStyle = "rgba(255,255,255,.97)"; rr(g, r.x, r.y, r.w, r.h, 12); g.fill(); g.fillStyle = hex; rr(g, r.x + 8, r.y + 8, r.h - 16, r.h - 16, 8); g.fill(); g.strokeStyle = "rgba(0,0,0,.2)"; g.lineWidth = 1; g.stroke();
        ui.label(g, title, r.x + r.h + 2, r.y + r.h / 2 - 5, {color: INK, weight: 750, size: small ? 21 : 17}); if (sub) ui.label(g, sub, r.x + r.h + 2, r.y + r.h / 2 + (small ? 21 : 17), {color: MUTED, weight: 600, size: small ? 20 : 15});
    }
    // ── boya ──
    const wood = (g, x, y, w, h) => { const c = once("wood" + w + h, () => { const c = offscreen(w, h), q = c.getContext("2d"), k = q.createLinearGradient(0, 0, w, h); k.addColorStop(0, "#d7b488"); k.addColorStop(1, "#c0976a"); q.fillStyle = k; q.fillRect(0, 0, w, h); for (let i = 0; i < h / 5; i++) { q.strokeStyle = `rgba(110,70,35,${0.05 + 0.07 * ((i * 37) % 10) / 10})`; q.lineWidth = 1 + (i % 3); q.beginPath(); for (let a = 0; a <= w; a += 30) q.lineTo(a, i * 5 + 4 * Math.sin(a / 130 + i * 0.7) + 2 * Math.sin(a / 47)); q.stroke(); } return c; }); g.save(); rr(g, x, y, w, h, 18); g.clip(); g.drawImage(c, x, y); g.restore(); };
    function blob(g, x, y, r, hex, seed, t = 0) {
        const path = d => { g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.2832, q = r * d * (1 + 0.05 * Math.sin(3 * a + seed) + 0.035 * Math.sin(5 * a - seed * 2 + t * 0.4)); g.lineTo(x + q * Math.cos(a), y + q * 0.94 * Math.sin(a)); } g.closePath(); };
        g.save(); g.translate(3, 6); path(1.02); g.fillStyle = "rgba(70,40,15,.28)"; g.fill(); g.restore(); path(1); const k = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1); k.addColorStop(0, kit.fx.mix(hex, "#ffffff", 0.18)); k.addColorStop(0.35, hex); k.addColorStop(0.8, hex); k.addColorStop(1, kit.fx.mix(hex, "#000000", 0.18)); g.fillStyle = k; g.fill();
        g.strokeStyle = "rgba(255,255,255,.32)"; g.lineWidth = Math.max(2, r * 0.05); g.lineCap = "round"; g.beginPath(); g.arc(x, y, r * 0.72, 3.5, 4.5); g.stroke();
    }
    function paint(g, st, mix, t) {
        const p = L.paint; wood(g, p.x, p.y, p.w, p.h); const total = st.parts.reduce((a, b) => a + b, 0);
        const {x, y, r} = p.pot; g.beginPath(); g.ellipse(x, y, r + 26, (r + 26) * 0.95, 0, 0, 6.3); g.fillStyle = "#fffdf8"; g.fill(); g.strokeStyle = "rgba(90,60,30,.35)"; g.lineWidth = 2; g.stroke(); g.beginPath(); g.ellipse(x, y, r + 8, (r + 8) * 0.95, 0, 0, 6.3); g.strokeStyle = "rgba(0,0,0,.08)"; g.lineWidth = 6; g.stroke();
        if (mix) { blob(g, x, y, r * st.potSize, mix, 1.3, t); if (st.swirl > 0) { g.strokeStyle = M.TUBES[st.lastTube]; g.lineWidth = 12 * st.swirl; g.lineCap = "round"; g.globalAlpha = st.swirl; g.beginPath(); for (let i = 0; i < 40; i++) { const a = i / 7 + t * 5, q = r * 0.75 * i / 40; g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } g.stroke(); g.globalAlpha = 1; } }
        else ui.para(g, "Boyalara toxunun: hər toxunuş bir hissədir", x, y - 14, r * 1.5, {align: "center"});
        M.PIGMENTS.forEach((q, i) => { const c = L.tube(i); blob(g, c.x, c.y, c.r, M.TUBES[i], i * 1.9); ui.label(g, q.name, c.x, c.y + c.r + (small ? 26 : 22), {align: "center", color: "#2b1c0e", size: small ? 20 : 15}); if (st.parts[i]) { g.beginPath(); g.arc(c.x + c.r * 0.8, c.y - c.r * 0.75, small ? 19 : 15, 0, 6.3); g.fillStyle = INK; g.fill(); ui.label(g, String(st.parts[i]), c.x + c.r * 0.8, c.y - c.r * 0.75 + (small ? 8 : 6), {align: "center", color: "#fff", size: small ? 22 : 16}); } });
        const T = p.card, target = M.TARGETS[st.target], d = mix ? M.diff(mix, target.hex) : null; g.fillStyle = "#fffdf8"; rr(g, T.x, T.y, T.w, T.h, 12); g.fill(); g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 1; g.stroke();
        const sw = T.sw; g.fillStyle = target.hex; g.fillRect(T.x + 12, T.y + 12, (T.w - 24) / 2, sw); g.fillStyle = mix || "#eee7d8"; g.fillRect(T.x + T.w / 2, T.y + 12, (T.w - 24) / 2, sw);
        ui.label(g, `Hədəf: ${target.name}`, T.x + 14, T.y + sw + (small ? 40 : 36), {size: small ? 21 : 17}); ui.label(g, d == null ? "sağda sizin qarışıq" : d <= M.PAINT_OK ? `ΔE = ${fmt(d, 1)}: uyğundur` : `ΔE = ${fmt(d, 1)}  (hədd ${M.PAINT_OK})`, T.x + 14, T.y + sw + (small ? 68 : 60), {size: small ? 20 : 16, color: d != null && d <= M.PAINT_OK ? "#166534" : MUTED});
        const q = p.cmp; if (q) { g.fillStyle = "#1d2630"; rr(g, q.x, q.y, q.w, q.h, 12); g.fill(); ui.label(g, "Eyni hissələr işıq olsaydı", q.x + 14, q.y + 27, {color: "#fff", size: small ? 20 : 16}); const lin = total ? [0, 1, 2].map(k => st.parts.reduce((a, c, i) => a + c * M.hexLin(M.TUBES[i])[k], 0) / total) : null; g.fillStyle = lin ? M.linHex(lin) : "#33404d"; rr(g, q.x + 12, q.y + 40, q.w - 24, q.h - 52, 8); g.fill(); }
    }
    // ── çarx ──
    function wheelImage(R, painter, light) {
        return once(`wheel${R}${painter}${light.toFixed(2)}`, () => { const n = R * 2, c = offscreen(n, n), q = c.getContext("2d"), im = q.createImageData(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = x - R + 0.5, dy = y - R + 0.5, d = Math.hypot(dx, dy), i = 4 * (y * n + x); if (d > R) continue; const [r, gg, b] = kit.fx.hexToRgb(M.hslHex(M.wheelHue(Math.atan2(dx, -dy) * 180 / Math.PI, painter), d / R, light)); im.data[i] = r; im.data[i + 1] = gg; im.data[i + 2] = b; im.data[i + 3] = 255 * Math.min(1, R - d); } q.putImageData(im, 0, 0); return c; });
    }
    function wheel(g, st, colors) {
        const {x, y, R} = L.wheel; g.beginPath(); g.arc(x, y, R + 13, 0, 6.3); g.fillStyle = "#fffdf8"; g.fill(); g.strokeStyle = "rgba(31,42,55,.2)"; g.lineWidth = 1.5; g.stroke(); g.drawImage(wheelImage(R, st.painter, st.light), x - R, y - R);
        for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x + Math.sin(a) * R * 0.2, y - Math.cos(a) * R * 0.2); g.lineTo(x + Math.sin(a) * R, y - Math.cos(a) * R); g.stroke(); }
        const pts = M.SCHEMES[st.scheme].off.map(o => L.wheelPt(st.angle + o, st.sat)); g.strokeStyle = "#111a22"; g.lineWidth = 3; g.lineJoin = "round"; g.beginPath(); if (pts.length === 2) { g.moveTo(pts[0].x, pts[0].y); g.lineTo(pts[1].x, pts[1].y); } else { (st.scheme === "analog" ? [pts[1], pts[0], pts[2]] : pts).forEach(p => g.lineTo(p.x, p.y)); if (st.scheme !== "analog") g.closePath(); } g.stroke();
        pts.slice(1).forEach((p, i) => { g.beginPath(); g.arc(p.x, p.y, small ? 17 : 13, 0, 6.3); g.fillStyle = colors[i + 1]; g.fill(); g.lineWidth = 3; g.strokeStyle = "#fff"; g.stroke(); g.lineWidth = 1.2; g.strokeStyle = "#111a22"; g.stroke(); });
        if (L.preview) preview(g, L.preview, colors);
    }
    /** 60–30–10: əsas, köməkçi və vurğu rənglərinin tətbiqi — kiçik oturma otağı. */
    function preview(g, r, c) {
        const [a, b = a, d = b, e = d] = c, X = v => r.x + v * r.w, Y = v => r.y + v * r.h, mix = kit.fx.mix; g.save(); rr(g, r.x, r.y, r.w, r.h, 14); g.clip();
        g.fillStyle = mix(a, "#ffffff", 0.5); g.fillRect(r.x, r.y, r.w, r.h); g.fillStyle = "#c9a57c"; g.fillRect(r.x, Y(0.74), r.w, r.h); g.fillStyle = "rgba(0,0,0,.1)"; g.fillRect(r.x, Y(0.74), r.w, 4);
        const k = g.createLinearGradient(X(0), Y(0), X(0.8), Y(1)); k.addColorStop(0, "rgba(255,255,255,.35)"); k.addColorStop(1, "rgba(0,0,0,.12)"); g.fillStyle = k; g.fillRect(r.x, r.y, r.w, r.h);
        g.fillStyle = "#fffdf8"; g.fillRect(X(0.3), Y(0.1), r.w * 0.22, r.h * 0.3); g.fillStyle = d; g.fillRect(X(0.32), Y(0.13), r.w * 0.18, r.h * 0.24); g.fillStyle = a; g.beginPath(); g.arc(X(0.41), Y(0.27), r.h * 0.07, 0, 6.3); g.fill(); g.fillStyle = "#fffdf8"; g.fillRect(X(0.56), Y(0.17), r.w * 0.12, r.h * 0.2); g.fillStyle = b; g.fillRect(X(0.575), Y(0.195), r.w * 0.09, r.h * 0.15);
        g.fillStyle = mix(e, "#ffffff", 0.35); g.beginPath(); g.ellipse(X(0.48), Y(0.9), r.w * 0.4, r.h * 0.07, 0, 0, 6.3); g.fill();
        g.fillStyle = mix(b, "#000000", 0.16); rr(g, X(0.18), Y(0.48), r.w * 0.56, r.h * 0.3, 16); g.fill(); g.fillStyle = b; rr(g, X(0.22), Y(0.62), r.w * 0.24, r.h * 0.15, 9); g.fill(); rr(g, X(0.465), Y(0.62), r.w * 0.24, r.h * 0.15, 9); g.fill(); rr(g, X(0.15), Y(0.58), r.w * 0.075, r.h * 0.24, 10); g.fill(); rr(g, X(0.7), Y(0.58), r.w * 0.075, r.h * 0.24, 10); g.fill();
        g.fillStyle = d; g.save(); g.translate(X(0.28), Y(0.58)); g.rotate(-0.2); rr(g, -r.h * 0.06, -r.h * 0.06, r.h * 0.13, r.h * 0.13, 6); g.fill(); g.restore(); g.fillStyle = e; g.save(); g.translate(X(0.64), Y(0.58)); g.rotate(0.25); rr(g, -r.h * 0.06, -r.h * 0.06, r.h * 0.13, r.h * 0.13, 6); g.fill(); g.restore();
        g.strokeStyle = "#3b3128"; g.lineWidth = 4; g.beginPath(); g.moveTo(X(0.88), Y(0.86)); g.lineTo(X(0.88), Y(0.34)); g.stroke(); g.fillStyle = d; g.beginPath(); g.moveTo(X(0.84), Y(0.2)); g.lineTo(X(0.92), Y(0.2)); g.lineTo(X(0.955), Y(0.36)); g.lineTo(X(0.805), Y(0.36)); g.fill(); g.fillStyle = "rgba(255,244,200,.25)"; g.beginPath(); g.moveTo(X(0.805), Y(0.36)); g.lineTo(X(0.955), Y(0.36)); g.lineTo(X(1.02), Y(0.74)); g.lineTo(X(0.74), Y(0.74)); g.fill();
        g.restore();
    }
    // ── mətn ──
    function text(g, st) {
        const r = L.sheet, c = M.contrast(st.fg, st.bg), s = small ? 1.05 : 1; g.fillStyle = "rgba(60,45,20,.18)"; rr(g, r.x + 5, r.y + 8, r.w, r.h, 10); g.fill(); g.fillStyle = st.bg; rr(g, r.x, r.y, r.w, r.h, 10); g.fill(); g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 1; g.stroke();
        const ts = small ? 48 : 66, bs = small ? 22 : 23; g.fillStyle = st.fg; g.textAlign = "left"; g.font = `700 ${ts}px Georgia, 'Times New Roman', serif`; g.fillText("Bahar sərgisi", r.x + 30, r.y + ts + 14); g.fillRect(r.x + 32, r.y + ts + 34, 84, 5);
        g.font = `500 ${bs}px Georgia, 'Times New Roman', serif`; ui.wrap(g, "Tələbələrin rəng, işıq və forma üzərində işləri 14 marta qədər açıqdır. Giriş sərbəstdir.", r.w - 60).forEach((l, i) => g.fillText(l, r.x + 30, r.y + ts + (small ? 74 : 84) + i * bs * 1.35));
        if (!small) { rr(g, r.x + 30, r.y + r.h - 74, 190, 46, 23); g.fill(); ui.label(g, "Yer ayır", r.x + 125, r.y + r.h - 44, {align: "center", size: 20, color: st.bg}); g.beginPath(); g.arc(r.x + r.w - 74, r.y + r.h - 62, 34, 0, 6.3); g.fill(); g.fillStyle = st.bg; g.beginPath(); g.arc(r.x + r.w - 62, r.y + r.h - 70, 27, 0, 6.3); g.fill(); }
        const q = L.gauge, X = v => q.x + Math.log(v) / Math.log(21) * q.w; ["#c2452d", "#d99a2b", "#4b8f5a", "#1f6b46"].forEach((col, i) => { const a = X([1, 3, 4.5, 7][i]), b = X([3, 4.5, 7, 21][i]); g.fillStyle = col; g.fillRect(a, q.y, b - a - 2, 14); });
        for (const v of [1, 3, 4.5, 7, 21]) ui.label(g, `${fmt(v)}`, X(v), q.y + (small ? 40 : 34), {align: v === 1 ? "left" : v === 21 ? "right" : "center", size: small ? 20 : 15, color: MUTED});
        g.fillStyle = INK; g.beginPath(); g.moveTo(X(c), q.y - 3); g.lineTo(X(c) - 9, q.y - 17); g.lineTo(X(c) + 9, q.y - 17); g.fill(); ui.label(g, `Kontrast ${fmt(c, 2)} : 1`, q.x, q.y - 26, {size: small ? 26 : 22}); ui.label(g, M.grade(c), q.x + q.w, q.y - 26, {align: "right", size: small ? 22 : 18, color: c >= 4.5 ? "#166534" : "#a6321c"});
        for (const k of ["fg", "bg"]) { const p = L.pick[k], h = st.pick[k].h; ui.label(g, k === "fg" ? "Mətnin rəngi" : "Fonun rəngi", p.x, p.y - 10, {size: small ? 21 : 17}); g.save(); rr(g, p.x, p.y, p.w, p.h, 8); g.clip(); g.fillStyle = M.hsvHex(h, 1, 1); g.fillRect(p.x, p.y, p.w, p.h); let a = g.createLinearGradient(p.x, 0, p.x + p.w, 0); a.addColorStop(0, "#ffffff"); a.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = a; g.fillRect(p.x, p.y, p.w, p.h); a = g.createLinearGradient(0, p.y, 0, p.y + p.h); a.addColorStop(0, "rgba(0,0,0,0)"); a.addColorStop(1, "#000000"); g.fillStyle = a; g.fillRect(p.x, p.y, p.w, p.h); g.restore(); }
    }
    const hueBar = (g, x, y, w, h) => { const k = g.createLinearGradient(x, 0, x + w, 0); for (let i = 0; i <= 6; i++) k.addColorStop(i / 6, M.hslHex(i * 60 % 360, 1, 0.5)); g.fillStyle = k; rr(g, x, y, w, h, h / 2); g.fill(); };
    // ── göz aldanışı ──
    const PAIRS = {bw: ["#15181c", "#f4f4f1"], warm: ["#b3261e", "#0f7f86"], blue: ["#27408b", "#f0c63c"]};
    function eye(g, st) {
        const r = L.eye, [a, b] = PAIRS[st.pair], h = r.w / 2, gl = M.grayHex(M.EYE_L), gr = M.grayHex(st.gray), s = L.eye.s, cy = r.y + r.h * 0.46; g.save(); rr(g, r.x, r.y, r.w, r.h, 14); g.clip(); g.fillStyle = a; g.fillRect(r.x, r.y, h, r.h); g.fillStyle = b; g.fillRect(r.x + h, r.y, h, r.h);
        if (st.bridge > 0) { const w = h * st.bridge, k = g.createLinearGradient(r.x + h - 1, 0, r.x + h + 1, 0); k.addColorStop(0, gl); k.addColorStop(1, gr); g.fillStyle = k; g.fillRect(r.x + h - w / 2, cy - s * 0.22, w, s * 0.44); }
        g.fillStyle = gl; g.fillRect(r.x + h / 2 - s / 2, cy - s / 2, s, s); g.fillStyle = gr; g.fillRect(r.x + h * 1.5 - s / 2, cy - s / 2, s, s); g.restore();
        ui.label(g, "nümunə", r.x + h / 2, cy + s / 2 + (small ? 34 : 28), {align: "center", color: inkOn(a)}); ui.label(g, "sizin boz", r.x + h * 1.5, cy + s / 2 + (small ? 34 : 28), {align: "center", color: inkOn(b)});
    }
    // ── palitra ──
    function palette(g, st) {
        const r = L.rows, rep = st.palette.length > 1 ? M.paletteReport(st.palette) : null, kinds = Object.keys(M.VISION), n = Math.max(1, st.palette.length), RH = r.h / 4;
        if (!rep) { ui.para(g, "Palitrada ən azı iki rəng olmalıdır. Başqa bölmələrdə rəng seçib aşağıdakı «+» düyməsi ilə əlavə edin.", r.x + r.w / 2, r.y + r.h / 2 - 20, r.w * 0.8, {align: "center"}); return; }
        kinds.forEach((k, i) => {
            const y = r.y + i * RH, row = rep.rows[i], ok = row.d >= M.PAL_MIN, lw = small ? 0 : 170, dy = small ? 30 : 6, hh = RH - (small ? 40 : 18), sw = (r.w - lw - (small ? 0 : 190)) / n;
            ui.label(g, M.VISION[k].name, r.x, y + (small ? 21 : RH / 2 + 2), {size: small ? 21 : 17}); st.palette.forEach((c, j) => { g.fillStyle = M.simulate(c, k); g.fillRect(r.x + lw + j * sw, y + dy, sw + 0.5, hh); });
            if (!ok) [row.i, row.j].forEach(j => { const cx = r.x + lw + (j + 0.5) * sw, cy = y + dy + hh / 2; g.beginPath(); g.arc(cx, cy, 11, 0, 6.3); g.fillStyle = "#fff"; g.fill(); g.strokeStyle = "#a6321c"; g.lineWidth = 3; g.stroke(); g.beginPath(); g.moveTo(cx - 4, cy - 4); g.lineTo(cx + 4, cy + 4); g.moveTo(cx + 4, cy - 4); g.lineTo(cx - 4, cy + 4); g.stroke(); });
            ui.label(g, small ? `ən yaxın cüt ΔE ${fmt(row.d, 1)}` : `ən yaxın ΔE = ${fmt(row.d, 1)}`, r.x + r.w, y + (small ? 21 : RH / 2 + 2), {align: "right", size: small ? 20 : 16, color: ok ? "#166534" : "#a6321c"});
        });
    }
    function strip(g, st, r) {
        g.fillStyle = "rgba(20,28,36,.93)"; rr(g, r.x, r.y, r.w, r.h, 14); g.fill(); for (let i = 0; i < 6; i++) { const s = L.slot(i), c = st.palette[i]; if (c) { g.fillStyle = c; rr(g, s.x, s.y, s.w, s.h, 8); g.fill(); g.lineWidth = st.sel === i ? 4 : 1.5; g.strokeStyle = st.sel === i ? "#ffffff" : "rgba(255,255,255,.35)"; g.stroke(); if (!small) ui.label(g, c, s.x + s.w / 2, s.y + s.h / 2 + 5, {align: "center", size: 15, color: inkOn(c)}); } else { g.setLineDash([5, 5]); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1.5; rr(g, s.x, s.y, s.w, s.h, 8); g.stroke(); g.setLineDash([]); } }
    }
    return {studio, preview, light, swatchCard, paint, wheel, text, hueBar, eye, palette, strip, PAIRS};
}
