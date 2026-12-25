// Kimya · Neftin distilləsi. Sobanı qızdırın, kəsim xətlərini sürükləyin: buxar kolonda boşqabdan-boşqaba qalxır,
// məhsullar çənlərə yığılır. Hesab distill_model.js-də; səhnə və lövhə ayrıca fayllardadır.
import * as M from "./distill_model.js";
import {COL, FUR, SCALE, TRAYS, createScene, trayY} from "./distill_scene.js";
import {createBoard, hitCut, plotT} from "./distill_board.js";
import {nth} from "../shared/nth.js";

const L = M.LIMITS, KEYS = ["furnace", "reflux", "trays", "c1", "c2", "c3", "feed"], CUTS = ["c1", "c2", "c3"], COLD = 120;

export default {
    id: "distill",
    title: "Neftin distilləsi",
    goal: "Nefti kolonda qaynama temperaturuna görə fraksiyalara ayırın, kerosini normaya salın və zavodu mənfəətlə işlədin.",
    width: 1200, height: 720,
    tasks: [
        {id: "first", text: "Sobanı 330–365 °C-yə qızdırın, benzin, kerosin və dizel alıb nəticəni jurnala yazın"},
        {id: "kerosene", text: "Kerosini normaya salın: alışma ≥ 38 °C, donma ≤ −47 °C, çıxım ≥ 12 %"},
        {id: "coking", text: "375 °C-dən yuxarıda koksun yığıldığını görün, sonra sobanı 370 °C-dən aşağı salıb jurnala yazın"},
        {id: "crudes", text: "Eyni rejimdə Azəri Light və ağır nefti müqayisə edin: hər ikisini jurnala yazın"},
        {id: "sharp", text: "Flegma ədədini üç qiymətdə (fərq ən azı 3) sınayın: fraksiyaların qarışması necə dəyişir?"},
        {id: "profit", text: "Azəri Light ilə hər iki yanacaq normada olsun, mənfəət gündə 820 min $-dan çox olsun"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const scene = createScene(kit, stage.W, stage.H, M.PRODUCTS), board = createBoard(kit, M.PRODUCTS, M.temps), P = stage.add(fx.createParticles({z: 30})); P.max = 240;
        const st = {crude: Object.hasOwn(M.CRUDES, saved.crude) ? saved.crude : "light", levels: [0, 0, 0, 0, 0], sent: 0, cash: 0, hot: -1, ship: -1, puff: 0, touched: !!ctx.saved, seenCoke: saved.seenCoke === true, warned: false, flood: false};
        for (const k of KEYS) st[k] = Number.isFinite(saved[k]) ? fx.clamp(saved[k], ...L[k]) : k === "furnace" ? L.furnace[0] : M.START[k];
        order();
        st.on = saved.on === true; st.T = st.on ? st.furnace : COLD; st.coke = Number.isFinite(saved.coke) ? fx.clamp(saved.coke, 0, 100) : 0;
        let r = M.distil({...st, furnace: st.T}), rows = [], flame = null, boil = null;
        const sound = (n, o) => ctx.sound?.play(n, o), warn = t => ctx.toast(t, {kind: "warn"}), active = () => st.T > 215;
        const mode = () => ({...Object.fromEntries(KEYS.map(k => [k, st[k]])), crude: st.crude, furnace: Math.min(L.furnace[1], st.T)});
        function order() { st.c1 = Math.min(st.c1, st.c2 - 40); st.c3 = Math.max(st.c3, st.c2 + 40); }
        function set(k, v) {
            st[k] = fx.clamp(v, ...L[k]); if (CUTS.includes(k)) { order(); for (const c of CUTS) sl[c]?.set(st[c]); } else sl[k]?.set(st[k]);
            if (k === "furnace" && !st.on) { st.on = true; sound("whoosh", {pitch: 0.8}); }
            if (!st.touched) { st.touched = true; ctx.hint("Neft qızır. Kolonda buxar əmələ gələndə məhsullar çənlərə axacaq."); }
        }

        // ── səhnə ─────────────────────────────────────────────────────────
        const colors = Array.from({length: TRAYS}, (_, i) => { const u = i / (TRAYS - 1); return u < 0.4 ? fx.mix("#8a5524", "#d08a2e", u / 0.4) : u < 0.75 ? fx.mix("#d08a2e", "#7fd0c4", (u - 0.4) / 0.35) : fx.mix("#7fd0c4", "#f2d25c", (u - 0.75) / 0.25); });
        stage.on("background", g => { scene.background(g); });
        stage.add({z: 3, draw(g) {
            const t = stage.time; if (st.ship >= 0) scene.ship(g, st.ship);
            scene.flare(g, t, active() ? Math.min(1, r.yields[0] / 7) : 0); scene.pipes(g, t, r.yields, active()); scene.furnace(g, t, st.T, st.coke, st.on); scene.column(g, t, r, i => colors[i], active(), r.flood && active()); scene.tanks(g, t, st.levels, r.yields, active());
        }});
        const tag = (g, t, x, y, c = "#f1f5f7", align = "left") => draw.tag(g, t, x, y, {size: 13, align, bg: "rgba(10,20,27,.86)", color: c});
        stage.add({z: 34, draw(g) {
            if (active()) for (const [k, i] of [[(st.c1 + st.c2) / 2, 7], [(st.c2 + st.c3) / 2, 3]]) tag(g, `${kit.fmt(Math.min(k, st.T - 20), 0)} °C`, COL.x + COL.w / 2, trayY(i) - 23, "#ffe2a0", "center");
            if (active()) tag(g, `${kit.fmt(Math.min(st.c1 - 12, st.T - 60), 0)} °C`, COL.x + COL.w / 2, COL.top + 20, "#ffe2a0", "center");
            tag(g, `Soba: ${kit.fmt(st.T, 0)} °C`, FUR.x + FUR.w / 2, FUR.y + 17, st.T > M.SPEC.coke ? "#ff9b87" : "#ffe2a0", "center");
            if (st.coke >= 1) tag(g, `Borularda koks: ${kit.fmt(st.coke, 0)} %`, FUR.x + FUR.w / 2, FUR.y - 14, "#ff9b87", "center");
            if (r.flood && active()) tag(g, "Kolon dolur: buxar çoxdur", COL.x + COL.w / 2, COL.bottom - 42, "#ff9b87", "center");
        }});
        const goalAt = y => SCALE.lo + (SCALE.y0 - y) / (SCALE.y0 - SCALE.y1) * (SCALE.hi - SCALE.lo);
        stage.add({
            z: 20, cursor: "grab", hit: p => Math.abs(p.x - SCALE.x + 2) < 34 && p.y > SCALE.y1 - 20 && p.y < SCALE.y0 + 18,
            onPointerDown(p) { sound("tick"); st.dragT = true; const go = q => set("furnace", Math.round(goalAt(q.y))); go(p); return {move: go, up() { st.dragT = false; ctx.changed(); }}; },
            draw(g, s, {hovered}) {
                scene.scale(g, st.T, st.furnace, hovered || st.dragT); const k = st.touched ? 0 : (stage.time * 0.7) % 1;
                if (k) { const y = SCALE.y0 - (st.furnace - SCALE.lo) / (SCALE.hi - SCALE.lo) * (SCALE.y0 - SCALE.y1); g.strokeStyle = `rgba(255,203,82,${1 - k})`; g.lineWidth = 3; g.beginPath(); g.arc(SCALE.x - 16, y, 14 + 22 * k, 0, 6.283); g.stroke(); }
            },
        });
        stage.add({
            z: 40, cursor: "ew-resize", hit(p) { const i = st.cut >= 0 ? st.cut : hitCut(p, CUTS.map(k => st[k])); st.hot = i; return i >= 0; },
            onPointerDown(p) { const i = st.cut = hitCut(p, CUTS.map(k => st[k])); sound("tick"); return {move(q) { set(CUTS[i], Math.round(plotT(q.x))); }, up() { st.cut = -1; ctx.changed(); }}; },
            draw(g, s, {hovered}) { board(g, {dist: r.dist, cuts: CUTS.map(k => st[k]), hot: st.cut >= 0 ? st.cut : hovered ? st.hot : -1}); },
        });
        st.cut = -1;
        stage.add({z: 60, draw(g) {                                       // idarə pultu
            const f = g.createLinearGradient(0, 616, 0, 720); f.addColorStop(0, "#3a464e"); f.addColorStop(1, "#1f272c"); g.fillStyle = f; draw.roundRect(g, 604, 618, 590, 96, 12); g.fill(); g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 1.2; g.stroke();
            const cell = (x, w, label, v, c) => { g.font = draw.font(13, 700); g.textAlign = "left"; g.fillStyle = "#c3ced4"; g.fillText(label, x, 638); draw.lcd(g, x, 646, w, 34, v, {color: c, size: 20}); }, on = active();
            cell(620, 150, "Mənfəət, min $/gün", on ? kit.fmt(r.profit, 0) : "—", !on || r.profit >= 0 ? "#7ff0a8" : "#ff9d84"); cell(790, 92, "Alışma, °C", on && Number.isFinite(r.flash) ? kit.fmt(r.flash, 0) : "—", r.flash >= M.SPEC.flash ? "#7ff0a8" : "#ff9d84"); cell(902, 92, "Donma, °C", on && Number.isFinite(r.freeze) ? kit.fmt(r.freeze, 0) : "—", r.freeze <= M.SPEC.freeze ? "#7ff0a8" : "#ff9d84");
            g.font = draw.font(13, 700); g.textAlign = "left"; g.fillStyle = !on ? "#c3ced4" : r.keroOk ? "#7ff0a8" : "#ffb09f"; g.fillText(!on ? "Kolon soyuqdur" : r.keroOk ? "Kerosin normadadır" : "Kerosin normada deyil", 620, 702); g.fillStyle = !on ? "#c3ced4" : r.dieselOk ? "#7ff0a8" : "#ffb09f"; if (on) g.fillText(r.dieselOk ? "Dizel normadadır" : "Dizel normada deyil", 790, 702);
        }});
        const btn = (x, y, w, text, go, main, show) => stage.add({z: 62, hit: p => (!show || show()) && p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + 38, onClick: go, draw(g, s, {hovered}) {
            const ok = !show || show(); g.fillStyle = main ? (hovered ? "#3c8df0" : "#2673d8") : ok ? (hovered ? "#ffe2a0" : "#ffcb52") : "#414d55"; draw.roundRect(g, x, y, w, 38, 8); g.fill(); g.font = draw.font(14, 700); g.textAlign = "center"; g.fillStyle = main ? "#fff" : ok ? "#3a2800" : "#c3ced4"; g.fillText(text, x + w / 2, y + 24);
        }});
        btn(1014, 626, 168, "Jurnala yaz", () => log(), true); btn(1014, 669, 168, "Koksu təmizlə", () => clean(), false, () => st.coke >= 1);

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "k", label: "Kerosin çıxımı", unit: "%", digits: 1, color: "#1f8a7b"}, {id: "d", label: "Dizel çıxımı", unit: "%", digits: 1, color: "#b06f18"},
            {id: "o", label: "Kerosin və dizelin qarışması", unit: "°C", digits: 0, color: "#c8452f"}, {id: "l", label: "Kolonun yüklənməsi", unit: "%", digits: 0, color: "#1f6fc0"},
        ]);
        const ctl = ctx.side.section("Rejim"), sl = {};
        const crude = ctl.chips({label: "Xam neft", value: st.crude, options: Object.entries(M.CRUDES).map(([value, c]) => ({value, label: c.label})), onChange(v) { st.crude = v; st.levels = [0, 0, 0, 0, 0]; plotTbp(); sound("pour", {volume: 0.5}); ctx.changed(); }});
        const slide = (host, k, label, step, unit, digits = 0) => { sl[k] = host.slider({label, min: L[k][0], max: L[k][1], step, value: st[k], unit, digits, onInput: v => set(k, v), onChange: () => ctx.changed()}); };
        slide(ctl, "furnace", "Sobanın temperaturu", 1, "°C"); slide(ctl, "reflux", "Flegma ədədi R", 0.5, "", 1);
        const row = ctl.row(); row.button({label: "Jurnala yaz", kind: "primary", onClick: () => log()}); row.button({label: "Koksu təmizlə", onClick: () => clean()});
        const cutS = ctx.side.section("Kəsim temperaturları"); slide(cutS, "c1", "Benzin / kerosin", 1, "°C"); slide(cutS, "c2", "Kerosin / dizel", 1, "°C"); slide(cutS, "c3", "Dizel / mazut", 1, "°C");
        const plant = ctx.side.section("Zavod"); slide(plant, "feed", "Xam neft, min barel/gün", 5, ""); slide(plant, "trays", "Boşqabların sayı", 2, "");
        const money = plant.readouts([{id: "e", label: "Enerji xərci", unit: "$/barel", digits: 2}, {id: "m", label: "Mənfəət", unit: "$/barel", digits: 2}]);
        ctx.side.section("Necə işləyir").note("Neft 79 psevdokomponentə bölünür, hər biri öz temperaturunda qaynayır. Soba onları buxarlandırır, buxar kolonda qalxıb soyuyur və hər hündürlükdə uyğun fraksiya mayeyə çevrilir. Yuxarıdan qaytarılan maye (flegma) buxarı yuyur: boşqab və flegma çox olduqca fraksiyalar təmiz ayrılır (Fenske düsturu), amma enerji xərci və yüklənmə artır. 88 %-dən yuxarı yüklənmədə kolon dolur. 370 °C-dən yuxarıda ağır hissə parçalanıb koks verir. Donma temperaturu təxmini düsturladır, qiymətlər şərtidir, vaxt çox sürətləndirilib.");

        const chT = ctx.bottom.chart({title: "Qaynama əyrisi: neçə faizi buxarlanır (mavi: Azəri Light, qəhvəyi: ağır neft)", x: {label: "T, °C", min: 0, max: 600}, y: {label: "%", min: 0, max: 100}, series: [{id: "light", color: "#1f6fc0"}, {id: "heavy", color: "#8b5a34"}]});
        const chR = ctx.bottom.chart({title: "Kerosin və dizelin qarışması flegmadan asılı (jurnal)", x: {label: "R", min: 0, max: 8}, y: {label: "°C", min: -20, max: 80}, series: [{id: "o", color: "#c8452f", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Neft", "Soba, °C", "R", "Boşqab", "Kəsim, °C", "Qaz / benzin / kerosin / dizel / mazut, %", "Alışma, °C", "Donma, °C", "Qarışma, °C", "Mənfəət, min $/gün"], max: 40});
        function plotTbp() { for (const k of ["light", "heavy"]) { const p = []; for (let T = 0; T <= 600; T += 20) p.push([T, M.cumulative(k, T)]); chT.set(k, p); } chT.guides(CUTS.map(k => ({x: st[k], color: "#c99a1d"}))); }
        const good = q => q && Object.hasOwn(M.CRUDES, q.crude) && Array.isArray(q.y) && q.y.length === 5 && q.y.every(Number.isFinite) && [...KEYS, "flash", "freeze", "overlap", "profit"].every(k => Number.isFinite(q[k]));
        const line = (q, i) => [i + 1, M.CRUDES[q.crude].label, kit.fmt(q.furnace, 0), kit.fmt(q.reflux, 1), q.trays, `${q.c1} / ${q.c2} / ${q.c3}`, q.y.map(v => kit.fmt(v, 0)).join(" / "), kit.fmt(q.flash, 0), kit.fmt(q.freeze, 0), kit.fmt(q.overlap, 0), kit.fmt(q.profit, 0)];
        const plotRows = () => chR.set("o", rows.map(q => [q.reflux, q.overlap]));
        function log() {
            if (!active()) return warn("Kolon hələ soyuqdur: əvvəl sobanı qızdırın.");
            if (Math.abs(st.T - st.furnace) > 2.5) return warn("Temperatur hələ dəyişir: bir az gözləyin.");
            if (![r.flash, r.freeze, r.overlap].every(Number.isFinite)) return warn("Kerosin və ya dizel demək olar ki, alınmır: temperaturu artırın.");
            if (rows.length >= 40) rows.shift();
            const q = {...mode(), furnace: Math.round(st.T), y: r.yields.map(v => +v.toFixed(2)), flash: +r.flash.toFixed(1), freeze: +r.freeze.toFixed(1), overlap: +r.overlap.toFixed(1), profit: +r.profit.toFixed(1), keroOk: r.keroOk, dieselOk: r.dieselOk};
            rows.push(q); table.add(line(q, table.rows().length)); plotRows(); sound("tick"); ctx.changed();
            for (const id of M.checkRows(rows, st.seenCoke)) ctx.complete?.(id);   // "first", "kerosene", "coking", "crudes", "sharp", "profit"
        }
        function clean() {
            if (st.coke < 1) return ctx.hint("Borular təmizdir.");
            st.coke = 0; st.warned = false; sound("hiss"); P.emit({x: FUR.x + 100, y: 200, count: 26, kind: "smoke", spread: 1.2, angle: -1.57, speed: 70, life: 1.8, size: 16, grow: 22, color: "rgba(60,54,50,.5)"}); ctx.hint("Borular buxarla təmizləndi."); ctx.changed();
        }

        stage.on("update", dt => {
            const goal = st.on ? st.furnace * (1 - 0.0012 * st.coke) : COLD;      // koks istiliyin keçməsini pisləşdirir
            if (dt) {
                st.T += (goal - st.T) * Math.min(1, dt / 1.7); if (Math.abs(goal - st.T) < 0.15) st.T = goal;
                const cr = st.on ? M.cokeRate(st.T) : 0;
                if (cr > 0) {
                    st.coke = Math.min(100, st.coke + cr * dt); if (st.coke > 3) st.seenCoke = true;
                    if (!st.warned && st.coke > 3) { st.warned = true; sound("error"); warn("Kokslaşma başladı: 370 °C-dən yuxarı neft parçalanır, borulara koks yığılır."); }
                    if (st.coke >= 100) { st.on = false; st.furnace = L.furnace[0]; sl.furnace.set(st.furnace); stage.shake(6, 0.4); sound("brake"); warn("Borular koksla tutuldu, soba dayandı. Koksu təmizləyib yenidən qızdırın."); }
                }
                r = M.distil(mode());
                if (active()) {
                    let full = false; r.yields.forEach((y, i) => { st.levels[i] += y / (i ? 46 : 9) * dt * 0.03 * st.feed / 120; if (st.levels[i] >= 1) full = true; });
                    if (full) { st.sent++; st.levels = [0, 0, 0, 0, 0]; st.ship = 0; sound("ding"); ctx.toast(`${nth(st.sent)} partiya tankerə yükləndi`, {kind: "ok"}); }
                }
                if (st.ship >= 0) { st.ship += dt / 16; if (st.ship > 1) st.ship = -1; }
                st.puff -= dt; if (st.on && st.puff < 0) { const bad = st.T > M.SPEC.coke; st.puff = bad ? 0.07 : 0.22; P.emit({x: FUR.x + 100, y: 192, count: 1, kind: "smoke", angle: -1.35, spread: 0.4, speed: bad ? 58 : 38, life: 2.4, size: bad ? 14 : 9, grow: 16, color: bad ? "rgba(38,30,28,.6)" : "rgba(226,226,222,.26)"}); }
            }
            if (r.flood && active() && !st.flood) ctx.hint("Kolon dolur: buxar mayenin enməsinə mane olur. Flegmanı və ya xam neftin miqdarını azaldın.");
            st.flood = r.flood && active();
            flame ??= ctx.sound?.loop("flame", {volume: 0}) ?? null; boil ??= ctx.sound?.loop("boil", {volume: 0}) ?? null;
            if (Math.floor(stage.time * 6) !== st.hz) {
                st.hz = Math.floor(stage.time * 6); flame?.set({volume: st.on ? 0.05 + 0.12 * (st.T - COLD) / 300 : 0}); boil?.set({volume: active() ? 0.1 : 0}); chT.guides(CUTS.map(k => ({x: st[k], color: "#c99a1d"})));
                const on = active(), v = q => (on && Number.isFinite(q) ? q : "—"); read.set("k", v(r.yields[2])); read.set("d", v(r.yields[3])); read.set("o", v(r.overlap)); read.set("l", v(r.load)); money.set("e", v(r.energy)); money.set("m", v(r.margin));
            }
        });
        rows = (Array.isArray(saved.rows) ? saved.rows : []).filter(good).slice(-40); rows.forEach((q, i) => table.add(line(q, i))); plotRows(); plotTbp();
        ctx.hint(ctx.saved ? "" : "Sobanın yanındakı sarı göstəricini yuxarı çəkin: 350 °C-dən başlayın.");
        return {
            save: () => ({...Object.fromEntries(KEYS.map(k => [k, st[k]])), crude: st.crude, on: st.on, coke: +st.coke.toFixed(1), seenCoke: st.seenCoke, rows}),
            reset() {
                Object.assign(st, M.START, {furnace: L.furnace[0], on: false, T: COLD, coke: 0, levels: [0, 0, 0, 0, 0], sent: 0, ship: -1, touched: false, seenCoke: false, warned: false}); rows = []; table.clear(); plotRows(); plotTbp(); P.clear();
                for (const k of KEYS) sl[k].set(st[k]); crude.set(st.crude); r = M.distil(mode()); ctx.hint("Sobanın yanındakı sarı göstəricini yuxarı çəkin.");
            },
            destroy() { flame?.stop(); boil?.stop(); },
        };
    },
};
