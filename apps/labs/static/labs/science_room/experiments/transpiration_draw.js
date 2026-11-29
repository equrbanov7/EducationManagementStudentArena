// Biologiya · Transpirasiya — rəsm köməkçiləri: yarpaqlı zoğ (damarlı yarpaqlar), potometr (şaquli boru,
// kapilyar, hava qabarcığı, kranlı rezervuar, su stəkanı), ventilyator, lampa, qızdırıcı, paket, vazelin, qayçı.
// Yalnız rəsm və həndəsə: vəziyyət transpiration.js-dədir.

export const BENCH = 560;
export const STEM_X = 520, BUNG_Y = 362, STEM_TOP = 78;
export const CAP_Y = 470, CAP_X0 = 985, MM_PX = 3, CAP_MM = 150;   // kapilyar: 0 mm sağda (x=985), 150 mm solda
export const RES = {x: 600, top: 348, bottom: 408, tapY: 436};
export const BEAKER = {x: 1035, y: BENCH, w: 80, h: 80};
export const PLACED = {fan: {x: 230, y: BENCH}, heater: {x: 340, y: BENCH}, lamp: {x: 680, y: BENCH}};
const TAU = Math.PI * 2;

/** 8 növbəli yarpağın həndəsəsi: əsas nöqtə, bucaq, uzunluq, en, sahə payı. */
export const LEAVES = Array.from({length: 8}, (_, i) => {
    const side = i % 2 ? -1 : 1;
    const y = 322 - i * 32, len = 92 - i * 6;
    const ang = side === 1 ? -0.36 - i * 0.03 : Math.PI + 0.36 + i * 0.03;
    return {i, side, x: STEM_X, y, len, wid: len * 0.34, pet: 14, ang, area: (len / 92) ** 2, up: side === 1 ? -1 : 1};
});

/** Nöqtə yarpağın üstündədirmi? Qaytarır {upper:boolean} və ya null. */
export function leafHit(L, p, flutter = 0) {
    const a = L.ang + flutter, dx = p.x - L.x, dy = p.y - L.y;
    const u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a);
    if (u < L.pet - 2 || u > L.pet + L.len + 4) return null;
    const k = (u - L.pet) / L.len, half = L.wid * Math.sin(Math.PI * Math.min(1, Math.max(0, k)) ** 0.8) + 5;
    if (Math.abs(v) > half) return null;
    return {upper: v * L.up > 0};
}
/** Yarpağın lövhəsi üzərində nöqtə (u: 0..1 boyunca, v: −1..1 en üzrə) dünyada. */
export function leafPoint(L, u, v, flutter = 0) {
    const a = L.ang + flutter, uu = L.pet + L.len * u, vv = v * L.wid * 0.6;
    return {x: L.x + uu * Math.cos(a) - vv * Math.sin(a), y: L.y + uu * Math.sin(a) + vv * Math.cos(a)};
}

function bladePath(g, L) {
    const {pet, len, wid} = L;
    g.beginPath();
    g.moveTo(pet, 0);
    g.bezierCurveTo(pet + len * 0.15, -wid * 1.25, pet + len * 0.72, -wid * 0.95, pet + len, 0);
    g.bezierCurveTo(pet + len * 0.72, wid * 0.95, pet + len * 0.15, wid * 1.25, pet, 0);
    g.closePath();
}

