// Kimya · Qaz qabarcıqları — rəsm köməkçiləri: konusvari kolba (meniskli maye), su hamamı və
// termostat, tıxac + şlanq, qaz şprisi, su vannası + çevrilmiş ölçü silindri, bərk maddələr, çöplər.
const F = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const font = (s, w = 700) => `${w} ${s}px ${F}`;
const TAU = Math.PI * 2;

function rgbaHex(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }
export function shadow(g, x, y, w, alpha = 0.25) {
    const grad = g.createRadialGradient(x, y, 0, x, y, w / 2);
    grad.addColorStop(0, `rgba(10,20,30,${alpha})`); grad.addColorStop(1, "rgba(10,20,30,0)");
    g.fillStyle = grad; g.beginPath(); g.ellipse(x, y, w / 2, w / 9, 0, 0, TAU); g.fill();
}
function pathPts(g, pts, close = true) {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    if (close) g.closePath();
}
function area(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }
function areaBelow(pts, y) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
        const A = pts[i], B = pts[(i + 1) % pts.length], ain = A[1] >= y, bin = B[1] >= y;
        if (ain) out.push(A);
        if (ain !== bin) { const t = (y - A[1]) / (B[1] - A[1]); out.push([A[0] + (B[0] - A[0]) * t, y]); }
    }
    return out.length > 2 ? area(out) : 0;
}
function levelY(pts, frac) {
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    const want = area(pts) * Math.max(0, Math.min(1, frac));
    let a = lo, b = hi;
    for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (areaBelow(pts, m) > want) a = m; else b = m; }
    return (a + b) / 2;
}

// ── konusvari kolba ──────────────────────────────────────────────────────
export function flaskPts(x, by, w, h) {
    const n = w * 0.17, nh = h * 0.34;
    return [[x - n, by - h], [x - n, by - h + nh], [x - w / 2, by - 12], [x - w / 2 + 6, by - 2], [x - w / 2 + 14, by],
        [x + w / 2 - 14, by], [x + w / 2 - 6, by - 2], [x + w / 2, by - 12], [x + n, by - h + nh], [x + n, by - h]];
}
/** Kolba: arxa şüşə + maye (menisk, dalğa, köpük) + ön kontur. Qaytarır mayenin səthinin y-ni. */
export function flask(g, o) {
    const {x, by, w, h, frac, color = "#dff3ea", t = 0, agitation = 0, foam = 0, inner} = o;
    const pts = flaskPts(x, by, w, h);
    pathPts(g, pts); g.fillStyle = "rgba(226,241,249,.3)"; g.fill();
    if (inner) { g.save(); pathPts(g, pts); g.clip(); inner(g, null); g.restore(); }
    let sy = by;
    if (frac > 0.001) {
        sy = levelY(pts, frac);
        g.save(); pathPts(g, pts); g.clip();
        const amp = 0.6 + agitation * 2.2;
        g.beginPath(); g.moveTo(x - w, by + 4); g.lineTo(x - w, sy);
        for (let i = 0; i <= 30; i++) { const px = x - w + (2 * w * i) / 30; g.lineTo(px, sy + Math.sin(px * 0.09 + t * 4.2) * amp); }
        g.lineTo(x + w, by + 4); g.closePath();
        const liq = g.createLinearGradient(0, sy, 0, by);
        liq.addColorStop(0, rgbaHex(color, 0.62)); liq.addColorStop(1, rgbaHex(color, 0.85));
        g.fillStyle = liq; g.fill();
        const shade = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
        shade.addColorStop(0, "rgba(30,70,100,.16)"); shade.addColorStop(0.35, "rgba(255,255,255,.1)"); shade.addColorStop(0.7, "rgba(255,255,255,0)"); shade.addColorStop(1, "rgba(30,70,100,.2)");
        g.fillStyle = shade; g.fill();
        // menisk: divarda yuxarı əyilir
        g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.5;
        g.beginPath();
        for (let i = 0; i <= 30; i++) { const px = x - w + (2 * w * i) / 30; const yy = sy + Math.sin(px * 0.09 + t * 4.2) * amp; i ? g.lineTo(px, yy) : g.moveTo(px, yy); }
        g.stroke();
        if (foam > 0.02) {
            g.fillStyle = `rgba(255,255,255,${Math.min(0.85, foam)})`;
            for (let i = 0; i < 22; i++) { const px = x - w / 2 + (w * i) / 21; g.beginPath(); g.arc(px, sy - 1 + Math.sin(i * 2.3 + t * 3) * 1.5, 2 + foam * 3 * (0.6 + 0.4 * Math.sin(i * 1.7)), 0, TAU); g.fill(); }
        }
        if (inner) inner(g, sy);
        g.restore();
    }
    pathPts(g, pts, false); g.lineJoin = "round"; g.lineWidth = 2.4; g.strokeStyle = "rgba(62,92,108,.88)"; g.stroke();
    g.strokeStyle = "rgba(62,92,108,.9)"; g.lineWidth = 2; g.beginPath(); g.ellipse(x, by - h, w * 0.17 + 3, 3, 0, 0, TAU); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2.6; g.lineCap = "round";
    g.beginPath(); g.moveTo(x - w * 0.17 + 5, by - h + 8); g.lineTo(x - w * 0.17 + 5, by - h + h * 0.3); g.lineTo(x - w / 2 + 12, by - 22); g.stroke();
    g.font = font(10, 700); g.fillStyle = "rgba(51,65,85,.7)"; g.textAlign = "center"; g.fillText("100 mL", x + w * 0.18, by - h * 0.32);
    return sy;
}

