// Toqquşmalar — «Nyuton beşiyi» səhnəsi: 5 polad kürə iplərdə. Kürəni (və ya bir neçəsini) tutub qaldırın,
// buraxın — o biri tərəfdən eyni sayda kürə sıçrayır. Model: collision_model.js → cradleStep.
import * as M from "./collision_model.js";

const CX = 540, PIV = 150, SC = 1000;      // piksel/metr: r = 30 px, L = 340 px
const N = 5;
const CARD = {x: 850, y: 70, w: 326, h: 336};

export function createCradle(ctx, st) {
    const {stage, kit} = ctx, {draw, fx, fmt} = kit;
    const c = M.createCradle(N);
    const R = c.r * SC, L = c.L * SC;
    const ax = i => CX + (i - (N - 1) / 2) * 2 * R;
    const pos = i => ({x: ax(i) + Math.sin(c.th[i]) * L, y: PIV + Math.cos(c.th[i]) * L});
    const rt = {hold: null, auto: null, released: 0, dir: 1, out: null, E0: 0, vIn: 0, countAt: -1, lastSound: 0, peak: 0, idle: 0, active: false, clicks: 0};
    const particles = fx.createParticles({z: 60});
    stage.add(particles);
    const applyMode = () => { c.e = st.cradle.real ? 0.985 : 1; c.damp = st.cradle.real ? 0.05 : 0; };
    applyMode();

    function setGroup(i, ang) {
        const a = Math.abs(ang) < 0.03 ? 0 : fx.clamp(ang, -1.15, 1.15);
        for (let k = 0; k < N; k++) { c.om[k] = 0; c.th[k] = (a < 0 && k <= i) || (a > 0 && k >= i) ? a : 0; }
        rt.released = a < 0 ? i + 1 : a > 0 ? N - i : 0; rt.dir = a < 0 ? 1 : -1;
        return a;
    }
    function release() {
        rt.hold = null; rt.auto = null;
        rt.E0 = M.cradleEnergy(c); rt.out = null; rt.countAt = -1; rt.vIn = 0; rt.clicks = 0;
        ctx.hint(rt.released ? "" : hintText());
        if (rt.released) ctx.announce(`${rt.released} kürə buraxıldı`);
    }
    function lift(n) {
        if (rt.auto) return;
        c.th.fill(0); c.om.fill(0);
        rt.hold = null; rt.auto = {n, a: 0};
        stage.tween(rt.auto, {a: -0.72}, 0.55).then(() => { if (rt.auto) { setGroup(n - 1, rt.auto.a); release(); } });
    }
    function update(dt, real) {
        rt.idle += real;
        if (rt.auto) { setGroup(rt.auto.n - 1, rt.auto.a); return; }
        if (rt.hold || dt <= 0) return;
        let peak = 0, at = -1;
        const vBefore = Math.max(...c.om.map(Math.abs)) * c.L;
        M.cradleStep(c, dt, (i, closing) => { if (closing * c.L > peak) { peak = closing * c.L; at = i; } });
        if (peak > 0.04) {
            if (rt.countAt < 0 && rt.out == null && rt.released) { rt.countAt = c.t + 0.04; rt.vIn = vBefore; }
            if (c.t - rt.lastSound > 0.05) {
                rt.lastSound = c.t; rt.clicks++;
                const vol = fx.clamp(peak / 1.6, 0.08, 1.1);
                ctx.sound?.play("clink", {volume: vol, pitch: 1.5});
                ctx.sound?.play("tick", {volume: vol * 0.8, pitch: 0.7});
                const p = pos(at);
                particles.emit({x: p.x + R, y: p.y, kind: "flash", size: 12 + 16 * vol, life: 0.12, color: "rgba(255,255,255,.9)"});
                if (peak > 0.6) particles.emit({x: p.x + R, y: p.y, count: 5, kind: "spark", spread: 6.28, speed: 120 * vol, life: 0.3, size: 2.2, color: "#fef3c7", gravity: 300, drag: 2});
            }
        }
        if (rt.countAt > 0 && c.t >= rt.countAt) {
            rt.countAt = -1;
            rt.out = c.om.filter(o => o * rt.dir * c.L > 0.5 * rt.vIn).length;
        }
    }

    function ball(g, i, hovered) {
        const p = pos(i);
        g.strokeStyle = "rgba(71,85,105,.9)"; g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(ax(i) - 7, PIV); g.lineTo(p.x, p.y - R + 3); g.lineTo(ax(i) + 7, PIV); g.stroke();
        draw.shadow(g, p.x, 538, R * 2.6, 0.22 * fx.clamp(1 - (490 - p.y) / 260, 0.15, 1));
        const speed = Math.abs(c.om[i]) * c.L;
        if (speed > 0.5) for (let k = 1; k <= 2; k++) {                // hərəkət izi
            const th = c.th[i] - c.om[i] * 0.022 * k;
            g.fillStyle = `rgba(148,163,184,${0.2 / k})`;
            g.beginPath(); g.arc(ax(i) + Math.sin(th) * L, PIV + Math.cos(th) * L, R, 0, 6.283); g.fill();
        }
        const grad = g.createRadialGradient(p.x - R * 0.38, p.y - R * 0.42, 2, p.x, p.y, R);
        grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.25, "#dbe3ec"); grad.addColorStop(0.7, "#7c8a9c"); grad.addColorStop(1, "#3b4758");
        g.fillStyle = grad; g.beginPath(); g.arc(p.x, p.y, R, 0, 6.283); g.fill();
        g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, R - 5, Math.PI * 0.15, Math.PI * 0.6); g.stroke();
        g.fillStyle = "#475569"; g.beginPath(); g.arc(p.x, p.y - R + 2, 3, 0, 6.283); g.fill();
        if (hovered || rt.hold?.i === i) draw.grabHalo(g, p.x, p.y, R + 8, rt.hold?.i === i);
    }
    const balls = Array.from({length: N}, (_, i) => stage.add({
        z: 20 + i, cursor: "grab",
        hit(p) { const b = pos(i); return Math.hypot(p.x - b.x, p.y - b.y) < R + 6; },
        onPointerDown(p) {
            const b = pos(i), dx = p.x - b.x, dy = p.y - b.y;
            rt.auto = null; rt.hold = {i};
            const apply = q => { rt.hold.a = setGroup(i, Math.atan2(q.x - dx - ax(i), Math.max(40, q.y - dy - PIV))); };
            apply(p);
            ctx.hint("Kənara çəkib buraxın. Sola çəkəndə soldakı qonşular da qalxır — 1, 2, 3 kürə sınayın.");
            return {move: apply, up: release};
        },
        draw(g, s, {hovered}) { ball(g, i, hovered); },
    }));

    function background(g) {
        draw.room(g, stage.W, stage.H, {benchY: 560, shelf: false, window: false, tint: "#e9eef6"});
        // çərçivə
        g.fillStyle = "rgba(10,20,30,.22)"; g.beginPath(); g.ellipse(CX, 565, 290, 8, 0, 0, 6.283); g.fill();
        const wood = g.createLinearGradient(0, 536, 0, 560);
        wood.addColorStop(0, "#b98a5e"); wood.addColorStop(1, "#7b5636");
        g.fillStyle = wood; draw.roundRect(g, CX - 270, 536, 540, 24, 6); g.fill();
        g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(CX - 264, 537, 528, 2);
        for (const sx of [-1, 1]) {
            const x = CX + sx * 236, chrome = g.createLinearGradient(x - 7, 0, x + 7, 0);
            chrome.addColorStop(0, "#64748b"); chrome.addColorStop(0.45, "#f1f5f9"); chrome.addColorStop(1, "#64748b");
            g.fillStyle = chrome; draw.roundRect(g, x - 7, PIV - 22, 14, 536 - PIV + 22, 7); g.fill();
        }
        const bar = g.createLinearGradient(0, PIV - 22, 0, PIV);
        bar.addColorStop(0, "#f8fafc"); bar.addColorStop(0.5, "#94a3b8"); bar.addColorStop(1, "#475569");
        g.fillStyle = bar; draw.roundRect(g, CX - 243, PIV - 22, 486, 16, 8); g.fill();
        g.fillStyle = "#1e293b"; for (let i = 0; i < N; i++) { g.fillRect(ax(i) - 9, PIV - 6, 4, 6); g.fillRect(ax(i) + 5, PIV - 6, 4, 6); }
        card(g);
        g.font = draw.font(12.5, 700); g.fillStyle = "rgba(226,232,240,.62)"; g.textAlign = "left";
        g.fillText("Kürəni tutub kənara çəkin və buraxın. Bir neçəsini birdən qaldırmaq üçün içəridəki kürədən tutun.", 40, 640);
        g.fillText(st.cradle.real ? "Real beşik: hər zərbədə bir az enerji itir, hava da əyləyir — rəqslər sönür." : "İdeal beşik: toqquşmalar tam elastikdir (e = 1), sürtünmə yoxdur — rəqs sönmür.", 40, 664);
    }
    function card(g) {
        const r = CARD, n = rt.released, E = M.cradleEnergy(c);
        g.fillStyle = "rgba(15,23,42,.10)"; draw.roundRect(g, r.x + 3, r.y + 5, r.w, r.h, 14); g.fill();
        g.fillStyle = "rgba(255,255,255,.96)"; draw.roundRect(g, r.x, r.y, r.w, r.h, 14); g.fill();
        g.strokeStyle = "rgba(15,23,42,.14)"; g.lineWidth = 1; g.stroke();
        g.textAlign = "left"; g.fillStyle = "#0f172a"; g.font = draw.font(14, 800); g.fillText("Gələn = çıxan", r.x + 16, r.y + 28);
        const row = (y, label, count, color) => {
            g.font = draw.font(12, 700); g.fillStyle = "#475569"; g.fillText(label, r.x + 16, y + 5);
            for (let k = 0; k < N; k++) {
                g.beginPath(); g.arc(r.x + 124 + k * 30, y, 11, 0, 6.283);
                g.fillStyle = count != null && k < count ? color : "#e8edf3"; g.fill();
            }
            g.font = draw.font(15, 900); g.fillStyle = "#0f172a"; g.textAlign = "right"; g.fillText(count == null ? "?" : String(count), r.x + r.w - 16, y + 5); g.textAlign = "left";
        };
        row(r.y + 62, "Qaldırılan", n || null, "#2563eb");
        row(r.y + 98, "Sıçrayan", rt.out, "#16a34a");
        g.font = draw.font(12, 700); g.fillStyle = "#475569"; g.fillText("Mexaniki enerji", r.x + 16, r.y + 138);
        const k = rt.E0 > 1e-9 ? fx.clamp(E / rt.E0, 0, 1) : 0;
        g.fillStyle = "#eef2f7"; draw.roundRect(g, r.x + 16, r.y + 148, r.w - 32, 16, 8); g.fill();
        if (k > 0.01) { g.fillStyle = k > 0.6 ? "#16a34a" : k > 0.3 ? "#d97706" : "#dc2626"; draw.roundRect(g, r.x + 16, r.y + 148, (r.w - 32) * k, 16, 8); g.fill(); }
        g.font = draw.font(11, 800); g.fillStyle = "#0f172a"; g.textAlign = "right";
        g.fillText(rt.E0 > 1e-9 ? `${fmt(k * 100, 0)} %  ·  ${fmt(E * 1000, 1)} mC` : "—", r.x + r.w - 16, r.y + 138); g.textAlign = "left";
        const lines = !n ? ["Kürəni qaldırıb buraxın.", "Neçə kürə gəlirsə, o qədər də çıxır —", "niyə məhz belə?"]
            : n === 1 ? ["Gələn: impuls m·v, enerji ½·m·v².", "Bərabər kütlələr sürətlərini mübadilə", "edir: zərbə zəncirlə ötürülür və", "sonuncu kürə eyni v ilə çıxır."]
            : [`Gələn: impuls ${n}·m·v, enerji ${n}·½·m·v².`, `✓ ${n} kürə v ilə çıxır — ikisi də saxlanır.`, `✗ 1 kürə ${n}·v ilə çıxsaydı: impuls eyni,`, `   enerji isə ${n} dəfə çox olardı.`];
        g.font = draw.font(12.5, 650);
        lines.forEach((t, i) => { g.fillStyle = t.startsWith("✓") ? "#15803d" : t.startsWith("✗") || t.startsWith("   ") ? "#b91c1c" : "#334155"; g.fillText(t, r.x + 16, r.y + 196 + i * 21); });
        g.font = draw.font(11.5, 700); g.fillStyle = "#64748b";
        g.fillText(`Zərbə sürəti: ${rt.vIn > 0 ? fmt(rt.vIn, 2) + " m/s" : "—"}   ·   zərbələr: ${rt.clicks}`, r.x + 16, r.y + r.h - 16);
    }
    function overlay(g) {
        const tip = rt.hold || rt.auto;
        if (tip && rt.released) {
            const i = rt.hold ? rt.hold.i : rt.auto.n - 1, p = pos(i);
            draw.tag(g, `${rt.released} kürə · θ = ${fmt(Math.abs(c.th[i]) * 180 / Math.PI, 0)}°`, p.x, p.y - R - 22, {bg: "#1d4ed8", color: "#fff"});
        } else if (!rt.released && !rt.out) {
            const p = pos(0), k = 0.5 + 0.5 * Math.sin(rt.idle * 3);
            g.strokeStyle = `rgba(37,99,235,${0.25 + 0.5 * k})`; g.lineWidth = 2.5; g.beginPath(); g.arc(p.x, p.y, R + 6 + 5 * k, 0, 6.283); g.stroke();
            draw.arrow(g, p.x - R - 14, p.y - 8, p.x - R - 70, p.y - 48, `rgba(37,99,235,${0.45 + 0.4 * k})`, 3);
        }
    }
    const hintText = () => "Soldakı kürəni tutub kənara çəkin və buraxın.";
    const objects = [particles, ...balls];
    function reset() { c.th.fill(0); c.om.fill(0); Object.assign(rt, {hold: null, auto: null, released: 0, out: null, E0: 0, vIn: 0, countAt: -1, clicks: 0}); applyMode(); particles.clear(); }

    // yan panel (yalnız bu səhnədə görünür)
    const sec = ctx.side.section("Nyuton beşiyi");
    const mode = sec.chips({label: "Model", options: [{value: "ideal", label: "İdeal"}, {value: "real", label: "Real (sönən)"}], value: st.cradle.real ? "real" : "ideal",
        onChange: v => { st.cradle.real = v === "real"; applyMode(); ctx.changed(); }});
    const row = sec.row();
    [1, 2, 3, 4].forEach(n => row.button({label: `${n} kürə`, onClick: () => lift(n)}));
    row.button({label: "Dayandır", onClick: reset});
    sec.note("Kürələrin hamısı eyni kütləlidir. Bərabər kütləli elastik toqquşmada cisimlər sürətlərini mübadilə edir, ona görə zərbə zəncir boyu ötürülür. "
        + "İmpuls və enerji birlikdə yalnız o halda saxlanır ki, gələn qədər kürə eyni sürətlə çıxsın.");
    return {
        background, overlay, update, reset, hintText,
        show(on) { rt.active = on; for (const o of objects) o.hidden = !on; sec.host.hidden = !on; if (!on) reset(); else mode.set(st.cradle.real ? "real" : "ideal"); },
    };
}
