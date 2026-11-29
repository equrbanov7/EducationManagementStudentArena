// Riyaziyyat · Ehtimal təcrübəsi — səhnə çəkilişi: oyun masası (yaşıl mahud), rəf, zər, sikkə,
// fırfıra, kürəli şüşə qab, histoqram lövhəsi və nəticə tablosu. Yalnız çəkiliş; vəziyyət probability.js-dədir.
import {BALLS, SECTOR_COLORS, SECTOR_NAMES} from "./probability_model.js";

export const TRAY = {x: 30, y: 236, w: 780, h: 458};
export const FELT = {x: TRAY.x + 16, y: TRAY.y + 16, w: TRAY.w - 32, h: TRAY.h - 32};
export const SHELF_Y = 196;
export const HIST = {x: 834, y: 22, w: 344, h: 420};
export const SCORE = {x: 834, y: 458, w: 344, h: 236};
export const SPIN = {x: 330, y: 466, r: 172};
export const JAR = {x: 300, bottom: 668, w: 220, h: 262};
export const BINS = BALLS.map((b, i) => ({x: 560 + i * 60, y: 668, i}));
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const font = (s, w = 600) => `${w} ${s}px ${FONT}`;
export function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
const TAU = Math.PI * 2;

export function background(g, W, H) {
    const wall = g.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, "#e7edf3"); wall.addColorStop(1, "#d3dce5");
    g.fillStyle = wall; g.fillRect(0, 0, W, H);
    // stol
    const table = g.createLinearGradient(0, TRAY.y - 20, 0, H);
    table.addColorStop(0, "#8b5e3c"); table.addColorStop(1, "#5b3a22");
    g.fillStyle = table; g.fillRect(0, TRAY.y - 14, W, H);
    g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(0, TRAY.y - 14, W, 4);
    // rəf
    g.fillStyle = "rgba(15,23,42,.14)"; g.fillRect(36, SHELF_Y + 8, 560, 10);
    const sh = g.createLinearGradient(0, SHELF_Y, 0, SHELF_Y + 14);
    sh.addColorStop(0, "#c08a5a"); sh.addColorStop(1, "#8a5a33");
    g.fillStyle = sh; rr(g, 30, SHELF_Y, 572, 14, 4); g.fill();
    g.fillStyle = "#6b4426"; g.fillRect(56, SHELF_Y + 14, 12, 18); g.fillRect(560, SHELF_Y + 14, 12, 18);
    // sini (taxta çərçivə + mahud)
    g.fillStyle = "rgba(0,0,0,.28)"; rr(g, TRAY.x + 4, TRAY.y + 8, TRAY.w, TRAY.h, 22); g.fill();
    const rim = g.createLinearGradient(0, TRAY.y, 0, TRAY.y + TRAY.h);
    rim.addColorStop(0, "#a8713f"); rim.addColorStop(1, "#6f4524");
    g.fillStyle = rim; rr(g, TRAY.x, TRAY.y, TRAY.w, TRAY.h, 22); g.fill();
    const felt = g.createRadialGradient(FELT.x + FELT.w / 2, FELT.y + FELT.h * 0.45, 40, FELT.x + FELT.w / 2, FELT.y + FELT.h / 2, FELT.w * 0.65);
    felt.addColorStop(0, "#1f8a5b"); felt.addColorStop(1, "#11583a");
    g.fillStyle = felt; rr(g, FELT.x, FELT.y, FELT.w, FELT.h, 12); g.fill();
    g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 3; rr(g, FELT.x + 1.5, FELT.y + 1.5, FELT.w - 3, FELT.h - 3, 11); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 2; g.setLineDash([10, 8]);
    rr(g, FELT.x + 18, FELT.y + 18, FELT.w - 36, FELT.h - 36, 8); g.stroke(); g.setLineDash([]);
}

