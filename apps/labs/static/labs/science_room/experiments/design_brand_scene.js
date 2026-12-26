// «Brend kitabçası» — kətan rəsmi: nişan, piksel görünüşü, küçə və dörd daşıyıcı (kart, stəkan, lövhə, telefon).
import * as M from "./design_brand_model.js";
import {offscreen} from "./design_ui.js";

const font = (id, size, weight = 700) => `${weight} ${size}px ${M.FONTS[id].css}`;

/** Nişan: forma fg rəngində, işarə onun içindən bg rəngi ilə açılır. */
export function drawMark(g, mark, x, y, size, fg, bg, {sx = 1, rot = 0} = {}) {
    const r = size / 2, k = r * mark.scale;
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(sx, 1);
    g.beginPath(); M.SHAPES[mark.shape].pts.forEach(([a, b], i) => (i ? g.lineTo(a * r, b * r) : g.moveTo(a * r, b * r))); g.closePath(); g.fillStyle = fg; g.fill(); g.clip();
    g.strokeStyle = g.fillStyle = bg; g.lineWidth = mark.weight * r; g.lineCap = g.lineJoin = "round";
    for (const e of M.partsOf(mark)) {
        g.beginPath();
        if (e.k === "dot" || e.k === "ring") g.arc(e.x * k, e.y * k, e.r * k, 0, 6.2832); else { e.p.forEach(([a, b], i) => (i ? g.lineTo(a * k, b * k) : g.moveTo(a * k, b * k))); if (e.c || e.k === "fill") g.closePath(); }
        if (e.k === "dot" || e.k === "fill") g.fill(); else g.stroke();
    }
    g.restore();
}

/** Nişanın n×n piksellik şəklini yadda saxlayan rəssam. */
export function createPixels(mix) {
    const cache = new Map();
    return (g, grid, key, n, x, y, size, fg, bg) => {
        const id = [key, n, fg, bg].join("|"); let c = cache.get(id);
        if (!c) {
            const px = M.pixels(grid, n), k = Math.max(1, Math.round(240 / n)), q = (c = offscreen(n * k, n * k)).getContext("2d");
            for (let i = 0; i < n * n; i++) { q.fillStyle = mix(bg, mix(fg, bg, px.sign[i]), px.cover[i]); q.fillRect((i % n) * k, Math.floor(i / n) * k, k, k); }
            if (cache.size > 40) cache.clear(); cache.set(id, c);
        }
        g.drawImage(c, x, y, size, size);
    };
}

function fit(g, text, id, size, max, weight = 700) { let s = size; g.font = font(id, s, weight); while (s > 8 && g.measureText(text).width > max) g.font = font(id, --s, weight); return s; }
/** Kitabçadakı ad: başlıq şrifti ilə; min-dən kiçik yazı çəkilmir. */
function name(g, book, x, y, size, max, color, align = "left", f = book.head) { const t = M.typeset(book.name, f); fit(g, t, f, size, max); g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(t, x, y); }
function small(g, book, text, x, y, size, max, color, min, align = "left") { const t = M.typeset(text, book.body); if (fit(g, t, book.body, size, max, 500) < min) return; g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(t, x, y); }

