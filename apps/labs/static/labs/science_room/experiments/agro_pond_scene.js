// «Balıq gölməçəsi» — səhnə: hovuzun kəsiyi. Gecə-gündüz səma, yosunla yaşıllaşan su, üzən (oksigen azalanda suyun
// üzünə qalxan) balıqlar, çarxlı aerator, su borusu, yem qurğusu və cihaz lövhəsi.
import {LIMIT, light, satDO} from "./agro_pond_model.js";

export const WATER = {x0: 60, x1: 1140, y: 268, bottom: 640}, AERATOR = {x: 880, y: 268}, FEEDER = {x: 430, y: 218}, INLET = {x: 96, y: 236};
const hash = n => { const s = Math.sin(n * 91.7 + 13.1) * 43758.5453; return s - Math.floor(s); };
const FISH_MAX = 46;

export function createScene(kit) {
    const {draw, fx, fmt} = kit;
    const text = (g, s, x, y, size = 14, col = "#f3f7fa", al = "left", wt = 700) => { g.font = draw.font(size, wt); g.fillStyle = col; g.textAlign = al; g.fillText(s, x, y); };
    const fish = Array.from({length: FISH_MAX}, (_, i) => ({x: 140 + hash(i) * 920, y: 330 + hash(i + 50) * 270, dir: hash(i + 9) > 0.5 ? 1 : -1, sp: 22 + 30 * hash(i + 20), ph: hash(i + 70) * 6.28, depth: 0.12 + 0.8 * hash(i + 33), hue: hash(i + 90)}));

    /** Balıqların hərəkəti (yalnız görüntü). o: {show (neçə balıq), gasp 0–1, feeding} */
    function swim(dt, o) {
        for (let i = 0; i < FISH_MAX; i++) {
            const f = fish[i]; if (i >= o.show) continue;
            const left = WATER.x0 + 70 + (WATER.bottom - f.y) * 0.02, right = WATER.x1 - 70;
            f.x += f.dir * f.sp * dt * (o.gasp > 0.3 ? 0.45 : 1); if (f.x < left) { f.x = left; f.dir = 1; } if (f.x > right) { f.x = right; f.dir = -1; }
            let ty = WATER.y + 40 + f.depth * (WATER.bottom - WATER.y - 90);
            if (o.gasp > 0 && hash(i + 5) < 0.35 + o.gasp * 0.65) ty = WATER.y + 12 + 8 * hash(i);
            else if (o.feeding && hash(i + 11) < 0.6) { ty = WATER.y + 34 + 40 * hash(i); if (Math.abs(f.x - FEEDER.x) > 150) f.dir = f.x < FEEDER.x ? 1 : -1; }
            f.y += (ty - f.y) * Math.min(1, dt * 0.9); f.ph += dt * (5 + f.sp * 0.08);
        }
    }
    const lerp3 = (a, b, c, u) => (u < 0.5 ? fx.mix(a, b, u * 2) : fx.mix(b, c, (u - 0.5) * 2));
    /** o: {hour (kəsr), day, alg, org} */
    function sky(g, o, t) {
        const L = light(o.hour), dusk = Math.max(0, 1 - Math.abs(L - 0.12) / 0.2) * (L > 0 ? 1 : 0);
        const top = lerp3("#0a1230", "#4d79b8", "#74b7ea", L), low = fx.mix(lerp3("#1b2a52", "#a9c6e6", "#dff0f4", L), "#f2a05a", 0.6 * dusk);
        const gr = g.createLinearGradient(0, 0, 0, WATER.y); gr.addColorStop(0, top); gr.addColorStop(1, low); g.fillStyle = gr; g.fillRect(0, 0, 1200, WATER.y + 4);
        if (L < 0.25) { g.fillStyle = "#ffffff"; for (let i = 0; i < 60; i++) { g.globalAlpha = (1 - L * 4) * (0.35 + 0.5 * Math.abs(Math.sin(t * 0.9 + i))); g.fillRect(hash(i) * 1200, hash(i + 40) * 200, 2, 2); } g.globalAlpha = 1; }
        const day = (o.hour - 6) / 12, night = ((o.hour + 6) % 24) / 12;
        if (day >= 0 && day <= 1) { const x = 110 + 980 * day, y = 226 - 190 * Math.sin(Math.PI * day), s = g.createRadialGradient(x, y, 5, x, y, 90); s.addColorStop(0, "rgba(255,247,205,1)"); s.addColorStop(0.22, "rgba(255,214,120,.75)"); s.addColorStop(1, "rgba(255,200,110,0)"); g.fillStyle = s; g.fillRect(x - 90, y - 90, 180, 180); }
        else if (night >= 0 && night <= 1) { const x = 110 + 980 * night, y = 226 - 170 * Math.sin(Math.PI * night); g.fillStyle = "#f4f1dc"; g.beginPath(); g.arc(x, y, 20, 0, 6.283); g.fill(); g.fillStyle = top; g.beginPath(); g.arc(x + 9, y - 5, 17, 0, 6.283); g.fill(); }
        g.fillStyle = fx.mix("#16302a", "#6f9f7c", L); g.beginPath(); g.moveTo(0, WATER.y); for (let x = 0; x <= 1200; x += 40) g.lineTo(x, 210 - 30 * Math.sin(x / 170) - 14 * Math.sin(x / 53 + 1)); g.lineTo(1200, WATER.y); g.fill();
        g.strokeStyle = fx.mix("#0f2a1c", "#3f7a3a", L); g.lineWidth = 3; g.lineCap = "round"; g.beginPath();
        for (let i = 0; i < 26; i++) { const side = i % 2 ? 1150 + hash(i) * 44 : 6 + hash(i) * 46, hgt = 34 + 44 * hash(i + 8), b = Math.sin(t * 1.3 + i) * 5; g.moveTo(side, WATER.y - 2); g.quadraticCurveTo(side + b * 0.4, WATER.y - hgt * 0.6, side + b, WATER.y - hgt); }
        g.stroke();
    }
    function pond(g, o, t) {
        const L = light(o.hour), a = Math.min(1, o.alg / 32), clear = fx.mix("#2f7fb5", "#4a9440", a), deep = fx.mix("#174a70", "#2a5a26", a);
        g.fillStyle = "#6b4f33"; g.fillRect(0, WATER.y - 6, 1200, 720 - WATER.y + 6);
        g.fillStyle = "#59a04a"; g.fillRect(0, WATER.y - 10, WATER.x0 + 6, 8); g.fillRect(WATER.x1 - 6, WATER.y - 10, 1200 - WATER.x1 + 6, 8);
        g.beginPath(); g.moveTo(WATER.x0, WATER.y); g.lineTo(WATER.x1, WATER.y); g.lineTo(WATER.x1 - 60, WATER.bottom); g.lineTo(WATER.x0 + 60, WATER.bottom); g.closePath();
        const w = g.createLinearGradient(0, WATER.y, 0, WATER.bottom); w.addColorStop(0, fx.mix(clear, "#0b1d33", 0.55 * (1 - L))); w.addColorStop(1, fx.mix(deep, "#050d18", 0.6 * (1 - L))); g.fillStyle = w; g.fill();
        g.save(); g.clip();
        if (L > 0.05) { g.fillStyle = `rgba(255,255,220,${0.07 * L})`; for (let i = 0; i < 6; i++) { const x = 160 + i * 170 + Math.sin(t * 0.4 + i) * 26; g.beginPath(); g.moveTo(x, WATER.y); g.lineTo(x + 50, WATER.y); g.lineTo(x + 10, WATER.bottom); g.lineTo(x - 60, WATER.bottom); g.fill(); } }
        g.fillStyle = fx.mix("#8a6f48", "#2d2418", Math.min(1, o.org / 70)); g.fillRect(0, WATER.bottom - 14, 1200, 20);        // çöküntü: üzvi maddə çoxaldıqca tündləşir
        g.strokeStyle = fx.mix("#2f7a3a", "#12331c", 1 - L); g.lineWidth = 3;
        for (let i = 0; i < 14; i++) { const x = 150 + i * 68 + hash(i) * 30, hgt = 26 + 40 * hash(i + 4) * (0.5 + a); g.beginPath(); g.moveTo(x, WATER.bottom - 10); g.quadraticCurveTo(x + Math.sin(t + i) * 9, WATER.bottom - hgt * 0.6, x + Math.sin(t * 1.2 + i) * 14, WATER.bottom - 10 - hgt); g.stroke(); }
        g.restore();
        g.strokeStyle = `rgba(255,255,255,${0.25 + 0.4 * L})`; g.lineWidth = 2; g.beginPath(); for (let x = WATER.x0; x <= WATER.x1; x += 12) { const y = WATER.y + Math.sin(x / 26 + t * 2) * 1.8; if (x === WATER.x0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke();
    }
    function oneFish(g, x, y, len, dir, ph, col, belly) {
        g.save(); g.translate(x, y); g.scale(dir, belly ? -1 : 1);
        const tail = Math.sin(ph) * len * 0.14;
        g.fillStyle = col; g.beginPath(); g.moveTo(len * 0.5, 0); g.quadraticCurveTo(len * 0.1, -len * 0.3, -len * 0.32, -len * 0.05); g.lineTo(-len * 0.56, -len * 0.2 + tail); g.lineTo(-len * 0.5, tail * 0.5); g.lineTo(-len * 0.56, len * 0.2 + tail); g.lineTo(-len * 0.32, len * 0.05); g.quadraticCurveTo(len * 0.1, len * 0.3, len * 0.5, 0); g.fill();
        g.fillStyle = "rgba(255,255,255,.28)"; g.beginPath(); g.ellipse(len * 0.05, len * 0.08, len * 0.26, len * 0.07, 0, 0, 6.283); g.fill();
        g.fillStyle = "#101820"; g.beginPath(); g.arc(len * 0.32, -len * 0.05, Math.max(1.4, len * 0.04), 0, 6.283); g.fill();
        g.restore();
    }
    /** o: {show, w (q), floaters (ölü balıq sayı ekranda), hour} */
    function school(g, o, t) {
        const len = 22 + 40 * Math.cbrt(Math.max(10, o.w) / 500), L = light(o.hour);
        for (let i = 0; i < Math.min(FISH_MAX, o.show); i++) { const f = fish[i]; oneFish(g, f.x, f.y + Math.sin(f.ph * 0.3) * 3, len * (0.85 + 0.3 * f.hue), f.dir, f.ph, fx.mix(fx.mix("#c98a3a", "#8c9aa6", f.hue), "#0c1a26", 0.45 * (1 - L)), false); }
        for (let i = 0; i < o.floaters; i++) oneFish(g, 180 + ((i * 83 + 40) % 820), WATER.y + 4 + Math.sin(t * 1.5 + i) * 2, len * 0.9, i % 2 ? 1 : -1, 0, "#d9d2c2", true);
    }
    function aerator(g, on, t) {
        const {x, y} = AERATOR, rot = on ? t * 9 : 0.4;
        g.fillStyle = "#e2a02e"; draw.roundRect(g, x - 78, y - 9, 44, 15, 6); g.fill(); draw.roundRect(g, x + 34, y - 9, 44, 15, 6); g.fill();
        g.fillStyle = "#3c4854"; g.fillRect(x - 40, y - 15, 80, 6); draw.roundRect(g, x - 14, y - 34, 28, 22, 4); g.fill();
        g.fillStyle = on ? "#7be08a" : "#7a8590"; g.beginPath(); g.arc(x, y - 23, 4, 0, 6.283); g.fill();
        g.strokeStyle = "#cfd8e0"; g.lineWidth = 4; g.lineCap = "round";
        for (const cx of [x - 24, x + 24]) for (let k = 0; k < 6; k++) { const a = rot + (k * Math.PI) / 3; g.beginPath(); g.moveTo(cx, y - 2); g.lineTo(cx + Math.cos(a) * 21, y - 2 + Math.sin(a) * 21); g.stroke(); }
    }
    function fittings(g, flow, feeding, t) {
        g.fillStyle = "#5c6b78"; g.fillRect(0, INLET.y - 7, INLET.x, 14); g.fillStyle = "#40505c"; g.fillRect(INLET.x - 6, INLET.y - 10, 10, 20);
        if (flow > 0) { g.strokeStyle = "rgba(190,230,255,.9)"; g.lineWidth = 3 + flow * 0.35; g.lineCap = "round"; g.beginPath(); g.moveTo(INLET.x + 4, INLET.y); g.quadraticCurveTo(INLET.x + 26, INLET.y + 4 + Math.sin(t * 12) * 1.5, INLET.x + 32, WATER.y); g.stroke(); }
        g.fillStyle = "#40505c"; g.fillRect(1108, WATER.y - 22, 9, 60); g.fillRect(1108, WATER.y - 22, 92, 9);
        const {x, y} = FEEDER; g.strokeStyle = "#3c4854"; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 30, WATER.y + 4); g.lineTo(x - 12, y + 26); g.moveTo(x + 30, WATER.y + 4); g.lineTo(x + 12, y + 26); g.stroke();
        g.fillStyle = "#d8dee4"; g.beginPath(); g.moveTo(x - 26, y - 26); g.lineTo(x + 26, y - 26); g.lineTo(x + 10, y + 26); g.lineTo(x - 10, y + 26); g.closePath(); g.fill(); g.fillStyle = feeding ? "#e0902e" : "#8b96a0"; g.fillRect(x - 26, y - 32, 52, 8);
    }
    /** Cihaz lövhəsi. o: {day, hour, DO, T, nh3, alg, on} */
    function hud(g, o) {
        const x = 16, y = 14, w = 338, h = 132, Cs = satDO(o.T), col = o.DO < LIMIT.doKill ? "#ff6a55" : o.DO < 4 ? "#ffc14d" : "#7be08a";
        g.fillStyle = "rgba(8,20,32,.82)"; draw.roundRect(g, x, y, w, h, 12); g.fill(); g.strokeStyle = "rgba(255,255,255,.18)"; g.lineWidth = 1.5; g.stroke();
        const hh = Math.floor(o.hour); text(g, `Gün ${o.day} · ${String(hh).padStart(2, "0")}:00`, x + 16, y + 28, 18, "#f3f7fa", "left", 800);
        text(g, light(o.hour + 0.5) > 0 ? "gündüz" : "gecə", x + w - 16, y + 28, 14, "#b9c8d6", "right", 600);
        text(g, "O₂", x + 16, y + 68, 16, "#b9c8d6"); text(g, `${fmt(o.DO, 1)} mq/l`, x + 52, y + 70, 28, col, "left", 800);
        const bx = x + 16, bw = w - 32, by = y + 82; g.fillStyle = "#22384c"; draw.roundRect(g, bx, by, bw, 12, 6); g.fill();
        g.fillStyle = col; draw.roundRect(g, bx, by, Math.max(6, bw * Math.min(1, o.DO / 16)), 12, 6); g.fill();
        g.fillStyle = "#ff6a55"; g.fillRect(bx + (bw * LIMIT.doKill) / 16, by - 3, 2, 18); g.fillStyle = "#e6eef5"; g.fillRect(bx + (bw * Cs) / 16, by - 3, 2, 18);
        text(g, `${fmt(o.T, 1)} °C`, x + 16, y + 120, 15, "#f3f7fa"); text(g, `NH₃ ${fmt(o.nh3, 3)}`, x + 104, y + 120, 15, o.nh3 > LIMIT.nh3 ? "#ffc14d" : "#f3f7fa");
        text(g, `doyma ${fmt(Cs, 1)}`, x + w - 16, y + 120, 14, "#b9c8d6", "right", 600);
    }
    return {swim, sky, pond, school, aerator, fittings, hud};
}
