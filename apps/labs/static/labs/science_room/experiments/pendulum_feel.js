// Rəqqasın periodu — «hiss» qatı: tarazlıqdan hər keçiddə çıqqıltı (tonu sürətlə qalxır, amplituda
// çox kiçiləndə susur), böyük bucaqdan buraxanda vıyıltı, hava müqaviməti varsa sürətin kvadratı ilə
// güclənən külək səsi (müqavimət 0 olanda — sükut), kürənin arxasınca solan «izlər», fotoqapı period
// yazanda halqa. Modelə toxunmur — yalnız θ, ω və L-dən oxuyur.
const armed = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true);

export function createFeel(ctx, st, h) {
    const {stage, kit} = ctx;
    const {fx} = kit;
    const P = stage.add(fx.createParticles({z: 27}));
    const play = (name, o) => { if (armed()) ctx.sound?.play(name, o); };
    const now = () => performance.now() / 1000;
    const speed = () => Math.abs(st.omega) * st.L;
    const ghosts = [];
    let wind = null, frame = 0, lastTick = 0, touched = !!ctx.saved, swung = false;

    let lv = 0, lp = 1;
    function setWind(vol, pitch) {
        if (vol < 0.01) { wind?.stop(); wind = null; return; }
        if (!armed()) return;
        if (!wind?.active) { wind = ctx.sound?.loop("wind", {volume: vol, pitch}) ?? null; lv = vol; lp = pitch; return; }
        if (frame % 3 || (Math.abs(vol - lv) < 0.01 && Math.abs(pitch - lp) < 0.01)) return;      // yalnız dəyişəndə
        lv = vol; lp = pitch; wind.set({volume: vol, pitch});
    }
    function pulse(g, x, y, r, color) {
        const k = (now() * 0.8) % 1;
        g.strokeStyle = `rgba(${color},${0.85 * (1 - k)})`; g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, r + 18 * k, 0, 6.283); g.stroke();
        g.strokeStyle = `rgba(${color},.5)`; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.stroke();
    }

    stage.on("update", dt => {
        frame++;
        const v = st.holding ? 0 : speed();
        setWind(dt > 0 && st.damping > 0 && v > 0.8 ? Math.min(0.45, (v / 5) ** 2 * 0.5) : 0, 0.6 + v / 6);
        if (!dt || st.holding) { if (st.holding) ghosts.length = 0; return; }
        ghosts.push(h.bobPos());
        if (ghosts.length > 7) ghosts.shift();
    });

    // kürənin arxasınca qalan solğun surətlər (sürət böyük olanda görünür) — kürənin altında çəkilir
    stage.add({
        z: 19,
        draw(g) {
            const v = speed(), mi = h.massInfo();
            if (!st.holding && v > 0.7 && ghosts.length > 2) {
                const a = Math.min(1, (v - 0.7) / 2.5);
                for (let i = ghosts.length - 2, n = 0; i >= 0; i -= 2, n++) {
                    g.fillStyle = fx.rgba(mi.color, a * (0.3 - n * 0.09));
                    g.beginPath(); g.arc(ghosts[i].x, ghosts[i].y, mi.r * (1 - n * 0.06), 0, 6.283); g.fill();
                }
            }
        },
    });
    // ilk toxunuşa qədər kürə, ilk rəqsdən sonra fotoqapı «məni tut» deyə döyünür
    stage.add({
        z: 28,
        draw(g) {
            if (!touched) { const b = h.bobPos(); pulse(g, b.x, b.y, h.massInfo().r + 8, "37,99,235"); }
            else if (swung && !st.gate && !stage.dragging) pulse(g, h.gate.x, h.gate.y - 50, 58, "124,58,237");
        },
    });

    return {
        grabbed() { touched = true; play("click", {volume: 0.45, pitch: 0.7}); },
        released(theta0) {
            swung = true;
            const a = Math.min(1, Math.abs(theta0) / 1.4);
            if (a > 0.37) play("whoosh", {volume: 0.3 + 0.7 * a, pitch: 0.75});      // > 30°
            else play("tick", {volume: 0.4, pitch: 0.7});
        },
        /** Tarazlıq vəziyyətindən keçid: v — xətti sürət (m/s). */
        cross(v) {
            if (v < 0.06 || now() - lastTick < 0.08) return;
            lastTick = now();
            play("tick", {volume: fx.clamp(0.22 + v * 0.2, 0.22, 0.9), pitch: 0.8 + Math.min(1, v / 5) * 0.55});
        },
        /** Fotoqapı tam bir period ölçdü. */
        period() {
            const x = h.gate.x, y = h.gate.y - 60;
            P.emit({x, y, kind: "ring", size: 10, grow: 170, life: 0.45, color: "rgba(239,68,68,.85)"});
            P.emit({x, y, kind: "flash", size: 34, life: 0.16, color: "rgba(252,165,165,.9)"});
            play("click", {volume: 0.5, pitch: 1.5, delay: 0.03});
        },
        massChanged() { play("clink", {volume: 0.7, pitch: 0.8}); },
        gatePlaced() { play("click", {volume: 0.9, pitch: 0.9}); },
        reset() { setWind(0); P.clear(); ghosts.length = 0; touched = false; swung = false; },
        destroy() { setWind(0); },
    };
}
