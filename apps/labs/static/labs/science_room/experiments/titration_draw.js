// Kimya · Titrləmə — rəsm köməkçiləri: büret (şkala, menisk, kran), Erlenmeyer kolbası (konus
// həndəsəsinə görə səviyyə, çalxalama, lokal rəng buludu, maqnit çubuğu), ştativ, qarışdırıcı,
// həcm pipetkası, damcıladıcı, yuyucu şüşə, reaktiv şüşəsi, pH-metr, zond, menisk lupası, divar lövhəsi.
import {rgbaCss, mixHex, clamp, BURETTE, FLASK_CAP, INDICATOR, INDICATORS, indicatorHex, baseFraction} from "./titration_chem.js";

const F = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const font = (s, w = 700) => `${w} ${s}px ${F}`;
const GLASS = "rgba(62,92,108,.85)";

// ── büret ─────────────────────────────────────────────────────────────────
export const BUR = {Y0: 76, PX: 5.6, top: 54, bottom: 362, cock: 372, tip: 404};
export const burY = r => BUR.Y0 + r * BUR.PX;

export function burette(g, o) {
    const {x, r, color, open, drop, t, hover} = o;
    const {top, bottom, cock, tip} = BUR;
    // funnel
    g.fillStyle = "rgba(225,240,248,.45)"; g.strokeStyle = GLASS; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(x - 22, top - 14); g.lineTo(x - 4, top + 6); g.lineTo(x - 4, top + 28); g.lineTo(x + 4, top + 28); g.lineTo(x + 4, top + 6); g.lineTo(x + 22, top - 14); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(x, top - 14, 22, 3, 0, 0, 6.283); g.stroke();
    // tube back
    g.fillStyle = "rgba(226,241,249,.35)"; g.fillRect(x - 10, top, 20, bottom - top);
    const has = r != null && r < BURETTE + 0.001;
    const liq = rgbaCss(color || "#dcecf6", 0.62);
    if (has) {
        const my = burY(r);
        g.fillStyle = liq; g.fillRect(x - 9, my, 18, bottom - my);
        // menisk (çökük)
        g.fillStyle = "rgba(226,241,249,.9)";
        g.beginPath(); g.moveTo(x - 9, my - 3.5); g.quadraticCurveTo(x, my + 3.2, x + 9, my - 3.5); g.lineTo(x + 9, my); g.lineTo(x - 9, my); g.fill();
        g.strokeStyle = "rgba(40,70,95,.75)"; g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(x - 9, my - 3.5); g.quadraticCurveTo(x, my + 3.2, x + 9, my - 3.5); g.stroke();
    }
    // şkala
    g.strokeStyle = "rgba(20,40,60,.75)"; g.fillStyle = "#0f2a3d"; g.font = font(9, 700); g.textAlign = "right";
    for (let i = 0; i <= 50; i++) {
        const y = burY(i), L = i % 5 === 0 ? 11 : 5;
        g.lineWidth = i % 5 === 0 ? 1.2 : 0.8;
        g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x - 9 + L, y); g.stroke();
        if (i % 5 === 0) g.fillText(String(i), x + 25, y + 3);
    }
    g.font = font(8, 700); g.textAlign = "center"; g.fillStyle = "#33566e";
    g.fillText("mL", x + 1, BUR.Y0 - 6);
    // tube front
    g.strokeStyle = GLASS; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x - 10, top); g.lineTo(x - 10, bottom); g.quadraticCurveTo(x - 10, bottom + 6, x - 4, bottom + 8); g.moveTo(x + 10, top); g.lineTo(x + 10, bottom); g.quadraticCurveTo(x + 10, bottom + 6, x + 4, bottom + 8); g.stroke();
    g.beginPath(); g.ellipse(x, top, 10, 2.2, 0, 0, 6.283); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(x + 6, top + 10); g.lineTo(x + 6, bottom - 6); g.stroke();
    // kran gövdəsi + uc
    if (has) { g.fillStyle = liq; g.fillRect(x - 3, bottom + 4, 6, cock - bottom); }
    g.fillStyle = "rgba(226,241,249,.6)"; g.strokeStyle = GLASS; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x - 3.5, cock + 6); g.lineTo(x - 1.6, tip); g.lineTo(x + 1.6, tip); g.lineTo(x + 3.5, cock + 6); g.closePath(); g.fill(); g.stroke();
    if (has) { g.fillStyle = liq; g.beginPath(); g.moveTo(x - 2.2, cock + 6); g.lineTo(x - 1, tip - 1); g.lineTo(x + 1, tip - 1); g.lineTo(x + 2.2, cock + 6); g.fill(); }
    const barrel = g.createLinearGradient(0, cock - 8, 0, cock + 8);
    barrel.addColorStop(0, "#f1f5f9"); barrel.addColorStop(0.5, "#cbd5e1"); barrel.addColorStop(1, "#94a3b8");
    g.fillStyle = barrel; g.beginPath(); g.roundRect(x - 17, cock - 7, 34, 14, 6); g.fill();
    g.strokeStyle = "rgba(51,65,85,.6)"; g.lineWidth = 1; g.stroke();
    // açar (paddle): üfüqi = bağlı, şaquli = tam açıq
    g.save(); g.translate(x, cock); g.rotate(-open * Math.PI / 2);
    const key = g.createLinearGradient(0, -6, 0, 6);
    key.addColorStop(0, "#60a5fa"); key.addColorStop(1, "#1d4ed8");
    g.fillStyle = key; g.beginPath(); g.roundRect(-27, -5, 54, 10, 5); g.fill();
    g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(-22, -3, 44, 2);
    g.fillStyle = "#1e3a8a"; g.beginPath(); g.arc(0, 0, 4, 0, 6.283); g.fill();
    g.restore();
    if (hover) {
        g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([4, 4]); g.lineWidth = 1.6;
        g.beginPath(); g.arc(x, cock, 33, 0, 6.283); g.stroke(); g.setLineDash([]);
    }
    if (drop > 0.05 && has) {
        const rr = 1.4 + drop * 2.6;
        g.fillStyle = rgbaCss(color || "#cfe3f1", 0.85);
        g.beginPath(); g.ellipse(x, tip + rr * 0.9, rr * 0.85, rr, 0, 0, 6.283); g.fill();
        g.fillStyle = "rgba(255,255,255,.8)"; g.beginPath(); g.arc(x - rr * 0.3, tip + rr * 0.6, rr * 0.25, 0, 6.283); g.fill();
    }
    void t;
}

