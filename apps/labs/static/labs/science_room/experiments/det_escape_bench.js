// «Kilidli otaq» — yaxın planlar, 1-ci hissə: güzgülər və rəsm, qollu tərəzi, su silindri ilə dinamometr.
import {FILTERS, GEMS, LAMP, METALS, MIRROR_L, NOTCHES, TARGET, WEIGHTS, mirrorSeg, paintDots, seen} from "./det_escape_model.js";
import {C} from "./det_escape_room.js";

export const PIV = {x: 600, y: 236}, NP = 46, ROPE = 74;                       // tərəzi: dayaq, deşiklərin addımı (px)
export const TANK = {x: 545, y: 620, w: 143, top: 352, s: 20, surf: 420};      // silindr: 1 sm = 20 px, 400 ml → surf
export const REC = {x: 742, y: 452, w: 214, h: 46};
export const filterSpot = k => ({x: 846 + ["none", "red", "green", "blue"].indexOf(k) * 88, y: 592, r: 27});
export const trayX = i => 830 + i * 92;
/** Deşiyin səhnədəki yeri. side: −1 sol, +1 sağ. */
export function notchAt(n, side, a) { const d = side * n * NP; return {x: PIV.x + Math.cos(a) * d, y: PIV.y + Math.sin(a) * d}; }