// ── zər ─────────────────────────────────────────────────────────────────
const PIPS = {1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]};
export function drawDie(g, x, y, {size = 54, angle = 0, face = 1, z = 0, glow = false, ghost = false}) {
    const s = size * (1 + z / 520), h = s / 2;
    g.save();
    g.fillStyle = `rgba(0,0,0,${0.32 - Math.min(0.2, z / 900)})`;
    g.beginPath(); g.ellipse(x + 6 + z * 0.35, y + 8 + z * 0.55, h * 1.05, h * 0.95, 0, 0, TAU); g.fill();
    g.translate(x, y - z * 0.25); g.rotate(angle);
    if (ghost) g.globalAlpha = 0.55;
    g.fillStyle = "#cbd5e1"; rr(g, -h + 3, -h + 4, s, s, s * 0.2); g.fill();
    const top = g.createLinearGradient(-h, -h, h, h);
    top.addColorStop(0, "#ffffff"); top.addColorStop(1, "#e2e8f0");
    g.fillStyle = top; rr(g, -h, -h, s, s, s * 0.2); g.fill();
    g.strokeStyle = glow ? "#fde047" : "rgba(15,23,42,.18)"; g.lineWidth = glow ? 3 : 1; g.stroke();
    g.fillStyle = face === 1 ? "#dc2626" : "#0f172a";
    const pr = s * (face === 1 ? 0.12 : 0.085);
    for (const [px, py] of PIPS[face] || PIPS[1]) { g.beginPath(); g.arc(px * s * 0.26, py * s * 0.26, pr, 0, TAU); g.fill(); }
    g.restore();
}

// ── sikkə ───────────────────────────────────────────────────────────────
export function drawCoin(g, x, y, {r = 34, phi = 0, z = 0, glow = false}) {
    const sc = 1 + z / 420, R = r * sc, c = Math.cos(phi), sy = Math.max(0.06, Math.abs(c));
    g.save();
    g.fillStyle = `rgba(0,0,0,${0.3 - Math.min(0.2, z / 1200)})`;
    g.beginPath(); g.ellipse(x + 4 + z * 0.2, y + 6 + z * 0.5, r * 0.95, r * 0.8, 0, 0, TAU); g.fill();
    g.translate(x, y - z * 0.55);
    g.fillStyle = "#92400e"; g.beginPath(); g.ellipse(0, 3 * (1 - sy) + 2, R, R * sy, 0, 0, TAU); g.fill();
    const grd = g.createRadialGradient(-R * 0.35, -R * 0.35 * sy, 2, 0, 0, R);
    grd.addColorStop(0, "#fef3c7"); grd.addColorStop(0.45, "#f59e0b"); grd.addColorStop(1, "#b45309");
    g.fillStyle = grd; g.beginPath(); g.ellipse(0, 0, R, R * sy, 0, 0, TAU); g.fill();
    g.strokeStyle = glow ? "#fde047" : "rgba(120,53,15,.6)"; g.lineWidth = glow ? 3 : 1.5; g.stroke();
    if (sy > 0.25) {
        g.scale(1, sy);
        g.strokeStyle = "rgba(120,53,15,.45)"; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, R * 0.8, 0, TAU); g.stroke();
        g.fillStyle = "#78350f";
        if (c >= 0) {   // gerb: səkkizguşəli ulduz
            for (const rot of [0, Math.PI / 4]) {
                g.save(); g.rotate(rot); g.fillRect(-R * 0.34, -R * 0.34, R * 0.68, R * 0.68); g.restore();
            }
            g.fillStyle = "#fbbf24"; g.beginPath(); g.arc(0, 0, R * 0.2, 0, TAU); g.fill();
        } else {        // rəqəm
            g.font = font(R * 0.62, 900); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("50", 0, -R * 0.08);
            g.font = font(R * 0.2, 800); g.fillText("QƏPİK", 0, R * 0.42); g.textBaseline = "alphabetic";
        }
    }
    g.restore();
}