// ── su hamamı + termostat ────────────────────────────────────────────────
export function bathBack(g, x, by, w, h) {
    shadow(g, x, by + 2, w + 50, 0.3);
    g.fillStyle = "rgba(226,241,249,.35)"; g.fillRect(x - w / 2, by - h, w, h);
}
export function bathFront(g, x, by, w, h, T, t) {
    const wy = by - h + 16;
    const cold = T < 18, hot = T > 42;
    const col = cold ? "#a5d8f3" : hot ? "#cfe8f0" : "#c3e6f7";
    g.fillStyle = rgbaHex(col, 0.26); g.fillRect(x - w / 2, wy, w, by - wy);
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - w / 2, wy); g.lineTo(x + w / 2, wy); g.stroke();
    if (cold) {
        const k = Math.min(1, (18 - T) / 8);
        for (let i = 0; i < 5; i++) {
            const cx = x - w / 2 + 18 + i * (w - 36) / 4 + (i % 2 ? 20 : 0) * (i > 2 ? -1 : 1);
            if (i > 1 + k * 3) continue;
            g.save(); g.translate(cx, wy + 2 + Math.sin(t * 1.3 + i) * 1.2); g.rotate(0.3 * i);
            g.fillStyle = "rgba(240,250,255,.85)"; g.strokeStyle = "rgba(140,190,220,.9)"; g.lineWidth = 1;
            g.beginPath(); g.roundRect(-8, -8, 16, 14, 3); g.fill(); g.stroke(); g.restore();
        }
    }
    if (hot) {
        const k = Math.min(1, (T - 42) / 15);
        g.strokeStyle = `rgba(255,255,255,${0.35 * k})`; g.lineWidth = 3; g.lineCap = "round";
        for (let i = 0; i < 4; i++) {
            const sx = x - w / 2 + 20 + i * (w - 40) / 3;
            g.beginPath();
            for (let s = 0; s <= 8; s++) { const yy = wy - 6 - s * 5 - ((t * 18 + i * 9) % 12); const xx = sx + Math.sin(t * 2 + s * 0.7 + i) * 4; s ? g.lineTo(xx, yy) : g.moveTo(xx, yy); }
            g.stroke();
        }
    }
    g.strokeStyle = "rgba(62,92,108,.85)"; g.lineWidth = 2.4; g.strokeRect(x - w / 2, by - h, w, h);
    g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x - w / 2 + 6, by - h + 8); g.lineTo(x - w / 2 + 6, by - 8); g.stroke();
}
export function controller(g, x, by, setT, T, knobA) {
    shadow(g, x, by + 2, 120, 0.3);
    const body = g.createLinearGradient(0, by - 112, 0, by);
    body.addColorStop(0, "#f1f5f9"); body.addColorStop(1, "#cbd5e1");
    g.fillStyle = body; g.beginPath(); g.roundRect(x - 50, by - 112, 100, 112, 12); g.fill();
    g.strokeStyle = "rgba(15,23,42,.25)"; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = "#0f2a22"; g.beginPath(); g.roundRect(x - 40, by - 102, 80, 34, 6); g.fill();
    g.font = "700 17px ui-monospace, Menlo, monospace"; g.textAlign = "right"; g.fillStyle = "#fcd34d";
    g.fillText(`${T.toFixed(1).replace(".", ",")}°`, x + 34, by - 80);
    g.font = font(8.5, 700); g.fillStyle = "#94a3b8"; g.textAlign = "left"; g.fillText(`hədəf ${Math.round(setT)} °C`, x - 36, by - 72);
    // dəstək
    const kx = x, ky = by - 36;
    g.fillStyle = "#334155"; g.beginPath(); g.arc(kx, ky, 20, 0, TAU); g.fill();
    const kg = g.createRadialGradient(kx - 6, ky - 6, 2, kx, ky, 17);
    kg.addColorStop(0, "#94a3b8"); kg.addColorStop(1, "#1e293b");
    g.fillStyle = kg; g.beginPath(); g.arc(kx, ky, 16, 0, TAU); g.fill();
    g.strokeStyle = "#f8fafc"; g.lineWidth = 3; g.lineCap = "round";
    g.beginPath(); g.moveTo(kx, ky); g.lineTo(kx + Math.cos(knobA) * 13, ky + Math.sin(knobA) * 13); g.stroke();
    g.font = font(8, 700); g.fillStyle = "#475569"; g.textAlign = "center";
    g.fillText("10", kx - 26, ky + 22); g.fillText("60", kx + 26, ky + 22);
}

