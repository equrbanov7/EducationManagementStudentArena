// Qlobus və dünya — rəsm: kartoqrafın otağı, pirinc halqalı qlobus, düz xəritələr (Merkator, düzbucaqlı, Molveyde).
import {BIOMES, DATELINE, LAND, RANGES, RIVERS, WATER} from "./geo_globe_data.js";
import {MERC_MAX, PROJ, basis, capRing, clipDisc, dot, geo, moveRing, ringGeo, ringOf, smooth, unwrap, vec} from "./geo_globe_model.js";

export const GLOBE = {x: 392, y: 372, r: 252}, CARD = {x: 768, y: 66, w: 416, h: 640};
export const INK = "#2a2530", RED = "#c23b2b", BLUE = "#1c5aa8", GOLD = "#b98328", GREEN = "#1f7a55", PAPER = "#f7f0e0", MUTED = "#6a5f58";
const TAU = Math.PI * 2;
const land = LAND.map(l => ({id: l.id, flat: smooth(unwrap(l.pts)), ring: ringOf(smooth(unwrap(l.pts)))}));
const water = WATER.map(p => ({flat: smooth(p), ring: ringOf(smooth(p))})), biomes = BIOMES.map(([c, a, p]) => ({c, a, flat: smooth(p), ring: ringOf(smooth(p, 4))}));
const line = (pts, n = 6) => { const out = []; for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < n; j++) out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * j / n, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * j / n]); out.push(pts.at(-1)); return out; };
const vecs = pts => pts.map(([lon, lat]) => vec(lat, lon));
const rivers = RIVERS.map(p => line(p, 3)), riverV = rivers.map(vecs), ranges = RANGES.map(p => line(p, 5)), rangeV = ranges.map(vecs), dateFlat = line(DATELINE, 10), dateV = vecs(dateFlat);
const par = lat => vecs(Array.from({length: 73}, (_, i) => [i * 5, lat])), mer = lon => vecs(Array.from({length: 35}, (_, i) => [lon, -85 + i * 5]));
const GRID = [...[-60, -30, 30, 60].map(par), ...Array.from({length: 11}, (_, i) => mer(-150 + i * 30)).filter((_, i) => i !== 5)], EQ = par(0), PM = mer(0), SPECIAL = [23.44, -23.44, 66.56, -66.56].map(par);
export const shapeOf = id => land.find(l => l.id === id).ring;
export const LABELS = [["Sakit okean", 5, -150, 1], ["Atlantik okeanı", 28, -42, 1], ["Hind okeanı", -22, 78, 1], ["Şimal Buzlu okeanı", 83, 0, 1], ["Cənub okeanı", -61, 80, 1], ["Avropa", 51, 22, 0], ["Asiya", 47, 95, 0], ["Afrika", 9, 19, 0], ["Şimali Amerika", 47, -102, 0], ["Cənubi Amerika", -12, -56, 0], ["Avstraliya", -24, 134, 0], ["Antarktida", -82, 60, 0], ["Qrenlandiya", 73, -41, 0], ["Xəzər dənizi", 40, 51.5, 1]];