// ── fırfıra ─────────────────────────────────────────────────────────────
export function drawSpinner(g, {angle = 0, sectors, hoverHandle = -1, editing = false, highlight = -1}) {
    const {x, y, r} = SPIN;
    g.save();
    g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(x + 8, y + 14, r + 10, r + 6, 0, 0, TAU); g.fill();
    g.fillStyle = "#334155"; g.beginPath(); g.arc(x, y, r + 12, 0, TAU); g.fill();
    g.fillStyle = "#e2e8f0"; g.beginPath(); g.arc(x, y, r + 6, 0, TAU); g.fill();
    let a0 = -Math.PI / 2 + angle;
    sectors.forEach((deg, i) => {
        const a1 = a0 + deg * Math.PI / 180;
        g.fillStyle = SECTOR_COLORS[i];
        g.globalAlpha = highlight >= 0 && highlight !== i ? 0.72 : 1;
        g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a0, a1); g.closePath(); g.fill();
        g.globalAlpha = 1;
        g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 2; g.stroke();
        const am = (a0 + a1) / 2, tr = deg < 40 ? r * 0.78 : r * 0.62;
        g.save(); g.translate(x + Math.cos(am) * tr, y + Math.sin(am) * tr);
        g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
        g.font = font(deg < 40 ? 11 : 14, 800);
        if (deg >= 25) g.fillText(`${deg}°`, 0, deg < 40 ? 0 : -8);
        if (deg >= 40) { g.font = font(11, 700); g.fillText(SECTOR_NAMES[i], 0, 9); }
        g.restore();
        a0 = a1;
    });
    const sh = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 10, x, y, r);
    sh.addColorStop(0, "rgba(255,255,255,.25)"); sh.addColorStop(1, "rgba(0,0,0,.12)");
    g.fillStyle = sh; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    // sərhəd dəstəkləri
    let c = 0;
    for (let i = 0; i < sectors.length - 1; i++) {
        c += sectors[i];
        const a = -Math.PI / 2 + angle + c * Math.PI / 180, hx = x + Math.cos(a) * (r + 2), hy = y + Math.sin(a) * (r + 2);
        g.fillStyle = "#fff"; g.strokeStyle = hoverHandle === i ? "#2563eb" : "#0f172a"; g.lineWidth = hoverHandle === i ? 3 : 2;
        g.beginPath(); g.arc(hx, hy, editing ? 11 : 9, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = hoverHandle === i ? "#2563eb" : "#475569"; g.beginPath(); g.arc(hx, hy, 3.5, 0, TAU); g.fill();
    }
    // mərkəz və göstərici
    const hub = g.createRadialGradient(x - 6, y - 6, 2, x, y, 22);
    hub.addColorStop(0, "#f8fafc"); hub.addColorStop(1, "#64748b");
    g.fillStyle = hub; g.beginPath(); g.arc(x, y, 20, 0, TAU); g.fill();
    g.fillStyle = "#0f172a";
    g.beginPath(); g.moveTo(x, y - r + 26); g.lineTo(x - 16, y - r - 22); g.lineTo(x + 16, y - r - 22); g.closePath(); g.fill();
    g.fillStyle = "#facc15"; g.beginPath(); g.moveTo(x, y - r + 16); g.lineTo(x - 9, y - r - 16); g.lineTo(x + 9, y - r - 16); g.closePath(); g.fill();
    g.restore();
}

