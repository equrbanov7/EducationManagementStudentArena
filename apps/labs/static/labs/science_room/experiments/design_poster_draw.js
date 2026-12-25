// Plakat · rəsm: iş masası və kəsmə altlığı, plakatın özü (mm koordinatında, PNG üçün də eyni funksiya), üç motiv,
// tor və güc nöqtələri, «göz qıyılıb» görüntüsü, boşluq xəritəsi, sifariş lövhəsi və möhür.
import * as M from "./design_poster_model.js";
import {offscreen} from "./design_ui.js";

const FAM = {sans: "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif", serif: "Georgia, 'Times New Roman', serif"}, TAU = Math.PI * 2;
const css = (b, px) => `${b.bold ? 800 : 400} ${px}px ${FAM[b.font]}`;

/** Hərf eni (em) və baş hərfin hündürlüyü real şriftdən, elə çəkilən ölçüdə alınır (sistem şrifti ölçüyə görə enini dəyişir). */
export function createType() {
    const g = offscreen(8, 8).getContext("2d"), memo = new Map(), caps = {};
    const em = (t, b) => { const s = M.mm(b.size), k = b.font + b.bold + s.toFixed(2) + t; let v = memo.get(k); if (v == null) { g.font = css(b, s); v = g.measureText(t).width / s; if (memo.size > 6000) memo.clear(); memo.set(k, v); } return v; };
    const cap = b => (caps[b.font + b.bold] ??= (() => { g.font = css(b, 200); const h = g.measureText("H").actualBoundingBoxAscent / 200; return h > 0.4 && h < 1 ? h : 0.71; })());
    return {em, cap};
}

// ── motivlər: 1×1 qutuda, mərkəz (0,0), radius 0,5 ───────────────────────
function flame(g, h, w) { g.beginPath(); g.moveTo(0, -h); g.bezierCurveTo(w * 0.25, -h * 0.62, w, -h * 0.42, w * 0.72, 0); g.bezierCurveTo(w * 0.5, h * 0.3, -w * 0.5, h * 0.3, -w * 0.72, 0); g.bezierCurveTo(-w * 0.95, -h * 0.3, -w * 0.3, -h * 0.5, 0, -h); g.fill(); }
const ART = {
    novruz(g, C, P, mix) {
        g.fillStyle = C; for (let i = 0; i < 28; i++) { g.save(); g.rotate(i / 28 * TAU); g.beginPath(); g.moveTo(-0.028, -0.415); g.lineTo(0, i % 2 ? -0.46 : -0.5); g.lineTo(0.028, -0.415); g.fill(); g.restore(); }
        g.beginPath(); g.arc(0, 0, 0.39, 0, TAU); g.fill(); g.save(); g.clip(); g.translate(0, 0.17); g.fillStyle = P; flame(g, 0.42, 0.2); g.fillStyle = mix(C, P, 0.35); g.translate(0.01, 0.01); flame(g, 0.29, 0.135); g.fillStyle = P; flame(g, 0.15, 0.07); g.restore();
        g.strokeStyle = P; g.lineWidth = 0.02; g.lineCap = "round"; for (let i = -9; i <= 9; i++) { const x = i * 0.026, l = 0.1 - Math.abs(i) * 0.004 + (i % 2 ? 0.015 : 0); g.beginPath(); g.moveTo(x * 0.8, 0.34); g.quadraticCurveTo(x, 0.29, x * 1.35, 0.34 - l); g.stroke(); }
    },
    robot(g, C, P, mix) {
        g.fillStyle = C; g.beginPath(); const n = 16; for (let i = 0; i < n * 4; i++) { const r = i % 4 < 2 ? 0.5 : 0.425, a = (i + (i % 4 === 1 || i % 4 === 2 ? 0 : 0)) / (n * 4) * TAU; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
        g.fillStyle = P; g.beginPath(); g.arc(0, 0, 0.345, 0, TAU); g.fill(); g.fillStyle = C; g.fillRect(-0.012, -0.27, 0.024, 0.09); g.beginPath(); g.arc(0, -0.275, 0.032, 0, TAU); g.fill();
        g.beginPath(); g.roundRect(-0.215, -0.185, 0.43, 0.31, 0.06); g.fill(); g.beginPath(); g.roundRect(-0.262, -0.08, 0.032, 0.11, 0.012); g.roundRect(0.23, -0.08, 0.032, 0.11, 0.012); g.fill();
        g.fillStyle = P; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 0.095, -0.06, 0.058, 0, TAU); g.fill(); } g.fillStyle = mix(C, P, 0.2); for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 0.095 + 0.014, -0.052, 0.027, 0, TAU); g.fill(); } g.fillStyle = P; for (let i = 0; i < 5; i++) g.fillRect(-0.1 + i * 0.043, 0.042, 0.028, 0.034);
        g.fillStyle = C; g.beginPath(); g.roundRect(-0.13, 0.15, 0.26, 0.1, 0.03); g.fill();
    },
    carpet(g, C, P, mix) {
        const oct = (r, n = 3) => { g.beginPath(); for (let q = 0; q < 4; q++) for (let i = 0; i < n; i++) { const a = r * (0.42 + 0.58 * i / n), b = r * (0.42 + 0.58 * (n - i) / n), b2 = r * (0.42 + 0.58 * (n - i - 1) / n), p = [[a, -b], [r * (0.42 + 0.58 * (i + 1) / n), -b], [r * (0.42 + 0.58 * (i + 1) / n), -b2]]; for (const [x, y] of p) { const [X, Y] = q === 0 ? [x, y] : q === 1 ? [-y, x] : q === 2 ? [-x, -y] : [y, -x]; g.lineTo(X, Y); } } g.closePath(); g.fill(); };
        g.fillStyle = C; oct(0.42, 5); g.fillStyle = P; oct(0.355, 5); g.fillStyle = mix(C, P, 0.25); oct(0.32, 5); g.fillStyle = P; for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * TAU / 4); g.beginPath(); g.moveTo(0, -0.1); g.lineTo(0.07, -0.19); g.lineTo(0, -0.28); g.lineTo(-0.07, -0.19); g.fill(); g.fillRect(-0.15, -0.115, 0.05, 0.05); g.fillRect(0.1, -0.115, 0.05, 0.05); g.fillStyle = C; g.beginPath(); g.moveTo(0, -0.15); g.lineTo(0.03, -0.19); g.lineTo(0, -0.23); g.lineTo(-0.03, -0.19); g.fill(); g.fillStyle = P; g.restore(); }
        g.fillStyle = P; g.save(); g.rotate(TAU / 8); g.fillRect(-0.065, -0.065, 0.13, 0.13); g.fillStyle = C; g.fillRect(-0.036, -0.036, 0.072, 0.072); g.restore();
    },
};

