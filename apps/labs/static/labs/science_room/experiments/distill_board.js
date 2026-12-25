// Neftin distilləsi · kəsim lövhəsi: hər məhsulun qaynama temperaturu üzrə payı və sürüklənən kəsim xətləri.
export const BOARD = {x: 702, y: 88, w: 486, h: 288}, PLOT = {x: 746, y: 142, w: 428, h: 190, lo: 0, hi: 560};
export const plotX = T => PLOT.x + (T - PLOT.lo) / (PLOT.hi - PLOT.lo) * PLOT.w;
export const plotT = x => PLOT.lo + (x - PLOT.x) / PLOT.w * (PLOT.hi - PLOT.lo);
const HANDLE = PLOT.y + PLOT.h + 3;

export function createBoard(kit, PRODUCTS, temps) {
    const {draw, fx} = kit, {x, y, w, h} = BOARD, base = PLOT.y + PLOT.h, i0 = temps.findIndex(T => T > PLOT.lo), i1 = temps.findIndex(T => T > PLOT.hi);
    const fill = ["#cfe3ee", "#f2d25c", "#7fd0c4", "#e0953a", "#8b6a52"];
    /** o: {dist, cuts: [c1, c2, c3], hot, overlap, sketch} */
    return function board(g, o) {
        g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, x + 3, y + 5, w, h, 14); g.fill(); const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, "#22323c"); f.addColorStop(1, "#141f27"); g.fillStyle = f; draw.roundRect(g, x, y, w, h, 14); g.fill(); g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 1.3; g.stroke();
        g.font = draw.font(15, 700); g.textAlign = "left"; g.fillStyle = "#f1f5f7"; g.fillText("Nə harada qaynayır: məhsulların tərkibi", x + 16, y + 25);
        let lx = x + 16; g.font = draw.font(13, 700); PRODUCTS.forEach((p, i) => { g.fillStyle = fill[i]; g.fillRect(lx, y + 36, 11, 11); g.fillStyle = "#dbe5ea"; g.fillText(p.label, lx + 16, y + 46); lx += 34 + g.measureText(p.label).width; });
        g.strokeStyle = "rgba(180,210,225,.13)"; g.lineWidth = 1; g.beginPath(); for (let v = 0; v <= 4; v++) { const yy = base - v / 4 * PLOT.h; g.moveTo(PLOT.x, yy); g.lineTo(PLOT.x + PLOT.w, yy); } g.stroke();
        g.fillStyle = "#a9bac4"; g.textAlign = "right"; for (const v of [0, 1, 2]) g.fillText(`${v} %`, PLOT.x - 6, base - v / 2.6 * PLOT.h + 5);
        const Y = v => base - Math.min(v, 2.55) / 2.6 * PLOT.h;
        g.save(); g.beginPath(); g.rect(PLOT.x, PLOT.y, PLOT.w, PLOT.h); g.clip();
        for (const k of [4, 3, 2, 1, 0]) {
            const d = o.dist[k]; g.beginPath(); g.moveTo(plotX(temps[i0 - 1]), base); for (let i = i0 - 1; i <= i1; i++) g.lineTo(plotX(temps[i]), Y(d[i])); g.lineTo(plotX(temps[i1]), base); g.closePath();
            g.fillStyle = fx.rgba(fill[k], 0.5); g.fill(); g.strokeStyle = fill[k]; g.lineWidth = 2.2; g.stroke();
        }
        g.restore();
        g.fillStyle = "#a9bac4"; g.textAlign = "center"; g.font = draw.font(13, 700); for (const v of [0, 100, 200, 300, 400, 500]) if (o.cuts.every(c => Math.abs(plotX(c) - plotX(v)) > 46)) g.fillText(v === 500 ? "500 °C" : String(v), plotX(v), base + 20);
        o.cuts.forEach((c, i) => {
            const cx = plotX(c), hot = o.hot === i; g.strokeStyle = hot ? "#ffffff" : "#ffcb52"; g.lineWidth = hot ? 3 : 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(cx, PLOT.y); g.lineTo(cx, base); g.stroke(); g.setLineDash([]);
            g.fillStyle = hot ? "#ffe2a0" : "#ffcb52"; draw.roundRect(g, cx - 25, HANDLE, 50, 30, 8); g.fill(); g.strokeStyle = "#4d3600"; g.lineWidth = 1.5; g.stroke(); g.fillStyle = "#3a2800"; g.font = draw.font(15, 800); g.fillText(`${Math.round(c)}°`, cx, HANDLE + 21);
        });
    };
}
export const hitCut = (p, cuts) => { let best = -1, d = 28; cuts.forEach((c, i) => { const q = Math.abs(p.x - plotX(c)); if (q < d && p.y > PLOT.y - 6 && p.y < HANDLE + 36 && (q < 12 || p.y > HANDLE - 6)) { best = i; d = q; } }); return best; };