/** Yarpaq: saplaq, üst səth (tünd), alt səth zolağı (açıq), damarlar, vazelin örtüyü, seçim halqası. */
export function leaf(g, L, {flutter = 0, vasU = false, vasL = false, wilt = 0, highlight = null}) {
    g.save();
    g.translate(L.x, L.y); g.rotate(L.ang + flutter + wilt * L.side * 0.5);
    g.strokeStyle = "#4d7c0f"; g.lineWidth = 3; g.lineCap = "round";
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L.pet * 0.5, -2 * L.up, L.pet + 2, 0); g.stroke();
    bladePath(g, L);
    const grad = g.createLinearGradient(0, -L.wid * L.up, 0, L.wid * L.up);
    grad.addColorStop(0, "#9bd16a"); grad.addColorStop(0.42, "#4f9a2c"); grad.addColorStop(1, "#2f6d1b");
    g.fillStyle = grad; g.fill();
    g.save(); g.clip();
    // alt səth (açıq, tüklü) — aşağıya baxan yarım
    g.fillStyle = "rgba(200,230,170,.5)";
    g.fillRect(L.pet, L.up < 0 ? L.wid * 0.35 : -L.wid * 1.4, L.len + 2, L.wid * 1.05);
    for (const [on, sgn] of [[vasU, L.up], [vasL, -L.up]]) {
        if (!on) continue;
        g.fillStyle = "rgba(255,248,225,.62)";
        g.fillRect(L.pet, sgn > 0 ? 0 : -L.wid * 1.4, L.len + 2, L.wid * 1.4);
        g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(L.pet + L.len * 0.2, sgn * L.wid * 0.45); g.lineTo(L.pet + L.len * 0.6, sgn * L.wid * 0.5); g.stroke();
    }
    g.restore();
    g.strokeStyle = "rgba(225,245,200,.8)"; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(L.pet, 0); g.lineTo(L.pet + L.len * 0.96, 0); g.stroke();
    g.lineWidth = 0.8; g.strokeStyle = "rgba(225,245,200,.55)";
    for (let k = 1; k <= 5; k++) {
        const u = L.pet + L.len * (0.12 + k * 0.14), reach = L.wid * (0.85 - k * 0.1);
        for (const s of [-1, 1]) {
            g.beginPath(); g.moveTo(u, 0);
            g.quadraticCurveTo(u + L.len * 0.06, s * reach * 0.6, u + L.len * 0.14, s * reach); g.stroke();
        }
    }
    bladePath(g, L); g.strokeStyle = "rgba(25,60,15,.55)"; g.lineWidth = 1; g.stroke();
    if (highlight) {
        g.save(); bladePath(g, L); g.clip();
        g.fillStyle = "rgba(37,99,235,.28)";
        const s = highlight === "upper" ? L.up : -L.up;
        if (highlight === "all") g.fillRect(L.pet, -L.wid * 1.4, L.len + 2, L.wid * 2.8);
        else g.fillRect(L.pet, s > 0 ? 0 : -L.wid * 1.4, L.len + 2, L.wid * 1.4);
        g.restore();
        bladePath(g, L); g.strokeStyle = "rgba(37,99,235,.9)"; g.lineWidth = 2; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
    }
    g.restore();
}

/** Gövdə + qönçə + kəsilmiş yarpaqların izi. */
export function stem(g, cut) {
    const grad = g.createLinearGradient(STEM_X - 4, 0, STEM_X + 4, 0);
    grad.addColorStop(0, "#3f6212"); grad.addColorStop(0.5, "#84cc16"); grad.addColorStop(1, "#3f6212");
    g.strokeStyle = grad; g.lineWidth = 7; g.lineCap = "round";
    g.beginPath(); g.moveTo(STEM_X, BUNG_Y + 30); g.quadraticCurveTo(STEM_X + 4, 220, STEM_X - 2, STEM_TOP); g.stroke();
    g.fillStyle = "#65a30d"; g.beginPath(); g.ellipse(STEM_X - 2, STEM_TOP - 6, 5, 9, 0, 0, TAU); g.fill();
    LEAVES.forEach((L, i) => {
        if (!cut[i]) return;
        g.fillStyle = "#a16207"; g.beginPath(); g.ellipse(L.x + L.side * 5, L.y, 4, 3, 0, 0, TAU); g.fill();
    });
}

