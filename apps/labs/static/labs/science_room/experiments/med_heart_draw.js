// Ürək və EKQ: rəsmlər. Solda kəsilmiş ürək (boşluqlar, qapaqlar, qan axını, keçirici sistem, stetoskop
// nöqtələri), sağda monitor: EKQ, təzyiqlər, ürək tonları, sol mədəciyin həcmi — hamısı eyni vaxt oxunda.
export const MON = {x0: 668, x1: 1160, rows: {ecg: [66, 184], prs: [214, 418], pcg: [446, 536], vol: [564, 644]}, KNOB: 676};
export const SPOT = {aortic: {x: 226, y: 214, t: "A"}, pulm: {x: 432, y: 196, t: "P"}, tri: {x: 168, y: 520, t: "T"}, mitral: {x: 462, y: 604, t: "M"}};
const RED = "#d8343a", BLUE = "#3a6fc4";
// qan yolları: venalar → qulaqcıq → qapaq → mədəcik → damar
const PATHS = {left: [[566, 262], [500, 285], [432, 300], [414, 372], [420, 470], [408, 556], [382, 470], [366, 380], [350, 290], [334, 190], [372, 118], [440, 98], [512, 128], [532, 190]], right: [[172, 60], [174, 180], [186, 290], [214, 372], [240, 450], [300, 545], [300, 470], [292, 392], [282, 300], [318, 214], [396, 176], [470, 184]]};

