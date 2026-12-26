// «İkili yazılış» — səhnə: mühasibin masası. Solda sənəd, yazılış zolağı və jurnal; sağda 14 T-hesab; aşağıda balans tərəzisi.
import {ACCOUNTS, BY_ID, TYPES, fmtMoney} from "./biz_ledger_model.js";

export const DOC = {x: 14, y: 14, w: 286, h: 190}, BUILD = {x: 14, y: 212, w: 286, h: 50}, JOURNAL = {x: 14, y: 270, w: 286, h: 436, top: 302, row: 28};
export const GRID = {x: 312, y: 14, cw: 174.4, rh: 176, w: 166, h: 168}, SCALE = {x: 312, y: 544, w: 872, h: 166};
const ORDER = ["cash", "recv", "inv", "equip", "accdep", "pay", "loan", "cap", "rev", null, "cogs", "wage", "rent", "intr", "depr"];
const INK = "#22303c", PAPER = "#fffdf7", LINE = "#d8cfbd", DR = "#2f6fb0", CR = "#b8612b";

export const slotOf = id => { const i = ORDER.indexOf(id); return {x: GRID.x + (i % 5) * GRID.cw, y: GRID.y + Math.floor(i / 5) * GRID.rh, w: GRID.w, h: GRID.h}; };
/** Nöqtə hansı hesabın hansı tərəfindədir: sol yarı — debet, sağ yarı — kredit. */
export function accountAt(p) {
    for (const a of ACCOUNTS) { const s = slotOf(a.id); if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) return {id: a.id, side: p.x < s.x + s.w / 2 ? "dr" : "cr"}; }
    return null;
}
export const journalRowAt = p => (p.x >= JOURNAL.x && p.x <= JOURNAL.x + JOURNAL.w && p.y >= JOURNAL.top ? Math.floor((p.y - JOURNAL.top) / JOURNAL.row) : -1);

