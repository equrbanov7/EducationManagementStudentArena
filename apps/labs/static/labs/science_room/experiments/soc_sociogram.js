// Sosial iş · Sosiometriya. Uydurma 24 nəfərlik sinif: sorğunun cədvəli sosioqrama çevrilir (düyünləri sürükləyin, oxlar seçimdir).
// Təcrid olunmuş, ulduz və rədd edilən şagirdləri, qruplaşmanı tapın, birlik indeksini hesablayın; sonra oturma planını dəyişib
// növbəti sorğuda nəyin dəyişdiyinə baxın. Məntiq soc_sociogram_model.js-də, rəsm soc_sociogram_scene.js-dədir.
import * as M from "./soc_sociogram_model.js";
import {BOX, MARKS, R, createScene, seatAt, seatPos} from "./soc_sociogram_scene.js";

const ORD = ["", "1-ci", "2-ci", "3-cü", "4-cü"];
const MODES = ["iso", "star", "rej", "clique"];
const defaults = () => ({ix: 0, hist: [], seats: null, view: "graph", mode: "iso", marks: {iso: [], star: [], rej: [], clique: []}, known: {iso: false, star: false, rej: false, coh: false}, pairs: 0, pct: 0, showNeg: false, spring: true, pos: null, sel: -1});
const ids = a => (Array.isArray(a) ? [...new Set(a.filter(v => Number.isInteger(v) && v >= 0 && v < M.N))] : []);

