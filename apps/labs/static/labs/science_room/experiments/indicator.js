// Kimya · pH indikatoru. Rəfdəki şüşələri sınaq şüşələrinin üstünə aparıb tökün (saxladıqca tökülür),
// pipetka ilə damcı-damcı əlavə edin, indikator damızdırın, şüşə çubuqla qarışdırın, pH-metr zondunu
// və ya pH kağızını şüşəyə salın, şüşəni tullantı stəkanına boşaldın.
// Model (ətraflı — indicator_chem.js): yük balansından [H⁺] (Kw = 10⁻¹⁴),
// zəif turşu/əsaslar real pKa ilə (qatılıq verilən pH-a kalibrlənir); neytrallaşma istiliyi;
// indikator rəngləri pH cədvəllərindən, bir neçə indikator — udmaların hasili.
import * as C from "./indicator_chem.js";
import {buildScene} from "./indicator_scene.js";

const TUBE_COLORS = ["#dc2626", "#ea580c", "#16a34a", "#0891b2", "#2563eb", "#7c3aed"];
const HINTS = {
    bottle: "Şüşənin ağzını sınaq şüşəsinin üstünə gətirin — əyilib tökəcək. Saxladıqca tökülür.",
    tube: "Sınaq şüşəsini başqa şüşənin və ya tullantı stəkanının üstünə aparın — içindəkini tökəcək.",
    dropper: "Damcıladıcını sınaq şüşəsinin ağzına aparın — saxladıqca damcılayır.",
    pipette: "Pipetkanı reaktiv şüşəsinə salın (dolur), sonra sınaq şüşəsinin üstündə saxlayın — damcılayır.",
    rod: "Çubuğu sınaq şüşəsinə salıb yuxarı-aşağı hərəkət etdirin — qarışdırır.",
    probe: "Zondu sınaq şüşəsinə salıb buraxın — pH-metr ölçəcək.",
    strip: "Kağızı sınaq şüşəsinə salıb bir an saxlayın, sonra buraxın — şkala ilə müqayisə olunacaq.",
};