/** Ştativ: oturacaq, dirək, büret sıxacı. */
export function stand(g, rodX, bx, baseY) {
    g.fillStyle = "rgba(10,20,30,.18)"; g.beginPath(); g.ellipse(rodX + 60, baseY + 4, 110, 10, 0, 0, 6.283); g.fill();
    const base = g.createLinearGradient(0, baseY - 14, 0, baseY);
    base.addColorStop(0, "#4b5563"); base.addColorStop(1, "#1f2937");
    g.fillStyle = base; g.beginPath(); g.roundRect(rodX - 40, baseY - 14, 220, 14, 5); g.fill();
    const rod = g.createLinearGradient(rodX - 6, 0, rodX + 6, 0);
    rod.addColorStop(0, "#8b98a6"); rod.addColorStop(0.5, "#eef2f6"); rod.addColorStop(1, "#7b8794");
    g.fillStyle = rod; g.fillRect(rodX - 5, 30, 10, baseY - 44);
    for (const cy of [150, 330]) {
        g.fillStyle = "#374151"; g.beginPath(); g.roundRect(rodX - 9, cy - 9, 18, 18, 4); g.fill();
        g.fillStyle = rod; g.fillRect(rodX + 9, cy - 3, bx - rodX - 20, 6);
        g.strokeStyle = "#374151"; g.lineWidth = 4; g.lineCap = "round";
        g.beginPath(); g.moveTo(bx - 14, cy - 7); g.lineTo(bx - 11, cy + 7); g.moveTo(bx + 14, cy - 7); g.lineTo(bx + 11, cy + 7); g.stroke();
        g.fillStyle = "#b45309"; g.beginPath(); g.roundRect(bx - 12, cy - 5, 4, 10, 2); g.fill(); g.beginPath(); g.roundRect(bx + 8, cy - 5, 4, 10, 2); g.fill();
    }
}

/** Maqnit qarışdırıcı (ağ plitə üstü). */
export function stirrer(g, x, y, on, t, hover) {
    g.fillStyle = "rgba(10,20,30,.2)"; g.beginPath(); g.ellipse(x, y + 3, 92, 8, 0, 0, 6.283); g.fill();
    const body = g.createLinearGradient(0, y - 26, 0, y);
    body.addColorStop(0, "#f8fafc"); body.addColorStop(1, "#cbd5e1");
    g.fillStyle = body; g.beginPath(); g.roundRect(x - 84, y - 26, 168, 26, 6); g.fill();
    g.strokeStyle = "rgba(51,65,85,.35)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(x - 78, y - 30, 156, 6, 3); g.fill();
    g.fillStyle = "#334155"; g.beginPath(); g.arc(x + 62, y - 12, 7, 0, 6.283); g.fill();
    g.strokeStyle = "#e2e8f0"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 62, y - 12); g.lineTo(x + 62 + Math.cos(on ? -0.6 : -2.4) * 6, y - 12 + Math.sin(on ? -0.6 : -2.4) * 6); g.stroke();
    g.fillStyle = on ? "#22c55e" : "#94a3b8"; g.beginPath(); g.arc(x + 44, y - 12, 3, 0, 6.283); g.fill();
    g.font = font(8, 700); g.fillStyle = "#475569"; g.textAlign = "left"; g.fillText("STIR", x - 74, y - 9);
    if (hover) { g.strokeStyle = "rgba(37,99,235,.6)"; g.setLineDash([4, 4]); g.lineWidth = 1.6; g.beginPath(); g.arc(x + 62, y - 12, 13, 0, 6.283); g.stroke(); g.setLineDash([]); }
    void t;
}