export default {
    id: "soc_sociogram",
    title: "Sosiometriya",
    goal: "Sinifdə aparılmış sosiometrik sorğunu sosioqrama çevirin: kimin təcrid olunduğunu, kimin «ulduz» olduğunu və qrupun nə qədər birləşdiyini tapın, sonra oturma planını dəyişib heç kəsi kənarda qoymayın.",
    width: 1200, height: 720,
    tasks: [
        {id: "isolated", text: "Heç kimdən seçim almayan (təcrid olunmuş) bütün şagirdləri sosioqramda işarələyin və «İşarələri yoxla» basın"},
        {id: "stars", text: `«Ulduz» (ən azı ${M.STAR} seçim alan) və rədd edilən (ən azı ${M.REJECT} «seçmirəm» alan) şagirdləri ayrı-ayrı işarələyib yoxlayın`},
        {id: "cohesion", text: "Qarşılıqlı seçim cütlərini sayın və qrupun birlik indeksini hesablayın: C = cütlər / (N · d / 2), N = 24, d = 3 (±1 %)"},
        {id: "clique", text: "Ən böyük qruplaşmanı tapın: qarşılıqlı seçimlərlə bir-birinə bağlanan şagirdlərin hamısını işarələyin"},
        {id: "targeted", text: `Nöqtəli müdaxilə: ən çox ${M.MOVES} şagirdin masasını dəyişin ki, növbəti sorğuda təcrid olunmuşlar ən azı ${M.DROP} nəfər azalsın`},
        {id: "include", text: "Elə oturma planı qurun ki, növbəti sorğuların birində heç bir şagird təcrid olunmuş qalmasın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), st = defaults();
        let cls, S, T, first, prev, edgeAlpha = 1, drag = null;
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        const plans = () => [cls.seats0, ...st.hist], round = () => st.hist.length + 1;
        function load(s) {
            if (!s || typeof s !== "object") return;
            st.ix = Number.isInteger(s.ix) ? ((s.ix % M.SEEDS.length) + M.SEEDS.length) % M.SEEDS.length : 0; cls = M.createClass(M.SEEDS[st.ix]);
            st.hist = (Array.isArray(s.hist) ? s.hist : []).slice(0, M.MAX_SURVEYS - 1).map(h => M.cleanSeats(h, cls.seats0)); st.seats = M.cleanSeats(s.seats, st.hist.at(-1) || cls.seats0);
            if (s.view === "seats") st.view = "seats"; if (MODES.includes(s.mode) || s.mode === "look") st.mode = s.mode;
            for (const m of MODES) st.marks[m] = ids(s.marks?.[m]); for (const k of Object.keys(st.known)) st.known[k] = s.known?.[k] === true;
            st.pairs = Math.round(fx.clamp(+s.pairs || 0, 0, 36)); st.pct = Math.round(fx.clamp(+s.pct || 0, 0, 100)); st.showNeg = s.showNeg === true; st.spring = s.spring !== false;
            if (Array.isArray(s.pos) && s.pos.length === M.N && s.pos.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))) st.pos = s.pos.map(p => ({x: fx.clamp(p.x, BOX.x, BOX.x + BOX.w), y: fx.clamp(p.y, BOX.y, BOX.y + BOX.h)}));
        }
        function rebuild() {
            cls ||= M.createClass(M.SEEDS[st.ix]); st.seats ||= cls.seats0.slice(); st.pos ||= M.circle(cls.seats0, BOX);
            const all = plans(); S = M.survey(cls, all); T = M.stats(S); first = M.stats(M.survey(cls, [cls.seats0])); prev = all.length > 1 ? M.stats(M.survey(cls, all.slice(0, -1))) : null;
        }
        load(ctx.saved); rebuild();
        const names = list => (list.length ? list.map(i => cls.names[i]).join(", ") : "—");
        const allKnown = () => st.known.iso && st.known.star && st.known.rej;

        // ── sorğular və müdaxilə ──────────────────────────────────
        function nextSurvey() {
            if (round() >= M.MAX_SURVEYS) { ctx.toast("Tədris ilinin dörd sorğusu bitdi. «İlk sorğuya qayıt» və ya «Yeni sinif» basın.", {kind: "warn"}); return; }
            const before = T, moved = M.movedCount(plans().at(-1), st.seats); st.hist.push(st.seats.slice()); rebuild(); for (const m of MODES) st.marks[m] = [];
            edgeAlpha = 0; stage.tween({get v() { return edgeAlpha; }, set v(x) { edgeAlpha = x; }}, {v: 1}, 0.9); ctx.sound?.play("whoosh", {volume: 0.4});
            for (const i of before.isolates) if (!T.isolates.includes(i)) { const p = st.view === "graph" ? st.pos[i] : seatPos(st.seats.indexOf(i)); parts.emit({x: p.x, y: p.y, count: 14, kind: "spark", speed: 150, spread: 6.28, life: 0.9, size: 4, color: "#0f9d8a"}); parts.emit({x: p.x, y: p.y, kind: "ring", size: 30, life: 0.7, color: "#0f9d8a"}); }
            const d = T.isolates.length - before.isolates.length, dc = Math.round(100 * (T.cohesion - before.cohesion));
            ctx.toast(`${ORD[round()]} sorğu: təcrid olunmuş ${T.isolates.length} nəfər (${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d)}), birlik indeksi ${dc >= 0 ? "+" : "−"}${Math.abs(dc)} bənd. Masası dəyişən: ${moved} şagird.`, {kind: d < 0 ? "ok" : ""});
            if (M.targeted(T, before, moved)) { ctx.complete?.("targeted"); ctx.sound?.play("ding"); }
            if (M.included(T, round())) { ctx.complete?.("include"); ctx.sound?.play("ding"); }
            ctx.announce(`${ORD[round()]} sorğu, təcrid olunmuş ${T.isolates.length} nəfər`); sync(); fill(); ctx.changed();
        }
        function restart(newClass) {
            if (newClass) { st.ix = (st.ix + 1) % M.SEEDS.length; cls = null; st.pos = null; Object.assign(st.known, {iso: false, star: false, rej: false, coh: false}); }
            st.hist = []; st.seats = null; st.sel = -1; for (const m of MODES) st.marks[m] = []; rebuild(); st.seats = cls.seats0.slice(); sync(); fill(); ctx.changed();
            ctx.toast(newClass ? "Yeni sinif: şagirdlər və münasibətlər başqadır." : "İlk sorğuya və ilkin oturma planına qayıtdınız.", {});
        }
        function check() {
            const m = st.mode, marked = st.marks[m] || [];
            if (m === "look") { ctx.toast("Əvvəlcə nəyi işarələdiyinizi seçin: təcrid olunmuş, ulduz, rədd edilən və ya qruplaşma.", {kind: "warn"}); return; }
            if (!marked.length) { ctx.toast("Əvvəlcə sosioqramda şagirdlərin üstünə toxunub işarə qoyun.", {kind: "warn"}); return; }
            let ok, tip;
            if (m === "clique") { ok = M.cliqueOk(marked, T); tip = "Qruplaşma yaşıl (qarşılıqlı) oxlarla bağlanır: ən çox şagirdi birləşdirən zənciri tam işarələyin, kənardan heç kimi qatmayın."; }
            else { const j = M.judge(marked, m === "iso" ? T.isolates : m === "star" ? T.stars : T.rejected); ok = j.ok; tip = (j.extra ? "Siyahıda artıq şagird var. " : "") + (j.missing ? "Hələ tapılmayan var. " : "") + (m === "iso" ? "Təcrid olunmuş şagirdə heç bir seçim oxu gəlmir." : m === "star" ? `Ulduza ən azı ${M.STAR} ox gəlir.` : `Rədd edilənə ən azı ${M.REJECT} qırmızı ox gəlir («Seçmədiklərini göstər»i açın).`); }
            if (!ok) { ctx.sound?.play("error", {volume: 0.5}); ctx.toast(tip, {kind: "warn"}); return; }
            ctx.sound?.play("ding"); for (const i of marked) parts.emit({x: st.pos[i].x, y: st.pos[i].y, kind: "ring", size: 34, life: 0.8, color: MARKS[m].color});
            if (m === "clique") { ctx.complete?.("clique"); ctx.toast(`Düzdür: ${marked.length} nəfərlik qruplaşma. Qapalı qrup içəridə güclü, kənara qarşı isə qapalı ola bilər.`, {kind: "ok"}); }
            else { st.known[m] = true; if (m === "iso") ctx.complete?.("isolated"); if (st.known.star && st.known.rej) ctx.complete?.("stars"); ctx.toast(m === "iso" ? "Düzdür. Təcrid olunmuş şagirdlər sosioqramda qırıq halqa ilə göstəriləcək." : m === "star" ? "Düzdür: «ulduz»lar tapıldı." : "Düzdür. Rədd edilmə təcriddən fərqlidir: şagird diqqətdədir, amma mənfi.", {kind: "ok"}); }
            sync(); fill(); ctx.changed();
        }
        function answer() {
            if (M.cohesionAnswer(st.pairs, st.pct, T)) { st.known.coh = true; ctx.complete?.("cohesion"); ctx.sound?.play("ding"); ctx.toast(`Düzdür: ${st.pairs} cüt / 36 = ${fmt(100 * T.cohesion, 0)} %.`, {kind: "ok"}); sync(); fill(); ctx.changed(); return; }
            ctx.sound?.play("error", {volume: 0.5}); ctx.toast(st.pairs !== T.pairs.length ? "Cütlərin sayı düz deyil: hər qalın yaşıl xətt bir qarşılıqlı cütdür." : "Cütlər düzdür, indeks yox: cütlərin sayını 36-ya (24 · 3 / 2) bölün.", {kind: "warn"});
        }
        function toggleMark(i) { const list = st.marks[st.mode]; if (!list) { st.sel = st.sel === i ? -1 : i; return; } const k = list.indexOf(i); if (k >= 0) list.splice(k, 1); else list.push(i); ctx.sound?.play("tick", {volume: 0.5}); }
        function swapSeats(a, b) {
            if (round() >= M.MAX_SURVEYS) { ctx.toast("Son sorğu aparılıb. Yeni plan üçün «İlk sorğuya qayıt» basın.", {kind: "warn"}); return; }
            st.seats = M.swap(st.seats, a, b); ctx.sound?.play("pop", {volume: 0.5}); ctx.hint(""); sync(); ctx.changed();
        }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", (dt, real) => { if (st.spring && st.view === "graph") for (let k = 0; k < 2; k++) M.relax(st.pos, S, BOX, Math.min(0.02, real || dt || 0.016), drag?.i ?? -1); });
        stage.on("background", g => {
            const t = stage.time;
            if (st.view === "graph") {
                V.board(g, stage.W, stage.H, t); V.edges(g, S, st.pos, {t, alpha: edgeAlpha, showNeg: st.showNeg, focus: st.sel});
                V.nodes(g, {cls, pos: st.pos, seats: plans().at(-1), kinds: kindsShown(), marks: st.marks[st.mode] || [], markColor: MARKS[st.mode]?.color || "#64748b", sel: st.sel, drag: drag?.i ?? -1, t});
                V.graphLegend(g, stage.W, stage.H, st.showNeg);
            } else { V.room(g, stage.W, stage.H, t); V.tables(g, {cls, seats: st.seats, sel: st.sel, drag, kinds: st.known.iso ? T.kind : null, t}); V.interestLegend(g, stage.W, stage.H); }
            kit.draw.tag(g, `${ORD[round()]} sorğu`, 60, 26, {align: "left", size: 15, bg: "rgba(20,38,58,.9)", color: "#ffe3a0"});
        });
        const kindsShown = () => T.kind.map(k => ((k === "isolated" && st.known.iso) || (k === "star" && st.known.star) || (k === "rejected" && st.known.rej) ? k : null));
        const nodeAt = p => { let best = -1, bd = R + 8; st.pos.forEach((q, i) => { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; best = i; } }); return best; };
        stage.add({z: 10, cursor: "grab", hit: p => (st.view === "graph" ? nodeAt(p) >= 0 : seatAt(p, R + 10) >= 0), onPointerDown(p) {
            let moved = false;
            if (st.view === "graph") {
                const i = nodeAt(p), off = {x: p.x - st.pos[i].x, y: p.y - st.pos[i].y}; drag = {i};
                return {move(q) { if (!moved && Math.hypot(q.x - p.x, q.y - p.y) < 6) return; moved = true; st.pos[i] = {x: fx.clamp(q.x - off.x, BOX.x, BOX.x + BOX.w), y: fx.clamp(q.y - off.y, BOX.y, BOX.y + BOX.h)}; },
                    up() { drag = null; if (moved) { ctx.changed(); return; } toggleMark(i); sync(); ctx.changed(); }};
            }
            const i = st.seats[seatAt(p, R + 10)]; drag = {i, x: p.x, y: p.y};
            return {move(q) { if (!moved && Math.hypot(q.x - p.x, q.y - p.y) < 6) return; moved = true; drag.x = q.x; drag.y = q.y; },
                up(q) {
                    drag = null;
                    if (moved) { const s = seatAt(q, 80); if (s >= 0 && st.seats[s] !== i) swapSeats(i, st.seats[s]); return; }
                    if (st.sel >= 0 && st.sel !== i) { swapSeats(st.sel, i); st.sel = -1; } else st.sel = st.sel === i ? -1 : i; sync();
                }};
        }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "round", label: "Sorğu", color: "#1f4f7a"}, {id: "iso", label: "Təcrid olunmuş", color: "#64748b"}, {id: "star", label: "Ulduz / rədd edilən", color: "#d99a00"},
            {id: "pairs", label: "Qarşılıqlı cüt", color: "#0f9d8a"}, {id: "coh", label: "Birlik indeksi", color: "#0f9d8a"}, {id: "links", label: "Planda ortaq maraq bağı", color: "#2a9d8f"}, {id: "moved", label: "Masası dəyişən", color: "#b57a1e"},
        ]);
        const view = ctx.side.section("Görünüş");
        const viewC = view.chips({label: "Lövhə", value: st.view, options: [{value: "graph", label: "Sosioqram"}, {value: "seats", label: "Oturma planı"}], onChange: v => { st.view = v; st.sel = -1; ctx.hint(v === "seats" ? "Şagirdi başqa yerə sürükləyin və ya iki şagirdə dalbadal toxunun: yerlərini dəyişəcəklər." : ""); sync(); ctx.changed(); }});
        const who = view.note("");
        const negT = view.toggle({label: "Seçmədiklərini göstər", value: st.showNeg, onChange: v => { st.showNeg = v; ctx.changed(); }});
        const springT = view.toggle({label: "Yaylı düzülüş", value: st.spring, onChange: v => { st.spring = v; ctx.changed(); }});
        view.button({label: "Dairəyə düz", onClick: () => { st.spring = false; springT.set(false); const to = M.circle(plans().at(-1), BOX); st.pos.forEach((p, i) => stage.tween(p, to[i], 0.6)); ctx.changed(); }});
        const mark = ctx.side.section("Sosioqramın təhlili");
        const modeC = mark.chips({label: "Nəyi işarələyirəm", value: st.mode, options: [{value: "look", label: "Yalnız baxış"}, ...MODES.map(m => ({value: m, label: MARKS[m].name[0].toUpperCase() + MARKS[m].name.slice(1)}))], onChange: v => { st.mode = v; sync(); ctx.changed(); }});
        const mr = mark.row(); mr.button({label: "İşarələri yoxla", kind: "primary", onClick: check}); mr.button({label: "İşarələri sil", onClick: () => { if (st.marks[st.mode]) st.marks[st.mode] = []; sync(); ctx.changed(); }});
        const pairsS = mark.slider({label: "Qarşılıqlı cütlərin sayı", min: 0, max: 36, step: 1, value: st.pairs, digits: 0, onInput: v => { st.pairs = v; }, onChange: () => ctx.changed()});
        const pctS = mark.slider({label: "Birlik indeksi", min: 0, max: 100, step: 1, value: st.pct, unit: "%", digits: 0, onInput: v => { st.pct = v; }, onChange: () => ctx.changed()});
        mark.button({label: "İndeksi yoxla", onClick: answer});
        const act = ctx.side.section("Müdaxilə");
        const nextB = act.button({label: "Növbəti sorğu", kind: "primary", onClick: nextSurvey});
        const ar = act.row(); ar.button({label: "İlk sorğuya qayıt", onClick: () => restart(false)}); ar.button({label: "Yeni sinif", onClick: () => restart(true)});
        ctx.side.section("Necə işləyir").note(`Hər şagird birlikdə işləmək istədiyi ${M.PICKS} nəfəri seçir, ən çox bir nəfər üçün «seçmirəm» deyə bilər. Status = alınan seçimlər / (N − 1). Təcrid olunmuş: heç bir seçim almır. Ulduz: ən azı ${M.STAR} seçim. Rədd edilən: ən azı ${M.REJECT} «seçmirəm» və bu, aldığı seçimdən çoxdur. Birlik indeksi C = qarşılıqlı cütlər / (N · d / 2). Modeldə ortaq marağı olan masa yoldaşları bir-birinə yaxınlaşır, köhnə inciklik isə yerdəyişmə ilə keçmir. Bu, sadələşdirilmiş tədris modelidir: real sinifdə sosiometriya məxfi aparılır, nəticələr şagirdlərə açıqlanmır və müdaxiləni psixoloq müəllimlə birlikdə planlayır. Bütün adlar və rəqəmlər uydurmadır.`);
        const c1 = ctx.bottom.chart({title: "Sorğular üzrə təcrid olunmuşların sayı", x: {label: "sorğu", min: 0, max: 5}, y: {label: "nəfər", min: 0, max: 6}, series: [{id: "n", color: "#64748b", type: "bar"}]});
        const c2 = ctx.bottom.chart({title: "Birlik indeksi, % (hesablayandan sonra açılır)", x: {label: "sorğu", min: 0, max: 5}, y: {label: "%", min: 0, max: 100}, series: [{id: "c", color: "#0f9d8a", type: "line"}, {id: "d", color: "#0f9d8a", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Şagird", "Masa", "Maraqlar", "Seçir", "Seçmir", "Aldığı seçim"], max: 24, empty: "Sorğu cədvəli boşdur."});
        function fill() {
            table.clear(); const seats = plans().at(-1), show = allKnown();
            for (let i = M.N - 1; i >= 0; i--) table.add([cls.names[i], String(M.tableOf(seats, i) + 1), cls.interests[i].map(n => M.INTERESTS[n]).join(", "), names(S.pos[i]), S.neg[i] >= 0 ? cls.names[S.neg[i]] : "—", show ? `${T.rp[i]} (−${T.rn[i]})` : "?"]);
            const all = plans(), hist = all.map((_, k) => M.stats(M.survey(cls, all.slice(0, k + 1))));
            c1.set("n", hist.map((h, k) => [k + 1, h.isolates.length])); const pts = st.known.coh ? hist.map((h, k) => [k + 1, 100 * h.cohesion]) : []; c2.set("c", pts); c2.set("d", pts);
        }
        function sync() {
            read.set("round", `${round()} / ${M.MAX_SURVEYS}`); read.set("iso", st.known.iso || round() > 1 ? `${T.isolates.length} nəfər` : "?"); read.set("star", st.known.star && st.known.rej ? `${T.stars.length} / ${T.rejected.length}` : "?");
            read.set("pairs", st.known.coh ? T.pairs.length : "?"); read.set("coh", st.known.coh ? `${fmt(100 * T.cohesion, 0)} %` : "?"); read.set("links", `${M.links(cls, st.seats).count} / 36`); read.set("moved", `${M.movedCount(plans().at(-1), st.seats)} şagird`);
            viewC.set(st.view); modeC.set(st.mode); pairsS.set(st.pairs); pctS.set(st.pct); nextB.disable(round() >= M.MAX_SURVEYS);
            const i = st.sel; who.set(i < 0 ? "Şagirdə toxunun: seçimləri burada görünəcək." : `${cls.names[i]} · masa ${M.tableOf(st.seats, i) + 1} · maraqları: ${cls.interests[i].map(n => M.INTERESTS[n]).join(", ")}. Seçir: ${names(S.pos[i])}. Seçmir: ${S.neg[i] >= 0 ? cls.names[S.neg[i]] : "—"}.${allKnown() ? ` Aldığı seçim: ${T.rp[i]}, «seçmirəm»: ${T.rn[i]}.` : ""}`);
        }
        sync(); fill();
        if (!ctx.saved) ctx.hint("Şagirdə toxunanda işarə qoyulur; «Yalnız baxış»da onun oxları seçilir. Düyünləri əllə düzmək üçün «Yaylı düzülüş»ü söndürün.");
        return {
            save: () => ({ix: st.ix, hist: st.hist, seats: st.seats, view: st.view, mode: st.mode, marks: st.marks, known: st.known, pairs: st.pairs, pct: st.pct, showNeg: st.showNeg, spring: st.spring, pos: st.pos.map(p => ({x: Math.round(p.x), y: Math.round(p.y)}))}),
            reset() { Object.assign(st, defaults()); cls = null; drag = null; parts.clear(); rebuild(); negT.set(false); springT.set(true); sync(); fill(); },
            destroy() { parts.clear(); },
        };
    },
};
