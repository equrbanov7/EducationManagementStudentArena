// Dartılma sınağı: rəsmlər. Solda dartıcı maşın (sütunlar, tərpənən tir, sıxaclar, nümunə, ştangenpərgar,
// idarə dəstəyi), sağda gərginlik–deformasiya monitoru.
import {MATS, D0, neckD, curve} from "./tensile_model.js";

export const T = {CX: 268, BOT: 520, LEVER: {x: 494, y0: 470, y1: 610}, PLOT: {x0: 656, x1: 1156, y0: 92, y1: 548}, CENTER: 0.55};
/** Nümunənin ekran ölçüləri: polimer çox uzandığı üçün qısa çəkilir. */
export const gaugePx = id => (id === "poly" ? 54 : 190);
export const diaPx = id => (id === "poly" ? 3.2 : 4.6);
export function geometry(id, e, gap = 0) { const len = gaugePx(id) * (1 + e), y1 = T.BOT - 34, y0 = y1 - len - gap; return {len, y0, y1, grip: y0 - 34}; }
/** Diametr (mm) u ∈ [0,1] yerində (0 — alt, 1 — üst). */
export function diameterAt(id, e, u) {
    const m = MATS[id], du = D0 / Math.sqrt(1 + Math.min(e, m.Ag)), dn = neckD(id, e), d = Math.abs(u - T.CENTER);
    if (e <= m.Ag) return du; if (id === "poly") { const hw = 0.06 + 0.42 * Math.min(1, (e - m.Ag) / (m.A * 0.72)), k = Math.max(0, Math.min(1, (d - hw) / 0.07)); return dn + (du - dn) * k * k * (3 - 2 * k); }
    return du - (du - dn) * Math.exp(-((d / 0.085) ** 2));
}

