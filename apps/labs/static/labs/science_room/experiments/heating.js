// Fizika · İstilik və hal dəyişməsi. Qızdırıcını (qaz ocağı / elektrik plitəsi / buz-duz hamamı) ştativin
// altına sürükləyin, dəstəyi fırladıb gücü seçin, rəfdən maddəni qaba atın, zondu salın — qızma əyrisi
// canlı çəkilir, «Molekullar» pəncərəsi eyni anda hissəciklərin nə etdiyini göstərir.
//
// MODEL (heating_model.js): nümunə yaxşı qarışdırılmış sayılır, enerji balansı:
//   Q = c·m·ΔT (qızma), Q = λ·m (ərimə, T sabit), Q = L·m (qaynama, T sabit), Q_verilən = P·t.
//   c_buz 2100, c_su 4200, c_buxar 2000 C/(kq·°C); λ_buz 334 kC/kq; L_su 2260 kC/kq (digər maddələr —
//   divar cədvəlindəki qiymətlər). Qaynama nöqtəsi təzyiqdən Antuan tənliyi ilə (31 kPa → su ≈ 70 °C).
//   «İstilik itkisi» sönülü: gücün hamısı nümunəyə keçir (200 q su, 500 Vt: 0→100 °C düz 168 s;
//   100 q buz 0 °C-də 66,8 s-yə əriyir). Açıq: ötürmə FİƏ-si + Nyuton soyuması k·(T − 20 °C), qapaq k-nı azaldır.
//   Qapaq açıq — buxar çıxır, kütlə azalır (qab quruya bilər); qapaq bağlı — buxar qalır və c_buxar ilə qızır.
//   Kalorimetr: c_x = c_su·m_su·(T_son − T_su) / (m_x·(T_blok − T_son)).
// Ölçmələr zondun göstərişidir (istilik ətaləti ≈0,5 s); jurnal sətirləri yalnız bu göstərişlərdən hesablanır.
import * as M from "./heating_model.js";
import {createLab, MISSIONS} from "./heating_lab.js";
import {createEffects} from "./heating_fx.js";
import {buildScene} from "./heating_scene.js";
import {createCurveChart} from "./heating_chart.js";

const PHASE = {solid: "Bərk", melt: "Əriyir (bərk + maye)", liquid: "Maye", boil: "Qaynayır", gas: "Buxar"};
const HEATER_OPTS = [{value: "none", label: "Yoxdur"}, {value: "burner", label: "Qaz ocağı"}, {value: "plate", label: "Elektrik plitəsi"}, {value: "bath", label: "Buz hamamı"}];
const ADD = [["ice", "Buz"], ["water", "Su"], ["ethanol", "Spirt"], ["paraffin", "Parafin"], ["tin", "Qalay"], ["lead", "Qurğuşun"]];
const place = kPa => (kPa <= 35 ? "Everest zirvəsi" : kPa <= 55 ? "≈5000 m dağ" : kPa <= 75 ? "≈2500 m dağ" : kPa <= 96 ? "dağətəyi" : kPa <= 106 ? "dəniz səviyyəsi" : kPa <= 150 ? "yüksək təzyiq" : "təzyiq qazanı");

