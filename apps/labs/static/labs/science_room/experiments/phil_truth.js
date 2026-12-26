// Fəlsəfə və məntiq · Doğruluq cədvəli. Mülahizə düsturunu düymələrlə yığın: açarlar p, q, r-in qiymətini verir, lampa düsturun
// qiymətini göstərir, cədvəl sətir-sətir dolur. Üç rejim: bir düstur (tavtologiya / ziddiyyət), ekvivalentlik, arqumentin keçərliliyi.
import * as M from "./phil_truth_model.js";
import {createScene, rowAt, switchAt} from "./phil_truth_scene.js";

const MODES = [{value: "one", label: "Bir düstur"}, {value: "eq", label: "Ekvivalentlik"}, {value: "arg", label: "Arqument"}];
const MODE_NAME = {one: "Bir düsturun cədvəli", eq: "İki düstur ekvivalentdirmi?", arg: "Arqument keçərlidirmi?"};
const KEYS = [["p", "q", "r", "¬"], ["∧", "∨", "→", "↔"], ["(", ")"]];
const ALL = ["a", "b", "p1", "p2", "c"];
const split = s => { const lex = M.tokenize(s); return lex.ok ? lex.tokens.slice(0, M.MAX_TOKENS).map(t => (t.t === "var" ? t.v : t.t === "op" ? M.SYM[t.v] : t.t)) : []; };
const defaults = () => ({mode: "one", slot: "a", f: {a: split("p→q"), b: [], p1: [], p2: [], c: []}, env: {p: true, q: true, r: true}, seen: 0, claim: null, rows: []});

