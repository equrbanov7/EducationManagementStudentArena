// Kimya · pH indikatoru — rəsm köməkçiləri (şüşə qablar, meniskli maye, axın, cihazlar).
// Maye həmişə üfüqi qalır: qab əyiləndə səviyyə sahəyə görə (biseksiya ilə) tapılır.
import {css, universalHex, indicatorColor, clamp} from "./indicator_chem.js";

const F = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const font = (s, w = 700) => `${w} ${s}px ${F}`;

// ── həndəsə ──────────────────────────────────────────────────────────────
export function tubeOutline(w, h) {
    const pts = [[-w / 2, -h]];
    for (let i = 0; i <= 10; i++) { const a = Math.PI - (Math.PI * i) / 10; pts.push([Math.cos(a) * w / 2, -w / 2 + Math.sin(a) * w / 2]); }
    pts.push([w / 2, -h]);
    return pts;
}
export function bottleOutline(w, h) {
    return [[-w * 0.17, -h], [-w * 0.17, -h * 0.82], [-w * 0.34, -h * 0.74], [-w / 2, -h * 0.64], [-w / 2, -6], [-w / 2 + 6, 0],
        [w / 2 - 6, 0], [w / 2, -6], [w / 2, -h * 0.64], [w * 0.34, -h * 0.74], [w * 0.17, -h * 0.82], [w * 0.17, -h]];
}
export function toWorld(pts, x, y, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return pts.map(([px, py]) => [x + px * c - py * s, y + px * s + py * c]);
}
export const rot = (px, py, x, y, a) => [x + px * Math.cos(a) - py * Math.sin(a), y + px * Math.sin(a) + py * Math.cos(a)];
function area(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }
function below(pts, y) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
        const A = pts[i], B = pts[(i + 1) % pts.length], ain = A[1] >= y, bin = B[1] >= y;
        if (ain) out.push(A);
        if (ain !== bin) { const t = (y - A[1]) / (B[1] - A[1]); out.push([A[0] + (B[0] - A[0]) * t, y]); }
    }
    return out.length > 2 ? area(out) : 0;
}
/** Dünya koordinatlı qapalı poliqonda sahənin `frac` hissəsini dolduran üfüqi səviyyə. */
export function levelY(pts, frac) {
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    const total = area(pts), want = total * clamp(frac, 0, 1);
    let a = lo, b = hi;
    for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (below(pts, m) > want) a = m; else b = m; }
    return {y: (a + b) / 2, bottom: hi};
}
function path(g, pts, close = true) {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    if (close) g.closePath();
}

/** Mayeni poliqonda çəkir: yuxarı rəng `top`, aşağı `bottom` (qarışma), menisk, burulğan. */
export function liquid(g, pts, frac, {top, bottom, mix = 1, t = 0, upright = true, w = 30, swirl = 0, cx = 0}) {
    if (frac <= 0.001 || !top) return null;
    const {y: sy, bottom: by} = levelY(pts, frac);
    g.save();
    path(g, pts); g.clip();
    const H = Math.max(4, by - sy);
    const grad = g.createLinearGradient(0, sy, 0, by);
    const m = clamp(mix, 0, 1);
    if (m >= 0.999 || !bottom) { grad.addColorStop(0, css(top)); grad.addColorStop(1, css(top, 1.08)); }
    else {
        grad.addColorStop(0, css(top));
        grad.addColorStop(clamp(m * 0.9 + 0.06, 0, 1), css(top));
        grad.addColorStop(clamp(m * 0.9 + 0.32, 0, 1), css(bottom));
        grad.addColorStop(1, css(bottom));
    }
    g.fillStyle = grad;
    g.fillRect(cx - 400, sy, 800, by - sy + 4);
    if (upright) {
        const shade = g.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
        shade.addColorStop(0, "rgba(30,70,100,.20)"); shade.addColorStop(0.3, "rgba(255,255,255,.12)");
        shade.addColorStop(0.62, "rgba(255,255,255,0)"); shade.addColorStop(1, "rgba(30,70,100,.24)");
        g.fillStyle = shade; g.fillRect(cx - w / 2 - 2, sy - 5, w + 4, by - sy + 8);
    }
    if (upright) {
        const hw = w / 2 + 1;
        g.fillStyle = css(top);
        g.beginPath(); g.moveTo(cx - hw, sy - 4.5); g.quadraticCurveTo(cx, sy + 3, cx + hw, sy - 4.5); g.lineTo(cx + hw, sy + 1); g.lineTo(cx - hw, sy + 1); g.closePath(); g.fill();
        g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(cx - hw, sy - 4.5); g.quadraticCurveTo(cx, sy + 3, cx + hw, sy - 4.5); g.stroke();
        g.strokeStyle = "rgba(15,30,45,.12)"; g.lineWidth = 1;
        g.beginPath(); g.moveTo(cx - hw, sy - 3); g.quadraticCurveTo(cx, sy + 4.5, cx + hw, sy - 3); g.stroke();
        if (m < 0.98 && bottom && swirl) {
            g.lineCap = "round";
            for (let i = 0; i < 3; i++) {
                const x0 = cx + (i - 1) * w * 0.26, L = H * (0.3 + 0.7 * m) * (0.7 + 0.15 * i);
                g.strokeStyle = css(top, (1 - m) * 0.85); g.lineWidth = w * (0.2 - i * 0.03);
                g.beginPath(); g.moveTo(x0, sy + 2);
                g.bezierCurveTo(x0 + Math.sin(t * 2.1 + i * 2) * w * 0.4, sy + L * 0.35, x0 - Math.sin(t * 1.6 + i) * w * 0.4, sy + L * 0.7, x0 + Math.sin(t * 1.2 + i * 3) * w * 0.25, sy + L);
                g.stroke();
            }
        }
    } else {
        g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(cx - 300, sy); g.lineTo(cx + 300, sy); g.stroke();
    }
    g.restore();
    return sy;
}