export function createBench(kit, P, L) {
    const {draw, fx} = kit, {roundRect} = draw, {mix, rgba} = fx, {text} = L;
    const back = P.bake(1200, 720, g => { const q = g.createLinearGradient(0, 0, 0, 720); q.addColorStop(0, "#14231f"); q.addColorStop(1, "#22403a"); g.fillStyle = q; g.fillRect(0, 0, 1200, 720); g.strokeStyle = "rgba(200,215,160,.05)"; g.lineWidth = 2; for (let y = 30, r = 0; y < 640; y += 78, r++) for (let x = (r % 2) * 54; x < 1240; x += 108) { g.beginPath(); g.moveTo(x, y - 29); g.bezierCurveTo(x + 29, y - 15, x + 15, y + 15, x, y + 29); g.bezierCurveTo(x - 15, y + 15, x - 29, y - 15, x, y - 29); g.stroke(); } }, 1);
    const table = P.bake(1200, 720, g => { P.wood(g, 0, 604, 1200, 60, "#74452b", {along: "x", seed: 201}); g.fillStyle = "rgba(255,225,170,.22)"; g.fillRect(0, 604, 1200, 2); }, 1);
    const lampLight = (g, x, y, r, a = 0.3) => { const w = g.createRadialGradient(x, y, 5, x, y, r); w.addColorStop(0, `rgba(255,214,140,${a})`); w.addColorStop(1, "rgba(255,190,90,0)"); g.fillStyle = w; g.fillRect(0, 0, 1200, 646); };

    // ── 1. işıq, güzgülər, rəsm ───────────────────────────────────────────
    const felt = P.bake(1200, 720, g => {
        g.drawImage(back, 0, 0); P.wood(g, 14, 62, 748, 594, "#6a3c25", {r: 8, along: "x", seed: 211}); const q = g.createRadialGradient(300, 420, 60, 380, 360, 520); q.addColorStop(0, "#1f5a47"); q.addColorStop(1, "#0f2f27"); g.fillStyle = q; roundRect(g, 32, 78, 712, 564, 6); g.fill();
        const r = i => ((i * 7919) % 997) / 997; for (let i = 0; i < 900; i++) { g.fillStyle = i % 2 ? "rgba(255,255,255,.025)" : "rgba(0,0,0,.06)"; g.fillRect(34 + r(i) * 706, 80 + r(i * 3 + 1) * 558, 2, 2); }
        P.wood(g, 806, 78, 352, 432, "#a87b34", {r: 5, seed: 212, grain: 0.12}); g.strokeStyle = "#f5dc96"; g.lineWidth = 3; g.strokeRect(816, 88, 332, 412); g.strokeStyle = "rgba(70,40,8,.7)"; g.strokeRect(826, 98, 312, 392);
        P.brass(g, 822, 517, 320, 36, 5);
    });
    const arts = new Map();
    /** Rəsmin seçilmiş işıqda görünən surəti; işıq düşməyəndə demək olar qaranlıqdır. */
    function painting(c, filter, lit) {
        const key = `${c.dots}|${c.key}|${filter}|${lit}`; if (arts.has(key)) return arts.get(key); if (arts.size > 9) arts.clear();
        const gain = lit ? (filter === "none" ? 1.02 : 1.16) : 0.1; const tint = lit && filter !== "none" ? 0.3 : 0, art = P.bake(300, 380, g => { g.fillStyle = lit ? "#0b0908" : "#070605"; g.fillRect(0, 0, 300, 380); for (const d of paintDots(c)) { const raw = seen(d.refl, lit ? filter : "none"), top = Math.max(...raw), v = raw.map(x => Math.round(255 * Math.min(1, Math.pow(x + tint * top * top, 1.15) * gain))); g.fillStyle = `rgb(${v[0]},${v[1]},${v[2]})`; g.beginPath(); g.arc(d.x, d.y, d.r, 0, 6.284); g.fill(); } }, 2);
        arts.set(key, art); return art;
    }
    function light(g, S) {
        const {room, trace, t} = S, c = room.light, col = FILTERS[S.filter].color; g.drawImage(felt, 0, 0, 1200, 720);
        for (const b of c.blocks) { draw.shadow(g, b.x + b.w / 2 + 6, b.y + b.h, b.w * 1.6, 0.5); if (b.kind === "books") { P.wood(g, b.x, b.y, b.w, b.h, "#6d2f2a", {r: 3, seed: 221, grain: 0.04}); g.fillStyle = "#e9d9b5"; g.fillRect(b.x + b.w - 6, b.y + 3, 5, b.h - 6); P.wood(g, b.x + 6, b.y + 12, b.w - 16, b.h - 28, "#2c4c66", {r: 3, seed: 222, grain: 0.04}); g.strokeStyle = "rgba(240,205,124,.6)"; g.lineWidth = 1.5; g.strokeRect(b.x + 13, b.y + 20, b.w - 30, b.h - 44); } else { P.brass(g, b.x, b.y, b.w, b.h, 8); P.ball(g, b.x + 24, b.y + b.h / 2, 17, "#34507a", "#060c18"); g.fillStyle = "#4b2b18"; roundRect(g, b.x + 48, b.y + 12, 28, 26, 4); g.fill(); } }
        if (!S.found.filters) for (const k of ["red", "green", "blue"]) { const s = filterSpot(k); g.strokeStyle = "rgba(255,226,160,.4)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 6.284); g.stroke(); g.setLineDash([]); }
        // güzgülərin altlığı
        c.mirrors.forEach((m, i) => { draw.shadow(g, m.x + 5, m.y + 8, 150, 0.5); P.ball(g, m.x, m.y, 50, "#a9813f", "#3d290f"); g.fillStyle = "rgba(18,12,6,.62)"; g.beginPath(); g.arc(m.x, m.y, 43, 0, 6.284); g.fill(); g.strokeStyle = "rgba(240,210,140,.55)"; g.lineWidth = 1.2; g.beginPath(); for (let a = 0; a < 36; a++) { const q = a * Math.PI / 18, r = a % 3 ? 45 : 42; g.moveTo(m.x + Math.cos(q) * r, m.y + Math.sin(q) * r); g.lineTo(m.x + Math.cos(q) * 49, m.y + Math.sin(q) * 49); } g.stroke(); text(g, `${i + 1}`, m.x - 60, m.y - 44, 17, "#f3dcae"); });
        // şüa
        g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round"; g.lineJoin = "round"; for (const [w, a] of [[22, 0.07], [11, 0.16], [4, 0.75]]) { g.strokeStyle = `rgba(255,232,170,${a + Math.sin(t * 9) * 0.01})`; g.lineWidth = w; g.beginPath(); trace.pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); }
        const e = trace.pts.at(-1), sp = g.createRadialGradient(e[0], e[1], 1, e[0], e[1], 26); sp.addColorStop(0, "rgba(255,240,190,.9)"); sp.addColorStop(1, "rgba(255,210,120,0)"); g.fillStyle = sp; g.fillRect(e[0] - 26, e[1] - 26, 52, 52); g.restore();
        c.mirrors.forEach((m, i) => mirror(g, m, trace.hits.find(h => h.i === i), S.hot === "m" + i, S.grab === i, i));
        // lampa
        draw.shadow(g, LAMP.x - 10, LAMP.y + 30, 120, 0.5); P.ball(g, LAMP.x - 14, LAMP.y, 33, "#3f9468", "#0d3a27"); P.brass(g, LAMP.x + 6, LAMP.y - 13, 26, 26, 4); g.fillStyle = "#fff3c9"; g.fillRect(LAMP.x + 30, LAMP.y - 6, 4, 12); text(g, "Lampa", LAMP.x - 8, LAMP.y - 44, 15, "#f3dcae");
        // dəlik və rəngli şüşə, sonra rəsm
        P.brass(g, 736, TARGET.y - 48, 16, 30, 3); P.brass(g, 736, TARGET.y + 18, 16, 30, 3); if (S.filter !== "none") { g.fillStyle = rgba(col, 0.75); g.fillRect(740, TARGET.y - 19, 8, 38); }
        if (trace.ok) { const y = e[1], cone = g.createLinearGradient(748, 0, 1130, 0); cone.addColorStop(0, rgba(col, 0.55)); cone.addColorStop(1, rgba(col, 0.07)); g.globalCompositeOperation = "lighter"; g.fillStyle = cone; g.beginPath(); g.moveTo(748, y - 6); g.lineTo(832, 104); g.lineTo(1132, 104); g.lineTo(1132, 484); g.lineTo(832, 484); g.lineTo(748, y + 6); g.fill(); g.globalCompositeOperation = "source-over"; }
        g.drawImage(painting(c, S.filter, trace.ok), 832, 104, 300, 380); if (trace.ok) { const gl = g.createRadialGradient(982, 294, 60, 982, 294, 260); gl.addColorStop(0, "rgba(255,255,255,.08)"); gl.addColorStop(1, "rgba(0,0,0,.3)"); g.fillStyle = gl; g.fillRect(832, 104, 300, 380); }
        text(g, `Həqiqəti ${GEMS[c.key]} göstərir`, 982, 541, 18, "#35210a", "center", 800);
        for (const k of ["none", "red", "green", "blue"]) { if (k !== "none" && !S.found.filters) continue; const s = filterSpot(k), on = S.filter === k; if (on) { g.strokeStyle = "#ffe9b0"; g.lineWidth = 3; g.beginPath(); g.arc(s.x, s.y, s.r + 7, 0, 6.284); g.stroke(); } L.lens(g, s.x, s.y - (S.hot === "f" + k ? 2 : 0), s.r, k); text(g, FILTERS[k].label, s.x, s.y + 50, 14, "#f3dcae"); }
    }
    function mirror(g, m, hit, hot, grab, i) {
        const s = mirrorSeg(m), r = m.a * Math.PI / 180, nx = -Math.sin(r), ny = Math.cos(r); g.lineCap = "round"; g.strokeStyle = "rgba(0,0,0,.5)"; g.lineWidth = 12; g.beginPath(); g.moveTo(s.x1 + 3, s.y1 + 4); g.lineTo(s.x2 + 3, s.y2 + 4); g.stroke(); g.strokeStyle = "#6e4c1c"; g.lineWidth = 11; g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(s.x2, s.y2); g.stroke(); g.strokeStyle = "#e9f5fb"; g.lineWidth = 5; g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(s.x2, s.y2); g.stroke();
        for (const q of [[s.x1, s.y1], [s.x2, s.y2]]) P.ball(g, q[0], q[1], hot || grab ? 10 : 8, "#ff9a7a", "#8f2a1b");
        if (!hit) return; g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.4; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(m.x - nx * 72, m.y - ny * 72); g.lineTo(m.x + nx * 72, m.y + ny * 72); g.stroke(); g.setLineDash([]); draw.tag(g, `${kit.fmt(hit.inc, 0)}° = ${kit.fmt(hit.inc, 0)}°`, m.x + [92, 0, 100][i], m.y + [30, -72, 26][i], {bg: "rgba(10,20,16,.85)", color: "#e7f6ee", size: 15, border: "rgba(255,255,255,.25)"});
    }

    // ── 2. qollu tərəzi ───────────────────────────────────────────────────
    function balance(g, S) {
        const {room, pegs, tilt} = S, c = room.balance; g.drawImage(back, 0, 0, 1200, 720); lampLight(g, 600, 160, 620, 0.26); g.drawImage(table, 0, 0, 1200, 720);
        draw.shadow(g, 600, 608, 360, 0.55); P.brass(g, 500, 590, 200, 20, 6); P.brass(g, 540, 574, 120, 18, 5); P.brass(g, 590, PIV.y, 20, 342, 4, true); g.fillStyle = "#f3e6c8"; roundRect(g, 556, 420, 88, 56, 6); g.fill(); g.strokeStyle = C.brassD; g.lineWidth = 2; g.stroke(); g.strokeStyle = "#6b4a18"; g.lineWidth = 1.6; g.beginPath(); for (let i = -4; i <= 4; i++) { const a = Math.PI / 2 + i * 0.05; g.moveTo(600 + Math.cos(a) * 214, PIV.y + Math.sin(a) * 214); g.lineTo(600 + Math.cos(a) * (i ? 206 : 200), PIV.y + Math.sin(a) * (i ? 206 : 200)); } g.stroke();
        g.save(); g.translate(PIV.x, PIV.y); g.rotate(tilt); g.strokeStyle = "#a4281f"; g.lineWidth = 4; g.lineCap = "round"; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 200); g.stroke(); P.wood(g, -NP * 8 - 26, -14, NP * 16 + 52, 28, "#8d5730", {along: "x", r: 9, seed: 231}); g.strokeStyle = "rgba(240,205,124,.75)"; g.lineWidth = 1.6; roundRect(g, -NP * 8 - 22, -10, NP * 16 + 44, 20, 7); g.stroke();
        for (let i = -NOTCHES; i <= NOTCHES; i++) { if (!i) continue; g.fillStyle = "#180d06"; g.beginPath(); g.arc(i * NP, 0, 6, 0, 6.284); g.fill(); text(g, String(Math.abs(i)), i * NP, -22, 15, "#f3dcae"); } g.restore(); P.ball(g, PIV.x, PIV.y, 17, "#f5dc96", "#6b4a18"); text(g, "Deşiklərin arası 5 sm", 600, PIV.y - 74, 16, "#e8cf9d", "center", 650);
        const b = notchAt(c.arm, -1, tilt); hook(g, b.x, b.y, ROPE + 26); chest(g, b.x + S.sway * 8, b.y + ROPE + 26);
        const n = {}; WEIGHTS.forEach((m, i) => { if (!pegs[i] || S.grab === i) return; const p = notchAt(pegs[i], 1, tilt), k = n[pegs[i]] = (n[pegs[i]] || 0) + 1, y = p.y + ROPE + (k - 1) * 74; hook(g, p.x, k === 1 ? p.y : y - 26, k === 1 ? ROPE - 62 : 0); L.weight(g, p.x, y, m, 1); });
        if (S.grab != null) for (let i = 1; i <= NOTCHES; i++) { const p = notchAt(i, 1, tilt); g.strokeStyle = S.drop === i ? "#fff0b8" : "rgba(255,226,160,.45)"; g.lineWidth = S.drop === i ? 4 : 2; g.beginPath(); g.arc(p.x, p.y, 15, 0, 6.284); g.stroke(); }
        P.wood(g, 770, 586, 336, 24, "#4f2d1b", {along: "x", r: 5, seed: 232}); g.fillStyle = "#6e2228"; g.fillRect(780, 582, 316, 6); if (!S.found.weights) text(g, "Daşların yuvası boşdur", 938, 568, 16, "#f3dcae"); else WEIGHTS.forEach((m, i) => { if (!pegs[i] && S.grab !== i) { draw.shadow(g, trayX(i), 583, 70, 0.4); L.weight(g, trayX(i), 583, m, 1); } }); if (S.grab != null) L.weight(g, S.gx, S.gy + 24, WEIGHTS[S.grab], 1.08);
        if (S.level0) draw.tag(g, "Tarazlıq: sol moment = sağ moment", 600, 520, {bg: "#f7e7bf", color: "#3b240a", size: 18});
    }
    function hook(g, x, y, l) { g.strokeStyle = "#d8c79f"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + l); g.stroke(); }
    function chest(g, x, y) { P.wood(g, x - 43, y, 86, 66, "#454b54", {r: 5, seed: 241, grain: 0.08}); P.brass(g, x - 43, y + 18, 86, 9, 1); P.brass(g, x - 9, y, 18, 66, 1, true); P.ball(g, x, y + 35, 11, "#f5dc96", "#5f4013"); text(g, "?", x, y + 41, 17, "#2b1a08", "center", 800); }

    // ── 3. su silindri ────────────────────────────────────────────────────
    function water(g, S) {
        const {room, t, ws, bottom} = S, c = room.water, sy = TANK.surf - ws.sub / 2, x = TANK.x; g.drawImage(back, 0, 0, 1200, 720); lampLight(g, 720, 200, 640, 0.27); g.drawImage(table, 0, 0, 1200, 720);
        // metallar cədvəli
        P.paper(g, 46, 92, 346, 470); text(g, "Metalların sıxlığı", 219, 126, 21, C.ink, "center", 800); text(g, "Rəqəm lövhədə, metalın yanındadır", 219, 150, 14, "#6b4a2a", "center", 600); METALS.forEach((m, i) => { const y = 166 + i * 55; g.fillStyle = i % 2 ? "rgba(120,80,30,.10)" : "rgba(120,80,30,.03)"; g.fillRect(58, y, 322, 53); text(g, m.name, 72, y + 34, 19, C.ink, "left", 750); text(g, `${m.rho} kq/m³`, 304, y + 34, 17, "#4c3015", "right", 650); g.fillStyle = "#3a2413"; roundRect(g, 326, y + 8, 38, 38, 6); g.fill(); text(g, String(c.digits[i]), 345, y + 35, 22, "#ffe2a0"); });
        // dayaq və bloklar
        P.brass(g, 424, 96, 530, 12, 5); P.brass(g, 428, 100, 13, 506, 3, true); g.strokeStyle = "#e9dec4"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, bottom - 118); g.lineTo(x, 124); g.arc(x + 14, 124, 14, Math.PI, -Math.PI / 2); g.lineTo(846, 110); g.arc(846, 124, 14, -Math.PI / 2, 0); g.lineTo(860, 190); g.stroke(); for (const px of [x + 14, 846]) { P.ball(g, px, 124, 14, "#f0cf85", "#6b4a18"); g.fillStyle = "#2b1a08"; g.beginPath(); g.arc(px, 124, 4, 0, 6.284); g.fill(); }
        // silindr, su, fiqur
        draw.shadow(g, x, 624, 230, 0.55); g.fillStyle = "rgba(170,215,230,.10)"; g.fillRect(x - TANK.w / 2, TANK.top, TANK.w, TANK.y - TANK.top); g.save(); g.beginPath(); g.rect(x - TANK.w / 2 + 3, TANK.top - 260, TANK.w - 6, 268 + TANK.y - TANK.top); g.clip(); P.owl(g, x, bottom, 1, "#2a2d33"); const wq = g.createLinearGradient(0, sy, 0, TANK.y); wq.addColorStop(0, "rgba(94,176,212,.50)"); wq.addColorStop(1, "rgba(28,96,140,.62)"); g.fillStyle = wq; g.beginPath(); g.moveTo(x - 72, TANK.y); for (let i = -72; i <= 72; i += 6) g.lineTo(x + i, sy + Math.sin(i * 0.09 + t * 3) * (0.7 + S.ripple * 4)); g.lineTo(x + 72, TANK.y); g.fill(); g.restore();
        if (bottom < TANK.top) P.owl(g, x, bottom, 1, "#2a2d33"); g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(x - 69, sy - 1, 138, 1.8); g.strokeStyle = "rgba(220,242,250,.8)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 80, TANK.top - 6); g.quadraticCurveTo(x - 72, TANK.top, x - 72, TANK.top + 10); g.lineTo(x - 72, TANK.y); g.lineTo(x + 72, TANK.y); g.lineTo(x + 72, TANK.top + 10); g.quadraticCurveTo(x + 72, TANK.top, x + 80, TANK.top - 6); g.stroke(); g.fillStyle = "rgba(255,255,255,.2)"; g.fillRect(x - 62, TANK.top + 16, 7, 236); P.brass(g, x - 86, 616, 172, 12, 4);
        for (let v = 100; v <= 500; v += 10) { const y = TANK.y - v / 2, big = v % 50 === 0; g.strokeStyle = "rgba(240,250,255,.8)"; g.lineWidth = big ? 1.8 : 1; g.beginPath(); g.moveTo(x + 72, y); g.lineTo(x + 72 - (big ? 20 : 10), y); g.stroke(); if (v % 100 === 0) text(g, `${v} ml`, x + 86, y + 5, 15, "#dcecf2", "left", 650); }
        // dinamometr
        const max = ws.air < 1.9 ? 2 : ws.air < 4.8 ? 5 : ws.air < 9.5 ? 10 : 20, a0 = Math.PI * 0.75, X = 860, Y = 290, an = a0 + Math.min(1, S.show / max) * Math.PI * 1.5; P.brass(g, 852, 178, 16, 26, 4, true); P.ball(g, X, Y, 104, "#e8c67c", "#5f4013"); g.fillStyle = "#fbf3df"; g.beginPath(); g.arc(X, Y, 90, 0, 6.284); g.fill(); g.strokeStyle = C.ink; for (let i = 0; i <= 40; i++) { const q = a0 + i / 40 * Math.PI * 1.5, big = i % 8 === 0; g.lineWidth = big ? 2.6 : 1.1; g.beginPath(); g.moveTo(X + Math.cos(q) * 84, Y + Math.sin(q) * 84); g.lineTo(X + Math.cos(q) * (big ? 70 : 77), Y + Math.sin(q) * (big ? 70 : 77)); g.stroke(); if (big) text(g, kit.fmt(max * i / 40), X + Math.cos(q) * 56, Y + Math.sin(q) * 56 + 5, 15, C.ink); }
        g.strokeStyle = "#b3261e"; g.lineWidth = 3.6; g.lineCap = "round"; g.beginPath(); g.moveTo(X - Math.cos(an) * 16, Y - Math.sin(an) * 16); g.lineTo(X + Math.cos(an) * 74, Y + Math.sin(an) * 74); g.stroke(); P.ball(g, X, Y, 9, "#f5dc96", "#5f4013"); g.fillStyle = "#17110b"; roundRect(g, X - 52, 398, 104, 38, 6); g.fill(); g.strokeStyle = C.brass; g.lineWidth = 2; g.stroke(); text(g, `${kit.fmt(S.show, 2)} N`, X, 425, 22, "#ffe29a");
        L.button(g, REC, "Göstəricini yaz", S.hot === "rec"); P.paper(g, 986, 232, 184, 236); text(g, "Qeydlər", 1078, 264, 19, C.ink, "center", 800); [["Havada", S.recs.air], ["Tam suda", S.recs.wet]].forEach(([k, v], i) => { text(g, k, 1002, 302 + i * 84, 16, "#6b4a2a", "left", 650); text(g, v == null ? "—" : `${kit.fmt(v, 2)} N`, 1002, 334 + i * 84, 25, C.ink, "left", 800); });
        if (ws.part === 0 && !S.recs.wet && S.grab == null) { const y = bottom + 24 + Math.sin(t * 3) * 5; draw.arrow(g, x, y - 4, x, y + 26, "#ffe2a0", 4); }
    }
    return {light, balance, water, painting, back, table, lampLight};
}
