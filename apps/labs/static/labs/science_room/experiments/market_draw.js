// «Canlı bazar» rəsmləri: köhnə şəhər divarı və meydan, zolaqlı örtüklü köşklər, nar yeşikləri, adamlar.
// Ağır fon bir dəfə kənar kətana çəkilir; hər kadrda yalnız adamlar, etiketlər və işıq yenilənir.

export const SCENE_W = 748;
export const ROWS = [252, 420, 592];                     // piştaxtanın alt kənarı
export const LANES = [357, 722];                         // cərgələr arasında keçidlər (x)
export const slotAt = k => {
    const row = Math.floor(k / 8), col = k % 8;
    return {row, x: 62 + col * 78 + (col >= 4 ? 44 : 0), y: ROWS[row], aisle: ROWS[row] + 27};
};
export const MONO = {x: 330, y: 600, railX: 640, top: 236, bottom: 588, pMin: 1, pMax: 5};
export const monoY = p => MONO.bottom - ((p - MONO.pMin) / (MONO.pMax - MONO.pMin)) * (MONO.bottom - MONO.top);
export const monoPrice = y => MONO.pMin + ((MONO.bottom - y) / (MONO.bottom - MONO.top)) * (MONO.pMax - MONO.pMin);

const COATS = ["#3f6f8f", "#4c7a5b", "#8a5a7c", "#5b6aa3", "#7b6a4a", "#2f6f73", "#9a5b46", "#54606e"];
const APRONS = ["#f4ead2", "#e8d3a6", "#dfe6d2", "#f0dcc8"];
const SKINS = ["#f0c9a4", "#e3b48b", "#d8a27a", "#f3d3b5"];
const HAIRS = ["#2b211c", "#4a3327", "#1d1a1f", "#7a6a60"];
const SCARVES = ["#c0392b", "#d9822b", "#7b4fa0", "#2c7a7b"];

/** Sabit görkəm: nömrədən asılı paltar, dəri, baş geyimi. */
export function look(i, seller) {
    const h = (i * 7 + (seller ? 3 : 0)) % 8;
    return {coat: COATS[h], apron: seller ? APRONS[i % 4] : null, skin: SKINS[(i * 5) % 4], hair: HAIRS[(i * 3 + 1) % 4],
        head: ["papaq", "hair", "scarf", "hair", "cap", "scarf", "hair", "long"][(i * 5 + (seller ? 2 : 0)) % 8], scarf: SCARVES[(i * 3) % 4]};
}

