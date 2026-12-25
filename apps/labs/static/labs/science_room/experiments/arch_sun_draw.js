// Günəş və kölgə — rəsm: masa üstündəki memar maketi (öz aksonometrik proyeksiyası), pirinç səma
// qövsləri, kölgələr, bina və ağaclar; sağda fasadın kəsiyi, aşağıda günün zaman zolağı.
import * as M from "./arch_sun_model.js";

const S = 14.6, CX = 500, CY = 388, SP = 0.6, CP = 0.8, R = 22.5;      // miqyas px/m, mərkəz, baxış bucağı, səmanın radiusu
export const CARD = {x: 936, y: 70, w: 248, h: 326, wall: 1096, floor: 354, k: 56};
export const BAR = {x: 84, y: 677, w: 810, h: 24, a: 4, b: 21};
export const barX = t => BAR.x + (t - BAR.a) / (BAR.b - BAR.a) * BAR.w;
export const barT = x => BAR.a + (x - BAR.x) / BAR.w * (BAR.b - BAR.a);

export function createView() {
    const v = {yaw: -0.5, c: 1, s: 0, set(a) { v.yaw = a; v.c = Math.cos(a); v.s = Math.sin(a); },
        depth: (x, y) => -x * v.s + y * v.c,
        to: (x, y, z = 0) => ({x: CX + S * (x * v.c + y * v.s), y: CY - S * ((-x * v.s + y * v.c) * SP + z * CP)}),
        ground(p, z = 0) { const r = (p.x - CX) / S, f = ((CY - p.y) / S - z * CP) / SP; return {x: r * v.c - f * v.s, y: r * v.s + f * v.c}; }};
    v.set(v.yaw);
    return v;
}
export const skyPoint = u => ({x: u.x * R, y: u.y * R, z: Math.max(0, u.z) * R});

