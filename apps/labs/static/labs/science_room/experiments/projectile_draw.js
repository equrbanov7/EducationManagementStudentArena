// Atılan cismin hərəkəti — rəsmlər: planet mənzərəsi, oxlar, qaldırıcı platforma, yaylı top,
// mərmilər (top, güllə, balqabaq, pianino), hədəf, ruletka, atəş düyməsi, mərmi qutusu.
// Hamısı məntiqi piksellərlə (1200×720) çəkilir; dünya → piksel çevrilməsi səhnə modulundadır.
import {X0, GROUND, DEG, niceStep} from "./projectile_model.js";

const digitsFor = step => (step >= 1 ? 0 : step >= 0.1 ? 1 : 2);

const LOOK = {
    earth: {sky: ["#6fb6ea", "#cfe9f8"], far: "#a9cfa0", near: "#86b873", top: "#6aa84f", soil: ["#8a6a48", "#5d4530"], line: "rgba(15,40,70,.18)"},
    moon: {sky: ["#03050b", "#1b2133"], far: "#5d626b", near: "#7b8089", top: "#a3a6ac", soil: ["#6f7378", "#43464b"], line: "rgba(220,230,255,.16)"},
    mars: {sky: ["#d9a57b", "#f4dcc0"], far: "#c98a63", near: "#b4643d", top: "#c46d40", soil: ["#8f4b2b", "#5e2f1b"], line: "rgba(90,30,10,.18)"},
    jupiter: {sky: ["#c99d6c", "#f0dfc0"], far: "#d8b88f", near: "#c49a6c", top: "#b98d5f", soil: ["#8c6a48", "#5c442e"], line: "rgba(80,50,20,.18)"},
};