// ── Erlenmeyer kolbası ───────────────────────────────────────────────────
export const FL = {W: 90, H: 124, neck: 28, neckH: 36};
const CONE = FL.H - FL.neckH;
const VOL = (() => {        // hündürlük (px) → həcm (mL), konus üçün
    const acc = [0];
    let s = 0;
    for (let z = 1; z <= FL.H; z++) {
        const zz = z - 0.5, r = zz <= CONE ? FL.W / 2 - (FL.W / 2 - FL.neck / 2) * zz / CONE : FL.neck / 2;
        s += r * r; acc.push(s);
    }
    return acc.map(v => v / acc[CONE] * FLASK_CAP);
})();
export function flaskHeight(V) {
    if (V <= 0) return 0;
    for (let z = 1; z < VOL.length; z++) if (VOL[z] >= V) return z - 1 + (V - VOL[z - 1]) / (VOL[z] - VOL[z - 1]);
    return FL.H - 2;
}
function flaskPath(g, x, by) {
    const {W, H, neck, neckH} = FL, hw = W / 2, nw = neck / 2;
    g.beginPath();
    g.moveTo(x - nw - 2, by - H); g.lineTo(x - nw, by - H + 4); g.lineTo(x - nw, by - H + neckH);
    g.lineTo(x - hw + 4, by - 12); g.quadraticCurveTo(x - hw - 1, by, x - hw + 12, by);
    g.lineTo(x + hw - 12, by); g.quadraticCurveTo(x + hw + 1, by, x + hw - 4, by - 12);
    g.lineTo(x + nw, by - H + neckH); g.lineTo(x + nw, by - H + 4); g.lineTo(x + nw + 2, by - H);
}
/** o: {x, y (dib), V, color, alpha, plume {hex, a}, tiltSurf, phase, stir (çubuq bucağı|null), vortex, hover, inner(g)} → səth y */
export function flask(g, o) {
    const {x, y} = o;
    g.fillStyle = "rgba(10,20,30,.22)"; g.beginPath(); g.ellipse(x, y + 2, FL.W * 0.62, 7, 0, 0, 6.283); g.fill();
    flaskPath(g, x, y); g.closePath(); g.fillStyle = "rgba(226,241,249,.3)"; g.fill();
    const h = flaskHeight(o.V), sy = y - h;
    if (o.inner) { g.save(); o.inner(g, sy); g.restore(); }
    if (h > 0.5) {
        g.save(); flaskPath(g, x, y); g.closePath(); g.clip();
        const tilt = o.tiltSurf || 0, vort = o.vortex || 0;
        g.beginPath(); g.moveTo(x - 80, y + 4);
        for (let i = 0; i <= 32; i++) {
            const px = x - 80 + 5 * i, d = (px - x) / 60;
            const yy = sy + d * tilt * 14 + Math.sin(px * 0.09 + (o.t || 0) * 4) * (0.6 + Math.abs(tilt) * 1.5) + vort * 9 * Math.exp(-d * d * 9);
            g.lineTo(px, yy);
        }
        g.lineTo(x + 80, y + 4); g.closePath();
        const grad = g.createLinearGradient(0, sy, 0, y);
        grad.addColorStop(0, rgbaCss(o.color, Math.min(1, o.alpha))); grad.addColorStop(1, rgbaCss(mixHex(o.color, "#0f172a", 0.12), Math.min(1, o.alpha + 0.12)));
        g.fillStyle = grad; g.fill();
        if (o.plume && o.plume.a > 0.01) {
            const ph = o.phase || 0, spread = clamp(1 - o.plume.a, 0, 1), depth = Math.max(4, y - sy);
            for (let k = 0; k < 3; k++) {
                const ang = ph + k * 2.1, rad = 4 + spread * 22;
                const cx = x + Math.cos(ang) * rad, cy = sy + depth * (0.25 + 0.22 * k) + Math.sin(ang) * 2;
                const R = Math.min(8 + spread * 22 + k * 3, 6 + depth * 0.9);
                const rg = g.createRadialGradient(cx, cy, 0, cx, cy, R);
                rg.addColorStop(0, rgbaCss(o.plume.hex, o.plume.a * 0.9)); rg.addColorStop(1, rgbaCss(o.plume.hex, 0));
                g.fillStyle = rg; g.beginPath(); g.ellipse(cx, cy, R * 1.7, R * 0.75, 0, 0, 6.283); g.fill();
            }
        }
        g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(x - 60, sy - tilt * 14); g.lineTo(x + 60, sy + tilt * 14); g.stroke();
        g.strokeStyle = rgbaCss(mixHex(o.color, "#0f172a", 0.35), 0.45); g.lineWidth = 1;
        g.beginPath(); g.moveTo(x - 60, sy + 1.5 - tilt * 14); g.lineTo(x + 60, sy + 1.5 + tilt * 14); g.stroke();
        g.restore();
    }
    if (o.stir != null) {
        const c = Math.cos(o.stir), bw = 8 + 22 * Math.abs(c);
        g.fillStyle = "#f8fafc"; g.strokeStyle = "rgba(51,65,85,.55)"; g.lineWidth = 1;
        g.beginPath(); g.roundRect(x - bw / 2, y - 9, bw, 7, 3.5); g.fill(); g.stroke();
    }
    // şüşə ön: kontur, şkala, parıltı
    flaskPath(g, x, y);
    g.strokeStyle = GLASS; g.lineWidth = 2.2; g.lineJoin = "round"; g.stroke();
    g.beginPath(); g.ellipse(x, y - FL.H, FL.neck / 2 + 2, 2.5, 0, 0, 6.283); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.75)"; g.font = font(8, 700); g.fillStyle = "rgba(255,255,255,.95)"; g.textAlign = "left";
    for (const v of [25, 50, 75]) {
        const yy = y - flaskHeight(v), half = FL.W / 2 - (FL.W / 2 - FL.neck / 2) * (y - yy) / CONE;
        g.lineWidth = 1.4; g.beginPath(); g.moveTo(x - half * 0.35, yy); g.lineTo(x - half * 0.1, yy); g.stroke();
        g.fillText(String(v), x - half * 0.08 + 2, yy + 3);
    }
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2.6; g.lineCap = "round";
    g.beginPath(); g.moveTo(x - FL.neck / 2 + 4, y - FL.H + 8); g.lineTo(x - FL.neck / 2 + 4, y - FL.H + FL.neckH - 2); g.lineTo(x - FL.W / 2 + 14, y - 18); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 6;
    g.beginPath(); g.moveTo(x + 22, y - 72); g.lineTo(x + 42, y - 30); g.stroke();
    if (o.hover) { g.strokeStyle = "rgba(37,99,235,.5)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(x - FL.W / 2 - 8, y - FL.H - 8, FL.W + 16, FL.H + 14, 12); g.stroke(); g.setLineDash([]); }
    return sy;
}

