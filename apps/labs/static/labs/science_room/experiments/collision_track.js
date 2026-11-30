// Toqquşmalar — «Hava yolu» səhnəsi: arabacıqlar, yüklər, sürət oxları, işəsalma, zərbə effektləri.
// Fizika collision_model.js-dədir; burada yalnız səhnə obyektləri, jestlər və görüntü var.
import * as M from "./collision_model.js";
import * as D from "./collision_draw.js";

const {S, X0, RAIL, BENCH, DECK, MID, COLORS, NAMES, px} = D;
const BTN = {x: 566, y: 620, w: 214, h: 52};
const BOARD_P = {x: 348, y: 60, w: 412, h: 192}, BOARD_E = {x: 772, y: 60, w: 404, h: 192};
const PILES = [{w: 0.5, x: 78, label: "0,5 kq"}, {w: 1, x: 178, label: "1 kq"}, {w: 2, x: 278, label: "2 kq"}];
const MIN_GAP = 2 * M.HALF + 0.3;
export const DEF_X = {2: [0.9, 2.8, 3.6], 3: [0.55, 2.0, 3.45]};
const BOOM_X = [2 - M.HALF, 2 + M.HALF, 3.45];

export function createTrack(ctx, st, api) {
    const {stage, kit} = ctx, {draw, fx, fmt} = kit;
    const rt = {
        phase: "setup", world: null, before: null, after: null, last: null, boomE: 0,
        heat: [[0, 0], [0, 0], [0, 0]], wheel: [0, 0, 0], flash: [0, 0, 0], logged: new Set(),
        slowK: 1, slowHold: 0, ghosts: [], ghostT: 0, sampleT: 0, held: -1, loose: null, hoverDrop: -1, active: true, idle: 0,
    };
    const eff = () => (st.bumper === "partial" ? st.e : st.bumper === "inelastic" ? 0 : 1);
    const boomMode = () => st.bumper === "explosion";
    const live = i => (rt.world ? rt.world.carts[i] : {x: st.carts[i].x0, v: boomMode() ? 0 : st.carts[i].v, m: st.carts[i].m});
    const particles = fx.createParticles({z: 60});
    stage.add(particles);

    /** Başlanğıc düzülüşü yoxla: sıra, aralıq, partlayışda A və B yan-yana. */
    function layout(reset) {
        const n = st.n, c = st.carts;
        if (boomMode()) { BOOM_X.forEach((x, i) => { if (reset || i < 2) c[i].x0 = x; }); if (reset) c[2].x0 = BOOM_X[2]; }
        else if (reset) DEF_X[n].forEach((x, i) => { c[i].x0 = x; });
        if (boomMode()) { c[1].x0 = c[0].x0 + 2 * M.HALF; if (n > 2) c[2].x0 = Math.max(c[2].x0, c[1].x0 + MIN_GAP); }
        else for (let i = 1; i < n; i++) c[i].x0 = Math.max(c[i].x0, c[i - 1].x0 + MIN_GAP);
        for (let i = n - 1; i >= 0; i--) {
            const hi = i === n - 1 ? M.LEN - M.HALF - 0.05 : c[i + 1].x0 - (boomMode() && i === 0 ? 2 * M.HALF : MIN_GAP);
            c[i].x0 = Math.min(c[i].x0, hi);
        }
        c[0].x0 = Math.max(c[0].x0, M.HALF + 0.05);
    }
    function snapshot(vs) { return st.carts.slice(0, st.n).map((c, i) => ({m: c.m, v: vs ? vs[i] : live(i).v})); }
    function rearm() {
        rt.phase = "setup"; rt.world = null; rt.after = null; rt.last = null; rt.boomE = 0; rt.logged.clear();
        rt.ghosts = []; rt.slowK = 1; rt.slowHold = 0; rt.heat.forEach(h => { h[0] = h[1] = 0; });
        layout(false);
        rt.before = null;
        api.phase("setup");
    }
    function launch() {
        if (rt.phase !== "setup") return;
        const n = st.n, boom = boomMode();
        if (!boom && st.carts.slice(0, n).every(c => Math.abs(c.v) < 1e-6)) {
            ctx.toast("Əvvəlcə arabacığa sürət verin: yaşıl oxun ucunu çəkin və ya arabacığı itələyib buraxın.", {kind: "warn"});
            ctx.sound?.play("error", {volume: 0.5});
            return;
        }
        rt.world = M.createWorld(st.carts.slice(0, n).map((c, i) => ({x: c.x0, v: boom ? 0 : c.v, m: c.m, grp: boom && i === 1 ? 0 : i})),
            {e: eff(), sticky: st.bumper === "inelastic", walls: st.walls, mu: st.friction ? st.mu : 0});
        rt.phase = "run"; rt.after = null; rt.last = null; rt.ghosts = []; rt.ghostT = 0; rt.sampleT = -1; rt.logged.clear();
        rt.before = null;
        api.runStart();
        if (boom) {
            rt.boomE = st.charge;
            const ev = M.explode(rt.world, 0, st.charge);
            onEvent(ev);
        } else ctx.sound?.play("whoosh", {volume: 0.5});
        api.phase("run");
        ctx.hint("");
    }

    // ── hadisələr: effektlər + jurnal ───────────────────────────────────
    function onEvent(ev) {
        const x = px(ev.x), y = MID;
        if (ev.type === "hit" || ev.type === "boom") {
            rt.before = snapshot(ev.pre);
            rt.after = snapshot(ev.post);
            rt.last = ev;
            rt.flash[ev.i] = rt.flash[ev.j] = 1;
            rt.slowHold = st.slow && !rt.logged.has(`${ev.i}-${ev.j}`) ? 0.55 : 0;
        }
        if (ev.type === "boom") {
            const power = fx.clamp(0.45 + ev.E / 9, 0.45, 2.2);
            fx.explode(particles, {x, y, power, floor: RAIL, shards: 5, shardColor: "#94a3b8"});
            stage.shake(6 * power, 0.45);
            ctx.sound?.play(ev.E >= 6 ? "boom" : "bang", {volume: 0.6 + ev.E / 30});
            log(ev);
        } else if (ev.type === "hit") {
            const J = ev.J, kind = st.bumper, color = kind === "inelastic" ? "#f0abfc" : kind === "partial" ? "#fdba74" : "#fde68a";
            particles.emit({x, y, kind: "flash", size: 34 + 16 * J, life: 0.18, color: fx.rgba(color, 0.85)});
            particles.emit({x, y, kind: "ring", size: 6, grow: 150 + 50 * J, life: 0.35, color: "rgba(255,255,255,.8)"});
            particles.emit({x, y, count: Math.round(fx.clamp(6 + J * 7, 6, 60)), kind: "spark", angle: -Math.PI / 2, spread: 5.4, speed: 190 + 60 * J, life: 0.7, size: 4.4, color, gravity: 620, drag: 1.3, floor: RAIL});
            particles.emit({x, y: RAIL - 4, count: Math.round(fx.clamp(2 + J * 2, 2, 14)), kind: "smoke", angle: -Math.PI / 2, spread: 2.4, speed: 30 + 8 * J, life: 0.9, size: 9, grow: 16, color: "rgba(120,130,145,.35)", gravity: -20, drag: 1.2, jitter: 10});
            stage.shake(fx.clamp(1.2 + J * 1.5, 1.5, 12), 0.3);
            const vol = fx.clamp(0.3 + J / 5, 0.3, 1.3);
            if (ev.stuck) ctx.sound?.play("thud", {volume: vol});
            else { ctx.sound?.play("hit", {volume: vol, pitch: 0.9 + 0.5 * ev.e}); if (ev.e > 0.9) ctx.sound?.play("clink", {volume: vol * 0.8, pitch: 0.8}); }
            if (ev.lost > 1e-3) {
                const h = fx.clamp(0.3 + ev.lost / 3, 0.3, 1);
                rt.heat[ev.i][1] = Math.max(rt.heat[ev.i][1], h); rt.heat[ev.j][0] = Math.max(rt.heat[ev.j][0], h);
                particles.emit({x, y: y - 10, count: 5, kind: "smoke", angle: -Math.PI / 2, spread: 0.8, speed: 40, life: 1.4, size: 8, grow: 12, color: "rgba(251,146,60,.4)", gravity: -30, wobble: 14});
            }
            log(ev);
        } else if (ev.type === "wall") {
            particles.emit({x, y, count: Math.round(fx.clamp(4 + ev.J * 3, 4, 26)), kind: "spark", angle: ev.side < 0 ? 0 : Math.PI, spread: 2.4, speed: 140 + 30 * ev.J, life: 0.4, size: 3, color: "#fecaca", gravity: 600, drag: 1.5, floor: RAIL});
            stage.shake(fx.clamp(ev.J * 0.8, 1, 6), 0.2);
            ctx.sound?.play("hit", {volume: fx.clamp(0.25 + ev.J / 8, 0.25, 1), pitch: 1.5});
        } else if (ev.type === "catch") {
            particles.emit({x: x + (ev.soft ? 0 : -ev.side * 8), y: RAIL - 20, count: 7, kind: "smoke", angle: -Math.PI / 2, spread: 2.6, speed: 40, life: 0.8, size: 9, grow: 18, color: "rgba(217,164,65,.4)", gravity: -15, drag: 1.4, jitter: 8});
            ctx.sound?.play("thud", {volume: fx.clamp(0.2 + Math.abs(ev.v) * ev.M / 10, 0.2, 0.8), pitch: 1.3});
        }
    }
    function log(ev) {
        const key = `${ev.i}-${ev.j}`;
        if (rt.logged.has(key)) return;
        rt.logged.add(key);
        const names = ids => ids.map(k => NAMES[k]).join("+");
        api.collision({
            type: ev.type === "boom" ? "explosion" : boomMode() ? "elastic" : st.bumper, e: ev.type === "boom" ? null : ev.e, E: ev.type === "boom" ? ev.E : 0, n1: names(ev.ia), n2: names(ev.ib),
            m1: ev.mA, m2: ev.mB, v1: ev.vA, v2: ev.vB, u1: ev.uA, u2: ev.uB, lost: ev.lost,
        });
    }

    // ── yeniləmə ────────────────────────────────────────────────────────
    function update(dt, real) {
        rt.idle += real;
        for (let i = 0; i < 3; i++) {
            rt.flash[i] = Math.max(0, rt.flash[i] - real * 4);
            rt.heat[i][0] = Math.max(0, rt.heat[i][0] - dt * 0.3); rt.heat[i][1] = Math.max(0, rt.heat[i][1] - dt * 0.3);
        }
        if (rt.phase !== "run" || !rt.world) return;
        const w = rt.world;
        let target = 1;
        if (st.slow) {
            const ni = M.nextImpact(w);
            if (ni && ni.t < 0.06 && !rt.logged.has(`${ni.i}-${ni.i + 1}`)) target = 0.12;
            if (rt.slowHold > 0) { rt.slowHold -= real; target = 0.12; }
        }
        rt.slowK += (target - rt.slowK) * Math.min(1, real * (target < rt.slowK ? 30 : 6));
        const sim = dt * rt.slowK;
        if (sim <= 0) return;
        for (const ev of M.step(w, sim, [])) onEvent(ev);
        for (const c of w.carts) rt.wheel[c.id] += (c.v * sim) / D.WHEEL_R;
        rt.ghostT += sim;
        if (rt.ghostT >= 0.25) { rt.ghostT -= 0.25; rt.ghosts.push(px(M.totals(w).xcm)); if (rt.ghosts.length > 40) rt.ghosts.shift(); }
        if (w.t - rt.sampleT >= 0.02) { rt.sampleT = w.t; api.sample(w.t, w.carts.map(c => c.m * c.v)); }
        if (w.carts.every(c => c.caught || Math.abs(c.v) < 1e-4)) {
            rt.phase = "done";
            api.sample(w.t, w.carts.map(c => c.m * c.v));
            api.phase("done");
        }
    }

    // ── fon və üst qat ──────────────────────────────────────────────────
    function boards(g) {
        const n = st.n, a = rt.after, b = a ? rt.before : snapshot();
        const part = (list, f) => list.map((c, i) => ({v: f(c), color: COLORS[i], name: NAMES[i]}));
        D.momentumBoard(g, kit, BOARD_P, {
            rows: [{label: "Əvvəl", parts: part(b, c => c.m * c.v)}, {label: "Sonra", parts: a ? part(a, c => c.m * c.v) : null}],
            note: n > 2 ? "A + B + C" : "",
        });
        const eb = part(b, c => M.ke(c.m, c.v)), ea = a ? part(a, c => M.ke(c.m, c.v)) : null;
        const boom = boomMode() && (rt.phase === "setup" || rt.last?.type === "boom");
        if (boom) eb.push({v: st.charge, color: D.CHARGE, pot: true});
        const lost = rt.last && rt.last.type === "hit" ? rt.last.lost : 0;
        if (ea && lost > 1e-4) ea.push({v: lost, color: D.HEAT, hatch: true});
        const e0 = rt.last ? M.ke(rt.last.mA, rt.last.vA) + M.ke(rt.last.mB, rt.last.vB) : 0;
        D.energyBoard(g, kit, BOARD_E, {
            rows: [{label: "Əvvəl", parts: eb}, {label: "Sonra", parts: ea}],
            right: !a ? "" : rt.last.type === "boom" ? `yay enerjisi → Eₖ: ${fmt(rt.last.E, 1)} C` : `itən enerji: ${fmt(e0 > 0 ? (lost / e0) * 100 : 0, 1)} %`,
            rightColor: lost > 1e-4 ? "#c2410c" : "#15803d",
            legend: [...NAMES.slice(0, n).map((nm, i) => ({label: `Eₖ ${nm}`, color: COLORS[i]})), boom ? {label: "yay enerjisi", color: D.CHARGE} : {label: "istilik, deformasiya", color: D.HEAT}],
        });
    }
    function background(g) {
        draw.room(g, stage.W, stage.H, {benchY: BENCH, shelf: {x: 20, y: 132, w: 314}, window: false, tint: "#e8eef5"});
        boards(g);
        D.drawTrack(g, kit, {walls: st.walls});
        // masanın ön üzü: qısa təlimat + cihazlar
        g.font = draw.font(12.5, 700); g.fillStyle = "rgba(226,232,240,.62)"; g.textAlign = "left";
        ["① Rəfdəki yükü arabacığa sürükləyin (kütlə)", "② Yaşıl oxun ucunu çəkin və ya arabacığı itələyib buraxın (sürət)", "③ «Başlat» — toqquşmanı izləyin, jurnal özü dolur"]
            .forEach((line, i) => g.fillText(line, 40, 628 + i * 24));
        const tot = rt.world ? M.totals(rt.world) : null;
        const p0 = st.carts.slice(0, st.n).reduce((s, c) => s + c.m * (boomMode() ? 0 : c.v), 0);
        draw.lcd(g, 836, 626, 120, 34, `${fmt(rt.world ? rt.world.t : 0, 2)} s`, {title: "Vaxt"});
        draw.lcd(g, 1000, 626, 160, 34, fmt(tot ? tot.p : p0, 2), {title: "Σp, kq·m/s", color: "#fde68a", bg: "#1c1917"});
    }
    function overlay(g) {
        const n = st.n;
        for (let i = 0; i < n; i++) {
            const c = live(i);
            D.drawVectors(g, kit, {x: px(c.x), m: c.m, v: c.v, p: c.m * c.v, color: COLORS[i], showV: st.showV, showP: st.showP, planned: rt.phase === "setup"});
        }
        if (st.showCM) {
            const list = Array.from({length: n}, (_, i) => live(i));
            const Mt = list.reduce((s, c) => s + c.m, 0), xcm = list.reduce((s, c) => s + c.m * c.x, 0) / Mt, vcm = list.reduce((s, c) => s + c.m * c.v, 0) / Mt;
            D.drawCom(g, kit, px(xcm), rt.ghosts, `kütlə mərkəzi · v = ${fmt(vcm, 2)} m/s`);
        }
        if (rt.loose) D.drawSlabs(g, rt.loose.x, rt.loose.y + D.SLAB / 2, 1, 88, rt.loose.a ?? 1);
        if (rt.slowK < 0.7) {
            const a = (0.7 - rt.slowK) / 0.58;
            const v = g.createRadialGradient(600, 430, 220, 600, 430, 760);
            v.addColorStop(0, "rgba(15,23,42,0)"); v.addColorStop(1, `rgba(15,23,42,${0.4 * a})`);
            g.fillStyle = v; g.fillRect(0, 0, stage.W, stage.H);
            g.globalAlpha = a; draw.tag(g, "◷ yavaş çəkiliş", 600, 290, {bg: "rgba(15,23,42,.85)", color: "#fde68a", size: 13, border: "rgba(253,230,138,.4)"}); g.globalAlpha = 1;
        }
    }

    // ── obyektlər: arabacıqlar, sürət dəstəkləri, yüklər, düymə ─────────
    function bumperLen(i, side) {
        const n = st.n, c = live(i), j = i + side;
        const gap = j >= 0 && j < n ? Math.abs(live(j).x - c.x) * S - M.BODY * S : ((side < 0 ? c.x : M.LEN - c.x) - M.BODY / 2) * S * 2;
        return fx.clamp(gap / 2, M.BUMP_MIN * S, M.BUMP_NAT * S);
    }
    function addMass(i, dm) {
        const c = st.carts[i], next = fx.clamp(c.m + dm, M.M_MIN, M.M_MAX);
        if (next === c.m) { ctx.toast(dm > 0 ? "Arabacıq doludur — ən çox 5 kq." : "Arabacığın öz kütləsi 0,5 kq-dır.", {kind: "warn"}); ctx.sound?.play("error", {volume: 0.4}); return false; }
        c.m = next; rt.flash[i] = 0.8;
        ctx.sound?.play(dm > 0 ? "clink" : "tick", {volume: 0.5, pitch: 0.7});
        rearm(); api.sync(); api.changed();
        return true;
    }
    const objects = [particles];
    const carts = [0, 1, 2].map(i => stage.add({
        z: 20 + i, cart: i, cursor: "grab",
        hit(p) { if (i >= st.n) return false; const c = live(i); return Math.abs(p.x - px(c.x)) < 66 && p.y > D.stackTop(c.m) - 4 && p.y < RAIL + 4; },
        onPointerDown(p) {
            if (rt.phase !== "setup") { rearm(); ctx.sound?.play("tick", {volume: 0.4}); }
            const c = st.carts[i];
            if (p.y < DECK - 1 && c.m > M.M_MIN) return pullSlab(i, p);
            const dx = p.x - px(c.x0), trail = [{t: performance.now(), x: p.x}];
            rt.held = i;
            ctx.hint(boomMode() ? "Arabacıqları yol boyu sürüşdürün, sonra «Burax» basın." : "Yerini dəyişin və ya sürətlə itələyib buraxın — arabacıq həmin sürətlə gedəcək.");
            return {
                move(q) {
                    const pair = boomMode() && i < 2, first = pair ? 0 : i, last = pair ? 1 : i, old = c.x0;
                    const lo = first === 0 ? M.HALF + 0.05 : st.carts[first - 1].x0 + MIN_GAP;
                    const hi = last === st.n - 1 ? M.LEN - M.HALF - 0.05 : st.carts[last + 1].x0 - MIN_GAP;
                    const want = (q.x - dx - X0) / S;
                    if (pair) {
                        const a = fx.clamp(want - (i === 1 ? 2 * M.HALF : 0), lo, Math.max(lo, hi - 2 * M.HALF));
                        st.carts[0].x0 = a; st.carts[1].x0 = a + 2 * M.HALF;
                        rt.wheel[1 - i] += (c.x0 - old) / D.WHEEL_R;
                    } else c.x0 = fx.clamp(want, lo, Math.max(lo, hi));
                    rt.wheel[i] += (c.x0 - old) / D.WHEEL_R;
                    trail.push({t: performance.now(), x: q.x});
                    if (trail.length > 12) trail.shift();
                },
                up() {
                    rt.held = -1; ctx.hint("");
                    const now = performance.now(), old = trail.find(s => now - s.t < 140) || trail.at(-1), end = trail.at(-1);
                    const speed = end.t - old.t > 12 ? ((end.x - old.x) / S) / ((end.t - old.t) / 1000) : 0;
                    if (!boomMode() && Math.abs(speed) >= 0.35 && now - end.t < 120) {
                        c.v = Math.round(fx.clamp(speed, -M.V_MAX, M.V_MAX) * 10) / 10;
                        api.sync(); launch();
                    }
                    api.changed();
                },
            };
        },
        draw(g, s, {hovered}) {
            if (i >= st.n) return;
            const c = live(i), w = rt.world?.carts[i];
            D.drawCart(g, kit, {
                x: px(c.x), m: c.m, color: COLORS[i], name: NAMES[i], wheel: rt.wheel[i], kind: st.bumper === "explosion" ? "elastic" : st.bumper,
                lenL: bumperLen(i, -1), lenR: bumperLen(i, 1), v: rt.phase === "run" ? c.v * rt.slowK : 0, heatL: rt.heat[i][0], heatR: rt.heat[i][1],
                hovered: hovered && rt.phase === "setup", held: rt.held === i, flash: rt.flash[i], caught: w?.caught,
            });
            if (rt.hoverDrop === i) { g.strokeStyle = "rgba(37,99,235,.9)"; g.lineWidth = 2.5; g.setLineDash([6, 5]); draw.roundRect(g, px(c.x) - 48, D.stackTop(c.m) - 15, 96, 13, 4); g.stroke(); g.setLineDash([]); }
            if (i === 0 && boomMode() && rt.phase === "setup") D.drawCharge(g, kit, px(c.x + M.HALF), stage.time + rt.idle, st.charge);
        },
    }));
    function pullSlab(i, p) {
        const c = st.carts[i];
        c.m -= 0.5; rearm(); api.sync();
        rt.loose = {x: p.x, y: p.y, from: i};
        ctx.sound?.play("tick", {volume: 0.5});
        const over = q => carts.findIndex((o, k) => k !== i && k < st.n && Math.abs(q.x - px(st.carts[k].x0)) < 72 && q.y > D.stackTop(st.carts[k].m) - 80 && q.y < RAIL);
        return {
            move(q) { rt.loose.x = q.x; rt.loose.y = q.y; rt.hoverDrop = over(q); },
            up(q) {
                const k = over(q), back = Math.abs(q.x - px(c.x0)) < 72 && q.y > D.stackTop(c.m) - 70;
                rt.hoverDrop = -1;
                if (k >= 0 && st.carts[k].m < M.M_MAX) { rt.loose = null; addMass(k, 0.5); }
                else if (back) { rt.loose = null; addMass(i, 0.5); }
                else { const l = rt.loose; stage.tween(l, {x: PILES[0].x, y: 110, a: 0}, 0.35).then(() => { if (rt.loose === l) rt.loose = null; }); rearm(); api.changed(); }
            },
        };
    }
    const knobPos = i => { const c = st.carts[i]; return {x: px(c.x0) + c.v * 40, y: D.stackTop(c.m) - 16}; };
    const knobs = [0, 1, 2].map(i => stage.add({
        z: 40 + i, cursor: "ew-resize",
        hit(p) { if (i >= st.n || rt.phase !== "setup" || boomMode() || !st.showV) return false; const k = knobPos(i); return Math.hypot(p.x - k.x, p.y - k.y) < 15; },
        onPointerDown() {
            const c = st.carts[i];
            rt.held = 10 + i;
            return {
                move(q) {
                    const v = Math.round(fx.clamp((q.x - px(c.x0)) / 40, -M.V_MAX, M.V_MAX) * 10) / 10;
                    if (v !== c.v) { c.v = v; api.sync(); ctx.sound?.play("tick", {volume: 0.25, pitch: 1 + Math.abs(v) / 4}); }
                },
                up() { rt.held = -1; api.changed(); },
            };
        },
        draw(g, s, {hovered}) {
            if (i >= st.n || rt.phase !== "setup" || boomMode() || !st.showV) return;
            const k = knobPos(i), on = rt.held === 10 + i, pulse = 0.5 + 0.5 * Math.sin((stage.time + rt.idle) * 3.2 + i);
            g.strokeStyle = fx.rgba(D.VCOL, 0.15 + 0.35 * pulse); g.lineWidth = 2; g.beginPath(); g.arc(k.x, k.y, 12 + 4 * pulse, 0, 6.283); g.stroke();
            g.fillStyle = "#fff"; g.beginPath(); g.arc(k.x, k.y, 8.5, 0, 6.283); g.fill();
            g.strokeStyle = D.VCOL; g.lineWidth = on || hovered ? 4 : 3; g.stroke();
            g.fillStyle = D.VCOL; g.font = draw.font(10, 900); g.textAlign = "center"; g.fillText("↔", k.x, k.y + 3.5);
        },
    }));
    const piles = PILES.map(pile => stage.add({
        x: pile.x, y: 130, w: 96, h: 64, z: 30, draggable: true, weight: pile.w,
        onGrab() { ctx.sound?.play("tick", {volume: 0.4}); ctx.hint("Yükü arabacığın üstünə buraxın."); },
        onDrop() { ctx.hint(""); return false; },
        draw(g, s, {hovered, dragging}) {
            const n = pile.w / 0.5, home = this.home;
            D.drawSlabs(g, home.x, 132, n, 88, dragging ? 0.4 : 1);
            draw.tag(g, pile.label, home.x, 160, {size: 11});
            if (hovered && !dragging) draw.grabHalo(g, home.x, 132 - n * 4, 40 + n * 2, false);
            if (dragging || this.x !== home.x || this.y !== home.y) D.drawSlabs(g, this.x, this.y, n);
        },
    }));
    const zones = [0, 1, 2].map(i => stage.zone({
        get x() { return px(live(i).x) - 74; }, get y() { return D.stackTop(live(i).m) - 80; }, w: 148, get h() { return RAIL - this.y; },
        get label() { return `${NAMES[i]} arabacığına qoy`; }, disabled: false,
        accepts: o => !!o.weight && i < st.n,
        onDrop(o) { ctx.hint(""); o.x = o.home.x; o.y = o.home.y; addMass(i, o.weight); return true; },
    }));
    const button = stage.add({
        z: 10, x: BTN.x + BTN.w / 2, y: BTN.y + BTN.h + 8, w: BTN.w + 16, h: BTN.h + 20,
        onClick() { toggle(); },
        draw(g, s, {hovered}) {
            const setup = rt.phase === "setup";
            const t = ((stage.time + rt.idle) % 1.8) / 1.8;
            D.benchButton(g, kit, BTN, setup ? (boomMode() ? "✹  BURAX" : "▶  BAŞLAT") : "↺  BAŞLANĞICA", setup ? (boomMode() ? "boom" : "go") : "back", {hovered, pulse: setup || rt.phase === "done" ? 1 - t : 0});
        },
    });
    objects.push(...carts, ...knobs, ...piles, button);
    function toggle() { if (rt.phase === "setup") launch(); else { rearm(); ctx.sound?.play("click"); } }
    function show(on) {
        rt.active = on;
        for (const o of objects) o.hidden = !on;
        for (const z of zones) z.disabled = !on;
        if (!on) { particles.clear(); if (rt.phase !== "setup") rearm(); }
    }
    rearm();
    return {
        rt, show, background, overlay, update, launch, rearm, toggle, layout,
        clearFx() { particles.clear(); },
        hintText: () => (boomMode() ? "«Burax» basın — arabacıqlar əks tərəflərə uçacaq." : "Yaşıl oxun ucunu çəkin, ya da arabacığı itələyib buraxın."),
        /** Yan paneldəki cədvəl üçün: toqquşmadan əvvəl/sonra vəziyyət. */
        view() { return {phase: rt.phase, before: rt.after ? rt.before : snapshot(), after: rt.after, last: rt.last, world: rt.world}; },
    };
}