export function createDraw(kit) {
    const {draw, fx, fmt} = kit, F = draw.font; let bg = null;
    const lin = (g, x0, y0, x1, y1, cs) => { const r = g.createLinearGradient(x0, y0, x1, y1); cs.forEach((c, i) => r.addColorStop(i / (cs.length - 1), c)); return r; };
    const text = (g, t, x, y, size, color, align = "left", w = 700) => { g.font = F(size, w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
    const seg = Object.fromEntries(Object.entries(PATHS).map(([k, P]) => { const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return [k, {P, L}]; }));
    const at = (k, u) => { const {P, L} = seg[k], s = u * L.at(-1); let i = 1; while (i < L.length - 1 && L[i] < s) i++; const f = (s - L[i - 1]) / (L[i] - L[i - 1]); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f]; };
    /** Yolun qapaqlara düşən payları: [atrioventrikulyar, aypara]. */
    const GATE = {left: [0.21, 0.545], right: [0.4, 0.665]};

    function base(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d"), r = b.createRadialGradient(310, 340, 60, 420, 360, 860); r.addColorStop(0, "#1d5560"); r.addColorStop(0.5, "#113640"); r.addColorStop(1, "#081d24"); b.fillStyle = r; b.fillRect(0, 0, W, H);
            b.strokeStyle = "rgba(150,220,225,.09)"; b.lineWidth = 16; for (let i = 0; i < 6; i++) { b.beginPath(); b.ellipse(310, 60 + i * 118, 330, 74, 0, 0.12 * Math.PI, 0.88 * Math.PI); b.stroke(); } b.lineWidth = 26; b.beginPath(); b.moveTo(310, 40); b.lineTo(310, 700); b.stroke();
            b.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(b, 610, 28, 580, 684, 20); b.fill(); b.fillStyle = lin(b, 0, 18, 0, 702, ["#e6edef", "#b6c4c9"]); draw.roundRect(b, 602, 18, 582, 684, 20); b.fill(); b.fillStyle = "#04141a"; draw.roundRect(b, 614, 30, 558, 660, 10); b.fill();
            for (let i = 0; i <= 25; i++) { const x = MON.x0 + i * (MON.x1 - MON.x0) / 25; b.strokeStyle = i % 5 ? "rgba(110,200,190,.07)" : "rgba(110,200,190,.2)"; b.lineWidth = 1; b.beginPath(); b.moveTo(x, 50); b.lineTo(x, 650); b.stroke(); } for (const y of [199, 432, 550]) { b.strokeStyle = "rgba(110,200,190,.25)"; b.beginPath(); b.moveTo(622, y); b.lineTo(1164, y); b.stroke(); }
        }
        g.drawImage(bg, 0, 0);
    }
    const tube = (g, pts, w, c) => { for (const [lw, col] of [[w + 12, fx.mix(c, "#000000", 0.45)], [w, c], [w * 0.35, fx.mix(c, "#ffffff", 0.22)]]) { g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = "round"; g.lineCap = "butt"; g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) { const m = i === pts.length - 2 ? pts[i + 1] : [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; g.quadraticCurveTo(...pts[i], ...m); } g.stroke(); } };
    const shrink = (g, cx, cy, k, f) => { g.save(); g.translate(cx, cy); g.scale(k, 1 - (1 - k) * 0.55); g.translate(-cx, -cy); f(); g.restore(); };
    const cavity = (g, path, c, y0, y1) => { path(); g.fillStyle = lin(g, 0, y0, 0, y1, [fx.mix(c, "#ffffff", 0.18), c, fx.mix(c, "#000000", 0.38)]); g.fill(); g.strokeStyle = "rgba(60,8,12,.65)"; g.lineWidth = 3; g.stroke(); };
    /** o: {lv, atr (0…1), act, open:{av, sl}, flow:[left,right zərrələr], tA, tV (hadisədən keçən vaxt), wide, valve, site, t} */
    function heart(g, o) {
        const k = o.lv, ka = 1 - 0.2 * o.atr;
        tube(g, [[178, 700], [184, 560], [180, 430]], 34, "#2f5aa3"); tube(g, [[172, 40], [174, 140], [180, 260]], 38, BLUE); tube(g, [[590, 246], [530, 262], [470, 286]], 24, "#c23138"); tube(g, [[590, 316], [530, 312], [470, 306]], 24, "#c23138");
        tube(g, [[532, 250], [538, 150], [470, 92], [378, 92], [330, 150], [336, 250], [362, 372]], 42, RED);
        // miokard
        const o1 = 1 - (1 - k) * 0.35; shrink(g, 330, 400, o1, () => {
            const m = () => { g.beginPath(); g.moveTo(130, 300); g.bezierCurveTo(100, 230, 190, 215, 250, 262); g.bezierCurveTo(300, 285, 340, 270, 372, 252); g.bezierCurveTo(450, 215, 520, 250, 500, 340); g.bezierCurveTo(548, 430, 530, 590, 430, 655); g.bezierCurveTo(340, 668, 190, 570, 150, 440); g.bezierCurveTo(122, 400, 118, 345, 130, 300); g.closePath(); };
            m(); g.save(); g.translate(7, 12); g.fillStyle = "rgba(0,0,0,.3)"; g.fill(); g.restore(); m(); const r = g.createRadialGradient(300, 330, 40, 350, 420, 330); r.addColorStop(0, "#e08274"); r.addColorStop(0.6, fx.mix("#b44a44", "#d8694f", o.act)); r.addColorStop(1, "#7a2426"); g.fillStyle = r; g.fill(); g.strokeStyle = "#5b1719"; g.lineWidth = 3; g.stroke();
            g.strokeStyle = "rgba(255,220,200,.13)"; g.lineWidth = 2; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(478 + i * 4, 370 + i * 34); g.quadraticCurveTo(500 - i * 6, 420 + i * 34, 470 - i * 12, 460 + i * 28); g.stroke(); }
        });
        shrink(g, 190, 330, ka, () => cavity(g, () => { g.beginPath(); g.ellipse(192, 326, 52, 62, -0.1, 0, 7); }, BLUE, 260, 390)); shrink(g, 430, 298, ka, () => cavity(g, () => { g.beginPath(); g.ellipse(432, 300, 54, 42, 0.1, 0, 7); }, RED, 255, 345));
        shrink(g, 262, 480, 1 - (1 - k) * 0.8, () => cavity(g, () => { g.beginPath(); g.moveTo(182, 402); g.lineTo(312, 402); g.bezierCurveTo(308, 470, 330, 550, 362, 612); g.bezierCurveTo(290, 600, 190, 500, 182, 402); g.closePath(); }, BLUE, 400, 610));
        shrink(g, 414, 470, k, () => cavity(g, () => { g.beginPath(); g.moveTo(346, 374); g.lineTo(470, 364); g.bezierCurveTo(500, 450, 470, 560, 414, 604); g.bezierCurveTo(364, 560, 342, 460, 346, 374); g.closePath(); }, RED, 370, 604));
        tube(g, [[268, 414], [262, 330], [300, 226], [390, 176], [484, 178]], 36, BLUE);
        // zərrələr
        for (const p of o.flow) { const [x, y] = at(p.k, p.u); g.fillStyle = p.k === "left" ? "rgba(255,214,206,.9)" : "rgba(202,222,255,.9)"; g.beginPath(); g.arc(x + p.dx * (0.4 + 0.6 * k), y + p.dy, 3.6, 0, 7); g.fill(); }
        // qapaqlar
        const leaf = (x0, y0, x1, y1, open, up, sick) => { const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, len = Math.hypot(x1 - x0, y1 - y0) / 2, base0 = Math.atan2(y1 - y0, x1 - x0), a = 0.18 + open * 1.15; g.strokeStyle = sick ? "#ffd166" : "#fff3dc"; g.lineWidth = sick ? 9 : 6; g.lineCap = "round"; for (const [x, y, s] of [[x0, y0, 1], [x1, y1, -1]]) { const an = base0 + (s > 0 ? 0 : Math.PI) + s * a * (up ? -1 : 1); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(an) * len * 0.98, y + Math.sin(an) * len * 0.98); g.stroke(); } g.lineCap = "butt"; return [mx, my]; };
        leaf(196, 396, 262, 396, o.open.av, false); leaf(392, 362, 462, 358, o.valve === "mr" ? Math.max(0.22, o.open.av) : o.open.av, false, o.valve === "mr"); leaf(338, 352, 382, 348, o.valve === "as" ? o.open.sl * 0.3 : o.open.sl, true, o.valve === "as"); leaf(248, 380, 288, 380, o.open.sl, true);
        conduct(g, o);
        for (const [t, x, y] of [["Sağ qulaqcıq", 98, 330], ["Sol qulaqcıq", 552, 356], ["Sağ mədəcik", 118, 460], ["Sol mədəcik", 556, 500], ["Aorta", 306, 66]]) draw.tag(g, t, x, y, {bg: "rgba(4,24,30,.82)", color: "#e7fbfb", size: 15, border: "rgba(160,230,230,.35)"});
    }
    function conduct(g, o) {
        const glow = (x, y, a, r = 22) => { if (a <= 0.02) return; const q = g.createRadialGradient(x, y, 1, x, y, r); q.addColorStop(0, `rgba(255,244,140,${a})`); q.addColorStop(1, "rgba(255,230,90,0)"); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
        const line = (P, a) => { g.strokeStyle = `rgba(255,236,110,${0.28 + 0.72 * a})`; g.lineWidth = 3 + 3 * a; g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); };
        const w = (t, c, s) => Math.exp(-(((t - c) / s) ** 2)), A = o.tA ?? 9, V = o.tV ?? 9, sl = o.wide ? 2 : 1; line([[180, 268], [230, 300], [300, 366]], w(A, 0.05, 0.04)); line([[300, 366], [326, 420], [336, 500], [372, 612]], o.wide ? 0 : w(V, 0, 0.03)); line([[336, 500], [300, 560], [240, 512]], w(V, 0.03 * sl, 0.03 * sl)); line([[372, 612], [440, 598], [488, 500], [488, 420]], w(V, 0.04 * sl, 0.035 * sl));
        for (const [x, y, a, t, tx] of [[180, 268, w(A, 0, 0.05), "SA", -2], [300, 366, w(A, 0.11, 0.05) + w(V, -0.03, 0.03), "AV", 0]]) { glow(x, y, Math.min(1, a) * 0.95, 34); g.fillStyle = "#ffe66d"; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.strokeStyle = "#7a5a00"; g.lineWidth = 2; g.stroke(); text(g, t, x + tx, y - 15, 15, "#fff6c4", "center", 800); } if (o.wide) glow(o.pvc ? 470 : 360, o.pvc ? 520 : 560, w(V, 0, 0.06), 60);
    }
    function spots(g, site, pos, hot, loud) {
        for (const [k, s] of Object.entries(SPOT)) { g.setLineDash([5, 4]); g.strokeStyle = k === site ? "#7ef0d2" : "rgba(220,255,250,.6)"; g.lineWidth = 2.5; g.beginPath(); g.arc(s.x, s.y, 22, 0, 7); g.stroke(); g.setLineDash([]); text(g, s.t, s.x, s.y + 6, 17, "#e7fffb", "center", 800); }
        g.strokeStyle = "#20292e"; g.lineWidth = 9; g.lineCap = "round"; g.beginPath(); g.moveTo(pos.x, pos.y); g.bezierCurveTo(pos.x - 80, pos.y + 90, 60, 640, 30, 715); g.stroke(); g.lineCap = "butt"; if (loud > 0.05) { g.strokeStyle = `rgba(126,240,210,${loud * 0.8})`; g.lineWidth = 3; for (const r of [36, 46]) { g.beginPath(); g.arc(pos.x, pos.y, r + loud * 6, 0, 7); g.stroke(); } }
        const r = g.createRadialGradient(pos.x - 7, pos.y - 9, 2, pos.x, pos.y, 27); r.addColorStop(0, "#ffffff"); r.addColorStop(0.55, "#b7c3ca"); r.addColorStop(1, "#5d6b74"); g.fillStyle = r; g.beginPath(); g.arc(pos.x, pos.y, 26, 0, 7); g.fill(); g.strokeStyle = hot ? "#7ef0d2" : "#26323a"; g.lineWidth = 3; g.stroke(); g.fillStyle = "#33424c"; g.beginPath(); g.arc(pos.x, pos.y, 14, 0, 7); g.fill();
    }
    const TR = [["ecg", "#7CFC9A", "EKQ", [-0.6, 1.5]], ["ao", "#ff7b72", "", null], ["lv", "#ffd166", "", null], ["la", "#7cc7ff", "", null], ["pcg", "#e7c6ff", "Tonlar", [-1, 1]], ["vol", "#5fe3d0", "Həcm", [20, 170]]];
    function monitor(g, B, n, head, pmax) {
        const dx = (MON.x1 - MON.x0) / n, gap = Math.round(n * 0.022);
        for (const [id, c, , rg] of TR) { const row = MON.rows[id === "ecg" ? "ecg" : id === "pcg" ? "pcg" : id === "vol" ? "vol" : "prs"], [lo, hi] = rg || [0, pmax], Y = v => row[1] - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (row[1] - row[0]); g.strokeStyle = c; g.lineWidth = id === "pcg" ? 1.6 : 2.6; g.lineJoin = "round"; g.beginPath(); let pen = false; for (let i = 0; i < n; i++) { const v = B[id][i]; if (Number.isNaN(v) || (i > head && i < head + gap)) { pen = false; continue; } const x = MON.x0 + i * dx, y = Y(v); pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true; } g.stroke(); }
        const X = MON.x0 + head * dx; g.fillStyle = "rgba(190,255,240,.8)"; g.fillRect(X, 50, 2, 600);
        text(g, "EKQ", 624, 80, 16, "#7CFC9A", "left", 800); text(g, "təzyiq, mmHg", 1160, 209, 14, "#b8d5d8", "right"); for (let v = 0; v <= pmax; v += pmax > 160 ? 80 : 40) text(g, String(v), 660, 418 - v / pmax * 204 + 5, 14, "#b8d5d8", "right"); text(g, "tonlar", 620, 496, 14, "#e7c6ff"); text(g, "həcm", 622, 600, 14, "#5fe3d0"); text(g, "ml", 622, 617, 14, "#5fe3d0");
        text(g, "aorta", 700, 209, 14, "#ff7b72", "left", 800); text(g, "sol mədəcik", 760, 209, 14, "#ffd166", "left", 800); text(g, "sol qulaqcıq", 862, 209, 14, "#7cc7ff", "left", 800);
        for (let i = 0; i <= 5; i++) text(g, i === 5 ? "5 s" : String(i), MON.x0 + i * (MON.x1 - MON.x0) / 5, 663, 13, "#b8d5d8", "center");
    }
    /** Tutacaqlar xəttin iki yanındadır ki, işarələr yaxın olanda üst-üstə düşməsin. */
    const knob = (x, name) => (name === "1" ? x - 22 : Math.min(1158, x + 22));
    function marker(g, x, name, c, hot) { g.strokeStyle = c; g.lineWidth = 2; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(x, 52); g.lineTo(x, MON.KNOB - 14); g.stroke(); g.setLineDash([]); g.fillStyle = c; const kx = knob(x, name); draw.roundRect(g, kx - 21, MON.KNOB - 15, 42, 32, 16); g.fill(); g.strokeStyle = hot ? "#fff" : "#04141a"; g.lineWidth = 2.5; g.stroke(); text(g, name, kx, MON.KNOB + 7, 17, "#04141a", "center", 800); }
    return {base, heart, spots, monitor, marker, knob, text, GATE, fmt};
}
