// Meşə və su təsərrüfatı · Meşə idarəsi. 60 hektarlıq meşə 100 il böyüyür: dövriyyə yaşını, illik baş kəsimi və
// seyrəltməni planlaşdırın. Kəsim artımı keçməsin, yaş sinifləri tarazlaşsın, zərərverici və yanğın az itki versin.
import * as M from "./agro_forest_model.js";
import {cellAt, cellRect, createScene} from "./agro_forest_scene.js";

const SEED = 2026, TICK = 0.45;
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const defaults = () => ({seed: SEED, plan: {rot: 80, cap: 0, thin: false, trig: 0.9, target: 0.7}, sel: -1, rows: [], log: [], fells: []});

export default {
    id: "agro_forest",
    title: "Meşə idarəsi",
    goal: "60 hektar meşəni 100 il idarə edin: orta artımın maksimumuna görə dövriyyə yaşını seçin, seyrəltmə və baş kəsimi elə planlaşdırın ki, kəsim artımı keçməsin və yaş sinifləri tarazlaşsın.",
    width: 1200, height: 720,
    tasks: [
        {id: "mai", text: "Yaşları ən azı 30 il fərqlənən 4 sahəni jurnala yazın, orta artımın (V / yaş) ən böyük olduğu yaşı tapıb dövriyyə yaşını ona uyğun seçin (±6 il)"},
        {id: "thin", text: "Seyrəltmə planı qurun: 25 il dalbadal çox sıx sahə 2-dən çox olmasın və bu müddətdə seyrəltmədən ən azı 1500 m³ götürülsün"},
        {id: "sustain", text: "Davamlı kəsim: dalbadal üç onillikdə kəsim xalis artımın 80–105 %-i olsun"},
        {id: "calm", text: "50 il dalbadal zərərverici və yanğın itkisi artımın 5 %-dən çox olmasın"},
        {id: "balance", text: "Yaş siniflərini tarazlayın: 0–19, 20–39 və 40–59 yaşın hər birində 17–23 ha, 60 yaşdan yuxarı ən çox 4 ha olsun"},
        {id: "century", text: "100 ildə cəmi ən azı 46 000 m³ ağac tədarük edin, sonda meşədə ən azı 8 000 m³ ehtiyat qalsın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults(); if (saved) load(saved);
        let S = replay(), auto = false, acc = 0; const events = [], parts = fx.createParticles({z: 40}); stage.add(parts);
        function load(s) {
            st.plan = M.cleanPlan(s.plan); st.sel = Math.round(num(s.sel, -1, M.N - 1, -1));
            st.rows = (Array.isArray(s.rows) ? s.rows : []).filter(r => r && ["year", "cell", "age", "V", "rho", "cai"].every(k => Number.isFinite(r[k]))).slice(-40)
                .map(r => ({year: Math.round(num(r.year, 0, M.YEARS, 0)), cell: Math.round(num(r.cell, 0, M.N - 1, 0)), age: Math.round(num(r.age, 0, 400, 0)), V: num(r.V, 0, 2000, 0), rho: num(r.rho, 0, 1, 1), cai: num(r.cai, 0, 100, 0)}));
            st.log = (Array.isArray(s.log) ? s.log : []).slice(0, M.YEARS).map(e => ({p: M.cleanPlan(e?.p), f: (Array.isArray(e?.f) ? e.f : []).filter(i => Number.isInteger(i) && i >= 0 && i < M.N).slice(0, M.N)}));
            st.fells = (Array.isArray(s.fells) ? s.fells : []).filter(i => Number.isInteger(i) && i >= 0 && i < M.N).slice(0, M.N);
        }
        /** Saxlanmış qərarlardan meşəni yenidən qurur (təsadüf toxumludur, nəticə eynidir). */
        function replay() { const F = M.createForest(st.seed); for (const e of st.log) { for (const i of e.f) M.fell(F, i); M.step(F, e.p); } for (const i of st.fells) M.fell(F, i); return F; }

        // ── zaman ─────────────────────────────────────────────────
        function year(quiet) {
            if (S.year >= M.YEARS) return null;
            st.log.push({p: {...st.plan}, f: st.fells}); st.fells = [];
            const r = M.step(S, st.plan); if (!r) return null;
            const fire = r.ev.filter(e => e.kind === "fire"), pest = r.ev.filter(e => e.kind === "pest");
            if (fire.length) events.push({kind: "fire", text: `${r.year}-ci il: yanğın, ${fire.length} ha, ${fmt(fire.reduce((s, e) => s + e.v, 0), 0)} m³`});
            if (pest.length) events.push({kind: "pest", text: `${r.year}-ci il: zərərverici, ${pest.length} ha, ${fmt(pest.reduce((s, e) => s + e.v, 0), 0)} m³`});
            while (events.length > 6) events.shift();
            if (!quiet) effects(r, fire, pest);
            check(r);
            if (S.year >= M.YEARS) finish();
            return r;
        }
        function effects(r, fire, pest) {
            for (const e of fire) { const c = cellRect(e.cell); parts.emit({x: c.x + c.w / 2, y: c.y + c.h / 2, jitter: 26, jitterY: 26, count: 16, kind: "flame", color: "#ff8a2a", speed: 60, life: 1.1, size: 9, gravity: -60}); parts.emit({x: c.x + c.w / 2, y: c.y + c.h / 2, jitter: 20, count: 8, kind: "smoke", color: "rgba(60,60,64,.55)", speed: 40, life: 2.4, size: 14, grow: 16, gravity: -30}); }
            for (const e of pest) { const c = cellRect(e.cell); parts.emit({x: c.x + c.w / 2, y: c.y + c.h / 2, jitter: 28, jitterY: 28, count: 10, kind: "dot", color: "#b07a3a", speed: 30, spread: 6.28, life: 1.2, size: 3}); }
            S.cells.forEach((c, i) => { if (c.mark === "cut" && c.when === r.year) dust(i); });
            if (fire.length) { ctx.sound?.play("sizzle", {volume: 0.5}); stage.shake(5, 0.4); ctx.toast(`Quraq il: yanğın ${fire.length} sahəni məhv etdi. Çox sıx və qocalmış sahələr yanacaqdır.`, {kind: "warn"}); }
            else if (r.cut > 0) ctx.sound?.play("thud", {volume: 0.35}); else ctx.sound?.play("tick", {volume: 0.2});
        }
        function dust(i) { const c = cellRect(i); parts.emit({x: c.x + c.w / 2, y: c.y + c.h * 0.6, jitter: 26, jitterY: 20, count: 12, kind: "smoke", color: "rgba(196,170,120,.6)", speed: 30, life: 1, size: 8, grow: 10}); }
        function check(r) {
            if (M.thinDone(S.hist)) ctx.complete?.("thin");
            if (M.sustained(S.hist)) ctx.complete?.("sustain");
            if (M.calm(S.hist)) ctx.complete?.("calm");
            if (M.balanced(r.cls)) ctx.complete?.("balance");
            if (M.centuryDone(S)) ctx.complete?.("century");
        }
        function finish() {
            auto = false; const total = M.totalHarvest(S), left = M.stock(S), ok = M.centuryDone(S);
            ctx.sound?.play(ok ? "ding" : "pop");
            ctx.toast(`100 il bitdi: tədarük ${fmt(total, 0)} m³, meşədə ${fmt(left, 0)} m³ qaldı. ${ok ? "Əla idarəetmə!" : "Planı dəyişib «Yenidən başla» basın."}`, {kind: ok ? "ok" : ""});
        }
        function advance(n) { ctx.hint(""); if (S.year >= M.YEARS) { ctx.toast("100 il bitib. «Yenidən başla» basın.", {}); return; } for (let i = 0; i < n - 1 && S.year < M.YEARS - 1; i++) year(true); year(false); sync(); ctx.changed(); }
        function restart() { auto = false; st.log = []; st.fells = []; events.length = 0; parts.clear(); S = M.createForest(st.seed); sync(); ctx.changed(); ctx.toast("Meşə ilkin vəziyyətinə qayıtdı; planınız yerindədir.", {}); }
        function setAuto(v) { auto = v && S.year < M.YEARS; acc = 0; if (auto) ctx.hint(""); sync(); }

        // ── sahə ilə işlər ────────────────────────────────────────
        function record() {
            if (st.sel < 0) { ctx.toast("Əvvəlcə meşədə bir sahəyə toxunun.", {kind: "warn"}); return; }
            const c = S.cells[st.sel]; if (c.age < 1) { ctx.toast("Bu sahə yenicə kəsilib: ölçməyə ağac yoxdur.", {kind: "warn"}); return; }
            st.rows.push({year: S.year, cell: st.sel, age: c.age, V: c.V, rho: M.density(c), cai: c.grew || M.caiFull(c.age) * M.phi(M.density(c))}); if (st.rows.length > 40) st.rows.shift();
            ctx.sound?.play("click"); ctx.announce(`Sahə ${st.sel + 1}: ${c.age} yaş, orta artım ${fmt(M.mai(c.V, c.age), 1)}`); showRows(); checkMai(); ctx.changed();
        }
        function checkMai() { if (M.maiFound(st.rows, st.plan.rot)) ctx.complete?.("mai"); }
        function fellNow() {
            if (st.sel < 0) { ctx.toast("Əvvəlcə meşədə bir sahəyə toxunun.", {kind: "warn"}); return; }
            const v = M.fell(S, st.sel); if (!v) { ctx.toast("Bu sahədə kəsiləsi ağac yoxdur.", {kind: "warn"}); return; }
            st.fells.push(st.sel); dust(st.sel); ctx.sound?.play("thud", {volume: 0.5}); ctx.toast(`Sahə ${st.sel + 1} kəsildi: ${fmt(v, 0)} m³. Yerində cavan əkin salınır.`, {}); sync(); ctx.changed();
        }
        function plan(key, v) { st.plan = M.cleanPlan({...st.plan, [key]: v}); checkMai(); sync(true); }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", dt => { if (!auto) return; acc += dt; let moved = false; while (acc >= TICK && auto) { acc -= TICK; year(false); moved = true; } if (moved) { sync(); ctx.changed(); } });
        stage.on("background", g => {
            const t = stage.time, last = S.hist[S.hist.length - 1];
            V.backdrop(g, t, !!last?.drought);
            for (let i = 0; i < M.N; i++) V.cell(g, S.cells[i], i, t, {year: S.year});
            for (let i = 0; i < M.N; i++) V.marks(g, S.cells[i], i, {sel: i === st.sel, rot: st.plan.rot});
            V.legend(g); V.board(g, S, st.sel, events);
        });
        stage.add({z: 5, cursor: "pointer", hit: p => cellAt(p) >= 0, onPointerDown(p) { const i = cellAt(p); return {up(q) { if (cellAt(q) === i) { st.sel = st.sel === i ? -1 : i; ctx.sound?.play("tick"); ctx.hint(""); sync(); ctx.changed(); } }}; }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "year", label: "İl", color: "#3a2a18"}, {id: "stock", label: "Meşənin ehtiyatı", unit: "m³", digits: 0, color: "#2f7d46"},
            {id: "inc", label: "Xalis artım (son 10 il)", unit: "m³/il", digits: 0, color: "#55a84f"}, {id: "cut", label: "Kəsim (son 10 il)", unit: "m³/il", digits: 0, color: "#b8862b"},
            {id: "total", label: "Cəmi tədarük", unit: "m³", digits: 0, color: "#b8862b"}, {id: "loss", label: "İtki (yanğın, zərərverici)", unit: "m³", digits: 0, color: "#c9553b"},
            {id: "dense", label: "Çox sıx sahə", unit: "ha", digits: 0, color: "#e0492c"}, {id: "cls", label: "Yaş sinifləri, ha", color: "#2f7d46"},
            {id: "cell", label: "Seçilmiş sahə", color: "#8a6a00", wide: true},
        ]);
        const run = ctx.side.section("Zaman"), rr = run.row();
        const oneB = rr.button({label: "1 il", kind: "primary", onClick: () => advance(1)}), tenB = rr.button({label: "10 il", onClick: () => advance(10)});
        const autoT = run.toggle({label: "İllər özü keçsin", value: false, onChange: setAuto});
        run.button({label: "Yenidən başla", onClick: restart});
        const pl = ctx.side.section("Kəsim planı");
        const rotS = pl.slider({label: "Dövriyyə yaşı (baş kəsim)", min: 30, max: 120, step: 1, value: st.plan.rot, unit: "il", digits: 0, onInput: v => plan("rot", v), onChange: () => ctx.changed()});
        const capS = pl.slider({label: "İllik baş kəsim", min: 0, max: 6, step: 1, value: st.plan.cap, unit: "ha", digits: 0, onInput: v => plan("cap", v), onChange: () => ctx.changed()});
        const thinT = pl.toggle({label: "Seyrəltmə", value: st.plan.thin, onChange: v => { plan("thin", v); sync(); ctx.changed(); }});
        const trigS = pl.slider({label: "Seyrəltməyə başla: sıxlıq", min: 0.7, max: 1, step: 0.05, value: st.plan.trig, digits: 2, onInput: v => plan("trig", v), onChange: () => ctx.changed()});
        const targS = pl.slider({label: "Seyrəltmədən sonra sıxlıq", min: 0.5, max: 0.9, step: 0.05, value: st.plan.target, digits: 2, onInput: v => plan("target", v), onChange: () => ctx.changed()});
        const act = ctx.side.section("Seçilmiş sahə"), ar = act.row();
        ar.button({label: "Jurnala yaz", onClick: record}); ar.button({label: "Bu sahəni kəs", onClick: fellNow});
        ctx.side.section("Necə işləyir").note(`Hər sahə 1 ha-dır. Tam sıxlıqlı meşəliyin ehtiyatı V(a) = ${M.VMAX} · (1 − e^(−${fmt(M.K, 3)}·a))³ m³/ha əyrisi ilə artır; orta artım V / a, cari artım bir ilin əlavəsidir və onlar bərabərləşəndə orta artım ən böyük olur. Sıxlıq 0,65–0,9 olanda ağaclar ən yaxşı böyüyür, ondan seyrək meşədə yer boş qalır. Çox sıx (yaşı 30-dan çox, sıxlığı 0,9-dan yuxarı) və 90 yaşdan qoca sahələrdə zərərverici riski kəskin artır, quraq ildə isə yanğın belə sahədən qonşu sahələrə keçir. Hər il ardıcıllıq belədir: böyümə, itkilər, seyrəltmə (20 yaşdan dövriyyə yaşınadək), ən qoca sahələrdən baş kəsim. Kəsilən yer dərhal əkilir. Əyrinin əmsalları və risk ehtimalları şərtidir.`);
        const c1 = ctx.bottom.chart({title: "İllik xalis artım (yaşıl) və kəsim (narıncı), m³", x: {label: "il", min: 0, max: M.YEARS}, y: {label: "m³", min: 0}, series: [{id: "h", color: "#d9952e", type: "bar"}, {id: "i", color: "#3f9a55"}]});
        const c2 = ctx.bottom.chart({title: "Jurnal: orta artım (yaşıl) və cari artım (göy), m³/ha ildə", x: {label: "yaş, il", min: 0, max: 120}, y: {label: "m³/ha", min: 0, max: 12}, series: [{id: "m", color: "#2f7d46", type: "dots"}, {id: "c", color: "#3b82c4", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["İl", "Sahə", "Yaş", "Ehtiyat, m³/ha", "Sıxlıq", "Orta artım", "Cari artım"], max: 40, empty: "Jurnal boşdur: sahəni seçib «Jurnala yaz» basın."});
        function showRows() {
            table.clear(); for (const r of st.rows) table.add([r.year, r.cell + 1, r.age, fmt(r.V, 0), fmt(r.rho, 2), fmt(M.mai(r.V, r.age), 2), fmt(r.cai, 2)]);
            c2.set("m", st.rows.map(r => [r.age, M.mai(r.V, r.age)])); c2.set("c", st.rows.map(r => [r.age, r.cai]));
        }
        function sync(soft) {
            const rc = M.recent(S, 10), end = S.year >= M.YEARS, c = st.sel >= 0 ? S.cells[st.sel] : null;
            read.set("year", `${S.year} / ${M.YEARS}`); read.set("stock", M.stock(S)); read.set("inc", S.hist.length ? rc.inc : "—"); read.set("cut", S.hist.length ? rc.cut : "—");
            read.set("total", M.totalHarvest(S)); read.set("loss", S.hist.reduce((s, r) => s + r.loss, 0)); read.set("dense", M.denseCount(S)); read.set("cls", M.classes(S).join(" · "));
            read.set("cell", c ? `№ ${st.sel + 1}: ${c.age} yaş · ${fmt(c.V, 0)} m³ · sıxlıq ${fmt(M.density(c), 2)} · orta artım ${fmt(M.mai(c.V, c.age), 1)}` : "seçilməyib");
            oneB.disable?.(end); tenB.disable?.(end); autoT.set(auto);
            trigS.disable(!st.plan.thin); targS.disable(!st.plan.thin);
            if (!soft) { rotS.set(st.plan.rot); capS.set(st.plan.cap); thinT.set(st.plan.thin); trigS.set(st.plan.trig); targS.set(st.plan.target); }
            c1.set("h", S.hist.map(r => [r.year, M.harvest(r)])); c1.set("i", S.hist.map(r => [r.year, Math.max(0, r.inc - r.loss)]));
        }
        sync(); showRows();
        if (!ctx.saved) ctx.hint("Sahəyə toxunub ölçün, sağdakı planı qurun, sonra «1 il» və ya «10 il» basın.");
        return {
            save: () => ({plan: st.plan, sel: st.sel, rows: st.rows, log: st.log, fells: st.fells}),
            reset() { Object.assign(st, defaults()); auto = false; events.length = 0; parts.clear(); S = M.createForest(st.seed); sync(); showRows(); },
            destroy() { auto = false; parts.clear(); },
        };
    },
};
