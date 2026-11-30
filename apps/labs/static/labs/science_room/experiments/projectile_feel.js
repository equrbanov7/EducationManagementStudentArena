// Atılan cismin hərəkəti — «hiss» qatı: səslər, zərbə effektləri, hədəf növləri, tutma halqaları.
// Fizika modelinə toxunmur — yalnız mövcud hadisələrə (atəş, uçuş, yerə dəymə, hədəfə dəymə) reaksiya
// verir. Səs real kəmiyyətlərə bağlıdır: külək səsi cari sürətlə artır və atmosferi olmayan Ayda
// susur; zərbənin gücü düşmə sürətindən və kütlədən asılıdır; qırıntılar planetin g-si ilə düşür.
import * as M from "./projectile_model.js";

export const TARGET_SKINS = [
    {value: "flag", label: "Nişan"},
    {value: "balloons", label: "Şarlar"},
    {value: "cans", label: "Bankalar"},
];
const MASS_K = {ball: 0.35, cannonball: 1, pumpkin: 0.8, piano: 1.7};
const SOIL = {earth: "#6b4f34", moon: "#8f9299", mars: "#9a4d2a", jupiter: "#86653f"};
const CONFETTI = ["#facc15", "#22c55e", "#3b82f6", "#ef4444", "#a855f7", "#f97316"];
const BALLOONS = [[-22, -108, "#ef4444"], [2, -132, "#facc15"], [24, -112, "#3b82f6"]];
const CANS = [[-14, 0], [0, 0], [14, 0], [-7, -17], [7, -17], [0, -34]];
const FALLEN = [[-34, 1.5], [-15, 1.2], [9, 1.62], [27, -1.4], [43, 1.55], [-50, 0.25]];
const FIRE = {x: 770, y: 654};
// Brauzer səsi yalnız istifadəçi jestindən sonra buraxır — ona qədər heç bir səs obyekti yaratmırıq.
const armed = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true);

