// Riyaziyyat · Xətti funksiya — lövhə, koordinat müstəvisi, xətt/nöqtə/üçbucaq çəkilişi və
// ədəd formatlama köməkçiləri (linear.js bunları işlədir). Dünya koordinatı: y yuxarı.
export const PLANE = {x: 30, y: 28, w: 840, h: 650};
export const SIDE_X = 892;                      // lövhənin sağ sütunu (kartlar)
export const COLORS = {l1: "#2563eb", l2: "#ea580c", dx: "#16a34a", dy: "#9333ea", ok: "#16a34a", bad: "#dc2626", ink: "#0f172a"};
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const font = (s, w = 600) => `${w} ${s}px ${FONT}`;

// ── ədədlər ─────────────────────────────────────────────────────────────
export function fmtN(v, d = 2) {
    if (!Number.isFinite(v)) return "—";
    const r = Math.round(v * 10 ** d) / 10 ** d;
    const s = (Object.is(r, -0) ? 0 : r).toString().replace(".", ",");
    return s.startsWith("-") ? "−" + s.slice(1) : s;
}
/** Kəsr yaxınlaşması: |v − p/q| < 1e-6, q ≤ 12 → {p, q}; yoxsa null. */
export function frac(v) {
    if (!Number.isFinite(v)) return null;
    for (let q = 1; q <= 12; q++) {
        const p = Math.round(v * q);
        if (Math.abs(v - p / q) < 1e-6) { const g = gcd(Math.abs(p), q); return {p: p / g, q: q / g}; }
    }
    return null;
}
export function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a || 1; }
const isDec1 = v => Math.abs(v * 10 - Math.round(v * 10)) < 1e-6;
/** Əmsalı oxunaqlı yaz: tam → «2», bir onluq → «0,5», kəsr → «2/3», qalan → «0,67». */
export function numText(v) {
    if (Math.abs(v - Math.round(v)) < 1e-6 || isDec1(v)) return fmtN(v, 1);
    const f = frac(v);
    if (f) return (f.p < 0 ? "−" : "") + `${Math.abs(f.p)}/${f.q}`;
    return fmtN(v, 2);
}
export function fracText(v) {
    const f = frac(v);
    if (!f || f.q === 1 || isDec1(v)) return fmtN(v, 3);
    return `${f.p < 0 ? "−" : ""}${Math.abs(f.p)}/${f.q} ≈ ${fmtN(v, 3)}`;
}
/** «y = −2x + 3» şəklində tənlik. */
export function eqText(k, b, {y = "y", x = "x"} = {}) {
    let s = `${y} = `;
    const kz = Math.abs(k) < 1e-9, bz = Math.abs(b) < 1e-9;
    if (kz) return s + fmtN(b, 2);
    const kt = numText(Math.abs(k));
    const kPart = kt === "1" ? x : (kt.includes("/") ? `(${kt})${x}` : `${kt}${x}`);
    s += (k < 0 ? "−" : "") + kPart;
    if (!bz) s += (b < 0 ? " − " : " + ") + numText(Math.abs(b));
    return s;
}
export function niceStep(raw) {
    const p = 10 ** Math.floor(Math.log10(raw));
    const m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

// ── görünüş (dünya ↔ ekran) ─────────────────────────────────────────────
export function makeView({R = 10, real = null}) {
    const P = PLANE;
    let ux, uy, sx0, sy0;
    if (real) {
        ux = P.w / (real.xmax * 1.12); uy = P.h / (real.ymax * 1.14);
        sx0 = P.x + real.xmax * 0.07 * ux; sy0 = P.y + P.h - real.ymax * 0.08 * uy;
    } else {
        ux = uy = P.h / (2 * R); sx0 = P.x + P.w / 2; sy0 = P.y + P.h / 2;
    }
    const v = {
        ux, uy, sx0, sy0, real,
        toS: (x, y) => ({x: sx0 + x * ux, y: sy0 - y * uy}),
        toW: (sx, sy) => ({x: (sx - sx0) / ux, y: (sy0 - sy) / uy}),
    };
    v.xmin = (P.x - sx0) / ux; v.xmax = (P.x + P.w - sx0) / ux;
    v.ymin = (sy0 - P.y - P.h) / uy; v.ymax = (sy0 - P.y) / uy;
    v.stepX = real ? niceStep(real.xmax / 10) : (R <= 12 ? 1 : R <= 24 ? 2 : niceStep(R / 10));   // R > 20: yazılan funksiya üçün avtomiqyas
    v.stepY = real ? niceStep(real.ymax / 9) : v.stepX;
    v.snapX = real ? v.stepX / 2 : (R <= 6 ? 0.5 : 1);
    v.snapY = real ? v.stepY / 2 : v.snapX;
    return v;
}
export const inPlane = p => p.x >= PLANE.x && p.x <= PLANE.x + PLANE.w && p.y >= PLANE.y && p.y <= PLANE.y + PLANE.h;

// ── fon: sinif divarı + ağ lövhə ─────────────────────────────────────────
export function background(g, W, H) {
    const wall = g.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, "#dfe7ee"); wall.addColorStop(1, "#cdd7e0");
    g.fillStyle = wall; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(15,23,42,.18)"; rr(g, 12, 14, W - 24, H - 22, 14); g.fill();
    const frame = g.createLinearGradient(0, 8, 0, H);
    frame.addColorStop(0, "#eef2f6"); frame.addColorStop(0.5, "#b9c3cd"); frame.addColorStop(1, "#8d98a4");
    g.fillStyle = frame; rr(g, 8, 8, W - 16, H - 26, 12); g.fill();
    const board = g.createLinearGradient(0, 16, W, H);
    board.addColorStop(0, "#ffffff"); board.addColorStop(0.6, "#f8fafc"); board.addColorStop(1, "#eef2f7");
    g.fillStyle = board; rr(g, 16, 16, W - 32, H - 42, 8); g.fill();
    // parıltı zolağı
    const gl = g.createLinearGradient(0, 0, W, H * 0.6);
    gl.addColorStop(0, "rgba(255,255,255,0)"); gl.addColorStop(0.45, "rgba(255,255,255,.55)"); gl.addColorStop(0.55, "rgba(255,255,255,0)");
    g.fillStyle = gl; rr(g, 16, 16, W - 32, H - 42, 8); g.fill();
    // marker rəfi
    g.fillStyle = "#9aa5b1"; rr(g, 260, H - 22, 680, 14, 5); g.fill();
    g.fillStyle = "#7b8794"; g.fillRect(266, H - 12, 668, 4);
    [["#2563eb", 330], ["#ea580c", 400], ["#16a34a", 470], ["#0f172a", 840]].forEach(([c, x]) => {
        g.fillStyle = "#f1f5f9"; rr(g, x, H - 30, 56, 10, 5); g.fill();
        g.fillStyle = c; rr(g, x + 40, H - 30, 18, 10, 4); g.fill();
    });
    g.fillStyle = "#f8fafc"; rr(g, 740, H - 34, 70, 16, 4); g.fill();   // silgi
    g.fillStyle = "#475569"; rr(g, 740, H - 22, 70, 6, 3); g.fill();
}

