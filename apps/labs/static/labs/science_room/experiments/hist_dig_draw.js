// «Qazıntı və yaş» rəsmləri: torpaq teksturaları (bir dəfə çəkilir), qablar və kiçik tapıntılar, alətlər.
import {MAX_DEPTH, UNITS, WIDTH, seeded} from "./hist_dig_model.js";

// Qab profilləri: [radius, hündürlük] 0…1, aşağıdan yuxarı.
const PROFILE = {
    black: [[0.30, 0], [0.44, 0.08], [0.66, 0.3], [0.70, 0.44], [0.56, 0.62], [0.46, 0.74], [0.50, 0.92], [0.56, 1]],
    grey: [[0.22, 0], [0.34, 0.07], [0.50, 0.26], [0.50, 0.42], [0.34, 0.6], [0.18, 0.72], [0.17, 0.9], [0.23, 1]],
    red: [[0.26, 0], [0.30, 0.07], [0.62, 0.26], [0.86, 0.5], [0.94, 0.62], [0.90, 0.7]],
    sgraffito: [[0.30, 0], [0.31, 0.14], [0.50, 0.24], [0.76, 0.46], [0.88, 0.78]],
    blue: [[0.24, 0], [0.24, 0.1], [0.46, 0.2], [0.62, 0.5], [0.70, 0.9]],
    pithos: [[0.20, 0], [0.34, 0.1], [0.60, 0.4], [0.62, 0.62], [0.42, 0.84], [0.40, 0.92], [0.48, 1]],
};
const CLAY = {black: ["#2b2a2c", "#6d6a6c"], grey: ["#6d6f70", "#b3b4b0"], red: ["#8e3f28", "#d47c56"], sgraffito: ["#7d8a3c", "#dcc772"], blue: ["#c9d3d8", "#ffffff"], pithos: ["#8a5c3a", "#cf9b69"]};

