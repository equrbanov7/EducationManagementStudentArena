// «Arqument xəritəsi» səhnəsi: mantar lövhə. Yuxarıda tezis, altında dəlil (yaşıl ox: dəstəkləyir) və etiraz (qırmızı ox: qarşı çıxır),
// etirazın altında cavab. Cümlə kartları masadan (aşağı sol) xanalara sürüklənir; sonda zəif həlqə möhürlənir və izah açılır.
import {ROLES} from "./phil_fallacy_model.js";

export const CARD = {w: 300, h: 108};
export const SLOT = {thesis: {x: 450, y: 66}, reason: {x: 130, y: 252}, objection: {x: 770, y: 252}, reply: {x: 770, y: 444}};
export const TRAY = [{x: 40, y: 456}, {x: 356, y: 456}, {x: 40, y: 580}, {x: 356, y: 580}];
export const ROLE_COLOR = {thesis: "#1f4f7a", reason: "#2f8a55", objection: "#c0492f", reply: "#7a5aa6"};
const LINKS = [["reason", "thesis", "dəstəkləyir"], ["objection", "thesis", "qarşı çıxır"], ["reply", "objection", "cavab verir"]];

export function createScene(kit) {
    const {draw, fx} = kit;
    function wrap(g, text, max) {
        const out = []; let line = "";
        for (const w of String(text).split(" ")) { const next = line ? line + " " + w : w; if (line && g.measureText(next).width > max) { out.push(line); line = w; } else line = next; }
        if (line) out.push(line); return out;
    }
    function board(g, t, {topic, count, mapped}) {
        const wood = g.createLinearGradient(0, 0, 0, 720); wood.addColorStop(0, "#8a6a45"); wood.addColorStop(1, "#6f5235"); g.fillStyle = wood; g.fillRect(0, 0, 1200, 720);
        const cork = g.createLinearGradient(0, 0, 1200, 720); cork.addColorStop(0, "#e2c79c"); cork.addColorStop(1, "#d3b384"); g.fillStyle = cork; draw.roundRect(g, 14, 14, 1172, 692, 14); g.fill();
        let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
        g.fillStyle = "rgba(120,84,40,.16)"; for (let i = 0; i < 260; i++) { g.beginPath(); g.arc(20 + r() * 1160, 20 + r() * 680, 1 + r() * 2.2, 0, 6.283); g.fill(); }
        g.textAlign = "left"; g.textBaseline = "middle"; g.font = draw.font(15, 700); g.fillStyle = "rgba(60,40,20,.7)"; g.fillText(`${count}-ci mübahisə`, 40, 44);
        g.font = draw.font(24, 800); g.fillStyle = "#3b2a18"; g.fillText(topic, 40, 76);
        // oxlar
        for (const [from, to, label] of LINKS) {
            const a = SLOT[from], b = SLOT[to], col = ROLE_COLOR[from], vertical = from === "reply";
            const x1 = a.x + CARD.w / 2, y1 = a.y - 6, x2 = vertical ? b.x + CARD.w / 2 : (from === "reason" ? b.x - 8 : b.x + CARD.w + 8), y2 = vertical ? b.y + CARD.h + 10 : b.y + CARD.h / 2;
            g.setLineDash(mapped ? [] : [10, 8]); g.lineDashOffset = -t * 18; draw.arrow(g, x1, y1, x2, y2, fx.rgba(col, mapped ? 1 : 0.6), mapped ? 5 : 3.5); g.setLineDash([]);
            draw.tag(g, label, vertical ? x1 + 74 : (x1 + x2) / 2 + (from === "reason" ? -46 : 46), (y1 + y2) / 2 + (vertical ? 0 : 16), {size: 15, bg: "#fffaf0", color: col});
        }
        // xanalar
        for (const role of ROLES) {
            const p = SLOT[role.id], col = ROLE_COLOR[role.id];
            g.fillStyle = "rgba(255,250,240,.42)"; draw.roundRect(g, p.x, p.y, CARD.w, CARD.h, 12); g.fill();
            g.setLineDash([9, 7]); g.strokeStyle = fx.rgba(col, 0.8); g.lineWidth = 2.5; g.stroke(); g.setLineDash([]);
            g.textAlign = "center"; g.textBaseline = "middle"; g.font = draw.font(22, 800); g.fillStyle = fx.rgba(col, 0.55); g.fillText(role.name, p.x + CARD.w / 2, p.y + CARD.h / 2 - 10);
            g.font = draw.font(15, 600); g.fillText(role.hint, p.x + CARD.w / 2, p.y + CARD.h / 2 + 16);
        }
        g.textBaseline = "alphabetic";
    }
    /** Kart. o: {text, role (yerləşdiyi xana və ya null), lifted, hovered, picked, stamp ("weak" | "miss" | null), wobble, t} */
    function card(g, x, y, o) {
        g.save(); g.translate(x + CARD.w / 2, y + CARD.h / 2); g.rotate((o.lifted ? 0.03 : 0) + (o.wobble || 0)); g.translate(-CARD.w / 2, -CARD.h / 2);
        g.fillStyle = `rgba(40,25,10,${o.lifted ? 0.3 : 0.18})`; draw.roundRect(g, 3, o.lifted ? 12 : 5, CARD.w, CARD.h, 10); g.fill();
        g.fillStyle = o.hovered ? "#fffef6" : "#fffaf0"; draw.roundRect(g, 0, 0, CARD.w, CARD.h, 10); g.fill();
        const col = o.role ? ROLE_COLOR[o.role] : "#9a8a70";
        g.strokeStyle = o.picked ? "#d12f2f" : col; g.lineWidth = o.picked ? 4 : 2; if (o.picked) g.setLineDash([8, 6]); g.stroke(); g.setLineDash([]);
        g.fillStyle = col; draw.roundRect(g, 0, 0, 9, CARD.h, 4); g.fill();
        g.fillStyle = "#c0392b"; g.beginPath(); g.arc(CARD.w / 2, 7, 6, 0, 6.283); g.fill();
        g.font = draw.font(16, 600); g.fillStyle = "#2a2118"; g.textAlign = "left"; g.textBaseline = "middle";
        const lines = wrap(g, o.text, CARD.w - 34).slice(0, 5), y0 = CARD.h / 2 + 4 - (lines.length - 1) * 10;
        lines.forEach((s, i) => g.fillText(s, 20, y0 + i * 20));
        if (o.stamp) {
            const weak = o.stamp === "weak";
            g.translate(CARD.w - 72, 2); g.rotate(-0.07); g.strokeStyle = weak ? "#d12f2f" : "#6b7280"; g.fillStyle = weak ? "rgba(255,235,230,.92)" : "rgba(240,240,240,.92)"; g.lineWidth = 3;
            draw.roundRect(g, -74, -15, 148, 30, 6); g.fill(); g.stroke(); g.fillStyle = weak ? "#d12f2f" : "#6b7280"; g.font = draw.font(15, 800); g.textAlign = "center"; g.fillText(weak ? "ZƏİF HƏLQƏ" : "sizin seçim", 0, 1);
        }
        g.restore(); g.textBaseline = "alphabetic";
    }
    /** Aşağı sol lövhəcik: göstəriş və ya izah. o: {title, text, color, marks: [[ad, bool]]} */
    function note(g, o, t) {
        g.fillStyle = "rgba(34,49,61,.94)"; draw.roundRect(g, 40, 452, 680, 240, 16); g.fill();
        g.strokeStyle = fx.rgba(o.color || "#ffd97a", 0.6 + 0.3 * Math.sin(t * 3)); g.lineWidth = 3; g.stroke();
        g.textAlign = "left"; g.textBaseline = "middle"; g.font = draw.font(24, 800); g.fillStyle = o.color || "#ffd97a"; g.fillText(o.title, 64, 486);
        g.font = draw.font(17, 600); g.fillStyle = "#f4f1e8"; wrap(g, o.text, 630).slice(0, 6).forEach((s, i) => g.fillText(s, 64, 524 + i * 24));
        let x = 64; g.font = draw.font(16, 700);
        for (const [name, ok] of o.marks || []) { const s = `${ok ? "✓" : "✗"} ${name}`; g.fillStyle = ok ? "#7df0aa" : "#ff9f8c"; g.fillText(s, x, 670); x += (+g.measureText(s).width || 0) + 26; }
        g.textBaseline = "alphabetic";
    }
    return {board, card, note};
}
