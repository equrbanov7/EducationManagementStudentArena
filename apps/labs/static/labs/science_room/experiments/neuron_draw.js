// Neyronun impulsu — rəsm: qaranlıq sahədə işıqlanan neyron (soma, dendritlər, akson, mielin,
// uclar), elektrodlar, ossiloskop ekranı və böyüdülmüş membran pəncərəsi.
import * as M from "./neuron_model.js";
export const SOMA = {x: 196, y: 232, r: 54};
export const MEM = {x: 28, y: 416, w: 548, h: 288};
export const SCOPE = {x: 592, y: 416, w: 580, h: 288, sx: 650, sy: 434, sw: 504, sh: 218};
export const TRIG = {x: 92, y: 116};
export const CH = {e1: "#ffd45e", e2: "#7fe3ff", soma: "#8dffb0", na: "#ffa24d", k: "#6db4ff"};
const TAU = Math.PI * 2, X0 = 256, X1 = 1064;

// aksonun yolu: uzunluğa görə bərabər addımlı cədvəl
const PATH = (() => {
    const f = u => [X0 + (X1 - X0) * u, 240 + 24 * Math.sin(u * 5.4 + 0.5) - 14 * Math.sin(u * 11) * u], raw = Array.from({length: 401}, (_, i) => f(i / 400)), len = [0];
    for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    const out = []; let j = 0;
    for (let i = 0; i <= 200; i++) { const s = (len[400] * i) / 200; while (j < 399 && len[j + 1] < s) j++; const k = (s - len[j]) / (len[j + 1] - len[j]); out.push([raw[j][0] + (raw[j + 1][0] - raw[j][0]) * k, raw[j][1] + (raw[j + 1][1] - raw[j][1]) * k]); }
    return out;
})();
/** x mm → səhnə nöqtəsi. */
export function axonPoint(mm) { const u = Math.max(0, Math.min(200, (mm / M.AXON) * 200)), i = Math.min(199, Math.floor(u)), f = u - i, a = PATH[i], b = PATH[i + 1]; return {x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f}; }
export function nearestMm(px) { let best = 0, d = 1e9; PATH.forEach((p, i) => { const q = Math.abs(p[0] - px); if (q < d) { d = q; best = i; } }); return (best / 200) * M.AXON; }