/** fault: M.FAULTS açarı, k — pozuntunun gücü (1 tam, 0 düzəldilib). min — ən kiçik əlavə yazı. */
export function paintCarrier(g, draw, mix, kind, r, book, {fault = null, k = 0, min = 15} = {}) {
    const is = f => (fault === f ? k : 0), main = mix(book.main, book.wrong || book.main, is("color")), {neutral, accent} = book, sh = book.share, head = fault === "font" && k > 0.5 ? (book.head === "mono" ? "serif" : "mono") : book.head;
    const warp = {sx: 1 + 0.55 * is("stretch"), rot: 0.32 * is("tilt")}, ink = mix(main, book.faint || main, is("faint")), gap = s => s * (book.guard + 0.28 * is("stretch") - (book.guard + 0.16) * is("guard"));
    g.save(); g.lineJoin = "round";
    if (kind === "card") {
        const w = Math.min(r.w, r.h * 1.8), h = w / 1.8, x = r.x + (r.w - w) / 2, y = r.y + (r.h - h) / 2, hn = h * sh.neutral, s = Math.min(hn * 0.66, w * 0.27), px = x + Math.max(w * 0.07, s * book.guard) + s / 2, cy = y + hn / 2;
        g.fillStyle = "rgba(31,42,55,.16)"; draw.roundRect(g, x + 4, y + 6, w, h, 7); g.fill();
        draw.roundRect(g, x, y, w, h, 7); g.save(); g.clip(); g.fillStyle = neutral; g.fillRect(x, y, w, h); g.fillStyle = accent; g.fillRect(x, y + hn, w, h); g.fillStyle = main; g.fillRect(x, y + hn + h * sh.accent, w, h); g.restore();
        g.strokeStyle = "rgba(31,42,55,.22)"; g.lineWidth = 1; draw.roundRect(g, x, y, w, h, 7); g.stroke();
        drawMark(g, book.mark, px, cy, s, ink, neutral, warp); const tx = px + s / 2 + gap(s), room = x + w * 0.95 - tx; const two = h > 130; name(g, book, tx, cy - (two ? hn * 0.13 : 0), Math.min(hn * 0.34, h * 0.2), room, main, "left", head);
        if (two) { small(g, book, book.what, tx, cy + hn * 0.17, h * 0.085, room, mix(main, "#1f2a37", 0.5), min); if (h * sh.main > min * 1.5) small(g, book, book.slogan, x + w * 0.07, y + hn + h * sh.accent + (h * sh.main) / 2, h * 0.08, w * 0.86, neutral, min); }
    } else if (kind === "cup") {
        const h = Math.min(r.h * 0.96, r.w * 1.05), w = h * 0.86, x = r.x + r.w / 2, y = r.y + (r.h - h) / 2, lid = h * 0.1, top = y + lid, ch = h - lid, hn = ch * sh.neutral, s = Math.min(hn * 0.58, w * 0.5), cy = top + hn * 0.06 + s / 2;
        draw.shadow(g, x, y + h, w * 1.1, 0.3);
        g.save(); g.beginPath(); g.moveTo(x - w / 2, top); g.lineTo(x + w / 2, top); g.lineTo(x + w * 0.37, y + h); g.lineTo(x - w * 0.37, y + h); g.closePath(); g.clip();
        g.fillStyle = neutral; g.fillRect(x - w, top, 2 * w, ch); g.fillStyle = accent; g.fillRect(x - w, top + hn, 2 * w, ch); g.fillStyle = main; g.fillRect(x - w, top + hn + ch * sh.accent, 2 * w, ch);
        const shade = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); shade.addColorStop(0, "rgba(0,0,0,.16)"); shade.addColorStop(0.25, "rgba(255,255,255,.12)"); shade.addColorStop(1, "rgba(0,0,0,.2)");
        drawMark(g, book.mark, x, cy, s, ink, neutral, warp); const ns = Math.min(hn * 0.24, w * 0.2); name(g, book, x, Math.min(top + hn - ns * 0.55, cy + s / 2 + Math.min(gap(s), hn * 0.1) + ns * 0.55) - (fault === "guard" ? k * s * 0.2 : 0), ns, w * 0.74, main, "center", head); g.fillStyle = shade; g.fillRect(x - w, top, 2 * w, ch); g.restore();
        g.fillStyle = "#3a434d"; draw.roundRect(g, x - w * 0.54, y, w * 1.08, lid, lid * 0.4); g.fill(); g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x - w * 0.5, y + lid * 0.25, w, lid * 0.16);
    } else if (kind === "sign") {
        const w = Math.min(r.w, r.h * 1.9), h = w / 2.25, x = r.x + (r.w - w) / 2, y = r.y + Math.max(0, (r.h - h * 1.2) / 2) + h * 0.12, wm = w * sh.main, wa = w * sh.accent, wn = w * sh.neutral, s = Math.min(h * 0.6, wn * 0.36);
        g.strokeStyle = "#4a545f"; g.lineWidth = Math.max(3, h * 0.05); g.beginPath(); g.moveTo(x + w * 0.2, y); g.lineTo(x + w * 0.2, y - h * 0.14); g.moveTo(x + w * 0.8, y); g.lineTo(x + w * 0.8, y - h * 0.14); g.moveTo(x, y - h * 0.14); g.lineTo(x + w, y - h * 0.14); g.stroke();
        g.fillStyle = "rgba(31,42,55,.2)"; draw.roundRect(g, x + 5, y + 7, w, h, 5); g.fill(); draw.roundRect(g, x, y, w, h, 5); g.save(); g.clip(); g.fillStyle = neutral; g.fillRect(x, y, w, h); g.fillStyle = main; g.fillRect(x, y, wm, h); g.fillStyle = accent; g.fillRect(x + wm, y, wa, h); g.restore(); g.strokeStyle = "rgba(31,42,55,.35)"; g.lineWidth = 1.5; draw.roundRect(g, x, y, w, h, 5); g.stroke();
        const x0 = x + wm + wa, px = x0 + Math.max(wn * 0.07, s * Math.min(0.3, book.guard)) + s / 2, tx = px + s / 2 + gap(s); drawMark(g, book.mark, px, y + h / 2, s, ink, neutral, warp); name(g, book, tx, y + h / 2, h * 0.3, x + w * 0.97 - tx, main, "left", head);
    } else {
        const h = r.h, w = Math.min(r.w * 0.86, h * 1.05), x = r.x + (r.w - w) / 2, y = r.y, s = Math.min(w * 0.44, h * 0.46), bx = x + w * 0.09, by = y + h * 0.17;
        draw.roundRect(g, x, y, w, h, w * 0.09); g.fillStyle = "#20272f"; g.fill(); draw.roundRect(g, x + w * 0.035, y + w * 0.035, w * 0.93, h - w * 0.07, w * 0.065); const sky = g.createLinearGradient(0, y, 0, y + h); sky.addColorStop(0, "#c8d8e4"); sky.addColorStop(1, "#eadfce"); g.fillStyle = sky; g.fill();
        g.fillStyle = "#20272f"; draw.roundRect(g, x + w * 0.38, y + w * 0.05, w * 0.24, h * 0.045, 4); g.fill(); const q = s * 0.4;
        for (let i = 0; i < 4; i++) { g.fillStyle = ["#a9bac6", "#b9c4b4", "#cdbba6", "#b6b3c6"][i]; draw.roundRect(g, x + w * 0.62 + (i % 2) * q * 1.25 * Math.min(1, (w * 0.3) / (q * 2.25)), by + Math.floor(i / 2) * (s - q), Math.min(q, w * 0.13), q, q * 0.24); g.fill(); }
        draw.roundRect(g, bx, by, s, s, s * 0.22); g.fillStyle = main; g.fill(); g.save(); g.clip(); drawMark(g, book.mark, bx + s / 2, by + s / 2, s * 0.8, mix(neutral, mix(main, neutral, 0.16), is("faint")), main, warp); g.restore();
        g.font = draw.font(Math.max(11, Math.min(h * 0.1, 24)), 600); g.fillStyle = "#1f2a37"; g.textAlign = "center"; g.textBaseline = "middle"; if (h > 105) g.fillText(book.name, bx + s / 2, by + s + h * 0.1); g.fillStyle = "rgba(255,255,255,.55)"; draw.roundRect(g, x + w * 0.09, y + h * 0.83, w * 0.82, h * 0.09, 5); g.fill();
    }
    g.restore();
}

