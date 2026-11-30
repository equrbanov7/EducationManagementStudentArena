// Fizika · İstilik və hal dəyişməsi — HİSS: buxar, qabarcıqlar, soyuq duman, sıçrantı, Leydenfrost damcısı
// və səslər (alov, plitə uğultusu, qaynama, cızıltı, buzun çatlaması, qapağın tıqqıltısı).
// Dövri səslər yalnız istifadəçi jestindən sonra yaranır və fasilə/sıfırlama/bağlanmada dayandırılır.
import {GEO as G} from "./heating_draw.js";
import * as M from "./heating_model.js";

export function createEffects(ctx, lab) {
    const {stage, kit} = ctx, {fx} = kit, {st, sim} = lab;
    const P = stage.add(fx.createParticles({z: 40}));
    P.max = 520;
    const loops = {}, acc = {steam: 0, jet: 0, bub: 0, tiny: 0, mist: 0, mist2: 0, lid: 0, blk: 0, dance: 0};
    const drops = [];
    let gesture = false, told = false;
    const onGesture = () => { gesture = true; };
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    const BY = G.GAUZE - 2, TOP = BY - G.BH, HALF = G.BW / 2;
    const play = (name, o) => ctx.sound?.play(name, o);

    function loop(name, volume, pitch) {
        if (volume <= 0.004 || !gesture || stage.paused) { loops[name]?.stop(); loops[name] = null; return; }
        loops[name] ??= ctx.sound?.loop(name, {volume, pitch}) || null;
        loops[name]?.set({volume, pitch});
    }
    function stopLoops() { for (const k of Object.keys(loops)) { loops[k]?.stop(); loops[k] = null; } }
    const every = (key, rate, dt, fn) => { acc[key] += rate * dt; let n = 0; while (acc[key] >= 1 && n++ < 6) { acc[key] -= 1; fn(); } if (acc[key] > 3) acc[key] = 0; };
    const steam = (x, y, k, o = {}) => P.emit({x, y, kind: "smoke", angle: -Math.PI / 2, spread: 0.55, speed: 36 + 70 * k, life: 1.5 + k, size: 11 + 15 * k, grow: 22,
        color: "rgba(255,255,255,.62)", gravity: -28, drag: 0.5, wobble: 14, ...o});

    function update(dt) {
        const a = st.A, sub = M.SUBS[a.sub], Tb = sim.out.TbA, t = stage.time;
        const liquid = sub && a.ml > 1e-6, beaker = a.vessel === "beaker";
        const pB = st.pw.burner / 1500, pP = st.pw.plate / 1500;
        loop("flame", pB * 0.55, 0.8 + pB * 0.7);
        loop("hum", pP > 0 ? 0.05 + pP * 0.1 : 0, 0.9 + pP * 0.4);
        const simmer = liquid && Number.isFinite(Tb) && sim.heat > 0.02 ? fx.clamp((a.T - (Tb - 28)) / 28, 0, 1) * 0.22 : 0;
        loop("boil", Math.max(sim.boil * 0.75, simmer * (1 - sim.boil)), 0.75 + 0.6 * (1 - sim.boil));
        if (!dt) return;
        const surf = sim.surfA ?? BY;
        if (liquid && beaker) {
            const warm = Number.isFinite(Tb) ? fx.clamp((a.T - (Tb - 45)) / 45, 0, 1) : 0;
            if (!st.lid) every("steam", warm * 3.5 + sim.boil * 30, dt, () => steam(G.AX + fx.rand(-HALF + 14, HALF - 14), surf - 4, sim.boil));
            else if (sim.boil > 0.05 || a.mv > 1e-6) every("jet", 4 + sim.boil * 16, dt, () => { const side = Math.random() < 0.5 ? -1 : 1; steam(G.AX + side * (HALF + 4), TOP - 2, sim.boil * 0.6, {angle: -Math.PI / 2 + side * 1.1, spread: 0.4, speed: 90 + 80 * sim.boil, size: 8}); });
            every("bub", sim.boil * 60, dt, () => P.emit({x: G.AX + fx.rand(-HALF + 12, HALF - 12), y: BY - 5, kind: "bubble", vy: -fx.rand(90, 170), size: fx.rand(2.6, 8), grow: 3, life: 3, wobble: 12, ceil: surf + 2,
                onPop: p => { if (Math.random() < 0.3 && !st.lid) P.emit({x: p.x, y: surf - 2, kind: "drop", count: 2, angle: -Math.PI / 2, spread: 1.6, speed: 90, life: 0.5, size: 1.6, color: "rgba(255,255,255,.8)", gravity: 600}); }}));
            every("tiny", simmer * 28, dt, () => P.emit({x: G.AX + fx.rand(-HALF + 12, HALF - 12), y: BY - 5, kind: "bubble", vy: -fx.rand(40, 70), size: fx.rand(1, 2.2), life: 3, wobble: 8, ceil: surf + 2}));
        } else if (sub && beaker && a.mv > 1e-6 && st.lid) {
            every("jet", 3, dt, () => { const side = Math.random() < 0.5 ? -1 : 1; steam(G.AX + side * (HALF + 4), TOP - 2, 0.2, {angle: -Math.PI / 2 + side * 1.1, speed: 70, size: 7}); });
        }
        if (st.lid && sim.boil > 0.2) every("lid", 1.6 + 3.5 * sim.boil, dt, () => { sim.lidKick = 1; play("clink", {volume: 0.22, pitch: 0.45 + Math.random() * 0.2}); });
        sim.lidKick = Math.max(0, (sim.lidKick || 0) - dt * 5);
        for (const b of Object.values(st.blocks)) {                                // mayedəki közərmiş blok — yerli qaynama
            if (b.at !== "A" && b.at !== "B") continue;
            const TbX = b.at === "A" ? Tb : sim.out.TbB, k = fx.clamp((b.T - TbX) / 150, 0, 1);
            if (k <= 0.01) continue;
            const x = b.at === "A" ? G.AX - 8 : G.BX, y = b.at === "A" ? BY - 40 : G.BENCH - 54, top = b.at === "A" ? surf : sim.surfB ?? y - 40;
            every("blk", 10 + k * 40, dt, () => { P.emit({x: x + fx.rand(-26, 26), y, kind: "bubble", vy: -fx.rand(90, 160), size: fx.rand(2, 5), life: 2, wobble: 10, ceil: top + 2}); steam(x + fx.rand(-20, 20), top - 4, k); });
        }
        every("mist", 2.4, dt, () => P.emit({x: 60 + fx.rand(-26, 26), y: G.SHELF - 16, kind: "smoke", angle: Math.PI / 2, spread: 1.2, speed: 7, life: 2.6, size: 11, grow: 6, color: "rgba(205,232,250,.30)", gravity: 10, drag: 0.4}));
        if (sim.bathX != null) every("mist2", 3, dt, () => P.emit({x: sim.bathX + fx.rand(-60, 60), y: G.BENCH - (st.heater === "bath" ? 150 : 66), kind: "smoke", angle: Math.PI / 2, spread: 2.5, speed: 9, life: 2.2, size: 13, grow: 8, color: "rgba(205,232,250,.30)", gravity: 8, drag: 0.4}));
        for (let i = drops.length - 1; i >= 0; i--) {                              // Leydenfrost damcıları
            const d = drops[i];
            if (d.mode === "fall") {
                d.vy += 1400 * dt; d.y += d.vy * dt;
                if (d.y >= d.surf - d.r) {
                    d.y = d.surf - d.r;
                    if (d.T >= 190) { d.mode = "dance"; d.life = 7; d.vx = fx.rand(50, 90) * (Math.random() < 0.5 ? -1 : 1); play("hiss", {volume: 0.5});
                        if (!told) { told = true; ctx.toast("Leydenfrost effekti: səth çox isti olduqda damcı buxar yastığının üstündə rəqs edir və gec buxarlanır.", {kind: "ok"}); } }
                    else if (d.T >= 100) { play("sizzle", {volume: 1.1}); for (let k = 0; k < 9; k++) steam(d.x + fx.rand(-10, 10), d.surf - 4, 0.5); P.emit({x: d.x, y: d.surf - 3, kind: "drop", count: 7, angle: -Math.PI / 2, spread: 2.4, speed: 170, life: 0.5, size: 1.8, color: "rgba(160,215,245,.9)", gravity: 700}); drops.splice(i, 1); }
                    else { d.mode = "wet"; d.life = 5; play("drop", {volume: 0.6}); }
                }
            } else if (d.mode === "dance") {
                d.life -= dt; d.r = Math.max(0, 5.5 * Math.sqrt(Math.max(0, d.life) / 7)); d.x += d.vx * dt; d.ph = (d.ph || 0) + dt * 14;
                if (d.x < d.left + 8) { d.x = d.left + 8; d.vx = Math.abs(d.vx); } else if (d.x > d.right - 8) { d.x = d.right - 8; d.vx = -Math.abs(d.vx); }
                if (Math.random() < dt * 2.5) d.vx = fx.rand(40, 110) * (Math.random() < 0.5 ? -1 : 1);
                d.y = d.surf - d.r - 2.5 - Math.abs(Math.sin(d.ph)) * 3.5;
                every("dance", 7, dt, () => steam(d.x, d.surf - 2, 0, {size: 5, speed: 26, life: 0.7}));
                if (d.life <= 0) drops.splice(i, 1);
            } else { d.life -= dt * (0.4 + Math.max(0, d.T - 20) / 60); if (d.life <= 0) drops.splice(i, 1); }
        }
    }
    stage.add({z: 41, draw(g) {
        for (const d of drops) {
            const wet = d.mode === "wet", r = wet ? 5 : d.r;
            g.fillStyle = "rgba(120,195,240,.85)"; g.beginPath();
            if (wet) g.ellipse(d.x, d.surf - 1.5, 9 * Math.min(1, d.life / 2), 2.2, 0, 0, 6.283); else g.ellipse(d.x, d.y, r * (d.mode === "dance" ? 1.15 : 0.85), r, 0, 0, 6.283);
            g.fill();
            if (!wet) { g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(d.x - r * 0.3, d.y - r * 0.3, r * 0.3, 0, 6.283); g.fill(); }
        }
    }});

    const top = where => (where === "B" ? {x: G.BX, y: G.BENCH - G.CUP.h, s: sim.surfB ?? G.BENCH - 40} : {x: G.AX, y: st.A.vessel === "crucible" ? G.GAUZE - 62 : TOP, s: sim.surfA ?? BY});
    return {
        particles: P, update, stopLoops,
        pour(where, color) {
            const p = top(where);
            play("pour");
            P.emit({x: p.x, y: p.y - 40, count: 16, kind: "drop", angle: Math.PI / 2, spread: 0.25, speed: 260, life: 0.7, size: 3, color: fx.rgba(color, 0.9), gravity: 900, floor: p.s, jitter: 8, jitterY: 30});
        },
        dropSolid(where, color, id, hotT) {
            const p = top(where);
            if (id === "ice") { play("clink", {pitch: 1.25}); play("clink", {pitch: 1.5, delay: 0.09, volume: 0.7}); if (hotT > 35 && st.A.ml > 0.01) play("crack", {volume: 0.5, delay: 0.25}); }
            else if (id === "paraffin") play("thud", {volume: 0.5, pitch: 1.6});
            else { play("clink", {pitch: 0.6}); play("clink", {pitch: 0.75, delay: 0.07, volume: 0.6}); }
            P.emit({x: p.x, y: p.y + 20, count: 7, kind: "shard", angle: -Math.PI / 2, spread: 2.2, speed: 120, life: 0.7, size: 3, color: id === "ice" ? "rgba(225,244,255,.9)" : fx.rgba(color, 0.9), gravity: 900, jitter: 30});
        },
        iceCrack() { play("crack", {volume: 0.45, pitch: 1.3}); P.emit({x: G.AX, y: BY - 20, count: 4, kind: "shard", angle: -Math.PI / 2, spread: 3, speed: 60, life: 0.5, size: 2.5, color: "rgba(235,248,255,.9)", gravity: 300, jitter: 40}); },
        plunge(where, Tblock, Tb) {
            const p = top(where);
            play("drop", {volume: 0.9, pitch: 0.7});
            P.emit({x: p.x, y: p.s - 2, count: 10, kind: "drop", angle: -Math.PI / 2, spread: 1.8, speed: 190, life: 0.6, size: 2.2, color: "rgba(150,210,245,.9)", gravity: 800, jitter: 20});
            if (Tblock > Tb + 15) { const k = fx.clamp((Tblock - Tb) / 400, 0.2, 1); play("sizzle", {volume: 0.7 + k * 0.7}); play("hiss", {volume: 0.6, delay: 0.1}); for (let i = 0; i < 10 + 26 * k; i++) steam(p.x + fx.rand(-36, 36), p.s - 6, k); stage.shake(2 + 3 * k, 0.25); }
        },
        puff() { play("hiss", {volume: 0.8}); for (let i = 0; i < 30; i++) steam(G.AX + fx.rand(-HALF, HALF), TOP + fx.rand(-6, 30), 0.9); },
        crackle() { [0, 0.18, 0.42].forEach((d, i) => play("crack", {volume: 0.35, pitch: 0.8 + i * 0.3, delay: d})); P.emit({x: G.AX, y: BY - 8, count: 8, kind: "smoke", angle: -Math.PI / 2, spread: 1, speed: 40, life: 1.6, size: 14, grow: 16, color: "rgba(120,120,125,.35)", gravity: -20, jitter: 40}); },
        glassCrack() { play("crack", {volume: 1.3, pitch: 0.7}); stage.shake(5, 0.4); P.emit({x: G.AX - 20, y: BY - 40, count: 9, kind: "shard", angle: -Math.PI / 2, spread: 3.5, speed: 220, life: 1.2, size: 5, color: "rgba(220,240,250,.9)", gravity: 1200, floor: G.BENCH}); },
        /** Damcı: x-dən surf səthinə düşür; T — səthin temperaturu; left/right — səthin kənarları. */
        drip(x, y, surf, T, left, right) { play("drop", {volume: 0.4, pitch: 1.4}); if (drops.length < 6) drops.push({x, y, vy: 0, r: 5, surf, T, left, right, mode: "fall"}); },
        clear() { P.clear(); drops.length = 0; },
        destroy() { stopLoops(); window.removeEventListener("pointerdown", onGesture, true); window.removeEventListener("keydown", onGesture, true); },
    };
}
