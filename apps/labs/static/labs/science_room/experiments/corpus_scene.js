// «Korpus və Zipf qanunu» səhnəsi: işıqlı mətnşünas otağı. Solda vərəq, sözlər ondan qalxıb rəfdəki şüşə bankalara düşür,
// sağda ölçü lövhəsi: Zipf qrafiki, üslub barmaq izi, hərflər, Delta sütunları.
import {AXES, radar} from "./corpus_model.js";
import {nth} from "../shared/nth.js";

export const PAGE = {x: 36, y: 86, w: 440, h: 610, L: 60, R: 452, T: 142, B: 676, lh: 23};
export const BOARD = {x: 502, y: 86, w: 670, h: 322, L: 566, R: 1144, T: 134, B: 362};
export const JARS = 8, jarX = i => 506 + i * 84, JAR = {y: 446, w: 72, h: 176};
export const HUES = ["#2f7fb5", "#c0622d", "#4f8a4a", "#b8902f"];
export const jarColor = i => HUES[i % 4];
const FONT = "16px Georgia, 'Times New Roman', serif";

/** Mətni sətirlərə bölür: [{a, b}] — mənbədəki simvol aralıqları. */
export function wrap(g, src, width) {
    g.font = FONT; const lines = [], cache = new Map(), wide = s => { let v = cache.get(s); if (v == null) { v = g.measureText(s).width; cache.set(s, v); } return v; };
    const space = wide(" "); let base = 0;
    for (const para of src.split("\n")) {
        let start = base, end = base, w = 0; const re = /\S+/g; let m;
        while ((m = re.exec(para))) {
            const ww = wide(m[0]), a = base + m.index;
            if (w && w + space + ww > width) { lines.push({a: start, b: end}); start = a; w = ww; } else { if (!w) start = a; w += (w ? space : 0) + ww; }
            end = a + m[0].length;
        }
        if (w) lines.push({a: start, b: end}); else if (para === "" && lines.length) lines.push({a: base, b: base});
        base += para.length + 1;
    }
    return lines;
}
/** İkili axtarış: a-dan əvvəl bitməyən ilk söz. */
const firstToken = (tokens, a) => { let lo = 0, hi = tokens.length; while (lo < hi) { const m = (lo + hi) >> 1; if (tokens[m].b <= a) lo = m + 1; else hi = m; } return lo; };

