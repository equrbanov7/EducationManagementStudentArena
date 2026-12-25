// «Kilidli otaq» — professorun kabineti: gecə, yağış, yaşıl lampa. Tərpənməyən hissə bir dəfə çəkilir, üstünə canlı təbəqə gəlir.
import {rngOf} from "./det_escape_model.js";

export const FLOOR = 556;
export const SPOTS = [
    {id: "light", label: "Rəsm", x: 598, y: 104, w: 164, h: 190},
    {id: "balance", label: "Qollu tərəzi", x: 606, y: 318, w: 118, h: 112},
    {id: "water", label: "Su silindri", x: 744, y: 314, w: 62, h: 116},
    {id: "drawer", label: "Masanın siyirməsi", x: 640, y: 456, w: 130, h: 48},
    {id: "magnet", label: "Labirint qutusu", x: 296, y: 388, w: 146, h: 78},
    {id: "book", label: "Qırmızı kitab", x: 328, y: 182, w: 40, h: 94},
    {id: "globe", label: "Qlobus", x: 478, y: 410, w: 96, h: 226},
    {id: "clock", label: "Rəqqaslı saat", x: 916, y: 92, w: 98, h: 512},
    {id: "door", label: "Qapı", x: 1040, y: 146, w: 138, h: 456},
    {id: "cat", label: "Pişik", x: 64, y: 436, w: 136, h: 76},
];
export const SYM = {light: "Günəş", balance: "Tərəzi", water: "Damcı", clock: "Rəqqas"};
export const C = {brass: "#d9ad58", brassD: "#8a6326", cream: "#f3e6c8", ink: "#2b1a10", wood: "#5b3320", woodD: "#2f190f", wall: "#24423c", lamp: "#ffd98a", moon: "#9fc0dd"};

