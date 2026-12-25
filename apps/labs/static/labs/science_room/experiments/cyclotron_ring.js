// Stansiya 3 — siklotron: iki duant, yüksək tezlikli generator, spiral iz, dəstənin çıxarılması.
import {PARTICLES, RING, advance, cycFreq, newIon} from "./cyclotron_model.js";

export const RG = {CX: 372, CY: 366, S: 530};
const R = RING.R * RG.S, SCOPE = {x: 736, y: 116, w: 436, h: 190};

export function createRing({kit, sound, onOut, onLost}) {
    const {draw, fx} = kit;
    let bg = null, layer = null, bunch = null, wait = 0.4, fly = null, burst = 0, energies = [];
    const colorAt = k => (k < 0.5 ? fx.mix("#38bdf8", "#f8fafc", k * 2) : fx.mix("#f8fafc", "#fb923c", k * 2 - 1));
    function start(st) {
        const ion = PARTICLES[st.ion], set = {V: st.V, f: st.f * 1e6, B: st.B};
        bunch = {set, key: st.ion, t: 0, list: [0, -14, 14, -26, 26].map(d => { const s = newIon(ion, set, d * Math.PI / 180); return {s, y: -s.r * 0.6, u: 0, main: d === 0, dead: false, d}; })};
        energies = [[0, bunch.list[0].s.T]];
        layer?.getContext("2d").clearRect(0, 0, layer.width, layer.height);
        sound?.play("zap", {volume: 0.25, pitch: 0.8});
    }
    const arc = (o, u) => { const r = o.s.r, d = o.s.dir, a = -Math.PI / 2 + Math.PI * u; return {x: d * r * Math.cos(a), y: o.y + (d > 0 ? 1 : -1) * (r + r * Math.sin(a))}; };
    const P = q => ({x: RG.CX + q.x * RG.S, y: RG.CY - q.y * RG.S});
    function stroke(o, u0, u1) {
        if (!layer || !o.main) return;
        const g = layer.getContext("2d"), n = Math.max(2, Math.ceil((u1 - u0) * 26)); g.strokeStyle = fx.rgba(colorAt(Math.min(1, o.s.r / RING.R)), 0.75); g.lineWidth = 2; g.beginPath();
        for (let i = 0; i <= n; i++) { const p = P(arc(o, u0 + (u1 - u0) * i / n)); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); } g.stroke();
    }
    function update(dt, st) {
        burst = Math.max(0, burst - dt * 1.4);
        if (!dt) return;
        if (fly) { fly.x += dt * 620; if (fly.x > 640) { burst = 1; sound?.play("zap", {volume: 0.6}); sound?.play("ding", {volume: 0.5}); onOut?.(fly.res); fly = null; bunch = null; wait = 1.6; } return; }
        if (!bunch) { if (st.auto && (wait -= dt) <= 0) start(st); return; }
        let left = dt * st.speed / bunch.set.f;               // real saniyə
        bunch.t += left;
        for (const o of bunch.list) {
            if (o.dead) continue;
            let q = left;
            for (let guard = 0; guard < 60 && q > 0 && !o.dead; guard++) {
                const rest = (1 - o.u) * o.s.half;
                if (q < rest) { const u1 = o.u + q / o.s.half; stroke(o, o.u, u1); o.u = u1; q = 0; break; }
                stroke(o, o.u, 1); q -= rest; const e = arc(o, 1); o.y = e.y; o.u = 0;
                advance(o.s, bunch.set);
                if (o.main) { energies.push([o.s.n / 2, o.s.T]); if (energies.length > 500) energies.shift(); }
                if (o.s.out) {
                    if (o.main) { fly = {x: 0, y: o.y, res: {T: o.s.T, turns: o.s.n / 2, key: bunch.key, set: bunch.set}}; return; }
                    o.dead = true;
                } else if (o.s.lost || o.s.n > 420) {
                    o.dead = true;
                    if (o.main) { const res = {T: Math.max(...energies.map(v => v[1])), turns: o.s.n / 2, key: bunch.key, set: bunch.set}; bunch = null; wait = 1.4; sound?.play("fizz", {volume: 0.4}); onLost?.(res); return; }
                }
            }
        }
    }
    function background(g, W, H) {
        if (!bg) {
            layer = document.createElement("canvas"); layer.width = W; layer.height = H;
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d"), {CX, CY} = RG;
            const wall = b.createLinearGradient(0, 0, W, H); wall.addColorStop(0, "#2a3640"); wall.addColorStop(1, "#11181e"); b.fillStyle = wall; b.fillRect(0, 0, W, H);
            b.fillStyle = "rgba(0,0,0,.45)"; b.beginPath(); b.arc(CX + 6, CY + 10, R + 44, 0, 6.283); b.fill();
            const m = b.createRadialGradient(CX - 150, CY - 180, 40, CX, CY, R + 44); m.addColorStop(0, "#9fb0bd"); m.addColorStop(0.6, "#5a6a77"); m.addColorStop(1, "#2b3640"); b.fillStyle = m; b.beginPath(); b.arc(CX, CY, R + 42, 0, 6.283); b.fill();
            for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283, x = CX + Math.cos(a) * (R + 31), y = CY + Math.sin(a) * (R + 31); b.fillStyle = "#1c252d"; b.beginPath(); b.arc(x, y, 5, 0, 6.283); b.fill(); b.fillStyle = "rgba(255,255,255,.25)"; b.beginPath(); b.arc(x - 1, y - 1.5, 2.2, 0, 6.283); b.fill(); }
            const v = b.createRadialGradient(CX, CY, 30, CX, CY, R + 20); v.addColorStop(0, "#0d171d"); v.addColorStop(1, "#060a0e"); b.fillStyle = v; b.beginPath(); b.arc(CX, CY, R + 20, 0, 6.283); b.fill();
            // çıxış borusu və Faradey stəkanı
            const pipe = b.createLinearGradient(0, CY + R - 13, 0, CY + R + 13); pipe.addColorStop(0, "#4a5864"); pipe.addColorStop(0.35, "#cbd6de"); pipe.addColorStop(1, "#33404b");
            b.fillStyle = pipe; b.fillRect(CX + 140, CY + R - 14, 440, 28); b.fillStyle = "#0a1015"; b.fillRect(CX + 60, CY + R - 6, 520, 12);
            b.fillStyle = "#c08a52"; draw.roundRect(b, CX + 576, CY + R - 27, 58, 54, 8); b.fill(); b.fillStyle = "#4a2c10"; draw.roundRect(b, CX + 576, CY + R - 14, 34, 28, 4); b.fill();
            b.font = draw.font(13, 700); b.fillStyle = "#cbd5e1"; b.textAlign = "left"; b.fillText("Hədəf", CX + 646, CY + R + 5);
        }
        g.drawImage(bg, 0, 0, W, H);
    }
    function dee(g, side, v) {
        const x = RG.CX + side * 9; g.beginPath(); g.arc(x, RG.CY, R + 6, -Math.PI / 2, Math.PI / 2, side < 0); g.closePath();
        const c = g.createLinearGradient(RG.CX - R, RG.CY - R, RG.CX + R, RG.CY + R); c.addColorStop(0, "rgba(222,150,92,.42)"); c.addColorStop(0.5, "rgba(170,100,52,.30)"); c.addColorStop(1, "rgba(120,66,30,.42)");
        g.fillStyle = c; g.fill(); g.fillStyle = v > 0 ? `rgba(239,68,68,${0.26 * v})` : `rgba(59,130,246,${0.26 * -v})`; g.fill();
        g.strokeStyle = "rgba(240,190,140,.8)"; g.lineWidth = 3; g.stroke();
        g.font = draw.font(26, 800); g.textAlign = "center"; g.fillStyle = v > 0 ? `rgba(254,202,202,${0.25 + 0.7 * v})` : `rgba(191,219,254,${0.25 - 0.7 * v})`; g.fillText(v > 0 ? "+" : "−", RG.CX + side * (R - 34), RG.CY + 9);
    }
    function render(g, st) {
        const main = bunch?.list[0], ph = bunch ? 2 * Math.PI * bunch.set.f * bunch.t : 0, volt = Math.cos(ph);
        dee(g, -1, volt); dee(g, 1, -volt);
        if (layer) g.drawImage(layer, 0, 0, 1200, 720);
        g.fillStyle = "#fde68a"; g.beginPath(); g.arc(RG.CX, RG.CY, 4, 0, 6.283); g.fill();
        if (bunch && !fly) for (const o of bunch.list) { if (o.dead) continue; const p = P(arc(o, o.u)); g.fillStyle = o.main ? "#ffffff" : fx.rgba(PARTICLES[bunch.key].color, 0.75); g.beginPath(); g.arc(p.x, p.y, o.main ? 5 : 3.2, 0, 6.283); g.fill(); }
        if (fly) { const y = RG.CY + R, x = RG.CX + fly.x; g.strokeStyle = "rgba(253,186,116,.85)"; g.lineWidth = 4; g.beginPath(); g.moveTo(Math.max(RG.CX, x - 90), y); g.lineTo(x, y); g.stroke(); g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 5, 0, 6.283); g.fill(); }
        if (burst > 0) { const x = RG.CX + 594, y = RG.CY + R, gr = g.createRadialGradient(x, y, 0, x, y, 70 * (1.3 - burst * 0.4)); gr.addColorStop(0, `rgba(255,244,214,${burst})`); gr.addColorStop(0.4, `rgba(251,146,60,${burst * 0.6})`); gr.addColorStop(1, "rgba(251,146,60,0)"); g.fillStyle = gr; g.beginPath(); g.arc(x, y, 92, 0, 6.283); g.fill(); }
        scope(g, st, main, ph);
        const E = fly ? fly.res.T : main?.s.T ?? 0;
        [["Enerji", `${kit.fmt(E, 2)} MeV`, "#fed7aa"], ["Dövr sayı", kit.fmt((main?.s.n ?? 0) / 2, 1), "#e2e8f0"], ["Generator f", `${kit.fmt(st.f, 2)} MHz`, "#bae6fd"], ["B sahəsi", `${kit.fmt(st.B, 2)} T`, "#fde68a"]].forEach(([n, v, c], i) => {
            const x = SCOPE.x + (i % 2) * 224, y = 362 + Math.floor(i / 2) * 88; g.font = draw.font(14, 700); g.textAlign = "left"; g.fillStyle = "#cbd5e1"; g.fillText(n, x, y - 14); draw.lcd(g, x + 6, y, 198, 40, "", {}); g.font = "700 22px ui-monospace, Menlo, monospace"; g.textAlign = "right"; g.fillStyle = c; g.fillText(v, x + 194, y + 28);
        });
    }
    /** Osiloqraf: aralıqdakı gərginlik və dəstənin keçid fazaları (0° — ən böyük sürətlənmə). */
    function scope(g, st, main, ph) {
        const {x, y, w, h} = SCOPE; g.fillStyle = "#26313a"; draw.roundRect(g, x - 10, y - 10, w + 20, h + 20, 12); g.fill(); g.strokeStyle = "rgba(255,255,255,.14)"; g.lineWidth = 1; g.stroke(); g.fillStyle = "#07130f"; draw.roundRect(g, x, y, w, h, 6); g.fill();
        g.strokeStyle = "rgba(110,231,183,.13)"; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(x + i * w / 8, y); g.lineTo(x + i * w / 8, y + h); g.stroke(); } g.beginPath(); g.moveTo(x, y + h / 2 + 8); g.lineTo(x + w, y + h / 2 + 8); g.stroke();
        const X = a => x + w / 2 + a / Math.PI * (w / 2 - 8), Yv = v => y + h / 2 + 8 - v * (h / 2 - 34);
        g.strokeStyle = "#6ee7b7"; g.lineWidth = 2.4; g.beginPath(); for (let i = 0; i <= 72; i++) { const a = -Math.PI + i / 72 * 2 * Math.PI, p = [X(a), Yv(Math.cos(a))]; if (i) g.lineTo(...p); else g.moveTo(...p); } g.stroke();
        g.fillStyle = "rgba(248,113,113,.13)"; g.fillRect(X(-Math.PI), y + 28, X(-Math.PI / 2) - X(-Math.PI), h - 30); g.fillRect(X(Math.PI / 2), y + 28, X(Math.PI) - X(Math.PI / 2), h - 30);
        if (bunch) for (const o of bunch.list) if (!o.dead) { const a = o.s.phase; g.fillStyle = o.main ? "#ffffff" : fx.rgba(PARTICLES[bunch.key].color, 0.8); g.beginPath(); g.arc(X(a), Yv(Math.cos(a)), o.main ? 7 : 4, 0, 6.283); g.fill(); }
        g.font = draw.font(13, 700); g.fillStyle = "#a7f3d0"; g.textAlign = "left"; g.fillText("Aralıqdan keçən anda gərginlik", x + 10, y + 19);
        g.textAlign = "center"; g.fillStyle = "#fca5a5"; g.fillText("tormozlayır", X(-Math.PI * 0.75), y + h - 8); g.fillText("tormozlayır", X(Math.PI * 0.75), y + h - 8); g.fillStyle = "#a7f3d0"; g.fillText("sürətləndirir", X(0), y + h - 8);
        if (main) { const deg = Math.round(main.s.phase * 180 / Math.PI); g.textAlign = "right"; g.fillStyle = "#e2e8f0"; g.fillText(`faza ${String(deg).replace("-", "−")}°`, x + w - 10, y + 19); }
    }
    return {update, background, render, start, energies: () => energies, busy: () => !!bunch || !!fly, clear() { bunch = null; fly = null; wait = 0.3; layer?.getContext("2d").clearRect(0, 0, layer.width, layer.height); energies = []; }, f0: st => cycFreq(PARTICLES[st.ion].m, PARTICLES[st.ion].q, st.B) / 1e6};
}
