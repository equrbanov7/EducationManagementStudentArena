// «Danışıqlar masası» səhnəsi: zal, canlı bölgə xəritəsi (çay, qatar, yük maşınları, məntəqə), nümayəndələr, relsli masa, parlament.
import {COUNTRY, FACTIONS, ISSUES, issue, value} from "./hist_talks_model.js";

export const RAIL = {a: 236, b: 566, y0: 398, dy: 54};
export const WALL = {x: 30, y: 58, w: 730, h: 262};
/** Relsdəki yer: sol — Zirvəstanın, sağ — Limanyanın xeyrinə (məntəqədə sağ — uzun iş saatı). */
export const beadX = (id, v) => { const i = issue(id), s = (v - i.min) / (i.max - i.min); return RAIL.a + (i.L > 0 ? s : 1 - s) * (RAIL.b - RAIL.a); };
export const beadValue = (id, x) => { const i = issue(id), k = Math.max(0, Math.min(1, (x - RAIL.a) / (RAIL.b - RAIL.a))), s = i.L > 0 ? k : 1 - k; return i.min + s * (i.max - i.min); };
export const railY = n => RAIL.y0 + n * RAIL.dy;
export const BUTTONS = {fund: {x: 232, y: 592, w: 164, h: 36}, phase: {x: 404, y: 592, w: 164, h: 36}, propose: {x: 206, y: 654, w: 176, h: 48}, vote: {x: 392, y: 654, w: 216, h: 48}};