/** Potometr: rezin tıxac, şaquli boru, dirsək, kapilyar (şkala ilə), stəkan, rezervuar + kran, ştativ. */
export function potometer(g, {pos, tapOpen, resLevel, font}) {
    // ştativ
    g.fillStyle = "#3b4652"; g.beginPath(); g.roundRect(415, BENCH - 12, 80, 12, 4); g.fill();
    const rod = g.createLinearGradient(450, 0, 460, 0);
    rod.addColorStop(0, "#8b98a6"); rod.addColorStop(0.5, "#e2e8f0"); rod.addColorStop(1, "#7b8794");
    g.fillStyle = rod; g.fillRect(450, 392, 10, BENCH - 404);
    g.fillStyle = "#9aa5b1"; g.fillRect(455, 414, STEM_X - 455, 7);
    g.fillStyle = "#334155"; g.beginPath(); g.roundRect(STEM_X - 13, 408, 26, 18, 5); g.fill();
    // stəkan (kapilyarın ucu suda)
    const bx = BEAKER.x, top = BENCH - BEAKER.h;
    g.fillStyle = "rgba(10,20,30,.22)"; g.beginPath(); g.ellipse(bx, BENCH + 2, 55, 6, 0, 0, TAU); g.fill();
    g.fillStyle = "rgba(125,200,235,.45)"; g.fillRect(bx - 38, top + 22, 76, BEAKER.h - 24);
    // borular (şüşə, içi su)
    const glass = (draw) => {
        g.lineCap = "round"; g.lineJoin = "round";
        g.strokeStyle = "rgba(70,100,115,.85)"; g.lineWidth = 10; draw();
        g.strokeStyle = "rgba(170,220,240,.95)"; g.lineWidth = 6; draw();
    };
    glass(() => { g.beginPath(); g.moveTo(STEM_X, BUNG_Y); g.lineTo(STEM_X, CAP_Y - 12); g.quadraticCurveTo(STEM_X, CAP_Y, STEM_X + 12, CAP_Y); g.lineTo(CAP_X0 + 25, CAP_Y); g.quadraticCurveTo(bx - 10, CAP_Y, bx - 10, CAP_Y + 20); g.lineTo(bx - 10, BENCH - 14); g.stroke(); });
    glass(() => { g.beginPath(); g.moveTo(RES.x, RES.bottom); g.lineTo(RES.x, CAP_Y); g.stroke(); });
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(STEM_X + 14, CAP_Y - 2.5); g.lineTo(CAP_X0 + 20, CAP_Y - 2.5); g.stroke();
    // stəkanın şüşəsi
    g.strokeStyle = "rgba(70,100,115,.85)"; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(bx - 44, top); g.lineTo(bx - 40, top + 4); g.lineTo(bx - 40, BENCH - 6); g.quadraticCurveTo(bx - 40, BENCH, bx - 34, BENCH);
    g.lineTo(bx + 34, BENCH); g.quadraticCurveTo(bx + 40, BENCH, bx + 40, BENCH - 6); g.lineTo(bx + 40, top + 4); g.stroke();
    // hava qabarcığı
    const qx = CAP_X0 - pos * MM_PX;
    g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(51,65,85,.8)"; g.lineWidth = 1;
    g.beginPath(); g.roundRect(qx - 7, CAP_Y - 3, 14, 6, 3); g.fill(); g.stroke();
    // şkala
    g.fillStyle = "#fefce8"; g.beginPath(); g.roundRect(CAP_X0 - CAP_MM * MM_PX - 8, CAP_Y + 8, CAP_MM * MM_PX + 16, 20, 3); g.fill();
    g.strokeStyle = "rgba(66,32,6,.25)"; g.lineWidth = 1; g.stroke();
    g.strokeStyle = "#422006"; g.fillStyle = "#422006"; g.font = font(9, 700); g.textAlign = "center";
    for (let mm = 0; mm <= CAP_MM; mm += 5) {
        const x = CAP_X0 - mm * MM_PX, l = mm % 10 === 0 ? 7 : 4;
        g.beginPath(); g.moveTo(x, CAP_Y + 8); g.lineTo(x, CAP_Y + 8 + l); g.stroke();
        if (mm % 20 === 0) g.fillText(String(mm), x, CAP_Y + 26);
    }
    g.fillStyle = "#dc2626"; g.beginPath(); g.moveTo(qx, CAP_Y + 8); g.lineTo(qx - 5, CAP_Y + 15); g.lineTo(qx + 5, CAP_Y + 15); g.closePath(); g.fill();
    // rezervuar + kran
    const rx = RES.x, rh = RES.bottom - RES.top;
    g.fillStyle = "rgba(225,242,250,.35)"; g.beginPath(); g.roundRect(rx - 22, RES.top, 44, rh, 8); g.fill();
    g.fillStyle = "rgba(125,200,235,.6)";
    g.beginPath(); g.roundRect(rx - 20, RES.top + rh * (1 - resLevel), 40, rh * resLevel - 2, 6); g.fill();
    g.strokeStyle = "rgba(70,100,115,.85)"; g.lineWidth = 2; g.beginPath(); g.roundRect(rx - 22, RES.top, 44, rh, 8); g.stroke();
    g.fillStyle = "#475569"; g.beginPath(); g.arc(rx, RES.tapY, 8, 0, TAU); g.fill();
    g.save(); g.translate(rx, RES.tapY); g.rotate(tapOpen ? Math.PI / 2 : 0);
    g.fillStyle = tapOpen ? "#2563eb" : "#dc2626"; g.beginPath(); g.roundRect(-17, -3.5, 34, 7, 3.5); g.fill();
    g.restore();
    // tıxac
    g.fillStyle = "#9a3412"; g.beginPath(); g.moveTo(STEM_X - 14, BUNG_Y - 16); g.lineTo(STEM_X + 14, BUNG_Y - 16); g.lineTo(STEM_X + 10, BUNG_Y + 4); g.lineTo(STEM_X - 10, BUNG_Y + 4); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,.2)"; g.fillRect(STEM_X - 12, BUNG_Y - 14, 6, 16);
}

