// Kimya · Qaz qabarcıqları — «hiss» qatı: səslər (səthdə partlayan qabarcıqlar — ölçüsünə görə, reaksiyanın
// sürətinə bağlı fışıltı, maddənin kolbaya düşməsi, tıxac, şlanq, şprisin hər 10 mL-i, qaz sınağında «pıq»)
// və diqqət effektləri (reaksiya başlayan kolbanın halqası, coşqun reaksiyada səth sıçrantısı, hidrogen
// sınağında alov kürəsi və zərbə halqası). Yalnız modelin vəziyyətini oxuyur (sürət mL/s, toplanan həcm).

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

/** geo: {FLASK {x, by, w, h}, particles} */
export function createFeel(ctx, lab, geo) {
    const {stage, kit} = ctx, {fx} = kit, st = lab.st, {FLASK, particles} = geo;
    const snd = soundKit(ctx);
    const pulses = [], blasts = [];
    let clock = 0, popAt = -9, blubAt = -9, clickAt = -9, setT0 = st.setT, mark = Math.floor((st.syr.V + st.cyl.V) / 10), spray = 0, surf = FLASK.by;

    stage.add({z: 61, draw(g) {
        for (const p of pulses) {               // reaksiya başladı: kolbanın ətrafında halqalar
            for (let k = 0; k < 2; k++) {
                const u = (p.t - k * 0.25) / 1.0;
                if (u <= 0 || u >= 1) continue;
                const pad = 6 + 30 * fx.ease.outCubic(u);
                g.strokeStyle = fx.rgba(p.color, 0.85 * (1 - u)); g.lineWidth = 1 + 4 * (1 - u);
                g.beginPath(); g.roundRect(FLASK.x - FLASK.w / 2 - pad, FLASK.by - FLASK.h - pad, FLASK.w + pad * 2, FLASK.h + pad * 2, 20 + pad * 0.5); g.stroke();
            }
        }
        for (const b of blasts) {               // hidrogenin «pıq»ı: alov kürəsi + zərbə halqası
            const u = b.t / 0.4, R = 18 + 80 * fx.ease.outCubic(u), a = Math.pow(1 - u, 1.4);
            const gr = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, R);
            gr.addColorStop(0, `rgba(255,250,215,${a})`); gr.addColorStop(0.35, `rgba(255,200,55,${a})`); gr.addColorStop(0.72, `rgba(238,105,20,${a * 0.7})`); gr.addColorStop(1, "rgba(220,80,10,0)");
            g.fillStyle = gr; g.beginPath(); g.arc(b.x, b.y, R, 0, 6.283); g.fill();
            g.strokeStyle = `rgba(70,60,50,${0.5 * a})`; g.lineWidth = 1 + 4 * (1 - u);
            g.beginPath(); g.arc(b.x, b.y, R * 1.3, 0, 6.283); g.stroke();
        }
    }});

    return {
        /** Qabarcıq səthə çatıb partladı: b {r, cyl} — kolbada «pop» (xırda → incə), silindrdə boğuq «blub». */
        pop(b) {
            if (b.cyl) {
                if (clock - blubAt < 0.16) return;
                blubAt = clock;
                snd.play("drop", {volume: 0.3, pitch: 0.55 + fx.rand(-0.06, 0.06)});
            } else {
                if (clock - popAt < fx.rand(0.12, 0.2)) return;
                popAt = clock;
                snd.play("pop", {volume: st.stopper ? 0.1 : 0.22, pitch: fx.clamp(2.9 - b.r * 0.55, 1.1, 2.6) + fx.rand(-0.1, 0.1)});
            }
        },
        acid() { snd.play("pour", {volume: 0.8, pitch: 0.9}); snd.play("pour", {volume: 0.7, pitch: 1.1, delay: 0.38}); },
        /** Bərk maddə kolbaya düşdü → şüşəyə dəyir, mayeyə «şap», reaksiya başlayırsa halqa + fışıltı. */
        solid(s) {
            snd.play("clink", {volume: 0.4, pitch: s.form === "toz" || s.form === "ovuntu" ? 2.2 : 1.4, delay: 0.12});
            snd.play("drop", {volume: 0.7, pitch: 0.6, delay: 0.3});
            pulses.push({t: -0.3, color: s.gas ? "#22d3ee" : "#94a3b8"});
            if (s.gas) snd.play("fizz", {volume: 0.7, delay: 0.34});
        },
        stopper(on) {
            if (on) snd.play("thud", {volume: 0.4, pitch: 2});
            else snd.play(lab.mlps() > 0.02 ? "pop" : "tick", {volume: 0.5, pitch: 0.7});
        },
        hose(where) { snd.play("tick", {volume: 0.5, pitch: where ? 1.2 : 0.8}); },
        click() { snd.play("click", {volume: 0.5}); },
        /** Qaz sınağının nəticəsi: res — "pop" | "out" | "milky" | "none"; at — toplayıcının ağzı. */
        test(res, at) {
            if (res === "pop") {
                blasts.push({x: at.x, y: at.y, t: 0});
                particles.emit({x: at.x, y: at.y, kind: "ring", size: 6, grow: 420, life: 0.45, color: "rgba(255,255,255,.85)"});
                particles.emit({x: at.x, y: at.y, count: 16, kind: "dot", color: "#f59e0b", angle: -Math.PI / 2, spread: 6.283, speed: 260, gravity: 600, drag: 1.6, life: 0.55, size: 2.2});
                particles.emit({x: at.x, y: at.y - 6, count: 6, kind: "smoke", color: "rgba(105,105,112,.35)", angle: -Math.PI / 2, spread: 2, speed: 40, size: 9, grow: 22, life: 1.4, gravity: -30});
                stage.shake(7, 0.3);
                snd.play("pop", {volume: 1, pitch: 1.5}); snd.play("crack", {volume: 0.5, delay: 0.01}); snd.play("bang", {volume: 0.4, pitch: 1.7});
            } else if (res === "out") snd.play("hiss", {volume: 0.35, pitch: 1.5});
            else if (res === "milky") snd.play("fizz", {volume: 0.5, pitch: 0.8});
            else snd.play("tick", {volume: 0.35, pitch: 0.6});
        },
        frame(dt, real, surfaceY) {
            clock += real; surf = surfaceY;
            for (let i = pulses.length - 1; i >= 0; i--) { pulses[i].t += real; if (pulses[i].t > 1.5) pulses.splice(i, 1); }
            for (let i = blasts.length - 1; i >= 0; i--) { blasts[i].t += real; if (blasts[i].t >= 0.4) blasts.splice(i, 1); }
            const mlps = dt > 0 ? lab.mlps() : 0;
            // fışıltı reaksiyanın sürətini izləyir; tıxaclı kolbada boğuq
            snd.drive("fizz", "fizz", fx.clamp(Math.sqrt(mlps) * 0.42, 0, 0.8) * (st.stopper ? 0.55 : 1), 0.9 + Math.min(0.5, mlps * 0.25));
            snd.drive("heat", "hum", dt > 0 && st.setT - st.bathT > 1.5 ? 0.05 : 0, 0.9);
            if (st.setT !== setT0) { setT0 = st.setT; if (clock - clickAt > 0.05) { clickAt = clock; snd.play("click", {volume: 0.22, pitch: 0.8 + st.setT / 80}); } }
            const m = Math.floor((st.syr.V + st.cyl.V) / 10);       // hər 10 mL — ölçü «tık»ı
            if (m > mark) snd.play("tick", {volume: 0.3, pitch: 1.2 + m * 0.06});
            mark = m;
            if (!dt) return;
            // coşqun reaksiya: partlayan qabarcıqlar səthdən damcı sıçradır
            if (mlps > 0.25 && st.flask.V > 0) {
                spray += Math.min(40, mlps * 9) * dt;
                while (spray >= 1) {
                    spray -= 1;
                    particles.emit({x: FLASK.x + fx.rand(-22, 22), y: surf - 1, kind: "drop", color: "rgba(214,236,246,.9)", angle: -Math.PI / 2, spread: 1.3, speed: 60 + Math.min(90, mlps * 30), gravity: 620, life: 0.34, size: 1.4});
                }
            }
        },
        reset() { snd.stop(); pulses.length = 0; blasts.length = 0; mark = 0; },
        destroy() { snd.stop(); },
    };
}
