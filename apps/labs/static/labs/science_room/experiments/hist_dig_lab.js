// «Qazıntı və yaş» · kabinet səhnələri: karbon-14 cihazı, tip şkafı, ardıcıllıq masası və hamısının altında zaman oxu.
import * as M from "./hist_dig_model.js";

const AXIS = {x: 60, y: 648, w: 1080, a: -1600, b: 2000};
export const axisX = yr => AXIS.x + (yr - AXIS.a) / (AXIS.b - AXIS.a) * AXIS.w;
export const axisYear = x => M.clamp(Math.round(AXIS.a + (x - AXIS.x) / AXIS.w * (AXIS.b - AXIS.a)), 900, 1500);
const PLOT = {x: 668, y: 118, w: 480, h: 372, T: 5000, F0: 0.54};
const pX = t => PLOT.x + t / PLOT.T * PLOT.w, pY = F => PLOT.y + (1 - F) / (1 - PLOT.F0) * PLOT.h;
export const plotAge = x => M.clamp(Math.round((x - PLOT.x) / PLOT.w * PLOT.T), 0, PLOT.T);
const jar = i => ({x: 34 + i * 137, y: 402, w: 127, h: 150});
const MEASURE = {x: 400, y: 340, w: 180, h: 46}, CLEAN = {x: 34, y: 340, w: 250, h: 46}, ACCEPT = {x: 940, y: 512, w: 208, h: 44};
const cell = i => ({x: 40 + (i % 3) * 236, y: 78 + Math.floor(i / 3) * 246, w: 224, h: 232});
const stand = i => ({x: 850 + (i % 2) * 210, y: 300 + Math.floor(i / 2) * 230});
const slot = i => ({x: 40, y: 92 + i * 68, w: 330, h: 60});
const CHECK = {x: 760, y: 500, w: 400, h: 52};
const inside = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

