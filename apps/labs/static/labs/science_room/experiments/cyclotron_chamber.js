// Stansiya 1 — duman kamerası: zərrəcik topu, bircins B, üfüqi lövhələr arasında E,
// kondensasiya izləri (damcılar), topun ağzından başlayan ölçü lenti.
import {PARTICLES, launch, push, radius, selectorDrift, speed, trueQm} from "./cyclotron_model.js";

export const CH = {X0: 214, S: 1290, CY: 372, W: 0.6, H: 0.42};
const X = x => CH.X0 + x * CH.S, Y = y => CH.CY - y * CH.S;
const PX = {x: CH.X0, y: CH.CY - CH.H / 2 * CH.S, w: CH.W * CH.S, h: CH.H * CH.S};
const N = 3600, LIFE = 3.4;

export function createChamber({kit, sound, onStraight}) {
    const {draw, fx} = kit;
    const dx = new Float32Array(N), dy = new Float32Array(N), da = new Float32Array(N).fill(99), dr = new Float32Array(N), dc = new Array(N).fill("#fff");
    let head = 0, list = [], acc = 0.8, bg = null, mist = null, hit = null, straight = 0;
    const field = st => (PARTICLES[st.p].weak ? st.Bw : st.Bs) * 1e-3;
    /** Real saniyə / ekran saniyəsi: zərrəcik ekranda ~420 px/s görünür. */
    const slow = st => 420 / CH.S / speed(st.U * Math.abs(PARTICLES[st.p].q) * 1e-6, PARTICLES[st.p].m);

    function clear() { list = []; hit = null; straight = 0; acc = 0.9; }
    function drop(x, y, r, c) { dx[head] = x; dy[head] = y; da[head] = 0; dr[head] = r; dc[head] = c; head = (head + 1) % N; }

    function update(dt, st) {
        if (!dt) return;
        for (let i = 0; i < N; i++) if (da[i] < LIFE) da[i] += dt;
        if (hit) hit.t += dt;
        const p = PARTICLES[st.p], B = field(st), E = st.E * 1e3, qm = Math.sign(p.q) * trueQm(p), k = slow(st);
        acc += dt * 2.6;
        while (acc >= 1) {
            acc -= 1;
            const T = st.U * Math.abs(p.q) * 1e-6 * (1 + (Math.random() - 0.5) * 0.004);
            list.push({s: launch(T, p.m, (st.ang + (Math.random() - 0.5) * 0.5) * Math.PI / 180), age: 0, d: 0, key: st.p});
            if (list.length > 14) list.shift();
        }
        const weight = {e: 0.55, p: 1, d: 1, a: 1.7, ne: 1.5}[st.p];
        for (let i = list.length - 1; i >= 0; i--) {
            const o = list[i], s = o.s; o.age += dt;
            const steps = 8;
            for (let j = 0; j < steps; j++) {
                const x0 = s.x, y0 = s.y;
                push(s, qm, -E, B, dt * k / steps);
                o.d += Math.hypot(s.x - x0, s.y - y0) * CH.S * weight;
                while (o.d > 2.2) { o.d -= 2.2; const g = 1.1 + weight * 0.9; drop(X(s.x) + (Math.random() - 0.5) * 3 * g, Y(s.y) + (Math.random() - 0.5) * 3 * g, 0.7 + Math.random() * 0.9 * weight, p.color); }
            }
            const outX = s.x < 0 || s.x > CH.W, outY = Math.abs(s.y) > CH.H / 2;
            if (outX || outY || o.age > 6) {
                list.splice(i, 1);
                if (s.x < 0) { hit = {y: s.y, t: 0}; sound?.play("tick", {volume: 0.25, pitch: 1.5}); }
                if (s.x > CH.W && Math.abs(s.y) < 0.004 && st.ang === 0) onStraight?.(selectorDrift(p, st.U, B, 0));
            }
        }
    }

    function background(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H;
            const b = bg.getContext("2d"), wall = b.createLinearGradient(0, 0, 0, H);
            wall.addColorStop(0, "#26333e"); wall.addColorStop(1, "#141c23"); b.fillStyle = wall; b.fillRect(0, 0, W, H);
            // maqnit qütbləri: sarğaclı çərçivə
            const cop = b.createLinearGradient(0, PX.y - 26, 0, PX.y + PX.h + 26);
            cop.addColorStop(0, "#d99a62"); cop.addColorStop(0.12, "#8a5228"); cop.addColorStop(0.88, "#a4683a"); cop.addColorStop(1, "#5b3114");
            b.fillStyle = "rgba(0,0,0,.45)"; draw.roundRect(b, PX.x - 20, PX.y - 16, PX.w + 52, PX.h + 48, 30); b.fill();
            b.fillStyle = cop; draw.roundRect(b, PX.x - 26, PX.y - 26, PX.w + 52, PX.h + 52, 30); b.fill();
            b.strokeStyle = "rgba(40,18,4,.42)"; b.lineWidth = 1.4;
            for (let i = 1; i < 7; i++) { draw.roundRect(b, PX.x - 26 + i * 2.6, PX.y - 26 + i * 2.6, PX.w + 52 - i * 5.2, PX.h + 52 - i * 5.2, 28 - i * 2); b.stroke(); }
            b.fillStyle = "#0b1116"; draw.roundRect(b, PX.x - 5, PX.y - 5, PX.w + 10, PX.h + 10, 10); b.fill();
            const v = b.createRadialGradient(PX.x + PX.w / 2, PX.y + PX.h / 2, 40, PX.x + PX.w / 2, PX.y + PX.h / 2, 470);
            v.addColorStop(0, "#0f1f28"); v.addColorStop(1, "#050a0e"); b.fillStyle = v; b.fillRect(PX.x, PX.y, PX.w, PX.h);
            b.strokeStyle = "rgba(148,190,210,.10)"; b.lineWidth = 1;
            for (let i = 0; i <= 12; i++) { const x = X(i * 0.05); b.beginPath(); b.moveTo(x, PX.y); b.lineTo(x, PX.y + PX.h); b.stroke(); }
            for (let i = -4; i <= 4; i++) { const y = Y(i * 0.05); b.beginPath(); b.moveTo(PX.x, y); b.lineTo(PX.x + PX.w, y); b.stroke(); }
            b.font = draw.font(13, 600); b.fillStyle = "rgba(186,210,224,.75)"; b.textAlign = "center";
            for (let i = 1; i <= 5; i++) b.fillText(`${i * 10} sm`, X(i * 0.1), PX.y + PX.h - 24);
            mist = document.createElement("canvas"); mist.width = 520; mist.height = 180;
            const m = mist.getContext("2d");
            for (let i = 0; i < 26; i++) {
                const x = 60 + (i * 97) % 400, y = 45 + (i * 53) % 90, r = 30 + (i * 31) % 40, gr = m.createRadialGradient(x, y, 0, x, y, r);
                gr.addColorStop(0, "rgba(190,225,240,.05)"); gr.addColorStop(1, "rgba(190,225,240,0)"); m.fillStyle = gr; m.fillRect(x - r, y - r, 2 * r, 2 * r);
            }
        }
        g.drawImage(bg, 0, 0, W, H);
    }

    function render(g, st, t) {
        const p = PARTICLES[st.p], B = field(st), Bmax = p.weak ? 3 : 300, k = Math.abs(B * 1e3) / Bmax;
        g.save(); g.beginPath(); g.rect(PX.x, PX.y, PX.w, PX.h); g.clip();
        for (let i = 0; i < 3; i++) g.drawImage(mist, PX.x - 260 + ((t * (9 + i * 4) + i * 420) % (PX.w + 420)), PX.y + 40 + i * 150 + Math.sin(t * 0.3 + i) * 16);
        if (k > 0.004) {
            g.strokeStyle = g.fillStyle = `rgba(251,191,36,${0.16 + 0.42 * k})`; g.lineWidth = 1.5;
            for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) {
                const x = PX.x + 48 + i * 85, y = PX.y + 52 + j * 88;
                g.beginPath(); g.arc(x, y, 7, 0, 6.283); g.stroke();
                if (B > 0) { g.beginPath(); g.moveTo(x - 4.5, y - 4.5); g.lineTo(x + 4.5, y + 4.5); g.moveTo(x + 4.5, y - 4.5); g.lineTo(x - 4.5, y + 4.5); g.stroke(); } else { g.beginPath(); g.arc(x, y, 2.3, 0, 6.283); g.fill(); }
            }
        }
        // damcılar (iz)
        for (let i = 0; i < N; i++) {
            const a = da[i]; if (a >= LIFE) continue;
            const f = a < 0.25 ? 0.5 + a * 2 : 1 - (a - 0.25) / (LIFE - 0.25), r = dr[i] * (1 + a * 0.5);
            g.globalAlpha = f * 0.8; g.fillStyle = dc[i]; g.fillRect(dx[i] - r, dy[i] - r + a * 1.6, 2 * r, 2 * r);
        }
        g.globalAlpha = 1;
        for (const o of list) {
            const x = X(o.s.x), y = Y(o.s.y), gr = g.createRadialGradient(x, y, 0, x, y, 11);
            gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.35, fx.rgba(p.color, 0.8)); gr.addColorStop(1, fx.rgba(p.color, 0)); g.fillStyle = gr; g.beginPath(); g.arc(x, y, 11, 0, 6.283); g.fill();
        }
        if (hit && hit.t < 0.9 && Math.abs(hit.y) < CH.H / 2) {
            g.fillStyle = `rgba(255,255,255,${0.75 * (1 - hit.t / 0.9)})`; g.beginPath(); g.ellipse(PX.x, Y(hit.y), 9 + hit.t * 10, 5 + hit.t * 14, 0, 0, 6.283); g.fill();
        }
        g.restore();
        // elektrik lövhələri
        const on = Math.abs(st.E) > 0.01;
        for (const top of [true, false]) {
            const y = top ? PX.y + 4 : PX.y + PX.h - 14, plus = (st.E > 0) === top;
            const gr = g.createLinearGradient(0, y, 0, y + 10); gr.addColorStop(0, "#e2e8f0"); gr.addColorStop(1, "#64748b");
            g.fillStyle = on ? (plus ? "#ef4444" : "#3b82f6") : gr; draw.roundRect(g, PX.x + 26, y, PX.w - 52, 10, 3); g.fill();
            if (on) { g.font = draw.font(16, 800); g.textAlign = "center"; g.fillStyle = plus ? "#fecaca" : "#bfdbfe"; for (let i = 0; i < 6; i++) g.fillText(plus ? "+" : "−", PX.x + 90 + i * 120, top ? y + 28 : y - 8); }
        }
        if (on) {
            const s = Math.sign(st.E), a = 0.2 + 0.5 * Math.min(1, Math.abs(st.E) / 50); g.strokeStyle = `rgba(248,250,252,${a * 0.5})`; g.lineWidth = 1.4;
            for (let i = 0; i < 8; i++) { const x = PX.x + 90 + i * 85, y = CH.CY + 24 * s; g.beginPath(); g.moveTo(x, CH.CY - 60 * s - 90 * s); g.lineTo(x, y + 126 * s); g.moveTo(x - 5, y + 116 * s); g.lineTo(x, y + 126 * s); g.lineTo(x + 5, y + 116 * s); g.stroke(); }
        }
    }

    function gun(g, st, {hovered, active}) {
        const p = PARTICLES[st.p];
        g.save(); g.translate(PX.x - 4, CH.CY); g.rotate(-st.ang * Math.PI / 180);
        g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, -166, -26, 162, 66, 10); g.fill();
        const b = g.createLinearGradient(0, -34, 0, 34); b.addColorStop(0, "#94a3b1"); b.addColorStop(0.25, "#e7edf2"); b.addColorStop(0.55, "#8392a0"); b.addColorStop(1, "#2c3742");
        g.fillStyle = b; draw.roundRect(g, -172, -33, 128, 66, 12); g.fill();
        g.fillStyle = "#334250"; g.beginPath(); g.moveTo(-46, -22); g.lineTo(-6, -10); g.lineTo(-6, 10); g.lineTo(-46, 22); g.closePath(); g.fill();
        for (let i = 0; i < 3; i++) { g.fillStyle = "#c08a52"; g.fillRect(-56 + i * 13, -28 + i * 4, 6, 56 - i * 8); }
        g.fillStyle = "#101820"; draw.roundRect(g, -158, -20, 88, 40, 6); g.fill();
        g.fillStyle = p.color; g.font = draw.font(19, 800); g.textAlign = "center"; g.fillText(p.short, -114, 7);
        g.fillStyle = hovered || active ? "#fbbf24" : "#f59e0b"; g.beginPath(); g.arc(-178, 0, 10, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(-178, 0, 4, 0, 6.283); g.stroke();
        g.restore();
        if (Math.abs(st.ang) > 0.5) draw.tag(g, `${kit.fmt(st.ang, 0).replace("-", "−")}°`, 116, 300, {bg: "#0f172a", color: "#fde68a", border: "rgba(253,230,138,.4)"});
    }
    const gunHit = (p, st) => { const a = st.ang * Math.PI / 180, x = PX.x - 4 - 178 * Math.cos(a), y = CH.CY + 178 * Math.sin(a); return Math.hypot(p.x - x, p.y - y) < 24 || (p.x < PX.x - 20 && Math.abs(p.y - (CH.CY + (PX.x - p.x) * Math.tan(a))) < 32); };
    const gunAngle = p => Math.max(-40, Math.min(40, Math.atan2(p.y - CH.CY, PX.x - p.x) * 180 / Math.PI));

    /** Ölçü lenti: topun ağzından sürüşən uca. */
    function tape(g, st, {hovered, active}) {
        const x0 = X(0), y0 = CH.CY, x1 = X(st.tx), y1 = Y(st.ty), len = Math.hypot(st.tx, st.ty), a = Math.atan2(y1 - y0, x1 - x0), L = len * CH.S;
        g.save(); g.translate(x0, y0); g.rotate(a);
        g.fillStyle = "rgba(250,204,21,.88)"; g.fillRect(0, -6, L, 12); g.strokeStyle = "rgba(66,32,6,.85)"; g.lineWidth = 1;
        for (let c = 0; c * 0.01 * CH.S <= L; c++) { const x = c * 0.01 * CH.S; g.beginPath(); g.moveTo(x, -6); g.lineTo(x, c % 5 === 0 ? 5 : -1); g.stroke(); }
        g.restore();
        g.fillStyle = active || hovered ? "#fde047" : "#facc15"; g.beginPath(); g.arc(x1, y1, 12, 0, 6.283); g.fill(); g.strokeStyle = "#422006"; g.lineWidth = 2; g.stroke();
        g.beginPath(); g.moveTo(x1 - 5, y1); g.lineTo(x1 + 5, y1); g.moveTo(x1, y1 - 5); g.lineTo(x1, y1 + 5); g.stroke();
        const right = x1 < 860;
        draw.tag(g, `${kit.fmt(len * 100, 1)} sm`, x1 + (right ? 22 : -22), Math.max(PX.y + 40, Math.min(PX.y + PX.h - 50, y1)), {bg: "#422006", color: "#fef08a", align: right ? "left" : "right", size: 15, border: "rgba(250,204,21,.5)"});
    }
    const tapeHit = (p, st) => Math.hypot(p.x - X(st.tx), p.y - Y(st.ty)) < 24;
    const tapeAt = p => ({tx: Math.max(0, Math.min(CH.W, (p.x - CH.X0) / CH.S)), ty: Math.max(-0.2, Math.min(0.2, (CH.CY - p.y) / CH.S))});

    function meters(g, st) {
        const p = PARTICLES[st.p], T = st.U * Math.abs(p.q) * 1e-6;
        const items = [["B", `${kit.fmt(field(st) * 1e3, p.weak ? 2 : 0).replace("-", "−")} mT`, "#fde68a"], ["E", `${kit.fmt(st.E, 1).replace("-", "−")} kV/m`, "#fecaca"], ["U", `${kit.fmt(st.U / 1000, 1)} kV`, "#a7f3d0"]];
        items.forEach(([n, v, c], i) => { draw.lcd(g, 1040, 150 + i * 92, 132, 36, "", {color: c}); g.font = "700 18px ui-monospace, Menlo, monospace"; g.textAlign = "right"; g.fillStyle = c; g.fillText(v, 1166, 174 + i * 92); g.font = draw.font(14, 800); g.textAlign = "left"; g.fillStyle = "#cbd5e1"; g.fillText(n, 1036, 136 + i * 92); });
        const ns = slow(st) * 1e9;
        g.font = draw.font(13, 600); g.fillStyle = "#94a3b8"; g.textAlign = "left";
        ["Vaxt yavaşıdılıb:", "ekranda 1 s =", ns < 1000 ? `${kit.fmt(ns, 0)} ns` : `${kit.fmt(ns / 1000, 1)} µs`, "", "Sürət:", `${kit.fmt(speed(T, p.m) / 1e6, speed(T, p.m) > 2e6 ? 1 : 3)}·10⁶ m/s`].forEach((s, i) => { g.fillStyle = i === 2 || i === 5 ? "#e2e8f0" : "#94a3b8"; g.fillText(s, 1036, 452 + i * 20); });
    }
    return {update, background, render, gun, gunHit, gunAngle, tape, tapeHit, tapeAt, meters, clear, field, hasHit: () => !!hit, trueR: st => radius(st.U * Math.abs(PARTICLES[st.p].q) * 1e-6, PARTICLES[st.p].m, PARTICLES[st.p].q, field(st))};
}
