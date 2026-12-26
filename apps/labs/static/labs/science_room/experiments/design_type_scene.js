// Şrift emalatxanası — rəsm: taxta masa, kağız, hərflərin arasındakı sahə, mətn bloku və oxuyan göz, elan vərəqi, qurğuşun hərflər.
import * as M from "./design_type_model.js";
import {ACCENT, INK, MUTED, PAPER, offscreen} from "./design_ui.js";

export const FAM = {sans: "'Helvetica Neue', Arial, Roboto, sans-serif", serif: "'Times New Roman', 'Noto Serif', Times, serif", mono: "Menlo, Consolas, 'Roboto Mono', 'Courier New', monospace"};
export const GREEN = "#2f7d5b", RED = "#b8391f", BLUE = "#2b6ca3";
const css = (px, fam, bold) => `${bold ? 700 : 400} ${px}px ${FAM[fam]}`;

/** Real şriftdən ölçü: glifin kənarları (sətir-sətir) və mətnin eni. */
export function createType() {
    const S = 160, OX = 60, BASE = 180, W = 320, H = 240, c = offscreen(W, H), g = c.getContext("2d", {willReadFrequently: true}), memo = new Map(), glyphs = new Map();
    function em(text, fam = "serif", bold = false) { const k = fam + bold + text; let v = memo.get(k); if (v == null) { if (memo.size > 5000) memo.clear(); g.font = css(100, fam, bold); v = g.measureText(text).width / 100; memo.set(k, v); } return v; }
    function glyph(ch, fam) {
        const key = fam + ch; if (glyphs.has(key)) return glyphs.get(key);
        g.clearRect(0, 0, W, H); g.font = css(S, fam, true); g.fillStyle = "#000"; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillText(ch, OX, BASE);
        const adv = g.measureText(ch).width / S, d = g.getImageData(0, 0, W, H).data, l = [], r = [];
        for (let i = 0; i < M.ROWS; i++) {      // 0 — baş hərfin təpəsi, son sətir — baza xətti
            const y = Math.round(BASE - 1 - (1 - i / (M.ROWS - 1)) * (M.BAND * S - 2)); let a = null, b = null;
            for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 110) { a ??= x; b = x + 1; }
            l.push(a == null ? null : (a - OX) / S); r.push(b == null ? null : (b - OX) / S);
        }
        const out = l.some(v => v != null) ? M.glyph(adv, l, r) : M.glyph(adv, l.map(() => 0.06), r.map(() => adv - 0.06)); glyphs.set(key, out); return out;
    }
    return {em, glyph};
}

