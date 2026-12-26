// «Zərərsizlik nöqtəsi» — səhnə: solda küçədəki qəhvəxana, 30 günlük təqvim və fincanın «anatomiyası»; sağda gəlir və xərc xətlərinin qrafiki.
import {DAYS, PASTRY, QMAX, cvp} from "./biz_breakeven_model.js";

export const CH = {x: 590, y: 34, w: 580, h: 470, ymax: 30000}, CAL = {x: 24, y: 508, cell: 31, gap: 4}, CUP = {x: 560, y: 572, w: 620, h: 136};
export const qToX = q => CH.x + (CH.w * q) / QMAX, xToQ = x => ((x - CH.x) / CH.w) * QMAX;
export const mToY = m => CH.y + CH.h - (CH.h * m) / CH.ymax, yToM = y => ((CH.y + CH.h - y) / CH.h) * CH.ymax;
const INK = "#1f2a37", GREEN = "#2f9e6b", RED = "#d4573e", BLUE = "#2f6fb0", VIOLET = "#8b5fbf", SAND = "#f6efe0";

export function createScene(kit) {
    const {draw, fx, fmt} = kit, F = (s, w) => draw.font(s, w), int = v => fmt(Math.round(v), 0).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

    function street(g, W, H, t, glow) {
        const sky = g.createLinearGradient(0, 0, 0, 430); sky.addColorStop(0, "#bfe0f2"); sky.addColorStop(1, "#f4e9d2"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
        g.fillStyle = "rgba(255,255,255,.75)"; for (let i = 0; i < 3; i++) { const x = ((t * (7 + i * 3) + i * 210) % 700) - 90, y = 46 + i * 34; g.beginPath(); g.ellipse(x, y, 46, 13, 0, 0, 6.283); g.ellipse(x + 30, y - 9, 30, 12, 0, 0, 6.283); g.fill(); }
        g.fillStyle = "#c9b79a"; g.fillRect(0, 430, 548, 62); g.fillStyle = "#a89678"; g.fillRect(0, 430, 548, 5);                       // səki
        g.fillStyle = SAND; g.fillRect(0, 492, 548, H - 492);
        // bina
        g.fillStyle = "#8c5a44"; g.fillRect(120, 96, 330, 334); g.fillStyle = "#7a4c39"; for (let y = 110; y < 250; y += 16) g.fillRect(120, y, 330, 2);
        g.fillStyle = "#3a2a22"; g.fillRect(112, 86, 346, 14);
        g.fillStyle = "#f5e6c8"; draw.roundRect(g, 176, 116, 218, 44, 8); g.fill(); g.fillStyle = "#5b3a28"; g.font = F(26, 800); g.textAlign = "center"; g.fillText("QƏHVƏXANA", 285, 148);
        // tente
        for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? "#f5e6c8" : "#c9553b"; g.beginPath(); g.moveTo(140 + i * 32.2, 176); g.lineTo(172.2 + i * 32.2, 176); g.lineTo(176 + i * 34, 226); g.lineTo(134 + i * 34, 226); g.closePath(); g.fill(); }
        // vitrin və qapı
        const win = g.createLinearGradient(0, 240, 0, 400); win.addColorStop(0, fx.mix("#5d7f93", "#ffd98a", glow)); win.addColorStop(1, fx.mix("#3f5a6b", "#f0a95c", glow)); g.fillStyle = win; g.fillRect(146, 240, 176, 150);
        g.strokeStyle = "#3a2a22"; g.lineWidth = 5; g.strokeRect(146, 240, 176, 150); g.beginPath(); g.moveTo(234, 240); g.lineTo(234, 390); g.stroke();
        g.fillStyle = "#5b3a28"; g.fillRect(346, 252, 78, 178); g.fillStyle = fx.mix("#6b8798", "#ffd98a", glow); g.fillRect(356, 262, 58, 84); g.fillStyle = "#f2c14e"; g.beginPath(); g.arc(358, 350, 4, 0, 6.283); g.fill();
        // piştaxtada fincan və buxar
        g.fillStyle = "#fff"; draw.roundRect(g, 184, 352, 30, 24, [2, 2, 10, 10]); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 4; g.beginPath(); g.arc(216, 362, 8, -1.2, 1.2); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 3; g.lineCap = "round";
        for (let i = 0; i < 3; i++) { const x = 190 + i * 9, ph = t * 2 + i; g.beginPath(); g.moveTo(x, 346); g.bezierCurveTo(x + 6 * Math.sin(ph), 334, x - 6 * Math.sin(ph), 322, x + 3 * Math.sin(ph + 1), 310); g.stroke(); }
        g.fillStyle = "#3f7f55"; g.beginPath(); g.arc(88, 372, 34, 0, 6.283); g.arc(64, 396, 26, 0, 6.283); g.fill(); g.fillStyle = "#6b4a32"; g.fillRect(84, 396, 8, 36);
    }

    /** Yoldan keçən müştərilər: [{x, col, ph}] — x 548-dən qapıya (385) doğru gedir. */
    function people(g, list, t) {
        for (const p of list) {
            const y = 430 + 14 * p.lane, bob = Math.abs(Math.sin(t * 9 + p.ph)) * 3, a = fx.clamp((p.x - 380) / 30, 0, 1);
            g.globalAlpha = a; g.fillStyle = p.col; draw.roundRect(g, p.x - 8, y - 34 - bob, 16, 26, 6); g.fill();
            g.fillStyle = "#f1c9a5"; g.beginPath(); g.arc(p.x, y - 41 - bob, 7, 0, 6.283); g.fill();
            g.strokeStyle = "#3a2a22"; g.lineWidth = 3; g.beginPath(); g.moveTo(p.x - 3, y - 8 - bob); g.lineTo(p.x - 3 - 4 * Math.sin(t * 9 + p.ph), y); g.moveTo(p.x + 3, y - 8 - bob); g.lineTo(p.x + 3 + 4 * Math.sin(t * 9 + p.ph), y); g.stroke(); g.globalAlpha = 1;
        }
    }

    /** 30 günlük təqvim: xananın rəngi günün satışı, yığılan mənfəət müsbət olan gündən yaşıl çərçivə. */
    function calendar(g, r, shown, t) {
        g.fillStyle = INK; g.font = F(15, 800); g.textAlign = "left"; g.fillText(r ? `Ay: gün ${Math.min(DAYS, Math.ceil(shown))} / ${DAYS}` : "Ay hələ başlamayıb: «Ayı başlat» basın", CAL.x, CAL.y + 2);
        const top = r ? Math.max(...r.days, 1) : 1;
        for (let d = 0; d < DAYS; d++) {
            const x = CAL.x + (d % 10) * (CAL.cell + CAL.gap + 14), y = CAL.y + 14 + Math.floor(d / 10) * (CAL.cell + CAL.gap + 22), on = r && d < shown;
            g.fillStyle = on ? fx.mix("#f3e3bf", "#b5651d", r.days[d] / top) : "#e8dfcc"; draw.roundRect(g, x, y, CAL.cell + 12, CAL.cell + 16, 6); g.fill();
            if (on && r.bepDay && d + 1 >= r.bepDay) { g.strokeStyle = GREEN; g.lineWidth = d + 1 === r.bepDay ? 4 : 2; g.stroke(); }
            g.fillStyle = on ? "#fff" : "#a39a88"; g.font = F(12, 700); g.textAlign = "left"; g.fillText(String(d + 1), x + 4, y + 13);
            if (on) { g.font = F(15, 800); g.textAlign = "center"; g.fillText(String(r.days[d]), x + (CAL.cell + 12) / 2, y + 36); }
        }
        if (r && shown >= DAYS) {
            const win = r.profit >= 0; g.fillStyle = win ? GREEN : RED; g.font = F(17, 800); g.textAlign = "left";
            g.fillText(`${int(r.q)} fincan · ${win ? "mənfəət" : "zərər"} ${int(Math.abs(r.profit))} ₼${r.bepDay ? ` · sabit xərc ${r.bepDay} günə örtüldü` : " · sabit xərc örtülmədi"}`, CAL.x, CAL.y + 14 + 3 * (CAL.cell + CAL.gap + 22) + 14 + Math.sin(t * 3));
        }
    }

    /** Fincanın anatomiyası: qiymət = dəyişən xərc + töhfə marjası. */
    function cup(g, o) {
        const c = cvp({...o, mix: false}), rows = o.mix ? [["Qəhvə", o.p, c.vc], ["Şirniyyat", PASTRY.p, PASTRY.v]] : [["Bir fincan", o.p, c.vc]], unit = (CUP.w - 150) / 6.2;
        g.fillStyle = "rgba(255,255,255,.72)"; draw.roundRect(g, CUP.x, CUP.y, CUP.w, CUP.h, 12); g.fill();
        g.fillStyle = "#6b7280"; g.font = F(14, 700); g.textAlign = "left"; g.fillText(o.mix ? `Qiymətin tərkibi · satışın ${fmt(o.share * 100, 0)} %-i qəhvə` : "Qiymətin tərkibi: dəyişən xərc + töhfə marjası", CUP.x + 14, CUP.y + 24);
        rows.forEach(([name, p, v], i) => {
            const y = CUP.y + 38 + i * 46, x = CUP.x + 124, h = rows.length > 1 ? 34 : 56, wv = Math.max(0, v) * unit, wm = Math.max(0, p - v) * unit;
            g.fillStyle = INK; g.font = F(15, 800); g.textAlign = "left"; g.fillText(name, CUP.x + 14, y + h / 2 + 5);
            g.fillStyle = "#b5651d"; draw.roundRect(g, x, y, wv, h, [8, 0, 0, 8]); g.fill(); g.fillStyle = p > v ? GREEN : RED; draw.roundRect(g, x + wv, y, Math.max(4, wm), h, [0, 8, 8, 0]); g.fill();
            g.fillStyle = "#fff"; g.font = F(14, 800); g.textAlign = "center"; if (wv > 36) g.fillText(wv > 70 ? `xərc ${fmt(v, 2)}` : fmt(v, 2), x + wv / 2, y + h / 2 + 5); if (wm > 84) g.fillText(`marja ${fmt(p - v, 2)}`, x + wv + wm / 2, y + h / 2 + 5);
            g.fillStyle = INK; g.textAlign = "left"; g.fillText(`${fmt(p, 2)} ₼`, x + wv + Math.max(4, wm) + 8, y + h / 2 + 5);
        });
    }

    /** CVP qrafiki. v: {o, q, sim: {q, profit}|null, show: {bep, target, mos}, target, drag}. */
    function chart(g, v, t) {
        const c = cvp(v.o), X = qToX, Y = mToY, x0 = CH.x, y0 = CH.y + CH.h;
        g.fillStyle = "rgba(255,255,255,.86)"; draw.roundRect(g, CH.x - 62, CH.y - 24, CH.w + 86, CH.h + 78, 14); g.fill();
        g.font = F(13, 600); g.lineWidth = 1;
        for (let m = 0; m <= CH.ymax; m += 5000) { g.strokeStyle = "#e5e7eb"; g.beginPath(); g.moveTo(x0, Y(m)); g.lineTo(x0 + CH.w, Y(m)); g.stroke(); g.fillStyle = "#6b7280"; g.textAlign = "right"; g.fillText(int(m), x0 - 8, Y(m) + 4); }
        for (let q = 0; q <= QMAX; q += 1000) { g.strokeStyle = "#eef0f3"; g.beginPath(); g.moveTo(X(q), CH.y); g.lineTo(X(q), y0); g.stroke(); g.fillStyle = "#6b7280"; g.textAlign = "center"; g.fillText(int(q), X(q), y0 + 18); }
        g.fillStyle = "#4b5563"; g.font = F(13, 700); g.textAlign = "right"; g.fillText("ayda satılan ədəd", x0 + CH.w, y0 + 38); g.textAlign = "left"; g.fillText("₼", x0 + 6, CH.y - 6);
        g.save(); g.beginPath(); g.rect(x0, CH.y, CH.w, CH.h); g.clip();
        const rev = q => c.price * q, cost = q => c.F + c.vc * q, bep = c.bepUnits, has = Number.isFinite(bep) && bep <= QMAX * 3;
        // zərər və mənfəət sahələri
        const qb = has ? Math.min(bep, QMAX) : QMAX;
        g.fillStyle = "rgba(212,87,62,.14)"; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(qb), Y(rev(qb))); g.lineTo(X(qb), Y(cost(qb))); g.lineTo(X(0), Y(c.F)); g.closePath(); g.fill();
        if (has && bep < QMAX) { g.fillStyle = "rgba(47,158,107,.16)"; g.beginPath(); g.moveTo(X(bep), Y(rev(bep))); g.lineTo(X(QMAX), Y(rev(QMAX))); g.lineTo(X(QMAX), Y(cost(QMAX))); g.closePath(); g.fill(); }
        const line = (f, col, w, dash) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.moveTo(X(0), Y(f(0))); g.lineTo(X(QMAX), Y(f(QMAX))); g.stroke(); g.setLineDash([]); };
        line(() => c.F, "#9ca3af", 2, [7, 6]); line(cost, RED, 3.5); line(rev, GREEN, 3.5);
        if (v.alt) { const a = cvp(v.alt); line(q => a.F + a.vc * q, VIOLET, 3, [10, 6]); }
        if (v.target > 0) line(q => cost(q) + v.target, "#d9a21b", 2, [3, 5]);
        if (v.sim) { const sx = X(v.sim.q); g.strokeStyle = v.sim.profit >= 0 ? GREEN : RED; g.lineWidth = 6; g.beginPath(); g.moveTo(sx, Y(rev(v.sim.q))); g.lineTo(sx, Y(cost(v.sim.q))); g.stroke(); g.fillStyle = INK; g.beginPath(); g.arc(sx, Y(rev(v.sim.q)), 6, 0, 6.283); g.fill(); }
        if (has && bep < QMAX) { const r = 8 + 2 * Math.sin(t * 4); g.fillStyle = "#fff"; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(X(bep), Y(rev(bep)), r, 0, 6.283); g.fill(); g.stroke(); }
        // həcm xətti (sürüklənir)
        const mx = X(v.q); g.strokeStyle = BLUE; g.lineWidth = v.drag ? 4 : 2.5; g.setLineDash([8, 5]); g.beginPath(); g.moveTo(mx, CH.y); g.lineTo(mx, y0); g.stroke(); g.setLineDash([]);
        g.restore();
        g.fillStyle = BLUE; g.beginPath(); g.moveTo(mx, y0 + 2); g.lineTo(mx - 13, y0 + 24); g.lineTo(mx + 13, y0 + 24); g.closePath(); g.fill();
        // sabit xərc dəstəyi
        g.fillStyle = "#6b7280"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(x0, Y(c.F), 9, 0, 6.283); g.fill(); g.stroke();
        const tagAt = (text, x, y, bg, color = "#fff") => draw.tag(g, text, fx.clamp(x, x0 + 70, x0 + CH.w - 80), fx.clamp(y, CH.y + 12, y0 - 12), {bg, color, size: 14, border: "rgba(0,0,0,.08)"});
        tagAt("Gəlir", X(QMAX) - 40, Y(Math.min(rev(QMAX), CH.ymax - 1500)) - 16, GREEN); tagAt("Ümumi xərc", X(QMAX) - 60, Y(cost(QMAX)) + 20, RED); tagAt("Sabit xərc", x0 + 74, Y(c.F) + 18, "#6b7280");
        if (v.alt) tagAt("Maşınla xərc", X(1500), Y(cvp(v.alt).F + cvp(v.alt).vc * 1500) - 18, VIOLET);
        if (v.target > 0) tagAt(v.show.target ? `Hədəf: ${int((c.F + v.target) / c.cm)} ədəd` : "Xərc + hədəf mənfəət", X(5200), Y(cost(5200) + v.target) - 16, "#d9a21b", "#3b2a05");
        if (has && bep < QMAX) tagAt(v.show.bep ? `Zərərsizlik: ${int(bep)} ədəd` : "Zərərsizlik nöqtəsi: ?", X(bep), Y(rev(bep)) - 26, INK);
        const pr = c.cm * v.q - c.F; tagAt(`${int(v.q)} ədəd: ${pr >= 0 ? "mənfəət" : "zərər"} ${int(Math.abs(pr))} ₼`, mx, CH.y + 14, BLUE);
    }
    return {street, people, calendar, cup, chart, int};
}