export function createScene(kit) {
    const {draw, fx} = kit, F = (s, w) => draw.font(s, w);
    const card = (g, r, fill = PAPER, radius = 10) => { g.fillStyle = "rgba(60,40,10,.16)"; draw.roundRect(g, r.x + 2, r.y + 3, r.w, r.h, radius); g.fill(); g.fillStyle = fill; draw.roundRect(g, r.x, r.y, r.w, r.h, radius); g.fill(); };
    function wrap(g, text, x, y, maxW, lh) {
        let line = "";
        for (const word of String(text).split(" ")) { const next = line ? line + " " + word : word; if (line && g.measureText(next).width > maxW) { g.fillText(line, x, y); y += lh; line = word; } else line = next; }
        if (line) g.fillText(line, x, y);
        return y;
    }

    function desk(g, W, H) {
        const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#e9dfcb"); bg.addColorStop(1, "#d9cbb0"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(120,90,40,.10)"; g.lineWidth = 1; g.beginPath(); for (let y = 22; y < H; y += 22) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
    }

    /** Mənbə sənəd: əməliyyatın mətni və məbləği. */
    function doc(g, op, title, empty) {
        card(g, DOC); g.fillStyle = "#c9553b"; g.fillRect(DOC.x + 14, DOC.y, 3, DOC.h);
        g.fillStyle = "#8a7a5c"; g.font = F(14, 700); g.textAlign = "left"; g.fillText(title, DOC.x + 28, DOC.y + 26);
        if (!op) { g.fillStyle = INK; g.font = F(17, 600); wrap(g, empty, DOC.x + 28, DOC.y + 62, DOC.w - 44, 24); return; }
        g.fillStyle = INK; g.font = F(17, 600); wrap(g, op.text, DOC.x + 28, DOC.y + 58, DOC.w - 44, 23);
    }

    /** Qurulan yazılış: Dt [hesab] · Kt [hesab]. */
    function builder(g, entry) {
        card(g, BUILD, "#fbf6ea", 8);
        const half = BUILD.w / 2, cell = (x, tag, id, color) => {
            g.fillStyle = color; g.font = F(14, 800); g.textAlign = "left"; g.fillText(tag, x + 10, BUILD.y + 21);
            g.fillStyle = id ? INK : "#a39a88"; g.font = F(15, 700); g.fillText(id ? BY_ID[id].short : "seçilməyib", x + 10, BUILD.y + 40);
        };
        cell(BUILD.x, "Debet", entry.dr, DR); cell(BUILD.x + half, "Kredit", entry.cr, CR);
        g.strokeStyle = LINE; g.lineWidth = 1.5; g.beginPath(); g.moveTo(BUILD.x + half, BUILD.y + 8); g.lineTo(BUILD.x + half, BUILD.y + BUILD.h - 8); g.stroke();
    }

    /** Jurnal: rows = [{n, dr, cr, amt, mark}] ; mark: "ok" | "now" | "fixed" | "". */
    function journal(g, rows, sel, title) {
        card(g, JOURNAL); g.fillStyle = "#8a7a5c"; g.font = F(14, 700); g.textAlign = "left"; g.fillText(title, JOURNAL.x + 12, JOURNAL.y + 22);
        rows.forEach((r, i) => {
            const y = JOURNAL.top + i * JOURNAL.row;
            if (i === sel) { g.fillStyle = "rgba(242,193,78,.42)"; g.fillRect(JOURNAL.x + 4, y, JOURNAL.w - 8, JOURNAL.row); }
            g.strokeStyle = "rgba(120,90,40,.18)"; g.lineWidth = 1; g.beginPath(); g.moveTo(JOURNAL.x + 8, y + JOURNAL.row); g.lineTo(JOURNAL.x + JOURNAL.w - 8, y + JOURNAL.row); g.stroke();
            g.fillStyle = r.mark === "fixed" ? "#2f8a5b" : "#8a7a5c"; g.font = F(13, 800); g.textAlign = "left"; g.fillText(r.mark === "fixed" ? "✓" : String(r.n), JOURNAL.x + 10, y + 19);
            if (r.mark === "now") { g.fillStyle = "#a39a88"; g.font = F(13, 600); g.fillText("yazılış gözlənilir…", JOURNAL.x + 34, y + 19); return; }
            g.font = F(13, 600); g.fillStyle = DR; g.fillText(r.dr ? BY_ID[r.dr].short : "—", JOURNAL.x + 34, y + 19);
            g.fillStyle = r.cr ? CR : "#c9553b"; g.fillText(r.cr ? BY_ID[r.cr].short : "— yoxdur", JOURNAL.x + 128, y + 19);
            g.fillStyle = INK; g.font = F(13, 700); g.textAlign = "right"; g.fillText(fmtMoney(r.amt), JOURNAL.x + JOURNAL.w - 10, y + 19);
        });
    }

    /** T-hesab. data: {dr, cr, bal, lines}; pick: "dr" | "cr" | null (seçilmiş tərəf); glow 0…1 (yeni yazılış). */
    function tacc(g, acc, data, pick, glow, odd) {
        const s = slotOf(acc.id), col = TYPES[acc.type].color, mid = s.x + s.w / 2;
        card(g, s, PAPER, 8);
        g.fillStyle = col; draw.roundRect(g, s.x, s.y, s.w, 30, [8, 8, 0, 0]); g.fill();
        g.fillStyle = "#fff"; g.font = F(15, 800); g.textAlign = "center"; g.fillText(acc.short, mid, s.y + 21);
        if (pick) { g.fillStyle = pick === "dr" ? "rgba(47,111,176,.20)" : "rgba(184,97,43,.22)"; g.fillRect(pick === "dr" ? s.x : mid, s.y + 30, s.w / 2, s.h - 30); }
        if (glow > 0) { g.strokeStyle = fx.rgba("#f2c14e", glow); g.lineWidth = 5; draw.roundRect(g, s.x - 2, s.y - 2, s.w + 4, s.h + 4, 10); g.stroke(); }
        g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(s.x + 8, s.y + 50); g.lineTo(s.x + s.w - 8, s.y + 50); g.moveTo(mid, s.y + 36); g.lineTo(mid, s.y + s.h - 30); g.stroke();
        g.font = F(12, 800); g.fillStyle = DR; g.textAlign = "left"; g.fillText("Dt", s.x + 10, s.y + 45); g.fillStyle = CR; g.textAlign = "right"; g.fillText("Kt", s.x + s.w - 10, s.y + 45);
        for (const side of ["dr", "cr"]) {
            const list = data.lines.filter(l => l.side === side), show = list.slice(-4), more = list.length - show.length;
            g.font = F(13, 600); g.fillStyle = INK; g.textAlign = "right";
            show.forEach((l, i) => g.fillText(fmtMoney(l.amt), side === "dr" ? mid - 8 : s.x + s.w - 8, s.y + 68 + i * 17));
            if (more > 0) { g.fillStyle = "#8a7a5c"; g.font = F(11, 700); g.textAlign = "left"; g.fillText(`+${more}`, side === "dr" ? s.x + 8 : mid + 6, s.y + 68); }
        }
        g.fillStyle = odd ? "#fde2dc" : "#f3ecdb"; draw.roundRect(g, s.x, s.y + s.h - 28, s.w, 28, [0, 0, 8, 8]); g.fill();
        g.fillStyle = odd ? "#b23a25" : INK; g.font = F(14, 800); g.textAlign = "center"; g.fillText(`Qalıq ${fmtMoney(data.bal)}`, mid, s.y + s.h - 9);
    }

    /** Boş xanada rəng açarı. */
    function legend(g) {
        const s = {x: GRID.x + 4 * GRID.cw, y: GRID.y + GRID.rh, w: GRID.w, h: GRID.h};
        g.font = F(13, 700); g.textAlign = "left";
        Object.values(TYPES).forEach((t, i) => { const y = s.y + 22 + i * 27; g.fillStyle = t.color; draw.roundRect(g, s.x + 6, y - 12, 16, 16, 4); g.fill(); g.fillStyle = INK; g.fillText(`${t.name}: ${t.plus}lə artır`, s.x + 28, y + 1); });
        g.fillStyle = "#8a7a5c"; g.font = F(12, 600); g.fillText("Sol yarı — debet,", s.x + 6, s.y + 152); g.fillText("sağ yarı — kredit", s.x + 6, s.y + 166);
    }

    /** Balans tərəzisi. tot: totals(); tilt — radian; numbers: rəqəmləri göstər. */
    function scale(g, tot, tilt, numbers, t) {
        card(g, SCALE, "#f7f1e3");
        const cx = SCALE.x + 250, cy = SCALE.y + 44, arm = 170, ax = Math.cos(tilt) * arm, ay = Math.sin(tilt) * arm;
        g.fillStyle = "#6d5a3a"; g.beginPath(); g.moveTo(cx - 34, SCALE.y + SCALE.h - 10); g.lineTo(cx + 34, SCALE.y + SCALE.h - 10); g.lineTo(cx + 6, cy); g.lineTo(cx - 6, cy); g.closePath(); g.fill();
        g.strokeStyle = "#4a3c22"; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); g.moveTo(cx - ax, cy - ay); g.lineTo(cx + ax, cy + ay); g.stroke();
        g.fillStyle = "#f2c14e"; g.beginPath(); g.arc(cx, cy, 9, 0, 6.283); g.fill();
        const max = Math.max(1, tot.assets, tot.liab + tot.equity), pan = (px, py, parts, label) => {
            g.strokeStyle = "#4a3c22"; g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.lineTo(px - 52, py + 48); g.moveTo(px, py); g.lineTo(px + 52, py + 48); g.stroke();
            g.fillStyle = "#b8a37a"; draw.roundRect(g, px - 60, py + 46, 120, 8, 4); g.fill();
            let h = 0; for (const [v, col] of parts) { const bh = Math.max(0, 34 * v / max); g.fillStyle = col; g.fillRect(px - 40, py + 46 - h - bh, 80, bh); h += bh; }
            g.fillStyle = INK; g.font = F(14, 800); g.textAlign = "center"; g.fillText(label, px, py + 72);
        };
        pan(cx - ax, cy - ay, [[tot.assets, TYPES.A.color]], "Aktiv");
        pan(cx + ax, cy + ay, [[tot.liab, TYPES.L.color], [tot.capital, TYPES.E.color], [Math.max(0, tot.profit), TYPES.R.color]], "Öhdəlik + Kapital");
        const x = SCALE.x + 500, even = Math.abs(tot.gap) < 0.5, q = v => (numbers ? `${fmtMoney(v)} ₼` : "?");
        g.textAlign = "left"; g.fillStyle = "#8a7a5c"; g.font = F(14, 700); g.fillText("Balans tənliyi", x, SCALE.y + 28);
        g.fillStyle = INK; g.font = F(19, 800); g.fillText("Aktiv = Öhdəlik + Kapital", x, SCALE.y + 56);
        g.font = F(17, 700); g.fillStyle = TYPES.A.color; g.fillText(q(tot.assets), x, SCALE.y + 86);
        g.fillStyle = INK; g.fillText(even ? "=" : "≠", x + 104, SCALE.y + 86);
        g.fillStyle = TYPES.L.color; g.fillText(q(tot.liab), x + 128, SCALE.y + 86); g.fillStyle = INK; g.fillText("+", x + 232, SCALE.y + 86); g.fillStyle = TYPES.E.color; g.fillText(q(tot.equity), x + 252, SCALE.y + 86);
        g.font = F(14, 700); g.fillStyle = even ? "#2f8a5b" : "#b23a25";
        g.fillText(even ? "Tərəzi tarazdır: hər debetin öz krediti var." : `Tərəzi əyilib: fərq ${fmtMoney(Math.abs(tot.gap))} ₼ — ikinci tərəf çatmır.`, x, SCALE.y + 116);
        g.fillStyle = "#8a7a5c"; g.font = F(13, 600); g.fillText(`Debet dövriyyəsi ${fmtMoney(tot.drSum)} · kredit dövriyyəsi ${fmtMoney(tot.crSum)}`, x, SCALE.y + 142);
        if (!even) { g.strokeStyle = fx.rgba("#c9553b", 0.5 + 0.4 * Math.sin(t * 6)); g.lineWidth = 3; draw.roundRect(g, SCALE.x + 1, SCALE.y + 1, SCALE.w - 2, SCALE.h - 2, 10); g.stroke(); }
    }

    /** Sürüklənən məbləğ jetonu. */
    function coin(g, x, y, amt, lifted) {
        g.fillStyle = "rgba(60,40,10,.25)"; g.beginPath(); g.ellipse(x + 2, y + (lifted ? 9 : 4), 44, 17, 0, 0, 6.283); g.fill();
        g.fillStyle = "#f2c14e"; g.strokeStyle = "#b8860b"; g.lineWidth = 2.5; draw.roundRect(g, x - 46, y - 18, 92, 36, 18); g.fill(); g.stroke();
        g.fillStyle = "#3b2a05"; g.font = F(17, 800); g.textAlign = "center"; g.fillText(`${fmtMoney(amt)} ₼`, x, y + 6);
    }
    return {desk, doc, builder, journal, tacc, legend, scale, coin};
}
