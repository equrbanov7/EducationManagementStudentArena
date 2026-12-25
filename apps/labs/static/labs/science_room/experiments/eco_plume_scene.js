// Bacadan çıxan tüstü · səhnə: səma və şəhər (hər hava üçün bir dəfə çəkilir), hesablanmış şleyf sahəsi, xəritə, yer kəsiyi.
import * as M from "./eco_plume_model.js";

export const GY = 486, X0 = 92, PXM = 1080 / M.XMAX, PZM = 0.74;
export const X = m => X0 + m * PXM, Z = z => GY - z * PZM;
export const toM = x => (x - X0) / PXM, toZ = y => (GY - y) / PZM;
export const STRIP = {x: 92, y: 548, w: 1080, h: 140};
const MAP = {x: 812, y: 92, w: 372, h: 128, ym: 1200};
const SKY = {
    strong: ["#3f8fd2", "#8cc4ea", "#dcedf5", "#7da65f", "#56813f"], slight: ["#6f9fc4", "#b3cfe0", "#f2e6cf", "#8aa066", "#617c46"],
    overcast: ["#74828f", "#9ba7b1", "#c6cdd2", "#7c8f6d", "#586a4d"], night: ["#0a1430", "#182b52", "#3a5275", "#24382f", "#162720"],
};

