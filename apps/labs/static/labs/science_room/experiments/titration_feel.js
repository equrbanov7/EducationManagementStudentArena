// Kimya · Titrləmə — «hiss» qatı: səslər (damcı, sürətli axın, kran, qarışdırıcı, şüşə cingiltisi) və
// diqqət effektləri (damcı düşəndə sıçrantı, indikatorun rəngi keçid intervalını aşanda «tık» + kolbanın
// ətrafında halqa, son nöqtədə güclü halqa, meniskdə gəzən işıq). Yalnız modelin vəziyyətini oxuyur
// (axın sürəti, pH, indikatorun rəngi) — kimya və ölçmələr dəyişmir.
import * as C from "./titration_chem.js";
import {FL, burY} from "./titration_draw.js";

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

export function createFeel(ctx, lab, BX) {
    const {stage, kit} = ctx, {fx} = kit, st = lab.st;
    const snd = soundKit(ctx);
    const particles = stage.add(fx.createParticles({z: 951}));
    const pulses = [];
    const flask = {x: 0, y: 0, surf: 0};
    let clock = 0, dropAt = -9, clinkAt = -9, pourClock = 0, open0 = st.open, probe0 = st.probeIn, waste0 = st.waste, pip0 = st.pip.mL;
    let indKey = "", colorRef = null, tickAt = -9, end0 = !!st.end, swirlAt = -9;

    function clink(volume, pitch, delay = 0) {
        if (clock + delay - clinkAt < 0.12) return;
        clinkAt = clock + delay;
        snd.play("clink", {volume, pitch, delay});
    }
    function pulse(color, strong) {
        pulses.push({t: 0, color, strong});
        particles.emit({x: flask.x, y: flask.surf - 2, count: strong ? 16 : 8, kind: "dot", color: fx.rgba(color, 0.9), angle: -Math.PI / 2, spread: 2.2, speed: strong ? 90 : 60,
            gravity: -30, drag: 1.6, life: 0.9, size: 2.2, jitter: 18});
    }

    stage.add({z: 13.5, draw(g) {           // kolbanın arxasında yumşaq işıq + genişlənən halqalar
        for (const p of pulses) {
            const n = p.strong ? 3 : 2;
            for (let k = 0; k < n; k++) {
                const u = (p.t - k * 0.22) / 1.0;
                if (u <= 0 || u >= 1) continue;
                const pad = 6 + (p.strong ? 44 : 28) * fx.ease.outCubic(u);
                g.strokeStyle = fx.rgba(fx.mix(p.color, "#1e293b", 0.25), 0.85 * (1 - u)); g.lineWidth = 1 + 4 * (1 - u);
                g.beginPath(); g.roundRect(flask.x - FL.W / 2 - pad, flask.y - FL.H - pad, FL.W + pad * 2, FL.H + pad * 2, 18 + pad * 0.5); g.stroke();
            }
        }
    }});
    stage.add({z: 14.5, draw(g) {           // meniskdə gəzən işıq zolağı: büret və kolba
        const t = stage.time;
        if (st.bur.id && st.bur.r < C.BURETTE - 0.05) {
            g.fillStyle = `rgba(255,255,255,${0.55 + 0.3 * Math.sin(t * 2.1)})`;
            g.fillRect(BX - 3 + Math.sin(t * 0.9) * 4, burY(st.bur.r) - 1, 5, 1.6);
        }
        if (st.flask.V + st.fresh.V > 2 && flask.surf < flask.y - 3) {
            const half = Math.max(8, FL.W / 2 - (FL.W / 2 - FL.neck / 2) * (flask.y - flask.surf) / (FL.H - FL.neckH) - 8);
            g.fillStyle = `rgba(255,255,255,${0.45 + 0.25 * Math.sin(t * 2.6 + 1)})`;
            g.fillRect(flask.x + Math.sin(t * 0.7) * half * 0.6 - 6, flask.surf - 0.6, 12, 1.6);
        }
    }});

    return {
        /** Damcı düşdü: kind — "in" (kolbaya titrant), "ind" (indikator), "spill" (kənara). */
        drop(x, y, kind) {
            if (clock - dropAt > 0.06) {
                dropAt = clock;
                const full = fx.clamp((st.flask.V + st.fresh.V) / 80, 0, 1);
                snd.play(kind === "spill" ? "tick" : "drop", {volume: kind === "spill" ? 0.35 : 0.6, pitch: kind === "spill" ? 0.6 : (kind === "ind" ? 1.35 : 1.15) - 0.3 * full + fx.rand(-0.05, 0.05)});
            }
            particles.emit({x, y: y - 1, count: kind === "spill" ? 4 : 3, kind: "drop", color: "rgba(205,225,240,.9)", angle: -Math.PI / 2, spread: 1.7, speed: kind === "spill" ? 70 : 45, gravity: 620, life: 0.3, size: 1.3});
        },
        place(delay = 0.3) { clink(0.4, 1, delay); },
        frame(dt, real, s) {
            clock += real;
            Object.assign(flask, {x: s.x, y: s.y, surf: s.surf});
            for (let i = pulses.length - 1; i >= 0; i--) { pulses[i].t += real; if (pulses[i].t > 1.6) pulses.splice(i, 1); }
            // kran: açılıb-bağlananda cingilti
            if ((st.open > 0.005) !== (open0 > 0.005)) clink(0.32, st.open > 0.005 ? 1.7 : 1.4);
            open0 = st.open;
            if (st.probeIn && !probe0) clink(0.28, 1.9, 0.05);
            probe0 = st.probeIn;
            if (st.waste > waste0 + 0.5) { snd.play("pour", {volume: 0.8, pitch: 0.7}); snd.play("pour", {volume: 0.5, pitch: 0.55, delay: 0.3}); }
            waste0 = st.waste;
            // davamlı axın: büretdən şırnaq, şüşədən doldurma, yuyucu şüşə, pipetkanın boşalması
            const drain = st.pip.mL < pip0 - 1e-6 && st.pip.mL > 0;
            pip0 = st.pip.mL;
            const flow = s.Q >= 0.3 ? {v: 0.3 + 0.4 * s.Q, p: s.under ? 1.1 : 0.8} : s.pour === "titrant" ? {v: 0.5, p: 1.3} : s.pour === "wash" ? {v: 0.3, p: 1.7} : drain ? {v: 0.22, p: 1.9} : null;
            if (flow && dt > 0) {
                pourClock -= real;
                if (pourClock <= 0) { pourClock = 0.42; snd.play("pour", {volume: flow.v, pitch: flow.p * fx.rand(0.94, 1.06)}); }
                if (s.Q >= 0.3 && s.under && Math.random() < dt * 14) particles.emit({x: BX + fx.rand(-3, 3), y: s.surf - 1, kind: "drop", color: "rgba(205,225,240,.9)", angle: -Math.PI / 2, spread: 2, speed: 55, gravity: 620, life: 0.28, size: 1.2});
            } else pourClock = 0;
            snd.drive("stir", "hum", s.onStir ? 0.07 : 0, 1.5);
            if (st.swirl > 0.75 && clock - swirlAt > 0.55 && st.flask.V + st.fresh.V > 3) { swirlAt = clock; snd.play("pour", {volume: 0.22, pitch: 0.6}); }
            // indikatorun rəngi keçid intervalını aşdı → «tık» + halqa
            const ids = Object.keys(st.flask.ind), key = ids.join("+") + "|" + (st.flask.analyte || "");
            const name = ids.length && st.flask.V > 0 && st.pHb != null ? C.colorName(st.flask, st.pHb) : null;
            if (key !== indKey || name == null || !st.delivered) { indKey = key; colorRef = name; }
            else if (name !== colorRef && clock - tickAt > 0.35) {
                colorRef = name; tickAt = clock;
                snd.play("tick", {volume: 0.8, pitch: 1.5});
                pulse(C.liquidColor(st.flask, st.pHb).hex, false);
            }
            if (st.end && !end0) {          // son nöqtə qeyd olundu
                snd.play("tick", {volume: 0.9, pitch: 1.3}); snd.play("tick", {volume: 0.8, pitch: 1.95, delay: 0.1});
                pulse(C.liquidColor(st.flask, st.pHb).hex, true);
            }
            end0 = !!st.end;
        },
        reset() { snd.stop(); pulses.length = 0; particles.clear(); colorRef = null; indKey = ""; end0 = false; waste0 = 0; },
        destroy() { snd.stop(); },
    };
}
