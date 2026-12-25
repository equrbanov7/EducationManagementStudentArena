// «Mərkəzi Bank kreslosu» səhnəsi: gecə kabineti, pəncərədə şəhər (işıqlar, kranlar, maşınlar buraxılışa uyğun),
// divar əqrəbləri, ekran qrafiki, masa, dərəcə dəstəyi, qəzet və mis düymə.
import {I_MAX, PI_STAR, QUARTERS} from "./macro_model.js";

export const WIN = {x: 34, y: 82, w: 752, h: 362};
export const KNOB = {x: 566, y: 606, r: 60};
export const NEXT = {x: 1010, y: 634, w: 268, h: 74};
const A0 = -Math.PI * 1.25, SPAN = Math.PI * 1.5;
export const angleOf = i => A0 + (i / I_MAX) * SPAN;
export const COL = {pi: "#ff9d5c", y: "#67c8ff", i: "#f4d58a", ghost: "#a99bdc", ok: "#7fe0a4"};

export function createScene(kit) {
    const {draw, fx} = kit, {clamp, mix, rgba} = fx;
    const rng = (() => { let a = 91; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
    const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w * 2; c.height = h * 2; const g = c.getContext("2d"); if (g) g.scale(2, 2); return [c, g]; };

    // ── şəhər ───────────────────────────────────────────────────────
    const HOR = 318;                                                  // sahil xətti (pəncərə daxilində y)
    const towers = [];
    for (let layer = 0; layer < 2; layer++) for (let x = -10; x < WIN.w; ) {
        const w = 34 + rng() * 34, h = layer ? 70 + rng() * 95 : 110 + rng() * 120;
        towers.push({x, w, h, layer, tone: rng(), top: Math.floor(rng() * 4)});
        x += w + (layer ? 5 + rng() * 16 : rng() * 10);
    }
    const windows = [];
    for (const b of towers) for (let yy = HOR - b.h + 12; yy < HOR - 8; yy += 11) for (let xx = b.x + 6; xx < b.x + b.w - 6; xx += 9) windows.push({x: xx, y: yy, u: rng(), warm: rng(), layer: b.layer, b});
    const [cityC, cityG] = canvas(WIN.w, WIN.h);
    let drawnLit = -1;
    function paintCity(lit) {
        const g = cityG; if (!g) return;
        const sky = g.createLinearGradient(0, 0, 0, HOR);
        sky.addColorStop(0, "#0b1533"); sky.addColorStop(0.6, "#1d2f5c"); sky.addColorStop(1, mix("#33416b", "#b0704e", 0.25 + lit * 0.5));
        g.fillStyle = sky; g.fillRect(0, 0, WIN.w, WIN.h);
        const st = (() => { let a = 17; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
        for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(255,255,255,${0.15 + st() * 0.6 * (1.1 - lit)})`; g.fillRect(st() * WIN.w, st() * 190, 1.4, 1.4); }
        g.fillStyle = "#f3ead2"; g.beginPath(); g.arc(610, 58, 19, 0, 6.283); g.fill();
        g.fillStyle = "rgba(200,185,150,.5)"; g.beginPath(); g.arc(604, 53, 4, 0, 6.283); g.arc(616, 63, 3, 0, 6.283); g.fill();
        for (let layer = 0; layer < 2; layer++) {
            for (const b of towers) {
                if (b.layer !== layer) continue;
                const y = HOR - b.h, c = layer ? mix("#141c33", "#1d2743", b.tone) : mix("#1c294a", "#263663", b.tone);
                const gr = g.createLinearGradient(b.x, 0, b.x + b.w, 0); gr.addColorStop(0, mix(c, "#ffffff", 0.07)); gr.addColorStop(1, mix(c, "#000000", 0.25));
                g.fillStyle = gr; g.fillRect(b.x, y, b.w, b.h);
                if (b.top === 1) { g.beginPath(); g.moveTo(b.x, y); g.quadraticCurveTo(b.x + b.w * 0.2, y - 34, b.x + b.w * 0.65, y - 46); g.quadraticCurveTo(b.x + b.w, y - 20, b.x + b.w, y); g.fill(); }
                if (b.top === 2) { g.fillRect(b.x + b.w / 2 - 1.5, y - 26, 3, 26); g.fillStyle = "#ff6b5e"; g.beginPath(); g.arc(b.x + b.w / 2, y - 27, 2.4, 0, 6.283); g.fill(); }
                if (b.top === 3) { g.fillRect(b.x + 6, y - 9, b.w - 12, 9); }
            }
            for (const w of windows) {
                if (w.layer !== layer) continue;
                g.fillStyle = w.u < lit ? (w.warm > 0.25 ? `rgba(255,${200 + w.warm * 40},${120 + w.warm * 60},${layer ? 0.95 : 0.7})` : "rgba(190,220,255,.8)") : "rgba(120,140,190,.09)";
                g.fillRect(w.x, w.y, 5, 6.5);
            }
        }
        // sahil bulvarı və su
        g.fillStyle = "#10182b"; g.fillRect(0, HOR, WIN.w, 14);
        const sea = g.createLinearGradient(0, HOR + 14, 0, WIN.h); sea.addColorStop(0, "#172747"); sea.addColorStop(1, "#0a1226");
        g.fillStyle = sea; g.fillRect(0, HOR + 14, WIN.w, WIN.h - HOR);
        for (const w of windows) if (w.u < lit && w.layer && w.y > HOR - 90) { g.fillStyle = "rgba(255,205,130,.10)"; g.fillRect(w.x, HOR + 16 + (HOR - w.y) * 0.3, 4, 8); }
        drawnLit = lit;
    }
    const cranes = [[70, 118], [232, 96], [396, 128], [540, 104], [690, 120]];
    const cars = Array.from({length: 34}, (_, i) => ({p: rng() * WIN.w, lane: i % 2, v: 46 + rng() * 40}));
    function city(g, y, dt, t) {
        const lit = clamp(0.5 + y * 0.065, 0.08, 0.96);
        if (Math.abs(lit - drawnLit) > 0.012) paintCity(lit);
        g.save(); g.beginPath(); g.rect(WIN.x, WIN.y, WIN.w, WIN.h); g.clip(); g.translate(WIN.x, WIN.y);
        g.drawImage(cityC, 0, 0, WIN.w, WIN.h);
        const n = clamp(2.5 + y * 0.8, 0, 5);
        cranes.forEach(([x, h], k) => {
            const a = clamp(n - k, 0, 1); if (a <= 0) return;
            const base = HOR - 40, top = base - h, turn = Math.sin(t * 0.35 + k * 2) * 0.9;
            g.globalAlpha = a; g.strokeStyle = "#e5b04b"; g.lineWidth = 2.4;
            g.beginPath(); g.moveTo(x, base + 40); g.lineTo(x, top); g.stroke();
            g.lineWidth = 1.8; g.beginPath(); g.moveTo(x - 18 * turn, top + 4); g.lineTo(x + 62 * turn, top + 4); g.moveTo(x, top - 12); g.lineTo(x + 56 * turn, top + 4); g.moveTo(x, top - 12); g.lineTo(x - 16 * turn, top + 4); g.stroke();
            const hx = x + 44 * turn, hl = 26 + 16 * Math.sin(t * 0.6 + k); g.lineWidth = 1; g.beginPath(); g.moveTo(hx, top + 4); g.lineTo(hx, top + hl); g.stroke(); g.fillStyle = "#c98f3a"; g.fillRect(hx - 6, top + hl, 12, 6);
            g.fillStyle = Math.sin(t * 3 + k) > 0 ? "#ff5a4d" : "#5a2020"; g.beginPath(); g.arc(x, top - 13, 2.6, 0, 6.283); g.fill();
        });
        g.globalAlpha = 1;
        const count = Math.round(clamp(15 + y * 3.4, 3, 34)), pace = clamp(1 + y * 0.06, 0.55, 1.4);
        for (let i = 0; i < count; i++) {
            const c = cars[i], dir = c.lane ? 1 : -1; c.p = (c.p + dir * c.v * pace * dt + WIN.w) % WIN.w;
            const cy = HOR + (c.lane ? 10 : 5);
            g.fillStyle = dir > 0 ? "rgba(255,240,200,.28)" : "rgba(255,80,60,.25)"; g.fillRect(c.p, cy - 1, dir * 20, 3);
            g.fillStyle = dir > 0 ? "#fff3cf" : "#ff5747"; g.beginPath(); g.arc(c.p, cy, 2.1, 0, 6.283); g.fill();
            g.fillStyle = dir > 0 ? "rgba(255,240,200,.14)" : "rgba(255,80,60,.13)"; g.fillRect(c.p - 1, cy + 12, 2.4, 12);
        }
        if (y < -2) {                                                // tənəzzül: yağış
            g.strokeStyle = `rgba(170,195,235,${clamp((-y - 2) * 0.1, 0, 0.32)})`; g.lineWidth = 1.1; g.beginPath();
            for (let k = 0; k < 90; k++) { const rx = (k * 97 + t * 60) % WIN.w, ry = (k * 53 + t * 560) % WIN.h; g.moveTo(rx, ry); g.lineTo(rx - 3, ry + 14); }
            g.stroke();
        }
        g.restore();
        // çərçivə
        g.strokeStyle = "#3a2618"; g.lineWidth = 12; g.strokeRect(WIN.x, WIN.y, WIN.w, WIN.h);
        g.strokeStyle = "rgba(255,210,150,.16)"; g.lineWidth = 1.5; g.strokeRect(WIN.x - 5, WIN.y - 5, WIN.w + 10, WIN.h + 10);
        g.strokeStyle = "#3a2618"; g.lineWidth = 7; g.beginPath(); for (const k of [1 / 3, 2 / 3]) { g.moveTo(WIN.x + WIN.w * k, WIN.y); g.lineTo(WIN.x + WIN.w * k, WIN.y + WIN.h); } g.stroke();
    }

    // ── otaq (bir dəfə çəkilir) ────────────────────────────────────────
    const [room, rg] = canvas(1200, 720);
    if (rg) {
        const g = rg, wall = g.createLinearGradient(0, 0, 0, 500);
        wall.addColorStop(0, "#241812"); wall.addColorStop(1, "#38251a"); g.fillStyle = wall; g.fillRect(0, 0, 1200, 500);
        for (let x = 0; x < 1200; x += 100) { g.strokeStyle = "rgba(0,0,0,.28)"; g.lineWidth = 2; g.strokeRect(x + 8, 12, 84, 470); g.strokeStyle = "rgba(255,205,150,.05)"; g.lineWidth = 1; g.strokeRect(x + 11, 15, 78, 464); }
        const warm = g.createRadialGradient(300, 470, 20, 300, 470, 520); warm.addColorStop(0, "rgba(255,190,110,.20)"); warm.addColorStop(1, "rgba(255,190,110,0)"); g.fillStyle = warm; g.fillRect(0, 0, 1200, 720);
        // pərdələr
        for (const [x, s] of [[6, 1], [786, -1]]) { const c = g.createLinearGradient(x, 0, x + 30, 0); c.addColorStop(0, "#5c2026"); c.addColorStop(0.35, "#8c3338"); c.addColorStop(0.6, "#5c2026"); c.addColorStop(1, "#7a2b31"); g.fillStyle = c; g.beginPath(); g.moveTo(x, 66); g.lineTo(x + 30, 66); g.quadraticCurveTo(x + 15 + s * 14, 280, x + 30, 488); g.lineTo(x, 488); g.closePath(); g.fill(); }
        g.fillStyle = "#c79b52"; g.beginPath(); g.roundRect(0, 60, 822, 7, 3); g.fill();
        // masa
        const desk = g.createLinearGradient(0, 486, 0, 720); desk.addColorStop(0, "#7a4a27"); desk.addColorStop(0.12, "#5f381d"); desk.addColorStop(1, "#351e10");
        g.fillStyle = desk; g.fillRect(0, 486, 1200, 234); g.fillStyle = "rgba(255,215,160,.35)"; g.fillRect(0, 486, 1200, 2);
        let a = 5; const r = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
        for (let k = 0; k < 60; k++) { g.strokeStyle = `rgba(20,8,2,${0.06 + r() * 0.12})`; g.lineWidth = 0.8 + r(); const y = 492 + r() * 226, x = r() * 900; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 160, y + r() * 8 - 4, x + 300 + r() * 200, y + r() * 5); g.stroke(); }
        const pool = g.createRadialGradient(330, 600, 10, 330, 600, 380); pool.addColorStop(0, "rgba(255,214,140,.30)"); pool.addColorStop(1, "rgba(255,214,140,0)"); g.fillStyle = pool; g.fillRect(0, 486, 1200, 234);
        // dəri altlıq
        g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.roundRect(434, 506, 420, 206, 12); g.fill();
        const pad = g.createLinearGradient(430, 500, 850, 710); pad.addColorStop(0, "#23463c"); pad.addColorStop(1, "#152c26"); g.fillStyle = pad; g.beginPath(); g.roundRect(430, 502, 420, 206, 12); g.fill();
        g.strokeStyle = "rgba(230,190,110,.55)"; g.lineWidth = 1.5; g.beginPath(); g.roundRect(438, 510, 404, 190, 9); g.stroke();
    }

    /** Lampa pəncərənin önündə durur, ona görə ayrıca çəkilir. */
    function lamp(g) {
        // stolüstü lampa
        g.fillStyle = "#a67c37"; g.fillRect(384, 420, 6, 74); g.beginPath(); g.ellipse(387, 497, 34, 8, 0, 0, 6.283); g.fill();
        const shade = g.createLinearGradient(330, 380, 330, 424); shade.addColorStop(0, "#2f8a63"); shade.addColorStop(1, "#1a5a40"); g.fillStyle = shade; g.beginPath(); g.moveTo(330, 424); g.quadraticCurveTo(336, 384, 387, 382); g.quadraticCurveTo(438, 384, 444, 424); g.closePath(); g.fill();
        g.fillStyle = "#ffe9b5"; g.fillRect(334, 424, 106, 4);
    }
    function gauge(g, cx, cy, r, v, {min, max, target, tol, label, color, unit = "%"}) {
        const at = x => Math.PI * (0.8 + 1.4 * clamp((x - min) / (max - min), 0, 1));
        g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.arc(cx + 3, cy + 5, r + 9, 0, 6.283); g.fill();
        const rim = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r); rim.addColorStop(0, "#f3d79a"); rim.addColorStop(0.5, "#a07432"); rim.addColorStop(1, "#6a4a1c");
        g.fillStyle = rim; g.beginPath(); g.arc(cx, cy, r + 9, 0, 6.283); g.fill();
        const face = g.createRadialGradient(cx - r * 0.3, cy - r * 0.4, 4, cx, cy, r); face.addColorStop(0, "#fffaf0"); face.addColorStop(1, "#e9dcc2");
        g.fillStyle = face; g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.fill();
        g.strokeStyle = "rgba(38,140,84,.55)"; g.lineWidth = 9; g.beginPath(); g.arc(cx, cy, r - 10, at(target - tol), at(target + tol)); g.stroke();
        const step = (max - min) / 5; g.textAlign = "center"; g.textBaseline = "middle";
        for (let k = 0; k <= 20; k++) { const a = at(min + k * step / 4), big = k % 4 === 0; g.strokeStyle = "#4a3a28"; g.lineWidth = big ? 2.2 : 1; g.beginPath(); g.moveTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4)); g.lineTo(cx + Math.cos(a) * (r - (big ? 13 : 9)), cy + Math.sin(a) * (r - (big ? 13 : 9))); g.stroke();
            if (big) { g.font = draw.font(13, 700); g.fillStyle = "#3b2c1b"; g.fillText(String(min + (k / 4) * step).replace("-", "−"), cx + Math.cos(a) * (r - 24), cy + Math.sin(a) * (r - 24)); } }
        const a = at(v); g.strokeStyle = "#b02a20"; g.lineWidth = 3.4; g.lineCap = "round"; g.beginPath(); g.moveTo(cx - Math.cos(a) * 12, cy - Math.sin(a) * 12); g.lineTo(cx + Math.cos(a) * (r - 20), cy + Math.sin(a) * (r - 20)); g.stroke();
        g.fillStyle = "#4a3a28"; g.beginPath(); g.arc(cx, cy, 6, 0, 6.283); g.fill();
        g.font = draw.font(17, 800); g.fillStyle = "#2b1f12"; g.fillText(`${kit.fmt(v, 1).replace("-", "−")} ${unit}`, cx, cy + r * 0.72); g.textBaseline = "alphabetic";
        g.font = draw.font(14, 700); g.fillStyle = color; g.fillText(label, cx, cy + r + 29);
    }

    /** Divar ekranı: π və y yolu, istəyə görə Teylor kölgəsi. */
    function screen(g, {path, ghost, showGhost, pulse}) {
        const x = 826, y = 292, w = 348, h = 176, L = x + 34, R = x + w - 12, T = y + 30, B = y + h - 24;
        g.fillStyle = "#0d0f14"; g.beginPath(); g.roundRect(x - 6, y - 6, w + 12, h + 12, 10); g.fill();
        g.fillStyle = "#101c2b"; g.beginPath(); g.roundRect(x, y, w, h, 6); g.fill();
        const all = [...path, ...(showGhost ? ghost : [])], hi = Math.max(8, ...all.map(s => Math.max(s.pi, s.y))) + 0.6, lo = Math.min(-3, ...all.map(s => Math.min(s.pi, s.y))) - 0.6;
        const X = q => L + q / QUARTERS * (R - L), Y = v => B - (v - lo) / (hi - lo) * (B - T);
        g.font = draw.font(13, 600); g.lineWidth = 1; g.textAlign = "right";
        for (const v of [0, PI_STAR, ...(hi > 11 ? [10] : [])]) { g.strokeStyle = v === PI_STAR ? "rgba(127,224,164,.55)" : "rgba(255,255,255,.16)"; g.setLineDash(v === PI_STAR ? [5, 4] : []); g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(R, Y(v)); g.stroke(); g.setLineDash([]); g.fillStyle = "#b8c6d8"; g.fillText(String(v), L - 7, Y(v) + 4); }
        g.textAlign = "center"; g.fillStyle = "#b8c6d8"; for (const q of [4, 8, 12, 16]) g.fillText(`${q}-${q === 16 ? "cı" : q === 12 ? "ci" : q === 4 ? "cü" : "ci"}`, X(q) - (q === 16 ? 12 : 0), B + 17);
        g.textAlign = "left"; g.font = draw.font(13, 700); g.fillStyle = COL.pi; g.fillText("● inflyasiya", x + 12, y + 19); g.fillStyle = COL.y; g.fillText("● buraxılış fərqi", x + 100, y + 19);
        if (showGhost) { g.fillStyle = "#c3b8ef"; g.fillText("- - Teylor", x + 232, y + 19); }
        const line = (p, k, c, dash) => { g.strokeStyle = c; g.lineWidth = dash ? 1.8 : 2.8; g.setLineDash(dash || []); g.lineJoin = "round"; g.beginPath(); p.forEach((s, q) => (q ? g.lineTo(X(q), Y(s[k])) : g.moveTo(X(0), Y(s[k])))); g.stroke(); g.setLineDash([]); };
        if (showGhost) { line(ghost, "pi", rgba(COL.pi, 0.65), [4, 4]); line(ghost, "y", rgba(COL.y, 0.65), [4, 4]); }
        line(path, "pi", COL.pi); line(path, "y", COL.y);
        const s = path[path.length - 1], q = path.length - 1;
        for (const [k, c] of [["pi", COL.pi], ["y", COL.y]]) { g.fillStyle = c; g.beginPath(); g.arc(X(q), Y(s[k]), 4 + pulse * 3, 0, 6.283); g.fill(); }
    }

    function knob(g, value, current, tay, {hovered, active}) {
        const {x, y, r} = KNOB;
        g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.ellipse(x + 4, y + 9, r + 12, r + 9, 0, 0, 6.283); g.fill();
        g.lineCap = "butt"; g.strokeStyle = "rgba(0,0,0,.45)"; g.lineWidth = 9; g.beginPath(); g.arc(x, y, r + 11, A0, A0 + SPAN); g.stroke();
        g.strokeStyle = COL.i; g.beginPath(); g.arc(x, y, r + 11, A0, Math.max(A0 + 0.01, angleOf(value))); g.stroke();
        g.font = draw.font(13, 700); g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#efe2c4";
        for (let k = 0; k <= I_MAX; k += 4) { const a = angleOf(k); g.fillText(String(k), x + Math.cos(a) * (r + 28), y + Math.sin(a) * (r + 26)); }
        const mark = (v, c) => { const a = angleOf(v); g.strokeStyle = c; g.lineWidth = 3.5; g.beginPath(); g.moveTo(x + Math.cos(a) * (r + 5), y + Math.sin(a) * (r + 5)); g.lineTo(x + Math.cos(a) * (r + 18), y + Math.sin(a) * (r + 18)); g.stroke(); };
        mark(current, "#ffffff"); if (tay != null) mark(tay, "#c3b8ef");
        const b = g.createRadialGradient(x - 20, y - 24, 4, x, y, r); b.addColorStop(0, "#fff1c8"); b.addColorStop(0.45, "#cf9f4c"); b.addColorStop(1, "#7c5420");
        g.fillStyle = b; g.beginPath();
        for (let k = 0; k <= 72; k++) { const a = k / 72 * 6.2832 + angleOf(value), rr = r - (k % 2 ? 0 : 2.6); if (k) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
        g.fill();
        const top = g.createLinearGradient(x - 30, y - 34, x + 30, y + 34); top.addColorStop(0, "#f8dfa4"); top.addColorStop(1, "#a87a34"); g.fillStyle = top; g.beginPath(); g.arc(x, y, r - 14, 0, 6.283); g.fill();
        const a = angleOf(value); g.strokeStyle = "#5a1f17"; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); g.moveTo(x + Math.cos(a) * 16, y + Math.sin(a) * 16); g.lineTo(x + Math.cos(a) * (r - 8), y + Math.sin(a) * (r - 8)); g.stroke();
        if (hovered || active) { g.strokeStyle = "rgba(255,240,200,.8)"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 1, 0, 6.283); g.stroke(); }
        g.textBaseline = "alphabetic";
    }
    function rateDisplay(g, value, delta) {
        draw.lcd(g, 680, 548, 150, 50, `${kit.fmt(value, 2)} %`, {title: "uçot dərəcəsi", color: "#ffd98a", bg: "#1c1407"});
        g.font = draw.font(14, 700); g.textAlign = "center"; g.fillStyle = delta > 0 ? "#ffb08a" : delta < 0 ? "#9bdcff" : "#d7e6dd";
        g.fillText(Math.abs(delta) < 0.01 ? "dəyişmir" : `${delta > 0 ? "+" : "−"}${kit.fmt(Math.abs(delta), 2)} bənd`, 755, 642);
        g.fillStyle = "#b9ccc2"; g.font = draw.font(13, 600); g.fillText("ağ nişan: indiki dərəcə", 755, 684);
    }
    function wrap(g, text, x, y, maxW, lh, maxLines = 3) {
        const words = text.split(" "); let line = "", n = 0;
        for (const w of words) { const next = line ? line + " " + w : w; if (g.measureText(next).width > maxW && line) { g.fillText(line, x, y + n * lh); n++; line = w; if (n >= maxLines) return n; } else line = next; }
        g.fillText(line, x, y + n * lh); return n + 1;
    }
    function newspaper(g, {title, sub, date, price, drop}) {
        g.save(); g.translate(208, 602 - drop * 160); g.rotate(-0.035 + drop * 0.5); g.globalAlpha = 1 - drop * 0.7;
        g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(-176, -98, 362, 208);
        const p = g.createLinearGradient(-180, -104, 180, 104); p.addColorStop(0, "#fbf4e2"); p.addColorStop(1, "#e6dac0"); g.fillStyle = p; g.fillRect(-182, -104, 362, 208);
        g.fillStyle = "#241a12"; g.textAlign = "center"; g.font = "800 21px Georgia, 'Times New Roman', serif"; g.fillText("İQTİSAD XƏBƏRLƏRİ", 0, -78);
        g.fillRect(-168, -70, 334, 2); g.font = draw.font(13, 600); g.textAlign = "left"; g.fillText(date, -168, -53); g.textAlign = "right"; g.fillText(`səbət ${price}`, 166, -53); g.fillRect(-168, -47, 334, 1);
        g.textAlign = "left"; g.font = "700 21px Georgia, 'Times New Roman', serif"; const n = wrap(g, title, -168, -23, 334, 25, 3);
        g.font = draw.font(14, 500); g.fillStyle = "#4b3c2c"; wrap(g, sub, -168, -23 + n * 25 + 1, 334, 18, 2);
        g.fillStyle = "rgba(60,45,30,.22)"; for (let k = 0; k < 3; k++) { g.fillRect(-168, 72 + k * 9, 160, 3); g.fillRect(6, 72 + k * 9, 160 - (k === 2 ? 50 : 0), 3); }
        g.restore();
    }
    function nextButton(g, label, press, {hovered, disabled}) {
        const {x, y, w, h} = NEXT, d = press * 6;
        g.fillStyle = "#1c100a"; g.beginPath(); g.roundRect(x - w / 2 - 8, y - h / 2 - 4, w + 16, h + 20, 20); g.fill();
        g.fillStyle = "#6a4a1c"; g.beginPath(); g.roundRect(x - w / 2, y - h / 2 + 8, w, h, 16); g.fill();
        const b = g.createLinearGradient(0, y - h / 2, 0, y + h / 2); b.addColorStop(0, disabled ? "#9b8a6a" : hovered ? "#ffeab4" : "#f5d592"); b.addColorStop(1, disabled ? "#6b5c40" : "#c08e3d");
        g.fillStyle = b; g.beginPath(); g.roundRect(x - w / 2, y - h / 2 + d, w, h, 16); g.fill();
        g.fillStyle = "#3a2008"; g.font = draw.font(22, 800); g.textAlign = "center"; g.fillText(label, x, y + 8 + d);
    }
    return {city, lamp, room, gauge, screen, knob, rateDisplay, newspaper, nextButton};
}
