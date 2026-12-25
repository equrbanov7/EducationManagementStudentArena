// Muzeydə oğurluq: ölçmə masası. Solda isti mərhələli mikroskop (şüşənin sındırma əmsalı), sağda soyuyan lampa və giriş jurnalı.
import * as M from "./det_museum_model.js";

export const VIEW = {x: 246, y: 312, r: 186}, RAIL = {x0: 74, x1: 418, y: 572}, LIST = {x: 460, y: 104, w: 196, h: 48, gap: 54}, PLOT = {x0: 776, x1: 1166, y0: 92, y1: 420, t0: 1220, t1: 1360, T0: 15, T1: 70};
export const BTN = {note: {x: 460, y: 440, w: 196, h: 42}, read: {x: 890, y: 620, w: 140, h: 42}, time: {x: 1040, y: 620, w: 130, h: 42}};
export const inside = (b, p) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
export const railT = x => Math.round(2 * (M.OIL.min + (M.OIL.max - M.OIL.min) * Math.max(0, Math.min(1, (x - RAIL.x0) / (RAIL.x1 - RAIL.x0))))) / 2;
const railX = T => RAIL.x0 + (RAIL.x1 - RAIL.x0) * (T - M.OIL.min) / (M.OIL.max - M.OIL.min);
export const PX = t => PLOT.x0 + (PLOT.x1 - PLOT.x0) * (t - PLOT.t0) / (PLOT.t1 - PLOT.t0), PY = T => PLOT.y1 - (PLOT.y1 - PLOT.y0) * (T - PLOT.T0) / (PLOT.T1 - PLOT.T0);
export const plotT = x => PLOT.t0 + (PLOT.t1 - PLOT.t0) * (x - PLOT.x0) / (PLOT.x1 - PLOT.x0), plotDeg = y => PLOT.T0 + (PLOT.T1 - PLOT.T0) * (PLOT.y1 - y) / (PLOT.y1 - PLOT.y0);
export const HK = 1352;                                                          // əyrinin sağ dəstəyinin vaxtı

