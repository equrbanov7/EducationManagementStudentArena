// DNT ekspertizası — rəsm 1: laboratoriya fonu, termosikler və DNT-nin böyüdülmüş görüntüsü.
export const CYC = {x: 56, y: 268, w: 520, h: 372, scr: {x: 92, y: 404, w: 356, h: 200}, block: {x: 262, y: 322}, btn: {x: 512, y: 540, r: 34}};
export const ZOOM = {x: 612, y: 70, w: 552, h: 392};
export const RACK = {x: 760, y: 640};
export const T_MIN = 30, T_MAX = 100;
const TAU = Math.PI * 2, NUC = ["#ff7d6b", "#ffd166", "#62d2a2", "#6fb7ff"];
export const TC = {den: "#ff7d6b", ann: "#6fb7ff", ext: "#ffd166"};

export function layered(paint, W, H, cache = {}) {
    return (g, key) => {
        if (!cache[key]) { const c = document.createElement("canvas"); c.width = W * 1.5; c.height = H * 1.5; const q = c.getContext("2d"); q.scale(1.5, 1.5); paint(q, key); cache[key] = c; }
        g.drawImage(cache[key], 0, 0, W, H);
    };
}

export function createDraw(kit) {
    const {draw, fx} = kit, {rgba, mix, lerp, clamp} = fx;
    function text(g, s, x, y, size = 14, color = "#e8f3f7", align = "left", weight = 650) { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); }
    function panel(g, x, y, w, h, r, c1, c2) { const p = g.createLinearGradient(x, y, x, y + h); p.addColorStop(0, c1); p.addColorStop(1, c2); g.fillStyle = p; draw.roundRect(g, x, y, w, h, r); g.fill(); }

    /** Yastı təmas kölgəsi. */
    function shade(g, x, y, w, a = 0.4, h = 15) { g.save(); g.translate(x, y); g.scale(1, h / (w / 2)); const q = g.createRadialGradient(0, 0, w * 0.3, 0, 0, w / 2); q.addColorStop(0, `rgba(8,18,24,${a})`); q.addColorStop(1, "rgba(8,18,24,0)"); g.fillStyle = q; g.beginPath(); g.arc(0, 0, w / 2, 0, TAU); g.fill(); g.restore(); }
    /** Axşam ekspertiza laboratoriyası: divar, işıqlı rəf, polad masa. */
    function lab(g, W, H, benchY) {
        const w = g.createLinearGradient(0, 0, 0, benchY); w.addColorStop(0, "#152a35"); w.addColorStop(1, "#2b4a58");
        g.fillStyle = w; g.fillRect(0, 0, W, benchY);
        g.strokeStyle = "rgba(255,255,255,.035)"; g.lineWidth = 2;
        for (let x = 0; x < W; x += 150) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, benchY); g.stroke(); }
        const l = g.createRadialGradient(300, 0, 10, 300, 40, 620); l.addColorStop(0, "rgba(255,236,196,.3)"); l.addColorStop(1, "rgba(255,236,196,0)");
        g.fillStyle = l; g.fillRect(0, 0, W, benchY);
        const b = g.createLinearGradient(0, benchY, 0, H); b.addColorStop(0, "#c3d0d6"); b.addColorStop(0.12, "#93a6b0"); b.addColorStop(1, "#566a75");
        g.fillStyle = b; g.fillRect(0, benchY, W, H - benchY);
        g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(0, benchY, W, 2);
        for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.02 + (i % 5) * 0.008})`; g.fillRect(0, benchY + 4 + i * 5, W, 1); }
    }
    const base = layered((g, key) => {
        if (key === "pcr") {
            lab(g, 1200, 720, 596);
            // arxa rəf və reaktiv qutuları
            g.fillStyle = "#3d5b69"; g.fillRect(40, 208, 500, 12); g.fillStyle = "rgba(255,240,205,.5)"; g.fillRect(40, 220, 500, 2);
            [[60, 64, "#d9826b"], [132, 84, "#e6e9ea"], [224, 58, "#79b6a4"], [290, 74, "#e6e9ea"], [372, 90, "#d8b25d"], [470, 56, "#7ba3c9"]].forEach(([x, h, c], i) => {
                panel(g, x, 208 - h, 58, h, 5, mix(c, "#ffffff", 0.12), mix(c, "#000000", 0.35)); g.fillStyle = "rgba(255,255,255,.75)"; g.fillRect(x + 9, 208 - h + 14, 40, 18);
                g.fillStyle = "rgba(20,40,50,.55)"; g.fillRect(x + 13, 208 - h + 19, 26 - (i % 3) * 5, 3); g.fillRect(x + 13, 208 - h + 25, 18, 3);
            });
            cyclerBody(g);
        } else if (key === "gel") { lab(g, 1200, 720, 40); g.fillStyle = "rgba(14,32,42,.42)"; g.fillRect(0, 0, 1200, 720); }
        else {                                                       // mantar lövhə
            g.fillStyle = "#4a3324"; g.fillRect(0, 0, 1200, 720);
            panel(g, 18, 18, 1164, 684, 8, "#c99a66", "#a8763f");
            let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
            for (let i = 0; i < 2600; i++) { g.fillStyle = r() > 0.5 ? `rgba(92,54,20,${r() * 0.25})` : `rgba(255,226,180,${r() * 0.2})`; g.fillRect(20 + r() * 1160, 20 + r() * 680, 1 + r() * 4, 1 + r() * 3); }
            const v = g.createRadialGradient(560, 260, 120, 600, 360, 760); v.addColorStop(0, "rgba(255,240,210,.2)"); v.addColorStop(1, "rgba(30,14,4,.55)"); g.fillStyle = v; g.fillRect(0, 0, 1200, 720);
        }
    }, 1200, 720);

    function cyclerBody(g) {
        const {x, y, w, h, scr} = CYC;
        shade(g, x + w / 2, y + h, w * 1.12, 0.6, 20);
        panel(g, x, y + 66, w, h - 66, 30, "#f5f8f9", "#b9c6cc");
        g.strokeStyle = "rgba(30,50,60,.35)"; g.lineWidth = 1.5; g.stroke();
        panel(g, x + 26, y + 40, w - 52, 60, 16, "#dfe7ea", "#aebcc3");
        panel(g, x + 60, y + 50, w - 120, 38, 8, "#8c9aa2", "#5b6870");     // blok
        for (let i = 0; i < 9; i++) { const cx = x + 94 + i * 42; g.fillStyle = "#2b363c"; g.beginPath(); g.ellipse(cx, y + 62, 14, 7, 0, 0, TAU); g.fill(); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1.2; g.stroke(); }
        panel(g, scr.x - 12, scr.y - 12, scr.w + 24, scr.h + 24, 14, "#26353d", "#111c22");
        text(g, "TERMOSİKLER", scr.x - 8, y + h - 10, 13, "#55676f", "left", 800);
    }

    return {
        text, panel, base, shade,
        /** Qapaq: open 1 — açıq, 0 — bağlı. */
        lid(g, open, hot) {
            const {x, y, w} = CYC, k = open;
            if (k > 0.02) {
                const hgt = 120 * k;
                panel(g, x + 30, y + 44 - hgt, w - 60, hgt, 14, "#e9eff1", "#a9b7be"); g.strokeStyle = "rgba(30,50,60,.3)"; g.stroke();
                panel(g, x + 60, y + 44 - hgt + 14 * k, w - 120, Math.max(1, hgt - 28 * k), 8, "#6b7981", "#4a565d");
            } else {
                panel(g, x + 22, y + 22, w - 44, 64, 18, "#fbfdfd", "#c0ccd1"); g.strokeStyle = "rgba(30,50,60,.35)"; g.lineWidth = 1.5; g.stroke();
                panel(g, x + w / 2 - 60, y + 74, 120, 14, 7, "#8fa0a8", "#6a7a82");
                text(g, hot ? "Qapaq 105 °C" : "Qapaq", x + w / 2, y + 58, 14, "#4d5f68", "center", 750);
            }
        },
        /** Proqram ekranı: üç plato (dəstəklər) və cari temperatur nöqtəsi. */
        screen(g, p, o) {
            const s = CYC.scr, Y = T => s.y + s.h - 30 - ((T - T_MIN) / (T_MAX - T_MIN)) * (s.h - 52);
            const X = [s.x + 44, s.x + 148, s.x + 252], w = 88, ids = ["den", "ann", "ext"], names = ["Ayrılma", "Bağlanma", "Uzanma"];
            g.fillStyle = "#0b1a21"; draw.roundRect(g, s.x, s.y, s.w, s.h, 6); g.fill();
            g.strokeStyle = "rgba(160,210,225,.13)"; g.lineWidth = 1;
            for (const T of [40, 60, 80, 100]) { g.beginPath(); g.moveTo(s.x + 34, Y(T)); g.lineTo(s.x + s.w - 6, Y(T)); g.stroke(); text(g, String(T), s.x + 29, Y(T) + 5, 13, "#8fb3c0", "right"); }
            g.strokeStyle = "#cfe9f2"; g.lineWidth = 2.5; g.lineJoin = "round"; g.beginPath(); g.moveTo(s.x + 36, Y(p.ext));
            ids.forEach((id, i) => { g.lineTo(X[i], Y(p[id])); g.lineTo(X[i] + w, Y(p[id])); }); g.stroke();
            ids.forEach((id, i) => {
                const y = Y(p[id]), hot = o.hot === id;
                g.fillStyle = rgba(TC[id], hot ? 0.4 : 0.18); g.fillRect(X[i], y, w, s.y + s.h - 30 - y);
                g.fillStyle = TC[id]; draw.roundRect(g, X[i], y - 6, w, 12, 6); g.fill(); if (hot) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); }
                text(g, `${p[id]} °C`, X[i] + w / 2, p[id] > 90 ? y + 26 : y - 13, 15, "#ffffff", "center", 800);
                text(g, names[i], X[i] + w / 2, s.y + s.h - 10, 13, TC[id], "center", 750);
            });
            if (o.at != null) { const i = Math.min(2, Math.floor(o.at * 3)), f = o.at * 3 - i, px = X[i] + f * w; g.fillStyle = "#fff"; g.beginPath(); g.arc(px, Y(p[ids[i]]), 6, 0, TAU); g.fill(); g.strokeStyle = "#ff7d6b"; g.lineWidth = 3; g.stroke(); }
        },
        handleAt(p, q) {
            const s = CYC.scr, Y = T => s.y + s.h - 30 - ((T - T_MIN) / (T_MAX - T_MIN)) * (s.h - 52), X = [s.x + 44, s.x + 148, s.x + 252];
            return ["den", "ann", "ext"].find((id, i) => q.x >= X[i] - 6 && q.x <= X[i] + 94 && Math.abs(q.y - Y(p[id])) < 26) || null;
        },
        tempAt(y) { const s = CYC.scr; return Math.round(clamp(T_MIN + ((s.y + s.h - 30 - y) / (s.h - 52)) * (T_MAX - T_MIN), 35, 99)); },
        start(g, on, cycle, total, hover) {
            const b = CYC.btn, k = g.createRadialGradient(b.x - 10, b.y - 12, 3, b.x, b.y, b.r), c = on ? "#d9674f" : "#2f9e7a";
            g.fillStyle = "#55676f"; g.beginPath(); g.arc(b.x, b.y, b.r + 5, 0, TAU); g.fill();
            k.addColorStop(0, mix(c, "#ffffff", hover ? 0.6 : 0.4)); k.addColorStop(1, mix(c, "#000000", 0.25)); g.fillStyle = k; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill();
            g.fillStyle = "#fff"; if (on) g.fillRect(b.x - 9, b.y - 9, 18, 18); else { g.beginPath(); g.moveTo(b.x - 8, b.y - 12); g.lineTo(b.x + 13, b.y); g.lineTo(b.x - 8, b.y + 12); g.fill(); }
            draw.lcd(g, b.x - 42, b.y - 116, 84, 30, `${cycle}/${total}`, {color: "#a7f3d0"});
            text(g, "Dövr", b.x, b.y - 126, 13, "#4d5f68", "center", 750);
        },
        tube(g, x, y, k, color, {label, level = 0.4, glow} = {}) {
            const w = 26 * k, h = 62 * k;
            g.save(); g.translate(x, y);
            g.beginPath(); g.moveTo(-w / 2, -h); g.lineTo(-w / 2, -h * 0.42); g.quadraticCurveTo(-w * 0.3, -h * 0.1, 0, 0); g.quadraticCurveTo(w * 0.3, -h * 0.1, w / 2, -h * 0.42); g.lineTo(w / 2, -h); g.closePath();
            g.fillStyle = "rgba(225,240,246,.4)"; g.fill();
            g.save(); g.clip(); g.fillStyle = color; g.fillRect(-w, -h * level, w * 2, h); g.restore();
            g.strokeStyle = "rgba(240,250,255,.9)"; g.lineWidth = 1.6; g.stroke();
            panel(g, -w / 2 - 3, -h - 9 * k, w + 6, 10 * k, 3, "#f7fbfc", "#b7c6cd");
            if (glow) { g.strokeStyle = rgba("#ffd166", 0.4 + 0.3 * glow); g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.arc(0, -h / 2, h * 0.72, 0, TAU); g.stroke(); g.setLineDash([]); }
            g.restore();
            if (label) draw.tag(g, label, x, y + 18, {size: 13, bg: "#10242e", color: "#e8f3f7", border: "rgba(232,243,247,.3)"});
        },
        rack(g, x, y, w) {
            shade(g, x, y + 6, w * 1.12, 0.5, 14);
            panel(g, x - w / 2, y - 44, w, 20, 6, "#6db1d1", "#3f86a8"); panel(g, x - w / 2, y - 30, w, 38, 6, "#3f86a8", "#1f506b"); g.fillStyle = "rgba(255,255,255,.3)"; g.fillRect(x - w / 2 + 4, y - 30, w - 8, 2);
            for (let i = 0, n = Math.round(w / 56); i < n; i++) { const hx = x - w / 2 + (i + 0.5) * (w / n); g.fillStyle = "#15394d"; g.beginPath(); g.ellipse(hx, y - 35, 15, 6, 0, 0, TAU); g.fill(); g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.stroke(); }
        },
        /** DNT pəncərəsi. phase 0…1: ayrılma · bağlanma · uzanma; f — pcrFactors. */
        zoom(g, phase, f, t, copiesText, state) {
            const Z = ZOOM;
            g.strokeStyle = "rgba(200,235,245,.35)"; g.lineWidth = 1.5; g.setLineDash([5, 6]); g.beginPath(); g.moveTo(CYC.block.x + 14, CYC.block.y - 30); g.lineTo(Z.x, Z.y + 60); g.moveTo(CYC.block.x + 14, CYC.block.y - 6); g.lineTo(Z.x, Z.y + Z.h - 30); g.stroke(); g.setLineDash([]);
            panel(g, Z.x, Z.y, Z.w, Z.h, 24, "#0f3140", "#0a1d27");
            g.save(); draw.roundRect(g, Z.x, Z.y, Z.w, Z.h, 24); g.clip();
            for (let i = 0; i < 26; i++) {                               // sərbəst nukleotidlər
                const x = Z.x + ((i * 97 + Math.sin(t * 0.5 + i) * 26 + 700) % Z.w), y = Z.y + ((i * 61 + Math.cos(t * 0.4 + i * 2) * 22 + 500) % Z.h);
                g.fillStyle = rgba(NUC[i % 4], 0.22); g.beginPath(); g.arc(x, y, 4.5, 0, TAU); g.fill();
            }
            const melt = f.melt, sep = phase < 1 / 3 ? fx.ease.inOutCubic(clamp(phase * 4, 0, 1)) * melt : melt;
            const bind = phase < 1 / 3 ? 0 : clamp((phase - 1 / 3) * 4.5, 0, 1), grow = phase < 2 / 3 ? 0 : clamp((phase - 2 / 3) * 3.6, 0, 1);
            const n = 26, x0 = Z.x + 46, dx = 18, cy = Z.y + Z.h / 2 + 4, gap = lerp(13, 92, sep), hot = phase < 1 / 3 ? 2.4 : 0.8;
            const at = (i, side, wob = 1) => ({x: x0 + i * dx, y: cy + side * gap + Math.sin(i * 0.55 + t * 1.3 + side) * (3 + 6 * sep) * wob + Math.sin(t * 17 + i * 5) * hot * 0.5});
            const backbone = (pts, color, w = 6) => { g.strokeStyle = color; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); };
            const base2 = (p, dir, c, len) => { g.strokeStyle = c; g.lineWidth = 6; g.lineCap = "butt"; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, p.y + dir * len); g.stroke(); };
            const top = Array.from({length: n}, (_, i) => at(i, -1)), bot = Array.from({length: n}, (_, i) => at(i, 1)), len = Math.min(13, gap);
            top.forEach((p, i) => base2(p, 1, NUC[(i * 7 + 1) % 4], len)); bot.forEach((p, i) => base2(p, -1, NUC[3 - ((i * 7 + 1) % 4)], len));
            backbone(top, "#d7e9f0"); backbone(bot, "#9cc3d3");
            // praymerlər və yeni zəncirlər
            const good = state.idle ? 0 : f.bind, bad = state.idle ? 0 : f.wrong;
            const strand = (arr, side, from, count, c, miss) => {
                const y0 = side * 25, pts = arr.slice(from, from + count).map(p => ({x: p.x, y: p.y - y0 * 1 + miss}));
                pts.forEach((p, i) => base2(p, side, mix(c, "#ffffff", 0.15), 12)); if (pts.length > 1) backbone(pts, c, 6); return pts.at(-1);
            };
            if (bind > 0 && sep > 0.5) {
                const off = (1 - bind) * 60 + (good < 0.4 ? 26 + Math.sin(t * 5) * 14 : 0), c = "#ffd166";
                const extra = Math.round((n - 6) * grow * f.grow * (good > 0.4 ? 1 : 0));
                // yuxarı zəncirin altında soldan, aşağı zəncirin üstündə sağdan
                const e1 = strand(top, -1, 0, 5 + extra, c, off);
                const rev = bot.slice().reverse(); const e2 = strand(rev, 1, 0, 5 + extra, c, -off);
                if (grow > 0 && good > 0.4 && grow < 1) for (const e of [e1, e2]) { const q = g.createRadialGradient(e.x - 6, e.y - 6, 2, e.x, e.y, 24); q.addColorStop(0, "rgba(255,214,190,.95)"); q.addColorStop(1, "rgba(217,130,107,.75)"); g.fillStyle = q; g.beginPath(); g.ellipse(e.x, e.y, 25, 20, 0.3, 0, TAU); g.fill(); text(g, "Taq", e.x, e.y + 5, 13, "#401a10", "center", 800); }
                if (bad > 0.12) strand(top, -1, 12, 5 + Math.round(6 * grow), "#ff6f91", off * 0.4 + 6);
            }
            g.restore();
            g.strokeStyle = "rgba(200,235,245,.5)"; g.lineWidth = 2; draw.roundRect(g, Z.x, Z.y, Z.w, Z.h, 24); g.stroke();
            const stage3 = state.idle ? "Sınaq borusunun içi" : phase < 1 / 3 ? "1. Ayrılma" : phase < 2 / 3 ? "2. Praymerlərin bağlanması" : "3. Uzanma (Taq-polimeraza)";
            text(g, stage3, Z.x + 24, Z.y + 32, 16, state.idle ? "#cfe9f2" : [TC.den, TC.ann, TC.ext][Math.min(2, Math.floor(phase * 3))], "left", 800);
            text(g, copiesText, Z.x + Z.w - 24, Z.y + 32, 16, "#a7f3d0", "right", 800);
            if (state.msg) text(g, state.msg, Z.x + Z.w / 2, Z.y + Z.h - 20, 15, state.bad ? "#ffb3a3" : "#d7e9f0", "center", 700);
        },
    };
}
