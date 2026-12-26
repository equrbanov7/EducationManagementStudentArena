// Parça və divar kağızı · səhnə: plitə masası, naxışın zolaqları, iki rəng yolu, rulonun kəsilməsi və otaq.
import * as M from "./design_repeat_model.js";
import {paintMotif} from "./design_repeat_draw.js";
import {ACCENT, INK, MUTED, PAPER} from "./design_ui.js";

export const GREEN = "#1c6b45", RED = "#a3341e", BLUE = "#1769a0";

export function createScene(ctx, ui, pat, st, A) {
    const {stage, kit} = ctx, {draw, fmt} = kit, small = ui.small, W = stage.W, H = stage.H;
    const rr = (g, r, q = 10) => draw.roundRect(g, r.x, r.y, r.w, r.h, q);
    const line = (g, x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const note = (g, text, x, y, o = {}) => draw.tag(g, text, x, y, {size: small ? 22 : 15.5, ...o});

    function background(g) { g.fillStyle = "#ece5d6"; g.fillRect(0, 0, W, H); g.strokeStyle = "rgba(90,66,32,.07)"; g.lineWidth = 1; for (let x = 0; x < W; x += 30) line(g, x, 0, x, H); for (let y = 0; y < H; y += 30) line(g, 0, y, W, y); }
    function sheet(g, r) { g.save(); g.shadowColor = "rgba(60,40,10,.22)"; g.shadowBlur = 12; g.shadowOffsetY = 4; g.fillStyle = PAPER; rr(g, r, 14); g.fill(); g.restore(); g.strokeStyle = "rgba(90,66,32,.22)"; g.lineWidth = 1.2; rr(g, r, 14); g.stroke(); }

    // ── plitə ──
    const tileK = () => Math.min((A.w * (small ? 0.72 : 0.6)) / st.w, (A.h * 0.7) / st.h);
    function tileRect() { const k = tileK(), w = st.w * k, h = st.h * k; return {x: A.x + (A.w - w) / 2, y: A.y + (A.h - h) / 2, w, h, k, u: Math.sqrt(w * h)}; }
    function tile(g, r, {sel, way, seamShow, t}) {
        const T = tileRect(); g.save(); rr(g, A, 14); g.clip();
        pat.fill(g, way, A, T.x, T.y, T.k); g.fillStyle = "rgba(236,229,214,.62)"; g.beginPath(); g.rect(A.x, A.y, A.w, A.h); g.rect(T.x, T.y, T.w, T.h); g.fill("evenodd");
        g.strokeStyle = "rgba(31,42,55,.35)"; g.lineWidth = 1.2; g.setLineDash([5, 6]);
        for (const [a, b] of M.images(st.type)) if (a || b) g.strokeRect(T.x + a * T.w, T.y + b * T.h, T.w, T.h);
        g.setLineDash([]); g.strokeStyle = "#1f2a37"; g.lineWidth = 2.5; g.strokeRect(T.x, T.y, T.w, T.h);
        if (seamShow) {
            g.strokeStyle = "#e0301e"; g.lineWidth = 7 + 2 * Math.sin(t * 5); g.lineCap = "butt"; const {right, bottom, n} = r.seam, d = 0.5 / n + 0.001; g.beginPath();
            for (const {t: p, o} of right) { g.moveTo(T.x + T.w, T.y + (p - d) * T.h); g.lineTo(T.x + T.w, T.y + (p + d) * T.h); g.moveTo(T.x, T.y + (o - d) * T.h); g.lineTo(T.x, T.y + (o + d) * T.h); }
            for (const {t: p, o} of bottom) { g.moveTo(T.x + (p - d) * T.w, T.y + T.h); g.lineTo(T.x + (p + d) * T.w, T.y + T.h); g.moveTo(T.x + (o - d) * T.w, T.y); g.lineTo(T.x + (o + d) * T.w, T.y); }
            g.stroke();
        }
        const m = st.els[sel];
        if (m) { g.strokeStyle = "#fff"; g.lineWidth = 5; ringAt(g, T, m); g.strokeStyle = m.cut ? "#e0301e" : BLUE; g.lineWidth = 2.5; ringAt(g, T, m); }
        g.restore(); g.strokeStyle = "rgba(90,66,32,.35)"; g.lineWidth = 1.5; rr(g, A, 14); g.stroke();
        note(g, `${fmt(st.w, 1)} × ${fmt(st.h, 1)} sm`, A.x + A.w / 2, A.y + A.h - (small ? 24 : 20));
    }
    function ringAt(g, T, m) { g.beginPath(); g.arc(T.x + m.x * T.w, T.y + m.y * T.h, m.s * T.u * 0.56, 0, M.TAU); g.stroke(); }
    function motifIcon(g, k, x, y, s, inks, c) {
        if (k === "pen") { g.strokeStyle = inks[c]; g.lineWidth = s * 0.14; g.lineCap = "round"; g.beginPath(); g.moveTo(x - s * 0.4, y + s * 0.2); g.bezierCurveTo(x - s * 0.1, y - s * 0.7, x + s * 0.05, y + s * 0.7, x + s * 0.4, y - s * 0.2); g.stroke(); return; }
        g.save(); g.translate(x, y); paintMotif(g, {k, r: 0, c}, s, inks); g.restore();
    }

    // ── zolaqlar ──
    const stripW = small ? 74 : 92;
    function field(g, r, way, eye) {
        const F = {x: A.x, y: A.y, w: A.w - stripW - 8, h: A.h - stripW - 8}, k = Math.max(F.w / (st.w * 4), F.h / (st.h * 3)) * 0.92, tw = st.w * k, th = st.h * k, n = r.bands.row.length;
        g.save(); rr(g, F, 12); g.clip(); pat.fill(g, way, F, F.x, F.y, k);
        if (eye > 0.01) {      // «gözü qıy»: hər zolağın dolğunluğu tünd / açıq örtüklə
            const [prof, len, size] = r.bands.rows >= r.bands.cols ? [r.bands.row, F.h, th] : [r.bands.col, F.w, tw], hor = r.bands.rows >= r.bands.cols, lo = Math.min(...prof), sp = Math.max(...prof) - lo || 1, amp = Math.min(1, sp / 30);
            g.fillStyle = `rgba(240,234,220,${0.72 * eye})`; g.fillRect(F.x, F.y, F.w, F.h);
            for (let p = 0; p < len; p += 4) { const v = (prof[Math.floor(M.mod(p / size) * n)] - lo) / sp; g.fillStyle = `rgba(31,42,55,${v * 0.62 * amp * eye})`; hor ? g.fillRect(F.x, F.y + p, F.w, 4) : g.fillRect(F.x + p, F.y, 4, F.h); }
        }
        g.restore(); g.strokeStyle = "rgba(90,66,32,.4)"; g.lineWidth = 1.5; rr(g, F, 12); g.stroke();
        const R = {x: F.x + F.w + 8, y: F.y, w: stripW, h: F.h}, B = {x: F.x, y: F.y + F.h + 8, w: F.w, h: stripW}, max = 100;
        for (const q of [R, B]) { g.fillStyle = PAPER; rr(g, q, 10); g.fill(); g.strokeStyle = "rgba(90,66,32,.25)"; g.lineWidth = 1; g.stroke(); }
        const curve = (q, prof, size, vert, bad) => {
            g.save(); rr(g, q, 10); g.clip(); g.beginPath(); vert ? g.moveTo(q.x, q.y) : g.moveTo(q.x, q.y + q.h);
            const len = vert ? q.h : q.w; for (let p = 0; p <= len; p += 3) { const v = prof[Math.floor(M.mod(p / size) * n)] / max; vert ? g.lineTo(q.x + v * q.w, q.y + p) : g.lineTo(q.x + p, q.y + q.h - v * q.h); }
            vert ? g.lineTo(q.x, q.y + q.h) : g.lineTo(q.x + q.w, q.y + q.h); g.closePath(); g.fillStyle = bad ? "rgba(194,69,45,.55)" : "rgba(28,107,69,.45)"; g.fill(); g.restore();
        };
        curve(R, r.bands.row, th, true, r.bands.rows > M.GOAL.band); curve(B, r.bands.col, tw, false, r.bands.cols > M.GOAL.band);
        ui.label(g, `${fmt(r.bands.rows, 0)}`, R.x + R.w / 2, B.y + B.h / 2, {size: small ? 28 : 30, weight: 850, align: "center", color: r.bands.rows > M.GOAL.band ? RED : GREEN});
        ui.label(g, "bənd", R.x + R.w / 2, B.y + B.h / 2 + 24, {size: small ? 20 : 15, align: "center", color: MUTED});
    }

    // ── rəng yolları ──
    function ways(g) {
        const w = (A.w - 14) / 2, k = Math.max(w / (st.w * 2), A.h / (st.h * 2.4));
        ["a", "b"].forEach((way, i) => { const r = {x: A.x + i * (w + 14), y: A.y, w, h: A.h}; g.save(); rr(g, r, 14); g.clip(); pat.fill(g, way, r, r.x, r.y, k); g.restore(); g.strokeStyle = "rgba(90,66,32,.4)"; g.lineWidth = 1.5; rr(g, r, 14); g.stroke(); note(g, i ? "B: sizin" : "A: verilən", r.x + w / 2, r.y + 26); });
    }
    /** Açıqlıq (L*) cədvəli: hər rəng fondan nə qədər seçilir. */
    function tones(g, r, q) {
        const rows = q.used, h = r.h / Math.max(rows.length, 1);
        rows.forEach((c, i) => {
            const y = r.y + i * h, half = (r.w - 16) / 2;
            [[M.WAY_A, q.a[i], 0], [st.wayB, q.b[i], 1]].forEach(([way, v, s]) => { const x = r.x + s * (half + 16), bh = Math.min(h - 6, 26); g.fillStyle = "#ebe4d4"; draw.roundRect(g, x, y, half, bh, 5); g.fill(); g.fillStyle = M.DYES[way[c]]; draw.roundRect(g, x, y, Math.max(8, (half * v) / 85), bh, 5); g.fill(); g.strokeStyle = "rgba(31,42,55,.5)"; g.lineWidth = 1; g.stroke(); const lx = x + (half * M.GOAL.dL) / 85; g.strokeStyle = "#1f2a37"; g.setLineDash([3, 3]); line(g, lx, y - 2, lx, y + bh + 2); g.setLineDash([]); ui.label(g, fmt(v, 0), x + half - 5, y + bh / 2 + (small ? 8 : 6), {size: small ? 21 : 15, align: "right", color: s && v < M.GOAL.dL ? RED : INK}); });
        });
    }

    // ── rulon ──
    function rolls(g, job, c, way, k01) {
        const top = {x: A.x, y: A.y, w: A.w, h: A.h * (small ? 0.56 : 0.6)}, k = Math.min((top.w - 40) / job.wide, (top.h - 56) / job.tall), wx = top.x + (top.w - job.wide * k) / 2, wy = top.y + 38, hh = job.tall * k, sw = job.roll * k;
        sheet(g, top); ui.label(g, `${job.target === "divar" ? "Divar" : "Pərdə"} ${fmt(job.wide / 100, 2)} × ${fmt(job.tall / 100, 2)} m`, top.x + 18, top.y + 27, {size: small ? 22 : 17, weight: 800});
        c.strips.forEach((s, i) => {
            const show = M.clamp(k01 * c.strips.length - i, 0, 1); if (!show) return;
            const x = wx + i * sw, r = {x, y: wy - (1 - show) * 30, w: Math.min(sw, wx + job.wide * k - x), h: hh}, y0 = r.y - (s.start + job.trim / 2) * k;
            g.globalAlpha = show; pat.fill(g, way, r, x, y0, k); g.globalAlpha = 1;
            g.strokeStyle = c.ok ? "rgba(31,42,55,.28)" : "#e0301e"; g.lineWidth = c.ok ? 1 : 3; if (i) line(g, x, r.y, x, r.y + hh);
        });
        g.strokeStyle = "#1f2a37"; g.lineWidth = 2; g.strokeRect(wx, wy, job.wide * k, hh);
        const low = {x: A.x, y: top.y + top.h + 10, w: A.w, h: A.h - top.h - 10}; sheet(g, low);
        const n = c.rolls, rh = Math.min(small ? 54 : 46, (low.h - 48) / n - 6), kx = (low.w - 36) / job.len;
        ui.label(g, `Rulon ${fmt(job.roll / 100, 2)} × ${fmt(job.len / 100, 2)} m, lazımdır: ${n}`, low.x + 18, low.y + 28, {size: small ? 22 : 16, weight: 800});
        for (let i = 0; i < n; i++) {
            const y = low.y + 42 + i * (rh + 6), x0 = low.x + 18; g.fillStyle = "#d9b8ad"; g.fillRect(x0, y, job.len * kx, rh);
            g.save(); g.beginPath(); g.rect(x0, y, job.len * kx, rh); g.clip(); g.strokeStyle = "rgba(163,52,30,.45)"; g.lineWidth = 2; for (let q = -rh; q < job.len * kx; q += 11) line(g, x0 + q, y + rh, x0 + q + rh, y); g.restore();
            for (const s of c.strips) if (s.roll === i) { const r = {x: x0 + s.start * kx, y, w: (s.end - s.start) * kx, h: rh}; g.fillStyle = s.i % 2 ? "#a9c7b0" : "#8fb8a0"; g.fillRect(r.x, r.y, r.w, r.h); g.strokeStyle = "#1f5145"; g.lineWidth = 1.5; g.strokeRect(r.x, r.y, r.w, r.h); if (rh > 17) ui.label(g, String(s.i + 1), r.x + r.w / 2, y + rh / 2 + (small ? 8 : 6), {size: Math.min(rh - 2, small ? 22 : 17), align: "center"}); }
            g.strokeStyle = "#1f2a37"; g.lineWidth = 1.2; g.strokeRect(x0, y, job.len * kx, rh);
        }
    }

    // ── otaq ──
    function curtain(g, x, y, w, h, way, t, k, phase) {
        const src = pat.cloth(way, Math.round(w * 1.5), Math.round(h), k), n = 4, step = 2;
        for (let q = 0; q < w; q += step) {
            const a = (q / w) * n * M.TAU + phase, sway = Math.sin(t * 1.1 + q * 0.012 + phase), sx = M.clamp((q / w + 0.022 * Math.sin(a)) * src.width, 0, src.width - step * 2), drop = 2.5 * Math.sin(a + 0.6) + 2 * sway;
            g.drawImage(src, sx, 0, step * 1.5, src.height, x + q, y, step + 0.6, h + drop);
            const s = Math.cos(a + sway * 0.25); g.fillStyle = s > 0 ? `rgba(255,255,255,${s * 0.16})` : `rgba(20,20,35,${-s * 0.34})`; g.fillRect(x + q, y, step + 0.6, h + drop);
        }
    }
    function pillow(g, cx, cy, s, way, k, rot) {
        const p = () => { const a = s / 2, b = a * 0.86; g.beginPath(); g.moveTo(-a, -a); g.quadraticCurveTo(0, -b, a, -a); g.quadraticCurveTo(b, 0, a, a); g.quadraticCurveTo(0, b, -a, a); g.quadraticCurveTo(-b, 0, -a, -a); g.closePath(); };
        g.save(); g.translate(cx, cy); g.rotate(rot); g.save(); g.shadowColor = "rgba(20,15,10,.45)"; g.shadowBlur = 14; g.shadowOffsetY = 6; g.fillStyle = "#777"; p(); g.fill(); g.restore();
        g.save(); p(); g.clip(); const c = pat.cloth(way, Math.round(s), Math.round(s), k); g.drawImage(c, -s / 2, -s / 2);
        const q = g.createRadialGradient(-s * 0.15, -s * 0.2, s * 0.05, 0, 0, s * 0.75); q.addColorStop(0, "rgba(255,255,255,.28)"); q.addColorStop(0.5, "rgba(255,255,255,0)"); q.addColorStop(1, "rgba(15,15,30,.5)"); g.fillStyle = q; g.fillRect(-s, -s, 2 * s, 2 * s); g.restore();
        g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2; p(); g.stroke(); g.restore();
    }
    function room(g, r, c, t, glow, R = A) {
        const k = R.w / 424, fy = R.y + 240 * k * (small ? 1.25 : 1), floor = R.y + R.h, wall = fy - R.y;
        g.save(); rr(g, R, R === A ? 14 : 0); g.clip(); const job = M.JOBS.paper;
        c.strips.forEach((s, i) => { const x = R.x + i * job.roll * k, w = Math.min(job.roll * k, R.x + R.w - x); if (w > 0) pat.fill(g, "a", {x, y: R.y, w: w + 0.6, h: wall}, x, R.y - (s.start + job.trim / 2) * k, k); });
        const l = g.createLinearGradient(R.x, 0, R.x + R.w, 0); l.addColorStop(0, "rgba(255,240,200,.26)"); l.addColorStop(0.5, "rgba(0,0,0,0)"); l.addColorStop(1, "rgba(20,20,40,.24)"); g.fillStyle = l; g.fillRect(R.x, R.y, R.w, wall);
        g.fillStyle = "#a9794f"; g.fillRect(R.x, fy, R.w, floor - fy); g.strokeStyle = "rgba(60,30,10,.35)"; g.lineWidth = 1.5; for (let i = -6; i < 14; i++) line(g, R.x + (R.w * i) / 8, floor, R.x + R.w / 2 + ((R.w * i) / 8 - R.w / 2) * 0.72, fy); g.fillStyle = "#f7f1e4"; g.fillRect(R.x, fy - 13, R.w, 15);
        // pəncərə və pərdə
        const wx = R.x + 22 * k, wy = R.y + 22 * k, ww = 112 * k, wh = wall * 0.62; g.fillStyle = "#f7f1e4"; g.fillRect(wx, wy, ww, wh); const sky = g.createLinearGradient(0, wy, 0, wy + wh); sky.addColorStop(0, "#8fc4e6"); sky.addColorStop(1, "#e9f4f8"); g.fillStyle = sky; g.fillRect(wx + 9, wy + 9, ww - 18, wh - 18); g.fillStyle = "#f7f1e4"; g.fillRect(wx + ww / 2 - 3, wy, 6, wh);
        g.fillStyle = "#5a3d28"; draw.roundRect(g, wx - 16 * k, wy - 16, ww + 32 * k, 9, 4); g.fill(); const cw = 40 * k, ch = wall - (wy - R.y) - 8;
        curtain(g, wx - 14 * k, wy - 9, cw, ch, "b", t, k * 0.9, 0); curtain(g, wx + ww - cw + 14 * k, wy - 9, cw, ch, "b", t, k * 0.9, 1.9);
        // divan və yastıqlar
        const sx = R.x + 186 * k, sw = 214 * k, sh = 84 * k, sy = fy + 26 * k - sh; draw.shadow(g, sx + sw / 2, sy + sh + 8, sw * 0.96, 0.32);
        const body = M.DYES[M.L(st.wayB[0]) > 50 ? 12 : 1], arm = kit.fx.mix(body, "#000000", 0.16); g.fillStyle = arm; draw.roundRect(g, sx + 8 * k, sy, sw - 16 * k, sh * 0.8, 16); g.fill(); g.fillStyle = body; draw.roundRect(g, sx + 16 * k, sy + sh * 0.48, sw - 32 * k, sh * 0.34, 10); g.fill(); g.fillStyle = arm; for (const x of [sx, sx + sw - 24 * k]) { draw.roundRect(g, x, sy + sh * 0.28, 24 * k, sh * 0.66, 12); g.fill(); } g.fillRect(sx + 12 * k, sy + sh * 0.8, sw - 24 * k, sh * 0.13); g.fillStyle = "#4a3020"; for (const x of [sx + 18 * k, sx + sw - 26 * k]) g.fillRect(x, sy + sh * 0.93, 8 * k, sh * 0.12);
        const ps = 52 * k; pillow(g, sx + 56 * k, sy + sh * 0.3, ps, "b", k * 1.15, -0.1 + Math.sin(t * 0.7) * 0.006); pillow(g, sx + sw - 58 * k, sy + sh * 0.3, ps, "a", k * 1.15, 0.12);
        g.restore(); g.strokeStyle = "rgba(90,66,32,.45)"; g.lineWidth = 1.5; if (R === A) { rr(g, A, 14); g.stroke(); }
        if (glow > 0) { const s = 1 + (1 - glow) * 1.6; g.save(); g.translate(A.x + A.w * 0.62, A.y + A.h * 0.24); g.rotate(-0.14); g.scale(s, s); g.globalAlpha = Math.min(1, glow * 1.4); g.fillStyle = "rgba(251,248,241,.94)"; draw.roundRect(g, -150, -38, 300, 76, 10); g.fill(); g.strokeStyle = ACCENT; g.lineWidth = 5; g.stroke(); ui.label(g, "İstehsala hazırdır", 0, 9, {align: "center", size: 27, weight: 850, color: ACCENT}); g.restore(); }
    }
    return {background, sheet, tile, tileRect, motifIcon, field, ways, tones, rolls, room, note, line};
}
