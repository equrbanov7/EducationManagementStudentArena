// Riyaziyyat · Vahid çevrə — «Çevrilmələr» və «Dalğanı tut» rejimlərinin qrafiki:
// y = A·sin(ωx + φ) + D. Tutacaqlar: zirvə (A və φ), növbəti zirvə (period → ω),
// orta xətt (D), əyrinin özü (φ və D birlikdə), marker (fırlanan vektorla əlaqə).
// Zirvə: ωx + φ = π/2 + 2πk → x = (π/2 − φ + 2πk)/ω, y = D + A.
import {COLORS as K, TAU, eqText, fmtN, fmtS, font, period, piFrac, shiftOf, shiftText, waveY} from "./unitcircle_math.js";
import {arrowHead, card, dot, pill, rr, seg} from "./unitcircle_draw.js";

export const WP = {x: 40, y: 34, w: 1120, h: 490};
export const XMIN = -Math.PI, XMAX = 3 * Math.PI;
const KX = WP.w / (XMAX - XMIN), KY = 46;
const SX0 = WP.x - XMIN * KX, SY0 = WP.y + WP.h / 2;
export const wsx = x => SX0 + x * KX;
export const wsy = y => SY0 - y * KY;
export const wx = sx => (sx - SX0) / KX;
export const wy = sy => (SY0 - sy) / KY;
export const inWave = p => p.x >= WP.x && p.x <= WP.x + WP.w && p.y >= WP.y && p.y <= WP.y + WP.h;

/** Zirvə nöqtəsinin x-i (near-a ən yaxın). */
export function peakX(p, near = Math.PI) {
    const T = period(p), base = (Math.PI / 2 - p.phi) / p.w;
    return base + Math.round((near - base) / T) * T;
}
/** Periodu göstərən ikinci tutacaq: növbəti/əvvəlki zirvə, sığmazsa çökək (yarım period). */
export function periodHandle(p, xp, side = 1) {
    const T = period(p) * (side < 0 ? -1 : 1);
    for (const [x, mult] of [[xp + T, 1], [xp - T, 1], [xp + T / 2, 0.5], [xp - T / 2, 0.5]]) {
        if (x > XMIN + 0.08 && x < XMAX - 0.08) return {x, mult, y: waveY(p, x)};
    }
    return null;
}

export function pickWave(pt, s) {
    if (!inWave(pt)) return null;
    const p = s.p, xp = s.grabPeak ?? peakX(p);
    const ph = {x: wsx(xp), y: wsy(p.D + p.A)};
    if (Math.hypot(pt.x - ph.x, pt.y - ph.y) < 18) return {kind: "peak"};
    const ph2 = periodHandle(p, xp, s.perSide);
    if (ph2 && Math.hypot(pt.x - wsx(ph2.x), pt.y - wsy(ph2.y)) < 18) return {kind: "period", mult: ph2.mult, xp};
    const mg = {x: WP.x + WP.w - 72, y: wsy(p.D)};
    if (Math.abs(pt.x - mg.x) < 44 && Math.abs(pt.y - mg.y) < 16) return {kind: "mid"};
    const mk = {x: wsx(s.wx), y: wsy(waveY(p, s.wx))};
    if (Math.hypot(pt.x - mk.x, pt.y - mk.y) < 14 || (Math.abs(pt.x - mk.x) < 8 && pt.y > WP.y + WP.h - 26)) return {kind: "marker"};
    // əyriyə məsafə (yaxın nümunələr üzrə)
    let best = Infinity;
    for (let dx = -24; dx <= 24; dx += 3) {
        const x = wx(pt.x + dx), d = Math.hypot(dx, wsy(waveY(p, x)) - pt.y);
        if (d < best) best = d;
    }
    if (best < 12) return {kind: "curve"};
    if (Math.abs(pt.y - wsy(p.D)) < 7) return {kind: "mid"};
    return null;
}

function plot(g, fn, color, lw, dash) {
    g.strokeStyle = color; g.lineWidth = lw; g.setLineDash(dash || []); g.lineJoin = "round";
    g.beginPath();
    const n = 560;
    for (let i = 0; i <= n; i++) { const x = XMIN + (XMAX - XMIN) * i / n, sx = wsx(x), sy = wsy(fn(x)); i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); }
    g.stroke(); g.setLineDash([]);
}
function dim(g, x1, y1, x2, y2, color) {
    g.strokeStyle = color; g.lineWidth = 1.8; seg(g, x1, y1, x2, y2);
    const a = Math.atan2(y2 - y1, x2 - x1);
    arrowHead(g, x2, y2, a, 9, color); arrowHead(g, x1, y1, a + Math.PI, 9, color);
}