// ── tıxac və şlanq ───────────────────────────────────────────────────────
export function stopper(g, x, y) {      // (x, y) — tıxacın yuxarı mərkəzi
    const grad = g.createLinearGradient(x - 22, 0, x + 22, 0);
    grad.addColorStop(0, "#3f2a2a"); grad.addColorStop(0.5, "#7a4b45"); grad.addColorStop(1, "#3a2424");
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(x - 22, y); g.lineTo(x + 22, y); g.lineTo(x + 17, y + 26); g.lineTo(x - 17, y + 26); g.closePath(); g.fill();
    g.fillStyle = "rgba(226,241,249,.8)"; g.fillRect(x - 3, y - 18, 6, 50);
    g.strokeStyle = "rgba(62,92,108,.8)"; g.lineWidth = 1; g.strokeRect(x - 3, y - 18, 6, 50);
}
export function hose(g, pts, flow, t) {
    g.lineCap = "round"; g.lineJoin = "round";
    const draw = () => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]); };
    draw(); g.strokeStyle = "#5b2b26"; g.lineWidth = 8; g.stroke();
    draw(); g.strokeStyle = "#9a4a3f"; g.lineWidth = 5; g.stroke();
    if (flow > 0.02) { draw(); g.setLineDash([3, 9]); g.lineDashOffset = -t * 60; g.strokeStyle = `rgba(255,255,255,${Math.min(0.8, 0.25 + flow)})`; g.lineWidth = 2; g.stroke(); g.setLineDash([]); }
    draw(); g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 1.5; g.stroke();
    const [ex, ey] = pts[3];
    g.fillStyle = "rgba(226,241,249,.9)"; g.strokeStyle = "rgba(62,92,108,.8)"; g.lineWidth = 1;
    g.beginPath(); g.arc(ex, ey, 4, 0, TAU); g.fill(); g.stroke();
}

