// Sosial iş · Sorğu və seçmə. Uydurma Sərinçay şəhərində 5 000 sakindən kimi və necə soruşmaq: seçmə üsulu, seçmə ölçüsü və sualın
// ifadəsi nəticəni necə dəyişir. Təsadüfi xəta n artdıqca 1/√n ilə kiçilir, sistematik xəta (sürüşmə) isə qalır.
import * as M from "./soc_survey_model.js";
import {createScene} from "./soc_survey_scene.js";

const SEED = 2026;
const defaults = () => ({method: "srs", w: 0, n: 100, census: false, runs: [], count: 0, single: null});
const methodName = id => M.METHODS.find(m => m.id === id).name;
const wordingOf = w => M.WORDINGS.find(q => q.id === w);
const signed = (v, fmt, d = 1) => `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), d)}`;

export default {
    id: "soc_survey",
    title: "Sorğu və seçmə",
    goal: "Şəhərin bütün sakinlərindən soruşmadan onların fikrini öyrənin: seçmə üsulunu, ölçüsünü və sualın ifadəsini seçin, təsadüfi xətanı sistematik xətadan ayırın.",
    width: 1200, height: 720,
    tasks: [
        {id: "margin", text: `Sadə təsadüfi və ya təbəqəli seçmə və neytral sualla elə sorğu aparın ki, xəta həddi ±4 bənddən çox olmasın, seçmə isə ${M.MARGIN_N} nəfəri keçməsin`},
        {id: "root-n", text: "1/√n qanunu: eyni üsul və eyni sualla n və 4n ölçülü iki seriya aparın — səpələnmə təxminən iki dəfə (1,7–2,5) azalmalıdır"},
        {id: "bias", text: "Siyahıyaalma aparın və rahat seçmə ilə biri digərindən ən azı iki dəfə böyük iki seriya çəkin: sürüşmə hər ikisində 5 bənddən çox qalır"},
        {id: "strata", text: "Eyni n (ən azı 100) və neytral sualla sadə təsadüfi və təbəqəli seriyaları müqayisə edin: təbəqəli seçmənin səpələnməsi ən azı 7 % kiçik olmalıdır"},
        {id: "wording", text: "Eyni üsul və eyni n (ən azı 300) ilə neytral və yönləndirən sualın seriyalarını müqayisə edin: orta qiymət ən azı 6 bənd sürüşməlidir"},
        {id: "coverage", text: "Siyahıyaalmadan sonra göstərin: düzgün seçmədə 95 %-lik intervalların 92–98 %-i həqiqi payı tutur, könüllü cavabda (n ≥ 200) isə yarısından azı"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), st = defaults(), city = M.createCity(SEED);
        const anim = {shown: 0, count: 1, grow: 1, wave: 0}; let sampleIdx = null, sampleW = 0, hist = null, histOf = null;
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        (function load(s) {
            if (!s || typeof s !== "object") return;
            if (M.METHODS.some(m => m.id === s.method)) st.method = s.method; if ([0, 1, -1].includes(s.w)) st.w = s.w; st.n = M.cleanN(s.n); st.census = s.census === true; st.count = Math.round(fx.clamp(+s.count || 0, 0, 1e6));
            st.runs = (Array.isArray(s.runs) ? s.runs : []).map(M.cleanRun).filter(Boolean).slice(-40);
            const e = s.single; if (e && M.METHODS.some(m => m.id === e.m) && [0, 1, -1].includes(e.w) && ["n", "p", "margin", "lo", "hi"].every(k => Number.isFinite(e[k])) && e.p >= 0 && e.p <= 1) st.single = {m: e.m, w: e.w, n: Math.round(fx.clamp(e.n, M.NMIN, M.NMAX)), p: e.p, margin: fx.clamp(e.margin, 0, 1), lo: fx.clamp(e.lo, 0, 1), hi: fx.clamp(e.hi, 0, 1)};
        })(ctx.saved);
        if (st.census) anim.wave = 1.1;
        const rng = () => M.seeded(SEED * 1000 + 17 * st.count++);

        function judge() {
            if (M.rootN(st.runs)) ctx.complete?.("root-n"); if (M.strataWin(st.runs)) ctx.complete?.("strata"); if (M.wordingShift(st.runs)) ctx.complete?.("wording");
            if (st.census && M.biasShown(st.runs)) ctx.complete?.("bias"); if (st.census && M.coverage(st.runs)) ctx.complete?.("coverage");
        }
        function ask() {
            ctx.hint(""); sampleIdx = M.sample(city, st.method, st.n, rng()); sampleW = st.w; const e = M.estimate(city, sampleIdx, st.w, st.method);
            st.single = {m: st.method, w: st.w, n: e.n, p: e.p, margin: e.margin, lo: e.lo, hi: e.hi};
            anim.shown = 0; anim.count = 0; stage.tween(anim, {shown: st.n, count: 1}, 0.9); ctx.sound?.play("tick", {volume: 0.5});
            for (let k = 0; k < Math.min(24, sampleIdx.length); k++) { const i = sampleIdx[k]; parts.emit({x: V.X(city.x[i]), y: V.Y(city.y[i]), kind: "ring", size: 12, life: 0.6, color: "#2f6fb0"}); }
            if (M.marginOk(e, st.method, st.w)) { ctx.complete?.("margin"); ctx.sound?.play("ding"); ctx.toast(`${e.n} nəfərlə xəta həddi ± ${fmt(100 * e.margin, 1)} bənd: kifayət qədər dəqiq və qənaətli sorğu.`, {kind: "ok"}); }
            ctx.announce(`Qiymət ${fmt(100 * e.p, 1)} faiz, xəta həddi ${fmt(100 * e.margin, 1)} bənd`); sync(); ctx.changed();
        }
        function run() {
            ctx.hint(""); const r = M.series(city, st.method, st.n, st.w, M.REPS, rng()); hist = M.histogram(r.ests); histOf = {mean: r.mean, n: r.n, reps: r.reps};
            const before = st.runs.length; st.runs.push(M.cleanRun(r)); if (st.runs.length > 40) st.runs.shift();
            sampleIdx = M.sample(city, st.method, st.n, rng()); sampleW = st.w; const e = M.estimate(city, sampleIdx, st.w, st.method); st.single = {m: st.method, w: st.w, n: e.n, p: e.p, margin: e.margin, lo: e.lo, hi: e.hi};
            anim.shown = st.n; anim.count = 1; anim.grow = 0; stage.tween(anim, {grow: 1}, 1.1); ctx.sound?.play("whoosh", {volume: 0.4});
            ctx.toast(`${M.REPS} sorğu: orta ${fmt(100 * r.mean, 1)} %, səpələnmə ${fmt(100 * r.sd, 2)} bənd${st.census ? `, sürüşmə ${signed(100 * r.bias, fmt)} bənd` : ""}.`, {});
            const done = [M.rootN, M.strataWin, M.wordingShift].some(f => f(st.runs) && !f(st.runs.slice(0, before))); if (done) ctx.sound?.play("ding");
            judge(); sync(); fill(); ctx.changed();
        }
        function census() {
            if (st.census) { ctx.toast(`Siyahıyaalma artıq aparılıb: həqiqi pay ${fmt(100 * city.p, 1)} %.`, {}); return; }
            st.census = true; anim.wave = 0; stage.tween(anim, {wave: 1.1}, 1.6); ctx.sound?.play("whoosh"); ctx.toast(`Siyahıyaalma: 5 000 sakinin hamısı soruşuldu. Həqiqi pay ${fmt(100 * city.p, 1)} %. Real həyatda bu, çox baha və uzun işdir.`, {kind: "ok"});
            judge(); sync(); fill(); ctx.changed();
        }

        stage.on("background", g => {
            const t = stage.time, wq = wordingOf(st.w);
            g.fillStyle = "#eef2f4"; g.fillRect(0, 0, stage.W, stage.H); g.fillStyle = "#22313f"; g.font = kit.draw.font(20, 800); g.textAlign = "left"; g.fillText("Sərinçay şəhəri · 5 000 sakin", 30, 40);
            V.map(g, t); V.people(g, city, {sample: sampleIdx, shown: Math.floor(anim.shown), w: sampleW, census: st.census, wave: anim.wave}); V.labels(g, st.method, t); V.legend(g);
            V.board(g, {methodName: methodName(st.method), wording: wq.text, single: st.single, count: anim.count, truth: st.census && anim.wave > 1 ? city.p : null, hist, grow: anim.grow, mean: histOf?.mean ?? 0.5, n: histOf?.n, reps: histOf?.reps}, t);
        });

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "p", label: "Qiymət («bəli»)", color: "#2f6fb0"}, {id: "m", label: "Xəta həddi (95 %)", color: "#2f6fb0"}, {id: "ci", label: "Etibarlılıq intervalı", color: "#2f6fb0", wide: true},
            {id: "truth", label: "Həqiqi pay", color: "#b3261e"}, {id: "mean", label: "Seriyanın ortası", color: "#14263a"}, {id: "sd", label: "Səpələnmə", color: "#14263a"}, {id: "bias", label: "Sürüşmə", color: "#b3261e"}, {id: "cover", label: "İnterval tutur", color: "#1f9d8b"},
        ]);
        const des = ctx.side.section("Sorğunun dizaynı");
        const methodC = des.chips({label: "Seçmə üsulu", value: st.method, options: M.METHODS.map(m => ({value: m.id, label: m.name})), onChange: v => { st.method = v; sync(); ctx.changed(); }});
        const methodNote = des.note("");
        const wordC = des.chips({label: "Sualın ifadəsi", value: String(st.w), options: M.WORDINGS.map(q => ({value: String(q.id), label: q.name})), onChange: v => { st.w = Number(v); sync(); ctx.changed(); }});
        const nS = des.slider({label: "Seçmə ölçüsü n", min: M.NMIN, max: M.NMAX, step: 20, value: st.n, digits: 0, unit: "nəfər", onInput: v => { st.n = M.cleanN(v); }, onChange: () => ctx.changed()});
        const go = ctx.side.section("Sahə işi");
        const gr = go.row(); gr.button({label: "Sorğu apar", kind: "primary", onClick: ask}); gr.button({label: `Seriya: ${M.REPS} sorğu`, onClick: run});
        const censusB = go.button({label: "Siyahıyaalma (hamını soruş)", onClick: census});
        go.button({label: "Seriyaları sil", onClick: () => { st.runs = []; hist = null; histOf = null; sync(); fill(); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note(`Qiymət p̂ = «bəli» / n. Xəta həddi = 1,96 · √(p̂(1 − p̂)/n · (1 − n/N)); N = 5 000. Bu, yalnız təsadüfi xətadır: n-i 4 dəfə artıranda iki dəfə kiçilir. Sistematik xəta (sürüşmə) seçmənin kimləri əhatə etməməsindən və sualın ifadəsindən yaranır, n artdıqca itmir. Rahat seçmədə meydana tez-tez gələn mərkəz sakinləri, könüllü cavabda isə narazılar çox düşür. Yönləndirən sual qəti fikri olmayan sakinlərin (təxminən ${Math.round(100 * M.SOFT)} %) cavabını dəyişir. Şəhər, sakinlər və bütün rəqəmlər uydurmadır.`);
        const c1 = ctx.bottom.chart({title: "Seçmə ölçüsü və xəta: xətt — nəzəri səpələnmə, göy — ölçülən, qırmızı — sürüşmə", x: {label: "n", min: 0, max: M.NMAX}, y: {label: "bənd", min: 0}, series: [{id: "t", color: "#94a3b8", type: "line"}, {id: "s", color: "#2f6fb0", type: "dots"}, {id: "b", color: "#b3261e", type: "dots"}]});
        const c2 = ctx.bottom.chart({title: "Son seriyada qiymətlərin paylanması", x: {label: "«bəli», %", min: 0, max: 100}, y: {label: "sorğu", min: 0}, series: [{id: "h", color: "#2f6fb0", type: "bar"}]});
        const table = ctx.bottom.table({columns: ["Üsul", "Sual", "n", "Orta, %", "Səpələnmə, bənd", "Sürüşmə, bənd", "İnterval tutur, %"], max: 40, empty: "Hələ seriya yoxdur: «Seriya» basın."});
        function fill() {
            table.clear(); for (const r of st.runs) table.add([methodName(r.m), wordingOf(r.w).name, String(r.n), fmt(100 * r.mean, 1), fmt(100 * r.sd, 2), st.census ? signed(100 * r.bias, fmt) : "?", st.census ? fmt(100 * r.cover, 0) : "?"]);
            const p = st.single?.p ?? 0.5, line = []; for (let n = M.NMIN; n <= M.NMAX; n += 20) line.push([n, 100 * M.theorySd(p, n)]);
            c1.set("t", line); c1.set("s", st.runs.map(r => [r.n, 100 * r.sd])); c1.set("b", st.census ? st.runs.map(r => [r.n, 100 * Math.abs(r.bias)]) : []);
            c2.set("h", hist ? hist.map((c, k) => [k * 2 + 1, c]).filter(q => q[1]) : []);
        }
        function sync() {
            const e = st.single, last = st.runs.at(-1);
            read.set("p", e ? `${fmt(100 * e.p, 1)} %` : "—"); read.set("m", e ? `± ${fmt(100 * e.margin, 1)} bənd` : "—"); read.set("ci", e ? `${fmt(100 * e.lo, 1)} % … ${fmt(100 * e.hi, 1)} %` : "—");
            read.set("truth", st.census ? `${fmt(100 * city.p, 1)} %` : "?"); read.set("mean", last ? `${fmt(100 * last.mean, 1)} %` : "—"); read.set("sd", last ? `${fmt(100 * last.sd, 2)} bənd` : "—");
            read.set("bias", !last ? "—" : st.census ? `${signed(100 * last.bias, fmt)} bənd` : "?"); read.set("cover", !last ? "—" : st.census ? `${fmt(100 * last.cover, 0)} %` : "?");
            methodC.set(st.method); wordC.set(String(st.w)); nS.set(st.n); methodNote.set(M.METHODS.find(m => m.id === st.method).note); censusB.disable(st.census);
        }
        sync(); fill();
        if (!ctx.saved) ctx.hint("Üsulu və seçmə ölçüsünü seçib «Sorğu apar» basın: soruşulan sakinlər xəritədə rənglənəcək.");
        return {
            save: () => ({method: st.method, w: st.w, n: st.n, census: st.census, runs: st.runs, count: st.count, single: st.single}),
            reset() { Object.assign(st, defaults()); sampleIdx = null; hist = null; histOf = null; Object.assign(anim, {shown: 0, count: 1, grow: 1, wave: 0}); parts.clear(); sync(); fill(); },
            destroy() { parts.clear(); },
        };
    },
};
