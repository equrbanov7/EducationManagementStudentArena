// «Sosial işçinin həftəsi» səhnəsi: məhəllənin xəritəsi — 7 ev (işlər), 5 xidmət binası, ofis; evlərin üstündə ehtiyac sütunları və risk işığı.
import {DOMAINS, RISKS, SLOTS, shownRisk} from "./soc_case_model.js";

export const HOUSES = [{x: 130, y: 250}, {x: 345, y: 215}, {x: 560, y: 250}, {x: 775, y: 215}, {x: 215, y: 540}, {x: 470, y: 562}, {x: 720, y: 540}];
export const SERVICES = [0, 1, 2, 3, 4].map(k => ({x: 1070, y: 118 + k * 126}));
export const OFFICE = {x: 470, y: 400};
const RISK_COLORS = ["#3fa66b", "#e0a21a", "#d1495b"], WALLS = ["#f4d9b0", "#e9c9c0", "#cfe0ee", "#e2e7c3", "#f1d3a1", "#d8cbe8", "#c9e4d6"], ROOFS = ["#b5533c", "#8a4a5c", "#4a6f8f", "#6d7d3a", "#a8672b", "#6b4f8a", "#3d7d68"];
export const houseAt = (p, reach = 70) => HOUSES.findIndex(h => Math.abs(p.x - h.x) < reach && p.y > h.y - 120 && p.y < h.y + 40);
export const serviceAt = (p, reach = 62) => SERVICES.findIndex(s => Math.abs(p.x - s.x) < reach + 30 && Math.abs(p.y - s.y) < reach - 8);

