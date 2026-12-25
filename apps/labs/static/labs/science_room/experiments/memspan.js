// Psixologiya · Yaddaş laboratoriyası. Dörd təcrübə: söz siyahısı (mövqe əyrisi), rəqəm diapazonu, Sternberq axtarışı,
// unutma əyrisi və aralıqlı təkrar. İştirakçı tələbənin özüdür, nəticələr yalnız öz saxlanışında qalır.
import * as M from "./memspan_model.js";
import {GRAPH, buttonBox, createScene, dayX} from "./memspan_scene.js";

const MODES = [{value: "list", label: "Söz siyahısı"}, {value: "span", label: "Rəqəm diapazonu"}, {value: "search", label: "Yaddaşda axtarış"}, {value: "forget", label: "Unutma əyrisi"}];
const PLAN0 = [2, 5, 8];

export default {
    id: "memspan",
    title: "Yaddaş laboratoriyası",
    goal: "Öz yaddaşınızı ölçün: siyahının hansı sözləri qalır, neçə rəqəm saxlanır, yaddaşda axtarış nə qədər çəkir və nə vaxt təkrar etmək sərfəlidir.",
    width: 1200, height: 720,
    tasks: [
        {id: "recall", text: "İki söz siyahısını dərhal xatırlayın, hər birində 15 sözdən ən azı 5-ni düzgün yazın"},
        {id: "recency", text: "Geri sayma ilə bir siyahı keçin (ən azı 3 düzgün söz) və qısa müddətli yaddaş boşalanda siyahının hansı hissəsinin itdiyini seçin"},
        {id: "span", text: "Rəqəm diapazonunuzu həm düzünə, həm də tərsinə sona qədər ölçün (hər birində ən azı 3 rəqəm)"},
        {id: "search", text: "Yaddaşda axtarışın 24 sınağını ən azı 85 % düzgün bitirin və bir elementə düşən vaxtı ±5 ms dəqiqliklə hesablayıb yazın"},
        {id: "half", text: "Təkrar olmasa materialın yarısının neçə günə unudulduğunu möhkəmlik S-dən hesablayın (±0,1 gün)"},
        {id: "plan", text: "S = 2 gün üçün üç təkrarı 0–20-ci günlərə elə düzün ki, 40-cı gündəki imtahanda materialın ən azı 60 %-i qalsın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const okNum = (v, a, b, d) => (Number.isFinite(v) && v >= a && v <= b ? v : d);
        const st = {mode: MODES.some(m => m.value === sv.mode) ? sv.mode : "list", distract: sv.distract === true, back: sv.back === true, seed: Number.isInteger(sv.seed) ? sv.seed : Math.floor(Math.random() * 1e6),
            now: M.cleanLists(sv.now), late: M.cleanLists(sv.late), good: Number.isInteger(sv.good) ? sv.good : 0, fwd: okNum(sv.fwd, 0, 12, 0), bwd: okNum(sv.bwd, 0, 12, 0), fit: null,
            days: Array.isArray(sv.days) && sv.days.length === 3 && sv.days.every(d => Number.isFinite(d) && d >= 0 && d <= M.LAST) ? sv.days.slice().sort((a, b) => a - b) : PLAN0.slice(), s0: okNum(sv.s0, 1, 5, M.S0), day: 0, play: false, hot: null};
        let trials = Array.isArray(sv.trials) ? sv.trials.filter(t => Array.isArray(t) && M.SIZES.includes(t[0]) && Number.isFinite(t[1]) && (t[2] === 0 || t[2] === 1)).slice(0, 24) : [];
        st.fit = trials.length === 24 ? M.searchFit(trials) : null;
        const D = Array.from({length: M.LIST}, () => ({glow: 0, open: 0, word: "", tone: "", label: null})), clearD = () => D.forEach(d => Object.assign(d, {glow: 0, open: 0, word: "", tone: "", label: null}));
        let run = null, paused = false, clock = 0, used = [], down = -1, msg = null;
        const phase = name => { run.ph = name; clock = 0; run.onset = 0; };

        // ── başlanğıc ─────────────────────────────────────────────────────
        function start() {
            if (ctx.readOnly) return;
            clearD(); msg = null; ctx.hint(""); ctx.sound?.play("click"); const seed = ++st.seed * 6151;
            if (st.mode === "list") { const list = M.makeList(seed, used); used = list; run = {kind: "list", list, k: 0, hit: Array(M.LIST).fill(0), wrong: 0, count: M.countdown(seed), q: 0, qOk: 0}; phase("ready"); }
            else if (st.mode === "span") { run = {kind: "span", s: M.spanStart(), back: st.back}; nextSpan(); }
            else if (st.mode === "search") { run = {kind: "search", list: M.sternberg(seed), k: 0, out: []}; phase("ready"); }
            else { st.day = 0; st.play = true; }
            sync();
        }
        function stop() { if (!run && !st.play) return; run = null; st.play = false; clearD(); msg = null; sync(); }
        function nextSpan() { run.seq = M.digits(run.s.len, ++st.seed * 31); run.k = 0; clearD(); phase("ready"); ans.set(""); }

        // ── vaxt axını ────────────────────────────────────────────────────
        stage.on("update", (dt, real) => {
            if (paused) return; const dtR = Math.min(0.1, real ?? dt); clock += dtR * 1000;
            for (const d of D) if (run?.kind !== "span" && !d.hold) d.glow = Math.max(0, d.glow - dtR * 0.9);
            if (st.play) { const before = st.day; st.day = Math.min(M.EXAM, st.day + dtR * 5); if (st.days.some(d => d > before && d <= st.day)) ctx.sound?.play("tick"); if (st.day >= M.EXAM) { st.play = false; examDay(); } dayS.set(st.day); }
            if (!run) return;
            if (run.kind === "list") tickList(); else if (run.kind === "span") tickSpan(); else tickSearch();
        });
        function tickList() {
            if (run.ph === "ready" && clock > 1800) { phase("show"); light(0); }
            else if (run.ph === "show" && clock > M.WORD_MS) { clock -= M.WORD_MS; if (++run.k < M.LIST) light(run.k); else { phase(st.distract ? "count" : "recall"); sync(); if (!st.distract) focus(); } }
            else if (run.ph === "count" && clock > M.DISTRACT_MS) { phase("recall"); sync(); focus(); }
        }
        const light = k => { D[k].glow = 1; ctx.sound?.play("tick", {volume: 0.2}); };
        const focus = () => { if (matchMedia("(pointer: fine)").matches) ans.focus?.(); };
        function tickSpan() {
            if (run.ph === "ready" && clock > 1100) phase("show");
            else if (run.ph === "show") { const k = Math.floor(clock / 900); if (k >= run.seq.length) { phase("answer"); sync(); focus(); } else if (k !== run.lit) { run.lit = k; ctx.sound?.play("tick", {volume: 0.25}); } D.forEach((d, i) => { d.glow = run.ph === "show" && i === k ? 1 : i < run.seq.length ? 0.35 : 0; d.label = i < run.seq.length ? "·" : ""; }); }
            else if (run.ph === "shown" && clock > 1900) { if (run.s.over) endSpan(); else { nextSpan(); sync(); } }
        }
        function tickSearch() {
            const t = run.list[run.k];
            if (run.ph === "ready" && clock > 1500) phase("set");
            else if (run.ph === "set" && clock > 500 * t.n + 200) phase("hold");
            else if (run.ph === "hold" && clock > 900) phase("probe");
            else if (run.ph === "fb" && clock > 650) { if (++run.k < run.list.length) phase("set"); else endSearch(); }
            if (run?.ph === "set") { const k = Math.floor(clock / 500); D.forEach((d, i) => { if (i === k && i < t.n) d.glow = 1; }); }
        }

        // ── cavablar ──────────────────────────────────────────────────────
        function submit(text) {
            if (!run) return ctx.toast("Əvvəlcə «Başla» basın.", {kind: "warn"});
            if (run.kind === "list" && run.ph === "recall") {
                for (const w of M.splitWords(text)) {
                    const k = M.matchWord(w, run.list);
                    if (k < 0) { run.wrong++; ctx.sound?.play("error", {volume: 0.25}); run.last = `«${w}» siyahıda yox idi`; } else if (run.hit[k]) run.last = `«${run.list[k]}» artıq yazılıb`; else { run.hit[k] = 1; D[k].word = run.list[k]; D[k].tone = "ok"; stage.tween(D[k], {open: 1}, 0.45); ctx.sound?.play("pop", {volume: 0.5}); run.last = `«${run.list[k]}» tapıldı`; }
                }
                ans.set(""); if (run.hit.every(Boolean)) endList(); return;
            }
            if (run.kind === "span" && run.ph === "answer") {
                if (!/\d/.test(text)) return; const ok = M.digitsRight(run.seq, text, run.back), want = run.back ? run.seq.slice().reverse() : run.seq, got = text.replace(/\D/g, "");
                want.forEach((v, i) => { D[i].label = String(v); D[i].tone = got[i] === String(v) ? "ok" : "bad"; D[i].glow = got[i] === String(v) ? 0.8 : 0; });
                run.s = M.spanStep(run.s, ok); run.ok = ok; ans.set(""); ctx.sound?.play(ok ? "ding" : "error", {volume: 0.4}); phase("shown"); sync();
            }
        }
        function endList() {
            const n = run.hit.reduce((a, b) => a + b, 0), kind = st.distract ? "late" : "now", t = M.thirds(run.hit);
            run.list.forEach((w, i) => { if (!run.hit[i]) { D[i].word = w; D[i].tone = "bad"; stage.tween(D[i], {open: 1}, 0.6); } });
            st[kind].push(run.hit); if (st[kind].length > 20) st[kind].shift();
            table.add(["Söz siyahısı", st.distract ? `geri sayma, ${run.qOk} düzgün addım` : "dərhal", `${n} / 15`, `ilk ${fmt(100 * t[0])} %, orta ${fmt(100 * t[1])} %, son ${fmt(100 * t[2])} %`]);
            msg = {head: "Siyahı bitdi", big: `${n} / 15`, lines: ["Yaşıl: yazdığınız sözlər", "Qırmızı: yadda qalmayanlar", "Mövqe əyrisi aşağıdakı qrafikdədir"]};
            if (!st.distract && n >= 5 && ++st.good >= 2) ctx.complete?.("recall");
            run = null; ctx.sound?.play("ding", {volume: 0.6}); sync(); ctx.changed();
        }
        function endSpan() {
            const b = run.s.best, back = run.back; if (back) st.bwd = Math.max(st.bwd, b); else st.fwd = Math.max(st.fwd, b);
            table.add(["Rəqəm diapazonu", back ? "tərsinə" : "düzünə", `${b} rəqəm`, b ? "iki səhvdən sonra dayandı" : "—"]); msg = {head: back ? "Tərsinə diapazon" : "Düzünə diapazon", big: String(b), lines: back ? ["Tərsinə saymaq iş yaddaşını yükləyir,", "adətən 1–2 rəqəm az alınır"] : ["Böyüklərin çoxunda 5–9 rəqəm olur", "(Miller: 7 ± 2)"]};
            run = null; clearD(); if (st.fwd >= 3 && st.bwd >= 3) ctx.complete?.("span"); sync(); ctx.changed();
        }
        function press(i, at) {
            if (!run) return; down = i; setTimeout(() => { down = -1; }, 120);
            if (run.kind === "list" && run.ph === "count" && i < 3) { const q = run.count[run.q]; if (q.opts[i] === q.right) { run.qOk++; ctx.sound?.play("tick", {volume: 0.4}); } else ctx.sound?.play("error", {volume: 0.25}); run.q++; }
            if (run.kind === "search" && run.ph === "probe" && run.onset && i < 2) { const t = run.list[run.k], ok = (i === 0) === t.yes; run.out.push([t.n, Math.round(at - run.onset), ok ? 1 : 0]); run.ok = ok; ctx.sound?.play(ok ? "tick" : "error", {volume: 0.3}); phase("fb"); }
        }
        function endSearch() {
            trials = run.out; run = null; st.fit = M.searchFit(trials); const ok = trials.filter(t => t[2]).length / trials.length;
            table.add(["Yaddaşda axtarış", "2, 4, 6 rəqəm", st.fit ? st.fit.means.map(v => fmt(v, 0)).join(" · ") + " ms" : "—", `düzgün ${fmt(100 * ok, 0)} %`]);
            msg = {head: "24 sınaq bitdi", big: `${fmt(100 * ok, 0)} % düzgün`, bigSize: 40, lines: ["Orta vaxtlar «Ölçmələr»dədir.", "Meyli hesablayıb yazın:", "(6 rəqəm − 2 rəqəm) / 4"]};
            ctx.sound?.play("ding"); sync(); ctx.changed();
        }
        function examDay() {
            const r = M.retention(M.EXAM, st.days, st.s0); table.add(["Təkrar planı", `S = ${fmt(st.s0, 1)} gün; ${st.days.map(d => fmt(d, 1)).join(", ")}-ci günlər`.replace("-ci günlər", " günləri"), `${fmt(100 * r, 1)} %`, "40-cı gün, imtahan"]);
            if (st.s0 === M.S0 && r >= 0.6) { ctx.complete?.("plan"); ctx.sound?.play("ding"); } else if (st.s0 === M.S0) ctx.toast(r < 0.1 ? "Demək olar hər şey unudulub. Təkrarları bir-birindən aralayın, amma birincini çox gecikdirməyin." : "Yaxındır. Hər növbəti aralıq əvvəlkindən uzun olsun.", {kind: "warn"});
            ctx.sound?.play("ding", {volume: 0.4}); sync(); ctx.changed();
        }

        // ── çəkiliş ─────────────────────────────────────────────────────
        const idle = {
            list: () => ({head: "Söz siyahısı", lines: ["15 söz, hər biri 1 saniyə.", "Sonra yadda qalanları istənilən", "sırada yazın. Kiçik hərf səhvləri", "bağışlanır, e və ə eyni sayılır.", "", st.distract ? "Siyahıdan sonra 15 s geri sayma var." : "Siyahıdan dərhal sonra yazılır."]}),
            span: () => ({head: "Rəqəm diapazonu", lines: ["Rəqəmlər bir-bir görünəcək.", st.back ? "Sonra onları TƏRSİNƏ yazın:" : "Sonra onları həmin sırada yazın:", st.back ? "4 7 2 → 274" : "4 7 2 → 472", "", "Düzgün olduqca uzunluq artır,", "iki səhvdən sonra ölçmə bitir."]}),
            search: () => ({head: "Yaddaşda axtarış", lines: ["2, 4 və ya 6 rəqəmi yadda saxlayın.", "Sonra bir rəqəm çıxacaq:", "o, göstərilənlərin arasında var idimi?", "", "1 — var, 2 — yox (klaviatura və ya", "mis düymələr). Tez, amma səhvsiz."]}),
        };
        stage.on("background", g => {
            g.drawImage(V.base, 0, 0, stage.W, stage.H); const t = stage.time;
            if (st.mode === "forget") {
                const r = M.retention(st.day, st.days, st.s0), lit = r * M.LIST;
                for (let k = 0; k < M.LIST; k++) V.drawer(g, k, {glow: fx.clamp(lit - k, 0, 1), label: fx.clamp(lit - k, 0, 1) > 0.5 ? M.WORDS[k * 3] : "…"});
                V.forgetting(g, st); V.hourglass(g, 1 - st.day / M.EXAM, st.play, t); return;
            }
            const lists = st.distract ? st.late : st.now, c = st.mode === "list" && !run && lists.length ? M.curve(lists) : null;
            D.forEach((d, k) => V.drawer(g, k, {...d, level: c ? c[k] : null}));
            let f = 1, on = false;
            if (!run) V.page(g, msg || idle[st.mode]());
            else if (run.ph === "ready") V.page(g, {head: run.kind === "span" ? `${run.s.len} rəqəm, ${run.s.miss ? "ikinci" : "birinci"} cəhd` : "Hazır olun", big: run.kind === "span" ? "•" : String(Math.max(1, 3 - Math.floor(clock / 600))), bigSize: 70});
            else if (run.kind === "list") {
                on = true;
                if (run.ph === "show") { V.page(g, {head: `Söz ${run.k + 1} / 15`, big: run.list[run.k], bigSize: 58}); f = 1 - (run.k + clock / M.WORD_MS) / M.LIST; }
                else if (run.ph === "count") { const q = run.count[run.q]; V.page(g, {head: "Hər dəfə 3 çıxın", big: `${q.from} − 3 = ?`, bigSize: 52}); V.buttons(g, q.opts.map(String), down); f = 1 - clock / M.DISTRACT_MS; }
                else { const n = run.hit.reduce((a, b) => a + b, 0); V.page(g, {head: "Yadda qalanları yazın", big: `${n} / 15`, bigSize: 54, lines: [run.last || "Yandakı xanaya yazıb Enter basın", "Bitəndə «Siyahını bitir» basın"]}); f = 0; on = false; }
            } else if (run.kind === "span") {
                if (run.ph === "show") { const k = Math.floor(clock / 900), gap = clock % 900 > 760; V.page(g, {head: `${run.s.len} rəqəm`, big: gap ? "" : String(run.seq[Math.min(k, run.seq.length - 1)]), bigSize: 110}); f = 1 - clock / 900 / run.seq.length; on = true; }
                else if (run.ph === "answer") { V.page(g, {head: run.back ? "TƏRSİNƏ yazın" : "Həmin sırada yazın", big: "?", bigSize: 90, lines: ["Rəqəmləri yandakı xanaya yazıb Enter basın"]}); f = 0; }
                else V.page(g, {head: run.ok ? "Düzgün" : "Səhv", big: (run.back ? run.seq.slice().reverse() : run.seq).join(" "), bigSize: 46, color: run.ok ? "#1f6a43" : "#a3301f"});
            } else {
                const q = run.list[run.k], head = `Sınaq ${run.k + 1} / ${run.list.length}`;
                if (run.ph === "set") { const k = Math.min(q.n - 1, Math.floor(clock / 500)); V.page(g, {head, big: clock % 500 > 430 || clock > 500 * q.n ? "" : String(q.set[k]), bigSize: 110}); }
                else if (run.ph === "hold") V.page(g, {head, big: "•", bigSize: 60, color: "#a3301f"});
                else if (run.ph === "probe") { V.page(g, {head: "Bu rəqəm var idimi?", big: String(q.probe), bigSize: 120, color: "#1c5f86"}); if (!run.onset) run.onset = performance.now(); }
                else V.page(g, {head, big: run.ok ? "Düzgün" : "Səhv", bigSize: 44, color: run.ok ? "#1f6a43" : "#a3301f"});
            }
            if (st.mode === "search") V.buttons(g, ["Var", "Yox"], down); V.hourglass(g, fx.clamp(f, 0, 1), on, t);
        });

        // ── əl ilə idarə ───────────────────────────────────────────────────
        const count = () => (st.mode === "search" ? 2 : run?.ph === "count" ? 3 : 0);
        const hitB = p => { const n = count(); for (let i = 0; i < n; i++) { const b = buttonBox(i, n); if (p.x > b.x && p.x < b.x + b.w && p.y > b.y - 4 && p.y < b.y + b.h + 8) return i; } return -1; };
        stage.add({z: 6, cursor: "pointer", hit: p => hitB(p) >= 0, onPointerDown(p) { press(hitB(p), performance.now()); return {move() {}, up() {}}; }});
        const pin = p => (st.mode !== "forget" || Math.abs(p.y - GRAPH.B - 14) > 22 ? -1 : st.days.reduce((b, d, i) => (Math.abs(p.x - dayX(d)) < 19 && (b < 0 || Math.abs(p.x - dayX(d)) <= Math.abs(p.x - dayX(st.days[b]))) ? i : b), -1));
        stage.add({z: 7, cursor: "ew-resize", hit: p => pin(p) >= 0, onPointerDown(p) {
            const i = pin(p); st.hot = i;
            return {move(q) { setDay(i, (q.x - GRAPH.L) / (GRAPH.R - GRAPH.L) * M.EXAM); }, up() { st.hot = null; ctx.changed(); }};
        }});
        function setDay(i, v) { const lo = i ? st.days[i - 1] : 0, hi = i < 2 ? st.days[i + 1] : M.LAST; st.days[i] = Math.round(fx.clamp(v, lo, hi) * 2) / 2; st.play = false; ctx.hint(""); sync(); }
        function onKey(e) {
            if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !count()) return; const tag = e.target?.tagName;
            if (tag === "TEXTAREA" || (tag === "INPUT" && e.target.type !== "range" && e.target.type !== "checkbox")) return;
            const i = ["1", "2", "3"].indexOf(e.key); if (i < 0 || i >= count()) return; e.preventDefault(); const now = performance.now(); press(i, e.timeStamp > 0 && e.timeStamp <= now ? e.timeStamp : now);
        }
        const restart = () => { if (run?.kind === "search" && ["set", "hold", "probe"].includes(run.ph)) phase("set"); };
        document.addEventListener("keydown", onKey); document.addEventListener("visibilitychange", restart);

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "n", label: "Xatırlanan, orta", unit: "/ 15", digits: 1, color: "#0f766e"}, {id: "span", label: "Diapazon: düz / tərs", color: "#7c4a03"},
            {id: "m2", label: "2 rəqəm", unit: "ms", digits: 0, color: "#1d4ed8"}, {id: "m4", label: "4 rəqəm", unit: "ms", digits: 0, color: "#1d4ed8"}, {id: "m6", label: "6 rəqəm", unit: "ms", digits: 0, color: "#1d4ed8"}, {id: "s", label: "Möhkəmlik S indi", unit: "gün", digits: 1, color: "#b91c1c"},
        ]);
        const go = ctx.side.section("Təcrübə"), modeC = go.chips({label: "Növ", value: st.mode, options: MODES, onChange: v => { stop(); st.mode = v; clearD(); msg = null; ctx.hint(""); sync(); ctx.changed(); }});
        const row = go.row(), bGo = row.button({label: "Başla", kind: "primary", onClick: start}), bEnd = row.button({label: "Siyahını bitir", onClick: () => { if (run?.kind === "list" && run.ph === "recall") endList(); else stop(); }});
        const ans = go.input({label: "Cavabınız", placeholder: "yazıb Enter basın", submitLabel: "Yaz", maxLength: 160, onSubmit: v => submit(v)});
        const disT = go.toggle({label: "Siyahıdan sonra 15 s geri sayma", value: st.distract, onChange: v => { st.distract = v; if (run?.kind === "list" && run.ph !== "recall") stop(); sync(); ctx.changed(); }});
        const backT = go.toggle({label: "Rəqəmləri tərsinə yaz", value: st.back, onChange: v => { st.back = v; if (run?.kind === "span") stop(); sync(); ctx.changed(); }});
        const fg = ctx.side.section("Unutma əyrisi");
        const s0S = fg.slider({label: "Möhkəmlik S", min: 1, max: 5, step: 0.5, value: st.s0, unit: "gün", digits: 1, onInput: v => { st.s0 = v; st.play = false; sync(); }, onChange: () => ctx.changed()});
        const dS = [0, 1, 2].map(i => fg.slider({label: `${i + 1}. təkrar`, min: 0, max: M.LAST, step: 0.5, value: st.days[i], unit: "gün", digits: 1, onInput: v => setDay(i, v), onChange: () => ctx.changed()}));
        const dayS = fg.slider({label: "Baxılan gün", min: 0, max: M.EXAM, step: 1, value: 0, unit: "gün", digits: 0, onInput: v => { st.day = v; st.play = false; }});
        const res = ctx.side.section("Nəticəniz"), number = v => Number(String(v).replace(/\s/g, "").replace("−", "-").replace(",", "."));
        res.chips({label: "Geri sayma hansı hissəni silir?", value: null, options: [{value: "a", label: "ilk sözlər"}, {value: "b", label: "orta sözlər"}, {value: "c", label: "son sözlər"}], onChange(v) {
            if (!st.late.some(h => h.reduce((a, b) => a + b, 0) >= 3)) return ctx.toast("Əvvəlcə geri sayma ilə bir siyahı keçin və ən azı 3 söz xatırlayın.", {kind: "warn"});
            if (v === "c") { ctx.complete?.("recency"); ctx.sound?.play("ding"); ctx.changed(); } else ctx.toast("Son sözlər hələ qısa müddətli yaddaşdadır, ilk sözlər isə artıq təkrarlanıb. Hansı daha tez silinər?", {kind: "warn"});
        }});
        res.input({label: "Axtarış, 1 elementə ms", placeholder: "(RT₆ − RT₂) / 4", submitLabel: "Yoxla", maxLength: 8, onSubmit(v) {
            if (!st.fit) return ctx.toast("Əvvəlcə «Yaddaşda axtarış» seriyasını bitirin.", {kind: "warn"}); const x = number(v); if (!Number.isFinite(x) || v === "") return;
            if (trials.filter(t => t[2]).length / trials.length < 0.85) return ctx.toast("Düzgün cavablar 85 %-dən azdır, seriyanı təkrarlayın.", {kind: "warn"});
            if (Math.abs(x - st.fit.slope) <= 5) { ctx.complete?.("search"); ctx.sound?.play("ding"); } else ctx.toast("Uyğun gəlmir: 6 rəqəmin orta vaxtından 2 rəqəminkini çıxıb 4-ə bölün.", {kind: "warn"});
        }});
        res.input({label: "Yarısı neçə günə unudulur?", placeholder: "R = e^(−t/S) = 0,5", submitLabel: "Yoxla", maxLength: 8, onSubmit(v) {
            const x = number(v); if (!Number.isFinite(x) || v === "") return;
            if (Math.abs(x - M.halfLife(st.s0)) <= 0.1) { ctx.complete?.("half"); ctx.sound?.play("ding"); } else ctx.toast("Uyğun gəlmir: e^(−t/S) = 0,5 olduqda t = S · ln 2.", {kind: "warn"});
        }});
        ctx.side.section("Necə işləyir").note("Siyahının əvvəli təkrarlandığı üçün, sonu isə hələ qısa müddətli yaddaşda olduğu üçün yaxşı qalır; geri sayma sonuncunu silir. Bir-iki siyahıda təsadüf çoxdur, əyri siyahılar artdıqca hamarlaşır. Unutma modeli sadələşdirilib: R = e^(−t/S), hər təkrar S-i 1 + 3(1 − R) dəfə artırır, R 20 %-dən aşağı düşübsə, material təzədən öyrənilir. Real insanlarda əmsallar fərqlidir. Nəticələr yalnız öz saxlanmış işinizdə qalır və diaqnoz deyil.", "key");

        const table = ctx.bottom.table({columns: ["Təcrübə", "Şərt", "Nəticə", "Əlavə"], empty: "Jurnal boşdur. Bitən hər ölçmə bura yazılır."}); if (Array.isArray(sv.rows)) table.load(sv.rows.slice(-40));
        const pos = ctx.bottom.chart({title: "Mövqe əyrisi: xatırlanma, %", x: {label: "sözün siyahıdakı yeri", min: 0, max: 16}, y: {label: "%", min: 0, max: 100}, series: [{id: "now", color: "#0f766e"}, {id: "late", color: "#c2410c"}]});
        pos.el.append(ctx.bottom.legend([{label: "dərhal", color: "#0f766e"}, {label: "geri saymadan sonra", color: "#c2410c"}]).el);
        const sch = ctx.bottom.chart({title: "Yaddaşda axtarış vaxtı", x: {label: "saxlanan rəqəmlərin sayı", min: 0, max: 8}, y: {label: "ms", min: 0, max: 1200}, series: [{id: "one", color: "#93b4e6", type: "dots"}, {id: "fit", color: "#1d4ed8"}]});

        function sync() {
            const m = st.mode, busy = !!run, sum = h => h.reduce((a, b) => a + b, 0), all = st.distract ? st.late : st.now;
            modeC.set(m); disT.set(st.distract); backT.set(st.back); bGo.disable(busy); bGo.setLabel(m === "forget" ? "Günləri keç" : "Başla"); bEnd.setLabel(run?.kind === "list" && run.ph === "recall" ? "Siyahını bitir" : "Dayandır"); bEnd.disable(!busy && !st.play);
            read.set("n", all.length ? all.reduce((s, h) => s + sum(h), 0) / all.length : "—"); read.set("span", `${st.fwd || "—"} / ${st.bwd || "—"}`); ["m2", "m4", "m6"].forEach((id, i) => read.set(id, st.fit ? st.fit.means[i] : "—"));
            const steps = M.reviewed(st.days, st.s0); read.set("s", m === "forget" ? steps.at(-1).s : "—"); s0S.set(st.s0); dS.forEach((s, i) => s.set(st.days[i])); dayS.set(st.day);
            for (const k of ["now", "late"]) pos.set(k, st[k].length ? M.curve(st[k]).map((v, i) => [i + 1, 100 * v]) : []);
            if (trials.length) sch.axes(null, {max: Math.ceil(Math.max(800, ...trials.map(t => t[1])) / 200) * 200}); sch.set("one", trials.filter(t => t[2]).map(t => [t[0], t[1]])); sch.set("fit", st.fit ? [[1, st.fit.base + st.fit.slope], [7, st.fit.base + 7 * st.fit.slope]] : []);
        }
        sync();
        if (!ctx.saved) ctx.hint("15 söz görəcəksiniz, hər biri 1 saniyə. «Başla» basın və yadda saxlayın.");
        return {
            save: () => ({mode: st.mode, distract: st.distract, back: st.back, seed: st.seed, now: st.now, late: st.late, good: st.good, fwd: st.fwd, bwd: st.bwd, trials, days: st.days, s0: st.s0, rows: table.rows()}),
            reset() { run = null; msg = null; trials = []; used = []; clearD(); Object.assign(st, {mode: "list", distract: false, back: false, now: [], late: [], good: 0, fwd: 0, bwd: 0, fit: null, days: PLAN0.slice(), s0: M.S0, day: 0, play: false}); table.clear(); ans.set(""); sync(); },
            onPause(p) { paused = !!p; if (!paused) restart(); },
            destroy() { run = null; document.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", restart); },
        };
    },
};
