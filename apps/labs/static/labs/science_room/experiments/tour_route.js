// Turizm · İpək Yolu marşrutu. Əl işi xəritədə qırmızı ip turun yoludur: onu istənilən yerindən tutub yeni şəhərə çəkmək olar.
// Maşın yolu gedir, dəftərdə yorğunluq, yol axtarışının üç üsulu və yerlərin mövsümi yükü görünür.
import * as M from "./tour_route_model.js";
import {STRIP, createScene} from "./tour_route_scene.js";

const START_ORDER = ["shamakhi", "ganja", "sheki"], MIN = M.MASTER;
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const defaults = () => ({order: START_ORDER.slice(), nights: {shamakhi: 0, ganja: 1, sheki: 1}, vehicle: "van", month: 8, group: 12, price: 500, sel: "sheki", byHand: true, helped: "", guess: 5, rows: [], solved: ""});

export default {
    id: "tour_route",
    title: "İpək Yolu marşrutu",
    goal: "Azərbaycan üzrə turu xəritədə qurun: ən qısa dövrəni axtarın, yorğunluğu, mövsümü, yerlərin tutumunu və qrupun zərərsizlik nöqtəsini hesablayın.",
    width: 1200, height: 720,
    tasks: [
        {id: "hand", text: "Ən azı 7 dayanacaqlı turu özünüz düzün: yolunuz ən qısa dövrədən ən çox 5 % uzun olsun və jurnala yazın (bu yerlər üçün 2-opt və optimumdan əvvəl)"},
        {id: "greedy", text: "Ən azı 7 yerdən elə dəst seçin ki, «Ən yaxın qonşu»nun yolu dəqiq optimumdan ən azı 15 % uzun çıxsın; üç üsulun üçünü də işlədin"},
        {id: "rest", text: "Ən azı 6 dayanacaqlı turu elə bölün ki, yorğunluq heç vaxt 45-i keçməsin, məmnunluq ən azı 75 olsun, və jurnala yazın"},
        {id: "season", text: "Eyni (ən azı 5) yeri iki ayda jurnala yazın: birində hansısa yerin tutumu aşılsın, digərində heç biri aşılmasın və məmnunluq ən azı 5 bal artsın"},
        {id: "breakeven", text: "Ən azı 5 dayanacaqlı turun zərərsizlik nöqtəsini özünüz hesablayın: neçə qonaqdan sonra zərər qalmır? Cavabı «Yoxla» ilə təsdiqləyin"},
        {id: "master", text: `Əsl layihə: ən azı ${MIN.stops} dayanacaq, ən çox ${MIN.days} gün, yorğunluq ≤ ${MIN.peak}, məmnunluq ≥ ${MIN.joy}, tutum heç yerdə aşılmır, qiymət ≤ ${MIN.price} ₼, mənfəət gəlirin ən azı 10 %-i — jurnala yazın`},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fmt, fx} = kit, S = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults(); if (saved) load(saved);
        function load(s) {
            if (Array.isArray(s.order)) st.order = M.cleanOrder(s.order);
            const nights = s.nights && typeof s.nights === "object" ? s.nights : {}; st.nights = Object.fromEntries(M.STOPS.map(k => [k, Math.round(num(nights[k], 0, 3, 0))]));
            if (Object.hasOwn(M.VEHICLES, s.vehicle)) st.vehicle = s.vehicle;
            st.month = Math.round(num(s.month, 1, 12, 8)); st.group = Math.round(num(s.group, 1, 60, 12)); st.price = Math.round(num(s.price, 200, 1600, 500)); st.guess = Math.round(num(s.guess, 1, 60, 5));
            if (M.STOPS.includes(s.sel)) st.sel = s.sel; st.byHand = s.byHand === true; st.helped = typeof s.helped === "string" ? s.helped.slice(0, 200) : ""; st.solved = typeof s.solved === "string" ? s.solved.slice(0, 300) : "";
            st.rows = (Array.isArray(s.rows) ? s.rows : []).map(r => r && ({order: M.cleanOrder(r.order), month: Math.round(num(r.month, 1, 12, 1)), vehicle: Object.hasOwn(M.VEHICLES, r.vehicle) ? r.vehicle : "van", km: num(r.km, 0, 9999, 0), days: num(r.days, 0, 99, 0), peak: num(r.peak, 0, 100, 0), joy: num(r.joy, 0, 100, 0), over: num(r.over, 0, 11, 0), shut: num(r.shut, 0, 11, 0), profit: num(r.profit, -1e6, 1e6, 0)})).filter(r => r?.order.length).slice(-30);
        }
        let r, algo = {}, anim = null, pull = null, cardDrag = null, hot = null, hotLeg = -1;
        const key = o => o.slice().sort().join(","), planKey = () => [st.order.join(","), st.order.map(k => st.nights[k] || 0).join(""), st.vehicle, st.month, st.price].join("|");
        let algoKey = "";
        const config = () => ({order: st.order, nights: st.nights, vehicle: st.vehicle, month: st.month, group: st.group, price: st.price});
        function refresh(quiet) {
            r = M.simulate(config()); S.setRoute(r);
            if (algoKey !== key(st.order)) { algo = {}; algoKey = key(st.order); }
            sync(); if (!quiet) ctx.changed();
        }
        /** Əl ilə dəyişiklik: ardıcıllıq artıq istifadəçinindir. */
        function setOrder(order, sel) { stopAnim(); st.order = M.cleanOrder(order); st.byHand = true; if (sel) st.sel = sel; ctx.hint(""); refresh(); }
        const put = (id, i) => { const o = st.order.filter(k => k !== id), was = st.order.indexOf(id); o.splice(Math.max(0, was >= 0 && was < i ? i - 1 : i), 0, id); setOrder(o, id); ctx.sound?.play("pop"); };
        function removeStop(id) { setOrder(st.order.filter(k => k !== id)); ctx.sound?.play("whoosh", {volume: 0.4}); }
        const toggleStop = id => (st.order.includes(id) ? removeStop(id) : put(id, st.order.length));
        function setNights(id, n) { st.nights[id] = (n + 4) % 4; st.sel = id; ctx.sound?.play("tick"); refresh(); }

        // ── üç üsul ───────────────────────────────────────────────
        function stopAnim() { anim = null; }
        function runAlgo(kind) {
            if (st.order.length < 4) { ctx.toast("Müqayisə üçün ən azı 4 dayanacaq seçin.", {kind: "warn"}); return; }
            stopAnim(); const set = st.order.slice(); let frames = [];
            if (kind === "nn") { const o = M.nearest(set); algo.nn = M.tourKm(o); frames = o.map((_, i) => o.slice(0, i + 1)); }
            else if (kind === "opt") { const t = M.twoOpt(set); algo.opt = M.tourKm(t.order); frames = [set, ...t.steps.map(q => q.order)]; st.helped = key(set); if (!t.steps.length) ctx.toast("2-opt heç bir çarpaz tapmadı: bu yolu iki kəsiklə qısaltmaq olmur.", {}); }
            else { const o = M.exact(set); algo.exact = M.tourKm(o); frames = [o]; st.helped = key(set); ctx.toast(`${set.length} yer üçün ${M.tours(set.length).toLocaleString("en-US").replace(/,/g, " ")} fərqli dövrə var; dinamik proqramlaşdırma ən qısasını tapdı.`, {kind: "ok"}); }
            st.byHand = false; anim = {frames, i: 0, t: 0, each: kind === "opt" ? 0.55 : 0.22}; step(); ctx.sound?.play("click");
            if (algo.nn && algo.opt && algo.exact) { const gap = algo.nn / algo.exact - 1; if (set.length >= 7 && gap >= M.GREED) { ctx.complete?.("greedy"); ctx.sound?.play("ding"); } else ctx.toast(`«Ən yaxın qonşu» optimumdan ${fmt(100 * gap, 1)} % uzundur (${set.length} yer).`, {}); }
        }
        function step() { st.order = anim.frames[anim.i].slice(); r = M.simulate(config()); S.setRoute(r); if (++anim.i >= anim.frames.length) { anim = null; refresh(); ctx.sound?.play("ding", {volume: 0.5}); } else ctx.sound?.play("tick", {pitch: 0.8 + anim.i * 0.05}); }

        function record() {
            if (anim) return; if (r.order.length < 2) { ctx.toast("Əvvəlcə ən azı 2 dayanacaq seçin.", {kind: "warn"}); return; }
            st.rows.push({order: r.order.slice(), month: st.month, vehicle: st.vehicle, km: r.km, days: r.days, peak: r.peak, joy: r.joy, over: r.over.length, shut: r.shut.length, profit: r.profit}); if (st.rows.length > 30) st.rows.shift();
            showRows(); ctx.sound?.play("click"); let ok = false; const done = id => { ctx.complete?.(id); ok = true; };
            if (M.handOk(r.order, st.byHand && st.helped !== key(r.order))) done("hand");
            else if (r.order.length >= 7 && st.byHand && st.helped === key(r.order) && M.handOk(r.order, true)) ctx.toast("Bu yerlər üçün cavabı artıq kompüter göstərib. Bir yeri dəyişin və özünüz düzün.", {});
            if (M.restOk(r)) done("rest"); if (M.seasonShown(st.rows)) done("season"); if (M.masterOk(r)) done("master");
            if (ok) ctx.sound?.play("ding"); ctx.announce(`${r.order.length} dayanacaq, ${Math.round(r.km)} kilometr, məmnunluq ${Math.round(r.joy)}`); ctx.changed();
        }
        function check() {
            const n = M.breakEven(r);
            if (r.order.length < 5) { ctx.toast("Tapşırıq üçün ən azı 5 dayanacaq lazımdır.", {kind: "warn"}); return; }
            if (n == null) { ctx.toast("Bu qiymətlə hər əlavə qonaq da zərər gətirir: qiymət bir qonağın xərcindən böyük olmalıdır.", {kind: "warn"}); ctx.sound?.play("error"); return; }
            if (st.guess === n) { st.solved = planKey(); ctx.complete?.("breakeven"); ctx.sound?.play("ding"); ctx.toast(`Düzdür: ${n} qonaqdan başlayaraq zərər yoxdur. Mənfəət qrafiki aşağıda açıldı.`, {kind: "ok"}); sync(); ctx.changed(); }
            else { ctx.sound?.play("error"); ctx.toast("Düz deyil. Sabit xərci (qiymət − bir qonağın xərci) fərqinə bölün və yuxarı yuvarlaqlaşdırın; ikinci maşın lazımdırsa, sabit xərc artır.", {kind: "warn"}); }
        }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", dt => { if (anim && (anim.t += dt) > anim.each) { anim.t = 0; step(); } S.advance(dt); const p = stage.pointer; if (!pull && !cardDrag) { hot = p.inside ? S.pinAt(p) : null; hotLeg = p.inside && !hot ? S.legAt(p) : -1; } });
        stage.on("background", g => {
            g.drawImage(S.back, 0, 0, 1200, 720); S.drawRoute(g, stage.time, pull, hotLeg); S.drawPins(g, st, hot); if (!anim) S.drawCar(g, st.vehicle, stage.time);
            S.drawBook(g, r, {...st, km: r.km}, algo); S.drawStrip(g, r, st, cardDrag);
            if (pull?.over && pull.over !== pull.a && pull.over !== pull.b) draw.tag(g, `Bura çək: ${M.NODES[pull.over].name}`, pull.x, pull.y - 38, {bg: "rgba(31,106,109,.95)", color: "#fff"});
        });
        // sancaqlar: kliklə seçilir və tura düşür
        stage.add({z: 5, cursor: "pointer", hit: p => !!S.pinAt(p) || S.nearNax(p), onClick(p) {
            if (S.nearNax(p)) { ctx.toast("Naxçıvana materikdən birbaşa quru yol yoxdur, Bakıdan təyyarə ilə gedilir. Ona görə avtomobil turuna daxil deyil.", {}); return; }
            const id = S.pinAt(p); if (id === M.START || !id) { ctx.toast("Tur həmişə Bakıdan başlayır və Bakıda bitir.", {}); return; }
            if (anim) return; if (st.order.includes(id)) { st.sel = id; sync(); } else put(id, st.order.length);
        }});
        // ip: istənilən gedişin ortasından tutub yeni yerə çəkmək
        stage.add({z: 4, cursor: "grab", hit: p => !anim && !S.pinAt(p) && S.legAt(p) >= 0, onPointerDown(p) {
            const i = S.legAt(p), ids = [M.START, ...st.order, M.START]; if (i < 0) return null; pull = {i, x: p.x, y: p.y, over: null, a: ids[i], b: ids[i + 1]}; ctx.sound?.play("tick");
            return {move(q) { pull.x = q.x; pull.y = q.y; const o = S.pinAt(q, 30); pull.over = o && o !== M.START ? o : null; hot = pull.over; }, up() { const q = pull; pull = null; if (q.over && q.over !== q.a && q.over !== q.b) put(q.over, q.i); else ctx.sound?.play("drop", {volume: 0.5}); }};
        }});
        // kartlar: sağa-sola — ardıcıllıq, yuxarı — çıxarmaq, aylar — gecələr
        const cardAt = p => { const n = st.order.length, i = Math.floor((p.x - S.cardX(0, n)) / S.cardW(n)); return p.y > STRIP.y && p.y < STRIP.y + STRIP.h && i >= 0 && i < n ? i : -1; };
        stage.add({z: 6, cursor: "grab", hit: p => !anim && cardAt(p) >= 0, onPointerDown(p) {
            const id = st.order[cardAt(p)]; let moved = false; const x0 = p.x, y0 = p.y;
            return {move(q) { if (!moved && Math.hypot(q.x - x0, q.y - y0) < 7) return; moved = true; cardDrag = {id, x: q.x, y: Math.max(q.y, 440)};
                const n = st.order.length, at = st.order.indexOf(id), to = fx.clamp(Math.floor((q.x - S.cardX(0, n)) / S.cardW(n)), 0, n - 1); if (q.y > STRIP.y - 40 && to !== at) { const o = st.order.filter(k => k !== id); o.splice(to, 0, id); setOrder(o, id); ctx.sound?.play("tick"); } },
            up(q) { cardDrag = null; if (moved) { if (q.y < STRIP.y - 40) removeStop(id); } else if (y0 > STRIP.y + 60) setNights(id, (st.nights[id] || 0) + 1); else { st.sel = id; sync(); } }};
        }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "km", label: "Yol", unit: "km", digits: 0, color: "#b8322a"}, {id: "days", label: "Müddət", color: "#2f3f74"}, {id: "hours", label: "Sükan arxasında", unit: "saat", digits: 1, color: "#b57a1e"}, {id: "peak", label: "Ən çox yorğunluq", digits: 0, color: "#b8322a"},
            {id: "joy", label: "Məmnunluq (0–100)", digits: 0, color: "#3f7f4c"}, {id: "over", label: "Tutumu aşan yer", color: "#b8322a"}, {id: "fixed", label: "Sabit xərc (indiki qrup)", unit: "₼", digits: 0, color: "#1f6a6d"}, {id: "each", label: "Bir qonağın xərci", unit: "₼", digits: 0, color: "#1f6a6d"}, {id: "profit", label: "Mənfəət", unit: "₼", digits: 0, wide: true, color: "#3f7f4c"},
        ]);
        const plan = ctx.side.section("Tur");
        plan.button({label: "Jurnala yaz", kind: "primary", onClick: record});
        const monthS = plan.slider({label: "Ay", min: 1, max: 12, step: 1, value: st.month, format: v => M.MONTHS[v - 1], onInput: v => { st.month = v; refresh(); }});
        const vehC = plan.chips({label: "Nəqliyyat", value: st.vehicle, options: Object.entries(M.VEHICLES).map(([value, v]) => ({value, label: `${v.name}, ${v.seats} yer`})), onChange: v => { st.vehicle = v; refresh(); }});
        const algoP = ctx.side.section("Ən qısa dövrə"), ar = algoP.row();
        ar.button({label: "Ən yaxın qonşu", onClick: () => runAlgo("nn")}); ar.button({label: "2-opt", onClick: () => runAlgo("opt")}); algoP.button({label: "Dəqiq optimum", onClick: () => runAlgo("exact")});
        const stopP = ctx.side.section("Dayanacaq");
        const selC = stopP.chips({label: "Yer", value: st.sel, options: M.STOPS.map(k => ({value: k, label: M.NODES[k].name})), onChange: v => { st.sel = v; sync(); }});
        const addB = stopP.button({label: "Tura əlavə et", onClick: () => !anim && toggleStop(st.sel)}), sr = stopP.row();
        const shift = d => { const i = st.order.indexOf(st.sel), j = i + d; if (anim || i < 0 || j < 0 || j >= st.order.length) return; const o = st.order.slice(); [o[i], o[j]] = [o[j], o[i]]; setOrder(o); };
        const befB = sr.button({label: "Əvvələ", onClick: () => shift(-1)}), aftB = sr.button({label: "Sonraya", onClick: () => shift(1)});
        const nightS = stopP.slider({label: "Gecələr", min: 0, max: 3, step: 1, value: 0, digits: 0, onInput: v => { st.nights[st.sel] = v; refresh(); }});
        const money = ctx.side.section("Qrup və qiymət");
        const groupS = money.slider({label: "Qonaqlar", min: 1, max: 60, step: 1, value: st.group, unit: "nəfər", digits: 0, onInput: v => { st.group = v; refresh(); }});
        const priceS = money.slider({label: "Turun qiyməti", min: 200, max: 1600, step: 10, value: st.price, unit: "₼", digits: 0, onInput: v => { st.price = v; refresh(); }});
        const guessS = money.slider({label: "Mənim hesabım: zərərsizlik", min: 1, max: 60, step: 1, value: st.guess, unit: "qonaq", digits: 0, onInput: v => { st.guess = v; }, onChange: () => ctx.changed()});
        money.button({label: "Yoxla", onClick: check});
        ctx.side.section("Necə işləyir").note("Məsafələr yuvarlaqlaşdırılmış tədris qiymətləridir, xəritə sxematikdir. Orta sürət: magistral 80, adi yol 65, dağ yolu 35 km/saat; iri maşın bir az yavaşdır, avtobus Lahıc və Xınalığa çıxa bilmir (cip, 15 ₼). Yorğunluq saatda 5 bal, gündə 4 saatdan sonra 9 bal, baxışda 2,5 bal artır, 10 saatdan sonra 1,5 dəfə tezləşir; hər gecə 35 %-i qalır. Gün 13 saatı keçəndə gecələmə məcburidir. Tutum Sifuentes üsulu ilədir: (sahə / bir nəfərə düşən sahə) · (açıq saat / baxış saatı) · düzəliş əmsalı. Məmnunluq = hava · yorğunluq · sıxlıq əmsallarının cazibə ilə çəkili ortası; yerlərin sayı artdıqca artım azalır. Axın, tutum və qiymətlər uydurmadır.");

        const chart = ctx.bottom.chart({title: "Qonaqların sayı və mənfəət (hesabınız düz çıxanda açılır)", x: {label: "qonaq", min: 0, max: 60}, y: {label: "mənfəət, ₼"}, series: [{id: "p", color: "#1f6a6d"}]});
        const chart2 = ctx.bottom.chart({title: "Jurnaldan: ay və məmnunluq (qırmızı: tutum aşılıb)", x: {label: "ay", min: 1, max: 12}, y: {label: "məmnunluq", min: 0, max: 100}, series: [{id: "bad", color: "#b8322a", type: "dots"}, {id: "ok", color: "#3f7f4c", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Dayanacaqlar", "Ay", "Nəqliyyat", "Yol, km", "Gün", "Yorğunluq", "Məmnunluq", "Tutum", "Mənfəət, ₼"], empty: "Jurnal boşdur: turu qurub «Jurnala yaz» basın."});
        function showRows() {
            table.clear(); for (const q of st.rows) table.add([q.order.map(k => M.NODES[k].name).join(" → "), M.MONTHS[q.month - 1], M.VEHICLES[q.vehicle].name, fmt(q.km, 0), q.days, fmt(q.peak, 0), fmt(q.joy, 0), q.over ? `${q.over} yerdə aşılıb` : q.shut ? "yol bağlıdır" : "normal", fmt(q.profit, 0).replace("-", "−")]);
            const bad = q => q.over > 0 || q.shut > 0; chart2.set("bad", st.rows.filter(bad).map(q => [q.month, q.joy])); chart2.set("ok", st.rows.filter(q => !bad(q)).map(q => [q.month, q.joy]));
        }
        function sync() {
            const has = r.order.length > 0; read.set("km", r.km); read.set("days", has ? `${r.days} gün, ${r.nights} gecə` : "—"); read.set("hours", r.hours); read.set("peak", r.peak); read.set("joy", r.joy); read.set("over", r.shut.length ? `${M.NODES[r.shut[0]].name}: yol bağlı` : r.over.length ? r.over.map(k => M.NODES[k].name).join(", ") : "yoxdur");
            read.set("fixed", r.fixed); read.set("each", r.each); read.set("profit", `${fmt(r.profit, 0).replace("-", "−")} ₼`);
            monthS.set(st.month); vehC.set(st.vehicle); selC.set(st.sel); groupS.set(st.group); priceS.set(st.price); guessS.set(st.guess); nightS.set(st.nights[st.sel] || 0);
            const i = st.order.indexOf(st.sel); addB.setLabel(i >= 0 ? "Turdan çıxar" : "Tura əlavə et"); befB.disable(i <= 0); aftB.disable(i < 0 || i === st.order.length - 1); nightS.disable(i < 0);
            if (st.solved && st.solved === planKey()) { const pts = Array.from({length: 60}, (_, k) => [k + 1, r.profitFor(k + 1)]), v = pts.map(q => q[1]); chart.axes(null, {min: Math.min(0, ...v), max: Math.max(1, ...v)}); chart.set("p", pts); chart.guides([{y: 0}, {x: M.breakEven(r), color: "#b8322a"}]); } else { chart.set("p", []); chart.guides([]); }
        }
        refresh(true); showRows();
        if (!ctx.saved) ctx.hint("Qırmızı ipi ortasından tutub başqa şəhərə çəkin: o yer turun dayanacağı olacaq.");
        return {
            save: () => ({order: st.order, nights: st.nights, vehicle: st.vehicle, month: st.month, group: st.group, price: st.price, sel: st.sel, byHand: st.byHand, helped: st.helped, guess: st.guess, solved: st.solved, rows: st.rows}),
            reset() { stopAnim(); Object.assign(st, defaults()); algo = {}; algoKey = ""; S.restart(); refresh(true); showRows(); },
            destroy() { stopAnim(); },
        };
    },
};
