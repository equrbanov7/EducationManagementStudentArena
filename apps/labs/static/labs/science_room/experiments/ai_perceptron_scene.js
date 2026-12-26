// «Neyron şəbəkə meydançası» səhnəsi: solda müstəvi (qərar səthi aşağı ayırdetmə ilə rənglənir, nöqtələr),
// sağda şəbəkənin sxemi (çəkilər — xətlərin qalınlığı və rəngi) və itki əyrisi.
import * as M from "./ai_perceptron_model.js";
import {CLASS, INK, backdrop, card, clamp, createField, hexRgb, makePlot, miniChart, plotFrame} from "./ai_util.js";

export const PLOT = {x: 46, y: 24, w: 600, h: 600};
export const SIDE = {x: 676, w: 500};
export const NODE_R = 24;
const NET = {x: SIDE.x + 20, y: 76, w: SIDE.w - 40, h: 300};
const RGB = CLASS.map(hexRgb), GRID = 36;

/** Sxemdə neyronların yeri: pos[qat][neyron] = {x, y}; qat 0 — girişlər. */
export function layout(sizes) {
    const L = sizes.length;
    return sizes.map((n, l) => Array.from({length: n}, (_, j) => ({
        x: NET.x + NODE_R + 14 + ((NET.w - 2 * NODE_R - 28) * l) / (L - 1),
        y: NET.y + NET.h / 2 + (j - (n - 1) / 2) * Math.min(52, (NET.h - 2 * NODE_R) / Math.max(1, n - 1)),
    })));
}

