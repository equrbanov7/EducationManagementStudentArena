// Kimya · Reaksiya masası — «hiss» qatı: səslər (tökmə, damcı, şüşə cingiltisi, qazın fışıltısı, qaynama,
// ocağın alovu, natriumun cızıltısı, partlayış) və diqqət effektləri (reaksiya başlayan qabın halqası,
// qızan qabın altındakı közərti, ocağın alov dilləri, səthdəki dalğacıqlar, təzyiq həddində «çıqqıltı»).
// Hamısı modelin vəziyyətindən oxunur (v.obs, v.T, v.P, reaksiya sürəti) — model özü dəyişmir.
import {geom, heightFor} from "./reactions_draw.js";
import {BENCH, TRIPOD, TRIPOD_TOP, PLATE} from "./reactions_gear.js";

/** Səs köməkçisi: yalnız istifadəçi səhifəyə toxunduqdan sonra səslənir; dövrlər səs gücü 0 olanda dayanır. */
export function soundKit(ctx) {
    const active = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true);
    const loops = {};
    return {
        play(name, o) { if (active()) ctx.sound?.play(name, o); },
        drive(key, name, volume, pitch = 1) {
            let h = loops[key];
            if (volume > 0.012 && active()) {
                if (!h?.active) h = loops[key] = ctx.sound?.loop(name, {volume, pitch}) || null;
                else h.set({volume, pitch});
            } else if (h) { h.stop(); loops[key] = null; }
        },
        stop() { for (const k of Object.keys(loops)) { loops[k]?.stop(); loops[k] = null; } },
    };
}

const PITCH = {beaker: 0.9, flask: 1.05, tube: 1.5};
const PULSE = {gas: "#22d3ee", ppt: "#a78bfa", other: "#fbbf24"};

