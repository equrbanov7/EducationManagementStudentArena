// Zaman xəritəsi · atlas vərəqinin rəsmi: dəniz, kağız, dövlətlərin rəngi və haşiyəsi, dağlar, çaylar, şəhərlər, adlar.
// layer() bir ilin xəritəsini gizli kətana çəkir; hist_map.js onu yalnız nəsə dəyişəndə çağırır.
import {LAKES, MOUNTAINS, RIVERS} from "./hist_map_geo.js";
import * as M from "./hist_map_model.js";

export const VIEW = {w: 1200, h: 628, cx: 600, cy: 314};
const INK = "#3b2f22", trace = (g, pts, close) => { pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (close) g.closePath(); };
export const shade = (hex, k) => { const f = i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); }; return `rgb(${f(1)},${f(3)},${f(5)})`; };
function curve(g, pts) { g.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); g.lineTo(...pts.at(-1)); }

export function createAtlas(kit) {
    const {draw} = kit, cells = M.topo.cells, paths = {}, land = new Path2D(), sea = new Path2D(), coast = new Path2D();
    for (const c of Object.values(cells)) { const p = new Path2D(); trace(p, c.ring, true); paths[c.id] = p; (c.sea ? sea : land).addPath(p); }
    for (const a of M.topo.arcs) if (a.coast) trace(coast, a.pts);
    const rivers = RIVERS.map(r => { const p = new Path2D(); curve(p, r.p.map(M.proj)); return {...r, path: p}; });
    const lakes = LAKES.map(l => { const q = l.p.map(M.proj), p = new Path2D(), n = q.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; p.moveTo(...mid(q[n - 1], q[0])); for (let i = 0; i < n; i++) p.quadraticCurveTo(...q[i], ...mid(q[i], q[(i + 1) % n])); p.closePath(); return p; });
    // dağ nişanları: silsilə boyu, kiçik sabit səpələnmə ilə
    const peaks = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647, seed / 2147483647);
    for (const m of MOUNTAINS) {
        const p = m.p.map(M.proj); if (p.length === 1) { peaks.push([p[0][0], p[0][1], 9 * m.h]); continue; }
        for (let i = 1; i < p.length; i++) { const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), n = Math.max(1, Math.round(L / 8.5)); for (let k = 0; k < n; k++) for (const side of [-1, 1]) { const t = (k + rnd() * 0.6 + (side > 0 ? 0.5 : 0)) / n; peaks.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t + (rnd() - 0.5) * 3, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t + side * (2.4 + rnd() * 2.6) + 2, (4.6 + rnd() * 3.2) * m.h]); } }
    }
    peaks.sort((a, b) => a[1] - b[1]);
    const unions = new Map();
    /** Dövlətin yolu (bütöv xanalar + daxili hissələr); sakit illər yaddaşda qalır. */
    function statePaths(year) {
        const {i, t} = M.phase(year); if (!t && unions.has(i)) return unions.get(i);
        const out = new Map(), get = s => { if (!out.has(s)) out.set(s, {outer: new Path2D(), inner: null}); return out.get(s); };
        for (const q of M.regions(year)) { get(q.outer).outer.addPath(paths[q.id]); if (q.inner && q.loops.length) { const o = get(q.inner); o.inner ||= new Path2D(); for (const l of q.loops) trace(o.inner, l, true); } }
        if (!t) unions.set(i, out); return out;
    }
    const pattern = (() => { const c = document.createElement("canvas"); c.width = c.height = 160; const g = c.getContext("2d"); let s = 91; const r = () => (s = (s * 16807) % 2147483647, s / 2147483647); for (let i = 0; i < 900; i++) { g.fillStyle = r() > 0.5 ? "rgba(90,60,20,.05)" : "rgba(255,255,255,.07)"; g.fillRect(r() * 160, r() * 160, 1 + r() * 2.4, 1 + r() * 1.6); } return c; })();

    /** g — hədəf kontekst (məntiqi koordinatlarda), cam {x,y,z}, o: {hover, lift, sel, K, minX, maxX, roads, card} */
    function layer(g, year, cam, o) {
        const {z} = cam, X = x => (x - cam.x) * z + VIEW.cx, Y = y => (y - cam.y) * z + VIEW.cy, K = o.K, into = () => { g.translate(VIEW.cx - cam.x * z, VIEW.cy - cam.y * z); g.scale(z, z); };
        const sp = statePaths(year), lines = M.borders(year), px = v => v / z;
        g.save(); g.beginPath(); g.rect(o.minX, 0, o.maxX - o.minX, VIEW.h); g.clip();
        const sg = g.createLinearGradient(0, 0, 0, VIEW.h); sg.addColorStop(0, "#a9cbd0"); sg.addColorStop(1, "#8db7c0"); g.fillStyle = sg; g.fillRect(0, 0, VIEW.w, VIEW.h);
        g.save(); into(); g.lineJoin = g.lineCap = "round";
        for (const [w, a] of [[26, 0.16], [17, 0.2], [9, 0.28], [4, 0.4]]) { g.strokeStyle = `rgba(226,241,240,${a})`; g.lineWidth = px(w * Math.sqrt(z)); g.stroke(coast); }
        g.fillStyle = "#efe5cf"; g.fill(land);
        // rənglər: əvvəl xarici sahiblər, üstündən gələn cəbhə
        const tone = s => shade(M.STATES[s].c, 0.22);
        for (const pass of ["outer", "inner"]) for (const [s, p] of sp) if (p[pass]) { g.fillStyle = s === "-" ? "#efe5cf" : tone(s); g.fill(p[pass]); }
        // atlas haşiyəsi: hər dövlətin içində öz rənginin tünd zolağı
        const per = new Map(); for (const l of lines) for (const s of [l.a, l.b]) if (s && s !== "-") { if (!per.has(s)) per.set(s, new Path2D()); trace(per.get(s), l.pts); }
        for (const [s, p] of sp) { if (s === "-" || !per.has(s)) continue; g.save(); const all = new Path2D(); if (p.outer) all.addPath(p.outer); if (p.inner) all.addPath(p.inner); g.clip(all); g.strokeStyle = shade(M.STATES[s].c, -0.12); g.globalAlpha = 0.55; g.lineWidth = px(11 * Math.sqrt(z)); g.stroke(per.get(s)); g.globalAlpha = 0.35; g.lineWidth = px(20 * Math.sqrt(z)); g.stroke(per.get(s)); g.restore(); }
        hatch(g, year, z); // mübahisəli zolaqlar
        if (o.hover && sp.has(o.hover) && o.lift > 0.01) { const p = sp.get(o.hover), k = o.lift; g.save(); g.fillStyle = `rgba(50,35,15,${0.28 * k})`; g.translate(px(4 * k), px(6 * k)); for (const q of [p.outer, p.inner]) if (q) g.fill(q); g.restore(); g.save(); g.translate(0, px(-3 * k)); g.fillStyle = shade(M.STATES[o.hover].c, 0.36); for (const q of [p.outer, p.inner]) if (q) g.fill(q); g.strokeStyle = shade(M.STATES[o.hover].c, -0.45); g.lineWidth = px(2.4); g.stroke(per.get(o.hover) || new Path2D()); g.restore(); }
        // dağlar
        const ms = Math.pow(z, -0.35);
        for (const [x, y, h0] of peaks) { if (X(x) < o.minX - 30 || X(x) > o.maxX + 30 || Y(y) < -30 || Y(y) > VIEW.h + 30) continue; const h = h0 * ms, w = h * 0.72; g.fillStyle = "rgba(255,250,236,.62)"; g.beginPath(); g.moveTo(x - w, y); g.lineTo(x, y - h); g.lineTo(x + w * 0.15, y); g.fill(); g.fillStyle = "rgba(92,70,44,.42)"; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + w, y); g.lineTo(x + w * 0.15, y); g.fill(); g.strokeStyle = "rgba(72,54,34,.6)"; g.lineWidth = 0.55 * ms; g.beginPath(); g.moveTo(x - w, y); g.lineTo(x, y - h); g.lineTo(x + w, y); g.stroke(); }
        // çaylar, göllər, sahil
        g.strokeStyle = "#5f97ab"; for (const r of rivers) { g.lineWidth = px(r.w * 0.95 * Math.pow(z, 0.55)); g.stroke(r.path); }
        g.fillStyle = "#a5cbd1"; g.lineWidth = px(1.2); g.strokeStyle = "#4e8194"; for (const l of lakes) { g.fill(l); g.stroke(l); }
        g.strokeStyle = "#4a6d78"; g.lineWidth = px(1.5); g.stroke(coast);
        const bp = new Path2D(), fp = new Path2D(); for (const l of lines) if (!l.coast) trace(l.front ? fp : bp, l.pts);
        g.strokeStyle = "rgba(255,248,228,.75)"; g.lineWidth = px(3.6); g.stroke(bp); g.strokeStyle = "#5d3f2a"; g.lineWidth = px(1.7); g.stroke(bp);
        g.strokeStyle = "rgba(255,250,232,.95)"; g.lineWidth = px(5); g.stroke(fp); g.strokeStyle = "#a8361f"; g.lineWidth = px(2.4); g.stroke(fp);
        if (o.sel && per.has(o.sel)) { g.strokeStyle = "#fff8e2"; g.lineWidth = px(6); g.stroke(per.get(o.sel)); g.strokeStyle = "#8a2f1c"; g.lineWidth = px(2.8); g.stroke(per.get(o.sel)); }
        if (o.roads) { g.setLineDash([px(9), px(6)]); g.strokeStyle = "rgba(255,248,226,.9)"; g.lineWidth = px(5); const rp = new Path2D(); for (const [a, b] of M.ROADS) road(rp, a, b); g.stroke(rp); g.strokeStyle = "#7a4a12"; g.lineWidth = px(2.6); g.stroke(rp); g.setLineDash([]); }
        g.restore();
        g.fillStyle = g.createPattern(pattern, "repeat"); g.fillRect(0, 0, VIEW.w, VIEW.h);
        labels(g, year, cam, o, X, Y, K); g.restore();
    }
    function road(p, a, b) { const A = M.cityXY(a), B = M.cityXY(b), dx = B[0] - A[0], dy = B[1] - A[1]; p.moveTo(...A); p.quadraticCurveTo((A[0] + B[0]) / 2 - dy * 0.09, (A[1] + B[1]) / 2 + dx * 0.09, ...B); }
    function hatch(g, year, z) {
        for (const d of M.DISPUTED) { if (year < d.from || year >= d.to) continue; g.save(); const p = new Path2D(); let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; for (const c of d.cells) { p.addPath(paths[c]); const b = cells[c].box; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); } g.clip(p); g.strokeStyle = shade(M.STATES[d.other].c, -0.1); g.globalAlpha = 0.75; g.lineWidth = 2.2 / Math.sqrt(z); g.beginPath(); const h = y1 - y0; for (let x = x0 - h; x < x1; x += 7 / Math.sqrt(z)) { g.moveTo(x, y1); g.lineTo(x + h, y0); } g.stroke(); g.restore(); }
    }
    const hits = (list, r) => list.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
    function halo(g, text, x, y, fill, w = 3.5) { g.lineJoin = "round"; g.lineWidth = w; g.strokeStyle = "rgba(255,250,236,.88)"; g.strokeText(text, x, y); g.fillStyle = fill; g.fillText(text, x, y); }
    function labels(g, year, cam, o, X, Y, K) {
        const {i, t} = M.phase(year), idx = t > 0.55 ? i + 1 : i, S = M.SNAPS[idx], taken = (o.block || []).map(r => r.slice()), z = cam.z;
        g.textBaseline = "middle"; g.textAlign = "center";
        // paytaxt ulduzları əvvəlcədən yer tutur
        const caps = new Map(); for (const s of M.present(year)) { const c = M.capitalOf(s, year); if (c?.id && M.holder(c.id, year) === s) caps.set(c.id, s); }
        for (const id of Object.keys(M.CITIES)) if (M.CITIES[id][3] === 1 || caps.has(id) || (o.roads && M.STOPS.includes(id))) { const [x, y] = M.cityXY(id); taken.push([X(x) - 6, Y(y) - 6, X(x) + 6, Y(y) + 6]); }
        for (const s of [...new Set(Object.values(S))].filter(q => q !== "-").sort((a, b) => M.area(b, M.KEYS[idx].y) - M.area(a, M.KEYS[idx].y))) {
            const text = M.STATES[s].s, words = text.split(" "), forms = [[text]]; if (words.length > 1) forms.push(words.length === 2 ? words : [words.slice(0, -1).join(" "), words.at(-1)]);
            const spots = M.labelSpots(idx, s), step = Math.max(1, Math.floor(spots.length / 70)); g.font = draw.font(20, 800); const best = [];
            for (let q = 0; q < spots.length && best.length < 26; q += q < 14 ? 1 : step) { const p = spots[q], x = X(p.x), y = Y(p.y); for (const f of forms) { const u = Math.max(...f.map(v => g.measureText(v).width)) / 20, size = Math.min(34 * Math.sqrt(K), p.w * z * 0.94 / u, p.r * z * (f.length > 1 ? 1.0 : 1.35)); if (size >= 13.5 * K) best.push({x, y, f, size, w: u * size}); } }
            best.sort((a, b) => b.size - a.size);
            for (const b of best) { const h = b.size * 1.12 * b.f.length, r = [b.x - b.w / 2 - 3, b.y - h / 2, b.x + b.w / 2 + 3, b.y + h / 2]; if (r[0] < o.minX + 6 || r[2] > o.maxX - 6 || r[1] < 8 || r[3] > VIEW.h - 8 || hits(taken, r)) continue; g.font = draw.font(b.size, 800); b.f.forEach((v, n) => halo(g, v, b.x, b.y + (n - (b.f.length - 1) / 2) * b.size * 1.12, shade(M.STATES[s].c, -0.62), Math.max(3, b.size * 0.18))); taken.push(r); break; }
        }
        const size = 14 * K, list = Object.entries(M.CITIES).map(([id, c]) => ({id, c, cap: caps.get(id), road: o.roads && M.STOPS.includes(id), must: o.city === id})).filter(q => q.must || q.cap || q.road || (year >= q.c[4] && year < (q.c[5] ?? 1e9) && (q.c[3] === 1 || (q.c[3] === 2 && z > 1.7) || z > 2.6)));
        list.sort((a, b) => (b.must ? 9 : 0) + (b.cap ? 4 : 0) + (b.road ? 3 : 0) - b.c[3] - ((a.must ? 9 : 0) + (a.cap ? 4 : 0) + (a.road ? 3 : 0) - a.c[3]));
        g.font = draw.font(size, 700);
        for (const q of list) {
            const [wx, wy] = M.cityXY(q.id), x = X(wx), y = Y(wy); if (x < o.minX + 4 || x > o.maxX - 4 || y < 4 || y > VIEW.h - 4) continue;
            if (q.cap) star(g, x, y, 8.5 * Math.sqrt(K), "#a8291a"); else { g.fillStyle = "#fffaf0"; g.strokeStyle = INK; g.lineWidth = 1.7; g.beginPath(); g.arc(x, y, (q.c[3] === 1 ? 4 : 3) * Math.sqrt(K), 0, 6.283); g.fill(); g.stroke(); }
            const w = g.measureText(q.c[0]).width, d = 10 * Math.sqrt(K);
            for (const [tx, ty] of [[x + d + w / 2, y], [x - d - w / 2, y], [x, y - d - size / 2], [x, y + d + size / 2], [x + d + w / 2, y - size * 0.8], [x + d + w / 2, y + size * 0.8]]) { const r = [tx - w / 2 - 1, ty - size / 2, tx + w / 2 + 1, ty + size / 2]; if (r[0] < o.minX + 3 || r[2] > o.maxX - 3 || r[1] < 3 || r[3] > VIEW.h - 3 || hits(taken, r)) continue; halo(g, q.c[0], tx, ty, q.cap ? "#7c1d12" : INK); taken.push(r); break; }
        }
        // dənizlər, dağlar, çaylar
        g.font = `italic 700 ${17 * Math.sqrt(K)}px ${draw.FONT}`;
        for (const [n, lon, lat] of [["Xəzər dənizi", 51.1, 39.9], ["Qara dəniz", 37.6, 42.7], ["Aralıq dənizi", 34.5, 34.3]]) { const [wx, wy] = M.proj([lon, lat]), x = X(wx), y = Y(wy), w = g.measureText(n).width, r = [x - w / 2, y - 10, x + w / 2, y + 10]; if (r[0] > o.minX && r[2] < o.maxX && r[1] > 4 && r[3] < VIEW.h && !hits(taken, r)) { g.fillStyle = "#2c5d70"; g.fillText(n, x, y); taken.push(r); } }
        if (z > 1.5) { g.font = `italic 700 ${13.5 * K}px ${draw.FONT}`; for (const [list2, col] of [[RIVERS, "#23566b"], [MOUNTAINS, "#5a4326"]]) for (const m of list2) { if (!m.at) continue; const [wx, wy] = M.proj(m.at), x = X(wx), y = Y(wy), w = g.measureText(m.name).width, r = [x - w / 2, y - 9, x + w / 2, y + 9]; if (r[0] > o.minX && r[2] < o.maxX && r[1] > 4 && r[3] < VIEW.h - 4 && !hits(taken, r)) { halo(g, m.name, x, y, col, 3); taken.push(r); } } }
        g.textBaseline = "alphabetic";
    }
    function star(g, x, y, r, col) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } g.closePath(); g.lineJoin = "round"; g.lineWidth = 3.4; g.strokeStyle = "#fff8e6"; g.stroke(); g.fillStyle = col; g.fill(); }
    /** Yol boyu nöqtə (karvan): t 0..1 — iki dayanacaq arası. */
    function roadPoint(a, b, t) { const flip = !M.ROADS.some(r => r[0] === a && r[1] === b), p = M.cityXY(flip ? b : a), q = M.cityXY(flip ? a : b), k = flip ? 1 - t : t, dx = q[0] - p[0], dy = q[1] - p[1], c = [(p[0] + q[0]) / 2 - dy * 0.09, (p[1] + q[1]) / 2 + dx * 0.09]; return [0, 1].map(n => (1 - k) ** 2 * p[n] + 2 * k * (1 - k) * c[n] + k * k * q[n]); }
    return {layer, star, road, roadPoint};
}