export function createBench(kit) {
    const {fmt} = kit, F = kit.draw.font, SHAPES = {};
    const text = (g, s, x, y, size = 14, col = "#e8edf0", align = "left", w = 600) => { g.font = F(size, w); g.textAlign = align; g.fillStyle = col; g.fillText(s, x, y); };
    const box = (g, x, y, w, h, r, f, s) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (f) { g.fillStyle = f; g.fill(); } if (s) { g.strokeStyle = s; g.lineWidth = 1.5; g.stroke(); } };
    const button = (g, b, label, on, kind) => { const k = g.createLinearGradient(0, b.y, 0, b.y + b.h); (kind === "red" ? ["#c8443b", "#8f2620"] : on ? ["#f0cd74", "#b98a35"] : ["#4b545c", "#353c43"]).forEach((c, i) => k.addColorStop(i, c)); box(g, b.x, b.y, b.w, b.h, 9, k, "rgba(255,255,255,.28)"); text(g, label, b.x + b.w / 2, b.y + b.h / 2 + 5, 14, kind === "red" ? "#fff" : on ? "#2a1b04" : "#c6ced4", "center", 800); };
    const base = document.createElement("canvas"); base.width = 1800; base.height = 1080;
    { const g = base.getContext("2d"); g.scale(1.5, 1.5); let k = g.createLinearGradient(0, 0, 0, 720); k.addColorStop(0, "#1b2429"); k.addColorStop(0.72, "#2a363c"); k.addColorStop(0.721, "#5a3c26"); k.addColorStop(1, "#3a2414"); g.fillStyle = k; g.fillRect(0, 0, 1200, 720); const r = M.rng(9); for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(20,8,0,${0.05 + r() * 0.13})`; const y = 522 + r() * 198; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(400, y + r() * 8, 800, y - r() * 8, 1200, y + r() * 6); g.stroke(); }
        k = g.createRadialGradient(560, 120, 20, 560, 160, 620); k.addColorStop(0, "rgba(255,214,140,.20)"); k.addColorStop(1, "rgba(255,214,140,0)"); g.fillStyle = k; g.fillRect(0, 0, 1200, 720);
        // mikroskopun halqası
        g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.ellipse(VIEW.x + 6, 520, 200, 16, 0, 0, 6.283); g.fill(); k = g.createLinearGradient(50, 120, 440, 520); k.addColorStop(0, "#7b858c"); k.addColorStop(0.5, "#2b3136"); k.addColorStop(1, "#5b656c"); g.fillStyle = k; g.beginPath(); g.arc(VIEW.x, VIEW.y, VIEW.r + 20, 0, 6.283); g.fill(); g.strokeStyle = "#0c0f11"; g.lineWidth = 4; g.beginPath(); g.arc(VIEW.x, VIEW.y, VIEW.r + 3, 0, 6.283); g.stroke();
        for (let i = 0; i < 60; i++) { const a = i * Math.PI / 30, q = i % 5 ? 12 : 8; g.strokeStyle = "rgba(230,240,245,.55)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(VIEW.x + Math.cos(a) * (VIEW.r + q), VIEW.y + Math.sin(a) * (VIEW.r + q)); g.lineTo(VIEW.x + Math.cos(a) * (VIEW.r + 16), VIEW.y + Math.sin(a) * (VIEW.r + 16)); g.stroke(); }
        // vaxt vərəqi
        g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(684, 70, 508, 510); g.fillStyle = "#f4ecd8"; g.fillRect(678, 62, 508, 510); g.strokeStyle = "rgba(150,110,60,.22)"; g.lineWidth = 1; for (let t = 1220; t <= 1360; t += 10) { g.beginPath(); g.moveTo(PX(t), PLOT.y0); g.lineTo(PX(t), 556); g.stroke(); } for (let T = 20; T <= 70; T += 10) { g.beginPath(); g.moveTo(PLOT.x0, PY(T)); g.lineTo(PLOT.x1, PY(T)); g.stroke(); text(g, String(T), PLOT.x0 - 8, PY(T) + 5, 13, "#5a4630", "right"); }
        for (let t = 1230; t <= 1350; t += 30) text(g, M.clock(t), PX(t), PLOT.y1 + 20, 13, "#5a4630", "center"); text(g, "Lampanın soyuması, °C", PLOT.x0, 84, 14, "#3a2a18", "left", 800); }
    const shape = id => (SHAPES[id] ??= (() => { const r = M.rng(id.charCodeAt(0) * 71 + id.charCodeAt(1) * 17), n = 7, p = []; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r() * 0.5, d = 62 + r() * 56; p.push([Math.cos(a) * d * 1.15, Math.sin(a) * d * 0.85]); } return p; })());

    function micro(g, c, o) {                                                     // o: {id, T, rel, done, hot, time}
        const {x, y, r} = VIEW, rel = o.rel; g.save(); g.beginPath(); g.arc(x, y, r, 0, 6.283); g.clip();
        const k = g.createRadialGradient(x - 20, y - 30, 20, x, y, r); k.addColorStop(0, "#fff3cf"); k.addColorStop(0.7, "#e8c98b"); k.addColorStop(1, "#8b6a36"); g.fillStyle = k; g.fillRect(x - r, y - r, 2 * r, 2 * r);
        for (let i = 0; i < 7; i++) { const u = (o.time * 6 * (1 + i % 3) + i * 83) % 420 - 210, v = Math.sin(o.time * 0.3 + i * 2) * 26 + (i - 3) * 48; g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 1.2; g.beginPath(); g.arc(x + u, y + v, 3 + i % 3 * 2, 0, 6.283); g.stroke(); }
        if (o.id) {
            const pts = shape(o.id), a = Math.abs(rel), path = s => { g.beginPath(); pts.forEach(([u, v], i) => (i ? g.lineTo(x + u * s, y + v * s) : g.moveTo(x + u * s, y + v * s))); g.closePath(); }; g.lineJoin = "round";
            path(1); g.fillStyle = rel > 0 ? `rgba(255,252,236,${0.42 * a})` : `rgba(70,46,14,${0.34 * a})`; g.fill();
            g.lineWidth = 2 + 7 * a; g.strokeStyle = `rgba(46,28,6,${Math.min(1, 0.95 * a + (a > 0.04 ? 0.06 : 0))})`; path(1); g.stroke();
            g.lineWidth = 2 + 3 * a; g.strokeStyle = `rgba(255,255,255,${Math.min(1, a * 1.5)})`; path(rel > 0 ? 0.9 - 0.03 * a : 1.1 + 0.03 * a); g.stroke();
            g.lineWidth = 1.2; g.strokeStyle = `rgba(46,28,6,${0.6 * a})`; g.beginPath(); g.moveTo(x + pts[0][0] * 0.8, y + pts[0][1] * 0.8); g.lineTo(x + pts[3][0] * 0.7, y + pts[3][1] * 0.7); g.moveTo(x + pts[1][0] * 0.7, y + pts[1][1] * 0.7); g.lineTo(x + pts[5][0] * 0.7, y + pts[5][1] * 0.7); g.stroke();
        } else { text(g, "Qırıq hələ tapılmayıb.", x, y - 6, 16, "#4a3210", "center", 700); text(g, "Onu zalda böyüdücü ilə axtarın.", x, y + 20, 14, "#4a3210", "center"); }
        g.strokeStyle = "rgba(60,36,8,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke(); const s = g.createRadialGradient(x, y, r * 0.75, x, y, r); s.addColorStop(0, "rgba(0,0,0,0)"); s.addColorStop(1, "rgba(0,0,0,.55)"); g.fillStyle = s; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore();
        // qızdırıcı sürgü
        const {x0, x1, y: ry} = RAIL, hx = railX(o.T), kk = g.createLinearGradient(x0, 0, x1, 0); kk.addColorStop(0, "#4d8fc4"); kk.addColorStop(0.5, "#e2b34e"); kk.addColorStop(1, "#d2452f"); box(g, x0 - 16, ry - 44, x1 - x0 + 32, 122, 12, "#20282d", "rgba(255,255,255,.18)"); box(g, x0, ry - 5, x1 - x0, 10, 5, kk);
        for (let T = 30; T <= 90; T += 20) text(g, `${T}°`, railX(T), ry - 22, 13, "#aeb9c0", "center"); g.fillStyle = "rgba(0,0,0,.5)"; g.beginPath(); g.arc(hx + 1, ry + 3, 17, 0, 6.283); g.fill(); const h = g.createRadialGradient(hx - 5, ry - 6, 2, hx, ry, 17); h.addColorStop(0, "#fff"); h.addColorStop(1, o.hot ? "#f0cd74" : "#9aa5ac"); g.fillStyle = h; g.beginPath(); g.arc(hx, ry, 16, 0, 6.283); g.fill();
        box(g, x0, ry + 28, 150, 38, 6, "#0d1a14"); box(g, x0 + 162, ry + 28, x1 - x0 - 162, 38, 6, "#0d1a14"); text(g, `${fmt(o.T, 1)} °C`, x0 + 75, ry + 54, 20, "#8ff0bd", "center", 700); text(g, `yağ: n = ${fmt(M.oilN(o.T), 4)}`, x0 + 162 + (x1 - x0 - 162) / 2, ry + 53, 17, "#8ff0bd", "center", 700);
    }
    function list(g, items, cur, hot) {                                          // items: [{id, name, n, lock}]
        text(g, "Şüşə nümunələri", LIST.x, LIST.y - 14, 15, "#f2e3bf", "left", 800);
        items.forEach((it, i) => { const y = LIST.y + i * LIST.gap, on = it.id === cur; box(g, LIST.x, y, LIST.w, LIST.h, 9, on ? "#f3dfae" : hot === i ? "#46535b" : "#313c43", on ? "#fff3cf" : "rgba(255,255,255,.18)"); g.fillStyle = it.lock ? "#5b666d" : "#a9dcd6"; g.beginPath(); g.moveTo(LIST.x + 12, y + 32); g.lineTo(LIST.x + 20, y + 13); g.lineTo(LIST.x + 32, y + 22); g.lineTo(LIST.x + 27, y + 34); g.fill(); text(g, it.name, LIST.x + 42, y + 20, 13, on ? "#2b1c06" : "#eef3f5", "left", 700); text(g, it.lock ? "hələ tapılmayıb" : it.n != null ? `n = ${fmt(it.n, 4)}` : "ölçülməyib", LIST.x + 42, y + 38, 13, on ? "#6a4708" : it.n != null ? "#8ff0bd" : "#b4c0c7", "left", 600); });
    }
    function lamp(g, c, o) {                                                      // o: {pts, t0, k, hot, ok, live, time, noteOn}
        const L = c.lamp; g.save(); g.beginPath(); g.rect(PLOT.x0, PLOT.y0 - 4, PLOT.x1 - PLOT.x0, PLOT.y1 - PLOT.y0 + 8); g.clip(); g.strokeStyle = "rgba(60,110,160,.6)"; g.setLineDash([6, 5]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(PLOT.x0, PY(L.Ta)); g.lineTo(PLOT.x1, PY(L.Ta)); g.stroke(); g.setLineDash([]);
        g.strokeStyle = o.ok ? "#2c8a55" : "#c0392b"; g.lineWidth = 3; g.beginPath(); for (let t = PLOT.t0; t <= PLOT.t1; t += 1) g.lineTo(PX(t), PY(M.cool(t, o.t0, o.k, L.T0, L.Ta))); g.stroke(); g.restore();
        g.strokeStyle = "rgba(192,57,43,.75)"; g.lineWidth = 1.6; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(PX(o.t0), PY(L.T0)); g.lineTo(PX(o.t0), 556); g.stroke(); g.setLineDash([]);
        for (const p of o.pts) { g.fillStyle = "#1f5f8f"; g.beginPath(); g.arc(PX(p.t), PY(p.T), 5, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.stroke(); }
        const grip = (x, y, on, dir) => { g.fillStyle = on ? "#ffd257" : "#fff"; g.strokeStyle = "#c0392b"; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 13, 0, 6.283); g.fill(); g.stroke(); g.lineWidth = 2; g.beginPath(); if (dir) { g.moveTo(x, y - 6); g.lineTo(x, y + 6); g.moveTo(x - 3, y - 3); g.lineTo(x, y - 6); g.lineTo(x + 3, y - 3); g.moveTo(x - 3, y + 3); g.lineTo(x, y + 6); g.lineTo(x + 3, y + 3); } else { g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.moveTo(x - 3, y - 3); g.lineTo(x - 6, y); g.lineTo(x - 3, y + 3); g.moveTo(x + 3, y - 3); g.lineTo(x + 6, y); g.lineTo(x + 3, y + 3); } g.stroke(); };
        grip(PX(o.t0), PY(L.T0), o.hot === "t0"); grip(PX(HK), PY(M.cool(HK, o.t0, o.k, L.T0, L.Ta)), o.hot === "k", true);
        { const far = PX(o.t0) > 1000; text(g, `lampa söndü: ${M.clock(o.t0)}`, PX(o.t0) + (far ? -20 : 20), PY(L.T0) - 12, 14, "#9d2a1f", far ? "right" : "left", 800); }; text(g, `zalın havası ${fmt(L.Ta, 1)} °C`, PLOT.x1 - 4, PY(L.Ta) + 17, 13, "#2f5f8d", "right", 700);
        text(g, "Zalda kim olub (giriş jurnalı)", PLOT.x0, 462, 13, "#3a2a18", "left", 800);
        c.people.forEach((p, i) => { const y = 470 + i * 22; text(g, p.name, PLOT.x0 - 8, y + 14, 13, "#3a2a18", "right", 700); box(g, PX(p.from), y + 2, PX(p.to) - PX(p.from), 15, 4, ["#3d7ea6", "#b0793a", "#6f8f4e", "#8d5a86"][i]); });
        // lampa və termometr
        const cx = 742, now = o.live; box(g, 678, 588, 508, 116, 12, "#20282d", "rgba(255,255,255,.18)"); g.fillStyle = "#6b747b"; g.fillRect(cx - 5, 590, 10, 18); const heat = now ? (now - L.Ta) / (L.T0 - L.Ta) : 0.3, k = g.createLinearGradient(cx - 34, 0, cx + 34, 0); k.addColorStop(0, "#6a4d22"); k.addColorStop(0.4, "#e3bd6a"); k.addColorStop(1, "#5c4119"); g.fillStyle = k; g.beginPath(); g.moveTo(cx - 14, 606); g.lineTo(cx + 14, 606); g.lineTo(cx + 34, 652); g.lineTo(cx - 34, 652); g.fill(); g.fillStyle = `rgba(255,${120 + 40 * heat},60,${0.15 + 0.4 * heat})`; g.beginPath(); g.ellipse(cx, 652, 32, 7, 0, 0, 6.283); g.fill();
        for (let i = 0; i < 3; i++) { g.strokeStyle = `rgba(255,200,140,${0.3 * heat})`; g.lineWidth = 2; g.beginPath(); for (let j = 0; j < 9; j++) g.lineTo(cx - 20 + i * 20 + Math.sin(j * 0.9 + o.time * 3 + i) * 4, 662 + j * 3.6); g.stroke(); }
        box(g, 794, 604, 84, 40, 6, "#0d1a14"); text(g, now ? `${fmt(now, 1)}°` : "--,-°", 836, 632, 21, "#ffb3a0", "center", 700); text(g, o.pts.length ? M.clock(o.pts[o.pts.length - 1].t) : "", 836, 664, 14, "#cfd8dd", "center", 700); text(g, `İşləyəndə ${fmt(L.T0, 0)} °C idi, vitrin açılanda sönüb`, 890, 690, 13, "#cfd8dd");
        button(g, BTN.read, `Ölç (${o.pts.length}/${M.READS})`, o.pts.length < M.READS); button(g, BTN.time, "Vaxtı yaz", o.pts.length >= 4);
    }
    return {base, micro, list, lamp, button, text, box};
}
