// Fizika · İstilik mühərriki və PV diaqramı. Porşeni çəkin, silindrin altına ocaq / buz / izolyasiya qoyun:
// PV nöqtəsi yolu çəkir, qapalı dövrün işi və f.i.ə. ölçülür. Avtomatik: Karno, Otto, Dizel, Stirlinq.
import {GASES, R, VLIM, adiabat, adiabatV, carnot, clampTo, closes, cyclePath, cycleState, detents, entropy, isobar, isochor, isotherm, makeCycle, newCycle, ottoEta, pressure, result, track} from "./engine_model.js";
import {EG, createDraw, headX} from "./engine_draw.js";

const START = {mode: "hand", gas: "mono", Th: 500, Tc: 300, contact: "hot", bar: false, V: 12, T: 500, r: 8, Qin: 12, regen: true, rpm: 40};
const MODES = [{value: "hand", label: "Əl ilə"}, {value: "carnot", label: "Karno"}, {value: "otto", label: "Otto"}, {value: "diesel", label: "Dizel"}, {value: "stirling", label: "Stirlinq"}];
const NAMES = {hot: "İsti mənbə", cold: "Soyuq mənbə", ins: "İzolyasiya"};

export default {
    id: "engine",
    title: "İstilik mühərriki və PV diaqramı",
    goal: "Qazla qapalı dövr qurun, PV diaqramından işi və faydalı iş əmsalını tapıb Karno həddi ilə müqayisə edin.",
    tasks: [
        {id: "isotherm", text: "İsti mənbə ilə təmasda qazı ən azı 1,8 dəfə genişləndirin: temperatur dəyişməsin (izoterm)"},
        {id: "adiabat", text: "Silindrə izolyasiya geyindirib yalnız porşenlə qazın temperaturunu ən azı 120 K dəyişin (adiabat)"},
        {id: "loop", text: "Öz qapalı dövrünüzü qurun: yaşıl halqaya qayıdın və iş müsbət olsun (W > 0)"},
        {id: "otto", text: "Otto mühərrikində 3 fərqli sıxma dərəcəsini jurnala yazıb η(r) asılılığını tapın (r fərqi ən azı 4)"},
        {id: "stirling", text: "Stirlinq mühərrikini regeneratorla və regeneratorsuz eyni temperaturlarda ölçüb müqayisə edin"},
        {id: "carnot", text: "Əl ilə Karno dövrü qurun: η Karno həddindən ən çoxu 1 % bəndi fərqlənsin, iş isə 0,5 kJ-dan böyük olsun"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {draw, fx} = kit, fmt = kit.fmt, D = createDraw(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {...START}, RNG = {Th: [350, 900], Tc: [250, 400], V: VLIM, T: [150, 1500], r: [3, 22], Qin: [4, 20], rpm: [10, 160]};
        for (const k of Object.keys(RNG)) st[k] = clampTo(sv[k], ...RNG[k], START[k]);
        if (st.Tc > st.Th - 40) { st.Th = START.Th; st.Tc = START.Tc; }
        if (MODES.some(m => m.value === sv.mode)) st.mode = sv.mode; if (GASES[sv.gas] && typeof sv.gas === "string") st.gas = sv.gas; if (["hot", "cold", "ins"].includes(sv.contact)) st.contact = sv.contact;
        st.bar = sv.bar === true; st.regen = sv.regen !== false;
        const gas = () => GASES[st.gas], s = {V: st.V, T: st.T};
        let target = s.V, holding = false, path = [], cyc = null, done = null, flowK = 0, flowDir = 1, spark = 0, pmax = 500, proc = "", iso = null, adi = null, stopped = false;
        let engine = null, phi = 0, loopSound = null, turns = 0, lastK = "";
        const dots = Array.from({length: 74}, () => ({u: Math.random(), v: Math.random(), a: Math.random() * 6.283}));

        // ── qazın əl ilə idarəsi ───────────────────────────────────────────
        function restart() { path = [{V: s.V, T: s.T, k: null}]; cyc = newCycle(s); done = null; iso = null; adi = null; stopped = false; }
        function put(d, k) {
            const m = track(cyc, s, d), l = path.at(-1); proc = k;
            if (Math.abs(l.V - s.V) > 0.18 || Math.abs(l.T - s.T) > 1.6 || l.k !== k) { path.push({V: s.V, T: s.T, k}); if (path.length > 2400) path = path.filter((_, i) => i % 2 === 0 || i > 2300); }
            if (Math.abs(d.Q) > 0.01) { flowDir = Math.sign(d.Q); flowK = Math.min(1, flowK + 0.12); }
            if (closes(cyc, m)) finish();
        }
        function finish() {
            const res = result(cyc, st.Th, st.Tc); path.push({V: cyc.V0, T: cyc.T0, k: path.at(-1).k});
            done = {...res, path, ok: res.W > 0}; s.V = cyc.V0; s.T = cyc.T0; target = s.V; holding = false;
            const keep = done; restart(); done = keep;
            if (res.W > 0) {
                sound?.play("ding"); stage.shake(3, 0.2); ctx.toast(`Dövr qapandı: W = ${fmt(res.W / 1000, 2)} kJ, η = ${fmt(res.eta * 100, 1)} % (Karno həddi ${fmt(res.etaC * 100, 1)} %).`, {kind: "ok"});
                if (res.W > 100) ctx.complete?.("loop");
                if (res.W > 500 && Math.abs(res.eta - res.etaC) <= 0.01) ctx.complete?.("carnot");
            } else ctx.toast("Dövr əks istiqamətdə getdi: bu, soyuducudur (W < 0). Genişlənməni isti halda edin.", {kind: "warn"});
            table.add([no(), "Əl ilə", st.gas === "mono" ? "bir atomlu" : "iki atomlu", `${st.Th} / ${st.Tc}`, "—", fmt(res.W / 1000, 2), fmt(res.Qh / 1000, 2), res.W > 0 ? fmt(res.eta * 100, 1) : "—", fmt(res.etaC * 100, 1)]); ctx.changed(); updateTS();
        }
        function hand(dt) {
            const Tr = st.contact === "hot" ? st.Th : st.contact === "cold" ? st.Tc : null, g = gas();
            if (Tr != null && s.T !== Tr) {
                let T1 = Tr + (s.T - Tr) * Math.exp(-dt / 0.45); if (Math.abs(T1 - Tr) < 0.4) T1 = Tr;
                if (st.bar) { const cap = VLIM[1] * s.T / s.V, lo = VLIM[0] * s.T / s.V; T1 = Math.max(lo, Math.min(cap, T1)); if (Math.abs(T1 - s.T) > 1e-6) { put(isobar(s, T1, g), "bar"); target = s.V; c.V.set(s.V); } else proc = "";
                } else put(isochor(s, T1, g), "vol");
                iso = null; adi = null; return;
            }
            if (st.bar) { target = s.V; proc = ""; return; }
            const gap = target - s.V; if (Math.abs(gap) < 0.004) { proc = holding ? proc : ""; return; }
            let V1 = s.V + Math.sign(gap) * Math.min(Math.abs(gap), 34 * dt);
            for (const d of detents(s, st.contact, st, cyc, g)) {
                if (Math.abs(d - s.V) < 1e-3 || (d - s.V) * (V1 - s.V) <= 0 || Math.abs(d - s.V) > Math.abs(V1 - s.V)) continue;
                V1 = d; stopped = true; target = d; sound?.play("click", {volume: 0.6});      // dayaq: davam etmək üçün dəstəyi buraxıb yenidən tutun
                const T1 = s.T * Math.pow(s.V / d, g.g - 1); ctx.hint(st.contact === "ins" ? `T = ${fmt(T1, 0)} K oldu: indi ${T1 > (st.Th + st.Tc) / 2 ? "isti" : "soyuq"} mənbəyə keçə bilərsiniz.` : "Başlanğıc adiabatına çatdınız: indi izolyasiyanı geyindirin.");
            }
            V1 = Math.max(VLIM[0], Math.min(VLIM[1], V1)); if (st.contact === "ins") { const T1 = s.T * Math.pow(s.V / V1, g.g - 1); if (T1 > 1500 || T1 < 120) { target = s.V; return; } }
            if (V1 === s.V) return;
            if (st.contact === "ins") { adi ??= s.T; iso = null; put(adiabat(s, V1, g), "ins"); if (Math.abs(s.T - adi) >= 120) ctx.complete?.("adiabat"); if (done && path.length < 3) adi = null; }
            else { iso ??= s.V; adi = null; put(isotherm(s, V1), st.contact); if (st.contact === "hot" && s.V / iso >= 1.8) ctx.complete?.("isotherm"); }
            if (!holding) c.V.set(s.V);
        }

        // ── avtomatik mühərrik ─────────────────────────────────────────────
        function build() {
            if (st.mode === "hand") { engine = null; setLoop(false); return; }
            engine = makeCycle(st.mode, {Th: st.Th, Tc: st.Tc, r: st.r, Qin: st.Qin * 1000, regen: st.regen}, gas()); turns = 0; phi = 0; done = null;
            if (engine.error) { ctx.hint(engine.error); path = [{V: s.V, T: s.T, k: null}]; setLoop(false); return; }
            ctx.hint(""); engine.R = (engine.Vmax - engine.Vmin) * EG.S / 2; engine.q = engine.R / (EG.WX - headX(engine.Vmin) - engine.R); engine.path = cyclePath(engine); path = [];
            setLoop(true); updateTS(); updateEta();
        }
        const running = () => engine && !engine.error;
        function setLoop(on) { if (!on) { loopSound?.stop(); loopSound = null; } else { loopSound ??= sound?.loop("engine", {volume: 0.16}); loopSound?.set({pitch: 0.5 + st.rpm / 110}); } }
        function auto(dt) {
            const prev = phi; phi += dt * st.rpm / 60; if (Math.floor(phi) > Math.floor(prev)) turns++;
            const q = cycleState(engine, phi); s.V = q.V; s.T = q.T; proc = q.k; path.push({V: q.V, T: q.T, k: q.k}); const keep = Math.ceil(60 / st.rpm / Math.max(dt, 0.008)) + 2; while (path.length > Math.min(900, keep)) path.shift();
            if (q.k !== lastK) { if (q.k === "spark") { spark = 1; sound?.play("hit", {volume: 0.35, pitch: 1.1}); } lastK = q.k; }
            if (q.k === "hot" || q.k === "spark") { flowDir = 1; flowK = 1; } else if (q.k === "cold") { flowDir = -1; flowK = 1; }
        }
        stage.on("update", dt => {
            spark = Math.max(0, spark - dt * 3); flowK = Math.max(0, flowK - dt * 2.5); if (!dt) return;
            if (st.mode === "hand") hand(dt); else if (running()) auto(dt);
            const sp = Math.sqrt(s.T / 300) * 125, w = Math.max(10, s.V * EG.S); for (const d of dots) { d.u += Math.cos(d.a) * sp * dt / w; d.v += Math.sin(d.a) * sp * dt / 160; if (d.u < 0 || d.u > 1) { d.a = Math.PI - d.a; d.u = fx.clamp(d.u, 0, 1); } if (d.v < 0 || d.v > 1) { d.a = -d.a; d.v = fx.clamp(d.v, 0, 1); } }
            const top = running() ? Math.max(...engine.path.map(q => pressure(q.V, q.T))) : Math.max(pressure(s.V, s.T), pressure(cyc.V0, cyc.T0), ...path.map(q => pressure(q.V, q.T)), ...(done ? done.path.map(q => pressure(q.V, q.T)) : [])); let want = 200; while (want < top * 1.08) want *= want === 200 || want === 2000 ? 2 : want === 400 || want === 4000 ? 1.5 : want === 600 || want === 6000 ? 5 / 3 : 2; pmax = want;
        });

        // ── səhnə ──────────────────────────────────────────────────────────
        const view = () => (st.mode === "hand" ? st.contact : {hot: "hot", spark: "ins", cold: "cold", ins: "ins", regen: "ins"}[proc] || "ins");
        stage.on("background", g => {
            const t = stage.time, on = view(), crank = running() ? cycleState(engine, phi).crank : 0; D.hall(g, stage.W, stage.H);
            D.flywheel(g, crank, st.mode !== "hand"); if (on === "cold") D.cold(g, EG.DOCK, EG.BENCH, st.Tc, true);
            D.cylinder(g, s, dots, spark); if (flowK > 0.02) D.flow(g, flowDir, t, flowK); if (on === "hot") D.hot(g, EG.DOCK, EG.BENCH, t, st.Th, true); if (on === "ins") D.ins(g, 0, 0, true);
            D.instruments(g, s);
            const r = running() ? {W: engine.W, Qh: engine.Qh, Qc: engine.Qc, eta: engine.eta} : done || result(cyc, st.Th, st.Tc), open = st.mode === "hand" && !done, hs = kit.fmt;
            D.plates(g, [[open ? "İş W (hələlik)" : "İş W", `${hs((open ? cyc.W : r.W) / 1000, 2).replace("-", "−")} kJ`, "#fde68a"], ["Alınan istilik Qh", `${hs(r.Qh / 1000, 2)} kJ`, "#fdba74"], ["Verilən istilik Qc", `${hs(r.Qc / 1000, 2)} kJ`, "#a5dcf5"], ["Faydalı iş əmsalı η", open || r.W <= 0 ? "—" : `${hs(r.eta * 100, 1)} %`, "#bbf7d0"]]);
            const Tg = running() ? [[engine.Tmax, "#c2410c", "Tmax"], [engine.Tmin, "#0369a1", "Tmin"]] : [[st.Th, "#c2410c", "Th"], [st.Tc, "#0369a1", "Tc"]], g1 = gas();
            D.paper(g, {pmax, s, path, guides: Tg, adiabat: st.mode === "hand" ? v => pressure(v, cyc.T0 * Math.pow(cyc.V0 / v, g1.g - 1)) : null, fill: running() ? (turns > 0 ? engine.path : null) : done?.path, fillColor: running() || done?.ok ? "rgba(234,138,40,.28)" : "rgba(56,130,190,.25)", start: st.mode === "hand" ? cyc : null, title: st.mode === "hand" ? "İndikator diaqramı" : `${MODES.find(m => m.value === st.mode).label} dövrü`});
            const label = {hot: "İzoterm: T sabitdir", cold: "İzoterm: T sabitdir", ins: "Adiabat: Q = 0", vol: "İzoxor: V sabitdir", bar: "İzobar: p sabitdir", spark: st.mode === "diesel" ? "Yanma: p sabitdir" : "Alışma: V sabitdir", regen: "Regenerator: istilik geri qayıdır"}[running() && (proc === "hot" || proc === "cold") && (s.V === engine.Vmin && engine.top || s.V === engine.Vmax && engine.bottom) ? "vol" : proc];
            if (label) draw.tag(g, label, 540, 270, {bg: "#1b120a", color: "#fde9c8", size: 14, border: "rgba(222,184,110,.5)"});
        });
        const pist = stage.add({
            z: 30, cursor: "ew-resize", hit: p => st.mode === "hand" && !st.bar && Math.abs(p.x - headX(s.V)) < 32 && Math.abs(p.y - EG.CY) < 34,
            onPointerDown(p0) { const off = p0.x - headX(s.V); holding = true; stopped = false; ctx.hint(""); target = s.V; return {move(p) { if (stopped) return; target = fx.clamp((p.x - off - headX(0)) / EG.S, ...VLIM); }, up() { holding = false; stopped = false; target = s.V; c.V.set(s.V); ctx.changed(); }}; },
            draw(g, _s, {hovered}) { D.piston(g, s.V, {manual: st.mode === "hand", hovered, active: holding, crank: running() ? cycleState(engine, phi).crank : 0, R: running() ? engine.R : 60, load: st.bar && st.mode === "hand"}); D.glass(g); },
        });
        const items = ["hot", "cold", "ins"].map(k => stage.add({
            z: 40, x: EG.PARK[k], y: EG.SHELF, w: 96, h: 82, kind: k, draggable: true, cursor: "grab", onDrop: () => false, onClick() { setContact(k); },
            draw(g) { if (k === "hot") D.hot(g, this.x, this.y, stage.time, st.Th, false); else if (k === "cold") D.cold(g, this.x, this.y, st.Tc, false); else D.ins(g, this.x, this.y, false); },
        }));
        stage.zone({x: 84, y: 300, w: 300, h: 312, label: "Silindrə qoş", accepts: o => !!o.kind && st.mode === "hand", onDrop(o) { setContact(o.kind); return false; }});
        function setContact(k) { if (st.mode !== "hand") return ctx.toast("Mənbələri əl rejimində dəyişmək olar.", {kind: "warn"}); st.contact = k; iso = null; adi = null; stopped = false; target = s.V; sync(); c.contact.set(k); sound?.play(k === "hot" ? "whoosh" : k === "cold" ? "clink" : "thud", {volume: 0.5}); ctx.changed(); }
        function sync() { for (const o of items) { o.hidden = st.mode === "hand" ? o.kind === st.contact : true; } }

        // ── panel ──────────────────────────────────────────────────────────
        const c = {}, end = {onChange: () => ctx.changed()};
        const top = ctx.side.section("Ölçmələr"), read = top.readouts([{id: "p", label: "Təzyiq p", unit: "kPa", digits: 0, color: "#dc2626"}, {id: "V", label: "Həcm V", unit: "L", digits: 1}, {id: "T", label: "Temperatur T", unit: "K", digits: 0, color: "#ea580c"}, {id: "eta", label: "η və Karno həddi", color: "#16a34a"}, {id: "S", label: "Entropiya S", unit: "J/K", digits: 1}, {id: "P", label: "Güc", color: "#7c3aed"}]);
        const mode = ctx.side.section("Rejim");
        c.mode = mode.chips({label: "Mühərrik", options: MODES, value: st.mode, onChange: v => { setMode(v); ctx.changed(); }});
        c.gas = mode.chips({label: "Qaz (1 mol)", options: [{value: "mono", label: "Bir atomlu"}, {value: "di", label: "İki atomlu"}], value: st.gas, onChange: v => { st.gas = v; params(); }});
        const hs = ctx.side.section("Porşen və təmas");
        c.contact = hs.chips({label: "Silindr nə ilə təmasdadır?", options: Object.keys(NAMES).map(k => ({value: k, label: NAMES[k]})), value: st.contact, onChange: v => setContact(v)});
        c.V = hs.slider({label: "Porşen: həcm V", min: VLIM[0], max: VLIM[1], step: 0.1, value: s.V, unit: "L", digits: 1, onInput: v => { if (st.bar || stopped) return; target = v; holding = true; }, onChange: v => { if (!st.bar && !stopped) target = v; if (stopped) c.V.set(s.V); stopped = false; holding = false; ctx.changed(); }});
        c.bar = hs.toggle({label: "Yük altında: p sabit (izobar)", value: st.bar, onChange: v => { st.bar = v; target = s.V; ctx.changed(); }});
        hs.button({label: "Dövrü buradan başla", onClick: () => { target = s.V; restart(); updateTS(); }});
        const au = ctx.side.section("Mühərrik işləyir");
        c.r = au.slider({label: "Sıxma dərəcəsi r", min: 3, max: 22, step: 0.5, value: st.r, digits: 1, onInput: v => { st.r = v; build(); }, ...end});
        c.Qin = au.slider({label: "Yanacağın istiliyi (1 dövr)", min: 4, max: 20, step: 0.5, value: st.Qin, unit: "kJ", digits: 1, onInput: v => { st.Qin = v; build(); }, ...end});
        c.regen = au.toggle({label: "Regenerator", value: st.regen, onChange: v => { st.regen = v; build(); ctx.changed(); }});
        c.rpm = au.slider({label: "Dövrlər sayı", min: 10, max: 160, step: 5, value: st.rpm, unit: "dövr/dəq", digits: 0, onInput: v => { st.rpm = v; loopSound?.set({pitch: 0.5 + v / 110}); }, ...end});
        au.button({label: "Jurnala yaz", kind: "primary", onClick: logRow});
        const te = ctx.side.section("Temperaturlar");
        c.Th = te.slider({label: "İsti mənbə Th", min: 350, max: 900, step: 10, value: st.Th, unit: "K", digits: 0, onInput: v => { st.Th = Math.max(v, st.Tc + 40); c.Th.set(st.Th); params(); }, ...end});
        c.Tc = te.slider({label: "Soyuq mənbə Tc", min: 250, max: 400, step: 10, value: st.Tc, unit: "K", digits: 0, onInput: v => { st.Tc = Math.min(v, st.Th - 40); c.Tc.set(st.Tc); params(); }, ...end});
        ctx.side.section("Necə işləyir").note("Qaz ideal, 1 mol; proseslər yavaş (kvazistatik) sayılır. İsti və ya soyuq mənbə ilə T sabit qalır, izolyasiyada Q = 0 və TV^(γ−1) sabitdir. Porşen tərpənməsə, mənbə qazı sabit həcmdə qızdırır və ya soyudur. Qapalı əyrinin sahəsi işdir: W = Qh − Qc, η = W/Qh, Karno həddi 1 − Tc/Th. Porşen lazımi temperaturda yüngülcə ilişir ki, dövrü dəqiq qura biləsiniz. Otto və Dizel üçün ideal hava dövrü götürülüb: sürtünmə və yanma itkiləri yoxdur, ona görə real mühərrikdə η daha kiçikdir.");
        const chTS = ctx.bottom.chart({title: "T–S diaqramı", x: {label: "S, J/K"}, y: {label: "T, K", min: 0}, series: [{id: "ts", color: "#c2410c"}]});
        const chE = ctx.bottom.chart({title: "Otto: η sıxma dərəcəsindən asılı olaraq", x: {label: "r", min: 1, max: 22}, y: {label: "η, %", min: 0, max: 90}, series: [{id: "line", color: "#94a3b8"}, {id: "pts", color: "#7c3aed", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Dövr", "Qaz", "T isti / soyuq, K", "r", "W, kJ", "Qh, kJ", "η, %", "Karno, %"]});
        table.load((Array.isArray(sv.rows) ? sv.rows : []).filter(r => Array.isArray(r) && r.length === 9)); chE.set("pts", (Array.isArray(sv.pts) ? sv.pts : []).filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).slice(-40));
        const no = () => (table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1);
        function updateTS() { const src = running() ? engine.path : path.length > 2 ? path : done?.path || path, pts = src.map(q => [entropy(q.V, q.T, gas()), q.T]); if (!pts.length) return; const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); chTS.axes({min: Math.floor(Math.min(...xs) - 3), max: Math.ceil(Math.max(...xs) + 3)}, {max: Math.ceil(Math.max(...ys) / 100 + 1) * 100}); chTS.set("ts", pts); }
        function updateEta() { const out = []; for (let r = 1; r <= 22; r += 0.25) out.push([r, ottoEta(r, gas().g) * 100]); chE.set("line", out); }
        function params() { restart(); build(); updateEta(); ctx.changed(); }
        function setMode(v) {
            const was = st.mode; st.mode = v; const h = v === "hand"; hs.host.hidden = !h; au.host.hidden = h; c.r.el.hidden = false; c.Qin.el.hidden = !(v === "otto" || v === "diesel"); c.regen.el.hidden = v !== "stirling"; c.Th.el.hidden = v === "otto" || v === "diesel";
            if (h && was !== "hand") { s.V = START.V; s.T = st.contact === "hot" ? st.Th : st.contact === "cold" ? st.Tc : st.Th; target = s.V; c.V.set(s.V); }
            restart(); build(); sync(); updateTS(); if (h && was !== "hand") ctx.hint("Qırmızı dəstəkdən tutub porşeni çəkin.");
        }
        function logRow() {
            if (!running()) return ctx.toast(engine?.error || "Mühərrik işləmir.", {kind: "warn"}); if (turns < 1) return ctx.toast("Mühərrik ən azı bir tam dövr etsin.", {kind: "warn"});
            const nm = MODES.find(m => m.value === st.mode).label + (st.mode === "stirling" ? (st.regen ? ", regeneratorla" : ", regeneratorsuz") : "");
            table.add([no(), nm, st.gas === "mono" ? "bir atomlu" : "iki atomlu", `${fmt(engine.Tmax, 0)} / ${fmt(engine.Tmin, 0)}`, fmt(st.r, 1), fmt(engine.W / 1000, 2), fmt(engine.Qh / 1000, 2), fmt(engine.eta * 100, 1), fmt(carnot(engine.Tmax, engine.Tmin) * 100, 1)]); sound?.play("tick");
            if (st.mode === "otto") chE.add("pts", st.r, engine.eta * 100, 40);
            const rows = table.rows(), num = x => parseFloat(String(x).replace(",", "."));
            for (const gasName of ["bir atomlu", "iki atomlu"]) { const rs = [...new Set(rows.filter(r => r[1] === "Otto" && r[2] === gasName).map(r => num(r[4])))]; if (rs.length >= 3 && Math.max(...rs) - Math.min(...rs) >= 4) ctx.complete?.("otto"); }
            const S = rows.filter(r => r[1].startsWith("Stirlinq")); if (S.some(a => a[1].endsWith("regeneratorla") && S.some(b => b[1].endsWith("regeneratorsuz") && b[3] === a[3]))) ctx.complete?.("stirling");
            ctx.changed();
        }
        let tick = 0;
        stage.on("overlay", () => {
            read.set("p", pressure(s.V, s.T)); read.set("V", s.V); read.set("T", s.T); read.set("S", entropy(s.V, s.T, gas()));
            const e = running() ? [engine.eta, carnot(engine.Tmax, engine.Tmin)] : [done?.ok ? done.eta : null, carnot(st.Th, st.Tc)]; read.set("eta", `${e[0] == null ? "—" : fmt(e[0] * 100, 1)} / ${fmt(e[1] * 100, 1)} %`); read.set("P", running() ? `${fmt(engine.W * st.rpm / 60000, 2)} kW` : "—");
            if (++tick % 20 === 0 && st.mode === "hand" && proc) updateTS();
        });
        restart(); setMode(st.mode); updateEta();
        if (!ctx.saved) ctx.hint("Qırmızı dəstəkdən tutub porşeni sağa çəkin: qaz genişlənir, qələm PV yolunu çəkir.");
        return {
            save: () => ({...st, V: running() ? START.V : s.V, T: running() ? START.T : s.T, rows: table.rows().slice(-50), pts: chE.data().pts}),
            reset() { Object.assign(st, START); s.V = st.V; s.T = st.T; target = s.V; for (const k of ["gas", "contact", "V", "r", "Qin", "rpm", "Th", "Tc", "mode"]) c[k].set(st[k]); c.bar.set(false); c.regen.set(true); table.clear(); chE.clear("pts"); done = null; setMode("hand"); updateEta(); ctx.hint(""); },
            destroy() { loopSound?.stop(); stage.remove(pist); },
            onPause(p) { if (p) setLoop(false); else if (running()) setLoop(true); },
        };
    },
};
