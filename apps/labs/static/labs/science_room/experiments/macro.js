// İqtisadiyyat · Mərkəzi Bank kreslosu. Uydurma ölkədə hər rüb uçot dərəcəsini dəstəklə seçib «Növbəti rüb» basırsınız:
// təsir əvvəlcə buraxılışa, sonra inflyasiyaya gecikmə ilə çatır. Nəticə Teylor qaydasının kölgəsi ilə müqayisə olunur.
import * as M from "./macro_model.js";
import {KNOB, NEXT, createScene} from "./macro_scene.js";
import {nth} from "../shared/nth.js";

export default {
    id: "macro",
    title: "Mərkəzi Bank kreslosu",
    goal: "Uçot dərəcəsinin buraxılışa və inflyasiyaya gecikmə ilə necə təsir etdiyini ölçün, müxtəlif şoklarda inflyasiyanı 4 % hədəfində, iqtisadiyyatı isə tarazlıqda saxlayın.",
    width: 1200, height: 720,
    tasks: [
        {id: "soft", text: "«Sakit dövr»: ən çoxu 14 rübdə inflyasiyanı 3–5 % arasına, buraxılış fərqini ±1 % içinə gətirib 4 rüb dalbadal orada saxlayın"},
        {id: "lag", text: "Dərəcəni bir dəfəyə ən azı 2 bənd dəyişin, 3 rüb keçirin və «Qərarın təsiri» qrafikindən gecikmələri oxuyub düzgün cavab verin"},
        {id: "boom", text: "«Tələbat bumu»: önləyici qərarla ilk 10 rübdə inflyasiyanı heç vaxt 4,7 %-dən yuxarı buraxmayın, 10-cu rübdə buraxılış fərqi ±1 % olsun"},
        {id: "disinflation", text: "«Yüksək inflyasiya»: ən çoxu 9 rübdə 14 %-i 5 %-dən aşağı salıb 2 rüb saxlayın, hər 1 bəndin qiyməti illik buraxılışın 0,50 %-indən çox olmasın"},
        {id: "zero", text: "«Sıfır həddi»: ən çoxu 9 rübdə inflyasiyanı 3 %-ə qaldırıb buraxılışı bərpa edin (fərq −0,5 %-dən yuxarı)"},
        {id: "better", text: "«Neft ucuzlaşdı»: 16 rübün sonunda itki balınız Teylor qaydasının balından ən azı 20 % az olsun"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, draw, fmt} = kit;
        const S = createScene(kit);
        const saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {id: M.SCENARIOS[saved.id] ? saved.id : "calm", rates: [], rate: 9, path: [], ghost: [], showGhost: saved.showGhost === true, press: 0, drop: 1, pulse: 0, ended: false, ans: {y: null, pi: null}};
        const shown = {pi: 0, y: 0};
        if (Array.isArray(saved.rates)) st.rates = saved.rates.filter(Number.isFinite).slice(0, M.QUARTERS).map(v => fx.clamp(v, 0, M.I_MAX));
        const minus = (v, d = 1) => fmt(v, d).replace("-", "−");
        const last = () => st.path[st.path.length - 1];
        const total = () => M.meanLoss(st.path);
        const done = () => st.rates.length >= M.QUARTERS;

        function rebuild() {
            st.path = M.simulate(st.id, st.rates); st.ghost = M.taylorPath(st.id); st.ended = done();
            st.rate = last().i; Object.assign(shown, {pi: last().pi, y: last().y});
        }
        function start(id) {
            st.id = id; st.rates = []; st.ans = {y: null, pi: null}; rebuild(); st.drop = 1; stage.tween(st, {drop: 0}, 0.5);
            sync(); ctx.changed(); ctx.sound?.play("whoosh", {volume: 0.4});
        }
        function next() {
            if (done()) { start(st.id); return; }
            st.rates.push(st.rate);
            st.path.push(M.step(last(), st.rate, st.id));
            st.press = 1; stage.tween(st, {press: 0}, 0.35);
            st.drop = 1; stage.tween(st, {drop: 0}, 0.45); st.pulse = 1; stage.tween(st, {pulse: 0}, 0.9);
            stage.tween(shown, {pi: last().pi, y: last().y}, 1.1, fx.ease.outBack);
            ctx.sound?.play("thud", {volume: 0.6}); ctx.sound?.play("tick", {pitch: 1 + last().y * 0.05});
            const s = last(), ev = M.SCENARIOS[st.id].news?.[s.t];
            if (ev) { ctx.sound?.play("error", {volume: 0.4}); stage.shake(4, 0.3); }
            ctx.hint(st.rates.length === 1 ? "Buraxılış bir rüb sonra, inflyasiya isə daha gec reaksiya verir. Qabaqcadan düşünün." : "");
            ctx.announce(`${nth(s.t)} rüb: inflyasiya ${fmt(s.pi, 1)}, buraxılış fərqi ${fmt(s.y, 1)} faiz`);
            for (const id of ["soft", "boom", "disinflation", "zero", "better"]) if (M.checks[id](st.id, st.path)) { ctx.complete?.(id); ctx.sound?.play("ding"); }
            if (done()) finish();
            sync(); ctx.changed();
        }
        function finish() {
            const mine = total(), tay = M.meanLoss(st.ghost), sac = st.path[0].pi > 6 ? M.sacrifice(st.path) : null;
            runs.add([M.SCENARIOS[st.id].label, fmt(mine, 2), fmt(tay, 2), `${minus(100 * (mine / tay - 1), 0)} %`, minus(last().pi), minus(last().y), sac == null ? "—" : fmt(sac, 2)]);
            ctx.toast(mine < tay ? `16 rüb bitdi. İtki balınız ${fmt(mine, 2)}, Teylor qaydasınınkı ${fmt(tay, 2)}: siz yaxşısınız.` : `16 rüb bitdi. İtki balınız ${fmt(mine, 2)}, Teylor qaydasınınkı ${fmt(tay, 2)}. Harada gecikdiyinizi ekranda axtarın.`, {kind: mine < tay ? "ok" : "warn"});
        }
        const setRate = v => { st.rate = fx.clamp(Math.round(v * 4) / 4, 0, M.I_MAX); rateSlider.set(st.rate); };

        // ── səhnə ─────────────────────────────────────────────────────
        let dtNow = 0;
        stage.on("update", dt => { dtNow = dt; });
        stage.on("background", g => {
            g.drawImage(S.room, 0, 0, stage.W, stage.H);
            S.city(g, shown.y, dtNow, stage.time);
            S.lamp(g);
            S.gauge(g, 914, 164, 70, shown.pi, {min: -2, max: 18, target: 4, tol: 1, label: "İnflyasiya, illik", color: "#ffc59b"});
            S.gauge(g, 1090, 164, 70, shown.y, {min: -10, max: 10, target: 0, tol: 1, label: "Buraxılış fərqi", color: "#a9dfff"});
            S.screen(g, st);
            const h = M.headline(st.id, st.path);
            S.newspaper(g, {...h, date: last().t ? `${last().t}-${suffix(last().t)} rüb` : "vəzifəyə başlama", price: fmt(M.basket(st.path), 1), drop: st.drop});
            S.rateDisplay(g, st.rate, st.rate - last().i);
        });
        const suffix = n => ({3: "cü", 4: "cü", 6: "cı", 9: "cu", 10: "cu", 13: "cü", 14: "cü", 16: "cı"}[n] || "ci");
        let turning = false;
        stage.add({z: 5, cursor: "grab", hit: p => Math.hypot(p.x - KNOB.x, p.y - KNOB.y) < KNOB.r + 16,
            onPointerDown(p) {
                if (done()) return null;
                turning = true; let prev = Math.atan2(p.y - KNOB.y, p.x - KNOB.x), raw = st.rate;
                return {move(q) {
                    const a = Math.atan2(q.y - KNOB.y, q.x - KNOB.x); let d = a - prev; prev = a;
                    if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
                    raw = fx.clamp(raw + d / (Math.PI * 1.5) * M.I_MAX, 0, M.I_MAX);
                    const old = st.rate; setRate(raw); if (old !== st.rate) ctx.sound?.play("tick", {volume: 0.4, pitch: 0.7 + st.rate / 30});
                }, up() { turning = false; if (!st.rates.length) ctx.hint("İndi «Növbəti rüb» basın və şəhərə baxın."); }};
            },
            draw(g, s, {hovered}) { S.knob(g, st.rate, last().i, st.showGhost && !done() ? M.taylor(last()) : null, {hovered, active: turning}); }});
        stage.add({z: 6, hit: p => Math.abs(p.x - NEXT.x) < NEXT.w / 2 && Math.abs(p.y - NEXT.y) < NEXT.h / 2 + 6, onClick: next,
            draw(g, s, {hovered}) {
                S.nextButton(g, done() ? "Yenidən başla" : "Növbəti rüb", st.press, {hovered});
                g.font = draw.font(15, 700); g.fillStyle = "#f3dfb8"; g.textAlign = "center";
                g.fillText(`${M.SCENARIOS[st.id].label} · ${st.rates.length} / ${M.QUARTERS} rüb`, NEXT.x, 552);
                for (let k = 0; k < M.QUARTERS; k++) { g.fillStyle = k < st.rates.length ? "#f4d58a" : "rgba(255,235,200,.18)"; g.beginPath(); g.roundRect(NEXT.x - 132 + k * 16.6, 566, 13, 7, 3); g.fill(); }
            }});

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "pi", label: "İnflyasiya", unit: "%", digits: 1, color: "#ea7317"}, {id: "y", label: "Buraxılış fərqi", unit: "%", digits: 1, color: "#1d87c9"},
            {id: "r", label: "Real faiz", unit: "%", digits: 1, color: "#a16207"}, {id: "u", label: "İşsizlik (Oken)", unit: "%", digits: 1},
            {id: "e", label: "Gözlənilən inflyasiya", unit: "%", digits: 1}, {id: "c", label: "Banka etimad", unit: "%", digits: 0, color: "#16a34a"},
            {id: "L", label: "İtki balı (siz)", digits: 2, color: "#dc2626"}, {id: "T", label: "İtki balı (Teylor)", digits: 2, color: "#7c6bc4"},
        ]);
        const act = ctx.side.section("Qərar");
        const rateSlider = act.slider({label: "Uçot dərəcəsi", min: 0, max: M.I_MAX, step: 0.25, value: 9, unit: "%", digits: 2, onInput: v => { if (!done()) st.rate = v; else rateSlider.set(st.rate); }});
        const row = act.row();
        const nextBtn = row.button({label: "Növbəti rüb", kind: "primary", onClick: next});
        row.button({label: "Bu ssenarini yenidən", onClick: () => start(st.id)});
        const scen = ctx.side.section("Ssenari");
        const chips = scen.chips({value: st.id, options: Object.entries(M.SCENARIOS).map(([value, s]) => ({value, label: s.label})), onChange: start});
        const brief = scen.note("");
        const ghostT = scen.toggle({label: "Teylor qaydasını göstər", value: st.showGhost, onChange: v => { st.showGhost = v; sync(); ctx.changed(); }});
        const lagBox = ctx.side.section("Gecikməni ölçün");
        const lagNote = lagBox.note("");
        const opts = [1, 2, 3, 4].map(n => ({value: n, label: `${n} rüb`}));
        const askY = lagBox.chips({label: "Buraxılış neçə rüb sonra dəyişdi?", options: opts, value: null, onChange: v => answer("y", v)});
        const askPi = lagBox.chips({label: "İnflyasiya neçə rüb sonra dəyişdi?", options: opts, value: null, onChange: v => answer("pi", v)});
        function answer(k, v) {
            const im = M.impulse(st.id, st.rates);
            if (!im || im.seen < 3) { ctx.toast("Əvvəlcə dərəcəni ən azı 2 bənd dəyişin və ən azı 3 rüb keçirin.", {kind: "warn"}); st.ans[k] = null; (k === "y" ? askY : askPi).set(null); return; }
            st.ans[k] = v;
            if (st.ans.y == null || st.ans.pi == null) return;
            const want = M.lags(im);
            if (st.ans.y === want.y && st.ans.pi === want.pi) { ctx.complete?.("lag"); ctx.sound?.play("ding"); }
            else ctx.toast("Düz deyil. «Qərarın təsiri» qrafikində hər xəttin sıfırdan ilk ayrıldığı rübü tapın.", {kind: "warn"});
        }
        ctx.side.section("Necə işləyir").note("Rüblük model, illik faizlər. Buraxılış: y = 0,72·y₋₁ − 0,22·(i₋₁ − πᵉ₋₁ − 3) + şok. İnflyasiya: π = 0,45·π₋₁ + 0,55·πᵉ₋₁ + 0,22·y₋₁ + şok. Gözlənti πᵉ hədəflə (4 %) keçmiş inflyasiyanın qarışığıdır; payı etimad müəyyən edir. İtki balı (π − 4)² + y²-in rüblər üzrə ortasıdır. Teylor qaydası: i = 3 + π + 0,5·(π − 4) + 0,5·y. İşsizlik u = 6 − 0,5·y. Ölkə və rəqəmlər uydurmadır, model real iqtisadiyyatdan xeyli sadədir.", "key");

        const chart = ctx.bottom.chart({title: "Faizlər və inflyasiya", x: {label: "rüb", min: 0, max: M.QUARTERS}, y: {label: "%", min: 0, max: 16}, series: [{id: "i", color: "#b8862b"}, {id: "pi", color: "#ea7317"}, {id: "tay", color: "#8f80cf"}]});
        chart.el.append(ctx.bottom.legend([{label: "uçot dərəcəsi", color: "#b8862b"}, {label: "inflyasiya", color: "#ea7317"}, {label: "Teylor qaydasının dərəcəsi", color: "#8f80cf"}]).el);
        const effect = ctx.bottom.chart({title: "Qərarın təsiri: dərəcə 1 bənd artanda (son böyük dəyişiklik)", x: {label: "qərardan sonra, rüb", min: 0, max: 8}, y: {label: "fərq, bənd", min: -1, max: 0.2}, series: [{id: "y", color: "#1d87c9"}, {id: "yd", color: "#1d87c9", type: "dots"}, {id: "pi", color: "#ea7317"}, {id: "pd", color: "#ea7317", type: "dots"}]});
        effect.el.append(ctx.bottom.legend([{label: "buraxılış", color: "#1d87c9"}, {label: "inflyasiya", color: "#ea7317"}]).el);
        const quarters = ctx.bottom.table({columns: ["Rüb", "Dərəcə, %", "İnflyasiya, %", "Gözlənti, %", "Buraxılış fərqi, %", "İşsizlik, %", "Rübün itkisi"], empty: "Hələ qərar verilməyib."});
        const runs = ctx.bottom.table({columns: ["Bitmiş ssenari", "İtki: siz", "İtki: Teylor", "Fərq", "Son inflyasiya, %", "Son buraxılış fərqi, %", "1 bəndin qiyməti"], empty: "16 rübü bitirin: nəticə bura yazılacaq."});
        if (Array.isArray(saved.runs)) runs.load(saved.runs.slice(-20));

        function sync() {
            const s = last(), im = M.impulse(st.id, st.rates);
            read.set("pi", minus(s.pi) + " %"); read.set("y", minus(s.y) + " %"); read.set("r", minus(s.i - s.e) + " %"); read.set("u", M.unemployment(s));
            read.set("e", minus(s.e) + " %"); read.set("c", 100 * s.c); read.set("L", total()); read.set("T", st.rates.length ? M.meanLoss(st.ghost.slice(0, st.path.length)) : 0);
            chips.set(st.id); brief.set(M.SCENARIOS[st.id].brief); setRate(st.rate); rateSlider.disable(done()); nextBtn.setLabel(done() ? "Yenidən başla" : "Növbəti rüb"); ghostT.set(st.showGhost);
            chart.set("i", st.path.map((x, q) => [q, x.i])); chart.set("pi", st.path.map((x, q) => [q, x.pi])); chart.set("tay", st.showGhost ? st.ghost.map((x, q) => [q, x.i]) : []);
            const top = Math.max(12, ...st.path.map(x => Math.max(x.i, x.pi)), ...(st.showGhost ? st.ghost.map(x => x.i) : [])); chart.axes(null, {max: Math.ceil(top / 4) * 4, min: Math.min(0, Math.floor(Math.min(...st.path.map(x => x.pi))))});
            const n = im ? Math.min(im.seen, 8) : 0, pts = k => (im ? im[k].slice(0, n + 1).map((v, q) => [q, v]) : []);
            effect.set("y", pts("y")); effect.set("yd", pts("y")); effect.set("pi", pts("pi")); effect.set("pd", pts("pi"));
            lagNote.set(!im ? "Dərəcəni bir dəfəyə ən azı 2 bənd dəyişin: model həmin qərarsız yolu da hesablayır və fərqi qrafikə çıxarır." : im.seen < 3 ? `Qərardan ${im.seen} rüb keçib, ən azı 3 lazımdır.` : "Aşağıdakı «Qərarın təsiri» qrafikində nöqtələrə baxıb cavab verin.");
            askY.set(st.ans.y); askPi.set(st.ans.pi);
            quarters.clear(); st.path.slice(1).forEach(x => quarters.add([x.t, fmt(x.i, 2), minus(x.pi), minus(x.e), minus(x.y), fmt(M.unemployment(x), 1), fmt(M.loss(x), 1)]));
        }
        rebuild(); sync(); stage.tween(st, {drop: 0}, 0.6);
        if (!ctx.saved) ctx.hint("Mis dəstəyi fırladıb uçot dərəcəsini seçin, sonra «Növbəti rüb» basın.");
        return {
            save: () => ({id: st.id, rates: st.rates, showGhost: st.showGhost, runs: runs.rows()}),
            reset() { st.showGhost = false; runs.clear(); start("calm"); },
            destroy() {},
        };
    },
};
