// Zalın görünüşləri və prosedur teksturları (hamısı brauzerdə çəkilir, xarici şəkil yoxdur).
export const THEMES = {
    plaster: {name: "İşıqlı suvaq", wall: "#e9e3d8", floor: "#b8ab98", ceiling: "#f7f5f0", glow: "#fffdf6", fog: "#efeae1", frame: "#2a2521", label: "#fbf9f4", ink: "#25211c", pool: 0.5, shine: 0.82},
    brick: {name: "Kərpic", wall: "#a9634a", floor: "#6d6a66", ceiling: "#3a3532", glow: "#ffeccb", fog: "#5a4238", frame: "#1c1917", label: "#f7f1e6", ink: "#25211c", pool: 0.3, shine: 0.8},
    night: {name: "Gecə zalı", wall: "#22344a", floor: "#141c27", ceiling: "#0c1219", glow: "#ffe9c2", fog: "#101a27", frame: "#c8a25a", label: "#f4efe3", ink: "#1c2430", pool: 0.26, shine: 0.7},
    wood: {name: "Ağac", wall: "#c9a57a", floor: "#8a5f3a", ceiling: "#f3ece1", glow: "#fff6e2", fog: "#e2cfb4", frame: "#f6f1e8", label: "#fffaf0", ink: "#2b2017", pool: 0.42, shine: 0.84},
    heritage: {name: "Tarix zalı", form: "vault", wall: "#dcc496", floor: "#a88a5c", ceiling: "#f2e3c2", glow: "#fff3cf", fog: "#dcc79c", frame: "#5a3416", label: "#fdf6e4", ink: "#2d1d0c", pool: 0.5, shine: 0.86},
    tech: {name: "İT tuneli", form: "hex", dark: true, wall: "#141d33", floor: "#0c1322", ceiling: "#0d1528", glow: "#bfeaff", fog: "#0a1122", frame: "#0a0f1c", label: "#e9f3ff", ink: "#0d1830", pool: 0.34, shine: 0.62},
    memorial: {name: "Xatirə", form: "memorial", dark: true, wall: "#2b2d31", floor: "#17181b", ceiling: "#1b1c1f", glow: "#ffdca8", fog: "#131416", frame: "#8a6d40", label: "#efe9dd", ink: "#1f1d1a", pool: 0.3, shine: 0.66},
    // Yalnız hazır zallar üçün (serverdəki seçimdə yoxdur): zal köçürüləndə `copyAs` mövzusu göndərilir.
    marble: {name: "Mərmər zal", builtin: true, copyAs: "plaster", form: "rotunda", wall: "#e9e4da", floor: "#d8d0c2", ceiling: "#fbf9f4", glow: "#fffdf3", fog: "#ebe6dc", frame: "#8a6d40", label: "#fffdf8", ink: "#2a2620", pool: 0.42, shine: 0.8},
    museum: {name: "Rəsm qalereyası", builtin: true, copyAs: "night", form: "museum", dark: true, wall: "#1f4438", floor: "#7a4b28", ceiling: "#d9cba9", glow: "#ffe4b0", fog: "#152a23", frame: "#a87c30", gilt: "#dcb25e", band: 0.1, label: "#f7f0df", ink: "#2a1f12", pool: 0.3, shine: 0.8},
};
THEMES.brick.dark = THEMES.night.dark = true;
export const themeOf = id => THEMES[id] || THEMES.plaster;

export function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function canvasOf(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    return c;
}
const shade = (g, x, y, r, color, alpha) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, color); f.addColorStop(0.5, `${color}80`); f.addColorStop(1, `${color}00`);   // eyni rəngin şəffafı: boz ləkə qalmır
    g.globalAlpha = alpha; g.fillStyle = f; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.globalAlpha = 1;
};
/** Kənarda təkrarlananda tikiş görünməsin: ləkə qonşu kafellərə də çəkilir. */
function wrapShade(g, w, h, x, y, r, color, alpha) {
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) shade(g, x + dx, y + dy, r, color, alpha);
}

/** Qranitin dənələri. */
function speckle(g, w, h, rand, n) {
    for (let i = 0; i < n; i++) { const k = rand(); g.fillStyle = k > 0.6 ? "rgba(215,215,225,.13)" : k > 0.25 ? "rgba(0,0,0,.3)" : "rgba(165,130,115,.13)"; const q = 1 + rand() * 2.6; g.fillRect(rand() * w, rand() * h, q, q * (0.6 + rand())); }
}