export function createDraw(kit) {
    const {draw} = kit, font = draw.font;
    const T = (g, s, x, y, size = 14, color = INK, align = "left", weight = 600) => { g.font = font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); return g.measureText(s).width; };
    function wrapText(g, s, x, y, w, size = 14, color = INK, lh = size * 1.38, weight = 550) { g.font = font(size, weight); g.fillStyle = color; g.textAlign = "left"; let row = ""; for (const word of String(s).split(" ")) { const t = row ? row + " " + word : word; if (g.measureText(t).width > w && row) { g.fillText(row, x, y); y += lh; row = word; } else row = t; } if (row) { g.fillText(row, x, y); y += lh; } return y; }
    const sheet = (W, H) => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
    function paper(g, x, y, w, h, r = 10) { g.fillStyle = "rgba(6,12,16,.35)"; draw.roundRect(g, x + 3, y + 6, w, h, r); g.fill(); const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, "#fcf7ea"); q.addColorStop(1, "#f0e5ce"); g.fillStyle = q; draw.roundRect(g, x, y, w, h, r); g.fill(); g.strokeStyle = "rgba(120,92,50,.45)"; g.lineWidth = 1; g.stroke(); }

    // ── otaq (bir dəfə çəkilir) ──────────────────────────────────────
    const cache = {};
    function room(W, H, stand) {
        const key = "room" + stand; if (cache[key]) return cache[key];
        const c = cache[key] = sheet(W * 2, H * 2), g = c.getContext("2d"); g.scale(2, 2);
        let q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, "#20363c"); q.addColorStop(1, "#142329"); g.fillStyle = q; g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(255,255,255,.025)"; g.lineWidth = 14; for (let x = 20; x < W; x += 56) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
        q = g.createRadialGradient(250, 120, 20, 250, 120, 640); q.addColorStop(0, "rgba(255,214,150,.38)"); q.addColorStop(0.5, "rgba(255,190,110,.12)"); q.addColorStop(1, "rgba(255,180,90,0)"); g.fillStyle = q; g.fillRect(0, 0, W, H);
        if (!stand) return c;
        const Y = 650; q = g.createLinearGradient(0, Y, 0, H); q.addColorStop(0, "#8a5a35"); q.addColorStop(0.1, "#6d4326"); q.addColorStop(1, "#3c2415"); g.fillStyle = q; g.fillRect(0, Y, W, H - Y);
        g.strokeStyle = "rgba(40,20,8,.35)"; g.lineWidth = 1; for (let i = 0; i < 9; i++) { g.beginPath(); for (let x = 0; x <= W; x += 20) g.lineTo(x, Y + 8 + i * 8 + 2.5 * Math.sin(x * 0.008 + i * 1.7)); g.stroke(); }
        g.fillStyle = "rgba(255,220,170,.35)"; g.fillRect(0, Y, W, 1.5);
        const {x, y, r} = GLOBE; draw.shadow(g, x + 26, 694, 430, 0.6);
        const brass = (x0, x1) => { const b = g.createLinearGradient(x0, 0, x1, 0); b.addColorStop(0, "#5f3f12"); b.addColorStop(0.3, "#e7c06b"); b.addColorStop(0.45, "#fff0b8"); b.addColorStop(0.62, "#b98328"); b.addColorStop(1, "#5a3a10"); return b; };
        g.fillStyle = brass(x - 120, x + 120); g.beginPath(); g.ellipse(x, 690, 118, 15, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(x - 82, 686); g.quadraticCurveTo(x - 16, 676, x - 15, 640); g.lineTo(x + 15, 640); g.quadraticCurveTo(x + 16, 676, x + 82, 686); g.closePath(); g.fill();
        g.lineWidth = 17; g.strokeStyle = "#6b4614"; g.beginPath(); g.arc(x, y, r + 15, 0, TAU); g.stroke();
        q = g.createLinearGradient(x - r, y - r, x + r, y + r); q.addColorStop(0, "#fff0bd"); q.addColorStop(0.35, "#d9ac52"); q.addColorStop(0.7, "#94651d"); q.addColorStop(1, "#d8ae5a"); g.lineWidth = 13; g.strokeStyle = q; g.stroke();
        g.strokeStyle = "rgba(60,36,8,.75)"; for (let a = 0; a < 360; a += 5) { const k = a * Math.PI / 180, s = a % 30 === 0 ? 11 : 6; g.lineWidth = a % 30 === 0 ? 1.8 : 1; g.beginPath(); g.moveTo(x + Math.cos(k) * (r + 9), y + Math.sin(k) * (r + 9)); g.lineTo(x + Math.cos(k) * (r + 9 + s), y + Math.sin(k) * (r + 9 + s)); g.stroke(); }
        return c;
    }

    // ── qlobus ───────────────────────────────────────────────────────
    let G = null;   // cari kadr: {x, y, r (diskin radiusu), s (kürənin radiusu), B}
    const at = v => { const z = dot(v, G.B.c); return {x: G.x + dot(v, G.B.e) * G.s, y: G.y - dot(v, G.B.n) * G.s, z}; };
    const place = (lat, lon) => { const p = at(vec(lat, lon)); p.on = p.z > 0.02 && Math.hypot(p.x - G.x, p.y - G.y) <= G.r + 1; return p; };
    function trace(g, ring) { for (const path of clipDisc(ring, G.B)) { path.forEach(([x, y], i) => (i ? g.lineTo(G.x + x * G.s, G.y - y * G.s) : g.moveTo(G.x + x * G.s, G.y - y * G.s))); g.closePath(); } }
    function polyline(g, V) { g.beginPath(); let on = false; for (const v of V) { const p = at(v); if (p.z < 0) { on = false; continue; } if (on) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); on = true; } g.stroke(); }
    function globe(g, o) {
        G = {x: o.x, y: o.y, r: o.r, s: o.r * (o.zoom || 1), B: basis(o.lat, o.lon)};
        const {x, y, r, s} = G; g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip();
        let q = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r * 1.05); q.addColorStop(0, "#a9dcd9"); q.addColorStop(0.55, "#5ea9b4"); q.addColorStop(1, "#2f7489"); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
        g.lineJoin = "round"; g.beginPath(); for (const l of land) trace(g, l.ring); g.strokeStyle = "rgba(225,248,240,.22)"; g.lineWidth = 11; g.stroke(); g.lineWidth = 5; g.stroke();
        g.fillStyle = "#cfd09a"; g.fill(); g.strokeStyle = "rgba(74,62,34,.85)"; g.lineWidth = 1.3; g.stroke();
        g.save(); g.clip(); for (const b of biomes) { g.beginPath(); trace(g, b.ring); g.fillStyle = b.c; g.strokeStyle = b.c; g.globalAlpha = b.a * 0.3; g.lineWidth = 14; g.stroke(); g.lineWidth = 6; g.stroke(); g.globalAlpha = b.a; g.fill(); } g.globalAlpha = 1; g.restore();
        g.beginPath(); trace(g, land.find(l => l.id === "antarctica").ring); g.fillStyle = "#f1f4f2"; g.fill();
        g.beginPath(); for (const w of water) trace(g, w.ring); g.fillStyle = "#62abb6"; g.fill(); g.lineWidth = 1; g.strokeStyle = "rgba(60,70,60,.7)"; g.stroke();
        g.strokeStyle = "rgba(62,133,158,.85)"; g.lineWidth = 1.1; riverV.forEach(v => polyline(g, v));
        g.lineWidth = 1.3; for (const v of rangeV) for (const m of v) { const p = at(m); if (p.z < 0.15) continue; const k = 5 * Math.sqrt(o.zoom || 1) * (r / 252); g.strokeStyle = "rgba(92,62,36,.85)"; g.beginPath(); g.moveTo(p.x - k, p.y + k * 0.7); g.lineTo(p.x, p.y - k * 0.7); g.lineTo(p.x + k, p.y + k * 0.7); g.stroke(); }
        if (o.grid !== false) {
            g.strokeStyle = "rgba(40,54,66,.28)"; g.lineWidth = 0.9; GRID.forEach(v => polyline(g, v)); g.strokeStyle = "rgba(150,92,20,.6)"; g.setLineDash([6, 5]); SPECIAL.forEach(v => polyline(g, v)); g.setLineDash([]);
            g.strokeStyle = "rgba(168,46,34,.85)"; g.lineWidth = 1.7; polyline(g, EQ); g.strokeStyle = "rgba(28,72,140,.8)"; polyline(g, PM); g.setLineDash([7, 4, 2, 4]); polyline(g, dateV); g.setLineDash([]);
        }
        if (o.sun) { const anti = {lat: -o.sun.lat, lon: o.sun.lon + 180}; [[90, 0.26], [84, 0.2], [78, 0.2], [72, 0.2]].forEach(([k, a]) => { g.beginPath(); trace(g, capRing(anti, k * Math.PI / 180, 96)); g.fillStyle = `rgba(8,16,48,${a})`; g.fill(); }); }
        o.inside?.(g);
        q = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.3, x, y, r); q.addColorStop(0, "rgba(255,250,225,.16)"); q.addColorStop(0.65, "rgba(10,30,50,0)"); q.addColorStop(1, "rgba(6,18,34,.55)"); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
        g.save(); g.translate(x - r * 0.42, y - r * 0.55); g.rotate(-0.65); q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, "rgba(255,255,255,.3)"); q.addColorStop(1, "rgba(255,255,255,0)"); g.scale(r * 0.34, r * 0.15); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.restore();
        g.restore(); g.strokeStyle = "rgba(20,34,40,.8)"; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); return s;
    }
    function halo(g, s, x, y, size, color, align = "center", weight = 650, back = "rgba(250,246,232,.85)") { g.font = font(size, weight); g.textAlign = align; g.lineWidth = 3.5; g.lineJoin = "round"; g.strokeStyle = back; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y); }
    /** Dərəcə yazıları və adlar; üst-üstə düşən yazı buraxılmır. */
    function labels(g, {names, lat, lon, avoid = []}) {
        const used = avoid.slice(), put = (s, p, size, color) => { if (!p.on || p.z < 0.25 || Math.hypot(p.x - G.x, p.y - G.y) > G.r - 26) return; g.font = font(size, 650); const w = g.measureText(s).width + 8, b = {x: p.x - w / 2, y: p.y - size, w, h: size + 8}; if (Math.abs(b.x - G.x) > G.r || Math.hypot(Math.max(Math.abs(b.x - G.x), Math.abs(b.x + w - G.x)), p.y - G.y) > G.r - 4 || used.some(u => b.x < u.x + u.w && b.x + b.w > u.x && b.y < u.y + u.h && b.y + b.h > u.y)) return; used.push(b); halo(g, s, p.x, p.y, size, color); };
        const m = Math.round(lon / 30) * 30; for (const a of [-60, -30, 30, 60]) put(`${Math.abs(a)}°`, place(a, m), 13, "#5b3f1c"); for (let k = -2; k <= 2; k++) { const l = ((m + k * 30 + 540) % 360) - 180; put(`${Math.abs(l)}°`, place(0, l), 13, "#8d271c"); }
        if (names) for (const [s, a, b, sea] of LABELS) put(s, place(a, b), sea ? 14 : 15, sea ? "#124c62" : "#3a2b16");
    }
    function pin(g, p, color, text, big = 1) {
        if (!p.on) return; g.fillStyle = "rgba(10,14,20,.35)"; g.beginPath(); g.ellipse(p.x + 5, p.y + 2, 9 * big, 4 * big, 0, 0, TAU); g.fill();
        g.strokeStyle = "#f3f0e8"; g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + 4, p.y - 20 * big); g.stroke(); const q = g.createRadialGradient(p.x + 1, p.y - 27 * big, 1, p.x + 4, p.y - 24 * big, 10 * big); q.addColorStop(0, "#fff"); q.addColorStop(0.3, color); q.addColorStop(1, color); g.fillStyle = q; g.beginPath(); g.arc(p.x + 4, p.y - 24 * big, 9 * big, 0, TAU); g.fill(); g.strokeStyle = "rgba(20,10,10,.5)"; g.lineWidth = 1; g.stroke();
        if (text) draw.tag(g, text, p.x + 4, p.y - 46 * big, {bg: PAPER, color: INK, size: 14});
    }
    const track = (g, pts, color, width, dash) => { const V = pts.map(p => vec(p.lat, p.lon)); g.lineCap = "round"; g.strokeStyle = "rgba(255,252,240,.8)"; g.lineWidth = width + 2.5; polyline(g, V); g.strokeStyle = color; g.lineWidth = width; if (dash) g.setLineDash(dash); polyline(g, V); g.setLineDash([]); };
    /** Kürə üzərində halqa (dairə, fiqur). */
    const area = (g, ring, fill, stroke, width = 1.6) => { g.beginPath(); trace(g, ring); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); } };

    // ── düz xəritələr ────────────────────────────────────────────────
    /** Xəritə obyekti: (x, y) — sol yuxarı künc, w — eni. */
    function map(id, x, y, w) { const p = PROJ[id], k = w / p.w, h = p.h * k; return {id, x, y, w, h, k, p, xy: (lat, lon) => { const [a, b] = p.f(lat, lon); return [x + w / 2 + a * k, y + h / 2 - b * k]; }, geo: (px, py) => { const q = p.inv((px - x - w / 2) / k, (y + h / 2 - py) / k); return {lat: Math.max(-89, Math.min(89, q.lat)), lon: q.lon}; }}; }
    function outline(g, m) { g.beginPath(); if (m.p.oval) g.ellipse(m.x + m.w / 2, m.y + m.h / 2, m.w / 2, m.h / 2, 0, 0, TAU); else g.rect(m.x, m.y, m.w, m.h); }
    function flatPath(g, m, pts, pole) { for (const sh of [-360, 0, 360]) { pts.forEach(([lon, lat], i) => { const [a, b] = m.xy(lat, lon + sh); if (i) g.lineTo(a, b); else g.moveTo(a, b); }); if (pole) { const e = pts[0][0] + 360 + sh; for (let k = 0; k <= 8; k++) { const [a, b] = m.xy(pts[0][1] + (-89.9 - pts[0][1]) * k / 8, e); g.lineTo(a, b); } for (let k = 0; k <= 8; k++) { const [a, b] = m.xy(-89.9 - (-89.9 - pts[0][1]) * k / 8, pts[0][0] + sh); g.lineTo(a, b); } } g.closePath(); } }
    function flatLine(g, m, pts) { g.beginPath(); let last = null; for (const [lon0, lat] of pts) { const lon = ((lon0 + 540) % 360 + 360) % 360 - 180, [a, b] = m.xy(lat, lon); if (last != null && Math.abs(lon - last) < 180) g.lineTo(a, b); else g.moveTo(a, b); last = lon; } g.stroke(); }
    function drawMap(g, m) {
        const key = `${m.id}|${m.x}|${m.y}|${m.w}`; let c = cache[key];
        if (!c) {
            c = cache[key] = sheet(Math.ceil(m.w * 2) + 8, Math.ceil(m.h * 2) + 8); const q = c.getContext("2d"); q.scale(2, 2); q.translate(2 - m.x, 2 - m.y); q.save(); outline(q, m); q.clip();
            q.fillStyle = "#8cc5c8"; q.fillRect(m.x, m.y, m.w, m.h); q.beginPath(); for (const l of land) flatPath(q, m, l.flat, l.id === "antarctica"); q.fillStyle = "#cfd09a"; q.fill(); q.strokeStyle = "rgba(74,62,34,.8)"; q.lineWidth = 0.8; q.stroke();
            q.save(); q.clip(); for (const b of biomes) { q.beginPath(); flatPath(q, m, b.flat); q.globalAlpha = b.a * 0.9; q.fillStyle = b.c; q.fill(); } q.restore(); q.globalAlpha = 1; q.beginPath(); flatPath(q, m, land.find(l => l.id === "antarctica").flat, true); q.fillStyle = q.strokeStyle = "#f1f4f2"; q.fill(); q.lineWidth = 2; flatLine(q, m, [-68, -75, -82, -89].map(a => [-60, a])); q.beginPath(); for (const w of water) flatPath(q, m, w.flat); q.fillStyle = "#8cc5c8"; q.fill();
            q.strokeStyle = "rgba(40,54,66,.25)"; q.lineWidth = 0.7; for (let lon = -150; lon <= 150; lon += 30) flatLine(q, m, Array.from({length: 35}, (_, i) => [lon, -85 + i * 5])); for (let lat = -60; lat <= 60; lat += 30) { if (!lat) { q.strokeStyle = "rgba(168,46,34,.75)"; q.lineWidth = 1.2; } flatLine(q, m, Array.from({length: 72}, (_, i) => [-179.9 + i * 5, lat])); q.strokeStyle = "rgba(40,54,66,.25)"; q.lineWidth = 0.7; }
            q.restore(); outline(q, m); q.strokeStyle = "rgba(70,50,25,.8)"; q.lineWidth = 1.4; q.stroke();
        }
        g.drawImage(c, m.x - 2, m.y - 2, c.width / 2, c.height / 2);
    }
    const inMap = (g, m, fn) => { g.save(); outline(g, m); g.clip(); fn(); g.restore(); };
    function mapTrack(g, m, pts, color, width, dash) { inMap(g, m, () => { g.strokeStyle = color; g.lineWidth = width; if (dash) g.setLineDash(dash); flatLine(g, m, pts.map(p => [p.lon, p.lat])); g.setLineDash([]); }); }
    function mapArea(g, m, ring, fill, stroke, width = 1.4) { inMap(g, m, () => { g.beginPath(); flatPath(g, m, ringGeo(ring)); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); } }); }
    function mapNight(g, m, sun) { inMap(g, m, () => { const d = Math.abs(sun.lat) < 0.2 ? 0.2 * (Math.sign(sun.lat) || 1) : sun.lat, edge = d > 0 ? -89.9 : 89.9; g.beginPath(); for (let i = 0; i <= 90; i++) { const lon = -180 + i * 4, lat = Math.atan(-Math.cos((lon - sun.lon) * Math.PI / 180) / Math.tan(d * Math.PI / 180)) * 180 / Math.PI, [a, b] = m.xy(lat, lon); if (i) g.lineTo(a, b); else g.moveTo(a, b); } g.lineTo(...m.xy(edge, 180)); g.lineTo(...m.xy(edge, -180)); g.closePath(); g.fillStyle = "rgba(10,18,52,.5)"; g.fill(); const [a, b] = m.xy(sun.lat, sun.lon); g.fillStyle = "#ffcf3f"; g.beginPath(); g.arc(a, b, 7, 0, TAU); g.fill(); g.strokeStyle = "#9a6a00"; g.lineWidth = 1.2; g.stroke(); g.strokeStyle = "#8f2f24"; g.lineWidth = 1.4; g.setLineDash([5, 3]); flatLine(g, m, dateFlat); g.setLineDash([]); }); }
    return {T, wrapText, paper, room, globe, labels, place, at, pin, track, area, halo, map, drawMap, mapTrack, mapArea, mapNight, inMap, get frame() { return G; }, clear() { for (const k of Object.keys(cache)) delete cache[k]; }};
}
export {MERC_MAX, geo, moveRing};
