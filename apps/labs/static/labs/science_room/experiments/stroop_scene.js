// «Stroop effekti» səhnəsi: sakit təcrübə kabinəsi — səsudan divar, monitor, dörd açarlı cavab pultu, güzgülü pəncərə.
import {COLORS, HICK_N, TYPES, density} from "./stroop_model.js";

export const SCREEN = {x: 196, y: 92, w: 808, h: 372};
export const KEYS = [0, 1, 2, 3].map(i => ({x: 342 + i * 172, y: 598, r: 58}));

/** Açarların forması: rəngi seçmək çətin olanlar üçün ikinci işarə. */
export function shape(g, id, x, y, r) {
    g.beginPath();
    if (id === 0) g.arc(x, y, r, 0, 6.2832);
    else if (id === 1) { g.moveTo(x, y - r * 1.1); g.lineTo(x + r * 1.05, y + r * 0.8); g.lineTo(x - r * 1.05, y + r * 0.8); }
    else if (id === 2) g.rect(x - r * 0.88, y - r * 0.88, r * 1.76, r * 1.76);
    else { g.moveTo(x, y - r * 1.2); g.lineTo(x + r * 1.1, y); g.lineTo(x, y + r * 1.2); g.lineTo(x - r * 1.1, y); }
    g.closePath(); g.fill();
}

