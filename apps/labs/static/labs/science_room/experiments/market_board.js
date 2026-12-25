// «Canlı bazar» lövhəsi: tələb–təklif diaqramı, sövdələşmə nöqtələri, fayda sahələri, proqnoz nişanı,
// tavan/döşəmə xətti və tək köşk rejimində «qiymət → satış» nöqtələri.
import {KG, MONO_COST, N, curves} from "./market_model.js";

export const BOARD = {x: 760, y: 84, w: 428, h: 626, L: 812, R: 1168, T: 142, B: 520, pMax: 6.5};
export const X = q => BOARD.L + (q / N) * (BOARD.R - BOARD.L);
export const Y = p => BOARD.B - (p / BOARD.pMax) * (BOARD.B - BOARD.T);
export const qAt = x => ((x - BOARD.L) / (BOARD.R - BOARD.L)) * N;
export const pAt = y => ((BOARD.B - y) / (BOARD.B - BOARD.T)) * BOARD.pMax;
export const COL = {demand: "#7cc7ff", supply: "#ffbe5c", trade: "#ffffff", cs: "#4a9fe0", ps: "#e39a2d", tax: "#9b8cf0", loss: "#f0625f", mark: "#a5efb4"};

export function createBoard(kit) {
    const {draw} = kit;
    const f = v => kit.fmt(v, 2);

    function frame(g, title) {
        const {x, y, w, h} = BOARD;
        g.fillStyle = "rgba(30,20,10,.28)"; g.beginPath(); g.roundRect(x + 5, y + 7, w, h, 14); g.fill();
        const wood = g.createLinearGradient(x, y, x + w, y + h);
        wood.addColorStop(0, "#a06d3b"); wood.addColorStop(0.5, "#80532b"); wood.addColorStop(1, "#683f1f");
        g.fillStyle = wood; g.beginPath(); g.roundRect(x, y, w, h, 14); g.fill();
        const slate = g.createLinearGradient(x, y, x + w * 0.4, y + h);
        slate.addColorStop(0, "#23413c"); slate.addColorStop(1, "#162b2a");
        g.fillStyle = slate; g.beginPath(); g.roundRect(x + 11, y + 11, w - 22, h - 22, 7); g.fill();
        g.fillStyle = "#f4f1e6"; g.font = draw.font(16, 800); g.textAlign = "left"; g.fillText(title, x + 26, y + 37);
    }
    function axes(g) {
        const {L, R, T, B} = BOARD;
        g.lineWidth = 1; g.font = draw.font(13, 600);
        for (let p = 0; p <= 6; p++) {
            g.strokeStyle = "rgba(255,255,255,.09)"; g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(R, Y(p)); g.stroke();
            g.fillStyle = "#cfdcd6"; g.textAlign = "right"; g.fillText(String(p), L - 8, Y(p) + 5);
        }
        g.textAlign = "center";
        for (let q = 4; q <= 24; q += 4) g.fillText(String(q), X(q), B + 18);
        g.strokeStyle = "rgba(240,240,230,.75)"; g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(L, T - 4); g.lineTo(L, B); g.lineTo(R + 4, B); g.stroke();
        g.fillStyle = "#cfdcd6"; g.textAlign = "left"; g.fillText("₼/kq", L + 6, T + 8);
        g.textAlign = "right"; g.fillText("miqdar, yeşik (10 kq)", R + 2, B + 36);
    }
    const steps = (g, list) => {
        g.beginPath();
        list.forEach((v, i) => { if (!i) g.moveTo(X(0), Y(v)); g.lineTo(X(i), Y(v)); g.lineTo(X(i + 1), Y(v)); });
    };
    function hline(g, p, color, label, dash = [7, 5], side = "right") {
        g.strokeStyle = color; g.lineWidth = 2; g.setLineDash(dash);
        g.beginPath(); g.moveTo(BOARD.L, Y(p)); g.lineTo(BOARD.R, Y(p)); g.stroke(); g.setLineDash([]);
        if (label) { g.font = draw.font(13, 700); g.fillStyle = color; g.textAlign = side; g.fillText(label, side === "right" ? BOARD.R : BOARD.L + 8, Y(p) - 7); }
    }
    /** Dörd rəqəm xanası (2×2). */
    function tiles(g, items) {
        const x0 = BOARD.x + 24, cw = (BOARD.w - 58) / 2, y0 = BOARD.y + BOARD.h - 112;
        items.forEach((it, i) => {
            const cx = x0 + (i % 2) * (cw + 10), cy = y0 + Math.floor(i / 2) * 47;
            g.fillStyle = "rgba(255,255,255,.07)"; g.beginPath(); g.roundRect(cx, cy, cw, 41, 7); g.fill();
            g.fillStyle = it.color; g.beginPath(); g.roundRect(cx, cy, 5, 41, 3); g.fill();
            g.font = draw.font(13, 600); g.fillStyle = "#d5e2dc"; g.textAlign = "left"; g.fillText(it.label, cx + 14, cy + 17);
            g.font = draw.font(16, 800); g.fillStyle = "#ffffff"; g.fillText(it.value, cx + 14, cy + 35);
        });
    }

    /** Sövdələşmələrdən qurulan sahələr: v və c azalan/artan düzülür, sütun eni — bir yeşik. */
    function areas(g, policy, trades, alpha, lossAlpha) {
        if (!trades.length) return;
        const c = curves(policy), n = trades.length;
        const pb = trades.reduce((s, t) => s + t.pb, 0) / n, ps = trades.reduce((s, t) => s + t.ps, 0) / n;
        const v = trades.map(t => t.v).sort((a, b) => b - a), k = trades.map(t => t.c).sort((a, b) => a - b);
        const bar = (i, a, b, col, al) => { g.globalAlpha = al; g.fillStyle = col; g.fillRect(X(i) + 0.4, Y(Math.max(a, b)), X(1) - X(0) - 0.8, Math.abs(Y(a) - Y(b))); };
        for (let i = 0; i < n; i++) {
            bar(i, v[i], pb, COL.cs, alpha); bar(i, ps, k[i], COL.ps, alpha);
            if (Math.abs(pb - ps) > 0.01) bar(i, pb, ps, pb > ps ? COL.tax : COL.loss, alpha);
        }
        for (let i = n; i < N && c.values[i] > c.costs[i]; i++) bar(i, c.values[i], c.costs[i], COL.loss, lossAlpha);
        g.globalAlpha = 1;
    }

    function market(g, o) {
        const {policy, trades, predict, fill, money, handle, t} = o;
        const c = curves(policy);
        frame(g, "TƏLƏB VƏ TƏKLİF");
        axes(g);
        g.save(); g.beginPath(); g.rect(BOARD.L, BOARD.T - 6, BOARD.R - BOARD.L + 4, BOARD.B - BOARD.T + 6); g.clip();
        areas(g, policy, trades, 0.32 + 0.3 * fill, 0.75 * fill);
        g.lineJoin = "round"; g.lineWidth = 3;
        g.strokeStyle = COL.demand; steps(g, c.values); g.stroke();
        g.strokeStyle = COL.supply; steps(g, c.costs); g.stroke();
        if (policy.tax) { g.setLineDash([6, 5]); g.lineWidth = 2; g.strokeStyle = policy.tax > 0 ? "#b9adff" : "#ff9b98"; steps(g, c.costs.map(x => x + policy.tax)); g.stroke(); g.setLineDash([]); }
        g.restore();
        // sövdələşmələr: x — gün ərzində sıra nömrəsi, y — etiket qiyməti
        for (const tr of trades) {
            const age = Math.min(1, (t - (tr.at ?? -9)) / 0.35), r = 4.4 + 7 * (1 - age);
            g.fillStyle = "#b3202c"; g.beginPath(); g.arc(X(tr.n - 0.5), Y(tr.tag), r, 0, 6.283); g.fill();
            g.strokeStyle = "#fff"; g.lineWidth = 1.6; g.stroke();
        }
        g.font = draw.font(14, 800); g.textAlign = "right";
        g.fillStyle = COL.demand; g.fillText("Tələb", BOARD.R, Math.max(BOARD.T + 12, Math.min(BOARD.B - 8, Y(c.values[23]) + 22)));
        g.fillStyle = COL.supply; g.fillText("Təklif", BOARD.R, Math.max(BOARD.T + 12, Y(c.costs[23] + Math.max(0, policy.tax)) - 10));
        const lim = policy.ceiling ?? policy.floor;
        if (lim != null) {
            hline(g, lim, "#ff8d8a", `${policy.ceiling != null ? "tavan" : "döşəmə"} ${f(lim)}`, [], "left");
            g.fillStyle = handle ? "#ffffff" : "#ff8d8a"; g.beginPath(); g.roundRect(BOARD.R - 26, Y(lim) - 9, 30, 18, 6); g.fill();
            g.fillStyle = "#5b1a18"; g.fillRect(BOARD.R - 18, Y(lim) - 3, 14, 2); g.fillRect(BOARD.R - 18, Y(lim) + 2, 14, 2);
        }
        marker(g, predict, o.hoverMark, t);
        tiles(g, [
            {label: "Alıcıların faydası", value: money ? `${kit.fmt(money.cs, 0)} ₼` : "—", color: COL.cs},
            {label: "Satıcıların faydası", value: money ? `${kit.fmt(money.gain, 0)} ₼` : "—", color: COL.ps},
            {label: policy.tax < 0 ? "Büdcənin xərci" : "Vergi gəliri", value: money ? `${kit.fmt(Math.abs(money.tax), 0)} ₼` : "—", color: COL.tax},
            {label: "İtirilmiş fayda", value: money && o.closed ? `${kit.fmt(money.loss, 0)} ₼` : "günün sonunda", color: COL.loss},
        ]);
    }
    function marker(g, m, hovered, t) {
        const x = X(m.q), y = Y(m.p);
        g.strokeStyle = "rgba(165,239,180,.55)"; g.lineWidth = 1.5; g.setLineDash([4, 5]);
        g.beginPath(); g.moveTo(BOARD.L, y); g.lineTo(x, y); g.lineTo(x, BOARD.B); g.stroke(); g.setLineDash([]);
        const pulse = m.touched ? 0 : 3 * (1 + Math.sin(t * 4));
        g.strokeStyle = COL.mark; g.lineWidth = hovered ? 4 : 3; g.beginPath(); g.arc(x, y, 12 + pulse, 0, 6.283); g.stroke();
        g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.moveTo(x, y - 6); g.lineTo(x, y + 6); g.stroke();
        const text = `proqnoz ${f(m.p)} ₼ · ${Math.round(m.q)}`;
        g.font = draw.font(13, 700);
        const w = g.measureText(text).width + 14, left = Math.min(BOARD.R + 6 - w, Math.max(BOARD.L + 4, x - w / 2)), up = y - 44 < BOARD.T + 14 ? 18 : -42;
        g.fillStyle = "rgba(10,28,26,.88)"; g.beginPath(); g.roundRect(left, y + up, w, 22, 6); g.fill();
        g.fillStyle = COL.mark; g.textAlign = "left"; g.fillText(text, left + 7, y + up + 16);
    }

    function mono(g, o) {
        const {tries, price, sold, reveal, t, best} = o;
        frame(g, "MƏNFƏƏT AXTARIŞI");
        axes(g);
        g.save(); g.beginPath(); g.rect(BOARD.L, BOARD.T - 6, BOARD.R - BOARD.L + 4, BOARD.B - BOARD.T + 6); g.clip();
        if (reveal) {
            const c = curves({demand: "normal", supply: "normal"});
            g.lineWidth = 3; g.strokeStyle = COL.demand; steps(g, c.values); g.stroke();
            g.lineWidth = 2; g.setLineDash([6, 5]); g.strokeStyle = "#d7b6ff"; g.beginPath(); g.moveTo(X(0), Y(c.D(0))); g.lineTo(X(24), Y(c.D(0) - 2 * c.sD * 24)); g.stroke(); g.setLineDash([]);
        }
        if (sold > 0) { g.globalAlpha = 0.5; g.fillStyle = price >= MONO_COST ? COL.ps : COL.loss; g.fillRect(X(0), Y(Math.max(price, MONO_COST)), X(sold) - X(0), Math.abs(Y(price) - Y(MONO_COST))); g.globalAlpha = 1; }
        g.restore();
        hline(g, MONO_COST, COL.supply, `xərc ${f(MONO_COST)} ₼/kq`, [7, 5], "left");
        hline(g, price, "#ffffff", "", [2, 5]);
        if (reveal) { g.font = draw.font(13, 700); g.textAlign = "right"; g.fillStyle = COL.demand; g.fillText("tələb", BOARD.R, Y(2.05) + 24); g.fillStyle = "#d7b6ff"; g.fillText("marjinal gəlir", X(17.5), Y(0.55)); }
        for (const p of tries) {
            const top = p.profit === best;
            g.fillStyle = top ? COL.mark : "#ffffff"; g.beginPath(); g.arc(X(p.q), Y(p.p), top ? 7.5 : 5.5, 0, 6.283); g.fill();
            if (top) { g.strokeStyle = COL.mark; g.lineWidth = 2; g.beginPath(); g.arc(X(p.q), Y(p.p), 12 + Math.sin(t * 3) * 1.5, 0, 6.283); g.stroke(); }
        }
        const last = tries[tries.length - 1];
        tiles(g, [
            {label: "Satılıb, yeşik", value: String(sold), color: COL.demand},
            {label: "Bugünkü mənfəət", value: `${kit.fmt(KG * sold * (price - MONO_COST), 0)} ₼`, color: COL.ps},
            {label: "Ən yaxşı mənfəət", value: best > -Infinity ? `${kit.fmt(best, 0)} ₼` : "—", color: COL.mark},
            {label: "Dünənki qiymət", value: last ? `${f(last.p)} ₼` : "—", color: "#ffffff"},
        ]);
    }
    return {market, mono};
}
