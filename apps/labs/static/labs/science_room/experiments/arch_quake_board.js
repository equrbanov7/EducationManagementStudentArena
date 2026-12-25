// Zəlzələ və bina — cihazlar: hissə rəfi, yazan lent, mərtəbə əyilməsi lövhəsi və idarə pultu.
import {COST, LIMITS} from "./arch_quake_model.js";

export const PARTS = [["floor", "Mərtəbə"], ["brace", "Dayaq"], ["damper", "Sönümləyici"], ["tmd", "Kütlə"], ["iso", "İzolyator"]];
export const TRAY = {x: 14, y: 64, w: 132, h: 90, dy: 95};
export const TAPE = {x: 772, y: 64, w: 414, h: 262, x0: 786, x1: 1172, span: 6};
export const DRIFT = {x: 772, y: 336, w: 414, h: 226};
export const DESK = {x: 622, y: 574, w: 564, h: 134};
export const MODES = [["sine", "Sinus"], ["sweep", "Süpürmə"], ["quake", "Zəlzələ"]];
export const modeBtn = i => ({x: DESK.x + 14, y: DESK.y + 12 + i * 38, w: 118, h: 34});
export const KNOB = {x: DESK.x + 206, y: DESK.y + 62, r: 40};
export const GO = {x: DESK.x + 388, y: DESK.y + 14, w: 162, h: 50}, FIX = {x: DESK.x + 388, y: DESK.y + 74, w: 162, h: 44};
export const timeX = t => TAPE.x1 - (TAPE.span - t) / TAPE.span * (TAPE.x1 - TAPE.x0);
const A0 = Math.PI * 0.75, SPAN = Math.PI * 1.5;

