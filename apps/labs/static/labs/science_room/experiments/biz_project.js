// Biznes · Layihə qrafiki. Yeni filialın açılışı: 9 iş və onların asılılıqları. Gantt zolaqlarını sürükləyin, kritik yolu tapın,
// ehtiyat vaxtdan və işçi həddindən istifadə edin, layihəni ən ucuz yolla qısaldın. Şəbəkədə düyünə toxunmaq onu ulduzla işarələyir.
import * as M from "./biz_project_model.js";
import {GANTT, barAt, createScene, nodeAt, xDay} from "./biz_project_scene.js";

const defaults = () => { const durs = M.normalDurs(); return {durs, starts: M.serial(durs), marks: [], sel: "A", limit: false, unlocked: false, crit: false, delayOk: false}; };

export default {
    id: "biz_project",
    title: "Layihə qrafiki",
    goal: "Filialın açılış layihəsini planlaşdırın: işləri asılılıqlara görə düzün, kritik yolu və ehtiyat vaxtı tapın, işçi çatışmazlığını həll edin və layihəni ən az əlavə xərclə qısaldın.",
    width: 1200, height: 720,
    tasks: [
        {id: "erken-plan", text: "Zolaqları sürükləyib bütün işləri ən erkən mümkün vaxta qoyun: heç bir asılılıq pozulmasın, layihə ən qısa müddətdə bitsin"},
        {id: "kritik-yol", text: "Şəbəkədə kritik yoldakı işlərin hamısını (yalnız onları) ulduzla işarələyib «Kritik yolu yoxla» basın"},
        {id: "gec-baslangic", text: "Reklam kampaniyasını (H) layihəni gecikdirmədən mümkün olan ən gec günə çəkin — bütün ehtiyat vaxtını istifadə edin"},
        {id: "resurs-heddi", text: `Komandada ${M.CREW_LIMIT} işçi var: qrafiki elə düzün ki, heç bir gün ${M.CREW_LIMIT}-dan çox işçi lazım olmasın və layihə ən çox ${M.LIMIT_GOAL} günə bitsin`},
        {id: "qisalt", text: `Layihəni ${M.CRASH_GOAL} günə qısaldın, əlavə xərc ${String(M.CRASH_BUDGET).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ₼-ı keçməsin (yalnız kritik işləri qısaltmaq fayda verir)`},
        {id: "gecikme", text: `Proqnoz: avadanlığın gətirilməsi (D) ${M.DELAY.days} gün gecikir. Layihə indiki müddətlərlə neçə gün çəkəcək? Cavabı daxil edin`},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults(); if (saved) load(saved);
        const pos = {...st.starts}, parts = fx.createParticles({z: 40}); stage.add(parts);
        let dragging = null;
        function load(s) {
            st.durs = M.cleanDurs(s.durs); st.starts = M.cleanStarts(s.starts, st.durs); st.marks = (Array.isArray(s.marks) ? s.marks : []).filter(id => M.IDS.includes(id)).filter((id, i, a) => a.indexOf(id) === i);
            st.sel = M.IDS.includes(s.sel) ? s.sel : "A"; st.limit = s.limit === true; st.unlocked = s.unlocked === true; st.crit = s.crit === true; st.delayOk = s.delayOk === true;
        }
        const cost = () => M.crashCost(st.durs), days = n => `${n} gün`;

        /** Hər dəyişiklikdən sonra: hansı tapşırıqların şərti ödənib? */
        function evaluate(quiet) {
            const {starts, durs} = st, won = [];
            if (M.earliestDone(starts, durs)) { if (!st.unlocked) won.push("Ən erkən qrafik qurulub. «Ən erkənə sıx» düyməsi açıldı."); st.unlocked = true; ctx.complete?.("erken-plan"); }
            if (M.latestDone(starts, durs)) ctx.complete?.("gec-baslangic");
            if (M.levelDone(starts, durs)) { ctx.complete?.("resurs-heddi"); if (!st.limit) st.limit = true; }
            if (M.crashDone(starts, durs)) ctx.complete?.("qisalt");
            if (won.length && !quiet) { ctx.sound?.play("ding"); ctx.toast(won[0], {kind: "ok"}); celebrate(); }
        }
        function celebrate() { parts.emit({x: 600, y: 250, count: 40, kind: "spark", color: "#f2c14e", speed: 260, life: 1, spread: 6.28, gravity: 200, size: 4}); }
        function move(id, day, soft) {
            const d = Math.max(0, Math.min(M.HORIZON - st.durs[id], Math.round(day))); if (d === st.starts[id]) return false;
            st.starts[id] = d; if (!soft) { evaluate(); ctx.changed(); } sync(); return true;
        }
        function select(id) { if (st.sel !== id) { st.sel = id; ctx.sound?.play("click"); sync(); } }
        function crash(step) {
            const t = M.BY_ID[st.sel], d = st.durs[t.id] - step;
            if (t.min === t.dur) { ctx.toast(`«${t.name}» qısaldıla bilmir.`, {}); return; }
            if (d < t.min) { ctx.toast(`«${t.name}» ən azı ${days(t.min)} çəkir: daha qısaltmaq olmur.`, {kind: "warn"}); return; }
            if (d > t.dur) { ctx.toast("İş artıq normal müddətindədir.", {}); return; }
            st.durs[t.id] = d; st.starts[t.id] = Math.min(st.starts[t.id], M.HORIZON - d); ctx.sound?.play(step > 0 ? "pop" : "tick");
            if (step > 0 && M.cpm(st.durs).length === M.cpm({...st.durs, [t.id]: d + 1}).length) ctx.toast(`${t.crash} ₼ xərcləndi, amma layihə qısalmadı: «${t.name}» kritik yolda deyil və ya başqa yol da kritikdir.`, {kind: "warn", duration: 5200});
            evaluate(); sync(); ctx.changed();
        }
        function pack() {
            if (!st.unlocked) { ctx.toast("Əvvəlcə ən erkən qrafiki özünüz qurun — düymə ondan sonra açılır.", {}); return; }
            st.starts = {...M.cpm(st.durs).es}; ctx.sound?.play("whoosh", {volume: 0.4}); evaluate(); sync(); ctx.changed();
        }
        function toggleMark(id) { const i = st.marks.indexOf(id); if (i >= 0) st.marks.splice(i, 1); else st.marks.push(id); ctx.sound?.play("tick"); ctx.hint(""); sync(); ctx.changed(); }
        function checkCritical() {
            const c = M.cpm(st.durs).critical, hit = st.marks.filter(id => c.includes(id)).length;
            if (M.criticalDone(st.marks, st.durs)) { st.crit = true; ctx.complete?.("kritik-yol"); ctx.sound?.play("ding"); celebrate(); ctx.toast("Düzdür. Kritik yol qırmızı ilə göstərilir, yaşıl zolaqlar isə ehtiyat vaxtdır.", {kind: "ok", duration: 5200}); }
            else { ctx.sound?.play("error", {volume: 0.5}); ctx.toast(st.marks.length ? `İşarələnmiş iş: ${st.marks.length}, onlardan kritik yolda olan: ${hit}. Kritik yolda cəmi ${c.length} iş var — ən uzun zənciri axtarın.` : "Şəbəkədə düyünlərə toxunub kritik işləri ulduzla işarələyin.", {kind: "warn", duration: 5200}); }
            sync(); ctx.changed();
        }
        function answer(text) {
            const v = Number(String(text).replace(/\s|gün/g, "").replace(",", ".")), truth = M.delayed(st.durs, M.DELAY.id, M.DELAY.days), c = M.cpm(st.durs);
            if (!Number.isFinite(v) || !String(text).trim()) { delayI.message("Gün sayını rəqəmlə yazın, məsələn 25.", "error"); return; }
            if (v !== truth) { ctx.sound?.play("error", {volume: 0.5}); delayI.message(v === c.length + M.DELAY.days ? "Gecikmənin hamısı layihəyə keçmir: işin ehtiyat vaxtı onun bir hissəsini udur." : v === c.length ? "Ehtiyat vaxt gecikmədən azdır: qalan hissə layihəni uzadır." : "Uyğun gəlmir. D-nin ən erkən bitməsini və F-in başlanğıcını müqayisə edin.", "error"); return; }
            st.delayOk = true; ctx.complete?.("gecikme"); ctx.sound?.play("ding"); delayI.message(`Düzdür: D-nin ehtiyatı ${days(c.slack[M.DELAY.id])}, gecikmənin qalanı layihəni uzadır.`, "ok"); ctx.changed();
        }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", (dt, real) => { const k = Math.min(1, (real || dt) * 12); for (const id of M.IDS) pos[id] = dragging === id ? st.starts[id] : pos[id] + (st.starts[id] - pos[id]) * k; });
        stage.on("background", g => {
            const c = M.cpm(st.durs), bad = new Set(M.violations(st.starts, st.durs).map(v => v.task)), end = M.finish(st.starts, st.durs), prof = M.profile(st.starts, st.durs);
            V.paper(g, stage.W, stage.H); V.network(g, {durs: st.durs, marks: st.marks, sel: st.sel, critical: st.crit ? c.critical : null, es: c.es, t: stage.time});
            V.info(g, [["Qrafik üzrə müddət", days(end), bad.size ? "#a62c17" : "#1c2733"], ["Pozulmuş asılılıq", bad.size ? `${bad.size} iş` : "yoxdur", bad.size ? "#a62c17" : "#3f9b6c"], ["Qısaltma xərci", `${fmt(cost(), 0)} ₼`], ["Ən çox işçi", `${Math.max(...prof)} nəfər`, st.limit && Math.max(...prof) > M.CREW_LIMIT ? "#a62c17" : "#1c2733"]]);
            V.gantt(g, {pos, starts: st.starts, durs: st.durs, sel: st.sel, bad, critical: st.crit ? c.critical : null, cpm: c, end, t: stage.time}); V.crew(g, prof, st.limit);
        });
        stage.add({z: 3, hit: p => !!nodeAt(p), onClick(p) { const id = nodeAt(p); if (id) toggleMark(id); }});
        stage.add({z: 4, cursor: "ew-resize", hit: p => !!barAt(p, st.starts, st.durs), onPointerDown(p) {
            const id = barAt(p, st.starts, st.durs), grab = xDay(p.x) - st.starts[id]; let moved = false; select(id); dragging = id; ctx.hint("");
            return {move(q) { if (move(id, xDay(q.x) - grab, true)) { moved = true; ctx.sound?.play("tick", {volume: 0.25}); } }, up() { dragging = null; if (moved) { ctx.sound?.play("pop", {volume: 0.4}); evaluate(); ctx.changed(); sync(); } }};
        }});
        stage.add({z: 2, hit: p => p.x < GANTT.x0 && p.y >= GANTT.y && p.y < GANTT.y + M.IDS.length * GANTT.row, onClick(p) { select(M.IDS[Math.floor((p.y - GANTT.y) / GANTT.row)]); }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "end", label: "Qrafik üzrə müddət", color: "#3b7fc4"}, {id: "min", label: "Ən qısa mümkün müddət", color: "#d4573e"}, {id: "bad", label: "Pozulmuş asılılıq", color: "#a62c17"},
            {id: "crew", label: "Ən çox işçi", color: "#3b7fc4"}, {id: "cost", label: "Qısaltma xərci", color: "#d9a21b"}, {id: "sel", label: "Seçilmiş iş", color: "#3f9b6c", wide: true},
        ]);
        const plan = ctx.side.section("Qrafik");
        const selC = plan.chips({label: "Seçilmiş iş", value: st.sel, options: M.TASKS.map(t => ({value: t.id, label: `${t.id} · ${t.short}`, title: t.name})), onChange: select});
        const startS = plan.slider({label: "Başlanğıc günü", min: 0, max: M.HORIZON - 1, step: 1, value: st.starts[st.sel], digits: 0, onInput: v => move(st.sel, v, true), onChange: () => { evaluate(); ctx.changed(); sync(); }});
        const cr = plan.row(); cr.button({label: "Qısalt: −1 gün", onClick: () => crash(1)}); cr.button({label: "Uzat: +1 gün", onClick: () => crash(-1)});
        const packB = plan.button({label: "Ən erkənə sıx", onClick: pack});
        const limT = plan.toggle({label: `${M.CREW_LIMIT} işçi həddini göstər`, value: st.limit, onChange: v => { st.limit = v; ctx.changed(); }});
        const crit = ctx.side.section("Kritik yol");
        const cr2 = crit.row(); cr2.button({label: "Kritik yolu yoxla", kind: "primary", onClick: checkCritical}); cr2.button({label: "İşarələri sil", onClick: () => { st.marks = []; sync(); ctx.changed(); }});
        const delayI = crit.input({label: `D ${M.DELAY.days} gün gecikir: layihə neçə gün çəkəcək?`, placeholder: "məsələn 25", submitLabel: "Yoxla", maxLength: 8, onSubmit: answer});
        ctx.side.section("Necə işləyir").note("İş yalnız bütün sələfləri bitəndən sonra başlaya bilər. Ən erkən başlanğıc sələflərin ən gec bitənidir; layihənin müddəti ən uzun zəncirin — kritik yolun uzunluğudur. Kritik işin bir günlük gecikməsi layihəni bir gün uzadır; qalan işlərin ehtiyat vaxtı var və onları bu hədd daxilində sürüşdürmək olar (məsələn, işçi çatmayanda). Qısaltma pulludur və yalnız kritik işdə fayda verir; bir yol qısalanda başqa yol kritik ola bilər. Günlər iş günüdür, rəqəmlər şərtidir.");
        const chart = ctx.bottom.chart({title: "Gün-gün lazım olan işçi sayı", x: {label: "gün", min: 0, max: M.HORIZON}, y: {label: "nəfər", min: 0, max: 12}, series: [{id: "w", color: "#3b7fc4", type: "bar"}]}); chart.guides([{y: M.CREW_LIMIT, color: "#a62c17"}]);
        const table = ctx.bottom.table({columns: ["İş", "Sələflər", "Müddət, gün", "Başlanğıc", "Bitmə", "İşçi", "1 gün qısaltmaq, ₼", "Ən qısa, gün"], max: 12, empty: ""});
        function sync() {
            const c = M.cpm(st.durs), end = M.finish(st.starts, st.durs), bad = M.violations(st.starts, st.durs), prof = M.profile(st.starts, st.durs), t = M.BY_ID[st.sel];
            read.set("end", days(end)); read.set("min", st.unlocked ? days(c.length) : "?"); read.set("bad", bad.length ? bad.map(v => `${v.pred}→${v.task}`).join(", ") : "yoxdur"); read.set("crew", `${Math.max(...prof)} nəfər`); read.set("cost", `${fmt(cost(), 0)} ₼`);
            read.set("sel", `${t.id} · ${t.name}: ${st.starts[t.id]}–${st.starts[t.id] + st.durs[t.id]} gün${st.crit ? `, ehtiyat ${days(c.slack[t.id])}` : ""}`);
            selC.set(st.sel); startS.set(st.starts[st.sel]); packB.disable(!st.unlocked); limT.set(st.limit);
            table.clear(); for (const k of M.TASKS.slice().reverse()) table.add([`${k.id} · ${k.name}`, k.pred.join(", ") || "—", String(st.durs[k.id]), String(st.starts[k.id]), String(st.starts[k.id] + st.durs[k.id]), String(k.crew), k.crash ? String(k.crash) : "—", String(k.min)]);
            chart.set("w", prof.map((n, d) => [d + 0.5, n]));
        }
        sync();
        if (!ctx.saved) ctx.hint("İşlər hələ bir-birinin ardınca düzülüb. Zolaqları sola çəkin: iş sələfi bitən kimi başlaya bilər.");
        return {
            save: () => ({durs: {...st.durs}, starts: {...st.starts}, marks: st.marks.slice(), sel: st.sel, limit: st.limit, unlocked: st.unlocked, crit: st.crit, delayOk: st.delayOk}),
            reset() { Object.assign(st, defaults()); Object.assign(pos, st.starts); parts.clear(); delayI.set(""); delayI.message(""); sync(); },
            destroy() { parts.clear(); },
        };
    },
};
