// Riyaziyyat · Funksiya qrafikləri — görünüş: dünya ↔ ekran çevirməsi (x və y miqyası ayrı ola
// bilər), sürüşdürmə / böyütmə, «1-2-5» addımlı tor, oxlar və ədəd yazılışı. Dünya koordinatı: y yuxarı.
export const PLANE = {x: 14, y: 14, w: 1172, h: 692};
export const PALETTE = ["#2563eb", "#ea580c", "#16a34a", "#9333ea", "#e11d48"];
export const THEMES = {
    light: {
        dark: false, wall: "#cfd9e3", paper: "#ffffff", minor: "rgba(100,116,139,.12)", major: "rgba(100,116,139,.30)",
        axis: "#0f172a", text: "#334155", halo: "rgba(255,255,255,.92)", card: "rgba(255,255,255,.95)", line: "rgba(15,23,42,.16)", ink: "#0f172a", soft: "#64748b",
    },
    dark: {
        dark: true, wall: "#020617", paper: "#0b1324", minor: "rgba(148,163,184,.07)", major: "rgba(148,163,184,.20)",
        axis: "#e2e8f0", text: "#cbd5e1", halo: "rgba(11,19,36,.9)", card: "rgba(15,23,42,.94)", line: "rgba(226,232,240,.22)", ink: "#f1f5f9", soft: "#94a3b8",
    },
};
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const font = (s, w = 600) => `${w} ${s}px ${FONT}`;
export const inPlane = p => p.x >= PLANE.x && p.x <= PLANE.x + PLANE.w && p.y >= PLANE.y && p.y <= PLANE.y + PLANE.h;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MIN_U = 0.5, MAX_U = 40000, MAX_C = 1e5;
export const HOME = {cx: 0, cy: 0, ux: PLANE.w / 20, uy: PLANE.w / 20};   // x ∈ [−10; 10], bərabər miqyas

/** 1-2-5 sırasından «gözəl» addım (raw-dan kiçik olmayan). */
export function niceStep(raw) {
    const p = 10 ** Math.floor(Math.log10(raw));
    const m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
const digitsFor = step => clamp(-Math.floor(Math.log10(step) + 1e-9), 0, 3);

/** kit.fmt üzərində: yuvarlaqlaşdır, artıq sıfırları at, mənfi üçün «−», onluq vergül. */
export function makeFmt(fmt) {
    return (v, d = 2) => {
        if (!Number.isFinite(v)) return "—";
        const p = 10 ** Math.min(d, 3);
        let r = Math.round(v * p) / p;
        if (Object.is(r, -0)) r = 0;
        if (Math.abs(r) >= 1e7) return r.toExponential(2).replace(".", ",").replace("-", "−").replace("e+", "·10^");
        return fmt(r).replace("-", "−");
    };
}

export function createView() {
    const P = PLANE, v = {...HOME};
    const limit = () => {
        v.ux = clamp(v.ux, MIN_U, MAX_U); v.uy = clamp(v.uy, MIN_U, MAX_U);
        v.cx = clamp(v.cx, -MAX_C, MAX_C); v.cy = clamp(v.cy, -MAX_C, MAX_C);
    };
    Object.defineProperties(v, {
        xmin: {get: () => v.cx - P.w / 2 / v.ux}, xmax: {get: () => v.cx + P.w / 2 / v.ux},
        ymin: {get: () => v.cy - P.h / 2 / v.uy}, ymax: {get: () => v.cy + P.h / 2 / v.uy},
    });
    v.sx = x => P.x + P.w / 2 + (x - v.cx) * v.ux;
    v.sy = y => P.y + P.h / 2 - (y - v.cy) * v.uy;
    v.wx = s => v.cx + (s - P.x - P.w / 2) / v.ux;
    v.wy = s => v.cy - (s - P.y - P.h / 2) / v.uy;
    v.key = () => `${v.cx},${v.cy},${v.ux},${v.uy}`;
    /** (px, py) ekran nöqtəsinin altındakı dünya nöqtəsi yerində qalır. */
    v.zoomAt = (px, py, kx, ky = kx) => {
        const wx = v.wx(px), wy = v.wy(py);
        v.ux = clamp(v.ux * kx, MIN_U, MAX_U); v.uy = clamp(v.uy * ky, MIN_U, MAX_U);
        v.cx = wx - (px - P.x - P.w / 2) / v.ux; v.cy = wy + (py - P.y - P.h / 2) / v.uy;
        limit();
    };
    v.pan = (dx, dy) => { v.cx -= dx / v.ux; v.cy += dy / v.uy; limit(); };
    v.windowTo = (xmin, xmax, ymin, ymax) => ({cx: (xmin + xmax) / 2, cy: (ymin + ymax) / 2, ux: P.w / (xmax - xmin), uy: P.h / (ymax - ymin)});
    v.state = () => ({cx: v.cx, cy: v.cy, ux: v.ux, uy: v.uy});
    v.load = s => {
        if (!s || ![s.cx, s.cy, s.ux, s.uy].every(Number.isFinite) || s.ux <= 0 || s.uy <= 0) return;
        Object.assign(v, {cx: s.cx, cy: s.cy, ux: s.ux, uy: s.uy}); limit();
    };
    v.snap = () => niceStep(7 / v.ux) ;          // sürükləmə üçün x addımı (≈ 7 piksel)
    return v;
}

// ── lövhə fonu (çərçivə + kağız) ─────────────────────────────────────────
export function drawBoard(g, W, H, th) {
    g.fillStyle = th.wall; g.fillRect(0, 0, W, H);
    const frame = g.createLinearGradient(0, 0, 0, H);
    if (th.dark) { frame.addColorStop(0, "#334155"); frame.addColorStop(1, "#0f172a"); }
    else { frame.addColorStop(0, "#f1f5f9"); frame.addColorStop(0.5, "#b6c2ce"); frame.addColorStop(1, "#8b98a6"); }
    g.fillStyle = frame; g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 14); g.fill();
    g.fillStyle = th.paper; g.beginPath(); g.roundRect(PLANE.x - 2, PLANE.y - 2, PLANE.w + 4, PLANE.h + 4, 8); g.fill();
}

