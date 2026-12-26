// Ədəbiyyat və tərcümə · Cümlə üzvləri. Dəftərdəki cümlənin sözləri məktəb qaydası ilə işarələnir (mübtəda — bir xətt, xəbər — iki xətt,
// tamamlıq — qırıq, təyin — dalğalı, zərflik — nöqtə-tire), sözlərdən sözlərə ox çəkilib asılılıq ağacı qurulur; ayrıca dəstədə
// sadə və mürəkkəb cümlələr ayrılır. Cümlələr məşq üçün yazılıb, düzgün təhlil modeldədir.
import * as M from "./lit_syntax_model.js";
import {CLASS_BTN, createScene, inRect, layoutWords, penRect, wordAt} from "./lit_syntax_scene.js";

const SEED = 2026;
const MODES = [{value: "parse", label: "Cümlə üzvləri"}, {value: "class", label: "Sadə, yoxsa mürəkkəb?"}];
const PENS = [...M.ROLES.map(r => ({value: r.id, label: r.name, color: r.color})), {value: "", label: "Pozan"}];

export default {
    id: "lit_syntax",
    title: "Cümlə üzvləri",
    goal: "Cümlələri üzvlərinə görə təhlil edin: mübtəda, xəbər, tamamlıq, təyin və zərfliyi işarələyin, sözlər arasındakı asılılıq ağacını qurun, sadə cümləni mürəkkəbdən ayırın.",
    width: 1200, height: 720,
    tasks: [
        {id: "esas", text: `${M.GOALS.core} cümlədə qrammatik əsası tapın: mübtədanın altından bir, xəbərin altından iki xətt çəkib «Yoxla» basın`},
        {id: "uzvler", text: `${M.GOALS.roles} cümlədə bütün sözləri düzgün işarələyin: tamamlıq — qırıq xətt, təyin — dalğalı xətt, zərflik — nöqtə-tire`},
        {id: "agac", text: `${M.GOALS.tree} cümlədə asılılıq ağacını qurun: hər sözdən onun izah etdiyi sözə ox çəkin`},
        {id: "sehvsiz", text: `${M.GOALS.clean} cümləni ilk yoxlamada tam səhvsiz təhlil edin: həm üzvlər, həm oxlar düz olsun`},
        {id: "bes-uzv", text: "Beş üzvün hamısı (mübtəda, xəbər, tamamlıq, təyin, zərflik) olan bir cümlə tapıb onu tam təhlil edin"},
        {id: "sade-murekkeb", text: `«Sadə, yoxsa mürəkkəb?» dəstəsindəki ${M.CLASSIFY.length} cümlənin hamısını ayırın, ən azı ${M.GOALS.classFirst}-ni ilk cəhddə düzgün`},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, V = createScene(kit, M.ROLES), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {seed: SEED, mode: "parse", pos: 0, cpos: 0, pen: "M", log: {}, clog: {}, works: {}, missed: {}};
        const parts = fx.createParticles({z: 60}), won = new Set(), logged = new Set(); stage.add(parts);
        let ids = [], cids = [], L = null, okId = null, okAt = 0, bad = {words: [], links: [], until: 0}, rubber = null, hover = -1, wrongBtn = {i: -1, until: 0}, live = false;
        const int = (v, a, b, d) => (Number.isFinite(Number(v)) ? Math.max(a, Math.min(b, Math.round(Number(v)))) : d);
        function load(s) {
            st.seed = int(s.seed, 1, 1e6, SEED); st.mode = s.mode === "class" ? "class" : "parse"; st.pen = PENS.some(p => p.value === s.pen) ? s.pen : "M";
            st.log = M.cleanLog(s.log); st.clog = M.cleanClass(s.clog); st.works = {}; st.missed = {};
            for (const z of M.SENTENCES) if (s.works?.[z.id]) st.works[z.id] = M.cleanWork(s.works[z.id], z.w.length);
            for (const c of M.CLASSIFY) if (s.missed?.[c.id] === true && !st.clog[c.id]) st.missed[c.id] = true;
            ids = M.deck(st.seed); cids = M.classDeck(st.seed); st.pos = int(s.pos, 0, ids.length - 1, 0); st.cpos = int(s.cpos, 0, cids.length - 1, 0);
        }
        load(sv);
        const cur = () => M.sentence(ids[st.pos]), citem = () => M.classItem(cids[st.cpos]);
        const work = () => (st.works[cur().id] ??= M.cleanWork(null, cur().w.length));
        const touched = () => { okId = null; bad.until = 0; ctx.hint(""); sync(); ctx.changed(); };

        // ── təhlil ────────────────────────────────────────────────────
        function mark(i) { const w = work(); w.roles[i] = st.pen || null; ctx.sound?.play(st.pen ? "tick" : "drop", {volume: 0.5}); touched(); }
        function link(a, c) {
            const w = work(), k = M.key(a, c), at = w.links.findIndex(p => M.key(p[0], p[1]) === k);
            if (at >= 0) { w.links.splice(at, 1); ctx.sound?.play("drop", {volume: 0.4}); } else { w.links.push([a, c]); ctx.sound?.play("pop", {volume: 0.5}); }
            touched();
        }
        function verify() {
            if (st.mode !== "parse") { ctx.toast("Bu dəstədə cavabı səhnədəki iki düymədən biri ilə verin.", {}); return; }
            const s = cur(), w = work();
            if (!w.roles.some(Boolean) && !w.links.length) { ctx.toast("Əvvəlcə sözləri işarələyin: qələm seçin və sözə toxunun.", {}); return; }
            const r = M.check(s, w); M.record(st.log, s, r);
            if (r.roles && r.tree) {
                okId = s.id; okAt = stage.time; ctx.sound?.play("ding"); for (const bx of L.boxes) parts.emit({kind: "spark", x: bx.cx, y: 360, count: 9, speed: 200, spread: 3.2, life: 0.8, size: 3.2, color: "#3fbf7f", gravity: 360});
                if (!logged.has(s.id)) { logged.add(s.id); journal.add([M.text(s), "düz", "düz", "düz"]); } ctx.announce("Təhlil düzgündür");
            } else {
                bad = {words: r.marked, links: r.extra, until: stage.time + 1.1}; ctx.sound?.play(r.core ? "click" : "error", {volume: 0.5});
                const tips = [`Üzvlər: ${r.right} / ${s.w.length} düzgün`, `oxlar: ${r.linked} / ${r.need}${r.extra.length ? `, artıq ox: ${r.extra.length}` : ""}`];
                ctx.toast(`${tips.join(" · ")}.${r.core && !r.roles ? " Qrammatik əsas düzdür, ikinci dərəcəli üzvlərə sual verin." : !r.core ? " Əvvəlcə xəbəri tapın (nə edir? nə etdi?), sonra ondan mübtədaya sual verin (kim? nə?)." : ""}`, {kind: r.roles || r.tree ? "" : "warn"});
            }
            evaluate(); sync(); ctx.changed();
        }
        function step(d) {
            bad.until = 0; okId = null; rubber = null;
            if (st.mode === "parse") st.pos = (st.pos + d + ids.length) % ids.length; else st.cpos = (st.cpos + d + cids.length) % cids.length;
            ctx.sound?.play("whoosh", {volume: 0.25}); sync(); ctx.changed();
        }
        function wipe() { if (st.mode !== "parse") return; delete st.works[cur().id]; touched(); }
        function newDeck() {
            st.seed += 1; ids = M.deck(st.seed); cids = M.classDeck(st.seed); okId = null;
            if (st.mode === "parse") { st.log = {}; st.works = {}; st.pos = 0; journal.clear(); logged.clear(); } else { st.clog = {}; st.missed = {}; st.cpos = 0; }
            sync(); ctx.changed(); ctx.toast("Yeni dəstə: cümlələrin sırası dəyişdi, bu dəstənin sayğacları sıfırdan başlayır.", {});
        }
        function answer(simple) {
            if (st.mode !== "class") return; const c = citem();
            if (st.clog[c.id]) { step(1); return; }
            if (simple !== c.simple) { st.missed[c.id] = true; wrongBtn = {i: simple ? 0 : 1, until: stage.time + 0.8}; ctx.sound?.play("error", {volume: 0.5}); ctx.toast("Uyğun gəlmir. Hər xəbəri tapın və onun öz mübtədası olub-olmadığına baxın.", {kind: "warn"}); sync(); ctx.changed(); return; }
            st.clog[c.id] = {first: !st.missed[c.id]}; ctx.sound?.play("ding"); parts.emit({kind: "spark", x: 600, y: 300, count: 26, speed: 240, spread: 6.283, life: 0.9, size: 3.4, color: c.simple ? "#5aa9e6" : "#b98ad8", gravity: 260});
            evaluate(); sync(); ctx.changed();
        }
        function evaluate() {
            const g = M.goals(st.log, st.clog), win = (id, ok) => { if (!ok || won.has(id)) return; won.add(id); ctx.complete?.(id); if (live) parts.emit({kind: "spark", x: 600, y: 70, count: 30, speed: 260, spread: 6.283, life: 1, size: 3.6, color: "#ffd166", gravity: 240}); };
            win("esas", g.core); win("uzvler", g.roles); win("agac", g.tree); win("sehvsiz", g.clean); win("bes-uzv", g.five); win("sade-murekkeb", g.klass);
        }

        // ── səhnə ─────────────────────────────────────────────────────
        stage.on("background", g => {
            const t = M.tally(st.log, st.clog);
            g.drawImage(V.base, 0, 0, stage.W, stage.H);
            if (st.mode === "class") {
                const c = citem(), done = !!st.clog[c.id];
                V.header(g, {title: "Sadə, yoxsa mürəkkəb?", sub: "Sadə cümlədə bir qrammatik əsas olur, mürəkkəb cümlədə iki və daha çox", right: `Cümlə ${st.cpos + 1} / ${cids.length}`});
                V.classCard(g, {text: c.t, done, simple: c.simple, bases: c.bases, note: c.note, wrong: stage.time < wrongBtn.until ? wrongBtn.i : -1, t: stage.time, hover});
                V.foot(g, done ? "Düzgündür. Növbəti cümləyə keçin" : `Ayrılıb: ${t.klass} / ${cids.length} · ilk cəhddə: ${t.first}`);
                return;
            }
            const s = cur(), w = work(), ok = okId === s.id, flash = stage.time < bad.until;
            V.header(g, {title: "Cümlə üzvləri", sub: "Qələmi seçib sözə toxunun · sözdən sözə sürükləyib ox çəkin", right: `Cümlə ${st.pos + 1} / ${ids.length}`});
            V.arcs(g, L, w.links, {bad: flash ? bad.links : [], keyOf: M.key, rubber, solved: ok});
            V.words(g, {L, words: s.w.map(x => x[0]), roles: w.roles, bad: flash ? bad.words : [], from: rubber ? rubber.from : -1, hover: rubber ? rubber.over : -1, t: stage.time, questions: ok ? s.w.map(x => x[3]) : null});
            V.palette(g, st.pen, hover);
            if (ok) V.stamp(g, "Təhlil düzgündür", stage.time - okAt);
            V.foot(g, ok ? "Sualları oxuyun və növbəti cümləyə keçin" : w.roles.some(Boolean) || w.links.length ? "Hazırdırsa, «Yoxla» basın" : "Qələm seçin və sözə toxunun · ox üçün sözdən sözə sürükləyin");
        });
        stage.add({z: 3, cursor: "pointer", hit: p => st.mode === "parse" && wordAt(L, p) >= 0, onPointerDown(p) {
            const i = wordAt(L, p); let moved = false;
            return {
                move(q) { if (!moved && Math.hypot(q.x - p.x, q.y - p.y) < 10) return; moved = true; const j = wordAt(L, q); rubber = {from: i, x: q.x, y: q.y, over: j !== i ? j : -1}; },
                up(q) { const j = moved ? wordAt(L, q) : i; rubber = null; if (!moved || j === i) mark(i); else if (j >= 0) link(i, j); else ctx.hint("Oxu başqa sözün üzərində buraxın."); },
            };
        }});
        PENS.forEach((pen, i) => stage.add({z: 4, cursor: "pointer", hit: p => st.mode === "parse" && inRect(penRect(i), p), onClick() { st.pen = pen.value; ctx.sound?.play("click"); sync(); ctx.changed(); }}));
        CLASS_BTN.forEach(q => stage.add({z: 4, cursor: "pointer", hit: p => st.mode === "class" && inRect(q, p), onClick() { answer(q.simple); }}));
        stage.on("update", () => { const p = stage.pointer; hover = !p?.inside ? -1 : st.mode === "class" ? CLASS_BTN.findIndex(q => inRect(q, p)) : PENS.findIndex((_, i) => inRect(penRect(i), p)); });

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "core", label: "Qrammatik əsas tapılıb", color: "#c0392b"}, {id: "roles", label: "Üzvlər tam düz", color: "#2e8b57"}, {id: "tree", label: "Ağac tam düz", color: "#3f5f8a"}, {id: "clean", label: "İlk yoxlamada səhvsiz", color: "#b8860b"},
            {id: "klass", label: "Sadə / mürəkkəb ayrılıb", color: "#7d4fb0"}, {id: "first", label: "Onlardan ilk cəhddə", color: "#7d4fb0"}, {id: "sent", label: "Cümlə", wide: true}, {id: "mine", label: "İşarələriniz", wide: true},
        ]);
        const run = ctx.side.section("Təhlil");
        const modeC = run.chips({label: "Dəstə", value: st.mode, options: MODES, onChange: v => { st.mode = v; okId = null; rubber = null; sync(); ctx.changed(); }});
        const penC = run.chips({label: "Qələm", value: st.pen, options: PENS, onChange: v => { st.pen = v; sync(); ctx.changed(); }});
        const r1 = run.row(), goB = r1.button({label: "Yoxla", kind: "primary", onClick: verify}); r1.button({label: "Növbəti", onClick: () => step(1)});
        const r2 = run.row(); r2.button({label: "Əvvəlki", onClick: () => step(-1)}); const wipeB = r2.button({label: "Təmizlə", onClick: wipe});
        run.button({label: "Yeni dəstə", onClick: newDeck});
        const ansC = ctx.side.section("Sadə, yoxsa mürəkkəb?").chips({label: "Cavabınız", value: null, options: [{value: "s", label: "Sadə"}, {value: "m", label: "Mürəkkəb"}], onChange: v => { if (st.mode !== "class") { ctx.toast("Əvvəlcə «Sadə, yoxsa mürəkkəb?» dəstəsini seçin.", {}); ansC.set(null); return; } answer(v === "s"); }});
        const noteN = ctx.side.section("İzah").note("");
        ctx.side.section("Necə işləyir").note("Təhlil xəbərdən başlanır: nə edir? nə etdi? Sonra xəbərdən mübtədaya sual verilir (kim? nə?). Mübtəda ilə xəbər cümlənin qrammatik əsasıdır. Tamamlıq hal suallarına (kimi? nəyi? nə? kimə? nəyə?), zərflik harada? hara? nə vaxt? necə? suallarına cavab verib xəbərə bağlanır, təyin isə necə? hansı? sualı ilə ismi izah edir. Oxu sözdən onun bağlandığı sözə çəkin; yoxlamada oxun istiqaməti yox, hansı iki sözü birləşdirdiyi nəzərə alınır. Eyni cütü ikinci dəfə çəksəniz, ox silinir. Altxətlər məktəb qaydası ilədir.", "key");

        const sol = ctx.bottom.table({columns: ["Söz", "Sual", "Üzv", "Bağlandığı söz"], max: 8, empty: "Düzgün təhlildən sonra hər sözün sualı və üzvü burada görünəcək."});
        const journal = ctx.bottom.table({columns: ["Cümlə", "Əsas", "Üzvlər", "Ağac"], max: 30, empty: "Jurnal boşdur. Tam düz təhlil olunan cümlələr bura yazılır."});
        if (Array.isArray(sv.rows)) journal.load(sv.rows.slice(-30));
        const chart = ctx.bottom.chart({title: "Düzgün təhlil olunan cümlələr", x: {label: "1 əsas · 2 üzvlər · 3 ağac · 4 səhvsiz", min: 0, max: 5}, y: {label: "cümlə", min: 0, max: 8}, series: [{id: "n", color: "#2e8b57", type: "bar"}]});

        function sync() {
            const t = M.tally(st.log, st.clog), parse = st.mode === "parse", s = cur(), w = work(), c = citem(); L = layoutWords(s.w.map(x => x[0]));
            read.set("core", String(t.core)); read.set("roles", String(t.roles)); read.set("tree", String(t.tree)); read.set("clean", String(t.clean)); read.set("klass", `${t.klass} / ${M.CLASSIFY.length}`); read.set("first", String(t.first));
            read.set("sent", parse ? M.text(s) : c.t);
            read.set("mine", parse ? s.w.map((x, i) => `${x[0]}: ${M.role(w.roles[i])?.name.toLocaleLowerCase("az") || "—"}`).join(" · ") + ` · oxlar: ${w.links.length}` : st.clog[c.id] ? (c.simple ? "sadə" : "mürəkkəb") : "—");
            modeC.set(st.mode); penC.set(st.pen); goB.disable(!parse); wipeB.disable(!parse); ansC.set(!parse && st.clog[c.id] ? (c.simple ? "s" : "m") : null);
            const ok = parse && okId === s.id;
            noteN.set(parse ? (ok ? s.w.map(x => `${x[0]} (${x[3]}) — ${M.role(x[1]).name.toLocaleLowerCase("az")}`).join("; ") + "." : "İzah düzgün təhlildən sonra açılır. Yoxlamadan sonra səhv işarələr qırmızı titrəyir.") : st.clog[c.id] ? c.note : "Cavabdan sonra qrammatik əsaslar və izah göstərilir.");
            sol.clear(); if (ok) for (const x of M.solution(s).reverse()) sol.add([x.t, x.q, M.role(x.role).name, x.head]);
            chart.set("n", [[1, t.core], [2, t.roles], [3, t.tree], [4, t.clean]]);
        }
        evaluate(); live = true; sync();
        if (!ctx.saved) ctx.hint("Əvvəlcə xəbəri tapın: «Xəbər» qələmini seçib sözə toxunun. Sonra sözdən sözə sürükləyib ox çəkin.");
        return {
            save: () => ({seed: st.seed, mode: st.mode, pos: st.pos, cpos: st.cpos, pen: st.pen, log: st.log, clog: st.clog, works: st.works, missed: st.missed, rows: journal.rows()}),
            reset() { won.clear(); logged.clear(); parts.clear(); journal.clear(); okId = null; rubber = null; bad.until = 0; load({}); live = false; evaluate(); live = true; sync(); },
            destroy() { parts.clear(); },
        };
    },
};
