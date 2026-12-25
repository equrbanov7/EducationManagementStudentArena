// «İzlər danışır» — yağışdan sonrakı həyət: torpaq fakturaları, ayaqqabı, təkər və əyləc izləri, lent ölçü, həyətin planı.
import {PATHS, YARD, rngOf} from "./det_tracks_model.js";

export const PM = 50;                                                        // plan: 1 m = 50 px
export const BAR = 646;
export const C = {clay: "#7a5a3e", clayD: "#3d2a1b", asphalt: "#4a525a", gravel: "#8a8274", grass: "#4a6440", ink: "#1d232a", yellow: "#f4c430", red: "#c8372d", paper: "#f6f1e4", sky: "#b9cfdd"};
export const surfaceAt = x => (x < 9 ? "clay" : x < 16 ? "asphalt" : "gravel");

export function createDraw(kit) {
    const {draw, fx} = kit, {roundRect, font} = draw, {mix, rgba} = fx;
    const text = (g, s, x, y, size, color = C.ink, align = "center", weight = 700) => { g.font = font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); };
    function bake(W, H, fn, k = 1.5) { const c = document.createElement("canvas"); c.width = W * k; c.height = H * k; const q = c.getContext("2d"); if (q) { q.scale(k, k); fn(q); } return c; }
    /** Torpaq fakturası: dənələr, ləkələr, nəm parıltısı. k — böyütmə. */
    function ground(g, kind, x, y, w, h, k = 1, seed = 1) {
        const r = rngOf(seed * 31 + kind.length), base = C[kind]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = base; g.fillRect(x, y, w, h);
        for (let i = 0; i < 40 * (w * h) / 744000 + 6; i++) { const px = x + r() * w, py = y + r() * h, R = (60 + r() * 150) * Math.sqrt(k), q = g.createRadialGradient(px, py, 2, px, py, R), d = r() < 0.55; q.addColorStop(0, d ? "rgba(10,8,6,.20)" : "rgba(255,240,215,.13)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(px - R, py - R, 2 * R, 2 * R); }
        const n = Math.min(9000, (w * h) / (kind === "gravel" ? 60 * k : 90)); for (let i = 0; i < n; i++) {
            const px = x + r() * w, py = y + r() * h, s = (kind === "gravel" ? 1.4 + r() * 2.8 : 0.6 + r() * 1.5) * Math.sqrt(k), t = r();
            if (kind === "gravel") { g.fillStyle = "rgba(20,16,12,.35)"; g.beginPath(); g.ellipse(px + s * 0.4, py + s * 0.5, s, s * 0.72, t * 3, 0, 6.284); g.fill(); g.fillStyle = mix(t < 0.5 ? "#6f685d" : "#b3aa9a", "#ffffff", r() * 0.18); g.beginPath(); g.ellipse(px, py, s, s * 0.72, t * 3, 0, 6.284); g.fill(); }
            else if (kind === "grass") { g.strokeStyle = t < 0.5 ? "rgba(30,48,26,.55)" : "rgba(132,164,96,.5)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(px, py); g.lineTo(px + (r() - 0.5) * 5 * k, py - (3 + r() * 6) * Math.sqrt(k)); g.stroke(); }
            else { g.fillStyle = t < 0.55 ? "rgba(12,10,8,.28)" : "rgba(255,245,225,.20)"; g.fillRect(px, py, s, s); }
        }
        g.restore();
    }
    function puddle(g, x, y, rx, ry, a = 0) {
        g.save(); g.translate(x, y); g.rotate(a); const shape = s => { g.beginPath(); for (let i = 0; i <= 60; i++) { const q = i / 60 * 6.2832, k = 1 + 0.13 * Math.sin(q * 3 + x) + 0.08 * Math.sin(q * 5 + y); g[i ? "lineTo" : "moveTo"](Math.cos(q) * rx * k * s, Math.sin(q) * ry * k * s); } g.closePath(); };
        shape(1.12); g.fillStyle = "rgba(15,12,10,.28)"; g.fill(); shape(1); const q = g.createLinearGradient(-rx, -ry, rx, ry); q.addColorStop(0, "#e9d7b8"); q.addColorStop(0.35, "#a9c1d1"); q.addColorStop(1, "#4d6578"); g.fillStyle = q; g.fill(); g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1.4; g.stroke(); g.restore();
    }

    // ── izlər ─────────────────────────────────────────────────────────────
    function solePath(g, L, side) { const s = L * side; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(0, -s * 0.15, L * 0.2, -s * 0.15, L * 0.34, -s * 0.105); g.bezierCurveTo(L * 0.48, -s * 0.075, L * 0.56, -s * 0.185, L * 0.74, -s * 0.18); g.bezierCurveTo(L * 0.92, -s * 0.17, L, -s * 0.08, L, -s * 0.01); g.bezierCurveTo(L, s * 0.1, L * 0.86, s * 0.165, L * 0.7, s * 0.16); g.bezierCurveTo(L * 0.52, s * 0.15, L * 0.46, s * 0.12, L * 0.33, s * 0.12); g.bezierCurveTo(L * 0.18, s * 0.13, 0, s * 0.13, 0, 0); g.closePath(); }
    /** Ayaqqabı izi: daban (x, y), burun a istiqamətində, L — altlığın uzunluğu (px). */
    function shoe(g, x, y, a, L, side, sole, base = C.clay, big = false) {
        g.save(); g.translate(x, y); g.rotate(a); if (big) { solePath(g, L, side); g.lineWidth = L * 0.035; g.strokeStyle = "rgba(255,226,180,.34)"; g.stroke(); g.save(); g.translate(L * 0.012, L * 0.014); solePath(g, L, side); g.lineWidth = L * 0.02; g.strokeStyle = "rgba(20,10,4,.35)"; g.stroke(); g.restore(); }
        solePath(g, L, side); const dark = mix(base, "#140c06", 0.52); g.fillStyle = dark; g.fill(); if (L > 9) { g.save(); g.clip(); g.strokeStyle = g.fillStyle = mix(base, "#0f0905", big ? 0.2 : 0.12); g.lineWidth = Math.max(0.8, L * 0.022); pattern(g, L, sole); g.restore(); }
        if (big) { const q = g.createLinearGradient(0, -L * 0.18, 0, L * 0.18); q.addColorStop(0, "rgba(0,0,0,.38)"); q.addColorStop(0.3, "rgba(0,0,0,0)"); q.addColorStop(1, "rgba(255,230,190,.10)"); solePath(g, L, side); g.fillStyle = q; g.fill(); }
        g.restore();
    }
    function pattern(g, L, sole) {
        g.beginPath(); if (sole === 0) for (let x = 0; x < L; x += L * 0.065) { for (let k = -4; k <= 4; k++) g[k === -4 ? "moveTo" : "lineTo"](x + (k & 1 ? L * 0.032 : 0), k * L * 0.05); }
        else if (sole === 1) for (const cx of [L * 0.17, L * 0.7]) for (let r = L * 0.03; r < L * 0.32; r += L * 0.045) { g.moveTo(cx + r, 0); g.arc(cx, 0, r, 0, 6.284); }
        else for (let x = L * 0.03; x < L; x += L * 0.055) { g.moveTo(x, -L * 0.2); g.lineTo(x, L * 0.2); }
        g.stroke(); if (sole !== 1) { g.fillStyle = "rgba(0,0,0,.14)"; g.fillRect(L * 0.37, -L * 0.2, L * 0.1, L * 0.4); }
    }
    /** Düz təkər izi: mərkəzi (x, y), a istiqamətində, uzunluğu len, eni w. kind: zig | block | bike | skid. */
    function band(g, x, y, a, len, w, kind, base = C.clay, fade = 0) {
        g.save(); g.translate(x, y); g.rotate(a); const x0 = -len / 2;
        if (kind === "skid") { const q = g.createLinearGradient(x0, 0, -x0, 0); q.addColorStop(0, rgba("#0c0d10", 0.86)); q.addColorStop(fade ? 0.55 : 0.99, rgba("#0c0d10", 0.8)); q.addColorStop(1, rgba("#0c0d10", fade ? 0.3 : 0.8)); g.fillStyle = q; g.fillRect(x0, -w / 2, len, w); g.strokeStyle = "rgba(210,215,222,.16)"; g.lineWidth = Math.max(0.6, w * 0.03); g.beginPath(); for (const k of [-0.32, -0.12, 0.1, 0.3]) { g.moveTo(x0, k * w); g.lineTo(-x0, k * w); } g.stroke(); g.restore(); return; }
        if (w > 10) { g.fillStyle = "rgba(255,226,180,.24)"; g.fillRect(x0, -w * 0.6, len, w * 1.2); } g.fillStyle = mix(base, "#140c06", 0.5); g.fillRect(x0, -w / 2, len, w); g.beginPath(); g.rect(x0, -w / 2, len, w); g.clip(); g.strokeStyle = mix(base, "#ffe0b0", 0.1); g.lineCap = "butt";
        if (kind === "bike") { g.lineWidth = w * 0.18; g.beginPath(); for (let u = x0; u < -x0; u += w * 0.55) { g.moveTo(u, -w / 2); g.lineTo(u + w * 0.4, 0); g.lineTo(u, w / 2); } g.stroke(); }
        else if (kind === "zig") { g.lineWidth = w * 0.09; g.beginPath(); for (const k of [-0.27, 0.27]) { for (let u = x0 - w, i = 0; u < -x0 + w; u += w * 0.2, i++) g[i ? "lineTo" : "moveTo"](u, w * (k + (i & 1 ? 0.13 : -0.13))); } g.moveTo(x0, 0); g.lineTo(-x0, 0); g.stroke(); }
        else { g.lineWidth = w * 0.09; g.beginPath(); for (const k of [-0.25, 0, 0.25]) { g.moveTo(x0, k * w); g.lineTo(-x0, k * w); } for (let u = x0, i = 0; u < -x0; u += w * 0.34, i++) for (let j = 0; j < 4; j++) { const o = (j & 1) * w * 0.17; g.moveTo(u + o, w * (-0.5 + j * 0.25)); g.lineTo(u + o, w * (-0.25 + j * 0.25)); } g.stroke(); }
        g.restore();
    }

    // ── lent ölçü ─────────────────────────────────────────────────────────
    /** u — 1 kiçik bölgünün px-i, every — neçə bölgüdən bir rəqəm, lab(i) — rəqəmin mətni. */
    function tape(g, t, {u, every, lab, value, hot, ok}) {
        const L = Math.hypot(t.bx - t.ax, t.by - t.ay), a = Math.atan2(t.by - t.ay, t.bx - t.ax), flip = Math.abs(a) > Math.PI / 2; g.save(); g.translate(t.ax, t.ay); g.rotate(a); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(2, 5, L, 32); const q = g.createLinearGradient(0, 0, 0, 32); q.addColorStop(0, "#ffe27a"); q.addColorStop(0.5, C.yellow); q.addColorStop(1, "#c79514"); g.fillStyle = q; g.fillRect(0, 0, L, 32); g.strokeStyle = C.ink; g.lineWidth = 1; g.beginPath();
        for (let i = 0; i * u <= L; i++) { const h = i % every === 0 ? 14 : i * 2 % every === 0 ? 10 : 6; g.moveTo(i * u, 0); g.lineTo(i * u, h); } g.stroke(); for (let i = every; i * u <= L - 6; i += every) { g.save(); g.translate(i * u, 25); if (flip) { g.rotate(Math.PI); g.translate(0, 9); } text(g, lab(i), 0, 0, 13, C.ink, "center", 800); g.restore(); } g.restore();
        for (const [k, x, y] of [["a", t.ax, t.ay], ["b", t.bx, t.by]]) { const h = hot === k; g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 6; g.beginPath(); g.arc(x, y, h ? 18 : 15, 0, 6.284); g.stroke(); g.strokeStyle = C.red; g.lineWidth = 3.4; g.stroke(); g.lineWidth = 1.8; g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.moveTo(x, y - 9); g.lineTo(x, y + 9); g.stroke(); }
        const mx = (t.ax + t.bx) / 2, my = (t.ay + t.by) / 2, nx = -Math.sin(a), ny = Math.cos(a), o = ny > 0 ? -32 : 60; draw.tag(g, value, mx + nx * o, my + ny * o, {bg: ok ? "#14532d" : "#1d232a", color: "#fff", size: 19, border: "rgba(255,255,255,.4)"});
    }

    // ── həyətin planı ─────────────────────────────────────────────────────
    const P = v => v * PM;
    function line(g, pts, dx = 0, dy = 0) { g.beginPath(); pts.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](P(x + dx), P(y + dy))); }
    /** Yol boyu hər step metrdən bir ayaq izi. */
    function along(path, step, fn) { let acc = 0, n = 0; for (let i = 1; i < path.length; i++) { const [x0, y0] = path[i - 1], [x1, y1] = path[i], d = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0); while (acc <= d) { const t = acc / d; fn(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, a, n++); acc += step; } acc -= d; } }
    function yardTrack(g, k, c) {
        if (k === "A" || k === "D") along(PATHS[k], (k === "A" ? c.walk : c.run) / 2, (x, y, a, n) => { const s = n & 1 ? 1 : -1; const q = surfaceAt(x), X = P(x) - Math.sin(a) * s * 6, Y = P(y) + Math.cos(a) * s * 6; g.save(); g.translate(X, Y); g.rotate(a); solePath(g, 21, s); g.lineWidth = 3; g.strokeStyle = "rgba(255,232,190,.5)"; g.stroke(); g.restore(); shoe(g, X, Y, a, 21, s, k === "A" ? c.print : 2, q === "asphalt" ? "#2c3035" : "#54402e"); });
        else if (k === "B") { g.lineJoin = "round"; for (const [w, col] of [[4.4, "rgba(24,14,8,.72)"], [1.2, "rgba(214,184,140,.55)"]]) { g.lineWidth = w; g.strokeStyle = col; g.setLineDash(w < 2 ? [2, 3] : []); line(g, PATHS.B); g.stroke(); } g.setLineDash([]); }
        else for (const s of [-1, 1]) { const y = P(7.95 + s * c.car.track / 2), a = P(16 - c.d1), b = P(16 + c.d2); band(g, a / 2, y, 0, a, 9.5, c.car.tread, C.clay); band(g, (b + P(YARD.w)) / 2, y, 0, P(YARD.w) - b, 9.5, c.car.tread, C.gravel); band(g, (a + b) / 2, y, 0, b - a, 10, "skid", C.asphalt, 1); }
    }
    function yard(c) {
        return bake(1200, BAR, g => {
            const H = BAR; ground(g, "clay", 0, 0, 470, H, 1, 3); ground(g, "asphalt", 450, 0, 360, H, 1, 4); ground(g, "gravel", 800, 0, 400, H, 1, 5); const r = rngOf(8);
            for (let y = 0; y < H; y += 7) { g.fillStyle = C.clay; g.beginPath(); g.arc(450 + r() * 6, y, 6 + r() * 7, 0, 6.284); g.fill(); g.fillStyle = C.gravel; g.beginPath(); g.arc(802 + r() * 5, y, 3 + r() * 4, 0, 6.284); g.fill(); }
            g.fillStyle = "#a9a294"; g.fillRect(0, 556, 1200, 9); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(0, 565, 1200, 5); ground(g, "grass", 0, 569, 1200, H - 569, 1, 6); ground(g, "grass", 850, 0, 350, 178, 1, 7); g.fillStyle = "#a9a294"; g.fillRect(844, 0, 8, 184); g.fillRect(844, 178, 356, 8);
            for (const [x, y, a, b, q] of [[250, 330, 62, 24, 0.2], [610, 250, 54, 19, -0.1], [1010, 262, 58, 20, 0.15], [120, 500, 46, 17, 0], [715, 512, 48, 13, 0.1], [330, 130, 44, 18, -0.3]]) puddle(g, x, y, a, b, q);
            for (const k of c.order) yardTrack(g, k, c);
            // ev, eyvan, velosiped dayanacağı, ağac, çiçəklik, darvaza
            g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(452, 62, 236, 26); for (let i = 0; i < 6; i++) { const q = g.createLinearGradient(0, i * 12, 0, i * 12 + 12); q.addColorStop(0, "#b0583c"); q.addColorStop(1, "#77331f"); g.fillStyle = q; g.fillRect(440, i * 12, 250, 12); g.strokeStyle = "rgba(40,12,4,.5)"; g.lineWidth = 1; for (let x = 440 + (i % 2) * 9; x < 690; x += 18) g.strokeRect(x, i * 12, 18, 12); } g.fillStyle = "#c9bfa8"; g.fillRect(488, 72, 66, 26); g.strokeStyle = "rgba(0,0,0,.25)"; g.strokeRect(488, 72, 66, 26); g.strokeRect(494, 78, 54, 14);
            g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(56, 84, 190, 78); g.strokeStyle = "#c6ced6"; g.lineWidth = 5; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(74 + i * 30, 92); g.lineTo(74 + i * 30, 150); g.stroke(); } g.lineWidth = 6; g.strokeStyle = "#8f9aa5"; g.beginPath(); g.moveTo(62, 96); g.lineTo(240, 96); g.moveTo(62, 146); g.lineTo(240, 146); g.stroke(); bike(g, 90, 124, Math.PI / 2, "#2f6f8f"); bike(g, 120, 124, Math.PI / 2, "#a6462f"); g.setLineDash([6, 5]); g.strokeStyle = "#ffe27a"; g.lineWidth = 2.5; roundRect(g, 188, 78, 32, 92, 6); g.stroke(); g.setLineDash([]);
            for (const [x, y, R] of [[1090, 92, 62], [946, 66, 44]]) { g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.arc(x + 9, y + 13, R, 0, 6.284); g.fill(); for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * R; g.fillStyle = mix("#2f4b2a", "#86a35c", r()); g.beginPath(); g.arc(x + Math.cos(a) * d * 0.9, y + Math.sin(a) * d * 0.9, 9 + r() * 8, 0, 6.284); g.fill(); } }
            for (let i = 0; i < 70; i++) { const x = 20 + r() * 1160, y = 588 + r() * 50; g.fillStyle = ["#e3c14f", "#d97a5a", "#f0ead9"][i % 3]; g.beginPath(); g.arc(x, y, 2.6, 0, 6.284); g.fill(); }
            for (const y of [290, 548]) { g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(1176, y + 5, 26, 26); g.fillStyle = "#b5ab98"; g.fillRect(1172, y - 4, 28, 28); g.fillStyle = "#d7cebc"; g.fillRect(1176, y, 20, 20); }
            const l = g.createLinearGradient(1200, 0, 100, 640); l.addColorStop(0, "rgba(255,214,150,.26)"); l.addColorStop(0.5, "rgba(255,220,170,.05)"); l.addColorStop(1, "rgba(16,28,48,.36)"); g.fillStyle = l; g.fillRect(0, 0, 1200, H);
        }, 2);
    }
    // ── yuxarıdan görünən fiqurlar (canlandırma) ──────────────────────────
    function bike(g, x, y, a, color, rider = "") { g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = "#17191c"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(-26, 0); g.lineTo(-8, 0); g.moveTo(9, 0); g.lineTo(27, 0); g.stroke(); g.strokeStyle = color; g.lineWidth = 3.4; g.beginPath(); g.moveTo(-17, 0); g.lineTo(18, 0); g.moveTo(14, -11); g.lineTo(14, 11); g.stroke(); g.fillStyle = "#2a2020"; g.beginPath(); g.ellipse(-9, 0, 7, 3.6, 0, 0, 6.284); g.fill(); g.restore(); if (rider) man(g, x - Math.cos(a) * 4, y - Math.sin(a) * 4, a, rider, 0); }
    function man(g, x, y, a, color, ph) { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(4, 6, 13, 15, 0, 0, 6.284); g.fill(); g.fillStyle = "#22262c"; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(Math.sin(ph) * 9 * s, s * 5, 8, 4, 0, 0, 6.284); g.fill(); } g.fillStyle = color; g.beginPath(); g.ellipse(0, 0, 9, 15, 0, 0, 6.284); g.fill(); g.fillStyle = "#e4b48c"; g.beginPath(); g.arc(2, 0, 7, 0, 6.284); g.fill(); g.fillStyle = "#3b2a20"; g.beginPath(); g.arc(0, 0, 7, 0.7, 5.6); g.fill(); g.restore(); }
    function car(g, x, y, brake) { g.save(); g.translate(x, y); g.fillStyle = "rgba(0,0,0,.35)"; roundRect(g, -96, -36, 204, 88, 24); g.fill(); const q = g.createLinearGradient(0, -44, 0, 44); q.addColorStop(0, "#e6ebef"); q.addColorStop(0.5, "#aeb9c4"); q.addColorStop(1, "#76828e"); g.fillStyle = q; roundRect(g, -104, -44, 208, 88, 24); g.fill(); g.fillStyle = "#1f2b38"; roundRect(g, -52, -36, 28, 72, 8); g.fill(); roundRect(g, 54, -34, 20, 68, 7); g.fill(); g.fillStyle = "rgba(255,255,255,.35)"; roundRect(g, -20, -34, 70, 68, 8); g.fill(); g.fillStyle = "#fff4c2"; g.fillRect(-104, -36, 7, 16); g.fillRect(-104, 20, 7, 16); g.fillStyle = brake ? "#ff3b2e" : "#7b1d18"; g.fillRect(97, -36, 7, 16); g.fillRect(97, 20, 7, 16); g.restore(); }
    return {text, bake, ground, puddle, shoe, band, tape, yard, bike, man, car, pattern, solePath};
}