export function createScene(kit) {
    const {draw, fx, fmt} = kit, {mix, rgba, clamp} = fx;
    const base = document.createElement("canvas"); base.width = 2400; base.height = 1440; const b = base.getContext("2d");
    if (b) paintRoom(b);
    function paintRoom(g) {
        g.scale(2, 2); let s = 9; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
        const wall = g.createLinearGradient(0, 0, 1200, 500); wall.addColorStop(0, "#e9e2d2"); wall.addColorStop(1, "#cfc6b2"); g.fillStyle = wall; g.fillRect(0, 0, 1200, 720);
        // pəncərə işığı
        g.fillStyle = "rgba(255,252,238,.5)"; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(150 + k * 170, 0); g.lineTo(290 + k * 170, 0); g.lineTo(560 + k * 170, 560); g.lineTo(420 + k * 170, 560); g.fill(); }
        // rəngli hərf qəlibləri divarda (solğun)
        g.font = "700 74px Georgia, serif"; g.fillStyle = "rgba(120,100,70,.07)"; ["Ə", "Ğ", "Ş", "Ö", "Ç", "I", "İ", "Ü"].forEach((c, i) => g.fillText(c, 470 + i * 92, 66 + (i % 2) * 14));
        const desk = g.createLinearGradient(0, 640, 0, 720); desk.addColorStop(0, "#d2ab78"); desk.addColorStop(0.1, "#bd9360"); desk.addColorStop(1, "#8e6838"); g.fillStyle = desk; g.fillRect(0, 642, 1200, 78); g.fillStyle = "rgba(255,246,220,.6)"; g.fillRect(0, 642, 1200, 2);
        for (let k = 0; k < 13; k++) { g.strokeStyle = `rgba(90,56,20,${0.08 + r() * 0.1})`; g.lineWidth = 1; const y = 650 + k * 5.4; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(400, y + r() * 5 - 2, 800, y - r() * 5, 1200, y); g.stroke(); }
        // lövhə
        const {x, y, w, h} = BOARD; g.fillStyle = "rgba(60,40,20,.25)"; g.beginPath(); g.roundRect(x - 6, y + 2, w + 18, h + 14, 8); g.fill();
        const fr = g.createLinearGradient(x, y, x + w, y + h); fr.addColorStop(0, "#b98a52"); fr.addColorStop(1, "#8a6234"); g.fillStyle = fr; g.beginPath(); g.roundRect(x - 9, y - 9, w + 18, h + 18, 7); g.fill(); g.fillStyle = "#fbf9f2"; g.fillRect(x, y, w, h);
        g.strokeStyle = "rgba(80,130,160,.10)"; g.lineWidth = 1; for (let k = 12; k < w; k += 14) { g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + k, y + h); g.stroke(); } for (let k = 12; k < h; k += 14) { g.beginPath(); g.moveTo(x, y + k); g.lineTo(x + w, y + k); g.stroke(); }
        // rəf
        g.fillStyle = "rgba(60,40,20,.22)"; g.fillRect(500, 636, 676, 12); const sh = g.createLinearGradient(0, 622, 0, 640); sh.addColorStop(0, "#d9b27e"); sh.addColorStop(1, "#a47743"); g.fillStyle = sh; g.beginPath(); g.roundRect(494, 622, 686, 16, 3); g.fill();
        // vərəqlər
        for (const [d, c] of [[9, "#e4dcc8"], [5, "#efe8d6"]]) { g.save(); g.translate(PAGE.x + PAGE.w / 2, PAGE.y + PAGE.h / 2); g.rotate(d * 0.0016); g.fillStyle = "rgba(60,40,20,.20)"; g.fillRect(-PAGE.w / 2 + 5, -PAGE.h / 2 + 7, PAGE.w, PAGE.h); g.fillStyle = c; g.fillRect(-PAGE.w / 2 + d * 0.5, -PAGE.h / 2 + 2, PAGE.w, PAGE.h); g.restore(); }
        const p = g.createLinearGradient(PAGE.x, 0, PAGE.x + PAGE.w, 0); p.addColorStop(0, "#f7f2e5"); p.addColorStop(0.1, "#fffdf6"); p.addColorStop(1, "#fbf6ea"); g.fillStyle = p; g.fillRect(PAGE.x, PAGE.y, PAGE.w, PAGE.h); g.strokeStyle = "rgba(120,95,60,.3)"; g.lineWidth = 1; g.strokeRect(PAGE.x, PAGE.y, PAGE.w, PAGE.h);
        g.strokeStyle = "rgba(192,98,45,.45)"; g.beginPath(); g.moveTo(PAGE.x, PAGE.y + 40); g.lineTo(PAGE.x + PAGE.w, PAGE.y + 40); g.stroke();
    }

    // ── vərəq ───────────────────────────────────────────────────────
    function page(g, {a, lines, scroll, jars, selected, upto, title}) {
        g.textAlign = "left"; g.fillStyle = "#5d4a30"; g.font = draw.font(14, 800); g.fillText(title, PAGE.L, PAGE.y + 26);
        g.save(); g.beginPath(); g.rect(PAGE.x + 4, PAGE.y + 42, PAGE.w - 8, PAGE.h - 46); g.clip(); g.font = FONT; g.textBaseline = "alphabetic";
        const first = Math.max(0, Math.floor(scroll / PAGE.lh)), last = Math.min(lines.length, first + 26);
        for (let i = first; i < last; i++) {
            const {a: s, b: e} = lines[i], y = PAGE.T + 6 + i * PAGE.lh - scroll, text = a.src.slice(s, e); if (!text) continue;
            for (let k = firstToken(a.tokens, s); k < a.tokens.length && a.tokens[k].a < e; k++) {
                const t = a.tokens[k], j = k < upto ? jars.indexOf(t.w) : -1, sel = t.w === selected; if (j < 0 && !sel) continue;
                const x = PAGE.L + g.measureText(a.src.slice(s, t.a)).width, w = g.measureText(a.src.slice(t.a, t.b)).width;
                g.fillStyle = sel ? "rgba(255,206,60,.75)" : rgba(jarColor(j), 0.2); g.beginPath(); g.roundRect(x - 2, y - 15, w + 4, 20, 4); g.fill();
            }
            g.fillStyle = upto > 0 && upto < a.n && a.tokens[upto] && a.tokens[upto].a >= e ? "#8b8172" : "#2b2418"; g.fillText(text, PAGE.L, y);
        }
        g.restore();
        const total = lines.length * PAGE.lh, view = PAGE.B - PAGE.T + 14; if (total > view) { const h = Math.max(34, view * view / total), y = PAGE.T - 8 + (view - h) * clamp(scroll / (total - view), 0, 1); g.fillStyle = "rgba(120,95,60,.18)"; g.fillRect(PAGE.x + PAGE.w - 11, PAGE.T - 8, 5, view); g.fillStyle = "#a88a5c"; g.beginPath(); g.roundRect(PAGE.x + PAGE.w - 12, y, 7, h, 3); g.fill(); }
    }
    function tokenAt(g, p, {a, lines, scroll}) {
        const i = Math.floor((p.y - PAGE.T + 12 + scroll) / PAGE.lh), l = lines[i]; if (!l || p.y < PAGE.y + 42) return null; g.font = FONT;
        for (let k = firstToken(a.tokens, l.a); k < a.tokens.length && a.tokens[k].a < l.b; k++) { const x = PAGE.L + g.measureText(a.src.slice(l.a, a.tokens[k].a)).width, w = g.measureText(a.src.slice(a.tokens[k].a, a.tokens[k].b)).width; if (p.x >= x - 3 && p.x <= x + w + 3) return a.tokens[k].w; }
        return null;
    }
    function tokenSpot(g, k, {a, lines, scroll}) {
        const t = a.tokens[k]; let lo = 0, hi = lines.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (lines[m].a <= t.a) lo = m; else hi = m - 1; }
        g.font = FONT; return {line: lo, x: PAGE.L + g.measureText(a.src.slice(lines[lo].a, t.a)).width, y: PAGE.T + 6 + lo * PAGE.lh - scroll};
    }

    // ── bankalar ────────────────────────────────────────────────────────
    function jar(g, i, word, n, max, selected) {
        const x = jarX(i), {y, w, h} = JAR, c = jarColor(i), fill = max ? n / max : 0, strips = Math.round(20 * fill);
        g.fillStyle = "rgba(70,50,20,.18)"; g.beginPath(); g.ellipse(x + w / 2 + 4, y + h + 1, w * 0.52, 6, 0, 0, 6.283); g.fill();
        g.fillStyle = "rgba(255,255,255,.36)"; g.beginPath(); g.roundRect(x, y + 10, w, h - 10, 12); g.fill();
        g.save(); g.beginPath(); g.roundRect(x + 4, y + 12, w - 8, h - 16, 9); g.clip();
        for (let k = 0; k < strips; k++) { const yy = y + h - 9 - k * 7.1, q = Math.sin(i * 7.3 + k * 12.9898) * 43758.5; const rr = q - Math.floor(q); g.save(); g.translate(x + w / 2 + (rr - 0.5) * 12, yy); g.rotate((rr - 0.5) * 0.34); g.fillStyle = mix(c, "#ffffff", 0.22 + rr * 0.34); g.fillRect(-25, -4, 50, 8); g.strokeStyle = mix(c, "#000000", 0.25); g.lineWidth = 0.8; g.strokeRect(-25, -4, 50, 8); g.restore(); }
        g.restore();
        g.strokeStyle = selected ? "#d08a00" : "rgba(90,120,130,.75)"; g.lineWidth = selected ? 3.4 : 1.8; g.beginPath(); g.roundRect(x, y + 10, w, h - 10, 12); g.stroke(); g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.roundRect(x + 7, y + 22, 6, h - 44, 3); g.fill();
        const lid = g.createLinearGradient(x, 0, x + w, 0); lid.addColorStop(0, "#c89a4c"); lid.addColorStop(0.5, "#f4dca0"); lid.addColorStop(1, "#b5853a"); g.fillStyle = lid; g.beginPath(); g.roundRect(x + 4, y + 2, w - 8, 12, 3); g.fill();
        if (!word) return;
        g.textAlign = "center"; g.fillStyle = "#fffdf6"; g.strokeStyle = "rgba(90,70,40,.5)"; g.lineWidth = 1; g.beginPath(); g.roundRect(x - 4, y + h + 20, w + 8, 44, 5); g.fill(); g.stroke();
        let s = 16; g.font = draw.font(s, 800); while (g.measureText(word).width > w && s > 13) g.font = draw.font(--s, 800); let shown = word; while (g.measureText(shown).width > w + 2) shown = shown.slice(0, -2) + "…"; g.fillStyle = "#2b2418"; g.fillText(shown, x + w / 2, y + h + 38); g.font = draw.font(14, 700); g.fillStyle = mix(c, "#000000", 0.3); g.fillText(String(n), x + w / 2, y + h + 56);
    }
    function flyer(g, f) {
        const e = 1 - (1 - f.t) ** 2, x = f.x + (f.tx - f.x) * e, y = f.y + (f.ty - f.y) * e - Math.sin(f.t * Math.PI) * 70; g.globalAlpha = f.jar < 0 ? 1 - f.t : 1; g.font = draw.font(14, 700); const w = g.measureText(f.w).width + 12;
        g.fillStyle = f.jar < 0 ? "#efe8d6" : mix(jarColor(f.jar), "#ffffff", 0.55); g.beginPath(); g.roundRect(x - w / 2, y - 11, w, 20, 4); g.fill(); g.strokeStyle = "rgba(80,60,30,.4)"; g.lineWidth = 1; g.stroke(); g.textAlign = "center"; g.fillStyle = "#2b2418"; g.fillText(f.w, x, y + 4); g.globalAlpha = 1;
    }

    // ── lövhə ───────────────────────────────────────────────────────
    const INK = "#3a3022", {L, R, T, B} = BOARD;
    const title = (g, s) => { g.textAlign = "left"; g.fillStyle = INK; g.font = "700 18px Georgia, 'Times New Roman', serif"; g.fillText(s, BOARD.x + 16, BOARD.y + 27); };
    function empty(g, s, sub) { title(g, s); g.textAlign = "center"; g.fillStyle = "#6d6250"; g.font = draw.font(17, 600); g.fillText(sub, BOARD.x + BOARD.w / 2, BOARD.y + 170); }
    function zipfPlot(g, {freq, zipf, selected, color, n}) {
        title(g, "Zipf qrafiki: sözün yeri və tezliyi (loqarifmik oxlar)"); if (!freq.length) return;
        const xm = Math.max(2, Math.ceil(Math.log10(freq.length + 1))), ym = Math.max(1, Math.ceil(Math.log10(freq[0].n + 1) * 2) / 2), X = v => L + v / xm * (R - L), Y = v => B - v / ym * (B - T);
        g.font = draw.font(13, 600); g.lineWidth = 1; for (let k = 0; k <= xm; k++) for (let m = 1; m < 10; m++) { const v = k + Math.log10(m); if (v > xm + 1e-9) break; g.strokeStyle = m === 1 ? "rgba(60,48,34,.28)" : "rgba(60,48,34,.08)"; g.beginPath(); g.moveTo(X(v), T); g.lineTo(X(v), B); g.stroke(); if (m === 1) { g.textAlign = "center"; g.fillStyle = INK; g.fillText(String(10 ** k), X(v), B + 18); } }
        for (const f of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]) { const v = Math.log10(f); if (v > ym) break; g.strokeStyle = "rgba(60,48,34,.14)"; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(R, Y(v)); g.stroke(); g.textAlign = "right"; g.fillStyle = INK; g.fillText(String(f), L - 8, Y(v) + 4); }
        g.textAlign = "right"; g.fillText("sözün yeri", R, B + 36); g.textAlign = "left"; g.fillText("tezlik", L + 6, T + 13);
        if (zipf) { const x2 = Math.min(xm, (Math.log10(zipf.c)) / zipf.alpha); g.strokeStyle = "#b3402b"; g.lineWidth = 2.4; g.setLineDash([9, 5]); g.beginPath(); g.moveTo(X(0), Y(Math.log10(zipf.c))); g.lineTo(X(x2), Y(Math.log10(zipf.c) - zipf.alpha * x2)); g.stroke(); g.setLineDash([]); }
        const step = Math.max(1, Math.floor(freq.length / 700)); g.fillStyle = rgba(color, 0.75); freq.forEach((f, i) => { if (i > 200 && i % step) return; g.beginPath(); g.arc(X(Math.log10(i + 1)), Y(Math.log10(f.n)), i < 8 ? 5 : 3.2, 0, 6.283); g.fill(); });
        const k = freq.findIndex(f => f.w === selected); if (k >= 0) { const x = X(Math.log10(k + 1)), y = Y(Math.log10(freq[k].n)); g.strokeStyle = "#d08a00"; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 9, 0, 6.283); g.stroke(); draw.tag(g, `${freq[k].w}: ${nth(k + 1)} yer, ${freq[k].n} dəfə`.replace("-ci yer", ". yer"), clamp(x + 20, L + 100, R - 110), Math.max(T + 34, y - 24), {bg: "#fff1c9", color: INK, size: 14}); }
        if (zipf) draw.tag(g, `f = ${fmt(zipf.c, 1)} / r^${fmt(zipf.alpha, 2)}   R² = ${fmt(zipf.r2, 2)}`, R - 104, T + 16, {bg: "#f7dfd8", color: "#7c2416", size: 14});
    }
    function radarPlot(g, me, other) {
        title(g, "Üslubun barmaq izi"); const cx = BOARD.x + 300, cy = 256, r = 108, P = (i, v) => { const q = -Math.PI / 2 + i * Math.PI / 3; return [cx + Math.cos(q) * r * v, cy + Math.sin(q) * r * v]; };
        for (const v of [0.25, 0.5, 0.75, 1]) { g.strokeStyle = "rgba(60,48,34,.2)"; g.lineWidth = 1; g.beginPath(); for (let i = 0; i < 7; i++) g.lineTo(...P(i % 6, v)); g.stroke(); }
        g.font = draw.font(14, 700); AXES.forEach((x, i) => { const [px, py] = P(i, 1.12); g.strokeStyle = "rgba(60,48,34,.2)"; g.beginPath(); g.moveTo(cx, cy); g.lineTo(...P(i, 1)); g.stroke(); g.textAlign = i % 3 === 0 ? "center" : i < 3 ? "left" : "right"; g.fillStyle = INK; g.fillText(x.name, px, py + (i === 0 ? -2 : i === 3 ? 12 : 5)); });
        for (const o of [other, me]) { if (!o) continue; const v = radar(o.a); g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(...P(i, Math.max(0.03, v[i]))); g.closePath(); g.fillStyle = rgba(o.color, 0.2); g.fill(); g.strokeStyle = o.color; g.lineWidth = o === me ? 3.2 : 2; if (o !== me) g.setLineDash([7, 5]); g.stroke(); g.setLineDash([]); }
        [me, other].filter(Boolean).forEach((o, i) => { g.fillStyle = o.color; g.fillRect(BOARD.x + 516, BOARD.y + 54 + i * 26, 14, 14); g.textAlign = "left"; g.fillStyle = INK; g.font = draw.font(14, 700); g.fillText(o.name, BOARD.x + 538, BOARD.y + 66 + i * 26); });
    }
    function letterPlot(g, me, other) {
        title(g, "Hərflərin tezliyi, %"); const top = Math.max(0.1, ...me.l.map(v => v.share), ...(other ? other.l.map(v => v.share) : [])) * 1.08, w = (R - L + 30) / 32, x0 = L - 16, Y = v => B - v / top * (B - T);
        g.font = draw.font(13, 600); for (let v = 0; v <= top; v += 0.04) { g.strokeStyle = "rgba(60,48,34,.14)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(R + 14, Y(v)); g.stroke(); g.textAlign = "right"; g.fillStyle = INK; g.fillText(fmt(100 * v, 0), x0 - 6, Y(v) + 4); }
        me.l.forEach((v, i) => { const x = x0 + i * w; g.fillStyle = "aıoueəiöü".includes(v.l) ? me.color : mix(me.color, "#ffffff", 0.5); g.fillRect(x + 2, Y(v.share), w - 4, B - Y(v.share)); if (other) { g.strokeStyle = other.color; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 1, Y(other.l[i].share)); g.lineTo(x + w - 1, Y(other.l[i].share)); g.stroke(); } g.textAlign = "center"; g.fillStyle = INK; g.font = draw.font(15, 700); g.fillText(v.l, x + w / 2, B + 18); });
        g.font = draw.font(13, 600); g.textAlign = "left"; g.fillText(`tünd: saitlər${other ? `, xətt: ${other.name.toLocaleLowerCase("az")}` : ""}`, L - 16, B + 38);
    }
    function deltaPlot(g, name, rows) {
        title(g, `${name}: üslub fərqi (Delta)`); const top = Math.max(...rows.map(r => r.v)) * 1.15; rows.forEach((r, i) => { const y = T + 14 + i * 66, w = r.v / top * (R - L - 90); g.textAlign = "right"; g.fillStyle = INK; g.font = draw.font(16, 800); g.fillText(r.name, L + 40, y + 27); g.fillStyle = "rgba(60,48,34,.08)"; g.fillRect(L + 52, y, R - L - 90, 40); g.fillStyle = r.color; g.beginPath(); g.roundRect(L + 52, y, w, 40, 4); g.fill(); g.textAlign = "left"; g.fillStyle = INK; g.fillText(fmt(r.v, 2), L + 60 + w, y + 26); });
        g.textAlign = "left"; g.font = draw.font(14, 600); g.fillStyle = "#6d6250"; g.fillText("Delta nə qədər kiçikdirsə, köməkçi sözlərin işlənməsi bir o qədər oxşardır.", BOARD.x + 18, B + 28);
    }
    return {base, page, tokenAt, tokenSpot, jar, flyer, empty, zipfPlot, radarPlot, letterPlot, deltaPlot};
}
