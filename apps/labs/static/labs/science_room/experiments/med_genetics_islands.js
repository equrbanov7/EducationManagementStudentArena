// İrsiyyət 3 — göldə 12 ada: eyni başlanğıcdan çıxan populyasiyalarda allelin taleyi (genlərin dreyfi, seçmə, köç).
import * as M from "./med_genetics_model.js";

const TMAX = 120, CARD = {x: 716, y: 62, w: 464, h: 634}, PLOT = {x: 772, y: 128, w: 388, h: 330};
const SIZES = [10, 20, 100, 500, 1000];
const COLORS = ["#7b4fa8", "#c2571f", "#2f7f8f", "#b0832a", "#46823f", "#a83d5e", "#4a66a8", "#8a6a4a", "#6c8f2f", "#9a4f9a", "#2f8f6b", "#5c5c78"];

export function createIslands(ctx, st, D, api) {
    const {stage, kit} = ctx, {fx} = kit, fmt = kit.fmt, I = st.islands, on = () => st.mode === "islands";
    let rand = M.rng(I.seed), run = null, sel = -1, hot = "", acc = 0;
    const r0 = D.noise(909), spots = Array.from({length: 12}, (_, k) => ({
        x: 96 + (k % 4) * 163 + (Math.floor(k / 4) % 2 ? 18 : -2), y: 168 + Math.floor(k / 4) * 196 + (k % 2 ? 18 : -10), rot: r0() * 0.5 - 0.25,
        fl: Array.from({length: 26}, (_, i) => { const a = i * 2.4 + r0() * 0.5, R = Math.sqrt((i + 0.6) / 26); return {x: Math.cos(a) * R * 50, y: Math.sin(a) * R * 26 - 8, u: ((i * 11 + k * 5) % 26 + 0.5) / 26, ph: r0() * 6}; }).sort((a, b) => a.y - b.y),
    }));
    const fresh = () => ({t: 0, play: false, p: new Array(M.ISLANDS).fill(I.p0), path: Array.from({length: M.ISLANDS}, () => [I.p0]), H: [M.hetero([I.p0])], logged: false});
    run = fresh();

    function lake(g) {
        D.layer(g, "lake", 1200, 720, q => {
            const b = q.createLinearGradient(0, 0, 500, 720); b.addColorStop(0, "#8ed0d3"); b.addColorStop(0.5, "#55a9b6"); b.addColorStop(1, "#2f7c93"); q.fillStyle = b; q.fillRect(0, 0, 1200, 720);
            const s = q.createRadialGradient(140, 0, 20, 140, 0, 620); s.addColorStop(0, "rgba(255,250,220,.55)"); s.addColorStop(1, "rgba(255,250,220,0)"); q.fillStyle = s; q.fillRect(0, 0, 1200, 720);
            spots.forEach((o, k) => {
                q.save(); q.translate(o.x, o.y); q.rotate(o.rot * 0.3);
                const blob = (sx, sy, dy, c) => { q.beginPath(); for (let i = 0; i <= 48; i++) { const a = (i / 48) * 6.283, w = 1 + 0.06 * Math.sin(a * 3 + k) + 0.04 * Math.sin(a * 5 + k * 2); q.lineTo(Math.cos(a) * sx * w, Math.sin(a) * sy * w + dy); } q.closePath(); q.fillStyle = c; q.fill(); };
                blob(84, 54, 9, "rgba(14,70,90,.28)"); blob(82, 51, 3, "rgba(210,244,240,.45)"); blob(75, 45, 2, "#c9ae78"); blob(73, 43, -2, "#ecd9a6"); blob(64, 36, -6, "#5f9a4c"); blob(62, 34, -9, "#8cc067");
                for (let i = 0; i < 46; i++) { const a = i * 2.4, R = Math.sqrt(i / 46); q.strokeStyle = i % 2 ? "rgba(60,120,50,.5)" : "rgba(200,232,150,.55)"; q.lineWidth = 1.3; const x = Math.cos(a) * R * 56, y = Math.sin(a) * R * 29 - 8; q.beginPath(); q.moveTo(x, y); q.lineTo(x + 2, y - 5); q.stroke(); }
                q.restore();
            });
        });
        g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 2; g.lineCap = "round"; g.beginPath();
        for (let i = 0; i < 34; i++) { const x = (i * 97 + Math.sin(stage.time * 0.5 + i) * 14) % 700, y = 70 + (i * 173) % 640, w = 10 + 9 * Math.sin(stage.time * 1.1 + i * 2); if (w > 4 && !spots.some(o => Math.hypot((x - o.x) / 1.5, y - o.y) < 62)) { g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 3, x + w, y); } } g.stroke();
    }
    function bloom(g, x, y, s, purple) {
        const w = 20 * s;
        g.drawImage(blooms[purple ? 1 : 0], x - w / 2, y - w / 2, w, w);
    }
    const blooms = [["#ffffff", "#d9d3e4"], ["#a56ad0", "#6a3596"]].map(([a, b]) => { const c = document.createElement("canvas"); c.width = c.height = 40; const q = c.getContext("2d"); q.translate(20, 20); for (let i = 0; i < 5; i++) { q.save(); q.rotate(i * 1.2566); const p = q.createLinearGradient(0, -18, 0, 0); p.addColorStop(0, a); p.addColorStop(1, b); q.fillStyle = p; q.strokeStyle = "rgba(60,30,80,.45)"; q.beginPath(); q.ellipse(0, -10, 6.5, 8.5, 0, 0, 6.283); q.fill(); q.stroke(); q.restore(); } q.fillStyle = "#f4c23c"; q.beginPath(); q.arc(0, 0, 4.5, 0, 6.283); q.fill(); return c; });
    function islands(g) {
        spots.forEach((o, k) => {
            const p = run.p[k], q2 = (1 - p) ** 2, n = I.N <= 10 ? 10 : I.N <= 20 ? 15 : I.N <= 100 ? 20 : 26;
            if (hot === "i" + k || sel === k) { g.strokeStyle = COLORS[k]; g.lineWidth = 4; g.beginPath(); g.ellipse(o.x, o.y + 2, 84, 54, 0, 0, 6.283); g.stroke(); }
            for (const f of o.fl) if (f.u * 26 < n) bloom(g, o.x + f.x + Math.sin(stage.time * 1.5 + f.ph) * 1.2, o.y + f.y, 0.82, f.u * 26 / n > q2);
            const end = p === 0 ? "itib" : p === 1 ? "sabitləşib" : `p = ${fmt(p, 2)}`; D.tag(g, end, o.x, o.y + 52, {size: 14, bg: p === 0 ? "#fdeee6" : p === 1 ? "#efe3fa" : "rgba(255,255,255,.92)", color: p === 0 ? "#9a3412" : p === 1 ? "#5b2a86" : "#22313a"});
        });
        if (I.m > 0) { const a = Math.floor(stage.time / 4) % 12, b = (a * 5 + 3) % 12, k = (stage.time / 4) % 1, x = fx.lerp(spots[a].x, spots[b].x, k), y = fx.lerp(spots[a].y, spots[b].y, k); g.fillStyle = "#7a4a28"; g.beginPath(); g.moveTo(x - 17, y); g.lineTo(x + 17, y); g.lineTo(x + 10, y + 9); g.lineTo(x - 10, y + 9); g.fill(); g.fillStyle = "#fffdf4"; g.beginPath(); g.moveTo(x, y - 25); g.lineTo(x + 14, y - 3); g.lineTo(x, y - 3); g.fill(); }
    }
    const X = t => PLOT.x + (t / TMAX) * PLOT.w, Y = p => PLOT.y + PLOT.h * (1 - p);
    const PLAY = {x: CARD.x + 20, y: CARD.y + CARD.h - 60, w: 150, h: 42}, AGAIN = {x: CARD.x + 182, y: PLAY.y, w: 130, h: 42}, LOG = {x: CARD.x + 324, y: PLAY.y, w: 122, h: 42};
    function card(g) {
        g.fillStyle = "rgba(10,50,66,.3)"; D.roundRect(g, CARD.x + 4, CARD.y + 7, CARD.w, CARD.h, 14); g.fill(); D.panel(g, CARD.x, CARD.y, CARD.w, CARD.h, 14, "#fffef8", "#f3f0e2");
        D.text(g, "Bənövşəyi rəng allelinin tezliyi (p)", CARD.x + 20, CARD.y + 34, 17, "#4c2a6e", "left", 800);
        g.lineWidth = 1; for (let i = 0; i <= 4; i++) { const y = Y(i / 4); g.strokeStyle = "#dedac6"; g.beginPath(); g.moveTo(PLOT.x, y); g.lineTo(PLOT.x + PLOT.w, y); g.stroke(); D.text(g, fmt(i / 4), PLOT.x - 22, y + 5, 13, "#5d6a70", "right", 650); }
        for (let t = 0; t <= TMAX; t += 20) D.text(g, String(t), X(t), PLOT.y + PLOT.h + 20, 13, "#5d6a70", "center", 650); D.text(g, "nəsil", PLOT.x + PLOT.w, PLOT.y + PLOT.h + 38, 13, "#5d6a70", "right", 650);
        g.lineJoin = "round"; run.path.forEach((L, k) => { const f = sel === k; g.globalAlpha = sel < 0 || f ? 0.9 : 0.28; g.strokeStyle = COLORS[k]; g.lineWidth = f ? 4 : 2; g.beginPath(); L.forEach((p, t) => (t ? g.lineTo(X(t), Y(p)) : g.moveTo(X(0), Y(p)))); g.stroke(); g.beginPath(); g.fillStyle = COLORS[k]; g.arc(X(L.length - 1), Y(L[L.length - 1]), 3.5, 0, 6.283); g.fill(); }); g.globalAlpha = 1;
        const mean = run.p.reduce((a, b) => a + b, 0) / 12; g.strokeStyle = "#22313a"; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(X(0), Y(mean)); g.lineTo(X(run.t) + 26, Y(mean)); g.stroke(); g.setLineDash([]); if (run.t > 0) D.tag(g, "orta", Math.min(X(run.t) + 52, PLOT.x + PLOT.w - 22), Y(mean), {size: 13});
        // başlanğıc dəstəyi
        const y = Y(I.p0), k = (Math.sin(stage.time * 4) + 1) / 2; if (!run.t) { g.strokeStyle = `rgba(123,79,168,${0.25 + k * 0.5})`; g.lineWidth = 3; g.beginPath(); g.arc(X(0), y, 20, 0, 6.283); g.stroke(); }
        g.fillStyle = hot === "p" ? "#efe3fa" : "#fff"; g.strokeStyle = "#7b4fa8"; g.lineWidth = 3.5; g.beginPath(); g.arc(X(0), y, 12, 0, 6.283); g.fill(); g.stroke(); if (!run.t) D.tag(g, `başlanğıc p₀ = ${fmt(I.p0, 2)}, yuxarı-aşağı çəkin`, X(0) + 30, y, {size: 14, align: "left"});
        const f = M.fates(run.p), H = M.hetero(run.p), th = M.heteroTheory(I.p0, I.N, run.t);
        D.text(g, `Nəsil ${run.t}`, CARD.x + 20, 526, 19, "#22313a", "left", 800); D.text(g, `itib: ${f.lost}`, CARD.x + 190, 526, 16, "#9a3412", "left", 750); D.text(g, `sabitləşib: ${f.fixed}`, CARD.x + 290, 526, 16, "#5b2a86", "left", 750);
        D.text(g, `Heteroziqotluq H = ${fmt(H, 3)}`, CARD.x + 20, 558, 16, "#22313a", "left", 700); D.text(g, I.s || I.m ? "Seçmə və ya köç var: sadə düstur işləmir" : `H₀(1 − 1/2N)ᵗ = ${fmt(th, 3)}`, CARD.x + 20, 584, 14, "#5d6a70", "left", 650); D.text(g, `N = ${I.N}, seçmə s = ${fmt(I.s, 2)}, köç m = ${fmt(I.m, 3)}`, CARD.x + 20, 610, 14, "#5d6a70", "left", 650);
        D.button(g, PLAY, run.play ? "Dayandır" : run.t >= TMAX ? "Bitib" : "Nəsilləri keçir", {on: !run.play && run.t < TMAX, hot: hot === "play", size: 15}); D.button(g, AGAIN, "Yenidən", {hot: hot === "again", size: 15}); D.button(g, LOG, "Jurnala yaz", {hot: hot === "log", size: 15});
    }
    stage.on("background", g => { if (!on()) return; lake(g); islands(g); card(g); });
    stage.on("update", dt => {
        if (!on() || !run.play || !dt) return; acc += dt * 11;
        while (acc >= 1 && run.play) {
            acc--; const before = M.fates(run.p); run.p = M.generation(run.p, I, rand); run.t++; run.p.forEach((p, k) => run.path[k].push(p)); run.H.push(M.hetero(run.p)); const f = M.fates(run.p);
            if (f.lost > before.lost) ctx.sound?.play("drop", {volume: 0.5}); if (f.fixed > before.fixed) ctx.sound?.play("pop", {volume: 0.4});
            if (run.t % 2 === 0) draws(); if (run.t >= TMAX) { run.play = false; playB.setLabel("Nəsilləri keçir"); ctx.hint("120 nəsil keçdi. Jurnala yazın, sonra N və ya s-i dəyişin."); ctx.announce(`İtib ${f.lost}, sabitləşib ${f.fixed}`); }
        }
    });
    function play() { if (run.t >= TMAX) { ctx.toast("Müşahidə bitib. «Yenidən» düyməsi ilə eyni şərtlə təkrar edin."); return; } run.play = !run.play; playB.setLabel(run.play ? "Dayandır" : "Nəsilləri keçir"); ctx.hint(""); ctx.sound?.play("click"); }
    function again(keep) { if (keep !== true) I.seed = 1 + Math.floor(Math.random() * 1e6); rand = M.rng(I.seed); run = fresh(); acc = 0; playB?.setLabel("Nəsilləri keçir"); draws(); }
    function log() {
        if (run.t < 50) { ctx.toast("Ən azı 50 nəsil keçirin, sonra yazın.", {kind: "warn"}); return; }
        if (run.logged) { ctx.toast("Bu müşahidə artıq jurnaldadır."); return; }
        run.play = false; playB.setLabel("Nəsilləri keçir"); run.logged = true; const f = M.fates(run.p), H = M.hetero(run.p), q = 1 - run.p.reduce((a, b) => a + b, 0) / 12;
        api.log([`N = ${I.N}, p₀ = ${fmt(I.p0, 2)}, s = ${fmt(I.s, 2)}, m = ${fmt(I.m, 3)}`, `${run.t} nəsil: itib ${f.lost}, sabitləşib ${f.fixed}`, `H = ${fmt(H, 3)}, orta q = ${fmt(q, 2)}`, I.s ? "seçmə" : I.m ? "köç" : "təsadüf"]);
        I.runs.push({N: I.N, s: I.s, m: I.m, p0: I.p0, t: run.t}); if (I.runs.length > 30) I.runs.shift();
        if (M.fateDone(I.runs)) api.win("fate", "Kiçik populyasiyada təsadüf, böyük populyasiyada seçmə həll edir.");
        else ctx.toast("Yazıldı. Eyni p₀ ilə başqa N və ya s seçib müqayisə edin."); ctx.changed();
    }
    function draws() { const step = Math.max(1, Math.floor(run.H.length / 60)); chart.set("h", run.H.map((v, t) => [t, v]).filter((_, i) => i % step === 0 || i === run.H.length - 1)); chart.set("t", I.s || I.m ? [] : Array.from({length: 41}, (_, i) => [i * 3, M.heteroTheory(I.p0, I.N, i * 3)])); }
    const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    stage.add({z: 20, cursor: "pointer",
        hit(p) { hot = ""; if (!on()) return false; spots.forEach((o, k) => { if (Math.hypot((p.x - o.x) / 1.6, p.y - o.y) < 50) hot = "i" + k; }); if (inside(p, PLAY)) hot = "play"; if (inside(p, AGAIN)) hot = "again"; if (inside(p, LOG)) hot = "log"; if (Math.hypot(p.x - X(0), p.y - Y(I.p0)) < 26) hot = "p"; return !!hot; },
        onPointerDown() { const h = hot; if (h === "p") return {move(q) { hot = "p"; setP(Math.round(fx.clamp(1 - (q.y - PLOT.y) / PLOT.h, 0.05, 0.95) * 20) / 20); }, up: () => ctx.changed()}; return {up() { if (h === "play") play(); else if (h === "again") again(); else if (h === "log") log(); else { const k = Number(h.slice(1)); sel = sel === k ? -1 : k; } }}; },
    });
    function setP(v) { if (v === I.p0) return; I.p0 = v; pS.set(v); again(); }
    const S = ctx.side.section("Populyasiya"), row = S.row(); const playB = row.button({label: "Nəsilləri keçir", kind: "primary", onClick: play}); row.button({label: "Yenidən", onClick: again}); row.button({label: "Jurnala yaz", onClick: log});
    const nC = S.chips({label: "Hər adada bitki sayı N", options: SIZES.map(v => ({value: v, label: String(v)})), value: I.N, onChange: v => { I.N = v; again(); ctx.changed(); }});
    const pS = S.slider({label: "Başlanğıc tezlik p₀", min: 0.05, max: 0.95, step: 0.05, value: I.p0, digits: 2, onInput: v => setP(Math.round(v * 20) / 20), onChange: () => ctx.changed()});
    const sS = S.slider({label: "Ağ bitkilərə qarşı seçmə s", min: 0, max: 1, step: 0.05, value: I.s, digits: 2, onInput: v => { I.s = Math.round(v * 20) / 20; again(); }, onChange: () => ctx.changed()});
    const mS = S.slider({label: "Adalararası köç m", min: 0, max: 0.05, step: 0.005, value: I.m, digits: 3, onInput: v => { I.m = Math.round(v * 200) / 200; again(); }, onChange: () => ctx.changed()});
    const chart = ctx.bottom.chart({title: "Heteroziqotluq: 12 adanın ortası (bənövşəyi) və nəzəri əyri (boz)", x: {label: "nəsil", min: 0, max: TMAX}, y: {label: "H", min: 0, max: 0.5}, series: [{id: "t", color: "#94a3b8"}, {id: "h", color: "#7b4fa8"}]});
    function sync() { nC.set(I.N); pS.set(I.p0); sS.set(I.s); mS.set(I.m); again(true); }
    draws();
    return {
        sections: [S.host], chart: chart.el, sync, reset() { sel = -1; sync(); }, leave() { run.play = false; playB.setLabel("Nəsilləri keçir"); },
        hint: () => ctx.hint("12 ada eyni p₀ ilə başlayır. «Nəsilləri keçir» düyməsini basın."),
        read(r) { const f = M.fates(run.p); r.set("t", run.t); r.set("H", M.hetero(run.p), 3); r.set("lost", f.lost); r.set("fixed", f.fixed); },
    };
}
export {SIZES};
