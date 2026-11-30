// Kimya · Qaz qabarcıqları — səhnə: rəf (bərk maddələr, HCl, çöplər, əhəng suyu), su hamamında kolba,
// tıxac + şlanq, qaz şprisi, su vannası + silindr, divar saniyəölçəni. Fizika/kimya bubbles_model.js-də,
// vəziyyət və jurnal bubbles.js-də (lab obyekti).
import * as M from "./bubbles_model.js";
import * as D from "./bubbles_draw.js";
import {createFeel} from "./bubbles_feel.js";

export const BENCH = 560;
export const FLASK = {x: 330, by: 548, w: 124, h: 184};
const NECK = FLASK.by - FLASK.h, BATH = {x: 330, by: BENCH, w: 210, h: 96};
const CTRL = {x: 160, by: BENCH}, SHELF = 210;
const DISH_X = i => 62 + i * 98;
const STOP_REST = {x: 500, y: 530}, STOP_SEAT = {x: FLASK.x, y: NECK - 8};
const NOZZLE = {x: D.SYR.x0 - 14, y: D.SYR.y}, CYL_END = {x: D.CYL.x - 4, y: D.CYL.mouth + 10}, HOSE_REST = {x: 720, y: 552};
export const TIMER = {x: 1080, y: 110};
const GAS_FILL = "rgba(255,255,255,.7)";

