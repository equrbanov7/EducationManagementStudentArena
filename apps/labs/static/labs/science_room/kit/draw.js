// Laboratoriya rəsm dəsti: otaq fonu (divar, rəf, pəncərə, masa), şüşə qablar (maye
// səviyyəsi, menisk, dalğa), reaktiv şüşələri, ocaq, termometr, rəqəmsal ekran, etiketlər.
// Bütün funksiyalar CanvasRenderingContext2D (g) və məntiqi koordinatlarla işləyir.
import {mix, rgba} from "./fx.js";

export const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const BENCH_Y = 560;

export function font(size, weight = 600) { return `${weight} ${size}px ${FONT}`; }

/** Otaq fonu: divar, kafel xətləri, pəncərə işığı, yuxarı rəf, laboratoriya masası. */
export function room(g, W, H, {benchY = BENCH_Y, shelf = true, window: win = true, tint = "#e9f0f4", benchColor = "#33414d"} = {}) {
    const wall = g.createLinearGradient(0, 0, 0, benchY);
    wall.addColorStop(0, mix(tint, "#ffffff", 0.35));
    wall.addColorStop(1, tint);
    g.fillStyle = wall;
    g.fillRect(0, 0, W, benchY);
    g.strokeStyle = "rgba(90,115,135,.10)";
    g.lineWidth = 1;
    for (let y = 60; y < benchY; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let row = 0; row * 60 < benchY; row++) {
        for (let x = (row % 2) * 60; x < W; x += 120) { g.beginPath(); g.moveTo(x, row * 60); g.lineTo(x, row * 60 + 60); g.stroke(); }
    }
    if (win) {
        const wx = W - 250, wy = 50, ww = 190, wh = 200;
        const sky = g.createLinearGradient(0, wy, 0, wy + wh);
        sky.addColorStop(0, "#cfe6f7"); sky.addColorStop(1, "#f3f9fd");
        g.fillStyle = "#f8fafc"; roundRect(g, wx - 10, wy - 10, ww + 20, wh + 20, 10); g.fill();
        g.fillStyle = sky; g.fillRect(wx, wy, ww, wh);
        g.strokeStyle = "#dbe3ea"; g.lineWidth = 6;
        g.beginPath(); g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh); g.moveTo(wx, wy + wh / 2); g.lineTo(wx + ww, wy + wh / 2); g.stroke();
        const glow = g.createLinearGradient(wx, wy + wh, wx - 160, benchY);
        glow.addColorStop(0, "rgba(255,255,240,.28)"); glow.addColorStop(1, "rgba(255,255,240,0)");
        g.fillStyle = glow;
        g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx + ww, wy + wh); g.lineTo(wx + ww - 120, benchY); g.lineTo(wx - 200, benchY); g.closePath(); g.fill();
    }
    if (shelf) { const sh = shelf === true ? {} : shelf; shelfBoard(g, sh.x ?? 24, sh.y ?? 132, sh.w ?? W * 0.58); }
    bench(g, W, H, benchY, benchColor);
}

export function shelfBoard(g, x, y, w) {
    g.fillStyle = "rgba(40,52,64,.10)";
    g.fillRect(x + 6, y + 14, w, 10);
    const top = g.createLinearGradient(0, y, 0, y + 16);
    top.addColorStop(0, "#c9a57c"); top.addColorStop(1, "#a7835d");
    g.fillStyle = top; roundRect(g, x, y, w, 16, 4); g.fill();
    g.fillStyle = "#8d6c4b";
    g.fillRect(x + 20, y + 16, 8, 22); g.fillRect(x + w - 28, y + 16, 8, 22);
}

