// Kimya · Qaz qabarcıqları. Bərk maddəni (Mg, Zn, Fe, Cu, CaCO₃) xlorid turşusuna atın, kolbanı tıxaclayın,
// şlanqı qaz şprisinə və ya su vannasındakı silindrə qoşun, qazın həcmini zamanla ölçün, temperaturu və
// turşunun qatılığını dəyişib sürəti müqayisə edin; qazı yanan/közərən çöp və əhəng suyu ilə tanıyın.
// Model (bubbles_model.js): r = k·S·[HCl]ⁿ·exp(−Ea/R(1/T − 1/293)), S = (n/n₀)^(2/3); 1 mol maddə → 2 mol HCl
// sərf, 1 mol qaz (24 L/mol). CO₂ su üzərində yığılanda ~3 %-i suda həll olur.
import * as M from "./bubbles_model.js";
import {buildScene} from "./bubbles_scene.js";

const RUN_COLORS = ["#2563eb", "#dc2626", "#16a34a", "#ea580c", "#7c3aed", "#0891b2"];
const RUN_NAMES = ["göy", "qırmızı", "yaşıl", "narıncı", "bənövşəyi", "mavi"];
const COLL_NAME = {syringe: "şpris", cylinder: "silindr"};

export default {
    id: "bubbles",
    title: "Qaz qabarcıqları",
    goal: "Metal və mərmərin xlorid turşusu ilə reaksiyasında ayrılan qazın həcmini ölçün; sürətin qatılıqdan, temperaturdan və səth sahəsindən asılılığını araşdırın.",
    tasks: [
        {id: "collect", text: "Maddəni turşuya atıb kolbanı tıxaclayın və ən azı 10 mL qaz toplayın"},
        {id: "full-run", text: "Reaksiya bitənə qədər V(t) əyrisini çəkin — sınaq jurnala yazılsın"},
        {id: "gas-test", text: "Toplanan qazı yanan çöp, közərən çöp və ya əhəng suyu ilə tanıyın"},
        {id: "concentration", text: "Eyni maddə ilə 2 fərqli [HCl] qatılığında sınaq aparın"},
        {id: "temperature", text: "Eyni maddə ilə temperaturları ən azı 15 °C fərqlənən 2 sınaq aparın"},
        {id: "conclude", text: "Ən azı 4 sınaqla qatılığın və temperaturun sürətə təsirini müqayisə edin"},
    ],
    mount(ctx) {
        const {kit} = ctx, fmt = kit.fmt, clamp = M.clamp;
        const sv = ctx.saved || {};
        const num = (v, d, a, b) => clamp(Number.isFinite(Number(v)) ? Number(v) : d, a, b);
        const st = {
            acidC: num(sv.acidC, 1, 0.5, 3), acidV: num(sv.acidV, 25, 5, 50), setT: num(sv.setT, 20, 10, 60),
            bathT: num(sv.bathT, sv.setT ?? 20, 5, 65),
            flask: null, stopper: !!sv.stopper, hose: ["syringe", "cylinder"].includes(sv.hose) ? sv.hose : (sv.hose === null ? null : "syringe"),
            syr: {V: num(sv.syr?.V, 0, 0, M.CAP), gas: M.GAS_NAME[sv.syr?.gas] ? sv.syr.gas : null},
            cyl: {V: num(sv.cyl?.V, 0, 0, M.CAP), gas: M.GAS_NAME[sv.cyl?.gas] ? sv.cyl.gas : null},
            limewater: num(sv.limewater, 0, 0, 1),
            timer: {t: num(sv.timer?.t, 0, 0, 36000), running: false},
        };
        const f0 = sv.flask;
        st.flask = f0 && typeof f0 === "object" ? {
            V: num(f0.V, 0, 0, 50), hcl: num(f0.hcl, 0, 0, 1), solid: M.SOLID[f0.solid] ? f0.solid : null,
            n: num(f0.n, 0, 0, 1), n0: num(f0.n0, 0, 0, 1), mass: num(f0.mass, 0, 0, 10), made: num(f0.made, 0, 0, 1), fe: num(f0.fe, 0, 0, 1),
        } : M.freshFlask(st.acidC, st.acidV);
        let runs = Array.isArray(sv.runs) ? sv.runs.filter(r => r && M.SOLID[r.solid]).slice(-6).map(r => ({...r, points: Array.isArray(r.points) ? r.points.filter(p => Array.isArray(p) && p.length === 2).slice(-400) : []})) : [];
        let rows = Array.isArray(sv.rows) ? sv.rows.filter(Array.isArray).map(r => r.map(String)).slice(-40) : [];
        let cur = Number.isInteger(sv.cur) && runs[sv.cur] && !runs[sv.cur].logged ? sv.cur : -1;
        st.timer.running = cur >= 0;
        let doneFor = 0, sampleT = 0, fullNoted = false, hoseNoted = false, slotNext = num(sv.slotNext, runs.length % 6, 0, 5);
        let mlpsNow = 0, collectNoted = false;

        const lab = {
            st,
            mlps: () => mlpsNow,
            setT(T) { st.setT = T; tSlider.set(T); },
            stopperChanged(on) {
                scene.feel.stopper(on);
                ctx.announce(on ? "Tıxac taxıldı" : "Tıxac çıxarıldı");
                if (on) ctx.hint("");
                if (on && !st.hose && !hoseNoted) { hoseNoted = true; ctx.toast("Şlanqın ucu heç yerə qoşulmayıb — onu şprisə və ya silindrin altına aparın.", {kind: "warn"}); }
                syncTools(); ctx.changed();
            },
            hoseChanged(where) { scene.feel.hose(where); collChips.set(where || "none"); ctx.announce(where ? `Şlanq ${COLL_NAME[where]}ə qoşuldu` : "Şlanq ayrıldı"); ctx.changed(); },
            canAdd(id) {
                const f = st.flask;
                if (f.V <= 0) return "Kolbada turşu yoxdur — HCl şüşəsini kolbaya sürükləyin.";
                if (f.solid && f.solid !== id) return "Kolbada başqa maddə var — «Yeni sınaq» ilə kolbanı boşaldın.";
                if (cur < 0 && f.solid) return "Bu sınaq bitib — «Yeni sınaq» düyməsini basın.";
                return null;
            },
            addSolid(id) {
                const f = st.flask, s = M.SOLID[id];
                M.addSolid(f, id);
                if (cur < 0) {
                    const slot = slotNext; slotNext = (slotNext + 1) % 6;
                    runs = runs.filter(r => r.slot !== slot);
                    runs.push({slot, solid: id, mass: f.mass, c: st.acidC, Vacid: st.acidV, T: st.bathT, coll: st.hose, points: [[0, 0]], rate0: 0, total: 0, test: "", logged: false, dt: 0.5, Tsum: 0, tsum: 0});
                    cur = runs.length - 1;
                    chart.clear(`r${slot}`); chart.add(`r${slot}`, 0, 0);
                    st.timer.t = 0; st.timer.running = true; sampleT = 0; doneFor = 0; fullNoted = false;
                    renderLegend();
                } else runs[cur].mass = f.mass;
                ctx.hint(st.stopper ? "" : "Tez! Tıxacı kolbanın ağzına taxın — yoxsa qaz havaya çıxır.");
                if (!s.gas) ctx.toast("Mis xlorid turşusu ilə reaksiyaya girmir — aktivlik sırasında hidrogendən sonra gəlir.", {kind: "warn"});
                else ctx.announce(`${s.name} turşuya atıldı`);
                syncTools(); ctx.changed();
            },
            fillAcid() { st.flask = M.freshFlask(st.acidC, st.acidV); syncTools(); ctx.changed(); },
            gasTest(kind, c) {
                if (c.V < 3 || !c.gas) { ctx.toast("Bu toplayıcıda qaz azdır (< 3 mL) — əvvəlcə qaz toplayın.", {kind: "warn"}); return "none"; }
                let res = "none", note;
                if (kind === "flame") {
                    if (c.gas === "H2") { res = "pop"; note = "H₂ — pıqqıltı"; ctx.toast("Pıq! Hidrogen havada partlayışla yanır: 2H₂ + O₂ → 2H₂O.", {kind: "ok"}); }
                    else { res = "out"; note = "CO₂ — alov söndü"; ctx.toast("Alov söndü — CO₂ yanmanı saxlamır.", {kind: "ok"}); }
                } else if (kind === "glow") {
                    if (c.gas === "H2") { note = "O₂ deyil"; ctx.toast("Közərən çöp alovlanmadı — bu qaz oksigen deyil.", {kind: "ok"}); }
                    else { res = "out"; note = "CO₂ — közərmə söndü"; ctx.toast("Közərən çöp söndü — CO₂ yanmanı saxlamır.", {kind: "ok"}); }
                } else {
                    if (c.gas === "CO2") { res = "milky"; note = "CO₂ — əhəng suyu bulandı"; animateLime(); ctx.toast("Əhəng suyu bulandı: Ca(OH)₂ + CO₂ → CaCO₃↓ + H₂O.", {kind: "ok"}); }
                    else { note = "CO₂ deyil"; ctx.toast("Əhəng suyu şəffaf qaldı — qaz CO₂ deyil.", {kind: "ok"}); }
                }
                const run = runs.at(-1);
                if (note) ctx.complete?.("gas-test");
                if (run && note) { run.test = run.test && !run.test.includes(note) ? `${run.test}; ${note}` : note; if (run.logged) logRun(run, true); }
                ctx.changed();
                return res;
            },
            timerToggle() { scene.feel.click(); st.timer.running = !st.timer.running; ctx.changed(); },
            timerReset() { st.timer.t = 0; ctx.changed(); },
        };
        function animateLime() {
            const t0 = performance.now();
            const tick = () => { st.limewater = Math.min(1, (performance.now() - t0) / 1500); if (st.limewater < 1 && alive) requestAnimationFrame(tick); };
            tick();
        }

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "rate", label: "Qazın sürəti", unit: "mL/s", digits: 2, color: "#2563eb"},
            {id: "vol", label: "Toplanan qaz", unit: "mL", digits: 1, color: "#16a34a"},
            {id: "c", label: "[HCl] indi", unit: "mol/L", digits: 2, color: "#dc2626"},
            {id: "T", label: "Temperatur", unit: "°C", digits: 1, color: "#ea580c"},
            {id: "m", label: "Qalan bərk maddə", unit: "q", digits: 3},
            {id: "vt", label: "Nəzəri maks. həcm", unit: "mL", digits: 1},
            {id: "lim", label: "Limitləyici reagent", wide: true},
        ]);
        const setup = ctx.side.section("Qurğu", {note: "Turşunun qatılığı və həcmi yalnız maddə atılmamışdan əvvəl dəyişir."});
        const cSlider = setup.slider({label: "[HCl]", min: 0.5, max: 3, step: 0.1, value: st.acidC, unit: "mol/L", digits: 1,
            onInput: v => { st.acidC = v; if (!st.flask.solid && st.flask.V > 0) st.flask = M.freshFlask(st.acidC, st.acidV); }, onChange: () => ctx.changed()});
        const vSlider = setup.slider({label: "Turşunun həcmi", min: 5, max: 50, step: 5, value: st.acidV, unit: "mL", digits: 0,
            onInput: v => { st.acidV = v; if (!st.flask.solid && st.flask.V > 0) st.flask = M.freshFlask(st.acidC, st.acidV); }, onChange: () => ctx.changed()});
        const tSlider = setup.slider({label: "Su hamamının temperaturu", min: 10, max: 60, step: 1, value: st.setT, unit: "°C", digits: 0,
            onInput: v => { st.setT = v; }, onChange: () => ctx.changed()});

        const tools = ctx.side.section("Avadanlıq", {note: "Hər əl hərəkətinin klaviatura ilə alternativi."});
        let pick = "mg";
        tools.chips({label: "Bərk maddə", options: M.SOLIDS.map(s => ({value: s.id, label: s.name, color: s.color})), value: pick, onChange: v => { pick = v; }});
        const r1 = tools.row();
        r1.button({label: "Maddəni at + tıxacı tax", icon: "⤵", kind: "primary", onClick: () => {
            const why = lab.canAdd(pick);
            if (why) { ctx.toast(why, {kind: "warn"}); return; }
            scene.addSolidAuto(pick);
        }});
        const stopBtn = r1.button({label: "Tıxacı tax", icon: "◉", onClick: () => scene.seat(!st.stopper)});
        const collChips = tools.chips({label: "Qazı toplamaq", options: [{value: "syringe", label: "Şpris"}, {value: "cylinder", label: "Su üzərində silindr"}, {value: "none", label: "Ayrı"}],
            value: st.hose || "none", onChange: v => scene.connect(v === "none" ? null : v)});
        const r2 = tools.row();
        r2.button({label: "Yanan çöp", icon: "🔥", onClick: () => scene.testAuto("flame")});
        r2.button({label: "Közərən çöp", icon: "•", onClick: () => scene.testAuto("glow")});
        r2.button({label: "Əhəng suyu", icon: "⚗", onClick: () => scene.testAuto("lime")});
        const r3 = tools.row();
        const timerBtn = r3.button({label: "Saniyəölçən", icon: "⏱", onClick: () => lab.timerToggle()});
        r3.button({label: "Şprisi boşalt", icon: "⇤", onClick: () => {
            if (st.hose === "syringe" && st.stopper) { ctx.toast("Əvvəlcə şlanqı şprisdən ayırın.", {kind: "warn"}); return; }
            st.syr.V = 0; st.syr.gas = null; ctx.changed();
        }});
        tools.button({label: "Yeni sınaq (kolbanı boşalt, təzə turşu)", icon: "↻", onClick: () => newRun()});
        ctx.side.section("Necə işləyir").note(
            "Aktiv metallar (Mg, Zn, Fe) turşudan hidrogeni sıxışdırır, mis isə sıxışdırmır. Mərmər (CaCO₃) turşu ilə CO₂ verir. " +
            "Reaksiyanın sürəti hissəciklərin toqquşma tezliyindən asılıdır: turşu qatı olduqca, temperatur yüksək olduqca və " +
            "maddə xırda olduqca (toz > qranul) qaz daha tez ayrılır. Ümumi həcm isə yalnız götürülən maddələrin miqdarından " +
            "asılıdır (24 L/mol). Kolba tıxaclanmasa, qaz havaya çıxır və ölçülmür.");

        const chart = ctx.bottom.chart({title: "Toplanan qazın həcmi zamandan asılı olaraq V(t)", x: {label: "t, s", min: 0}, y: {label: "V, mL", min: 0},
            series: RUN_COLORS.map((c, i) => ({id: `r${i}`, label: `Sınaq ${i + 1}`, color: c}))});
        const legend = document.createElement("div");
        legend.className = "lab-legend";
        chart.el.append(legend);
        const table = ctx.bottom.table({columns: ["#", "Maddə", "m, q", "[HCl], M", "V(HCl), mL", "T, °C", "Toplayıcı", "v₀, mL/s", "V, mL", "Test"], max: 40});
        table.load(rows);
        runs.forEach(r => chart.set(`r${r.slot}`, r.points));
        renderLegend();
        checkTasks();

        function renderLegend() {
            legend.replaceChildren(...runs.map(r => {
                const s = document.createElement("span"), d = document.createElement("i");
                d.style.background = RUN_COLORS[r.slot];
                s.append(d, document.createTextNode(`${M.SOLID[r.solid].name}, ${fmt(r.c, 1)} M, ${fmt(r.T, 0)} °C`));
                return s;
            }));
        }
        // Tapşırıqlar bitmiş (jurnala yazılmış) sınaqlardan yoxlanır.
        function checkTasks() {
            const done = runs.filter(r => r.logged && r.total > 0 && M.SOLID[r.solid]?.gas);
            if (!done.length) return;
            ctx.complete?.("full-run");
            const by = {};
            for (const r of done) (by[r.solid] ||= []).push(r);
            const groups = Object.values(by);
            const conc = groups.some(g => new Set(g.map(r => Math.round(r.c * 10))).size >= 2);
            const temp = groups.some(g => Math.max(...g.map(r => r.T)) - Math.min(...g.map(r => r.T)) >= 15);
            if (conc) ctx.complete?.("concentration");
            if (temp) ctx.complete?.("temperature");
            if (done.length >= 4 && conc && temp) ctx.complete?.("conclude");
        }
        function runV() { return st.syr.V + st.cyl.V; }
        function logRun(run, update) {
            const s = M.SOLID[run.solid];
            const row = [String(rows.length + 1), s.name, fmt(run.mass, 2), fmt(run.c, 1), fmt(run.Vacid, 0), fmt(run.T, 0),
                run.coll ? COLL_NAME[run.coll] : "—", fmt(run.rate0, 2), fmt(run.total, 1), run.test || "—"];
            if (update && run.row != null && rows[run.row]) { row[0] = rows[run.row][0]; rows[run.row] = row; }
            else { run.row = rows.length; rows.push(row); if (rows.length > 40) { rows.shift(); runs.forEach(r => { r.row = r.row != null ? r.row - 1 : r.row; }); } }
            run.logged = true;
            table.load(rows);
        }
        function finishRun(quiet) {
            if (cur < 0) return;
            const run = runs[cur];
            run.total = runV();
            run.rate0 = M.initialRate(run.points);
            st.timer.running = false;
            logRun(run);
            cur = -1;
            checkTasks();
            renderLegend();
            if (!quiet) ctx.toast(`Reaksiya bitdi: ${fmt(run.total, 1)} mL qaz, başlanğıc sürət ${fmt(run.rate0, 2)} mL/s.`, {kind: "ok"});
            syncTools(); ctx.changed();
        }
        function newRun() {
            if (cur >= 0) finishRun(true);
            st.flask = M.freshFlask(st.acidC, st.acidV);
            st.flask.V = 0; st.flask.hcl = 0;
            st.syr = {V: 0, gas: null}; st.cyl = {V: 0, gas: null}; st.limewater = 0;
            st.timer = {t: 0, running: false};
            scene.refillAuto();
            syncTools(); ctx.changed();
        }
        function syncTools() {
            const locked = !!st.flask.solid;
            cSlider.disable(locked); vSlider.disable(locked);
            stopBtn.setLabel(st.stopper ? "Tıxacı çıxar" : "Tıxacı tax");
        }

        const scene = buildScene(ctx, lab);
        let alive = true;
        syncTools();

        // ── simulyasiya ───────────────────────────────────────────────────
        ctx.stage.on("update", dt => {
            if (!dt) return;
            st.bathT += (st.setT - st.bathT) * (1 - Math.exp(-dt / 6));
            const f = st.flask, s = M.SOLID[f.solid];
            const mol = M.step(f, st.bathT, dt);
            mlpsNow = s?.gas ? (M.rate(f, st.bathT) * M.VM) : 0;
            if (mol > 0 && st.stopper && st.hose) {
                const c = st.hose === "syringe" ? st.syr : st.cyl;
                let dV = mol * M.VM * (s.gas === "CO2" && st.hose === "cylinder" ? 0.97 : 1);
                const room = M.CAP - c.V;
                if (dV > room) { dV = room; if (!fullNoted) { fullNoted = true; ctx.toast(`${st.hose === "syringe" ? "Şpris" : "Silindr"} doldu (100 mL) — artıq qaz çölə çıxır.`, {kind: "warn"}); } }
                c.V += dV; if (dV > 0) c.gas = s.gas;
                if (!collectNoted && runV() >= 10) { collectNoted = true; ctx.complete?.("collect"); }
            }
            if (st.timer.running) st.timer.t += dt;
            if (cur >= 0) {
                const run = runs[cur];
                if (!M.done(f)) { run.Tsum = (run.Tsum || 0) + st.bathT * dt; run.tsum = (run.tsum || 0) + dt; run.T = run.Tsum / run.tsum; }
                if (st.timer.running) {
                    sampleT += dt;
                    if (sampleT >= run.dt) {
                        sampleT = 0;
                        run.points.push([+st.timer.t.toFixed(2), +runV().toFixed(2)]);
                        if (run.points.length > 400) { run.points = run.points.filter((_, i) => i % 2 === 0); run.dt *= 2; }
                        chart.set(`r${run.slot}`, run.points);
                    }
                }
                const tail = mlpsNow < 0.004 && f.made * M.VM >= 0.97 * M.theoreticalV(f);
                if (s?.gas && (M.done(f) || tail)) { doneFor += dt; if (doneFor > 1.5) finishRun(false); }
            }
        });
        ctx.stage.on("overlay", () => {
            const f = st.flask, s = M.SOLID[f.solid];
            read.set("rate", mlpsNow);
            read.set("vol", runV());
            read.set("c", M.acidConc(f));
            read.set("T", st.bathT);
            read.set("m", s ? f.n * s.M : 0);
            read.set("vt", s ? M.theoreticalV(f) : 0);
            read.set("lim", s ? (s.gas ? M.limiting(f) : "reaksiya yoxdur") : "—");
            timerBtn.setLabel(st.timer.running ? "Saniyəölçəni dayandır" : "Saniyəölçəni başlat");
        });

        if (!ctx.saved) ctx.hint("Rəfdən Mg lentini kolbaya sürükləyin, sonra tıxacı tez kolbanın ağzına taxın.");
        return {
            save: () => ({
                acidC: st.acidC, acidV: st.acidV, setT: st.setT, bathT: +st.bathT.toFixed(2), flask: st.flask, stopper: st.stopper, hose: st.hose,
                syr: st.syr, cyl: st.cyl, limewater: st.limewater, timer: {t: +st.timer.t.toFixed(2)},
                runs, rows, cur, slotNext,
            }),
            reset() {
                Object.assign(st, {acidC: 1, acidV: 25, setT: 20, bathT: 20, stopper: false, hose: "syringe",
                    syr: {V: 0, gas: null}, cyl: {V: 0, gas: null}, limewater: 0, timer: {t: 0, running: false}});
                st.flask = M.freshFlask(1, 25);
                runs = []; rows = []; cur = -1; slotNext = 0;
                cSlider.set(1); vSlider.set(25); tSlider.set(20); collChips.set("syringe");
                chart.clear(); table.clear(); renderLegend();
                scene.reset(); syncTools();
            },
            destroy() { alive = false; scene.feel.destroy(); },
        };
    },
};
