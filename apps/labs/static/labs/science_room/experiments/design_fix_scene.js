// Əvvəl və sonra · səhnə: işin kətanda çəkilməsi, seçim çərçivəsi, düzülmə xətləri, pərdə və qiymət zolaqları.
import * as M from "./design_fix_model.js";
import {ACCENT, INK, MUTED, PAPER, offscreen} from "./design_ui.js";

export const GREEN = "#1c6b45", RED = "#a3341e", BLUE = "#1769a0", AMBER = "#8a5a00";
const FAMILY = {sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", serif: "Georgia, 'Times New Roman', serif", mono: "'Courier New', Courier, monospace", hand: "'Comic Sans MS', 'Segoe Print', 'Bradley Hand', cursive", wide: "Impact, 'Arial Narrow Bold', 'Arial Black', sans-serif"};
export const fontOf = (font, bold, size) => `${bold ? 700 : 400} ${size}px ${FAMILY[font]}`;

/** Sətrin eni / ölçü — real şriftdən, yaddaşla. Öz ölçüsündə ölçülür: kiçik yazıda hərf araları böyük yazıdakından genişdir. */
export function createEm() {
    const g = offscreen(8, 8).getContext("2d"), memo = new Map();
    return (text, font, bold, size = 100) => { const id = `${font}|${bold}|${size}|${text}`; let v = memo.get(id); if (v == null) { g.font = fontOf(font, bold, size); v = (g.measureText(text)?.width || text.length * size * 0.52) / size; memo.set(id, v); } return v; };
}

export function createScene(ctx, ui, A) {
    const {stage, kit} = ctx, {draw, fmt} = kit, small = ui.small, pics = {};
    const line = (g, x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    function picture(im) {
        if (pics[im.kind]) return pics[im.kind];
        const w = Math.round(im.w * 1.4), h = Math.round(im.h * 1.4), c = offscreen(w, h), g = c.getContext("2d"), data = g.createImageData(w, h);
        for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) { const p = M.imageAt(im.kind, (x + 0.5) / w, (y + 0.5) / h); data.data[o] = p[0]; data.data[o + 1] = p[1]; data.data[o + 2] = p[2]; data.data[o + 3] = 255; }
        g.putImageData(data, 0, 0); return (pics[im.kind] = c);
    }
    /** İşin özü, öz ölçü vahidində (0…w, 0…h). */
    function work(g, id, d) {
        const W = M.WORKS[id]; g.save(); g.beginPath(); g.rect(0, 0, W.w, W.h); g.clip(); g.fillStyle = W.papers ? W.papers[d.bg] : "#ffffff"; g.fillRect(0, 0, W.w, W.h);
        if (W.image) { const i = W.image; g.drawImage(picture(i), i.x, i.y, i.w, i.h); if (d.veil) { g.fillStyle = d.veil > 0 ? `rgba(12,10,20,${d.veil})` : `rgba(255,255,255,${-d.veil})`; g.fillRect(i.x, i.y, i.w, i.h); } }
        for (const e of d.els) { g.font = fontOf(e.font, e.bold, e.size); g.fillStyle = W.inks[e.color]; g.textAlign = e.align; g.textBaseline = "alphabetic"; e.text.forEach((t, i) => g.fillText(t, e.x, e.y + e.size * (i * M.LH + 0.98))); }
        g.restore();
    }
    function frame(id) { const W = M.WORKS[id], top = small ? 32 : 26, k = Math.min((A.w - 20) / W.w, (A.h - 18 - top) / W.h), w = W.w * k, h = W.h * k; return {x: A.x + (A.w - w) / 2, y: A.y + top + (A.h - top - 8 - h) / 2, w, h, k}; }
    function background(g) { g.fillStyle = "#e7e1d4"; g.fillRect(0, 0, stage.W, stage.H); g.fillStyle = "rgba(90,66,32,.09)"; for (let x = 14; x < stage.W; x += 26) for (let y = 14; y < stage.H; y += 26) g.fillRect(x, y, 2, 2); }
    function sheet(g, r) { g.save(); g.shadowColor = "rgba(60,40,10,.22)"; g.shadowBlur = 12; g.shadowOffsetY = 4; g.fillStyle = PAPER; draw.roundRect(g, r.x, r.y, r.w, r.h, 14); g.fill(); g.restore(); g.strokeStyle = "rgba(90,66,32,.22)"; g.lineWidth = 1.2; draw.roundRect(g, r.x, r.y, r.w, r.h, 14); g.stroke(); }
    function board(g, id, d, before, split) {
        const F = frame(id); g.save(); g.shadowColor = "rgba(40,28,10,.4)"; g.shadowBlur = 22; g.shadowOffsetY = 9; g.fillStyle = "#fff"; g.fillRect(F.x, F.y, F.w, F.h); g.restore();
        g.save(); g.translate(F.x, F.y); g.scale(F.k, F.k); work(g, id, d);
        if (split != null) { g.beginPath(); g.rect(0, 0, (F.w / F.k) * split, F.h / F.k); g.clip(); work(g, id, before); }
        g.restore();
        if (split != null) {
            const x = F.x + F.w * split, y = F.y + F.h / 2; g.strokeStyle = "#fff"; g.lineWidth = 6; line(g, x, F.y - 6, x, F.y + F.h + 6); g.strokeStyle = ACCENT; g.lineWidth = 3; line(g, x, F.y - 6, x, F.y + F.h + 6);
            g.beginPath(); g.arc(x, y, small ? 28 : 22, 0, 6.283); g.fillStyle = ACCENT; g.fill(); g.lineWidth = 3; g.strokeStyle = "#fff"; g.stroke(); g.lineWidth = 4; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(x - 7, y - 7); g.lineTo(x - 14, y); g.lineTo(x - 7, y + 7); g.moveTo(x + 7, y - 7); g.lineTo(x + 14, y); g.lineTo(x + 7, y + 7); g.stroke();
            const s = small ? 22 : 16, o = small ? 56 : 42; if (split > 0.24) draw.tag(g, "Əvvəl", F.x + o - 8, F.y - (small ? 18 : 15), {size: s}); if (split < 0.76) draw.tag(g, "Sonra", F.x + F.w - o + 8, F.y - (small ? 18 : 15), {size: s});
        }
        return F;
    }
    const rect = (F, b, pad = 0) => ({x: F.x + b.x * F.k - pad, y: F.y + b.y * F.k - pad, w: b.w * F.k + 2 * pad, h: b.h * F.k + 2 * pad});
    function outline(g, F, b, color, {pad = 4, dash = null, width = 2.5} = {}) { const r = rect(F, b, pad); g.save(); g.lineWidth = width + 2.5; g.strokeStyle = "rgba(255,255,255,.85)"; g.strokeRect(r.x, r.y, r.w, r.h); if (dash) g.setLineDash(dash); g.lineWidth = width; g.strokeStyle = color; g.strokeRect(r.x, r.y, r.w, r.h); g.restore(); return r; }
    /** Gözün gördüyü düzülmə xətləri və kənar boşluğun çərçivəsi. */
    function guides(g, F, id, r, active) {
        const m = M.WORKS[id].margin * F.k; g.save(); g.setLineDash([4, 5]); g.lineWidth = 1.3; g.strokeStyle = "rgba(23,105,160,.6)"; g.strokeRect(F.x + m, F.y + m, F.w - 2 * m, F.h - 2 * m); g.setLineDash([]);
        for (const a of r.axes) { const x = F.x + a.x * F.k, on = active && a.ids.includes(active); g.strokeStyle = on ? "rgba(194,69,45,.95)" : "rgba(194,69,45,.42)"; g.lineWidth = on ? 2.4 : 1.4; line(g, x, F.y - 8, x, F.y + F.h + 8); }
        g.restore();
    }
    function badge(g, F, b, ok, i) { const r = rect(F, b), x = Math.min(F.x + F.w - 12, r.x + r.w + 4) - i * (small ? 34 : 26), y = r.y - 2; g.beginPath(); g.arc(x, y, small ? 16 : 12, 0, 6.283); g.fillStyle = ok ? GREEN : RED; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); ui.label(g, "✓", x, y + (small ? 8 : 6), {size: small ? 21 : 16, align: "center", color: "#fff"}); }

    const tint = v => (v >= M.GOAL.total ? GREEN : v >= 60 ? AMBER : RED);
    function detail(k, r, id) {
        const W = M.WORKS[id], name = q => W.els.find(e => e.id === q).name.toLowerCase();
        if (k === "contrast") return `${r.pass} / ${r.n} mətn keçir, ən zəif: ${name(r.weak)} ${fmt(r.contrast[r.weak].v, 1)} : 1`;
        if (k === "align") return `${r.axes.length} düzülmə xətti, 2-dən artıq hər biri −25`;
        if (k === "space") return `kənardan çıxan ${r.out.length}, sıxılan ${r.tight.length}, dağınıq qrup ${r.loose.length}`;
        if (k === "order") return `${r.good} / ${r.pairs} cütdə vacib mətn 1,25 dəfə iridir`;
        return `${r.fams.length} şrift ailəsi (2-yə qədər 100)`;
    }
    /** Beş meyarın zolaqları. old verilsə, ilkin qiymət boz kölgə kimi qalır. */
    function scores(g, r, old, id, x, y, w, h) {
        M.CRITERIA.forEach((k, i) => {
            const yy = y + i * h, v = r.score[k]; ui.label(g, M.NAMES[k], x, yy, {size: 16, weight: 800}); ui.label(g, fmt(v, 0), x + w, yy, {size: 17, weight: 850, align: "right", color: tint(v)});
            const bx = x + 112, bw = w - 156; g.fillStyle = "#e3dbc9"; draw.roundRect(g, bx, yy - 11, bw, 11, 5); g.fill(); if (old) { g.fillStyle = "rgba(31,42,55,.28)"; draw.roundRect(g, bx, yy - 11, Math.max(4, (bw * old.score[k]) / 100), 11, 5); g.fill(); }
            g.fillStyle = tint(v); draw.roundRect(g, bx, yy - (old ? 8 : 11), Math.max(4, (bw * v) / 100), old ? 5 : 11, old ? 2 : 5); g.fill(); ui.label(g, detail(k, r, id), x, yy + 19, {size: 15, weight: 550, color: MUTED});
        });
    }
    /** Telefonda beş sütun. */
    function columns(g, r, x, y, w) { const s = {contrast: "Kontr.", align: "Hiza", space: "Boşluq", order: "İyerar.", fonts: "Şrift"}, cw = w / 6; M.CRITERIA.forEach((k, i) => { ui.label(g, s[k], x + cw * (i + 0.5), y, {size: 20, align: "center", weight: 650}); ui.label(g, fmt(r.score[k], 0), x + cw * (i + 0.5), y + 30, {size: 27, weight: 850, align: "center", color: tint(r.score[k])}); }); ui.label(g, "Cəmi", x + cw * 5.5, y, {size: 20, align: "center", weight: 850}); ui.label(g, fmt(r.total, 0), x + cw * 5.5, y + 30, {size: 30, weight: 850, align: "center", color: tint(r.total)}); }
    return {work, frame, background, sheet, board, rect, outline, guides, badge, scores, columns, detail, tint, line, INK};
}