/** Ventilyator (dayaqlı). (x — dayaq, y — masa), sürət 0..3, bucaq — pərlər. */
export function fan(g, x, y, speed, blade, hovered) {
    const hx = x, hy = y - 330;
    g.fillStyle = "rgba(10,20,30,.25)"; g.beginPath(); g.ellipse(x, y + 2, 50, 6, 0, 0, TAU); g.fill();
    g.fillStyle = "#334155"; g.beginPath(); g.ellipse(x, y - 6, 44, 9, 0, 0, TAU); g.fill();
    g.fillStyle = "#94a3b8"; g.fillRect(x - 4, hy + 30, 8, y - hy - 36);
    g.fillStyle = "#475569"; g.beginPath(); g.roundRect(hx - 30, hy - 14, 26, 28, 8); g.fill();
    g.save(); g.translate(hx + 8, hy);
    g.fillStyle = "rgba(226,232,240,.35)"; g.beginPath(); g.ellipse(0, 0, 22, 56, 0, 0, TAU); g.fill();
    g.fillStyle = "rgba(100,116,139,.75)";
    for (let k = 0; k < 3; k++) {
        const a = blade + (k * TAU) / 3;
        g.beginPath(); g.ellipse(Math.cos(a) * 9, Math.sin(a) * 26, 8, 22, a, 0, TAU); g.fill();
    }
    g.fillStyle = "#1e293b"; g.beginPath(); g.ellipse(0, 0, 6, 10, 0, 0, TAU); g.fill();
    g.strokeStyle = "#64748b"; g.lineWidth = 1.2;
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.ellipse(0, 0, 22 * (1 - Math.abs(k) * 0.3), 56, 0, 0, TAU); g.stroke(); }
    g.restore();
    g.fillStyle = "#1e293b"; g.beginPath(); g.arc(x + 24, y - 8, 7, 0, TAU); g.fill();
    g.fillStyle = "#f8fafc"; g.font = "800 9px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(String(speed), x + 24, y - 5);
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.roundRect(x - 50, hy - 62, 92, y - hy + 66, 12); g.stroke(); g.setLineDash([]); }
}

/** Külək axını (ventilyatordan zoğa). */
export function windStreaks(g, x0, t, k) {
    g.strokeStyle = `rgba(148,163,184,${0.25 + 0.2 * k})`; g.lineWidth = 1.5; g.lineCap = "round";
    for (let i = 0; i < 9; i++) {
        const y = 150 + i * 20 + Math.sin(i * 2.3) * 8, ph = ((t * (0.6 + 0.5 * k) + i * 0.37) % 1);
        const x = x0 + ph * 380;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 18, y - 4, x + 36 + 20 * k, y + Math.sin(t * 5 + i) * 3); g.stroke();
    }
}

