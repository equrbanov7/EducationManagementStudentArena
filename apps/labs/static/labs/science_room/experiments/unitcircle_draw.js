// Riyaziyyat · Vahid çevrə — lövhə fonu, vahid çevrə səhnəsi (bucaq qövsü, sin/cos/tg
// proyeksiyaları, istinad üçbucağı, rüb işarələri) və «açılmış» sin/cos qrafiki.
// Ekran ↔ dünya: çevrədə u = cos θ, v = sin θ; qrafikdə x = θ (rad), y = funksiya qiyməti.
import {COLORS as K, DEG, TAU, exact, fmtN, font, norm, piFrac, quadrant, radText, ROMAN, tanOf} from "./unitcircle_math.js";

export const C = {x: 240, y: 290, R: 160};
export const G = {x0: 560, kx: 93, y0: C.y, ky: C.R, top: 80, bottom: 500};   // qrafik: x = θ·kx
export const CLIP = {x: 24, y: 24, w: 510, h: 504};
export const BINS = 720;                                                     // izləmə: 0,5° addım

export const gx = th => G.x0 + th * G.kx;
export const gy = v => G.y0 - v * G.ky;
export const cpt = (th, r = 1) => ({x: C.x + Math.cos(th) * C.R * r, y: C.y - Math.sin(th) * C.R * r});

export function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
export function seg(g, x1, y1, x2, y2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
export function dot(g, x, y, r, fill, stroke = "#fff", lw = 2.5) {
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = fill; g.fill();
    if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; g.stroke(); }
}
/** Yumru etiket. align: "center" | "left" | "right". */
export function pill(g, text, x, y, {bg = "rgba(255,255,255,.94)", color = K.ink, size = 13, weight = 700, align = "center", border = "rgba(15,23,42,.12)"} = {}) {
    g.font = font(size, weight);
    const w = g.measureText(text).width + 14, h = size + 10;
    const left = align === "left" ? x : align === "right" ? x - w : x - w / 2;
    g.fillStyle = bg; rr(g, left, y - h / 2, w, h, h / 2); g.fill();
    if (border) { g.strokeStyle = border; g.lineWidth = 1; g.stroke(); }
    g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, left + w / 2, y + 1);
    g.textBaseline = "alphabetic";
    return w;
}
export function arrowHead(g, x, y, ang, size = 9, color = K.ink) {
    g.fillStyle = color; g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - Math.cos(ang - 0.42) * size, y - Math.sin(ang - 0.42) * size);
    g.lineTo(x - Math.cos(ang + 0.42) * size, y - Math.sin(ang + 0.42) * size);
    g.closePath(); g.fill();
}

// ── fon: divar + ağ lövhə + marker rəfi ─────────────────────────────────
export function board(g, W, H) {
    const wall = g.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, "#e2e8ef"); wall.addColorStop(1, "#cbd5df");
    g.fillStyle = wall; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(15,23,42,.16)"; rr(g, 12, 14, W - 24, H - 22, 14); g.fill();
    const frame = g.createLinearGradient(0, 8, 0, H);
    frame.addColorStop(0, "#f1f5f9"); frame.addColorStop(0.5, "#bcc6d0"); frame.addColorStop(1, "#8e99a5");
    g.fillStyle = frame; rr(g, 8, 8, W - 16, H - 26, 12); g.fill();
    const face = g.createLinearGradient(0, 16, W, H);
    face.addColorStop(0, "#ffffff"); face.addColorStop(0.65, "#f8fafc"); face.addColorStop(1, "#eef2f7");
    g.fillStyle = face; rr(g, 16, 16, W - 32, H - 42, 8); g.fill();
    const gl = g.createLinearGradient(0, 0, W, H * 0.7);
    gl.addColorStop(0, "rgba(255,255,255,0)"); gl.addColorStop(0.46, "rgba(255,255,255,.6)"); gl.addColorStop(0.56, "rgba(255,255,255,0)");
    g.fillStyle = gl; rr(g, 16, 16, W - 32, H - 42, 8); g.fill();
    g.fillStyle = "#9aa5b1"; rr(g, 300, H - 22, 600, 14, 5); g.fill();
    g.fillStyle = "#7b8794"; g.fillRect(306, H - 12, 588, 4);
    [[K.sin, 360], [K.cos, 430], [K.tan, 500], [K.angle, 570], [K.ink, 820]].forEach(([c, x]) => {
        g.fillStyle = "#f1f5f9"; rr(g, x, H - 30, 56, 10, 5); g.fill();
        g.fillStyle = c; rr(g, x + 40, H - 30, 18, 10, 4); g.fill();
    });
    g.fillStyle = "#f8fafc"; rr(g, 700, H - 34, 70, 16, 4); g.fill();
    g.fillStyle = "#475569"; rr(g, 700, H - 22, 70, 6, 3); g.fill();
}

