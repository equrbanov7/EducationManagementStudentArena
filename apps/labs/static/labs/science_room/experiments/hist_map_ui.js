// Zaman xəritəsi · üst qat: zaman lenti, il lövhəsi, dövlət kartı, qısa məlumat, hadisə nişanları, müqayisə pərdəsi.
import * as M from "./hist_map_model.js";
import {shade, VIEW} from "./hist_map_draw.js";

export const TL = {x0: 104, x1: 1166, y: 676, top: 628}, CARD = {x: 822, y: 16, w: 362};
const INK = "#3b2f22", KIND = {b: "#a8361f", p: "#2f7a5b", s: "#2d5f93", q: "#7a5a2c"};
export const tlX = y => TL.x0 + (TL.x1 - TL.x0) * M.posOf(y), tlYear = x => M.yearOf((x - TL.x0) / (TL.x1 - TL.x0));
export function wrap(g, text, w) { const out = []; let line = ""; for (const word of text.split(" ")) { const t = line ? line + " " + word : word; if (g.measureText(t).width > w && line) { out.push(line); line = word; } else line = t; } if (line) out.push(line); return out; }

export function createUi(kit) {
    const {draw, fx} = kit;
    function sheet(g, x, y, w, h, r = 10) { g.fillStyle = "rgba(60,40,15,.25)"; draw.roundRect(g, x + 3, y + 5, w, h, r); g.fill(); g.fillStyle = "#fbf5e4"; draw.roundRect(g, x, y, w, h, r); g.fill(); g.strokeStyle = "#b39a6c"; g.lineWidth = 1.4; g.stroke(); }
    function glyph(g, x, y, k, r = 9) {
        g.fillStyle = "#fffaf0"; g.strokeStyle = KIND[k]; g.lineWidth = 2.2; g.beginPath(); g.arc(x, y, r + 3, 0, 6.283); g.fill(); g.stroke(); g.lineCap = "round"; g.lineWidth = r * 0.24; g.beginPath();
        if (k === "b") { g.moveTo(x - r * .6, y - r * .6); g.lineTo(x + r * .6, y + r * .6); g.moveTo(x + r * .6, y - r * .6); g.lineTo(x - r * .6, y + r * .6); }
        else if (k === "p") { g.moveTo(x - r * .55, y - r * .6); g.lineTo(x + r * .55, y - r * .6); g.lineTo(x + r * .55, y + r * .6); g.lineTo(x - r * .55, y + r * .6); g.closePath(); g.moveTo(x - r * .25, y - r * .15); g.lineTo(x + r * .25, y - r * .15); g.moveTo(x - r * .25, y + r * .22); g.lineTo(x + r * .25, y + r * .22); }
        else if (k === "s") { g.moveTo(x - r * .4, y + r * .7); g.lineTo(x - r * .4, y - r * .7); g.lineTo(x + r * .6, y - r * .35); g.lineTo(x - r * .4, y); }
        else { g.moveTo(x - r * .75, y); g.lineTo(x - r * .35, y); g.lineTo(x - r * .1, y - r * .7); g.lineTo(x + r * .2, y + r * .7); g.lineTo(x + r * .45, y); g.lineTo(x + r * .75, y); }
        g.stroke();
    }
    function timeline(g, st, K, time) {
        const {year, yearB, cmp, playing} = st, k = Math.sqrt(K);
        const bg = g.createLinearGradient(0, TL.top, 0, 720); bg.addColorStop(0, "#5a4129"); bg.addColorStop(0.06, "#4a3521"); bg.addColorStop(1, "#33241a"); g.fillStyle = bg; g.fillRect(0, TL.top, 1200, 92); g.fillStyle = "#c9a45c"; g.fillRect(0, TL.top, 1200, 2);
        g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, TL.x0 - 8, TL.y - 6, TL.x1 - TL.x0 + 16, 12, 6); g.fill(); g.fillStyle = "#c9a45c"; draw.roundRect(g, TL.x0 - 6, TL.y - 3, Math.max(2, tlX(year) - TL.x0 + 6), 6, 3); g.fill();
        g.lineWidth = 1.4; for (const q of M.KEYS) { const x = tlX(q.y); g.strokeStyle = q.y <= year ? "#f1dca6" : "rgba(241,220,166,.45)"; g.beginPath(); g.moveTo(x, TL.y - 8); g.lineTo(x, TL.y + 8); g.stroke(); }
        for (const e of M.EVENTS) { const x = tlX(e.y); g.fillStyle = shade(KIND[e.k], 0.35); g.beginPath(); g.moveTo(x, TL.y - 21); g.lineTo(x + 5, TL.y - 16); g.lineTo(x, TL.y - 11); g.lineTo(x - 5, TL.y - 16); g.fill(); }
        g.font = draw.font(14 * k, 700); g.textAlign = "center"; let last = -1e9; for (const y of [-312, -65, 240, 510, 705, 861, 971, 1080, 1160, 1260, 1410, 1501, 1590, 1724, 1751, 1813, 1878, 1922, 1991]) { const x = tlX(y), w = g.measureText(M.yearText(y)).width; if (x - w / 2 < last + 9 || x + w / 2 > 1192) continue; last = x + w / 2; g.fillStyle = "#ead9b3"; g.fillText(M.yearText(y), x, TL.y + 27 * (k > 1 ? 1.15 : 1)); }
        // oxutma düyməsi
        g.fillStyle = "#c9a45c"; g.beginPath(); g.arc(46, TL.y - 2, 25, 0, 6.283); g.fill(); g.strokeStyle = "#f6e6bd"; g.lineWidth = 2; g.stroke(); g.fillStyle = "#33241a"; g.beginPath(); if (playing) { g.rect(36, TL.y - 13, 7, 22); g.rect(49, TL.y - 13, 7, 22); } else { g.moveTo(39, TL.y - 15); g.lineTo(39, TL.y + 11); g.lineTo(60, TL.y - 2); } g.fill();
        if (cmp) knob(g, tlX(yearB), "#2d5f93", "#fff"); knob(g, tlX(year), "#f6e6bd", "#8a2f1c");
        if (!st.touched) { const q = (time * 0.8) % 1; g.strokeStyle = `rgba(255,225,130,${1 - q})`; g.lineWidth = 3; g.beginPath(); g.arc(tlX(year), TL.y, 16 + 20 * q, 0, 6.283); g.stroke(); }
    }
    function knob(g, x, fill, ring) { g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.arc(x + 1, TL.y + 3, 15, 0, 6.283); g.fill(); g.fillStyle = fill; g.strokeStyle = ring; g.lineWidth = 4; g.beginPath(); g.arc(x, TL.y, 13, 0, 6.283); g.fill(); g.stroke(); }
    function plate(g, year, x, K, right) {
        const big = `${M.yearText(year)}`, i = M.phase(year), moving = i.t > 0, key = M.KEYS[moving ? i.i + 1 : i.i], sub = moving ? `keçid: ${key.t}` : `${M.yearText(key.y)}: ${key.t}`;
        g.font = draw.font(38 * Math.sqrt(K), 800); const w1 = g.measureText(big).width, s2 = 14 * K; g.font = draw.font(s2, 600); const lines = wrap(g, sub, 250 * K), w = Math.max(w1, ...lines.map(l => g.measureText(l).width)) + 30, h = 50 * Math.sqrt(K) + lines.length * s2 * 1.25 + 12, left = right ? x - w : x;
        sheet(g, left, 14, w, h); g.textAlign = "left"; g.fillStyle = "#8a2f1c"; g.font = draw.font(38 * Math.sqrt(K), 800); g.fillText(big, left + 15, 14 + 40 * Math.sqrt(K)); g.fillStyle = INK; g.font = draw.font(s2, 600); lines.forEach((l, n) => g.fillText(l, left + 15, 14 + 50 * Math.sqrt(K) + s2 * (0.85 + n * 1.25))); return [left, 14, left + w, 14 + h];
    }
    /** Kartın mətni: [başlıq, mətn] cütləri; yan paneldə də eynisi göstərilir. */
    function facts(s, year) {
        const d = M.STATES[s], c = M.capitalOf(s, year), many = d.cap.length > 1 ? ` (${M.yearText(year)}; başqa illərdə dəyişib)` : "", rows = [["Paytaxt", c.name + many], ["Hökmdarlar", d.r], ["Hadisələr", d.e], ["Nə qalıb", d.l]];
        if (d.m) rows.push(["Qeyd", d.m]); return rows;
    }
    /** Kartdakı keçidin yeri: başlıq zolağında, illərin sağında. h — basılan sahə. */
    let link = null;
    const onLink = p => !!link && p.x > link.x - 8 && p.x < link.x + link.w + 8 && p.y > link.y - 9 && p.y < link.y + 12;
    function card(g, s, year, k) {
        const d = M.STATES[s], w = CARD.w, x = CARD.x + (1 - k) * 420, pad = 16, size = 14.5; g.font = draw.font(size, 500);
        const rows = facts(s, year), lay = []; let h = 81; g.font = draw.font(20, 800); const title = wrap(g, d.n, w - 70); h += (title.length - 1) * 24;
        for (const [t, v] of rows) { g.font = draw.font(size, 500); const items = Array.isArray(v) ? v.flatMap(q => wrap(g, q, w - pad * 2 - 14).map((l, n) => [l, n === 0])) : wrap(g, v, w - pad * 2).map(l => [l, false]); lay.push([t, items, Array.isArray(v)]); h += 21 + items.length * 18.5 + 5; }
        sheet(g, x, CARD.y, w, h, 12); g.save(); draw.roundRect(g, x, CARD.y, w, h, 12); g.clip(); g.fillStyle = shade(d.c, 0.15); g.fillRect(x, CARD.y, w, 44 + title.length * 24); g.restore();
        g.textAlign = "left"; g.fillStyle = "#2a1f12"; g.font = draw.font(20, 800); title.forEach((l, n) => g.fillText(l, x + pad, CARD.y + 29 + n * 24)); let y = CARD.y + 29 + title.length * 24; g.font = draw.font(15, 700); g.fillText(M.spanText(d), x + pad, y - 2);
        { const t = M.stateSource(s).label; g.font = draw.font(14, 600); const lw = g.measureText(t).width; link = {x: x + w - pad - lw, y: y - 2, w: lw}; g.fillText(t, link.x, link.y); g.fillRect(link.x, link.y + 3, lw, 1.2); } y += 31;
        for (const [t, items, list] of lay) { g.fillStyle = "#8a2f1c"; g.font = draw.font(14, 800); g.fillText(t, x + pad, y); y += 19; g.fillStyle = INK; g.font = draw.font(size, 500); for (const [l, dot] of items) { if (dot) { g.beginPath(); g.arc(x + pad + 4, y - 5, 2.6, 0, 6.283); g.fill(); } g.fillText(l, x + pad + (list ? 14 : 0), y); y += 18.5; } y += 7; }
        const bx = x + w - 26, by = CARD.y + 26; g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.arc(bx, by, 15, 0, 6.283); g.fill(); g.strokeStyle = "#5a4129"; g.lineWidth = 2.4; g.lineCap = "round"; g.beginPath(); g.moveTo(bx - 5, by - 5); g.lineTo(bx + 5, by + 5); g.moveTo(bx + 5, by - 5); g.lineTo(bx - 5, by + 5); g.stroke();
        return h;
    }
    function tip(g, lines, x, y, K, right = 1192) {
        const s = 14.5 * K; g.font = draw.font(s, 700); const w = Math.max(...lines.map(l => g.measureText(l).width)) + 24, h = lines.length * s * 1.35 + 14, left = fx.clamp(x + 16, 8, right - w), top = y - h - 14 < 8 ? y + 22 : y - h - 14;
        g.fillStyle = "rgba(42,30,18,.94)"; draw.roundRect(g, left, top, w, h, 8); g.fill(); g.textAlign = "left"; lines.forEach((l, n) => { g.fillStyle = n ? "#ecdcb8" : "#fff6dd"; g.font = draw.font(s, n ? 500 : 800); g.fillText(l, left + 12, top + 10 + s * (0.85 + n * 1.35)); });
    }
    function button(g, x, y, kind) { g.fillStyle = "#fbf5e4"; g.strokeStyle = "#b39a6c"; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 19, 0, 6.283); g.fill(); g.stroke(); g.strokeStyle = "#5a4129"; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); if (kind === "home") { g.lineWidth = 2.4; g.rect(x - 7, y - 5, 14, 10); } else { g.moveTo(x - 7, y); g.lineTo(x + 7, y); if (kind === "+") { g.moveTo(x, y - 7); g.lineTo(x, y + 7); } } g.stroke(); }
    function curtain(g, x) { g.strokeStyle = "rgba(60,40,15,.35)"; g.lineWidth = 9; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, VIEW.h); g.stroke(); g.strokeStyle = "#fff6dd"; g.lineWidth = 4; g.stroke(); g.fillStyle = "#8a2f1c"; g.strokeStyle = "#fff6dd"; g.lineWidth = 3; g.beginPath(); g.arc(x, 330, 21, 0, 6.283); g.fill(); g.stroke(); g.fillStyle = "#fff6dd"; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x + d * 14, 330); g.lineTo(x + d * 6, 323); g.lineTo(x + d * 6, 337); g.fill(); } }
    return {timeline, plate, card, onLink, tip, glyph, button, curtain, facts, sheet};
}
