// Kimya · Titrləmə (turşu–əsas). Pipetka ilə naməlum analiti (HCl, CH₃COOH, NH₃, NaOH) kolbaya köçürün,
// titrant şüşəsini (NaOH/HCl, seçilmiş qatılıq) büretin qıfına aparıb doldurun, indikator damızdırın,
// kolbanı büretin altına qoyun, kranı fırladaraq açın (axın ∝ açılma; klik = 1 damcı), kolbanı çalxalayın,
// pH-metr zondunu salın, menisk lupasından oxuyun. Jurnal: V–pH, canlı əyri, ΔpH/ΔV, ekvivalent nöqtə, C(analit).
// Model (titration_chem.js): yük balansından [H⁺] (Kw, Ka(CH₃COOH), Ka(NH₄⁺), seyrəlmə), lokal/əsas qarışma
// kinetikası, indikatorun f = 1/(1+10^(pKin−pH)) payı ilə rəngi; V_e = max|ΔpH/ΔV|, C = C(titrant)·V_e / V(analit).
import * as C from "./titration_chem.js";
import {buildScene} from "./titration_scene.js";

const HINTS = {
    titrant: "Şüşəni büretin yuxarısındakı qıfa aparın — əyilib tökəcək. Saxladıqca dolur.",
    dropper: "Damcıladıcını kolbanın ağzına aparın — saxladıqca damcılayır.",
    pipette: "Pipetkanı analit şüşəsinə salın (dolur), sonra kolbanın ağzına aparın — boşalır.",
    wash: "Yuyucu şüşəni kolbanın ağzına yönəldin — distillə su əlavə olunur (V_e dəyişmir).",
    probe: "Zondu kolbanın içinə salıb buraxın.",
    flask: "Yerində yelləyin — çalxalanır; uzağa çəksəniz daşınır (büretin altı / masa / tullantı).",
    cock: "Kranı saat əqrəbinin əksinə fırladın — nə qədər çox açsanız, o qədər sürətli axır.",
};