// ── tor və oxlar ─────────────────────────────────────────────────────────
export function grid(g, v, {xLabel = "x", yLabel = "y"} = {}) {
    const P = PLANE;
    g.save();
    g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip();
    g.fillStyle = "rgba(239,246,255,.55)"; g.fillRect(P.x, P.y, P.w, P.h);
    g.lineWidth = 1;
    const minor = (step, along) => {
        const sub = step / (v.real ? 2 : (v.ux > 40 ? 2 : 1));
        if (sub === step) return;
        g.strokeStyle = "rgba(148,163,184,.16)";
        if (along === "x") for (let x = Math.ceil(v.xmin / sub) * sub; x <= v.xmax; x += sub) { const s = v.toS(x, 0).x; line(g, s, P.y, s, P.y + P.h); }
        else for (let y = Math.ceil(v.ymin / sub) * sub; y <= v.ymax; y += sub) { const s = v.toS(0, y).y; line(g, P.x, s, P.x + P.w, s); }
    };
    minor(v.stepX, "x"); minor(v.stepY, "y");
    g.strokeStyle = "rgba(100,116,139,.26)";
    for (let x = Math.ceil(v.xmin / v.stepX) * v.stepX; x <= v.xmax; x += v.stepX) { const s = v.toS(x, 0).x; line(g, s, P.y, s, P.y + P.h); }
    for (let y = Math.ceil(v.ymin / v.stepY) * v.stepY; y <= v.ymax; y += v.stepY) { const s = v.toS(0, y).y; line(g, P.x, s, P.x + P.w, s); }
    const o = v.toS(0, 0);
    g.strokeStyle = COLORS.ink; g.fillStyle = COLORS.ink; g.lineWidth = 2;
    line(g, P.x, o.y, P.x + P.w - 4, o.y); line(g, o.x, P.y + P.h, o.x, P.y + 4);
    tri(g, P.x + P.w - 2, o.y, 0); tri(g, o.x, P.y + 2, -Math.PI / 2);
    g.font = font(12, 600); g.fillStyle = "#334155";
    const dense = !v.real && v.stepX <= 2 && v.ux < 22;
    const lx = v.stepX * (dense ? 2 : 1);
    g.textAlign = "center"; g.textBaseline = "top";
    for (let x = Math.ceil(v.xmin / lx) * lx; x <= v.xmax - lx * 0.5; x += lx) {
        if (Math.abs(x) < 1e-9) continue;
        const s = v.toS(x, 0); line(g, s.x, o.y - 4, s.x, o.y + 4);
        g.fillText(fmtN(x, 2), s.x, Math.min(o.y + 6, P.y + P.h - 16));
    }
    g.textAlign = "right"; g.textBaseline = "middle";
    const ly = v.stepY * (dense ? 2 : 1);
    for (let y = Math.ceil(v.ymin / ly) * ly; y <= v.ymax - ly * 0.4; y += ly) {
        if (Math.abs(y) < 1e-9) continue;
        const s = v.toS(0, y); line(g, o.x - 4, s.y, o.x + 4, s.y);
        g.fillText(fmtN(y, 2), Math.max(o.x - 7, P.x + 26), s.y);
    }
    g.textAlign = "right"; g.textBaseline = "top"; g.fillText("0", o.x - 6, o.y + 5);
    g.font = font(15, 800); g.fillStyle = COLORS.ink;
    g.textAlign = "right"; g.textBaseline = "bottom"; g.fillText(xLabel, P.x + P.w - 8, o.y - 8);
    g.textAlign = "left"; g.textBaseline = "top"; g.fillText(yLabel, o.x + 10, P.y + 6);
    g.restore();
    g.textBaseline = "alphabetic";
    g.strokeStyle = "rgba(15,23,42,.18)"; g.lineWidth = 1; g.strokeRect(P.x + 0.5, P.y + 0.5, P.w - 1, P.h - 1);
}
function line(g, x1, y1, x2, y2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
function tri(g, x, y, a) {
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-12, -6); g.lineTo(-12, 6); g.closePath(); g.fill(); g.restore();
}
export function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

