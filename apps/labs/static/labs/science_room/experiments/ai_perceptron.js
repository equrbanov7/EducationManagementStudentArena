// Süni intellekt · Neyron şəbəkə meydançası. Kiçik çoxqatlı perseptron (2 giriş → 0–2 gizli qat → 1 çıxış) göz
// qabağında öyrənir: qərar səthi rənglənir, çəkilər xətlərin qalınlığı kimi görünür, itki əyrisi çəkilir.
// Tək neyron XOR-u həll edə bilmir, gizli qat həll edir; çox böyük öyrənmə sürəti öyrətməni dağıdır.
import * as M from "./ai_perceptron_model.js";
import {NODE_R, createScene, layout} from "./ai_perceptron_scene.js";

const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const LR_LO = Math.log10(M.LR_MIN), LR_HI = Math.log10(M.LR_MAX);
const shape = hidden => ["2", ...hidden, "1"].join("–");

export default {
    id: "ai_perceptron",
    title: "Neyron şəbəkə meydançası",
    goal: "Kiçik neyron şəbəkəni özünüz qurub öyrədin: tək neyronun nəyi bacarmadığını, gizli qatın nə verdiyini və öyrənmə sürətinin öyrətməni necə sürətləndirib-dağıtdığını ölçün.",
    width: 1200, height: 720,
    tasks: [
        {id: "linear", text: "«Xətti» dəst, gizli qatsız tək neyron: öyrənmə sürətini elə seçin ki, ən çoxu 100 addıma dəqiqlik 97 %-ə çatsın"},
        {id: "xor-fail", text: "«XOR»da tək neyronu (gizli qatsız) ən azı 300 addım öyrədin və dəqiqliyin 80 %-ə çatmadığını görün"},
        {id: "xor-solve", text: "«XOR»u bir gizli qatla, cəmi ən çoxu 4 neyronla həll edin: dəqiqlik ən azı 97 %"},
        {id: "circle-min", text: "«Dairə»ni bir gizli qatda ən çoxu 3 neyronla ayırın: dəqiqlik ən azı 95 %"},
        {id: "diverge", text: "Öyrənmə sürətini elə böyüdün ki, öyrətmə dağılsın; sonra çəkiləri sıfırlayıb eyni dəstdə kiçik sürətlə itkini 0,15-dən aşağı salın"},
        {id: "spiral", text: "«Spiral»ı iki gizli qatla öyrədin: dəqiqlik ən azı 95 %"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, fmt} = kit, S = createScene(kit);
        const saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {
            ds: Object.hasOwn(M.DATASETS, saved.ds) ? saved.ds : "linear", layers: Math.round(num(saved.layers, 0, M.LAYERS_MAX, 0)),
            h: [Math.round(num(saved.h?.[0], 1, M.H_MAX, 4)), Math.round(num(saved.h?.[1], 1, M.H_MAX, 4))], act: Object.hasOwn(M.ACTS, saved.act) ? saved.act : "tanh",
            lr: num(saved.lr, M.LR_MIN, M.LR_MAX, 0.03), speed: Math.round(num(saved.speed, 1, 12, 4)), seed: Math.round(num(saved.seed, 1, 1e6, 1)), blownOn: Object.hasOwn(M.DATASETS, saved.blownOn) ? saved.blownOn : "",
        };
        const hidden = () => st.h.slice(0, st.layers);
        let data = M.makeData(st.ds), net = M.createNet(hidden(), st.act, st.seed);
        const run = {raw: [], history: [], stride: 1, loss: NaN, acc: 0, preds: [], blown: false, version: 0, playing: false};
        const view = {sel: null, hover: null};
        const sparks = stage.add(fx.createParticles({z: 60}));
        const done = new Set();
        const complete = id => { if (done.has(id)) return; done.add(id); ctx.complete?.(id); ctx.sound?.play("ding"); sparks.emit({x: 346, y: 324, count: 40, kind: "spark", spread: 6.283, speed: 420, life: 0.9, size: 5, color: "#fde68a", drag: 1.3}); };

        function measure() {
            run.loss = M.loss(net, data); run.preds = data.map(d => (M.predict(net, d[0], d[1]) >= 0.5 ? 1 : 0));
            run.acc = run.preds.filter((p, i) => p === data[i][2]).length / data.length; run.version++;
        }
        function rebuild(newSeed) {
            if (newSeed) st.seed++;
            net = M.createNet(hidden(), st.act, st.seed);
            Object.assign(run, {raw: [], history: [], stride: 1, blown: false, playing: false}); view.sel = null;
            measure(); sync();
        }
        function record(loss) {
            run.raw.push(loss);
            if (run.raw.length > 1500) run.raw = [Math.min(...run.raw.filter(Number.isFinite)), ...run.raw.slice(-500)];
            if (net.steps % run.stride === 0) run.history.push([net.steps, loss]);
            if (run.history.length > 480) { run.history = run.history.filter((_, i) => i % 2 === 0); run.stride *= 2; }
        }
        /** n addım öyrət; dağılırsa dayan. */
        function learn(n) {
            if (run.blown) return;
            for (let i = 0; i < n; i++) {
                record(M.step(net, data, st.lr));
                if (!M.finite(net) || M.diverged(run.raw)) { blow(); break; }
            }
            measure();
            if (!run.blown) check();
            sync();
        }
        function blow() {
            run.blown = true; run.playing = false; st.blownOn = st.ds;
            stage.shake(10, 0.5); ctx.sound?.play("error", {volume: 0.6}); ctx.sound?.play("zap", {volume: 0.4});
            sparks.emit({x: 346, y: 324, count: 60, kind: "spark", spread: 6.283, speed: 600, life: 1, size: 5, color: "#fb7185", drag: 1.1});
            ctx.toast(`Öyrətmə dağıldı: η = ${fmt(st.lr)} ilə hər addım minimumun üstündən o tərəfə tullanır və çəkilər böyüyür. «Çəkiləri sıfırla» basıb sürəti azaldın.`, {kind: "warn", duration: 7000});
            ctx.announce("Öyrətmə dağıldı"); ctx.changed();
        }
        function check() {
            const s = {ds: st.ds, hidden: hidden(), steps: net.steps, acc: run.acc, loss: run.loss};
            for (const id of ["linear", "xor-fail", "xor-solve", "circle-min", "spiral"]) if (M.checks[id](s)) complete(id);
            if (st.blownOn === st.ds && run.loss <= M.GOAL.recover) complete("diverge");
            if (run.playing && run.acc === 1 && run.loss < 0.02) { run.playing = false; ctx.hint("Bütün nöqtələr düz ayrıldı: öyrətmə dayandırıldı."); ctx.changed(); }
        }
        function toggle() {
            if (run.blown) { ctx.toast("Şəbəkə dağılıb: əvvəlcə «Çəkiləri sıfırla» basın.", {kind: "warn"}); return; }
            run.playing = !run.playing; ctx.sound?.play("click"); if (!run.playing) ctx.changed(); sync();
        }

        // ── səhnə ─────────────────────────────────────────────────────
        stage.on("update", dt => { if (run.playing && dt > 0) learn(st.speed); });
        stage.on("background", g => S.draw(g, stage, {
            net, version: run.version, data, preds: run.preds, sel: view.sel, hover: view.hover, playing: run.playing, history: run.history, loss: run.loss, acc: run.acc, steps: net.steps, blown: run.blown,
            title: `Şəbəkə ${shape(hidden())} · ${M.ACTS[st.act].label} · ${M.paramCount(net)} parametr`,
        }));
        const nodeAt = p => { const pos = layout(net.sizes); for (let l = 1; l < pos.length; l++) for (let j = 0; j < pos[l].length; j++) if (Math.hypot(pos[l][j].x - p.x, pos[l][j].y - p.y) <= NODE_R + 8) return {l, j}; return null; };
        stage.add({z: 5, cursor: "pointer", hit: p => !!nodeAt(p),
            onClick(p) {
                const n = nodeAt(p); if (!n) return;
                const same = view.sel && view.sel.l === n.l && view.sel.j === n.j, out = n.l === net.sizes.length - 1;
                view.sel = same || out ? null : n; ctx.sound?.play("tick", {volume: 0.4});
                ctx.hint(view.sel ? "Solda bu neyronun təkbaşına gördüyü səth göstərilir: gizli neyronların hər biri bir düz sərhəd çəkir, çıxış onları birləşdirir." : "");
            },
            update() { const p = stage.pointer; view.hover = p.inside ? nodeAt(p) : null; }});

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "steps", label: "Addım", digits: 0}, {id: "loss", label: "İtki", color: "#0ea5e9"},
            {id: "acc", label: "Dəqiqlik", color: "#16a34a"}, {id: "par", label: "Parametr sayı", digits: 0},
            {id: "w", label: "Ən böyük |çəki|", color: "#f59e0b"}, {id: "lr", label: "Öyrənmə sürəti (η)"},
            {id: "state", label: "Vəziyyət", wide: true},
        ]);
        const go = ctx.side.section("Öyrətmə");
        const r1 = go.row();
        const playBtn = r1.button({label: "Öyrət", kind: "primary", onClick: toggle});
        r1.button({label: "Bir addım", onClick: () => { run.playing = false; if (run.blown) toggle(); else { learn(1); ctx.sound?.play("tick", {volume: 0.4}); ctx.changed(); } }});
        go.button({label: "Çəkiləri sıfırla", onClick: () => { logRow(); rebuild(true); ctx.sound?.play("whoosh", {volume: 0.4}); ctx.changed(); }});
        const lrSlider = go.slider({label: "Öyrənmə sürəti (η)", min: LR_LO, max: LR_HI, step: 0.01, value: Math.log10(st.lr), format: v => fmt(Number((10 ** v).toPrecision(2))), onInput: v => { st.lr = fx.clamp(Number((10 ** v).toPrecision(2)), M.LR_MIN, M.LR_MAX); read.set("lr", fmt(st.lr)); ctx.changed(); }});
        const speedSlider = go.slider({label: "Kadr başına addım", min: 1, max: 12, step: 1, value: st.speed, digits: 0, onInput: v => { st.speed = v; ctx.changed(); }});
        const arch = ctx.side.section("Şəbəkə");
        const layerChips = arch.chips({label: "Gizli qat sayı", value: st.layers, options: [{value: 0, label: "Yoxdur (tək neyron)"}, {value: 1, label: "1"}, {value: 2, label: "2"}], onChange: v => { logRow(); st.layers = v; rebuild(); ctx.changed(); }});
        const hSliders = [0, 1].map(i => arch.slider({label: `${i + 1}-ci gizli qatda neyron`, min: 1, max: M.H_MAX, step: 1, value: st.h[i], digits: 0, onInput: v => { if (st.h[i] === v) return; logRow(); st.h[i] = v; rebuild(); ctx.changed(); }}));
        const actChips = arch.chips({label: "Gizli qatların aktivasiyası", value: st.act, options: Object.entries(M.ACTS).map(([value, a]) => ({value, label: a.label})), onChange: v => { logRow(); st.act = v; rebuild(); ctx.changed(); }});
        const dat = ctx.side.section("Dəst");
        const dsChips = dat.chips({value: st.ds, options: Object.entries(M.DATASETS).map(([value, d]) => ({value, label: d.label})), onChange: v => { logRow(); st.ds = v; data = M.makeData(v); rebuild(); ctx.sound?.play("whoosh", {volume: 0.35}); ctx.changed(); }});
        const brief = dat.note("");
        ctx.side.section("Necə işləyir").note("Hər neyron girişlərini çəkilərlə vurub toplayır, sürüşmə əlavə edir və aktivasiya funksiyasından keçirir. Çıxış neyronu sigmoiddir: nöqtənin mavi sinfə aid olma ehtimalını verir. İtki — ikili çarpaz entropiyadır (təsadüfi cavabda 0,69). Geri yayılma (backprop) itkinin hər çəkiyə görə törəməsini zəncir qaydası ilə çıxışdan girişə doğru hesablayır, sonra hər çəki w ← w − η·∂L/∂w ilə düzəlir (bütün dəst üzrə, hər addımda). Xətlərin qalınlığı çəkinin modulu, rəngi işarəsidir (mavi — müsbət, narıncı — mənfi); dairələrdəki ədəd sürüşmədir. Neyrona toxunun: onun təkbaşına gördüyü səth açılır. Dəstlər uydurmadır, rəqəmlər şərtidir.", "key");

        const lossChart = ctx.bottom.chart({title: "İtki əyrisi", x: {label: "addım", min: 0}, y: {label: "itki", min: 0}, series: [{id: "l", color: "#0ea5e9"}]});
        const accChart = ctx.bottom.chart({title: "Dəqiqlik, %", x: {label: "addım", min: 0}, y: {label: "%", min: 0, max: 100}, series: [{id: "a", color: "#16a34a"}]});
        const rows = ctx.bottom.table({columns: ["Dəst", "Şəbəkə", "Aktivasiya", "η", "Addım", "İtki", "Dəqiqlik", "Nəticə"], empty: "Şəbəkəni və ya dəsti dəyişəndə əvvəlki cəhd bura yazılır."});
        if (Array.isArray(saved.rows)) rows.load(saved.rows.slice(-50));
        let accPts = [];
        function logRow() {
            if (!net.steps) return;
            rows.add([M.DATASETS[st.ds].label, shape(hidden()), M.ACTS[st.act].label, fmt(st.lr), net.steps, Number.isFinite(run.loss) ? fmt(run.loss, 3) : "∞", `${fmt(100 * run.acc, 0)} %`, run.blown ? "dağıldı" : run.acc >= 0.95 ? "öyrəndi" : "öyrənmədi"]);
            accPts = [];
        }
        function sync() {
            read.set("steps", net.steps); read.set("loss", Number.isFinite(run.loss) ? fmt(run.loss, 3) : "∞"); read.set("acc", `${fmt(100 * run.acc, 0)} %`);
            read.set("par", M.paramCount(net)); read.set("w", Number.isFinite(M.maxWeight(net)) ? fmt(M.maxWeight(net), 1) : "∞"); read.set("lr", fmt(st.lr));
            read.set("state", run.blown ? "dağıldı — çəkiləri sıfırlayın" : run.playing ? "öyrənir…" : net.steps ? "dayandırılıb" : "öyrədilməyib: «Öyrət» basın");
            playBtn.setLabel(run.playing ? "Dayandır" : "Öyrət");
            lrSlider.set(Math.log10(st.lr)); speedSlider.set(st.speed); layerChips.set(st.layers); actChips.set(st.act); dsChips.set(st.ds);
            hSliders.forEach((s, i) => { s.set(st.h[i]); s.disable(i >= st.layers); });
            brief.set(M.DATASETS[st.ds].brief);
            if (!net.steps) accPts = []; else if (!accPts.length || net.steps - accPts[accPts.length - 1][0] >= run.stride) accPts.push([net.steps, 100 * run.acc]);
            if (accPts.length > 480) accPts = accPts.filter((_, i) => i % 2 === 0);
            lossChart.set("l", run.history.map(p => [p[0], Number.isFinite(p[1]) ? Math.min(p[1], 5) : 5])); accChart.set("a", accPts);
            const top = Math.max(10, net.steps); lossChart.axes({max: top}); accChart.axes({max: top});
        }
        // bərpa: saxlanmış çəkilər yalnız forması uyğun gəlirsə qəbul olunur
        const w = saved.net;
        if (w && Array.isArray(w.W) && Array.isArray(w.B) && w.W.length === net.W.length && net.W.every((l, a) => Array.isArray(w.W[a]) && w.W[a].length === l.length && l.every((r, b) => Array.isArray(w.W[a][b]) && w.W[a][b].length === r.length && w.W[a][b].every(Number.isFinite)) && Array.isArray(w.B[a]) && w.B[a].length === l.length && w.B[a].every(Number.isFinite))) {
            net.W = w.W.map(l => l.map(r => r.slice())); net.B = w.B.map(b => b.slice()); net.steps = Math.round(num(w.steps, 0, 1e7, 0));
        }
        measure(); sync();
        if (!ctx.saved) ctx.hint("«Öyrət» basın: tək neyron iki buludu ayıran xətti axtarır. Çox yavaşdırsa, öyrənmə sürətini artırın.");
        return {
            save: () => ({ds: st.ds, layers: st.layers, h: st.h, act: st.act, lr: st.lr, speed: st.speed, seed: st.seed, blownOn: st.blownOn, net: M.finite(net) ? {W: net.W, B: net.B, steps: net.steps} : null, rows: rows.rows()}),
            reset() { Object.assign(st, {ds: "linear", layers: 0, h: [4, 4], act: "tanh", lr: 0.03, speed: 4, seed: 1, blownOn: ""}); data = M.makeData("linear"); rows.clear(); done.clear(); rebuild(); ctx.changed(); },
            destroy() { run.playing = false; },
        };
    },
};
