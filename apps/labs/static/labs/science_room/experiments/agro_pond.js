// Meşə və su təsərrüfatı · Balıq gölməçəsi. 120 günlük mövsüm: balıq sıxlığı, yem norması, aerasiya və su dəyişimi.
// Oksigen gündüz fotosintezlə artır, gecə tənəffüslə azalır; artıq yem suyu korlayır, oksigen bitəndə balıq tələf olur.
import * as M from "./agro_pond_model.js";
import {AERATOR, FEEDER, INLET, WATER, createScene} from "./agro_pond_scene.js";

const SPEEDS = {slow: 6, mid: 48, fast: 240};                    // model saatı / saniyə
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const defaults = () => ({dens: 2, next: 2, ctl: {feed: 3, aer: "off", exch: 0}, log: [], t: 0, rows: [], seasons: [], speed: "mid", count: 0});

export default {
    id: "agro_pond",
    title: "Balıq gölməçəsi",
    goal: "Akvakultura hovuzunu bir mövsüm idarə edin: balığı itkisiz böyüdün, yem əmsalını aşağı salın, gecə oksigen böhranının və ammonyakın qarşısını alın, mənfəət qazanın.",
    width: 1200, height: 720,
    tasks: [
        {id: "season", text: "Mövsümü (120 gün) itkisiz başa vurun: heç bir balıq tələf olmasın, orta çəki ən azı 350 q olsun"},
        {id: "swing", text: "Eyni günün iki ölçməsini jurnala yazın: sübh (04–07) və günortadan sonra (14–18); oksigen fərqi ən azı 4 mq/l olsun"},
        {id: "fcr", text: "İtkisiz mövsümdə yem əmsalı (FCR) 1,82-dən çox olmasın, orta çəki ən azı 350 q. Kömək: balıq böyüdükcə yem payını azaldın"},
        {id: "night", text: "Sıx hovuzda (ən azı 4 balıq/m²) gecə böhranının qarşısını alın: bütün mövsüm oksigen 4 mq/l-dən aşağı düşməsin, itki olmasın, çəki ≥ 350 q"},
        {id: "ammonia", text: "Sıx hovuzda (ən azı 4 balıq/m²) zəhərli NH₃ bütün mövsüm 0,03 mq/l-i keçməsin; itki olmasın, orta çəki ən azı 350 q"},
        {id: "profit", text: "Bir mövsümdə ən azı 2 900 ₼ mənfəət qazanın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults(); if (saved) load(saved);
        let S = M.replay(st.dens, st.log, st.t), auto = false, acc = 0, fxT = 0, warned = false, lastDead = S.dead;
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        function load(s) {
            st.dens = M.cleanDensity(s.dens); st.next = M.cleanDensity(s.next ?? st.dens); st.ctl = M.cleanCtl(s.ctl); st.t = Math.round(num(s.t, 0, M.DAYS * 24, 0));
            st.log = (Array.isArray(s.log) ? s.log : []).filter(e => e && Number.isFinite(e.t)).slice(0, 3000).map(e => ({t: Math.round(num(e.t, 0, M.DAYS * 24, 0)), ...M.cleanCtl(e)}));
            st.rows = (Array.isArray(s.rows) ? s.rows : []).filter(r => r && ["day", "hour", "DO", "T", "TAN", "nh3", "w"].every(k => Number.isFinite(r[k]))).slice(-40)
                .map(r => ({day: Math.round(num(r.day, 1, M.DAYS, 1)), hour: Math.round(num(r.hour, 0, 23, 0)), DO: num(r.DO, 0, 40, 0), T: num(r.T, 0, 40, 20), TAN: num(r.TAN, 0, 99, 0), nh3: num(r.nh3, 0, 9, 0), w: num(r.w, 0, 5000, 50)}));
            st.seasons = (Array.isArray(s.seasons) ? s.seasons : []).filter(Array.isArray).slice(-20).map(r => r.slice(0, 10).map(String));
            if (Object.hasOwn(SPEEDS, s.speed)) st.speed = s.speed; st.count = Math.round(num(s.count, 0, 1e6, 0));
        }
        const sameCtl = (a, b) => !!a && a.feed === b.feed && a.aer === b.aer && a.exch === b.exch;

        // ── zaman ─────────────────────────────────────────────────
        function hour() {
            if (M.done(S)) return false;
            if (!sameCtl(st.log[st.log.length - 1], st.ctl)) st.log.push({t: S.t, ...st.ctl});
            M.step(S, st.ctl); st.t = S.t;
            if (S.dead - lastDead >= 1 && !warned) { warned = true; auto = false; ctx.sound?.play("error"); stage.shake(6, 0.5); ctx.toast(`Gün ${M.dayOf(S)}, saat ${M.hourOf(S)}:00 — oksigen ${fmt(S.DO, 1)} mq/l-ə düşdü, balıqlar tələf olur! Aerasiyanı qoşun və ya yemi azaldın.`, {kind: "warn", duration: 7000}); }
            lastDead = S.dead;
            if (M.done(S)) finish();
            return true;
        }
        function advance(n) { ctx.hint(""); if (M.done(S)) { ctx.toast("Mövsüm bitib. «Yeni mövsüm» basın.", {}); return; } for (let i = 0; i < n && hour(); i++); sync(); ctx.changed(); }
        function finish() {
            auto = false; const s = M.summary(S), got = M.seasonTasks(s); st.count += 1;
            st.seasons.push([st.count, fmt(s.dens, 1), s.dead, fmt(s.w, 0), fmt(s.gain, 0), fmt(s.feed, 0), Number.isFinite(s.fcr) ? fmt(s.fcr, 2) : "—", fmt(s.minDO, 1), fmt(s.maxNH3, 3), fmt(s.profit, 0).replace("-", "−")].map(String)); if (st.seasons.length > 20) st.seasons.shift();
            for (const id of got) ctx.complete?.(id);
            ctx.sound?.play(got.length ? "ding" : "pop"); showSeasons();
            ctx.toast(`Mövsüm bitdi: ${s.n} balıq, orta ${fmt(s.w, 0)} q, itki ${s.dead}, FCR ${Number.isFinite(s.fcr) ? fmt(s.fcr, 2) : "—"}, mənfəət ${fmt(s.profit, 0).replace("-", "−")} ₼.`, {kind: s.dead ? "warn" : "ok", duration: 7000});
        }
        function newSeason() { auto = false; st.dens = st.next; st.log = []; st.t = 0; S = M.createPond(st.dens); warned = false; lastDead = 0; parts.clear(); sync(); ctx.changed(); ctx.toast(`Yeni mövsüm: hovuza ${S.n0} körpə balıq (hərəsi ${M.W0} q) buraxıldı.`, {}); ctx.sound?.play("pour", {volume: 0.5}); }
        function setAuto(v) { auto = v && !M.done(S); acc = 0; if (auto) ctx.hint(""); else if (v) ctx.toast("Mövsüm bitib. «Yeni mövsüm» basın.", {}); sync(); }
        function record() {
            st.rows.push({day: M.dayOf(S), hour: M.hourOf(S), DO: S.DO, T: S.T, TAN: S.TAN, nh3: M.nh3(S), w: S.w}); if (st.rows.length > 40) st.rows.shift();
            ctx.sound?.play("click"); ctx.announce(`Gün ${M.dayOf(S)}, saat ${M.hourOf(S)}: oksigen ${fmt(S.DO, 1)} mq/l`);
            if (M.swingFound(st.rows)) { ctx.complete?.("swing"); ctx.sound?.play("ding"); }
            showRows(); ctx.changed();
        }
        function control(key, v) { st.ctl = M.cleanCtl({...st.ctl, [key]: v}); sync(true); }

        // ── səhnə ─────────────────────────────────────────────────
        const view = () => ({day: M.dayOf(S), hour: M.hourOf(S) + (auto ? Math.min(0.99, acc * SPEEDS[st.speed]) : 0), DO: S.DO, T: S.T, nh3: M.nh3(S), alg: S.alg, org: S.org, on: M.aeratorOn(st.ctl.aer, M.hourOf(S))});
        const shown = () => (S.n0 > 0 ? Math.round((10 + st.dens * 6) * (S.n / S.n0)) : 0);
        stage.on("update", dt => {
            const h = M.hourOf(S), feeding = !M.done(S) && st.ctl.feed > 0 && h >= M.LIMIT.feedFrom && h < M.LIMIT.feedTo, on = M.aeratorOn(st.ctl.aer, h) && !M.done(S);
            V.swim(dt, {show: shown(), gasp: S.gasp, feeding});
            fxT -= dt;
            if (fxT <= 0 && dt > 0) {
                fxT = 0.12;
                if (on) { parts.emit({x: AERATOR.x, y: AERATOR.y - 4, jitter: 44, count: 3, kind: "drop", color: "rgba(220,240,255,.9)", speed: 150, spread: 1.6, life: 0.7, size: 3, gravity: 520, floor: WATER.y}); parts.emit({x: AERATOR.x, y: WATER.y + 30, jitter: 60, jitterY: 20, count: 2, kind: "bubble", vy: 10, speed: 30, angle: Math.PI / 2, spread: 1, life: 2.5, size: 3.5, gravity: -60, wobble: 14, ceil: WATER.y + 3}); }
                if (st.ctl.exch > 0 && !M.done(S)) parts.emit({x: INLET.x + 32, y: WATER.y + 6, jitter: 6, count: 1, kind: "bubble", life: 1.6, size: 3, gravity: -30, vx: 30, wobble: 10, ceil: WATER.y + 3});
                if (feeding && auto && st.speed !== "fast") parts.emit({x: FEEDER.x, y: FEEDER.y + 28, jitter: 8, count: Math.min(4, 1 + Math.round(st.ctl.feed / 2)), kind: "dot", color: "#a5672a", speed: 60, spread: 2.4, angle: Math.PI / 2, life: 2.4, size: 2.6, gravity: 160, drag: 2.2, floor: WATER.bottom - 12});
                if (M.light(h + 0.5) > 0.2 && S.alg > 6) parts.emit({x: 160 + ((stage.time * 137) % 880), y: WATER.bottom - 30, count: 1, kind: "bubble", life: 4, size: 2.4, gravity: -22, wobble: 8, ceil: WATER.y + 3});
            }
            if (!auto) return;
            acc += dt; const tick = 1 / SPEEDS[st.speed]; let moved = false, guard = 0;
            while (acc >= tick && auto && guard++ < 60) { acc -= tick; if (!hour()) break; moved = true; }
            if (guard >= 60) acc = 0;
            if (moved) { sync(); ctx.changed(); }
        });
        stage.on("background", g => {
            const t = stage.time, o = view(), h = M.hourOf(S);
            V.sky(g, o, t); V.pond(g, o, t);
            V.school(g, {show: shown(), w: S.w, floaters: Math.min(12, Math.round((40 * S.dead) / Math.max(1, S.n0))), hour: o.hour}, t);
            V.fittings(g, M.done(S) ? 0 : st.ctl.exch, st.ctl.feed > 0 && h >= M.LIMIT.feedFrom && h < M.LIMIT.feedTo && !M.done(S), t);
            V.aerator(g, o.on && !M.done(S), t); V.hud(g, o);
            if (M.done(S)) kit.draw.tag(g, "Mövsüm bitdi: balıq tutuldu. «Yeni mövsüm» basın.", 600, 190, {size: 17, bg: "rgba(8,20,32,.85)", color: "#ffe9a8", border: "rgba(255,255,255,.2)"});
        });

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "time", label: "Gün və saat", color: "#35607c"}, {id: "DO", label: "Həll olmuş oksigen", unit: "mq/l", digits: 1, color: "#2f86ad"},
            {id: "T", label: "Suyun temperaturu", unit: "°C", digits: 1, color: "#c8452f"}, {id: "nh3", label: "Zəhərli NH₃", unit: "mq/l", digits: 3, color: "#a77400"},
            {id: "tan", label: "Ümumi ammonyak azotu", unit: "mq/l", digits: 2, color: "#a77400"}, {id: "n", label: "Balıq / itki", color: "#3a2a18"},
            {id: "w", label: "Orta çəki", unit: "q", digits: 0, color: "#b56a1e"}, {id: "app", label: "İştah (ən çox yem payı)", unit: "% / gün", digits: 1, color: "#b56a1e"},
            {id: "fcr", label: "Yem əmsalı FCR", color: "#4f9f86"}, {id: "profit", label: "İndi satılsa, mənfəət", unit: "₼", digits: 0, color: "#4f9f86"},
        ]);
        const run = ctx.side.section("Zaman"), rr = run.row();
        rr.button({label: "+1 saat", onClick: () => advance(1)}); rr.button({label: "+6 saat", onClick: () => advance(6)}); rr.button({label: "+1 gün", kind: "primary", onClick: () => advance(24)});
        const autoT = run.toggle({label: "Vaxt özü getsin", value: false, onChange: setAuto});
        const speedC = run.chips({label: "Sürət", value: st.speed, options: [{value: "slow", label: "Yavaş"}, {value: "mid", label: "Orta"}, {value: "fast", label: "Sürətli"}], onChange: v => { st.speed = v; acc = 0; ctx.changed(); }});
        run.button({label: "Ölçməni jurnala yaz", onClick: record});
        const pl = ctx.side.section("İdarəetmə");
        const feedS = pl.slider({label: "Yem norması (çəkinin %-i gündə)", min: 0, max: 8, step: 0.1, value: st.ctl.feed, unit: "%", digits: 1, onInput: v => control("feed", v), onChange: () => ctx.changed()});
        const aerC = pl.chips({label: "Aerator", value: st.ctl.aer, options: Object.entries(M.AER).map(([value, label]) => ({value, label})), onChange: v => { control("aer", v); ctx.sound?.play("click"); ctx.changed(); }});
        const exS = pl.slider({label: "Su dəyişimi (həcmin %-i gündə)", min: 0, max: 30, step: 1, value: st.ctl.exch, unit: "%", digits: 0, onInput: v => control("exch", v), onChange: () => ctx.changed()});
        const ns = ctx.side.section("Yeni mövsüm");
        const densS = ns.slider({label: "Balıq sıxlığı", min: 0.5, max: 6, step: 0.5, value: st.next, unit: "balıq/m²", digits: 1, onInput: v => { st.next = M.cleanDensity(v); }, onChange: () => ctx.changed()});
        ns.button({label: "Yeni mövsüm", onClick: newSeason});
        ctx.side.section("Necə işləyir").note(`Hovuz ${M.AREA} m², dərinliyi ${fmt(M.DEPTH, 1)} m. Hər saat kütlə balansı hesablanır: oksigen = fotosintez − balığın, yosunun və çöküntünün tənəffüsü − nitrifikasiya + havadan həll olma (aeratorla dəfələrlə sürətli) + təzə su. Gündüz yosun oksigen verir, gecə özü də udur, ona görə ən təhlükəli vaxt sübhdür. Yem 08:00–18:00 arası verilir; balıq iştahından artığını yemir, artıq yem çöküb çürüyür, oksigeni udur və ammonyak buraxır. Oksigen 4,5 mq/l-dən aşağı düşəndə iştah azalır, ${M.LIMIT.doKill} mq/l-dən aşağıda balıq tələf olur. NH₃ ümumi ammonyakın pH (${M.PH}) və temperaturdan asılı payıdır. FCR = verilən yem / çəki artımı; iştahın təxminən üçdə ikisi qədər yem ən səmərəlidir. Qiymətlər: balıq ${M.PRICE.fish} ₼/kq, körpə ${fmt(M.PRICE.fry, 1)} ₼, yem ${fmt(M.PRICE.feed, 1)} ₼/kq, aerator ${fmt(M.PRICE.power, 1)} ₼/saat, su ${fmt(M.PRICE.water, 2)} ₼/m³. Əmsallar və qiymətlər şərtidir.`);
        const c1 = ctx.bottom.chart({title: "Oksigen son 6 gündə (göy) və doyma həddi (boz), mq/l", x: {label: "gün"}, y: {label: "mq/l", min: 0}, series: [{id: "s", color: "#9aa7b4"}, {id: "o", color: "#2f86ad"}]});
        const c2 = ctx.bottom.chart({title: "Hər günün ən aşağı (qırmızı) və ən yuxarı (göy) oksigeni", x: {label: "gün", min: 0, max: M.DAYS}, y: {label: "mq/l", min: 0}, series: [{id: "hi", color: "#2f86ad"}, {id: "lo", color: "#c8452f"}]});
        const c3 = ctx.bottom.chart({title: "Orta çəki, q", x: {label: "gün", min: 0, max: M.DAYS}, y: {label: "q", min: 0}, series: [{id: "w", color: "#b56a1e"}]});
        c1.guides([{y: M.LIMIT.doKill, color: "#c8452f"}]); c2.guides([{y: M.LIMIT.doKill, color: "#c8452f"}]);
        const seasons = ctx.bottom.table({columns: ["Mövsüm", "Sıxlıq, 1/m²", "İtki", "Orta çəki, q", "Artım, kq", "Yem, kq", "FCR", "Ən az O₂", "Ən çox NH₃", "Mənfəət, ₼"], max: 20, empty: "Hələ bitmiş mövsüm yoxdur."});
        const table = ctx.bottom.table({columns: ["Gün", "Saat", "O₂, mq/l", "°C", "Ümumi ammonyak", "NH₃", "Orta çəki, q"], max: 40, empty: "Jurnal boşdur: istədiyiniz saatda «Ölçməni jurnala yaz» basın."});
        function showSeasons() { seasons.load(st.seasons); }
        function showRows() { table.clear(); for (const r of st.rows) table.add([r.day, `${String(r.hour).padStart(2, "0")}:00`, fmt(r.DO, 1), fmt(r.T, 1), fmt(r.TAN, 2), fmt(r.nh3, 3), fmt(r.w, 0)]); }
        function sync(soft) {
            const s = M.summary(S), h = M.hourOf(S);
            read.set("time", M.done(S) ? "mövsüm bitdi" : `${M.dayOf(S)}-ci gün · ${String(h).padStart(2, "0")}:00`); read.set("DO", S.DO); read.set("T", S.T); read.set("nh3", M.nh3(S)); read.set("tan", S.TAN);
            read.set("n", `${s.n} / ${s.dead}`); read.set("w", S.w); read.set("app", M.appetite(S.w, S.T, S.DO, M.nh3(S))); read.set("fcr", Number.isFinite(s.fcr) && s.gain > 5 ? fmt(s.fcr, 2) : "—"); read.set("profit", s.profit);
            autoT.set(auto); speedC.set(st.speed);
            if (!soft) { feedS.set(st.ctl.feed); aerC.set(st.ctl.aer); exS.set(st.ctl.exch); densS.set(st.next); }
            const d0 = S.hours.length ? S.hours[0][0] : 0; c1.axes({min: d0, max: Math.max(d0 + 1, S.t / 24)});
            c1.set("o", S.hours.map(p => [p[0], p[1]])); c1.set("s", S.hours.map(p => [p[0], p[2]]));
            c2.set("lo", S.days.map(d => [d.day, d.min])); c2.set("hi", S.days.map(d => [d.day, d.max])); c3.set("w", [[0, M.W0], ...S.days.map(d => [d.day, d.w])]);
        }
        sync(); showRows(); showSeasons();
        if (!ctx.saved) ctx.hint("«+1 gün» basın və ya «Vaxt özü getsin» açarını qoşun. Gecə oksigenə diqqət edin.");
        return {
            save: () => ({dens: st.dens, next: st.next, ctl: st.ctl, log: st.log, t: st.t, rows: st.rows, seasons: st.seasons, speed: st.speed, count: st.count}),
            reset() { Object.assign(st, defaults()); auto = false; warned = false; lastDead = 0; parts.clear(); S = M.createPond(st.dens); sync(); showRows(); showSeasons(); },
            destroy() { auto = false; parts.clear(); },
        };
    },
};