// ── qaz şprisi ───────────────────────────────────────────────────────────
export const SYR = {x0: 470, y: 318, len: 220, r: 17};     // 2,2 px / mL
export const syrHandle = V => SYR.x0 + (V / 100) * SYR.len + SYR.len + 34;
export function syringe(g, V, gasColor, hovered) {
    const {x0, y, len, r} = SYR, px = x0 + (V / 100) * len, hx = syrHandle(V);
    // ştativ
    g.fillStyle = "#3b4652"; g.beginPath(); g.roundRect(535, 548, 110, 12, 4); g.fill();
    const rod = g.createLinearGradient(584, 0, 596, 0); rod.addColorStop(0, "#8b98a6"); rod.addColorStop(0.5, "#e2e8f0"); rod.addColorStop(1, "#7b8794");
    g.fillStyle = rod; g.fillRect(584, 290, 12, 260);
    // porşen və ştok
    const st = g.createLinearGradient(0, y - 4, 0, y + 4); st.addColorStop(0, "#f8fafc"); st.addColorStop(1, "#94a3b8");
    g.fillStyle = st; g.fillRect(px, y - 4, hx - px, 8);
    g.fillStyle = "#cbd5e1"; g.beginPath(); g.roundRect(hx, y - 17, 10, 34, 3); g.fill();
    g.strokeStyle = "#64748b"; g.lineWidth = 1; g.stroke();
    if (V > 0.05) { g.fillStyle = gasColor; g.fillRect(x0, y - r + 2, px - x0, 2 * r - 4); }
    g.fillStyle = "#334155"; g.fillRect(px, y - r + 2, 7, 2 * r - 4);
    // silindr
    g.fillStyle = "rgba(226,241,249,.35)"; g.fillRect(x0, y - r, len, 2 * r);
    g.strokeStyle = "rgba(62,92,108,.85)"; g.lineWidth = 2; g.strokeRect(x0, y - r, len, 2 * r);
    g.fillStyle = "rgba(226,241,249,.8)"; g.fillRect(x0 - 14, y - 4, 14, 8); g.strokeRect(x0 - 14, y - 4, 14, 8);
    g.fillStyle = "#94a3b8"; g.fillRect(x0 + len, y - r - 6, 6, 2 * r + 12);
    g.fillStyle = "#475569"; g.fillRect(580, y - r - 8, 20, 2 * r + 16);
    g.strokeStyle = "rgba(30,41,59,.7)"; g.lineWidth = 1; g.font = font(9, 700); g.fillStyle = "#334155"; g.textAlign = "center";
    for (let m = 0; m <= 100; m += 5) {
        const tx = x0 + (m / 100) * len, long = m % 10 === 0;
        g.beginPath(); g.moveTo(tx, y - r); g.lineTo(tx, y - r + (long ? 9 : 5)); g.stroke();
        if (m % 20 === 0) g.fillText(String(m), tx, y - r - 4);
    }
    g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x0 + 6, y - r + 5); g.lineTo(x0 + len - 6, y - r + 5); g.stroke();
    g.font = font(10, 800); g.fillStyle = "#334155"; g.fillText("Qaz şprisi, mL", x0 + 58, y + r + 15);
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(hx - 12, y - 24, 34, 48, 8); g.stroke(); g.setLineDash([]); }
}

