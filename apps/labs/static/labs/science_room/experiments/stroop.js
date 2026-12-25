// Psixologiya · Stroop effekti. İştirakçı tələbənin özüdür: monitorda söz çıxır, boyasının rəngini açarla göstərir.
// Vaxt performance.now() ilə stimulun çəkildiyi kadrdan basılmaya qədər ölçülür. İkinci təcrübə: seçimlərin sayı (Hik qanunu).
import * as M from "./stroop_model.js";
import {KEYS, SCREEN, createScene} from "./stroop_scene.js";

const LIMIT = M.SLOW, FIX = 550, GAP = 380;

export default {
    id: "stroop",
    title: "Stroop effekti",
    goal: "Öz reaksiya vaxtınızı ölçün: sözün mənası boyasının rəngini seçməyə necə mane olur, fərq təsadüfdürmü və seçimlərin sayı cavabı nə qədər yavaşıdır.",
    width: 1200, height: 720,
    tasks: [
        {id: "practice", text: "Məşq blokunu bitirin: 8 sınaqdan ən azı 6-sı düzgün olsun"},
        {id: "blocks", text: "Boya rəngi tapşırığında iki əsas bloku (60 sınaq) ən azı 85 % düzgün cavabla bitirin"},
        {id: "effect", text: "Monitordakı orta vaxtlardan öz Stroop effektinizi (uyğunsuz − uyğun) hesablayıb ±5 ms dəqiqliklə yazın"},
        {id: "hick", text: "1, 2 və 4 seçimli reaksiya seriyasını (36 sınaq) ən azı 80 % düzgün cavabla bitirin"},
        {id: "predict", text: "Öz Hik xəttinizin a və b əmsalları ilə 8 seçim üçün reaksiya vaxtını hesablayıb ±30 ms dəqiqliklə yazın"},
        {id: "verdict", text: "p və Koen d qiymətlərinizə əsasən nəticə çıxarın: fərqə sübut varmı və effekt nə boydadır"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {reading: saved.reading === true, safe: saved.safe === true, trials: M.cleanTrials(saved.trials), hick: [null, null, null], hickOk: 0, view: "intro", told: saved.told === true, seed: Number.isInteger(saved.seed) ? saved.seed : Math.floor(Math.random() * 1e6)};
        if (Array.isArray(saved.hick) && saved.hick.length === 3 && saved.hick.every(v => v === null || (Number.isFinite(v) && v > 0 && v < 5000))) st.hick = saved.hick.slice();
        if (st.trials.length) st.view = "results"; else if (st.hick.every(Boolean)) st.view = "hick";
        const press = [0, 0, 0, 0]; let run = null, paused = false, res = M.analyse(st.trials), fit = null;

        // ── gediş ──────────────────────────────────────────────────────
        const now = () => performance.now();
        function phase(name) { if (run) { run.ph = name; run.t0 = now(); run.onset = 0; } }
        function begin(kind) {
            if (ctx.readOnly) return;
            const seed = ++st.seed * 7919;
            if (kind === "main" && st.trials.length >= 2 * M.BLOCK) { st.trials = []; st.told = false; refresh(); }
            const list = kind === "hick" ? M.HICK_N.flatMap((n, i) => M.hickBlock(n, seed + i)) : M.makeBlock(kind === "practice" ? M.PRACTICE + 1 : M.BLOCK, seed, st.reading).slice(0, kind === "practice" ? M.PRACTICE : M.BLOCK);
            run = {kind, list, k: 0, out: [], ph: "count", t0: now(), onset: 0}; paused = false;
            ctx.hint(""); ctx.sound?.play("click"); buttons();
        }
        function stop() { if (!run) return; run = null; ctx.toast("Seriya dayandırıldı, yarımçıq cavablar sayılmadı.", {}); buttons(); }
        function answer(i, at) {
            press[i] = 1; stage.tween(press, {[i]: 0}, 0.22); ctx.sound?.play("tick", {volume: 0.4});
            if (!run) return;
            if (run.kind === "hick" && run.ph === "fix") { phase("early"); return; }
            if (run.ph !== "stim" || !run.onset) return;
            finish(i, Math.max(0, at - run.onset));
        }
        function finish(key, rt) {
            const t = run.list[run.k], ok = key === t.target && rt >= M.FAST * (run.kind === "hick" ? 0.5 : 1);
            run.out.push(run.kind === "hick" ? [t.n, Math.round(rt), key === t.target ? 1 : 0] : [M.TYPES.findIndex(x => x.id === t.type), Math.round(rt), key === t.target ? 1 : 0]);
            run.last = {ok: key === t.target, late: key < 0, fast: !ok && key === t.target};
            if (key !== t.target) ctx.sound?.play("error", {volume: 0.25});
            phase(run.kind === "practice" || !run.last.ok ? "fb" : "gap");
        }
        function advance() {
            const n = run.k + 1;
            if (n < run.list.length) { const next = run.kind === "hick" && run.list[n].n !== run.list[run.k].n; run.k = n; phase(next ? "step" : "fix"); return; }
            const {kind, out} = run; run = null;
            if (kind === "practice") {
                const good = out.filter(t => t[2]).length; st.view = "practiced"; st.good = good;
                if (good >= 6) ctx.complete?.("practice");
            } else if (kind === "main") {
                st.trials.push(...out); st.view = st.trials.length >= 2 * M.BLOCK ? "results" : "half";
                if (st.view === "results") closeSession();
            } else closeHick(out);
            ctx.sound?.play("ding", {volume: 0.6}); refresh(); buttons(); ctx.changed();
        }
        function closeSession() {
            res = M.analyse(st.trials); const t = res.test;
            table.add([st.reading ? "sözü oxu" : "boyanın rəngi", ...M.TYPES.map(x => (res[x.id].mean ? `${fmt(res[x.id].mean, 0)} ± ${fmt(res[x.id].sd, 0)}` : "—")), fmt(100 * (1 - res.correct), 0), t ? fmt(t.t, 2).replace("-", "−") : "—", t ? pText(t.p) : "—", t ? fmt(t.d, 2).replace("-", "−") : "—"]);
            if (st.reading) return;
            if (res.correct >= 0.85) ctx.complete?.("blocks"); else ctx.toast("Səhvlər 15 %-dən çoxdur. Bir az yavaş, amma dəqiq cavab verib blokları təkrarlayın.", {kind: "warn"});
        }
        function closeHick(out) {
            const mean = M.HICK_N.map(n => { const v = out.filter(t => t[0] === n && t[2] && t[1] >= 100 && t[1] <= LIMIT).map(t => t[1]); return v.length >= 5 ? M.mean(v) : null; });
            const good = out.filter(t => t[2]).length / out.length;
            st.view = "hick"; st.hick = mean;
            if (mean.every(Boolean) && good >= 0.8) ctx.complete?.("hick"); else ctx.toast("Düzgün cavablar 80 %-dən azdır, seriyanı bir də keçin.", {kind: "warn"});
        }
        const pText = p => (p < 0.001 ? "< 0,001" : fmt(p, 3));

        stage.on("update", () => {
            if (!run || paused) return;
            const el = now() - run.t0;
            if (run.ph === "count" && el > 2400) phase("fix");
            else if (run.ph === "step" && el > 1900) phase("fix");
            else if (run.ph === "early" && el > 1100) phase("fix");
            else if (run.ph === "fix" && el > (run.kind === "hick" ? run.list[run.k].wait : FIX)) phase("stim");
            else if (run.ph === "stim" && run.onset && now() - run.onset > LIMIT) finish(-1, LIMIT);
            else if (run.ph === "fb" && el > (run.kind === "practice" ? 520 : 420)) phase("gap");
            else if (run.ph === "gap" && el > GAP) advance();
        });

        // ── monitor ─────────────────────────────────────────────────────
        const rule = () => (st.reading ? "Boyaya baxmayın, SÖZÜN MƏNASINI seçin." : "Sözü oxumayın, BOYASININ RƏNGİNİ seçin.");
        function screen(g) {
            if (run) {
                const t = run.list[run.k], hick = run.kind === "hick", label = hick ? "Reaksiya vaxtı" : run.kind === "practice" ? "Məşq" : `Blok ${st.trials.length ? 2 : 1} / 2`;
                V.progress(g, run.k, run.list.length, `${label} · ${run.k + 1} / ${run.list.length}`);
                if (paused) return V.text(g, "Fasilə", V.cx, V.cy + 14, 40, "#c9d5db", 800);
                if (run.ph === "count" || run.ph === "step") {
                    const many = hick ? t.n : 0;
                    V.text(g, hick ? `${many} seçim` : rule(), V.cx, V.cy - 66, hick ? 34 : 27, "#ffffff", 800);
                    V.text(g, hick ? (many === 1 ? "Kvadrat yanan kimi 1 açarını basın" : `Yanan kvadratın açarını basın: 1–${many}`) : "Barmaqlarınızı 1, 2, 3, 4 düymələrinə qoyun", V.cx, V.cy - 26, 19, "#c9d5db", 500);
                    return V.text(g, String(Math.max(1, 3 - Math.floor((now() - run.t0) / (run.ph === "step" ? 640 : 800)))), V.cx, V.cy + 66, 62, "#ffd98a", 800);
                }
                if (run.ph === "early") return V.text(g, "Tez basdınız, işığı gözləyin", V.cx, V.cy + 12, 30, "#ffd98a", 800);
                if (hick) { V.lights(g, t.n, run.ph === "stim" ? t.target : -1); if (run.ph === "stim" && !run.onset) run.onset = now(); return; }
                if (run.ph === "fix") return V.fixation(g);
                if (run.ph === "stim") { V.word(g, t, st.safe); if (!run.onset) run.onset = now(); return; }
                if (run.ph === "fb") V.verdict(g, run.last.ok, run.last.late);
                return;
            }
            if (st.view === "results" && st.trials.length) return V.results(g, res, {showDiff: st.told, reading: st.reading});
            if (st.view === "hick" && st.hick.some(Boolean)) return V.hickResults(g, st.hick, fit);
            if (st.view === "practiced") return V.card(g, `Məşq bitdi: ${st.good} / ${M.PRACTICE} düzgün`, [st.good >= 6 ? "Qayda aydındır. İndi hər biri 30 sınaqlıq iki əsas blok var." : "Tələsməyin və qaydanı yada salın:", rule(), "Mümkün qədər tez, amma səhvsiz cavab verin."], st.good >= 6 ? "Yandakı «Əsas blok» düyməsini basın" : "«Məşq» düyməsini yenidən basın");
            if (st.view === "half") return V.card(g, "Birinci blok bitdi", ["Gözlərinizi dincəldin, bir neçə dəfə yavaş nəfəs alın.", "İkinci blok eyni qaydadadır, 30 sınaq."], "Hazır olanda yenə «Əsas blok» basın");
            V.card(g, rule(), ["Monitorda bir söz görünəcək, məsələn, sarı boya ilə yazılmış GÖY.", st.reading ? "Bu halda düzgün cavab göydür, çünki söz «göy»dür." : "Bu halda düzgün cavab sarıdır, çünki boya sarıdır.", "Cavab: klaviaturada 1–4 və ya pultdakı açarlar.", "Bütün təcrübə təxminən 2 dəqiqə çəkir."], "Yandakı «Məşq» düyməsi ilə başlayın");
        }
        stage.on("background", g => {
            g.drawImage(V.base, 0, 0, stage.W, stage.H);
            g.save(); g.beginPath(); g.rect(SCREEN.x, SCREEN.y, SCREEN.w, SCREEN.h); g.clip(); screen(g); g.restore();
            const hick = run?.kind === "hick"; V.keys(g, {press, safe: st.safe, active: hick ? run.list[run.k].n : 4, hick});
        });
        const keyAt = p => KEYS.findIndex(k => Math.abs(p.x - k.x) < 58 && Math.abs(p.y - k.y) < 56);
        stage.add({z: 5, cursor: "pointer", hit: p => keyAt(p) >= 0, onPointerDown(p) { answer(keyAt(p), now()); return {move() {}, up() {}}; }});
        function onKey(e) {
            if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
            const tag = e.target?.tagName; if (tag === "TEXTAREA" || (tag === "INPUT" && e.target.type !== "range" && e.target.type !== "checkbox")) return;
            const i = ["1", "2", "3", "4"].indexOf(e.key); if (i < 0) return;
            e.preventDefault(); const at = now(); answer(i, e.timeStamp > 0 && e.timeStamp <= at ? e.timeStamp : at);
        }
        /** Səhifə gizlənəndə vaxt ölçüsü pozulur, ona görə sınaq başdan göstərilir. */
        const restart = () => { if (run && ["fix", "stim", "early"].includes(run.ph)) phase("fix"); };
        document.addEventListener("keydown", onKey); document.addEventListener("visibilitychange", restart);

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "con", label: "Uyğun, orta", unit: "ms", digits: 0, color: "#15803d"}, {id: "inc", label: "Uyğunsuz, orta", unit: "ms", digits: 0, color: "#c2410c"},
            {id: "neu", label: "Neytral, orta", unit: "ms", digits: 0, color: "#475569"}, {id: "err", label: "Səhvlər", unit: "%", digits: 0, color: "#dc2626"},
            {id: "p", label: "p qiyməti"}, {id: "d", label: "Koen d", digits: 2},
            {id: "a", label: "Hik: a", unit: "ms", digits: 0, color: "#0e7490"}, {id: "b", label: "Hik: b", unit: "ms/bit", digits: 0, color: "#0e7490"},
        ]);
        const go = ctx.side.section("Təcrübə"), row = go.row();
        const bP = row.button({label: "Məşq", kind: "primary", onClick: () => begin("practice")}), bM = row.button({label: "Əsas blok", onClick: () => begin("main")});
        const row2 = go.row(), bH = row2.button({label: "Seçim sayı (Hik)", onClick: () => begin("hick")}), bS = row2.button({label: "Dayandır", onClick: stop});
        const mode = go.chips({label: "Nəyi seçirsiniz", value: st.reading ? "read" : "ink", options: [{value: "ink", label: "Boyanın rəngi"}, {value: "read", label: "Sözün mənası"}], onChange: v => { if (run) { mode.set(st.reading ? "read" : "ink"); return; } st.reading = v === "read"; st.trials = []; st.told = false; st.view = "intro"; refresh(); ctx.changed(); }});
        const safeT = go.toggle({label: "Rəngləri seçmək çətindirsə: kontrast palitra və formalar", value: st.safe, onChange: v => { st.safe = v; ctx.changed(); }});
        const look = go.chips({label: "Monitorda göstər", value: "stroop", options: [{value: "stroop", label: "Stroop"}, {value: "hick", label: "Hik"}], onChange: v => { if (!run) st.view = v === "hick" ? (st.hick.some(Boolean) ? "hick" : st.view) : (st.trials.length ? "results" : "intro"); }});
        const ans = ctx.side.section("Nəticəniz");
        const number = v => Number(String(v).replace(/\s/g, "").replace("−", "-").replace(",", "."));
        ans.input({label: "Stroop effekti, ms", placeholder: "uyğunsuz − uyğun", submitLabel: "Yoxla", maxLength: 8, onSubmit(v) {
            if (st.reading || st.trials.length < 2 * M.BLOCK || !res.test) return ctx.toast("Əvvəlcə «Boyanın rəngi» rejimində iki əsas bloku bitirin.", {kind: "warn"});
            const x = number(v); if (!Number.isFinite(x) || v === "") return;
            if (Math.abs(x - res.test.diff) <= 5) { st.told = true; st.view = "results"; ctx.complete?.("effect"); ctx.sound?.play("ding"); refresh(); ctx.changed(); } else ctx.toast("Uyğun gəlmir. Uyğunsuz sınaqların orta vaxtından uyğun sınaqların orta vaxtını çıxın.", {kind: "warn"});
        }});
        ans.input({label: "8 seçim üçün proqnoz, ms", placeholder: "a + b · log₂8", submitLabel: "Yoxla", maxLength: 8, onSubmit(v) {
            if (!fit) return ctx.toast("Əvvəlcə «Seçim sayı (Hik)» seriyasını bitirin.", {kind: "warn"});
            const x = number(v); if (!Number.isFinite(x) || v === "") return;
            if (Math.abs(x - fit.a - 3 * fit.b) <= 30) { ctx.complete?.("predict"); ctx.sound?.play("ding"); } else ctx.toast("Uyğun gəlmir. log₂8 = 3, yəni RT = a + 3b.", {kind: "warn"});
        }});
        const pick = {proof: null, size: null};
        ans.chips({label: "Fərqə statistik sübut varmı?", value: null, options: [{value: "yes", label: "Var, p < 0,05"}, {value: "no", label: "Kifayət deyil"}], onChange: v => { pick.proof = v; }});
        ans.chips({label: "Effektin ölçüsü |d|", value: null, options: [{value: "small", label: "kiçik, < 0,5"}, {value: "medium", label: "orta, 0,5–0,8"}, {value: "large", label: "böyük, ≥ 0,8"}], onChange: v => { pick.size = v; }});
        ans.button({label: "Nəticəni yoxla", onClick() {
            if (st.reading || st.trials.length < 2 * M.BLOCK || !res.test) return ctx.toast("Əvvəlcə «Boyanın rəngi» rejimində iki əsas bloku bitirin.", {kind: "warn"});
            if (!pick.proof || !pick.size) return ctx.toast("Hər iki suala cavab seçin.", {kind: "warn"});
            const t = res.test; if ((pick.proof === "yes") !== (t.p < 0.05) || pick.size !== M.sizeClass(t.d)) return ctx.toast("Uyğun gəlmir: p qiymətini 0,05 ilə, |d|-ni 0,5 və 0,8 ilə müqayisə edin.", {kind: "warn"});
            ctx.complete?.("verdict"); ctx.sound?.play("ding");
            ctx.toast(`Fərqin 95 % etibar intervalı: ${fmt(t.lo, 0).replace("-", "−")} … ${fmt(t.hi, 0).replace("-", "−")} ms.`, {});
        }});
        ctx.side.section("Məxfilik").note("Reaksiya vaxtlarınız yalnız sizin öz saxlanmış işinizdə qalır. Bu, tədris təcrübəsidir, diaqnostik test deyil.");
        ctx.side.section("Necə işləyir").note("Oxumaq o qədər avtomatikdir ki, sözün mənası boyanın rəngini seçməyə qarışır. Vaxt stimulun çəkildiyi kadrdan basılmaya qədər sayılır, ekran və klaviatura ona 10–50 ms əlavə edə bilər, amma bu bütün şərtlərdə eynidir. Orta vaxta yalnız 200–2500 ms arası düzgün cavablar girir. Uelç testi sizin sınaqlarınızı müqayisə edir, yəni nəticə yalnız sizə aiddir. Hik qanunu: RT = a + b·log₂n.", "key");

        const table = ctx.bottom.table({columns: ["Tapşırıq", "Uyğun, ms", "Neytral, ms", "Uyğunsuz, ms", "Səhv, %", "t", "p", "Koen d"], empty: "Hələ tam seriya yoxdur. Hər iki blok bitəndə nəticə bura yazılır (orta ± SD)."});
        if (Array.isArray(saved.rows)) table.load(saved.rows.slice(-30));
        const seq = ctx.bottom.chart({title: "Sınaqdan sınağa reaksiya vaxtı", x: {label: "sınaq", min: 0, max: 60}, y: {label: "ms", min: 0, max: 1600}, series: M.TYPES.map(t => ({id: t.id, color: t.color, type: "dots"}))});
        seq.el.append(ctx.bottom.legend(M.TYPES.map(t => ({label: t.name, color: t.color}))).el);
        const acc = ctx.bottom.chart({title: "Sürət və dəqiqlik", x: {label: "orta vaxt, ms", min: 300, max: 1500}, y: {label: "səhv, %", min: 0, max: 40}, series: M.TYPES.map(t => ({id: t.id, color: t.color, type: "dots"}))});
        acc.el.append(ctx.bottom.legend(M.TYPES.map(t => ({label: t.name, color: t.color}))).el);

        function buttons() { const on = !!run; bP.disable(on); bM.disable(on); bH.disable(on); bS.disable(!on); bM.setLabel(st.trials.length === M.BLOCK ? "Əsas blok 2" : "Əsas blok"); }
        function refresh() {
            res = M.analyse(st.trials); const pts = M.HICK_N.map((n, i) => [n, st.hick[i]]).filter(p => p[1]); fit = pts.length === 3 ? M.hickFit(pts) : null;
            const full = st.trials.length >= 2 * M.BLOCK, t = full ? res.test : null;
            for (const x of M.TYPES) { read.set(x.id, full && res[x.id].mean ? res[x.id].mean : "—"); seq.set(x.id, st.trials.map((q, i) => [i + 1, q[1], q[0]]).filter(q => M.TYPES[q[2]].id === x.id).map(q => [q[0], q[1]])); acc.set(x.id, full && res[x.id].mean ? [[res[x.id].mean, 100 * res[x.id].err]] : []); }
            seq.axes(null, {max: Math.max(1200, ...st.trials.map(q => q[1])) + 100}); if (full) { const m = M.TYPES.map(x => res[x.id].mean || 700); acc.axes({min: Math.floor(Math.min(...m) / 100) * 100 - 100, max: Math.ceil(Math.max(...m) / 100) * 100 + 100}, null); }
            read.set("err", full ? 100 * (1 - res.correct) : "—"); read.set("p", t ? pText(t.p) : "—"); read.set("d", t ? t.d : "—"); read.set("a", fit ? fit.a : "—"); read.set("b", fit ? fit.b : "—");
            mode.set(st.reading ? "read" : "ink"); safeT.set(st.safe); look.set(st.view === "hick" ? "hick" : "stroop");
        }
        refresh(); buttons();
        if (!ctx.saved) ctx.hint("Sizin beyniniz üzərində təcrübə: «Məşq» basın və boyanın rəngini seçin.");
        return {
            save: () => ({reading: st.reading, safe: st.safe, trials: st.trials, hick: st.hick, told: st.told, seed: st.seed, rows: table.rows()}),
            reset() { run = null; Object.assign(st, {reading: false, safe: false, trials: [], hick: [null, null, null], view: "intro", told: false}); table.clear(); refresh(); buttons(); },
            onPause(p) { paused = !!p; if (!paused) restart(); },
            destroy() { run = null; document.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", restart); },
        };
    },
};