export function bench(g, W, H, y = BENCH_Y, color = "#33414d") {
    const top = g.createLinearGradient(0, y, 0, y + 26);
    top.addColorStop(0, mix(color, "#ffffff", 0.18)); top.addColorStop(1, color);
    g.fillStyle = top; g.fillRect(0, y, W, 26);
    g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(0, y, W, 2);
    const front = g.createLinearGradient(0, y + 26, 0, H);
    front.addColorStop(0, mix(color, "#000000", 0.25)); front.addColorStop(1, mix(color, "#000000", 0.45));
    g.fillStyle = front; g.fillRect(0, y + 26, W, H - y - 26);
    g.strokeStyle = "rgba(255,255,255,.06)"; g.lineWidth = 2;
    for (let x = 300; x < W; x += 300) { g.beginPath(); g.moveTo(x, y + 40); g.lineTo(x, H); g.stroke(); }
}

export function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
}

/** Obyektin masadakı yumşaq kölgəsi. */
export function shadow(g, x, y, w, alpha = 0.28) {
    const grad = g.createRadialGradient(x, y, 0, x, y, w / 2);
    grad.addColorStop(0, `rgba(10,20,30,${alpha})`); grad.addColorStop(1, "rgba(10,20,30,0)");
    g.fillStyle = grad;
    g.beginPath(); g.ellipse(x, y, w / 2, w / 9, 0, 0, 6.283); g.fill();
}

/** Qabın daxili konturu (cx — mərkəz, by — dib). Qaytarır: {path(g), top, neckTop, widthAt(y)}. */
export function vesselShape(type, cx, by, w, h) {
    const hw = w / 2;
    if (type === "flask") {
        const neck = w * 0.17, neckH = h * 0.34;
        return {
            top: by - h, neckY: by - h + neckH,
            path(gg) {
                gg.beginPath();
                gg.moveTo(cx - neck, by - h); gg.lineTo(cx - neck, by - h + neckH);
                gg.lineTo(cx - hw, by - 14); gg.quadraticCurveTo(cx - hw, by, cx - hw + 14, by);
                gg.lineTo(cx + hw - 14, by); gg.quadraticCurveTo(cx + hw, by, cx + hw, by - 14);
                gg.lineTo(cx + neck, by - h + neckH); gg.lineTo(cx + neck, by - h);
            },
            widthAt(y) {
                if (y < by - h + neckH) return neck * 2;
                const t = (y - (by - h + neckH)) / (h - neckH - 14);
                return neck * 2 + (w - neck * 2) * Math.min(1, t);
            },
        };
    }
    if (type === "tube") {
        return {
            top: by - h,
            path(gg) {
                gg.beginPath(); gg.moveTo(cx - hw, by - h); gg.lineTo(cx - hw, by - hw);
                gg.arc(cx, by - hw, hw, Math.PI, 0, true); gg.lineTo(cx + hw, by - h);
            },
            widthAt() { return w; },
        };
    }
    // beaker / cylinder
    const lip = type === "cylinder" ? 3 : 7;
    return {
        top: by - h,
        path(gg) {
            gg.beginPath(); gg.moveTo(cx - hw - lip, by - h); gg.lineTo(cx - hw, by - h + lip + 2);
            gg.lineTo(cx - hw, by - 10); gg.quadraticCurveTo(cx - hw, by, cx - hw + 10, by);
            gg.lineTo(cx + hw - 10, by); gg.quadraticCurveTo(cx + hw, by, cx + hw, by - 10);
            gg.lineTo(cx + hw, by - h + 4);
        },
        widthAt() { return w; },
    };
}

/**
 * Şüşə qab + maye. o: {type, x (mərkəz), y (dib), w, h, level 0..1, color, alpha, t (vaxt, dalğa üçün),
 * wave (amplituda), ticks, label, tilt (radian), precipitate {amount 0..1, color}, foamTop}
 * Qaytarır mayenin səth y-ni (dünya koordinatında, tilt nəzərə alınmadan).
 */