function glassFront(g, x, y, a, w, h, outline, {lip = true, hl = true} = {}) {
    const pts = toWorld(outline, x, y, a);
    path(g, pts, false);
    g.lineJoin = "round"; g.lineWidth = 2.2; g.strokeStyle = "rgba(62,92,108,.85)"; g.stroke();
    g.save(); g.translate(x, y); g.rotate(a);
    if (lip) { g.strokeStyle = "rgba(62,92,108,.9)"; g.lineWidth = 2; g.beginPath(); g.ellipse(0, -h, w / 2 + 2, 2.4, 0, 0, 6.283); g.stroke(); }
    if (hl) {
        g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 2.4; g.lineCap = "round";
        g.beginPath(); g.moveTo(-w / 2 + 5, -h + 10); g.lineTo(-w / 2 + 5, -w * 0.6); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 4;
        g.beginPath(); g.moveTo(w / 2 - 6, -h * 0.8); g.lineTo(w / 2 - 6, -h * 0.5); g.stroke();
    }
    g.restore();
}

/** Sınaq şüşəsi. o: {x, y (dib), w, h, tilt, frac, top, bottom, mix, t, swirl} */
export function tube(g, o) {
    const {x, y, w, h, tilt = 0} = o;
    const outline = tubeOutline(w, h), pts = toWorld(outline, x, y, tilt);
    path(g, pts); g.fillStyle = "rgba(226,241,249,.28)"; g.fill();
    if (o.inner) { g.save(); o.inner(g); g.restore(); }
    const sy = liquid(g, pts, o.frac, {top: o.top, bottom: o.bottom, mix: o.mix, t: o.t, upright: Math.abs(tilt) < 0.08, w: w - 3, swirl: o.swirl, cx: x});
    glassFront(g, x, y, tilt, w, h, outline);
    return sy;
}

