// Biologiya · Fotosintez — rəsm köməkçiləri: Elodea budağı, qıf + çevrilmiş probirka, stolüstü lampa,
// işıq dəstəsi, termostatlı su hamamı, xətkeş, rəngli filtrlər, istilik ekranı, qaşıq, yod qabı, amillər lövhəsi.
// Yalnız rəsm: vəziyyət photosynthesis.js-dədir.

export const BENCH = 560;
export const BEAKER = {x: 880, y: 524, w: 170, h: 280, level: 0.88};
export const WALL_X = BEAKER.x - BEAKER.w / 2;          // xətkeşin sıfırı — stəkanın lampaya baxan divarı
export const PX_CM = 6.5;                                // piksel / sm (xətkeş)
export const LAMP_Y = 468;                               // lampanın lampa-kürəsi hündürlüyü
export const TUBE = {x: 880, top: 150, mouth: 372, hw: 14};
export const FUNNEL = {x: 880, mouth: 512, hw: 74, neckY: 420, neckTop: 352, neckHw: 6};
export const ML_PX = 20;                                 // probirkada 1 ml qaz = 20 px
export const CUT_Y = 428, TIP_Y = 506;                   // Elodea budağının kəsik ucu (yuxarı) və təpəsi (aşağı)

const TAU = Math.PI * 2;

function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Nizə formalı yarpaq: əsas (x,y), bucaq, uzunluq, en; damarlı və qradiyentli. */
export function leaf(g, x, y, ang, len, wid, c1, c2, vein = "rgba(30,70,20,.55)") {
    g.save();
    g.translate(x, y); g.rotate(ang);
    const grad = g.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0, c1); grad.addColorStop(1, c2);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.42, -wid, len, 0);
    g.quadraticCurveTo(len * 0.42, wid, 0, 0);
    g.fillStyle = grad; g.fill();
    g.lineWidth = 0.6; g.strokeStyle = "rgba(20,60,15,.45)"; g.stroke();
    g.strokeStyle = vein; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.93, 0); g.stroke();
    g.restore();
}

/** Su altında ters qoyulmuş Elodea budağı: kəsik uc yuxarıda, burulğan (3-lü) yarpaqlar aşağı baxır. */
export function elodea(g, cx, cutY, tipY, t, vigor = 1) {
    const span = tipY - cutY;
    const sway = y => Math.sin(t * 0.9 + y * 0.05) * 1.8 * ((y - cutY) / span);
    const base = vigor > 0.5 ? "#2f6b16" : "#4d6b2a", tip = vigor > 0.5 ? "#8bc34a" : "#a3b86c";
    const n = Math.floor((span - 8) / 6.5);
    for (let i = n - 1; i >= 0; i--) {
        const y = cutY + 8 + i * 6.5, k = i / Math.max(1, n - 1);
        const x = cx + sway(y);
        const len = (9 + 24 * Math.sin(Math.min(1, 0.25 + k * 1.1) * Math.PI * 0.82)) * (k > 0.85 ? 0.55 + (1 - k) * 3 : 1);
        const open = 0.95 - k * 0.45 + (i % 2) * 0.12;
        const c1 = base, c2 = i % 3 === 0 ? tip : "#76b236";
        leaf(g, x, y, Math.PI / 2 + open, len, 3.4, c1, c2);
        leaf(g, x, y, Math.PI / 2 - open, len, 3.4, c1, c2);
        leaf(g, x, y, Math.PI / 2 + (i % 2 ? 0.18 : -0.18), len * 0.55, 3, c1, c2);
    }
    g.strokeStyle = "#3f7d1e"; g.lineWidth = 3; g.lineCap = "round";
    g.beginPath();
    for (let y = cutY; y <= tipY; y += 4) { const x = cx + sway(y); if (y === cutY) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
    g.fillStyle = "#e3f6b9";
    g.beginPath(); g.ellipse(cx, cutY, 2.6, 1.6, 0, 0, TAU); g.fill();
}

/** Çevrilmiş şüşə qıf (geniş ağzı aşağıda, plastilin dayaqlar üstündə). */
export function funnel(g) {
    const {x, mouth, hw, neckY, neckTop, neckHw} = FUNNEL;
    g.beginPath();
    g.moveTo(x - hw, mouth); g.lineTo(x - neckHw, neckY); g.lineTo(x - neckHw, neckTop);
    g.lineTo(x + neckHw, neckTop); g.lineTo(x + neckHw, neckY); g.lineTo(x + hw, mouth);
    g.fillStyle = "rgba(225,242,250,.18)"; g.fill();
    g.lineWidth = 2; g.strokeStyle = "rgba(70,100,115,.8)"; g.lineJoin = "round"; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x - hw + 10, mouth - 8); g.lineTo(x - neckHw - 4, neckY + 6); g.stroke();
    g.fillStyle = "#d97757";
    [x - hw + 4, x + hw - 4].forEach(px => { g.beginPath(); g.roundRect(px - 7, mouth, 14, 8, 3); g.fill(); });
}

