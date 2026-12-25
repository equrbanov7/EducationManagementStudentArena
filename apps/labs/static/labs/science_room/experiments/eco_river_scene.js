// Çayın özünü təmizləməsi · səhnə: vadi (fəsilə görə), uzununa kəsilmiş çay, şəhərlər, balıqlar, aerator, qayıq.
// Suyun içində hündürlük həm də oksigen şkalasıdır: dib 0, səthə yaxın 12 mq/l.
import * as M from "./eco_river_model.js";

export const TOP = 306, BED = 640, X0 = 46, KM = 9.2, OMAX = 13;
export const X = km => X0 + km * KM, toKm = x => (x - X0) / KM;
export const Y = o => BED - o / OMAX * (BED - TOP);
const SEASON = {
    cold: ["#7f9cb4", "#d8e4ea", "#dfe6e8", "#b9c6c6", "#8ea09a", "#5d6f66"], mild: ["#5b9fd0", "#cfe6ef", "#a9bf8a", "#7fa35f", "#5b8447", "#3d6335"],
    hot: ["#4e9ad6", "#f3e3bd", "#d5bd83", "#b9a05c", "#8f8a48", "#5f6a35"],
};
export const season = T => (T < 11 ? "cold" : T < 24 ? "mild" : "hot");
const SKIN = {forel: ["#b7a06a", "#6d7f55", "#d9695a"], xram: ["#c9d2d6", "#6f8796", "#eef3f4"], ceki: ["#d2a24c", "#8a6427", "#f1d28d"], naqqa: ["#6d7274", "#3b4144", "#a6a08e"]};

