// Kimya · pH indikatoru — «hiss» qatı: səslər (damcı, tökmə — şüşə dolduqca səsi incəlir, qazlı suyun
// fışıltısı və partlayan qabarcıqlar, çubuğun cingiltisi) və diqqət effektləri (damcı düşəndə dalğacıq,
// indikatorun rəngi keçid intervalını aşanda «tık» + şüşədə parıltı və halqa, meniskdə gəzən işıq).
// Yalnız modelin vəziyyətini oxuyur (həcm, pH-a görə rəngin adı, qaz ayrılması) — kimya dəyişmir.
import * as C from "./indicator_chem.js";

function soundKit(ctx) {      // yalnız istifadəçi səhifəyə toxunduqdan sonra səslənir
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

/** geo: {TX(i), TB, TW, TH, vis, particles} — səhnənin həndəsəsi və hissəcik sistemi. */
export function createFeel(ctx, lab, geo) {
    const {stage, kit} = ctx, {fx} = kit, st = lab.st, {TX, TB, TW, TH, vis, particles} = geo;
    const snd = soundKit(ctx);
    const ripples = [], pulses = [];
    const ref = st.tubes.map(() => ({key: null, name: null}));
    let clock = 0, dropAt = -9, popAt = -9, clinkAt = -9, tickAt = -9, pourClock = 0, stirClock = 0;

    function clink(volume, pitch, delay = 0) {
        if (clock + delay - clinkAt < 0.12) return;
        clinkAt = clock + delay;
        snd.play("clink", {volume, pitch, delay});
    }
    const fill = i => fx.clamp(st.tubes[i].vol / C.CAP, 0, 1);
    function shimmer(i, strong) {
        const c = C.tubeColor(st.tubes[i]), hex = c ? C.hex([c.r, c.g, c.b]) : "#94a3b8", sy = vis[i].sy;
        pulses.push({i, t: 0, hex, strong});
        particles.emit({x: TX(i), y: (sy + TB) / 2, count: strong ? 12 : 6, kind: "dot", color: "rgba(255,255,255,.85)", angle: -Math.PI / 2, spread: 1.2, speed: 40, gravity: -20, drag: 1.2,
            life: 0.8, size: 1.5, jitter: TW / 2 - 6, jitterY: Math.max(2, (TB - sy) / 2 - 4), floor: TB - 4, ceil: sy + 2, left: TX(i) - TW / 2 + 4, right: TX(i) + TW / 2 - 4});
    }

    stage.add({z: 10.6, draw(g) {
        const t = stage.time;
        for (let i = 0; i < st.tubes.length; i++) {         // meniskdə gəzən işıq zolağı
            if (st.tubes[i].vol < 0.4 || geo.tilted(i)) continue;
            g.fillStyle = `rgba(255,255,255,${0.45 + 0.3 * Math.sin(t * 2.2 + i * 1.7)})`;
            g.fillRect(TX(i) + Math.sin(t * 0.8 + i) * (TW / 2 - 9) - 4, vis[i].sy - 0.4, 8, 1.5);
        }
        g.lineWidth = 1.2;
        for (const r of ripples) {
            if (r.t < 0) continue;
            const u = r.t / 0.55;
            g.strokeStyle = `rgba(255,255,255,${0.9 * (1 - u)})`;
            g.beginPath(); g.ellipse(TX(r.i), vis[r.i].sy + 0.8, 2 + u * (TW / 2 - 5), 0.7 + u * 1.9, 0, 0, 6.283); g.stroke();
        }
        for (const p of pulses) {                           // rəng keçidi: şüşənin ətrafında halqa
            for (let k = 0; k < (p.strong ? 2 : 1); k++) {
                const u = (p.t - k * 0.2) / 0.9;
                if (u <= 0 || u >= 1) continue;
                const pad = 4 + 18 * fx.ease.outCubic(u);
                g.strokeStyle = fx.rgba(fx.mix(p.hex, "#1e293b", 0.2), 0.85 * (1 - u)); g.lineWidth = 1 + 3 * (1 - u);
                g.beginPath(); g.roundRect(TX(p.i) - TW / 2 - pad, TB - TH - pad, TW + pad * 2, TH + pad * 2, 14 + pad * 0.6); g.stroke();
            }
        }
    }});

    return {
        /** Damcı şüşə №i-nin səthinə düşdü. */
        drop(i, kind) {
            if (clock - dropAt > 0.06) { dropAt = clock; snd.play("drop", {volume: 0.6, pitch: (kind === "ind" ? 1.5 : 1.3) - 0.5 * fill(i) + fx.rand(-0.05, 0.05)}); }
            if (ripples.length < 12) ripples.push({i, t: 0});
        },
        /** Qabarcıq səthdə partladı (hissəciyin onPop-u). */
        pop(p) {
            if (clock - popAt < 0.13) return;
            popAt = clock;
            snd.play("pop", {volume: 0.18, pitch: fx.clamp(2.6 - p.size * 0.5, 1.2, 2.4) + fx.rand(-0.1, 0.1)});
        },
        stirred() { clink(0.22, fx.rand(1.6, 2.1)); snd.play("pour", {volume: 0.15, pitch: 1.6}); },
        released(c) {
            if (c.kind === "tube" || c.kind === "bottle") clink(c.kind === "tube" ? 0.35 : 0.25, c.kind === "tube" ? 1.5 : 0.8, 0.4);
            else if (c.kind === "probe" && c.target?.type === "tube" && c.prog > 0.5) clink(0.25, 1.9);
        },
        frame(dt, real, c) {
            clock += real;
            for (let k = ripples.length - 1; k >= 0; k--) { ripples[k].t += real; if (ripples[k].t > 0.55) ripples.splice(k, 1); }
            for (let k = pulses.length - 1; k >= 0; k--) { pulses[k].t += real; if (pulses[k].t > 1.2) pulses.splice(k, 1); }
            // axın: şüşə dolduqca hava sütunu qısalır — səs incəlir
            const p = c?.pour, to = c?.target;
            if (p && dt > 0) {
                pourClock -= real;
                if (pourClock <= 0) {
                    pourClock = 0.42;
                    snd.play("pour", {volume: 0.5, pitch: to?.type === "tube" ? 0.95 + 0.9 * fill(to.i) : 0.7});
                    if (to?.type === "tube" && ripples.length < 12) ripples.push({i: to.i, t: 0});
                }
            } else pourClock = 0;
            if (c?.kind === "rod" && to?.type === "tube" && c.prog > 0.6 && st.tubes[to.i].vol > 0.3) {
                stirClock -= real;
                if (stirClock <= 0) { stirClock = fx.rand(0.22, 0.4); clink(0.18, fx.rand(1.6, 2.2)); }
            }
            // qaz: qazlı su və soda + turşu → fışıltı (sürətə görə)
            let gas = 0;
            for (let i = 0; i < st.tubes.length; i++) {
                const t = st.tubes[i];
                if (t.vol > 0.3 && !geo.tilted(i)) gas += (t.parts.soda || 0) / Math.max(t.vol, 0.01) * 3 + t.fizz * 10;
                // indikatorun rəngi dəyişdi (pH keçid intervalını aşdı) → «tık» + parıltı
                const ids = Object.keys(t.ind).filter(k => t.ind[k] > 0.2), key = ids.join("+");
                const name = ids.length && t.vol > 0.05 ? C.colourText(t, C.tubePH(t)) : null;
                const r = ref[i];
                if (key !== r.key) { if (r.key != null && name != null && key.length > r.key.length) shimmer(i, false); r.key = key; r.name = name; }
                else if (name !== r.name) {
                    r.name = name;
                    if (name != null && clock - tickAt > 0.3) { tickAt = clock; snd.play("tick", {volume: 0.75, pitch: 1.5}); shimmer(i, true); }
                }
            }
            snd.drive("fizz", "fizz", dt > 0 ? fx.clamp(Math.sqrt(gas) * 0.075, 0, 0.45) : 0, 1.1);
        },
        reset() { snd.stop(); ripples.length = 0; pulses.length = 0; ref.forEach(r => { r.key = null; r.name = null; }); },
        destroy() { snd.stop(); },
    };
}