/** Reaktiv şüşəsi (öz rəsmi: əyiləndə maye üfüqi qalır). o: {x, y, w, h, tilt, reagent, open, hovered} */
export function bottle(g, o) {
    const {x, y, w, h, tilt = 0, r} = o;
    const outline = bottleOutline(w, h), pts = toWorld(outline, x, y, tilt);
    if (!tilt) shadow(g, x, y + 2, w * 1.3, 0.22);
    path(g, pts); g.fillStyle = "rgba(226,241,249,.4)"; g.fill();
    const c = {...hexRgb(r.color), a: Math.max(0.35, r.alpha)};
    liquid(g, pts, 0.6, {top: c, upright: Math.abs(tilt) < 0.05, w: w - 2, cx: x});
    g.save(); g.translate(x, y); g.rotate(tilt);
    // etiket
    g.fillStyle = "#fffdf6"; g.beginPath(); g.roundRect(-w / 2 + 4, -h * 0.56, w - 8, h * 0.4, 4); g.fill();
    g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = r.formula ? (r.pH < 7 ? "#dc2626" : "#2563eb") : "#0d9488";
    g.fillRect(-w / 2 + 4, -h * 0.56, w - 8, 4);
    g.textAlign = "center"; g.fillStyle = "#0f172a";
    const lines = r.formula ? [r.formula, "0,1 M"] : wrap(r.name);
    fitText(g, lines[0], 0, -h * 0.56 + 17, w - 12, r.formula ? 12 : 9.5, 800);
    g.fillStyle = r.formula ? "#475569" : "#0f172a";
    if (lines[1]) fitText(g, lines[1], 0, -h * 0.56 + 29, w - 12, 9.5, r.formula ? 700 : 800);
    if (!o.open) {
        const cap = g.createLinearGradient(-w * 0.2, 0, w * 0.2, 0);
        cap.addColorStop(0, "#334155"); cap.addColorStop(0.5, "#64748b"); cap.addColorStop(1, "#1e293b");
        g.fillStyle = cap; g.beginPath(); g.roundRect(-w * 0.22, -h - 6, w * 0.44, 14, 3); g.fill();
    }
    g.restore();
    glassFront(g, x, y, tilt, w * 0.34, h, outline, {lip: !!o.open, hl: false});
    g.save(); g.translate(x, y); g.rotate(tilt);
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2.4; g.lineCap = "round";
    g.beginPath(); g.moveTo(-w / 2 + 5, -h * 0.6); g.lineTo(-w / 2 + 5, -10); g.stroke();
    if (o.hovered && !tilt) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(-w / 2 - 6, -h - 10, w + 12, h + 16, 10); g.stroke(); g.setLineDash([]); }
    g.restore();
}
function fitText(g, text, x, y, maxW, size, weight) {
    g.font = font(size, weight);
    const m = g.measureText(text).width;
    if (m > maxW) g.font = font(size * maxW / m, weight);
    g.fillText(text, x, y);
}
function wrap(name) {
    const words = name.split(" ");
    if (words.length === 1) return [name];
    return [words[0], words.slice(1).join(" ")];
}
export function hexRgb(h) { const n = parseInt(h.slice(1), 16); return {r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255}; }

export function shadow(g, x, y, w, alpha = 0.25) {
    const grad = g.createRadialGradient(x, y, 0, x, y, w / 2);
    grad.addColorStop(0, `rgba(10,20,30,${alpha})`); grad.addColorStop(1, "rgba(10,20,30,0)");
    g.fillStyle = grad; g.beginPath(); g.ellipse(x, y, w / 2, w / 9, 0, 0, 6.283); g.fill();
}

/** Tökülən maye axını: ağızdan (x1,y1) səthə (x2,y2). */
export function stream(g, x1, y1, x2, y2, color, t, width = 4) {
    if (y2 <= y1 + 2) return;
    const c = {...color, a: Math.max(0.55, color.a)};
    const wob = Math.sin(t * 30) * 0.8;
    g.save(); g.lineCap = "round";
    g.strokeStyle = "rgba(70,110,135,.35)"; g.lineWidth = width + 1.6;
    g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(x1 + (x2 - x1) * 0.2 + wob, y1 + (y2 - y1) * 0.25, x2 + wob * 0.5, y2); g.stroke();
    g.strokeStyle = css(c); g.lineWidth = width;
    g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(x1 + (x2 - x1) * 0.2 + wob, y1 + (y2 - y1) * 0.25, x2 + wob * 0.5, y2); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(x1 - 0.8, y1 + 2); g.quadraticCurveTo(x1 + (x2 - x1) * 0.2 - 0.8 + wob, y1 + (y2 - y1) * 0.25, x2 - 0.8, y2 - 2); g.stroke();
    g.restore();
}

/** Damcıladıcı (rezin armudlu şüşə boru). Ucu (x, y)-dədir. */
export function dropper(g, x, y, color, fill = 0.4, {len = 62, squeeze = 0} = {}) {
    const top = y - len;
    g.fillStyle = "rgba(226,241,249,.55)";
    g.beginPath(); g.moveTo(x - 1.5, y); g.lineTo(x - 4, y - 16); g.lineTo(x - 4, top + 6); g.lineTo(x + 4, top + 6); g.lineTo(x + 4, y - 16); g.lineTo(x + 1.5, y); g.closePath(); g.fill();
    if (fill > 0.01 && color) {
        g.save(); g.clip();
        g.fillStyle = css({...color, a: Math.max(0.5, color.a)});
        const ly = y - (len - 10) * fill;
        g.fillRect(x - 6, ly, 12, y - ly + 2); g.restore();
    }
    g.strokeStyle = "rgba(62,92,108,.85)"; g.lineWidth = 1.4; g.stroke();
    const bw = 9 * (1 - squeeze * 0.25);
    const bulb = g.createLinearGradient(x - bw, 0, x + bw, 0);
    bulb.addColorStop(0, "#3b0d0d"); bulb.addColorStop(0.45, "#7f1d1d"); bulb.addColorStop(1, "#2a0808");
    g.fillStyle = bulb;
    g.beginPath(); g.moveTo(x - 5, top + 8); g.lineTo(x - bw, top - 4); g.quadraticCurveTo(x - bw, top - 24, x, top - 24); g.quadraticCurveTo(x + bw, top - 24, x + bw, top - 4); g.lineTo(x + 5, top + 8); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(x - bw + 3, top - 16, 2.5, 10);
}