// ── pipetka, damcıladıcı, şüşələr ────────────────────────────────────────
/** Həcm pipetkası, ucu (x, y). nominal 10/20/25 mL, frac 0..1 (işarəyə qədər), color. */
export function pipette(g, x, y, nominal, frac, color, hover) {
    const bw = nominal === 10 ? 15 : nominal === 20 ? 21 : 24, MARK = 205;
    const outline = () => {
        g.beginPath();
        g.moveTo(x - 1.4, y); g.lineTo(x - 3, y - 20); g.lineTo(x - 3, y - 92);
        g.bezierCurveTo(x - bw / 2, y - 96, x - bw / 2, y - 100, x - bw / 2, y - 112); g.lineTo(x - bw / 2, y - 134);
        g.bezierCurveTo(x - bw / 2, y - 146, x - bw / 2, y - 150, x - 3, y - 154);
        g.lineTo(x - 3, y - 250); g.lineTo(x + 3, y - 250); g.lineTo(x + 3, y - 154);
        g.bezierCurveTo(x + bw / 2, y - 150, x + bw / 2, y - 146, x + bw / 2, y - 134); g.lineTo(x + bw / 2, y - 112);
        g.bezierCurveTo(x + bw / 2, y - 100, x + bw / 2, y - 96, x + 3, y - 92); g.lineTo(x + 3, y - 20); g.lineTo(x + 1.4, y); g.closePath();
    };
    outline(); g.fillStyle = "rgba(226,241,249,.45)"; g.fill();
    if (frac > 0.002) {
        g.save(); outline(); g.clip();
        g.fillStyle = rgbaCss(color, 0.85); const ly = y - MARK * frac; g.fillRect(x - 20, ly, 40, y - ly + 2);
        g.restore();
    }
    outline(); g.strokeStyle = GLASS; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = "#0f172a"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x - 4, y - MARK); g.lineTo(x + 4, y - MARK); g.stroke();
    g.font = font(8, 800); g.fillStyle = "#1e3a8a"; g.textAlign = "center"; g.fillText(String(nominal), x, y - 121); g.font = font(6, 700); g.fillText("mL", x, y - 113);
    // armud (pipetka doldurucusu)
    const bulb = g.createRadialGradient(x - 4, y - 268, 2, x, y - 262, 14);
    bulb.addColorStop(0, "#f87171"); bulb.addColorStop(1, "#991b1b");
    g.fillStyle = "#7f1d1d"; g.fillRect(x - 4, y - 258, 8, 10);
    g.fillStyle = bulb; g.beginPath(); g.ellipse(x, y - 270, 11, 14, 0, 0, 6.283); g.fill();
    if (hover) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([4, 4]); g.lineWidth = 1.6; g.beginPath(); g.roundRect(x - 18, y - 288, 36, 292, 12); g.stroke(); g.setLineDash([]); }
}

