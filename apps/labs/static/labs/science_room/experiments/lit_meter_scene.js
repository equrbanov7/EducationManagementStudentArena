// «Heca vəzni» səhnəsi: axşam otağında taxta çərçivə, dörd sap. Hər misranın hecaları sapa muncuq kimi düzülür,
// fasilə xətləri muncuqların arasına qoyulur, sağdakı dairə qafiyənin rəngini göstərir.

export const ROW = {x0: 132, x1: 1012, y: i => 176 + i * 116, h: 54, countX: 66, rhymeX: 1076, pinX: [1132, 1164]};
export const HUES = ["#e07a3f", "#3f8fd0", "#58a65a", "#a970c4"];   // a, b, c, d
export const LETTERS = ["a", "b", "c", "d"];

/** Sətirdəki muncuqların yeri. Açıq misrada muncuq = heca, bağlıda = bütöv söz. Ölçü mətndən hesablanır (kətansız da işləyir). */
export function layout(a, open = true) {
    const items = open ? a.sylls.map(s => ({t: s.t, word: s.word, last: s.last})) : a.words.map((w, i) => ({t: w.t, word: i, last: true}));
    const IN = 6, OUT = open ? 28 : 16, span = ROW.x1 - ROW.x0;
    let total = 0;
    items.forEach((it, i) => { it.w = Math.max(open ? 50 : 62, Array.from(it.t).length * 13.5 + 26); total += it.w + (i ? (items[i - 1].last ? OUT : IN) : 0); });
    const s = Math.min(1, span / Math.max(1, total)), gaps = [];
    let x = ROW.x0 + (span - total * s) / 2;
    items.forEach((it, i) => {
        if (i) { const gap = (items[i - 1].last ? OUT : IN) * s; gaps.push({k: i, x: x + gap / 2, bound: items[i - 1].last}); x += gap; }
        it.w *= s; it.x = x; it.k = i; x += it.w;
    });
    return {beads: items, gaps, scale: s};
}
export const nearestGap = (L, x) => L.gaps.reduce((best, g) => (!best || Math.abs(g.x - x) < Math.abs(best.x - x) ? g : best), null);

