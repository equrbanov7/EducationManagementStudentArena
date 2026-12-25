// «İnvestisiya portfeli» səhnəsi: dənizdəki yelkənli (dalğanın hündürlüyü — portfelin riski, göyərtədəki yüklər — paylar),
// göyərtə stolunda pay dairəsi, sağda dəniz xəritəsi: risk–gəlir müstəvisi və 10 illik yol.
import {ASSETS, MONTHS, RF, START} from "./portfolio_model.js";

export const PIE = {x: 166, y: 532, r: 122};
export const ROW = {x: 316, y: 372, h: 55, w: 276};
export const MAP = {L: 668, R: 1168, T: 122, B: 398};
export const FAN = {L: 668, R: 1168, T: 474, B: 668};
export const boundaryAngle = c => -Math.PI / 2 + c / 100 * Math.PI * 2;
const INK = "#4a3520";

export function createScene(kit) {
    const {draw, fx} = kit, {clamp, mix, rgba} = fx;
    const layer = (w, h) => { const c = document.createElement("canvas"); c.width = w * 2; c.height = h * 2; const g = c.getContext("2d"); if (g) g.scale(2, 2); return [c, g]; };
    const rnd = seed => { let a = seed; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; };

    // ── göyərtə və pergament (sabit fon) ───────────────────────────────
    const [base, bg] = layer(1200, 720);
    if (bg) {
        const g = bg, r = rnd(11);
        g.fillStyle = "#3a2717"; g.fillRect(0, 0, 1200, 720);
        for (let y = 326, k = 0; y < 720; y += 33, k++) {
            const c = mix("#8a5d36", "#6e4727", r()); g.fillStyle = c; g.fillRect(0, y, 1200, 32);
            g.fillStyle = "rgba(255,225,170,.10)"; g.fillRect(0, y, 1200, 1.5);
            for (let j = 0; j < 12; j++) { g.strokeStyle = `rgba(40,20,8,${0.08 + r() * 0.12})`; g.lineWidth = 1; const x = r() * 1100, yy = y + 4 + r() * 24; g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + 60, yy + r() * 4 - 2, x + 130, yy); g.stroke(); }
            const seam = (k % 2) * 170 + 120; for (let x = seam; x < 1200; x += 340) { g.fillStyle = "rgba(30,15,6,.5)"; g.fillRect(x, y, 2, 32); g.beginPath(); g.arc(x - 7, y + 16, 1.8, 0, 6.283); g.arc(x + 9, y + 16, 1.8, 0, 6.283); g.fill(); }
        }
        // məhəccər
        const rail = g.createLinearGradient(0, 318, 0, 342); rail.addColorStop(0, "#c08a50"); rail.addColorStop(1, "#6e4727"); g.fillStyle = rail; g.fillRect(0, 320, 612, 20); g.fillStyle = "rgba(255,235,190,.5)"; g.fillRect(0, 320, 612, 2);
        // sağ tərəf: xəritə taxtası
        const wood = g.createLinearGradient(612, 0, 1200, 0); wood.addColorStop(0, "#4b2f1a"); wood.addColorStop(1, "#38220f"); g.fillStyle = wood; g.fillRect(612, 0, 588, 720);
        g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(606, 0, 7, 720);
        g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.roundRect(628, 90, 556, 622, 4); g.fill();
        const par = g.createRadialGradient(900, 380, 80, 900, 380, 460); par.addColorStop(0, "#f6ead0"); par.addColorStop(1, "#dcc496"); g.fillStyle = par; g.beginPath(); g.roundRect(624, 84, 556, 622, 4); g.fill();
        for (let k = 0; k < 120; k++) { g.fillStyle = `rgba(130,90,40,${r() * 0.05})`; g.beginPath(); g.arc(624 + r() * 556, 84 + r() * 622, 4 + r() * 26, 0, 6.283); g.fill(); }
        g.strokeStyle = "rgba(110,75,35,.55)"; g.lineWidth = 1.4; g.strokeRect(632, 92, 540, 606);
        g.fillStyle = "#a63d2f"; for (const [x, y] of [[640, 100], [1164, 100], [640, 690], [1164, 690]]) { g.beginPath(); g.arc(x, y, 5, 0, 6.283); g.fill(); }
        // masanın üstündəki mis dairə
        g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(PIE.x + 5, PIE.y + 12, PIE.r + 24, PIE.r + 22, 0, 0, 6.283); g.fill();
        const brass = g.createLinearGradient(40, 400, 300, 660); brass.addColorStop(0, "#f2d38c"); brass.addColorStop(0.5, "#b07f35"); brass.addColorStop(1, "#6e4c1b"); g.fillStyle = brass; g.beginPath(); g.arc(PIE.x, PIE.y, PIE.r + 20, 0, 6.283); g.fill();
        g.strokeStyle = "rgba(60,35,10,.75)"; for (let k = 0; k < 100; k += 2) { const a = boundaryAngle(k), l = k % 10 ? 5 : 10; g.lineWidth = k % 10 ? 1 : 2; g.beginPath(); g.moveTo(PIE.x + Math.cos(a) * (PIE.r + 17), PIE.y + Math.sin(a) * (PIE.r + 17)); g.lineTo(PIE.x + Math.cos(a) * (PIE.r + 17 - l), PIE.y + Math.sin(a) * (PIE.r + 17 - l)); g.stroke(); }
    }

    // ── dəniz ───────────────────────────────────────────────────────
    let flash = 0;
    function sea(g, {sd, storm, t, w, dt}) {
        g.save(); g.beginPath(); g.rect(0, 0, 610, 321); g.clip();
        const sky = g.createLinearGradient(0, 0, 0, 240), s = storm;
        sky.addColorStop(0, mix("#5c9cc4", "#1b2433", s)); sky.addColorStop(0.65, mix("#c9dfe2", "#3b4a5c", s)); sky.addColorStop(1, mix("#f8dcae", "#56616c", s)); g.fillStyle = sky; g.fillRect(0, 0, 610, 321);
        g.fillStyle = `rgba(255,240,200,${0.9 - s * 0.9})`; g.beginPath(); g.arc(96, 112, 26, 0, 6.283); g.fill(); g.fillStyle = `rgba(255,235,190,${0.25 - s * 0.25})`; g.beginPath(); g.arc(96, 112, 46, 0, 6.283); g.fill();
        for (let k = 0; k < 5; k++) { const x = (k * 160 + t * (6 + s * 22)) % 780 - 100, y = 88 + (k % 3) * 26; g.fillStyle = mix("#ffffff", "#2a3341", s) + (s > 0.5 ? "" : ""); g.globalAlpha = 0.55 + s * 0.3; for (const [dx, dy, r] of [[0, 0, 22], [24, 5, 28], [52, 2, 20], [26, -10, 20]]) { g.beginPath(); g.ellipse(x + dx, y + dy, r * 1.3, r * 0.62, 0, 0, 6.283); g.fill(); } }
        g.globalAlpha = 1;
        // mayak
        g.fillStyle = mix("#7d8f86", "#2f3a42", s); g.beginPath(); g.moveTo(470, 232); g.quadraticCurveTo(530, 196, 610, 214); g.lineTo(610, 250); g.lineTo(470, 250); g.fill();
        g.fillStyle = mix("#f7f1e4", "#aab0b5", s); g.beginPath(); g.moveTo(544, 208); g.lineTo(549, 146); g.lineTo(565, 146); g.lineTo(570, 208); g.fill(); g.fillStyle = "#b5382f"; g.fillRect(547, 166, 20, 12); g.fillRect(546, 188, 23, 11); g.fillStyle = "#3a3f46"; g.fillRect(548, 134, 18, 12); g.fillStyle = "#ffe49a"; g.fillRect(551, 136, 12, 9);
        const beam = Math.sin(t * 0.8); g.fillStyle = `rgba(255,232,160,${0.10 + s * 0.16})`; g.beginPath(); g.moveTo(557, 140); g.lineTo(557 - 420, 140 + beam * 50 - 22); g.lineTo(557 - 420, 140 + beam * 50 + 26); g.closePath(); g.fill();
        const amp = 1.5 + sd * 0.62, wave = (x, k) => Math.sin(x * 0.012 + t * (0.9 + s * 0.6) + k * 1.9) * amp + Math.sin(x * 0.027 - t * 1.3 + k) * amp * 0.38;
        const water = (y0, k, c1, c2, foam) => {
            g.beginPath(); g.moveTo(0, 330); for (let x = 0; x <= 610; x += 10) g.lineTo(x, y0 + wave(x, k)); g.lineTo(610, 330); g.closePath();
            const gr = g.createLinearGradient(0, y0 - amp, 0, 325); gr.addColorStop(0, mix(c1, "#51626f", s * 0.7)); gr.addColorStop(1, mix(c2, "#17232d", s * 0.7)); g.fillStyle = gr; g.fill();
            g.strokeStyle = `rgba(255,255,255,${foam + clamp(sd / 90, 0, 0.35)})`; g.lineWidth = 2; g.beginPath(); for (let x = 0; x <= 610; x += 10) (x ? g.lineTo(x, y0 + wave(x, k)) : g.moveTo(x, y0 + wave(x, k))); g.stroke();
        };
        water(236, 0, "#7fb9c4", "#2f7389", 0.18);
        const X = 292, y = 262 + wave(X, 1), tilt = Math.atan((wave(X + 60, 1) - wave(X - 60, 1)) / 120) * 0.85;
        ship(g, X, y, tilt, w, t, s);
        water(268, 1, "#4b9bb0", "#1d5a72", 0.28); water(297, 2, "#2f7f98", "#123f55", 0.36);
        if (s > 0.3) {
            g.strokeStyle = `rgba(210,225,240,${0.3 * s})`; g.lineWidth = 1.1; g.beginPath(); for (let k = 0; k < 80; k++) { const rx = (k * 83 - t * 190) % 620, x = rx < 0 ? rx + 620 : rx, ry = (k * 47 + t * 620) % 325; g.moveTo(x, ry); g.lineTo(x - 6, ry + 15); } g.stroke();
            if (dt && Math.random() < dt * 0.35) flash = 1;
            if (flash > 0.02) { g.fillStyle = `rgba(235,240,255,${flash * 0.4})`; g.fillRect(0, 0, 610, 321); if (flash > 0.5) { g.strokeStyle = "#f3f6ff"; g.lineWidth = 2.6; g.beginPath(); g.moveTo(420, 60); g.lineTo(404, 110); g.lineTo(424, 122); g.lineTo(398, 190); g.stroke(); } flash *= Math.pow(0.02, dt || 0); }
        }
        g.restore();
    }
    function ship(g, x, y, tilt, w, t, s) {
        g.save(); g.translate(x, y); g.rotate(tilt);
        // dor və yelkənlər
        g.strokeStyle = "#5a3a1e"; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); g.moveTo(-6, -8); g.lineTo(-6, -176); g.stroke(); g.lineWidth = 3.4; g.beginPath(); g.moveTo(-58, -152); g.lineTo(48, -152); g.moveTo(-68, -92); g.lineTo(58, -92); g.stroke();
        const puff = 10 + Math.sin(t * 1.6) * 3 + s * 8;
        const sail = (x1, x2, y1, y2) => { const gr = g.createLinearGradient(x1, 0, x2, 0); gr.addColorStop(0, mix("#fff6e2", "#a9adb0", s * 0.6)); gr.addColorStop(1, mix("#e2cfa8", "#7f8589", s * 0.6)); g.fillStyle = gr; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y1); g.quadraticCurveTo(x2 + puff, (y1 + y2) / 2, x2 + 6, y2); g.quadraticCurveTo((x1 + x2) / 2, y2 - 9, x1 - 4, y2); g.quadraticCurveTo(x1 + puff * 0.6, (y1 + y2) / 2, x1, y1); g.fill(); g.strokeStyle = "rgba(90,60,30,.25)"; g.lineWidth = 1; g.beginPath(); g.moveTo((x1 + x2) / 2, y1); g.lineTo((x1 + x2) / 2 + 4, y2 - 5); g.stroke(); };
        sail(-54, 44, -150, -98); sail(-64, 54, -90, -36);
        g.fillStyle = "#b5382f"; g.beginPath(); g.moveTo(-6, -176); g.lineTo(26 + Math.sin(t * 5) * 3, -168); g.lineTo(-6, -160); g.fill();
        g.strokeStyle = "rgba(60,38,18,.7)"; g.lineWidth = 1.3; g.beginPath(); g.moveTo(-6, -174); g.lineTo(96, -20); g.moveTo(-6, -174); g.lineTo(-98, -20); g.stroke();
        // göyərtədəki yüklər: hər yeşik 10 %
        const boxes = []; let acc = 0, k = 0; w.forEach((v, i) => { acc += v; while (k < 10 && acc >= k * 10 + 5) { boxes.push(ASSETS[i].color); k++; } });
        boxes.forEach((c, j) => { const bx = -76 + (j % 5) * 30 + (j >= 5 ? 6 : 0), by = -18 - Math.floor(j / 5) * 19; g.fillStyle = c; g.beginPath(); g.roundRect(bx, by - 18, 27, 18, 2); g.fill(); g.strokeStyle = "rgba(30,18,8,.55)"; g.lineWidth = 1.2; g.stroke(); g.fillStyle = "rgba(255,255,255,.28)"; g.fillRect(bx + 2, by - 16, 23, 3); });
        const hull = g.createLinearGradient(0, -20, 0, 34); hull.addColorStop(0, "#9b6332"); hull.addColorStop(1, "#4f2f16"); g.fillStyle = hull; g.beginPath(); g.moveTo(-108, -26); g.quadraticCurveTo(-60, -16, 0, -16); g.quadraticCurveTo(70, -16, 124, -34); g.quadraticCurveTo(100, 34, 50, 36); g.lineTo(-62, 36); g.quadraticCurveTo(-100, 26, -108, -26); g.fill();
        g.strokeStyle = "#e0b25c"; g.lineWidth = 3; g.beginPath(); g.moveTo(-106, -20); g.quadraticCurveTo(-60, -9, 0, -9); g.quadraticCurveTo(68, -9, 119, -26); g.stroke();
        g.strokeStyle = "rgba(30,15,5,.35)"; g.lineWidth = 1.2; for (const d of [4, 14]) { g.beginPath(); g.moveTo(-100, d - 12); g.quadraticCurveTo(0, d + 4, 108, d - 16); g.stroke(); }
        g.restore();
    }

    // ── pay dairəsi və siyahı ──────────────────────────────────────────
    function pie(g, w, {hot, pair}) {
        const {x, y, r} = PIE; let c = 0;
        g.fillStyle = "#3d2a14"; g.beginPath(); g.arc(x, y, r + 3, 0, 6.283); g.fill();
        w.forEach((v, i) => {
            if (v <= 0) return;
            const a = boundaryAngle(c), b = boundaryAngle(c + v), m = (a + b) / 2; c += v;
            const gr = g.createRadialGradient(x - 30, y - 40, 10, x, y, r); gr.addColorStop(0, mix(ASSETS[i].color, "#ffffff", 0.32)); gr.addColorStop(1, mix(ASSETS[i].color, "#000000", 0.12));
            g.fillStyle = gr; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a, b); g.closePath(); g.fill(); g.strokeStyle = "rgba(255,248,230,.85)"; g.lineWidth = 2; g.stroke();
            if (v >= 6) { g.font = draw.font(v >= 12 ? 18 : 14, 800); g.textAlign = "center"; g.textBaseline = "middle"; const tx = x + Math.cos(m) * r * 0.68, ty = y + Math.sin(m) * r * 0.68; g.lineWidth = 3.5; g.strokeStyle = "rgba(30,18,8,.65)"; g.strokeText(v + " %", tx, ty); g.fillStyle = "#ffffff"; g.fillText(v + " %", tx, ty); g.textBaseline = "alphabetic"; }
        });
        c = 0;
        const limit = pair ? [0] : [0, 1, 2, 3, 4]; const cuts = [];
        for (let i = 0; i < 5; i++) { c += w[i]; if (limit.includes(i)) cuts.push([i, c]); }
        for (const [i, cum] of cuts) { const a = boundaryAngle(cum), hx = x + Math.cos(a) * (r + 7), hy = y + Math.sin(a) * (r + 7); g.fillStyle = hot === i ? "#ffffff" : "#fff3d3"; g.beginPath(); g.arc(hx, hy, hot === i ? 12 : 10, 0, 6.283); g.fill(); g.strokeStyle = "#7a4d18"; g.lineWidth = 2.6; g.stroke(); g.fillStyle = "#7a4d18"; g.beginPath(); g.arc(hx, hy, 3.4, 0, 6.283); g.fill(); }
    }
    function list(g, w, allowed) {
        ASSETS.forEach((a, i) => {
            const y = ROW.y + i * ROW.h, on = !allowed || allowed.includes(i); g.globalAlpha = on ? 1 : 0.35;
            g.fillStyle = "rgba(38,22,10,.72)"; g.beginPath(); g.roundRect(ROW.x, y, ROW.w, 48, 9); g.fill();
            g.fillStyle = a.color; g.beginPath(); g.roundRect(ROW.x + 9, y + 9, 12, 30, 4); g.fill();
            g.textAlign = "left"; g.fillStyle = "#fff4dc"; g.font = draw.font(15, 800); g.fillText(a.name, ROW.x + 30, y + 21);
            g.font = draw.font(13, 600); g.fillStyle = "#e8d3ae"; g.fillText(`gəlir ${kit.fmt(a.mu)} · risk ${a.sd}`, ROW.x + 30, y + 39);
            for (const [dx, s] of [[176, "−"], [254, "+"]]) { g.fillStyle = "rgba(255,236,196,.16)"; g.beginPath(); g.arc(ROW.x + dx, y + 24, 16, 0, 6.283); g.fill(); g.fillStyle = "#ffe9bf"; g.font = draw.font(20, 700); g.textAlign = "center"; g.fillText(s, ROW.x + dx, y + 31); }
            g.font = draw.font(16, 800); g.fillStyle = "#ffffff"; g.textAlign = "center"; g.fillText(`${w[i]} %`, ROW.x + 215, y + 30); g.globalAlpha = 1;
        });
    }

    // ── xəritə ──────────────────────────────────────────────────────
    const mapX = (v, sMax) => MAP.L + v / sMax * (MAP.R - MAP.L), mapY = v => MAP.B - (v - 2) / 14 * (MAP.B - MAP.T);
    const [cloudC, cloudG] = layer(1200, 420);
    function paintCloud(points, sMax) {
        const g = cloudG; if (!g) return; g.clearRect(0, 0, 1200, 420); g.save(); g.beginPath(); g.rect(MAP.L, MAP.T, MAP.R - MAP.L, MAP.B - MAP.T); g.clip();
        for (const [sd, mu, sh] of points) { g.fillStyle = rgba(mix("#c08a5a", "#1f7a78", clamp((sh - 0.12) / 0.36, 0, 1)), 0.42); g.beginPath(); g.arc(mapX(sd, sMax), mapY(mu), 2.4, 0, 6.283); g.fill(); }
        g.restore();
    }
    const curve = (g, pts, color, width, dash = []) => { g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash); g.lineJoin = "round"; g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke(); g.setLineDash([]); };
    function map(g, {me, sMax, front, tan, assets, trail, marks, pairCurve, t, showFront}) {
        const {L, R, T, B} = MAP;
        g.fillStyle = INK; g.font = "700 18px Georgia, 'Times New Roman', serif"; g.textAlign = "left"; g.fillText("Risk və gəlir xəritəsi", L - 18, T - 9);
        g.font = draw.font(13, 600); g.lineWidth = 1;
        for (let v = 2; v <= 16; v += 2) { g.strokeStyle = "rgba(100,70,35,.18)"; g.beginPath(); g.moveTo(L, mapY(v)); g.lineTo(R, mapY(v)); g.stroke(); g.fillStyle = INK; g.textAlign = "right"; g.fillText(String(v), L - 7, mapY(v) + 4); }
        g.textAlign = "center"; for (let v = 0; v <= sMax; v += sMax > 40 ? 10 : 5) { g.strokeStyle = "rgba(100,70,35,.12)"; g.beginPath(); g.moveTo(mapX(v, sMax), T); g.lineTo(mapX(v, sMax), B); g.stroke(); g.fillStyle = INK; g.fillText(String(v), mapX(v, sMax), B + 17); }
        g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.moveTo(L, T); g.lineTo(L, B); g.lineTo(R, B); g.stroke();
        g.textAlign = "right"; g.fillText("risk σ, % illik", R, B + 34); g.textAlign = "left"; g.fillText("gəlir, %", L + 7, T + 13);
        g.save(); g.beginPath(); g.rect(L, T, R - L + 6, B - T); g.clip();
        g.drawImage(cloudC, 0, 0, 1200, 420);
        if (showFront && front.length) {
            curve(g, front.map(p => [mapX(p.sd, sMax), mapY(p.mu)]), "#a02a22", 3.2);
            curve(g, [[mapX(0, sMax), mapY(RF)], [mapX(sMax, sMax), mapY(RF + tan.sharpe * sMax)]], "#1f4e79", 2, [8, 5]);
        }
        if (pairCurve) curve(g, pairCurve.map(p => [mapX(p.sd, sMax), mapY(p.mu)]), "#6b3f8f", 3);
        for (let k = 1; k < trail.length; k++) { g.fillStyle = `rgba(20,60,90,${k / trail.length * 0.4})`; g.beginPath(); g.arc(mapX(trail[k].sd, sMax), mapY(trail[k].mu), 2.6, 0, 6.283); g.fill(); }
        for (const m of marks) { const x = mapX(m.sd, sMax), y = mapY(m.mu); g.strokeStyle = m.storm ? "#7a1f1a" : "#1c5c3a"; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); }
        g.restore();
        assets.forEach((p, i) => { if (!p) return; const x = mapX(p.sd, sMax), y = mapY(p.mu); g.fillStyle = ASSETS[i].color; g.beginPath(); g.arc(x, y, 7, 0, 6.283); g.fill(); g.strokeStyle = "#fffaf0"; g.lineWidth = 2; g.stroke(); g.font = draw.font(13, 700); g.fillStyle = INK; const left = x > R - 100; g.textAlign = left ? "right" : "left"; g.fillText(ASSETS[i].name, x + (left ? -11 : 11), y + (i === 1 ? 17 : i === 5 ? 17 : -8)); });
        const x = mapX(me.sd, sMax), y = mapY(me.mu), a = t * 0.6; g.save(); g.translate(x, y); g.strokeStyle = "rgba(20,60,90,.45)"; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 17 + Math.sin(t * 3) * 2, 0, 6.283); g.stroke(); g.rotate(a); g.fillStyle = "#143c5a"; g.beginPath(); for (let k = 0; k < 8; k++) { const q = k * Math.PI / 4, rr = k % 2 ? 4.5 : 13; g.lineTo(Math.cos(q) * rr, Math.sin(q) * rr); } g.closePath(); g.fill(); g.fillStyle = "#ffe08a"; g.beginPath(); g.arc(0, 0, 3.4, 0, 6.283); g.fill(); g.restore();
        const label = `siz: ${kit.fmt(me.sd, 1)} · ${kit.fmt(me.mu, 1)}`; let spot = null;
        for (const [dx, dy] of [[74, 26], [-74, -24], [74, -24], [-74, 26], [0, 38], [0, -36]]) {
            const cx = clamp(x + dx, L + 60, R - 58), cy = clamp(y + dy, T + 30, B - 14);
            let cost = Math.hypot(cx - x, cy - y) < 24 ? 3 : 0; assets.forEach((p, i) => { if (!p) return; const ax = mapX(p.sd, sMax), side = ax > R - 100 ? -52 : 52; if (Math.abs(cy - mapY(p.mu) + (i === 1 || i === 5 ? -8 : 8)) < 24 && Math.abs(cx - ax - side) < 118) cost++; });
            if (!spot || cost < spot.cost) spot = {cx, cy, cost};
        }
        draw.tag(g, label, spot.cx, spot.cy, {bg: "rgba(20,60,90,.94)", color: "#fff", size: 13});
    }

    // ── 10 illik yol ──────────────────────────────────────────────────
    function voyage(g, {sim, month, storm}) {
        const {L, R, T, B} = FAN, top = sim ? Math.max(20000, Math.ceil(sim.end[4] / 10000) * 10000) : 40000, X = m => L + m / MONTHS * (R - L), Y = v => B - Math.min(1.02, v / top) * (B - T);
        g.fillStyle = INK; g.font = "700 18px Georgia, 'Times New Roman', serif"; g.textAlign = "left"; g.fillText("10 illik səyahət: 10 000 ₼-ın taleyi", L - 18, T - 12);
        g.font = draw.font(13, 600); for (let k = 0; k <= 4; k++) { const v = top * k / 4; g.strokeStyle = "rgba(100,70,35,.18)"; g.lineWidth = 1; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(R, Y(v)); g.stroke(); g.fillStyle = INK; g.textAlign = "right"; g.fillText(kit.fmt(v / 1000, v % 1000 ? 1 : 0), L - 7, Y(v) + 4); }
        g.textAlign = "center"; for (let y = 0; y <= 10; y += 2) g.fillText(String(y), X(y * 12), B + 17);
        g.textAlign = "left"; g.fillText("min ₼ · üfüqi ox: illər", L + 7, T + 12);
        g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.moveTo(L, T); g.lineTo(L, B); g.lineTo(R, B); g.stroke();
        if (!sim) { g.font = draw.font(15, 600); g.textAlign = "center"; g.fillStyle = "#6b4f2e"; g.fillText("«10 il üzmək» basın: 2000 mümkün yol hesablanacaq", (L + R) / 2, (T + B) / 2 + 24); return; }
        const n = Math.max(1, Math.floor(month)), band = (a, b, al) => { g.fillStyle = `rgba(31,110,130,${al})`; g.beginPath(); for (let m = 0; m <= n; m++) g.lineTo(X(m), Y(sim.fan[m][b])); for (let m = n; m >= 0; m--) g.lineTo(X(m), Y(sim.fan[m][a])); g.closePath(); g.fill(); };
        if (storm) { g.fillStyle = "rgba(140,40,30,.12)"; g.fillRect(L, T, X(12) - L, B - T); }
        band(0, 4, 0.2); band(1, 3, 0.3); curve(g, sim.fan.slice(0, n + 1).map((q, m) => [X(m), Y(q[2])]), "#134f63", 3);
        sim.sample.slice(0, 3).forEach((p, i) => curve(g, p.slice(0, n + 1).map((v, m) => [X(m), Y(v)]), ["#a02a22", "#8a6414", "#5d3f86"][i], 1.3));
        curve(g, [[L, Y(START)], [R, Y(START)]], "rgba(74,53,32,.7)", 1.3, [4, 4]);
        if (month >= MONTHS) { const e = sim.end; for (const [k, name] of [[4, "95 %"], [2, "median"], [0, "5 %"]]) { const txt = `${name}: ${kit.fmt(e[k] / 1000, 1)}`; g.font = draw.font(13, 800); g.textAlign = "right"; g.lineWidth = 4; g.strokeStyle = "rgba(246,234,208,.9)"; const mid = Y(e[2]) - 5, ty = k === 4 ? Math.min(Y(e[4]) - 5, mid - 17) : k === 0 ? Math.max(Y(e[0]) - 5, mid + 17) : mid; g.strokeText(txt, R - 4, ty); g.fillStyle = "#0e3d4d"; g.fillText(txt, R - 4, ty); } }
    }
    return {base, sea, pie, list, map, paintCloud, voyage};
}
