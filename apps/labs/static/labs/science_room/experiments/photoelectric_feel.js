// Fotoeffekt — «hiss» qatı. Modelə toxunmur, yalnız onun kəmiyyətlərini səsə və işığa çevirir:
//   • lampanın uğultusu intensivliklə güclənir (tonu foton enerjisi ilə bir qədər qalxır);
//   • anoda çatan hər elektron sayğac kimi «tıq» edir (saniyədə ≤ 12; tonu elektronun kinetik
//     enerjisi ilə qalxır) — tormozlayıcı gərginlik U₀-a çatanda sayğac susur;
//   • katodun işıqlanan üzü şüanın rəngində közərir, qopan elektronun yerində qığılcım yanır;
//   • cərəyan məhz U = −U₀-da sıfırlananda (və ya oradan yarananda) anodda halqa + yazı görünür.
import {ANODE, CATH, FACE_X, KS, TUBE, lampNose, photonEV} from "./photoelectric_model.js";

const armed = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true);

export function createFeel(ctx, st, h) {
    const {stage, kit} = ctx;
    const {fx, draw} = kit;
    const P = stage.add(fx.createParticles({z: 24}));
    P.max = 300;
    const play = (name, o) => { if (armed()) ctx.sound?.play(name, o); };
    const now = () => performance.now() / 1000;
    let hum = null, frame = 0, lastTick = 0, lastDetent = 0, lastStop = 0, stopT = 0, stopU = 0, touched = !!ctx.saved;
    let prev = {I: 0, U: st.U, key: "", ok: false};

    let lv = 0, lp = 1;
    function setHum(vol, pitch) {
        if (vol < 0.01) { hum?.stop(); hum = null; return; }
        if (!armed()) return;
        if (!hum?.active) { hum = ctx.sound?.loop("hum", {volume: vol, pitch}) ?? null; lv = vol; lp = pitch; return; }
        if (frame % 5 || (Math.abs(vol - lv) < 0.01 && Math.abs(pitch - lp) < 0.01)) return;      // yalnız dəyişəndə
        lv = vol; lp = pitch; hum.set({volume: vol, pitch});
    }
    function pulse(g, x, y, r) {
        const k = (now() * 0.8) % 1;
        g.strokeStyle = `rgba(249,115,22,${0.9 * (1 - k)})`; g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, r + 16 * k, 0, 6.283); g.stroke();
    }

    stage.add({
        z: 23,
        draw(g) {
            const hit = h.hit(), nm = h.nm(), col = h.S.beamColor(nm), a = st.pct / 100, t = stage.time;
            g.save(); g.globalCompositeOperation = "lighter";
            if (a > 0) {
                const n = lampNose(st.lamp), fl = 1 + 0.08 * Math.sin(t * 31) + 0.05 * Math.sin(t * 53);     // lampanın titrəməsi
                const lg = g.createRadialGradient(n.x, n.y, 0, n.x, n.y, 30);
                lg.addColorStop(0, fx.rgba(fx.mix(col, "#ffffff", 0.5), 0.5 * a * fl)); lg.addColorStop(1, fx.rgba(col, 0));
                g.fillStyle = lg; g.beginPath(); g.arc(n.x, n.y, 30, 0, 6.283); g.fill();
                if (hit.frac > 0) {                                                                      // katodun közərən üzü
                    const sh = 0.75 + 0.25 * Math.sin(t * 9), y0 = hit.y0 - 6, y1 = hit.y1 + 6;
                    const cg = g.createLinearGradient(FACE_X, 0, FACE_X + 30, 0);
                    cg.addColorStop(0, fx.rgba(fx.mix(col, "#ffffff", 0.35), 0.6 * a * sh)); cg.addColorStop(1, fx.rgba(col, 0));
                    g.fillStyle = cg; g.fillRect(FACE_X, y0, 30, y1 - y0);
                    g.fillStyle = fx.rgba(fx.mix(col, "#ffffff", 0.6), 0.5 * a * sh); g.fillRect(CATH.x - CATH.w / 2, y0 + 6, CATH.w, y1 - y0 - 12);
                }
            }
            if (stopT > 0) {
                const k = 1 - stopT / 1.4, cy = (ANODE.top + ANODE.bot) / 2;
                g.strokeStyle = `rgba(253,186,116,${1 - k})`; g.lineWidth = 4 * (1 - k) + 1;
                g.beginPath(); g.arc(ANODE.x, cy, 14 + 70 * k, 0, 6.283); g.stroke();
                g.fillStyle = `rgba(253,186,116,${0.35 * (1 - k)})`; g.fillRect(ANODE.x - 12, ANODE.top - 6, 24, ANODE.bot - ANODE.top + 12);
            }
            g.restore();
            if (stopT > 0) draw.tag(g, `I = 0 — dayanma gərginliyi: U₀ ≈ ${kit.fmt(Math.abs(stopU), 2)} V`, (TUBE.x1 + TUBE.x2) / 2, TUBE.cy + 50, {size: 12, bg: "#ea580c", color: "#fff"});
            if (touched) return;
            pulse(g, h.S.SUP.kx, h.S.SUP.ky, h.S.SUP.kr + 6);
            pulse(g, st.lamp.x - Math.cos(st.lamp.ang) * 74, st.lamp.y - Math.sin(st.lamp.ang) * 74, 12);
        },
    });

    return {
        /** Elektron katoddan qopdu. */
        spawn(p) { P.emit({x: FACE_X + 2, y: p.y, kind: "flash", size: 9, life: 0.16, color: "rgba(186,230,253,.9)"}); },
        /** Elektron anoda çatdı — «sayğac» çıqqıltısı. */
        hit(p) {
            if (now() - lastTick < 1 / 12) return;
            lastTick = now();
            const ke = (p.vx / KS) ** 2;
            play("tick", {volume: 0.3, pitch: 0.7 + fx.clamp(ke / 4, 0, 1) * 0.9});
        },
        /** Hər kadr: I — ampermetrin göstərişi, ok — emissiya şərtləri ödənir (hf > φ, şüa katoddadır). */
        frame(real, I, ok) {
            frame++;
            if (stage.dragging) touched = true;
            stopT = Math.max(0, stopT - real);
            const nm = h.nm(), a = st.pct / 100;
            setHum(a > 0 ? 0.03 + 0.15 * a : 0, 0.85 + 0.6 * fx.clamp((photonEV(nm) - 1.4) / 5, 0, 1));
            if (Math.floor(prev.U * 2) !== Math.floor(st.U * 2) && now() - lastDetent > 0.06) { lastDetent = now(); play("tick", {volume: 0.3, pitch: st.U < 0 ? 1.1 : 1.5}); }
            const key = `${st.metal}|${nm}|${st.filter}`;
            if (ok && prev.ok && key === prev.key && st.U < 0 && st.U !== prev.U && (I > 0) !== (prev.I > 0) && now() - lastStop > 0.6) {
                lastStop = now(); stopT = 1.4; stopU = I > 0 ? prev.U : st.U;
                play("clink", {volume: 0.7, pitch: 0.8});
            }
            prev = {I, U: st.U, key, ok};
        },
        plate(on) { play(on ? "clink" : "drop", {volume: 0.7, pitch: on ? 1 : 0.8}); },
        filter(on) { play("click", {volume: 0.8, pitch: on ? 1 : 1.3}); },
        reset() { P.clear(); stopT = 0; touched = false; },
        destroy() { setHum(0); },
    };
}
