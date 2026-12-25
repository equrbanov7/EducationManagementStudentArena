// Mikrokontroller · səhnə: iş masası, oyuncaq küçə, lövhə, düymə, sensor, LED, zummer, naqillər, vaxt diaqramı, blok sırası.
import * as M from "./rob_micro_model.js";

export const EDX = 780, LIST = {x: 896, y: 52, w: 290, h: 34, rows: 16}, PAL = {x: 790, y: 52, w: 98, h: 38}, SCOPE = {x: 14, y: 540, w: 752, h: 172};
export const TERM = {R: [530, 226], Y: [572, 226], G: [614, 226], P: [690, 226], btn: [182, 292], ldr: [168, 446], led: [662, 398], buz: [662, 496]};
export const PIN = {A0: [330, 474], ...Object.fromEntries(M.PINS.map((p, i) => [p, [330 + i * 39, 318]]))};
export const NAME = {btn: "Düymə", ldr: "Sensor", led: "LED", R: "Qırmızı", Y: "Sarı", G: "Yaşıl", P: "Piyada", buz: "Zummer"};
export const COLOR = {btn: "#7bd3f7", ldr: "#c79bf2", led: "#ffb347", R: "#ff6b5e", Y: "#ffd34d", G: "#4fd18b", P: "#9be8c0", buz: "#e8a0c8"};
export const BTN = {x: 92, y: 322, r: 34}, PULLUP = {x: 28, y: 374, w: 168, h: 40}, RAIL = {x0: 100, x1: 268, y: 500};
export const lampX = d => RAIL.x0 + (d - 5) / 35 * (RAIL.x1 - RAIL.x0), lampD = x => 5 + (x - RAIL.x0) / (RAIL.x1 - RAIL.x0) * 35;
const KIND = {set: "#8a5a12", toggle: "#8a5a12", pwm: "#8a5a12", tone: "#8a5a12", wait: "#4a5866", until: "#1f5f8a", pull: "#1f5f8a", read: "#6a4590", ifpin: "#1c6b4d", ifnum: "#1c6b4d", rep: "#1c6b4d", else: "#1c6b4d", end: "#1c6b4d", add: "#8a3f5c", zero: "#8a3f5c"};
/** Sətrin mətni: adi söz və ya [parametr, göstərilən dəyər]. */
export function pieces(b) {
    const pin = ["pin", "D" + b.pin], v = ["v", String(b.v)];
    return {set: ["yaz", pin, v], toggle: ["dəyiş", pin], wait: ["gözlə", ["ms", b.ms + " ms"]], until: ["gözlə:", pin, "=", v], ifpin: ["əgər", pin, "=", v], ifnum: ["əgər", ["name", b.name], ["op", b.op], ["num", String(b.num)]], rep: ["təkrarla", ["times", String(b.times)], "dəfə"], read: ["x = sensor (A0)"],
        pwm: ["PWM", pin, ["duty", b.duty === "x" ? "x / 1023" : b.duty + " %"]], add: ["n = n + 1"], zero: ["n = 0"], tone: ["zummer", pin, ["hz", b.hz ? b.hz + " Hz" : "sus"]], pull: ["çəkici rezistor", pin], else: ["əks halda"], end: ["sonu"]}[b.type];
}

