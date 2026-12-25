// «İpək Yolu marşrutu» — xəritə: proyeksiya, yolların əyriləri və bir dəfə çəkilib yadda saxlanan əl işi xəritə
// (perqament, dəniz ştrixi, dağ silsilələri, Kür və Araz). Kontur sxematikdir.
import {NODES, ROADS, path} from "./tour_route_model.js";

export const MAP = {x: 14, y: 14, w: 756, h: 576};
const PX = 1.335, LON0 = 44.72, LAT0 = 41.93, KX = 85.2 * PX, KY = 111 * PX;
export const proj = (lon, lat) => [46 + (lon - LON0) * KX, 44 + (LAT0 - lat) * KY];
export const at = id => proj(NODES[id].lon, NODES[id].lat);
export const NAXCIVAN = proj(45.41, 39.21);
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

const COAST = [[48.59, 41.84], [48.78, 41.58], [49.05, 41.25], [49.16, 41.03], [49.36, 40.84], [49.62, 40.62], [49.9, 40.61], [50.12, 40.56], [50.36, 40.42], [50.3, 40.31], [50.05, 40.31], [49.94, 40.36], [49.86, 40.3], [49.74, 40.21], [49.52, 40.14], [49.44, 39.98], [49.4, 39.74], [49.5, 39.5], [49.41, 39.32], [49.24, 39.36], [49.1, 39.18], [49.02, 38.98], [48.92, 38.72], [48.88, 38.43]];
const INLAND = [[48.6, 38.4], [48.3, 38.6], [48.02, 38.82], [48.1, 39.0], [48.32, 39.1], [48.15, 39.25], [48.33, 39.38], [47.95, 39.68], [47.4, 39.45], [46.92, 39.15], [46.55, 38.88], [46.53, 39.2], [46.4, 39.45], [46.5, 39.56], [46.2, 39.6], [45.95, 39.8], [45.65, 40.0], [45.95, 40.25], [45.62, 40.5], [45.42, 40.65], [45.55, 40.8], [45.2, 41.0], [45.05, 41.1], [45.2, 41.2], [45.02, 41.29], [45.35, 41.44], [45.72, 41.32], [46.2, 41.2], [46.6, 41.1], [46.64, 41.38], [46.2, 41.65], [46.24, 41.77], [46.42, 41.88], [46.72, 41.82], [46.95, 41.6], [47.25, 41.32], [47.55, 41.21], [47.85, 41.21], [48.1, 41.45], [48.4, 41.6]];
const NAX = [[44.8, 39.72], [45.02, 39.76], [45.28, 39.6], [45.45, 39.49], [45.75, 39.55], [45.82, 39.35], [46.0, 39.26], [46.06, 39.02], [46.15, 38.85], [45.8, 38.89], [45.45, 38.97], [45.28, 39.2], [45.0, 39.45]];
const KUR = [[45.05, 41.22], [45.6, 41.02], [46.2, 40.95], [46.75, 40.88], [47.05, 40.75], [47.3, 40.55], [47.7, 40.3], [48.1, 40.12], [48.47, 40.0], [48.8, 39.92], [49.0, 39.72], [49.2, 39.5], [49.38, 39.34]];
const ARAZ = [[44.8, 39.68], [45.1, 39.32], [45.45, 38.97], [45.9, 38.87], [46.5, 38.87], [46.95, 39.15], [47.45, 39.46], [47.95, 39.7], [48.3, 39.93], [48.47, 40.0]];