export function createScene({kit, stage}) {
    const {draw, fx} = kit, {mix, rgba} = fx;
    const text = (g, s, x, y, {size = 14, weight = 700, color = "#2c2218", align = "left"} = {}) => { g.font = draw.font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); };
    const wrap = (g, s, w, size, weight = 600) => { g.font = draw.font(size, weight); const out = []; let line = ""; for (const q of s.split(" ")) { const t = line ? line + " " + q : q; if (g.measureText(t).width > w && line) { out.push(line); line = q; } else line = t; } out.push(line); return out; };
    const sheet = (w, h, fn) => { const c = document.createElement("canvas"); c.width = w * 2; c.height = h * 2; const g = c.getContext("2d"); g.scale(2, 2); fn(g); return c; };

    const hall = sheet(stage.W, stage.H, g => {
        const gr = g.createLinearGradient(0, 0, 0, stage.H); gr.addColorStop(0, "#2f4a4a"); gr.addColorStop(0.62, "#3e5e5a"); gr.addColorStop(0.63, "#6b4a30"); gr.addColorStop(1, "#4a301d"); g.fillStyle = gr; g.fillRect(0, 0, stage.W, stage.H);
        for (let x = 0; x < stage.W; x += 100) { g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 2; g.strokeRect(x + 12, 20, 76, 400); }
        const lamp = g.createRadialGradient(395, 60, 30, 395, 60, 560); lamp.addColorStop(0, "rgba(255,232,180,.35)"); lamp.addColorStop(1, "rgba(255,232,180,0)"); g.fillStyle = lamp; g.fillRect(0, 0, stage.W, stage.H);
        g.strokeStyle = "rgba(20,10,0,.22)"; for (let y = 470; y < 720; y += 30) { g.beginPath(); g.moveTo(0, y); g.lineTo(stage.W, y); g.stroke(); }
        // çərçivə
        g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, WALL.x - 6, WALL.y - 4, WALL.w + 20, WALL.h + 20, 6); g.fill(); const f = g.createLinearGradient(0, WALL.y - 10, 0, WALL.y + WALL.h + 10); f.addColorStop(0, "#d6ab63"); f.addColorStop(0.5, "#8c6227"); f.addColorStop(1, "#c89b52"); g.fillStyle = f; draw.roundRect(g, WALL.x - 10, WALL.y - 10, WALL.w + 20, WALL.h + 20, 6); g.fill();
        // masa
        g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(400, 690, 300, 26, 0, 0, 6.283); g.fill();
        const path = o => { g.beginPath(); g.moveTo(196 - o, 352 + o); g.quadraticCurveTo(200, 338 + o, 220, 338 + o); g.lineTo(584, 338 + o); g.quadraticCurveTo(602, 338 + o, 606 + o, 352 + o); g.lineTo(648 + o, 616 + o); g.quadraticCurveTo(650 + o, 640 + o, 624, 640 + o); g.lineTo(178, 640 + o); g.quadraticCurveTo(150 - o, 640 + o, 154 - o, 616 + o); g.closePath(); };
        g.save(); g.translate(0, 18); path(0); g.fillStyle = "#3c2210"; g.fill(); g.restore(); path(0); const t = g.createLinearGradient(150, 340, 650, 640); t.addColorStop(0, "#a8703d"); t.addColorStop(0.5, "#c08a52"); t.addColorStop(1, "#8b5529"); g.fillStyle = t; g.fill();
        g.save(); g.clip(); g.strokeStyle = "rgba(60,30,8,.2)"; g.lineWidth = 1.4; for (let i = 0; i < 26; i++) { g.beginPath(); g.moveTo(140, 344 + i * 12); g.bezierCurveTo(300, 338 + i * 12 + 9 * Math.sin(i * 1.3), 480, 350 + i * 12 - 8 * Math.cos(i), 660, 344 + i * 12); g.stroke(); } g.restore();
        path(0); g.strokeStyle = "rgba(255,226,170,.45)"; g.lineWidth = 2; g.stroke();
        ISSUES.forEach((i, n) => {
            const y = railY(n); g.fillStyle = "rgba(46,22,6,.75)"; draw.roundRect(g, RAIL.a - 14, y - 6, RAIL.b - RAIL.a + 28, 12, 6); g.fill();
            const r = g.createLinearGradient(RAIL.a, 0, RAIL.b, 0); if (i.id === "post") { r.addColorStop(0, "#8b8f86"); r.addColorStop(1, "#6fb36a"); } else { r.addColorStop(0, COUNTRY.Z.color); r.addColorStop(0.5, "#d9c7a0"); r.addColorStop(1, COUNTRY.L.color); } g.fillStyle = r; draw.roundRect(g, RAIL.a, y - 2.5, RAIL.b - RAIL.a, 5, 2.5); g.fill();
            const k = Math.round((i.max - i.min) / i.step); g.fillStyle = "rgba(255,240,210,.55)"; for (let q = 0; q <= k; q++) g.fillRect(RAIL.a + q / k * (RAIL.b - RAIL.a) - 1, y + 8, 2, 5);
        });
    });
    // ── xəritə: dəyişməz hissə ──
    const riverY = x => 96 + 40 * Math.sin(x / 105) * (1 - x / 1600) + x * 0.08, railLine = x => 196 + 12 * Math.sin(x / 130 + 1), road = x => 158 + 10 * Math.sin(x / 150);
    const land = sheet(WALL.w, WALL.h, g => {
        const {w, h} = WALL, gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, "#b7a582"); gr.addColorStop(0.42, "#c3bd86"); gr.addColorStop(0.55, "#cfcb8d"); gr.addColorStop(0.86, "#e2d3a0"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        const sea = g.createLinearGradient(640, 0, w, 0); sea.addColorStop(0, "#7fc0c9"); sea.addColorStop(1, "#2f7f93"); g.fillStyle = sea; g.beginPath(); g.moveTo(656, 0); g.bezierCurveTo(610, 70, 690, 120, 640, 180); g.bezierCurveTo(620, 215, 660, 240, 650, h); g.lineTo(w, h); g.lineTo(w, 0); g.closePath(); g.fill();
        for (const [x, y, s] of [[40, 86, 1.1], [96, 60, 0.9], [150, 82, 0.8], [30, 170, 0.8], [66, 238, 0.95], [130, 246, 0.75], [226, 46, 0.6], [196, 252, 0.6]]) { g.fillStyle = "#8f7a5c"; g.beginPath(); g.moveTo(x - 44 * s, y); g.lineTo(x, y - 62 * s); g.lineTo(x + 44 * s, y); g.fill(); g.fillStyle = "#6f5c44"; g.beginPath(); g.moveTo(x, y - 62 * s); g.lineTo(x + 44 * s, y); g.lineTo(x + 6 * s, y); g.closePath(); g.fill(); g.fillStyle = "#f7f6f1"; g.beginPath(); g.moveTo(x - 14 * s, y - 42 * s); g.lineTo(x, y - 62 * s); g.lineTo(x + 14 * s, y - 42 * s); g.lineTo(x + 4 * s, y - 37 * s); g.lineTo(x - 5 * s, y - 43 * s); g.closePath(); g.fill(); }
        g.strokeStyle = "#5d4a37"; g.lineWidth = 6; g.setLineDash([2, 7]); g.beginPath(); for (let x = 170; x <= 640; x += 6) g.lineTo(x, railLine(x)); g.stroke(); g.setLineDash([]); g.lineWidth = 1.6; for (const d of [-2.4, 2.4]) { g.beginPath(); for (let x = 170; x <= 640; x += 6) g.lineTo(x, railLine(x) + d); g.stroke(); }
        g.strokeStyle = "#e9dfc6"; g.lineWidth = 7; g.beginPath(); for (let x = 190; x <= 600; x += 6) g.lineTo(x, road(x)); g.stroke();
        g.strokeStyle = "#7a2f1c"; g.lineWidth = 2.5; g.setLineDash([10, 6]); g.beginPath(); g.moveTo(388, 0); g.bezierCurveTo(372, 90, 412, 160, 384, h); g.stroke(); g.setLineDash([]);
        for (const [x, y, c] of [[190, 182, "#b5542f"], [612, 176, "#1f6f8b"]]) for (let i = 0; i < 9; i++) { const a = x + (i % 5) * 11 - 22, b = y - Math.floor(i / 5) * 9; g.fillStyle = i % 2 ? "#f4ead4" : "#e3d3b2"; g.fillRect(a, b - 12, 9, 13); g.fillStyle = c; g.beginPath(); g.moveTo(a - 1, b - 12); g.lineTo(a + 4.5, b - 18); g.lineTo(a + 10, b - 12); g.fill(); }
        g.fillStyle = "#6b7378"; g.fillRect(646, 204, 34, 6); g.fillRect(646, 188, 5, 18); g.fillRect(646, 187, 22, 3);
    });
    function drawMap(g, p, t) {
        g.save(); g.beginPath(); g.rect(WALL.x, WALL.y, WALL.w, WALL.h); g.clip(); g.translate(WALL.x, WALL.y); g.drawImage(land, 0, 0, WALL.w, WALL.h);
        const w = (p.water - 40) / 80;
        for (let i = 0; i < 12; i++) { const x = 426 + (i % 6) * 33, y = 30 + Math.floor(i / 6) * 28 + (i % 2) * 4; g.fillStyle = mix("#c9a95c", "#5f9a45", w); draw.roundRect(g, x, y, 27, 20, 3); g.fill(); g.strokeStyle = "rgba(60,60,20,.35)"; g.lineWidth = 1; for (let k = 5; k < 27; k += 6) { g.beginPath(); g.moveTo(x + k, y + 2); g.lineTo(x + k, y + 18); g.stroke(); } }
        g.lineCap = "round"; const path = (a, b) => { g.beginPath(); for (let x = a; x <= b; x += 6) g.lineTo(x, riverY(x)); }; g.strokeStyle = "#4f9db0"; g.lineWidth = 11; path(100, 246); g.stroke(); g.lineWidth = 3 + 11 * w; path(258, 648); g.stroke();
        g.strokeStyle = "rgba(230,250,255,.75)"; g.lineWidth = 1.6; g.setLineDash([9, 16]); g.lineDashOffset = -t * (14 + 26 * w); path(110, 646); g.stroke(); g.setLineDash([]);
        const dy = riverY(252); g.fillStyle = "#d8d3c6"; g.beginPath(); g.moveTo(246, dy - 21); g.lineTo(258, dy - 21); g.lineTo(264, dy + 21); g.lineTo(242, dy + 21); g.fill(); g.strokeStyle = "#8b857a"; g.lineWidth = 1.5; g.stroke();
        // qış elektriki: bənddə saxlanan su
        for (let i = 0; i < 5; i++) { const on = i < Math.round((1 - w) * 5); g.fillStyle = on ? "#ffd95c" : "#8c8265"; g.beginPath(); g.arc(176 + i * 9, 150, 3.4, 0, 6.283); g.fill(); }
        const trains = 1 + Math.round((18 - p.transit) / 4), trucks = 1 + Math.round((20 - p.tariff) / 4), open = (p.post - 8) / 16;
        for (let i = 0; i < trains; i++) { const u = (t * 0.035 + i / trains) % 1, x0 = 176 + u * 456; for (let k = 0; k < 4; k++) { const x = x0 - k * 13; if (x < 172) continue; g.save(); g.translate(x, railLine(x)); g.rotate(Math.atan2(railLine(x + 4) - railLine(x - 4), 8)); g.fillStyle = k ? "#7b5a3c" : "#b5542f"; draw.roundRect(g, -6, -6, 11, 10, 2); g.fill(); if (k) { g.fillStyle = "#c78a45"; g.fillRect(-5, -8, 9, 3); } g.restore(); } }
        for (let i = 0; i < trucks; i++) { let u = (t * 0.03 * (0.5 + open) + i / trucks) % 1; const wait = 0.5 - 0.022 * (i + 1); if (open < 0.4 && u > 0.36 && u < 0.52) u = wait; const x = 592 - u * 396; g.save(); g.translate(x, road(x) - 3); g.fillStyle = "#1f6f8b"; g.fillRect(-7, -6, 5, 7); g.fillStyle = "#f6f0df"; g.fillRect(-2, -8, 11, 9); g.fillStyle = "#c8452f"; g.beginPath(); g.arc(3, -4, 2.2, 0, 6.283); g.fill(); g.fillStyle = "#2c2622"; g.beginPath(); g.arc(-4, 2, 2, 0, 6.283); g.arc(5, 2, 2, 0, 6.283); g.fill(); g.restore(); }
        const by = road(394); g.fillStyle = "#f4ead4"; g.fillRect(398, by - 34, 24, 26); g.fillStyle = "#7a2f1c"; g.beginPath(); g.moveTo(394, by - 34); g.lineTo(410, by - 44); g.lineTo(426, by - 34); g.fill(); g.fillStyle = open > 0.4 ? "#ffd95c" : "#59636a"; g.fillRect(405, by - 27, 10, 9);
        g.save(); g.translate(396, by - 6); g.rotate(-1.35 * open); g.fillStyle = "#c8452f"; g.fillRect(0, -2, 34, 4); g.fillStyle = "#fff"; g.fillRect(8, -2, 6, 4); g.fillRect(22, -2, 6, 4); g.restore();
        const plate = (s, x, y, c) => { g.font = draw.font(15, 800); const q = g.measureText(s).width + 18; g.fillStyle = c; draw.roundRect(g, x - q / 2, y - 16, q, 23, 5); g.fill(); text(g, s, x, y, {size: 15, weight: 800, color: "#fff", align: "center"}); };
        plate("Zirvəstan", 304, 26, COUNTRY.Z.color); plate("Limanya", 560, 250, COUNTRY.L.color); text(g, "bənd", 252, dy + 37, {size: 13, color: "#4a3a22", align: "center"}); text(g, "liman", 676, 180, {size: 13, color: "#0e3a46", align: "center"}); text(g, "sərhəd", 356, 252, {size: 13, color: "#7a2f1c", align: "center"});
        g.restore();
    }
    // ── parlament ──
    const seats = []; for (let r = 0; r < 5; r++) { const n = 12 + r * 4; for (let i = 0; i < n; i++) seats.push({a: Math.PI * (1 - i / (n - 1)), r: 60 + r * 17}); } seats.sort((a, b) => b.a - a.a || a.r - b.r);
    function drawParliament(g, res, k) {
        g.save(); g.beginPath(); g.rect(WALL.x, WALL.y, WALL.w, WALL.h); g.clip(); g.fillStyle = "#f3ead6"; g.fillRect(WALL.x, WALL.y, WALL.w, WALL.h);
        ["Z", "L"].forEach((s, i) => {
            const cx = WALL.x + 184 + i * 364, cy = WALL.y + 178, R = res[s]; let n = 0; const shown = Math.floor(100 * k); text(g, `${COUNTRY[s].name} parlamenti`, cx, WALL.y + 24, {size: 15, weight: 800, color: COUNTRY[s].color, align: "center"}); let yes = 0;
            R.votes.forEach((f, q) => { for (let j = 0; j < f.seats; j++, n++) { const c = seats[n], vis = n < shown; if (vis && f.yes) yes++; g.fillStyle = !vis ? "#d3c7ab" : f.yes ? "#4f9a54" : "#c4513c"; g.beginPath(); g.arc(cx + Math.cos(c.a) * c.r, cy - Math.sin(c.a) * c.r, 5.6, 0, 6.283); g.fill(); g.strokeStyle = ["rgba(60,40,10,.7)", "rgba(255,255,255,.9)", "rgba(20,40,60,.35)"][q]; g.lineWidth = 1.2; g.stroke(); }
                text(g, `${f.name} ${f.seats}`, cx - 116 + q * 116, cy + 28, {size: 13, color: k < 1 ? "#5b4a30" : f.yes ? "#2f6e35" : "#a5311d", align: "center"}); text(g, issue(f.issue).name.toLocaleLowerCase("az"), cx - 116 + q * 116, cy + 45, {size: 13, weight: 600, color: "#6b5a3e", align: "center"}); });
            text(g, String(yes), cx, cy - 8, {size: 30, weight: 800, color: yes >= 51 ? "#2f6e35" : "#7a4a2a", align: "center"}); text(g, k < 1 ? "səs sayılır" : R.pass ? "təsdiq edildi" : "keçmədi (51 lazımdır)", cx, cy + 68, {size: 14, weight: 800, color: k < 1 ? "#5b4a30" : R.pass ? "#2f6e35" : "#a5311d", align: "center"});
        });
        g.strokeStyle = "rgba(90,60,20,.35)"; g.beginPath(); g.moveTo(WALL.x + 365, WALL.y + 20); g.lineTo(WALL.x + 365, WALL.y + WALL.h - 20); g.stroke(); g.restore();
    }
    // ── nümayəndələr ──
    const PEOPLE = [{s: "Z", x: 92, y: 540, k: 1.0, hair: "#2b211c", skin: "#e3b48b", style: "short"}, {s: "Z", x: 74, y: 650, k: 1.16, hair: "#6a5a50", skin: "#f0c9a4", style: "long"}, {s: "L", x: 706, y: 540, k: 1.0, hair: "#4a3327", skin: "#f0c9a4", style: "long"}, {s: "L", x: 722, y: 650, k: 1.16, hair: "#d8d2c8", skin: "#d8a27a", style: "beard"}];
    function person(g, q, mood, talk, t) {
        const c = COUNTRY[q.s].color, dir = q.s === "Z" ? 1 : -1, breathe = Math.sin(t * 1.6 + q.x) * 1.2;
        g.save(); g.translate(q.x, q.y); g.scale(q.k * dir, q.k); g.fillStyle = "rgba(20,10,0,.35)"; draw.roundRect(g, -48, -112, 76, 122, 16); g.fill(); g.fillStyle = "#5a3b22"; draw.roundRect(g, -52, -116, 74, 122, 16); g.fill(); g.translate(0, breathe);
        const suit = mix(c, "#1d2430", 0.5), gr = g.createLinearGradient(-36, 0, 40, 0); gr.addColorStop(0, mix(suit, "#000000", 0.25)); gr.addColorStop(1, mix(suit, "#ffffff", 0.16)); g.fillStyle = gr; g.beginPath(); g.moveTo(-14, -74); g.quadraticCurveTo(-44, -68, -44, -20); g.lineTo(-44, 6); g.lineTo(42, 6); g.lineTo(40, -26); g.quadraticCurveTo(38, -66, 14, -74); g.closePath(); g.fill();
        g.fillStyle = "#f7f3ea"; g.beginPath(); g.moveTo(-6, -76); g.lineTo(14, -76); g.lineTo(6, -42); g.closePath(); g.fill(); g.fillStyle = c; g.beginPath(); g.moveTo(2, -68); g.lineTo(8, -68); g.lineTo(9, -46); g.lineTo(5, -40); g.lineTo(1, -46); g.closePath(); g.fill();
        // qol masada
        g.strokeStyle = mix(suit, "#ffffff", 0.08); g.lineWidth = 15; g.lineCap = "round"; g.beginPath(); g.moveTo(26, -48); g.quadraticCurveTo(46, -22, 58, -18 - (talk ? 8 + Math.sin(t * 7) * 5 : 0)); g.stroke(); g.fillStyle = q.skin; g.beginPath(); g.arc(66, -19 - (talk ? 9 + Math.sin(t * 7) * 5 : 0), 7.5, 0, 6.283); g.fill();
        g.translate(4, -100); g.rotate(mood < 0 ? 0.08 : -0.03); g.fillStyle = mix(q.skin, "#8a5a3a", 0.25); g.fillRect(-7, 14, 14, 14); if (q.style === "long") { g.fillStyle = q.hair; g.beginPath(); g.ellipse(-4, 2, 25, 28, 0, 0, 6.283); g.fill(); }
        g.fillStyle = q.skin; g.beginPath(); g.ellipse(0, 0, 19, 22, 0, 0, 6.283); g.fill(); if (q.style === "beard") { g.fillStyle = q.hair; g.beginPath(); g.arc(1, 5, 18, 0.1, 3.05); g.quadraticCurveTo(0, 6, 19, 7); g.fill(); }
        g.fillStyle = q.hair; g.beginPath(); g.arc(-1, -5, 20, Math.PI * 0.93, Math.PI * 1.97); g.quadraticCurveTo(4, -16, -20, -1); g.fill();
        const blink = Math.sin(t * 0.9 + q.x) > 0.985 ? 0.15 : 1; g.fillStyle = "#241c18"; for (const x of [2, 12]) { g.beginPath(); g.ellipse(x, -2, 2, 2.6 * blink, 0, 0, 6.283); g.fill(); }
        g.strokeStyle = mix(q.hair, "#000000", 0.2); g.lineWidth = 2; const b = mood < 0 ? 2.5 : -1; g.beginPath(); g.moveTo(-2, -9 - b * 0.4); g.lineTo(5, -9 + b); g.moveTo(9, -9 + b); g.lineTo(16, -9 - b * 0.4); g.stroke();
        g.strokeStyle = "#7a3328"; g.lineWidth = 2.2; g.beginPath(); if (talk) { g.fillStyle = "#6a231c"; g.ellipse(8, 10, 4.5, 1.6 + 2.6 * Math.abs(Math.sin(t * 11)), 0, 0, 6.283); g.fill(); } else if (mood > 0.3) g.arc(7, 6, 6, 0.3, 2.8); else if (mood < 0) g.arc(7, 15, 6, 3.5, 5.9); else { g.moveTo(2, 10); g.lineTo(13, 10); } g.stroke(); g.restore();
    }
    function bubble(g, side, s, k) {
        if (k <= 0) return; const L = wrap(g, s, 290, 15), w = 318, h = 22 + L.length * 20, x = side === "Z" ? 128 : 794 - 128 - w, y = 398 - h - 62; g.globalAlpha = Math.min(1, k * 3); g.fillStyle = "rgba(0,0,0,.25)"; draw.roundRect(g, x + 3, y + 5, w, h, 12); g.fill(); g.fillStyle = "#fffdf6"; draw.roundRect(g, x, y, w, h, 12); g.fill(); g.strokeStyle = COUNTRY[side].color; g.lineWidth = 2.5; g.stroke();
        const px = side === "Z" ? x + 14 : x + w - 14; g.fillStyle = "#fffdf6"; g.beginPath(); g.moveTo(px - 2, y + h - 3); g.lineTo(px + (side === "Z" ? 22 : -22), y + h - 3); g.lineTo(px + (side === "Z" ? -8 : 8), y + h + 20); g.fill(); L.forEach((q, i) => text(g, q, x + 14, y + 25 + i * 20, {size: 15, weight: 600})); g.globalAlpha = 1;
    }
    function button(g, r, label, {on = false, hover = false, off = false, main = false, size = 15} = {}) {
        g.fillStyle = "rgba(20,8,0,.35)"; draw.roundRect(g, r.x + 2, r.y + 4, r.w, r.h, 10); g.fill(); g.fillStyle = off ? "#b9a88a" : on ? "#2f6e4f" : main ? (hover ? "#ffcf6e" : "#f2b84b") : hover ? "#fffdf6" : "#f3e6c9"; draw.roundRect(g, r.x, r.y, r.w, r.h, 10); g.fill(); g.strokeStyle = on ? "#c9efd9" : "rgba(80,46,12,.65)"; g.lineWidth = 1.6; g.stroke(); text(g, label, r.x + r.w / 2, r.y + r.h / 2 + size * 0.36, {size, weight: 800, color: off ? "#5e523c" : on ? "#f2fff6" : "#38200a", align: "center"});
    }
    function drawTable(g, p, {drag, hover, t}) {
        ISSUES.forEach((i, n) => {
            const x = beadX(i.id, p[i.id]), y = railY(n), hot = drag === i.id || hover === i.id; text(g, i.label, RAIL.a + 20, y - 15, {size: 14, weight: 800, color: "#2c1605"});
            g.fillStyle = "rgba(30,12,0,.4)"; g.beginPath(); g.ellipse(x + 2, y + 7, 17, 9, 0, 0, 6.283); g.fill(); const r = hot ? 18 : 16, gr = g.createRadialGradient(x - 5, y - 7, 2, x, y, r); gr.addColorStop(0, "#fff8dc"); gr.addColorStop(0.45, "#e6b658"); gr.addColorStop(1, "#8a5a1c"); g.fillStyle = gr; g.beginPath(); g.arc(x, y - 1, r, 0, 6.283); g.fill(); g.strokeStyle = hot ? "#fff" : "#5a3608"; g.lineWidth = 1.8; g.stroke();
            draw.tag(g, `${p[i.id]} ${i.unit}`, Math.max(x, RAIL.a + 200), y - 20, {size: 15, bg: "#fffaf0", color: "#3a2006"});
        });
    }
    function trustBar(g, side, v) { const x = side === "Z" ? 26 : 646, c = v >= 60 ? "#74c27a" : v >= 35 ? "#e5b94e" : "#e07a5c"; g.fillStyle = "rgba(20,12,6,.72)"; draw.roundRect(g, x, 666, 118, 38, 9); g.fill(); text(g, `etibar ${Math.round(v)}`, x + 59, 683, {size: 14, weight: 800, color: "#fff4dc", align: "center"}); g.fillStyle = "rgba(255,255,255,.2)"; draw.roundRect(g, x + 10, 690, 98, 7, 3.5); g.fill(); g.fillStyle = c; draw.roundRect(g, x + 10, 690, Math.max(7, 98 * v / 100), 7, 3.5); g.fill(); g.fillStyle = "#fff"; g.fillRect(x + 10 + 98 * 0.6, 688, 2, 11); }
    /** İmzalanmış saziş: möhürlü sənəd. */
    function treaty(g, k) { if (k <= 0) return; g.save(); g.translate(400, 470); const e = fx.ease.outBack(Math.min(1, k)); g.scale(e, e); g.rotate(-0.03); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(-124, -92, 256, 196); g.fillStyle = "#fffaf0"; g.fillRect(-130, -100, 256, 196); g.strokeStyle = "#b98d3e"; g.lineWidth = 3; g.strokeRect(-122, -92, 240, 180); text(g, "SAZİŞ", -2, -58, {size: 24, weight: 800, align: "center"}); text(g, "su, tranzit, tarif, sərhəd", -2, -34, {size: 14, weight: 600, align: "center"}); g.strokeStyle = "#1f4f9a"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(-100, 20); g.bezierCurveTo(-84, -14, -70, 40, -52, 6); g.bezierCurveTo(-44, 0, -36, 24, -24, 10); g.moveTo(18, 16); g.bezierCurveTo(40, -20, 44, 36, 62, 8); g.bezierCurveTo(74, -8, 80, 26, 100, 10); g.stroke(); text(g, "Zirvəstan", -62, 48, {size: 13, color: COUNTRY.Z.color, align: "center"}); text(g, "Limanya", 58, 48, {size: 13, color: COUNTRY.L.color, align: "center"}); g.fillStyle = "#b3261e"; g.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283, r = i % 2 ? 20 : 24; g.lineTo(-2 + Math.cos(a) * r, 66 + Math.sin(a) * r); } g.fill(); g.strokeStyle = "#ffd9c9"; g.lineWidth = 2; g.beginPath(); g.moveTo(-11, 66); g.lineTo(-4, 74); g.lineTo(9, 57); g.stroke(); g.restore(); }
    return {
        text, wrap, button, bubble, treaty,
        draw(g, {pack, t, trust, mood, talk, vote, drag, hover}) {
            g.drawImage(hall, 0, 0, stage.W, stage.H); if (vote) drawParliament(g, vote.res, vote.k); else drawMap(g, pack, t);
            for (const q of PEOPLE) person(g, q, mood[q.s], talk === q.s && q.k === 1, t); drawTable(g, pack, {drag, hover, t}); trustBar(g, "Z", trust.Z); trustBar(g, "L", trust.L);
        },
        seatsOk: seats.length === 100, factions: FACTIONS, value,
    };
}
