// «Seçki sistemləri» rəsmləri: uydurma Nağılyurdun meydanı, seçici fiqurları, namizəd nişanları, düymələr.
export const FACE = {
    A: {name: "Günəş", color: "#e0a024", dark: "#7d5204"}, B: {name: "Çinar", color: "#4f9a57", dark: "#1f5227"}, C: {name: "Dalğa", color: "#3f86bf", dark: "#154469"}, D: {name: "Nar", color: "#c8463f", dark: "#6e1613"}, E: {name: "Durna", color: "#7c6aa6", dark: "#3c2f5e"}, F: {name: "Ulduz", color: "#6e7b86", dark: "#2f3a43"},
};
export const PARTY_FACE = {nar: "D", cinar: "B", dalga: "C", gunes: "A", durna: "E", ulduz: "F"};
export const inside = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

export function createDraw(kit, stage) {
    const {draw, fx} = kit, {mix, rgba} = fx;
    const text = (g, s, x, y, {size = 14, weight = 700, color = "#2a2f38", align = "left"} = {}) => { g.font = draw.font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); };
    const sheet = (w, h, fn) => { const c = document.createElement("canvas"); c.width = w * 2; c.height = h * 2; const g = c.getContext("2d"); g.scale(2, 2); fn(g); return c; };
    const seeded = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

    /** Nişan: rəngli disk içində simvol. */
    function emblem(g, k, x, y, r, {dim = false, ring = false} = {}) {
        const f = FACE[k]; g.save(); g.translate(x, y); if (dim) g.globalAlpha *= 0.35;
        const gr = g.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r); gr.addColorStop(0, mix(f.color, "#ffffff", 0.35)); gr.addColorStop(1, f.color); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 6.283); g.fill(); if (ring) { g.strokeStyle = "#fff"; g.lineWidth = Math.max(1.5, r * 0.09); g.stroke(); }
        g.scale(r / 20, r / 20); g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.lineWidth = 2.4; g.lineCap = "round"; g.lineJoin = "round";
        if (k === "A") { g.beginPath(); g.arc(0, 0, 5.6, 0, 6.283); g.fill(); for (let i = 0; i < 8; i++) { const a = i * 0.785; g.beginPath(); g.moveTo(Math.cos(a) * 8.6, Math.sin(a) * 8.6); g.lineTo(Math.cos(a) * 12.6, Math.sin(a) * 12.6); g.stroke(); } }
        else if (k === "B") { g.beginPath(); g.moveTo(0, 13); g.lineTo(0, 1); g.stroke(); g.beginPath(); for (const [a, b, c] of [[0, -7, 6], [-6, -2, 5], [6, -2, 5], [0, 0, 5]]) { g.moveTo(a + c, b); g.arc(a, b, c, 0, 6.283); } g.fill(); }
        else if (k === "C") { for (const d of [-5, 2, 9]) { g.beginPath(); g.moveTo(-12, d); g.quadraticCurveTo(-8, d - 6, -4, d); g.quadraticCurveTo(0, d + 5, 4, d); g.quadraticCurveTo(8, d - 6, 12, d); g.stroke(); } }
        else if (k === "D") { g.beginPath(); g.arc(0, 3, 9, 0, 6.283); g.fill(); g.beginPath(); g.moveTo(-4, -5); g.lineTo(-5, -12); g.lineTo(-1.6, -8.5); g.lineTo(0, -13); g.lineTo(1.6, -8.5); g.lineTo(5, -12); g.lineTo(4, -5); g.fill(); g.fillStyle = f.color; for (const [a, b] of [[-3, 2], [2, 0], [1, 5], [-2, 7], [5, 4]]) { g.beginPath(); g.arc(a, b, 1.5, 0, 6.283); g.fill(); } }
        else if (k === "E") { g.beginPath(); g.moveTo(-13, -3); g.quadraticCurveTo(-5, -9, 0, 0); g.quadraticCurveTo(5, -9, 13, -3); g.quadraticCurveTo(6, -3, 2, 5); g.lineTo(0, 12); g.lineTo(-2, 5); g.quadraticCurveTo(-6, -3, -13, -3); g.fill(); }
        else { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -1.571 + i * 0.6283, q = i % 2 ? 4.8 : 11.5; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.fill(); }
        g.restore();
    }
    const SKIN = ["#f0c9a4", "#e3b48b", "#d8a27a", "#f3d3b5"], HAIR = ["#2b211c", "#4a3327", "#7a6a60", "#1d1a1f", "#b9ada0"];
    /** Seçici: ayaqları (x, y)-də, boyu ≈ 26·s. */
    function voter(g, x, y, i, color, {walk = 0, s = 1, dim = false} = {}) {
        g.save(); g.translate(x, y); g.scale(s, s); if (dim) g.globalAlpha *= 0.3; const sw = Math.sin(walk) * (walk ? 1 : 0);
        g.fillStyle = "rgba(40,30,20,.2)"; g.beginPath(); g.ellipse(0, 0.5, 7, 2.2, 0, 0, 6.283); g.fill(); g.strokeStyle = "#3a3440"; g.lineWidth = 2.6; g.lineCap = "round"; g.beginPath(); g.moveTo(-1.8, -8); g.lineTo(-1.8 - sw * 3, -1); g.moveTo(1.8, -8); g.lineTo(1.8 + sw * 3, -1); g.stroke();
        g.fillStyle = color; g.beginPath(); g.moveTo(-4, -18); g.quadraticCurveTo(0, -20.5, 4, -18); g.lineTo(5.6, -6.5); g.lineTo(-5.6, -6.5); g.closePath(); g.fill(); g.fillStyle = "rgba(255,255,255,.2)"; g.fillRect(1, -18, 2.6, 11);
        g.fillStyle = SKIN[i % 4]; g.beginPath(); g.arc(0, -22.5, 4.3, 0, 6.283); g.fill(); g.fillStyle = HAIR[i % 5]; g.beginPath(); g.arc(0, -23.6, 4.4, Math.PI * 0.95, Math.PI * 2.05); g.fill(); if (i % 3 === 0) { g.fillRect(-4.6, -24, 2.2, 6); g.fillRect(2.4, -24, 2.2, 6); } g.restore();
    }
    const plaza = sheet(stage.W, stage.H, g => {
        const rnd = seeded(77), sky = g.createLinearGradient(0, 0, 0, 250); sky.addColorStop(0, "#5f93b8"); sky.addColorStop(0.7, "#f3dcc0"); sky.addColorStop(1, "#f2c9a0"); g.fillStyle = sky; g.fillRect(0, 0, stage.W, 260);
        g.fillStyle = "#8ba0ae"; g.beginPath(); g.moveTo(0, 190); for (let x = 0; x <= 1200; x += 20) g.lineTo(x, 150 - 34 * Math.sin(x / 120) - 16 * Math.sin(x / 47)); g.lineTo(1200, 260); g.lineTo(0, 260); g.fill();
        for (let x = -20; x < 1200;) { const w = 54 + rnd() * 54, h = 70 + rnd() * 70, c = ["#d9b48c", "#cfa07c", "#e2c8a2", "#c79a86"][Math.floor(rnd() * 4)]; g.fillStyle = c; g.fillRect(x, 246 - h, w, h); g.fillStyle = "rgba(90,50,30,.16)"; g.fillRect(x + w - 9, 246 - h, 9, h); g.fillStyle = ["#a3563b", "#8f4a3a", "#b06a42"][Math.floor(rnd() * 3)]; g.beginPath(); g.moveTo(x - 5, 246 - h); g.lineTo(x + w / 2, 246 - h - 22); g.lineTo(x + w + 5, 246 - h); g.fill(); for (let a = x + 10; a < x + w - 16; a += 19) for (let b = 258 - h; b < 226; b += 27) { g.fillStyle = rnd() < 0.3 ? "#ffe2a0" : "#6f7f8d"; g.beginPath(); g.roundRect(a, b, 9, 15, [5, 5, 0, 0]); g.fill(); } x += w + 3; }
        const gr = g.createLinearGradient(0, 240, 0, 720); gr.addColorStop(0, "#d8c5a4"); gr.addColorStop(1, "#b79d78"); g.fillStyle = gr; g.fillRect(0, 240, stage.W, 480);
        for (let r = 0, y = 244; y < 720; r++) { const h = 9 + r * 1.7; for (let x = -((r * 37) % 60); x < 1200; x += 60 + r) { g.fillStyle = `rgba(${rnd() < 0.5 ? "255,244,220" : "110,80,50"},${0.05 + rnd() * 0.08})`; g.beginPath(); g.roundRect(x + 1, y + 1, 57 + r, h - 2, 3); g.fill(); } y += h; }
        const l = g.createRadialGradient(400, 330, 40, 400, 330, 560); l.addColorStop(0, "rgba(255,246,220,.45)"); l.addColorStop(1, "rgba(255,246,220,0)"); g.fillStyle = l; g.fillRect(0, 0, stage.W, stage.H);
        g.strokeStyle = "rgba(90,60,40,.6)"; g.lineWidth = 1.4; for (const [a, b, d] of [[0, 268, 22], [268, 536, 24], [536, 804, 22]]) { g.beginPath(); g.moveTo(a, 34); g.quadraticCurveTo((a + b) / 2, 34 + d * 2, b, 34); g.stroke(); for (let i = 1; i < 9; i++) { const u = i / 9, x = a + (b - a) * u, y = 34 + d * 4 * u * (1 - u); g.fillStyle = ["#c8463f", "#e0a024", "#4f9a57", "#3f86bf"][i % 4]; g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.lineTo(x, y + 14); g.fill(); } }
    });
    const hall = sheet(stage.W, stage.H, g => {
        const gr = g.createLinearGradient(0, 0, 0, stage.H); gr.addColorStop(0, "#26324a"); gr.addColorStop(1, "#1a2233"); g.fillStyle = gr; g.fillRect(0, 0, stage.W, stage.H); for (let x = 20; x < 580; x += 80) { g.fillStyle = "rgba(255,255,255,.035)"; g.fillRect(x, 0, 34, 410); }
        const l = g.createRadialGradient(295, 60, 20, 295, 60, 440); l.addColorStop(0, "rgba(255,226,170,.28)"); l.addColorStop(1, "rgba(255,226,170,0)"); g.fillStyle = l; g.fillRect(0, 0, stage.W, stage.H); g.fillStyle = "#141b29"; draw.roundRect(g, 588, 20, 596, 684, 14); g.fill(); g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 1.5; g.stroke(); g.fillStyle = "rgba(10,14,22,.55)"; draw.roundRect(g, 16, 424, 560, 280, 14); g.fill();
    });
    function panel(g, x, y, w, h, tone = "#fbf6ea") { g.fillStyle = "rgba(30,20,10,.25)"; draw.roundRect(g, x + 3, y + 5, w, h, 10); g.fill(); g.fillStyle = tone; draw.roundRect(g, x, y, w, h, 10); g.fill(); g.strokeStyle = "rgba(80,60,30,.35)"; g.lineWidth = 1; g.stroke(); }
    function button(g, r, label, {on = false, hover = false, off = false, size = 15, main = false} = {}) {
        g.fillStyle = "rgba(20,14,8,.3)"; draw.roundRect(g, r.x + 2, r.y + 3, r.w, r.h, 9); g.fill(); g.fillStyle = off ? "#b9b4a8" : on ? "#233a5e" : main ? (hover ? "#ffd070" : "#f0b541") : hover ? "#ffffff" : "#f6eeda"; draw.roundRect(g, r.x, r.y, r.w, r.h, 9); g.fill(); g.strokeStyle = on ? "#cfe0ff" : "rgba(70,50,20,.5)"; g.lineWidth = 1.5; g.stroke();
        text(g, label, r.x + r.w / 2, r.y + r.h / 2 + size * 0.36, {size, weight: 800, color: off ? "#55524b" : on ? "#fff" : "#2f2410", align: "center"});
    }
    function wrap(g, s, x, y, w, {size = 14, weight = 600, color = "#4a4236", lh = size * 1.35, align = "left"} = {}) { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; let line = ""; for (const q of s.split(" ")) { const t = line ? line + " " + q : q; if (g.measureText(t).width > w && line) { g.fillText(line, x, y); y += lh; line = q; } else line = t; } g.fillText(line, x, y); return y; }
    /** Qalib çələngi. */
    function laurel(g, x, y, r, t) { g.save(); g.translate(x, y); g.fillStyle = "#e7b93c"; g.strokeStyle = "#7d5a08"; g.lineWidth = 0.8; for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const a = 1.571 + s * (0.35 + i * 0.36); g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(a + s * 1.9 + Math.sin(t * 2 + i) * 0.05); g.beginPath(); g.ellipse(0, 0, r * 0.24, r * 0.1, 0, 0, 6.283); g.fill(); g.stroke(); g.restore(); } g.restore(); }
    return {text, wrap, sheet, emblem, voter, plaza, hall, panel, button, laurel, mix, rgba, seeded};
}
