// Memarlıq · Divarın istiliyi. İsti otaqla qış küçəsi arasında divarı qat-qat yığırsınız: temperatur xətti,
// şeh nöqtəsi və divarın içindəki kondensat dərhal dəyişir (arch_wall_model.js), itki isə qazla hesablanır.
import * as M from "./arch_wall_model.js";
import {BOT, KNOB_Y, PROBE_Y, TOP, XL, createScene, edges, layerW, mmOf, swatch, xOf} from "./arch_wall_scene.js";

const HELLO = "Rəfdən material götürüb divara sürüşdürün, zondla temperaturu ölçün.", E = M.EXAM;

export default {
    id: "arch_wall",
    title: "Divarın istiliyi",
    goal: "Divarı qat-qat yığın, istilik itkisini və şehin yerini tapın, sonra soyuq qış üçün quru və isti divar layihələndirin.",
    width: 1200, height: 720,
    tasks: [
        {id: "resistance", text: "Divarın istilik müqavimətini R = 0,13 + Σ d/λ + 0,04 düsturu ilə hesablayıb yazın"},
        {id: "insulate", text: "İzolyasiya qatı əlavə edib U-nu 0,40 W/(m²·K)-dən aşağı salın və jurnala yazın"},
        {id: "dewpoint", text: "Divarda temperaturun şeh nöqtəsinə bərabər olduğu yeri zondla tapıb nişanlayın (±5 mm)"},
        {id: "order", text: "Eyni qatları iki cür düzün: biri içində kondensat yığsın, digəri quru qalsın; hər ikisini jurnala yazın"},
        {id: "bridge", text: "Döşəmə plitəsini açın: küncündə şeh yaransın, sonra havanı dəyişmədən yalnız qatlarla onu qurudub yazın"},
        {id: "winter", text: "Sərt qış sınağı (22 °C, 55 %, küçə −15 °C, plitə ilə): U ≤ 0,25, qalınlıq ≤ 400 mm, daşıyıcı qat ≥ 190 mm, heç yerdə şeh olmasın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, draw} = kit, fmt = kit.fmt, W = stage.W, H = stage.H, S = createScene(kit), P = stage.add(fx.createParticles({z: 60})); P.max = 200;
        const s0 = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, st = {w: M.cleanWall(s0.w), sel: Number.isInteger(s0.sel) ? s0.sel : 1, probe: Number.isFinite(s0.probe) ? s0.probe : 60, solved: s0.solved === true, found: s0.found === true, cam: s0.cam === true, log: Array.isArray(s0.log) ? s0.log.filter(q => q && typeof q === "object" && Array.isArray(q.layers)).slice(-40).map(M.cleanWall) : []};
        let r = M.solve(st.w), hot = "", ghost = null, wasWet = false; const done = new Set(), sound = (n, o) => ctx.sound?.play(n, o);
        function finish(id, msg) { if (done.has(id)) return; done.add(id); ctx.complete?.(id); sound("ding"); ctx.hint(msg); P.emit({x: (XL + edges(st.w).at(-1)) / 2, y: 200, count: 30, kind: "spark", spread: 6.283, speed: 280, life: 0.8, size: 4, color: "#ffe08a", drag: 1.5}); }

        // ── divar ──────────────────────────────────────────────────────
        function change(snd) { const L = st.w.layers; st.sel = fx.clamp(st.sel, 0, L.length - 1); r = M.solve(st.w); st.probe = fx.clamp(st.probe, 0, r.mm); sync(); if (snd) sound(snd, {volume: 0.6}); const wet = r.surface || r.slabWet || r.inside; if (wet && !wasWet) sound("drop", {volume: 0.4}); wasWet = wet; ctx.changed(); }
        function insert(m, at) {
            const L = st.w.layers; if (L.length >= M.MAX_LAYERS) return ctx.toast(`Divarda ən çoxu ${M.MAX_LAYERS} qat ola bilər.`, {kind: "warn"}); const free = M.MAX_MM - M.total(st.w), d = Math.min(M.MATERIALS[m].d, free); if (d < M.MATERIALS[m].min) return ctx.toast(`Divar ${M.MAX_MM} mm-dən qalın ola bilməz.`, {kind: "warn"});
            L.splice(at, 0, [m, M.fit(m, Math.floor(d / 10) * 10 || 1)]); st.sel = at; change("thud");
        }
        function remove(i) { if (st.w.layers.length < 2) return ctx.toast("Divarda ən azı bir qat qalmalıdır.", {kind: "warn"}); st.w.layers.splice(i, 1); change("whoosh"); }
        function move(i, to) { const L = st.w.layers, [l] = L.splice(i, 1); to = fx.clamp(to, 0, L.length); L.splice(to, 0, l); st.sel = to; change("thud"); }
        function thick(i, d) { const l = st.w.layers[i], v = Math.min(M.fit(l[0], d), l[1] + M.MAX_MM - M.total(st.w)); if (v === l[1]) return; l[1] = v; change(); }
        const slotAt = x => { const e = edges(st.w); let b = 0; e.forEach((q, i) => { if (Math.abs(q - x) < Math.abs(e[b] - x)) b = i; }); return b; }, layerAt = p => { const e = edges(st.w); if (p.y < TOP || p.y > BOT + 14 || p.x < XL - 8 || p.x > e.at(-1) + 8) return -1; let b = 0; for (let i = 0; i < st.w.layers.length; i++) if (p.x >= e[i]) b = i; return b; }, overWall = q => q.y > TOP - 40 && q.y < BOT + 20 && q.x > XL - 70 && q.x < edges(st.w).at(-1) + 90;

        // ── ölçmə və tapşırıqlar ───────────────────────────────────────
        function answer(txt) { const v = Number(txt.replace(",", ".")); if (!(v > 0)) return inp.message("R-i m²·K/W ilə yazın.", "error"); if (Math.abs(v / r.R - 1) > 0.03) return inp.message("Uyğun gəlmir: d-ni metrə çevirin, iki səth müqavimətini də əlavə edin.", "error"); st.solved = true; inp.message(`Düzdür: R = ${fmt(r.R, 3)}, U = 1/R = ${fmt(r.U0, 2)} W/(m²·K).`, "ok"); sync(); finish("resistance", `Hər kvadratmetr hər dərəcədə ${fmt(r.U0, 2)} W itirir. İndi izolyasiya sınayın.`); ctx.changed(); }
        function markDew() {
            if (r.dew === null) return ctx.toast(r.surface ? "Şeh artıq otaq səthindədir." : "Bu divarda şeh nöqtəsi yoxdur.", {kind: "warn"}); const e = st.probe - r.dew; if (Math.abs(e) > 5) { sound("error", {volume: 0.4}); return ctx.toast(e > 0 ? "Bura şeh nöqtəsindən soyuqdur." : "Bura şeh nöqtəsindən istidir.", {kind: "warn"}); }
            st.found = true; ctx.changed(); finish("dewpoint", `${fmt(r.dew, 0)} mm dərinlikdə divar ${fmt(r.td, 1)} °C-dir: buxar bura çatsa, suya çevrilər.`);
        }
        function log() {
            if (!st.solved) return ctx.toast("Əvvəlcə divarın R-ini hesablayın.", {kind: "warn"}); const w = M.cleanWall(JSON.parse(JSON.stringify(st.w))), wet = [r.surface && "səth", r.slabWet && "plitə küncü", r.inside && `içi, ${fmt(r.g.rate, 1)} q`].filter(Boolean).join("; "); st.log.push(w); if (st.log.length > 40) st.log.shift(); sound("pop", {volume: 0.5});
            table.add([w.layers.map(([m, d]) => `${M.MATERIALS[m].label.toLowerCase()} ${d}`).join(" + "), fmt(r.mm, 0), `${fmt(w.ti, 0)} / ${fmt(w.te, 0)} °C, ${fmt(w.rh, 0)} %`, fmt(r.U, 2), fmt(r.ts, 1), wet || "quru", fmt(r.gas, 0)]);
            if (M.hasInsulation(w) && r.U < 0.4) finish("insulate", `U = ${fmt(r.U, 2)}: izolyasiyanın müqaviməti qalan qatların cəmindən böyükdür.`);
            const twin = st.log.find(q => M.sameClimate(q, w) && M.sameLayers(q, w) && !M.sameOrder(q, w) && M.solve(q).inside !== r.inside); if (twin) finish("order", "R eynidir, amma quru divarda izolyasiya soyuq tərəfdədir: buxar soyuq qata çatmır.");
            if (w.slab && !r.slabWet && st.log.some(q => q.slab && M.sameClimate(q, w) && !M.sameOrder(q, w) && M.solve(q).slabWet)) finish("bridge", "Plitəni bayırdan örtən izolyasiya istilik körpüsünü bağladı.");
            if (M.isExam(w)) { const f = M.examFaults(w); if (!f.length) finish("winter", `Divar sınaqdan keçdi: U = ${fmt(r.U, 2)}, ${r.mm} mm, hər yer qurudur.`); else ctx.toast(`Sınaq: ${f[0]}.`, {kind: "warn"}); }
            ctx.changed();
        }
        function winter() { Object.assign(st.w, {ti: E.ti, te: E.te, rh: E.rh, slab: true}); change("whoosh"); ctx.hint("Sərt qış: U ≤ 0,25, qalınlıq ≤ 400 mm, hər yer quru olmalıdır."); }

        // ── səhnə ──────────────────────────────────────────────────────
        const inR = (p, q) => p.x >= q.x && p.x <= q.x + q.w && p.y >= q.y && p.y <= q.y + q.h;
        function what(p) {
            for (const [i, id] of Object.keys(M.MATERIALS).entries()) if (inR(p, swatch(i))) return "mat:" + id; if (Math.hypot(p.x - xOf(st.w, st.probe), p.y - PROBE_Y) < 23) return "probe";
            const l = st.w.layers[st.sel]; if (l && M.MATERIALS[l[0]].max > 1 && Math.hypot(p.x - edges(st.w)[st.sel + 1], p.y - KNOB_Y) < 21) return "knob"; const i = layerAt(p); return i < 0 ? "" : "layer:" + i;
        }
        stage.on("background", g => {
            const o = {w: st.w, r, sel: st.sel, cam: st.cam, hot, t: stage.time, probe: st.probe, known: st.found, solved: st.solved}; S.scene(g, W, H, stage.time, st.w); S.wall(g, o); S.water(g, o); S.profile(g, o);
            const l = st.w.layers[st.sel], m = M.MATERIALS[l[0]]; draw.tag(g, `${m.label}, ${l[1]} mm${m.l ? ` · λ ${fmt(m.l, m.l < 0.1 ? 3 : 2)}` : ""}${st.solved ? ` · R ${fmt(M.layerR(l), 2)}` : ""}`, fx.clamp((edges(st.w)[st.sel] + edges(st.w)[st.sel + 1]) / 2, 450, 1040), 466, {size: 14, bg: "#ffd447", color: "#2b1d00", border: "#8a5b00"});
            S.tray(g, hot); S.meter(g, o); if (ghost && overWall(ghost)) S.slot(g, edges(st.w)[slotAt(ghost.x)]);
        });
        stage.add({
            z: 30, get cursor() { return hot === "probe" || hot === "knob" ? "ew-resize" : "grab"; }, hit(p) { hot = what(p); return hot !== ""; },
            onPointerDown(p) {
                const k = what(p); if (!k) return null;
                if (k === "probe") return {move(q) { st.probe = Math.round(mmOf(st.w, fx.clamp(q.x, XL, edges(st.w).at(-1)))); pS.set(st.probe); }, up() { ctx.changed(); }};
                if (k === "knob") { const i = st.sel, x0 = edges(st.w)[i]; return {move(q) { thick(i, (q.x - x0) / (layerW([st.w.layers[i][0], 100]) / 100)); }}; }
                const isNew = k.startsWith("mat:"), i = isNew ? -1 : Number(k.slice(6)), id = isNew ? k.slice(4) : st.w.layers[i][0]; let far = false; if (!isNew) { st.sel = i; sync(); }
                return {move(q) { if (far || Math.hypot(q.x - p.x, q.y - p.y) > 12) { far = true; ghost = {id, x: q.x, y: q.y}; } }, up(q) { ghost = null; if (!far) { if (isNew) insert(id, st.w.layers.length); return; } if (overWall(q)) { const at = slotAt(q.x); if (isNew) insert(id, at); else move(i, at > i ? at - 1 : at); } else if (!isNew) remove(i); }};
            },
        });
        stage.add({z: 80, draw(g) { if (ghost) S.card(g, ghost.id, ghost.x - 60, ghost.y - 38, 120, 72, true); }});

        // ── panel ──────────────────────────────────────────────────────
        const RO = ctx.side.section("Ölçmələr").readouts([{id: "U", label: "U, plitə ilə birlikdə", unit: "W/(m²·K)", digits: 2, color: "#b0522f"}, {id: "R", label: "Divarın R-i", unit: "m²·K/W", digits: 2}, {id: "ts", label: "Otaq səthi", unit: "°C", digits: 1, color: "#c62f1e"}, {id: "td", label: "Şeh nöqtəsi", unit: "°C", digits: 1, color: "#1a7f9c"}, {id: "mm", label: "Qalınlıq", unit: "mm", digits: 0}, {id: "y", label: "İllik itki", unit: "kWh/m²", digits: 0}]);
        const Q = ctx.side.section("Ölçmə"), inp = Q.input({label: "Divarın R-i, m²·K/W", placeholder: "R", submitLabel: "Yoxla", onSubmit: answer}), pS = Q.slider({label: "Zondun dərinliyi", min: 0, max: M.MAX_MM, step: 1, value: st.probe, unit: "mm", digits: 0, onInput(v) { st.probe = Math.min(v, r.mm); }}), q1 = Q.row(); q1.button({label: "Şeh nöqtəsini nişanla", onClick: markDew}); q1.button({label: "Jurnala yaz", kind: "primary", onClick: log}); const camT = Q.toggle({label: "Termokamera", value: st.cam, onChange(v) { st.cam = v; ctx.changed(); }});
        const L = ctx.side.section("Qatlar"), lS = L.slider({label: "Seçilmiş qat (otaqdan küçəyə)", min: 1, max: M.MAX_LAYERS, step: 1, value: 1, digits: 0, onInput(v) { st.sel = Math.min(v, st.w.layers.length) - 1; sync(); }}), dS = L.slider({label: "Qatın qalınlığı", min: 10, max: 510, step: 10, value: 20, unit: "mm", digits: 0, onInput: v => { thick(st.sel, v); sync(); }}), l1 = L.row(); l1.button({label: "Otağa tərəf", onClick: () => st.sel > 0 && move(st.sel, st.sel - 1)}); l1.button({label: "Küçəyə tərəf", onClick: () => st.sel < st.w.layers.length - 1 && move(st.sel, st.sel + 1)}); l1.button({label: "Çıxar", onClick: () => remove(st.sel)});
        let pick = "wool"; L.chips({label: "Yeni qat", options: Object.entries(M.MATERIALS).map(([value, m]) => ({value, label: m.label})), value: pick, onChange(v) { pick = v; }}); L.button({label: "Seçilmiş qatın bayırına qoy", onClick: () => insert(pick, st.sel + 1)});
        const C = ctx.side.section("Hava və ev"), tS = C.slider({label: "Otaqda temperatur", min: 16, max: 26, step: 0.5, value: st.w.ti, unit: "°C", digits: 1, onInput(v) { st.w.ti = v; change(); }}), hS = C.slider({label: "Otaqda nisbi rütubət", min: 20, max: 90, step: 1, value: st.w.rh, unit: "%", digits: 0, onInput(v) { st.w.rh = v; change(); }}), eS = C.slider({label: "Küçədə temperatur", min: -25, max: 10, step: 0.5, value: st.w.te, unit: "°C", digits: 1, onInput(v) { st.w.te = v; change(); }}), bT = C.toggle({label: "Döşəmə plitəsi divarı deşir", value: st.w.slab, onChange(v) { st.w.slab = v; change("thud"); }});
        const cC = C.chips({label: "Şəhər", options: Object.entries(M.CITIES).map(([value, c]) => ({value, label: c.label})), value: st.w.city, onChange(v) { st.w.city = v; change(); }}), gS = C.slider({label: "Qazın qiyməti", min: 0.05, max: 1, step: 0.005, value: st.w.price, unit: "manat/m³", digits: 3, onInput(v) { st.w.price = v; change(); }}); C.button({label: "Sərt qış sınağı", onClick: winter});
        ctx.side.section("Necə işləyir").note("İstilik qatlardan ardıcıl keçir: R = Rsi + Σ d/λ + Rse, Rsi = 0,13, Rse = 0,04; U = 1/R. Şeh nöqtəsi Maqnus düsturu ilə, divarın içindəki kondensat Qlazer üsulu ilə tapılır: buxar təzyiqi doyma əyrisini keçə bilməz. Buxar müqaviməti: mineral pambıq μ = 1, kərpic 10, suvaq 15, əhəngdaşı 40, penoplast 60, beton 100. Plitə 3 m-lik mərtəbənin 0,2 m-ini tutur və son daşıyıcı qata qədər uzanır. İllik itki: U · dərəcə-gün · 24 (Bakı ≈ 1800, Gəncə ≈ 2200, Naxçıvan ≈ 2800, təxmini), qazan 90 %, qaz 9,3 kWh/m³; qiyməti özünüz təyin edin. Sadələşdirmə: axın birölçülü və sabitdir, günəş, külək və materialın nəmlənməsi nəzərə alınmır, küçədə rütubət 80 %-dir.");
        const c1 = ctx.bottom.chart({title: "Divarda temperatur", x: {label: "dərinlik, mm", min: 0}, y: {label: "°C"}, series: [{id: "T", color: "#c62f1e", label: "temperatur"}]}), c2 = ctx.bottom.chart({title: "Seçilmiş qat qalınlaşsa, U necə dəyişir", x: {label: "qalınlıq, mm", min: 0}, y: {label: "U, W/(m²·K)", min: 0}, series: [{id: "U", color: "#b0522f", label: "U"}, {id: "n", color: "#1f2937", label: "indi", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Qatlar (otaqdan), mm", "Cəmi", "Hava", "U", "Səth, °C", "Şeh", "Qaz, m³/il"], empty: "Hələ ölçmə yoxdur. R-i hesablayın, sonra divarları müqayisə edin."}); if (Array.isArray(s0.rows)) table.load(s0.rows);
        function sync() {
            const w = st.w, l = w.layers[st.sel] || w.layers[0], m = M.MATERIALS[l[0]]; RO.set("U", st.solved ? r.U : "?"); RO.set("R", st.solved ? r.R : "?"); RO.set("ts", r.ts); RO.set("td", r.td); RO.set("mm", r.mm); RO.set("y", st.solved ? r.year : "?"); lS.set(st.sel + 1); dS.set(l[1]); dS.el.hidden = m.max === 1; pS.set(st.probe); tS.set(w.ti); hS.set(w.rh); eS.set(w.te); bT.set?.(w.slab); cC.set(w.city); gS.set(w.price);
            let a = 0; c1.set("T", r.temps.map((t, i) => [i ? (a += w.layers[i - 1][1]) : 0, t])); c1.guides([{y: r.td, color: "#1a7f9c"}]); const c = []; if (st.solved && m.max > 1) for (let d = m.min; d <= m.max; d += 10) c.push([d, M.solve({...w, layers: w.layers.map((q, i) => (i === st.sel ? [q[0], d] : q))}).U]); c2.set("U", c); c2.set("n", c.length ? [[l[1], r.U]] : []);
        }
        st.sel = fx.clamp(st.sel, 0, st.w.layers.length - 1); st.probe = fx.clamp(st.probe, 0, r.mm); wasWet = r.surface || r.slabWet || r.inside; sync(); ctx.hint(HELLO);

        return {
            save: () => ({w: st.w, sel: st.sel, probe: st.probe, solved: st.solved, found: st.found, cam: st.cam, log: st.log, rows: table.rows()}),
            reset() { Object.assign(st, {w: M.cleanWall(null), sel: 1, probe: 60, solved: false, found: false, cam: false, log: []}); camT.set?.(false); done.clear(); ghost = null; r = M.solve(st.w); wasWet = false; table.clear(); inp.set(""); inp.message(""); P.clear(); sync(); ctx.hint(HELLO); },
            destroy() { ghost = null; P.clear(); },
        };
    },
};
