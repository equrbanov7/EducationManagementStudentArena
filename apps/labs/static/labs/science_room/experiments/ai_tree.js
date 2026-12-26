// Süni intellekt · Qərar ağacı və kNN. Uydurma meyvə dəsti (çəki və rəng): kəsim xətlərini özünüz qoyursunuz və ya
// alqoritm Cini qeyri-təmizliyinə görə ən yaxşısını tapır; ağac səhnənin yanında böyüyür. Dərinlik artdıqca öyrətmə
// dəqiqliyi artır, yoxlama dəqiqliyi düşür. kNN rejimi, qərar həddi, qarışıqlıq matrisi, dəqiqlik və tamlıq.
import * as M from "./ai_tree_model.js";
import {createScene} from "./ai_tree_scene.js";

const MODES = [{value: "tree", label: "Qərar ağacı"}, {value: "knn", label: "kNN"}];
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const ints = (v, a, b) => (Array.isArray(v) ? [...new Set(v.filter(n => Number.isInteger(n) && n >= a && n <= b))] : []);

export default {
    id: "ai_tree",
    title: "Qərar ağacı və kNN",
    goal: "Meyvələri çəkisinə və rənginə görə ayıran model qurun: kəsimləri özünüz qoyun, Cini qazancını ölçün, həddən artıq uyğunlaşmanı öyrətmə və yoxlama əyrilərində tapın, kNN ilə müqayisə edin.",
    width: 1200, height: 720,
    tasks: [
        {id: "gini", text: "«Meyvələr»: boş ağacda ilk kəsimi əl ilə elə qoyun ki, Cini qazancı alqoritmin tapdığı ən yaxşı kəsimin ən azı 95 %-i olsun"},
        {id: "manual-split", text: "«Meyvələr»: yalnız əl ilə, ən çoxu 3 kəsimlə öyrətmə dəqiqliyini alqoritmin 2 səviyyəli ağacının səviyyəsinə çatdırın (2 bənd fərq olar)"},
        {id: "overfit", text: "Elə dərin ağac qurun ki, öyrətmə dəqiqliyi ən azı 98 % olsun, yoxlama dəqiqliyi isə ən yaxşı dərinlikdəkindən ən azı 5 bənd aşağı düşsün"},
        {id: "best-depth", text: "Acgöz ağacın 1-dən 8-ə qədər bütün dərinliklərini yoxlayın və yoxlama dəqiqliyi ən yüksək olan dərinliyi seçin"},
        {id: "knn", text: "kNN: k = 1 və ən azı 4 başqa k yoxlayın, yoxlama dəqiqliyi k = 1-dəkindən ən azı 4 bənd yüksək olan k-da dayanın"},
        {id: "precision-recall", text: "«Meyvələr»: qərar həddini dəyişib yoxlama dəstində əvvəlcə tamlığı 95 %-ə (dəqiqlik ≥ 60 %), sonra dəqiqliyi 95 %-ə (tamlıq ≥ 50 %) çatdırın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, fmt} = kit, S = createScene(kit), P = S.P;
        const saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {
            ds: Object.hasOwn(M.DATASETS, saved.ds) ? saved.ds : "fruit", mode: saved.mode === "knn" ? "knn" : "tree", orient: saved.orient === 1 ? 1 : 0,
            k: Math.round(num(saved.k, 1, M.K_MAX, 5)) | 1, tau: num(saved.tau, 0.1, 0.9, 0.5), showVal: saved.showVal === true, auto: Math.round(num(saved.auto, 0, M.DEPTH_MAX, 0)),
            seen: {}, tried: {}, pr: {recall: saved.pr?.recall === true, precision: saved.pr?.precision === true},
            probe: [num(saved.probe?.[0], 0, 10, 5), num(saved.probe?.[1], 0, 10, 5)], ansDepth: null,
        };
        for (const id of Object.keys(M.DATASETS)) { st.seen[id] = ints(saved.seen?.[id], 0, M.DEPTH_MAX); st.tried[id] = ints(saved.tried?.[id], 1, M.K_MAX); }
        let data = M.makeData(st.ds), tree = M.fromPlain(data.train, st.ds === saved.ds ? saved.tree : null), curve = M.depthCurve(data);
        const view = {hot: null, ghost: null, near: [], pulse: 0, conf: {tp: 0, fp: 0, fn: 0, tn: 0}};
        const now = {train: 0, val: 0, lastGain: null};
        const sparks = stage.add(fx.createParticles({z: 60}));
        const knnCache = new Map();
        const scoreK = k => { const key = st.ds + k; if (!knnCache.has(key)) knnCache.set(key, M.knnScore(data, k)); return knnCache.get(key); };
        const prob = () => (st.mode === "knn" ? (x, y) => M.knnProb(data.train, x, y, st.k) : (x, y) => M.treeProb(tree, x, y));
        const pct = v => `${fmt(100 * v, 0)} %`;

        function setData(id) {
            st.ds = id; data = M.makeData(id); tree = M.root(data.train); curve = M.depthCurve(data); st.auto = 0; st.ansDepth = null; view.hot = null; view.ghost = null;
        }
        /** Model dəyişdi: ölçüləri yenilə, tapşırıqları yoxla. */
        function evaluate(user = true) {
            const f = prob(), ct = M.confusion(f, data.train, st.tau), cv = M.confusion(f, data.val, st.tau);
            view.conf = cv; now.train = M.accuracy(ct); now.val = M.accuracy(cv);
            view.near = st.mode === "knn" ? M.neighbours(data.train, st.probe[0], st.probe[1], st.k) : [];
            if (user) {
                const inner = M.nodes(tree).filter(n => n.kids), rootBest = M.bestSplit(M.root(data.train), data.train);
                const half = st.tau === 0.5;                          // tapşırıqların dəqiqliyi həmişə adi (0,5) hədlə ölçülür
                const s = {
                    ds: st.ds, mode: st.mode, splits: inner.length, manualOnly: inner.every(n => n.split.manual), ref2: curve[2].train,
                    train: half ? now.train : M.accuracy(M.confusion(f, data.train)), val: half ? now.val : M.accuracy(M.confusion(f, data.val)),
                    rootManual: !!tree.split?.manual, rootGain: tree.split?.gain ?? 0, bestGain: rootBest?.gain ?? 1, bestVal: Math.max(...curve.map(p => p.val)),
                    k: st.k, tried: st.tried[st.ds], val1: scoreK(1).val,
                };
                for (const id of ["gini", "manual-split", "overfit", "knn"]) if (M.checks[id](s)) done(id);
                if (st.ds === "fruit" && st.tau !== 0.5) {
                    const goal = M.prGoal(cv);
                    if (goal && !st.pr[goal]) { st.pr[goal] = true; ctx.sound?.play("clink", {volume: 0.5}); ctx.toast(goal === "recall" ? `Tamlıq ${pct(M.recall(cv))}: demək olar, bütün armudlar tapıldı — əvəzində ${cv.fp} alma səhvən armud sayıldı.` : `Dəqiqlik ${pct(M.precision(cv))}: «armud» deyiləndə model demək olar yanılmır — əvəzində ${cv.fn} armud gözdən qaçdı.`, {kind: "ok", duration: 6000}); }
                    if (st.pr.recall && st.pr.precision) done("precision-recall");
                }
            }
            sync();
        }
        function done(id) { ctx.complete?.(id); }
        function burst(x, y, color) { sparks.emit({x, y, count: 14, kind: "spark", spread: 6.283, speed: 200, life: 0.6, size: 4, color, drag: 1.6}); }

        // ── ağac əməliyyatları ────────────────────────────────────────
        function cut(leaf, f, t, manual) {
            if (!M.splitLeaf(leaf, data.train, f, t, manual)) { ctx.toast("Bu kəsim heç nəyi ayırmır: xəttin hər iki tərəfində ən azı bir öyrətmə nöqtəsi qalmalıdır.", {kind: "warn"}); return false; }
            now.lastGain = leaf.split.gain;
            const [x0, x1, y0, y1] = leaf.box;
            for (let i = 0; i <= 6; i++) burst(f ? P.px(x0 + ((x1 - x0) * i) / 6) : P.px(t), f ? P.py(t) : P.py(y0 + ((y1 - y0) * i) / 6), manual ? "#fde68a" : "#ffffff");
            ctx.sound?.play(manual ? "clink" : "tick", {volume: 0.5, pitch: 1 + leaf.depth * 0.08});
            return true;
        }
        function bestCut() {
            let pick = null;
            for (const leaf of M.leaves(tree)) { const s = M.bestSplit(leaf, data.train); if (s && (!pick || s.gain * leaf.idx.length > pick.s.gain * pick.leaf.idx.length)) pick = {leaf, s}; }
            if (!pick) { ctx.toast("Bütün yarpaqlar təmizdir: kəsməyə yer qalmayıb.", {kind: "warn"}); return; }
            cut(pick.leaf, pick.s.f, pick.s.t, false); evaluate(); ctx.changed();
        }
        function setDepth(d) {
            st.auto = d; tree = M.grow(data.train, d); view.hot = null; now.lastGain = null;
            if (!st.seen[st.ds].includes(d)) st.seen[st.ds].push(d);
            ctx.sound?.play("tick", {volume: 0.4, pitch: 0.8 + d * 0.08});
            evaluate(); ctx.changed();
        }
        const ghostAt = p => {
            if (st.mode !== "tree" || !P.has(p)) return null;
            const x = P.dx(p.x), y = P.dy(p.y), leaf = M.leafAt(tree, x, y), t = st.orient ? y : x;
            return {leaf, f: st.orient, t, at: st.orient ? x : y, gain: M.gain(leaf, data.train, st.orient, t)};
        };

        // ── səhnə ─────────────────────────────────────────────────────
        let dragging = false;
        stage.on("background", g => S.draw(g, stage, {
            mode: st.mode, data, tree, k: st.k, tau: st.tau, showVal: st.showVal, hot: view.hot, ghost: view.ghost, probe: st.probe, near: view.near, train: data.train,
            conf: view.conf, pulse: view.pulse, title: st.mode === "tree" ? `Ağac · dərinlik ${M.depth(tree)}, ${M.leaves(tree).length} yarpaq` : `kNN · k = ${st.k}`,
        }));
        stage.add({z: 5, cursor: "crosshair", hit: p => P.has(p),
            onPointerDown(p) {
                dragging = true;
                if (st.mode === "knn") {
                    const moveTo = q => { st.probe = [fx.clamp(P.dx(q.x), 0, 10), fx.clamp(P.dy(q.y), 0, 10)]; view.near = M.neighbours(data.train, st.probe[0], st.probe[1], st.k); };
                    moveTo(p); view.pulse = 1; stage.tween(view, {pulse: 0}, 0.4); ctx.sound?.play("click", {volume: 0.3});
                    return {move: moveTo, up() { dragging = false; ctx.changed(); }};
                }
                view.ghost = ghostAt(p);
                return {move(q) { view.ghost = ghostAt(q) || view.ghost; readGain(); }, up(q) {
                    dragging = false;
                    const gh = ghostAt(q); view.ghost = null;
                    if (!gh) { ctx.hint("Kəsim ləğv olundu: barmağı müstəvinin içində buraxın."); return; }
                    if (gh.leaf.depth >= M.DEPTH_MAX + 2) { ctx.toast("Ağac artıq çox dərindir.", {kind: "warn"}); return; }
                    if (cut(gh.leaf, gh.f, gh.t, true)) { evaluate(); ctx.changed(); }
                }};
            },
            update() {
                const p = stage.pointer;
                if (st.mode === "tree" && !dragging) { view.ghost = p.inside ? ghostAt(p) : null; view.hot = view.ghost?.leaf || null; readGain(); }
                else if (st.mode === "tree" && view.ghost) view.hot = view.ghost.leaf;
            }});
        function readGain() { read.set("gain", view.ghost ? fmt(view.ghost.gain, 3) : now.lastGain != null ? fmt(now.lastGain, 3) : "—"); }

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "tr", label: "Öyrətmə dəqiqliyi", color: "#f59e0b"}, {id: "va", label: "Yoxlama dəqiqliyi", color: "#0ea5e9"},
            {id: "pr", label: "Dəqiqlik (precision)", color: "#8b5cf6"}, {id: "re", label: "Tamlıq (recall)", color: "#0284c7"},
            {id: "size", label: "Model"}, {id: "gain", label: "Cini qazancı", color: "#ca8a04"},
            {id: "goal", label: "Vəziyyət", wide: true},
        ]);
        const modeChips = ctx.side.section("Model").chips({value: st.mode, options: MODES, onChange: v => { st.mode = v; if (v === "knn" && !st.tried[st.ds].includes(st.k)) st.tried[st.ds].push(st.k); view.ghost = null; view.hot = null; boxes(); evaluate(); ctx.changed(); ctx.sound?.play("whoosh", {volume: 0.3}); }});
        const treeBox = ctx.side.section("Qərar ağacı");
        const orientChips = treeBox.chips({label: "Əl kəsiminin istiqaməti (müstəvidə toxunub sürükləyin)", value: st.orient, options: [{value: 0, label: "Şaquli: çəki"}, {value: 1, label: "Üfüqi: rəng"}], onChange: v => { st.orient = v; ctx.changed(); }});
        const r1 = treeBox.row();
        r1.button({label: "Ən yaxşı kəsim (Cini)", kind: "primary", onClick: bestCut});
        r1.button({label: "Bir səviyyə böyüt", onClick: () => { if (!M.growLevel(tree, data.train, M.DEPTH_MAX)) ctx.toast("Böyüməyə yer yoxdur: yarpaqlar təmizdir və ya dərinlik həddə çatıb.", {kind: "warn"}); else { ctx.sound?.play("pop", {volume: 0.5}); evaluate(); ctx.changed(); } }});
        const r2 = treeBox.row();
        r2.button({label: "Son kəsimi geri al", onClick: () => { if (M.undo(tree)) { now.lastGain = null; ctx.sound?.play("drop", {volume: 0.4}); evaluate(); ctx.changed(); } }});
        r2.button({label: "Ağacı sil", onClick: () => { tree = M.root(data.train); st.auto = 0; now.lastGain = null; evaluate(false); ctx.changed(); }});
        const depthSlider = treeBox.slider({label: "Acgöz ağacın dərinliyi", min: 0, max: M.DEPTH_MAX, step: 1, value: st.auto, digits: 0, onInput: setDepth});
        const askDepth = treeBox.chips({label: "Yoxlama dəqiqliyi hansı dərinlikdə ən yüksəkdir?", value: null, options: [1, 2, 3, 4, 5, 6, 7, 8].map(d => ({value: d, label: String(d)})), onChange: v => {
            if (!M.depthsSeen(st.seen[st.ds])) { ctx.toast("Əvvəlcə sürgü ilə 1-dən 8-ə qədər bütün dərinlikləri yoxlayın: əyri aşağıdakı qrafikdə dolur.", {kind: "warn"}); askDepth.set(null); return; }
            st.ansDepth = v;
            if (M.bestDepths(curve).includes(v)) { done("best-depth"); ctx.sound?.play("ding"); } else ctx.toast("Düz deyil: qrafikdə mavi (yoxlama) əyrinin ən yüksək nöqtəsini tapın.", {kind: "warn"});
        }});
        const knnBox = ctx.side.section("k ən yaxın qonşu (kNN)");
        const kSlider = knnBox.slider({label: "Qonşu sayı (k)", min: 1, max: M.K_MAX, step: 2, value: st.k, digits: 0, onInput: v => {
            st.k = v; if (!st.tried[st.ds].includes(v)) st.tried[st.ds].push(v);
            ctx.sound?.play("tick", {volume: 0.4, pitch: 1.4 - v * 0.02}); evaluate(); ctx.changed();
        }});
        const knnNote = knnBox.note("");
        const common = ctx.side.section("Hədd və məlumat");
        const tauSlider = common.slider({label: "«Armud» demək üçün hədd", min: 0.1, max: 0.9, step: 0.05, value: st.tau, digits: 2, onInput: v => { st.tau = Math.round(v * 100) / 100; evaluate(); ctx.changed(); }});
        const valT = common.toggle({label: "Yoxlama nöqtələrini göstər", value: st.showVal, onChange: v => { st.showVal = v; ctx.changed(); }});
        const dsChips = common.chips({label: "Dəst", value: st.ds, options: Object.entries(M.DATASETS).map(([value, d]) => ({value, label: d.label})), onChange: v => { setData(v); ctx.sound?.play("whoosh", {volume: 0.35}); evaluate(false); ctx.changed(); }});
        const brief = common.note("");
        common.button({label: "Nəticəni cədvələ yaz", onClick: () => {
            rows.add([M.DATASETS[st.ds].label, st.mode === "tree" ? `ağac, dərinlik ${M.depth(tree)}` : `kNN, k = ${st.k}`, fmt(st.tau, 2), pct(now.train), pct(now.val), pct(M.precision(view.conf)), pct(M.recall(view.conf))]);
            ctx.sound?.play("click"); ctx.changed();
        }});
        ctx.side.section("Necə işləyir").note("Qərar ağacı müstəvini düz xətlərlə düzbucaqlılara bölür; hər yarpaq öz çoxluğunun adını verir. Cini qeyri-təmizliyi: 1 − p₀² − p₁² (0 — yarpaq təmizdir, 0,5 — yarıbayarı). Kəsimin qazancı — valideynin Cinisi ilə uşaqların çəkili orta Cinisinin fərqidir; alqoritm hər addımda ən böyük qazancı seçir (acgöz üsul). kNN yeni nöqtəni ən yaxın k öyrətmə nöqtəsinin səs çoxluğu ilə təyin edir. Yoxlama dəsti öyrətmədə iştirak etmir: modelin yeni məlumatda necə işləyəcəyini o göstərir. Dəqiqlik: «armud» deyilənlərin neçəsi armuddur; tamlıq: armudların neçəsi tapılıb. Meyvələr və rəqəmlər uydurmadır.", "key");

        const depthChart = ctx.bottom.chart({title: "Ağac: dəqiqlik dərinlik üzrə (yoxladığınız dərinliklər)", x: {label: "dərinlik", min: 0, max: M.DEPTH_MAX}, y: {label: "%", min: 40, max: 100}, series: [{id: "tr", color: "#f59e0b"}, {id: "trd", color: "#f59e0b", type: "dots"}, {id: "va", color: "#0ea5e9"}, {id: "vad", color: "#0ea5e9", type: "dots"}]});
        depthChart.el.append(ctx.bottom.legend([{label: "öyrətmə dəsti", color: "#f59e0b"}, {label: "yoxlama dəsti", color: "#0ea5e9"}]).el);
        const knnChart = ctx.bottom.chart({title: "kNN: dəqiqlik k üzrə (yoxladığınız k-lar)", x: {label: "k", min: 1, max: M.K_MAX}, y: {label: "%", min: 40, max: 100}, series: [{id: "tr", color: "#f59e0b"}, {id: "trd", color: "#f59e0b", type: "dots"}, {id: "va", color: "#0ea5e9"}, {id: "vad", color: "#0ea5e9", type: "dots"}]});
        knnChart.el.append(ctx.bottom.legend([{label: "öyrətmə dəsti", color: "#f59e0b"}, {label: "yoxlama dəsti", color: "#0ea5e9"}]).el);
        const rows = ctx.bottom.table({columns: ["Dəst", "Model", "Hədd", "Öyrətmə", "Yoxlama", "Dəqiqlik", "Tamlıq"], empty: "«Nəticəni cədvələ yaz» basın: modelləri burada müqayisə edin."});
        if (Array.isArray(saved.rows)) rows.load(saved.rows.slice(-50));

        function boxes() { treeBox.host.hidden = st.mode !== "tree"; knnBox.host.hidden = st.mode !== "knn"; }
        function sync() {
            const m = view.conf, seen = st.seen[st.ds].slice().sort((a, b) => a - b), tried = st.tried[st.ds].slice().sort((a, b) => a - b);
            read.set("tr", pct(now.train)); read.set("va", pct(now.val)); read.set("pr", pct(M.precision(m))); read.set("re", pct(M.recall(m)));
            read.set("size", st.mode === "tree" ? `dərinlik ${M.depth(tree)}, ${M.leaves(tree).length} yarpaq` : `k = ${st.k}`); readGain();
            const gap = now.train - now.val;
            read.set("goal", st.mode === "tree" && !tree.kids ? "ağac boşdur: ilk kəsimi qoyun" : gap > 0.1 ? `həddən artıq uyğunlaşma: fərq ${fmt(100 * gap, 0)} bənd` : gap > 0.05 ? `fərq ${fmt(100 * gap, 0)} bənd: model öyrətmə dəstinə çox bağlanır` : "öyrətmə və yoxlama dəqiqliyi yaxındır");
            modeChips.set(st.mode); orientChips.set(st.orient); depthSlider.set(st.auto); kSlider.set(st.k); tauSlider.set(st.tau); valT.set(st.showVal); dsChips.set(st.ds); askDepth.set(st.ansDepth);
            brief.set(M.DATASETS[st.ds].brief + ` Hədəf (əl ilə 3 kəsim): öyrətmə dəqiqliyi ≥ ${pct(curve[2].train - M.MANUAL_SLACK)}.`);
            knnNote.set(`Yoxlanmış k-lar: ${tried.length ? tried.join(", ") : "hələ yoxdur"}. k = 1-də öyrətmə dəqiqliyi həmişə 100 %-dir: hər nöqtə özünün ən yaxın qonşusudur.`);
            const d1 = seen.map(d => [d, 100 * curve[d].train]), d2 = seen.map(d => [d, 100 * curve[d].val]);
            depthChart.set("tr", d1); depthChart.set("trd", d1); depthChart.set("va", d2); depthChart.set("vad", d2);
            const k1 = tried.map(k => [k, 100 * scoreK(k).train]), k2 = tried.map(k => [k, 100 * scoreK(k).val]);
            knnChart.set("tr", k1); knnChart.set("trd", k1); knnChart.set("va", k2); knnChart.set("vad", k2);
        }
        boxes(); evaluate(false);
        if (!ctx.saved) ctx.hint("Müstəvidə toxunub sürükləyin: sarı xətt kəsimdir, yanında Cini qazancı görünür. Buraxanda ağac böyüyür.");
        return {
            save: () => ({ds: st.ds, mode: st.mode, orient: st.orient, k: st.k, tau: st.tau, showVal: st.showVal, auto: st.auto, seen: st.seen, tried: st.tried, pr: st.pr, probe: st.probe, tree: M.plain(tree), rows: rows.rows()}),
            reset() {
                Object.assign(st, {mode: "tree", orient: 0, k: 5, tau: 0.5, showVal: false, pr: {recall: false, precision: false}, probe: [5, 5]});
                for (const id of Object.keys(M.DATASETS)) { st.seen[id] = []; st.tried[id] = []; }
                setData("fruit"); now.lastGain = null; rows.clear(); boxes(); evaluate(false); ctx.changed();
            },
            destroy() {},
        };
    },
};
