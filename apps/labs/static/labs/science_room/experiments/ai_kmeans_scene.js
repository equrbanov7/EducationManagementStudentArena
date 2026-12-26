// «Klasterləşdirmə» səhnəsi: solda nöqtələr müstəvisi (Voronoy sahələri, mərkəzlər və izləri),
// sağda addım göstəricisi, klasterlərin ölçüsü, daxili məsafə cəminin əyrisi və dirsək qrafiki.
import {DOM, nearest} from "./ai_kmeans_model.js";
import {INK, PALETTE, backdrop, card, createField, hexRgb, makePlot, miniChart, plotFrame} from "./ai_util.js";

export const PLOT = {x: 46, y: 24, w: 640, h: 640};
export const SIDE = {x: 716, w: 460};
export const GRAB = 34;                                               // mərkəzi tutmaq üçün radius (səhnə pikseli)
const RGB = PALETTE.map(hexRgb);

export function createScene(kit) {
    const {fmt} = kit, P = makePlot(PLOT, DOM), field = createField(64);
    let stamp = "";

    function voronoi(cents) {
        const key = cents.map(c => c[0].toFixed(3) + "," + c[1].toFixed(3)).join(";");
        if (key === stamp) return;
        stamp = key;
        const p = [0, 0];
        field.paint((u, v, out) => {
            p[0] = DOM[0] + u * (DOM[1] - DOM[0]); p[1] = DOM[3] - v * (DOM[3] - DOM[2]);
            const c = RGB[nearest(p, cents) % RGB.length];
            out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; out[3] = 255;
        });
    }

    function centroid(g, x, y, color, {hot = false, pulse = 0, label = ""} = {}) {
        const r = 15 + pulse * 10;
        g.save(); g.translate(x, y);
        g.shadowColor = color; g.shadowBlur = hot ? 26 : 14;
        g.fillStyle = "#0b1226"; g.beginPath(); g.arc(0, 0, r + 3, 0, 6.283); g.fill();
        g.shadowBlur = 0;
        g.fillStyle = color; g.beginPath(); g.arc(0, 0, r, 0, 6.283); g.fill();
        g.strokeStyle = "#ffffff"; g.lineWidth = hot ? 4 : 3; g.stroke();
        g.strokeStyle = "#0b1226"; g.lineWidth = 3.5; g.lineCap = "round"; g.beginPath();
        g.moveTo(-7, 0); g.lineTo(7, 0); g.moveTo(0, -7); g.lineTo(0, 7); g.stroke();
        if (label) { g.font = "800 14px system-ui, sans-serif"; g.fillStyle = "#ffffff"; g.textAlign = "center"; g.fillText(label, 0, -r - 8); }
        g.restore();
    }

    /** v = {pts, labels, extraFrom, cents, disp, trail, k, phase, iter, conv, flash, pulse, grab, hover, sizes, J, best, trace, elbow, elbowK, addMode, title} */
    function draw(g, stage, v) {
        backdrop(g, stage.W, stage.H, stage.time);
        // ── müstəvi ──
        g.fillStyle = "rgba(8,13,30,.88)"; g.beginPath(); g.roundRect(P.x, P.y, P.w, P.h, 6); g.fill();
        if (v.disp.length) { voronoi(v.disp); field.draw(g, P, 0.3); }
        plotFrame(g, P, {xlabel: "x əlaməti", ylabel: "y əlaməti", fmt: n => fmt(n, 0)});
        if (v.flash > 0.02) {                                         // təyinat xətləri: nöqtə → öz mərkəzi
            g.lineWidth = 1.2;
            for (let i = 0; i < v.pts.length; i++) {
                const l = v.labels[i]; if (l < 0 || !v.disp[l]) continue;
                g.strokeStyle = PALETTE[l % PALETTE.length]; g.globalAlpha = 0.5 * v.flash;
                g.beginPath(); g.moveTo(P.px(v.pts[i][0]), P.py(v.pts[i][1])); g.lineTo(P.px(v.disp[l][0]), P.py(v.disp[l][1])); g.stroke();
            }
            g.globalAlpha = 1;
        }
        for (let i = 0; i < v.pts.length; i++) {
            const l = v.labels[i], x = P.px(v.pts[i][0]), y = P.py(v.pts[i][1]), extra = i >= v.extraFrom;
            g.fillStyle = l < 0 ? "#cbd5e1" : PALETTE[l % PALETTE.length];
            g.beginPath(); g.arc(x, y, extra ? 7 : 6, 0, 6.283); g.fill();
            g.strokeStyle = extra ? "#ffffff" : "rgba(8,13,30,.85)"; g.lineWidth = extra ? 2.2 : 1.4; g.stroke();
        }
        v.trail.forEach((path, j) => {                                // mərkəzin keçdiyi yol
            if (path.length < 2) return;
            g.strokeStyle = "#ffffff"; g.globalAlpha = 0.75; g.lineWidth = 2.5; g.setLineDash([6, 6]); g.beginPath();
            path.forEach((c, i) => (i ? g.lineTo(P.px(c[0]), P.py(c[1])) : g.moveTo(P.px(c[0]), P.py(c[1]))));
            if (v.disp[j]) g.lineTo(P.px(v.disp[j][0]), P.py(v.disp[j][1]));
            g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
            g.fillStyle = PALETTE[j % PALETTE.length]; g.strokeStyle = "#ffffff"; g.lineWidth = 1.5;
            g.beginPath(); g.arc(P.px(path[0][0]), P.py(path[0][1]), 5, 0, 6.283); g.fill(); g.stroke();
        });
        v.disp.forEach((c, j) => centroid(g, P.px(c[0]), P.py(c[1]), PALETTE[j % PALETTE.length], {hot: v.grab === j || v.hover === j, pulse: v.pulse, label: String(j + 1)}));
        if (v.addMode) {
            g.font = "700 15px system-ui, sans-serif"; g.textAlign = "left"; g.fillStyle = "rgba(11,18,38,.82)";
            g.beginPath(); g.roundRect(P.x + 12, P.y + 28, 264, 30, 15); g.fill();
            g.fillStyle = INK.warn; g.fillText("＋ toxunun: yeni nöqtə düşür", P.x + 26, P.y + 48);
        }

        // ── addım göstəricisi ──
        const X = SIDE.x, W = SIDE.w;
        card(g, X, 24, W, 150, v.title);
        const pill = (x, text, on) => {
            g.fillStyle = on ? "rgba(125,211,252,.22)" : "rgba(255,255,255,.05)"; g.beginPath(); g.roundRect(x, 64, 204, 46, 23); g.fill();
            g.strokeStyle = on ? INK.accent : INK.line; g.lineWidth = on ? 2.5 : 1.5; g.stroke();
            g.font = "700 16px system-ui, sans-serif"; g.fillStyle = on ? "#ffffff" : INK.dim; g.textAlign = "center"; g.fillText(text, x + 102, 93);
        };
        pill(X + 16, "1 · Təyin et", !v.conv && v.phase === "assign");
        pill(X + W - 220, "2 · Mərkəzi yenilə", !v.conv && v.phase === "update");
        g.strokeStyle = INK.dim; g.lineWidth = 2; g.beginPath(); g.moveTo(X + 222, 80); g.lineTo(X + W - 224, 80); g.moveTo(X + W - 224, 96); g.lineTo(X + 222, 96); g.stroke();
        g.font = "700 17px system-ui, sans-serif"; g.textAlign = "left"; g.fillStyle = INK.text;
        g.fillText(`İterasiya: ${v.iter}`, X + 16, 148);
        g.textAlign = "right"; g.fillStyle = v.conv ? (v.local ? INK.warn : INK.ok) : INK.dim;
        g.fillText(v.conv ? (v.local ? "yığıldı: yerli minimum" : "yığıldı") : "hələ dəyişir", X + W - 16, 148);

        // ── klasterlərin ölçüsü ──
        card(g, X, 188, W, 226, "Klasterlər: nöqtə sayı");
        const n = Math.max(1, ...v.sizes), rowH = Math.min(22, 176 / Math.max(1, v.k));
        for (let j = 0; j < v.k; j++) {
            const y = 228 + j * rowH, w = ((W - 110) * (v.sizes[j] || 0)) / n;
            g.fillStyle = PALETTE[j % PALETTE.length]; g.beginPath(); g.roundRect(X + 44, y, Math.max(3, w), rowH - 6, 4); g.fill();
            g.font = "700 15px system-ui, sans-serif"; g.textAlign = "left"; g.fillStyle = INK.text; g.fillText(String(j + 1), X + 18, y + rowH - 8);
            g.textAlign = "right"; g.fillText(String(v.sizes[j] || 0), X + W - 16, y + rowH - 8);
        }

        // ── əyrilər ──
        card(g, X, 428, W, 268, "Daxili məsafə cəmi");
        g.font = "600 14px system-ui, sans-serif"; g.fillStyle = INK.dim; g.textAlign = "left";
        g.fillText("addım-addım", X + 16, 480); g.fillText("dirsək: k üzrə", X + 244, 480);
        miniChart(g, X + 16, 490, 200, 150, [{pts: v.trace.map((J, i) => [i, J]), color: INK.accent, dots: v.trace.length < 14}], {fmt: n2 => fmt(n2, 0), xmin: 0, xmax: Math.max(4, v.trace.length - 1)});
        miniChart(g, X + 244, 490, 200, 150, [{pts: v.elbow, color: INK.warn, dots: true}], {fmt: n2 => fmt(n2, 0), xmin: 1, xmax: 8, mark: v.elbowK});
        g.font = "700 16px system-ui, sans-serif"; g.fillStyle = INK.text; g.textAlign = "left";
        g.fillText(Number.isFinite(v.J) ? `J = ${fmt(v.J, 1)}` : "J = —", X + 16, 676);
        g.fillStyle = INK.dim; g.textAlign = "right";
        g.fillText(Number.isFinite(v.best) ? `ən yaxşı məlum: ${fmt(v.best, 1)}` : "", X + W - 16, 676);
    }
    return {P, draw};
}
