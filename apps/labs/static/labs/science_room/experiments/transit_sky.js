// Ekzoplanet ovu: gecə səması, rəsədxana, ulduz diski və orbit xəritəsinin rəsmləri.
import {STARS, bodies, place, rng, zone, orbitA} from "./transit_model.js";

export const SKY = {safaq: [236, 236], qumru: [430, 372], tovuz: [676, 196], sedef: [868, 356], nergiz: [1046, 214]};
export const DOME = {x: 620, y: 640, len: 168};
export const EYE = {x: 272, y: 268, r: 186};

export function createSky(kit) {
    const {draw, fx} = kit;
    const tint = T => (T < 3800 ? "#ff9a5c" : T < 4800 ? "#ffc07a" : T < 5300 ? "#ffd89a" : T < 6000 ? "#fff0cf" : "#eef3ff");
    let night = null, land = null, room = null; const discs = new Map();

    function paintNight(W, H) {
        night = document.createElement("canvas"); night.width = W; night.height = H; const b = night.getContext("2d"), r = rng(4);
        const sky = b.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#050a1c"); sky.addColorStop(0.55, "#10234a"); sky.addColorStop(0.86, "#2c4a72"); sky.addColorStop(1, "#6d6a78"); b.fillStyle = sky; b.fillRect(0, 0, W, H);
        b.save(); b.translate(600, 250); b.rotate(-0.36);                       // Süd Yolu
        for (let i = 0; i < 260; i++) { const x = (r() - 0.5) * 1500, y = (r() + r() + r() - 1.5) * 110, q = 20 + r() * 70, g = b.createRadialGradient(x, y, 0, x, y, q), a = 0.035 * (1 - Math.min(1, Math.abs(y) / 170)); g.addColorStop(0, `rgba(190,205,240,${a})`); g.addColorStop(1, "rgba(190,205,240,0)"); b.fillStyle = g; b.fillRect(x - q, y - q, 2 * q, 2 * q); }
        for (let i = 0; i < 46; i++) { const x = (r() - 0.5) * 1300, y = (r() - 0.5) * 50, q = 24 + r() * 50, g = b.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, "rgba(8,12,30,.20)"); g.addColorStop(1, "rgba(8,12,30,0)"); b.fillStyle = g; b.fillRect(x - q, y - q, 2 * q, 2 * q); }
        for (let i = 0; i < 900; i++) { b.fillStyle = `rgba(225,232,255,${0.15 + r() * 0.5})`; const s = r() < 0.9 ? 1 : 1.6; b.fillRect((r() - 0.5) * 1500, (r() + r() - 1) * 130, s, s); } b.restore();
        for (let i = 0; i < 700; i++) { const m = r() ** 5, y = r() * 590; b.fillStyle = fx.rgba(["#ffffff", "#dfe8ff", "#ffe6c4"][i % 3], 0.25 + 0.6 * r()); b.beginPath(); b.arc(r() * W, y, 0.5 + m * 1.7, 0, 6.283); b.fill(); }
    }
    function paintLand(W, H) {
        land = document.createElement("canvas"); land.width = W; land.height = H; const b = land.getContext("2d");
        for (const [y0, amp, c, k] of [[590, 46, "#1b2c49", 1.1], [626, 34, "#111d33", 2.3], [668, 20, "#0a1222", 3.4]]) { b.fillStyle = c; b.beginPath(); b.moveTo(0, H); for (let x = 0; x <= W; x += 8) b.lineTo(x, y0 - amp * (0.55 * Math.sin(x * 0.0061 * k + k) + 0.3 * Math.sin(x * 0.017 * k) + 0.15 * Math.sin(x * 0.043 * k + 2))); b.lineTo(W, H); b.fill(); }
        // rəsədxananın qülləsi
        const {x, y} = DOME, wall = b.createLinearGradient(x - 92, 0, x + 92, 0); wall.addColorStop(0, "#26324a"); wall.addColorStop(0.35, "#8b96ad"); wall.addColorStop(0.6, "#69748c"); wall.addColorStop(1, "#1b2438"); b.fillStyle = wall; b.fillRect(x - 86, y, 172, H - y);
        b.fillStyle = "rgba(10,16,30,.35)"; for (let i = 0; i < 4; i++) b.fillRect(x - 86, y + 18 + i * 17, 172, 1.5);
        b.fillStyle = "#ffc871"; draw.roundRect(b, x - 14, y + 34, 28, 48, 3); b.fill(); b.fillStyle = "#5b3a12"; b.fillRect(x - 1, y + 34, 2, 48);
    }
    function sky(g, W, H, t, aim, st) {
        if (!night) { paintNight(W, H); paintLand(W, H); }
        g.drawImage(night, 0, 0);
        for (const s of STARS) {
            const [x, y] = SKY[s.id], c = tint(s.T), tw = 0.9 + 0.1 * Math.sin(t * 5 + s.seed), near = Math.hypot(aim.x - x, aim.y - y) < 60;
            const gr = g.createRadialGradient(x, y, 0, x, y, 30 * tw); gr.addColorStop(0, fx.rgba(c, 0.95)); gr.addColorStop(0.16, fx.rgba(c, 0.55)); gr.addColorStop(1, fx.rgba(c, 0)); g.fillStyle = gr; g.fillRect(x - 32, y - 32, 64, 64); g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 3.4, 0, 6.283); g.fill();
            g.strokeStyle = fx.rgba(c, 0.6); g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - 17 * tw, y); g.lineTo(x + 17 * tw, y); g.moveTo(x, y - 17 * tw); g.lineTo(x, y + 17 * tw); g.stroke();
            g.textAlign = "center"; g.font = draw.font(15, 700); g.fillStyle = near ? "#ffffff" : "#d7e2fa"; g.fillText(s.name, x, y + 52);
            const done = st[s.id]; if (done) { g.font = draw.font(13, 700); g.fillStyle = "#9be7c4"; g.fillText(done, x, y + 70); }
        }
        // teleskop: günbəzin yarığından çıxan boru
        const {x, y, len} = DOME, a = Math.atan2(aim.y - y, aim.x - x), ca = Math.cos(a), sa = Math.sin(a), d = Math.hypot(aim.x - x, aim.y - y);
        g.strokeStyle = "rgba(160,200,255,.16)"; g.lineWidth = 16; g.beginPath(); g.moveTo(x + ca * len, y + sa * len); g.lineTo(x + ca * (d - 34), y + sa * (d - 34)); g.stroke(); g.strokeStyle = "rgba(190,220,255,.35)"; g.lineWidth = 1.2; g.stroke();
        g.save(); g.translate(x, y - 6); g.rotate(a); const tube = g.createLinearGradient(0, -20, 0, 20); tube.addColorStop(0, "#e9eef8"); tube.addColorStop(0.45, "#aeb9ce"); tube.addColorStop(1, "#3c475d"); g.fillStyle = tube; draw.roundRect(g, 30, -18, len - 30, 36, 4); g.fill(); g.fillStyle = "#2b3448"; g.fillRect(len - 14, -21, 14, 42); g.fillStyle = "#c98a35"; g.fillRect(96, -19, 7, 38); g.restore();
        g.drawImage(land, 0, 0);
        const dome = g.createRadialGradient(x - 34, y - 58, 8, x, y - 10, 104); dome.addColorStop(0, "#f2f5fb"); dome.addColorStop(0.5, "#aab5ca"); dome.addColorStop(1, "#3a465e");
        g.save(); g.beginPath(); g.arc(x, y + 2, 94, Math.PI, 0); g.closePath(); g.clip(); g.fillStyle = dome; g.fillRect(x - 96, y - 96, 192, 100);
        g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = "#0a1020"; g.fillRect(20, -27, 90, 54); g.fillStyle = tube; g.fillRect(20, -18, 90, 36); g.restore();
        g.strokeStyle = "rgba(20,30,50,.28)"; g.lineWidth = 1.4; for (const k of [-0.62, -0.25, 0.25, 0.62]) { g.beginPath(); g.ellipse(x, y + 2, Math.abs(k) * 94, 94, 0, Math.PI, 0); g.stroke(); } g.restore();
        g.fillStyle = "#525f78"; g.fillRect(x - 98, y - 2, 196, 9);
    }
    function reticle(g, aim, active, lock) {
        const c = lock > 0 ? "#ffd166" : "#bfe0ff"; g.strokeStyle = c; g.lineWidth = active ? 3 : 2; g.beginPath(); g.arc(aim.x, aim.y, 34, 0, 6.283); g.stroke();
        g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(aim.x + a * 22, aim.y + b * 22); g.lineTo(aim.x + a * 44, aim.y + b * 44); } g.stroke();
        if (lock > 0) { g.lineWidth = 5; g.beginPath(); g.arc(aim.x, aim.y, 40, -1.571, -1.571 + 6.283 * Math.min(1, lock)); g.stroke(); }
    }

    // ── müşahidə otağı ─────────────────────────────────────────────────────
    function control(g, W, H) {
        if (!room) {
            room = document.createElement("canvas"); room.width = W; room.height = H; const b = room.getContext("2d");
            const w = b.createLinearGradient(0, 0, W, H); w.addColorStop(0, "#1d2536"); w.addColorStop(0.5, "#141a28"); w.addColorStop(1, "#0c101a"); b.fillStyle = w; b.fillRect(0, 0, W, H);
            const lamp = b.createRadialGradient(1100, 0, 10, 1100, 0, 520); lamp.addColorStop(0, "rgba(255,170,90,.20)"); lamp.addColorStop(1, "rgba(255,170,90,0)"); b.fillStyle = lamp; b.fillRect(0, 0, W, H);
            b.strokeStyle = "rgba(255,255,255,.035)"; b.lineWidth = 1; for (let x = 0; x < W; x += 48) { b.beginPath(); b.moveTo(x, 0); b.lineTo(x, H); b.stroke(); }
            const {x, y, r} = EYE; b.fillStyle = "rgba(0,0,0,.45)"; b.beginPath(); b.arc(x + 5, y + 9, r + 13, 0, 6.283); b.fill();
            const ring = b.createLinearGradient(x - r, y - r, x + r, y + r); ring.addColorStop(0, "#d7a35a"); ring.addColorStop(0.3, "#6b4720"); ring.addColorStop(0.55, "#f0cf94"); ring.addColorStop(1, "#4c3014"); b.fillStyle = ring; b.beginPath(); b.arc(x, y, r + 12, 0, 6.283); b.fill();
            const s = b.createRadialGradient(x, y, 20, x, y, r); s.addColorStop(0, "#0b1226"); s.addColorStop(1, "#04060e"); b.fillStyle = s; b.beginPath(); b.arc(x, y, r, 0, 6.283); b.fill();
            b.save(); b.clip(); const q = rng(8); for (let i = 0; i < 90; i++) { b.fillStyle = `rgba(220,230,255,${0.15 + q() * 0.4})`; b.fillRect(x - r + q() * 2 * r, y - r + q() * 2 * r, 1.3, 1.3); } b.restore();
        }
        g.drawImage(room, 0, 0);
    }
    const discR = s => 74 + 52 * Math.min(1.3, s.R);
    function disc(s) {
        if (!discs.has(s.id)) {
            const R = discR(s), c = document.createElement("canvas"); c.width = c.height = Math.ceil(R * 2 + 8); const b = c.getContext("2d"), m = R + 4, col = tint(s.T);
            const gr = b.createRadialGradient(m, m, 0, m, m, R); gr.addColorStop(0, fx.mix(col, "#ffffff", 0.55)); gr.addColorStop(0.55, fx.mix(col, "#ffffff", 0.18)); gr.addColorStop(0.86, fx.mix(col, "#b45a20", 0.28)); gr.addColorStop(1, fx.mix(col, "#7c2f0c", 0.62)); b.fillStyle = gr; b.beginPath(); b.arc(m, m, R, 0, 6.283); b.fill();
            b.save(); b.clip(); const q = rng(s.seed); for (let i = 0; i < 520; i++) { const a = q() * 6.283, d = Math.sqrt(q()) * R; b.fillStyle = q() < 0.5 ? "rgba(255,255,255,.055)" : "rgba(120,50,10,.05)"; b.beginPath(); b.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, 2 + q() * 6, 0, 6.283); b.fill(); } b.restore();
            discs.set(s.id, c);
        }
        return discs.get(s.id);
    }
    function eyepiece(g, s, t) {
        const {x, y, r} = EYE, R = discR(s), c = disc(s), col = tint(s.T); g.save(); g.beginPath(); g.arc(x, y, r, 0, 6.283); g.clip();
        const halo = g.createRadialGradient(x, y, R * 0.9, x, y, R * 1.45); halo.addColorStop(0, fx.rgba(col, 0.34)); halo.addColorStop(1, fx.rgba(col, 0)); g.fillStyle = halo; g.fillRect(x - r, y - r, 2 * r, 2 * r);
        const list = bodies(s).map(b => ({b, p: place(b, t)}));
        const body = ({b, p}) => {
            const px = x + p.x * R, py = y - p.y * R, k = Math.max(2.5, b.k * R); if (Math.abs(px - x) > r + k) return;
            if (b.star) { const q = g.createRadialGradient(px, py, 0, px, py, k); q.addColorStop(0, "#ffc27c"); q.addColorStop(0.7, "#e98a3e"); q.addColorStop(1, "#8f3f13"); g.fillStyle = q; g.beginPath(); g.arc(px, py, k, 0, 6.283); g.fill(); return; }
            g.fillStyle = "#070a14"; g.beginPath(); g.arc(px, py, k, 0, 6.283); g.fill(); g.strokeStyle = "rgba(170,200,255,.5)"; g.lineWidth = 1; g.stroke();
        };
        list.filter(o => !o.p.front).forEach(body); g.drawImage(c, x - R - 4, y - R - 4);
        const n = Math.round(Math.min(7, s.spot * 640)), q = rng(s.seed * 3);                // ləkələr ulduzla birlikdə fırlanır
        for (let i = 0; i < Math.max(1, n); i++) { const lon = q() * 6.283 + 6.283 * t / s.rot, lat = (q() - 0.5) * 1.1, sz = 5 + q() * 9, cz = Math.cos(lon) * Math.cos(lat); if (cz < 0.12) continue; const sx = x + Math.sin(lon) * Math.cos(lat) * R, sy = y - Math.sin(lat) * R; g.fillStyle = "rgba(110,48,14,.45)"; g.beginPath(); g.ellipse(sx, sy, sz * 1.5 * cz, sz * 1.2, 0, 0, 6.283); g.fill(); g.fillStyle = "rgba(48,18,6,.75)"; g.beginPath(); g.ellipse(sx, sy, sz * 0.75 * cz, sz * 0.62, 0, 0, 6.283); g.fill(); }
        list.filter(o => o.p.front).forEach(body); g.restore();
        g.textAlign = "center"; draw.tag(g, `${s.name}: ${kit.fmt(s.T, 0)} K, R = ${kit.fmt(s.R, 2)} R☉, M = ${kit.fmt(s.M, 2)} M☉`, x, 480, {bg: "#0b1120", color: "#e8eefc", size: 14, border: "rgba(215,163,90,.6)"});
    }
    /** Orbit xəritəsi: yaşıl halqa — yaşayış zonası, məsafə √ miqyasda. */
    function map(g, s, P, t, t0, show) {
        const x = 272, y = 598, [lo, hi] = zone(s), a = orbitA(P, s.M), top = Math.max(hi, a) * 1.12, r = q => 226 * Math.sqrt(q / top), F = 0.36;
        const ring = q => { g.beginPath(); g.ellipse(x, y, r(q), r(q) * F, 0, 0, 6.283); };
        g.beginPath(); g.ellipse(x, y, r(hi), r(hi) * F, 0, 0, 6.283); g.ellipse(x, y, r(lo), r(lo) * F, 0, 6.283, 0, true); g.fillStyle = "rgba(52,178,120,.34)"; g.fill(); g.strokeStyle = "rgba(120,230,175,.7)"; g.lineWidth = 1.2; ring(lo); g.stroke(); ring(hi); g.stroke();
        const c = tint(s.T), q = g.createRadialGradient(x, y, 0, x, y, 20); q.addColorStop(0, "#fff"); q.addColorStop(0.4, c); q.addColorStop(1, fx.rgba(c, 0)); g.fillStyle = q; g.fillRect(x - 20, y - 20, 40, 40);
        if (show) { g.strokeStyle = "#ffd9a0"; g.lineWidth = 2; ring(a); g.stroke(); const f = 2 * Math.PI * (t - t0) / P + Math.PI / 2, px = x + Math.cos(f) * r(a), py = y + Math.sin(f) * r(a) * F; g.fillStyle = "#6fb7ff"; g.beginPath(); g.arc(px, py, 7, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.4; g.stroke(); }
        g.font = draw.font(13, 700); g.textAlign = "left"; g.fillStyle = "#9be7c4"; g.fillText("yaşıl: yaşayış zonası", 24, 706); g.textAlign = "right"; g.fillStyle = "#f3d3a2"; g.fillText(show ? `orbit: a = ${kit.fmt(a, 3)} a.v.` : "orbit: əvvəl enməni işarələyin", 524, 706);
    }
    return {sky, reticle, control, eyepiece, map, tint};
}