export function createBoard(kit, S) {
    const {draw, fx} = kit, fmt = kit.fmt;
    const text = (g, s, x, y, size, color, align = "left", weight = 700) => { g.font = draw.font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); };

    function tray(g, hot, off) {
        PARTS.forEach(([id, label], i) => {
            const y = TRAY.y + i * TRAY.dy, dim = off(id);
            g.fillStyle = "rgba(0,0,0,.28)"; draw.roundRect(g, TRAY.x + 2, y + 4, TRAY.w, TRAY.h, 10); g.fill();
            g.fillStyle = hot === "part:" + id ? "#fffaf0" : "#ece6d8"; draw.roundRect(g, TRAY.x, y, TRAY.w, TRAY.h, 10); g.fill(); g.strokeStyle = hot === "part:" + id ? "#e0a11b" : "rgba(60,48,28,.35)"; g.lineWidth = hot === "part:" + id ? 3 : 1; g.stroke();
            g.globalAlpha = dim ? 0.35 : 1; S.icon(g, id, TRAY.x + TRAY.w / 2, y + 33); g.globalAlpha = 1;
            text(g, label, TRAY.x + TRAY.w / 2, y + 68, 14, "#2b2418", "center", 800);
            text(g, COST[id] ? `${COST[id]} min ₼` : dim ? "ən çoxu 7" : "əlavə et", TRAY.x + TRAY.w / 2, y + 84, 13, "#6a5a3c", "center", 600);
        });
    }

    /** Lent: hist — [[t, masa sm, dam sm], …]; now — lentin sağ kənarının vaxtı; sel — [t0, t1] seçilmiş aralıq. */
    function tape(g, hist, now, sel, frozen) {
        const {x, y, w, h, x0, x1, span} = TAPE, mid = [y + 84, y + 184], half = [30, 56];
        g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, x + 3, y + 6, w, h, 10); g.fill(); g.fillStyle = "#2c343b"; draw.roundRect(g, x, y, w, h, 10); g.fill();
        g.fillStyle = "#fbf5e4"; g.fillRect(x0, y + 34, x1 - x0, h - 46);
        text(g, "Yazan lent", x + 14, y + 23, 14, "#f3ead6", "left", 800); text(g, frozen ? "dayandırılıb" : "6 saniyə", x1, y + 23, 13, frozen ? "#ffd669" : "#b9c4cd", "right", 600);
        g.save(); g.beginPath(); g.rect(x0, y + 34, x1 - x0, h - 46); g.clip();
        g.lineWidth = 1; const first = Math.ceil((now - span) * 10);
        for (let k = first; k <= now * 10; k++) { const X = timeX(k / 10 - now + span), big = k % 10 === 0; g.strokeStyle = big ? "rgba(178,94,60,.5)" : k % 5 === 0 ? "rgba(178,94,60,.26)" : "rgba(178,94,60,.12)"; g.beginPath(); g.moveTo(X, y + 34); g.lineTo(X, y + h); g.stroke(); if (big && k >= 0) text(g, `${k / 10} s`, X + 4, y + h - 17, 13, "#9b5334", "left", 700); }
        g.strokeStyle = "rgba(178,94,60,.35)"; for (const m of mid) { g.beginPath(); g.moveTo(x0, m); g.lineTo(x1, m); g.stroke(); }
        if (sel) { const a = timeX(sel[0] - now + span), b = timeX(sel[1] - now + span); g.fillStyle = "rgba(240,180,40,.25)"; g.fillRect(a, y + 34, b - a, h - 46); g.strokeStyle = "#a86c00"; g.lineWidth = 2; g.beginPath(); g.moveTo(a, y + 34); g.lineTo(a, y + h); g.moveTo(b, y + 34); g.lineTo(b, y + h); g.stroke(); }
        const top = [0.2, 1];
        for (const p of hist) { top[0] = Math.max(top[0], Math.abs(p[1])); top[1] = Math.max(top[1], Math.abs(p[2])); }
        [["#3a4a57", 1], ["#c2372a", 2]].forEach(([c, k], i) => { g.strokeStyle = c; g.lineWidth = 2; g.lineJoin = "round"; g.beginPath(); hist.forEach((p, j) => g[j ? "lineTo" : "moveTo"](timeX(p[0] - now + span), mid[i] - p[k] / top[i] * half[i])); g.stroke(); });
        g.restore();
        const plate = (s, yy, c) => { g.font = draw.font(13, 800); const tw = g.measureText(s).width + 10; g.fillStyle = "rgba(251,245,228,.9)"; g.fillRect(x0, yy - 14, tw, 18); text(g, s, x0 + 5, yy, 13, c, "left", 800); };
        plate(`Masa, ± ${fmt(top[0], 1)} sm`, y + 50, "#3a4a57"); plate(`Dam, ± ${fmt(top[1], 1)} sm`, y + 132, "#a82a1e");
        if (sel) { const c = timeX((sel[0] + sel[1]) / 2 - now + span); draw.tag(g, `Δt = ${fmt(Math.abs(sel[1] - sel[0]), 2)} s`, fx.clamp(c, x0 + 60, x1 - 60), y + 118, {size: 16, bg: "#ffd669", color: "#2b1d00", border: "#a86c00"}); }
    }

    /** Hər mərtəbənin ən böyük (dolu) və indiki (xətt) nisbi əyilməsi, hədlərlə. */
    function drift(g, peak, now, dmg) {
        const {x, y, w, h} = DRIFT, n = peak.length, x0 = x + 92, x1 = x + w - 62, W = x1 - x0, X = v => x0 + Math.min(1.02, v / 0.044) * W, rh = Math.min(31, 164 / n);
        g.fillStyle = "rgba(24,32,39,.92)"; draw.roundRect(g, x, y, w, h, 10); g.fill(); text(g, "Mərtəbələrin əyilməsi, hündürlüyün %-i", x + 14, y + 22, 14, "#f3ead6", "left", 800);
        const y0 = y + 50; LIMITS.forEach((v, i) => { const c = ["#ffd669", "#ff9d5c", "#ff7463"][i]; g.strokeStyle = c; g.lineWidth = 1.5; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(v), y0 - 2); g.lineTo(X(v), y0 + n * rh); g.stroke(); g.setLineDash([]); text(g, ["1 çat", "2 ağır zədə", "4 uçma"][i], X(v), y0 - 8, 13, c, i === 2 ? "right" : "center", 700); });
        for (let i = 0; i < n; i++) {
            const yy = y0 + (n - 1 - i) * rh, v = peak[i], c = v >= LIMITS[2] ? "#ff5847" : v >= LIMITS[1] ? "#ff8b43" : v >= LIMITS[0] ? "#ffc93f" : "#58c99a";
            text(g, `${i + 1}-ci`.replace("3-ci", "3-cü").replace("4-ci", "4-cü").replace("6-ci", "6-cı"), x + 78, yy + rh / 2 + 5, 14, dmg[i] ? "#ffb39e" : "#dbe4ea", "right", 700);
            g.fillStyle = "rgba(255,255,255,.09)"; g.fillRect(x0, yy + 3, W, rh - 7); g.fillStyle = c; g.fillRect(x0, yy + 3, X(v) - x0, rh - 7); g.fillStyle = "#fff"; g.fillRect(X(Math.abs(now[i])) - 1.5, yy + 1, 3, rh - 3);
            text(g, fmt(v * 100, 2), x + w - 12, yy + rh / 2 + 5, 14, c, "right", 800);
        }
    }

    /** Pult. o: {mode, live, hot, value 0…1, label, big, sub, go, repair} */
    function desk(g, o) {
        const {x, y, w, h} = DESK; g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, x + 3, y + 5, w, h, 12); g.fill(); g.fillStyle = S.metal(g, 0, y, 0, y + h, ["#5b6771", "#3f4a53", "#2b343b"]); draw.roundRect(g, x, y, w, h, 12); g.fill(); g.strokeStyle = "rgba(255,255,255,.2)"; g.lineWidth = 1; g.stroke();
        MODES.forEach(([id, label], i) => { const b = modeBtn(i), on = o.mode === id; g.fillStyle = on ? "#ffd669" : o.hot === "mode:" + id ? "#77858f" : "#56636d"; draw.roundRect(g, b.x, b.y, b.w, b.h, 8); g.fill(); text(g, label, b.x + b.w / 2, b.y + 22, 15, on ? "#2b1d00" : "#fff", "center", 800); });
        const {x: kx, y: ky, r} = KNOB; g.lineWidth = 6; g.lineCap = "round"; g.strokeStyle = "rgba(255,255,255,.16)"; g.beginPath(); g.arc(kx, ky, r + 9, A0, A0 + SPAN); g.stroke(); g.strokeStyle = "#ffd669"; g.beginPath(); g.arc(kx, ky, r + 9, A0, A0 + SPAN * fx.clamp(o.value, 0.002, 1)); g.stroke();
        g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.arc(kx + 2, ky + 4, r, 0, 6.283); g.fill(); const kg = g.createRadialGradient(kx - 13, ky - 15, 3, kx, ky, r); kg.addColorStop(0, o.hot === "knob" ? "#8d9aa4" : "#76838d"); kg.addColorStop(1, "#1d2429"); g.fillStyle = kg; g.beginPath(); g.arc(kx, ky, r, 0, 6.283); g.fill();
        const a = A0 + SPAN * fx.clamp(o.value, 0, 1); g.strokeStyle = "#ffe7a1"; g.lineWidth = 5; g.beginPath(); g.moveTo(kx + Math.cos(a) * r * 0.42, ky + Math.sin(a) * r * 0.42); g.lineTo(kx + Math.cos(a) * r * 0.86, ky + Math.sin(a) * r * 0.86); g.stroke(); g.lineCap = "butt";
        text(g, o.label, x + 268, y + 34, 13, "#c9d3da", "left", 700); text(g, o.big, x + 268, y + 66, 25, "#fff", "left", 800); o.sub.forEach((s, i) => text(g, s, x + 268, y + 92 + i * 19, 13, "#ffd98a", "left", 700));
        g.fillStyle = o.live ? (o.hot === "go" ? "#e0523f" : "#c93d2b") : o.hot === "go" ? "#2bb268" : "#1d9552"; draw.roundRect(g, GO.x, GO.y, GO.w, GO.h, 10); g.fill(); text(g, o.go, GO.x + GO.w / 2, GO.y + 32, 18, "#fff", "center", 800);
        g.globalAlpha = o.repair ? 1 : 0.45; g.fillStyle = o.hot === "fix" && o.repair ? "#77858f" : "#56636d"; draw.roundRect(g, FIX.x, FIX.y, FIX.w, FIX.h, 10); g.fill(); text(g, "Təmir et", FIX.x + FIX.w / 2, FIX.y + 28, 15, "#fff", "center", 800); g.globalAlpha = 1;
    }
    /** Dəstəyin bucağından dəyər: 0…1. */
    const knobValue = p => { let a = Math.atan2(p.y - KNOB.y, p.x - KNOB.x) - A0; while (a < -Math.PI / 4) a += 2 * Math.PI; return fx.clamp(a / SPAN, 0, 1); };
    return {tray, tape, drift, desk, knobValue};
}