export function createCabinet({kit, D, stage, state, trench, hooks, wallImage}) {
    const {draw, fx} = kit, dust = fx.createParticles();
    const TYPES = Object.keys(M.TYPES), room = {};
    const site = () => trench().site;
    let drag = null, hover = null;
    // ── fonlar ──
    function backdrop(kind) {
        if (room[kind]) return room[kind];
        const c = D.canvasOf(stage.W, stage.H), g = c.getContext("2d");
        const [a, b, wood] = kind === "carbon" ? ["#21363c", "#152429", "#3d4c50"] : ["#e9dcc2", "#cdb892", "#6b4524"];
        const gr = g.createLinearGradient(0, 0, 0, stage.H); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, stage.W, stage.H);
        const lamp = g.createRadialGradient(560, -60, 40, 560, -60, 760); lamp.addColorStop(0, kind === "carbon" ? "rgba(160,225,230,.16)" : "rgba(255,248,220,.75)"); lamp.addColorStop(1, "rgba(255,248,220,0)"); g.fillStyle = lamp; g.fillRect(0, 0, stage.W, stage.H);
        const y = 566, w = g.createLinearGradient(0, y, 0, stage.H); w.addColorStop(0, fx.mix(wood, "#ffffff", 0.2)); w.addColorStop(0.1, wood); w.addColorStop(1, fx.mix(wood, "#000000", 0.35)); g.fillStyle = w; g.fillRect(0, y, stage.W, stage.H - y);
        if (kind !== "carbon") { g.strokeStyle = "rgba(40,20,5,.18)"; for (let i = 0; i < 22; i++) { g.beginPath(); g.moveTo(0, y + 6 + i * 7); g.bezierCurveTo(400, y + i * 7 + 9 * Math.sin(i), 800, y + i * 7 - 8 * Math.cos(i), 1200, y + 6 + i * 7); g.stroke(); } }
        return (room[kind] = c);
    }
    // ── zaman oxu: hər tarix bir zolaq ──
    function axis(g) {
        D.paper(g, 28, 576, 1144, 130);
        g.strokeStyle = "#5a4020"; g.lineWidth = 2; g.beginPath(); g.moveTo(AXIS.x, AXIS.y + 22); g.lineTo(AXIS.x + AXIS.w, AXIS.y + 22); g.stroke();
        for (let yr = -1500; yr <= 2000; yr += 500) { const x = axisX(yr); g.beginPath(); g.moveTo(x, AXIS.y + 17); g.lineTo(x, AXIS.y + 27); g.stroke(); D.text(g, yr === 0 ? "eramız" : M.yearText(yr), x, AXIS.y + 43, {size: 13, weight: 700, align: "center"}); }
        const bars = hooks.dates(), rows = [[], [], []];
        for (const b of bars) {
            const a = axisX(b.from), z = Math.max(a + 5, axisX(b.to)); g.font = draw.font(13, 700); const w = Math.max(z - a, g.measureText(b.label).width + 4) + 8;
            const x0 = Math.min(a + (b.from === site().coin ? 16 : 0), AXIS.x + AXIS.w - w), r = Math.max(0, rows.findIndex(R => R.every(q => x0 > q[1] || x0 + w < q[0]))); rows[r].push([x0, x0 + w]);
            const y = AXIS.y + 10 - r * 26; g.fillStyle = b.color; draw.roundRect(g, a, y, z - a, 9, 3); g.fill(); g.strokeStyle = "rgba(40,20,5,.6)"; g.lineWidth = 1; g.stroke(); D.text(g, b.label, x0, y - 3, {size: 13, weight: 700});
        }
        if (!bars.length) D.text(g, "Burada tapdığınız bütün tarixlər bir oxda yığılacaq", 600, AXIS.y - 14, {size: 15, color: "#7a5a34", align: "center"});
    }

    // ── karbon-14 ──
    const known = k => !!trench().get(k).context;
    function drawCarbon(g, t) {
        g.drawImage(backdrop("carbon"), 0, 0);
        // cihaz: ion mənbəyi → maqnit → üç dəstə
        const run = state.measuring, src = {x: 92, y: 270};
        g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(300, 326, 270, 12, 0, 0, 6.283); g.fill();
        const steel = (x, y, w, h, r = 8) => { const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, "#8fa1a6"); gr.addColorStop(0.35, "#d5dfe1"); gr.addColorStop(1, "#5a6b70"); g.fillStyle = gr; draw.roundRect(g, x, y, w, h, r); g.fill(); g.strokeStyle = "rgba(10,25,30,.6)"; g.lineWidth = 1.5; g.stroke(); };
        steel(40, 232, 92, 82, 14); steel(130, 256, 92, 34, 4);
        g.save(); g.translate(222, 273); g.fillStyle = "#b4532f"; g.beginPath(); g.moveTo(0, -46); g.lineTo(110, -100); g.lineTo(146, -20); g.lineTo(0, 46); g.closePath(); g.fill(); g.strokeStyle = "#5e2612"; g.lineWidth = 3; g.stroke(); g.fillStyle = "rgba(15,20,24,.88)"; g.beginPath(); g.moveTo(0, -22); g.lineTo(104, -76); g.lineTo(134, -28); g.lineTo(0, 22); g.closePath(); g.fill(); g.restore();
        D.text(g, "maqnit", 262, 330, {size: 14, weight: 700, color: "#ffc9ae"}); D.text(g, "ion mənbəyi", 42, 222, {size: 14, weight: 700, color: "#cfe3e6"});
        const beams = [["¹²C", 210, "#7ec4d6", 98.9], ["¹³C", 156, "#a9d38b", 1.1], ["¹⁴C", 98, "#ffb35c", 0]];
        beams.forEach(([name, y, col], i) => {
            steel(496, y - 19, 84, 38, 6); D.text(g, name, 538, y + 6, {size: 17, weight: 800, color: "#12282d", align: "center"});
            g.strokeStyle = fx.rgba(col, run ? 0.5 : 0.18); g.lineWidth = i === 0 ? 7 : i === 1 ? 4 : 2; const path = () => { g.beginPath(); g.moveTo(130, 273); g.lineTo(232, 273); g.quadraticCurveTo(320, 262 - i * 12, 496, y); }; path(); g.stroke();
            if (run) for (let n = 0; n < (i === 0 ? 9 : i === 1 ? 4 : 2); n++) { const u = (t * 0.9 + n / (i === 0 ? 9 : i === 1 ? 4 : 2) + i * 0.2) % 1, q = u < 0.28 ? {x: 130 + u / 0.28 * 102, y: 273} : bez((u - 0.28) / 0.72, y, i); g.fillStyle = col; g.beginPath(); g.arc(q.x, q.y, i === 2 ? 5 : 4, 0, 6.283); g.fill(); }
        });
        g.fillStyle = run ? "#ff8a3d" : "#30474d"; g.beginPath(); g.arc(src.x, src.y + 2, 17 + (run ? Math.sin(t * 18) * 2 : 0), 0, 6.283); g.fill(); g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 2; g.stroke();
        D.text(g, "Sürətləndirici kütlə spektrometri", 40, 84, {size: 17, weight: 800, color: "#e8f4f5"}); D.text(g, run ? `sayılır… ${Math.round(state.progress * state.minutes)} dəq` : "yüngül ionlar daha çox əyilir, ¹⁴C bir-bir sayılır", 40, 106, {size: 14, color: "#b6d0d4"});
        const s = state.sample, can = s && known(s) && !run;
        D.button(g, CLEAN, state.clean ? "Təmizləmə: aparılıb" : "Turşu–qələvi ilə təmizlə", {on: state.clean, hover: hover === "clean", size: 15}); D.button(g, MEASURE, run ? "Ölçülür…" : "Ölç", {off: !can, hover: hover === "measure", size: 18});
        M.SAMPLES.forEach((k, i) => {
            const r = jar(i), ok = known(k), on = s === k; g.fillStyle = on ? "rgba(255,214,150,.95)" : ok ? "rgba(236,244,245,.92)" : "rgba(236,244,245,.16)"; draw.roundRect(g, r.x, r.y, r.w, r.h, 12); g.fill(); g.strokeStyle = on ? "#ff9a3d" : "rgba(255,255,255,.35)"; g.lineWidth = on ? 3 : 1.5; g.stroke();
            if (!ok) { D.text(g, "?", r.x + r.w / 2, r.y + 76, {size: 40, weight: 800, color: "rgba(255,255,255,.4)", align: "center"}); D.text(g, "hələ tapılmayıb", r.x + r.w / 2, r.y + 134, {size: 13, color: "#c4d6d9", align: "center"}); return; }
            g.fillStyle = "rgba(180,215,222,.4)"; draw.roundRect(g, r.x + 26, r.y + 14, 75, 78, 10); g.fill(); g.strokeStyle = "rgba(60,95,105,.7)"; g.lineWidth = 1.6; g.stroke(); g.fillStyle = "#455a60"; draw.roundRect(g, r.x + 30, r.y + 6, 67, 12, 4); g.fill();
            D.find(g, k, r.x + 63, r.y + 64, 22); D.text(g, M.KINDS[k].name, r.x + r.w / 2, r.y + 113, {size: 13.5, weight: 800, color: "#1d3136", align: "center"}); D.text(g, M.KINDS[k].unit === "P" ? "quyu" : M.UNITS[M.KINDS[k].unit].name, r.x + r.w / 2, r.y + 134, {size: 13, color: "#3f5960", align: "center"});
        });
        screen(g, t);
    }
    const bez = (u, y, i) => { const a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u; return {x: a * 232 + b * 320 + c * 496, y: a * 273 + b * (262 - i * 12) + c * y}; };
    function screen(g, t) {
        g.fillStyle = "#0b1518"; draw.roundRect(g, 596, 66, 576, 500, 16); g.fill(); g.strokeStyle = "#4d6167"; g.lineWidth = 4; g.stroke();
        D.text(g, "t = −8033 · ln F", 1148, 98, {size: 19, weight: 800, color: "#ffd9a0", align: "right"}); D.text(g, "F: nümunədə qalan ¹⁴C payı", 616, 98, {size: 15, weight: 700, color: "#c8dde0"});
        g.lineWidth = 1; for (let i = 0; i <= 5; i++) { const x = pX(i * 1000); g.strokeStyle = "rgba(160,200,208,.16)"; g.beginPath(); g.moveTo(x, PLOT.y); g.lineTo(x, PLOT.y + PLOT.h); g.stroke(); D.text(g, i === 5 ? "5000 il BP" : String(i * 1000), i === 5 ? x + 8 : x, PLOT.y + PLOT.h + 18, {size: 13, color: "#a9c4c9", align: i === 5 ? "right" : "center"}); }
        for (let F = 0.6; F <= 1.001; F += 0.1) { const y = pY(F); g.strokeStyle = "rgba(160,200,208,.16)"; g.beginPath(); g.moveTo(PLOT.x, y); g.lineTo(PLOT.x + PLOT.w, y); g.stroke(); D.text(g, kit.fmt(F, 1), PLOT.x - 10, y + 5, {size: 13, color: "#a9c4c9", align: "right"}); }
        g.strokeStyle = "#63c7d8"; g.lineWidth = 3; g.beginPath(); for (let a = 0; a <= 5000; a += 100) g.lineTo(pX(a), pY(M.fractionOf(a))); g.stroke();
        const m = state.current;
        if (m) {
            const y = pY(m.F), h = Math.max(2, m.sF / (1 - PLOT.F0) * PLOT.h); g.fillStyle = "rgba(255,179,92,.28)"; g.fillRect(PLOT.x, y - h, PLOT.w, h * 2); g.strokeStyle = "#ffb35c"; g.lineWidth = 2; g.setLineDash([8, 5]); g.beginPath(); g.moveTo(PLOT.x, y); g.lineTo(PLOT.x + PLOT.w, y); g.stroke(); g.setLineDash([]);
            D.text(g, `ölçülən F = ${kit.fmt(m.F, 4)} ± ${kit.fmt(m.sF, 4)}`, PLOT.x + PLOT.w - 6, y - h - 8, {size: 15, weight: 800, color: "#ffcf96", align: "right"});
        }
        const a = state.age, x = pX(a), y = pY(M.fractionOf(a)); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.5; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(x, y); g.lineTo(x, PLOT.y + PLOT.h); g.moveTo(x, y); g.lineTo(PLOT.x, y); g.stroke(); g.setLineDash([]);
        const near = m && Math.abs(M.fractionOf(a) - m.F) < m.sF; g.fillStyle = near ? "#8fe08a" : "#fff"; g.beginPath(); g.arc(x, y, 12 + (m && !near ? Math.sin(t * 4) * 1.5 : 0), 0, 6.283); g.fill(); g.strokeStyle = "#0b1518"; g.lineWidth = 3; g.stroke();
        const low = y > PLOT.y + 90 || x > PLOT.x + 200;
        draw.tag(g, `${a} il BP · F = ${kit.fmt(M.fractionOf(a), 4)}`, M.clamp(x, PLOT.x + 110, PLOT.x + PLOT.w - 110), low ? y + 34 : y + 40, {size: 14, bg: "#e8f4f5", color: "#12282d"});
        const done = m?.t != null; D.button(g, ACCEPT, done ? "Yaş jurnaldadır" : "Yaşı qəbul et", {off: !m || done, hover: hover === "accept", size: 16});
        if (done) { const c = M.calibrate(m.t, M.sigmaAge(m.F, m.sF)); D.text(g, `${m.t} ± ${Math.round(M.sigmaAge(m.F, m.sF))} BP → ${M.spanText(c.from, c.to)}`, 616, 540, {size: 16, weight: 800, color: "#a8e6a3"}); }
        else D.text(g, m ? "Nöqtəni əyri boyunca narıncı xəttə çəkin" : "Nümunə seçib ölçün", 616, 540, {size: 15, color: "#c8dde0"});
    }

    // ── tip şkafı ──
    const vessels = () => M.VESSELS.filter(k => known(k));
    const homeOf = k => stand(M.VESSELS.indexOf(k));
    function drawTypes(g, t) {
        g.drawImage(backdrop("wood"), 0, 0);
        g.fillStyle = "#4b2d15"; draw.roundRect(g, 24, 62, 740, 506, 10); g.fill();
        TYPES.forEach((k, i) => {
            const r = cell(i), T = M.TYPES[k], hot = drag && inside(r, stage.pointer), gr = g.createLinearGradient(0, r.y, 0, r.y + r.h); gr.addColorStop(0, hot ? "#a8733c" : "#6d4322"); gr.addColorStop(1, hot ? "#c18a4c" : "#8d5c30"); g.fillStyle = gr; g.fillRect(r.x, r.y, r.w, r.h);
            g.fillStyle = "rgba(255,226,170,.14)"; g.beginPath(); g.ellipse(r.x + r.w / 2, r.y + 90, 96, 86, 0, 0, 6.283); g.fill(); g.fillStyle = "rgba(20,8,0,.35)"; g.beginPath(); g.ellipse(r.x + r.w / 2, r.y + 168, 62, 8, 0, 0, 6.283); g.fill();
            const got = M.VESSELS.find(v => M.KINDS[v].vessel === k && state.typed.includes(v)); const flat = k === "red" || k === "sgraffito", hh = got ? (flat ? 58 : 92) : 118; D.vessel(g, k, r.x + r.w / 2 - (got ? 52 : 0), r.y + 168, hh); if (got) D.vessel(g, k, r.x + r.w / 2 + 54, r.y + 168, hh, {dirt: 0.12, broken: trench().get(got).health <= 0});
            g.fillStyle = "#f7edd6"; g.fillRect(r.x + 8, r.y + 180, r.w - 16, 46); D.text(g, T.name, r.x + r.w / 2, r.y + 199, {size: 14, weight: 800, align: "center"}); D.text(g, M.spanText(T.from, T.to), r.x + r.w / 2, r.y + 218, {size: 14, weight: 700, color: "#9a3f1c", align: "center"});
        });
        D.paper(g, 784, 66, 388, 82); D.text(g, "Tapdığınız qablar", 802, 94, {size: 18, weight: 800}); D.para(g, "Formasına, ağzına və naxışına baxın, tipinin rəfinə çəkin.", 802, 116, 352, {size: 14});
        M.VESSELS.forEach((k, i) => {
            const s = stand(i); g.fillStyle = "rgba(60,30,10,.22)"; g.beginPath(); g.ellipse(s.x + 20, s.y + 4, 74, 12, 0, 0, 6.283); g.fill();
            if (state.typed.includes(k)) { D.text(g, "yerini tapdı", s.x + 20, s.y - 40, {size: 14, color: "#6b4a26", align: "center"}); return; }
            if (!known(k)) { g.strokeStyle = "rgba(90,56,24,.5)"; g.setLineDash([6, 6]); g.lineWidth = 2; draw.roundRect(g, s.x - 40, s.y - 118, 120, 116, 12); g.stroke(); g.setLineDash([]); D.text(g, "hələ xəndəkdə", s.x + 20, s.y - 54, {size: 14, color: "#5f3f1e", align: "center"}); return; }
            const d = drag?.k === k; D.vessel(g, M.KINDS[k].vessel, d ? drag.x : s.x + 20, (d ? drag.y : s.y) + (d ? 60 : 0), d ? 128 : 118, {dirt: 0.14, broken: trench().get(k).health <= 0});
            if (!d) D.text(g, trench().get(k).health <= 0 ? "parça" : `${trench().get(k).d} sm`, s.x + 20, s.y + 28, {size: 14, weight: 700, color: s.y > 500 ? "#ffe9c4" : "#5f3f1e", align: "center"});
        });
    }

    // ── ardıcıllıq ──
    const poolRect = id => { const i = M.shuffled.indexOf(id); return {x: 396, y: 92 + i * 68, w: 330, h: 60}; };
    function card(g, id, r, lift) {
        const u = {l5: "L5", l4: "L4", l3: "L3", cut: "P", fill: "P", l2: "L2", l1: "L1"}[id]; g.fillStyle = "rgba(40,20,5,.28)"; draw.roundRect(g, r.x + (lift ? 7 : 3), r.y + (lift ? 9 : 4), r.w, r.h, 9); g.fill();
        g.fillStyle = "#fdf6e4"; draw.roundRect(g, r.x, r.y, r.w, r.h, 9); g.fill(); g.strokeStyle = "rgba(110,76,36,.6)"; g.lineWidth = 1.5; g.stroke(); g.fillStyle = M.UNITS[u].color; draw.roundRect(g, r.x + 8, r.y + 8, 40, r.h - 16, 5); g.fill();
        if (id === "cut") { g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(r.x + 15, r.y + 16); g.lineTo(r.x + 21, r.y + 44); g.lineTo(r.x + 35, r.y + 44); g.lineTo(r.x + 41, r.y + 16); g.stroke(); }
        D.text(g, M.EVENTS[id], r.x + 60, r.y + 37, {size: 16, weight: 800});
    }
    function drawOrder(g, t) {
        g.drawImage(backdrop("wood"), 0, 0);
        D.text(g, "ən cavan (üstdə)", 40, 82, {size: 15, weight: 800, color: "#5f3a16"}); D.text(g, "Hadisələr", 396, 82, {size: 15, weight: 800, color: "#5f3a16"});
        for (let i = 0; i < 7; i++) { const r = slot(i), hot = drag && inside(r, stage.pointer); g.fillStyle = hot ? "rgba(255,240,200,.8)" : "rgba(90,56,24,.16)"; draw.roundRect(g, r.x, r.y, r.w, r.h, 9); g.fill(); g.strokeStyle = "rgba(90,56,24,.5)"; g.setLineDash([6, 5]); g.lineWidth = 1.5; g.stroke(); g.setLineDash([]); if (!state.slots[i]) D.text(g, i === 6 ? "ən qədim" : i === 0 ? "ən cavan" : String(7 - i), r.x + r.w / 2, r.y + 36, {size: 15, color: "#6b4a26", align: "center"}); }
        for (const id of M.shuffled) { if (drag?.k === id) continue; const i = state.slots.indexOf(id); card(g, id, i >= 0 ? slot(i) : poolRect(id)); }
        D.paper(g, 748, 66, 424, 316); D.text(g, "Kəsik", 766, 92, {size: 17, weight: 800}); g.save(); draw.roundRect(g, 766, 102, 388, 262, 6); g.clip(); g.drawImage(wallImage(), 766, 102, 388, 262);
        const S = trench().surf; g.fillStyle = "rgba(56,42,28,.94)"; g.beginPath(); g.moveTo(766, 364); for (let i = 0; i < S.length; i++) g.lineTo(766 + (i + 0.5) / S.length * 388, 102 + S[i] / M.MAX_DEPTH * 262); g.lineTo(1154, 364); g.fill(); g.restore();
        if (Math.max(...S) < 100) D.text(g, "xəndək hələ dayazdır", 960, 250, {size: 15, weight: 700, color: "#ffe9c4", align: "center"});
        const coin = trench().get("coin"); D.paper(g, 748, 394, 424, 94); D.text(g, "Quyu ən tez neçənci ildə dolub?", 766, 420, {size: 16, weight: 800}); D.text(g, String(state.tpq), 1150, 432, {size: 26, weight: 800, color: "#9a3f1c", align: "right"});
        D.para(g, coin.context ? `Dolğudakı sikkənin ili ${trench().site.coin}. Aşağıdakı oxda qırmızı nişanı çəkin.` : "Dolğudan üstündə il olan əşya hələ tapılmayıb.", 766, 444, 296, {size: 14});
        D.button(g, CHECK, "Ardıcıllığı yoxla", {hover: hover === "check", size: 18});
        if (drag) card(g, drag.k, {x: drag.x - 165, y: drag.y - 30, w: 330, h: 60}, true);
    }
    function tpqMark(g, t) { const x = axisX(state.tpq); g.strokeStyle = "#c0301c"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 588); g.lineTo(x, AXIS.y + 24); g.stroke(); g.fillStyle = "#c0301c"; g.beginPath(); g.moveTo(x - 11, 580); g.lineTo(x + 11, 580); g.lineTo(x + 11, 594); g.lineTo(x, 606); g.lineTo(x - 11, 594); g.closePath(); g.fill(); }

    function targetAt(p) {
        if (state.mode === "carbon") {
            for (const [n, r] of [["clean", CLEAN], ["measure", MEASURE], ["accept", ACCEPT]]) if (inside(r, p)) return n;
            const i = M.SAMPLES.findIndex((k, n) => inside(jar(n), p)); if (i >= 0) return "jar:" + M.SAMPLES[i];
            if (p.x > PLOT.x - 20 && p.x < PLOT.x + PLOT.w + 20 && p.y > PLOT.y - 10 && p.y < PLOT.y + PLOT.h + 10) return "plot";
        } else if (state.mode === "types") { const k = vessels().find(v => !state.typed.includes(v) && Math.abs(p.x - homeOf(v).x - 20) < 70 && p.y > homeOf(v).y - 130 && p.y < homeOf(v).y + 10); if (k) return "v:" + k; }
        else if (state.mode === "order") {
            if (inside(CHECK, p)) return "check"; if (Math.abs(p.x - axisX(state.tpq)) < 24 && p.y > 572) return "tpq";
            for (const id of M.shuffled) { const i = state.slots.indexOf(id); if (inside(i >= 0 ? slot(i) : poolRect(id), p)) return "e:" + id; }
        }
        return null;
    }
    function down(p) {
        const k = targetAt(p); if (!k) return null; const plot = q => hooks.age(plotAge(q.x));
        if (k === "plot") { plot(p); return {move: plot, up: hooks.changed}; }
        if (k === "tpq") return {move: q => hooks.tpq(axisYear(q.x)), up: hooks.changed};
        if (k.startsWith("v:") || k.startsWith("e:")) {
            const id = k.slice(2); drag = {k: id, x: p.x, y: p.y, type: k[0]};
            return {move(q) { drag.x = q.x; drag.y = q.y; }, up(q) { const d = drag; drag = null; if (d.type === "v") { const i = TYPES.findIndex((_, n) => inside(cell(n), q)); if (i >= 0) hooks.type(id, TYPES[i]); } else { let i = -1; for (let n = 0; n < 7; n++) if (inside(slot(n), q)) i = n; hooks.slot(id, i); } }};
        }
        return {up(q) { if (targetAt(q) !== k) return; if (k.startsWith("jar:")) hooks.sample(k.slice(4)); else hooks[k](); }};
    }
    return {
        targetAt, down, axisX,
        update(dt) { dust.update(dt); hover = stage.pointer.inside ? targetAt(stage.pointer) : null; },
        spark(x, y, color = "#ffd27a") { dust.emit({x, y, count: 22, kind: "dot", spread: 6.283, speed: 190, life: 0.8, size: 3.4, color, gravity: 200}); },
        burstAt(type) { const r = cell(TYPES.indexOf(type)); this.spark(r.x + r.w / 2, r.y + 100); },
        draw(g, t) { if (state.mode === "carbon") drawCarbon(g, t); else if (state.mode === "types") drawTypes(g, t); else drawOrder(g, t); axis(g); if (state.mode === "order") tpqMark(g, t); if (drag?.type === "v") { const k = drag.k; D.vessel(g, M.KINDS[k].vessel, drag.x, drag.y + 60, 128, {dirt: 0.14, broken: trench().get(k).health <= 0}); } dust.draw(g); },
    };
}