export function createScene(kit) {
    const {draw, fx, fmt} = kit, {mix, rgba, clamp} = fx;
    const base = document.createElement("canvas"); base.width = 2400; base.height = 1440; const b = base.getContext("2d");
    if (b) paintRoom(b);
    function paintRoom(g) {
        g.scale(2, 2);
        g.fillStyle = "#26343b"; g.fillRect(0, 0, 1200, 520);
        // səsudan paneller
        for (let y = 0; y < 5; y++) for (let x = 0; x < 12; x++) {
            const px = x * 104 - 20, py = y * 104 - 8, up = (x + y) % 2;
            for (let k = 0; k < 6; k++) { const v = k % 2 ? "#2c3c44" : "#1f2b31"; g.fillStyle = v; if (up) g.fillRect(px + 2 + k * 17, py + 2, 16, 100); else g.fillRect(px + 2, py + 2 + k * 17, 100, 16); }
        }
        const glow = g.createRadialGradient(600, 280, 120, 600, 280, 700); glow.addColorStop(0, "rgba(150,190,205,.20)"); glow.addColorStop(1, "rgba(6,10,13,.72)"); g.fillStyle = glow; g.fillRect(0, 0, 1200, 520);
        // güzgülü pəncərə (sağ) və arxasında tədqiqatçının kölgəsi
        g.fillStyle = "#11181c"; g.beginPath(); g.roundRect(1042, 120, 136, 220, 6); g.fill();
        const glass = g.createLinearGradient(1050, 128, 1170, 332); glass.addColorStop(0, "#3a5560"); glass.addColorStop(0.5, "#22353d"); glass.addColorStop(1, "#1a282e"); g.fillStyle = glass; g.fillRect(1050, 128, 120, 204);
        g.fillStyle = "rgba(8,14,17,.6)"; g.beginPath(); g.arc(1112, 230, 21, 0, 6.283); g.fill(); g.beginPath(); g.moveTo(1070, 332); g.quadraticCurveTo(1074, 262, 1112, 258); g.quadraticCurveTo(1150, 262, 1156, 332); g.fill();
        g.fillStyle = "rgba(255,255,255,.07)"; g.beginPath(); g.moveTo(1050, 200); g.lineTo(1122, 128); g.lineTo(1146, 128); g.lineTo(1050, 226); g.fill();
        // sol: lampa
        const halo = g.createRadialGradient(92, 330, 8, 92, 350, 230); halo.addColorStop(0, "rgba(255,206,130,.62)"); halo.addColorStop(1, "rgba(255,206,130,0)"); g.fillStyle = halo; g.fillRect(0, 110, 330, 410);
        g.strokeStyle = "#1a2126"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.moveTo(92, 512); g.lineTo(92, 320); g.stroke();
        const shade = g.createLinearGradient(40, 0, 144, 0); shade.addColorStop(0, "#c98f4e"); shade.addColorStop(0.5, "#ffe2ab"); shade.addColorStop(1, "#c98f4e"); g.fillStyle = shade; g.beginPath(); g.moveTo(66, 244); g.lineTo(118, 244); g.lineTo(148, 328); g.lineTo(36, 328); g.fill();
        // masa
        const desk = g.createLinearGradient(0, 500, 0, 720); desk.addColorStop(0, "#a47b55"); desk.addColorStop(0.08, "#8b6442"); desk.addColorStop(1, "#4a3220"); g.fillStyle = desk; g.fillRect(0, 500, 1200, 220);
        g.fillStyle = "rgba(255,240,215,.35)"; g.fillRect(0, 500, 1200, 2); for (let k = 0; k < 46; k++) { g.strokeStyle = `rgba(50,28,12,${0.05 + (k % 5) * 0.02})`; g.lineWidth = 1; const y = 508 + k * 4.7; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(300, y + (k % 7) - 3, 800, y - (k % 5) + 2, 1200, y + (k % 3)); g.stroke(); }
        const pool = g.createRadialGradient(100, 560, 10, 100, 560, 300); pool.addColorStop(0, "rgba(255,214,140,.38)"); pool.addColorStop(1, "rgba(255,214,140,0)"); g.fillStyle = pool; g.fillRect(0, 500, 420, 220);
        g.fillStyle = "#1a2126"; g.beginPath(); g.ellipse(92, 520, 48, 12, 0, 0, 6.283); g.fill();
        // qulaqlıq (sağda)
        g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(1100, 652, 72, 14, 0, 0, 6.283); g.fill();
        g.strokeStyle = "#20272c"; g.lineWidth = 13; g.beginPath(); g.arc(1100, 604, 50, Math.PI * 1.02, Math.PI * 1.98); g.stroke(); g.strokeStyle = "#556068"; g.lineWidth = 3; g.beginPath(); g.arc(1100, 602, 53, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
        for (const s of [-1, 1]) { g.fillStyle = "#161b1f"; g.beginPath(); g.roundRect(1100 + s * 50 - 17, 598, 34, 52, 13); g.fill(); g.fillStyle = "#6c3f3a"; g.beginPath(); g.roundRect(1100 + s * 42 - 6, 602, 12, 44, 6); g.fill(); }
        // monitor
        const {x, y, w, h} = SCREEN; g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(600, 512, 220, 13, 0, 0, 6.283); g.fill();
        g.fillStyle = "#2b3135"; g.fillRect(560, h + y + 16, 80, 34); g.fillStyle = "#363d42"; g.beginPath(); g.roundRect(480, 500, 240, 12, 6); g.fill();
        const bez = g.createLinearGradient(0, y - 16, 0, y + h + 20); bez.addColorStop(0, "#474f55"); bez.addColorStop(0.05, "#22282c"); bez.addColorStop(1, "#14181b"); g.fillStyle = bez; g.beginPath(); g.roundRect(x - 16, y - 16, w + 32, h + 36, 14); g.fill();
        g.fillStyle = "#101417"; g.fillRect(x, y, w, h); g.fillStyle = "#4fd08a"; g.beginPath(); g.arc(x + w - 8, y + h + 10, 2.4, 0, 6.283); g.fill();
        // pult
        g.fillStyle = "rgba(0,0,0,.38)"; g.beginPath(); g.roundRect(248, 536, 712, 170, 24); g.fill();
        const box = g.createLinearGradient(0, 522, 0, 696); box.addColorStop(0, "#5b656c"); box.addColorStop(0.06, "#3b444a"); box.addColorStop(1, "#22282c"); g.fillStyle = box; g.beginPath(); g.roundRect(244, 524, 712, 170, 22); g.fill();
        for (const [sx, sy] of [[262, 542], [938, 542], [262, 676], [938, 676]]) { g.fillStyle = "#8b969d"; g.beginPath(); g.arc(sx, sy, 4.5, 0, 6.283); g.fill(); g.strokeStyle = "#2b3237"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(sx - 3, sy); g.lineTo(sx + 3, sy); g.stroke(); }
    }
    const paint = (id, safe) => (safe ? COLORS[id].safe : COLORS[id].ink);

    function keys(g, {press, safe, active, hick}) {
        KEYS.forEach((k, i) => {
            const down = press[i], on = active > i, c = hick ? "#cfd8dd" : paint(i, safe), y = k.y + down * 7; g.globalAlpha = on ? 1 : 0.3;
            g.fillStyle = "#14181b"; g.beginPath(); g.roundRect(k.x - 64, k.y - 56, 128, 116, 20); g.fill();
            g.fillStyle = mix(c, "#000000", 0.5); g.beginPath(); g.roundRect(k.x - 57, y - 46, 114, 98, 17); g.fill();
            const gr = g.createLinearGradient(0, y - 52, 0, y + 38); gr.addColorStop(0, mix(c, "#ffffff", 0.28)); gr.addColorStop(1, mix(c, "#000000", 0.1)); g.fillStyle = gr; g.beginPath(); g.roundRect(k.x - 55, y - 52, 110, 92, 16); g.fill();
            g.fillStyle = "rgba(255,255,255,.26)"; g.beginPath(); g.roundRect(k.x - 47, y - 47, 94, 12, 6); g.fill();
            g.textAlign = "center"; g.fillStyle = "#10151a"; g.font = draw.font(32, 800); g.fillText(String(i + 1), k.x + (safe && !hick ? -16 : 0), y + 4);
            if (safe && !hick) shape(g, i, k.x + 20, y - 7, 10);
            if (!hick) { g.font = draw.font(15, 800); g.fillText(COLORS[i].name, k.x, y + 28); }
            g.globalAlpha = 1;
        });
    }

    // ── monitorun məzmunu ───────────────────────────────────────────────
    const cx = SCREEN.x + SCREEN.w / 2, cy = SCREEN.y + SCREEN.h / 2;
    function text(g, s, x, y, size, color, weight = 600, align = "center") { g.font = draw.font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); }
    function progress(g, k, n, label) {
        text(g, label, SCREEN.x + 20, SCREEN.y + 28, 14, "#93a3ad", 700, "left"); g.fillStyle = "#2a3339"; g.fillRect(SCREEN.x + 20, SCREEN.y + SCREEN.h - 18, SCREEN.w - 40, 5); g.fillStyle = "#5d7785"; g.fillRect(SCREEN.x + 20, SCREEN.y + SCREEN.h - 18, (SCREEN.w - 40) * k / n, 5);
    }
    const fixation = g => { g.strokeStyle = "#dfe7eb"; g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 18, cy); g.lineTo(cx + 18, cy); g.moveTo(cx, cy - 18); g.lineTo(cx, cy + 18); g.stroke(); };
    function word(g, t, safe) {
        const c = t.ink < 0 ? "#f1f4f6" : paint(t.ink, safe); g.font = draw.font(92, 800); g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = c; g.fillText(t.text, cx, cy + 2); g.textBaseline = "alphabetic";
        if (safe && t.ink >= 0) shape(g, t.ink, cx, cy + 92, 14);
    }
    function lights(g, n, lit) {
        for (let i = 0; i < n; i++) { const x = cx + (i - (n - 1) / 2) * 150; g.fillStyle = i === lit ? "#fff6d2" : "#1c2429"; g.beginPath(); g.roundRect(x - 52, cy - 52, 104, 104, 14); g.fill(); g.strokeStyle = i === lit ? "#ffffff" : "#53626c"; g.lineWidth = 3; g.stroke(); text(g, String(i + 1), x, cy + 82, 18, "#a9b7bf", 700); }
    }
    function card(g, title, lines, foot) {
        text(g, title, cx, SCREEN.y + 74, 32, "#f3f6f8", 800);
        lines.forEach((l, i) => text(g, l, cx, SCREEN.y + 124 + i * 30, 19, "#c9d5db", 500));
        if (foot) text(g, foot, cx, SCREEN.y + SCREEN.h - 48, 18, "#ffd98a", 700);
    }

    /** Nəticə: hər növ üçün yarım skripka (sıxlıq) + nöqtələr, orta xətt və səhv faizi. */
    function results(g, res, {showDiff, reading}) {
        const L = SCREEN.x + 112, R = SCREEN.x + SCREEN.w - 128, T = SCREEN.y + 60, all = TYPES.flatMap(t => res[t.id].rts); if (!all.length) return;
        const lo = Math.max(0, Math.floor((Math.min(...all) - 80) / 100) * 100), hi = Math.ceil((Math.max(...all) + 80) / 100) * 100, X = v => L + (v - lo) / (hi - lo) * (R - L), rowH = 84;
        text(g, reading ? "Sözü oxuma: reaksiya vaxtları" : "Reaksiya vaxtlarınızın paylanması", SCREEN.x + 20, SCREEN.y + 32, 19, "#f3f6f8", 800, "left");
        const step = hi - lo > 1200 ? 400 : hi - lo > 600 ? 200 : 100; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) { g.strokeStyle = "rgba(255,255,255,.09)"; g.lineWidth = 1; g.beginPath(); g.moveTo(X(v), T - 6); g.lineTo(X(v), T + rowH * 3); g.stroke(); text(g, String(v), X(v), T + rowH * 3 + 20, 14, "#a9b7bf"); }
        text(g, "ms", R + 26, T + rowH * 3 + 20, 14, "#a9b7bf"); text(g, "səhv", R + 72, T - 10, 14, "#a9b7bf");
        const grid = Array.from({length: 90}, (_, k) => lo + (hi - lo) * k / 89), dens = TYPES.map(t => density(res[t.id].rts, grid)), top = Math.max(...dens.flat(), 1e-9);
        TYPES.forEach((t, i) => {
            const s = res[t.id], y = T + i * rowH + 50; if (!s.rts.length) return;
            text(g, t.name, L - 14, y - 6, 16, mix(t.color, "#ffffff", 0.35), 700, "right"); text(g, `n = ${s.rts.length}`, L - 14, y + 13, 13, "#a9b7bf", 600, "right");
            g.fillStyle = rgba(t.color, 0.42); g.strokeStyle = t.color; g.lineWidth = 2; g.beginPath(); g.moveTo(X(lo), y); grid.forEach((v, k) => g.lineTo(X(v), y - dens[i][k] / top * 46)); g.lineTo(X(hi), y); g.closePath(); g.fill(); g.stroke();
            s.rts.forEach((v, k) => { g.fillStyle = rgba(mix(t.color, "#ffffff", 0.25), 0.85); g.beginPath(); g.arc(X(v), y + 9 + (k * 7) % 14, 3.1, 0, 6.283); g.fill(); });
            g.strokeStyle = "#ffffff"; g.lineWidth = 3; g.beginPath(); g.moveTo(X(s.mean), y - 48); g.lineTo(X(s.mean), y + 2); g.stroke(); const right = X(s.mean) < R - 90; text(g, `${fmt(s.mean, 0)} ms`, X(s.mean) + (right ? 7 : -7), y - 34, 15, "#ffffff", 800, right ? "left" : "right");
            text(g, `${fmt(100 * s.err, 0)} %`, R + 72, y - 6, 17, s.err > 0.1 ? "#ffab8f" : "#e6edf0", 700);
        });
        if (showDiff && res.test) { const a = X(res.con.mean), c = X(res.inc.mean), y = T + rowH * 3 - 6; g.strokeStyle = "#ffd98a"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(a, y); g.lineTo(c, y); g.stroke(); draw.tag(g, `fərq ${fmt(res.test.diff, 0)} ms`, clamp((a + c) / 2, L + 60, R - 60), y - 1, {bg: "#ffd98a", color: "#2a2008", size: 14}); }
    }
    function hickResults(g, means, fit) {
        const L = SCREEN.x + 96, R = SCREEN.x + SCREEN.w - 60, T = SCREEN.y + 66, B = SCREEN.y + SCREEN.h - 66, pts = HICK_N.map((n, i) => [n, means[i]]).filter(p => p[1]);
        const hi = Math.max(600, Math.ceil((Math.max(...pts.map(p => p[1])) + 120) / 100) * 100), X = v => L + v / 3 * (R - L), Y = v => B - (v - 100) / (hi - 100) * (B - T);
        text(g, "Sizin Hik xəttiniz: seçimlərin sayı və reaksiya", SCREEN.x + 20, SCREEN.y + 32, 19, "#f3f6f8", 800, "left");
        g.strokeStyle = "rgba(255,255,255,.1)"; g.lineWidth = 1; for (let v = 100; v <= hi; v += hi > 900 ? 200 : 100) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(R, Y(v)); g.stroke(); text(g, String(v), L - 10, Y(v) + 5, 14, "#a9b7bf", 600, "right"); }
        text(g, "ms", L - 10, T - 12, 14, "#a9b7bf", 600, "right"); [1, 2, 4, 8].forEach((n, i) => text(g, n === 8 ? "8 (ölçülməyib)" : String(n), Math.min(X(i), R - 30), B + 22, 15, "#c9d5db", 700)); text(g, "seçimlərin sayı (hər addım: iki dəfə çox)", (L + R) / 2, B + 45, 14, "#a9b7bf");
        if (fit) { g.strokeStyle = "#6fc3df"; g.lineWidth = 3; g.beginPath(); g.moveTo(X(0), Y(fit.a)); g.lineTo(X(2), Y(fit.a + 2 * fit.b)); g.stroke(); }
        for (const [n, v] of pts) { g.fillStyle = "#ffd98a"; g.beginPath(); g.arc(X(Math.log2(n)), Y(v), 8, 0, 6.283); g.fill(); text(g, `${fmt(v, 0)} ms`, X(Math.log2(n)) + 14, Y(v) - 12, 16, "#ffffff", 800, "left"); }
    }
    const verdict = (g, ok, late) => text(g, ok ? "Düzgün" : late ? "Gec oldu" : "Səhv", cx, cy + 14, 40, ok ? "#66dba0" : "#ffab8f", 800);
    return {base, keys, progress, fixation, word, lights, card, results, hickResults, verdict, text, cx, cy};
}
