// Tirin əyilməsi: rəsmlər. Yuxarıda sınaq zalı (tir, dayaqlar, yüklər), aşağıda onunla eyni miqyasda
// çertyoj kağızı (Q və M epürləri), sağda en kəsik və gərginliyin hündürlük üzrə paylanması.
import {L} from "./beam_model.js";

export const G = {X0: 78, PX: 77, Y: 214, FLOOR: 318, BP: 340, VY: 420, VH: 44, MY: 596, MH: 56, KNOB: 690};
export const px = x => G.X0 + x * G.PX;
export const toX = p => (p - G.X0) / G.PX;
const INK = {v: "#8fdcff", m: "#ffcf7a", line: "#e8f3ff", dim: "#a9c4de"};
export const beamH = h => 15 + (h - 80) / 420 * 31;

export function createDraw(kit) {
    const {draw, fx, fmt} = kit, F = draw.font;
    let bg = null;
    const lin = (g, x0, y0, x1, y1, cs) => { const r = g.createLinearGradient(x0, y0, x1, y1); cs.forEach((c, i) => r.addColorStop(i / (cs.length - 1), c)); return r; };
    const text = (g, t, x, y, size, color, align = "left", w = 700) => { g.font = F(size, w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };

    function base(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d");
            b.fillStyle = lin(b, 0, 0, 0, G.BP, ["#f3ead9", "#e6d6bb", "#cdb794"]); b.fillRect(0, 0, W, G.BP);
            // zalın fermaları və pəncərələri
            for (let i = 0; i < 5; i++) { const x = 34 + i * 178; b.fillStyle = lin(b, x, 24, x, 128, ["#fffaf0", "#f8e6c1"]); draw.roundRect(b, x, 22, 132, 104, 4); b.fill(); b.strokeStyle = "#b89d73"; b.lineWidth = 3; b.stroke(); b.lineWidth = 1.5; b.beginPath(); b.moveTo(x + 44, 22); b.lineTo(x + 44, 126); b.moveTo(x + 88, 22); b.lineTo(x + 88, 126); b.moveTo(x, 74); b.lineTo(x + 132, 74); b.stroke(); }
            b.globalAlpha = 0.35; for (let i = 0; i < 5; i++) { const x = 34 + i * 178; b.fillStyle = lin(b, 0, 126, 0, 318, ["rgba(255,248,220,.9)", "rgba(255,248,220,0)"]); b.beginPath(); b.moveTo(x, 126); b.lineTo(x + 132, 126); b.lineTo(x + 84, 318); b.lineTo(x - 70, 318); b.fill(); } b.globalAlpha = 1;
            b.fillStyle = lin(b, 0, G.FLOOR, 0, G.BP, ["#8d7a5c", "#6d5c43"]); b.fillRect(0, G.FLOOR, W, G.BP - G.FLOOR); b.fillStyle = "rgba(255,255,255,.3)"; b.fillRect(0, G.FLOOR, W, 2);
            // çertyoj
            b.fillStyle = lin(b, 0, G.BP, 0, H, ["#173f66", "#0f2c4a"]); b.fillRect(0, G.BP, W, H - G.BP); b.fillStyle = "#0a1f35"; b.fillRect(0, G.BP, W, 4);
            b.lineWidth = 1; for (let x = px(0); x <= px(L) + 1; x += G.PX / 2) { b.strokeStyle = Math.round((x - G.X0) / G.PX * 2) % 2 ? "rgba(255,255,255,.06)" : "rgba(255,255,255,.13)"; b.beginPath(); b.moveTo(x, G.BP + 14); b.lineTo(x, 672); b.stroke(); }
            for (let y = G.BP + 24; y < 675; y += 26) { b.strokeStyle = "rgba(255,255,255,.05)"; b.beginPath(); b.moveTo(px(0), y); b.lineTo(px(L), y); b.stroke(); }
            for (let i = 0; i <= L; i += 2) text(b, i === L ? "10 m" : String(i), px(i), 690, 15, INK.dim, "center");
            // sağ lövhə
            b.fillStyle = "rgba(40,30,15,.18)"; draw.roundRect(b, 893, 26, 292, 288, 12); b.fill();
            b.fillStyle = lin(b, 0, 20, 0, 308, ["#fffdf6", "#f4ead5"]); draw.roundRect(b, 888, 20, 292, 288, 12); b.fill(); b.strokeStyle = "#bfa67c"; b.lineWidth = 2; b.stroke();
            b.fillStyle = "rgba(255,255,255,.06)"; draw.roundRect(b, 888, 358, 292, 346, 12); b.fill(); b.strokeStyle = "rgba(255,255,255,.22)"; b.lineWidth = 1.5; b.stroke();
        }
        g.drawImage(bg, 0, 0);
    }
    const steel = (g, x, y, w, h, c = ["#59636d", "#d6dde3", "#7d8994"]) => { g.fillStyle = lin(g, x, y, x + w, y, c); draw.roundRect(g, x, y, w, h, 3); g.fill(); };
    function pedestal(g, x, y) {
        draw.shadow(g, x, G.FLOOR + 6, 130, 0.35);
        g.fillStyle = lin(g, x - 34, 0, x + 34, 0, ["#a79f92", "#d9d3c8", "#918a7d"]); g.beginPath(); g.moveTo(x - 26, y); g.lineTo(x + 26, y); g.lineTo(x + 36, G.FLOOR + 5); g.lineTo(x - 36, G.FLOOR + 5); g.closePath(); g.fill(); g.strokeStyle = "rgba(60,50,35,.45)"; g.lineWidth = 1.5; g.stroke();
    }
    function pin(g, x, y) { pedestal(g, x, y + 32); g.fillStyle = lin(g, x - 20, 0, x + 20, 0, ["#2f5d8a", "#79b1e0", "#2b527a"]); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 24, y + 32); g.lineTo(x - 24, y + 32); g.closePath(); g.fill(); g.strokeStyle = "#1b3854"; g.lineWidth = 2; g.stroke(); g.fillStyle = "#f8fafc"; g.beginPath(); g.arc(x, y + 7, 5, 0, 7); g.fill(); g.stroke(); }
    function roller(g, x, y, hot) {
        pedestal(g, x, y + 32); g.strokeStyle = "#1b3854"; g.lineWidth = 2;
        for (const d of [-13, 13]) { const r = g.createRadialGradient(x + d - 3, y + 17, 1, x + d, y + 21, 12); r.addColorStop(0, "#f1f7fc"); r.addColorStop(1, "#4b87bb"); g.fillStyle = r; g.beginPath(); g.arc(x + d, y + 21, 11, 0, 7); g.fill(); g.stroke(); }
        g.fillStyle = "#2f5d8a"; draw.roundRect(g, x - 25, y, 50, 10, 3); g.fill(); g.stroke();
        if (hot != null) { g.fillStyle = hot ? "#1d4ed8" : "rgba(29,78,216,.82)"; draw.roundRect(g, x - 30, y + 48, 60, 28, 14); g.fill(); text(g, "◂ B ▸", x, y + 68, 16, "#fff", "center", 800); }
    }
    function wall(g, x, side) {
        const w = 44, x0 = side < 0 ? x - w : x; g.fillStyle = lin(g, x0, 0, x0 + w, 0, side < 0 ? ["#8f887b", "#cfc8bb"] : ["#cfc8bb", "#8f887b"]); g.fillRect(x0, 142, w, G.FLOOR - 138); g.strokeStyle = "rgba(60,50,35,.5)"; g.lineWidth = 2; g.strokeRect(x0, 142, w, G.FLOOR - 138);
        g.lineWidth = 1.2; for (let y = 156; y < G.FLOOR; y += 16) { g.beginPath(); g.moveTo(x0 + 4, y + 10); g.lineTo(x0 + w - 4, y - 8); g.stroke(); }
        for (const d of [-34, 34]) { g.fillStyle = "#4b5563"; g.beginPath(); g.arc(x + side * 14, G.Y + d, 6, 0, 7); g.fill(); }
    }
    /** Tir: yv(x) — oxun əyilməsi (px), tint(x) — kənar lifin nisbi gərginliyi (−1…1). */
    function beam(g, sec, color, yv, tint, hingeX) {
        const h = beamH(sec.h), n = 100, xs = []; for (let i = 0; i <= n; i++) xs.push(L * i / n);
        const strip = (t0, t1) => { g.beginPath(); xs.forEach((x, i) => { const y = G.Y + yv(x) - h / 2 + t0 * h; i ? g.lineTo(px(x), y) : g.moveTo(px(x), y); }); for (let i = n; i >= 0; i--) g.lineTo(px(xs[i]), G.Y + yv(xs[i]) - h / 2 + t1 * h); g.closePath(); };
        strip(0, 1); g.fillStyle = lin(g, 0, G.Y - h / 2, 0, G.Y + h / 2, [fx.mix(color, "#ffffff", 0.45), color, fx.mix(color, "#000000", 0.35)]); g.fill();
        if (sec.shape === "ibeam") { strip(0.16, 0.84); g.fillStyle = fx.mix(color, "#000000", 0.28); g.fill(); strip(0.16, 0.24); g.fillStyle = "rgba(0,0,0,.25)"; g.fill(); }
        else if (sec.shape === "box") { strip(0.08, 0.12); g.fillStyle = "rgba(255,255,255,.5)"; g.fill(); strip(0.88, 0.92); g.fillStyle = "rgba(0,0,0,.3)"; g.fill(); }
        const e = Math.max(5, h * 0.24);
        for (let i = 0; i < n; i++) {
            const k = tint((xs[i] + xs[i + 1]) / 2), a = Math.min(1, Math.abs(k)); if (a < 0.02) continue;
            const x0 = px(xs[i]), x1 = px(xs[i + 1]) + 0.6, y0 = G.Y + yv(xs[i]), y1 = G.Y + yv(xs[i + 1]);
            for (const s of [-1, 1]) { g.fillStyle = (s * k > 0) ? `rgba(220,38,38,${a * 0.9})` : `rgba(37,99,235,${a * 0.9})`; g.beginPath(); g.moveTo(x0, y0 + s * h / 2); g.lineTo(x1, y1 + s * h / 2); g.lineTo(x1, y1 + s * (h / 2 - e)); g.lineTo(x0, y0 + s * (h / 2 - e)); g.fill(); }
        }
        strip(0, 1); g.strokeStyle = "rgba(25,35,45,.8)"; g.lineWidth = 1.8; g.stroke();
        if (hingeX != null) { const X = px(hingeX), y = G.Y + yv(hingeX); g.strokeStyle = "#1f2937"; g.lineWidth = 5; g.beginPath(); g.moveTo(X - 3, y - h / 2 - 2); g.lineTo(X + 4, y - h / 6); g.lineTo(X - 4, y + h / 6); g.lineTo(X + 3, y + h / 2 + 2); g.stroke(); }
    }
    function weight(g, x, top, P, name, hot) {
        const s = 40 + Math.min(1, P / 100) * 22, w = s * 1.35; g.save(); g.translate(x, top);
        g.fillStyle = lin(g, -w / 2, 0, w / 2, 0, ["#7f1d1d", "#ef6a4c", "#8f2318"]); g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(-w / 2 + 7, -s); g.lineTo(w / 2 - 7, -s); g.lineTo(w / 2, 0); g.closePath(); g.fill(); g.strokeStyle = hot ? "#fff" : "#4c120c"; g.lineWidth = hot ? 3 : 2; g.stroke();
        g.strokeStyle = "#374151"; g.lineWidth = 5; g.beginPath(); g.arc(0, -s - 3, 9, Math.PI, 0); g.stroke(); g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(-w / 2 + 9, -s + 4, w - 18, 4);
        text(g, name, 0, -s / 2 - 1, 15, "#ffe4d9", "center", 800); text(g, `${fmt(P, 0)} kN`, 0, -s / 2 + 17, 16, "#fff", "center", 800); g.restore();
    }
    function sand(g, a, b, q, topAt, hot) {
        const hh = 12 + q * 1.1, xa = px(a), xb = px(b), n = Math.max(2, Math.round((xb - xa) / 8));
        g.beginPath(); for (let i = 0; i <= n; i++) { const x = xa + (xb - xa) * i / n; i ? g.lineTo(x, topAt(toX(x))) : g.moveTo(x, topAt(toX(x))); }
        for (let i = n; i >= 0; i--) { const x = xa + (xb - xa) * i / n; g.lineTo(x, topAt(toX(x)) - hh * Math.min(1, Math.min(i, n - i) / 2 + 0.35) + Math.sin(i * 1.9) * 1.5); }
        g.closePath(); g.fillStyle = lin(g, 0, G.Y - 70, 0, G.Y, ["#f0c978", "#c08a37"]); g.fill(); g.strokeStyle = hot ? "#1d4ed8" : "#7a531a"; g.lineWidth = 2; g.stroke();
        for (const x of [xa, xb]) { const y = topAt(toX(x)) - hh - 12; g.fillStyle = "#1d4ed8"; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); text(g, "↔", x, y + 5, 15, "#fff", "center", 800); }
    }
    function react(g, x, y, R, name) {
        if (Math.abs(R) < 0.05) return; const up = R > 0, len = 24 + Math.min(24, Math.abs(R) * 0.4), c = up ? "#15803d" : "#b91c1c", x0 = x + 48;
        draw.arrow(g, x0, up ? y + 74 : y + 74 - len, x0, up ? y + 74 - len : y + 74, c, 5); draw.tag(g, `${name} = ${fmt(R, 1).replace("-", "−")} kN`, x0 + 10, y + 60, {color: c, size: 15, align: "left"});
    }
    /** Epür: f(x), miqyas k, dir=+1 müsbəti aşağı çəkir. */
    function diagram(g, X, f, y0, k, dir, color, title, unit, peak) {
        g.beginPath(); g.moveTo(px(0), y0); for (const x of X) g.lineTo(px(x), y0 + dir * f(x) * k); g.lineTo(px(L), y0); g.closePath(); g.fillStyle = fx.rgba(color, 0.2); g.fill(); g.strokeStyle = color; g.lineWidth = 3; g.stroke();
        g.strokeStyle = fx.rgba(color, 0.35); g.lineWidth = 1; for (let x = 0.25; x < L; x += 0.25) { const v = f(x); g.beginPath(); g.moveTo(px(x), y0); g.lineTo(px(x), y0 + dir * v * k); g.stroke(); }
        g.strokeStyle = INK.line; g.lineWidth = 2; g.beginPath(); g.moveTo(px(0) - 8, y0); g.lineTo(px(L) + 8, y0); g.stroke();
        g.save(); g.translate(38, y0); g.rotate(-Math.PI / 2); text(g, title, 0, -4, 19, color, "center", 800); text(g, unit, 0, 15, 14, INK.dim, "center"); g.restore();
        for (const p of peak) { const y = y0 + dir * p.v * k; g.fillStyle = color; g.beginPath(); g.arc(px(p.x), y, 5, 0, 7); g.fill(); draw.tag(g, fmt(p.v, 1).replace("-", "−"), fx.clamp(px(p.x), px(0) + 34, px(L) - 34), y + (y >= y0 ? 1 : -1) * 18, {bg: "#0c2540", color, size: 16, border: fx.rgba(color, 0.5)}); }
    }
    function cut(g, x, yv, r, hot, kv, km) {
        const X = px(x); g.strokeStyle = "#fb7185"; g.lineWidth = 2.5; g.setLineDash([9, 6]); g.beginPath(); g.moveTo(X, G.Y + yv - 44); g.lineTo(X, G.KNOB - 20); g.stroke(); g.setLineDash([]);
        for (const [y, v, c] of [[G.VY - r.v * kv, r.v, INK.v], [G.MY + r.m * km, r.m, INK.m]]) { g.fillStyle = "#fff"; g.beginPath(); g.arc(X, y, 6, 0, 7); g.fill(); g.strokeStyle = c; g.lineWidth = 3; g.stroke(); }
        g.fillStyle = hot ? "#f43f5e" : "#e11d48"; draw.roundRect(g, X - 46, G.KNOB - 20, 92, 40, 20); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); text(g, `◂ ${fmt(x, 2)} ▸`, X, G.KNOB + 6, 17, "#fff", "center", 800);
    }
    /** Sağ üst: en kəsik + σ(y) paylanması (kəsik xəttinin durduğu yerdə). */
    function sectionView(g, sec, color, sTop, allow, tau) {
        const cx = 958, cy = 178, k = 178 / 500, h = sec.h * k, b = sec.b * k, tf = Math.max(3, sec.tf * k), tw = Math.max(3, sec.tw * k);
        text(g, "En kəsik", 906, 50, 18, "#4a3a1e", "left", 800); text(g, "σ (y)", 1100, 50, 18, "#4a3a1e", "center", 800);
        g.fillStyle = lin(g, cx - b / 2, 0, cx + b / 2, 0, [fx.mix(color, "#000000", 0.15), fx.mix(color, "#ffffff", 0.35), fx.mix(color, "#000000", 0.2)]); g.strokeStyle = "#374151"; g.lineWidth = 2;
        g.beginPath(); if (sec.shape === "rect") g.rect(cx - b / 2, cy - h / 2, b, h); else if (sec.shape === "box") { g.rect(cx - b / 2, cy - h / 2, b, h); g.rect(cx - b / 2 + tw / 2, cy - h / 2 + tf, b - tw, h - 2 * tf); }
        else { g.moveTo(cx - b / 2, cy - h / 2); g.lineTo(cx + b / 2, cy - h / 2); g.lineTo(cx + b / 2, cy - h / 2 + tf); g.lineTo(cx + tw / 2, cy - h / 2 + tf); g.lineTo(cx + tw / 2, cy + h / 2 - tf); g.lineTo(cx + b / 2, cy + h / 2 - tf); g.lineTo(cx + b / 2, cy + h / 2); g.lineTo(cx - b / 2, cy + h / 2); g.lineTo(cx - b / 2, cy + h / 2 - tf); g.lineTo(cx - tw / 2, cy + h / 2 - tf); g.lineTo(cx - tw / 2, cy - h / 2 + tf); g.lineTo(cx - b / 2, cy - h / 2 + tf); g.closePath(); }
        g.fill("evenodd"); g.stroke();
        g.strokeStyle = "#8a6d3b"; g.setLineDash([6, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(900, cy); g.lineTo(1170, cy); g.stroke(); g.setLineDash([]);
        const x0 = 1100, s = fx.clamp(sTop / allow, -1.25, 1.25) * 50;                                           // sTop > 0: üst lif dartılır
        for (const [sgn, v] of [[-1, s], [1, -s]]) { g.fillStyle = v > 0 ? "rgba(220,38,38,.55)" : "rgba(37,99,235,.55)"; g.beginPath(); g.moveTo(x0, cy); g.lineTo(x0 + v, cy + sgn * h / 2); g.lineTo(x0, cy + sgn * h / 2); g.closePath(); g.fill(); }
        g.strokeStyle = "#374151"; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, cy - h / 2 - 6); g.lineTo(x0, cy + h / 2 + 6); g.moveTo(x0 + s, cy - h / 2); g.lineTo(x0 - s, cy + h / 2); g.stroke();
        text(g, `${fmt(Math.abs(sTop), 0)} MPa`, x0, cy + 112, 17, "#4a3a1e", "center", 800); text(g, `h = ${fmt(sec.h, 0)} mm`, cx, cy + 112, 17, "#4a3a1e", "center", 800);
        if (h > 40) text(g, `τ = ${fmt(tau, 1)}`, 1168, cy - 6, 14, "#6b5527", "right");
    }
    function gauges(g, rows) {
        rows.forEach((r, i) => {
            const y = 392 + i * 76, k = Math.min(1.3, r.k), bad = r.k > 1.0001; text(g, r.name, 906, y, 16, INK.line, "left", 700); text(g, r.text, 1164, y + 22, 18, bad ? "#fda4af" : "#bbf7d0", "right", 800);
            g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, 906, y + 30, 258, 14, 7); g.fill(); g.fillStyle = bad ? "#fb7185" : k > 0.8 ? "#fbbf24" : "#4ade80"; draw.roundRect(g, 906, y + 30, Math.max(14, 258 * k / 1.3), 14, 7); g.fill(); g.fillStyle = "#fff"; g.fillRect(906 + 258 / 1.3, y + 26, 2, 22);
        });
    }
    return {base, pin, roller, wall, beam, weight, sand, react, diagram, cut, sectionView, gauges, text, steel, INK};
}
