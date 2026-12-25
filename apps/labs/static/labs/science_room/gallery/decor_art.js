// Zal bəzəyinin teksturları: xalça, şəbəkə pəncərə, yazı lövhəcikləri, İT zalının ucu. Hamısı kətanda çəkilir, ölçü ≤ 1024 px.
import {canvasOf, rng, wrapText} from "./themes.js";

/** Çatma tağın yolu (kətan və THREE.Shape üçün eynidir): a — yarım en, spring — tağın başladığı yer, top — zirvə. */
export function archPath(g, a, spring, top, base = 0) {
    const k = spring + (top - spring) * 0.62;
    g.moveTo(-a, base); g.lineTo(-a, spring);
    g.quadraticCurveTo(-a, k, 0, top); g.quadraticCurveTo(a, k, a, spring);
    g.lineTo(a, base); g.lineTo(-a, base);
}

const RUGS = {
    heritage: {field: "#7c1d20", deep: "#1d2f4d", light: "#ead9b0", gold: "#c8912f", green: "#3d6a55", rust: "#a8482a"},
    wood: {field: "#6b2a22", deep: "#2c3a3c", light: "#e8d8b8", gold: "#bf8a3a", green: "#5a6a48", rust: "#94502f"},
};
/** Qarabağ–Şirvan üslubunda həndəsi xalça: 128 × 256 ilmə, sonra böyüdülür ki, toxunuş görünsün. Uzununa təkrarlanır. */
export function carpetTexture(id) {
    const c = RUGS[id] || RUGS.heritage, W = 128, H = 256;
    const small = canvasOf(W, H, g => {
        const px = (color, x, y, w = 1, h = 1) => { g.fillStyle = color; g.fillRect(Math.round(x), Math.round(y), w, h); };
        /** Pilləli səkkizbucaqlı (göl): hər sətrin eni addım-addım dəyişir. */
        const gol = (cx, cy, r, color) => { for (let y = -r; y <= r; y++) { const e = Math.min(r, Math.floor((r * 1.5 - Math.abs(y)) / 2) * 2); px(color, cx - e, cy + y, 2 * e + 1, 1); } };
        const rhomb = (cx, cy, r, color) => { for (let y = -r; y <= r; y++) { const e = r - Math.abs(y); px(color, cx - e, cy + y, 2 * e + 1, 1); } };
        const star = (cx, cy, r, color) => { px(color, cx - r + 1, cy - r + 1, 2 * r - 1, 2 * r - 1); rhomb(cx, cy, Math.round(r * 1.4), color); };
        const hook = (x, y, sx, sy, color) => { px(color, sx > 0 ? x : x - 6, y, 7, 2); px(color, x + sx * 6 - (sx > 0 ? 1 : 0), sy > 0 ? y : y - 5, 2, 7); px(color, sx > 0 ? x + 2 : x - 4, y + sy * 5, 4, 2); };
        px(c.field, 0, 0, W, H);
        for (let y = 8; y < H; y += 16) for (let x = 30; x < W - 26; x += 14) rhomb(x + ((y / 16) % 2 ? 0 : 7), y, 2, (x + y) % 3 ? c.rust : c.gold);
        [64, 192].forEach((cy, i) => {
            gol(64, cy, 33, c.light); gol(64, cy, 31, i ? c.deep : c.green); gol(64, cy, 25, c.gold); gol(64, cy, 23, c.field);
            for (const sx of [-1, 1]) for (const sy of [-1, 1]) { hook(64 + sx * 11, cy + sy * 13, sx, sy, c.light); star(64 + sx * 16, cy, 3, c.gold); star(64, cy + sy * 17, 3, c.gold); }
            star(64, cy, 9, c.light); star(64, cy, 7, i ? c.green : c.deep); star(64, cy, 3, c.gold);
        });
        for (const cy of [0, 128, 256]) { for (const x of [42, 86]) { star(x, cy, 6, c.light); star(x, cy, 4, c.rust); rhomb(x, cy, 2, c.deep); } rhomb(64, cy, 11, c.deep); rhomb(64, cy, 8, c.light); rhomb(64, cy, 5, c.field); }
        // haşiyələr: orta zolaqda buta və ulduz, kənarlarda dişli su
        for (const s of [0, 1]) {
            const at = x => (s ? W - 1 - x : x), bar = (x, w, color) => px(color, s ? W - x - w : x, 0, w, H);
            bar(0, 24, c.deep); bar(1, 1, c.gold); bar(4, 15, c.light); bar(5, 13, c.deep); bar(21, 1, c.gold); bar(23, 1, c.light);
            for (let y = 0; y < H; y += 4) { px(c.rust, at(2), y, 1, 2); px(c.rust, at(22), y, 1, 2); }
            for (let y = 16; y < H; y += 32) {
                star(at(11), y, 5, c.gold); star(at(11), y, 3, c.field);
                rhomb(at(11), y + 16, 5, c.light); rhomb(at(11), y + 16, 3, c.rust); px(c.light, at(11) - (s ? 5 : -2), y + 9, 4, 2);
            }
        }
        const rand = rng(5);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x += 2) { g.fillStyle = rand() > 0.5 ? "rgba(255,240,210,.06)" : "rgba(20,0,0,.12)"; g.fillRect(x, y, 2, 1); }
    });
    return canvasOf(512, 1024, (g, w, h) => {
        g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, w, h);
        g.fillStyle = "rgba(0,0,0,.12)"; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    });
}