export function wallTexture(id) {
    const t = themeOf(id), rand = rng(7);
    return canvasOf(1024, 1024, (g, w, h) => {
        g.fillStyle = t.wall; g.fillRect(0, 0, w, h);
        if (id === "brick") {
            const rows = 32, cols = 8, bh = h / rows, bw = w / cols;
            for (let r = 0; r < rows; r++) for (let c = -1; c < cols; c++) {
                const x = c * bw + (r % 2 ? bw / 2 : 0), wrapped = c === -1 ? cols - 1 : c, tone = rng(r * 97 + wrapped)();
                g.fillStyle = `hsl(${13 + tone * 9} ${34 + tone * 14}% ${38 + tone * 15}%)`;
                g.fillRect(x + 2.5, r * bh + 2.5, bw - 5, bh - 5);
                g.fillStyle = "rgba(255,235,215,.16)"; g.fillRect(x + 2.5, r * bh + 2.5, bw - 5, 2);
                g.fillStyle = "rgba(30,10,0,.22)"; g.fillRect(x + 2.5, r * bh + bh - 5, bw - 5, 2.5);
            }
            g.fillStyle = "rgba(230,215,200,.05)"; g.fillRect(0, 0, w, h);
        } else if (id === "wood") {
            const planks = 8, pw = w / planks;
            for (let p = 0; p < planks; p++) {
                const k = rand();
                g.fillStyle = `hsl(${30 + k * 5} ${38 + k * 8}% ${60 + k * 7}%)`; g.fillRect(p * pw, 0, pw, h);
                g.strokeStyle = "rgba(96,58,22,.16)";
                for (let i = 0; i < 16; i++) {
                    const x = p * pw + rand() * pw, sway = 3 + rand() * 6;
                    g.lineWidth = 0.6 + rand() * 1.4; g.beginPath();
                    for (let y = 0; y <= h; y += 32) g.lineTo(Math.min((p + 1) * pw - 2, Math.max(p * pw + 2, x + Math.sin((y / h) * Math.PI * 2) * sway)), y);
                    g.stroke();
                }
                g.fillStyle = "rgba(60,32,8,.45)"; g.fillRect(p * pw, 0, 2.5, h);
                g.fillStyle = "rgba(255,240,215,.3)"; g.fillRect(p * pw + 2.5, 0, 1.5, h);
            }
        } else if (id === "heritage") {                         // yonulmuş əhəngdaşı hörgüsü
            const rows = 10, bh = h / rows;
            for (let r = 0; r < rows; r++) {
                const cuts = [0, 0.24 + (r % 3) * 0.05, 0.52 + (r % 2) * 0.06, 0.8 - (r % 3) * 0.04].map(c => (c + (r % 2) * 0.11) * w);
                cuts.forEach((x, c) => {
                    const bw = (cuts[c + 1] ?? cuts[0] + w) - x, k = rand();
                    for (const dx of [0, -w]) {
                        g.fillStyle = `hsl(${38 + k * 4} ${46 + k * 8}% ${72 + k * 7}%)`; g.fillRect(x + dx + 2, r * bh + 2, bw - 4, bh - 4);
                        g.fillStyle = "rgba(255,250,230,.35)"; g.fillRect(x + dx + 2, r * bh + 2, bw - 4, 3);
                        g.fillStyle = "rgba(90,58,20,.2)"; g.fillRect(x + dx + 2, (r + 1) * bh - 5, bw - 4, 3);
                    }
                });
            }
            for (let i = 0; i < 1500; i++) { g.fillStyle = rand() > 0.5 ? "rgba(255,248,225,.16)" : "rgba(110,75,30,.12)"; g.fillRect(rand() * w, rand() * h, 1 + rand() * 5, 1 + rand() * 2); }
        } else if (id === "marble") {                           // iri mərmər lövhələr, damarlar
            for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
                const x = (c * w) / 2 + (r % 2 ? w / 4 : 0), y = (r * h) / 3, k = rand(), seeds = Array.from({length: 7}, () => [rand(), rand(), rand()]);
                for (const dx of [0, -w]) {
                    g.save(); g.beginPath(); g.rect(x + dx, y, w / 2, h / 3); g.clip(); g.fillStyle = `hsl(${38 + k * 5} ${20 + k * 7}% ${87 + k * 3}%)`; g.fillRect(x + dx, y, w / 2, h / 3);
                    for (const [a, b, d] of seeds) { g.strokeStyle = `rgba(${d > 0.6 ? "150,120,80" : "120,122,130"},${(0.08 + d * 0.13).toFixed(2)})`; g.lineWidth = 1 + d * 5; const y0 = y + a * (h / 3), y1 = y0 + (b - 0.35) * 260; g.beginPath(); g.moveTo(x + dx, y0); g.bezierCurveTo(x + dx + 170, y0 + 70 * (d - 0.4), x + dx + 300, y1 - 90 * (b - 0.5), x + dx + w / 2, y1); g.stroke(); }
                    g.restore(); g.fillStyle = "rgba(110,95,70,.3)"; g.fillRect(x + dx, y, 2, h / 3); g.fillStyle = "rgba(255,255,255,.6)"; g.fillRect(x + dx + 2, y, 2, h / 3);
                }
                g.fillStyle = "rgba(110,95,70,.3)"; g.fillRect(0, y, w, 2); g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(0, y + 2, w, 2);
            }
        } else if (id === "museum") {                           // yaşıl parça üzlük: növbəli buta və ulduz naxışı
            for (let x = 0; x < w; x += 4) { g.fillStyle = x % 8 ? "rgba(255,255,255,.018)" : "rgba(0,0,0,.05)"; g.fillRect(x, 0, 2, h); }
            const n = 4, c = w / n, leaf = (x, y, k, color) => { g.fillStyle = color; g.beginPath(); g.moveTo(x, y - 62 * k); g.bezierCurveTo(x + 52 * k, y - 18 * k, x + 34 * k, y + 44 * k, x, y + 58 * k); g.bezierCurveTo(x - 34 * k, y + 44 * k, x - 52 * k, y - 18 * k, x, y - 62 * k); g.fill(); };
            for (let r = 0; r <= n; r++) for (let q = 0; q <= n; q++) for (const [dx, dy] of [[0, 0], [c / 2, c / 2]]) {
                const x = q * c + dx, y = r * c + dy;
                leaf(x, y, 1, "#2a5747"); leaf(x, y, 0.72, "#1f4438"); leaf(x, y, 0.46, "#2e5f4d");
                g.strokeStyle = "#285343"; g.lineWidth = 5; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, y + 58); g.bezierCurveTo(x + s * 70, y + 52, x + s * 82, y - 10, x + s * 52, y - 40); g.stroke(); g.fillStyle = "#2a5747"; g.beginPath(); g.arc(x + s * 50, y - 44, 9, 0, 7); g.fill(); }
            }
        } else if (id === "memorial") {                         // cilalanmış tünd qranit lövhələr
            for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) { const k = rand(); g.fillStyle = `hsl(220 5% ${17 + k * 3.5}%)`; g.fillRect((c * w) / 2, (r * h) / 4, w / 2, h / 4); }
            speckle(g, w, h, rand, 9000);
            g.fillStyle = "rgba(0,0,0,.55)"; for (let r = 0; r < 4; r++) g.fillRect(0, (r * h) / 4, w, 2.5); for (let c = 0; c < 2; c++) g.fillRect((c * w) / 2, 0, 2.5, h);
            g.fillStyle = "rgba(255,240,215,.1)"; for (let r = 0; r < 4; r++) g.fillRect(0, (r * h) / 4 + 2.5, w, 1.5);
        } else if (id === "tech") {                             // metal lövhələr, incə birləşmələr
            for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
                const x = (c * w) / 2, y = (r * h) / 2, k = rand();
                g.fillStyle = `hsl(222 ${36 + k * 8}% ${14 + k * 3}%)`; g.fillRect(x, y, w / 2, h / 2);
                g.strokeStyle = "rgba(130,190,255,.2)"; g.lineWidth = 2; g.strokeRect(x + 6, y + 6, w / 2 - 12, h / 2 - 12);
                g.fillStyle = "rgba(150,210,255,.35)"; for (const [px, py] of [[22, 22], [w / 2 - 22, 22], [22, h / 2 - 22], [w / 2 - 22, h / 2 - 22]]) { g.beginPath(); g.arc(x + px, y + py, 3.5, 0, 7); g.fill(); }
            }
        } else {
            const dark = id === "night";
            for (let i = 0; i < 130; i++) wrapShade(g, w, h, rand() * w, rand() * h, 50 + rand() * 170, rand() > 0.5 ? (dark ? "#35506f" : "#fffaf0") : (dark ? "#121d2b" : "#d6ccbb"), dark ? 0.05 + rand() * 0.09 : 0.03 + rand() * 0.06);
            g.strokeStyle = dark ? "rgba(200,220,255,.045)" : "rgba(120,100,75,.07)";
            for (let i = 0; i < 260; i++) {
                const x = rand() * w, y = rand() * h, l = 20 + rand() * 90, a = rand() * Math.PI;
                g.lineWidth = 0.5 + rand() * 1.6; g.beginPath(); g.arc(x, y, l, a, a + 0.5 + rand() * 0.5); g.stroke();
            }
        }
    });
}

