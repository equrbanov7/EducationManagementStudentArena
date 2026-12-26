// Biznes · Marketinq hunisi. Onlayn mağazanın reklam büdcəsini dörd kanal arasında bölün (sikkə sütunlarını çəkin), huninin pillələrini,
// CAC, ROAS və LTV : CAC göstəricilərini izləyin. Sağda A/B sınağı: lazımi seçmə yığılmamış «qalib» elan etmək tələdir.
import * as M from "./biz_funnel_model.js";
import {STACK, TIER, budgetAt, createScene, stackAt} from "./biz_funnel_scene.js";

const int = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : d);
const abState = () => ({k: 0, day: 0, wrong: false, verdict: null});
const defaults = () => ({alloc: {...M.START}, fix: "none", pick: "ad", cacOk: false, sc: "button", choice: "none", ab: {button: abState(), title: abState()}, rows: []});

export default {
    id: "biz_funnel",
    title: "Marketinq hunisi",
    goal: "Reklam büdcəsini kanallar arasında ağılla bölün, hunidə müştərinin harada itdiyini tapın, bir müştərinin neçəyə başa gəldiyini hesablayın və A/B sınağının nəticəsinə nə vaxt inanmaq olduğunu öyrənin.",
    width: 1200, height: 720,
    tasks: [
        {id: "cac-hesabla", text: "Bir yeni müştərinin qiymətini (CAC) hesablayıb daxil edin: reklam xərci ÷ alış sayı (±0,5 ₼)"},
        {id: "bolgu", text: "10 000 ₼-ı elə bölün ki, alış sayı mümkün olanın ən azı 97 %-i olsun, sonra «Bölgünü yoxla» basın (hər kanalda son 100 ₼ eyni fayda verməlidir)"},
        {id: "ltv-cac", text: "Sağlam böyümə: büdcəni və bölgünü elə seçin ki, LTV : CAC ən azı 3 olsun, yeni müştəri sayı isə göstərilən həddən az olmasın"},
        {id: "sizinti", text: "Yalnız bir təkmilləşdirməyə vaxt var: indiki bölgüdə ən çox əlavə alış gətirəni seçib «Tətbiq et» basın (faiz bəndi faiz deyil)"},
        {id: "ab-ehemiyyet", text: "Sınaq 1: lazımi seçməni yığın və düzgün qərarı elan edin — yeni variant doğrudan da yaxşıdırmı?"},
        {id: "ab-tele", text: "Sınaq 2: erkən görünən fərqə aldanmadan lazımi seçməni yığın və düzgün qərarı elan edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults(); if (saved) load(saved);
        const runs = {}, plans = {}, flow = [], parts = fx.createParticles({z: 40}); stage.add(parts);
        let hot = -1, emit = 0;
        function load(s) {
            st.alloc = M.cleanAlloc(s.alloc); st.fix = M.cleanFix(s.fix); st.pick = M.cleanFix(s.pick) === "none" ? "ad" : s.pick; st.cacOk = s.cacOk === true; st.sc = s.sc === "title" ? "title" : "button"; st.choice = ["A", "B", "none"].includes(s.choice) ? s.choice : "none";
            for (const key of ["button", "title"]) { const a = s.ab?.[key]; if (a && typeof a === "object") st.ab[key] = {k: int(a.k, 0, 11, 0), day: int(a.day, 0, M.AB.maxDays, 0), wrong: a.wrong === true, verdict: a.verdict && ["win", "bad"].includes(a.verdict.kind) && typeof a.verdict.text === "string" ? {kind: a.verdict.kind, text: a.verdict.text.slice(0, 300)} : null}; }
            st.rows = (Array.isArray(s.rows) ? s.rows : []).filter(Array.isArray).slice(-30).map(r => r.slice(0, 7).map(String));
        }
        const run = key => { const a = st.ab[key], id = `${key}:${a.k}`; return (runs[id] ??= M.abRun(key, M.abSeed(key, a.k))); };
        const plan = () => (plans[st.fix] ??= M.ratioPlan(st.fix));
        const row = () => { const a = st.ab[st.sc]; return a.day ? run(st.sc)[a.day - 1] : null; };
        const money = v => `${V.int(v)} ₼`;

        // ── büdcə və huni ─────────────────────────────────────────
        function setBudget(id, v, soft) { const b = M.cleanAlloc({...st.alloc, [id]: v})[id]; if (b === st.alloc[id]) return; st.alloc[id] = b; sync(); if (!soft) settle(); }
        function settle() { if (M.ratioDone(st.alloc, st.fix)) { ctx.complete?.("ltv-cac"); } ctx.changed(); }
        function checkSplit() {
            const total = M.spend(st.alloc), share = M.shareOfBest(st.alloc, st.fix), f = M.funnel(st.alloc, st.fix);
            st.rows.push([money(total), M.IDS.map(id => V.int(st.alloc[id])).join(" / "), V.int(f.orders), st.cacOk ? fmt(f.cac, 1) : "?", st.cacOk ? fmt(f.ratio, 2) : "?", `${fmt(share * 100, 1)} %`]); if (st.rows.length > 30) st.rows.shift(); table.load(st.rows);
            if (total !== M.BUDGET) { ctx.toast(`Büdcə tam ${money(M.BUDGET)} olmalıdır, indi ${money(total)}. Bu məbləğdə bölgünüz ən yaxşının ${fmt(share * 100, 1)} %-ni verir.`, {kind: "warn"}); }
            else if (M.splitDone(st.alloc, st.fix)) { ctx.complete?.("bolgu"); ctx.sound?.play("ding"); parts.emit({x: TIER.cx, y: 560, count: 36, kind: "spark", color: "#f2c14e", speed: 240, life: 0.9, spread: 6.28, size: 4}); ctx.toast(`Əla: mümkün olanın ${fmt(share * 100, 1)} %-i. Son manatların faydası kanallarda demək olar bərabərdir.`, {kind: "ok"}); }
            else { ctx.sound?.play("error", {volume: 0.4}); const m = M.CHANNELS.map(c => [c, M.marginal(c, st.alloc[c.id], st.fix)]).sort((a, b) => b[1] - a[1]); ctx.toast(`Mümkün olanın ${fmt(share * 100, 1)} %-i. «${m[0][0].name}» kanalında son 100 ₼ daha çox alış gətirir, «${m[m.length - 1][0].name}» kanalında isə ən az.`, {kind: "warn", duration: 5600}); }
            ctx.changed();
        }
        function answerCac(text) {
            const v = M.parseNum(text), f = M.funnel(st.alloc, st.fix);
            if (!Number.isFinite(v)) return cacI.message("Yalnız rəqəm yazın, məsələn 27,5.", "error");
            if (!(f.orders > 0)) return cacI.message("Büdcə sıfırdır: müştəri yoxdur.", "error");
            if (!M.cacClose(v, st.alloc, st.fix)) { ctx.sound?.play("error", {volume: 0.5}); return cacI.message(Math.abs(v - f.orders / f.cost) < 0.01 || Math.abs(v - f.revenue / f.cost) < 0.05 ? "Kəsr tərsinədir və ya gəliri götürmüsünüz: xərci alış sayına bölün." : "Uyğun gəlmir. Ümumi xərci (dörd kanalın cəmi) alış sayına bölün.", "error"); }
            st.cacOk = true; ctx.complete?.("cac-hesabla"); ctx.sound?.play("ding"); cacI.message("Düzdür. CAC, ROAS və LTV : CAC lövhəcikləri açıldı.", "ok"); sync(); ctx.changed();
        }
        function applyFix() {
            const gains = M.fixGains(st.alloc), best = M.bestFix(st.alloc); st.fix = st.pick; sync();
            if (st.pick === best) { ctx.complete?.("sizinti"); ctx.sound?.play("ding"); ctx.toast(`Düzdür: +${fmt(gains[best], 0)} alış. Kiçik faizli pillədə bir neçə bənd böyük nisbi artım deməkdir.`, {kind: "ok", duration: 5600}); }
            else { ctx.sound?.play("error", {volume: 0.4}); ctx.toast(`Bu təkmilləşdirmə +${fmt(gains[st.pick], 0)} alış verdi, amma daha güclüsü var. Hər pillənin indiki faizinə nisbətən artımı müqayisə edin.`, {kind: "warn", duration: 5600}); }
            ctx.changed();
        }

        // ── A/B sınağı ────────────────────────────────────────────
        function advance(n) {
            const a = st.ab[st.sc]; if (a.day >= M.AB.maxDays) { ctx.toast("Sınaq 30 gündən artıq davam etmir. Qərar verin və ya yenidən başladın.", {}); return; }
            a.day = Math.min(M.AB.maxDays, a.day + n); a.verdict = null; ctx.sound?.play("tick"); ctx.hint(""); sync(); ctx.changed();
        }
        function declare() {
            const a = st.ab[st.sc], r = row(), res = M.judge(st.sc, r, st.choice), task = st.sc === "button" ? "ab-ehemiyyet" : "ab-tele";
            if (!r) { ctx.toast("Sınaq hələ başlamayıb: əvvəlcə bir neçə gün keçirin.", {}); return; }
            const say = (kind, text) => { a.verdict = {kind, text}; if (kind === "bad") { a.wrong = true; ctx.sound?.play("error", {volume: 0.5}); } };
            if (res === "wait") { ctx.toast(`Hələ nəticə çıxarmaq tezdir: hər variantda ${V.int(M.AB.need)} ziyarətçi lazımdır.`, {}); return; }
            if (res === "trap") say("bad", `Tələ! p = ${fmt(r.p, 3)} göründü, amma hər variantda hələ cəmi ${V.int(r.n)} ziyarətçi var. Hər gün baxıb ilk «əhəmiyyətli» anda dayansanız, təsadüfi fərqi qalib elan edəcəksiniz.`);
            else if (res === "early") say("bad", "Tezdir: seçmə azdır və fərq əhəmiyyətli deyil. Planlaşdırılan seçməni yığın.");
            else if (res === "wrong") say("bad", r.p < M.AB.alpha ? `Uyğun deyil: p = ${fmt(r.p, 3)} < 0,05, yəni fərq təsadüflə izah olunmur. Hansı variantın konversiyası yüksəkdir?` : `Uyğun deyil: p = ${fmt(r.p, 3)} ≥ 0,05. Belə fərq təsadüfən də yarana bilər — qalib elan etmək olmaz.`);
            else {
                a.verdict = {kind: "win", text: st.choice === "none" ? `Düzdür: ${V.int(r.n)} ziyarətçidən sonra p = ${fmt(r.p, 3)}. Fərq sübut olunmayıb; erkən günlərdəki «qalib» təsadüf idi.` : `Düzdür: ${st.choice} variantı qalibdir (p = ${r.p < 0.001 ? "< 0,001" : fmt(r.p, 3)}, artım ${fmt(Math.abs(r.lift) * 100, 0)} %).`};
                if (!a.wrong) { ctx.complete?.(task); ctx.sound?.play("ding"); parts.emit({x: 948, y: 620, count: 36, kind: "spark", color: "#3fae7a", speed: 240, life: 0.9, spread: 6.28, size: 4}); }
                else { a.verdict.text += " Tapşırıq üçün sınağı yenidən başladıb səhvsiz keçin."; }
            }
            sync(); ctx.changed();
        }
        function restart() { const a = st.ab[st.sc]; st.ab[st.sc] = {...abState(), k: (a.k + 1) % 12}; ctx.toast("Sınaq yenidən başladı: ziyarətçilər başqadır, variantlar eynidir.", {}); sync(); ctx.changed(); }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", dt => {
            emit += dt * 26; const total = Math.max(1, M.spend(st.alloc));
            while (emit > 1 && flow.length < 160) { emit--; let pickAt = Math.random() * total, i = 0; while (i < 3 && pickAt > st.alloc[M.IDS[i]]) pickAt -= st.alloc[M.IDS[i++]]; if (st.alloc[M.IDS[i]] > 0) flow.push({x: STACK.xs[i], y: STACK.base + 80, tx: TIER.cx + (Math.random() - 0.5) * 100, col: M.CHANNELS[i].color, a: 1, stop: [0.45, 0.75, 0.9, 1][Math.floor(Math.random() * 4)]}); }
            const bottom = TIER.y + 4 * (TIER.h + TIER.gap);
            for (let i = flow.length - 1; i >= 0; i--) { const d = flow[i]; d.y += dt * 150; d.x += (d.tx - d.x) * Math.min(1, dt * 2.5); const u = (d.y - TIER.y) / (bottom - TIER.y); if (u > d.stop) d.a -= dt * 4; if (d.a <= 0 || d.y > bottom) flow.splice(i, 1); }
        });
        stage.on("background", g => {
            const f = M.funnel(st.alloc, st.fix), marg = Object.fromEntries(M.CHANNELS.map(c => [c.id, M.marginal(c, st.alloc[c.id], st.fix)])), a = st.ab[st.sc], q = v => (st.cacOk ? v : "?");
            V.backdrop(g, stage.W, stage.H); V.stacks(g, {alloc: st.alloc, marg, hot}, stage.time); V.tiers(g, f); V.dots(g, flow);
            V.kpis(g, [{label: "Xərc", value: V.int(f.cost), note: "₼"}, {label: "Yeni müştəri", value: V.int(f.orders), note: `hədd: ${plan().need}`, tone: f.orders >= plan().need ? "ok" : ""}, {label: "CAC", value: q(fmt(f.cac, 1)), note: "₼ / müştəri"},
                {label: "ROAS", value: q(fmt(f.roas, 2)), note: "gəlir ÷ xərc"}, {label: "LTV : CAC", value: q(fmt(f.ratio, 2)), note: `LTV ${M.LTV} ₼`, tone: st.cacOk ? V.ratioTone(f.ratio) : ""}]);
            V.ab(g, {name: M.SCENARIOS[st.sc].name, row: row(), day: a.day, verdict: a.verdict}, stage.time);
        });
        stage.add({z: 5, cursor: "ns-resize", hit: p => stackAt(p) >= 0, onPointerDown(p) {
            const i = stackAt(p), id = M.IDS[i], set = q => setBudget(id, budgetAt(q.y), true); hot = i; set(p); ctx.hint("");
            return {move: set, up() { hot = -1; ctx.sound?.play("clink", {volume: 0.4}); settle(); }};
        }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "cost", label: "Reklam xərci", color: "#f2c14e"}, {id: "orders", label: "Alış (yeni müştəri)", color: "#3fae7a"}, {id: "cac", label: "CAC", color: "#e0654a"}, {id: "roas", label: "ROAS", color: "#3b82c4"},
            {id: "ratio", label: "LTV : CAC", color: "#8b5fbf"}, {id: "need", label: "Müştəri həddi (3-cü tapşırıq)", color: "#3fae7a"}, {id: "ab", label: "A/B: konversiya A və B", color: "#e58a2b", wide: true}, {id: "p", label: "A/B: p-dəyəri və seçmə", color: "#182233", wide: true},
        ]);
        const bud = ctx.side.section("Büdcə");
        const sliders = Object.fromEntries(M.CHANNELS.map(c => [c.id, bud.slider({label: c.name, min: 0, max: M.BMAX, step: M.STEP, value: st.alloc[c.id], unit: "₼", digits: 0, onInput: v => setBudget(c.id, v, true), onChange: settle})]));
        bud.button({label: "Bölgünü yoxla", kind: "primary", onClick: checkSplit});
        const cacI = bud.input({label: "Bir müştərinin qiyməti (CAC), ₼", placeholder: "məsələn 27,5", submitLabel: "Yoxla", maxLength: 10, onSubmit: answerCac});
        const fixC = bud.chips({label: "Təkmilləşdirmə (yalnız biri)", value: st.pick, options: ["ad", "page", "pay"].map(k => ({value: k, label: M.FIXES[k].name})), onChange: v => { st.pick = v; ctx.changed(); }});
        const fr = bud.row(); fr.button({label: "Tətbiq et", onClick: applyFix}); fr.button({label: "Ləğv et", onClick: () => { st.fix = "none"; sync(); ctx.changed(); }});
        const lab = ctx.side.section("A/B sınağı");
        const scC = lab.chips({label: "Sınaq", value: st.sc, options: [{value: "button", label: "1: yeni düymə"}, {value: "title", label: "2: yeni başlıq"}], onChange: v => { st.sc = v; sync(); ctx.changed(); }});
        const dr = lab.row(); dr.button({label: "Gün keçir", kind: "primary", onClick: () => advance(1)}); dr.button({label: "4 gün", onClick: () => advance(4)});
        const chC = lab.chips({label: "Qərar", value: st.choice, options: [{value: "A", label: "A qalibdir"}, {value: "B", label: "B qalibdir"}, {value: "none", label: "Fərq sübut olunmayıb"}], onChange: v => { st.choice = v; ctx.changed(); }});
        const er = lab.row(); er.button({label: "Qərarı elan et", onClick: declare}); er.button({label: "Yenidən başlat", onClick: restart});
        ctx.side.section("Necə işləyir").note(`Hər kanalın əhatəsi doyur: ilk manatlar çox baxış gətirir, sonrakılar az. Ona görə büdcə o vaxt ən yaxşı bölünür ki, bütün kanallarda son 100 ₼ eyni sayda alış gətirsin. CAC = xərc ÷ yeni müştəri; ROAS = gəlir ÷ xərc; orta çek ${M.AOV} ₼, marja ${fmt(M.MARGIN * 100, 0)} %, müştəri ömür boyu orta hesabla ${M.REPEAT} sifariş verir, yəni LTV = ${M.LTV} ₼. LTV : CAC ≥ 3 sağlam hədd sayılır. A/B sınağında lazımi seçmə əvvəlcədən hesablanır: n ≈ 16 · p(1 − p) / δ² (5 %-lik konversiyada 1 bəndlik fərq üçün hər variantda təxminən ${V.int(M.AB.need)} ziyarətçi). p < 0,05 yalnız bu seçmə yığılandan sonra qərar üçün əsasdır. Mağaza və rəqəmlər şərtidir.`);
        const curve = ctx.bottom.chart({title: "Azalan gəlir: kanalın büdcəsi → alış", x: {label: "büdcə, ₼", min: 0, max: M.BMAX}, y: {label: "alış", min: 0}, series: [...M.CHANNELS.map(c => ({id: c.id, color: c.color})), ...M.CHANNELS.map(c => ({id: c.id + "_now", color: c.color, type: "dots"}))]});
        ctx.bottom.legend(M.CHANNELS.map(c => ({label: c.name, color: c.color})));
        const pch = ctx.bottom.chart({title: "A/B: p-dəyəri gün-gün (xətt — 0,05)", x: {label: "gün", min: 0, max: M.AB.maxDays}, y: {label: "p", min: 0, max: 1}, series: [{id: "p", color: "#e58a2b"}]}); pch.guides([{y: M.AB.alpha, color: "#182233"}, {x: M.NEED_DAYS, color: "#3fae7a"}]);
        const table = ctx.bottom.table({columns: ["Büdcə", "Axtarış / Sosial / Bloqer / E-poçt, ₼", "Alış", "CAC, ₼", "LTV : CAC", "Ən yaxşıya nisbət"], empty: "«Bölgünü yoxla» hər cəhdi bura yazır."}); table.load(st.rows);
        function sync() {
            const f = M.funnel(st.alloc, st.fix), a = st.ab[st.sc], r = row(), q = v => (st.cacOk ? v : "?");
            read.set("cost", money(f.cost)); read.set("orders", V.int(f.orders)); read.set("cac", q(`${fmt(f.cac, 1)} ₼`)); read.set("roas", q(fmt(f.roas, 2))); read.set("ratio", q(fmt(f.ratio, 2))); read.set("need", `≥ ${plan().need}`);
            read.set("ab", r ? `A ${fmt(r.pA * 100, 2)} % · B ${fmt(r.pB * 100, 2)} %` : "—"); read.set("p", r ? `p = ${r.p < 0.001 ? "< 0,001" : fmt(r.p, 3)} · ${V.int(r.n)} / ${V.int(M.AB.need)}` : `gün ${a.day}`);
            for (const c of M.CHANNELS) { sliders[c.id].set(st.alloc[c.id]); curve.set(c.id + "_now", [[st.alloc[c.id], f.per[c.id].orders]]); curve.set(c.id, Array.from({length: 41}, (_, i) => [i * 250, M.channel(c, i * 250, st.fix).orders])); }
            fixC.set(st.pick); scC.set(st.sc); chC.set(st.choice); pch.set("p", a.day ? run(st.sc).slice(0, a.day).map(x => [x.day, x.p]) : []);
        }
        sync();
        if (!ctx.saved) ctx.hint("Sikkə sütunlarını yuxarı-aşağı çəkin: büdcə kanallar arasında bölünür, huni dərhal dəyişir.");
        return {
            save: () => ({alloc: {...st.alloc}, fix: st.fix, pick: st.pick, cacOk: st.cacOk, sc: st.sc, choice: st.choice, ab: JSON.parse(JSON.stringify(st.ab)), rows: st.rows}),
            reset() { Object.assign(st, defaults()); flow.length = 0; parts.clear(); table.clear(); cacI.set(""); cacI.message(""); sync(); },
            destroy() { parts.clear(); flow.length = 0; },
        };
    },
};