export function createScene(kit) {
    const {draw, fx} = kit, {mix, rgba} = fx;

    function ground(g, W, H, t, dusk) {
        const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, mix("#cfe6c9", "#8fa3b8", dusk)); sky.addColorStop(1, mix("#b9d7ae", "#73879c", dusk)); g.fillStyle = sky; g.fillRect(0, 0, W, H);
        // yollar
        g.lineCap = "round"; g.strokeStyle = "#8f9aa3"; g.lineWidth = 46; g.beginPath(); g.moveTo(-20, 400); g.lineTo(980, 400); g.lineTo(980, 60); g.moveTo(980, 400); g.lineTo(980, 680); g.stroke();
        g.strokeStyle = "#a7b1b9"; g.lineWidth = 38; g.beginPath(); g.moveTo(-20, 400); g.lineTo(980, 400); g.lineTo(980, 60); g.moveTo(980, 400); g.lineTo(980, 680); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 3; g.setLineDash([18, 20]); g.beginPath(); g.moveTo(0, 400); g.lineTo(960, 400); g.moveTo(980, 80); g.lineTo(980, 670); g.stroke(); g.setLineDash([]);
        g.strokeStyle = "#b9c2c8"; g.lineWidth = 16; for (const h of HOUSES) { g.beginPath(); g.moveTo(h.x, h.y + 26); g.lineTo(h.x, 400); g.stroke(); }
        // ağaclar (yüngül yellənir)
        for (let k = 0; k < 16; k++) { const x = 40 + ((k * 263) % 900), y = [110, 330, 470, 150][k % 4] + (k % 3) * 6, sway = Math.sin(t * 1.2 + k) * 2; if (HOUSES.some(h => Math.abs(h.x - x) < 95 && Math.abs(h.y - 40 - y) < 110) || (Math.abs(x - OFFICE.x) < 110 && y > 300 && y < 480)) continue; g.fillStyle = "#7a5a3c"; g.fillRect(x - 3, y, 6, 18); g.fillStyle = mix("#4f9a58", "#2f5f4a", dusk); g.beginPath(); g.arc(x + sway, y - 6, 17, 0, 6.283); g.fill(); g.fillStyle = "rgba(255,255,255,.14)"; g.beginPath(); g.arc(x + sway - 5, y - 11, 7, 0, 6.283); g.fill(); }
    }
    function office(g, t, busy) {
        const {x, y} = OFFICE; g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.ellipse(x, y + 30, 70, 10, 0, 0, 6.283); g.fill();
        g.fillStyle = "#f7f3ea"; g.beginPath(); g.roundRect(x - 60, y - 36, 120, 64, 6); g.fill(); g.fillStyle = "#1f4f7a"; g.fillRect(x - 66, y - 46, 132, 14);
        g.fillStyle = busy ? "#ffe9a8" : "#bcd6ea"; for (const dx of [-44, -14, 16]) g.fillRect(x + dx, y - 22, 22, 20); g.fillStyle = "#7a5a3c"; g.fillRect(x + 44, y - 8, 12, 36);
        g.fillStyle = "#fff"; g.font = draw.font(13, 800); g.textAlign = "center"; g.fillText("SOSİAL XİDMƏT", x, y - 35); void t;
    }

    /** Ev və üstündəki göstəricilər. c — iş (yalnız işçinin bildiyi görünür). */
    function house(g, c, i, {sel, t, planned, dusk}) {
        const {x, y} = HOUSES[i], r = c.closed ? 0 : shownRisk(c);
        g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.ellipse(x, y + 30, 62, 9, 0, 0, 6.283); g.fill();
        if (sel) { g.strokeStyle = "#14263a"; g.lineWidth = 3; g.setLineDash([8, 6]); g.lineDashOffset = -t * 20; g.beginPath(); g.roundRect(x - 78, y - 124, 156, 166, 14); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0; }
        g.fillStyle = c.closed ? "#e3e7ea" : WALLS[i]; g.fillRect(x - 46, y - 30, 92, 58); g.fillStyle = c.closed ? "#9aa5ad" : ROOFS[i]; g.beginPath(); g.moveTo(x - 56, y - 28); g.lineTo(x, y - 66); g.lineTo(x + 56, y - 28); g.closePath(); g.fill();
        g.fillStyle = "#7a5a3c"; g.fillRect(x - 9, y - 4, 18, 32); const lit = 0.35 + 0.65 * dusk; for (const dx of [-36, 18]) { g.fillStyle = c.closed ? "#cfd8dd" : mix("#bcd6ea", "#ffd97a", lit); g.fillRect(x + dx, y - 16, 18, 18); g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.5; g.strokeRect(x + dx, y - 16, 18, 18); }
        // bacadan tüstü
        if (!c.closed) for (let k = 0; k < 3; k++) { const u = (t * 0.25 + k / 3 + i * 0.13) % 1; g.fillStyle = `rgba(255,255,255,${0.45 * (1 - u)})`; g.beginPath(); g.arc(x + 30 + Math.sin(u * 5 + i) * 6, y - 60 - u * 34, 4 + u * 7, 0, 6.283); g.fill(); }
        // ad və risk işığı
        const tag = draw.tag(g, c.name, x, y - 112, {size: 14, bg: sel ? "#14263a" : "rgba(255,255,255,.94)", color: sel ? "#fff" : "#14263a"});
        if (c.closed) { draw.tag(g, "iş bağlanıb ✓", x, y - 86, {size: 13, bg: "#3fa66b", color: "#fff"}); return; }
        const pulse = r === 2 ? 1 + 0.25 * Math.sin(t * 6) : 1; g.fillStyle = rgba(RISK_COLORS[r], 0.3); g.beginPath(); g.arc(tag.x - 14, y - 112, 13 * pulse, 0, 6.283); g.fill(); g.fillStyle = RISK_COLORS[r]; g.beginPath(); g.arc(tag.x - 14, y - 112, 8, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
        // ehtiyac sütunları: 5 sahə, hündürlük = dərəcə; naməlum = «?»
        g.fillStyle = "rgba(255,255,255,.92)"; g.beginPath(); g.roundRect(x - 62, y - 98, 124, 30, 7); g.fill();
        c.known.forEach((v, d) => {
            const bx = x - 56 + d * 23.5; g.fillStyle = "#e6ebef"; g.fillRect(bx, y - 94, 18, 22);
            if (v < 0) { g.fillStyle = "#8795a3"; g.font = draw.font(15, 800); g.textAlign = "center"; g.fillText("?", bx + 9, y - 77); return; }
            if (v > 0) { g.fillStyle = v >= 3 ? "#d1495b" : DOMAINS[d].color; g.globalAlpha = c.stale ? 0.55 : 1; g.fillRect(bx, y - 72 - v * 7.3, 18, v * 7.3); g.globalAlpha = 1; }
            if (v >= 3) { g.strokeStyle = "#d1495b"; g.lineWidth = 2; g.strokeRect(bx - 1.5, y - 95.5, 21, 25); }
        });
        let ty = y + 46; if (c.stale) { draw.tag(g, "məlumat köhnədir", x, ty, {size: 13, bg: "rgba(90,70,20,.9)", color: "#ffe9a8"}); ty += 24; }
        planned.forEach((label, k) => draw.tag(g, label, x, ty + k * 24, {size: 13, bg: "#1f4f7a", color: "#fff"}));
    }

    function service(g, d, {used, t, hot}) {
        const {x, y} = SERVICES[d], q = DOMAINS[d];
        g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.ellipse(x, y + 44, 78, 9, 0, 0, 6.283); g.fill();
        g.fillStyle = "#fbfaf6"; g.beginPath(); g.roundRect(x - 76, y - 40, 152, 82, 8); g.fill(); g.fillStyle = q.color; g.beginPath(); g.roundRect(x - 80, y - 50, 160, 22, 6); g.fill();
        if (hot) { g.strokeStyle = q.color; g.lineWidth = 4; g.beginPath(); g.roundRect(x - 86, y - 56, 172, 104, 12); g.stroke(); }
        g.fillStyle = "#fff"; g.font = draw.font(14, 800); g.textAlign = "center"; g.fillText(q.service, x, y - 34);
        g.fillStyle = "#56677a"; g.font = draw.font(13, 700); g.textAlign = "left"; g.fillText(q.name, x - 68, y + 9);
        for (let k = 0; k < SLOTS; k++) { g.fillStyle = k < used ? "#c3ccd3" : "#3fa66b"; g.beginPath(); g.arc(x + 36 + k * 22, y + 4, 8, 0, 6.283); g.fill(); if (k >= used) { g.fillStyle = rgba("#3fa66b", 0.25 + 0.15 * Math.sin(t * 3 + k)); g.beginPath(); g.arc(x + 36 + k * 22, y + 4, 12, 0, 6.283); g.fill(); } }
        g.fillStyle = "#7a5a3c"; g.fillRect(x - 8, y + 18, 16, 24); g.fillStyle = "#bcd6ea"; for (const dx of [-60, -36, 24, 48]) g.fillRect(x + dx, y + 20, 14, 14);
    }
    /** Yönləndirmə xətti: evdən xidmət binasına, üstündə axan nöqtələr. */
    function referral(g, i, d, t, ghost) {
        const a = HOUSES[i], b = SERVICES[d], cx = (a.x + b.x) / 2, cy = Math.min(a.y, b.y) - 120 + (a.y > 400 ? 240 : 0), col = DOMAINS[d].color;
        g.strokeStyle = rgba(col, ghost ? 0.4 : 0.85); g.lineWidth = 4; g.setLineDash([10, 8]); g.lineDashOffset = -t * 30; g.beginPath(); g.moveTo(a.x + 30, a.y - 20); g.quadraticCurveTo(cx, cy, b.x - 80, b.y); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
    }
    function worker(g, p, t, walking) {
        const bob = walking ? Math.abs(Math.sin(t * 10)) * 4 : 0; g.fillStyle = "rgba(0,0,0,.2)"; g.beginPath(); g.ellipse(p.x, p.y + 16, 12, 4, 0, 0, 6.283); g.fill();
        g.fillStyle = "#1f4f7a"; g.beginPath(); g.roundRect(p.x - 9, p.y - 12 - bob, 18, 26, 7); g.fill(); g.fillStyle = "#f1c9a5"; g.beginPath(); g.arc(p.x, p.y - 20 - bob, 9, 0, 6.283); g.fill();
        g.fillStyle = "#ffd97a"; g.fillRect(p.x + 8, p.y - 4 - bob, 9, 12); g.strokeStyle = "#7a5a1c"; g.lineWidth = 1.2; g.strokeRect(p.x + 8, p.y - 4 - bob, 9, 12);
    }
    function bubbles(g, list) { for (const b of list) { g.globalAlpha = Math.max(0, Math.min(1, 2.2 - b.age)); draw.tag(g, b.text, b.x, b.y - b.age * 22, {size: 14, bg: b.bg, color: "#fff"}); } g.globalAlpha = 1; }
    function hud(g, {week, weeks, hours, total, welfare, goal}) {
        g.fillStyle = "rgba(20,38,58,.92)"; g.beginPath(); g.roundRect(16, 14, 560, 44, 12); g.fill(); g.textAlign = "left"; g.font = draw.font(16, 800); g.fillStyle = "#ffe3a0"; g.fillText(week > weeks ? "Ay bitdi" : `Həftə ${week} / ${weeks}`, 32, 42);
        g.fillStyle = "#fff"; g.fillText(`Saat ${hours} / ${total}`, 160, 42); g.fillStyle = "#3a4d63"; g.beginPath(); g.roundRect(290, 28, 150, 14, 7); g.fill(); g.fillStyle = hours >= total ? "#e0a21a" : "#5ac8a8"; g.beginPath(); g.roundRect(290, 28, 150 * Math.min(1, hours / total), 14, 7); g.fill();
        g.fillStyle = welfare >= goal ? "#8ee0a8" : "#fff"; g.fillText(`Rifah ${Math.round(welfare)}`, 458, 42);
    }
    function legend(g, H) {
        g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.roundRect(16, H - 44, 900, 32, 16); g.fill(); g.font = draw.font(14, 700); g.textAlign = "left"; let x = 34;
        DOMAINS.forEach(q => { g.fillStyle = q.color; g.fillRect(x, H - 36, 12, 16); g.fillStyle = "#14263a"; g.fillText(q.name, x + 18, H - 23); x += 34 + q.name.length * 8.6; });
        RISKS.forEach((name, k) => { g.fillStyle = RISK_COLORS[k]; g.beginPath(); g.arc(x + 8, H - 28, 7, 0, 6.283); g.fill(); g.fillStyle = "#14263a"; g.fillText(`${name} risk`, x + 20, H - 23); x += 36 + (name.length + 5) * 8.2; });
    }
    return {ground, office, house, service, referral, worker, bubbles, hud, legend};
}