export function createScene(kit, W, H) {
    const {draw, fx} = kit, layers = {}, water = document.createElement("canvas"); water.width = 300; water.height = 1;
    function land(name) {
        if (layers[name]) return layers[name];
        const c = document.createElement("canvas"); c.width = W * 1.5; c.height = H * 1.5; const g = c.getContext("2d"), p = SEASON[name], rnd = M.seeded(9); g.scale(1.5, 1.5);
        const s = g.createLinearGradient(0, 0, 0, TOP); s.addColorStop(0, p[0]); s.addColorStop(1, p[1]); g.fillStyle = s; g.fillRect(0, 0, W, TOP + 20);
        for (let i = 0; i < 5; i++) { const x = 100 + i * 250 + rnd() * 60, y = 42 + rnd() * 50; for (let k = 0; k < 7; k++) { g.fillStyle = "rgba(255,255,255,.2)"; g.beginPath(); g.ellipse(x + (k - 3) * 20, y - Math.sin(k / 6 * 3.14) * 12, 30, 12, 0, 0, 6.283); g.fill(); } }
        const ridge = (base, amp, f, col, snow) => { const a = rnd() * 9, y = x => base - amp * (0.5 + 0.28 * Math.sin(x * f + a) + 0.16 * Math.sin(x * f * 2.7 + a * 2) + 0.08 * Math.sin(x * f * 6.1)); g.fillStyle = col; g.beginPath(); g.moveTo(0, TOP + 20); for (let x = 0; x <= W; x += 5) g.lineTo(x, y(x)); g.lineTo(W, TOP + 20); g.fill();
            if (snow) { g.save(); g.clip(); g.fillStyle = "rgba(255,255,255,.75)"; for (let x = 0; x <= W; x += 1.5) g.fillRect(x, y(x), 2, 12 + 6 * Math.sin(x * 0.06) + 5 * Math.sin(x * 0.17)); g.restore(); } };
        ridge(196, 128, 0.0072, fx.mix(p[2], "#6f8aa6", 0.55), true); ridge(232, 80, 0.0105, fx.mix(p[3], "#7d96a0", 0.3)); ridge(272, 52, 0.013, p[3]); ridge(300, 26, 0.02, p[4]);
        for (let i = 0; i < 16; i++) { const x = rnd() * W, y = 262 + rnd() * 26, w = 46 + rnd() * 70; g.fillStyle = `rgba(${name === "hot" ? "226,196,106" : name === "cold" ? "236,242,242" : "176,200,96"},.4)`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y - 5); g.lineTo(x + w + 12, y + 7); g.lineTo(x - 8, y + 12); g.fill(); }
        for (let i = 0; i < 74; i++) {                                  // qovaq və söyüdlər
            const km = rnd() * 124 - 3; if (Math.abs(km - M.TOWN1) < 7 || Math.abs(km - M.TOWN2) < 7) continue;
            const x = X(km), h = 20 + rnd() * 32, b = 303 + rnd() * 6, col = fx.mix(p[5], name === "cold" ? "#96a39c" : p[3], rnd() * 0.55), tall = rnd() > 0.45;
            g.strokeStyle = "#5d4a38"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, b); g.lineTo(x, b - h * 0.5); g.stroke(); g.fillStyle = col; g.beginPath(); g.ellipse(x, b - h * 0.62, tall ? h * 0.15 : h * 0.33, h * (tall ? 0.52 : 0.36), 0, 0, 6.283); g.fill(); g.fillStyle = "rgba(255,255,255,.14)"; g.beginPath(); g.ellipse(x - 2, b - h * 0.68, h * 0.08, h * 0.28, 0, 0, 6.283); g.fill();
        }
        const soil = g.createLinearGradient(0, BED - 10, 0, H); soil.addColorStop(0, "#8b7350"); soil.addColorStop(0.35, "#5c4a35"); soil.addColorStop(1, "#33291f"); g.fillStyle = soil; g.fillRect(0, BED - 14, W, H);
        for (let i = 0; i < 240; i++) { const q = rnd(); g.fillStyle = fx.mix("#a8977c", "#57503f", q); g.beginPath(); g.ellipse(rnd() * W, BED - 6 + rnd() * rnd() * 34, 3 + rnd() * 9, 2 + rnd() * 5, rnd(), 0, 6.283); g.fill(); }
        return layers[name] = c;
    }
    function compute(s) {
        const g = water.getContext("2d");
        for (let i = 0; i < 300; i++) { const km = i / 299 * M.LEN, o = M.at(s.O, km), l = M.at(s.L, km), k = fx.clamp(o / 8, 0, 1); let c = fx.mix("#4a4032", "#2f86ad", Math.pow(k, 0.8)); c = fx.mix(c, "#7a5b32", fx.clamp(l / 70, 0, 0.6)); g.fillStyle = c; g.fillRect(i, 0, 1, 1); }
    }
    const streaks = Array.from({length: 46}, (_, i) => ({x: (i * 263) % 1200, y: 0.04 + ((i * 37) % 97) / 100, k: 0.6 + (i % 5) / 8}));
    function river(g, s, T, dt, t, Q) {
        const top = TOP - 6;
        g.imageSmoothingEnabled = true; g.drawImage(water, X(0), top, M.LEN * KM, BED - top); g.drawImage(water, 0, 0, 1, 1, 0, top, X(0) + 1, BED - top); g.drawImage(water, 299, 0, 1, 1, X(M.LEN) - 1, top, W, BED - top);
        const sh = g.createLinearGradient(0, top, 0, BED); sh.addColorStop(0, "rgba(220,245,255,.34)"); sh.addColorStop(0.12, "rgba(200,235,250,.1)"); sh.addColorStop(1, "rgba(6,16,26,.5)"); g.fillStyle = sh; g.fillRect(0, top, W, BED - top);
        g.lineCap = "round"; g.strokeStyle = "rgba(230,248,255,.2)"; g.lineWidth = 2; g.beginPath();
        for (const q of streaks) { q.x += s.v * 3.4 * q.k * dt; if (q.x > W + 40) q.x = -40; const y = top + 12 + q.y * (BED - top - 26); g.moveTo(q.x, y); g.lineTo(q.x + 22 + s.v * 0.7, y); } g.stroke();
        g.fillStyle = "rgba(240,250,255,.75)"; g.beginPath(); g.moveTo(0, top); for (let x = 0; x <= W; x += 10) g.lineTo(x, top + 1.8 * Math.sin(x * 0.05 - t * 2.4) + 1.2 * Math.sin(x * 0.021 - t * 1.3)); for (let x = W; x >= 0; x -= 10) g.lineTo(x, top + 3.4 + 1.8 * Math.sin(x * 0.05 - t * 2.4)); g.fill();
        g.lineCap = "round"; for (let i = 0; i < 26; i++) {              // yosun: oksigen az olan yerdə bozarır
            const km = 3 + i * 4.6, x = X(km), h = 26 + (i * 7) % 24, sway = Math.sin(t * 1.3 + i) * 7 + s.v * 0.2; g.strokeStyle = fx.mix("#5a5140", "#3f9a5e", fx.clamp(M.at(s.O, km) / 6, 0, 1)); g.lineWidth = 3.4;
            g.beginPath(); for (const d of [-6, 0, 6]) { g.moveTo(x + d, BED); g.quadraticCurveTo(x + d, BED - h * 0.6, x + d * 1.6 + sway, BED - h + Math.abs(d)); } g.stroke();
        }
    }
    function curve(g, s, th, name, k) {
        g.save(); const path = () => { g.beginPath(); for (let i = 0; i <= 240; i++) { const km = i / 2, y = Y(M.at(s.O, km)); i ? g.lineTo(X(km), y) : g.moveTo(X(km), y); } };
        path(); g.strokeStyle = "rgba(8,24,36,.55)"; g.lineWidth = 8; g.stroke(); path(); g.strokeStyle = "#f4fbff"; g.lineWidth = 3.6; g.stroke();
        g.strokeStyle = "#ffd98a"; g.lineWidth = 2; g.setLineDash([10, 7]); g.beginPath(); g.moveTo(0, Y(th)); g.lineTo(W, Y(th)); g.stroke(); g.setLineDash([]); g.restore();
        draw.tag(g, `${name}: ən azı ${kit.fmt(th, 1)} mq/l`, W - 10, Y(th) + 17 * k, {size: 15 * k, align: "right", bg: "rgba(52,38,10,.8)", color: "#ffe2a6", border: "rgba(255,217,138,.4)"});
        g.font = draw.font(15 * k, 700); g.textAlign = "left"; for (const o of k > 1 ? [4, 8] : [2, 4, 6, 8, 10, 12]) { g.fillStyle = "rgba(255,255,255,.45)"; g.fillRect(0, Y(o) - 0.8, 12, 1.6); g.fillStyle = "#fff"; g.fillText(o === 12 ? "12 mq/l O₂" : o, 16, Y(o) + 5 * k); }
    }
    function town(g, km, st, on, t, k, label) {
        const x = X(km), b = 304, night = false; if (!on) { draw.tag(g, label, x + 10, b - 30, {size: 14 * k, bg: "rgba(255,255,255,.55)", color: "#40505c"}); return; }
        const rnd = M.seeded(km * 7);
        for (let i = 0; i < 9; i++) { const w = 13 + rnd() * 10, h = 22 + rnd() * 46, q = x - 74 + i * 14; const c = fx.mix("#e9ddc8", "#b7936f", rnd()), f = g.createLinearGradient(q, 0, q + w, 0); f.addColorStop(0, c); f.addColorStop(1, fx.mix(c, "#33291f", 0.28)); g.fillStyle = f; g.fillRect(q, b - h, w, h); g.fillStyle = "#a4492f"; g.beginPath(); g.moveTo(q - 2, b - h); g.lineTo(q + w / 2, b - h - 8); g.lineTo(q + w + 2, b - h); g.fill(); g.fillStyle = "rgba(50,70,86,.7)"; for (let y = b - h + 6; y < b - 5; y += 9) for (let z = 3; z < w - 3; z += 6) g.fillRect(q + z, y, 3, 4); }
        const n = M.STAGES.findIndex(s => s.id === st);
        for (let i = 0; i < n; i++) { const q = x + 62 + i * 30; g.fillStyle = "#cdd6da"; g.fillRect(q - 13, b - 14, 26, 14); g.fillStyle = ["#7a6237", "#6f8a4c", "#5fb0cf"][i]; g.beginPath(); g.ellipse(q, b - 14, 13, 4, 0, 0, 6.283); g.fill(); g.strokeStyle = "#7d8b93"; g.lineWidth = 2; g.beginPath(); g.moveTo(q, b - 14); g.lineTo(q + 11 * Math.cos(t * 1.2 + i), b - 14 + 3 * Math.sin(t * 1.2 + i)); g.stroke(); }
        const dirty = 1 - M.stage(st).eff, col = fx.mix("#5fb0cf", "#5a3d1c", Math.pow(dirty, 0.5));
        g.fillStyle = "#59646c"; g.fillRect(x + 28, b - 12, 22, 15); g.fillStyle = "#2c343a"; g.beginPath(); g.ellipse(x + 50, b - 4, 4, 8, 0, 0, 6.283); g.fill();
        g.strokeStyle = col; g.lineWidth = 9; g.lineCap = "butt"; g.beginPath(); g.moveTo(x + 50, b - 4); g.quadraticCurveTo(x + 61, b - 4, x + 62, TOP + 6); g.stroke();
        for (let i = 0; i < 9; i++) { const q = (t * 0.22 + i / 9) % 1; g.fillStyle = fx.rgba(col, (0.1 + 0.5 * dirty) * (1 - q)); g.beginPath(); g.ellipse(x + 62 + q * 130 + 8 * Math.sin(i * 9), TOP + 12 + q * 110 + 14 * Math.sin(i * 5 + t * 0.6), 12 + q * 34, 9 + q * 24, 0, 0, 6.283); g.fill(); }
        draw.tag(g, label, x - 12, b - 92, {size: 14 * k, bg: "rgba(255,255,255,.88)"});
    }
    function fish(g, kind, x, y, dir, tail, dead, size = 1) {
        const [a, b, belly] = SKIN[kind], L = {forel: 24, xram: 20, ceki: 23, naqqa: 31}[kind] * size, hgt = {forel: 0.27, xram: 0.29, ceki: 0.42, naqqa: 0.24}[kind] * L;
        g.save(); g.translate(x, y); g.scale(dir, dead > 0.5 ? -1 : 1); if (dead) g.globalAlpha = 1 - dead * 0.25;
        const body = g.createLinearGradient(0, -hgt, 0, hgt); body.addColorStop(0, fx.mix(b, "#8d9499", dead * 0.7)); body.addColorStop(0.55, fx.mix(a, "#b3b8ba", dead * 0.7)); body.addColorStop(1, belly);
        g.fillStyle = fx.mix(b, "#8d9499", dead * 0.7); const w = Math.sin(tail) * 5 * (1 - dead); g.beginPath(); g.moveTo(-L * 0.8, 0); g.lineTo(-L * 1.25, -hgt * 0.95 + w); g.lineTo(-L * 1.1, w); g.lineTo(-L * 1.25, hgt * 0.95 + w); g.fill(); g.beginPath(); g.moveTo(-L * 0.25, -hgt * 0.8); g.lineTo(-L * 0.1, -hgt * 1.5); g.lineTo(L * 0.3, -hgt * 0.75); g.fill();
        g.fillStyle = body; g.beginPath(); g.moveTo(L, 0); g.quadraticCurveTo(L * 0.4, -hgt * 1.5, -L * 0.85, 0); g.quadraticCurveTo(L * 0.4, hgt * 1.5, L, 0); g.fill();
        if (kind === "forel") { g.fillStyle = SKIN.forel[2]; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(-L * 0.4 + i * L * 0.22, -1 + (i % 2) * 3, 1.5, 0, 6.283); g.fill(); } }
        if (kind === "naqqa") { g.strokeStyle = b; g.lineWidth = 1.4; g.beginPath(); g.moveTo(L * 0.95, 1); g.quadraticCurveTo(L * 1.3, -4, L * 1.45, 6); g.moveTo(L * 0.9, 3); g.quadraticCurveTo(L * 1.1, 8, L * 1.2, 13); g.stroke(); }
        g.fillStyle = "#fff"; g.beginPath(); g.arc(L * 0.66, -hgt * 0.22, 2.7, 0, 6.283); g.fill(); g.fillStyle = "#10161a"; g.beginPath(); g.arc(L * 0.7, -hgt * 0.22, 1.5, 0, 6.283); g.fill(); g.restore();
    }
    function boat(g, x, o, t, hot) {
        const y = TOP - 4 + Math.sin(t * 1.8) * 1.6; g.strokeStyle = "#16242e"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, Y(o)); g.stroke();
        g.save(); g.translate(x, y); if (hot) g.scale(1.08, 1.08);
        const h = g.createLinearGradient(0, -16, 0, 9); h.addColorStop(0, "#ffb347"); h.addColorStop(1, "#c4551c"); g.fillStyle = h; g.beginPath(); g.moveTo(-42, -13); g.lineTo(46, -13); g.quadraticCurveTo(38, 9, 24, 9); g.lineTo(-30, 9); g.quadraticCurveTo(-40, 6, -42, -13); g.fill(); g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(-41, -13, 85, 3);
        g.fillStyle = "#f2f5f6"; draw.roundRect(g, -28, -34, 30, 21, 4); g.fill(); g.fillStyle = "#34617c"; g.fillRect(-23, -30, 9, 9); g.fillRect(-11, -30, 9, 9); g.strokeStyle = "#5c6b74"; g.lineWidth = 3; g.beginPath(); g.moveTo(14, -13); g.lineTo(14, -40); g.lineTo(0, -44); g.stroke(); g.restore();
        g.fillStyle = "#ffd34d"; g.strokeStyle = "#3b2c00"; g.lineWidth = 2; g.beginPath(); g.arc(x, Y(o), 9, 0, 6.283); g.fill(); g.stroke(); g.fillStyle = "#3b2c00"; g.beginPath(); g.arc(x, Y(o), 3, 0, 6.283); g.fill();
    }
    function aerator(g, km, t, hot) {
        const x = X(km); g.fillStyle = "#6c7a83"; g.beginPath(); g.moveTo(x - 20, BED); g.lineTo(x - 13, TOP - 14); g.lineTo(x + 10, TOP - 14); g.lineTo(x + 26, BED); g.globalAlpha = 0.5; g.fill(); g.globalAlpha = 1; g.fillStyle = hot ? "#e8f3f8" : "#b9c5cb"; g.fillRect(x - 18, TOP - 20, 36, 10);
        for (let i = 0; i < 34; i++) { const q = (t * (0.3 + (i % 5) * 0.05) + i * 0.137) % 1; g.fillStyle = `rgba(255,255,255,${0.75 * (1 - q)})`; g.beginPath(); g.arc(x + 14 + q * 46 + (i % 7) * 4, BED - 20 - q * (BED - TOP - 40) + 9 * Math.sin(i + t * 3), 2 + (i % 4), 0, 6.283); g.fill(); }
    }
    return {background: (g, T) => g.drawImage(land(season(T)), 0, 0, W, H), compute, river, curve, town, fish, boat, aerator};
}
