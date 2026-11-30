// Fizika · Elektrik dövrəsi (Om qanunu, ardıcıl və paralel qoşulma).
// İstifadəçi rəfdən batareyanı, rezistoru, lampanı, açarı, ampermetri, voltmetri və məftili
// montaj lövhəsinə sürükləyir, düyünlərdən məftil çəkir, elementləri yerdəyişir/fırladır,
// açarı açıb-qapayır, voltmetrin zondlarını düyünlərə toxundurur, «Ölç» ilə U, I, R, P yazır.
// Model (ətraflı: circuit_model.js): düyün potensialları üsulu (Kirxhof I qanunu + Om qanunu),
// batareya = EHQ ε + daxili müqavimət r, xətti sistem Qauss üsulu ilə həll olunur.
// Elektronların sürəti cərəyanla mütənasibdir, lampanın parlaqlığı ayrılan güclə (P = U·I).
// Həddən artıq yük: lampa yanır, məftil əriyir, ampermetrin qoruyucusu atır (bərpa düyməsi var).
import * as M from "./circuit_model.js";
import {createDraw} from "./circuit_draw.js";
import {createBoard} from "./circuit_board.js";
import {createFeel} from "./circuit_feel.js";

const COLORS = ["#2563eb", "#dc2626", "#16a34a", "#9333ea"];
const DEFAULTS = {
    battery: {emf: 4.5, r: 0.5}, resistor: {R: 10}, bulb: {spec: "b6"}, switch: {closed: false}, ammeter: {}, wire: {},
};
const R_CHIPS = [5, 10, 20, 47, 100];