/** Su ilə dolu çevrilmiş probirka, yuxarıda yığılan O₂ qazı və ml şkalası. */
export function tube(g, gasMl) {
    const {x, top, mouth, hw} = TUBE;
    const gasY = top + gasMl * ML_PX;
    const path = () => {
        g.beginPath(); g.moveTo(x - hw, mouth); g.lineTo(x - hw, top + hw);
        g.arc(x, top + hw, hw, Math.PI, 0); g.lineTo(x + hw, mouth);
    };
    path(); g.fillStyle = "rgba(255,255,255,.35)"; g.fill();
    g.save(); path(); g.closePath(); g.clip();
    g.fillStyle = "rgba(150,205,232,.42)"; g.fillRect(x - hw, gasY, hw * 2, mouth - gasY);
    g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x - hw, gasY + 3); g.quadraticCurveTo(x, gasY - 2, x + hw, gasY + 3); g.stroke();
    g.restore();
    g.strokeStyle = "rgba(40,60,70,.55)"; g.lineWidth = 1; g.font = "600 9px system-ui, sans-serif";
    g.fillStyle = "rgba(30,50,60,.75)"; g.textAlign = "left";
    for (let ml = 1; ml <= 10; ml++) {
        const ty = top + ml * ML_PX;
        g.beginPath(); g.moveTo(x + hw - (ml % 2 ? 5 : 9), ty); g.lineTo(x + hw, ty); g.stroke();
        if (ml % 2 === 0) g.fillText(String(ml), x + hw + 3, ty + 3);
    }
    path(); g.lineWidth = 2; g.strokeStyle = "rgba(70,100,115,.85)"; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x - hw + 4, top + 16); g.lineTo(x - hw + 4, mouth - 10); g.stroke();
}

/** Arxadakı ştativ + probirkanı tutan sıxac. */
export function clampStand(g) {
    const rx = 990;
    g.fillStyle = "#3b4652"; g.beginPath(); g.roundRect(rx - 26, BENCH - 12, 52, 12, 4); g.fill();
    const rod = g.createLinearGradient(rx - 5, 0, rx + 5, 0);
    rod.addColorStop(0, "#8b98a6"); rod.addColorStop(0.5, "#e2e8f0"); rod.addColorStop(1, "#7b8794");
    g.fillStyle = rod; g.fillRect(rx - 5, 130, 10, BENCH - 142);
    g.fillStyle = "#9aa5b1"; g.fillRect(TUBE.x + TUBE.hw, 186, rx - TUBE.x - TUBE.hw, 7);
    g.fillStyle = "#334155"; g.beginPath(); g.roundRect(rx - 10, 178, 20, 22, 4); g.fill();
    g.fillStyle = "#b45309"; g.beginPath(); g.roundRect(TUBE.x - TUBE.hw - 4, 180, TUBE.hw * 2 + 8, 18, 5); g.fill();
}

