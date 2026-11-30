// Toqquşmalar — «Hava yolu» səhnəsinin rəsmləri: yol, arabacıq (təkər, yüklər, tamponlar), lövhələr
// (impuls balansı, enerji balansı), vektor oxları, kütlə mərkəzi nişanı, masadakı düymə.
import {BODY, BUMP_MIN, BUMP_NAT, LEN} from "./collision_model.js";

export const S = 250;            // piksel / metr
export const X0 = 100;           // yolun başlanğıcı (x = 0 m)
export const RAIL = 528;         // relsin üst səviyyəsi (təkərlər burada dayanır)
export const BENCH = 560;
export const DECK = RAIL - 54;   // arabacığın üst səthi
export const SLAB = 10;          // 0,5 kq-lıq lövhənin hündürlüyü
export const MID = RAIL - 34;    // tamponların səviyyəsi
export const WHEEL_R = 11 / S;   // təkərin radiusu, m
export const COLORS = ["#2563eb", "#e11d48", "#7c3aed"];
export const NAMES = ["A", "B", "C"];
export const HEAT = "#f59e0b", CHARGE = "#eab308", VCOL = "#15803d";
export const px = x => X0 + x * S;
export const stackTop = m => DECK - Math.round((m - 0.5) / 0.5) * SLAB;

const BW = BODY * S;             // gövdənin eni (110)
const BMIN = BUMP_MIN * S, BNAT = BUMP_NAT * S;

