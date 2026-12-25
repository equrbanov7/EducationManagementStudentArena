// Ekologiya · Yerin iqlim balansı: günəş, bulud və CO₂ dəstəklərini çəkin, enerji selləri tarazlaşana qədər planet isinir
// və ya soyuyur. «100 il» rejimində emissiya yolunu əyin və 2125-ci ilə qədər istiləşməni izləyin. Model: eco_climate_model.js.
import * as M from "./eco_climate_model.js";
import {EARTH, LEVER, TAPE, createScene, tapeE, tapeX, tapeY} from "./eco_climate_scene.js";
import {nth} from "../shared/nth.js";

const START = {mode: "balance", sun: 1, cloud: 50, lg: 0, vapor: true, ice: true, air: true}, SPEED = 6, RUN = 9, GOAL = 1.7, DROP = 0.7;

export default {
    id: "eco_climate",
    title: "Yerin iqlim balansı",
    goal: "Yerə gələn və kosmosa gedən enerjini tarazlaşdırıb planetin temperaturunu hesablayın və emissiyanın yüz illik nəticəsini görün.",
    width: 1200, height: 720,
    tasks: [
        {id: "bare", text: "Atmosferi və buzun əks əlaqəsini söndürün: çılpaq planetin tarazlıq temperaturunu jurnala yazın"},
        {id: "double", text: "Hər iki əks əlaqəni söndürün: CO₂ 280 və 560 ppm olanda tarazlıq temperaturunu yazıb fərqi tapın"},
        {id: "feedback", text: "Eyni iki ölçməni hər iki əks əlaqə qoşulu halda edin: isinmə azı iki dəfə çox olsun"},
        {id: "clouds", text: "CO₂ 560 ppm, əks əlaqələr qoşulu: buludu artırıb temperaturu 13,7 ± 0,3 °C-yə qaytarın və yazın"},
        {id: "snowball", text: "Planeti dondurun, sonra günəşi 100 %-ə qaytarın: planetin buzdan çıxmadığını jurnala yazın"},
        {id: "path", text: "100 il: istiləşmə 1,7 °C-ni keçməsin, emissiya ildə ən çox 0,7 Gt azalsın və sıfırdan aşağı düşməsin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, num = (v, lo, hi, d) => (Number.isFinite(v) ? fx.clamp(v, lo, hi) : d), sound = (n, o) => ctx.sound?.play(n, o);
        const st = {mode: sv.mode === "run" ? "run" : "balance", sun: num(sv.sun, 0.8, 1.4, 1), cloud: num(sv.cloud, 20, 90, 50), lg: num(sv.lg, -1, 4, 0), vapor: sv.vapor !== false, ice: sv.ice !== false, air: sv.air !== false};
        let path = Array.isArray(sv.path) && sv.path.length === 5 && sv.path.every(Number.isFinite) ? sv.path.map(e => fx.clamp(e, 0, 90)) : [...M.PATHS.flat]; path[0] = M.ENOW;
        let log = (Array.isArray(sv.log) ? sv.log : []).filter(r => r && ["sun", "cloud", "C", "T"].every(k => Number.isFinite(r[k]))).slice(-40), runs = (Array.isArray(sv.runs) ? sv.runs : []).filter(r => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite)).slice(-20);
        const scene = createScene(kit, stage.W, stage.H), S = {T: num(sv.T, 180, 340, M.T0), D: 0}, K = () => (stage.canvas.clientWidth < 620 ? 1.65 : 1);
        let sim = null, ghosts = [], hot = "", touched = !!ctx.saved, history = [], clock = 0, tick = 0, spin = 0;
        const C = () => Math.round(M.C0 * 2 ** st.lg), opts = () => ({sun: st.sun, cloud: st.cloud, C: C(), vapor: st.vapor, ice: st.ice, air: st.air}), isRun = () => st.mode === "run";
        const calm = () => Math.abs(M.net(S.T, opts())) < 0.12, touch = () => { if (!touched) { touched = true; ctx.hint(""); } };
        const show = () => (isRun() ? {T: M.T0 + cur()[1], o: {sun: 1, cloud: 50, C: cur()[2], air: true}} : {T: S.T, o: opts()});
        const cur = () => (sim ? sim.data[Math.min(sim.data.length - 1, Math.floor(sim.t))] : first), first = M.project(M.PATHS.flat)[0];

        // ── jurnal və tapşırıqlar ─────────────────────────────────────────
        function write() {
            if (isRun()) return ctx.toast("Tarazlıq ölçmələri «Balans» rejimində yazılır.", {kind: "warn"});
            if (!calm()) return ctx.toast(`Planet hələ tarazlıqda deyil: fərq ${kit.fmt(M.net(S.T, opts()), 1)} W/m². Bir az gözləyin.`, {kind: "warn"});
            const r = {...opts(), T: S.T}; log.push(r); if (log.length > 40) log.shift(); rows(); sound("tick"); ctx.toast(`Yazıldı: ${kit.fmt(r.T - 273.15, 1)} °C`, {kind: "ok"});
            const base = r.sun === 1 && r.cloud === 50, std = log.filter(q => q.sun === 1 && q.cloud === 50 && q.air !== false && q.T > 270), of = (c, v, i) => std.find(q => q.C === c && q.vapor === v && q.ice === i);
            if (!r.air && !r.ice && base) ctx.complete?.("bare");
            const a = of(280, false, false), b = of(560, false, false), c = of(280, true, true), d = of(560, true, true);
            if (a && b) ctx.complete?.("double"); if (c && d && d.T - c.T > 2 * 1.11) ctx.complete?.("feedback");
            if (r.air && r.C === 560 && r.vapor && r.ice && r.sun === 1 && r.cloud > 50 && Math.abs(r.T - M.T0) <= 0.3) ctx.complete?.("clouds");
            if (r.air && r.ice && r.sun === 1 && r.C === 280 && r.cloud <= 50 && r.T < 253) ctx.complete?.("snowball");
            ctx.changed();
        }
        function startRun() { if (sim?.t > 5) { ghosts = [sim.data.slice(0, Math.floor(sim.t) + 1), ...ghosts].slice(0, 3); } sim = {t: 0, data: M.project(path), on: true, done: false}; touch(); ctx.hint(""); sound("whoosh", {volume: 0.4}); }
        function endRun() {
            sim.done = true; sim.on = false; const max = Math.max(...sim.data.map(r => r[1])), last = sim.data[100], drop = M.steepest(path); runs.push([max, last[1], last[2], drop]); if (runs.length > 20) runs.shift(); rows();
            if (max <= GOAL && drop <= DROP + 1e-9) { ctx.complete?.("path"); sound("ding"); ctx.toast(`Hədəfə çatdınız: ən böyük istiləşmə ${kit.fmt(max, 2)} °C`, {kind: "ok"}); }
            else { sound("tick", {pitch: 0.6}); ctx.toast(max > GOAL ? `Ən böyük istiləşmə ${kit.fmt(max, 2)} °C: hədəfdən yuxarıdır.` : `İstiləşmə ${kit.fmt(max, 2)} °C, amma azalma ildə ${kit.fmt(drop, 2)} Gt-dir: 0,7-dən sürətlidir.`, {kind: "warn"}); }
            ctx.changed();
        }
        function setMode(m) { st.mode = m; ui.mode.set(m); touch(); if (m === "run" && !sim) ctx.hint("Sarı düymələrlə emissiya yolunu əyin və 100 ili başladın."); else ctx.hint(""); ctx.changed(); }
        const set = [v => { st.sun = Math.round(fx.clamp(v, 0.8, 1.4) * 200) / 200; ui.sun.set(st.sun * 100); }, v => { st.cloud = Math.round(fx.clamp(v, 20, 90) * 2) / 2; ui.cloud.set(st.cloud); }, v => { st.lg = Math.round(fx.clamp(v, -1, 4) * 20) / 20; ui.co2.set(st.lg); }];
        const range = [[0.8, 1.4], [20, 90], [-1, 4]], value = () => [st.sun, st.cloud, st.lg];
        function setKnot(i, e) { path[i] = Math.round(fx.clamp(e, 0, 90)); ui.knots[i].set(path[i]); if (sim) { if (sim.t > 5) ghosts = [sim.data.slice(0, Math.floor(sim.t) + 1), ...ghosts].slice(0, 3); sim = null; } }

        // ── səhnə ─────────────────────────────────────────────────────────
        stage.on("background", g => scene.background(g));
        stage.add({z: 1, draw(g) {
            const {T, o} = show(), k = K(), t = stage.time, E = EARTH, inW = M.S0 * o.sun / 4, ref = inW - M.absorbed(T, o), out = M.outgoing(T, o), back = Math.max(0, M.SIGMA * T ** 4 - out), n = M.net(T, o);
            scene.sun(g, o.sun, t); scene.flow(g, 118, E.y, E.x - E.r - 22, E.y, inW * 0.17, "#ffd260", t); scene.flow(g, E.x - 104, E.y - 128, E.x - 214, E.y - 212, ref * 0.17, "#f3f7fb", t);
            scene.earth(g, {...o, air: st.air || isRun()}, T, spin); scene.flow(g, E.x + E.r - 8, E.y - 30, E.x + 268, E.y - 70, out * 0.17, "#ff6b4a", t);
            for (let i = 0; i < Math.round(back / 22); i++) { const a = -0.9 + i * 0.27, r0 = E.r + 6, h = 26 + 5 * Math.sin(t * 2 + i), px = E.x + Math.cos(a) * r0, py = E.y + Math.sin(a) * r0, tx = -Math.sin(a), ty = Math.cos(a); g.strokeStyle = "rgba(255,140,100,.85)"; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); g.moveTo(px - tx * 7, py - ty * 7); g.quadraticCurveTo(px + Math.cos(a) * h * 1.7, py + Math.sin(a) * h * 1.7, px + tx * 9, py + ty * 9); g.stroke(); }
            const lab = (s, x, y, c, al = "center") => draw.tag(g, s, x, y, {size: 15 * k, align: al, bg: "rgba(8,14,28,.78)", color: c, border: "rgba(255,255,255,.16)"});
            lab(`${k > 1 ? "Gələn" : "Günəşdən"} ${kit.fmt(inW, 0)}`, 14, E.y + 58 + 10 * k, "#ffdc84", "left"); lab(`Əks olunan ${kit.fmt(ref, 0)}`, 60, E.y - 196, "#eef4fa", "left"); lab(`${k > 1 ? "Gedən" : "Kosmosa gedən"} ${kit.fmt(out, 0)}`, 742, E.y - 128, "#ffab94", "right");
            draw.tag(g, Math.abs(n) < 0.12 ? "Tarazlıq" : `${n > 0 ? "İsinir" : "Soyuyur"}: ${n > 0 ? "+" : "−"}${kit.fmt(Math.abs(n), 1)} W/m²`, E.x, E.y + E.r + 36, {size: 17 * k, bg: Math.abs(n) < 0.12 ? "#1c6b48" : n > 0 ? "#8f3a1c" : "#1f4f86", color: "#fff", border: "rgba(255,255,255,.35)"});
            scene.thermo(g, T, null, k); draw.tag(g, `${kit.fmt(T - 273.15, 1)} °C`, 762, 84, {size: 20 * (k > 1 ? 1.5 : 1), bg: "rgba(8,14,28,.85)", color: "#fff"});
            if (isRun()) {
                g.fillStyle = "rgba(24,36,58,.86)"; draw.roundRect(g, 848, 92, 340, 424, 18); g.fill(); g.textAlign = "center"; g.fillStyle = "#fff"; g.font = draw.font(92, 800); g.fillText(Math.round(cur()[0]), 1018, 210);
                [["CO₂", `${kit.fmt(cur()[2], 0)} ppm`, "#ffbf9c"], ["İstiləşmə", `+${kit.fmt(cur()[1], 2)} °C`, cur()[1] > GOAL ? "#ff8f78" : "#8fe6ba"], ["Emissiya", `${kit.fmt(sim ? cur()[3] : path[0], 0)} Gt/il`, "#d6e0ea"]].forEach(([a, b, c], i) => { const y = 262 + i * 56; g.font = draw.font(k > 1 ? 24 : 17, 600); g.textAlign = "left"; g.fillStyle = "#b9c8d8"; g.fillText(a, 868, y); g.font = draw.font(k > 1 ? 32 : 26, 800); g.textAlign = "right"; g.fillStyle = c; g.fillText(b, 1170, y + 2); });
            } else scene.levers(g, [{p: (st.sun - 0.8) / 0.6, mark: 1 / 3, text: `${kit.fmt(st.sun * 100, k > 1 ? 0 : 1)} %`}, {p: (st.cloud - 20) / 70, mark: 3 / 7, text: `${kit.fmt(st.cloud, k > 1 ? 0 : 1)} %`}, {p: (st.lg + 1) / 5, mark: 0.2, text: k > 1 ? String(C()) : `${C()} ppm`}], hot, k);
            if (isRun()) scene.tape(g, {path, run: sim ? sim.data.slice(0, Math.floor(sim.t) + 1) : [], ghosts, hot: String(hot).startsWith("k") ? Number(hot[1]) : 0}, k); else recorder(g, k);
        }});
        function recorder(g, k) {                                        // temperaturun lenti (balans rejimi)
            const {x, y, w, h} = TAPE; g.fillStyle = "rgba(12,20,36,.92)"; draw.roundRect(g, 12, y - 32, stage.W - 24, h + 68, 14); g.fill(); g.strokeStyle = "rgba(160,190,225,.25)"; g.lineWidth = 1.4; g.stroke();
            const vs = history.map(q => q[1]), lo = Math.min(...vs, S.T - 274.15) - 0.5, hi = Math.max(...vs, S.T - 272.15) + 0.5, Y = v => y + h - (v - lo) / (hi - lo) * h, Xv = t => x + w - (clock - t) / 120 * w; g.font = draw.font(14 * k, 700); g.fillStyle = "#cbd8e6"; g.textAlign = k > 1 ? "center" : "left"; g.fillText(k > 1 ? "Temperatur, °C: son 120 il" : "Səthin temperaturu, °C: son 120 il", k > 1 ? 600 : 26, y - 11 + 4 * (k - 1));
            g.strokeStyle = "rgba(255,255,255,.12)"; g.beginPath(); for (let i = 0; i < 3; i++) { const v = lo + (hi - lo) * i / 2; g.moveTo(x, Y(v)); g.lineTo(x + w, Y(v)); } g.stroke(); g.textAlign = "right"; for (let i = 0; i < 3; i++) if (k === 1 || i !== 1) g.fillText(kit.fmt(lo + (hi - lo) * i / 2, 1), x - 8, Y(lo + (hi - lo) * i / 2) + 5);
            g.strokeStyle = "#ff8a68"; g.lineWidth = 3.5; g.lineJoin = "round"; g.beginPath(); history.forEach((q, i) => (i ? g.lineTo(Xv(q[0]), Y(q[1])) : g.moveTo(Xv(q[0]), Y(q[1])))); g.stroke();
        }
        LEVER.xs.forEach((x, i) => stage.add({z: 10, cursor: "ns-resize", hit: p => !isRun() && Math.abs(p.x - x) < 52 && p.y > LEVER.y0 - 40 && p.y < LEVER.y1 + 40, onPointerDown(p) {
            touch(); hot = i; sound("tick"); const [lo, hi] = range[i], go = q => set[i](lo + (LEVER.y1 - q.y) / (LEVER.y1 - LEVER.y0) * (hi - lo)), y = LEVER.y1 - (value()[i] - lo) / (hi - lo) * (LEVER.y1 - LEVER.y0), d = Math.abs(p.y - y) < 34 ? p.y - y : 0; if (!d) go(p); return {move: q => go({y: q.y - d}), up() { hot = ""; ctx.changed(); }};
        }, draw(g) { if (touched || i !== 2) return; const y = LEVER.y1 - (st.lg + 1) / 5 * (LEVER.y1 - LEVER.y0), q = (stage.time * 0.8) % 1; g.strokeStyle = `rgba(255,190,120,${1 - q})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 26 + 26 * q, 0, 6.283); g.stroke(); }}));
        stage.add({z: 12, hit: p => isRun() && !sim?.on && p.x > 868 && p.x < 1168 && p.y > 428 && p.y < 504, onClick: () => startRun(), draw(g, _, {hovered}) {
            if (!isRun() || sim?.on) return; g.fillStyle = hovered ? "#ffe28a" : "#ffd34d"; draw.roundRect(g, 868, 432, 300, 66, 14); g.fill(); g.fillStyle = "#3b2c00"; g.font = draw.font(K() > 1 ? 32 : 22, 800); g.textAlign = "center"; g.fillText("100 ili başlat", 1018, 474);
        }});
        [1, 2, 3, 4].forEach(i => stage.add({z: 11, cursor: "ns-resize", hit: p => isRun() && Math.hypot(p.x - tapeX(M.KNOTS[i]), p.y - tapeY(path[i])) < (K() > 1 ? 80 : 32), onPointerDown(p) { touch(); ctx.hint(""); hot = "k" + i; sound("tick"); const d = p.y - tapeY(path[i]); return {move: q => setKnot(i, tapeE(q.y - d)), up() { hot = ""; ctx.changed(); }}; }}));

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "T", label: "Orta temperatur", unit: "°C", digits: 1, color: "#c8452f"}, {id: "n", label: "Gələn − gedən", unit: "W/m²", digits: 2, color: "#a77400"}, {id: "a", label: "Albedo", digits: 3, color: "#4b7a93"}, {id: "f", label: "CO₂-nin təsiri", unit: "W/m²", digits: 2, color: "#b05a2a"}]);
        const ui = {knots: []}, p0 = ctx.side.section("Rejim"); ui.mode = p0.chips({value: st.mode, options: [{value: "balance", label: "Balans"}, {value: "run", label: "100 il"}], label: "Nəyi öyrənirik", onChange: setMode});
        const p1 = ctx.side.section("Planet (Balans rejimi)");
        const edit = f => v => { touch(); f(v); if (isRun()) setMode("balance"); };
        ui.sun = p1.slider({label: "Günəş işığı", min: 80, max: 140, step: 0.5, value: st.sun * 100, unit: "%", digits: 1, onInput: edit(v => { st.sun = v / 100; }), onChange: () => ctx.changed()});
        ui.cloud = p1.slider({label: "Bulud örtüyü", min: 20, max: 90, step: 0.5, value: st.cloud, unit: "%", digits: 1, onInput: edit(v => { st.cloud = v; }), onChange: () => ctx.changed()});
        ui.co2 = p1.slider({label: "CO₂ qatılığı", min: -1, max: 4, step: 0.05, value: st.lg, format: v => `${Math.round(280 * 2 ** v)} ppm`, onInput: edit(v => { st.lg = v; }), onChange: () => ctx.changed()});
        ui.vapor = p1.toggle({label: "Su buxarının əks əlaqəsi", value: st.vapor, onChange: edit(v => { st.vapor = v; ctx.changed(); })}); ui.ice = p1.toggle({label: "Buzun əks əlaqəsi (albedo)", value: st.ice, onChange: edit(v => { st.ice = v; ctx.changed(); })}); ui.air = p1.toggle({label: "Atmosfer (istixana effekti)", value: st.air, onChange: edit(v => { st.air = v; sound("whoosh", {volume: 0.4}); ctx.changed(); })});
        const r1 = p1.row(); r1.button({label: "Jurnala yaz", kind: "primary", onClick: write}); r1.button({label: "Bugünkü Yerə qaytar", onClick() { S.T = M.T0; Object.assign(st, {...START, mode: st.mode}); sync(); ctx.changed(); }});
        const p2 = ctx.side.section("Emissiya yolu (100 il)"); const load = name => { M.PATHS[name].forEach((e, i) => { if (i) setKnot(i, e); }); if (!isRun()) setMode("run"); };
        p2.chips({label: "Hazır yollar", value: null, options: [{value: "rise", label: "Artım"}, {value: "flat", label: "Sabit"}, {value: "zero", label: "2050-də sıfır"}], onChange: load});
        for (const i of [1, 2, 3, 4]) ui.knots[i] = p2.slider({label: `${nth(M.KNOTS[i])} il`, min: 0, max: 90, step: 1, value: path[i], unit: "Gt CO₂", digits: 0, onInput: v => { setKnot(i, v); if (!isRun()) setMode("run"); }, onChange: () => ctx.changed()});
        p2.button({label: "100 ili başlat", kind: "primary", onClick() { if (!isRun()) setMode("run"); startRun(); }});
        ctx.side.section("Necə işləyir").note("Udulan enerji S/4·(1 − α), gedən istilik isə σT⁴-ün istixana qazlarından keçən hissəsidir. CO₂-nin radiasiya təsiri 5,35·ln(C/280) W/m²-dir. İsti hava daha çox su buxarı saxlayır, isti planetdə buz azalır: hər iki əks əlaqə isinməni gücləndirir. 100 illik hesabda okeanın iki qatı istiliyi udur, CO₂-nin bir hissəsini okean və meşələr götürür. Planet bir nöqtə kimi hesablanır, aerozollar nəzərə alınmayıb.");
        const chart = ctx.bottom.chart({title: "Tarazlıq temperaturu CO₂-dən asılı (jurnal)", x: {label: "log₂(C/280)", min: -1, max: 4}, y: {label: "°C", min: -60, max: 40}, series: [{id: "on", color: "#c8452f", type: "dots"}, {id: "off", color: "#2f78b7", type: "dots"}]}); ctx.bottom.legend([{label: "əks əlaqələrlə", color: "#c8452f"}, {label: "əks əlaqəsiz", color: "#2f78b7"}]);
        const table = ctx.bottom.table({columns: ["#", "Günəş, %", "Bulud, %", "CO₂, ppm", "Su buxarı", "Buz", "Atmosfer", "Temperatur, °C"], max: 40}), table2 = ctx.bottom.table({columns: ["Ən böyük istiləşmə, °C", "2125-də, °C", "CO₂ 2125-də, ppm", "Ən sürətli azalma, Gt/il"], max: 20, empty: "Yüz illik hesablama hələ aparılmayıb."});
        function rows() { const yes = b => (b ? "qoşulu" : "sönülü"); table.load(log.map((r, i) => [i + 1, kit.fmt(r.sun * 100, 1), kit.fmt(r.cloud, 1), r.C, yes(r.vapor), yes(r.ice), r.air === false ? "yoxdur" : "var", kit.fmt(r.T - 273.15, 1)])); table2.load(runs.map(r => [kit.fmt(r[0], 2), kit.fmt(r[1], 2), kit.fmt(r[2], 0), kit.fmt(r[3], 2)])); const pts = b => log.filter(r => r.air !== false && (r.vapor || r.ice) === b).map(r => [Math.log2(r.C / 280), r.T - 273.15]); chart.set("on", pts(true)); chart.set("off", pts(false)); }
        function sync() { ui.sun.set(st.sun * 100); ui.cloud.set(st.cloud); ui.co2.set(st.lg); ui.vapor.set(st.vapor); ui.ice.set(st.ice); ui.air.set(st.air); ui.mode.set(st.mode); [1, 2, 3, 4].forEach(i => ui.knots[i].set(path[i])); }
        rows();
        stage.on("update", dt => {
            spin += dt;
            if (dt && isRun() && sim?.on) { sim.t = Math.min(100, sim.t + dt * 100 / RUN); if (sim.t >= 100) endRun(); }
            if (dt && !isRun()) { const n = 6, h = dt * SPEED / n, o = opts(); for (let i = 0; i < n; i++) S.T = fx.clamp(S.T + M.net(S.T, o) / M.HEAT.mix * h, 150, 360); clock += dt * SPEED; if (clock - tick > 0.8) { tick = clock; history.push([clock, S.T - 273.15]); while (history.length && history[0][0] < clock - 120) history.shift(); } }
            const {T, o} = show(); read.set("T", T - 273.15); const n = M.net(T, o); read.set("n", Math.abs(n) < 0.005 ? 0 : n); read.set("a", M.albedo(T, o)); read.set("f", o.air === false ? "yoxdur" : M.forcing(o.C));
        });
        ctx.hint(ctx.saved ? "" : "CO₂ dəstəyini yuxarı çəkin və planetin necə isindiyinə baxın.");
        return {
            save: () => ({...st, T: S.T, path, log, runs}),
            reset() { Object.assign(st, START); path = [...M.PATHS.flat]; S.T = M.T0; log = []; runs = []; sim = null; ghosts = []; history = []; touched = false; sync(); rows(); ctx.hint("CO₂ dəstəyini yuxarı çəkin və planetin necə isindiyinə baxın."); },
            destroy() {},
        };
    },
};
