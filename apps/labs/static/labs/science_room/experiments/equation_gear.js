// Kimya · Reaksiya konstruktoru — avadanlıq rəsmləri: rəngli alov, közərmə işığı, toz yığını, metal
// dənəcikləri, saat şüşəsi, qaz balonu, ştativ + sıxac, yandırma qaşığı, ocaq borusu (qaz yanması),
// şlanq, rəqəmsal termometr, qoruyucu eynək nişanı, yazı lövhəsində tənlik (indeksli düsturlar).
export const BENCH = 560;
export const VX = 455;                    // əsas qabın mərkəzi (x)

export function createGear(kit) {
    const {draw, fx} = kit;
    const G = {};

    /** Damcı formalı alov: xarici rəngli qat + ağ nüvə, titrəyir. (x, y) — alovun dibi. */
    G.flame = (g, x, y, w, h, color, t, seed = 0) => {
        if (h < 2) return;
        const sway = Math.sin(t * 13 + seed) * w * 0.14 + Math.sin(t * 29 + seed * 2) * w * 0.07;
        const hh = h * (0.9 + 0.1 * Math.sin(t * 21 + seed));
        g.save();
        g.globalCompositeOperation = "lighter";
        const halo = g.createRadialGradient(x, y - hh * 0.45, 2, x, y - hh * 0.45, hh * 1.15);
        halo.addColorStop(0, fx.rgba(color, 0.32)); halo.addColorStop(1, fx.rgba(color, 0));
        g.fillStyle = halo; g.beginPath(); g.arc(x, y - hh * 0.45, hh * 1.15, 0, 6.283); g.fill();
        g.globalCompositeOperation = "source-over";
        for (const [k, col, a] of [[1, color, 0.82], [0.62, fx.mix(color, "#ffffff", 0.55), 0.9], [0.3, "#ffffff", 0.95]]) {
            const ww = w * k * 0.5, th = hh * (0.4 + 0.6 * k);
            const grad = g.createLinearGradient(0, y - th, 0, y);
            grad.addColorStop(0, fx.rgba(col, 0)); grad.addColorStop(0.3, fx.rgba(col, a)); grad.addColorStop(1, fx.rgba(col, a * 0.85));
            g.fillStyle = grad;
            g.beginPath(); g.moveTo(x - ww, y);
            g.bezierCurveTo(x - ww * 1.5, y - th * 0.45, x - ww * 0.3 + sway * k, y - th * 0.8, x + sway * k, y - th);
            g.bezierCurveTo(x + ww * 0.3 + sway * k, y - th * 0.8, x + ww * 1.5, y - th * 0.45, x + ww, y);
            g.closePath(); g.fill();
        }
        g.restore();
    };
    /** Şüşə qab: kolba üçün öz rəsmi (kit-in parıltı xətləri düz divar üçündür), qalanları kit.draw.vessel. */
    G.vessel = (g, o) => {
        if (o.type !== "flask") return draw.vessel(g, o);
        const {x, y, w, h, level = 0, color = "#bfdff2", alpha = 0.6, t = 0} = o, shape = draw.vesselShape("flask", 0, 0, w, h);
        g.save(); g.translate(x, y);
        draw.shadow(g, 0, 2, w * 1.4);
        shape.path(g); g.fillStyle = "rgba(220,240,250,.22)"; g.fill();
        const sy = -h * Math.min(0.97, level);
        if (level > 0.002) {
            g.save(); shape.path(g); g.closePath(); g.clip();
            g.beginPath(); g.moveTo(-w, 4); g.lineTo(-w, sy);
            for (let i = 0; i <= 24; i++) { const px = -w + (2 * w * i) / 24; g.lineTo(px, sy + Math.sin(px * 0.06 + t * 3.1) * 1.6 * (o.agitation ?? 1)); }
            g.lineTo(w, 4); g.closePath();
            const liq = g.createLinearGradient(-w / 2, 0, w / 2, 0);
            liq.addColorStop(0, fx.rgba(color, Math.min(1, alpha + 0.12))); liq.addColorStop(0.5, fx.rgba(color, alpha)); liq.addColorStop(1, fx.rgba(color, Math.min(1, alpha + 0.18)));
            g.fillStyle = liq; g.fill();
            g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(-w, sy - 1, 2 * w, 2);
            if (o.precipitate?.amount > 0) {
                const ph = Math.min(h * 0.3, 5 + o.precipitate.amount * h * 0.16);
                g.fillStyle = o.precipitate.color; g.beginPath(); g.moveTo(-w, 2);
                for (let i = 0; i <= 12; i++) g.lineTo(-w + (2 * w * i) / 12, -ph + Math.sin(i * 1.7) * 2.5);
                g.lineTo(w, 2); g.closePath(); g.fill();
            }
            g.restore();
        }
        shape.path(g); g.lineWidth = 2.4; g.strokeStyle = "rgba(70,100,115,.85)"; g.lineJoin = "round"; g.stroke();
        const neck = w * 0.17, ny = -h + h * 0.34;
        g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 3; g.lineCap = "round";
        g.beginPath(); g.moveTo(-neck + 5, -h + 10); g.lineTo(-neck + 5, ny - 4); g.moveTo(-neck - 2, ny + 16); g.lineTo(-w / 2 + 16, -24); g.stroke();
        g.strokeStyle = "rgba(70,100,115,.85)"; g.lineWidth = 3; g.beginPath(); g.moveTo(-neck - 4, -h); g.lineTo(neck + 4, -h); g.stroke();
        g.restore();
        return y + sy;
    };
    /** Yumşaq işıq ləkəsi (közərmə, parıltı). */
    G.glow = (g, x, y, r, color, a = 0.6) => {
        if (a <= 0.01 || r < 1) return;
        g.save(); g.globalCompositeOperation = "lighter";
        const grad = g.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, fx.rgba(color, Math.min(1, a))); grad.addColorStop(0.4, fx.rgba(color, a * 0.45)); grad.addColorStop(1, fx.rgba(color, 0));
        g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
        g.restore();
    };
    /** Toz/kristal yığını. (x, y) — dibin ortası. */
    G.mound = (g, x, y, w, h, color, rough = 1) => {
        if (h < 0.5) return;
        const grad = g.createLinearGradient(0, y - h, 0, y);
        grad.addColorStop(0, fx.mix(color, "#ffffff", 0.22)); grad.addColorStop(1, fx.mix(color, "#000000", 0.22));
        g.fillStyle = grad;
        g.beginPath(); g.moveTo(x - w / 2, y);
        for (let i = 0; i <= 14; i++) {
            const u = i / 14, px = x - w / 2 + w * u;
            g.lineTo(px, y - h * Math.sin(u * Math.PI) ** 0.75 - Math.sin(i * 2.7) * rough * Math.min(2.5, h * 0.12));
        }
        g.closePath(); g.fill();
        g.fillStyle = "rgba(255,255,255,.22)";
        for (let i = 0; i < 6; i++) g.fillRect(x - w * 0.3 + i * w * 0.11, y - h * (0.35 + 0.4 * Math.abs(Math.sin(i * 1.9))), 1.6, 1.6);
    };
    /** Metal dənəciyi / parça. */
    G.nugget = (g, x, y, r, color, shape = 0) => {
        const grad = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1);
        grad.addColorStop(0, fx.mix(color, "#ffffff", 0.65)); grad.addColorStop(0.5, color); grad.addColorStop(1, fx.mix(color, "#000000", 0.4));
        g.fillStyle = grad;
        g.beginPath();
        for (let i = 0; i < 7; i++) {
            const a = (i / 7) * 6.283 + shape, rr = r * (0.82 + 0.22 * Math.sin(i * 2.3 + shape * 3));
            if (i) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.82); else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.82);
        }
        g.closePath(); g.fill();
    };
    /** Saat şüşəsi (bərk reagent üçün altlıq). */
    G.watchGlass = (g, x, y, w) => {
        draw.shadow(g, x, y + 2, w * 1.3, 0.2);
        g.beginPath(); g.moveTo(x - w / 2, y - 12); g.quadraticCurveTo(x, y + 8, x + w / 2, y - 12);
        g.quadraticCurveTo(x, y - 2, x - w / 2, y - 12); g.closePath();
        g.fillStyle = "rgba(225,240,248,.7)"; g.fill();
        g.strokeStyle = "rgba(70,100,115,.8)"; g.lineWidth = 1.8; g.stroke();
    };
    /** Reagent «plitəsi»: maye — şüşə, bərk — saat şüşəsində yığın, qaz — balon. tile: {x, y, tilt, look, f, name, level, empty}. */
    G.tile = (g, tile, t, {hovered, dragging} = {}) => {
        const {x, y, look} = tile, color = look.color || (look.st === "g" ? "#dfe9f2" : "#cfe6f5");
        if (look.st === "aq" || look.st === "l") {
            draw.bottle(g, {x, y, w: tile.f.text.length > 6 ? 70 : 56, h: 98, color, formula: tile.f.text, label: tile.name, level: tile.level ?? 0.74, tilt: tile.tilt || 0, lifted: dragging, cap: look.color ? fx.mix(look.color, "#334155", 0.55) : "#475569"});
        } else if (look.st === "g") {
            g.save(); g.translate(x, y); g.rotate(tile.tilt || 0);
            draw.shadow(g, 0, 2, 70, 0.25);
            const body = g.createLinearGradient(-22, 0, 22, 0);
            body.addColorStop(0, "#6f7f90"); body.addColorStop(0.35, "#dfe7ee"); body.addColorStop(1, "#5d6b7b");
            g.fillStyle = body; draw.roundRect(g, -22, -104, 44, 104, [18, 18, 5, 5]); g.fill();
            g.fillStyle = look.color || "#7fb6e6"; g.fillRect(-22, -84, 44, 12);
            g.fillStyle = "#3b4654"; g.fillRect(-7, -116, 14, 14); draw.roundRect(g, -13, -122, 26, 8, 3); g.fill();
            g.fillStyle = "#fffdf7"; draw.roundRect(g, -17, -62, 34, 22, 3); g.fill();
            g.fillStyle = "#0f172a"; g.font = draw.font(tile.f.text.length > 4 ? 10 : 13, 800); g.textAlign = "center"; g.fillText(tile.f.text, 0, -46);
            g.restore();
        } else {
            g.save(); g.translate(x, y); g.rotate(tile.tilt || 0);
            G.watchGlass(g, 0, 0, 78);
            if (!tile.empty) {
                if (look.form === "metal") for (let i = 0; i < 6; i++) G.nugget(g, -20 + i * 8 + (i % 2) * 3, -8 - (i % 3) * 5, 8 - (i % 2), color, i);
                else G.mound(g, 0, -3, 52, 22, color);
            }
            g.restore();
        }
        if (hovered && !dragging && !tile.added) draw.grabHalo(g, x, y - 46, 52, false);
    };
    /** Ştativ: dayaq + çubuq + (cx, cy) nöqtəsinə uzanan sıxac. */
    G.stand = (g, baseX, cx, cy, top = cy - 60) => {
        draw.shadow(g, baseX, BENCH + 2, 130, 0.24);
        g.fillStyle = "#3b4652"; draw.roundRect(g, baseX - 52, BENCH - 12, 104, 13, 4); g.fill();
        const rod = g.createLinearGradient(baseX - 5, 0, baseX + 5, 0);
        rod.addColorStop(0, "#7f8b98"); rod.addColorStop(0.5, "#e2e8f0"); rod.addColorStop(1, "#6f7b88");
        g.fillStyle = rod; g.fillRect(baseX - 5, top, 10, BENCH - 12 - top);
        g.fillStyle = "#334155"; draw.roundRect(g, baseX - 11, cy - 9, 22, 18, 4); g.fill();
        g.strokeStyle = "#52606d"; g.lineWidth = 6; g.lineCap = "round";
        g.beginPath(); g.moveTo(baseX, cy); g.lineTo(cx + (baseX < cx ? -16 : 16), cy); g.stroke();
        g.lineWidth = 4; g.strokeStyle = "#3f4a57";
        g.beginPath(); g.arc(cx, cy, 16, baseX < cx ? Math.PI * 0.6 : -Math.PI * 0.4, baseX < cx ? Math.PI * 1.4 : Math.PI * 0.4); g.stroke();
    };
    /** Yandırma qaşığı: yuxarıdan enən məftil + kiçik kasa (cx, cy). */
    G.spoon = (g, cx, cy, top, color, fill = 1) => {
        g.strokeStyle = "#6b7785"; g.lineWidth = 3; g.lineCap = "round";
        g.beginPath(); g.moveTo(cx, top); g.lineTo(cx, cy - 6); g.stroke();
        g.fillStyle = "#4a5562"; g.beginPath(); g.arc(cx, cy - 4, 13, 0, Math.PI); g.closePath(); g.fill();
        if (fill > 0.02) G.mound(g, cx, cy - 4, 22, 9 * fill, color);
    };
    /** Qaz ocağının borusu (qaz yanması üçün): dayaq + boru, alov yuxarıda (x, y − 86). */
    G.jet = (g, x, y) => {
        draw.shadow(g, x, y + 2, 96);
        g.fillStyle = "#475569"; draw.roundRect(g, x - 40, y - 12, 80, 12, 4); g.fill();
        const tube = g.createLinearGradient(x - 10, 0, x + 10, 0);
        tube.addColorStop(0, "#64748b"); tube.addColorStop(0.5, "#d5dde6"); tube.addColorStop(1, "#5b6878");
        g.fillStyle = tube; g.fillRect(x - 10, y - 86, 20, 76);
        g.fillStyle = "#334155"; g.fillRect(x - 13, y - 34, 26, 9); g.fillRect(x - 12, y - 88, 24, 5);
    };
    /** Əyri şlanq (qaz balonundan qaba). */
    G.hose = (g, x1, y1, x2, y2, color = "#c2410c") => {
        g.strokeStyle = color; g.lineWidth = 5; g.lineCap = "round";
        g.beginPath(); g.moveTo(x1, y1); g.bezierCurveTo(x1 + 30, y1 - 90, x2 - 70, y2 - 110, x2, y2); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1.5; g.stroke();
    };
    /** Şüşədəki su damcıları (kondensasiya). */
    G.droplets = (g, x, y, w, h, amount, seed = 1) => {
        const n = Math.round(22 * Math.min(1, amount));
        g.fillStyle = "rgba(190,225,245,.85)"; g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 0.8;
        for (let i = 0; i < n; i++) {
            const px = x + ((Math.sin(i * 12.9898 + seed) * 43758.5453) % 1 + 1) % 1 * w, py = y + ((Math.sin(i * 78.233 + seed) * 12543.123) % 1 + 1) % 1 * h;
            g.beginPath(); g.ellipse(px, py, 2.2, 3, 0, 0, 6.283); g.fill(); g.stroke();
        }
    };
    /** Rəqəmsal termometr / pirometr. */
    G.meter = (g, x, y, T, T0, dry, fmt) => {
        const text = Math.abs(T) >= 200 ? `${Math.round(T / 10) * 10} °C` : `${fmt(T, 1)} °C`;
        const d = T - T0, col = d > 0.5 ? "#fca5a5" : d < -0.5 ? "#93c5fd" : "#a7f3d0";
        draw.shadow(g, x + 59, BENCH + 2, 140, 0.2);
        draw.lcd(g, x, y, 118, 30, text, {title: dry ? "Pirometr" : "Termometr", color: col});
        if (Math.abs(d) > 0.5) {
            g.fillStyle = d > 0 ? "#dc2626" : "#2563eb";
            g.beginPath();
            if (d > 0) { g.moveTo(x + 7, y + 20); g.lineTo(x + 12, y + 10); g.lineTo(x + 17, y + 20); } else { g.moveTo(x + 7, y + 10); g.lineTo(x + 12, y + 20); g.lineTo(x + 17, y + 10); }
            g.closePath(); g.fill();
        }
    };
    /** Qoruyucu eynək nişanı. */
    G.goggles = (g, x, y, color = "#b45309") => {
        g.strokeStyle = color; g.lineWidth = 2.4; g.lineJoin = "round";
        draw.roundRect(g, x - 15, y - 7, 13, 12, 4); g.stroke();
        draw.roundRect(g, x + 2, y - 7, 13, 12, 4); g.stroke();
        g.beginPath(); g.moveTo(x - 2, y - 2); g.lineTo(x + 2, y - 2); g.moveTo(x - 15, y - 3); g.lineTo(x - 20, y - 6); g.moveTo(x + 15, y - 3); g.lineTo(x + 20, y - 6); g.stroke();
    };
    /** Mətni enə sığışdırıb sətirlərə bölür (ən çoxu maxLines). */
    G.wrap = (g, text, x, y, maxW, lineH, maxLines = 2) => {
        const words = String(text).split(" "), lines = [];
        let line = "";
        for (const w of words) {
            const next = line ? line + " " + w : w;
            if (g.measureText(next).width > maxW && line) { lines.push(line); line = w; } else line = next;
        }
        if (line) lines.push(line);
        if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{2}$/, "…"); }
        lines.forEach((l, i) => g.fillText(l, x, y + i * lineH));
        return lines.length;
    };
    return G;
}

