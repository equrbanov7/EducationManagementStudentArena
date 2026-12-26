// «Qərar ağacı və kNN» səhnəsi: solda əlamətlər müstəvisi (qərar sahələri, kəsim xətləri, nöqtələr),
// sağda böyüyən ağac (və ya kNN rejimində qonşuların səsverməsi) və yoxlama dəstinin qarışıqlıq matrisi.
import * as M from "./ai_tree_model.js";
import {INK, backdrop, card, createField, hexRgb, makePlot, plotFrame} from "./ai_util.js";

export const PLOT = {x: 46, y: 24, w: 620, h: 620};
export const SIDE = {x: 696, w: 480};
export const COL = ["#fb923c", "#34d399"];                            // alma, armud
const RGB = COL.map(hexRgb), GRID = 40;

export function createScene(kit) {
    const {fmt} = kit, P = makePlot(PLOT, M.DOM), field = createField(GRID);
    let grid = null, gridOf = null, stamp = "";

    /** Sinif nişanı: alma — dairə, armud — romb (rəngdən asılı olmadan seçilsin). */
    function mark(g, x, y, c, r, hollow) {
        g.beginPath();
        if (c) { g.moveTo(x, y - r * 1.25); g.lineTo(x + r * 1.05, y); g.lineTo(x, y + r * 1.25); g.lineTo(x - r * 1.05, y); g.closePath(); }
        else g.arc(x, y, r, 0, 6.283);
        if (hollow) { g.strokeStyle = COL[c]; g.lineWidth = 2.2; g.stroke(); }
        else { g.fillStyle = COL[c]; g.fill(); g.strokeStyle = "rgba(8,13,30,.9)"; g.lineWidth = 1.4; g.stroke(); }
    }

    function knnField(train, k, tau) {
        if (gridOf !== train) { grid = M.knnGrid(train, GRID); gridOf = train; stamp = ""; }
        const key = `${k}|${tau}`;
        if (key === stamp) return;
        stamp = key;
        let q = 0;
        field.paint((u, v, out) => {
            let s = 0;
            for (let j = 0; j < k; j++) s += grid[q * M.K_MAX + j];
            q++;
            const p = s / k, c = RGB[p >= tau ? 1 : 0], sure = Math.abs(p - tau) / Math.max(tau, 1 - tau);
            out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; out[3] = 70 + 150 * sure;
        });
    }

    function regions(g, tree, tau, hot) {
        g.save(); g.beginPath(); g.roundRect(P.x, P.y, P.w, P.h, 6); g.clip();
        for (const leaf of M.leaves(tree)) {
            const [x0, x1, y0, y1] = leaf.box, p = M.leafProb(leaf), c = p >= tau ? 1 : 0, pure = Math.abs(p - 0.5) * 2;
            g.fillStyle = COL[c]; g.globalAlpha = 0.12 + 0.3 * pure + (leaf === hot ? 0.14 : 0);
            g.fillRect(P.px(x0), P.py(y1), P.px(x1) - P.px(x0), P.py(y0) - P.py(y1));
        }
        g.globalAlpha = 1;
        for (const n of M.nodes(tree)) {
            if (!n.kids) continue;
            const [x0, x1, y0, y1] = n.box, w = Math.max(1.6, 4.5 - n.depth * 0.6);
            g.strokeStyle = n.split.manual ? "#fde68a" : "#ffffff"; g.lineWidth = w; g.globalAlpha = 0.9; g.beginPath();
            if (n.split.f) { g.moveTo(P.px(x0), P.py(n.split.t)); g.lineTo(P.px(x1), P.py(n.split.t)); } else { g.moveTo(P.px(n.split.t), P.py(y0)); g.lineTo(P.px(n.split.t), P.py(y1)); }
            g.stroke();
        }
        g.restore();
    }

    /** Ağacın sxemi: yarpaqlar soldan sağa, səviyyələr yuxarıdan aşağı. */
    function diagram(g, tree, x, y, w, h, hot, tau) {
        const ls = M.leaves(tree), deep = Math.max(1, M.depth(tree)), lvl = Math.min(78, h / deep), r = Math.max(3.5, Math.min(21, w / ls.length / 2.5));
        const pos = new Map();
        ls.forEach((l, i) => pos.set(l, [x + ((i + 0.5) / ls.length) * w, y + l.depth * lvl]));
        (function place(n) { if (!n.kids) return pos.get(n); const a = place(n.kids[0]), b = place(n.kids[1]); const p = [(a[0] + b[0]) / 2, y + n.depth * lvl]; pos.set(n, p); return p; })(tree);
        g.strokeStyle = "rgba(190,205,240,.5)"; g.lineWidth = Math.max(1, r / 6);
        for (const n of M.nodes(tree)) if (n.kids) for (const k of n.kids) { const a = pos.get(n), b = pos.get(k); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
        for (const n of M.nodes(tree)) {
            const [nx, ny] = pos.get(n), p = M.leafProb(n);
            if (n.kids) {
                g.fillStyle = "#1e2a4f"; g.strokeStyle = n.split.manual ? "#fde68a" : "#e2e8f0"; g.lineWidth = 2;
                g.beginPath(); g.roundRect(nx - r * 1.5, ny - r * 0.8, r * 3, r * 1.6, Math.min(8, r * 0.6)); g.fill(); g.stroke();
                if (r >= 15) { g.font = "700 14px system-ui, sans-serif"; g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(`${n.split.f ? "R" : "Ç"} < ${fmt(n.split.t, 1)}`, nx, ny + 1); g.textBaseline = "alphabetic"; }
            } else {
                g.globalAlpha = 0.45 + 0.55 * Math.abs(p - 0.5) * 2; g.fillStyle = COL[p >= tau ? 1 : 0];
                g.beginPath(); g.arc(nx, ny, r, 0, 6.283); g.fill(); g.globalAlpha = 1;
                g.strokeStyle = n === hot ? "#ffffff" : "rgba(8,13,30,.8)"; g.lineWidth = n === hot ? 3.5 : 1.2; g.stroke();
                if (r >= 15) { g.font = "700 13px system-ui, sans-serif"; g.fillStyle = "#0b1226"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(`${n.n[0]}:${n.n[1]}`, nx, ny + 1); g.textBaseline = "alphabetic"; }
            }
        }
    }

    function votes(g, v, x, y, w) {
        const ids = v.near, n1 = ids.filter(i => v.train[i].c).length, k = ids.length, p = k ? n1 / k : 0;
        g.font = "600 15px system-ui, sans-serif"; g.fillStyle = INK.dim; g.textAlign = "left";
        g.fillText("Sınaq nöqtəsini (ağ halqa) müstəvidə sürükləyin.", x, y + 4);
        g.fillText(`Ona ən yaxın ${k} öyrətmə nöqtəsi səs verir:`, x, y + 28);
        const cols = Math.min(13, Math.max(1, k)), cell = Math.min(34, w / cols);
        ids.forEach((i, q) => mark(g, x + 14 + (q % cols) * cell, y + 66 + Math.floor(q / cols) * 38, v.train[i].c, 11, false));
        const by = y + 66 + Math.ceil(k / cols) * 38 + 8;
        g.fillStyle = COL[0]; g.beginPath(); g.roundRect(x, by, w, 26, 13); g.fill();
        if (p > 0) { g.fillStyle = COL[1]; g.beginPath(); g.roundRect(x + w * (1 - p), by, w * p, 26, 13); g.fill(); }
        const tx = x + w * (1 - v.tau);
        g.strokeStyle = "#ffffff"; g.lineWidth = 3; g.beginPath(); g.moveTo(tx, by - 7); g.lineTo(tx, by + 33); g.stroke();
        g.font = "700 14px system-ui, sans-serif"; g.fillStyle = "#ffffff"; g.textAlign = "center"; g.fillText("hədd", tx, by + 50);
        g.font = "700 17px system-ui, sans-serif"; g.textAlign = "left"; g.fillStyle = INK.text;
        g.fillText(`alma ${k - n1} · armud ${n1}  →  model: ${M.CLASSES[p >= v.tau ? 1 : 0]}`, x, by + 84);
        g.font = "600 15px system-ui, sans-serif"; g.fillStyle = INK.dim;
        g.fillText(k === 1 ? "k = 1: hər nöqtə öz ətrafını «idarə edir» — sərhəd cırıq-cırıqdır." : k >= 19 ? "Böyük k: sərhəd hamardır, amma xırda detallar itir." : "k böyüdükcə sərhəd hamarlaşır.", x, by + 112);
    }

    function matrix(g, m, x, y, w) {
        const cw = 88, ch = 62, gx = x + 112, gy = y + 30, tot = Math.max(1, m.tp + m.fp + m.fn + m.tn);
        g.font = "600 14px system-ui, sans-serif"; g.fillStyle = INK.dim; g.textAlign = "center";
        g.fillText("model: armud", gx + cw / 2, gy - 8); g.fillText("model: alma", gx + cw * 1.5 + 6, gy - 8);
        g.textAlign = "right"; g.fillText("əslində armud", gx - 10, gy + ch / 2 + 5); g.fillText("əslində alma", gx - 10, gy + ch * 1.5 + 11);
        [["tp", 0, 0, true], ["fn", 1, 0, false], ["fp", 0, 1, false], ["tn", 1, 1, true]].forEach(([key, cx, cy, good]) => {
            const px = gx + cx * (cw + 6), py = gy + cy * (ch + 6), a = 0.18 + 0.7 * (m[key] / tot);
            g.fillStyle = good ? `rgba(52,211,153,${a})` : `rgba(251,113,133,${a})`; g.beginPath(); g.roundRect(px, py, cw, ch, 8); g.fill();
            g.strokeStyle = good ? "rgba(110,231,183,.7)" : "rgba(253,164,175,.7)"; g.lineWidth = 1.5; g.stroke();
            g.font = "800 26px system-ui, sans-serif"; g.fillStyle = "#ffffff"; g.textAlign = "center"; g.fillText(String(m[key]), px + cw / 2, py + ch / 2 + 9);
        });
        const bx = gx + cw * 2 + 28, bw = x + w - bx;
        [["Dəqiqlik", M.precision(m), "#a78bfa"], ["Tamlıq", M.recall(m), "#38bdf8"], ["Ümumi", M.accuracy(m), "#facc15"]].forEach(([name, val, color], i) => {
            const py = gy + i * 46;
            g.font = "700 14px system-ui, sans-serif"; g.fillStyle = INK.text; g.textAlign = "left"; g.fillText(name, bx, py + 6);
            g.textAlign = "right"; g.fillText(`${fmt(100 * val, 0)} %`, bx + bw, py + 6);
            g.fillStyle = "rgba(255,255,255,.1)"; g.beginPath(); g.roundRect(bx, py + 13, bw, 12, 6); g.fill();
            g.fillStyle = color; g.beginPath(); g.roundRect(bx, py + 13, Math.max(4, bw * val), 12, 6); g.fill();
        });
    }

    /** v = {mode, data, tree, k, tau, showVal, hot, ghost, probe, near, conf, title, pulse} */
    function draw(g, stage, v) {
        backdrop(g, stage.W, stage.H, stage.time);
        g.fillStyle = "rgba(8,13,30,.88)"; g.beginPath(); g.roundRect(P.x, P.y, P.w, P.h, 6); g.fill();
        if (v.mode === "knn") { knnField(v.data.train, v.k, v.tau); field.draw(g, P, 0.55); } else regions(g, v.tree, v.tau, v.hot);
        plotFrame(g, P, {xlabel: "Çəki (şərti vahid)", ylabel: "Rəng çaları: yaşıl → qırmızı", fmt: n => fmt(n, 0)});
        g.globalAlpha = v.showVal ? 0.45 : 1;
        for (const p of v.data.train) mark(g, P.px(p.x), P.py(p.y), p.c, 6.5, false);
        g.globalAlpha = 1;
        if (v.showVal) for (const p of v.data.val) mark(g, P.px(p.x), P.py(p.y), p.c, 6.5, true);
        if (v.mode === "tree" && v.ghost) {                           // qoyulacaq kəsimin kölgəsi
            const [x0, x1, y0, y1] = v.ghost.leaf.box, t = v.ghost.t;
            g.strokeStyle = "#fde68a"; g.lineWidth = 3; g.setLineDash([10, 7]); g.lineDashOffset = -stage.time * 30; g.beginPath();
            if (v.ghost.f) { g.moveTo(P.px(x0), P.py(t)); g.lineTo(P.px(x1), P.py(t)); } else { g.moveTo(P.px(t), P.py(y0)); g.lineTo(P.px(t), P.py(y1)); }
            g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
            const lx = v.ghost.f ? Math.min(P.px(x1) - 150, Math.max(P.px(x0) + 6, P.px(v.ghost.at))) : Math.min(P.x + P.w - 150, P.px(t) + 10), ly = v.ghost.f ? Math.max(P.y + 30, P.py(t) - 12) : Math.max(P.y + 30, Math.min(P.py(y0) - 10, P.py(v.ghost.at)));
            g.fillStyle = "rgba(11,18,38,.9)"; g.beginPath(); g.roundRect(lx, ly - 22, 144, 30, 15); g.fill();
            g.font = "700 15px system-ui, sans-serif"; g.fillStyle = "#fde68a"; g.textAlign = "center"; g.fillText(`qazanc ${fmt(v.ghost.gain, 3)}`, lx + 72, ly - 2);
        }
        if (v.mode === "knn" && v.probe) {
            const x = P.px(v.probe[0]), y = P.py(v.probe[1]);
            g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 1.6;
            let far = 0;
            for (const i of v.near) { const p = v.data.train[i], qx = P.px(p.x), qy = P.py(p.y); far = Math.max(far, Math.hypot(qx - x, qy - y)); g.beginPath(); g.moveTo(x, y); g.lineTo(qx, qy); g.stroke(); }
            g.setLineDash([6, 6]); g.beginPath(); g.arc(x, y, far, 0, 6.283); g.stroke(); g.setLineDash([]);
            g.fillStyle = "#0b1226"; g.strokeStyle = "#ffffff"; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 12 + v.pulse * 8, 0, 6.283); g.fill(); g.stroke();
        }
        // izah (legend)
        g.font = "600 15px system-ui, sans-serif"; g.textAlign = "left"; g.fillStyle = INK.text;
        mark(g, P.x + 12, 694, 0, 7, false); g.fillStyle = INK.text; g.fillText("alma", P.x + 26, 699);
        mark(g, P.x + 92, 694, 1, 7, false); g.fillStyle = INK.text; g.fillText("armud", P.x + 106, 699);
        mark(g, P.x + 190, 694, 1, 7, true); g.fillStyle = INK.dim; g.fillText("içi boş — yoxlama dəsti", P.x + 204, 699);
        if (v.mode === "tree") { g.strokeStyle = "#fde68a"; g.lineWidth = 3; g.beginPath(); g.moveTo(P.x + 400, 694); g.lineTo(P.x + 430, 694); g.stroke(); g.fillStyle = INK.dim; g.fillText("əl ilə qoyulmuş kəsim", P.x + 438, 699); }

        const X = SIDE.x, W = SIDE.w;
        card(g, X, 24, W, 424, v.title);
        if (v.mode === "tree") {
            diagram(g, v.tree, X + 16, 82, W - 32, 318, v.hot, v.tau);
            g.font = "600 14px system-ui, sans-serif"; g.fillStyle = INK.dim; g.textAlign = "left";
            g.fillText(v.hot ? `Göstərilən yarpaq: ${v.hot.n[0]} alma, ${v.hot.n[1]} armud · Cini ${fmt(M.gini(v.hot.n[0], v.hot.n[1]), 2)}` : "Ç — çəki, R — rəng çaları; yarpaqda «alma : armud» sayı", X + 16, 434);
        } else votes(g, v, X + 18, 72, W - 36);
        card(g, X, 462, W, 234, "Qarışıqlıq matrisi (yoxlama dəsti)");
        matrix(g, v.conf, X + 14, 504, W - 28);
    }
    return {P, draw};
}
