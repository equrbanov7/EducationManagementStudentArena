// «Ağac ölçmə» — səhnə: meşə kənarı yandan, müşahidəçi klinometrlə, baxış şüaları və bucaqlar,
// solda gövdənin böyüdülmüş dibi (ölçü lenti ilə). Miqyas: 19 px = 1 m.
import {BH, EYE, PLOT, XMAX, diameterAt, species} from "./agro_tree_model.js";

export const SC = 19, X0 = 30, GY = 652;
export const px = x => X0 + x * SC, mx = p => (p - X0) / SC;
export const INSET = {x: 16, y: 16, w: 250, h: 318, y0: 300, k: 118, cx: 150};   // y0 — yer səviyyəsi, k — px/m
export const insetY = h => INSET.y0 - h * INSET.k, insetH = y => (INSET.y0 - y) / INSET.k;
const hash = n => { const s = Math.sin(n * 91.7 + 13.1) * 43758.5453; return s - Math.floor(s); };
const LEAF = {sam: ["#1f5a3c", "#2c7550", "#184a30"], palid: ["#4c7f2e", "#679a3a", "#3a6a24"], fistiq: ["#3f8a4a", "#5aa860", "#2f7240"], veles: ["#6b9a3a", "#86b44c", "#557f2c"]};
const BARK = {sam: "#8a5a3a", palid: "#5d4630", fistiq: "#8b8f8a", veles: "#6f6558"};

