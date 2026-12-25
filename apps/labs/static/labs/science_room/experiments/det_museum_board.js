// Muzeydə oğurluq: sübut lövhəsi — zəncir, izlərin kartları, dörd nəfər və qırmızı iplər.
import * as M from "./det_museum_model.js";
import {drawTrace} from "./det_museum_hall.js";

export const CARD = {w: 98, h: 104};
export const slotRect = i => ({x: 16 + i * 236, y: 60, w: 228, h: 142}), TIME = {x: 962, y: 60, w: 222, h: 142}, TRAY = {x: 16, y: 212, w: 1168, h: 128};
export const person = i => ({x: 14 + i * 295, y: 424, w: 287, h: 284}), accuseBtn = i => { const p = person(i); return {x: p.x + 158, y: p.y + 58, w: 116, h: 36}; };

export function createBoard(kit, B) {
    const {text, box} = B, cork = document.createElement("canvas"); cork.width = 1800; cork.height = 1080;
    { const g = cork.getContext("2d"), r = M.rng(77); g.scale(1.5, 1.5); const k = g.createRadialGradient(600, 260, 80, 600, 360, 800); k.addColorStop(0, "#b98a58"); k.addColorStop(0.6, "#94673a"); k.addColorStop(1, "#4c3018"); g.fillStyle = k; g.fillRect(0, 0, 1200, 720); for (let i = 0; i < 5200; i++) { g.fillStyle = r() < 0.5 ? `rgba(60,32,10,${0.1 + r() * 0.2})` : `rgba(255,220,170,${0.06 + r() * 0.14})`; g.fillRect(r() * 1200, r() * 720, 1 + r() * 2.6, 1 + r() * 2); } }
    const paper = (g, x, y, w, h, f = "#f7f0df") => { g.fillStyle = "rgba(30,14,2,.35)"; g.fillRect(x + 3, y + 4, w, h); g.fillStyle = f; g.fillRect(x, y, w, h); };
    const pin = (g, x, y, col = "#d23a32") => { g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(x + 3, y + 4, 6, 4, 0.5, 0, 6.283); g.fill(); const k = g.createRadialGradient(x - 2, y - 3, 1, x, y, 7); k.addColorStop(0, "#ffb9b0"); k.addColorStop(0.5, col); k.addColorStop(1, "#7c1712"); g.fillStyle = k; g.beginPath(); g.arc(x, y, 6.5, 0, 6.283); g.fill(); };

    function frame(g, slots, time, chainOk) {
        g.drawImage(cork, 0, 0, 1200, 720);
        M.STEPS.forEach((s, i) => { const q = slotRect(i); box(g, q.x, q.y, q.w, q.h, 8, chainOk ? "rgba(226,244,220,.5)" : "rgba(255,244,220,.34)", chainOk ? "#2f7a46" : "rgba(70,38,10,.6)"); text(g, s.name, q.x + q.w / 2, q.y + 20, 14, "#2c1804", "center", 800); if (i < 3) { g.fillStyle = "#3a2008"; g.beginPath(); g.moveTo(q.x + q.w + 1, q.y + 74); g.lineTo(q.x + q.w + 8, q.y + 81); g.lineTo(q.x + q.w + 1, q.y + 88); g.fill(); } if (!Object.values(slots).includes(s.id)) { text(g, "izi bura", q.x + q.w / 2, q.y + 78, 14, "#3d2408", "center", 600); text(g, "gətirin", q.x + q.w / 2, q.y + 96, 14, "#3d2408", "center", 600); } });
        box(g, TIME.x, TIME.y, TIME.w, TIME.h, 8, "rgba(255,244,220,.34)", "rgba(70,38,10,.6)"); text(g, "Ölçülmüş vaxt", TIME.x + TIME.w / 2, TIME.y + 20, 14, "#2c1804", "center", 800);
        box(g, TRAY.x, TRAY.y, TRAY.w, TRAY.h, 8, "rgba(50,26,8,.32)", "rgba(40,20,6,.5)");
    }
    /** Kart: izin rəsmi, adı və ölçüsü. (x, y) — sol yuxarı künc. */
    function card(g, c, id, x, y, m, o = {}) {
        g.save(); if (o.lift) { g.translate(x + CARD.w / 2, y + CARD.h / 2); g.rotate(-0.04); g.scale(1.08, 1.08); g.translate(-x - CARD.w / 2, -y - CARD.h / 2); }
        paper(g, x, y, CARD.w, CARD.h, o.on ? "#fff7d6" : "#f7f0df"); if (o.on) { g.strokeStyle = "#d9822b"; g.lineWidth = 3; g.strokeRect(x, y, CARD.w, CARD.h); }
        g.save(); g.beginPath(); g.rect(x + 6, y + 8, CARD.w - 12, 56); g.clip(); g.fillStyle = id === "time" ? "#20303a" : id === "ink" || id === "varnish" ? "#1a0f3c" : id === "box" || id === "lock" ? "#6a4526" : id === "shoe" ? "#7b5534" : "#41655f"; g.fillRect(x + 6, y + 8, CARD.w - 12, 56);
        g.translate(x + CARD.w / 2, y + 36);
        if (id === "time") { g.strokeStyle = "#f0cd74"; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 21, 0, 6.283); g.stroke(); const t = m.t0 ?? 1260; g.beginPath(); g.moveTo(0, 0); let a = (t % 60) / 60 * 6.283 - 1.571; g.lineTo(Math.cos(a) * 16, Math.sin(a) * 16); g.moveTo(0, 0); a = (t % 720) / 720 * 6.283 - 1.571; g.lineTo(Math.cos(a) * 10, Math.sin(a) * 10); g.stroke(); }
        else { const s = {shoe: 0.62, fibre: 1.9, hair: 1.6, glass: 1.8, lock: 1.5, box: 1.05, ink: 1.3}[id] || 1.2; g.scale(s, s); drawTrace(g, id, c); } g.restore();
        text(g, id === "time" ? "Oğurluq" : M.TRACES[id].name, x + CARD.w / 2, y + 80, 13, "#2b1a08", "center", 800); g.font = kit.draw.font(13, 600); g.fillStyle = "#6b3d10"; g.textAlign = "center"; g.fillText(M.value(c, id, m), x + CARD.w / 2, y + 97, CARD.w - 6); pin(g, x + CARD.w / 2, y + 3); g.restore();
    }
    function face(g, look, x, y) {
        const r = M.rng(look + 3), skin = ["#e0b48f", "#d2a07a", "#efc7a4"][Math.floor(r() * 3)], hair = ["#2a1a12", "#4d2f1c", "#1c1c22", "#7a4a26"][Math.floor(r() * 4)], cloth = ["#44586b", "#6b4a52", "#4e6650", "#75603c"][Math.floor(r() * 4)];
        g.save(); g.beginPath(); g.rect(x, y, 62, 74); g.clip(); g.fillStyle = "#c9d3d4"; g.fillRect(x, y, 62, 74); g.fillStyle = cloth; g.beginPath(); g.ellipse(x + 31, y + 80, 30, 24, 0, 0, 6.283); g.fill(); g.fillStyle = skin; g.fillRect(x + 25, y + 46, 12, 14); g.beginPath(); g.ellipse(x + 31, y + 34, 14.5, 18, 0, 0, 6.283); g.fill(); g.fillStyle = hair; const long = o => { g.beginPath(); g.ellipse(x + 31, y + 23, 17, 12, 0, Math.PI, 0); g.fill(); if (o) { g.fillRect(x + 14, y + 22, 5, 28); g.fillRect(x + 43, y + 22, 5, 28); } }; long(false); return {g, long, x, y, r, hair};
    }
    function suspect(g, c, i, m, o) {                                             // o: {links: [id], hot, stamp, target}
        const q = person(i), p = c.people[i]; paper(g, q.x, q.y, q.w, q.h, o.target ? "#fff3c4" : "#f3ead4"); if (o.target) { g.strokeStyle = "#d9822b"; g.lineWidth = 3; g.strokeRect(q.x, q.y, q.w, q.h); }
        g.fillStyle = "#fff"; g.fillRect(q.x + 10, q.y + 14, 70, 82); const f = face(g, p.look, q.x + 14, q.y + 18); if (/^[NLAS]/.test(p.name)) f.long(true); g.fillStyle = "#23160c"; g.beginPath(); g.arc(q.x + 39, q.y + 52, 1.8, 0, 6.283); g.arc(q.x + 51, q.y + 52, 1.8, 0, 6.283); g.fill(); g.strokeStyle = "#23160c"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(q.x + 41, q.y + 62); g.quadraticCurveTo(q.x + 45, q.y + 64, q.x + 50, q.y + 62); g.stroke(); g.restore();
        text(g, p.name, q.x + 90, q.y + 30, 16, "#23160c", "left", 800); text(g, p.role, q.x + 90, q.y + 49, 13, "#5b4326"); text(g, `ip: ${o.links.length}`, q.x + 92, q.y + 82, 14, "#a32a22", "left", 800);
        const b = accuseBtn(i); B.button(g, b, "İttiham et", false, "red");
        M.PROOFS.forEach((id, j) => { const y = q.y + 119 + j * 23, on = o.links.includes(id); if (on) { g.fillStyle = "rgba(210,58,50,.13)"; g.fillRect(q.x + 6, y - 15, q.w - 12, 21); } g.strokeStyle = on ? "#c8352c" : "rgba(80,56,26,.55)"; g.lineWidth = 1.6; g.beginPath(); g.arc(q.x + 18, y - 4.5, 5, 0, 6.283); g.stroke(); if (on) { g.fillStyle = "#c8352c"; g.beginPath(); g.arc(q.x + 18, y - 4.5, 3, 0, 6.283); g.fill(); } text(g, M.trait(c, i, id, m), q.x + 31, y, 14, "#2f2010", "left", 600); });
        pin(g, q.x + 45, q.y + 10);
        if (o.stamp) { g.save(); g.translate(q.x + 178, q.y + 190); g.rotate(-0.2); g.globalAlpha = 0.9; box(g, -100, -26, 200, 52, 6, "rgba(255,246,226,.85)", "#b3261d"); g.lineWidth = 4; g.strokeStyle = "#b3261d"; g.strokeRect(-94, -20, 188, 40); text(g, "SÜBUT OLUNDU", 0, 8, 20, "#b3261d", "center", 900); g.restore(); }
    }
    function string(g, x1, y1, x2, y2, bad, sway) { const mx = (x1 + x2) / 2, my = Math.max(y1, y2) * 0.5 + Math.min(y1, y2) * 0.5 + 26 + sway; g.lineCap = "round"; g.strokeStyle = "rgba(20,6,0,.35)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x1 + 2, y1 + 4); g.quadraticCurveTo(mx + 2, my + 5, x2 + 2, y2 + 4); g.stroke(); g.strokeStyle = bad ? "#59606a" : "#d23a32"; g.lineWidth = 2.4; if (bad) g.setLineDash([6, 6]); g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(mx, my, x2, y2); g.stroke(); g.setLineDash([]); }
    return {frame, card, suspect, string};
}
