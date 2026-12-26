// Dünya tarixi · rəsm: dövrün rəng palitrası, dünya xəritəsi, dövlətlər, hadisə nişanları, Azərbaycan pəncərəsi, dövr lenti.
import {BAKU, INSET, LAND, MAP, SEAS, inInset, proj, projInset} from "./hist_world_geo.js";
import {yearText} from "./hist_world_model.js";

export const TL = {x0: 152, x1: 1180, top: 604, bar: 616, barH: 38};
const TAU = Math.PI * 2, GOLD = "#d4a72c", INK = "#2b2620";
/** Dövrün palitrası: dəniz, quru, sahil xətti, vurğu, lentin fonu. Dövr dəyişəndə rənglər bir-birinə qarışaraq keçir. */
export const PALETTES = {
    ancient: {sea: "#d8cda4", land: "#b9905a", coast: "#7a5a2a", accent: "#a8532a", band: "#4a3a22"},
    classical: {sea: "#cfe0dd", land: "#e9dcbb", coast: "#8a6f4a", accent: "#a83a32", band: "#3f3530"},
    earlymid: {sea: "#c8d9c8", land: "#eadfc4", coast: "#6f7a4a", accent: "#2f7a5b", band: "#2f3a30"},
    highmid: {sea: "#c5d3e7", land: "#f0e3c4", coast: "#6a5a8c", accent: "#6a3f8c", band: "#33304a"},
    earlymodern: {sea: "#bcd6dc", land: "#f1dfb6", coast: "#8a5a2a", accent: "#b0672a", band: "#43342a"},
    industrial: {sea: "#c3ccd4", land: "#ddd7ca", coast: "#555f6b", accent: "#4f5d6e", band: "#353b43"},
    wars: {sea: "#b4bdc1", land: "#d0c9b6", coast: "#4a4a44", accent: "#7a2f2a", band: "#343230"},
    modern: {sea: "#b9dcf2", land: "#e9f0e2", coast: "#3f78b5", accent: "#2f55a8", band: "#24344e"},
};
export const REGION_COLOR = {az: GOLD, me: "#2f7a5b", eu: "#3f6fb5", af: "#b0672a", as: "#b5483a", am: "#6a3f8c"};

export function wrap(g, text, w) {
    const out = []; let line = "";
    for (const word of text.split(" ")) { const t = line ? `${line} ${word}` : word; if (g.measureText(t).width > w && line) { out.push(line); line = word; } else line = t; }
    if (line) out.push(line);
    return out;
}