// ── qab və kürələr ──────────────────────────────────────────────────────
export function drawBall(g, x, y, r, color, {glow = false, alpha = 1} = {}) {
    g.save(); g.globalAlpha = alpha;
    const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r);
    gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.28, color); gr.addColorStop(1, shade(color));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    if (glow) { g.strokeStyle = "#fde047"; g.lineWidth = 3; g.stroke(); }
    g.restore();
}
function shade(hex) {
    const n = parseInt(hex.slice(1), 16);
    return `rgb(${((n >> 16) & 255) * 0.55 | 0},${((n >> 8) & 255) * 0.55 | 0},${(n & 255) * 0.55 | 0})`;
}
/** Qabdakı kürələrin yerləşməsi (aşağıdan yuxarı, yarımsıra sürüşməsi ilə). */
export function jarLayout(list, shake = 0, t = 0) {
    const r = 16, inner = JAR.w - 36, perRow = Math.floor(inner / (2 * r));
    return list.map((ci, k) => {
        const row = Math.floor(k / perRow), col = k % perRow, off = row % 2 ? r : 0;
        const x = JAR.x - inner / 2 + r + col * 2 * r + off - (row % 2 && col === perRow - 1 ? 2 * r : 0);
        const y = JAR.bottom - 22 - r - row * (r * 1.75);
        return {x: x + Math.sin(t * 40 + k) * shake * 5, y: y + Math.cos(t * 37 + k * 2) * shake * 4, ci, r};
    });
}
export function drawJar(g, balls, {shake = 0, active = false, t = 0}) {
    const {x, bottom, w, h} = JAR, top = bottom - h, sx = Math.sin(t * 50) * shake * 6;
    g.save(); g.translate(sx, 0);
    g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(x + 6, bottom + 4, w / 2 + 8, 12, 0, 0, TAU); g.fill();
    const body = new Path2D();
    body.moveTo(x - w / 2 + 20, top + 40); body.quadraticCurveTo(x - w / 2, top + 50, x - w / 2, top + 90);
    body.lineTo(x - w / 2, bottom - 16); body.quadraticCurveTo(x - w / 2, bottom, x - w / 2 + 16, bottom);
    body.lineTo(x + w / 2 - 16, bottom); body.quadraticCurveTo(x + w / 2, bottom, x + w / 2, bottom - 16);
    body.lineTo(x + w / 2, top + 90); body.quadraticCurveTo(x + w / 2, top + 50, x + w / 2 - 20, top + 40);
    body.lineTo(x + w / 2 - 34, top + 22); body.lineTo(x - w / 2 + 34, top + 22); body.closePath();
    g.fillStyle = "rgba(219,234,254,.28)"; g.fill(body);
    for (const b of balls) drawBall(g, b.x, b.y, b.r, BALLS[b.ci].color, {glow: b.glow});
    const gl = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    gl.addColorStop(0, "rgba(255,255,255,.35)"); gl.addColorStop(0.2, "rgba(255,255,255,.05)"); gl.addColorStop(0.8, "rgba(255,255,255,0)"); gl.addColorStop(1, "rgba(255,255,255,.22)");
    g.fillStyle = gl; g.fill(body);
    g.strokeStyle = active ? "#fde047" : "rgba(255,255,255,.8)"; g.lineWidth = active ? 4 : 2.5; g.stroke(body);
    g.fillStyle = "#cbd5e1"; rr(g, x - w / 2 + 28, top + 10, w - 56, 16, 6); g.fill();
    g.restore();
}
export function drawBins(g, counts, hoverBin) {
    BINS.forEach(b => {
        const c = BALLS[b.i].color;
        g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(b.x + 3, b.y + 3, 27, 7, 0, 0, TAU); g.fill();
        g.fillStyle = hoverBin === b.i ? "#f1f5f9" : "#e2e8f0"; rr(g, b.x - 26, b.y - 34, 52, 34, 9); g.fill();
        g.strokeStyle = "rgba(15,23,42,.25)"; g.lineWidth = 1; g.stroke();
        for (let k = 0; k < 3; k++) drawBall(g, b.x - 12 + k * 12, b.y - 30 - (k === 1 ? 8 : 0), 10, c);
        g.fillStyle = "#fff"; g.font = font(12, 800); g.textAlign = "center";
        g.fillText(`${counts[b.i]} ədəd`, b.x, b.y + 20);
    });
}