export function createDraw(kit, view, W, H) {
    const {draw, fx} = kit, {mix, rgba} = fx, F = draw.font;
    const poly = (g, pts, flat) => { g.beginPath(); trace(g, pts, flat); };
    function trace(g, pts, z = 0) { pts.forEach((p, i) => { const q = view.to(p.x, p.y, p.z ?? z); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); }); g.closePath(); }
    const rect = (x0, y0, x1, y1, z = 0) => [{x: x0, y: y0, z}, {x: x1, y: y0, z}, {x: x1, y: y1, z}, {x: x0, y: y1, z}];
    const day = alt => fx.clamp((alt + 4) / 22, 0, 1);

    // taxta masa toxuması bir dəfə çəkilir
    const wood = document.createElement("canvas"); wood.width = W; wood.height = H;
    { const g = wood.getContext("2d"); if (g) { let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 260; i++) { const y = 250 + rnd() * 470; g.strokeStyle = `rgba(${rnd() < 0.5 ? "20,10,4" : "255,220,170"},${0.03 + rnd() * 0.05})`; g.lineWidth = 0.6 + rnd() * 2; g.beginPath(); g.moveTo(-10, y); g.bezierCurveTo(300, y + rnd() * 16 - 8, 800, y + rnd() * 16 - 8, W + 10, y + rnd() * 12 - 6); g.stroke(); }
        for (let y = 330; y < H; y += 108) { g.fillStyle = "rgba(20,10,4,.28)"; g.fillRect(0, y, W, 2); g.fillStyle = "rgba(255,230,190,.10)"; g.fillRect(0, y + 2, W, 1.5); } } }

    function studio(g, alt, sunXY) {
        const d = day(alt), low = fx.clamp(1 - Math.abs(alt - 4) / 16, 0, 1);
        const top = mix(mix("#0f1a2c", "#5b87a8", d), "#6d6a86", low * 0.5), mid = mix(mix("#1b2740", "#cfe0e6", d), "#f0b988", low * 0.7);
        const w = g.createLinearGradient(0, 0, 0, 300); w.addColorStop(0, top); w.addColorStop(1, mid);
        g.fillStyle = w; g.fillRect(0, 0, W, 300);
        const t = g.createLinearGradient(0, 260, 0, H); t.addColorStop(0, mix("#231a18", "#a57f58", d)); t.addColorStop(1, mix("#17110f", "#6d4c31", d));
        g.fillStyle = t; g.fillRect(0, 262, W, H - 262); g.drawImage(wood, 0, 0);
        g.fillStyle = "rgba(20,10,4,.25)"; g.fillRect(0, 258, W, 5);
        if (alt > 0) { const l = g.createRadialGradient(sunXY.x, sunXY.y, 8, sunXY.x, sunXY.y, 420); l.addColorStop(0, `rgba(255,232,176,${0.5 * d + 0.18})`); l.addColorStop(1, "rgba(255,226,170,0)"); g.fillStyle = l; g.fillRect(0, 0, W, H); }
    }

    function board(g, alt) {
        const d = day(alt), P = M.PLOT, m = 2.4, x0 = P.x0 - m, x1 = P.x1 + m, y0 = P.y0 - m, y1 = P.y1 + m;
        const c = view.to(0, 0, -1.8), sh = g.createRadialGradient(c.x, c.y + 40, 120, c.x, c.y + 40, 520); sh.addColorStop(0, "rgba(16,8,2,.55)"); sh.addColorStop(1, "rgba(16,8,2,0)");
        g.fillStyle = sh; g.fillRect(0, 263, W, H - 263);
        const cs = rect(x0, y0, x1, y1), n = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        cs.forEach((p, i) => {                                              // lövhənin yan üzləri (mantar)
            const q = cs[(i + 1) % 4]; if (view.depth(n[i][0], n[i][1]) >= 0) return;
            poly(g, [{...p, z: 0}, {...q, z: 0}, {...q, z: -1.5}, {...p, z: -1.5}]); g.fillStyle = mix("#3a2c22", i % 2 ? "#a98256" : "#c79d6c", d); g.fill();
            poly(g, [{...p, z: -0.02}, {...q, z: -0.02}, {...q, z: -0.4}, {...p, z: -0.4}]); g.fillStyle = mix("#4d4a48", "#f0ebe0", d); g.fill();
        });
        poly(g, cs); g.fillStyle = mix("#4b4f54", "#e9e4d6", d); g.fill();
        poly(g, rect(P.x0, P.y0, P.x1, P.y1)); g.fillStyle = mix("#2d3d3a", "#b9c99a", d); g.fill();
        g.strokeStyle = `rgba(60,80,50,${0.1 + 0.1 * d})`; g.lineWidth = 1; g.beginPath();
        for (let x = P.x0 + 2; x < P.x1; x += 4) { const a = view.to(x, P.y0), b = view.to(x, P.y1); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
        for (let y = P.y0 + 2; y < P.y1; y += 4) { const a = view.to(P.x0, y), b = view.to(P.x1, y); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
        g.stroke();
        const Y = M.YARD; poly(g, rect(Y.x0, Y.y0, Y.x1, Y.y1)); g.fillStyle = mix("#4a4a4e", "#eadfc6", d); g.fill(); g.strokeStyle = mix("#5b5b60", "#b79f74", d); g.lineWidth = 2; g.stroke();
        g.strokeStyle = `rgba(130,104,66,${0.12 + 0.14 * d})`; g.lineWidth = 1; g.beginPath();
        for (let x = Y.x0 + 1.1; x < Y.x1; x += 1.1) { const a = view.to(x, Y.y0), b = view.to(x, Y.y1); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
        for (let y = Y.y0 + 1.1; y < Y.y1; y += 1.1) { const a = view.to(Y.x0, y), b = view.to(Y.x1, y); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
        g.stroke();
        poly(g, rect(P.x0, P.y0 - 0.1, P.x1, P.y0 + 1.6)); g.fillStyle = mix("#33363c", "#9aa0a6", d); g.fill();   // küçə
        ring(g, -2, 10.5, 2.1, "#d9cdb4", d); ring(g, -2, 10.5, 1.6, "#6fb1c4", d);                              // hovuz
        const a = view.to(20.4, 12), b = view.to(20.4, 16.6);                                                    // şimal oxu
        draw.arrow(g, a.x, a.y, b.x, b.y, mix("#c9b38a", "#8a3b22", d), 3); const l = view.to(20.4, 10.4); g.font = F(15, 800); g.textAlign = "center"; g.fillStyle = mix("#e7d6b2", "#6e2c18", d); g.fillText("Ş", l.x, l.y + 5);
    }
    function ring(g, x, y, r, color, d) { const pts = []; for (let i = 0; i < 26; i++) pts.push({x: x + r * Math.cos(i * 0.24166), y: y + r * Math.sin(i * 0.24166)}); poly(g, pts); g.fillStyle = mix("#39434d", color, d); g.fill(); }

    function heat(g, map, max, day0) {
        for (let j = 0; j < M.NY; j++) for (let i = 0; i < M.NX; i++) {
            const h = map[j * M.NX + i], x = M.PLOT.x0 + i * M.CELL, y = M.PLOT.y0 + j * M.CELL;
            poly(g, rect(x + 0.06, y + 0.06, x + M.CELL - 0.06, y + M.CELL - 0.06)); g.fillStyle = heatColor(max > 0 ? h / day0 : 0, 0.86); g.fill();
        }
    }
    function heatColor(k, a = 1) {
        const st = ["#27456b", "#4f7fa0", "#a9c1a0", "#f3d16a", "#ee9a3a"], t = fx.clamp(k, 0, 1) * 4, i = Math.min(3, Math.floor(t));
        return rgba(mix(st[i], st[i + 1], t - i), a);
    }

    function shadows(g, b, v, alt) {
        if (alt <= 0.6) { poly(g, rect(M.PLOT.x0, M.PLOT.y0, M.PLOT.x1, M.PLOT.y1)); g.fillStyle = "rgba(12,20,40,.34)"; g.fill(); return; }
        g.save(); poly(g, rect(M.PLOT.x0 - 2.4, M.PLOT.y0 - 2.4, M.PLOT.x1 + 2.4, M.PLOT.y1 + 2.4)); g.clip();
        g.beginPath();                                                       // hamısı bir yol: üst-üstə düşən yer ikiqat tündləşmir
        for (const o of [b, M.NEIGHBOUR]) trace(g, M.boxShadow(o, v));
        for (const t of M.TREES) { trace(g, M.treeShadow(t, v)); const k = (t.z - t.r) / v.z, h = Math.hypot(v.x, v.y) || 1, nx = -v.y / h * 0.14, ny = v.x / h * 0.14, e = {x: t.x - v.x * k, y: t.y - v.y * k}; trace(g, [{x: t.x - nx, y: t.y - ny}, {x: e.x - nx, y: e.y - ny}, {x: e.x + nx, y: e.y + ny}, {x: t.x + nx, y: t.y + ny}]); }
        g.fillStyle = `rgba(34,42,74,${0.3 + 0.22 * day(alt)})`; g.fill("nonzero"); g.restore();
    }

    /** Günün yolları: yarım halqalar (arxadakılar binalardan əvvəl, öndəkilər sonra çəkilir). */
    function skyArc(g, pts, front, color, width, dash) {
        g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash || []); g.beginPath(); let pen = false;
        for (const u of pts) { const q = skyPoint(u), f = view.depth(q.x, q.y) < 0; if (f !== front || u.z < 0) { pen = false; continue; } const p = view.to(q.x, q.y, q.z); pen ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); pen = true; }
        g.stroke(); g.setLineDash([]);
    }
    function horizon(g, front, alt) {
        const c = mix("#8c7a55", "#a37a3c", day(alt)); g.strokeStyle = c; g.lineWidth = 2.4; g.beginPath(); let pen = false;
        for (let i = 0; i <= 90; i++) { const a = i * 4 * M.RAD, x = R * Math.sin(a), y = R * Math.cos(a), f = view.depth(x, y) < 0; if (f !== front) { pen = false; continue; } const p = view.to(x, y); pen ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); pen = true; }
        g.stroke();
        for (const [t, x, y] of [["Şimal", 0, 1], ["Şərq", 1, 0], ["Cənub", 0, -1], ["Qərb", -1, 0]]) if ((view.depth(x, y) < 0) === front) { const p = view.to(x * (R + 2.6), y * (R + 2.6), 0.4); draw.tag(g, t, p.x, p.y, {size: 13, bg: "rgba(48,34,20,.86)", color: "#f8e7c4", border: "rgba(222,184,110,.6)"}); }
    }
    function sunBall(g, p, alt, hot) {
        const r = 15, k = fx.clamp(alt / 25, 0, 1), c = mix("#ff8a3d", "#ffd34d", k), glow = g.createRadialGradient(p.x, p.y, 4, p.x, p.y, 58);
        glow.addColorStop(0, rgba(c, 0.9)); glow.addColorStop(0.35, rgba(c, 0.32)); glow.addColorStop(1, rgba(c, 0));
        g.fillStyle = glow; g.beginPath(); g.arc(p.x, p.y, 58, 0, 6.283); g.fill();
        const b = g.createRadialGradient(p.x - 5, p.y - 5, 2, p.x, p.y, r); b.addColorStop(0, "#fffbe2"); b.addColorStop(1, c);
        g.fillStyle = b; g.beginPath(); g.arc(p.x, p.y, hot ? r + 2 : r, 0, 6.283); g.fill(); g.strokeStyle = "rgba(140,70,10,.6)"; g.lineWidth = 1.5; g.stroke();
    }

    const UZ = {lit: "#fffaf0", dim: "#aeb8c6", night: "#3a4459"};
    function building(g, b, other, v, alt, o) {
        const f = M.footprint(b), d = day(alt), floors = Math.round(b.h / 3), base = o.color || "#ffffff";
        f.forEach((p, i) => {
            const q = f[(i + 1) % 4], L = Math.hypot(q.x - p.x, q.y - p.y), u = {x: (q.x - p.x) / L, y: (q.y - p.y) / L}, n = {x: u.y, y: -u.x};
            if (view.depth(n.x, n.y) >= 0) return;
            const at = (s, z) => ({x: p.x + u.x * s, y: p.y + u.y * s, z}), k = alt > 0 ? Math.max(0, n.x * v.x + n.y * v.y) : 0;
            const shade = mix(UZ.night, mix(UZ.dim, base, 0.14 + (i % 2) * 0.05), d), tone = mix(shade, mix(UZ.lit, base, 0.35), k > 0 ? 0.35 + 0.65 * k : 0);
            const face = [at(0, 0), at(L, 0), at(L, b.h), at(0, b.h)];
            g.save(); poly(g, face); g.fillStyle = tone; g.fill(); g.clip();
            if (k > 0) { const sh = M.shadowOnFace(other, p, u, n, v); if (sh.length) { poly(g, sh.map(q2 => at(q2.x, q2.y))); g.fillStyle = shade; g.fill(); } }
            const cols = Math.max(2, Math.round(L / 3)), cw = L / cols;
            for (let z = 0; z < floors; z++) {
                const zz = z * 3; g.strokeStyle = "rgba(40,50,70,.16)"; g.lineWidth = 1; const a = view.to(at(0, 0).x, at(0, 0).y, zz), e = view.to(at(L, 0).x, at(L, 0).y, zz); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(e.x, e.y); g.stroke();
                for (let c = 0; c < cols; c++) {
                    if (o.study && i === 0 && z === 0 && Math.abs((c + 0.5) * cw - L / 2) < 2.6) continue;
                    const s = (c + 0.5) * cw, on = d < 0.45 && (z * 7 + c * 5 + i * 3) % 4 < 2;
                    poly(g, [at(s - 0.62, zz + 0.9), at(s + 0.62, zz + 0.9), at(s + 0.62, zz + 2.4), at(s - 0.62, zz + 2.4)]); g.fillStyle = on ? "#ffd27a" : mix("#26324a", k > 0.05 ? "#8fb7cb" : "#6d879d", d); g.fill();
                }
            }
            g.restore(); poly(g, face); g.strokeStyle = "rgba(48,52,66,.55)"; g.lineWidth = 1.2; g.stroke();
            if (o.study && i === 0) study(g, at, L, n, o);
        });
        const roof = f.map(p => ({...p, z: b.h})); poly(g, roof); g.fillStyle = mix(UZ.night, mix(UZ.dim, "#fffdf6", alt > 0 ? 0.3 + 0.7 * v.z : 0), d); g.fill(); g.strokeStyle = "rgba(48,52,66,.6)"; g.lineWidth = 1.3; g.stroke();
        const c = {x: b.x, y: b.y}, inner = f.map(p => ({x: c.x + (p.x - c.x) * 0.86, y: c.y + (p.y - c.y) * 0.82, z: b.h})); poly(g, inner); g.strokeStyle = "rgba(48,52,66,.25)"; g.stroke();
    }
    function study(g, at, L, n, o) {
        const w = M.WINDOW, s0 = L / 2 - w.w / 2, s1 = L / 2 + w.w / 2, z0 = w.sill, z1 = w.sill + w.h;
        poly(g, [at(s0, z0), at(s1, z0), at(s1, z1), at(s0, z1)]); g.fillStyle = "#33506b"; g.fill();
        if (o.lit > 0.01) { poly(g, [at(s0, z0), at(s1, z0), at(s1, z0 + w.h * o.lit), at(s0, z0 + w.h * o.lit)]); g.fillStyle = "#ffd75e"; g.fill(); }
        poly(g, [at(s0, z0), at(s1, z0), at(s1, z1), at(s0, z1)]); g.strokeStyle = "#d4502c"; g.lineWidth = 2.4; g.stroke();
        if (o.over > 0.02) {
            const off = p => ({...p, x: p.x + n.x * o.over, y: p.y + n.y * o.over}), a = at(s0 - 1.2, z1 + w.gap), b = at(s1 + 1.2, z1 + w.gap);
            poly(g, [a, b, off(b), off(a)]); g.fillStyle = "#e9774c"; g.fill(); g.strokeStyle = "#8f3114"; g.lineWidth = 1.4; g.stroke();
            const e0 = off(a), e1 = off(b); poly(g, [e0, e1, {...e1, z: e1.z - 0.22}, {...e0, z: e0.z - 0.22}]); g.fillStyle = "#b9481f"; g.fill();
        }
    }
    function tree(g, t, v, alt) {
        const d = day(alt), a = view.to(t.x, t.y, 0), c = view.to(t.x, t.y, t.z), r = t.r * S; g.strokeStyle = mix("#2a211c", "#7b5836", d); g.lineWidth = 3; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); g.stroke();
        const lx = (v.x * view.c + v.y * view.s) * r * 0.5, ly = -(view.depth(v.x, v.y) * SP + v.z * CP) * r * 0.5, h = g.createRadialGradient(c.x + lx, c.y + ly, 2, c.x, c.y, r * 1.1);
        h.addColorStop(0, mix("#3e5a4c", "#a9c46a", d)); h.addColorStop(1, mix("#1b2c2a", "#4d7a45", d)); g.fillStyle = h; g.beginPath(); g.arc(c.x, c.y, r, 0, 6.283); g.fill();
    }

    /** Sağdakı kəsik: pəncərə, kölgəlik, şüalar və otağa düşən işıq. */
    function section(g, {over, prof, lit, blocked, hot, night}) {
        const c = CARD, k = c.k, wx = c.wall, fy = c.floor, w = M.WINDOW, Y = z => fy - z * k, tip = wx - 12 - over * k;
        g.fillStyle = "rgba(20,12,4,.35)"; draw.roundRect(g, c.x + 4, c.y + 6, c.w, c.h, 10); g.fill(); g.fillStyle = "#fbf6ea"; draw.roundRect(g, c.x, c.y, c.w, c.h, 10); g.fill(); g.strokeStyle = "#c9b48c"; g.lineWidth = 1.5; g.stroke();
        g.save(); draw.roundRect(g, c.x + 2, c.y + 2, c.w - 4, c.h - 4, 9); g.clip();
        g.strokeStyle = "rgba(120,140,170,.16)"; g.lineWidth = 1; g.beginPath(); for (let x = c.x; x < c.x + c.w; x += 14) { g.moveTo(x, c.y + 34); g.lineTo(x, fy + 6); } for (let y = c.y + 34; y < fy; y += 14) { g.moveTo(c.x, y); g.lineTo(c.x + c.w, y); } g.stroke();
        g.fillStyle = "#eef1f4"; g.fillRect(wx, Y(3), 100, 3 * k); g.fillStyle = "#b9c99a"; g.fillRect(c.x, fy, wx - c.x - 12, 10);
        const top = w.sill + w.h * (1 - (prof ? M.covered(over, Math.tan(prof * M.RAD)) : 0));
        if (prof && !blocked && top > w.sill + 0.01) {                          // otağa girən işıq dəstəsi
            const t = Math.tan(prof * M.RAD), far = (z, x) => ({x, y: Y(z) + (x - wx) * t}); g.fillStyle = "rgba(255,205,70,.42)";
            g.beginPath(); const L = 400; let p = far(top, wx - L), q = far(top, wx + L), r = far(w.sill, wx + L), s = far(w.sill, wx - L); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.lineTo(r.x, r.y); g.lineTo(s.x, s.y); g.closePath(); g.save(); g.clip(); g.fillRect(c.x, c.y + 34, c.w, fy - c.y - 34); g.restore();
        }
        g.beginPath(); g.rect(c.x, c.y + 34, c.w, fy - c.y - 24); g.clip();
        if (prof && !blocked) { const t = Math.tan(prof * M.RAD), e = Y(w.sill + w.h + w.gap); g.strokeStyle = "#e0891a"; g.lineWidth = 2; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(tip - 300, e - 300 * t); g.lineTo(tip, e); if (over > 0.02) g.lineTo(wx, e + (wx - tip) * t); g.stroke(); g.setLineDash([]); }
        g.fillStyle = "#8b8f98"; g.fillRect(wx - 12, Y(w.sill), 12, w.sill * k); g.fillRect(wx - 12, Y(3.35), 12, 0.65 * k); g.fillRect(wx - 12, Y(3.35), 110, 0.35 * k); g.fillStyle = "#6f737c"; g.fillRect(wx - 12, fy, 110, 10);
        g.fillStyle = "rgba(120,180,210,.55)"; g.fillRect(wx - 8, Y(w.sill + w.h), 4, w.h * k); g.fillStyle = "#e9774c"; g.fillRect(tip, Y(w.sill + w.h + w.gap) - 4, over * k + 2, 9);
        const px = wx + 56, py = fy; g.strokeStyle = "#7c5a38"; g.lineWidth = 4; g.lineCap = "round"; g.beginPath(); g.moveTo(px - 14, py - 2); g.lineTo(px - 14, py - 26); g.lineTo(px + 12, py - 26); g.lineTo(px + 14, py - 58); g.moveTo(px + 12, py - 26); g.lineTo(px + 12, py - 2); g.stroke(); g.lineCap = "butt";
        g.restore();
        const hx = tip, hy = Y(w.sill + w.h + w.gap); g.fillStyle = hot ? "#fff" : "#fff4ec"; g.strokeStyle = "#c2481e"; g.lineWidth = 3; g.beginPath(); g.arc(hx, hy, hot ? 13 : 11, 0, 6.283); g.fill(); g.stroke(); g.beginPath(); g.moveTo(hx - 4, hy - 4); g.lineTo(hx - 7, hy); g.lineTo(hx - 4, hy + 4); g.moveTo(hx + 4, hy - 4); g.lineTo(hx + 7, hy); g.lineTo(hx + 4, hy + 4); g.lineWidth = 2; g.stroke();
        g.fillStyle = "#3b2c1c"; g.textAlign = "left"; g.font = F(14, 800); g.fillText("Pəncərənin kəsiyi", c.x + 12, c.y + 24);
        g.font = F(13, 700); g.fillStyle = "#6e4520"; g.fillText(`Kölgəlik ${kit.fmt(over, 2)} m`, c.x + 12, fy + 30);
        g.textAlign = "right"; g.fillStyle = blocked || night || !prof ? "#4b5563" : "#8a5200"; g.fillText(night ? "gecədir" : !prof ? "Günəş arxadadır" : blocked ? "qonşu örtür" : `${Math.round(lit * 100)} % işıqda`, c.x + c.w - 12, fy + 30);
    }

    function timeline(g, {list, hours, hour, playing, hot, known}) {
        g.fillStyle = "rgba(28,18,10,.84)"; draw.roundRect(g, 18, 626, 906, 86, 14); g.fill(); g.strokeStyle = "rgba(222,184,110,.4)"; g.lineWidth = 1; g.stroke();
        g.fillStyle = "#20304a"; g.fillRect(BAR.x, BAR.y, BAR.w, BAR.h);
        const w = BAR.w / (BAR.b - BAR.a) / 12 + 0.6;
        for (const [t, k] of list) { if (t < BAR.a || t > BAR.b) continue; g.fillStyle = k > 0.02 ? mix("#8a7f68", "#ffcf4a", k) : "#66788f"; g.fillRect(barX(t) - w / 2, BAR.y, w, BAR.h); }
        g.font = F(13, 700); g.textAlign = "center"; g.fillStyle = "#f3e6cc";
        for (let h = 5; h <= 20; h += 1) { const x = barX(h); g.fillStyle = "rgba(20,14,8,.55)"; g.fillRect(x - 0.5, BAR.y, 1, BAR.h); if (h % 3 === 0) { g.fillStyle = "#f3e6cc"; g.fillText(`${h}:00`, x, BAR.y - 8); } }
        g.textAlign = "right"; g.fillStyle = "#ffd975"; g.fillText(known ? `pəncərədə günəş: ${kit.fmt(hours, 1)} saat` : "", BAR.x + BAR.w, 645); g.textAlign = "left"; g.fillStyle = "#dccba9"; g.fillText("Günün gedişi (sarı: pəncərə işıqlıdır)", BAR.x, 645);
        const x = barX(hour); g.fillStyle = "#fff"; g.strokeStyle = "#d4502c"; g.lineWidth = 3; draw.roundRect(g, x - (hot ? 8 : 6), BAR.y - 6, hot ? 16 : 12, BAR.h + 12, 6); g.fill(); g.stroke();
        g.fillStyle = "#d4502c"; g.beginPath(); g.arc(50, 687, 19, 0, 6.283); g.fill(); g.fillStyle = "#fff"; if (playing) { g.fillRect(43, 679, 5, 16); g.fillRect(52, 679, 5, 16); } else { g.beginPath(); g.moveTo(45, 678); g.lineTo(60, 687); g.lineTo(45, 696); g.closePath(); g.fill(); }
    }
    function hud(g, rows) {
        g.fillStyle = "rgba(28,18,10,.84)"; draw.roundRect(g, 16, 14, 206, 16 + rows.length * 23, 12); g.fill(); g.strokeStyle = "rgba(222,184,110,.4)"; g.lineWidth = 1; g.stroke();
        rows.forEach(([a, b], i) => { const y = 38 + i * 23; g.font = F(13, 600); g.textAlign = "left"; g.fillStyle = "#dccba9"; g.fillText(a, 30, y); g.font = F(14, 800); g.textAlign = "right"; g.fillStyle = "#fff6df"; g.fillText(b, 210, y); });
    }
    function knob(g, p, kind, hot) {
        g.fillStyle = hot ? "#fff" : "#fff4ec"; g.strokeStyle = "#c2481e"; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, hot ? 15 : 13, 0, 6.283); g.fill(); g.stroke(); g.lineWidth = 2.2; g.beginPath();
        if (kind === "up") { g.moveTo(p.x - 4, p.y - 3); g.lineTo(p.x, p.y - 8); g.lineTo(p.x + 4, p.y - 3); g.moveTo(p.x - 4, p.y + 3); g.lineTo(p.x, p.y + 8); g.lineTo(p.x + 4, p.y + 3); } else { g.arc(p.x, p.y, 6, 0.6, 5.2); g.moveTo(p.x + 6.5, p.y - 8); g.lineTo(p.x + 3, p.y - 5); g.lineTo(p.x + 7, p.y - 2); }
        g.stroke();
    }
    function heatKey(g, max) {
        g.fillStyle = "rgba(28,18,10,.84)"; draw.roundRect(g, 936, 456, 248, 58, 10); g.fill(); g.font = F(13, 700); g.fillStyle = "#f3e6cc"; g.textAlign = "left"; g.fillText("0", 950, 502); g.textAlign = "right"; g.fillText(`${kit.fmt(max, 1)} saat`, 1170, 502); g.textAlign = "center"; g.fillText("Gün ərzində günəş", 1060, 474);
        for (let i = 0; i < 24; i++) { g.fillStyle = heatColor(i / 23); g.fillRect(964 + i * 6, 490, 6.4, 13); }
    }
    return {studio, board, heat, heatKey, shadows, skyArc, horizon, sunBall, building, tree, section, timeline, hud, knob};
}
