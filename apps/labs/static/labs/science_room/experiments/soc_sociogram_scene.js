// «Sosiometriya» səhnəsi: mantar lövhədə sosioqram (düyünlər, seçim oxları) və sinfin yuxarıdan görünüşü (6 masa, 24 yer).
import {INTERESTS, N, SEATS, TABLES, mates, shared, tableOf} from "./soc_sociogram_model.js";

export const BOX = {x: 80, y: 96, w: 1040, h: 540}, R = 25;
export const TABLE_COLORS = ["#5aa9e6", "#f2a65a", "#6cc08b", "#c58bd6", "#e3bd3c", "#ef7d7d"];
export const INTEREST_COLORS = ["#e4572e", "#7b5cd6", "#e89ac7", "#3a86c8", "#2a9d8f", "#8d99ae"];
export const MARKS = {iso: {color: "#64748b", name: "təcrid olunmuş"}, star: {color: "#d99a00", name: "ulduz"}, rej: {color: "#d1495b", name: "rədd edilən"}, clique: {color: "#0f9d8a", name: "qruplaşma"}};
const TABLE_AT = t => ({x: 240 + (t % 3) * 360, y: 280 + Math.floor(t / 3) * 250});
/** Yerin (0…23) səhnədəki nöqtəsi: masanın ətrafında dörd stul. */
export function seatPos(s) { const c = TABLE_AT(Math.floor(s / SEATS)), k = s % SEATS; return {x: c.x + (k % 2 ? 96 : -96), y: c.y + (k < 2 ? -58 : 58)}; }
export function seatAt(p, reach = 60) { let best = -1, bd = reach; for (let s = 0; s < N; s++) { const q = seatPos(s), d = Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; best = s; } } return best; }

