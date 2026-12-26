// «Tərcümə emalatxanası» səhnəsi: iki dilli lövhə (solda ingiliscə təbaşirlə, sağda azərbaycanca vərəq),
// ortada xanalar, aşağıda masa və söz kartları. Kartlar xanalara uçur, düz cavabda yaşıl işıq yanır.

export const EN = {x: 40, y: 64, w: 540, h: 226}, AZ = {x: 620, y: 64, w: 540, h: 226};
export const SLOT = {y: 372, h: 76, gap: 16}, NOTE = {x: 60, y: 432, w: 1080}, DESK_Y = 536, CARD_H = 58;

export const cardW = t => Math.max(96, Math.min(330, Array.from(t).length * 13 + 40));
/** n xananın düzbucaqlıları (mərkəzdə). */
export function slotRects(n) {
    const w = Math.min(330, 1080 / n - SLOT.gap), total = n * w + (n - 1) * SLOT.gap, x0 = 600 - total / 2;
    return Array.from({length: n}, (_, i) => ({x: x0 + i * (w + SLOT.gap), y: SLOT.y - SLOT.h / 2, w, h: SLOT.h}));
}
/** Masadakı yerlər (kartın mərkəzi): bir sıra sığmırsa, iki sıra. */
export function homes(ws, gap = 22) {
    const rows = [[]]; let used = 0;
    ws.forEach((w, i) => { if (used && used + gap + w > 1100) { rows.push([]); used = 0; } rows[rows.length - 1].push(i); used += (used ? gap : 0) + w; });
    const out = [], y0 = rows.length > 1 ? 592 : 624;
    rows.forEach((row, r) => { const total = row.reduce((s, i) => s + ws[i], 0) + gap * (row.length - 1); let x = 600 - total / 2; for (const i of row) { out[i] = {x: x + ws[i] / 2, y: y0 + r * 72}; x += ws[i] + gap; } });
    return out;
}
/** Mətni sətirlərə bölür (ölçən funksiya ilə). */
export function wrap(text, width, measure) {
    const lines = []; let cur = "";
    for (const w of String(text).split(/\s+/)) { const next = cur ? cur + " " + w : w; if (cur && measure(next) > width) { lines.push(cur); cur = w; } else cur = next; }
    if (cur) lines.push(cur); return lines;
}