// ── xətt, nöqtə, üçbucaq, dəstək ─────────────────────────────────────────
export function drawLine(g, v, k, b, {color, width = 4, dash = null, alpha = 1, glow = false}) {
    const P = PLANE;
    g.save(); g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip();
    const a = v.toS(v.xmin - 1, k * (v.xmin - 1) + b), c = v.toS(v.xmax + 1, k * (v.xmax + 1) + b);
    g.globalAlpha = alpha; g.lineCap = "round";
    if (glow) { g.strokeStyle = color; g.globalAlpha = 0.16 * alpha; g.lineWidth = width + 10; line(g, a.x, a.y, c.x, c.y); g.globalAlpha = alpha; }
    g.strokeStyle = color; g.lineWidth = width; if (dash) g.setLineDash(dash);
    line(g, a.x, a.y, c.x, c.y);
    g.restore();
}
/** Xəttin müstəvi daxilində sağ tərəfə yaxın nöqtəsi (etiket üçün). */
export function labelSpot(v, k, b, prefer = 0.82) {
    const P = PLANE;
    for (let f = prefer; f > 0.05; f -= 0.03) {
        const sx = P.x + P.w * f, w = v.toW(sx, 0);
        const s = v.toS(w.x, k * w.x + b);
        if (s.y > P.y + 40 && s.y < P.y + P.h - 30) return s;
    }
    return null;
}
export function drawPoint(g, s, color, {label, hover, active, state, r = 9, left = false}) {
    g.save();
    if (hover || active) { g.strokeStyle = color; g.globalAlpha = 0.35; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.arc(s.x, s.y, r + 9, 0, 6.283); g.stroke(); }
    g.restore();
    g.fillStyle = "rgba(15,23,42,.18)"; g.beginPath(); g.arc(s.x + 1.5, s.y + 2.5, r + 1, 0, 6.283); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(s.x, s.y, r + 2.5, 0, 6.283); g.fill();
    const fill = state === "ok" ? COLORS.ok : state === "bad" ? COLORS.bad : color;
    const gr = g.createRadialGradient(s.x - r * 0.4, s.y - r * 0.4, 1, s.x, s.y, r);
    gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.3, fill); gr.addColorStop(1, fill);
    g.fillStyle = gr; g.beginPath(); g.arc(s.x, s.y, r, 0, 6.283); g.fill();
    if (label) tag(g, label, s.x + (left ? -14 : 14), s.y - 18, {color: fill, align: left ? "right" : "left", size: 12});
}
export function drawHandle(g, s, color, hover) {
    g.save();
    g.fillStyle = "#fff"; g.strokeStyle = color; g.lineWidth = hover ? 3 : 2;
    g.beginPath(); g.arc(s.x, s.y, 13, 0, 6.283); g.fill(); g.stroke();
    g.beginPath(); g.arc(s.x, s.y, 6.5, -2.6, 1.4); g.stroke();
    const ex = s.x + Math.cos(1.4) * 6.5, ey = s.y + Math.sin(1.4) * 6.5;
    g.fillStyle = color; g.beginPath(); g.moveTo(ex + 4, ey - 1); g.lineTo(ex - 3, ey + 4); g.lineTo(ex - 2, ey - 4); g.closePath(); g.fill();
    g.restore();
}
export function drawTriangle(g, v, k, b, x0, run, hover) {
    const p1 = v.toS(x0, k * x0 + b), p2 = v.toS(x0 + run, k * x0 + b), p3 = v.toS(x0 + run, k * (x0 + run) + b);
    g.save();
    g.fillStyle = hover ? "rgba(147,51,234,.14)" : "rgba(147,51,234,.08)";
    g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.lineTo(p3.x, p3.y); g.closePath(); g.fill();
    g.lineWidth = 3; g.lineCap = "round";
    g.strokeStyle = COLORS.dx; line(g, p1.x, p1.y, p2.x, p2.y);
    g.strokeStyle = COLORS.dy; line(g, p2.x, p2.y, p3.x, p3.y);
    const sgn = p3.y < p2.y ? -1 : 1;
    g.strokeStyle = "rgba(15,23,42,.45)"; g.lineWidth = 1.2;
    if (Math.abs(p3.y - p2.y) > 14) { g.strokeRect(p2.x - 10, sgn < 0 ? p2.y - 10 : p2.y, 10, 10); }
    tag(g, `Δx = ${fmtN(run)}`, (p1.x + p2.x) / 2, p2.y + (sgn < 0 ? 16 : -16), {color: COLORS.dx, size: 12});
    if (Math.abs(p3.y - p2.y) > 2) tag(g, `Δy = ${fmtN(k * run)}`, p2.x + 8, (p2.y + p3.y) / 2, {color: COLORS.dy, size: 12, align: "left"});
    g.restore();
    return [p1, p2, p3];
}
export function tag(g, text, x, y, {bg = "rgba(255,255,255,.94)", color = COLORS.ink, size = 13, align = "center", weight = 750} = {}) {
    g.font = font(size, weight);
    const w = g.measureText(text).width + 14, h = size + 9;
    const left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    g.fillStyle = bg; rr(g, left, y - h / 2, w, h, h / 2); g.fill();
    g.strokeStyle = "rgba(15,23,42,.12)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, left + w / 2, y + 1);
    g.textBaseline = "alphabetic";
    return {x: left, y: y - h / 2, w, h};
}
/** Lövhəyə yapışdırılmış kart (maqnitli). */
export function card(g, x, y, w, h, title, accent = "#2563eb") {
    g.fillStyle = "rgba(15,23,42,.10)"; rr(g, x + 2, y + 4, w, h, 12); g.fill();
    g.fillStyle = "#ffffff"; rr(g, x, y, w, h, 12); g.fill();
    g.strokeStyle = "rgba(15,23,42,.10)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = accent; rr(g, x, y, 5, h, 3); g.fill();
    const mg = g.createRadialGradient(x + w / 2 - 2, y - 2, 1, x + w / 2, y, 8);
    mg.addColorStop(0, "#fca5a5"); mg.addColorStop(1, "#b91c1c");
    g.fillStyle = mg; g.beginPath(); g.arc(x + w / 2, y + 1, 7, 0, 6.283); g.fill();
    if (title) { g.font = font(11, 800); g.fillStyle = "#64748b"; g.textAlign = "left"; g.fillText(title.toUpperCase(), x + 16, y + 24); }
}
export function text(g, s, x, y, {size = 14, weight = 650, color = COLORS.ink, align = "left"} = {}) {
    g.font = font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y);
}
export function zoomButton(g, x, y, label, hover) {
    g.fillStyle = hover ? "#e0ecff" : "#ffffff"; rr(g, x, y, 38, 38, 10); g.fill();
    g.strokeStyle = "rgba(15,23,42,.18)"; g.lineWidth = 1; g.stroke();
    g.font = font(label.length > 1 ? 13 : 20, 800); g.fillStyle = "#1e293b"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(label, x + 19, y + 20); g.textBaseline = "alphabetic";
}