/** Reaktiv şüşəsi; əyiləndə maye üfüqi qalır. o: {x, y, w, h, tilt, color, formula, sub, stripe, open, hovered, level} */
export function reagent(g, o) {
    const {x, y, w, h, tilt = 0} = o, nw = w * 0.2;
    const outline = () => {
        g.beginPath();
        g.moveTo(-nw, -h); g.lineTo(-nw, -h * 0.84); g.quadraticCurveTo(-w / 2, -h * 0.8, -w / 2, -h * 0.64); g.lineTo(-w / 2, -6);
        g.quadraticCurveTo(-w / 2, 0, -w / 2 + 6, 0); g.lineTo(w / 2 - 6, 0); g.quadraticCurveTo(w / 2, 0, w / 2, -6);
        g.lineTo(w / 2, -h * 0.64); g.quadraticCurveTo(w / 2, -h * 0.8, nw, -h * 0.84); g.lineTo(nw, -h); g.closePath();
    };
    if (!tilt) { g.fillStyle = "rgba(10,20,30,.2)"; g.beginPath(); g.ellipse(x, y + 2, w * 0.7, 5, 0, 0, 6.283); g.fill(); }
    g.save(); g.translate(x, y); g.rotate(tilt);
    outline(); g.fillStyle = "rgba(226,241,249,.5)"; g.fill();
    g.save(); outline(); g.clip(); g.rotate(-tilt);
    const pts = [[-w / 2, 0], [w / 2, 0], [-w / 2, -h * 0.64], [w / 2, -h * 0.64], [-nw, -h], [nw, -h]].map(([px, py]) => px * Math.sin(tilt) + py * Math.cos(tilt));
    const lo = Math.max(...pts), hi = Math.min(...pts);
    const sy = lo - (lo - hi) * (o.level ?? 0.6) * (tilt ? 0.55 : 0.64);
    g.fillStyle = rgbaCss(o.color, 0.6); g.fillRect(-200, sy, 400, 400);
    g.restore();
    outline(); g.strokeStyle = GLASS; g.lineWidth = 1.8; g.stroke();
    g.fillStyle = "#fffdf6"; g.beginPath(); g.roundRect(-w / 2 + 4, -h * 0.56, w - 8, h * 0.42, 4); g.fill();
    g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = o.stripe || "#2563eb"; g.fillRect(-w / 2 + 4, -h * 0.56, w - 8, 4);
    g.textAlign = "center"; g.fillStyle = "#0f172a";
    fit(g, o.formula, 0, -h * 0.56 + 18, w - 12, 12, 800);
    g.fillStyle = "#475569"; fit(g, o.sub || "", 0, -h * 0.56 + 31, w - 12, 9, 700);
    if (!o.open) { g.fillStyle = o.cap || "#334155"; g.beginPath(); g.roundRect(-nw - 3, -h - 8, nw * 2 + 6, 13, 3); g.fill(); }
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2.2; g.lineCap = "round";
    g.beginPath(); g.moveTo(-w / 2 + 5, -h * 0.6); g.lineTo(-w / 2 + 5, -10); g.stroke();
    if (o.hovered && !tilt) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(-w / 2 - 6, -h - 12, w + 12, h + 18, 10); g.stroke(); g.setLineDash([]); }
    g.restore();
}
function fit(g, text, x, y, maxW, size, weight) {
    g.font = font(size, weight);
    const m = g.measureText(text).width;
    if (m > maxW) g.font = font(size * maxW / m, weight);
    g.fillText(text, x, y);
}

/** İndikator şüşəsi (qəhvəyi, damcıladıcı qapaqlı). */
export function dropperBottle(g, x, y, ind, hasDropper, hovered) {
    g.fillStyle = "rgba(10,20,30,.2)"; g.beginPath(); g.ellipse(x, y + 2, 26, 4, 0, 0, 6.283); g.fill();
    const body = g.createLinearGradient(x - 20, 0, x + 20, 0);
    body.addColorStop(0, "#5b3416"); body.addColorStop(0.45, "#9a5a28"); body.addColorStop(1, "#4a2a12");
    g.fillStyle = body; g.beginPath(); g.roundRect(x - 20, y - 58, 40, 58, 7); g.fill();
    g.fillRect(x - 8, y - 66, 16, 10);
    g.fillStyle = "#fffdf6"; g.beginPath(); g.roundRect(x - 17, y - 46, 34, 30, 3); g.fill();
    g.fillStyle = ind.bottle; g.fillRect(x - 17, y - 46, 34, 4);
    g.fillStyle = "#0f172a"; g.textAlign = "center";
    const words = ind.short.split(" ");
    fit(g, words[0], x, y - 31, 30, 8.5, 800);
    if (words[1]) fit(g, words[1], x, y - 21, 30, 8.5, 800);
    if (hasDropper) { g.fillStyle = "#1f2937"; g.beginPath(); g.roundRect(x - 9, y - 72, 18, 8, 2); g.fill(); dropperBulb(g, x, y - 72); }
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(x - 26, y - 100, 52, 104, 10); g.stroke(); g.setLineDash([]); }
}
function dropperBulb(g, x, top) {
    const b = g.createRadialGradient(x - 3, top - 18, 1, x, top - 14, 10);
    b.addColorStop(0, "#4b5563"); b.addColorStop(1, "#111827");
    g.fillStyle = b; g.beginPath(); g.ellipse(x, top - 13, 7, 13, 0, 0, 6.283); g.fill();
}
/** Damcıladıcı (əldə). Ucu (x, y). */
export function dropper(g, x, y, ind, squeeze) {
    g.fillStyle = "rgba(226,241,249,.6)"; g.strokeStyle = GLASS; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(x - 1.2, y); g.lineTo(x - 3.5, y - 14); g.lineTo(x - 3.5, y - 56); g.lineTo(x + 3.5, y - 56); g.lineTo(x + 3.5, y - 14); g.lineTo(x + 1.2, y); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = rgbaCss(ind.id === "phph" ? "#dfe7ee" : ind.bottle, 0.85);
    g.beginPath(); g.moveTo(x - 1, y - 1); g.lineTo(x - 2.8, y - 14); g.lineTo(x - 2.8, y - 32); g.lineTo(x + 2.8, y - 32); g.lineTo(x + 2.8, y - 14); g.lineTo(x + 1, y - 1); g.fill();
    g.fillStyle = "#1f2937"; g.beginPath(); g.roundRect(x - 6, y - 62, 12, 7, 2); g.fill();
    g.save(); g.translate(x, y - 62); g.scale(1 + squeeze * 0.25, 1 - squeeze * 0.25); dropperBulb(g, 0, 0); g.restore();
}

