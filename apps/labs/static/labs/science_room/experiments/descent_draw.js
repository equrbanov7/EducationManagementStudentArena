// Qradiyent enişi — rəsm: sübh səması, 3 ölçülü itki relyefi (proyeksiya, işıq, hündürlük xətləri,
// torpaq kəsiyi), kürəcik, yollar, düzbucaqlı xəritə və optimallaşdırıcı lövhəsi.
export const COL = {gd: "#ffcf5c", mom: "#ff7a6b", adam: "#6fd3ff", sgd: "#c9a2ff"};
export const NAME = {gd: "Adi enmə (GD)", mom: "Momentum", adam: "Adam", sgd: "Küylü SGD"};
export const RIGHT = {x: 944, w: 236, rowY: 70, rowH: 58, btnY: 316, map: {x: 944, y: 376, w: 236, h: 236}};
const TAU = Math.PI * 2, N = 60, HS = 0.78, BASE = -0.1, SCENE = {cx: 470, cy: 376, S: 236, D: 6};
const HYPSO = [[0, [30, 98, 118]], [0.08, [52, 138, 128]], [0.25, [132, 176, 112]], [0.48, [226, 184, 108]], [0.74, [214, 122, 104]], [1, [255, 240, 226]]];
function hypso(h) { let i = 0; while (i < HYPSO.length - 2 && h > HYPSO[i + 1][0]) i++; const [a, p] = HYPSO[i], [b, q] = HYPSO[i + 1], t = Math.max(0, Math.min(1, (h - a) / (b - a))); return [0, 1, 2].map(k => p[k] + (q[k] - p[k]) * t); }
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
/** İtkini 0…1 hündürlüyə çevirir (p < 1 — dik divarlar sıxılır). */
function heightFn(fn) { const [x0, x1, y0, y1] = fn.dom; let top = 0; for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) top = Math.max(top, fn.f(x0 + ((x1 - x0) * i) / 40, y0 + ((y1 - y0) * j) / 40) - fn.f0); return (x, y) => Math.pow(Math.max(0, Math.min(1, (fn.f(x, y) - fn.f0) / top)), fn.p); }
/** Hündürlük xəttinin xana daxilindəki parçaları (marching squares). */
function crossings(a, b, c, d, L) { const p = []; const e = (u, v, x1, y1, x2, y2) => { if (u < L !== v < L) { const t = (L - u) / (v - u); p.push(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t); } }; e(a, b, 0, 0, 1, 0); e(b, c, 1, 0, 1, 1); e(c, d, 1, 1, 0, 1); e(d, a, 0, 1, 0, 0); return p; }

