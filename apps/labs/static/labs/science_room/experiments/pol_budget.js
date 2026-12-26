// Dövlət və bələdiyyə idarəetməsi · Bələdiyyə büdcəsi. Uydurma Çinarlı şəhərinin 8 illik müddəti: vergi dərəcələrini və
// beş xidmətin xərcini seçin, ili bağlayın. Şəhər küçəsi qərarlara canlı cavab verir; sel ili ehtiyat fondunu sınayır.
import * as M from "./pol_budget_model.js";
import {createScene} from "./pol_budget_scene.js";

const SEED = 31;
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const ORD = ["", "ci", "ci", "cü", "cü", "ci", "cı", "ci", "ci", "cu"];
const sign = (v, fmt, d = 1) => `${v < -0.005 ? "−" : v > 0.005 ? "+" : ""}${fmt(Math.abs(v), d)}`;

export default {
    id: "pol_budget",
    title: "Bələdiyyə büdcəsi",
    goal: "Çinarlı şəhərinin büdcəsini 8 il idarə edin: vergiləri və xidmətlərin xərcini elə seçin ki, büdcə tarazlı, sakinlər razı, borc nəzarətdə olsun və sel şəhəri hazırlıqsız yaxalamasın.",
    width: 1200, height: 720,
    tasks: [
        {id: "balanced", text: "Kəsirsiz il bağlayın: gəlir xərcdən az olmasın və heç bir xidmətin səviyyəsi 60 %-dən aşağı düşməsin"},
        {id: "groups", text: `Bir ili kəsirsiz elə bağlayın ki, dörd sakin qrupunun hamısının məmnuniyyəti ən azı ${M.GOAL.group} olsun`},
        {id: "laffer", text: "Biznes rüsumunu ən azı 3 fərqli dərəcədə sınayın və ən çox rüsum gəliri verən dərəcədə (±0,5 bənd) il bağlayın"},
        {id: "flood", text: "Sel ilinə qədər ehtiyat fondu yığın və zərəri borc götürmədən, tam fonddan ödəyin"},
        {id: "debt", text: `Borcu ${M.DEBT0}-dan ${M.GOAL.debt} mln ₼-a endirin; həmin il heç bir qrupun məmnuniyyəti ${M.GOAL.calm}-dən aşağı olmasın`},
        {id: "term", text: `8 illik müddəti bitirin: borc başlanğıcdan çox olmasın, orta məmnuniyyət ən azı ${M.GOAL.avg}, sonda bütün xidmətlər ən azı 80 % olsun`},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = {seed: SEED, runs: 0, plan: M.defaultPlan(), plans: []};
        if (saved) {
            st.runs = Math.round(num(saved.runs, 0, 1e5, 0)); st.seed = SEED + st.runs; st.plan = M.cleanPlan(saved.plan);
            st.plans = (Array.isArray(saved.plans) ? saved.plans : []).slice(0, M.YEARS).map(M.cleanPlan);
        }
        let city = M.replay(st.seed, st.plans), pv = M.preview(city, st.plan);
        const vis = {q: {...pv.q}, sat: {...pv.sat}, biz: 1, water: 0, rain: 0, note: "", noteKind: "", noteT: 0};
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        const done = () => city.year >= M.YEARS;

        function note(text, kind = "", secs = 4) { vis.note = text; vis.noteKind = kind; vis.noteT = secs; }
        function check(row) {
            if (M.balanced(row)) ctx.complete?.("balanced");
            if (M.allHappy(row)) ctx.complete?.("groups");
            if (M.lafferFound(city.history)) ctx.complete?.("laffer");
            if (M.floodCovered(row)) ctx.complete?.("flood");
            if (M.debtCut(row)) ctx.complete?.("debt");
            if (M.termWon(city)) ctx.complete?.("term");
        }
        function closeYear() {
            if (done()) { ctx.toast("Müddət bitib. «Yeni müddət» basın.", {}); return; }
            ctx.hint("");
            const row = M.closeYear(city, st.plan); st.plans.push(M.cleanPlan(st.plan));
            const ok = row.balance >= -0.005;
            parts.emit({x: 595, y: 300, count: 26, speed: 190, spread: 2.4, life: 1.3, size: 5, gravity: 420, color: ok ? "#f6cf5b" : "#e2674f", kind: "dot", floor: 600});
            ctx.sound?.play(ok ? "clink" : "thud", {volume: 0.5});
            if (row.flood) flood(row);
            else note(`${row.year}-${ORD[row.year]} il bağlandı: saldo ${sign(row.balance, fmt)} mln ₼, borc ${fmt(row.debt, 1)}`, ok ? "" : "warn");
            check(row); addRow(row);
            if (done()) {
                const won = M.termWon(city); ctx.sound?.play(won ? "ding" : "pop");
                ctx.toast(won ? `Müddət uğurla bitdi: borc ${fmt(city.debt, 1)} mln ₼, orta məmnuniyyət ${fmt(M.termMood(city), 0)}.` : `Müddət bitdi: borc ${fmt(city.debt, 1)} mln ₼, orta məmnuniyyət ${fmt(M.termMood(city), 0)}. «Yeni müddət» ilə yenidən cəhd edin.`, {kind: won ? "ok" : ""});
            }
            sync(); ctx.changed(); ctx.announce(`${row.year}-${ORD[row.year]} il: saldo ${sign(row.balance, fmt)}, borc ${fmt(row.debt, 1)} milyon manat`);
        }
        function flood(row) {
            const f = row.flood; vis.rain = 1; ctx.sound?.play("pour", {volume: 0.7}); stage.shake(5, 0.5);
            stage.tween(vis, {water: 0.55}, 1.4).then(() => stage.tween(vis, {water: 0}, f.covered ? 1.6 : 3.2)).then(() => { vis.rain = 0; });
            note(f.covered ? `Sel! Zərər ${fmt(f.damage, 1)} mln ₼ — tam ehtiyat fondundan ödənildi.` : `Sel! Zərər ${fmt(f.damage, 1)} mln ₼ — fond çatmadı, ${fmt(f.loan, 1)} mln ₼ borc götürüldü, yollar və park dağıldı.`, f.covered ? "" : "warn", 7);
            if (f.covered) ctx.sound?.play("ding"); else ctx.sound?.play("error", {volume: 0.6});
        }
        function newTerm() {
            st.runs++; st.seed = SEED + st.runs; st.plans = []; st.plan = M.defaultPlan(); city = M.createCity(st.seed);
            vis.water = 0; vis.rain = 0; parts.clear(); table.clear(); setSliders(); sync(); ctx.changed();
            ctx.toast("Yeni müddət: şəhər əvvəlki vəziyyətindədir, selin ili isə dəyişə bilər.", {});
        }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", dt => {
            const k = Math.min(1, dt * 3);
            for (const a of M.AREAS) vis.q[a.id] += (pv.q[a.id] - vis.q[a.id]) * k;
            for (const g of M.GROUPS) vis.sat[g.id] += (pv.sat[g.id] - vis.sat[g.id]) * k;
            vis.biz += (M.bizBase(pv.plan.t2, city.q.roads) / M.BIZ_BASE - vis.biz) * k;
            V.cars(dt, vis.q.roads);
            if (vis.noteT > 0) { vis.noteT -= dt; if (vis.noteT <= 0) vis.note = ""; }
            if (vis.rain > 0 && dt > 0) parts.emit({x: 600, y: -10, jitter: 620, count: 5, vx: -60, vy: 620, speed: 0, life: 1.1, size: 3, color: "rgba(190,220,255,.8)", kind: "drop", floor: 600});
            if (vis.q.parks > 0.75 && dt > 0 && Math.sin(stage.time * 40) > 0.6) parts.emit({x: 1150, y: 392, count: 1, speed: 40, spread: 1.2, life: 0.7, size: 2, gravity: 260, color: "rgba(210,240,255,.9)"});
        });
        stage.on("background", g => {
            const warn = !done() && city.year + 1 === city.flood ? "Hidroloqlar: bu il sel gözlənilir!" : !done() && city.year + 2 === city.flood ? "Hidroloqlar: gələn il sel riski yüksəkdir" : "";
            V.draw(g, {q: vis.q, sat: vis.sat, biz: vis.biz, water: vis.water, rain: vis.rain, p: pv, debt: city.debt, reserve: city.reserve, year: city.year, years: M.YEARS, note: vis.note || warn, noteKind: vis.note ? vis.noteKind : "warn"}, stage.time);
        });

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "rev", label: "Gəlir", unit: "mln ₼", digits: 1, color: "#4fae7a"}, {id: "exp", label: "Xərc", unit: "mln ₼", digits: 1, color: "#d9605a"},
            {id: "bal", label: "Saldo", color: "#1f4f7a"}, {id: "debt", label: "Borc", unit: "mln ₼", digits: 1, color: "#b5523c"},
            {id: "res", label: "Ehtiyat fondu", unit: "mln ₼", digits: 1, color: "#4f8fd6"}, {id: "biz", label: "Rüsum gəliri", unit: "mln ₼", digits: 1, color: "#e0a23a"},
            ...M.GROUPS.map(g => ({id: g.id, label: g.name, digits: 0, color: g.color})),
            {id: "low", label: "Ən zəif xidmət", wide: true, color: "#8d7bc9"},
        ]);
        const run = ctx.side.section("İl"), rr = run.row();
        const closeB = rr.button({label: "İli bağla", kind: "primary", onClick: closeYear}), newB = rr.button({label: "Yeni müddət", onClick: newTerm});
        const yearN = run.note("");
        const set = (fn, soft) => v => { fn(v); st.plan = M.cleanPlan(st.plan); if (!soft) ctx.changed(); else { ctx.hint(""); sync(); } };
        const inc = ctx.side.section("Gəlirlər");
        const sl = {
            t1: inc.slider({label: "Əmlak vergisi", min: M.LIMITS.t1[0], max: M.LIMITS.t1[1], step: M.LIMITS.t1[2], value: st.plan.t1, unit: "%", digits: 1, onInput: set(v => { st.plan.t1 = v; }, true), onChange: set(() => {})}),
            t2: inc.slider({label: "Biznes rüsumu", min: M.LIMITS.t2[0], max: M.LIMITS.t2[1], step: M.LIMITS.t2[2], value: st.plan.t2, unit: "%", digits: 1, onInput: set(v => { st.plan.t2 = v; }, true), onChange: set(() => {})}),
        };
        inc.note(`Dövlət transferti sabitdir: ${M.TRANSFER} mln ₼.`);
        const out = ctx.side.section("Xərclər, mln ₼");
        for (const a of M.AREAS) sl[a.id] = out.slider({label: `${a.name} (ehtiyac ${a.need})`, min: 0, max: M.LIMITS.spend[1], step: 1, value: st.plan.spend[a.id], digits: 0, onInput: set(v => { st.plan.spend[a.id] = v; }, true), onChange: set(() => {})});
        sl.save = out.slider({label: "Ehtiyat fonduna", min: 0, max: M.LIMITS.save[1], step: 1, value: st.plan.save, digits: 0, onInput: set(v => { st.plan.save = v; }, true), onChange: set(() => {})});
        out.legend([...M.AREAS.map(a => ({label: a.short, color: a.color})), {label: "Fond", color: "#cfd8e3"}, {label: "Borc faizi", color: "#7a3f3a"}]);
        ctx.side.section("Necə işləyir").note(`Əmlak vergisinin bazası ${M.PROP_BASE} mln ₼-dır. Biznes rüsumu artdıqca firmalar köçür və baza kiçilir, ona görə rüsum gəlirinin zirvəsi var (Laffer əyrisi); yaxşı yollar bazanı böyüdür. Xidmətin səviyyəsi maliyyəyə bir neçə ilə çatır, ehtiyacdan artıq pul fayda vermir. Kəsir borca yazılır, borcun illik faizi ${fmt(100 * M.RATE, 0)} %-dir; artıq qalan pul borcu azaldır. Sel ilində zərər əvvəl ehtiyat fondundan ödənir. Bütün rəqəmlər şərtidir.`);

        const c1 = ctx.bottom.chart({title: "Borc və ehtiyat fondu", x: {label: "il", min: 0, max: M.YEARS}, y: {label: "mln ₼", min: 0}, series: [{id: "d", color: "#b5523c"}, {id: "r", color: "#4f8fd6"}]});
        const c2 = ctx.bottom.chart({title: "Qrupların məmnuniyyəti", x: {label: "il", min: 0, max: M.YEARS}, y: {label: "bal", min: 0, max: 100}, series: M.GROUPS.map(g => ({id: g.id, color: g.color}))});
        const table = ctx.bottom.table({columns: ["İl", "Əmlak, %", "Rüsum, %", "Gəlir", "Xərc", "Saldo", "Borc", "Fond", "Ən narazı qrup", "Hadisə"], empty: "Hələ il bağlanmayıb: sürüşdürücülərlə büdcəni qurub «İli bağla» basın."});
        function addRow(r) {
            const worst = M.GROUPS.reduce((a, g) => (r.sat[g.id] < r.sat[a.id] ? g : a), M.GROUPS[0]);
            table.add([String(r.year), fmt(r.plan.t1, 1), fmt(r.plan.t2, 1), fmt(r.revenue, 1), fmt(r.spending, 1), sign(r.balance, fmt), fmt(r.debt, 1), fmt(r.reserve, 1), `${worst.name} ${fmt(r.sat[worst.id], 0)}`, r.flood ? (r.flood.covered ? "Sel: fonddan ödənildi" : `Sel: ${fmt(r.flood.loan, 1)} borc`) : "—"]);
        }
        function setSliders() { sl.t1.set(st.plan.t1); sl.t2.set(st.plan.t2); sl.save.set(st.plan.save); for (const a of M.AREAS) sl[a.id].set(st.plan.spend[a.id]); }
        function sync() {
            pv = M.preview(city, st.plan);
            read.set("rev", pv.revenue); read.set("exp", pv.spending); read.set("bal", `${sign(pv.balance, fmt)} mln ₼`); read.set("debt", city.debt); read.set("res", city.reserve); read.set("biz", pv.biz);
            for (const g of M.GROUPS) read.set(g.id, pv.sat[g.id]);
            const low = M.AREAS.reduce((a, b) => (pv.q[b.id] < pv.q[a.id] ? b : a), M.AREAS[0]); read.set("low", `${low.short}: ${fmt(100 * pv.q[low.id], 0)} %`);
            closeB.disable(done()); for (const s of Object.values(sl)) s.disable(done());
            yearN.set(done() ? "Müddət bitdi. Nəticə cədvəldədir." : `${city.year + 1}-${ORD[city.year + 1]} ilin büdcəsi hazırlanır (cəmi ${M.YEARS} il). Göstəricilər bu ilin sonu üçün proqnozdur.`);
            c1.set("d", [[0, M.DEBT0], ...city.history.map(r => [r.year, r.debt])]); c1.set("r", [[0, 0], ...city.history.map(r => [r.year, r.reserve])]);
            for (const g of M.GROUPS) c2.set(g.id, city.history.map(r => [r.year, r.sat[g.id]]));
        }
        for (const r of city.history) addRow(r);
        sync(); void newB;
        if (!saved) ctx.hint("Büdcə kəsirlidir. Vergiləri və xərcləri dəyişin, sonra «İli bağla» basın.");
        return {
            save: () => ({runs: st.runs, plan: st.plan, plans: st.plans}),
            reset() { st.runs = 0; st.seed = SEED; st.plans = []; st.plan = M.defaultPlan(); city = M.createCity(st.seed); vis.water = 0; vis.rain = 0; vis.note = ""; parts.clear(); table.clear(); setSliders(); sync(); },
            destroy() { parts.clear(); },
        };
    },
};