// ── su vannası + çevrilmiş silindr ───────────────────────────────────────
export const TROUGH = {x: 1000, w: 230, top: 466, by: 560, water: 486};
export const CYL = {x: 1000, w: 42, top: 292, mouth: 540, scale: 2.2};
export function troughBack(g) {
    const {x, w, top, by} = TROUGH;
    shadow(g, x, by + 2, w + 40, 0.3);
    g.fillStyle = "rgba(226,241,249,.35)"; g.fillRect(x - w / 2, top, w, by - top);
    // ştativ
    g.fillStyle = "#3b4652"; g.beginPath(); g.roundRect(1100, 548, 80, 12, 4); g.fill();
    const rod = g.createLinearGradient(1150, 0, 1162, 0); rod.addColorStop(0, "#8b98a6"); rod.addColorStop(0.5, "#e2e8f0"); rod.addColorStop(1, "#7b8794");
    g.fillStyle = rod; g.fillRect(1150, 270, 12, 280);
    g.fillStyle = "#64748b"; g.fillRect(CYL.x, 318, 156, 8);
    g.fillStyle = "#475569"; g.beginPath(); g.roundRect(CYL.x - CYL.w / 2 - 6, 310, CYL.w + 12, 24, 5); g.fill();
}
/** Silindr: V mL qaz yuxarıda; daxili su səviyyəsi aşağı düşür. */
export function cylinder(g, V, gasColor) {
    const {x, w, top, mouth, scale} = CYL;
    const lvl = top + 8 + V * scale;
    const wg = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    wg.addColorStop(0, "rgba(95,170,215,.62)"); wg.addColorStop(0.4, "rgba(150,205,235,.5)"); wg.addColorStop(1, "rgba(90,160,210,.66)");
    g.fillStyle = wg; g.fillRect(x - w / 2, lvl, w, mouth - lvl);
    if (V > 0.05) { g.fillStyle = gasColor; g.fillRect(x - w / 2, top + 6, w, lvl - top - 6); }
    g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x - w / 2, lvl + 3); g.quadraticCurveTo(x, lvl - 3, x + w / 2, lvl + 3); g.stroke();
    g.strokeStyle = "rgba(62,92,108,.88)"; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(x - w / 2, mouth); g.lineTo(x - w / 2, top + 8); g.quadraticCurveTo(x - w / 2, top, x - w / 2 + 8, top);
    g.lineTo(x + w / 2 - 8, top); g.quadraticCurveTo(x + w / 2, top, x + w / 2, top + 8); g.lineTo(x + w / 2, mouth); g.stroke();
    g.fillStyle = "rgba(62,92,108,.9)"; g.fillRect(x - w / 2 - 6, top - 8, w + 12, 7);
    g.strokeStyle = "rgba(30,41,59,.65)"; g.lineWidth = 1; g.font = font(9, 700); g.fillStyle = "#334155"; g.textAlign = "right";
    for (let m = 0; m <= 100; m += 5) {
        const ty = top + 8 + m * scale, long = m % 10 === 0;
        g.beginPath(); g.moveTo(x + w / 2, ty); g.lineTo(x + w / 2 - (long ? 10 : 6), ty); g.stroke();
        if (m % 20 === 0) g.fillText(String(m), x - w / 2 - 4, ty + 3);
    }
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - w / 2 + 5, top + 12); g.lineTo(x - w / 2 + 5, mouth - 6); g.stroke();
}
export function troughFront(g, t) {
    const {x, w, top, by, water} = TROUGH;
    g.fillStyle = "rgba(150,205,235,.34)"; g.fillRect(x - w / 2, water, w, by - water);
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.5; g.beginPath();
    for (let i = 0; i <= 20; i++) { const px = x - w / 2 + (w * i) / 20, py = water + Math.sin(px * 0.08 + t * 2) * 0.8; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.stroke();
    g.strokeStyle = "rgba(62,92,108,.85)"; g.lineWidth = 2.4; g.strokeRect(x - w / 2, top, w, by - top);
    g.font = font(10, 800); g.fillStyle = "#334155"; g.textAlign = "center"; g.fillText("Su vannası + ölçü silindri", x, by + 16);
}

// ── bərk maddələr ────────────────────────────────────────────────────────
function rnd(i) { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
/** Bərk maddənin parçaları (x, y — dibin mərkəzi), k — qalan hissə 0..1. */
export function pieces(g, id, x, y, k = 1, spread = 46, bob = 0) {
    if (k <= 0.002) return;
    const s = Math.sqrt(k);
    g.save();
    if (id === "mg") {
        g.lineCap = "round";
        g.beginPath(); g.moveTo(x - 22 * s, y - 4 - bob);
        g.bezierCurveTo(x - 8 * s, y - 18 - bob, x + 4 * s, y + 2 - bob, x + 22 * s, y - 9 - bob);
        g.strokeStyle = "#5f6670"; g.lineWidth = 5.5 * Math.max(0.4, s); g.stroke();
        g.strokeStyle = "#c9ced6"; g.lineWidth = 3.6 * Math.max(0.4, s); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1; g.stroke();
    } else if (id === "znp" || id === "fe") {
        g.fillStyle = id === "fe" ? "#4b4f56" : "#8b9199";
        const n = Math.round(70 * s);
        for (let i = 0; i < n; i++) { const a = rnd(i) * 2 - 1, b = rnd(i + 99); g.fillRect(x + a * spread * 0.45 * (1 - b * 0.5), y - b * 9 * s - 1, 2, 2); }
    } else {
        const n = id === "caco3" ? 6 : id === "cu" ? 5 : 7;
        for (let i = 0; i < n; i++) {
            const px = x + (rnd(i * 3) - 0.5) * spread * 0.8, r = (id === "caco3" ? 7 : 5.5) * Math.max(0.35, s) * (0.7 + rnd(i * 7) * 0.5);
            const py = y - r * 0.7 - (i % 2) * r * 0.6;
            if (id === "cu") {
                g.strokeStyle = "#b86b35"; g.lineWidth = 2.2; g.beginPath(); g.arc(px, py, r, rnd(i) * 3, rnd(i) * 3 + 4.2); g.stroke();
                g.strokeStyle = "#e7a26a"; g.lineWidth = 0.8; g.stroke();
                continue;
            }
            g.fillStyle = id === "caco3" ? "#f1ede4" : "#9aa1aa";
            g.strokeStyle = id === "caco3" ? "#bdb6a6" : "#6b7280"; g.lineWidth = 1;
            g.beginPath();
            for (let k2 = 0; k2 < 6; k2++) { const a = (k2 / 6) * TAU + rnd(i + k2), rr = r * (0.75 + rnd(i * 5 + k2) * 0.4); k2 ? g.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr * 0.8) : g.moveTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr * 0.8); }
            g.closePath(); g.fill(); g.stroke();
        }
    }
    g.restore();
}
/** Saat şüşəsi (çini qab) üzərində bərk maddə. */
export function dish(g, x, y, id, tilt = 0, hovered = false, empty = false) {
    g.save(); g.translate(x, y); g.rotate(tilt); g.scale(1.25, 1.25);
    if (!tilt) shadow(g, 0, 2, 90, 0.2);
    if (!empty) pieces(g, id, 0, -5, 1, 50);
    g.fillStyle = "rgba(226,241,249,.55)"; g.strokeStyle = "rgba(62,92,108,.8)"; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(-38, -10); g.quadraticCurveTo(0, 8, 38, -10); g.quadraticCurveTo(0, 0, -38, -10); g.fill(); g.stroke();
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(-44, -36, 88, 46, 10); g.stroke(); g.setLineDash([]); }
    g.restore();
}