export function floorTexture(id) {
    const t = themeOf(id), rand = rng(21);
    return canvasOf(1024, 1024, (g, w, h) => {
        g.fillStyle = t.floor; g.fillRect(0, 0, w, h);
        if (id === "wood" || id === "plaster") {                // eninə düzülmüş taxta
            const rows = 12, rh = h / rows;
            for (let r = 0; r < rows; r++) {
                const cut = rand() * w;
                for (const [x0, x1] of [[0, cut], [cut, w]]) {
                    const k = rand(), light = id === "wood" ? 34 + k * 9 : 63 + k * 8;
                    g.fillStyle = `hsl(${28 + k * 6} ${id === "wood" ? 42 : 24}% ${light}%)`; g.fillRect(x0, r * rh, x1 - x0, rh);
                    g.strokeStyle = "rgba(60,35,12,.13)";
                    for (let i = 0; i < 7; i++) { const y = r * rh + rand() * rh; g.lineWidth = 0.6 + rand(); g.beginPath(); g.moveTo(x0, y); g.bezierCurveTo(x0 + (x1 - x0) / 3, y + 4, x0 + (x1 - x0) / 1.5, y - 4, x1, y); g.stroke(); }
                    g.fillStyle = "rgba(40,22,8,.4)"; g.fillRect(x0, r * rh, 1.6, rh);
                }
                g.fillStyle = "rgba(40,22,8,.38)"; g.fillRect(0, r * rh, w, 1.6);
            }
        } else if (id === "heritage") {                          // daş kafel, ortasında səkkizguşəli ulduz
            const n = 4, c = w / n;
            for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
                const x = (q + 0.5) * c, y = (r + 0.5) * c, k = rand();
                g.fillStyle = `hsl(36 ${36 + k * 6}% ${60 + k * 6}%)`; g.fillRect(x - c / 2 + 1.5, y - c / 2 + 1.5, c - 3, c - 3);
                g.fillStyle = (q + r) % 2 ? "#8d5a35" : "#46645f";
                for (const turn of [0, Math.PI / 4]) { g.save(); g.translate(x, y); g.rotate(turn); g.fillRect(-c * 0.2, -c * 0.2, c * 0.4, c * 0.4); g.restore(); }
                g.fillStyle = "#e3cb96"; g.beginPath(); g.arc(x, y, c * 0.11, 0, 7); g.fill();
            }
        } else if (id === "marble") {                            // açıq mərmər, küncləri tünd kiçik daşlı
            const n = 4, c = w / n;
            for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
                const k = rand(); g.save(); g.beginPath(); g.rect(q * c, r * c, c, c); g.clip(); g.fillStyle = (q + r) % 2 ? `hsl(36 ${20 + k * 6}% ${79 + k * 4}%)` : `hsl(40 ${22 + k * 6}% ${89 + k * 3}%)`; g.fillRect(q * c, r * c, c, c);
                for (let i = 0; i < 4; i++) { const y = (r + rand()) * c, e = (r + rand()) * c; g.strokeStyle = `rgba(125,112,95,${(0.07 + rand() * 0.1).toFixed(2)})`; g.lineWidth = 1 + rand() * 4; g.beginPath(); g.moveTo(q * c, y); g.bezierCurveTo((q + 0.35) * c, y + 34, (q + 0.6) * c, e - 34, (q + 1) * c, e); g.stroke(); }
                g.restore(); g.strokeStyle = "rgba(95,80,60,.28)"; g.lineWidth = 2; g.strokeRect(q * c, r * c, c, c);
            }
            for (let r = 0; r <= n; r++) for (let q = 0; q <= n; q++) { g.save(); g.translate(q * c, r * c); g.rotate(Math.PI / 4); g.fillStyle = "#6e6558"; g.fillRect(-26, -26, 52, 52); g.fillStyle = "#b08d4f"; g.fillRect(-9, -9, 18, 18); g.restore(); }
        } else if (id === "museum") {                            // parket: növbəli düzülmüş taxta kvadratlar
            const n = 6, c = w / n;
            for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) for (let i = 0; i < 4; i++) {
                const flat = (r + q) % 2, x = q * c + (flat ? 0 : (i * c) / 4), y = r * c + (flat ? (i * c) / 4 : 0), bw = flat ? c : c / 4, bh = flat ? c / 4 : c, k = rand();
                g.fillStyle = `hsl(${24 + k * 6} ${46 + k * 8}% ${30 + k * 9 + (flat ? 3 : 0)}%)`; g.fillRect(x, y, bw, bh); g.strokeStyle = "rgba(40,18,4,.16)"; g.lineWidth = 1;
                for (let j = 0; j < 3; j++) { const t = 4 + rand() * (c / 4 - 8); g.beginPath(); if (flat) { g.moveTo(x, y + t); g.lineTo(x + bw, y + t); } else { g.moveTo(x + t, y); g.lineTo(x + t, y + bh); } g.stroke(); }
                g.strokeStyle = "rgba(30,14,4,.5)"; g.lineWidth = 1.6; g.strokeRect(x, y, bw, bh);
            }
        } else if (id === "memorial") {
            for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { g.fillStyle = `hsl(220 6% ${9 + rand() * 3}%)`; g.fillRect((c * w) / 4, (r * h) / 4, w / 4, h / 4); }
            speckle(g, w, h, rand, 9000);
            g.fillStyle = "rgba(200,190,170,.13)"; for (let i = 0; i < 4; i++) { g.fillRect(0, (i * h) / 4, w, 2); g.fillRect((i * w) / 4, 0, 2, h); }
        } else if (id === "tech") {
            g.strokeStyle = "rgba(95,230,255,.34)"; g.lineWidth = 2;
            for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(0, (i * h) / 4); g.lineTo(w, (i * h) / 4); g.moveTo((i * w) / 4, 0); g.lineTo((i * w) / 4, h); g.stroke(); }
            g.fillStyle = "rgba(167,139,255,.8)"; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) { g.beginPath(); g.arc((i * w) / 4, (j * h) / 4, 6, 0, 7); g.fill(); }
        } else {                                                 // cilalanmış beton
            for (let i = 0; i < 150; i++) wrapShade(g, w, h, rand() * w, rand() * h, 40 + rand() * 190, rand() > 0.5 ? "#ffffff" : "#000000", 0.025 + rand() * 0.05);
            g.strokeStyle = "rgba(0,0,0,.28)"; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
        }
    });
}

