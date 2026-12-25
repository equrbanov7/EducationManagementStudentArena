// Zalın akustikası — ölçü cihazı: exoqram (ilk əkslər) və sönmə əyrisi üzərində sürüşdürülən xətt.
export const BOX = {x: 448, y: 498, w: 738, h: 210}, PLOT = {x: 502, y: 542, w: 668, h: 128};
export const TABS = [["echo", "Exoqram: ilk əkslər"], ["decay", "Sönmə əyrisi"]], tabRect = i => ({x: BOX.x + 12 + i * 184, y: BOX.y + 6, w: 178, h: 30});
export const CLAP = {x: BOX.x + BOX.w - 150, y: BOX.y + 5, w: 138, h: 34};
export const T_MAX = 0.2, DB = 60, spanOf = T => [1.5, 3, 6].find(v => v >= T * 1.2) || 6;
export const echoX = t => PLOT.x + t / T_MAX * PLOT.w, decayX = (t, span) => PLOT.x + t / span * PLOT.w, dbY = dB => PLOT.y - dB / DB * PLOT.h;
const NAMES = {ceiling: "tavan", back: "arxa divar", front: "səhnə arxası", floor: "döşəmə", stage: "səhnə", side: "yan divar"};
export const pathName = w => (w.length ? w.map(k => NAMES[k]).join(" + ") : "birbaşa səs");

