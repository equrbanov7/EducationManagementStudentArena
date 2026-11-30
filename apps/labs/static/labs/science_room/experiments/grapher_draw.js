// Riyaziyyat · Funksiya qrafikləri — çəkiliş: əyrilər (çəkilmə animasiyası ilə), düstur etiketi,
// xüsusi nöqtələr, iz nöqtəsi + toxunan, inteqral sahəsi, səhnədəki böyütmə düymələri.
import {PLANE, clamp, font, niceStep} from "./grapher_view.js";

const P = PLANE;
export const NEG = "#f43f5e";      // mənfi sahənin rəngi

/** Yazı + fon kartı. Qaytarır: {x, y, w, h}. */
export function tag(g, text, x, y, {bg = "#fff", color = "#0f172a", size = 13, align = "center", line = "rgba(15,23,42,.14)", weight = 700, sub = ""} = {}) {
    g.font = font(size, weight);
    let w = g.measureText(text).width + 16;
    const h = size + 11 + (sub ? size + 2 : 0);
    if (sub) { g.font = font(size - 2, 600); w = Math.max(w, g.measureText(sub).width + 16); }
    let left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    left = clamp(left, P.x + 4, P.x + P.w - w - 4);
    const top = clamp(y - h / 2, P.y + 4, P.y + P.h - h - 4);
    g.fillStyle = bg; g.beginPath(); g.roundRect(left, top, w, h, 8); g.fill();
    if (line) { g.strokeStyle = line; g.lineWidth = 1; g.stroke(); }
    g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = font(size, weight); g.fillText(text, left + w / 2, top + (size + 11) / 2 + 0.5);
    if (sub) { g.font = font(size - 2, 600); g.globalAlpha = 0.85; g.fillText(sub, left + w / 2, top + size + 7 + size / 2); g.globalAlpha = 1; }
    g.textBaseline = "alphabetic";
    return {x: left, y: top, w, h};
}

/** Əyri: segs — mathexpr.segments nəticəsi. reveal < 1 → soldan sağa çəkilir; başlıq nöqtəsini qaytarır. */
export function curve(g, v, segs, {color, width = 3, alpha = 1, dash = null, glow = false, reveal = 1}) {
    const xr = reveal >= 1 ? Infinity : v.xmin + (v.xmax - v.xmin) * (1 - (1 - reveal) ** 2.2);
    let hx = 0, hy = 0, any = false;
    g.beginPath();
    for (const seg of segs) {
        let started = false;
        for (const p of seg) {
            if (p.x > xr) break;
            hx = v.sx(p.x); hy = v.sy(p.y); any = true;
            if (started) g.lineTo(hx, hy); else { g.moveTo(hx, hy); started = true; }
        }
    }
    g.lineJoin = "round"; g.lineCap = "round";
    if (dash) g.setLineDash(dash);
    g.strokeStyle = color;
    if (glow) { g.globalAlpha = alpha * 0.2; g.lineWidth = width + 9; g.stroke(); }
    g.globalAlpha = alpha; g.lineWidth = width; g.stroke();
    g.setLineDash([]); g.globalAlpha = 1;
    if (reveal < 1 && any && hy > P.y - 20 && hy < P.y + P.h + 20) {
        const grad = g.createRadialGradient(hx, hy, 0, hx, hy, 22);
        grad.addColorStop(0, "rgba(255,255,255,.95)"); grad.addColorStop(0.3, color); grad.addColorStop(1, "rgba(255,255,255,0)");
        g.globalAlpha = 0.8; g.fillStyle = grad; g.beginPath(); g.arc(hx, hy, 22, 0, 6.283); g.fill(); g.globalAlpha = 1;
    }
}

const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Əyrinin üstündə etiket üçün boş yer: {x, y} (kartın mərkəzi) və ya null. taken — tutulmuş düzbucaqlılar. */
export function labelSpot(v, fn, scope, w, h, taken) {
    for (const f of [0.8, 0.66, 0.9, 0.52, 0.38, 0.24, 0.12, 0.73, 0.45, 0.3]) {
        const sx = P.x + P.w * f, wx = v.wx(sx), y = fn(wx, scope);
        if (!Number.isFinite(y)) continue;
        const sy = v.sy(y);
        if (sy < P.y + 30 || sy > P.y + P.h - 30) continue;
        const e = 2 / v.ux, d = (fn(wx + e, scope) - fn(wx - e, scope)) / (2 * e);
        const k = Number.isFinite(d) ? -d * v.uy / v.ux : 0, n = Math.hypot(1, k);
        const off = Math.abs(k / n) * w / 2 + (1 / n) * h / 2 + 12;       // kart əyridən tam aralı dursun
        for (const side of [1, -1]) {
            const cx = sx + (k / n) * off * side, cy = sy - (1 / n) * off * side;
            const rect = {x: cx - w / 2, y: cy - h / 2, w, h};
            if (rect.x < P.x + 6 || rect.x + w > P.x + P.w - 6 || rect.y < P.y + 6 || rect.y + h > P.y + P.h - 6) continue;
            if (taken.some(t => overlaps(t, rect))) continue;
            taken.push(rect);
            return {x: cx, y: cy};
        }
    }
    return null;
}