/** Yuyucu (distillə su) şüşəsi. Burnun ucu qaytarılır. */
export function washBottle(g, x, y, tilt, squeeze, hovered) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    if (!tilt) { g.fillStyle = "rgba(10,20,30,.18)"; g.beginPath(); g.ellipse(0, 2, 30, 4, 0, 0, 6.283); g.fill(); }
    const sq = squeeze * 4;
    g.fillStyle = "rgba(241,245,249,.92)"; g.strokeStyle = "rgba(100,116,139,.7)"; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(-22 + sq, -70); g.quadraticCurveTo(-24, -40, -22, -4); g.quadraticCurveTo(-22, 0, -18, 0); g.lineTo(18, 0); g.quadraticCurveTo(22, 0, 22, -4); g.quadraticCurveTo(24, -40, 22 - sq, -70); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "rgba(186,222,245,.55)"; g.fillRect(-20, -38, 40, 36);
    g.fillStyle = "#0ea5e9"; g.beginPath(); g.roundRect(-12, -80, 24, 12, 3); g.fill();
    g.strokeStyle = "#e2e8f0"; g.lineWidth = 4; g.lineCap = "round";
    g.beginPath(); g.moveTo(0, -80); g.lineTo(0, -96); g.quadraticCurveTo(0, -104, 10, -104); g.lineTo(30, -100); g.stroke();
    g.strokeStyle = "rgba(100,116,139,.6)"; g.lineWidth = 1; g.stroke();
    g.font = font(8, 800); g.fillStyle = "#0369a1"; g.textAlign = "center"; g.fillText("H₂O", 0, -48);
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.roundRect(-30, -110, 66, 116, 10); g.stroke(); g.setLineDash([]); }
    g.restore();
    const c = Math.cos(tilt), s = Math.sin(tilt);
    return {x: x + 31 * c + 100 * s, y: y + 31 * s - 100 * c};
}

// ── pH-metr ───────────────────────────────────────────────────────────────
export function meter(g, x, y, text, live) {
    g.fillStyle = "rgba(10,20,30,.22)"; g.beginPath(); g.ellipse(x, y + 3, 92, 8, 0, 0, 6.283); g.fill();
    const body = g.createLinearGradient(0, y - 70, 0, y);
    body.addColorStop(0, "#f1f5f9"); body.addColorStop(1, "#cbd5e1");
    g.fillStyle = body; g.beginPath(); g.roundRect(x - 80, y - 70, 160, 70, 12); g.fill();
    g.strokeStyle = "rgba(51,65,85,.35)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = "#0f1f1a"; g.beginPath(); g.roundRect(x - 68, y - 60, 112, 38, 6); g.fill();
    g.font = "700 24px ui-monospace, 'SFMono-Regular', Menlo, monospace"; g.textAlign = "right";
    g.fillStyle = live ? "#86efac" : "#3f6b55"; g.fillText(text, x + 38, y - 32);
    g.font = font(9, 800); g.textAlign = "left"; g.fillStyle = "#86efac"; g.fillText("pH", x - 62, y - 48);
    g.font = font(10, 800); g.fillStyle = "#334155"; g.fillText("pH-metr", x - 66, y - 8);
    ["#22c55e", "#64748b", "#64748b"].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(x + 16 + i * 14, y - 11, 4.5, 0, 6.283); g.fill(); });
    g.fillStyle = "#475569"; g.beginPath(); g.roundRect(x + 56, y - 56, 16, 10, 3); g.fill();
}
/** Şüşə elektrod (zond). Kürəsi (x, y)-də. */
export function probe(g, x, y, tilt = 0, len = 150) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    const k = len / 150;
    g.fillStyle = "rgba(226,241,249,.75)"; g.strokeStyle = GLASS; g.lineWidth = 1.3;
    g.beginPath(); g.arc(0, -5, 5.5, 0, 6.283); g.fill(); g.stroke();
    const body = g.createLinearGradient(-6, 0, 6, 0);
    body.addColorStop(0, "#cbd5e1"); body.addColorStop(0.5, "#f8fafc"); body.addColorStop(1, "#94a3b8");
    g.fillStyle = body; g.beginPath(); g.roundRect(-6, -110 * k, 12, 110 * k - 8, 3); g.fill(); g.stroke();
    g.fillStyle = "#1f2937"; g.beginPath(); g.roundRect(-7.5, -len, 15, 44 * k, 4); g.fill();
    g.fillStyle = "#2563eb"; g.fillRect(-7.5, -len + 32 * k, 15, 4);
    g.restore();
}
export function cable(g, x1, y1, x2, y2, floor) {
    g.strokeStyle = "#1f2937"; g.lineWidth = 3; g.lineCap = "round";
    const my = Math.min(floor, Math.max(y1, y2) + 40);
    g.beginPath(); g.moveTo(x1, y1); g.bezierCurveTo(x1 + 30, my, x2, my, x2, y2); g.stroke();
}