/** Kart (lövhəyə yapışdırılmış kağız). */
export function card(g, x, y, w, h, title, accent = "#94a3b8") {
    g.fillStyle = "rgba(15,23,42,.10)"; rr(g, x + 2, y + 4, w, h, 12); g.fill();
    g.fillStyle = "#ffffff"; rr(g, x, y, w, h, 12); g.fill();
    g.strokeStyle = "rgba(15,23,42,.10)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = accent; rr(g, x, y + 12, 4, h - 24, 2); g.fill();
    if (title) { g.font = font(11, 800); g.fillStyle = "#64748b"; g.textAlign = "left"; g.fillText(title.toUpperCase(), x + 16, y + 21); }
}

// ── etiketlərin toqquşmasız yerləşdirilməsi ─────────────────────────────
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Hər etiket üçün namizəd mövqelərdən birincisini seçir ki, əvvəlkilərlə və kənarla toqquşmasın. */
function placeLabels(g, items, placed) {
    for (const it of items) {
        g.font = font(it.size, 700);
        const w = g.measureText(it.text).width + 14, h = it.size + 10;
        let best = null, bestHits = Infinity;
        for (const c of it.at) {
            const r = {x: c.align === "left" ? c.x : c.align === "right" ? c.x - w : c.x - w / 2, y: c.y - h / 2, w, h};
            const inside = r.x > CLIP.x + 2 && r.x + w < CLIP.x + CLIP.w - 2 && r.y > CLIP.y + 2 && r.y + h < CLIP.y + CLIP.h - 2;
            if (!inside) continue;
            const hits = placed.filter(o => overlap(o, r)).length;
            if (hits < bestHits) { best = r; bestHits = hits; }
            if (!hits) break;
        }
        if (!best) continue;
        placed.push(best);
        pill(g, it.text, best.x, best.y + h / 2, {...it.style, size: it.size, align: "left"});
    }
}
/** P nöqtəsi ətrafında ang istiqamətində (ekran bucağı) namizəd. */
function around(px, py, ang, r) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    return {x: px + dx * r, y: py + dy * r * 0.8, align: dx > 0.38 ? "left" : dx < -0.38 ? "right" : "center"};
}

