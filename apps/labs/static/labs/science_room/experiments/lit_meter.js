// Ədəbiyyat · Heca vəzni. Misra hecalara bölünür və sapa muncuq kimi düzülür; fasilə xətləri sürüklənir (bölgü: 4+3, 6+5, 4+4+3),
// qafiyələnən misralar eyni rənglə işarələnir (aaba, abab), ritm səslənir. Nümunə misralar tədris üçün yazılıb.
import * as M from "./lit_meter_model.js";
import {HUES, LETTERS, ROW, createScene, layout, nearestGap} from "./lit_meter_scene.js";

const TABS = [...M.STANZAS.map(s => ({value: s.id, label: s.name})), {value: "own", label: "Öz misram"}];
const COUNTS = [5, 6, 7, 8, 9, 10, 11, 12];
const WHY = {
    short: "Misrada ən azı iki söz olsun.", nocut: "İndi fasilə xəttini sözlərin arasına qoyun.", inside: "Fasilə sözün ortasına düşüb: xətti iki sözün arasına çəkin.",
};

export default {
    id: "lit_meter",
    title: "Heca vəzni",
    goal: "Misranı hecalara bölün, fasilə xətlərini sürükləyib bölgünü tapın və qafiyə sxemini rənglərlə işarələyin: bayatı, gəraylı və qoşma ölçülərini qulaqla və gözlə tanıyın.",
    width: 1200, height: 720,
    tasks: [
        {id: "heca-say", text: "«Bayatı» bəndinin dörd misrasının hər birində hecaları sayıb düzgün sayı seçin (heca sayı = sait sayı)"},
        {id: "bolgu-bayati", text: "Bayatının hər misrasına bir fasilə xətti qoyun: xətt sözün ortasına düşməsin və dörd misranın bölgüsü eyni olsun"},
        {id: "qafiye-sxem", text: "Bayatı və gəraylı bəndlərində qafiyələnən misraları eyni rənglə işarələyin: sxemlərdən biri aaba, digəri abab alınmalıdır"},
        {id: "qosma-bolgu", text: "11 hecalı iki qoşma bəndinin bölgüsünü qoyun: birində 6+5, digərində 4+4+3 — hansı hansıdır?"},
        {id: "pozulmus", text: "«Pozulmuş bənd»in dörd misrasını sayın, ölçüsü pozulan misranı seçib «Ölçüsü pozulub» düyməsi ilə işarələyin"},
        {id: "oz-misra", text: "Öz misranızı yazın: 7, 8 və ya 11 hecalı olsun; fasilələri elə qoyun ki, bölgü 4+3, 3+4, 4+4, 5+3, 6+5 və ya 4+4+3 alınsın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, V = createScene(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {id: "bayati", line: 0, own: "", data: {}, flagged: -1};
        const cache = new Map(), born = {}, won = new Set(), parts = fx.createParticles({z: 40}); stage.add(parts);
        let run = null, drag = null, live = false, warned = false;
        const info = line => { let c = cache.get(line); if (!c) { const a = M.analyse(line); c = {a, L: layout(a, true), W: layout(a, false)}; if (cache.size > 80) cache.clear(); cache.set(line, c); } return c; };
        const lines = (id = st.id) => (id === "own" ? (st.own ? [st.own] : []) : M.stanza(id).lines);
        const D = (id = st.id) => st.data[id];
        function load(s) {
            st.own = typeof s.own === "string" && M.count(s.own) > 0 ? s.own.slice(0, M.MAX_LINE) : "";
            for (const z of M.STANZAS) st.data[z.id] = M.clean(s.data?.[z.id], z.lines);
            st.data.own = {open: [true], cuts: [st.own ? M.cleanCuts(s.data?.own?.cuts?.[0], M.count(st.own)) : []], marks: [-1]};
            st.id = TABS.some(t => t.value === s.id) ? s.id : "bayati"; st.line = Math.max(0, Math.min(Math.max(0, lines().length - 1), Math.round(Number(s.line) || 0)));
            st.flagged = Number.isInteger(s.flagged) && s.flagged >= 0 && s.flagged < 4 ? s.flagged : -1;
        }
        load(sv);

        // ── hərəkətlər ────────────────────────────────────────────────
        const sparkle = (x, y, color = "#ffd166") => parts.emit({kind: "spark", x, y, count: 16, speed: 190, spread: 6.283, life: 0.7, size: 3.2, color, gravity: 260});
        function choose(id) { st.id = id; st.line = 0; run = null; drag = null; sync(); }
        function selectLine(i) { if (i === st.line || i >= lines().length) return; st.line = i; sync(); }
        function open(i, quiet) {
            const d = D(); if (d.open[i]) return; d.open[i] = true; (born[st.id] ??= [])[i] = stage.time;
            if (!quiet) { ctx.sound?.play("pop"); sparkle(ROW.countX, ROW.y(i)); }
        }
        function answer(v) {
            const d = D(), i = st.line, line = lines()[i]; if (!line) return;
            if (d.open[i]) { ctx.toast("Bu misra artıq hecalanıb. Növbəti misranı seçin.", {}); return; }
            if (v !== info(line).a.n) { ctx.sound?.play("error", {volume: 0.5}); ctx.toast("Uyğun gəlmir. Saitləri bir-bir sayın: a, ə, e, ı, i, o, ö, u, ü.", {kind: "warn"}); return; }
            open(i); ctx.hint(""); const next = d.open.findIndex(o => !o); if (next >= 0) st.line = next;
            evaluate(); sync(); ctx.changed();
        }
        function openAll() {
            if (st.id === "own") return;
            if (!st.data.bayati.open.every(Boolean)) { ctx.toast("Əvvəlcə bayatının dörd misrasını özünüz sayın.", {kind: "warn"}); return; }
            if (st.id === "pozulmus") { ctx.toast("Bu bənddə saymaq tapşırığın özüdür: hər misranı əl ilə sayın.", {}); return; }
            lines().forEach((_, i) => open(i, true)); ctx.sound?.play("whoosh", {volume: 0.4}); evaluate(); sync(); ctx.changed();
        }
        function setCuts(i, cuts) {
            const line = lines()[i], d = D(), {a} = info(line); d.cuts[i] = M.cleanCuts(cuts, a.n); ctx.sound?.play("tick", {volume: 0.6});
            if (!M.onBounds(a, d.cuts[i]) && !warned) { warned = true; ctx.toast("Qırmızı xətt sözün ortasına düşüb. Fasilə yalnız iki sözün arasında olur.", {kind: "warn"}); }
            evaluate(); sync(); ctx.changed();
        }
        function toggleCut(i, k) {
            const c = D().cuts[i];
            if (!c.includes(k) && c.length >= M.MAX_CUTS) { ctx.toast("Bir misrada ən çox iki fasilə xətti olur. Artığını kənara çəkin.", {}); return; }
            setCuts(i, c.includes(k) ? c.filter(x => x !== k) : [...c, k]);
        }
        function setMark(i, m) { if (st.id === "own" || i >= lines().length) return; D().marks[i] = m; ctx.sound?.play("click"); evaluate(); sync(); ctx.changed(); }
        function flag() {
            if (st.id !== "pozulmus") { ctx.toast("Bu düymə «Pozulmuş bənd» üçündür.", {}); return; }
            if (!D().open.every(Boolean)) { ctx.toast("Əvvəlcə dörd misranın hamısını sayın.", {kind: "warn"}); return; }
            st.flagged = st.line; ctx.sound?.play(st.flagged === M.stanza("pozulmus").broken ? "pop" : "error", {volume: 0.5});
            if (st.flagged !== M.stanza("pozulmus").broken) ctx.toast("Bu misranın heca sayı çoxluqla eynidir. Sol dairələrdəki saylara baxın.", {kind: "warn"});
            evaluate(); sync(); ctx.changed();
        }
        function play(rows) {
            const d = D(), list = rows.filter(i => i < lines().length && d.open[i]);
            if (!list.length) { ctx.toast("Ritmi dinləmək üçün əvvəl misranı hecalayın.", {}); return; }
            run = {list, at: 0, t: -0.15, k: -1, beats: null}; ctx.hint("");
        }
        function setOwn(text) {
            const a = M.analyse(text);
            if (a.n < 2) { ownI.message("Azərbaycan əlifbası ilə ən azı iki sözlük misra yazın.", "error"); return; }
            st.own = text.slice(0, M.MAX_LINE); st.data.own = {open: [true], cuts: [[]], marks: [-1]}; born.own = [stage.time]; ownI.message(`${a.n} heca: ${a.sylls.map(s => s.t).join("-")}`, "ok");
            choose("own"); ctx.sound?.play("pop"); evaluate(); sync(); ctx.changed();
        }
        function evaluate() {
            const d = st.data, S = M.stanza;
            const win = (id, ok) => { if (!ok || won.has(id)) return; won.add(id); ctx.complete?.(id); if (live) { ctx.sound?.play("ding"); sparkle(600, 120, "#fff3c4"); } };
            win("heca-say", d.bayati.open.every(Boolean));
            win("bolgu-bayati", M.bolguRight(S("bayati"), d.bayati));
            win("qafiye-sxem", M.schemeRight(S("bayati"), d.bayati) && M.schemeRight(S("gerayli"), d.gerayli));
            win("qosma-bolgu", M.bolguRight(S("qosma1"), d.qosma1) && M.bolguRight(S("qosma2"), d.qosma2));
            win("pozulmus", d.pozulmus.open.every(Boolean) && st.flagged === S("pozulmus").broken);
            win("oz-misra", !!st.own && M.ownCheck(st.own, d.own.cuts[0]).ok);
        }

        // ── səhnə ─────────────────────────────────────────────────────
        stage.on("update", dt => {
            if (!run || !dt) return;
            const i = run.list[run.at], {a} = info(lines()[i]); run.beats ??= M.beats(a.n, D().cuts[i]); run.t += dt;
            const k = run.beats.filter(b => b.at <= run.t).length - 1;
            if (k > run.k) { run.k = k; ctx.sound?.play("tick", {volume: 0.7, pitch: D().cuts[i].includes(k) || k === 0 ? 1.25 : 1}); }
            if (run.t > run.beats[run.beats.length - 1].at + 0.55) { ctx.sound?.play("drop", {volume: 0.3}); if (++run.at >= run.list.length) run = null; else Object.assign(run, {t: -0.1, k: -1, beats: null}); }
        });
        stage.on("background", g => {
            const z = M.stanza(st.id), ls = lines(), d = D(), u = z ? M.uniform(z, d) : null, own = st.id === "own";
            g.drawImage(V.base, 0, 0, stage.W, stage.H);
            const oc = own && st.own ? M.ownCheck(st.own, d.cuts[0]) : null;
            V.header(g, {title: z ? z.name : "Öz misram", kind: z ? z.kind : (st.own ? M.METER_NAMES[info(st.own).a.n] || `${info(st.own).a.n} hecalı: 7, 8 və ya 11 olmalıdır` : "misranı yan paneldə yazın"),
                bolgu: u ? M.label(u) : oc?.ok ? M.label(oc.parts) : "", scheme: own ? "" : M.scheme(d.marks) || "", own});
            if (!ls.length) V.empty(g, ["Bura sizin misranız düzüləcək.", "Yan paneldəki «Öz misranız» xanasına yazıb", "«Hecala» düyməsini basın."]);
            ls.forEach((line, i) => {
                const c = info(line), isOpen = d.open[i], dr = drag && drag.row === i ? drag : null;
                V.row(g, i, {L: isOpen ? c.L : c.W, open: isOpen, sel: i === st.line, cuts: dr && dr.from != null ? d.cuts[i].filter(k => k !== dr.from) : d.cuts[i], bounds: c.a.bounds, mark: d.marks[i], n: c.a.n,
                    playK: run && run.list[run.at] === i ? run.k : -1, t: stage.time, born: born[st.id]?.[i] ?? -9, flagged: st.id === "pozulmus" && st.flagged === i, dragX: dr ? dr.x : null, dragNew: dr ? dr.from == null : false, own});
            });
            V.foot(g, own ? "Fasilə xəttini sağdan sürükləyib sözlərin arasına qoyun" : d.open.every(Boolean) ? "Fasilə xəttini sürükləyin · sağdakı dairəyə toxunub qafiyə rəngini dəyişin" : "Misranı seçin və yan paneldə heca sayını göstərin");
        });
        for (let i = 0; i < 4; i++) stage.add({z: 3, cursor: "pointer", hit: p => i < lines().length && Math.abs(p.y - ROW.y(i)) < 50 && p.x > 30 && p.x < 1190, onPointerDown(p) {
            selectLine(i); const d = D(), c = info(lines()[i]);
            if (Math.abs(p.x - ROW.rhymeX) < 30) return {up() { if (st.id !== "own") setMark(i, d.marks[i] >= LETTERS.length - 1 ? -1 : d.marks[i] + 1); }};
            if (!d.open[i]) return {up() { ctx.hint("Yan paneldə bu misranın heca sayını seçin."); }};
            const cuts = d.cuts[i], near = nearestGap(c.L, p.x), onCut = !!near && cuts.includes(near.k) && Math.abs(near.x - p.x) < 20, parked = p.x > ROW.pinX[0] - 22;
            if (!onCut && !parked) return {up(q) { if (near && Math.abs(near.x - q.x) < 26 && Math.abs(q.x - p.x) < 12) toggleCut(i, near.k); }};
            if (parked && cuts.length >= M.MAX_CUTS) return {up() { ctx.toast("İki xəttin ikisi də misradadır. Onlardan birini sürükləyin.", {}); }};
            const from = onCut ? near.k : null; let moved = false;
            return {
                move(q) { if (!moved && Math.abs(q.x - p.x) < 6) return; moved = true; drag = {row: i, from, x: fx.clamp(q.x, ROW.x0 - 20, ROW.pinX[1])}; },
                up(q) {
                    drag = null; if (!moved) { if (onCut) toggleCut(i, from); else ctx.hint("Xətti sürükləyib iki muncuğun arasında buraxın."); return; }
                    const rest = cuts.filter(k => k !== from), g = q.x > ROW.x0 - 30 && q.x < ROW.x1 + 30 ? nearestGap(c.L, q.x) : null;
                    setCuts(i, g && !rest.includes(g.k) ? [...rest, g.k] : rest);
                },
            };
        }});

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "n", label: "Seçilmiş misrada heca", color: "#c79a4a"}, {id: "b", label: "Misranın bölgüsü", color: "#c79a4a"},
            {id: "s", label: "Qafiyə sxemi", color: "#a970c4"}, {id: "m", label: "Bəndin bölgüsü", color: "#3f8fd0"}, {id: "t", label: "Seçilmiş misra", wide: true},
        ]);
        const bs = ctx.side.section("Bənd");
        const tabC = bs.chips({label: "Nümunə", value: st.id, options: TABS, onChange: v => { choose(v); ctx.changed(); }});
        const lineC = bs.chips({label: "Misra", value: st.line, options: [0, 1, 2, 3].map(i => ({value: i, label: String(i + 1)})), wrap: false, onChange: v => { if (v < lines().length) { st.line = v; } sync(); }});
        const countC = bs.chips({label: "Bu misrada neçə heca var?", value: null, options: COUNTS.map(v => ({value: v, label: String(v)})), onChange: v => { answer(v); countC.set(null); }});
        const r1 = bs.row(); r1.button({label: "Ritmi dinlə", kind: "primary", onClick: () => play([st.line])}); r1.button({label: "Bəndi dinlə", onClick: () => play([0, 1, 2, 3])});
        const autoB = bs.button({label: "Qalan misraları hecala", title: "Alqoritm bəndin bütün misralarını hecalara bölür", onClick: openAll});
        const flagB = bs.button({label: "Ölçüsü pozulub", onClick: flag});
        const rh = ctx.side.section("Qafiyə");
        const markC = rh.chips({label: "Seçilmiş misranın rəngi", value: -1, wrap: false, options: [...LETTERS.map((l, i) => ({value: i, label: l, color: HUES[i]})), {value: -1, label: "boş"}], onChange: v => setMark(st.line, v)});
        const tailN = rh.note("");
        const own = ctx.side.section("Öz misranız"), ownI = own.input({label: "Misra (7, 8 və ya 11 heca)", placeholder: "öz misranızı bura yazın", submitLabel: "Hecala", mono: false, maxLength: M.MAX_LINE, value: st.own,
            hint: "Yazın və «Hecala» basın: model saitlərə görə hecalara böləcək.", onSubmit: setOwn});
        const ownN = own.note("");
        ctx.side.section("Necə işləyir").note("Azərbaycan dilində hər hecada bir sait var, ona görə misranın heca sayı saitlərin sayına bərabərdir. Model sözü belə bölür: iki sait arasındakı tək samit sonrakı hecaya keçir (ki-tab), samitlər çoxdursa, yalnız sonuncusu keçir (dəf-tər). Heca vəznində misralar eyni sayda hecadan qurulur və fasilə ilə hissələrə bölünür (bölgü). Bayatı 7 hecalı dörd misradır, qafiyəsi aaba; gəraylı 8, qoşma 11 hecalıdır, qoşmanın bölgüsü 6+5 və ya 4+4+3 olur. Nümunə misralar tədris üçün yazılıb, heç bir şairin əsərindən götürülməyib.", "key");

        const table = ctx.bottom.table({columns: ["Misra", "Mətn", "Heca", "Bölgü", "Qafiyə"], max: 8, empty: "Bənddə misra yoxdur."});
        const chart = ctx.bottom.chart({title: "Misraların heca sayı", x: {label: "misra", min: 0, max: 5}, y: {label: "heca", min: 0, max: 12}, series: [{id: "n", color: "#c79a4a", type: "bar"}]});

        function sync() {
            const ls = lines(), d = D(), z = M.stanza(st.id), i = Math.min(st.line, Math.max(0, ls.length - 1)), line = ls[i], c = line ? info(line) : null, isOpen = !!c && d.open[i];
            st.line = i;
            read.set("n", isOpen ? String(c.a.n) : "—"); read.set("b", isOpen && d.cuts[i].length ? M.label(M.sizes(c.a.n, d.cuts[i])) + (M.onBounds(c.a, d.cuts[i]) ? "" : " (söz ortası)") : "—");
            read.set("s", z ? [0, 1, 2, 3].map(k => LETTERS[d.marks[k]] || "·").join("") : "—"); const u = z ? M.uniform(z, d) : null; read.set("m", u ? M.label(u) : "—");
            read.set("t", !line ? "—" : isOpen ? c.a.sylls.map((s, k) => (k && c.a.sylls[k - 1].last ? " · " : k ? "-" : "") + s.t).join("") : line);
            tabC.set(st.id); lineC.set(i); markC.set(z ? d.marks[i] : -1); autoB.disable(st.id === "own"); flagB.disable(st.id !== "pozulmus");
            const marked = z ? ls.map((l, k) => ({k, m: d.marks[k], w: M.lastWord(l)})).filter(o => o.m >= 0 && o.m === d.marks[i] && o.k !== i) : [];
            tailN.set(!z ? "Öz misranızda qafiyə işarələnmir: qafiyə ən azı iki misra arasında olur." : marked.length ? `«${M.lastWord(line)}» və «${marked[0].w}»: ortaq sonluq ${M.tail(M.lastWord(line), marked[0].w)} hərfdir.` : "Qafiyə misraların son sözlərindəki səs uyğunluğudur. Eyni səslənən sonluqlara eyni rəng verin.");
            const oc = st.own ? M.ownCheck(st.own, st.data.own.cuts[0]) : null;
            ownN.set(!oc ? "Misranız hələ yoxdur." : oc.ok ? `Alındı: ${oc.n} hecalı misra, bölgü ${M.label(oc.parts)}.` : oc.why === "meter" ? `Misrada ${oc.n} heca var. 7, 8 və ya 11 heca alınana qədər sözləri dəyişin.` : oc.why === "parts" ? `Bölgü ${M.label(oc.parts)} alındı. Bu ölçüdə adət olunmuş bölgülər: ${M.STANDARD[oc.n].map(M.label).join(", ")}.` : WHY[oc.why]);
            table.clear(); for (let k = ls.length - 1; k >= 0; k--) { const a = info(ls[k]).a; table.add([String(k + 1), ls[k], d.open[k] ? String(a.n) : "?", d.open[k] && d.cuts[k].length ? M.label(M.sizes(a.n, d.cuts[k])) : "—", LETTERS[d.marks[k]] || "—"]); }
            chart.set("n", ls.map((l, k) => [k + 1, d.open[k] ? info(l).a.n : 0]));
        }
        evaluate(); live = true; sync();
        if (!ctx.saved) ctx.hint("Birinci misranın hecalarını sayın və yan paneldə sayını seçin: sözlər muncuqlara ayrılacaq.");
        return {
            save: () => ({id: st.id, line: st.line, own: st.own, data: st.data, flagged: st.flagged}),
            reset() { run = null; drag = null; warned = false; won.clear(); for (const k of Object.keys(born)) delete born[k]; parts.clear(); load({}); ownI.set(""); ownI.message(""); live = false; evaluate(); live = true; sync(); },
            destroy() { run = null; parts.clear(); },
        };
    },
};