/** Xüsusi nöqtə: sıfır ○, Oy □, maksimum ▲, minimum ▼, kəsişmə ●. */
export function marker(g, x, y, kind, color, th, {hot = false, big = false, pulse = 0} = {}) {
    const r = (big ? 5.6 : 4.4) + (hot ? 2.2 : 0);
    if (hot || pulse > 0) {
        g.fillStyle = color; g.globalAlpha = hot ? 0.22 : 0.12 * pulse;
        g.beginPath(); g.arc(x, y, r + 8 + pulse * 3, 0, 6.283); g.fill(); g.globalAlpha = 1;
    }
    g.lineWidth = 2.4; g.strokeStyle = color; g.fillStyle = th.paper; g.lineJoin = "round";
    g.beginPath();
    if (kind === "max" || kind === "min") {
        const s = kind === "max" ? 1 : -1, q = r + 1.5;
        g.moveTo(x, y - q * s); g.lineTo(x + q, y + q * 0.8 * s); g.lineTo(x - q, y + q * 0.8 * s); g.closePath();
        g.fillStyle = color;
    } else if (kind === "yint") g.rect(x - r + 0.5, y - r + 0.5, 2 * r - 1, 2 * r - 1);
    else g.arc(x, y, r, 0, 6.283);
    if (kind === "isect") { g.fillStyle = th.ink; g.strokeStyle = th.paper; }
    g.fill(); g.stroke();
}

/** İz nöqtəsi: oxlara proyeksiya, (x; y) kartı, istəyə görə toxunan + meyl üçbucağı. */
export function trace(g, v, th, N, {x, y, color, t = 0, hot = false, k = null}) {
    const sx = v.sx(x), ox = clamp(v.sx(0), P.x, P.x + P.w), oy = clamp(v.sy(0), P.y, P.y + P.h);
    if (!Number.isFinite(y)) {
        g.strokeStyle = th.soft; g.setLineDash([4, 5]); g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(sx, P.y); g.lineTo(sx, P.y + P.h); g.stroke(); g.setLineDash([]);
        tag(g, `x = ${N(x)}: təyin olunmayıb`, sx, oy - 26, {bg: th.card, color: th.ink, line: th.line, size: 12});
        return;
    }
    const sy = v.sy(y);
    g.save();
    if (k != null && Number.isFinite(k)) {
        const xa = v.xmin, xb = v.xmax;
        g.strokeStyle = th.ink; g.globalAlpha = 0.8; g.lineWidth = 2; g.lineCap = "round";
        g.beginPath(); g.moveTo(v.sx(xa), v.sy(y + k * (xa - x))); g.lineTo(v.sx(xb), v.sy(y + k * (xb - x))); g.stroke();
        const run = niceStep(64 / v.ux), rise = k * run, px = v.sx(x + run), py = v.sy(y + rise);
        if (Math.abs(py - sy) < 420) {
            g.globalAlpha = 0.14; g.fillStyle = color;
            g.beginPath(); g.moveTo(sx, sy); g.lineTo(px, sy); g.lineTo(px, py); g.closePath(); g.fill();
            g.globalAlpha = 1; g.lineWidth = 2;
            g.strokeStyle = "#16a34a"; g.beginPath(); g.moveTo(sx, sy); g.lineTo(px, sy); g.stroke();
            g.strokeStyle = "#9333ea"; g.beginPath(); g.moveTo(px, sy); g.lineTo(px, py); g.stroke();
            g.font = font(11, 700); g.textBaseline = "middle";
            g.fillStyle = "#16a34a"; g.textAlign = "center";
            g.lineWidth = 3; g.strokeStyle = th.halo; g.strokeText(`Δx = ${N(run, 3)}`, (sx + px) / 2, sy + (rise >= 0 ? 11 : -11)); g.fillText(`Δx = ${N(run, 3)}`, (sx + px) / 2, sy + (rise >= 0 ? 11 : -11));
            g.fillStyle = "#9333ea"; g.textAlign = "left";
            g.strokeText(`Δy = ${N(rise)}`, px + 6, (sy + py) / 2); g.fillText(`Δy = ${N(rise)}`, px + 6, (sy + py) / 2);
        }
        g.globalAlpha = 1;
    }
    g.strokeStyle = color; g.globalAlpha = 0.55; g.lineWidth = 1.5; g.setLineDash([4, 5]);
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx, oy); g.moveTo(sx, sy); g.lineTo(ox, sy); g.stroke();
    g.setLineDash([]); g.globalAlpha = 1;
    g.restore();
    if (sy > P.y - 10 && sy < P.y + P.h + 10) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
        g.strokeStyle = color; g.globalAlpha = hot ? 0.9 : 0.25 + 0.3 * pulse; g.lineWidth = 2;
        g.beginPath(); g.arc(sx, sy, 13 + pulse * 3, 0, 6.283); g.stroke(); g.globalAlpha = 1;
        g.fillStyle = "rgba(15,23,42,.2)"; g.beginPath(); g.arc(sx + 1, sy + 2, 9, 0, 6.283); g.fill();
        g.fillStyle = "#fff"; g.beginPath(); g.arc(sx, sy, 9, 0, 6.283); g.fill();
        g.fillStyle = color; g.beginPath(); g.arc(sx, sy, 6.5, 0, 6.283); g.fill();
    }
    const ty = clamp(sy, P.y + 40, P.y + P.h - 20);
    tag(g, `(${N(x)}; ${N(y)})`, sx, ty - 30, {bg: color, color: "#fff", line: null, size: 13, sub: k != null && Number.isFinite(k) ? `meyl k = ${N(k)}` : ""});
}

