// «Bələdiyyə büdcəsi» səhnəsi: Çinarlı şəhərinin küçəsi. Yolun çalaları və işıqlar, məktəb, xəstəxana, dükanlar,
// zibil torbaları, park və fəvvarə xidmətlərin səviyyəsinə görə dəyişir; sakinlərin üzü məmnuniyyəti göstərir.
// Aşağıda gəlir və xərc zolaqları, sel zamanı yağış və qalxan su.
import {AREAS, GROUPS} from "./pol_budget_model.js";

export const ROAD = {y: 452, h: 70};
const BAR = {x: 150, w: 640, scale: 110};
const INK = "#1d2b3a";

export function createScene(kit) {
    const {draw, fx, fmt} = kit, {clamp, mix, rgba} = fx;
    const rng = (() => { let a = 77; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
    const holes = Array.from({length: 12}, (_, i) => ({x: 60 + i * 96 + rng() * 40, y: ROAD.y + 14 + rng() * 42, r: 9 + rng() * 8}));
    const bags = Array.from({length: 14}, (_, i) => ({x: 40 + ((i * 83) % 860) + rng() * 20, y: 540 + rng() * 10, s: 0.8 + rng() * 0.5, c: i % 3}));
    const trees = Array.from({length: 9}, (_, i) => ({x: 935 + (i % 5) * 54 + (i > 4 ? 26 : 0), y: i > 4 ? 372 : 440, s: 0.8 + rng() * 0.45}));
    const clouds = Array.from({length: 5}, (_, i) => ({x: i * 270 + rng() * 80, y: 40 + rng() * 90, s: 0.7 + rng() * 0.7}));
    const cars = [{x: 100, dir: 1, c: "#d9605a"}, {x: 520, dir: 1, c: "#4f8fd6"}, {x: 900, dir: -1, c: "#f0c14b"}, {x: 300, dir: -1, c: "#6fbf8f"}];
    const rr = (g, x, y, w, h, r) => { draw.roundRect(g, x, y, w, h, r); };
    const text = (g, s, x, y, size = 14, color = INK, align = "center", weight = 700) => { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };

    function sky(g, v, t) {
        const storm = v.rain, sk = g.createLinearGradient(0, 0, 0, ROAD.y);
        sk.addColorStop(0, mix("#7cc3f2", "#56657a", storm)); sk.addColorStop(1, mix("#e4f3fb", "#9aa7b5", storm));
        g.fillStyle = sk; g.fillRect(0, 0, 1200, ROAD.y);
        g.fillStyle = rgba("#ffd966", 1 - storm); g.beginPath(); g.arc(1090, 78, 34, 0, 6.283); g.fill();
        for (const c of clouds) {
            const x = ((c.x + t * 9 * c.s) % 1400) - 100; g.fillStyle = mix("#ffffff", "#6b7686", storm * 0.8);
            for (const [dx, dy, rx, ry] of [[0, 0, 54, 18], [30, -12, 34, 18], [-30, -6, 28, 14]]) { g.beginPath(); g.ellipse(x + dx * c.s, c.y + dy * c.s, rx * c.s, ry * c.s, 0, 0, 6.283); g.fill(); }
        }
        g.fillStyle = mix("#9cc9a2", "#77857c", storm); g.beginPath(); g.moveTo(0, 330);
        for (let x = 0; x <= 1200; x += 60) g.lineTo(x, 300 + 26 * Math.sin(x / 170) + 14 * Math.sin(x / 61));
        g.lineTo(1200, ROAD.y); g.lineTo(0, ROAD.y); g.fill();
    }

    function windows(g, x, y, cols, rows, share, on, off, dx = 30, dy = 34) {
        let k = 0;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++, k++) {
            g.fillStyle = ((k * 7) % (cols * rows)) / (cols * rows) < share ? on : off; g.fillRect(x + c * dx, y + r * dy, 18, 22);
        }
    }
    function school(g, q, t) {
        const x = 40, y = 300; g.fillStyle = mix("#b9a48c", "#f3d9a4", q); g.fillRect(x, y, 210, ROAD.y - y);
        g.fillStyle = mix("#7d6a58", "#b5523c", q); g.beginPath(); g.moveTo(x - 10, y); g.lineTo(x + 105, y - 46); g.lineTo(x + 220, y); g.fill();
        windows(g, x + 16, y + 20, 6, 3, q, "#bfe3ff", "#6f7a84"); g.fillStyle = "#6a4a32"; g.fillRect(x + 92, ROAD.y - 44, 28, 44);
        g.strokeStyle = "#5c6670"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 105, y - 46); g.lineTo(x + 105, y - 110); g.stroke();
        const fy = y - 110 + (1 - q) * 46; g.fillStyle = "#4f8fd6"; g.beginPath(); g.moveTo(x + 105, fy); g.lineTo(x + 143 + 4 * Math.sin(t * 3), fy + 9); g.lineTo(x + 105, fy + 20); g.fill();
        text(g, "MƏKTƏB", x + 105, y + 14, 13, "#fff");
        for (let i = 0; i < Math.round(q * 6); i++) { const kx = x + 20 + i * 32 + 6 * Math.sin(t * 2 + i), ky = ROAD.y - 6 - Math.abs(Math.sin(t * 4 + i * 1.7)) * 8; g.fillStyle = ["#e0a23a", "#4fae7a", "#d9605a"][i % 3]; g.beginPath(); g.arc(kx, ky - 12, 5, 0, 6.283); g.fill(); g.fillRect(kx - 4, ky - 8, 8, 9); }
    }
    function hospital(g, q, t) {
        const x = 280, y = 270; g.fillStyle = mix("#aab0b6", "#f4f7fa", q); g.fillRect(x, y, 190, ROAD.y - y);
        windows(g, x + 14, y + 44, 6, 4, q, "#d4f1ff", "#77818b"); g.fillStyle = mix("#8b8f94", "#d9605a", q); g.fillRect(x + 82, y + 6, 26, 8); g.fillRect(x + 91, y - 3, 8, 26);
        g.fillStyle = "#5f6a75"; g.fillRect(x + 80, ROAD.y - 40, 30, 40); text(g, "XƏSTƏXANA", x + 95, y + 36, 13, mix("#6b747d", "#b23b35", q));
        if (q > 0.45) { const ax = x + 128 + 3 * Math.sin(t * 1.3); g.fillStyle = "#fff"; rr(g, ax, ROAD.y - 26, 46, 22, 4); g.fill(); g.fillStyle = "#d9605a"; g.fillRect(ax + 18, ROAD.y - 21, 10, 3); g.fillRect(ax + 21.500, ROAD.y - 24.500, 3, 10); g.fillStyle = Math.sin(t * 8) > 0 && q > 0.8 ? "#ff5b4d" : "#7aa7ff"; g.fillRect(ax + 6, ROAD.y - 30, 8, 4); g.fillStyle = INK; g.beginPath(); g.arc(ax + 10, ROAD.y - 3, 5, 0, 6.283); g.arc(ax + 36, ROAD.y - 3, 5, 0, 6.283); g.fill(); }
    }
    function hall(g, v, t) {
        const x = 500, y = 250; g.fillStyle = "#e9e2d2"; g.fillRect(x, y + 40, 190, ROAD.y - y - 40);
        g.fillStyle = "#c9bfa8"; g.beginPath(); g.moveTo(x - 10, y + 40); g.lineTo(x + 95, y); g.lineTo(x + 200, y + 40); g.fill();
        for (let i = 0; i < 5; i++) { g.fillStyle = "#f8f4ea"; g.fillRect(x + 16 + i * 38, y + 56, 14, ROAD.y - y - 56); }
        g.fillStyle = "#3a4a5c"; rr(g, x + 50, y + 66, 90, 26, 5); g.fill(); text(g, "BƏLƏDİYYƏ", x + 95, y + 84, 13, "#fff");
        g.fillStyle = "#31404f"; g.beginPath(); g.arc(x + 95, y + 24, 11, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 95, y + 24); g.lineTo(x + 95 + 8 * Math.sin(t * 0.5), y + 24 - 8 * Math.cos(t * 0.5)); g.stroke();
    }
    function shops(g, biz, t) {
        const x = 710, y = 330, names = ["ÇÖRƏK", "KİTAB", "KAFE", "ÇİÇƏK"], open = Math.round(clamp(biz, 0, 1) * 4);
        for (let i = 0; i < 4; i++) {
            const sx = x + i * 49, on = i < open, h = 96 + (i % 2) * 22; g.fillStyle = on ? ["#f1c27d", "#a9d0e8", "#f0a58f", "#b9dfb2"][i] : "#9aa0a6"; g.fillRect(sx, ROAD.y - h, 46, h);
            g.fillStyle = on ? ["#b5523c", "#2f6da8", "#8d3b2c", "#3d8a55"][i] : "#6c7278"; g.fillRect(sx - 2, ROAD.y - h + 30, 50, 12);
            g.fillStyle = on ? "#fff7d6" : "#585e64"; g.fillRect(sx + 8, ROAD.y - 44, 30, 26); g.save(); g.translate(sx + 23, ROAD.y - h + 22); text(g, on ? names[i] : "BAĞLI", 0, 0, 11, on ? INK : "#e7e7e7"); g.restore();
        }
        void y; void t;
    }
    function park(g, q, t) {
        g.fillStyle = mix("#b7a77a", "#7fc98a", q); rr(g, 915, 356, 270, 96, 18); g.fill();
        for (let i = 0; i < trees.length; i++) {
            const tr = trees[i]; if (i >= 3 + Math.round(q * 6)) { g.fillStyle = "#8a6a4a"; g.fillRect(tr.x - 4, tr.y - 8, 8, 8); continue; }
            g.fillStyle = "#7a5a3c"; g.fillRect(tr.x - 4, tr.y - 34 * tr.s, 8, 34 * tr.s); g.fillStyle = mix("#a39a5c", "#3f9a5c", q);
            g.beginPath(); g.arc(tr.x + 2 * Math.sin(t + i), tr.y - 46 * tr.s, 24 * tr.s, 0, 6.283); g.fill();
        }
        g.fillStyle = "#9fb4c4"; g.beginPath(); g.ellipse(1150, 430, 26, 9, 0, 0, 6.283); g.fill();
        if (q > 0.3) { g.strokeStyle = rgba("#bfe8ff", 0.9); g.lineWidth = 3; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(1150, 428); g.quadraticCurveTo(1150 + k * 10, 428 - 46 * q - 4 * Math.sin(t * 5 + k), 1150 + k * 20, 428); g.stroke(); } }
    }
    function street(g, v, t) {
        const q = v.q; g.fillStyle = "#4b5560"; g.fillRect(0, ROAD.y, 1200, ROAD.h); g.fillStyle = "#c9c2b4"; g.fillRect(0, ROAD.y + ROAD.h, 1200, 40); g.fillStyle = "#86b880"; g.fillRect(0, 562, 1200, 44);
        g.strokeStyle = rgba("#f5f1d8", 0.3 + 0.7 * q.roads); g.lineWidth = 4; g.setLineDash([34, 26]); g.beginPath(); g.moveTo(0, ROAD.y + 35); g.lineTo(1200, ROAD.y + 35); g.stroke(); g.setLineDash([]);
        const n = Math.round((1 - q.roads) * holes.length);
        for (let i = 0; i < n; i++) { const h = holes[i]; g.fillStyle = "#2c333a"; g.beginPath(); g.ellipse(h.x, h.y, h.r, h.r * 0.45, 0, 0, 6.283); g.fill(); }
        const lit = Math.round(q.roads * 8);
        for (let i = 0; i < 8; i++) {
            const x = 70 + i * 150, on = i < lit; g.strokeStyle = "#39434d"; g.lineWidth = 4; g.beginPath(); g.moveTo(x, ROAD.y); g.lineTo(x, ROAD.y - 74); g.lineTo(x + 16, ROAD.y - 74); g.stroke();
            if (on) { const gl = g.createRadialGradient(x + 16, ROAD.y - 70, 2, x + 16, ROAD.y - 70, 34); gl.addColorStop(0, "rgba(255,226,130,.85)"); gl.addColorStop(1, "rgba(255,226,130,0)"); g.fillStyle = gl; g.beginPath(); g.arc(x + 16, ROAD.y - 70, 34, 0, 6.283); g.fill(); }
            g.fillStyle = on ? "#ffe07a" : "#6b747d"; g.beginPath(); g.arc(x + 16, ROAD.y - 70, 6, 0, 6.283); g.fill();
        }
        for (const c of cars) {
            const lane = ROAD.y + (c.dir > 0 ? 48 : 16), bump = holes.slice(0, n).some(h => Math.abs(h.x - c.x) < 22) ? 3 * Math.sin(t * 30) : 0;
            g.fillStyle = c.c; rr(g, c.x - 26, lane - 16 + bump, 52, 16, 5); g.fill(); rr(g, c.x - 14, lane - 26 + bump, 28, 12, 5); g.fill(); g.fillStyle = "#1c2228"; g.beginPath(); g.arc(c.x - 15, lane + bump, 6, 0, 6.283); g.arc(c.x + 15, lane + bump, 6, 0, 6.283); g.fill();
        }
        const m = Math.round((1 - q.waste) * bags.length);
        for (let i = 0; i < m; i++) { const b = bags[i]; g.fillStyle = ["#3b4046", "#2f5d3a", "#5a4a3a"][b.c]; g.beginPath(); g.ellipse(b.x, b.y, 13 * b.s, 10 * b.s, 0, 0, 6.283); g.fill(); g.fillRect(b.x - 3, b.y - 14 * b.s, 6, 6); if (q.waste < 0.4) { g.fillStyle = "#222"; g.fillRect(b.x + 12 * Math.sin(t * 6 + i), b.y - 20 + 5 * Math.cos(t * 7 + i), 2.500, 2.500); } }
        for (let i = 0; i < 6; i++) { g.fillStyle = q.waste > 0.6 ? "#3d8a55" : "#70767c"; rr(g, 120 + i * 190, 526, 18, 24, 3); g.fill(); }
    }
    /** Sakin: üzün ifadəsi məmnuniyyətə görə (0–100). */
    function person(g, x, y, grp, s, t) {
        const mood = clamp(s / 100, 0, 1), col = mix("#d9605a", "#4fae7a", clamp((s - 35) / 45, 0, 1)), hop = s >= 75 ? Math.abs(Math.sin(t * 3 + x)) * 5 : 0;
        g.fillStyle = grp.color; rr(g, x - 13, y - 34 - hop, 26, 34, 8); g.fill(); g.fillStyle = "#f5d6b4"; g.beginPath(); g.arc(x, y - 46 - hop, 13, 0, 6.283); g.fill();
        g.fillStyle = INK; g.beginPath(); g.arc(x - 4.500, y - 49 - hop, 1.800, 0, 6.283); g.arc(x + 4.500, y - 49 - hop, 1.800, 0, 6.283); g.fill();
        g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); const k = (mood - 0.55) * 12; g.moveTo(x - 6, y - 41 - hop); g.quadraticCurveTo(x, y - 41 - hop + k, x + 6, y - 41 - hop); g.stroke();
        draw.tag(g, `${grp.name} ${fmt(s, 0)}`, x, y + 16, {size: 14, bg: "rgba(255,255,255,.94)", color: INK, border: col});
        g.fillStyle = "rgba(29,43,58,.18)"; rr(g, x - 44, y + 30, 88, 6, 3); g.fill(); g.fillStyle = col; rr(g, x - 44, y + 30, 88 * mood, 6, 3); g.fill();
    }
    function bars(g, v) {
        const p = v.p; g.fillStyle = "rgba(22,34,48,.94)"; rr(g, 14, 612, 1172, 100, 14); g.fill();
        const seg = (y, parts) => { let x = BAR.x; g.fillStyle = "rgba(255,255,255,.08)"; rr(g, BAR.x, y, BAR.w, 26, 6); g.fill(); for (const [val, col] of parts) { const w = clamp(val / BAR.scale, 0, 1) * BAR.w; if (w > 0.5) { g.fillStyle = col; g.fillRect(x, y, Math.min(w, BAR.x + BAR.w - x), 26); x += w; } } };
        text(g, `Gəlir ${fmt(p.revenue, 1)}`, 28, 645, 16, "#bfe6c8", "left"); text(g, `Xərc ${fmt(p.spending, 1)}`, 28, 689, 16, "#ffd0b0", "left");
        seg(626, [[p.prop, "#6fbf8f"], [p.biz, "#e0a23a"], [p.transfer, "#8fb5dc"]]);
        seg(670, [...AREAS.map(a => [p.plan.spend[a.id], a.color]), [p.save, "#cfd8e3"], [p.interest, "#7a3f3a"]]);
        const xr = BAR.x + clamp(p.revenue / BAR.scale, 0, 1) * BAR.w; g.strokeStyle = "#fff"; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(xr, 620); g.lineTo(xr, 702); g.stroke(); g.setLineDash([]);
        const ok = p.balance >= -0.005; text(g, ok ? "Artıq" : "Kəsir", 990, 640, 15, "#c7d2de", "right"); text(g, `${ok ? "+" : "−"}${fmt(Math.abs(p.balance), 1)}`, 1000, 644, 26, ok ? "#7fe0a4" : "#ff8f7a", "left", 800);
        text(g, `Borc ${fmt(v.debt, 1)}`, 990, 672, 15, "#ffb9a8", "right"); text(g, `Ehtiyat ${fmt(v.reserve, 1)}`, 1000, 672, 15, "#bfe6ff", "left"); text(g, "mln ₼, şərti", 1172, 700, 13, "#93a3b5", "right", 600);
        text(g, `İl ${Math.min(v.year + 1, v.years)} / ${v.years}`, 818, 700, 14, "#e8eef5", "left");
    }

    return {
        cars(dt, roads) { for (const c of cars) { c.x += c.dir * (36 + 150 * roads) * dt; if (c.x > 1240) c.x = -40; if (c.x < -40) c.x = 1240; } },
        draw(g, v, t) {
            sky(g, v, t); park(g, v.q.parks, t); school(g, v.q.schools, t); hospital(g, v.q.health, t); hall(g, v, t); shops(g, v.biz, t); street(g, v, t);
            GROUPS.forEach((grp, i) => person(g, 150 + i * 290, 572, grp, v.sat[grp.id], t));
            if (v.water > 0.01) { const top = 606 - v.water * 190; g.fillStyle = "rgba(60,120,190,.62)"; g.beginPath(); g.moveTo(0, 606); g.lineTo(0, top); for (let x = 0; x <= 1200; x += 40) g.lineTo(x, top + 5 * Math.sin(x / 50 + t * 3)); g.lineTo(1200, 606); g.fill(); }
            bars(g, v);
            if (v.note) draw.tag(g, v.note, 600, 30, {size: 16, bg: v.noteKind === "warn" ? "rgba(140,45,35,.94)" : "rgba(22,34,48,.9)", color: "#fff", border: "rgba(255,255,255,.2)"});
        },
    };
}
