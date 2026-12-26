// «Meşə idarəsi» — səhnə: 60 sahəlik meşə yuxarıdan-yandan (ağaclar yaşla böyüyür, kəsilən yerdə kötük, sonra cavan əkin),
// sağda lövhə: yaş sinifləri, kəsim / artım tərəzisi, ehtiyatın gedişi və son hadisələr.
import {CLASSES, COLS, DENSE, DENSE_AGE, GOAL, OLD, ROWS, YEARS, classes, density, recent, stock, totalHarvest} from "./agro_forest_model.js";

export const GRID = {x: 24, y: 136, cw: 78, ch: 92}, BOARD = {x: 822, y: 14, w: 364, h: 692};
export const cellRect = i => ({x: GRID.x + (i % COLS) * GRID.cw, y: GRID.y + Math.floor(i / COLS) * GRID.ch, w: GRID.cw, h: GRID.ch});
export const cellAt = p => { const cx = Math.floor((p.x - GRID.x) / GRID.cw), cy = Math.floor((p.y - GRID.y) / GRID.ch); return cx >= 0 && cx < COLS && cy >= 0 && cy < ROWS ? cy * COLS + cx : -1; };
const hash = n => { const s = Math.sin(n * 91.7 + 13.1) * 43758.5453; return s - Math.floor(s); };
const SPOTS = Array.from({length: 12}, (_, k) => ({u: 0.14 + 0.24 * (k % 4) + 0.1 * hash(k + 3), v: 0.3 + 0.26 * Math.floor(k / 4) + 0.1 * hash(k + 30)})).sort((a, b) => a.v - b.v);
const CREAM = "#f4ecd8", INK = "#17301f";
export const CLASS_COLORS = ["#9bd06a", "#55a84f", "#2f7d46", "#1d5a3a"];