/** Zalın sonundakı yazı: sadə zallarda vida mətni. Qalan formaların ucunu decor.js qurur, burada boş vərəq qalır. */
export function endTexture(form, ink = "#1d1a16") {
    if (form !== "wave") return canvasOf(2, 2, () => {});
    return canvasOf(1024, 1024, (g, w) => {
        g.translate(w / 2, w / 2);
        g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
        g.font = `700 104px ${SERIF}`; g.fillText("Təşəkkürlər", 0, -60); g.fillRect(-65, 28, 130, 6);
        g.font = `400 42px ${SANS}`; g.globalAlpha = 0.85; g.fillText("Sərgi burada bitir. Geri qayıdıb", 0, 96); g.fillText("əsərlərə bir də baxa bilərsiniz.", 0, 152);
    });
}
/** Əsərin arxasındakı işıq ləkəsi: ellips kənara çatmadan tam sönür (divarda kəsik xətt qalmasın). */
export function poolTexture() {
    return canvasOf(256, 256, (g, w) => {
        const f = g.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w / 2 - 2);
        for (let i = 0; i <= 10; i++) f.addColorStop(i / 10, `rgba(255,255,255,${(0.5 + 0.5 * Math.cos((Math.PI * i) / 10)).toFixed(3)})`);
        g.fillStyle = f; g.fillRect(0, 0, w, w);
    });
}
/** Gizli buta: qızılı naxış (axtarış oyunu). */
export function butaTexture() {
    return canvasOf(128, 160, g => {
        const leaf = k => { g.beginPath(); g.moveTo(64 + 34 * k, 80 - 68 * k); g.bezierCurveTo(64 - 8 * k, 80 - 62 * k, 64 - 52 * k, 80 - 6 * k, 64 - 46 * k, 80 + 34 * k); g.bezierCurveTo(64 - 40 * k, 80 + 78 * k, 64 + 40 * k, 80 + 78 * k, 64 + 46 * k, 80 + 28 * k); g.bezierCurveTo(64 + 50 * k, 80 - 6 * k, 64 + 8 * k, 80 - 14 * k, 64 + 10 * k, 80 - 40 * k); g.bezierCurveTo(64 + 11 * k, 80 - 54 * k, 64 + 24 * k, 80 - 62 * k, 64 + 34 * k, 80 - 68 * k); g.closePath(); };
        leaf(1); g.fillStyle = "#7a1f2b"; g.fill(); g.lineWidth = 7; g.strokeStyle = "#f0c24b"; g.stroke();
        leaf(0.58); g.fillStyle = "#f0c24b"; g.fill(); leaf(0.28); g.fillStyle = "#1f6f78"; g.fill();
    });
}
/** Yumşaq kölgə: düzbucağın özü kətandan kənarda çəkilir, içəri yalnız bulanıq kölgəsi düşür. */
export function shadowTexture() {
    return canvasOf(256, 256, (g, w) => {
        g.shadowColor = "rgba(0,0,0,.85)"; g.shadowBlur = 34; g.shadowOffsetX = 2 * w;
        g.fillStyle = "#000"; g.fillRect(-2 * w + 34, 34, w - 68, w - 68);
    });
}

