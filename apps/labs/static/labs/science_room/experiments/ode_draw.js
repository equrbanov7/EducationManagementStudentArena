// Faza portretinin rəsmləri: axın hovuzu (hissəciklər, oxlar, nullklinlər, trayektoriyalar, zond),
// sağda sistemin canlı görünüşü (çəmən, sarkaç, radio lampası) və zaman qrafiki.
import {SYSTEMS} from "./ode_model.js";

export const P = {x: 50, y: 64, w: 660, h: 594}, C = {x: 764, y: 64, w: 396, h: 300}, S = {x: 764, y: 412, w: 396, h: 246};
export const INK = ["#ff8f66", "#ffd166", "#7fe3c4", "#8fd0ff", "#ff9db4", "#cbe86f", "#f5b8ff", "#f2efe6"];

export function createDraw(kit, stage) {
    const {draw, fx} = kit, TAU = Math.PI * 2;
    let bg = null, flow = null, fg = null, ps = [];
    const small = () => stage.canvas.width / Math.min(window.devicePixelRatio || 1, 2) < 560, fs = n => (small() ? Math.round(n * 1.75) : n);
    const text = (g, t, x, y, size, color, align = "center", w = 700) => { g.font = draw.font(fs(size), w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
    const lin = (g, x0, y0, x1, y1, c) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((v, i) => q.addColorStop(i / (c.length - 1), v)); return q; };
    const layer = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
    const X = (s, v) => P.x + (v - s.x[0]) / (s.x[1] - s.x[0]) * P.w, Y = (s, v) => P.y + P.h - (v - s.y[0]) / (s.y[1] - s.y[0]) * P.h;
    const inv = (s, q) => [s.x[0] + (q.x - P.x) / P.w * (s.x[1] - s.x[0]), s.y[0] + (P.y + P.h - q.y) / P.h * (s.y[1] - s.y[0])];

    function room(g, W, H) {
        if (!bg) {
            bg = layer(W, H); const b = bg.getContext("2d");
            b.fillStyle = lin(b, 0, 0, W, H, ["#d9d3c5", "#c6bfae", "#a89f8b"]); b.fillRect(0, 0, W, H);
            b.strokeStyle = "rgba(90,78,55,.09)"; b.lineWidth = 1; for (let i = -720; i < W; i += 26) { b.beginPath(); b.moveTo(i, 0); b.bezierCurveTo(i + 240, 260, i + 380, 420, i + 720, H); b.stroke(); }
            for (const q of [P, C, S]) {
                b.fillStyle = "rgba(50,38,18,.32)"; draw.roundRect(b, q.x - 13, q.y - 7, q.w + 34, q.h + 32, 16); b.fill();
                b.fillStyle = lin(b, q.x, q.y - 16, q.x, q.y + q.h + 16, ["#f7f8f7", "#b9c2c3", "#e6eaea", "#8c9798"]); draw.roundRect(b, q.x - 15, q.y - 15, q.w + 30, q.h + 30, 15); b.fill();
                b.strokeStyle = "rgba(40,50,52,.4)"; b.stroke();
            }
            const w = b.createRadialGradient(P.x + 200, P.y + 150, 40, P.x + P.w / 2, P.y + P.h / 2, 520); w.addColorStop(0, "#175a69"); w.addColorStop(0.55, "#0d3b4b"); w.addColorStop(1, "#072531"); b.fillStyle = w; b.fillRect(P.x, P.y, P.w, P.h);
            b.save(); b.beginPath(); b.rect(P.x, P.y, P.w, P.h); b.clip(); b.strokeStyle = "rgba(170,230,235,.05)"; b.lineWidth = 5;
            for (let i = 0; i < 40; i++) { const cx = P.x + (i * 167) % P.w, cy = P.y + (i * 251) % P.h, r = 26 + (i * 13) % 40; b.beginPath(); for (let k = 0; k <= 7; k++) { const a = k / 7 * TAU, q = r * (1 + 0.25 * Math.sin(a * 3 + i)); b.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } b.stroke(); }
            b.restore(); b.fillStyle = "#0b2a36"; b.fillRect(S.x, S.y, S.w, S.h);
        }
        g.drawImage(bg, 0, 0);
    }

    /** Suda axan işıqlı hissəciklər: hər kadr köhnə izlər solğunlaşır. */
    function stream(g, s, p, dt) {
        if (!flow) { flow = layer(P.w, P.h); fg = flow.getContext("2d"); }
        if (!ps.length) ps = Array.from({length: 430}, () => ({x: Math.random(), y: Math.random(), a: Math.random() * 2}));
        if (dt > 0) {
            fg.globalCompositeOperation = "destination-out"; fg.fillStyle = "rgba(0,0,0,.07)"; fg.fillRect(0, 0, P.w, P.h); fg.globalCompositeOperation = "source-over";
            fg.strokeStyle = "rgba(190,240,238,.5)"; fg.lineWidth = 1.5; fg.beginPath(); const w = s.x[1] - s.x[0], h = s.y[1] - s.y[0];
            for (const q of ps) {
                const [u, v] = s.f(s.x[0] + q.x * w, s.y[0] + q.y * h, p), nx = q.x + u / w * dt, ny = q.y + v / h * dt; q.a -= dt * (0.35 + Math.random() * 0.3);
                if (q.a < 0 || nx < 0 || nx > 1 || ny < 0 || ny > 1) { q.x = Math.random(); q.y = Math.random(); q.a = 1 + Math.random(); continue; }
                fg.moveTo(q.x * P.w, (1 - q.y) * P.h); fg.lineTo(nx * P.w, (1 - ny) * P.h); q.x = nx; q.y = ny;
            }
            fg.stroke();
        }
        g.drawImage(flow, P.x, P.y);
    }
    const wipe = () => { fg?.clearRect(0, 0, P.w, P.h); };

    function axes(g, s, id) {
        const L = {lv: ["dovşan x, yüz baş", "tülkü y, yüz baş"], pend: ["bucaq θ, rad", "bucaq sürəti ω, rad/s"], vdp: ["gərginlik x", "sürət y = x′"]}[id], tx = id === "lv" ? [2, 4, 6, 8, 10] : id === "pend" ? [-1, 0, 1].map(k => k * Math.PI) : [-4, -2, 0, 2, 4], ty = id === "lv" ? [1, 2, 3, 4, 5, 6] : id === "pend" ? [-6, -3, 0, 3, 6] : [-6, -4, -2, 0, 2, 4, 6];
        g.save(); g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip(); g.strokeStyle = "rgba(200,240,240,.12)"; g.lineWidth = 1; g.beginPath(); for (const v of tx) { g.moveTo(X(s, v), P.y); g.lineTo(X(s, v), P.y + P.h); } for (const v of ty) { g.moveTo(P.x, Y(s, v)); g.lineTo(P.x + P.w, Y(s, v)); } g.stroke();
        g.strokeStyle = "rgba(225,250,250,.5)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(X(s, 0) + (id === "lv" ? 1 : 0), P.y); g.lineTo(X(s, 0) + (id === "lv" ? 1 : 0), P.y + P.h); g.moveTo(P.x, Y(s, 0) - (id === "lv" ? 1 : 0)); g.lineTo(P.x + P.w, Y(s, 0) - (id === "lv" ? 1 : 0)); g.stroke(); g.restore();
        const lab = "#cfe9ea", pi = v => (Math.abs(v) < 0.01 ? "0" : v > 0 ? "π" : "−π"); for (const v of tx) text(g, id === "pend" ? pi(v) : String(v).replace("-", "−"), X(s, v) + 6, P.y + P.h - 8, 14, lab, "left");
        for (const v of ty) if (v && !(small() && v % 2) && Y(s, v) > P.y + fs(40)) text(g, String(v).replace("-", "−"), P.x + 7, Y(s, v) - 5, 14, lab, "left");
        text(g, L[0], P.x + P.w - 10, P.y + P.h - (small() ? 40 : 28), 15, "#fff1c9", "right"); text(g, L[1], P.x + 10, P.y + fs(20), 15, "#fff1c9", "left");
    }
    function arrows(g, s, p) {
        g.strokeStyle = "rgba(205,240,240,.34)"; g.lineWidth = 1.4; g.beginPath(); const kx = P.w / (s.x[1] - s.x[0]), ky = P.h / (s.y[1] - s.y[0]);
        for (let i = 0; i < 17; i++) for (let j = 0; j < 15; j++) { const x = P.x + (i + 0.5) * P.w / 17, y = P.y + (j + 0.5) * P.h / 15, [a, b] = inv(s, {x, y}), [u, v] = s.f(a, b, p), du = u * kx, dv = -v * ky, n = Math.hypot(du, dv); if (n < 1e-6) continue; const l = 13 * n / (n + 30) + 4, cx = du / n, cy = dv / n; g.moveTo(x - cx * l, y - cy * l); g.lineTo(x + cx * l, y + cy * l); g.lineTo(x + cx * l - 5 * (cx + cy * 0.6), y + cy * l - 5 * (cy - cx * 0.6)); }
        g.stroke();
    }
    /** Nullklinlər: x′ = 0 (sarı), y′ = 0 (çəhrayı). */
    function nullclines(g, s, p) {
        const line = (c, pts) => { g.strokeStyle = c; g.beginPath(); let up = true; for (const q of pts) { if (!q || Math.abs(q[1]) > 40) { up = true; continue; } const x = X(s, q[0]), y = Y(s, q[1]); if (up) g.moveTo(x, y); else g.lineTo(x, y); up = false; } g.stroke(); }, U = "#ffd98a", V = "#ff9fb8", [x0, x1] = s.x, [y0, y1] = s.y, row = f => Array.from({length: 241}, (_, i) => { const x = x0 + (x1 - x0) * i / 240; return [x, f(x)]; });
        g.save(); g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip(); g.setLineDash([9, 6]); g.lineWidth = 2.6;
        if (s.id === "lv") { line(U, [[x0, p.alpha / 0.5], [x1, p.alpha / 0.5]]); line(U, [[0.02, y0], [0.02, y1]]); line(V, [[p.gamma / 0.2, y0], [p.gamma / 0.2, y1]]); line(V, [[x0, 0.015], [x1, 0.015]]); }
        else { line(U, [[x0, 0], [x1, 0]]); if (s.id === "pend") { if (p.c > 0.01) line(V, row(x => -(9.81 / p.L) * Math.sin(x) / p.c)); else for (const k of [-1, 0, 1]) line(V, [[k * Math.PI, y0], [k * Math.PI, y1]]); } else if (p.mu > 0.01) { let sign = 0; line(V, row(x => { const d = p.mu * (1 - x * x); return x / d; }).map(q => { const n = Math.sign(1 - q[0] * q[0]); const jump = n !== sign; sign = n; return jump ? null : q; })); } else line(V, [[0, y0], [0, y1]]); }
        g.setLineDash([]); g.restore();
    }
    function trajectories(g, s, list, sel, t) {
        g.save(); g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip(); g.lineJoin = "round"; g.lineCap = "round";
        for (const tr of list) {
            g.beginPath(); let up = true; for (const q of tr.pts) { if (!q) { up = true; continue; } const x = X(s, q[0]), y = Y(s, q[1]); if (up) g.moveTo(x, y); else g.lineTo(x, y); up = false; }
            g.strokeStyle = "rgba(3,22,30,.55)"; g.lineWidth = tr === sel ? 6 : 4; g.stroke(); g.strokeStyle = tr.color; g.lineWidth = tr === sel ? 3 : 1.9; g.stroke();
            const [a, b] = tr.start, hx = X(s, tr.x), hy = Y(s, tr.y); g.strokeStyle = tr.color; g.lineWidth = 2; g.beginPath(); g.arc(X(s, a), Y(s, b), 6, 0, TAU); g.stroke();
            if (tr === sel) { const r = 13 + 4 * Math.sin(t * 4), q = g.createRadialGradient(hx, hy, 2, hx, hy, r + 8); q.addColorStop(0, fx.rgba(tr.color, 0.7)); q.addColorStop(1, fx.rgba(tr.color, 0)); g.fillStyle = q; g.beginPath(); g.arc(hx, hy, r + 8, 0, TAU); g.fill(); }
            g.fillStyle = "#fffdf5"; g.beginPath(); g.arc(hx, hy, 6, 0, TAU); g.fill(); g.fillStyle = tr.color; g.beginPath(); g.arc(hx, hy, 4, 0, TAU); g.fill();
        }
        g.restore();
    }
    function ripple(g, r) { for (const q of r) { g.strokeStyle = `rgba(230,252,252,${0.7 * (1 - q.t)})`; g.lineWidth = 2.5 * (1 - q.t) + 0.4; for (const k of [1, 0.6]) { g.beginPath(); g.ellipse(q.x, q.y, 54 * q.t * k, 54 * q.t * k, 0, 0, TAU); g.stroke(); } } }

    /** Zond: böyüdücü halqa, içində yerli axın (tarazlıqda xəttiləşdirilmiş sistem) və məxsusi istiqamətlər. */
    function probe(g, s, p, z, eq, hot, t) {
        const x = X(s, z.x), y = Y(s, z.y), r = 48, kx = P.w / (s.x[1] - s.x[0]), ky = P.h / (s.y[1] - s.y[0]), J = eq ? s.J(eq.x, eq.y, p) : null;
        g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.arc(x + 4, y + 7, r + 7, 0, TAU); g.fill(); g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip(); g.fillStyle = "rgba(8,40,52,.88)"; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.lineWidth = 1.7;
        for (let i = 0; i < 12; i++) {
            const a = i / 12 * TAU; let u = Math.cos(a) * r * (i % 2 ? 0.95 : 0.45), v = Math.sin(a) * r * (i % 2 ? 0.95 : 0.45); g.strokeStyle = i % 2 ? "#8fe0e6" : "#ffe3a3"; g.beginPath(); g.moveTo(x + u, y + v);
            const f0 = s.f(z.x, z.y, p); let l = 0; const step = () => { let du, dv; if (J) { const dx = u / kx, dy = -v / ky; du = (J[0] * dx + J[1] * dy) * kx; dv = -(J[2] * dx + J[3] * dy) * ky; } else { du = f0[0] * kx; dv = -f0[1] * ky; } const n = Math.hypot(du, dv) || 1; u += du / n * 1.6; v += dv / n * 1.6; l++; };
            const N = 9 + Math.floor((t * 14 + i * 5) % 16); while (l < N) { step(); g.lineTo(x + u, y + v); } g.stroke(); g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(x + u, y + v, 2.4, 0, TAU); g.fill();
        }
        if (eq && eq.im === 0) for (const l of [eq.l1, eq.l2]) { let a = J[1], b = l - J[0]; if (Math.hypot(a, b) < 1e-6) { a = l - J[3]; b = J[2]; } if (Math.hypot(a, b) < 1e-6) { a = l === eq.l1 ? 1 : 0; b = 1 - a; } const u = a * kx, v = -b * ky, n = Math.hypot(u, v); g.strokeStyle = l > 0 ? "#ff7f6b" : "#7dffc0"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x - u / n * r, y - v / n * r); g.lineTo(x + u / n * r, y + v / n * r); g.stroke(); }
        g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill(); g.restore();
        g.strokeStyle = lin(g, x - r, y - r, x + r, y + r, ["#fff0c2", "#c08a35", "#6d4715", "#e9bf6a"]); g.lineWidth = hot ? 10 : 8; g.beginPath(); g.arc(x, y, r + 3, 0, TAU); g.stroke();
        if (eq) { g.strokeStyle = `rgba(150,255,205,${0.55 + 0.35 * Math.sin(t * 5)})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r + 11, 0, TAU); g.stroke(); }
    }
    function marks(g, s, list, z) { for (const m of list) { const o = Math.hypot(m.x - z.x, m.y - z.y) < 1e-6 ? 66 : 14; const x = X(s, m.x), y = Y(s, m.y); if (x < P.x - 2 || x > P.x + P.w + 2) continue; g.fillStyle = "#072531"; g.strokeStyle = "#9dffd0"; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); g.stroke(); const right = x < P.x + P.w - fs(90); draw.tag(g, m.name, x + (right ? o : -o), Math.max(P.y + 40, Math.min(P.y + P.h - 50, y - 24)), {align: right ? "left" : "right", size: fs(14), bg: "#e6fff4", color: "#0b4632"}); } }

    // ── canlı görünüş ─────────────────────────────────────────────────────
    function rabbit(g, x, y, k, hop, dir) { g.save(); g.translate(x, y - hop); g.scale(k * dir, k); g.fillStyle = "#f4efe6"; g.strokeStyle = "rgba(90,70,50,.55)"; g.lineWidth = 1; g.beginPath(); g.ellipse(0, -7, 10, 7, 0, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.arc(9, -13, 5, 0, TAU); g.fill(); g.stroke(); for (const e of [-0.35, 0.05]) { g.beginPath(); g.ellipse(7 + e * 9, -22, 2, 7, e, 0, TAU); g.fill(); g.stroke(); } g.beginPath(); g.arc(-10, -8, 3, 0, TAU); g.fill(); g.fillStyle = "#3a2a20"; g.beginPath(); g.arc(11, -14, 1.1, 0, TAU); g.fill(); g.restore(); }
    function foxy(g, x, y, k, leg, dir) { g.save(); g.translate(x, y); g.scale(k * dir, k); g.fillStyle = "#6b2f16"; for (const q of [-9, -5, 6, 10]) g.fillRect(q + Math.sin(leg + q) * 2.5, -7, 2.6, 8); g.fillStyle = "#d9682b"; g.beginPath(); g.ellipse(0, -11, 14, 6, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(-12, -13); g.quadraticCurveTo(-28, -22, -30, -8); g.quadraticCurveTo(-22, -6, -12, -9); g.fill(); g.fillStyle = "#fff4e6"; g.beginPath(); g.arc(-28, -10, 3, 0, TAU); g.fill(); g.fillStyle = "#d9682b"; g.beginPath(); g.moveTo(10, -20); g.lineTo(12, -27); g.lineTo(16, -21); g.lineTo(26, -13); g.lineTo(12, -10); g.fill(); g.fillStyle = "#241510"; g.beginPath(); g.arc(25, -13, 1.6, 0, TAU); g.arc(17, -17, 1.1, 0, TAU); g.fill(); g.restore(); }
    function meadow(g, tr, t) {
        const {x, y, w, h} = C; g.fillStyle = lin(g, 0, y, 0, y + h, ["#8ecbe8", "#d8eef2", "#cfe3b0"]); g.fillRect(x, y, w, h); g.fillStyle = "#fff6cf"; g.beginPath(); g.arc(x + 330, y + 48, 22, 0, TAU); g.fill();
        g.fillStyle = "#9cc08a"; g.beginPath(); g.moveTo(x, y + 130); g.quadraticCurveTo(x + 110, y + 70, x + 230, y + 126); g.quadraticCurveTo(x + 330, y + 86, x + w, y + 120); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.fill(); g.fillStyle = lin(g, 0, y + 120, 0, y + h, ["#8fbf66", "#4e8a3e"]); g.beginPath(); g.moveTo(x, y + 142); g.quadraticCurveTo(x + 200, y + 116, x + w, y + 146); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.fill();
        g.strokeStyle = "rgba(35,80,30,.45)"; g.lineWidth = 1.4; g.beginPath(); for (let i = 0; i < 70; i++) { const a = x + (i * 83) % w, b = y + 156 + (i * 47) % 138; g.moveTo(a, b); g.lineTo(a + Math.sin(t + i) * 1.5 - 1, b - 7); } g.stroke();
        const nr = tr ? Math.min(44, Math.round(tr.x * 3)) : 0, nf = tr ? Math.min(20, Math.round(tr.y * 3)) : 0, all = [];
        for (let i = 0; i < nr; i++) { const z = (i * 0.618) % 1, sp = 0.12 + (i % 5) * 0.03, a = t * sp + i * 1.7; all.push([y + 160 + z * 130, 0, x + 24 + (0.5 + 0.5 * Math.sin(a + i * 2.4)) * (w - 48), Math.cos(a + i * 2.4) > 0 ? 1 : -1, Math.abs(Math.sin(t * 5 + i)) * 7]); }
        for (let i = 0; i < nf; i++) { const z = (i * 0.618 + 0.3) % 1, a = t * (0.25 + (i % 4) * 0.04) + i * 2.1; all.push([y + 162 + z * 128, 1, x + 34 + (0.5 + 0.5 * Math.sin(a)) * (w - 68), Math.cos(a) > 0 ? 1 : -1, t * 12 + i]); }
        all.sort((a, b) => a[0] - b[0]); for (const q of all) { const k = 0.7 + (q[0] - y - 160) / 300; if (q[1]) foxy(g, q[2], q[0], k, q[4], q[3]); else rabbit(g, q[2], q[0], k, q[4], q[3]); }
        const f = v => kit.fmt(v * 100, 0); draw.tag(g, `Dovşan: ${tr ? f(tr.x) : "—"}`, x + 10, y + 12 + fs(12), {align: "left", size: fs(15), color: "#7a3413"}); draw.tag(g, `Tülkü: ${tr ? f(tr.y) : "—"}`, x + w - 10, y + 12 + fs(12), {align: "right", size: fs(15), color: "#0d3b66"});
    }
    function pendulum(g, tr, p) {
        const {x, y, w, h} = C, cx = x + w / 2, cy = y + 150, l = 62 + p.L * 14, a = tr ? tr.x : 0; g.fillStyle = lin(g, x, y, x + w, y + h, ["#efe6d3", "#d8c7a6"]); g.fillRect(x, y, w, h);
        g.strokeStyle = "rgba(90,60,25,.3)"; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, l, 0, TAU); g.stroke(); for (let i = 0; i < 24; i++) { const q = i / 24 * TAU; g.beginPath(); g.moveTo(cx + Math.cos(q) * (l + 16), cy + Math.sin(q) * (l + 16)); g.lineTo(cx + Math.cos(q) * (l + (i % 6 ? 21 : 26)), cy + Math.sin(q) * (l + (i % 6 ? 21 : 26))); g.stroke(); }
        const bx = cx + Math.sin(a) * l, by = cy + Math.cos(a) * l; g.strokeStyle = "rgba(60,35,10,.2)"; g.lineWidth = 9; g.beginPath(); g.moveTo(cx + 7, cy + 9); g.lineTo(bx + 7, by + 9); g.stroke();
        g.strokeStyle = "#5f6b72"; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); g.moveTo(cx, cy); g.lineTo(bx, by); g.stroke(); g.strokeStyle = "#dfe6e9"; g.lineWidth = 2; g.stroke();
        const q = g.createRadialGradient(bx - 6, by - 7, 2, bx, by, 20); q.addColorStop(0, "#fff0c4"); q.addColorStop(0.45, "#d59a3c"); q.addColorStop(1, "#7a4a12"); g.fillStyle = q; g.beginPath(); g.arc(bx, by, 19, 0, TAU); g.fill(); g.fillStyle = "#3d484e"; g.beginPath(); g.arc(cx, cy, 9, 0, TAU); g.fill(); g.fillStyle = "#aab6bb"; g.beginPath(); g.arc(cx - 2, cy - 2, 3.5, 0, TAU); g.fill();
        if (tr) { const th = Math.atan2(Math.sin(a), Math.cos(a)) * 180 / Math.PI; draw.tag(g, `θ = ${kit.fmt(th, 0).replace("-", "−")}°`, x + 10, y + 12 + fs(12), {align: "left", size: fs(15)}); } if (tr?.rotates) draw.tag(g, "fırlanır", x + w - 10, y + 12 + fs(12), {align: "right", size: fs(15), color: "#9a3412"});
    }
    function lamp(g, tr, t) {
        const {x, y, w, h} = C, cx = x + 128, k = tr ? fx.clamp((tr.x + 2.2) / 4.4, 0, 1) : 0.1; g.fillStyle = lin(g, x, y, x, y + h, ["#3a2a20", "#1d1410"]); g.fillRect(x, y, w, h); g.fillStyle = lin(g, x, y + 236, x, y + h, ["#8a5a33", "#4b2d17"]); g.fillRect(x, y + 236, w, 64);
        const hal = g.createRadialGradient(cx, y + 150, 5, cx, y + 150, 150); hal.addColorStop(0, `rgba(255,176,82,${0.7 * k})`); hal.addColorStop(1, "rgba(255,150,60,0)"); g.fillStyle = hal; g.fillRect(x, y, 290, h);
        g.fillStyle = "#15100d"; draw.roundRect(g, cx - 44, y + 222, 88, 32, 6); g.fill(); g.fillStyle = `rgba(255,214,160,${0.12 + 0.25 * k})`; g.beginPath(); g.moveTo(cx - 38, y + 222); g.lineTo(cx - 38, y + 96); g.quadraticCurveTo(cx - 38, y + 52, cx, y + 48); g.quadraticCurveTo(cx + 38, y + 52, cx + 38, y + 96); g.lineTo(cx + 38, y + 222); g.fill(); g.strokeStyle = "rgba(255,240,220,.6)"; g.lineWidth = 2; g.stroke();
        g.fillStyle = "#6d7276"; g.fillRect(cx - 27, y + 112, 9, 84); g.fillRect(cx + 18, y + 112, 9, 84); g.strokeStyle = "#a9afb3"; g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i < 10; i++) { g.moveTo(cx - 14, y + 118 + i * 8); g.lineTo(cx + 14, y + 118 + i * 8); } g.stroke(); g.strokeStyle = fx.mix("#7a2b0d", "#fff0b8", k); g.lineWidth = 4; g.beginPath(); g.moveTo(cx - 6, y + 204); g.lineTo(cx, y + 104); g.lineTo(cx + 6, y + 204); g.stroke();
        const mx = x + 306, my = y + 176; g.fillStyle = "#f3ead6"; g.beginPath(); g.arc(mx, my, 74, 0, TAU); g.fill(); g.strokeStyle = "#0f0b08"; g.lineWidth = 7; g.stroke(); g.strokeStyle = "#4a3a2c"; g.lineWidth = 2; for (let i = -3; i <= 3; i++) { const a = -Math.PI / 2 + i * 0.36; g.beginPath(); g.moveTo(mx + Math.cos(a) * 56, my + 22 + Math.sin(a) * 66); g.lineTo(mx + Math.cos(a) * 62, my + 22 + Math.sin(a) * 74); g.stroke(); }
        const a = -Math.PI / 2 + fx.clamp(tr ? tr.x : 0, -3.2, 3.2) * 0.36; g.strokeStyle = "#b3261e"; g.lineWidth = 3; g.beginPath(); g.moveTo(mx, my + 26); g.lineTo(mx + Math.cos(a) * 60, my + 26 + Math.sin(a) * 68); g.stroke(); g.fillStyle = "#2b211a"; g.beginPath(); g.arc(mx, my + 26, 7, 0, TAU); g.fill(); text(g, `x = ${tr ? kit.fmt(tr.x, 1).replace("-", "−") : "—"}`, mx, my + 58, 15, "#2b211a");
        draw.tag(g, "Lampalı generator", x + 10, y + 12 + fs(12), {align: "left", size: fs(15)});
    }
    const live = (g, id, tr, p, t) => { g.save(); g.beginPath(); g.rect(C.x, C.y, C.w, C.h); g.clip(); if (id === "lv") meadow(g, tr, t); else if (id === "pend") pendulum(g, tr, p); else lamp(g, tr, t); g.restore(); };

    /** Zaman qrafiki: x(t) və y(t), son `win` vahid vaxt. */
    function series(g, id, hist, win) {
        const s = SYSTEMS[id], {x, y, w, h} = S, t1 = Math.max(win, hist.length ? hist.at(-1)[0] : 0), t0 = t1 - win, X1 = t => x + 14 + (t - t0) / win * (w - 28), top = id === "lv" ? hist.reduce((a, q) => Math.max(a, q[1], q[2]), 6) : Math.max(s.x[1], s.y[1]), low = Math.min(s.x[0], s.y[0]), Y1 = v => y + h - fs(26) - (v - low) / (top - low) * (h - fs(30) - fs(30));
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.strokeStyle = "rgba(190,230,235,.22)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, Y1(0)); g.lineTo(x + w, Y1(0)); g.stroke();
        for (const [k, c] of [[1, "#ffab7f"], [2, "#8fd0ff"]]) { g.strokeStyle = c; g.lineWidth = 2.6; g.beginPath(); let up = true; for (const q of hist) { if (q[0] < t0) continue; if (q[3]) up = true; if (up) g.moveTo(X1(q[0]), Y1(q[k])); else g.lineTo(X1(q[0]), Y1(q[k])); up = false; } g.stroke(); }
        g.restore(); const n = {lv: ["dovşan x", "tülkü y"], pend: ["θ(t)", "ω(t)"], vdp: ["x(t)", "y(t)"]}[id]; text(g, n[0], x + 14, y + fs(20), 15, "#ffab7f", "left"); text(g, n[1], x + (small() ? 170 : 110), y + fs(20), 15, "#8fd0ff", "left"); text(g, id === "lv" ? "vaxt, ay" : id === "pend" ? "vaxt, s" : "vaxt", x + w - 12, y + h - 8, 14, "#cfe9ea", "right"); if (!hist.length) text(g, "Nöqtə atın", x + w / 2, y + h / 2, 17, "#cfe9ea");
    }
    return {room, stream, wipe, axes, arrows, nullclines, trajectories, ripple, probe, marks, live, series, X, Y, inv};
}