export function makeArt(kit) {
    const {draw, fx} = kit;
    const {roundRect, font, tag, shadow} = draw;
    const stars = Array.from({length: 90}, (_, i) => ({x: (i * 397.3) % 1200, y: (i * 173.9) % 460, r: 0.5 + ((i * 7) % 5) / 4}));

    function hills(g, color, base, amp, f1, f2, ph) {
        g.fillStyle = color; g.beginPath(); g.moveTo(0, GROUND);
        for (let x = 0; x <= 1200; x += 24) g.lineTo(x, base - amp * (0.55 + 0.3 * Math.sin(x * f1 + ph) + 0.15 * Math.sin(x * f2 + ph * 2)));
        g.lineTo(1200, GROUND); g.closePath(); g.fill();
    }
    function cloud(g, x, y, s) {
        g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath();
        g.ellipse(x, y, 46 * s, 15 * s, 0, 0, 6.283); g.ellipse(x - 22 * s, y - 8 * s, 22 * s, 16 * s, 0, 0, 6.283);
        g.ellipse(x + 14 * s, y - 13 * s, 26 * s, 20 * s, 0, 0, 6.283); g.fill();
    }

    /** Səma, uzaq təpələr, yer və torpaq kəsiyi. */
    function scenery(g, planet, t) {
        const L = LOOK[planet] || LOOK.earth;
        const sky = g.createLinearGradient(0, 0, 0, GROUND);
        sky.addColorStop(0, L.sky[0]); sky.addColorStop(1, L.sky[1]);
        g.fillStyle = sky; g.fillRect(0, 0, 1200, GROUND);
        if (planet === "moon") {
            g.fillStyle = "#e2e8f0";
            for (const s of stars) { g.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 0.7 + s.x)); g.beginPath(); g.arc(s.x, s.y, s.r, 0, 6.283); g.fill(); }
            g.globalAlpha = 1;
            const e = g.createRadialGradient(1000, 104, 4, 1010, 110, 34);
            e.addColorStop(0, "#9fd3ff"); e.addColorStop(0.6, "#2f6fb8"); e.addColorStop(1, "#163a69");
            g.fillStyle = e; g.beginPath(); g.arc(1010, 110, 32, 0, 6.283); g.fill();
            g.fillStyle = "rgba(120,190,110,.8)"; g.beginPath(); g.ellipse(1000, 104, 12, 8, 0.5, 0, 6.283); g.fill();
        } else if (planet === "jupiter") {
            for (let i = 0; i < 9; i++) {
                g.fillStyle = i % 2 ? "rgba(255,240,215,.22)" : "rgba(150,95,50,.14)";
                g.fillRect(0, 30 + i * 56 + Math.sin(t * 0.2 + i) * 4, 1200, 26);
            }
            g.fillStyle = "rgba(190,90,60,.35)"; g.beginPath(); g.ellipse(930 + Math.sin(t * 0.1) * 10, 150, 70, 26, 0, 0, 6.283); g.fill();
        } else {
            const sx = planet === "mars" ? 1020 : 1050, sr = planet === "mars" ? 16 : 30;
            const sun = g.createRadialGradient(sx, 96, 2, sx, 96, sr * 3);
            sun.addColorStop(0, "rgba(255,252,230,1)"); sun.addColorStop(0.3, "rgba(255,240,190,.75)"); sun.addColorStop(1, "rgba(255,240,190,0)");
            g.fillStyle = sun; g.beginPath(); g.arc(sx, 96, sr * 3, 0, 6.283); g.fill();
            if (planet === "earth") for (let i = 0; i < 4; i++) cloud(g, ((i * 330 + t * 6) % 1500) - 150, 70 + (i % 2) * 70 + i * 12, 0.8 + (i % 3) * 0.25);
        }
        hills(g, L.far, GROUND - 40, 120, 0.004, 0.011, 1.3);
        hills(g, L.near, GROUND - 6, 70, 0.007, 0.019, 4.1);
        const top = g.createLinearGradient(0, GROUND - 4, 0, GROUND + 14);
        top.addColorStop(0, fx.mix(L.top, "#ffffff", 0.15)); top.addColorStop(1, L.top);
        g.fillStyle = top; g.fillRect(0, GROUND - 2, 1200, 16);
        const soil = g.createLinearGradient(0, GROUND + 14, 0, 720);
        soil.addColorStop(0, L.soil[0]); soil.addColorStop(1, L.soil[1]);
        g.fillStyle = soil; g.fillRect(0, GROUND + 14, 1200, 720 - GROUND - 14);
        g.fillStyle = "rgba(0,0,0,.08)";
        for (let i = 0; i < 60; i++) { g.beginPath(); g.ellipse((i * 211) % 1200, GROUND + 30 + ((i * 37) % 100), 3 + (i % 4), 2, 0, 0, 6.283); g.fill(); }
        if (planet === "earth") {
            g.strokeStyle = "rgba(60,120,40,.7)"; g.lineWidth = 1.2;
            for (let x = 4; x < 1200; x += 9) { g.beginPath(); g.moveTo(x, GROUND); g.lineTo(x + 2, GROUND - 5 - (x % 4)); g.stroke(); }
        }
        return L;
    }

    /** Məsafə oxu (yerin altında), hündürlük şkalası (solda) və istəyə görə koordinat toru. */
    function axes(g, scale, viewW, grid, look, dark) {
        const step = niceStep(viewW, 10), hStep = niceStep((GROUND - 70) / scale, 7);
        if (grid) {
            g.strokeStyle = look.line; g.lineWidth = 1;
            for (let x = step; X0 + x * scale < 1200; x += step) { g.beginPath(); g.moveTo(X0 + x * scale, 40); g.lineTo(X0 + x * scale, GROUND); g.stroke(); }
            for (let y = hStep; GROUND - y * scale > 40; y += hStep) { g.beginPath(); g.moveTo(X0, GROUND - y * scale); g.lineTo(1200, GROUND - y * scale); g.stroke(); }
        }
        g.fillStyle = "rgba(15,23,42,.45)"; g.fillRect(X0, GROUND + 15, 1200 - X0, 2);
        g.font = font(11, 700); g.textAlign = "center"; g.fillStyle = "rgba(255,255,255,.92)";
        for (let x = 0; X0 + x * scale < 1190; x += step / 2) {
            const sx = X0 + x * scale, major = Math.round(x / step * 2) % 2 === 0;
            g.fillStyle = "rgba(15,23,42,.55)"; g.fillRect(sx - 0.75, GROUND + 15, 1.5, major ? 9 : 5);
            if (major) { g.fillStyle = "rgba(255,255,255,.92)"; g.fillText(`${kit.fmt(x, digitsFor(step))} m`, sx, GROUND + 37); }
        }
        g.strokeStyle = dark ? "rgba(226,232,240,.55)" : "rgba(15,23,42,.4)"; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(34, GROUND); g.lineTo(34, 84); g.stroke();
        g.textAlign = "left"; g.font = font(11, 700);
        for (let y = 0; GROUND - y * scale > 84; y += hStep) {
            const sy = GROUND - y * scale;
            g.beginPath(); g.moveTo(28, sy); g.lineTo(40, sy); g.stroke();
            g.fillStyle = dark ? "rgba(226,232,240,.85)" : "rgba(15,23,42,.62)";
            g.fillText(`${kit.fmt(y, digitsFor(hStep))} m`, 44, sy + 4);
        }
    }

    /** Qaldırıcı (qayçı mexanizmi) və ya h₀ kiçik olduqda yerdə çuxur. topY — platformanın üstü. */
    function platform(g, topY, hover, h0Text) {
        const x1 = X0 - 58, x2 = X0 + 50;
        if (topY >= GROUND - 10) {
            const d = topY - GROUND + 6;
            g.fillStyle = "#2b2118"; g.fillRect(x1 - 4, GROUND - 1, x2 - x1 + 8, d + 10);
            g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(x1 - 4, GROUND - 1, 6, d + 10); g.fillRect(x2 - 2, GROUND - 1, 6, d + 10);
            g.fillStyle = "#4a3b2c"; g.fillRect(x1, topY, x2 - x1, 8);
        } else {
            const by = GROUND - 8, h = by - (topY + 10), n = Math.max(1, Math.round(h / 44)), sh = h / n;
            shadow(g, X0 - 4, GROUND + 2, 150, 0.3);
            g.fillStyle = "#334155"; roundRect(g, x1 + 4, by, x2 - x1 - 8, 10, 3); g.fill();
            g.fillStyle = "#1e293b"; for (const wx of [x1 + 14, x2 - 14]) { g.beginPath(); g.arc(wx, GROUND + 2, 5, 0, 6.283); g.fill(); }
            g.lineCap = "round";
            for (let i = 0; i < n; i++) {
                const ya = by - i * sh, yb = ya - sh;
                g.strokeStyle = "#e0a526"; g.lineWidth = 6;
                g.beginPath(); g.moveTo(x1 + 12, ya); g.lineTo(x2 - 12, yb); g.moveTo(x2 - 12, ya); g.lineTo(x1 + 12, yb); g.stroke();
                g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1.5;
                g.beginPath(); g.moveTo(x1 + 12, ya - 2); g.lineTo(x2 - 12, yb - 2); g.stroke();
                g.fillStyle = "#475569"; g.beginPath(); g.arc((x1 + x2) / 2, (ya + yb) / 2, 4, 0, 6.283); g.fill();
            }
            g.strokeStyle = "#94a3b8"; g.lineWidth = 5;
            g.beginPath(); g.moveTo(x1 + 22, by - 2); g.lineTo(x1 + 22 + (x2 - x1 - 44) * 0.6, by - Math.min(h, sh) * 0.9); g.stroke();
        }
        const plate = g.createLinearGradient(0, topY, 0, topY + 12);
        plate.addColorStop(0, "#64748b"); plate.addColorStop(1, "#334155");
        g.fillStyle = plate; roundRect(g, x1, topY, x2 - x1, 12, 3); g.fill();
        g.fillStyle = "#fbbf24"; for (let x = x1 + 6; x < x2 - 6; x += 16) g.fillRect(x, topY + 9, 8, 3);
        if (hover) {
            g.strokeStyle = "rgba(37,99,235,.85)"; g.lineWidth = 2; g.setLineDash([5, 4]);
            roundRect(g, x1 - 5, topY - 5, x2 - x1 + 10, 22, 6); g.stroke(); g.setLineDash([]);
            draw.arrow(g, x2 + 18, topY + 6, x2 + 18, topY - 22, "#1d4ed8", 2.5);
            draw.arrow(g, x2 + 18, topY + 6, x2 + 18, topY + 34, "#1d4ed8", 2.5);
        }
        if (h0Text) {
            const py = topY - 22;
            g.strokeStyle = "rgba(15,23,42,.55)"; g.lineWidth = 1.2; g.setLineDash([3, 3]);
            g.beginPath(); g.moveTo(X0 - 112, py); g.lineTo(X0 - 20, py); g.stroke(); g.setLineDash([]);
            if (GROUND - py > 26) {
                draw.arrow(g, X0 - 106, (py + GROUND) / 2, X0 - 106, py + 1, "#0f172a", 1.5);
                draw.arrow(g, X0 - 106, (py + GROUND) / 2, X0 - 106, GROUND - 1, "#0f172a", 1.5);
            }
            tag(g, h0Text, X0 - 106, Math.min(GROUND - 14, (py + GROUND) / 2), {size: 11});
        }
    }

    /** Yaylı top. o: {py (oxun y-i), angle°, pull 0..1, recoil px, part ("barrel"|"knob"|null), active} */
    function cannon(g, o) {
        const px = X0, py = o.py;
        g.save(); g.translate(px, py);
        // lafet (arxa dayaq)
        g.fillStyle = "#6b4426";
        g.beginPath(); g.moveTo(-8, -6); g.lineTo(-50, 18); g.lineTo(-50, 22); g.lineTo(-4, 22); g.lineTo(10, 8); g.closePath(); g.fill();
        g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = "#3a3f46"; g.fillRect(-48, 14, 10, 8);
        // lülə + yay dəstəyi (fırlanan hissə)
        g.save(); g.rotate(-o.angle * DEG); g.translate(-o.recoil, 0);
        const kx = -(30 + 62 * o.pull);
        g.strokeStyle = "#9aa5b1"; g.lineWidth = 3; g.beginPath(); g.moveTo(-20, 0); g.lineTo(kx, 0); g.stroke();
        g.strokeStyle = "#cbd5e1"; g.lineWidth = 2; g.beginPath(); g.moveTo(-22, 0);
        const coils = 9, len = kx + 8 - (-22);
        for (let i = 1; i <= coils * 2; i++) g.lineTo(-22 + len * i / (coils * 2), i % 2 ? -7 : 7);
        g.lineTo(kx + 8, 0); g.stroke();
        const knob = g.createRadialGradient(kx - 3, -3, 1, kx, 0, 10);
        knob.addColorStop(0, "#fecaca"); knob.addColorStop(0.45, "#dc2626"); knob.addColorStop(1, "#7f1d1d");
        g.fillStyle = knob; g.beginPath(); g.arc(kx, 0, 9.5, 0, 6.283); g.fill();
        if (o.part === "knob") draw.grabHalo(g, kx, 0, 16, o.active);
        const body = g.createLinearGradient(0, -14, 0, 14);
        body.addColorStop(0, "#2b323b"); body.addColorStop(0.32, "#9aa6b4"); body.addColorStop(0.55, "#4b5563"); body.addColorStop(1, "#1f252c");
        g.fillStyle = body;
        g.beginPath(); g.moveTo(-14, -13.5); g.lineTo(70, -10); g.lineTo(70, 10); g.lineTo(-14, 13.5); g.arc(-14, 0, 13.5, Math.PI / 2, Math.PI * 1.5); g.closePath(); g.fill();
        g.fillStyle = body; roundRect(g, 66, -12.5, 14, 25, 3); g.fill();
        g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(8, -12.4, 6, 24.8); g.fillRect(44, -11.2, 5, 22.4);
        g.fillStyle = "#0b0f14"; roundRect(g, 77, -7, 4, 14, 2); g.fill();
        if (o.part === "barrel") {
            g.strokeStyle = o.active ? "rgba(37,99,235,.95)" : "rgba(37,99,235,.55)"; g.lineWidth = 2; g.setLineDash([5, 4]);
            roundRect(g, -30, -19, 116, 38, 18); g.stroke(); g.setLineDash([]);
        }
        g.restore();
        // təkər (oxun üstündə)
        g.strokeStyle = "#3b2414"; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 20, 0, 6.283); g.stroke();
        g.strokeStyle = "#8b5a2b"; g.lineWidth = 2.5;
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(Math.cos(a) * 5, Math.sin(a) * 5); g.lineTo(Math.cos(a) * 18, Math.sin(a) * 18); g.stroke(); }
        g.strokeStyle = "#1f2937"; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 22, 0, 6.283); g.stroke();
        g.fillStyle = "#cbd5e1"; g.beginPath(); g.arc(0, 0, 5, 0, 6.283); g.fill();
        g.fillStyle = "#475569"; g.beginPath(); g.arc(0, 0, 2.4, 0, 6.283); g.fill();
        g.restore();
    }

    /** Bucaq qövsü (üfüqdən θ-ya qədər). */
    function angleArc(g, py, angle) {
        g.strokeStyle = "rgba(15,23,42,.45)"; g.lineWidth = 1.2; g.setLineDash([4, 4]);
        g.beginPath(); g.moveTo(X0, py); g.lineTo(X0 + 120, py); g.stroke(); g.setLineDash([]);
        g.strokeStyle = "#1d4ed8"; g.lineWidth = 2.5;
        g.beginPath(); g.arc(X0, py, 104, -Math.max(0, angle) * DEG, -Math.min(0, angle) * DEG); g.stroke();
        const a = angle / 2 * DEG;
        tag(g, `θ = ${kit.fmt(angle, 0)}°`, X0 + Math.cos(a) * 132, py - Math.sin(a) * 132, {bg: "#1d4ed8", color: "#fff", size: 12});
    }

    /** Mərmi (mərkəz x,y; r — piksel radiusu; rot — fırlanma). */
    function projectile(g, id, x, y, r, rot = 0) {
        g.save(); g.translate(x, y); g.rotate(rot);
        if (id === "piano") {
            const w = r * 2, h = r * 1.7;
            g.fillStyle = "#3b2a22"; roundRect(g, -w / 2, -h / 2, w, h, r * 0.12); g.fill();
            g.fillStyle = "#5b4033"; g.fillRect(-w / 2 + r * 0.15, -h / 2 + r * 0.15, w - r * 0.3, h * 0.34);
            g.fillStyle = "#f8fafc"; g.fillRect(-w / 2 - r * 0.08, -h * 0.02, w + r * 0.16, h * 0.2);
            g.fillStyle = "#111827";
            for (let i = 1; i < 7; i++) if (i !== 3) g.fillRect(-w / 2 + (w * i) / 7 - r * 0.05, -h * 0.02, r * 0.11, h * 0.12);
            g.fillStyle = "#2a1d17"; g.fillRect(-w / 2 + r * 0.1, h / 2 - 1, r * 0.22, r * 0.3); g.fillRect(w / 2 - r * 0.32, h / 2 - 1, r * 0.22, r * 0.3);
        } else if (id === "pumpkin") {
            g.fillStyle = "#c2410c"; g.beginPath(); g.ellipse(0, 0, r * 1.08, r * 0.92, 0, 0, 6.283); g.fill();
            g.fillStyle = "#f08a24";
            for (const k of [-0.55, 0, 0.55]) { g.beginPath(); g.ellipse(k * r, 0, r * 0.5, r * 0.9, 0, 0, 6.283); g.fill(); }
            g.strokeStyle = "rgba(124,45,18,.55)"; g.lineWidth = 1;
            for (const k of [-0.55, 0.55]) { g.beginPath(); g.ellipse(k * r, 0, r * 0.5, r * 0.9, 0, 0, 6.283); g.stroke(); }
            g.fillStyle = "#4d7c0f"; g.fillRect(-r * 0.12, -r * 1.15, r * 0.24, r * 0.35);
        } else {
            const p = id === "ball" ? ["#f7fee7", "#c6dc3c", "#6b7d10"] : ["#9aa3ad", "#3f4650", "#0f1318"];
            const grad = g.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
            grad.addColorStop(0, p[0]); grad.addColorStop(0.45, p[1]); grad.addColorStop(1, p[2]);
            g.fillStyle = grad; g.beginPath(); g.arc(0, 0, r, 0, 6.283); g.fill();
            if (id === "ball") {
                g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = Math.max(1, r * 0.16);
                g.beginPath(); g.arc(-r * 1.25, 0, r * 0.95, -0.8, 0.8); g.stroke();
                g.beginPath(); g.arc(r * 1.25, 0, r * 0.95, Math.PI - 0.8, Math.PI + 0.8); g.stroke();
            }
        }
        g.restore();
    }

    /** Mərmi qutusu (ön planda, solda). */
    function crate(g, x, y, w) {
        shadow(g, x + w / 2, y + 22, w * 1.1, 0.35);
        g.fillStyle = "#7a5230"; roundRect(g, x, y - 54, w, 56, 6); g.fill();
        g.fillStyle = "rgba(0,0,0,.18)"; for (let i = 1; i < 3; i++) g.fillRect(x + 4, y - 54 + i * 18, w - 8, 2);
        const front = g.createLinearGradient(0, y, 0, y + 22);
        front.addColorStop(0, "#c08a52"); front.addColorStop(1, "#8f6237");
        g.fillStyle = front; roundRect(g, x - 4, y - 2, w + 8, 24, 5); g.fill();
        g.fillStyle = "#5b3a1d"; g.fillRect(x + 6, y + 4, 4, 12); g.fillRect(x + w - 10, y + 4, 4, 12);
        g.font = font(11, 800); g.fillStyle = "#fff7ed"; g.textAlign = "center"; g.fillText("MƏRMİLƏR", x + w / 2, y + 15);
    }

    /** Hədəf: yerdə nişan + bayraq. */
    function target(g, sx, rx, flash, label, hover) {
        const ry = Math.min(8, Math.max(4, rx * 0.25));
        shadow(g, sx, GROUND + 3, rx * 2.4, 0.25);
        [["#b91c1c", 1], ["#f8fafc", 0.72], ["#dc2626", 0.46], ["#f8fafc", 0.22]].forEach(([c, k]) => {
            g.fillStyle = c; g.beginPath(); g.ellipse(sx, GROUND + 1, rx * k, ry * k, 0, 0, 6.283); g.fill();
        });
        if (flash > 0) {
            g.strokeStyle = `rgba(250,204,21,${flash})`; g.lineWidth = 4;
            g.beginPath(); g.ellipse(sx, GROUND + 1, rx * (1.2 + (1 - flash)), ry * (1.2 + (1 - flash)), 0, 0, 6.283); g.stroke();
        }
        g.fillStyle = "#475569"; g.fillRect(sx + rx + 4, GROUND - 52, 3, 54);
        g.fillStyle = flash > 0 ? "#facc15" : "#ef4444";
        g.beginPath(); g.moveTo(sx + rx + 7, GROUND - 52); g.lineTo(sx + rx + 33, GROUND - 44); g.lineTo(sx + rx + 7, GROUND - 36); g.closePath(); g.fill();
        tag(g, label, sx, GROUND - 66, {size: 11, bg: hover ? "#1d4ed8" : "rgba(255,255,255,.92)", color: hover ? "#fff" : "#0f172a"});
        if (hover) { draw.arrow(g, sx - 10, GROUND - 22, sx - 34, GROUND - 22, "#1d4ed8", 2); draw.arrow(g, sx + 10, GROUND - 22, sx + 34, GROUND - 22, "#1d4ed8", 2); }
    }

    /** Ruletka: korpus (a) və ucluq (b), lent üzərində metr bölgüləri. */
    function tape(g, a, b, scale, text, hoverPart) {
        const len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
        g.save(); g.translate(a.x, a.y); g.rotate(ang);
        if (len > 4) {
            g.fillStyle = "#facc15"; g.fillRect(0, -3.5, len, 7);
            g.strokeStyle = "rgba(120,80,0,.6)"; g.lineWidth = 1; g.strokeRect(0, -3.5, len, 7);
            const step = [0.1, 0.5, 1, 2, 5, 10, 20, 50, 100].find(s => s * scale >= 7) || 200;
            g.fillStyle = "#1f2937";
            for (let d = step, i = 1; d * scale < len; d += step, i++) g.fillRect(d * scale - 0.5, -3.5, 1, i % 5 === 0 ? 7 : 3.5);
        }
        g.fillStyle = "#64748b"; g.beginPath(); g.moveTo(len, -6); g.lineTo(len + 5, -6); g.lineTo(len + 5, 6); g.lineTo(len, 3); g.closePath(); g.fill();
        g.restore();
        g.fillStyle = "#1f2937"; roundRect(g, a.x - 17, a.y - 17, 34, 34, 8); g.fill();
        g.fillStyle = "#facc15"; roundRect(g, a.x - 14, a.y - 14, 28, 28, 6); g.fill();
        g.fillStyle = "#1f2937"; g.beginPath(); g.arc(a.x, a.y, 6, 0, 6.283); g.fill();
        if (hoverPart === "body") draw.grabHalo(g, a.x, a.y, 24, false);
        if (hoverPart === "tip") draw.grabHalo(g, b.x, b.y, 12, false);
        g.fillStyle = "#ef4444"; g.beginPath(); g.arc(b.x, b.y, 3.5, 0, 6.283); g.fill();
        if (text) tag(g, text, (a.x + b.x) / 2, Math.min(a.y, b.y) - 22, {size: 12, bg: "#0f172a", color: "#fde68a"});
    }

    /** Ruletka qutusu (ön planda, sağda). */
    function toolbox(g, x, y) {
        shadow(g, x + 60, y + 50, 150, 0.3);
        const grad = g.createLinearGradient(0, y, 0, y + 56);
        grad.addColorStop(0, "#64748b"); grad.addColorStop(1, "#334155");
        g.fillStyle = grad; roundRect(g, x, y, 120, 56, 8); g.fill();
        g.fillStyle = "#1e293b"; roundRect(g, x + 40, y - 8, 40, 10, 4); g.fill();
        g.font = font(10, 800); g.fillStyle = "#e2e8f0"; g.textAlign = "center"; g.fillText("RULETKA", x + 60, y + 50);
    }

    /** Atəş düyməsi. */
    function fireButton(g, x, y, pressed, hover, busy) {
        shadow(g, x, y + 26, 90, 0.35);
        g.fillStyle = "#111827"; g.beginPath(); g.ellipse(x, y + 14, 36, 14, 0, 0, 6.283); g.fill();
        g.save(); g.beginPath(); g.ellipse(x, y + 10, 34, 12, 0, 0, 6.283); g.clip();
        for (let i = -6; i < 6; i++) { g.fillStyle = i % 2 ? "#facc15" : "#111827"; g.beginPath(); g.moveTo(x + i * 12, y); g.lineTo(x + i * 12 + 12, y); g.lineTo(x + i * 12, y + 24); g.lineTo(x + i * 12 - 12, y + 24); g.closePath(); g.fill(); }
        g.restore();
        const dy = pressed ? 5 : 0;
        const dome = g.createRadialGradient(x - 8, y - 6 + dy, 2, x, y + dy, 24);
        dome.addColorStop(0, busy ? "#fda4af" : "#fecaca"); dome.addColorStop(0.5, busy ? "#e11d48" : "#dc2626"); dome.addColorStop(1, "#7f1d1d");
        g.fillStyle = dome; g.beginPath(); g.ellipse(x, y + 4 + dy, 24, 15, 0, Math.PI, 0); g.lineTo(x + 24, y + 8 + dy); g.ellipse(x, y + 8 + dy, 24, 7, 0, 0, Math.PI); g.closePath(); g.fill();
        if (hover) draw.grabHalo(g, x, y + 4, 40, false);
        g.font = font(12, 900); g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText("ATƏŞ", x, y + 46);
    }

    return {scenery, axes, platform, cannon, angleArc, projectile, crate, target, tape, toolbox, fireButton};
}
