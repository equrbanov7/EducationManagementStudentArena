// Bakteriyalar və antibiotik — ümumi rəsm: laboratoriya fonu, aqarlı kasa, sınaq şüşəsi, bakteriya çubuqları, kağız kart.
export const TAU = Math.PI * 2;
export const INK = "#22343a", SOFT = "#566970", CORAL = "#c8502f", TEAL = "#1f7f86", GOLD = "#b7791f";

export function createDraw(kit) {
    const {draw, fx} = kit, {mix, rgba} = fx, cache = {};
    function text(g, s, x, y, size = 14, color = INK, align = "left", weight = 650) { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); }
    function panel(g, x, y, w, h, r, c1, c2) { const p = g.createLinearGradient(x, y, x, y + h); p.addColorStop(0, c1); p.addColorStop(1, c2 ?? c1); g.fillStyle = p; draw.roundRect(g, x, y, w, h, r); g.fill(); }
    function sprite(key, w, h, paint) { if (!cache[key]) { const c = document.createElement("canvas"); c.width = Math.ceil(w * 1.5); c.height = Math.ceil(h * 1.5); const q = c.getContext("2d"); q.scale(1.5, 1.5); paint(q); cache[key] = c; } return cache[key]; }
    const layer = (g, key, w, h, paint, x = 0, y = 0) => g.drawImage(sprite(key, w, h, paint), x, y, w, h);
    const noise = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
    function button(g, r, label, {on, hot, size = 15, off} = {}) {
        const c = off ? ["#d9dedc", "#c9cfcd"] : on ? ["#2a959c", "#1a6d74"] : hot ? ["#ffffff", "#e6efee"] : ["#f8fbfa", "#d8e3e1"];
        panel(g, r.x, r.y, r.w, r.h, 9, c[0], c[1]); g.strokeStyle = "rgba(20,60,66,.4)"; g.lineWidth = 1; g.stroke(); text(g, label, r.x + r.w / 2, r.y + r.h / 2 + size * 0.36, size, off ? "#5b6664" : on ? "#fff" : INK, "center", 750);
    }
    function card(g, r) { g.fillStyle = "rgba(8,30,34,.3)"; draw.roundRect(g, r.x + 4, r.y + 7, r.w, r.h, 13); g.fill(); panel(g, r.x, r.y, r.w, r.h, 13, "#fffefa", "#f1efe4"); }
    /** Mikrobiologiya otağı: tünd yaşıl-mavi divar, işıqlı rəf, ağ dəzgah. */
    function lab(g) {
        layer(g, "lab", 1200, 720, q => {
            const w = q.createLinearGradient(0, 0, 0, 600); w.addColorStop(0, "#1d454c"); w.addColorStop(1, "#3d747a"); q.fillStyle = w; q.fillRect(0, 0, 1200, 600);
            q.strokeStyle = "rgba(255,255,255,.05)"; q.lineWidth = 2; for (let y = 0; y < 600; y += 50) for (let x = (y / 50 % 2) * 50; x < 1200; x += 100) q.strokeRect(x, y, 100, 50);
            const l = q.createRadialGradient(330, 60, 20, 330, 160, 700); l.addColorStop(0, "rgba(255,240,205,.32)"); l.addColorStop(1, "rgba(255,240,205,0)"); q.fillStyle = l; q.fillRect(0, 0, 1200, 600);
            const b = q.createLinearGradient(0, 600, 0, 720); b.addColorStop(0, "#eef0ea"); b.addColorStop(0.12, "#d3d9d4"); b.addColorStop(1, "#98a6a3"); q.fillStyle = b; q.fillRect(0, 600, 1200, 120); q.fillStyle = "#fff"; q.fillRect(0, 600, 1200, 2);
            const r = noise(5); for (let i = 0; i < 260; i++) { q.fillStyle = `rgba(60,80,80,${r() * 0.12})`; q.fillRect(r() * 1200, 606 + r() * 110, 1 + r() * 3, 1); }
        });
    }
    /** Aqarlı Petri kasası. */
    function dish(g, x, y, r, tint = "#ecd9a4") {
        layer(g, "dish" + r + tint, r * 2 + 80, r * 2 + 80, q => {
            const c = r + 40; q.translate(c, c); const s = q.createRadialGradient(6, 14, r * 0.8, 6, 14, r + 34); s.addColorStop(0, "rgba(4,20,24,.5)"); s.addColorStop(1, "rgba(4,20,24,0)"); q.fillStyle = s; q.beginPath(); q.arc(6, 14, r + 34, 0, TAU); q.fill();
            const a = q.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r); a.addColorStop(0, mix(tint, "#ffffff", 0.45)); a.addColorStop(0.75, tint); a.addColorStop(1, mix(tint, "#6b4d12", 0.25)); q.fillStyle = a; q.beginPath(); q.arc(0, 0, r, 0, TAU); q.fill();
            q.lineWidth = 9; q.strokeStyle = "rgba(235,248,250,.65)"; q.beginPath(); q.arc(0, 0, r + 4, 0, TAU); q.stroke(); q.lineWidth = 1.5; q.strokeStyle = "rgba(30,60,66,.6)"; for (const k of [-1, 9]) { q.beginPath(); q.arc(0, 0, r + k, 0, TAU); q.stroke(); }
        }, x - r - 40, y - r - 40);
    }
    function gloss(g, x, y, r) { g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.arc(x, y, r - 13, 3.5, 4.35); g.stroke(); g.lineWidth = 3; g.beginPath(); g.arc(x, y, r - 13, 4.45, 4.6); g.stroke(); }
    /** Çubuqvarı bakteriya: L uzunluq, s qalınlıq. */
    function rod(g, x, y, a, L, s, color, pinch = 0) {
        g.save(); g.translate(x, y); g.rotate(a); g.lineCap = "round"; g.strokeStyle = mix(color, "#0b2228", 0.45); g.lineWidth = s + 2.5; g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke(); g.strokeStyle = color; g.lineWidth = s; g.stroke();
        g.strokeStyle = mix(color, "#ffffff", 0.55); g.lineWidth = s * 0.28; g.beginPath(); g.moveTo(-L / 2, -s * 0.2); g.lineTo(L / 2, -s * 0.2); g.stroke();
        if (pinch > 0) { g.strokeStyle = mix(color, "#0b2228", 0.5); g.lineWidth = 2; g.beginPath(); g.moveTo(0, -s * 0.5); g.lineTo(0, s * 0.5); g.stroke(); } g.restore();
    }
    /** Okulyardan görünən dairə. */
    function eyepiece(g, x, y, r) {
        layer(g, "eye" + r, r * 2 + 90, r * 2 + 90, q => { const c = r + 45; q.translate(c, c); const o = q.createLinearGradient(-r, -r, r, r); o.addColorStop(0, "#5b686d"); o.addColorStop(0.5, "#20292d"); o.addColorStop(1, "#0c1214"); q.fillStyle = o; q.beginPath(); q.arc(0, 0, r + 26, 0, TAU); q.fill(); q.strokeStyle = "rgba(255,255,255,.22)"; q.lineWidth = 2; q.beginPath(); q.arc(0, 0, r + 24, 0, TAU); q.stroke(); q.strokeStyle = "rgba(255,255,255,.1)"; for (let i = 0; i < 90; i++) { const a = (i / 90) * TAU; q.beginPath(); q.moveTo(Math.cos(a) * (r + 14), Math.sin(a) * (r + 14)); q.lineTo(Math.cos(a) * (r + 23), Math.sin(a) * (r + 23)); q.stroke(); } const f = q.createRadialGradient(0, 0, r * 0.2, 0, 0, r); f.addColorStop(0, "#f2f6df"); f.addColorStop(0.75, "#d6e3c8"); f.addColorStop(1, "#8fa694"); q.fillStyle = f; q.beginPath(); q.arc(0, 0, r, 0, TAU); q.fill(); }, x - r - 45, y - r - 45);
    }
    /** Sınaq şüşəsi: y — dib. turb: bulanıqlıq 0…1. */
    function tube(g, x, y, turb, label, {w = 44, h = 168, hot, cap = "#2c7f86"} = {}) {
        g.beginPath(); g.moveTo(x - w / 2, y - h); g.lineTo(x - w / 2, y - w / 2); g.arc(x, y - w / 2, w / 2, Math.PI, 0, true); g.lineTo(x + w / 2, y - h); g.closePath(); g.fillStyle = "rgba(226,243,246,.4)"; g.fill();
        g.save(); g.clip(); g.fillStyle = mix("#f3e6b4", "#cfae5c", turb); g.globalAlpha = 0.72 + 0.28 * turb; g.fillRect(x - w, y - h * 0.68, w * 2, h); g.globalAlpha = 1; g.fillStyle = "rgba(255,255,255,.5)"; g.fillRect(x - w, y - h * 0.68, w * 2, 2); if (turb > 0.15) { g.fillStyle = `rgba(120,88,20,${turb * 0.3})`; for (let i = 0; i < 26 * turb; i++) g.fillRect(x - w / 2 + ((i * 17) % w), y - 10 - ((i * 29) % (h * 0.55)), 2, 2); } g.restore();
        g.strokeStyle = hot ? "#ffd880" : "rgba(235,248,250,.95)"; g.lineWidth = hot ? 3.5 : 2; g.stroke(); g.fillStyle = "rgba(255,255,255,.6)"; g.fillRect(x - w / 2 + 6, y - h + 24, 4, h - 60); panel(g, x - w / 2 - 4, y - h - 14, w + 8, 24, 5, mix(cap, "#ffffff", 0.3), cap);
        if (label) { panel(g, x - w / 2 - 1, y - h * 0.56, w + 2, 26, 3, "#fffdf4", "#f0ead6"); text(g, label, x, y - h * 0.56 + 18, 14, INK, "center", 800); }
    }
    return {text, panel, layer, noise, button, card, lab, dish, gloss, rod, eyepiece, tube, mix, rgba, roundRect: draw.roundRect, tag: draw.tag, shadow: draw.shadow, arrow: draw.arrow};
}
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
export const pow10 = e => "10" + (e < 0 ? "⁻" : "") + String(Math.abs(e)).replace(/\d/g, d => SUP[d]);
/** 1,2·10⁸ şəklində yazı. */
export function sci(v, digits = 1) { if (!(v >= 1)) return "0"; if (v < 1000) return String(Math.round(v)); let e = Math.floor(Math.log10(v) + 1e-9), m = v / 10 ** e; if (Number(m.toFixed(digits)) >= 10) { e++; m /= 10; } return `${m.toFixed(digits).replace(".", ",")}·${pow10(e)}`; }
export const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
