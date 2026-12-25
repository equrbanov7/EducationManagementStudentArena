// RLC dövrə · səhnə: elektronika masası, generator, iki kanallı ossiloqraf, montaj lövhəsi, hissələr və zond.
import * as M from "./rob_rlc_model.js";

export const GEN = {x: 18, y: 84, w: 440, h: 232}, DIAL = {x: 118, y: 226, r: 58}, SCOPE = {x: 476, y: 84, w: 706, h: 420}, SCR = {x: 496, y: 104, w: 560, h: 336};
export const BOARD = {x: 18, y: 520, w: 1164, h: 188}, SLOT = {L: 330, C: 600, R: 870}, PY = 628, TRAY = {L: 92, C: 236, R: 376}, TY = 420;
export const fToA = f => -2.4 + Math.log(f / M.FMIN) / Math.log(M.FMAX / M.FMIN) * 4.8, aToF = a => M.FMIN * Math.pow(M.FMAX / M.FMIN, (a + 2.4) / 4.8);
export const rToA = r => -2.4 + Math.log(r / M.RMIN) / Math.log(M.RMAX / M.RMIN) * 4.8, aToR = a => M.RMIN * Math.pow(M.RMAX / M.RMIN, (a + 2.4) / 4.8);
export const WAVES = [{id: "sine", label: "Sinus"}, {id: "square", label: "Düzbucaqlı"}, {id: "mix", label: "Siqnal + küy"}];
export const waveBox = i => ({x: 204 + i * 82, y: 240, w: 76, h: 52});