export function createPaint(kit) {
    const {draw, fx} = kit, {roundRect, font} = draw, {mix, rgba} = fx;
    /** Taxta parça: rəng keçidi və damar xətləri. */
    function wood(g, x, y, w, h, base = C.wood, {r = 0, seed = 1, along = "y", grain = 0.16} = {}) {
        const gr = along === "y" ? g.createLinearGradient(x, 0, x + w, 0) : g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, mix(base, "#000000", 0.22)); gr.addColorStop(0.18, mix(base, "#ffffff", 0.1)); gr.addColorStop(0.7, base); gr.addColorStop(1, mix(base, "#000000", 0.32));
        g.save(); roundRect(g, x, y, w, h, r); g.fillStyle = gr; g.fill(); g.clip();
        const rng = rngOf(seed * 97 + 5), n = Math.ceil((along === "y" ? w : h) / 7); g.lineWidth = 1;
        for (let i = 0; i < n; i++) {
            const p = (i + rng()) * 7, a = rng() * grain; g.strokeStyle = rng() < 0.6 ? `rgba(20,8,2,${a})` : `rgba(255,220,170,${a * 0.6})`; g.beginPath();
            if (along === "y") { g.moveTo(x + p, y); g.bezierCurveTo(x + p + rng() * 6 - 3, y + h * 0.3, x + p + rng() * 8 - 4, y + h * 0.6, x + p, y + h); } else { g.moveTo(x, y + p); g.bezierCurveTo(x + w * 0.3, y + p + rng() * 6 - 3, x + w * 0.6, y + p + rng() * 6 - 3, x + w, y + p); }
            g.stroke();
        }
        g.restore();
    }
    function brass(g, x, y, w, h, r = 4, vertical = false) {
        const q = vertical ? g.createLinearGradient(x, 0, x + w, 0) : g.createLinearGradient(0, y, 0, y + h);
        q.addColorStop(0, "#f7dfa0"); q.addColorStop(0.35, C.brass); q.addColorStop(0.75, "#a87a34"); q.addColorStop(1, "#6d4c1b");
        g.fillStyle = q; roundRect(g, x, y, w, h, r); g.fill();
    }
    function ball(g, x, y, r, light, dark) { const q = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r); q.addColorStop(0, "#ffffff"); q.addColorStop(0.22, light); q.addColorStop(1, dark); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 6.284); g.fill(); }
    function paper(g, x, y, w, h, tint = C.cream) { g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(x + 5, y + 7, w, h); const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, mix(tint, "#ffffff", 0.35)); q.addColorStop(1, mix(tint, "#8a5a20", 0.18)); g.fillStyle = q; g.fillRect(x, y, w, h); }
    /** Dörd işarə: günəş, tərəzi, damcı, rəqqas. */
    function symbol(g, k, x, y, s, color) {
        g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = color; g.lineWidth = Math.max(1.6, s * 0.11); g.lineCap = g.lineJoin = "round"; g.beginPath();
        if (k === "light") { g.arc(0, 0, s * 0.42, 0, 6.284); g.stroke(); g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.moveTo(Math.cos(a) * s * 0.64, Math.sin(a) * s * 0.64); g.lineTo(Math.cos(a) * s * 0.95, Math.sin(a) * s * 0.95); } g.stroke(); }
        else if (k === "balance") { g.moveTo(-s * 0.85, -s * 0.45); g.lineTo(s * 0.85, -s * 0.45); g.moveTo(0, -s * 0.8); g.lineTo(0, s * 0.8); g.moveTo(-s * 0.4, s * 0.8); g.lineTo(s * 0.4, s * 0.8); for (const d of [-1, 1]) { g.moveTo(d * s * 0.85, -s * 0.45); g.lineTo(d * s * 0.85 - s * 0.32, s * 0.2); g.lineTo(d * s * 0.85 + s * 0.32, s * 0.2); g.closePath(); } g.stroke(); }
        else if (k === "water") { g.moveTo(0, -s * 0.9); g.bezierCurveTo(s * 0.2, -s * 0.4, s * 0.62, 0, s * 0.62, s * 0.3); g.arc(0, s * 0.3, s * 0.62, 0, Math.PI); g.bezierCurveTo(-s * 0.62, 0, -s * 0.2, -s * 0.4, 0, -s * 0.9); g.stroke(); }
        else { g.moveTo(-s * 0.5, -s * 0.85); g.lineTo(s * 0.5, -s * 0.85); g.moveTo(0, -s * 0.85); g.lineTo(s * 0.42, s * 0.4); g.stroke(); g.beginPath(); g.arc(s * 0.5, s * 0.6, s * 0.26, 0, 6.284); g.fill(); }
        g.restore();
    }
    function bake(W, H, fn, k = 2) { const c = document.createElement("canvas"); c.width = W * k; c.height = H * k; const q = c.getContext("2d"); if (q) { q.scale(k, k); fn(q); } return c; }

    // ── tərpənməyən otaq ──────────────────────────────────────────────────
    const books = ["#7a2f2a", "#2d4f6b", "#6d5a2c", "#3c5a3c", "#5a3a5e", "#8a5a30", "#244d4a", "#69343d", "#3b3f63", "#7d6a4a"];
    function bookRow(g, x, y, w, h, seed, skip) {
        const rng = rngOf(seed); let u = x;
        while (u < x + w - 8) {
            const bw = 11 + rng() * 11, bh = h * (0.68 + rng() * 0.24), c = books[Math.floor(rng() * books.length)], lean = rng() < 0.08 ? 0.09 : 0;
            if (u + bw > x + w) break;
            if (!(skip && u + bw > skip[0] && u < skip[1])) {
                g.save(); g.translate(u, y + h); g.rotate(lean); const q = g.createLinearGradient(0, 0, bw, 0); q.addColorStop(0, mix(c, "#000000", 0.35)); q.addColorStop(0.35, mix(c, "#ffffff", 0.16)); q.addColorStop(1, mix(c, "#000000", 0.3)); g.fillStyle = q; roundRect(g, 0, -bh, bw - 1, bh, 2); g.fill();
                g.fillStyle = "rgba(235,200,120,.65)"; g.fillRect(1.5, -bh * 0.86, bw - 4, 1.6); g.fillRect(1.5, -bh * 0.2, bw - 4, 1.6); if (rng() < 0.5) g.fillRect(bw * 0.3, -bh * 0.66, bw * 0.3, bh * 0.28); g.restore();
            }
            u += bw + (rng() < 0.07 ? 16 : 0.6);
        }
    }
    function staticRoom(g) {
        const W = 1200, H = 720, wall = g.createLinearGradient(0, 0, 0, FLOOR);
        wall.addColorStop(0, "#182f2b"); wall.addColorStop(0.6, C.wall); wall.addColorStop(1, "#1d3631"); g.fillStyle = wall; g.fillRect(0, 0, W, FLOOR);
        g.strokeStyle = "rgba(190,205,150,.075)"; g.lineWidth = 1.6;                                    // divar kağızının naxışı
        for (let y = 20, r = 0; y < 430; y += 46, r++) for (let x = (r % 2) * 32 + 8; x < W; x += 64) { g.beginPath(); g.moveTo(x, y - 17); g.bezierCurveTo(x + 17, y - 9, x + 9, y + 9, x, y + 17); g.bezierCurveTo(x - 9, y + 9, x - 17, y - 9, x, y - 17); g.moveTo(x, y + 8); g.lineTo(x, y - 6); g.stroke(); }
        wood(g, 0, 0, W, 26, "#4a2818", {along: "x", seed: 3}); brass(g, 0, 25, W, 3, 0); g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 28, W, 9);
        wood(g, 0, 436, W, FLOOR - 436, "#4b2a1a", {along: "x", seed: 4}); wood(g, 0, 428, W, 11, "#6a3d25", {along: "x", seed: 5});
        for (let x = 14; x < W; x += 118) { g.strokeStyle = "rgba(0,0,0,.42)"; g.lineWidth = 2; g.strokeRect(x, 456, 94, 78); g.strokeStyle = "rgba(255,210,150,.12)"; g.lineWidth = 1; g.strokeRect(x + 2, 458, 94, 78); }
        g.save(); g.beginPath(); g.rect(0, FLOOR, W, H - FLOOR); g.clip(); const fl = g.createLinearGradient(0, FLOOR, 0, H); fl.addColorStop(0, "#3a2013"); fl.addColorStop(1, "#6b4127"); g.fillStyle = fl; g.fillRect(0, FLOOR, W, H - FLOOR);
        const rf = rngOf(9); for (let i = -14; i < 34; i++) { const x0 = 600 + (i - 10) * 62, x1 = 600 + (i - 10) * 118; g.fillStyle = `rgba(${rf() < 0.5 ? "0,0,0" : "255,200,140"},${0.03 + rf() * 0.07})`; g.beginPath(); g.moveTo(x0, FLOOR); g.lineTo(x0 + 62, FLOOR); g.lineTo(x1 + 118, H); g.lineTo(x1, H); g.fill(); g.strokeStyle = "rgba(15,6,2,.5)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x0, FLOOR); g.lineTo(x1, H); g.stroke(); }
        g.restore(); wood(g, 0, FLOOR - 12, W, 14, "#55301d", {along: "x", seed: 6});
        // xalça
        const rug = (k, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(620, 654, 400 * k, 58 * k, 0, 0, 6.284); g.fill(); };
        rug(1, "#3a1618"); rug(0.965, "#8c3530"); rug(0.86, "#d1a45c"); rug(0.835, "#5e2224"); rug(0.5, "#b0813f"); rug(0.475, "#6e2a28");
        g.strokeStyle = "rgba(233,196,120,.7)"; g.lineWidth = 2; for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283; g.beginPath(); g.ellipse(620 + Math.cos(a) * 268, 654 + Math.sin(a) * 39, 11, 5, a, 0, 6.284); g.stroke(); }
        windowFrame(g); shelf(g); desk(g); clockCase(g); doorFrame(g); chair(g);
        const vg = g.createRadialGradient(690, 330, 200, 640, 360, 780); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(2,6,10,.66)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    }
    function windowFrame(g) {
        wood(g, 34, 84, 192, 262, "#4a2919", {r: 4, seed: 11}); g.clearRect(50, 100, 160, 230);
        wood(g, 126, 100, 8, 230, "#5a3421", {seed: 12}); wood(g, 50, 206, 160, 8, "#5a3421", {along: "x", seed: 13}); wood(g, 24, 340, 212, 13, "#6a3f27", {along: "x", r: 3, seed: 14});
        brass(g, 6, 66, 250, 7, 3); ball(g, 8, 69, 8, "#f0cf85", "#7a561e"); ball(g, 254, 69, 8, "#f0cf85", "#7a561e");
        for (const d of [-1, 1]) { const x0 = d < 0 ? 8 : 252; for (let i = 0; i < 6; i++) { const a = x0 - d * i * 9, q = g.createLinearGradient(a, 0, a - d * 10, 0); q.addColorStop(0, "#5d2029"); q.addColorStop(0.5, "#8b333c"); q.addColorStop(1, "#47161e"); g.fillStyle = q; g.beginPath(); g.moveTo(a, 74); g.lineTo(a - d * 10, 74); g.quadraticCurveTo(a - d * 9, 220, a - d * (10 - i * 1.4) + d * i * 2.4, 300); g.lineTo(a - d * 6 + d * i * 1.5, 430); g.lineTo(a + d * 3, 430); g.closePath(); g.fill(); } brass(g, d < 0 ? 3 : 209, 292, 48, 8, 3); }
    }
    function shelf(g) {
        g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(476, 92, 14, 470); wood(g, 262, 72, 216, 500, "#4c2a1a", {r: 3, seed: 21}); wood(g, 254, 62, 232, 15, "#6a3d25", {along: "x", r: 3, seed: 22}); wood(g, 256, 560, 228, 20, "#5a3320", {along: "x", r: 2, seed: 23});
        for (let i = 0; i < 5; i++) { const y = 84 + i * 96; const q = g.createLinearGradient(0, y, 0, y + 90); q.addColorStop(0, "#0e0705"); q.addColorStop(1, "#2a150c"); g.fillStyle = q; g.fillRect(274, y, 192, 88); }
        bookRow(g, 276, 86, 188, 86, 31); bookRow(g, 276, 182, 188, 86, 38, [320, 376]); bookRow(g, 276, 278, 96, 86, 34); bookRow(g, 276, 470, 188, 86, 35);
        // qum saatı, kəllə yox — mərcan və kiçik bürünc bayquş
        g.fillStyle = "rgba(150,200,220,.35)"; g.beginPath(); g.moveTo(388, 306); g.lineTo(412, 306); g.lineTo(402, 334); g.lineTo(412, 362); g.lineTo(388, 362); g.lineTo(398, 334); g.closePath(); g.fill(); g.fillStyle = "#e6c07a"; g.beginPath(); g.moveTo(391, 362); g.lineTo(409, 362); g.lineTo(400, 346); g.fill(); brass(g, 384, 301, 32, 6, 2); brass(g, 384, 361, 32, 6, 2);
        owl(g, 442, 364, 0.42, "#9a7a3c");
        for (let i = 1; i < 5; i++) wood(g, 270, 76 + i * 96, 200, 9, "#6b3f27", {along: "x", seed: 24 + i});
    }
    function owl(g, x, y, s, c = "#23262b") {
        g.save(); g.translate(x, y); g.scale(s, s); const q = g.createLinearGradient(-36, 0, 40, 0); q.addColorStop(0, mix(c, "#ffffff", 0.32)); q.addColorStop(0.35, c); q.addColorStop(1, mix(c, "#000000", 0.55)); g.fillStyle = q;
        g.beginPath(); g.moveTo(-24, 0); g.bezierCurveTo(-46, -30, -42, -84, -31, -98); g.lineTo(-30, -120); g.lineTo(-12, -108); g.quadraticCurveTo(0, -112, 12, -108); g.lineTo(30, -120); g.lineTo(31, -98); g.bezierCurveTo(42, -84, 46, -30, 24, 0); g.closePath(); g.fill();
        for (const d of [-1, 1]) { g.fillStyle = mix(c, "#ffffff", 0.45); g.beginPath(); g.arc(d * 13, -88, 11, 0, 6.284); g.fill(); g.fillStyle = "#0c0d10"; g.beginPath(); g.arc(d * 13, -88, 6, 0, 6.284); g.fill(); g.strokeStyle = rgba("#ffffff", 0.18); g.lineWidth = 2; g.beginPath(); g.arc(d * 30, -44, 26, d < 0 ? -0.9 : 2, d < 0 ? 1.1 : 4.1); g.stroke(); }
        g.fillStyle = "#c79a45"; g.beginPath(); g.moveTo(-5, -82); g.lineTo(5, -82); g.lineTo(0, -70); g.fill(); g.strokeStyle = rgba("#ffffff", 0.14); g.lineWidth = 2; for (let r = 0; r < 4; r++) for (let i = -1; i <= 1; i++) { g.beginPath(); g.arc(i * 13 + (r % 2) * 6, -56 + r * 13, 6, 0.2, 2.9); g.stroke(); } g.restore();
    }
    function desk(g) {
        g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.ellipse(745, 636, 178, 17, 0, 0, 6.284); g.fill();
        wood(g, 596, 442, 298, 78, "#5d3421", {along: "x", seed: 41}); for (const x of [600, 868]) wood(g, x, 518, 20, 118, "#4a2818", {seed: x}); wood(g, 582, 428, 326, 17, "#7a482c", {along: "x", r: 4, seed: 42}); g.fillStyle = "rgba(255,220,160,.25)"; g.fillRect(584, 429, 322, 1.6);
        g.fillStyle = "#10201b"; roundRect(g, 610, 424, 262, 5, 2); g.fill();
        g.strokeStyle = "rgba(0,0,0,.5)"; g.lineWidth = 2; g.strokeRect(640, 456, 130, 48); g.strokeRect(784, 456, 98, 48); ball(g, 833, 480, 6, "#f0cf85", "#6b4a18");
        // rəsm çərçivəsinin yuvası və üç mum
        g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(606, 114, 164, 192);
    }
    function clockCase(g) {
        g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(1012, 130, 12, 470); wood(g, 918, 246, 94, 306, "#53301f", {seed: 51}); wood(g, 908, 548, 114, 58, "#5f3723", {along: "x", r: 3, seed: 52}); wood(g, 908, 118, 114, 132, "#64391f", {r: 4, seed: 53});
        g.fillStyle = "#6e4228"; g.beginPath(); g.moveTo(904, 120); g.quadraticCurveTo(934, 116, 965, 88); g.quadraticCurveTo(996, 116, 1026, 120); g.closePath(); g.fill(); ball(g, 965, 88, 8, "#f0cf85", "#6b4a18");
        g.fillStyle = "#0d0805"; roundRect(g, 932, 266, 66, 266, 6); g.fill(); g.strokeStyle = C.brassD; g.lineWidth = 2; g.stroke();
        ball(g, 965, 182, 45, C.brass, "#6b4a18"); g.fillStyle = "#f7edd6"; g.beginPath(); g.arc(965, 182, 39, 0, 6.284); g.fill(); g.strokeStyle = C.ink; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.lineWidth = i % 3 ? 1.6 : 3.2; g.beginPath(); g.moveTo(965 + Math.cos(a) * 31, 182 + Math.sin(a) * 31); g.lineTo(965 + Math.cos(a) * 36, 182 + Math.sin(a) * 36); g.stroke(); }
    }
    function doorFrame(g) { wood(g, 1028, 132, 162, 474, "#4a2919", {r: 3, seed: 61}); wood(g, 1020, 120, 178, 16, "#6b3f27", {along: "x", r: 3, seed: 62}); g.fillStyle = "#070504"; g.fillRect(1042, 148, 134, 454); }
    function leather(g, x, y, w, h, r) { const q = g.createLinearGradient(x, y, x + w * 0.4, y + h); q.addColorStop(0, "#8d4a2c"); q.addColorStop(1, "#43200f"); g.fillStyle = q; roundRect(g, x, y, w, h, r); g.fill(); g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 1.6; g.stroke(); }
    function chair(g) {
        g.fillStyle = "rgba(0,0,0,.42)"; g.beginPath(); g.ellipse(134, 656, 128, 17, 0, 0, 6.284); g.fill(); for (const x of [48, 206]) wood(g, x, 622, 12, 32, "#2c160c", {seed: x});
        leather(g, 44, 366, 178, 170, [46, 46, 10, 10]); g.fillStyle = "rgba(30,12,5,.7)"; for (let r = 0; r < 3; r++) for (let i = 0; i < 5 - (r % 2); i++) { g.beginPath(); g.arc(73 + i * 30 + (r % 2) * 15, 398 + r * 30, 3, 0, 6.284); g.fill(); }
        leather(g, 50, 508, 168, 58, 14); leather(g, 58, 556, 152, 72, 8); leather(g, 18, 470, 44, 158, [20, 20, 8, 8]); leather(g, 206, 470, 44, 158, [20, 20, 8, 8]);
    }

    // ── canlı hissələr ────────────────────────────────────────────────────
    const drops = Array.from({length: 46}, (_, i) => { const r = rngOf(i + 71); return {x: r() * 160, y: r() * 230, v: 160 + r() * 190, l: 7 + r() * 12}; });
    function nightView(g, t, flash) {
        g.save(); g.beginPath(); g.rect(50, 100, 160, 230); g.clip(); const q = g.createLinearGradient(0, 100, 0, 330); q.addColorStop(0, mix("#0d1b30", "#c9d8ee", flash)); q.addColorStop(1, mix("#2b4560", "#e2ebf5", flash)); g.fillStyle = q; g.fillRect(50, 100, 160, 230);
        const m = g.createRadialGradient(168, 142, 4, 168, 142, 52); m.addColorStop(0, "rgba(240,246,255,.95)"); m.addColorStop(0.32, "rgba(220,233,250,.75)"); m.addColorStop(0.36, "rgba(170,200,235,.25)"); m.addColorStop(1, "rgba(150,190,230,0)"); g.fillStyle = m; g.fillRect(50, 90, 160, 120);
        g.fillStyle = "#0a1420"; g.beginPath(); g.moveTo(50, 330); for (let x = 0; x <= 160; x += 8) g.lineTo(50 + x, 286 + Math.sin(x * 0.09) * 10 + Math.sin(x * 0.31) * 6); g.lineTo(210, 330); g.fill(); g.fillStyle = "#101d2c"; g.fillRect(74, 262, 22, 60); g.fillStyle = "#e8b95c"; g.fillRect(80, 274, 4, 6);
        g.strokeStyle = "rgba(190,215,240,.42)"; g.lineWidth = 1; g.beginPath(); for (const d of drops) { const y = 100 + (d.y + t * d.v) % 246 - 14, x = 50 + (d.x + t * 12) % 160; g.moveTo(x, y); g.lineTo(x - 1.6, y + d.l); } g.stroke(); g.restore();
    }
    function cat(g, t, look, awake) {
        g.save(); g.translate(132, 512); const br = Math.sin(t * 1.7) * 1.4; g.strokeStyle = "#2a2422"; g.lineWidth = 11; g.lineCap = "round"; g.beginPath(); g.moveTo(52, -10); g.bezierCurveTo(78, -4, 84, -26 + Math.sin(t * 1.3) * 7, 66, -34 + Math.sin(t * 1.3) * 9); g.stroke();
        const q = g.createLinearGradient(0, -52, 0, 0); q.addColorStop(0, "#4b413c"); q.addColorStop(1, "#1d1817"); g.fillStyle = q; g.beginPath(); g.ellipse(8, -20 - br / 2, 54, 23 + br, 0, 0, 6.284); g.fill(); g.beginPath(); g.ellipse(-40, -30, 23, 20, 0, 0, 6.284); g.fill();
        for (const d of [-1, 1]) { g.beginPath(); g.moveTo(-40 + d * 19, -40); g.lineTo(-40 + d * 17, -62); g.lineTo(-40 + d * 3, -47); g.fill(); }
        for (const d of [-1, 1]) { if (awake > 0) { g.fillStyle = "#d8e36a"; g.beginPath(); g.ellipse(-40 + d * 9, -32, 5.4, 5 * Math.min(1, awake), 0, 0, 6.284); g.fill(); g.fillStyle = "#121010"; g.beginPath(); g.ellipse(-40 + d * 9 + look * 2.6, -32, 1.7, 4.4 * Math.min(1, awake), 0, 0, 6.284); g.fill(); } else { g.strokeStyle = "#b9a79a"; g.lineWidth = 1.6; g.beginPath(); g.arc(-40 + d * 9, -34, 4, 0.3, 2.8); g.stroke(); } }
        g.fillStyle = "#c98b84"; g.beginPath(); g.moveTo(-43, -25); g.lineTo(-37, -25); g.lineTo(-40, -21); g.fill(); g.strokeStyle = "rgba(230,220,210,.4)"; g.lineWidth = 1; g.beginPath(); for (const d of [-1, 1]) for (const k of [-3, 2]) { g.moveTo(-40 + d * 8, -23); g.lineTo(-40 + d * 27, -23 + k); } g.stroke(); g.restore();
    }
    return {wood, brass, ball, paper, symbol, bake, staticRoom, nightView, cat, owl, leather};
}
