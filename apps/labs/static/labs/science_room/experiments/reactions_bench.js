// Kimya · Reaksiya masası — masadakı obyektlər və əl hərəkətləri:
// reaktivi rəfdən götürüb qabın üstünə gətirmək (şüşə əyilir, axın/damcı/qaşıq), qabı sürükləmək
// (masa, ştativ, plitə, lavabo, başqa qaba tökmək), Bunzen ocağını ştativin altına qoymaq və kranı
// açmaq, plitənin düyməsi, termometr, şüşə çubuqla qarışdırma, tıxac (manometrlə).
import {REAGENTS, reagent, ROOM} from "./reactions_data.js";
import {addPortion, takePortion, seal, unseal, liquidColor, newVessel} from "./reactions_chem.js";
import {geom, surfaceY} from "./reactions_draw.js";
import {BENCH, TRIPOD, TRIPOD_TOP, PLATE, SINK, RACK, SHELVES, reagentSize, drawReagent, drawBurner, drawPlate,
    drawThermo, drawRod, drawLooseStopper, drawRackFront} from "./reactions_gear.js";

const TILT = {liquid: 1.95, solid: 2.25, drops: 2.6};
const RATE = {liquid: 10, H2SO4c: 3, Soap: 3};
export const AMOUNTS = {liquid: [2, 10, 25], drops: [1, 3, 6], solid: [1, 2, 4]};

/** Əyilmiş obyektin «ağzı» hədəf nöqtəyə düşməsi üçün dib-mərkəz koordinatı. */
function pose(h, mouth, tilt, side, tx, ty) {
    const lx = -side * mouth / 2, ly = -h / 2, c = Math.cos(tilt), s = Math.sin(tilt);
    return {x: tx - (lx * c - ly * s), y: ty - (lx * s + ly * c) + h / 2};
}
function spoutOf(h, mouth, tilt, side, x, y) {
    const lx = -side * mouth / 2, ly = -h / 2, c = Math.cos(tilt), s = Math.sin(tilt);
    return {x: x + lx * c - ly * s, y: y - h / 2 + lx * s + ly * c};
}