export function createScene(kit) {
    const {draw, fx} = kit, {mix, rgba, clamp, ease} = fx;
    const base = document.createElement("canvas"); base.width = 2400; base.height = 1440;
    const b = base.getContext("2d"); if (b) paintRoom(b);

    function paintRoom(g) {
        g.scale(2, 2);
        const wall = g.createLinearGradient(0, 0, 0, 720); wall.addColorStop(0, "#2a2447"); wall.addColorStop(0.62, "#3b2f55"); wall.addColorStop(1, "#2a1f38");
        g.fillStyle = wall; g.fillRect(0, 0, 1200, 720);
        // pəncərədən düşən ay işığı
        g.fillStyle = "rgba(255,240,200,.05)"; g.beginPath(); g.moveTo(820, 0); g.lineTo(1040, 0); g.lineTo(760, 720); g.lineTo(480, 720); g.fill();
        let s = 17; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
        for (let k = 0; k < 46; k++) { g.fillStyle = `rgba(255,236,190,${0.1 + r() * 0.35})`; g.beginPath(); g.arc(r() * 1200, r() * 96, 0.6 + r() * 1.3, 0, 6.283); g.fill(); }
        // xalça zolağı
        const cy = 612; g.fillStyle = "#6e1f2a"; g.fillRect(0, cy, 1200, 108); g.fillStyle = "#c79a4a"; g.fillRect(0, cy, 1200, 5); g.fillRect(0, cy + 98, 1200, 4);
        for (let x = 30; x < 1200; x += 60) {
            g.fillStyle = "#e3c27a"; g.beginPath(); g.moveTo(x, cy + 22); g.lineTo(x + 22, cy + 52); g.lineTo(x, cy + 82); g.lineTo(x - 22, cy + 52); g.closePath(); g.fill();
            g.fillStyle = "#1f4f6b"; g.beginPath(); g.moveTo(x, cy + 34); g.lineTo(x + 13, cy + 52); g.lineTo(x, cy + 70); g.lineTo(x - 13, cy + 52); g.closePath(); g.fill();
            g.fillStyle = "#e3c27a"; g.beginPath(); g.arc(x, cy + 52, 3.4, 0, 6.283); g.fill();
        }
        // taxta çərçivə
        const fx0 = 104, fy0 = 108, fw = 938, fh = 484;
        g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.roundRect(fx0 + 6, fy0 + 10, fw, fh, 16); g.fill();
        const wood = g.createLinearGradient(fx0, fy0, fx0 + fw, fy0 + fh); wood.addColorStop(0, "#b8834a"); wood.addColorStop(0.5, "#9a6a36"); wood.addColorStop(1, "#7c5226");
        g.fillStyle = wood; g.beginPath(); g.roundRect(fx0, fy0, fw, fh, 16); g.fill();
        g.fillStyle = "#1d1930"; g.beginPath(); g.roundRect(fx0 + 14, fy0 + 14, fw - 28, fh - 28, 9); g.fill();
        g.strokeStyle = "rgba(255,225,170,.25)"; g.lineWidth = 1.5; g.beginPath(); g.roundRect(fx0 + 3, fy0 + 3, fw - 6, fh - 6, 14); g.stroke();
        for (let i = 0; i < 4; i++) { const y = ROW.y(i); g.strokeStyle = "rgba(240,220,180,.55)"; g.lineWidth = 2; g.beginPath(); g.moveTo(fx0 + 14, y); g.lineTo(fx0 + fw - 14, y); g.stroke(); }
    }

    function header(g, {title, kind, bolgu, scheme, own}) {
        g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = "#ffe9bf"; g.font = "700 30px Georgia, 'Times New Roman', serif"; g.fillText(title, 108, 50);
        g.fillStyle = "#cdbfe6"; g.font = draw.font(17, 600); g.fillText(kind, 108, 82);
        if (bolgu) draw.tag(g, `Bölgü ${bolgu}`, 880, 44, {bg: "#ffd166", color: "#3b2a05", size: 17});
        if (scheme) draw.tag(g, `Qafiyə ${scheme}`, 1040, 44, {bg: "#f4ecff", color: "#3b2f55", size: 17});
        g.fillStyle = "#bfb2da"; g.font = draw.font(14, 700); g.textAlign = "center";
        g.fillText("heca", ROW.countX, 100); if (!own) g.fillText("qafiyə", ROW.rhymeX, 100); g.fillText("fasilə", (ROW.pinX[0] + ROW.pinX[1]) / 2, 100);
    }

    function bar(g, x, y, color, alpha = 1) {
        g.globalAlpha = alpha; g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(x - 1, y - 40, 6, 82);
        g.fillStyle = color; g.beginPath(); g.roundRect(x - 3, y - 42, 6, 84, 3); g.fill();
        g.beginPath(); g.moveTo(x, y - 54); g.lineTo(x + 9, y - 44); g.lineTo(x, y - 34); g.lineTo(x - 9, y - 44); g.closePath(); g.fill(); g.globalAlpha = 1;
    }

    /** Bir misra. o: {L, open, sel, cuts, bounds, mark, n, playK, t, born, flagged, dragX, own} */
    function row(g, i, o) {
        const y = ROW.y(i), {L} = o, size = Math.max(15, Math.round(21 * L.scale));
        if (o.sel) { g.fillStyle = "rgba(255,214,120,.10)"; g.beginPath(); g.roundRect(120, y - 50, 906, 100, 12); g.fill(); g.strokeStyle = "rgba(255,214,120,.5)"; g.lineWidth = 1.5; g.stroke(); }
        const lastWord = L.beads.length ? L.beads[L.beads.length - 1].word : -1;
        for (const bd of L.beads) {
            const pop = o.open ? ease.outBack(clamp((o.t - o.born - bd.k * 0.05) / 0.28, 0, 1)) : 1, up = o.playK === bd.k ? 13 : 0;
            if (pop <= 0) continue;
            const w = bd.w * pop, h = ROW.h * pop, cx = bd.x + bd.w / 2, cy = y - up;
            let c = !o.open ? "#b4adc8" : bd.word % 2 ? "#e2a66c" : "#f0c98a";
            if (o.mark >= 0 && bd.word === lastWord) c = mix(HUES[o.mark], "#ffffff", 0.3);
            if (up) { g.fillStyle = rgba("#fff3c4", 0.35); g.beginPath(); g.roundRect(cx - w / 2 - 7, cy - h / 2 - 7, w + 14, h + 14, 20); g.fill(); }
            g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.roundRect(cx - w / 2 + 2, cy - h / 2 + 4, w, h, 16); g.fill();
            const gr = g.createLinearGradient(0, cy - h / 2, 0, cy + h / 2); gr.addColorStop(0, mix(c, "#ffffff", 0.35)); gr.addColorStop(0.55, c); gr.addColorStop(1, mix(c, "#000000", 0.22));
            g.fillStyle = gr; g.beginPath(); g.roundRect(cx - w / 2, cy - h / 2, w, h, 16); g.fill();
            g.fillStyle = "rgba(255,255,255,.4)"; g.beginPath(); g.roundRect(cx - w / 2 + 6, cy - h / 2 + 5, Math.max(4, w - 12), 7, 4); g.fill();
            g.fillStyle = "#2b1d12"; g.font = draw.font(size, 800); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(bd.t, cx, cy + 1); g.textBaseline = "alphabetic";
        }
        // fasilə xətləri: söz ortasına düşən qırmızıdır
        for (const k of o.cuts) { const gap = L.gaps.find(q => q.k === k); if (gap) bar(g, gap.x, y, o.bounds.includes(k) ? "#ffd166" : "#ff6b6b"); }
        if (o.open) for (let j = 0; j < 2 - o.cuts.length - (o.dragX != null && o.dragNew ? 1 : 0); j++) bar(g, ROW.pinX[j], y, "#ffd166", 0.75);
        if (o.dragX != null) bar(g, o.dragX, y, "#fff3c4", 0.8);
        // heca sayı
        g.fillStyle = o.open ? "#ffe9bf" : "rgba(255,255,255,.12)"; g.beginPath(); g.arc(ROW.countX, y, 24, 0, 6.283); g.fill();
        g.strokeStyle = "#c79a4a"; g.lineWidth = 2; g.stroke();
        g.fillStyle = o.open ? "#3b2a05" : "#e8def8"; g.font = draw.font(22, 800); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(o.open ? String(o.n) : "?", ROW.countX, y + 1);
        // qafiyə dairəsi
        if (!o.own) {
            if (o.mark >= 0) { g.fillStyle = HUES[o.mark]; g.beginPath(); g.arc(ROW.rhymeX, y, 24, 0, 6.283); g.fill(); g.fillStyle = "#fff"; g.fillText(LETTERS[o.mark], ROW.rhymeX, y); }
            else { g.setLineDash([5, 5]); g.strokeStyle = "#cdbfe6"; g.beginPath(); g.arc(ROW.rhymeX, y, 23, 0, 6.283); g.stroke(); g.setLineDash([]); g.fillStyle = "#cdbfe6"; g.fillText("+", ROW.rhymeX, y); }
        }
        g.textBaseline = "alphabetic";
        if (o.flagged) draw.tag(g, "ölçü pozulub", 520, y - 44, {bg: "#ffd9d2", color: "#8c1d0e", size: 15});
    }
    function empty(g, lines) { g.textAlign = "center"; g.fillStyle = "#e8def8"; g.font = draw.font(20, 600); lines.forEach((t, i) => g.fillText(t, 572, 320 + i * 34)); }
    function foot(g, text) { draw.tag(g, text, 600, 664, {bg: "rgba(29,25,48,.86)", color: "#ffe9bf", size: 16, border: "rgba(255,225,170,.3)"}); }
    return {base, header, row, empty, foot};
}