/** Stolüstü lampa: kürə (bx, by); işıq açıq/qapalı, filtr rəngi, qızma halosu. */
export function lamp(g, bx, by, {on, filter, hovered, power = 1}) {
    const px = bx - 40;
    g.fillStyle = "rgba(10,20,30,.25)"; g.beginPath(); g.ellipse(px, BENCH + 3, 52, 6, 0, 0, TAU); g.fill();
    const base = g.createLinearGradient(0, BENCH - 16, 0, BENCH);
    base.addColorStop(0, "#1f6f5c"); base.addColorStop(1, "#134e40");
    g.fillStyle = base; g.beginPath(); g.roundRect(px - 42, BENCH - 16, 84, 16, 7); g.fill();
    g.fillStyle = on ? "#4ade80" : "#ef4444"; g.beginPath(); g.arc(px + 26, BENCH - 8, 4, 0, TAU); g.fill();
    const rod = g.createLinearGradient(px - 4, 0, px + 4, 0);
    rod.addColorStop(0, "#64748b"); rod.addColorStop(0.5, "#e2e8f0"); rod.addColorStop(1, "#64748b");
    g.fillStyle = rod; g.fillRect(px - 4, by - 4, 8, BENCH - 14 - by);
    g.fillStyle = "#334155"; g.beginPath(); g.arc(px, by, 7, 0, TAU); g.fill();
    g.fillRect(px, by - 3, bx - px - 26, 6);
    if (on) {
        const glow = g.createRadialGradient(bx, by, 2, bx, by, 34 + 10 * power);
        glow.addColorStop(0, "rgba(255,250,215,.95)"); glow.addColorStop(1, "rgba(255,240,180,0)");
        g.fillStyle = glow; g.beginPath(); g.arc(bx, by, 34 + 10 * power, 0, TAU); g.fill();
    }
    g.fillStyle = on ? "#fffbe6" : "#e2e8f0"; g.beginPath(); g.arc(bx, by, 12, 0, TAU); g.fill();
    const shade = g.createLinearGradient(0, by - 34, 0, by + 34);
    shade.addColorStop(0, "#2a8a72"); shade.addColorStop(0.45, "#47b394"); shade.addColorStop(1, "#155e4c");
    g.fillStyle = shade;
    g.beginPath(); g.moveTo(bx - 28, by - 15); g.lineTo(bx + 16, by - 33); g.lineTo(bx + 18, by - 31);
    g.lineTo(bx - 8, by - 12); g.lineTo(bx - 8, by + 12); g.lineTo(bx + 18, by + 31); g.lineTo(bx + 16, by + 33);
    g.lineTo(bx - 28, by + 15); g.closePath(); g.fill();
    g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(bx - 24, by - 12); g.lineTo(bx + 12, by - 28); g.stroke();
    if (filter) {
        g.fillStyle = rgba(filter, 0.55); g.strokeStyle = rgba(filter, 0.95); g.lineWidth = 2;
        g.beginPath(); g.ellipse(bx + 20, by, 6, 33, 0, 0, TAU); g.fill(); g.stroke();
    }
    if (hovered) {
        g.strokeStyle = "rgba(37,99,235,.5)"; g.setLineDash([5, 5]); g.lineWidth = 2;
        g.beginPath(); g.roundRect(px - 48, by - 42, bx - px + 74, BENCH - by + 46, 12); g.stroke(); g.setLineDash([]);
    }
}

/** Lampadan bitkiyə gedən işıq dəstəsi (rəng — filtr, şəffaflıq — intensivlik). */
export function beam(g, bx, by, color, alpha) {
    const x0 = bx + 18, x1 = BEAKER.x + 40;
    const grad = g.createLinearGradient(x0, 0, x1, 0);
    grad.addColorStop(0, rgba(color, alpha)); grad.addColorStop(1, rgba(color, alpha * 0.25));
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(x0, by - 31); g.lineTo(x1, by - 31 - (x1 - x0) * 0.08);
    g.lineTo(x1, by + 31 + (x1 - x0) * 0.08); g.lineTo(x0, by + 31); g.closePath(); g.fill();
}

/** İsti hava dalğaları (istilik ekranı yoxdursa və lampa yaxındırsa). */
export function heatWaves(g, bx, by, t, k) {
    g.strokeStyle = `rgba(239,68,68,${0.18 + 0.3 * k})`; g.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
        const x = bx + 36 + i * 14;
        g.beginPath();
        for (let y = -26; y <= 26; y += 4) g.lineTo(x + Math.sin(y * 0.25 + t * 6 + i) * 3, by + y);
        g.stroke();
    }
}

/** Termostatlı su hamamının gövdəsi + təyin edilmiş / faktiki temperatur ekranı + dəstək. */
export function thermostat(g, x0, y0, w, h, setT, waterT, knob, hovered) {
    g.fillStyle = "rgba(10,20,30,.25)"; g.beginPath(); g.ellipse(x0 + w / 2, BENCH + 3, w * 0.55, 7, 0, 0, TAU); g.fill();
    const body = g.createLinearGradient(0, y0, 0, y0 + h);
    body.addColorStop(0, "#e2e8f0"); body.addColorStop(1, "#94a3b8");
    g.fillStyle = body; g.beginPath(); g.roundRect(x0, y0, w, h, 6); g.fill();
    g.strokeStyle = "rgba(15,23,42,.25)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = "#0f1f1a"; g.beginPath(); g.roundRect(x0 + 48, y0 + 7, 112, h - 14, 4); g.fill();
    g.font = "700 13px ui-monospace, Menlo, monospace"; g.textAlign = "left";
    g.fillStyle = "#fbbf24"; g.fillText(`${Math.round(setT)}°`, x0 + 54, y0 + h / 2 + 5);
    g.fillStyle = "#a7f3d0"; g.textAlign = "right";
    g.fillText(`${waterT.toFixed(1).replace(".", ",")} °C`, x0 + 154, y0 + h / 2 + 5);
    const {x, y} = knob;
    const ang = -2.4 + ((setT - 5) / 40) * 4.8;
    g.fillStyle = "#1e293b"; g.beginPath(); g.arc(x, y, 13, 0, TAU); g.fill();
    g.strokeStyle = "#f8fafc"; g.lineWidth = 3; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(ang) * 10, y - Math.cos(ang) * 10); g.stroke();
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.6)"; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.arc(x, y, 19, 0, TAU); g.stroke(); g.setLineDash([]); }
}