export function createScene(kit, W, H) {
    const {draw, fx} = kit, back = document.createElement("canvas"); back.width = W * 1.5; back.height = H * 1.5;
    const metal = (g, x, y, w, h, a, b, r = 14) => { const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, a); s.addColorStop(1, b); g.fillStyle = "rgba(0,0,0,.32)"; draw.roundRect(g, x + 3, y + 7, w, h, r); g.fill(); g.fillStyle = s; draw.roundRect(g, x, y, w, h, r); g.fill(); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1.4; g.stroke(); };
    paint(back.getContext("2d"));
    function paint(g) {
        g.scale(1.5, 1.5); const w = g.createLinearGradient(0, 0, 0, 330); w.addColorStop(0, "#33464d"); w.addColorStop(1, "#4c6268"); g.fillStyle = w; g.fillRect(0, 0, W, 340);
        g.fillStyle = "rgba(10,18,22,.35)"; for (let y = 16; y < 330; y += 22) for (let x = 14; x < W; x += 22) { g.beginPath(); g.arc(x, y, 2.4, 0, 6.283); g.fill(); }
        const b = g.createLinearGradient(0, 330, 0, H); b.addColorStop(0, "#b98a5a"); b.addColorStop(0.08, "#a87848"); b.addColorStop(1, "#75502d"); g.fillStyle = b; g.fillRect(0, 330, W, H); g.strokeStyle = "rgba(70,42,18,.22)"; g.lineWidth = 1.2; for (let i = 0; i < 34; i++) { const y = 338 + i * 11.4; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= W; x += 40) g.lineTo(x, y + 2.6 * Math.sin(x * 0.011 + i * 1.7) + 1.4 * Math.sin(x * 0.03 + i)); g.stroke(); }
        // hissələr qutusu
        metal(g, 18, 334, 440, 170, "#3a474d", "#273237"); for (let i = 0; i < 3; i++) { const q = g.createLinearGradient(0, 346, 0, 492); q.addColorStop(0, "#141c20"); q.addColorStop(1, "#2c383e"); g.fillStyle = q; draw.roundRect(g, 30 + i * 142, 346, 132, 146, 9); g.fill(); }
        // generator
        metal(g, GEN.x, GEN.y, GEN.w, GEN.h, "#eef1ee", "#b9c1bc"); g.fillStyle = "#2f5f6c"; draw.roundRect(g, GEN.x, GEN.y, GEN.w, 12, 6); g.fill();
        g.strokeStyle = "#54656b"; for (let i = 0; i <= 30; i++) { const a = -2.4 + i / 30 * 4.8 - Math.PI / 2, big = i % 10 === 0; g.lineWidth = big ? 3 : 1.5; g.beginPath(); g.moveTo(DIAL.x + Math.cos(a) * 65, DIAL.y + Math.sin(a) * 65); g.lineTo(DIAL.x + Math.cos(a) * (big ? 76 : 71), DIAL.y + Math.sin(a) * (big ? 76 : 71)); g.stroke(); }
        // ossiloqraf
        metal(g, SCOPE.x, SCOPE.y, SCOPE.w, SCOPE.h, "#dfe4e6", "#a5b0b5", 18); g.fillStyle = "#1a2226"; draw.roundRect(g, SCR.x - 10, SCR.y - 10, SCR.w + 20, SCR.h + 20, 14); g.fill();
        const s = g.createRadialGradient(SCR.x + SCR.w / 2, SCR.y + SCR.h / 2, 60, SCR.x + SCR.w / 2, SCR.y + SCR.h / 2, 380); s.addColorStop(0, "#0d2a26"); s.addColorStop(1, "#061210"); g.fillStyle = s; g.fillRect(SCR.x, SCR.y, SCR.w, SCR.h);
        g.strokeStyle = "rgba(140,220,195,.2)"; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 10; i++) { g.moveTo(SCR.x + i * 56, SCR.y); g.lineTo(SCR.x + i * 56, SCR.y + SCR.h); } for (let i = 0; i <= 6; i++) { g.moveTo(SCR.x, SCR.y + i * 56); g.lineTo(SCR.x + SCR.w, SCR.y + i * 56); } g.stroke(); g.strokeStyle = "rgba(140,220,195,.45)"; g.beginPath(); g.moveTo(SCR.x, SCR.y + SCR.h / 2); g.lineTo(SCR.x + SCR.w, SCR.y + SCR.h / 2); g.moveTo(SCR.x + SCR.w / 2, SCR.y); g.lineTo(SCR.x + SCR.w / 2, SCR.y + SCR.h); g.stroke();
        // montaj lövhəsi
        metal(g, BOARD.x, BOARD.y, BOARD.w, BOARD.h, "#fbfaf4", "#dcdacd", 12); g.fillStyle = "#c9493a"; g.fillRect(BOARD.x + 16, BOARD.y + 11, BOARD.w - 32, 2.4); g.fillStyle = "#3b6fae"; g.fillRect(BOARD.x + 16, BOARD.y + BOARD.h - 14, BOARD.w - 32, 2.4);
        g.fillStyle = "rgba(60,62,56,.4)"; for (const y of [BOARD.y + 24, BOARD.y + BOARD.h - 26]) for (let x = 40; x < 1170; x += 18) g.fillRect(x, y, 5, 5); g.fillStyle = "rgba(60,62,56,.17)"; for (let y = BOARD.y + 46; y < BOARD.y + 150; y += 18) for (let x = 40; x < 1170; x += 18) g.fillRect(x, y, 5, 5);
    }
    const wire = (g, pts, color, w = 6) => { g.lineCap = "round"; g.lineJoin = "round"; const line = () => { g.beginPath(); pts.forEach((p, i) => (i ? (p.length > 2 ? g.bezierCurveTo(...p) : g.lineTo(p[0], p[1])) : g.moveTo(p[0], p[1]))); g.stroke(); }; g.strokeStyle = "rgba(0,0,0,.28)"; g.lineWidth = w + 3; line(); g.strokeStyle = color; g.lineWidth = w; line(); g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = w * 0.25; line(); };
    function knob(g, x, y, r, a, hot, color = "#33434b") {
        g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.arc(x + 2, y + 5, r + 2, 0, 6.283); g.fill(); const q = g.createRadialGradient(x - r * 0.4, y - r * 0.5, 2, x, y, r); q.addColorStop(0, fx.mix(color, "#ffffff", hot ? 0.55 : 0.35)); q.addColorStop(1, color); g.fillStyle = q; g.beginPath(); for (let i = 0; i < 48; i++) { const b = i / 48 * 6.283 + a, k = i % 2 ? r : r * 0.965; g.lineTo(x + Math.cos(b) * k, y + Math.sin(b) * k); } g.closePath(); g.fill();
        g.strokeStyle = "#ffd34d"; g.lineWidth = Math.max(4, r * 0.09); g.lineCap = "round"; const b = a - Math.PI / 2; g.beginPath(); g.moveTo(x + Math.cos(b) * r * 0.5, y + Math.sin(b) * r * 0.5); g.lineTo(x + Math.cos(b) * r * 0.86, y + Math.sin(b) * r * 0.86); g.stroke();
    }
    function generator(g, o, k, hot) {
        knob(g, DIAL.x, DIAL.y, DIAL.r, fToA(o.f), hot); draw.lcd(g, 214, 116, 226, 52, o.wave === "mix" ? "1 k + 20 kHz" : o.fText, {color: "#ffcf6b", bg: "#231a08"});
        g.textAlign = "left"; g.font = draw.font(k > 1 ? 20 : 14, 700); g.fillStyle = "#2c3a40"; g.fillText(k > 1 ? "Generator, 1 V" : "Generator · amplitud 1 V", 206, k > 1 ? 210 : 206); g.textAlign = "center"; g.fillText("Tezlik", DIAL.x, 134 - (k > 1 ? 2 : 0));
        WAVES.forEach((w, i) => { const b = waveBox(i), on = o.wave === w.id; g.fillStyle = on ? "#1f6f86" : "#f7f9f8"; draw.roundRect(g, b.x, b.y, b.w, b.h, 9); g.fill(); g.strokeStyle = "#71838a"; g.lineWidth = 1.4; g.stroke(); g.strokeStyle = on ? "#fff" : "#33434b"; g.lineWidth = 3; g.lineJoin = "round"; g.beginPath(); for (let q = 0; q <= 48; q++) { const p = q / 48 * 12.566, v = i === 0 ? Math.sin(p) : i === 1 ? (Math.sin(p + 0.01) > 0 ? 1 : -1) : Math.sin(p) * 0.8 + 0.4 * Math.sin(p * 9); g.lineTo(b.x + 13 + q * 1.05, b.y + 26 - v * 11); } g.stroke(); });
    }
    const nice = v => { const e = 10 ** Math.floor(Math.log10(v)), m = v / e; return (m <= 1.0001 ? 1 : m <= 2.0001 ? 2 : m <= 5.0001 ? 5 : 10) * e; };
    const unit = (v, u) => (v >= 1 ? `${kit.fmt(v)} ${u}` : v >= 1e-3 ? `${kit.fmt(Number((v * 1e3).toPrecision(3)))} m${u}` : `${kit.fmt(Number((v * 1e6).toPrecision(3)))} µ${u}`);
    /** Miqyas seçimi: 1-2-5 sırası ilə vaxt və gərginlik bölgüsü. */
    function scales(wave, f, ub) { const span = wave === "mix" ? 0.0025 : 2.6 / f; return {tdiv: nice(span / 10), v1: 0.5, v2: nice(Math.max(1e-3, ub) / 2.7)}; }
    function scope(g, o, k, t) {
        const {x, y, w, h} = SCR, mid = y + h / 2; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        const line = (arr, div, color, wide) => { const p = () => { g.beginPath(); for (let i = 0; i < arr.length; i++) { const px = x + i / (arr.length - 1) * w, py = mid - arr[i] / div * 56; i ? g.lineTo(px, py) : g.moveTo(px, py); } }; g.lineJoin = "round"; p(); g.strokeStyle = fx.rgba(color, 0.2); g.lineWidth = wide * 3.4; g.stroke(); p(); g.strokeStyle = color; g.lineWidth = wide; g.stroke(); };
        if (o.live) { line(o.tr.a, o.sc.v1, "#ffd95e", k > 1 ? 5 : 2.8); line(o.tr.b, o.sc.v2, "#63e0ff", k > 1 ? 6 : 3.4); const sx = x + (t * 0.8 % 1) * w; const q = g.createLinearGradient(sx - 60, 0, sx, 0); q.addColorStop(0, "rgba(190,255,235,0)"); q.addColorStop(1, "rgba(190,255,235,.12)"); g.fillStyle = q; g.fillRect(sx - 60, y, 60, h); }
        else { line(new Float32Array(120).map((_, i) => 0.02 * Math.sin(i * 9.1 + t * 40)), 0.5, "#63e0ff", 3); g.fillStyle = "#bfe8dc"; g.font = draw.font(20 * (k > 1 ? 1.5 : 1), 700); g.textAlign = "center"; g.fillText("Dövrə açıqdır: siqnal yoxdur", x + w / 2, mid - 40); } g.restore();
        const s = 15 * k; if (o.live) { g.font = draw.font(s, 700); g.textAlign = "left"; g.fillStyle = "rgba(4,14,12,.72)"; g.fillRect(x, y, w, s * 1.7); g.fillRect(x, y + h - s * 1.7, w, s * 1.7); g.fillStyle = "#ffd95e"; g.fillText(`K1 ${k > 1 ? "" : "generator "}${unit(o.sc.v1, "V")}/böl`, x + 10, y + s * 1.2); g.textAlign = "right"; g.fillStyle = "#63e0ff"; g.fillText(`K2 ${k > 1 ? "" : "zond "}${unit(o.sc.v2, "V")}/böl`, x + w - 10, y + s * 1.2); g.textAlign = "left"; g.fillStyle = "#c9efe4"; g.fillText(`${unit(o.sc.tdiv, "s")}/böl`, x + 10, y + h - s * 0.55); g.textAlign = "right"; g.fillText(o.note, x + w - 10, y + h - s * 0.55); }
        const cx = SCOPE.x + SCOPE.w - 54; [["K1", "#ffd95e", 190], ["K2", "#63e0ff", 330]].forEach(([n, c, cy]) => { g.fillStyle = "#6d7a80"; g.beginPath(); g.arc(cx, cy, 25, 0, 6.283); g.fill(); g.fillStyle = "#e7ecee"; g.beginPath(); g.arc(cx, cy, 18, 0, 6.283); g.fill(); g.fillStyle = "#232c30"; g.beginPath(); g.arc(cx, cy, 9, 0, 6.283); g.fill(); g.fillStyle = "#22313a"; g.font = draw.font(18 * (k > 1 ? 1.4 : 1), 800); g.textAlign = "center"; g.fillText(n, cx, cy - 36); g.fillStyle = c; g.fillRect(cx - 14, cy + 32, 28, 5); });
        g.fillStyle = "#33434b"; g.font = draw.font(16 * (k > 1 ? 1.35 : 1), 800); g.textAlign = "left"; g.fillText("Ossiloqraf · 100 MHz", SCR.x, SCOPE.y + SCOPE.h - 24);
    }
    function part(g, kind, x, y, o, hot) {
        g.save(); g.translate(x, y); g.scale(o.s ?? 1, o.s ?? 1); g.strokeStyle = "#b8c0c4"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(-66, 0); g.lineTo(66, 0); g.stroke(); g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.ellipse(0, 34, 52, 7, 0, 0, 6.283); g.fill();
        if (kind === "L") { const q = g.createLinearGradient(0, -26, 0, 26); q.addColorStop(0, "#565c60"); q.addColorStop(1, "#23282b"); g.fillStyle = q; draw.roundRect(g, -50, -9, 100, 18, 5); g.fill(); const n = [8, 11, 14][o.li]; for (let i = 0; i < n; i++) { const cx = -42 + 84 * i / (n - 1), c = g.createLinearGradient(0, -27, 0, 27); c.addColorStop(0, "#ffc48a"); c.addColorStop(0.5, "#c46a2a"); c.addColorStop(1, "#6f3412"); g.fillStyle = c; g.beginPath(); g.ellipse(cx, 0, 84 / n * 0.62, 27, 0.14, 0, 6.283); g.fill(); } }
        else if (kind === "C") { const h = [21, 25, 30][o.ci], q = g.createLinearGradient(0, -h, 0, h); q.addColorStop(0, "#f26a4c"); q.addColorStop(1, "#a62f1a"); g.fillStyle = q; draw.roundRect(g, -34, -h, 68, h * 2, 9); g.fill(); g.fillStyle = "rgba(255,255,255,.25)"; draw.roundRect(g, -28, -h + 4, 56, 7, 4); g.fill(); g.font = draw.font(17, 800); g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(["103", "473", "224"][o.ci], 0, 9); }
        else { g.fillStyle = "#2b63ad"; draw.roundRect(g, -36, -36, 72, 72, 9); g.fill(); g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1.5; g.stroke(); knob(g, 0, 0, 28, rToA(o.R), hot, "#f0ede4"); }
        g.restore();
    }
    function wires(g, placed, t, amp, f) {
        const y = PY, on = k => placed[k]; wire(g, [[410, 300], [410, 316, 474, 330, 470, 420], [462, 510, 120, 470, 110, 560], [110, y - 0]], "#c9402f"); wire(g, [[110, y], [SLOT.L - 70, y]], "#c9402f"); for (const [a, b] of [["L", "C"], ["C", "R"]]) wire(g, [[SLOT[a] + 70, y], [SLOT[b] - 70, y]], "#e0a82e"); wire(g, [[SLOT.R + 70, y], [1090, y], [1090, BOARD.y + BOARD.h - 24]], "#25323a");
        for (const k of ["L", "C", "R"]) if (!on(k)) { g.setLineDash([8, 7]); g.strokeStyle = "#1f6f86"; g.lineWidth = 2.5; g.fillStyle = "rgba(31,111,134,.08)"; draw.roundRect(g, SLOT[k] - 62, y - 42, 124, 84, 12); g.fill(); g.stroke(); g.setLineDash([]); g.font = draw.font(20, 800); g.fillStyle = "#1f6f86"; g.textAlign = "center"; g.fillText({L: "L", C: "C", R: "R"}[k], SLOT[k], y + 7); }
        if (amp > 0) { g.fillStyle = "#fff2b0"; const sway = Math.sin(t * 3.2) * Math.min(26, 5 + amp * 26); for (const [a, b] of [[126, 250], [410, 520], [680, 790], [950, 1080]]) for (let q = a + 14; q < b - 6; q += 26) { g.beginPath(); g.arc(fx.clamp(q + sway, a, b), y, 4, 0, 6.283); g.fill(); } }
    }
    function probe(g, x, hot, k) {
        const cx = SCOPE.x + SCOPE.w - 54; wire(g, [[cx, 330], [cx + 26, 420, 1150, 520, x + 130, 535], [x + 90, 540, x + 30, 530, x, 556]], "#2c9fc4", 5);
        for (const s of [-1, 1]) { g.strokeStyle = s < 0 ? "#2c9fc4" : "#25323a"; g.lineWidth = 5; g.beginPath(); g.moveTo(x, 560); g.quadraticCurveTo(x + s * 46, 566, x + s * 52, PY - 16); g.stroke(); g.fillStyle = s < 0 ? "#2c9fc4" : "#25323a"; g.beginPath(); g.moveTo(x + s * 52 - 7, PY - 24); g.lineTo(x + s * 52 + 7, PY - 24); g.lineTo(x + s * 52 + 2, PY - 1); g.lineTo(x + s * 52 - 2, PY - 1); g.fill(); }
        g.fillStyle = hot ? "#8be6ff" : "#53cdf0"; g.strokeStyle = "#0e4256"; g.lineWidth = 2; draw.roundRect(g, x - 32, 540, 64, 32, 10); g.fill(); g.stroke(); g.fillStyle = "#08303f"; g.font = draw.font(18, 800); g.textAlign = "center"; g.fillText("K2", x, 562);
    }
    return {background: g => g.drawImage(back, 0, 0, W, H), generator, scope, scales, part, wires, probe};
}
