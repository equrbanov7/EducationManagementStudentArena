// İqtisadiyyat · Canlı bazar. 24 alıcı, 24 satıcı və nar yeşikləri: hamı yalnız öz dəyərini / xərcini bilir,
// amma sövdələşmələr tarazlıq qiymətinə yığılır. Lövhədə tələb–təklif, faydalar və itki eyni anda qurulur.
// «Mənim köşküm» rejimində istifadəçi tək satıcıdır: qiymət lövhəsini relsdə çəkib ən böyük mənfəəti axtarır.
import * as M from "./market_model.js";
import {MONO, SCENE_W, createDraw, monoPrice, monoY} from "./market_draw.js";
import {BOARD, X, Y, createBoard, pAt, qAt} from "./market_board.js";
import {createCrowd} from "./market_crowd.js";
import {nth} from "../shared/nth.js";

const MARK0 = {q: 6, p: 4.6};
const DAY = 13;                                            // günün uzunluğu, s

export default {
    id: "market",
    title: "Canlı bazar",
    goal: "Tarazlıq qiymətinin heç kimin göstərişi olmadan necə yarandığını görün, vergi, tavan və şokların alıcıya, satıcıya və ümumi faydaya təsirini manatla ölçün.",
    width: 1200, height: 720,
    tasks: [
        {id: "equilibrium", text: "Bazar açılmazdan əvvəl proqnoz nişanını lövhədə yerinə çəkin: 3-cü gündən sonra orta qiymət proqnozdan ən çox 0,10 ₼, miqdar ən çox 1 yeşik fərqlənsin"},
        {id: "shocks", text: "İki şoku jurnala yazın (3-cü gün və sonra): birində qiymət də, satış da artsın, digərində qiymət artsın, satış azalsın"},
        {id: "shortage", text: "Tavan qiymət qoyub ən azı 6 nəfərlik növbə yaradın və günü jurnala yazın"},
        {id: "incidence", text: "Ən azı 0,50 ₼ vergini iki fərqli elastiklikdə sınayın və jurnalda alıcının vergi payının ən azı 20 % fərqləndiyini göstərin"},
        {id: "deadweight", text: "Eyni bazarda vergini 2 dəfə artırın (məsələn, 0,60 → 1,20 ₼) və itkinin 2 dəfədən xeyli çox — təxminən 4 dəfə — böyüdüyünü jurnalda sübut edin"},
        {id: "monopoly", text: "«Mənim köşküm»: tələbi bilmədən, yalnız qiyməti dəyişib satışı izləyərək ən böyük mənfəətin ən azı 98 %-ni qazanın (ən azı 3 fərqli qiymət sınayın)"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, draw, fmt} = kit;
        const saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const D = createDraw(kit), board = createBoard(kit);
        const crowd = createCrowd({D, stage, kit, sound: ctx.sound});
        const st = {mode: saved.mode === "mono" ? "mono" : "market", phase: "closed", clock: 0, fill: 0, night: 0, history: [], last: null, stale: false,
            price: Number.isFinite(saved.price) ? fx.clamp(M.round2(saved.price), 1, 5) : 4.5, sold: 0, tries: [], reveal: false, pinned: null};
        const mark = {...MARK0, touched: false, valid: false};
        if (Number.isFinite(saved.mark?.q) && Number.isFinite(saved.mark?.p)) Object.assign(mark, {q: fx.clamp(Math.round(saved.mark.q), 1, 23), p: fx.clamp(M.round2(saved.mark.p), 0.5, 6), touched: true, valid: true});
        let policy = M.cleanPolicy(saved.policy);
        let seed = 20261;
        let market = M.createMarket(policy, M.seeded(seed));
        const cleanRow = r => (r && Number.isFinite(r.day) && Number.isFinite(r.q) && Number.isFinite(r.pb) && Number.isFinite(r.ps) && Number.isFinite(r.loss)
            ? {policy: M.cleanPolicy(r.policy), day: r.day, q: r.q, pb: r.pb, ps: r.ps, loss: r.loss, shortage: Number(r.shortage) || 0} : null);
        let rows = Array.isArray(saved.rows) ? saved.rows.map(cleanRow).filter(Boolean).slice(-40) : [];
        if (Array.isArray(saved.tries)) st.tries = saved.tries.filter(t => Number.isFinite(t?.p) && t.p >= 1 && t.p <= 5).slice(-40).map(t => ({p: M.round2(t.p), q: M.monopolySales(t.p), profit: M.monopolyProfit(t.p)}));
        const bestTry = () => st.tries.reduce((b, t) => Math.max(b, t.profit), -Infinity);
        const TOP = M.bestMonopoly().profit;
        const solved = () => new Set(st.tries.map(t => t.p)).size >= 3 && bestTry() >= 0.98 * TOP;
        st.reveal = solved();

        // ── bazarın gedişi ─────────────────────────────────────────────
        function newMarket() {
            market = M.createMarket(policy, M.seeded(++seed));
            st.last = null; st.fill = 0; st.night = 0; st.clock = 0; st.history = [];
            crowd.clear(); refreshCharts();
        }
        function openMarket() {
            if (st.mode === "mono") { monoDay(); return; }
            if (st.phase !== "closed") return;
            if (!mark.touched) ctx.hint("Proqnoz qoymadan da baxmaq olar. Qiymət günbəgün hara yığılır?"); else ctx.hint("");
            mark.valid = mark.touched && market.day === 0;
            startDay(); ctx.sound?.play("ding", {volume: 0.5}); labels();
        }
        function closeMarket() { st.phase = "closed"; newMarket(); crowd.scatter(); labels(); }
        function startDay() { market.startDay(); crowd.morning(); Object.assign(st, {phase: "day", clock: 0, fill: 0, night: 0}); }
        function endDay(instant) {
            const s = market.summary();
            st.last = {...s, policy: {...policy}}; st.phase = "evening"; st.clock = 0;
            crowd.evening(market); if (instant) crowd.buyers.forEach(b => { if (b.mode === "leave") b.gone = true; });
            logDay(s);
            if (s.shortage >= 1) ctx.sound?.play("thud", {volume: 0.4});
            checkForecast(s);
        }
        function logDay(s) { st.history.push({day: s.day, p: s.tag, trades: market.trades.map(t => t.tag)}); if (st.history.length > 30) st.history.shift(); refreshCharts(); }
        function checkForecast(s) {
            if (!mark.valid || s.day < 3 || s.tag == null) return;
            const dp = Math.abs(s.tag - mark.p), dq = Math.abs(s.q - mark.q);
            if (dp <= 0.1 + 1e-9 && dq <= 1) { ctx.complete?.("equilibrium"); ctx.sound?.play("ding"); mark.valid = false; }
            else if (s.day === 4) ctx.toast(`Proqnoz: qiymətdə ${fmt(dp, 2)} ₼, miqdarda ${fmt(dq, 0)} yeşik fərq var. Əyrilərin kəsişməsinə baxın, «Yenidən başla» basıb nişanı düzəldin.`, {kind: "warn"});
        }
        function skipDays(n = 5) {
            if (st.mode === "mono") return;
            if (st.phase === "closed") { mark.valid = mark.touched && market.day === 0; labels("day"); }
            for (let i = 0; i < n; i++) {
                const open = i === 0 && st.phase === "day";
                const s = open ? market.finishDay() : market.runDay();
                if (i < n - 1) { logDay(s); checkForecast(s); }
            }
            market.trades.forEach(t => { t.at = -9; });
            endDay(true); st.phase = "evening"; ctx.hint(""); labels(); ctx.sound?.play("whoosh", {volume: 0.6});
        }
        function setPolicy(patch) {
            policy = M.cleanPolicy({...policy, ...patch});
            const running = st.phase !== "closed";
            newMarket();
            mark.valid = false;
            if (running) startDay(); else crowd.scatter();
            syncPanel(); ctx.changed();
        }
        function record() {
            if (st.mode === "mono") { ctx.toast("Köşkdə hər günün nəticəsi cədvələ özü yazılır.", {}); return; }
            const s = st.last;
            if (!s || s.q === 0) { ctx.toast("Əvvəlcə bazarı açın və günün sonunu gözləyin.", {kind: "warn"}); return; }
            rows.push({policy: s.policy, day: s.day, q: s.q, pb: s.pb, ps: s.ps, loss: s.loss, shortage: s.shortage});
            if (rows.length > 40) rows.shift();
            showRows(); ctx.changed(); ctx.sound?.play("click");
            if (s.shortage >= 6) ctx.complete?.("shortage");
            if (M.shocksShown(rows)) ctx.complete?.("shocks");
            if (M.incidenceShown(rows)) ctx.complete?.("incidence");
            if (M.squareLawShown(rows)) ctx.complete?.("deadweight");
            if (s.day < 3) ctx.toast("Yazıldı, amma tacirlər hələ qiyməti öyrənir: müqayisə üçün 3-cü gün və sonrası dəqiqdir.", {});
            else ctx.announce(`${nth(s.day)} gün: ${s.q} yeşik, orta qiymət ${fmt(s.pb, 2)} manat`);
        }

        // ── tək köşk ──────────────────────────────────────────────────
        const order = M.curves(M.DEFAULTS).values;
        function monoDay() {
            if (crowd.mono.active) return;
            ctx.hint(""); st.sold = 0; st.dayPrice = st.price;
            crowd.monoStart(i => order[i] >= st.dayPrice - 1e-9); labels();
        }
        function monoEnd(q) {
            const p = st.dayPrice, before = bestTry(), profit = M.monopolyProfit(p);
            st.tries.push({p, q, profit}); if (st.tries.length > 40) st.tries.shift();
            showRows(); refreshCharts(); labels(); ctx.changed();
            if (profit > before) ctx.sound?.play("ding", {volume: 0.6}); else ctx.sound?.play("tick");
            if (!st.reveal && solved()) { st.reveal = true; ctx.complete?.("monopoly"); ctx.toast("Tapdınız! Lövhədə gizli tələb və marjinal gəlir açıldı: ən yaxşı nöqtə marjinal gəlirin xərcə bərabər olduğu yerdir.", {kind: "ok"}); }
        }
        const setPrice = v => { st.price = M.round2(fx.clamp(Math.round(v * 20) / 20, 1, 5)); priceSlider.set(st.price); };
        function setMode(mode) { st.mode = mode; crowd.clear(); if (mode === "mono") { st.phase = "closed"; newMarket(); crowd.scatter(); if (!st.tries.length) ctx.hint("Qiymət lövhəsini relsdə çəkin, sonra «Günü başlat» basın."); } else ctx.hint(""); syncPanel(); ctx.changed(); }

        // ── səhnə ─────────────────────────────────────────────────────
        const view = () => (st.mode === "mono" ? null : st.last && st.phase !== "day" ? st.last : market.trades.length ? M.welfare(policy, market.trades) : null);
        stage.on("update", (dt, real) => {
            if (!dt) return;
            if (st.mode === "mono") {
                crowd.monoUpdate(dt, n => { st.sold = n; ctx.sound?.play("clink", {volume: 0.35, pitch: 0.8 + n * 0.02}); }, monoEnd);
                return;
            }
            crowd.update(dt, market, tr => { tr.at = stage.time; ctx.sound?.play("clink", {volume: 0.3, pitch: 0.7 + tr.tag * 0.1}); });
            if (st.phase === "closed") return;
            st.clock += dt;
            if (st.phase === "day") { if (st.clock > 1.5 && (!market.possible() || st.clock > DAY + 3)) endDay(); }
            else {
                st.fill = Math.min(1, st.clock / 0.9);
                st.night = fx.clamp((st.clock - 2) / 0.9, 0, 1);
                if (st.clock > 3.8) startDay();
            }
        });
        stage.on("background", g => {
            g.fillStyle = "#c9a878"; g.fillRect(0, 0, stage.W, stage.H);
            g.drawImage(D.back, 0, 0, 20, 1440, SCENE_W - 2, 0, stage.W - SCENE_W + 2, stage.H);
            if (st.mode === "mono") { crowd.drawMono(g, stage.time); return; }
            crowd.drawMarket(g, market, {running: st.phase !== "closed", t: stage.time});
            D.light(g, st.phase === "day" ? Math.min(1, st.clock / DAY) : st.phase === "closed" ? 0.2 : 1, st.night, stage.time);
        });
        const inScene = {z: 10};
        stage.add({...inScene, draw(g) {
            if (st.mode === "mono") board.mono(g, {tries: st.tries, price: crowd.mono.active ? st.dayPrice : st.price, sold: st.sold, reveal: st.reveal, best: bestTry(), t: stage.time});
            else board.market(g, {policy, trades: market.trades, predict: mark, fill: st.fill, money: view(), closed: st.phase === "evening", handle: limitHover, hoverMark: markHover, t: stage.time});
        }});
        // gün lövhəsi, növbə yazısı, seçilmiş adamın kartı
        stage.add({z: 12, draw(g) {
            if (st.mode === "mono") return;
            if (st.phase !== "closed") {
                draw.tag(g, `${market.day}-ci gün`.replace(/(\d+)-ci/, (_, n) => ordinal(Number(n))), 64, 28, {size: 16, bg: "rgba(52,30,14,.9)", color: "#ffedcb"});
                const k = st.phase === "day" ? Math.min(1, st.clock / DAY) : 1;
                g.fillStyle = "rgba(52,30,14,.45)"; draw.roundRect(g, 20, 48, 90, 6, 3); g.fill();
                g.fillStyle = "#ffd27a"; draw.roundRect(g, 20, 48, Math.max(6, 90 * k), 6, 3); g.fill();
            }
            if (st.phase === "evening" && st.last) {
                const s = st.last;
                const text = s.shortage ? `Növbə: ${s.shortage} nəfər bu qiymətə almaq istəyir, mal isə yoxdur` : s.glut ? `${s.glut} yeşik nar satılmadı: alıcı çatmır` : "";
                if (text) draw.tag(g, text, 372, 704, {size: 15, bg: "rgba(110,24,20,.94)", color: "#fff1ea"});
            }
            const who = (stage.pointer.inside && crowd.at(stage.pointer, market)) || st.pinned;
            if (who) card(g, who);
        }});
        function ordinal(n) {
            const last = n % 10, tens = n % 100;
            const end = [10, 30].includes(tens) || last === 9 ? "cu" : tens === 40 || tens === 60 || last === 6 ? "cı" : tens === 90 ? "cı" : [3, 4].includes(last) ? "cü" : "ci";
            return `${n}-${end}`;
        }
        function card(g, who) {
            const buyer = who.kind === "buyer", a = buyer ? market.buyers[who.i] : market.sellers[who.i];
            const l1 = buyer ? `Dəyəri: ${fmt(a.v, 2)} ₼/kq` : `Xərci: ${fmt(a.c, 2)} ₼/kq`, l2 = buyer ? "bundan baha almaz" : "bundan ucuz satmaz";
            g.font = draw.font(14, 800);
            const w = Math.max(g.measureText(l1).width, 124) + 22, x = fx.clamp(who.x - w / 2, 6, SCENE_W - w - 6), y = Math.max(8, who.y - 52);
            g.fillStyle = buyer ? "rgba(22,62,94,.95)" : "rgba(108,62,14,.95)"; draw.roundRect(g, x, y, w, 46, 9); g.fill();
            g.fillStyle = "#ffffff"; g.textAlign = "left"; g.fillText(l1, x + 11, y + 19);
            g.font = draw.font(13, 600); g.fillStyle = "#e9eef2"; g.fillText(l2, x + 11, y + 37);
        }
        stage.add({z: 5, cursor: "help", hit: p => st.mode === "market" && !!crowd.at(p, market), onClick: p => { st.pinned = null; const w = crowd.at(p, market); if (w) { st.pinned = w; pinT = 2.5; } },
            update(dt) { if (pinT > 0 && (pinT -= dt) <= 0) st.pinned = null; }});
        let pinT = 0;
        // açılış düyməsi
        const GATE = {x: 374, y: 676, w: 236, h: 54};
        stage.add({z: 14,
            hit: p => gateOn() && Math.abs(p.x - GATE.x) < GATE.w / 2 && Math.abs(p.y - GATE.y) < GATE.h / 2,
            onClick: openMarket,
            draw(g, s, {hovered}) {
                if (!gateOn()) return;
                const k = 1 + Math.sin(stage.time * 3) * 0.015 + (hovered ? 0.03 : 0);
                g.translate(GATE.x, GATE.y); g.scale(k, k);
                g.fillStyle = "rgba(60,30,10,.35)"; draw.roundRect(g, -GATE.w / 2 + 3, -GATE.h / 2 + 5, GATE.w, GATE.h, 27); g.fill();
                g.fillStyle = hovered ? "#c4352f" : "#a92a27"; draw.roundRect(g, -GATE.w / 2, -GATE.h / 2, GATE.w, GATE.h, 27); g.fill();
                g.strokeStyle = "#ffe2b0"; g.lineWidth = 2.5; g.stroke();
                g.fillStyle = "#fff7e6"; g.font = draw.font(20, 800); g.textAlign = "center"; g.fillText(st.mode === "mono" ? "Günü başlat" : "Bazarı aç", 0, 7);
            }});
        const gateOn = () => (st.mode === "mono" ? !crowd.mono.active : st.phase === "closed");
        // proqnoz nişanı
        let markHover = false, limitHover = false;
        stage.add({z: 20, cursor: "grab",
            hit: p => st.mode === "market" && Math.hypot(p.x - X(mark.q), p.y - Y(mark.p)) < 25,
            onPointerDown() {
                markHover = true;
                if (market.day > 0) ctx.toast("Bazar artıq işləyir: bu proqnoz yalnız «Yenidən başla»dan sonra sayılacaq.", {});
                return {move: p => setMark(qAt(p.x), pAt(p.y)), up() { markHover = false; if (market.day === 0) ctx.hint("İndi «Bazarı aç» basın və qiymətin hara yığıldığına baxın."); ctx.changed(); }};
            }});
        function setMark(q, p) { Object.assign(mark, {q: fx.clamp(Math.round(q), 1, 23), p: M.round2(fx.clamp(p, 0.5, 6)), touched: true}); mark.valid = market.day === 0; markQ.set(mark.q); markP.set(mark.p); }
        // tavan / döşəmə xəttinin dəstəyi
        stage.add({z: 21, cursor: "ns-resize",
            hit: p => st.mode === "market" && (policy.ceiling ?? policy.floor) != null && Math.abs(p.x - BOARD.R + 10) < 26 && Math.abs(p.y - Y(policy.ceiling ?? policy.floor)) < 19,
            onPointerDown() {
                limitHover = true; let v = policy.ceiling ?? policy.floor;
                const key = policy.ceiling != null ? "ceiling" : "floor";
                return {move(p) { v = M.round2(fx.clamp(Math.round(pAt(p.y) * 20) / 20, 1, 5)); policy = {...policy, [key]: v}; limitSlider.set(v); market.setPolicy(policy); }, up() { limitHover = false; setPolicy({[key]: v}); }};
            }});
        let railOn = false;
        stage.add({z: 22, cursor: "ns-resize",
            hit: p => st.mode === "mono" && Math.abs(p.x - MONO.railX) < 68 && Math.abs(p.y - monoY(st.price)) < 34,
            onPointerDown(p) { railOn = true; const off = p.y - monoY(st.price); return {move: q => setPrice(monoPrice(q.y - off)), up() { railOn = false; ctx.sound?.play("tick"); ctx.changed(); }}; },
            draw(g, s, {hovered}) { if (st.mode === "mono") D.priceRail(g, st.price, {hovered, active: railOn}); }});

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "p", label: "Orta qiymət", unit: "₼/kq", digits: 2, color: "#b3202c"}, {id: "q", label: "Satılıb", unit: "yeşik", digits: 0, color: "#2563eb"},
            {id: "pb", label: "Alıcı verir", unit: "₼/kq", digits: 2, color: "#2563eb"}, {id: "ps", label: "Satıcı alır", unit: "₼/kq", digits: 2, color: "#c77d13"},
            {id: "gap", label: "Növbə / qalıq", digits: 0, color: "#dc2626"}, {id: "loss", label: "İtirilmiş fayda", unit: "₼", digits: 0, color: "#dc2626"},
        ]);
        const run = ctx.side.section("Bazar");
        const modeChips = run.chips({label: "Rejim", value: st.mode, options: [{value: "market", label: "Bütün bazar"}, {value: "mono", label: "Mənim köşküm"}], onChange: setMode});
        const r1 = run.row();
        const openBtn = r1.button({label: "Bazarı aç", kind: "primary", onClick: () => (st.mode === "market" && st.phase !== "closed" ? closeMarket() : openMarket())});
        const skipBtn = r1.button({label: "5 günü tez keçir", onClick: () => skipDays(5)});
        const recBtn = run.button({label: "Jurnala yaz", onClick: record});
        const guess = ctx.side.section("Proqnoz");
        const markP = guess.slider({label: "Proqnoz: qiymət", min: 0.5, max: 6, step: 0.05, value: mark.p, unit: "₼/kq", digits: 2, onInput: v => setMark(mark.q, v), onChange: () => ctx.changed()});
        const markQ = guess.slider({label: "Proqnoz: miqdar", min: 1, max: 23, step: 1, value: mark.q, unit: "yeşik", digits: 0, onInput: v => setMark(v, mark.p), onChange: () => ctx.changed()});
        const pol = ctx.side.section("Dövlət siyasəti");
        const taxSlider = pol.slider({label: "Vergi / subsidiya", min: -1.5, max: 2, step: 0.1, value: policy.tax, format: v => (Math.abs(v) < 0.01 ? "yoxdur" : v > 0 ? `vergi ${fmt(v, 2)} ₼/kq` : `subsidiya ${fmt(-v, 2)} ₼/kq`), onChange: v => setPolicy({tax: v})});
        const payChips = pol.chips({label: "Büdcə ilə hesablaşan", value: policy.payer, options: [{value: "seller", label: "Satıcı"}, {value: "buyer", label: "Alıcı"}], onChange: v => setPolicy({payer: v})});
        const limitKind = () => (policy.ceiling != null ? "ceiling" : policy.floor != null ? "floor" : "none");
        const limitChips = pol.chips({label: "Qiymət həddi", value: limitKind(), options: [{value: "none", label: "Yoxdur"}, {value: "ceiling", label: "Tavan"}, {value: "floor", label: "Döşəmə"}],
            onChange: v => setPolicy({ceiling: v === "ceiling" ? 2.8 : null, floor: v === "floor" ? 3.2 : null})});
        const limitSlider = pol.slider({label: "Həddin qiyməti", min: 1, max: 5, step: 0.05, value: policy.ceiling ?? policy.floor ?? 2.8, unit: "₼/kq", digits: 2, onChange: v => { const k = limitKind(); if (k !== "none") setPolicy({[k]: v}); }});
        const shock = ctx.side.section("Şoklar və elastiklik");
        const holT = shock.toggle({label: "Bayram: tələb artır", value: policy.holiday, onChange: v => setPolicy({holiday: v})});
        const harT = shock.toggle({label: "Pis məhsul: xərc artır", value: policy.harvest, onChange: v => setPolicy({harvest: v})});
        const EL = [{value: "elastic", label: "Elastik"}, {value: "normal", label: "Adi"}, {value: "rigid", label: "Qeyri-elastik"}];
        const demChips = shock.chips({label: "Tələb", value: policy.demand, options: EL, onChange: v => setPolicy({demand: v})});
        const supChips = shock.chips({label: "Təklif", value: policy.supply, options: EL, onChange: v => setPolicy({supply: v})});
        const mine = ctx.side.section("Mənim köşküm");
        const priceSlider = mine.slider({label: "Mənim qiymətim", min: 1, max: 5, step: 0.05, value: st.price, unit: "₼/kq", digits: 2, onInput: v => { st.price = M.round2(v); }, onChange: () => ctx.changed()});
        mine.note("Rəqib yoxdur, nar sizə 2,00 ₼/kq-a başa gəlir. Alıcıların dəyərini bilmirsiniz: onu yalnız satışdan öyrənmək olar.");
        ctx.side.section("Necə işləyir").note("Hər alıcının öz dəyəri v, hər satıcının öz xərci c var; hərə bir yeşik (10 kq) alır və ya satır. Heç kim zərərinə razılaşmır, hər görüşdən sonra isə təklifini bir az düzəldir və dünənki orta qiyməti eşidir. Alıcının faydası (v − qiymət) · 10 kq, satıcınınkı (qiymət − c) · 10 kq-dır. Verginin alıcıya düşən payı əyrilərin mailliyindən asılıdır: kim çətin imtina edirsə, o çox ödəyir. İtki verginin kvadratı ilə böyüyür. Rəqəmlər tədris üçün seçilib, real bazar məlumatı deyil.", "key");

        const chartP = ctx.bottom.chart({title: "Sövdələşmə qiymətləri günbəgün", x: {label: "gün", min: 0, max: 8}, y: {label: "₼/kq", min: 1, max: 5}, series: [{id: "all", color: "#e2a3a0", type: "dots"}, {id: "avg", color: "#b3202c"}]});
        const chartL = ctx.bottom.chart({title: "Jurnaldan: vergi və itirilmiş fayda", x: {label: "vergi, ₼/kq", min: 0, max: 2}, y: {label: "itki, ₼", min: 0, max: 60}, series: [{id: "loss", color: "#dc2626", type: "dots"}]});
        const chartM = ctx.bottom.chart({title: "Mənim köşküm: qiymət və mənfəət", x: {label: "qiymət, ₼/kq", min: 1, max: 5}, y: {label: "mənfəət, ₼", min: -240, max: 180}, series: [{id: "pr", color: "#c77d13", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Şərt", "Gün", "Satış, yeşik", "Alıcı verir, ₼", "Satıcı alır, ₼", "Alıcının vergi payı", "Növbə", "İtki, ₼"], empty: "Bazar jurnalı boşdur: günün sonunda «Jurnala yaz» basın."});
        const SHORT = {elastic: "elastik", rigid: "qeyri-elastik"};
        function condition(p) {
            const a = [];
            if (p.tax) a.push(`${p.tax > 0 ? "vergi" : "subsidiya"} ${fmt(Math.abs(p.tax), 2)}`);
            if (p.ceiling != null) a.push(`tavan ${fmt(p.ceiling, 2)}`); if (p.floor != null) a.push(`döşəmə ${fmt(p.floor, 2)}`);
            if (p.holiday) a.push("bayram"); if (p.harvest) a.push("pis məhsul");
            if (SHORT[p.demand]) a.push(`tələb ${SHORT[p.demand]}`); if (SHORT[p.supply]) a.push(`təklif ${SHORT[p.supply]}`);
            return a.join(", ") || "adi bazar";
        }
        function showRows() {
            table.clear();
            for (const t of st.tries.slice(-15)) table.add([`mənim köşküm: ${fmt(t.p, 2)} ₼, mənfəət ${fmt(t.profit, 0)} ₼`, "—", t.q, fmt(t.p, 2), "—", "—", "—", "—"]);
            for (const r of rows) table.add([condition(r.policy), r.day, r.q, fmt(r.pb, 2), fmt(r.ps, 2), r.policy.tax > 0 ? `${fmt(100 * M.taxedShare(r), 0)} %` : "—", r.shortage || "—", fmt(r.loss, 0)]);
            chartL.set("loss", rows.filter(r => r.policy.tax >= 0 && r.policy.ceiling == null && r.policy.floor == null).map(r => [r.policy.tax, r.loss]));
            chartL.axes(null, {max: Math.max(60, ...rows.map(r => r.loss * 1.1))});
        }
        function refreshCharts() {
            const first = st.history[0]?.day ?? 1;
            chartP.axes({min: first - 1, max: Math.max(first + 7, market.day)});
            chartP.set("all", st.history.flatMap(h => h.trades.map((p, i) => [h.day - 1 + (i + 1) / (h.trades.length + 1), p])));
            chartP.set("avg", st.history.filter(h => h.p != null).map(h => [h.day - 0.5, h.p]));
            chartM.set("pr", st.tries.map(t => [t.p, t.profit]));
        }
        function labels() {
            const mono = st.mode === "mono";
            openBtn.setLabel(mono ? "Günü başlat" : st.phase === "closed" ? "Bazarı aç" : "Yenidən başla");
            openBtn.disable(mono && crowd.mono.active); skipBtn.disable(mono); recBtn.disable(mono);
        }
        function syncPanel() {
            modeChips.set(st.mode); taxSlider.set(policy.tax); payChips.set(policy.payer); limitChips.set(limitKind());
            limitSlider.disable(limitKind() === "none"); if (limitKind() !== "none") limitSlider.set(policy.ceiling ?? policy.floor);
            holT.set(policy.holiday); harT.set(policy.harvest); demChips.set(policy.demand); supChips.set(policy.supply); priceSlider.set(st.price); labels();
        }
        let readT = 0;
        stage.on("update", (dt, real) => {
            if ((readT += real) < 0.15) return;
            readT = 0;
            if (st.mode === "mono") { read.set("p", st.dayPrice ?? st.price); read.set("q", st.sold); read.set("pb", st.dayPrice ?? st.price); read.set("ps", "—"); read.set("gap", "—"); read.set("loss", "—"); return; }
            const s = st.phase === "day" ? market.summary() : st.last;
            for (const k of ["pb", "ps"]) read.set(k, s?.[k] ?? "—");
            read.set("p", s?.tag ?? "—"); read.set("q", s ? s.q : "—");
            read.set("gap", s && st.phase !== "day" ? (s.shortage ? `${s.shortage} nəfər` : s.glut ? `${s.glut} yeşik` : "yoxdur") : "—");
            read.set("loss", s && st.phase !== "day" ? s.loss : "—");
        });
        syncPanel(); showRows(); refreshCharts();
        if (!ctx.saved) ctx.hint("Yaşıl nişanı lövhədə qiymətin yığılacağını düşündüyünüz yerə çəkin, sonra «Bazarı aç» basın.");

        return {
            save: () => ({mode: st.mode, policy, mark: mark.touched ? {q: mark.q, p: mark.p} : null, rows, tries: st.tries.map(t => ({p: t.p})), price: st.price}),
            reset() {
                policy = M.cleanPolicy({}); rows = []; Object.assign(st, {mode: "market", phase: "closed", tries: [], reveal: false, price: 4.5, sold: 0, dayPrice: null, pinned: null});
                Object.assign(mark, MARK0, {touched: false, valid: false}); markQ.set(mark.q); markP.set(mark.p);
                newMarket(); crowd.scatter(); syncPanel(); showRows();
            },
            destroy() { crowd.clear(); },
        };
    },
};
