// Ekologiya · Çayın özünü təmizləməsi: çirkab su çaya axır, bakteriyalar oksigeni sərf edir, hava onu qaytarır.
// Qayıqdakı zondla ölçün, balıq buraxın, aeratoru yerləşdirin. Model: eco_river_model.js (Striter–Felps).
import * as M from "./eco_river_model.js";
import {BED, TOP, X, Y, createScene, toKm} from "./eco_river_scene.js";
import {nth} from "../shared/nth.js";

const START = {Q: 8, T: 20, st: "none", second: false, aer: null, x: 4, kind: "ceki", k: 0.2};

export default {
    id: "eco_river",
    title: "Çayın özünü təmizləməsi",
    goal: "Çirkab sudan sonra çayda oksigenin necə düşüb yenidən qalxdığını ölçün və balıqların yaşaya biləcəyi şərait yaradın.",
    width: 1200, height: 720,
    tasks: [
        {id: "critical", text: "Qayığı oksigenin ən az olduğu yerə aparın (dəqiqlik 2 km) və ölçməni jurnala yazın"},
        {id: "heat", text: "Eyni çayda ən aşağı oksigeni soyuq (12 °C-dən az) və isti (26 °C-dən çox) suda ölçüb yazın"},
        {id: "rate", text: "Şəhərdən aşağıda, azı 10 km aralı iki nöqtənin OBT-sini yazın, parçalanma əmsalı k₁-i hesablayın (xəta 5 %)"},
        {id: "drought", text: "Təmizləməsiz, 22 °C: elə çay sərfi tapın ki, ən aşağı oksigen 4,0 ± 0,1 mq/l olsun, həmin yeri yazın"},
        {id: "rescue", text: "26 °C, sərf 8 m³/s: ən sadə kifayət edən təmizləməni seçib xramulya buraxın, bütün balıqlar 120 km keçsin"},
        {id: "aerator", text: "İki şəhər, yalnız mexaniki təmizləmə, 15 m³/s, 22 °C: aeratoru elə yerə qoyun ki, xramulya bütün çayı keçsin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, num = (v, lo, hi, d) => (Number.isFinite(v) ? fx.clamp(v, lo, hi) : d), sound = (n, o) => ctx.sound?.play(n, o);
        const st = {Q: num(sv.Q, 5, 45, START.Q), T: num(sv.T, 5, 30, START.T), st: M.STAGES.some(s => s.id === sv.st) ? sv.st : "none", second: sv.second === true, aer: Number.isFinite(sv.aer) ? fx.clamp(sv.aer, 1, 118) : null, x: num(sv.x, 0, M.LEN, START.x), kind: M.FISH.some(f => f.id === sv.kind) ? sv.kind : "ceki", k: num(sv.k, 0.05, 1, 0.2)};
        let log = (Array.isArray(sv.log) ? sv.log : []).filter(r => r && ["x", "Q", "T", "O", "L", "v"].every(k => Number.isFinite(r[k])) && M.STAGES.some(s => s.id === r.st)).slice(-40);
        const scene = createScene(kit, stage.W, stage.H), rnd = M.seeded(5), P = stage.add(fx.createParticles({z: 30})); P.max = 160;
        let s = M.solve(st), run = null, hot = "", touched = !!ctx.saved, flow = null;
        const K = () => (stage.canvas.clientWidth < 620 ? 1.7 : 1), species = () => M.FISH.find(f => f.id === st.kind);
        const home = Array.from({length: 18}, (_, i) => ({kind: M.FISH[i % 4].id, km: 3 + i * 6.7, y: 0.18 + rnd() * 0.68, ph: rnd() * 6, dead: 0, dir: rnd() > 0.5 ? 1 : -1}));

        function refresh() { s = M.solve(st); scene.compute(s); run = null; show(); }
        function setX(km) { st.x = Math.round(fx.clamp(km, 0, M.LEN) * 2) / 2; ui.x.set(st.x); show(); }
        const touch = () => { if (!touched) { touched = true; ctx.hint(""); } };

        // ── jurnal və tapşırıqlar ─────────────────────────────────────────
        function write() {
            const O = M.at(s.O, st.x), L = M.at(s.L, st.x), r = {x: st.x, Q: st.Q, T: st.T, st: st.st, two: st.second, aer: st.aer, O, L, v: s.v, low: Math.abs(st.x - s.xmin) <= 2 || (st.x >= M.TOWN1 && O - s.min < 0.02)};
            log.push(r); if (log.length > 40) log.shift(); rows(); sound(r.low ? "ding" : "tick", {volume: 0.5}); P.emit({x: X(st.x), y: Y(O), count: 10, kind: "bubble", speed: 40, spread: 6.28, life: 0.9, size: 4, gravity: -60});
            if (r.low) ctx.toast(`Ən aşağı oksigen: ${kit.fmt(O, 2)} mq/l, ${nth(kit.fmt(st.x, 1))} km`, {kind: "ok"});
            const same = (a, b, keys) => keys.every(k => a[k] === b[k]);
            if (r.low && s.min < s.Cs - 1) ctx.complete?.("critical");
            const lows = log.filter(q => q.low); if (lows.some(a => a.T < 12 && lows.some(b => b.T > 26 && same(a, b, ["Q", "st", "two", "aer"])))) ctx.complete?.("heat");
            if (r.low && st.st === "none" && st.T === 22 && !st.second && st.aer == null) { if (Math.abs(s.min - 4) <= 0.1) ctx.complete?.("drought"); else ctx.hint(s.min < 4 ? "Oksigen 4-dən azdır: sərfi artırın." : "Oksigen 4-dən çoxdur: sərfi azaldın."); }
            ctx.changed();
        }
        function samples() {                                             // son uyğun nümunə cütü
            const end = r => (r.two ? M.TOWN2 : M.LEN + 1);
            for (let j = log.length - 1; j > 0; j--) for (let i = j - 1; i >= 0; i--) { const [a, b] = log[i].x < log[j].x ? [log[i], log[j]] : [log[j], log[i]]; if (["Q", "T", "st", "two"].every(k => a[k] === b[k]) && a.x > M.TOWN1 && b.x < end(b) && b.x - a.x >= 10 && a.O > 0.05 && b.O > 0.05) return [a, b]; }
            return null;
        }
        function checkRate() {
            const p = samples(); if (!p) return ctx.toast("Şəhərdən aşağıda, eyni şəraitdə, bir-birindən azı 10 km aralı iki ölçmə yazın.", {kind: "warn"});
            const k = M.kFromSamples(...p); if (Math.abs(st.k / k - 1) <= 0.05) { ctx.complete?.("rate"); sound("ding"); ctx.toast(`Doğrudur: k₁ = ${kit.fmt(k, 3)} 1/gün (${kit.fmt(p[0].T, 0)} °C)`, {kind: "ok"}); }
            else { sound("error", {volume: 0.4}); ctx.toast(`Uyğun gəlmir. OBT ${kit.fmt(p[0].L, 1)} → ${kit.fmt(p[1].L, 1)} mq/l, yol ${kit.fmt(p[1].x - p[0].x, 1)} km, sürət ${kit.fmt(p[0].v, 1)} km/gün.`, {kind: "warn"}); }
        }
        function release() {
            const f = species(), end = M.deathPoint(f, s, st.T); touch(); sound("drop"); ctx.hint("");
            run = {t: 0, f, end, list: Array.from({length: 7}, (_, i) => ({km: -i * 1.6, y: 0.25 + 0.5 * ((i * 0.37) % 1), dead: 0}))};
        }
        function finish() {
            const {f, end} = run; run.done = true;
            if (end != null) { sound("error", {volume: 0.5}); return ctx.toast(st.T > f.Tmax ? `${f.label} ${st.T} °C-lik suda yaşaya bilmir.` : `${f.label} ${nth(kit.fmt(end, 0))} km-də boğuldu: oksigen ${kit.fmt(f.DO, 1)} mq/l-dən az oldu.`, {kind: "warn"}); }
            sound("ding"); ctx.toast(`${f.label}: hamısı 120 km üzüb keçdi`, {kind: "ok"}); if (f.id !== "xram") return;
            if (!st.second && st.aer == null && st.T === 26 && st.Q === 8) { const i = M.STAGES.findIndex(q => q.id === st.st), less = i > 0 && M.lives(f, M.solve({...st, st: M.STAGES[i - 1].id}), st.T); if (less) ctx.toast("Daha sadə təmizləmə də kifayət edərdi.", {kind: "warn"}); else if (i > 0) ctx.complete?.("rescue"); }
            if (st.second && st.aer != null && st.st === "mech" && st.T === 22 && st.Q === 15) ctx.complete?.("aerator");
        }

        // ── səhnə ─────────────────────────────────────────────────────────
        stage.on("background", g => scene.background(g, st.T));
        stage.add({z: 1, draw(g) {
            const k = K(), t = stage.time, dt = stage.paused ? 0 : 1 / 60; scene.river(g, s, st.T, dt, t, st.Q);
            scene.town(g, M.TOWN1, st.st, true, t, k, "1-ci şəhər"); scene.town(g, M.TOWN2, st.st, st.second, t, k, st.second ? "2-ci şəhər" : "2-ci şəhər (qoşulmayıb)");
            if (st.aer != null) scene.aerator(g, st.aer, t, hot === "aer");
            scene.curve(g, s, species().DO, species().label, k);
            g.font = draw.font(15 * k, 700); g.fillStyle = "#f3e9da"; g.textAlign = "center"; for (let km = k > 1 ? 30 : 0; km <= 120; km += k > 1 ? 30 : 20) g.fillText(km === 120 ? "120 km" : km, X(km) - (km === 120 ? 22 * k : 0), BED + 30 + 12 * k);
        }});
        stage.add({z: 6, update(dt) {
            for (const f of home) { const spec = M.FISH.find(q => q.id === f.kind), ok = M.at(s.O, f.km) >= spec.DO && st.T <= spec.Tmax; f.dead = fx.clamp(f.dead + (ok ? -dt : dt) * 0.9, 0, 1); }
            if (!run || run.done) return; run.t += dt; let busy = false;
            for (const q of run.list) { const stop = run.end != null && q.km >= run.end; if (stop) q.dead = Math.min(1, q.dead + dt * 1.6); else q.km += dt * 19; if (stop ? q.dead < 1 : q.km < 121) busy = true; }
            if (!busy) finish();
        }, draw(g) {
            const t = stage.time, top = TOP + 14, span = BED - TOP - 40;
            for (const f of home) { const mx = Math.sin(t * 0.35 + f.ph) * 24, dir = Math.cos(t * 0.35 + f.ph) > 0 ? 1 : -1; scene.fish(g, f.kind, X(f.km) + (f.dead > 0.5 ? 0 : mx), fx.lerp(top + f.y * span + Math.sin(t + f.ph) * 5, TOP + 6, f.dead), dir, t * 9 + f.ph, f.dead); }
            if (run) for (const q of run.list) if (q.km > -2 && q.km < 123) scene.fish(g, run.f.id, X(q.km), fx.lerp(top + q.y * span, TOP + 7, q.dead), 1, t * 14 + q.y * 9, q.dead, 1.45);
        }});
        const R = () => (K() > 1 ? 74 : 40);
        stage.add({z: 19, cursor: "grab", hit: p => st.aer != null && Math.abs(p.x - X(st.aer)) < R() - 8 && p.y > TOP - 40 && p.y < BED, onPointerDown(p) { const d = p.x - X(st.aer); hot = "aer"; sound("tick"); return {move(q) { st.aer = Math.round(fx.clamp(toKm(q.x - d), 1, 118) * 2) / 2; ui.aer.set(st.aer); refresh(); }, up() { hot = ""; ctx.changed(); }}; }, draw(g) { if (st.aer != null) draw.tag(g, `Aerator: ${kit.fmt(st.aer, 1)} km`, fx.clamp(X(st.aer), 90, 1110), BED - 22, {size: 15 * K(), bg: "rgba(10,28,40,.85)", color: "#cfeeff"}); }});
        stage.add({z: 20, cursor: "grab", hit: p => Math.abs(p.x - X(st.x)) < R() + 8 && p.y > TOP - 62 && p.y < Y(M.at(s.O, st.x)) + R(), onPointerDown(p) { touch(); const d = p.x - X(st.x); hot = "boat"; sound("tick"); return {move(q) { setX(toKm(q.x - d)); }, up() { hot = ""; ctx.changed(); }}; }, draw(g, _, {hovered}) {
            const O = M.at(s.O, st.x), x = X(st.x), k = K(); scene.boat(g, x, O, stage.time, hovered || hot === "boat");
            if (!touched) { const q = (stage.time * 0.8) % 1; g.strokeStyle = `rgba(255,255,255,${1 - q})`; g.lineWidth = 3; g.beginPath(); g.arc(x, TOP - 10, 34 + 26 * q, 0, 6.283); g.stroke(); }
            const right = x > 900; draw.tag(g, `O₂ ${kit.fmt(O, 2)} mq/l`, x + (right ? -22 : 22), Y(O) - 14 * k, {size: 18 * k, align: right ? "right" : "left", bg: "#fff7df", color: "#4a3600"});
        }});

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "O", label: "Oksigen", unit: "mq/l", digits: 2, color: "#2f86ad"}, {id: "L", label: "OBT (tam)", unit: "mq/l", digits: 1, color: "#8a5a22"}, {id: "Cs", label: "Doymuş oksigen", unit: "mq/l", digits: 2, color: "#3f9a6b"}, {id: "v", label: "Suyun sürəti", unit: "km/gün", digits: 1, color: "#5b6f7d"}]);
        const ui = {}, p1 = ctx.side.section("Qayıq"); ui.x = p1.slider({label: "Qayığın yeri", min: 0, max: M.LEN, step: 0.5, value: st.x, unit: "km", digits: 1, onInput: v => { touch(); st.x = v; show(); }, onChange: () => ctx.changed()}); p1.button({label: "Jurnala yaz", kind: "primary", onClick: write});
        const p2 = ctx.side.section("Çay və şəhər");
        ui.st = p2.chips({label: "Təmizləmə", value: st.st, options: M.STAGES.map(q => ({value: q.id, label: q.label})), onChange(v) { st.st = v; refresh(); sound("pour", {volume: 0.4}); ctx.changed(); }});
        ui.T = p2.slider({label: "Suyun temperaturu", min: 5, max: 30, step: 1, value: st.T, unit: "°C", digits: 0, onInput: v => { st.T = v; refresh(); }, onChange: () => ctx.changed()});
        ui.Q = p2.slider({label: "Çayın sərfi", min: 5, max: 45, step: 0.5, value: st.Q, unit: "m³/s", digits: 1, onInput: v => { st.Q = v; refresh(); }, onChange: () => ctx.changed()});
        ui.second = p2.toggle({label: "İkinci şəhər (60-cı km)", value: st.second, onChange(v) { st.second = v; refresh(); ctx.changed(); }});
        ui.aerOn = p2.toggle({label: "Aerator", value: st.aer != null, onChange(v) { st.aer = v ? 25 : null; if (v) { ui.aer.set(25); ctx.hint("Aerator oksigen çatışmazlığının 60 %-ni örtür. Onu çay boyu çəkin."); } else ctx.hint(""); refresh(); ctx.changed(); }});
        ui.aer = p2.slider({label: "Aeratorun yeri", min: 1, max: 118, step: 0.5, value: st.aer ?? 25, unit: "km", digits: 1, onInput: v => { if (st.aer == null) return ctx.hint("Əvvəl aeratoru qoşun."); st.aer = v; refresh(); }, onChange: () => ctx.changed()});
        const p3 = ctx.side.section("Balıqlar"); ui.kind = p3.chips({label: "Növ", value: st.kind, options: M.FISH.map(f => ({value: f.id, label: f.label})), onChange(v) { st.kind = v; run = null; ctx.changed(); }}); p3.button({label: "Balıqları burax", kind: "primary", onClick: release});
        const p4 = ctx.side.section("Parçalanma əmsalı"); ui.k = p4.slider({label: "Mənim k₁", min: 0.05, max: 1, step: 0.005, value: st.k, unit: "1/gün", digits: 3, onInput: v => { st.k = v; }, onChange: () => ctx.changed()}); p4.button({label: "k₁-i yoxla", onClick: checkRate}); p4.note("k₁ = v·ln(L₁/L₂)/Δx: v suyun sürəti, L₁ və L₂ iki nöqtənin OBT-si, Δx aradakı yoldur.");
        ctx.side.section("Necə işləyir").note("OBT bakteriyaların üzvi maddəni parçalamaq üçün sərf edəcəyi oksigendir. Oksigen çatışmazlığı D üçün dD/dt = k₁L − k₂D: k₁ parçalanma, k₂ havadan oksigen alma sürətidir (O'Konnor–Dobbins). İsti suda k₁ artır, həll olan oksigen isə azalır. Hər şəhər 0,8 m³/s su buraxır, tam OBT-si 320 mq/l-dir. Balıqların hədləri təxminidir. Suda hündürlük şkalası oksigeni göstərir.");
        const chart = ctx.bottom.chart({title: "Çay boyu oksigen (mavi) və OBT (qəhvəyi), mq/l", x: {label: "km", min: 0, max: 120}, y: {label: "mq/l", min: 0}, series: [{id: "L", color: "#a8713a"}, {id: "O", color: "#2f86ad"}]});
        const warm = ctx.bottom.chart({title: "Ən aşağı oksigen temperaturdan asılı (jurnal)", x: {label: "°C", min: 5, max: 30}, y: {label: "mq/l", min: 0, max: 12}, series: [{id: "p", color: "#c8452f", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Yer, km", "Su, °C", "Sərf, m³/s", "Təmizləmə", "Oksigen, mq/l", "OBT, mq/l", "Sürət, km/gün", "Ən aşağı"], max: 40});
        function rows() { table.load(log.map((r, i) => [i + 1, kit.fmt(r.x, 1), r.T, kit.fmt(r.Q, 1), M.stage(r.st).label, kit.fmt(r.O, 2), kit.fmt(r.L, 2), kit.fmt(r.v, 1), r.low ? "bəli" : "xeyr"])); warm.set("p", log.filter(r => r.low).map(r => [r.T, r.O])); }
        function show() {
            read.set("O", M.at(s.O, st.x)); read.set("L", M.at(s.L, st.x)); read.set("Cs", s.Cs); read.set("v", s.v);
            if (chart.s !== s) { chart.s = s; const a = [], b = []; for (let km = 0; km <= 120; km += 1) { a.push([km, M.at(s.O, km)]); b.push([km, M.at(s.L, km)]); } chart.set("O", a); chart.set("L", b); }
        }
        rows(); refresh();
        stage.on("update", () => { flow ??= ctx.sound?.loop("wind", {volume: 0.03, pitch: 0.5}) ?? null; });
        ctx.hint(ctx.saved ? "" : "Qayığı axın boyu sağa çəkin: zond oksigeni ölçür.");
        return {
            save: () => ({...st, log}),
            reset() { Object.assign(st, START); log = []; touched = false; run = null; ui.x.set(st.x); ui.st.set(st.st); ui.T.set(st.T); ui.Q.set(st.Q); ui.second.set(false); ui.aerOn.set(false); ui.aer.set(25); ui.kind.set(st.kind); ui.k.set(st.k); rows(); refresh(); ctx.hint("Qayığı axın boyu sağa çəkin: zond oksigeni ölçür."); },
            destroy() { flow?.stop(); },
        };
    },
};
