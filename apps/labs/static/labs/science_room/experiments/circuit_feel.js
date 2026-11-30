// Elektrik dövrəsi — «hiss» qatı: səslər, qığılcımlar, lampanın isti halosu, közərmə, tüstü.
// Modelə toxunmur: bütün effektlər həll olunmuş kəmiyyətlərdən (I, P) və real hadisələrdən
// (açarın qapanması, məftilin qoşulması, yanma) yaranır.
//   • uğultu — batareyalardan keçən ümumi cərəyanla güclənir, cərəyan kəsiləndə susur;
//   • cərəyan altında qoşulan məftil/açar — təmas nöqtəsində qığılcım + «zap» (I ilə güclənir);
//   • lampa — sapın titrəməsi və şüalar P/P_nom ilə; P > 1,4·P_nom-da ağarıb sayrışır (yanmaya yaxın);
//   • rezistor — səth temperaturunun təxmini T ≈ 25 °C + 55 K/W·P (kiçik rezistorun istilik
//     müqaviməti) yalnız közərmə rəngi və tüstü üçündür; yazıda modelin öz kəmiyyəti P göstərilir.
import {bulbSpec, BULB_BURN} from "./circuit_model.js";

const R_TH = 55;
const armed = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true);

export function createFeel(ctx, S, B) {
    const {stage, kit} = ctx;
    const {fx, draw, fmt} = kit;
    const P = stage.add(fx.createParticles({z: 61}));
    P.max = 500;
    const play = (name, o) => { if (armed()) ctx.sound?.play(name, o); };
    const mid = e => { const [a, b] = B.ends(e); return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, a, b}; };
    const isLit = e => e.type === "bulb" && !e.burnt && (e.P || 0) >= 0.08 * bulbSpec(e.spec).P;
    const lit = new Set(), wisps = [];
    let hum = null, frame = 0, pending = null, first = true, touched = !!ctx.saved, smokeT = 0, sizzleT = 0;

    let lv = 0, lp = 1;
    function setHum(vol, pitch) {
        if (vol < 0.01) { hum?.stop(); hum = null; return; }
        if (!armed()) return;
        if (!hum?.active) { hum = ctx.sound?.loop("hum", {volume: vol, pitch}) ?? null; lv = vol; lp = pitch; return; }
        if (frame % 5 || (Math.abs(vol - lv) < 0.01 && Math.abs(pitch - lp) < 0.01)) return;      // yalnız dəyişəndə
        lv = vol; lp = pitch; hum.set({volume: vol, pitch});
    }
    function spark(x, y, k) {
        P.emit({x, y, count: Math.round(5 + 12 * k), kind: "spark", spread: 6.28, speed: 120 + 200 * k, life: 0.35, size: 2.6, color: "#bfdbfe", drag: 2.5});
        P.emit({x, y, kind: "flash", size: 16 + 30 * k, life: 0.12, color: "rgba(147,197,253,.9)"});
    }

    stage.on("update", dt => {
        frame++;
        if (stage.dragging) touched = true;
        let I = 0, hot = 0;
        for (const e of S.els) {
            const i = Math.abs(e.I || 0);
            if (e.type === "battery") { I += i; hot = Math.max(hot, (i - 3) / 6); }
            else if (e.type === "wire" && !e.burnt) hot = Math.max(hot, (i - 4) / 8);
        }
        setHum(I > 0.02 ? Math.min(0.4, 0.05 + 0.05 * I) : 0, 1 + Math.min(1.5, I * 0.07));
        if (!dt) return;
        smokeT -= dt; sizzleT -= dt;
        if (hot > 0.1 && sizzleT <= 0) { sizzleT = 1.3; play("sizzle", {volume: 0.3 + 0.6 * Math.min(1, hot)}); }
        if (smokeT > 0) return;
        smokeT = 0.14;
        for (const e of S.els) {
            const heat = e.type === "resistor" ? (R_TH * (e.P || 0) - 175) / 500 : e.type === "battery" ? (Math.abs(e.I || 0) - 4) / 6 : 0;
            if (heat <= 0 || Math.random() > 0.3 + heat) continue;
            const c = mid(e);
            P.emit({x: c.x, y: c.y - 12, kind: "smoke", angle: -Math.PI / 2, spread: 0.7, speed: 26, life: 1.5, size: 7, grow: 13, color: "rgba(226,232,240,.3)", jitter: 16, gravity: -14});
        }
        for (let i = wisps.length - 1; i >= 0; i--) {
            const w = wisps[i];
            P.emit({x: w.x, y: w.y, kind: "smoke", angle: -Math.PI / 2, spread: 0.5, speed: 34, life: 1.8, size: 6, grow: 15, color: "rgba(90,90,96,.42)", jitter: 4, wobble: 14, gravity: -18});
            if ((w.t -= 0.14) <= 0) wisps.splice(i, 1);
        }
    });

    // ── işıq və istilik (lövhənin üstündə, cihazların altında) ─────────────────────────
    stage.add({
        z: 12,
        draw(g) {
            const t = stage.time, tags = [];
            g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round";
            for (const e of S.els) {
                if (e.type === "bulb" && !e.burnt) {
                    const k = (e.P || 0) / bulbSpec(e.spec).P;
                    if (k < 0.03) continue;
                    const c = mid(e), over = fx.clamp((k - 1.4) / (BULB_BURN - 1.4), 0, 1);
                    const fl = 1 + 0.035 * Math.sin(t * 23 + e.id) + 0.025 * Math.sin(t * 41 + e.id * 3) + over * 0.28 * Math.sin(t * 70);
                    const kk = Math.min(1.5, k) * fl, r = 26 + 62 * kk, core = fx.mix("#fff1c2", "#e0edff", over);
                    const grad = g.createRadialGradient(c.x, c.y, 2, c.x, c.y, r);
                    grad.addColorStop(0, fx.rgba(core, Math.min(0.62, 0.42 * kk))); grad.addColorStop(0.4, fx.rgba("#ffb347", Math.min(0.3, 0.16 * kk))); grad.addColorStop(1, "rgba(255,170,40,0)");
                    g.fillStyle = grad; g.beginPath(); g.arc(c.x, c.y, r, 0, 6.283); g.fill();
                    g.lineWidth = 2.4; g.strokeStyle = fx.rgba("#ffe9a8", Math.min(0.5, 0.2 * kk));
                    for (let i = 0; i < 8; i++) {
                        const a = i * Math.PI / 4 + t * 0.22 + e.id, r2 = 33 + (12 + 26 * kk) * (0.72 + 0.28 * Math.sin(t * 5 + i * 2.4));
                        g.beginPath(); g.moveTo(c.x + Math.cos(a) * 33, c.y + Math.sin(a) * 33); g.lineTo(c.x + Math.cos(a) * r2, c.y + Math.sin(a) * r2); g.stroke();
                    }
                    if (over > 0) tags.push([`Həddən artıq yük: ${fmt(k, 1)} × nominal`, c.x, c.y - 48, "#dc2626"]);
                } else if (e.type === "resistor" && (e.P || 0) >= 2) {
                    const c = mid(e), T = 25 + R_TH * e.P;
                    if (T >= 480) {
                        const col = fx.heatColor(T, "#a3261c"), a = fx.clamp((T - 430) / 500, 0.15, 0.85);
                        const grad = g.createRadialGradient(c.x, c.y, 4, c.x, c.y, 46);
                        grad.addColorStop(0, fx.rgba(col, a)); grad.addColorStop(0.5, fx.rgba(col, a * 0.4)); grad.addColorStop(1, fx.rgba(col, 0));
                        g.fillStyle = grad; g.beginPath(); g.ellipse(c.x, c.y, 52, 30, Math.atan2(c.b.y - c.a.y, c.b.x - c.a.x), 0, 6.283); g.fill();
                    }
                    tags.push([`Qızır: P = ${fmt(e.P, 1)} W`, c.x, c.y + 40, T >= 480 ? "#dc2626" : "#b45309"]);
                }
            }
            g.restore();
            for (const [text, x, y, bg] of tags) draw.tag(g, text, x, y, {size: 11, bg, color: "#fff", border: "rgba(255,255,255,.2)"});
            if (touched || S.els.some(isLit)) return;
            const sw = S.els.find(e => e.type === "switch" && !e.closed);       // ilk toxunuşa qədər: açarı göstər
            if (!sw) return;
            const c = mid(sw), k = (performance.now() / 1250) % 1;
            g.strokeStyle = `rgba(250,204,21,${0.9 * (1 - k)})`; g.lineWidth = 3;
            g.beginPath(); g.arc(c.x, c.y, 34 + 20 * k, 0, 6.283); g.stroke();
            g.strokeStyle = "rgba(250,204,21,.55)"; g.lineWidth = 1.5; g.beginPath(); g.arc(c.x, c.y, 34, 0, 6.283); g.stroke();
        },
    });

    return {
        added(e) { touched = true; pending = e; play("click", {pitch: e.type === "wire" ? 1.3 : 0.85, volume: 0.9}); },
        toggled(e) { touched = true; if (e.closed) pending = e; play("click", {pitch: e.closed ? 0.75 : 1.15, volume: 1.1}); },
        removed() { play("drop", {volume: 0.6, pitch: 0.8}); },
        rotated() { play("tick", {volume: 0.6}); },
        probed(on) { play("tick", {volume: on ? 0.6 : 0.3, pitch: on ? 1.7 : 1.1}); },
        repaired(n) { if (n) play("clink", {volume: 0.8}); },
        preset(byUser) { pending = null; first = true; wisps.length = 0; if (byUser) play("click", {pitch: 0.9}); },
        /** Hər həlldən sonra: yananlar, cərəyan altında qoşulma, yeni işıqlanan lampalar. */
        solved(burnt) {
            for (const e of burnt) {
                const c = mid(e);
                if (e.type === "bulb") {
                    P.emit({x: c.x, y: c.y, kind: "flash", size: 130, life: 0.26, color: "rgba(255,244,200,.95)"});
                    P.emit({x: c.x, y: c.y, kind: "ring", size: 20, grow: 300, life: 0.35, color: "rgba(255,255,255,.8)"});
                    wisps.push({x: c.x, y: c.y - 10, t: 2.6});
                    play("pop", {volume: 1.3, pitch: 0.7}); play("crack", {volume: 0.7, delay: 0.02});
                } else if (e.type === "wire") {
                    for (const f of [0.2, 0.5, 0.8]) spark(c.a.x + (c.b.x - c.a.x) * f, c.a.y + (c.b.y - c.a.y) * f, 1);
                    P.emit({x: c.x, y: c.y, kind: "flash", size: 150, life: 0.22, color: "rgba(191,219,254,.95)"});
                    wisps.push({x: c.x, y: c.y, t: 1.8});
                    play("zap", {volume: 1.4, pitch: 0.8}); play("bang", {volume: 0.45, pitch: 1.7});
                    stage.shake(8, 0.35);
                } else {
                    wisps.push({x: c.x, y: c.y - 20, t: 1});
                    play("pop", {volume: 0.9, pitch: 1.6}); play("click", {delay: 0.05});
                }
            }
            const e = pending;
            pending = null;
            if (e && S.els.includes(e) && !e.burnt && !burnt.length && Math.abs(e.I || 0) > 0.05) {
                const k = Math.min(1, Math.abs(e.I) / 3), c = mid(e), f = e.type === "switch" ? 0.78 : 1;
                spark(c.a.x + (c.b.x - c.a.x) * f, c.a.y + (c.b.y - c.a.y) * f, k);
                if (e.type !== "switch") spark(c.a.x, c.a.y, k * 0.6);
                play("zap", {volume: 0.25 + 0.6 * k, pitch: 1.5 - 0.4 * k});
            }
            let fresh = false;
            for (const b of S.els) {
                if (b.type !== "bulb") continue;
                const on = isLit(b);
                if (on && !lit.has(b.id)) fresh = true;
                if (on) lit.add(b.id); else lit.delete(b.id);
            }
            if (fresh && !first) play("tick", {volume: 0.5, pitch: 1.9});
            first = false;
        },
        reset() { setHum(0); P.clear(); wisps.length = 0; lit.clear(); pending = null; first = true; touched = false; },
        destroy() { setHum(0); },
    };
}