export default {
    id: "titration",
    title: "Titrləmə",
    goal: "Naməlum turşu və ya əsası büretdən titrləyin: indikatorun rəng dəyişməsini tutun, pH əyrisini qurun, ekvivalent nöqtədən qatılığı hesablayın.",
    tasks: [
        {id: "pipette", text: "Pipetka ilə analit məhlulunu kolbaya köçürün"},
        {id: "burette", text: "Büreti titrantla doldurun (ən azı 20 mL)"},
        {id: "indicator", text: "Kolbaya indikator damızdırın"},
        {id: "endpoint", text: "İndikatorun rəng dəyişməsini (son nöqtəni) ekvivalent nöqtədən ±0,5 mL dəqiqliklə tutun"},
        {id: "curve", text: "pH-metrlə ən azı 10 nöqtəlik tam əyri yazın və analitin qatılığını ±3 % dəqiqliklə tapın"},
        {id: "pka", text: "Zəif turşu və ya əsası titrləyin və yarımekvivalent nöqtədə pH = pKa olduğunu göstərin (±0,15)"},
    ],
    mount(ctx) {
        const {kit} = ctx, fmt = kit.fmt, fx = kit.fx;
        const saved = ctx.saved || {};
        const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
        const validUnknown = u => u && C.ANALYTES.every(a => num(u[a.id]) >= 0.01 && num(u[a.id]) <= 1);
        const st = {
            unknown: validUnknown(saved.unknown) ? {...saved.unknown} : C.randomUnknowns(),
            flask: C.normFlask(saved.flask), fresh: C.emptyFresh(),
            bur: {id: C.TITRANT[saved.bur?.id] ? saved.bur.id : null, C: C.CONCS.includes(saved.bur?.C) ? saved.bur.C : 0.1, r: fx.clamp(num(saved.bur?.r, 50), 0, 50)},
            open: 0, conc: C.CONCS.includes(saved.conc) ? saved.conc : 0.1,
            pipVol: C.PIPETTES.includes(saved.pipVol) ? saved.pipVol : 25,
            pip: {id: C.ANALYTE[saved.pip?.id] ? saved.pip.id : null, mL: Math.max(0, num(saved.pip?.mL))},
            probeIn: !!saved.probeIn, stir: !!saved.stir, spot: saved.spot === "stir" ? "stir" : "prep",
            delivered: Math.max(0, num(saved.delivered)), spilled: Math.max(0, num(saved.spilled)), waste: Math.max(0, num(saved.waste)),
            autoLog: saved.autoLog !== false, theory: !!saved.theory, swirl: 0, meter: null, pHb: null,
            end: saved.end && Number.isFinite(saved.end.V) ? {V: saved.end.V, ok: !!saved.end.ok} : null,
            pH0: Number.isFinite(saved.pH0) ? saved.pH0 : null,
        };
        if (!st.bur.id) st.bur.r = 50;
        if (!st.pip.id) st.pip.mL = 0;
        st.pip.mL = Math.min(st.pip.mL, st.pipVol);
        const pts = a => (Array.isArray(a) ? a.filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).slice(-600) : []);
        const live = pts(saved.live), rec = pts(saved.rec);
        const kb = {analyte: st.flask.analyte || "hcl", titrant: st.bur.id || "naoh", ind: "phph"};
        let eq = null, eqToast = !!saved.eqShown, lastLive = live.at(-1) || null, lastRec = rec.at(-1) || null, liveT = 0, jitter = 0, jT = 0, theoryKey = "", theoryPts = [];
        const once = {};
        let guideT = 0, lastGuide = null;
        const done = id => ctx.complete?.(id);

        const lab = {
            st,
            pH: () => st.pHb,
            meterText: () => (scene.immersed() && st.meter != null ? fmt(fx.clamp(st.meter + jitter, 0, 14), 2) : st.probeIn ? "--,--" : "  ----"),
            boardData: () => ({Vmax: xMax(), inds: Object.keys(st.flask.ind), theory: st.theory ? theoryPts : [], live, rec, eq,
                now: scene.immersed() && st.meter != null ? [st.delivered, st.meter] : null,
                empty: !st.probeIn ? "pH-metr zondunu kolbaya salın" : scene.immersed() ? "Titrantı əlavə edin" : "Zond mayeyə batmayıb"}),
            hint(kind) { lastGuide = kind ? null : guide(); ctx.hint(kind ? HINTS[kind] || "" : lastGuide); },
            toast: (t, o) => ctx.toast(t, o),
            done(id) { if (id === "move" && !once.move) { once.move = true; ctx.hint(guide()); } },
            setStir(v) { st.stir = v; stirToggle.set(v); ctx.changed(); },
            setOpen(v) { st.open = v; cockSlider.set(Math.round(v * 100)); },
            pickAnalyte(id) { kb.analyte = id; anChips.set(id); },
            probeChanged() { st.meter = null; probeBtn.setLabel(st.probeIn ? "Zondu çıxar" : "Zondu kolbaya sal"); ctx.changed(); },
            canFill(id) {
                const b = st.bur;
                if (b.id && (b.id !== id || b.C !== st.conc) && b.r < 50 - 1e-6) { warn("mixbur", "Büretdə başqa məhlul var — əvvəlcə büreti boşaldın."); return false; }
                return !b.id || b.r > 1e-6;
            },
            fill(id, dv) {
                const b = st.bur;
                if (!b.id || b.r >= 50 - 1e-6) { b.id = id; b.C = st.conc; b.r = 50; kb.titrant = id; titChips.set(id); }
                b.r = Math.max(0, b.r - dv);
                if (b.r <= 30) done("burette");
                if (b.r <= 0) { ctx.toast(`Büret ${C.TITRANT[id].formula} ${fmt(b.C, 3)} M ilə 0,00 mL-ə qədər dolduruldu.`, {kind: "ok"}); ctx.changed(); return true; }
                return false;
            },
            addIndicator(id) {
                st.flask.ind[id] = Math.min(40, (st.flask.ind[id] || 0) + 1);
                if (st.flask.V > 0) done("indicator");
                else warn("indempty", "Kolba hələ boşdur — indikator analitə əlavə olunmalıdır.");
                ctx.changed();
            },
            deliver(v) {
                if (!st.bur.id) return;
                if (st.delivered < 1e-9 && st.pH0 == null) st.pH0 = st.pHb;
                C.addTitrant(st.fresh, st.bur.id, v, st.bur.C);
                st.delivered += v;
                if (!st.flask.analyte) warn("noan", "Kolbada analit yoxdur — titrant boş kolbaya axır.");
                if (C.ANALYTE[st.flask.analyte]?.kind === C.TITRANT[st.bur.id].kind) warn("same", "Diqqət: turşunu əsasla (NaOH), əsası turşu ilə (HCl) titrləyin.");
            },
            spill(v) { st.spilled += v; warn("spill", "Titrant kolbaya düşmür — kolbanı büretin altına qoyun!"); },
            burChanged() {},
            pipFill(id, dt) {
                const p = st.pip;
                if (p.id && p.id !== id && p.mL > 0) { p.mL = 0; ctx.toast("Pipetka distillə su ilə yaxalandı (başqa analit idi).", {kind: "ok"}); }
                p.id = id; lab.pickAnalyte(id);
                p.mL = Math.min(st.pipVol, p.mL + st.pipVol * dt / 1.4);
                return p.mL >= st.pipVol - 1e-9;
            },
            pipDrain(dt) {
                const p = st.pip, f = st.flask;
                if (!p.id || p.mL <= 1e-9) return true;
                if (f.analyte && f.analyte !== p.id) { warn("mixan", "Kolbada başqa analit var — əvvəlcə kolbanı tullantıya boşaldın."); return true; }
                if (f.V + 1 > C.FLASK_CAP - 5) { warn("full", "Kolba doludur."); return true; }
                const dv = Math.min(p.mL, st.pipVol * dt / 2.2);
                C.addAnalyte(f, p.id, dv, st.unknown[p.id]);
                p.mL -= dv;
                if (p.mL <= 1e-9) {
                    ctx.toast(`Kolbaya ${fmt(st.pipVol, 2)} mL ${C.ANALYTE[p.id].formula} köçürüldü (cəmi ${fmt(f.aV, 2)} mL).`, {kind: "ok"});
                    p.id = null; p.mL = 0; done("pipette"); ctx.hint(guide()); ctx.changed();
                    if (!scene.covers()) warn("cover", "Məsləhət: pH-metrin elektrodunu örtmək üçün yuyucu şüşədən bir az distillə su əlavə edin — analitin miqdarı (və V_e) dəyişmir.");
                    return true;
                }
                return false;
            },
            addWater(v) {
                if (st.flask.V + st.fresh.V + v > C.FLASK_CAP - 5) { warn("full", "Kolba doludur."); return; }
                st.flask.V += v; st.flask.water += v;
                warn("water", "Distillə su: məhlul seyrəlir, pH bir az dəyişir, amma analitin miqdarı (və V_e) dəyişmir.");
            },
            emptyFlask() {
                const V = st.flask.V + st.fresh.V;
                st.waste += V;
                Object.assign(st.flask, C.emptyFlask()); Object.assign(st.fresh, C.emptyFresh());
                newRun();
                ctx.toast(V > 0 ? `Kolba tullantıya boşaldıldı (${fmt(V, 1)} mL) və yuyuldu.` : "Kolba yuyuldu.", {kind: "ok"});
                ctx.changed();
            },
        };
        function warn(key, text) { if (!once[key]) { once[key] = true; ctx.toast(text, {kind: "warn"}); } }
        function xMax() { return st.delivered > 48 || rec.some(p => p[0] > 48) ? 100 : 50; }
        function guide() {
            const f = st.flask;
            if (!f.analyte) return "Pipetkanı analit şüşəsinə salın, sonra kolbaya köçürün.";
            if (!st.bur.id || st.bur.r > 49.9) return "Titrant şüşəsini (NaOH/HCl) büretin qıfına aparın.";
            if (!Object.keys(f.ind).length) return "Rəfdən indikatorun damcıladıcısını kolbanın ağzına aparın.";
            if (st.spot !== "stir") return "Kolbanı tutub büretin altına (qarışdırıcının üstünə) aparın.";
            if (!st.delivered) return "Büretin kranını fırladın və ya kranı klikləyin (1 damcı).";
            return "";
        }

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "bur", label: "Büret oxunuşu", unit: "mL", digits: 2, color: "#2563eb"},
            {id: "add", label: "Əlavə olunub", unit: "mL", digits: 2, color: "#7c3aed"},
            {id: "ph", label: "pH-metr", color: "#059669"},
            {id: "flow", label: "Kran / axın"},
            {id: "col", label: "Kolbanın rəngi", wide: true, color: "#db2777"},
            {id: "eq", label: "Ekvivalent nöqtə (max ΔpH/ΔV)", wide: true, color: "#dc2626"},
            {id: "conc", label: "C(analit) = C(titr.)·V_e / V(analit)", wide: true, color: "#0f766e"},
            {id: "pka", label: "pH yarımekvivalent nöqtədə", wide: true},
        ]);
        const tools = ctx.side.section("Avadanlıq", {note: "Hər əl hərəkətinin klaviatura alternativi."});
        const anChips = tools.chips({label: "Analit (naməlum qatılıq)", options: C.ANALYTES.map(a => ({value: a.id, label: a.formula})), value: kb.analyte, onChange: v => { kb.analyte = v; }});
        const pipChips = tools.chips({label: "Həcm pipetkası", options: C.PIPETTES.map(v => ({value: v, label: `${v} mL`})), value: st.pipVol, onChange: v => {
            if (st.pip.mL > 0) { st.pip.mL = 0; st.pip.id = null; }
            st.pipVol = v; ctx.changed();
        }});
        tools.button({label: "Pipetka ilə köçür", icon: "⤓", onClick: () => {
            if (busy()) return;
            if (st.flask.analyte && st.flask.analyte !== kb.analyte) { ctx.toast("Kolbada başqa analit var — əvvəlcə kolbanı boşaldın.", {kind: "warn"}); return; }
            scene.startAuto("pipette", {id: kb.analyte});
        }});
        const titChips = tools.chips({label: "Titrant", options: C.TITRANTS.map(t => ({value: t.id, label: t.formula})), value: kb.titrant, onChange: v => { kb.titrant = v; }});
        const concChips = tools.chips({label: "Titrantın qatılığı", options: C.CONCS.map(c => ({value: c, label: `${fmt(c, c === 0.05 ? 2 : 1)} M`})), value: st.conc, onChange: v => { st.conc = v; ctx.changed(); }});
        const r1 = tools.row();
        r1.button({label: "Büreti doldur", icon: "⤒", onClick: () => { if (!busy() && lab.canFill(kb.titrant)) scene.startAuto("titrant", {id: kb.titrant}); }});
        r1.button({label: "Büreti boşalt", icon: "⇲", onClick: () => {
            if (st.bur.id) st.waste += 50 - st.bur.r;
            Object.assign(st.bur, {id: null, r: 50}); lab.setOpen(0); once.mixbur = false;
            ctx.toast("Büret boşaldıldı və yuyuldu.", {kind: "ok"}); ctx.changed();
        }});
        tools.chips({label: "İndikator", options: C.INDICATORS.map(d => ({value: d.id, label: d.short, color: d.id === "phph" ? "#f9a8d4" : d.bottle})), value: kb.ind, onChange: v => { kb.ind = v; }});
        tools.button({label: "2 damcı indikator", icon: "💧", onClick: () => busy() || scene.startAuto("dropper", {id: kb.ind, n: 2})});
        const cockSlider = tools.slider({label: "Büretin kranı", min: 0, max: 100, step: 1, value: 0, unit: "%", digits: 0,
            onInput: v => { st.open = v / 100; }, onChange: () => ctx.changed()});
        const r2 = tools.row();
        r2.button({label: "1 damcı", icon: "💧", onClick: () => scene.singleDrop()});
        r2.button({label: "Çalxala", icon: "↻", onClick: () => { scene.swirl(); ctx.announce("Kolba çalxalandı"); }});
        const r3 = tools.row();
        const probeBtn = r3.button({label: st.probeIn ? "Zondu çıxar" : "Zondu kolbaya sal", icon: "⌁", onClick: () => { st.probeIn = !st.probeIn; lab.probeChanged(); }});
        r3.button({label: "Kolbanı yerdəyiş", icon: "⇄", onClick: () => { if (!busy()) { scene.moveFlask(st.spot === "stir" ? "prep" : "stir"); ctx.hint(guide()); ctx.changed(); } }});
        const stirToggle = tools.toggle({label: "Maqnit qarışdırıcı", value: st.stir, onChange: v => { st.stir = v; ctx.changed(); }});
        const autoToggle = tools.toggle({label: "Avtomatik qeyd (pH-metr)", value: st.autoLog, onChange: v => { st.autoLog = v; ctx.changed(); }});
        const theoryToggle = tools.toggle({label: "Nəzəri əyri (lövhədə və qrafikdə)", value: st.theory, onChange: v => { st.theory = v; theoryKey = ""; ctx.changed(); }});
        const r4 = tools.row();
        r4.button({label: "Qeyd et", kind: "primary", onClick: () => record(true)});
        r4.button({label: "Kolbanı boşalt", kind: "danger", onClick: () => { if (!busy()) lab.emptyFlask(); }});
        ctx.side.section("Necə işləyir").note(
            "Titrləmədə qatılığı məlum məhlul (titrant) büretdən analitə reaksiya tam başa çatana qədər əlavə olunur: " +
            "H⁺ + OH⁻ → H₂O. Ekvivalent nöqtədə n(titrant) = n(analit), yəni C(analit) = C(titrant)·V_e / V(analit). " +
            "Güclü turşu + güclü əsasda ekvivalent nöqtənin pH-ı 7, zəif turşu + NaOH-da > 7 (asetat hidrolizi), NH₃ + HCl-də < 7 olur — " +
            "indikator elə seçilir ki, keçid intervalı bu pH-ı əhatə etsin. Yarımekvivalent nöqtədə [HA] = [A⁻], pH = pKa.");

        const chart = ctx.bottom.chart({title: "Titrləmə əyrisi pH(V)", x: {label: "V(titrant), mL", min: 0, max: xMax()}, y: {label: "pH", min: 0, max: 14},
            series: [{id: "theory", color: "#cbd5e1"}, {id: "live", color: "#059669"}, {id: "rec", color: "#7c3aed", type: "dots"}]});
        const dchart = ctx.bottom.chart({title: "Törəmə ΔpH/ΔV — maksimum = ekvivalent nöqtə", x: {label: "V, mL", min: 0, max: xMax()}, y: {label: "ΔpH/ΔV", min: 0},
            series: [{id: "d", color: "#dc2626", type: "bar"}]});
        const table = ctx.bottom.table({columns: ["#", "Analit", "V(titr.), mL", "Büret, mL", "pH", "ΔpH/ΔV", "Rəng"], max: 150});
        if (saved.rows) table.load(saved.rows);
        chart.set("live", live); chart.set("rec", rec);
        refreshEq(false);

        const scene = buildScene(ctx, lab);
        function busy() { if (scene.busy()) { ctx.toast("Əvvəlki hərəkət bitsin.", {kind: "warn"}); return true; } return false; }

        function newRun() {
            live.length = 0; rec.length = 0; lastLive = null; lastRec = null;
            st.delivered = 0; st.spilled = 0; st.end = null; st.pH0 = null; st.meter = null; eq = null; eqToast = false;
            once.spill = once.noan = once.same = once.mixan = false;
            chart.clear(); dchart.clear(); chart.guides([]); dchart.guides([]); theoryKey = "";
            chart.axes({max: xMax()}); dchart.axes({max: xMax()});
        }
        function record(manual) {
            const imm = scene.immersed() && st.meter != null;
            const f = st.flask;
            if (!f.analyte) { if (manual) ctx.toast("Kolbada analit yoxdur.", {kind: "warn"}); return; }
            if (manual && !imm) {
                table.add([table.rows().length + 1, C.ANALYTE[f.analyte].formula, fmt(st.delivered, 2), st.bur.id ? fmt(st.bur.r, 2) : "—", "—", "—", C.colorName(f, st.pHb)]);
                ctx.toast("Zond kolbada olmadığı üçün yalnız həcm və rəng yazıldı.", {kind: "warn"}); ctx.changed(); return;
            }
            const V = +st.delivered.toFixed(3), pH = +st.meter.toFixed(3);
            const slope = lastRec && V - lastRec[0] > 0.004 ? Math.abs(pH - lastRec[1]) / (V - lastRec[0]) : null;
            rec.push([V, pH]); lastRec = [V, pH];
            chart.add("rec", V, pH);
            table.add([table.rows().length + 1, C.ANALYTE[f.analyte].formula, fmt(V, 2), fmt(st.bur.r, 2), fmt(pH, 2), slope == null ? "—" : fmt(slope, 2), C.colorName(f, st.pHb)]);
            ctx.announce(`V ${fmt(V, 2)} mL, pH ${fmt(pH, 2)}`);
            refreshEq(true);
            ctx.changed();
        }
        function refreshEq(notify) {
            dchart.set("d", C.derivative(rec));
            eq = C.findEquivalence(rec);
            const f = st.flask;
            chart.guides(eq ? [{x: eq.V, color: "#dc2626"}, {y: eq.pH, color: "#fca5a5"}] : []);
            dchart.guides(eq ? [{x: eq.V, color: "#dc2626"}] : []);
            if (!eq || !f.analyte || !st.bur.id || f.aV <= 0) return;
            const Cc = st.bur.C * eq.V / f.aV, truth = st.unknown[f.analyte], err = Math.abs(Cc - truth) / truth * 100;
            if (notify && !eqToast) {
                eqToast = true;
                ctx.toast(`Ekvivalent nöqtə: V_e = ${fmt(eq.V, 2)} mL, pH ≈ ${fmt(eq.pH, 2)} → C(${C.ANALYTE[f.analyte].formula}) = ${fmt(Cc, 4)} M.`, {kind: "ok"});
            }
            if (rec.length >= 10 && err <= 3 && C.ANALYTE[f.analyte].kind !== C.TITRANT[st.bur.id].kind) {
                if (!once.curveDone) { once.curveDone = true; ctx.toast(`Həqiqi qatılıq ${fmt(truth, 4)} M — xəta ${fmt(err, 1)} %. Əla!`, {kind: "ok"}); }
                done("curve");
            }
            const a = C.ANALYTE[f.analyte];
            if (!a.strong) {
                const half = C.pHAt(rec, eq.V / 2);
                if (half != null && Math.abs(half - a.pKa) <= 0.15 && rec.length >= 8) done("pka");
            }
        }
        function checkEndpoint() {
            const f = st.flask, ids = Object.keys(f.ind);
            if (st.end || !ids.length || !st.delivered || st.pH0 == null || st.pHb == null || !st.bur.id) return;
            const d = C.INDICATOR[ids[0]], f0 = C.baseFraction(d.id, st.pH0), fr = C.baseFraction(d.id, st.pHb);
            const crossed = f0 < d.end ? fr >= d.end : fr <= d.end;
            if (!crossed || st.open > 0.005 || st.fresh.V > 0.003 || scene.flowRate() > 0) return;
            const Veq = C.theoryVeq(f, st.bur.id, st.bur.C), V = st.delivered;
            const ok = Veq != null && Math.abs(V - Veq) <= 0.5;
            st.end = {V, ok};
            table.add(["Son nöqtə", C.ANALYTE[f.analyte]?.formula || "—", fmt(V, 2), fmt(st.bur.r, 2), scene.immersed() && st.meter != null ? fmt(st.meter, 2) : "—", "—", C.colorName(f, st.pHb)]);
            if (ok) { done("endpoint"); ctx.toast(`Son nöqtə: ${d.name} rəngini dəyişdi, V = ${fmt(V, 2)} mL. Ekvivalent nöqtəyə çox yaxındır!`, {kind: "ok"}); }
            else if (Veq != null) {
                const pHe = pHWith(Veq), Vind = indicatorEndV(d, f0, Veq);
                const wrongInd = Vind == null || Math.abs(Vind - Veq) > 0.5;
                ctx.toast(wrongInd
                    ? `Son nöqtə V = ${fmt(V, 2)} mL — ekvivalent nöqtədən çox uzaqdır: ${d.name} pH ${fmt(d.range[0], 1)}–${fmt(d.range[1], 1)} intervalında dəyişir, ekvivalent nöqtənin pH-ı isə ≈ ${fmt(pHe, 1)}-dir. Başqa indikator seçin.`
                    : `Son nöqtə V = ${fmt(V, 2)} mL — keçdiniz. Ekvivalentliyə yaxınlaşanda kranı az açın və 1 damcı ilə əlavə edin.`, {kind: "warn"});
            }
            ctx.changed();
        }
        function indicatorEndV(d, f0, Veq) {     // indikatorun nəzəri dəyişmə həcmi
            for (let v = 0; v <= Veq * 2; v += 0.01) {
                const fr = C.baseFraction(d.id, pHWith(v));
                if (f0 < d.end ? fr >= d.end : fr <= d.end) return v;
            }
            return null;
        }
        function baseFlask() {     // yalnız analit + su (titrantsız)
            const f = st.flask;
            return {...f, V: f.aV + f.water, Na: f.analyte === "naoh" ? f.aN : 0, Cl: f.analyte === "hcl" ? f.aN : 0};
        }
        function pHWith(V) {
            const b = baseFlask(), c = st.bur.C, id = st.bur.id;
            return C.solvePH(b.V + V, b.Na + (id === "naoh" ? V * c : 0), b.Cl + (id === "hcl" ? V * c : 0), b.HA, b.B);
        }
        function updateTheory() {
            const key = `${st.theory}|${st.flask.analyte}|${st.flask.aN.toFixed(5)}|${st.flask.water.toFixed(1)}|${st.bur.id}|${st.bur.C}|${xMax()}`;
            if (key === theoryKey) return;
            theoryKey = key;
            const f = st.flask;
            theoryPts = st.theory && f.analyte && st.bur.id ? C.theoryCurve(baseFlask(), st.bur.id, st.bur.C, xMax()) : [];
            chart.set("theory", theoryPts);
            chart.axes({max: xMax()}); dchart.axes({max: xMax()});
        }

        ctx.stage.on("update", (dt, real) => {
            st.pHb = C.flaskPH(st.flask);
            jT += real; if (jT > 0.5) { jT = 0; jitter = (Math.random() - 0.5) * 0.01; }
            if (scene.immersed() && st.pHb != null) {
                st.meter = st.meter == null ? st.pHb : st.meter + (st.pHb - st.meter) * (1 - Math.exp(-dt / 0.7));
                liveT += real;
                const V = st.delivered;
                if (liveT > 0.08 && (!lastLive || Math.abs(V - lastLive[0]) >= 0.05 || Math.abs(st.meter - lastLive[1]) >= 0.04)) {
                    liveT = 0; lastLive = [+V.toFixed(3), +st.meter.toFixed(3)];
                    live.push(lastLive); if (live.length > 600) live.shift();
                    chart.add("live", lastLive[0], lastLive[1]);
                }
                const stable = st.fresh.V < 0.05 && Math.abs(st.meter - st.pHb) < 0.15 && dt > 0;
                if (st.autoLog && stable && (!lastRec || st.delivered - lastRec[0] >= 1 || Math.abs(st.meter - lastRec[1]) >= 0.35)) record(false);
            } else if (!st.probeIn) st.meter = null;
            checkEndpoint();
            updateTheory();
            guideT += real;
            if (guideT > 0.4 && !scene.busy()) { guideT = 0; const gtxt = guide(); if (gtxt !== lastGuide) { lastGuide = gtxt; ctx.hint(gtxt); } }
        });
        ctx.stage.on("overlay", () => {
            const f = st.flask;
            read.set("bur", st.bur.id ? st.bur.r : "boş");
            read.set("add", st.delivered);
            read.set("ph", !st.probeIn ? "zond kənarda" : scene.immersed() && st.meter != null ? fmt(st.meter + jitter, 2) : "batmayıb");
            const Q = scene.flowRate();
            read.set("flow", st.open < 0.005 ? "bağlı" : `${Math.round(st.open * 100)} % · ${fmt(Q, 2)} mL/s`);
            read.set("col", f.V > 0 ? C.colorName(f, st.pHb) + (Object.keys(f.ind).length ? "" : " (indikator yoxdur)") : "kolba boşdur");
            read.set("eq", eq ? `V_e = ${fmt(eq.V, 2)} mL · pH ${fmt(eq.pH, 2)}` : rec.length ? `${rec.length} nöqtə — sıçrayış hələ tapılmayıb` : "—");
            read.set("conc", eq && f.aV > 0 && st.bur.id ? `${fmt(st.bur.C * eq.V / f.aV, 4)} M  (V(analit) = ${fmt(f.aV, 2)} mL)` : "—");
            const a = C.ANALYTE[f.analyte], half = eq && a && !a.strong ? C.pHAt(rec, eq.V / 2) : null;
            read.set("pka", half != null ? `pH(½V_e) = ${fmt(half, 2)} → pKa ≈ ${fmt(half, 2)}${a.id === "nh3" ? ` (NH₄⁺; pKb = ${fmt(14 - half, 2)})` : ""}` : a && a.strong ? "güclü elektrolit — bufer sahəsi yoxdur" : "—");
        });

        if (!ctx.saved) ctx.hint(guide());
        return {
            save() {
                const f = {...st.flask, ind: {...st.flask.ind}};
                C.mergeAll({...st.fresh}, f);
                return {
                    unknown: st.unknown, flask: f, bur: {...st.bur}, conc: st.conc, pipVol: st.pipVol, pip: {...st.pip},
                    probeIn: st.probeIn, stir: st.stir, spot: st.spot, delivered: +st.delivered.toFixed(4), spilled: st.spilled, waste: st.waste,
                    autoLog: st.autoLog, theory: st.theory, end: st.end, pH0: st.pH0, eqShown: eqToast,
                    rows: table.rows(), live: live.slice(-600), rec: rec.slice(),
                };
            },
            reset() {
                st.unknown = C.randomUnknowns();
                Object.assign(st.flask, C.emptyFlask()); Object.assign(st.fresh, C.emptyFresh());
                Object.assign(st.bur, {id: null, C: 0.1, r: 50});
                Object.assign(st, {open: 0, conc: 0.1, pipVol: 25, pip: {id: null, mL: 0}, probeIn: false, stir: false, spot: "prep", waste: 0, autoLog: true, theory: false});
                for (const k of Object.keys(once)) delete once[k];
                newRun(); table.clear();
                scene.resetVisual(); cockSlider.set(0); stirToggle.set(false); probeBtn.setLabel("Zondu kolbaya sal");
                pipChips.set(25); concChips.set(0.1); autoToggle.set(true); theoryToggle.set(false); titChips.set("naoh"); anChips.set("hcl");
                Object.assign(kb, {analyte: "hcl", titrant: "naoh"});
                ctx.hint(guide());
            },
            destroy() { scene.destroy(); },
        };
    },
};