export function createScene(kit, M) {
    const {draw, fx} = kit, KX = MAP.w / 360, KY = MAP.h / (MAP.top - MAP.bottom), IX = INSET.w / (INSET.lon[1] - INSET.lon[0]), IY = INSET.h / (INSET.lat[1] - INSET.lat[0]);
    const mixPal = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, fx.mix(a[k], b[k], t)]));
    const ring = (g, pts, p) => { g.beginPath(); pts.forEach((q, i) => { const [x, y] = p(q); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); };
    function ground(g, pal, p, lw) {
        g.fillStyle = pal.land; g.strokeStyle = pal.coast; g.lineWidth = lw; g.lineJoin = "round";
        for (const poly of LAND) { ring(g, poly, p); g.fill(); g.stroke(); }
        g.fillStyle = pal.sea; for (const poly of SEAS) { ring(g, poly, p); g.fill(); g.stroke(); }
    }
    function star(g, x, y, r, color) {
        g.fillStyle = color; g.strokeStyle = "#fffdf4"; g.lineWidth = 1.6; g.beginPath();
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * TAU) / 10, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
        g.closePath(); g.fill(); g.stroke();
    }
    function label(g, text, x, y, size, color = INK) {
        g.font = draw.font(size, 700); g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
        g.strokeStyle = "rgba(255,253,244,.9)"; g.lineWidth = 4; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y); g.textBaseline = "alphabetic";
    }
    /** Dövlət: yarımşəffaf dairə; a — görünmə dərəcəsi. */
    function blob(g, q, p, kx, ky, strong) {
        const [x, y] = p(q.p.at), home = q.p.region === M.home;
        g.beginPath(); g.ellipse(x, y, q.p.size[0] * kx, q.p.size[1] * ky, 0, 0, TAU);
        g.fillStyle = fx.rgba(q.p.color, (home ? 0.42 : 0.3) * q.a); g.fill();
        g.strokeStyle = fx.rgba(home ? "#8a6a12" : q.p.color, (strong ? 1 : 0.75) * q.a); g.lineWidth = strong ? 3 : home ? 2.2 : 1.4; g.stroke();
    }

    /** Xəritə və üstündəkilər. Qaytarır: basıla bilən nişanlar və dairələr. */
    function world(g, v) {
        const {pal, year, K, sel, hover, t, calm} = v, pins = [], blobs = [];
        g.fillStyle = pal.sea; g.fillRect(0, 0, 1200, TL.top);
        g.strokeStyle = fx.rgba(pal.coast, 0.16); g.lineWidth = 1;
        for (let lon = -150; lon <= 150; lon += 30) { const [x] = proj([lon, 0]); g.beginPath(); g.moveTo(x, MAP.y); g.lineTo(x, MAP.y + MAP.h); g.stroke(); }
        for (let lat = -30; lat <= 60; lat += 30) { const [, y] = proj([0, lat]); g.beginPath(); g.moveTo(0, y); g.lineTo(1200, y); g.stroke(); }
        ground(g, pal, proj, 1.2);
        const list = M.powersAt(year).sort((a, b) => b.p.size[0] * b.p.size[1] - a.p.size[0] * a.p.size[1]);
        for (const q of list) { blob(g, q, proj, KX, KY, sel?.kind === "power" && sel.id === q.p.id); const [x, y] = proj(q.p.at); blobs.push({p: q.p, x, y, rx: q.p.size[0] * KX, ry: q.p.size[1] * KY}); }
        // Adlar: hadisə yazıları, lövhələr, Azərbaycan pəncərəsi və bir-biri ilə üst-üstə düşməsin
        const near = M.eventsNear(year, 8), shown = near.filter(e => !inInset(e.at)); if (sel?.kind === "event" && !inInset(sel.e.at) && !shown.includes(sel.e)) shown.push(sel.e);
        const taken = [[INSET.x, INSET.y, INSET.x + INSET.w, INSET.y + INSET.h], [14, 14, 330 * K, 112 * K], [1030, 14, 1190, 124]], free = b => taken.every(t => b[2] < t[0] || b[0] > t[2] || b[3] < t[1] || b[1] > t[3]);
        if (sel) taken.push(K > 1 ? [14, 150, 1186, 204] : [336, 14, 1020, 150]);
        const tags = []; for (const e of [...shown].sort((a, b) => (sel?.e === b || hover === b) - (sel?.e === a || hover === a))) {
            const on = (sel?.kind === "event" && sel.e === e) || hover === e, text = `${yearText(e.year)}: ${e.name}`, size = 13 * K, [x, y] = proj(e.at), cx = clampX(g, text, x, size), cy = y + 6 * Math.sqrt(K) + size, half = g.measureText(text).width / 2 + 10;
            const box = [cx - half, cy - size, cx + half, cy + size]; if (on || (tags.length < (K > 1 ? 1 : 3) && free(box))) { tags.push({e, text, cx, cy, size}); taken.push(box); }
        }
        for (const q of list.filter(o => o.a > 0.45 && o.p.size[0] * KX >= 13 && o.p.region !== M.home)) {
            const [x, y] = proj(q.p.at), size = 12.5 * Math.sqrt(K); g.font = draw.font(size, 700); const half = g.measureText(q.p.name).width / 2 + 3, box = [x - half, y - size * 0.6, x + half, y + size * 0.6];
            if (free(box)) { taken.push(box); label(g, q.p.name, x, y, size, fx.rgba(INK, Math.min(1, q.a + 0.2))); }
        }
        // Azərbaycan: xəritədəki yeri və böyüdülmüş pəncərəyə aparan xətt
        const [bx, by] = proj(BAKU), homeNear = near.some(e => e.region === M.home);
        const [ax, ay] = proj([INSET.lon[0], INSET.lat[1]]), aw = (INSET.lon[1] - INSET.lon[0]) * KX, ah = (INSET.lat[1] - INSET.lat[0]) * KY;
        g.strokeStyle = GOLD; g.lineWidth = 2; g.strokeRect(ax, ay, aw, ah);
        g.setLineDash([5, 5]); g.lineWidth = 1.4; g.beginPath(); g.moveTo(ax, ay + ah); g.lineTo(INSET.x + INSET.w, INSET.y); g.stroke(); g.setLineDash([]);
        if (homeNear && !calm) { const k = (t * 0.6) % 1; g.strokeStyle = fx.rgba(GOLD, 0.9 * (1 - k)); g.lineWidth = 2.5; g.beginPath(); g.arc(bx, by, 9 + 22 * k, 0, TAU); g.stroke(); }
        star(g, bx, by, 8 * Math.sqrt(K), GOLD);
        // hadisə nişanları (Azərbaycan hadisələri pəncərədə çəkilir)
        shown.forEach(e => {
            const [x, y] = proj(e.at), on = sel?.kind === "event" && sel.e === e, r = (on ? 8 : 6) * Math.sqrt(K);
            if (on && !calm) { const k = (t * 0.7) % 1; g.strokeStyle = fx.rgba(REGION_COLOR[e.region], 0.8 * (1 - k)); g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r + 4 + 14 * k, 0, TAU); g.stroke(); }
            g.fillStyle = REGION_COLOR[e.region]; g.strokeStyle = "#fffdf4"; g.lineWidth = on ? 3 : 2; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke();
            pins.push({e, x, y});
        });
        for (const q of tags) draw.tag(g, q.text, q.cx, q.cy, {size: q.size, bg: "rgba(255,253,244,.95)", color: INK, border: REGION_COLOR[q.e.region]});
        inset(g, v, list, near, pins, blobs);
        return {pins, blobs};
    }
    function clampX(g, text, x, size) { g.font = draw.font(size, 700); const half = g.measureText(text).width / 2 + 10; return fx.clamp(x, half + 4, 1196 - half); }

    function inset(g, v, list, near, pins, blobs) {
        const {pal, K, sel, hover, t, calm} = v, {x, y, w, h} = INSET;
        g.save(); g.fillStyle = "rgba(40,30,10,.28)"; draw.roundRect(g, x + 3, y + 5, w, h, 10); g.fill();
        draw.roundRect(g, x, y, w, h, 10); g.clip(); g.fillStyle = pal.sea; g.fillRect(x, y, w, h);
        ground(g, pal, projInset, 1.6);
        for (const q of list) {
            const [px, py] = projInset(q.p.at), rx = q.p.size[0] * IX, ry = q.p.size[1] * IY;
            if (px + rx < x || px - rx > x + w || py + ry < y || py - ry > y + h) continue;
            blob(g, q, projInset, IX, IY, sel?.kind === "power" && sel.id === q.p.id);
            if (q.p.region === M.home) blobs.unshift({p: q.p, x: px, y: py, rx, ry, inset: true});
        }
        for (const q of list) if (q.p.region === M.home && q.a > 0.3 && inInset(q.p.at)) { const [px, py] = projInset(q.p.at); label(g, q.p.name, fx.clamp(px, x + 70, x + w - 70), fx.clamp(py - q.p.size[1] * IY * 0.55, y + 44, y + h - 14), 12.5 * Math.sqrt(K), "#5a4208"); }
        const [bx, by] = projInset(BAKU); star(g, bx, by, 6.5, GOLD);
        const local = near.filter(e => inInset(e.at)); if (sel?.kind === "event" && inInset(sel.e.at) && !local.includes(sel.e)) local.push(sel.e);
        local.forEach(e => {
            const [px, py] = projInset(e.at), on = sel?.kind === "event" && sel.e === e, r = (on ? 8 : 6.5) * Math.sqrt(K);
            if (on && !calm) { const k = (t * 0.7) % 1; g.strokeStyle = fx.rgba(GOLD, 0.9 * (1 - k)); g.lineWidth = 2.5; g.beginPath(); g.arc(px, py, r + 4 + 12 * k, 0, TAU); g.stroke(); }
            g.fillStyle = REGION_COLOR[e.region]; g.strokeStyle = on ? INK : "#fffdf4"; g.lineWidth = on ? 2.6 : 2; g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill(); g.stroke();
            pins.unshift({e, x: px, y: py});
            if (K === 1 && (on || hover === e)) draw.tag(g, `${yearText(e.year)}: ${e.name}`.slice(0, 34), fx.clamp(px, x + 110, x + w - 110), fx.clamp(py + r + 13, y + 48, y + h - 14), {size: 12 * Math.sqrt(K), bg: "rgba(255,253,244,.96)", color: INK, border: GOLD});
        });
        g.restore();
        g.strokeStyle = GOLD; g.lineWidth = 2.5; draw.roundRect(g, x, y, w, h, 10); g.stroke();
        g.fillStyle = "rgba(255,250,232,.94)"; draw.roundRect(g, x + 8, y + 8, K > 1 ? 172 : 236, K > 1 ? 30 : 24, 6); g.fill();
        g.fillStyle = "#5a4208"; g.font = draw.font(K > 1 ? 18 : 13, 700); g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(K > 1 ? "Azərbaycan" : "Azərbaycan və ətrafı (böyüdülüb)", x + 16, y + (K > 1 ? 24 : 20.5)); g.textBaseline = "alphabetic";
    }

    const hole = (g, x, y, w, h) => { const keep = g.fillStyle; g.fillStyle = "#fffdf4"; g.fillRect(x, y, w, h); g.fillStyle = keep; };
    /** Dövrün kiçik rəmzi (yuxarı sağ künc): hər dövrdə başqa şəkil. */
    const SIGN = {
        ancient(g) { g.beginPath(); g.moveTo(-52, 30); g.lineTo(-6, -30); g.lineTo(40, 30); g.closePath(); g.fill(); g.beginPath(); g.moveTo(18, 30); g.lineTo(44, -4); g.lineTo(70, 30); g.closePath(); g.fill(); g.beginPath(); g.arc(-48, -22, 11, 0, TAU); g.fill(); },
        classical(g) { g.beginPath(); g.moveTo(-56, -14); g.lineTo(0, -38); g.lineTo(56, -14); g.closePath(); g.fill(); g.fillRect(-56, -10, 112, 7); for (let i = 0; i < 5; i++) g.fillRect(-50 + i * 23, 0, 9, 26); g.fillRect(-60, 28, 120, 7); },
        earlymid(g) { g.beginPath(); g.arc(0, 2, 30, Math.PI, 0); g.fill(); g.fillRect(-36, 2, 72, 30); g.fillRect(-56, -22, 9, 54); g.fillRect(47, -22, 9, 54); g.beginPath(); g.arc(0, -36, 6, 0, TAU); g.fill(); hole(g, -9, 12, 18, 20); },
        highmid(g) { g.fillRect(-48, -8, 96, 40); for (let i = 0; i < 5; i++) g.fillRect(-48 + i * 21.5, -20, 11, 12); g.fillRect(-14, -40, 28, 32); for (let i = 0; i < 2; i++) g.fillRect(-14 + i * 18, -50, 10, 10); hole(g, -9, 8, 18, 24); },
        earlymodern(g) { g.beginPath(); g.moveTo(-54, 12); g.quadraticCurveTo(0, 46, 54, 12); g.lineTo(40, 30); g.lineTo(-40, 30); g.closePath(); g.fill(); g.fillRect(-3, -44, 6, 56); g.beginPath(); g.moveTo(6, -40); g.quadraticCurveTo(44, -18, 6, 6); g.closePath(); g.fill(); g.beginPath(); g.moveTo(-8, -32); g.quadraticCurveTo(-36, -14, -8, 6); g.closePath(); g.fill(); },
        industrial(g) { g.fillRect(-56, 2, 112, 30); g.fillRect(-48, -38, 16, 40); g.fillRect(-20, -22, 14, 24); g.beginPath(); g.moveTo(0, 2); g.lineTo(18, -14); g.lineTo(18, 2); g.lineTo(36, -14); g.lineTo(36, 2); g.lineTo(56, -14); g.lineTo(56, 2); g.closePath(); g.fill(); g.beginPath(); g.arc(-36, -46, 8, 0, TAU); g.arc(-22, -52, 6, 0, TAU); g.fill(); },
        wars(g) { g.beginPath(); g.arc(0, 0, 34, 0, TAU); g.lineWidth = 5; g.stroke(); g.beginPath(); g.ellipse(0, 0, 14, 34, 0, 0, TAU); g.moveTo(-34, 0); g.lineTo(34, 0); g.moveTo(-28, -18); g.lineTo(28, -18); g.moveTo(-28, 18); g.lineTo(28, 18); g.lineWidth = 3; g.stroke(); },
        modern(g) { g.beginPath(); g.moveTo(0, -46); g.quadraticCurveTo(20, -14, 14, 18); g.lineTo(-14, 18); g.quadraticCurveTo(-20, -14, 0, -46); g.fill(); g.beginPath(); g.moveTo(-14, 4); g.lineTo(-32, 28); g.lineTo(-14, 20); g.closePath(); g.moveTo(14, 4); g.lineTo(32, 28); g.lineTo(14, 20); g.closePath(); g.fill(); hole(g, -6, -18, 12, 12); g.fillRect(-7, 22, 14, 12); },
    };
    function sign(g, era, pal, K, alpha) {
        const s = K > 1 ? 0.9 : 1, w = 148 * s, h = 104 * s, x = 1186 - w, y = 14;
        g.save(); g.globalAlpha = alpha; g.fillStyle = "rgba(255,253,244,.92)"; draw.roundRect(g, x, y, w, h, 12); g.fill(); g.strokeStyle = pal.accent; g.lineWidth = 2; g.stroke();
        g.beginPath(); draw.roundRect(g, x, y, w, h, 12); g.clip(); g.translate(x + w / 2, y + h / 2 + 4); g.scale(s, s); g.fillStyle = g.strokeStyle = pal.accent; SIGN[era.id](g); g.restore();
    }
    /** İl və dövr lövhəsi (yuxarı sol). */
    function plate(g, year, era, pal, K) {
        const s = K > 1 ? 1.42 : 1, w = 306 * s, h = 92 * s, x = 14, y = 14;
        g.fillStyle = "rgba(40,30,10,.25)"; draw.roundRect(g, x + 3, y + 5, w, h, 12); g.fill(); g.fillStyle = "rgba(255,253,244,.96)"; draw.roundRect(g, x, y, w, h, 12); g.fill();
        g.fillStyle = pal.accent; draw.roundRect(g, x, y, 8 * s, h, 4); g.fill();
        g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = INK; g.font = draw.font(34 * s, 800); g.fillText(yearText(year), x + 22 * s, y + 40 * s);
        g.fillStyle = pal.accent; g.font = draw.font(17 * s, 800); g.fillText(era.name, x + 22 * s, y + 63 * s);
        g.fillStyle = "#5b5146"; g.font = draw.font(13 * s, 600); g.fillText(era.years, x + 22 * s, y + 82 * s);
    }
    /** Dövr dəyişəndə ortada qısa müddət görünən başlıq. k: 0…1. */
    function banner(g, era, pal, k) {
        if (k <= 0) return; const a = Math.sin(Math.min(1, k) * Math.PI) ** 0.6, y = 250 - (1 - k) * 18;
        g.save(); g.globalAlpha = a; g.fillStyle = fx.rgba(pal.band, 0.86); draw.roundRect(g, 300, y - 58, 600, 116, 18); g.fill(); g.strokeStyle = GOLD; g.lineWidth = 2; g.stroke();
        g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff8e6"; g.font = draw.font(40, 800); g.fillText(era.name, 600, y - 12); g.fillStyle = "#ecd9a6"; g.font = draw.font(20, 600); g.fillText(era.years, 600, y + 30); g.restore(); g.textBaseline = "alphabetic";
    }
    /** Seçilmiş hadisə və ya dövlət: yuxarı ortada başlıq, geniş ekranda mətni ilə. */
    function caption(g, sel, K) {
        if (!sel) return 0;
        const e = sel.e, head = sel.kind === "event" ? `${yearText(e.year)} · ${e.name}` : `${sel.p.name} · ${M.spanText(sel.p)}`, body = sel.kind === "event" ? `${e.text}.` : `Bölgə: ${M.regionName[sel.p.region]}. Ətraflı oxumaq üçün mənbəni açın.`;
        const x = K > 1 ? 14 : 336, w = K > 1 ? 1172 : 684, size = K > 1 ? 24 : 15;
        g.font = draw.font(size, 500); const lines = K > 1 ? [] : wrap(g, body, w - 32).slice(0, 4), top = K > 1 ? 150 : 14, h = (K > 1 ? 50 : 40) + lines.length * 21 + (lines.length ? 8 : 0);
        g.fillStyle = "rgba(40,30,10,.22)"; draw.roundRect(g, x + 3, top + 5, w, h, 12); g.fill(); g.fillStyle = "rgba(255,253,244,.97)"; draw.roundRect(g, x, top, w, h, 12); g.fill();
        g.strokeStyle = sel.kind === "event" ? REGION_COLOR[e.region] : sel.p.color; g.lineWidth = 2; g.stroke();
        g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = INK; g.font = draw.font(K > 1 ? 24 : 17, 800); let title = head; while (g.measureText(title).width > w - 32 && title.length > 8) title = `${title.slice(0, -2).trimEnd()}…`; g.fillText(title, x + 16, top + (K > 1 ? 33 : 27));
        g.fillStyle = "#3d362e"; g.font = draw.font(size, 500); lines.forEach((line, i) => g.fillText(line, x + 16, top + 50 + i * 21));
        return h;
    }
    /** Dövr lenti: səkkiz dövr, hadisə nişanları, il göstəricisi, oxutma düyməsi. */
    function band(g, v) {
        const {year, pal, K, playing} = v, N = M.eras.length, seg = (TL.x1 - TL.x0) / N, cur = M.eraIndex(year), X = y => TL.x0 + (TL.x1 - TL.x0) * M.posOf(y);
        g.fillStyle = pal.band; g.fillRect(0, TL.top, 1200, 720 - TL.top); g.fillStyle = GOLD; g.fillRect(0, TL.top, 1200, 2);
        M.eras.forEach((e, i) => {
            const x = TL.x0 + i * seg, on = i === cur, c = PALETTES[e.id];
            g.fillStyle = on ? c.accent : fx.mix(c.accent, pal.band, 0.55); draw.roundRect(g, x + 2, TL.bar, seg - 4, TL.barH, 7); g.fill();
            if (on) { g.strokeStyle = "#fff3cf"; g.lineWidth = 2.5; g.stroke(); }
            g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = on ? "#fffaf0" : "rgba(255,248,230,.78)";
            if (K > 1) { g.font = draw.font(24, 800); g.fillText(String(i + 1), x + seg / 2, TL.bar + TL.barH / 2 + 1); }
            else { let z = 13; g.font = draw.font(z, 800); while (z > 9 && g.measureText(e.short).width > seg - 14) g.font = draw.font(z -= 0.5, 800); g.fillText(e.short, x + seg / 2, TL.bar + TL.barH / 2 + 1); g.font = draw.font(11, 600); g.fillStyle = on ? "#f6e6bd" : "rgba(246,230,189,.6)"; g.fillText(e.years, x + seg / 2, 706); }
        });
        g.textBaseline = "alphabetic";
        for (const e of M.events) { const x = X(e.year), home = e.region === M.home, y = home ? 668 : 682; g.fillStyle = home ? GOLD : "rgba(255,248,230,.55)"; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 4, y); g.lineTo(x, y + 5); g.lineTo(x - 4, y); g.fill(); }
        if (K === 1) { g.font = draw.font(11, 700); g.textAlign = "right"; g.fillStyle = GOLD; g.fillText("Azərbaycan", TL.x0 - 8, 672); g.fillStyle = "rgba(255,248,230,.7)"; g.fillText("dünya", TL.x0 - 8, 686); }
        const kx = X(year); g.strokeStyle = "#fff3cf"; g.lineWidth = 3; g.beginPath(); g.moveTo(kx, TL.bar - 6); g.lineTo(kx, 692); g.stroke();
        g.fillStyle = "#fff3cf"; g.strokeStyle = pal.accent; g.lineWidth = 3; g.beginPath(); g.arc(kx, TL.bar - 4, 9 * Math.sqrt(K), 0, TAU); g.fill(); g.stroke();
        g.fillStyle = GOLD; g.beginPath(); g.arc(46, 660, 26, 0, TAU); g.fill(); g.strokeStyle = "#fff3cf"; g.lineWidth = 2; g.stroke(); g.fillStyle = pal.band; g.beginPath();
        if (playing) { g.rect(36, 648, 7, 24); g.rect(49, 648, 7, 24); } else { g.moveTo(39, 646); g.lineTo(39, 674); g.lineTo(61, 660); } g.fill();
    }
    return {world, sign, plate, banner, caption, band, mixPal};
}
