// Bakteriyalar 1–2 — böyümə əyrisi (mikroskop + iki nöqtə ilə ikiləşmə vaxtı) və durulaşdırma (koloniyaların qələmlə sayılması).
import * as M from "./med_microbe_model.js";
import {CORAL, GOLD, INK, SOFT, TEAL, inside, pow10, sci} from "./med_microbe_draw.js";
import {nth} from "../shared/nth.js";

const EYE = {x: 262, y: 338, r: 204}, CARD = {x: 566, y: 62, w: 612, h: 632}, P = {x: 632, y: 112, w: 520, h: 370};
export function createGrowth(ctx, st, D, api) {
    const {stage, kit} = ctx, {fx} = kit, fmt = kit.fmt, W = st.growth, on = () => st.mode === "growth";
    let pts = M.samples(W.T, W.seed), sp = M.span(W.T), hot = "", run = false;
    const RUN = {x: CARD.x + 24, y: 636, w: 176, h: 44}, LOG = {x: CARD.x + 214, y: 636, w: 150, h: 44};
    const X = t => P.x + (t / sp) * P.w, Y = N => P.y + P.h - ((Math.log10(N) - 4.5) / 5.3) * P.h, last = () => Math.round(W.at * (M.G.points - 1));
    // çubuqlar: hər hüceyrə anasının yanında yaranır
    const r = D.noise(77), rods = [{x: -40, y: -20, a: 0.4}, {x: 50, y: 30, a: 2}, {x: 10, y: -70, a: 1.2}, {x: -20, y: 70, a: 2.7}]; for (let i = 4; i < 240; i++) { const m = rods[Math.floor(i / 2)], a = r() * 6.28, d = 26 + r() * 46; let x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d; const q = Math.hypot(x, y); if (q > EYE.r - 14) { const k = (r() * 0.9) * (EYE.r - 14) / q; x *= k; y *= k; } rods.push({x, y, a: r() * 3.14}); }
    const now = () => M.cells(W.at * sp, W.T), seen = () => Math.min(240, 4 * (now() / M.G.N0) ** 0.413);
    const pair = () => M.fromPair(pts[Math.min(W.m[0], W.m[1])], pts[Math.max(W.m[0], W.m[1])]);
    function start() { if (W.at >= 1) { W.seed = (W.seed % 99999) + 1; pts = M.samples(W.T, W.seed); W.at = 0; W.logged = false; } run = !run; ctx.hint(run ? "" : "Dayandırıldı. Davam etmək üçün düyməni yenidən basın."); ctx.sound?.play("click"); }
    function setT(v) { if (v === W.T) return; W.T = v; W.seed = (W.seed % 99999) + 1; pts = M.samples(v, W.seed); sp = M.span(v); W.at = 0; run = false; W.logged = false; }
    function log() {
        if (W.at < 1) { ctx.toast("Əvvəlcə inkubatoru işə salın və əyrinin sonunu gözləyin.", {kind: "warn"}); return; }
        const q = pair(), err = q.td / M.doubling(W.T) - 1;
        if (q.n < 3) { ctx.toast("Nöqtələr yaxındır: aralarında ən azı 3 ikiləşmə olsun.", {kind: "warn"}); return; }
        const ok = Math.abs(err) <= 0.1; api.log(["Böyümə əyrisi", `${W.T} °C, ${fmt(q.n, 1)} ikiləşmə`, `T₂ = ${fmt(q.td, 1)} dəq`, ok ? "düz hissə" : "düz hissədə deyil"]);
        if (!ok) { ctx.sound?.play("error"); ctx.toast(q.td > 0 && err > 0 ? "Nöqtələrdən biri lag və ya durğun fazaya düşür. Onları əyrinin düz hissəsinə çəkin." : "Nöqtələri əyrinin düz hissəsində bir-birindən uzaqlaşdırın.", {kind: "warn"}); return; }
        W.log = W.log.filter(a => a[0] !== W.T).concat([[W.T, Math.round(q.td * 10) / 10]]).slice(-20); draws(); ctx.changed();
        if (W.T === 37) api.win("doubling", `37 °C-də hüceyrələr hər ${fmt(q.td, 0)} dəqiqədən bir ikiləşir.`);
        if (W.log.length >= 4 && W.log.some(a => a[0] <= 28) && W.log.some(a => a[0] >= 41)) api.win("temperature", "Soyuqda yavaş, 37 °C-də ən sürətli, 41 °C-dən sonra yenə yavaş.");
        else if (W.T !== 37) ctx.toast("Ölçmə yazıldı. Temperaturu dəyişib müqayisə edin.");
    }
    stage.on("update", dt => { if (!on() || !run || !dt) return; const was = last(); W.at = Math.min(1, W.at + dt / 7); if (last() !== was && last() % 4 === 0) ctx.sound?.play("tick", {volume: 0.25, pitch: 0.8 + W.at}); if (W.at >= 1) { run = false; ctx.hint("İki nöqtəni əyrinin düz hissəsinə çəkin, sonra jurnala yazın."); ctx.changed(); } });
    stage.on("background", g => {
        if (!on()) return; D.lab(g); D.eyepiece(g, EYE.x, EYE.y, EYE.r);
        const n = seen(), full = Math.floor(n), s = 9;
        for (let i = 0; i < full; i++) { const q = rods[i], t = stage.time, busy = i * 2 < n * 1 && W.at > 0.12 && W.at < 0.75, grow = busy ? (Math.sin(t * 2 + i) + 1) / 2 : 0.2; D.rod(g, EYE.x + q.x * 0.93 + Math.sin(t * 1.7 + i) * 1.6, EYE.y + q.y * 0.93 + Math.cos(t * 1.4 + i * 2) * 1.6, q.a + Math.sin(t * 0.6 + i) * 0.06, 12 + grow * 9, s, i % 7 ? "#3f8f7f" : "#5aa77a", grow > 0.75 ? 1 : 0); }
        D.tag(g, "Mikroskop görüntüsü (şərti say)", EYE.x, 594, {size: 14});
        D.panel(g, 90, 628, 344, 62, 10, "#2b3a3f", "#152024"); D.text(g, `${fmt(W.T, 0)} °C`, 112, 668, 25, "#ffc06b", "left", 800); D.text(g, `${fmt(W.at * sp, 1)} saat`, 412, 668, 22, "#a7f3d0", "right", 800); D.text(g, "inkubator", 262, 666, 14, "#c9d6d8", "center", 650);
        D.card(g, CARD); D.text(g, "Böyümə əyrisi", CARD.x + 24, CARD.y + 30, 17, TEAL, "left", 800); D.text(g, "hüceyrə/ml (loqarifmik şkala)", CARD.x + CARD.w - 24, CARD.y + 30, 14, SOFT, "right");
        g.lineWidth = 1; for (let e = 5; e <= 9; e++) { g.strokeStyle = "#dfddcf"; g.beginPath(); g.moveTo(P.x, Y(10 ** e)); g.lineTo(P.x + P.w, Y(10 ** e)); g.stroke(); D.text(g, pow10(e), P.x - 12, Y(10 ** e) + 5, 14, SOFT, "right"); }
        for (let i = 0; i <= 5; i++) D.text(g, fmt((sp * i) / 5, 0), P.x + (P.w * i) / 5, P.y + P.h + 22, 13, SOFT, "center"); D.text(g, "saat", P.x + P.w, P.y + P.h + 42, 13, SOFT, "right");
        g.strokeStyle = "#8a9a9b"; g.lineWidth = 2; g.beginPath(); g.moveTo(P.x, P.y); g.lineTo(P.x, P.y + P.h); g.lineTo(P.x + P.w, P.y + P.h); g.stroke();
        const k = last(); g.fillStyle = "#2a8f96"; for (let i = 0; i <= k; i++) { g.beginPath(); g.arc(X(pts[i].t), Y(pts[i].N), 4.5, 0, 6.283); g.fill(); }
        if (!W.at && !run) D.tag(g, "«İnkubatoru işə sal» düyməsini basın: nöqtələr bura düşəcək", P.x + P.w / 2, P.y + 180, {size: 14, bg: "#e3f2f1"});
        if (W.at >= 1) {
            const [a, b] = W.m.map(i => pts[i]); g.strokeStyle = CORAL; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X(a.t), Y(a.N)); g.lineTo(X(b.t), Y(b.N)); g.stroke();
            W.m.forEach((m, i) => { const q = pts[m], x = X(q.t), y = Y(q.N); g.setLineDash([5, 5]); g.strokeStyle = "rgba(200,80,47,.6)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x, P.y + P.h); g.stroke(); g.setLineDash([]); g.fillStyle = hot === "m" + i ? "#ffe9df" : "#fff"; g.strokeStyle = CORAL; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 14, 0, 6.283); g.fill(); g.stroke(); D.text(g, String(i + 1), x, y + 5, 14, CORAL, "center", 800); });
            const q = pair(); D.text(g, `1: ${sci(pts[W.m[0]].N)}   2: ${sci(pts[W.m[1]].N)} hüceyrə/ml`, CARD.x + 24, 556, 15, INK, "left", 700); D.text(g, q.n > 0 ? `${fmt(q.n, 1)} ikiləşmə, ${fmt(Math.abs(pts[W.m[1]].t - pts[W.m[0]].t), 1)} saat` : "Artım yoxdur", CARD.x + 24, 582, 15, SOFT, "left", 650); D.text(g, `T₂ = ${Number.isFinite(q.td) ? fmt(q.td, 1) : "—"} dəq`, CARD.x + 24, 614, 21, CORAL, "left", 800);
        }
        else { D.text(g, "T₂ = Δt / lg₂(N₂ / N₁)", CARD.x + 24, 566, 19, INK, "left", 800); D.text(g, "Əyri bitəndə iki nöqtəni düz (üstlü) hissəyə qoyacaqsınız.", CARD.x + 24, 596, 15, SOFT); }
        D.button(g, RUN, run ? "Dayandır" : W.at >= 1 ? "Yeni kultura" : "İnkubatoru işə sal", {on: W.at < 1 && !run, hot: hot === "run"}); D.button(g, LOG, "Jurnala yaz", {hot: hot === "log", on: W.at >= 1});
    });
    stage.add({z: 20, cursor: "pointer",
        hit(p) { hot = ""; if (!on()) return false; if (inside(p, RUN)) hot = "run"; if (inside(p, LOG)) hot = "log"; if (W.at >= 1) W.m.forEach((m, i) => { if (Math.hypot(p.x - X(pts[m].t), p.y - Y(pts[m].N)) < 24) hot = "m" + i; }); return !!hot; },
        onPointerDown() { const h = hot; if (h[0] === "m") return {move(q) { hot = h; mark(Number(h[1]), Math.round(((q.x - P.x) / P.w) * (M.G.points - 1))); }, up: () => ctx.changed()}; return {up: () => (h === "run" ? start() : log())}; },
    });
    function mark(i, v) { v = fx.clamp(v, 0, M.G.points - 1); if (v === W.m[1 - i] || v === W.m[i]) return; W.m[i] = v; mS[i].set(v); ctx.sound?.play("tick", {volume: 0.3}); }
    const S = ctx.side.section("Kultura"), tS = S.slider({label: "Temperatur", min: 18, max: 44, step: 1, value: W.T, unit: "°C", digits: 0, onInput: setT, onChange: () => ctx.changed()}), row = S.row(); row.button({label: "İşə sal / dayandır", kind: "primary", onClick: start}); row.button({label: "Jurnala yaz", onClick: log});
    const mS = [0, 1].map(i => S.slider({label: `${nth(i + 1)} nöqtənin nömrəsi`, min: 0, max: M.G.points - 1, step: 1, value: W.m[i], digits: 0, onInput: v => { if (v === W.m[1 - i]) mS[i].set(W.m[i]); else W.m[i] = v; }, onChange: () => ctx.changed()}));
    const chart = ctx.bottom.chart({title: "İkiləşmə vaxtı temperaturdan asılı olaraq", x: {label: "°C", min: 15, max: 47}, y: {label: "T₂, dəq", min: 0, max: 120}, series: [{id: "a", color: CORAL, type: "dots"}]}); function draws() { chart.set("a", W.log); }
    function sync() { pts = M.samples(W.T, W.seed); sp = M.span(W.T); run = false; tS.set(W.T); mS.forEach((s, i) => s.set(W.m[i])); draws(); }
    return {sections: [S.host], chart: chart.el, sync, leave() { run = false; }, hint: () => ctx.hint(W.at >= 1 ? "İki nöqtəni əyrinin düz hissəsinə çəkin." : "İnkubatoru işə salın və bakteriyaların çoxalmasını izləyin."),
        read(q) { q.set("N", sci(now())); q.set("t", W.at * sp); q.set("n", W.at >= 1 && pair().n > 0 ? pair().n : "—"); q.set("td", W.at >= 1 && Number.isFinite(pair().td) ? pair().td : "—"); }};
}

// ── 2. Durulaşdırma və koloniyalar ───────────────────────────────────
const DISH = {x: 900, y: 350, r: 226}, NOTE = {x: 24, y: 62, w: 600, h: 262}, RACK = {y: 652, x: 66, step: 84};
export function createCount(ctx, st, D, api) {
    const {stage, kit} = ctx, {fx} = kit, fmt = kit.fmt, C = st.count, on = () => st.mode === "count";
    let grow = C.n >= 0 ? 1 : 0, hot = "", spots = [];
    const lawn = () => C.n > 900;
    function layout() { const r = M.rng(C.seed * 31 + C.k * 7 + C.plates); spots = Array.from({length: lawn() || C.n < 0 ? 0 : C.n}, () => { const a = r() * 6.283, d = Math.sqrt(r()) * (DISH.r - 20); return {x: DISH.x + Math.cos(a) * d, y: DISH.y + Math.sin(a) * d, s: 3.6 + r() * 2.6}; }); }
    const marked = () => C.marks.length, set = new Set(C.marks);
    function pour(k) { if (C.n >= 0 && grow < 1) return; C.k = k; C.plates++; C.n = M.plate(M.stock(C.seed), k, M.rng(C.seed * 13 + C.plates * 101 + k)); C.marks = []; set.clear(); C.done = false; layout(); grow = 0; ctx.sound?.play("pour", {volume: 0.7}); ctx.hint("Kasa inkubatordadır: hər canlı hüceyrədən bir koloniya yaranır."); ctx.changed(); syncPanel(); }
    function mark(i) { if (set.has(i)) return; set.add(i); C.marks.push(i); if (C.marks.length % 3 === 0) ctx.sound?.play("tick", {volume: 0.3, pitch: 1.4}); }
    const tubes = Array.from({length: M.STEPS}, (_, k) => stage.add({
        x: RACK.x + k * RACK.step, y: RACK.y, w: 60, h: 186, z: 20, draggable: true, tube: true, k, update() { this.inert = !on(); },
        onDrop() { return false; }, draw(g, s, o) { if (!on()) return; D.tube(g, this.x, this.y, Math.max(0, 1 - k * 0.24), k ? pow10(-k) : "1", {hot: o.hovered || o.dragging}); },
    }));
    const zone = stage.zone({x: DISH.x - DISH.r, y: DISH.y - DISH.r, w: DISH.r * 2, h: DISH.r * 2, label: "", accepts: o => !!o.tube && on(), onDrop(o) { pour(o.k); return false; }});
    const CHECK = {x: NOTE.x + 424, y: NOTE.y + 202, w: 156, h: 42}, EX = [{x: NOTE.x + 278, y: NOTE.y + 202, w: 42, h: 42}, {x: NOTE.x + 372, y: NOTE.y + 202, w: 42, h: 42}], MAN = {x: NOTE.x + 28, y: NOTE.y + 223, w: 176};
    const answer = () => C.man * 10 ** C.exp;
    function check() {
        if (C.n < 0 || grow < 1) { ctx.toast("Əvvəlcə şüşələrdən birini kasaya tökün.", {kind: "warn"}); return; }
        if (!M.countable(C.n)) { ctx.toast(C.n > 300 ? "Koloniya çoxdur, bir-birinə qarışır. Daha çox durulaşdırılmış şüşə götürün." : "Koloniya azdır, təsadüfi xəta böyükdür. Daha az durulaşdırılmış şüşə götürün.", {kind: "warn"}); return; }
        if (marked() < C.n) { ctx.toast(`Sayılmayan koloniya qalıb: ${C.n - marked()}. Qələmi onların üzərindən keçirin.`, {kind: "warn"}); return; }
        const right = M.cfu(C.n, C.k), ok = Math.abs(answer() / right - 1) <= 0.05; api.log(["Koloniya sayı", `durulaşdırma ${pow10(-C.k)}, ${C.n} koloniya`, `C = ${sci(answer(), 2)} KƏV/ml`, ok ? "düzdür" : "hesab səhvdir"]);
        if (ok) { C.done = true; api.win("cfu", `İlkin kulturada 1 ml-də təxminən ${sci(right)} canlı hüceyrə var.`); } else { ctx.sound?.play("error"); ctx.toast("Hesabı yoxlayın: sayı həm durulaşdırmaya, həm də 0,1 ml həcmə bölmək lazımdır.", {kind: "warn"}); } ctx.changed();
    }
    stage.on("update", dt => { zone.disabled = !on(); if (!on() || !dt || C.n < 0 || grow >= 1) return; grow = Math.min(1, grow + dt / 2.4); if (grow >= 1) { ctx.hint(lawn() || C.n > 300 ? "Saymaq olmur: daha çox durulaşdırılmış şüşəni götürün." : C.n < 30 ? "30-dan az koloniya: daha az durulaşdırılmış şüşəni götürün." : "Qələmi koloniyaların üzərindən keçirib sayın."); syncPanel(); } });
    stage.on("background", g => {
        if (!on()) return; D.lab(g); D.card(g, NOTE);
        D.text(g, "Hesab vərəqi", NOTE.x + 24, NOTE.y + 32, 17, TEAL, "left", 800); D.text(g, "C = koloniya sayı / (durulaşdırma × 0,1 ml)", NOTE.x + 24, NOTE.y + 66, 17, INK, "left", 750);
        D.text(g, C.n < 0 ? "Şüşə seçilməyib" : `Kasada: ${pow10(-C.k)} durulaşdırmadan 0,1 ml`, NOTE.x + 24, NOTE.y + 98, 15, SOFT); D.text(g, `Sayılan koloniya: ${marked()}`, NOTE.x + 24, NOTE.y + 126, 16, CORAL, "left", 800); D.text(g, "Etibarlı say: 30–300 koloniya", NOTE.x + 330, NOTE.y + 126, 15, SOFT);
        D.text(g, `Cavab: C = ${fmt(C.man, 2)}·${pow10(C.exp)} KƏV/ml`, NOTE.x + 24, NOTE.y + 174, 20, INK, "left", 800);
        g.fillStyle = "#cfd8d4"; D.roundRect(g, MAN.x, MAN.y - 4, MAN.w, 8, 4); g.fill(); const mx = MAN.x + ((C.man - 1) / 8.99) * MAN.w; g.fillStyle = hot === "man" ? "#e3f2f1" : "#fff"; g.strokeStyle = TEAL; g.lineWidth = 3.5; g.beginPath(); g.arc(mx, MAN.y, 13, 0, 6.283); g.fill(); g.stroke();
        D.button(g, EX[0], "−", {hot: hot === "e0", size: 20}); D.text(g, pow10(C.exp), NOTE.x + 346, NOTE.y + 230, 18, INK, "center", 800); D.button(g, EX[1], "+", {hot: hot === "e1", size: 20}); D.button(g, CHECK, C.done ? "Düzdür" : "Yoxla", {on: true, hot: hot === "check"});
        D.panel(g, 26, 616, 596, 46, 8, "#7d8f92", "#4c5e62"); for (let k = 0; k < M.STEPS; k++) { g.fillStyle = "rgba(10,25,28,.5)"; g.beginPath(); g.ellipse(RACK.x + k * RACK.step, 620, 26, 6, 0, 0, 6.283); g.fill(); }
        D.text(g, "Hər şüşə əvvəlkindən 10 dəfə durudur", 318, 418, 15, "#eaf6f4", "center", 700); for (let k = 0; k < M.STEPS - 1; k++) { const x = RACK.x + k * RACK.step; g.strokeStyle = "rgba(255,216,128,.85)"; g.lineWidth = 2; g.beginPath(); g.arc(x + RACK.step / 2, 466, 28, 3.5, 5.7); g.stroke(); }
        D.dish(g, DISH.x, DISH.y, DISH.r);
        if (C.n >= 0) { const e = fx.ease.outCubic(grow); if (lawn()) { g.fillStyle = `rgba(250,246,224,${0.85 * e})`; g.beginPath(); g.arc(DISH.x, DISH.y, DISH.r - 6, 0, 6.283); g.fill(); g.fillStyle = `rgba(214,200,150,${0.5 * e})`; for (let i = 0; i < 700; i++) { const a = i * 2.4, d = Math.sqrt(i / 700) * (DISH.r - 12); g.fillRect(DISH.x + Math.cos(a) * d, DISH.y + Math.sin(a) * d, 3, 3); } } else for (const [c, dy, k] of [["rgba(110,80,20,.35)", 1.6, 1.08], ["#fbf6df", 0, 1], ["#ffffff", -1.2, 0.35]]) { g.fillStyle = c; g.beginPath(); for (const q of spots) { const s = Math.max(0.1, q.s * e * k); g.moveTo(q.x + s, q.y + dy); g.arc(q.x, q.y + dy, s, 0, 6.283); } g.fill(); }
            g.strokeStyle = CORAL; g.lineWidth = 2; g.beginPath(); for (const i of C.marks) { const q = spots[i]; if (q) { g.moveTo(q.x + q.s + 2.5, q.y); g.arc(q.x, q.y, q.s + 2.5, 0, 6.283); } } g.stroke(); }
        D.gloss(g, DISH.x, DISH.y, DISH.r);
        D.tag(g, C.n < 0 ? "Şüşəni buraya sürükləyin" : grow < 1 ? "İnkubasiya gedir" : lawn() ? "Bütöv örtük, saymaq olmur" : `Sayılıb: ${marked()}`, DISH.x, C.n < 0 ? DISH.y : 624, {size: 16});
    });
    stage.on("overlay", g => { if (!on() || hot !== "pen" || !stage.pointer.inside) return; const {x, y} = stage.pointer; g.save(); g.translate(x, y); g.rotate(0.6); D.panel(g, -6, -96, 12, 78, 4, "#e8694a", "#a83c22"); g.fillStyle = "#33424b"; g.beginPath(); g.moveTo(-6, -18); g.lineTo(6, -18); g.lineTo(0, 0); g.fill(); g.restore(); });
    const sweep = p => { spots.forEach((q, i) => { if (Math.hypot(q.x - p.x, q.y - p.y) < 17) mark(i); }); };
    stage.add({z: 10, cursor: "crosshair", hit(p) { hot = ""; if (!on()) return false; if (inside(p, CHECK)) hot = "check"; EX.forEach((r, i) => { if (inside(p, r)) hot = "e" + i; }); if (p.x > MAN.x - 16 && p.x < MAN.x + MAN.w + 16 && Math.abs(p.y - MAN.y) < 20) hot = "man"; if (C.n >= 0 && grow >= 1 && !lawn() && Math.hypot(p.x - DISH.x, p.y - DISH.y) < DISH.r) hot = "pen"; return !!hot; },
        onPointerDown(p) { const h = hot; if (h === "pen") { let last = p; sweep(p); return {move(q) { hot = "pen"; const n = Math.ceil(Math.hypot(q.x - last.x, q.y - last.y) / 12); for (let i = 1; i <= n; i++) sweep({x: last.x + ((q.x - last.x) * i) / n, y: last.y + ((q.y - last.y) * i) / n}); last = q; }, up: () => { syncPanel(); ctx.changed(); }}; }
            if (h === "man") { const put = q => { C.man = Math.round((1 + fx.clamp((q.x - MAN.x) / MAN.w, 0, 1) * 8.99) * 20) / 20; C.done = false; manS.set(C.man); }; put(p); return {move(q) { hot = h; put(q); }, up: () => ctx.changed()}; }
            return {up() { if (h === "check") check(); else setExp(C.exp + (h === "e1" ? 1 : -1)); }}; }});
    function setExp(v) { C.exp = fx.clamp(v, 3, 12); expS.set(C.exp); C.done = false; ctx.sound?.play("click", {volume: 0.5}); ctx.changed(); }
    const S = ctx.side.section("Əkin"), kC = S.chips({label: "Kasaya tökülən durulaşdırma", options: tubes.map(t => ({value: t.k, label: t.k ? pow10(-t.k) : "1"})), value: C.n < 0 ? null : C.k, onChange: pour});
    const part = S.button({label: "Kasanın növbəti hissəsini say", onClick: () => { if (C.n < 0 || grow < 1 || lawn()) return; let left = Math.ceil(C.n / 6); for (let i = 0; i < C.n && left > 0; i++) if (!set.has(i)) { mark(i); left--; } syncPanel(); ctx.changed(); }});
    const manS = S.slider({label: "Cavab: vuruq", min: 1, max: 9.95, step: 0.05, value: C.man, digits: 2, onInput: v => { C.man = Math.round(v * 20) / 20; C.done = false; }, onChange: () => ctx.changed()}), expS = S.slider({label: "Cavab: 10-un qüvvəti", min: 3, max: 12, step: 1, value: C.exp, digits: 0, onInput: v => { C.exp = v; C.done = false; }, onChange: () => ctx.changed()});
    const row = S.row(); row.button({label: "Yoxla", kind: "primary", onClick: check}); row.button({label: "Yeni kultura", onClick: () => { C.seed = (C.seed * 7 + 13) % 99991; C.n = -1; C.marks = []; C.done = false; sync(); ctx.changed(); }});
    function syncPanel() { kC.set(C.n < 0 ? null : C.k); part.disable(C.n < 0 || lawn() || marked() >= C.n); }
    function sync() { set.clear(); C.marks.forEach(i => set.add(i)); grow = C.n >= 0 ? 1 : 0; layout(); manS.set(C.man); expS.set(C.exp); syncPanel(); }
    return {sections: [S.host], sync, hint: () => ctx.hint("Bir sınaq şüşəsini tutub aqarlı kasanın üzərinə aparın."), read(q) { q.set("k", C.n < 0 ? "—" : pow10(-C.k)); q.set("m", marked()); q.set("w", C.n < 0 || grow < 1 ? "—" : lawn() || C.n > 300 ? "çoxdur" : C.n < 30 ? "azdır" : "yararlıdır"); q.set("c", sci(answer(), 2)); }};
}
export {GOLD};