// ── sınaq alətləri ───────────────────────────────────────────────────────
/** Taxta çöp: (x, y) — tutulan ucu, uc yuxarıdadır. mode: "flame" | "glow" | "out". */
export function splint(g, x, y, mode, t, tilt = -0.25) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    g.fillStyle = "#d6b27a"; g.fillRect(-2.5, -96, 5, 96);
    g.fillStyle = "#3a2a1a"; g.fillRect(-2.5, -100, 5, 8);
    if (mode === "flame") {
        const f = Math.sin(t * 22) * 1.5 + Math.sin(t * 31);
        const og = g.createRadialGradient(0, -110, 1, 0, -108, 18);
        og.addColorStop(0, "rgba(255,250,210,.95)"); og.addColorStop(0.45, "rgba(255,170,50,.8)"); og.addColorStop(1, "rgba(255,120,30,0)");
        g.fillStyle = og;
        g.beginPath(); g.moveTo(-6, -98); g.quadraticCurveTo(-9, -116, f, -130); g.quadraticCurveTo(9, -116, 6, -98); g.closePath(); g.fill();
    } else if (mode === "glow") {
        const k = 0.6 + 0.4 * Math.sin(t * 5);
        const gg = g.createRadialGradient(0, -98, 0, 0, -98, 9);
        gg.addColorStop(0, `rgba(255,110,40,${k})`); gg.addColorStop(1, "rgba(255,80,20,0)");
        g.fillStyle = gg; g.beginPath(); g.arc(0, -98, 9, 0, TAU); g.fill();
    }
    g.restore();
}
export function lamp(g, x, y, t) {
    shadow(g, x, y + 2, 70, 0.25);
    g.fillStyle = "rgba(226,241,249,.6)"; g.strokeStyle = "rgba(62,92,108,.8)"; g.lineWidth = 1.6;
    g.beginPath(); g.ellipse(x, y - 16, 22, 16, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = "rgba(147,197,253,.45)"; g.beginPath(); g.ellipse(x, y - 11, 19, 10, 0, 0, Math.PI); g.fill();
    g.fillStyle = "#94a3b8"; g.fillRect(x - 6, y - 38, 12, 8);
    g.fillStyle = "#f5f5f4"; g.fillRect(x - 1.5, y - 44, 3, 7);
    const f = Math.sin(t * 19) * 1.2;
    const og = g.createRadialGradient(x, y - 52, 1, x, y - 52, 14);
    og.addColorStop(0, "rgba(255,250,220,.95)"); og.addColorStop(0.5, "rgba(255,180,60,.75)"); og.addColorStop(1, "rgba(255,140,40,0)");
    g.fillStyle = og; g.beginPath(); g.moveTo(x - 5, y - 44); g.quadraticCurveTo(x - 7, y - 56, x + f, y - 68); g.quadraticCurveTo(x + 7, y - 56, x + 5, y - 44); g.closePath(); g.fill();
}
/** Əhəng suyu olan sınaq şüşəsi; milky 0..1. (x, y) — dib. */
export function limeTube(g, x, y, milky, hovered) {
    const w = 22, h = 96;
    g.fillStyle = "rgba(226,241,249,.4)";
    g.beginPath(); g.moveTo(x - w / 2, y - h); g.lineTo(x - w / 2, y - w / 2); g.arc(x, y - w / 2, w / 2, Math.PI, 0, true); g.lineTo(x + w / 2, y - h); g.fill();
    const top = y - h * 0.55;
    g.fillStyle = milky > 0.02 ? `rgba(245,245,240,${0.3 + milky * 0.65})` : "rgba(200,230,245,.45)";
    g.beginPath(); g.moveTo(x - w / 2 + 1, top); g.lineTo(x - w / 2 + 1, y - w / 2); g.arc(x, y - w / 2, w / 2 - 1, Math.PI, 0, true); g.lineTo(x + w / 2 - 1, top); g.closePath(); g.fill();
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - w / 2 + 1, top - 2); g.quadraticCurveTo(x, top + 3, x + w / 2 - 1, top - 2); g.stroke();
    g.strokeStyle = "rgba(62,92,108,.85)"; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(x - w / 2, y - h); g.lineTo(x - w / 2, y - w / 2); g.arc(x, y - w / 2, w / 2, Math.PI, 0, true); g.lineTo(x + w / 2, y - h); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2; g.beginPath(); g.moveTo(x - w / 2 + 4, y - h + 8); g.lineTo(x - w / 2 + 4, y - 14); g.stroke();
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(x - 20, y - h - 8, 40, h + 14, 8); g.stroke(); g.setLineDash([]); }
}