// ── histoqram lövhəsi ───────────────────────────────────────────────────
function board(g, {x, y, w, h}, title) {
    g.fillStyle = "rgba(15,23,42,.16)"; rr(g, x + 3, y + 5, w, h, 14); g.fill();
    g.fillStyle = "#ffffff"; rr(g, x, y, w, h, 14); g.fill();
    g.strokeStyle = "rgba(15,23,42,.1)"; g.lineWidth = 1; g.stroke();
    g.font = font(12, 800); g.fillStyle = "#475569"; g.textAlign = "left"; g.fillText(title.toUpperCase(), x + 16, y + 24);
}
export function drawHistogram(g, {sp, freq, theo, fav, n, flash}) {
    const B = HIST;
    board(g, B, "Paylanma");
    g.font = font(11, 700); g.textAlign = "right";
    g.fillStyle = "#2563eb"; g.fillRect(B.x + B.w - 196, B.y + 15, 12, 10); g.fillStyle = "#334155"; g.fillText("Təcrübə", B.x + B.w - 126, B.y + 24);
    g.strokeStyle = "#0f172a"; g.setLineDash([4, 3]); g.lineWidth = 2; g.beginPath(); g.moveTo(B.x + B.w - 112, B.y + 20); g.lineTo(B.x + B.w - 96, B.y + 20); g.stroke(); g.setLineDash([]);
    g.fillText("Nəzəri", B.x + B.w - 16, B.y + 24);
    const L = B.x + 44, R = B.x + B.w - 14, T = B.y + 46, Bt = B.y + B.h - 46;
    const maxV = Math.max(0.05, ...theo.map(v => v * 1.25), ...freq.map(v => v * 1.08));
    const step = maxV > 0.5 ? 0.2 : maxV > 0.25 ? 0.1 : maxV > 0.1 ? 0.05 : 0.02;
    const Y = v => Bt - (v / maxV) * (Bt - T);
    g.font = font(10, 600); g.textAlign = "right"; g.strokeStyle = "#eef2f6"; g.lineWidth = 1;
    for (let v = 0; v <= maxV + 1e-9; v += step) {
        g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(R, Y(v)); g.stroke();
        g.fillStyle = "#64748b"; g.fillText(v.toFixed(2).replace(".", ","), L - 6, Y(v) + 3);
    }
    const k = sp.cats.length, cw = (R - L) / k, bw = Math.min(46, cw * 0.72);
    sp.cats.forEach((c, i) => {
        const cx = L + cw * (i + 0.5);
        const base = c.color || (fav[i] ? "#16a34a" : "#2563eb");
        if (fav[i]) { g.fillStyle = "rgba(22,163,74,.08)"; g.fillRect(cx - cw / 2 + 1, T, cw - 2, Bt - T); }
        const v = freq[i] || 0;
        const grd = g.createLinearGradient(0, Y(v), 0, Bt);
        grd.addColorStop(0, base); grd.addColorStop(1, shadeA(base));
        g.fillStyle = grd; rr(g, cx - bw / 2, Y(v), bw, Bt - Y(v), Math.min(5, bw / 4)); g.fill();
        if (flash === i) { g.strokeStyle = "#fde047"; g.lineWidth = 3; g.stroke(); }
        g.strokeStyle = "#0f172a"; g.lineWidth = 2.2; g.setLineDash([5, 3]);
        g.beginPath(); g.moveTo(cx - bw / 2 - 3, Y(theo[i])); g.lineTo(cx + bw / 2 + 3, Y(theo[i])); g.stroke(); g.setLineDash([]);
        g.fillStyle = fav[i] ? "#166534" : "#334155"; g.font = font(k > 12 ? 9 : 11, 800); g.textAlign = "center";
        g.fillText(g.measureText(c.label).width > cw - 4 ? c.label.slice(0, 3) + "." : c.label, cx, Bt + 16);
        if (k <= 6 && n > 0) { g.font = font(10, 700); g.fillStyle = "#1e293b"; g.fillText(v.toFixed(3).replace(".", ","), cx, Math.min(Y(v), Y(theo[i])) - 6); }
    });
    g.strokeStyle = "#94a3b8"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(L, T - 4); g.lineTo(L, Bt); g.lineTo(R, Bt); g.stroke();
    g.font = font(11, 700); g.fillStyle = "#475569"; g.textAlign = "center"; g.fillText(sp.axis, (L + R) / 2, B.y + B.h - 12);
    g.save(); g.translate(B.x + 14, (T + Bt) / 2); g.rotate(-Math.PI / 2); g.fillText("Nisbi tezlik", 0, 0); g.restore();
    if (!n) { g.font = font(13, 700); g.fillStyle = "#94a3b8"; g.fillText("Hələ atış yoxdur — atın!", (L + R) / 2, (T + Bt) / 2); }
}
function shadeA(hex) { return hex.length === 7 ? hex + "99" : hex; }