export function createScene(kit) {
    const {draw, fx, fmt} = kit;
    const text = (g, s, x, y, size = 14, col = CREAM, al = "left", wt = 700) => { g.font = draw.font(size, wt); g.fillStyle = col; g.textAlign = al; g.fillText(s, x, y); };

    function backdrop(g, t, dry) {
        const sky = g.createLinearGradient(0, 0, 0, 140); sky.addColorStop(0, dry ? "#e9c98a" : "#86c1e6"); sky.addColorStop(1, dry ? "#f6e6bd" : "#e3f1e2");
        g.fillStyle = sky; g.fillRect(0, 0, 1200, 140);
        const sx = 700, sy = 46, sun = g.createRadialGradient(sx, sy, 5, sx, sy, dry ? 120 : 84); sun.addColorStop(0, "rgba(255,246,200,.98)"); sun.addColorStop(0.2, dry ? "rgba(255,170,70,.7)" : "rgba(255,226,140,.6)"); sun.addColorStop(1, "rgba(255,200,120,0)");
        g.fillStyle = sun; g.fillRect(sx - 120, 0, 240, 140);
        if (!dry) { g.fillStyle = "rgba(255,255,255,.8)"; for (let i = 0; i < 3; i++) { const cx = ((i * 330 + t * (7 + i * 3)) % 1000) - 90, cy = 34 + i * 22; g.beginPath(); g.ellipse(cx, cy, 52, 13, 0, 0, 6.283); g.ellipse(cx + 30, cy - 9, 32, 12, 0, 0, 6.283); g.fill(); } }
        g.fillStyle = "#9cc0a6"; g.beginPath(); g.moveTo(0, 140); for (let x = 0; x <= 820; x += 30) g.lineTo(x, 96 - 26 * Math.sin(x / 150) - 12 * Math.sin(x / 47 + 2)); g.lineTo(820, 140); g.fill();
        g.fillStyle = "#6f9f7c"; for (let i = 0; i < 44; i++) { const x = i * 19 - 6, h = 18 + 16 * hash(i); g.beginPath(); g.moveTo(x - 10, 138); g.lineTo(x, 118 - h); g.lineTo(x + 10, 138); g.fill(); }
        g.fillStyle = "#3d5a2c"; g.fillRect(0, 130, 1200, 590);
        g.fillStyle = "#c9b68a"; g.fillRect(GRID.x - 8, GRID.y - 8, COLS * GRID.cw + 16, ROWS * GRID.ch + 16);
    }
    function conifer(g, x, y, h, col, lean) {
        const w = 5 + h * 0.28;
        g.fillStyle = "#5a4028"; g.fillRect(x - 1.2, y - h * 0.28, 2.4, h * 0.28);
        g.fillStyle = col; g.beginPath(); g.moveTo(x - w, y - h * 0.2); g.lineTo(x + lean, y - h); g.lineTo(x + w, y - h * 0.2); g.fill();
        g.fillStyle = "rgba(255,255,255,.13)"; g.beginPath(); g.moveTo(x - w, y - h * 0.2); g.lineTo(x + lean, y - h); g.lineTo(x - w * 0.15, y - h * 0.2); g.fill();
    }
    /** Bir sahənin torpağı və ağacları. o: {year} */
    function cell(g, c, i, t, o) {
        const r = cellRect(i), since = o.year - c.when, rho = density(c), fresh = c.mark === "cut" && since <= 2, burnt = c.mark === "fire" && since <= 3;
        g.fillStyle = burnt ? "#3a342c" : fresh ? "#8a6a44" : fx.mix("#a7b866", "#5f8f3e", Math.min(1, c.age / 30));
        g.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        g.save(); g.beginPath(); g.rect(r.x + 1, r.y - 30, r.w - 2, r.h + 29); g.clip();
        const n = c.age === 0 ? 0 : Math.max(2, Math.round(12 * (c.age < 8 ? 1 : 0.25 + 0.75 * rho))), size = 7 + 50 * (1 - Math.exp(-0.045 * c.age));
        const base = fx.mix("#8fce5e", "#1c5a38", Math.min(1, c.age / 70)), sick = c.mark === "pest" && since <= 4;
        for (let k = 0; k < SPOTS.length; k++) {
            const s = SPOTS[(k + i * 5) % SPOTS.length], x = r.x + s.u * r.w, y = r.y + s.v * r.h + 6;
            if ((fresh || burnt) && c.age <= 3) { g.fillStyle = burnt ? "#1c1814" : "#c9a36a"; g.beginPath(); g.ellipse(x, y, 4, 2.2, 0, 0, 6.283); g.fill(); if (burnt && k % 3 === 0) { g.fillStyle = `rgba(255,${120 + 80 * Math.sin(t * 6 + k)},40,${0.5 / (1 + since)})`; g.fillRect(x - 1, y - 3, 2, 3); } }
            if (hash(k * 7 + i) * 12 >= n) continue;
            const hh = size * (0.82 + 0.3 * hash(k + i * 13)), lean = Math.sin(t * 1.1 + k + i) * hh * 0.035;
            conifer(g, x, y, hh, sick && hash(k + i) < 0.55 ? "#9a6a3a" : fx.mix(base, "#0f3a26", 0.25 * hash(k * 3 + i)), lean);
        }
        g.restore();
    }
    /** Sahənin yazıları (ağacların üstündən çəkilir): yaş, xəbərdarlıq bucağı, seçim çərçivəsi. */
    function marks(g, c, i, o) {
        const r = cellRect(i), rho = density(c);
        g.strokeStyle = "rgba(60,44,20,.55)"; g.lineWidth = 1; g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
        g.fillStyle = "rgba(15,30,20,.72)"; draw.roundRect(g, r.x + 3, r.y + r.h - 20, 30, 17, 4); g.fill(); text(g, String(c.age), r.x + 18, r.y + r.h - 6.5, 13, "#ffffff", "center");
        if (c.age >= DENSE_AGE && rho > DENSE) flag(g, r, "#e0492c"); else if (c.age > OLD) flag(g, r, "#8e5bd0"); else if (c.age >= o.rot) flag(g, r, "#f0b23a");
        if (o.sel) { g.strokeStyle = "#ffe36e"; g.lineWidth = 3.5; g.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4); }
    }
    function flag(g, r, col) { g.fillStyle = col; g.beginPath(); g.moveTo(r.x + r.w - 2, r.y + r.h - 2); g.lineTo(r.x + r.w - 20, r.y + r.h - 2); g.lineTo(r.x + r.w - 2, r.y + r.h - 20); g.fill(); }
    function legend(g) {
        const items = [["#e0492c", "çox sıx"], ["#8e5bd0", "qocalıb (90 +)"], ["#f0b23a", "kəsim yaşına çatıb"]]; let x = GRID.x - 4;
        for (const [c, s] of items) { g.fillStyle = c; g.beginPath(); g.moveTo(x + 14, 698); g.lineTo(x, 698); g.lineTo(x + 14, 712); g.fill(); text(g, s, x + 20, 711, 14, "#f0f4e4"); x += 34 + g.measureText(s).width; }
        text(g, "rəqəm: yaş", x + 6, 711, 14, "#f0f4e4");
    }
    // ── lövhə ──────────────────────────────────────────────────
    function board(g, S, sel, log) {
        const {x, y, w, h} = BOARD, L = x + 22, R = x + w - 22;
        g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, x + 4, y + 6, w, h, 14); g.fill();
        g.fillStyle = "#6a4a2a"; draw.roundRect(g, x, y, w, h, 14); g.fill(); g.fillStyle = INK; draw.roundRect(g, x + 7, y + 7, w - 14, h - 14, 9); g.fill();
        text(g, `İl ${S.year} / ${YEARS}`, L, y + 42, 24, CREAM, "left", 800);
        const last = S.hist[S.hist.length - 1]; if (last?.drought) text(g, "quraq il", R, y + 42, 15, "#ffb36a", "right");
        g.fillStyle = "rgba(244,236,216,.14)"; g.fillRect(L, y + 54, R - L, 5); g.fillStyle = "#9bd06a"; g.fillRect(L, y + 54, ((R - L) * S.year) / YEARS, 5);
        // yaş sinifləri
        text(g, "Yaş sinifləri, ha", L, y + 88, 15, CREAM, "left", 800); text(g, "hədəf: 17–23", R, y + 88, 13, "#c7d6c4", "right", 600);
        const cls = classes(S), bx = L + 6, bw = 68, by = y + 232, k = 3.1;
        g.fillStyle = "rgba(155,208,106,.16)"; g.fillRect(bx - 6, by - GOAL.balHi * k, 3 * (bw + 14) + 4, (GOAL.balHi - GOAL.balLo) * k);
        cls.forEach((n, j) => {
            const X = bx + j * (bw + 14), hh = Math.min(112, n * k); g.fillStyle = CLASS_COLORS[j]; draw.roundRect(g, X, by - hh, bw, hh, 4); g.fill();
            text(g, String(n), X + bw / 2, by - hh - 6, 16, CREAM, "center", 800); text(g, CLASSES[j].label, X + bw / 2, by + 18, 14, "#c7d6c4", "center", 600);
        });
        g.strokeStyle = "rgba(244,236,216,.5)"; g.lineWidth = 1; g.beginPath(); g.moveTo(L, by); g.lineTo(R, by); g.stroke();
        // kəsim / artım tərəzisi (son 10 il)
        const rc = recent(S, 10), ratio = rc.inc > 0 ? rc.cut / rc.inc : 0, gy = y + 300;
        text(g, "Kəsim / artım (son 10 il)", L, gy - 14, 15, CREAM, "left", 800);
        const gx = v => L + ((R - L) * Math.min(2, v)) / 2;
        g.fillStyle = "#35503c"; draw.roundRect(g, L, gy, R - L, 16, 8); g.fill(); g.fillStyle = "#6fbf73"; g.fillRect(gx(GOAL.lo), gy, gx(GOAL.hi) - gx(GOAL.lo), 16);
        g.fillStyle = "#c9553b"; g.fillRect(gx(GOAL.hi), gy, R - gx(GOAL.hi) - 6, 16);
        const nx = gx(ratio); g.fillStyle = "#fff3c4"; g.beginPath(); g.moveTo(nx, gy + 20); g.lineTo(nx - 8, gy + 34); g.lineTo(nx + 8, gy + 34); g.fill(); g.fillRect(nx - 1.5, gy - 3, 3, 24);
        text(g, S.hist.length ? `${fmt(100 * ratio, 0)} %` : "—", R, gy - 14, 16, "#fff3c4", "right", 800);
        text(g, "az", L, gy + 52, 13, "#c7d6c4", "left", 600); text(g, "artıq kəsim", R, gy + 52, 13, "#f1b3a3", "right", 600);
        // ehtiyat və kəsim qrafiki
        const A = {x: L + 34, y: y + 384, w: R - L - 34, h: 104}, top = Math.max(S.start, ...S.hist.map(r => r.stock)) * 1.08;
        text(g, "Ehtiyat, min m³", L, A.y - 10, 15, CREAM, "left", 800);
        g.strokeStyle = "rgba(244,236,216,.4)"; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(A.x, A.y + A.h); g.lineTo(A.x + A.w, A.y + A.h); g.stroke();
        for (const v of [0, top / 2, top]) text(g, fmt(v / 1000, 0), A.x - 6, A.y + A.h - (A.h * v) / top + 5, 13, "#c7d6c4", "right", 600);
        g.setLineDash([5, 4]); g.strokeStyle = "rgba(240,178,58,.8)"; g.beginPath(); const ky = A.y + A.h - (A.h * GOAL.keep) / top; g.moveTo(A.x, ky); g.lineTo(A.x + A.w, ky); g.stroke(); g.setLineDash([]);
        g.strokeStyle = "#9bd06a"; g.lineWidth = 2.6; g.lineJoin = "round"; g.beginPath(); g.moveTo(A.x, A.y + A.h - (A.h * S.start) / top);
        for (const r of S.hist) g.lineTo(A.x + (A.w * r.year) / YEARS, A.y + A.h - (A.h * r.stock) / top);
        g.stroke();
        for (const r of S.hist) if (r.loss > 1) { g.fillStyle = r.ev.some(e => e.kind === "fire") ? "#ff8a3a" : "#c9a06a"; g.fillRect(A.x + (A.w * r.year) / YEARS - 1.5, A.y + A.h - 2 - Math.min(40, r.loss / 60), 3, Math.min(40, r.loss / 60)); }
        text(g, `indi ${fmt(stock(S), 0)} m³ · tədarük ${fmt(totalHarvest(S), 0)} m³`, L, A.y + A.h + 24, 14, "#fff3c4");
        // hadisələr və seçilmiş sahə
        const ey = A.y + A.h + 52; text(g, "Son hadisələr", L, ey, 15, CREAM, "left", 800);
        if (!log.length) text(g, "Hələ itki yoxdur.", L, ey + 22, 14, "#c7d6c4", "left", 600);
        log.slice(-3).forEach((s, j) => text(g, s.text, L, ey + 22 + j * 20, 14, s.kind === "fire" ? "#ffb36a" : "#e2c79a", "left", 600));
        if (sel >= 0) { const c = S.cells[sel]; text(g, `Sahə ${sel + 1}: ${c.age} yaş, ${fmt(c.V, 0)} m³, sıxlıq ${fmt(density(c), 2)}`, L, y + h - 20, 14, "#ffe36e"); }
        else text(g, "Sahəyə toxunub seçin", L, y + h - 20, 14, "#c7d6c4", "left", 600);
    }
    return {backdrop, cell, marks, board, legend};
}
