// «Layihə qrafiki» — səhnə: yuxarıda işlər şəbəkəsi (düyünlər və asılılıq oxları), ortada Gantt zolaqları, aşağıda gün-gün işçi sayı.
import {BY_ID, CREW_LIMIT, HORIZON, IDS, TASKS} from "./biz_project_model.js";

export const NODE = {w: 112, h: 46, at: {A: [80, 150], B: [250, 110], C: [450, 110], F: [650, 110], G: [850, 110], I: [1100, 70], H: [450, 30], D: [330, 212], E: [560, 190]}};
export const GANTT = {x0: 200, x1: 1180, y: 276, row: 31, bar: 23, top: 250}, RES = {y: 572, h: 126}, INFO = {x: 770, y: 150, w: 416, h: 84};
export const dayW = (GANTT.x1 - GANTT.x0) / HORIZON, dayX = d => GANTT.x0 + d * dayW, xDay = x => (x - GANTT.x0) / dayW;
export const rowY = id => GANTT.y + IDS.indexOf(id) * GANTT.row;
export function nodeAt(p) { for (const id of IDS) { const [x, y] = NODE.at[id]; if (Math.abs(p.x - x) <= NODE.w / 2 && Math.abs(p.y - y) <= NODE.h / 2) return id; } return null; }
/** Gantt zolağı: starts/durs ilə; kənarlardan 6 px ehtiyatla (barmaq üçün). */
export function barAt(p, starts, durs) {
    for (const id of IDS) { const y = rowY(id); if (p.y >= y - 3 && p.y <= y + GANTT.bar + 3 && p.x >= dayX(starts[id]) - 6 && p.x <= dayX(starts[id] + durs[id]) + 6) return id; }
    return null;
}
const INK = "#1c2733", BLUE = "#3b7fc4", RED = "#d4573e", GOLD = "#f2c14e", GREEN = "#3f9b6c", GRID = "#d9e0e8";

