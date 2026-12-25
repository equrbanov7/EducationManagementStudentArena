// Kimya · Reaksiyanın sürəti: kamerada molekullar toqquşur, yalnız enerjisi Ea-dan böyük olanlar reaksiyaya girir.
// Özüyazan kağızda toxunanla ilkin sürət ölçülür: tərtib, aktivləşmə enerjisi, yarımparçalanma, katalizator.
import {CLIM, REACTIONS, TLIM, UNKNOWN, atTime, boltz, eaFrom, eaOf, fit, makeGas, makeRng, orders, run, stepGas, timeAt, unknown} from "./kinetics_model.js";
import {CYL, EMAX, GO, K, Q, TH, createDraw} from "./kinetics_draw.js";

const START = {rid: "no", T: 300, a: 4, b: 4, cat: false}, NB = 24;

export default {
    id: "kinetics",
    title: "Reaksiyanın sürəti",
    goal: "Hansı toqquşmalar reaksiya verir? İlkin sürətləri ölçüb reaksiyanın tərtibini və aktivləşmə enerjisini tapın.",
    tasks: [
        {id: "collide", text: "Fərqi ən azı 100 K olan iki temperaturda 1500 toqquşma sayın və effektiv payı e^(−Ea/RT) ilə müqayisə edib jurnala yazın"},
        {id: "order", text: "NO + O₃ üçün hər qatılığı ayrıca ən azı 2 dəfə artırıb ilkin sürəti ölçün: hər iki reagentin tərtibini tapın"},
        {id: "arrhenius", text: "Eyni qatılıqda 4 temperaturda (aralıq ən azı 100 K) sürəti ölçüb Arrenius xəttindən Ea-nı 8 % dəqiqliklə tapın"},
        {id: "half", text: "Birinci reagenti çox artıq götürüb kursorla 50 % və 25 % qalan anları yazın: yarımparçalanma müddəti sabit qalsın"},
        {id: "catalyst", text: "O + O₃ reaksiyasını eyni şəraitdə xlor katalizatoru ilə və onsuz ölçüb sürətləri müqayisə edin"},
        {id: "unknown", text: "Naməlum X + Y reaksiyasının hər iki tərtibini və Ea-sını ölçmələrdən tapıb yoxlayın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fx} = kit, D = createDraw(kit, stage), fmt = D.fmt, sig = v => fmt(+v.toPrecision(3)), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, arr = v => (Array.isArray(v) ? v : []), num = (v, [a, b], d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
        const st = {rid: ["no", "o", "x"].includes(sv.rid) ? sv.rid : "no", T: num(sv.T, TLIM, 300), a: num(sv.a, CLIM, 4), b: num(sv.b, CLIM, 4), cat: sv.cat === true}; let xi = Number.isInteger(sv.xi) ? sv.xi : Math.floor(Math.random() * UNKNOWN.length), X = unknown(xi);
        const r = () => (st.rid === "x" ? X : REACTIONS[st.rid]), cat = () => st.cat && !!r().cat, rng = makeRng(Math.floor(Math.random() * 1e9)); if (st.rid !== "o") st.cat = false;
        let gas = null, bars = new Array(NB).fill(0), flash = [], q = null, n = 0, running = false, noise = [], slope = 1, cur = 0, held = "", marks = [], sel = 0, viaCl = 0, tan = 0.35;
        const cmax = () => { const v = st.b * 1.1; return v <= 2 ? 2 : v <= 5 ? 5 : v <= 8 ? 8 : 12.5; };

        function fill() { gas = makeGas(K.w, K.h, Math.round(8 * st.a), Math.round(8 * st.b), cat() ? 8 : 0, st.T, rng); bars = new Array(NB).fill(0); flash = []; viaCl = 0; }
        function heat() { const k = Math.sqrt(st.T / gas.T); gas.T = st.T; for (const p of gas.list) { p.vx *= k; p.vy *= k; } gas.hits = gas.good = viaCl = 0; bars.fill(0); }
        function blank() { q = run(r(), st.T, st.a, st.b, cat()); n = 0; running = false; marks = []; }
        function start() { if (running) return; blank(); running = true; noise = Array.from({length: 241}, () => (rng() - 0.5) * 0.012); noise[0] = 0; ctx.hint(""); sound?.play("hiss", {volume: 0.6}); }
        function ready() { running = false; n = 240; slope = q.v0 * 0.45; tan = 0.35; cur = q.tmax * 0.6; c.sl.input.max = "2.5"; c.sl.set(0.45); c.cur.set(60); ctx.hint("Qırmızı dairəni çəkib toxunanı əyrinin başlanğıcına yatırın, sonra jurnala yazın."); sound?.play("tick"); }
        function setSlope(v) { slope = fx.clamp(v, q.v0 * 0.05, q.v0 * 4); if (Math.abs(slope / q.v0 - 1) < 0.07) { if (slope !== q.v0) sound?.play("click", {volume: 0.4}); slope = q.v0; } c.sl.set(slope / q.v0); }
        function setCur(t) { cur = fx.clamp(t, 0, q.tmax); for (const k of [0.5, 0.25]) { const m = timeAt(q, q.c0 * k); if (m != null && Math.abs(m - cur) < q.tmax * 0.012) cur = m; } c.cur.set(cur / q.tmax * 100); }

        // ── jurnal ──────────────────────────────────────────────────────────
        const no = () => (table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1), okRow = x => x && typeof x === "object" && typeof x.rid === "string" && [x.T, x.a, x.b, x.v].every(v => Number.isFinite(v) && v > 0);
        let log = arr(sv.log).filter(okRow).slice(-60), hits = arr(sv.hits).filter(x => x && Number.isFinite(x.T) && typeof x.rid === "string").slice(-20); const rid = () => st.rid + (st.rid === "x" ? xi : ""), name = () => r().eq + (cat() ? ", Cl ilə" : "");
        function logRate() {
            if (n < 240) return ctx.toast("Əvvəl qazları qarışdırın və əyrinin yazılmasını gözləyin.", {kind: "warn"}); if (Math.abs(slope / q.v0 - 1) > 0.1) { sound?.play("error", {volume: 0.4}); return ctx.toast(slope < q.v0 ? "Toxunan çox yatıqdır: əyrinin ən əvvəlinə uyğun deyil." : "Toxunan çox dikdir: əyrinin ən əvvəlinə uyğun deyil.", {kind: "warn"}); }
            const row = {rid: rid(), T: st.T, a: st.a, b: st.b, v: +slope.toPrecision(4), cat: cat()}; log.push(row); log = log.slice(-60); table.add([no(), name(), fmt(st.T, 0), fmt(st.a, 1), fmt(st.b, 1), sig(row.v), st.rid === "x" ? "?" : (row.v / (st.a * st.b) / 1e13).toExponential(2).replace(".", ",").replace("e-", "·10⁻").replace(/⁻(\d+)$/, (_, d) => "⁻" + [...d].map(z => "⁰¹²³⁴⁵⁶⁷⁸⁹"[z]).join("")), "—"]); sound?.play("ding", {volume: 0.6}); analyse(true); ctx.changed();
        }
        const mine = () => log.filter(x => x.rid === rid() && !!x.cat === cat()), series = () => { const m = mine(), l = m.at(-1), t = new Map(); if (l) for (const x of m) if (x.a === l.a && x.b === l.b) t.set(x.T, x.v); return [...t].map(([T, k]) => ({T, k})); };
        let found = {a: null, b: null, Ea: null};
        function analyse(done) {
            const o = orders(mine()), p = series(), Ts = p.map(x => x.T); found = {a: o.a, b: o.b, Ea: p.length > 1 ? eaFrom(p) : null}; chA.set("p", p.map(x => [1000 / x.T, Math.log(x.k)])); chA.axes({}, p.length ? {min: Math.floor(Math.min(...p.map(x => Math.log(x.k))) - 0.6), max: Math.ceil(Math.max(...p.map(x => Math.log(x.k))) + 0.6)} : {}); if (p.length > 1) { const f = fit(p.map(x => [1000 / x.T, Math.log(x.k)])); chA.set("l", [[2.1, f.b + 2.1 * f.m], [5.1, f.b + 5.1 * f.m]]); } else chA.set("l", []); if (!done) return;
            if (st.rid === "no" && o.a != null && o.b != null) { ctx.complete?.("order"); }
            if (st.rid !== "x" && !cat() && p.length >= 4 && Math.max(...Ts) - Math.min(...Ts) >= 100 && Math.abs(found.Ea / eaOf(r()) - 1) < 0.08) { ctx.complete?.("arrhenius"); ctx.toast(`Meyl = −Ea/R, deməli, Ea = ${fmt(found.Ea, 1)} kC/mol.`, {kind: "ok"}); }
            if (st.rid === "o") { const l = log.at(-1), t = log.find(x => x.rid === "o" && x.T === l.T && x.a === l.a && x.b === l.b && !!x.cat !== !!l.cat); if (t) { ctx.complete?.("catalyst"); const k = l.cat ? l.v / t.v : t.v / l.v; ctx.toast(`Xlor reaksiyanı ${fmt(k, k < 10 ? 1 : 0)} dəfə sürətləndirdi, özü isə sərf olunmur.`, {kind: "ok"}); } }
        }
        function logHits() {
            if (gas.hits < 1500) return ctx.toast(`Hələ ${gas.hits} toqquşma var, 1500 lazımdır. Qatılıq böyük olanda tez yığılır.`, {kind: "warn"}); const f = gas.good / gas.hits, th = boltz(r(), st.T); table.add([no(), name(), fmt(st.T, 0), fmt(st.a, 1), fmt(st.b, 1), "—", "—", st.rid === "x" ? `effektiv ${fmt(f * 100, 2)} %` : `effektiv ${fmt(f * 100, 2)} %, nəzəri ${fmt(th * 100, 2)} %`]); sound?.play("tick"); hits.push({rid: rid(), T: st.T}); hits = hits.slice(-20);
            const t = hits.filter(h => h.rid === rid() && !h.rid.startsWith("x")).map(h => h.T); if (t.length && Math.max(...t) - Math.min(...t) >= 100) ctx.complete?.("collide"); ctx.changed();
        }
        function markHalf() {
            if (n < 240) return ctx.toast("Əvvəl əyrini yazdırın.", {kind: "warn"}); const f = atTime(q, cur) / q.c0, k = Math.abs(f - 0.5) < 0.015 ? 0 : Math.abs(f - 0.25) < 0.01 ? 1 : -1; if (k < 0) return ctx.toast(`Burada ${fmt(f * 100, 0)} % qalıb. Kursoru 50 % və ya 25 % nöqtəsinə aparın.`, {kind: "warn"}); marks[k] = cur; sound?.play("clink"); if (marks[0] == null || marks[1] == null) return ctx.toast(k ? `25 % anı: ${sig(cur)} s. İndi 50 % anını da yazın.` : `t½ = ${sig(cur)} s. İndi kursoru 25 % nöqtəsinə aparın.`);
            const t1 = marks[0], t2 = marks[1] - marks[0]; table.add([no(), name(), fmt(st.T, 0), fmt(st.a, 1), fmt(st.b, 1), "—", "—", `t½: ${sig(t1)} s, sonra ${sig(t2)} s`]); if (Math.abs(t2 / t1 - 1) < 0.13) { ctx.complete?.("half"); ctx.toast("Yarımparçalanma müddəti sabitdir: artıq reagent dəyişmir, reaksiya birinci tərtib kimi gedir.", {kind: "ok"}); } else ctx.toast(`İkinci yarılanma ${fmt(t2 / t1, 1)} dəfə uzun çəkdi. ${r().a}-nu daha çox, ${r().b}-nu az götürün.`, {kind: "warn"}); marks = []; ctx.changed();
        }
        const ans = {m: null, n: null, Ea: 12}; function check() { if (st.rid !== "x") return; if (ans.m == null || ans.n == null) return ctx.toast("Hər iki tərtibi seçin.", {kind: "warn"}); if (mine().length < 4) return ctx.toast("Cavab ölçmələrə əsaslanmalıdır: ən azı 4 sürət ölçün.", {kind: "warn"}); const o1 = ans.m === X.m && ans.n === X.n, o2 = Math.abs(ans.Ea / eaOf(X) - 1) < 0.07; if (o1 && o2) { ctx.complete?.("unknown"); sound?.play("ding"); ctx.toast(`Doğrudur: v = k[X]${"⁰¹²"[X.m]}[Y]${"⁰¹²"[X.n]}, Ea = ${fmt(eaOf(X), 1)} kC/mol.`, {kind: "ok"}); } else { sound?.play("error", {volume: 0.4}); ctx.toast(!o1 && !o2 ? "Nə tərtiblər, nə də Ea uyğun gəlir." : o1 ? "Tərtiblər düzdür, Ea hələ uyğun deyil." : "Ea düzdür, tərtiblər uyğun deyil.", {kind: "warn"}); } ctx.changed(); }

        // ── səhnə ──────────────────────────────────────────────────────────
        const HX = () => Math.min(q.tmax, q.c0 / slope) * tan, handle = () => [Q.x + HX() / q.tmax * Q.w, Q.y + Q.h - (q.c0 - slope * HX()) / cmax() * Q.h];
        stage.on("update", dt => {
            for (const f of flash) f.t += dt * 2.2; flash = flash.filter(f => f.t < 1); if (!dt) return; const k = Math.max(1, Math.ceil(dt * 120)); let pops = 0;
            for (let i = 0; i < k; i++) stepGas(gas, r(), dt / k, rng, cat(), (x, y, e, ok, c1) => { if (!c1) bars[Math.min(NB - 1, Math.floor(e * 8.314e-3 * st.T / EMAX * NB))]++; if (ok) { if (c1) viaCl++; if (flash.length < 26) flash.push({x, y, t: 0}); pops++; } }); if (pops && ++sel % 3 === 0) sound?.play("pop", {volume: 0.12, pitch: 1.4});
            if (running) { n = Math.min(240, n + dt * 75); if (n >= 240) ready(); }
        });
        stage.on("background", g => {
            const x = r(); D.room(g, stage.W, stage.H); D.chamber(g, gas, x, st.T, flash); D.counter(g, gas, cat() ? viaCl : null); kit.draw.tag(g, x.eq, K.x + 14, K.y + (D.small() ? 32 : 24), {align: "left", size: D.small() ? 25 : 16}); D.energy(g, bars, {T: st.T, Ea: eaOf(x), total: gas.hits, hidden: x.hidden});
            D.paper(g, q, {n: Math.floor(n), noise, cmax: cmax(), b: x.b, slope, handle: handle(), cur, cc: atTime(q, cur), hot: held}); D.cylinder(g, "a", x.a, st.a, x.a === "NO" ? "#4f86d9" : x.a === "O" ? "#d9574a" : "#4aa3b5", held === "a"); D.cylinder(g, "b", x.b, st.b, "#d99a3c", held === "b"); D.thermostat(g, st.T, held === "T"); D.start(g, running, false); if (cat()) kit.draw.tag(g, "+ Cl", K.x + K.w - 14, K.y + (D.small() ? 32 : 24), {align: "right", size: D.small() ? 25 : 16, bg: "#dcfce7", color: "#14532d"});
        });
        const grab = (id, hit, move, end) => stage.add({z: 10, cursor: "grab", hit, onPointerDown(p) { held = id; ctx.hint(""); move(p); return {move, up() { held = ""; end?.(); ctx.changed(); }}; }}), half = v => Math.round(v * 2) / 2;
        for (const id of ["a", "b"]) grab(id, p => Math.abs(p.x - CYL[id] - CYL.w / 2) < CYL.w / 2 && p.y > CYL.y1 - 24 && p.y < CYL.y0 + 20, p => { const v = fx.clamp(half(1 + (CYL.y0 - p.y) / (CYL.y0 - CYL.y1) * 9), ...CLIM); if (v !== st[id]) { st[id] = v; c[id].set(v); blank(); } }, fill);
        grab("T", p => Math.abs(p.x - TH.x) < 26 && p.y > TH.y1 - 20 && p.y < TH.y0 + 28, p => { const v = fx.clamp(Math.round((200 + (TH.y0 - p.y) / (TH.y0 - TH.y1) * 250) / 5) * 5, ...TLIM); if (v !== st.T) { st.T = v; c.T.set(v); heat(); blank(); } });
        stage.add({z: 10, hit: p => Math.hypot(p.x - GO.x, p.y - GO.y) < GO.r + 8, onClick: start});
        grab("tan", p => n >= 240 && Math.hypot(p.x - handle()[0], p.y - handle()[1]) < 24, p => { const t = Math.max(q.tmax * 0.02, (p.x - Q.x) / Q.w * q.tmax), y = fx.clamp((Q.y + Q.h - p.y) / Q.h * cmax(), 0, q.c0 * 0.98); setSlope((q.c0 - y) / t); tan = fx.clamp(t / Math.min(q.tmax, q.c0 / slope), 0.1, 0.95); });
        grab("cur", p => n >= 240 && Math.abs(p.x - Q.x - cur / q.tmax * Q.w) < 20 && p.y > Q.y + Q.h - 14 && p.y < Q.y + Q.h + 34, p => setCur((p.x - Q.x) / Q.w * q.tmax));

        // ── panel ──────────────────────────────────────────────────────────
        const c = {}, end = {onChange: () => ctx.changed()}, read = ctx.side.section("Ölçmələr").readouts([{id: "f", label: "Effektiv toqquşma", color: "#c8441a"}, {id: "th", label: "e^(−Ea/RT)"}, {id: "v", label: "İlkin sürət v₀", color: "#a3271d"}, {id: "o", label: "Tərtiblər", color: "#1f56a8"}, {id: "e", label: "Xətdən Ea", color: "#147052", wide: true}]);
        const rs = ctx.side.section("Reaksiya"); c.rid = rs.chips({options: [{value: "no", label: REACTIONS.no.eq}, {value: "o", label: REACTIONS.o.eq}, {value: "x", label: "Naməlum X + Y"}], value: st.rid, onChange: v => { st.rid = v; if (v !== "o") { st.cat = false; c.cat.set(false); } again(); ctx.changed(); }}); c.cat = rs.toggle({label: "Katalizator: xlor atomları", value: st.cat, onChange: v => { st.cat = v; again(); ctx.changed(); }});
        const ps = ctx.side.section("Şərait"); c.T = ps.slider({label: "Temperatur T", min: TLIM[0], max: TLIM[1], step: 5, value: st.T, unit: "K", digits: 0, onInput: v => { st.T = v; heat(); blank(); }, ...end}); c.a = ps.slider({label: "Birinci qaz", min: 1, max: 10, step: 0.5, value: st.a, unit: "·10¹³ sm⁻³", digits: 1, onInput: v => { st.a = v; fill(); blank(); }, ...end}); c.b = ps.slider({label: "İkinci qaz", min: 1, max: 10, step: 0.5, value: st.b, unit: "·10¹³ sm⁻³", digits: 1, onInput: v => { st.b = v; fill(); blank(); }, ...end});
        const ms = ctx.side.section("Ölçmə"); ms.button({label: "Qazları qarışdır", kind: "primary", onClick: start}); c.sl = ms.slider({label: "Toxunanın dikliyi", min: 0.05, max: 2.5, step: 0.01, value: 0.45, format: v => (q && n >= 240 ? sig(v * q.v0) : "—"), onInput: v => { if (n >= 240) setSlope(v * q.v0); }}); ms.button({label: "Sürəti jurnala yaz", kind: "primary", onClick: logRate}); c.cur = ms.slider({label: "Vaxt kursoru", min: 0, max: 100, step: 0.2, value: 60, format: v => (q && n >= 240 ? `${sig(v / 100 * q.tmax)} s` : "—"), onInput: v => { if (n >= 240) setCur(v / 100 * q.tmax); }}); const mr = ms.row(); mr.button({label: "Qalan payı yaz", onClick: markHalf}); mr.button({label: "Toqquşmaları yaz", onClick: logHits});
        const us = ctx.side.section("Naməlum reaksiyanın cavabı"), od = [0, 1, 2].map(v => ({value: v, label: String(v)})); c.m = us.chips({label: "X üzrə tərtib", options: od, value: null, onChange: v => { ans.m = v; }}); c.n = us.chips({label: "Y üzrə tərtib", options: od, value: null, onChange: v => { ans.n = v; }}); c.Ea = us.slider({label: "Aktivləşmə enerjisi Ea", min: 5, max: 20, step: 0.1, value: 12, unit: "kC/mol", digits: 1, onInput: v => { ans.Ea = v; }}); const ur = us.row(); ur.button({label: "Cavabı yoxla", kind: "primary", onClick: check}); ur.button({label: "Başqa reaksiya", onClick: () => { xi = (xi + 1) % UNKNOWN.length; X = unknown(xi); again(); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Pəncərədə disklər həqiqətən toqquşur; mərkəzlər xətti üzrə enerji Ea-dan böyükdürsə, işıq çaxır. Belə toqquşmaların payı e^(−Ea/RT)-yə bərabər çıxır: bu, Arrenius tənliyinin mənasıdır. Pəncərədə məhsulun yerinə dərhal yeni qaz gəlir, buna görə tərkib dəyişmir. Kağızdakı əyri isə v = k[A][B] qanunu ilə hesablanır, vaxtı sürətləndirilib. NO + O₃ və O + O₃ üçün sabitlər real cədvəl qiymətləridir. Xlorla sürət Cl + O₃ mərhələsi ilə təyin olunur, xlorun qatılığı 2·10¹¹ sm⁻³ götürülüb. Naməlum reaksiya uydurmadır, onun tərtibi mürəkkəb mexanizmin nəticəsi sayılır.");
        const chA = ctx.bottom.chart({title: "Arrenius: ln v₀ (eyni qatılıqda) və 1000/T", x: {label: "1000/T, 1/K", min: 2, max: 5.2}, y: {label: "ln v₀"}, series: [{id: "l", color: "#94a3b8"}, {id: "p", color: "#c8441a", type: "dots"}]}), chL = ctx.bottom.chart({title: "Qalan payın loqarifmi: düz xətt birinci tərtibdir", x: {label: "t, s", min: 0}, y: {label: "ln(c/c₀)", min: -3, max: 0}, series: [{id: "l", color: "#1f56a8"}]});
        const table = ctx.bottom.table({columns: ["#", "Reaksiya", "T, K", "1-ci qaz", "2-ci qaz", "v₀, 10¹³ sm⁻³/s", "k, sm³/s", "Qeyd"]}); table.load(arr(sv.rows).filter(x => Array.isArray(x) && x.length === 8));
        function again() { fill(); blank(); c.cat.el.hidden = st.rid !== "o"; us.host.hidden = st.rid !== "x"; analyse(false); }
        let tk = 0, drawn = null; stage.on("overlay", () => { if (++tk % 8) return; const x = r(); read.set("f", gas.hits ? `${fmt(gas.good / gas.hits * 100, 2)} %` : "—"); read.set("th", x.hidden ? "?" : `${fmt(boltz(x, st.T) * 100, 2)} %`); read.set("v", n >= 240 ? sig(slope) : "—"); read.set("o", `${found.a == null ? "?" : fmt(found.a, 2)}; ${found.b == null ? "?" : fmt(found.b, 2)}`); read.set("e", found.Ea == null ? "ən azı 2 temperatur lazımdır" : `${fmt(found.Ea, 1)} kC/mol`); if (n >= 240 && drawn !== q) { drawn = q; chL.axes({max: q.tmax}, {}); chL.set("l", q.b.map((v, i) => [q.t[i], Math.log(Math.max(1e-4, v / q.c0))]).filter(p => p[1] > -3)); } });
        again(); if (!ctx.saved) ctx.hint("Termometri yuxarı çəkin: çaxmalar çoxalır. Sonra narıncı düyməni basın.");
        return {
            save: () => ({...st, xi, rows: table.rows().slice(-50), log, hits}),
            reset() { Object.assign(st, START); for (const k of ["rid", "T", "a", "b"]) c[k].set(st[k]); c.cat.set(false); log = []; hits = []; table.clear(); chL.clear(); ans.m = ans.n = null; c.m.set(null); c.n.set(null); again(); ctx.hint(""); },
            destroy() { flash = []; running = false; },
        };
    },
};
