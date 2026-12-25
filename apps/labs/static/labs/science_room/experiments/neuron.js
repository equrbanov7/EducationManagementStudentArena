// Biologiya · Neyronun impulsu. Elektrodla somaya cərəyan verin: Hodckin–Haksli tənlikləri
// membranın gərginliyini hesablayır, impuls akson boyu gedir (mielinsiz — səlis, mielinli —
// düyündən düyünə), ossiloskop üç nöqtəni, pəncərə isə Na⁺ və K⁺ kanallarını göstərir.
import * as M from "./neuron_model.js";
import {CH, MEM, SCOPE, SOMA, TRIG, axonPoint, createDraw, nearestMm} from "./neuron_draw.js";

const MODES = [["single", "Tək impuls"], ["double", "Qoşa impuls"], ["step", "Davamlı cərəyan"]];
const DEF = {mode: "single", I: 4, gap: 8, T: 6.3, ttx: 0, tea: 0, myelin: false, d: 10, e1: 4, e2: 16, scope12: true};
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const CHANNELS = [[70, 1], [138, 0], [206, 1], [274, 0], [342, 1], [410, 0]].map(([x, na], i) => ({x: MEM.x + x, na: !!na, i: Math.floor(i / 2)}));

export default {
    id: "neuron",
    title: "Neyronun impulsu",
    goal: "Neyronu cərəyanla oyadın, eşiyi, refrakter dövrü və impulsun sürətini ölçün, ion kanallarının bunu necə yaratdığını görün.",
    tasks: [
        {id: "threshold", text: "Eşiyi tapın: impuls verməyən və verən iki cərəyanı yazın, fərq 0,5 µA/sm²-dən çox olmasın"},
        {id: "all-or-none", text: "Eşikdən yuxarı 3 cərəyan yazın (ən böyüyü ən kiçiyindən 2 dəfə çox): zirvə dəyişirmi?"},
        {id: "refractory", text: "Qoşa impulsla refrakter dövrü ölçün: ikinci impulsun itdiyi və qayıtdığı aralıqlar 1 ms-dən çox fərqlənməsin"},
        {id: "frequency", text: "Davamlı cərəyanda ən azı 4 fərqli cərəyan üçün impulsların tezliyini yazın"},
        {id: "drugs", text: "TTX ilə impulsu tam söndürün, TEA ilə isə onun enini ən azı 1,3 dəfə artırın (dərmansız ölçmə də yazılsın)"},
        {id: "myelin", text: "Eyni diametr və temperaturda mielinsiz və mielinli aksonda sürəti ölçüb müqayisə edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, D = createDraw(kit), fmt = kit.fmt;
        const st = {...DEF, log: [], ...restore(ctx.saved)};
        let tr = null, t = 0, ghosts = [], fired = 0, hot = "", idle = M.rest(st), arrived = 0;
        const dust = stage.add(fx.createParticles({z: 45}));

        function restore(s) {
            if (!s || typeof s !== "object") return {};
            const o = {};
            if (M.MODES[s.mode] && MODES.some(m => m[0] === s.mode)) o.mode = s.mode;
            for (const [k, a, b] of [["I", 0, 40], ["gap", 3, 35], ["T", 0, 30], ["ttx", 0, 1], ["tea", 0, 1], ["d", 1, 20], ["e1", 0.5, 20], ["e2", 0.5, 20]]) o[k] = num(s[k], a, b, DEF[k]);
            o.myelin = s.myelin === true; o.scope12 = s.scope12 !== false;
            if (Array.isArray(s.log)) o.log = s.log.filter(r => r && typeof r === "object" && M.MODES[r.mode] && [r.I, r.T, r.ttx, r.tea, r.n].every(Number.isFinite)).slice(-60).map(r => ({mode: r.mode, I: r.I, gap: num(r.gap, 0, 50, 0), T: r.T, ttx: r.ttx, tea: r.tea, n: r.n, peak: num(r.peak, -200, 100, 0), width: num(r.width, 0, 200, 0), f: num(r.f, 0, 1000, 0), myelin: r.myelin === true, d: num(r.d, 1, 20, 10), v: num(r.v, 0, 500, 0)}));
            return o;
        }
        const ax = () => ({myelin: st.myelin, d: st.d, T: tr ? tr.o.T : st.T});
        const playing = () => tr && t < tr.span;
        const now = k => (tr ? M.at(tr, k, Math.min(t, tr.span)) : {V: idle[0], m: idle[1], h: idle[2], n: idle[3], Na: 0, K: 0}[k]);

        function fire() {
            if (tr && t >= tr.span) { ghosts.push(tr); if (ghosts.length > 3) ghosts.shift(); }
            tr = M.trial({mode: st.mode, I: st.I, gap: st.gap, T: st.T, ttx: st.ttx, tea: st.tea}); t = 0; fired = 0; arrived = 0;
            ctx.sound?.play("zap", {volume: 0.35}); ctx.hint(""); logBtn.disable(true);
        }
        function finish() {
            logBtn.disable(false);
            const n = tr.spikes.length; ctx.announce(n ? `${n} impuls, zirvə ${fmt(tr.spikes[0].V, 0)} mV` : "İmpuls yaranmadı");
            if (!st.log.length) ctx.hint(n ? "İmpuls yarandı. «Jurnala yaz» ilə ölçməni saxlayın." : "Cərəyan eşikdən azdır. Gücü artırıb yenidən stimul verin.");
        }
        /** Elektrodlar arasında sürət: Δx/Δt (impulsun zirvəsi hər iki nöqtədə ossiloskopdan oxunur). */
        function speed() {
            if (!tr?.spikes.length || Math.abs(st.e2 - st.e1) < 2) return null;
            const dt = Math.abs(M.delay(st.e2, ax()) - M.delay(st.e1, ax())); return dt > 1e-6 ? {dt, dx: Math.abs(st.e2 - st.e1), v: Math.abs(st.e2 - st.e1) / dt} : null;
        }
        function win(id, text) { if (win.done.has(id)) return; win.done.add(id); ctx.sound?.play("ding"); ctx.hint(text); ctx.complete?.(id); dust.emit({x: SOMA.x, y: SOMA.y, count: 26, kind: "spark", spread: 6.283, speed: 300, life: 0.8, size: 4, color: "#ffd45e", drag: 1.5}); }
        win.done = new Set();

        function log() {
            if (!tr || playing()) { ctx.toast("Əvvəlcə stimul verin və yazının sonunu gözləyin.", {kind: "warn"}); return; }
            const o = tr.o, sp = tr.spikes, v = speed();
            const r = {mode: o.mode, I: o.I, gap: o.gap, T: o.T, ttx: o.ttx, tea: o.tea, n: sp.length, peak: sp[0]?.V ?? tr.max, width: tr.width, f: tr.freq, myelin: st.myelin, d: st.d, v: v?.v ?? 0};
            st.log.push(r); if (st.log.length > 60) st.log.shift();
            const drug = [o.ttx ? `TTX ${Math.round(o.ttx * 100)} %` : "", o.tea ? `TEA ${Math.round(o.tea * 100)} %` : ""].filter(Boolean).join(", ") || "dərmansız";
            table.add([MODES.find(m => m[0] === o.mode)[1] + (o.mode === "double" ? `, ${fmt(o.gap, 1)} ms` : ""), fmt(o.I, 1), `${fmt(o.T, 1)} °C, ${drug}`, r.n, fmt(r.peak, 0).replace("-", "−"), r.width ? fmt(r.width, 2) : "—", r.f ? fmt(r.f, 0) : "—", v ? `${fmt(v.v, 1)} (${st.myelin ? "mielinli" : "mielinsiz"})` : "—"]);
            judge(r); draws(); ctx.changed();
        }
        const plain = r => !r.ttx && !r.tea;
        function judge(r) {
            const L = st.log, same = L.filter(q => q.mode === r.mode && Math.abs(q.T - r.T) < 0.05);
            const S = same.filter(q => q.mode === "single" && plain(q)), no = S.filter(q => !q.n), yes = S.filter(q => q.n);
            if (r.mode === "single" && plain(r)) {
                if (no.length && yes.length) { const a = Math.max(...no.map(q => q.I)), b = Math.min(...yes.map(q => q.I)); if (b > a && b - a <= 0.501) win("threshold", `Eşik ${fmt(a, 1)} ilə ${fmt(b, 1)} µA/sm² arasındadır.`); }
                const Is = [...new Set(yes.map(q => q.I))]; if (Is.length >= 3 && Math.max(...Is) >= 2 * Math.min(...Is)) { const p = yes.map(q => q.peak); win("all-or-none", `Cərəyan 2 dəfə artır, zirvə isə cəmi ${fmt(Math.max(...p) - Math.min(...p), 0)} mV dəyişir: «hamısı və ya heç nə».`); }
            }
            if (r.mode === "double" && plain(r)) {
                const q = same.filter(x => plain(x) && x.I === r.I), one = q.filter(x => x.n === 1).map(x => x.gap), two = q.filter(x => x.n >= 2).map(x => x.gap);
                if (one.length && two.length) { const a = Math.max(...one), b = Math.min(...two); if (b > a && b - a <= 1.001) win("refractory", `Bu cərəyanda ikinci impuls yalnız ≈ ${fmt((a + b) / 2, 1)} ms-dən sonra mümkündür: h darvazası hələ bağlıdır.`); }
            }
            if (r.mode === "step") { const q = new Set(same.filter(x => plain(x) && x.f > 0).map(x => x.I)); if (q.size >= 4) win("frequency", "Cərəyan artdıqca impulslar sıxlaşır, hündürlüyü yox: neyron gücü tezliklə kodlaşdırır."); }
            const base = S.find(q => q.n), off = same.find(q => q.mode === "single" && q.ttx >= 0.5 && !q.tea && !q.n && base && q.I >= base.I), wide = same.find(q => q.mode === "single" && q.tea > 0 && !q.ttx && q.n && base && q.width >= 1.3 * base.width);
            if (base && off && wide) win("drugs", `TTX Na⁺ kanalını bağlayır, impuls yaranmır. TEA K⁺ kanalını bağlayır, impuls ${fmt(wide.width / base.width, 1)} dəfə enlənir.`);
            const sp = L.filter(q => q.v > 0 && q.d === r.d && Math.abs(q.T - r.T) < 0.05), a = sp.find(q => !q.myelin), b = sp.find(q => q.myelin);
            if (a && b) win("myelin", `Mielin sürəti ${fmt(b.v / a.v, 1)} dəfə artırır: impuls bir Ranvye düyünündən o birinə atılır.`);
        }

        // ── səhnə ──────────────────────────────────────────────────────
        const lvl = v => fx.clamp((v + 52) / 85, 0, 1);
        /** Mielinli aksonda yalnız impulsun önü parlayır: düyünlərin ardıcıllığı görünsün. */
        const front = mm => { const a = ax(), q = Math.min(t, tr.span), v = M.axonV(tr, mm, q, a), l = lvl(v); return a.myelin && v < M.axonV(tr, mm, q - 0.12, a) ? l * l * 0.3 : l; };
        stage.on("background", g => {
            D.base(g, st.myelin, stage.W, stage.H);
            if (tr) D.pulse(g, st.myelin, lvl(now("V")), front);
        });
        stage.add({z: 10, cursor: "pointer", hit(p) { const h = Math.hypot(p.x - TRIG.x, p.y - TRIG.y) < 42 || (Math.abs(p.x - TRIG.x) < 52 && Math.abs(p.y - TRIG.y + 54) < 17); if (h) hot = "fire"; else if (hot === "fire") hot = ""; return h; }, onClick: fire,
            draw(g) { D.trigger(g, !!playing() && M.stimulus(tr.o, t) > 0, hot === "fire", stage.time); }});
        for (const id of ["e1", "e2"]) stage.add({
            z: 20, cursor: "ew-resize",
            hit(p) { const q = axonPoint(st[id]), h = D.handleOf(q.x, q.y); return Math.hypot(p.x - h.x, p.y - h.y) < 24 || (Math.abs(p.x - (q.x + (q.y - p.y) * 0.31)) < 15 && p.y > h.y && p.y < q.y + 8); },
            onPointerDown(p) { const dx = p.x - axonPoint(st[id]).x; ctx.hint(""); return {move(q) { place(id, nearestMm(q.x - dx)); }, up() { ctx.changed(); }}; },
            draw(g, s, o) { const q = axonPoint(st[id]); D.electrode(g, q.x, q.y, CH[id], id.toUpperCase(), o.hovered); },
        });
        function place(id, mm) { st[id] = Math.round(fx.clamp(mm, 0.5, 20) * 10) / 10; eS[id].set(st[id]); }

        // ionlar: hərəsi öz tərəfində titrəyir, cərəyan axanda kanaldan keçir
        const Y0 = MEM.y + 122, ions = Array.from({length: 64}, (_, i) => { const k = i % 2 === 1, minor = i % 10 > 7, top = k === minor; const x = MEM.x + 16 + ((i * 67) % 410); return {k, top, home: top, a: 1, hx: x, x, y: top ? MEM.y + 40 + ((i * 29) % 60) : Y0 + 74 + ((i * 37) % 70), go: null, ph: i * 1.7}; });
        let accNa = 0, accK = 0;
        function pass(na) {
            const from = na, pool = ions.filter(p => p.k !== na && p.top === from && !p.go), c = CHANNELS.filter(q => q.na === na && q.i / 3 + 0.17 > (na ? st.ttx : st.tea));
            if (!pool.length || !c.length) return;
            const q = c[Math.floor(Math.random() * c.length)], p = pool.sort((a, b) => Math.abs(a.x - q.x) - Math.abs(b.x - q.x))[0]; p.go = {x: q.x, step: 0};
        }
        function moveIons(dt) {
            if (playing()) { accNa += Math.min(26, Math.abs(now("Na")) * 0.07) * dt; accK += Math.min(26, Math.abs(now("K")) * 0.07) * dt; while (accNa > 1) { accNa--; pass(true); } while (accK > 1) { accK--; pass(false); } }
            for (const p of ions) {
                if (p.go) { const dir = p.top ? 1 : -1, ent = p.top ? Y0 - 16 : Y0 + 64, end = p.top ? Y0 + 92 : Y0 - 40, s = 260 * dt; if (p.go.step === 0) { const dx = p.go.x - p.x, dy = ent - p.y, d = Math.hypot(dx, dy); if (d < s + 1) { p.go.step = 1; p.x = p.go.x; } else { p.x += (dx / d) * s; p.y += (dy / d) * s; } } else { p.y += dir * s; if ((end - p.y) * dir <= 0) { p.top = !p.top; p.go = null; } } }
                else {
                    p.x += (Math.sin(stage.time * 1.7 + p.ph * 3) * 16 + (p.hx - p.x) * 0.9) * dt; p.y += Math.cos(stage.time * 1.3 + p.ph * 5) * 14 * dt; p.x = fx.clamp(p.x, MEM.x + 12, MEM.x + 428); p.y = p.top ? fx.clamp(p.y, MEM.y + 38, Y0 - 42) : fx.clamp(p.y, Y0 + 72, MEM.y + MEM.h - 34);
                    // nasos pəncərədən kənardadır: artıq keçmiş ion bu tərəfdə sönür, öz tərəfində yanır
                    const lost = p.top !== p.home && !playing(); p.a = fx.clamp(p.a + (lost ? -1.2 : 1.6) * dt, 0, 1);
                    if (lost && p.a === 0) { p.top = p.home; p.x = p.hx; p.y = p.top ? MEM.y + 40 + p.ph % 38 : Y0 + 76 + p.ph % 60; }
                }
            }
        }
        const gaps = CHANNELS.map(c => c.x);
        stage.add({z: 30, inert: true, draw(g) {
            D.membrane(g, {V: now("V"), m: now("m"), h: now("h"), n: now("n"), ttx: tr ? tr.o.ttx : st.ttx, tea: tr ? tr.o.tea : st.tea, channels: CHANNELS, gaps, ions, time: stage.time});
            D.scope(g, {tr, t: tr ? Math.min(t, tr.span) : 0, span: (tr ? tr.span : M.MODES[st.mode].span), ghosts, e1: st.e1, e2: st.e2, ax: ax(), show: {e1: st.scope12, e2: st.scope12}});
        }});

        // ── panel ──────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "V", label: "Gərginlik V", unit: "mV", digits: 1, color: "#0f9d58"}, {id: "pk", label: "Zirvə", unit: "mV", digits: 1, color: "#d97706"}, {id: "w", label: "Yarımeni", unit: "ms", digits: 2}, {id: "f", label: "Tezlik", unit: "Hs", digits: 0, color: "#2563eb"}, {id: "dt", label: "E1–E2 gecikməsi", unit: "ms", digits: 2, color: "#0891b2"}, {id: "v", label: "Sürət Δx/Δt", unit: "m/s", digits: 1, color: "#0891b2"}]);
        const S = ctx.side.section("Stimul");
        const modeC = S.chips({label: "Növü", options: MODES.map(([value, label]) => ({value, label})), value: st.mode, onChange: v => { st.mode = v; ghosts = []; sync(); ctx.changed(); }});
        const iS = S.slider({label: "Cərəyan", min: 0, max: 40, step: 0.1, value: st.I, unit: "µA/sm²", digits: 1, onInput: v => { st.I = Math.round(v * 10) / 10; }, onChange: () => ctx.changed()});
        const gS = S.slider({label: "İki stimulun arası", min: 3, max: 35, step: 0.5, value: st.gap, unit: "ms", digits: 1, onInput: v => { st.gap = v; }, onChange: () => ctx.changed()});
        const row = S.row(); row.button({label: "Stimul ver", kind: "primary", onClick: fire}); const logBtn = row.button({label: "Jurnala yaz", onClick: log});
        const C = ctx.side.section("Şərait");
        const pS = {};
        pS.T = C.slider({label: "Temperatur", min: 0, max: 30, step: 0.1, value: st.T, unit: "°C", digits: 1, onInput: v => { st.T = Math.round(v * 10) / 10; }, onChange: cond});
        pS.ttx = C.slider({label: "TTX (Na⁺ kanalını bağlayır)", min: 0, max: 1, step: 0.05, value: st.ttx, format: v => `${Math.round(v * 100)} %`, onInput: v => { st.ttx = v; }, onChange: cond});
        pS.tea = C.slider({label: "TEA (K⁺ kanalını bağlayır)", min: 0, max: 1, step: 0.05, value: st.tea, format: v => `${Math.round(v * 100)} %`, onInput: v => { st.tea = v; }, onChange: cond});
        function cond() { idle = M.rest(st); tr = null; ghosts = []; t = 0; ctx.changed(); }
        const A = ctx.side.section("Akson");
        const myT = A.toggle({label: "Mielin qişası", value: st.myelin, onChange: v => { st.myelin = v; tr = null; ghosts = []; ctx.sound?.play("whoosh", {volume: 0.4}); ctx.changed(); }});
        pS.d = A.slider({label: "Aksonun diametri", min: 1, max: 20, step: 1, value: st.d, unit: "µm", digits: 0, onInput: v => { st.d = v; }, onChange: () => ctx.changed()});
        const eS = {}; for (const id of ["e1", "e2"]) eS[id] = A.slider({label: `${id.toUpperCase()} elektrodunun yeri`, min: 0.5, max: 20, step: 0.1, value: st[id], unit: "mm", digits: 1, onInput: v => { st[id] = v; }, onChange: () => ctx.changed()});
        const chT = A.toggle({label: "E1 və E2 ossiloskopda", value: st.scope12, onChange: v => { st.scope12 = v; ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("V, m, h, n Hodckin–Haksli tənliklərindən (1952, kalamar aksonu, 6,3 °C) RK4 üsulu ilə hesablanır; temperatur darvazaları Q10 = 3 ilə sürətləndirir. Bu modeldə təxminən 30 °C-dən yuxarı impuls itir. Yayılma sadələşdirilib: impuls formasını saxlayır və x/v qədər gecikir. 37 °C-də mielinsiz v = 2,1·√d, mielinli v = 6·d götürülüb (d — µm), soyuqda sürət azalır. İonların sayı şərtidir: əsl impulsda qatılıq demək olar dəyişmir. İonları geri qaytaran Na⁺/K⁺ nasosu pəncərədə göstərilmir.");
        const chP = ctx.bottom.chart({title: "Zirvə cərəyandan asılı olaraq (tək impuls)", x: {label: "I, µA/sm²", min: 0, max: 40}, y: {label: "V, mV", min: -70, max: 60}, series: [{id: "a", color: "#d97706", type: "dots"}]});
        const chF = ctx.bottom.chart({title: "Tezlik cərəyandan asılı olaraq", x: {label: "I, µA/sm²", min: 0, max: 40}, y: {label: "f, Hs", min: 0, max: 140}, series: [{id: "a", color: "#2563eb", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Stimul", "I, µA/sm²", "Şərait", "İmpuls", "Zirvə, mV", "En, ms", "f, Hs", "v, m/s"], empty: "Hələ ölçmə yoxdur. Stimul verin, yazı bitəndə «Jurnala yaz» düyməsini basın."});
        if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows);
        function draws() { chP.set("a", st.log.filter(r => r.mode === "single" && plain(r)).map(r => [r.I, r.peak])); chF.set("a", st.log.filter(r => r.mode === "step" && plain(r)).map(r => [r.I, r.f])); }
        function sync() { modeC.set(st.mode); gS.el.hidden = st.mode !== "double"; iS.set(st.I); gS.set(st.gap); for (const k in pS) pS[k].set(st[k]); myT.set(st.myelin); chT.set(st.scope12); eS.e1.set(st.e1); eS.e2.set(st.e2); draws(); }

        stage.on("update", dt => {
            if (dt) moveIons(dt);
            if (!tr || !dt) return;
            const was = t; if (t < tr.span + 30) t += dt * M.MODES[tr.o.mode].rate;
            while (fired < tr.spikes.length && t >= tr.spikes[fired].t) { fired++; ctx.sound?.play("pop", {volume: 0.6, pitch: 0.8}); }
            const end = M.delay(M.AXON, ax());
            while (arrived < tr.spikes.length && t >= tr.spikes[arrived].t + end) { arrived++; for (const [x, y] of D.TERM.bulbs) dust.emit({x: x + 10, y, count: 5, kind: "dot", angle: 0, spread: 1.6, speed: 46, life: 0.9, size: 2.6, color: "#8dffb0", drag: 1.2}); }
            if (was < tr.span && t >= tr.span) finish();
        });
        stage.on("overlay", () => {
            const v = tr && t > (tr.spikes[0]?.t ?? 1e9) ? speed() : null, done = tr && !playing();
            read.set("V", now("V")); read.set("pk", tr && t > 4 ? (tr.spikes[0]?.V ?? tr.max) : "—"); read.set("w", done && tr.width ? tr.width : "—"); read.set("f", done && tr.freq ? tr.freq : "—"); read.set("dt", v ? v.dt : "—"); read.set("v", v ? v.v : "—");
        });
        const hello = () => ctx.hint("Qırmızı «Stimul ver» düyməsinə klikləyin: neyron oyanacaqmı?");
        sync(); hello();

        return {
            save: () => ({...Object.fromEntries(Object.keys(DEF).map(k => [k, st[k]])), log: st.log.map(r => ({...r, peak: +r.peak.toFixed(2), width: +r.width.toFixed(3), f: +r.f.toFixed(2), v: +r.v.toFixed(3)})), rows: table.rows()}),
            reset() { Object.assign(st, DEF, {log: []}); tr = null; t = 0; ghosts = []; win.done.clear(); idle = M.rest(st); table.clear(); logBtn.disable(false); sync(); hello(); },
            destroy() { tr = null; },
        };
    },
};