export default {
    id: "circuit",
    title: "Elektrik dövrəsi",
    goal: "Batareya, rezistor, lampa, açar və ölçü cihazlarından dövrə qurun, cərəyanı və gərginliyi ölçüb Om qanununu yoxlayın.",
    tasks: [
        {id: "light", text: "Açarı qapayıb dövrəni tamamlayın — lampa işıqlansın"},
        {id: "ammeter", text: "Ampermetri dövrəyə ardıcıl qoşub cərəyanı ölçün"},
        {id: "voltmeter", text: "Voltmetrin zondlarını bir elementin uclarına toxundurub onun gərginliyini ölçün"},
        {id: "series", text: "İki lampanı ardıcıl qoşun və hər ikisini yandırın"},
        {id: "parallel", text: "İki lampanı paralel qoşun və parlaqlığı ardıcıl qoşulma ilə müqayisə edin"},
        {id: "ohm", text: "Bir rezistor üçün ən azı 5 müxtəlif gərginlikdə U və I ölçüb Om qanununu (I ∝ U) təsdiqləyin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const {fmt, fx} = kit;
        const D = createDraw(kit);
        const saved = ctx.saved || {};
        const S = {
            els: [], sel: null, V: null, ground: null, dirty: true,
            vm: {placed: false, x: 760, y: 470, red: {x: 0, y: 0, node: null}, black: {x: 0, y: 0, node: null}},
            showCarriers: saved.showCarriers ?? true, conventional: !!saved.conventional, showPotentials: !!saved.showPotentials,
            autoLog: !!saved.autoLog,
        };
        let nextId = 1, hintT = 0, booted = false;
        const hinted = {};
        // ipucu: sec > 0 — bu qədər saniyə sonra gizlənir; sec < 0 — lampa yanana qədər qalır
        function tip(text, sec) { ctx.hint(text); hintT = text ? sec : 0; }
        let seen = {series: !!saved.seen?.series};
        let meas = Array.isArray(saved.meas) ? saved.meas.filter(m => m && Number.isFinite(m.U) && Number.isFinite(m.I)).slice(-50) : [];

        function make(o) {
            const e = {...DEFAULTS[o.type], ...o, id: nextId++, a: o.a.slice(), b: o.b.slice(), U: 0, I: 0, P: 0, phase: 0};
            if (e.type === "battery") { e.emf = fx.clamp(Number(e.emf) || 0, 0, 24); e.r = fx.clamp(Number(e.r) || 0, 0, 5); }
            if (e.type === "resistor") e.R = fx.clamp(Number(e.R) || 10, 1, 500);
            if (e.type === "bulb" && !M.BULBS.some(b => b.value === e.spec)) e.spec = "b6";
            if (e.type === "switch") e.closed = !!e.closed;
            e.burnt = !!o.burnt;
            return e;
        }

        // ── lövhə və jestlərin qəbulu ─────────────────────────────────────
        const on = {
            add(o) { const e = make(o); S.els.push(e); S.dirty = true; ctx.changed(); feel.added(e); return e; },
            moved() { S.dirty = true; },
            changed() { ctx.changed(); },
            select(e) { if (S.sel !== e) { S.sel = e; renderSel(); } },
            toggle(e) {
                e.closed = !e.closed; S.dirty = true; ctx.changed(); feel.toggled(e);
                ctx.announce(e.closed ? "Açar qapandı" : "Açar açıldı");
                renderSel();
            },
            rotate: rotate,
            remove(e) {
                S.els.splice(S.els.indexOf(e), 1);
                if (S.sel === e) { S.sel = null; renderSel(); }
                S.dirty = true; ctx.changed(); feel.removed();
                ctx.toast(`${M.NAMES[e.type]} lövhədən götürüldü.`);
            },
            place,
            placeVoltmeter,
            probed() { S.dirty = true; feel.probed(!!(S.vm.red.node || S.vm.black.node)); },
            voltText() { const v = voltReading(); return v == null ? "– – –" : fmt(v, Math.abs(v) >= 10 ? 1 : 2); },
        };
        const B = createBoard(ctx, S, D, on);
        const feel = createFeel(ctx, S, B);            // səs, qığılcım, lampa halosu, közərmə

        function place(kind, cx, cy) {
            const base = M.snap(cx, cy), cand = [];
            for (let di = -5; di <= 5; di++) for (let dj = -5; dj <= 5; dj++) for (const vert of [false, true]) {
                const a = [base[0] + di - (vert ? 0 : 1), base[1] + dj - (vert ? 1 : 0)];
                const b = vert ? [a[0], a[1] + 2] : [a[0] + 2, a[1]];
                const m = M.px([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
                cand.push({a, b, d: Math.hypot(m.x - cx, m.y - cy) + (vert ? 6 : 0)});
            }
            cand.sort((p, q) => p.d - q.d);
            for (const {a, b} of cand) {
                const probe = {type: kind, a, b};
                if (M.fits(S.els, probe)) { const e = on.add(probe); on.select(e); return e; }
            }
            return null;
        }
        function placeVoltmeter(x, y, target) {
            const vm = S.vm;
            vm.placed = true;
            vm.x = fx.clamp(x, M.BOARD.x + 70, M.BOARD.x + M.BOARD.w - 70);
            vm.y = fx.clamp(y, M.BOARD.y + 52, M.BOARD.y + M.BOARD.h - 52);
            if (target) {
                const hiA = (S.V?.get(M.key(target.a)) ?? 0) >= (S.V?.get(M.key(target.b)) ?? 0);
                const pa = M.px(target.a), pb = M.px(target.b);
                B.attachProbe(vm.red, ...(hiA ? [pa.x, pa.y] : [pb.x, pb.y]));
                B.attachProbe(vm.black, ...(hiA ? [pb.x, pb.y] : [pa.x, pa.y]));
            } else {
                B.attachProbe(vm.red, vm.x + 60, vm.y + 84);
                B.attachProbe(vm.black, vm.x - 60, vm.y + 84);
            }
            S.dirty = true; ctx.changed();
        }
        function rotate(e) {
            const cx = (e.a[0] + e.b[0]) / 2, cy = (e.a[1] + e.b[1]) / 2;
            const old = {a: e.a, b: e.b};
            for (const s of [1, -1]) {
                const r = p => [Math.round(cx - s * (p[1] - cy)), Math.round(cy + s * (p[0] - cx))];
                e.a = r(old.a); e.b = r(old.b);
                if (M.fits(S.els, e)) { S.dirty = true; ctx.changed(); feel.rotated(); return true; }
            }
            e.a = old.a; e.b = old.b;
            ctx.toast("Fırlatmaq üçün yer yoxdur.", {kind: "warn"});
            return false;
        }
        function voltReading() {
            const {red, black, placed} = S.vm;
            if (!placed || !S.V || !red.node || !black.node || !S.V.has(red.node) || !S.V.has(black.node)) return null;
            const v = S.V.get(red.node) - S.V.get(black.node);
            return Math.abs(v) < 5e-4 ? 0 : v;
        }

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "A", label: "Ampermetr", unit: "A", digits: 3, color: "#2563eb"},
            {id: "V", label: "Voltmetr", unit: "V", digits: 2, color: "#d97706"},
            {id: "U", label: "Seçilmiş: U", unit: "V", digits: 2},
            {id: "I", label: "Seçilmiş: I", unit: "A", digits: 3},
            {id: "R", label: "Seçilmiş: R", unit: "Ω", digits: 1},
            {id: "P", label: "Seçilmiş: P", unit: "W", digits: 2, color: "#ca8a04"},
        ]);
        const selSec = ctx.side.section("Seçilmiş element");
        const selBox = document.createElement("div");
        selSec.host.append(selBox);

        const jr = ctx.side.section("Jurnal");
        const jrRow = jr.row();
        jrRow.button({label: "Ölç", kind: "primary", onClick: () => measure(true)});
        jrRow.button({label: "Təmir et", onClick: repairAll, title: "Yanmış lampaları, məftilləri və qoruyucuları bərpa et"});
        jr.toggle({label: "Gərginlik dəyişəndə avtomatik yaz", value: S.autoLog, onChange: v => { S.autoLog = v; ctx.changed(); }});

        const pre = ctx.side.section("Hazır sxemlər", {note: "Klaviatura ilə də qurmaq olar: sxemi seçin, sonra elementləri dəyişin."});
        const preRow = pre.row();
        preRow.button({label: "Sadə dövrə", onClick: () => loadPreset("simple")});
        preRow.button({label: "Ardıcıl dövrə qur", onClick: () => loadPreset("series")});
        preRow.button({label: "Paralel dövrə qur", onClick: () => loadPreset("parallel")});
        preRow.button({label: "Om qanunu qurğusu", onClick: () => loadPreset("ohm")});
        preRow.button({label: "Lövhəni təmizlə", kind: "danger", onClick: () => { clearBoard(); ctx.changed(); }});

        const add = ctx.side.section("Avadanlıq əlavə et");
        const addRow = add.row();
        for (const k of ["battery", "resistor", "bulb", "switch", "ammeter"]) {
            addRow.button({label: "+ " + M.NAMES[k], onClick: () => { if (!place(k, 720, 360)) ctx.toast("Lövhədə boş yer qalmayıb.", {kind: "warn"}); }});
        }
        addRow.button({label: "+ Voltmetr", onClick: () => placeVoltmeter(760, 470, isLoad(S.sel) ? S.sel : null)});
        addRow.button({label: "Növbəti elementi seç", onClick: cycleSel});
        addRow.button({label: "Bütün açarları aç/qapa", onClick: toggleAll});

        const view = ctx.side.section("Görünüş");
        const tE = view.toggle({label: "Elektronların hərəkəti", value: S.showCarriers, onChange: v => { S.showCarriers = v; if (v) { S.conventional = false; tC.set(false); } ctx.changed(); }});
        const tC = view.toggle({label: "Şərti cərəyan istiqaməti (+ → −)", value: S.conventional, onChange: v => { S.conventional = v; if (v) { S.showCarriers = false; tE.set(false); } ctx.changed(); }});
        const tP = view.toggle({label: "Düyün potensialları", value: S.showPotentials, onChange: v => { S.showPotentials = v; ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Rəfdən elementi lövhəyə sürükləyin. Düyün vintindən (sarı halqa) siçanı çəkərək məftil çəkin. Elementi gövdəsindən tutub yerini dəyişin, ayağından tutub fırladın, cüt kliklə 90° çevirin, rəfə ataraq silin. Açara klikləyin — açılıb-qapanır. Voltmetrin qırmızı və qara zondlarını elementin uclarına toxundurun.");

        // ── jurnal: U–I qrafiki və cədvəl ─────────────────────────────────
        const series = [];
        COLORS.forEach((c, i) => { series.push({id: "l" + i, color: c}); series.push({id: "m" + i, color: c, type: "dots"}); });
        const chart = ctx.bottom.chart({title: "Volt-amper xarakteristikası I(U)", x: {label: "U, V", min: 0}, y: {label: "I, A", min: 0}, series, height: 210});
        const legend = document.createElement("div");
        legend.className = "lab-legend";
        chart.el.append(legend);
        const table = ctx.bottom.table({columns: ["#", "Element", "ε, V", "U, V", "I, A", "R = U/I, Ω", "P, W"]});
        if (Array.isArray(saved.rows)) table.load(saved.rows);

        function groupOf(m) { return m.type === "bulb" ? `Lampa ${M.bulbSpec(m.spec).label}` : `Rezistor ${fmt(m.Rn, m.Rn < 10 ? 1 : 0)} Ω`; }
        function redrawChart() {
            const groups = [];
            for (const m of meas) { if (m.type === "battery") continue; const gname = groupOf(m); if (!groups.includes(gname)) groups.push(gname); }
            const shown = groups.slice(-COLORS.length);
            let umax = 1, imax = 0.1;
            legend.replaceChildren();
            COLORS.forEach((c, i) => {
                const gname = shown[i];
                const pts = gname ? meas.filter(m => m.type !== "battery" && groupOf(m) === gname).map(m => [m.U, m.I]) : [];
                chart.set("m" + i, pts);
                for (const [u, cur] of pts) { umax = Math.max(umax, u); imax = Math.max(imax, cur); }
                if (!pts.length) { chart.set("l" + i, []); return; }
                const suu = pts.reduce((s, p) => s + p[0] * p[0], 0), sui = pts.reduce((s, p) => s + p[0] * p[1], 0);
                const G = suu > 0 ? sui / suu : 0;
                const ue = Math.max(...pts.map(p => p[0])) * 1.15 + 0.2;
                chart.set("l" + i, G > 0 ? [[0, 0], [ue, G * ue]] : []);
                const span = document.createElement("span");
                const dot = document.createElement("i"); dot.style.background = c;
                span.append(dot, document.createTextNode(`${gname}: ${pts.length} nöqtə${G > 0 && pts.length > 1 ? `, R = U/I ≈ ${fmt(1 / G, 1)} Ω` : ""}`));
                legend.append(span);
            });
            chart.axes({min: 0, max: Math.ceil(umax * 1.15)}, {min: 0, max: Number((imax * 1.2).toPrecision(2))});
        }

        function isLoad(e) { return !!e && (e.type === "resistor" || e.type === "bulb" || e.type === "battery"); }
        function measure(manual) {
            if (S.dirty) resolve();
            // əvvəlcə voltmetrin qoşulduğu element (laboratoriya üsulu), sonra seçilmiş, sonra ilk yük
            let e = voltTarget() || (isLoad(S.sel) ? S.sel : null);
            if (!e) e = S.els.find(x => (x.type === "resistor" || x.type === "bulb") && Math.abs(x.I) > 1e-6) || S.els.find(x => x.type === "battery");
            if (!e) { if (manual) ctx.toast("Ölçmək üçün lövhədə rezistor, lampa və ya batareya olmalıdır.", {kind: "warn"}); return; }
            if (S.dirty) resolve();
            const U = e.type === "battery" ? -e.U : Math.abs(e.U), I = Math.abs(e.I);
            if (I < 1e-6 && e.type !== "battery") {
                if (manual) ctx.toast("Elementdən cərəyan keçmir — dövrəni qapayın.", {kind: "warn"});
                return;
            }
            const bat = S.els.find(x => x.type === "battery");
            const Rn = e.type === "resistor" ? e.R : e.type === "bulb" ? M.bulbR(e.spec) : e.r;
            const name = e.type === "battery" ? `Batareya (r = ${fmt(e.r, 1)} Ω)` : e.type === "bulb" ? `Lampa ${M.bulbSpec(e.spec).label}` : `Rezistor ${fmt(e.R, e.R < 10 ? 1 : 0)} Ω`;
            const Rcol = e.type === "battery" ? "—" : I > 1e-9 ? fmt(U / I, 1) : "∞";
            table.add([table.rows().length + 1, name, bat ? fmt(bat.emf, 1) : "—", fmt(U, 2), fmt(I, 3), Rcol, fmt(Math.abs(U * I), 2)]);
            meas.push({type: e.type, Rn, spec: e.spec, U: Number(U.toFixed(4)), I: Number(I.toFixed(5))});
            if (meas.length > 50) meas.shift();
            redrawChart();
            ctx.announce(`U = ${fmt(U, 2)} volt, I = ${fmt(I, 3)} amper`);
            checkOhm();
            ctx.changed();
        }
        function checkOhm() {
            const byR = new Map();
            for (const m of meas) {
                if (m.type !== "resistor" || m.I <= 0) continue;
                const k = String(m.Rn);
                if (!byR.has(k)) byR.set(k, new Set());
                byR.get(k).add(m.U.toFixed(1));
            }
            for (const set of byR.values()) if (set.size >= 5) { ctx.complete?.("ohm"); return; }
        }

        // ── seçilmiş elementin paneli ─────────────────────────────────────
        function renderSel() {
            selBox.replaceChildren();
            const P = kit.createPanel(selBox);
            const e = S.sel;
            if (!e || !S.els.includes(e)) { P.note("Lövhədəki elementə klikləyin — onun parametrləri burada görünəcək."); return; }
            P.note(`${M.NAMES[e.type]} №${e.id}`, "key");
            if (e.type === "battery") {
                P.slider({label: "EHQ ε", min: 0, max: 12, step: 0.5, value: e.emf, unit: "V", digits: 1,
                    onInput: v => { e.emf = v; S.dirty = true; }, onChange: () => { ctx.changed(); if (S.autoLog) { resolve(); measure(false); } }});
                P.slider({label: "Daxili müqavimət r", min: 0, max: 3, step: 0.1, value: e.r, unit: "Ω", digits: 1,
                    onInput: v => { e.r = v; S.dirty = true; }, onChange: () => ctx.changed()});
                P.note("Sıxac gərginliyi U = ε − I·r: cərəyan artdıqca batareyanın verdiyi gərginlik azalır.");
            } else if (e.type === "resistor") {
                const sl = P.slider({label: "Müqavimət R", min: 1, max: 200, step: 1, value: e.R, unit: "Ω", digits: 0,
                    onInput: v => { e.R = v; S.dirty = true; }, onChange: () => ctx.changed()});
                P.chips({label: "Standart qiymətlər", options: R_CHIPS.map(v => ({value: v, label: `${v} Ω`})), value: e.R,
                    onChange: v => { e.R = v; sl.set(v); S.dirty = true; ctx.changed(); }});
                P.note("Rəng zolaqları qiyməti göstərir: iki rəqəm + vuruq (məs. qəhvəyi-qara-qara = 10 Ω).");
            } else if (e.type === "bulb") {
                P.chips({label: "Nominal", options: M.BULBS.map(b => ({value: b.value, label: b.label})), value: e.spec,
                    onChange: v => { e.spec = v; S.dirty = true; ctx.changed(); }});
                P.note(`R = U²/P = ${fmt(M.bulbR(e.spec), 1)} Ω. Güc nominaldan ${fmt(M.BULB_BURN, 1)} dəfə çox olarsa, lampa yanır.`);
            } else if (e.type === "switch") {
                P.button({label: e.closed ? "Açarı aç" : "Açarı qapa", kind: "primary", onClick: () => on.toggle(e)});
            } else if (e.type === "ammeter") {
                P.note("Ampermetr dövrəyə ARDICIL qoşulur, daxili müqaviməti çox kiçikdir (0,01 Ω). Cərəyan «+» ucundan girəndə göstəriş müsbətdir.");
            } else if (e.type === "wire") {
                P.note("Məftilin müqaviməti 0,01 Ω-dur. 12 A-dan böyük cərəyanda əriyir.");
            }
            if (e.burnt) P.note(e.type === "ammeter" ? "Qoruyucu atıb — «Təmir et» düyməsini basın." : "Element yanıb — «Təmir et» düyməsini basın.", "warn");
            const row = P.row();
            if (e.type !== "wire") row.button({label: "Fırlat 90°", onClick: () => rotate(e)});
            if (isLoad(e)) row.button({label: "Voltmetri qoş", onClick: () => { if (S.dirty) resolve(); placeVoltmeter(M.px(e.a).x + 40, M.px(e.a).y + 130, e); }});
            row.button({label: "Sil", kind: "danger", onClick: () => on.remove(e)});
        }
        function cycleSel() {
            const list = S.els.filter(e => e.type !== "wire");
            if (!list.length) return;
            const i = list.indexOf(S.sel);
            on.select(list[(i + 1) % list.length]);
            ctx.announce(`${M.NAMES[S.sel.type]} №${S.sel.id} seçildi`);
        }
        function toggleAll() {
            const sws = S.els.filter(e => e.type === "switch");
            if (!sws.length) { ctx.toast("Lövhədə açar yoxdur.", {kind: "warn"}); return; }
            const close = sws.some(e => !e.closed);
            sws.forEach(e => { e.closed = close; });
            S.dirty = true; ctx.changed(); renderSel(); feel.toggled(sws[0]);
            ctx.announce(close ? "Açarlar qapandı" : "Açarlar açıldı");
        }
        function repairAll() {
            let n = 0;
            for (const e of S.els) if (e.burnt) { e.burnt = false; n++; }
            S.dirty = true; ctx.changed(); renderSel(); feel.repaired(n);
            ctx.toast(n ? `${n} element bərpa olundu.` : "Yanmış element yoxdur.", {kind: n ? "ok" : undefined});
        }

        // ── həll, yanma, tapşırıqlar ──────────────────────────────────────
        function resolve() {
            const {V, burnt} = M.solve(S.els);
            S.V = V; S.dirty = false;
            const bat = S.els.find(e => e.type === "battery");
            S.ground = bat ? M.key(bat.a) : null;
            for (const pr of [S.vm.red, S.vm.black]) if (pr.node && !V.has(pr.node)) pr.node = null;
            for (const e of burnt) {
                B.burst(e);
                const msg = e.type === "bulb"
                    ? `Lampa yandı: güc ${fmt(e.burnInfo.P, 1)} W-a çatdı (nominal ${fmt(M.bulbSpec(e.spec).P, 1)} W). Gərginliyi azaldın.`
                    : e.type === "wire" ? `Qısa qapanma! Məftildən ${fmt(Math.abs(e.burnInfo.I), 0)} A cərəyan keçdi və o əridi.`
                        : "Ampermetrin qoruyucusu atdı (I > 10 A). Ampermetri mənbəyə birbaşa qoşmayın!";
                ctx.toast(msg, {kind: "error", action: {label: "Təmir et", onClick: repairAll}});
                ctx.announce(msg);
            }
            if (burnt.length) { ctx.changed(); if (burnt.includes(S.sel)) renderSel(); }
            feel.solved(burnt);
            checkTasks();
        }
        const lit = e => e.type === "bulb" && !e.burnt && e.P >= 0.08 * M.bulbSpec(e.spec).P;
        function checkTasks() {
            const bulbs = S.els.filter(lit);
            if (bulbs.length) { ctx.complete?.("light"); if (hintT < 0) tip("", 0); }
            if (S.els.some(e => e.type === "ammeter" && !e.burnt && Math.abs(e.I) >= 0.01)) ctx.complete?.("ammeter");
            if (voltTarget()) ctx.complete?.("voltmeter");
            if (bulbs.length >= 2) {
                const root = M.superNodes(S.els);
                let ser = false, par = false;
                for (let i = 0; i < bulbs.length; i++) for (let j = i + 1; j < bulbs.length; j++) {
                    const r = M.relation(S.els, bulbs[i], bulbs[j], root);
                    if (r === "series") ser = true;
                    if (r === "parallel") par = true;
                }
                if (ser) { seen.series = true; ctx.complete?.("series"); }
                if (par && seen.series) ctx.complete?.("parallel");
                if (par && !seen.series && !hinted.parallel) { hinted.parallel = true; tip("Paralel qoşuldu! Müqayisə üçün eyni lampaları ardıcıl da qoşun.", 7); }
            }
        }
        function voltTarget() {
            const v = voltReading();
            if (v == null || Math.abs(v) < 0.05) return null;
            const root = M.superNodes(S.els);
            const r1 = root(S.vm.red.node), r2 = root(S.vm.black.node);
            const across = e => isLoad(e) && ((root(M.key(e.a)) === r1 && root(M.key(e.b)) === r2) || (root(M.key(e.a)) === r2 && root(M.key(e.b)) === r1));
            const hits = S.els.filter(across);
            // bir neçə element eyni iki düyünə qoşulubsa (məs. rezistor batareyaya paralel), seçilmişi, sonra yükü üstün tut
            return hits.find(e => e === S.sel && e.type !== "battery") || hits.find(e => e.type !== "battery") || hits[0] || null;
        }

        stage.on("update", (dt, real) => {
            if (S.dirty) resolve();
            if (hintT > 0 && (hintT -= real) <= 0) ctx.hint("");
        });
        stage.on("overlay", g => {
            for (const e of S.els) {
                if (e.type !== "battery" || Math.abs(e.I) < 4) continue;
                const [pa, pb] = B.ends(e);
                kit.draw.tag(g, `Batareya qızır! I = ${fmt(Math.abs(e.I), 1)} A`, (pa.x + pb.x) / 2, Math.min(pa.y, pb.y) - 46, {bg: "#dc2626", color: "#fff", size: 12});
            }
            const am = S.els.find(e => e.type === "ammeter");
            read.set("A", am ? (am.burnt ? "qoruyucu" : am.I) : "—");
            const v = voltReading();
            read.set("V", v == null ? "—" : v);
            const e = S.sel && S.els.includes(S.sel) ? S.sel : null;
            if (!e) { ["U", "I", "R", "P"].forEach(id => read.set(id, "—")); return; }
            const U = e.type === "battery" ? -e.U : Math.abs(e.U), I = Math.abs(e.I);
            const R = e.type === "battery" ? e.r : M.resistance(e);
            read.set("U", U); read.set("I", I);
            read.set("R", R == null ? "∞" : R); read.set("P", e.type === "battery" ? Math.abs(e.Pout) : Math.abs(e.P));
        });

        // ── yükləmə / sxemlər ─────────────────────────────────────────────
        function clearBoard() {
            S.els = []; S.sel = null; S.vm.placed = false; S.vm.red.node = S.vm.black.node = null;
            S.dirty = true; B.clearSparks(); renderSel();
        }
        function loadPreset(name) {
            const p = M.PRESETS[name];
            clearBoard(); feel.preset(booted);
            for (const o of p.els) S.els.push(make(o));
            if (p.voltmeter) {
                S.dirty = true; resolve();
                const target = S.els.find(e => e.type === "resistor");
                placeVoltmeter(p.voltmeter.x, p.voltmeter.y, target);
            }
            S.sel = S.els.find(e => e.type === (name === "ohm" ? "battery" : name === "simple" ? "switch" : "battery")) || null;
            renderSel();
            if (name === "simple") tip("Açara klikləyib dövrəni qapayın. Rəfdən yeni elementləri lövhəyə sürükləyin.", -1);
            else tip(name === "ohm" ? "Batareyanın EHQ-sini dəyişin və hər dəfə «Ölç» düyməsini basın." : "", 8);
            S.dirty = true; ctx.changed();
            ctx.announce(`${p.label} quruldu`);
        }

        if (Array.isArray(saved.els) && saved.els.length) {
            for (const o of saved.els) {
                if (!o || !M.NAMES[o.type] || !Array.isArray(o.a) || !Array.isArray(o.b)) continue;
                const e = make(o);
                if (M.inGrid(e.a) && M.inGrid(e.b) && !M.same(e.a, e.b)) S.els.push(e);
            }
            renderSel();
        } else if (!saved.els) {
            loadPreset("simple");
        } else renderSel();
        if (saved.els && saved.vm?.placed) {
            Object.assign(S.vm, {placed: true, x: Number(saved.vm.x) || 760, y: Number(saved.vm.y) || 470});
            for (const k of ["red", "black"]) {
                const pr = saved.vm[k] || {};
                S.vm[k] = {x: Number(pr.x) || S.vm.x, y: Number(pr.y) || S.vm.y + 80, node: typeof pr.node === "string" ? pr.node : null};
            }
        }
        redrawChart();
        booted = true;

        function serialize() {
            return S.els.map(e => {
                const o = {type: e.type, a: e.a, b: e.b};
                if (e.type === "battery") Object.assign(o, {emf: e.emf, r: e.r});
                if (e.type === "resistor") o.R = e.R;
                if (e.type === "bulb") o.spec = e.spec;
                if (e.type === "switch") o.closed = e.closed;
                if (e.burnt) o.burnt = true;
                return o;
            });
        }

        return {
            save: () => ({
                els: serialize(),
                vm: {placed: S.vm.placed, x: S.vm.x, y: S.vm.y, red: {...S.vm.red}, black: {...S.vm.black}},
                showCarriers: S.showCarriers, conventional: S.conventional, showPotentials: S.showPotentials, autoLog: S.autoLog,
                rows: table.rows(), meas, seen,
            }),
            reset() {
                table.clear(); meas = []; seen = {series: false};
                S.showCarriers = true; S.conventional = false; S.showPotentials = false;
                tE.set(true); tC.set(false); tP.set(false);
                loadPreset("simple");
                redrawChart(); feel.reset();
            },
            destroy() { feel.destroy(); },
        };
    },
};
