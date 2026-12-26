// İnterfeys dizaynı · rəsm: iş masası, telefon və maket, baş barmaq zonası, toxunuş izləri, axın kartları və oxları.
import * as M from "./design_mobile_model.js";
import {ACCENT, INK, MUTED, PAPER} from "./design_ui.js";

export const GREEN = "#1d6b45", RED = "#b3361f", AMBER = "#8a5a00";

export function createScene(ctx, ui) {
    const {stage, kit} = ctx, {draw, fmt} = kit, small = ui.small, W = stage.W, H = stage.H;
    const L = small ? {P: {x: 14, y: 96, k: 1.2}, card: {x: 10, y: 826, w: 580, h: 206}} : {P: {x: 332, y: 86, k: 1}, left: {x: 16, y: 70, w: 288, h: 636}, right: {x: 724, y: 70, w: 460, h: 636}};
    L.phone = {x: L.P.x, y: L.P.y, w: M.SCREEN.w * L.P.k, h: M.SCREEN.h * L.P.k};
    const toPx = (x, y) => ({x: L.P.x + x * L.P.k, y: L.P.y + y * L.P.k}), toDp = p => ({x: (p.x - L.P.x) / L.P.k, y: (p.y - L.P.y) / L.P.k});
    const box = r => ({...toPx(r.x, r.y), w: r.w * L.P.k, h: r.h * L.P.k});
    const rr = (g, r, q) => draw.roundRect(g, r.x, r.y, r.w, r.h, q);

    function paper(g) {
        g.fillStyle = PAPER; g.fillRect(0, 0, W, H); g.fillStyle = "rgba(120,90,40,.10)";
        for (let x = 20; x < W; x += 28) for (let y = 20; y < H; y += 28) g.fillRect(x, y, 2, 2);
    }
    function sheet(g, r) { g.save(); g.shadowColor = "rgba(60,40,10,.16)"; g.shadowBlur = 14; g.shadowOffsetY = 4; g.fillStyle = "#fffdf8"; rr(g, r, 16); g.fill(); g.restore(); g.strokeStyle = "rgba(31,42,55,.14)"; g.lineWidth = 1; rr(g, r, 16); g.stroke(); }
    /** Mətn verilmiş enə sığana qədər kiçilir. */
    function text(g, t, x, y, max, size, color, align = "center", weight = 700) { let s = size; g.font = ui.font(s, weight); while (s > 11 && g.measureText(t).width > max) g.font = ui.font(--s, weight); g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(t, x, y + 1); g.textBaseline = "alphabetic"; }

    const ICON = [g => { g.moveTo(-8, 1); g.lineTo(0, -7); g.lineTo(8, 1); g.moveTo(-5, 0); g.lineTo(-5, 8); g.lineTo(5, 8); g.lineTo(5, 0); }, g => { for (const y of [-6, 0, 6]) { g.moveTo(-8, y); g.lineTo(8, y); } }, g => { g.moveTo(-9, -7); g.lineTo(-6, -7); g.lineTo(-4, 4); g.lineTo(7, 4); g.lineTo(8, -4); g.lineTo(-5, -4); }, g => { g.moveTo(4, -4); g.arc(0, -4, 4, 0, 6.283); g.moveTo(-8, 8); g.quadraticCurveTo(0, -3, 8, 8); }];
    function component(g, k, c) {
        const r = box(c), q = L.P.k, ink = M.INKS[c.ink], fill = M.FILLS[c.fill], F = 18 * q, T = M.TYPES[k].text, pad = 12 * q; g.save(); g.fillStyle = fill; g.strokeStyle = ink; g.lineWidth = 1.5;
        if (k === "title") { rr(g, r, 6); g.fill(); text(g, T[0], r.x + 4 * q, r.y + r.h / 2, r.w - 8, F * 1.25, ink, "left", 800); }
        if (k === "field") { rr(g, r, 8); g.fill(); g.stroke(); text(g, T[0], r.x + pad, r.y + r.h / 2, r.w - pad * 2, Math.min(F, r.h * 0.72), ink, "left", 550); if (Math.sin(stage.time * 5) > 0) { g.beginPath(); g.moveTo(r.x + pad - 5, r.y + r.h * 0.25); g.lineTo(r.x + pad - 5, r.y + r.h * 0.75); g.stroke(); } }
        if (k === "list") { rr(g, r, 10); g.fill(); const h = r.h / 3; T.forEach((t, i) => { const y = r.y + i * h, s = Math.min(24 * q, h * 0.62); if (i) { g.globalAlpha = 0.35; g.beginPath(); g.moveTo(r.x + pad, y); g.lineTo(r.x + r.w - pad, y); g.stroke(); g.globalAlpha = 1; } g.fillStyle = ["#a65a2a", "#5b3a22", "#cfae2c"][i]; g.beginPath(); g.arc(r.x + pad + s / 2, y + h / 2, s / 2, 0, 6.283); g.fill(); text(g, t, r.x + pad * 1.8 + s, y + h / 2, r.w - s - pad * 5, Math.min(F, h * 0.72), ink, "left", 650); g.fillStyle = ink; text(g, "›", r.x + r.w - pad, y + h / 2, 20, F, ink, "right"); }); }
        if (k === "button") { rr(g, r, Math.min(14 * q, r.h / 2)); g.fill(); text(g, T[0], r.x + r.w / 2, r.y + r.h / 2, r.w - 10, Math.min(F * 1.05, r.h * 0.72), ink, "center", 800); }
        if (k === "nav") { g.fillRect(r.x, r.y, r.w, r.h); g.globalAlpha = 0.3; g.beginPath(); g.moveTo(r.x, r.y); g.lineTo(r.x + r.w, r.y); g.stroke(); g.globalAlpha = 1; const w = r.w / 4, tall = r.h >= 46 * q; T.forEach((t, i) => { const x = r.x + w * (i + 0.5); if (tall) { g.save(); g.translate(x, r.y + r.h * 0.3); g.scale(q * 0.95, q * 0.95); g.lineWidth = 2; g.beginPath(); ICON[i](g); g.stroke(); g.restore(); } text(g, t, x, r.y + r.h * (tall ? 0.72 : 0.5), w - 8, Math.min(F * 0.95, r.h * 0.6), ink); }); }
        g.restore();
    }
    function phone(g, st, res, opt = {}) {
        const r = L.phone, b = 9; g.save(); g.shadowColor = "rgba(20,20,30,.35)"; g.shadowBlur = 22; g.shadowOffsetY = 8; g.fillStyle = "#20262e"; rr(g, {x: r.x - b, y: r.y - b, w: r.w + 2 * b, h: r.h + 2 * b}, 26); g.fill(); g.restore();
        g.save(); rr(g, r, 18); g.clip(); g.fillStyle = "#ffffff"; g.fillRect(r.x, r.y, r.w, r.h);
        if (opt.grid) { g.fillStyle = "rgba(31,95,139,.13)"; for (let x = 8; x < M.SCREEN.w; x += 16) for (let y = 8; y < M.SCREEN.h; y += 16) { const p = toPx(x, y); g.fillRect(p.x, p.y, 1.5, 1.5); } }
        for (const k of M.KEYS) if (st.lay[k]) component(g, k, st.lay[k]);
        if (st.zone && opt.zone) zone(g, st.hand); if (opt.outline) outlines(g, st, res); g.restore();
    }
    function zone(g, hand) {
        const p = M.pivot(hand), c = toPx(p.x, p.y), r = L.phone, k = L.P.k; g.save(); g.globalAlpha = 0.2;
        g.fillStyle = "#d1492f"; g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.arc(c.x, c.y, M.REACH[1] * k, 0, 6.2832, true); g.fill("evenodd");
        g.fillStyle = "#e2a42b"; g.beginPath(); g.arc(c.x, c.y, M.REACH[1] * k, 0, 6.2832); g.arc(c.x, c.y, M.REACH[0] * k, 0, 6.2832, true); g.fill("evenodd");
        g.fillStyle = "#2f9e63"; g.beginPath(); g.arc(c.x, c.y, M.REACH[0] * k, 0, 6.2832); g.fill(); g.globalAlpha = 0.9; g.lineWidth = 2; g.setLineDash([7, 6]);
        for (const [q, col] of [[M.REACH[0], GREEN], [M.REACH[1], "#b07608"]]) { g.strokeStyle = col; g.beginPath(); g.arc(c.x, c.y, q * k, 0, 6.2832); g.stroke(); } g.restore();
    }
    function outlines(g, st, res) { const bad = new Set(res.small.map(t => t.id)); g.save(); g.lineWidth = 2; g.setLineDash([5, 4]); for (const t of M.targets(st.lay)) { const r = box(t); g.strokeStyle = bad.has(t.id) ? "#d1492f" : "#2f9e63"; rr(g, {x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h - 4}, 6); g.stroke(); } g.restore(); }
    function selection(g, c) {
        const r = box(c); g.strokeStyle = "#1769a0"; g.lineWidth = 3; rr(g, {x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4}, 8); g.stroke();
        const t = `${c.w} × ${c.h}`, s = small ? 22 : 15; g.font = ui.font(s, 700); const w = g.measureText(t).width + 14, h = s + 10, x = Math.max(L.phone.x + 2, Math.min(L.phone.x + L.phone.w - w - 2, r.x)), y = r.y - h - 5 < L.phone.y ? r.y + r.h + 5 : r.y - h - 5;
        g.fillStyle = "#1769a0"; draw.roundRect(g, x, y, w, h, 7); g.fill(); text(g, t, x + w / 2, y + h / 2, w, s, "#fff");
    }
    /** Yoxlama siyahısı (geniş ekran). */
    function checks(g, rows) {
        const r = L.right; sheet(g, r); ui.label(g, "Maketin yoxlanması", r.x + 22, r.y + 38, {size: 20, weight: 800}); rows.forEach((o, i) => {
            const y = r.y + 62 + i * 112; g.fillStyle = o.ok ? "rgba(47,158,99,.09)" : "rgba(209,73,47,.08)"; draw.roundRect(g, r.x + 14, y, r.w - 28, 102, 12); g.fill(); mark(g, r.x + 40, y + 28, o.ok, 13);
            ui.label(g, o.name, r.x + 64, y + 34, {size: 17, weight: 800}); ui.label(g, o.value, r.x + r.w - 28, y + 34, {size: 17, weight: 800, align: "right", color: o.ok ? GREEN : RED}); ui.para(g, o.text, r.x + 64, y + 60, r.w - 100, {size: 15});
        });
    }
    function mark(g, x, y, ok, r) { g.fillStyle = ok ? "#2f8a58" : "#c2452d"; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = r / 4.5; g.lineCap = "round"; g.beginPath(); if (ok) { g.moveTo(x - r * 0.45, y); g.lineTo(x - r * 0.1, y + r * 0.38); g.lineTo(x + r * 0.5, y - r * 0.36); } else { const q = r * 0.36; g.moveTo(x - q, y - q); g.lineTo(x + q, y + q); g.moveTo(x + q, y - q); g.lineTo(x - q, y + q); } g.stroke(); }

    // ── sınaq ──
    function touches(g, res, n, playing) {
        g.save(); rr(g, L.phone, 18); g.clip(); const r = small ? 5.5 : 4;
        for (let i = 0; i < Math.min(n, res.touches.length); i++) { const t = res.touches[i], p = toPx(t.x, t.y); g.globalAlpha = 0.62; if (t.hit) { g.fillStyle = "#157a48"; g.beginPath(); g.arc(p.x, p.y, r, 0, 6.283); g.fill(); } else { g.strokeStyle = "#c81e1e"; g.lineWidth = 3; g.beginPath(); g.moveTo(p.x - r, p.y - r); g.lineTo(p.x + r, p.y + r); g.moveTo(p.x + r, p.y - r); g.lineTo(p.x - r, p.y + r); g.stroke(); } }
        g.restore(); const t = res.touches[Math.min(res.touches.length, Math.floor(n)) - 1]; if (!playing || !t) return; const p = toPx(t.x, t.y), a = n % 1;
        g.save(); g.globalAlpha = 0.85; g.strokeStyle = t.hit ? "#157a48" : "#c81e1e"; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y, 10 + a * 22, 0, 6.283); g.stroke(); g.fillStyle = "#e8b592"; g.strokeStyle = "#a8714c"; g.lineWidth = 2; g.translate(p.x, p.y); g.rotate(-0.45); draw.roundRect(g, -13, -8, 26, 84, 13); g.fill(); g.stroke(); g.fillStyle = "#f7dcc8"; draw.roundRect(g, -8, -4, 16, 18, 8); g.fill(); g.restore();
    }
    function bar(g, x, y, w, k, color, h = 16) { g.fillStyle = "#e9e2d3"; draw.roundRect(g, x, y, w, h, h / 2); g.fill(); g.fillStyle = color; draw.roundRect(g, x, y, Math.max(h, w * Math.min(1, k)), h, h / 2); g.fill(); }
    function results(g, base, res, info) {
        const r = L.right, x = r.x + 22, w = r.w - 44; sheet(g, r); ui.label(g, "60 şərti istifadəçinin nəticəsi", x, r.y + 38, {size: 20, weight: 800});
        const row = (y, name, v, k, color) => { ui.label(g, name, x, y, {size: 16}); ui.label(g, v, x + w, y, {size: 16, weight: 800, align: "right"}); if (k > 0) bar(g, x, y + 8, w, k, color); };
        ui.label(g, "Orta vaxt", x, r.y + 78, {size: 17, weight: 800, color: MUTED}); row(r.y + 106, "Xam maket", `${fmt(base.time, 1)} s`, base.time / 12, "#b8ae9a"); row(r.y + 150, "Sizin maket", res ? `${fmt(res.time, 1)} s` : "—", res ? res.time / 12 : 0, "#1f5f8b");
        ui.label(g, "Səhv toxunuş", x, r.y + 208, {size: 17, weight: 800, color: MUTED}); row(r.y + 236, "Xam maket", `${fmt(base.err * 100, 1)} %`, base.err / 0.4, "#b8ae9a"); row(r.y + 280, "Sizin maket", res ? `${fmt(res.err * 100, 1)} %` : "—", res ? res.err / 0.4 : 0, ACCENT);
        ui.label(g, "Addımlar", x, r.y + 340, {size: 17, weight: 800, color: MUTED}); M.STEPS.forEach((s, i) => { const y = r.y + 368 + i * 32, p = res?.per[i]; ui.label(g, `${i + 1}. ${s.text}`, x, y, {size: 16, weight: 600}); ui.label(g, p ? `${fmt(p.time, 1)} s, səhv ${p.miss}` : "—", x + w, y, {size: 16, align: "right", color: p?.miss ? RED : INK}); });
        ui.para(g, info, x, r.y + 516, w, {size: 15.5});
    }

    // ── axın ──
    const cw = small ? 214 : 200, ch = small ? 128 : 176, CELL = small ? {home: [0, 0], menu: [0, 1], item: [0, 2], cart: [0, 3], promo: [1, 0], reg: [1, 1], pay: [1, 2], done: [1, 3]} : {home: [0, 0], menu: [1, 0], item: [2, 0], cart: [3, 0], promo: [0, 1], reg: [1, 1], pay: [2, 1], done: [3, 1]};
    const cardOf = id => { const [c, r] = CELL[id]; return small ? {x: 20 + c * 346, y: 126 + r * 192, w: cw, h: ch} : {x: 40 + c * 306, y: 132 + r * 266, w: cw, h: ch}; };
    /** o nöqtəsindən (kartın içində) t-yə gedən şüanın kartın kənarını kəsdiyi yer. */
    const border = (r, o, t) => { const dx = t.x - o.x, dy = t.y - o.y, kx = dx > 0 ? (r.x + r.w - o.x) / dx : dx < 0 ? (r.x - o.x) / dx : Infinity, ky = dy > 0 ? (r.y + r.h - o.y) / dy : dy < 0 ? (r.y - o.y) / dy : Infinity, k = Math.min(kx, ky, 1); return {x: o.x + dx * k, y: o.y + dy * k}; };
    /** × nişanının oxdakı yeri: çarpaz oxlarda elə seçilib ki, kəsişən oxların nişanları üst-üstə düşməsin. */
    const MARK = e => { const [a, b] = e.split(">").map(id => CELL[id]); if (a[0] === b[0] || a[1] === b[1] || Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > 2) return 0.5; return !small ? 0.36 : b[0] > a[0] ? 0.5 : b[1] > a[1] ? 0.58 : 0.25; };
    function curve(e) {
        const [a, b] = e.split(">"), A = cardOf(a), B = cardOf(b), ax = A.x + cw / 2, ay = A.y + ch / 2, bx = B.x + cw / 2, by = B.y + ch / 2, d = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / d, ny = (bx - ax) / d, [ca, ra] = CELL[a], [cb, rb] = CELL[b], along = small ? ca === cb && Math.abs(ra - rb) > 1 : ra === rb && Math.abs(ca - cb) > 1;
        if (along) { // sırada kartın üstündən adlayan ox: kənardakı boş zolaqdan keçir
            if (small) { const s = ca ? -1 : 1, X = ca ? A.x : A.x + cw, far = X + s * (28 + 26 * (Math.abs(ra - rb) - 2) + (rb < ra ? 14 : 0)) * 1.35, y1 = ay + (rb > ra ? 24 : -24), y2 = by + (rb > ra ? -24 : 24); return {p: {x: X, y: y1}, c: {x: far + s * 14, y: (y1 + y2) / 2}, q: {x: X, y: y2}}; }
            const s = ra ? 1 : -1, Y = ra ? A.y + ch : A.y, y = Y + s * (62 + (cb < ca ? 24 : 0) + 14 * (Math.abs(ca - cb) - 2)), dx = cb > ca ? 40 : -40; return {p: {x: ax + dx, y: Y}, c: {x: (ax + bx) / 2, y}, q: {x: bx - dx, y: Y}};
        }
        const off = small ? 30 : 24, m = {x: (ax + bx) / 2 + nx * off * 1.35, y: (ay + by) / 2 + ny * off * 1.35}, s = {x: nx * off, y: ny * off}; return {p: border(A, {x: ax + s.x, y: ay + s.y}, {x: bx + s.x, y: by + s.y}), c: m, q: border(B, {x: bx + s.x, y: by + s.y}, {x: ax + s.x, y: ay + s.y})};
    }
    const on = (c, t) => ({x: (1 - t) ** 2 * c.p.x + 2 * t * (1 - t) * c.c.x + t * t * c.q.x, y: (1 - t) ** 2 * c.p.y + 2 * t * (1 - t) * c.c.y + t * t * c.q.y});
    const knob = e => on(curve(e), MARK(e));
    function arrow(g, c, color, lw) { g.strokeStyle = color; g.fillStyle = color; g.lineWidth = lw; g.lineCap = "round"; g.beginPath(); g.moveTo(c.p.x, c.p.y); g.quadraticCurveTo(c.c.x, c.c.y, c.q.x, c.q.y); g.stroke(); const a = Math.atan2(c.q.y - c.c.y, c.q.x - c.c.x), s = 7 + lw * 2; g.beginPath(); g.moveTo(c.q.x, c.q.y); g.lineTo(c.q.x - Math.cos(a - 0.45) * s, c.q.y - Math.sin(a - 0.45) * s); g.lineTo(c.q.x - Math.cos(a + 0.45) * s, c.q.y - Math.sin(a + 0.45) * s); g.fill(); }
    const WIRE = {
        home: g => { g.fillRect(-30, -22, 60, 18); g.fillRect(-30, 2, 27, 20); g.fillRect(3, 2, 27, 20); }, menu: g => { for (let i = 0; i < 3; i++) { g.fillRect(-30, -22 + i * 16, 10, 10); g.fillRect(-14, -20 + i * 16, 44, 6); } }, item: g => { g.beginPath(); g.arc(0, -8, 14, 0, 6.283); g.fill(); g.fillRect(-30, 12, 60, 10); }, cart: g => { g.fillRect(-30, -20, 60, 8); g.fillRect(-30, -6, 60, 8); g.fillRect(-4, 12, 34, 10); },
        promo: g => { g.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 13 : 23, a = i * Math.PI / 8; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); }, reg: g => { for (let i = 0; i < 4; i++) g.fillRect(-30, -23 + i * 12, 60, 8); }, pay: g => { draw.roundRect(g, -30, -18, 60, 36, 6); g.fill(); g.fillStyle = "#fffdf8"; g.fillRect(-30, -9, 60, 7); }, done: g => { g.lineWidth = 9; g.beginPath(); g.moveTo(-20, 0); g.lineTo(-6, 14); g.lineTo(22, -15); g.stroke(); },
    };
    /** clean — şəkil üçün: silmə nişanları və hərəkət edən nöqtə çəkilmir. */
    function flow(g, st, rep, drag, hot, clean) {
        const way = rep.way ? new Set(rep.way.path.slice(1).map((b, i) => rep.way.path[i] + ">" + b)) : new Set();
        for (const s of M.SCREENS) {
            const r = cardOf(s.id), used = rep.seen.has(s.id), crowded = rep.crowded.includes(s.id), dead = rep.dead.includes(s.id), must = M.MUST.includes(s.id), step = rep.way?.path.indexOf(s.id) ?? -1; g.save(); g.globalAlpha = used ? 1 : 0.5; sheet(g, r);
            g.strokeStyle = crowded || dead ? "#c2452d" : hot === s.id ? "#1769a0" : step >= 0 ? "#2f8a58" : "rgba(31,42,55,.3)"; g.lineWidth = crowded || dead || hot === s.id ? 4 : step >= 0 ? 3 : 1.5; rr(g, r, 16); g.stroke();
            text(g, s.name, r.x + r.w / 2, r.y + (small ? 23 : 26), r.w - 20, small ? 24 : 18, INK, "center", 800); g.save(); g.translate(r.x + r.w / 2, r.y + (small ? 67 : 84)); if (!small) g.scale(1.25, 1.25); g.fillStyle = g.strokeStyle = step >= 0 ? "#8fc3a8" : "#cfc6b3"; WIRE[s.id](g); g.restore();
            const note = !used ? "yol yoxdur" : dead ? "çıxış yoxdur" : crowded ? `${rep.exits[s.id]} çıxış, çoxdur` : s.work ? `+${s.work} toxunuş` : must ? "vacib ekran" : s.id === "home" ? "başlanğıc" : s.id === "done" ? "məqsəd" : `${rep.exits[s.id]} çıxış`; text(g, note, r.x + r.w / 2, r.y + r.h - (small ? 18 : 22), r.w - 16, small ? 22 : 16, crowded || dead ? RED : MUTED, "center", 650); g.restore();
        }
        for (const e of st.edges) arrow(g, curve(e), way.has(e) ? "#2f8a58" : "#8b97a5", way.has(e) ? 5 : 2.5);
        if (clean) return; for (const e of st.edges) { const p = knob(e), r = small ? 15 : 12; g.fillStyle = way.has(e) ? "#2f8a58" : "#6b7785"; g.beginPath(); g.arc(p.x, p.y, r, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = small ? 3.5 : 2.5; const q = r * 0.36; g.beginPath(); g.moveTo(p.x - q, p.y - q); g.lineTo(p.x + q, p.y + q); g.moveTo(p.x + q, p.y - q); g.lineTo(p.x - q, p.y + q); g.stroke(); }
        if (rep.way) { const list = [...way], t = (stage.time * 0.8) % list.length, p = on(curve(list[Math.floor(t)]), t % 1); g.fillStyle = ACCENT; g.beginPath(); g.arc(p.x, p.y, small ? 11 : 9, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 3; g.stroke(); }
        if (drag) { const A = cardOf(drag.from), p = border(A, {x: A.x + cw / 2, y: A.y + ch / 2}, drag); g.setLineDash([9, 7]); arrow(g, {p, c: {x: (p.x + drag.x) / 2, y: (p.y + drag.y) / 2}, q: drag}, "#1769a0", 4); g.setLineDash([]); }
    }
    /** İşin özü, düyməsiz: solda telefon ekranı, sağda ekranların axını (geniş yerləşmə ilə, 1600 × 1000). */
    function art(g, st, rep) {
        g.fillStyle = PAPER; g.fillRect(0, 0, 1600, 1000); g.save(); g.translate(50, 50); g.scale(1.5, 1.5); g.translate(9 - L.P.x, -L.P.y); phone(g, {...st, zone: false}, null); g.restore();
        g.save(); g.translate(640, 230); g.scale(0.79, 0.79); g.translate(-20, -40); flow(g, st, rep, null, null, true); g.restore();
    }
    return {L, art, toPx, toDp, box, paper, sheet, text, phone, selection, checks, mark, touches, results, flow, cardOf, knob, inside: (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h};
}