export function createScene(kit) {
    const {draw, fx} = kit, {mix, rgba} = fx;
    const base = document.createElement("canvas"); base.width = 2400; base.height = 1440;
    const b = base.getContext("2d"); if (b) paintRoom(b);

    function paintRoom(g) {
        g.scale(2, 2);
        const wall = g.createLinearGradient(0, 0, 0, 540); wall.addColorStop(0, "#e8efe9"); wall.addColorStop(1, "#cfdcd6"); g.fillStyle = wall; g.fillRect(0, 0, 1200, 720);
        g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.moveTo(240, 0); g.lineTo(420, 0); g.lineTo(700, 540); g.lineTo(520, 540); g.fill();
        // ingiliscə lövhə (tünd yaşıl)
        frame(g, EN, "#8a6234"); const eb = g.createLinearGradient(EN.x, EN.y, EN.x + EN.w, EN.y + EN.h); eb.addColorStop(0, "#1f4d3f"); eb.addColorStop(1, "#173a30"); g.fillStyle = eb; g.fillRect(EN.x, EN.y, EN.w, EN.h);
        let s = 23; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
        for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`; g.fillRect(EN.x + r() * EN.w, EN.y + r() * EN.h, 20 + r() * 60, 1.2); }
        g.fillStyle = "#e9e2d2"; g.fillRect(EN.x + 30, EN.y + EN.h + 4, 34, 7); g.fillStyle = "#f6b9a8"; g.fillRect(EN.x + 74, EN.y + EN.h + 4, 26, 7);
        // azərbaycanca lövhə (vərəq)
        frame(g, AZ, "#8a6234"); g.fillStyle = "#fffdf4"; g.fillRect(AZ.x, AZ.y, AZ.w, AZ.h);
        g.strokeStyle = "rgba(70,120,160,.16)"; g.lineWidth = 1; for (let y = AZ.y + 46; y < AZ.y + AZ.h; y += 30) { g.beginPath(); g.moveTo(AZ.x, y); g.lineTo(AZ.x + AZ.w, y); g.stroke(); }
        g.strokeStyle = "rgba(208,100,63,.45)"; g.beginPath(); g.moveTo(AZ.x + 34, AZ.y); g.lineTo(AZ.x + 34, AZ.y + AZ.h); g.stroke();
        // masa
        const desk = g.createLinearGradient(0, DESK_Y, 0, 720); desk.addColorStop(0, "#d6ad78"); desk.addColorStop(0.08, "#c0935c"); desk.addColorStop(1, "#8f6636"); g.fillStyle = desk; g.fillRect(0, DESK_Y, 1200, 720 - DESK_Y);
        g.fillStyle = "rgba(255,246,220,.6)"; g.fillRect(0, DESK_Y, 1200, 2.5);
        for (let k = 0; k < 16; k++) { g.strokeStyle = `rgba(90,56,20,${0.07 + r() * 0.1})`; g.lineWidth = 1; const y = DESK_Y + 10 + k * 11; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(400, y + r() * 8 - 4, 800, y - r() * 8, 1200, y + r() * 4); g.stroke(); }
    }
    function frame(g, R, c) {
        g.fillStyle = "rgba(40,30,20,.22)"; g.beginPath(); g.roundRect(R.x - 6, R.y + 2, R.w + 18, R.h + 16, 8); g.fill();
        const fr = g.createLinearGradient(R.x, R.y, R.x + R.w, R.y + R.h); fr.addColorStop(0, mix(c, "#ffffff", 0.2)); fr.addColorStop(1, c); g.fillStyle = fr; g.beginPath(); g.roundRect(R.x - 10, R.y - 10, R.w + 20, R.h + 20, 7); g.fill();
    }
    const measure = (g, f) => t => { g.font = f; return g.measureText(t).width; };

    /** Lövhələr. o: {en, az, kind, color, solved, pos, total, t} */
    function boards(g, o) {
        g.textBaseline = "alphabetic"; g.textAlign = "left";
        g.fillStyle = "rgba(255,255,255,.6)"; g.font = draw.font(15, 700); g.fillText("ENGLISH", EN.x + 20, EN.y + 30);
        const ef = "600 31px Georgia, 'Times New Roman', serif"; g.fillStyle = "#f4f1e6"; g.font = ef;
        wrap(o.en, EN.w - 50, measure(g, ef)).slice(0, 4).forEach((line, i) => { g.font = ef; g.fillText(line, EN.x + 24, EN.y + 82 + i * 42); });
        g.fillStyle = "#8a5a2a"; g.font = draw.font(15, 700); g.fillText("AZƏRBAYCANCA", AZ.x + 48, AZ.y + 30);
        const af = "600 30px Georgia, 'Times New Roman', serif"; g.fillStyle = o.solved ? "#1f6b45" : "#2b2418";
        const lines = o.az ? wrap(o.az, AZ.w - 74, measure(g, af)).slice(0, 4) : [];
        lines.forEach((line, i) => { g.font = af; g.fillText(line, AZ.x + 48, AZ.y + 82 + i * 42); });
        if (!o.az) { g.fillStyle = "#9a8f7a"; g.font = draw.font(18, 600); g.fillText("Kartları xanalara düzün: cümlə burada yazılacaq.", AZ.x + 48, AZ.y + 82); }
        else if (!o.solved && Math.floor(o.t * 2) % 2 === 0) { g.font = af; const last = lines[lines.length - 1]; g.fillRect(AZ.x + 52 + g.measureText(last).width, AZ.y + 58 + (lines.length - 1) * 42, 3, 30); }
        if (o.solved) { g.strokeStyle = "#2f9a62"; g.lineWidth = 7; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(AZ.x + AZ.w - 78, AZ.y + AZ.h - 52); g.lineTo(AZ.x + AZ.w - 60, AZ.y + AZ.h - 34); g.lineTo(AZ.x + AZ.w - 28, AZ.y + AZ.h - 72); g.stroke(); }
        // ortadakı ox və başlıq
        const bob = Math.sin(o.t * 2.4) * 3; draw.arrow(g, 586 + bob, 176, 614 + bob, 176, "#b8742e", 4);
        draw.tag(g, o.kind, 310, 32, {bg: o.color, color: "#fff", size: 16, border: "rgba(0,0,0,.1)"});
        draw.tag(g, `Cümlə ${o.pos} / ${o.total}`, 890, 32, {bg: "rgba(255,255,255,.92)", color: "#3a3022", size: 16});
    }
    function slot(g, r, {filled, solved, bad, index}) {
        g.fillStyle = solved ? "rgba(47,154,98,.16)" : bad ? "rgba(214,69,48,.14)" : "rgba(255,255,255,.55)"; g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, 12); g.fill();
        g.setLineDash(filled ? [] : [9, 7]); g.lineWidth = 2; g.strokeStyle = solved ? "#2f9a62" : bad ? "#d64530" : "rgba(60,80,90,.5)"; g.stroke(); g.setLineDash([]);
        if (!filled) { g.fillStyle = "rgba(60,80,90,.45)"; g.font = draw.font(20, 800); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(index + 1), r.x + r.w / 2, r.y + r.h / 2); g.textBaseline = "alphabetic"; }
    }
    /** Kart. c: {x, y, w, t, rot}; o: {placed, solved, bad, lifted, hovered, color} */
    function card(g, c, o) {
        const h = CARD_H, w = c.w, lift = o.lifted ? 6 : o.hovered ? 2 : 0;
        g.translate(c.x, c.y - lift); if (!o.placed && !o.lifted) g.rotate(c.rot);
        g.fillStyle = `rgba(50,30,10,${o.lifted ? 0.3 : 0.2})`; g.beginPath(); g.roundRect(-w / 2 + 3, -h / 2 + 5 + lift, w, h, 10); g.fill();
        const top = o.solved ? "#e2f6ea" : o.bad ? "#fde3dd" : "#fffdf6";
        const gr = g.createLinearGradient(0, -h / 2, 0, h / 2); gr.addColorStop(0, top); gr.addColorStop(1, mix(top, "#d8c9a8", 0.35)); g.fillStyle = gr; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 10); g.fill();
        g.lineWidth = o.solved || o.bad ? 3 : 1.5; g.strokeStyle = o.solved ? "#2f9a62" : o.bad ? "#d64530" : rgba("#5a4020", 0.45); g.stroke();
        g.fillStyle = o.color; g.beginPath(); g.roundRect(-w / 2 + 6, -h / 2 + 8, 5, h - 16, 3); g.fill();
        let size = 22; g.font = draw.font(size, 700); while (g.measureText(c.t).width > w - 26 && size > 15) g.font = draw.font(--size, 700);
        g.fillStyle = "#2b2418"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(c.t, 3, 1); g.textBaseline = "alphabetic";
    }
    /** İzah zolağı (düzgün cavabdan sonra). */
    function note(g, text) {
        const f = draw.font(17, 600), lines = wrap(text, NOTE.w - 40, measure(g, f)).slice(0, 4), h = 22 + lines.length * 23;
        g.fillStyle = "rgba(255,253,244,.94)"; g.beginPath(); g.roundRect(NOTE.x, NOTE.y, NOTE.w, h, 12); g.fill(); g.strokeStyle = "rgba(47,154,98,.6)"; g.lineWidth = 2; g.stroke();
        g.fillStyle = "#2b2418"; g.textAlign = "left"; lines.forEach((line, i) => { g.font = f; g.fillText(line, NOTE.x + 20, NOTE.y + 30 + i * 23); });
    }
    function prompt(g, text) { draw.tag(g, text, 600, 452, {bg: "rgba(40,54,60,.82)", color: "#f4f7f5", size: 16, border: "rgba(255,255,255,.2)"}); }
    return {base, boards, slot, card, note, prompt};
}
