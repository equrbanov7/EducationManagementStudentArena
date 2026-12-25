// Zəlzələ və bina — səhnə: sınaq zalı, silkələmə masası, kəsikdə görünən bina və onun hissələri.
import {FLOORS, heightOf} from "./arch_quake_model.js";

export const PX = 18, EX = 12, BX = 410, TOP = 556, HALF = 108;         // px/m; hərəkətin böyüdülməsi; binanın oxu; masanın üstü
const DX = 34, DY = -15, ISO_H = 24, SLAB = 9;
export const sway = m => m * PX * EX;
/** Döşəmələrin ekrandakı hündürlüyü: levels[0] — təməl, levels[i] — i-ci mərtəbənin tavanı. */
export function levels(cfg, fall = null) {
    const y = [TOP - (cfg.iso ? ISO_H : 0)];
    for (let i = 0; i < cfg.floors; i++) y.push(y[i] - heightOf(cfg, i) * PX * (fall && fall.i === i ? 1 - 0.82 * fall.k : 1));
    return y;
}

export function createScene(kit) {
    const {draw, fx} = kit;
    let bg = null;
    const metal = (g, x0, y0, x1, y1, cols) => { const q = g.createLinearGradient(x0, y0, x1, y1); cols.forEach((c, i) => q.addColorStop(i / (cols.length - 1), c)); return q; };
    const STEEL = ["#3b454f", "#9aa7b3", "#e4eaef", "#7e8b97", "#323b44"], YELLOW = ["#7a5206", "#e0a11b", "#ffd669", "#d08d0d", "#6b4704"];

    function hall(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W * 2; bg.height = H * 2; const b = bg.getContext("2d"); b.scale(2, 2);
            const wall = b.createLinearGradient(0, 0, 0, TOP + 30); wall.addColorStop(0, "#46525c"); wall.addColorStop(0.6, "#6b7780"); wall.addColorStop(1, "#59656e"); b.fillStyle = wall; b.fillRect(0, 0, W, H);
            // reaksiya divarı: beton bloklar və lövbər dəlikləri
            for (let r = 0; r < 7; r++) for (let c = 0; c < 12; c++) {
                const x = c * 104 - (r % 2) * 52, y = 60 + r * 76; b.fillStyle = `rgba(${(r * 5 + c * 3) % 4 < 2 ? "255,255,255" : "0,0,0"},${0.015 + ((r * 7 + c * 5) % 5) * 0.008})`; b.fillRect(x, y, 104, 76);
                b.strokeStyle = "rgba(20,28,34,.28)"; b.lineWidth = 1.5; b.strokeRect(x, y, 104, 76);
                for (const [u, v] of [[24, 20], [80, 20], [24, 56], [80, 56]]) { b.fillStyle = "rgba(18,26,32,.42)"; b.beginPath(); b.arc(x + u, y + v, 3, 0, 6.283); b.fill(); b.strokeStyle = "rgba(255,255,255,.14)"; b.lineWidth = 1; b.beginPath(); b.arc(x + u, y + v + 0.8, 3.4, 0.3, 2.8); b.stroke(); }
            }
            const light = b.createRadialGradient(BX, 210, 40, BX, 300, 520); light.addColorStop(0, "rgba(255,240,208,.46)"); light.addColorStop(0.55, "rgba(255,236,200,.12)"); light.addColorStop(1, "rgba(14,20,26,.42)"); b.fillStyle = light; b.fillRect(0, 0, W, TOP + 40);
            // körpülü kran
            b.fillStyle = "rgba(0,0,0,.25)"; b.fillRect(0, 44, W, 9); b.fillStyle = metal(b, 0, 14, 0, 44, YELLOW); b.fillRect(0, 14, W, 28); b.fillStyle = "rgba(70,44,0,.5)"; for (let x = 20; x < W; x += 54) { b.beginPath(); b.moveTo(x, 38); b.lineTo(x + 14, 19); b.lineTo(x + 28, 38); b.closePath(); b.fill(); }
            // döşəmə və çuxur
            const fl = b.createLinearGradient(0, TOP + 20, 0, H); fl.addColorStop(0, "#39434b"); fl.addColorStop(1, "#1d242a"); b.fillStyle = fl; b.fillRect(0, TOP + 20, W, H);
            b.fillStyle = "#12181d"; b.fillRect(150, TOP + 20, 440, 62); const pit = b.createLinearGradient(0, TOP + 20, 0, TOP + 82); pit.addColorStop(0, "rgba(0,0,0,.7)"); pit.addColorStop(1, "rgba(0,0,0,0)"); b.fillStyle = pit; b.fillRect(150, TOP + 20, 440, 62);
            for (let x = 126; x < 612; x += 22) { b.fillStyle = (x / 22 | 0) % 2 ? "#e8b32c" : "#20262b"; b.beginPath(); b.moveTo(x, TOP + 82); b.lineTo(x + 22, TOP + 82); b.lineTo(x + 14, TOP + 92); b.lineTo(x - 8, TOP + 92); b.closePath(); b.fill(); }
        }
        g.drawImage(bg, 0, 0, W, H);
    }

    /** Silkələmə masası və hidravlik porşenlər. x — masanın yerdəyişməsi, px. */
    function table(g, x, live) {
        const L = BX - 176 + x, R = BX + 176 + x, y = TOP;
        for (const [x0, x1] of [[152, L + 16], [588, R - 16]]) {
            const dir = Math.sign(x1 - x0), m = x0 + dir * 62;
            g.fillStyle = metal(g, 0, y + 34, 0, y + 58, STEEL); g.fillRect(Math.min(m, x1), y + 41, Math.abs(x1 - m), 9);
            g.fillStyle = metal(g, 0, y + 28, 0, y + 64, YELLOW); draw.roundRect(g, Math.min(x0, m), y + 32, 62, 28, 5); g.fill();
            g.fillStyle = live ? "#7bf0a0" : "#4d5963"; g.beginPath(); g.arc(x0 + dir * 12, y + 46, 4, 0, 6.283); g.fill();
        }
        for (const u of [-96, 0, 96]) { g.strokeStyle = "#8b99a5"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.moveTo(BX + u, y + 78); g.lineTo(BX + u + x, y + 28); g.stroke(); g.fillStyle = "#cfd7de"; for (const [a, b] of [[BX + u, y + 78], [BX + u + x, y + 30]]) { g.beginPath(); g.arc(a, b, 6, 0, 6.283); g.fill(); } }
        g.lineCap = "butt";
        g.fillStyle = "#aeb9c2"; g.beginPath(); g.moveTo(L, y); g.lineTo(R, y); g.lineTo(R + DX * 0.7, y + DY * 0.7); g.lineTo(L + DX * 0.7, y + DY * 0.7); g.closePath(); g.fill();
        g.fillStyle = metal(g, 0, y, 0, y + 28, ["#8896a2", "#5f6c77", "#3a454e"]); g.fillRect(L, y, R - L, 26); g.fillStyle = "#4a5660"; g.beginPath(); g.moveTo(R, y); g.lineTo(R + DX * 0.7, y + DY * 0.7); g.lineTo(R + DX * 0.7, y + 26 + DY * 0.7); g.lineTo(R, y + 26); g.closePath(); g.fill();
        g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(L, y, R - L, 1.5); g.fillStyle = "rgba(20,28,34,.5)"; for (let q = L + 14; q < R; q += 27) { g.beginPath(); g.arc(q, y + 13, 2.6, 0, 6.283); g.fill(); }
    }

    /** Sütun / divar kənarı: iki ucu bərkidilmiş çubuğun əyrisi (3s² − 2s³). */
    const at = (a, b, s) => a + (b - a) * s * s * (3 - 2 * s);
    const curve = (g, x0, y0, x1, y1) => g.bezierCurveTo(x0, y0 + (y1 - y0) / 3, x1, y1 - (y1 - y0) / 3, x1, y1);
    function column(g, x0, y0, x1, y1, w, rear, dmg) {
        g.fillStyle = rear ? "#8d8779" : dmg >= 2 ? "#c78f74" : "#d9d1bf"; g.beginPath(); g.moveTo(x0 - w / 2, y0); curve(g, x0 - w / 2, y0, x1 - w / 2, y1); g.lineTo(x1 + w / 2, y1); curve(g, x1 + w / 2, y1, x0 + w / 2, y0); g.closePath(); g.fill();
        if (rear) return;
        g.strokeStyle = "rgba(90,78,58,.55)"; g.lineWidth = 1; g.stroke(); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x0 - w / 2 + 2, y0); curve(g, x0 - w / 2 + 2, y0, x1 - w / 2 + 2, y1); g.stroke();
        if (dmg >= 1) { g.strokeStyle = "#5a2f22"; g.lineWidth = 1.3; for (const [x, y, d] of [[x0, y0 - 9, 1], [x1, y1 + 16, -1]]) { g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x - 1, y - 4 * d); g.lineTo(x + 2, y + 2 * d); g.lineTo(x + w / 2, y - 5 * d); g.stroke(); } }
        if (dmg >= 2) for (const [x, y] of [[x0, y0 - 7], [x1, y1 + 15]]) { g.fillStyle = "#6e3b2a"; g.fillRect(x - w / 2 - 1, y - 6, w + 2, 11); g.strokeStyle = "#d8a27e"; g.lineWidth = 1.2; for (const k of [-3, 0, 3]) { g.beginPath(); g.moveTo(x + k, y - 6); g.quadraticCurveTo(x + k + 2.5, y, x + k, y + 5); g.stroke(); } }
    }
    function wall(g, x0, y0, x1, y1, i, dmg, t) {
        const l = -HALF + DX, r = HALF + DX, a = y0 + DY, b = y1 + DY, X = (u, s) => at(x0, x1, s) + u, Y = s => a + (b - a) * s;
        g.fillStyle = metal(g, x0 + l, 0, x0 + r, 0, ["#b9694a", "#cf8160", "#b4654a"]); g.beginPath(); g.moveTo(x0 + l, a); curve(g, x0 + l, a, x1 + l, b); g.lineTo(x1 + r, b); curve(g, x1 + r, b, x0 + r, a); g.closePath(); g.fill();
        g.strokeStyle = "rgba(90,40,24,.3)"; g.lineWidth = 1; g.beginPath(); for (const s of [0.2, 0.4, 0.6, 0.8]) { g.moveTo(X(l, s), Y(s)); g.lineTo(X(r, s), Y(s)); } g.stroke();
        [-74, -22, 30].forEach((u, k) => {
            const p = (du, s) => [X(DX + u + du - 8, s), Y(s)], q = () => { g.beginPath(); g.moveTo(...p(0, 0.3)); g.lineTo(...p(36, 0.3)); g.lineTo(...p(36, 0.82)); g.lineTo(...p(0, 0.82)); g.closePath(); };
            const lit = (i * 5 + k * 3) % 4 !== 1; q(); g.fillStyle = dmg >= 2 ? "#2a2320" : lit ? `rgba(255,${224 - (k * 9)},150,${0.93 + 0.05 * Math.sin(t * 1.7 + i + k * 2)})` : "#5f7f93"; g.fill(); g.strokeStyle = "#f1e6d4"; g.lineWidth = 2.4; g.stroke();
            g.lineWidth = 1.4; g.beginPath(); g.moveTo(...p(18, 0.3)); g.lineTo(...p(18, 0.82)); g.stroke();
            if (dmg >= 1) { g.strokeStyle = dmg >= 2 ? "#e9dfcf" : "#4b3a2c"; g.lineWidth = 1.1; g.beginPath(); g.moveTo(...p(3, 0.36)); g.lineTo(...p(13, 0.6)); g.lineTo(...p(9, 0.8)); g.moveTo(...p(13, 0.6)); g.lineTo(...p(31, 0.5)); g.stroke(); }
        });
        if (dmg >= 1) { g.strokeStyle = "rgba(60,20,10,.85)"; g.lineWidth = dmg >= 2 ? 2.6 : 1.5; for (const d of [1, -1]) { g.beginPath(); for (let k = 0; k <= 6; k++) { const s = k / 6, u = DX + d * (-HALF + 2 * HALF * s) * 0.94 + (k % 2 ? 5 : -4); g[k ? "lineTo" : "moveTo"](X(u, s), Y(s)); } g.stroke(); if (dmg < 2) break; } }
    }
    function slab(g, x, y, roof) {
        const l = x - HALF - 9, r = x + HALF + 9;
        g.fillStyle = roof ? "#cbc4b4" : "#b3ab9a"; g.beginPath(); g.moveTo(l, y); g.lineTo(r, y); g.lineTo(r + DX, y + DY); g.lineTo(l + DX, y + DY); g.closePath(); g.fill();
        g.fillStyle = "#8b8372"; g.beginPath(); g.moveTo(r, y); g.lineTo(r + DX, y + DY); g.lineTo(r + DX, y + DY + SLAB); g.lineTo(r, y + SLAB); g.closePath(); g.fill();
        g.fillStyle = metal(g, 0, y, 0, y + SLAB, ["#f3ecdd", "#c9c0ae"]); g.fillRect(l, y, r - l, SLAB); g.strokeStyle = "rgba(70,60,44,.35)"; g.lineWidth = 1; g.strokeRect(l, y, r - l, SLAB);
    }
    function lamp(g, x, y, ang) { g.save(); g.translate(x, y + SLAB); g.rotate(ang); g.strokeStyle = "#3a3128"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 13); g.stroke(); g.fillStyle = "#2f3b44"; g.beginPath(); g.arc(0, 17, 6, Math.PI, 0); g.fill(); g.fillStyle = "#ffe7a1"; g.beginPath(); g.arc(0, 18, 3, 0, 6.283); g.fill(); g.restore(); }
    function strut(g, x0, y0, x1, y1, w, cols) { const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2; g.lineWidth = w; g.strokeStyle = metal(g, x0 - c, y0 - s, x0 + c, y0 + s, cols); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
    /** Çarpaz polad dayaq: künclər arasında iki boru. */
    function brace(g, x0, y0, x1, y1, w = HALF) {
        g.lineCap = "round"; strut(g, x0 + 5, y0 - 3, x1 + w - 5, y1 + 12, 7, YELLOW); strut(g, x0 + w - 5, y0 - 3, x1 + 5, y1 + 12, 7, YELLOW); g.lineCap = "butt";
        const mx = (x0 + x1 + w) / 2, my = (y0 + y1 + 9) / 2; g.fillStyle = "#5e666d"; g.beginPath(); g.arc(mx, my, 6, 0, 6.283); g.fill(); g.fillStyle = "#cfd6dc"; g.beginPath(); g.arc(mx, my, 2.4, 0, 6.283); g.fill();
    }
    /** Özlü sönümləyici: silindr və porşen, uzunluğu mərtəbənin əyilməsi ilə dəyişir. */
    function damper(g, x0, y0, x1, y1, w = HALF, heat = 0) {
        const ax = x0 + 6, ay = y0 - 3, bx = x1 + w - 6, by = y1 + 12, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, p = d => [ax + ux * d, ay + uy * d], c = Math.min(46, L * 0.42);
        g.lineCap = "round"; strut(g, ax, ay, ...p(L * 0.3), 6, STEEL); strut(g, ...p(L * 0.3 + 8), bx, by, 4, STEEL); g.lineCap = "butt"; strut(g, ...p(L * 0.3), ...p(L * 0.3 + c), 14, heat > 0.05 ? ["#6d1a12", "#e2503a", fx.mix("#ff9d86", "#ffe08a", heat), "#c33422", "#5d140e"] : ["#5d140e", "#c33422", "#ff9d86", "#a32a1b", "#4a0f0a"]);
        g.fillStyle = "#2b333a"; for (const q of [p(0), [bx, by]]) { g.beginPath(); g.arc(q[0], q[1], 4, 0, 6.283); g.fill(); }
    }
    /** Dam üstündəki köklənmiş kütlə: çərçivədə yaylı polad kürə. rel — dama nisbətən sürüşmə, px. */
    function tmd(g, x, y, rel, mu = 3) {
        const r = 11 + mu * 1.7, cy = y - r - 7, q = fx.clamp(rel, -52, 52);
        g.strokeStyle = "#4b5762"; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 84, y); g.lineTo(x - 84, y - 42); g.moveTo(x + 84, y); g.lineTo(x + 84, y - 42); g.stroke(); g.fillStyle = metal(g, 0, y - 8, 0, y, STEEL); g.fillRect(x - 88, y - 7, 176, 7);
        for (const d of [-1, 1]) { const a = x + d * 82, b = x + q + d * r; g.strokeStyle = "#d7dfe6"; g.lineWidth = 2.2; g.beginPath(); g.moveTo(a, cy); for (let k = 0; k <= 12; k++) g.lineTo(a + (b - a) * (k + 0.5) / 13, cy + (k % 2 ? 6 : -6)); g.lineTo(b, cy); g.stroke(); }
        const s = g.createRadialGradient(x + q - r * 0.4, cy - r * 0.45, 1, x + q, cy, r); s.addColorStop(0, "#fff3cf"); s.addColorStop(0.35, "#e0a63b"); s.addColorStop(1, "#6a430c"); g.fillStyle = s; g.beginPath(); g.arc(x + q, cy, r, 0, 6.283); g.fill();
    }
    function isolators(g, x0, x1) {
        for (const u of [-HALF + 4, 0, HALF - 4]) {
            const y0 = TOP, y1 = TOP - ISO_H + 3; for (let k = 0; k < 7; k++) { const s = (k + 0.5) / 7, x = fx.lerp(x0, x1, s) + u, y = fx.lerp(y0, y1, s); g.fillStyle = k % 2 ? "#aab4bd" : "#20262b"; g.fillRect(x - 17, y - 2, 34, 3.4); }
            g.fillStyle = "#6b7782"; g.fillRect(x0 + u - 21, y0 - 3, 42, 3); g.fillRect(x1 + u - 21, y1 - 3, 42, 4);
        }
    }

    /** Bina. o: {cfg, x: [təməl, döşəmələr…] px, base: masanın sürüşməsi px, dmg, tmd px, fall, time, hot, lamps} */
    function building(g, o) {
        const {cfg, x, dmg} = o, y = levels(cfg, o.fall), n = cfg.floors, w = 7 + (cfg.col - 35) * 0.26 + 3;
        draw.shadow(g, BX + o.base + 20, TOP + 1, 330, 0.4);
        if (cfg.iso) isolators(g, BX + o.base, BX + x[0]);
        slab(g, BX + x[0], y[0] - 1, false);
        for (let i = 0; i < n; i++) {
            const a = BX + x[i], b = BX + x[i + 1], y0 = y[i], y1 = y[i + 1], tilt = o.fall && i >= o.fall.i ? o.fall.k : 0;
            const open = i === 0 && cfg.tall;
            if (open) for (const u of [-HALF, 0, HALF]) column(g, a + u * 0.96 + DX, y0 + DY, b + u * 0.96 + DX, y1 + DY + SLAB, w * 0.85, true, 0); else wall(g, a, y0, b, y1 + 4, i, dmg[i], o.time);
            if (open && !tilt) car(g, a + 44, y0 - 3);
            if (!tilt) lamp(g, (a + b) / 2 + 46 + (i % 2) * -70, y1, o.lamps?.[i] || 0);
            if (cfg.braces.includes(i)) brace(g, a - HALF, y0, b - HALF, y1);
            if (cfg.dampers.includes(i)) damper(g, a, y0, b, y1, HALF, o.heat?.[i] || 0);
            for (const u of [-HALF, 0, HALF]) column(g, a + u * 0.96, y0, b + u * 0.96, y1 + SLAB - 2, w, false, dmg[i]);
            slab(g, b, y1, i === n - 1);
            if (o.hot === i) { g.strokeStyle = "#ffe07a"; g.lineWidth = 3; g.setLineDash([9, 6]); g.strokeRect((a + b) / 2 - HALF - 14, y1 - 2, HALF * 2 + 28, y0 - y1 + 6); g.setLineDash([]); }
        }
        const top = y[n], rx = BX + x[n];
        g.strokeStyle = "#e9e2d2"; g.lineWidth = 2; g.beginPath(); for (let u = -HALF; u <= HALF; u += 27) { g.moveTo(rx + u + DX, top + DY); g.lineTo(rx + u + DX, top + DY - 9); } g.moveTo(rx - HALF + DX, top + DY - 9); g.lineTo(rx + HALF + DX, top + DY - 9); g.stroke();
        if (cfg.tmd) tmd(g, rx + 8, top - 1, o.tmd, cfg.tmdMu);
        return {rx, top, y};
    }
    function car(g, x, y) {
        g.fillStyle = "#2f7f8f"; g.beginPath(); g.moveTo(x - 30, y - 5); g.lineTo(x - 28, y - 14); g.lineTo(x - 15, y - 16); g.lineTo(x - 7, y - 25); g.lineTo(x + 12, y - 25); g.lineTo(x + 21, y - 15); g.lineTo(x + 30, y - 13); g.lineTo(x + 31, y - 5); g.closePath(); g.fill();
        g.fillStyle = "#cfe8ee"; g.beginPath(); g.moveTo(x - 10, y - 16); g.lineTo(x - 5, y - 22); g.lineTo(x + 10, y - 22); g.lineTo(x + 16, y - 16); g.closePath(); g.fill();
        for (const d of [-17, 18]) { g.fillStyle = "#1b2024"; g.beginPath(); g.arc(x + d, y - 5, 6, 0, 6.283); g.fill(); g.fillStyle = "#b9c3ca"; g.beginPath(); g.arc(x + d, y - 5, 2.6, 0, 6.283); g.fill(); }
    }
    /** Damı dartmaq üçün qulp. */
    function handle(g, x, y, time, hot, held) {
        const p = held ? 0 : Math.sin(time * 3) * 4;
        g.fillStyle = hot || held ? "#ffd44d" : "#f4b41e"; g.strokeStyle = "#5c3d00"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 17, 0, 6.283); g.fill(); g.stroke();
        g.strokeStyle = "#3b2700"; g.lineWidth = 2.8; g.lineCap = "round"; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x + d * 4, y); g.lineTo(x + d * 11, y); g.moveTo(x + d * 7, y - 4); g.lineTo(x + d * 11, y); g.lineTo(x + d * 7, y + 4); g.stroke(); g.strokeStyle = held ? "rgba(255,220,110,0)" : "rgba(255,220,110,.8)"; g.beginPath(); g.moveTo(x + d * (25 + p), y - 6); g.lineTo(x + d * (31 + p), y); g.lineTo(x + d * (25 + p), y + 6); g.stroke(); g.strokeStyle = "#3b2700"; }
        g.lineCap = "butt";
    }
    /** Alət rəfindəki kiçik şəkil; (x, y) — mərkəz. */
    function icon(g, kind, x, y) {
        if (kind === "floor") { g.save(); g.translate(x, y + 14); g.scale(0.34, 0.5); g.translate(-DX / 2, 0); wall(g, 0, 0, 0, -48, 1, 0, 0); for (const u of [-HALF, 0, HALF]) column(g, u * 0.96, 0, u * 0.96, -46, 13, false, 0); slab(g, 0, -54, true); slab(g, 0, 0, false); g.restore(); }
        else if (kind === "brace") brace(g, x - 38, y + 18, x - 38, y - 27, 76);
        else if (kind === "damper") damper(g, x - 38, y + 16, x - 38, y - 27, 76);
        else if (kind === "tmd") { g.save(); g.translate(x, y + 17); g.scale(0.62, 0.8); tmd(g, 0, 0, 0, 3); g.restore(); }
        else { g.save(); g.translate(x, y - TOP + 13); isolatorIcon(g); g.restore(); }
    }
    function isolatorIcon(g) { for (let k = 0; k < 7; k++) { g.fillStyle = k % 2 ? "#aab4bd" : "#20262b"; g.fillRect(-24, TOP - 4 - k * 3.6, 48, 3.8); } g.fillStyle = "#6b7782"; g.fillRect(-32, TOP, 64, 4); g.fillRect(-32, TOP - 30, 64, 5); }
    return {hall, table, building, handle, icon, metal, STEEL, YELLOW};
}
export const canGrow = cfg => cfg.floors < FLOORS[1];
