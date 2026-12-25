// Tağ və günbəz — rəsm: axşamüstü köhnə şəhər həyəti, mişar daşından tağ və dayaqlar, taxta qəlib,
// zəncir, təzyiq xətti, daş günbəz (çatlar, dəmir həlqə) və ölçü lövhələri.
import {HALF, PHI0, RAD, SIDE, shell} from "./arch_dome_model.js";

export const S = 44, CX = 470, GY = 636;
export const DOME = {x: 452, y: 508, r: 268, tilt: 0.3};
export const BAR = {y: 658, h: 46};

export function createDraw(kit, W, H) {
    const {draw, fx} = kit, {mix, rgba} = fx, F = draw.font;
    const layer = paint => { const c = document.createElement("canvas"); c.width = W * 2; c.height = H * 2; const g = c.getContext("2d"); if (g) { g.scale(2, 2); paint(g); } return c; };
    const seeded = n => { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
    const back = layer(paintBack), tint = Array.from({length: 40}, (_, i) => ((i * 37) % 17) / 17);

    function paintBack(g) {
        const rnd = seeded(5), sky = g.createLinearGradient(0, 0, 0, 520); sky.addColorStop(0, "#5f86a6"); sky.addColorStop(0.5, "#c9cfc6"); sky.addColorStop(1, "#f6d7a4"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
        const sun = g.createRadialGradient(160, 330, 10, 160, 330, 430); sun.addColorStop(0, "rgba(255,240,200,.95)"); sun.addColorStop(0.15, "rgba(255,226,160,.5)"); sun.addColorStop(1, "rgba(255,220,150,0)"); g.fillStyle = sun; g.fillRect(0, 0, W, 640);
        for (const [y, c, h] of [[470, "#a9a7a0", 90], [520, "#8f8778", 110]]) {                 // uzaq damlar
            g.fillStyle = c; g.beginPath(); g.moveTo(0, H); let x = -10; g.lineTo(x, y); while (x < W + 20) { const w = 34 + rnd() * 60, t = y - rnd() * h * 0.5; g.lineTo(x, t); g.lineTo(x + w, t); if (rnd() < 0.25) { g.arc(x + w - 18, t, 14, Math.PI, 0); } x += w; } g.lineTo(W + 20, H); g.closePath(); g.fill();
        }
        const tx = 1010, ty = 610, tw = 62, th = 330, tg = g.createLinearGradient(tx - tw, 0, tx + tw, 0); tg.addColorStop(0, "#cdb489"); tg.addColorStop(0.45, "#a98d66"); tg.addColorStop(1, "#6d5a45");   // qala qülləsi
        g.fillStyle = tg; g.beginPath(); g.moveTo(tx - tw, ty); g.lineTo(tx - tw + 5, ty - th); g.quadraticCurveTo(tx, ty - th - 10, tx + tw - 5, ty - th); g.lineTo(tx + tw, ty); g.closePath(); g.fill(); g.fillStyle = "#7d674c"; g.fillRect(tx + tw - 4, ty - th * 0.93, 26, th * 0.93);
        g.strokeStyle = "rgba(70,52,34,.32)"; g.lineWidth = 2; for (let y = ty - th + 14; y < ty; y += 9) { g.beginPath(); g.moveTo(tx - tw + 3, y); g.quadraticCurveTo(tx, y + 7, tx + tw + 20, y); g.stroke(); }
        g.fillStyle = "rgba(40,28,18,.75)"; for (const [x, y] of [[-20, 250], [14, 190], [-8, 120]]) g.fillRect(tx + x, ty - y, 8, 17);
        for (let x = -8; x < W; x += 44) { g.fillStyle = "#a58c69"; g.beginPath(); g.moveTo(x, 560); g.lineTo(x, 545); g.arc(x + 14, 545, 14, Math.PI, 0); g.lineTo(x + 28, 560); g.fill(); }   // qala divarı
        const wall = g.createLinearGradient(0, 556, 0, 640); wall.addColorStop(0, "#b89c74"); wall.addColorStop(1, "#8b7354"); g.fillStyle = wall; g.fillRect(0, 556, W, 90);
        for (let y = 558, r = 0; y < 640; y += 14, r++) for (let x = -(r % 2) * 16; x < W; x += 32) { g.fillStyle = `rgba(${rnd() < 0.5 ? "60,40,22" : "255,236,200"},${rnd() * 0.12})`; g.fillRect(x + 1, y + 1, 30, 12); }
        const fl = g.createLinearGradient(0, GY - 4, 0, H); fl.addColorStop(0, "#cdb58d"); fl.addColorStop(1, "#7a6348"); g.fillStyle = fl; g.fillRect(0, GY - 2, W, H - GY + 2);
        g.strokeStyle = "rgba(70,50,30,.28)"; g.lineWidth = 1.4; for (let y = GY + 8, k = 9; y < H; y += k, k *= 1.4) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } for (let i = -14; i < 15; i++) { g.beginPath(); g.moveTo(600 + i * 52, GY); g.lineTo(600 + i * 86, H); g.stroke(); }
    }
    const X = x => CX + x * S;
    const path = (g, pts, Y) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(p.x), Y(p.y)) : g.moveTo(X(p.x), Y(p.y)))); g.closePath(); };

    function stone(g, poly, Y, i, light = 0) {
        path(g, poly, Y); g.fillStyle = mix(mix("#d8bd8d", "#efdcb4", tint[i % 40]), light > 0 ? "#fff3d6" : "#8a6d49", Math.abs(light)); g.fill(); g.strokeStyle = "rgba(84,60,34,.75)"; g.lineWidth = 1.5; g.stroke();
    }
    function voussoirs(g, arch, Y) {
        arch.stones.forEach((s, i) => { stone(g, s.poly, Y, i * 3 + 1, -0.32 * (i / arch.stones.length) + 0.12); const [a, b, c] = s.poly; g.strokeStyle = "rgba(255,248,226,.55)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(X(b.x), Y(b.y) + 1.5); g.lineTo(X(c.x), Y(c.y) + 1.5); g.stroke(); void a; });
    }
    function loose(g, arch, body, Y) {
        for (const b of body) { const s = arch.stones[b.i], c = Math.cos(b.r), q = Math.sin(b.r); stone(g, s.poly.map(p => ({x: b.x + (p.x - s.c.x) * c - (p.y - s.c.y) * q, y: b.y + (p.x - s.c.x) * q + (p.y - s.c.y) * c})), Y, b.i * 3 + 1, -0.32 * (b.i / arch.stones.length) + 0.12); }
    }
    /** Dayaq: daxili üzü tağın daxili kənarı ilə birdir; lean — aşma bucağı (rad). */
    function pier(g, side, inner, w, tall, lean = 0, hot = false) {
        const x0 = X(side * inner), x1 = X(side * (inner + w)), l = Math.min(x0, x1), wpx = w * S, top = GY - tall * S;
        g.save(); if (lean) { g.translate(x1, GY); g.rotate(side * lean); g.translate(-x1, -GY); }
        g.fillStyle = "rgba(50,32,14,.3)"; g.beginPath(); g.ellipse(l + wpx / 2 + 12, GY + 3, wpx / 2 + 26, 8, 0, 0, 6.283); g.fill();
        const n = Math.max(2, Math.round(tall / 0.5)), h = tall * S / n; g.fillStyle = "#8d7350"; g.fillRect(l, top, wpx, tall * S);
        for (let r = 0; r < n; r++) { const k = Math.max(1, Math.round(w / 0.8)), cw = wpx / k, off = r % 2 ? cw / 2 : 0; for (let c = -1; c <= k; c++) { const a = Math.max(l, l + c * cw + off), b = Math.min(l + wpx, l + (c + 1) * cw + off); if (b - a < 3) continue; g.fillStyle = mix(mix("#cdb082", "#e8d2a5", tint[(r * 5 + c * 3 + 9) % 40]), "#7f6544", side > 0 ? 0.26 : 0.05); g.fillRect(a + 0.8, top + r * h + 0.8, b - a - 1.6, h - 1.6); } }
        g.fillStyle = "#e9d5aa"; g.strokeStyle = "rgba(84,60,34,.8)"; g.lineWidth = 1.4; g.fillRect(l - 4, top, wpx + 8, 8); g.strokeRect(l - 4, top, wpx + 8, 8); g.strokeRect(l, top, wpx, tall * S);
        g.restore();
        if (hot != null) knob(g, x1, GY - tall * S * 0.45, "h", hot);
    }
    function centering(g, arch, tall, k) {
        if (k <= 0.01) return;
        const Y = y => GY - (tall + y) * S + (1 - k) * 60; g.save(); g.globalAlpha = k;
        const inn = arch.joints.map(j => j.a); g.beginPath(); inn.forEach((p, i) => (i ? g.lineTo(X(p.x), Y(p.y - 0.06)) : g.moveTo(X(p.x), Y(p.y)))); g.closePath(); g.fillStyle = "rgba(122,78,38,.30)"; g.fill();
        g.lineCap = "round"; const beam = (a, b, w) => { for (const [c, d] of [["#5f3c1d", w], ["#b07c45", w - 3]]) { g.strokeStyle = c; g.lineWidth = d; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } };
        const edge = X(inn[0].x) + 10, far = X(inn.at(-1).x) - 10; beam([edge, Y(0) + 4], [far, Y(0) + 4], 11); for (const f of [0.08, 0.36, 0.64, 0.92]) beam([edge + (far - edge) * f, Y(0) + 8], [edge + (far - edge) * f, GY], 9);
        for (const i of [3, 7, SIDE, SIDE * 2 - 7, SIDE * 2 - 3]) beam([CX, Y(0) + 2], [X(inn[i].x), Y(inn[i].y - 0.18)], 8);
        g.strokeStyle = "#8a5a2c"; g.lineWidth = 8; g.beginPath(); inn.forEach((p, i) => (i ? g.lineTo(X(p.x * 0.985), Y(p.y - 0.09)) : g.moveTo(X(p.x * 0.985), Y(p.y)))); g.stroke(); g.lineCap = "butt"; g.restore();
    }
    const tone = s => (Math.abs(s) <= 1 / 3 ? "#1c8a4b" : Math.abs(s) <= 1 ? "#d98a12" : "#cf2b1d");
    function third(g, arch, Y) { g.fillStyle = "rgba(28,138,75,.16)"; g.beginPath(); const p = (j, s) => [X(j.m.x + (j.b.x - j.m.x) * s), Y(j.m.y + (j.b.y - j.m.y) * s)]; arch.joints.forEach((j, i) => { const q = p(j, 1 / 3); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); arch.joints.slice().reverse().forEach(j => { const q = p(j, -1 / 3); g.lineTo(q[0], q[1]); }); g.closePath(); g.fill(); }
    function thrust(g, line, Y, {dash, color, width = 4} = {}) {
        if (!line) return; g.lineCap = "round"; if (dash) g.setLineDash([3, 8]);
        for (let i = 1; i < line.pts.length; i++) { const a = line.pts[i - 1], b = line.pts[i]; if (Math.abs(line.s[i]) > 12 || Math.abs(line.s[i - 1]) > 12) continue; g.strokeStyle = color || tone(Math.max(Math.abs(line.s[i]), Math.abs(line.s[i - 1]))); g.lineWidth = width; g.beginPath(); g.moveTo(X(a.x), Y(a.y)); g.lineTo(X(b.x), Y(b.y)); g.stroke(); }
        g.setLineDash([]); g.lineCap = "butt"; if (dash) return;
        line.pts.forEach((p, i) => { if (Math.abs(line.s[i]) > 12) return; g.fillStyle = "#fff"; g.strokeStyle = tone(line.s[i]); g.lineWidth = 2; g.beginPath(); g.arc(X(p.x), Y(p.y), 3.4, 0, 6.283); g.fill(); g.stroke(); });
    }
    function knob(g, x, y, kind, hot, color = "#1f5f8b") {
        g.fillStyle = "#fff"; g.strokeStyle = color; g.lineWidth = 3; g.beginPath(); g.arc(x, y, hot ? 13 : 11, 0, 6.283); g.fill(); g.stroke(); g.lineWidth = 2; g.beginPath(); const h = kind === "h";
        for (const e of [-1, 1]) { const p = h ? [[e * 3, -4], [e * 7, 0], [e * 3, 4]] : [[-4, e * 3], [0, e * 7], [4, e * 3]]; p.forEach((q, i) => (i ? g.lineTo(x + q[0], y + q[1]) : g.moveTo(x + q[0], y + q[1]))); } g.stroke();
    }
    function block(g, x, y, P, hot, ghost) {
        const w = 34 + P * 0.16, h = 26 + P * 0.12; g.save(); if (ghost) g.globalAlpha = 0.92; const c = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); c.addColorStop(0, "#8c98a5"); c.addColorStop(0.4, "#c3ccd4"); c.addColorStop(1, "#5d6975"); g.fillStyle = c; draw.roundRect(g, x - w / 2, y - h, w, h, 4); g.fill(); g.strokeStyle = hot ? "#fff" : "#39434d"; g.lineWidth = 2; g.stroke();
        g.strokeStyle = "#39434d"; g.lineWidth = 3; g.beginPath(); g.arc(x, y - h - 3, 6, Math.PI, 0); g.stroke(); g.restore(); draw.tag(g, `${Math.round(P)} kN`, x, y - h - 24, {size: 14});
    }
    function tie(g, a, y, T) { g.strokeStyle = "#2f3b46"; g.lineWidth = 6; g.beginPath(); g.moveTo(X(-a) - 14, y); g.lineTo(X(a) + 14, y); g.stroke(); g.strokeStyle = "#9fb3c2"; g.lineWidth = 2; g.beginPath(); g.moveTo(X(-a) - 14, y - 1); g.lineTo(X(a) + 14, y - 1); g.stroke(); draw.tag(g, `Dartqı: T = ${kit.fmt(T, 0)} kN`, CX, y + 24, {size: 14, bg: "#1668b8", color: "#fff"}); }
    function push(g, x, y, H, side, k) { const L = Math.min(100, 26 + H * 0.7); draw.arrow(g, x, y, x + side * L, y, "#cf2b1d", 4); if (k) draw.tag(g, `H = ${kit.fmt(H, 1)} kN`, x + side * (L + 8), y - 22, {size: 14, bg: "#cf2b1d", color: "#fff", align: "center"}); }
    function hinge(g, x, y) { g.fillStyle = "#fff"; g.strokeStyle = "#cf2b1d"; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 7, 0, 6.283); g.fill(); g.stroke(); }

    function chain(g, nodes, k, spring) {
        const Y = h => spring - h * S * k; g.lineCap = "round";
        for (let i = 1; i < nodes.length; i++) { const a = nodes[i - 1], b = nodes[i], x1 = X(a.x), y1 = Y(-a.y), x2 = X(b.x), y2 = Y(-b.y); g.strokeStyle = "#23292f"; g.lineWidth = i % 2 ? 8 : 5; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.strokeStyle = i % 2 ? "#c9b46a" : "#94836a"; g.lineWidth = i % 2 ? 4 : 2.4; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
        g.lineCap = "butt"; for (const e of [-1, 1]) { g.fillStyle = "#3a4148"; g.beginPath(); g.arc(X(e * HALF), spring, 9, 0, 6.283); g.fill(); g.fillStyle = "#c3ccd4"; g.beginPath(); g.arc(X(e * HALF) - 2, spring - 2, 3.5, 0, 6.283); g.fill(); }
    }

    // ── günbəz ────────────────────────────────────────────────────────────
    const ct = Math.cos(DOME.tilt), st = Math.sin(DOME.tilt);
    /** Kürə nöqtəsi (φ təpədən, θ — sağa) → ekran; front: bizə baxır. */
    function onDome(phi, th, edge, grow = 0) {
        const k = 1 + grow, r = DOME.r * Math.sin(phi * RAD) * k, z = DOME.r * (Math.cos(phi * RAD) - Math.cos(edge * RAD)), y = r * Math.cos(th);
        return {x: DOME.x + r * Math.sin(th), y: DOME.y - z * ct + y * st, front: Math.sin(phi * RAD) * Math.cos(th) * ct + Math.cos(phi * RAD) * st > -0.02};
    }
    function dome(g, d) {
        const {edge, R, t, open, stress} = d, rb = DOME.r * Math.sin(edge * RAD), base = GY, max = shell(0, R, t).q * R;
        g.fillStyle = "rgba(50,32,14,.35)"; g.beginPath(); g.ellipse(DOME.x + 16, base + 4, rb * 1.12, 20, 0, 0, 6.283); g.fill();
        const dg = g.createLinearGradient(DOME.x - rb, 0, DOME.x + rb, 0); dg.addColorStop(0, "#efdcb2"); dg.addColorStop(0.35, "#d9bf90"); dg.addColorStop(1, "#7d6446"); g.fillStyle = dg;   // baraban
        g.beginPath(); g.moveTo(DOME.x - rb - 8, DOME.y); g.lineTo(DOME.x - rb - 8, base - 6); g.ellipse(DOME.x, base - 6, rb + 8, (rb + 8) * st * 0.32, 0, Math.PI, 0, true); g.lineTo(DOME.x + rb + 8, DOME.y); g.ellipse(DOME.x, DOME.y, rb + 8, (rb + 8) * st, 0, 0, Math.PI); g.closePath(); g.fill(); g.strokeStyle = "rgba(84,60,34,.8)"; g.lineWidth = 1.5; g.stroke();
        for (const a of [-1.05, -0.62, -0.2, 0.2, 0.62, 1.05]) { const x = DOME.x + rb * Math.sin(a), w = 26 * Math.cos(a) * rb / 268, y = DOME.y + rb * st * Math.cos(a) * 0.86 + 14, h = Math.max(20, base - y - 14); if (y + 20 > base) continue; g.fillStyle = "#4b3823"; g.beginPath(); g.moveTo(x - w / 2, y + h); g.lineTo(x - w / 2, y + 12); g.quadraticCurveTo(x, y - 8, x + w / 2, y + 12); g.lineTo(x + w / 2, y + h); g.closePath(); g.fill(); g.strokeStyle = "#f0ddb4"; g.lineWidth = 2; g.stroke(); }
        const rows = Math.max(4, Math.round(edge / 7.5)), dp = edge / rows, N = 36;
        for (let r = 0; r < rows; r++) for (let i = 0; i < N; i++) {
            const th0 = (i + (r % 2) * 0.5) / N * 6.28319, th1 = th0 + 6.28319 / N, p0 = r * dp, p1 = (r + 1) * dp, grow = p => (p > PHI0 ? open * 0.09 * ((p - PHI0) / (90 - PHI0)) ** 1.5 : 0), q = [onDome(p0, th0, edge, grow(p0)), onDome(p0, th1, edge, grow(p0)), onDome(p1, th1, edge, grow(p1)), onDome(p1, th0, edge, grow(p1))];
            const mid = onDome((p0 + p1) / 2, (th0 + th1) / 2, edge); if (!mid.front) continue;
            const pm = (p0 + p1) / 2 * RAD, tm = (th0 + th1) / 2, lit = Math.max(0, -0.6 * Math.sin(pm) * Math.sin(tm) + 0.35 * Math.sin(pm) * Math.cos(tm) + 0.6 * Math.cos(pm)); let c = mix("#80684a", mix("#dcc294", "#fbeccb", tint[(r * 7 + i * 5) % 40]), 0.25 + lit * 0.85);
            if (stress > 0) { const h = shell((p0 + p1) / 2, R, t).hoop / max; c = mix(c, h > 0 ? "#d6321f" : "#1f6fc0", stress * Math.min(0.85, Math.abs(h) * 1.25)); }
            g.beginPath(); q.forEach((v, k) => (k ? g.lineTo(v.x, v.y) : g.moveTo(v.x, v.y))); g.closePath(); g.fillStyle = c; g.fill(); g.strokeStyle = "rgba(84,60,34,.45)"; g.lineWidth = 1; g.stroke();
        }
        const line = (p, color, w, dash) => { g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); let pen = false; for (let i = -40; i <= 40; i++) { const v = onDome(p, i / 40 * Math.PI, edge); if (!v.front) { pen = false; continue; } pen ? g.lineTo(v.x, v.y) : g.moveTo(v.x, v.y); pen = true; } g.stroke(); g.setLineDash([]); };
        if (open > 0.02) for (let i = -3; i <= 3; i++) {                                            // meridian çatları
            const th = i * 0.44 + 0.12; g.strokeStyle = "#2a1a0c"; g.lineCap = "round"; let last = null; const top = edge - (edge - PHI0 + (edge > PHI0 ? 0 : 14)) * Math.min(1, open * 1.3);
            for (let p = edge; p >= top; p -= 2.2) { const v = onDome(p, th + Math.sin(p * 1.7 + i) * 0.012, edge, open * 0.09 * Math.max(0, (p - PHI0) / 38) ** 1.5); if (last && v.front) { g.lineWidth = 1 + 7 * open * Math.max(0.05, (p - top) / 40); g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(v.x, v.y); g.stroke(); } last = v; } g.lineCap = "butt";
        }
        if (d.ring != null) { line(d.ring, "#1b2229", d.broken ? 0 : 6 + d.rod * 0.1); if (!d.broken) line(d.ring, "#93a9ba", 2.4); }
        return line;
    }
    function person(g, R) { const h = 1.7 / R * DOME.r, x = DOME.x - DOME.r - 66, y = GY + 4; g.fillStyle = "#3a2c22"; g.beginPath(); g.arc(x, y - h * 0.9, h * 0.1, 0, 6.283); g.fill(); g.fillRect(x - h * 0.11, y - h * 0.8, h * 0.22, h * 0.42); g.fillRect(x - h * 0.09, y - h * 0.4, h * 0.07, h * 0.4); g.fillRect(x + h * 0.02, y - h * 0.4, h * 0.07, h * 0.4); }

    // ── lövhələr və düymələr ──────────────────────────────────────────────
    function card(g, title, rows, y = 74) {
        const x = 900, w = 284, h = 46 + rows.length * 27; g.fillStyle = "rgba(40,24,10,.35)"; draw.roundRect(g, x + 4, y + 6, w, h, 12); g.fill(); g.fillStyle = "#fbf4e3"; draw.roundRect(g, x, y, w, h, 12); g.fill(); g.strokeStyle = "#b99762"; g.lineWidth = 1.6; g.stroke();
        g.font = F(15, 800); g.fillStyle = "#54361a"; g.textAlign = "left"; g.fillText(title, x + 16, y + 27); rows.forEach(([a, b, c], i) => { const yy = y + 54 + i * 27; g.font = F(13, 600); g.fillStyle = "#5d4a35"; g.textAlign = "left"; g.fillText(a, x + 16, yy); g.font = F(14, 800); g.fillStyle = c || "#2b1c0e"; g.textAlign = "right"; g.fillText(String(b).replace(/^-/, "−"), x + w - 16, yy); }); return y + h;
    }
    function button(g, b, on, hot, main) {
        const y = b.y ?? BAR.y, h = b.h ?? BAR.h; g.fillStyle = main ? (hot ? "#e0603a" : "#c84c26") : on ? "#fbf4e3" : hot ? "#6a4a2c" : "rgba(52,34,18,.88)"; draw.roundRect(g, b.x, y, b.w, h, 11); g.fill(); g.strokeStyle = main ? "#ffd9b8" : "rgba(230,196,140,.7)"; g.lineWidth = 1.4; g.stroke(); g.font = F(15, 800); g.textAlign = "center"; g.fillStyle = on && !main ? "#54361a" : "#fff4dc"; g.fillText(b.label, b.x + b.w / 2, y + h / 2 + 6);
    }
    return {bg: g => g.drawImage(back, 0, 0, W, H), X, voussoirs, loose, pier, centering, third, thrust, knob, block, tie, push, hinge, chain, dome, onDome, person, card, button, tone, rgba};
}
