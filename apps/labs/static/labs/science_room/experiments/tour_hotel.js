// Turizm · Otel müdiri. 60 otaqlı otelin 28 gecəlik mövsümü: təqvimdə qiymət xəttini çəkin, sifariş əyrisini proqnozla tutuşdurun,
// gəlməyənləri nəzərə alıb artıq sifariş götürün. Axşam qonaqlar gəlir və pəncərələr yanır. İki sınaq: qiymət və artıq satış.
import * as M from "./tour_hotel_model.js";
import {CAL, RAIL, colAt, createScene, yPrice} from "./tour_hotel_scene.js";

const SEED = 2026;
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const defaults = () => ({mode: "season", seed: SEED, sel: 1, test: 120, k: 0, obPrice: 100, tests: [], over: [], rows: [], log: [], best: 0, known: false, runs: 0});

export default {
    id: "tour_hotel",
    title: "Otel müdiri",
    goal: "60 otaqlı oteli bir mövsüm idarə edin: tələbin elastikliyini ölçün, gələcək gecələrin qiymətini sifarişə görə dəyişin və gəlməyən qonaqların yerini düzgün doldurun.",
    width: 1200, height: 720,
    tasks: [
        {id: "unit", text: "«Qiymət sınağı»: fərqi ən azı 20 ₼ olan iki qiymət tapın ki, aralarında elastiklik −0,9 ilə −1,1 arasında olsun (gəlir ən böyükdür)"},
        {id: "price", text: "Ən azı 4 qiymət sınayın və adi gecənin ən böyük mənfəətini verən qiyməti (ən çox 2 % itki ilə) tapın"},
        {id: "overbook", text: "«Artıq satış»: eyni qiymətdə ən azı 3 variantı sınayıb optimal artıq sifariş sayını tapın (±1). Kömək: Cu / (Cu + Co)"},
        {id: "trap", text: "Doluluq tələsi: jurnala iki gecə yazın — birində doluluq ən azı 10 bənd çox, RevPAR isə ən azı 10 ₼ az olsun"},
        {id: "event", text: `Tədbir gecələrindən birində (12, 13 və ya 23) RevPAR-ı ən azı ${M.EVENT_REVPAR} ₼-a çatdırın və jurnala yazın`},
        {id: "season", text: "28 gecəni sona çatdırın və mənfəəti mümkün olanın ən azı 90 %-nə qaldırın (hər sifarişi qabaqcadan bilən müdirlə müqayisə)"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, draw, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults(); if (saved) load(saved);
        let S = M.replay(st.seed, st.log), top = M.hindsight(st.seed), extra = S.extra;
        if (saved && !S.done()) { extra = Math.round(num(saved.extra, 0, M.KMAX, S.extra)); M.apply(S, {p: Array.isArray(saved.prices) ? saved.prices.slice(0, 29) : [], x: extra}); }
        const night = {on: false, t: 0, r: null, dusk: 0.55, lit: 0, guests: [], queue: 0}, parts = fx.createParticles({z: 40}); stage.add(parts);
        function load(s) {
            if (["season", "price", "over"].includes(s.mode)) st.mode = s.mode; st.seed = Math.round(num(s.seed, 1, 1e6, SEED)); st.sel = Math.round(num(s.sel, 1, M.NIGHTS, 1)); st.test = M.cleanPrice(num(s.test, M.PMIN, 200, 120)); st.k = Math.round(num(s.k, 0, M.KMAX, 0)); st.obPrice = M.cleanPrice(num(s.obPrice, 60, 200, 100));
            const list = (a, ok, map, n) => (Array.isArray(a) ? a.filter(o => o && ok.every(k => Number.isFinite(o[k]))).slice(-n).map(map) : []);
            st.tests = list(s.tests, ["p", "q"], o => ({p: M.cleanPrice(num(o.p, 40, 200, 100)), q: num(o.q, 0, 400, 0)}), 30);
            st.over = list(s.over, ["k", "r", "profit", "empty", "walked"], o => ({k: Math.round(num(o.k, 0, M.KMAX, 0)), r: M.cleanPrice(o.r), profit: num(o.profit, -1e5, 1e5, 0), empty: num(o.empty, 0, 60, 0), walked: num(o.walked, 0, 60, 0), hist: Object.fromEntries(Object.entries(o.hist && typeof o.hist === "object" ? o.hist : {1: 1}).filter(([a, b]) => Number.isFinite(+a) && Number.isFinite(b)).slice(0, 80))}), 20);
            st.rows = list(s.rows, ["day", "price", "occ", "adr", "revpar", "profit"], o => ({day: Math.round(num(o.day, 1, 28, 1)), price: num(o.price, 0, 999, 0), occ: num(o.occ, 0, 1, 0), adr: num(o.adr, 0, 999, 0), revpar: num(o.revpar, 0, 999, 0), profit: num(o.profit, -1e6, 1e6, 0), noshow: num(o.noshow, 0, 99, 0), walked: num(o.walked, 0, 99, 0)}), 40);
            st.log = (Array.isArray(s.log) ? s.log : []).slice(0, M.NIGHTS).map(e => ({p: Array.isArray(e?.p) ? e.p.slice(0, 29) : [], x: num(e?.x, 0, M.KMAX, 0)})); st.best = num(s.best, 0, 2, 0); st.known = s.known === true; st.runs = Math.round(num(s.runs, 0, 1e6, 0));
        }

        // ── mövsümün gedişi ───────────────────────────────────────
        function close(quiet) {
            if (S.done()) { ctx.toast("Mövsüm bitib. «Yeni mövsüm» basın.", {}); return; }
            const e = {p: S.prices.slice(), x: extra}; st.log.push(e); M.apply(S, e); const r = S.closeDay();
            if (!quiet) { Object.assign(night, {on: true, t: 0, r, guests: r.guests, lit: 0, soldShown: 0}); st.sel = r.day; ctx.sound?.play("whoosh", {volume: 0.35}); }
            return r;
        }
        function nextNight() { if (night.on) finish(); if (S.done()) { close(); return; } ctx.hint(""); close(); sync(); ctx.changed(); }
        function finish() {
            const r = night.r; if (!night.on) return; night.on = false; night.lit = r.sold; st.sel = Math.min(M.NIGHTS, S.today);
            if (r.walked) { ctx.sound?.play("error", {volume: 0.6}); ctx.toast(`${r.walked} qonağa yer çatmadı: hər birini başqa otelə göndərmək ${M.WALK} ₼-a başa gəldi.`, {kind: "warn"}); }
            if (S.done()) seasonEnd(); sync();
        }
        function seven() { if (night.on) finish(); if (S.done()) { close(); return; } ctx.hint(""); for (let i = 0; i < 6 && S.today < M.NIGHTS; i++) close(true); close(); sync(); ctx.changed(); }
        function seasonEnd() {
            const share = S.total() / top; st.best = Math.max(st.best, share); const pct = fmt(100 * share, 1);
            if (share >= M.GOAL) { ctx.complete?.("season"); ctx.sound?.play("ding"); ctx.toast(`Mövsüm: ${fmt(S.total(), 0)} ₼ mənfəət, mümkün olanın ${pct} %-i. Əla idarəetmə!`, {kind: "ok"}); }
            else ctx.toast(`Mövsüm: ${fmt(S.total(), 0)} ₼, mümkün olanın ${pct} %-i. Sifariş xətti proqnozdan yuxarıdırsa, qiyməti qaldırın, aşağıdırsa, endirin.`, {});
        }
        function newSeason() { st.seed = SEED + (++st.runs); st.log = []; S = M.createSeason(st.seed); top = M.hindsight(st.seed); M.apply(S, {x: extra}); st.sel = 1; Object.assign(night, {on: false, lit: 0, guests: [], r: null}); sync(); ctx.changed(); ctx.toast("Yeni mövsüm: tələb qaydaları eynidir, qonaqlar başqadır.", {}); }
        function setPrice(d, p, soft) { if (d < S.today || d > M.NIGHTS) return false; S.prices[d] = M.cleanPrice(p); if (!soft) { sync(); ctx.changed(); } return true; }
        function spread(filter) { const p = S.prices[st.sel]; for (let d = S.today; d <= M.NIGHTS; d++) if (filter(M.dayType(d))) S.prices[d] = p; ctx.sound?.play("tick"); sync(); ctx.changed(); }
        function record() {
            if (st.mode !== "season") { ctx.toast("Sınaqlar cədvələ özü düşür. Jurnal mövsüm gecələri üçündür.", {}); return; }
            if (night.on) finish(); const r = S.results[(S.results[st.sel - 1] ? st.sel : S.results.length) - 1]; if (!r) { ctx.toast("Əvvəlcə bir gecəni bağlayın.", {kind: "warn"}); return; }
            st.rows.push({day: r.day, price: r.price, occ: r.occ, adr: r.adr, revpar: r.revpar, profit: r.profit, noshow: r.noshow, walked: r.walked}); if (st.rows.length > 40) st.rows.shift(); showRows(); ctx.sound?.play("click"); ctx.changed(); ctx.announce(`${r.day}. gecə, RevPAR ${Math.round(r.revpar)} manat`);
            if (M.trap(st.rows)) ctx.complete?.("trap"); if (M.eventWon(r)) { ctx.complete?.("event"); ctx.sound?.play("ding"); }
        }

        // ── sınaqlar ──────────────────────────────────────────────
        function trial() {
            ctx.hint(""); const rng = M.seeded(977 + 31 * (st.tests.length + st.over.length) + st.test * 7 + st.k); ctx.sound?.play("pop");
            if (st.mode === "price") {
                const q = M.probe(st.test, 60, rng); st.tests.push({p: st.test, q}); if (st.tests.length > 30) st.tests.shift(); light(Math.round(Math.min(M.ROOMS, q)), M.SEG.biz.a * Math.exp(-st.test / M.SEG.biz.p0) / M.demand(st.test));
                if (M.unitArc(st.tests)) ctx.complete?.("unit"); if (M.priceFound(st.tests)) { ctx.complete?.("price"); if (!st.known) { st.known = true; ctx.sound?.play("ding"); ctx.toast("Tapdınız. Gizli tələb əyrisi lövhədə açıldı.", {kind: "ok"}); } }
            } else { const o = M.overbookTrial(st.k, st.obPrice, 1000, rng); st.over.push(o); if (st.over.length > 20) st.over.shift(); light(Math.round(M.ROOMS - o.empty), 0.35); if (o.walked > 0.5) ctx.sound?.play("error", {volume: 0.4}); if (M.overbookFound(st.over)) { ctx.complete?.("overbook"); ctx.sound?.play("ding"); } }
            showRows(); sync(); ctx.changed();
        }
        function light(n, biz) { night.on = false; night.guests = Array.from({length: M.ROOMS}, (_, i) => ({seg: ((i * 37) % 100) / 100 < biz ? "biz" : "tour"})); night.lit = 0; stage.tween(night, {lit: n}, 0.7); }
        function setMode(m) { if (night.on) finish(); st.mode = m; if (m === "season") { const r = S.results[S.results.length - 1]; night.guests = r?.guests || []; night.lit = r?.sold || 0; } else light(0, 0.3); ctx.hint(m === "price" ? "Qiymət lövhəciyini çəkin, sonra «Başlat» basın." : m === "over" ? "Neçə sifarişi artıq götürək? Lövhəciyi çəkin və «Başlat» basın." : ""); sync(); ctx.changed(); }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", dt => {
            let want = st.mode === "season" ? 0.55 : 1.25;
            if (night.on) { night.t += dt; const u = night.t / 2.6; want = 1.75; night.lit = Math.floor(night.r.sold * fx.clamp((u - 0.12) / 0.7, 0, 1)); const step = Math.floor(night.lit / 6); if (step > night.soldShown) { night.soldShown = step; ctx.sound?.play("tick", {volume: 0.4, pitch: 0.9 + step * 0.06}); } if (u >= 1) { want = 1.5; if (u > 1.35) finish(); } }
            else if (night.lit > 0 && st.mode === "season") want = 1.3;
            night.dusk += (want - night.dusk) * Math.min(1, dt * 1.8);
        });
        stage.on("background", g => {
            const t = stage.time; V.sky(g, fx.clamp(night.dusk, 0, 1.99), t); V.hotel(g, {dusk: night.dusk, lit: Math.floor(night.lit), guests: night.guests, t}); if (night.on) V.guests(g, night.t / 2.6, night.r, t);
            if (st.mode === "season") { V.seasonBoard(g, S, st, t, night.on ? night.r.day : 0); V.calendar(g, S, st); } else { if (st.mode === "price") V.priceBoard(g, st, st.known); else V.overBoard(g, st); V.rail(g, st); }
            if (st.mode === "season") { const share = S.results.length ? fmt(S.total(), 0) : "0"; draw.tag(g, `Mənfəət ${share} ₼`, 16, 24, {align: "left", size: 15, bg: "rgba(20,38,58,.92)", color: "#ffe3a0"}); }
        });
        // təqvim: qiymət xəttini siçanla çəkmək (bir neçə gecəni birdən)
        stage.add({z: 5, cursor: "ns-resize", hit: p => st.mode === "season" && p.y > CAL.y && p.y < CAL.y + CAL.h && colAt(p.x) >= 1 && colAt(p.x) <= M.NIGHTS, onPointerDown(p) {
            let moved = false; const d0 = colAt(p.x); st.sel = d0; sync(); if (d0 < S.today) return {up() {}};
            return {move(q) { if (!moved && Math.hypot(q.x - p.x, q.y - p.y) < 5) return; moved = true; const d = fx.clamp(colAt(q.x), 1, M.NIGHTS); if (setPrice(d, yPrice(q.y), true)) { if (d !== st.sel) ctx.sound?.play("tick", {volume: 0.4}); st.sel = d; sync(); ctx.hint(""); } }, up() { if (moved) { ctx.sound?.play("pop", {volume: 0.4}); ctx.changed(); } }};
        }});
        stage.add({z: 5, cursor: "ew-resize", hit: p => st.mode !== "season" && Math.abs(p.y - RAIL.y) < 34 && p.x > RAIL.x0 - 50 && p.x < RAIL.x1 + 50, onPointerDown(p) { const set = q => { const u = fx.clamp((q.x - RAIL.x0) / (RAIL.x1 - RAIL.x0), 0, 1); if (st.mode === "price") st.test = M.cleanPrice(M.PMIN + u * (200 - M.PMIN)); else st.k = Math.round(u * M.KMAX); sync(); }; set(p); return {move: set, up() { ctx.sound?.play("tick"); ctx.changed(); }}; }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "occ", label: "Doluluq", unit: "%", digits: 0, color: "#4f9f86"}, {id: "adr", label: "ADR: orta otaq qiyməti", unit: "₼", digits: 0, color: "#b57a1e"}, {id: "rev", label: "RevPAR: otağa düşən gəlir", unit: "₼", digits: 0, color: "#4f9f86"}, {id: "no", label: "Gəlməyib / yersiz", color: "#c9553b"},
            {id: "sum", label: "Mövsüm mənfəəti", unit: "₼", digits: 0, color: "#1f4f7a"}, {id: "share", label: "Keçən gecə", color: "#1f4f7a"},
        ]);
        const run = ctx.side.section("Otel");
        const modeC = run.chips({label: "Rejim", value: st.mode, options: [{value: "season", label: "Mövsüm"}, {value: "price", label: "Qiymət sınağı"}, {value: "over", label: "Artıq satış"}], onChange: setMode});
        const rr = run.row(), nextB = rr.button({label: "Gecəni bağla", kind: "primary", onClick: () => (st.mode === "season" ? nextNight() : trial())}), weekB = rr.button({label: "7 gecə", onClick: seven});
        const recB = run.button({label: "Jurnala yaz", onClick: record}), newB = run.button({label: "Yeni mövsüm", onClick: newSeason});
        const pr = ctx.side.section("Mövsümün qərarları");
        const nightS = pr.slider({label: "Seçilmiş gecə", min: 1, max: M.NIGHTS, step: 1, value: st.sel, digits: 0, onInput: v => { st.sel = v; sync(); }});
        const priceS = pr.slider({label: "Gecənin qiyməti", min: M.PMIN, max: M.PMAX, step: 5, value: 90, unit: "₼", digits: 0, onInput: v => { setPrice(st.sel, v, true); sync(); }, onChange: () => ctx.changed()});
        pr.note("Bu qiyməti tətbiq et:"); const sp = pr.row(); sp.button({label: "iş günlərinə", onClick: () => spread(t => !t.weekend && !t.event)}); sp.button({label: "həftəsonlarına", onClick: () => spread(t => t.weekend && !t.event)});
        const extraS = pr.slider({label: "Artıq sifariş", min: 0, max: M.KMAX, step: 1, value: extra, format: v => (v ? `+${v}` : "0"), onInput: v => { extra = v; M.apply(S, {x: v}); }, onChange: () => ctx.changed()});
        const lab = ctx.side.section("Sınaqlar");
        const testS = lab.slider({label: "Sınaq qiyməti", min: M.PMIN, max: 200, step: 5, value: st.test, unit: "₼", digits: 0, onInput: v => { st.test = v; }, onChange: () => ctx.changed()});
        const kS = lab.slider({label: "Sınaq: artıq sifariş", min: 0, max: M.KMAX, step: 1, value: st.k, format: v => (v ? `+${v}` : "0"), onInput: v => { st.k = v; }, onChange: () => ctx.changed()});
        const obS = lab.slider({label: "Dolu gecənin qiyməti", min: 60, max: 200, step: 5, value: st.obPrice, unit: "₼", digits: 0, onInput: v => { st.obPrice = v; }, onChange: () => ctx.changed()});
        ctx.side.section("Necə işləyir").note(`Turistlər (sarı pəncərə) 14–3 gün, işgüzar qonaqlar (mavi) 3–0 gün qabaq sifariş edir. Hərənin öz ödəmə həddi var, ona görə tələb D(p) = Σ a · e^(−p/p₀); turist üçün p₀ = 45 ₼, işgüzar üçün 110 ₼. RevPAR = doluluq · ADR. Hər sifariş 12 % ehtimalla gəlmir və ödəmir. Boş otağın itkisi Cu = qiymət − ${M.COST} ₼ (təmizlik və xidmət), yersiz qonağın itkisi Co = ${M.WALK} ₼. Gələnlərin 60-a çatma ehtimalı Cu / (Cu + Co)-dan kiçik olduqca bir sifariş də götürmək sərfəlidir. Hər qonaq bir gecə qalır; rəqəmlər uydurmadır.`);
        const c1 = ctx.bottom.chart({title: "Gecə-gecə RevPAR", x: {label: "gecə", min: 0, max: 29}, y: {label: "₼", min: 0}, series: [{id: "r", color: "#4f9f86", type: "bar"}]});
        const c2 = ctx.bottom.chart({title: "Qiymət sınağı: gəlir və mənfəət", x: {label: "qiymət, ₼", min: 40, max: 200}, y: {label: "₼ / gecə", min: 0, max: 6000}, series: [{id: "g", color: "#b57a1e", type: "dots"}, {id: "p", color: "#1f4f7a", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Nə", "Qiymət, ₼", "Doluluq, %", "ADR, ₼", "RevPAR, ₼", "Gəlməyib", "Yersiz", "Mənfəət, ₼"], empty: "Jurnal boşdur: gecəni bağlayıb «Jurnala yaz» basın."});
        function showRows() {
            table.clear(); for (const o of st.over.slice(-8)) table.add([`Artıq satış +${o.k}, orta`, o.r, fmt(100 * (1 - o.empty / M.ROOMS), 1), "—", "—", "—", fmt(o.walked, 2), fmt(o.profit, 0)]);
            for (const t of st.tests.slice(-8)) table.add([`Qiymət sınağı: ${fmt(t.q, 1)} sifariş`, t.p, fmt(100 * Math.min(1, t.q / M.ROOMS), 0), t.p, fmt(t.p * Math.min(1, t.q / M.ROOMS), 0), "—", "—", fmt(Math.min(M.ROOMS, t.q) * (t.p - M.COST), 0)]);
            for (const r of st.rows) table.add([`${r.day}-${V.ord(r.day)} gecə${M.EVENTS[r.day] ? ", tədbir" : ""}`, r.price, fmt(100 * r.occ, 0), fmt(r.adr, 0), fmt(r.revpar, 0), r.noshow, r.walked, fmt(r.profit, 0).replace("-", "−")]);
            c2.set("g", st.tests.map(t => [t.p, t.p * t.q])); c2.set("p", st.tests.map(t => [t.p, Math.min(M.ROOMS, t.q) * (t.p - M.COST)]));
        }
        function sync() {
            const season = st.mode === "season", r = S.results[st.sel - 1] || S.results[S.results.length - 1], hide = night.on && r === night.r;
            read.set("occ", r && !hide ? 100 * r.occ : "—"); read.set("adr", r && !hide ? r.adr : "—"); read.set("rev", r && !hide ? r.revpar : "—"); read.set("no", r && !hide ? `${r.noshow} / ${r.walked}` : "—"); read.set("sum", S.total()); read.set("share", `${S.results.length} / ${M.NIGHTS}`);
            modeC.set(st.mode); nextB.setLabel(season ? "Gecəni bağla" : "Başlat"); nextB.disable(season && S.done()); weekB.disable(!season || S.done()); recB.disable(!season); newB.disable(!season); nightS.set(st.sel); priceS.set(S.prices[st.sel]); priceS.disable(!season || st.sel < S.today); extraS.set(extra); extraS.disable(!season); testS.set(st.test); kS.set(st.k); obS.set(st.obPrice); testS.disable(st.mode !== "price"); kS.disable(st.mode !== "over"); obS.disable(st.mode !== "over");
            c1.set("r", S.results.filter(q => !(hide && q === night.r)).map(q => [q.day, q.revpar]));
        }
        if (st.mode !== "season") light(0, 0.3); sync(); showRows();
        if (!ctx.saved) ctx.hint("Təqvimdə qırmızı nöqtələri yuxarı-aşağı çəkib qiymətləri qoyun, sonra «Gecəni bağla» basın.");
        return {
            save: () => ({mode: st.mode, seed: st.seed, sel: st.sel, test: st.test, k: st.k, obPrice: st.obPrice, tests: st.tests, over: st.over, rows: st.rows, log: st.log, prices: S.prices, extra, best: st.best, known: st.known, runs: st.runs}),
            reset() { Object.assign(st, defaults()); extra = 0; S = M.createSeason(st.seed); top = M.hindsight(st.seed); Object.assign(night, {on: false, lit: 0, guests: [], r: null, dusk: 0.55}); parts.clear(); sync(); showRows(); },
            destroy() { parts.clear(); },
        };
    },
};