export function createScene(kit, W, H) {
    const {draw, fx} = kit, layers = {};
    const field = document.createElement("canvas"); field.width = 270; field.height = 164;
    const map = document.createElement("canvas"); map.width = 186; map.height = 64;
    const ball = (r, q, b) => { const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = 64; const f = g.createRadialGradient(32, 32, 2, 32, 32, 32); f.addColorStop(0, `rgba(${r},${q},${b},.55)`); f.addColorStop(0.5, `rgba(${r},${q},${b},.22)`); f.addColorStop(1, `rgba(${r},${q},${b},0)`); g.fillStyle = f; g.fillRect(0, 0, 64, 64); return c; };
    const dayPuff = ball(92, 84, 80), nightPuff = ball(168, 170, 182);

    function hills(g, rnd, base, amp, color) {
        g.fillStyle = color; g.beginPath(); g.moveTo(0, GY);
        const a = rnd() * 6, b = rnd() * 6;
        for (let x = 0; x <= W; x += 8) g.lineTo(x, base - amp * (0.5 + 0.3 * Math.sin(x / 150 + a) + 0.2 * Math.sin(x / 57 + b)));
        g.lineTo(W, GY); g.closePath(); g.fill();
    }
    function layer(sky) {
        if (layers[sky]) return layers[sky];
        const c = document.createElement("canvas"); c.width = W * 1.5; c.height = H * 1.5;
        const g = c.getContext("2d"), rnd = M.seeded(31), p = SKY[sky], night = sky === "night"; g.scale(1.5, 1.5);
        const s = g.createLinearGradient(0, 0, 0, GY); s.addColorStop(0, p[0]); s.addColorStop(0.6, p[1]); s.addColorStop(1, p[2]); g.fillStyle = s; g.fillRect(0, 0, W, GY);
        const orb = (x, y, r, col, glow) => { const q = g.createRadialGradient(x, y, r * 0.8, x, y, r * 6); q.addColorStop(0, glow); q.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = q; g.fillRect(x - r * 6, y - r * 6, r * 12, r * 12); g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); };
        if (sky === "strong") orb(610, 118, 30, "#fff6d2", "rgba(255,240,180,.75)");
        if (sky === "slight") orb(640, 300, 26, "#fff0c8", "rgba(255,222,160,.6)");
        if (night) { for (let i = 0; i < 170; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.7})`; g.beginPath(); g.arc(rnd() * W, rnd() * 360, 0.5 + rnd(), 0, 6.283); g.fill(); } orb(640, 130, 20, "#f7efd8", "rgba(240,232,205,.35)"); }
        const cloud = (x, y, k, a) => { for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.ellipse(x + (i - 4) * 17 * k, y - Math.sin(i / 8 * 3.14) * 16 * k * (0.6 + rnd() * 0.6), 28 * k, 14 * k, 0, 0, 6.283); g.fill(); } };
        if (sky === "strong") { cloud(300, 90, 1, 0.3); cloud(470, 190, 0.7, 0.24); }
        if (sky === "slight") for (let i = 0; i < 6; i++) cloud(120 + i * 200, 80 + rnd() * 90, 1.1, 0.16);
        if (sky === "overcast") for (let i = 0; i < 34; i++) { const q = Math.round(rnd() * 60); g.fillStyle = `rgba(${95 + q},${104 + q},${114 + q},.2)`; g.beginPath(); g.ellipse(rnd() * W, rnd() * 110, 130 + rnd() * 90, 26 + rnd() * 22, 0, 0, 6.283); g.fill(); }
        hills(g, rnd, GY - 40, 105, fx.mix(p[2], p[4], 0.35)); hills(g, rnd, GY - 14, 66, fx.mix(p[2], p[4], 0.65));
        const gr = g.createLinearGradient(0, GY - 6, 0, GY + 36); gr.addColorStop(0, p[3]); gr.addColorStop(1, p[4]); g.fillStyle = gr; g.fillRect(0, GY - 6, W, 44);
        for (let i = 0; i < 110; i++) {                                 // meşə və bağlar
            const m = rnd() * M.XMAX; if (m < 420 || (m > M.CITY[0] - 80 && m < M.CITY[1] + 80 && rnd() > 0.12)) continue;
            const x = X(m), h = 9 + rnd() * 13; g.fillStyle = fx.mix(p[4], night ? "#0c1a15" : "#2f5a2c", rnd() * 0.8); g.beginPath(); g.moveTo(x - h * 0.36, GY); g.lineTo(x, GY - h); g.lineTo(x + h * 0.36, GY); g.fill();
        }
        for (let row = 0; row < 2; row++) for (let x = X(M.CITY[0]); x < X(M.CITY[1]) - 16;) {   // şəhər
            const w = 13 + rnd() * 21, mid = 1 - Math.abs((x - X(3500)) / (X(2000) - X(0))), h = (row ? 14 : 26) + rnd() * (row ? 22 : 46) + Math.max(0, mid) * (row ? 8 : 40) * rnd();
            const tone = night ? fx.mix("#1a2740", "#2c3d5c", rnd()) : fx.mix(row ? "#e2d3bb" : "#b9c0c6", row ? "#b99b78" : "#8b98a4", rnd());
            const bg = g.createLinearGradient(x, 0, x + w, 0); bg.addColorStop(0, tone); bg.addColorStop(1, fx.mix(tone, "#1b2430", 0.28)); g.fillStyle = bg; g.fillRect(x, GY - h, w, h);
            g.fillStyle = fx.mix(tone, "#ffffff", 0.3); g.fillRect(x, GY - h, w, 2);
            for (let y = GY - h + 6; y < GY - 6; y += 8) for (let q = 3; q < w - 4; q += 6) { const on = rnd(); g.fillStyle = night ? (on > 0.5 ? "rgba(255,214,140,.9)" : "rgba(10,16,30,.6)") : on > 0.3 ? "rgba(50,72,92,.6)" : "rgba(240,248,255,.65)"; g.fillRect(x + q, y, 3, 4); }
            x += w + (row ? 5 + rnd() * 8 : 1);
        }
        g.fillStyle = night ? "#2a3038" : "#5a626a"; g.fillRect(0, GY + 2, W, 17); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.6; g.setLineDash([16, 14]); g.beginPath(); g.moveTo(0, GY + 11); g.lineTo(W, GY + 11); g.stroke(); g.setLineDash([]);
        const soil = g.createLinearGradient(0, GY + 19, 0, H); soil.addColorStop(0, "#4d3b2c"); soil.addColorStop(0.2, "#2f261f"); soil.addColorStop(1, "#1d1916"); g.fillStyle = soil; g.fillRect(0, GY + 19, W, H - GY - 19);
        for (let i = 0; i < 130; i++) { g.fillStyle = `rgba(${190 + rnd() * 40},${150 + rnd() * 40},110,${0.05 + rnd() * 0.13})`; g.beginPath(); g.ellipse(rnd() * W, GY + 26 + rnd() * 206, 2 + rnd() * 6, 1.5 + rnd() * 3, rnd() * 3, 0, 6.283); g.fill(); }
        return layers[sky] = c;
    }

    /** Sahəni yenidən hesabla: yandan görünüş (y = 0) və yerə yaxın xəritə. */
    function compute(c, night) {
        let g = field.getContext("2d"), im = g.createImageData(field.width, field.height), d = im.data, w = field.width, h = field.height;
        for (let i = 0; i < w; i++) { const x = (i + 0.5) / w * toM(W); for (let j = 0; j < h; j++) {
            const v = M.conc(c, x, 0, toZ((j + 0.5) / h * GY)); if (v < 60) continue;
            const a = Math.min(1, Math.log10(v / 60) / 2.9), k = (j * w + i) * 4; const lift = night ? 88 : 0; d[k] = 92 - 34 * a + lift; d[k + 1] = 80 - 36 * a + lift; d[k + 2] = 74 - 34 * a + lift * 1.2; d[k + 3] = (night ? 170 : 235) * Math.pow(a, 1.15);
        } }
        g.putImageData(im, 0, 0);
        g = map.getContext("2d"); w = map.width; h = map.height; im = g.createImageData(w, h); d = im.data;
        for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) {
            const v = M.conc(c, (i + 0.5) / w * M.XMAX, ((j + 0.5) / h - 0.5) * 2 * MAP.ym, 0), k = (j * w + i) * 4; if (v < 40) continue;
            const over = v > M.LIMIT; d[k] = over ? 214 : 240; d[k + 1] = over ? Math.max(30, 90 - v / 40) : 190 - v / 8; d[k + 2] = over ? 40 : 70; d[k + 3] = over ? 225 : 70 + v / 4;
        }
        g.putImageData(im, 0, 0);
    }
    function background(g, sky) { g.drawImage(layer(sky), 0, 0, W, H); }
    function plume(g) { g.save(); g.beginPath(); g.rect(X0 - 4, 0, W, GY); g.clip(); g.imageSmoothingEnabled = true; g.drawImage(field, X0, 0, W - X0, GY); g.restore(); }

    // hərəkət edən tüstü topaları: Qauss payına uyğun yerləşir
    const FAR = M.XMAX * 1.08, rnd = M.seeded(7), puffs = Array.from({length: 90}, (_, i) => ({x: i / 90 * FAR, q: 0, r: rnd() * 6}));
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283 * rnd());
    for (const p of puffs) p.q = fx.clamp(gauss(), -2, 2);
    function smoke(g, dt, c, night) {
        const puff = night ? nightPuff : dayPuff, amount = c.Q / M.SRC.Q;
        g.save(); g.beginPath(); g.rect(0, 0, W, GY); g.clip();
        puffs.forEach((p, i) => {
            p.x += c.us * 55 * dt; if (p.x > FAR) { p.x -= FAR; p.q = fx.clamp(gauss(), -2, 2); }
            if (i / puffs.length > 0.25 + 0.75 * amount) return;
            const s = M.sigmaZ(c.cls, p.x); let z = M.axisAt(c, p.x) + p.q * s; z = Math.abs(z);
            if (c.lid) { if (M.pierces(c)) z = Math.max(z, 2 * c.lid - z); else for (let n = 0; n < 6 && (z > c.lid || z < 0); n++) z = Math.abs(z > c.lid ? 2 * c.lid - z : z); }
            const r = 9 + Math.min(62, s * PZM * 0.7); g.globalAlpha = Math.min(0.85, 0.2 + 26 / r) * (1 - p.x / FAR * 0.55); g.drawImage(puff, X(p.x) - r, Z(z) - r, r * 2, r * 2);
        });
        g.restore();
    }
    function stack(g, h, night, t) {
        const top = Z(h), w = 15; draw.shadow(g, X0 - 18, GY + 1, 120, 0.4);
        const wall = g.createLinearGradient(8, 0, 78, 0); wall.addColorStop(0, "#8a5a45"); wall.addColorStop(1, "#6a4133"); g.fillStyle = wall; g.fillRect(6, GY - 44, 72, 44);
        g.fillStyle = "#4b2d23"; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(6 + i * 24, GY - 44); g.lineTo(6 + i * 24, GY - 58); g.lineTo(30 + i * 24, GY - 44); g.fill(); }
        g.fillStyle = night ? "#ffcf7a" : "#d6e6ee"; for (let i = 0; i < 4; i++) g.fillRect(13 + i * 17, GY - 31, 9, 13);
        const c = g.createLinearGradient(X0 - w, 0, X0 + w, 0); c.addColorStop(0, "#f0eeea"); c.addColorStop(0.45, "#cfccc6"); c.addColorStop(1, "#7f7d7a"); g.fillStyle = c;
        const shape = (y0, y1) => { const ww = y => 8 + 8 * (y - top) / Math.max(1, GY - top); g.beginPath(); g.moveTo(X0 - ww(y0), y0); g.lineTo(X0 + ww(y0), y0); g.lineTo(X0 + ww(y1), y1); g.lineTo(X0 - ww(y1), y1); g.closePath(); g.fill(); };
        shape(top, GY); g.fillStyle = "rgba(200,62,44,.92)"; for (let y = top + 3, i = 0; y < GY - 22 && i < 3; y += 24, i++) shape(y, y + 11);
        g.fillStyle = "#3a3734"; g.beginPath(); g.ellipse(X0, top, 8, 2.8, 0, 0, 6.283); g.fill();
        if (Math.sin(t * 3) > 0) { g.fillStyle = "#ff4a36"; g.beginPath(); g.arc(X0 - 9, top + 2, 2.6, 0, 6.283); g.fill(); }
    }
    function van(g, x, hot, over) {
        draw.shadow(g, x, GY + 19, 66, 0.5); g.save(); g.translate(x, GY + 16); if (hot) g.scale(1.1, 1.1);
        const b = g.createLinearGradient(0, -28, 0, 0); b.addColorStop(0, "#ffffff"); b.addColorStop(1, "#c6d0d8"); g.fillStyle = b; draw.roundRect(g, -25, -25, 50, 21, 5); g.fill();
        g.fillStyle = "#2c4a60"; g.fillRect(11, -22, 10, 8); g.fillStyle = over ? "#d64a34" : "#2f9a68"; g.fillRect(-25, -12, 50, 4);
        g.strokeStyle = "#5c6b78"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(-10, -25); g.lineTo(-10, -42); g.stroke(); g.fillStyle = over ? "#ff6a50" : "#5fd39a"; g.beginPath(); g.arc(-10, -43, 5, 0, 6.283); g.fill();
        for (const q of [-14, 14]) { g.fillStyle = "#1a2026"; g.beginPath(); g.arc(q, -3, 6, 0, 6.283); g.fill(); g.fillStyle = "#93a0ab"; g.beginPath(); g.arc(q, -3, 2.4, 0, 6.283); g.fill(); }
        g.restore();
    }
    function topMap(g, vx, k) {
        const {x, y, w, h} = MAP; g.fillStyle = "rgba(14,22,30,.9)"; draw.roundRect(g, x - 6, y - 6, w + 12, h + 12, 12); g.fill();
        g.save(); draw.roundRect(g, x, y, w, h, 8); g.clip(); g.fillStyle = "#7f9a6a"; g.fillRect(x, y, w, h);
        const a = x + M.CITY[0] / M.XMAX * w, b = x + M.CITY[1] / M.XMAX * w; g.fillStyle = "#c9c4b8"; draw.roundRect(g, a, y + 16, b - a, h - 32, 14); g.fill();
        g.strokeStyle = "#a39d8f"; g.lineWidth = 1.5; g.beginPath(); for (let q = a + 14; q < b; q += 15) { g.moveTo(q, y + 16); g.lineTo(q, y + h - 16); } for (let q = y + 28; q < y + h - 16; q += 14) { g.moveTo(a, q); g.lineTo(b, q); } g.stroke();
        g.drawImage(map, x, y, w, h);
        g.fillStyle = "#c83e2c"; g.beginPath(); g.arc(x + 4, y + h / 2, 5, 0, 6.283); g.fill(); const px = x + vx / M.XMAX * w; g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.fillStyle = "#1c5f8c"; g.beginPath(); g.arc(px, y + h / 2, 6, 0, 6.283); g.fill(); g.stroke();
        g.restore(); draw.tag(g, k > 1 ? "Xəritə" : "Yuxarıdan: yer səviyyəsində SO₂", x + w / 2, y + h - 12 - 4 * (k - 1), {size: 14 * k, bg: "rgba(14,22,30,.82)", color: "#fff", border: "rgba(255,255,255,.2)"});
    }
    /** Yer kəsiyində ölçülmüş profil. trail: Map(sütun → qatılıq) */
    function strip(g, trail, vx, max, k) {
        const {x, y, w, h} = STRIP, Y = v => y + h - Math.min(1, v / max) * h, bin = w / 270;
        g.fillStyle = "rgba(10,12,14,.55)"; draw.roundRect(g, x - 74, y - 12, w + 90, h + 34, 12); g.fill();
        g.fillStyle = "rgba(255,214,120,.1)"; g.fillRect(X(M.CITY[0]), y, X(M.CITY[1]) - X(M.CITY[0]), h);
        g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = 1; g.beginPath(); for (let i = 1; i <= 8; i++) { g.moveTo(X(i * 1000), y); g.lineTo(X(i * 1000), y + h); } g.stroke();
        for (const [i, v] of trail) { const over = v > M.LIMIT; g.fillStyle = over ? "#e8593f" : "#f0b64c"; g.fillRect(x + i * bin, Y(v), bin + 0.4, y + h - Y(v)); }
        g.strokeStyle = "#ff8f7c"; g.lineWidth = 2; g.setLineDash([9, 6]); g.beginPath(); g.moveTo(x, Y(M.LIMIT)); g.lineTo(x + w, Y(M.LIMIT)); g.stroke(); g.setLineDash([]);
        g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x + w, y + h); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.75)"; g.setLineDash([3, 5]); g.beginPath(); g.moveTo(X(vx), GY + 22); g.lineTo(X(vx), y + h); g.stroke(); g.setLineDash([]);
        const text = (t, tx, ty, c, al = "center", s = 14) => { g.font = draw.font(s * k, 700); g.textAlign = al; g.fillStyle = c; g.fillText(t, tx, ty); };
        for (let i = k > 1 ? 2 : 1; i <= (k > 1 ? 6 : 8); i += k > 1 ? 2 : 1) text(i === 8 ? "8 km" : k > 1 ? `${i} km` : i, X(i * 1000) - (i === 8 ? 12 : 0), y + h + 17 + (k > 1 ? 6 : 0), "#d8d2c8");
        text(String(max), x - 8, y + 12 * k, "#d8d2c8", "right"); text("0", x - 8, y + h, "#d8d2c8", "right"); if (max < 2600 && k === 1) text("hədd 500", x + w - 6, Y(500) - 6, "#ffb3a4", "right");
        if (!trail.size) text("Maşını yol boyu sürün: qatılıq burada yazılacaq", x + w / 2, y + 76, "#f3e4c4", "center", 18);
    }
    return {background, compute, plume, smoke, stack, van, topMap, strip};
}