/** Küçə: 1 kətan pikseli = 1 bucaq dəqiqəsi, yəni lövhə məhz gözün gördüyü ölçüdədir. */
export function paintStreet(g, draw, r, {board, dist, book, t, night}) {
    const pm = 3437.75 / dist, hz = r.y + r.h * 0.7, gy = hz + 1.6 * pm, cx = r.x + r.w * 0.34;
    g.save(); draw.roundRect(g, r.x, r.y, r.w, r.h, 14); g.clip();
    const sky = g.createLinearGradient(0, r.y, 0, hz); sky.addColorStop(0, "#a9c6da"); sky.addColorStop(1, "#f3e6d2"); g.fillStyle = sky; g.fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle = "rgba(255,255,255,.65)"; for (let i = 0; i < 3; i++) { const x = r.x + ((i * 310 + t * 7) % (r.w + 200)) - 100, y = r.y + 46 + i * 34; g.beginPath(); g.ellipse(x, y, 56, 12, 0, 0, 6.283); g.ellipse(x + 24, y - 9, 30, 13, 0, 0, 6.283); g.fill(); }
    g.fillStyle = "#b9b2a4"; g.fillRect(r.x, hz, r.w, r.h);
    const tones = ["#d9c3a5", "#cfd4cf", "#e3d6bf", "#c7b6a2", "#d5cbbd"], W = 8 * pm;
    for (let i = -Math.ceil((cx - r.x) / W + 1); cx + (i - 0.5) * W < r.x + r.w; i++) {
        const x = cx + (i - 0.5) * W, h = (i ? 7 + ((i * 7 + 70) % 5) : 9) * pm; g.fillStyle = tones[((i % 5) + 5) % 5]; g.fillRect(x, gy - h, W + 1, h); g.fillStyle = "rgba(31,42,55,.12)"; g.fillRect(x, gy - h, W, 0.25 * pm); g.fillRect(x + W - 1.5, gy - h, 1.5, h);
        for (let a = 0; a < 3; a++) for (let b = 0; 4.6 + b * 2.6 < h / pm - 0.5; b++) { g.fillStyle = (a * 3 + b + i * 5) % 4 ? "#7e93a3" : "#f3d489"; g.fillRect(x + (1 + a * 2.4) * pm, gy - (6 + b * 2.6) * pm, 1.2 * pm, 1.5 * pm); }
        g.fillStyle = "#59636e"; g.fillRect(x + 1 * pm, gy - 2.5 * pm, 3.6 * pm, 2.5 * pm); g.fillStyle = "#8a5a3c"; g.fillRect(x + 5.4 * pm, gy - 2.4 * pm, 1.2 * pm, 2.4 * pm);
    }
    g.fillStyle = "#8c8a86"; g.fillRect(r.x, gy, r.w, r.h); g.fillStyle = "#6f7175"; g.fillRect(r.x, gy + 0.5 * pm, r.w, r.h);
    const s = (board / 100) * pm, y = gy - 3.4 * pm, bw = s * 1.3; if (night) { const glow = g.createRadialGradient(cx, y, 0, cx, y, bw * 1.4); glow.addColorStop(0, "rgba(255,240,190,.75)"); glow.addColorStop(1, "rgba(255,240,190,0)"); g.fillStyle = glow; g.fillRect(cx - bw * 1.4, y - bw * 1.4, bw * 2.8, bw * 2.8); }
    g.fillStyle = book.neutral; g.fillRect(cx - bw / 2, y - bw / 2, bw, bw); drawMark(g, book.mark, cx, y, s, book.main, book.neutral);
    const px = cx + 2.6 * pm + Math.sin(t * 0.5) * 0.6 * pm, ph = 1.7 * pm; g.fillStyle = "#1f2a37"; g.beginPath(); g.arc(px, gy + 0.2 * pm - ph * 0.92, ph * 0.08, 0, 6.283); g.fill(); draw.roundRect(g, px - ph * 0.12, gy + 0.2 * pm - ph * 0.82, ph * 0.24, ph * 0.46, ph * 0.08); g.fill(); g.fillRect(px - ph * 0.09, gy + 0.2 * pm - ph * 0.42, ph * 0.07, ph * 0.42); g.fillRect(px + ph * 0.02, gy + 0.2 * pm - ph * 0.42, ph * 0.07, ph * 0.42);
    g.restore(); g.strokeStyle = "rgba(31,42,55,.3)"; g.lineWidth = 1.5; draw.roundRect(g, r.x, r.y, r.w, r.h, 14); g.stroke();
    return {x: cx, y, s: bw};
}

