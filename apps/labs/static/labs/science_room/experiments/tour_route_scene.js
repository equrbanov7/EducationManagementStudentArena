// «İpək Yolu marşrutu» — səhnə: yer medalyonları, qırmızı marşrut ipi, yolda gedən maşın, dayanacaq kartları və yol dəftəri.
import {MONTHS, NODES, START, capacity, isClosed, load, noon, visitors} from "./tour_route_model.js";
import {MAP, NAXCIVAN, at, legLine, paintMap} from "./tour_route_map.js";

export const STRIP = {y: 604, h: 106, x0: 14, x1: 1186, cap: 66};
export const BOOK = {x: 788, y: 14, w: 398, h: 576};
const INK = "#3f2a18", RED = "#b8322a", TEAL = "#1f6a6d", GOLD = "#b57a1e";
const LABEL = {baku: [0, 33, "center"], qobustan: [-22, 16, "right"], shamakhi: [22, 14, "left"], lahij: [22, 14, "left"], qabala: [-4, 34, "center"], sheki: [-21, -9, "right"], ganja: [-22, 0, "right"], goygol: [-22, 10, "right"], shusha: [-22, 6, "right"], lankaran: [-22, 8, "right"], quba: [21, -4, "left"], khinalig: [2, -23, "center"]};
export const PIN_R = 17;