export function createDraw(kit) {
    const {draw, fx, fmt} = kit, {mix} = fx;
    const text = (g, s, x, y, size = 14, color = "#fff", align = "left", weight = 650) => { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };
    const card = (g, x, y, w, h, r = 14, fill = "rgba(24,22,44,.82)", line = "rgba(255,255,255,.16)") => { g.fillStyle = fill; draw.roundRect(g, x, y, w, h, r); g.fill(); g.strokeStyle = line; g.lineWidth = 1.2; g.stroke(); };
    const num = v => (!Number.isFinite(v) ? "∞" : v >= 1000 ? "> 1000" : v < 0.0005 ? "< 0,0005" : fmt(v, v < 1 ? 4 : 2));
    let sky = null;
    function paintSky(W, H) {
        const c = canvas(W, H), g = c.getContext("2d"), q = g.createLinearGradient(0, 0, 0, H);
        for (const [t, s] of [[0, "#1d2850"], [0.18, "#4b4a7c"], [0.34, "#a56f86"], [0.45, "#f0a884"], [0.52, "#ffd9a8"], [0.6, "#d9a295"], [0.78, "#7c6484"], [1, "#372f54"]]) q.addColorStop(t, s);
        g.fillStyle = q; g.fillRect(0, 0, W, H);
        const s = g.createRadialGradient(150, 352, 4, 150, 352, 330); s.addColorStop(0, "rgba(255,250,225,1)"); s.addColorStop(0.08, "rgba(255,238,190,.95)"); s.addColorStop(0.12, "rgba(255,214,150,.5)"); s.addColorStop(1, "rgba(255,190,130,0)"); g.fillStyle = s; g.fillRect(0, 0, 620, 700);
        let a = 7; const rnd = () => (a = (a * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.5})`; g.fillRect(rnd() * W, rnd() * 150, 1.6, 1.6); }
        [["#b9808d", 372, 30], ["#8f6b86", 396, 42], ["#6c5878", 430, 34]].forEach(([col, y, h], k) => { g.fillStyle = col; g.globalAlpha = 0.8; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 8) g.lineTo(x, y - h * (0.5 + 0.5 * Math.sin(x * 0.011 * (k + 1) + k * 2)) - h * 0.5 * Math.abs(Math.sin(x * 0.027 + k)) - 4 * Math.sin(x * 0.09)); g.lineTo(W, H); g.fill(); });
        g.globalAlpha = 1; const m = g.createLinearGradient(0, 400, 0, H); m.addColorStop(0, "rgba(255,214,188,.55)"); m.addColorStop(0.3, "rgba(168,128,152,.75)"); m.addColorStop(1, "rgba(48,40,76,1)"); g.fillStyle = m; g.fillRect(0, 400, W, H - 400);
        for (let i = 0; i < 26; i++) { const x = rnd() * W, y = 430 + rnd() * 260, w = 160 + rnd() * 260, b = g.createRadialGradient(0, 0, 0, 0, 0, 1); b.addColorStop(0, "rgba(255,226,210,.16)"); b.addColorStop(1, "rgba(255,226,210,0)"); g.save(); g.translate(x, y); g.scale(w, 26); g.fillStyle = b; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.restore(); }
        return c;
    }

    // ── relyef ───────────────────────────────────────────────────────
    let T = null, layer = null, key = "", view = {yaw: 0.6, pitch: 0.62};
    function terrain(fn, id) {
        if (T?.id === id) return T;
        const h01 = heightFn(fn), [x0, x1, y0, y1] = fn.dom, H = new Float32Array((N + 1) * (N + 1)), col = [], nrm = [], iso = [];
        for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = h01(x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N);
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const a = H[j * (N + 1) + i], b = H[j * (N + 1) + i + 1], c = H[(j + 1) * (N + 1) + i + 1], d = H[(j + 1) * (N + 1) + i], s = 2 / N, nx = (-(b + c - a - d) * HS) / (2 * s), ny = (-(c + d - a - b) * HS) / (2 * s), l = Math.hypot(nx, ny, 1);
            col.push(hypso((a + b + c + d) / 4)); nrm.push([nx / l, ny / l, 1 / l]);
            const seg = []; for (let k = 1; k < 16; k++) { const p = crossings(a, b, c, d, k / 16); if (p.length === 4) seg.push([p, k / 16]); } iso.push(seg);
        }
        T = {id, fn, H, col, nrm, iso, dom: fn.dom, h01}; key = ""; return T;
    }
    const hAt = (u, v) => { const x = Math.max(0, Math.min(N - 1e-4, ((u + 1) / 2) * N)), y = Math.max(0, Math.min(N - 1e-4, ((v + 1) / 2) * N)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, H = T.H, w = N + 1; return (H[j * w + i] * (1 - a) + H[j * w + i + 1] * a) * (1 - b) + (H[(j + 1) * w + i] * (1 - a) + H[(j + 1) * w + i + 1] * a) * b; };
    function proj(u, v, z) {
        const c = Math.cos(view.yaw), s = Math.sin(view.yaw), x = u * c - v * s, y = u * s + v * c, sp = Math.sin(view.pitch), cp = Math.cos(view.pitch), p = SCENE.D / (SCENE.D + y * cp - z * sp);
        return {x: SCENE.cx + SCENE.S * x * p, y: SCENE.cy - SCENE.S * (y * sp + (z - 0.3) * cp) * p, p};
    }
    const uv = (x, y) => { const [x0, x1, y0, y1] = T.dom; return [((x - x0) / (x1 - x0)) * 2 - 1, ((y - y0) / (y1 - y0)) * 2 - 1]; };
    /** Nöqtə (x, y) səthin üstündə: ekranda yeri və dağın arxasında qalıb-qalmaması. */
    function place(x, y, lift = 0.012) {
        const [u, v] = uv(x, y), cu = Math.max(-1.25, Math.min(1.25, u)), cv = Math.max(-1.25, Math.min(1.25, v)), z = hAt(cu, cv) * HS + lift, q = proj(cu, cv, z), c = Math.cos(view.yaw), s = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
        const ex = -SCENE.D * cp * s - cu, ey = -SCENE.D * cp * c - cv, ez = SCENE.D * sp + 0.3 - z, el = Math.hypot(ex, ey, ez);
        q.hid = false; for (let t = 0.09; t < 1.2; t += 0.06) { const a = cu + (ex / el) * t, b = cv + (ey / el) * t; if (Math.abs(a) > 1 || Math.abs(b) > 1) break; if (hAt(a, b) * HS > z + (ez / el) * t + 0.03) { q.hid = true; break; } }
        return q;
    }
    function paintTerrain(g) {
        const P = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) P.push(proj((i / N) * 2 - 1, (j / N) * 2 - 1, T.H[j * (N + 1) + i] * HS));
        const c = Math.cos(view.yaw), s = Math.sin(view.yaw), w = N + 1, is = Array.from({length: N}, (_, i) => (s > 0 ? N - 1 - i : i)), js = Array.from({length: N}, (_, j) => (c > 0 ? N - 1 - j : j));
        const sh = proj(0, 0, BASE - 0.05), q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, "rgba(30,20,50,.5)"); q.addColorStop(1, "rgba(30,20,50,0)"); g.save(); g.translate(sh.x, sh.y + 26); g.scale(430, 170); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.restore();
        g.lineJoin = "round";
        for (const j of js) for (const i of is) {
            const k = j * N + i, a = P[j * w + i], b = P[j * w + i + 1], d = P[(j + 1) * w + i + 1], e = P[(j + 1) * w + i], n = T.nrm[k], nx = n[0] * c - n[1] * s, ny = n[0] * s + n[1] * c, L = Math.max(0, -0.68 * nx - 0.28 * ny + 0.62 * n[2]), C = T.col[k];
            const f = `rgb(${Math.min(255, C[0] * (0.5 + 0.86 * L)) | 0},${Math.min(255, C[1] * (0.53 + 0.7 * L)) | 0},${Math.min(255, C[2] * (0.68 + 0.46 * L)) | 0})`;
            g.fillStyle = f; g.strokeStyle = f; g.lineWidth = 1; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(d.x, d.y); g.lineTo(e.x, e.y); g.closePath(); g.fill(); g.stroke();
            if (T.iso[k].length) { g.strokeStyle = "rgba(255,255,255,.42)"; g.lineWidth = 1.1; g.beginPath(); for (const [m, h] of T.iso[k]) { const p1 = proj(((i + m[0]) / N) * 2 - 1, ((j + m[1]) / N) * 2 - 1, h * HS + 0.004), p2 = proj(((i + m[2]) / N) * 2 - 1, ((j + m[3]) / N) * 2 - 1, h * HS + 0.004); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); } g.stroke(); }
        }
        // ön divarlar: torpağın kəsiyi
        for (const [ax, sg] of [["u", -1], ["u", 1], ["v", -1], ["v", 1]]) {
            const front = ax === "u" ? sg * s : sg * c; if (front >= -0.02) continue;
            const edge = Array.from({length: N + 1}, (_, k) => { const t = (k / N) * 2 - 1; return ax === "u" ? [sg, t] : [t, sg]; }), top = edge.map(([u, v]) => proj(u, v, hAt(u, v) * HS)), bot = edge.map(([u, v]) => proj(u, v, BASE)), lit = ax === "u" ? -sg * c : sg * s;
            const k = 0.5 + 0.5 * Math.max(0, lit); g.beginPath(); top.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); bot.reverse().forEach(p => g.lineTo(p.x, p.y)); g.closePath();
            const y0 = Math.min(...top.map(p => p.y)), y1 = Math.max(...bot.map(p => p.y)), gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, mix("#2b1c2c", "#b98263", k)); gr.addColorStop(1, mix("#1c1328", "#5e3b48", k)); g.fillStyle = gr; g.fill();
            g.save(); g.clip(); for (let m = 1; m < 7; m++) { g.strokeStyle = m % 2 ? "rgba(255,220,180,.13)" : "rgba(20,10,30,.2)"; g.lineWidth = 5; g.beginPath(); edge.forEach(([u, v], i) => { const p = proj(u, v, BASE + m * 0.15 + 0.015 * Math.sin(i * 0.35 + m)); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }); g.stroke(); } g.restore();
            g.strokeStyle = "rgba(255,240,220,.6)"; g.lineWidth = 1.6; g.beginPath(); top.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
        }
    }
    // ── xəritə ───────────────────────────────────────────────────────
    const maps = {};
    function map(fn, id, px) {
        const k = px; if (maps[k]?.id === id) return maps[k].c;
        const c = canvas(px, px), g = c.getContext("2d"), im = g.createImageData(px, px), h01 = heightFn(fn), [x0, x1, y0, y1] = fn.dom, n = 80, H = [];
        for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) { const h = h01(x0 + ((x1 - x0) * i) / px, y1 - ((y1 - y0) * j) / px), q = hypso(h), o = (j * px + i) * 4; im.data[o] = q[0] * 0.82; im.data[o + 1] = q[1] * 0.82; im.data[o + 2] = q[2] * 0.86; im.data[o + 3] = 255; }
        g.putImageData(im, 0, 0);
        for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) H.push(h01(x0 + ((x1 - x0) * i) / n, y1 - ((y1 - y0) * j) / n));
        g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = px / 260; g.beginPath(); const z = px / n;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let l = 1; l < 16; l++) { const p = crossings(H[j * (n + 1) + i], H[j * (n + 1) + i + 1], H[(j + 1) * (n + 1) + i + 1], H[(j + 1) * (n + 1) + i], l / 16); if (p.length === 4) { g.moveTo((i + p[0]) * z, (j + p[1]) * z); g.lineTo((i + p[2]) * z, (j + p[3]) * z); } }
        g.stroke(); maps[k] = {id, c}; return c;
    }
    const onMap = (R, fn, x, y) => { const [x0, x1, y0, y1] = fn.dom; return {x: R.x + ((x - x0) / (x1 - x0)) * R.w, y: R.y + ((y1 - y) / (y1 - y0)) * R.h}; };
    const fromMap = (R, fn, p) => { const [x0, x1, y0, y1] = fn.dom, c = (v, a, b) => Math.max(a, Math.min(b, v)); return [c(x0 + ((p.x - R.x) / R.w) * (x1 - x0), x0, x1), c(y1 - ((p.y - R.y) / R.h) * (y1 - y0), y0, y1)]; };

    return {
        text, card, num, map, onMap, fromMap, place, terrain,
        sky(g, W, H) { if (!sky) sky = paintSky(W, H); g.drawImage(sky, 0, 0); },
        /** Relyef yalnız bucaq və ya səth dəyişəndə yenidən çəkilir. */
        land(g, fn, id, v, W, H) {
            terrain(fn, id); view = {yaw: v.yaw, pitch: v.pitch}; const k = `${id}|${v.yaw.toFixed(4)}|${v.pitch.toFixed(4)}`;
            if (!layer) { layer = canvas(W * 1.5, H * 1.5); layer.getContext("2d").scale(1.5, 1.5); }
            if (key !== k) { const q = layer.getContext("2d"); q.clearRect(0, 0, W, H); paintTerrain(q); key = k; }
            g.drawImage(layer, 0, 0, W, H);
        },
        trail(g, r, upto, color, alpha = 1) {
            const pts = []; const lim = Math.min(r.path.length - 1, Math.ceil(upto));
            for (let i = 0; i <= lim; i++) {
                const a = r.path[i], b = r.path[i + 1]; if (!Number.isFinite(a[0] + a[1])) break; const q = place(a[0], a[1]); q.node = true; pts.push(q);
                if (i < upto && b && Number.isFinite(b[0] + b[1])) { const k = Math.min(1, upto - i), d = Math.hypot(...uv(a[0], a[1]).map((t, m) => t - uv(b[0], b[1])[m])), n = Math.min(14, Math.ceil(d / 0.07)); for (let m = 1; m <= n; m++) if (m < n || k < 1) pts.push(place(a[0] + ((b[0] - a[0]) * m * k) / n, a[1] + ((b[1] - a[1]) * m * k) / n)); }
            }
            g.lineCap = "round"; g.lineJoin = "round";
            for (const [w, c, al] of [[5, "#1b1430", 0.5], [2.6, color, 1]]) { g.strokeStyle = c; g.lineWidth = w; let last = null; for (let i = 1; i < pts.length; i++) { const h = pts[i].hid; if (h !== last) { if (last !== null) g.stroke(); g.globalAlpha = alpha * al * (h ? 0.28 : 1); g.beginPath(); g.moveTo(pts[i - 1].x, pts[i - 1].y); last = h; } g.lineTo(pts[i].x, pts[i].y); } if (last !== null) g.stroke(); }
            if (lim < 90) for (const p of pts) if (p.node && !p.hid) { g.globalAlpha = alpha; g.fillStyle = "#fff"; g.beginPath(); g.arc(p.x, p.y, 2.3, 0, TAU); g.fill(); }
            g.globalAlpha = 1;
        },
        ball(g, x, y, color, roll) {
            const q = place(x, y, 0), r = 13 * q.p, a = q.hid ? 0.45 : 1; g.globalAlpha = a;
            g.fillStyle = "rgba(20,10,35,.45)"; g.beginPath(); g.ellipse(q.x + 5, q.y + 1, r * 1.05, r * 0.42, 0, 0, TAU); g.fill();
            const cy = q.y - r * 0.92, s = g.createRadialGradient(q.x - r * 0.4, cy - r * 0.45, r * 0.08, q.x, cy, r); s.addColorStop(0, "#ffffff"); s.addColorStop(0.28, mix(color, "#ffffff", 0.35)); s.addColorStop(0.7, color); s.addColorStop(1, mix(color, "#1a1030", 0.6)); g.fillStyle = s; g.beginPath(); g.arc(q.x, cy, r, 0, TAU); g.fill();
            g.save(); g.beginPath(); g.arc(q.x, cy, r, 0, TAU); g.clip(); g.strokeStyle = mix(color, "#1a1030", 0.45); g.lineWidth = 2.4; g.beginPath(); g.ellipse(q.x, cy, r * Math.abs(Math.cos(roll)) + 0.5, r * 1.02, 0.6, 0, TAU); g.stroke(); g.restore();
            g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(q.x - r * 0.38, cy - r * 0.42, r * 0.2, 0, TAU); g.fill(); g.globalAlpha = 1; return {x: q.x, y: cy, r};
        },
        flag(g, x, y, label, color, t) {
            const q = place(x, y, 0); g.globalAlpha = q.hid ? 0.5 : 1; g.strokeStyle = "#fff8ec"; g.lineWidth = 2.6; g.lineCap = "round"; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x, q.y - 50); g.stroke();
            g.fillStyle = color; g.beginPath(); g.moveTo(q.x + 1, q.y - 50); for (let i = 1; i <= 8; i++) g.lineTo(q.x + 1 + i * 3.6, q.y - 50 + Math.sin(t * 5 - i * 0.7) * i * 0.35 + i * 0.5); for (let i = 8; i >= 0; i--) g.lineTo(q.x + 1 + i * 3.6, q.y - 34 + Math.sin(t * 5 - i * 0.7) * i * 0.35 - i * 0.5); g.closePath(); g.fill(); g.globalAlpha = 1;
            if (label) draw.tag(g, label, q.x, q.y - 66, {bg: "rgba(24,22,44,.82)", color: "#fff", border: "rgba(255,255,255,.2)"});
        },
        tabs(g, list, cur, hot) { list.forEach(([id, label], i) => { const x = 22 + i * 96, on = id === cur; card(g, x, 14, 90, 34, 10, on ? "#ffd596" : hot === "tab:" + id ? "rgba(60,54,96,.95)" : "rgba(24,22,44,.82)", on ? "#fff1d8" : "rgba(255,255,255,.2)"); text(g, label, x + 45, 36, 14, on ? "#33203a" : "#fff", "center", 800); }); },
        rows(g, o) {
            ["gd", "mom", "adam", "sgd"].forEach((id, i) => {
                const y = RIGHT.rowY + i * RIGHT.rowH, r = o.rs.find(q => q.p.opt === id), on = o.active.includes(id), sel = o.sel === id;
                card(g, RIGHT.x, y, RIGHT.w, RIGHT.rowH - 8, 12, sel ? "rgba(70,58,108,.94)" : o.hot === "row:" + id ? "rgba(48,42,80,.94)" : "rgba(24,22,44,.82)", sel ? COL[id] : "rgba(255,255,255,.16)"); g.globalAlpha = on ? 1 : 0.8;
                const s = g.createRadialGradient(RIGHT.x + 20, y + 19, 1, RIGHT.x + 24, y + 25, 11); s.addColorStop(0, "#fff"); s.addColorStop(0.4, COL[id]); s.addColorStop(1, mix(COL[id], "#1a1030", 0.5)); g.fillStyle = s; g.beginPath(); g.arc(RIGHT.x + 24, y + 25, 10, 0, TAU); g.fill();
                text(g, NAME[id], RIGHT.x + 44, y + 21, 14, "#fff", "left", 800);
                const st = {run: "gedir", ok: "çatdı", flat: "dayandı", off: "uçdu", limit: "çatmadı"};
                text(g, r ? `${r.n} addım, ${st[r.state]}` : o.race ? (sel ? "sizin qalibiniz" : "qalib budur?") : sel ? "seçilib" : "seçmək üçün klikləyin", RIGHT.x + 44, y + 40, 13, r?.state === "ok" ? "#9dffb8" : r?.state === "off" ? "#ffab9f" : "#d5cfee"); g.globalAlpha = 1;
                if (o.win === id) { g.fillStyle = "#ffd45e"; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, q = k % 2 ? 5 : 11; g.lineTo(RIGHT.x + 214 + Math.cos(a) * q, y + 24 + Math.sin(a) * q); } g.closePath(); g.fill(); }
            });
        },
        buttons(g, playing, hot) {
            const {x, btnY: y} = RIGHT; for (const [bx, w, id, label, c] of [[x, 146, "go", playing ? "Dayandır" : "Burax", "#ff9d5c"], [x + 154, 82, "one", "+1 addım", "#4b4478"]]) { const q = g.createLinearGradient(0, y, 0, y + 44); q.addColorStop(0, mix(c, "#ffffff", hot === id ? 0.3 : 0.14)); q.addColorStop(1, c); g.fillStyle = "rgba(20,10,35,.4)"; draw.roundRect(g, bx, y + 4, w, 44, 12); g.fill(); g.fillStyle = q; draw.roundRect(g, bx, y, w, 44, 12); g.fill(); g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 1.2; g.stroke(); text(g, label, bx + w / 2, y + 28, id === "go" ? 17 : 14, id === "go" ? "#33160c" : "#fff", "center", 800); }
        },
        /** Xəritə + yollar + başlanğıc nişanı. */
        plan(g, R, fn, id, o) {
            g.fillStyle = "#fff8ec"; draw.roundRect(g, R.x - 5, R.y - 5, R.w + 10, R.h + 10, 8); g.fill(); g.drawImage(map(fn, id, R.w > 300 ? 720 : 472), R.x, R.y, R.w, R.h);
            g.save(); g.beginPath(); g.rect(R.x, R.y, R.w, R.h); g.clip(); g.lineJoin = "round";
            for (const r of o.rs) for (const [w, c] of [[4, "rgba(20,12,36,.65)"], [2.2, COL[r.p.opt]]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); const lim = Math.min(r.path.length - 1, Math.floor(o.upto(r))); for (let i = 0; i <= lim; i++) { if (!Number.isFinite(r.path[i][0] + r.path[i][1])) break; const p = onMap(R, fn, ...r.path[i]); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); } g.stroke(); }
            for (const m of o.goals) { const p = onMap(R, fn, ...m); g.strokeStyle = "#fff"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(p.x - 6, p.y); g.lineTo(p.x + 6, p.y); g.moveTo(p.x, p.y - 6); g.lineTo(p.x, p.y + 6); g.stroke(); }
            const s = onMap(R, fn, ...o.start); g.strokeStyle = "#1b1430"; g.lineWidth = 5; g.beginPath(); g.arc(s.x, s.y, 9, 0, TAU); g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 2.6; g.stroke(); g.restore();
        },
    };
}
