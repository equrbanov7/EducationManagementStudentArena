// Fizika · Avtomobilin hərəkəti. Qaz və əyləc pedallarını basıb saxlayın (və ya ↑ / ↓), nəqliyyatı,
// yol səthini və mailliyi seçin; «Sabit sürət» və «Sabit təcil» rejimlərində məktəb modeli işləyir
// (v = v₀ + at, s = v₀t + at²/2). Hazır sınaqlar: əyləc yolu, 0–100 km/h, yarış, sabit sürətlə 200 m.
// Model (ətraflı: motion_model.js): F = F_mühərrik(qaz) − F_əyləc − μ_r·m·g·cosθ − ½ρC_dAv² − m·g·sinθ,
// təkər qüvvəsi ilişmə həddi ilə məhduddur (|F_təkər| ≤ μ·m·g·cosθ — ABS kimi), a = F/m; addım 1/240 s
// (səhnənin dt-si ilə: fasilədə 0, sürət düymələri ilə miqyaslanır). Bütün göstəricilər (spidometr,
// təcilölçən, yolölçən, qrafiklər, jurnal) elə bu x, v, a qiymətlərindən alınır.
import * as M from "./motion_model.js";
import {createScene} from "./motion_scene.js";
import {createHud} from "./motion_hud.js";
import {createGraph} from "./motion_graph.js";
import {createMissions} from "./motion_missions.js";

const {KMH, H} = M;
const MODES = [{value: "manual", label: "Əllə (pedallar)"}, {value: "cruise", label: "Sabit sürət"}, {value: "accel", label: "Sabit təcil"}];
const MISSIONS = [{value: "free", label: "Sərbəst sürüş"}, {value: "brake", label: "Əyləc yolu"}, {value: "sprint", label: "0–100 km/h"},
    {value: "race", label: "Yarış"}, {value: "cruise", label: "Sabit sürətlə 200 m"}];
const MTEXT = {
    free: "Pedalları basıb sürün və ya aşağıda rejimi «Sabit sürət» / «Sabit təcil» seçib «Başlat» basın.",
    brake: "Avtomobil seçilmiş sürətlə gedir. Svetofor qırmızı yananda reaksiya vaxtından sonra tam əyləc basılır. Dayanma yolu = reaksiya yolu + əyləc yolu.",
    sprint: "Yaşıl işıqda tam qaz: avtomobil yerindən hədəf sürətə neçə saniyəyə çatır?",
    race: "Siz və rəqib eyni xətdən başlayırsınız. Kim nə vaxt öndədir? Görüş anında s(t) qrafikləri kəsişir. Öz avtomobilinizin v₀ və a qiymətləri aşağıda, «İdarəetmə» bölməsindədir (və ya «Əllə» seçib özünüz sürün).",
    cruise: "Sürəti seçin və «Başlat» basın: 200 m-i neçə saniyəyə keçəcək? s = v·t ilə yoxlayın.",
};
const DEF = {veh: "city", surf: "dry", mode: "manual", mission: "free", slope: 0, air: true, cruiseKmh: 60, v0: 0, acc: 2};