export function createBench(ctx, lab, hooks) {
    const {stage, kit} = ctx, {draw, fx} = kit;
    const particles = lab.particles;

    // ── qabların yerləri ─────────────────────────────────────────────────
    const tubeSlot = id => (id === "tube1" ? RACK.x - 23 : RACK.x + 23);
    function stationPos(rec) {
        const d = rec.v.def;
        if (rec.station === "tripod") return {x: TRIPOD.x, y: TRIPOD_TOP};
        if (rec.station === "plate") return {x: PLATE.x, y: PLATE.top - 1};
        if (d.type === "tube") return {x: tubeSlot(d.id), y: BENCH - 8};
        return {x: rec.benchX ?? d.home, y: BENCH};
    }
    const occupied = (st, except) => lab.vessels.some(r => r !== except && r.station === st && !r.v.broken);
    function settle(rec, animate = true) {
        const p = stationPos(rec);
        if (animate) { hooks.event("down", rec, Math.hypot(rec.obj.x - p.x, rec.obj.y - p.y)); stage.tween(rec.obj, {x: p.x, y: p.y}, 0.35, fx.ease.outBack); }
        else { rec.obj.x = p.x; rec.obj.y = p.y; }
    }
    function placeOnBench(rec, x) {
        const d = rec.v.def;
        let bx = fx.clamp(x, 150, 525);
        for (let k = 0; k < 6; k++) {
            const hit = lab.vessels.find(o => o !== rec && o.station === "bench" && o.v.def.type !== "tube" && Math.abs(o.benchX - bx) < (o.v.def.w + d.w) / 2 + 6);
            if (!hit) break;
            bx = fx.clamp(hit.benchX + Math.sign(bx - hit.benchX || 1) * ((hit.v.def.w + d.w) / 2 + 8), 150, 525);
        }
        if (bx > RACK.x - RACK.w / 2 - d.w / 2 && bx < RACK.x + RACK.w / 2 + d.w / 2) bx = bx < RACK.x ? RACK.x - RACK.w / 2 - d.w / 2 - 4 : RACK.x + RACK.w / 2 + d.w / 2 + 4;
        rec.benchX = bx;
        rec.station = "bench";
    }

    function vesselAt(q, except, mode) {
        let best = null, bd = Infinity;
        for (const r of lab.vessels) {
            if (r === except || r.v.broken) continue;
            const o = r.obj, top = o.y - r.v.def.h;
            const dx = q.x - o.x, dy = q.y - top;
            if (mode === "pour" ? Math.abs(dx) < 110 && dy > -230 && dy < 24 : Math.abs(dx) < r.v.def.w / 2 + 10 && q.y > top - 20 && q.y < o.y + 4) {
                if (Math.abs(dx) < bd) { bd = Math.abs(dx); best = r; }
            }
        }
        return best;
    }

    // ── qablar ───────────────────────────────────────────────────────────
    for (const rec of lab.vessels) {
        const d = rec.v.def;
        rec.obj = stage.add({
            kind: "vessel", rec, z: 20, tilt: 0, cursor: "grab",
            hit(p) { return !rec.hidden && Math.abs(p.x - this.x) < d.w / 2 + 8 && p.y > this.y - d.h - 8 && p.y < this.y + 6; },
            draw(g, s, st) {
                hooks.drawVessel(g, rec, {x: this.x, y: this.y, tilt: this.tilt, lifted: this.lifted, selected: lab.sel === d.id, hovered: st.hovered});
                if (rec.pourTo && rec.streaming) {
                    const sp = spoutOf(d.h, geom(d, draw).mouth, this.tilt, rec.pourSide, this.x, this.y);
                    drawStream(g, {pourTo: rec.pourTo, spout: sp, side: rec.pourSide}, rec.v.color.hex);
                }
            },
            onPointerDown(p) { return vesselGesture(rec, p); },
        });
        settle(rec, false);
    }

    function vesselGesture(rec, p) {
        const o = rec.obj, d = rec.v.def;
        hooks.select(d.id);
        if (rec.v.broken || rec.busy) return {up() {}};
        const off = {x: p.x - o.x, y: p.y - o.y}, prev = rec.station;
        let moved = false, target = null, side = 1;
        o.lifted = true; o.z = 900;
        rec.station = "hand";
        return {
            move(q) {
                moved = true;
                const t = vesselAt(q, rec, "pour");
                const nt = t && !t.v.sealed && !rec.v.sealed ? t : null;
                if (nt !== target) rec.dwell = 0;
                target = nt;
                rec.blocked = t && !target ? t : null;
                if (target) side = q.x >= target.obj.x ? 1 : -1;
                else { o.x = q.x - off.x; o.y = q.y - off.y; }
                rec.pourTo = target; rec.pourSide = side;
                if (!target && lab.pour?.src === rec) lab.pour = null;
            },
            up(q) {
                o.lifted = false; o.z = 20; rec.pourTo = null; rec.blocked = null;
                if (lab.pour?.src === rec) { hooks.poured(lab.pour.target, d.short, lab.pour.total, "mL"); lab.pour = null; }
                rec.pourTotal = 0;
                stage.tween(o, {tilt: 0}, 0.25);
                if (!moved) { rec.station = prev; settle(rec); return; }
                if (Math.abs(q.x - SINK.x) < 75 && q.y > BENCH - 230) { rec.station = prev; dump(rec); return; }
                if (Math.abs(q.x - TRIPOD.x) < 80 && q.y > TRIPOD_TOP - 230 && q.y < TRIPOD_TOP + 50 && !occupied("tripod", rec)) { rec.station = "tripod"; settle(rec); hooks.changed(); return; }
                if (Math.abs(q.x - PLATE.x) < 80 && q.y > PLATE.top - 230 && q.y < PLATE.top + 40) {
                    if (d.type === "tube") ctx.toast("Sınaq şüşəsini plitədə yox, ştativdə (Bunzen ocağı ilə) qızdırın.", {kind: "warn"});
                    else if (!occupied("plate", rec)) { rec.station = "plate"; settle(rec); hooks.changed(); return; }
                }
                if (q.y > 330 && q.x > 130 && q.x < 660) {
                    if (d.type === "tube") rec.station = "rack"; else placeOnBench(rec, q.x - off.x);
                    settle(rec); hooks.changed(); return;
                }
                rec.station = prev === "hand" ? "bench" : prev;
                settle(rec);
            },
        };
    }

    function dump(rec) {
        const v = rec.v;
        if (v.sealed) { ctx.toast("Qab tıxacla bağlıdır — əvvəlcə tıxacı çıxarın.", {kind: "warn"}); settle(rec); return; }
        rec.busy = true;
        const o = rec.obj;
        hooks.detachTools(rec);
        stage.tween(o, {x: SINK.x + 40, y: BENCH - 70, tilt: -2.1}, 0.4).then(() => {
            const por = takePortion(v, 1, true);
            hooks.dumped(rec, por);
            for (let i = 0; i < 26; i++) particles.emit({x: SINK.x + 6, y: BENCH - 120 + Math.random() * 10, kind: "drop", color: v.color.hex, vx: -40, speed: 40, angle: 1.6, life: 0.6, size: 3, gravity: 900, floor: BENCH + 6});
            setTimeout(() => {
                rec.busy = false;
                stage.tween(o, {tilt: 0}, 0.3);
                settle(rec);
            }, 450);
        });
    }

    // ── reaktivlər (rəflər) ─────────────────────────────────────────────
    const perShelf = Math.ceil(REAGENTS.length / 2);
    const bottles = REAGENTS.map((r, i) => {
        const shelf = SHELVES[i < perShelf ? 0 : 1], k = i < perShelf ? i : i - perShelf;
        const {w, h} = reagentSize(r);
        const home = {x: shelf.x + 34 + k * 56.5, y: shelf.y};
        return stage.add({
            kind: "reagent", r, x: home.x, y: home.y, home: {...home}, w, h, z: 30, tilt: 0, cursor: "grab",
            hit(p) { return Math.abs(p.x - this.x) < w / 2 + 3 && p.y > this.y - h - 3 && p.y < this.y + 2; },
            draw(g, s, st) {
                const c = r.kind === "liquid" ? reagentColor(r) : null;
                drawReagent(g, r, {x: this.x, y: this.y, tilt: this.tilt, hover: st.hovered, lifted: this.lifted, color: c?.hex, alpha: c?.alpha}, kit);
                if (this.pourTo && r.kind === "liquid" && Math.abs(this.tilt) > 1.35) drawStream(g, this, reagentColor(r).hex);
            },
            update(dt, s, real) { bottleUpdate(this, real); },
            onPointerDown(p) { return bottleGesture(this, p); },
        });
    });
    const colorCache = {};
    function reagentColor(r) {
        if (colorCache[r.id]) return colorCache[r.id];
        const v = newVessel({id: "_", type: "beaker", w: 60, h: 80, cap: 100, glassC: 1, kcool: 0});
        addPortion(v, portionOf(r, 10));
        return (colorCache[r.id] = liquidColor(v, 0.6));
    }
    function portionOf(r, amount) {
        const por = {n: {}, s: {}, V: 0, T: ROOM};
        if (r.kind === "solid") for (const [k, x] of Object.entries(r.per)) por.s[k] = x * amount;
        else {
            const ml = r.kind === "drops" ? 0.05 * amount : amount;
            for (const [k, x] of Object.entries(r.per)) por.n[k] = x * (r.kind === "drops" ? amount : ml);
            por.V = ml;
        }
        return por;
    }

    function bottleGesture(b, p) {
        const off = {x: p.x - b.x, y: p.y - b.y};
        b.lifted = true; b.z = 1000; b.total = 0; b.clock = 0;
        ctx.hint("Şüşəni qabın ağzına gətirin — əyiləcək və töküləcək. Saxladıqca tökülür.");
        return {
            move(q) {
                const t = vesselAt(q, null, "pour");
                b.blocked = t && t.v.sealed ? t : null;
                const nt = t && !t.v.sealed ? t : null;
                if (nt !== b.pourTo) b.dwell = 0;
                b.pourTo = nt;
                if (b.pourTo) {
                    b.side = q.x >= t.obj.x ? 1 : -1;
                    placeBottle(b);
                    hooks.select(t.v.def.id);
                } else { b.x = q.x - off.x; b.y = q.y - off.y; }
                if (b.blocked) ctx.hint("Qab tıxacla bağlıdır — əvvəlcə tıxacı çıxarın.");
            },
            up() {
                if (b.pourTo && b.total > 0) hooks.poured(b.pourTo, b.r.id, b.total, b.r.kind);
                else if (b.total > 0 && lab.lastTarget) hooks.poured(lab.lastTarget, b.r.id, b.total, b.r.kind);
                b.pourTo = null; b.blocked = null; b.lifted = false; b.z = 30; b.total = 0;
                lab.pour = null;
                ctx.hint("");
                stage.tween(b, {x: b.home.x, y: b.home.y, tilt: 0}, 0.4, fx.ease.outCubic);
            },
        };
    }

    const bottleMouth = b => (b.r.kind === "solid" ? 36 : b.r.kind === "drops" ? 6 : 16);
    function placeBottle(b) {
        const t = b.pourTo, tg = geom(t.v.def, draw);
        const ps = pose(b.h, bottleMouth(b), b.tilt, b.side, t.obj.x + b.side * Math.min(5, tg.mouth / 4), t.obj.y - t.v.def.h - 8);
        b.x = ps.x; b.y = ps.y;
    }
    function bottleUpdate(b, realDt) {
        const dt = Math.min(0.05, realDt || 0.016);
        const kind = b.r.kind;
        if (!b.lifted) return;
        const want = b.pourTo ? -b.side * TILT[kind] : 0;
        b.tilt += (want - b.tilt) * Math.min(1, dt * 7);
        if (!b.pourTo) return;
        placeBottle(b);
        const rec = b.pourTo, v = rec.v;
        lab.lastTarget = rec;
        b.dwell = (b.dwell || 0) + dt;
        const ready = Math.abs(b.tilt) > (kind === "liquid" ? 1.35 : 1.6) && b.dwell > 0.3;
        if (!ready || stage.paused) return;
        const sp = spoutOf(b.h, bottleMouth(b), b.tilt, b.side, b.x, b.y);
        b.spout = sp;
        const sy = surfaceY(v, rec.obj.x, rec.obj.y, draw);
        if (kind === "liquid") {
            const ml = (RATE[b.r.id] || RATE.liquid) * dt;
            give(rec, portionOf(b.r, ml), "liquid");
            b.total += ml;
        } else {
            b.clock -= dt;
            if (b.clock <= 0) {
                b.clock = kind === "drops" ? 0.32 : 0.7;
                give(rec, portionOf(b.r, 1), kind);
                b.total += 1;
                const fall = Math.max(10, sy - sp.y);
                particles.emit({x: sp.x, y: sp.y, count: kind === "drops" ? 1 : 10, kind: kind === "drops" ? "drop" : "dot", color: kind === "drops" ? "#f3f4f6" : b.r.grain,
                    vx: 0, speed: 20, spread: 0.6, angle: Math.PI / 2, gravity: 1100, size: kind === "drops" ? 2.6 : 2.2, life: Math.sqrt(2 * fall / 1100) + 0.02, jitter: kind === "drops" ? 0 : 6});
            }
        }
        lab.pour = {target: rec, label: b.r.id, total: b.total, kind};
    }

    function give(rec, por, kind) {
        const ev = addPortion(rec.v, por);
        if (ev) hooks.event(ev, rec);
        hooks.event("gave", rec, kind);
        rec.pouringT = 0.4;
        hooks.select(rec.v.def.id);
    }

    function drawStream(g, b, color) {
        const rec = b.pourTo, sp = b.spout;
        if (!sp || !rec) return;
        const sy = surfaceY(rec.v, rec.obj.x, rec.obj.y, draw);
        g.strokeStyle = fx.rgba(color, 0.75); g.lineWidth = 3.2; g.lineCap = "round";
        g.beginPath(); g.moveTo(sp.x, sp.y);
        g.quadraticCurveTo(sp.x - b.side * 3, sp.y + 10, rec.obj.x + Math.sin(stage.time * 30) * 0.8, sy);
        g.stroke();
        g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1; g.stroke();
    }

    // qabdan qaba tökmə
    function vesselPourUpdate(rec, dt) {
        const o = rec.obj;
        if (!o.lifted) return;
        const want = rec.pourTo ? -rec.pourSide * 1.95 : 0;
        o.tilt += (want - o.tilt) * Math.min(1, dt * 6);
        if (!rec.pourTo) return;
        const t = rec.pourTo, tg = geom(t.v.def, draw);
        const ps = pose(rec.v.def.h, geom(rec.v.def, draw).mouth, o.tilt, rec.pourSide, t.obj.x + rec.pourSide * Math.min(6, tg.mouth / 4), t.obj.y - t.v.def.h - 6);
        o.x = ps.x; o.y = ps.y;
        rec.dwell = (rec.dwell || 0) + dt;
        rec.streaming = false;
        if (stage.paused || rec.v.V < 0.01 || rec.dwell < 0.35) return;
        const k = fx.clamp((Math.abs(o.tilt) - 1.15) / 0.6, 0, 1);
        if (k <= 0) return;
        const ml = Math.min(rec.v.V, rec.v.def.pourRate * k * dt);
        rec.streaming = true;
        const por = takePortion(rec.v, ml / Math.max(rec.v.V, 1e-9));
        give(rec.pourTo, por, "liquid");
        rec.pourTotal = (rec.pourTotal || 0) + ml;
        lab.pour = {target: rec.pourTo, label: rec.v.def.short, total: rec.pourTotal, kind: "liquid", src: rec};
    }

    // ── Bunzen ocağı ─────────────────────────────────────────────────────
    const burner = lab.burner;
    const burnerObj = stage.add({
        kind: "burner", z: 15, get x() { return burner.x; }, set x(v) { burner.x = v; }, get y() { return BENCH; }, set y(v) {},
        hit(p) { return (Math.abs(p.x - burner.x) < 40 && p.y > BENCH - 78 && p.y < BENCH + 2) || Math.hypot(p.x - burner.x - 28, p.y - BENCH + 6) < 12; },
        draw(g) { drawBurner(g, {x: burner.x, y: BENCH, flame: burner.flame}, stage.time, kit); },
        onPointerDown(p) {
            if (Math.hypot(p.x - burner.x - 28, p.y - BENCH + 6) < 12) return knob(burner, "flame", p, 0.8, v => v > 0 ? 0 : 0.8);
            const off = p.x - burner.x;
            let moved = false;
            return {
                move(q) { moved = true; burner.x = fx.clamp(q.x - off, 540, 800); burner.placed = Math.abs(burner.x - TRIPOD.x) < 60; },
                up() {
                    if (!moved) return;
                    if (Math.abs(burner.x - TRIPOD.x) < 70) { burner.placed = true; stage.tween(burner, {x: TRIPOD.x}, 0.25); ctx.toast("Ocaq ştativin altındadır. Kranı (sağdakı düymə) çevirib alovu yandırın.", {kind: "ok"}); }
                    else { burner.placed = false; stage.tween(burner, {x: burner.home}, 0.3); }
                    hooks.changed();
                },
            };
        },
    });
    burnerObj.home = {x: burner.home, y: BENCH};

    function knob(state, key, p, clickValue, toggle) {
        const start = state[key], p0 = {...p};
        let moved = false;
        return {
            move(q) {
                const d = (q.x - p0.x) - (q.y - p0.y);
                if (Math.abs(d) > 4) moved = true;
                state[key] = Math.round(fx.clamp(start + d / 110, 0, 1) * 20) / 20;
            },
            up() { if (!moved) state[key] = toggle(start); hooks.changed(); },
        };
    }

    // ── plitə ─────────────────────────────────────────────────────────────
    stage.add({
        kind: "plate", z: 12,
        hit(p) { return Math.hypot(p.x - PLATE.x - 44, p.y - BENCH + 13) < 13; },
        draw(g) { drawPlate(g, lab.plate, stage.time, kit); },
        onPointerDown(p) { return knob(lab.plate, "power", p, 0.5, v => (v >= 1 ? 0 : v >= 0.5 ? 1 : 0.5)); },
    });
    stage.add({kind: "rack", z: 21, draw(g) { drawRackFront(g, kit); }});

    // ── termometr, çubuq, tıxac ─────────────────────────────────────────
    const tools = lab.tools;
    const recOf = id => lab.vessels.find(r => r.v.def.id === id);
    function thermoPose() {
        const rec = tools.thermo && recOf(tools.thermo);
        if (rec && !rec.v.broken) {
            const d = rec.v.def, o = rec.obj, tube = d.type === "tube";
            return {x: o.x + (tube ? 2 : d.type === "flask" ? 4 : d.w * 0.18), y: Math.min(o.y - 12, o.y - d.h + 110), a: tube ? 0.04 : d.type === "flask" ? 0.06 : 0.2, attached: rec, rim: o.y - d.h};
        }
        return {x: tools.thermoHand?.x ?? 1034, y: tools.thermoHand?.y ?? BENCH - 10, a: tools.thermoHand ? 0.1 : -0.12, attached: null};
    }
    stage.add({
        kind: "thermo", z: 26, cursor: "grab",
        hit(p) { const t = thermoPose(); return Math.abs(p.x - (t.x + Math.sin(t.a) * 80)) < 12 && p.y > t.y - 152 && p.y < (t.attached ? t.rim + 4 : t.y + 8); },
        draw(g) {
            const t = thermoPose();
            drawThermo(g, t.x, t.y, 150, t.a, t.attached ? t.attached.v.T : ROOM, kit, !!t.attached || !!tools.thermoHand);
        },
        onPointerDown(p) {
            tools.thermo = null; tools.thermoHand = {x: p.x, y: p.y + 120};
            return {
                move(q) { tools.thermoHand = {x: q.x, y: q.y + 120}; },
                up(q) {
                    const rec = vesselAt({x: q.x, y: q.y + 100}, null, "inside");
                    tools.thermoHand = null;
                    if (rec) { tools.thermo = rec.v.def.id; hooks.select(rec.v.def.id); ctx.toast(`Termometr: ${rec.v.def.name}`, {kind: "ok"}); }
                    hooks.changed();
                },
            };
        },
    });
    stage.add({
        kind: "rod", z: 27, cursor: "grab",
        hit(p) { const r = tools.rodHand || {x: 1056, y: BENCH - 8}; return Math.abs(p.x - r.x) < 10 && p.y > r.y - 172 && p.y < r.y + 4; },
        draw(g) { const r = tools.rodHand || {x: 1056, y: BENCH - 8}; drawRod(g, r.x, r.y, 170, tools.rodHand ? 0.15 : 0.1); },
        onPointerDown(p) {
            let last = {...p, t: performance.now()};
            tools.rodHand = {x: p.x, y: p.y + 140};
            return {
                move(q) {
                    const now = performance.now(), sp = Math.hypot(q.x - last.x, q.y - last.y) / Math.max(0.008, (now - last.t) / 1000);
                    last = {...q, t: now};
                    tools.rodHand = {x: q.x, y: q.y + 140};
                    const rec = vesselAt({x: q.x, y: q.y + 130}, null, "inside");
                    if (rec && rec.v.V > 0.3 && !rec.v.sealed) { rec.stir = Math.max(rec.stir || 0, fx.clamp(sp / 500, 0.25, 1)); hooks.select(rec.v.def.id); }
                },
                up() { tools.rodHand = null; hooks.changed(); },
            };
        },
    });
    stage.add({
        kind: "stopper", z: 28, cursor: "grab",
        hit(p) {
            const rec = tools.stopper && recOf(tools.stopper);
            if (rec) { const o = rec.obj, top = o.y - rec.v.def.h; return Math.abs(p.x - o.x) < 22 && p.y > top - 60 && p.y < top + 10; }
            const h = tools.stopperHand || {x: 1130, y: BENCH - 4};
            return Math.abs(p.x - h.x) < 18 && p.y > h.y - 46 && p.y < h.y + 2;
        },
        draw(g) { if (!tools.stopper) { const h = tools.stopperHand || {x: 1130, y: BENCH - 4}; drawLooseStopper(g, h.x, h.y, kit); } },
        onPointerDown(p) {
            const rec = tools.stopper && recOf(tools.stopper);
            if (rec) { hooks.unsealed(rec, unseal(rec.v)); tools.stopper = null; }
            tools.stopperHand = {x: p.x, y: p.y + 20};
            return {
                move(q) { tools.stopperHand = {x: q.x, y: q.y + 20}; },
                up(q) {
                    tools.stopperHand = null;
                    const t = lab.vessels.find(r => !r.v.broken && Math.abs(q.x - r.obj.x) < 45 && Math.abs(q.y + 20 - (r.obj.y - r.v.def.h)) < 60);
                    if (t) sealVessel(t);
                    hooks.changed();
                },
            };
        },
    });
    function sealVessel(rec) {
        if (rec.v.def.type === "beaker") { ctx.toast("Stəkanın ağzı genişdir — tıxac yalnız kolbaya və sınaq şüşəsinə uyğundur.", {kind: "warn"}); return false; }
        if (tools.stopper) { const old = recOf(tools.stopper); if (old) unseal(old.v); }
        seal(rec.v); tools.stopper = rec.v.def.id;
        hooks.select(rec.v.def.id);
        ctx.toast(`${rec.v.def.name} tıxacla bağlandı. Manometr təzyiqi göstərir.`, {kind: "warn"});
        return true;
    }

    // ── yeniləmə (hər kadr) ─────────────────────────────────────────────
    function update(dt, realDt) {
        for (const rec of lab.vessels) {
            vesselPourUpdate(rec, Math.min(0.05, realDt));
            rec.stir = Math.max(0, (rec.stir || 0) - realDt * 1.2);
            if (rec.stirHold > 0) { rec.stirHold -= realDt; rec.stir = 1; }
            rec.pouringT = Math.max(0, (rec.pouringT || 0) - realDt);
        }
        const p = lab.plate;
        const onPlate = lab.vessels.find(r => r.station === "plate" && !r.v.broken);
        const loss = onPlate ? 4 * (p.T - onPlate.v.T) : 0;
        p.T += ((1500 * p.power - 4 * (p.T - ROOM) - loss) / 600) * dt;
    }

    function env(rec) {
        const e = {stir: rec.stir || 0, pouring: rec.pouringT > 0, heatW: 0, plateT: null};
        if (rec.station === "tripod" && burner.placed && burner.flame > 0) e.heatW = burner.flame * (rec.v.def.type === "tube" ? 260 : 650);
        if (rec.station === "plate") e.plateT = lab.plate.T;
        return e;
    }

    // ── klaviatura alternativləri ───────────────────────────────────────
    const api = {
        bottles, settle, stationPos, recOf, sealVessel, env, update, portionOf,
        add(rec, rid, level) {
            const r = reagent(rid);
            if (rec.v.broken) return ctx.toast("Qab partlayıb — «Təmizlə» düyməsi ilə yenisini götürün.", {kind: "warn"});
            if (rec.v.sealed) return ctx.toast("Qab tıxacla bağlıdır — əvvəlcə tıxacı çıxarın.", {kind: "warn"});
            const amt = AMOUNTS[r.kind][level];
            give(rec, portionOf(r, amt), r.kind);
            hooks.poured(rec, rid, amt, r.kind);
        },
        move(rec, station) {
            if (rec.v.broken) return;
            if (station === "sink") return dump(rec);
            if (station === "plate" && rec.v.def.type === "tube") return ctx.toast("Sınaq şüşəsini ştativdə qızdırın.", {kind: "warn"});
            if ((station === "tripod" || station === "plate") && occupied(station, rec)) {
                const other = lab.vessels.find(r => r !== rec && r.station === station);
                other.station = other.v.def.type === "tube" ? "rack" : "bench"; if (other.station === "bench") placeOnBench(other, other.v.def.home); settle(other);
            }
            if (station === "bench") { if (rec.v.def.type === "tube") rec.station = "rack"; else placeOnBench(rec, rec.v.def.home); }
            else rec.station = station;
            settle(rec); hooks.changed();
        },
        burnerToggle() {
            if (!burner.placed) { burner.placed = true; stage.tween(burner, {x: TRIPOD.x}, 0.3); }
            burner.flame = burner.flame > 0 ? 0 : 0.8; hooks.changed();
        },
        thermoToggle(rec) { tools.thermo = tools.thermo === rec.v.def.id ? null : rec.v.def.id; hooks.changed(); },
        stopperToggle(rec) {
            if (tools.stopper === rec.v.def.id) { hooks.unsealed(rec, unseal(rec.v)); tools.stopper = null; }
            else sealVessel(rec);
            hooks.changed();
        },
        stir(rec) { rec.stir = 1; rec.stirHold = 3; },
        burnerObj,
    };
    return api;
}