/** Hər yerin öz nişanı, r = 17 dairədə. */
function icon(g, id) {
    const p = (...a) => { g.beginPath(); a.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
    g.lineWidth = 1.4; g.lineJoin = "round"; g.strokeStyle = INK;
    if (id === "baku") { g.fillStyle = "#c79a5e"; p([-6, 10], [-5, -8], [3, -8], [4, 10]); g.closePath(); g.fill(); g.stroke(); g.fillStyle = "#a87b42"; g.fillRect(4, -4, 4, 14); g.strokeRect(4, -4, 4, 14); g.beginPath(); for (let y = -5; y < 9; y += 3) { g.moveTo(-5, y); g.lineTo(3, y); } g.lineWidth = 0.7; g.stroke(); }
    else if (id === "qobustan") { g.fillStyle = "#b7895a"; g.beginPath(); g.ellipse(0, 1, 11, 9, 0, 0, 6.283); g.fill(); g.strokeStyle = "#5c2f16"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(-8, 2); g.quadraticCurveTo(0, 8, 8, 1); g.moveTo(-4, 4); g.lineTo(-4, -2); g.moveTo(0, 5); g.lineTo(0, -3); g.moveTo(4, 4); g.lineTo(4, -2); g.stroke(); }
    else if (id === "shamakhi") { g.fillStyle = "#e8d2a2"; g.fillRect(-9, 1, 18, 9); g.strokeRect(-9, 1, 18, 9); g.fillStyle = "#4e8f8d"; g.beginPath(); g.moveTo(-6, 1); g.quadraticCurveTo(-6, -7, 0, -10); g.quadraticCurveTo(6, -7, 6, 1); g.closePath(); g.fill(); g.stroke(); g.fillStyle = "#6b4526"; g.beginPath(); g.arc(0, 7, 2.6, Math.PI, 0); g.lineTo(2.6, 10); g.lineTo(-2.6, 10); g.fill(); }
    else if (id === "lahij") { g.fillStyle = "#c0672e"; g.beginPath(); g.moveTo(-3, -9); g.lineTo(3, -9); g.lineTo(2, -4); g.quadraticCurveTo(9, 2, 5, 10); g.lineTo(-5, 10); g.quadraticCurveTo(-9, 2, -2, -4); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(3, -7); g.quadraticCurveTo(11, -5, 6, 3); g.stroke(); g.strokeStyle = "rgba(255,228,180,.9)"; g.beginPath(); g.moveTo(-3, 0); g.lineTo(-4, 6); g.stroke(); }
    else if (id === "qabala") { g.fillStyle = "#7da06a"; p([-12, 10], [-3, -3], [2, 3], [6, -1], [12, 10]); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-11, -9); g.lineTo(11, -5); g.stroke(); g.fillStyle = RED; g.fillRect(-3, -5, 7, 5); g.strokeRect(-3, -5, 7, 5); }
    else if (id === "sheki") { const c = ["#c4412f", "#2f7f86", "#d9a13a", "#4e8b4e"]; g.beginPath(); g.moveTo(-8, 10); g.lineTo(-8, -3); g.quadraticCurveTo(0, -14, 8, -3); g.lineTo(8, 10); g.closePath(); g.save(); g.clip(); for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) { g.fillStyle = c[(i + j * 3) % 4]; g.fillRect(-8 + i * 4, -12 + j * 4, 4, 4); } g.restore(); g.stroke(); g.lineWidth = 0.9; g.beginPath(); for (let i = -4; i <= 4; i += 4) { g.moveTo(i, -9); g.lineTo(i, 10); } g.moveTo(-8, 0); g.lineTo(8, 0); g.moveTo(-8, 5); g.lineTo(8, 5); g.stroke(); }
    else if (id === "ganja") { g.fillStyle = "#d9bd85"; p([-5, 10], [-4, -5], [0, -11], [4, -5], [5, 10]); g.closePath(); g.fill(); g.stroke(); g.lineWidth = 0.9; g.beginPath(); g.moveTo(-1.6, 10); g.lineTo(-1.4, -6); g.moveTo(1.6, 10); g.lineTo(1.4, -6); g.stroke(); g.fillStyle = "#8f6a38"; g.fillRect(-9, 8, 18, 3); }
    else if (id === "goygol") { g.fillStyle = "#6f8f63"; p([-12, 2], [-5, -9], [0, -2], [5, -8], [12, 2]); g.closePath(); g.fill(); g.stroke(); g.fillStyle = "#3f8fa6"; g.beginPath(); g.ellipse(0, 4, 11, 5, 0, 0, 6.283); g.fill(); g.stroke(); g.strokeStyle = "rgba(255,255,255,.8)"; g.beginPath(); g.moveTo(-5, 4); g.lineTo(2, 4); g.stroke(); }
    else if (id === "shusha") { g.fillStyle = "#c2a474"; p([-11, 10], [-11, -3], [-8, -3], [-8, -6], [-4, -6], [-4, 0], [4, 0], [4, -6], [8, -6], [8, -3], [11, -3], [11, 10]); g.closePath(); g.fill(); g.stroke(); g.fillStyle = "#5c3a1e"; g.beginPath(); g.moveTo(-3, 10); g.lineTo(-3, 6); g.arc(0, 6, 3, Math.PI, 0); g.lineTo(3, 10); g.fill(); }
    else if (id === "lankaran") { g.fillStyle = "#e0b22f"; g.beginPath(); g.ellipse(-1, 3, 8, 6, -0.4, 0, 6.283); g.fill(); g.stroke(); g.fillStyle = "#4d8a45"; g.beginPath(); g.moveTo(4, -3); g.quadraticCurveTo(5, -11, 12, -9); g.quadraticCurveTo(11, -2, 4, -3); g.fill(); g.stroke(); }
    else if (id === "quba") { g.fillStyle = "#c23a2f"; g.beginPath(); g.moveTo(0, -4); g.bezierCurveTo(6, -9, 12, -2, 7, 6); g.quadraticCurveTo(4, 11, 0, 9); g.quadraticCurveTo(-4, 11, -7, 6); g.bezierCurveTo(-12, -2, -6, -9, 0, -4); g.fill(); g.stroke(); g.beginPath(); g.moveTo(0, -4); g.lineTo(1, -10); g.stroke(); g.fillStyle = "#4d8a45"; g.beginPath(); g.ellipse(5, -9, 4, 2, -0.4, 0, 6.283); g.fill(); }
    else if (id === "khinalig") { g.fillStyle = "#8f97a0"; p([-12, 10], [-1, -11], [12, 10]); g.closePath(); g.fill(); g.stroke(); g.fillStyle = "#fff"; p([-1, -11], [3, -4], [0, -5], [-4, -5]); g.closePath(); g.fill(); g.fillStyle = "#d3ac74"; for (const [x, y] of [[-7, 5], [-1, 5], [5, 5], [-4, 0], [2, 0]]) { g.fillRect(x, y, 5, 4); g.lineWidth = 0.8; g.strokeRect(x, y, 5, 4); } }
}
export function medal(g, id, x, y, {on = false, n = 0, hot = false, scale = 1, shut = false} = {}) {
    g.save(); g.translate(x, y); g.scale(scale, scale);
    g.fillStyle = "rgba(40,20,6,.28)"; g.beginPath(); g.ellipse(2, 4, PIN_R + 1, PIN_R, 0, 0, 6.283); g.fill();
    g.fillStyle = on ? "#fff6de" : "#eadcb9"; g.beginPath(); g.arc(0, 0, PIN_R, 0, 6.283); g.fill();
    g.save(); g.clip(); if (!on) g.globalAlpha = 0.72; icon(g, id); g.restore();
    g.strokeStyle = on ? RED : hot ? TEAL : "#7a5732"; g.lineWidth = on || hot ? 3 : 1.8; g.beginPath(); g.arc(0, 0, PIN_R, 0, 6.283); g.stroke();
    if (shut) { g.strokeStyle = "#4d7fa8"; g.lineWidth = 2.4; g.beginPath(); for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; g.moveTo(13 + Math.cos(a) * 7, -13 + Math.sin(a) * 7); g.lineTo(13 - Math.cos(a) * 7, -13 - Math.sin(a) * 7); } g.stroke(); }
    else if (n) { g.fillStyle = RED; g.beginPath(); g.arc(14, -13, 9.5, 0, 6.283); g.fill(); g.strokeStyle = "#fff6de"; g.lineWidth = 1.5; g.stroke(); g.fillStyle = "#fff"; g.font = "800 13px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(n, 14, -8.5); }
    g.restore();
}