/** Əl ilə çəkilmiş xətt: nöqtələr arası yumşaq əyri + kiçik titrəmə. */
function trace(g, pts, {close = false, seed = 1, amp = 1.6} = {}) {
    const P = pts.map(([a, b], i) => { const [x, y] = proj(a, b); return [x + (hash(seed + i) - 0.5) * amp, y + (hash(seed + i + 50) - 0.5) * amp]; });
    const n = P.length; g.moveTo(P[0][0], P[0][1]);
    for (let i = 0; i < (close ? n : n - 1); i++) {
        const a = P[i], b = P[(i + 1) % n], mx = (a[0] + b[0]) / 2 + (hash(seed + i * 3) - 0.5) * 5, my = (a[1] + b[1]) / 2 + (hash(seed + i * 7) - 0.5) * 5;
        g.quadraticCurveTo(mx, my, b[0], b[1]);
    }
}
/** Yolun əyrisi (hər iki istiqamətdə eyni xətt). */
const CURVE = {};
ROADS.forEach(([a, b], k) => {
    const [x1, y1] = at(a), [x2, y2] = at(b), dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, bulge = (hash(k * 5 + 2) - 0.5) * Math.min(34, len * 0.3), pts = [];
    const n = Math.max(4, Math.round(len / 9));
    for (let i = 0; i <= n; i++) { const t = i / n, s = Math.sin(Math.PI * t) * bulge + Math.sin(Math.PI * 3 * t) * Math.min(5, len * 0.04); pts.push([x1 + dx * t - (dy / len) * s, y1 + dy * t + (dx / len) * s]); }
    CURVE[a + "|" + b] = pts; CURVE[b + "|" + a] = pts.slice().reverse();
});
/** a → b gedişinin xəritədəki xətti; side px qədər sağa sürüşür ki, gediş–gəliş ayrı görünsün. */
export function legLine(a, b, side = 3) {
    const p = path(a, b), raw = [];
    for (let i = 1; i < p.length; i++) CURVE[p[i - 1] + "|" + p[i]].forEach((q, j) => { if (i === 1 || j) raw.push(q); });
    return raw.map((q, i) => { const u = raw[Math.max(0, i - 1)], v = raw[Math.min(raw.length - 1, i + 1)], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, k = side * Math.min(1, i / 2, (raw.length - 1 - i) / 2); return [q[0] - ((v[1] - u[1]) / l) * k, q[1] + ((v[0] - u[0]) / l) * k]; });
}

function peak(g, x, y, s, k, snow) {
    g.beginPath(); g.moveTo(x - s, y); g.quadraticCurveTo(x - s * 0.45, y - s * 0.55, x, y - s * 1.25); g.quadraticCurveTo(x + s * 0.35, y - s * 0.6, x + s * 0.95, y); g.closePath();
    g.fillStyle = "#e6d3a6"; g.fill();
    g.beginPath(); g.moveTo(x, y - s * 1.25); g.quadraticCurveTo(x + s * 0.35, y - s * 0.6, x + s * 0.95, y); g.lineTo(x + s * 0.15, y); g.quadraticCurveTo(x + s * 0.2, y - s * 0.6, x, y - s * 1.25); g.closePath();
    g.fillStyle = "rgba(120,86,50,.42)"; g.fill();
    if (snow) { g.beginPath(); g.moveTo(x, y - s * 1.25); g.lineTo(x + s * 0.24, y - s * 0.82); g.lineTo(x + s * 0.06, y - s * 0.72); g.lineTo(x - s * 0.1, y - s * 0.84); g.lineTo(x - s * 0.24, y - s * 0.8); g.closePath(); g.fillStyle = "#fdf8ea"; g.fill(); }
    g.strokeStyle = "rgba(84,56,30,.78)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - s, y); g.quadraticCurveTo(x - s * 0.45, y - s * 0.55, x, y - s * 1.25); g.quadraticCurveTo(x + s * 0.35, y - s * 0.6, x + s * 0.95, y); g.stroke();
}
function range(g, line, count, size, spread, seed, snow) {
    const avoid = Object.keys(NODES).filter(k => NODES[k].stop || k === "baku").map(at), list = [];
    for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count * (line.length - 1), k = Math.min(line.length - 2, Math.floor(t)), f = t - k;
        const [x, y] = proj(line[k][0] + (line[k + 1][0] - line[k][0]) * f, line[k][1] + (line[k + 1][1] - line[k][1]) * f);
        const p = [x + (hash(seed + i) - 0.5) * spread, y + (hash(seed + i * 2 + 9) - 0.5) * spread, size * (0.7 + 0.6 * hash(seed + i * 5))];
        if (avoid.every(q => Math.hypot(q[0] - p[0], q[1] - p[1] + 4) > 27)) list.push(p);
    }
    list.sort((a, b) => a[1] - b[1]).forEach(p => peak(g, p[0], p[1], p[2], 1, snow && p[2] > size * 0.95));
}

