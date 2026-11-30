// Toqquşmalar — «2D bilyard» səhnəsi: hava masasında iki şayba (yuxarıdan görünüş). Şaybanı sürükləyin,
// sürət oxunun ucunu istənilən istiqamətə çəkin, «Başlat» basın. Sağdakı diaqramda impuls vektorları
// ucdan-uca toplanır: toqquşmadan əvvəl və sonra eyni Σp alınır. Model: collision_model.js → pucksStep.
import * as M from "./collision_model.js";
import {COLORS, NAMES, benchButton, haloText} from "./collision_draw.js";

const T = {x: 40, y: 78, w: 768, h: 512}, SP = 256, TW = 3, TH = 2;     // masa: 3 m × 2 m
const VS = 70, V_MAX = 2.5;                                              // sürət oxu: piksel / (m/s)
const BTN = {x: 566, y: 632, w: 214, h: 52};
const CARD = {x: 828, y: 78, w: 350, h: 300}, INFO = {x: 828, y: 390, w: 350, h: 200};
const LAYOUTS = [
    {label: "Mərkəzi zərbə", p: [{x: 0.6, y: 1, vx: 1.5, vy: 0}, {x: 2, y: 1, vx: 0, vy: 0}]},
    {label: "Çəp zərbə", p: [{x: 0.6, y: 1, vx: 1.5, vy: 0}, {x: 2, y: 1.14, vx: 0, vy: 0}]},
    {label: "Qarşı-qarşıya", p: [{x: 0.6, y: 0.7, vx: 1.2, vy: 0.3}, {x: 2.4, y: 1.3, vx: -1.2, vy: -0.2}]},
];
const radius = m => 0.11 + 0.035 * m;
const X = x => T.x + x * SP, Y = y => T.y + y * SP;

