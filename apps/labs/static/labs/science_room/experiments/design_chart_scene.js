// «İnfoqrafika» — kətan rəsmi: beş qrafik növü, yanıldıcı qrafiklər, oxucu üçün cütlər. Hər funksiya toxunma sahələrini qaytarır.
import * as M from "./design_chart_model.js";
import {ACCENT, INK, MUTED} from "./design_ui.js";

export const GRAY = "#aab2bb", BLUE = "#2d6a9f", SERIES = ["#2d6a9f", "#d98a2b", "#3f8f6b", "#8a5a9e", "#c2452d", "#6b7a45", "#46515d"];
const nice = max => { const p = 10 ** Math.floor(Math.log10(max / 4)); return [1, 2, 2.5, 5, 10].map(k => k * p).find(k => max / k <= 5); };

export function createCharts(draw, ui, fmt) {
    const F = ui.F, text = (g, t, x, y, o) => ui.label(g, String(t), x, y, {weight: 600, ...o});
    const fitText = (g, t, x, y, w, o = {}) => { let s = o.size || F; g.font = ui.font(s, o.weight || 600); while (s > 12 && g.measureText(t).width > w) g.font = ui.font(--s, o.weight || 600); text(g, t, x, y, {...o, size: s}); };
    const line = (g, x1, y1, x2, y2, color, w = 1) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    /** Ox və zəif tor; base — oxun başlanğıcı. */
    function axes(g, r, base, top, {ticks = true, heavy = false, unit = ""} = {}) {
        const Y = v => r.y + r.h - ((v - base) / (top - base)) * r.h, step = nice(top - base);
        if (ticks) for (let v = Math.ceil(base / step - 1e-9) * step; v <= top + 1e-9; v += step) { line(g, r.x, Y(v), r.x + r.w, Y(v), heavy ? "#7d8792" : "rgba(31,42,55,.13)", heavy ? 3 : 1); text(g, fmt(+v.toFixed(2)) + unit, r.x - 9, Y(v) + F * 0.35, {align: "right", color: MUTED}); }
        line(g, r.x, r.y + r.h, r.x + r.w, r.y + r.h, INK, 1.5); return Y;
    }
    function bars(g, r, names, values, {base = 0, top = Math.max(...values) * 1.12, color = () => BLUE, labels = false, ticks = true, showNames = true, heavy = false, shade = false, unit = "", order = values.map((_, i) => i), skip = -1, gap = 0.3} = {}) {
        const Y = axes(g, r, base, top, {ticks, heavy, unit}), w = r.w / order.length, out = [];
        order.forEach((i, k) => {
            const x = r.x + k * w + (w * gap) / 2, bw = w * (1 - gap), y = Math.min(r.y + r.h, Y(values[i])), h = r.y + r.h - y; out.push({i, k, x: r.x + k * w, y: r.y, w, h: r.h + F * 1.6}); if (k === skip) { g.globalAlpha = 0.45; }
            if (shade) { g.fillStyle = "rgba(20,28,38,.35)"; g.beginPath(); g.moveTo(x + bw, y); g.lineTo(x + bw + 16, y - 12); g.lineTo(x + bw + 16, r.y + r.h - 12); g.lineTo(x + bw, r.y + r.h); g.fill(); g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 16, y - 12); g.lineTo(x + bw + 16, y - 12); g.lineTo(x + bw, y); g.fill(); }
            g.fillStyle = color(i); g.fillRect(x, y, bw, h); if (labels) fitText(g, fmt(values[i]), x + bw / 2, y - 8, w - 2, {align: "center", weight: 700}); if (showNames) fitText(g, names[i], x + bw / 2, r.y + r.h + F * 1.25, w - 3, {align: "center"}); g.globalAlpha = 1;
        });
        return out;
    }
    function lines(g, r, names, values, {base = 0, top = Math.max(...values) * 1.12, hero = -1, labels = false, ticks = true, order = values.map((_, i) => i), unit = "", dots = true, showNames = true, only = false} = {}) {
        const Y = axes(g, r, base, top, {ticks, unit}), w = r.w / order.length, at = k => [r.x + (k + 0.5) * w, Y(values[order[k]])];
        if (!only) { g.strokeStyle = hero >= 0 ? "#6f7b88" : BLUE; g.lineWidth = 4; g.lineJoin = "round"; g.beginPath(); order.forEach((_, k) => (k ? g.lineTo(...at(k)) : g.moveTo(...at(k)))); g.stroke(); }
        return order.map((i, k) => { const [x, y] = at(k); if (dots) { g.beginPath(); g.arc(x, y, i === hero ? 10 : 5, 0, 6.283); g.fillStyle = i === hero ? ACCENT : hero >= 0 ? "#6f7b88" : BLUE; g.fill(); } if (labels && (hero < 0 || i === hero || k === 0 || k === order.length - 1)) text(g, fmt(values[i]), x, y - 16, {align: "center", weight: 700, color: i === hero ? ACCENT : INK}); if (showNames) fitText(g, names[i], x, r.y + r.h + F * 1.25, w - 3, {align: "center"}); return {i, k, x: r.x + k * w, y: r.y, w, h: r.h + F * 1.6}; });
    }
    function pie(g, r, names, values, {hero = null, labels = false, order = values.map((_, i) => i), many = false, unit = ""} = {}) {
        const R = Math.min(r.h / 2, r.w * 0.27), cx = r.x + R + 6, cy = r.y + r.h / 2, total = values.reduce((a, b) => a + b, 0), out = []; let a = -Math.PI / 2;
        order.forEach((i, k) => { const b = a + (values[i] / total) * 2 * Math.PI, m = (a + b) / 2, c = hero == null ? SERIES[i % SERIES.length] : i === hero ? ACCENT : GRAY; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a, b); g.closePath(); g.fillStyle = c; g.globalAlpha = many ? 0.8 : 1; g.fill(); g.globalAlpha = 1; g.strokeStyle = "#fff"; g.lineWidth = many ? 0.8 : 3; g.stroke();
            if (!many) { const h = Math.min(F * 2, r.h / order.length), y = cy + (k - (order.length - 1) / 2) * h, x = cx + R + 30; g.fillStyle = c; g.fillRect(x, y - F * 0.5, F, F); fitText(g, names[i] + (labels ? `, ${fmt(values[i])}${unit}` : ""), x + F + 10, y + F * 0.36, r.x + r.w - x - F - 12, {weight: i === hero ? 700 : 600, color: i === hero ? ACCENT : INK}); out.push({i, k, x: x - 8, y: y - h / 2, w: r.x + r.w - x, h}); out.push({i, k, hit: p => { const d = Math.hypot(p.x - cx, p.y - cy); if (d > R) return false; const t = (Math.atan2(p.y - cy, p.x - cx) + 2.5 * Math.PI) % (2 * Math.PI), s = a0(m, values[i] / total); return t >= s[0] && t <= s[1]; }}); } a = b; });
        return out;
    }
    const a0 = (mid, share) => { const c = (mid + 2.5 * Math.PI) % (2 * Math.PI); return [c - share * Math.PI, c + share * Math.PI]; };
    /** Seçilmiş növlə sualın datası: uyğun olmayan növ də çəkilir ki, səbəbi görünsün. */
    function question(g, r, q, type) {
        const many = q.values.length > 24, o = {showNames: q.names.length <= 12}, L = {x: r.x + (F > 16 ? 62 : 52), y: r.y + 14, w: r.w - (F > 16 ? 66 : 58), h: r.h - F * 2 - 14};
        if (type === "bar") return bars(g, L, q.names, q.values, {...o, gap: many ? 0.15 : 0.3}); if (type === "pie") return pie(g, {x: r.x + 10, y: r.y + 10, w: r.w - 20, h: r.h - 20}, q.names, q.values, {many: q.names.length > 12});
        if (type === "line") return lines(g, L, q.names, q.values, {...o, dots: !many});
        if (type === "scatter") { if (!q.pairs) return lines(g, L, q.names, q.values, {...o, only: true}); const x0 = 10, x1 = 38, Y = axes(g, L, 0, 160); for (let t = 10; t <= 35; t += 5) text(g, `${t}°`, L.x + ((t - x0) / (x1 - x0)) * L.w, L.y + L.h + F * 1.25, {align: "center"}); for (const [x, y] of q.pairs) { g.beginPath(); g.arc(L.x + ((x - x0) / (x1 - x0)) * L.w, Y(y), 7, 0, 6.283); g.fillStyle = "rgba(45,106,159,.75)"; g.fill(); } return []; }
        const mx = Math.max(...q.values), step = mx > 100 ? 100 : mx > 30 ? 20 : 3, b = M.bins(q.values, step), top = Math.max(...b.map(x => x.count)); bars(g, L, b.map(x => String(x.from)), b.map(x => x.count), {gap: 0.03, top: Math.max(4, top * 1.12)}); return [];
    }
    /** Əyilmiş 3D dairə: yan divar yalnız ön tərəfdə görünür. */
    function pie3d(g, r, tilt) {
        const rad = (tilt * Math.PI) / 180, R = Math.min(r.w * 0.3, r.h * 0.44), c = Math.cos(rad), d = M.PIE.depth * Math.sin(rad) * R, cx = r.x + r.w * 0.36, cy = r.y + r.h / 2 - d / 2, col = [ACCENT, BLUE, GRAY], dark = ["#8a2f1e", "#1d4a72", "#7c858f"], P = M.pieAreas(tilt, M.PIE_TURN);
        P.forEach((p, i) => { g.fillStyle = dark[i]; for (const turn of [0, 2 * Math.PI]) { const a = Math.max(p.from, turn), b = Math.min(p.to, turn + Math.PI); if (b <= a || d < 0.5) continue; g.beginPath(); g.ellipse(cx, cy, R, R * c, 0, a, b); g.ellipse(cx, cy + d, R, R * c, 0, b, a, true); g.closePath(); g.fill(); } });
        P.forEach((p, i) => { g.beginPath(); g.moveTo(cx, cy); g.ellipse(cx, cy, R, R * c, 0, p.from, p.to); g.closePath(); g.fillStyle = col[i]; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); });
        M.PIE.names.forEach((n, i) => { const x = cx + R + 34, y = r.y + r.h / 2 + (i - 1) * F * 2.4; g.fillStyle = col[i]; g.fillRect(x, y - F * 0.7, F, F); text(g, n, x + F + 10, y + F * 0.15); text(g, `datada ${M.PIE.values[i]} %`, x + F + 10, y + F * 1.2, {color: MUTED, weight: 550}); });
    }
    function bike(g, x, base, h, color) {
        const w = h * 1.5, R = h * 0.29, y = base - R; g.save(); g.strokeStyle = color; g.lineWidth = Math.max(2, h * 0.055); g.lineCap = g.lineJoin = "round"; g.fillStyle = color; g.globalAlpha *= 0.16; draw.roundRect(g, x - w / 2, base - h, w, h, h * 0.06); g.fill(); g.globalAlpha /= 0.16;
        for (const s of [-1, 1]) { g.beginPath(); g.arc(x + s * w * 0.27, y, R * 0.92, 0, 6.283); g.stroke(); } g.beginPath(); g.moveTo(x - w * 0.27, y); g.lineTo(x - w * 0.08, base - h * 0.74); g.lineTo(x + w * 0.17, base - h * 0.74); g.lineTo(x + w * 0.27, y); g.moveTo(x - w * 0.27, y); g.lineTo(x, y); g.lineTo(x + w * 0.17, base - h * 0.74); g.lineTo(x + w * 0.15, base - h * 0.9); g.lineTo(x + w * 0.24, base - h * 0.9); g.moveTo(x - w * 0.13, base - h * 0.82); g.lineTo(x - w * 0.03, base - h * 0.82); g.stroke(); g.restore();
    }
    function icons(g, r, mode) {
        const base = r.y + r.h - F * 3.2, {values, names} = M.ICON, e = M.ICON_MODES[mode].e, full = Math.min(r.h - F * 4.4, (r.w * 0.5) / 1.5);
        values.forEach((v, i) => { const cx = r.x + r.w * (0.27 + 0.46 * i), c = i ? ACCENT : BLUE; if (e == null) { const h = full * 0.36; for (let k = 0; k < v; k++) bike(g, cx + (k % 2 ? 1 : -1) * h * 0.82, base - Math.floor(k / 2) * h * 1.2, h, c); } else bike(g, cx, base, full * (v / values[1]) ** e, c); text(g, names[i], cx, base + F * 1.5, {align: "center"}); text(g, `${v} min`, cx, base + F * 2.7, {align: "center", weight: 700, color: c}); });
        line(g, r.x + 10, base + 3, r.x + r.w - 10, base + 3, "rgba(31,42,55,.4)", 1.5);
    }
    /** İki kəmiyyət: B böyükdür, A onun truth %-idir; swap — A sağda durur. */
    function pair(g, r, code, truth, swap) {
        const k = truth / 100, cx = [r.x + r.w * 0.3, r.x + r.w * 0.7], base = r.y + r.h - F * 1.8, H = r.h - F * 3, order = swap ? [1, k] : [k, 1], name = i => (order[i] === 1 ? "B" : "A"), col = i => (order[i] === 1 ? BLUE : ACCENT);
        if (code === "angle") { const R = Math.min(H / 2, r.w * 0.2), big = 2.9, cy = r.y + F + R; order.forEach((v, i) => { const a = i ? 0.7 : -2.4; g.beginPath(); g.arc(cx[i], cy, R, 0, 6.283); g.fillStyle = "#e4e0d5"; g.fill(); g.beginPath(); g.moveTo(cx[i], cy); g.arc(cx[i], cy, R, a, a + big * v); g.closePath(); g.fillStyle = col(i); g.fill(); }); }
        else order.forEach((v, i) => { g.fillStyle = col(i); if (code === "position") { const w = r.w * 0.15; g.fillRect(cx[i] - w / 2, base - H * v, w, H * v); } else if (code === "length") { const w = r.w * 0.62, y = r.y + r.h * (i ? 0.62 : 0.24), x = r.x + r.w * (i ? 0.3 : 0.08); g.fillRect(x, y, w * v, F * 2); } else if (code === "area") { const R = Math.min(H / 2, r.w * 0.2) * Math.sqrt(v); g.beginPath(); g.arc(cx[i], r.y + F + Math.min(H / 2, r.w * 0.2), R, 0, 6.283); g.fill(); } else { const s = Math.min(H, r.w * 0.34), q = Math.round(255 - 205 * v); g.fillStyle = `rgb(${q},${q},${q})`; g.fillRect(cx[i] - s / 2, r.y + F, s, s); g.strokeStyle = "rgba(31,42,55,.35)"; g.lineWidth = 1; g.strokeRect(cx[i] - s / 2, r.y + F, s, s); } });
        if (code === "position") line(g, r.x + r.w * 0.12, base, r.x + r.w * 0.88, base, INK, 1.5);
        order.forEach((_, i) => { if (code === "length") text(g, name(i), r.x + r.w * (i ? 0.3 : 0.08) - 14, r.y + r.h * (i ? 0.62 : 0.24) + F * 1.35, {align: "right", weight: 800}); else text(g, name(i), cx[i], r.y + r.h - F * 0.4, {align: "center", weight: 800}); });
    }
    return {text, fitText, line, axes, bars, lines, pie, question, pie3d, icons, pair};
}