// ── vahid çevrə ─────────────────────────────────────────────────────────
export function drawCircle(g, s) {
    const {theta: th, show, hover} = s;
    const P = cpt(th), cs = Math.cos(th), sn = Math.sin(th), q = quadrant(th);
    const F = {x: P.x, y: C.y}, deg = norm(th) / DEG;
    const placed = [{x: P.x - 15, y: P.y - 15, w: 30, h: 30}, {x: C.x - 10, y: C.y - 10, w: 20, h: 20}];
    g.save();
    g.beginPath(); g.rect(CLIP.x, CLIP.y, CLIP.w, CLIP.h); g.clip();
    // rüblər (hamısı / sin / tg / cos müsbət)
    if (show.astc) {
        const sym = [[1, -1], [-1, -1], [-1, 1], [1, 1]];
        const names = ["hamısı +", "sin +", "tg +", "cos +"];
        sym.forEach(([sx, sy], i) => {
            const on = q === i + 1;
            if (on) {
                g.fillStyle = "rgba(217,119,6,.045)";
                g.beginPath(); g.moveTo(C.x, C.y); g.arc(C.x, C.y, C.R, -i * Math.PI / 2, -(i + 1) * Math.PI / 2, true); g.closePath(); g.fill();
            }
            const tx = C.x + (sx > 0 ? 226 : -178), ty = C.y + sy * 206;
            const w = pill(g, `${ROMAN[i + 1]} · ${names[i]}`, tx, ty, {size: 12,
                bg: on ? "#fef3c7" : "rgba(255,255,255,.9)", color: on ? "#92400e" : "#64748b", border: on ? "#fcd34d" : "rgba(15,23,42,.1)"});
            placed.push({x: tx - w / 2, y: ty - 11, w, h: 22});
        });
    }
    // oxlar və bölgülər
    g.strokeStyle = "#334155"; g.lineWidth = 1.6;
    seg(g, C.x - C.R - 40, C.y, C.x + C.R + 50, C.y); arrowHead(g, C.x + C.R + 54, C.y, 0, 10, "#334155");
    seg(g, C.x, C.y + C.R + 40, C.x, C.y - C.R - 44); arrowHead(g, C.x, C.y - C.R - 48, -Math.PI / 2, 10, "#334155");
    g.font = font(13, 700); g.fillStyle = "#334155"; g.textAlign = "center";
    g.fillText("x", C.x + C.R + 50, C.y - 10); g.fillText("y", C.x + 14, C.y - C.R - 40);
    placed.push({x: C.x + C.R + 42, y: C.y - 24, w: 16, h: 18});
    g.font = font(11, 600); g.fillStyle = "#64748b";
    for (const v of [-1, -0.5, 0.5, 1]) {
        const px = C.x + v * C.R, py = C.y - v * C.R, t = fmtN(v, v % 1 ? 1 : 0);
        g.strokeStyle = "#64748b"; g.lineWidth = 1; seg(g, px, C.y - 4, px, C.y + 4); seg(g, C.x - 4, py, C.x + 4, py);
        g.textAlign = v > 0 ? "left" : "right"; g.fillText(t, px + (v > 0 ? 4 : -4), C.y + 15);
        g.textAlign = "right"; g.fillText(t, C.x - 7, py + (v > 0 ? 12 : -4));
    }
    // çevrə
    const disc = g.createRadialGradient(C.x - 40, C.y - 50, 10, C.x, C.y, C.R);
    disc.addColorStop(0, "rgba(124,58,237,.05)"); disc.addColorStop(1, "rgba(124,58,237,.015)");
    g.fillStyle = disc; g.beginPath(); g.arc(C.x, C.y, C.R, 0, TAU); g.fill();
    g.strokeStyle = hover === "ring" ? "#6d28d9" : "#1e293b"; g.lineWidth = hover === "ring" ? 3 : 2.2;
    g.beginPath(); g.arc(C.x, C.y, C.R, 0, TAU); g.stroke();
    // xüsusi bucaq bölgüləri
    for (let d = 0; d < 360; d += 15) {
        const a = d * DEG, sp = d % 30 === 0 || d % 45 === 0;
        const p1 = cpt(a, sp ? 0.94 : 0.97), p2 = cpt(a, 1.0);
        g.strokeStyle = sp ? "#475569" : "rgba(71,85,105,.45)"; g.lineWidth = sp ? 1.6 : 1;
        seg(g, p1.x, p1.y, p2.x, p2.y);
        if (sp && show.labels && Math.abs(deg - d) > 4 && Math.abs(deg - d) < 356) {
            const L = cpt(a, 1.12);
            g.font = font(10.5, 600); g.fillStyle = "#94a3b8";
            g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(`${d}°`, L.x, L.y + (d % 180 === 0 ? -9 : 0)); g.textBaseline = "alphabetic";
        }
    }
    // qövs (θ radian = qövs uzunluğu, çünki r = 1)
    if (th > 1e-6) {
        g.strokeStyle = "rgba(217,119,6,.55)"; g.lineWidth = 6; g.lineCap = "round";
        g.beginPath(); g.arc(C.x, C.y, C.R, 0, -th, true); g.stroke(); g.lineCap = "butt";
        g.fillStyle = "rgba(217,119,6,.13)";
        g.beginPath(); g.moveTo(C.x, C.y); g.arc(C.x, C.y, 40, 0, -th, true); g.closePath(); g.fill();
        g.strokeStyle = K.angle; g.lineWidth = 2.2;
        g.beginPath(); g.arc(C.x, C.y, 40, 0, -th, true); g.stroke();
        if (th > 0.2) arrowHead(g, C.x + Math.cos(th) * 40, C.y - Math.sin(th) * 40, -th - Math.PI / 2, 9, K.angle);
    }
    // istinad üçbucağı
    if (show.tri && q) {
        g.fillStyle = "rgba(124,58,237,.09)";
        g.beginPath(); g.moveTo(C.x, C.y); g.lineTo(F.x, F.y); g.lineTo(P.x, P.y); g.closePath(); g.fill();
        const m = 10, dx = cs > 0 ? -m : m, dy = sn > 0 ? -m : m;
        g.strokeStyle = "#475569"; g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(F.x + dx, F.y); g.lineTo(F.x + dx, F.y + dy); g.lineTo(F.x, F.y + dy); g.stroke();
        const hm = cpt(th, 0.62), out = cs * sn > 0 ? -1 : 1;
        g.font = font(13, 800); g.fillStyle = "#6d28d9"; g.textAlign = "center";
        g.fillText("1", hm.x - Math.sin(th) * 13 * out, hm.y - Math.cos(th) * 13 * out + 4);
    }
    const labels = [];
    const ex = exact(Math.round(deg * 1e6) / 1e6);
    const pAng = Math.atan2(-sn, cs);
    labels.push({text: ex ? `P(${ex.cos}; ${ex.sin})` : `P(${fmtN(cs, 3)}; ${fmtN(sn, 3)})`, size: 12.5,
        style: {color: "#4c1d95", bg: "rgba(245,243,255,.97)", border: "#ddd6fe"},
        at: [around(P.x, P.y, pAng, 24), around(P.x, P.y, pAng - 0.7, 26), around(P.x, P.y, pAng + 0.7, 26), around(P.x, P.y, -Math.PI / 2, 26),
            around(P.x, P.y, Math.PI / 2, 26), around(P.x, P.y, pAng + Math.PI, 30), around(P.x, P.y, pAng - 1.4, 30), around(P.x, P.y, pAng + 1.4, 30)]});
    const mid = th > 1e-6 ? th / 2 : 0.35;
    labels.push({text: `θ = ${fmtN(deg, Math.abs(deg - Math.round(deg)) < 1e-6 ? 0 : 1)}°`, size: 13, style: {color: "#92400e", bg: "#fffbeb", border: "#fcd34d"},
        at: [64, 92, 120, 148].map(r => ({x: C.x + Math.cos(mid) * r, y: C.y - Math.sin(mid) * r, align: "center"}))
            .concat([{x: C.x - 12, y: C.y + (sn >= 0 ? 30 : -30), align: "right"}, {x: C.x - 12, y: C.y + (sn >= 0 ? -30 : 30), align: "right"}])});
    // tangens
    if (show.tan) drawTan(g, th, labels);
    // radius
    g.strokeStyle = "#1e293b"; g.lineWidth = 2.4; seg(g, C.x, C.y, P.x, P.y);
    // cos (üfüqi) və sin (şaquli) proyeksiyalar
    g.lineCap = "round";
    if (Math.abs(cs) > 1e-6) { g.strokeStyle = K.cos; g.lineWidth = 6; seg(g, C.x, C.y, F.x, F.y); }
    if (Math.abs(sn) > 1e-6) { g.strokeStyle = K.sin; g.lineWidth = 6; seg(g, F.x, F.y, P.x, P.y); }
    g.lineCap = "butt";
    g.setLineDash([4, 5]); g.strokeStyle = "rgba(225,29,72,.45)"; g.lineWidth = 1.4;
    seg(g, C.x, P.y, P.x, P.y); g.setLineDash([]);
    const so = cs >= 0 ? 1 : -1, co = sn >= 0 ? 1 : -1;
    if (Math.abs(sn) > 0.14) labels.push({text: "sin θ", size: 12, style: {color: "#fff", bg: K.sin, border: null},
        at: [0.5, 0.3, 0.7].flatMap(f => [{x: F.x + so * 8, y: C.y + (P.y - C.y) * f, align: so > 0 ? "left" : "right"}, {x: F.x - so * 8, y: C.y + (P.y - C.y) * f, align: so > 0 ? "right" : "left"}])});
    if (Math.abs(cs) > 0.14) labels.push({text: "cos θ", size: 12, style: {color: "#fff", bg: K.cos, border: null},
        at: [0.5, 0.3, 0.75].flatMap(f => [{x: C.x + (F.x - C.x) * f, y: C.y + co * 18, align: "center"}, {x: C.x + (F.x - C.x) * f, y: C.y - co * 18, align: "center"}])});
    // nöqtə P
    if (hover === "point" || s.active) { g.fillStyle = "rgba(124,58,237,.16)"; g.beginPath(); g.arc(P.x, P.y, s.active ? 22 : 19, 0, TAU); g.fill(); }
    dot(g, P.x, P.y, 9.5, K.point, "#fff", 3);
    placeLabels(g, labels, placed);
    g.restore();
}