// ── menisk lupası və divar lövhəsi ───────────────────────────────────────
/** Lupa: büretin ±1 mL hissəsi, 0,1 mL bölgülər. box {x, y, w, h}. */
export function inset(g, box, r, color, fmt, from) {
    const {x, y, w, h} = box, cx = x + w / 2;
    g.save();
    if (from && r != null) {
        g.strokeStyle = "rgba(37,99,235,.35)"; g.lineWidth = 1; g.setLineDash([3, 4]);
        g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(x, y + 30); g.moveTo(from.x, from.y); g.lineTo(x, y + h - 30); g.stroke(); g.setLineDash([]);
        g.strokeStyle = "rgba(37,99,235,.8)"; g.lineWidth = 1.5; g.beginPath(); g.arc(from.x, from.y, 13, 0, 6.283); g.stroke();
    }
    g.shadowColor = "rgba(15,23,42,.25)"; g.shadowBlur = 14; g.shadowOffsetY = 4;
    g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(x, y, w, h, 14); g.fill();
    g.shadowColor = "transparent";
    g.strokeStyle = "rgba(15,23,42,.15)"; g.lineWidth = 1; g.stroke();
    const top = y + 24, bot = y + h - 30, mid = (top + bot) / 2, S = (bot - top) / 2;   // S px = 1 mL
    g.font = font(10, 800); g.fillStyle = "#334155"; g.textAlign = "left"; g.fillText(`Lupa · menisk ×${Math.round(S / BUR.PX)}`, x + 10, y + 16);
    g.save(); g.beginPath(); g.rect(x + 1, top, w - 2, bot - top); g.clip();
    g.fillStyle = "rgba(226,241,249,.6)"; g.fillRect(cx - 32, top, 64, bot - top);
    if (r == null) {
        g.restore(); g.font = font(11, 700); g.fillStyle = "#94a3b8"; g.textAlign = "center"; g.fillText("Büret boşdur", cx, mid + 4); g.restore(); return;
    }
    const Yv = v => mid + (v - r) * S;
    g.fillStyle = rgbaCss(color || "#dcecf6", 0.7); g.fillRect(cx - 32, Yv(r) - 1, 64, bot);
    g.fillStyle = "rgba(240,247,251,1)";
    g.beginPath(); g.moveTo(cx - 32, Yv(r) - 14); g.quadraticCurveTo(cx, Yv(r) + 14, cx + 32, Yv(r) - 14); g.lineTo(cx + 32, Yv(r) - 1); g.lineTo(cx - 32, Yv(r) - 1); g.fill();
    g.strokeStyle = "rgba(30,64,90,.85)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx - 32, Yv(r) - 14); g.quadraticCurveTo(cx, Yv(r) + 14, cx + 32, Yv(r) - 14); g.stroke();
    g.strokeStyle = "#0f2a3d"; g.fillStyle = "#0f2a3d"; g.textAlign = "left";
    const v0 = Math.floor((r - 1.2) * 10), v1 = Math.ceil((r + 1.2) * 10);
    for (let k = v0; k <= v1; k++) {
        if (k < 0 || k > 500) continue;
        const yy = Yv(k / 10), L = k % 10 === 0 ? 30 : k % 5 === 0 ? 20 : 11;
        g.lineWidth = k % 10 === 0 ? 1.8 : 1;
        g.beginPath(); g.moveTo(cx - 32, yy); g.lineTo(cx - 32 + L, yy); g.stroke();
        if (k % 10 === 0) { g.font = font(12, 800); g.fillText(String(k / 10), cx + 4, yy + 4); }
    }
    g.strokeStyle = "rgba(220,38,38,.85)"; g.lineWidth = 1.2; g.setLineDash([5, 3]);
    g.beginPath(); g.moveTo(x + 4, Yv(r)); g.lineTo(x + w - 4, Yv(r)); g.stroke(); g.setLineDash([]);
    g.restore();
    g.fillStyle = "#0f172a"; g.beginPath(); g.roundRect(x + 8, y + h - 25, w - 16, 19, 9); g.fill();
    g.font = font(11, 800); g.fillStyle = "#f8fafc"; g.textAlign = "center"; g.fillText(`${fmt(r, 2)} mL`, cx, y + h - 11);
    g.restore();
}