export function vessel(g, o) {
    const {type = "beaker", x, y, w, h, level = 0, color = "#7dd3fc", alpha = 0.72, t = 0, wave = 1.6} = o;
    const shape = vesselShape(type, 0, 0, w, h);
    g.save();
    g.translate(x, y);
    if (o.tilt) g.rotate(o.tilt);
    if (!o.noShadow && !o.tilt) shadow(g, 0, 2, w * 1.5);
    // arxa şüşə
    shape.path(g);
    g.fillStyle = "rgba(220,240,250,.22)";
    g.fill();
    const surfaceY = -h * Math.min(0.97, level) + (type === "tube" ? 0 : 0);
    if (level > 0.002) {
        g.save();
        shape.path(g); g.closePath(); g.clip();
        const amp = wave * (o.agitation ?? 1);
        g.beginPath();
        g.moveTo(-w, 4);
        g.lineTo(-w, surfaceY);
        for (let i = 0; i <= 24; i++) {
            const px = -w + (2 * w * i) / 24;
            g.lineTo(px, surfaceY + Math.sin(px * 0.06 + t * 3.1) * amp);
        }
        g.lineTo(w, 4); g.closePath();
        const liq = g.createLinearGradient(-w / 2, 0, w / 2, 0);
        liq.addColorStop(0, rgba(color, Math.min(1, alpha + 0.12)));
        liq.addColorStop(0.5, rgba(color, alpha));
        liq.addColorStop(1, rgba(color, Math.min(1, alpha + 0.18)));
        g.fillStyle = liq; g.fill();
        g.fillStyle = rgba("#ffffff", 0.35);
        g.fillRect(-w, surfaceY - 1, 2 * w, 2);
        if (o.precipitate?.amount > 0) {
            const ph = Math.min(h * 0.4, 6 + o.precipitate.amount * h * 0.3);
            g.fillStyle = o.precipitate.color;
            g.beginPath(); g.moveTo(-w, 2);
            for (let i = 0; i <= 12; i++) { const px = -w + (2 * w * i) / 12; g.lineTo(px, -ph + Math.sin(i * 1.7) * 2.5); }
            g.lineTo(w, 2); g.closePath(); g.fill();
        }
        g.restore();
    }
    // ölçü xətləri
    if (o.ticks) {
        g.strokeStyle = "rgba(40,60,70,.55)"; g.lineWidth = 1.2;
        g.font = font(10, 600); g.fillStyle = "rgba(40,60,70,.7)"; g.textAlign = "left";
        const n = o.ticks;
        for (let i = 1; i < n; i++) {
            const ty = -10 - (h - 26) * (i / n);
            const long = i % 2 === 0;
            g.beginPath(); g.moveTo(w / 2 - 4, ty); g.lineTo(w / 2 - (long ? 18 : 11), ty); g.stroke();
            if (long && o.tickLabel) g.fillText(o.tickLabel(i / n), -w / 2 + 6, ty + 3);
        }
    }
    // ön şüşə: kontur + parıltı
    shape.path(g);
    g.lineWidth = 2.4; g.strokeStyle = "rgba(70,100,115,.85)"; g.lineJoin = "round"; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-w / 2 + 7, -h + 16); g.lineTo(-w / 2 + 7, -16); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 6;
    g.beginPath(); g.moveTo(w / 2 - 10, -h * 0.75); g.lineTo(w / 2 - 10, -h * 0.45); g.stroke();
    if (o.label) {
        g.font = font(13, 700); g.textAlign = "center"; g.fillStyle = "#334155";
        g.fillText(o.label, 0, 20);
    }
    g.restore();
    return y + surfaceY;
}