export function createScene(kit) {
    const {draw, fx} = kit, {mix, rgba} = fx;
    const hash = (i, j) => ((i * 37 + j * 91) % 100) / 100;

    function board(g, W, H, t) {
        const wall = g.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, "#e8eef0"); wall.addColorStop(1, "#cfd9dc"); g.fillStyle = wall; g.fillRect(0, 0, W, H);
        g.fillStyle = "#7a5a3c"; g.beginPath(); g.roundRect(22, 40, W - 44, H - 62, 18); g.fill();
        const cork = g.createLinearGradient(0, 56, 0, H - 40); cork.addColorStop(0, "#f3e4c8"); cork.addColorStop(1, "#e6d1ab"); g.fillStyle = cork; g.beginPath(); g.roundRect(36, 54, W - 72, H - 90, 10); g.fill();
        g.fillStyle = "rgba(120,84,40,.10)"; for (let k = 0; k < 150; k++) { const x = 50 + ((k * 197) % (W - 100)), y = 66 + ((k * 331) % (H - 116)); g.beginPath(); g.arc(x, y, 1.5 + (k % 3), 0, 6.283); g.fill(); }
        // lövhənin küncündə yellənən sancaqlı qeyd
        g.save(); g.translate(W - 128, 72); g.rotate(Math.sin(t * 0.8) * 0.03); g.fillStyle = "#fff8d6"; g.fillRect(-64, 0, 128, 34); g.fillStyle = "#d1495b"; g.beginPath(); g.arc(0, 3, 5, 0, 6.283); g.fill();
        g.fillStyle = "#5b4a2a"; g.font = draw.font(14, 700); g.textAlign = "center"; g.fillText("Kimi seçirsən?", 0, 24); g.restore();
    }

    function line(g, a, b, {color, width, dash, heads, t, flow}) {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, x1 = a.x + ux * (R + 2), y1 = a.y + uy * (R + 2), x2 = b.x - ux * (R + 5), y2 = b.y - uy * (R + 5);
        g.strokeStyle = color; g.fillStyle = color; g.lineWidth = width; g.lineCap = "round"; g.setLineDash(dash || []); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]);
        const head = (x, y, sx, sy) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x - sx * 12 - sy * 5.5, y - sy * 12 + sx * 5.5); g.lineTo(x - sx * 12 + sy * 5.5, y - sy * 12 - sx * 5.5); g.closePath(); g.fill(); };
        head(x2, y2, ux, uy); if (heads === 2) head(x1, y1, -ux, -uy);
        if (flow != null && d > 2 * R + 30) { const u = (t * 0.35 + flow) % 1, px = x1 + (x2 - x1) * u, py = y1 + (y2 - y1) * u; g.globalAlpha *= 0.9; g.beginPath(); g.arc(px, py, width + 1.2, 0, 6.283); g.fill(); }
    }

    /** Seçim oxları. focus ≥ 0 olanda yalnız həmin şagirdin oxları tam rəngdədir. */
    function edges(g, S, pos, {t, alpha = 1, showNeg, focus = -1}) {
        for (let i = 0; i < N; i++) for (const j of S.pos[i]) {
            const mutual = S.pos[j].includes(i); if (mutual && i > j) continue;
            const on = focus < 0 || focus === i || focus === j; g.globalAlpha = alpha * (on ? 1 : 0.14);
            if (mutual) line(g, pos[i], pos[j], {color: "#0f9d8a", width: 4, heads: 2, t, flow: hash(i, j)});
            else line(g, pos[i], pos[j], {color: "#5b6b7d", width: 1.8, heads: 1, t, flow: on && focus >= 0 ? hash(i, j) : null});
        }
        if (showNeg) S.neg.forEach((j, i) => { if (j < 0) return; g.globalAlpha = alpha * (focus < 0 || focus === i || focus === j ? 0.95 : 0.14); line(g, pos[i], pos[j], {color: "#d1495b", width: 2.2, dash: [7, 6], heads: 1, t}); });
        g.globalAlpha = 1;
    }

    function star(g, x, y, r) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = -1.5708 + k * 0.6283, q = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); }
    function face(g, cls, i, x, y, {color, sel, lift}) {
        g.fillStyle = "rgba(60,40,20,.22)"; g.beginPath(); g.ellipse(x + 2, y + R - 1 + (lift ? 8 : 0), R * 0.9, 6, 0, 0, 6.283); g.fill();
        const gr = g.createRadialGradient(x - 8, y - 10, 3, x, y, R); gr.addColorStop(0, mix(color, "#ffffff", 0.55)); gr.addColorStop(1, color); g.fillStyle = gr; g.beginPath(); g.arc(x, y, R, 0, 6.283); g.fill();
        g.lineWidth = sel ? 4 : 2; g.strokeStyle = sel ? "#14263a" : mix(color, "#000000", 0.35); g.stroke();
        g.fillStyle = "#14263a"; g.font = draw.font(15, 800); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(cls.names[i].slice(0, 2), x, y + 1); g.textBaseline = "alphabetic";
    }
    function nameTag(g, cls, i, x, y) { draw.tag(g, cls.names[i], x, y + R + 13, {size: 13, bg: "rgba(255,255,255,.88)", color: "#14263a"}); }

    /** Düyünlər. kinds — açılıbsa statuslar (yoxsa null); marks — indiki işarələr. */
    function nodes(g, {cls, pos, seats, kinds, marks, markColor, sel, drag, t}) {
        for (let i = 0; i < N; i++) {
            const p = pos[i], color = TABLE_COLORS[tableOf(seats, i)], k = kinds?.[i];
            if (k === "isolated") { g.strokeStyle = "#64748b"; g.lineWidth = 3; g.setLineDash([5, 5]); g.beginPath(); g.arc(p.x, p.y, R + 7, 0, 6.283); g.stroke(); g.setLineDash([]); }
            if (k === "rejected") { g.strokeStyle = "#d1495b"; g.lineWidth = 3.5; g.beginPath(); g.arc(p.x, p.y, R + 7, 0, 6.283); g.stroke(); }
            if (k === "star") { g.fillStyle = rgba("#f5c542", 0.35 + 0.15 * Math.sin(t * 3 + i)); g.beginPath(); g.arc(p.x, p.y, R + 10, 0, 6.283); g.fill(); }
            face(g, cls, i, p.x, p.y, {color, sel: sel === i, lift: drag === i});
            if (k === "star") { g.fillStyle = "#d99a00"; star(g, p.x + R - 3, p.y - R + 3, 10); }
            if (marks.includes(i)) { const pulse = 1 + 0.08 * Math.sin(t * 5 + i); g.strokeStyle = markColor; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y, (R + 13) * pulse, 0, 6.283); g.stroke(); g.fillStyle = markColor; g.beginPath(); g.arc(p.x - R + 2, p.y - R + 2, 9, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(p.x - R - 2, p.y - R + 2); g.lineTo(p.x - R + 1, p.y - R + 5); g.lineTo(p.x - R + 6, p.y - R - 2); g.stroke(); }
            nameTag(g, cls, i, p.x, p.y);
        }
    }

    function room(g, W, H, t) {
        const floor = g.createLinearGradient(0, 0, 0, H); floor.addColorStop(0, "#e9d9bd"); floor.addColorStop(1, "#d6c19d"); g.fillStyle = floor; g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(120,90,50,.16)"; g.lineWidth = 1; for (let y = 120; y < H; y += 46) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); for (let x = ((y / 46) % 2) * 80; x < W; x += 160) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 46); g.stroke(); } }
        g.fillStyle = "#cbd5d8"; g.fillRect(0, 0, W, 112); g.fillStyle = "#5b4630"; g.beginPath(); g.roundRect(300, 22, 600, 74, 6); g.fill(); g.fillStyle = "#254a3c"; g.fillRect(310, 30, 580, 58);
        g.fillStyle = "rgba(255,255,255,.85)"; g.font = draw.font(20, 700); g.textAlign = "center"; g.fillText("Ortaq maraq — ortaq masa", 600, 66);
        // pəncərələrdən düşən işıq
        for (const x of [70, 990]) { g.fillStyle = "#9cc9e6"; g.fillRect(x, 20, 140, 70); g.strokeStyle = "#fff"; g.lineWidth = 4; g.strokeRect(x, 20, 140, 70); g.beginPath(); g.moveTo(x + 70, 20); g.lineTo(x + 70, 90); g.stroke(); }
        const sun = 0.10 + 0.04 * Math.sin(t * 0.5); g.fillStyle = `rgba(255,244,200,${sun})`; g.beginPath(); g.moveTo(70, 112); g.lineTo(210, 112); g.lineTo(420, H); g.lineTo(120, H); g.fill();
    }

    /** Oturma planı: masalar, şagirdlər, ortaq maraq bağları. drag = {i, x, y} sürüklənən şagird. */
    function tables(g, {cls, seats, sel, drag, kinds, t}) {
        for (let tb = 0; tb < TABLES; tb++) {
            const c = TABLE_AT(tb); g.fillStyle = "rgba(60,40,20,.2)"; g.beginPath(); g.ellipse(c.x + 4, c.y + 8, 76, 52, 0, 0, 6.283); g.fill();
            const wood = g.createLinearGradient(c.x - 70, c.y - 50, c.x + 70, c.y + 50); wood.addColorStop(0, mix(TABLE_COLORS[tb], "#ffffff", 0.45)); wood.addColorStop(1, mix(TABLE_COLORS[tb], "#ffffff", 0.15)); g.fillStyle = wood; g.beginPath(); g.ellipse(c.x, c.y, 72, 48, 0, 0, 6.283); g.fill();
            g.strokeStyle = mix(TABLE_COLORS[tb], "#000000", 0.3); g.lineWidth = 3; g.stroke(); g.fillStyle = "#14263a"; g.font = draw.font(17, 800); g.textAlign = "center"; g.fillText(`Masa ${tb + 1}`, c.x, c.y + 6);
        }
        // ortaq maraq bağları (masa yoldaşları arasında)
        for (let i = 0; i < N; i++) for (const j of mates(seats, i)) { if (j < i) continue; const sh = shared(cls, i, j); if (!sh) continue; const a = seatPos(seats.indexOf(i)), b = seatPos(seats.indexOf(j)); g.strokeStyle = rgba("#0f9d8a", 0.5 + 0.2 * Math.sin(t * 2 + i)); g.lineWidth = sh * 3; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
        const one = (i, x, y, lift) => {
            const k = kinds?.[i]; if (k === "isolated") { g.strokeStyle = "#64748b"; g.lineWidth = 3; g.setLineDash([5, 5]); g.beginPath(); g.arc(x, y, R + 7, 0, 6.283); g.stroke(); g.setLineDash([]); }
            face(g, cls, i, x, y, {color: "#f4efe6", sel: sel === i, lift});
            cls.interests[i].forEach((n, q) => { g.fillStyle = INTEREST_COLORS[n]; g.beginPath(); g.arc(x - 9 + q * 18, y - R - 5, 7.5, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.stroke(); });
            nameTag(g, cls, i, x, y);
        };
        seats.forEach((i, s) => { if (drag?.i === i) return; const p = seatPos(s); one(i, p.x, p.y, false); });
        if (drag) one(drag.i, drag.x, drag.y, true);
    }

    function interestLegend(g, W, H) {
        g.font = draw.font(14, 700); g.textAlign = "left"; let x = 150;
        g.fillStyle = "rgba(255,255,255,.86)"; g.beginPath(); g.roundRect(130, H - 44, W - 260, 32, 16); g.fill();
        INTERESTS.forEach((name, n) => { g.fillStyle = INTEREST_COLORS[n]; g.beginPath(); g.arc(x, H - 28, 8, 0, 6.283); g.fill(); g.fillStyle = "#14263a"; g.fillText(name, x + 14, H - 23); x += 150; });
    }
    function graphLegend(g, W, H, showNeg) {
        const items = [["#0f9d8a", "qarşılıqlı seçim", 4], ["#5b6b7d", "birtərəfli seçim", 2]]; if (showNeg) items.push(["#d1495b", "seçmir", 2]);
        g.fillStyle = "rgba(255,255,255,.86)"; g.beginPath(); g.roundRect(56, H - 46, 60 + items.length * 190, 30, 15); g.fill(); g.font = draw.font(14, 700); g.textAlign = "left";
        items.forEach(([c, name, w], k) => { const x = 76 + k * 190; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, H - 31); g.lineTo(x + 34, H - 31); g.stroke(); g.fillStyle = "#14263a"; g.fillText(name, x + 42, H - 26); });
    }
    return {board, edges, nodes, room, tables, interestLegend, graphLegend};
}