/** Divar lövhəsi: canlı pH(V) əyrisi + indikatorun keçid zolağı. */
export function board(g, box, o) {
    const {x, y, w, h} = box;
    g.fillStyle = "rgba(10,20,30,.08)"; g.beginPath(); g.roundRect(x + 4, y + 6, w, h, 12); g.fill();
    g.fillStyle = "#fbfdff"; g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill();
    g.strokeStyle = "#94a3b8"; g.lineWidth = 3; g.stroke();
    g.font = font(11, 800); g.fillStyle = "#0f172a"; g.textAlign = "left"; g.fillText("Titrləmə əyrisi", x + 12, y + 18);
    const L = x + 30, R = x + w - 10, T = y + 28, B = y + h - 22, Vmax = o.Vmax;
    const X = v => L + (R - L) * v / Vmax, Y = p => B - (B - T) * p / 14;
    for (const id of o.inds) {
        const d = INDICATOR[id];
        g.fillStyle = rgbaCss(d.id === "phph" ? d.base : d.mid || d.base, 0.16);
        g.fillRect(L, Y(d.range[1]), R - L, Y(d.range[0]) - Y(d.range[1]));
    }
    g.strokeStyle = "#e2e8f0"; g.lineWidth = 1; g.font = font(8, 700); g.fillStyle = "#64748b"; g.textAlign = "right";
    for (let p = 0; p <= 14; p += 7) { g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(R, Y(p)); g.stroke(); g.fillText(String(p), L - 4, Y(p) + 3); }
    g.textAlign = "center";
    const step = Vmax > 40 ? 20 : 10;
    for (let v = 0; v <= Vmax; v += step) g.fillText(String(v), X(v), B + 11);
    g.fillText("V, mL", R - 14, B + 20); g.textAlign = "left"; g.fillText("pH", L + 3, T + 8);
    g.strokeStyle = "#94a3b8"; g.beginPath(); g.moveTo(L, T); g.lineTo(L, B); g.lineTo(R, B); g.stroke();
    g.save(); g.beginPath(); g.rect(L, T - 2, R - L, B - T + 4); g.clip();
    if (o.theory?.length) {
        g.strokeStyle = "rgba(148,163,184,.9)"; g.setLineDash([4, 3]); g.lineWidth = 1.4; g.beginPath();
        o.theory.forEach(([v, p], i) => (i ? g.lineTo(X(v), Y(p)) : g.moveTo(X(v), Y(p)))); g.stroke(); g.setLineDash([]);
    }
    if (o.live.length > 1) {
        g.strokeStyle = "#059669"; g.lineWidth = 2.2; g.beginPath();
        o.live.forEach(([v, p], i) => (i ? g.lineTo(X(v), Y(p)) : g.moveTo(X(v), Y(p)))); g.stroke();
    }
    g.fillStyle = "#7c3aed";
    for (const [v, p] of o.rec) { g.beginPath(); g.arc(X(v), Y(p), 2.6, 0, 6.283); g.fill(); }
    if (o.eq) {
        g.strokeStyle = "#dc2626"; g.setLineDash([3, 3]); g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(X(o.eq.V), T); g.lineTo(X(o.eq.V), B); g.stroke(); g.setLineDash([]);
    }
    if (o.now != null) { g.fillStyle = "#059669"; g.beginPath(); g.arc(X(o.now[0]), Y(o.now[1]), 4, 0, 6.283); g.fill(); }
    g.restore();
    if (!o.live.length && !o.rec.length) { g.font = font(10, 600); g.fillStyle = "#94a3b8"; g.textAlign = "center"; g.fillText(o.empty || "", (L + R) / 2, (T + B) / 2); }
}

/** Divar plakatı: indikatorların rəngi pH-dan asılı olaraq (keçid intervalları). */
export function poster(g, x, y, w, h) {
    g.fillStyle = "rgba(10,20,30,.08)"; g.beginPath(); g.roundRect(x + 3, y + 5, w, h, 10); g.fill();
    g.fillStyle = "#fffdf8"; g.beginPath(); g.roundRect(x, y, w, h, 10); g.fill();
    g.strokeStyle = "rgba(15,23,42,.12)"; g.lineWidth = 1; g.stroke();
    g.font = font(10, 800); g.fillStyle = "#0f172a"; g.textAlign = "left"; g.fillText("İndikatorların keçid intervalı", x + 10, y + 17);
    const L = x + 84, R = x + w - 10, X = p => L + (R - L) * p / 14;
    INDICATORS.forEach((d, k) => {
        const by = y + 28 + k * 24;
        g.fillStyle = "#334155"; fit(g, d.short, x + 10, by + 11, 70, 8.5, 700);
        for (let i = 0; i < 56; i++) {
            const pH = (i + 0.5) / 4, fr = baseFraction(d.id, pH);
            g.fillStyle = d.id === "phph" ? mixHex("#f8fafc", d.base, Math.min(1, fr * 2.5)) : indicatorHex(d.id, fr);
            g.fillRect(X(i / 4), by, (R - L) / 56 + 0.6, 15);
        }
        g.strokeStyle = "rgba(15,23,42,.55)"; g.lineWidth = 1;
        for (const r of d.range) { g.beginPath(); g.moveTo(X(r), by - 2); g.lineTo(X(r), by + 17); g.stroke(); }
    });
    g.font = font(8, 700); g.fillStyle = "#64748b"; g.textAlign = "center";
    for (let p = 0; p <= 14; p += 2) g.fillText(String(p), X(p), y + h - 8);
    g.textAlign = "left"; g.fillText("pH", x + 10, y + h - 8);
}