export function createDraw(kit) {
    const {draw, fx, fmt} = kit, F = draw.font; let bg = null;
    const lin = (g, x0, y0, x1, y1, cs) => { const r = g.createLinearGradient(x0, y0, x1, y1); cs.forEach((c, i) => r.addColorStop(i / (cs.length - 1), c)); return r; };
    const text = (g, t, x, y, size, color, align = "left", w = 700) => { g.font = F(size, w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
    const box = (g, x, y, w, h, r, fill, stroke, lw = 1.5) => { draw.roundRect(g, x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
    const DARK = ["#26313b", "#4c5b68", "#2a3640"], CHROME = ["#6c7a86", "#f4f8fa", "#a4b1bb", "#596671"];

    function base(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d");
            b.fillStyle = lin(b, 0, 0, 0, 640, ["#dfe8ea", "#c4d2d6", "#a9bbc1"]); b.fillRect(0, 0, W, 640);
            b.strokeStyle = "rgba(50,80,90,.10)"; b.lineWidth = 2; for (let x = 0; x < W; x += 150) { b.beginPath(); b.moveTo(x, 0); b.lineTo(x, 640); b.stroke(); } for (let y = 110; y < 640; y += 170) { b.beginPath(); b.moveTo(0, y); b.lineTo(W, y); b.stroke(); }
            b.fillStyle = lin(b, 0, 640, 0, H, ["#6d7f86", "#4b5a60"]); b.fillRect(0, 640, W, H - 640); b.fillStyle = "rgba(255,255,255,.35)"; b.fillRect(0, 640, W, 2);
            // maşının oturacağı və üst tiri
            draw.shadow(b, 280, 694, 560, 0.5); box(b, 36, 560, 500, 130, 12, lin(b, 0, 560, 0, 690, ["#44535f", "#25303a"]), "#141b21"); b.save(); draw.roundRect(b, 36, 676, 500, 14, 4); b.clip(); for (let x = 20; x < 560; x += 28) { b.fillStyle = "#f2b632"; b.beginPath(); b.moveTo(x, 690); b.lineTo(x + 14, 676); b.lineTo(x + 28, 676); b.lineTo(x + 14, 690); b.fill(); } b.restore();
            for (const x of [92, 444]) { b.fillStyle = lin(b, x - 13, 0, x + 13, 0, CHROME); b.fillRect(x - 13, 84, 26, 478); b.strokeStyle = "rgba(20,30,40,.22)"; b.lineWidth = 1.2; for (let y = 90; y < 560; y += 9) { b.beginPath(); b.moveTo(x - 13, y + 4); b.lineTo(x + 13, y - 2); b.stroke(); } }
            box(b, 48, 62, 440, 34, 8, lin(b, 0, 62, 0, 96, DARK), "#141b21");
            box(b, T.CX - 44, T.BOT, 88, 42, 6, lin(b, T.CX - 44, 0, T.CX + 44, 0, DARK), "#141b21");
            // monitor
            b.fillStyle = "rgba(20,35,45,.22)"; draw.roundRect(b, 584, 30, 604, 676, 20); b.fill(); box(b, 576, 20, 608, 676, 20, lin(b, 0, 20, 0, 696, ["#30404b", "#18222a"]), "#0c1216", 2); box(b, 592, 38, 576, 566, 8, lin(b, 0, 38, 0, 604, ["#0d2730", "#081a21"]), "#050f13", 2);
        }
        g.drawImage(bg, 0, 0);
    }
    function crosshead(g, y, load) {
        box(g, 60, y - 40, 416, 40, 8, lin(g, 0, y - 40, 0, y, ["#f0a63c", "#d9801c", "#a9590c"]), "#5f3207", 2); text(g, "yük ölçən", T.CX, y - 14, 17, "#3b1f03", "center", 800);
        for (const x of [92, 444]) box(g, x - 22, y - 46, 44, 52, 6, lin(g, x - 22, 0, x + 22, 0, DARK), "#141b21");
        box(g, T.CX - 44, y - 6, 88, 30, 6, lin(g, T.CX - 44, 0, T.CX + 44, 0, CHROME), "#38434c");
    }
    function jaws(g, x, y, up) { for (const s of [-1, 1]) { g.fillStyle = lin(g, x - 40, 0, x + 40, 0, DARK); g.beginPath(); g.moveTo(x + s * 14, y); g.lineTo(x + s * 44, y); g.lineTo(x + s * (up ? 44 : 32), y + 36); g.lineTo(x + s * (up ? 30 : 16) * 0.55, y + 36); g.closePath(); g.fill(); g.strokeStyle = "#10161b"; g.lineWidth = 1.5; g.stroke(); } }
    function specimen(g, id, e, broken, gap, stressK) {
        const G = geometry(id, e, gap), k = diaPx(id) / 2, c = MATS[id].color, n = 70, cut = T.CENTER;
        const yOf = u => G.y1 - u * G.len - (broken && u > cut ? gap : 0);
        const part = (u0, u1) => {
            const L = [], R = []; for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * i / n, w = diameterAt(id, e, u) * k; L.push([T.CX - w, yOf(Math.min(u1 - 1e-9, Math.max(u, u0 + 1e-9)))]); R.push([T.CX + w, L.at(-1)[1]]); }
            g.beginPath(); L.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
            if (broken && u1 === cut) { const [x0, y] = L.at(-1), x1 = R.at(-1)[0]; if (id === "iron") for (let i = 1; i < 8; i++) g.lineTo(x0 + (x1 - x0) * i / 8, y + (i % 2 ? 2 : -2)); else { g.lineTo(x0 + (x1 - x0) * 0.25, y + 7); g.lineTo(x0 + (x1 - x0) * 0.75, y + 7); } }
            for (let i = n; i >= 0; i--) g.lineTo(...R[i]);
            if (broken && u0 === cut) { const [x0, y] = L[0], x1 = R[0][0]; if (id === "iron") for (let i = 7; i > 0; i--) g.lineTo(x0 + (x1 - x0) * i / 8, y + (i % 2 ? 2 : -2)); else { g.lineTo(x0 + (x1 - x0) * 0.75, y + 7); g.lineTo(x0 + (x1 - x0) * 0.25, y + 7); } }
            g.closePath(); g.fillStyle = lin(g, T.CX - D0 * k, 0, T.CX + D0 * k, 0, [fx.mix(c, "#000000", 0.42), fx.mix(c, "#ffffff", 0.75), c, fx.mix(c, "#000000", 0.5)]); g.fill(); g.strokeStyle = "rgba(20,30,40,.75)"; g.lineWidth = 1.6; g.stroke();
        };
        // başlıqlar
        for (const [y, s] of [[G.y1, 1], [G.y0, -1]]) { const w = D0 * k + 9; g.fillStyle = lin(g, T.CX - w, 0, T.CX + w, 0, [fx.mix(c, "#000000", 0.42), fx.mix(c, "#ffffff", 0.7), fx.mix(c, "#000000", 0.45)]); g.beginPath(); g.moveTo(T.CX - D0 * k, y); g.quadraticCurveTo(T.CX - D0 * k, y + s * 9, T.CX - w, y + s * 11); g.lineTo(T.CX - w, y + s * 40); g.lineTo(T.CX + w, y + s * 40); g.lineTo(T.CX + w, y + s * 11); g.quadraticCurveTo(T.CX + D0 * k, y + s * 9, T.CX + D0 * k, y); g.closePath(); g.fill(); g.strokeStyle = "rgba(20,30,40,.7)"; g.lineWidth = 1.5; g.stroke(); }
        if (broken) { part(0, cut); part(cut, 1); } else part(0, 1);
        // ölçü nişanları: başlanğıcda hər 10 mm-dən bir çəkilmiş xətlər
        for (let i = 0; i <= 5; i++) { const u = fx.clamp(i / 5, 0.004, 0.996), y = yOf(u), w = diameterAt(id, e, u) * k; g.strokeStyle = "#1d4ed8"; g.lineWidth = 2; g.beginPath(); g.moveTo(T.CX - w, y); g.lineTo(T.CX + w, y); g.stroke(); }
        if (!broken && stressK > 0.6 && id !== "iron") { g.globalAlpha = Math.min(0.5, (stressK - 0.6)); const y = yOf(cut), w = diameterAt(id, e, cut) * k; const r = g.createRadialGradient(T.CX, y, 2, T.CX, y, w + 26); r.addColorStop(0, "rgba(255,120,40,.8)"); r.addColorStop(1, "rgba(255,120,40,0)"); g.fillStyle = r; g.fillRect(T.CX - 60, y - 60, 120, 120); g.globalAlpha = 1; }
        // ölçü xətti: L
        const xl = 176; g.strokeStyle = "#1d4ed8"; g.lineWidth = 2; g.beginPath(); g.moveTo(xl, G.y1); g.lineTo(xl, G.y0); g.moveTo(xl - 8, G.y1); g.lineTo(xl + 60, G.y1); g.moveTo(xl - 8, G.y0); g.lineTo(xl + 60, G.y0); g.stroke();
        draw.tag(g, `L = ${fmt(50 * (1 + e), id === "poly" ? 0 : 1)} mm`, 164, (G.y0 + G.y1) / 2, {bg: "#eff6ff", color: "#1e3a8a", size: 16});
        return {G, yOf};
    }
    function caliper(g, y, d, id, hot) {
        const w = d * diaPx(id) / 2; g.save(); g.translate(T.CX, y); g.fillStyle = lin(g, 0, -12, 0, 12, ["#f6fafc", "#aab8c2", "#e2e9ee"]); g.strokeStyle = "#33424d"; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(-w, 0); g.lineTo(-w - 14, -7); g.lineTo(-w - 14, 18); g.lineTo(150, 18); g.lineTo(150, 32); g.lineTo(-w - 26, 32); g.lineTo(-w - 26, -7); g.lineTo(-w - 14, -9); g.closePath(); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(w, 0); g.lineTo(w + 14, -7); g.lineTo(w + 14, 14); g.lineTo(w + 44, 14); g.lineTo(w + 44, 36); g.lineTo(w + 2, 36); g.lineTo(w + 2, 14); g.lineTo(w + 7, 2); g.closePath(); g.fill(); g.stroke();
        box(g, 56, 4, 108, 42, 8, hot ? "#1d4ed8" : "#25313b", "#0f171d"); text(g, `${fmt(d, 2)}`, 110, 32, 21, "#c8f7dc", "center", 800); g.restore(); text(g, "mm ▴▾", T.CX + 110, y + 62, 14, "#1f2933", "center", 800);
    }
    function lever(g, pos, hot) {
        const {x, y0, y1} = T.LEVER, y = (y0 + y1) / 2 - pos * 48; box(g, x - 34, y0 - 26, 72, y1 - y0 + 58, 12, lin(g, 0, y0, 0, y1, ["#3b4a56", "#202a32"]), "#10171c", 2); box(g, x - 5, y0 + 6, 12, y1 - y0 - 12, 6, "#0a0f13");
        text(g, "▲ dart", x + 1, y0 - 6, 14, pos > 0 ? "#fdba74" : "#e2e8f0", "center", 800); text(g, "boşalt ▼", x + 1, y1 + 20, 14, pos < 0 ? "#93c5fd" : "#e2e8f0", "center", 800);
        const r = g.createRadialGradient(x - 6, y - 7, 2, x, y, 25); r.addColorStop(0, "#ffb39a"); r.addColorStop(0.5, "#e2452b"); r.addColorStop(1, "#86190b"); g.fillStyle = r; g.beginPath(); g.arc(x + 1, y, 23, 0, 7); g.fill(); g.strokeStyle = hot ? "#fff" : "#4a0d05"; g.lineWidth = hot ? 3 : 2; g.stroke();
    }
    function lcds(g, rows) { rows.forEach(([t, v, c], i) => { const x = 594 + i * 145; text(g, t, x + 66, 630, 14, "#c3d3da", "center"); box(g, x, 640, 134, 40, 7, "#071318", "#3f525d"); text(g, v, x + 67, 668, 20, c, "center", 800); }); }

    /** Monitor. o: {id, emax, xmax, ymax, ghosts:[{id}], offset, cursor, path, now:{e,s}, truth(e) | null} */
    function plot(g, o) {
        const P = T.PLOT, X = e => P.x0 + e / o.xmax * (P.x1 - P.x0), Y = s => P.y1 - s / o.ymax * (P.y1 - P.y0), pct = o.xmax * 100;
        const step = v => { const p = 10 ** Math.floor(Math.log10(v)) / 10; return [1, 2, 5, 10, 20, 50].map(k => k * p).find(q => v / q <= 7) || 50 * p; };
        g.lineWidth = 1; const sx = step(pct), sy = step(o.ymax);
        for (let v = 0; v <= pct + 1e-9; v += sx) { const x = X(v / 100); g.strokeStyle = "rgba(140,210,215,.14)"; g.beginPath(); g.moveTo(x, P.y0); g.lineTo(x, P.y1); g.stroke(); text(g, fmt(+v.toFixed(3)), x, P.y1 + 22, 15, "#a8c7cd", "center"); }
        for (let v = 0; v <= o.ymax; v += sy) { const y = Y(v); g.strokeStyle = "rgba(140,210,215,.14)"; g.beginPath(); g.moveTo(P.x0, y); g.lineTo(P.x1, y); g.stroke(); text(g, fmt(v), P.x0 - 8, y + 5, 15, "#a8c7cd", "right"); }
        g.strokeStyle = "#7fa5ad"; g.lineWidth = 2; g.beginPath(); g.moveTo(P.x0, P.y0 - 8); g.lineTo(P.x0, P.y1); g.lineTo(P.x1 + 4, P.y1); g.stroke(); text(g, "σ, MPa", P.x0 - 44, P.y0 - 20, 16, "#dcecee", "left", 800); text(g, "ε, %", P.x1, P.y1 + 42, 16, "#dcecee", "right", 800);
        g.save(); g.beginPath(); g.rect(P.x0, P.y0 - 8, P.x1 - P.x0 + 4, P.y1 - P.y0 + 9); g.clip();
        const trace = (f, e1, color, w, dash) => { g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); const x1 = Math.min(P.x1 + 4, X(e1)); for (let x = P.x0; x < x1; x += 1.5) { const e = (x - P.x0) / (P.x1 - P.x0) * o.xmax; g.lineTo(x, Y(f(e))); } if (X(e1) <= P.x1 + 4) g.lineTo(X(e1), Y(f(e1 * (1 - 1e-9)))); g.stroke(); g.setLineDash([]); };
        for (const q of o.ghosts) trace(e => curve(q, e), MATS[q].A, fx.rgba(q === "iron" ? "#c4b5fd" : q === "alu" ? "#cbd5e1" : q === "poly" ? "#5eead4" : "#93c5fd", 0.5), 2);
        if (o.offset) { const E = MATS[o.id].E; g.strokeStyle = "#f9a8d4"; g.lineWidth = 2.4; g.setLineDash([9, 6]); g.beginPath(); g.moveTo(X(0.002), Y(0)); g.lineTo(X(0.002 + o.ymax / E), Y(o.ymax)); g.stroke(); g.setLineDash([]); }
        if (o.truth && o.emax > 0) trace(o.truth, o.emax, "#fb923c", 2.4, [4, 5]);
        if (o.emax > 0) trace(e => curve(o.id, e), o.emax, "#fde047", 3.4);
        if (o.path.length > 1) { g.strokeStyle = "#93c5fd"; g.lineWidth = 2.4; g.beginPath(); let pen = false; for (const p of o.path) { if (!p) { pen = false; continue; } pen ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])); pen = true; } g.stroke(); }
        g.restore();
        if (o.broken && X(o.emax) <= P.x1) { const x = X(o.emax), y = Y(curve(o.id, o.emax)); g.strokeStyle = "#f87171"; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 9, y - 9); g.lineTo(x + 9, y + 9); g.moveTo(x + 9, y - 9); g.lineTo(x - 9, y + 9); g.stroke(); }
        else if (!o.broken && X(o.now.e) <= P.x1) { g.fillStyle = "#fff"; g.beginPath(); g.arc(X(o.now.e), Y(o.now.s), 6, 0, 7); g.fill(); g.strokeStyle = "#fde047"; g.lineWidth = 3; g.stroke(); }
        return {X, Y};
    }
    function cursor(g, x, y, label, hot) {
        const P = T.PLOT; g.strokeStyle = "#67e8f9"; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(x, P.y0); g.lineTo(x, P.y1 + 30); g.moveTo(P.x0, y); g.lineTo(x, y); g.stroke(); g.setLineDash([]);
        g.fillStyle = "#0e7490"; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.stroke();
        box(g, x - 34, P.y1 + 22, 68, 32, 16, hot ? "#22d3ee" : "#0891b2", "#fff", 2); text(g, "◂ ▸", x, P.y1 + 44, 18, "#fff", "center", 800);
        const left = x > P.x1 - 230; draw.tag(g, label, left ? x - 14 : x + 14, fx.clamp(y + (y < P.y0 + 60 ? 34 : -28), P.y0, P.y1 - 20), {bg: "#083344", color: "#cffafe", size: 17, align: left ? "right" : "left", border: "#22d3ee"});
    }
    return {base, crosshead, jaws, specimen, caliper, lever, lcds, plot, cursor, text, box};
}