export function paintMap(draw) {
    const c = document.createElement("canvas"); c.width = 2400; c.height = 1440; const g = c.getContext("2d"); g.scale(2, 2);
    // yazı masası: tünd qoz ağacı
    const wood = g.createLinearGradient(0, 0, 1200, 720); wood.addColorStop(0, "#5d3f2a"); wood.addColorStop(0.5, "#4a3122"); wood.addColorStop(1, "#38241a"); g.fillStyle = wood; g.fillRect(0, 0, 1200, 720);
    for (let i = 0; i < 150; i++) { const y = hash(i) * 720; g.strokeStyle = `rgba(${hash(i + 3) > 0.5 ? "20,10,4" : "150,104,66"},${0.05 + 0.09 * hash(i + 7)})`; g.lineWidth = 0.6 + 1.6 * hash(i + 11); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(400, y + 14 * (hash(i + 1) - 0.5), 800, y + 18 * (hash(i + 2) - 0.5), 1200, y + 10 * (hash(i + 4) - 0.5)); g.stroke(); }
    // kağızın kölgəsi və vərəq
    const {x, y, w, h} = MAP, sheet = () => { g.beginPath(); const st = 34; for (let i = 0; i <= st; i++) g.lineTo(x + (w * i) / st, y + hash(i + 20) * 3); for (let i = 1; i <= st; i++) g.lineTo(x + w - hash(i + 60) * 3, y + (h * i) / st); for (let i = 1; i <= st; i++) g.lineTo(x + w - (w * i) / st, y + h - hash(i + 90) * 3); for (let i = 1; i < st; i++) g.lineTo(x + hash(i + 130) * 3, y + h - (h * i) / st); g.closePath(); };
    for (let i = 5; i > 0; i--) { g.save(); g.translate(i * 1.3, i * 1.8); sheet(); g.fillStyle = "rgba(0,0,0,.11)"; g.fill(); g.restore(); }
    sheet(); const pap = g.createRadialGradient(x + w * 0.45, y + h * 0.42, 60, x + w * 0.5, y + h * 0.5, 520); pap.addColorStop(0, "#f3e6c6"); pap.addColorStop(0.7, "#e9d7ae"); pap.addColorStop(1, "#d2b681"); g.fillStyle = pap; g.fill();
    g.save(); sheet(); g.clip();
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${hash(i) > 0.5 ? "120,84,40" : "255,250,230"},${0.03 + 0.06 * hash(i + 5)})`; g.beginPath(); g.arc(x + hash(i + 1.3) * w, y + hash(i + 2.7) * h, 0.6 + 2.4 * hash(i + 3.1), 0, 6.283); g.fill(); }
    // dəniz
    const sea = () => { g.beginPath(); const [sx] = proj(48.59, 41.84); g.moveTo(sx - 28, y - 4); trace2(COAST); const [ex] = proj(48.88, 38.43); g.lineTo(ex + 6, y + h + 4); g.lineTo(x + w + 4, y + h + 4); g.lineTo(x + w + 4, y - 4); g.closePath(); };
    function trace2(pts) { pts.forEach(([a, b], i) => { const [px, py] = proj(a, b); if (!i) { g.lineTo(px, py); return; } const [qx, qy] = proj(...pts[i - 1]); g.quadraticCurveTo((px + qx) / 2 + (hash(i * 3) - 0.5) * 5, (py + qy) / 2 + (hash(i * 7) - 0.5) * 5, px, py); }); }
    sea(); const wat = g.createLinearGradient(560, 0, 770, 0); wat.addColorStop(0, "#a9c9c4"); wat.addColorStop(1, "#7fa9ab"); g.fillStyle = wat; g.fill();
    g.save(); sea(); g.clip();
    for (let k = 1; k < 5; k++) { sea(); g.strokeStyle = `rgba(44,86,92,${0.34 - k * 0.06})`; g.lineWidth = k * 7; g.stroke(); sea(); g.strokeStyle = `rgba(178,210,204,${0.5 - k * 0.08})`; g.lineWidth = k * 7 - 2; g.stroke(); }
    g.strokeStyle = "rgba(38,78,86,.25)"; g.lineWidth = 1; for (let i = 0; i < 60; i++) { const sx = 540 + hash(i + 4) * 230, sy = y + hash(i + 8) * h; g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx + 5, sy - 4, sx + 10, sy); g.quadraticCurveTo(sx + 15, sy - 4, sx + 20, sy); g.stroke(); }
    g.restore();
    // ölkə: açıq fon, sərhəd boyu qızılı-yaşıl sulu boya
    const land = () => { g.beginPath(); trace(g, [...COAST, ...INLAND], {close: true, seed: 4}); }, nax = () => { g.beginPath(); trace(g, NAX, {close: true, seed: 90}); };
    for (const shape of [land, nax]) {
        shape(); g.fillStyle = "rgba(253,246,222,.75)"; g.fill();
        g.save(); shape(); g.clip(); shape(); g.strokeStyle = "rgba(88,132,84,.20)"; g.lineWidth = 26; g.stroke(); shape(); g.strokeStyle = "rgba(88,132,84,.28)"; g.lineWidth = 11; g.stroke(); g.restore();
        shape(); g.strokeStyle = "#5a3d22"; g.lineWidth = 2; g.stroke();
    }
    // aran: yaşılımtıl ləkə
    const [lx, ly] = proj(47.9, 40.15), low = g.createRadialGradient(lx, ly, 10, lx, ly, 190); low.addColorStop(0, "rgba(150,170,98,.28)"); low.addColorStop(1, "rgba(150,170,98,0)"); g.save(); land(); g.clip(); g.fillStyle = low; g.fillRect(x, y, w, h); g.restore();
    for (const [line, seed, wd] of [[KUR, 30, 3.4], [ARAZ, 60, 2.8]]) { g.beginPath(); trace(g, line, {seed}); g.strokeStyle = "rgba(240,247,240,.7)"; g.lineWidth = wd + 2.4; g.lineCap = "round"; g.stroke(); g.strokeStyle = "#5b8f98"; g.lineWidth = wd; g.stroke(); }
    { const [mx, my] = proj(46.95, 40.86); g.fillStyle = "#6fa1a8"; g.beginPath(); g.ellipse(mx, my, 20, 6, 0.2, 0, 6.283); g.fill(); g.strokeStyle = "rgba(44,86,92,.6)"; g.lineWidth = 1; g.stroke(); }
    range(g, [[46.3, 41.78], [47.0, 41.52], [47.6, 41.17], [48.2, 41.12], [48.7, 40.86], [49.05, 40.72]], 30, 14, 22, 5, true);
    range(g, [[45.5, 40.62], [46.0, 40.42], [46.55, 40.28], [46.2, 39.9], [46.5, 39.62], [46.75, 39.2]], 24, 11, 24, 44, false);
    range(g, [[48.2, 38.95], [48.45, 38.72], [48.62, 38.5]], 9, 9, 14, 71, false);
    range(g, [[45.3, 39.5], [45.8, 39.28], [46.0, 38.98]], 8, 8, 12, 81, false);
    // yollar
    for (const [a, b, , kind] of ROADS) { const pts = CURVE[a + "|" + b], line = () => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); }; g.lineCap = "round"; line(); g.strokeStyle = "rgba(94,62,32,.75)"; g.lineWidth = kind === "h" ? 5 : 3.6; if (kind === "d") g.setLineDash([5, 5]); g.stroke(); g.setLineDash([]); if (kind !== "d") { line(); g.strokeStyle = "#f7ecce"; g.lineWidth = kind === "h" ? 2.8 : 1.8; g.stroke(); } }
    const word = (t, lon, lat, size, rot, col, sp = 0) => { const [wx, wy] = proj(lon, lat); g.save(); g.translate(wx, wy); g.rotate(rot); g.font = `italic 700 ${size}px Georgia, 'Times New Roman', serif`; if ("letterSpacing" in g) g.letterSpacing = sp + "px"; g.textAlign = "center"; g.fillStyle = col; g.fillText(t, 0, 0); g.restore(); };
    word("Xəzər dənizi", 50.24, 39.25, 23, -1.32, "#1f4b54", 4);
    word("Kür", 47.52, 40.52, 14, 0.42, "#2c5f69"); word("Araz", 47.5, 39.36, 14, 0.5, "#2c5f69");
    word("Böyük Qafqaz", 47.62, 41.52, 15, 0.12, "#5d3c1c", 2); word("Kiçik Qafqaz", 45.42, 40.06, 15, 0.55, "#5d3c1c", 2);
    word("Kür-Araz ovalığı", 47.72, 39.86, 14, 0.36, "#5b6a2f", 1);
    compass(g, 706, 82, 33);
    // miqyas: 100 km
    { const sx = 40, sy = 566, L = 100 * PX; g.fillStyle = "#4a2f18"; g.fillRect(sx, sy, L / 2, 6); g.strokeStyle = "#4a2f18"; g.lineWidth = 1.4; g.strokeRect(sx, sy, L, 6); g.font = draw.font(13, 700); g.textAlign = "center"; g.fillText("0", sx, sy - 5); g.fillText("50", sx + L / 2, sy - 5); g.fillText("100 km", sx + L, sy - 5); }
    g.restore();
    g.strokeStyle = "rgba(90,58,28,.6)"; g.lineWidth = 1.5; g.strokeRect(x + 9, y + 9, w - 18, h - 18); g.lineWidth = 0.7; g.strokeRect(x + 13, y + 13, w - 26, h - 26);
    for (const [sx, sy] of [[x + 12, y + 12], [x + w - 12, y + 12], [x + 12, y + h - 12], [x + w - 12, y + h - 12]]) { g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.arc(sx + 1.5, sy + 2.5, 6.5, 0, 6.283); g.fill(); const b = g.createRadialGradient(sx - 2, sy - 2, 0.5, sx, sy, 6.5); b.addColorStop(0, "#ffe9ac"); b.addColorStop(1, "#a9782c"); g.fillStyle = b; g.beginPath(); g.arc(sx, sy, 6, 0, 6.283); g.fill(); }
    return c;
}
function compass(g, x, y, r) {
    g.strokeStyle = "rgba(40,66,70,.8)"; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, r * 0.74, 0, 6.283); g.stroke();
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 - Math.PI / 2, L = i % 2 ? r * 0.58 : r, q = 0.17; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.lineTo(x + Math.cos(a + s * q * 2.2) * r * 0.24, y + Math.sin(a + s * q * 2.2) * r * 0.24); g.closePath(); g.fillStyle = s > 0 ? "#f8efd6" : i === 0 ? "#a83224" : "#2f4d52"; g.fill(); g.lineWidth = 0.7; g.stroke(); } }
    g.font = "700 14px Georgia, serif"; g.textAlign = "center"; g.fillStyle = "#1f3f45"; g.fillText("Ş", x, y - r - 5);
}
