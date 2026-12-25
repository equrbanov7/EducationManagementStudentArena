// Yerin iqlim balansı · səhnə: kosmosdan görünən Yer (fırlanan materiklər, buz, bulud, atmosfer), enerji selləri,
// termometr, üç dəstək və 100 illik emissiya lenti.
import * as M from "./eco_climate_model.js";

export const EARTH = {x: 452, y: 312, r: 158}, THERMO = {x: 762, y0: 122, y1: 470, lo: -60, hi: 40};
export const LEVER = {xs: [908, 1018, 1128], y0: 168, y1: 446}, TAPE = {x: 84, y: 566, w: 1060, h: 112, emax: 90, tmax: 5};
export const tapeX = year => TAPE.x + (year - 2025) / 100 * TAPE.w, tapeY = e => TAPE.y + TAPE.h - e / TAPE.emax * TAPE.h, tapeE = y => (TAPE.y + TAPE.h - y) / TAPE.h * TAPE.emax;
const LAND = [
    [[-168, 66], [-156, 71], [-128, 70], [-95, 72], [-82, 70], [-92, 58], [-80, 52], [-70, 61], [-56, 52], [-66, 45], [-76, 36], [-81, 26], [-90, 30], [-97, 26], [-95, 18], [-87, 21], [-83, 10], [-78, 8], [-92, 14], [-106, 23], [-117, 33], [-124, 42], [-130, 54], [-150, 60], [-165, 56]],
    [[-73, 78], [-35, 83], [-18, 76], [-30, 68], [-44, 60], [-53, 67]],
    [[-78, 8], [-62, 11], [-50, 1], [-35, -7], [-40, -22], [-53, -34], [-65, -44], [-69, -54], [-74, -48], [-71, -20], [-81, -5]],
    [[-9, 37], [-9, 43], [-1, 46], [8, 54], [12, 60], [5, 60], [18, 70], [40, 67], [70, 73], [104, 77], [140, 72], [179, 68], [163, 60], [156, 52], [142, 59], [136, 54], [128, 40], [120, 38], [121, 30], [108, 20], [108, 11], [102, 4], [98, 14], [90, 22], [80, 12], [77, 8], [72, 20], [60, 25], [50, 30], [58, 22], [45, 13], [35, 28], [36, 36], [27, 38], [22, 38], [13, 45], [16, 39], [4, 43]],
    [[-17, 21], [-16, 12], [-7, 4], [9, 4], [13, -12], [18, -34], [27, -34], [40, -15], [40, -4], [51, 11], [43, 12], [32, 31], [11, 34], [-6, 36]],
    [[44, -25], [50, -15], [47, -25]], [[114, -22], [115, -34], [131, -32], [147, -39], [153, -28], [142, -11], [136, -12], [122, -18]],
    [[95, 5], [106, -6], [100, -1]], [[109, 2], [116, -4], [118, 6]], [[131, -1], [150, -10], [138, -8]], [[-5, 50], [2, 52], [-4, 58]], [[130, 31], [141, 36], [141, 44], [136, 36]], [[-180, -90], [-180, -78], [-60, -70], [0, -70], [100, -66], [180, -72], [180, -90]],
];
const RAD = Math.PI / 180, TILT = 16 * RAD;