/** Reaktiv şüşəsi (dar boğaz, etiket). o: {x, y (dib), w, h, color, label, formula, level, lifted} */
export function bottle(g, o) {
    const {x, y, w = 58, h = 92, color = "#93c5fd", label = "", formula = "", level = 0.7} = o;
    g.save();
    g.translate(x, y);
    if (o.tilt) g.rotate(o.tilt);
    if (!o.tilt) shadow(g, 0, 2, w * 1.4, o.lifted ? 0.12 : 0.28);
    const bodyTop = -h * 0.72;
    g.beginPath();
    g.moveTo(-w / 2, -8); g.quadraticCurveTo(-w / 2, 0, -w / 2 + 8, 0); g.lineTo(w / 2 - 8, 0); g.quadraticCurveTo(w / 2, 0, w / 2, -8);
    g.lineTo(w / 2, bodyTop + 10); g.quadraticCurveTo(w / 2, bodyTop, w / 4, bodyTop - 6); g.lineTo(w / 5, -h + 10);
    g.lineTo(-w / 5, -h + 10); g.lineTo(-w / 4, bodyTop - 6); g.quadraticCurveTo(-w / 2, bodyTop, -w / 2, bodyTop + 10); g.closePath();
    g.fillStyle = "rgba(225,240,248,.55)"; g.fill();
    g.save(); g.clip();
    g.fillStyle = rgba(color, 0.82);
    g.fillRect(-w, -h * 0.72 * level - 4, w * 2, h);
    g.restore();
    g.lineWidth = 2; g.strokeStyle = "rgba(60,85,100,.8)"; g.stroke();
    // qapaq
    g.fillStyle = o.cap || "#475569"; roundRect(g, -w / 5 - 3, -h, w * 0.4 + 6, 14, 3); g.fill();
    // etiket
    g.fillStyle = "#fffdf7"; roundRect(g, -w / 2 + 5, -h * 0.55, w - 10, h * 0.36, 4); g.fill();
    g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 1; g.stroke();
    g.textAlign = "center"; g.fillStyle = "#0f172a";
    g.font = font(formula.length > 6 ? 11 : 13, 800); g.fillText(formula, 0, -h * 0.55 + 15);
    g.font = font(9, 600); g.fillStyle = "#475569";
    const short = label.length > 12 ? label.slice(0, 11) + "…" : label;
    g.fillText(short, 0, -h * 0.55 + 28);
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-w / 2 + 6, bodyTop + 14); g.lineTo(-w / 2 + 6, -12); g.stroke();
    g.restore();
}

/** Bunzen ocağı. flame 0..1 (alov gücü). */
export function burner(g, x, y, flame = 0, t = 0) {
    shadow(g, x, y + 2, 90);
    g.fillStyle = "#475569"; roundRect(g, x - 38, y - 12, 76, 12, 4); g.fill();
    const tube = g.createLinearGradient(x - 9, 0, x + 9, 0);
    tube.addColorStop(0, "#64748b"); tube.addColorStop(0.5, "#cbd5e1"); tube.addColorStop(1, "#64748b");
    g.fillStyle = tube; g.fillRect(x - 9, y - 70, 18, 60);
    g.fillStyle = "#334155"; g.fillRect(x - 12, y - 30, 24, 8);
    if (flame > 0.02) {
        const fh = 34 + 50 * flame;
        const flick = Math.sin(t * 23) * 3 + Math.sin(t * 37) * 2;
        const outer = g.createLinearGradient(0, y - 70 - fh, 0, y - 70);
        outer.addColorStop(0, "rgba(255,160,60,0)"); outer.addColorStop(0.4, "rgba(255,150,50,.65)"); outer.addColorStop(1, "rgba(80,120,255,.85)");
        g.fillStyle = outer;
        g.beginPath(); g.moveTo(x - 10, y - 70);
        g.quadraticCurveTo(x - 16, y - 70 - fh * 0.5, x + flick * 0.5, y - 70 - fh);
        g.quadraticCurveTo(x + 16, y - 70 - fh * 0.5, x + 10, y - 70); g.closePath(); g.fill();
        g.fillStyle = "rgba(120,170,255,.9)";
        g.beginPath(); g.moveTo(x - 6, y - 70); g.quadraticCurveTo(x - 7, y - 70 - fh * 0.3, x, y - 70 - fh * 0.42);
        g.quadraticCurveTo(x + 7, y - 70 - fh * 0.3, x + 6, y - 70); g.closePath(); g.fill();
    }
}

/** Ştativ halqası/tor (ocaq üstündə qab üçün). */
export function tripod(g, x, y, w = 120, h = 110) {
    g.strokeStyle = "#52606d"; g.lineWidth = 5; g.lineCap = "round";
    g.beginPath(); g.moveTo(x - w / 2 + 6, y); g.lineTo(x - w / 2 + 16, y - h); g.moveTo(x + w / 2 - 6, y); g.lineTo(x + w / 2 - 16, y - h); g.stroke();
    g.fillStyle = "#6b7785"; roundRect(g, x - w / 2, y - h - 6, w, 8, 3); g.fill();
    g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1;
    for (let i = -w / 2 + 10; i < w / 2; i += 10) { g.beginPath(); g.moveTo(x + i, y - h - 6); g.lineTo(x + i, y - h + 2); g.stroke(); }
}