export function createScene(kit) {
    const {draw, fx, fmt} = kit;
    const text = (g, s, x, y, size = 14, col = "#102a1c", al = "left", wt = 700) => { g.font = draw.font(size, wt); g.fillStyle = col; g.textAlign = al; g.fillText(s, x, y); };
    const sway = (tr, t) => Math.sin(t * 0.9 + tr.i * 1.7) * tr.H * 0.11;
    /** Təpənin ekrandakı yeri (külək yellədir). */
    const topPoint = (tr, t) => ({x: px(tr.x) + sway(tr, t), y: GY - tr.H * SC});
    const trunkW = tr => Math.max(6, (tr.d / 100) * SC * 2.4);

    function backdrop(g, t) {
        const sky = g.createLinearGradient(0, 0, 0, GY); sky.addColorStop(0, "#8fc7ea"); sky.addColorStop(0.7, "#dff0e6"); sky.addColorStop(1, "#eef5d8");
        g.fillStyle = sky; g.fillRect(0, 0, 1200, GY);
        const sun = g.createRadialGradient(1040, 96, 6, 1040, 96, 120); sun.addColorStop(0, "rgba(255,246,200,.95)"); sun.addColorStop(0.2, "rgba(255,226,140,.6)"); sun.addColorStop(1, "rgba(255,220,140,0)");
        g.fillStyle = sun; g.fillRect(920, 0, 240, 220);
        g.fillStyle = "rgba(255,255,255,.75)";
        for (let i = 0; i < 4; i++) { const cx = ((i * 340 + t * (6 + i * 2)) % 1400) - 100, cy = 70 + i * 38; g.beginPath(); g.ellipse(cx, cy, 60, 15, 0, 0, 6.283); g.ellipse(cx + 34, cy - 10, 38, 15, 0, 0, 6.283); g.ellipse(cx - 36, cy - 5, 30, 11, 0, 0, 6.283); g.fill(); }
        g.fillStyle = "#a9c9b5"; g.beginPath(); g.moveTo(0, GY);
        for (let x = 0; x <= 1200; x += 40) g.lineTo(x, 470 - 60 * Math.sin(x / 190) - 30 * Math.sin(x / 71 + 1));
        g.lineTo(1200, GY); g.fill();
        g.fillStyle = "#7fae8c";                                         // uzaq meşə
        for (let i = 0; i < 64; i++) { const x = i * 19.5 - 8, h = 60 + 46 * hash(i); g.beginPath(); g.moveTo(x - 14, GY); g.lineTo(x, GY - 90 - h); g.lineTo(x + 14, GY); g.fill(); }
        const gr = g.createLinearGradient(0, GY, 0, 720); gr.addColorStop(0, "#6fa046"); gr.addColorStop(1, "#4f7c33");
        g.fillStyle = gr; g.fillRect(0, GY, 1200, 720 - GY);
        g.strokeStyle = "rgba(42,86,30,.55)"; g.lineWidth = 1.6; g.beginPath();
        for (let i = 0; i < 150; i++) { const x = hash(i + 5) * 1200, y = GY + 4 + hash(i + 77) * 58, b = Math.sin(t * 1.6 + i) * 2.5; g.moveTo(x, y); g.lineTo(x + b, y - 9); }
        g.stroke();
        // metr xətti və meydançanın sərhəd payaları
        g.fillStyle = "rgba(16,42,28,.8)"; g.fillRect(px(0), GY + 30, XMAX * SC, 2);
        for (let m = 0; m <= XMAX; m += 5) { g.fillRect(px(m) - 1, GY + 24, 2, m % 10 ? 8 : 14); if (m % 10 === 0) text(g, `${m} m`, px(m), GY + 56, 14, "#f2f8e6", "center"); }
        for (const x of [PLOT.x0, PLOT.x1]) { g.fillStyle = "#f4f1e6"; g.fillRect(px(x) - 2, GY - 34, 4, 38); g.fillStyle = "#d4473a"; g.beginPath(); g.moveTo(px(x) + 2, GY - 34); g.lineTo(px(x) + 22, GY - 27); g.lineTo(px(x) + 2, GY - 20); g.fill(); }
    }
    function tree(g, tr, t, sel) {
        const x = px(tr.x), s = sway(tr, t), H = tr.H * SC, w = trunkW(tr), cols = LEAF[tr.sp], sp = species(tr.sp), base = sp.conifer ? 0.38 : 0.42;
        g.fillStyle = "rgba(20,40,20,.22)"; g.beginPath(); g.ellipse(x, GY + 3, 34, 6, 0, 0, 6.283); g.fill();
        const tg = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); tg.addColorStop(0, fx.mix(BARK[tr.sp], "#000000", 0.25)); tg.addColorStop(0.45, BARK[tr.sp]); tg.addColorStop(1, fx.mix(BARK[tr.sp], "#000000", 0.4));
        g.fillStyle = tg; g.beginPath(); g.moveTo(x - w * 0.75, GY); g.quadraticCurveTo(x - w / 2, GY - 20, x - w / 2 + 1, GY - 40);
        g.lineTo(x + s * 0.8 - 1.5, GY - H * 0.94); g.lineTo(x + s * 0.8 + 1.5, GY - H * 0.94); g.lineTo(x + w / 2 - 1, GY - 40); g.quadraticCurveTo(x + w / 2, GY - 20, x + w * 0.75, GY); g.fill();
        if (sp.conifer) {
            for (let k = 0; k < 6; k++) {
                const u0 = base + ((1 - base) * k) / 6, y0 = GY - H * u0, y1 = GY - H * Math.min(1, u0 + (1 - base) * 0.3), hw = (H * 0.16 + 14) * (1 - k / 7.2), sx = s * u0;
                g.fillStyle = cols[k % 3]; g.beginPath(); g.moveTo(x + sx - hw, y0); g.quadraticCurveTo(x + sx, y0 + 9, x + sx + hw, y0); g.lineTo(x + s * Math.min(1, u0 + 0.2), y1); g.fill();
            }
            g.fillStyle = cols[1]; g.beginPath(); g.moveTo(x + s * 0.9 - 9, GY - H * 0.9); g.lineTo(x + s, GY - H); g.lineTo(x + s * 0.9 + 9, GY - H * 0.9); g.fill();
        } else {
            const R = H * 0.2 + 16;
            for (let k = 0; k < 9; k++) {
                const u = base + 0.08 + (1 - base - 0.1) * hash(tr.i * 9 + k), a = hash(tr.i * 5 + k + 40) - 0.5, r = R * (0.62 + 0.4 * hash(k + tr.i)) * (1 - 0.55 * Math.abs(u - 0.72) / 0.4);
                g.fillStyle = cols[k % 3]; g.beginPath(); g.arc(x + s * u + a * R * 1.5, GY - H * u, Math.max(10, r), 0, 6.283); g.fill();
            }
            g.fillStyle = cols[1]; g.beginPath(); g.arc(x + s, GY - H + 13, 14, 0, 6.283); g.fill();
        }
        draw.tag(g, `${tr.i + 1}`, x, GY + 2, {size: 15, bg: sel ? "#ffd75e" : "rgba(255,255,255,.9)", color: "#102a1c"});
    }
    /** Seçilmiş ağacın gövdəsindəki lent (əsas səhnədə kiçik zolaq). */
    function band(g, tr, th) { const x = px(tr.x), w = trunkW(tr) + 4; g.fillStyle = "#ffd22e"; g.fillRect(x - w / 2, GY - th * SC - 2, w, 4); g.strokeStyle = "#7a5a00"; g.lineWidth = 1; g.strokeRect(x - w / 2, GY - th * SC - 2, w, 4); }
    function observer(g, xo, dir, t, held) {
        const x = px(xo), y = GY, ey = GY - EYE * SC;
        g.fillStyle = "rgba(20,40,20,.3)"; g.beginPath(); g.ellipse(x, y + 2, 15, 4, 0, 0, 6.283); g.fill();
        g.strokeStyle = "#2b3a4a"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(x - 4, y - 15); g.lineTo(x - 6, y); g.moveTo(x + 3, y - 15); g.lineTo(x + 6, y); g.stroke();
        g.fillStyle = "#e0702a"; draw.roundRect(g, x - 8, y - 29, 16, 17, 5); g.fill();
        g.fillStyle = "#e8b98f"; g.beginPath(); g.arc(x, ey - 1, 5.5, 0, 6.283); g.fill();
        g.fillStyle = "#f2c230"; g.beginPath(); g.arc(x, ey - 3, 6.5, Math.PI, 0); g.fill(); g.fillRect(x - 8 + dir * 2, ey - 4, 16, 2.5);
        g.strokeStyle = "#e0702a"; g.lineWidth = 4; g.beginPath(); g.moveTo(x + dir * 5, y - 25); g.lineTo(x + dir * 12, ey + 1); g.stroke();
        g.fillStyle = "#1c2430"; draw.roundRect(g, x + dir * 12 - 5, ey - 4, 10, 8, 2); g.fill();
        draw.grabHalo(g, x, y - 16, 27 + Math.sin(t * 3) * 1.5, held);
    }
    /** Baxış şüaları, bucaq qövsləri və məsafə. m — klinometrin göstəricisi. */
    function rays(g, tr, xo, m, t) {
        const ex = px(xo), ey = GY - EYE * SC, top = topPoint(tr, t), bx = px(tr.x), dir = tr.x >= xo ? 1 : -1;
        g.setLineDash([6, 6]); g.strokeStyle = "rgba(16,42,28,.6)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(ex, ey); g.lineTo(bx, ey); g.stroke(); g.setLineDash([]);
        g.lineWidth = 2.6; g.strokeStyle = "#e0492c"; g.beginPath(); g.moveTo(ex, ey); g.lineTo(top.x, top.y); g.stroke();
        g.strokeStyle = "#1f6fd0"; g.beginPath(); g.moveTo(ex, ey); g.lineTo(bx, GY); g.stroke();
        const a1 = Math.atan2(top.y - ey, top.x - ex), a0 = dir > 0 ? 0 : Math.PI, a2 = Math.atan2(GY - ey, bx - ex);
        g.strokeStyle = "#e0492c"; g.lineWidth = 2; g.beginPath(); g.arc(ex, ey, 46, Math.min(a0, a1), Math.max(a0, a1)); g.stroke();
        g.strokeStyle = "#1f6fd0"; g.beginPath(); g.arc(ex, ey, 60, Math.min(a0, a2), Math.max(a0, a2)); g.stroke();
        g.fillStyle = "#e0492c"; g.beginPath(); g.arc(top.x, top.y, 5, 0, 6.283); g.fill();
        const lx = dir > 0 ? Math.max(232, ex - 14) : Math.min(968, ex + 14), al = dir > 0 ? "right" : "left";   // lövhəciklər kətandan çıxmasın
        draw.tag(g, `α = ${fmt(m.top, 1)}° (${m.topP} %)`, lx, ey - 76, {align: al, size: 15, color: "#a02a14"});
        draw.tag(g, `β = ${fmt(m.base, 1).replace("-", "−")}° (${String(m.baseP).replace("-", "−")} %)`, lx, ey - 46, {align: al, size: 15, color: "#124a94"});
        g.strokeStyle = "#102a1c"; g.lineWidth = 2; g.beginPath(); g.moveTo(ex, GY + 14); g.lineTo(bx, GY + 14); g.moveTo(ex, GY + 8); g.lineTo(ex, GY + 20); g.moveTo(bx, GY + 8); g.lineTo(bx, GY + 20); g.stroke();
        draw.tag(g, `D = ${fmt(m.D, 1)} m`, (ex + bx) / 2, GY + 13, {size: 15, bg: "#fff8d6"});
    }
    /** Gövdənin dibi böyüdülmüş: lenti yuxarı-aşağı çəkmək üçün. */
    function inset(g, tr, th, C, held, t) {
        const {x, y, w, h, cx, k} = INSET, sp = species(tr.sp);
        g.fillStyle = "rgba(0,0,0,.2)"; draw.roundRect(g, x + 4, y + 5, w, h, 12); g.fill();
        g.fillStyle = "#f7f3e4"; draw.roundRect(g, x, y, w, h, 12); g.fill(); g.strokeStyle = "#6b5a3a"; g.lineWidth = 2; g.stroke();
        text(g, `Ağac ${tr.i + 1}: ${sp.label}`, x + 12, y + 22, 15, "#3a2a18", "left", 800);
        g.fillStyle = "#7da552"; g.fillRect(x + 6, insetY(0), w - 12, y + h - insetY(0) - 6);
        const half = hh => (diameterAt(tr, hh) / 100) * k * 1.25;
        g.fillStyle = BARK[tr.sp]; g.beginPath(); g.moveTo(cx - half(0), insetY(0));
        for (let hh = 0; hh <= 2.2; hh += 0.1) g.lineTo(cx - half(hh), insetY(hh));
        for (let hh = 2.2; hh >= 0; hh -= 0.1) g.lineTo(cx + half(hh), insetY(hh));
        g.fill();
        g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 1.5; g.beginPath();
        for (let i = 0; i < 7; i++) { const ox = (hash(i + tr.i * 3) - 0.5) * half(1.3) * 1.5, y0 = insetY(0.2 + hash(i) * 1.6); g.moveTo(cx + ox, y0); g.lineTo(cx + ox + 2, y0 - 26); }
        g.stroke();
        g.strokeStyle = "#3a2a18"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 40, insetY(0)); g.lineTo(x + 40, insetY(2.2));
        for (let hh = 0; hh <= 2.2001; hh += 0.1) { const big = Math.abs(hh * 2 - Math.round(hh * 2)) < 1e-6; g.moveTo(x + 40, insetY(hh)); g.lineTo(x + (big ? 28 : 34), insetY(hh)); }
        g.stroke();
        for (const hh of [0, 0.5, 1, 1.5, 2]) text(g, fmt(hh, 1), x + 24, insetY(hh) + 5, 13, "#3a2a18", "right");
        g.setLineDash([5, 4]); g.strokeStyle = "#c0392b"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 40, insetY(BH)); g.lineTo(x + w - 10, insetY(BH)); g.stroke(); g.setLineDash([]);
        text(g, "1,3 m", x + w - 12, insetY(BH) - 5, 13, "#c0392b", "right");
        const ty = insetY(th), hw = half(th) + 3;
        g.fillStyle = "#ffd22e"; draw.roundRect(g, cx - hw, ty - 6, hw * 2, 12, 3); g.fill(); g.strokeStyle = "#7a5a00"; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = "#7a5a00"; for (let i = -hw + 5; i < hw - 2; i += 7) g.fillRect(cx + i, ty - 6, 1.4, 5);
        g.fillStyle = "#ffd22e"; g.beginPath(); g.moveTo(cx + hw, ty - 6); g.lineTo(cx + hw + 26, ty - 9); g.lineTo(cx + hw + 26, ty + 9); g.lineTo(cx + hw, ty + 6); g.fill(); g.stroke();
        draw.grabHalo(g, cx + hw + 14, ty, 17 + Math.sin(t * 3) * 1.2, held);
        draw.tag(g, `${fmt(th, 2)} m: C = ${fmt(C, 1)} sm`, x + w / 2, y + h - 2, {size: 14, bg: "#fff8d6"});
    }
    function bird(g, x, y, t, k) { const f = Math.sin(t * 9 + k) * 5; g.strokeStyle = "#2a3540"; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 9, y - f); g.quadraticCurveTo(x - 4, y - 5, x, y); g.quadraticCurveTo(x + 4, y - 5, x + 9, y - f); g.stroke(); }
    function birds(g, t) { for (let k = 0; k < 3; k++) bird(g, 1250 - ((t * (34 + k * 9) + k * 420) % 1500), 150 + k * 46 + Math.sin(t + k) * 12, t, k); }
    return {backdrop, tree, band, observer, rays, inset, birds, topPoint, trunkW};
}
