// İrsiyyət — ümumi rəsm köməkçiləri və istixana: noxud bitkisi, çiçək, fırça, paxla, toxumlar, sayma qutusu, yazı lövhəsi.
export const TAU = Math.PI * 2;
export const BENCH = 612;
export const DAD = {x: 150, fx: 214, fy: 262}, MOM = {x: 470, fx: 408, fy: 262}, JAR = {x: 310, y: BENCH + 12};
export const SLATE = {x: 640, y: 62, w: 536, h: 318}, TRAY = {x: 640, y: 396, w: 536, h: 300};
export const SEED = [["#f3cf4e", "#a87a12"], ["#ecc244", "#94690d"], ["#8cc152", "#41731c"], ["#7fb548", "#376517"]];
export const CLASS2 = ["sarı", "yaşıl"], CLASS4 = [["sarı", "hamar"], ["sarı", "qırışıq"], ["yaşıl", "hamar"], ["yaşıl", "qırışıq"]];

export function createDraw(kit) {
    const {draw, fx} = kit, {mix, rgba} = fx;
    const cache = {};
    function text(g, s, x, y, size = 14, color = "#22313a", align = "left", weight = 650) { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); }
    function panel(g, x, y, w, h, r, c1, c2) { const p = g.createLinearGradient(x, y, x, y + h); p.addColorStop(0, c1); p.addColorStop(1, c2 ?? c1); g.fillStyle = p; draw.roundRect(g, x, y, w, h, r); g.fill(); }
    /** Bir dəfə çəkilib yaddaşda qalan təbəqə. */
    function sprite(key, w, h, paint) {
        if (!cache[key]) { const c = document.createElement("canvas"); c.width = Math.ceil(w * 1.5); c.height = Math.ceil(h * 1.5); const q = c.getContext("2d"); q.scale(1.5, 1.5); paint(q); cache[key] = c; }
        return cache[key];
    }
    function layer(g, key, w, h, paint, x = 0, y = 0) { g.drawImage(sprite(key, w, h, paint), x, y, w, h); }
    const noise = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
    function button(g, r, label, {on, hot, size = 14, dark} = {}) {
        const c = dark ? (on ? ["#f4e6b8", "#dcc27a"] : hot ? ["#52706a", "#3c554f"] : ["#41605a", "#2e4641"]) : on ? ["#3f8f5f", "#2c6f47"] : hot ? ["#ffffff", "#efe6d2"] : ["#fffaf0", "#e8dcc2"];
        panel(g, r.x, r.y, r.w, r.h, 8, c[0], c[1]); g.strokeStyle = dark ? "rgba(255,255,255,.3)" : "rgba(80,55,20,.35)"; g.lineWidth = 1; g.stroke();
        text(g, label, r.x + r.w / 2, r.y + r.h / 2 + size * 0.36, size, dark ? (on ? "#37290a" : "#eef5f0") : on ? "#ffffff" : "#4a3714", "center", 750);
    }

    // ── istixana ─────────────────────────────────────────────────────
    function garden(g) {
        layer(g, "garden", 1200, 720, q => {
            const r = noise(21), s = q.createLinearGradient(0, 0, 0, BENCH); s.addColorStop(0, "#d9eef0"); s.addColorStop(0.55, "#cfe6c8"); s.addColorStop(1, "#8fb789"); q.fillStyle = s; q.fillRect(0, 0, 1200, BENCH);
            for (let i = 0; i < 130; i++) { const x = r() * 1200, y = 250 + r() * 370, R = 24 + r() * 70, c = ["#5f9a5c", "#7db36f", "#a8cd88", "#4c8453", "#d9e6a6"][Math.floor(r() * 5)]; const b = q.createRadialGradient(x, y, R * 0.3, x, y, R); b.addColorStop(0, rgba(c, 0.3)); b.addColorStop(1, rgba(c, 0)); q.fillStyle = b; q.beginPath(); q.arc(x, y, R, 0, TAU); q.fill(); }
            const sun = q.createRadialGradient(120, 20, 10, 120, 20, 560); sun.addColorStop(0, "rgba(255,248,214,.95)"); sun.addColorStop(1, "rgba(255,248,214,0)"); q.fillStyle = sun; q.fillRect(0, 0, 1200, BENCH);
            // çərçivə
            q.fillStyle = "#f7faf8"; for (let x = -4; x < 1200; x += 172) q.fillRect(x, 0, 11, BENCH); q.fillRect(0, 150, 1200, 8); q.fillRect(0, 420, 1200, 8);
            q.fillStyle = "rgba(60,90,70,.2)"; for (let x = 7; x < 1200; x += 172) q.fillRect(x, 0, 3, BENCH); q.fillRect(0, 158, 1200, 3); q.fillRect(0, 428, 1200, 3);
            q.fillStyle = "rgba(255,255,240,.13)"; for (const x of [40, 210, 430]) { q.beginPath(); q.moveTo(x, 0); q.lineTo(x + 110, 0); q.lineTo(x + 390, BENCH); q.lineTo(x + 200, BENCH); q.fill(); }
            // taxta dəzgah
            const b = q.createLinearGradient(0, BENCH, 0, 720); b.addColorStop(0, "#c99a66"); b.addColorStop(0.2, "#b18150"); b.addColorStop(1, "#7a5230"); q.fillStyle = b; q.fillRect(0, BENCH, 1200, 108);
            q.fillStyle = "rgba(255,240,210,.6)"; q.fillRect(0, BENCH, 1200, 2);
            for (let i = 0; i < 90; i++) { q.strokeStyle = `rgba(70,38,12,${0.05 + r() * 0.12})`; q.lineWidth = 1 + r(); const y = BENCH + 6 + r() * 100, x = r() * 1200; q.beginPath(); q.moveTo(x, y); q.quadraticCurveTo(x + 60, y + r() * 5 - 2, x + 90 + r() * 160, y); q.stroke(); }
            q.fillStyle = "rgba(60,32,10,.45)"; q.fillRect(0, BENCH + 38, 1200, 2); q.fillRect(0, BENCH + 76, 1200, 2);
        });
    }
    function leaf(g, x, y, a, L, c) {
        g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.2, -L * 0.45, L * 0.85, -L * 0.42, L, 0); g.bezierCurveTo(L * 0.85, L * 0.42, L * 0.2, L * 0.45, 0, 0);
        const q = g.createLinearGradient(0, -L * 0.4, 0, L * 0.4); q.addColorStop(0, mix(c, "#f3ffd8", 0.35)); q.addColorStop(1, mix(c, "#0e3a1c", 0.28)); g.fillStyle = q; g.fill();
        g.strokeStyle = "rgba(240,255,220,.5)"; g.lineWidth = 1; g.beginPath(); g.moveTo(3, 0); g.lineTo(L * 0.92, 0); for (const k of [0.3, 0.5, 0.7]) { g.moveTo(L * k, 0); g.lineTo(L * (k + 0.14), -L * 0.18); g.moveTo(L * k, 0); g.lineTo(L * (k + 0.14), L * 0.18); } g.stroke(); g.restore();
    }
    const vineX = (t, dir) => Math.sin(t * 9) * 15 * (1 - t * 0.3) + dir * t * t * 34;
    /** Noxud kolu (sprayt 300×520, dibçəyin ortası 150,500). dir: çiçək hansı tərəfə baxır. */
    function plant(g, x, dir, sway) {
        const key = "plant" + dir;
        g.save(); g.translate(x, BENCH + 14); draw.shadow(g, 0, 2, 150, 0.4);
        g.save(); g.translate(0, -84); g.rotate(sway); g.translate(0, 84);
        layer(g, key, 300, 520, q => {
            q.translate(150, 500); const r = noise(dir > 0 ? 77 : 191);
            q.strokeStyle = "#c9a869"; q.lineWidth = 7; q.lineCap = "round"; q.beginPath(); q.moveTo(-3, -70); q.lineTo(2, -430); q.stroke(); q.strokeStyle = "rgba(90,60,20,.4)"; q.lineWidth = 1.5; for (let y = -110; y > -420; y -= 62) { q.beginPath(); q.moveTo(-6, y); q.lineTo(6, y); q.stroke(); }
            const P = t => [vineX(t, dir), -78 - t * 300];
            for (let i = 1; i < 9; i++) { const t = i / 9, [px, py] = P(t), side = i % 2 ? 1 : -1; if (i > 7 && side === dir) continue; for (const [d, a, L] of [[14, -0.65, 42], [30, 0.12, 48], [44, -0.32, 40]]) leaf(q, px + side * d * 0.5, py - d * 0.25, side > 0 ? a : Math.PI - a, L * (1.05 - t * 0.35), ["#4f9a4a", "#5fa953", "#458c49"][Math.floor(r() * 3)]); }
            q.strokeStyle = "#4b8a3f"; q.lineWidth = 7; q.beginPath(); for (let i = 0; i <= 40; i++) { const [px, py] = P(i / 40); i ? q.lineTo(px, py) : q.moveTo(px, py); } q.stroke();
            q.strokeStyle = "#8cc574"; q.lineWidth = 2; q.beginPath(); for (let i = 0; i <= 40; i++) { const [px, py] = P(i / 40); i ? q.lineTo(px - 1.5, py) : q.moveTo(px - 1.5, py); } q.stroke();
            q.strokeStyle = "#6fae58"; q.lineWidth = 2; for (const t of [0.42, 0.68, 0.92]) { const [px, py] = P(t); q.beginPath(); q.moveTo(px, py); for (let k = 0; k < 26; k++) { const a = k * 0.5, R = 15 - k * 0.52; q.lineTo(px - dir * (22 + Math.cos(a) * R), py - 26 + Math.sin(a) * R); } q.stroke(); }
            const [ex, ey] = P(0.86); q.strokeStyle = "#5c9c4a"; q.lineWidth = 5; q.beginPath(); q.moveTo(ex, ey); q.quadraticCurveTo(ex + dir * 22, ey - 34, dir * 52, -352); q.stroke();
        }, -150, -500);
        g.restore();
        layer(g, "pot", 130, 100, q => { q.translate(65, 96); const c = q.createLinearGradient(-50, 0, 50, 0); c.addColorStop(0, "#8f4a2c"); c.addColorStop(0.35, "#d98a5e"); c.addColorStop(1, "#7f3f25"); q.fillStyle = c; q.beginPath(); q.moveTo(-46, -72); q.lineTo(46, -72); q.lineTo(34, 0); q.lineTo(-34, 0); q.fill(); draw.roundRect(q, -53, -88, 106, 22, 5); q.fill(); q.fillStyle = "rgba(60,20,5,.28)"; q.fillRect(-47, -66, 94, 5); q.fillStyle = "#4a3020"; q.beginPath(); q.ellipse(0, -87, 47, 5, 0, 0, TAU); q.fill(); }, -65, -96);
        g.restore();
    }
    /** Çiçək yandan. kind: "dad" — tozluqlar açıqdır, "mom" — yalnız ağızcıq. k: solma (0…1). */
    function flower(g, x, y, dir, {mom, glow = 0, fade = 0, time = 0} = {}) {
        g.save(); g.translate(x, y);
        if (glow) { g.strokeStyle = `rgba(255,214,90,${0.35 + glow * 0.5})`; g.lineWidth = 3; g.setLineDash([7, 7]); g.lineDashOffset = -time * 12; g.beginPath(); g.arc(0, 0, 52, 0, TAU); g.stroke(); g.setLineDash([]); }
        g.scale(dir * (1 - fade * 0.45), 1 - fade * 0.45); g.globalAlpha = 1 - fade * 0.65;
        const petal = (c1, c2, path) => { const q = g.createRadialGradient(-6, 0, 4, 0, 0, 44); q.addColorStop(0, c2); q.addColorStop(1, c1); g.fillStyle = q; g.beginPath(); path(); g.fill(); g.strokeStyle = "rgba(150,110,150,.45)"; g.lineWidth = 1.2; g.stroke(); };
        g.fillStyle = "#6aa84f"; g.beginPath(); g.ellipse(-26, 4, 13, 9, 0.2, 0, TAU); g.fill();
        petal("#ffffff", "#efdcf0", () => { g.moveTo(-22, 2); g.bezierCurveTo(-34, -46, 4, -52, 8, -30); g.bezierCurveTo(30, -44, 44, -14, 26, 0); g.bezierCurveTo(42, 20, 20, 42, 2, 28); g.bezierCurveTo(-8, 44, -34, 30, -22, 2); });
        petal("#fdf3fb", "#dfb9df", () => { g.moveTo(-18, 2); g.bezierCurveTo(-6, -22, 24, -18, 26, 2); g.bezierCurveTo(22, 22, -8, 22, -18, 2); });
        g.strokeStyle = "#8fb36a"; g.lineWidth = 3; g.beginPath(); g.moveTo(-6, 2); g.quadraticCurveTo(18, 0, 36, -8); g.stroke();
        if (mom) { g.fillStyle = "#5f9a3f"; g.beginPath(); g.arc(37, -8, 6, 0, TAU); g.fill(); g.fillStyle = "#c8e6a0"; g.beginPath(); g.arc(35, -10, 2.2, 0, TAU); g.fill(); }
        else for (let i = 0; i < 6; i++) { const a = -0.75 + i * 0.27, ax = 36 + Math.cos(i * 2.1) * 4, ay = Math.sin(a) * 26; g.strokeStyle = "#d9d8b0"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(4, 2); g.lineTo(ax, ay); g.stroke(); g.fillStyle = i % 2 ? "#f5b92e" : "#e39c16"; g.beginPath(); g.ellipse(ax, ay, 5, 3.4, a, 0, TAU); g.fill(); }
        g.restore();
    }
    function jar(g) {
        const {x, y} = JAR; draw.shadow(g, x, y, 90, 0.4); g.fillStyle = "rgba(225,240,240,.65)"; draw.roundRect(g, x - 24, y - 62, 48, 62, 7); g.fill(); g.strokeStyle = "rgba(60,90,90,.7)"; g.lineWidth = 2; g.stroke(); g.fillStyle = "rgba(255,255,255,.8)"; g.fillRect(x - 18, y - 54, 4, 44);
    }
    /** Fırça: ucu (x, y) nöqtəsindədir. */
    function brush(g, x, y, load, angle, lifted) {
        g.save(); g.translate(x, y); g.rotate(angle);
        if (lifted) { g.fillStyle = "rgba(40,30,10,.12)"; g.beginPath(); g.ellipse(18, 26, 26, 6, 0, 0, TAU); g.fill(); }
        const q = g.createLinearGradient(-5, 0, 5, 0); q.addColorStop(0, "#7c2f22"); q.addColorStop(0.5, "#d8694e"); q.addColorStop(1, "#6e261b"); g.fillStyle = q; draw.roundRect(g, -5, -150, 10, 108, 5); g.fill();
        g.fillStyle = "#cfd6d8"; g.fillRect(-6, -46, 12, 18); g.fillStyle = "#8f989b"; g.fillRect(-6, -40, 12, 2); g.fillRect(-6, -34, 12, 2);
        g.fillStyle = "#e9d3a6"; g.beginPath(); g.moveTo(-6, -28); g.quadraticCurveTo(-11, -12, 0, 0); g.quadraticCurveTo(11, -12, 6, -28); g.fill(); g.strokeStyle = "rgba(120,80,30,.4)"; g.lineWidth = 1; for (const k of [-3, 0, 3]) { g.beginPath(); g.moveTo(k, -27); g.lineTo(k * 0.4, -4); g.stroke(); }
        if (load) { for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? "#ffd23f" : "#f0a818"; g.beginPath(); g.arc(Math.sin(i * 2.4) * 7, -3 - (i % 7) * 3, 2.6, 0, TAU); g.fill(); } }
        g.restore();
    }
    /** Paxla: k — böyümə 0…1, open — açılma 0…1. */
    function pod(g, x, y, k, open, colors) {
        if (k <= 0) return;
        g.save(); g.translate(x, y); g.rotate(0.35); g.scale(k, k); const L = 128, h = 21;
        const shell = (dy, c) => { g.beginPath(); g.moveTo(0, dy * 0.2); g.bezierCurveTo(L * 0.2, dy - h * Math.sign(dy || 1) * 0.6, L * 0.8, dy - h * 0.6 * Math.sign(dy || 1), L, dy * 0.2); g.bezierCurveTo(L * 0.8, h * Math.sign(dy || 1) + dy, L * 0.2, h * Math.sign(dy || 1) + dy, 0, dy * 0.2); g.fillStyle = c; g.fill(); g.strokeStyle = "rgba(30,70,20,.55)"; g.lineWidth = 1.5; g.stroke(); };
        if (open > 0) { g.beginPath(); g.ellipse(L / 2, 0, L * 0.46, 6 + open * 16, 0, 0, TAU); g.fillStyle = "#dcecb0"; g.fill(); for (let i = 0; i < 7; i++) seed(g, 22 + i * 14, 0, 7.5, colors[i % colors.length] ?? 2); }
        shell(-8 - open * 14, "#74b354"); shell(8 + open * 14, "#5c9c43");
        g.fillStyle = "#4b8a3f"; g.beginPath(); g.moveTo(-14, -7); g.lineTo(6, 0); g.lineTo(-14, 7); g.fill(); g.restore();
    }
    /** Noxud toxumu: 0 sarı hamar, 1 sarı qırışıq, 2 yaşıl hamar, 3 yaşıl qırışıq. */
    function seed(g, x, y, r, kind) {
        const s = r * 2.36, img = sprite("seed" + kind, 40, 40, q => {
            q.translate(20, 20); const [c1, c2] = SEED[kind], wr = kind % 2, R = 17; q.beginPath();
            for (let i = 0; i <= 40; i++) { const a = (i / 40) * TAU, k = wr ? R * (0.93 + 0.075 * Math.sin(a * 7 + kind) + 0.03 * Math.sin(a * 3)) : R; i ? q.lineTo(Math.cos(a) * k, Math.sin(a) * k) : q.moveTo(k, 0); }
            const p = q.createRadialGradient(-6, -7, 1, 0, 0, 19); p.addColorStop(0, mix(c1, "#ffffff", 0.75)); p.addColorStop(0.35, c1); p.addColorStop(1, c2); q.fillStyle = p; q.fill(); q.strokeStyle = rgba(c2, 0.9); q.lineWidth = 1.2; q.stroke();
            if (wr) { q.strokeStyle = rgba(c2, 0.75); q.lineWidth = 1.8; for (const [a, b, c, d] of [[-10, -4, -2, 4], [-3, -11, 3, -2], [4, 2, 11, -3], [-6, 9, 4, 8], [3, 8, 9, 6]]) { q.beginPath(); q.moveTo(a, b); q.quadraticCurveTo((a + c) / 2 + 3, (b + d) / 2 - 3, c, d); q.stroke(); } }
        });
        g.drawImage(img, x - s / 2, y - s / 2, s, s);
    }
    function slateBoard(g) {
        const s = SLATE; g.fillStyle = "rgba(30,40,20,.25)"; draw.roundRect(g, s.x + 5, s.y + 8, s.w, s.h, 10); g.fill();
        panel(g, s.x, s.y, s.w, s.h, 10, "#b98a56", "#8c6237"); panel(g, s.x + 9, s.y + 9, s.w - 18, s.h - 18, 5, "#2f4742", "#22352f");
    }
    return {text, panel, layer, noise, button, garden, plant, flower, jar, brush, pod, seed, slateBoard, mix, rgba, roundRect: draw.roundRect, shadow: draw.shadow, tag: draw.tag, arrow: draw.arrow, clear(key) { delete cache[key]; }};
}