export function drawWave(g, s) {
    const {p, hover, active, target, solvedFlash} = s;
    const P = WP, hv = k => hover?.kind === k || active?.kind === k;
    g.save();
    g.fillStyle = "rgba(239,246,255,.5)"; rr(g, P.x, P.y, P.w, P.h, 10); g.fill();
    g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip();
    // tor
    g.lineWidth = 1;
    for (let k = -4; k <= 12; k++) {
        const x = wsx(k * Math.PI / 4);
        g.strokeStyle = k % 2 === 0 ? K.grid : "rgba(100,116,139,.07)"; seg(g, x, P.y, x, P.y + P.h);
    }
    for (let v = -5; v <= 5; v++) { g.strokeStyle = K.grid; seg(g, P.x, wsy(v), P.x + P.w, wsy(v)); }
    g.strokeStyle = "#334155"; g.lineWidth = 1.6;
    seg(g, P.x, wsy(0), P.x + P.w, wsy(0)); seg(g, wsx(0), P.y, wsx(0), P.y + P.h);
    g.font = font(11.5, 700); g.fillStyle = "#475569"; g.textAlign = "center";
    for (let k = -1; k <= 5; k++) { if (k) g.fillText(piFrac(k * Math.PI / 2), wsx(k * Math.PI / 2), wsy(0) + 17); }
    g.textAlign = "right"; g.font = font(11, 600); g.fillStyle = "#64748b";
    for (let v = -5; v <= 5; v++) if (v) g.fillText(String(v).replace("-", "−"), wsx(0) - 6, wsy(v) + 4);
    g.font = font(13, 700); g.fillStyle = "#334155"; g.textAlign = "left";
    g.fillText("x", P.x + P.w - 16, wsy(0) - 8); g.fillText("y", wsx(0) + 8, P.y + 16);
    // amplituda zolağı
    const top = wsy(p.D + Math.abs(p.A)), bot = wsy(p.D - Math.abs(p.A));
    g.fillStyle = "rgba(124,58,237,.06)"; g.fillRect(P.x, top, P.w, bot - top);
    g.setLineDash([2, 6]); g.strokeStyle = "rgba(124,58,237,.35)"; g.lineWidth = 1;
    seg(g, P.x, top, P.x + P.w, top); seg(g, P.x, bot, P.x + P.w, bot); g.setLineDash([]);
    if (s.show.base) plot(g, Math.sin, "rgba(100,116,139,.55)", 1.6, [4, 6]);
    if (target) plot(g, x => waveY(target, x), solvedFlash > 0 ? "#16a34a" : K.target, 4, [12, 9]);
    // orta xətt
    const my = wsy(p.D);
    g.setLineDash([9, 6]); g.strokeStyle = hv("mid") ? "#334155" : "rgba(71,85,105,.75)"; g.lineWidth = hv("mid") ? 2.4 : 1.6;
    seg(g, P.x, my, P.x + P.w, my); g.setLineDash([]);
    // əyri
    if (hv("curve")) plot(g, x => waveY(p, x), "rgba(124,58,237,.18)", 12);
    if (solvedFlash > 0) plot(g, x => waveY(p, x), `rgba(22,163,74,${Math.min(0.35, solvedFlash * 0.3)})`, 16);
    plot(g, x => waveY(p, x), K.wave, 3.6);
    // faza sürüşməsi: ωx + φ = 0 olan nöqtə
    const x0 = shiftOf(p);
    if (Math.abs(p.phi) > 1e-9 && x0 > XMIN && x0 < XMAX) {
        g.strokeStyle = "#0284c7"; g.lineWidth = 2;
        if (Math.abs(x0) * KX > 14) { dim(g, wsx(0), my + 22, wsx(x0), my + 22, "#0284c7"); }
        g.beginPath(); g.arc(wsx(x0), my, 5.5, 0, TAU); g.fillStyle = "#fff"; g.fill(); g.strokeStyle = "#0284c7"; g.lineWidth = 2.2; g.stroke();
        pill(g, `x₀ = −φ/ω = ${shiftText(p)}`, (wsx(0) + wsx(x0)) / 2, my + 42, {size: 12, color: "#075985", bg: "#f0f9ff", border: "#bae6fd"});
    }
    // marker
    const mx = wsx(s.wx), myv = waveY(p, s.wx), mpy = wsy(myv);
    g.strokeStyle = "rgba(15,23,42,.3)"; g.lineWidth = 1.2; seg(g, mx, P.y, mx, P.y + P.h);
    g.fillStyle = hv("marker") ? "#0f172a" : "#334155";
    g.beginPath(); g.moveTo(mx, P.y + P.h - 14); g.lineTo(mx - 8, P.y + P.h - 2); g.lineTo(mx + 8, P.y + P.h - 2); g.closePath(); g.fill();
    dot(g, mx, mpy, 7, K.sin, "#fff", 2.5);
    pill(g, `(${fmtN(s.wx, 2)}; ${fmtN(myv, 2)})`, mx + (mx < P.x + P.w - 150 ? 12 : -12), mpy - 20, {size: 11.5, align: mx < P.x + P.w - 150 ? "left" : "right"});
    // zirvə + period ölçüləri
    const xp = s.grabPeak ?? peakX(p), hx = wsx(xp), hy = wsy(p.D + p.A);
    if (Math.abs(p.A) * KY > 18) {
        dim(g, hx - 26, my, hx - 26, hy, K.angle);
        pill(g, `A = ${fmtS(p.A, 2)}`, hx - 32, (my + hy) / 2, {size: 12.5, align: "right", color: "#92400e", bg: "#fffbeb", border: "#fcd34d"});
    }
    const h2 = periodHandle(p, xp, s.perSide);
    if (h2) {
        const yy = wsy(p.D + Math.abs(p.A)) - 26;
        const a = Math.min(xp, h2.x), b = Math.max(xp, h2.x);
        g.setLineDash([3, 4]); g.strokeStyle = "rgba(124,58,237,.45)"; g.lineWidth = 1.2;
        seg(g, wsx(a), yy - 8, wsx(a), wsy(waveY(p, a))); seg(g, wsx(b), yy - 8, wsx(b), wsy(waveY(p, b))); g.setLineDash([]);
        dim(g, wsx(a), yy, wsx(b), yy, "#6d28d9");
        pill(g, `${h2.mult === 1 ? "T" : "T/2"} = ${h2.mult === 1 ? periodText(p) : halfText(p)}`, (wsx(a) + wsx(b)) / 2, yy - 14, {size: 12.5, color: "#4c1d95", bg: "#f5f3ff", border: "#ddd6fe"});
        const px2 = wsx(h2.x), py2 = wsy(h2.y);
        if (hv("period")) { g.fillStyle = "rgba(124,58,237,.18)"; g.beginPath(); g.arc(px2, py2, 18, 0, TAU); g.fill(); }
        g.fillStyle = "#6d28d9"; g.beginPath(); g.moveTo(px2, py2 - 10); g.lineTo(px2 + 10, py2); g.lineTo(px2, py2 + 10); g.lineTo(px2 - 10, py2); g.closePath(); g.fill();
        g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.stroke();
    }
    if (hv("peak")) { g.fillStyle = "rgba(217,119,6,.2)"; g.beginPath(); g.arc(hx, hy, 19, 0, TAU); g.fill(); }
    dot(g, hx, hy, 10, K.angle, "#fff", 3);
    g.font = font(10, 900); g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText("A", hx, hy + 3.5);
    // orta xətt tutacağı
    const gxm = P.x + P.w - 72;
    pill(g, `y = ${fmtS(p.D, 2)}`, gxm, my, {size: 12, color: "#fff", bg: hv("mid") ? "#1e293b" : "#475569", border: null});
    g.restore();
    g.strokeStyle = "rgba(15,23,42,.14)"; g.lineWidth = 1; rr(g, P.x, P.y, P.w, P.h, 10); g.stroke();
}
const periodText = p => piFrac(period(p), 12) ?? fmtS(period(p), 2);
const halfText = p => piFrac(period(p) / 2, 12) ?? fmtS(period(p) / 2, 2);

