// Meşə və su təsərrüfatı · Ağac ölçmə (taksasiya). Sınaq meydançasında müşahidəçini sürükləyin: klinometr məsafəni və
// bucaqları göstərir, lent 1,3 m-də gövdənin çevrəsini ölçür. Hündürlüyü, diametri, həcmi özünüz hesablayıb jurnala yazın.
import * as M from "./agro_tree_model.js";
import {GY, INSET, SC, createScene, insetH, insetY, mx, px} from "./agro_tree_scene.js";

const SEED = 7;
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const defaults = () => ({seed: SEED, sel: 0, xo: 6, th: 0.8, rows: [], stock: null});

export default {
    id: "agro_tree",
    title: "Ağac ölçmə (taksasiya)",
    goal: "Sınaq meydançasındakı ağacları ölçün: klinometrlə hündürlüyü, lentlə 1,3 m-dəki diametri tapın, gövdənin həcmini hesablayın və meşənin hektara ehtiyatını çıxarın.",
    width: 1200, height: 720,
    tasks: [
        {id: "height", text: "Bir ağacın hündürlüyünü ±5 % dəqiqliklə hesablayıb jurnala yazın: h = D · (tg α − tg β)"},
        {id: "angle", text: "Eyni ağacı iki yerdən ölçüb yazın: təpə bucağı 40–50° olan yerdən (±5 %) və 68°-dən dik görünən yerdən. Fərqi müqayisə edin"},
        {id: "dbh", text: "Lenti düz 1,3 m-ə qoyun və diametri ±2 % dəqiqliklə yazın: d = C / π"},
        {id: "volume", text: "Bir gövdənin həcmini ±8 % dəqiqliklə yazın: V = g · h · f, burada g = π · d² / 4"},
        {id: "tally", text: "Meydançadakı 7 ağacın hamısını ölçün: hər birinin jurnalda düzgün hündürlüyü (±5 %) və diametri (±2 %) olsun"},
        {id: "stock", text: "Meydança 0,05 ha-dır. Meşənin hektara ehtiyatını (m³/ha) ±8 % dəqiqliklə tapıb yoxlayın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults(); if (saved) load(saved);
        let trees = M.createPlot(st.seed), held = "", leafT = 0;
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        const tree = () => trees[st.sel], reading = () => M.measure(tree(), st.xo);
        function load(s) {
            st.seed = Math.round(num(s.seed, 1, 1e6, SEED)); st.sel = Math.round(num(s.sel, 0, M.COUNT - 1, 0)); st.xo = num(s.xo, 0, M.XMAX, 6); st.th = num(s.th, 0.3, 2, 0.8);
            const opt = (v, a, b) => (Number.isFinite(v) && v > 0 ? num(v, a, b, null) : null);
            st.rows = (Array.isArray(s.rows) ? s.rows : []).filter(r => r && ["t", "D", "top", "topP", "baseP", "th", "C"].every(k => Number.isFinite(r[k]))).slice(-40)
                .map(r => ({t: Math.round(num(r.t, 0, M.COUNT - 1, 0)), D: num(r.D, M.DMIN, M.XMAX, 10), top: num(r.top, 0, 90, 45), topP: num(r.topP, 0, 9999, 100), baseP: num(r.baseP, -100, 0, -8), th: num(r.th, 0.3, 2, 1.3), C: num(r.C, 1, 400, 100), h: opt(r.h, 0, 999), d: opt(r.d, 0, 999), v: opt(r.v, 0, 999)}));
            st.stock = Number.isFinite(s.stock) ? num(s.stock, 0, 1e5, 0) : null;
        }
        /** Müşahidəçi ağacın içində dayana bilməz: ən azı DMIN aralı. */
        function place(x) {
            let v = num(Math.round(x * 10) / 10, 0, M.XMAX, 6); const tx = tree().x;
            if (Math.abs(v - tx) < M.DMIN) v = v >= tx ? tx + M.DMIN : tx - M.DMIN;
            st.xo = Math.round(v * 10) / 10;
        }
        function select(i) { if (i === st.sel) return; st.sel = i; place(st.xo); ctx.sound?.play("tick"); sync(); ctx.changed(); }
        const sign = e => `${e >= 0 ? "+" : "−"}${fmt(Math.abs(100 * e), 1)} %`;

        // ── jurnal ────────────────────────────────────────────────
        function field(inp, name) {
            const raw = inp.get(); if (!raw) { inp.message(""); return null; }
            const v = M.parseNum(raw); if (!(v > 0)) { inp.message(`${name}: ədəd yazın, məsələn 21,4`, "error"); return NaN; }
            inp.message(""); return v;
        }
        function record() {
            const h = field(hIn, "Hündürlük"), d = field(dIn, "Diametr"), v = field(vIn, "Həcm");
            if ([h, d, v].some(Number.isNaN)) { ctx.sound?.play("error", {volume: 0.5}); return; }
            const row = M.makeRow(tree(), st.xo, st.th, {h, d, v}); st.rows.push(row); if (st.rows.length > 40) st.rows.shift();
            const t = tree(), notes = [];
            if (row.h != null) notes.push(`hündürlük ${sign(M.relErr(row.h, t.H))}`);
            if (row.d != null) notes.push(Math.abs(row.th - M.BH) > M.TOL.tape ? `lent ${fmt(row.th, 2)} m-dədir, 1,3 m-də deyil` : `diametr ${sign(M.relErr(row.d, t.d))}`);
            if (row.v != null) notes.push(`həcm ${sign(M.relErr(row.v, M.trueVolume(t)))}`);
            const good = (row.h == null || M.heightOk(row, trees)) && (row.d == null || M.dbhOk(row, trees)) && (row.v == null || M.volumeOk(row, trees));
            ctx.toast(notes.length ? `Ağac ${t.i + 1}, xəta: ${notes.join("; ")}.` : `Ağac ${t.i + 1}: göstəricilər yazıldı. Hesabladığınız h, d, V-ni də daxil edin.`, {kind: notes.length ? (good ? "ok" : "warn") : ""});
            ctx.sound?.play(notes.length && good ? "ding" : "click"); if (notes.length && good) parts.emit({x: px(t.x), y: GY - t.H * SC * 0.7, count: 14, kind: "spark", color: "#ffe27a", speed: 120, spread: 6.28, life: 0.8, size: 3});
            ctx.announce(`Ağac ${t.i + 1} jurnala yazıldı`);
            for (const inp of [hIn, dIn, vIn]) inp.set("");
            check(); showRows(); sync(); ctx.changed();
        }
        function check() {
            if (st.rows.some(r => M.heightOk(r, trees))) ctx.complete?.("height");
            if (M.angleTask(st.rows, trees)) ctx.complete?.("angle");
            if (st.rows.some(r => M.dbhOk(r, trees))) ctx.complete?.("dbh");
            if (st.rows.some(r => M.volumeOk(r, trees))) ctx.complete?.("volume");
            if (M.tallyDone(st.rows, trees)) ctx.complete?.("tally");
        }
        function checkStock(raw) {
            const v = M.parseNum(raw); if (!(v > 0)) { stockIn.message("Ədəd yazın, məsələn 312,5", "error"); return; }
            st.stock = v; ctx.changed();
            if (M.stockOk(v, trees)) { stockIn.message(`Düzdür: xəta ${sign(M.relErr(v, M.stockPerHa(trees)))}.`, "ok"); ctx.complete?.("stock"); ctx.sound?.play("ding"); }
            else { stockIn.message("Hələ uyğun gəlmir. Yeddi gövdənin həcmini toplayın və 0,05 ha-ya bölün.", "error"); ctx.sound?.play("error", {volume: 0.5}); }
        }
        /** Hər ağacın jurnaldakı son həcmi. */
        function tallySum() { let sum = 0, n = 0; for (const t of trees) { const r = st.rows.filter(q => q.t === t.i && q.v != null).pop(); if (r) { sum += r.v; n++; } } return {sum, n}; }
        function newPlot() { st.seed += 1; trees = M.createPlot(st.seed); st.rows = []; st.stock = null; st.sel = 0; place(6); stockIn.set(""); stockIn.message(""); showRows(); sync(); ctx.changed(); ctx.toast("Yeni meydança: ağaclar başqadır, qayda eynidir.", {}); }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", dt => {
            leafT -= dt; if (leafT > 0) return; leafT = 0.5;
            const t = trees[Math.floor(stage.time * 3.7) % trees.length];
            parts.emit({x: px(t.x), y: GY - t.H * SC * 0.75, jitter: 30, jitterY: 40, kind: "dot", color: M.species(t.sp).conifer ? "#8a6a3a" : "#c9a23a", vx: 14, vy: 26, gravity: 20, drag: 0.6, wobble: 26, life: 5, size: 2.6, floor: GY + 6});
        });
        stage.on("background", g => {
            const t = stage.time, tr = tree(), m = reading();
            V.backdrop(g, t); V.birds(g, t);
            for (const o of trees) if (o !== tr) { g.globalAlpha = 0.78; V.tree(g, o, t, false); g.globalAlpha = 1; }
            V.tree(g, tr, t, true); V.band(g, tr, st.th); V.rays(g, tr, st.xo, m, t);
            V.observer(g, st.xo, tr.x >= st.xo ? 1 : -1, t, held === "obs");
            V.inset(g, tr, st.th, M.tape(tr, st.th), held === "tape", t);
        });
        const inInset = p => p.x >= INSET.x && p.x <= INSET.x + INSET.w && p.y >= INSET.y && p.y <= INSET.y + INSET.h;
        stage.add({z: 12, cursor: "ns-resize", hit: p => inInset(p) && p.x > INSET.x + 40 && p.y > insetY(2.2) - 12 && p.y < insetY(0) + 12, onPointerDown(p) {
            const set = q => { const v = num(Math.round(insetH(q.y) * 20) / 20, 0.3, 2, 1.3); if (v !== st.th) { st.th = v; ctx.sound?.play("tick", {volume: 0.25}); sync(); } };
            held = "tape"; set(p); ctx.hint(""); return {move: set, up() { held = ""; ctx.changed(); }};
        }});
        stage.add({z: 10, cursor: "ew-resize", hit: p => !inInset(p) && Math.abs(p.x - px(st.xo)) < 30 && p.y > GY - 62 && p.y < GY + 30, onPointerDown() {
            held = "obs"; ctx.hint("");
            return {move(q) { place(mx(q.x)); sync(); }, up() { held = ""; ctx.sound?.play("pop", {volume: 0.4}); ctx.changed(); }};
        }});
        const treeAt = p => (inInset(p) ? -1 : trees.findIndex(t => Math.abs(p.x - px(t.x)) < 24 && p.y > GY - t.H * SC - 10 && p.y < GY + 24));
        stage.add({z: 5, cursor: "pointer", hit: p => treeAt(p) >= 0, onPointerDown(p) { const i = treeAt(p); return {up(q) { if (treeAt(q) === i) select(i); }}; }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Cihazların göstəricisi").readouts([
            {id: "D", label: "Ağaca qədər məsafə D", unit: "m", digits: 1, color: "#3a2a18"}, {id: "top", label: "Təpəyə baxış α", color: "#e0492c"},
            {id: "base", label: "Dibə baxış β", color: "#1f6fd0"}, {id: "C", label: "Lent: gövdənin çevrəsi C", unit: "sm", digits: 1, color: "#b8860b"},
            {id: "th", label: "Lentin hündürlüyü", unit: "m", digits: 2, color: "#b8860b"}, {id: "f", label: "Növ və forma əmsalı f", color: "#2c7550"},
        ]);
        const pick = ctx.side.section("Ölçmə");
        const treeC = pick.chips({label: "Ağac", value: st.sel, options: trees.map((t, i) => ({value: i, label: String(i + 1)})), onChange: select});
        const xoS = pick.slider({label: "Müşahidəçinin yeri", min: 0, max: M.XMAX, step: 0.1, value: st.xo, unit: "m", digits: 1, onInput: v => { place(v); sync(true); }, onChange: () => { sync(); ctx.changed(); }});
        const thS = pick.slider({label: "Lentin hündürlüyü", min: 0.3, max: 2, step: 0.05, value: st.th, unit: "m", digits: 2, onInput: v => { st.th = v; sync(true); }, onChange: () => ctx.changed()});
        const calc = ctx.side.section("Hesabladığınız qiymətlər");
        const hIn = calc.input({label: "Hündürlük h, m", placeholder: "məs. 21,4", maxLength: 8}), dIn = calc.input({label: "Diametr d, sm", placeholder: "məs. 32,5", maxLength: 8});
        const vIn = calc.input({label: "Gövdənin həcmi V, m³", placeholder: "məs. 0,85", maxLength: 8});
        calc.button({label: "Jurnala yaz", kind: "primary", onClick: record});
        const sums = ctx.side.section("Meydança").readouts([{id: "n", label: "Həcmi yazılan ağac", color: "#2c7550"}, {id: "sum", label: "Jurnal üzrə ΣV", unit: "m³", digits: 3, color: "#2c7550"}]);
        const plotS = ctx.side.section("Hektara ehtiyat");
        const stockIn = plotS.input({label: "Ehtiyat, m³/ha", placeholder: "məs. 312,5", submitLabel: "Yoxla", maxLength: 8, value: st.stock != null ? fmt(st.stock) : "", onSubmit: checkStock});
        plotS.button({label: "Yeni meydança", onClick: newPlot});
        ctx.side.section("Necə işləyir").note(`Klinometr gözün səviyyəsindən (${fmt(M.EYE, 1)} m) təpəyə və dibə baxış bucağını dərəcə və faizlə (100 · tg) göstərir, ona görə h = D · (α % − β %) / 100; β mənfidir. Bucaq 45°-yə yaxın olanda xəta ən azdır: çox yaxından təpə budaqların arxasında qalır və hündürlük şişir. Diametr yerdən 1,3 m-də ölçülür (dibdə gövdə qalınlaşır): d = C / π. En kəsiyi g = π · d² / 4 (d metrlə), həcm V = g · h · f; forma əmsalı f gövdənin silindrdən nə qədər nazik olduğunu göstərir. Hektara ehtiyat = ΣV / meydançanın sahəsi. Ağacların ölçüləri, cihazın xətası (±0,5°) və f qiymətləri şərtidir.`);
        const chart = ctx.bottom.chart({title: "Hündürlük əyrisi: jurnaldakı d və h", x: {label: "d, sm", min: 10, max: 60}, y: {label: "h, m", min: 0, max: 36}, series: [{id: "p", color: "#2c7550", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Ağac", "D, m", "α", "β, %", "Lent", "h, m", "d, sm", "g, m²", "V, m³", "Xəta: h / d / V"], max: 40, empty: "Jurnal boşdur: ağacı ölçün, h, d və V-ni hesablayıb «Jurnala yaz» basın."});
        function showRows() {
            table.clear();
            for (const r of st.rows) {
                const t = trees[r.t], e = [r.h != null ? sign(M.relErr(r.h, t.H)) : "—", r.d != null ? sign(M.relErr(r.d, t.d)) : "—", r.v != null ? sign(M.relErr(r.v, M.trueVolume(t))) : "—"];
                table.add([`${r.t + 1} · ${M.species(t.sp).label}`, fmt(r.D, 1), `${r.topP} % (${fmt(r.top, 1)}°)`, String(r.baseP).replace("-", "−"), `${fmt(r.th, 2)} m: ${fmt(r.C, 1)} sm`, r.h != null ? fmt(r.h) : "—", r.d != null ? fmt(r.d) : "—", r.d != null ? fmt(M.basal(r.d), 4) : "—", r.v != null ? fmt(r.v) : "—", e.join(" / ")]);
            }
            chart.set("p", st.rows.filter(r => r.h != null && r.d != null).map(r => [r.d, r.h]));
        }
        function sync(soft) {
            const t = tree(), m = reading(), sp = M.species(t.sp), s = tallySum();
            read.set("D", m.D); read.set("top", `${fmt(m.top, 1)}° · ${m.topP} %`); read.set("base", `${fmt(m.base, 1)}° · ${m.baseP} %`.replace(/-/g, "−"));
            read.set("C", M.tape(t, st.th)); read.set("th", st.th); read.set("f", `${sp.label}: f = ${fmt(sp.f, 2)}`);
            sums.set("n", `${s.n} / ${M.COUNT}`); sums.set("sum", s.sum);
            treeC.set(st.sel); if (!soft) { xoS.set(st.xo); thS.set(st.th); }
        }
        place(st.xo); sync(); showRows();
        if (!ctx.saved) ctx.hint("Sarı dəbilqəli müşahidəçini sürükləyin; solda lenti gövdə boyu çəkin. Ağacı seçmək üçün ona toxunun.");
        return {
            save: () => ({seed: st.seed, sel: st.sel, xo: st.xo, th: st.th, rows: st.rows, stock: st.stock}),
            reset() { Object.assign(st, defaults()); trees = M.createPlot(st.seed); parts.clear(); for (const inp of [hIn, dIn, vIn, stockIn]) { inp.set(""); inp.message(""); } place(st.xo); sync(); showRows(); },
            destroy() { parts.clear(); },
        };
    },
};
