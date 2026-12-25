// Dilçilik · Korpus və Zipf qanunu. Mətnin sözləri sayılır, bankalara düşür; Zipf xətti, lüğət zənginliyi, konkordans,
// təxmini kök qrupları, üslub göstəriciləri və sirli mətnin üslubunu tapmaq (sadələşdirilmiş Börrouz Deltası).
import * as M from "./corpus_model.js";
import {MYSTERY, TEXTS} from "./corpus_texts.js";
import {JAR, JARS, PAGE, createScene, jarX, wrap} from "./corpus_scene.js";

const SOURCES = [...TEXTS, {id: "all", name: "Üçü birlikdə", title: "Üç hazır mətn birlikdə", color: "#5f6b73", text: TEXTS.map(t => t.text).join("\n\n")}, {id: "own", name: "Öz mətnim", title: "Öz mətniniz", color: "#8a5a9a", text: ""},
    ...MYSTERY.map(m => ({...m, title: m.name + ": müəllif üslubu naməlum", color: "#7a6a4a"}))];
const VIEWS = [{value: "zipf", label: "Zipf"}, {value: "style", label: "Üslub"}, {value: "letters", label: "Hərflər"}, {value: "delta", label: "Delta"}];

export default {
    id: "corpus",
    title: "Korpus və Zipf qanunu",
    goal: "Mətnin sözlərini sayıb Zipf qanununu, lüğət zənginliyini və üslubun «barmaq izini» tapın, sirli mətnin hansı üslubda yazıldığını hesablama ilə müəyyən edin.",
    width: 1200, height: 720,
    tasks: [
        {id: "count", text: "Üç hazır mətnin (elmi, hekayə, rəsmi) hamısının sözlərini sayın"},
        {id: "hapax", text: "Sayılmış mətndə yalnız bir dəfə işlənən sözlər lüğətin neçə faizidir? Hesablayıb ±0,5 dəqiqliklə yazın"},
        {id: "repeat", text: "Üç hazır mətndən hansının lüğəti ən çox təkrarlanır (MATTR ən kiçikdir)? Üçünü də sayıb seçin"},
        {id: "forms", text: "Mətndə ən azı üç müxtəlif şəkilçili forması olan söz tapıb üzərinə klikləyin və jurnala yazın"},
        {id: "own", text: "Öz mətninizi (ən azı 150 söz) yapışdırıb sayın və onun Zipf xəttinin α əmsalını alın"},
        {id: "mystery", text: "Üç sirli mətnin hər birini sayın, Delta sütunlarına əsasən üslubunu düzgün seçin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt} = kit, V = createScene(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const ids = SOURCES.map(s => s.id), pen = document.createElement("canvas").getContext("2d");
        const st = {id: ids.includes(sv.id) ? sv.id : "science", view: VIEWS.some(v => v.value === sv.view) ? sv.view : "zipf", other: TEXTS.some(t => t.id === sv.other) ? sv.other : "story", own: typeof sv.own === "string" ? sv.own.slice(0, M.SAVE_CHARS) : "",
            done: Array.isArray(sv.done) ? sv.done.filter(d => ids.includes(d)) : [], solved: Array.isArray(sv.solved) ? sv.solved.filter(d => MYSTERY.some(m => m.id === d)) : [], word: null, scroll: 0, run: null};
        const cache = new Map(), src = id => SOURCES.find(s => s.id === id);
        function data(id) {
            if (!cache.has(id)) { const a = M.analyse(id === "own" ? st.own : src(id).text); cache.set(id, {a, lines: wrap(pen, a.src, PAGE.R - PAGE.L), l: M.letters(a.words)}); }
            return cache.get(id);
        }
        const ref = M.reference(TEXTS.map(t => data(t.id).a));
        if (!st.own) st.done = st.done.filter(d => d !== "own");
        const isDone = id => st.done.includes(id), allThree = () => TEXTS.every(t => isDone(t.id)), maxScroll = () => Math.max(0, data(st.id).lines.length * PAGE.lh - (PAGE.B - PAGE.T + 14));
        let fly = [], jars = [];

        function choose(id) { st.id = id; st.run = null; st.word = null; st.scroll = 0; fly = []; if (MYSTERY.some(m => m.id === id)) st.view = "delta"; else if (st.view === "delta") st.view = "zipf"; sync(); }
        function startCount() {
            const {a} = data(st.id); if (!a.n) return ctx.toast("Əvvəlcə öz mətninizi aşağıdakı xanaya yapışdırıb «Əlavə et» basın.", {kind: "warn"});
            st.run = {k: 0, speed: Math.max(45, a.n / 9), live: new Map(), next: 0}; st.scroll = 0; fly = []; ctx.hint(""); ctx.sound?.play("click"); sync();
        }
        function finished() {
            const id = st.id, {a} = data(id); st.run = null; if (!isDone(id)) st.done.push(id);
            table.add([src(id).name, String(a.n), String(a.types), fmt(a.mattr, 3), fmt(a.wordLen, 1), fmt(a.sentLen, 1), a.zipf ? fmt(a.zipf.alpha, 2) : "—"]);
            ctx.sound?.play("ding", {volume: 0.6}); if (allThree()) ctx.complete?.("count");
            if (id === "own") { if (a.n >= 150 && a.zipf) ctx.complete?.("own"); else ctx.toast(`Mətndə ${a.n} söz var. Zipf xətti üçün ən azı 150 söz lazımdır.`, {kind: "warn"}); }
            sync(); ctx.changed();
        }
        function pick(w) {
            if (!w) return; st.word = w; const {a} = data(st.id), fam = M.family(a.freq, w); ctx.sound?.play("tick", {volume: 0.4});
            kwT.clear(); for (const k of M.kwic(a, w).slice(0, 14).reverse()) kwT.add([k.left, k.key, k.right]);
            famN.set(`«${w}»: ${a.freq.find(f => f.w === w)?.n || 0} dəfə. Eyni kökə oxşar formalar: ${fam.map(f => `${f.w} (${f.n})`).join(", ")}.`); wordB.disable(false);
        }

        stage.on("update", dt => {
            const r = st.run; for (const f of fly) f.t += dt / f.d; if (fly.length) fly = fly.filter(f => f.t < 1);
            if (!r || !dt) return; const {a, lines} = data(st.id), to = Math.min(a.n, r.k + r.speed * dt);
            for (let k = Math.floor(r.k); k < Math.floor(to); k++) {
                const w = a.tokens[k].w, j = jars.indexOf(w); r.live.set(w, (r.live.get(w) || 0) + 1);
                if (fly.length < 34 && (j >= 0 || k % 5 === 0)) { const s = V.tokenSpot(pen, k, {a, lines, scroll: st.scroll}); if (s.y > PAGE.y + 40 && s.y < PAGE.B + 10) fly.push({w: a.tokens[k].w, x: s.x + 20, y: s.y, tx: j >= 0 ? jarX(j) + JAR.w / 2 : s.x + 190, ty: j >= 0 ? JAR.y + 12 : s.y - 60, jar: j, t: 0, d: j >= 0 ? 0.85 : 0.5}); if (j >= 0 && r.next < stage.time) { ctx.sound?.play("tick", {volume: 0.15}); r.next = stage.time + 0.09; } }
            }
            r.k = to; const here = V.tokenSpot(pen, Math.min(a.n - 1, Math.floor(to)), {a, lines, scroll: 0}).line * PAGE.lh; st.scroll += (Math.max(0, Math.min(maxScroll(), here - 230)) - st.scroll) * Math.min(1, dt * 4); posS.set(maxScroll() ? 100 * st.scroll / maxScroll() : 0);
            if (r.k >= a.n) finished();
        });
        stage.on("background", g => {
            const {a, lines, l} = data(st.id), s = src(st.id), done = isDone(st.id) && !st.run, r = st.run, o = TEXTS.find(t => t.id === st.other), cmp = o.id !== st.id && isDone(o.id) ? o : null;
            g.drawImage(V.base, 0, 0, stage.W, stage.H);
            if (a.n) V.page(g, {a, lines, scroll: st.scroll, jars, selected: st.word, upto: r ? Math.floor(r.k) : done ? a.n : 0, title: s.title});
            else { g.textAlign = "center"; g.fillStyle = "#5d4a30"; g.font = kit.draw.font(17, 600); ["Bura sizin mətniniz gələcək.", "Yandakı «Öz mətniniz» xanasına", "yapışdırın və «Əlavə et» basın."].forEach((t, i) => g.fillText(t, PAGE.x + PAGE.w / 2, 330 + i * 28)); }
            const count = w => (r ? r.live.get(w) || 0 : done ? a.freq.find(f => f.w === w).n : 0), max = a.freq[0]?.n || 1;
            for (let i = 0; i < JARS; i++) { const w = r || done ? jars[i] : null; V.jar(g, i, w, w ? count(w) : 0, max, w && w === st.word); }
            if (!done) V.empty(g, r ? "Sözlər sayılır…" : "Ölçü lövhəsi", r ? `${Math.floor(r.k)} söz, ${r.live.size} müxtəlif` : "«Sözləri say» basın: nəticə burada çəkiləcək");
            else if (st.view === "zipf") V.zipfPlot(g, {freq: a.freq, zipf: a.zipf, selected: st.word, color: s.color, n: a.n});
            else if (st.view === "style") V.radarPlot(g, {a, color: s.color, name: s.name}, cmp && {a: data(cmp.id).a, color: cmp.color, name: cmp.name});
            else if (st.view === "letters") V.letterPlot(g, {l, color: s.color}, cmp && {l: data(cmp.id).l, color: cmp.color, name: cmp.name});
            else if (!allThree()) V.empty(g, "Delta: üslub fərqi", "Müqayisə üçün əvvəl üç hazır mətnin hamısını sayın");
            else V.deltaPlot(g, s.name, M.delta(a.words, ref).map((v, i) => ({v, name: TEXTS[i].name, color: TEXTS[i].color})));
            for (const f of fly) V.flyer(g, f);
        });

        // vərəq: klik — söz, sürükləmə — mətnin yeri
        const inPage = p => p.x > PAGE.x && p.x < PAGE.x + PAGE.w && p.y > PAGE.y + 42 && p.y < PAGE.y + PAGE.h;
        stage.add({z: 3, cursor: "pointer", hit: p => inPage(p) && !st.run, onPointerDown(p) {
            const s0 = st.scroll; let moved = false;
            return {move(q) { if (Math.abs(q.y - p.y) > 5) moved = true; if (moved) { st.scroll = Math.max(0, Math.min(maxScroll(), s0 + p.y - q.y)); posS.set(maxScroll() ? 100 * st.scroll / maxScroll() : 0); } }, up() { if (moved) return; if (!isDone(st.id)) return void ctx.toast("Əvvəlcə sözləri sayın.", {}); const {a, lines} = data(st.id); pick(V.tokenAt(pen, p, {a, lines, scroll: st.scroll})); }};
        }});
        const jarAt = p => (p.y > JAR.y && p.y < JAR.y + JAR.h + 66 ? jars.findIndex((_, i) => p.x > jarX(i) - 4 && p.x < jarX(i) + JAR.w + 4) : -1);
        stage.add({z: 4, cursor: "pointer", hit: p => isDone(st.id) && !st.run && jarAt(p) >= 0, onClick(p) { const i = jarAt(p); if (i >= 0) pick(jars[i]); }});

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "n", label: "Sözlərin sayı", digits: 0, color: "#2f7fb5"}, {id: "v", label: "Lüğət (müxtəlif)", digits: 0, color: "#2f7fb5"}, {id: "h", label: "Bir dəfə işlənən", digits: 0, color: "#b45309"}, {id: "m", label: "MATTR", digits: 3, color: "#3f7a3a"},
            {id: "wl", label: "Söz uzunluğu", unit: "hərf", digits: 1}, {id: "sl", label: "Cümlə uzunluğu", unit: "söz", digits: 1}, {id: "al", label: "Zipf α", digits: 2, color: "#b3402b"}, {id: "r2", label: "R²", digits: 2, color: "#b3402b"},
        ]);
        const go = ctx.side.section("Mətn"), goB = go.button({label: "Sözləri say", kind: "primary", onClick: startCount});
        const srcC = go.chips({label: "Mənbə", value: st.id, options: SOURCES.map(s => ({value: s.id, label: s.name})), onChange: v => { choose(v); ctx.changed(); }});
        const viewC = go.chips({label: "Lövhədə", value: st.view, options: VIEWS, onChange: v => { st.view = v; ctx.changed(); }});
        const othC = go.chips({label: "Müqayisə et", value: st.other, options: TEXTS.map(t => ({value: t.id, label: t.name})), onChange: v => { st.other = v; if (!isDone(v)) ctx.toast("Müqayisə üçün həmin mətni də sayın.", {}); ctx.changed(); }});
        const posS = go.slider({label: "Mətnin yeri", min: 0, max: 100, step: 1, value: 0, unit: "%", digits: 0, onInput: v => { if (!st.run) st.scroll = maxScroll() * v / 100; }});
        const wr = ctx.side.section("Seçilmiş söz"), famN = wr.note("Sayılmış mətndə istənilən sözə və ya bankaya klikləyin."), wordB = wr.button({label: "Sözü jurnala yaz", onClick() {
            if (!st.word) return; const {a} = data(st.id), fam = M.family(a.freq, st.word); words.add([st.word, src(st.id).name, String(a.freq.find(f => f.w === st.word).n), fam.map(f => f.w).join(", ")]); ctx.sound?.play("click"); ctx.changed();
            if (fam.length >= 3) { ctx.complete?.("forms"); ctx.sound?.play("ding"); } else ctx.toast("Bu sözün mətndə üç müxtəlif forması yoxdur, başqasını yoxlayın.", {});
        }});
        const own = ctx.side.section("Öz mətniniz"), ownI = own.input({label: "Mətni yapışdırın (40 000 işarəyədək)", placeholder: "istənilən Azərbaycan mətni", submitLabel: "Əlavə et", maxLength: M.MAX_CHARS, mono: false, onSubmit(v) {
            if (v.length < 20) return ctx.toast("Mətn çox qısadır.", {kind: "warn"}); st.own = v; cache.delete("own"); st.done = st.done.filter(d => d !== "own"); choose("own"); ownI.set(""); ctx.toast(`${data("own").a.n} söz əlavə olundu. İndi «Sözləri say» basın.`, {}); ctx.changed();
        }});
        /** Bir sətirlik xana sətir sonlarını silir və sözləri bitişdirir, ona görə onları boşluğa çeviririk. */
        function onPaste(e) { const t = e.clipboardData?.getData("text"); if (!t || !/[\r\n]/.test(t)) return; e.preventDefault(); const i = ownI.input, a = i.selectionStart ?? 0, b = i.selectionEnd ?? a; i.setRangeText(t.replace(/\s+/g, " ").slice(0, M.MAX_CHARS - i.value.length + b - a), a, b, "end"); }
        ownI.input?.addEventListener("paste", onPaste);
        own.note("Mətn heç yerə göndərilmir. Öz saxlanışınızda yalnız ilk 8 000 işarə qalır.");
        const ans = ctx.side.section("Nəticəniz"), number = v => Number(String(v).replace(/[\s%]/g, "").replace(",", "."));
        ans.input({label: "Bir dəfə işlənən sözlərin lüğətdə payı, %", placeholder: "bir dəfəlik / lüğət · 100", submitLabel: "Yoxla", maxLength: 8, onSubmit(v) {
            if (!isDone(st.id)) return ctx.toast("Əvvəlcə bu mətnin sözlərini sayın.", {kind: "warn"}); const x = number(v); if (!Number.isFinite(x) || v === "") return;
            if (Math.abs(x - 100 * data(st.id).a.hapaxShare) <= 0.5) { ctx.complete?.("hapax"); ctx.sound?.play("ding"); ctx.changed(); } else ctx.toast("Uyğun gəlmir. Bir dəfə işlənənlərin sayını bütün sözlərə yox, lüğətin həcminə bölün.", {kind: "warn"});
        }});
        ans.chips({label: "Lüğəti ən çox təkrarlanan mətn", value: null, options: TEXTS.map(t => ({value: t.id, label: t.name})), onChange(v) {
            if (!allThree()) return ctx.toast("Əvvəlcə üç mətnin hamısını sayın və MATTR qiymətlərini müqayisə edin.", {kind: "warn"});
            const min = Math.min(...TEXTS.map(t => data(t.id).a.mattr)); if (data(v).a.mattr === min) { ctx.complete?.("repeat"); ctx.sound?.play("ding"); ctx.changed(); } else ctx.toast("Bu mətnin MATTR qiyməti ən kiçik deyil, jurnala baxın.", {kind: "warn"});
        }});
        ans.chips({label: "Açıq sirli mətnin üslubu", value: null, options: TEXTS.map(t => ({value: t.id, label: t.name})), onChange(v) {
            const m = MYSTERY.find(x => x.id === st.id); if (!m) return ctx.toast("Əvvəlcə mənbə kimi sirli mətnlərdən birini seçin.", {kind: "warn"});
            if (!isDone(m.id) || !allThree()) return ctx.toast("Əvvəlcə üç hazır mətni və bu sirli mətni sayın.", {kind: "warn"});
            if (v !== m.answer) { st.solved = st.solved.filter(x => x !== m.id); return ctx.toast("Uyğun gəlmir. Delta sütunlarından ən qısasına baxın.", {kind: "warn"}); }
            if (!st.solved.includes(m.id)) st.solved.push(m.id); ctx.sound?.play("ding"); if (st.solved.length === MYSTERY.length) ctx.complete?.("mystery"); else ctx.toast(`${m.name}: düzgündür. Qalıb: ${MYSTERY.length - st.solved.length}.`, {}); ctx.changed();
        }});
        ctx.side.section("Necə işləyir").note("Zipf qanunu: r-ci yerdəki sözün tezliyi təxminən C / r^α. Böyük korpusda α 1-ə yaxındır, belə qısa mətnlərdə isə 0,4–0,6 çıxır; xətt ən azı iki dəfə işlənən sözlərə çəkilir. MATTR 50 sözlük pəncərələrdə müxtəlif sözlərin orta payıdır. Kök qrupları lüğətsiz, yalnız şəkilçi kəsməklə tapılır, ona görə səhv ola bilər. Delta köməkçi sözlərin (və, ki, isə, mən…) tezliklərini müqayisə edir; burada etalon cəmi üç mətndir, real tədqiqatda minlərlə səhifə götürülür. Mətnlər bu laboratoriya üçün yazılıb.", "key");

        const table = ctx.bottom.table({columns: ["Mətn", "Sözlər", "Lüğət", "MATTR", "Söz, hərf", "Cümlə, söz", "Zipf α"], empty: "Jurnal boşdur. Sayılan hər mətn bura yazılır."});
        const kwT = ctx.bottom.table({columns: ["Soldan", "Söz", "Sağdan"], empty: "Konkordans: sözə klikləyin, onun bütün işlənmələri kontekstlə burada görünəcək."});
        const words = ctx.bottom.table({columns: ["Söz", "Mətn", "Dəfə", "Oxşar formalar"], empty: "Jurnala yazılmış söz yoxdur."});
        if (Array.isArray(sv.rows)) table.load(sv.rows.slice(-30)); if (Array.isArray(sv.words)) words.load(sv.words.slice(-30));
        const grow = ctx.bottom.chart({title: "Lüğətin artması (Hips əyrisi)", x: {label: "oxunan sözlər", min: 0, max: 300}, y: {label: "müxtəlif sözlər", min: 0, max: 220}, series: TEXTS.map(t => ({id: t.id, color: t.color}))});
        grow.el.append(ctx.bottom.legend(TEXTS.map(t => ({label: t.name, color: t.color}))).el);
        const top = ctx.bottom.chart({title: "Ən çox işlənən 12 söz", x: {label: "sözün yeri", min: 0, max: 16}, y: {label: "dəfə", min: 0, max: 12}, series: [{id: "f", color: "#2f7fb5", type: "bar"}]});

        function sync() {
            const {a} = data(st.id), done = isDone(st.id) && !st.run; jars = a.freq.slice(0, JARS).map(f => f.w);
            const set = (id, v) => read.set(id, done && v != null ? v : "—"); set("n", a.n); set("v", a.types); set("h", a.hapax); set("m", a.mattr); set("wl", a.wordLen); set("sl", a.sentLen); set("al", a.zipf?.alpha); set("r2", a.zipf?.r2);
            srcC.set(st.id); viewC.set(st.view); othC.set(st.other); goB.disable(!!st.run); wordB.disable(!st.word); posS.set(maxScroll() ? 100 * st.scroll / maxScroll() : 0); if (!st.word) { famN.set("Sayılmış mətndə istənilən sözə və ya bankaya klikləyin."); kwT.clear(); }
            for (const t of TEXTS) { if (!isDone(t.id)) { grow.set(t.id, []); continue; } const w = data(t.id).a.words, seen = new Set(), pts = [[0, 0]]; w.forEach((x, i) => { seen.add(x); if (i % 6 === 5) pts.push([i + 1, seen.size]); }); grow.set(t.id, pts); }
            top.axes(null, {max: Math.max(4, done ? Math.ceil(a.freq[0].n * 1.15 / 4) * 4 : 12)}); top.set("f", done ? a.freq.slice(0, 12).map((f, i) => [i + 1, f.n]) : []);
        }
        sync();
        if (!ctx.saved) ctx.hint("«Sözləri say» basın: sözlər vərəqdən qalxıb bankalara düşəcək.");
        return {
            save: () => ({id: st.id, view: st.view, other: st.other, own: st.own.slice(0, M.SAVE_CHARS), done: st.done, solved: st.solved, rows: table.rows(), words: words.rows()}),
            reset() { Object.assign(st, {own: "", done: [], solved: [], other: "story", view: "zipf"}); cache.delete("own"); table.clear(); words.clear(); choose("science"); },
            destroy() { ownI.input?.removeEventListener("paste", onPaste); },
        };
    },
};