export function createDraw(kit) {
    const {draw, fx} = kit, {mix, rgba} = fx;
    const canvasOf = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

    /** Qab: (x, y) dibin mərkəzi, h — hündürlük (px). broken — yalnız aşağı parça və qırıqlar. */
    function vessel(g, type, x, y, h, {broken = false, dirt = 0} = {}) {
        const P = PROFILE[type], [dark, light] = CLAY[type], R = h * (type === "red" || type === "sgraffito" ? 0.92 : type === "blue" ? 0.8 : 0.72);
        const top = P[P.length - 1], wide = Math.max(...P.map(p => p[0])) * R, rimY = -top[1] * h;
        g.save(); g.translate(x, y);
        const body = () => {
            g.beginPath(); g.moveTo(-P[0][0] * R, 0);
            for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i]; g.quadraticCurveTo(-a[0] * R - (b[0] - a[0]) * R * 0.2, -(a[1] + b[1]) / 2 * h, -b[0] * R, -b[1] * h); }
            g.lineTo(top[0] * R, rimY);
            for (let i = P.length - 1; i > 0; i--) { const a = P[i], b = P[i - 1]; g.quadraticCurveTo(b[0] * R + (a[0] - b[0]) * R * 0.2, -(a[1] + b[1]) / 2 * h, b[0] * R, -b[1] * h); }
            g.closePath();
        };
        if (broken) { g.beginPath(); g.moveTo(-wide * 1.4, 6); g.lineTo(-wide * 1.4, -h * 0.34); for (let i = 0; i <= 6; i++) g.lineTo(-wide + i * wide / 3, -h * (i % 2 ? 0.52 : 0.3)); g.lineTo(wide * 1.4, 6); g.closePath(); g.clip(); }
        if (type === "grey" && !broken) {                                                  // uzun nov və qulp
            g.strokeStyle = mix(dark, light, 0.35); g.lineCap = "round"; g.lineWidth = h * 0.05; g.beginPath(); g.moveTo(-0.16 * R, -0.92 * h); g.quadraticCurveTo(-0.75 * R, -0.95 * h, -0.5 * R, -0.42 * h); g.stroke();
            g.fillStyle = mix(dark, light, 0.6); g.beginPath(); g.moveTo(0.14 * R, -0.98 * h); g.lineTo(0.98 * R, -1.06 * h); g.lineTo(1.0 * R, -0.99 * h); g.quadraticCurveTo(0.5 * R, -0.86 * h, 0.12 * R, -0.76 * h); g.closePath(); g.fill();
        }
        if (type === "black" && !broken) { g.strokeStyle = dark; g.lineWidth = h * 0.07; g.beginPath(); g.moveTo(0.5 * R, -0.85 * h); g.quadraticCurveTo(1.0 * R, -0.8 * h, 0.66 * R, -0.42 * h); g.stroke(); }
        body();
        const gr = g.createLinearGradient(-wide, 0, wide, 0);
        gr.addColorStop(0, mix(dark, "#000000", 0.15)); gr.addColorStop(0.3, light); gr.addColorStop(0.55, mix(dark, light, 0.55)); gr.addColorStop(1, mix(dark, "#000000", 0.3));
        g.fillStyle = gr; g.fill();
        g.save(); g.clip(); decor(g, type, R, h, wide); g.restore();
        // ağız: içi görünən ellips
        const rr = top[0] * R; g.fillStyle = mix(dark, "#000000", 0.35); g.beginPath(); g.ellipse(0, rimY, rr, Math.max(2, rr * 0.2), 0, 0, 6.283); g.fill();
        g.strokeStyle = mix(light, "#ffffff", 0.25); g.lineWidth = Math.max(1, h * 0.018); g.stroke();
        if (dirt > 0) { g.globalAlpha = dirt; g.fillStyle = "#7a6345"; body(); g.fill(); g.globalAlpha = 1; }
        g.restore();
    }
    function decor(g, type, R, h, wide) {
        g.lineWidth = Math.max(1, h * 0.018); g.lineCap = "butt";
        const band = (yy, fn) => { for (let i = -6; i <= 6; i++) fn(i * wide / 6, -yy * h, i); };
        if (type === "black") {
            g.strokeStyle = "#e9e3d4"; g.beginPath(); band(0.36, (x, y, i) => (i === -6 ? g.moveTo(x, y) : g.lineTo(x, y + (i % 2 ? -h * 0.07 : h * 0.03)))); g.stroke();
            for (const yy of [0.26, 0.5]) { g.beginPath(); g.moveTo(-wide, -yy * h); g.lineTo(wide, -yy * h); g.stroke(); }
            g.fillStyle = "#e9e3d4"; band(0.56, (x, y) => { g.beginPath(); g.arc(x, y, h * 0.014, 0, 6.283); g.fill(); });
        } else if (type === "grey") { g.strokeStyle = "rgba(255,255,255,.28)"; for (let yy = 0.12; yy < 0.6; yy += 0.06) { g.beginPath(); g.moveTo(-wide, -yy * h); g.lineTo(wide, -yy * h); g.stroke(); } }
        else if (type === "red") { g.fillStyle = "rgba(255,225,190,.16)"; g.fillRect(-wide, -0.5 * h, wide * 2, h * 0.05); g.strokeStyle = "rgba(70,20,10,.45)"; g.beginPath(); g.moveTo(-wide, -0.56 * h); g.lineTo(wide, -0.56 * h); g.stroke(); }
        else if (type === "sgraffito") {
            for (const [a, b, c] of [[-0.5, 0.55, "#5f9a52"], [0.1, 0.4, "#5f9a52"], [0.55, 0.62, "#b5722c"], [-0.2, 0.66, "#b5722c"]]) { g.fillStyle = rgba(c, 0.6); g.beginPath(); g.ellipse(a * wide, -b * h, wide * 0.2, h * 0.13, 0.3, 0, 6.283); g.fill(); }
            g.strokeStyle = "#5a3517"; g.beginPath(); band(0.6, (x, y, i) => { g.moveTo(x, y + h * 0.05); g.quadraticCurveTo(x + wide / 12, y - h * 0.1, x + wide / 6, y + h * 0.05); }); g.stroke();
        } else if (type === "blue") { g.strokeStyle = "#2f5fa8"; g.beginPath(); band(0.45, (x, y) => { g.moveTo(x + wide * 0.06, y); g.arc(x, y, wide * 0.06, 0, 6.283); g.moveTo(x, y + h * 0.1); g.lineTo(x + wide * 0.08, y + h * 0.18); }); g.moveTo(-wide, -0.78 * h); g.lineTo(wide, -0.78 * h); g.moveTo(-wide, -0.2 * h); g.lineTo(wide, -0.2 * h); g.stroke(); }
        else { g.strokeStyle = "rgba(70,35,15,.5)"; g.lineWidth = h * 0.03; g.beginPath(); g.moveTo(-wide, -0.7 * h); g.lineTo(wide, -0.7 * h); g.stroke(); }
    }

    /** Tapıntı: (x, y) — mərkəz, s — radius (px). */
    function find(g, kind, x, y, s, {broken = false, dirt = 0, year = ""} = {}) {
        const type = {bowl: "sgraffito", dish: "red", jug: "grey", cup: "black"}[kind];
        if (type) { vessel(g, type, x, y + s, s * 2.05, {broken, dirt}); if (broken) shards(g, x, y + s, s, CLAY[type]); return; }
        g.save(); g.translate(x, y); g.scale(s / 20, s / 20); g.lineCap = "round"; g.lineJoin = "round";
        if (broken) { g.beginPath(); g.moveTo(-26, 26); g.lineTo(-26, -4); g.lineTo(-10, -12); g.lineTo(-2, 4); g.lineTo(8, -6); g.lineTo(26, 6); g.lineTo(26, 26); g.closePath(); g.clip(); }
        if (kind === "glass") {
            g.rotate(1.2); g.fillStyle = "rgba(70,140,95,.85)"; g.beginPath(); g.roundRect(-8, -12, 16, 32, 4); g.fill(); g.beginPath(); g.roundRect(-3.5, -24, 7, 14, 2); g.fill();
            g.fillStyle = "rgba(230,255,240,.55)"; g.fillRect(-5, -8, 2.6, 22); g.fillStyle = "#e8e0c8"; g.fillRect(-8, -1, 16, 11);
        } else if (kind === "whorl") {
            const gr = g.createRadialGradient(-5, -5, 2, 0, 0, 18); gr.addColorStop(0, "#d3a071"); gr.addColorStop(1, "#7b4d2c"); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 18, 14, 0, 0, 6.283); g.fill();
            g.fillStyle = "#2f1d12"; g.beginPath(); g.ellipse(0, -1, 4.5, 3.4, 0, 0, 6.283); g.fill(); g.strokeStyle = "rgba(60,30,14,.6)"; g.lineWidth = 1.4; for (let a = 0; a < 6.2; a += 0.52) { g.beginPath(); g.moveTo(Math.cos(a) * 9, Math.sin(a) * 7); g.lineTo(Math.cos(a) * 14, Math.sin(a) * 11); g.stroke(); }
        } else if (kind === "coin") {
            const gr = g.createRadialGradient(-6, -7, 2, 0, 0, 19); gr.addColorStop(0, "#d9b274"); gr.addColorStop(0.55, "#8f7443"); gr.addColorStop(1, "#46614e"); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 18, 0, 6.283); g.fill();
            g.strokeStyle = "rgba(48,34,14,.75)"; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 0, 14.5, 0, 6.283); g.stroke();
            if (year && s > 26) { g.fillStyle = "#2c1f0c"; g.font = draw.font(11, 800); g.textAlign = "center"; g.fillText(year, 0, 4); } else { g.beginPath(); g.moveTo(-8, -4); g.quadraticCurveTo(0, -10, 8, -4); g.moveTo(-9, 2); g.lineTo(9, 2); g.moveTo(-6, 7); g.lineTo(6, 7); g.stroke(); }
        } else if (kind === "beam" || kind === "ash") {
            const n = kind === "beam" ? [[-4, 2, 34, 13, -0.3]] : [[-9, 4, 19, 11, 0.4], [7, 6, 17, 12, -0.5], [0, -6, 18, 11, 0.1]];
            for (const [a, b, w, h, r] of n) { g.save(); g.translate(a, b); g.rotate(r); g.fillStyle = "#1d1a1a"; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 3); g.fill(); g.strokeStyle = "#5c5552"; g.lineWidth = 1; for (let i = -h / 2 + 3; i < h / 2; i += 3) { g.beginPath(); g.moveTo(-w / 2 + 2, i); g.lineTo(w / 2 - 2, i + 0.8); g.stroke(); } g.fillStyle = "rgba(190,190,200,.35)"; g.fillRect(-w / 2 + 2, -h / 2 + 1, w - 6, 1.6); g.restore(); }
        } else if (kind === "bone") {
            g.rotate(-0.35); g.strokeStyle = "#7d6b4c"; g.lineWidth = 11; const shape = () => { g.beginPath(); g.moveTo(-15, 0); g.lineTo(15, 0); g.stroke(); }; shape(); g.strokeStyle = "#e9dcbb"; g.lineWidth = 8; shape();
            for (const [a, b] of [[-17, -4], [-17, 4], [17, -4], [17, 4]]) { g.fillStyle = "#e9dcbb"; g.strokeStyle = "#7d6b4c"; g.lineWidth = 1.3; g.beginPath(); g.arc(a, b, 5.4, 0, 6.283); g.fill(); g.stroke(); }
            g.fillStyle = "#e9dcbb"; g.fillRect(-16, -3.6, 32, 7.2);
        } else if (kind === "pin") {
            g.rotate(-0.5); g.strokeStyle = "#3f6b58"; g.lineWidth = 5; g.beginPath(); g.moveTo(-22, 0); g.lineTo(12, 0); g.stroke(); g.strokeStyle = "#a88a4e"; g.lineWidth = 2; g.beginPath(); g.moveTo(-20, -1); g.lineTo(12, -1); g.stroke();
            g.fillStyle = "#58806a"; g.beginPath(); g.arc(17, 0, 7, 0, 6.283); g.fill(); g.fillStyle = "#c2a263"; g.beginPath(); g.arc(15, -2, 2.6, 0, 6.283); g.fill();
        } else if (kind === "seeds") {
            const rnd = seeded(5); for (let i = 0; i < 17; i++) { g.save(); g.translate((rnd() - 0.5) * 32, (rnd() - 0.3) * 20); g.rotate(rnd() * 3); g.fillStyle = i % 3 ? "#2a2320" : "#4b3a2b"; g.beginPath(); g.ellipse(0, 0, 5.4, 3, 0, 0, 6.283); g.fill(); g.strokeStyle = "rgba(210,190,160,.45)"; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-4, 0); g.lineTo(4, 0); g.stroke(); g.restore(); }
            g.strokeStyle = "#d9c79c"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-18, -8); g.quadraticCurveTo(-6, -2, 0, 10); g.moveTo(16, -9); g.quadraticCurveTo(8, 0, 11, 12); g.moveTo(5, -10); g.quadraticCurveTo(-3, 2, -11, 11); g.stroke();
        }
        if (dirt > 0) { g.globalAlpha = dirt * 0.8; g.fillStyle = "#7a6345"; g.beginPath(); g.ellipse(0, 6, 19, 11, 0, 0, 6.283); g.fill(); }
        g.restore();
    }
    function shards(g, x, y, s, c) {
        for (const [a, b, r] of [[-1.15, -0.12, 0.4], [1.1, -0.1, 2], [0.7, 0.05, 1.1]]) { g.save(); g.translate(x + a * s, y + b * s); g.rotate(r); g.fillStyle = mix(c[0], c[1], 0.5); g.beginPath(); g.moveTo(-s * 0.26, s * 0.1); g.lineTo(s * 0.05, -s * 0.22); g.lineTo(s * 0.28, s * 0.12); g.closePath(); g.fill(); g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 1; g.stroke(); g.restore(); }
    }

    /** Fırça / mala; ucu (x, y)-də. */
    function tool(g, name, x, y, {tilt = 0, s = 1} = {}) {
        g.save(); g.translate(x, y); g.rotate(tilt); g.scale(s, s);
        const wood = g.createLinearGradient(-6, 0, 6, 0); wood.addColorStop(0, "#8a4f25"); wood.addColorStop(0.45, "#e0a566"); wood.addColorStop(1, "#7a431d");
        if (name === "brush") {
            g.fillStyle = "#d9b97c"; g.beginPath(); g.moveTo(-13, -30); g.lineTo(13, -30); g.quadraticCurveTo(19, -12, 15, 0); g.quadraticCurveTo(0, 4, -15, 0); g.quadraticCurveTo(-19, -12, -13, -30); g.fill();
            g.strokeStyle = "rgba(110,74,30,.55)"; g.lineWidth = 1; for (let i = -12; i <= 12; i += 3) { g.beginPath(); g.moveTo(i * 0.9, -29); g.lineTo(i * 1.2, 0); g.stroke(); }
            g.fillStyle = "#b9bfc4"; g.beginPath(); g.roundRect(-14, -42, 28, 14, 2); g.fill(); g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(-9, -42, 4, 14);
            g.fillStyle = wood; g.beginPath(); g.moveTo(-9, -42); g.quadraticCurveTo(-4, -60, -6, -92); g.quadraticCurveTo(0, -100, 6, -92); g.quadraticCurveTo(4, -60, 9, -42); g.closePath(); g.fill();
        } else {
            const st = g.createLinearGradient(-14, 0, 14, 0); st.addColorStop(0, "#77828b"); st.addColorStop(0.45, "#eef2f4"); st.addColorStop(1, "#69747d");
            g.fillStyle = st; g.beginPath(); g.moveTo(0, 0); g.lineTo(-17, -30); g.quadraticCurveTo(-14, -42, 0, -44); g.quadraticCurveTo(14, -42, 17, -30); g.closePath(); g.fill(); g.strokeStyle = "rgba(40,50,58,.5)"; g.lineWidth = 1; g.stroke();
            g.strokeStyle = "#7d8890"; g.lineWidth = 5; g.beginPath(); g.moveTo(0, -42); g.lineTo(0, -56); g.stroke(); g.fillStyle = wood; g.beginPath(); g.roundRect(-7, -98, 14, 44, 7); g.fill();
        }
        g.restore();
    }

    /** Xəndəyin arxa divarı: bütün qatlar öz teksturası ilə (2× kətan). */
    function wall(site, w, h) {
        const c = canvasOf(w * 2, h * 2), g = c.getContext("2d"), kx = w / WIDTH, ky = h / MAX_DEPTH, rnd = seeded(site.seed * 97 + 5);
        g.scale(2, 2);
        g.fillStyle = UNITS.S.color; g.fillRect(0, 0, w, h);
        const area = (i, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); for (let x = 0; x <= WIDTH; x += 5) g.lineTo(x * kx, site.boundary(i, x) * ky); g.lineTo(w, 0); g.closePath(); g.fill(); };
        ["L5", "L4", "L3"].forEach((u, n) => area(4 - n, UNITS[u].color));
        for (let i = 2; i < 5; i++) { g.strokeStyle = "rgba(50,34,20,.3)"; g.lineWidth = 1.4; g.beginPath(); for (let x = 0; x <= WIDTH; x += 5) g.lineTo(x * kx, site.boundary(i, x) * ky); g.stroke(); }
        // quyu
        g.fillStyle = UNITS.P.color;
        for (let d = 58; d < 184; d += 0.5) { let a = null, b = null; for (let x = site.pit.x - 62; x <= site.pit.x + 62; x += 0.5) if (site.inPit(x, d)) { a ??= x; b = x; } if (a != null) g.fillRect(a * kx, d * ky, (b - a) * kx, ky * 0.5 + 0.7); }
        area(1, UNITS.L2.color); g.strokeStyle = "rgba(50,34,20,.35)"; g.beginPath(); for (let x = 0; x <= WIDTH; x += 5) g.lineTo(x * kx, site.boundary(1, x) * ky); g.stroke();
        area(0, UNITS.L1.color);
        // dənələr
        for (let i = 0; i < 9000; i++) {
            const x = rnd() * WIDTH, d = rnd() * MAX_DEPTH, u = site.unitAt(x, d), q = rnd(), s = 0.5 + rnd() * 1.5;
            g.fillStyle = q < 0.5 ? "rgba(30,18,8,.22)" : "rgba(255,240,210,.18)";
            if (u === "L2" && q > 0.93) g.fillStyle = "rgba(250,246,232,.85)";
            if (u === "L3") g.fillStyle = q < 0.45 ? "rgba(24,18,18,.6)" : q > 0.86 ? "rgba(206,92,52,.8)" : "rgba(120,60,40,.4)";
            if (u === "P" && q > 0.8) g.fillStyle = q > 0.9 ? "rgba(214,186,130,.7)" : "rgba(15,12,12,.7)";
            g.beginPath(); g.ellipse(x * kx, d * ky, s * 1.3, s, rnd() * 3, 0, 6.283); g.fill();
        }
        for (let i = 0; i < 34; i++) {                                                     // yanğın qatında kül zolaqları və kərpic
            const x = rnd() * WIDTH, a = site.boundary(1, x), b = site.boundary(2, x), d = a + (b - a) * (0.2 + rnd() * 0.6); if (site.unitAt(x, d) !== "L3" || site.unitAt(x + 18, d) !== "L3" || site.unitAt(x - 18, d) !== "L3") continue;
            g.fillStyle = i % 3 ? "rgba(26,20,20,.65)" : "#b5583a"; g.beginPath(); if (i % 3) g.ellipse(x * kx, d * ky, 14 + rnd() * 18, 3 + rnd() * 3, 0, 0, 6.283); else g.roundRect(x * kx, d * ky, 13 + rnd() * 9, 8, 2); g.fill();
        }
        for (let i = 0; i < 90; i++) { const x = rnd() * WIDTH, d = 8 + rnd() * (MAX_DEPTH - 8); stone(g, x * kx, d * ky, 2 + rnd() * 5, rnd); }
        g.strokeStyle = "rgba(225,205,160,.5)"; g.lineWidth = 1; for (let i = 0; i < 46; i++) { const x = rnd() * w; g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + (rnd() - 0.5) * 22, 26, x + (rnd() - 0.5) * 34, 24 + rnd() * 46); g.stroke(); }
        const sh = g.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, "rgba(20,12,6,.02)"); sh.addColorStop(1, "rgba(20,12,6,.24)"); g.fillStyle = sh; g.fillRect(0, 0, w, h);
        return c;
    }
    function stone(g, x, y, r, rnd) {
        const t = rnd(); g.fillStyle = mix("#8d8577", "#cfc6b2", t); g.beginPath(); g.ellipse(x, y, r * 1.3, r, t, 0, 6.283); g.fill();
        g.fillStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.35, r * 0.6, r * 0.35, t, 0, 6.283); g.fill();
    }
    /** Açılmamış torpağın ön üzü: qatlar görünmür. */
    function block(w, h) {
        const c = canvasOf(w * 2, h * 2), g = c.getContext("2d"), rnd = seeded(31); g.scale(2, 2);
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#6a5239"); gr.addColorStop(1, "#40311f"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 5200; i++) { g.fillStyle = rnd() < 0.55 ? "rgba(0,0,0,.16)" : "rgba(235,205,160,.09)"; const s = 0.6 + rnd() * 2.2; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, s * 1.4, s, 0, 0, 6.283); g.fill(); }
        for (let i = 0; i < 46; i++) { g.globalAlpha = 0.45; stone(g, rnd() * w, rnd() * h, 3 + rnd() * 6, rnd); } g.globalAlpha = 1;
        g.strokeStyle = "rgba(255,230,190,.05)"; g.lineWidth = 7; for (let i = 0; i < 60; i++) { const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 30, y + 8, x + 58, y - 4); g.stroke(); }
        return c;
    }
    /** Səhər mənzərəsi: səma, dağlar, çinar, çadır. */
    function landscape(W, ground) {
        const c = canvasOf(W * 2, (ground + 40) * 2), g = c.getContext("2d"), rnd = seeded(12); g.scale(2, 2);
        const sky = g.createLinearGradient(0, 0, 0, ground); sky.addColorStop(0, "#8fbccf"); sky.addColorStop(0.65, "#f4e3c3"); sky.addColorStop(1, "#f2cf9d"); g.fillStyle = sky; g.fillRect(0, 0, W, ground + 40);
        const sun = g.createRadialGradient(1010, 78, 4, 1010, 78, 150); sun.addColorStop(0, "rgba(255,250,228,.95)"); sun.addColorStop(0.14, "rgba(255,238,196,.7)"); sun.addColorStop(1, "rgba(255,238,196,0)"); g.fillStyle = sun; g.fillRect(820, 0, 380, ground);
        const ridge = (base, amp, col, f, p) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, ground + 40); for (let x = 0; x <= W; x += 8) g.lineTo(x, base - amp * (Math.sin(x / f + p) * 0.6 + Math.sin(x / (f * 0.41) + p * 2) * 0.3 + Math.sin(x / (f * 0.17)) * 0.1)); g.lineTo(W, ground + 40); g.fill(); };
        ridge(98, 30, "#a9b9bd", 170, 1); ridge(122, 20, "#8fa394", 120, 2.4); ridge(146, 11, "#8a9566", 90, 0.4);
        g.fillStyle = "#7d8a4e"; g.fillRect(0, ground - 14, W, 60);
        for (const [x, s] of [[64, 1], [138, 0.72], [716, 0.8]]) { g.fillStyle = "#6a5138"; g.fillRect(x - 4 * s, ground - 62 * s, 8 * s, 56 * s); for (let i = 0; i < 26; i++) { g.fillStyle = rgba(mix("#4f6b3a", "#8ba456", rnd()), 0.9); g.beginPath(); g.arc(x + (rnd() - 0.5) * 74 * s, ground - (62 + rnd() * 50) * s, (9 + rnd() * 9) * s, 0, 6.283); g.fill(); } }
        for (let i = 0; i < 900; i++) { const x = rnd() * W, y = ground - 14 + rnd() * 14, l = 3 + rnd() * 8; g.strokeStyle = rnd() < 0.5 ? "rgba(88,104,48,.8)" : "rgba(168,172,92,.8)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 5, y - l); g.stroke(); }
        return c;
    }
    /** Kağız vərəq. */
    function paper(g, x, y, w, h, {tone = "#fbf5e6", lines = false} = {}) {
        g.fillStyle = "rgba(20,12,6,.25)"; draw.roundRect(g, x + 4, y + 6, w, h, 8); g.fill();
        g.fillStyle = tone; draw.roundRect(g, x, y, w, h, 8); g.fill(); g.strokeStyle = "rgba(90,66,36,.35)"; g.lineWidth = 1; g.stroke();
        if (lines) { g.strokeStyle = "rgba(70,110,150,.13)"; g.beginPath(); for (let i = y + 50; i < y + h - 8; i += 22) { g.moveTo(x + 10, i); g.lineTo(x + w - 10, i); } g.stroke(); }
    }
    function text(g, s, x, y, {size = 14, weight = 600, color = "#3a2a18", align = "left"} = {}) { g.font = draw.font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); }
    /** Sətirlərə bölüb yaz; son sətrin y-ni qaytarır. */
    function para(g, s, x, y, w, {size = 14, weight = 500, color = "#4b3a26", lh = size * 1.35, align = "left"} = {}) {
        g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; let line = "";
        for (const word of s.split(" ")) { const t = line ? line + " " + word : word; if (g.measureText(t).width > w && line) { g.fillText(line, x, y); y += lh; line = word; } else line = t; }
        g.fillText(line, x, y); return y;
    }
    function button(g, r, label, {on = false, hover = false, off = false, swatch, size = 14} = {}) {
        g.fillStyle = off ? "#e3dac6" : on ? "#7a3f1d" : hover ? "#fff" : "#f3e8cf"; draw.roundRect(g, r.x, r.y, r.w, r.h, 8); g.fill(); g.strokeStyle = on ? "#4e2610" : "rgba(110,76,36,.55)"; g.lineWidth = 1.4; g.stroke();
        if (swatch) { g.fillStyle = swatch; draw.roundRect(g, r.x + 7, r.y + 8, 18, r.h - 16, 4); g.fill(); g.strokeStyle = "rgba(40,24,10,.5)"; g.lineWidth = 1; g.stroke(); }
        text(g, label, swatch ? r.x + 32 : r.x + r.w / 2, r.y + r.h / 2 + size * 0.36, {size, weight: 700, color: off ? "#7d725f" : on ? "#fff3dc" : "#40280f", align: swatch ? "left" : "center"});
    }
    return {vessel, find, tool, wall, block, landscape, paper, text, para, button, canvasOf};
}