/** Stolüstü lampa. placed — zoğa yönəlmiş hündür vəziyyət. */
export function lamp(g, x, y, placed, hovered) {
    const top = placed ? 48 : y - 100, head = placed ? {x: x - 80, y: 62, a: 2.2} : {x: x + 30, y: y - 100, a: 1.2};
    g.fillStyle = "rgba(10,20,30,.25)"; g.beginPath(); g.ellipse(x, y + 2, 46, 6, 0, 0, TAU); g.fill();
    g.fillStyle = "#1f6f5c"; g.beginPath(); g.roundRect(x - 38, y - 14, 76, 14, 6); g.fill();
    g.fillStyle = "#94a3b8"; g.fillRect(x - 3, top, 6, y - 14 - top);
    g.strokeStyle = "#94a3b8"; g.lineWidth = 5; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, top); g.lineTo(head.x, head.y); g.stroke();
    g.save(); g.translate(head.x, head.y); g.rotate(head.a);
    if (placed) {
        const glow = g.createRadialGradient(28, 0, 2, 28, 0, 50);
        glow.addColorStop(0, "rgba(255,250,215,.95)"); glow.addColorStop(1, "rgba(255,240,180,0)");
        g.fillStyle = glow; g.beginPath(); g.arc(28, 0, 50, 0, TAU); g.fill();
    }
    const sh = g.createLinearGradient(0, -26, 0, 26);
    sh.addColorStop(0, "#2a8a72"); sh.addColorStop(0.5, "#47b394"); sh.addColorStop(1, "#155e4c");
    g.fillStyle = sh; g.beginPath(); g.moveTo(-8, -11); g.lineTo(26, -26); g.lineTo(26, 26); g.lineTo(-8, 11); g.closePath(); g.fill();
    g.fillStyle = placed ? "#fffbe6" : "#e2e8f0"; g.beginPath(); g.ellipse(26, 0, 4, 24, 0, 0, TAU); g.fill();
    g.restore();
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.arc(head.x, head.y, 40, 0, TAU); g.stroke(); g.setLineDash([]); }
}

/** Yağlı radiator (qızdırıcı). power 0..3. */
export function heater(g, x, y, power, hovered) {
    g.fillStyle = "rgba(10,20,30,.25)"; g.beginPath(); g.ellipse(x, y + 2, 50, 6, 0, 0, TAU); g.fill();
    const hot = power / 3;
    for (let k = 0; k < 6; k++) {
        const fx = x - 40 + k * 14;
        const grad = g.createLinearGradient(fx, 0, fx + 12, 0);
        grad.addColorStop(0, hot ? `rgb(${200 + 40 * hot},${120 - 40 * hot},${90 - 40 * hot})` : "#cbd5e1");
        grad.addColorStop(1, hot ? `rgb(${150 + 40 * hot},${70 - 20 * hot},50)` : "#94a3b8");
        g.fillStyle = grad; g.beginPath(); g.roundRect(fx, y - 78, 12, 68, 6); g.fill();
    }
    g.fillStyle = "#334155"; g.fillRect(x - 44, y - 12, 88, 6); g.fillRect(x - 40, y - 8, 6, 8); g.fillRect(x + 34, y - 8, 6, 8);
    g.fillStyle = "#1e293b"; g.beginPath(); g.arc(x + 48, y - 60, 8, 0, TAU); g.fill();
    g.fillStyle = "#f8fafc"; g.font = "800 9px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(String(power), x + 48, y - 57);
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.55)"; g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.roundRect(x - 52, y - 92, 112, 96, 10); g.stroke(); g.setLineDash([]); }
}

/** Zoğun üstünə geyindirilmiş şəffaf polietilen paket (fog 0..1 — kondensat damcıları). */
export function bag(g, fog) {
    g.beginPath();
    g.moveTo(STEM_X - 16, BUNG_Y - 18);
    g.bezierCurveTo(STEM_X - 150, 300, STEM_X - 170, 120, STEM_X - 70, 46);
    g.quadraticCurveTo(STEM_X, 20, STEM_X + 70, 46);
    g.bezierCurveTo(STEM_X + 170, 120, STEM_X + 150, 300, STEM_X + 16, BUNG_Y - 18);
    g.closePath();
    g.fillStyle = `rgba(226,240,248,${0.18 + 0.2 * fog})`; g.fill();
    g.strokeStyle = "rgba(148,163,184,.8)"; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(STEM_X - 120, 260); g.quadraticCurveTo(STEM_X - 140, 160, STEM_X - 90, 80); g.stroke();
    g.fillStyle = "#e11d48"; g.beginPath(); g.roundRect(STEM_X - 20, BUNG_Y - 22, 40, 6, 3); g.fill();
    const n = Math.floor(fog * 70);
    g.fillStyle = "rgba(255,255,255,.85)";
    for (let i = 0; i < n; i++) {
        const a = (i * 2.399) % TAU, r = 0.55 + ((i * 0.618) % 0.4);
        const px = STEM_X + Math.cos(a) * 135 * r, py = 200 + Math.sin(a) * 140 * r;
        g.beginPath(); g.arc(px, py, 1.4 + (i % 3) * 0.6, 0, TAU); g.fill();
    }
}