/** Şəbəkə pəncərə: səkkizguşəli ulduzlardan ağac tor, arası rəngli şüşə. Tağın kənarı şəffafdır. */
export function shebekeTexture(w, h, across) {
    const glass = ["#c5392e", "#e7a92f", "#1f7f99", "#2f9463", "#e9d9a4", "#7b3fa0"], rand = rng(across * 31);
    return canvasOf(w, h, g => {
        g.translate(w / 2, h); g.scale(1, -1);
        g.beginPath(); archPath(g, w / 2, h * 0.6, h); g.clip();
        g.fillStyle = "#f4dfa6"; g.fillRect(-w / 2, 0, w, h);
        const c = w / across, line = Math.max(3, c * 0.055), rows = Math.ceil(h / c);
        const star = (r, color, stroke) => {
            g.beginPath();
            for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, q = i % 2 ? r * 0.765 : r; g.lineTo(q * Math.cos(a), q * Math.sin(a)); }
            g.closePath(); g.fillStyle = color; g.fill(); if (stroke) { g.lineWidth = line; g.strokeStyle = "#4a2a12"; g.stroke(); }
        };
        for (let r = 0; r <= rows; r++) for (let q = 0; q < across; q++) {
            const k = (q + r * 2) % 4;
            g.save(); g.translate((q + 0.5 - across / 2) * c, (r + 0.5) * c);
            star(c * 0.5, glass[k], true); star(c * 0.3, glass[(k + 4) % 6], true); star(c * 0.13, "#fff3cc", true);
            g.restore();
            g.save(); g.translate((q - across / 2) * c, r * c); g.rotate(Math.PI / 4);
            g.fillStyle = glass[(k + 2) % 4]; g.lineWidth = line; g.strokeStyle = "#4a2a12"; const e = c * 0.17; g.fillRect(-e, -e, 2 * e, 2 * e); g.strokeRect(-e, -e, 2 * e, 2 * e); g.restore();
        }
        for (let i = 0; i < 60; i++) { g.fillStyle = rand() > 0.5 ? "rgba(255,255,240,.1)" : "rgba(60,20,0,.08)"; g.fillRect((rand() - 0.5) * w, rand() * h, rand() * c, rand() * c); }
        const sun = g.createRadialGradient(0, h * 0.58, 0, 0, h * 0.58, h * 0.6);
        sun.addColorStop(0, "rgba(255,248,215,.42)"); sun.addColorStop(1, "rgba(60,20,0,.22)"); g.fillStyle = sun; g.fillRect(-w / 2, 0, w, h);
        g.beginPath(); archPath(g, w / 2 - line, h * 0.6, h - line, line); g.lineWidth = line * 3; g.strokeStyle = "#4a2a12"; g.stroke();
    });
}
/** Pəncərədən döşəməyə düşən rəngli işıq: həmin naxışın bulanıq, kənarlara sönən surəti. */
export function spillTexture(source) {
    const tiny = canvasOf(24, 40, (g, w, h) => g.drawImage(source, 0, 0, w, h));
    return canvasOf(128, 256, (g, w, h) => {
        g.imageSmoothingQuality = "high"; g.drawImage(tiny, 0, 0, w, h);
        g.globalCompositeOperation = "destination-in";
        for (const [x1, y1] of [[w, 0], [0, h]]) { const f = g.createLinearGradient(0, 0, x1, y1); f.addColorStop(0, "rgba(0,0,0,0)"); f.addColorStop(0.3, "#000"); f.addColorStop(0.6, "#000"); f.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = f; g.fillRect(0, 0, w, h); }
    });
}

/** Eksponat adları bir vərəqdə: hər ad 256 × 64 px xanadadır. */
export function captionTexture(names, dark) {
    return canvasOf(512, 512, g => {
        g.textAlign = "center"; g.textBaseline = "middle"; g.font = '600 27px system-ui, "Segoe UI", Roboto, Arial, sans-serif';
        names.forEach((name, i) => {
            const x = (i % 2) * 256, y = Math.floor(i / 2) * 64;
            g.fillStyle = dark ? "#0b1424" : "#c79a4b"; g.fillRect(x, y, 256, 64);
            g.strokeStyle = dark ? "#5fe6ff" : "#6b4718"; g.lineWidth = 3; g.strokeRect(x + 4, y + 4, 248, 56);
            g.fillStyle = dark ? "#e2f6ff" : "#2d1a08"; g.fillText(wrapText(g, name, 232, 1)[0] || "", x + 128, y + 34);
        });
    });
}

