// İstilik mühərrikinin rəsmləri: maşın zalı, şüşə silindr, porşen, sürgüqolu və nazimçarx,
// istilik mənbələri (ocaq, buz vannası, izolyasiya köynəyi), manometr, termometr, PV kağızı.
import {VLIM, pressure} from "./engine_model.js";

export const EG = {X0: 128, S: 3.7, Y0: 322, Y1: 492, CY: 407, WX: 575, WR: 96, BENCH: 612, PARK: {hot: 444, cold: 544, ins: 642}, DOCK: 232, SHELF: 216};
export const PV = {x0: 756, x1: 1160, y0: 134, y1: 548, V: 55};
export const pistonX = V => EG.X0 + V * EG.S;
export const headX = V => pistonX(V) + 110;
const BRASS = ["#5b3f14", "#c9a14a", "#fff0bf", "#b3842f", "#4a3210"];

export function createDraw(kit) {
    const {draw, fx} = kit;
    let bg = null;
    const metal = (g, x0, y0, x1, y1, cols = BRASS) => { const gr = g.createLinearGradient(x0, y0, x1, y1); cols.forEach((c, i) => gr.addColorStop(i / (cols.length - 1), c)); return gr; };
    const STEEL = ["#3d4852", "#aab7c2", "#f1f5f8", "#8795a1", "#2d363e"];
    const heat = T => fx.mix("#4f9fe0", "#ff7a2d", fx.clamp((T - 260) / 700, 0, 1));

    function hall(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d");
            const wall = b.createRadialGradient(330, 300, 60, 430, 330, 860); wall.addColorStop(0, "#38605a"); wall.addColorStop(0.5, "#234541"); wall.addColorStop(1, "#122725"); b.fillStyle = wall; b.fillRect(0, 0, W, EG.BENCH);
            b.strokeStyle = "rgba(0,0,0,.20)"; b.lineWidth = 2; for (let x = 60; x < W; x += 116) { b.beginPath(); b.moveTo(x, 0); b.lineTo(x, EG.BENCH); b.stroke(); b.strokeStyle = "rgba(255,255,255,.045)"; b.beginPath(); b.moveTo(x + 2, 0); b.lineTo(x + 2, EG.BENCH); b.stroke(); b.strokeStyle = "rgba(0,0,0,.20)"; }
            b.fillStyle = metal(b, 0, 68, 0, 82); b.fillRect(0, 70, W, 9);
            for (let x = 30; x < W; x += 116) { b.fillStyle = metal(b, x - 7, 0, x + 7, 0); draw.roundRect(b, x - 7, 62, 14, 25, 3); b.fill(); }
            // dəzgah və alt rəf
            const top = b.createLinearGradient(0, EG.BENCH, 0, EG.BENCH + 16); top.addColorStop(0, "#a9743f"); top.addColorStop(1, "#5d3a1c"); b.fillStyle = "#2a1a0d"; b.fillRect(0, EG.BENCH, W, H); b.fillStyle = top; b.fillRect(0, EG.BENCH, W, 15);
            b.strokeStyle = "rgba(255,220,170,.10)"; b.lineWidth = 1; for (let i = 0; i < 6; i++) { b.beginPath(); b.moveTo(0, EG.BENCH + 26 + i * 16); b.bezierCurveTo(300, EG.BENCH + 20 + i * 16, 700, EG.BENCH + 34 + i * 16, W, EG.BENCH + 25 + i * 16); b.stroke(); }
            b.fillStyle = "rgba(0,0,0,.3)"; b.fillRect(398, EG.SHELF + 12, 294, 9); b.fillStyle = metal(b, 0, EG.SHELF - 2, 0, EG.SHELF + 12, ["#c08a4e", "#8a5a2e", "#5d3a1c"]); draw.roundRect(b, 392, EG.SHELF - 2, 296, 13, 3); b.fill(); for (const x of [414, 660]) { b.fillStyle = metal(b, x - 4, 0, x + 4, 0); b.fillRect(x - 4, EG.SHELF + 11, 8, 18); }
            // silindrin dayaqları, nazimçarx dayağı
            for (const x of [118, 338]) { b.fillStyle = metal(b, x - 12, 0, x + 12, 0, STEEL); b.fillRect(x - 11, 494, 22, 118); b.fillStyle = "#26313a"; draw.roundRect(b, x - 26, 598, 52, 14, 3); b.fill(); }
            b.fillStyle = "#26313a"; b.beginPath(); b.moveTo(EG.WX - 16, EG.CY); b.lineTo(EG.WX + 16, EG.CY); b.lineTo(EG.WX + 54, EG.BENCH); b.lineTo(EG.WX - 54, EG.BENCH); b.closePath(); b.fill();
            b.strokeStyle = "rgba(255,255,255,.12)"; b.lineWidth = 2; b.stroke();
            // sürüngəcin rels istiqamətləndiricisi
            b.fillStyle = metal(b, 0, 432, 0, 444, STEEL); draw.roundRect(b, 236, 434, 232, 9, 3); b.fill(); b.fillRect(446, 440, 12, 172);
            // PV kağızı: taxta lövhə, mis sancaqlar
            b.fillStyle = "rgba(0,0,0,.4)"; draw.roundRect(b, 700, 98, 486, 506, 10); b.fill();
            b.fillStyle = metal(b, 694, 0, 1182, 0, ["#4c2f16", "#7a4e27", "#8a5a2e", "#6b431f", "#432812"]); draw.roundRect(b, 692, 90, 488, 506, 10); b.fill();
            const pap = b.createLinearGradient(704, 100, 1168, 584); pap.addColorStop(0, "#fbf4df"); pap.addColorStop(1, "#efe2bf"); b.fillStyle = pap; draw.roundRect(b, 704, 102, 464, 482, 3); b.fill();
            b.strokeStyle = "rgba(120,84,30,.14)"; b.lineWidth = 1; for (let i = 0; i <= 22; i++) { const x = PV.x0 + i * (PV.x1 - PV.x0) / 22; b.beginPath(); b.moveTo(x, PV.y0); b.lineTo(x, PV.y1); b.stroke(); } for (let i = 0; i <= 20; i++) { const y = PV.y0 + i * (PV.y1 - PV.y0) / 20; b.beginPath(); b.moveTo(PV.x0, y); b.lineTo(PV.x1, y); b.stroke(); }
            for (const x of [780, 1092]) { b.fillStyle = metal(b, 0, 82, 0, 112); draw.roundRect(b, x - 26, 86, 52, 22, 5); b.fill(); }
        }
        g.drawImage(bg, 0, 0, W, H);
    }

    function gauge(g, x, y, r, frac, label, value) {
        g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.arc(x + 3, y + 5, r + 7, 0, 6.283); g.fill();
        g.fillStyle = metal(g, x - r, y - r, x + r, y + r); g.beginPath(); g.arc(x, y, r + 7, 0, 6.283); g.fill();
        const f = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 4, x, y, r); f.addColorStop(0, "#fffdf6"); f.addColorStop(1, "#e6dcc3"); g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
        const a0 = Math.PI * 0.78, span = Math.PI * 1.44; g.strokeStyle = "#3b2c14";
        for (let i = 0; i <= 20; i++) { const a = a0 + span * i / 20, k = i % 5 ? 6 : 11; g.lineWidth = i % 5 ? 1 : 2; g.beginPath(); g.moveTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4)); g.lineTo(x + Math.cos(a) * (r - 4 - k), y + Math.sin(a) * (r - 4 - k)); g.stroke(); }
        g.font = draw.font(13, 700); g.textAlign = "center"; g.fillStyle = "#6b4f22"; g.fillText(label, x, y - r * 0.3); g.fillStyle = "#1f1608"; g.font = draw.font(14, 800); g.fillText(value, x, y + r * 0.72);
        const a = a0 + span * fx.clamp(frac, 0, 1.02); g.strokeStyle = "#b91c1c"; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); g.moveTo(x - Math.cos(a) * 10, y - Math.sin(a) * 10); g.lineTo(x + Math.cos(a) * (r - 14), y + Math.sin(a) * (r - 14)); g.stroke(); g.lineCap = "butt"; g.fillStyle = "#3b2c14"; g.beginPath(); g.arc(x, y, 5, 0, 6.283); g.fill();
    }
    function instruments(g, s) {
        const p = pressure(s.V, s.T); g.strokeStyle = metal(g, 160, 0, 174, 0); g.lineWidth = 8; g.beginPath(); g.moveTo(167, 230); g.lineTo(167, EG.Y0 - 6); g.stroke();
        let pm = 1000; while (p > pm) pm *= 2;
        gauge(g, 167, 178, 56, p / pm, "kPa", kit.fmt(p, 0)); let tm = 1000; while (s.T > tm) tm += 1000; gauge(g, 320, 178, 56, s.T / tm, "K", kit.fmt(s.T, 0));
    }

    /** Qaz: normallaşdırılmış mövqeli zərrəciklər (u, v ∈ 0…1), sürət ~√T. */
    function cylinder(g, s, dots, spark) {
        const x1 = pistonX(s.V), {X0, Y0, Y1} = EG, col = heat(s.T), h = Y1 - Y0;
        g.fillStyle = "rgba(210,236,240,.07)"; g.fillRect(X0, Y0, 222, h);
        const dens = fx.clamp(0.16 + 3.2 / s.V, 0.16, 0.62), gas = g.createLinearGradient(0, Y0, 0, Y1); gas.addColorStop(0, fx.rgba(col, dens * 0.6)); gas.addColorStop(0.5, fx.rgba(col, dens)); gas.addColorStop(1, fx.rgba(col, dens * 0.7)); g.fillStyle = gas; g.fillRect(X0, Y0, x1 - X0, h);
        if (spark > 0) { const gr = g.createRadialGradient(X0 + 8, EG.CY, 0, X0 + 8, EG.CY, 130); gr.addColorStop(0, `rgba(255,255,235,${spark})`); gr.addColorStop(0.3, `rgba(255,190,70,${spark * 0.8})`); gr.addColorStop(1, "rgba(255,120,30,0)"); g.save(); g.beginPath(); g.rect(X0, Y0, x1 - X0, h); g.clip(); g.fillStyle = gr; g.fillRect(X0, Y0, 150, h); g.restore(); }
        const c = fx.mix(col, "#ffffff", 0.55), w = Math.max(1, x1 - X0 - 8); g.fillStyle = c;
        for (const d of dots) { g.beginPath(); g.arc(X0 + 4 + d.u * w, Y0 + 5 + d.v * (h - 10), 3, 0, 6.283); g.fill(); }
    }
    function glass(g) {
        const {X0, Y0, Y1} = EG, w = 226;
        g.fillStyle = metal(g, X0 - 26, 0, X0, 0, STEEL); draw.roundRect(g, X0 - 24, Y0 - 14, 24, Y1 - Y0 + 28, 5); g.fill();
        for (const y of [Y0 - 7, Y1]) { const gr = g.createLinearGradient(0, y, 0, y + 7); gr.addColorStop(0, "rgba(225,245,250,.75)"); gr.addColorStop(1, "rgba(130,175,190,.45)"); g.fillStyle = gr; g.fillRect(X0, y, w, 7); }
        g.fillStyle = "rgba(255,255,255,.20)"; g.fillRect(X0 + 6, Y0 + 14, w - 16, 9); g.fillStyle = "rgba(255,255,255,.09)"; g.fillRect(X0 + 6, Y0 + 28, w - 16, 18);
        g.strokeStyle = "rgba(230,245,250,.55)"; g.lineWidth = 1; g.font = draw.font(13, 700);
        for (let v = 0; v <= 55; v += 5) { const x = X0 + v * EG.S, big = v % 10 === 0; g.beginPath(); g.moveTo(x, Y1 - 1); g.lineTo(x, Y1 - (big ? 14 : 8)); g.stroke(); }
        g.fillStyle = metal(g, X0 + w, 0, X0 + w + 14, 0); draw.roundRect(g, X0 + w - 2, Y0 - 16, 14, 32, 3); g.fill(); draw.roundRect(g, X0 + w - 2, Y1 - 14, 14, 32, 3); g.fill();
    }
    function piston(g, V, {manual, hovered, active, crank, R, load}) {
        const x = pistonX(V), hx = headX(V), y = EG.CY;
        g.fillStyle = metal(g, 0, y - 9, 0, y + 9, STEEL); g.fillRect(x + 20, y - 8, hx - x - 20, 16);
        g.fillStyle = metal(g, 0, EG.Y0, 0, EG.Y1); draw.roundRect(g, x, EG.Y0 + 1, 26, EG.Y1 - EG.Y0 - 2, 4); g.fill(); g.fillStyle = "rgba(40,24,4,.55)"; g.fillRect(x + 5, EG.Y0 + 1, 3, EG.Y1 - EG.Y0 - 2); g.fillRect(x + 12, EG.Y0 + 1, 3, EG.Y1 - EG.Y0 - 2);
        if (load) { g.fillStyle = metal(g, x + 26, 0, x + 62, 0, STEEL); for (let i = 0; i < 3; i++) { draw.roundRect(g, x + 30 + i * 12, y - 42 + i * 4, 10, 84 - i * 8, 3); g.fill(); } }
        if (!manual) {
            const px = EG.WX - R * Math.cos(crank), py = y - R * Math.sin(crank); g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 15; g.lineCap = "round"; g.beginPath(); g.moveTo(hx + 2, y + 4); g.lineTo(px + 2, py + 4); g.stroke();
            g.strokeStyle = "#93a1ad"; g.lineWidth = 13; g.beginPath(); g.moveTo(hx, y); g.lineTo(px, py); g.stroke(); g.strokeStyle = "#e5ebf0"; g.lineWidth = 3; g.beginPath(); g.moveTo(hx, y - 2); g.lineTo(px, py - 2); g.stroke(); g.lineCap = "butt";
            for (const [a, b, r] of [[hx, y, 13], [px, py, 12]]) { g.fillStyle = metal(g, a - r, b - r, a + r, b + r); g.beginPath(); g.arc(a, b, r, 0, 6.283); g.fill(); g.fillStyle = "#2d2008"; g.beginPath(); g.arc(a, b, 4, 0, 6.283); g.fill(); }
            return;
        }
        const k = g.createRadialGradient(hx - 7, y - 9, 2, hx, y, 25); k.addColorStop(0, "#ffd9c2"); k.addColorStop(0.4, hovered || active ? "#f0683a" : "#d1492a"); k.addColorStop(1, "#7a1f10"); g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.arc(hx + 2, y + 5, 24, 0, 6.283); g.fill(); g.fillStyle = k; g.beginPath(); g.arc(hx, y, 23, 0, 6.283); g.fill();
        g.strokeStyle = "#fff"; g.lineWidth = 2.4; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(hx + d * 5, y - 6); g.lineTo(hx + d * 12, y); g.lineTo(hx + d * 5, y + 6); g.stroke(); }
        if (hovered || active) draw.tag(g, `V = ${kit.fmt(V, 1)} L`, hx, y - 44, {bg: "#3b1a0a", color: "#ffe4d2", size: 15, border: "rgba(255,190,150,.5)"});
    }
    function flywheel(g, crank, on) {
        const {WX: x, CY: y, WR: r} = EG; g.save(); g.translate(x, y); g.globalAlpha = on ? 1 : 0.55;
        g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.arc(4, 8, r, 0, 6.283); g.arc(4, 8, r - 20, 6.283, 0, true); g.fill();
        g.rotate(crank); g.strokeStyle = "#7f1d1d"; g.lineWidth = 10; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; g.beginPath(); g.moveTo(Math.cos(a) * 14, Math.sin(a) * 14); g.lineTo(Math.cos(a) * (r - 14), Math.sin(a) * (r - 14)); g.stroke(); }
        g.rotate(-crank); g.fillStyle = metal(g, -r, -r, r, r, ["#4c0f0f", "#a32a22", "#d9604c", "#8c1f1b", "#3f0c0c"]); g.beginPath(); g.arc(0, 0, r, 0, 6.283); g.arc(0, 0, r - 17, 6.283, 0, true); g.fill(); g.strokeStyle = "#d9b45c"; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, r - 8, 0, 6.283); g.stroke();
        g.fillStyle = metal(g, -18, -18, 18, 18); g.beginPath(); g.arc(0, 0, 17, 0, 6.283); g.fill(); g.restore();
    }

    // ── istilik mənbələri (x — mərkəz, y — dib) ──────────────────────────
    function hot(g, x, y, t, T, on) {
        const w = on ? 150 : 88; g.fillStyle = metal(g, x - w / 2, 0, x + w / 2, 0, ["#3a2110", "#a65a25", "#f0a265", "#96501f", "#331c0c"]); draw.roundRect(g, x - w / 2, y - 42, w, 42, 7); g.fill();
        g.fillStyle = "#1c1008"; draw.roundRect(g, x - 34, y - 33, 68, 23, 4); g.fill(); g.font = draw.font(14, 800); g.textAlign = "center"; g.fillStyle = "#fdba74"; g.fillText(`${kit.fmt(T, 0)} K`, x, y - 16);
        const n = on ? 5 : 3, hh = on ? 62 : 26;
        for (let i = 0; i < n; i++) { const fx0 = x + (i - (n - 1) / 2) * (on ? 28 : 22), h = hh * (0.85 + 0.15 * Math.sin(t * 13 + i * 2.1)), sw = Math.sin(t * 9 + i * 1.7) * 3;
            g.fillStyle = "#2a1a0c"; g.fillRect(fx0 - 7, y - 50, 14, 9);
            for (const [k, c0, c1] of [[1, "rgba(255,120,30,.75)", "rgba(255,90,20,0)"], [0.55, "rgba(255,236,160,.95)", "rgba(255,190,70,.1)"]]) { const gr = g.createLinearGradient(0, y - 48, 0, y - 48 - h * k); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.beginPath(); g.moveTo(fx0 - 10 * k, y - 48); g.quadraticCurveTo(fx0 - 12 * k, y - 48 - h * k * 0.5, fx0 + sw, y - 48 - h * k); g.quadraticCurveTo(fx0 + 12 * k, y - 48 - h * k * 0.5, fx0 + 10 * k, y - 48); g.closePath(); g.fill(); } }
    }
    function cold(g, x, y, T, on) {
        const w = on ? 196 : 92, h = on ? 100 : 60, n = on ? 7 : 4;
        for (let i = 0; i < n; i++) { const s = on ? 27 : 21, ix = x - w / 2 + 12 + i * (w - 24 - s) / (n - 1), iy = y - h - 4 + (i % 2) * 6; g.save(); g.translate(ix + s / 2, iy + s / 2); g.rotate((i % 3 - 1) * 0.22); const gr = g.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2); gr.addColorStop(0, "#f4fcff"); gr.addColorStop(1, "#8fc9e6"); g.fillStyle = gr; draw.roundRect(g, -s / 2, -s / 2, s, s, 5); g.fill(); g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.5; g.stroke(); g.restore(); }
        g.fillStyle = metal(g, x - w / 2, 0, x + w / 2, 0, ["#23495f", "#5c9dbd", "#d3ecf6", "#4d8bab", "#1f4256"]); draw.roundRect(g, x - w / 2, y - h + 22, w, h - 22, 8); g.fill(); g.fillStyle = "#0b2230"; draw.roundRect(g, x - 34, y - 31, 68, 23, 4); g.fill(); g.font = draw.font(14, 800); g.textAlign = "center"; g.fillStyle = "#a5dcf5"; g.fillText(`${kit.fmt(T, 0)} K`, x, y - 14);
    }
    const quilt = (g, x, y, w, h) => { g.fillStyle = metal(g, 0, y, 0, y + h, ["#7c6a4c", "#d9c69c", "#efe2c0", "#b9a577", "#6c5a3c"]); draw.roundRect(g, x, y, w, h, 8); g.fill(); g.strokeStyle = "rgba(80,60,25,.5)"; g.lineWidth = 1.2; for (let i = 14; i < w; i += 20) { g.beginPath(); g.moveTo(x + i, y + 2); g.lineTo(x + i, y + h - 2); g.stroke(); } };
    function ins(g, x, y, on) {
        if (on) { quilt(g, EG.X0 - 40, EG.Y0 - 36, 278, 30); quilt(g, EG.X0 - 40, EG.Y1 + 7, 278, 30); quilt(g, EG.X0 - 46, EG.Y0 - 14, 24, EG.Y1 - EG.Y0 + 28); return; }
        quilt(g, x - 46, y - 62, 92, 62); g.fillStyle = "rgba(60,44,16,.92)"; draw.roundRect(g, x - 41, y - 42, 82, 23, 4); g.fill(); g.font = draw.font(13, 800); g.textAlign = "center"; g.fillStyle = "#f7ecce"; g.fillText("izolyasiya", x, y - 26);
    }
    /** Mənbədən qaza (dir = 1) və ya qazdan mənbəyə (−1) istilik oxları. */
    function flow(g, dir, t, k) {
        g.lineWidth = 3.5; g.lineCap = "round"; const c = dir > 0 ? "255,170,80" : "150,215,250";
        for (let i = 0; i < 4; i++) { const u = (t * 1.3 + i * 0.25) % 1, x = 170 + i * 42, y = dir > 0 ? 505 - u * 46 : 459 + u * 46; g.strokeStyle = `rgba(${c},${Math.min(1, k) * Math.sin(Math.PI * u)})`; g.beginPath(); g.moveTo(x - 9, y + 8 * dir); g.lineTo(x, y); g.lineTo(x + 9, y + 8 * dir); g.stroke(); } g.lineCap = "butt";
    }

    // ── PV kağızı ──────────────────────────────────────────────────────────
    const INK = {hot: "#c2410c", spark: "#c2410c", cold: "#0369a1", ins: "#3f3f46", regen: "#7e22ce", bar: "#7e22ce", vol: "#7e22ce"};
    function paper(g, o) {
        const X = V => PV.x0 + V / PV.V * (PV.x1 - PV.x0), Y = p => PV.y1 - p / o.pmax * (PV.y1 - PV.y0);
        g.strokeStyle = "#3b2c14"; g.lineWidth = 2; g.beginPath(); g.moveTo(PV.x0, PV.y0 - 8); g.lineTo(PV.x0, PV.y1); g.lineTo(PV.x1 + 4, PV.y1); g.stroke();
        g.font = draw.font(13, 600); g.fillStyle = "#4a3818"; g.textAlign = "center"; for (let v = 10; v <= 50; v += 10) g.fillText(String(v), X(v), PV.y1 + 17); g.textAlign = "right"; for (let i = 1; i <= 4; i++) g.fillText(kit.fmt(o.pmax * i / 4, o.pmax < 400 ? 1 : 0), PV.x0 - 6, Y(o.pmax * i / 4) + 4);
        g.font = draw.font(14, 800); g.textAlign = "right"; g.fillText("V, L", PV.x1, PV.y1 + 31); g.textAlign = "left"; g.fillText("p, kPa", 712, 119);
        g.save(); g.beginPath(); g.rect(PV.x0, PV.y0 - 6, PV.x1 - PV.x0 + 4, PV.y1 - PV.y0 + 6); g.clip();
        const curve = fn => { g.beginPath(); let on = false; for (let v = VLIM[0]; v <= 55; v += 0.6) { const y = Y(fn(v)); if (y < PV.y0 - 40) continue; if (on) g.lineTo(X(v), y); else { g.moveTo(X(v), y); on = true; } } g.stroke(); };
        g.setLineDash([6, 6]); g.lineWidth = 1.3; for (const [T, c] of o.guides) { g.strokeStyle = c; curve(v => pressure(v, T)); } g.setLineDash([2, 5]); g.lineWidth = 1.5; if (o.adiabat) { g.strokeStyle = "rgba(63,63,70,.75)"; curve(o.adiabat); } g.setLineDash([]);
        if (o.fill?.length > 3) { g.beginPath(); o.fill.forEach((q, i) => (i ? g.lineTo(X(q.V), Y(pressure(q.V, q.T))) : g.moveTo(X(q.V), Y(pressure(q.V, q.T))))); g.closePath(); g.fillStyle = o.fillColor; g.fill(); }
        g.lineWidth = 3; g.lineJoin = "round"; let k = null;
        for (let i = 1; i < o.path.length; i++) { const a = o.path[i - 1], b = o.path[i]; if (b.k !== k) { if (k) g.stroke(); k = b.k; g.strokeStyle = INK[k] || "#3f3f46"; g.beginPath(); g.moveTo(X(a.V), Y(pressure(a.V, a.T))); } g.lineTo(X(b.V), Y(pressure(b.V, b.T))); } if (k) g.stroke();
        if (o.start) { const x = X(o.start.V0), y = Y(pressure(o.start.V0, o.start.T0)); g.strokeStyle = "#15803d"; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 10, 0, 6.283); g.stroke(); }
        const x = X(o.s.V), y = Y(pressure(o.s.V, o.s.T)); g.fillStyle = "#b91c1c"; g.beginPath(); g.arc(x, y, 6.5, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); g.restore();
        g.font = draw.font(13, 700); o.guides.forEach(([T, c, name], i) => { g.fillStyle = c; g.textAlign = "right"; g.fillText(`${name} = ${kit.fmt(T, 0)} K`, PV.x1 - 4, PV.y0 + 14 + i * 19); });
        if (o.title) { g.fillStyle = "#4a3818"; g.font = draw.font(15, 800); g.textAlign = "center"; g.fillText(o.title, (PV.x0 + PV.x1) / 2 - 20, 122); }
    }
    function plates(g, list) { list.forEach(([n, v, c], i) => { const x = 24 + i * 292; g.fillStyle = metal(g, 0, 632, 0, 708); draw.roundRect(g, x, 634, 276, 72, 8); g.fill(); g.fillStyle = "#14100a"; draw.roundRect(g, x + 7, 658, 262, 41, 5); g.fill(); g.font = draw.font(13, 800); g.textAlign = "center"; g.fillStyle = "#2b1c06"; g.fillText(n, x + 138, 652); g.font = "700 24px ui-monospace, Menlo, monospace"; g.textAlign = "right"; g.fillStyle = c; g.fillText(v, x + 254, 687); }); }
    return {hall, instruments, cylinder, glass, piston, flywheel, hot, cold, ins, flow, paper, plates};
}