export function createDraw(kit) {
    const {draw, fx} = kit, {mix, rgba, clamp} = fx, cache = {};
    const text = (g, s, x, y, size = 14, color = "#e9f2ff", align = "left", weight = 650) => { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };
    let glowSprite = null;
    const glow = () => { if (!glowSprite) { glowSprite = document.createElement("canvas"); glowSprite.width = glowSprite.height = 128; const q = glowSprite.getContext("2d"), r = q.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,250,225,1)"); r.addColorStop(0.18, "rgba(255,221,130,.75)"); r.addColorStop(0.5, "rgba(255,150,70,.22)"); r.addColorStop(1, "rgba(255,120,60,0)"); q.fillStyle = r; q.fillRect(0, 0, 128, 128); } return glowSprite; };
    const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

    function dendrites() {
        const rnd = seeded(29), segs = [];
        const grow = (x, y, a, w, n, depth) => {
            for (let i = 0; i < n; i++) {
                a += (rnd() - 0.5) * 0.42; const l = 7 + rnd() * 5, nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
                if (nx < 16 || ny < 66 || ny > 398) return;
                segs.push([x, y, nx, ny, w]); x = nx; y = ny; w = Math.max(1.3, w * 0.955);
                if (w < 7 && rnd() > 0.72) segs.push([x, y, x + Math.cos(a + 1.4) * 6 * (rnd() > 0.5 ? 1 : -1), y + Math.sin(a + 1.4) * 6 * (rnd() > 0.5 ? 1 : -1), 1.6]);
                if (depth < 4 && i > n * 0.35 && rnd() > 0.83) grow(x, y, a + (rnd() > 0.5 ? 1 : -1) * (0.5 + rnd() * 0.5), w * 0.72, Math.round(n * 0.75), depth + 1);
            }
        };
        for (const [a, w, n] of [[2.5, 22, 17], [3.25, 25, 18], [3.95, 20, 17], [4.75, 19, 18], [1.7, 21, 18], [5.45, 14, 13], [0.95, 14, 14]]) grow(SOMA.x + Math.cos(a) * 40, SOMA.y + Math.sin(a) * 38, a, w, n, 0);
        return segs;
    }
    /** Boru kimi görünüş: tünd kənar, gövdə, işıqlı xətt. */
    function tubes(g, segs, base) {
        g.lineCap = "round";
        for (const [k, c, off] of [[1.25, mix(base, "#1a0b24", 0.72), 0], [1, mix(base, "#3b1430", 0.32), 0], [0.62, base, 0.14], [0.22, mix(base, "#fff3da", 0.72), 0.24]]) {
            g.strokeStyle = c;
            for (const [a, b, x, y, w] of segs) { g.lineWidth = Math.max(0.7, w * k); g.beginPath(); g.moveTo(a - w * off, b - w * off); g.lineTo(x - w * off, y - w * off); g.stroke(); }
        }
    }
    function pathSegs(a, b, w) { const out = []; for (let i = a; i < b; i++) out.push([PATH[i][0], PATH[i][1], PATH[i + 1][0], PATH[i + 1][1], w]); return out; }
    function terminals() {
        const segs = [], bulbs = [], [x, y] = PATH[200];
        for (const [dx, dy] of [[72, -92], [92, -38], [96, 22], [70, 80]]) { let px = x, py = y; for (let i = 1; i <= 12; i++) { const t = i / 12, nx = x + dx * t, ny = y + dy * t * t * (2.2 - 1.2 * t); segs.push([px, py, nx, ny, 9 - 5 * t]); px = nx; py = ny; } bulbs.push([px, py]); }
        return {segs, bulbs};
    }
    const TERM = terminals();
    function paint(g, myelin, W, H) {
        const bg = g.createRadialGradient(420, 210, 60, 560, 300, 860); bg.addColorStop(0, "#1f2f57"); bg.addColorStop(0.5, "#121c3a"); bg.addColorStop(1, "#080d1e"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
        const rnd = seeded(5);
        for (let i = 0; i < 46; i++) { const x = rnd() * W, y = rnd() * 420, r = 8 + rnd() * 44, c = ["80,130,210", "190,90,140", "70,170,170"][i % 3], q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${c},${0.03 + rnd() * 0.07})`); q.addColorStop(0.8, `rgba(${c},.03)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
        // uzaqdakı bulanıq neyron lifləri
        for (let i = 0; i < 7; i++) { g.strokeStyle = `rgba(150,110,170,${0.05 + rnd() * 0.05})`; g.lineWidth = 5 + rnd() * 12; g.beginPath(); const y = 80 + rnd() * 320; g.moveTo(-20, y); g.bezierCurveTo(300, y - 120 + rnd() * 240, 800, y - 120 + rnd() * 240, W + 20, y - 60 + rnd() * 120); g.stroke(); }
        const base = "#f08a62";
        tubes(g, dendrites(), base);
        tubes(g, [...pathSegs(0, 200, myelin ? 11 : 15), ...TERM.segs], base);
        // akson təpəciyi
        tubes(g, Array.from({length: 10}, (_, i) => [SOMA.x + 34 + i * 4, SOMA.y + 6 + i * 0.4, SOMA.x + 38 + i * 4, SOMA.y + 6.4 + i * 0.4, 44 - i * 3]), base);
        for (const [x, y] of TERM.bulbs) { const q = g.createRadialGradient(x - 4, y - 4, 1, x, y, 13); q.addColorStop(0, "#ffe9cf"); q.addColorStop(0.4, base); q.addColorStop(1, "#6d2b3c"); g.fillStyle = q; g.beginPath(); g.arc(x, y, 12, 0, TAU); g.fill(); }
        // soma
        g.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * TAU, r = SOMA.r * (1 + 0.06 * Math.sin(3 * a + 1) + 0.05 * Math.sin(5 * a)), x = SOMA.x + Math.cos(a) * r, y = SOMA.y + Math.sin(a) * r * 0.93; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
        const s = g.createRadialGradient(SOMA.x - 20, SOMA.y - 24, 4, SOMA.x, SOMA.y, SOMA.r * 1.05); s.addColorStop(0, "#ffe2bf"); s.addColorStop(0.32, "#f7a477"); s.addColorStop(0.75, "#cf5f4c"); s.addColorStop(1, "#5d2138"); g.fillStyle = s; g.fill();
        const nu = g.createRadialGradient(SOMA.x - 5, SOMA.y - 8, 2, SOMA.x, SOMA.y, 24); nu.addColorStop(0, "#d98fd0"); nu.addColorStop(0.6, "#8c4a94"); nu.addColorStop(1, "rgba(90,35,85,.55)"); g.fillStyle = nu; g.beginPath(); g.ellipse(SOMA.x, SOMA.y, 24, 22, 0.3, 0, TAU); g.fill(); g.fillStyle = "#f6d3f0"; g.beginPath(); g.arc(SOMA.x + 5, SOMA.y - 3, 5, 0, TAU); g.fill();
        if (myelin) for (let i = 0; i < M.NODES; i++) {
            const a = i * 10 + 1.4, b = (i + 1) * 10 - 1.4, pts = Array.from({length: 9}, (_, k) => axonPoint(((a + ((b - a) * k) / 8) / 200) * M.AXON));
            const line = (w, c, o) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); pts.slice(1, 8).forEach((p, k) => (k ? g.lineTo(p.x, p.y - o) : g.moveTo(p.x, p.y - o))); g.stroke(); };
            line(32, "#1b2647", -2); line(29, "#7f90b8", 0); line(24, "#b7c4e2", 1.5); line(15, "#dfe7f8", 4); line(5, "#ffffff", 8);
        }
        const dark = {bg: "rgba(9,14,32,.82)", color: "#ffe2cf", size: 14, border: "rgba(255,255,255,.18)"}; draw.tag(g, "Dendritlər", 74, 392, dark); draw.tag(g, "Soma", SOMA.x + 4, SOMA.y + 72, dark);
        text(g, myelin ? "Akson (mielin qişası ilə)" : "Akson (mielinsiz)", 660, 326, 14, "#c9d6f5", "center"); text(g, "Uclar", 1132, 386, 14, "#c9d6f5", "center");
        g.strokeStyle = "rgba(201,214,245,.55)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X0, 346); g.lineTo(X1, 346); g.stroke();
        for (let mm = 0; mm <= 20; mm += 1) { const x = axonPoint(mm).x; g.beginPath(); g.moveTo(x, 346); g.lineTo(x, mm % 5 ? 352 : 357); g.stroke(); if (mm % 5 === 0) text(g, mm ? String(mm) : "0", x, 374, 13, "#c9d6f5", "center"); }
        text(g, "x, mm", 1094, 351, 13, "#c9d6f5");
    }
    function win(g, r, c1, c2) { const q = g.createLinearGradient(0, r.y, 0, r.y + r.h); q.addColorStop(0, c1); q.addColorStop(1, c2); g.fillStyle = "rgba(0,0,0,.4)"; draw.roundRect(g, r.x, r.y + 5, r.w, r.h, 20); g.fill(); g.fillStyle = q; draw.roundRect(g, r.x, r.y, r.w, r.h, 20); g.fill(); g.strokeStyle = "rgba(190,210,255,.28)"; g.lineWidth = 1.5; g.stroke(); }

    return {
        text, TERM,
        base(g, myelin, W, H) { const k = myelin ? "m" : "u"; if (!cache[k]) { const c = document.createElement("canvas"); c.width = W * 1.5; c.height = H * 1.5; const q = c.getContext("2d"); q.scale(1.5, 1.5); paint(q, myelin, W, H); cache[k] = c; } g.drawImage(cache[k], 0, 0, W, H); },
        /** İmpulsun işığı: level(mm) → 0…1. */
        pulse(g, myelin, soma, level) {
            const sp = glow(); g.globalCompositeOperation = "lighter";
            if (soma > 0.02) { g.globalAlpha = Math.min(1, soma); const r = 120 + 40 * soma; g.drawImage(sp, SOMA.x - r, SOMA.y - r, r * 2, r * 2); }
            if (myelin) {
                for (let i = 0; i <= M.NODES; i++) { const a = level(i * (M.AXON / M.NODES)); if (a < 0.03) continue; const p = axonPoint(i * (M.AXON / M.NODES)), r = 16 + 34 * a; g.globalAlpha = Math.min(1, a * 1.1); g.drawImage(sp, p.x - r, p.y - r, r * 2, r * 2); }
            } else for (let i = 0; i < 100; i++) { const a = level((i / 100) * M.AXON); if (a < 0.03) continue; const p = PATH[i * 2], r = 12 + 24 * a; g.globalAlpha = a * 0.45; g.drawImage(sp, p[0] - r, p[1] - r, r * 2, r * 2); }
            const e = level(M.AXON); if (e > 0.05) { g.globalAlpha = Math.min(1, e); for (const [x, y] of TERM.bulbs) g.drawImage(sp, x - 26, y - 26, 52, 52); }
            g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
        },
        /** Şüşə mikropipet: ucu (x, y), yuxarı-sağa uzanır. */
        electrode(g, x, y, c, label, hot, len = 118) {
            g.save(); g.translate(x, y); g.rotate(0.3);
            const q = g.createLinearGradient(-9, 0, 9, 0); q.addColorStop(0, "rgba(255,255,255,.55)"); q.addColorStop(0.4, "rgba(180,210,255,.18)"); q.addColorStop(1, "rgba(255,255,255,.4)");
            g.beginPath(); g.moveTo(0, 0); g.lineTo(-9, -len * 0.62); g.lineTo(-9, -len); g.lineTo(9, -len); g.lineTo(9, -len * 0.62); g.closePath(); g.fillStyle = q; g.fill(); g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 1.2; g.stroke();
            g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -6); g.lineTo(0, -len); g.stroke(); g.restore();
            const hx = x + Math.sin(0.3) * len, hy = y - Math.cos(0.3) * len;
            g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.arc(hx + 1, hy + 3, 20, 0, TAU); g.fill(); const k = g.createRadialGradient(hx - 6, hy - 7, 2, hx, hy, 19); k.addColorStop(0, "#ffffff"); k.addColorStop(0.35, c); k.addColorStop(1, mix(c, "#0a1020", 0.55)); g.fillStyle = k; g.beginPath(); g.arc(hx, hy, 18, 0, TAU); g.fill(); if (hot) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); }
            text(g, label, hx, hy + 5, 14, "#0b1226", "center", 800); g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill();
        },
        handleOf(x, y, len = 118) { return {x: x + Math.sin(0.3) * len, y: y - Math.cos(0.3) * len}; },
        trigger(g, on, hot, t) {
            const {x, y} = TRIG, ex = SOMA.x - 22, ey = SOMA.y - 38;
            g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.moveTo(x + 18, y + 20); g.lineTo(ex - 14, ey - 14); g.stroke(); g.strokeStyle = "#ff6f6f"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x + 18, y + 20); g.lineTo(ex, ey); g.stroke();
            if (on) { g.strokeStyle = "#fff6c8"; g.lineWidth = 2.5; for (let i = 0; i < 5; i++) { const a = i * 1.26 + t * 9; g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex + Math.cos(a) * 9, ey + Math.sin(a) * 9); g.lineTo(ex + Math.cos(a + 0.4) * 19, ey + Math.sin(a + 0.4) * 19); g.stroke(); } }
            const p = hot ? 1 : (Math.sin(t * 3) + 1) / 2; g.strokeStyle = `rgba(255,140,130,${0.25 + 0.4 * p})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 38 + p * 3, 0, TAU); g.stroke();
            const k = g.createRadialGradient(x - 10, y - 12, 3, x, y, 33); k.addColorStop(0, on ? "#fff2d6" : "#ffb7ab"); k.addColorStop(0.5, "#e5483f"); k.addColorStop(1, "#7c1522"); g.fillStyle = k; g.beginPath(); g.arc(x, y, 32, 0, TAU); g.fill();
            g.fillStyle = "#fff"; g.beginPath(); g.moveTo(x + 4, y - 17); g.lineTo(x - 10, y + 3); g.lineTo(x - 1, y + 3); g.lineTo(x - 4, y + 17); g.lineTo(x + 11, y - 4); g.lineTo(x + 1, y - 4); g.closePath(); g.fill();
            draw.tag(g, "Stimul ver", x + 2, y - 54, {bg: "rgba(9,14,32,.82)", color: "#ffd9d2", size: 15, border: "rgba(255,140,130,.5)"});
        },
        // ── ossiloskop ──────────────────────────────────────────────────
        scope(g, o) {
            const S = SCOPE; win(g, S, "#39435a", "#1b2133");
            g.fillStyle = "#06140f"; draw.roundRect(g, S.sx - 6, S.sy - 6, S.sw + 12, S.sh + 12, 8); g.fill();
            const X = t => S.sx + (t / o.span) * S.sw, Y = v => S.sy + 14 + ((50 - v) / 145) * (S.sh - 44);
            g.lineWidth = 1; for (let i = 0; i <= 10; i++) { const x = S.sx + (S.sw * i) / 10; g.strokeStyle = "rgba(120,220,170,.12)"; g.beginPath(); g.moveTo(x, S.sy); g.lineTo(x, S.sy + S.sh); g.stroke(); text(g, kit.fmt((o.span * i) / 10, o.span < 100 ? 1 : 0), clamp(x, S.sx + 2, S.sx + S.sw - 6), S.sy + S.sh + 24, 13, "#c5d3ee", "center"); }
            for (const v of [40, 0, -40, -80]) { g.strokeStyle = v ? "rgba(120,220,170,.14)" : "rgba(120,220,170,.35)"; g.beginPath(); g.moveTo(S.sx, Y(v)); g.lineTo(S.sx + S.sw, Y(v)); g.stroke(); text(g, String(v).replace("-", "−"), S.sx - 11, Y(v) + 5, 13, "#c5d3ee", "right"); }
            text(g, "mV", S.x + 14, S.sy + 12, 13, "#c5d3ee"); text(g, "t, ms", S.x + S.w - 14, S.y + S.h - 10, 13, "#c5d3ee", "right"); text(g, "Ossiloskop", S.x + 16, S.y + S.h - 10, 13, "#e9f2ff", "left", 800);
            g.save(); g.beginPath(); g.rect(S.sx, S.sy, S.sw, S.sh); g.clip();
            const line = (f, c, w, to) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = "round"; g.beginPath(); const n = 420; for (let i = 0; i <= n; i++) { const t = (o.span * i) / n; if (t > to) break; const y = Y(f(t)); if (i) g.lineTo(X(t), y); else g.moveTo(X(t), y); } g.stroke(); };
            for (const q of o.ghosts) if (q.span === o.span) line(t => M.at(q, "V", t), "rgba(141,255,176,.22)", 1.6, o.span);
            if (o.tr) {
                g.strokeStyle = "#ff8f86"; g.lineWidth = 2; g.beginPath(); const b = S.sy + S.sh - 8, n = 500; for (let i = 0; i <= n; i++) { const t = (o.span * i) / n; if (t > o.t) break; const y = b - Math.min(18, M.stimulus(o.tr.o, t) * 0.45); if (i) g.lineTo(X(t), y); else g.moveTo(X(t), y); } g.stroke();
                if (o.show.e2) line(t => M.axonV(o.tr, o.e2, t, o.ax), CH.e2, 2.2, o.t); if (o.show.e1) line(t => M.axonV(o.tr, o.e1, t, o.ax), CH.e1, 2.2, o.t); line(t => M.at(o.tr, "V", t), CH.soma, 2.8, o.t);
                if (o.t < o.span) { const v = M.at(o.tr, "V", o.t); g.fillStyle = "#eafff1"; g.beginPath(); g.arc(X(o.t), Y(v), 4.5, 0, TAU); g.fill(); }
            } else { line(() => -65, CH.soma, 2.4, o.span); }
            g.restore();
            [["soma", CH.soma], [`E1: ${kit.fmt(o.e1, 1)} mm`, CH.e1], [`E2: ${kit.fmt(o.e2, 1)} mm`, CH.e2]].forEach(([s, c], i) => text(g, s, S.sx + 118 + i * 116, S.y + S.h - 10, 13, c, "center", 750));
        },
        // ── membran pəncərəsi ───────────────────────────────────────────
        membrane(g, o) {
            const R = MEM; g.strokeStyle = "rgba(190,210,255,.35)"; g.lineWidth = 1.5; g.setLineDash([5, 6]); g.beginPath(); g.moveTo(SOMA.x - 15, SOMA.y + 48); g.lineTo(R.x + 40, R.y); g.moveTo(SOMA.x + 15, SOMA.y + 48); g.lineTo(R.x + 380, R.y); g.stroke(); g.setLineDash([]);
            win(g, R, "#1d3a5c", "#3a1f3f"); g.save(); draw.roundRect(g, R.x, R.y, R.w, R.h, 20); g.clip();
            const y0 = R.y + 122, a = clamp((o.V + 65) / 105, 0, 1);
            if (a > 0.02) { const q = g.createLinearGradient(0, y0, 0, R.y + R.h); q.addColorStop(0, `rgba(255,190,90,${0.4 * a})`); q.addColorStop(1, "rgba(255,190,90,0)"); g.fillStyle = q; g.fillRect(R.x, y0, R.w, R.h); }
            for (let x = R.x + 6; x < R.x + 432; x += 11) {
                if (o.gaps.some(q => Math.abs(q - x) < 25)) continue;
                const w = Math.sin(x * 0.05 + o.time * 1.4) * 1.6;
                for (const s of [-1, 1]) { g.strokeStyle = "rgba(255,226,176,.55)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 2, y0 + 22 + s * 18 + w); g.lineTo(x - 2.6, y0 + 22 + s * 3 + w); g.moveTo(x + 2, y0 + 22 + s * 18 + w); g.lineTo(x + 2.6, y0 + 22 + s * 3 + w); g.stroke(); g.fillStyle = s < 0 ? "#f3c98b" : "#d99a63"; g.beginPath(); g.arc(x, y0 + 22 + s * 21 + w, 5, 0, TAU); g.fill(); }
            }
            for (const c of o.channels) this.channel(g, c, y0, o);
            for (const p of o.ions) { g.globalAlpha = p.a; g.fillStyle = p.k ? CH.k : CH.na; g.beginPath(); g.arc(p.x, p.y, 5, 0, TAU); g.fill(); g.fillStyle = "rgba(255,255,255,.75)"; g.fillRect(p.x - 2.4, p.y - 0.7, 4.8, 1.4); g.fillRect(p.x - 0.7, p.y - 2.4, 1.4, 4.8); }
            g.globalAlpha = 1;
            text(g, "Hüceyrə xarici: Na⁺ çox", R.x + 18, R.y + 26, 14, "#ffd2a3", "left", 750); text(g, "Hüceyrə daxili: K⁺ çox", R.x + 18, R.y + R.h - 14, 14, "#bcdcff", "left", 750);
            g.fillStyle = "rgba(8,13,30,.62)"; g.fillRect(R.x + 438, R.y, R.w - 438, R.h); g.restore();
            text(g, `${kit.fmt(o.V, 0).replace("-", "−")} mV`, R.x + 493, R.y + 32, 20, mix("#8dffb0", "#ffd45e", a), "center", 800);
            [["m³", o.m ** 3, CH.na, "açılır"], ["h", o.h, "#ff6f6f", "bağlayır"], ["n⁴", o.n ** 4, CH.k, "açılır"]].forEach(([s, v, c, d], i) => { const x = R.x + 450 + i * 33, y = R.y + 60, h = 150; g.fillStyle = "rgba(255,255,255,.1)"; g.fillRect(x, y, 20, h); g.fillStyle = c; g.fillRect(x, y + h * (1 - v), 20, h * v); text(g, s, x + 10, y + h + 20, 15, c, "center", 800); });
            text(g, "darvazaların", R.x + 493, R.y + R.h - 34, 13, "#c5d3ee", "center"); text(g, "açıqlıq payı", R.x + 493, R.y + R.h - 17, 13, "#c5d3ee", "center");
        },
        channel(g, c, y0, o) {
            const x = c.x, na = c.na, col = na ? CH.na : CH.k, block = na ? o.ttx : o.tea, blocked = c.i / 3 + 0.17 <= block, open = clamp(na ? o.m ** 3 : o.n ** 4 * 1.6, 0, 1), gap = 2.5 + 7 * open;
            for (const s of [-1, 1]) { const q = g.createLinearGradient(x + s * gap, 0, x + s * 24, 0); q.addColorStop(0, mix(col, "#1a1020", 0.35)); q.addColorStop(0.5, col); q.addColorStop(1, mix(col, "#1a1020", 0.55)); g.fillStyle = q; g.beginPath(); g.moveTo(x + s * (gap + 3), y0 - 10); g.quadraticCurveTo(x + s * 28, y0 - 12, x + s * 24, y0 + 22); g.quadraticCurveTo(x + s * 28, y0 + 56, x + s * (gap + 3), y0 + 54); g.quadraticCurveTo(x + s * gap, y0 + 22, x + s * (gap + 3), y0 - 10); g.fill(); }
            if (na) { const h = 1 - o.h, by = y0 + 92 - 34 * h, bx = x + 20 * (1 - h); g.strokeStyle = "#ff9d9d"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + 17, y0 + 50); g.quadraticCurveTo(x + 34, y0 + 80, bx, by); g.stroke(); g.fillStyle = "#ff6f6f"; g.beginPath(); g.arc(bx, by, 9, 0, TAU); g.fill(); }
            if (blocked) { const y = na ? y0 - 14 : y0 + 58; g.fillStyle = na ? "#c78bff" : "#7dffcf"; g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13); } g.closePath(); g.fill(); g.strokeStyle = "#0b1226"; g.lineWidth = 1.5; g.stroke(); text(g, na ? "TTX" : "TEA", x, y + (na ? -18 : 28), 13, na ? "#dcb8ff" : "#a6ffe0", "center", 800); }
            else text(g, na ? "Na⁺" : "K⁺", x, y0 - 20, 14, mix(col, "#ffffff", 0.4), "center", 800);
        },
    };
}
