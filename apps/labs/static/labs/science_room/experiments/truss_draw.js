// Körpü — çubuqlar, düyünlər, dayaqlar, yol, yük maşını, yuxarı lövhələr və alət zolağı.
import {MATS} from "./truss_model.js";
import {PX, joint} from "./truss_scene.js";

const LOOK = {
    timber: {w: 11, base: "#a9764a", dark: "#5f3d22", light: "#d8a878"},
    steel: {w: 8.5, base: "#8796a5", dark: "#39444f", light: "#dbe4ec"},
    cable: {w: 3.6, base: "#5b6470", dark: "#262c33", light: "#aab4bf"},
};
const PULL = "#1668d8", PUSH = "#d92b1c";

export function createDraw(kit) {
    const {draw, fx} = kit;

    /** Çubuq a→b. o: {mat, r (yüklənmə payı), N, bow (əyilmə, px), hot, sel, fade} */
    function member(g, a, b, o) {
        const k = LOOK[o.mat], r = fx.clamp(o.r || 0, 0, 1), dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
        const cx = (a.x + b.x) / 2 - dy / L * 2 * (o.bow || 0), cy = (a.y + b.y) / 2 + dx / L * 2 * (o.bow || 0);
        const line = (w, color) => { g.lineWidth = w; g.strokeStyle = color; g.beginPath(); g.moveTo(a.x, a.y); if (o.bow) g.quadraticCurveTo(cx, cy, b.x, b.y); else g.lineTo(b.x, b.y); g.stroke(); };
        g.lineCap = "round";
        if (o.hot || o.sel) line(k.w + 9, o.sel ? "rgba(255,214,74,.95)" : "rgba(255,255,255,.85)");
        const tint = r > 0.03 ? fx.mix(k.base, o.N >= 0 ? PULL : PUSH, Math.min(1, 0.18 + r * 0.95)) : k.base;
        line(k.w + 2.4, k.dark); line(k.w, tint);
        if (o.mat === "cable") { g.setLineDash([4, 5]); line(1.4, k.light); g.setLineDash([]); return; }
        const ox = -dy / L * k.w * 0.24, oy = dx / L * k.w * 0.24, s = oy > 0 ? -1 : 1;
        g.save(); g.translate(ox * s, oy * s); g.globalAlpha *= 0.65; line(1.8, k.light); g.restore();
        if (o.mat === "timber" && !o.bow) {
            g.strokeStyle = "rgba(70,42,20,.4)"; g.lineWidth = 1;
            g.beginPath();
            for (let t = 0.16; t < 0.9; t += 0.2) { g.moveTo(a.x + dx * t, a.y + dy * t); g.lineTo(a.x + dx * (t + 0.09), a.y + dy * (t + 0.09)); }
            g.stroke();
        }
    }
    function plate(g, p, o = {}) {
        const R = o.hot ? 11 : 8;
        g.fillStyle = o.bad ? "#e23d28" : "#2f3b47"; g.beginPath(); g.arc(p.x, p.y, R, 0, 6.283); g.fill();
        g.fillStyle = o.hot ? "#ffd64a" : "#c6d0da"; g.beginPath(); g.arc(p.x, p.y, R - 3, 0, 6.283); g.fill();
        g.fillStyle = "#4a5866"; g.beginPath(); g.arc(p.x, p.y, 2.2, 0, 6.283); g.fill();
    }
    function support(g, s, used) {
        const p = joint(s.c, s.r);
        if (s.kind === "rock") {
            const d = s.c === 0 ? -1 : 1;
            g.globalAlpha = used ? 1 : 0.62;
            g.fillStyle = "#56616c"; draw.roundRect(g, p.x + (d < 0 ? -20 : 4), p.y - 19, 16, 38, 3); g.fill();
            g.fillStyle = "#cfd8df"; for (const k of [-11, 11]) { g.beginPath(); g.arc(p.x + d * 12, p.y + k, 3, 0, 6.283); g.fill(); }
            g.globalAlpha = 1;
            return;
        }
        g.fillStyle = "#4d5965"; g.strokeStyle = "#232b33"; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(p.x, p.y + 4); g.lineTo(p.x - 13, p.y + 21); g.lineTo(p.x + 13, p.y + 21); g.closePath(); g.fill(); g.stroke();
        if (s.kind === "roller") { g.fillStyle = "#dfe6ec"; for (const k of [-8, 0, 8]) { g.beginPath(); g.arc(p.x + k, p.y + 25, 3.8, 0, 6.283); g.fill(); g.stroke(); } } else { g.fillStyle = "#232b33"; g.fillRect(p.x - 17, p.y + 21, 34, 5); }
    }
    /** Yolun taxta döşəməsi və məhəccəri (çubuğun üstündə). */
    function deck(g, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, n = Math.max(2, Math.round(Math.hypot(dx, dy) / 15));
        g.strokeStyle = "#dfe4e8"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(a.x, a.y - 29); g.lineTo(b.x, b.y - 29);
        for (let i = 0; i <= n; i += 2) { const x = a.x + dx * i / n, y = a.y + dy * i / n; g.moveTo(x, y - 29); g.lineTo(x, y - 10); }
        g.stroke();
        g.lineCap = "butt"; g.lineWidth = 7; g.strokeStyle = "#4a3a2b"; g.beginPath(); g.moveTo(a.x, a.y - 7.5); g.lineTo(b.x, b.y - 7.5); g.stroke();
        g.lineWidth = 4.6; g.strokeStyle = "#b9915f"; g.setLineDash([12.5, 2]); g.beginPath(); g.moveTo(a.x, a.y - 8.5); g.lineTo(b.x, b.y - 8.5); g.stroke(); g.setLineDash([]);
    }

    /** Özüboşaldan. (x, y) — ön təkərin mərkəzi, ang — meyl, spin — təkər bucağı. */
    function truck(g, x, y, ang, mass, spin, hot) {
        g.save(); g.translate(x, y); g.rotate(ang);
        const m = PX, load = mass / 60000;
        g.fillStyle = "#2a323b"; g.fillRect(-6.1 * m, -20, 7.3 * m, 9);
        // daş yükü
        const seeds = [[-5.3, 0.5], [-4.5, 0.75], [-3.7, 0.85], [-2.9, 0.7], [-2.2, 0.45], [-4.9, 0.2], [-3.3, 0.3], [-2.5, 0.15], [-4.1, 0.35]];
        g.fillStyle = "#7d7568";
        for (const [i, [sx0, h]] of seeds.entries()) {
            const r = 15 + (i * 7 % 6), top = -62 - load * h * 44;
            g.fillStyle = ["#8c8373", "#766d5f", "#9a9080"][i % 3];
            g.beginPath(); for (let k = 0; k < 7; k++) { const q = k / 7 * 6.283 + i, rr = r * (0.82 + 0.2 * Math.sin(k * 2.7 + i)); g.lineTo(sx0 * m + 6 + Math.cos(q) * rr, top + 16 + Math.sin(q) * rr); } g.closePath(); g.fill();
            g.strokeStyle = "rgba(40,34,26,.3)"; g.lineWidth = 1; g.stroke();
        }
        const body = g.createLinearGradient(0, -66, 0, -22);
        body.addColorStop(0, "#ffb52e"); body.addColorStop(1, "#d97a06");
        g.fillStyle = body; g.beginPath(); g.moveTo(-6.4 * m, -64); g.lineTo(-1.35 * m, -64); g.lineTo(-1.5 * m, -22); g.lineTo(-5.9 * m, -22); g.closePath(); g.fill();
        g.strokeStyle = "#8c4c02"; g.lineWidth = 1.5; g.stroke();
        g.strokeStyle = "rgba(110,58,0,.4)"; g.lineWidth = 3; g.beginPath(); for (const k of [-5.3, -2.2]) { g.moveTo(k * m, -61); g.lineTo(k * m, -25); } g.stroke();
        // kabina
        const cab = g.createLinearGradient(-1.2 * m, 0, 1.35 * m, 0);
        cab.addColorStop(0, "#f4f6f8"); cab.addColorStop(1, "#c9d1d9");
        g.fillStyle = cab; g.beginPath(); g.moveTo(-1.2 * m, -20); g.lineTo(-1.2 * m, -76); g.quadraticCurveTo(-1.15 * m, -82, -0.9 * m, -82); g.lineTo(0.7 * m, -82); g.quadraticCurveTo(1.0 * m, -80, 1.1 * m, -66); g.lineTo(1.3 * m, -42); g.lineTo(1.35 * m, -14); g.lineTo(-1.2 * m, -14); g.closePath(); g.fill();
        g.strokeStyle = "#7f8b97"; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = "#48667c"; g.beginPath(); g.moveTo(-0.55 * m, -74); g.lineTo(0.62 * m, -74); g.lineTo(0.95 * m, -48); g.lineTo(-0.55 * m, -48); g.closePath(); g.fill();
        g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(-0.2 * m, -74); g.lineTo(0.15 * m, -74); g.lineTo(0.35 * m, -48); g.lineTo(0, -48); g.closePath(); g.fill();
        g.fillStyle = "#ffe9a8"; g.fillRect(1.14 * m, -36, 6, 9);
        for (const w of [0, -3.4, -4.7]) {
            g.save(); g.translate(w * m, 0); g.rotate(spin);
            g.fillStyle = "#1c2126"; g.beginPath(); g.arc(0, 0, 15, 0, 6.283); g.fill();
            g.fillStyle = "#aab4be"; g.beginPath(); g.arc(0, 0, 7.5, 0, 6.283); g.fill();
            g.fillStyle = "#4a545e"; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(Math.cos(k * 1.2566) * 4.6, Math.sin(k * 1.2566) * 4.6, 1.2, 0, 6.283); g.fill(); }
            g.restore();
        }
        draw.tag(g, `${Math.round(mass / 1000)} t`, -3.7 * m, -42, {size: 17, bg: "#fff7e2", color: "#5a3200", border: "#8c4c02"});
        g.restore();
        if (hot) { g.strokeStyle = "rgba(255,214,74,.95)"; g.lineWidth = 3; draw.roundRect(g, x - 6.6 * m, y - 118, 8.2 * m, 136, 14); g.stroke(); }
    }

    function card(g, x, y, w, h) {
        g.fillStyle = "rgba(20,32,44,.82)"; draw.roundRect(g, x, y, w, h, 12); g.fill();
        g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = 1; g.stroke();
    }
    function line(g, x, y, label, value, w, color = "#ffffff") {
        g.font = draw.font(13, 600); g.textAlign = "left"; g.fillStyle = "#c4d2de"; g.fillText(label, x, y);
        g.font = draw.font(15, 800); g.textAlign = "right"; g.fillStyle = color; g.fillText(value, x + w, y);
    }
    function hud(g, W, o) {
        card(g, 14, 14, 212, 88);
        line(g, 28, 40, "Qiymət", `${Math.round(o.cost).toLocaleString("en-US").replace(/,/g, " ")} ₼`, 184);
        line(g, 28, 64, "Körpünün kütləsi", `${kit.fmt(o.mass / 1000, 2)} t`, 184);
        line(g, 28, 88, "Çubuq / düyün", `${o.count} / ${o.joints}`, 184);
        const x = W - 226;
        card(g, x, 14, 212, 88);
        const bar = g.createLinearGradient(x + 14, 0, x + 198, 0);
        bar.addColorStop(0, PUSH); bar.addColorStop(0.5, "#8796a5"); bar.addColorStop(1, PULL);
        g.fillStyle = bar; draw.roundRect(g, x + 14, 26, 184, 9, 5); g.fill();
        g.font = draw.font(13, 700); g.fillStyle = "#ffb3aa"; g.textAlign = "left"; g.fillText("sıxılma", x + 14, 53);
        g.fillStyle = "#a9cfff"; g.textAlign = "right"; g.fillText("dartılma", x + 198, 53);
        const n = o.safety, txt = n == null ? "—" : n > 99 ? "> 99" : kit.fmt(n, 2);
        g.font = draw.font(13, 600); g.textAlign = "left"; g.fillStyle = "#c4d2de"; g.fillText("Ehtiyat əmsalı", x + 14, 86);
        g.font = draw.font(20, 800); g.textAlign = "right"; g.fillStyle = n == null ? "#ffffff" : n < 1 ? "#ff8e80" : n < 2 ? "#ffd873" : "#8ff0b4"; g.fillText(txt, x + 198, 88);
    }
    function toolButton(g, b, on, hover, off) {
        g.globalAlpha = off ? 0.5 : 1;
        g.fillStyle = b.go ? (hover ? "#1fa35a" : "#168a49") : on ? "#ffffff" : hover ? "rgba(74,98,120,.96)" : "rgba(28,42,56,.9)";
        draw.roundRect(g, b.x, b.y, b.w, b.h, 10); g.fill();
        g.strokeStyle = on ? "#ffd64a" : "rgba(255,255,255,.22)"; g.lineWidth = on ? 3 : 1; g.stroke();
        const cy = b.y + b.h / 2;
        g.fillStyle = on && !b.go ? "#14222e" : "#ffffff"; g.font = draw.font(15, 700); g.textAlign = "left"; g.textBaseline = "middle";
        g.fillText(b.label, b.x + (b.mat ? 40 : b.go ? 38 : 14), cy + 1); g.textBaseline = "alphabetic";
        if (b.mat) member(g, {x: b.x + 13, y: cy + 7}, {x: b.x + 30, y: cy - 7}, {mat: b.mat});
        if (b.go) { g.fillStyle = "#fff"; g.beginPath(); g.moveTo(b.x + 16, cy - 8); g.lineTo(b.x + 30, cy); g.lineTo(b.x + 16, cy + 8); g.closePath(); g.fill(); }
        g.globalAlpha = 1;
    }
    /** Seçilmiş çubuğun məlumat lövhəsi. */
    function info(g, W, p, rows, title) {
        const w = 226, h = 34 + rows.length * 21;
        const x = fx.clamp(p.x + 22, 8, W - w - 8), y = fx.clamp(p.y - h - 16, 108, 650 - h);
        g.fillStyle = "rgba(255,255,255,.96)"; draw.roundRect(g, x, y, w, h, 10); g.fill();
        g.strokeStyle = "rgba(20,32,44,.25)"; g.lineWidth = 1; g.stroke();
        g.font = draw.font(14, 800); g.fillStyle = "#14222e"; g.textAlign = "left"; g.fillText(title, x + 12, y + 22);
        rows.forEach(([a, b, c], i) => {
            g.font = draw.font(13, 600); g.textAlign = "left"; g.fillStyle = "#48586a"; g.fillText(a, x + 12, y + 44 + i * 21);
            g.font = draw.font(13, 800); g.textAlign = "right"; g.fillStyle = c || "#14222e"; g.fillText(b, x + w - 12, y + 44 + i * 21);
        });
    }
    return {member, plate, support, deck, truck, hud, toolButton, info, PULL, PUSH, label: id => MATS[id].label};
}