/** Divar saniyəölçəni. */
export function timer(g, x, y, t, running, hovered) {
    g.fillStyle = "rgba(15,23,42,.1)"; g.beginPath(); g.roundRect(x - 86, y - 36, 180, 84, 14); g.fill();
    g.fillStyle = "#1e293b"; g.beginPath(); g.roundRect(x - 90, y - 40, 180, 84, 14); g.fill();
    g.fillStyle = "#0b1513"; g.beginPath(); g.roundRect(x - 78, y - 30, 156, 44, 8); g.fill();
    const m = Math.floor(t / 60), s = t - m * 60;
    const txt = `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0").replace(".", ",")}`;
    g.font = "700 28px ui-monospace, 'SFMono-Regular', Menlo, monospace"; g.textAlign = "center"; g.fillStyle = running ? "#fca5a5" : "#94a3b8";
    g.fillText(txt, x, y + 2);
    g.font = font(10, 800);
    g.fillStyle = running ? "#ef4444" : "#22c55e"; g.beginPath(); g.roundRect(x - 78, y + 20, 74, 18, 6); g.fill();
    g.fillStyle = "#fff"; g.fillText(running ? "■ Dayan" : "▶ Başla", x - 41, y + 33);
    g.fillStyle = "#475569"; g.beginPath(); g.roundRect(x + 4, y + 20, 74, 18, 6); g.fill();
    g.fillStyle = "#fff"; g.fillText("↺ Sıfırla", x + 41, y + 33);
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.6)"; g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.roundRect(x - 96, y - 46, 192, 96, 16); g.stroke(); g.setLineDash([]); }
}