/** Masanın ön kənarında xətkeş: sıfır stəkanın divarında, 0–100 sm. */
export function ruler(g, lampX, dCm) {
    const y = BENCH + 30, x1 = WALL_X, x0 = WALL_X - 102 * PX_CM;
    const wood = g.createLinearGradient(0, y, 0, y + 22);
    wood.addColorStop(0, "#fde68a"); wood.addColorStop(1, "#eab308");
    g.fillStyle = wood; g.beginPath(); g.roundRect(x0, y, x1 - x0 + 6, 22, 3); g.fill();
    g.strokeStyle = "rgba(66,32,6,.7)"; g.lineWidth = 1; g.font = "700 9px system-ui, sans-serif"; g.fillStyle = "#422006"; g.textAlign = "center";
    for (let cm = 0; cm <= 100; cm++) {
        const x = x1 - cm * PX_CM, len = cm % 10 === 0 ? 10 : cm % 5 === 0 ? 7 : 4;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + len); g.stroke();
        if (cm % 10 === 0) g.fillText(String(cm), x, y + 20);
    }
    g.fillStyle = "#dc2626";
    g.beginPath(); g.moveTo(lampX, y - 1); g.lineTo(lampX - 6, y - 9); g.lineTo(lampX + 6, y - 9); g.closePath(); g.fill();
    g.strokeStyle = "rgba(220,38,38,.55)"; g.setLineDash([3, 4]);
    g.beginPath(); g.moveTo(lampX, LAMP_Y + 14); g.lineTo(lampX, y - 9); g.stroke(); g.setLineDash([]);
    return dCm;
}

/** Rəngli şüşə filtr (tutacaqda). */
export function filterPlate(g, x, y, color, label, lifted) {
    if (!lifted) { g.fillStyle = "rgba(10,20,30,.2)"; g.beginPath(); g.ellipse(x, y + 1, 18, 3, 0, 0, TAU); g.fill(); }
    g.fillStyle = "#475569"; g.beginPath(); g.roundRect(x - 16, y - 8, 32, 8, 2); g.fill();
    g.fillStyle = rgba(color, 0.6); g.strokeStyle = rgba(color, 1); g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(x - 13, y - 52, 26, 46, 3); g.fill(); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x - 8, y - 46); g.lineTo(x - 8, y - 14); g.stroke();
    if (label) {
        g.font = "700 10px system-ui, sans-serif"; g.textAlign = "center"; g.fillStyle = "#334155";
        g.fillText(label, x, y + 14);
    }
}

/** Su ilə dolu şəffaf istilik ekranı (çən). s — miqyas (rəfdə kiçik). */
export function shield(g, x, by, s = 1) {
    const w = 26 * s, h = 170 * s;
    if (s === 1) { g.fillStyle = "rgba(10,20,30,.22)"; g.beginPath(); g.ellipse(x, by + 2, 24, 4, 0, 0, TAU); g.fill(); }
    g.fillStyle = "rgba(160,215,240,.45)"; g.fillRect(x - w / 2, by - h * 0.9, w, h * 0.9);
    g.fillStyle = "rgba(255,255,255,.6)"; g.fillRect(x - w / 2, by - h * 0.9 - 1, w, 2);
    g.strokeStyle = "rgba(70,100,115,.85)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x - w / 2, by - h); g.lineTo(x - w / 2, by); g.lineTo(x + w / 2, by); g.lineTo(x + w / 2, by - h); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.7)";
    g.beginPath(); g.moveTo(x - w / 2 + 4, by - h + 8); g.lineTo(x - w / 2 + 4, by - 6); g.stroke();
}

