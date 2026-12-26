// «Cümlə üzvləri» səhnəsi: masada açıq dəftər. Cümlə iri yazılıb, sözlərin altından məktəb qaydası ilə xətlər çəkilir
// (bir xətt, iki xətt, qırıq, dalğalı, nöqtə-tire), sözlərin üstündə asılılıq oxları qövs kimi çəkilir; aşağıda qələmlər.

export const WORD_Y = 392, WORD_H = 62, PAGE = {x: 50, y: 104, w: 1100, h: 424};
export const PEN = {y: 572, w: 170, h: 74, gap: 14, x0: 55};
export const CLASS_BTN = [{x: 240, y: 556, w: 330, h: 88, simple: true, label: "Sadə cümlə"}, {x: 630, y: 556, w: 330, h: 88, simple: false, label: "Mürəkkəb cümlə"}];
export const penRect = i => ({x: PEN.x0 + i * (PEN.w + PEN.gap), y: PEN.y, w: PEN.w, h: PEN.h});
export const inRect = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/** Sözlərin yeri: [{x, w, cx}] və miqyas. Ölçü hərf sayından hesablanır (kətansız da işləyir). */
export function layoutWords(words) {
    const gap = 24, ws = words.map(t => Array.from(t).length * 17 + 34), total = ws.reduce((a, b) => a + b, 0) + gap * (words.length - 1), s = Math.min(1, 1020 / total);
    let x = 600 - total * s / 2; const boxes = ws.map(w => { const b = {x, w: w * s, cx: x + w * s / 2}; x += (w + gap) * s; return b; });
    return {boxes, scale: s};
}
export const wordAt = (L, p) => (Math.abs(p.y - WORD_Y) <= WORD_H / 2 + 22 ? L.boxes.findIndex(b => p.x >= b.x - 8 && p.x <= b.x + b.w + 8) : -1);
/** Qövsün hündürlüyü: uzaq sözləri birləşdirən ox daha yüksəkdən keçir. */
export const arcTop = (a, b) => WORD_Y - WORD_H / 2 - 30 - 34 * (Math.abs(a - b) - 1) - 26;