export function createDraw(kit) {
    const {draw, fx} = kit;
    const {rgba, mix} = fx;

    /** Ayaqları (x, y)-də duran adam, boyu ≈ 64·s. walk — addım fazası (null: durur). */
    function person(g, x, y, s, k, {walk = null, dir = 1, carry = false, half = false, raise = 0, sad = false} = {}) {
        g.save();
        g.translate(x, y); g.scale(s * dir, s);
        const sw = walk == null ? 0 : Math.sin(walk);
        const bob = walk == null ? 0 : -Math.abs(Math.cos(walk)) * 1.6;
        if (!half) {
            g.fillStyle = "rgba(60,38,20,.22)"; g.beginPath(); g.ellipse(0, 1, 15, 4, 0, 0, 6.283); g.fill();
            g.strokeStyle = "#3a3230"; g.lineWidth = 5; g.lineCap = "round";
            g.beginPath(); g.moveTo(-3.5, -22); g.lineTo(-3.5 - sw * 7, -2); g.moveTo(3.5, -22); g.lineTo(3.5 + sw * 7, -2); g.stroke();
        }
        g.translate(0, bob);
        // arxa qol
        g.strokeStyle = mix(k.coat, "#000000", 0.25); g.lineWidth = 5; g.lineCap = "round";
        g.beginPath(); g.moveTo(-8, -41); g.lineTo(-10 + sw * 6, -25); g.stroke();
        // palto
        g.fillStyle = k.coat;
        g.beginPath(); g.moveTo(-8, -46); g.quadraticCurveTo(0, -50, 8, -46); g.quadraticCurveTo(12, -34, 11.5, -17); g.lineTo(-11.5, -17); g.quadraticCurveTo(-12, -34, -8, -46); g.fill();
        g.fillStyle = "rgba(255,255,255,.14)";
        g.beginPath(); g.moveTo(3, -48); g.quadraticCurveTo(12, -40, 11.5, -17); g.lineTo(5, -17); g.closePath(); g.fill();
        if (k.apron) { g.fillStyle = k.apron; g.beginPath(); g.moveTo(-6, -42); g.lineTo(6, -42); g.lineTo(8, -17); g.lineTo(-8, -17); g.closePath(); g.fill(); }
        // baş
        g.fillStyle = k.skin; g.fillRect(-2.5, -51, 5, 6);
        if (k.head === "long") { g.fillStyle = k.hair; g.beginPath(); g.ellipse(-1, -54, 9.5, 11, 0, 0, 6.283); g.fill(); }
        if (k.head === "scarf") { g.fillStyle = k.scarf; g.beginPath(); g.ellipse(-0.6, -55, 10, 11.5, 0, 0, 6.283); g.fill(); g.beginPath(); g.moveTo(-8, -50); g.lineTo(8, -50); g.lineTo(0, -40); g.closePath(); g.fill(); }
        g.fillStyle = k.skin; g.beginPath(); g.ellipse(0.8, -55.5, 7.4, 8.2, 0, 0, 6.283); g.fill();
        g.fillStyle = "#2a2220";
        g.beginPath(); g.arc(3.2, -56, 1, 0, 6.283); g.arc(-1.6, -56, 1, 0, 6.283); g.fill();
        g.strokeStyle = "rgba(90,40,30,.75)"; g.lineWidth = 1.1;
        g.beginPath(); if (sad) g.arc(1, -49.6, 2.4, 3.6, 5.8); else g.arc(1, -53, 2.6, 0.4, 2.7); g.stroke();
        if (k.head === "papaq") { g.fillStyle = k.hair; g.beginPath(); g.roundRect(-8.5, -69, 18, 10.5, [6, 6, 3, 3]); g.fill(); g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(-6, -67, 13, 2); }
        else if (k.head === "cap") { g.fillStyle = mix(k.coat, "#000000", 0.4); g.beginPath(); g.arc(0.5, -59.5, 8.2, Math.PI, 0); g.fill(); g.fillRect(3, -60.5, 10, 2.6); }
        else if (k.head !== "scarf") { g.fillStyle = k.hair; g.beginPath(); g.arc(0.3, -58.5, 8, Math.PI * 0.95, Math.PI * 0.02); g.quadraticCurveTo(2, -62, -7.6, -57); g.fill(); }
        // ön qol + yük
        g.strokeStyle = mix(k.coat, "#ffffff", 0.1); g.lineWidth = 5;
        g.beginPath(); g.moveTo(8, -41);
        if (raise > 0) g.lineTo(14, -41 - 18 * raise); else if (carry) g.lineTo(13, -29); else g.lineTo(10 - sw * 6, -25);
        g.stroke();
        if (carry) crate(g, 11, -21, 0.62, 5);
        g.restore();
    }

    /** Nar: tünd qırmızı şar, parıltı və «tac». */
    function pomegranate(g, x, y, r) {
        g.fillStyle = "#b3202c"; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
        g.fillStyle = "rgba(90,8,20,.35)"; g.beginPath(); g.arc(x + r * 0.25, y + r * 0.28, r * 0.72, 0, 6.283); g.fill();
        g.fillStyle = "#d9474a"; g.beginPath(); g.arc(x - r * 0.25, y - r * 0.25, r * 0.55, 0, 6.283); g.fill();
        g.fillStyle = "rgba(255,240,230,.75)"; g.beginPath(); g.arc(x - r * 0.4, y - r * 0.42, r * 0.18, 0, 6.283); g.fill();
        g.fillStyle = "#8c3a22"; g.beginPath(); g.moveTo(x - r * 0.35, y - r * 0.85); g.lineTo(x - r * 0.4, y - r * 1.4); g.lineTo(x - r * 0.08, y - r * 1.08); g.lineTo(x + r * 0.12, y - r * 1.45); g.lineTo(x + r * 0.3, y - r * 0.85); g.closePath(); g.fill();
    }
    /** Yeşik: (x, y) — dibin mərkəzi. */
    function crate(g, x, y, s, n = 6) {
        g.save(); g.translate(x, y); g.scale(s, s);
        for (let i = 0; i < n; i++) pomegranate(g, -14 + (i % 4) * 9.4 + (i >= 4 ? 4.6 : 0), i >= 4 ? -21 : -14.5, 5.6);
        g.fillStyle = "#b98549"; g.beginPath(); g.roundRect(-21, -13, 42, 13, 2); g.fill();
        g.strokeStyle = "#8b5e2f"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-21, -6.5); g.lineTo(21, -6.5); g.stroke(); g.strokeRect(-21, -13, 42, 13);
        g.restore();
    }

    function awning(g, x, y, w, h, color, cream = "#f6ecd8") {
        const n = Math.max(6, Math.round(w / 20)), sw = w / n;
        g.fillStyle = "rgba(60,38,20,.20)"; g.fillRect(x + 4, y + h + 3, w - 8, 9);
        for (let i = 0; i < n; i++) {
            const c = i % 2 ? cream : color;
            const gr = g.createLinearGradient(0, y, 0, y + h);
            gr.addColorStop(0, mix(c, "#ffffff", 0.18)); gr.addColorStop(1, mix(c, "#5b3218", 0.16));
            g.fillStyle = gr;
            const a = x + 8 + i * ((w - 16) / n), b = x + i * sw;
            g.beginPath(); g.moveTo(a, y); g.lineTo(a + (w - 16) / n + 0.5, y); g.lineTo(b + sw + 0.5, y + h); g.lineTo(b, y + h); g.closePath(); g.fill();
            g.fillStyle = mix(c, "#5b3218", 0.24);
            g.beginPath(); g.arc(b + sw / 2, y + h, sw / 2, 0, Math.PI); g.fill();
        }
    }
    function counter(g, x, y, w, h) {
        const gr = g.createLinearGradient(0, y - h, 0, y);
        gr.addColorStop(0, "#a8713d"); gr.addColorStop(1, "#7d4f29");
        g.fillStyle = "rgba(60,38,20,.22)"; g.beginPath(); g.ellipse(x + w / 2, y + 2, w / 2 + 8, 6, 0, 0, 6.283); g.fill();
        g.fillStyle = gr; g.fillRect(x, y - h, w, h);
        g.strokeStyle = "rgba(50,28,12,.35)"; g.lineWidth = 1;
        for (let i = 1; i < w / 39; i++) { g.beginPath(); g.moveTo(x + i * 39, y - h + 7); g.lineTo(x + i * 39, y); g.stroke(); }
        g.fillStyle = "#c89055"; g.beginPath(); g.roundRect(x - 4, y - h - 3, w + 8, 9, 3); g.fill();
        g.fillStyle = "rgba(255,240,210,.45)"; g.fillRect(x - 3, y - h - 2, w + 6, 1.6);
    }

    function city(g, W) {
        const sky = g.createLinearGradient(0, 0, 0, 150);
        sky.addColorStop(0, "#9cc7dc"); sky.addColorStop(0.7, "#f3e2c2"); sky.addColorStop(1, "#f0cf9c");
        g.fillStyle = sky; g.fillRect(0, 0, W, 160);
        // uzaq damlar
        g.fillStyle = "#cfb488";
        [[250, 74, 60], [312, 60, 44], [420, 70, 70], [560, 58, 46], [612, 76, 80], [700, 64, 60]].forEach(([x, y, w]) => g.fillRect(x, y, w, 60));
        g.fillStyle = "#c6a878"; g.beginPath(); g.arc(582, 60, 21, Math.PI, 0); g.fill(); g.fillRect(580, 28, 4, 14);
        // Qız qalası: əsas silindr + dayaq çıxıntısı
        const tw = g.createLinearGradient(132, 0, 214, 0);
        tw.addColorStop(0, "#e6cfa2"); tw.addColorStop(0.5, "#d2b27c"); tw.addColorStop(1, "#a98652");
        g.fillStyle = "#b8955f"; g.fillRect(206, 34, 26, 90);
        g.fillStyle = tw; g.beginPath(); g.moveTo(134, 124); g.lineTo(138, 20); g.quadraticCurveTo(172, 12, 208, 20); g.lineTo(212, 124); g.fill();
        g.strokeStyle = "rgba(110,78,36,.35)"; g.lineWidth = 1.4;
        for (let y = 28; y < 124; y += 6) { g.beginPath(); g.moveTo(137, y); g.quadraticCurveTo(172, y + 4, 210, y); g.stroke(); }
        g.fillStyle = "#6f5229"; [[166, 46], [166, 72], [166, 98]].forEach(([x, y]) => g.fillRect(x, y, 5, 9));
        // qala divarı, dişlər, tağlar
        g.fillStyle = "#dcc191"; g.fillRect(0, 92, W, 70);
        for (let x = 4; x < W; x += 26) { g.beginPath(); g.moveTo(x, 93); g.lineTo(x, 84); g.quadraticCurveTo(x + 8, 74, x + 16, 84); g.lineTo(x + 16, 93); g.fill(); }
        g.strokeStyle = "rgba(125,92,48,.28)"; g.lineWidth = 1;
        for (let y = 100, r = 0; y < 160; y += 10, r++) {
            g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
            for (let x = (r % 2) * 14; x < W; x += 28) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 10); g.stroke(); }
        }
    }
    function ground(g, W, y0, H) {
        const gr = g.createLinearGradient(0, y0, 0, H);
        gr.addColorStop(0, "#d9bd90"); gr.addColorStop(1, "#c39f6d");
        g.fillStyle = gr; g.fillRect(0, y0, W, H - y0);
        const rng = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
        for (let y = y0, r = 0; y < H; r++) {
            const h = 13 + r * 0.55;
            for (let x = -((r % 2) * 22); x < W; x += 44) {
                g.fillStyle = rgba(rng() > 0.5 ? "#8c6637" : "#fff3d6", 0.05 + rng() * 0.09);
                g.beginPath(); g.roundRect(x + 1.5, y + 1.5, 41, h - 3, 4); g.fill();
            }
            y += h;
        }
    }
    const TINT = ["#b5382f", "#2f7f79", "#c98a2b", "#7d3b52"];
    const layer = (W, H, paint) => {
        const c = document.createElement("canvas"); c.width = W * 2; c.height = H * 2;
        const g = c.getContext("2d"); if (g) { g.scale(2, 2); paint(g); }
        return c;
    };
    const blocks = ROWS.flatMap((y, r) => [0, 4].map(c => ({y, r, x: slotAt(r * 8 + c).x - 38, w: 4 * 78 - 2})));
    const back = layer(SCENE_W, 720, g => {
        city(g, SCENE_W); ground(g, SCENE_W, 158, 720);
        for (const b of blocks) {
            g.fillStyle = "rgba(74,42,20,.55)"; g.fillRect(b.x + 6, b.y - 92, b.w - 12, 60);
            g.fillStyle = "rgba(255,220,160,.10)"; g.fillRect(b.x + 6, b.y - 60, b.w - 12, 24);
            g.fillStyle = "#6d4523"; for (const px of [b.x + 2, b.x + b.w / 2 - 3, b.x + b.w - 8]) g.fillRect(px, b.y - 96, 6, 96);
            for (let i = 0; i < 2; i++) awning(g, b.x - 4 + i * (b.w / 2 + 2), b.y - 128, b.w / 2 + 4, 34, TINT[(b.r * 2 + (b.x > 300 ? 1 : 0) + i * 2 + b.r) % 4]);
        }
    });
    const front = layer(SCENE_W, 720, g => { for (const b of blocks) counter(g, b.x, b.y, b.w, 40); });
    const monoBack = layer(SCENE_W, 720, g => {
        city(g, SCENE_W); ground(g, SCENE_W, 158, 720);
        g.fillStyle = "rgba(60,38,20,.18)"; g.beginPath(); g.ellipse(MONO.x, MONO.y + 6, 270, 26, 0, 0, 6.283); g.fill();
        g.fillStyle = "rgba(74,42,20,.6)"; g.fillRect(118, 330, 424, 190);
        g.fillStyle = "#6d4523"; g.fillRect(110, 300, 14, 300); g.fillRect(536, 300, 14, 300);
        g.fillStyle = "#87582f"; g.fillRect(124, 402, 412, 9); g.fillRect(124, 456, 412, 9);
        for (let i = 0; i < 9; i++) { crate(g, 152 + i * 44, 402, 0.86, 7); if (i < 3 || i > 5) crate(g, 152 + i * 44, 456, 0.86, 7); }
        awning(g, 88, 246, 484, 74, "#b5382f");
        g.fillStyle = "#fff6e2"; g.beginPath(); g.roundRect(232, 206, 196, 38, 8); g.fill();
        g.strokeStyle = "#8b5e2f"; g.lineWidth = 3; g.stroke();
        g.fillStyle = "#7d2320"; g.font = draw.font(19, 800); g.textAlign = "center"; g.fillText("NAR KÖŞKÜ", 330, 232);
    });
    const monoFront = layer(SCENE_W, 720, g => {
        counter(g, 104, MONO.y, 452, 92);
        for (let i = 0; i < 9; i++) crate(g, 140 + i * 47, MONO.y - 92, 1.05, 7);
    });

    /** Qiymət etiketi piştaxtanın üzündə. */
    function slotTag(g, x, y, text, state) {
        const col = state === "sold" ? "#dff3df" : state === "closed" ? "#d8c7ad" : "#fffaf0";
        g.fillStyle = "rgba(40,20,8,.3)"; g.fillRect(x - 25, y - 27, 52, 20);
        g.fillStyle = col; g.fillRect(x - 26, y - 29, 52, 20);
        g.fillStyle = state === "sold" ? "#1c6b3a" : state === "closed" ? "#6b5439" : "#7d1d1d";
        g.font = draw.font(state === "open" ? 15 : 13, 800); g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(text, x, y - 18.5); g.textBaseline = "alphabetic";
    }
    /** Günün işığı: k 0…1 (səhər → axşam), night 0…1. */
    function light(g, k, night, t) {
        const dusk = Math.max(0, k - 0.6) / 0.4;
        if (dusk > 0) { g.fillStyle = `rgba(226,104,40,${0.16 * dusk})`; g.fillRect(0, 0, 1200, 720); }
        if (night > 0) { g.fillStyle = `rgba(20,24,62,${0.55 * night})`; g.fillRect(0, 0, 1200, 720); }
        // işıq zənciri
        g.strokeStyle = "rgba(60,40,24,.8)"; g.lineWidth = 1.5;
        const on = Math.max(dusk * 0.7, night);
        for (let s = 0; s < 3; s++) {
            const x0 = s * 250, y0 = 104;
            g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + 125, y0 + 34, x0 + 250, y0); g.stroke();
            for (let i = 1; i < 8; i++) {
                const u = i / 8, x = x0 + 250 * u, y = y0 + 68 * u * (1 - u) + 5;
                if (on > 0.02) { g.fillStyle = `rgba(255,205,110,${on * (0.24 + 0.05 * Math.sin(t * 3 + i + s))})`; g.beginPath(); g.arc(x, y, 13, 0, 6.283); g.fill(); }
                g.fillStyle = on > 0.02 ? "#ffe9b0" : "#e9dcc0"; g.beginPath(); g.arc(x, y, 3.6, 0, 6.283); g.fill();
            }
        }
    }
    /** Relsdə sürüşən böyük qiymət lövhəsi (tək köşk). */
    function priceRail(g, price, {hovered, active}) {
        const {railX: x, top, bottom} = MONO, y = monoY(price);
        g.fillStyle = "#5e3b1d"; g.beginPath(); g.roundRect(x - 6, top - 20, 12, bottom - top + 56, 5); g.fill();
        g.fillStyle = "rgba(255,235,200,.35)"; g.fillRect(x - 4, top - 14, 2.5, bottom - top + 40);
        g.font = draw.font(14, 700); g.textAlign = "left";
        for (let p = 1; p <= 5; p++) {
            g.strokeStyle = "#5e3b1d"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 6, monoY(p)); g.lineTo(x + 16, monoY(p)); g.stroke();
            if (Math.abs(p - price) > 0.33) { g.fillStyle = "#3d2510"; g.fillText(`${p} ₼`, x + 20, monoY(p) + 5); }
        }
        g.fillStyle = "rgba(50,25,8,.28)"; g.beginPath(); g.roundRect(x - 57, y - 20, 124, 48, 9); g.fill();
        g.fillStyle = active ? "#ffffff" : "#fff8e8"; g.beginPath(); g.roundRect(x - 62, y - 25, 124, 48, 9); g.fill();
        g.strokeStyle = active || hovered ? "#c0392b" : "#8b5e2f"; g.lineWidth = active || hovered ? 3.5 : 2.5; g.stroke();
        g.fillStyle = "#7d1d1d"; g.font = draw.font(24, 800); g.textAlign = "center"; g.fillText(`${kit.fmt(price, 2)} ₼`, x, y + 7);
        g.fillStyle = "#8b5e2f";
        for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x - 7, y + d * 32 - (d < 0 ? 0 : 2)); g.lineTo(x + 7, y + d * 32 - (d < 0 ? 0 : 2)); g.lineTo(x, y + d * 40 - (d < 0 ? 0 : 2)); g.closePath(); g.fill(); }
    }
    return {person, crate, slotTag, light, priceRail, back, front, monoBack, monoFront};
}