export function createDraw(kit, W, H) {
    const {draw, fx} = kit, back = document.createElement("canvas"); back.width = W * 2; back.height = H * 2;
    { const g = back.getContext("2d"); g.scale(2, 2); paint(g); }
    const text = (g, t, x, y, size, color, align = "left", weight = 700) => { g.font = draw.font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(t, x, y); };
    const box = (g, x, y, w, h, r, fill, stroke) => { draw.roundRect(g, x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.stroke(); } };

    function paint(g) {
        const rnd = M.seeded(5), lin = (y0, y1, a, b) => { const k = g.createLinearGradient(0, y0, 0, y1); k.addColorStop(0, a); k.addColorStop(1, b); return k; };
        const bx = (x, y, w, h, r, c) => { draw.roundRect(g, x, y, w, h, r); g.fillStyle = c; g.fill(); }, tx = (t, x, y, s, c, a = "center") => { g.font = draw.font(s, 700); g.textAlign = a; g.fillStyle = c; g.fillText(t, x, y); };
        // taxta masa
        g.fillStyle = lin(0, H, "#d9b88c", "#c29a68"); g.fillRect(0, 0, W, H);
        for (let i = 0; i < 130; i++) { const y = rnd() * H; g.strokeStyle = `rgba(110,70,30,${0.04 + rnd() * 0.08})`; g.lineWidth = 0.6 + rnd() * 1.6; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(260, y + rnd() * 14 - 7, 520, y + rnd() * 14 - 7, 790, y + rnd() * 8 - 4); g.stroke(); }
        // küçə maketi
        bx(17, 19, 752, 226, 14, "rgba(60,35,10,.35)"); bx(14, 14, 752, 226, 14, "#7fae7a"); g.save(); draw.roundRect(g, 14, 14, 752, 226, 14); g.clip();
        for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(40,90,45,${rnd() * 0.18})`; g.fillRect(14 + rnd() * 480, 14 + rnd() * 226, 2, 4); }
        g.fillStyle = "#cfc8bb"; g.fillRect(14, 62, 484, 124); g.fillStyle = "#4b525a"; g.fillRect(14, 76, 484, 96); g.strokeStyle = "#f2f2ea"; g.lineWidth = 3; g.setLineDash([22, 18]); g.beginPath(); g.moveTo(14, 124); g.lineTo(330, 124); g.stroke(); g.setLineDash([]);
        g.fillStyle = "#f2f2ea"; for (let i = 0; i < 6; i++) g.fillRect(360, 80 + i * 15.5, 62, 9); g.fillRect(338, 126, 6, 46);
        for (const [x, y, r] of [[52, 38, 15], [116, 214, 14], [214, 36, 17], [296, 212, 15], [462, 36, 15], [460, 212, 13]]) { g.fillStyle = "rgba(20,50,25,.28)"; g.beginPath(); g.arc(x + 4, y + 5, r, 0, 6.283); g.fill(); g.fillStyle = "#3f7d4a"; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); g.fillStyle = "#5fa063"; g.beginPath(); g.arc(x - r * 0.25, y - r * 0.25, r * 0.55, 0, 6.283); g.fill(); }
        g.fillStyle = "#e9e3d6"; g.fillRect(498, 14, 270, 226); g.strokeStyle = "rgba(90,75,50,.18)"; g.lineWidth = 1; for (let x = 498; x < 768; x += 30) { g.beginPath(); g.moveTo(x, 14); g.lineTo(x, 240); g.stroke(); } for (let y = 14; y < 240; y += 30) { g.beginPath(); g.moveTo(498, y); g.lineTo(768, y); g.stroke(); }
        g.restore();
        bx(508, 204, 128, 34, 7, "#2c3640"); bx(664, 204, 52, 34, 7, "#2c3640");
        g.fillStyle = "#59636d"; g.fillRect(567, 178, 10, 28); g.fillRect(685, 150, 10, 56);
        bx(541, 26, 62, 156, 12, "#20282f"); bx(661, 58, 58, 100, 11, "#20282f");
        // düymə, sensor, LED, zummer altlıqları
        for (const [x, y, w, h] of [[28, 268, 168, 104], [28, 424, 254, 104], [636, 274, 128, 142], [636, 424, 128, 104]]) { bx(x + 3, y + 4, w, h, 9, "rgba(60,35,10,.32)"); bx(x, y, w, h, 9, "#f4f1ea"); g.strokeStyle = "rgba(70,50,20,.25)"; g.lineWidth = 1; g.stroke(); for (const [a, b] of [[x + 9, y + 9], [x + w - 9, y + h - 9]]) { g.fillStyle = "#9b8a6b"; g.beginPath(); g.arc(a, b, 3.4, 0, 6.283); g.fill(); } }
        tx("Düymə", 190, 330, 13, "#33404c", "right"); tx("işıq sensoru", 148, 451, 13, "#33404c", "right"); tx("LED", 748, 402, 13, "#33404c", "right"); tx("zummer", 752, 518, 13, "#33404c", "right");
        g.strokeStyle = "#8a97a3"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(RAIL.x0 - 6, 518); g.lineTo(RAIL.x1 + 6, 518); g.stroke();
        // lövhə
        const [px, py, pw, ph] = [300, 292, 324, 210]; bx(px + 4, py + 6, pw, ph, 12, "rgba(50,30,10,.4)"); bx(px, py, pw, ph, 12, lin(py, py + ph, "#0f6b70", "#0a4b55")); g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1.2; g.stroke();
        g.strokeStyle = "rgba(160,230,225,.18)"; g.lineWidth = 1.5; for (let i = 0; i < 8; i++) { const x = PIN[M.PINS[i]][0]; g.beginPath(); g.moveTo(x, 330); g.lineTo(x, 352); g.lineTo(376 + i * 8, 376); g.lineTo(376 + i * 8, 392); g.stroke(); }
        bx(316, 304, 302, 28, 4, "#15191d"); bx(316, 460, 106, 28, 4, "#15191d");
        const hole = (x, y) => { g.fillStyle = "#c8a24a"; g.beginPath(); g.arc(x, y, 7, 0, 6.283); g.fill(); g.fillStyle = "#070a0c"; g.beginPath(); g.arc(x, y, 4, 0, 6.283); g.fill(); };
        M.PINS.forEach(p => { hole(...PIN[p]); tx((M.PWM_PINS.includes(p) ? "~" : "") + "D" + p, PIN[p][0], 350, 13, "#eafaf8"); });
        [["A0", 330], ["5V", 369], ["GND", 408]].forEach(([t, x]) => { hole(x, 474); tx(t, x, 455, 13, "#eafaf8"); });
        bx(350, 390, 100, 42, 4, "#1b2126"); g.fillStyle = "#aab4bb"; for (let i = 0; i < 9; i++) { g.fillRect(355 + i * 10.4, 385, 5, 5); g.fillRect(355 + i * 10.4, 432, 5, 5); } tx("MK-8  16 MHz", 400, 416, 13, "#c9d4da");
        // vaxt diaqramı və redaktor
        bx(SCOPE.x, SCOPE.y, SCOPE.w, SCOPE.h, 12, "#2a333b"); bx(SCOPE.x + 6, SCOPE.y + 6, SCOPE.w - 12, SCOPE.h - 12, 8, "#0c1518");
        g.fillStyle = lin(0, H, "#26313c", "#1a222b"); g.fillRect(EDX, 0, W - EDX, H); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(EDX, 0, 3, H);
        bx(LIST.x - 4, LIST.y - 4, LIST.w + 4, LIST.h * LIST.rows + 8, 8, "#111920"); tx("Bloklar", PAL.x + PAL.w / 2, 34, 14, "#ffd34d"); tx("Proqram (dövrlə təkrarlanır)", LIST.x + 2, 34, 14, "#ffd34d", "left");
    }
    const glow = (g, x, y, r, c, a) => { if (a < 0.02) return; const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, fx.rgba(c, 0.75 * a)); k.addColorStop(1, fx.rgba(c, 0)); g.fillStyle = k; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); };
    function lens(g, x, y, r, c, a) { g.fillStyle = "#0c1114"; g.beginPath(); g.arc(x, y, r + 3, 0, 6.283); g.fill(); g.fillStyle = fx.mix(fx.mix(c, "#11161a", 0.78), c, a); g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); g.fillStyle = `rgba(255,255,255,${0.12 + 0.5 * a})`; g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.35, r * 0.35, r * 0.2, -0.6, 0, 6.283); g.fill(); glow(g, x, y, r * 2.6, c, a); }

    /** Küçə: lit — {R, Y, G, P} parlaqlıq 0…1; car, ped — yer. */
    function street(g, lit, car, ped, alarm) {
        for (const [k, y, c] of [["R", 54, "#ff3b2f"], ["Y", 104, "#ffc21a"], ["G", 154, "#22d06f"]]) lens(g, 572, y, 19, c, lit[k]);
        g.fillStyle = "#0b1013"; draw.roundRect(g, 668, 66, 44, 84, 6); g.fill(); const c = lit.P > 0.03 ? fx.mix("#24463a", "#38e58a", lit.P) : "#2b3a38"; glow(g, 690, 108, 44, "#38e58a", lit.P);
        person(g, 690, 110, c, lit.P > 0.4 ? Math.sin(ped.t * 9) : 0.5, 1.25);
        g.save(); g.beginPath(); g.rect(14, 14, 484, 226); g.clip(); g.translate(car.x, 148);
        g.fillStyle = "rgba(0,0,0,.3)"; draw.roundRect(g, -36, -13, 76, 34, 9); g.fill(); g.fillStyle = "#d8432f"; draw.roundRect(g, -38, -17, 76, 34, 10); g.fill(); g.fillStyle = "#2b3a48"; draw.roundRect(g, 4, -13, 15, 26, 4); g.fill(); draw.roundRect(g, -27, -12, 11, 24, 3); g.fill(); g.fillStyle = "#ef6b57"; draw.roundRect(g, -14, -13, 17, 26, 3); g.fill();
        g.fillStyle = "#fff3c4"; g.fillRect(34, -14, 4, 7); g.fillRect(34, 7, 4, 7); if (car.stop) { g.fillStyle = "#ff2a1a"; g.fillRect(-39, -14, 4, 8); g.fillRect(-39, 6, 4, 8); } g.restore();
        g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(394, ped.y + 5, 13, 9, 0, 0, 6.283); g.fill(); const s = ped.walk ? Math.sin(ped.t * 9) * 5 : 0;
        g.fillStyle = "#22303c"; g.beginPath(); g.ellipse(387, ped.y + s, 4, 6, 0, 0, 6.283); g.ellipse(399, ped.y - s, 4, 6, 0, 0, 6.283); g.fill(); g.fillStyle = "#3d6fb5"; g.beginPath(); g.ellipse(393, ped.y, 14, 8, 0, 0, 6.283); g.fill(); g.fillStyle = "#4a2f1d"; g.beginPath(); g.arc(393, ped.y, 6.5, 0, 6.283); g.fill();
        if (alarm) draw.tag(g, "Təhlükə: avtomobil və piyada eyni vaxtda", 244, 34, {size: 14, bg: "#b3261e", color: "#fff"});
    }
    function person(g, x, y, c, k, s) { g.save(); g.translate(x, y); g.scale(s, s); g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.arc(0, -22, 5, 0, 6.283); g.fill(); g.beginPath(); g.moveTo(0, -13); g.lineTo(0, 4); g.moveTo(0, -11); g.lineTo(8 * k + 2, -1); g.moveTo(0, -11); g.lineTo(-8 * k - 2, -1); g.moveTo(0, 4); g.lineTo(7 * k + 2, 20); g.moveTo(0, 4); g.lineTo(-7 * k - 2, 20); g.stroke(); g.restore(); }

    /** Hissələr. d: {pressed, pullup, dist, led, buz, t, x, n, on, level(pin)} */
    function parts(g, d) {
        const b = BTN, dy = d.pressed ? 5 : 0; g.fillStyle = "#28323b"; g.beginPath(); g.arc(b.x, b.y + 4, b.r + 5, 0, 6.283); g.fill(); g.fillStyle = "#7c1d16"; g.beginPath(); g.arc(b.x, b.y + 5, b.r, 0, 6.283); g.fill();
        const k = g.createRadialGradient(b.x - 10, b.y - 14, 3, b.x, b.y, b.r); k.addColorStop(0, "#ff8d7c"); k.addColorStop(1, d.pressed ? "#b52a1d" : "#d8372a"); g.fillStyle = k; g.beginPath(); g.arc(b.x, b.y - 4 + dy, b.r - 1, 0, 6.283); g.fill();
        // çəkici rezistor yuvası
        const p = PULLUP; g.lineWidth = 1.5; box(g, p.x, p.y, p.w, p.h, 8, d.pullup ? "#e4f3ea" : "#efe8da", d.pullup ? "#1f8a55" : "#a08c66"); const rx = p.x + 33, ry = p.y + 20;
        g.strokeStyle = d.pullup ? "#5c6873" : "#b5a88d"; g.lineWidth = 2; g.beginPath(); g.moveTo(rx - 24, ry); g.lineTo(rx + 24, ry); g.stroke();
        if (d.pullup) { box(g, rx - 15, ry - 7, 30, 14, 6, "#d9bd8b"); ["#8a4b22", "#1b1b1b", "#e0782a"].forEach((c, i) => { g.fillStyle = c; g.fillRect(rx - 9 + i * 7, ry - 7, 3.5, 14); }); } else { g.setLineDash([3, 3]); g.strokeStyle = "#8b7853"; draw.roundRect(g, rx - 15, ry - 7, 30, 14, 6); g.stroke(); g.setLineDash([]); }
        text(g, d.pullup ? "10 kΩ → 5 V" : "10 kΩ qoş", p.x + 64, ry + 5, 14, d.pullup ? "#17633f" : "#5b4a26");
        // sensor və lampa
        const lx = lampX(d.dist), a = 0.16 + 0.5 * Math.min(1, 8 / d.dist), sy = RAIL.y - 8; g.fillStyle = `rgba(255,214,90,${a})`; g.beginPath(); g.moveTo(lx - 12, sy - 7); g.lineTo(64, sy - 22); g.lineTo(64, sy + 22); g.lineTo(lx - 12, sy + 7); g.fill();
        g.fillStyle = "#e8dfc9"; g.strokeStyle = "#8f7f5c"; g.lineWidth = 1.5; g.beginPath(); g.arc(58, sy, 17, 0, 6.283); g.fill(); g.stroke(); g.strokeStyle = "#b5492f"; g.lineWidth = 2.4; g.beginPath(); for (let i = 0; i < 5; i++) { const y = sy - 10 + i * 5; g[i ? "lineTo" : "moveTo"](i % 2 ? 67 : 49, y); g.lineTo(i % 2 ? 49 : 67, y); } g.stroke();
        g.fillStyle = "#38444f"; draw.roundRect(g, lx - 12, sy - 12, 32, 24, 5); g.fill(); g.fillStyle = "#ffd866"; g.fillRect(lx - 15, sy - 10, 5, 20); g.fillStyle = "#5c6b78"; g.fillRect(lx + 1, sy + 12, 6, 14);
        text(g, `${kit.fmt(d.dist, 0)} sm`, 38, 469, 13, "#33404c");
        // LED və zummer
        g.fillStyle = "#c9c2b2"; g.fillRect(691, 366, 4, 24); g.fillRect(707, 366, 4, 24); const c = fx.mix("#7a4a18", "#ffb02e", d.led); g.fillStyle = c; g.beginPath(); g.moveTo(679, 364); g.lineTo(679, 326); g.arc(701, 326, 22, Math.PI, 0); g.lineTo(723, 364); g.fill(); g.fillStyle = fx.mix("#5e3710", "#e08a10", d.led); draw.roundRect(g, 674, 360, 54, 9, 3); g.fill(); g.fillStyle = `rgba(255,255,255,${0.25 + 0.5 * d.led})`; g.beginPath(); g.ellipse(693, 322, 5, 11, 0.3, 0, 6.283); g.fill(); glow(g, 701, 334, 82, "#ffb02e", d.led);
        g.fillStyle = "#1c2227"; g.beginPath(); g.arc(714, 470, 30, 0, 6.283); g.fill(); g.fillStyle = "#39434c"; g.beginPath(); g.arc(714, 470, 22, 0, 6.283); g.fill(); g.fillStyle = "#0b0e11"; g.beginPath(); g.arc(714, 470, 6, 0, 6.283); g.fill(); if (d.buz) for (let i = 0; i < 3; i++) { const u = (d.t * 2.2 + i / 3) % 1; g.strokeStyle = `rgba(140,40,90,${0.7 * (1 - u)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(714, 470, 30 + 22 * u, 0, 6.283); g.stroke(); }
        // lövhənin ekranı və pin işıqları
        box(g, 462, 372, 150, 74, 6, "#10201c", "rgba(255,255,255,.2)"); g.font = "700 20px ui-monospace, Menlo, monospace"; g.textAlign = "left"; g.fillStyle = "#8df0c0"; g.fillText(`n = ${d.n}`, 474, 402); g.fillText(`x = ${d.x}`, 474, 432);
        g.fillStyle = d.on ? "#4fe08c" : "#24433a"; g.beginPath(); g.arc(606, 478, 5, 0, 6.283); g.fill(); text(g, d.on ? "işləyir" : "dayanıb", 594, 483, 13, "#d8f3ef", "right");
        for (const q of M.PINS) { const a1 = d.level(q); g.fillStyle = a1 > 0.02 ? fx.mix("#3b2a12", "#ffcf4a", 0.25 + 0.75 * a1) : "#123c40"; g.beginPath(); g.arc(PIN[q][0], 361, 4, 0, 6.283); g.fill(); }
    }
    function curve(g, a, b, sag = 0) { g.beginPath(); g.moveTo(a[0], a[1]); const up = b[1] < 400, m = Math.abs(b[0] - a[0]) * 0.25; g.bezierCurveTo(a[0], a[1] + (a[1] < 250 ? 45 : -70 - m * 0.4), b[0], b[1] + (up ? -58 - m * 0.3 : 60) + sag, b[0], b[1]); g.stroke(); }
    function wire(g, k, to, live) { const a = TERM[k]; g.lineCap = "round"; g.strokeStyle = "rgba(40,25,5,.3)"; g.lineWidth = 6; g.save(); g.translate(2, 4); curve(g, a, to); g.restore(); g.strokeStyle = fx.mix(COLOR[k], "#000000", 0.38); g.lineWidth = 6; curve(g, a, to); g.strokeStyle = live ? fx.mix(COLOR[k], "#ffffff", 0.35) : COLOR[k]; g.lineWidth = 3.4; curve(g, a, to); g.fillStyle = "#1a2025"; g.beginPath(); g.arc(to[0], to[1], 6.5, 0, 6.283); g.fill(); g.fillStyle = COLOR[k]; g.beginPath(); g.arc(to[0], to[1], 3.6, 0, 6.283); g.fill(); }
    function terminal(g, k, {hot, open, t}) {
        const [x, y] = TERM[k]; g.fillStyle = "#20282f"; g.beginPath(); g.arc(x, y, hot ? 14 : 12, 0, 6.283); g.fill(); g.fillStyle = COLOR[k]; g.beginPath(); g.arc(x, y, 7.5, 0, 6.283); g.fill(); g.fillStyle = "rgba(0,0,0,.45)"; g.beginPath(); g.arc(x, y, 3, 0, 6.283); g.fill();
        if (open) { const u = (t * 0.8 + x * 0.01) % 1; g.strokeStyle = fx.rgba(fx.mix(COLOR[k], "#000000", 0.3), 0.8 * (1 - u)); g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 13 + 10 * u, 0, 6.283); g.stroke(); }
    }
    function pins(g, k, over) { const list = k === "ldr" ? ["A0"] : M.PINS; g.lineWidth = 3; for (const p of list) { g.strokeStyle = String(over) === String(p) ? "#fff" : "rgba(255,211,77,.9)"; g.beginPath(); g.arc(...PIN[p], String(over) === String(p) ? 15 : 11, 0, 6.283); g.stroke(); } }

    /** Vaxt diaqramı. m — icraçı, ch: [{pin, part}], win — pəncərə, ms. */
    function scope(g, m, ch, win, io) {
        const {x, y, w, h} = SCOPE, x0 = x + 116, x1 = x + w - 18, n = Math.max(1, ch.length), top = y + 29, rh = Math.min(38, (h - 61) / n), bp = io.wires.btn, trig = win <= 100 && bp != null && m.edges.length > 1;
        const pressT = trig ? [...m.edges].reverse().find((e, i, a) => i === a.length - 1 || e[0] - a[i + 1][0] > 40)?.[0] : null, end = pressT > 0 ? pressT + win * 0.85 : win <= 20 ? Math.max(win, Math.floor(m.t / M.PWM_T) * M.PWM_T) : Math.max(win, m.t), start = end - win, X = t => x0 + (t - start) / win * (x1 - x0);
        g.strokeStyle = "rgba(120,190,180,.16)"; g.lineWidth = 1; for (let i = 0; i <= 10; i++) { const q = x0 + i * (x1 - x0) / 10; g.beginPath(); g.moveTo(q, top - 6); g.lineTo(q, y + h - 32); g.stroke(); }
        for (let i = 0; i <= 5; i++) { const v = win * i / 5; text(g, win < 1000 ? kit.fmt(v) : kit.fmt(v / 1000), x0 + i * (x1 - x0) / 5, y + h - 15, 13, "#9cc7bd", i === 5 ? "right" : i ? "center" : "left", 600); }
        text(g, win < 1000 ? "vaxt, ms" : "vaxt, s", x + 18, y + h - 15, 13, "#9cc7bd", "left", 600);
        g.save(); g.beginPath(); g.rect(x + 6, y + 6, w - 12, h - 12); g.clip();
        ch.forEach(({pin, part}, i) => {
            const lo = top + (i + 1) * rh - 5, hi = lo - rh + 11, c = COLOR[part] || "#d5dfe4", Y = v => lo + (hi - lo) * v; text(g, `D${pin}${part ? " " + NAME[part] : ""}`, x + 18, lo - (rh > 26 ? 5 : 1), 13, c); g.strokeStyle = c; g.lineWidth = 2; g.beginPath();
            const pulled = part === "btn" && (io.pullup || m.pulls[pin]), stop = Math.min(m.t, end);
            if ((part === "btn" && !pulled) || (win <= 100 && m.out[pin]?.duty != null)) { let last = null; for (let q = x0; q <= X(stop); q += 1) { const v = m.level(pin, start + (q - x0) / (x1 - x0) * win); if (last == null) g.moveTo(q, Y(v)); else { if (v !== last) g.lineTo(q, Y(last)); g.lineTo(q, Y(v)); } last = v; } g.stroke(); return; }
            const ev = part === "btn" ? m.edges.map(([t, v]) => [t, 1 - v]) : m.events[pin] || []; let k = ev.length; while (k > 0 && ev[k - 1][0] > start) k--; let v = k ? ev[k - 1][1] : 0; const s = X(Math.max(0, start)); g.moveTo(s, Y(v)); const every = Math.max(1, Math.floor((ev.length - k) / 1400));
            for (; k < ev.length && ev[k][0] <= stop; k += every) { const q = X(ev[k][0]); g.lineTo(q, Y(v)); v = ev[k][1]; g.lineTo(q, Y(v)); } g.lineTo(X(stop), Y(v)); g.stroke();
        });
        if (!ch.length) text(g, "Naqil çəkin və ya proqramda pinə yazın", (x0 + x1) / 2, y + 78, 15, "#9cc7bd", "center");
        g.restore();
    }

    function chip(g, x, y, w, type, hovered) { g.fillStyle = fx.mix(KIND[type], "#ffffff", hovered ? 0.18 : 0); draw.roundRect(g, x, y, w, PAL.h - 3, 7); g.fill(); g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1; g.stroke(); text(g, M.BLOCK[type].name, x + w / 2, y + 22, 13, "#fff", "center"); }
    /** Proqram sırası. Qaytarır: hər görünən sətrin düymələri {i, y, pills: [{k, x, w}], del}. */
    function program(g, list, o) {
        const m = M.match(list), out = [];
        for (let r = 0; r < LIST.rows && r + o.top < list.length; r++) {
            const i = r + o.top, b = list[i], y = LIST.y + r * LIST.h, x = LIST.x + (m?.depth[i] || 0) * 13, w = LIST.x + LIST.w - 4 - x, pills = [];
            box(g, x, y + 1, w, LIST.h - 3, 6, KIND[b.type]); if (i === o.sel) { g.strokeStyle = "#ffd34d"; g.lineWidth = 2; g.stroke(); } if (i === o.pc) { g.fillStyle = "#fff"; g.beginPath(); g.moveTo(LIST.x - 5, y + 9); g.lineTo(LIST.x + 4, y + 16); g.lineTo(LIST.x - 5, y + 23); g.fill(); g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 1.5; draw.roundRect(g, x + 1, y + 2, w - 2, LIST.h - 5, 5); g.stroke(); }
            let q = x + 10; for (const p of pieces(b)) { if (typeof p === "string") { text(g, p, q, y + 21, 14, "#fff", "left", 600); q += g.measureText(p).width + 7; } else { g.font = draw.font(14, 700); const pw = Math.max(26, g.measureText(p[1]).width + 14); box(g, q, y + 5, pw, LIST.h - 11, 6, "#f6f3ea"); text(g, p[1], q + pw / 2, y + 21, 14, "#1b2430", "center"); pills.push({k: p[0], x: q, w: pw}); q += pw + 6; } }
            const del = LIST.x + LIST.w - 22; if (i === o.sel) text(g, "×", del, y + 23, 20, "#ffd9d2", "center"); out.push({i, y, pills, del});
        }
        if (!list.length) text(g, "Blokları soldan bura çəkin", LIST.x + LIST.w / 2, LIST.y + 60, 15, "#b8c7ce", "center");
        if (o.drop != null) { g.fillStyle = "#ffd34d"; g.fillRect(LIST.x, LIST.y + (o.drop - o.top) * LIST.h - 2, LIST.w - 6, 4); }
        if (list.length > LIST.rows) { const H1 = LIST.rows * LIST.h, s = H1 * LIST.rows / list.length; g.fillStyle = "rgba(255,255,255,.35)"; draw.roundRect(g, LIST.x + LIST.w - 3, LIST.y + (H1 - s) * o.top / (list.length - LIST.rows), 4, s, 2); g.fill(); }
        return out;
    }
    function button(g, r, label, hovered, main) { g.lineWidth = 1; box(g, r.x, r.y, r.w, r.h, 8, main ? (hovered ? "#ffe07a" : "#ffd34d") : hovered ? "#53687a" : "#3d4f5f", "rgba(255,255,255,.25)"); text(g, label, r.x + r.w / 2, r.y + r.h / 2 + 5, 14, main ? "#2b2000" : "#fff", "center"); }
    return {background: g => g.drawImage(back, 0, 0, W, H), street, parts, wire, terminal, pins, scope, chip, program, button, text};
}