export function createScene(kit, ROLES) {
    const {draw, fx} = kit, {mix, rgba} = fx, colorOf = id => ROLES.find(r => r.id === id)?.color || "#64748b";
    const base = document.createElement("canvas"); base.width = 2400; base.height = 1440;
    const b = base.getContext("2d"); if (b) paintRoom(b);

    function paintRoom(g) {
        g.scale(2, 2);
        const desk = g.createLinearGradient(0, 0, 0, 720); desk.addColorStop(0, "#6f8f86"); desk.addColorStop(1, "#4d6c66"); g.fillStyle = desk; g.fillRect(0, 0, 1200, 720);
        let s = 31; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
        for (let k = 0; k < 140; k++) { g.fillStyle = `rgba(255,255,255,${0.015 + r() * 0.03})`; g.fillRect(r() * 1200, r() * 720, 30 + r() * 90, 1.4); }
        // dəftər: arxa vərəqlər, sonra üst vərəq
        const {x, y, w, h} = PAGE;
        g.fillStyle = "rgba(20,35,32,.3)"; g.beginPath(); g.roundRect(x + 6, y + 10, w + 4, h + 4, 10); g.fill();
        g.fillStyle = "#e3dcc6"; g.beginPath(); g.roundRect(x - 4, y + 5, w + 8, h, 8); g.fill();
        const paper = g.createLinearGradient(x, 0, x + w, 0); paper.addColorStop(0, "#f8f4e6"); paper.addColorStop(0.5, "#fffdf4"); paper.addColorStop(1, "#f6f1e2"); g.fillStyle = paper; g.beginPath(); g.roundRect(x, y, w, h, 6); g.fill();
        g.strokeStyle = "rgba(70,120,170,.2)"; g.lineWidth = 1; for (let ly = y + 34; ly < y + h - 8; ly += 30) { g.beginPath(); g.moveTo(x, ly); g.lineTo(x + w, ly); g.stroke(); }
        g.strokeStyle = "rgba(200,70,60,.5)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x + 62, y); g.lineTo(x + 62, y + h); g.stroke();
        for (let k = 0; k < 9; k++) { const hy = y + 30 + k * 46; g.fillStyle = "#4d6c66"; g.beginPath(); g.arc(x + 22, hy, 6, 0, 6.283); g.fill(); g.strokeStyle = "#b9c2c4"; g.lineWidth = 3; g.beginPath(); g.arc(x + 10, hy, 12, -0.9, 0.9); g.stroke(); }
    }
    function header(g, {title, sub, right}) {
        g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillStyle = "#f4fbf8"; g.font = "700 28px Georgia, 'Times New Roman', serif"; g.fillText(title, 56, 48);
        g.fillStyle = "#d3e6df"; g.font = draw.font(16, 600); g.fillText(sub, 56, 80);
        if (right) draw.tag(g, right, 1060, 42, {bg: "rgba(255,255,255,.94)", color: "#27413b", size: 16});
    }
    /** Üzvün altxətti (məktəb qaydası). */
    function underline(g, id, x0, x1, y, width = 3.4) {
        g.strokeStyle = colorOf(id); g.lineWidth = width; g.lineCap = "round"; g.setLineDash([]); g.beginPath();
        if (id === "Y") { for (let x = x0; x <= x1; x += 3) { const yy = y + 2 + Math.sin((x - x0) / 14 * Math.PI * 2) * 4; if (x === x0) g.moveTo(x, yy); else g.lineTo(x, yy); } g.stroke(); return; }
        if (id === "T") g.setLineDash([13, 9]); else if (id === "Z") g.setLineDash([15, 8, 1.5, 8]);
        g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
        if (id === "X") { g.beginPath(); g.moveTo(x0, y + 8); g.lineTo(x1, y + 8); g.stroke(); }
        g.setLineDash([]);
    }
    /** Cümlənin sözləri. o: {L, words, roles, bad, from, hover, t, questions} */
    function words(g, o) {
        const size = Math.max(19, Math.round(31 * o.L.scale));
        o.L.boxes.forEach((bx, i) => {
            const bad = o.bad.includes(i), on = o.from === i || o.hover === i, wob = bad ? Math.sin(o.t * 40) * 3 : 0, id = o.roles[i];
            if (on || bad || id) { g.fillStyle = bad ? "rgba(214,69,48,.16)" : id ? rgba(colorOf(id), on ? 0.2 : 0.09) : "rgba(60,90,120,.12)"; g.beginPath(); g.roundRect(bx.x - 4 + wob, WORD_Y - WORD_H / 2, bx.w + 8, WORD_H, 10); g.fill(); }
            g.fillStyle = "#1f2a33"; g.font = `600 ${size}px Georgia, 'Times New Roman', serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(o.words[i] + (i === o.words.length - 1 ? "." : ""), bx.cx + wob, WORD_Y); g.textBaseline = "alphabetic";
            if (id) underline(g, id, bx.x + 2, bx.x + bx.w - 2, WORD_Y + WORD_H / 2 + 8);
            else { g.strokeStyle = "rgba(60,90,120,.25)"; g.lineWidth = 1.5; g.setLineDash([3, 6]); g.beginPath(); g.moveTo(bx.x + 2, WORD_Y + WORD_H / 2 + 8); g.lineTo(bx.x + bx.w - 2, WORD_Y + WORD_H / 2 + 8); g.stroke(); g.setLineDash([]); }
            if (o.questions) draw.tag(g, o.questions[i], bx.cx, WORD_Y + WORD_H / 2 + 42, {bg: mix(colorOf(id), "#ffffff", 0.82), color: mix(colorOf(id), "#000000", 0.35), size: 15});
        });
    }
    /** Asılılıq oxları: [hardan, hara] cütləri; bad — səhv oxların açarları; rubber — çəkilən ox. */
    function arcs(g, L, list, {bad = [], keyOf, rubber, solved}) {
        const y0 = WORD_Y - WORD_H / 2 - 4;
        for (const [a, c] of list) {
            const x1 = L.boxes[a].cx, x2 = L.boxes[c].cx, top = arcTop(a, c), wrong = bad.includes(keyOf(a, c)), col = wrong ? "#d64530" : solved ? "#2f9a62" : "#3f5f8a";
            g.strokeStyle = col; g.lineWidth = 3; g.lineCap = "round"; g.setLineDash(wrong ? [7, 6] : []); g.beginPath(); g.moveTo(x1, y0); g.bezierCurveTo(x1, top, x2, top, x2, y0); g.stroke(); g.setLineDash([]);
            g.fillStyle = col; g.beginPath(); g.moveTo(x2, y0 + 3); g.lineTo(x2 - 8, y0 - 12); g.lineTo(x2 + 8, y0 - 12); g.closePath(); g.fill();
            g.beginPath(); g.arc(x1, y0, 4.5, 0, 6.283); g.fill();
        }
        if (rubber) { g.strokeStyle = "rgba(63,95,138,.75)"; g.lineWidth = 3; g.setLineDash([8, 7]); g.beginPath(); g.moveTo(L.boxes[rubber.from].cx, y0); g.quadraticCurveTo((L.boxes[rubber.from].cx + rubber.x) / 2, Math.min(y0, rubber.y) - 60, rubber.x, rubber.y); g.stroke(); g.setLineDash([]); }
    }
    /** Qələmlər: beş üzv və pozan. */
    function palette(g, pen, hover) {
        [...ROLES, {id: "", name: "Pozan", line: "işarəni silir", color: "#64748b"}].forEach((r, i) => {
            const q = penRect(i), on = pen === r.id;
            g.fillStyle = "rgba(20,35,32,.28)"; g.beginPath(); g.roundRect(q.x + 2, q.y + 4, q.w, q.h, 12); g.fill();
            g.fillStyle = on ? "#fffdf4" : hover === i ? "#eef3ee" : "#dfe8e2"; g.beginPath(); g.roundRect(q.x, q.y - (on ? 6 : 0), q.w, q.h, 12); g.fill();
            g.lineWidth = on ? 3.5 : 1.5; g.strokeStyle = on ? r.color : "rgba(40,60,55,.35)"; g.stroke();
            const y = q.y - (on ? 6 : 0); g.fillStyle = "#1f2a33"; g.font = draw.font(18, 800); g.textAlign = "center"; g.fillText(r.name, q.x + q.w / 2, y + 28);
            if (r.id) underline(g, r.id, q.x + 30, q.x + q.w - 30, y + 42, 3); else { g.strokeStyle = "#64748b"; g.lineWidth = 3; g.beginPath(); g.moveTo(q.x + 70, y + 40); g.lineTo(q.x + 100, y + 54); g.moveTo(q.x + 100, y + 40); g.lineTo(q.x + 70, y + 54); g.stroke(); }
            g.fillStyle = "#566b66"; g.font = draw.font(13, 600); g.fillText(r.line, q.x + q.w / 2, y + 68);
        });
    }
    function wrapText(g, text, width) { const out = []; let cur = ""; for (const w of text.split(" ")) { const n = cur ? cur + " " + w : w; if (cur && g.measureText(n).width > width) { out.push(cur); cur = w; } else cur = n; } if (cur) out.push(cur); return out; }
    /** «Sadə, yoxsa mürəkkəb?» kartı. o: {text, done, simple, bases, note, wrong, t, hover} */
    function classCard(g, o) {
        g.fillStyle = "#1f2a33"; g.font = "600 34px Georgia, 'Times New Roman', serif"; g.textAlign = "center"; g.textBaseline = "alphabetic";
        const lines = wrapText(g, o.text, 940); lines.forEach((line, i) => g.fillText(line, 600, 230 + i * 48));
        if (o.done) {
            const col = o.simple ? "#2f6fb5" : "#8a4fb0"; draw.tag(g, o.simple ? "Sadə cümlə: bir qrammatik əsas" : `Mürəkkəb cümlə: ${o.bases.length} qrammatik əsas`, 600, 318, {bg: col, color: "#fff", size: 18, border: "rgba(0,0,0,.1)"});
            g.font = draw.font(19, 700); const total = o.bases.reduce((s, t) => s + g.measureText(t).width + 56, -20); let x = 600 - total / 2;
            for (const t of o.bases) { g.font = draw.font(19, 700); const w = g.measureText(t).width + 36; g.fillStyle = rgba(col, 0.12); g.beginPath(); g.roundRect(x, 348, w, 40, 10); g.fill(); g.strokeStyle = col; g.lineWidth = 2; g.stroke(); g.fillStyle = "#1f2a33"; g.textAlign = "center"; g.fillText(t, x + w / 2, 375); x += w + 20; }
            g.fillStyle = "#3b4a52"; g.font = draw.font(17, 600); g.textAlign = "center"; wrapText(g, o.note, 960).slice(0, 3).forEach((line, i) => g.fillText(line, 600, 426 + i * 26));
        } else { g.fillStyle = "#566b66"; g.font = draw.font(18, 600); g.fillText("Mübtəda–xəbər cütlərini sayın: qrammatik əsas neçədir?", 600, 400); }
        CLASS_BTN.forEach((q, i) => {
            const pick = o.done && q.simple === o.simple, bad = o.wrong === i, col = q.simple ? "#2f6fb5" : "#8a4fb0", wob = bad ? Math.sin(o.t * 40) * 4 : 0;
            g.fillStyle = "rgba(20,35,32,.28)"; g.beginPath(); g.roundRect(q.x + 3, q.y + 5, q.w, q.h, 16); g.fill();
            g.fillStyle = pick ? col : bad ? "#f6d5cf" : o.hover === i && !o.done ? "#ffffff" : "#eef3ee"; g.globalAlpha = o.done && !pick ? 0.55 : 1; g.beginPath(); g.roundRect(q.x + wob, q.y, q.w, q.h, 16); g.fill(); g.lineWidth = 3; g.strokeStyle = col; g.stroke();
            g.fillStyle = pick ? "#fff" : "#1f2a33"; g.font = draw.font(24, 800); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(q.label, q.x + q.w / 2 + wob, q.y + q.h / 2 + 1); g.textBaseline = "alphabetic"; g.globalAlpha = 1;
        });
    }
    function stamp(g, text, t) { const k = Math.min(1, t * 4); g.save(); g.translate(1010, 168); g.rotate(-0.12); g.scale(2 - k, 2 - k); g.globalAlpha = k; g.strokeStyle = "#2f9a62"; g.lineWidth = 3; g.beginPath(); g.roundRect(-112, -24, 224, 48, 8); g.stroke(); g.fillStyle = "#2f9a62"; g.font = draw.font(19, 800); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 0, 1); g.restore(); g.textBaseline = "alphabetic"; }
    function foot(g, text) { draw.tag(g, text, 600, 676, {bg: "rgba(24,40,36,.86)", color: "#eef7f3", size: 16, border: "rgba(255,255,255,.2)"}); }
    return {base, header, words, arcs, palette, classCard, stamp, foot};
}