// ── yazı lövhəsi: tənlik (alt indekslər, rəngli əmsallar, şərt oxun üstündə) ───────────────────
const SUBS = "₀₁₂₃₄₅₆₇₈₉", SUPS = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻";
/** «Fe₂(SO₄)₃» → [{t: "Fe"}, {t: "2", sub: 1}, …] */
export function runs(text) {
    const out = [];
    for (const ch of text) {
        const sb = SUBS.indexOf(ch), sp = SUPS.indexOf(ch);
        const kind = sb >= 0 ? "sub" : sp >= 0 ? "sup" : "";
        const t = sb >= 0 ? String(sb) : sp >= 0 ? "0123456789+−"[sp] : ch;
        const last = out[out.length - 1];
        if (last && last.kind === kind) last.t += t; else out.push({t, kind});
    }
    return out;
}
/** Düsturu indekslərlə çəkir; eni qaytarır. draw=false — yalnız ölçür. */
export function formula(g, text, x, y, size, color, family, doDraw = true) {
    let w = 0;
    for (const r of runs(text)) {
        g.font = `${r.kind ? 600 : 700} ${r.kind ? size * 0.62 : size}px ${family}`;
        if (doDraw) { g.fillStyle = color; g.fillText(r.t, x + w, y + (r.kind === "sub" ? size * 0.22 : r.kind === "sup" ? -size * 0.42 : 0)); }
        w += g.measureText(r.t).width + (r.kind ? 0.5 : 0);
    }
    return w;
}