function line(g, x1, y1, x2, y2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
function haloText(g, text, x, y, th) {
    g.lineWidth = 4; g.strokeStyle = th.halo; g.lineJoin = "round";
    g.strokeText(text, x, y); g.fillText(text, x, y);
}

/** Tor, oxlar, bölgü yazıları. Ox pəncərədən kənardadırsa yazılar kənara «yapışır». */
export function drawGrid(g, v, th, N) {
    const P = PLANE, x0 = P.x, x1 = P.x + P.w, y0 = P.y, y1 = P.y + P.h;
    const stepX = niceStep(56 / v.ux), stepY = niceStep(56 / v.uy);
    const sub = (step, u) => { const m = Math.round(step / 10 ** Math.floor(Math.log10(step) + 1e-9)), px = step * u; return m === 2 ? (px >= 60 ? 4 : 2) : px >= 75 ? 5 : m === 5 ? 5 : 2; };
    g.save();
    g.beginPath(); g.rect(x0, y0, P.w, P.h); g.clip();
    g.lineWidth = 1;
    const vertical = (step, color) => {
        g.strokeStyle = color; g.beginPath();
        for (let i = Math.ceil(v.xmin / step); i * step <= v.xmax; i++) { const s = Math.round(v.sx(i * step)) + 0.5; g.moveTo(s, y0); g.lineTo(s, y1); }
        g.stroke();
    };
    const horizontal = (step, color) => {
        g.strokeStyle = color; g.beginPath();
        for (let i = Math.ceil(v.ymin / step); i * step <= v.ymax; i++) { const s = Math.round(v.sy(i * step)) + 0.5; g.moveTo(x0, s); g.lineTo(x1, s); }
        g.stroke();
    };
    vertical(stepX / sub(stepX, v.ux), th.minor); horizontal(stepY / sub(stepY, v.uy), th.minor);
    vertical(stepX, th.major); horizontal(stepY, th.major);
    // oxlar
    const ox = v.sx(0), oy = v.sy(0);
    const axisX = oy >= y0 && oy <= y1, axisY = ox >= x0 && ox <= x1;
    g.strokeStyle = th.axis; g.fillStyle = th.axis; g.lineWidth = 2;
    if (axisX) {
        line(g, x0, oy, x1 - 6, oy);
        g.beginPath(); g.moveTo(x1 - 1, oy); g.lineTo(x1 - 13, oy - 6); g.lineTo(x1 - 13, oy + 6); g.closePath(); g.fill();
    }
    if (axisY) {
        line(g, ox, y1, ox, y0 + 6);
        g.beginPath(); g.moveTo(ox, y0 + 1); g.lineTo(ox - 6, y0 + 13); g.lineTo(ox + 6, y0 + 13); g.closePath(); g.fill();
    }
    // bölgü yazıları
    g.font = font(12, 650); g.fillStyle = th.text;
    const dx = digitsFor(stepX), dy = digitsFor(stepY);
    const ly = clamp(oy + 7, y0 + 6, y1 - 20);
    g.textAlign = "center"; g.textBaseline = "top";
    for (let i = Math.ceil(v.xmin / stepX); i * stepX <= v.xmax; i++) {
        if (i === 0) continue;
        const s = v.sx(i * stepX);
        if (s < x0 + 22 || s > x1 - 30) continue;
        if (axisX) { g.strokeStyle = th.axis; g.lineWidth = 1.5; line(g, s, oy - 4, s, oy + 4); }
        haloText(g, N(i * stepX, dx), s, ly, th);
    }
    const left = ox < x0 + 44, lx = left ? x0 + 8 : Math.min(ox - 8, x1 - 8);
    g.textAlign = left ? "left" : "right"; g.textBaseline = "middle";
    for (let i = Math.ceil(v.ymin / stepY); i * stepY <= v.ymax; i++) {
        if (i === 0) continue;
        const s = v.sy(i * stepY);
        if (s < y0 + 26 || s > y1 - 14) continue;
        if (axisY) { g.strokeStyle = th.axis; g.lineWidth = 1.5; line(g, ox - 4, s, ox + 4, s); }
        haloText(g, N(i * stepY, dy), lx, s, th);
    }
    if (axisX && axisY) { g.textAlign = "right"; g.textBaseline = "top"; haloText(g, "0", ox - 7, oy + 6, th); }
    g.font = font(16, 800); g.fillStyle = th.axis;
    if (axisX) { g.textAlign = "right"; g.textBaseline = "bottom"; haloText(g, "x", x1 - 10, oy - 9, th); }
    if (axisY) { g.textAlign = "left"; g.textBaseline = "top"; haloText(g, "y", ox + 11, y0 + 6, th); }
    g.restore();
    g.textBaseline = "alphabetic";
    g.strokeStyle = th.line; g.lineWidth = 1; g.strokeRect(x0 + 0.5, y0 + 0.5, P.w - 1, P.h - 1);
}
