// Furye sirləri — «Siqnal» rejimi: dalğa, harmonik sütunları, Gibbs hündürlük ölçəni,
// enerji borusu, sirli siqnal və eşitmə (PeriodicWave).
import * as M from "./fourier_model.js";
import {BAR, FORK, LENS, PLOT} from "./fourier_draw.js";

const near = (p, x, y, w, h) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
const ANSWERS = Object.keys(M.TIMBRES);

export function createSignal(ctx, st, D, hooks) {
    const {stage, kit} = ctx, {fx, draw} = kit, P = PLOT;
    let h = {s: [], phi: []}, total = 1, sum = [], ghost = [], faint = [], pk = {t: 0, y: 1}, hot = 0, hover = "", sound = null, flash = null;
    const grow = {};
    const X = t => P.x + (t / 2) * P.w, Y = v => P.cy - v * P.k;
    const active = () => st.mode === "signal";
    const jump = () => st.preset === "square" || st.preset === "saw";
    const mystery = () => st.preset === "mystery";

    /** Harmonikləri seçilmiş nümunədən yenidən qurur. */
    function rebuild() {
        const p = st.preset;
        if (M.WAVES[p]) { h = M.waveHarmonics(p); total = M.WAVES[p].power; }
        else if (p === "own") { h = M.analyse(st.wave); total = h.power; }
        else if (p === "mystery") { h = M.mystery(M.seeded(st.seed)).h; total = M.power(h); }
        else { h = {s: st.bars.slice(), phi: st.phis.slice()}; total = M.power(h); }
        curves();
    }
    function effective() {
        if (!mystery()) return h;
        return {s: h.s.map((v, n) => (st.seen.has(n) ? v : 0)), phi: h.phi};
    }
    const N = () => (mystery() ? M.BARS : st.hN);
    function curves() {
        const e = effective(), n = N(), pts = 620;
        const at = f => Array.from({length: pts + 1}, (_, i) => [X((2 * i) / pts), Y(f((2 * i) / pts))]);
        sum = at(t => M.partial(e, n, t % 1));
        const p = st.preset;
        ghost = M.WAVES[p] ? at(M.WAVES[p].f) : p === "own" ? at(t => st.wave[Math.floor((t % 1) * st.wave.length)] - h.mean) : mystery() ? at(t => M.partial(h, 20, t % 1))
            : p === "blank" ? at(M.WAVES.square.f) : [];
        faint = [];
        for (let k = 1; k <= n && faint.length < 5; k++) if (Math.abs(e.s[k]) > 0.03) faint.push({n: k, pts: Array.from({length: 156}, (_, i) => [X(i / 77.5), Y(e.s[k] * Math.sin(2 * Math.PI * k * i / 77.5 + e.phi[k]))])});
        pk = M.peak(e, n);
        if (p === "square") pk.t = Math.min(pk.t, Math.abs(0.5 - pk.t));
        tune();
        hooks.onCurves?.();
    }
    const share = () => (total > 1e-9 ? M.power(effective(), N()) / total : 0);

    // ── səs ────────────────────────────────────────────────────────────
    function wave(ac) {
        const e = effective(), n = N(), re = new Float32Array(n + 1), im = new Float32Array(n + 1);
        for (let k = 1; k <= n; k++) { re[k] = e.s[k] * Math.sin(e.phi[k]); im[k] = e.s[k] * Math.cos(e.phi[k]); }
        return ac.createPeriodicWave(re, im);
    }
    function tune() {
        if (!sound?.active) return;
        try { sound.parts.osc.setPeriodicWave(wave(sound.ctx)); sound.volume(M.power(effective(), N()) > 1e-4 ? 0.28 : 0); } catch { /* səs kritik deyil */ }
    }
    function listen(on) {
        if (!on) { sound?.stop(); sound = null; hooks.onSound?.(false); return; }
        if (sound?.active) return;
        const made = ctx.sound?.custom?.((ac, out) => {
            const osc = ac.createOscillator(); osc.setPeriodicWave(wave(ac)); osc.frequency.value = st.pitch; osc.connect(out); osc.start();
            return {nodes: [osc], osc};
        }, {volume: 0.28});
        if (!made?.active) { ctx.toast("Səs hazırda söndürülüb. Dalğanı və spektri ekranda izləyə bilərsiniz.", {kind: "warn"}); hooks.onSound?.(false); return; }
        sound = made; tune(); hooks.onSound?.(true);
    }
    function pitch(v) { st.pitch = v; if (sound?.active) sound.parts.osc.frequency.setTargetAtTime(v, sound.ctx.currentTime, 0.03); }

    // ── dəyişikliklər ─────────────────────────────────────────────────
    function setBar(n, v, done) {
        if (mystery()) return;
        if (!["blank", "mod"].includes(st.preset)) {
            st.bars = h.s.map((s, k) => (k <= st.hN ? s : 0)); st.phis = h.phi.slice(); st.preset = "mod"; hooks.onPreset?.();
        }
        st.bars[n] = fx.clamp(Math.round(v * 100) / 100, -1.3, 1.3);
        st.hN = Math.max(st.hN, n);
        rebuild(); hooks.onEdit?.(n);
        if (done) {
            if (st.preset === "blank" && M.isHandSquare(h)) { hooks.win("square-odd", "Kvadrat dalğa alındı: yalnız tək harmoniklər, sₙ = 4/(πn)."); }
            ctx.changed();
        }
    }
    function measure(n) {
        hot = n;
        if (st.seen.has(n)) return;
        st.seen.add(n); grow[n] = 0; flash = {n, t: 1.6};
        ctx.sound?.play("tick", {pitch: 0.6 + n * 0.08}); curves(); hooks.onEdit?.(n); ctx.changed();
    }
    function answer(id) {
        if (st.seen.size < 6) { ctx.toast("Əvvəlcə ən azı 6 harmoniki ölçün: sütunlara klikləyin.", {kind: "warn"}); return; }
        const real = M.mystery(M.seeded(st.seed)).id;
        if (id === real) {
            hooks.win("mystery", `Düzdür: ${M.TIMBRES[real].label} — ${M.TIMBRES[real].clue}.`);
            hooks.addRow(["Sirli siqnal", String(st.seen.size), "—", M.TIMBRES[real].label]);
            for (let n = 1; n <= 20; n++) if (!st.seen.has(n)) { st.seen.add(n); grow[n] = 0; }
            st.solved = true; curves();
        } else {
            ctx.sound?.play("error"); ctx.toast(`Yox, bu ${M.TIMBRES[real].label} idi: ${M.TIMBRES[real].clue}. Yeni siqnal hazırdır.`, {kind: "warn"}); fresh();
        }
        ctx.changed();
    }
    function fresh() { st.seed = Math.floor(Math.random() * 1e6); st.seen = new Set(); st.solved = false; rebuild(); }

    // ── səhnə obyektləri ─────────────────────────────────────────────
    const colAt = p => { const n = Math.round((p.x - BAR.x - 14) / BAR.dx) + 1; return n >= 1 && n <= 20 ? n : 0; };
    stage.add({
        z: 10, cursor: "ns-resize",
        hit(p) { const ok = active() && near(p, BAR.x - 8, BAR.y - 130, BAR.dx * 20, 280); hot = ok ? colAt(p) : 0; return ok; },
        onPointerDown(p) {
            const n = colAt(p); if (!n) return null;
            ctx.hint("");
            if (mystery()) { measure(n); return {move(q) { const k = near(q, BAR.x - 8, BAR.y - 160, BAR.dx * 20, 340) && colAt(q); if (k) measure(k); }}; }
            const put = (q, done) => { hot = n; const v = (BAR.y - q.y) / BAR.k; setBar(n, Math.abs(v) < 0.03 ? 0 : v, done); };
            put(p); return {move: q => put(q), up: q => put(q, true)};
        },
        draw(g) {
            if (!active()) return;
            D.bars(g, {h, N: N(), hot, seen: mystery() ? st.seen : null, grow});
            const e = hot && (!mystery() || st.seen.has(hot)) ? `s${sub(hot)} = ${kit.fmt(h.s[hot], 2).replace("-", "−")}` : "";
            if (e) D.text(g, e, 940, 400, 15, D.C.brass, "right", 750);
        },
    });
    const sub = n => String(n).replace(/\d/g, d => "₀₁₂₃₄₅₆₇₈₉"[d]);
    // dalğa sahəsi: «öz dalğam»da əllə çəkilir
    stage.add({
        z: 8, cursor: "crosshair",
        hit: p => active() && st.preset === "own" && near(p, P.x, P.y, P.w, P.h),
        onPointerDown(p) {
            ctx.hint("");
            const n = st.wave.length; let last = null;
            const put = q => {
                const i = fx.clamp(((q.x - P.x) / P.w) * 2, 0, 1.9999), v = fx.clamp((P.cy - q.y) / P.k, -1.4, 1.4), k = Math.floor(i * n);
                const a = last ? last.k : k, d = Math.sign(k - a) || 1;
                for (let j = a; ; j += d) { const f = k === a ? 1 : (j - a) / (k - a); st.wave[((j % n) + n) % n] = last ? last.v + (v - last.v) * f : v; if (j === k) break; }
                last = {k, v}; rebuild();
            };
            put(p); return {move: put, up() { ctx.changed(); }};
        },
        draw(g) {
            if (!active()) return;
            const t = st.phase;
            g.save(); g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip();
            faint.forEach(f => D.line(g, f.pts, f.n % 2 ? "rgba(227,176,75,.34)" : "rgba(127,224,195,.34)", 1.4));
            if (flash) D.line(g, Array.from({length: 311}, (_, i) => [P.x + i * 2, Y(h.s[flash.n] * Math.sin(2 * Math.PI * flash.n * i / 155 + h.phi[flash.n]))]), `rgba(127,224,195,${Math.min(1, flash.t)})`, 2.4);
            if (ghost.length) D.line(g, ghost, "rgba(234,244,255,.55)", 1.8, mystery() ? null : [6, 6]);
            D.line(g, sum, D.C.coral, 3);
            g.restore();
            // fazorlar və onların dalğadakı nöqtəsi
            const [tx, ty] = D.phasors(g, effective(), N(), t), hx = X(t), hy = fx.clamp(ty, P.y, P.y + P.h);
            g.setLineDash([4, 5]); g.strokeStyle = "rgba(255,194,174,.75)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(tx, ty); g.lineTo(hx, hy); g.stroke(); g.setLineDash([]);
            for (const [x, y] of [[tx, ty], [hx, hy]]) { g.fillStyle = "#fff3e2"; g.beginPath(); g.arc(x, y, 5, 0, 6.283); g.fill(); g.strokeStyle = D.C.coral; g.lineWidth = 2; g.stroke(); }
            D.text(g, mystery() ? "Sirli siqnal" : ({square: "Kvadrat dalğa", saw: "Mişar dalğa", triangle: "Üçbucaq dalğa", own: "Öz dalğanız (üzərində çəkin)", blank: "Qırıq xətt: hədəf kvadrat dalğa", mod: "Dəyişdirilmiş siqnal"})[st.preset], P.x, P.y - 9, 14, D.C.chalk, "left", 700);
            D.text(g, "2 period", P.x + P.w, P.y - 9, 13, "#bcd6ef", "right");
            D.energy(g, share(), 0.95);
            D.fork(g, !!sound?.active, hover === "fork", stage.time);
            if (jump()) lens(g);
            if (mystery()) answers(g);
        },
    });
    // Gibbs ölçəni
    stage.add({
        z: 20, cursor: "ns-resize",
        hit: p => active() && jump() && Math.abs(p.x - 976) < 24 && Math.abs(p.y - Y(st.cal)) < 19,
        onPointerDown() { ctx.hint(""); return {move(q) { setCal((P.cy - q.y) / P.k); }, up() { hooks.onCal?.(); ctx.changed(); }}; },
        draw(g, s, o) {
            if (!active() || !jump()) return;
            const y = Y(st.cal);
            g.strokeStyle = "#ffd9cc"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(P.x, y); g.lineTo(966, y); g.stroke();
            D.knob(g, 976, y, 13, o.hovered);
            draw.tag(g, `y = ${kit.fmt(st.cal, 3)}`, 976, y - 27, {bg: "#0b2138", color: "#ffd9cc", size: 13, border: "rgba(255,217,204,.4)"});
        },
    });
    function setCal(v) { st.cal = fx.clamp(Math.round(v * 200) / 200, 0.8, 1.4); hooks.onCal?.(); }
    /** 8 dəfə böyüdən lupa: sıçrayışın yanındakı zirvə. */
    function lens(g) {
        const L = LENS, z = 8, c = [X(pk.t), Y(1.09)];
        g.save(); g.beginPath(); g.arc(L.x, L.y, L.r, 0, 6.283); g.fillStyle = "#0a2039"; g.fill(); g.clip();
        g.translate(L.x, L.y); g.scale(z, z); g.translate(-c[0], -c[1]);
        D.line(g, [[P.x - 40, Y(1)], [P.x + P.w + 40, Y(1)]], "rgba(234,244,255,.5)", 1.4 / z);
        const e = effective(), n = N(), pts = Array.from({length: 121}, (_, i) => { const x = c[0] + (i - 60) * 0.16; return [x, Y(M.partial(e, n, ((x - P.x) / P.w) * 2))]; });
        D.line(g, pts, D.C.coral, 3 / z);
        D.line(g, [[c[0] - 12, Y(st.cal)], [c[0] + 12, Y(st.cal)]], "#ffd9cc", 1.8 / z);
        g.restore(); D.brassRing(g, L.x, L.y, L.r + 3, 6);
        D.text(g, "Lupa 8×", L.x, L.y + L.r - 14, 13, "#d6e8f8", "center", 700);
    }
    const abox = i => ({x: 990, y: 412 + i * 41, w: 160, h: 36});
    function answers(g) {
        const real = st.solved && M.mystery(M.seeded(st.seed)).id;
        ANSWERS.forEach((id, i) => {
            const b = abox(i), hit = hover === id;
            g.fillStyle = real === id ? "#2f8f78" : hit ? "#2c6596" : "rgba(5,20,38,.6)"; draw.roundRect(g, b.x, b.y, b.w, b.h, 9); g.fill();
            g.strokeStyle = "rgba(234,244,255,.55)"; g.lineWidth = 1.3; g.stroke();
            D.text(g, M.TIMBRES[id].label, b.x + b.w / 2, b.y + 23, 15, D.C.chalk, "center", 750);
        });
    }
    const buttonAt = p => {
        if (Math.hypot(p.x - FORK.x, p.y - FORK.y + 4) < 52 && p.y > 586) return "fork";
        if (mystery()) { const i = ANSWERS.findIndex((_, k) => { const b = abox(k); return near(p, b.x, b.y, b.w, b.h); }); if (i >= 0) return ANSWERS[i]; }
        return "";
    };
    stage.add({
        z: 30, cursor: "pointer",
        hit(p) { hover = active() ? buttonAt(p) : ""; return !!hover; },
        onClick(p) { const b = buttonAt(p); if (b === "fork") listen(!sound?.active); else if (b && !st.solved) answer(b); },
    });

    return {
        rebuild, curves, listen, pitch, setBar, setCal, measure, answer, fresh, share,
        get h() { return h; }, get total() { return total; }, get peak() { return pk; }, get listening() { return !!sound?.active; }, N, mystery, jump,
        update(dt) {
            if (flash && (flash.t -= dt) <= 0) flash = null;
            for (const n in grow) { grow[n] = Math.min(1, grow[n] + dt * 3); if (grow[n] >= 1) delete grow[n]; }
        },
    };
}