export function createPucks(ctx, st, api) {
    const {stage, kit} = ctx, {draw, fx, fmt} = kit;
    const cfg = {m: [1, 1], e: 1, p: LAYOUTS[1].p.map(p => ({...p}))};
    const sv = st.pucks || {};
    if (Array.isArray(sv.m)) sv.m.slice(0, 2).forEach((m, i) => { if (Number.isFinite(m)) cfg.m[i] = fx.clamp(Math.round(m * 2) / 2, 0.5, 3); });
    if (Number.isFinite(sv.e)) cfg.e = fx.clamp(sv.e, 0, 1);
    if (Array.isArray(sv.p) && sv.p.length === 2 && sv.p.every(p => p && [p.x, p.y, p.vx, p.vy].every(Number.isFinite))) cfg.p = sv.p.map(p => ({x: p.x, y: p.y, vx: p.vx, vy: p.vy}));
    const rt = {phase: "setup", pucks: null, t: 0, before: null, after: null, lost: 0, hitAt: null, trails: [[], []], trailT: 0, slowK: 1, slowHold: 0, held: -1, idle: 0, flash: [0, 0]};
    const particles = fx.createParticles({z: 60});
    stage.add(particles);
    const live = i => (rt.pucks ? rt.pucks[i] : {...cfg.p[i], m: cfg.m[i], r: radius(cfg.m[i])});
    const snap = () => [0, 1].map(i => { const p = live(i); return {m: p.m, vx: p.vx, vy: p.vy}; });

    function fix() {                                      // şaybalar masada və üst-üstə deyil
        cfg.p.forEach((p, i) => { const r = radius(cfg.m[i]); p.x = fx.clamp(p.x, r, TW - r); p.y = fx.clamp(p.y, r, TH - r); });
        const [a, b] = cfg.p, d = Math.hypot(b.x - a.x, b.y - a.y), need = radius(cfg.m[0]) + radius(cfg.m[1]) + 0.02;
        if (d < need) { const ux = d > 1e-6 ? (b.x - a.x) / d : 1, uy = d > 1e-6 ? (b.y - a.y) / d : 0; b.x = a.x + ux * need; b.y = a.y + uy * need; }
    }
    function rearm() {
        fix();
        Object.assign(rt, {phase: "setup", pucks: null, t: 0, before: null, after: null, lost: 0, hitAt: null, slowK: 1, slowHold: 0});
        rt.trails = [[], []];
        goBtn?.setLabel("Başlat");
    }
    function launch() {
        if (rt.phase !== "setup") return;
        if (cfg.p.every(p => Math.hypot(p.vx, p.vy) < 1e-6)) { ctx.toast("Əvvəlcə şaybaya sürət verin: oxun ucunu çəkin.", {kind: "warn"}); ctx.sound?.play("error", {volume: 0.5}); return; }
        rt.pucks = cfg.p.map((p, i) => ({...p, m: cfg.m[i], r: radius(cfg.m[i])}));
        rt.phase = "run"; rt.t = 0;
        ctx.sound?.play("whoosh", {volume: 0.5});
        ctx.hint(""); goBtn?.setLabel("Başlanğıca qaytar");
    }
    function toggle() { if (rt.phase === "setup") launch(); else { rearm(); ctx.sound?.play("click"); } }

    function update(dt, real) {
        rt.idle += real;
        rt.flash[0] = Math.max(0, rt.flash[0] - real * 4); rt.flash[1] = Math.max(0, rt.flash[1] - real * 4);
        if (rt.phase !== "run") return;
        let target = 1;
        if (st.slow) {
            if (!rt.after && M.puckToi(rt.pucks[0], rt.pucks[1], 0.06) != null) target = 0.12;
            if (rt.slowHold > 0) { rt.slowHold -= real; target = 0.12; }
        }
        rt.slowK += (target - rt.slowK) * Math.min(1, real * (target < rt.slowK ? 30 : 6));
        const sim = dt * rt.slowK;
        if (sim <= 0) return;
        const pre = snap();
        for (const ev of M.pucksStep(rt.pucks, TW, TH, cfg.e, sim, [])) {
            if (ev.type === "hit") {
                const first = !rt.after, x = X(ev.x), y = Y(ev.y), J = ev.J;
                if (first) {
                    rt.before = pre.map((p, i) => ({m: p.m, vx: i ? ev.before.bx : ev.before.ax, vy: i ? ev.before.by : ev.before.ay}));
                    rt.after = snap(); rt.lost = ev.lost; rt.hitAt = rt.pucks.map(p => ({x: p.x, y: p.y, r: p.r}));
                    rt.slowHold = st.slow ? 0.5 : 0;
                }
                rt.flash[0] = rt.flash[1] = 1;
                particles.emit({x, y, kind: "flash", size: 40 + 18 * J, life: 0.18, color: "rgba(253,230,138,.85)"});
                particles.emit({x, y, kind: "ring", size: 6, grow: 170 + 50 * J, life: 0.4, color: "rgba(255,255,255,.85)"});
                particles.emit({x, y, count: Math.round(fx.clamp(8 + J * 9, 8, 50)), kind: "spark", spread: 6.283, speed: 170 + 60 * J, life: 0.5, size: 3.4, color: cfg.e < 0.3 ? "#f0abfc" : "#fde68a", drag: 2.2});
                stage.shake(fx.clamp(1.5 + J * 2, 2, 11), 0.3);
                const vol = fx.clamp(0.35 + J / 3, 0.35, 1.3);
                if (cfg.e < 0.3) ctx.sound?.play("thud", {volume: vol});
                else { ctx.sound?.play("hit", {volume: vol, pitch: 1 + 0.4 * cfg.e}); if (cfg.e > 0.9) ctx.sound?.play("clink", {volume: vol * 0.7}); }
            } else {
                particles.emit({x: X(ev.x), y: Y(ev.y), count: 4, kind: "spark", spread: 6.283, speed: 70 + 40 * ev.v, life: 0.3, size: 2.4, color: "#bfdbfe", drag: 2.5});
                ctx.sound?.play("tick", {volume: fx.clamp(0.15 + ev.v / 4, 0.15, 0.7), pitch: 0.6});
            }
        }
        rt.t += sim; rt.trailT += sim;
        if (rt.trailT >= 0.04) { rt.trailT = 0; rt.pucks.forEach((p, i) => { rt.trails[i].push(X(p.x), Y(p.y)); if (rt.trails[i].length > 500) rt.trails[i].splice(0, 2); }); }
    }

    // ── rəsm ────────────────────────────────────────────────────────────
    function cardBox(g, r, title, right) {
        g.fillStyle = "rgba(15,23,42,.10)"; draw.roundRect(g, r.x + 3, r.y + 5, r.w, r.h, 14); g.fill();
        g.fillStyle = "rgba(255,255,255,.96)"; draw.roundRect(g, r.x, r.y, r.w, r.h, 14); g.fill();
        g.strokeStyle = "rgba(15,23,42,.14)"; g.lineWidth = 1; g.stroke();
        g.font = draw.font(13.5, 800); g.fillStyle = "#0f172a"; g.textAlign = "left"; g.fillText(title, r.x + 14, r.y + 24);
        if (right) { g.font = draw.font(12, 800); g.fillStyle = right.includes("✓") || right.includes("%") ? "#15803d" : "#94a3b8"; g.textAlign = "right"; g.fillText(right, r.x + r.w - 14, r.y + 24); }
    }
    function background(g) {
        const bg = g.createLinearGradient(0, 0, 0, stage.H);
        bg.addColorStop(0, "#e8eef5"); bg.addColorStop(1, "#d5dee8");
        g.fillStyle = bg; g.fillRect(0, 0, stage.W, stage.H);
        g.fillStyle = "#1e293b"; g.fillRect(0, 606, stage.W, stage.H - 606);
        g.fillStyle = "rgba(15,23,42,.25)"; draw.roundRect(g, T.x - 14, T.y - 8, T.w + 36, T.h + 36, 22); g.fill();
        const rim = g.createLinearGradient(0, T.y - 16, 0, T.y + T.h + 16);
        rim.addColorStop(0, "#475569"); rim.addColorStop(1, "#1e293b");
        g.fillStyle = rim; draw.roundRect(g, T.x - 16, T.y - 16, T.w + 32, T.h + 32, 20); g.fill();
        const felt = g.createLinearGradient(T.x, T.y, T.x + T.w, T.y + T.h);
        felt.addColorStop(0, "#f8fbff"); felt.addColorStop(1, "#e3edf8");
        g.fillStyle = felt; draw.roundRect(g, T.x, T.y, T.w, T.h, 6); g.fill();
        g.fillStyle = "rgba(100,116,139,.28)";
        for (let x = 0.125; x < TW; x += 0.125) for (let y = 0.125; y < TH; y += 0.125) g.fillRect(X(x) - 1, Y(y) - 1, 2, 2);
        g.strokeStyle = "rgba(100,116,139,.25)"; g.lineWidth = 1; g.font = draw.font(10, 700); g.fillStyle = "#64748b"; g.textAlign = "center";
        for (let x = 0.5; x < TW; x += 0.5) { g.beginPath(); g.moveTo(X(x), T.y); g.lineTo(X(x), T.y + T.h); g.stroke(); g.fillText(fmt(x, 1) + " m", X(x), T.y + T.h - 6); }
        for (let y = 0.5; y < TH; y += 0.5) { g.beginPath(); g.moveTo(T.x, Y(y)); g.lineTo(T.x + T.w, Y(y)); g.stroke(); }
        diagram(g); info(g);
        g.font = draw.font(12.5, 700); g.fillStyle = "rgba(226,232,240,.62)"; g.textAlign = "left";
        g.fillText("Şaybanı sürükləyin · oxun ucunu istənilən istiqamətə çəkin · «Başlat»", 40, 654);
        g.fillText("Bortlar elastikdir; diaqram toqquşmadan dərhal əvvəl və sonrakı impulsları göstərir.", 40, 678);
        draw.lcd(g, 836, 638, 120, 34, `${fmt(rt.t, 2)} s`, {title: "Vaxt"});
        const s = snap(), p = Math.hypot(s[0].m * s[0].vx + s[1].m * s[1].vx, s[0].m * s[0].vy + s[1].m * s[1].vy);
        draw.lcd(g, 1000, 638, 160, 34, fmt(p, 2), {title: "|Σp|, kq·m/s", color: "#fde68a", bg: "#1c1917"});
    }
    function diagram(g) {
        const b = rt.before || snap(), a = rt.after;
        cardBox(g, CARD, "İmpuls vektorları", a ? "Σp əvvəl = Σp sonra ✓" : "ucdan-uca toplanır");
        const pv = list => list.map(p => ({x: p.m * p.vx, y: p.m * p.vy}));
        const B = pv(b), A = a ? pv(a) : null, P = {x: B[0].x + B[1].x, y: B[0].y + B[1].y};
        const pts = [{x: 0, y: 0}, B[0], P, ...(A ? [A[0]] : [])];
        const lo = {x: Math.min(...pts.map(p => p.x)), y: Math.min(...pts.map(p => p.y))}, hi = {x: Math.max(...pts.map(p => p.x)), y: Math.max(...pts.map(p => p.y))};
        const k = Math.min(260 / Math.max(0.6, hi.x - lo.x), 170 / Math.max(0.4, hi.y - lo.y), 150);
        const ox = CARD.x + CARD.w / 2 - ((lo.x + hi.x) / 2) * k, oy = CARD.y + 150 - ((lo.y + hi.y) / 2) * k;
        const Q = p => [ox + p.x * k, oy + p.y * k];
        const arrow = (from, to, color, label, dashed) => {
            const [x1, y1] = Q(from), [x2, y2] = Q(to);
            if (Math.hypot(x2 - x1, y2 - y1) < 3) { g.fillStyle = color; g.beginPath(); g.arc(x1, y1, 3.5, 0, 6.283); g.fill(); return; }
            g.setLineDash(dashed ? [7, 5] : []); draw.arrow(g, x1, y1, x2, y2, color, dashed ? 2.6 : 3.4); g.setLineDash([]);
            const nx = -(y2 - y1), ny = x2 - x1, nl = Math.hypot(nx, ny) || 1, sgn = dashed ? -1 : 1;
            haloText(g, label, (x1 + x2) / 2 + (nx / nl) * 13 * sgn, (y1 + y2) / 2 + (ny / nl) * 13 * sgn + 4, color, 11.5);
        };
        arrow({x: 0, y: 0}, B[0], COLORS[0], "p A"); arrow(B[0], P, COLORS[1], "p B");
        if (A) { arrow({x: 0, y: 0}, A[0], fx.mix(COLORS[0], "#ffffff", 0.35), "p′ A", true); arrow(A[0], P, fx.mix(COLORS[1], "#ffffff", 0.35), "p′ B", true); }
        g.globalAlpha = 0.85; arrow({x: 0, y: 0}, P, "#0f172a", ""); g.globalAlpha = 1;
        const [qx, qy] = Q(P); haloText(g, `Σp = ${fmt(Math.hypot(P.x, P.y), 2)}`, qx, qy - 10, "#0f172a", 11.5);
        g.font = draw.font(10.5, 700); g.fillStyle = "#64748b"; g.textAlign = "left";
        g.fillText("bütöv ox — əvvəl · qırıq ox — sonra · qara — cəm", CARD.x + 14, CARD.y + CARD.h - 12);
    }
    function info(g) {
        const b = rt.before || snap(), a = rt.after;
        cardBox(g, INFO, "Ölçmələr", a ? `itən enerji: ${fmt(Math.max(0, rt.lost) / Math.max(1e-9, b.reduce((s, p) => s + M.ke(p.m, Math.hypot(p.vx, p.vy)), 0)) * 100, 1)} %` : "");
        const sum = (list, f) => (list ? fmt(list.reduce((s, p) => s + f(p), 0), 2) : "—");
        const rows = [
            ["Σp (x), kq·m/s", sum(b, p => p.m * p.vx), sum(a, p => p.m * p.vx)],
            ["Σp (y), kq·m/s", sum(b, p => p.m * p.vy), sum(a, p => p.m * p.vy)],
            ["ΣEₖ, C", sum(b, p => M.ke(p.m, Math.hypot(p.vx, p.vy))), sum(a, p => M.ke(p.m, Math.hypot(p.vx, p.vy)))],
            ...[0, 1].map(i => [`|v| ${NAMES[i]}, m/s`, fmt(Math.hypot(b[i].vx, b[i].vy), 2), a ? fmt(Math.hypot(a[i].vx, a[i].vy), 2) : "—"]),
        ];
        g.font = draw.font(11, 800); g.fillStyle = "#64748b"; g.textAlign = "right";
        g.fillText("əvvəl", INFO.x + 236, INFO.y + 48); g.fillText("sonra", INFO.x + INFO.w - 16, INFO.y + 48);
        rows.forEach((r, i) => {
            const y = INFO.y + 70 + i * 21;
            g.font = draw.font(12, 700); g.fillStyle = i > 2 ? COLORS[i - 3] : "#334155"; g.textAlign = "left"; g.fillText(r[0], INFO.x + 16, y);
            g.font = draw.font(12.5, 800); g.fillStyle = "#0f172a"; g.textAlign = "right"; g.fillText(r[1], INFO.x + 236, y); g.fillText(r[2], INFO.x + INFO.w - 16, y);
        });
        if (a) {
            const s0 = Math.hypot(a[0].vx, a[0].vy), s1 = Math.hypot(a[1].vx, a[1].vy);
            const ang = s0 > 0.02 && s1 > 0.02 ? Math.acos(fx.clamp((a[0].vx * a[1].vx + a[0].vy * a[1].vy) / (s0 * s1), -1, 1)) * 180 / Math.PI : null;
            g.font = draw.font(11.5, 700); g.fillStyle = "#7c3aed"; g.textAlign = "left";
            g.fillText(ang == null ? "Şaybalardan biri dayandı." : `Ayrılma bucağı: ${fmt(ang, 1)}°` + (Math.abs(ang - 90) < 1.5 ? " — düz bucaq!" : ""), INFO.x + 16, INFO.y + INFO.h - 12);
        }
    }
    function overlay(g) {
        if (rt.hitAt) for (const h of rt.hitAt) { g.setLineDash([5, 5]); g.strokeStyle = "rgba(15,23,42,.35)"; g.lineWidth = 1.5; g.beginPath(); g.arc(X(h.x), Y(h.y), h.r * SP, 0, 6.283); g.stroke(); g.setLineDash([]); }
        if (rt.slowK < 0.7) { g.globalAlpha = (0.7 - rt.slowK) / 0.58; draw.tag(g, "◷ yavaş çəkiliş", T.x + T.w / 2, T.y + 26, {bg: "rgba(15,23,42,.85)", color: "#fde68a", size: 13, border: "rgba(253,230,138,.4)"}); g.globalAlpha = 1; }
    }
    const knob = i => {                                  // ox şaybanın kənarından başlayır
        const p = cfg.p[i], sp = Math.hypot(p.vx, p.vy), ux = sp > 1e-6 ? p.vx / sp : 1, uy = sp > 1e-6 ? p.vy / sp : 0, d = radius(cfg.m[i]) * SP + sp * VS;
        return {x: X(p.x) + ux * d, y: Y(p.y) + uy * d};
    };
    const discs = [0, 1].map(i => stage.add({
        z: 20 + i, cursor: "grab",
        hit(p) { const c = live(i); return Math.hypot(p.x - X(c.x), p.y - Y(c.y)) < c.r * SP + 4; },
        onPointerDown(p) {
            if (rt.phase !== "setup") rearm();
            const c = cfg.p[i], dx = p.x - X(c.x), dy = p.y - Y(c.y), trail = [{t: performance.now(), x: p.x, y: p.y}];
            rt.held = i;
            return {
                move(q) {
                    const r = radius(cfg.m[i]), o = cfg.p[1 - i], need = r + radius(cfg.m[1 - i]) + 0.02;
                    let nx = fx.clamp((q.x - dx - T.x) / SP, r, TW - r), ny = fx.clamp((q.y - dy - T.y) / SP, r, TH - r);
                    const d = Math.hypot(nx - o.x, ny - o.y);
                    if (d < need) { nx = o.x + ((nx - o.x) / (d || 1)) * need; ny = o.y + ((ny - o.y) / (d || 1)) * need; }
                    c.x = fx.clamp(nx, r, TW - r); c.y = fx.clamp(ny, r, TH - r);
                    trail.push({t: performance.now(), x: q.x, y: q.y}); if (trail.length > 12) trail.shift();
                },
                up() {
                    rt.held = -1;
                    const now = performance.now(), old = trail.find(s => now - s.t < 140) || trail.at(-1), end = trail.at(-1), dt = (end.t - old.t) / 1000;
                    const vx = dt > 0.012 ? (end.x - old.x) / SP / dt : 0, vy = dt > 0.012 ? (end.y - old.y) / SP / dt : 0, sp = Math.hypot(vx, vy);
                    if (sp >= 0.4 && now - end.t < 120) { const k = Math.min(1, V_MAX / sp); c.vx = Math.round(vx * k * 10) / 10; c.vy = Math.round(vy * k * 10) / 10; launch(); }
                    api.changed();
                },
            };
        },
        draw(g, s, {hovered}) {
            const c = live(i), x = X(c.x), y = Y(c.y), r = c.r * SP, tr = rt.trails[i];
            g.fillStyle = fx.rgba(COLORS[i], 0.45);
            for (let k = 0; k < tr.length; k += 2) { g.beginPath(); g.arc(tr[k], tr[k + 1], 2.4, 0, 6.283); g.fill(); }
            g.fillStyle = "rgba(15,23,42,.22)"; g.beginPath(); g.arc(x + 4, y + 6, r, 0, 6.283); g.fill();
            const grad = g.createRadialGradient(x - r * 0.35, y - r * 0.4, 2, x, y, r);
            grad.addColorStop(0, fx.mix(COLORS[i], "#ffffff", 0.55)); grad.addColorStop(0.6, COLORS[i]); grad.addColorStop(1, fx.mix(COLORS[i], "#000000", 0.4));
            g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
            g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r * 0.72, 0, 6.283); g.stroke();
            if (rt.flash[i] > 0) { g.fillStyle = `rgba(255,255,255,${0.6 * rt.flash[i]})`; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); }
            g.fillStyle = "#fff"; g.textAlign = "center"; g.font = draw.font(15, 900); g.fillText(NAMES[i], x, y + 1);
            g.font = draw.font(10.5, 800); g.fillText(`${fmt(c.m, 1)} kq`, x, y + 14);
            const sp = Math.hypot(c.vx, c.vy);
            if (sp > 0.03) draw.arrow(g, x + (c.vx / sp) * r, y + (c.vy / sp) * r, x + (c.vx / sp) * (r + sp * VS), y + (c.vy / sp) * (r + sp * VS), "#15803d", 3.4);
            if (sp > 0.03 || rt.phase === "setup") haloText(g, `v = ${fmt(sp, 2)} m/s`, x, y - r - 8, "#15803d");
            if (hovered || rt.held === i) draw.grabHalo(g, x, y, r + 8, rt.held === i);
        },
    }));
    const knobs = [0, 1].map(i => stage.add({
        z: 40 + i, cursor: "move",
        hit(p) { if (rt.phase !== "setup") return false; const k = knob(i); return Math.hypot(p.x - k.x, p.y - k.y) < 15; },
        onPointerDown() {
            const c = cfg.p[i];
            rt.held = 10 + i;
            return {
                move(q) {
                    const dx = q.x - X(c.x), dy = q.y - Y(c.y), dist = Math.hypot(dx, dy) || 1;
                    const sp = fx.clamp((dist - radius(cfg.m[i]) * SP) / VS, 0, V_MAX);
                    const vx = Math.round((dx / dist) * sp * 10) / 10, vy = Math.round((dy / dist) * sp * 10) / 10;
                    if (vx !== c.vx || vy !== c.vy) { c.vx = vx; c.vy = vy; ctx.sound?.play("tick", {volume: 0.2, pitch: 1 + sp / 4}); }
                },
                up() { rt.held = -1; api.changed(); },
            };
        },
        draw(g, s, {hovered}) {
            if (rt.phase !== "setup") return;
            const k = knob(i), pulse = 0.5 + 0.5 * Math.sin(rt.idle * 3.2 + i);
            g.strokeStyle = `rgba(21,128,61,${0.15 + 0.35 * pulse})`; g.lineWidth = 2; g.beginPath(); g.arc(k.x, k.y, 12 + 4 * pulse, 0, 6.283); g.stroke();
            g.fillStyle = "#fff"; g.beginPath(); g.arc(k.x, k.y, 8.5, 0, 6.283); g.fill();
            g.strokeStyle = "#15803d"; g.lineWidth = hovered || rt.held === 10 + i ? 4 : 3; g.stroke();
        },
    }));
    const button = stage.add({
        z: 10, x: BTN.x + BTN.w / 2, y: BTN.y + BTN.h + 8, w: BTN.w + 16, h: BTN.h + 20,
        onClick() { toggle(); },
        draw(g, s, {hovered}) {
            const setup = rt.phase === "setup", t = (rt.idle % 1.8) / 1.8;
            benchButton(g, kit, BTN, setup ? "▶  BAŞLAT" : "↺  BAŞLANĞICA", setup ? "go" : "back", {hovered, pulse: setup ? 1 - t : 0});
        },
    });
    const objects = [particles, ...discs, ...knobs, button];

    // yan panel (yalnız bu səhnədə)
    const sec = ctx.side.section("2D bilyard");
    const row = sec.row();
    const goBtn = row.button({label: "Başlat", kind: "primary", onClick: toggle});
    LAYOUTS.forEach(l => row.button({label: l.label, onClick: () => { cfg.p = l.p.map(p => ({...p})); rearm(); api.changed(); ctx.sound?.play("click"); }}));
    const mS = [0, 1].map(i => sec.slider({label: `${NAMES[i]} şaybası · kütlə`, min: 0.5, max: 3, step: 0.5, value: cfg.m[i], unit: "kq", digits: 1,
        onInput: v => { cfg.m[i] = v; rearm(); }, onChange: () => api.changed()}));
    const eS = sec.slider({label: "Şaybaların bərpa əmsalı e", min: 0, max: 1, step: 0.05, value: cfg.e, digits: 2, onInput: v => { cfg.e = v; rearm(); }, onChange: () => api.changed()});
    sec.note("İmpuls vektordur: toqquşmada yalnız mərkəzləri birləşdirən xətt boyunca ötürülür. Bərabər kütləli elastik çəp zərbədən sonra şaybalar bir-birinə 90° bucaq altında ayrılır.");
    rearm();
    return {
        background, overlay, update, hintText: () => "Şaybanı sürükləyin, oxun ucunu çəkin və «Başlat» basın.",
        show(on) { for (const o of objects) o.hidden = !on; sec.host.hidden = !on; if (!on) { particles.clear(); rearm(); } },
        reset() { cfg.m = [1, 1]; cfg.e = 1; cfg.p = LAYOUTS[1].p.map(p => ({...p})); mS.forEach(s => s.set(1)); eS.set(1); particles.clear(); rearm(); },
        save: () => ({m: cfg.m.slice(), e: cfg.e, p: cfg.p.map(p => ({x: p.x, y: p.y, vx: p.vx, vy: p.vy}))}),
    };
}
