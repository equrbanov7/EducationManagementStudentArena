// Qradiyent enişi — «Reqressiya» rejiminin səhnəsi: nöqtələr müstəvisi (nöqtələr dartılır, boş yerə
// klik yeni nöqtə qoyur), canlı xətt, analitik həllin kölgəsi, xətalar və (k; b) itki xəritəsi.
import {COL} from "./descent_draw.js";
export const PLANE = {x: 58, y: 84, w: 440, h: 540};
export const LMAP = {x: 552, y: 84, w: 350, h: 350};
const X1 = 5, Y1 = 6, TAU = Math.PI * 2;
export const PTS = [[0.5, 1.2], [1.2, 1.9], [2, 2.1], [3, 3.4], [4, 3.6], [4.6, 4.6]];
export const toPx = p => ({x: PLANE.x + (p[0] / X1) * PLANE.w, y: PLANE.y + PLANE.h - (p[1] / Y1) * PLANE.h});
export const fromPx = p => [Math.round(Math.max(0, Math.min(X1, ((p.x - PLANE.x) / PLANE.w) * X1)) * 100) / 100, Math.round(Math.max(0, Math.min(Y1, ((PLANE.y + PLANE.h - p.y) / PLANE.h) * Y1)) * 100) / 100];
export const inPlane = p => p.x > PLANE.x && p.x < PLANE.x + PLANE.w && p.y > PLANE.y && p.y < PLANE.y + PLANE.h;

export function drawReg(g, D, kit, o) {
    const {draw, fmt} = kit, P = PLANE, text = D.text;
    g.fillStyle = "rgba(20,10,35,.4)"; draw.roundRect(g, P.x - 42, P.y - 18, P.w + 62, P.h + 66, 12); g.fill(); g.fillStyle = "#fffaf0"; draw.roundRect(g, P.x - 42, P.y - 24, P.w + 62, P.h + 66, 12); g.fill();
    g.lineWidth = 1; for (let i = 0; i <= 20; i++) { g.strokeStyle = i % 4 ? "#f0e4d3" : "#d9c6ad"; g.beginPath(); g.moveTo(P.x + (i / 20) * P.w, P.y); g.lineTo(P.x + (i / 20) * P.w, P.y + P.h); g.stroke(); if (i % 4 === 0) text(g, String(i / 4), P.x + (i / 20) * P.w, P.y + P.h + 20, 13, "#5d4a55", "center"); }
    for (let i = 0; i <= 24; i++) { g.strokeStyle = i % 4 ? "#f0e4d3" : "#d9c6ad"; const y = P.y + P.h - (i / 24) * P.h; g.beginPath(); g.moveTo(P.x, y); g.lineTo(P.x + P.w, y); g.stroke(); if (i % 4 === 0) text(g, String(i / 4), P.x - 10, y + 5, 13, "#5d4a55", "right"); }
    text(g, "x", P.x + P.w - 4, P.y + P.h + 34, 14, "#5d4a55", "right", 800); text(g, "y", P.x, P.y - 7, 14, "#5d4a55", "center", 800);
    const c = COL[o.opt], dark = kit.fx.mix(c, "#3a1430", 0.45), line = (k, b) => { const a = toPx([0, b]), z = toPx([X1, k * X1 + b]); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(z.x, z.y); g.stroke(); };
    g.save(); g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip();
    if (o.k != null) for (const p of o.pts) { const a = toPx(p), z = toPx([p[0], o.k * p[0] + o.b]), s = z.y - a.y; g.fillStyle = "rgba(255,122,107,.14)"; if (Math.abs(s) < 400) g.fillRect(a.x, Math.min(a.y, z.y), Math.min(Math.abs(s), 400) * (a.x > P.x + P.w / 2 ? -1 : 1), Math.abs(s)); g.strokeStyle = "#e0604f"; g.lineWidth = 2; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(z.x, z.y); g.stroke(); }
    if (o.fit) { g.strokeStyle = "rgba(60,50,90,.6)"; g.lineWidth = 2.4; g.setLineDash([9, 8]); line(o.fit.k, o.fit.b); g.setLineDash([]); }
    if (o.k != null && Math.abs(o.k) < 1e4) { g.lineCap = "round"; g.strokeStyle = dark; g.lineWidth = 6; line(o.k, o.b); g.strokeStyle = c; g.lineWidth = 3; line(o.k, o.b); }
    g.restore();
    o.pts.forEach((p, i) => { const q = toPx(p), h = o.hot === i, r = h ? 12 : 9.5; g.fillStyle = "rgba(40,20,50,.25)"; g.beginPath(); g.ellipse(q.x + 1, q.y + r, r, 3, 0, 0, TAU); g.fill(); const s = g.createRadialGradient(q.x - 3, q.y - 4, 1, q.x, q.y, r); s.addColorStop(0, "#fff"); s.addColorStop(0.35, "#5a8fd6"); s.addColorStop(1, "#23457e"); g.fillStyle = s; g.beginPath(); g.arc(q.x, q.y, r, 0, TAU); g.fill(); if (i === o.cur) { g.strokeStyle = "#ff9d5c"; g.lineWidth = 2; g.beginPath(); g.arc(q.x, q.y, r + 4, 0, TAU); g.stroke(); } });
    const L = LMAP;
    if (o.fn) { D.plan(g, L, o.fn, o.id, {rs: o.rs, upto: o.upto, goals: [o.fn.min], start: o.start}); text(g, "İtki xəritəsi: k sağa, b yuxarı", L.x, L.y - 14, 14, "#fff", "left", 750); }
    D.card(g, L.x - 5, L.y + L.h + 18, L.w + 10, 188);
    const y = L.y + L.h + 48, x = L.x + 12, cols = [x + 142, x + 240]; text(g, "öyrənilən", cols[0], y, 13, "#d5cfee", "center"); text(g, "analitik", cols[1] + 24, y, 13, "#d5cfee", "center");
    [["k (meyil)", o.k, o.fit?.k], ["b (sərbəst hədd)", o.b, o.fit?.b], ["MSE", o.mse, o.fn?.f0]].forEach(([n, a, b], i) => { const yy = y + 32 + i * 32; text(g, n, x, yy, 14, "#fff", "left", 700); const ok = a != null && b != null && i < 2 && Math.abs(a - b) <= Math.max(0.01 * Math.abs(b), 0.01); text(g, a == null || !Number.isFinite(a) ? "—" : Math.abs(a) > 9999 ? "uçdu" : fmt(a, 3).replace("-", "−"), cols[0] + 16, yy, 16, ok ? "#9dffb8" : kit.fx.mix(c, "#ffffff", 0.3), "center", 800); text(g, b == null ? "—" : fmt(b, 3).replace("-", "−"), cols[1] + 24, yy, 16, "#fff", "center", 700); });
    text(g, o.fn ? "y ≈ k·x + b" : "Nöqtələr bir şaquli xətdədir: xətt seçilmir", x, y + 128, 14, "#ffd596", "left", 700);
}