// ── real həyat işarələri ─────────────────────────────────────────────────
export function drawIcon(g, kind, x, y, hover) {
    g.save(); g.translate(x, y);
    if (hover) { g.strokeStyle = "rgba(37,99,235,.5)"; g.setLineDash([4, 4]); g.lineWidth = 2; g.beginPath(); g.arc(0, -16, 30, 0, 6.283); g.stroke(); g.setLineDash([]); }
    if (kind === "car") {
        g.fillStyle = "rgba(15,23,42,.2)"; g.beginPath(); g.ellipse(0, 2, 30, 5, 0, 0, 6.283); g.fill();
        g.fillStyle = "#facc15"; rr(g, -30, -22, 60, 16, 6); g.fill();
        g.beginPath(); g.moveTo(-17, -22); g.lineTo(-10, -34); g.lineTo(12, -34); g.lineTo(20, -22); g.closePath(); g.fill();
        g.fillStyle = "#bfdbfe"; g.beginPath(); g.moveTo(-13, -23); g.lineTo(-8, -31); g.lineTo(-1, -31); g.lineTo(-1, -23); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(2, -23); g.lineTo(2, -31); g.lineTo(10, -31); g.lineTo(16, -23); g.closePath(); g.fill();
        g.fillStyle = "#0f172a"; rr(g, -7, -40, 14, 6, 2); g.fill();
        g.fillStyle = "#fde047"; g.font = font(5, 900); g.textAlign = "center"; g.fillText("TAXI", 0, -35.5);
        for (const wx of [-17, 17]) { g.fillStyle = "#1f2937"; g.beginPath(); g.arc(wx, -6, 7, 0, 6.283); g.fill(); g.fillStyle = "#cbd5e1"; g.beginPath(); g.arc(wx, -6, 3, 0, 6.283); g.fill(); }
    } else if (kind === "phone") {
        g.fillStyle = "rgba(15,23,42,.2)"; g.beginPath(); g.ellipse(0, 2, 16, 4, 0, 0, 6.283); g.fill();
        g.fillStyle = "#1e293b"; rr(g, -13, -46, 26, 46, 6); g.fill();
        const sc = g.createLinearGradient(0, -42, 0, -6); sc.addColorStop(0, "#38bdf8"); sc.addColorStop(1, "#6366f1");
        g.fillStyle = sc; rr(g, -10, -42, 20, 36, 3); g.fill();
        g.strokeStyle = "#fff"; g.lineWidth = 2;
        [6, 10, 14].forEach((r, i) => { g.globalAlpha = 1 - i * 0.2; g.beginPath(); g.arc(0, -16, r, -2.4, -0.74); g.stroke(); });
    } else {
        g.fillStyle = "rgba(15,23,42,.2)"; g.beginPath(); g.ellipse(0, 2, 18, 4, 0, 0, 6.283); g.fill();
        g.fillStyle = "#94a3b8"; rr(g, -16, -6, 32, 7, 3); g.fill();
        const wax = g.createLinearGradient(-8, 0, 8, 0); wax.addColorStop(0, "#fde68a"); wax.addColorStop(0.5, "#fffbeb"); wax.addColorStop(1, "#fcd34d");
        g.fillStyle = wax; rr(g, -8, -40, 16, 35, 3); g.fill();
        g.strokeStyle = "#1f2937"; g.lineWidth = 1.5; line(g, 0, -40, 0, -45);
        const fl = g.createRadialGradient(0, -50, 1, 0, -50, 9); fl.addColorStop(0, "#fff7ed"); fl.addColorStop(0.5, "#fb923c"); fl.addColorStop(1, "rgba(251,146,60,0)");
        g.fillStyle = fl; g.beginPath(); g.ellipse(0, -51, 5, 9, 0, 0, 6.283); g.fill();
    }
    g.restore();
}
export function drawWallet(g, x, y, hover) {
    g.save(); g.translate(x, y);
    if (hover) { g.strokeStyle = "rgba(37,99,235,.5)"; g.setLineDash([4, 4]); g.lineWidth = 2; g.beginPath(); g.arc(-4, 0, 26, 0, 6.283); g.stroke(); g.setLineDash([]); }
    g.fillStyle = "#7c2d12"; rr(g, -26, -15, 40, 30, 6); g.fill();
    g.fillStyle = "#9a3412"; rr(g, -26, -15, 40, 12, 6); g.fill();
    g.fillStyle = "#fbbf24"; g.beginPath(); g.arc(8, 2, 6, 0, 6.283); g.fill();
    g.fillStyle = "#0f172a"; g.beginPath(); g.moveTo(14, 0); g.lineTo(22, -6); g.lineTo(22, 6); g.closePath(); g.fill();
    g.restore();
}
export function drawPin(g, x, y, hover) {
    g.save(); g.translate(x, y);
    if (hover) { g.strokeStyle = "rgba(37,99,235,.5)"; g.setLineDash([4, 4]); g.lineWidth = 2; g.beginPath(); g.arc(-4, 0, 24, 0, 6.283); g.stroke(); g.setLineDash([]); }
    g.fillStyle = "#b45309"; rr(g, -22, -12, 26, 24, 6); g.fill();
    g.beginPath(); g.moveTo(4, -9); g.lineTo(20, 0); g.lineTo(4, 9); g.closePath(); g.fill();
    g.fillStyle = "#fff"; g.font = font(13, 900); g.textAlign = "center"; g.fillText("y", -9, 5);
    g.restore();
}