export function createScene(kit) {
    const {draw, fx} = kit, F = (s, w) => draw.font(s, w);
    const edge = (a, b) => { const [x1, y1] = NODE.at[a], [x2, y2] = NODE.at[b], sx = x1 + NODE.w / 2, ex = x2 - NODE.w / 2, mx = (sx + ex) / 2; return {sx, sy: y1, ex, ey: y2, mx}; };
    const bez = (e, t) => { const u = 1 - t, x = u * u * u * e.sx + 3 * u * u * t * e.mx + 3 * u * t * t * e.mx + t * t * t * e.ex, y = u * u * u * e.sy + 3 * u * u * t * e.sy + 3 * u * t * t * e.ey + t * t * t * e.ey; return [x, y]; };

    function paper(g, W, H) {
        const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#f3f6fa"); bg.addColorStop(1, "#e6ecf3"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(59,127,196,.07)"; g.lineWidth = 1; g.beginPath(); for (let x = 0; x < W; x += 24) { g.moveTo(x, 0); g.lineTo(x, 240); } for (let y = 0; y < 240; y += 24) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
    }

    /** Şəbəkə. v: {durs, marks, sel, critical: [] | null (açılıbsa), es, t}. */
    function network(g, v) {
        const crit = v.critical ? new Set(v.critical) : null;
        for (const t of TASKS) for (const p of t.pred) {
            const e = edge(p, t.id), hot = crit && crit.has(p) && crit.has(t.id) && v.es[t.id] === v.es[p] + v.durs[p];
            g.strokeStyle = hot ? RED : "#8fa1b3"; g.lineWidth = hot ? 4 : 2.2; g.beginPath(); g.moveTo(e.sx, e.sy); g.bezierCurveTo(e.mx, e.sy, e.mx, e.ey, e.ex - 8, e.ey); g.stroke();
            g.fillStyle = hot ? RED : "#8fa1b3"; g.beginPath(); g.moveTo(e.ex, e.ey); g.lineTo(e.ex - 11, e.ey - 6); g.lineTo(e.ex - 11, e.ey + 6); g.closePath(); g.fill();
            if (hot) { const [x, y] = bez(e, (v.t * 0.7 + IDS.indexOf(p) * 0.13) % 1); g.fillStyle = GOLD; g.beginPath(); g.arc(x, y, 5, 0, 6.283); g.fill(); }
        }
        for (const t of TASKS) {
            const [x, y] = NODE.at[t.id], marked = v.marks.includes(t.id), hot = crit?.has(t.id), short = v.durs[t.id] < t.dur;
            g.fillStyle = "rgba(20,40,70,.16)"; draw.roundRect(g, x - NODE.w / 2 + 2, y - NODE.h / 2 + 3, NODE.w, NODE.h, 10); g.fill();
            g.fillStyle = hot ? "#fde8e3" : "#fff"; draw.roundRect(g, x - NODE.w / 2, y - NODE.h / 2, NODE.w, NODE.h, 10); g.fill();
            g.strokeStyle = marked ? GOLD : hot ? RED : v.sel === t.id ? BLUE : "#9fb0c2"; g.lineWidth = marked ? 4.5 : hot || v.sel === t.id ? 3 : 1.5; g.stroke();
            g.fillStyle = hot ? RED : BLUE; g.beginPath(); g.arc(x - NODE.w / 2 + 20, y, 14, 0, 6.283); g.fill();
            g.fillStyle = "#fff"; g.font = F(17, 800); g.textAlign = "center"; g.fillText(t.id, x - NODE.w / 2 + 20, y + 6);
            g.fillStyle = INK; g.font = F(14, 700); g.textAlign = "left"; g.fillText(t.short, x - NODE.w / 2 + 39, y - 3);
            g.fillStyle = short ? RED : "#5b6b7a"; g.font = F(13, 700); g.fillText(`${v.durs[t.id]} gün`, x - NODE.w / 2 + 39, y + 15);
            if (marked) { g.fillStyle = GOLD; g.font = F(20, 800); g.textAlign = "center"; g.fillText("★", x + NODE.w / 2 - 6, y - NODE.h / 2 + 8); }
        }
    }

    /** Yekun lövhəciyi. */
    function info(g, lines) {
        g.fillStyle = "rgba(255,255,255,.9)"; draw.roundRect(g, INFO.x, INFO.y, INFO.w, INFO.h, 12); g.fill(); g.strokeStyle = "#c5d0dc"; g.lineWidth = 1.5; g.stroke();
        lines.forEach(([label, value, color], i) => { const x = INFO.x + 16 + (i % 2) * 204, y = INFO.y + 30 + Math.floor(i / 2) * 36; g.fillStyle = "#5b6b7a"; g.font = F(13, 700); g.textAlign = "left"; g.fillText(label, x, y - 8); g.fillStyle = color || INK; g.font = F(17, 800); g.fillText(value, x, y + 12); });
    }

    /** Gantt. v: {pos (animasiyalı başlanğıclar), starts, durs, sel, bad: Set, critical | null, cpm, end, t, drag}. */
    function gantt(g, v) {
        const bottom = GANTT.y + IDS.length * GANTT.row, crit = v.critical ? new Set(v.critical) : null;
        g.fillStyle = "#fff"; draw.roundRect(g, 10, GANTT.top - 6, 1180, bottom - GANTT.top + 12, 10); g.fill();
        g.font = F(12, 700); g.textAlign = "center";
        for (let d = 0; d <= HORIZON; d++) {
            g.strokeStyle = d % 5 ? "#eef2f6" : GRID; g.lineWidth = 1; g.beginPath(); g.moveTo(dayX(d), GANTT.top + 14); g.lineTo(dayX(d), bottom); g.stroke();
            if (d % 5 === 0) { g.fillStyle = "#5b6b7a"; g.fillText(String(d), dayX(d), GANTT.top + 10); }
        }
        g.fillStyle = "#5b6b7a"; g.textAlign = "left"; g.fillText("gün", 172, GANTT.top + 10);
        for (const t of TASKS) {
            const y = rowY(t.id), x = dayX(v.pos[t.id]), w = v.durs[t.id] * dayW, bad = v.bad.has(t.id), hot = crit?.has(t.id), sel = v.sel === t.id;
            if (sel) { g.fillStyle = "rgba(242,193,78,.18)"; g.fillRect(12, y - 4, 1176, GANTT.row); }
            g.fillStyle = INK; g.font = F(14, sel ? 800 : 600); g.textAlign = "left"; g.fillText(`${t.id} · ${t.name}`, 18, y + 17);
            if (crit && v.cpm.slack[t.id] > 0) { g.fillStyle = "rgba(63,155,108,.20)"; g.fillRect(dayX(v.cpm.es[t.id]), y + 4, (v.cpm.lf[t.id] - v.cpm.es[t.id]) * dayW, GANTT.bar - 8); }
            if (v.durs[t.id] < t.dur) { g.strokeStyle = "#b9c4d0"; g.setLineDash([4, 4]); g.lineWidth = 1.5; draw.roundRect(g, x, y, t.dur * dayW, GANTT.bar, 6); g.stroke(); g.setLineDash([]); }
            const wob = bad ? Math.sin(v.t * 18 + y) * 1.5 : 0;
            g.fillStyle = bad ? "#f2a08f" : hot ? RED : BLUE; draw.roundRect(g, x + wob, y, Math.max(6, w - 2), GANTT.bar, 6); g.fill();
            if (sel || bad) { g.strokeStyle = bad ? "#a62c17" : GOLD; g.lineWidth = 3; g.stroke(); }
            g.fillStyle = "#fff"; g.font = F(13, 800); g.textAlign = "center"; if (w > 34) g.fillText(`${v.durs[t.id]} g · ${t.crew} nəf.`.slice(0, w > 78 ? 99 : 3), x + w / 2 + wob, y + 16);
        }
        // seçilmiş işin və pozulmuş asılılıqların oxları
        for (const t of TASKS) for (const p of t.pred) {
            const broken = v.starts[t.id] < v.starts[p] + v.durs[p]; if (!broken && v.sel !== t.id && v.sel !== p) continue;
            const x1 = dayX(v.pos[p] + v.durs[p]), y1 = rowY(p) + GANTT.bar / 2, x2 = dayX(v.pos[t.id]), y2 = rowY(t.id) + (y1 < rowY(t.id) ? 0 : GANTT.bar);
            g.strokeStyle = broken ? "#a62c17" : "#5b6b7a"; g.lineWidth = broken ? 2.5 : 1.6; g.setLineDash(broken ? [5, 4] : []); g.beginPath(); g.moveTo(x1, y1); g.lineTo(Math.max(x1, x2) + 5, y1); g.lineTo(Math.max(x1, x2) + 5, y2); if (x2 < x1) g.lineTo(x2 + 5, y2); g.stroke(); g.setLineDash([]);
            g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(Math.max(x1, x2) + 5, y2, 3.5, 0, 6.283); g.fill();
        }
        const ex = dayX(v.end); g.strokeStyle = v.bad.size ? "#a62c17" : GREEN; g.lineWidth = 3; g.beginPath(); g.moveTo(ex, GANTT.top + 12); g.lineTo(ex, RES.y + RES.h); g.stroke();
        draw.tag(g, `Bitmə: ${v.end} gün`, fx.clamp(ex, 260, 1120), bottom + 4, {bg: v.bad.size ? "#a62c17" : GREEN, color: "#fff", size: 14});
    }

    /** İşçi histoqramı. limit: hədd xətti göstərilsin. */
    function crew(g, prof, limit) {
        const base = RES.y + RES.h, top = Math.max(10, CREW_LIMIT + 2, ...prof), Y = n => base - (n / top) * (RES.h - 22);
        g.fillStyle = "#fff"; draw.roundRect(g, 10, RES.y - 2, 1180, RES.h + 10, 10); g.fill();
        g.fillStyle = INK; g.font = F(14, 700); g.textAlign = "left"; g.fillText("İşçi sayı, gün-gün", 18, RES.y + 18);
        g.font = F(12, 700); g.fillStyle = "#5b6b7a"; g.textAlign = "right"; for (const n of [0, 3, 6, 9]) if (n <= top) g.fillText(String(n), GANTT.x0 - 8, Y(n) + 4);
        prof.forEach((n, d) => { if (!n) return; const over = limit && n > CREW_LIMIT; g.fillStyle = over ? RED : "#7fa9d6"; g.fillRect(dayX(d) + 1, Y(n), dayW - 2, base - Y(n)); if (over) { g.fillStyle = "#a62c17"; g.fillRect(dayX(d) + 1, Y(n), dayW - 2, Y(CREW_LIMIT) - Y(n)); } });
        if (limit) { g.strokeStyle = "#a62c17"; g.lineWidth = 2; g.setLineDash([8, 5]); g.beginPath(); g.moveTo(GANTT.x0, Y(CREW_LIMIT)); g.lineTo(GANTT.x1, Y(CREW_LIMIT)); g.stroke(); g.setLineDash([]); draw.tag(g, `hədd: ${CREW_LIMIT} işçi`, GANTT.x1 - 60, Y(CREW_LIMIT) - 12, {bg: "#a62c17", color: "#fff", size: 13}); }
    }
    return {paper, network, info, gantt, crew, short: id => BY_ID[id].short};
}
