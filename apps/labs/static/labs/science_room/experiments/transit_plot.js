// Ekzoplanet ovu: işıq əyrisi monitoru, qatlama monitoru və dövr çarxı.
import {CAD, bodies, phaseDays} from "./transit_model.js";

export const LC = {x: 548, y: 84, w: 632, h: 276, px: 612, pw: 552, py: 132, ph: 182};
export const FO = {x: 548, y: 376, w: 632, h: 330, px: 612, pw: 400, py: 414, ph: 246};
export const KNOB = {x: 1100, y: 562, r: 50};
export const INK = ["#ffd166", "#6fd3c4", "#f2937a", "#9cc4ff"];

export function createPlots(kit) {
    const {draw} = kit, buf = document.createElement("canvas"); buf.width = FO.pw * 2; buf.height = FO.ph * 2;
    let shade = null;
    function frame(g, b, title) {
        g.fillStyle = "#2a3246"; draw.roundRect(g, b.x, b.y, b.w, b.h, 12); g.fill(); shade ??= (() => { const q = g.createLinearGradient(0, 80, 0, 720); q.addColorStop(0, "#0a1322"); q.addColorStop(1, "#07101c"); return q; })();
        g.fillStyle = shade; draw.roundRect(g, b.x + 6, b.y + 6, b.w - 12, b.h - 12, 8); g.fill(); g.font = draw.font(14, 800); g.textAlign = "left"; g.fillStyle = "#dbe7fb"; g.fillText(title, b.x + 18, b.y + 27);
    }
    const pct = (v, d) => kit.fmt(v * 100, d);
    /** İşıq əyrisi: ölçülmüş nöqtələr, işarələr, kursor. Qaytarır: x(t). */
    function light(g, o) {
        const {px, pw, py, ph} = LC, X = t => px + (t - o.t0) / (o.t1 - o.t0) * pw; frame(g, LC, "İşıq əyrisi");
        const i0 = Math.max(0, Math.ceil(o.t0 / CAD)), i1 = Math.min(o.n - 1, Math.floor(o.t1 / CAD)); let lo = 0.998, hi = 1.001; for (let i = i0; i <= i1; i++) { if (o.y[i] < lo) lo = o.y[i]; if (o.y[i] > hi) hi = o.y[i]; }
        const pad = (hi - lo) * 0.09; lo -= pad; hi += pad; const Y = v => py + (hi - v) / (hi - lo) * ph; g.font = draw.font(13, 600); g.lineWidth = 1;
        for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, y = Y(v); g.strokeStyle = "rgba(150,180,230,.13)"; g.beginPath(); g.moveTo(px, y); g.lineTo(px + pw, y); g.stroke(); g.textAlign = "right"; g.fillStyle = "#9fb2d3"; g.fillText(pct(v, 1), px - 7, y + 4); }
        const st = [1, 2, 5, 10, 20].find(q => (o.t1 - o.t0) / q <= 9) || 20; g.textAlign = "center"; for (let d = Math.ceil(o.t0 / st) * st; d <= o.t1 + 1e-6; d += st) if (X(d) < px + pw - 46) { g.fillText(String(Math.round(d)), X(d), py + ph + 20); g.fillRect(X(d), py + ph, 1, 5); }
        g.textAlign = "right"; g.fillText("gün", px + pw, py + ph + 20); g.fillText("parlaqlıq, %", px + pw, LC.y + 27);
        g.fillStyle = "#a9d2ff"; for (let i = i0; i <= i1; i++) g.fillRect(X(i * CAD) - 1.1, Y(o.y[i]) - 1.1, 2.2, 2.2);
        for (const b of o.known) for (let k = Math.max(0, Math.floor((o.t0 - b.t0) / b.P)); b.t0 + k * b.P < Math.min(o.t1, o.n * CAD); k++) { const x = X(b.t0 + k * b.P); if (x < px) continue; g.fillStyle = "#7be0ae"; g.beginPath(); g.moveTo(x, py + ph - 14); g.lineTo(x - 6, py + ph - 2); g.lineTo(x + 6, py + ph - 2); g.fill(); }
        o.marks.forEach((m, i) => { if (m < o.t0 || m > o.t1) return; const x = X(m), act = i === o.marks.length - 1; g.strokeStyle = act ? "#ffd166" : "rgba(255,209,102,.5)"; g.lineWidth = act ? 2 : 1.4; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke(); g.setLineDash([]); g.fillStyle = g.strokeStyle; g.beginPath(); g.moveTo(x, py - 8); g.lineTo(x + 15, py - 3); g.lineTo(x, py + 3); g.fill(); });
        if (o.cursor != null && o.cursor >= o.t0 && o.cursor <= o.t1) { const x = X(o.cursor); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke(); draw.tag(g, `${kit.fmt(o.cursor, 2)} gün`, Math.max(px + 42, Math.min(px + pw - 42, x)), py + 13, {bg: "#1a2740", color: "#eaf2ff", border: "rgba(160,190,240,.4)"}); }
        if (o.now >= o.t0 && o.now <= o.t1) { const x = X(o.now); g.fillStyle = "rgba(120,200,255,.16)"; g.fillRect(x, py, Math.min(4, px + pw - x), ph); }
    }
    /** Qatlanmış əyri ayrıca lövhədə çəkilir, yalnız dəyişəndə. */
    function redraw(o) {
        const g = buf.getContext("2d"), {pw, ph} = FO, half = o.zoom ? 1 / 3 : o.P / 2; g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, pw, ph);
        let mn = -5 * o.sigma; for (let i = 0; i < o.n; i++) if (o.d[i] < mn) mn = o.d[i]; const lo = mn * 1.16, hi = 5 * o.sigma, X = q => (q + half) / (2 * half) * pw, Y = v => (hi - v) / (hi - lo) * ph;
        g.strokeStyle = "rgba(150,180,230,.13)"; g.lineWidth = 1; for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(pw * k / 6, 0); g.lineTo(pw * k / 6, ph); g.stroke(); } g.strokeStyle = "rgba(150,180,230,.4)"; g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(pw, Y(0)); g.stroke();
        const bins = 60, s = new Float64Array(bins), c = new Float64Array(bins);
        if (o.t0 != null) for (let i = 0; i < o.n; i++) {
            const t = i * CAD; let skip = false; for (const b of o.known) if (Math.abs(phaseDays(t, b.P, b.t0)) < b.dur * 0.65) { skip = true; break; } if (skip) continue;
            const q = phaseDays(t, o.P, o.t0); if (Math.abs(q) > half) continue; const k = Math.round((t - o.t0) / o.P); g.fillStyle = INK[((k % 4) + 4) % 4]; g.globalAlpha = o.zoom ? 0.8 : 0.42; g.fillRect(X(q) - 1.2, Y(o.d[i]) - 1.2, 2.4, 2.4);
            const j = Math.min(bins - 1, Math.floor((q + half) / (2 * half) * bins)); s[j] += o.d[i]; c[j]++;
        }
        g.globalAlpha = 1; g.strokeStyle = "#ffffff"; g.lineWidth = 2; g.beginPath(); let on = false; for (let j = 0; j < bins; j++) if (c[j] > 1) { const x = (j + 0.5) / bins * pw, y = Y(s[j] / c[j]); if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true; } g.stroke();
        return {lo, hi, half};
    }
    function fold(g, o, r) {
        const {px, pw, py, ph} = FO, Y = v => py + (r.hi - v) / (r.hi - r.lo) * ph; frame(g, FO, "Dövr üzrə qatlama"); g.drawImage(buf, px, py, pw, ph);
        g.font = draw.font(13, 600); g.fillStyle = "#9fb2d3"; g.textAlign = "right"; for (let k = 0; k <= 3; k++) { const v = r.lo * k / 3.4; g.fillText(pct(v, Math.abs(r.lo) < 0.008 ? 2 : 1).replace("-", "−"), px - 7, Y(v) + 4); } g.fillText("enmə, %", px + pw, FO.y + 27);
        g.textAlign = "center"; if (o.zoom) for (const h of [-8, -4, 0, 4]) g.fillText(h ? String(h).replace("-", "−") : "0", px + pw * (h + 8) / 16, py + ph + 20); else for (const q of [-0.5, -0.25, 0, 0.25]) g.fillText(kit.fmt(q, q ? 2 : 0).replace("-", "−"), px + pw * (q + 0.5), py + ph + 20);
        g.textAlign = "right"; g.fillText(o.zoom ? "saat" : "faza", px + pw, py + ph + 20);
        if (o.t0 == null) { g.textAlign = "center"; g.font = draw.font(15, 700); g.fillStyle = "#dbe7fb"; g.fillText("Yuxarıdakı əyridə bir enməni klikləyin", px + pw / 2, py + ph / 2); }
        else { const y = Y(-o.depth); g.strokeStyle = "#ff8f6b"; g.lineWidth = 2; g.setLineDash([8, 5]); g.beginPath(); g.moveTo(px, y); g.lineTo(px + pw, y); g.stroke(); g.setLineDash([]); g.fillStyle = "#ff8f6b"; draw.roundRect(g, px + pw - 88, y - 14, 88, 28, 6); g.fill(); g.font = draw.font(14, 800); g.textAlign = "center"; g.fillStyle = "#2b0f05"; g.fillText(`δ ${pct(o.depth, 2)} %`, px + pw - 44, y + 5); }
        return Y;
    }
    function knob(g, P, power, active) {
        const {x, y, r} = KNOB; g.textAlign = "center"; g.font = draw.font(13, 700); g.fillStyle = "#9fb2d3"; g.fillText("Dövr P, gün", x, 424); g.fillStyle = "#04120f"; draw.roundRect(g, x - 62, 434, 124, 42, 6); g.fill(); g.font = "700 25px ui-monospace, Menlo, monospace"; g.fillStyle = "#ffd166"; g.fillText(kit.fmt(P, 3), x, 464);
        g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.arc(x + 3, y + 6, r + 4, 0, 6.283); g.fill(); g.strokeStyle = "rgba(200,215,240,.5)"; g.lineWidth = 2; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283; g.beginPath(); g.moveTo(x + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6)); g.lineTo(x + Math.cos(a) * (r + (i % 5 ? 10 : 14)), y + Math.sin(a) * (r + (i % 5 ? 10 : 14))); g.stroke(); }
        const m = g.createLinearGradient(x - r, y - r, x + r, y + r); m.addColorStop(0, active ? "#ffe0ad" : "#e2bd84"); m.addColorStop(0.5, "#8a5d2a"); m.addColorStop(1, "#4b2f12"); g.fillStyle = m; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); g.fillStyle = "#231a12"; g.beginPath(); g.arc(x, y, r - 9, 0, 6.283); g.fill();
        const a = P * 2 * Math.PI - Math.PI / 2; g.fillStyle = "#ffd166"; g.beginPath(); g.arc(x + Math.cos(a) * (r - 20), y + Math.sin(a) * (r - 20), 6, 0, 6.283); g.fill();
        g.font = draw.font(13, 700); g.fillStyle = "#9fb2d3"; g.fillText("Siqnalın gücü", x, 648); g.fillStyle = "#04120f"; draw.roundRect(g, x - 62, 657, 124, 16, 5); g.fill(); const k = Math.min(1, Math.max(0, power / 60)); g.fillStyle = k > 0.5 ? "#7be0ae" : k > 0.2 ? "#ffd166" : "#f2937a"; if (k > 0.02) { draw.roundRect(g, x - 60, 659, 120 * k, 12, 4); g.fill(); }
    }
    return {light, redraw, fold, knob};
}