export default {
    id: "indicator",
    title: "pH indikatoru",
    goal: "Məhlulların pH-ını indikatorlar, pH kağızı və pH-metrlə təyin edin; turşu ilə qələvini qarışdırıb neytrallaşmanı izləyin.",
    tasks: [
        {id: "pour", text: "Rəfdəki şüşədən sınaq şüşəsinə reaktiv tökün"},
        {id: "indicator", text: "Məhlula indikator damızdırıb rənginin dəyişməsini müşahidə edin"},
        {id: "measure", text: "Məhlulun pH-ını pH kağızı və ya pH-metrlə ölçüb jurnala yazın"},
        {id: "acid-base", text: "Həm turşu (pH < 6), həm də qələvi (pH > 8) məhlulun pH-ını ölçün"},
        {id: "neutralize", text: "Turşunun üstünə qələvi əlavə edib pH-ı 6–8 aralığına gətirin (neytrallaşma)"},
        {id: "conclude", text: "Ən azı 5 məhlulun pH-ını ölçüb şkalanın ən azı 8 vahidlik hissəsini əhatə edin"},
    ],
    mount(ctx) {
        const {kit} = ctx, fmt = kit.fmt;
        const saved = ctx.saved || {};
        const st = {
            tubes: Array.from({length: 6}, (_, i) => C.normalizeTube(saved.tubes?.[i])),
            strips: {}, measured: {},
            waste: C.clamp(Number(saved.waste) || 0, 0, 1),
            pipette: {id: C.REAGENT[saved.pipette?.id] ? saved.pipette.id : null, mL: C.clamp(Number(saved.pipette?.mL) || 0, 0, C.PIPETTE_CAP)},
            probeIn: Number.isInteger(saved.probeIn) && saved.probeIn >= 0 && saved.probeIn < 6 ? saved.probeIn : null,
        };
        for (const [k, v] of Object.entries(saved.strips || {})) if (st.tubes[k] && Number.isFinite(v)) st.strips[k] = v;
        for (const [k, v] of Object.entries(saved.measured || {})) if (st.tubes[k] && Number.isFinite(v?.pH)) st.measured[k] = {pH: v.pH, method: String(v.method || "")};
        if (!st.pipette.id) st.pipette.mL = 0;
        const kb = {reagent: "lemon", ind: "cabbage"};
        const timers = [];
        let meterHold = 0, meterLogged = st.probeIn != null, jitter = 0, jitterT = 0, fizzNoted = false;
        const lastV = st.tubes.map(t => t.vol);
        const neutralized = st.tubes.map(() => false);      // şüşədə turşu–qələvi reaksiyası olubmu (tapşırıq üçün)

        const lab = {
            st, sel: Number.isInteger(saved.sel) ? C.clamp(saved.sel, 0, 5) : 0,
            meterText() { const v = meterValue(); return v == null ? "--,--" : fmt(v, 2); },
            meterLive: () => meterValue() != null,
            hint(kind) { ctx.hint(HINTS[kind] || ""); },
            select(i) { lab.sel = i; tubeChips.set(i); },
            stir(i, amount) { const v = scene.vis[i]; v.mix = Math.min(1, v.mix + amount); },
            probeIn(i) {
                lab.select(i); meterHold = 0; meterLogged = false;
                if (st.tubes[i].vol < 1) ctx.toast("Zondun şüşə kürəsi mayeyə batmır — şüşədə ən azı 1 mL olmalıdır.", {kind: "warn"});
            },
            paper(i, pH) {
                if (i == null || pH == null) return;
                const r = Math.round(pH);
                st.strips[i] = pH; st.measured[i] = {pH: r, method: "kağız"};
                log(i, `≈ ${r}`, "pH kağızı");
                ctx.toast(`№${i + 1}: kağızın rəngi şkalada pH ≈ ${r} xanasına uyğundur (${C.universalName(pH)}).`, {kind: "ok"});
                drawScale(); ctx.changed();
            },
            addPortion(i, portion, mode) { change(i, mode, () => C.combine(st.tubes[i], portion)); },
            addIndicator(i, id) { change(i, "drop", () => { C.addIndicator(st.tubes[i], id, 1); return null; }); ctx.complete?.("indicator"); },
            removed(i) {
                const t = st.tubes[i];
                delete st.measured[i];
                if (t.vol <= 0.0005) {
                    neutralized[i] = false;
                    scene.vis[i].from = null; scene.vis[i].mix = 1; delete st.strips[i];
                    chartV.clear(`t${i}`); lastV[i] = 0;
                    if (st.probeIn === i) scene.probeTo(null);
                }
                ctx.changed();
            },
        };

        function change(i, mode, fn) {
            const t = st.tubes[i], v = scene.vis[i];
            const old = C.tubeColor(t);
            v.from = v.from && old ? C.lerpColor(v.from, old, v.mix) : old;
            v.mix = mode === "pour" ? Math.min(v.mix, 0.3) + 0.02 : 0;
            const wasEmpty = t.vol < 0.001, heat0 = t.heat;
            const res = fn();
            if (wasEmpty) { v.from = null; v.mix = 1; chartV.clear(`t${i}`); neutralized[i] = false; }
            if (mode === "pour") { v.mix = Math.min(1, v.mix + 0.012); ctx.complete?.("pour"); }
            if (res?.neutral > 0) neutralized[i] = true;
            if (neutralized[i]) { const p = C.tubePH(t); if (p != null && p >= 6 && p <= 8) ctx.complete?.("neutralize"); }
            delete st.measured[i];
            meterLogged = meterLogged && st.probeIn !== i;
            if (st.probeIn === i) meterHold = 0;
            lab.select(i);
            if (res?.neutral > 0 && heat0 < 0.25 && t.heat >= 0.25) {
                timers.push(window.setTimeout(() => ctx.toast(`№${i + 1}: neytrallaşma reaksiyası — istilik ayrılır, ΔT ≈ +${fmt(t.heat, 1)} °C.`, {kind: "ok"}), 1600));
            }
            if (t.fizz > 1 && !fizzNoted) { fizzNoted = true; ctx.toast("Qabarcıqlar: HCO₃⁻ + H⁺ → CO₂↑ + H₂O (çörək sodası turşu ilə).", {kind: "ok"}); }
            if (Math.abs(t.vol - lastV[i]) >= 0.05 || mode === "drop") {
                lastV[i] = t.vol;
                const pH = C.tubePH(t);
                if (pH != null) chartV.add(`t${i}`, t.vol, pH);
            }
            ctx.changed();
        }
        function meterValue() {
            const i = st.probeIn;
            if (i == null || st.tubes[i].vol < 1) return null;
            return C.clamp(C.tubePH(st.tubes[i]) + jitter, 0, 14);
        }
        function log(i, pHText, method) {
            const t = st.tubes[i], pH = C.tubePH(t);
            table.add([`№${i + 1}`, C.contentsText(t, fmt), C.indicatorText(t), pH == null ? "—" : C.colourText(t, pH), pHText, method]);
            ctx.announce(`Şüşə ${i + 1}: pH ${pHText}`);
            checkTasks();
        }
        // Jurnaldakı ölçülmüş pH-lar ("≈ 3" və ya "3,45"; "?" sayılmır) üzrə tapşırıqlar.
        function checkTasks() {
            const vals = table.rows().map(r => parseFloat(String(r[4]).replace("≈", "").trim().replace(",", "."))).filter(Number.isFinite);
            if (!vals.length) return;
            ctx.complete?.("measure");
            if (vals.some(v => v < 6) && vals.some(v => v > 8)) ctx.complete?.("acid-base");
            if (vals.length >= 5 && Math.max(...vals) - Math.min(...vals) >= 8) ctx.complete?.("conclude");
        }

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "sel", label: "Seçilmiş şüşə"},
            {id: "vol", label: "Həcm", unit: "mL", digits: 1},
            {id: "ph", label: "pH-metr", color: "#059669"},
            {id: "dt", label: "Temperatur", unit: "°C", digits: 1, color: "#ea580c"},
            {id: "col", label: "Rəng", wide: true, color: "#7c3aed"},
            {id: "pip", label: "Pipetka", wide: true},
        ]);
        const tools = ctx.side.section("Avadanlıq", {note: "Hər əl hərəkətinin klaviatura ilə alternativi."});
        const tubeChips = tools.chips({label: "Sınaq şüşəsi", options: st.tubes.map((_, i) => ({value: i, label: `№${i + 1}`, color: TUBE_COLORS[i]})), value: lab.sel,
            onChange: v => { lab.sel = v; }});
        tools.chips({label: "Reaktiv", options: C.REAGENTS.map(r => ({value: r.id, label: C.shortName(r.id)})), value: kb.reagent, onChange: v => { kb.reagent = v; }});
        const r1 = tools.row();
        r1.button({label: "1 mL tök", icon: "⤵", onClick: () => busy() || scene.startAuto("bottle", lab.sel, {id: kb.reagent, left: 1})});
        r1.button({label: "Pipetka: 5 damcı", icon: "💧", onClick: () => pipetteDrops(5)});
        tools.chips({label: "İndikator", options: C.INDICATORS.map(d => ({value: d.id, label: d.short, color: d.id === "phph" ? "#e5e7eb" : d.color})), value: kb.ind, onChange: v => { kb.ind = v; }});
        const r2 = tools.row();
        r2.button({label: "2 damcı indikator", icon: "💧", onClick: () => busy() || scene.startAuto("dropper", lab.sel, {id: kb.ind, left: 2})});
        r2.button({label: "Qarışdır", icon: "↻", onClick: () => { lab.stir(lab.sel, 1); scene.feel.stirred(); ctx.announce("Qarışdırıldı"); }});
        const r3 = tools.row();
        r3.button({label: "pH-metr zondu", icon: "⌁", onClick: () => scene.probeTo(st.probeIn === lab.sel ? null : lab.sel)});
        r3.button({label: "pH kağızı", icon: "▮", onClick: () => {
            if (busy()) return;
            if (st.tubes[lab.sel].vol < 0.6) { ctx.toast("Kağız mayeyə çatmır — şüşədə ən azı 0,6 mL olmalıdır.", {kind: "warn"}); return; }
            scene.stripAuto(lab.sel);
        }});
        const r4 = tools.row();
        r4.button({label: "Şüşəni boşalt", icon: "⇲", onClick: () => busy() || scene.startAuto("tube", lab.sel, {left: Infinity})});
        r4.button({label: "Jurnala yaz", kind: "primary", onClick: () => manualLog()});
        tools.button({label: "Bütün şüşələri yu", kind: "danger", onClick: () => { washAll(); ctx.toast("Bütün sınaq şüşələri yuyuldu.", {kind: "ok"}); }});
        ctx.side.section("Necə işləyir").note(
            "Turşularda H⁺, qələvilərdə OH⁻ ionları üstünlük təşkil edir; pH = −lg[H⁺]. İndikator zəif turşu/əsasdır — " +
            "onun forması (və rəngi) mühitin pH-ından asılıdır. Kələm şirəsi geniş aralıqda rəng dəyişir, fenolftalein yalnız " +
            "qələvidə (pH > 8,2) çəhrayı olur, metiloranj turşuda qırmızı, pH > 4,4-də sarıdır. Turşu ilə qələvi qarışanda " +
            "H⁺ + OH⁻ → H₂O neytrallaşması gedir və istilik ayrılır.");

        // ── alt panel: rəng şkalası, pH(V), jurnal ──────────────────────────
        const fig = document.createElement("figure");
        fig.className = "lab-chart";
        const cap = document.createElement("figcaption");
        cap.textContent = "pH şkalası — ölçülmüş şüşələr";
        const cv = document.createElement("canvas");
        cv.setAttribute("role", "img");
        cv.setAttribute("aria-label", "İndikatorların rəng şkalası və ölçülmüş şüşələrin pH-ı");
        fig.append(cap, cv);
        ctx.bottom.host.append(fig);
        const ro = new ResizeObserver(() => drawScale());
        ro.observe(fig);
        const chartV = ctx.bottom.chart({title: "pH əlavə olunan həcmdən asılı olaraq", x: {label: "V, mL", min: 0, max: C.CAP}, y: {label: "pH", min: 0, max: 14},
            series: st.tubes.map((_, i) => ({id: `t${i}`, label: `№${i + 1}`, color: TUBE_COLORS[i]}))});
        chartV.guides([{y: 7, color: "#16a34a"}]);
        const table = ctx.bottom.table({columns: ["Şüşə", "Tərkib", "İndikator", "Rəng", "pH", "Üsul"], max: 60});
        if (saved.rows) table.load(saved.rows);
        if (saved.curve) chartV.load(saved.curve);
        checkTasks();

        function drawScale() {
            const w = fig.clientWidth - 24 || 300, h = 178;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + "px"; cv.style.height = h + "px";
            const g = cv.getContext("2d");
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.clearRect(0, 0, w, h);
            const L = 74, R = w - 8, X = p => L + ((R - L) * p) / 14;
            const rows = [["Universal", "univ"], ["Kələm", "cabbage"], ["Metiloranj", "mo"], ["Fenolftalein", "phph"]];
            rows.forEach(([name, id], k) => {
                const y = 34 + k * 26;
                g.fillStyle = "#475569"; g.font = "700 10px system-ui, sans-serif"; g.textAlign = "left"; g.fillText(name, 2, y + 12);
                for (let s = 0; s < 70; s++) {
                    const c = C.indicatorColor(id, (s / 70) * 14);
                    g.fillStyle = c.k > 0 ? c.hex : "#f1f5f9";
                    g.fillRect(X((s / 70) * 14), y, (R - L) / 70 + 0.7, 16);
                }
            });
            g.fillStyle = "#64748b"; g.font = "600 10px system-ui, sans-serif"; g.textAlign = "center";
            for (let p = 0; p <= 14; p += 1) g.fillText(String(p), X(p), 152);
            g.fillText("pH", R - 6, 168);
            const marks = Object.entries(st.measured).sort((a, b) => a[1].pH - b[1].pH);
            marks.forEach(([k, m], n) => {
                const i = Number(k), x = X(m.pH), ly = 12 + (n % 2) * 10;
                g.strokeStyle = TUBE_COLORS[i]; g.lineWidth = 2;
                g.beginPath(); g.moveTo(x, ly + 4); g.lineTo(x, 138); g.stroke();
                g.fillStyle = TUBE_COLORS[i]; g.font = "800 10px system-ui, sans-serif";
                g.fillText(`№${i + 1}`, x, ly);
            });
            if (!marks.length) { g.fillStyle = "#94a3b8"; g.font = "600 10px system-ui, sans-serif"; g.textAlign = "left"; g.fillText("Ölçülən şüşələr burada qeyd olunacaq.", L, 14); }
        }

        function busy() { if (scene.busy()) { ctx.toast("Əvvəlki hərəkət bitsin.", {kind: "warn"}); return true; } return false; }
        function pipetteDrops(n) {
            if (busy()) return;
            const pip = st.pipette;
            if (pip.id && pip.id !== kb.reagent && pip.mL > 0) { pip.id = null; pip.mL = 0; ctx.toast("Pipetka yuyuldu (başqa reaktiv idi).", {kind: "ok"}); }
            const need = pip.id === kb.reagent && pip.mL >= n * C.DROP - 1e-9 ? null : kb.reagent;
            scene.startAuto("pipette", lab.sel, {fill: need, tube: lab.sel, left: n});
        }
        function manualLog() {
            const i = lab.sel, t = st.tubes[i];
            if (t.vol < 0.001) { ctx.toast(`№${i + 1} şüşə boşdur.`, {kind: "warn"}); return; }
            const mv = st.probeIn === i ? meterValue() : null;
            if (mv != null) { st.measured[i] = {pH: mv, method: "pH-metr"}; log(i, fmt(mv, 2), "pH-metr"); }
            else if (st.measured[i]) log(i, st.measured[i].method === "kağız" ? `≈ ${st.measured[i].pH}` : fmt(st.measured[i].pH, 2), st.measured[i].method);
            else log(i, "?", "yalnız rəng");
            drawScale(); ctx.changed();
        }
        function washAll() {
            st.tubes.forEach((t, i) => { Object.assign(t, C.emptyTube()); chartV.clear(`t${i}`); lastV[i] = 0; neutralized[i] = false; });
            st.strips = {}; st.measured = {};
            scene.reset(); drawScale(); ctx.changed();
        }

        const scene = buildScene(ctx, lab);
        drawScale();

        ctx.stage.on("update", (dt, real) => {
            jitterT += real;
            if (jitterT > 0.6) { jitterT = 0; jitter = (Math.random() - 0.5) * 0.012; }
            const mv = meterValue();
            if (mv != null && !meterLogged && !scene.busy()) {
                meterHold += dt;
                if (meterHold > 1.2) {
                    meterLogged = true;
                    st.measured[st.probeIn] = {pH: mv, method: "pH-metr"};
                    log(st.probeIn, fmt(mv, 2), "pH-metr");
                    drawScale(); ctx.changed();
                }
            }
        });
        ctx.stage.on("overlay", () => {
            const t = st.tubes[lab.sel], pH = C.tubePH(t);
            read.set("sel", `№${lab.sel + 1}`);
            read.set("vol", t.vol);
            read.set("ph", st.probeIn == null ? "zond kənarda" : meterValue() == null ? "--,--" : `${fmt(meterValue(), 2)} (№${st.probeIn + 1})`);
            read.set("dt", C.ROOM_T + t.heat);
            read.set("col", pH == null ? "boş" : C.colourText(t, pH));
            read.set("pip", st.pipette.id ? `${C.shortName(st.pipette.id)} · ${fmt(st.pipette.mL, 2)} mL` : "boş");
        });

        if (!ctx.saved) ctx.hint("Rəfdən bir şüşəni tutub sınaq şüşəsinin üstünə aparın — əyilib tökəcək.");
        return {
            save: () => ({
                tubes: st.tubes.map(t => ({vol: +t.vol.toFixed(4), parts: t.parts, comp: t.comp, ind: t.ind})),
                sel: lab.sel, strips: st.strips, measured: st.measured, waste: st.waste, pipette: st.pipette, probeIn: st.probeIn,
                rows: table.rows(), curve: chartV.data(),
            }),
            reset() {
                washAll();
                st.waste = 0; st.pipette = {id: null, mL: 0}; st.probeIn = null;
                table.clear(); chartV.clear(); lab.select(0);
                drawScale();
            },
            destroy() { ro.disconnect(); timers.forEach(clearTimeout); scene.feel.destroy(); },
        };
    },
};

