// Fotoeffekt səhnəsinin rəsmləri: vakuum fotoelementi, katod plastinkaları, lampa və şüa,
// filtrlər, gərginlik mənbəyi, mikroampermetr, naqillər, enerji diaqramı, spektr zolağı.
import {ANODE, BEAM_W, BENCH, CATH, L_MAX, L_MIN, TUBE, U_MAX, U_MIN, lampNose} from "./photoelectric_model.js";

export function createScene(kit) {
    const {draw, fx} = kit;
    const f2 = v => kit.fmt(v, 2);
    let spectrumImg = null;

    /** Dalğa uzunluğunun ekran rəngi (UB — bənövşəyi, İQ — tünd qırmızı). */
    function beamColor(nm) {
        if (nm < 380) return "#8b5cf6";
        if (nm > 780) return "#9f1239";
        return fx.wavelengthToHex(nm);
    }

    function metalGrad(g, m, x0, x1) {
        const gr = g.createLinearGradient(x0, 0, x1, 0);
        gr.addColorStop(0, m.edge); gr.addColorStop(0.22, m.color); gr.addColorStop(0.42, "#ffffff");
        gr.addColorStop(0.6, m.color); gr.addColorStop(1, fx.mix(m.edge, "#000000", 0.2));
        return gr;
    }

    /** Plastinka: k = 0 rəfdə (enli, simvollu), k = 1 katod yuvasında (nazik, hündür). */
    function plate(g, m, x, y, k, {hovered, dragging, glow = 0} = {}) {
        const w = fx.lerp(30, CATH.w, k), h = fx.lerp(74, CATH.bot - CATH.top, k);
        if (dragging) { g.shadowColor = "rgba(15,23,42,.35)"; g.shadowBlur = 16; g.shadowOffsetY = 8; }
        g.fillStyle = metalGrad(g, m, x - w / 2, x + w / 2);
        draw.roundRect(g, x - w / 2, y - h, w, h, 3); g.fill();
        g.shadowColor = "transparent";
        g.strokeStyle = fx.rgba(m.edge, 0.9); g.lineWidth = 1.2; g.stroke();
        if (glow > 0) {
            g.save(); g.globalCompositeOperation = "lighter";
            const gr = g.createLinearGradient(x + w / 2, 0, x + w / 2 + 26, 0);
            gr.addColorStop(0, `rgba(125,211,252,${0.5 * glow})`); gr.addColorStop(1, "rgba(125,211,252,0)");
            g.fillStyle = gr; g.fillRect(x + w / 2, y - h, 26, h);
            g.restore();
        }
        if (k < 0.5) {
            g.font = draw.font(15, 800); g.textAlign = "center"; g.fillStyle = fx.mix(m.edge, "#0f172a", 0.55);
            g.globalAlpha = 1 - k * 2; g.fillText(m.id, x, y - h / 2 + 5); g.globalAlpha = 1;
        }
        if (hovered && !dragging) draw.grabHalo(g, x, y - h / 2, Math.max(w, h) / 2 + 8, false);
    }

    function filterGlass(g, f, x, y, {hovered, dragging} = {}) {
        const col = beamColor(f.nm);
        if (dragging) { g.shadowColor = "rgba(15,23,42,.3)"; g.shadowBlur = 14; g.shadowOffsetY = 6; }
        g.fillStyle = "#334155"; draw.roundRect(g, x - 20, y - 52, 40, 52, 5); g.fill();
        g.shadowColor = "transparent";
        const gr = g.createLinearGradient(x - 15, y - 47, x + 15, y - 5);
        gr.addColorStop(0, fx.rgba(fx.mix(col, "#ffffff", 0.45), 0.95)); gr.addColorStop(1, fx.rgba(col, 0.85));
        g.fillStyle = gr; draw.roundRect(g, x - 15, y - 47, 30, 42, 3); g.fill();
        g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x - 10, y - 42); g.lineTo(x - 10, y - 24); g.stroke();
        if (hovered && !dragging) draw.grabHalo(g, x, y - 26, 32, false);
    }

    function attachedFilter(g, f, lamp) {
        const n = lampNose(lamp);
        g.save(); g.translate(n.x + n.c * 4, n.y + n.s * 4); g.rotate(lamp.ang);
        g.fillStyle = "#334155"; draw.roundRect(g, -4, -31, 10, 62, 3); g.fill();
        g.fillStyle = fx.rgba(beamColor(f.nm), 0.9); draw.roundRect(g, -2, -26, 6, 52, 2); g.fill();
        g.restore();
    }

    function lamp(g, l, {nm, pct, hovered, active, filter}) {
        // tavan relsi və daşıyıcı
        g.strokeStyle = "#64748b"; g.lineWidth = 4;
        g.beginPath(); g.moveTo(l.x, 30); g.lineTo(l.x, l.y - 8); g.stroke();
        g.fillStyle = "#334155"; draw.roundRect(g, l.x - 16, 20, 32, 16, 4); g.fill();
        g.save(); g.translate(l.x, l.y); g.rotate(l.ang);
        const body = g.createLinearGradient(0, -26, 0, 26);
        body.addColorStop(0, "#94a3b8"); body.addColorStop(0.35, "#e2e8f0"); body.addColorStop(0.6, "#64748b"); body.addColorStop(1, "#1e293b");
        g.fillStyle = body; draw.roundRect(g, -58, -24, 104, 48, 10); g.fill();
        g.strokeStyle = "rgba(15,23,42,.35)"; g.lineWidth = 1; g.stroke();
        g.strokeStyle = "rgba(15,23,42,.35)"; g.lineWidth = 2;
        for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-50 + i * 7, -20); g.lineTo(-50 + i * 7, 20); g.stroke(); }
        g.fillStyle = "#0f172a"; draw.roundRect(g, 44, -28, 18, 56, 5); g.fill();
        const col = beamColor(nm);
        const lens = g.createRadialGradient(60, 0, 2, 60, 0, 24);
        lens.addColorStop(0, pct > 0 ? fx.mix(col, "#ffffff", 0.6) : "#475569"); lens.addColorStop(1, pct > 0 ? fx.rgba(col, 0.15) : "#1e293b");
        g.fillStyle = lens; g.beginPath(); g.ellipse(60, 0, 5, 21, 0, 0, 6.283); g.fill();
        g.fillStyle = "#f8fafc"; g.font = draw.font(10, 800); g.textAlign = "center";
        if (Math.cos(l.ang) < 0) { g.save(); g.rotate(Math.PI); g.fillText(filter ? "Hg" : "λ", 2, 4); g.restore(); }
        else g.fillText(filter ? "Hg" : "λ", -2, 4);
        // nişan dəstəyi (arxa)
        g.fillStyle = active ? "#2563eb" : "#f97316";
        g.beginPath(); g.arc(-74, 0, 10, 0, 6.283); g.fill();
        g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(-74, 0, 4.5, 0, 6.283); g.stroke();
        g.restore();
        if (hovered || active) draw.grabHalo(g, l.x, l.y, 74, active);
    }

    /** Şüa: parlayan zolaq + hərəkət edən foton dalğacıqları. */
    function beam(g, l, end, {nm, pct, t}) {
        if (pct <= 0) return;
        const n = lampNose(l);
        const len = Math.hypot(end.x - n.x, end.y - n.y);
        const col = beamColor(nm);
        const invisible = nm < 380 || nm > 780;
        const a = 0.25 + 0.75 * pct / 100;
        g.save();
        g.translate(n.x, n.y); g.rotate(l.ang);
        const gr = g.createLinearGradient(0, -BEAM_W, 0, BEAM_W);
        gr.addColorStop(0, fx.rgba(col, 0)); gr.addColorStop(0.5, fx.rgba(col, (invisible ? 0.2 : 0.3) * a)); gr.addColorStop(1, fx.rgba(col, 0));
        g.fillStyle = gr; g.fillRect(0, -BEAM_W, len, BEAM_W * 2);
        const core = g.createLinearGradient(0, -BEAM_W / 2, 0, BEAM_W / 2);
        core.addColorStop(0, fx.rgba(col, 0.12 * a)); core.addColorStop(0.5, fx.rgba(fx.mix(col, "#ffffff", 0.35), (invisible ? 0.3 : 0.5) * a)); core.addColorStop(1, fx.rgba(col, 0.12 * a));
        g.fillStyle = core; g.fillRect(0, -BEAM_W / 2, len, BEAM_W);
        if (invisible) {
            g.setLineDash([10, 8]); g.lineDashOffset = -t * 60;
            g.strokeStyle = fx.rgba(col, 0.85); g.lineWidth = 1.6;
            g.beginPath(); g.moveTo(0, -BEAM_W / 2); g.lineTo(len, -BEAM_W / 2); g.moveTo(0, BEAM_W / 2); g.lineTo(len, BEAM_W / 2); g.stroke();
            g.setLineDash([]);
        }
        // foton paketləri: dalğa uzunluğu vizual miqyasda (qısa λ — sıx dalğa)
        const lw = 5 + nm / 45, count = Math.max(1, Math.round(2 + pct / 18));
        g.strokeStyle = fx.rgba(fx.mix(col, "#ffffff", 0.5), 0.9); g.lineWidth = 1.8;
        for (let i = 0; i < count; i++) {
            const lane = ((i * 7) % 5 - 2) * (BEAM_W / 6);
            const s0 = ((t * 230 + i * (len / count)) % len);
            g.beginPath();
            for (let s = 0; s <= 34; s += 2) {
                const env = Math.sin(Math.PI * s / 34);
                const y = lane + Math.sin((s / lw) * 6.283) * 4 * env;
                if (s0 + s > len) break;
                if (s === 0) g.moveTo(s0 + s, y); else g.lineTo(s0 + s, y);
            }
            g.stroke();
        }
        g.restore();
        if (end.onPlate) {
            g.save(); g.globalCompositeOperation = "lighter";
            const sp = g.createRadialGradient(end.x, end.y, 0, end.x, end.y, 26);
            sp.addColorStop(0, fx.rgba(fx.mix(col, "#ffffff", 0.5), 0.75 * a)); sp.addColorStop(1, fx.rgba(col, 0));
            g.fillStyle = sp; g.beginPath(); g.ellipse(end.x, end.y, 10, 26, 0, 0, 6.283); g.fill();
            g.restore();
        }
    }

    function tubeBack(g, {U}) {
        const {x1, x2, cy, r} = TUBE;
        // dayaqlar
        for (const sx of [520, 708]) {
            draw.shadow(g, sx, BENCH + 4, 120, 0.22);
            g.fillStyle = "#334155"; draw.roundRect(g, sx - 44, BENCH - 12, 88, 14, 5); g.fill();
            const rod = g.createLinearGradient(sx - 6, 0, sx + 6, 0);
            rod.addColorStop(0, "#64748b"); rod.addColorStop(0.5, "#e2e8f0"); rod.addColorStop(1, "#64748b");
            g.fillStyle = rod; g.fillRect(sx - 6, cy + r - 6, 12, BENCH - cy - r);
            g.fillStyle = "#475569"; draw.roundRect(g, sx - 30, cy + r - 12, 60, 14, 6); g.fill();
        }
        g.save();
        capsule(g, x1, x2, cy, r);
        const glass = g.createLinearGradient(0, cy - r, 0, cy + r);
        glass.addColorStop(0, "rgba(214,236,248,.55)"); glass.addColorStop(0.5, "rgba(190,220,236,.22)"); glass.addColorStop(1, "rgba(150,190,212,.5)");
        g.fillStyle = glass; g.fill();
        g.restore();
        // elektrodlara gedən çubuqlar
        g.strokeStyle = "#8b99a8"; g.lineWidth = 3;
        g.beginPath(); g.moveTo(x1 - 8, cy); g.lineTo(CATH.x - 4, cy); g.moveTo(ANODE.x + 4, cy); g.lineTo(x2 + 8, cy); g.stroke();
        // elektrik sahəsi (zəif oxlar): U > 0 → elektronlar anoda itələnir
        if (Math.abs(U) > 0.05) {
            const k = Math.min(1, Math.abs(U) / 5);
            g.strokeStyle = U > 0 ? `rgba(22,163,74,${0.18 + 0.3 * k})` : `rgba(234,88,12,${0.18 + 0.3 * k})`;
            g.lineWidth = 2;
            for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
                const x = 530 + col * 52, y = 296 + row * 34, d = U > 0 ? 1 : -1;
                g.beginPath(); g.moveTo(x - 6 * d, y - 6); g.lineTo(x + 6 * d, y); g.lineTo(x - 6 * d, y + 6); g.stroke();
            }
        }
    }

    function anode(g, {U, flash}) {
        const gr = g.createLinearGradient(ANODE.x - 5, 0, ANODE.x + 5, 0);
        gr.addColorStop(0, "#64748b"); gr.addColorStop(0.5, "#e2e8f0"); gr.addColorStop(1, "#475569");
        g.fillStyle = gr; draw.roundRect(g, ANODE.x - ANODE.w / 2, ANODE.top, ANODE.w, ANODE.bot - ANODE.top, 3); g.fill();
        if (flash > 0) {
            g.save(); g.globalCompositeOperation = "lighter";
            g.fillStyle = `rgba(125,211,252,${0.45 * flash})`; draw.roundRect(g, ANODE.x - 9, ANODE.top - 4, 18, ANODE.bot - ANODE.top + 8, 6); g.fill();
            g.restore();
        }
        const sign = U > 0.004 ? "+" : U < -0.004 ? "−" : "0";
        draw.tag(g, `Anod ${sign}`, ANODE.x, ANODE.top - 16, {size: 11, bg: U > 0.004 ? "#dcfce7" : U < -0.004 ? "#ffedd5" : "rgba(255,255,255,.9)"});
    }

    function tubeFront(g, {metal}) {
        const {x1, x2, cy, r} = TUBE;
        g.save();
        capsule(g, x1, x2, cy, r);
        g.lineWidth = 2.5; g.strokeStyle = "rgba(70,100,120,.75)"; g.stroke();
        g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 5; g.lineCap = "round";
        g.beginPath(); g.moveTo(x1 + 30, cy - r + 12); g.lineTo(x2 - 60, cy - r + 12); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 10;
        g.beginPath(); g.moveTo(x1 + 70, cy + r - 16); g.lineTo(x2 - 90, cy + r - 16); g.stroke();
        // uclarda şüşə-metal keçidi
        for (const ex of [x1 - 6, x2 + 6]) { g.fillStyle = "#475569"; draw.roundRect(g, ex - 8, cy - 9, 16, 18, 4); g.fill(); }
        g.restore();
        draw.tag(g, "Vakuum fotoelement · kvars şüşə", (x1 + x2) / 2, cy + r + 18, {size: 11});
        draw.tag(g, metal ? `Katod: ${metal.id} · φ = ${f2(metal.phi)} eV` : "Katod yuvası boşdur", CATH.x + 18, cy - r - 16,
            {size: 11, bg: metal ? "rgba(255,255,255,.92)" : "#fee2e2"});
    }

    function capsule(g, x1, x2, cy, r) {
        g.beginPath();
        g.moveTo(x1 + r * 0.55, cy - r); g.lineTo(x2 - r * 0.55, cy - r);
        g.ellipse(x2 - r * 0.55, cy, r * 0.55, r, 0, -Math.PI / 2, Math.PI / 2);
        g.lineTo(x1 + r * 0.55, cy + r);
        g.ellipse(x1 + r * 0.55, cy, r * 0.55, r, 0, Math.PI / 2, Math.PI * 1.5);
        g.closePath();
    }

    /** Gərginlik mənbəyi: voltmetr ekranı, fırlanan düymə, A/K klemləri. */
    const SUP = {x: 860, y: 404, w: 300, h: 156, kx: 1094, ky: 470, kr: 34};
    function supply(g, {U, hovered, active}) {
        draw.shadow(g, SUP.x + SUP.w / 2, BENCH + 4, SUP.w + 40, 0.3);
        const body = g.createLinearGradient(0, SUP.y, 0, SUP.y + SUP.h);
        body.addColorStop(0, "#475569"); body.addColorStop(1, "#1e293b");
        g.fillStyle = body; draw.roundRect(g, SUP.x, SUP.y, SUP.w, SUP.h, 12); g.fill();
        g.fillStyle = "rgba(255,255,255,.08)"; draw.roundRect(g, SUP.x + 8, SUP.y + 8, SUP.w - 16, SUP.h - 16, 8); g.fill();
        g.font = draw.font(11, 800); g.fillStyle = "#e2e8f0"; g.textAlign = "left";
        g.fillText("GƏRGİNLİK MƏNBƏYİ  −5…+5 V", SUP.x + 18, SUP.y + 24);
        draw.lcd(g, SUP.x + 24, SUP.y + 38, 160, 40, `${U >= 0 ? "+" : "−"}${kit.fmt(Math.abs(U), 2)} V`, {title: "Voltmetr", color: U < 0 ? "#fdba74" : "#a7f3d0"});
        const mode = U > 0.004 ? ["Sürətləndirici", "#16a34a"] : U < -0.004 ? ["Tormozlayıcı", "#ea580c"] : ["U = 0", "#64748b"];
        draw.tag(g, mode[0], SUP.x + 104, SUP.y + 128, {size: 11, bg: mode[1], color: "#fff", border: "rgba(0,0,0,0)"});
        // klemlər
        [["A", "#dc2626", SUP.x + 214], ["K", "#0f172a", SUP.x + 256]].forEach(([t, c, x]) => {
            g.fillStyle = c; g.beginPath(); g.arc(x, SUP.y + 128, 9, 0, 6.283); g.fill();
            g.fillStyle = "#cbd5e1"; g.beginPath(); g.arc(x, SUP.y + 128, 3.5, 0, 6.283); g.fill();
            g.font = draw.font(10, 800); g.fillStyle = "#e2e8f0"; g.textAlign = "center"; g.fillText(t, x, SUP.y + 148);
        });
        // düymə
        const {kx, ky, kr} = SUP;
        g.strokeStyle = "rgba(226,232,240,.6)"; g.lineWidth = 1.5;
        for (let i = 0; i <= 10; i++) {
            const a = (-135 + i * 27) * Math.PI / 180 - Math.PI / 2;
            const r1 = i % 5 === 0 ? kr + 4 : kr + 7;
            g.beginPath(); g.moveTo(kx + Math.cos(a) * r1, ky + Math.sin(a) * r1); g.lineTo(kx + Math.cos(a) * (kr + 11), ky + Math.sin(a) * (kr + 11)); g.stroke();
        }
        g.font = draw.font(9, 700); g.fillStyle = "#cbd5e1"; g.textAlign = "center";
        g.fillText("−5", kx - kr - 6, ky + kr + 10); g.fillText("+5", kx + kr + 6, ky + kr + 10); g.fillText("0", kx, ky - kr - 14);
        const kn = g.createRadialGradient(kx - 10, ky - 12, 4, kx, ky, kr);
        kn.addColorStop(0, "#f1f5f9"); kn.addColorStop(0.6, "#94a3b8"); kn.addColorStop(1, "#334155");
        g.fillStyle = kn; g.beginPath(); g.arc(kx, ky, kr, 0, 6.283); g.fill();
        const ang = knobAngle(U);
        g.strokeStyle = "#0f172a"; g.lineWidth = 4; g.lineCap = "round";
        g.beginPath(); g.moveTo(kx + Math.cos(ang) * 8, ky + Math.sin(ang) * 8); g.lineTo(kx + Math.cos(ang) * (kr - 6), ky + Math.sin(ang) * (kr - 6)); g.stroke();
        if (hovered || active) draw.grabHalo(g, kx, ky, kr + 16, active);
    }
    const knobAngle = U => ((-135 + (U - U_MIN) / (U_MAX - U_MIN) * 270) * Math.PI) / 180 - Math.PI / 2;

    /** Mikroampermetr (əqrəbli + rəqəmsal). */
    const AM = {x: 110, y: 418, w: 230, h: 142, cx: 225, cy: 512, r: 60};
    function ammeter(g, {I, needle}) {
        draw.shadow(g, AM.x + AM.w / 2, BENCH + 4, AM.w + 30, 0.28);
        const body = g.createLinearGradient(0, AM.y, 0, AM.y + AM.h);
        body.addColorStop(0, "#f8fafc"); body.addColorStop(1, "#cbd5e1");
        g.fillStyle = body; draw.roundRect(g, AM.x, AM.y, AM.w, AM.h, 12); g.fill();
        g.strokeStyle = "rgba(15,23,42,.25)"; g.lineWidth = 1.5; g.stroke();
        g.font = draw.font(11, 800); g.fillStyle = "#334155"; g.textAlign = "center";
        g.fillText("MİKROAMPERMETR  µA", AM.cx, AM.y + 20);
        const a0 = Math.PI * 1.15, a1 = Math.PI * 1.85;
        g.strokeStyle = "#334155"; g.lineWidth = 1.5;
        g.beginPath(); g.arc(AM.cx, AM.cy, AM.r, a0, a1); g.stroke();
        g.font = draw.font(9, 700); g.fillStyle = "#475569";
        for (let i = 0; i <= 10; i++) {
            const a = a0 + (a1 - a0) * i / 10, r1 = i % 5 === 0 ? AM.r - 9 : AM.r - 5;
            g.beginPath(); g.moveTo(AM.cx + Math.cos(a) * r1, AM.cy + Math.sin(a) * r1); g.lineTo(AM.cx + Math.cos(a) * AM.r, AM.cy + Math.sin(a) * AM.r); g.stroke();
            if (i % 5 === 0) g.fillText(String(i), AM.cx + Math.cos(a) * (AM.r - 18), AM.cy + Math.sin(a) * (AM.r - 18) + 3);
        }
        const a = a0 + (a1 - a0) * fx.clamp(needle / 10, 0, 1.03);
        g.strokeStyle = "#dc2626"; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(AM.cx, AM.cy); g.lineTo(AM.cx + Math.cos(a) * (AM.r - 4), AM.cy + Math.sin(a) * (AM.r - 4)); g.stroke();
        g.fillStyle = "#0f172a"; g.beginPath(); g.arc(AM.cx, AM.cy, 4, 0, 6.283); g.fill();
        draw.lcd(g, AM.cx - 62, AM.cy + 8, 124, 26, `${kit.fmt(I, 3)} µA`, {color: I > 0 ? "#a7f3d0" : "#64748b"});
        for (const tx of [AM.x + 30, AM.x + AM.w - 30]) { g.fillStyle = "#0f172a"; g.beginPath(); g.arc(tx, AM.y, 7, 0, 6.283); g.fill(); }
    }

    /** Naqillər; cərəyan axarkən üzərində hərəkət edən nöqtələr. */
    function wires(g, {I, t}) {
        const paths = [
            ["#0f172a", g2 => { g2.moveTo(TUBE.x1 - 12, TUBE.cy); g2.bezierCurveTo(392, 400, 330, 386, AM.x + AM.w - 30, AM.y); }],
            ["#0f172a", g2 => { g2.moveTo(AM.x + 30, AM.y); g2.bezierCurveTo(70, 400, 60, 606, 200, 606); g2.lineTo(1080, 606); g2.bezierCurveTo(1120, 606, SUP.x + 256, 580, SUP.x + 256, SUP.y + 128); }],
            ["#dc2626", g2 => { g2.moveTo(TUBE.x2 + 12, TUBE.cy); g2.bezierCurveTo(860, 330, SUP.x + 214, 470, SUP.x + 214, SUP.y + 128); }],
        ];
        g.save(); g.lineCap = "round";
        for (const [c, p] of paths) {
            g.beginPath(); p(g); g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 6; g.stroke();
            g.beginPath(); p(g); g.strokeStyle = c; g.lineWidth = 3.5; g.stroke();
            if (I > 0.0005) {
                g.beginPath(); p(g);
                g.setLineDash([2, 16]); g.lineDashOffset = -t * (20 + 14 * Math.min(10, I));
                g.strokeStyle = "rgba(250,204,21,.95)"; g.lineWidth = 3; g.stroke(); g.setLineDash([]);
            }
        }
        g.restore();
    }

    /** Enerji diaqramı: Fermi səviyyəsi, çıxış işi, foton enerjisi, Ek,max və tormozlayıcı sədd. */
    function energyBoard(g, {phi, E, U}) {
        const x = 34, y = 198, w = 318, h = 196;
        g.fillStyle = "rgba(255,255,255,.93)"; draw.roundRect(g, x, y, w, h, 12); g.fill();
        g.strokeStyle = "rgba(15,23,42,.12)"; g.lineWidth = 1; g.stroke();
        g.font = draw.font(12, 800); g.fillStyle = "#0f172a"; g.textAlign = "left";
        g.fillText("Enerji diaqramı", x + 12, y + 18);
        if (phi == null) { g.font = draw.font(12, 600); g.fillStyle = "#64748b"; g.fillText("Katoda plastinka qoyun.", x + 12, y + 44); return; }
        const yF = y + h - 26, top = y + 62;
        const s = (yF - top) / Math.max(3.5, E + 0.3, phi + Math.max(0, -U) + 0.5);
        const yVac = yF - phi * s;
        const ok = E > phi;
        g.font = draw.font(11, 800); g.textAlign = "right";
        g.fillStyle = "#6d28d9"; g.fillText(`hf = ${f2(E)} eV`, x + w - 12, y + 18);
        g.fillStyle = ok ? "#15803d" : "#b91c1c"; g.fillText(ok ? `Ek,max = ${f2(E - phi)} eV` : "hf < φ — elektron çıxa bilmir", x + w - 12, y + 33);
        if (U < -0.004) { g.fillStyle = "#c2410c"; g.fillText(`tormozlayıcı sədd e|U| = ${f2(-U)} eV`, x + w - 12, y + 48); }
        g.textAlign = "left";
        const metalG = g.createLinearGradient(0, yF, 0, y + h - 8);
        metalG.addColorStop(0, "#94a3b8"); metalG.addColorStop(1, "#e2e8f0");
        g.fillStyle = metalG; g.fillRect(x + 14, yF, 96, y + h - 10 - yF);
        g.strokeStyle = "#334155"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 14, yF); g.lineTo(x + 110, yF); g.stroke();
        g.font = draw.font(10, 700); g.fillStyle = "#1e293b"; g.fillText("metal · E_F", x + 20, y + h - 13);
        g.setLineDash([5, 4]); g.strokeStyle = "#0f172a"; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(x + 14, yVac); g.lineTo(x + w - 14, yVac); g.stroke(); g.setLineDash([]);
        g.fillStyle = "#0f172a"; g.fillText("vakuum səviyyəsi", x + 16, yVac - 5);
        g.strokeStyle = "#64748b"; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x + 126, yF); g.lineTo(x + 126, yVac);
        g.moveTo(x + 121, yF); g.lineTo(x + 131, yF); g.moveTo(x + 121, yVac); g.lineTo(x + 131, yVac); g.stroke();
        g.fillStyle = "#475569"; g.fillText(`φ = ${f2(phi)} eV`, x + 60, (yF + yVac) / 2 + 4);
        const ax = x + 178, yTop = yF - E * s;
        if (ok) { g.fillStyle = "rgba(22,163,74,.18)"; g.fillRect(ax - 12, yTop, 24, yVac - yTop); }
        draw.arrow(g, ax, yF, ax, Math.max(top - 6, yTop), ok ? "#7c3aed" : "#94a3b8", 3);
        g.font = draw.font(10, 700); g.fillStyle = "#6d28d9"; g.fillText("hf", ax + 8, (yF + Math.max(top, yTop)) / 2 + 12);
        if (U < -0.004) {
            const yb = yVac - (-U) * s, bx = x + w - 60;
            g.fillStyle = "rgba(234,88,12,.14)"; g.fillRect(bx, yb, 46, yVac - yb);
            g.strokeStyle = "#ea580c"; g.lineWidth = 2;
            g.beginPath(); g.moveTo(bx, yVac); g.lineTo(bx, yb); g.lineTo(bx + 46, yb); g.stroke();
            g.font = draw.font(10, 700); g.fillStyle = "#c2410c"; g.fillText("e|U|", bx + 10, Math.max(yb + 12, yVac - 4));
        }
    }

    /** Spektr zolağı (klik/sürüşdürmə ilə λ seçimi). */
    const SPEC = {x: 880, y: 236, w: 280, h: 26};
    const specX = nm => SPEC.x + (nm - L_MIN) / (L_MAX - L_MIN) * SPEC.w;
    function spectrum(g, {nm, lam0, locked}) {
        if (!spectrumImg) {
            spectrumImg = document.createElement("canvas");
            spectrumImg.width = 300; spectrumImg.height = 1;
            const sg = spectrumImg.getContext("2d");
            for (let i = 0; i < 300; i++) {
                const l = L_MIN + (i / 299) * (L_MAX - L_MIN);
                sg.fillStyle = l < 380 ? fx.mix("#312e81", "#7c3aed", (l - 100) / 280) : l > 780 ? fx.mix("#7f1d1d", "#1f0a0a", (l - 780) / 70) : fx.wavelengthToHex(l);
                sg.fillRect(i, 0, 1, 1);
            }
        }
        g.fillStyle = "rgba(255,255,255,.93)"; draw.roundRect(g, SPEC.x - 14, SPEC.y - 40, SPEC.w + 28, SPEC.h + 82, 12); g.fill();
        g.strokeStyle = "rgba(15,23,42,.12)"; g.lineWidth = 1; g.stroke();
        g.font = draw.font(12, 800); g.fillStyle = "#0f172a"; g.textAlign = "left";
        g.fillText(locked ? "Spektr · filtr xətti" : "Spektr · λ seçmək üçün çəkin", SPEC.x, SPEC.y - 20);
        g.imageSmoothingEnabled = true;
        g.drawImage(spectrumImg, SPEC.x, SPEC.y, SPEC.w, SPEC.h);
        g.strokeStyle = "rgba(15,23,42,.3)"; g.strokeRect(SPEC.x, SPEC.y, SPEC.w, SPEC.h);
        g.font = draw.font(9, 700); g.fillStyle = "#64748b"; g.textAlign = "center";
        [[200, "UB"], [580, "görünən"], [815, "İQ"]].forEach(([l, t]) => g.fillText(t, specX(l), SPEC.y + SPEC.h + 12));
        if (lam0 != null) {
            const lx = specX(fx.clamp(lam0, L_MIN, L_MAX));
            g.fillStyle = "rgba(22,163,74,.22)"; g.fillRect(SPEC.x, SPEC.y + SPEC.h + 16, lx - SPEC.x, 6);
            g.setLineDash([3, 3]); g.strokeStyle = "#15803d"; g.lineWidth = 2;
            g.beginPath(); g.moveTo(lx, SPEC.y - 4); g.lineTo(lx, SPEC.y + SPEC.h + 22); g.stroke(); g.setLineDash([]);
            g.fillStyle = "#15803d"; g.textAlign = lx > SPEC.x + SPEC.w - 60 ? "right" : "left";
            g.fillText(`λ₀ = ${Math.round(lam0)} nm`, lx + (g.textAlign === "right" ? -4 : 4), SPEC.y + SPEC.h + 34);
        }
        const mx = specX(nm);
        g.fillStyle = locked ? "#475569" : "#0f172a";
        g.beginPath(); g.moveTo(mx, SPEC.y - 2); g.lineTo(mx - 7, SPEC.y - 12); g.lineTo(mx + 7, SPEC.y - 12); g.closePath(); g.fill();
        g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(mx, SPEC.y); g.lineTo(mx, SPEC.y + SPEC.h); g.stroke();
        g.strokeStyle = "#0f172a"; g.lineWidth = 1; g.stroke();
    }

    return {beamColor, plate, filterGlass, attachedFilter, lamp, beam, tubeBack, anode, tubeFront, supply, ammeter, wires,
        energyBoard, spectrum, SUP, AM, SPEC, specX};
}
