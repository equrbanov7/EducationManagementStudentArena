// Biznes · Zərərsizlik nöqtəsi. Qəhvəxananın ayı: qiyməti, dəyişən və sabit xərci dəyişin, gəlir və xərc xətlərinin kəsişməsini izləyin,
// ayı gün-gün simulyasiya edin. Hesablama tapşırıqlarında cavab gizlidir: əvvəlcə özünüz hesablayırsınız, sonra qrafik təsdiqləyir.
import * as M from "./biz_breakeven_model.js";
import {CH, createScene, mToY, qToX, xToQ, yToM} from "./biz_breakeven_scene.js";

const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const defaults = () => ({o: M.clean({}), q: 2000, target: M.TARGET, runs: 0, last: null, rows: [], ok: {bep: false, mos: false, target: false, mix: false}});
const sp = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const COLORS = ["#c9553b", "#2f6fb0", "#3f9b6c", "#8b5fbf", "#d9a21b", "#5b6b7a"];

export default {
    id: "biz_breakeven",
    title: "Zərərsizlik nöqtəsi",
    goal: "Qəhvəxananın gəlir və xərc xətlərini qurun: neçə fincandan sonra mənfəət başlayır, satış nə qədər düşə bilər, hədəf mənfəət üçün nə lazımdır və iki məhsul, yeni avadanlıq hesabı necə dəyişir.",
    width: 1200, height: 720,
    tasks: [
        {id: "bep-hesabla", text: "Zərərsizlik nöqtəsini özünüz hesablayıb daxil edin: sabit xərc ÷ töhfə marjası (1 % dəqiqliklə)"},
        {id: "ay-menfeet", text: `Standart xərclərlə (1,20 ₼ və 6 000 ₼) elə qiymət seçin ki, simulyasiya olunan ay ən azı ${sp(M.PROFIT_GOAL)} ₼ mənfəətlə bağlansın`},
        {id: "tehluke-marjasi", text: "Mənfəətli aydan sonra təhlükəsizlik marjasını daxil edin: satış neçə faiz düşsə, zərər başlayır (±1 bənd)"},
        {id: "hedef-gelir", text: "Hədəf mənfəətə çatmaq üçün ayda neçə manatlıq satış lazımdır? Gəliri hesablayıb daxil edin (1 % dəqiqliklə)"},
        {id: "qarisiq-bep", text: "«İki məhsul» rejimi: zərərsizlik nöqtəsində neçə fincan QƏHVƏ satılır? Ölçülmüş orta marja ilə hesablayın"},
        {id: "masin-qerari", text: "Qəhvə maşını variantını açın, mavi həcm xəttini iki xərc xəttinin kəsişməsinə (±50 ədəd) gətirib «Həcmi qeyd et» basın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults(); if (saved) load(saved);
        let result = st.last ? M.simulate(st.last.o, st.last.seed) : null;
        const anim = {on: false, day: result ? M.DAYS : 0, glow: 0}, walkers = [], parts = fx.createParticles({z: 40}); stage.add(parts);
        let dragQ = false, spawn = 0, tick = 0;
        function load(s) {
            st.o = M.clean(s.o); st.q = Math.round(num(s.q, 0, M.QMAX, 2000) / 50) * 50; st.target = Math.round(num(s.target, M.LIM.target[0], M.LIM.target[1], M.TARGET) / 100) * 100; st.runs = Math.round(num(s.runs, 0, 1e6, 0));
            st.last = s.last && typeof s.last === "object" && Number.isFinite(s.last.seed) ? {o: M.clean(s.last.o), seed: Math.round(num(s.last.seed, 1, 1e7, 1))} : null;
            st.rows = (Array.isArray(s.rows) ? s.rows : []).filter(r => Array.isArray(r)).slice(-30).map(r => r.slice(0, 7).map(String));
            for (const k of Object.keys(st.ok)) st.ok[k] = s.ok?.[k] === true;
        }
        const money = v => `${V.int(v)} ₼`;

        function setParam(k, v, soft) { st.o = M.clean({...st.o, [k]: v}); if (!soft) ctx.changed(); sync(); }
        function start() {
            if (anim.on) return finish();
            st.runs++; st.last = {o: {...st.o}, seed: st.runs}; result = M.simulate(st.o, st.runs); Object.assign(anim, {on: true, day: 0}); walkers.length = 0; tick = 0;
            ctx.hint(""); ctx.sound?.play("whoosh", {volume: 0.3}); sync(); ctx.changed();
        }
        function finish() {
            if (!anim.on) return; anim.on = false; anim.day = M.DAYS; const r = result, c = M.cvp(st.last.o);
            st.q = Math.min(M.QMAX, Math.round(r.q / 50) * 50);
            st.rows.push([String(st.runs), fmt(r.p, 2), fmt(r.v, 2), V.int(c.F), V.int(r.q), V.int(r.profit).replace("-", "−"), r.bepDay ? String(r.bepDay) : "—"]); if (st.rows.length > 30) st.rows.shift(); table.load(st.rows);
            if (r.profit >= 0) { ctx.sound?.play(M.monthWon(r) ? "ding" : "clink"); parts.emit({x: 285, y: 250, count: 30, kind: "spark", color: "#f2c14e", speed: 220, life: 0.9, spread: 3.4, gravity: 300, size: 4}); }
            else { ctx.sound?.play("thud"); ctx.toast(`Ay ${money(Math.abs(r.profit))} zərərlə bağlandı: satış zərərsizlik nöqtəsinə çatmadı.`, {kind: "warn"}); }
            if (M.monthWon(r)) { ctx.complete?.("ay-menfeet"); ctx.toast(`Ay ${money(r.profit)} mənfəətlə bağlandı.`, {kind: "ok"}); }
            else if (r.profit >= 0) ctx.toast(r.std ? `Mənfəət ${money(r.profit)}. Hədəf ${sp(M.PROFIT_GOAL)} ₼: qiymət qalxanda marja böyüyür, amma müştəri azalır.` : `Mənfəət ${money(r.profit)}. Tapşırıq üçün xərcləri standart saxlayın (1,20 ₼ və 6 000 ₼, bir məhsul, maşınsız).`, {});
            ctx.announce(`Ay bağlandı: ${V.int(r.q)} ədəd, nəticə ${V.int(r.profit)} manat`); sync(); ctx.changed();
        }
        function answer(kind, text) {
            const box = inputs[kind], v = M.parseNum(text), c = M.cvp(st.o), bad = msg => { ctx.sound?.play("error", {volume: 0.5}); box.message(msg, "error"); };
            if (!Number.isFinite(v)) return box.message("Yalnız rəqəm yazın, məsələn 2500.", "error");
            if (kind === "bep") {
                if (st.o.mix) return box.message("Bu sual bir məhsul üçündür: «İki məhsul» rejimini söndürün.", "error");
                if (!M.closeRel(v, c.bepUnits)) return bad("Uyğun gəlmir. Sabit xərci bir fincanın töhfə marjasına (qiymət − dəyişən xərc) bölün.");
                st.ok.bep = true; ctx.complete?.("bep-hesabla");
            } else if (kind === "mos") {
                if (!result || anim.on || result.profit <= 0) return box.message("Əvvəlcə ayı mənfəətlə bağlayın.", "error");
                if (!M.closeAbs(v, result.safety * 100)) return bad("Uyğun gəlmir. (Ayın satışı − zərərsizlik nöqtəsi) ÷ ayın satışı, faizlə.");
                st.ok.mos = true; ctx.complete?.("tehluke-marjasi");
            } else if (kind === "target") {
                if (st.o.mix) return box.message("Bu sual bir məhsul üçündür: «İki məhsul» rejimini söndürün.", "error");
                if (!M.closeRel(v, M.targetRevenue(st.o, st.target))) return bad(M.closeRel(v, M.targetUnits(st.o, st.target)) ? "Bu, ədəd sayıdır. Sual gəliri soruşur: ədədi qiymətə vurun." : "Uyğun gəlmir. (Sabit xərc + hədəf mənfəət) ÷ marja əmsalı; marja əmsalı = töhfə marjası ÷ qiymət.");
                st.ok.target = true; ctx.complete?.("hedef-gelir");
            } else {
                if (!st.o.mix) return box.message("Əvvəlcə «İki məhsul» rejimini açın.", "error");
                if (!M.closeRel(v, c.bepCoffee)) return bad(M.closeRel(v, c.bepUnits) ? "Bu, hər iki məhsulun cəmidir. Qəhvənin payına vurun." : "Uyğun gəlmir. Orta marja = pay × qəhvənin marjası + (1 − pay) × şirniyyatın marjası.");
                st.ok.mix = true; ctx.complete?.("qarisiq-bep");
            }
            ctx.sound?.play("ding"); box.message("Düzdür. Qrafikdə açıldı.", "ok"); sync(); ctx.changed();
        }
        function mark() {
            if (!st.o.machine) { ctx.toast("Əvvəlcə «Qəhvə maşını» variantını açın: qrafikdə ikinci xərc xətti görünəcək.", {}); return; }
            if (st.o.mix) { ctx.toast("Müqayisə bir məhsul üçündür: «İki məhsul» rejimini söndürün.", {}); return; }
            if (M.machineFound(st.o, st.q)) { ctx.complete?.("masin-qerari"); ctx.sound?.play("ding"); ctx.toast(`Düzdür: ${V.int(M.indifference())} ədəddən çox satılırsa, maşın sərfəlidir, azdırsa, yox.`, {kind: "ok", duration: 5200}); }
            else { ctx.sound?.play("error", {volume: 0.5}); ctx.toast(st.q < M.indifference() ? "Bu həcmdə maşınsız xərc hələ azdır. Xətlər daha sağda kəsişir." : "Bu həcmdə maşın artıq ucuzdur. Xətlər daha solda kəsişir.", {kind: "warn"}); }
        }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", dt => {
            anim.glow += ((anim.on ? 1 : 0.25) - anim.glow) * Math.min(1, dt * 3);
            if (anim.on) {
                const before = Math.floor(anim.day); anim.day = Math.min(M.DAYS, anim.day + dt * 7); const d = Math.min(M.DAYS - 1, Math.floor(anim.day));
                if (d > before || !tick) { tick = 1; ctx.sound?.play("tick", {volume: 0.3, pitch: 0.8 + result.days[d] / 300}); }
                spawn += dt * result.days[d] / 9; while (spawn > 1 && walkers.length < 40) { spawn--; walkers.push({x: 548 + Math.random() * 20, lane: walkers.length % 3, ph: walkers.length * 1.7, col: COLORS[walkers.length % COLORS.length]}); }
                if (anim.day >= M.DAYS) finish();
            }
            for (let i = walkers.length - 1; i >= 0; i--) { walkers[i].x -= dt * 150; if (walkers[i].x < 380) walkers.splice(i, 1); }
        });
        stage.on("background", g => {
            const t = stage.time, shownDays = anim.on ? anim.day : result ? M.DAYS : 0, soldSoFar = result ? result.days.slice(0, Math.ceil(shownDays)).reduce((a, b) => a + b, 0) : 0;
            V.street(g, stage.W, stage.H, t, anim.glow); V.people(g, walkers, t); V.calendar(g, result, shownDays, t); V.cup(g, st.o);
            const same = result && JSON.stringify(st.last.o) === JSON.stringify(st.o);
            V.chart(g, {o: st.o, q: st.q, drag: dragQ, target: st.o.mix ? 0 : st.target, alt: st.o.machine && !st.o.mix ? {...st.o, machine: false} : null,
                sim: same ? {q: Math.min(M.QMAX, soldSoFar), profit: M.profitAt(st.o, soldSoFar)} : null, show: {bep: st.o.mix ? st.ok.mix : st.ok.bep, target: st.ok.target}}, t);
        });
        // həcm xətti: qrafikin istənilən yerindən çəkmək olur
        stage.add({z: 5, cursor: "ew-resize", hit: p => p.x > CH.x + 16 && p.x < CH.x + CH.w + 14 && p.y > CH.y && p.y < CH.y + CH.h + 30, onPointerDown(p) {
            const set = q => { const v = Math.round(fx.clamp(xToQ(q.x), 0, M.QMAX) / 50) * 50; if (v !== st.q) { st.q = v; sync(); } }; dragQ = true; set(p); ctx.hint("");
            return {move: set, up() { dragQ = false; ctx.sound?.play("tick"); ctx.changed(); }};
        }});
        // sabit xərc dəstəyi: ₼ oxu boyunca
        stage.add({z: 6, cursor: "ns-resize", hit: p => Math.abs(p.x - CH.x) < 16 && Math.abs(p.y - mToY(M.cvp(st.o).F)) < 16, onPointerDown() {
            return {move: q => setParam("F", yToM(q.y) - (st.o.machine ? M.MACHINE.F : 0), true), up() { ctx.sound?.play("tick"); ctx.changed(); }};
        }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "cm", label: "Töhfə marjası", color: "#2f9e6b", wide: true}, {id: "bep", label: "Zərərsizlik nöqtəsi", color: "#1f2a37"}, {id: "exp", label: "Gözlənilən satış", color: "#2f6fb0"},
            {id: "atq", label: "Həcm xəttində nəticə", color: "#2f6fb0"}, {id: "mos", label: "Təhlükəsizlik marjası", color: "#d9a21b"}, {id: "month", label: "Son ayın nəticəsi", color: "#2f9e6b"}, {id: "tq", label: "Hədəf üçün satış", color: "#d9a21b"},
        ]);
        const run = ctx.side.section("Qəhvəxana");
        const pS = run.slider({label: "Qəhvənin qiyməti", min: M.LIM.p[0], max: M.LIM.p[1], step: M.LIM.p[2], value: st.o.p, unit: "₼", digits: 2, onInput: v => setParam("p", v, true), onChange: () => ctx.changed()});
        const vS = run.slider({label: "Dəyişən xərc (bir fincan)", min: M.LIM.v[0], max: M.LIM.v[1], step: M.LIM.v[2], value: st.o.v, unit: "₼", digits: 2, onInput: v => setParam("v", v, true), onChange: () => ctx.changed()});
        const fS = run.slider({label: "Sabit xərc (ayda)", min: M.LIM.F[0], max: M.LIM.F[1], step: M.LIM.F[2], value: st.o.F, unit: "₼", digits: 0, onInput: v => setParam("F", v, true), onChange: () => ctx.changed()});
        const rr = run.row(), goB = rr.button({label: "Ayı başlat", kind: "primary", onClick: start}); rr.button({label: "Standart xərclər", onClick: () => { st.o = M.clean({...st.o, v: M.STD.v, F: M.STD.F, mix: false, machine: false}); sync(); ctx.changed(); }});
        const what = ctx.side.section("Variantlar");
        const qS = what.slider({label: "Həcm xətti", min: 0, max: M.QMAX, step: 50, value: st.q, unit: "ədəd", digits: 0, onInput: v => { st.q = v; sync(); }, onChange: () => ctx.changed()});
        const tS = what.slider({label: "Hədəf mənfəət", min: M.LIM.target[0], max: M.LIM.target[1], step: M.LIM.target[2], value: st.target, unit: "₼", digits: 0, onInput: v => { st.target = v; sync(); }, onChange: () => ctx.changed()});
        const mixT = what.toggle({label: "İki məhsul: qəhvə və şirniyyat", value: st.o.mix, onChange: v => setParam("mix", v)});
        const shS = what.slider({label: "Qəhvənin satışdakı payı", min: M.LIM.share[0] * 100, max: M.LIM.share[1] * 100, step: 5, value: st.o.share * 100, unit: "%", digits: 0, onInput: v => setParam("share", v / 100, true), onChange: () => ctx.changed()});
        const macT = what.toggle({label: `Qəhvə maşını: sabit +${V.int(M.MACHINE.F)} ₼, fincana −${fmt(M.MACHINE.v, 2)} ₼`, value: st.o.machine, onChange: v => setParam("machine", v)});
        what.button({label: "Həcmi qeyd et", onClick: mark});
        const calc = ctx.side.section("Hesablamalar"), inp = (label, kind, placeholder) => calc.input({label, placeholder, submitLabel: "Yoxla", maxLength: 12, onSubmit: v => answer(kind, v)});
        const inputs = {bep: inp("Zərərsizlik nöqtəsi, ədəd", "bep", "məsələn 2500"), mos: inp("Təhlükəsizlik marjası, %", "mos", "məsələn 18"), target: inp("Hədəf üçün gəlir, ₼", "target", "məsələn 14000"), mix: inp("Zərərsizlikdə qəhvə, fincan", "mix", "məsələn 1800")};
        ctx.side.section("Necə işləyir").note(`Hər fincan qiymətindən dəyişən xərci (qəhvə, süd, stəkan) çıxandan sonra qalan töhfə marjası ilə sabit xərci (icarə, maaş) örtür. Zərərsizlik nöqtəsi = sabit xərc ÷ töhfə marjası. Hədəf mənfəət üçün ədəd = (sabit xərc + hədəf) ÷ marja; gəlirlə = (sabit xərc + hədəf) ÷ marja əmsalı. Təhlükəsizlik marjası = (satış − zərərsizlik) ÷ satış. Şirniyyat ${fmt(M.PASTRY.p, 2)} ₼-a satılır, dəyişən xərci ${fmt(M.PASTRY.v, 2)} ₼-dır; iki məhsulda marja satış payı ilə ölçülmüş ortadır. Gündəlik tələb orta hesabla 260 − 40 × qiymət fincandır, həftəsonu çox olur. Rəqəmlər şərtidir.`);
        const c1 = ctx.bottom.chart({title: "Günlük satış, ədəd", x: {label: "gün", min: 0, max: M.DAYS + 1}, y: {label: "ədəd", min: 0}, series: [{id: "d", color: "#b5651d", type: "bar"}]});
        const c2 = ctx.bottom.chart({title: "Ay ərzində yığılan nəticə, ₼", x: {label: "gün", min: 0, max: M.DAYS}, y: {label: "₼"}, series: [{id: "p", color: "#2f9e6b"}]}); c2.guides([{y: 0, color: "#d4573e"}]);
        const table = ctx.bottom.table({columns: ["Ay", "Qiymət, ₼", "Dəyişən xərc, ₼", "Sabit xərc, ₼", "Satış, ədəd", "Nəticə, ₼", "Xərc örtülən gün"], empty: "Hələ ay bağlanmayıb."}); table.load(st.rows);
        function sync() {
            const o = st.o, c = M.cvp(o), e = M.expected(o), one = M.cvp({...o, mix: false}), pr = M.profitAt(o, st.q), done = result && !anim.on;
            read.set("cm", o.mix ? `qəhvə ${fmt(one.cm, 2)} ₼ · şirniyyat ${fmt(M.PASTRY.p - M.PASTRY.v, 2)} ₼` : `${fmt(c.cm, 2)} ₼ · qiymətin ${fmt(c.ratio * 100, 0)} %-i`);
            read.set("bep", (o.mix ? st.ok.mix : st.ok.bep) ? (Number.isFinite(c.bepUnits) ? `${V.int(c.bepUnits)} ədəd` : "yoxdur") : "?");
            read.set("exp", `${V.int(e.q)} ədəd`); read.set("atq", `${pr >= 0 ? "+" : "−"}${money(Math.abs(pr))}`);
            read.set("mos", done && result.profit > 0 ? (st.ok.mos ? `${fmt(result.safety * 100, 1)} %` : "?") : "—"); read.set("month", done ? `${V.int(result.q)} ədəd · ${V.int(result.profit).replace("-", "−")} ₼` : "—");
            read.set("tq", o.mix ? "—" : st.ok.target ? `${V.int(M.targetUnits(o, st.target))} ədəd · ${money(M.targetRevenue(o, st.target))}` : "?");
            pS.set(o.p); vS.set(o.v); fS.set(o.F); qS.set(st.q); tS.set(st.target); mixT.set(o.mix); macT.set(o.machine); shS.set(o.share * 100); shS.disable(!o.mix); tS.disable(o.mix); goB.setLabel(anim.on ? "Ayın sonuna keç" : "Ayı başlat");
            c1.set("d", result ? result.days.map((n, i) => [i + 1, n]) : []); c2.set("p", result ? [[0, -M.cvp(st.last.o).F], ...result.cum.map((v, i) => [i + 1, v])] : []);
        }
        sync();
        if (!ctx.saved) ctx.hint("Qiyməti və xərcləri dəyişin, mavi həcm xəttini qrafikdə çəkin. «Ayı başlat» 30 günü oynadır.");
        return {
            save: () => ({o: {...st.o}, q: st.q, target: st.target, runs: st.runs, last: st.last, rows: st.rows, ok: {...st.ok}}),
            reset() { Object.assign(st, defaults()); result = null; Object.assign(anim, {on: false, day: 0}); walkers.length = 0; parts.clear(); table.clear(); for (const b of Object.values(inputs)) { b.set(""); b.message(""); } sync(); },
            destroy() { parts.clear(); },
        };
    },
};