export default {
    id: "heating",
    title: "İstilik və hal dəyişməsi",
    goal: "Maddəni qızdırıb qızma əyrisini çəkin: xüsusi istilik tutumunu, ərimə istiliyini ölçün və naməlum metalı kalorimetrlə tapın.",
    tasks: [
        {id: "melt", text: "Stəkana buz atıb qızdırın — buz tamamilə ərisin"},
        {id: "boil", text: "Suyu qaynadın və zondla qaynama zamanı temperaturun sabit qaldığını müşahidə edin"},
        {id: "curve", text: "Tam qızma əyrisi çəkin: 0 °C-dən soyuq buzdan 100 °C-dən isti buxaradək (qapaq bağlı)"},
        {id: "compare", text: "Su və spirti eyni güclə qızdırıb hər ikisinin xüsusi istilik tutumunu jurnala yazın"},
        {id: "metal", text: "Kalorimetrlə naməlum metalın c-sini 10 % dəqiqliklə ölçün və metalı müəyyən edin"},
        {id: "conclude", text: "Jurnalda ən azı 2 maddə üçün 4 ölçmə (c və λ) toplayıb cədvəl qiymətləri ilə müqayisə edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, fmt = kit.fmt;
        const lab = createLab(ctx, ctx.saved);
        const {st, sim} = lab;
        lab.fx = createEffects(ctx, lab);
        lab.missionHint = () => MISSIONS.find(m => m.value === st.mission)?.hint || "";
        const scene = buildScene(ctx, lab);
        stage.canvas._heating = lab;                              // test alətləri üçün

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "T", label: "Temperatur (zond)", unit: "°C", digits: 1, color: "#dc2626"},
            {id: "m", label: "Nümunənin kütləsi", unit: "q", digits: 1},
            {id: "ph", label: "Hal"},
            {id: "Tb", label: "Qaynama nöqtəsi", unit: "°C", digits: 1},
            {id: "t", label: "Təcrübə vaxtı", unit: "s", digits: 1},
            {id: "P", label: "Güc", unit: "Vt", digits: 0, color: "#f97316"},
        ]);
        const energy = ctx.side.section("Enerji balansı").readouts([
            {id: "sup", label: "Q verilən", unit: "kC", digits: 2, color: "#f97316"},
            {id: "heat", label: "Q qızmaya", unit: "kC", digits: 2},
            {id: "melt", label: "Q əriməyə", unit: "kC", digits: 2},
            {id: "vap", label: "Q buxarlanmaya", unit: "kC", digits: 2},
            {id: "loss", label: "İtki (mühitə)", unit: "kC", digits: 2},
            {id: "eff", label: "FİƏ", unit: "%", digits: 0, color: "#16a34a"},
        ]);
        const ui = {};
        const preset = ctx.side.section("Hazır tapşırıqlar", {note: "Bir kliklə qurulur — sonra hər şeyi əllə dəyişə bilərsiniz."});
        ui.mission = preset.chips({options: MISSIONS.map(m => ({value: m.value, label: m.label})), value: st.mission, onChange: v => { lab.mission(v); refresh(true); }});
        const setup = ctx.side.section("Qurğu");
        ui.heater = setup.chips({label: "Ştativin altında", options: HEATER_OPTS, value: st.heater, onChange: v => lab.setHeater(v)});
        ui.power = setup.slider({label: "Güc", min: 0, max: 1500, step: 50, value: lab.power(), unit: "Vt", digits: 0,
            onInput: v => { const dev = st.heater in st.pw ? st.heater : null; if (dev) lab.setPower(dev, v); else { ui.power.set(0); } },
            onChange: () => { if (!(st.heater in st.pw)) ctx.toast("Əvvəlcə ocağı və ya plitəni ştativin altına qoyun.", {kind: "warn"}); ctx.changed(); }});
        ui.kPa = setup.slider({label: "Təzyiq", min: 20, max: 200, step: 1, value: st.kPa, format: v => `${v} kPa · ${place(v)}`, onInput: v => { st.kPa = v; }, onChange: () => ctx.changed()});
        ui.loss = setup.toggle({label: "İstilik itkisi (real şərait)", value: st.loss, onChange: v => { st.loss = v; ctx.changed(); }});
        ui.lid = setup.toggle({label: "Qapaq", value: st.lid, onChange: v => { if (!lab.setLid(v)) ui.lid.set(st.lid); }});
        ui.stir = setup.toggle({label: "Qarışdırıcı çubuq", value: !!st.stir, onChange: v => lab.setStir(v ? (st.probe === "B" || (!st.A.sub && st.B.sub) ? "B" : "A") : null)});
        ui.fast = setup.toggle({label: "Sürətləndir ×10", value: st.fast, onChange: v => { st.fast = v; ctx.changed(); }});
        ui.mol = setup.toggle({label: "«Molekullar» pəncərəsi", value: st.mol, onChange: v => { st.mol = v; ctx.changed(); }});
        const subs = ctx.side.section("Maddələr", {note: "Rəfdən qaba sürükləyin və ya düyməni basın."});
        ui.mass = subs.chips({label: "Əlavə olunan kütlə", options: [50, 100, 200, 300].map(v => ({value: v, label: `${v} q`})), value: st.mass, onChange: v => { st.mass = v; ctx.changed(); }});
        ui.iceT = subs.slider({label: "Buzun temperaturu", min: -30, max: 0, step: 5, value: st.iceT, unit: "°C", digits: 0, onInput: v => { st.iceT = v; }, onChange: () => ctx.changed()});
        const addRow = subs.row();
        for (const [id, label] of ADD) addRow.button({label, onClick: () => lab.addSample(id, "A")});
        const more = subs.row();
        more.button({label: "Kalorimetrə su", onClick: () => lab.addSample("water", "B")});
        more.button({label: "Dəmir blok", onClick: () => moveBlock("iron")});
        more.button({label: "Naməlum blok", onClick: () => moveBlock("unknown")});
        more.button({label: "Qabı boşalt", kind: "danger", onClick: () => { lab.emptyVessel("A"); lab.fx.clear(); }});
        more.button({label: "Kalorimetri boşalt", kind: "danger", onClick: () => lab.emptyVessel("B")});
        const tools = ctx.side.section("Alətlər və jurnal", {note: "Qrafikə klikləyin: A və B nişanları. Platoya klik — hər iki nişan onun uclarına qoyulur."});
        const tr = tools.row();
        tr.button({label: "Zondu köçür", title: "Stəkan → kalorimetr → rəf", onClick: () => lab.setProbe(st.probe === "A" ? "B" : st.probe === "B" ? null : "A")});
        tr.button({label: "A nişanı", onClick: () => lab.markNow("markA")});
        tr.button({label: "B nişanı", onClick: () => lab.markNow("markB")});
        tr.button({label: "Jurnala yaz", kind: "primary", onClick: log});
        tr.button({label: "Damcı at", title: "İsti plitəyə və ya közərmiş bloka su damcısı", onClick: () => lab.drip()});
        tr.button({label: "Saniyəölçən", onClick: () => lab.toggleWatch()});
        tr.button({label: "Qrafiki təmizlə", onClick: () => { lab.clearRuns(); refresh(true); ctx.changed(); }});
        const quiz = ctx.side.section("Naməlum metal hansıdır?", {note: "Kalorimetrlə c-ni ölçün, divardakı cədvəllə müqayisə edin."});
        ui.guess = quiz.chips({options: Object.entries(M.METALS).map(([value, m]) => ({value, label: m.name, color: m.color})), value: st.guess, onChange: v => { st.guess = v; checkGuess(true); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Nümunə yaxşı qarışdırılmış sayılır: Q = c·m·ΔT, ərimədə Q = λ·m, qaynamada Q = L·m; platoda temperatur sabit qalır — enerji rabitələri qırır. "
            + "«İstilik itkisi» sönülü olanda verilən enerjinin hamısı nümunəyə keçir. Qapaq bağlı qab ideal sabit təzyiqli qab kimi modelləşdirilir: buxar qalır və 100 °C-dən yuxarı qızır (real stəkanda buxar çıxardı).");

        ui.sync = () => {
            ui.heater.set(st.heater); ui.power.set(lab.power()); ui.kPa.set(st.kPa); ui.loss.set(st.loss); ui.lid.set(st.lid); ui.stir.set(!!st.stir);
            ui.fast.set(st.fast); ui.mol.set(st.mol); ui.mass.set(st.mass); ui.iceT.set(st.iceT); ui.mission.set(st.mission); ui.guess.set(st.guess);
            scene.refreshHint();
        };
        lab.ui = ui;
        function moveBlock(kind) {
            const b = st.blocks[kind];
            if (b.at === "shelf") lab.placeBlock(kind, "A");
            else if (b.at === "A" || b.at === "gauze") { const T = b.T; lab.placeBlock(kind, "B"); if (b.at !== "B") b.T = T; }
            else lab.placeBlock(kind, "shelf");
        }

        // ── qrafiklər və jurnal ───────────────────────────────────────────
        const chartT = createCurveChart({title: "Qızma əyrisi: temperatur – zaman  T(t)", xLabel: "t, s", yLabel: "T, °C", minX: 60, fmt, onPick: t => lab.pick(t)});
        const chartQ = createCurveChart({title: "Temperatur – verilən enerji  T(Q)", xLabel: "Q, kC", yLabel: "T, °C", minX: 20, fmt});
        const charts = document.createElement("div");
        Object.assign(charts.style, {display: "flex", flexWrap: "wrap", gap: "1rem", gridColumn: "1 / -1", minWidth: "0"});
        chartT.el.style.flex = "3 1 24rem"; chartQ.el.style.flex = "2 1 18rem";
        charts.append(chartT.el, chartQ.el);
        ctx.bottom.host.append(charts);
        const table = ctx.bottom.table({columns: ["#", "Maddə", "m, q", "Güc, Vt", "T₁, °C", "T₂, °C", "Vaxt, s", "Q, kC", "Hesablanmış c və ya λ"], empty: "Hələ ölçmə yoxdur — qızdırın və «Jurnala yaz» düyməsini basın."});
        if (ctx.saved?.rows) table.load(ctx.saved.rows);
        let shown = "";
        function refresh(force) {
            const h = st.hist, key = `${h.length}:${h.at(-1)?.[0]}:${st.markA}:${st.markB}:${st.prev.length}`;
            if (!force && key === shown) return;
            shown = key;
            const cur = st.run ? {label: st.run.label, color: st.run.color} : {};
            chartT.setRuns([...st.prev.map(r => ({...r, faded: true})), {...cur, pts: h.map(p => [p[0], p[1]])}]);
            chartQ.setRuns([...st.prev.map(r => ({label: r.label, color: r.color, pts: r.ptsQ, faded: true})), {...cur, pts: h.map(p => [p[2], p[1]])}]);
            const bands = lab.bands();
            chartT.setBands(bands.map(b => ({x1: b.t1, x2: b.t2, label: b.label, color: b.color})));
            chartQ.setBands(bands.map(b => ({x1: b.q1, x2: b.q2, label: b.label, color: b.color})));
            const qAt = t => (t == null ? null : h.reduce((best, p) => (Math.abs(p[0] - t) < Math.abs(best[0] - t) ? p : best), h[0] || [0, 0, 0])[2]);
            chartT.setMarks([{x: st.markA, label: "A"}, {x: st.markB, label: "B"}]);
            chartQ.setMarks(h.length ? [{x: qAt(st.markA), label: "A"}, {x: qAt(st.markB), label: "B"}] : []);
            if (st.run?.sub === "water" && h.length > 10) {
                const Ts = h.map(p => p[1]), flags = new Set(bands.map(b => b.flag));
                if (Math.min(...Ts) <= -1 && Math.max(...Ts) >= 101 && flags.has(1) && flags.has(2)) ctx.complete?.("curve");
            }
        }
        lab.onRun = () => refresh(true);

        function checkGuess(tell) {
            const ok = st.calOk && st.guess === st.unknown;
            if (ok) { ctx.complete?.("metal"); if (tell) ctx.toast(`Düzdür! Naməlum metal — ${M.METALS[st.unknown].name}: cədvəldə c = ${M.METALS[st.unknown].c} C/(kq·°C).`, {kind: "ok"}); }
            else if (tell && !st.calOk) ctx.toast("Əvvəlcə kalorimetrlə blokun c-sini ölçüb jurnala yazın (xəta 10 %-dən az olmalıdır).", {kind: "warn"});
            else if (tell && st.guess) ctx.toast("Ölçdüyünüz c bu metalın cədvəl qiymətinə uyğun gəlmir — cədvələ bir də baxın.", {kind: "warn"});
        }
        function checkTasks() {
            const rows = table.rows();
            const cRows = name => rows.filter(r => r[1] === name && String(r[8]).startsWith("c ="));
            if (cRows("Su").some(w => cRows("Etil spirti").some(e => e[3] === w[3]))) ctx.complete?.("compare");
            const names = new Set(rows.map(r => String(r[1]).split(" (")[0].replace(/^Buz$/, "Su")));
            if (rows.length >= 4 && names.size >= 2 && rows.some(r => String(r[8]).startsWith("c")) && rows.some(r => /^[λL]/.test(String(r[8])))) ctx.complete?.("conclude");
            checkGuess(false);
        }
        function log() {
            const r = lab.row(table.rows().length + 1);
            if (r.error) { ctx.toast(r.error, {kind: "warn"}); ctx.sound?.play("error", {volume: 0.6}); return; }
            table.add(r.cells);
            ctx.sound?.play("ding", {volume: 0.5});
            const ref = r.cal ? null : r.kind === "c" ? {Su: 4200, Buz: 2100, "Etil spirti": 2500, Parafin: 3200, Qalay: 230, "Qurğuşun": 130, "Dəmir blok": 460, "Su buxarı": 2000, "Kalorimetrdəki su": 4200}[r.sub] : null;
            ctx.toast(`Jurnala yazıldı: ${r.cells[8]}` + (ref ? ` (cədvəl: ${fmt(ref)}).` : r.cal ? " — cədvəllə müqayisə edib metalı seçin." : "."), {kind: "ok"});
            ctx.announce(`Jurnala yazıldı: ${r.cells[8]}`);
            checkTasks(); ctx.changed();
        }
        checkTasks();
        refresh(true);

        // ── kadr ──────────────────────────────────────────────────────────
        let tick = 0;
        stage.on("update", (dt, real) => {
            lab.tick(dt);
            lab.fx.update(dt);
            const a = st.A, body = lab.body(), b = st.book;
            read.set("T", body || st.probe ? sim.reading : "zond havadadır");
            read.set("m", a.sub ? (a.ms + a.ml + a.mv) * 1000 : lab.blockAt("gauze") ? lab.blockAt("gauze").m * 1000 : "—");
            read.set("ph", a.sub ? PHASE[lab.phase()] || "—" : lab.blockAt("gauze") ? "Bərk (metal)" : "Qab boşdur");
            read.set("Tb", a.sub && Number.isFinite(sim.out.TbA) ? sim.out.TbA : "—");
            read.set("t", st.t); read.set("P", st.heater === "bath" ? "soyutma" : lab.power());
            const used = b.heat + b.melt + b.vap + b.blk;
            energy.set("sup", b.sup / 1000); energy.set("heat", (b.heat + b.blk) / 1000); energy.set("melt", b.melt / 1000); energy.set("vap", b.vap / 1000);
            energy.set("loss", (b.sup - used) / 1000); energy.set("eff", b.sup > 50 ? Math.max(0, Math.min(100, 100 * used / b.sup)) : "—");
            tick += real;
            if (tick > 0.2) { tick = 0; refresh(false); }
        });

        return {
            save: () => ({st: lab.save(), rows: table.rows()}),
            reset() { lab.fx.stopLoops(); lab.reset(); table.clear(); refresh(true); },
            onPause(p) { if (p) lab.fx.stopLoops(); },
            destroy() { lab.fx.destroy(); chartT.destroy(); chartQ.destroy(); delete stage.canvas._heating; },
        };
    },
};