/** Alt kartlar: funksiya, parametrlərin mənası, fırlanan vektor və ya uyğunluq. */
export function drawWaveCards(g, s) {
    const {p, target, mode, match} = s, y = 546, h = 132;
    card(g, 32, y, 470, h, mode === "match" ? "Sizin dalğanız" : "Funksiya", K.wave);
    g.textAlign = "left"; g.font = font(25, 800); g.fillStyle = K.wave;
    g.fillText(eqText(p), 50, y + 62);
    g.font = font(14, 700);
    if (mode === "match" && target) {
        g.fillStyle = K.target;
        g.fillText(match.solved ? `Hədəf: ${eqText(target)}` : "Hədəf: y = ?   (qırıq yaşıl xətt)", 50, y + 94);
    } else { g.fillStyle = "#64748b"; g.fillText("Əsas funksiya: y = sin x  (A = 1, ω = 1, φ = 0, D = 0)", 50, y + 94); }
    g.font = font(12, 600); g.fillStyle = "#64748b";
    g.fillText(`Qiymətlər çoxluğu: [${fmtS(p.D - Math.abs(p.A), 2)}; ${fmtS(p.D + Math.abs(p.A), 2)}]`, 50, y + 118);

    card(g, 516, y, 360, h, "Parametrlərin mənası", K.angle);
    const rows = [
        [K.angle, `|A| = ${fmtS(Math.abs(p.A), 2)}`, p.A < 0 ? "amplituda, A < 0 → əks olunma" : "amplituda — hündürlük"],
        ["#6d28d9", `T = 2π/ω = ${periodText(p)}`, "period"],
        ["#0284c7", `x₀ = −φ/ω = ${shiftText(p)}`, shiftOf(p) > 1e-9 ? "sağa sürüşmə" : shiftOf(p) < -1e-9 ? "sola sürüşmə" : "sürüşmə yoxdur"],
        ["#475569", `D = ${fmtS(p.D, 2)}`, "orta xətt — şaquli sürüşmə"],
    ];
    rows.forEach(([c, a, b], i) => {
        const yy = y + 46 + i * 23;
        g.fillStyle = c; g.beginPath(); g.arc(538, yy - 4, 5, 0, TAU); g.fill();
        g.font = font(13.5, 800); g.fillStyle = K.ink; g.textAlign = "left"; g.fillText(a, 550, yy);
        g.font = font(12, 600); g.fillStyle = "#64748b"; g.fillText(b, 716, yy);
    });

    if (mode === "match") return matchCard(g, s, y, h);
    card(g, 890, y, 278, h, "Fırlanan vektor", K.sin);
    const cx = 956, cy = y + 76, rmax = 46, r = Math.max(8, rmax * Math.min(1, Math.abs(p.A) / 3));
    const arg = p.w * s.wx + p.phi, a = p.A < 0 ? arg + Math.PI : arg;
    g.strokeStyle = "#cbd5e1"; g.lineWidth = 1; seg(g, cx - rmax - 6, cy, cx + rmax + 6, cy); seg(g, cx, cy - rmax - 6, cx, cy + rmax + 6);
    g.strokeStyle = "#475569"; g.lineWidth = 1.6; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
    const vx = cx + Math.cos(a) * r, vy = cy - Math.sin(a) * r;
    g.strokeStyle = K.sin; g.lineWidth = 5; g.lineCap = "round"; seg(g, vx, cy, vx, vy); g.lineCap = "butt";
    g.strokeStyle = K.ink; g.lineWidth = 2.2; seg(g, cx, cy, vx, vy);
    dot(g, vx, vy, 5, K.point, "#fff", 2);
    g.font = font(12, 700); g.fillStyle = K.ink; g.textAlign = "left";
    g.fillText(`ωx + φ = ${fmtN(arg, 2)} rad`, 1018, y + 52);
    g.fillText(`A·sin(ωx + φ) = ${fmtN(p.A * Math.sin(arg), 2)}`, 1018, y + 74);
    g.font = font(11.5, 600); g.fillStyle = "#64748b";
    g.fillText("Radius = |A|, sürət = ω,", 1018, y + 98);
    g.fillText("başlanğıc bucaq = φ", 1018, y + 114);
}