export default {
    id: "phil_truth",
    title: "Doğruluq cədvəli",
    goal: "Mülahizə düsturlarını yığıb doğruluq cədvəlini doldurun: tavtologiya və ziddiyyəti tapın, iki düsturun ekvivalentliyini və arqumentin keçərliliyini cədvəllə yoxlayın.",
    width: 1200, height: 720,
    tasks: [
        {id: "tautology", text: "«Bir düstur» rejimində ən azı iki dəyişəni və → əməli olan tavtologiya yığın və cədvəlini tam doldurun"},
        {id: "contradiction", text: "Ən azı iki dəyişənli ziddiyyət yığın: cədvəlin bütün sətirlərində lampa «yalan» göstərsin"},
        {id: "de-morgan", text: "«Ekvivalentlik»: A = ¬(p ∧ q) yazın, B-də isə inkarı mötərizənin içinə keçirin (De Morqan qanunu) və cədvəllə təsdiqləyin"},
        {id: "contrapositive", text: "Kontrapozisiya: A = p → q üçün hər iki tərəfi inkar olunmuş, A ilə ekvivalent B implikasiyasını tapın"},
        {id: "modus-tollens", text: "«Arqument»: modus tollensi yığın (şərti müqəddimə, onun nəticəsinin inkarı, ∴ şərtin inkarı) və keçərli olduğunu cədvəllə göstərin"},
        {id: "affirming", text: "Nəticəni təsdiq etmə səhvi: p → q, q ∴ p arqumentini yığın, açarları əks-nümunə sətrinə qoyub «Əks-nümunə budur» basın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, V = createScene(kit), st = defaults(), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        if (saved) load(saved);
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        const run = {on: false, t: 0}, lever = {p: 1, q: 1, r: 1};
        let P = analyse();
        st.seen &= (1 << P.tbl.rows.length) - 1; P = analyse();
        function load(s) {
            if (MODES.some(m => m.value === s.mode)) st.mode = s.mode;
            for (const k of ALL) st.f[k] = Array.isArray(s.f?.[k]) ? split(s.f[k].filter(x => typeof x === "string").join("")) : (k === "a" ? st.f.a : []);
            st.slot = M.SLOTS[st.mode].includes(s.slot) ? s.slot : M.SLOTS[st.mode][0];
            for (const v of M.VARS) st.env[v] = s.env?.[v] !== false;
            st.seen = Number.isInteger(s.seen) ? s.seen & 255 : 0; st.claim = Number.isInteger(s.claim) && s.claim >= 0 && s.claim < 8 ? s.claim : null;
            st.rows = Array.isArray(s.rows) ? s.rows.filter(Array.isArray).slice(-40).map(r => r.slice(0, 4).map(String)) : [];
        }
        /** Cari rejimin düsturlarını təhlil edir. */
        function analyse() {
            const ids = M.SLOTS[st.mode], res = ids.map(id => M.parse(st.f[id].join(""))), ready = res.every(r => r.ok), asts = ready ? res.map(r => r.ast) : [];
            const tbl = ready ? M.table(asts) : {names: M.vars(...res.filter(r => r.ok).map(r => r.ast)), rows: []};
            const error = ready ? "" : ids.map((id, i) => (res[i].ok ? "" : `${M.SLOT_NAME[id]}: ${res[i].error}`)).filter(Boolean)[0];
            const full = ready && st.seen === (1 << tbl.rows.length) - 1;
            return {ids, res, ready, asts, tbl, error, full, map: Object.fromEntries(ids.map((id, i) => [id, res[i].ok ? res[i].ast : null]))};
        }
        const text = id => (st.f[id].length ? (M.parse(st.f[id].join("")).ok ? M.show(M.parse(st.f[id].join("")).ast) : st.f[id].join(" ")) : "");
        const judge = () => { for (const id of M.judge({mode: st.mode, asts: P.map, full: P.full, claim: st.claim})) ctx.complete?.(id); };

        function edited() { st.seen = 0; st.claim = null; run.on = false; P = analyse(); ctx.hint(""); sync(); ctx.changed(); }
        function press(sym) { const f = st.f[st.slot]; if (f.length >= M.MAX_TOKENS) { ctx.toast(`Düstur ən çoxu ${M.MAX_TOKENS} işarədən ibarət ola bilər.`, {kind: "warn"}); return; } f.push(sym); ctx.sound?.play("click"); edited(); }
        function back() { st.f[st.slot].pop(); ctx.sound?.play("tick"); edited(); }
        function wipe() { st.f[st.slot] = []; ctx.sound?.play("whoosh", {volume: 0.3}); edited(); }
        function setMode(m) { st.mode = m; st.slot = M.SLOTS[m][0]; edited(); }
        function sample(s) { st.mode = s.mode; for (const [k, v] of Object.entries(s.f)) st.f[k] = split(v); st.slot = M.SLOTS[s.mode][0]; ctx.sound?.play("pop"); edited(); }
        function reveal(i) {
            if (!P.ready || (st.seen >> i) & 1) return;
            st.seen |= 1 << i; P = analyse(); ctx.sound?.play("tick", {pitch: 0.9 + 0.08 * i});
            if (P.full) finish(); else { sync(); ctx.changed(); }
        }
        function setEnv(env) { for (const v of M.VARS) { st.env[v] = !!env[v]; stage.tween(lever, {[v]: env[v] ? 1 : 0}, 0.18); } }
        function flip(name) { if (!P.tbl.names.includes(name)) { ctx.toast(`Düsturda ${name} dəyişəni yoxdur.`, {}); return; } run.on = false; setEnv({...st.env, [name]: !st.env[name]}); ctx.sound?.play("click", {pitch: st.env[name] ? 1.2 : 0.8}); if (P.ready) reveal(M.rowOf(P.tbl.names, st.env)); sync(); ctx.changed(); }
        function fill() {
            if (!P.ready) { ctx.toast(P.error, {kind: "warn"}); ctx.sound?.play("error", {volume: 0.5}); return; }
            if (P.full) { ctx.toast("Cədvəl artıq doludur. Düsturu dəyişin və ya rejimi seçin.", {}); return; }
            run.on = true; run.t = 0.3;
        }
        function finish() {
            run.on = false; const v = M.verdict(st.mode, P.asts);
            st.rows.push([MODES.find(m => m.value === st.mode).label, P.ids.map(id => text(id)).join(st.mode === "arg" ? " ; " : " ≟ ").replace(/ ; (?=[^;]*$)/, " ∴ "), P.tbl.names.join(", "), v.text]); if (st.rows.length > 40) st.rows.shift(); log.load(st.rows);
            ctx.sound?.play(v.good ? "ding" : "pop"); ctx.announce(v.text);
            parts.emit({x: 930, y: 80, count: v.good ? 40 : 12, speed: 220, spread: 6.28, life: 1, size: 5, color: v.good ? "#7df0aa" : "#ffd35a", gravity: 200});
            judge(); sync(); ctx.changed();
        }
        function claim() {
            if (st.mode !== "arg" || !P.ready) { ctx.toast("Əvvəlcə «Arqument» rejimində iki müqəddimə və nəticəni yığın.", {kind: "warn"}); return; }
            const a = M.argument(P.asts.slice(0, -1), P.asts[P.asts.length - 1]), i = M.rowOf(P.tbl.names, st.env);
            if (a.counter.includes(i)) { st.claim = i; ctx.sound?.play("ding"); ctx.toast("Bəli: bu sətirdə müqəddimələr doğru, nəticə isə yalandır. Bir əks-nümunə arqumentin keçərsizliyinə bəs edir.", {kind: "ok"}); if (!((st.seen >> i) & 1)) reveal(i); P = analyse(); judge(); sync(); ctx.changed(); }
            else { ctx.sound?.play("error", {volume: 0.5}); ctx.toast(a.valid ? "Bu arqument keçərlidir: əks-nümunə sətri yoxdur." : "Bu sətir əks-nümunə deyil: müqəddimələrin hamısı doğru, nəticə yalan olmalıdır.", {kind: "warn"}); }
        }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", dt => {
            if (!run.on) return; run.t += dt; if (run.t < 0.42) return; run.t = 0;
            const n = P.tbl.rows.length; let i = 0; while (i < n && (st.seen >> i) & 1) i++;
            if (i >= n) { run.on = false; return; }
            setEnv(P.tbl.rows[i].env); reveal(i);
        });
        function marks() {
            const out = {}; if (st.mode !== "arg" || !P.ready) return out;
            const n = P.asts.length - 1; P.tbl.rows.forEach((r, i) => { if (r.out.slice(0, n).every(Boolean)) out[i] = r.out[n] ? "crit" : "bad"; }); return out;
        }
        stage.on("background", g => {
            const t = stage.time, slots = P.ids.map((id, i) => ({id, label: M.SLOT_NAME[id], text: text(id), ok: P.res[i].ok, out: P.res[i].ok ? M.evaluate(P.res[i].ast, st.env) : null, uses: P.res[i].ok ? M.vars(P.res[i].ast) : []}));
            V.backdrop(g, t); V.title(g, MODE_NAME[st.mode]); V.machine(g, {env: st.env, names: P.tbl.names, slots, active: st.slot, t, lever});
            V.table(g, {names: P.tbl.names, slots, rows: P.tbl.rows, seen: st.seen, cur: P.ready ? M.rowOf(P.tbl.names, st.env) : -1, marks: marks(), ready: P.ready});
            const v = P.full ? M.verdict(st.mode, P.asts) : null;
            V.banner(g, !P.ready ? P.error : v ? v.text : "Açarlara toxunun və ya «Cədvəli doldur» basın: hökm cədvəl tam dolanda görünəcək.", !P.ready ? "error" : v ? (v.good ? "good" : "bad") : "", t);
        });
        stage.add({z: 5, cursor: "pointer", hit: p => switchAt(p) >= 0, onClick: p => flip(M.VARS[switchAt(p)])});
        stage.add({z: 5, cursor: "pointer", hit: p => P.ready && rowAt(p, P.tbl.rows.length) >= 0, onClick(p) { const i = rowAt(p, P.tbl.rows.length); if (i < 0) return; run.on = false; setEnv(P.tbl.rows[i].env); ctx.sound?.play("click"); reveal(i); sync(); ctx.changed(); }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "f", label: "Yığılan düstur", color: "#1f4f7a", wide: true}, {id: "n", label: "Dəyişən / sətir", color: "#8a5a9a"}, {id: "seen", label: "Doldurulub", color: "#b57a1e"},
            {id: "now", label: "Lampalar indi", color: "#2fae66"}, {id: "v", label: "Hökm", color: "#2fae66"},
        ]);
        const ms = ctx.side.section("Rejim");
        const modeC = ms.chips({label: "Nəyi yoxlayırıq", value: st.mode, options: MODES, onChange: setMode});
        const slotC = Object.fromEntries(MODES.map(m => [m.value, ms.chips({label: "Hansı düsturu yığıram", value: M.SLOTS[m.value][0], options: M.SLOTS[m.value].map(id => ({value: id, label: M.SLOT_NAME[id]})), onChange: v => { st.slot = v; ctx.sound?.play("tick"); sync(); ctx.changed(); }})]));
        const ks = ctx.side.section("Düymələr");
        for (const line of KEYS) { const r = ks.row(); for (const k of line) r.button({label: k, onClick: () => press(k)}); if (line.length === 2) { r.button({label: "⌫", title: "Son işarəni sil", onClick: back}); r.button({label: "Sil", onClick: wipe}); } }
        const msg = ks.note("");
        const act = ctx.side.section("Cədvəl");
        const ar = act.row(), fillB = ar.button({label: "Cədvəli doldur", kind: "primary", onClick: fill}), claimB = ar.button({label: "Əks-nümunə budur", onClick: claim});
        act.note("Hazır nümunələr:"); const sr = act.row(); for (const s of M.SAMPLES) sr.button({label: s.label, onClick: () => sample(s)});
        ctx.side.section("Necə işləyir").note("¬ «deyil», ∧ «və», ∨ «və ya», → «əgər …, onda …», ↔ «yalnız və yalnız o halda» deməkdir. p → q yalnız bir halda yalandır: p doğru, q yalan olanda. Tavtologiya bütün sətirlərdə doğru, ziddiyyət bütün sətirlərdə yalandır. Arqument keçərlidir, əgər müqəddimələrin hamısının doğru olduğu sətirlərin heç birində nəticə yalan deyil; belə bir sətir tapılsa, o, əks-nümunədir. Əməllərin sırası: ¬, ∧, ∨, →, ↔.");
        const chart = ctx.bottom.chart({title: "Açılmış sətirlərdə «doğru» sayı (sütunlar üzrə)", x: {label: "düstur", min: 0, max: 4}, y: {label: "sətir", min: 0, max: 8}, series: [{id: "t", color: "#2fae66", type: "bar"}]});
        const log = ctx.bottom.table({columns: ["Rejim", "Düsturlar", "Dəyişənlər", "Hökm"], empty: "Jurnal boşdur: cədvəl tam dolanda hökm bura yazılır."});
        function sync() {
            const n = P.tbl.rows.length, open = P.tbl.rows.filter((_, i) => (st.seen >> i) & 1), v = P.full ? M.verdict(st.mode, P.asts) : null;
            read.set("f", text(st.slot) || "—"); read.set("n", P.ready ? `${P.tbl.names.length} / ${n}` : "—"); read.set("seen", P.ready ? `${open.length} / ${n}` : "—");
            read.set("now", P.ready ? P.asts.map(a => (M.evaluate(a, st.env) ? "D" : "Y")).join(" · ") : "—"); read.set("v", v ? {taut: "tavtologiya", contra: "ziddiyyət", cont: "yerinə yetirilən", equal: "ekvivalent", differ: "ekvivalent deyil", valid: "keçərli", invalid: "keçərsiz"}[v.kind] : "—");
            modeC.set(st.mode); for (const m of MODES) { slotC[m.value].el.hidden = m.value !== st.mode || m.value === "one"; if (m.value === st.mode) slotC[m.value].set(st.slot); }
            msg.set(!P.ready ? P.error : v ? v.text : `${M.SLOT_NAME[st.slot]}: ${text(st.slot)}`); fillB.disable(!P.ready || P.full); claimB.disable(st.mode !== "arg" || !P.ready);
            chart.set("t", P.ready ? P.asts.map((_, j) => [j + 1, open.filter(r => r.out[j]).length]) : []);
        }
        log.load(st.rows); for (const v of M.VARS) lever[v] = st.env[v] ? 1 : 0; sync();
        if (!ctx.saved) ctx.hint("Səhnədəki p və q açarlarına toxunun: lampa və cədvəlin sətri dəyişəcək. Düsturu yan paneldəki düymələrlə yığın.");
        return {
            save: () => ({mode: st.mode, slot: st.slot, f: st.f, env: st.env, seen: st.seen, claim: st.claim, rows: st.rows}),
            reset() { Object.assign(st, defaults()); run.on = false; parts.clear(); P = analyse(); for (const v of M.VARS) lever[v] = 1; log.load([]); sync(); },
            destroy() { parts.clear(); },
        };
    },
};