export function buildScene(ctx, lab) {
    const {stage, kit} = ctx, {fx, draw} = kit, st = lab.st;
    const bubs = [];            // öz qabarcıqlarımız: açıq fonda görünən kontur
    const bubLayer = cyl => ({z: cyl ? 19.5 : 31, draw(g) {
        for (const b of bubs) {
            if (b.cyl !== cyl) continue;
            g.beginPath(); g.arc(b.x, b.y, b.r, 0, 6.283);
            g.fillStyle = "rgba(255,255,255,.45)"; g.fill();
            g.lineWidth = 1; g.strokeStyle = "rgba(55,105,135,.75)"; g.stroke();
            g.fillStyle = "rgba(255,255,255,.95)"; g.beginPath(); g.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.3, 0, 6.283); g.fill();
        }
    }});
    stage.add(bubLayer(false)); stage.add(bubLayer(true));
    const pBub = stage.add(fx.createParticles({z: 31}));
    function bubble(x, y, r, vy, ceil, cyl) { if (bubs.length < 320) bubs.push({x, y, r: r * fx.rand(0.7, 1.25), vy: vy * fx.rand(0.8, 1.2), ph: Math.random() * 6.28, ceil, cyl}); }
    const pFx = stage.add(fx.createParticles({z: 60}));
    const feel = createFeel(ctx, lab, {FLASK, particles: pFx});
    let surfaceY = FLASK.by, flash = 0, escNoted = false;

    stage.on("background", g => {
        draw.room(g, stage.W, stage.H, {benchY: BENCH, shelf: false, window: false, tint: "#e7eef2"});
        draw.shelfBoard(g, 16, SHELF, 960);
        M.SOLIDS.forEach((s, i) => draw.tag(g, s.name, DISH_X(i), SHELF + 34, {size: 10}));
        draw.tag(g, "Yanan / közərən çöp", 760, SHELF + 34, {size: 10});
        draw.tag(g, "Əhəng suyu", 905, SHELF + 34, {size: 10});
        D.bathBack(g, BATH.x, BATH.by, BATH.w, BATH.h);
        D.troughBack(g);
        draw.thermometer(g, BATH.x + 86, BATH.by - 16, 150, st.bathT, 0, 70);
    });

    // ── kolba (su hamamında) ─────────────────────────────────────────────
    stage.add({z: 30, draw(g) {
        const f = st.flask, s = M.SOLID[f.solid], mlps = lab.mlps();
        const frac = f.V / 75;
        const tint = f.fe > 0 ? fx.mix("#cde9f0", "#a8d08d", Math.min(1, f.fe / 0.004)) : "#cde9f0";
        surfaceY = D.flask(g, {x: FLASK.x, by: FLASK.by, w: FLASK.w, h: FLASK.h, frac, color: tint, t: stage.time,
            agitation: Math.min(1, mlps / 2), foam: f.solid === "caco3" ? Math.min(1, mlps / 1.5) : 0,
            inner: (g2, sy) => {
                if (sy == null || !s) return;
                const k = f.n / (s.mass / s.M);
                D.pieces(g2, f.solid, FLASK.x, FLASK.by - 3, Math.min(2, k), 74, f.solid === "mg" ? Math.min(14, mlps * 5) : 0);
            }});
    }});
    stage.add({z: 32, draw(g) { D.bathFront(g, BATH.x, BATH.by, BATH.w, BATH.h, st.bathT, stage.time); }});

    // ── termostat dəstəyi ────────────────────────────────────────────────
    const knobA = T => Math.PI * 0.75 + ((T - 10) / 50) * Math.PI * 1.5;
    stage.add({
        z: 25, x: CTRL.x, y: CTRL.by, w: 100, h: 112, cursor: "grab",
        draw(g) { D.controller(g, CTRL.x, CTRL.by, st.setT, st.bathT, knobA(st.setT)); },
        hit(p) { return Math.hypot(p.x - CTRL.x, p.y - (CTRL.by - 36)) < 24; },
        onPointerDown() {
            ctx.hint("Dəstəyi fırladın: temperatur 10–60 °C.");
            return {
                move(p) {
                    let a = Math.atan2(p.y - (CTRL.by - 36), p.x - CTRL.x);
                    if (a < Math.PI * 0.5) a += Math.PI * 2;
                    const T = fx.clamp(10 + ((a - Math.PI * 0.75) / (Math.PI * 1.5)) * 50, 10, 60);
                    lab.setT(Math.round(T));
                },
                up() { ctx.hint(""); ctx.changed(); },
            };
        },
    });

    // ── rəf: qablar, HCl, çöplər, əhəng suyu ─────────────────────────────
    const dishes = M.SOLIDS.map((s, i) => stage.add({
        solid: s, x: DISH_X(i), y: SHELF, w: 96, h: 52, z: 40, draggable: true, tilt: 0, busy: false,
        draw(g, _s, {hovered, dragging}) { D.dish(g, this.x, this.y, s.id, this.tilt, hovered && !dragging, this.empty); },
        onDrop() { return false; },
    }));
    const acidBottle = stage.add({
        acid: true, x: 650, y: SHELF, w: 64, h: 100, z: 40, draggable: true, tilt: 0,
        draw(g, _s, {hovered, dragging}) {
            draw.bottle(g, {x: this.x, y: this.y, w: 56, h: 92, color: "#dbeafe", label: `${kit.fmt(st.acidC, 1)} M`, formula: "HCl", level: 0.7, tilt: this.tilt, lifted: dragging});
            if (hovered && !dragging) draw.grabHalo(g, this.x, this.y - 50, 52, false);
        },
        onDrop() { return false; },
    });
    acidBottle.home = {x: acidBottle.x, y: acidBottle.y};
    const tools = [
        {kind: "flame", x: 748, y: SHELF - 4, mode: "flame"},
        {kind: "glow", x: 772, y: SHELF - 4, mode: "glow"},
    ].map(t => stage.add({
        ...t, w: 26, h: 130, z: 41, draggable: true, out: 0, tilt: t.kind === "flame" ? -0.12 : 0.12,
        draw(g, _s, {hovered}) {
            const mode = this.out > 0 ? "out" : this.mode;
            D.splint(g, this.x, this.y, mode, stage.time, this.tilt);
            if (hovered) draw.grabHalo(g, this.x, this.y - 70, 26, false);
        },
        onGrab() { this.tilt = -0.25; }, onDrop() { this.tilt = this.kind === "flame" ? -0.12 : 0.12; return false; },
        update(dt) { if (this.out > 0) this.out -= dt; },
    }));
    const lime = stage.add({
        lime: true, x: 905, y: SHELF, w: 34, h: 104, z: 41, draggable: true,
        draw(g, _s, {hovered}) { D.limeTube(g, this.x, this.y, st.limewater, hovered); },
        onDrop() { return false; },
    });
    stage.add({z: 39, draw(g) {
        draw.vessel(g, {type: "beaker", x: 760, y: SHELF, w: 52, h: 46, level: 0, t: 0, noShadow: true});
        D.lamp(g, 835, SHELF, stage.time);
    }});

    // ── tıxac + şlanq ─────────────────────────────────────────────────────
    const stopperObj = stage.add({
        stopper: true, x: st.stopper ? STOP_SEAT.x : STOP_REST.x, y: st.stopper ? STOP_SEAT.y : STOP_REST.y, w: 56, h: 60, z: 34, draggable: true,
        hit(p) { return p.x > this.x - 26 && p.x < this.x + 26 && p.y > this.y - 22 && p.y < this.y + 30; },
        draw(g, _s, {hovered}) {
            if (!st.stopper && !stage.dragging) draw.shadow(g, this.x, this.y + 28, 60);
            D.stopper(g, this.x, this.y);
            if (hovered) draw.grabHalo(g, this.x, this.y + 8, 32, false);
        },
        onGrab() { if (st.stopper) { st.stopper = false; lab.stopperChanged(false); } },
        onDrop() { this.home = {...STOP_REST}; return false; },
    });
    stopperObj.home = {...STOP_REST};
    const hoseEnd = stage.add({
        hoseEnd: true, x: 0, y: 0, w: 30, h: 30, anchorY: 0.5, z: 36, draggable: true, cursor: "grab",
        draw(g, _s, {hovered}) { if (hovered) draw.grabHalo(g, this.x, this.y, 14, false); },
        onGrab() { if (st.hose) { st.hose = null; lab.hoseChanged(null); } },
        onDrop() { this.home = {...HOSE_REST}; return false; },
    });
    placeHoseEnd();
    function placeHoseEnd() {
        const p = st.hose === "syringe" ? NOZZLE : st.hose === "cylinder" ? CYL_END : HOSE_REST;
        hoseEnd.x = p.x; hoseEnd.y = p.y; hoseEnd.home = {...p};
    }
    stage.add({z: 33, draw(g) {
        const sx = stopperObj.x, sy = stopperObj.y - 18, ex = hoseEnd.x, ey = hoseEnd.y;
        const flow = st.stopper ? Math.min(1, lab.mlps() / 2) : 0;
        if (st.hose === "cylinder" && !stage.dragging?.hoseEnd) {
            hoseDraw(g, flow, gg => { gg.moveTo(sx, sy); gg.bezierCurveTo(sx, sy - 120, 860, 250, 885, 430); gg.bezierCurveTo(900, 520, 930, 556, ex - 18, 556); gg.quadraticCurveTo(ex - 4, 556, ex, ey); });
        } else {
            const c2 = st.hose === "syringe" ? [ex - 60, ey] : [ex - 30, ey - 90];
            hoseDraw(g, flow, gg => { gg.moveTo(sx, sy); gg.bezierCurveTo(sx, sy - 70, c2[0], c2[1], ex, ey); });
        }
        g.fillStyle = "rgba(226,241,249,.9)"; g.strokeStyle = "rgba(62,92,108,.8)"; g.lineWidth = 1;
        g.beginPath(); g.arc(ex, ey, 4.5, 0, 6.283); g.fill(); g.stroke();
    }});
    function hoseDraw(g, flow, path) {
        g.lineCap = "round"; g.lineJoin = "round";
        const pass = (color, w, dash) => { g.beginPath(); path(g); g.strokeStyle = color; g.lineWidth = w; if (dash) { g.setLineDash([3, 9]); g.lineDashOffset = -stage.time * 70; } g.stroke(); g.setLineDash([]); };
        pass("#5b2b26", 8); pass("#9a4a3f", 5);
        if (flow > 0.02) pass(`rgba(255,255,255,${Math.min(0.85, 0.3 + flow)})`, 2, true);
        pass("rgba(255,255,255,.2)", 1.4);
    }

    // ── toplayıcılar ─────────────────────────────────────────────────────
    stage.add({
        z: 20, cursor: "ew-resize",
        hit(p) { const hx = D.syrHandle(st.syr.V); return p.x > hx - 12 && p.x < hx + 22 && Math.abs(p.y - D.SYR.y) < 24; },
        draw(g, _s, {hovered}) { D.syringe(g, st.syr.V, GAS_FILL, hovered); },
        onPointerDown(p) {
            if (st.hose === "syringe" && st.stopper) { ctx.toast("Şpris kolbaya qoşulub — porşeni itələmək qazı geri qaytarar. Əvvəlcə şlanqı ayırın.", {kind: "warn"}); return null; }
            const x0 = p.x, V0 = st.syr.V;
            return {move(q) { st.syr.V = fx.clamp(V0 + (q.x - x0) / 2.2, 0, V0); }, up() { if (st.syr.V < 0.5) { st.syr.V = 0; st.syr.gas = null; } ctx.changed(); }};
        },
    });
    stage.add({z: 19, draw(g) { D.cylinder(g, st.cyl.V, GAS_FILL); }});
    stage.add({z: 21, draw(g) { D.troughFront(g, stage.time); }});

    // ── saniyəölçən ───────────────────────────────────────────────────────
    stage.add({
        z: 45, x: TIMER.x, y: TIMER.y + 44, w: 184, h: 90,
        draw(g, _s, {hovered}) { D.timer(g, TIMER.x, TIMER.y, st.timer.t, st.timer.running, hovered); },
        onClick(p) { if (p.x > TIMER.x && p.y > TIMER.y + 14) lab.timerReset(); else lab.timerToggle(); },
    });

    // ── zonalar ───────────────────────────────────────────────────────────
    stage.zone({x: FLASK.x - 70, y: NECK - 130, w: 140, h: 170, label: "Kolbaya", accepts: o => !!(o.solid || o.acid), onDrop(o) { return pourInto(o); }});
    stage.zone({x: FLASK.x - 60, y: NECK - 70, w: 120, h: 110, label: "Kolbanın ağzına", accepts: o => !!o.stopper,
        onDrop(o) { o.x = STOP_SEAT.x; o.y = STOP_SEAT.y; o.home = {...STOP_SEAT}; st.stopper = true; lab.stopperChanged(true); return true; }});
    stage.zone({x: NOZZLE.x - 60, y: NOZZLE.y - 50, w: 110, h: 100, label: "Şprisə qoş", accepts: o => !!o.hoseEnd, onDrop() { return connect("syringe"); }});
    stage.zone({x: D.TROUGH.x - D.TROUGH.w / 2, y: D.TROUGH.top - 40, w: D.TROUGH.w, h: 134, label: "Silindrin altına", accepts: o => !!o.hoseEnd, onDrop() { return connect("cylinder"); }});
    stage.zone({x: D.SYR.x0 - 20, y: D.SYR.y - 60, w: D.SYR.len + 40, h: 110, label: "Şprisdəki qazı yoxla", accepts: o => !!(o.kind || o.lime), onDrop(o) { return gasTest(o, "syringe"); }});
    stage.zone({x: D.CYL.x - 70, y: D.CYL.top - 50, w: 140, h: 150, label: "Silindrdəki qazı yoxla", accepts: o => !!(o.kind || o.lime), onDrop(o) { return gasTest(o, "cylinder"); }});

    function connect(where) {
        st.hose = where; placeHoseEnd(); lab.hoseChanged(where);
        return true;
    }
    function pourInto(o) {
        if (st.stopper) { ctx.toast("Kolba tıxaclıdır — əvvəlcə tıxacı çıxarın.", {kind: "warn"}); return false; }
        if (o.acid) {
            if (st.flask.V > 0) { ctx.toast("Kolbada artıq turşu var. Yeni sınaq üçün «Yeni sınaq» düyməsini basın.", {kind: "warn"}); return false; }
            animatePour(o, -1.9, 0.9, () => { feel.acid(); lab.fillAcid(); });
            return true;
        }
        const why = lab.canAdd(o.solid.id);
        if (why) { ctx.toast(why, {kind: "warn"}); return false; }
        animatePour(o, -1.15, 0.5, () => {
            feel.solid(o.solid);
            for (let i = 0; i < 8; i++) pFx.emit({x: FLASK.x + fx.rand(-6, 6), y: NECK + 4, kind: "shard", color: o.solid.color, size: 3, vy: 60, gravity: 900, life: 0.5, floor: FLASK.by - 6, count: 1});
            pBub.emit({x: FLASK.x, y: surfaceY, kind: "drop", count: 8, speed: 70, spread: 2, angle: -Math.PI / 2, gravity: 500, life: 0.4, size: 2, color: "#cfe9f5"});
            window.setTimeout(() => lab.addSolid(o.solid.id), 300);
        });
        return true;
    }
    function animatePour(o, tilt, hold, then) {
        o.inert = true;
        const px = o.acid ? FLASK.x + 62 : FLASK.x + 24, py = o.acid ? NECK - 30 : NECK - 26;
        stage.tween(o, {x: px, y: py, tilt}, 0.35, fx.ease.inOutCubic).then(() => {
            if (!o.acid) o.empty = true;
            then();
            window.setTimeout(() => {
                o.empty = false;
                stage.tween(o, {x: o.home.x, y: o.home.y, tilt: 0}, 0.45, fx.ease.outCubic).then(() => { o.inert = false; });
            }, hold * 1000);
        });
    }
    function gasTest(o, where) {
        const c = st[where === "syringe" ? "syr" : "cyl"];
        const at = where === "syringe" ? {x: NOZZLE.x - 4, y: NOZZLE.y} : {x: D.CYL.x, y: D.CYL.top - 10};
        const kind = o.lime ? "lime" : o.kind;
        const res = lab.gasTest(kind, c);
        feel.test(res, at);
        if (res === "pop") {
            flash = 1; stage.shake(5, 0.3);
            pFx.emit({x: at.x, y: at.y, kind: "spark", count: 26, speed: 220, spread: 6.28, life: 0.45, size: 3, color: "#fde68a", drag: 2});
        } else if (res === "out" && o.kind) {
            o.out = 2.5;
            pFx.emit({x: o.x, y: o.y - 110, kind: "smoke", count: 6, vy: -30, spread: 1, speed: 10, life: 1.4, size: 10, grow: 14, color: "rgba(120,120,120,.35)"});
        }
        return false;
    }

    stage.on("overlay", g => {
        if (flash > 0) {
            const at = st.hose === "cylinder" ? {x: D.CYL.x, y: D.CYL.top - 10} : {x: NOZZLE.x, y: NOZZLE.y};
            const gr = g.createRadialGradient(at.x, at.y, 0, at.x, at.y, 120 * flash + 20);
            gr.addColorStop(0, `rgba(255,240,180,${0.85 * flash})`); gr.addColorStop(1, "rgba(255,200,80,0)");
            g.fillStyle = gr; g.fillRect(at.x - 160, at.y - 160, 320, 320);
            draw.tag(g, "PIQ!", at.x, at.y - 46, {size: 18, bg: `rgba(234,88,12,${flash})`, color: `rgba(255,255,255,${flash})`, border: "rgba(0,0,0,0)"});
        }
    });

    // ── qabarcıqlar ──────────────────────────────────────────────────────
    let acc = 0, accC = 0, accE = 0;
    stage.on("update", (dt, real) => {
        flash = Math.max(0, flash - real * 1.1);
        feel.frame(dt, real, surfaceY);
        if (!dt) return;
        for (let i = bubs.length - 1; i >= 0; i--) {
            const b = bubs[i];
            b.vy -= 30 * dt; b.y += b.vy * dt; b.x += Math.sin(stage.time * 7 + b.ph) * 14 * dt;
            if (b.y <= b.ceil()) { bubs.splice(i, 1); feel.pop(b); if (!b.cyl && !st.stopper) pFx.emit({x: b.x, y: b.y, kind: "dot", count: 1, color: "rgba(255,255,255,.7)", size: 1.2, vy: -20, life: 0.3}); }
        }
        const mlps = lab.mlps(), f = st.flask;
        acc += Math.min(90, mlps * 9 + (mlps > 0.01 ? 2 : 0)) * dt;
        const spread = f.solid === "mg" ? 22 : 34;
        while (acc >= 1) {
            acc -= 1;
            bubble(FLASK.x + fx.rand(-spread, spread), FLASK.by - 8 - (f.solid === "mg" ? Math.min(14, mlps * 5) : 0) - fx.rand(0, 6),
                f.solid === "znp" || f.solid === "fe" ? 1.8 : 2.8, -60, () => surfaceY + 2, false);
        }
        if (mlps > 0.01 && st.stopper && st.hose === "cylinder") {
            accC += Math.min(30, mlps * 3) * dt;
            const lvl = D.CYL.top + 8 + st.cyl.V * D.CYL.scale;
            while (accC >= 1) { accC -= 1; bubble(CYL_END.x + fx.rand(-3, 3), CYL_END.y - 4, 3.6, -95, () => D.CYL.top + 10 + st.cyl.V * D.CYL.scale, true); }
        }
        if (mlps > 0.01 && !st.stopper && f.V > 0) {
            accE += Math.min(8, mlps * 2) * dt;
            while (accE >= 1) { accE -= 1; pFx.emit({x: FLASK.x + fx.rand(-8, 8), y: NECK - 4, kind: "smoke", vy: -26, life: 1.6, size: 6, grow: 10, color: "rgba(230,240,245,.35)", count: 1}); }
            if (!escNoted) { escNoted = true; ctx.toast("Kolba açıqdır — qaz havaya çıxır, toplanmır! Tıxacı kolbanın ağzına taxın.", {kind: "warn"}); }
        } else if (st.stopper) escNoted = false;
    });

    return {
        connect(where) { if (where) connect(where); else { st.hose = null; placeHoseEnd(); lab.hoseChanged(null); } },
        seat(on) {
            st.stopper = on;
            const p = on ? STOP_SEAT : STOP_REST;
            stopperObj.home = {...p};
            stage.tween(stopperObj, {x: p.x, y: p.y}, 0.4, fx.ease.inOutCubic);
            lab.stopperChanged(on);
        },
        addSolidAuto(id) {
            const o = dishes.find(d => d.solid.id === id);
            if (st.stopper) this.seat(false);
            window.setTimeout(() => { if (pourInto(o)) window.setTimeout(() => this.seat(true), 900); }, st.stopper ? 450 : 0);
        },
        refillAuto() { if (st.stopper) this.seat(false); window.setTimeout(() => pourInto(acidBottle), 450); },
        testAuto(kind) {
            const o = kind === "lime" ? lime : tools.find(t => t.kind === kind);
            const where = st.hose === "cylinder" ? "cylinder" : "syringe";
            const to = where === "syringe" ? {x: D.SYR.x0 + 40, y: D.SYR.y + 60} : {x: D.CYL.x - 40, y: D.CYL.top + 120};
            o.inert = true;
            stage.tween(o, {x: to.x, y: to.y}, 0.5, fx.ease.inOutCubic).then(() => {
                gasTest(o, where);
                window.setTimeout(() => stage.returnHome(o).then(() => { o.inert = false; }), 1100);
            });
        },
        feel,
        reset() { feel.reset(); bubs.length = 0; pBub.clear(); pFx.clear(); placeHoseEnd(); stopperObj.x = STOP_REST.x; stopperObj.y = STOP_REST.y; stopperObj.home = {...STOP_REST}; },
        placeHoseEnd,
    };
}