export function createScene(kit, W, H) {
    const {draw, fx} = kit, back = document.createElement("canvas"); back.width = W * 1.5; back.height = H * 1.5;
    const rng = (() => { let a = 77; return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; })();
    { const g = back.getContext("2d"); g.scale(1.5, 1.5); const s = g.createRadialGradient(80, 300, 60, 420, 320, 1000); s.addColorStop(0, "#20304a"); s.addColorStop(0.35, "#101a30"); s.addColorStop(1, "#060a16"); g.fillStyle = s; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${215 + rng() * 40},${222 + rng() * 30},255,${0.15 + rng() * 0.7})`; g.beginPath(); g.arc(rng() * W, rng() * H, 0.4 + rng() * rng() * 1.5, 0, 6.283); g.fill(); } }
    const clouds = Array.from({length: 84}, () => ({lon: rng() * 360, lat: (rng() - 0.5) * 140, r: 9 + rng() * 15, k: rng()}));
    const E = EARTH;
    function proj(lon, lat, spin) {
        const a = (lon + spin) * RAD, b = lat * RAD, x = Math.cos(b) * Math.sin(a), y0 = Math.sin(b), z0 = Math.cos(b) * Math.cos(a), y = y0 * Math.cos(TILT) - z0 * Math.sin(TILT), z = y0 * Math.sin(TILT) + z0 * Math.cos(TILT);
        if (z >= 0) return [E.x + x * E.r, E.y - y * E.r, true]; const l = Math.hypot(x, y) || 1; return [E.x + x / l * E.r, E.y - y / l * E.r, false];
    }
    function poly(g, pts, spin) {
        let seen = false; g.beginPath();
        for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.abs(q[0] - p[0]) / 12)); for (let j = 0; j < n; j++) { const c = proj(p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n, spin); if (c[2]) seen = true; i || j ? g.lineTo(c[0], c[1]) : g.moveTo(c[0], c[1]); } }
        g.closePath(); return seen;
    }
    function sun(g, power, t) {
        const r = 210 + (power - 1) * 260, x = -118; const h = g.createRadialGradient(x, E.y, r * 0.7, x, E.y, r * 2.1); h.addColorStop(0, `rgba(255,206,110,${0.55 * power})`); h.addColorStop(0.45, `rgba(255,150,60,${0.17 * power})`); h.addColorStop(1, "rgba(255,120,40,0)"); g.fillStyle = h; g.fillRect(0, 0, 440, 560);
        const b = g.createRadialGradient(x, E.y, r * 0.2, x, E.y, r); b.addColorStop(0, "#fffbe6"); b.addColorStop(0.75, "#ffd873"); b.addColorStop(1, "#ff9d3a"); g.fillStyle = b; g.beginPath(); for (let i = 0; i <= 90; i++) { const a = -1.4 + i / 90 * 2.8, q = r + 1.3 * Math.sin(a * 13 + t * 1.6) + 0.9 * Math.sin(a * 21 - t * 2.3); g.lineTo(x + q * Math.cos(a), E.y + q * Math.sin(a)); } g.closePath(); g.fill();
    }
    /** Enerji seli: enli, hərəkət edən zolaqlı ox. */
    function flow(g, x0, y0, x1, y1, width, color, t, bright = 1) {
        const a = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0), w = Math.max(1.5, width); g.save(); g.translate(x0, y0); g.rotate(a);
        const f = g.createLinearGradient(0, 0, L, 0); f.addColorStop(0, fx.rgba(color, 0.12)); f.addColorStop(0.3, fx.rgba(color, 0.62 * bright)); f.addColorStop(1, fx.rgba(color, 0.85 * bright)); g.fillStyle = f;
        const head = Math.min(30, 12 + w * 0.5); g.beginPath(); g.moveTo(0, -w / 2); g.lineTo(L - head, -w / 2); g.lineTo(L - head, -w / 2 - 9); g.lineTo(L, 0); g.lineTo(L - head, w / 2 + 9); g.lineTo(L - head, w / 2); g.lineTo(0, w / 2); g.closePath(); g.fill(); g.clip();
        g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 3; g.beginPath(); for (let s = (t * 46) % 28 - 28; s < L; s += 28) { g.moveTo(s, -w); g.lineTo(s + 10, 0); g.lineTo(s, w); } g.stroke(); g.restore();
    }
    const iceLat = T => { const p = [[248, 0], [262, 26], [274, 48], [287, 70], [292, 80], [297, 89.9]]; if (T <= 248) return 0; for (let i = 1; i < p.length; i++) if (T <= p[i][0]) return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (T - p[i - 1][0]) / (p[i][0] - p[i - 1][0]); return 89.9; };
    function earth(g, o, T, t) {
        const spin = t * 5 - 40, still = o.ice === false, cold = still ? 0 : fx.clamp((280 - T) / 30, 0, 1), hot = fx.clamp((T - 291) / 14, 0, 1), {x, y, r} = E;
        const thick = o.air === false ? 0 : 8 + 9 * Math.log2((o.C || 280) / 140);
        if (thick) { const h = g.createRadialGradient(x, y, r * 0.96, x, y, r + thick + 16); const c = fx.mix("#8fd0ff", "#ff9a62", fx.clamp(Math.log2(o.C / 280) / 4, 0, 0.85)); h.addColorStop(0, fx.rgba(c, 0.75)); h.addColorStop(0.5, fx.rgba(c, 0.32)); h.addColorStop(1, fx.rgba(c, 0)); g.fillStyle = h; g.beginPath(); g.arc(x, y, r + thick + 16, 0, 6.283); g.fill(); }
        g.save(); g.beginPath(); g.arc(x, y, r, 0, 6.283); g.clip();
        const sea = g.createRadialGradient(x - 60, y - 50, 20, x, y, r); sea.addColorStop(0, fx.mix("#3f8fc4", "#a9cfe2", cold)); sea.addColorStop(1, fx.mix("#174a7c", "#6f9fbd", cold)); g.fillStyle = sea; g.fillRect(x - r, y - r, r * 2, r * 2);
        const green = fx.mix(fx.mix("#5f8f4e", "#c49a58", hot), "#c5d3d6", cold); for (const p of LAND.slice(0, -1)) if (poly(g, p, spin)) { g.fillStyle = green; g.fill(); g.strokeStyle = "rgba(30,50,40,.35)"; g.lineWidth = 1; g.stroke(); }
        g.fillStyle = "#d9b679"; if (o.air !== false && cold < 0.5) { if (poly(g, [[-14, 28], [30, 30], [34, 18], [0, 16], [-15, 18]], spin)) g.fill(); if (poly(g, [[38, 30], [56, 25], [52, 17], [42, 18]], spin)) g.fill(); }
        const lat = iceLat(still ? M.T0 : T); g.fillStyle = "rgba(246,251,255,.95)";    // buz örtüyü
        if (lat < 2) g.fillRect(x - r, y - r, r * 2, r * 2); else for (const s of [1, -1]) {
            g.beginPath(); let any = false; for (let i = 0; i <= 72; i++) { const wob = 3 * Math.sin(i * 0.9) + 2 * Math.sin(i * 0.37), p = proj(i * 5, s * Math.min(89.9, lat + wob * (lat < 80 ? 1 : 0.2)), spin); if (p[2]) any = true; i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
            const pole = proj(0, s * 90, 0); g.closePath(); if (any || pole[2]) g.fill();
        }
        if (poly(g, LAND[LAND.length - 1], spin) && lat < 88) { g.fillStyle = "#eef6fb"; g.fill(); }
        if (o.air !== false) for (const c of clouds) { if (c.k * 100 > (o.cloud ?? 50)) continue; const p = proj(c.lon + t * 1.6, c.lat, spin); if (!p[2]) continue; const d = Math.hypot(p[0] - x, p[1] - y) / r, sq = Math.sqrt(Math.max(0.05, 1 - d * d)); g.fillStyle = `rgba(255,255,255,${0.2 + 0.36 * sq})`; g.save(); g.translate(p[0], p[1]); g.rotate(Math.atan2(p[1] - y, p[0] - x)); g.beginPath(); g.ellipse(0, 0, c.r * sq, c.r * 1.35, 0, 0, 6.283); g.ellipse(4 * sq, c.r * 0.9, c.r * 0.75 * sq, c.r * 0.95, 0, 0, 6.283); g.fill(); g.restore(); }
        const night = g.createLinearGradient(x - r * 0.25, 0, x + r, 0); night.addColorStop(0, "rgba(4,8,20,0)"); night.addColorStop(0.55, "rgba(4,8,20,.42)"); night.addColorStop(1, "rgba(4,8,20,.8)"); g.fillStyle = night; g.fillRect(x - r, y - r, r * 2, r * 2);
        const rim = g.createRadialGradient(x, y, r * 0.86, x, y, r); rim.addColorStop(0, "rgba(160,215,255,0)"); rim.addColorStop(1, o.air === false ? "rgba(160,215,255,0)" : "rgba(170,220,255,.5)"); g.fillStyle = rim; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore();
    }
    function thermo(g, T, eq, k) {
        const {x, y0, y1, lo, hi} = THERMO, Y = c => y1 - (fx.clamp(c, lo, hi) - lo) / (hi - lo) * (y1 - y0), c = T - 273.15, col = c > 20 ? "#ff6a4d" : c > 5 ? "#ffb04d" : "#76c4ff";
        g.fillStyle = "rgba(255,255,255,.13)"; draw.roundRect(g, x - 15, y0 - 16, 30, y1 - y0 + 46, 15); g.fill(); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2; g.stroke();
        g.fillStyle = col; g.beginPath(); g.arc(x, y1 + 22, 20, 0, 6.283); g.fill(); draw.roundRect(g, x - 7, Y(c), 14, y1 + 20 - Y(c), 7); g.fill(); g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(x - 4, Y(c) + 4, 3, y1 - Y(c));
        g.font = draw.font(14 * k, 700); g.textAlign = "left"; for (let q = -60; q <= 40; q += k > 1 ? 40 : 20) { g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(x + 15, Y(q) - 1, 9, 2); g.fillStyle = "#cbd8e6"; g.fillText(`${q}°`, x + 28, Y(q) + 5 * k); }
    }
    function levers(g, vals, hot, k) {
        const {xs, y0, y1} = LEVER, names = ["Günəş", "Bulud", "CO₂"], cols = ["#ffcf5c", "#dfe9f2", "#ff9a62"];
        g.fillStyle = "rgba(24,36,58,.86)"; draw.roundRect(g, 848, 92, 340, 424, 18); g.fill(); g.strokeStyle = "rgba(160,190,225,.28)"; g.lineWidth = 1.5; g.stroke();
        xs.forEach((x, i) => {
            const y = y1 - vals[i].p * (y1 - y0); g.fillStyle = "#0b1322"; draw.roundRect(g, x - 7, y0 - 6, 14, y1 - y0 + 12, 7); g.fill(); g.fillStyle = fx.rgba(cols[i], 0.75); draw.roundRect(g, x - 4, y, 8, y1 - y + 3, 4); g.fill();
            g.fillStyle = "rgba(255,255,255,.4)"; for (let q = 0; q <= 10; q++) g.fillRect(x + 12, y1 - q / 10 * (y1 - y0) - 0.7, q % 5 ? 6 : 11, 1.4); if (vals[i].mark != null) { const m = y1 - vals[i].mark * (y1 - y0); g.fillStyle = "#7be0ae"; g.beginPath(); g.moveTo(x - 12, m); g.lineTo(x - 21, m - 6); g.lineTo(x - 21, m + 6); g.fill(); }
            const h = g.createLinearGradient(0, y - 15, 0, y + 15); h.addColorStop(0, "#ffffff"); h.addColorStop(1, hot === i ? cols[i] : "#aab8c8"); g.fillStyle = h; draw.roundRect(g, x - 27, y - 15, 54, 30, 9); g.fill(); g.strokeStyle = "#0c1420"; g.lineWidth = 1.5; g.stroke(); g.fillStyle = "#48586b"; for (const d of [-5, 0, 5]) g.fillRect(x - 13, y + d - 0.8, 26, 1.6);
            g.textAlign = "center"; g.fillStyle = cols[i]; g.font = draw.font(17 * (k > 1 ? 1.5 : 1), 800); g.fillText(names[i], x, 134 + (k > 1 ? 4 : 0)); g.fillStyle = "#fff"; g.font = draw.font(17 * (k > 1 ? 1.55 : 1), 800); g.fillText(vals[i].text, x, 492);
        });
    }
    function tape(g, o, k) {
        const {x, y, w, h, tmax} = TAPE, TY = v => y + h - v / tmax * h; g.fillStyle = "rgba(12,20,36,.92)"; draw.roundRect(g, 12, y - 32, W - 24, h + 68, 14); g.fill(); g.strokeStyle = "rgba(160,190,225,.25)"; g.lineWidth = 1.4; g.stroke();
        g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 1; g.beginPath(); for (const q of M.KNOTS) { g.moveTo(tapeX(q), y); g.lineTo(tapeX(q), y + h); } g.moveTo(x, y + h); g.lineTo(x + w, y + h); g.stroke();
        const text = (t, tx, ty, c, al = "left", s = 14) => { g.font = draw.font(s * k, 700); g.fillStyle = c; g.textAlign = al; g.fillText(t, tx, ty); };
        g.beginPath(); g.moveTo(x, y + h); M.KNOTS.forEach((q, i) => g.lineTo(tapeX(q), tapeY(o.path[i]))); g.lineTo(x + w, y + h); g.closePath(); const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, "rgba(184,196,212,.5)"); f.addColorStop(1, "rgba(184,196,212,.12)"); g.fillStyle = f; g.fill(); g.strokeStyle = "#c4d0de"; g.lineWidth = 2.5; g.beginPath(); M.KNOTS.forEach((q, i) => (i ? g.lineTo(tapeX(q), tapeY(o.path[i])) : g.moveTo(tapeX(q), tapeY(o.path[i])))); g.stroke();
        g.strokeStyle = "#7be0ae"; g.lineWidth = 2; g.setLineDash([9, 6]); g.beginPath(); g.moveTo(x, TY(1.7)); g.lineTo(x + w, TY(1.7)); g.stroke(); g.setLineDash([]); text("1,7 °C", tapeX(2062), TY(1.7) + 17 * k, "#7be0ae", "center", 14);
        for (const [run, c, lw] of [...o.ghosts.map(r => [r, "rgba(255,140,110,.35)", 2]), [o.run, "#ff7a5c", 4]]) { g.strokeStyle = c; g.lineWidth = lw; g.lineJoin = "round"; g.beginPath(); run.forEach((r, i) => (i ? g.lineTo(tapeX(r[0]), TY(r[1])) : g.moveTo(tapeX(r[0]), TY(r[1])))); g.stroke(); }
        for (const q of M.KNOTS) if (k === 1 || q % 50 === 25) text(q, fx.clamp(tapeX(q), x + 14, x + w - 14), y + h + 22 + 5 * (k - 1), "#cbd8e6", "center"); text("Emissiya, Gt CO₂ ildə", 26, y - 11, "#c4d0de", "left", k > 1 ? 13 : 14); text(k > 1 ? "İstiləşmə" : "İstiləşmə, °C (1850-ci ilə nisbətən)", W - 28, y - 11, "#ff9a80", "right", k > 1 ? 13 : 14);
        o.path.forEach((e, i) => { if (!i) return; const px = tapeX(M.KNOTS[i]), py = tapeY(e), on = o.hot === i; g.fillStyle = on ? "#fff" : "#ffd34d"; g.strokeStyle = "#4d3900"; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 13, 0, 6.283); g.fill(); g.stroke(); if (on || k === 1) draw.tag(g, kit.fmt(e, 0), px - 34 * k ** 0.7, fx.clamp(py, y + 10, y + h - 10), {size: 14 * k, bg: "rgba(12,20,36,.9)", color: "#ffe08a", border: "rgba(255,255,255,.2)"}); });
        if (o.run.length) { const r = o.run[o.run.length - 1]; g.fillStyle = "#fff"; g.beginPath(); g.arc(tapeX(r[0]), TY(r[1]), 6, 0, 6.283); g.fill(); }
    }
    return {background: g => g.drawImage(back, 0, 0, W, H), sun, flow, earth, thermo, levers, tape};
}