// ── nəticə tablosu ──────────────────────────────────────────────────────
export function drawScore(g, {ev, n, m, th, last, err}) {
    const B = SCORE;
    board(g, B, "Hadisə");
    g.font = font(17, 800); g.fillStyle = "#0f172a"; g.textAlign = "left";
    g.fillText(ev, B.x + 16, B.y + 50);
    const freq = n ? m / n : 0;
    const col = (lab, val, x, color) => {
        g.font = font(11, 700); g.fillStyle = "#64748b"; g.fillText(lab, x, B.y + 80);
        g.font = font(22, 800); g.fillStyle = color; g.fillText(val, x, B.y + 106);
    };
    col("Atış (n)", String(n), B.x + 16, "#0f172a");
    col("Əlverişli (m)", String(m), B.x + 120, "#16a34a");
    col("m / n", n ? freq.toFixed(3).replace(".", ",") : "—", B.x + 236, "#2563eb");
    // ölçək: 0..1, P işarəsi və tezlik
    const gx = B.x + 16, gw = B.w - 32, gy = B.y + 140;
    g.fillStyle = "#eef2f7"; rr(g, gx, gy, gw, 14, 7); g.fill();
    g.fillStyle = "rgba(37,99,235,.85)"; rr(g, gx, gy, Math.max(0, gw * Math.min(1, freq)), 14, 7); g.fill();
    const px = gx + gw * th.p;
    g.fillStyle = "#0f172a"; g.beginPath(); g.moveTo(px, gy - 2); g.lineTo(px - 7, gy - 12); g.lineTo(px + 7, gy - 12); g.closePath(); g.fill();
    g.fillRect(px - 1, gy - 2, 2, 18);
    g.font = font(10, 700); g.fillStyle = "#64748b"; g.textAlign = "left"; g.fillText("0", gx, gy + 28);
    g.textAlign = "right"; g.fillText("1", gx + gw, gy + 28);
    g.textAlign = "left"; g.font = font(13, 700); g.fillStyle = "#0f172a";
    g.fillText(`P = ${th.text} ≈ ${th.p.toFixed(4).replace(".", ",")}`, B.x + 16, B.y + 196);
    g.fillStyle = err == null ? "#64748b" : err < 0.01 ? "#16a34a" : err < 0.05 ? "#d97706" : "#dc2626";
    g.textAlign = "right"; g.fillText(err == null ? "xəta —" : `xəta ${err.toFixed(3).replace(".", ",")}`, B.x + B.w - 16, B.y + 196);
    g.textAlign = "left"; g.font = font(12, 600); g.fillStyle = "#475569";
    g.fillText(last ? `Son nəticə: ${last}` : "Son nəticə: —", B.x + 16, B.y + 222);
}

/** «At» düyməsi (səhnədə). */
export function drawThrowButton(g, x, y, label, {hover, busy}) {
    g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(x + 3, y + 40, 46, 9, 0, 0, TAU); g.fill();
    g.fillStyle = "#7f1d1d"; g.beginPath(); g.arc(x, y + 6, 40, 0, TAU); g.fill();
    const gr = g.createRadialGradient(x - 12, y - 14, 4, x, y, 40);
    gr.addColorStop(0, busy ? "#fca5a5" : "#f87171"); gr.addColorStop(1, busy ? "#b91c1c" : "#dc2626");
    g.fillStyle = gr; g.beginPath(); g.arc(x, y + (hover ? 2 : 0), 38, 0, TAU); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "center"; g.font = font(17, 900); g.fillText(busy ? "…" : "AT", x, y + 2);
    g.font = font(11, 800); g.fillText(label, x, y + 18);
}

/** Fırfıranın sektor cədvəli (masanın sağında): bucaq və ehtimal kəsri. */
export function drawSectorLegend(g, sectors) {
    const x = 560, y = 300, w = 226, rowH = 34;
    g.fillStyle = "rgba(255,255,255,.93)"; rr(g, x, y, w, 52 + sectors.length * rowH, 12); g.fill();
    g.font = font(11, 800); g.fillStyle = "#475569"; g.textAlign = "left"; g.fillText("SEKTORLAR", x + 14, y + 22);
    g.textAlign = "right"; g.fillText("P = bucaq / 360°", x + w - 14, y + 22);
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    sectors.forEach((d, i) => {
        const ry = y + 40 + i * rowH;
        g.fillStyle = SECTOR_COLORS[i]; rr(g, x + 14, ry, 16, 16, 4); g.fill();
        g.font = font(13, 700); g.fillStyle = "#0f172a"; g.textAlign = "left"; g.fillText(SECTOR_NAMES[i], x + 38, ry + 13);
        const c = gcd(d, 360);
        g.textAlign = "right"; g.font = font(13, 800); g.fillText(`${d}° → ${d / c}/${360 / c}`, x + w - 14, ry + 13);
    });
    g.font = font(11, 600); g.fillStyle = "#64748b"; g.textAlign = "left";
    g.fillText("Ağ dəstəkləri dartıb sektorları dəyişin", x + 14, y + 40 + sectors.length * rowH + 4);
}