/** Termometr: dəyər °C, aralıq [min,max]. */
export function thermometer(g, x, y, h, value, min = 0, max = 100) {
    const k = Math.max(0, Math.min(1, (value - min) / (max - min)));
    g.fillStyle = "#f8fafc"; roundRect(g, x - 7, y - h, 14, h, 7); g.fill();
    g.strokeStyle = "#94a3b8"; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = "#ef4444";
    g.beginPath(); g.arc(x, y + 4, 10, 0, 6.283); g.fill();
    g.fillRect(x - 3, y - (h - 10) * k - 4, 6, (h - 10) * k + 6);
    g.font = font(12, 700); g.fillStyle = "#0f172a"; g.textAlign = "left";
    g.fillText(`${value.toFixed(0)} °C`, x + 14, y - (h - 10) * k);
}

/** Rəqəmsal ekran (cihaz). */
export function lcd(g, x, y, w, h, text, {title = "", color = "#a7f3d0", bg = "#0f1f1a"} = {}) {
    g.fillStyle = "#1f2937"; roundRect(g, x - 6, y - 6, w + 12, h + 12 + (title ? 14 : 0), 10); g.fill();
    g.fillStyle = bg; roundRect(g, x, y, w, h, 6); g.fill();
    g.font = `700 ${Math.round(h * 0.55)}px ui-monospace, 'SFMono-Regular', Menlo, monospace`;
    g.textAlign = "right"; g.fillStyle = color;
    g.fillText(text, x + w - 8, y + h * 0.7);
    if (title) { g.font = font(11, 700); g.textAlign = "center"; g.fillStyle = "#cbd5e1"; g.fillText(title, x + w / 2, y + h + 14); }
}

/** Kiçik etiket (yazı + fon). */
export function tag(g, text, x, y, {bg = "rgba(255,255,255,.92)", color = "#0f172a", size = 13, align = "center", border = "rgba(15,23,42,.12)"} = {}) {
    g.font = font(size, 700);
    const w = g.measureText(text).width + 16, h = size + 10;
    const left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    g.fillStyle = bg; roundRect(g, left, y - h / 2, w, h, h / 2); g.fill();
    g.strokeStyle = border; g.lineWidth = 1; g.stroke();
    g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, left + w / 2, y + 1);
    g.textBaseline = "alphabetic";
    return {x: left, y: y - h / 2, w, h};
}

/** Göstərici ox (izah üçün). */
export function arrow(g, x1, y1, x2, y2, color = "#2563eb", width = 2.5) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    g.strokeStyle = color; g.fillStyle = color; g.lineWidth = width; g.lineCap = "round";
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.beginPath(); g.moveTo(x2, y2);
    g.lineTo(x2 - 11 * Math.cos(a - 0.4), y2 - 11 * Math.sin(a - 0.4));
    g.lineTo(x2 - 11 * Math.cos(a + 0.4), y2 - 11 * Math.sin(a + 0.4)); g.closePath(); g.fill();
}

/** Sürüklənən obyektin üstündə «tut» ipucu halqası. */
export function grabHalo(g, x, y, r, active) {
    g.strokeStyle = active ? "rgba(37,99,235,.9)" : "rgba(37,99,235,.45)";
    g.lineWidth = 2; g.setLineDash([5, 5]);
    g.beginPath(); g.arc(x, y, r, 0, 6.283); g.stroke(); g.setLineDash([]);
}

/** Səhnə üzərində ipucu kartı (yuxarı mərkəz). */
export function hint(g, W, text, y = 28) {
    if (!text) return;
    tag(g, text, W / 2, y, {bg: "rgba(15,23,42,.82)", color: "#f8fafc", size: 14, border: "rgba(255,255,255,.1)"});
}
