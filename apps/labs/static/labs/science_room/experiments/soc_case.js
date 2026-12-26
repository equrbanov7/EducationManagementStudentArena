// Sosial iş · Sosial işçinin həftəsi. 7 uydurma iş, həftədə 28 saat və hər xidmətdə 2 yer: ehtiyacı qiymətləndirin, plan qurun,
// düzgün xidmətə yönləndirin, böhrana vaxtında müdaxilə edin, vəziyyəti izləyin və həll olunmuş işi bağlayın. Dörd həftə.
import * as M from "./soc_case_model.js";
import {HOUSES, OFFICE, SERVICES, createScene, houseAt, serviceAt} from "./soc_case_scene.js";

const SHORT = {assess: "qiymətləndirmə", visit: "baş çəkmə", crisis: "böhran müdaxiləsi", close: "bağlanır"};
const defaults = () => ({run: 0, plans: [], draft: [], sel: 0, svc: 0});

export default {
    id: "soc_case",
    title: "Sosial işçinin həftəsi",
    goal: "Yeddi ailə və şəxslə dörd həftə işləyin: ehtiyacları qiymətləndirin, məhdud vaxtı və xidmət yerlərini təcili və vacib işlər arasında bölün, vəziyyəti izləyin.",
    width: 1200, height: 720,
    tasks: [
        {id: "assess", text: "Birinci həftədə yüksək riskli hər iş üçün ehtiyac qiymətləndirməsi aparın"},
        {id: "match", text: `Bir həftədə ən azı ${M.MATCH_GOAL} yönləndirmə edin və hamısı ehtiyaca uyğun xidmətə düşsün (uyğunsuz yönləndirmə olmasın)`},
        {id: "acute", text: "Dörd həftə ərzində məlum olan heç bir kəskin (3-cü dərəcə) ehtiyacı böhran müdaxiləsiz qoymayın"},
        {id: "watch", text: "Dörd həftənin heç birində yüksək riskli işi təmassız (qiymətləndirmə, baş çəkmə və ya müdaxilə olmadan) qoymayın"},
        {id: "close", text: `Ən azı ${M.CLOSE_GOAL} işi bütün ehtiyacları həll olunmuş halda bağlayın`},
        {id: "welfare", text: `Dördüncü həftənin sonunda orta rifahı ən azı ${M.GOAL}-ə çatdırın`},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), st = defaults();
        let S, drag = null, dusk = 0; const walk = {on: false, t: 0, pts: []}, bubbles = [];
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        const seed = () => M.BASE_SEED + st.run;
        (function load(s) {
            if (!s || typeof s !== "object") return;
            st.run = Math.round(fx.clamp(+s.run || 0, 0, 500)); st.plans = (Array.isArray(s.plans) ? s.plans : []).slice(0, M.WEEKS).map(p => (Array.isArray(p) ? p : []));
            st.draft = Array.isArray(s.draft) ? s.draft : []; st.sel = Math.round(fx.clamp(+s.sel || 0, 0, M.NCASE - 1)); st.svc = Math.round(fx.clamp(+s.svc || 0, 0, 4));
        })(ctx.saved);
        function rebuild() { S = M.replay(seed(), st.plans); st.plans = st.plans.slice(0, S.log.length); st.draft = M.cleanPlan(S, st.draft); }
        rebuild();
        const needsText = c => M.DOMAINS.map((q, d) => `${q.name} ${c.known[d] < 0 ? "?" : c.known[d] >= 3 ? "3 (kəskin)" : c.known[d]}`).join(" · ");
        const stepName = a => (a.t === "refer" ? `${S.cases[a.c].name} → ${M.DOMAINS[a.d].service}` : `${S.cases[a.c].name}: ${SHORT[a.t]}`);

        function add(a) {
            const no = M.why(S, st.draft, a);
            if (no) { ctx.sound?.play("error", {volume: 0.45}); ctx.toast(no, {kind: "warn"}); return false; }
            st.draft.push(a); ctx.sound?.play(a.t === "refer" ? "pop" : "click", {volume: 0.5}); ctx.hint(""); sync(); ctx.changed(); return true;
        }
        function pop(text, x, y, bg, delay) { bubbles.push({text, x, y, bg, age: -delay}); }
        function closeWeek() {
            if (M.done(S)) { ctx.toast("Ay bitib. Yenidən cəhd üçün «Yeni ay» və ya «Ayı yenidən başla» basın.", {kind: "warn"}); return; }
            const plan = st.draft.slice(), rep = M.step(S, plan); st.plans.push(plan); st.draft = [];
            const stops = [...new Set(plan.filter(a => a.t !== "refer").map(a => a.c))]; walk.pts = [OFFICE, ...stops.map(i => ({x: HOUSES[i].x, y: HOUSES[i].y + 44})), OFFICE]; walk.t = 0; walk.on = walk.pts.length > 2; ctx.sound?.play("whoosh", {volume: 0.35});
            const at = i => HOUSES[i], order = i => 0.3 + Math.max(0, stops.indexOf(i)) * 0.5;
            for (const [i] of rep.eased) pop("böhran yüngülləşdi", at(i).x, at(i).y - 20, "#b3261e", order(i));
            for (const a of plan) if (a.t === "refer") { const bad = rep.events.some(e => e.kind === "mismatch" && e.c === a.c && e.d === a.d); pop(bad ? `uyğun deyil: ${M.DOMAINS[a.d].name}` : `✓ ${M.DOMAINS[a.d].name}`, SERVICES[a.d].x - 40, SERVICES[a.d].y - 60, bad ? "#b3261e" : "#2e8b57", 0.2 + a.c * 0.15); if (!bad) parts.emit({x: SERVICES[a.d].x, y: SERVICES[a.d].y, count: 8, kind: "spark", speed: 120, spread: 6.28, life: 0.8, size: 4, color: M.DOMAINS[a.d].color}); }
            for (const e of rep.events) if (e.kind === "worse" && e.seen) pop(`ağırlaşdı: ${M.DOMAINS[e.d].name}`, at(e.c).x, at(e.c).y + 6, "#a8672b", order(e.c) + 0.4);
            for (const i of rep.closed) { pop("iş bağlandı", at(i).x, at(i).y - 20, "#2e8b57", 0.3); parts.emit({x: at(i).x, y: at(i).y - 40, kind: "ring", size: 46, life: 0.9, color: "#2e8b57"}); }
            for (const i of rep.neglect) pop("təmassız qaldı", at(i).x, at(i).y - 20, "#b3261e", 0.9);
            ctx.toast(`Həftə ${rep.week}: ${rep.matched} uyğun, ${rep.mismatch} uyğunsuz yönləndirmə; təmassız qalan yüksək riskli iş: ${rep.neglect.length}; orta rifah ${fmt(rep.welfare, 0)}.`, {kind: rep.mismatch || rep.neglect.length ? "warn" : "ok"});
            if (rep.neglect.length || rep.acuteMissed.length) ctx.sound?.play("error", {volume: 0.4});
            judge(); if (M.done(S)) finish(); sync(); fill(); ctx.changed(); ctx.announce(`Həftə ${rep.week} bağlandı, orta rifah ${Math.round(rep.welfare)}`);
        }
        function judge() {
            if (M.taskAssess(S)) ctx.complete?.("assess"); if (M.taskMatch(S)) ctx.complete?.("match"); if (M.taskClose(S)) ctx.complete?.("close");
            if (M.taskAcute(S)) ctx.complete?.("acute"); if (M.taskWatch(S)) ctx.complete?.("watch"); if (M.taskWelfare(S)) ctx.complete?.("welfare");
        }
        function finish() {
            const w = M.meanWelfare(S), t = S.totals; if (w >= M.GOAL) ctx.sound?.play("ding");
            ctx.toast(`Ay bitdi: orta rifah ${fmt(w, 0)} (hədəf ${M.GOAL}), bağlanmış iş ${t.closed}, uyğunsuz yönləndirmə ${t.mismatch}, təmassız qalan yüksək riskli iş ${t.neglect} dəfə.`, {kind: w >= M.GOAL ? "ok" : "", duration: 7000});
        }
        function restart(next) { if (next) st.run++; st.plans = []; st.draft = []; st.sel = 0; walk.on = false; bubbles.length = 0; rebuild(); sync(); fill(); ctx.changed(); ctx.toast(next ? "Yeni ay: işlər eynidir, gizli ehtiyaclar və hadisələr bir az başqadır." : "Ay əvvəldən başladı.", {}); }

        // ── səhnə ─────────────────────────────────────────────────
        const walker = () => { if (!walk.on) return OFFICE; const n = walk.pts.length - 1, u = Math.min(0.9999, walk.t) * n, k = Math.floor(u), a = walk.pts[k], b = walk.pts[k + 1], f = u - k; return {x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f}; };
        stage.on("update", dt => {
            if (walk.on) { walk.t += dt / (0.6 + 0.45 * (walk.pts.length - 2)); if (walk.t >= 1) walk.on = false; }
            dusk += ((walk.on ? Math.sin(Math.min(1, walk.t) * 3.1416) * 0.55 : 0) - dusk) * Math.min(1, dt * 4);
            for (let k = bubbles.length - 1; k >= 0; k--) { bubbles[k].age += dt; if (bubbles[k].age > 2.2) bubbles.splice(k, 1); }
        });
        stage.on("background", g => {
            const t = stage.time, slots = M.slotsOf(st.draft);
            V.ground(g, stage.W, stage.H, t, dusk); V.office(g, t, walk.on);
            for (const a of st.draft) if (a.t === "refer") V.referral(g, a.c, a.d, t, false);
            M.DOMAINS.forEach((_, d) => V.service(g, d, {used: slots[d], t, hot: drag?.moved && serviceAt(drag) === d}));
            S.cases.forEach((c, i) => V.house(g, c, i, {sel: st.sel === i, t, dusk, planned: st.draft.filter(a => a.c === i && a.t !== "refer").map(a => SHORT[a.t])}));
            if (drag?.moved) { g.strokeStyle = "rgba(20,38,58,.75)"; g.lineWidth = 4; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(HOUSES[drag.i].x, HOUSES[drag.i].y - 20); g.lineTo(drag.x, drag.y); g.stroke(); g.setLineDash([]); }
            V.worker(g, walker(), t, walk.on); V.bubbles(g, bubbles.filter(b => b.age >= 0));
            V.hud(g, {week: S.week, weeks: M.WEEKS, hours: M.hoursOf(st.draft), total: M.HOURS, welfare: S.history.at(-1).welfare, goal: M.GOAL}); V.legend(g, stage.H);
        });
        stage.add({z: 10, cursor: "pointer", hit: p => houseAt(p) >= 0 || serviceAt(p) >= 0, onPointerDown(p) {
            const d = serviceAt(p); if (d >= 0) return {up(q) { if (serviceAt(q) === d) { st.svc = d; add({t: "refer", c: st.sel, d}); sync(); } }};
            const i = houseAt(p); st.sel = i; drag = {i, x: p.x, y: p.y, moved: false}; sync();
            return {move(q) { if (!drag.moved && Math.hypot(q.x - p.x, q.y - p.y) < 8) return; drag.moved = true; drag.x = q.x; drag.y = q.y; },
                up(q) { const to = drag.moved ? serviceAt(q) : -1; drag = null; if (to >= 0) { st.svc = to; add({t: "refer", c: i, d: to}); } sync(); ctx.changed(); }};
        }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "week", label: "Həftə", color: "#1f4f7a"}, {id: "hours", label: "Planlaşdırılmış vaxt", color: "#b57a1e"}, {id: "wel", label: "Orta rifah", color: "#2e8b57"}, {id: "high", label: "Yüksək riskli iş", color: "#d1495b"},
            {id: "bad", label: "Uyğunsuz yönləndirmə", color: "#b3261e"}, {id: "closed", label: "Bağlanmış iş", color: "#2e8b57"},
        ]);
        const one = ctx.side.section("Seçilmiş iş");
        const caseC = one.chips({label: "İş", value: String(st.sel), options: S.cases.map(c => ({value: String(c.id), label: c.name})), onChange: v => { st.sel = Number(v); sync(); ctx.changed(); }});
        const info = one.note("");
        const act = c => () => add({t: c, c: st.sel});
        const r1 = one.row(); r1.button({label: `Qiymətləndir · ${M.COST.assess} saat`, onClick: act("assess")}); r1.button({label: `Baş çək · ${M.COST.visit} saat`, onClick: act("visit")});
        const r2 = one.row(); r2.button({label: `Böhran müdaxiləsi · ${M.COST.crisis} saat`, onClick: act("crisis")}); r2.button({label: `İşi bağla · ${M.COST.close} saat`, onClick: act("close")});
        const svcC = one.chips({label: "Xidmət", value: String(st.svc), options: M.DOMAINS.map((q, d) => ({value: String(d), label: q.service})), onChange: v => { st.svc = Number(v); ctx.changed(); }});
        one.button({label: `Yönləndir · ${M.COST.refer} saat`, onClick: () => add({t: "refer", c: st.sel, d: st.svc})});
        const wk = ctx.side.section("Həftənin planı"), planNote = wk.note("");
        const r3 = wk.row(); r3.button({label: "Son addımı geri al", onClick: () => { if (st.draft.pop()) { ctx.sound?.play("tick"); sync(); ctx.changed(); } }}); r3.button({label: "Planı təmizlə", onClick: () => { st.draft = []; sync(); ctx.changed(); }});
        const closeB = wk.button({label: "Həftəni bağla", kind: "primary", onClick: closeWeek});
        const r4 = wk.row(); r4.button({label: "Ayı yenidən başla", onClick: () => restart(false)}); r4.button({label: "Yeni ay", onClick: () => restart(true)});
        ctx.side.section("Necə işləyir").note(`Hər ehtiyac 0–3 dərəcədir (3 — kəskin). Rifah = 100 − 12,5 · ehtiyacların cəmi. Müraciət vərəqində yalnız bir sahə görünür: qalanını ehtiyac qiymətləndirməsi açır. Uyğun xidmətə yönləndirmə həmin ehtiyacı həftədə bir dərəcə azaldır; hər xidmət həftədə ${M.SLOTS} nəfər qəbul edir. Böhran müdaxiləsi kəskin ehtiyacı dərhal 2-yə endirir. Təmas olmayan həftədə vəziyyətin ağırlaşma ehtimalı yüksək riskdə 75 %, təmas olanda 25 %-dir; təmas olmayanda dəyişikliyi görmürsünüz («məlumat köhnədir»). İş yalnız təzə məlumatla və bütün ehtiyaclar həll olunanda bağlanır. Bu, sadələşdirilmiş tədris modelidir, real iş peşə etikası və qanunvericiliklə aparılır: qərarlar ailənin özü ilə birlikdə və onun razılığı ilə verilir. Bütün adlar, vəziyyətlər və rəqəmlər uydurmadır.`);
        const c1 = ctx.bottom.chart({title: `Orta rifah həftələr üzrə (hədəf ${M.GOAL})`, x: {label: "həftə", min: 0, max: M.WEEKS}, y: {label: "rifah", min: 0, max: 100}, series: [{id: "w", color: "#2e8b57", type: "line"}, {id: "p", color: "#2e8b57", type: "dots"}]});
        c1.guides([{y: M.GOAL, color: "#b57a1e"}]);
        const c2 = ctx.bottom.chart({title: "Həftədə işlənən saat", x: {label: "həftə", min: 0, max: M.WEEKS + 1}, y: {label: "saat", min: 0, max: M.HOURS}, series: [{id: "h", color: "#1f4f7a", type: "bar"}]});
        const table = ctx.bottom.table({columns: ["Həftə", "İş", "Nə baş verdi"], max: 60, empty: "Jurnal boşdur: həftənin planını qurub «Həftəni bağla» basın."});
        function fill() {
            table.clear();
            S.log.forEach((rep, k) => {
                const plan = M.cleanPlan(M.replay(seed(), st.plans.slice(0, k)), st.plans[k]), w = String(rep.week);
                for (const a of plan) { const bad = a.t === "refer" && rep.events.some(e => e.kind === "mismatch" && e.c === a.c && e.d === a.d); table.add([w, S.cases[a.c].name, a.t === "refer" ? `${M.DOMAINS[a.d].service}: ${bad ? "uyğun gəlmədi, belə ehtiyac yox idi" : "ehtiyac bir dərəcə azaldı"}` : M.ACTIONS[a.t]]); }
                for (const e of rep.events) if (e.kind === "worse" && e.seen) table.add([w, S.cases[e.c].name, `Vəziyyət ağırlaşdı: ${M.DOMAINS[e.d].name}`]);
                for (const i of rep.neglect) table.add([w, S.cases[i].name, "Yüksək riskli iş həftəni təmassız keçirdi"]);
                for (const [i, d] of rep.acuteMissed) table.add([w, S.cases[i].name, `Kəskin ehtiyac müdaxiləsiz qaldı: ${M.DOMAINS[d].name}`]);
            });
            const pts = S.history.map(h => [h.week, h.welfare]); c1.set("w", pts); c1.set("p", pts); c2.set("h", S.history.slice(1).map(h => [h.week, h.hours]));
        }
        function sync() {
            const c = S.cases[st.sel], t = S.totals, open = S.cases.filter(q => !q.closed);
            read.set("week", M.done(S) ? "ay bitdi" : `${S.week} / ${M.WEEKS}`); read.set("hours", `${M.hoursOf(st.draft)} / ${M.HOURS} saat`); read.set("wel", fmt(S.history.at(-1).welfare, 0)); read.set("high", `${open.filter(q => M.shownRisk(q) === 2).length} iş`); read.set("bad", String(t.mismatch)); read.set("closed", String(t.closed));
            caseC.set(String(st.sel)); svcC.set(String(st.svc)); closeB.disable(M.done(S));
            info.set(`${c.name} — ${c.about}. ${c.closed ? "İş bağlanıb." : `Risk: ${M.RISKS[M.shownRisk(c)]}${c.assessed ? "" : " (müraciət vərəqinə görə; ehtiyaclar hələ qiymətləndirilməyib)"}. ${needsText(c)}.${c.stale ? " Məlumat köhnədir: keçən həftə təmas olmayıb." : ""}`}`);
            planNote.set(st.draft.length ? st.draft.map(stepName).join("; ") + "." : "Plan boşdur. Evi seçib addım əlavə edin; yönləndirmək üçün evdən xidmət binasına xətt çəkin.");
        }
        sync(); fill();
        if (!ctx.saved) ctx.hint("Evə toxunub işi seçin, sonra addım əlavə edin. Yönləndirmə: evdən xidmət binasına sürükləyin.");
        return {
            save: () => ({run: st.run, plans: st.plans, draft: st.draft, sel: st.sel, svc: st.svc}),
            reset() { Object.assign(st, defaults()); walk.on = false; bubbles.length = 0; drag = null; parts.clear(); rebuild(); sync(); fill(); },
            destroy() { parts.clear(); },
        };
    },
};