/** Tarix zalında karnizin üstündəki naxış zolağı: ulduz və buta növbəsi, uzununa təkrarlanır. */
export function friezeTexture() {
    return canvasOf(512, 256, (g, w, h) => {
        g.fillStyle = "#1f4e5f"; g.fillRect(0, 0, w, h);
        for (const [y, t, c] of [[0, 20, "#b98a3c"], [24, 5, "#f0deb0"], [h - 20, 20, "#b98a3c"], [h - 29, 5, "#f0deb0"]]) { g.fillStyle = c; g.fillRect(0, y, w, t); }
        const star = (x, r, c) => { g.fillStyle = c; for (const a of [0, Math.PI / 4]) { g.save(); g.translate(x, h / 2); g.rotate(a); g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); } };
        for (const x of [0, 256, 512]) { star(x, 62, "#f0deb0"); star(x, 54, "#8c2a22"); star(x, 34, "#d9a93f"); star(x, 16, "#1f4e5f"); }
        for (const x of [128, 384]) { g.save(); g.translate(x, h / 2); g.rotate(Math.PI / 4); for (const [r, c] of [[42, "#f0deb0"], [35, "#2f7a6a"], [18, "#f0deb0"], [11, "#8c2a22"]]) { g.fillStyle = c; g.fillRect(-r, -r, 2 * r, 2 * r); } g.restore(); }
    });
}
/** Xatirə zalında lövhələrin arxasındakı açıq daş: travertinin üfüqi damarları. */
export function stoneTexture() {
    const rand = rng(17);
    return canvasOf(512, 512, (g, w, h) => {
        g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) { const y = Math.floor(rand() * h), t = 1 + rand() * 7; g.fillStyle = rand() > 0.5 ? "rgba(120,95,60,.045)" : "rgba(70,60,45,.035)"; g.fillRect(0, y, w, t); }
        for (let i = 0; i < 200; i++) { g.fillStyle = "rgba(80,60,35,.09)"; g.fillRect(rand() * w, rand() * h, 3 + rand() * 16, 1 + rand() * 1.6); }
        g.fillStyle = "rgba(60,48,30,.35)"; g.fillRect(0, 0, w, 2); g.fillRect(0, h / 2, w, 2); g.fillRect(w * 0.3, 0, 2, h / 2); g.fillRect(w * 0.8, h / 2, 2, h / 2);
    });
}

/** İT zalının uc divarı: ortadan yayılan çap lövhəsi yolları və halqalar. */
export function circuitTexture() {
    const rand = rng(64);
    return canvasOf(1024, 672, (g, w, h) => {
        g.fillStyle = "#0b1428"; g.fillRect(0, 0, w, h);
        const cx = w / 2, cy = h * 0.545, halo = g.createRadialGradient(cx, cy, 20, cx, cy, 430);
        halo.addColorStop(0, "rgba(70,170,255,.5)"); halo.addColorStop(0.5, "rgba(80,90,230,.16)"); halo.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = halo; g.fillRect(0, 0, w, h);
        g.lineCap = "round";
        for (let i = 0; i < 46; i++) {
            const side = i % 2 ? 1 : -1, y0 = cy + (i - 23) * 8.4, x0 = cx + side * Math.sqrt(Math.max(0, 205 ** 2 - (y0 - cy) ** 2)), x1 = x0 + side * (30 + rand() * 90), dy = (y0 - cy) * (0.5 + rand() * 0.7), x2 = x1 + side * Math.abs(dy), x3 = x2 + side * (20 + rand() * 170);
            g.strokeStyle = g.fillStyle = ["rgba(95,230,255,.75)", "rgba(167,139,255,.7)", "rgba(95,230,255,.35)"][i % 3]; g.lineWidth = i % 5 ? 2 : 4;
            g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0); g.lineTo(x2, y0 + dy); g.lineTo(x3, y0 + dy); g.stroke();
            g.beginPath(); g.arc(x3, y0 + dy, 5, 0, 7); g.fill();
        }
        for (const [r, lw, color, from, to] of [[200, 7, "#5fe6ff", 0.2, 5.4], [180, 3, "#a78bff", 1.4, 7.2], [158, 14, "#1d3f63", 0, 6.29], [158, 14, "#5fe6ff", -0.6, 1.1]]) { g.strokeStyle = color; g.lineWidth = lw; g.beginPath(); g.arc(cx, cy, r, from, to); g.stroke(); }
    });
}