/** [a; b] parçasında əyri ilə Ox arasındakı sahə (müsbət — funksiyanın rəngi, mənfi — qırmızı) + sərhəd dəstəkləri. */
export function area(g, v, th, N, fn, scope, a, b, color, value, hot) {
    const lo = Math.min(a, b), hi = Math.max(a, b), oy = v.sy(0);
    const n = clamp(Math.round((hi - lo) * v.ux / 2), 8, 600);
    g.save();
    for (const part of [0, 1]) {
        g.save();
        g.beginPath();
        if (part === 0) g.rect(P.x, P.y, P.w, Math.max(0, oy - P.y)); else g.rect(P.x, oy, P.w, Math.max(0, P.y + P.h - oy));
        g.clip();
        g.beginPath(); g.moveTo(v.sx(lo), oy);
        for (let i = 0; i <= n; i++) { const x = lo + (hi - lo) * i / n, y = fn(x, scope); g.lineTo(v.sx(x), Number.isFinite(y) ? clamp(v.sy(y), P.y - 50, P.y + P.h + 50) : oy); }
        g.lineTo(v.sx(hi), oy); g.closePath();
        g.fillStyle = part === 0 ? color : NEG; g.globalAlpha = 0.24; g.fill();
        g.restore();
    }
    g.restore();
    const hy = clamp(oy, P.y + 26, P.y + P.h - 26);
    for (const [which, x] of [["a", a], ["b", b]]) {
        const sx = v.sx(x), on = hot === which;
        g.strokeStyle = th.ink; g.globalAlpha = on ? 0.9 : 0.55; g.lineWidth = on ? 2.5 : 1.8; g.setLineDash([6, 5]);
        g.beginPath(); g.moveTo(sx, P.y); g.lineTo(sx, P.y + P.h); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        g.fillStyle = th.ink; g.beginPath(); g.roundRect(sx - 11, hy - 15, 22, 30, 8); g.fill();
        g.strokeStyle = th.paper; g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx - 3, hy - 6); g.lineTo(sx - 3, hy + 6); g.moveTo(sx + 3, hy - 6); g.lineTo(sx + 3, hy + 6); g.stroke();
        tag(g, `${which} = ${N(x)}`, sx, hy + 30, {bg: th.card, color: th.ink, line: th.line, size: 11});
    }
    const mid = v.sx((lo + hi) / 2);
    tag(g, Number.isFinite(value) ? `∫ f(x) dx = ${N(value, 3)}` : "∫ — parçada təyin olunmayan nöqtə var", mid, P.y + 78, {bg: th.card, color: th.ink, line: th.line, size: 14, sub: "işarəli sahə: Ox-dan aşağı hissə mənfi sayılır"});
}

// ── səhnədəki düymələr (+ / − / 1:1) ─────────────────────────────────────
export const BUTTONS = [{id: "in", label: "+", title: "Böyüt"}, {id: "out", label: "−", title: "Kiçilt"}, {id: "home", label: "1:1", title: "Standart pəncərə"}]
    .map((b, i) => ({...b, x: P.x + P.w - 50 - (2 - i) * 44, y: P.y + 12, w: 38, h: 38}));
export const buttonAt = p => BUTTONS.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) || null;

export function buttons(g, th, hotId) {
    for (const b of BUTTONS) {
        const on = b.id === hotId;
        g.fillStyle = "rgba(15,23,42,.14)"; g.beginPath(); g.roundRect(b.x + 1, b.y + 2, b.w, b.h, 10); g.fill();
        g.fillStyle = on ? "#2563eb" : th.card; g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 10); g.fill();
        g.strokeStyle = on ? "#1d4ed8" : th.line; g.lineWidth = 1; g.stroke();
        g.fillStyle = on ? "#fff" : th.ink; g.textAlign = "center"; g.textBaseline = "middle";
        g.font = font(b.label.length > 1 ? 13 : 20, 800); g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    }
    g.textBaseline = "alphabetic";
}

/** Göstəricinin koordinatları (sağ aşağı künc — sol aşağıda qabığın bildirişləri çıxır). */
export function coords(g, th, text) {
    g.font = font(12, 650);
    const w = g.measureText(text).width + 16, x = P.x + P.w - w - 10;
    g.fillStyle = th.card; g.beginPath(); g.roundRect(x, P.y + P.h - 34, w, 24, 7); g.fill();
    g.strokeStyle = th.line; g.lineWidth = 1; g.stroke();
    g.fillStyle = th.text; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(text, x + 8, P.y + P.h - 21.5);
    g.textBaseline = "alphabetic";
}