/** Paster pipetkası (uzun). Ucu (x, y). */
export function pipette(g, x, y, color, fill, squeeze = 0) {
    dropper(g, x, y, color, fill, {len: 118, squeeze});
    g.strokeStyle = "rgba(62,92,108,.35)"; g.lineWidth = 1;
    for (let i = 1; i <= 4; i++) { const ty = y - 18 - i * 20; g.beginPath(); g.moveTo(x + 4, ty); g.lineTo(x + 1, ty); g.stroke(); }
}

/** İndikator şüşəsi (damcıladıcı ilə). o: {x, y, ind, hasDropper, hovered} */
export function dropperBottle(g, o) {
    const {x, y, ind} = o, w = 50, h = 66;
    shadow(g, x, y + 2, 60, 0.22);
    const outline = [[-8, -h], [-8, -h + 10], [-w / 2, -h + 22], [-w / 2, -5], [-w / 2 + 5, 0], [w / 2 - 5, 0], [w / 2, -5], [w / 2, -h + 22], [8, -h + 10], [8, -h]];
    const pts = toWorld(outline, x, y, 0);
    path(g, pts); g.fillStyle = "rgba(120,72,30,.22)"; g.fill();
    const c = {...hexRgb(ind.color), a: ind.alpha};
    liquid(g, pts, 0.55, {top: c, w: w - 2, cx: x});
    path(g, pts, false); g.strokeStyle = "rgba(62,72,80,.85)"; g.lineWidth = 2; g.stroke();
    if (o.hasDropper) dropper(g, x, y - 10, c, 0.5, {len: 72});
    else { g.fillStyle = "#1f2937"; g.beginPath(); g.ellipse(x, y - h, 9, 3, 0, 0, 6.283); g.fill(); }
    g.fillStyle = "#fffdf6"; g.beginPath(); g.roundRect(x - w / 2 + 3, y - 38, w - 6, 30, 3); g.fill();
    g.fillStyle = ind.color === "#f3f6f9" ? "#e5e7eb" : ind.color; g.fillRect(x - w / 2 + 3, y - 38, w - 6, 3);
    g.fillStyle = "#0f172a"; g.textAlign = "center";
    const words = ind.label2 || [ind.short];
    fitText(g, words[0], x, y - 25, w - 10, 10, 800); if (words[1]) fitText(g, words[1], x, y - 13, w - 10, 10, 800);

    if (o.hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(x - w / 2 - 6, y - h - 48, w + 12, h + 54, 10); g.stroke(); g.setLineDash([]); }
}

/** Taxta ştativ: arxa hissə (sınaq şüşələrindən əvvəl) və ön lövhə (sonra). */
export function rackBack(g, x0, x1, bench) {
    shadow(g, (x0 + x1) / 2, bench + 2, x1 - x0 + 60, 0.3);
    const wood = g.createLinearGradient(0, bench - 16, 0, bench);
    wood.addColorStop(0, "#c89a66"); wood.addColorStop(1, "#9a7148");
    g.fillStyle = wood; g.beginPath(); g.roundRect(x0, bench - 14, x1 - x0, 14, 3); g.fill();
    g.fillStyle = "#8a6440"; g.fillRect(x0 + 6, bench - 134, 10, 122); g.fillRect(x1 - 16, bench - 134, 10, 122);
}
export function rackFront(g, x0, x1, bench, xs, sel) {
    const y = bench - 136;
    const wood = g.createLinearGradient(0, y, 0, y + 16);
    wood.addColorStop(0, "#d6a873"); wood.addColorStop(1, "#a77a4e");
    g.fillStyle = wood; g.beginPath(); g.roundRect(x0 - 6, y, x1 - x0 + 12, 16, 4); g.fill();
    g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(x0 - 2, y + 1, x1 - x0 + 4, 2);
    xs.forEach((tx, i) => {
        g.fillStyle = i === sel ? "#2563eb" : "#fef3c7";
        g.beginPath(); g.arc(tx, bench - 7, 8, 0, 6.283); g.fill();
        g.fillStyle = i === sel ? "#fff" : "#78350f"; g.font = font(10, 800); g.textAlign = "center"; g.fillText(String(i + 1), tx, bench - 3.5);
    });
}

