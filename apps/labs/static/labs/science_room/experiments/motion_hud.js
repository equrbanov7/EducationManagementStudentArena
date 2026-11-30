// Avtomobilin hərəkəti — cihazlar lövhəsi (səhnənin aşağısı): yol xəritəsi, əqrəbli spidometr
// (km/h + m/s), təcilölçən (m/s² və g zolağı, μ·g həddi), yolölçən və saniyəölçən ekranları,
// basılıb-saxlanan qaz və əyləc pedalları (siçan/toxunma; klaviatura: ↑ qaz, ↓ əyləc).
import {G, KMH, vehOf, surfOf, clamp} from "./motion_model.js";
import {DASH_Y} from "./motion_scene.js";

const TAU = Math.PI * 2;
const PEDALS = {
    brake: {x: 1010, w: 92, top: 612, h: 96, color: "#ef4444", label: "ƏYLƏC"},
    gas: {x: 1126, w: 70, top: 604, h: 104, color: "#22c55e", label: "QAZ"},
};

export function createHud(ctx, st, api) {
    const {stage, kit} = ctx;
    const {draw, fx} = kit;
    const fmt = kit.fmt, W = stage.W, H = stage.H;
    let mapMax = 300, pulse = 0, grads = null;

    function dial(g, cx, cy, r) {
        const veh = vehOf(st.veh), max = veh.dial, kmh = Math.abs(st.v) * KMH;
        const step = max > 300 ? 40 : max > 100 ? 20 : 10;
        g.fillStyle = grads.dial; g.beginPath(); g.arc(cx, cy, r + 8, Math.PI, TAU); g.lineTo(cx + r + 8, cy + 10); g.lineTo(cx - r - 8, cy + 10); g.closePath(); g.fill();
        g.strokeStyle = "#3b4756"; g.lineWidth = 2; g.stroke();
        g.strokeStyle = "#ef4444"; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, r - 2, TAU - Math.PI * 0.13, TAU); g.stroke();
        g.font = draw.font(10, 700); g.textAlign = "center"; g.textBaseline = "middle";
        for (let v = 0; v <= max + 1e-6; v += step / 2) {
            const a = Math.PI + (v / max) * Math.PI, major = Math.round(v / (step / 2)) % 2 === 0, c = Math.cos(a), s = Math.sin(a);
            g.strokeStyle = major ? "#e2e8f0" : "#64748b"; g.lineWidth = major ? 2 : 1;
            g.beginPath(); g.moveTo(cx + c * (r - (major ? 10 : 6)), cy + s * (r - (major ? 10 : 6))); g.lineTo(cx + c * (r - 1), cy + s * (r - 1)); g.stroke();
            if (major && (max / step <= 9 || Math.round(v / step) % 2 === 0)) { g.fillStyle = "#cbd5e1"; g.fillText(String(v), cx + c * (r - 19), cy + s * (r - 19) + 1); }
        }
        if (st.targetKmh != null) {                                     // sınağın hədəf sürəti
            const a = Math.PI + clamp(st.targetKmh / max, 0, 1) * Math.PI;
            g.save(); g.translate(cx + Math.cos(a) * (r + 3), cy + Math.sin(a) * (r + 3)); g.rotate(a + Math.PI / 2);
            g.fillStyle = "#22c55e"; g.beginPath(); g.moveTo(0, 5); g.lineTo(-5, -4); g.lineTo(5, -4); g.closePath(); g.fill(); g.restore();
        }
        const a = Math.PI + clamp(kmh / max, 0, 1.02) * Math.PI;
        g.save(); g.translate(cx, cy); g.rotate(a);
        g.fillStyle = "#f97316"; g.beginPath(); g.moveTo(-10, -3); g.lineTo(r - 12, -1); g.lineTo(r - 12, 1); g.lineTo(-10, 3); g.closePath(); g.fill();
        g.restore();
        g.fillStyle = "#0b1016"; g.beginPath(); g.arc(cx, cy, 30, Math.PI, TAU); g.closePath(); g.fill();
        g.strokeStyle = "#3b4756"; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = "#f8fafc"; g.font = draw.font(20, 800); g.textBaseline = "alphabetic"; g.fillText(fmt(kmh, 0), cx, cy - 7);
        g.fillStyle = "#94a3b8"; g.font = draw.font(9, 700); g.fillText("km/h", cx, cy + 4);
        draw.tag(g, `${fmt(Math.abs(st.v), 1)} m/s`, cx, cy - 40, {size: 11, bg: "#0b1016", color: "#67e8f9", border: "#1f2937"});
        if (st.park) { g.fillStyle = "#22c55e"; g.beginPath(); g.arc(cx + r + 2, cy - r + 6, 9, 0, TAU); g.fill(); g.fillStyle = "#052e16"; g.font = draw.font(11, 900); g.textAlign = "center"; g.fillText("P", cx + r + 2, cy - r + 10); }
    }

    function gmeter(g, x, y, w) {
        const a = st.a, lim = surfOf(st.surf).mu * G, half = w / 2, cx = x + half, span = 10.5;
        g.fillStyle = "#94a3b8"; g.font = draw.font(10, 800); g.textAlign = "left"; g.fillText("TƏCİL  a", x, y);
        g.textAlign = "right"; g.fillStyle = a < -0.05 ? "#fca5a5" : a > 0.05 ? "#86efac" : "#e2e8f0"; g.font = draw.font(19, 800);
        g.fillText(`${fmt(a, 2)} m/s²`, x + w, y + 4);
        const by = y + 16;
        g.fillStyle = "#0b1016"; draw.roundRect(g, x, by, w, 18, 6); g.fill(); g.strokeStyle = "#334155"; g.lineWidth = 1; g.stroke();
        const len = clamp(a / span, -1, 1) * half;
        g.fillStyle = a < 0 ? "#ef4444" : "#22c55e";
        if (Math.abs(len) > 0.5) g.fillRect(len < 0 ? cx + len : cx, by + 3, Math.abs(len), 12);
        g.strokeStyle = "#e2e8f0"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, by - 2); g.lineTo(cx, by + 20); g.stroke();
        g.font = draw.font(9, 700); g.textAlign = "center";
        for (const s of [-1, 1]) {                                      // ilişmə həddi ±μ·g
            const lx = cx + s * clamp(lim / span, 0, 1) * half;
            g.strokeStyle = "#fbbf24"; g.setLineDash([3, 2]); g.beginPath(); g.moveTo(lx, by - 1); g.lineTo(lx, by + 19); g.stroke(); g.setLineDash([]);
            g.fillStyle = "#fbbf24"; g.fillText(s < 0 ? "−μg" : "+μg", lx, by + 30);
        }
        g.fillStyle = "#94a3b8"; g.fillText("0", cx, by + 30);
        g.textAlign = "left"; g.fillStyle = "#cbd5e1"; g.font = draw.font(11, 800);
        g.fillText(`${fmt(Math.abs(a) / G, 2)} g`, x, by + 44);
        g.textAlign = "right"; g.fillStyle = "#94a3b8"; g.font = draw.font(10, 700);
        g.fillText(st.F.lock ? "ABS: ilişmə həddi" : st.F.spin ? "təkər boşuna fırlanır" : `μ = ${fmt(surfOf(st.surf).mu, 2)}`, x + w, by + 44);
        if (st.F.lock || st.F.spin) { g.fillStyle = "#fbbf24"; g.beginPath(); g.arc(x + w - g.measureText(st.F.lock ? "ABS: ilişmə həddi" : "təkər boşuna fırlanır").width - 8, by + 40, 3.5, 0, TAU); g.fill(); }
    }

    function minimap(g, x, y, w) {
        const need = Math.max(300, st.x * 1.2 + 40, (st.finish ?? 0) * 1.12, (st.hazardX ?? 0) * 1.15, st.ghost.on ? st.ghost.x * 1.1 : 0);
        mapMax += (need - mapMax) * 0.08;
        const X = m => x + clamp(m / mapMax, 0, 1) * w, step = mapMax > 2400 ? 500 : mapMax > 1100 ? 200 : mapMax > 500 ? 100 : 50;
        g.fillStyle = "#0b1016"; draw.roundRect(g, x - 6, y - 5, w + 12, 16, 8); g.fill();
        g.fillStyle = "#475569"; draw.roundRect(g, x, y, w, 6, 3); g.fill();
        g.fillStyle = vehOf(st.veh).color; draw.roundRect(g, x, y, Math.max(6, X(Math.max(0, st.x)) - x), 6, 3); g.fill();
        g.font = draw.font(9, 700); g.textAlign = "center"; g.fillStyle = "#94a3b8";
        for (let m = 0; m <= mapMax; m += step) { g.fillRect(X(m) - 0.5, y - 2, 1, 10); if (m && X(m) < x + w - 16) g.fillText(`${m}`, X(m), y + 20); }
        g.textAlign = "left"; g.fillText("0 m", x - 4, y + 20);
        if (st.finish != null) { g.fillStyle = "#f8fafc"; g.fillRect(X(st.finish) - 1, y - 7, 2, 16); g.fillStyle = "#ef4444"; g.fillRect(X(st.finish) + 1, y - 7, 8, 6); }
        if (st.hazardX != null) { g.fillStyle = "#ef4444"; g.beginPath(); g.arc(X(st.hazardX), y + 3, 5, 0, TAU); g.fill(); g.fillStyle = "#fff"; g.fillRect(X(st.hazardX) - 0.8, y, 1.6, 4); g.fillRect(X(st.hazardX) - 0.8, y + 5, 1.6, 1.6); }
        if (st.ghost.on) { g.fillStyle = "#a78bfa"; g.beginPath(); g.arc(X(st.ghost.x), y - 1, 4.5, 0, TAU); g.fill(); }
        const cx = X(Math.max(0, st.x));
        g.fillStyle = "#f8fafc"; g.beginPath(); g.moveTo(cx + 7, y + 3); g.lineTo(cx - 5, y - 4); g.lineTo(cx - 5, y + 10); g.closePath(); g.fill();
        g.strokeStyle = vehOf(st.veh).color; g.lineWidth = 2; g.stroke();
    }

    stage.add({
        z: 55,
        draw(g) {
            grads ??= (() => {
                const bg = g.createLinearGradient(0, DASH_Y, 0, H); bg.addColorStop(0, "#2a3340"); bg.addColorStop(0.08, "#1b222c"); bg.addColorStop(1, "#0e1319");
                const dl = g.createLinearGradient(0, 630, 0, 716); dl.addColorStop(0, "#1c2430"); dl.addColorStop(1, "#0b1016");
                return {bg, dial: dl};
            })();
            g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, DASH_Y - 5, W, 5);
            g.fillStyle = grads.bg; g.fillRect(0, DASH_Y, W, H - DASH_Y);
            g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(0, DASH_Y, W, 1.5);
            minimap(g, 222, 610, 690);
            dial(g, 104, 706, 80);
            gmeter(g, 222, 652, 250);
            draw.lcd(g, 506, 650, 118, 30, `${fmt(Math.max(0, st.x), 1)} m`, {title: "Yol s"});
            draw.lcd(g, 648, 650, 110, 30, `${fmt(st.t, 2)} s`, {title: "Vaxt t"});
            draw.lcd(g, 782, 650, 130, 30, st.lcd?.text ?? "—", {title: st.lcd?.title ?? "Son ölçmə", color: "#fde68a", bg: "#1f1a0c"});
            g.fillStyle = "#151b23"; draw.roundRect(g, 940, 590, 276, 150, 16); g.fill();
            g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 1.5; g.stroke();
        },
    });

    function pedal(kind) {
        const P = PEDALS[kind];
        const level = p => clamp(0.2 + ((p.y - P.top) / (P.h * 0.72)) * 0.8, 0.2, 1);
        const set = v => (kind === "gas" ? api.setGas(v, true) : api.setBrake(v, true));
        return stage.add({
            z: 60, x: P.x, y: P.top + P.h + 6, w: P.w + 16, h: P.h + 14, cursor: "pointer",
            onPointerDown(p) {
                api.arm();
                set(level(p));
                return {move(q) { set(level(q)); }, up() { set(0); }};
            },
            draw(g, s, {hovered}) {
                const val = kind === "gas" ? st.gas : st.brk, press = val * 12, x = P.x - P.w / 2, top = P.top + press, h = P.h - press;
                g.fillStyle = "#0b1016"; draw.roundRect(g, x - 5, P.top - 5, P.w + 10, P.h + 10, 12); g.fill();
                if (kind === "gas" && pulse > 0 && val === 0) { g.strokeStyle = `rgba(34,197,94,${0.35 + 0.35 * Math.sin(stage.time * 5)})`; g.lineWidth = 3; draw.roundRect(g, x - 8, P.top - 8, P.w + 16, P.h + 16, 14); g.stroke(); }
                const body = g.createLinearGradient(0, top, 0, top + h);
                body.addColorStop(0, val > 0 ? "#4b5563" : "#6b7280"); body.addColorStop(1, val > 0 ? "#1f2937" : "#374151");
                g.fillStyle = body; draw.roundRect(g, x, top, P.w, h, 9); g.fill();
                g.strokeStyle = hovered || val > 0 ? P.color : "rgba(255,255,255,.25)"; g.lineWidth = hovered || val > 0 ? 2.5 : 1.2; g.stroke();
                g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 3; g.lineCap = "round"; g.beginPath();
                for (let i = 1; i <= 5; i++) { const yy = top + (h * i) / 6.5; g.moveTo(x + 10, yy); g.lineTo(x + P.w - 10, yy); }
                g.stroke();
                g.fillStyle = fx.rgba(P.color, 0.9); draw.roundRect(g, x + 4, top + h - 4 - (h - 8) * val, 5, (h - 8) * val, 2.5); if (val > 0.01) g.fill();
                g.fillStyle = "#f8fafc"; g.font = draw.font(11, 900); g.textAlign = "center";
                g.fillText(P.label, P.x, top + h - 26);
                g.fillStyle = val > 0 ? P.color : "#cbd5e1"; g.font = draw.font(13, 800);
                g.fillText(`${Math.round(val * 100)} %`, P.x, top + h - 10);
            },
        });
    }
    pedal("brake"); pedal("gas");

    // Klaviatura: səhnə fokusda olanda ↑ — qaz, ↓ — əyləc (basıb saxlamaq).
    const keys = {ArrowUp: "gas", ArrowDown: "brake"};
    const onKey = e => {
        const k = keys[e.key];
        if (!k || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        if (e.type === "keydown" && e.repeat) return;
        api.arm();
        (k === "gas" ? api.setGas : api.setBrake)(e.type === "keydown" ? 1 : 0, true);
    };
    stage.canvas.addEventListener("keydown", onKey);
    stage.canvas.addEventListener("keyup", onKey);

    return {
        pulse(on) { pulse = on ? 1 : 0; },
        resetMap() { mapMax = 300; },
        destroy() { stage.canvas.removeEventListener("keydown", onKey); stage.canvas.removeEventListener("keyup", onKey); },
    };
}