/** Qaşıq (ucunda NaHCO₃ tozu). */
export function spoon(g, x, y, tilt = -0.5) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    g.strokeStyle = "#94a3b8"; g.lineWidth = 4; g.lineCap = "round";
    g.beginPath(); g.moveTo(-44, 0); g.lineTo(0, 0); g.stroke();
    g.fillStyle = "#cbd5e1"; g.beginPath(); g.ellipse(10, 0, 13, 7, 0, 0, TAU); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(10, -3, 10, 5, 0, Math.PI, 0); g.fill();
    g.fillStyle = "rgba(148,163,184,.6)"; [[6, -5], [12, -6], [15, -4]].forEach(([a, b]) => { g.beginPath(); g.arc(a, b, 1, 0, TAU); g.fill(); });
    g.restore();
}

/** Ağ kafel + yod məhlulu olan Petri qabı. */
export function iodineTile(g) {
    g.fillStyle = "rgba(10,20,30,.2)"; g.beginPath(); g.ellipse(1095, BENCH + 2, 95, 6, 0, 0, TAU); g.fill();
    g.fillStyle = "#f8fafc"; g.beginPath(); g.roundRect(1008, BENCH - 10, 174, 10, 3); g.fill();
    g.strokeStyle = "rgba(15,23,42,.15)"; g.lineWidth = 1; g.stroke();
    g.fillStyle = "rgba(180,83,9,.75)"; g.beginPath(); g.ellipse(1140, BENCH - 15, 30, 7, 0, 0, TAU); g.fill();
    g.strokeStyle = "rgba(70,100,115,.8)"; g.lineWidth = 1.6;
    g.beginPath(); g.ellipse(1140, BENCH - 15, 33, 9, 0, 0, TAU); g.stroke();
    g.fillStyle = "#e2e8f0"; g.font = "700 10px system-ui, sans-serif"; g.textAlign = "center";
    g.fillText("Yod (I₂/KI)", 1140, BENCH + 38);
}

/** Yarpaq nümunəsi (yod testi üçün). color — cari rəng. */
export function sampleLeaf(g, x, y, color, lifted) {
    g.save(); g.translate(x, y - 6); g.rotate(-0.15);
    if (!lifted) { g.fillStyle = "rgba(10,20,30,.15)"; g.beginPath(); g.ellipse(2, 6, 22, 4, 0, 0, TAU); g.fill(); }
    g.beginPath(); g.moveTo(-22, 0); g.quadraticCurveTo(-4, -14, 22, 0); g.quadraticCurveTo(-4, 14, -22, 0);
    g.fillStyle = color; g.fill();
    g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 0.8; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(-22, 0); g.lineTo(20, 0);
    for (let i = -14; i < 16; i += 7) { g.moveTo(i, 0); g.lineTo(i + 6, -6); g.moveTo(i, 0); g.lineTo(i + 6, 6); }
    g.stroke();
    g.restore();
}

/** Amillər lövhəsi: işıq / CO₂ / temperatur payları (0..1), məhdudlaşdıran qırmızı. */
export function factorBoard(g, x, y, w, h, f, limiting, net, font) {
    g.fillStyle = "rgba(255,255,255,.93)"; g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill();
    g.strokeStyle = "rgba(15,23,42,.12)"; g.lineWidth = 1; g.stroke();
    g.textAlign = "left"; g.fillStyle = "#0f172a"; g.font = font(13, 800); g.fillText("Amillər", x + 12, y + 22);
    g.font = font(10, 600); g.fillStyle = "#475569"; g.fillText("6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂", x + 12, y + 40);
    const rows = [["light", "İşıq", "#eab308"], ["co2", "CO₂", "#0ea5e9"], ["temp", "Temperatur", "#f97316"]];
    rows.forEach(([id, label, color], i) => {
        const by = y + 60 + i * 42, v = Math.max(0, Math.min(1, f[id]));
        const lim = limiting === id;
        g.font = font(11, lim ? 800 : 700); g.fillStyle = lim ? "#b91c1c" : "#334155";
        g.fillText(label + (lim ? "  ← məhdudlaşdırır" : ""), x + 12, by);
        g.fillStyle = "#eef2f7"; g.beginPath(); g.roundRect(x + 12, by + 6, w - 24, 12, 6); g.fill();
        g.fillStyle = lim ? "#dc2626" : color; g.beginPath(); g.roundRect(x + 12, by + 6, Math.max(4, (w - 24) * v), 12, 6); g.fill();
    });
    g.font = font(10, 600); g.fillStyle = "#64748b";
    g.fillText(net > 0 ? "Ən qısa zolaq sürəti təyin edir" : "O₂ ayrılmır (tənəffüs ≥ fotosintez)", x + 12, y + h - 12);
}