function matchCard(g, s, y, h) {
    const {match} = s;
    card(g, 890, y, 278, h, "Uyğunluq", K.target);
    const pct = Math.round(match.score * 100);
    g.font = font(30, 800); g.textAlign = "left"; g.fillStyle = match.solved ? "#16a34a" : K.target;
    g.fillText(`${pct}%`, 908, y + 64);
    g.font = font(12, 700); g.fillStyle = "#64748b";
    g.fillText(match.solved ? "Dalğa tutuldu!" : `RMS fərq: ${fmtN(match.rms, 2)} (≤ 0,10)`, 1000, y + 46);
    g.fillText(`Həll edilib: ${match.count}`, 1000, y + 66);
    g.fillStyle = "#e2e8f0"; rr(g, 908, y + 84, 242, 14, 7); g.fill();
    const grad = g.createLinearGradient(908, 0, 1150, 0);
    grad.addColorStop(0, "#f59e0b"); grad.addColorStop(0.7, "#14b8a6"); grad.addColorStop(1, "#16a34a");
    g.fillStyle = grad; rr(g, 908, y + 84, Math.max(14, 242 * match.score), 14, 7); g.fill();
    g.font = font(11.5, 600); g.fillStyle = "#64748b";
    g.fillText(match.solved ? "«Yeni dalğa» düyməsini basın." : "Tutacaqları sürükləyin və ya sürgüləri dəyişin.", 908, y + 118);
}