export function createFeel(ctx, st, scene, api) {
    const {stage, kit} = ctx;
    const {fx, draw} = kit;
    const P = scene.particles, G = M.GROUND;
    const play = (name, o) => { if (armed()) ctx.sound?.play(name, o); };
    const now = () => performance.now() / 1000;
    const prev = {v0: st.v0, angle: st.angle, h0: st.h0, proj: st.proj};
    const craters = [], tmp = {};
    let wind = null, frame = 0, broken = 0, grown = 1, near = 0, lastTick = 0, touched = !!ctx.saved;

    let lv = 0, lp = 1;
    function setWind(vol, pitch) {
        if (vol < 0.01) { wind?.stop(); wind = null; return; }
        if (!armed()) return;
        if (!wind?.active) { wind = ctx.sound?.loop("wind", {volume: vol, pitch}) ?? null; lv = vol; lp = pitch; return; }
        if (frame % 4 || (Math.abs(vol - lv) < 0.01 && Math.abs(pitch - lp) < 0.01)) return;      // yalnız dəyişəndə
        lv = vol; lp = pitch; wind.set({volume: vol, pitch});
    }
    /** Dəstəyin «dişli» hissi: kəmiyyət hər `step` qədər dəyişəndə bir çıqqıltı (saniyədə ≤ 14). */
    function detent(key, step, pitch) {
        const a = Math.floor(prev[key] / step), b = Math.floor(st[key] / step);
        prev[key] = st[key];
        if (a === b || now() - lastTick < 0.07) return;
        lastTick = now();
        play("tick", {volume: 0.4, pitch});
    }

    stage.on("update", (dt, real) => {
        frame++;
        if (stage.dragging || st.flights.length) touched = true;
        detent("v0", 2, 0.7 + st.v0 / 40);                 // yay dartıldıqca ton qalxır
        detent("angle", 5, 1.5);
        detent("h0", 1, 0.6);
        if (prev.proj !== st.proj) {
            prev.proj = st.proj;
            play("click", {pitch: 0.6, volume: 0.8});
            if (st.proj === "piano") play("thud", {volume: 0.5, pitch: 0.8});
        }
        broken = Math.max(0, broken - dt);
        if (!broken) grown = Math.min(1, grown + (real || 0) * 3);
        near = Math.max(0, near - (real || 0));
        for (let i = craters.length - 1; i >= 0; i--) if ((craters[i].age += dt) > 9) craters.splice(i, 1);
        let v = 0;
        if (dt > 0) for (const f of st.flights) { const s = M.stateAt(f.sim, f.t, tmp); v = Math.max(v, Math.hypot(s.vx, s.vy)); }
        const rho = api.planet().rho, atm = rho >= 1 ? 1 : rho > 0 ? 0.4 : 0;
        setWind(v > 0 ? atm * fx.clamp(v / 45, 0.12, 0.9) : 0, 0.55 + v / 28);
    });

    // ── zərbə çökəkləri (dünya koordinatında — miqyas dəyişəndə yerində qalır) ──────────
    stage.add({
        z: 4,
        draw(g) {
            for (const c of craters) {
                const a = 1 - c.age / 9, x = scene.X(c.x), rx = 7 + 9 * c.k, ry = 2.5 + 2 * c.k;
                g.fillStyle = `rgba(20,14,8,${0.34 * a})`; g.beginPath(); g.ellipse(x, G + 3, rx, ry, 0, 0, 6.283); g.fill();
                g.strokeStyle = `rgba(255,255,255,${0.16 * a})`; g.lineWidth = 1;
                g.beginPath(); g.ellipse(x, G + 3, rx + 2, ry + 1, 0, Math.PI, 6.283); g.stroke();
            }
        },
    });

    // ── hədəf növləri (yalnız görünüş: vurulma şərti eynidir) ───────────────────────
    function balloon(g, x, y, color, s) {
        const grad = g.createRadialGradient(x - 4 * s, y - 6 * s, 1, x, y, 17 * s);
        grad.addColorStop(0, fx.mix(color, "#ffffff", 0.7)); grad.addColorStop(0.5, color); grad.addColorStop(1, fx.mix(color, "#000000", 0.3));
        g.fillStyle = grad; g.beginPath(); g.ellipse(x, y, 13 * s, 16 * s, 0, 0, 6.283); g.fill();
        g.fillStyle = fx.mix(color, "#000000", 0.25);
        g.beginPath(); g.moveTo(x, y + 15 * s); g.lineTo(x - 3.5 * s, y + 20 * s); g.lineTo(x + 3.5 * s, y + 20 * s); g.closePath(); g.fill();
    }
    function can(g, x, y, rot) {
        g.save(); g.translate(x, y - 8); g.rotate(rot);
        const grad = g.createLinearGradient(-6, 0, 6, 0);
        grad.addColorStop(0, "#7b8794"); grad.addColorStop(0.4, "#f1f5f9"); grad.addColorStop(1, "#64748b");
        g.fillStyle = grad; draw.roundRect(g, -6, -8, 12, 16, 2); g.fill();
        g.fillStyle = "#dc2626"; g.fillRect(-6, -3, 12, 7);
        g.fillStyle = "rgba(255,255,255,.75)"; g.fillRect(-3, -1.5, 6, 1.6);
        g.strokeStyle = "rgba(15,23,42,.45)"; g.lineWidth = 0.8; draw.roundRect(g, -6, -8, 12, 16, 2); g.stroke();
        g.restore();
    }
    stage.add({
        z: 8.5,
        draw(g) {
            const sx = scene.X(st.target), t = stage.time, wob = near > 0 ? Math.sin(now() * 26) * 7 * near : 0;
            if (st.skin === "balloons") {
                g.strokeStyle = "rgba(51,65,85,.8)"; g.lineWidth = 1;
                BALLOONS.forEach(([dx, dy, color], i) => {
                    if (broken > 0) { g.beginPath(); g.moveTo(sx, G); g.quadraticCurveTo(sx + dx, G - 14, sx + dx * 1.6, G - 1); g.stroke(); return; }
                    const bx = sx + dx + Math.sin(t * 1.3 + i * 2.1) * 4 + wob, by = G + dy * grown + Math.sin(t * 1.7 + i) * 2;
                    g.beginPath(); g.moveTo(sx, G); g.quadraticCurveTo(sx + dx * 0.2, by + 60, bx, by + 20 * grown); g.stroke();
                    balloon(g, bx, by, color, 0.35 + 0.65 * grown);
                });
            } else if (st.skin === "cans") {
                if (broken > 0) FALLEN.forEach(([dx, rot]) => can(g, sx + dx, G + 8, rot));
                else CANS.forEach(([dx, dy], i) => can(g, sx + dx + (dy < -20 ? wob * 0.5 : 0), G + (dy - 1) * grown - (1 - grown) * 2 * i, 0));
            }
            if (near > 0.2) draw.tag(g, "Az qaldı!", sx, G - 92, {size: 12, bg: "#f59e0b", color: "#1f2937"});
        },
    });

    // ── ilk toxunuşa qədər: nəyi tutmaq olar (lülə, yay dəstəyi, ATƏŞ) ────────────────
    function pulse(g, x, y, r, phase) {
        const k = (now() * 0.8 + phase) % 1;
        g.strokeStyle = `rgba(37,99,235,${0.8 * (1 - k)})`; g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, r + 16 * k, 0, 6.283); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 1.5;
        g.beginPath(); g.arc(x, y, r, 0, 6.283); g.stroke();
    }
    stage.add({
        z: 26,
        draw(g) {
            if (touched) return;
            const a = st.angle * M.DEG, py = scene.pivotY();
            const d = 30 + 62 * ((st.v0 - M.LIM.v0[0]) / (M.LIM.v0[1] - M.LIM.v0[0])) * st.pullAnim;
            pulse(g, M.X0 - Math.cos(a) * d, py + Math.sin(a) * d, 13, 0);
            pulse(g, M.X0 + Math.cos(a) * 62, py - Math.sin(a) * 62, 16, 0.33);
            pulse(g, FIRE.x, FIRE.y, 30, 0.66);
        },
    });

    function confetti(x, y, grav, n) {
        for (const c of CONFETTI) P.emit({x, y, count: n, kind: "shard", angle: -Math.PI / 2, spread: 2.6, speed: 420, life: 2, size: 4.5, color: c, gravity: grav, drag: 0.9, floor: G + 2});
    }

    return {
        fire(pr) {
            touched = true;
            const k = st.v0 / M.LIM.v0[1], m = scene.muzzle();
            play("whoosh", {volume: 0.45 + 0.7 * k, pitch: 0.7 + 0.9 * k});
            play("thud", {volume: 0.3 + 0.25 * MASS_K[pr.id], pitch: 1.5});        // yayın zərbəsi
            P.emit({x: m.x, y: m.y, kind: "ring", size: 6, grow: 140 + 220 * k, life: 0.3, color: "rgba(255,255,255,.75)"});
            P.emit({x: m.x, y: m.y, kind: "flash", size: 26 + 44 * k, life: 0.14, color: "rgba(253,230,138,.85)"});
        },
        /** Yerə dəymə: sim — uçuş, pr — mərmi, sx — ekranda düşmə nöqtəsi, dust — toz rəngi. */
        land({sim, pr, sx, dust, hit, miss}) {
            const pl = api.planet(), v = Math.hypot(sim.land.vx, sim.land.vy), grav = 700 * pl.g / 9.81;
            const k = fx.clamp(v / 20, 0.3, 1.8) * MASS_K[pr.id];
            const lean = v > 0 ? 0.6 * sim.land.vx / v : 0;
            craters.push({x: sim.R, k: Math.min(2.4, k), age: 0});
            if (craters.length > 8) craters.shift();
            P.emit({x: sx, y: G, count: Math.round(4 + 8 * k), kind: "smoke", angle: -Math.PI / 2 + lean, spread: 2.8, speed: 45 + 60 * k, life: 1.1, size: 6 + 4 * k, grow: 18 + 10 * k, drag: 2, color: dust});
            P.emit({x: sx, y: G - 2, count: Math.round(4 + 8 * k), kind: "dot", angle: -Math.PI / 2 + lean, spread: 2, speed: 150 + 150 * k, life: 1.6, size: 2.4, gravity: grav, floor: G + 3, color: SOIL[pl.value] || SOIL.earth});
            P.emit({x: sx, y: G, kind: "ring", size: 4, grow: 70 + 90 * k, life: 0.35, color: "rgba(255,255,255,.5)"});
            if (pr.id === "ball") play("hit", {volume: 0.3 + 0.3 * k, pitch: 2.2});
            else if (pr.id === "pumpkin") { play("thud", {volume: 0.5 + 0.3 * k, pitch: 1.3}); play("drop", {volume: 0.8, pitch: 0.45}); }
            else if (pr.id === "piano") {
                play("bang", {volume: 0.6 + 0.3 * k, pitch: 0.8});
                [0.5, 0.63, 0.94].forEach((p, i) => play("clink", {volume: 0.9, pitch: p, delay: 0.02 + i * 0.045}));    // simlərin cingiltisi
            } else play("thud", {volume: 0.5 + 0.5 * k, pitch: 0.9});
            if (hit) {
                const tx = scene.X(st.target), cans = st.skin === "cans", bal = st.skin === "balloons";
                fx.explode(P, {x: tx, y: G - (bal ? 100 : cans ? 26 : 10), power: bal ? 0.6 : 0.9, color: bal ? "#f472b6" : "#facc15",
                    smoke: bal ? null : "rgba(255,255,255,.4)", sparks: !bal, shards: cans ? 12 : 0, shardColor: "#cbd5e1", floor: G + 2});
                confetti(tx, G - (bal ? 100 : 20), grav, bal ? 5 : 4);
                if (bal) BALLOONS.forEach(([dx, dy, color], i) => {
                    P.emit({x: tx + dx, y: G + dy, count: 7, kind: "shard", spread: 6.28, speed: 240, life: 1.2, size: 5, color, gravity: grav, drag: 1.5, floor: G + 2});
                    play("pop", {volume: 1, pitch: 0.75 + 0.2 * i, delay: i * 0.07});
                });
                else if (cans) [1.1, 1.4].forEach((p, i) => play("clink", {volume: 1, pitch: p, delay: 0.05 + i * 0.09}));
                else play("bang", {volume: 0.9, pitch: 1.25});
                stage.shake(7, 0.4);
                if (st.skin !== "flag") { broken = 2.8; grown = 0; }
            } else if (Math.abs(miss) <= 3 * M.TARGET_R) {
                near = 1.6;
                P.emit({x: scene.X(st.target), y: G - 4, count: 5, kind: "smoke", angle: -Math.PI / 2 - Math.sign(miss) * 0.7, spread: 1, speed: 70, life: 0.8, size: 6, grow: 16, drag: 2, color: dust});
                play("pop", {volume: 0.35, pitch: 0.6});
            }
        },
        skinChanged() { broken = 0; grown = 0; play("click"); },
        reset() { setWind(0); craters.length = 0; broken = 0; grown = 1; near = 0; touched = false; Object.assign(prev, {v0: st.v0, angle: st.angle, h0: st.h0, proj: st.proj}); },
        destroy() { setWind(0); },
    };
}