/** pH-metr gövdəsi. */
export function meterBody(g, x, y, text, live) {
    shadow(g, x, y + 2, 190, 0.3);
    const body = g.createLinearGradient(0, y - 96, 0, y);
    body.addColorStop(0, "#f8fafc"); body.addColorStop(1, "#cbd5e1");
    g.fillStyle = body; g.beginPath(); g.roundRect(x - 78, y - 96, 156, 96, 14); g.fill();
    g.strokeStyle = "rgba(15,23,42,.25)"; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = "#0f2a22"; g.beginPath(); g.roundRect(x - 64, y - 84, 128, 44, 7); g.fill();
    g.font = "700 26px ui-monospace, 'SFMono-Regular', Menlo, monospace"; g.textAlign = "right"; g.fillStyle = live ? "#a7f3d0" : "#3f6b5d";
    g.fillText(text, x + 56, y - 52);
    g.font = font(9, 800); g.fillStyle = "#6ee7b7"; g.textAlign = "left"; g.fillText("pH", x - 58, y - 72);
    g.fillStyle = "#334155"; g.font = font(11, 800); g.textAlign = "left"; g.fillText("pH-metr", x - 64, y - 20);
    g.fillStyle = "#334155"; g.beginPath(); g.roundRect(x + 62, y - 78, 12, 14, 3); g.fill();
    ["#16a34a", "#64748b", "#64748b"].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(x + 22 + i * 18, y - 24, 6, 0, 6.283); g.fill(); });
}
/** Şüşə elektrod (zond). Ucu (x, y). */
export function probe(g, x, y, tilt = 0) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    g.fillStyle = "rgba(226,241,249,.7)"; g.beginPath(); g.roundRect(-6, -112, 12, 104, 4); g.fill();
    g.strokeStyle = "rgba(62,92,108,.8)"; g.lineWidth = 1.4; g.stroke();
    g.fillStyle = "rgba(200,230,245,.85)"; g.beginPath(); g.arc(0, -6, 7, 0, 6.283); g.fill(); g.stroke();
    g.strokeStyle = "#94a3b8"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -100); g.lineTo(0, -12); g.stroke();
    const cap = g.createLinearGradient(-8, 0, 8, 0); cap.addColorStop(0, "#111827"); cap.addColorStop(0.5, "#4b5563"); cap.addColorStop(1, "#111827");
    g.fillStyle = cap; g.beginPath(); g.roundRect(-8, -140, 16, 32, 4); g.fill();
    g.restore();
}
/** Asılı kabel (cihazdan zondun başına), aşağı əyilir, masadan aşağı düşmür. */
export function cable(g, x1, y1, x2, y2, floor) {
    const my = Math.min(floor, Math.max(y1, y2) + 30 + Math.abs(x2 - x1) * 0.3);
    g.strokeStyle = "#1f2937"; g.lineWidth = 3.2; g.lineCap = "round";
    g.beginPath(); g.moveTo(x1, y1);
    g.bezierCurveTo(x1 + 24, y1 + 40, x1 + 10, my, (x1 + x2) / 2, my);
    g.bezierCurveTo(x2 + 14, my, x2 + 12, y2 - 26, x2, y2);
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,.18)"; g.lineWidth = 1; g.stroke();
}

export function glassRod(g, x, y, len = 150, tilt = 0) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    g.fillStyle = "rgba(220,238,248,.85)"; g.beginPath(); g.roundRect(-3, -len, 6, len, 3); g.fill();
    g.strokeStyle = "rgba(62,92,108,.7)"; g.lineWidth = 1.2; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-1, -len + 4); g.lineTo(-1, -4); g.stroke();
    g.restore();
}