export function haloText(g, text, x, y, color, size = 11.5, align = "center", weight = 800) {
    g.font = `${weight} ${size}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
    g.textAlign = align; g.lineJoin = "round";
    g.strokeStyle = "rgba(255,255,255,.92)"; g.lineWidth = 3.5; g.strokeText(text, x, y);
    g.fillStyle = color; g.fillText(text, x, y);
}

export function drawTrack(g, kit, {walls}) {
    const {draw} = kit, xa = X0 - 30, xb = px(LEN) + 30;
    g.fillStyle = "rgba(10,20,30,.22)"; g.beginPath(); g.ellipse((xa + xb) / 2, BENCH + 5, (xb - xa) / 2 + 10, 7, 0, 0, 6.283); g.fill();
    for (const fx0 of [px(0.55), px(LEN - 0.55)]) {                  // ayaqlar
        g.fillStyle = "#475569";
        g.beginPath(); g.moveTo(fx0 - 26, BENCH); g.lineTo(fx0 - 12, RAIL + 18); g.lineTo(fx0 + 12, RAIL + 18); g.lineTo(fx0 + 26, BENCH); g.closePath(); g.fill();
        g.fillStyle = "#1e293b"; draw.roundRect(g, fx0 - 32, BENCH - 5, 64, 6, 3); g.fill();
    }
    const beam = g.createLinearGradient(0, RAIL, 0, RAIL + 22);
    beam.addColorStop(0, "#f8fafc"); beam.addColorStop(0.16, "#cbd5e1"); beam.addColorStop(1, "#8492a6");
    g.fillStyle = beam; draw.roundRect(g, xa, RAIL, xb - xa, 22, 4); g.fill();
    g.fillStyle = "rgba(255,255,255,.8)"; g.fillRect(xa + 3, RAIL, xb - xa - 6, 2);
    g.strokeStyle = "rgba(15,23,42,.55)"; g.fillStyle = "#1e293b"; g.lineWidth = 1;
    g.font = draw.font(10, 800); g.textAlign = "center";
    for (let i = 0; i <= LEN * 10; i++) {
        const x = px(i / 10), big = i % 5 === 0;
        g.beginPath(); g.moveTo(x, RAIL + 3); g.lineTo(x, RAIL + (big ? 9 : 6)); g.stroke();
        if (big) g.fillText((i / 10).toString().replace(".", ",") + (i === LEN * 10 ? " m" : ""), x, RAIL + 19);
    }
    for (const side of [-1, 1]) {                                     // uc tamponu / tutucu
        const x = side < 0 ? px(0) : px(LEN);
        if (walls) {
            g.fillStyle = "#334155"; draw.roundRect(g, side < 0 ? x - 20 : x + 6, RAIL - 66, 14, 68, 4); g.fill();
            g.fillStyle = "#94a3b8"; g.fillRect(side < 0 ? x - 6 : x + 2, MID - 3, 4, 6);
            g.fillStyle = "#dc2626"; draw.roundRect(g, side < 0 ? x - 4 : x, MID - 22, 4, 44, 2); g.fill();
            g.fillStyle = "rgba(255,255,255,.5)"; g.fillRect(side < 0 ? x - 3 : x + 1, MID - 18, 1, 36);
        } else {
            const cx = side < 0 ? x - 26 : x;
            g.fillStyle = "#fde68a"; draw.roundRect(g, cx, RAIL - 64, 26, 66, 8); g.fill();
            g.strokeStyle = "#d9a441"; g.lineWidth = 1.5; g.stroke();
            g.fillStyle = "rgba(180,120,20,.35)";
            for (let k = 0; k < 12; k++) { g.beginPath(); g.arc(cx + 7 + (k % 3) * 6, RAIL - 55 + Math.floor(k / 3) * 15 + (k % 2) * 4, 1.6, 0, 6.283); g.fill(); }
        }
    }
}

/** 0,5 kq-lıq polad lövhələr (n ədəd), alt səviyyə y. */
export function drawSlabs(g, x, y, n, w = 88, alpha = 1) {
    g.globalAlpha = alpha;
    for (let k = 0; k < n; k++) {
        const sy = y - (k + 1) * SLAB, ww = w - (k % 2) * 6;
        const grad = g.createLinearGradient(0, sy, 0, sy + SLAB);
        grad.addColorStop(0, "#e2e8f0"); grad.addColorStop(0.45, "#94a3b8"); grad.addColorStop(1, "#64748b");
        g.fillStyle = grad; g.beginPath(); g.roundRect(x - ww / 2, sy, ww, SLAB - 0.8, 2.5); g.fill();
        g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(x - ww / 2 + 3, sy + 1, ww - 6, 1.2);
        g.fillStyle = "rgba(15,23,42,.35)"; g.fillRect(x - 4, sy + 2.5, 8, SLAB - 5);
    }
    g.globalAlpha = 1;
}

function bumper(g, x, side, len, kind) {
    // x — gövdənin ucu; side: −1 sol, +1 sağ; len — tamponun cari uzunluğu (piksel)
    const y = MID, tip = x + side * len, squash = 1 - (len - BMIN) / (BNAT - BMIN);
    if (kind === "inelastic" || kind === "partial") {
        const ry = (kind === "inelastic" ? 14 : 13) * (1 + squash * 0.5);
        const grad = g.createLinearGradient(0, y - ry, 0, y + ry);
        if (kind === "inelastic") { grad.addColorStop(0, "#f0abfc"); grad.addColorStop(1, "#a21caf"); }
        else { grad.addColorStop(0, "#64748b"); grad.addColorStop(1, "#1e293b"); }
        g.fillStyle = grad;
        g.beginPath(); g.ellipse(x, y, len, ry, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2, side > 0 ? Math.PI / 2 : -Math.PI / 2); g.closePath(); g.fill();
        g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.ellipse(x + side * len * 0.4, y - ry * 0.45, len * 0.28, ry * 0.2, 0, 0, 6.283); g.fill();
        return;
    }
    g.strokeStyle = "#475569"; g.lineWidth = 2; g.lineJoin = "round";
    g.beginPath(); g.moveTo(x, y);
    const turns = 5, inner = Math.max(1, len - 3.5);
    for (let k = 1; k <= turns * 2; k++) g.lineTo(x + side * (inner * k) / (turns * 2), y + (k === turns * 2 ? 0 : k % 2 ? -9 : 9));
    g.stroke();
    g.fillStyle = "#1e293b"; g.beginPath(); g.roundRect(Math.min(tip, tip - side * 3.5), y - 13, 3.5, 26, 1.5); g.fill();
}

/**
 * Arabacıq. o: {x (piksel, mərkəz), m, color, name, wheel (rad), kind, lenL, lenR (tampon uzunluqları, piksel),
 *   v (m/s — hərəkət izi üçün), heatL, heatR (0..1), hovered, held, flash}
 */
export function drawCart(g, kit, o) {
    const {draw, fx} = kit, x = o.x;
    g.fillStyle = "rgba(10,20,30,.25)"; g.beginPath(); g.ellipse(x, RAIL + 1, BW / 2 + 6, 3.5, 0, 0, 6.283); g.fill();
    const speed = Math.abs(o.v || 0);
    if (speed > 1.1) {                                               // sürət izləri
        const dir = Math.sign(o.v), top = stackTop(o.m);
        g.lineCap = "round";
        for (let k = 0; k < 6; k++) {
            const yy = top + 6 + ((RAIL - 16 - top) * k) / 5, len = (22 + 18 * ((k * 7) % 5)) * Math.min(2.4, speed / 1.4);
            g.strokeStyle = fx.rgba(o.color, 0.12 + 0.05 * (k % 3)); g.lineWidth = 3.5;
            g.beginPath(); g.moveTo(x - dir * (BW / 2 + 10), yy); g.lineTo(x - dir * (BW / 2 + 10 + len), yy); g.stroke();
        }
    }
    bumper(g, x - BW / 2, -1, o.lenL, o.kind);
    bumper(g, x + BW / 2, 1, o.lenR, o.kind);
    for (const [hx, heat] of [[x - BW / 2 - o.lenL, o.heatL], [x + BW / 2 + o.lenR, o.heatR]]) {
        if (!(heat > 0.02)) continue;
        const r = 30 + 36 * heat, grad = g.createRadialGradient(hx, MID, 0, hx, MID, r);
        grad.addColorStop(0, `rgba(255,236,170,${0.85 * heat})`); grad.addColorStop(0.4, `rgba(249,115,22,${0.55 * heat})`); grad.addColorStop(1, "rgba(249,115,22,0)");
        g.globalCompositeOperation = "lighter"; g.fillStyle = grad; g.beginPath(); g.arc(hx, MID, r, 0, 6.283); g.fill();
        g.globalCompositeOperation = "source-over";
    }
    // gövdə
    const body = g.createLinearGradient(0, DECK, 0, RAIL - 14);
    body.addColorStop(0, fx.mix(o.color, "#ffffff", 0.3)); body.addColorStop(0.5, o.color); body.addColorStop(1, fx.mix(o.color, "#000000", 0.35));
    g.fillStyle = body; draw.roundRect(g, x - BW / 2, DECK, BW, 40, 8); g.fill();
    g.fillStyle = "rgba(255,255,255,.4)"; draw.roundRect(g, x - BW / 2 + 5, DECK + 2.5, BW - 10, 3.5, 2); g.fill();
    g.fillStyle = "rgba(15,23,42,.35)"; g.fillRect(x - BW / 2 + 7, RAIL - 18, BW - 14, 3.5);
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(x - 33, DECK + 20, 12.5, 0, 6.283); g.fill();
    g.fillStyle = o.color; g.font = draw.font(16, 900); g.textAlign = "center"; g.fillText(o.name, x - 33, DECK + 25.5);
    g.fillStyle = "#ffffff"; g.font = draw.font(14.5, 800); g.textAlign = "left";
    g.fillText(`${kit.fmt(o.m, 1)} kq`, x - 15, DECK + 25);
    drawSlabs(g, x, DECK, Math.round((o.m - 0.5) / 0.5));
    for (const wx of [x - 34, x + 34]) {                             // təkərlər
        const wy = RAIL - 11;
        g.fillStyle = "#0f172a"; g.beginPath(); g.arc(wx, wy, 11, 0, 6.283); g.fill();
        g.fillStyle = "#cbd5e1"; g.beginPath(); g.arc(wx, wy, 6.5, 0, 6.283); g.fill();
        g.strokeStyle = "#475569"; g.lineWidth = 1.8;
        for (let k = 0; k < 3; k++) {
            const a = o.wheel + (k * Math.PI) / 3;
            g.beginPath(); g.moveTo(wx - Math.cos(a) * 6.5, wy - Math.sin(a) * 6.5); g.lineTo(wx + Math.cos(a) * 6.5, wy + Math.sin(a) * 6.5); g.stroke();
        }
        g.fillStyle = "#0f172a"; g.beginPath(); g.arc(wx, wy, 2, 0, 6.283); g.fill();
    }
    if (o.flash > 0) { g.fillStyle = `rgba(255,255,255,${0.55 * o.flash})`; draw.roundRect(g, x - BW / 2, DECK, BW, 40, 8); g.fill(); }
    if (o.hovered || o.held) draw.grabHalo(g, x, MID, 76, !!o.held);
}

/** Arabacığın üstündə v və p oxları + qiymətlər. planned — hələ buraxılmayıb (qırıq xətt). */
export function drawVectors(g, kit, o) {
    const {draw, fmt} = kit, top = stackTop(o.m), x = o.x;
    let y = top - 16;
    if (o.showV) {
        const len = o.v * 40;
        g.setLineDash(o.planned ? [6, 5] : []);
        if (Math.abs(len) > 3) draw.arrow(g, x, y, x + len, y, VCOL, 3.2);
        g.setLineDash([]);
        haloText(g, `v = ${fmt(o.v, 2)} m/s`, x, y - 9, VCOL);
        y -= 34;
    }
    if (o.showP) {
        const len = Math.sign(o.p) * Math.min(210, Math.abs(o.p) * 24);
        if (Math.abs(len) > 3) {
            const dir = Math.sign(len), tip = x + len;
            g.fillStyle = o.color; g.globalAlpha = o.planned ? 0.6 : 0.95;
            g.beginPath();
            g.moveTo(x, y - 4); g.lineTo(tip - dir * Math.min(12, Math.abs(len)), y - 4); g.lineTo(tip - dir * Math.min(12, Math.abs(len)), y - 9);
            g.lineTo(tip, y); g.lineTo(tip - dir * Math.min(12, Math.abs(len)), y + 9); g.lineTo(tip - dir * Math.min(12, Math.abs(len)), y + 4); g.lineTo(x, y + 4);
            g.closePath(); g.fill(); g.globalAlpha = 1;
        }
        haloText(g, `p = ${fmt(o.p, 2)} kq·m/s`, x, y - 13, o.color, 11);
    }
}

function panel(g, kit, r, title, right, rightColor) {
    const {draw} = kit;
    g.fillStyle = "rgba(15,23,42,.10)"; draw.roundRect(g, r.x + 3, r.y + 5, r.w, r.h, 14); g.fill();
    g.fillStyle = "rgba(255,255,255,.96)"; draw.roundRect(g, r.x, r.y, r.w, r.h, 14); g.fill();
    g.strokeStyle = "rgba(15,23,42,.14)"; g.lineWidth = 1; g.stroke();
    g.font = draw.font(13.5, 800); g.fillStyle = "#0f172a"; g.textAlign = "left"; g.fillText(title, r.x + 14, r.y + 24);
    if (right) { g.font = draw.font(12.5, 800); g.fillStyle = rightColor || "#475569"; g.textAlign = "right"; g.fillText(right, r.x + r.w - 14, r.y + 24); }
}

/** İmpuls balansı: hər sətirdə p-lər «ucdan-uca» düzülür; Σp nişanı hər iki sətirdə eyni yerdə olmalıdır. */
export function momentumBoard(g, kit, r, d) {
    const {draw, fmt} = kit;
    const sums = d.rows.map(row => (row.parts ? row.parts.reduce((s, p) => s + p.v, 0) : null));
    const ok = sums[1] != null && Math.abs(sums[0] - sums[1]) < 5e-3;
    panel(g, kit, r, "İmpuls balansı", sums[1] == null ? "toqquşma gözlənilir" : ok ? "Σp əvvəl = Σp sonra ✓" : "xarici qüvvə var", ok ? "#15803d" : "#94a3b8");
    const bx0 = r.x + 62, bx1 = r.x + r.w - 16;
    let lo = 0, hi = 0;
    for (const row of d.rows) { let c = 0; for (const p of row.parts || []) { c += p.v; lo = Math.min(lo, c); hi = Math.max(hi, c); } }
    const span = Math.max(2, hi - lo), pad = span * 0.08;
    const X = v => bx0 + ((v - lo + pad) / (span + 2 * pad)) * (bx1 - bx0);
    g.strokeStyle = "#94a3b8"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(X(0), r.y + 38); g.lineTo(X(0), r.y + r.h - 34); g.stroke();
    g.font = draw.font(10, 700); g.fillStyle = "#64748b"; g.textAlign = "center"; g.fillText("0", X(0), r.y + r.h - 22);
    d.rows.forEach((row, ri) => {
        const cy = r.y + 68 + ri * 58;
        g.font = draw.font(12, 800); g.fillStyle = "#334155"; g.textAlign = "left"; g.fillText(row.label, r.x + 14, cy + 4);
        if (!row.parts) {
            g.setLineDash([5, 5]); g.strokeStyle = "#cbd5e1"; g.lineWidth = 1.5; draw.roundRect(g, bx0, cy - 16, bx1 - bx0, 32, 8); g.stroke(); g.setLineDash([]);
            return;
        }
        let c = 0;
        const n = row.parts.length;
        row.parts.forEach((p, k) => {
            const y = cy + (k - (n - 1) / 2) * 13, a = X(c), b = X(c + p.v), dir = Math.sign(b - a) || 1, head = Math.min(10, Math.abs(b - a));
            g.fillStyle = p.color;
            if (Math.abs(b - a) < 2) { g.beginPath(); g.arc(a, y, 3.5, 0, 6.283); g.fill(); }
            else {
                g.beginPath(); g.moveTo(a, y - 4.5); g.lineTo(b - dir * head, y - 4.5); g.lineTo(b - dir * head, y - 8); g.lineTo(b, y);
                g.lineTo(b - dir * head, y + 8); g.lineTo(b - dir * head, y + 4.5); g.lineTo(a, y + 4.5); g.closePath(); g.fill();
            }
            if (Math.abs(b - a) > 46) { g.font = draw.font(9.5, 800); g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(`${p.name} ${fmt(p.v, 2)}`, (a + b) / 2 - dir * 3, y + 3.2); }
            c += p.v;
        });
        const sx = X(sums[ri]);
        g.fillStyle = "#0f172a"; g.beginPath(); g.moveTo(sx, cy + 21); g.lineTo(sx - 6, cy + 30); g.lineTo(sx + 6, cy + 30); g.closePath(); g.fill();
        const right = sx > (bx0 + bx1) / 2;
        g.font = draw.font(11, 800); g.textAlign = right ? "right" : "left";
        g.fillText(`Σp = ${fmt(sums[ri], 2)}`, sx + (right ? -10 : 10), cy + 31);
    });
    if (sums[0] != null) {
        const sx = X(sums[0]);
        g.setLineDash([4, 4]); g.strokeStyle = ok ? "#16a34a" : "#64748b"; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(sx, r.y + 40); g.lineTo(sx, r.y + r.h - 36); g.stroke(); g.setLineDash([]);
    }
    g.font = draw.font(10.5, 700); g.fillStyle = "#64748b"; g.textAlign = "right"; g.fillText("p, kq·m/s  →  (+)", r.x + r.w - 14, r.y + r.h - 10);
    g.textAlign = "left"; g.fillText(d.note || "", r.x + 14, r.y + r.h - 10);
}

/** Enerji balansı: Eₖ-lər yığma zolaqda; itən hissə — istilik/deformasiya (zolaqlı), partlayışda — yay enerjisi. */
export function energyBoard(g, kit, r, d) {
    const {draw, fmt} = kit;
    panel(g, kit, r, "Enerji balansı", d.right || "", d.rightColor);
    const bx0 = r.x + 62, bx1 = r.x + r.w - 76;
    const total = Math.max(0.05, ...d.rows.map(row => (row.parts || []).reduce((s, p) => s + p.v, 0)));
    d.rows.forEach((row, ri) => {
        const cy = r.y + 64 + ri * 54;
        g.font = draw.font(12, 800); g.fillStyle = "#334155"; g.textAlign = "left"; g.fillText(row.label, r.x + 14, cy + 4);
        g.fillStyle = "#eef2f7"; draw.roundRect(g, bx0, cy - 14, bx1 - bx0, 28, 6); g.fill();
        if (!row.parts) return;
        let c = 0, sum = 0;
        g.save(); draw.roundRect(g, bx0, cy - 14, bx1 - bx0, 28, 6); g.clip();
        for (const p of row.parts) {
            const a = bx0 + (c / total) * (bx1 - bx0), w = (p.v / total) * (bx1 - bx0);
            g.fillStyle = p.color; g.fillRect(a, cy - 14, w, 28);
            if (p.hatch) {
                g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2;
                for (let hx = a - 28; hx < a + w; hx += 9) { if (hx + 28 < a) continue; g.beginPath(); g.moveTo(Math.max(a, hx), cy + 14 - (Math.max(a, hx) - hx)); g.lineTo(Math.min(a + w, hx + 28), cy + 14 - (Math.min(a + w, hx + 28) - hx)); g.stroke(); }
            }
            if (w > 40) { g.font = draw.font(10.5, 800); g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(fmt(p.v, 2), a + w / 2, cy + 4); }
            if (w > 1) { g.fillStyle = "rgba(255,255,255,.9)"; g.fillRect(a + w - 1, cy - 14, 1, 28); }
            c += p.v; if (!p.hatch && !p.pot) sum += p.v;
        }
        g.restore();
        g.font = draw.font(11, 800); g.fillStyle = "#0f172a"; g.textAlign = "left";
        g.fillText(`ΣEₖ ${fmt(sum, 2)} C`, bx1 + 8, cy + 4);
    });
    let lx = r.x + 14;
    g.font = draw.font(10.5, 700); g.textAlign = "left";
    for (const it of d.legend) {
        g.fillStyle = it.color; draw.roundRect(g, lx, r.y + r.h - 20, 10, 10, 3); g.fill();
        g.fillStyle = "#475569"; g.fillText(it.label, lx + 14, r.y + r.h - 11);
        lx += 22 + g.measureText(it.label).width;
    }
}

/** Kütlə mərkəzi nişanı (dördə bölünmüş dairə) + bərabər zaman aralıqlı izlər. */
export function drawCom(g, kit, x, ghosts, label) {
    g.fillStyle = "rgba(15,23,42,.35)";
    for (const gx of ghosts) { g.beginPath(); g.moveTo(gx, RAIL + 2); g.lineTo(gx - 4, RAIL - 5); g.lineTo(gx + 4, RAIL - 5); g.closePath(); g.fill(); }
    g.setLineDash([3, 4]); g.strokeStyle = "rgba(15,23,42,.45)"; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(x, RAIL - 96); g.lineTo(x, RAIL + 10); g.stroke(); g.setLineDash([]);
    const y = RAIL + 11, rr = 8.5;
    g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, rr, 0, 6.283); g.fill();
    g.fillStyle = "#0f172a";
    g.beginPath(); g.moveTo(x, y); g.arc(x, y, rr, -Math.PI / 2, 0); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x, y); g.arc(x, y, rr, Math.PI / 2, Math.PI); g.closePath(); g.fill();
    g.strokeStyle = "#0f172a"; g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, rr, 0, 6.283); g.stroke();
    kit.draw.tag(g, label, x, BENCH + 13, {size: 11, bg: "rgba(15,23,42,.86)", color: "#f8fafc", border: "rgba(255,255,255,.15)"});
}

/** Masanın ön üzündəki iri düymə. kind: "go" | "boom" | "back". */
export function benchButton(g, kit, r, label, kind, {hovered, pulse}) {
    const {draw, fx} = kit;
    const base = kind === "boom" ? "#dc2626" : kind === "back" ? "#475569" : "#16a34a";
    g.fillStyle = "#0b1220"; draw.roundRect(g, r.x - 8, r.y - 6, r.w + 16, r.h + 18, 16); g.fill();
    if (pulse > 0) { g.strokeStyle = fx.rgba(base, 0.55 * pulse); g.lineWidth = 3 + 5 * (1 - pulse); draw.roundRect(g, r.x - 12 - 8 * (1 - pulse), r.y - 10 - 8 * (1 - pulse), r.w + 24 + 16 * (1 - pulse), r.h + 26 + 16 * (1 - pulse), 22); g.stroke(); }
    g.fillStyle = fx.mix(base, "#000000", 0.45); draw.roundRect(g, r.x, r.y + 5, r.w, r.h, 12); g.fill();
    const top = g.createLinearGradient(0, r.y, 0, r.y + r.h);
    top.addColorStop(0, fx.mix(base, "#ffffff", hovered ? 0.4 : 0.25)); top.addColorStop(1, base);
    g.fillStyle = top; draw.roundRect(g, r.x, r.y + (hovered ? 1 : 0), r.w, r.h, 12); g.fill();
    g.fillStyle = "rgba(255,255,255,.35)"; draw.roundRect(g, r.x + 8, r.y + 4, r.w - 16, 5, 3); g.fill();
    g.font = draw.font(17, 900); g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 7);
}

/** Partlayışdan əvvəl: arabacıqların arasında sıxılmış yay + atımlıq kapsulu (yanıb-sönən fitil). */
export function drawCharge(g, kit, x, t, energy) {
    const y = MID, k = 0.5 + 0.5 * Math.sin(t * 7);
    const grad = g.createRadialGradient(x, y - 24, 0, x, y - 24, 30 + energy);
    grad.addColorStop(0, `rgba(253,224,71,${0.5 + 0.3 * k})`); grad.addColorStop(1, "rgba(253,224,71,0)");
    g.globalCompositeOperation = "lighter"; g.fillStyle = grad; g.beginPath(); g.arc(x, y - 24, 30 + energy, 0, 6.283); g.fill();
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#b91c1c"; kit.draw.roundRect(g, x - 9, y - 34, 18, 26, 5); g.fill();
    g.fillStyle = "#fecaca"; g.fillRect(x - 9, y - 26, 18, 3);
    g.strokeStyle = "#78350f"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 34); g.quadraticCurveTo(x + 8, y - 46, x + 3, y - 52); g.stroke();
    g.fillStyle = `rgba(255,${180 + 60 * k},60,1)`; g.beginPath(); g.arc(x + 3, y - 53, 2.5 + 2 * k, 0, 6.283); g.fill();
    g.fillStyle = "#0f172a"; g.fillRect(x - 2, y - 8, 4, 16);
}