export function createScene(kit) {
    const {fmt} = kit, P = makePlot(PLOT, M.DOM), field = createField(GRID);
    let stamp = null;

    /** Səth: çıxış ehtimalı (və ya seçilmiş neyronun çıxışı) 0…1 → narıncı ↔ mavi, 0,5 ətrafı şəffaf. */
    function surface(net, sel, version) {
        const key = `${version}|${sel ? sel.l + ":" + sel.j : ""}`;
        if (key === stamp) return;
        stamp = key;
        const last = net.sizes.length - 1, hidden = sel && sel.l < last, squash = net.act === "tanh" ? v => (v + 1) / 2 : v => clamp(v, 0, 1);
        field.paint((u, v, out) => {
            const x = -1 + 2 * u, y = 1 - 2 * v, a = M.forward(net, x, y);
            let p = sel ? a[sel.l][sel.j] : a[last][0];
            if (hidden) p = squash(p);
            if (!Number.isFinite(p)) p = 0.5;
            const c = RGB[p >= 0.5 ? 1 : 0], s = Math.min(1, Math.abs(p - 0.5) * 2);
            out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; out[3] = 25 + 215 * s;
        });
    }

    function network(g, v, t) {
        const {net} = v, pos = layout(net.sizes), L = net.sizes.length;
        for (let l = 1; l < L; l++) for (let j = 0; j < net.sizes[l]; j++) for (let i = 0; i < net.sizes[l - 1]; i++) {
            const w = net.W[l - 1][j][i], a = pos[l - 1][i], b = pos[l][j], mag = Number.isFinite(w) ? Math.abs(w) : 9;
            g.strokeStyle = w >= 0 ? CLASS[1] : CLASS[0]; g.globalAlpha = clamp(0.25 + mag * 0.3, 0.25, 1); g.lineWidth = clamp(mag * 1.7, 0.8, 9);
            if (v.playing) { g.setLineDash([14, 8]); g.lineDashOffset = -t * 60; }
            g.beginPath(); g.moveTo(a.x + NODE_R, a.y); g.bezierCurveTo((a.x + b.x) / 2, a.y, (a.x + b.x) / 2, b.y, b.x - NODE_R, b.y); g.stroke();
        }
        g.setLineDash([]); g.lineDashOffset = 0; g.globalAlpha = 1;
        pos.forEach((col, l) => col.forEach((p, j) => {
            const on = v.sel && v.sel.l === l && v.sel.j === j, hov = v.hover && v.hover.l === l && v.hover.j === j, bias = l ? net.B[l - 1][j] : 0;
            g.fillStyle = l === 0 ? "#1e2a4f" : bias >= 0 ? "#12305a" : "#4a2a14";
            g.beginPath(); g.arc(p.x, p.y, NODE_R + (on ? 3 : 0), 0, 6.283); g.fill();
            g.strokeStyle = on ? "#fde68a" : hov ? "#ffffff" : l === L - 1 ? INK.ok : "rgba(190,205,240,.75)"; g.lineWidth = on ? 4.5 : hov ? 3.5 : 2.2; g.stroke();
            g.font = "700 15px system-ui, sans-serif"; g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
            g.fillText(l === 0 ? (j ? "y" : "x") : l === L - 1 ? "σ" : Number.isFinite(bias) ? fmt(bias, 1) : "!", p.x, p.y + 1);
            g.textBaseline = "alphabetic";
        }));
        g.font = "600 14px system-ui, sans-serif"; g.fillStyle = INK.dim; g.textAlign = "center";
        const names = net.sizes.map((_, l) => (l === 0 ? "giriş" : l === L - 1 ? "çıxış" : `${l}-ci gizli qat`));
        pos.forEach((col, l) => g.fillText(names[l], col[0].x, NET.y + NET.h + 22));
    }

    /** v = {net, version, data, preds, sel, hover, playing, history, loss, acc, steps, blown, title, pulse} */
    function draw(g, stage, v) {
        backdrop(g, stage.W, stage.H, stage.time);
        g.fillStyle = "rgba(8,13,30,.9)"; g.beginPath(); g.roundRect(P.x, P.y, P.w, P.h, 6); g.fill();
        surface(v.net, v.sel, v.version); field.draw(g, P, 0.8);
        plotFrame(g, P, {xlabel: "x", ylabel: "y", ticks: 4, fmt: n => fmt(n, 0).replace("-", "−")});
        for (let i = 0; i < v.data.length; i++) {
            const d = v.data[i], x = P.px(d[0]), y = P.py(d[1]), wrong = v.preds[i] !== d[2];
            g.fillStyle = CLASS[d[2]]; g.beginPath(); g.arc(x, y, 7, 0, 6.283); g.fill();
            g.strokeStyle = wrong ? "#ffffff" : "rgba(8,13,30,.9)"; g.lineWidth = wrong ? 2.6 : 1.5; g.stroke();
        }
        if (v.sel) {
            g.fillStyle = "rgba(11,18,38,.88)"; g.beginPath(); g.roundRect(P.x + 12, P.y + 28, 330, 30, 15); g.fill();
            g.font = "700 15px system-ui, sans-serif"; g.fillStyle = "#fde68a"; g.textAlign = "left"; g.fillText("Seçilmiş neyronun gördüyü səth", P.x + 26, P.y + 48);
        }
        if (v.blown) {
            g.fillStyle = `rgba(251,113,133,${0.12 + 0.1 * Math.sin(stage.time * 8)})`; g.beginPath(); g.roundRect(P.x, P.y, P.w, P.h, 6); g.fill();
            g.font = "800 30px system-ui, sans-serif"; g.fillStyle = "#ffffff"; g.textAlign = "center"; g.fillText("Öyrətmə dağıldı", P.x + P.w / 2, P.y + P.h / 2);
        }
        // rəng şkalası
        const sx = P.x + 150, sw = 300, gr = g.createLinearGradient(sx, 0, sx + sw, 0);
        gr.addColorStop(0, CLASS[0]); gr.addColorStop(0.5, "#1b2547"); gr.addColorStop(1, CLASS[1]);
        g.fillStyle = gr; g.beginPath(); g.roundRect(sx, 684, sw, 14, 7); g.fill();
        g.font = "600 15px system-ui, sans-serif"; g.fillStyle = INK.text; g.textAlign = "right"; g.fillText("çıxış 0", sx - 10, 697);
        g.textAlign = "left"; g.fillText("1", sx + sw + 10, 697);
        g.fillStyle = INK.dim; g.fillText("ağ halqa — səhv", sx + sw + 40, 697);

        const X = SIDE.x, W = SIDE.w;
        card(g, X, 24, W, 394, v.title);
        network(g, v, stage.time);
        card(g, X, 432, W, 264, "İtki əyrisi");
        const hist = v.history, top = Math.max(0.8, ...hist.slice(-400).map(p => (Number.isFinite(p[1]) ? Math.min(p[1], 3) : 3)));
        miniChart(g, X + 18, 472, W - 36, 160, [{pts: hist, color: v.blown ? INK.bad : INK.accent}], {ymin: 0, ymax: top, xmin: hist.length ? hist[0][0] : 0, xmax: Math.max(10, v.steps), fmt: n => fmt(n, 2)});
        g.strokeStyle = "rgba(251,191,36,.6)"; g.setLineDash([5, 5]); g.lineWidth = 1.5;
        const y69 = 472 + 160 - (Math.min(0.693, top) / top) * 160; g.beginPath(); g.moveTo(X + 18, y69); g.lineTo(X + W - 18, y69); g.stroke(); g.setLineDash([]);
        g.font = "600 13px system-ui, sans-serif"; g.fillStyle = INK.warn; g.textAlign = "right"; g.fillText("təsadüfi cavab: 0,69", X + W - 22, y69 - 5);
        g.font = "700 16px system-ui, sans-serif"; g.textAlign = "left"; g.fillStyle = INK.text;
        g.fillText(`addım ${v.steps}`, X + 18, 676);
        g.textAlign = "center"; g.fillText(`itki ${Number.isFinite(v.loss) ? fmt(v.loss, 3) : "∞"}`, X + W / 2, 676);
        g.textAlign = "right"; g.fillStyle = v.acc >= 0.95 ? INK.ok : INK.text; g.fillText(`dəqiqlik ${fmt(100 * v.acc, 0)} %`, X + W - 18, 676);
    }
    return {P, draw};
}
