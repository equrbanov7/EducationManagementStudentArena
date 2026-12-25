// Dördbəndli mexanizm: rəsmlər. Solda çertyoj taxtası və rəngli metal bəndlər, sağda ötürmə bucağının
// şkalası və tətbiq pəncərəsi (yeriyən maşın və ya şəpinq dəzgahının gedişi).
import {DEG, TAU} from "./linkage_model.js";

export const K = {OX: 262, OY: 478, S: 1.1, PX: 826, PW: 352};
export const sx = x => K.OX + x * K.S, sy = y => K.OY - y * K.S;
export const mm = p => ({x: (p.x - K.OX) / K.S, y: (K.OY - p.y) / K.S});
const COL = {a: "#e2553a", b: "#2f6fd6", c: "#149a83", d: "#4a5561"};

export function createDraw(kit) {
    const {draw, fx, fmt} = kit, F = draw.font; let bg = null;
    const lin = (g, x0, y0, x1, y1, cs) => { const r = g.createLinearGradient(x0, y0, x1, y1); cs.forEach((c, i) => r.addColorStop(i / (cs.length - 1), c)); return r; };
    const text = (g, t, x, y, size, color, align = "left", w = 700) => { g.font = F(size, w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
    const card = (b, x, y, w, h) => { b.fillStyle = "rgba(30,20,10,.28)"; draw.roundRect(b, x + 5, y + 7, w, h, 14); b.fill(); b.fillStyle = lin(b, 0, y, 0, y + h, ["#fffdf7", "#f3ead8"]); draw.roundRect(b, x, y, w, h, 14); b.fill(); b.strokeStyle = "#a98a5c"; b.lineWidth = 2; b.stroke(); };

    function base(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d");
            b.fillStyle = lin(b, 0, 0, W, H, ["#8a5a34", "#6e4425", "#7d4f2c"]); b.fillRect(0, 0, W, H); for (let i = 0; i < 46; i++) { b.strokeStyle = `rgba(${i % 2 ? "255,220,170" : "40,20,5"},.07)`; b.lineWidth = 1 + i % 3; b.beginPath(); b.moveTo(0, i * 16); b.bezierCurveTo(400, i * 16 + 14 * Math.sin(i), 800, i * 16 - 16 * Math.sin(i * 1.7), W, i * 16 + 6); b.stroke(); }
            b.fillStyle = "rgba(25,12,2,.4)"; b.fillRect(26, 26, 782, 682); b.fillStyle = lin(b, 0, 16, 0, 700, ["#fbf6ea", "#f1e8d3"]); b.fillRect(18, 16, 782, 684);
            for (let m = -22; m <= 49; m++) { const x = sx(m * 10); if (x < 18 || x > 800) continue; b.strokeStyle = m % 5 ? "rgba(180,120,60,.13)" : "rgba(180,120,60,.32)"; b.lineWidth = 1; b.beginPath(); b.moveTo(x, 16); b.lineTo(x, 700); b.stroke(); }
            for (let m = -21; m <= 43; m++) { const y = sy(m * 10); if (y < 16 || y > 700) continue; b.strokeStyle = m % 5 ? "rgba(180,120,60,.13)" : "rgba(180,120,60,.32)"; b.beginPath(); b.moveTo(18, y); b.lineTo(800, y); b.stroke(); }
            b.strokeStyle = "#55371d"; b.lineWidth = 2; b.beginPath(); b.moveTo(660, 684); b.lineTo(660 + 100 * K.S, 684); b.moveTo(660, 677); b.lineTo(660, 691); b.moveTo(770, 677); b.lineTo(770, 691); b.stroke(); text(b, "100 mm", 715, 673, 15, "#55371d", "center");
            for (const [x, y] of [[34, 32], [784, 32]]) { const r = b.createRadialGradient(x - 2, y - 3, 1, x, y, 9); r.addColorStop(0, "#fff3c9"); r.addColorStop(1, "#a5742a"); b.fillStyle = r; b.beginPath(); b.arc(x, y, 8, 0, 7); b.fill(); }
            card(b, K.PX, 16, K.PW, 208); card(b, K.PX, 240, K.PW, 460);
        }
        g.drawImage(bg, 0, 0);
    }
    /** Metal bənd: ucları dairəvi, ortası oyuq, anod rəngli. */
    function link(g, p, q, color, w = 26, hot) {
        const a = Math.atan2(q.y - p.y, q.x - p.x), L = Math.hypot(q.x - p.x, q.y - p.y); g.save(); g.translate(p.x + 4, p.y + 7); g.rotate(a); g.fillStyle = "rgba(60,35,10,.22)"; draw.roundRect(g, -w / 2, -w / 2, L + w, w, w / 2); g.fill(); g.restore();
        g.save(); g.translate(p.x, p.y); g.rotate(a); g.fillStyle = lin(g, 0, -w / 2, 0, w / 2, [fx.mix(color, "#ffffff", 0.45), color, fx.mix(color, "#000000", 0.3)]); draw.roundRect(g, -w / 2, -w / 2, L + w, w, w / 2); g.fill(); g.strokeStyle = hot ? "#fff" : fx.mix(color, "#000000", 0.5); g.lineWidth = hot ? 3 : 1.6; g.stroke();
        if (L > 74) { g.fillStyle = fx.mix(color, "#000000", 0.34); draw.roundRect(g, 26, -w * 0.17, L - 52, w * 0.34, w * 0.17); g.fill(); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1; g.stroke(); } g.restore();
    }
    const label = (g, p, q, t, color, off = 28) => { const L = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / L, ny = (q.x - p.x) / L; draw.tag(g, t, (p.x + q.x) / 2 + nx * off, (p.y + q.y) / 2 + ny * off, {bg: "rgba(255,252,243,.95)", color: fx.mix(color, "#000000", 0.25), size: 16, border: color}); };
    function joint(g, p, r, hot, color = "#e9eef2") { const q = g.createRadialGradient(p.x - r * 0.3, p.y - r * 0.4, 1, p.x, p.y, r); q.addColorStop(0, "#ffffff"); q.addColorStop(1, color); g.fillStyle = q; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill(); g.strokeStyle = hot ? "#1d4ed8" : "#27313a"; g.lineWidth = hot ? 4 : 2; g.stroke(); g.fillStyle = "#27313a"; g.beginPath(); g.arc(p.x, p.y, r * 0.28, 0, 7); g.fill(); }
    function anchor(g, p, name) { g.fillStyle = lin(g, p.x - 30, 0, p.x + 30, 0, ["#6b7681", "#aeb8c1", "#5b6670"]); g.beginPath(); g.moveTo(p.x - 14, p.y); g.lineTo(p.x + 14, p.y); g.lineTo(p.x + 30, p.y + 40); g.lineTo(p.x - 30, p.y + 40); g.closePath(); g.fill(); g.strokeStyle = "#2b343c"; g.lineWidth = 2; g.stroke(); g.lineWidth = 1.6; for (let x = -28; x < 32; x += 10) { g.beginPath(); g.moveTo(p.x + x, p.y + 41); g.lineTo(p.x + x - 9, p.y + 51); g.stroke(); } text(g, name, p.x, p.y + 71, 16, "#2b343c", "center", 800); }
    function ground(g, p, q) { g.strokeStyle = fx.rgba(COL.d, 0.75); g.lineWidth = 4; g.setLineDash([14, 7]); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); g.setLineDash([]); }
    function curve(g, pts, fit, k, now) {
        if (!pts?.length) return; g.save(); g.beginPath(); g.rect(18, 16, 782, 684); g.clip(); g.strokeStyle = "rgba(91,60,168,.9)"; g.lineWidth = 3; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(sx(p.x), sy(p.y)) : g.moveTo(sx(p.x), sy(p.y)))); g.closePath(); g.stroke(); g.fillStyle = "rgba(91,60,168,.06)"; g.fill();
        if (fit) { g.strokeStyle = "rgba(22,163,74,.9)"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); for (let i = 0; i <= fit.w; i += 4) { const p = pts[(fit.i + i) % pts.length]; i ? g.lineTo(sx(p.x), sy(p.y)) : g.moveTo(sx(p.x), sy(p.y)); } g.stroke(); g.lineCap = "butt"; }
        g.fillStyle = "#5b3ca8"; for (let i = 0; i < 24; i++) { const p = pts[Math.floor(i * pts.length / 24)]; g.beginPath(); g.arc(sx(p.x), sy(p.y), 3.4, 0, 7); g.fill(); } g.restore();
    }
    function plate(g, A, B, P, hot) { g.fillStyle = "rgba(47,111,214,.2)"; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.lineTo(P.x, P.y); g.closePath(); g.fill(); g.strokeStyle = "rgba(30,80,170,.55)"; g.lineWidth = 2; g.stroke(); }
    function pen(g, P, hot) { g.fillStyle = hot ? "#7c4dff" : "#5b3ca8"; g.beginPath(); g.arc(P.x, P.y, 13, 0, 7); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 3; g.stroke(); text(g, "P", P.x, P.y + 6, 16, "#fff", "center", 800); }
    function dial(g, mu, min, title) {
        const cx = K.PX + 112, cy = 176, R = 92; text(g, title, K.PX + 18, 46, 17, "#4a3416", "left", 800);
        for (const [a0, a1, c] of [[0, 30, "#ef9a8a"], [30, 45, "#f5d489"], [45, 90, "#a4d8a8"]]) { g.strokeStyle = c; g.lineWidth = 16; g.beginPath(); g.arc(cx, cy, R, Math.PI + a0 / 90 * Math.PI, Math.PI + a1 / 90 * Math.PI); g.stroke(); }
        for (let v = 0; v <= 90; v += 15) { const a = Math.PI + v / 90 * Math.PI; g.strokeStyle = "#4a3416"; g.lineWidth = 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - 12), cy + Math.sin(a) * (R - 12)); g.lineTo(cx + Math.cos(a) * (R + 9), cy + Math.sin(a) * (R + 9)); g.stroke(); }
        const na = Math.PI + (mu ?? 0) / 90 * Math.PI; g.strokeStyle = "#a3221a"; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(na) * (R - 6), cy + Math.sin(na) * (R - 6)); g.stroke(); g.fillStyle = "#4a3416"; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.fill();
        text(g, "0°", cx - R, cy + 22, 14, "#4a3416", "center"); text(g, "90°", cx + R, cy + 22, 14, "#4a3416", "center");
        text(g, mu == null ? "—" : `μ = ${fmt(mu, 0)}°`, K.PX + 336, 98, 24, "#4a3416", "right", 800); text(g, "ən kiçik", K.PX + 336, 136, 15, "#7a603a", "right"); text(g, min == null ? "—" : `${fmt(min, 0)}°`, K.PX + 336, 162, 24, min >= 45 ? "#15803d" : min >= 30 ? "#a16207" : "#b91c1c", "right", 800);
    }
    /** Yeriyən maşın: gövdə, iki ayağın mexanizmi, ayaq izi, sürüşən yer. */
    function walker(g, m, poses, W, th, dist, tilt, t) {
        const x0 = K.PX + 2, y0 = 242, w = K.PW - 4, h = 456, gy = 640, cx = K.PX + 176; g.save(); draw.roundRect(g, x0, y0, w, h, 12); g.clip();
        g.fillStyle = lin(g, 0, y0, 0, gy, ["#cfe7f3", "#f5ecd6"]); g.fillRect(x0, y0, w, gy - y0); g.fillStyle = "#e3cfa4"; for (let i = 0; i < 4; i++) { const X = x0 + ((i * 150 - dist * 0.12) % 600 + 600) % 600 - 120; g.beginPath(); g.ellipse(X, gy + 8, 110, 52, 0, Math.PI, 0); g.fill(); }
        g.fillStyle = lin(g, 0, gy, 0, y0 + h, ["#b98a4f", "#8c6234"]); g.fillRect(x0, gy, w, 80);
        if (!W) { text(g, "Dirsək tam dönmür:", cx, 400, 18, "#7f1d1d", "center", 800); text(g, "maşın yeriyə bilmir", cx, 426, 18, "#7f1d1d", "center", 800); g.restore(); return; }
        const n = W.body.length, i = Math.floor(((th / TAU) % 1 + 1) % 1 * n) % n, hb = W.body[i].h, top = Math.max(...W.body.map(q => q.h)), s = Math.min(0.62, 235 / Math.max(120, top + 60)), ok = Math.min(...W.body.map(q => q.h)) > 40;
        g.strokeStyle = "rgba(255,235,200,.7)"; g.lineWidth = 3; for (let k = -1; k < 12; k++) { const X = x0 + (((k * 60 - dist * s) % 420) + 420) % 420 - 20; g.beginPath(); g.moveTo(X, gy + 10); g.lineTo(X - 10, gy + 22); g.stroke(); }
        const c = Math.cos(tilt), q = Math.sin(tilt), by = gy - 8 - hb * s, mid = m.d / 2, R = p => ({x: cx + ((p.x * c - p.y * q) - mid * c) * s, y: by - ((p.x * q + p.y * c)) * s});
        if (ok) { draw.shadow(g, cx, gy + 4, 200, 0.35); g.fillStyle = lin(g, 0, by - 56, 0, by + 20, ["#f7b64a", "#cf7a1c"]); const O4 = R({x: m.d, y: 0}), O2 = R({x: 0, y: 0}), xa = Math.min(O2.x, O4.x) - 34, xb = Math.max(O2.x, O4.x) + 34, ya = Math.min(O2.y, O4.y) - 44, yb = Math.max(O2.y, O4.y) + 18; draw.roundRect(g, xa, ya, xb - xa, yb - ya, 18); g.fill(); g.strokeStyle = "#7a430b"; g.lineWidth = 2.5; g.stroke(); g.fillStyle = "#17324a"; draw.roundRect(g, W.dir >= 0 ? xb - 40 : xa + 12, ya + 10, 28, 18, 6); g.fill(); g.fillStyle = "#a5e8ff"; g.fillRect((W.dir >= 0 ? xb - 40 : xa + 12) + 5, ya + 14, 8, 5); }
        const Q = W.Q; poses.forEach((p, k) => {
            if (!p) return; const col = k ? 0.35 : 0, A = R(p.A), B = R(p.B), P = R(p.P), O2 = R({x: 0, y: 0}), O4 = R({x: m.d, y: 0}), ln = (u, v, cc, lw) => { g.strokeStyle = fx.mix(cc, "#ffffff", col); g.lineWidth = lw; g.lineCap = "round"; g.beginPath(); g.moveTo(u.x, u.y); g.lineTo(v.x, v.y); g.stroke(); };
            g.strokeStyle = `rgba(91,60,168,${k ? 0.2 : 0.45})`; g.lineWidth = 1.5; if (!k) { g.beginPath(); Q.forEach((z, j) => { const X = cx + (z.x - mid * c) * s, Y = by - z.y * s; j ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); g.stroke(); }
            g.fillStyle = `rgba(47,111,214,${k ? 0.12 : 0.28})`; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.lineTo(P.x, P.y); g.fill(); ln(A, P, COL.b, 7); ln(B, P, COL.b, 5); ln(A, B, COL.b, 5); ln(O4, B, COL.c, 6); ln(O2, A, COL.a, 7); g.fillStyle = "#33261a"; g.beginPath(); g.ellipse(P.x, P.y + 2, 13, 7, 0, 0, 7); g.fill();
        });
        g.lineCap = "butt"; if (!ok) draw.tag(g, "ayaq gövdədən aşağı çatmır", cx, 300, {bg: "#7f1d1d", color: "#fff", size: 16}); g.restore();
        text(g, `addım ${fmt(W.step, 0)} mm`, K.PX + 18, 686, 17, "#fff5e0", "left", 800); text(g, `titrəmə ${fmt(Math.min(999, W.bob * 100), 0)} %`, K.PX + 334, 686, 17, W.bob <= 0.15 ? "#c9f7cf" : "#ffe08a", "right", 800); text(g, `yol ${fmt(Math.abs(dist) / 1000, 2)} m`, K.PX + 18, 272, 17, "#17324a", "left", 800);
    }
    /** Dirsək-sürgü: x(θ) qrafiki; iş gedişi yaşıl, qayıtma narıncı. */
    function strokePlot(g, xs, th, info, workDir) {
        const x0 = K.PX + 44, y0 = 300, w = 290, h = 210; text(g, "Sürgünün yolu x(θ)", K.PX + 18, 272, 17, "#4a3416", "left", 800); g.strokeStyle = "#8a6d3b"; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0, y0 + h); g.lineTo(x0 + w, y0 + h); g.stroke();
        for (const v of [0, 90, 180, 270, 360]) text(g, `${v}°`, x0 + v / 360 * w, y0 + h + 20, 14, "#4a3416", "center"); if (!xs) { text(g, "Dirsək tam dönmür", x0 + w / 2, y0 + 110, 18, "#7f1d1d", "center", 800); return; }
        const lo = Math.min(...xs), hi = Math.max(...xs), n = xs.length, X = i => x0 + i / n * w, Y = v => y0 + h - 12 - (v - lo) / (hi - lo) * (h - 26); g.lineWidth = 5; for (let i = 0; i < n; i++) { const a = xs[i], b = xs[(i + 1) % n]; if (i === n - 1) break; g.strokeStyle = (b > a) === (workDir > 0) ? "#15803d" : "#ea7317"; g.beginPath(); g.moveTo(X(i), Y(a)); g.lineTo(X(i + 1) + 0.5, Y(b)); g.stroke(); }
        const j = Math.floor(((th / TAU) % 1 + 1) % 1 * n) % n; g.fillStyle = "#fff"; g.beginPath(); g.arc(X(j), Y(xs[j]), 7, 0, 7); g.fill(); g.strokeStyle = "#a3221a"; g.lineWidth = 3; g.stroke();
        const deg = 180 + info.alpha; g.fillStyle = "#15803d"; g.fillRect(K.PX + 18, 560, 316 * deg / 360, 26); g.fillStyle = "#ea7317"; g.fillRect(K.PX + 18 + 316 * deg / 360, 560, 316 * (1 - deg / 360), 26); text(g, `iş gedişi ${fmt(deg, 0)}°`, K.PX + 26, 579, 15, "#fff", "left", 800); text(g, `${fmt(360 - deg, 0)}°`, K.PX + 326, 579, 15, "#2a1300", "right", 800);
        text(g, `K = ${fmt(info.K, 2)}`, K.PX + 18, 628, 26, "#4a3416", "left", 800); text(g, `gediş ${fmt(info.stroke, 0)} mm`, K.PX + 334, 628, 19, "#4a3416", "right", 800); text(g, "yaşıl: yavaş iş gedişi, narıncı: qayıtma", K.PX + 18, 668, 15, "#6b5230");
    }
    function rail(g, e, B, xs) { const y = sy(e), lo = sx(Math.min(...(xs || [B.x])) - 46), hi = sx(Math.max(...(xs || [B.x])) + 46); g.fillStyle = lin(g, 0, y + 18, 0, y + 32, ["#aab4bd", "#59646e"]); g.fillRect(lo, y + 18, hi - lo, 12); g.fillRect(lo, y - 30, hi - lo, 10); g.strokeStyle = "#2b343c"; g.lineWidth = 1.5; g.strokeRect(lo, y + 18, hi - lo, 12); g.strokeRect(lo, y - 30, hi - lo, 10); const X = sx(B.x); g.fillStyle = lin(g, 0, y - 20, 0, y + 18, ["#b7efe1", COL.c, "#0b5c4d"]); draw.roundRect(g, X - 38, y - 19, 76, 36, 6); g.fill(); g.strokeStyle = "#07463a"; g.lineWidth = 2; g.stroke(); }
    return {base, link, label, joint, anchor, ground, curve, plate, pen, dial, walker, strokePlot, rail, text, COL, DEG};
}
