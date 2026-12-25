// Neftin distilləsi · səhnə: Xəzər sahilində axşam, soba, kəsikdə görünən kolon (boşqablar, buxar, maye), borular, çənlər.
export const COL = {x: 424, w: 156, top: 100, bottom: 604}, FUR = {x: 66, y: 392, w: 228, h: 212}, TRAYS = 11, GROUND = 604;
export const TANKS = [4, 3, 2, 1, 0].map((p, i) => ({p, x: 690 + i * 98, y: 446, w: 88, h: 150}));   // soldan sağa: mazut … qaz
export const SCALE = {x: 338, y0: 588, y1: 408, lo: 200, hi: 420};
export const trayY = i => COL.bottom - 62 - i * 38;
const DRAW = [{y: 112, x: 668}, {y: 150, x: 653}, {y: 268, x: 638}, {y: 420, x: 623}, {y: 588, x: 640}];

export function createScene(kit, W, H, PRODUCTS) {
    const {draw, fx} = kit, back = document.createElement("canvas"); back.width = W * 2; back.height = H * 2; paint(back.getContext("2d"));
    const seeds = Array.from({length: TRAYS * 8}, (_, i) => ({a: (i * 0.618) % 1, b: (i * 0.387) % 1, r: 2.4 + (i * 7 % 5) * 0.75}));
    function rng(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

    function paint(g) {
        const rnd = rng(77); g.scale(2, 2);
        const sky = g.createLinearGradient(0, 0, 0, 470); sky.addColorStop(0, "#12304a"); sky.addColorStop(0.45, "#3d6a7c"); sky.addColorStop(0.8, "#d99a62"); sky.addColorStop(1, "#f6c27a"); g.fillStyle = sky; g.fillRect(0, 0, W, 470);
        for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.5})`; g.beginPath(); g.arc(rnd() * W, rnd() * 150, 0.6 + rnd() * 0.7, 0, 6.283); g.fill(); }
        const sun = g.createRadialGradient(356, 452, 8, 356, 452, 190); sun.addColorStop(0, "rgba(255,238,190,.95)"); sun.addColorStop(0.2, "rgba(255,206,130,.5)"); sun.addColorStop(1, "rgba(255,190,110,0)"); g.fillStyle = sun; g.fillRect(160, 260, 400, 210);
        const sea = g.createLinearGradient(0, 462, 0, 560); sea.addColorStop(0, "#c98d5e"); sea.addColorStop(0.3, "#5f7f86"); sea.addColorStop(1, "#23444f"); g.fillStyle = sea; g.fillRect(0, 462, W, 110);
        for (let i = 0; i < 120; i++) { const y = 466 + rnd() * 84; g.fillStyle = `rgba(255,226,170,${0.05 + rnd() * 0.3})`; g.fillRect(356 + (rnd() - 0.5) * (90 + (y - 460) * 5), y, 8 + rnd() * 26, 1.3); }
        const rig = (x, s) => { g.save(); g.translate(x, 464); g.scale(s, s); g.fillStyle = "#23323b"; g.strokeStyle = "#23323b"; g.lineWidth = 3; g.fillRect(-34, -26, 68, 8); for (const d of [-26, 0, 26]) { g.beginPath(); g.moveTo(d, -18); g.lineTo(d, 6); g.stroke(); } g.beginPath(); g.moveTo(-10, -26); g.lineTo(0, -84); g.lineTo(10, -26); g.moveTo(-7, -44); g.lineTo(7, -44); g.moveTo(-4, -62); g.lineTo(4, -62); g.stroke(); g.fillRect(14, -40, 16, 14); g.fillStyle = "#ffcf7a"; g.fillRect(18, -36, 3, 3); g.fillRect(24, -36, 3, 3); g.restore(); };
        rig(30, 0.8); rig(618, 0.62); rig(1120, 0.9); rig(1010, 0.5);
        const land = g.createLinearGradient(0, 540, 0, H); land.addColorStop(0, "#4b4a44"); land.addColorStop(0.3, "#38393a"); land.addColorStop(1, "#1e2226"); g.fillStyle = land; g.beginPath(); g.moveTo(0, 548); g.quadraticCurveTo(400, 532, W, 546); g.lineTo(W, H); g.lineTo(0, H); g.fill();
        // arxa plan: köhnə çənlər, məşəl qülləsi
        for (const [x, w, h] of [[10, 44, 44], [610, 60, 48], [312, 40, 36]]) { const c = g.createLinearGradient(x, 0, x + w, 0); c.addColorStop(0, "#5a6870"); c.addColorStop(1, "#303a41"); g.fillStyle = c; g.fillRect(x, 560 - h, w, h); }
        g.strokeStyle = "#2b3840"; g.lineWidth = 4; g.beginPath(); g.moveTo(34, 560); g.lineTo(34, 226); g.stroke(); g.lineWidth = 1.4; for (let y = 240; y < 556; y += 16) { g.beginPath(); g.moveTo(27, y); g.lineTo(41, y + 16); g.moveTo(41, y); g.lineTo(27, y + 16); g.stroke(); }
        // soba
        const {x, y, w, h} = FUR, brick = g.createLinearGradient(x, 0, x + w, 0); brick.addColorStop(0, "#8d4a35"); brick.addColorStop(0.5, "#b5654a"); brick.addColorStop(1, "#6b3526"); g.fillStyle = brick; draw.roundRect(g, x, y, w, h, 6); g.fill();
        g.strokeStyle = "rgba(50,18,10,.4)"; g.lineWidth = 1; for (let r = 0; r * 13 < h; r++) { g.beginPath(); g.moveTo(x, y + r * 13); g.lineTo(x + w, y + r * 13); for (let c = (r % 2) * 14; c < w; c += 28) { g.moveTo(x + c, y + r * 13); g.lineTo(x + c, Math.min(y + h, y + r * 13 + 13)); } g.stroke(); }
        const cone = g.createLinearGradient(x, 0, x + w, 0); cone.addColorStop(0, "#5d6971"); cone.addColorStop(0.5, "#98a5ad"); cone.addColorStop(1, "#465058"); g.fillStyle = cone; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x + 78, y - 42); g.lineTo(x + 78, 196); g.lineTo(x + 122, 196); g.lineTo(x + 122, y - 42); g.lineTo(x + w + 4, y); g.fill(); g.fillStyle = "#c9422f"; g.fillRect(x + 76, 206, 48, 13); g.fillRect(x + 76, 236, 48, 13);
        g.fillStyle = "#1b0f0b"; draw.roundRect(g, x + 22, y + 34, w - 44, h - 58, 10); g.fill();
        // kolonun arxası
        const cx = COL.x, cw = COL.w, shell = g.createLinearGradient(cx - 14, 0, cx + cw + 14, 0); shell.addColorStop(0, "#6f7e88"); shell.addColorStop(0.14, "#d5dde1"); shell.addColorStop(0.5, "#8c9aa3"); shell.addColorStop(1, "#3c4850");
        g.fillStyle = shell; g.beginPath(); g.moveTo(cx - 14, 128); g.quadraticCurveTo(cx - 14, 84, cx + cw / 2, 82); g.quadraticCurveTo(cx + cw + 14, 84, cx + cw + 14, 128); g.lineTo(cx + cw + 14, 590); g.quadraticCurveTo(cx + cw + 14, 618, cx + cw / 2, 620); g.quadraticCurveTo(cx - 14, 618, cx - 14, 590); g.closePath(); g.fill();
        g.strokeStyle = "rgba(20,28,34,.6)"; g.lineWidth = 1.5; g.stroke(); g.fillStyle = "#4b565d"; g.fillRect(cx + 10, 614, 16, 14); g.fillRect(cx + cw - 26, 614, 16, 14);
        const inner = g.createLinearGradient(0, COL.top, 0, COL.bottom); inner.addColorStop(0, "#1a3a4a"); inner.addColorStop(0.45, "#3e4038"); inner.addColorStop(0.8, "#6b3a1e"); inner.addColorStop(1, "#8a3d16"); g.fillStyle = inner; draw.roundRect(g, cx, COL.top, cw, COL.bottom - COL.top, 26); g.fill();
        g.strokeStyle = "#c9d3d8"; g.lineWidth = 2; g.stroke();
        for (let i = 0; i < 9; i++) { g.fillStyle = "#ffe2a0"; g.beginPath(); g.arc(cx - 20, 130 + i * 55, 2.2, 0, 6.283); g.fill(); } g.strokeStyle = "#55636c"; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 20, 118); g.lineTo(cx - 20, 612); g.moveTo(cx - 28, 118); g.lineTo(cx - 28, 612); for (let yy = 124; yy < 612; yy += 10) { g.moveTo(cx - 28, yy); g.lineTo(cx - 20, yy); } g.stroke();
        for (const T of TANKS) { g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(T.x + T.w / 2, GROUND + 2, T.w * 0.6, 8, 0, 0, 6.283); g.fill(); }
    }

    /** Boru: ox boyunca hərəkət edən zolaqlarla. flow 0…1. */
    function pipe(g, pts, color, flow, t, w = 9) {
        const path = () => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
        g.lineJoin = "round"; g.lineCap = "butt"; path(); g.strokeStyle = "#20292f"; g.lineWidth = w + 3; g.stroke(); path(); g.strokeStyle = fx.mix("#5c6970", color, flow > 0.01 ? 0.75 : 0.1); g.lineWidth = w; g.stroke(); path(); g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 2; g.stroke();
        if (flow > 0.01) { path(); g.strokeStyle = fx.rgba(fx.mix(color, "#ffffff", 0.55), 0.8); g.lineWidth = w * 0.42; g.setLineDash([9, 19]); g.lineDashOffset = -t * (22 + flow * 70); g.stroke(); g.setLineDash([]); }
    }
    function pipes(g, t, y, active) {
        TANKS.forEach((T, i) => {
            const d = DRAW[T.p], f = active ? Math.min(1, y[T.p] / 30) : 0, cx = T.x + T.w / 2, hy = 424 - i * 9, c = PRODUCTS[T.p].id === "residue" ? "#5b4636" : PRODUCTS[T.p].color;
            if (T.p === 4) pipe(g, [[COL.x + COL.w + 12, d.y], [T.x + 4, d.y]], c, f, t); else pipe(g, [[COL.x + COL.w + 12, d.y], [d.x, d.y], [d.x, hy], [cx, hy], [cx, T.y + (T.p ? 8 : 24)]], c, f, t, 7);
        });
        pipe(g, [[0, 640], [48, 640], [48, 556], [FUR.x + 26, 556]], "#4a3524", active ? 0.8 : 0, t, 11); pipe(g, [[FUR.x + FUR.w - 6, 500], [392, 500], [392, 534], [COL.x - 4, 534]], "#c96a28", active ? 1 : 0, t, 12);
    }
    function furnace(g, t, T, coke, on) {
        const {x, y, w, h} = FUR, k = on ? fx.clamp((T - 120) / 280, 0.1, 1) : 0; g.save(); draw.roundRect(g, x + 22, y + 34, w - 44, h - 58, 10); g.clip();
        if (k) {
            const glow = g.createRadialGradient(x + w / 2, y + h - 24, 6, x + w / 2, y + h - 24, 150); glow.addColorStop(0, `rgba(255,150,50,${0.75 * k})`); glow.addColorStop(1, "rgba(255,90,20,0)"); g.fillStyle = glow; g.fillRect(x, y, w, h);
            for (let i = 0; i < 9; i++) for (const [s, c] of [[1, "rgba(255,120,30,.8)"], [0.58, "rgba(255,214,110,.92)"], [0.26, "#fffbe6"]]) { const fx0 = x + 38 + i * 19, H1 = (34 + 58 * k) * s * (0.8 + 0.2 * Math.sin(t * 11 + i * 2.3) + 0.1 * Math.sin(t * 23 + i)), b = y + h - 24, ww = 11 * s, lean = 4 * Math.sin(t * 7 + i); g.fillStyle = c; g.beginPath(); g.moveTo(fx0 - ww, b); g.quadraticCurveTo(fx0 - ww, b - H1 * 0.5, fx0 + lean, b - H1); g.quadraticCurveTo(fx0 + ww, b - H1 * 0.5, fx0 + ww, b); g.fill(); }
        }
        const hot = fx.clamp((T - 150) / 270, 0, 1), tube = fx.mix(fx.mix("#5d666c", "#d4582a", hot), "#ffb45e", Math.max(0, hot - 0.75) * 2);
        g.lineCap = "round"; g.lineJoin = "round"; const line = () => { g.beginPath(); for (let r = 0; r < 4; r++) { const yy = y + 52 + r * 20, a = x + 40, b = x + w - 40; if (r % 2) { g.lineTo(b, yy); g.lineTo(a, yy); } else { g.lineTo(a, yy); g.lineTo(b, yy); } } };
        line(); g.strokeStyle = "#1a1412"; g.lineWidth = 13; g.stroke(); line(); g.strokeStyle = tube; g.lineWidth = 10; g.stroke(); if (coke > 0.5) { line(); g.strokeStyle = `rgba(12,8,6,${Math.min(0.95, 0.25 + coke / 100)})`; g.lineWidth = 3 + 7 * coke / 100; g.stroke(); } line(); g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 2; g.stroke();
        g.restore(); g.strokeStyle = "#3b4349"; g.lineWidth = 5; draw.roundRect(g, x + 22, y + 34, w - 44, h - 58, 10); g.stroke();
    }
    function column(g, t, r, mixAt, active, flood) {
        const {x, w} = COL, lv = flood ? 21 : 10;
        for (let i = 0; i < TRAYS; i++) {
            const y = trayY(i), left = i % 2 === 0, x0 = left ? x + 26 : x + 5, x1 = left ? x + w - 5 : x + w - 26, c = mixAt(i);
            if (active) {
                g.fillStyle = fx.rgba(c, 0.88); g.beginPath(); g.moveTo(x0, y); g.lineTo(x0, y - lv); for (let k = 0; k <= 8; k++) g.lineTo(x0 + (x1 - x0) * k / 8, y - lv + 1.6 * Math.sin(t * 6 + k * 1.9 + i)); g.lineTo(x1, y); g.fill();
                g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath();                      // boşqabdan keçən qabarcıqlar
                for (let k = 0; k < 8; k++) { const s = seeds[i * 8 + k], u = (s.a + t * (0.8 + s.b * 0.7)) % 1, px = x0 + 10 + (x1 - x0 - 20) * ((k + s.b * 0.7) / 8), py = y - 1 - u * lv * 1.15, rr = s.r * (0.5 + 0.6 * u); g.moveTo(px + rr, py); g.arc(px, py, rr, 0, 6.283); } g.fill();
                const dx = left ? x + 13 : x + w - 13; g.fillStyle = fx.rgba(c, 0.85); g.fillRect(dx - 6, y - lv, 12, i ? 36 : 44); g.fillStyle = "rgba(255,255,255,.4)"; for (let k = 0; k < 3; k++) g.fillRect(dx - 3, y - lv + ((k * 13 + t * 46) % 34), 6, 4);
                g.fillStyle = "rgba(255,240,215,.2)"; g.beginPath(); for (let k = 0; k < 5; k++) { const s = seeds[i * 8 + k], u = (s.b + t * 0.55) % 1, px = x0 + 16 + (x1 - x0 - 32) * s.a + 5 * Math.sin(t * 3 + k), py = y - lv - 2 - u * 17; g.moveTo(px + 6, py); g.arc(px, py, 3.5 + 3 * u, 0, 6.283); } g.fill();
            }
            g.fillStyle = "#cfd8dd"; g.fillRect(x0, y, x1 - x0, 4); g.fillStyle = "#28333a"; for (let k = x0 + 8; k < x1 - 6; k += 11) g.fillRect(k, y, 4, 4); g.fillStyle = "#cfd8dd"; g.fillRect(left ? x0 : x1 - 3, y - 11, 3, 30);
        }
        if (active) { g.save(); draw.roundRect(g, x, COL.top, w, COL.bottom - COL.top, 26); g.clip(); g.fillStyle = fx.rgba("#24180f", 0.95); g.beginPath(); g.moveTo(x, COL.bottom); g.lineTo(x, COL.bottom - 26); for (let k = 0; k <= 10; k++) g.lineTo(x + w * k / 10, COL.bottom - 26 + 2 * Math.sin(t * 4 + k)); g.lineTo(x + w, COL.bottom); g.fill(); g.restore(); }
        const s = g.createLinearGradient(x, 0, x + w, 0); s.addColorStop(0, "rgba(255,255,255,.17)"); s.addColorStop(0.2, "rgba(255,255,255,.03)"); s.addColorStop(1, "rgba(0,0,0,.2)"); g.fillStyle = s; draw.roundRect(g, x, COL.top, w, COL.bottom - COL.top, 26); g.fill();
    }
    function tanks(g, t, levels, y, active) {
        for (const T of TANKS) {
            const P = PRODUCTS[T.p], lv = fx.clamp(levels[T.p], 0, 1), cx = T.x + T.w / 2, dark = P.id === "residue", liq = dark ? "#3a2a1e" : P.color;
            if (T.p === 0) {                                                   // qaz: kürə çən
                const r = 42, cy = T.y + 64; g.strokeStyle = "#7d8a92"; g.lineWidth = 5; for (const d of [-26, 0, 26]) { g.beginPath(); g.moveTo(cx + d, cy + 26); g.lineTo(cx + d * 1.15, GROUND); g.stroke(); }
                const b = g.createRadialGradient(cx - 14, cy - 18, 4, cx, cy, r); b.addColorStop(0, "#ffffff"); b.addColorStop(1, "#8a9aa4"); g.fillStyle = b; g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.fill();
                g.save(); g.beginPath(); g.arc(cx, cy, r - 5, 0, 6.283); g.clip(); g.fillStyle = "rgba(20,34,44,.82)"; g.fillRect(cx - r, cy - r, r * 2, r * 2); g.fillStyle = fx.rgba(liq, 0.85); g.fillRect(cx - r, cy + r - lv * 2 * r, r * 2, lv * 2 * r); g.restore();
            } else {
                const m = g.createLinearGradient(T.x, 0, T.x + T.w, 0); m.addColorStop(0, "#c5d0d6"); m.addColorStop(0.4, "#eef3f5"); m.addColorStop(1, "#7c8b95"); g.fillStyle = m; g.fillRect(T.x, T.y + 12, T.w, T.h - 4); g.beginPath(); g.ellipse(cx, T.y + 12, T.w / 2, 10, 0, 0, 6.283); g.fill(); g.strokeStyle = "rgba(30,40,48,.5)"; g.lineWidth = 1; g.stroke();
                const ix = T.x + 12, iw = T.w - 24, iy = T.y + 30, ih = T.h - 32; g.fillStyle = "#16232c"; draw.roundRect(g, ix, iy, iw, ih, 5); g.fill(); g.save(); draw.roundRect(g, ix, iy, iw, ih, 5); g.clip();
                const top = iy + ih * (1 - lv), c = g.createLinearGradient(ix, 0, ix + iw, 0); c.addColorStop(0, fx.mix(liq, "#ffffff", 0.18)); c.addColorStop(1, fx.mix(liq, "#000000", 0.22)); g.fillStyle = c; g.beginPath(); g.moveTo(ix, iy + ih); for (let k = 0; k <= 6; k++) g.lineTo(ix + iw * k / 6, top + 1.4 * Math.sin(t * 3 + k + T.p)); g.lineTo(ix + iw, iy + ih); g.fill();
                if (active && y[T.p] > 0.5) { g.fillStyle = fx.rgba(liq, 0.9); g.fillRect(cx - 2, iy, 4, Math.max(0, top - iy)); } g.restore();
            }
            draw.tag(g, P.label, cx, T.y + (T.p ? 134 : 64), {size: 14, bg: "rgba(10,20,27,.9)", color: "#ffffff"});
        }
    }
    function flare(g, t, k) {
        for (const [s, c] of [[1, "rgba(255,130,40,.85)"], [0.55, "#ffe08a"]]) { const h = (18 + 34 * k) * s * (0.85 + 0.15 * Math.sin(t * 13)); g.fillStyle = c; g.beginPath(); g.moveTo(34 - 8 * s, 226); g.quadraticCurveTo(28, 226 - h * 0.6, 40 + 8 * s + 3 * Math.sin(t * 9), 226 - h); g.quadraticCurveTo(44, 226 - h * 0.4, 34 + 8 * s, 226); g.fill(); }
    }
    function ship(g, u) {                                                       // partiya göndəriləndə tanker keçir
        const x = 640 - u * 760; g.save(); g.translate(x, 478); g.fillStyle = "#2a3a44"; g.beginPath(); g.moveTo(-46, -8); g.lineTo(50, -8); g.lineTo(42, 5); g.lineTo(-38, 5); g.fill(); g.fillStyle = "#c9422f"; g.fillRect(-38, 1, 80, 4); g.fillStyle = "#e8edf0"; g.fillRect(26, -24, 15, 16); g.fillStyle = "#ffcf7a"; g.fillRect(29, -20, 3, 3); g.fillRect(35, -20, 3, 3); g.restore();
    }
    function scale(g, T, goal, hot) {
        const {x, y0, y1, lo, hi} = SCALE, Y = v => y0 - (v - lo) / (hi - lo) * (y0 - y1); g.fillStyle = "rgba(12,22,30,.9)"; draw.roundRect(g, x - 28, y1 - 24, 74, y0 - y1 + 44, 10); g.fill(); g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1; g.stroke();
        g.fillStyle = "#2f3d46"; g.fillRect(x - 4, y1, 8, y0 - y1); g.fillStyle = "#b3301f"; g.fillRect(x - 4, y1, 8, Y(370) - y1); g.fillStyle = "#ff9d42"; const ty = Y(fx.clamp(T, lo, hi)); g.fillRect(x - 4, ty, 8, y0 - ty);
        g.font = draw.font(13, 700); g.textAlign = "left"; for (const v of [200, 300, 370, 420]) { g.fillStyle = v === 370 ? "#ff9b87" : "#dbe5ea"; g.fillRect(x + 6, Y(v) - 0.7, 6, 1.4); g.fillText(String(v), x + 15, Y(v) + 5); }
        const gy = Y(goal); g.fillStyle = hot ? "#ffe2a0" : "#ffcb52"; g.strokeStyle = "#4d3600"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 5, gy); g.lineTo(x - 7, gy - 11); g.lineTo(x - 26, gy - 11); g.lineTo(x - 26, gy + 11); g.lineTo(x - 7, gy + 11); g.closePath(); g.fill(); g.stroke();
    }
    return {background: g => g.drawImage(back, 0, 0, W, H), pipes, furnace, column, tanks, flare, ship, scale};
}