function drawTan(g, th, labels) {
    const tx = C.x + C.R, t = tanOf(th);
    g.setLineDash([2, 5]); g.strokeStyle = "rgba(5,150,105,.55)"; g.lineWidth = 1.4;
    seg(g, tx, CLIP.y, tx, CLIP.y + CLIP.h); g.setLineDash([]);
    const style = {color: "#fff", bg: K.tan, border: null};
    if (t == null) {
        const up = Math.sin(th) > 0 ? -1 : 1;
        labels.push({text: "tg θ təyin olunmayıb: cos θ = 0", size: 12, style: {color: "#065f46", bg: "#ecfdf5", border: "#6ee7b7"},
            at: [{x: tx + 6, y: C.y + up * (C.R + 22), align: "right"}, {x: tx + 6, y: C.y + up * (C.R + 50), align: "right"},
                {x: tx + 6, y: C.y - up * 110, align: "right"}, {x: tx + 6, y: C.y + up * 110, align: "right"}, {x: tx + 6, y: C.y - up * 40, align: "right"}]});
        return;
    }
    const ty = C.y - t * C.R, cy = Math.max(CLIP.y + 6, Math.min(CLIP.y + CLIP.h - 6, ty));
    // O-dan P-yə (və ya əks istiqamətdə) tangens xəttinə qədər uzanan şüa
    g.setLineDash([6, 5]); g.strokeStyle = "rgba(5,150,105,.7)"; g.lineWidth = 1.6;
    const k = (cy - C.y) / (ty - C.y || 1);
    seg(g, C.x, C.y, C.x + (tx - C.x) * k, cy); g.setLineDash([]);
    g.strokeStyle = K.tan; g.lineWidth = 6; g.lineCap = "round"; seg(g, tx, C.y, tx, cy); g.lineCap = "butt";
    if (cy !== ty) arrowHead(g, tx, cy + (ty < cy ? -2 : 2), ty < cy ? -Math.PI / 2 : Math.PI / 2, 12, K.tan);
    else dot(g, tx, ty, 5, K.tan, "#fff", 2);
    if (Math.abs(t) * C.R < 8) return;
    const off = t > 0 ? 16 : -16;
    labels.push({text: `tg θ = ${fmtN(t, 3)}`, size: 12, style,
        at: [{x: tx + 8, y: C.y + off, align: "left"}, {x: tx + 8, y: cy, align: "left"}, {x: tx + 8, y: (C.y + cy) / 2, align: "left"},
            {x: tx - 8, y: cy, align: "right"}, {x: tx - 8, y: C.y + off, align: "right"}]});
}