/** Brend vərəqi (sərgi üçün, 1600×1100): nişan və qoruyucu sahə, palitra payları, şriftlər, dörd daşıyıcı. */
export function paintSheet(draw, mix, book) {
    const c = offscreen(1600, 1100), g = c.getContext("2d"), box = (x, y, w, h, color) => { g.fillStyle = color; draw.roundRect(g, x, y, w, h, 22); g.fill(); g.strokeStyle = "rgba(31,42,55,.16)"; g.lineWidth = 2; g.stroke(); }, cap = (t, x, y) => { g.font = draw.font(24, 650); g.fillStyle = "#55606e"; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillText(t, x, y); };
    g.fillStyle = "#fbf8f1"; g.fillRect(0, 0, 1600, 1100); box(40, 40, 600, 600, book.neutral); const s = 520 / (1 + 2 * book.guard); g.setLineDash([12, 9]); g.strokeStyle = book.main; g.lineWidth = 2; g.strokeRect(80, 80, 520, 520); g.setLineDash([]); drawMark(g, book.mark, 340, 340, s, book.main, book.neutral);
    box(670, 40, 890, 330, book.neutral); name(g, book, 710, 150, 120, 800, book.main); small(g, book, book.what, 714, 246, 40, 800, book.main, 10); small(g, book, book.slogan, 714, 312, 40, 800, book.main, 10);
    cap("Palitra", 672, 418); let x = 670; g.save(); draw.roundRect(g, 670, 436, 890, 130, 18); g.clip(); for (const k of ["neutral", "main", "accent"]) { const w = 890 * book.share[k]; g.fillStyle = book[k]; g.fillRect(x, 436, w + 1, 130); x += w; } g.restore(); g.strokeStyle = "rgba(31,42,55,.3)"; g.lineWidth = 2; draw.roundRect(g, 670, 436, 890, 130, 18); g.stroke();
    [["Neytral", "neutral"], ["Əsas", "main"], ["Köməkçi", "accent"]].forEach(([t, k], i) => cap(`${t} ${book[k].toUpperCase()}, ${Math.round(book.share[k] * 100)} %`, 672 + i * 302, 612));
    M.KINDS.forEach((k, i) => { box(40 + i * 385, 670, 365, 390, "#f3eee2"); paintCarrier(g, draw, mix, k, {x: 62 + i * 385, y: 700, w: 321, h: 330}, book, {min: 14}); });
    return c;
}