export function createFeel(ctx, lab, particles) {
    const {stage, kit} = ctx, {fx} = kit;
    const snd = soundKit(ctx);
    const pulses = [], later = [];
    let clock = 0, pourT = 0, pourClock = 0, pourRec = null, rippleClock = 0, clinkAt = -9;
    let flame0 = lab.burner.flame, naClock = 0, stirClock = 0, flameAcc = 0, creak = 0;
    let thermo0 = lab.tools.thermo, stopper0 = lab.tools.stopper;

    const after = (s, fn) => later.push({t: clock + s, fn});
    function clink(volume, pitch, delay = 0) {
        if (clock + delay - clinkAt < 0.11) return;
        clinkAt = clock + delay;
        snd.play("clink", {volume, pitch, delay});
    }
    const surface = rec => rec.obj.y - heightFor(geom(rec.v.def, kit.draw), rec.v.V + Math.max(0, rec.v.foam));
    const ripple = (rec, x = 0, delay = 0) => { if (rec.v.V > 0.5 && rec.vis.ripples.length < 6) rec.vis.ripples.push({x, a: -delay * 1.7}); };
    function ring(rec, color, grow = 170) {
        const o = rec.obj, d = rec.v.def;
        particles.emit({x: o.x, y: o.y - d.h * 0.45, kind: "ring", size: d.w * 0.35, grow, life: 0.75, color});
    }

    const on = {
        gave(rec, kind) {
            if (kind === "liquid") {
                if (pourT <= 0) pourClock = 0;
                pourT = 0.16; pourRec = rec;
            } else if (kind === "drops") {
                snd.play("drop", {volume: 0.7, pitch: fx.rand(0.9, 1.25), delay: 0.2});
                ripple(rec, fx.rand(-3, 3), 0.2);
            } else {
                const wet = rec.v.V > 1;
                clink(wet ? 0.3 : 0.55, PITCH[rec.v.def.type] * (wet ? 1.5 : 1.25), 0.24);
                if (wet) { snd.play("drop", {volume: 0.6, pitch: 0.7, delay: 0.26}); ripple(rec, fx.rand(-8, 8), 0.26); }
                after(0.26, () => { if (rec.v.V > 1 && !rec.v.broken) particles.emit({x: rec.obj.x, y: surface(rec) - 1, count: 5, kind: "drop", color: rec.v.color.hex, angle: -Math.PI / 2, spread: 1.4, speed: 90, gravity: 700, life: 0.35, size: 1.6}); });
            }
        },
        down(rec, dist) {
            if (!(dist > 6)) return;
            const st = rec.station, metal = st === "tripod" || st === "plate";
            clink(metal ? 0.5 : 0.4, PITCH[rec.v.def.type] * (metal ? 0.8 : 1), 0.3);
            if (st === "plate" && lab.plate.T > 110) {
                snd.play("sizzle", {volume: 0.5, delay: 0.3});
                after(0.3, () => particles.emit({x: PLATE.x, y: PLATE.top - 2, count: 5, kind: "smoke", color: "rgba(244,247,250,.5)", vy: -40, spread: 2.4, speed: 30, size: 6, grow: 16, life: 0.9, jitter: 30}));
            }
        },
        dump() { snd.play("pour", {volume: 0.9, pitch: 0.7}); snd.play("pour", {volume: 0.6, pitch: 0.55, delay: 0.3}); },
        splatter() { snd.play("sizzle", {volume: 0.9}); snd.play("hiss", {volume: 0.6, pitch: 0.8}); },
        unseal(rec, P) {
            if (P > 1.15) snd.play("hiss", {volume: fx.clamp((P - 1) * 0.9, 0.25, 1), pitch: 1.2});
            if (P > 1.6) { snd.play("pop", {volume: 1, pitch: 0.65}); ring(rec, "rgba(255,255,255,.7)", 120 + 60 * P); }
            else snd.play("tick", {volume: 0.5, pitch: 0.7});
        },
        start(rec, rx) {
            const kind = rx.gas ? "gas" : rx.ppt?.length ? "ppt" : "other";
            pulses.push({rec, t: 0, color: PULSE[kind]});
            ring(rec, fx.rgba(PULSE[kind], 0.85));
            snd.play("tick", {volume: 0.5, pitch: kind === "ppt" ? 0.7 : 1.1});
            if (rx.gas) snd.play("fizz", {volume: 0.6, delay: 0.05});
        },
        napop() { snd.play("bang", {volume: 1, pitch: 1.2}); snd.play("crack", {volume: 0.5, delay: 0.03}); },
        burst(rec, P) {
            snd.play("boom", {volume: fx.clamp(0.5 + P * 0.15, 0.6, 1.1), pitch: 1.35}); snd.play("crack", {volume: 0.9});
            for (const d of [0.32, 0.47, 0.7]) snd.play("clink", {volume: 0.35, pitch: fx.rand(1.3, 2.2), delay: d});
        },
        overflow(rec, foam) { snd.play(foam ? "fizz" : "pour", {volume: 0.55, pitch: foam ? 0.7 : 0.6}); },
        boil() { snd.play("hiss", {volume: 0.3, pitch: 0.7}); },
    };

    function frame(dt, real) {
        clock += real;
        for (let i = later.length - 1; i >= 0; i--) if (later[i].t <= clock) { const job = later.splice(i, 1)[0]; job.fn(); }
        // davamlı səslər — modelin kəmiyyətlərindən
        let gas = 0, boil = 0, simmer = 0, na = 0, stir = 0, danger = 0;
        for (const rec of lab.vessels) {
            const v = rec.v;
            if (v.broken) continue;
            let g = 0;
            for (const x of Object.values(v.obs.gas)) g += x;
            gas += g * (v.sealed ? 0.3 : 1);
            boil = Math.max(boil, v.obs.boil);
            if (v.V > 2 && v.T > 82 && (rec.station === "tripod" || rec.station === "plate")) simmer = Math.max(simmer, (v.T - 82) / 18);
            const r = v.rxs.na_water;
            if (r?.active) na = Math.max(na, r.rate * 368e3);
            stir = Math.max(stir, rec.stir || 0);
            if (v.sealed && v.def.pmax) danger = Math.max(danger, (v.P / v.def.pmax - 0.8) / 0.2);
        }
        snd.drive("fizz", "fizz", fx.clamp(Math.sqrt(gas) * 17, 0, 0.8), 0.85 + Math.min(0.5, Math.sqrt(gas) * 6));
        snd.drive("boil", "boil", boil > 0.01 ? fx.clamp(0.22 + boil * 2, 0, 0.85) : simmer * 0.14, boil > 0.01 ? 1 : 0.7);
        const b = lab.burner;
        snd.drive("flame", "flame", b.flame > 0 ? 0.12 + 0.42 * b.flame : 0, 0.8 + 0.5 * b.flame);
        if (b.flame > 0 && flame0 <= 0) snd.play("whoosh", {volume: 0.5, pitch: 1.5});
        else if (b.flame <= 0 && flame0 > 0) snd.play("tick", {volume: 0.5, pitch: 0.6});
        flame0 = b.flame;
        const t = lab.tools;
        if (t.thermo && t.thermo !== thermo0) clink(0.3, 1.9);
        if (t.stopper && t.stopper !== stopper0) snd.play("thud", {volume: 0.35, pitch: 2.2});
        thermo0 = t.thermo; stopper0 = t.stopper;
        if (!dt) return;
        // tökülən axın: «pour» təkrarlanır, səthdə dalğacıqlar
        if (pourT > 0) {
            pourT -= real; pourClock -= real; rippleClock -= real;
            if (pourClock <= 0) { pourClock = 0.42; snd.play("pour", {volume: 0.55, pitch: fx.rand(0.9, 1.1) * (pourRec?.v.def.type === "tube" ? 1.3 : 1)}); }
            if (rippleClock <= 0 && pourRec) { rippleClock = 0.16; ripple(pourRec, fx.rand(-3, 3)); }
        }
        // natrium: fışıltı → alovlananda cızıltı
        if (na > 0) { naClock -= real; if (naClock <= 0) { naClock = 0.5; snd.play(na > 450 ? "sizzle" : "hiss", {volume: fx.clamp(0.3 + na / 1400, 0.3, 1), pitch: fx.rand(0.9, 1.2)}); } }
        else naClock = 0;
        // şüşə çubuq qabın divarına dəyir
        if (stir > 0.3) { stirClock -= real; if (stirClock <= 0) { stirClock = fx.rand(0.2, 0.38); clink(0.2, fx.rand(1.5, 2.1)); } }
        // bağlı qabda təzyiq həddə yaxınlaşır: sürətlənən çıqqıltı
        if (danger > 0) { creak -= real; if (creak <= 0) { creak = fx.lerp(0.55, 0.12, Math.min(1, danger)); snd.play("tick", {volume: 0.6, pitch: 0.8 + danger}); if (danger > 0.5) stage.shake(1.5, 0.08); } }
        // ocağın alov dilləri (yalnız yananda) və ştativdəki qabın dibini yalayan alov
        if (b.flame > 0.02) {
            flameAcc += dt * (9 + 12 * b.flame);
            const fh = 34 + 50 * b.flame, heated = b.placed && lab.vessels.some(r => r.station === "tripod" && !r.v.broken);
            while (flameAcc >= 1) {
                flameAcc -= 1;
                if (heated && Math.random() < 0.45) particles.emit({x: TRIPOD.x + fx.rand(-34, 34), y: TRIPOD_TOP + 5, kind: "flame", vy: -fx.rand(10, 30), size: 6 + 4 * b.flame, life: 0.24, color: "rgba(255,140,50,.55)", alpha: 0.45});
                else particles.emit({x: b.x + fx.rand(-4, 4), y: BENCH - 70 - fh * fx.rand(0.35, 0.8), kind: "flame", vy: -fx.rand(50, 110), size: 7 + 7 * b.flame, life: 0.3, color: "rgba(255,170,70,.5)", alpha: 0.5});
            }
            if (Math.random() < dt * 1.5) particles.emit({x: b.x, y: BENCH - 70 - fh * 0.7, kind: "spark", color: "#ffd58a", angle: -Math.PI / 2, spread: 1, speed: 140, gravity: 200, life: 0.35, size: 2});
        }
        for (let i = pulses.length - 1; i >= 0; i--) { pulses[i].t += real; if (pulses[i].t > 1.5) pulses.splice(i, 1); }
    }

    function overlay(g) {
        g.save();
        g.globalCompositeOperation = "lighter";
        const b = lab.burner;
        for (const rec of lab.vessels) {
            if (rec.v.broken || rec.obj.lifted) continue;
            let k = 0;
            if (rec.station === "tripod" && b.placed && b.flame > 0) k = (0.07 + 0.1 * b.flame) * (1 + 0.14 * Math.sin(stage.time * 21) + 0.08 * Math.sin(stage.time * 34));
            else if (rec.station === "plate") k = fx.clamp((lab.plate.T - 70) / 380, 0, 1) * 0.24;
            if (k <= 0.01) continue;
            const o = rec.obj, R = rec.v.def.w * 0.6 + 16;
            const gr = g.createRadialGradient(o.x, o.y + 4, 2, o.x, o.y + 4, R);
            gr.addColorStop(0, `rgba(255,150,60,${k})`); gr.addColorStop(0.5, `rgba(255,110,40,${k * 0.45})`); gr.addColorStop(1, "rgba(255,90,30,0)");
            g.fillStyle = gr; g.fillRect(o.x - R, o.y - R * 0.8, R * 2, R * 1.2);
        }
        g.globalCompositeOperation = "source-over";
        for (const p of pulses) {      // «hansı qab reaksiyaya girdi»: iki genişlənən çərçivə
            const o = p.rec.obj, d = p.rec.v.def;
            for (const lag of [0, 0.35]) {
                const u = (p.t - lag) / 1.1;
                if (u <= 0 || u >= 1) continue;
                const pad = 8 + 26 * fx.ease.outCubic(u);
                g.strokeStyle = fx.rgba(p.color, 0.8 * (1 - u)); g.lineWidth = 3.5 * (1 - u) + 1;
                g.beginPath(); g.roundRect(o.x - d.w / 2 - pad, o.y - d.h - pad, d.w + pad * 2, d.h + pad * 2, 16 + pad * 0.5); g.stroke();
            }
        }
        g.restore();
    }

    return {
        snd, frame, overlay,
        on(type, rec, extra) { on[type]?.(rec, extra); },
        reset() { snd.stop(); pulses.length = 0; later.length = 0; pourT = 0; },
        destroy() { snd.stop(); later.length = 0; },
    };
}
