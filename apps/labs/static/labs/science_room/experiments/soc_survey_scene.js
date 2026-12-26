// «Sorğu və seçmə» səhnəsi: Sərinçay şəhərinin xəritəsi (hər nöqtə bir sakin) və sağda sorğu lövhəsi (qiymət, interval, seriyanın paylanması).
import {DISTRICTS, answer} from "./soc_survey_model.js";

export const MAP = {x: 22, y: 60, w: 700, h: 640}, BOARD = {x: 742, y: 60, w: 436, h: 640};
const YES = "#1f9d8b", NO = "#e76f51";

export function createScene(kit) {
    const {draw, fx, fmt} = kit, {rgba, clamp} = fx;
    const X = u => MAP.x + u * MAP.w, Y = v => MAP.y + v * MAP.h;
    const ax = p => BOARD.x + 34 + p * (BOARD.w - 68);

    function map(g, t) {
        g.fillStyle = "#dfe9d6"; g.beginPath(); g.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 18); g.fill();
        g.save(); g.beginPath(); g.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 18); g.clip();
        for (const d of DISTRICTS) { const gr = g.createRadialGradient(X(d.x), Y(d.y), 10, X(d.x), Y(d.y), d.r * MAP.w * 1.5); gr.addColorStop(0, rgba(d.color, 0.95)); gr.addColorStop(0.7, rgba(d.color, 0.55)); gr.addColorStop(1, rgba(d.color, 0)); g.fillStyle = gr; g.beginPath(); g.ellipse(X(d.x), Y(d.y), d.r * MAP.w * 1.6, d.r * MAP.h * 1.45, 0, 0, 6.283); g.fill(); }
        // çay: sağ yuxarıdan aşağıya axır, üstündə işıq zolaqları sürüşür
        const river = () => { g.beginPath(); g.moveTo(X(1.02), Y(0.02)); g.bezierCurveTo(X(0.62), Y(0.14), X(0.66), Y(0.44), X(0.56), Y(0.62)); g.bezierCurveTo(X(0.5), Y(0.76), X(0.52), Y(0.9), X(0.48), Y(1.03)); };
        g.lineCap = "round"; g.strokeStyle = "#8cc3e6"; g.lineWidth = 26; river(); g.stroke(); g.strokeStyle = "#b9def4"; g.lineWidth = 14; river(); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 2.5; g.setLineDash([18, 46]); g.lineDashOffset = -t * 26; river(); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
        // yollar: məhəllələrdən mərkəzə
        const c = DISTRICTS[0]; g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 7; for (const d of DISTRICTS.slice(1)) { g.beginPath(); g.moveTo(X(c.x), Y(c.y)); g.quadraticCurveTo(X((c.x + d.x) / 2 + 0.04), Y((c.y + d.y) / 2 - 0.03), X(d.x), Y(d.y)); g.stroke(); }
        g.strokeStyle = "rgba(120,130,140,.35)"; g.lineWidth = 1.5; g.setLineDash([10, 10]); for (const d of DISTRICTS.slice(1)) { g.beginPath(); g.moveTo(X(c.x), Y(c.y)); g.quadraticCurveTo(X((c.x + d.x) / 2 + 0.04), Y((c.y + d.y) / 2 - 0.03), X(d.x), Y(d.y)); g.stroke(); } g.setLineDash([]);
        g.restore(); g.strokeStyle = "#9fb19a"; g.lineWidth = 3; g.beginPath(); g.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 18); g.stroke();
    }

    /** Sakinlər: seçilməyənlər boz, siyahıyaalmadan sonra solğun rəngli; seçilənlər cavabına görə rənglənir. */
    function people(g, city, {sample, shown, w, census, wave}) {
        const dots = (test, color, s) => { g.fillStyle = color; g.beginPath(); for (let i = 0; i < city.n; i++) if (test(i)) g.rect(X(city.x[i]) - s / 2, Y(city.y[i]) - s / 2, s, s); g.fill(); };
        if (census) { const seen = i => city.x[i] <= wave; dots(i => !seen(i), "rgba(72,84,96,.5)", 2.6); dots(i => seen(i) && city.yes[i] === 1, rgba(YES, 0.5), 3); dots(i => seen(i) && city.yes[i] === 0, rgba(NO, 0.5), 3); }
        else dots(() => true, "rgba(72,84,96,.5)", 2.6);
        if (!sample) return;
        const n = Math.min(sample.length, shown);
        for (const val of [1, 0]) { g.fillStyle = val ? YES : NO; g.beginPath(); for (let k = 0; k < n; k++) { const i = sample[k]; if (answer(city, i, w) !== val) continue; const x = X(city.x[i]), y = Y(city.y[i]); g.moveTo(x + 4.6, y); g.arc(x, y, 4.6, 0, 6.283); } g.fill(); g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1.1; g.stroke(); }
    }
    function labels(g, method, t) {
        for (const d of DISTRICTS) draw.tag(g, d.name, X(d.x), Y(d.y) - d.r * MAP.h * 1.18, {size: 15, bg: "rgba(255,255,255,.9)", color: "#22313f"});
        const c = DISTRICTS[0], pulse = (t * 0.9) % 1;
        if (method === "conv") { g.strokeStyle = rgba("#b5651d", 1 - pulse); g.lineWidth = 3; g.beginPath(); g.arc(X(c.x), Y(c.y), 14 + pulse * 46, 0, 6.283); g.stroke(); draw.tag(g, "sorğuçu meydandadır", X(c.x), Y(c.y) + 76, {size: 14, bg: "rgba(120,62,12,.92)", color: "#fff"}); }
        if (method === "vol") { DISTRICTS.forEach((d, k) => { const u = (t * 0.7 + k * 0.2) % 1; g.strokeStyle = rgba("#7b3fa0", 1 - u); g.lineWidth = 2.5; g.beginPath(); g.arc(X(d.x), Y(d.y), 8 + u * 36, 0, 6.283); g.stroke(); }); draw.tag(g, "elan: kim istəyir, cavab versin", X(0.68), MAP.y + MAP.h - 28, {size: 14, bg: "rgba(88,40,120,.92)", color: "#fff"}); }
        if (method === "strat") DISTRICTS.forEach(d => { g.strokeStyle = "rgba(34,49,63,.55)"; g.lineWidth = 2; g.setLineDash([7, 6]); g.beginPath(); g.ellipse(X(d.x), Y(d.y), d.r * MAP.w * 1.28, d.r * MAP.h * 1.12, 0, 0, 6.283); g.stroke(); g.setLineDash([]); });
    }

    function wrap(g, text, x, y, width, lh) { let line = ""; for (const word of text.split(" ")) { const next = line ? line + " " + word : word; if (line && g.measureText(next).width > width) { g.fillText(line, x, y); y += lh; line = word; } else line = next; } if (line) g.fillText(line, x, y); return y + lh; }

    /** Sorğu lövhəsi. o: {methodName, wording, single, truth (yoxdursa null), hist, grow, mean, n} */
    function board(g, o, t) {
        const {x, y, w, h} = BOARD;
        g.fillStyle = "rgba(40,30,20,.25)"; g.beginPath(); g.roundRect(x + 5, y + 7, w, h, 16); g.fill();
        g.fillStyle = "#8a6642"; g.beginPath(); g.roundRect(x, y, w, h, 16); g.fill(); g.fillStyle = "#fffdf6"; g.beginPath(); g.roundRect(x + 12, y + 26, w - 24, h - 40, 8); g.fill();
        g.fillStyle = "#6b7885"; g.beginPath(); g.roundRect(x + w / 2 - 62, y + 4, 124, 34, 9); g.fill(); g.fillStyle = "#aab5bf"; g.beginPath(); g.roundRect(x + w / 2 - 30, y - 4, 60, 18, 8); g.fill();
        g.textAlign = "left"; g.fillStyle = "#7a5a1c"; g.font = draw.font(14, 800); g.fillText(`SUAL · ${o.methodName.toUpperCase()}`, x + 30, y + 66);
        g.fillStyle = "#22313f"; g.font = draw.font(17, 700); wrap(g, `«${o.wording}»`, x + 30, y + 92, w - 60, 23);
        // qiymət
        const s = o.single, top = y + 196; g.textAlign = "center";
        g.fillStyle = "#22313f"; g.font = draw.font(58, 800); g.fillText(s ? `${fmt(100 * s.p * clamp(o.count, 0, 1), 1)} %` : "— %", x + w / 2, top + 50);
        g.font = draw.font(17, 700); g.fillStyle = "#56677a"; g.fillText(s ? `«bəli» deyənlər · n = ${s.n} · xəta həddi ± ${fmt(100 * s.margin, 1)} bənd` : "«Sorğu apar» basın", x + w / 2, top + 80);
        // ox, interval, həqiqi pay
        const ay = top + 138; g.strokeStyle = "#8795a3"; g.lineWidth = 2; g.beginPath(); g.moveTo(ax(0), ay); g.lineTo(ax(1), ay); g.stroke();
        g.font = draw.font(13, 700); g.fillStyle = "#56677a"; for (let k = 0; k <= 10; k++) { g.beginPath(); g.moveTo(ax(k / 10), ay - (k % 5 ? 4 : 8)); g.lineTo(ax(k / 10), ay + (k % 5 ? 4 : 8)); g.stroke(); if (k % 5 === 0) g.fillText(`${k * 10} %`, ax(k / 10), ay + 26); }
        if (s) { g.fillStyle = rgba("#2f6fb0", 0.3); g.beginPath(); g.roundRect(ax(s.lo), ay - 13, Math.max(3, ax(s.hi) - ax(s.lo)), 26, 8); g.fill(); g.strokeStyle = "#2f6fb0"; g.lineWidth = 2; g.stroke(); g.fillStyle = "#2f6fb0"; g.beginPath(); g.arc(ax(s.p), ay, 7, 0, 6.283); g.fill(); }
        if (o.truth != null) { const tx = ax(o.truth); g.strokeStyle = "#b3261e"; g.lineWidth = 2.5; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(tx, ay - 30); g.lineTo(tx, y + h - 46); g.stroke(); g.setLineDash([]); draw.tag(g, `həqiqi pay ${fmt(100 * o.truth, 1)} %`, clamp(tx, x + 96, x + w - 96), ay - 40, {size: 13, bg: "#b3261e", color: "#fff"}); }
        // seriyanın paylanması
        const base = y + h - 58, hh = 168; g.textAlign = "left"; g.fillStyle = "#7a5a1c"; g.font = draw.font(14, 800); g.fillText(o.hist ? `SERİYA: ${o.reps} SORĞU, n = ${o.n}` : "SERİYA: HƏLƏ APARILMAYIB", x + 30, base - hh - 8);
        g.strokeStyle = "#c9d2da"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(ax(0), base); g.lineTo(ax(1), base); g.stroke();
        if (o.hist) {
            const max = Math.max(1, ...o.hist), bw = (ax(1) - ax(0)) / o.hist.length;
            o.hist.forEach((c, k) => { if (!c) return; const u = clamp(o.grow * 1.6 - Math.abs(k / o.hist.length - o.mean) * 2, 0, 1), bh = (c / max) * hh * u; g.fillStyle = rgba("#2f6fb0", 0.78); g.fillRect(ax(0) + k * bw + 0.5, base - bh, bw - 1, bh); });
            g.fillStyle = "#14263a"; g.beginPath(); const mx = ax(o.mean); g.moveTo(mx, base + 3); g.lineTo(mx - 8, base + 16); g.lineTo(mx + 8, base + 16); g.fill(); g.textAlign = "center"; g.font = draw.font(13, 700); g.fillText(`orta ${fmt(100 * o.mean, 1)} %`, clamp(mx, x + 70, x + w - 70), base + 32);
        } else { g.textAlign = "center"; g.fillStyle = "#8795a3"; g.font = draw.font(15, 600); g.fillText("«Seriya» eyni sorğunu 300 dəfə təkrarlayır", x + w / 2, base - hh / 2); }
        void t;
    }
    function legend(g) {
        const y = MAP.y + MAP.h - 44; g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.roundRect(MAP.x + 14, y, 318, 30, 15); g.fill(); g.font = draw.font(14, 700); g.textAlign = "left";
        [[YES, "bəli"], [NO, "xeyr"], ["#56616c", "soruşulmayıb"]].forEach(([c, name], k) => { const x = MAP.x + 32 + [0, 76, 152][k]; g.fillStyle = c; g.beginPath(); g.arc(x, y + 15, 6, 0, 6.283); g.fill(); g.fillStyle = "#22313f"; g.fillText(name, x + 11, y + 20); });
    }
    return {map, people, labels, board, legend, X, Y};
}