export function createScene(kit) {
    const {draw, fx, fmt} = kit, back = paintMap(draw), CAR = {x: 0, y: 0, a: 0, night: 0, t: 0, f: 0, kind: ""};
    let lines = [], play = [], clock = 0;
    /** Marşrut dəyişəndə: iplərin xətləri və maşının cədvəli. */
    function setRoute(r) {
        const ids = [START, ...r.order, START];
        lines = r.order.length ? ids.slice(1).map((id, i) => ({a: ids[i], b: id, pts: legLine(ids[i], id)})) : [];
        let li = 0; play = r.log.map(s => {
            const o = {...s, sec: s.kind === "drive" ? 0.35 + s.hours * 0.42 : s.kind === "visit" ? 0.8 : 0.9};
            if (s.kind === "drive") { o.pts = lines[li++].pts; o.len = [0]; for (let i = 1; i < o.pts.length; i++) o.len.push(o.len[i - 1] + Math.hypot(o.pts[i][0] - o.pts[i - 1][0], o.pts[i][1] - o.pts[i - 1][1])); }
            return o;
        });
        const total = play.reduce((s, p) => s + p.sec, 0); if (total) clock %= total; else clock = 0;
    }
    function advance(dt) {
        if (!play.length) return null;
        const total = play.reduce((s, p) => s + p.sec, 0) + 1.2; clock = (clock + dt) % total;
        let t = clock, k = 0; while (k < play.length - 1 && t > play[k].sec) t -= play[k++].sec;
        const s = play[k], u = fx.clamp(t / s.sec, 0, 1); CAR.kind = s.kind; CAR.t = s.t0 + (s.t1 - s.t0) * u; CAR.f = s.f0 + (s.f1 - s.f0) * u; CAR.where = s.id;
        CAR.night += ((s.kind === "night" ? Math.sin(u * Math.PI) : 0) - CAR.night) * Math.min(1, dt * 8);
        if (s.kind === "drive") { const want = fx.ease.inOutCubic(u) * s.len[s.len.length - 1]; let i = 1; while (i < s.len.length - 1 && s.len[i] < want) i++; const q = (want - s.len[i - 1]) / (s.len[i] - s.len[i - 1] || 1), a = s.pts[i - 1], b = s.pts[i]; CAR.x = a[0] + (b[0] - a[0]) * q; CAR.y = a[1] + (b[1] - a[1]) * q; CAR.left = b[0] < a[0]; }
        return CAR;
    }
    function thread(g, pts, off) {
        const run = (dx, dy) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0] + dx, p[1] + dy) : g.moveTo(p[0] + dx, p[1] + dy))); };
        g.lineCap = g.lineJoin = "round"; run(1.5, 2.5); g.strokeStyle = "rgba(50,16,8,.3)"; g.lineWidth = 4.4; g.stroke();
        run(0, 0); g.strokeStyle = RED; g.lineWidth = 4; g.stroke(); run(0, 0); g.strokeStyle = "#f2a48f"; g.lineWidth = 1.5; g.setLineDash([5, 8]); g.lineDashOffset = -off; g.stroke(); g.setLineDash([]);
    }
    /** pull: {i, x, y, over} — i-ci gedişin ipi əldə çəkilib. */
    function drawRoute(g, t, pull, hotLeg) {
        lines.forEach((l, i) => {
            if (pull && pull.i === i) { const [x1, y1] = at(l.a), [x2, y2] = at(l.b), p = pull; thread(g, [[x1, y1], [p.x, p.y], [x2, y2]], t * 22); g.fillStyle = RED; g.beginPath(); g.arc(p.x, p.y, 6, 0, 6.283); g.fill(); return; }
            if (hotLeg === i) { g.beginPath(); l.pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.strokeStyle = "rgba(255,226,150,.85)"; g.lineWidth = 12; g.lineCap = "round"; g.stroke(); }
            thread(g, l.pts, t * 22);
        });
    }
    function drawPins(g, st, hot) {
        for (const id of [START, ...Object.keys(LABEL).filter(k => k !== START)]) {
            const [x, y] = at(id), n = st.order.indexOf(id) + 1, sel = st.sel === id;
            if (sel) { g.strokeStyle = "rgba(31,106,109,.75)"; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.arc(x, y, PIN_R + 6, 0, 6.283); g.stroke(); g.setLineDash([]); }
            medal(g, id, x, y, {on: n > 0 || id === START, n, hot: hot === id, scale: hot === id ? 1.12 : 1, shut: id !== START && isClosed(id, st.month)});
        }
        for (const id of Object.keys(LABEL)) { const [x, y] = at(id), [dx, dy, al] = LABEL[id]; g.font = draw.font(14, 800); g.textAlign = al; g.lineJoin = "round"; g.strokeStyle = "rgba(251,243,218,.92)"; g.lineWidth = 4.5; g.strokeText(NODES[id].name, x + dx, y + dy); g.fillStyle = "#33200f"; g.fillText(NODES[id].name, x + dx, y + dy); }
        // Naxçıvan: quru yolla materikdən birbaşa keçid yoxdur
        const [nx, ny] = NAXCIVAN; g.save(); g.translate(nx, ny); g.fillStyle = "#eadcb9"; g.beginPath(); g.arc(0, 0, 14, 0, 6.283); g.fill(); g.strokeStyle = "#7a5732"; g.lineWidth = 1.6; g.stroke(); g.rotate(0.7); g.fillStyle = TEAL; g.beginPath(); g.moveTo(0, -10); g.lineTo(2, -3); g.lineTo(10, 2); g.lineTo(10, 4); g.lineTo(2, 2); g.lineTo(1.4, 7); g.lineTo(4, 9.5); g.lineTo(-4, 9.5); g.lineTo(-1.4, 7); g.lineTo(-2, 2); g.lineTo(-10, 4); g.lineTo(-10, 2); g.lineTo(-2, -3); g.closePath(); g.fill(); g.restore();
        g.font = draw.font(14, 800); g.textAlign = "center"; g.strokeStyle = "rgba(251,243,218,.92)"; g.lineWidth = 4.5; g.strokeText("Naxçıvan", nx - 6, ny + 31); g.fillStyle = "#33200f"; g.fillText("Naxçıvan", nx - 6, ny + 31);
    }
    function drawCar(g, vehicle, t) {
        if (!play.length) return; const L = {car: 24, van: 29, bus: 38}[vehicle], H = {car: 9, van: 13, bus: 14}[vehicle], hop = CAR.kind === "drive" ? Math.sin(t * 17) * 0.7 : 0;
        if (CAR.night > 0.02) { g.fillStyle = `rgba(16,24,58,${0.42 * CAR.night})`; g.fillRect(MAP.x, MAP.y, MAP.w, MAP.h); const gl = g.createRadialGradient(CAR.x, CAR.y - 8, 2, CAR.x, CAR.y - 8, 52); gl.addColorStop(0, `rgba(255,214,120,${0.75 * CAR.night})`); gl.addColorStop(1, "rgba(255,214,120,0)"); g.fillStyle = gl; g.beginPath(); g.arc(CAR.x, CAR.y - 8, 52, 0, 6.283); g.fill(); }
        g.save(); g.translate(CAR.x, CAR.y - 25 + hop); if (CAR.left) g.scale(-1, 1);
        g.fillStyle = "rgba(40,20,6,.25)"; g.beginPath(); g.ellipse(0, 13 - hop, L / 2, 3, 0, 0, 6.283); g.fill();
        g.fillStyle = "#f3efe6"; g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath();
        if (vehicle === "car") { g.moveTo(-L / 2, 9); g.lineTo(-L / 2, 2); g.lineTo(-L / 4, 0); g.lineTo(-L / 7, -7); g.lineTo(L / 6, -7); g.lineTo(L / 3.4, 0); g.lineTo(L / 2, 2); g.lineTo(L / 2, 9); g.closePath(); } else g.roundRect(-L / 2, 9 - H * 1.5, L, H * 1.5, [3, 6, 2, 2]);
        g.fill(); g.stroke(); g.fillStyle = TEAL; g.fillRect(-L / 2 + 1, 4, L - 2, 3); g.fillStyle = CAR.night > 0.3 ? "#ffd977" : "#8fc3cc";
        if (vehicle === "car") g.fillRect(-L / 8, -5.5, L / 4.4, 5); else for (let x = -L / 2 + 3; x < L / 2 - 5; x += 7) g.fillRect(x, 11 - H * 1.5, 5, H * 0.55);
        for (const x of [-L / 3.2, L / 3.2]) { g.fillStyle = "#26201b"; g.beginPath(); g.arc(x, 9.5, 3.6, 0, 6.283); g.fill(); g.fillStyle = "#c9c2b4"; g.beginPath(); g.arc(x, 9.5, 1.4, 0, 6.283); g.fill(); }
        g.restore();
    }
    // ── kart zolağı ────────────────────────────────────────────
    const cardW = n => Math.min(96, (STRIP.x1 - STRIP.x0 - 2 * STRIP.cap - 12) / Math.max(1, n));
    const cardX = (i, n) => STRIP.x0 + STRIP.cap + 6 + i * cardW(n);
    const moon = (g, x, y, r, on) => { g.beginPath(); g.arc(x, y, r, 0.6, 5.0); g.quadraticCurveTo(x - r * 0.1, y - r * 0.1, x + r * 0.82, y + r * 0.56); g.closePath(); g.fillStyle = on ? "#2f3f74" : "rgba(63,42,24,.16)"; g.fill(); };
    function drawStrip(g, r, st, drag) {
        const n = r.order.length, y = STRIP.y, h = STRIP.h;
        for (const [x, text] of [[STRIP.x0, "Start"], [cardX(n, n) + 0, "Son"]]) { g.fillStyle = "rgba(0,0,0,.25)"; draw.roundRect(g, x + 2, y + 4, STRIP.cap, h, 9); g.fill(); g.fillStyle = "#24504f"; draw.roundRect(g, x, y, STRIP.cap, h, 9); g.fill(); g.fillStyle = "#f4ead0"; g.textAlign = "center"; g.font = draw.font(13, 600); g.fillText(text, x + STRIP.cap / 2, y + 24); g.save(); g.translate(x + STRIP.cap / 2, y + 50); medal(g, START, 0, 0, {scale: 0.85}); g.restore(); g.fillStyle = "#f4ead0"; g.font = draw.font(14, 800); g.fillText("Bakı", x + STRIP.cap / 2, y + 91); }
        r.stops.forEach((s, i) => { if (drag?.id !== s.id) card(g, s, i, cardX(i, n), y, cardW(n) - 7, st, false); });
        if (drag) { const i = r.order.indexOf(drag.id); if (i >= 0) card(g, r.stops[i], i, drag.x - cardW(n) / 2, drag.y - h / 2, cardW(n) - 7, st, true); }
        if (!n) { g.fillStyle = "rgba(255,240,206,.92)"; g.font = draw.font(16, 700); g.textAlign = "left"; g.fillText("Xəritədə bir yerə basın: o, turun dayanacağı olacaq.", STRIP.x0 + STRIP.cap * 2 + 40, y + 60); }
        else if (n < 7) { g.fillStyle = "rgba(255,236,200,.86)"; g.font = draw.font(14, 600); g.textAlign = "left"; const x = cardX(n, n) + STRIP.cap + 22; g.fillText("Kartı sağa-sola çəkin: ardıcıllıq dəyişir.", x, y + 34); g.fillText("Kartı yuxarı çəkin: dayanacaq çıxır.", x, y + 58); g.fillText("Aya basın: gecələrin sayı.", x, y + 82); }
    }
    function card(g, s, i, x, y, w, st, up) {
        const nd = NODES[s.id], sel = st.sel === s.id; g.save(); if (up) { g.translate(x + w / 2, y + STRIP.h / 2); g.rotate(-0.04); g.translate(-x - w / 2, -y - STRIP.h / 2); }
        g.fillStyle = `rgba(0,0,0,${up ? 0.35 : 0.25})`; draw.roundRect(g, x + (up ? 6 : 2), y + (up ? 10 : 4), w, STRIP.h, 8); g.fill();
        g.fillStyle = "#f7ecd0"; draw.roundRect(g, x, y, w, STRIP.h, 8); g.fill(); g.strokeStyle = sel ? TEAL : "rgba(90,58,28,.5)"; g.lineWidth = sel ? 3 : 1; g.stroke();
        g.fillStyle = RED; draw.roundRect(g, x, y, w, 22, [8, 8, 0, 0]); g.fill(); g.fillStyle = "#fff4dc"; g.textAlign = "center"; g.font = draw.font(13, 700); g.fillText(`${i + 1} · ${s.day}-${suffix(s.day)} gün`, x + w / 2, y + 16);
        g.fillStyle = "#33200f"; g.font = draw.font(14, 800); g.fillText(nd.name, x + w / 2, y + 41);
        const bw = w - 18, k = s.score; g.fillStyle = "rgba(63,42,24,.16)"; draw.roundRect(g, x + 9, y + 49, bw, 7, 3.5); g.fill(); g.fillStyle = k > 0.75 ? "#3f7f4c" : k > 0.5 ? GOLD : RED; draw.roundRect(g, x + 9, y + 49, Math.max(7, bw * k), 7, 3.5); g.fill();
        for (let m = 0; m < 3; m++) moon(g, x + w / 2 + (m - 1) * 23, y + 80, 9, m < s.nights);
        if (s.forced) { g.fillStyle = "#8a4b12"; g.font = draw.font(13, 700); g.fillText("məcburi", x + w / 2, y + 102); }
        g.restore();
    }
    const suffix = n => ["cü", "ci", "ci", "cü", "cü", "ci", "cı", "ci", "ci", "cu"][n % 10 === 0 ? (n === 10 ? 9 : n === 20 ? 1 : 9) : n % 10];

    // ── yol dəftəri ────────────────────────────────────────────
    function paper(g) {
        const {x, y, w, h} = BOOK; g.fillStyle = "rgba(0,0,0,.3)"; draw.roundRect(g, x + 5, y + 7, w, h, 8); g.fill(); g.fillStyle = "#fbf5e4"; draw.roundRect(g, x, y, w, h, 8); g.fill();
        g.strokeStyle = "rgba(70,110,130,.13)"; g.lineWidth = 1; g.beginPath(); for (let yy = y + 46; yy < y + h - 8; yy += 22) { g.moveTo(x + 26, yy); g.lineTo(x + w - 10, yy); } g.stroke();
        for (let yy = y + 20; yy < y + h - 10; yy += 27) { g.fillStyle = "#3b2a1d"; g.beginPath(); g.arc(x + 11, yy, 4, 0, 6.283); g.fill(); g.strokeStyle = "#a9a49b"; g.lineWidth = 2.4; g.beginPath(); g.arc(x + 3, yy - 2, 9, -0.6, 2.2); g.stroke(); }
    }
    const title = (g, t, y) => { g.fillStyle = TEAL; g.font = draw.font(15, 800); g.textAlign = "left"; g.fillText(t, BOOK.x + 32, y); };
    function drawBook(g, r, st, algo) {
        paper(g); const L = BOOK.x + 32, R = BOOK.x + BOOK.w - 18;
        title(g, "Yorğunluq, günlər üzrə", 44);
        const cy = 58, ch = 118, cx = L + 26, cw = R - cx, days = Math.max(1, r.days), X = d => cx + (cw * d) / days, Y = f => cy + ch - (ch * f) / 100;
        g.fillStyle = "rgba(184,50,42,.12)"; g.fillRect(cx, cy, cw, ch * 0.4);
        for (let d = 0; d < days; d++) { g.fillStyle = "rgba(47,63,116,.09)"; g.fillRect(X(d + 0.5), cy, cw / days / 2, ch); if (days < 15) { g.fillStyle = "#6b5138"; g.font = draw.font(13, 600); g.textAlign = "center"; g.fillText(d + 1, X(d + 0.25), cy + ch + 15); } }
        g.fillStyle = "#6b5138"; g.font = draw.font(13, 600); g.textAlign = "right"; for (const v of [0, 60, 100]) g.fillText(v, cx - 5, Y(v) + 4);
        g.strokeStyle = "rgba(63,42,24,.55)"; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy + ch); g.lineTo(cx + cw, cy + ch); g.stroke();
        if (r.order.length) { g.beginPath(); r.curve.forEach(([d, f], i) => (i ? g.lineTo(X(d), Y(f)) : g.moveTo(X(d), Y(f)))); g.strokeStyle = RED; g.lineWidth = 2.6; g.lineJoin = "round"; g.stroke(); g.fillStyle = TEAL; g.beginPath(); g.arc(X(Math.min(days, CAR.t)), Y(CAR.f), 5.5, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); }
        // üç üsul
        title(g, "Yolun uzunluğu", 224); const top = Math.max(1, st.km, ...Object.values(algo).filter(Boolean)), rows = [["Sizin yol", r.order.length ? st.km : null, RED], ["Ən yaxın qonşu", algo.nn, GOLD], ["2-opt", algo.opt, "#5c7f3a"], ["Dəqiq optimum", algo.exact, TEAL]];
        rows.forEach(([name, v, col], i) => { const y = 236 + i * 25; g.fillStyle = INK; g.font = draw.font(13, 700); g.textAlign = "left"; g.fillText(name, L, y + 14); const bx = L + 112, bw = R - bx - 66; g.fillStyle = "rgba(63,42,24,.1)"; draw.roundRect(g, bx, y + 3, bw, 14, 4); g.fill(); if (v) { g.fillStyle = col; draw.roundRect(g, bx, y + 3, Math.max(6, (bw * v) / top), 14, 4); g.fill(); } g.fillStyle = v ? INK : "#7c674e"; g.textAlign = "right"; g.fillText(v ? `${Math.round(v)} km` : "?", R, y + 15); });
        place(g, st, L, R, r);
    }
    function place(g, st, L, R, r) {
        const id = st.sel, nd = NODES[id], c = capacity(id), m = st.month, s = r.stops.find(q => q.id === id), v = visitors(id, m) + st.group, x = load(id, m, st.group), shut = isClosed(id, m);
        g.strokeStyle = "rgba(63,42,24,.3)"; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(L, 350); g.lineTo(R, 350); g.stroke(); g.setLineDash([]);
        medal(g, id, L + 20, 380, {on: true}); g.fillStyle = "#33200f"; g.textAlign = "left"; g.font = draw.font(18, 800); g.fillText(nd.name, L + 46, 378); g.font = draw.font(13, 600); g.fillStyle = INK; g.fillText(`${MONTHS[m - 1]}, günorta ${fmt(noon(id, m), 0).replace("-", "−")} °C`, L + 46, 396);
        g.textAlign = "right"; g.fillStyle = shut ? RED : TEAL; g.font = draw.font(14, 800); g.fillText(shut ? "yol qar altında" : s ? `təəssürat ${fmt(100 * s.score, 0)}` : `cazibə ${nd.a}`, R, 378);
        // il boyu axın və tutum
        const bx = L, bw = (R - L) / 12, by = 516, bh = 92, max = Math.max(c.rcc * 1.15, ...MONTHS.map((_, i) => visitors(id, i + 1) + st.group));
        MONTHS.forEach((name, i) => { const q = visitors(id, i + 1) + st.group, hh = (bh * q) / max, over = q > c.rcc, off = isClosed(id, i + 1); g.fillStyle = off ? "rgba(77,127,168,.35)" : over ? RED : "#6f9a78"; g.globalAlpha = i + 1 === m ? 1 : 0.5; g.fillRect(bx + i * bw + 3, by - hh, bw - 6, hh); g.globalAlpha = 1; g.fillStyle = i + 1 === m ? "#33200f" : "#6b5138"; g.font = draw.font(13, i + 1 === m ? 800 : 600); g.textAlign = "center"; g.fillText(i + 1, bx + i * bw + bw / 2, by + 15); if (i + 1 === m) { g.strokeStyle = "#33200f"; g.lineWidth = 1.5; g.strokeRect(bx + i * bw + 2, by - hh - 1, bw - 4, hh + 1); } });
        const cy = by - (bh * c.rcc) / max; g.strokeStyle = RED; g.lineWidth = 2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(L, cy); g.lineTo(R, cy); g.stroke(); g.setLineDash([]);
        g.fillStyle = "#8f231c"; g.font = draw.font(13, 700); g.textAlign = "left"; const lab = `tutum ${Math.round(c.rcc)} nəfər/gün`; const tw = g.measureText(lab).width; g.fillStyle = "rgba(251,245,228,.9)"; g.fillRect(L, cy - 18, tw + 6, 15); g.fillStyle = "#8f231c"; g.fillText(lab, L + 2, cy - 6);
        g.fillStyle = INK; g.font = draw.font(13, 600); g.fillText(`Bu ay gündə ${v} nəfər, tutumun ${Math.round(100 * x)} %-i`, L, 551); g.fillText(`(${c.A} / ${c.a}) · (${c.H} / ${c.t}) · ${fmt(c.cf)} = ${Math.round(c.rcc)}`, L, 572);
    }
    function legAt(p) { let best = -1, bd = 11; lines.forEach((l, i) => l.pts.forEach(q => { const d = Math.hypot(q[0] - p.x, q[1] - p.y); if (d < bd) { bd = d; best = i; } })); return best; }
    function pinAt(p, r = PIN_R + 5) { let b = null, bd = r; for (const id of Object.keys(LABEL)) { const [x, y] = at(id), d = Math.hypot(x - p.x, y - p.y); if (d < bd) { bd = d; b = id; } } return b; }
    return {back, setRoute, advance, restart() { clock = 0; }, drawRoute, drawPins, drawCar, drawStrip, drawBook, legAt, pinAt, cardW, cardX, car: CAR, nearNax: p => Math.hypot(p.x - NAXCIVAN[0], p.y - NAXCIVAN[1]) < 20};
}
