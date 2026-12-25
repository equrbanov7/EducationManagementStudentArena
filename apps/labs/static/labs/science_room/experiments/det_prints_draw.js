// Barmaq izi: rəsm — lak qutu və toz, ağ vərəqdəki iz, naxış kartları, tutuşdurma pəncərəsi, 1000 nəfərlik baza.
import * as M from "./det_prints_model.js";

export const SURF = {x: 24, y: 62, w: 800, h: 600, c: 10}, PS = 1.75, SPOTS = [[70, 90], [430, 60], [250, 205], [470, 215]];
export const VIEW = {x: 26, y: 62, z: 3.2, w: 512, h: 640}, CMP = {x: 214, y: 62, z: 3.2, w: 512, h: 640}, GRID = {x: 34, y: 104, s: 19, cols: 40, rows: 25};
export const inside = (b, p) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
const S = 3, step = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Sahədən şəkil: xətlər rəngli, aralıqlar şəffaf; grain — tozun dənəvərliyi. */
export function printImage(f, [cr, cg, cb], {m = null, grain = 0.25, seed = 5, scale = S} = {}) {
    const W = M.GW * scale, H = M.GH * scale, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"), im = g.createImageData(W, H), d = im.data, r = M.rng(seed);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x / scale, v = y / scale, i = (y * W + x) * 4, q = M.at(f, u, v); let a = step(-0.16, 0.26, q); if (m) a *= Math.max(0, M.at(m, u, v)); else { const e = 1 - ((u - 80) / 73) ** 2 - ((v - 100) / 94) ** 2; a *= Math.max(0, Math.min(1, e * 9)); } if (a > 0) a *= 1 - grain * r(); d[i] = cr; d[i + 1] = cg; d[i + 2] = cb; d[i + 3] = a * 255; }
    g.putImageData(im, 0, 0); return c;
}
export function createDraw(kit) {
    const F = kit.draw.font;
    const text = (g, s, x, y, size = 14, col = "#e8edf0", align = "left", w = 600, max) => { g.font = F(size, w); g.textAlign = align; g.fillStyle = col; if (max) g.fillText(s, x, y, max); else g.fillText(s, x, y); };
    const box = (g, x, y, w, h, r, f, s, lw = 1.5) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (f) { g.fillStyle = f; g.fill(); } if (s) { g.strokeStyle = s; g.lineWidth = lw; g.stroke(); } };
    const button = (g, b, label, on = true, main = true) => { const k = g.createLinearGradient(0, b.y, 0, b.y + b.h); (on ? main ? ["#e8a24a", "#b8702a"] : ["#55626c", "#3b464e"] : ["#454d54", "#363d43"]).forEach((c, i) => k.addColorStop(i, c)); box(g, b.x, b.y, b.w, b.h, 9, k, "rgba(255,255,255,.28)"); text(g, label, b.x + b.w / 2, b.y + b.h / 2 + 5, 14, on ? main ? "#251202" : "#fff" : "#aeb7bd", "center", 800, b.w - 12); };
    const make = fn => { const c = document.createElement("canvas"); c.width = 1800; c.height = 1080; const g = c.getContext("2d"); g.scale(1.5, 1.5); fn(g); return c; };
    const desk = g => { const k = g.createLinearGradient(0, 0, 1200, 720); k.addColorStop(0, "#22313a"); k.addColorStop(1, "#141d23"); g.fillStyle = k; g.fillRect(0, 0, 1200, 720); const q = g.createRadialGradient(420, 260, 30, 420, 300, 720); q.addColorStop(0, "rgba(255,216,150,.18)"); q.addColorStop(1, "rgba(255,216,150,0)"); g.fillStyle = q; g.fillRect(0, 0, 1200, 720); };
    const plain = make(desk), lac = make(g => {
        desk(g); const {x, y, w, h} = SURF, r = M.rng(4); g.fillStyle = "rgba(0,0,0,.45)"; g.beginPath(); g.roundRect(x + 8, y + 12, w, h, 26); g.fill();
        const k = g.createLinearGradient(x, y, x + w, y + h); k.addColorStop(0, "#3a1216"); k.addColorStop(0.45, "#1a0709"); k.addColorStop(1, "#2c0d11"); box(g, x, y, w, h, 24, k, "#5c2126", 3); g.strokeStyle = "#c99a45"; g.lineWidth = 2.5; g.beginPath(); g.roundRect(x + 16, y + 16, w - 32, h - 32, 16); g.stroke(); g.lineWidth = 1; g.beginPath(); g.roundRect(x + 23, y + 23, w - 46, h - 46, 12); g.stroke();
        const bud = (px, py, a, s) => { g.save(); g.translate(px, py); g.rotate(a); g.scale(s, s); g.strokeStyle = "#c99a45"; g.fillStyle = "rgba(201,154,69,.75)"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(34, -30, 66, 22, 96, -8); g.stroke(); for (let i = 0; i < 6; i++) { g.save(); g.translate(12 + i * 15, Math.sin(i * 1.4) * 9 - 6); g.rotate(i % 2 ? 1 : -0.8); g.beginPath(); g.ellipse(8, 0, 8, 3.4, 0, 0, 6.283); g.fill(); g.restore(); } g.beginPath(); for (let i = 0; i < 8; i++) { const b = i * Math.PI / 4; g.moveTo(99, -9); g.ellipse(99 + Math.cos(b) * 7, -9 + Math.sin(b) * 7, 6, 3, b, 0, 6.283); } g.fill(); g.restore(); };
        for (const [px, py, a] of [[x + 38, y + 38, 0.75], [x + w - 38, y + 38, 2.4], [x + 38, y + h - 38, -0.75], [x + w - 38, y + h - 38, -2.4]]) { bud(px, py, a, 1); bud(px, py, a - 0.6, 0.75); bud(px, py, a + 0.6, 0.75); }
        for (let i = 0; i < 50; i++) { g.strokeStyle = `rgba(255,220,200,${0.02 + r() * 0.04})`; g.lineWidth = 0.7; const a = x + r() * w, b = y + r() * h; g.beginPath(); g.moveTo(a, b); g.lineTo(a + 40 * r(), b - 16 * r()); g.stroke(); }
        const s = g.createLinearGradient(x, y, x + 420, y + 420); s.addColorStop(0, "rgba(255,255,255,0)"); s.addColorStop(0.42, "rgba(255,240,220,.02)"); s.addColorStop(0.5, "rgba(255,240,220,.13)"); s.addColorStop(0.62, "rgba(255,240,220,.02)"); s.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = s; g.beginPath(); g.roundRect(x, y, w, h, 24); g.fill();
    });
    function brush(g, x, y, sway, load) {
        g.save(); g.translate(x, y); g.rotate(0.5 + sway * 0.12); g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(8, 10, 42, 20, 0, 0, 6.283); g.fill(); g.lineCap = "round"; for (let i = 0; i < 44; i++) { const a = -Math.PI / 2 + (i / 43 - 0.5) * 2.5, q = 34 + (i * 7) % 9; g.strokeStyle = i % 3 ? "#e6dfd2" : "#b9b0a2"; g.lineWidth = 2; g.beginPath(); g.moveTo(Math.cos(a) * 5, -54 + Math.sin(a) * 5); g.quadraticCurveTo(Math.cos(a) * q * 0.8 - sway * 10, -48 + (i % 5), Math.cos(a) * q - sway * 14, 6 - Math.abs(Math.cos(a)) * 18); g.stroke(); }
        if (load) { g.fillStyle = "rgba(240,244,248,.4)"; g.beginPath(); g.ellipse(-sway * 12, -2, 30, 11, 0, 0, 6.283); g.fill(); } g.fillStyle = "#c79a43"; g.beginPath(); g.roundRect(-8, -84, 16, 32, 4); g.fill(); const k = g.createLinearGradient(-7, 0, 7, 0); k.addColorStop(0, "#3a1c10"); k.addColorStop(0.4, "#a35a34"); k.addColorStop(1, "#2a120a"); g.fillStyle = k; g.beginPath(); g.roundRect(-7, -210, 14, 128, 7); g.fill(); g.restore();
    }
    const paper = (g, x, y, w, h) => { g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(x + 5, y + 7, w, h); const k = g.createLinearGradient(x, y, x + w, y + h); k.addColorStop(0, "#fdfbf4"); k.addColorStop(1, "#ece6d6"); g.fillStyle = k; g.fillRect(x, y, w, h); };
    /** İşarə: ucluq — dairə, haça — kvadrat, nüvə — ⊕, delta — üçbucaq. */
    function mark(g, k, x, y, col, s = 9, n) {
        for (const [c, w] of [["rgba(255,255,255,.95)", 5.5], [col, 2.6]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); if (k === "end") g.arc(x, y, s, 0, 6.283); else if (k === "fork") g.rect(x - s * 0.9, y - s * 0.9, s * 1.8, s * 1.8); else if (k === "core") { g.arc(x, y, s * 1.2, 0, 6.283); g.moveTo(x - s * 1.8, y); g.lineTo(x + s * 1.8, y); g.moveTo(x, y - s * 1.8); g.lineTo(x, y + s * 1.8); } else { g.moveTo(x, y - s * 1.5); g.lineTo(x + s * 1.4, y + s); g.lineTo(x - s * 1.4, y + s); g.closePath(); } g.stroke(); }
        if (n) { g.font = F(13, 800); g.textAlign = "left"; g.lineWidth = 4; g.strokeStyle = "rgba(255,255,255,.95)"; g.strokeText(n, x + s + 3, y - s + 1); g.fillStyle = col; g.fillText(n, x + s + 3, y - s + 1); }
    }
    function sample(g, kind, x, y) {                                              // kiçik izah rəsmi
        g.save(); g.beginPath(); g.rect(x, y, 84, 60); g.clip(); g.fillStyle = "#fbf8ef"; g.fillRect(x, y, 84, 60); g.strokeStyle = "#3b3a40"; g.lineWidth = 5; g.lineCap = "round"; for (const o of [6, 54]) { g.beginPath(); g.moveTo(x - 5, y + o); g.lineTo(x + 90, y + o); g.stroke(); }
        g.beginPath(); if (kind === "end") { g.moveTo(x - 5, y + 18); g.lineTo(x + 90, y + 18); g.moveTo(x - 5, y + 42); g.lineTo(x + 90, y + 42); g.moveTo(x - 5, y + 30); g.lineTo(x + 42, y + 30); } else { g.moveTo(x - 5, y + 30); g.lineTo(x + 40, y + 30); g.quadraticCurveTo(x + 52, y + 18, x + 90, y + 18); g.moveTo(x + 40, y + 30); g.quadraticCurveTo(x + 52, y + 42, x + 90, y + 42); } g.stroke(); mark(g, kind, x + 42, y + 30, "#c23b2a", 10); g.restore();
    }
    return {text, box, button, plain, lac, brush, paper, mark, sample};
}
