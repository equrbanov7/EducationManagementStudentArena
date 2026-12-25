// Astronomiya · Ekzoplanet ovu: teleskopu ulduza yönəldin, işıq əyrisində enməni tapın, dövrü qatlayın,
// planetin radiusunu, orbitini və temperaturunu hesablayın, yalançı siqnalı ifşa edin.
import {CAD, STARS, TMAX, bodies, clampTo, curve, detrend, findDip, inZone, match, orbitA, phaseDays, radiusFromDepth, score, starOf, teq, transiting, transitsSeen, zone} from "./transit_model.js";
import {SKY, createSky} from "./transit_sky.js";
import {FO, KNOB, LC, createPlots} from "./transit_plot.js";

const START = {view: "sky", star: "", speed: 3, slow: true, win: 12, P: 5, depth: 0, zoom: true, ax: 560, ay: 440};

export default {
    id: "transit",
    title: "Ekzoplanet ovu",
    goal: "Ulduzun işığındakı kiçik enmələrdən planetin dövrünü, ölçüsünü və yaşayış zonasında olub-olmadığını tapın.",
    tasks: [
        {id: "dip", text: "Teleskopu bir ulduza yönəldin və işıq əyrisində planetin yaratdığı enməni işarələyin"},
        {id: "period", text: "Dövr çarxı ilə nöqtələri üst-üstə salın: planetin dövrünü 0,5 % dəqiqliklə tapıb jurnala yazın"},
        {id: "radius", text: "Enmənin dərinliyini δ xətti ilə ölçün və planetin radiusunu 10 % dəqiqliklə təyin edin"},
        {id: "second", text: "İki planeti olan ulduzu tapın və hər iki planetin dövrünü jurnala yazın"},
        {id: "binary", text: "Yalançı siqnalı ifşa edin: enmələri planet yox, qoşa ulduz yaradan sistemi göstərin"},
        {id: "habitable", text: "Yaşayış zonasında olan planeti tapın: dövrünü, radiusunu ölçün və nəticəni təsdiqləyin"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {draw, fx} = kit, fmt = kit.fmt, S = createSky(kit), D = createPlots(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {...START, speed: clampTo(sv.speed, 0.5, 10, 3), win: clampTo(sv.win, 3, 40, 12), P: clampTo(sv.P, 0.5, 40, 5), depth: clampTo(sv.depth, 0, 0.08, 0), ax: clampTo(sv.ax, 40, 1160, START.ax), ay: clampTo(sv.ay, 90, 520, START.ay), slow: sv.slow !== false, zoom: sv.zoom !== false};
        const blank = () => ({t: 0, marks: [], known: [], verdict: ""}), obs = Object.fromEntries(STARS.map(s => {
            const o = sv.obs && typeof sv.obs === "object" && sv.obs[s.id] && typeof sv.obs[s.id] === "object" ? sv.obs[s.id] : {}, n = bodies(s).length;
            return [s.id, {t: clampTo(o.t, 0, TMAX, 0), marks: (Array.isArray(o.marks) ? o.marks : []).filter(m => Number.isFinite(m) && m >= 0 && m <= TMAX).slice(-12), known: (Array.isArray(o.known) ? o.known : []).filter(i => Number.isInteger(i) && i >= 0 && i < n && !bodies(s)[i].star), verdict: ["binary", "none"].includes(o.verdict) ? o.verdict : ""}];
        }));
        if (STARS.some(s => s.id === sv.star)) { st.star = sv.star; if (sv.view === "star") st.view = "star"; }
        const aim = {x: st.ax, y: st.ay, r: 0}, zoomIn = {k: st.view === "star" ? 1 : 0};
        let lock = 0, dragging = false, slewing = null, cursor = null, viewEnd = null, data = null, dn = 0, dirty = true, frame = null, since = 9, power = 0, flash = 0, knobOn = false, run = true, lastFit = null;
        const star = () => starOf(st.star), o = () => obs[star().id], n = () => Math.floor(o().t / CAD), known = () => o().known.map(i => bodies(star())[i]), t0 = () => (o().marks.length ? o().marks.at(-1) : null);

        function status() { const r = {}; for (const s of STARS) { const q = obs[s.id]; r[s.id] = q.verdict === "binary" ? "qoşa ulduz" : q.verdict === "none" ? "siqnal yoxdur" : q.known.length ? `${q.known.length} planet` : q.t > 0 ? `${fmt(q.t, 0)} gün izlənib` : ""; } return r; }
        const refresh = () => { data = null; dirty = true; };
        function series() { const k = n(); if (!data || k - dn > 48 || k < dn) { data = detrend(curve(star()), k); dn = k; } return data; }
        const depthOK = () => st.depth > 2e-4;
        const fit = () => { const s = star(), a = orbitA(st.P, s.M); return {a, Rp: radiusFromDepth(s, st.depth), T: teq(s, a)}; };

        // ── teleskop və keçid ───────────────────────────────────────────────
        function open(id, quiet) {
            if (id !== st.star) { st.depth = 0; c.depth.set(0); probe.length = 0; chS.clear("p"); }
            st.star = id; st.view = "star"; const [x, y] = SKY[id]; aim.x = x; aim.y = y; viewEnd = null; cursor = null; lastFit = null; refresh(); c.star.set(id); c.view.set("star"); panels();
            if (quiet) zoomIn.k = 1; else { zoomIn.k = 0; stage.tween(zoomIn, {k: 1}, 0.9); sound?.play("whoosh", {volume: 0.5}); }
            ctx.hint(o().marks.length ? "" : "Vaxt axır, hər 15 dəqiqədən bir parlaqlıq ölçülür. Əyridə qısa enmə görəndə üstünə klikləyin."); ctx.changed();
        }
        function toSky() { st.view = "sky"; lock = 0; aim.x = Math.max(60, aim.x - 80); aim.y = Math.min(500, aim.y + 80); c.view.set("sky"); panels(); zoomIn.k = 0; ctx.hint("Nişanı başqa ulduzun üstünə sürüşdürün."); ctx.changed(); }
        function slew(id) { if (st.view === "star") return open(id); slewing = id; const [x, y] = SKY[id]; sound?.play("whoosh", {volume: 0.4}); stage.tween(aim, {x, y}, 0.9); }

        // ── ölçmə ───────────────────────────────────────────────────────────
        function mark(t) {
            const s = star(), m = findDip(series(), dn, t, s.sigma);
            if (m == null) { sound?.play("tick", {pitch: 0.6}); return ctx.toast("Burada küydən seçilən enmə yoxdur. Nöqtələrin birlikdə aşağı düşdüyü yeri axtarın.", {kind: "warn"}); }
            if (known().some(b => Math.abs(phaseDays(m, b.P, b.t0)) < 0.08)) return ctx.toast("Bu enmə artıq tapılmış planetə aiddir. Yaşıl üçbucaqla göstərilməyən enməni axtarın.", {kind: "warn"});
            const list = o().marks, i = list.findIndex(q => Math.abs(q - m) < 0.06); if (i >= 0) list.splice(i, 1); list.push(m); if (list.length > 12) list.shift(); dirty = true; flash = 1; sound?.play("clink", {volume: 0.6}); cursor = null;
            if (bodies(s).some(b => !b.star && Math.abs(phaseDays(m, b.P, b.t0)) < 0.08)) ctx.complete?.("dip");
            ctx.hint(list.length > 1 ? "İki işarə arasındakı vaxt dövrə yaxındır. Çarxı fırladıb rəngli enmələri üst-üstə salın." : "Enmə işarələndi. Növbəti enməni də işarələyin, ya da dövr çarxını fırladın."); ctx.changed();
        }
        const gap = () => { const m = o().marks; return m.length > 1 ? Math.abs(m.at(-1) - m.at(-2)) : null; };
        function setP(v, from) { st.P = fx.clamp(v, 0.5, 40); dirty = true; if (from !== "coarse") c.P.set(st.P); }
        function check() {
            if (st.view !== "star") { ctx.toast("Əvvəl teleskopu ulduza yönəldin.", {kind: "warn"}); return null; }
            if (t0() == null) { ctx.toast("Əvvəl işıq əyrisində enməni işarələyin.", {kind: "warn"}); return null; }
            const m = match(star(), st.P, t0());
            if (!m) { ctx.toast("Fərqli rənglərdəki enmələr hələ üst-üstə düşmür. Çarxı yavaş-yavaş fırladın.", {kind: "warn"}); return null; }
            if (m.kind === "half") { ctx.toast("Bu qiymət real dövrün yarısıdır: qatlanmış əyridə enməsiz nöqtələr də var. İki dəfə böyük dövrü yoxlayın.", {kind: "warn"}); return null; }
            if (m.kind === "double") { ctx.toast("Bu qiymət real dövrdən iki dəfə böyükdür: bütün dövrə baxın, ortada ikinci enmə görünür.", {kind: "warn"}); return null; }
            if (transitsSeen(m.body, o().t) < 3) { ctx.toast("Dövrü təsdiqləmək üçün ən azı 3 enmə lazımdır. Müşahidəni davam etdirin.", {kind: "warn"}); return null; }
            return m.body;
        }
        function logPlanet() {
            const b = check(); if (!b) return; if (!depthOK()) return ctx.toast("δ xəttini enmənin dibinə endirin: radius dərinlikdən hesablanır.", {kind: "warn"});
            const s = star(), f = fit(); table.add([no(), s.name, fmt(st.P, 3), fmt(st.depth * 100, 2), fmt(f.Rp, 1), fmt(f.a, 3), fmt(f.T, 0), inZone(s, st.P) ? "yaşayış zonası" : f.a < zone(s)[0] ? "çox isti" : "çox soyuq"]);
            chK.add("pts", st.P, f.a / Math.cbrt(s.M), 30);
            if (b.star) { ctx.toast(`Radius ${fmt(f.Rp, 0)} R⊕ çıxdı: bu, Yupiterdən xeyli böyükdür. Bütün dövrə baxın və enmənin formasını yoxlayın.`, {kind: "warn"}); sound?.play("tick"); return ctx.changed(); }
            const i = bodies(s).indexOf(b), good = Math.abs(f.Rp / b.Rp - 1) <= 0.1; ctx.complete?.("period"); if (good) ctx.complete?.("radius");
            lastFit = {i, star: s.id, good}; if (!o().known.includes(i)) o().known.push(i); o().verdict = ""; dirty = true; flash = 1; sound?.play("ding"); stage.shake(2, 0.2);
            if (s.planets.length > 1 && o().known.length === s.planets.length) ctx.complete?.("second");
            ctx.toast(good ? `Planet jurnala yazıldı: R = ${fmt(f.Rp, 1)} R⊕, a = ${fmt(f.a, 3)} a.v., T = ${fmt(f.T, 0)} K.` : "Dövr düzgündür, amma dərinlik xətti enmənin dibinə uyğun deyil: δ-nı dəqiqləşdirin.", {kind: good ? "ok" : "warn"}); ctx.changed();
        }
        function habitable() {
            if (lastFit?.star !== st.star) return ctx.toast("Əvvəl bu ulduzun planetini ölçüb jurnala yazın.", {kind: "warn"}); const s = star(), b = bodies(s)[lastFit.i], a = orbitA(b.P, s.M), [lo, hi] = zone(s);
            if (!inZone(s, b.P)) return ctx.toast(`a = ${fmt(a, 3)} a.v., yaşayış zonası isə ${fmt(lo, 2)}–${fmt(hi, 2)} a.v.: bu planet zonadan kənardadır.`, {kind: "warn"});
            if (!lastFit.good) return ctx.toast("Orbit uyğundur, amma radius hələ dəqiq deyil: δ xəttini düzəldib yenidən yazın.", {kind: "warn"});
            ctx.complete?.("habitable"); sound?.play("ding"); flash = 1; ctx.toast(`Bu planetdə maye su ola bilər: T = ${fmt(teq(s, a), 0)} K, istixana effekti olsa, daha isti.`, {kind: "ok"});
        }
        function binary() {
            const s = star(), b = check(); if (!b) return; if (!b.star) return ctx.toast("Enmənin dibi düzdür və yarım dövrdə ikinci enmə yoxdur: bu, planetə uyğundur.", {kind: "warn"});
            if (st.zoom) return ctx.toast("Sübut lazımdır: «Bütün dövr» görünüşündə ikinci enməni göstərin.", {kind: "warn"});
            o().verdict = "binary"; ctx.complete?.("binary"); sound?.play("ding"); flash = 1; table.add([no(), s.name, fmt(st.P, 3), depthOK() ? fmt(st.depth * 100, 2) : "—", "—", "—", "—", "qoşa ulduz"]); ctx.toast("Doğrudur: enmə V şəklindədir və yarım dövrdə daha zəif ikinci tutulma var. Bu, planet deyil.", {kind: "ok"}); ctx.changed();
        }
        function none() {
            if (st.view !== "star") return ctx.toast("Əvvəl teleskopu ulduza yönəldin.", {kind: "warn"}); if (o().t < 40) return ctx.toast("Nəticə çıxarmaq tezdir: ən azı 40 gün izləyin.", {kind: "warn"});
            if (bodies(star()).length) return ctx.toast("Bu əyridə qısa, təkrarlanan enmələr var. Diqqətlə baxın.", {kind: "warn"});
            o().verdict = "none"; sound?.play("ding"); table.add([no(), star().name, "—", "—", "—", "—", "—", "siqnal yoxdur"]); ctx.toast("Doğrudur: yavaş dalğalanmanı ulduzun ləkələri yaradır, tranzit yoxdur.", {kind: "ok"}); ctx.changed();
        }

        // ── vaxt ────────────────────────────────────────────────────────────
        stage.on("update", (dt, real) => {
            flash = Math.max(0, flash - (dt || 0) * 1.6); since += real || dt || 0;
            if (st.view === "sky") {
                const hit = STARS.find(s => Math.hypot(aim.x - SKY[s.id][0], aim.y - SKY[s.id][1]) < 24); if (hit && (!slewing || slewing === hit.id)) { lock += (real || dt || 0) / 0.6; if (lock >= 1) { slewing = null; dragging = false; open(hit.id); } } else lock = 0; return;
            }
            if (!dt || !run || zoomIn.k < 1) return; const q = o(); if (q.t >= TMAX) return; const slow = st.slow && bodies(star()).some(b => transiting(b, q.t) && transitsSeen(b, q.t + b.dur) <= 2);
            const before = q.t; q.t = Math.min(TMAX, q.t + dt * (slow ? Math.min(st.speed, 0.07) : st.speed)); if (q.t >= TMAX && before < TMAX) ctx.toast(`${TMAX} günlük müşahidə bitdi. Bütün nöqtələr yaddaşdadır.`, {kind: "ok"});
            if (n() - (frame?.n ?? 0) > 60) dirty = true;
        });
        function drawFold() { if (dirty && since > 0.05 || !frame) { const d = series(); since = 0; dirty = false; frame = D.redraw({d, n: dn, P: st.P, t0: t0(), sigma: star().sigma, zoom: st.zoom, known: known()}); frame.n = dn; power = t0() == null ? 0 : score(d, dn, st.P, t0(), star().sigma); if (t0() != null) { probe.push([st.P, power]); if (probe.length > 300) probe.shift(); chS.set("p", probe); } } return frame; }
        const probe = [];
        const win = () => { const t = o().t, e = viewEnd == null ? Math.max(st.win, t) : viewEnd; return [e - st.win, e]; };

        // ── səhnə ───────────────────────────────────────────────────────────
        let foldY = null;
        function observe(g) {
            const s = star(), q = o(), [a, b] = win(); S.control(g, stage.W, stage.H); S.eyepiece(g, s, q.t); S.map(g, s, st.P, q.t, t0() ?? 0, t0() != null);
            D.light(g, {y: curve(s), n: n(), t0: a, t1: b, marks: q.marks, known: known(), cursor, now: q.t}); foldY = D.fold(g, {zoom: st.zoom, t0: t0(), depth: st.depth}, drawFold()); D.knob(g, st.P, power, knobOn);
            if (flash > 0) { g.strokeStyle = `rgba(123,224,174,${flash})`; g.lineWidth = 5; draw.roundRect(g, FO.x, FO.y, FO.w, FO.h, 12); g.stroke(); }
        }
        stage.on("background", g => {
            if (st.view === "sky" || zoomIn.k < 1) { S.sky(g, stage.W, stage.H, stage.time, aim, status()); S.reticle(g, aim, dragging, lock); }
            if (st.view === "star") { if (zoomIn.k < 1) { g.save(); g.beginPath(); g.arc(aim.x, aim.y, 34 + zoomIn.k ** 2 * 1400, 0, 6.283); g.clip(); observe(g); g.restore(); } else observe(g); }
        });
        const add = q => stage.add({z: 20, draw() {}, ...q}), on = () => st.view === "star" && zoomIn.k >= 1;
        add({cursor: "grab", hit: p => st.view === "sky" && Math.hypot(p.x - aim.x, p.y - aim.y) < 60, onPointerDown(p0) { dragging = true; slewing = null; const dx = aim.x - p0.x, dy = aim.y - p0.y; ctx.hint(""); return {move(p) { if (st.view !== "sky") return; aim.x = fx.clamp(p.x + dx, 40, 1160); aim.y = fx.clamp(p.y + dy, 90, 520); }, up() { dragging = false; ctx.changed(); }}; }});
        for (const s of STARS) add({z: 10, cursor: "pointer", hit: p => st.view === "sky" && Math.hypot(p.x - SKY[s.id][0], p.y - SKY[s.id][1]) < 30, onPointerDown() { slew(s.id); return {move() {}, up() {}}; }});
        add({cursor: "crosshair", hit: p => on() && p.x > LC.px && p.x < LC.px + LC.pw && p.y > LC.py - 10 && p.y < LC.py + LC.ph + 6, onPointerDown(p0) { const [a, b] = win(), at = x => a + (x - LC.px) / LC.pw * (b - a); let moved = false; cursor = at(p0.x); return {move(p) { if (Math.abs(p.x - p0.x) > 7) moved = true; if (moved) { viewEnd = fx.clamp(b - (p.x - p0.x) / LC.pw * st.win, st.win, Math.max(st.win, o().t)); if (viewEnd >= o().t - 0.05) viewEnd = null; cursor = null; } }, up() { if (!moved) mark(cursor); cursor = null; }}; }});
        add({cursor: "ns-resize", hit: p => on() && t0() != null && foldY && p.x > FO.px - 10 && p.x < FO.px + FO.pw + 8 && Math.abs(p.y - foldY(-st.depth)) < 18, onPointerDown() { return {move(p) { if (!frame) return; const v = frame.hi - (p.y - FO.py) / FO.ph * (frame.hi - frame.lo); st.depth = fx.clamp(-v, 0, 0.08); c.depth.set(st.depth * 100); }, up() { ctx.changed(); }}; }});
        add({cursor: "grab", hit: p => on() && Math.hypot(p.x - KNOB.x, p.y - KNOB.y) < KNOB.r + 12, onPointerDown(p0) { let a = Math.atan2(p0.y - KNOB.y, p0.x - KNOB.x); knobOn = true; return {move(p) { const b = Math.atan2(p.y - KNOB.y, p.x - KNOB.x); let d = b - a; d -= Math.round(d / 6.2832) * 6.2832; a = b; setP(st.P + d / 6.2832); }, up() { knobOn = false; ctx.changed(); }}; }});

        // ── panel ───────────────────────────────────────────────────────────
        const c = {}, end = {onChange: () => ctx.changed()};
        const read = ctx.side.section("Ölçmələr").readouts([{id: "t", label: "Müşahidə", unit: "gün", digits: 1}, {id: "gap", label: "İki işarə arası", color: "#d97706"}, {id: "P", label: "Dövr P", unit: "gün", digits: 3, color: "#d97706"}, {id: "Rp", label: "Radius Rp", color: "#dc2626"}, {id: "a", label: "Orbit a", color: "#0f766e"}, {id: "T", label: "Tarazlıq T", color: "#ea580c"}]);
        const te = ctx.side.section("Teleskop");
        c.star = te.chips({label: "Ulduz", options: STARS.map(s => ({value: s.id, label: s.name})), value: st.star, onChange: slew});
        c.view = te.chips({label: "Görünüş", options: [{value: "sky", label: "Gecə səması"}, {value: "star", label: "Müşahidə"}], value: st.view, onChange: v => { if (v === "sky") toSky(); else if (st.star) open(st.star); else { c.view.set("sky"); ctx.toast("Əvvəl ulduz seçin.", {kind: "warn"}); } }});
        const ob = ctx.side.section("Müşahidə");
        c.speed = ob.slider({label: "Vaxtın sürəti", min: 0.5, max: 10, step: 0.5, value: st.speed, unit: "gün/san", digits: 1, onInput: v => { st.speed = v; }, ...end});
        c.slow = ob.toggle({label: "İlk tranzitlərdə yavaşla", value: st.slow, onChange: v => { st.slow = v; ctx.changed(); }});
        c.win = ob.slider({label: "Əyrinin eni", min: 3, max: 40, step: 1, value: st.win, unit: "gün", digits: 0, onInput: v => { st.win = v; if (viewEnd != null) viewEnd = Math.max(v, viewEnd); }, ...end});
        c.tm = ob.slider({label: "Kursor", min: 0, max: TMAX, step: 0.05, value: 0, unit: "gün", digits: 2, onInput: v => { cursor = Math.min(v, o().t); const [a, b] = win(); if (cursor < a || cursor > b) viewEnd = fx.clamp(cursor + st.win / 2, st.win, Math.max(st.win, o().t)); }});
        ob.button({label: "Kursordakı enməni işarələ", onClick: () => { if (cursor == null) return ctx.toast("Əvvəl kursoru enmənin üstünə gətirin.", {kind: "warn"}); mark(cursor); }});
        const fo = ctx.side.section("Qatlama");
        c.P = fo.slider({label: "Dövr P", min: 0.5, max: 40, step: 0.005, value: st.P, unit: "gün", digits: 3, onInput: v => setP(v, "coarse"), ...end});
        fo.button({label: "İşarələr arasını dövr kimi götür", onClick: () => { const q = st.view === "star" ? gap() : null; if (!q) return ctx.toast("Əvvəl iki qonşu enməni işarələyin.", {kind: "warn"}); setP(q); ctx.changed(); }});
        c.zoom = fo.chips({label: "Qatlanmış əyri", options: [{value: "near", label: "Enmənin yanı"}, {value: "all", label: "Bütün dövr"}], value: st.zoom ? "near" : "all", onChange: v => { st.zoom = v === "near"; dirty = true; ctx.changed(); }});
        c.depth = fo.slider({label: "Dərinlik δ", min: 0, max: 8, step: 0.01, value: st.depth * 100, unit: "%", digits: 2, onInput: v => { st.depth = v / 100; }, ...end});
        const re = ctx.side.section("Nəticə");
        re.button({label: "Planeti jurnala yaz", kind: "primary", onClick: logPlanet}); re.button({label: "Bu planet yaşayış zonasındadır", onClick: habitable}); re.button({label: "Bu, qoşa ulduzdur", onClick: binary}); re.button({label: "Siqnal yoxdur", onClick: none});
        ctx.side.section("Necə işləyir").note("Planet ulduzun önündən keçəndə işığın δ ≈ (Rp/R*)² hissəsini örtür; ulduzun kənarı tünd olduğu üçün radius hesabında düzəliş var. Orbit Keplerin 3-cü qanunundan tapılır: a³ = M·P² (a.v., Günəş kütləsi, il). T — albedosu 0,3 olan planetin tarazlıq temperaturudur. Ulduzların adları uydurmadır. Real teleskop ulduzu nöqtə kimi görür: disk izah üçün böyüdülüb, orbit xəritəsində məsafə kvadrat kök miqyasındadır. Qatlamada ləkələrin yavaş dəyişməsi avtomatik çıxarılır.");
        const chS = ctx.bottom.chart({title: "Yoxladığınız dövrlər: siqnalın gücü", x: {label: "P, gün", min: 0, max: 40}, y: {label: "σ"}, series: [{id: "p", color: "#d97706", type: "dots"}]});
        const chK = ctx.bottom.chart({title: "Kepler qanunu: xətt nəzəriyyə, nöqtələr sizin planetlər", x: {label: "P, gün", min: 0, max: 40}, y: {label: "a / M^⅓, a.v.", min: 0, max: 0.25}, series: [{id: "line", color: "#94a3b8"}, {id: "pts", color: "#0f766e", type: "dots"}]});
        chK.set("line", Array.from({length: 81}, (_, i) => [i / 2, orbitA(i / 2, 1)])); chK.set("pts", (Array.isArray(sv.pts) ? sv.pts : []).filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).slice(-30));
        const table = ctx.bottom.table({columns: ["#", "Ulduz", "P, gün", "δ, %", "Rp, R⊕", "a, a.v.", "T, K", "Nəticə"]}); table.load((Array.isArray(sv.rows) ? sv.rows : []).filter(r => Array.isArray(r) && r.length === 8));
        const no = () => (table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1);
        function panels() { const v = st.view === "star"; ob.host.hidden = !v; fo.host.hidden = !v; re.host.hidden = !v; }
        stage.on("overlay", () => {
            const v = st.view === "star", f = v && t0() != null ? fit() : null; read.set("t", v ? o().t : 0); const q = v ? gap() : null; read.set("gap", q ? `${fmt(q, 2)} gün` : "—"); read.set("P", st.P);
            read.set("Rp", f && depthOK() ? `${fmt(f.Rp, 1)} R⊕` : "—"); read.set("a", f ? `${fmt(f.a, 3)} a.v.` : "—"); read.set("T", f ? `${fmt(f.T, 0)} K` : "—");
        });
        panels(); if (!ctx.saved) ctx.hint("Nişanı tutub parlaq ulduzlardan birinin üstünə sürüşdürün: teleskop ora dönəcək.");
        return {
            save: () => ({view: st.view, star: st.star, speed: st.speed, slow: st.slow, win: st.win, P: st.P, depth: st.depth, zoom: st.zoom, ax: aim.x, ay: aim.y, obs, rows: table.rows().slice(-50), pts: chK.data().pts}),
            reset() { Object.assign(st, START); for (const s of STARS) obs[s.id] = blank(); aim.x = START.ax; aim.y = START.ay; zoomIn.k = 0; lock = 0; slewing = null; viewEnd = null; cursor = null; lastFit = null; frame = null; probe.length = 0; refresh(); for (const [k, v] of [["star", ""], ["view", "sky"], ["speed", 3], ["win", 12], ["tm", 0], ["P", 5], ["zoom", "near"], ["depth", 0]]) c[k].set(v); c.slow.set(true); table.clear(); chS.clear("p"); chK.clear("pts"); panels(); ctx.hint(""); },
            destroy() { run = false; },
        };
    },
};
