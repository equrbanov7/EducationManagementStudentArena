// PID · yer stansiyası (kətanın sağındakı cihaz): canlı cavab qrafiki, P / I / D qüvvələri, pillə göstəriciləri.
export const BOX = {x: 806, y: 92, w: 382, h: 616};
export const COLORS = {target: "#ffd34d", y: "#62d2ff", P: "#5aa9ff", I: "#ff9d4d", D: "#7be0a0", sum: "#ffffff"};

export function createStation(kit) {
    const {draw, fx} = kit, fmt = (v, d) => kit.fmt(Math.abs(v) < 0.5 / 10 ** d ? 0 : v, d);
    const smooth = [0, 0, 0, 0];                       // küylü qüvvələr oxunaqlı göstərilsin deyə hamarlanır
    const {x, y, w} = BOX;
    function frame(g) {
        const c = g.createLinearGradient(x, y, x + w, y + BOX.h);
        c.addColorStop(0, "#39434e"); c.addColorStop(1, "#1d242b");
        g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, x + 3, y + 5, w, BOX.h, 20); g.fill();
        g.fillStyle = c; draw.roundRect(g, x, y, w, BOX.h, 20); g.fill(); g.strokeStyle = "rgba(255,255,255,.2)"; g.lineWidth = 1.4; g.stroke();
        g.fillStyle = "#0b1219"; draw.roundRect(g, x + 12, y + 12, w - 24, 508, 11); g.fill();
        for (const [cx, cy] of [[x + 10, y + 10], [x + w - 10, y + 10]]) { g.fillStyle = "#7f8c99"; g.beginPath(); g.arc(cx, cy, 3, 0, 6.283); g.fill(); }
    }
    const label = (g, t, lx, ly, color, size = 13, align = "left", weight = 700) => { g.font = draw.font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(t, lx, ly); };

    /** o: {unit, y, target, trace: [[t, y, target]…], t, span, lo, hi, axis, pid, uMax, uMin, uUnit, m (göstəricilər), state} */
    return function station(g, o) {
        frame(g);
        const L = x + 26, R = x + w - 26;
        const cols = [[o.axis, fmt(o.y, 2) + " m", COLORS.y], ["Hədəf", fmt(o.target, 2) + " m", COLORS.target], ["Xəta", fmt(o.target - o.y, 2) + " m", Math.abs(o.target - o.y) < 0.1 ? "#7be0a0" : "#ff9a8c"]];
        cols.forEach(([a, b, c], i) => { const cx = L + i * 112; label(g, a, cx, y + 36, "#9fb0bf"); label(g, b, cx, y + 60, c, 19, "left", 800); });
        // cavab qrafiki
        const gx0 = L + 26, gx1 = R, gy0 = y + 76, gy1 = y + 262, X = t => gx1 - (o.t - t) / o.span * (gx1 - gx0), Yv = v => gy1 - (v - o.lo) / (o.hi - o.lo) * (gy1 - gy0);
        g.fillStyle = "#0f1a24"; g.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
        g.strokeStyle = "rgba(160,200,225,.14)"; g.lineWidth = 1; g.beginPath();
        for (let v = o.lo; v <= o.hi + 0.01; v += 3) { g.moveTo(gx0, Yv(v)); g.lineTo(gx1, Yv(v)); }
        for (let t = Math.ceil((o.t - o.span) / 2) * 2; t < o.t; t += 2) { g.moveTo(X(t), gy0); g.lineTo(X(t), gy1); }
        g.stroke();
        for (let v = o.lo; v <= o.hi + 0.01; v += 3) label(g, String(v), gx0 - 6, Math.min(gy1, Math.max(gy0 + 9, Yv(v) + 4)), "#9fb0bf", 13, "right", 600);
        g.save(); g.beginPath(); g.rect(gx0, gy0, gx1 - gx0, gy1 - gy0); g.clip();
        if (o.trace.length > 1) for (const [k, c, lw] of [[2, COLORS.target, 1.8], [1, COLORS.y, 2.6]]) {
            g.strokeStyle = c; g.lineWidth = lw; g.lineJoin = "round"; if (k === 2) g.setLineDash([7, 5]);
            g.beginPath(); o.trace.forEach((p, i) => { const px = X(p[0]), py = Yv(p[k]); if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.stroke(); g.setLineDash([]);
        }
        g.restore();
        label(g, "son 12 s", gx1 - 6, gy1 - 8, "#9fb0bf", 13, "right", 600);
        // P, I, D qüvvələri
        const mid = L + 160, half = 128, rows = [["P", o.pid.P], ["I", o.pid.I], ["D", o.pid.D], ["Cəmi", o.pid.u]];
        label(g, o.uTitle, L, y + 286, "#c8d4de");
        rows.forEach(([n, raw], i) => {
            const v = smooth[i] += (raw - smooth[i]) * 0.12;
            const by = y + 296 + i * 25, c = i === 3 ? (o.pid.sat ? "#ff6f5e" : COLORS.sum) : COLORS[n];
            label(g, n, L, by + 14, c, 14, "left", 800);
            g.fillStyle = "#17232e"; g.fillRect(mid - half + 12, by, half * 2, 17);
            const k = fx.clamp(v / o.uMax, -1, 1) * half, z = mid + 12;
            g.fillStyle = c; g.fillRect(k < 0 ? z + k : z, by + 2, Math.abs(k), 13);
            g.fillStyle = "#8b9aa8"; g.fillRect(z - 0.7, by - 2, 1.4, 21);
            label(g, fmt(v, 1), R, by + 14, "#e6edf3", 13, "right");
        });
        // son pillə
        const m = o.m, my = y + 416;
        label(g, o.state, L, my, o.busy ? "#ffd34d" : "#c8d4de");
        const cells = [["Aşma", m ? `${fmt(m.overshoot, 1)} %` : "—", m && m.overshoot < 10], ["Yüksəlmə", m?.rise != null ? `${fmt(m.rise, 2)} s` : "—", true], ["Qərarlaşma ±5 %", m?.settling != null ? `${fmt(m.settling, 2)} s` : "—", m?.settling != null && m.settling < 3], ["Qalıq xəta", m ? `${fmt(m.error, 2)} m` : "—", m && Math.abs(m.error) < 0.05]];
        cells.forEach(([a, b, ok], i) => {
            const cx = L + (i % 2) * 168, cy = my + 12 + Math.floor(i / 2) * 43;
            g.fillStyle = "#15212c"; draw.roundRect(g, cx, cy, 160, 38, 7); g.fill();
            label(g, a, cx + 9, cy + 15, "#9fb0bf", 13, "left", 600); label(g, b, cx + 152, cy + 32, b === "—" ? "#c8d4de" : ok ? "#7be0a0" : "#ffb09f", 15, "right", 800);
        });
    };
}