export function createGraph(kit, S) {
    const {draw, fx} = kit, fmt = kit.fmt, text = (g, s, x, y, size, color, align = "left", weight = 700) => { g.font = draw.font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); };
    /** o: {tab, hot, refl, cur (s, animasiya), sel, echo, tail(t), curve, line, span, stale, live, reveal} */
    function render(g, o) {
        const b = BOX, p = PLOT; g.fillStyle = "rgba(0,0,0,.4)"; draw.roundRect(g, b.x + 3, b.y + 5, b.w, b.h, 12); g.fill(); g.fillStyle = S.grad(g, 0, b.y, 0, b.y + b.h, ["#22333a", "#14212a"]); draw.roundRect(g, b.x, b.y, b.w, b.h, 12); g.fill(); g.strokeStyle = "rgba(255,255,255,.14)"; g.lineWidth = 1; g.stroke();
        TABS.forEach(([id, l], i) => { const r = tabRect(i), on = o.tab === id; g.fillStyle = on ? "#dff1f5" : o.hot === "tab:" + id ? "#3d5761" : "#2c424b"; draw.roundRect(g, r.x, r.y, r.w, r.h, 8); g.fill(); text(g, l, r.x + r.w / 2, r.y + 20, 14, on ? "#10222a" : "#dbe8ec", "center"); });
        g.fillStyle = o.hot === "clap" ? "#f0a92e" : "#dd8f13"; draw.roundRect(g, CLAP.x, CLAP.y, CLAP.w, CLAP.h, 9); g.fill(); text(g, "Əl çal", CLAP.x + CLAP.w / 2, CLAP.y + 23, 17, "#241500", "center", 800);
        g.fillStyle = "#0d171c"; g.fillRect(p.x, p.y, p.w, p.h);
        const echo = o.tab === "echo", span = echo ? T_MAX : o.span, floor = echo ? 30 : 60, yy = d => p.y - Math.max(-floor, d) / floor * p.h;
        g.lineWidth = 1; for (let d = 0; d <= floor; d += echo ? 10 : 20) { g.strokeStyle = "rgba(190,220,230,.16)"; g.beginPath(); g.moveTo(p.x, yy(-d)); g.lineTo(p.x + p.w, yy(-d)); g.stroke(); text(g, d ? `−${d}` : "0 dB", p.x - 6, yy(-d) + (d ? 5 : 11), 13, "#a9c1ca", "right", 600); }
        const n = echo ? 10 : span <= 1.5 ? 6 : 6; for (let i = 0; i <= n; i++) { const t = span * i / n, x = p.x + p.w * i / n; g.strokeStyle = "rgba(190,220,230,.12)"; g.beginPath(); g.moveTo(x, p.y); g.lineTo(x, p.y + p.h); g.stroke(); text(g, echo ? (i === n ? "200 ms" : fmt(t * 1000, 0)) : i === n ? `${fmt(t, 1)} s` : fmt(t, 2), x, p.y + p.h + 27, 13, "#a9c1ca", i === n ? "right" : "center", 600); }
        if (o.stale) { text(g, o.never ? "Əl çalın: mikrofon əksləri yazacaq" : "Zal dəyişdi: yenidən əl çalın", p.x + p.w / 2, p.y + p.h / 2 + 6, 17, "#ffd98a", "center"); return; }
        g.save(); g.beginPath(); g.rect(p.x, p.y, p.w, p.h); g.clip();
        if (echo) {
            const x50 = echoX(0.05); g.fillStyle = "rgba(224,90,60,.10)"; g.fillRect(x50, p.y, p.w, p.h); g.strokeStyle = "rgba(255,150,110,.8)"; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(x50, p.y); g.lineTo(x50, p.y + p.h); g.stroke(); g.setLineDash([]);
            g.fillStyle = "rgba(140,190,205,.18)"; g.beginPath(); g.moveTo(p.x, p.y + p.h); for (let i = 0; i <= 60; i++) { const t = T_MAX * i / 60; g.lineTo(echoX(t), yy(o.tail(t))); } g.lineTo(p.x + p.w, p.y + p.h); g.fill();
            for (const q of o.refl) { if (q.dt > o.cur) continue; const x = echoX(q.dt), y = yy(Math.min(0, q.dB)), on = q === o.sel, e = q === o.echo; g.fillStyle = on ? "#7fe3ff" : e ? "#ff6a4d" : q.walls.length === 0 ? "#ffffff" : q.walls.length === 1 ? "#ffc857" : "#c88f45"; g.fillRect(x - (on || e ? 3 : 1.8), y, on || e ? 6 : 3.6, p.y + p.h - y); }
        } else {
            g.strokeStyle = "#ffc857"; g.lineWidth = 2.4; g.lineJoin = "round"; g.beginPath(); o.curve.forEach(([t, d], i) => g[i ? "lineTo" : "moveTo"](decayX(t, span), yy(d))); g.stroke();
            g.strokeStyle = "#7fe3ff"; g.lineWidth = 2.4; g.setLineDash([9, 5]); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(decayX(o.line, span), p.y + p.h); g.stroke(); g.setLineDash([]);
        }
        g.restore();
        if (echo) {
            g.fillStyle = "rgba(13,23,28,.86)"; g.fillRect(echoX(0.05) + 3, p.y + 2, 118, 20); text(g, "50 ms-dən sonra", echoX(0.05) + 8, p.y + 17, 13, "#ffb199", "left", 600);
            if (o.sel) { const x = fx.clamp(echoX(o.sel.dt), p.x + 150, p.x + p.w - 150); draw.tag(g, `${pathName(o.sel.walls)}: Δt = ${fmt(o.sel.dt * 1000, 1)} ms, ${fmt(o.sel.dB, 1)} dB`, x, p.y + 38, {size: 14, bg: "#7fe3ff", color: "#06222c"}); }
            else if (o.echo && o.cur > o.echo.dt) draw.tag(g, `əks-səda: ${fmt(o.echo.dt * 1000, 0)} ms, ${fmt(o.echo.dB, 1)} dB`, fx.clamp(echoX(o.echo.dt) + 20, p.x + 120, p.x + p.w - 120), p.y + 38, {size: 14, bg: "#ff6a4d", color: "#2a0700"});
        } else {
            const x = decayX(o.line, span), y = p.y + p.h; g.fillStyle = o.hot === "line" ? "#c9f4ff" : "#7fe3ff"; g.strokeStyle = "#06222c"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 12, 0, 6.283); g.fill(); g.stroke(); g.beginPath(); for (const d of [-1, 1]) { g.moveTo(x + d * 3, y - 4); g.lineTo(x + d * 7, y); g.lineTo(x + d * 3, y + 4); } g.stroke();
            draw.tag(g, `−60 dB: T = ${fmt(o.line, 2)} s`, fx.clamp(x + 6, p.x + 90, p.x + p.w - 90), y - 26, {size: 15, bg: "#7fe3ff", color: "#06222c"});
        }
    }
    return {render};
}