export default {
    id: "motion",
    title: "Avtomobilin hərəkəti",
    goal: "Qazı və əyləci idarə edib sürətin, təcilin və gedilən yolun əlaqəsini öyrənin; dayanma yolunun sürətdən və yol səthindən necə asılı olduğunu ölçün.",
    tasks: [
        {id: "reach-60", text: "Qaz pedalını basıb avtomobili 60 km/h sürətə çatdırın"},
        {id: "cruise-200", text: "«Sabit sürətlə 200 m» sınağını keçin və s = v·t bərabərliyini yoxlayın"},
        {id: "brake-50", text: "Quru asfaltda 50 km/h sürətdən əyləc yolunu ölçün"},
        {id: "brake-double", text: "Eyni səthdə sürəti iki dəfə artırıb (məs. 50 → 100 km/h) təkrarlayın: əyləc yolu ≈ 4 dəfə artır"},
        {id: "brake-slippery", text: "Yaş asfaltda, qarda və ya buzda əyləc yolunu ölçün"},
        {id: "conclude", text: "Ən azı 2 səthdə və 3 fərqli sürətlə 5 əyləc sınağı toplayıb dayanma yolunun sürətdən və səthdən asılılığı barədə nəticə çıxarın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const fmt = kit.fmt, saved = ctx.saved || {};
        const st = {
            ...DEF, throttle: 0, brake: 0, gas: 0, brk: 0,
            test: {kmh: 50, tr: 1, dist: 40, self: false}, rival: {v0: 15, a: 0}, show: {vectors: true, forces: false},
            x: 0, v: 0, a: 0, t: 0, F: {}, kin: null, autoStop: false, park: true, clock: false, rest: 0,
            ghost: {on: false, x: 0, v: 0, a: 0}, finish: null, hazardX: null, startLight: null, view: null, result: null, note: null, lcd: null, targetKmh: null,
            tests: [], count: 0, countO: 0,
        };
        if (M.VEHICLES.some(v => v.id === saved.veh)) st.veh = saved.veh;
        if (M.SURFACES.some(s => s.id === saved.surf)) st.surf = saved.surf;
        if (MODES.some(m => m.value === saved.mode)) st.mode = saved.mode;
        if (MISSIONS.some(m => m.value === saved.mission)) st.mission = saved.mission;
        st.slope = M.num(saved.slope, 0, -8, 8); st.air = saved.air !== false;
        st.cruiseKmh = M.num(saved.cruiseKmh, 60, 10, 200); st.v0 = M.num(saved.v0, 0, 0, 40); st.acc = M.num(saved.acc, 2, -8, 8);
        st.test = {kmh: M.num(saved.test?.kmh, 50, 20, 200), tr: M.num(saved.test?.tr, 1, 0.5, 2), dist: M.num(saved.test?.dist, 40, 10, 200), self: !!saved.test?.self};
        st.rival = {v0: M.num(saved.rival?.v0, 15, 0, 40), a: M.num(saved.rival?.a, 0, 0, 6)};
        for (const k of ["vectors", "forces"]) if (typeof saved.show?.[k] === "boolean") st.show[k] = saved.show[k];
        if (Array.isArray(saved.tests)) st.tests = saved.tests.filter(r => r && Number.isFinite(r.kmh) && Number.isFinite(r.sb) && M.SURFACES.some(s => s.id === r.surf)).slice(-60);
        st.count = M.num(saved.count, st.tests.length, 0, 1e6); st.countO = M.num(saved.countO, 0, 0, 1e6);
        if (saved.lcd && typeof saved.lcd.text === "string") st.lcd = {title: String(saved.lcd.title || "Son ölçmə"), text: saved.lcd.text};

        const veh = () => M.vehOf(st.veh), surf = () => M.surfOf(st.surf), slopeRad = () => st.slope * Math.PI / 180;
        const data = {T: [], S: [], V: [], A: [], GV: [], GS: []};
        const drv = {kind: 0, a: 0, gas: 0, brk: 0};
        const snd = {engine: null, wind: null, armed: false, acc: 0, brakeT: -9, tickT: -9, earlyT: -9};
        let acc = 0, sacc = 0, sdt = 0.1, stale = false, lastSeg = 0, reached = false;
        let scene = null, hud = null, graph = null, missions = null;
        M.forces(st.F, veh(), surf().mu, slopeRad(), st.air, 0, 0, 1);

        // ── simulyasiya ───────────────────────────────────────────────────
        function stepOnce(h) {
            missions.pre(drv);
            if (drv.kind === 3) { missions.wait(h); st.gas = 0; st.brk = 1; return; }
            const vh = veh();
            let kinA = null, gas = 0, brk = 0;
            if (drv.kind === 1) kinA = drv.a;
            else if (drv.kind === 2) { gas = drv.gas; brk = drv.brk; }
            else if (st.autoStop) brk = 0.45;
            else if (st.kin) kinA = st.kin.a;
            else { gas = st.throttle; brk = st.park ? 1 : st.brake; }
            if (kinA != null) {                                         // məktəb modeli: a = const
                const v1 = st.v + kinA * h;
                if (kinA < 0 && v1 <= 0) { st.x += st.v * st.v / (-2 * kinA); st.v = 0; st.a = 0; st.kin = null; st.park = true; kinA = 0; }
                else { st.x += st.v * h + kinA * h * h / 2; st.v = v1; st.a = kinA; if (st.v > 90 && st.kin) st.kin.a = 0; }
                M.kinematicForces(st.F, vh, kinA);
                st.gas = kinA > 0 ? M.clamp(kinA / 4, 0.15, 1) : st.v > 0 && kinA === 0 ? 0.12 : 0;
                st.brk = kinA < 0 ? M.clamp(-kinA / 8, 0.1, 1) : 0;
            } else {
                M.step(st, st.F, vh, surf().mu, slopeRad(), st.air, gas, brk, h);
                st.gas = gas; st.brk = st.park && drv.kind === 0 ? st.brake : brk;
                if (st.autoStop && st.v === 0) { st.autoStop = false; st.park = true; }
            }
            if (st.v !== 0 || st.gas > 0.01 || missions.busy()) { st.rest = 0; if (!st.clock) { st.clock = true; if (stale) clearSamples(); if (!data.T.length) sample(); } }
            else if (st.clock && (st.rest += h) > 1) { st.clock = false; ctx.changed(); }
            if (st.clock) { st.t += h; sacc += h; }
            missions.post(h);
            if (st.clock && sacc >= sdt) { sacc -= sdt; sample(); }
            if (st.kin && st.x > 3000 && !missions.busy()) { st.kin = null; st.autoStop = true; ctx.hint("3 km keçildi — avtomobil dayanır. «Başlanğıca qayıt» basın."); }
            if (st.x < -200 && st.v < 0) { st.v = 0; st.park = true; }
            const seg = Math.floor(st.x / 50);
            if (seg !== lastSeg) {
                if (seg > lastSeg && st.x > 1 && stage.time - snd.tickT > 0.15) { snd.tickT = stage.time; play("tick", {volume: 0.5}); }
                lastSeg = seg;
            }
            if (!reached && drv.kind === 0 && !st.kin && !st.autoStop && st.v * KMH >= 60) { reached = true; ctx.complete?.("reach-60"); }
        }
        stage.on("update", (dt, real) => {
            acc += dt;
            let n = 0;
            while (acc >= H && n++ < 80) { stepOnce(H); acc -= H; }
            if (acc >= H) acc = 0;
            audio(real);
        });

        function sample() {
            data.T.push(st.t); data.S.push(st.x); data.V.push(st.v); data.A.push(st.a);
            chartS.add("car", st.t, st.x); chartA.add("car", st.t, st.a);
            if (st.ghost.on) {
                while (data.GV.length < data.T.length - 1) { data.GV.push(st.ghost.v); data.GS.push(0); }
                data.GV.push(st.ghost.v); data.GS.push(st.ghost.x); chartS.add("rival", st.t, st.ghost.x);
            }
            if (data.T.length > 560) {                                  // uzun sürüş: nöqtələri seyrəlt
                for (const k of Object.keys(data)) data[k] = data[k].filter((_, i) => i % 2 === 0);
                graphData(); sdt *= 2;
            }
            graph.refresh();
        }
        function graphData() {
            chartS.set("car", data.T.map((t, i) => [t, data.S[i]]));
            chartS.set("rival", data.GS.map((s, i) => [data.T[i], s]));
            chartA.set("car", data.T.map((t, i) => [t, data.A[i]]));
        }
        function clearSamples() {
            for (const k of Object.keys(data)) data[k].length = 0;
            chartS.clear(); chartA.clear(); chartS.guides([]);
            sacc = 0; sdt = 0.1; stale = false;
            graph.live();
        }
        function resetRun(v = 0) {
            Object.assign(st, {x: 0, v, a: 0, t: 0, kin: null, autoStop: false, park: v === 0, clock: false, rest: 0, throttle: 0, brake: 0, gas: 0, brk: 0,
                finish: null, hazardX: null, startLight: null, view: null, result: null, note: null, targetKmh: null});
            st.ghost.on = false; acc = 0; lastSeg = 0;
            gasS.set(0); brakeS.set(0);
            M.forces(st.F, veh(), surf().mu, slopeRad(), st.air, 0, 0, 1);
            scene.setHazard(null); scene.clear(); scene.snap(); hud.resetMap();
            clearSamples();
            if (v > 0) sample();
        }

        // ── səs ───────────────────────────────────────────────────────────
        const play = (name, o) => { if (snd.armed) ctx.sound?.play(name, o); };
        const arm = () => { snd.armed = true; };
        function stopLoops() { snd.engine?.stop(); snd.wind?.stop(); snd.engine = snd.wind = null; }
        function audio(real) {
            if (!snd.armed || stage.paused) { if (snd.engine || snd.wind) stopLoops(); return; }
            if ((snd.acc += real) < 0.08) return;
            snd.acc = 0;
            const vh = veh(), v = Math.abs(st.v), rpm = M.rpm(vh, v);
            if (vh.id === "bike") { snd.engine?.stop(); snd.engine = null; }
            else {
                if (!snd.engine?.active) snd.engine = ctx.sound?.loop("engine", {volume: 0.05, pitch: 0.6}) || null;
                snd.engine?.set({volume: 0.1 + 0.42 * st.gas + 0.1 * rpm, pitch: (vh.id === "truck" ? 0.4 : 0.55) + 1.7 * rpm + 0.25 * st.gas});
            }
            if (!snd.wind?.active) snd.wind = ctx.sound?.loop("wind", {volume: 0, pitch: 0.7}) || null;
            snd.wind?.set({volume: M.clamp((v - 6) / 40, 0, 1) * 0.55, pitch: 0.7 + v / 45});
            if (st.F.lock && v > 3 && stage.time - snd.brakeT > 0.5) {
                snd.brakeT = stage.time;
                ctx.sound?.play("brake", {volume: st.surf === "dry" ? 0.9 : st.surf === "wet" ? 0.5 : 0.25, pitch: 0.85 + v / 90});
            }
        }

        // ── istifadəçi girişi ─────────────────────────────────────────────
        function userTook() {
            hud.pulse(false);
            if (missions.locksInput()) return;
            ctx.hint("");
            st.kin = null; st.autoStop = false; st.park = false; st.note = null;
            if (st.result) { st.result = null; st.view = null; st.hazardX = null; scene.setHazard(null); }
        }
        const api = {
            arm,
            setGas(v) { st.throttle = v; gasS.set(Math.round(v * 100)); if (v > 0) userTook(); },
            setBrake(v) {
                st.brake = v; brakeS.set(Math.round(v * 100));
                if (v > 0 && missions.early() && stage.time - snd.earlyT > 2) { snd.earlyT = stage.time; ctx.toast("Tez basdınız — svetoforun qırmızı yanmasını gözləyin.", {kind: "warn"}); }
                if (v > 0) userTook();
            },
        };
        scene = createScene(ctx, st);
        hud = createHud(ctx, st, api);
        missions = createMissions(ctx, st, {scene, resetRun, arm, sound: play, brakeRow, other: otherRow, meet: t => chartS.guides([{x: t, color: "#7c3aed"}])});

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "kmh", label: "Sürət", unit: "km/h", digits: 1, color: "#16a34a"},
            {id: "v", label: "Sürət v", unit: "m/s", digits: 2, color: "#16a34a"},
            {id: "a", label: "Təcil a", unit: "m/s²", digits: 2, color: "#ea580c"},
            {id: "F", label: "Yekun qüvvə F", unit: "kN", digits: 2, color: "#7c3aed"},
            {id: "s", label: "Yol s", unit: "m", digits: 1},
            {id: "t", label: "Vaxt t", unit: "s", digits: 2},
        ]);
        const sub = parent => { const d = document.createElement("div"); d.style.display = "grid"; d.style.gap = ".7rem"; parent.host.append(d); return kit.createPanel(d); };
        const speedText = v => `${fmt(v, 0)} km/h (${fmt(v / KMH, 1)} m/s)`;
        const ms = ctx.side.section("Hazır sınaqlar");
        const missionChips = ms.chips({options: MISSIONS, value: st.mission, onChange: v => setMission(v)});
        const mNote = ms.note("");
        const pBrake = sub(ms);
        const testS = pBrake.slider({label: "Sınaq sürəti v₀", min: 20, max: 160, step: 5, value: st.test.kmh, format: speedText,
            onInput: v => { st.test.kmh = v; forecast(); }, onChange: () => ctx.changed()});
        const trS = pBrake.slider({label: "Reaksiya vaxtı t_r", min: 0.5, max: 2, step: 0.1, value: st.test.tr, unit: "s", digits: 1,
            onInput: v => { st.test.tr = v; forecast(); }, onChange: () => ctx.changed()});
        const distS = pBrake.slider({label: "Maneəyə qədər məsafə", min: 10, max: 200, step: 5, value: st.test.dist, unit: "m", digits: 0,
            onInput: v => { st.test.dist = v; forecast(); }, onChange: () => ctx.changed()});
        const selfChips = pBrake.chips({label: "Əyləci kim basır?", options: [{value: "auto", label: "Avtopilot (t_r sonra)"}, {value: "self", label: "Özüm — reaksiyamı ölç"}],
            value: st.test.self ? "self" : "auto", onChange: v => { st.test.self = v === "self"; sync(); ctx.changed(); }});
        const fNote = pBrake.note("", "key");
        const pRace = sub(ms);
        const rvS = pRace.slider({label: "Rəqibin başlanğıc sürəti", min: 0, max: 40, step: 1, value: st.rival.v0, format: v => `${fmt(v, 0)} m/s (${fmt(v * KMH, 0)} km/h)`,
            onInput: v => { st.rival.v0 = v; }, onChange: () => ctx.changed()});
        const raS = pRace.slider({label: "Rəqibin təcili", min: 0, max: 6, step: 0.5, value: st.rival.a, unit: "m/s²", digits: 1,
            onInput: v => { st.rival.a = v; }, onChange: () => ctx.changed()});
        const mRow = ms.row();
        const startBtn = mRow.button({label: "Başlat", kind: "primary", onClick: start});
        mRow.button({label: "Dayandır", onClick: () => { if (missions.busy()) { missions.cancel(); st.targetKmh = null; } st.kin = null; st.throttle = 0; gasS.set(0); if (st.v !== 0) st.autoStop = true; }});
        mRow.button({label: "Başlanğıca qayıt", onClick: () => { arm(); home(); }});

        const cs = ctx.side.section("İdarəetmə");
        const modeChips = cs.chips({label: "Rejim", options: MODES, value: st.mode, onChange: v => { setMode(v); ctx.changed(); }});
        const pManual = sub(cs);
        const gasS = pManual.slider({label: "Qaz", min: 0, max: 100, step: 5, value: 0, unit: "%", digits: 0,
            onInput: v => { arm(); st.throttle = v / 100; if (v > 0) userTook(); }});
        const brakeS = pManual.slider({label: "Əyləc", min: 0, max: 100, step: 5, value: 0, unit: "%", digits: 0,
            onInput: v => { arm(); st.brake = v / 100; if (v > 0) userTook(); }});
        const pCruise = sub(cs);
        const cruiseS = pCruise.slider({label: "Sabit sürət v", min: 10, max: 160, step: 5, value: st.cruiseKmh, format: speedText,
            onInput: v => { st.cruiseKmh = v; if (st.kin && st.mode === "cruise" && !missions.busy()) st.v = v / KMH; }, onChange: () => ctx.changed()});
        const pAccel = sub(cs);
        const v0S = pAccel.slider({label: "Başlanğıc sürət v₀", min: 0, max: 40, step: 1, value: st.v0, format: v => `${fmt(v, 0)} m/s (${fmt(v * KMH, 0)} km/h)`,
            onInput: v => { st.v0 = v; }, onChange: () => ctx.changed()});
        const accS = pAccel.slider({label: "Təcil a", min: -8, max: 8, step: 0.5, value: st.acc, unit: "m/s²", digits: 1,
            onInput: v => { st.acc = v; if (st.kin && st.mode === "accel" && !missions.busy()) st.kin.a = v; }, onChange: () => ctx.changed()});
        const kNote = cs.note("");

        const rs = ctx.side.section("Nəqliyyat və yol");
        const vehChips = rs.chips({label: "Nəqliyyat", options: M.VEHICLES.map(v => ({value: v.id, label: v.label, color: v.color})), value: st.veh,
            onChange: v => { st.veh = v; missions.cancel(); resetRun(0); sync(); ctx.changed(); }});
        const vNote = rs.note("");
        const surfChips = rs.chips({label: "Yol səthi", options: M.SURFACES.map(s => ({value: s.id, label: `${s.label} (μ ≈ ${fmt(s.mu, 2)})`, color: s.color})), value: st.surf,
            onChange: v => { st.surf = v; sync(); ctx.changed(); }});
        const slopeS = rs.slider({label: "Yolun mailliyi (+ yoxuş, − eniş)", min: -8, max: 8, step: 1, value: st.slope, unit: "°", digits: 0,
            onInput: v => { st.slope = v; sync(); }, onChange: () => ctx.changed()});
        const airT = rs.toggle({label: "Hava müqaviməti", value: st.air, onChange: v => { st.air = v; ctx.changed(); }});
        const view = ctx.side.section("Görünüş");
        const vecT = view.toggle({label: "Vektorlar: v, a və yekun qüvvə F", value: st.show.vectors, onChange: v => { st.show.vectors = v; ctx.changed(); }});
        const forceT = view.toggle({label: "Qüvvələr ayrı-ayrı (mühərrik, əyləc, hava)", value: st.show.forces, onChange: v => { st.show.forces = v; ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Səhnədəki QAZ və ƏYLƏC pedallarını basıb saxlayın: nə qədər aşağı bassanız, o qədər güclü (klaviaturada ↑ və ↓). "
            + "Qüvvələr sürəti dəyişir: a = F/m. Tam əyləcdə yavaşıma μ·g ilə məhduddur, ona görə əyləc yolu v²/(2μg) — sürət 2 dəfə artanda yol 4 dəfə artır. "
            + "v(t) qrafikində kursoru gəzdirin: əyrinin altındakı sahə gedilən yoldur, meyli isə təcil.");

        // ── qrafiklər və jurnal ───────────────────────────────────────────
        const chartS = ctx.bottom.chart({title: "Yol zamandan asılı olaraq s(t)", x: {label: "t, s", min: 0}, y: {label: "s, m", min: 0},
            series: [{id: "rival", color: "#8b5cf6"}, {id: "car", color: "#2563eb"}]});
        chartS.el.append(ctx.bottom.legend([{label: "avtomobil", color: "#2563eb"}, {label: "rəqib", color: "#8b5cf6"}]).el);
        graph = createGraph(ctx, data);
        const chartA = ctx.bottom.chart({title: "Təcil zamandan asılı olaraq a(t)", x: {label: "t, s", min: 0}, y: {label: "a, m/s²"}, series: [{id: "car", color: "#ea580c"}]});
        const chartD = ctx.bottom.chart({title: "Dayanma yolu sürətdən asılı olaraq — nəzəri əyri və ölçmələr", x: {label: "v₀, km/h", min: 0, max: 160}, y: {label: "s, m", min: 0},
            series: [{id: "th", color: "#64748b"}, {id: "thb", color: "#cbd5e1"}, ...M.SURFACES.map(s => ({id: s.id, color: s.color, type: "dots"}))]});
        chartD.el.append(ctx.bottom.legend([{label: "nəzəri dayanma yolu (cari səth, t_r)", color: "#64748b"}, {label: "yalnız əyləc yolu", color: "#cbd5e1"},
            ...M.SURFACES.map(s => ({label: s.label, color: s.color}))]).el);
        const tableB = ctx.bottom.table({columns: ["#", "Nəqliyyat", "Səth", "v₀, km/h", "Reaksiya vaxtı, s", "Reaksiya yolu, m", "Əyləc yolu, m", "Dayanma yolu, m", "Nəzəri, m", "Nəticə"],
            empty: "Hələ əyləc sınağı yoxdur — «Əyləc yolu» sınağını başladın."});
        const tableO = ctx.bottom.table({columns: ["#", "Sınaq", "Nəqliyyat", "Şərait", "Ölçülən", "Hesablama / nəzəriyyə"], empty: "Digər ölçmələr (0–100 km/h, yarış, sabit sürət) burada görünəcək."});
        if (Array.isArray(saved.rowsB)) tableB.load(saved.rowsB);
        if (Array.isArray(saved.rowsO)) tableO.load(saved.rowsO);
        for (const r of st.tests) chartD.add(r.surf, r.kmh, r.sr + r.sb);
        if (saved.samples && Array.isArray(saved.samples.T)) {
            const n = Math.min(600, saved.samples.T.length);
            for (const k of ["T", "S", "V", "A"]) data[k] = (saved.samples[k] || []).slice(0, n).map(Number);
            if (["S", "V", "A"].some(k => data[k].length !== n || data[k].some(v => !Number.isFinite(v)))) for (const k of Object.keys(data)) data[k] = [];
            else { graphData(); stale = true; }
        }

        function brakeRow(r) {
            st.tests.push(r); if (st.tests.length > 60) st.tests.shift();
            const s = M.surfOf(r.surf);
            tableB.add([++st.count, M.vehOf(r.veh).label, s.label + (r.slope ? `, ${fmt(r.slope, 0)}°` : ""), String(r.kmh), fmt(r.tr, 2), fmt(r.sr, 1), fmt(r.sb, 1), fmt(r.sr + r.sb, 1),
                r.theory != null ? fmt(r.theory, 1) : "—", r.verdict]);
            chartD.add(r.surf, r.kmh, r.sr + r.sb);
            const half = st.tests.find(q => q !== r && q.surf === r.surf && q.slope === r.slope && Math.abs(r.kmh / q.kmh - 2) < 0.06 && q.sb > 0);
            if (half) ctx.toast(`Sürət 2 dəfə artdı (${half.kmh} → ${r.kmh} km/h) — əyləc yolu ${fmt(r.sb / half.sb, 1)} dəfə artdı!`, {kind: "ok", duration: 6000});
            checkTasks();
            ctx.announce(`Dayanma yolu ${fmt(r.sr + r.sb, 1)} metr: ${r.verdict}`);
            ctx.changed();
        }
        function otherRow(cells) { tableO.add([++st.countO, ...cells]); ctx.changed(); }
        function checkTasks() {
            const ts = st.tests;
            if (!ts.length) return;
            if (ts.some(r => r.surf === "dry" && Math.abs(r.kmh - 50) <= 2)) ctx.complete?.("brake-50");
            if (ts.some(r => r.surf !== "dry")) ctx.complete?.("brake-slippery");
            if (ts.some(a => ts.some(b => a.surf === b.surf && Math.abs(b.kmh / a.kmh - 2) < 0.06 && a.sb > 0 && b.sb / a.sb > 3.4 && b.sb / a.sb < 4.6))) ctx.complete?.("brake-double");
            if (ts.length >= 5 && new Set(ts.map(r => r.surf)).size >= 2 && new Set(ts.map(r => r.kmh)).size >= 3) ctx.complete?.("conclude");
        }
        function forecast() {
            const v = Math.min(st.test.kmh, veh().testMax) / KMH, th = slopeRad(), mu = surf().mu, sb = M.brakeDist(v, mu, th);
            fNote.set(st.test.self ? `Reaksiya vaxtını özünüz müəyyən edəcəksiniz. Əyləc yolu (nəzəri): v²/(2μg) ≈ ${Number.isFinite(sb) ? fmt(sb, 1) + " m" : "∞"}.`
                : `Proqnoz: ${fmt(v, 1)}·${fmt(st.test.tr, 1)} + v²/(2μg) = ${fmt(v * st.test.tr, 1)} + ${Number.isFinite(sb) ? fmt(sb, 1) : "∞"} = ${Number.isFinite(sb) ? fmt(v * st.test.tr + sb, 1) + " m" : "dayana bilmir"}`
                + (Number.isFinite(sb) ? (v * st.test.tr + sb > st.test.dist ? " — maneədən uzundur!" : " — maneəyə çatmır.") : ""));
            const a = [], b = [];
            for (let k = 0; k <= 160; k += 5) { const d = M.brakeDist(k / KMH, mu, th); if (!Number.isFinite(d)) break; a.push([k, k / KMH * st.test.tr + d]); b.push([k, d]); }
            chartD.set("th", a); chartD.set("thb", b);
        }
        function sync() {
            const vh = veh(), free = st.mission === "free";
            pBrake.host.hidden = st.mission !== "brake"; pRace.host.hidden = st.mission !== "race";
            pManual.host.hidden = st.mode !== "manual"; pCruise.host.hidden = st.mode !== "cruise"; pAccel.host.hidden = st.mode !== "accel";
            trS.el.hidden = st.test.self;
            startBtn.el.hidden = free && st.mode === "manual";
            startBtn.setLabel(free ? "Başlat" : st.mission === "brake" ? "Sınağı başlat" : st.mission === "race" ? "Yarışa başla" : "Start!");
            mNote.set(st.mission === "sprint" ? `Yaşıl işıqda tam qaz: ${vh.label.toLowerCase()} yerindən ${vh.sprint} km/h sürətə neçə saniyəyə çatır?` : MTEXT[st.mission]);
            kNote.set(st.mode === "manual" ? "Pedalı buraxanda qaz sıfıra qayıdır; sürgü isə qiyməti saxlayır."
                : st.mode === "cruise" ? "a = 0: sürət dəyişmir, s = v·t. Pedala toxunsanız, idarə sizə keçir."
                    : "v = v₀ + a·t,  s = v₀·t + a·t²/2. Mənfi təcil — yavaşıma (dayananadək).");
            testS.input.max = vh.testMax; if (st.test.kmh > vh.testMax) st.test.kmh = vh.testMax; testS.set(st.test.kmh);
            const cMax = Math.min(160, vh.dial - 20); cruiseS.input.max = cMax; if (st.cruiseKmh > cMax) st.cruiseKmh = cMax; cruiseS.set(st.cruiseKmh);
            vNote.set(`${vh.label}: m = ${fmt(vh.m, 0)} kq, F_max = ${fmt(vh.fmax / 1000, 2)} kN, P = ${vh.power >= 1000 ? fmt(vh.power / 1000, 0) + " kVt" : fmt(vh.power, 0) + " Vt"}, C_d·A = ${fmt(vh.cd * vh.area, 2)} m². `
                + `Tam əyləcdə a = −g(μ·cosθ + sinθ) = −${missions.theoryText()} m/s².`);
            forecast();
        }
        function setMode(v) {
            st.mode = v; modeChips.set(v);
            if (v === "manual" && !missions.busy()) st.kin = null;
            sync();
        }
        function setMission(v) {
            st.mission = v; missions.cancel();
            if (v === "cruise") setMode("cruise");
            else if (v === "race" && st.mode === "manual") setMode("accel");
            sync(); ctx.changed();
        }
        function start() {
            arm(); hud.pulse(false);
            if (st.mission !== "free") { missions.start(st.mission); return; }
            if (st.mode === "manual") return;
            missions.cancel();
            if (st.mode === "accel" && st.v0 === 0 && st.acc <= 0) { ctx.toast("v₀ = 0 və a ≤ 0: avtomobil yerindən tərpənmir. Təcili müsbət edin və ya v₀ verin.", {kind: "warn"}); return; }
            resetRun(st.mode === "cruise" ? st.cruiseKmh / KMH : st.v0);
            st.kin = {a: st.mode === "cruise" ? 0 : st.acc}; st.park = false;
            ctx.hint(st.mode === "cruise" ? "Sabit sürət: v(t) üfüqi xətdir, s(t) düz xətt. Dayandırmaq üçün əyləcə basın." : "Sabit təcil: v(t) düz xətt, s(t) parabola. Dayandırmaq üçün əyləcə basın.");
        }
        function home() {
            missions.cancel(); resetRun(0);
            ctx.hint("Qaz pedalını basıb saxlayın (və ya ↑) — avtomobil sürətlənəcək. Əyləc: ↓.");
            hud.pulse(true);
        }

        stage.on("overlay", () => {
            read.set("kmh", st.v * KMH); read.set("v", st.v); read.set("a", st.a); read.set("F", st.F.net / 1000);
            read.set("s", st.x); read.set("t", st.t);
        });
        sync(); checkTasks(); scene.snap();
        if (!ctx.saved) { ctx.hint("Qaz pedalını basıb saxlayın (və ya ↑) — avtomobil sürətlənəcək. Əyləc: ↓."); hud.pulse(true); }

        const pack = arr => { const step = Math.max(1, Math.ceil(arr.length / 150)); return arr.filter((_, i) => i % step === 0).map(v => +v.toFixed(3)); };
        return {
            save: () => ({
                veh: st.veh, surf: st.surf, mode: st.mode, mission: st.mission, slope: st.slope, air: st.air, cruiseKmh: st.cruiseKmh, v0: st.v0, acc: st.acc,
                test: {...st.test}, rival: {...st.rival}, show: {...st.show}, tests: st.tests, count: st.count, countO: st.countO, lcd: st.lcd,
                rowsB: tableB.rows(), rowsO: tableO.rows(), samples: {T: pack(data.T), S: pack(data.S), V: pack(data.V), A: pack(data.A)},
            }),
            reset() {
                missions.cancel(); stopLoops();
                Object.assign(st, DEF, {test: {kmh: 50, tr: 1, dist: 40, self: false}, rival: {v0: 15, a: 0}, show: {vectors: true, forces: false}, tests: [], count: 0, countO: 0, lcd: null});
                tableB.clear(); tableO.clear(); chartD.clear(); reached = false;
                trS.set(1); distS.set(40); selfChips.set("auto"); rvS.set(15); raS.set(0); v0S.set(0); accS.set(2); vehChips.set(st.veh); surfChips.set(st.surf);
                slopeS.set(0); airT.set(true); vecT.set(true); forceT.set(false);
                missionChips.set("free"); setMode("manual"); resetRun(0); sync();
                ctx.hint("Qaz pedalını basıb saxlayın (və ya ↑) — avtomobil sürətlənəcək. Əyləc: ↓."); hud.pulse(true);
            },
            onPause(p) { if (p) stopLoops(); },
            destroy() { stopLoops(); hud.destroy(); graph.destroy(); },
        };
    },
};