/** Plakat: g artıq mm-ə çevrilib. skip — çəkilməyən blok; texts = false — yalnız kağız və şəkil. */
export function paintPoster(g, st, lay, mix, {skip, texts = true} = {}) {
    const br = M.BRIEFS[st.brief], P = br.papers[st.paper], a = st.blocks.art;
    g.fillStyle = P; g.fillRect(0, 0, M.A2.w, M.A2.h); g.save(); g.beginPath(); g.rect(0, 0, M.A2.w, M.A2.h); g.clip();
    if (skip !== "art") { g.save(); g.translate(a.x + a.w / 2, a.y + a.w / 2); g.scale(a.w, a.w); ART[br.id](g, br.inks[a.color], P, mix); g.restore(); }
    if (texts) for (const k of M.KEYS) { if (k === skip) continue; const b = st.blocks[k], L = lay[k]; g.font = css(b, L.s); g.fillStyle = br.inks[b.color]; g.textAlign = "left"; g.textBaseline = "alphabetic"; for (const r of L.rows) g.fillText(r.t, r.x, r.base); }
    g.restore();
}

export function createDraw(ctx, ui, L) {
    const {stage, kit} = ctx, {draw, fx} = kit, small = ui.small, INK = "#1f2a37", RED = "#c2452d", GREEN = "#1c6b45", MUTED = "#4d5866";
    const px = (x, y) => ({x: L.P.x + x * L.P.k, y: L.P.y + y * L.P.k});

    // ── masa: bir dəfə çəkilir ──
    const table = offscreen(stage.W * 2, stage.H * 2); {
        const g = table.getContext("2d"), {x, y, w, h} = L.mat; g.scale(2, 2); const wood = g.createLinearGradient(0, 0, stage.W, stage.H); wood.addColorStop(0, "#dcc9aa"); wood.addColorStop(1, "#c8b08b"); g.fillStyle = wood; g.fillRect(0, 0, stage.W, stage.H);
        let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 260; i++) { const yy = rnd() * stage.H, xx = rnd() * stage.W, l = 80 + rnd() * 320; g.strokeStyle = `rgba(110,78,40,${0.03 + rnd() * 0.05})`; g.lineWidth = 0.6 + rnd() * 1.4; g.beginPath(); g.moveTo(xx, yy); g.bezierCurveTo(xx + l / 3, yy + rnd() * 5, xx + l * 0.66, yy - rnd() * 5, xx + l, yy); g.stroke(); }
        for (let i = 1; i < 5; i++) { const yy = i * stage.H / 5; g.fillStyle = "rgba(80,52,22,.22)"; g.fillRect(0, yy, stage.W, 1.4); g.fillStyle = "rgba(255,245,225,.35)"; g.fillRect(0, yy + 1.4, stage.W, 1); }
        g.fillStyle = "rgba(50,32,12,.22)"; draw.roundRect(g, x + 4, y + 7, w, h, 10); g.fill(); const mat = g.createLinearGradient(x, y, x + w, y + h); mat.addColorStop(0, "#2f6a62"); mat.addColorStop(1, "#23514b"); g.fillStyle = mat; draw.roundRect(g, x, y, w, h, 9); g.fill();
        g.save(); g.clip(); const k = L.P.k; for (let i = -10; i <= 60; i++) { const major = i % 5 === 0; g.strokeStyle = `rgba(225,245,236,${major ? 0.26 : 0.1})`; g.lineWidth = 1; const X = L.P.x + i * 10 * k, Y = L.P.y + i * 10 * k; g.beginPath(); g.moveTo(X, y); g.lineTo(X, y + h); g.moveTo(x, Y); g.lineTo(x + w, Y); g.stroke(); }
        if (!small) { g.fillStyle = "#e4f1ea"; g.font = ui.font(13, 600); for (let i = 1; i <= 8; i++) { g.textAlign = "center"; g.fillText(String(i * 5), L.P.x + i * 50 * k, L.P.y - 9); } g.textAlign = "right"; for (let i = 1; i <= 11; i++) g.fillText(String(i * 5), L.P.x - 8, L.P.y + i * 50 * k + 4); g.textAlign = "right"; g.fillText("sm", L.P.x - 8, L.P.y - 9); }
        g.restore(); g.strokeStyle = "rgba(235,250,243,.35)"; g.lineWidth = 1.5; draw.roundRect(g, x + 5, y + 5, w - 10, h - 10, 6); g.stroke();
    }
    function background(g) { g.drawImage(table, 0, 0, stage.W, stage.H); }
    function sheet(g, r) { g.fillStyle = "rgba(60,40,16,.18)"; draw.roundRect(g, r.x + 3, r.y + 5, r.w, r.h, 12); g.fill(); g.fillStyle = "#fdfaf3"; draw.roundRect(g, r.x, r.y, r.w, r.h, 12); g.fill(); g.strokeStyle = "rgba(90,66,32,.22)"; g.lineWidth = 1; g.stroke(); }

    function poster(g, st, lay) {
        const {x, y, k} = L.P, w = M.A2.w * k, h = M.A2.h * k; g.fillStyle = "rgba(4,24,20,.16)"; for (const d of [9, 6, 3]) g.fillRect(x - d / 3, y + d, w + d, h);
        g.save(); g.translate(x, y); g.scale(k, k); paintPoster(g, st, lay, fx.mix); g.restore(); const s = g.createLinearGradient(x, y, x + w, y + h); s.addColorStop(0, "rgba(255,255,255,.1)"); s.addColorStop(1, "rgba(0,0,0,.05)"); g.fillStyle = s; g.fillRect(x, y, w, h);
        const tape = (cx, cy, a) => { g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = "rgba(240,226,180,.72)"; g.fillRect(-24, -8, 48, 16); g.restore(); }; tape(x + 6, y + 4, -0.72); tape(x + w - 6, y + 4, 0.72);
    }
    function grid(g, st, r, guide) {
        const k = L.P.k, dark = M.contrast(M.BRIEFS[st.brief].papers[st.paper], "#ffffff") > 4; g.save(); g.translate(L.P.x, L.P.y); g.scale(k, k); g.lineWidth = 0.8;
        for (const c of M.columns(st.grid)) { g.fillStyle = dark ? "rgba(120,200,240,.2)" : "rgba(31,120,164,.13)"; g.fillRect(c.x, st.grid.margin, c.w, M.A2.h - 2 * st.grid.margin); } g.strokeStyle = dark ? "#8fd0ee" : "#1f78a4"; g.strokeRect(st.grid.margin, st.grid.margin, M.A2.w - 2 * st.grid.margin, M.A2.h - 2 * st.grid.margin);
        if (guide !== "none") { const pts = M.powerPoints(guide), col = dark ? "#ffd27a" : "#9a5b00"; g.strokeStyle = col; g.setLineDash([5, 4]); g.beginPath(); for (const p of [pts[0], pts[3]]) { g.moveTo(p.x, 0); g.lineTo(p.x, M.A2.h); g.moveTo(0, p.y); g.lineTo(M.A2.w, p.y); } g.stroke(); g.setLineDash([]); g.fillStyle = col; for (const p of pts) { g.beginPath(); g.arc(p.x, p.y, 4, 0, TAU); g.fill(); } const a = st.blocks.art, X = a.x + a.w / 2, Y = a.y + a.w / 2; g.lineWidth = 1.6; g.strokeStyle = dark ? "#fff" : INK; g.beginPath(); g.moveTo(X - 8, Y); g.lineTo(X + 8, Y); g.moveTo(X, Y - 8); g.lineTo(X, Y + 8); g.stroke(); }
        g.strokeStyle = dark ? "#ff9c84" : RED; g.lineWidth = 1.4; for (const a of r.axes) { g.beginPath(); g.moveTo(a, 0); g.lineTo(a, M.A2.h); g.stroke(); } g.restore();
    }
    /** Bulanıq görüntü hesablanan həmin piksellərdir: ekranda göstərilən ilə ölçülən eynidir. */
    const squintCanvas = offscreen(140, 198); function setSquint(planes) { const g = squintCanvas.getContext("2d"), im = g.createImageData(140, 198); for (let i = 0; i < 140 * 198; i++) { for (let c = 0; c < 3; c++) im.data[i * 4 + c] = M.toByte(planes[c][i]); im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); }
    function squint(g, st, lay, r, k, t) {
        const P = L.P, w = M.A2.w * P.k, h = M.A2.h * P.k; g.save(); g.globalAlpha = k; g.imageSmoothingQuality = "high"; g.drawImage(squintCanvas, P.x, P.y, w, h); g.beginPath(); g.rect(P.x, P.y, w, h); g.clip();
        const lid = 0.05 * h * k, sh = (y0, y1) => { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, "rgba(18,14,12,.6)"); q.addColorStop(1, "rgba(18,14,12,0)"); g.fillStyle = q; }; sh(P.y, P.y + lid * 1.6); g.fillRect(P.x, P.y, w, lid * 1.6); sh(P.y + h, P.y + h - lid * 1.6); g.fillRect(P.x, P.y + h - lid * 1.6, w, lid * 1.6);
        const pts = r.order.map(q => { const l = lay[q]; return px(M.clamp((l.x0 + l.x1) / 2, 14, 406), M.clamp((l.y0 + l.y1) / 2, 14, 580)); }), R = small ? 21 : 16; for (let i = 0; i < pts.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < 2 * R + 4) pts[i] = {x: pts[j].x + 2 * R + 6, y: pts[i].y};
        g.strokeStyle = "rgba(194,69,45,.75)"; g.lineWidth = 2.5; g.setLineDash([7, 6]); g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); g.setLineDash([]);
        pts.forEach((p, i) => { g.fillStyle = i < 2 ? RED : "#ffffff"; g.beginPath(); g.arc(p.x, p.y, R, 0, TAU); g.fill(); g.strokeStyle = i < 2 ? "#fff" : INK; g.lineWidth = 2; g.stroke(); ui.label(g, String(i + 1), p.x, p.y + (small ? 8 : 6), {align: "center", color: i < 2 ? "#fff" : INK, size: small ? 23 : 17}); });
        const u = (t * 0.55) % (pts.length - 0.4), i = Math.min(pts.length - 2, Math.floor(u)), f = fx.ease.inOutCubic(Math.min(1, u - i)), a = pts[i], b = pts[i + 1]; g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 3; g.beginPath(); g.arc(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, R + 6 + 2 * Math.sin(t * 5), 0, TAU); g.stroke(); g.restore(); g.textBaseline = "alphabetic";
    }
    const spaceCanvas = offscreen(140, 198); function setSpace(ws) { const g = spaceCanvas.getContext("2d"), im = g.createImageData(ws.nx, ws.ny); for (let i = 0; i < ws.mask.length; i++) { const c = ws.mask[i] ? [194, 69, 45, 150] : [70, 160, 190, 60]; for (let q = 0; q < 4; q++) im.data[i * 4 + q] = c[q]; } g.clearRect(0, 0, 140, 198); g.putImageData(im, 0, 0); }
    function space(g, lay, r) { const P = L.P; g.save(); g.imageSmoothingEnabled = false; g.drawImage(spaceCanvas, P.x, P.y, M.A2.w * P.k, M.A2.h * P.k); g.restore(); if (r.gap.d < M.GAP && r.gap.pair) { g.strokeStyle = RED; g.lineWidth = 3; for (const k of r.gap.pair) { const l = lay[k], a = px(l.x0, l.y0), b = px(l.x1, l.y1); g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); } } }
    function selection(g, st, lay, hover) {
        const box = k => { const b = st.blocks[k], a = px(b.x, b.y); return {x: a.x, y: a.y, w: b.w * L.P.k, h: (k === "art" ? b.w : lay[k].h) * L.P.k}; };
        if (hover && hover !== st.sel) { const r = box(hover); g.strokeStyle = "rgba(31,120,164,.7)"; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.strokeRect(r.x, r.y, r.w, r.h); g.setLineDash([]); }
        const r = box(st.sel); g.strokeStyle = "#ffffff"; g.lineWidth = 4; g.strokeRect(r.x, r.y, r.w, r.h); g.strokeStyle = "#1769a0"; g.lineWidth = 2; g.strokeRect(r.x, r.y, r.w, r.h); return r;
    }

    // ── sifariş lövhəsi ──
    function clipboard(g, st, r, rows, stamp) {
        const {x, y, w, h} = L.brief, br = M.BRIEFS[st.brief]; g.fillStyle = "rgba(50,32,12,.25)"; draw.roundRect(g, x + 4, y + 7, w, h, 14); g.fill(); const wd = g.createLinearGradient(x, y, x + w, y + h); wd.addColorStop(0, "#8a5f3a"); wd.addColorStop(1, "#6d4729"); g.fillStyle = wd; draw.roundRect(g, x, y, w, h, 14); g.fill();
        g.fillStyle = "#fffdf8"; g.fillRect(x + 12, y + 24, w - 24, h - 36); const m = g.createLinearGradient(0, y - 6, 0, y + 26); m.addColorStop(0, "#eef1f4"); m.addColorStop(0.5, "#aeb7c0"); m.addColorStop(1, "#77828d"); g.fillStyle = m; draw.roundRect(g, x + w / 2 - 62, y + 4, 124, 26, 7); g.fill(); g.fillStyle = "#5b6670"; g.beginPath(); g.arc(x + w / 2, y + 13, 5, 0, TAU); g.fill();
        const S = small ? 23 : 15; ui.label(g, `Sifariş: ${br.name}`, x + 26, y + (small ? 66 : 54), {size: small ? 28 : 19, weight: 800}); ui.label(g, `${br.client}. Göz əvvəl: ${br.order.map(k => M.NAMES[k].toLowerCase()).join(", sonra ")}`, x + 26, y + (small ? 98 : 74), {size: small ? 20 : 13.5, weight: 600, color: MUTED});
        rows.forEach((row, i) => { const q = L.row(i), cy = q.y + q.h / 2, R = small ? 15 : 10; g.strokeStyle = "rgba(60,80,100,.13)"; g.lineWidth = 1; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x + q.w, q.y); g.stroke(); g.beginPath(); g.arc(q.x + R + 2, cy, R, 0, TAU); if (row.ok) { g.fillStyle = GREEN; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = small ? 3.4 : 2.4; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(q.x + R + 2 - R * 0.45, cy); g.lineTo(q.x + R + 2 - R * 0.08, cy + R * 0.38); g.lineTo(q.x + R + 2 + R * 0.48, cy - R * 0.36); g.stroke(); } else { g.strokeStyle = "#8b95a1"; g.lineWidth = 2; g.stroke(); }
            const tx = q.x + 2 * R + 14; ui.label(g, row.text, tx, cy - (small ? 6 : 3), {size: S, weight: 700}); ui.label(g, row.value, tx, cy + (small ? 22 : 15), {size: small ? 20 : 13.5, weight: 600, color: row.ok ? GREEN : "#a3341e"}); });
        if (stamp > 0) { const k = fx.ease.outBack(Math.min(1, stamp)); g.save(); g.translate(x + w * 0.62, y + h * 0.5); g.rotate(-0.24); g.scale(2.2 - 1.2 * k, 2.2 - 1.2 * k); g.globalAlpha = Math.min(1, stamp * 1.6) * 0.92; g.fillStyle = "rgba(255,253,248,.86)"; draw.roundRect(g, -118, -34, 236, 68, 9); g.fill(); g.strokeStyle = GREEN; g.lineWidth = 5; g.stroke(); g.lineWidth = 1.6; draw.roundRect(g, -109, -25, 218, 50, 5); g.stroke(); g.fillStyle = GREEN; g.font = ui.font(25, 900); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("QƏBUL EDİLDİ", 0, 2); g.restore(); g.textBaseline = "alphabetic"; }
    }
    /** Üfüqi zolaqlar: [{name, v 0…1, text, on}] */
    function bars(g, r, list, color) { const h = r.h / list.length, lw = small ? 150 : 88; list.forEach((it, i) => { const cy = r.y + h * (i + 0.5); ui.label(g, it.name, r.x, cy + 5, {size: small ? 20 : 14.5, weight: it.on ? 800 : 600}); const w = r.w - lw - (small ? 90 : 62); g.fillStyle = "#e9e2d2"; draw.roundRect(g, r.x + lw, cy - 7, w, 14, 7); g.fill(); g.fillStyle = it.on ? color : "#8fa3b3"; draw.roundRect(g, r.x + lw, cy - 7, Math.max(14, w * Math.min(1, it.v)), 14, 7); g.fill(); ui.label(g, it.text, r.x + r.w, cy + 5, {size: small ? 20 : 14.5, align: "right"}); }); }
    /** Yandan görünüş: plakat divardadır, adamlar başlığın və oxu mətninin oxunduğu son məsafədə durur. */
    function walk(g, r, title, body, br) {
        const base = r.y + r.h - 24, X = m => r.x + 26 + Math.min(8, m) / 8 * (r.w - 44); g.strokeStyle = "#8b95a1"; g.lineWidth = 2; g.beginPath(); g.moveTo(r.x, base); g.lineTo(r.x + r.w, base); g.stroke(); g.fillStyle = "#c33b22"; g.fillRect(r.x + 6, base - 46, 5, 24); g.fillStyle = "#6d7783"; g.fillRect(r.x, base - 62, 5, 62);
        for (let i = 0; i <= 8; i += 2) { g.fillStyle = "#8b95a1"; g.fillRect(X(i) - 1, base, 2, 5); ui.label(g, i ? `${i} m` : "0", X(i), base + 20, {size: 13, weight: 600, align: "center", color: MUTED}); }
        g.strokeStyle = "rgba(28,107,69,.8)"; g.setLineDash([3, 3]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(br.title), base); g.lineTo(X(br.title), base - 58); g.stroke(); g.setLineDash([]);
        for (const [m, c] of [[body, "#1f78a4"], [title, "#1f2a37"]]) { const x = X(m); g.strokeStyle = "rgba(31,120,164,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(r.x + 11, base - 34); g.lineTo(x, base - 42); g.stroke(); g.fillStyle = c; g.beginPath(); g.arc(x, base - 43, 5, 0, TAU); g.fill(); draw.roundRect(g, x - 5.5, base - 37, 11, 20, 4); g.fill(); g.fillRect(x - 4.5, base - 18, 3.6, 18); g.fillRect(x + 0.9, base - 18, 3.6, 18); }
    }
    return {walk, background, sheet, poster, grid, setSquint, squint, setSpace, space, selection, clipboard, bars, px, MUTED, RED, GREEN};
}