/** pH kağızı zolağı: yuxarı ucu (x, y), aşağı yastıq rəngi. */
export function strip(g, x, y, pad, tilt = 0, len = 54) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    g.fillStyle = "#fffbeb"; g.strokeStyle = "rgba(120,90,30,.4)"; g.lineWidth = 1;
    g.beginPath(); g.roundRect(-4.5, 0, 9, len, 1.5); g.fill(); g.stroke();
    g.fillStyle = pad || "#f5d27a"; g.fillRect(-4.5, len - 16, 9, 15);
    g.restore();
}
export function paperBox(g, x, y, hovered) {
    shadow(g, x, y + 2, 80, 0.2);
    for (let i = 0; i < 5; i++) strip(g, x - 12 + i * 6, y - 52 + (i % 2) * 3, "#f5d27a", (i - 2) * 0.06, 30);
    const box = g.createLinearGradient(0, y - 40, 0, y);
    box.addColorStop(0, "#f59e0b"); box.addColorStop(1, "#d97706");
    g.fillStyle = box; g.beginPath(); g.roundRect(x - 30, y - 38, 60, 38, 5); g.fill();
    g.fillStyle = "#fffbeb"; g.font = font(10, 800); g.textAlign = "center"; g.fillText("pH 1–14", x, y - 22);
    g.font = font(9, 700); g.fillText("kağız", x, y - 9);
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(x - 36, y - 64, 72, 70, 10); g.stroke(); g.setLineDash([]); }
}
/** Kağız üçün müqayisə kartı (14 xana). */
export function scaleCard(g, x, y, w) {
    const h = 56, cell = (w - 20) / 14;
    g.fillStyle = "rgba(15,23,42,.08)"; g.fillRect(x + 4, y - h + 4, w, h);
    g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(x, y - h, w, h, 6); g.fill();
    g.strokeStyle = "rgba(15,23,42,.15)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = "#334155"; g.font = font(10, 800); g.textAlign = "left"; g.fillText("pH kağızı — müqayisə şkalası", x + 10, y - h + 14);
    for (let i = 0; i < 14; i++) {
        const cx = x + 10 + i * cell;
        g.fillStyle = universalHex(i + 1); g.fillRect(cx + 1, y - 36, cell - 2, 18);
        g.fillStyle = "#0f172a"; g.font = font(9, 800); g.textAlign = "center"; g.fillText(String(i + 1), cx + cell / 2, y - 6);
    }
    return {cellX: pH => x + 10 + (clamp(pH, 1, 14) - 0.5) * cell};
}

/** Divar plakatı: dörd indikatorun rəng şkalası. */
export function poster(g, x, y, w, h) {
    g.fillStyle = "rgba(15,23,42,.08)"; g.fillRect(x + 6, y + 6, w, h);
    g.fillStyle = "#fffefb"; g.beginPath(); g.roundRect(x, y, w, h, 8); g.fill();
    g.strokeStyle = "rgba(15,23,42,.12)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = "#94a3b8"; g.beginPath(); g.arc(x + w / 2, y + 8, 4, 0, 6.283); g.fill();
    g.fillStyle = "#0f172a"; g.font = font(14, 800); g.textAlign = "left"; g.fillText("İndikatorların rəng şkalası", x + 14, y + 30);
    const rows = [["Universal", "univ"], ["Kələm şirəsi", "cabbage"], ["Metiloranj", "mo"], ["Fenolftalein", "phph"]];
    const L = x + 92, R = x + w - 14, bw = R - L;
    rows.forEach(([name, id], i) => {
        const ry = y + 50 + i * 36;
        g.fillStyle = "#334155"; g.font = font(10.5, 700); g.textAlign = "left"; g.fillText(name, x + 14, ry + 14);
        for (let k = 0; k < 56; k++) {
            const pH = (k / 56) * 14, c = indicatorColor(id, pH);
            g.fillStyle = c.k > 0 ? c.hex : "#f1f5f9";
            g.fillRect(L + (bw * k) / 56, ry, bw / 56 + 0.6, 20);
        }
        g.strokeStyle = "rgba(15,23,42,.18)"; g.strokeRect(L, ry, bw, 20);
    });
    const ay = y + 50 + 4 * 36;
    g.fillStyle = "#475569"; g.font = font(9.5, 700);
    for (let p = 0; p <= 14; p += 2) { g.textAlign = "center"; g.fillText(String(p), L + (bw * p) / 14, ay + 6); }
    g.font = font(10, 800); g.textAlign = "left"; g.fillStyle = "#dc2626"; g.fillText("← turşu", L, ay + 22);
    g.textAlign = "center"; g.fillStyle = "#16a34a"; g.fillText("neytral", L + bw / 2, ay + 22);
    g.textAlign = "right"; g.fillStyle = "#2563eb"; g.fillText("qələvi →", R, ay + 22);
}