export function createScene(ctx, ui, L) {
    const {kit, stage} = ctx, {draw, fmt} = kit, {small} = ui, {W, H} = stage, {S, P} = L; let desk = null;
    const T = small ? 22 : 16;
    function background(g) {
        desk ??= (() => {
            const c = offscreen(W, H), q = c.getContext("2d"), r = M.rng(9); q.fillStyle = "#b98d62"; q.fillRect(0, 0, W, H);
            for (let y = 0; y < H; y += 90) { q.fillStyle = `rgba(${r() > 0.5 ? "255,236,205" : "82,48,22"},${0.05 + r() * 0.08})`; q.fillRect(0, y, W, 90); q.fillStyle = "rgba(70,40,18,.35)"; q.fillRect(0, y, W, 1.5); }
            q.lineWidth = 1; for (let i = 0; i < 260; i++) { const x = r() * W, y = r() * H, w = 60 + r() * 240; q.strokeStyle = `rgba(84,50,24,${0.05 + r() * 0.1})`; q.beginPath(); q.moveTo(x, y); q.bezierCurveTo(x + w / 3, y + r() * 5 - 2, x + w / 1.5, y - r() * 5 + 2, x + w, y); q.stroke(); }
            return c;
        })();
        g.drawImage(desk, 0, 0, W, H); card(g, S, PAPER); card(g, P, "#fffdf8");
    }
    function card(g, r, fill) { g.save(); g.shadowColor = "rgba(50,28,10,.38)"; g.shadowBlur = 14; g.shadowOffsetY = 5; g.fillStyle = fill; draw.roundRect(g, r.x, r.y, r.w, r.h, 10); g.fill(); g.restore(); }
    const line = (g, x1, y1, x2, y2, color, w = 1, dash = []) => { g.save(); g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore(); };
    const chalk = (g, text, x, y, size, color, align = "left", weight = 700) => ui.label(g, text, x, y, {size, color, align, weight});
    const tint = (v, mean) => (v - mean > 0.0125 ? BLUE : mean - v > 0.0125 ? RED : GREEN);

    // ── hərfarası ──
    /** Sözün yerləşməsi: px — hərf ölçüsü, x[] — hər glifin başlanğıcı. */
    function place(glyphs, kerns, off = 0) {
        const nat = glyphs.reduce((s, q) => s + q.adv, 0), px = Math.min((S.w - (small ? 50 : 90)) / (nat + 0.35), small ? 210 : 250), total = nat + kerns.reduce((a, b) => a + b, 0), cx = S.x + S.w / 2, x = [cx - total * px / 2 + off];
        glyphs.slice(0, -1).forEach((q, i) => x.push(x[i] + (q.adv + kerns[i]) * px));
        return {px, x, cx, base: L.base, mid: L.base - px * M.BAND / 2};
    }
    function word(g, st, chars, glyphs, kerns, res, {sel, open, flip, off, bare}) {
        const A = place(glyphs, kerns, off), {px, x, base} = A, cap = M.BAND * px;
        if (bare) { g.fillStyle = INK; g.font = css(px, st.fam, true); g.textAlign = "left"; g.textBaseline = "alphabetic"; chars.forEach((c, i) => g.fillText(c, x[i], base)); return; }
        g.save(); if (flip) { g.translate(A.cx, A.mid); g.rotate(Math.PI); g.translate(-A.cx, -A.mid); }
        line(g, S.x + 20, base, S.x + S.w - 20, base, "rgba(43,108,163,.45)", 1.5); line(g, S.x + 20, base - cap, S.x + S.w - 20, base - cap, "rgba(43,108,163,.28)", 1.2, [6, 6]);
        kerns.forEach((k, i) => {
            const a = glyphs[i], b = glyphs[i + 1], Y = j => base - cap + (j + 0.5) / M.ROWS * cap, on = sel === i;
            if (open || on) { g.beginPath(); a.er.forEach((v, j) => (j ? g.lineTo(x[i] + v * px, Y(j)) : g.moveTo(x[i] + v * px, Y(j)))); for (let j = M.ROWS - 1; j >= 0; j--) g.lineTo(x[i + 1] + b.el[j] * px, Y(j)); g.closePath(); g.globalAlpha = open ? (on ? 0.5 : 0.28) : 0.12; g.fillStyle = open ? tint(res.gaps[i], res.mean) : INK; g.fill(); g.globalAlpha = 1; }
        });
        g.fillStyle = INK; g.font = css(px, st.fam, true); g.textAlign = "left"; g.textBaseline = "alphabetic"; chars.forEach((c, i) => g.fillText(c, x[i], base)); g.restore();
        // seçilmiş aranın oxu və rəqəmlər (çevrilmiş vəziyyətdə də oxunaqlı qalır)
        kerns.forEach((k, i) => { let gx = (x[i] + glyphs[i].adv * px + x[i + 1]) / 2; if (flip) gx = 2 * A.cx - gx; const y = base + px * 0.3 + 14, on = sel === i; if (on) { g.fillStyle = ACCENT; g.beginPath(); g.moveTo(gx, y - 20); g.lineTo(gx - 9, y - 6); g.lineTo(gx + 9, y - 6); g.fill(); } chalk(g, open ? fmt(res.gaps[i] * 1000, 0) : "?", gx, y + (small ? 18 : 14), small ? 24 : 18, open ? tint(res.gaps[i], res.mean) : on ? ACCENT : MUTED, "center", on ? 800 : 650); });
    }
    /** Cütlərin zolaqları: orta xəttə görə. */
    function pairs(g, r, names, res, open, sel) {
        const n = names.length, w = r.w / n, top = Math.max(0.24, ...res.gaps) * 1.08, Y = v => r.y + r.h - 30 - v / top * (r.h - 58);
        names.forEach((t, i) => { const bx = r.x + i * w + w * 0.2, v = open ? res.gaps[i] : 0.15; g.fillStyle = open ? tint(v, res.mean) : "#d8d0bf"; g.globalAlpha = sel === i ? 1 : 0.75; draw.roundRect(g, bx, Y(Math.max(0.01, v)), w * 0.6, r.y + r.h - 30 - Y(Math.max(0.01, v)), 5); g.fill(); g.globalAlpha = 1; chalk(g, t, r.x + (i + 0.5) * w, r.y + r.h - 6, T, sel === i ? ACCENT : INK, "center", 800); if (open) chalk(g, fmt(v * 1000, 0), r.x + (i + 0.5) * w, Math.min(Y(Math.max(0.01, v)), Y(res.mean)) - 7, small ? 22 : 15, INK, "center"); });
        if (open) line(g, r.x, Y(res.mean), r.x + r.w, Y(res.mean), INK, 1.8, [7, 5]);
    }

    // ── mətn bloku ──
    const mm = (S.w - 40) / M.LIMIT.width[1], X0 = S.x + 20, top = S.y + (small ? 62 : 54), foot = small ? S.y + S.h - 12 : S.y + S.h - 74;
    const K = {mm, x0: X0, top, foot, pt: mm * M.PT};
    function block(g, b, set, t, bare = false) {
        const px = b.size * K.pt, lh = px * b.lead, w = b.width * mm, y0 = top + px;
        if (!bare) { g.fillStyle = "rgba(43,108,163,.06)"; g.fillRect(X0, top - 6, w, foot - top + 6); for (let q = 0; q <= 110; q += 10) line(g, X0 + q * mm, S.y + 12, X0 + q * mm, S.y + (q % 50 ? 20 : 27), "rgba(31,42,55,.5)", 1.2); line(g, X0, S.y + 12, X0 + 110 * mm, S.y + 12, "rgba(31,42,55,.5)", 1.2); line(g, X0 + w, S.y + 12, X0 + w, foot, BLUE, 2, [6, 5]); }
        g.save(); g.beginPath(); g.rect(S.x, top - 8, S.w, foot - top + 8); g.clip(); g.font = css(px, "serif", false); g.textBaseline = "alphabetic";
        const pos = set.lines.map((l, i) => { const lw = l.w * px, just = b.align === "justify" && !l.last, x = X0 + (b.align === "center" ? (w - lw) / 2 : b.align === "right" ? w - lw : 0); return {x, y: y0 + i * lh, w: just && l.gaps ? w : lw, just}; });
        // oxuyan göz: 8 işarəlik sıçrayışlarla
        const total = set.lines.reduce((s, l) => s + l.text.length, 0); let at = Math.floor((t * 22) % (total + 30) / 8) * 8, eye = null; for (let i = 0; i < set.lines.length; i++) { const n = set.lines[i].text.length; if (at < n) { eye = {x: pos[i].x + pos[i].w * Math.min(1, (at + 4) / n), y: pos[i].y - px * 0.28}; break; } at -= n; }
        if (eye && !bare) { const q = g.createRadialGradient(eye.x, eye.y, 2, eye.x, eye.y, px * 2.4); q.addColorStop(0, "rgba(240,180,60,.55)"); q.addColorStop(1, "rgba(240,180,60,0)"); g.fillStyle = q; g.beginPath(); g.ellipse(eye.x, eye.y, px * 2.4, px * 0.95, 0, 0, 6.283); g.fill(); }
        set.lines.forEach((l, i) => {
            const p = pos[i]; if (p.y - px > foot) return; g.fillStyle = INK; g.textAlign = "left"; if (!p.just || !l.gaps) { g.fillText(l.text, p.x, p.y); return; }
            const words = l.text.split(" "), ws = words.map(q => g.measureText(q).width), sp = (w - ws.reduce((a, c) => a + c, 0)) / l.gaps; let x = p.x;
            words.forEach((q, j) => { g.fillStyle = INK; g.fillText(q, x, p.y); x += ws[j]; if (j < l.gaps) { if (!bare && l.stretch > M.HOLE) { g.fillStyle = "rgba(184,57,31,.2)"; g.fillRect(x + 1, p.y - px * 0.62, sp - 2, px * 0.72); } x += sp; } });
        });
        g.restore();
    }
    const partColor = (v, max) => (v >= max * 0.8 ? GREEN : v >= max * 0.45 ? "#c98a1b" : RED);
    function parts(g, r, res, row) {
        M.PARTS.forEach((p, i) => { const cols = small ? 2 : 1, w = (r.w - (cols - 1) * 24) / cols, x = r.x + (i % cols) * (w + 24), y = r.y + Math.floor(i / cols) * row, v = res[p.k]; chalk(g, p.label, x, y + T, T - (small ? 0 : 1), INK); chalk(g, `${fmt(v, 0)} / ${p.max}`, x + w, y + T, T - (small ? 0 : 1), partColor(v, p.max), "right", 800); g.fillStyle = "#e6dfcf"; draw.roundRect(g, x, y + T + 6, w, 8, 4); g.fill(); g.fillStyle = partColor(v, p.max); draw.roundRect(g, x, y + T + 6, Math.max(8, w * v / p.max), 8, 4); g.fill(); });
    }

    // ── elan vərəqi ──
    const pk = small ? 2.31 : 2.92, page = {x: S.x + (S.w - M.PAGE.w * pk) / 2, y: S.y + (small ? 14 : 12), w: M.PAGE.w * pk, h: M.PAGE.h * pk, k: pk};
    function leaf(g, set, sel, t) {
        card(g, page, "#ffffff"); g.save(); g.beginPath(); g.rect(page.x, page.y, page.w, page.h); g.clip(); g.textBaseline = "alphabetic"; g.textAlign = "left";
        for (const r of set.rows) {
            const y = page.y + r.y * pk; if (r.i === sel) { g.fillStyle = "rgba(240,180,60,.22)"; g.fillRect(page.x + 6, y - 2, page.w - 12, r.h * pk + 4); g.fillStyle = ACCENT; g.fillRect(page.x + 6, y - 2, 4 + Math.sin(t * 4), r.h * pk + 4); }
            g.font = css(r.size * pk, r.fam, r.head); g.fillStyle = r.role === "note" ? "#556070" : INK; r.lines.forEach((s, j) => g.fillText(s, page.x + M.PAGE.m * pk, y + (j * r.lh + r.lh * 0.78) * pk));
        }
        g.restore(); if (!set.fits) line(g, page.x, page.y + page.h - 3, page.x + page.w, page.y + page.h - 3, RED, 6);
    }
    function checks(g, rows, x, y, w, step) { rows.forEach(([ok, text], i) => { const cy = y + i * step; g.beginPath(); g.arc(x + 11, cy + 9, 10, 0, 6.283); g.fillStyle = ok ? GREEN : "#e9e1d0"; g.fill(); if (ok) { g.strokeStyle = "#fff"; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x + 6, cy + 9); g.lineTo(x + 10, cy + 13); g.lineTo(x + 17, cy + 4); g.stroke(); } ui.para(g, text, x + 30, cy + 14, w - 30, {size: small ? 22 : 15, color: INK, weight: 600, lh: 1.18}); }); }

    // ── qurğuşun hərflər ──
    function sort(g, r, ch, {on, code, hot} = {}) {
        const lift = on ? 6 : hot ? 3 : 0, y = r.y - lift; g.save(); g.shadowColor = "rgba(30,20,10,.45)"; g.shadowBlur = 6 + lift; g.shadowOffsetY = 3 + lift;
        const q = g.createLinearGradient(r.x, y, r.x + r.w, y + r.h); q.addColorStop(0, "#dfe3e6"); q.addColorStop(0.5, "#b7bec4"); q.addColorStop(1, "#8f989f"); g.fillStyle = q; draw.roundRect(g, r.x + 2, y, r.w - 4, r.h, 5); g.fill(); g.restore();
        g.fillStyle = "rgba(255,255,255,.5)"; g.fillRect(r.x + 5, y + 3, r.w - 10, 3); if (on) { g.strokeStyle = ACCENT; g.lineWidth = 3.5; draw.roundRect(g, r.x + 2, y, r.w - 4, r.h, 5); g.stroke(); }
        const f = code ? 0.56 : 0.68; g.font = css(r.h * f, "sans", true); g.fillStyle = "#1b232b"; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText(ch, r.x + r.w / 2, y + r.h * (code ? 0.58 : 0.7)); if (code) chalk(g, M.codeOf(ch), r.x + r.w / 2, y + r.h - 12, small ? 22 : 16, "#28323b", "center", 700);
    }
    /** Sözlər iki cərgədə: hər hərfin düzbucağı (boşluq üçün null). */
    function cells(text) {
        const words = text.split(" "), long = Math.max(...words.map(q => [...q].length)), w = Math.min(small ? 78 : 88, (S.w - 40) / long), h = w * (small ? 1.12 : 1.2), out = []; let y = L.stick + (words.length < 2 ? h * 0.6 : 0);
        words.forEach((q, k) => { const c = [...q], x = S.x + (S.w - c.length * w) / 2; c.forEach((_, i) => out.push({x: x + i * w, y, w, h})); if (k < words.length - 1) out.push(null); y += h + 26; }); return out;
    }
    function stick(g, text, sel, hover, shine) {
        const cs = cells(text); [...new Set(cs.filter(Boolean).map(c => c.y))].forEach(y => { const c = cs.find(q => q?.y === y); g.fillStyle = "#5c4327"; draw.roundRect(g, S.x + 14, y + c.h - 4, S.w - 28, 12, 4); g.fill(); g.fillStyle = "#d3a857"; g.fillRect(S.x + 18, y + c.h - 2, S.w - 36, 3); });
        [...text].forEach((ch, i) => { if (cs[i]) sort(g, cs[i], ch, {on: sel === i, hot: hover === i}); });
        if (shine > 0) { g.save(); g.globalAlpha = 0.35 * shine; g.fillStyle = "#f7d774"; g.fillRect(S.x + 14, L.stick - 10, (S.w - 28) * (1 - shine), 240); g.restore(); }
    }
    /** Yalnız işin özü: söz, mətn bloku, vərəq və ya qurğuşun sətir — düyməsiz, ölçüsüz kətan. */
    function picture(st, live, chars, kerns) {
        const m = st.mode, bh = live.set.lines.length * st.block.size * K.pt * st.block.lead, R = m === "sheet" ? {x: page.x, y: page.y, w: page.w, h: page.h} : m === "block" ? {x: X0 - 24, y: top - 28, w: st.block.width * mm + 48, h: Math.max(Math.min(foot - top, bh) + 56, (st.block.width * mm + 48) * 0.6)} : m === "letters" ? {x: S.x, y: L.stick - 34, w: S.w, h: small ? 274 : 306} : {x: S.x, y: L.base - S.w * 0.36, w: S.w, h: S.w * 0.56};
        const k = 1600 / Math.max(R.w, R.h), c = offscreen(R.w * k, R.h * k), g = c.getContext("2d"); g.scale(k, k); g.translate(-R.x, -R.y); g.fillStyle = PAPER; g.fillRect(R.x, R.y, R.w, R.h);
        if (m === "kern") word(g, st, chars, live.glyphs, kerns, live.kern, {bare: true}); else if (m === "block") block(g, st.block, live.set, 0, true); else if (m === "sheet") leaf(g, live.sheet, -1, 0); else stick(g, st.lines[st.line], -1, -1, 0);
        return c;
    }
    return {picture, background, card, line, chalk, place, word, pairs, K, block, parts, partColor, page, leaf, checks, sort, cells, stick, T};
}