/** Rəfdəki qatlanmış paket. */
export function bagFolded(g, x, y) {
    g.fillStyle = "rgba(226,240,248,.7)"; g.strokeStyle = "rgba(148,163,184,.9)"; g.lineWidth = 1.2;
    g.beginPath(); g.roundRect(x - 30, y - 36, 60, 36, 4); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - 30, y - 24); g.lineTo(x + 30, y - 24); g.moveTo(x - 30, y - 12); g.lineTo(x + 30, y - 12); g.stroke();
    g.fillStyle = "#e11d48"; g.fillRect(x - 4, y - 36, 8, 36);
}

/** Vazelin bankası. */
export function jar(g, x, y) {
    g.fillStyle = "rgba(10,20,30,.2)"; g.beginPath(); g.ellipse(x, y + 1, 28, 4, 0, 0, TAU); g.fill();
    const body = g.createLinearGradient(x - 24, 0, x + 24, 0);
    body.addColorStop(0, "#e7e5e4"); body.addColorStop(0.5, "#fffbeb"); body.addColorStop(1, "#d6d3d1");
    g.fillStyle = body; g.beginPath(); g.roundRect(x - 24, y - 40, 48, 40, 6); g.fill();
    g.fillStyle = "#0e7490"; g.beginPath(); g.roundRect(x - 26, y - 50, 52, 12, 4); g.fill();
    g.fillStyle = "#0f172a"; g.font = "800 10px system-ui, sans-serif"; g.textAlign = "center"; g.fillText("Vazelin", x, y - 16);
}

/** Qayçı. */
export function scissors(g, x, y, open = 0.25) {
    g.save(); g.translate(x, y - 14);
    for (const s of [-1, 1]) {
        g.save(); g.rotate(s * open);
        g.fillStyle = "#cbd5e1"; g.beginPath(); g.moveTo(0, -2); g.lineTo(42, -1 * s); g.lineTo(0, 3); g.closePath(); g.fill();
        g.strokeStyle = "#dc2626"; g.lineWidth = 4; g.beginPath(); g.ellipse(-14, s * 6, 9, 6, 0, 0, TAU); g.stroke();
        g.restore();
    }
    g.fillStyle = "#475569"; g.beginPath(); g.arc(0, 0, 3, 0, TAU); g.fill();
    g.restore();
}

/** Kapilyarın ×5 böyüdülmüş görüntüsü (masanın ön üzündə). */
export function capInset(g, pos, font) {
    const x = 560, y = 598, w = 430, h = 92, k = 5, cy = y + 44;
    g.fillStyle = "rgba(255,255,255,.95)"; g.beginPath(); g.roundRect(x, y, w, h, 10); g.fill();
    g.save(); g.beginPath(); g.roundRect(x + 4, y + 4, w - 8, h - 8, 8); g.clip();
    const center = x + w / 2, mmPx = MM_PX * k;
    g.fillStyle = "rgba(170,220,240,.9)"; g.fillRect(x, cy - 10, w, 20);
    g.strokeStyle = "rgba(70,100,115,.85)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, cy - 11); g.lineTo(x + w, cy - 11); g.moveTo(x, cy + 11); g.lineTo(x + w, cy + 11); g.stroke();
    g.strokeStyle = "#422006"; g.fillStyle = "#422006"; g.font = font(10, 700); g.textAlign = "center"; g.lineWidth = 1;
    for (let mm = Math.floor(pos - 16); mm <= pos + 16; mm++) {
        if (mm < 0 || mm > CAP_MM) continue;
        const px = center - (mm - pos) * mmPx, l = mm % 5 === 0 ? 12 : 6;
        g.beginPath(); g.moveTo(px, cy + 13); g.lineTo(px, cy + 13 + l); g.stroke();
        if (mm % 5 === 0) g.fillText(`${mm}`, px, cy + 38);
    }
    g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(51,65,85,.9)"; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(center - 30, cy - 9, 60, 18, 9); g.fill(); g.stroke();
    g.fillStyle = "rgba(255,255,255,.9)"; g.fillRect(center - 20, cy - 6, 30, 3);
    g.restore();
    g.fillStyle = "#334155"; g.font = font(10, 800); g.textAlign = "left";
    g.fillText("Kapilyar ×5 · mm", x + 10, y + 16);
    g.textAlign = "right"; g.fillText("← zoğa doğru", x + w - 10, y + 16);
}