export function wrapText(g, text, width, maxLines) {
    const lines = [];
    let line = "";
    for (const word of String(text || "").split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (g.measureText(next).width <= width || !line) line = next;
        else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, "…"); }
    for (let i = 0; i < lines.length; i++) while (lines[i].length > 2 && g.measureText(lines[i]).width > width) lines[i] = `${lines[i].slice(0, -2)}…`;
    return lines;
}

const SANS = 'system-ui, "Segoe UI", Roboto, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
export function labelTexture(work, theme) {
    return canvasOf(512, 288, (g, w, h) => {
        g.fillStyle = theme.label; g.fillRect(0, 0, w, h);
        g.fillStyle = theme.ink; g.textBaseline = "top";
        g.font = `700 42px ${SANS}`;
        const title = wrapText(g, work.title, w - 60, 2);
        title.forEach((l, i) => g.fillText(l, 30, 28 + i * 50));
        let y = 40 + title.length * 50;
        g.font = `400 33px ${SANS}`; g.fillText(wrapText(g, work.author, w - 60, 1)[0] || "", 30, y); y += 44;
        g.globalAlpha = 0.72; g.font = `400 28px ${SANS}`;
        g.fillText(wrapText(g, [work.technique, work.year].filter(Boolean).join(", "), w - 60, 1)[0] || "", 30, y);
    });
}
/** Girişdəki divar yazısı: sərginin adı və haqqında. */
export function introTexture(hall, theme, lightInk) {
    return canvasOf(1024, 1024, (g, w) => {
        g.fillStyle = lightInk ? "#f6f1e6" : theme.ink; g.textBaseline = "top";
        g.font = `400 34px ${SANS}`; g.globalAlpha = 0.8; g.fillText(wrapText(g, hall.unit_name || "WCU E-Universitet", w - 40, 1)[0], 20, 24); g.globalAlpha = 1;
        g.font = `700 104px ${SERIF}`;
        const title = wrapText(g, hall.title, w - 40, 3);
        title.forEach((l, i) => g.fillText(l, 20, 92 + i * 116));
        let y = 122 + title.length * 116;
        g.fillRect(20, y, 130, 6); y += 40;
        g.font = `400 38px ${SANS}`;
        wrapText(g, hall.description, w - 60, Math.max(1, Math.floor((900 - y) / 54))).forEach((l, i) => g.fillText(l, 20, y + i * 54));
        if (hall.curator) { g.globalAlpha = 0.8; g.font = `600 34px ${SANS}`; g.fillText(wrapText(g, `Kurator: ${hall.curator}`, w - 40, 1)[0], 20, 950); }
    });
}
