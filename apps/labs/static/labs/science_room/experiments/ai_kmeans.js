// Süni intellekt · Klasterləşdirmə. Müstəvidəki nöqtələr k-orta ilə qruplara bölünür: «təyin et → mərkəzi yenilə»
// addımları əl ilə və ya avtomatik işləyir, mərkəzlər sürüklənir, toxunaraq yeni nöqtə əlavə olunur.
// Voronoy sahələri, daxili məsafə cəmi, dirsək qrafiki, təsadüfi və k-orta++ başlanğıcı, halqada uğursuzluq.
import * as M from "./ai_kmeans_model.js";
import {GRAB, createScene} from "./ai_kmeans_scene.js";
import {PALETTE, mulberry} from "./ai_util.js";

const INIT = {rand: "Təsadüfi", pp: "k-orta++", manual: "Əl ilə"};
const EXTRA_MAX = 60;
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

export default {
    id: "ai_kmeans",
    title: "Klasterləşdirmə",
    goal: "Nöqtələri k-orta alqoritmi ilə qruplara bölün: addımları özünüz atın, başlanğıcın nəticəni necə dəyişdiyini ölçün, dirsək qrafiki ilə k seçin və üsulun harada uğursuz olduğunu görün.",
    width: 1200, height: 720,
    tasks: [
        {id: "converge", text: "«Ayrı buludlar»da k = 4 seçin və yalnız «Addım» düyməsi ilə (avtomatik işlətmədən) ən yaxşı bölgüyə yığılın"},
        {id: "local-min", text: "«Ayrı buludlar»da k = 4: mərkəzləri sürükləyib elə başlanğıc qurun ki, alqoritm yığılsın, amma daxili məsafə cəmi ən yaxşıdan ən azı 1,5 dəfə böyük qalsın"},
        {id: "plus-plus", text: "«Ayrı buludlar»da k = 4 ilə hər başlanğıc üsulunu ən azı 5 dəfə yığılana qədər işlədin və ən yaxşı bölgünü hansının daha tez-tez tapdığını seçin"},
        {id: "elbow", text: "«Müxtəlif sıxlıq» dəstində k = 1…6-nın hər biri ilə yığılın və dirsək qrafikinə görə düzgün k-nı seçin"},
        {id: "ring", text: "«Halqa»da k = 2 ilə yığılın (təmizlik 80 %-dən aşağı qalır), sonra k-nı artırıb təmizliyi 95 %-ə çatdırın"},
        {id: "own-cluster", text: "Toxunaraq boş yerə ən azı 12 nöqtəlik yeni bulud əlavə edin, k-nı artırın və onu ayrıca klaster kimi tapın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, fmt} = kit, S = createScene(kit), P = S.P;
        const saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const pair = c => (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) ? [num(c[0], 0, 10, 5), num(c[1], 0, 10, 5)] : null);
        const st = {
            ds: Object.hasOwn(M.DATASETS, saved.ds) ? saved.ds : "blobs", k: Math.round(num(saved.k, 1, M.K_MAX, 3)), init: saved.init === "pp" ? "pp" : "rand",
            extra: Array.isArray(saved.extra) ? saved.extra.map(pair).filter(Boolean).slice(0, EXTRA_MAX) : [], seedN: Math.round(num(saved.seedN, 1, 1e6, 1)),
            log: Array.isArray(saved.log) ? saved.log.filter(r => r && Object.hasOwn(M.DATASETS, r.ds) && Object.hasOwn(INIT, r.init) && Number.isFinite(r.k)).slice(-120).map(r => ({ds: r.ds, k: r.k, init: r.init, hit: r.hit === true})) : [],
            elbow: {}, ringLow: saved.ringLow === true, addMode: saved.addMode === true, ansInit: null, ansElbow: null,
        };
        if (saved.elbow && typeof saved.elbow === "object") for (let k = 1; k <= M.K_MAX; k++) if (Number.isFinite(saved.elbow[k])) st.elbow[k] = saved.elbow[k];
        // iş vəziyyəti (saxlanmır: bərpadan sonra «təyin et» addımından davam edilir)
        const run = {pts: [], truth: [], cents: [], labels: [], phase: "assign", iter: 0, trace: [], conv: false, local: false, manualSteps: 0, dragged: false, init: st.init, J: NaN, purity: NaN};
        const view = {disp: [], trail: [], flash: 0, pulse: 0, grab: -1, hover: -1};
        const bests = new Map();
        const sparks = stage.add(fx.createParticles({z: 60}));
        let auto = false, autoT = 0;

        const dataKey = () => `${st.ds}|${st.extra.length}`;
        function loadPoints() {
            const d = M.makeData(st.ds);
            run.pts = d.pts.concat(st.extra); run.truth = d.truth.concat(st.extra.map(() => -1)); run.base = d.pts.length;
        }
        function bestJ() {
            const key = `${dataKey()}|${st.k}`;
            if (!bests.has(key)) bests.set(key, M.best(run.pts, st.k));
            return bests.get(key);
        }
        function unassign() { run.labels = run.pts.map(() => -1); run.phase = "assign"; run.conv = false; run.local = false; run.J = NaN; run.purity = NaN; }
        function fresh(cents, init) {
            run.cents = cents; run.init = init; run.iter = 0; run.trace = []; run.manualSteps = 0; run.dragged = init === "manual"; auto = false;
            unassign();
            view.disp = cents.map(c => c.slice()); view.trail = cents.map(c => [c.slice()]);
        }
        function newStart(quiet) {
            const rng = mulberry(st.seedN++ * 7919 + 13);
            fresh((st.init === "pp" ? M.initPlusPlus : M.initRandom)(run.pts, st.k, rng), st.init);
            if (!quiet) { ctx.sound?.play("whoosh", {volume: 0.35}); ctx.changed(); }
            sync();
        }
        function dirtyData() { st.elbow = {}; st.ansElbow = null; bests.clear(); }

        function step(manual) {
            if (run.conv) { if (manual) ctx.toast("Alqoritm artıq yığılıb: mərkəzlər daha yerindən tərpənmir. «Yeni başlanğıc» basın və ya bir mərkəzi sürükləyin.", {kind: "warn"}); return; }
            if (run.phase === "assign") {
                run.labels = M.assign(run.pts, run.cents); run.phase = "update";
                view.flash = 1; ctx.sound?.play("tick", {volume: 0.5, pitch: 1.2});
            } else {
                const next = M.update(run.pts, run.labels, run.cents);
                next.forEach((c, j) => { if (Math.hypot(c[0] - run.cents[j][0], c[1] - run.cents[j][1]) > 1e-9) view.trail[j].push(run.cents[j].slice()); });
                run.cents = next; run.phase = "assign"; run.iter++;
                ctx.sound?.play("pop", {volume: 0.4, pitch: 0.9 + run.iter * 0.04});
            }
            run.J = M.inertia(run.pts, run.labels, run.cents); run.trace.push(run.J);
            if (manual) run.manualSteps++;
            if (run.phase === "assign" && M.converged(run.pts, run.labels, run.cents)) settle();
            sync(); ctx.changed();
        }
        function settle() {
            run.conv = true; auto = false;
            const best = Math.min(bestJ(), run.J), clean = !st.extra.length;
            bests.set(`${dataKey()}|${st.k}`, best);
            run.purity = M.purity(run.labels, run.truth, st.k); run.local = run.J > best * 1.1;
            st.elbow[st.k] = Math.min(st.elbow[st.k] ?? Infinity, run.J);
            const hit = run.J <= best * M.NEAR_BEST;
            if (clean) { st.log.push({ds: st.ds, k: st.k, init: run.dragged ? "manual" : run.init, hit}); if (st.log.length > 120) st.log.shift(); }
            runs.add([M.DATASETS[st.ds].label + (clean ? "" : ` + ${st.extra.length}`), st.k, INIT[run.dragged ? "manual" : run.init], run.iter, fmt(run.J, 1), `${fmt(100 * run.purity, 0)} %`, hit ? "ən yaxşı" : `${fmt(run.J / best, 2)}× pis`]);
            view.pulse = 1; stage.tween(view, {pulse: 0}, 0.7);
            run.cents.forEach((c, j) => sparks.emit({x: P.px(c[0]), y: P.py(c[1]), count: 16, kind: "spark", spread: 6.283, speed: 220, life: 0.7, size: 4, color: PALETTE[j % PALETTE.length], drag: 1.5}));
            ctx.sound?.play(run.local ? "error" : "ding", {volume: 0.5});
            const flags = run.pts.map((_, i) => i >= run.base);
            const s = {ds: clean ? st.ds : "", k: st.k, conv: true, J: run.J, best, steps: run.trace.length, manualSteps: run.manualSteps, dragged: run.dragged, extra: st.extra.length, own: M.ownCluster(run.labels, flags, st.k)};
            for (const id of ["converge", "local-min", "own-cluster"]) if (M.checks[id](s)) ctx.complete?.(id);
            if (clean && st.ds === "ring") {
                if (st.k === 2 && run.purity < 0.8) { if (!st.ringLow) ctx.toast(`Təmizlik cəmi ${fmt(100 * run.purity, 0)} %: düz sərhəd halqanı ortadakı buluddan ayıra bilmir. İndi k-nı artırın.`, {kind: "warn", duration: 6000}); st.ringLow = true; }
                else if (st.ringLow && st.k > 2 && run.purity >= 0.95) ctx.complete?.("ring");
            }
            if (run.local) ctx.hint("Yerli minimum: alqoritm dayandı, amma daha yaxşı bölgü var. Başlanğıcı dəyişin.");
            ctx.announce(`Yığıldı: ${run.iter} iterasiya, daxili məsafə cəmi ${fmt(run.J, 1)}`);
        }

        // ── səhnə ─────────────────────────────────────────────────────
        stage.on("update", (dt, real) => {
            view.flash = Math.max(0, view.flash - real * 1.4);
            const k = 1 - Math.exp(-real * 9);
            run.cents.forEach((c, j) => { const d = view.disp[j] ||= c.slice(); if (view.grab === j) { d[0] = c[0]; d[1] = c[1]; } else { d[0] += (c[0] - d[0]) * k; d[1] += (c[1] - d[1]) * k; } });
            view.disp.length = run.cents.length;
            if (auto && !run.conv) { autoT += dt; if (autoT > 0.32) { autoT = 0; step(false); } }
        });
        stage.on("background", g => S.draw(g, stage, {
            pts: run.pts, labels: run.labels, extraFrom: run.base, disp: view.disp, trail: view.trail, k: st.k, phase: run.phase, iter: run.iter, conv: run.conv, local: run.local,
            flash: view.flash, pulse: view.pulse, grab: view.grab, hover: view.hover, sizes: M.sizes(run.labels.filter(l => l >= 0), st.k), J: run.J, best: bests.get(`${dataKey()}|${st.k}`),
            trace: run.trace, elbow: elbowPts(), elbowK: M.elbowReady(st.elbow) ? M.elbowK(elbowPts()) : null, addMode: st.addMode, title: `${M.DATASETS[st.ds].label} · k = ${st.k}`,
        }));
        const elbowPts = () => Object.keys(st.elbow).map(Number).sort((a, b) => a - b).map(k => [k, st.elbow[k]]);
        const pick = p => { let best = -1, bd = GRAB; run.cents.forEach((c, j) => { const d = Math.hypot(P.px(c[0]) - p.x, P.py(c[1]) - p.y); if (d < bd) { bd = d; best = j; } }); return best; };
        stage.add({z: 5, cursor: "crosshair", hit: p => p.x >= P.x - 20 && p.x <= P.x + P.w + 20 && p.y >= P.y - 20 && p.y <= P.y + P.h + 20,
            onPointerDown(p) {
                const j = pick(p);
                if (j >= 0) {
                    view.grab = j; auto = false; ctx.sound?.play("click", {volume: 0.4});
                    return {move(q) {
                        run.cents[j] = [fx.clamp(P.dx(q.x), 0, 10), fx.clamp(P.dy(q.y), 0, 10)];
                        if (!run.dragged || run.conv || run.phase !== "assign") { run.dragged = true; run.phase = "assign"; run.conv = false; run.local = false; run.manualSteps = 0; run.iter = 0; run.trace = []; view.trail = run.cents.map(c => [c.slice()]); sync(); }
                        view.trail[j] = [run.cents[j].slice()];
                    }, up() { view.grab = -1; ctx.changed(); ctx.hint("Mərkəz yerini dəyişdi: Voronoy sahələri də onunla dəyişdi. İndi «Addım» basın."); }};
                }
                if (!st.addMode) { ctx.hint("Mərkəzi (üstündə nömrə olan dairə) tutub sürükləyin. Nöqtə əlavə etmək üçün yan paneldəki açarı yandırın."); return null; }
                return {up(q) {
                    if (!P.has(q)) return;
                    if (st.extra.length >= EXTRA_MAX) { ctx.toast(`Ən çoxu ${EXTRA_MAX} nöqtə əlavə etmək olar.`, {kind: "warn"}); return; }
                    const pt = [fx.clamp(P.dx(q.x), 0.1, 9.9), fx.clamp(P.dy(q.y), 0.1, 9.9)];
                    st.extra.push(pt); run.pts.push(pt); run.truth.push(-1); dirtyData(); unassign();
                    sparks.emit({x: q.x, y: q.y, count: 6, kind: "ring", size: 4, grow: 60, life: 0.4, color: "#ffffff"});
                    ctx.sound?.play("drop", {volume: 0.45}); sync(); ctx.changed();
                }};
            },
            update() { const p = stage.pointer; view.hover = p.inside ? pick(p) : -1; }});

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "k", label: "Klaster sayı (k)", digits: 0}, {id: "it", label: "İterasiya", digits: 0},
            {id: "J", label: "Daxili məsafə cəmi", digits: 1, color: "#0ea5e9"}, {id: "best", label: "Ən yaxşı məlum", digits: 1, color: "#16a34a"},
            {id: "pur", label: "Təmizlik", color: "#a855f7"}, {id: "n", label: "Nöqtə sayı", digits: 0},
            {id: "state", label: "Vəziyyət", wide: true},
        ]);
        const alg = ctx.side.section("Alqoritm");
        const row = alg.row();
        const stepBtn = row.button({label: "Addım: təyin et", kind: "primary", onClick: () => { auto = false; step(true); }});
        row.button({label: "Yığılana qədər işlət", onClick: () => { if (run.conv) newStart(true); auto = true; autoT = 1; }});
        alg.button({label: "Yeni başlanğıc", onClick: () => newStart()});
        const initChips = alg.chips({label: "Başlanğıc üsulu", value: st.init, options: [{value: "rand", label: "Təsadüfi"}, {value: "pp", label: "k-orta++"}], onChange: v => { st.init = v; newStart(); }});
        const kSlider = alg.slider({label: "Klaster sayı (k)", min: 1, max: M.K_MAX, step: 1, value: st.k, digits: 0, onInput: v => { st.k = v; newStart(true); ctx.changed(); }});
        const data = ctx.side.section("Nöqtələr");
        const dsChips = data.chips({value: st.ds, options: Object.entries(M.DATASETS).map(([value, d]) => ({value, label: d.label})), onChange: v => { st.ds = v; st.extra = []; dirtyData(); loadPoints(); newStart(); }});
        const brief = data.note("");
        const addT = data.toggle({label: "Toxunanda nöqtə əlavə et", value: st.addMode, onChange: v => { st.addMode = v; ctx.changed(); if (v) ctx.hint("Müstəvidə boş yerə toxunun: hər toxunuş bir nöqtədir."); }});
        data.button({label: "Əlavə nöqtələri sil", onClick: () => { if (!st.extra.length) return; st.extra = []; dirtyData(); loadPoints(); newStart(); }});
        const ask = ctx.side.section("Suallar");
        const cmpNote = ask.note("");
        const askInit = ask.chips({label: "Ən yaxşı bölgünü hansı başlanğıc daha tez-tez tapdı?", value: null, options: [{value: "rand", label: "Təsadüfi"}, {value: "pp", label: "k-orta++"}, {value: "same", label: "Fərq yoxdur"}], onChange: v => {
            const c = M.compareInits(st.log);
            if (!c.ready) { ctx.toast(`Əvvəlcə «Ayrı buludlar»da k = 4 ilə hər üsulu ${M.RUNS_EACH} dəfə yığılana qədər işlədin (mərkəzlərə əl vurmadan).`, {kind: "warn"}); askInit.set(null); return; }
            st.ansInit = v;
            if (v === c.answer) { ctx.complete?.("plus-plus"); ctx.sound?.play("ding"); } else ctx.toast("Düz deyil: aşağıdakı cədvəldə «Nəticə» sütununu üsullar üzrə sayın.", {kind: "warn"});
        }});
        const askElbow = ask.chips({label: "«Müxtəlif sıxlıq»: dirsək hansı k-dadır?", value: null, options: [1, 2, 3, 4, 5, 6].map(k => ({value: k, label: String(k)})), onChange: v => {
            if (st.ds !== "density" || st.extra.length || !M.elbowReady(st.elbow)) { ctx.toast("Əvvəlcə «Müxtəlif sıxlıq» dəstində (əlavə nöqtəsiz) k = 1…6-nın hər biri ilə yığılın.", {kind: "warn"}); askElbow.set(null); return; }
            st.ansElbow = v;
            if (v === M.DATASETS.density.groups) { ctx.complete?.("elbow"); ctx.sound?.play("ding"); } else ctx.toast("Düz deyil: əyrinin kəskin enişdən yastı hissəyə keçdiyi yeri axtarın.", {kind: "warn"});
        }});
        ctx.side.section("Necə işləyir").note("k-orta iki addımı təkrarlayır: 1) hər nöqtə ən yaxın mərkəzə yazılır (rəngli sahələr — Voronoy sahələri); 2) hər mərkəz öz nöqtələrinin ortasına köçür. Hər addım daxili məsafə cəmini (J — nöqtələrin öz mərkəzinə məsafələrinin kvadratları cəmi) azaldır və ya saxlayır, ona görə alqoritm həmişə dayanır — amma həmişə ən yaxşı yerdə yox. k-orta++ ilk mərkəzləri bir-birindən uzaq seçir. Təmizlik: hər klasterdə çoxluq təşkil edən həqiqi qrupun payı. Dəstlər uydurmadır, rəqəmlər şərtidir.", "key");

        const chart = ctx.bottom.chart({title: "Daxili məsafə cəmi: addım-addım (cari işləmə)", x: {label: "addım", min: 0}, y: {label: "J", min: 0}, series: [{id: "j", color: "#0ea5e9"}, {id: "jd", color: "#0ea5e9", type: "dots"}]});
        const elbowChart = ctx.bottom.chart({title: "Dirsək qrafiki: hər k üçün tapılmış ən kiçik J", x: {label: "k", min: 0, max: M.K_MAX}, y: {label: "J", min: 0}, series: [{id: "e", color: "#f59e0b"}, {id: "ed", color: "#f59e0b", type: "dots"}]});
        const runs = ctx.bottom.table({columns: ["Dəst", "k", "Başlanğıc", "İterasiya", "Daxili məsafə cəmi", "Təmizlik", "Nəticə"], empty: "Hələ yığılmış işləmə yoxdur: «Addım» basın və ya «Yığılana qədər işlət»."});
        if (Array.isArray(saved.rows)) runs.load(saved.rows.slice(-50));

        function sync() {
            const c = M.compareInits(st.log), best = bests.get(`${dataKey()}|${st.k}`);
            read.set("k", st.k); read.set("it", run.iter); read.set("J", Number.isFinite(run.J) ? run.J : "—"); read.set("best", Number.isFinite(best) ? best : "—");
            read.set("pur", Number.isFinite(run.purity) ? `${fmt(100 * run.purity, 0)} %` : "—"); read.set("n", run.pts.length);
            read.set("state", run.conv ? (run.local ? "yığıldı — yerli minimum" : "yığıldı") : run.phase === "assign" ? "növbəti addım: nöqtələri təyin et" : "növbəti addım: mərkəzləri yenilə");
            stepBtn.setLabel(run.phase === "assign" ? "Addım: təyin et" : "Addım: mərkəzi yenilə");
            kSlider.set(st.k); initChips.set(st.init); dsChips.set(st.ds); addT.set(st.addMode); askInit.set(st.ansInit); askElbow.set(st.ansElbow);
            brief.set(M.DATASETS[st.ds].brief + (st.extra.length ? ` Əlavə nöqtə: ${st.extra.length}.` : ""));
            cmpNote.set(`«Ayrı buludlar», k = 4 — ən yaxşı bölgü: təsadüfi başlanğıcla ${c.rand} işləmədən ${Math.round(c.hitRand * c.rand)}, k-orta++ ilə ${c.pp} işləmədən ${Math.round(c.hitPp * c.pp)}.`);
            const pts = run.trace.map((J, i) => [i + 1, J]); chart.set("j", pts); chart.set("jd", pts.length < 30 ? pts : []);
            chart.axes({max: Math.max(6, pts.length)}); elbowChart.set("e", elbowPts()); elbowChart.set("ed", elbowPts());
        }
        loadPoints();
        const old = Array.isArray(saved.cents) ? saved.cents.map(pair).filter(Boolean) : [];
        if (old.length === st.k) fresh(old, saved.dragged === true ? "manual" : st.init); else newStart(true);
        sync();
        if (!ctx.saved) ctx.hint("«Addım» basın: əvvəlcə nöqtələr ən yaxın mərkəzin rənginə boyanır, sonra mərkəzlər öz nöqtələrinin ortasına köçür.");
        return {
            save: () => ({ds: st.ds, k: st.k, init: st.init, extra: st.extra, seedN: st.seedN, log: st.log, elbow: st.elbow, ringLow: st.ringLow, addMode: st.addMode, cents: run.cents, dragged: run.dragged, rows: runs.rows()}),
            reset() { Object.assign(st, {ds: "blobs", k: 3, init: "rand", extra: [], seedN: 1, log: [], ringLow: false, addMode: false, ansInit: null, ansElbow: null}); dirtyData(); runs.clear(); loadPoints(); newStart(true); ctx.changed(); },
            destroy() {},
        };
    },
};