// ── açılmış qrafik (θ oxu) ──────────────────────────────────────────────
export function drawGraph(g, s) {
    const {theta: th, trace, show, hover} = s;
    const x1 = gx(TAU);
    g.save();
    g.fillStyle = "rgba(239,246,255,.45)"; rr(g, G.x0 - 18, G.top - 10, x1 - G.x0 + 40, G.bottom - G.top + 20, 10); g.fill();
    // tor
    g.lineWidth = 1;
    for (let i = 0; i <= 12; i++) {
        const x = gx(i * Math.PI / 6);
        g.strokeStyle = i % 3 === 0 ? "rgba(100,116,139,.22)" : "rgba(100,116,139,.09)";
        seg(g, x, G.top, x, G.bottom);
    }
    for (const v of [-1, -0.5, 0.5, 1]) { g.strokeStyle = Math.abs(v) === 1 ? "rgba(100,116,139,.22)" : "rgba(100,116,139,.1)"; seg(g, G.x0, gy(v), x1 + 14, gy(v)); }
    g.strokeStyle = "#334155"; g.lineWidth = 1.6;
    seg(g, G.x0 - 10, G.y0, x1 + 26, G.y0); arrowHead(g, x1 + 30, G.y0, 0, 10, "#334155");
    seg(g, G.x0, G.bottom, G.x0, G.top - 6); arrowHead(g, G.x0, G.top - 10, -Math.PI / 2, 10, "#334155");
    g.font = font(13, 700); g.fillStyle = "#334155"; g.textAlign = "left"; g.fillText("θ", x1 + 22, G.y0 - 10);
    g.font = font(11, 600); g.textAlign = "right"; g.fillStyle = "#64748b";
    for (const v of [-1, 1]) g.fillText(fmtN(v, 0), G.x0 - 7, gy(v) + 4);
    g.textAlign = "center";
    for (let i = 1; i <= 4; i++) {
        const x = gx(i * Math.PI / 2);
        g.font = font(12, 700); g.fillStyle = "#334155"; g.fillText(piFrac(i * Math.PI / 2), x, G.bottom + 26);
        g.font = font(10.5, 600); g.fillStyle = "#94a3b8"; g.fillText(`${i * 90}°`, x, G.bottom + 39);
    }
    // qövs uzunluğu θ oxda
    if (th > 1e-6) {
        g.strokeStyle = "rgba(217,119,6,.6)"; g.lineWidth = 6; g.lineCap = "round"; seg(g, G.x0, G.y0, gx(th), G.y0); g.lineCap = "butt";
    }
    // kölgə qrafiklər
    if (show.ghost) {
        g.setLineDash([5, 6]); g.lineWidth = 1.6;
        curve(g, Math.sin, 0, TAU, "rgba(225,29,72,.35)");
        curve(g, Math.cos, 0, TAU, "rgba(37,99,235,.35)");
        g.setLineDash([]);
    }
    if (show.tanGraph) {
        g.setLineDash([3, 5]); g.strokeStyle = "rgba(5,150,105,.45)"; g.lineWidth = 1.2;
        for (const a of [Math.PI / 2, 1.5 * Math.PI]) seg(g, gx(a), G.top, gx(a), G.bottom);
        g.setLineDash([]);
    }
    // izlənmiş hissələr
    g.save(); g.beginPath(); g.rect(G.x0 - 2, G.top - 8, x1 - G.x0 + 8, G.bottom - G.top + 16); g.clip();
    if (show.tanGraph) traced(g, trace, th => tanOf(th) ?? NaN, K.tan, 2.6, 1.35);
    traced(g, trace, Math.cos, K.cos, 3.2);
    traced(g, trace, Math.sin, K.sin, 3.4);
    g.restore();
    // marker
    const mx = gx(norm(th)), ys = gy(Math.sin(th)), yc = gy(Math.cos(th));
    g.setLineDash([4, 5]); g.strokeStyle = "rgba(225,29,72,.45)"; g.lineWidth = 1.4;
    const P = cpt(th); seg(g, P.x + 12, P.y, mx, ys); g.setLineDash([]);
    g.strokeStyle = "rgba(15,23,42,.35)"; g.lineWidth = 1.2; seg(g, mx, G.top, mx, G.bottom);
    dot(g, mx, yc, 6, K.cos, "#fff", 2);
    dot(g, mx, ys, 7, K.sin, "#fff", 2.5);
    if (show.tanGraph) { const t = tanOf(th); if (t != null && Math.abs(t) < 1.35) dot(g, mx, gy(t), 5, K.tan, "#fff", 2); }
    const grip = hover === "graph" || s.active === "graph";
    g.fillStyle = grip ? "#6d28d9" : "#334155";
    g.beginPath(); g.moveTo(mx, G.bottom + 2); g.lineTo(mx - 8, G.bottom + 12); g.lineTo(mx + 8, G.bottom + 12); g.closePath(); g.fill();
    if (grip) { g.fillStyle = "rgba(124,58,237,.14)"; g.beginPath(); g.arc(mx, ys, 18, 0, TAU); g.fill(); }
    const right = mx < x1 - 110;
    pill(g, `sin θ = ${fmtN(Math.sin(th), 3)}`, mx + (right ? 12 : -12), ys - 18, {size: 12, align: right ? "left" : "right", color: "#fff", bg: K.sin, border: null});
    pill(g, `cos θ = ${fmtN(Math.cos(th), 3)}`, mx + (right ? 12 : -12), yc + 18, {size: 12, align: right ? "left" : "right", color: "#fff", bg: K.cos, border: null});
    g.font = font(12, 800); g.fillStyle = "#b45309"; g.textAlign = "center";
    if (th > 0.35) g.fillText(`qövs = ${radText(norm(th), 2)}`, (G.x0 + mx) / 2, G.y0 + 20);
    g.restore();
}
function curve(g, fn, a, b, color) {
    g.strokeStyle = color; g.beginPath();
    for (let i = 0; i <= 160; i++) { const t = a + (b - a) * i / 160, x = gx(t), y = gy(fn(t)); i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
}
/** İzlənmiş bin-lər üzrə əyri (boşluqlar qırılır). */
function traced(g, trace, fn, color, lw, lim = Infinity) {
    g.strokeStyle = color; g.lineWidth = lw; g.lineJoin = "round"; g.lineCap = "round";
    g.beginPath();
    let pen = false;
    for (let i = 0; i < BINS; i++) {
        if (!trace[i]) { pen = false; continue; }
        const t0 = (i / BINS) * TAU, t1 = ((i + 1) / BINS) * TAU, v0 = fn(t0), v1 = fn(t1);
        if (!Number.isFinite(v0) || !Number.isFinite(v1) || Math.abs(v0) > lim || Math.abs(v1) > lim) { pen = false; continue; }
        if (!pen) { g.moveTo(gx(t0), gy(v0)); pen = true; }
        g.lineTo(gx(t1), gy(v1));
    }
    g.stroke();
}

// ── alt kartlar (çevrə rejimi) ──────────────────────────────────────────
export function drawCircleCards(g, th) {
    const y = 546, h = 132, deg = norm(th) / DEG, d0 = Math.round(deg * 1e6) / 1e6;
    const ex = exact(d0), cs = Math.cos(th), sn = Math.sin(th), t = tanOf(th), q = quadrant(th);
    // 1. bucaq
    card(g, 32, y, 262, h, "Bucaq", K.angle);
    g.textAlign = "left"; g.fillStyle = "#92400e"; g.font = font(30, 800);
    g.fillText(`${fmtN(deg, Math.abs(deg - Math.round(deg)) < 1e-6 ? 0 : 1)}°`, 50, y + 62);
    g.font = font(15, 700); g.fillStyle = K.ink;
    const pf = piFrac(norm(th));
    g.fillText(pf ? `= ${pf} rad ≈ ${fmtN(norm(th), 3)}` : `= ${fmtN(norm(th), 3)} rad`, 50, y + 88);
    g.font = font(12, 600); g.fillStyle = "#64748b";
    g.fillText(`İstinad bucağı: ${fmtN(Math.round(refAngle0(deg) * 10) / 10, Math.abs(deg - Math.round(deg)) < 1e-6 ? 0 : 1)}°   ·   ${q ? ROMAN[q] + " rüb" : "ox üzərində"}`, 50, y + 112);
    // 2. qiymətlər
    card(g, 308, y, 330, h, "Qiymətlər", K.point);
    const rows = [["sin θ", K.sin, ex?.sin, sn], ["cos θ", K.cos, ex?.cos, cs], ["tg θ", K.tan, ex ? (ex.tan ?? "—") : null, t]];
    rows.forEach(([n, c, e, v], i) => {
        const yy = y + 50 + i * 28;
        g.fillStyle = c; rr(g, 324, yy - 12, 52, 20, 10); g.fill();
        g.fillStyle = "#fff"; g.font = font(12, 800); g.textAlign = "center"; g.fillText(n, 350, yy + 2);
        g.textAlign = "left"; g.fillStyle = K.ink; g.font = font(16, 700);
        const val = v == null ? "təyin olunmayıb" : fmtN(v, 3);
        g.fillText(v == null ? val : !e ? val : /√/.test(e) ? `${e} ≈ ${val}` : /\//.test(e) ? `${e} = ${val}` : e, 388, yy + 4);
    });
    // 3. əsas eynilik
    card(g, 652, y, 286, h, "Əsas eynilik", "#0ea5e9");
    const bx = 670, bw = 250, s2 = sn * sn;
    g.fillStyle = "#e2e8f0"; rr(g, bx, y + 38, bw, 24, 6); g.fill();
    g.save(); rr(g, bx, y + 38, bw, 24, 6); g.clip();
    g.fillStyle = K.sin; g.fillRect(bx, y + 38, bw * s2, 24);
    g.fillStyle = K.cos; g.fillRect(bx + bw * s2, y + 38, bw * (1 - s2), 24);
    g.restore();
    g.font = font(11, 800); g.fillStyle = "#fff"; g.textAlign = "center";
    if (s2 > 0.16) g.fillText("sin²θ", bx + bw * s2 / 2, y + 54);
    if (s2 < 0.84) g.fillText("cos²θ", bx + bw * (s2 + (1 - s2) / 2), y + 54);
    g.font = font(14, 700); g.fillStyle = K.ink; g.textAlign = "left";
    g.fillText(`${fmtN(s2, 3)} + ${fmtN(cs * cs, 3)} = ${fmtN(s2 + cs * cs, 3)}`, bx, y + 86);
    g.font = font(12, 600); g.fillStyle = "#64748b";
    g.fillText("sin²θ + cos²θ = 1   ·   tg θ = sin θ / cos θ", bx, y + 110);
    // 4. işarələr
    card(g, 952, y, 216, h, "İşarələr", "#f59e0b");
    const cx = 1030, cy = y + 78, cw = 60, ch = 30;
    const lab = ["hamısı", "sin", "tg", "cos"], pos = [[0, -1], [-1, -1], [-1, 0], [0, 0]];
    pos.forEach(([ix, iy], i) => {
        const on = q === i + 1;
        g.fillStyle = on ? "#fde68a" : "#f8fafc"; rr(g, cx + ix * cw + (ix ? -2 : 2), cy + iy * ch + (iy ? -2 : 2), cw, ch, 6); g.fill();
        g.strokeStyle = on ? "#f59e0b" : "#e2e8f0"; g.lineWidth = 1; g.stroke();
        g.fillStyle = on ? "#92400e" : "#64748b"; g.font = font(10.5, 800); g.textAlign = "center";
        g.fillText(lab[i] + " +", cx + ix * cw + (ix ? -2 : 2) + cw / 2, cy + iy * ch + (iy ? -2 : 2) + ch / 2 + 4);
    });
    g.textAlign = "left"; g.font = font(12, 700);
    const sg = v => (v == null ? "∄" : Math.abs(v) < 1e-9 ? "0" : v > 0 ? "+" : "−");
    [["sin", sn, K.sin], ["cos", cs, K.cos], ["tg", t, K.tan]].forEach(([n, v, c], i) => {
        g.fillStyle = c; g.fillText(`${n} ${sg(v)}`, 1104, y + 56 + i * 22);
    });
}
const refAngle0 = d => (d <= 90 ? d : d <= 180 ? 180 - d : d <= 270 ? d - 180 : 360 - d);
