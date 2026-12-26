// Dizayn · İnterfeys dizaynı: uydurma kafe tətbiqinin telefon ekranı. Maket komponentlərdən yığılır və ölçülür, ekranların
// axını oxlarla qurulur, sonra 60 şərti istifadəçi maketdə eyni tapşırığı yerinə yetirir.
import * as M from "./design_mobile_model.js";
import {GREEN, RED, createScene} from "./design_mobile_scene.js";
import {MUTED, createUi, fitStage, inside, isNarrow, offscreen, show} from "./design_ui.js";

const MODES = [{value: "mock", label: "Maket"}, {value: "flow", label: "Axın"}, {value: "trial", label: "Sınaq"}];
const HAND = {right: "Sağ əl", left: "Sol əl"}, POSE = {sit: "Oturub", walk: "Yeriyərək"}, INK_NAMES = ["Tünd", "Ağ", "Boz", "Kərpic", "Göy", "Sarı"], FILL_NAMES = ["Ağ", "Krem", "Sarı", "Kərpic", "Göy", "Tünd"];
const REACH = ["rahat", "uzanmaqla", "çətin"], low = k => M.TYPES[k].name.toLowerCase();

export default {
    id: "design_mobile", title: "İnterfeys dizaynı",
    goal: "Telefon ekranını komponentlərdən yığın, istifadəçinin yolunu qısaldın və dizaynın səhvləri necə azaltdığını sınaqda ölçün.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 1040 : 720; }, pausable: false,
    tasks: [
        {id: "targets", text: "Maket: 5 komponentin hamısını qoyun; hər toxunma hədəfi ən azı 44 dp, əsas düymə 48 dp, hədəflərin arası isə 8 dp olsun"},
        {id: "thumb", text: "Baş barmaq zonası: əsas düyməni həm sağ, həm sol əlin rahat çatdığı yerə qoyun"},
        {id: "contrast", text: "Kontrast: 5 komponentin hamısında mətnlə fonun nisbəti ən azı 4,5 : 1 olsun"},
        {id: "flow", text: "Axın: sifarişi ən çoxu 7 toxunuşa endirin; məhsul, səbət və ödəniş qalsın, səbətdən menyuya qayıdış olsun, bir ekrandan 3-dən çox ox çıxmasın"},
        {id: "trial", text: "Sınaq (oturub): orta vaxtı xam maketin vaxtının yarısına endirin, səhv toxunuş 5 %-dən çox olmasın"},
        {id: "walk", text: "Sınaq (yeriyərək, sol əl): barmaq titrəyəndə də səhv toxunuş 8 %-dən çox olmasın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), small = ui.small, unfit = fitStage(stage), D = createScene(ctx, ui), {L} = D, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const memo = {}, base = () => (memo[st.pose + st.hand] ??= M.trial(M.ROUGH(), {pose: st.pose, hand: st.hand})), START = () => ({mode: "mock", lay: M.START(), edges: M.FLOW0(), sel: "button", hand: "right", pose: "sit", zone: false}), st = START();
        if (ctx.saved) { st.lay = M.restore(sv.lay); if (MODES.some(m => m.value === sv.mode)) st.mode = sv.mode; if (Array.isArray(sv.edges)) st.edges = [...new Set(sv.edges.filter(M.isEdge))].slice(0, 56); if (HAND[sv.hand]) st.hand = sv.hand; if (POSE[sv.pose]) st.pose = sv.pose; st.zone = sv.zone === true; if (st.lay[sv.sel]) st.sel = sv.sel; }
        let chk = M.inspect(st.lay), rep = M.flowReport(st.edges), run = null, link = null, hot = null; const parts = kit.fx.createParticles({z: 950}); stage.add(parts);
        const is = m => () => st.mode === m, mock = is("mock"), trial = is("trial"), cur = () => st.lay[st.sel];
        const won = new Set(); function win(id) { ctx.complete?.(id); if (!won.has(id)) { won.add(id); sound?.play("ding"); parts.emit({x: L.P.x + L.phone.w / 2, y: L.P.y + 120, count: 26, kind: "shard", speed: 260, spread: 5.5, life: 1.3, size: 6, color: "#e2a42b", gravity: 460, drag: 0.9}); } }

        // ── yoxlama ──
        function verdict() { const o = chk.ok, lay = st.lay; if (o.whole && o.size && o.gap) win("targets"); if (lay.button && o.thumb) win("thumb"); if (o.whole && o.contrast) win("contrast"); }
        function rows() {
            const o = chk.ok, s = chk.small[0], g = chk.gap, t = chk.thumb, w = chk.weak.length ? chk.weak.reduce((a, b) => (b.c < a.c ? b : a)) : null, least = Math.min(...chk.ratios.map(r => r.c)), hit = chk.hits[0];
            return [
                {ok: o.whole, name: "Komponentlər", short: "Tərkib", value: `${5 - chk.missing.length} / 5`, text: o.whole ? "Başlıq, sahə, siyahı, düymə və naviqasiya yerindədir." : `Çatışmır: ${chk.missing.map(low).join(", ")}.`},
                {ok: o.size, name: "Toxunma hədəfi", short: "Ölçü", value: chk.least ? `ən kiçiyi ${fmt(Math.min(chk.least.w, chk.least.h), 0)} dp` : "—", text: s ? `«${s.text}» ${fmt(s.w, 0)} × ${fmt(s.h, 0)} dp-dir, ən azı ${s.k === "button" ? 48 : 44} lazımdır. Böyüdün.` : "Hər hədəf ən azı 44 dp, əsas düymə 48 dp-dir."},
                {ok: o.gap, name: "Aralıq", short: "Ara", value: hit ? "üst-üstə düşür" : Number.isFinite(g.d) ? `ən darı ${fmt(g.d, 0)} dp` : "—", text: hit ? `${M.TYPES[hit[0]].name} və ${low(hit[1])} üst-üstə düşür. Ayırın.` : o.gap ? "Qonşu hədəflər bir-birindən ən azı 8 dp aralıdır." : `${g.a ? `${M.TYPES[g.a].name} və ${low(g.b)}` : "Hədəflər"} bir-birinə çox yaxındır, ən azı 8 dp lazımdır.`},
                {ok: o.thumb, name: "Baş barmaq zonası", short: "Barmaq", value: t ? `sağ: ${REACH[t.right]}, sol: ${REACH[t.left]}` : "—", text: o.thumb ? "Hər iki əlin baş barmağı düyməyə rahat çatır." : "Düyməni aşağıya, ekranın ortasına yaxın çəkin. Zonanı açıb baxın."},
                {ok: o.contrast, name: "Kontrast", short: "Kontrast", value: chk.ratios.length ? `ən zəifi ${fmt(least, 1)} : 1` : "—", text: w ? `${M.TYPES[w.k].name}: ${fmt(w.c, 1)} : 1, ən azı 4,5 : 1 lazımdır. Mətnin və ya fonun rəngini dəyişin.` : "Bütün mətnlər öz fonunda ən azı 4,5 : 1 seçilir."},
            ];
        }
        function touch(done = true) { chk = M.inspect(st.lay); run = null; if (done) { verdict(); ctx.changed(); } refresh(); }
        function select(k) { if (st.lay[k]) st.sel = k; refresh(); }
        function put(k) { if (st.lay[k]) { if (st.sel !== k) return select(k); return; } st.lay[k] = M.raw(k); st.sel = k; sound?.play("pop"); ctx.announce(`${M.TYPES[k].name} əlavə olundu. İndi yerini və ölçüsünü düzəldin.`); touch(); }
        function drop() { if (!cur()) return ctx.toast("Əvvəl maketdə bir komponentə toxunun.", {kind: "warn"}); delete st.lay[st.sel]; sound?.play("drop"); st.sel = M.KEYS.find(k => st.lay[k]) || "title"; touch(); }
        function paint(what, i) { if (!cur()) return ctx.toast("Əvvəl maketdə bir komponentə toxunun.", {kind: "warn"}); cur()[what] = i; sound?.play("tick"); touch(); }
        function setHand(h) { st.hand = h; c.hand.set(h); run = null; refresh(); ctx.changed(); }
        function setPose(p) { st.pose = p; c.pose.set(p); run = null; refresh(); ctx.changed(); }
        function setZone(v) { st.zone = v; c.zone.set(v); ctx.changed(); }

        // ── axın ──
        function relink() { rep = M.flowReport(st.edges); if (rep.ok) win("flow"); refresh(); ctx.changed(); }
        function connect(a, b) { const e = a + ">" + b; if (a === "done") return ctx.toast("«Hazırdır» son ekrandır, ondan ox çıxmır.", {kind: "warn"}); if (!M.isEdge(e)) return; if (st.edges.includes(e)) return ctx.toast("Bu ox artıq var.", {}); st.edges.push(e); sound?.play("clink"); relink(); }
        function cut(e) { const i = st.edges.indexOf(e); if (i < 0) return ctx.toast("Belə ox yoxdur.", {kind: "warn"}); st.edges.splice(i, 1); sound?.play("pop", {pitch: 0.7}); relink(); }
        function flowText() {
            if (!rep.way) return "Məqsədə yol yoxdur: məhsul, səbət və ödəniş bu ardıcıllıqla keçilməlidir."; if (rep.crowded.length) return `«${M.screen(rep.crowded[0]).name}» ekranından ${rep.exits[rep.crowded[0]]} ox çıxır. Artıq oxu üstündəki × ilə silin.`; if (rep.dead.length) return `«${M.screen(rep.dead[0]).name}» çıxılmaz ekrandır: ordan heç yerə ox yoxdur.`;
            if (rep.way.cost > M.FLOW_MAX) return "Hansı ekran məqsədə çatmaq üçün vacib deyil? Onun yanından keçən ox çəkin."; if (!rep.back) return "Səhv seçimi düzəltmək üçün səbətdən menyuya qayıdış oxu çəkin."; return "Axın hazırdır: yol qısadır, qayıdış var, seçim çox deyil.";
        }

        // ── sınaq ──
        function start() {
            const r = M.trial(st.lay, st); if (!r) { sound?.play("error", {volume: 0.5}); return ctx.toast(`Sınaq üçün maketdə sahə, siyahı, naviqasiya və düymə olmalıdır. Çatışmır: ${chk.missing.map(low).join(", ")}.`, {kind: "warn"}); }
            if (st.mode !== "trial") setMode("trial"); run = {res: r, n: 0, playing: true, pose: st.pose, hand: st.hand}; sound?.play("whoosh", {volume: 0.3});
        }
        function finish() {
            run.playing = false; const {res, pose, hand} = run; table.add([table.rows().length + 1, POSE[pose], HAND[hand], `${fmt(res.time, 1)} s`, `${fmt(res.err * 100, 1)} %`, `${res.wrong}`]); plot(); sound?.play(res.err <= M.TRIAL_ERR ? "pop" : "thud", {volume: 0.6});
            if (pose === "sit" && res.time <= base().time * (1 - M.TRIAL_GAIN) && res.err <= M.TRIAL_ERR) win("trial"); if (pose === "walk" && hand === "left" && res.err <= M.WALK_ERR) win("walk"); ctx.changed(); refresh();
        }
        const shown = () => (run && !run.playing ? run.res : null);
        function advice() { const r = shown(); if (run?.playing) return "Sınaq gedir: yaşıl nöqtə dəqiq, qırmızı × səhv toxunuşdur."; if (!r) return "«Başla» düyməsini basın: istifadəçilər sahəyə toxunur, qəhvə seçir, səbəti açır və sifariş edir."; const i = r.per.reduce((a, p, k) => (p.miss > r.per[a].miss ? k : a), 0); return r.per[i].miss ? `Ən çox səhv: «${M.STEPS[i].text}» addımında. ${r.per[i].miss} dəfə hədəfdən yan keçdi. Hədəfi böyüdün və ya aşağı çəkin.` : `Heç kim yanılmadı. Orta vaxt ${fmt(r.time, 1)} s.`; }
        const plot = () => chart.set("e", table.rows().map((r, i) => [i + 1, parseFloat(r[4].replace(",", "."))]));

        // ── rejim və səhnə ──
        function setMode(m) { st.mode = m; if (m !== "trial" && run?.playing) run = null; c.mode.set(m); for (const k in secs) show(secs[k], secs[k].modes.includes(m)); refresh(); ctx.changed(); }
        let list = rows();
        stage.on("update", (_d, real) => { if (run?.playing) { const was = Math.floor(run.n); run.n += real * run.res.n / 5.5; for (let i = was; i < Math.min(run.res.n, Math.floor(run.n)); i++) if (!run.res.touches[i].hit) { sound?.play("tick", {pitch: 0.6, volume: 0.6}); break; } if (run.n >= run.res.n) { run.n = run.res.n; finish(); } } });
        stage.on("background", g => {
            D.paper(g);
            if (st.mode === "flow") {
                if (!small) ui.label(g, "Bir kartdan digərinə çəkin: ox yaranır. Oxun üstündəki × onu silir. Yaşıl yol ən qısa yoldur.", 22, 82, {color: MUTED}); else ui.label(g, "Kartdan karta çəkin: ox yaranır, × silir", 20, 104, {size: 22, color: MUTED});
                D.flow(g, st, rep, link, hot); const r = small ? {x: 10, y: 890, w: 580, h: 142} : {x: 16, y: 634, w: 1168, h: 74}; D.sheet(g, r); const v = rep.way ? `${rep.way.cost} toxunuş` : "yol yoxdur", col = rep.way && rep.way.cost <= M.FLOW_MAX ? GREEN : RED;
                if (small) { ui.label(g, v, 28, 930, {size: 30, weight: 800, color: col}); ui.label(g, "hədəf: ən çoxu 7", 572, 930, {align: "right", color: MUTED}); ui.para(g, flowText(), 28, 966, 544, {size: 22}); } else { ui.label(g, v, 38, 682, {size: 32, weight: 800, color: col}); ui.label(g, "hədəf: ən çoxu 7", 250, 678, {color: MUTED}); ui.para(g, flowText(), 420, 666, 740, {size: 16.5}); } return;
            }
            const m = st.mode === "mock"; D.phone(g, st, chk, {grid: m, zone: true, outline: m});
            if (m) { if (cur()) D.selection(g, cur()); if (small) phoneCard(g); else { D.sheet(g, L.left); ui.label(g, "Komponentlər", 36, 104, {size: 18, weight: 800}); ui.label(g, "Mətnin rəngi", 36, 398, {}); ui.label(g, "Fonun rəngi", 36, 476, {}); ui.para(g, "Komponenti çəkin, sağ alt küncdən ölçüsünü dəyişin.", 36, 672, 250, {size: 15}); D.checks(g, list); } }
            else {
                if (run) D.touches(g, run.res, run.n, run.playing);
                if (small) { D.sheet(g, L.card); const r = shown(); ui.label(g, `Xam: ${fmt(base().time, 1)} s, səhv ${fmt(base().err * 100, 1)} %`, 28, 864, {color: MUTED}); ui.label(g, r ? `Sizin: ${fmt(r.time, 1)} s, səhv ${fmt(r.err * 100, 1)} %` : "Sizin: hələ ölçülməyib", 28, 900, {size: 26, weight: 800, color: r && r.err > M.TRIAL_ERR ? RED : GREEN}); ui.para(g, advice(), 28, 938, 544, {size: 22}); }
                else { D.sheet(g, L.left); ui.label(g, "İstifadəçi sınağı", 36, 104, {size: 18, weight: 800}); ui.para(g, "Tapşırıq: masanın nömrəsini yaz, qəhvə seç, səbəti aç, sifariş et.", 36, 134, 250, {size: 15.5}); ui.label(g, "Vəziyyət", 36, 294, {}); ui.label(g, "Telefonu tutan əl", 36, 390, {}); ui.para(g, "Barmaq hədəfin düz ortasına düşmür: toxunuşlar ətrafa səpələnir. Yeriyəndə və uzaq yerə çatanda səpələnmə artır. Model şərtidir.", 36, 560, 250, {size: 15}); D.results(g, base(), shown(), advice()); }
            }
        });
        function phoneCard(g) { D.sheet(g, L.card); ui.label(g, "Mətn", 26, 868, {}); ui.label(g, "Fon", 26, 922, {}); const bad = list.find(r => !r.ok); D.mark(g, 38, 962, !bad, 13); ui.para(g, bad ? bad.text : "Beş şərtin hamısı ödənib. «Sınaq» rejiminə keçin.", 62, 970, 516, {size: 22, lh: 1.2}); }
        ui.tabs(MODES, () => st.mode, setMode);

        // komponentlər: çəkmək və ölçü
        const pick = p => { if (!inside(L.phone, p)) return null; const q = D.toDp(p), hit = (k, pad) => st.lay[k] && inside(st.lay[k], q, pad); if (hit(st.sel, 4)) return st.sel; const all = [...M.KEYS].reverse(); return all.find(k => hit(k, 0)) || all.find(k => hit(k, 6)) || null; };
        stage.add({z: 100, cursor: "grab", hit: p => mock() && !!pick(p), onPointerDown(p0) { const k = pick(p0), a = {...st.lay[k]}; select(k); return {move(p) { const n = M.fit(k, {...st.lay[k], x: a.x + (p.x - p0.x) / L.P.k, y: a.y + (p.y - p0.y) / L.P.k}); if (n.x !== st.lay[k].x || n.y !== st.lay[k].y) { st.lay[k] = n; touch(false); } }, up: () => touch()}; }});
        const grip = ui.handle({z: 520, r: small ? 17 : 10, color: "#1769a0", cursor: "nwse-resize", visible: () => mock() && !!cur(), pos: () => { const r = D.box(cur()); return {x: Math.min(L.phone.x + L.phone.w - 8, r.x + r.w + 6), y: Math.min(L.phone.y + L.phone.h - 8, r.y + r.h + 6)}; }, set() {}});
        grip.onPointerDown = p0 => { const k = st.sel, a = {...cur()}; return {move(p) { const b = st.lay[k], w = Math.min(M.SCREEN.w - b.x, a.w + (p.x - p0.x) / L.P.k), h = Math.min(M.SCREEN.h - b.y, a.h + (p.y - p0.y) / L.P.k); st.lay[k] = M.fit(k, {...b, w, h}); touch(false); }, up: () => touch()}; };
        // sol (telefonda sağ) sütun
        const col = (i, h = 44) => (small ? {x: 466, y: 92 + i * 60, w: 122, h: 52} : {x: 36, y: 116 + i * 52, w: 248, h});
        M.KEYS.forEach((k, i) => ui.button(col(i), () => (st.lay[k] ? "" : "+ ") + (small && k === "nav" ? "Naviq." : M.TYPES[k].name), () => put(k), {visible: mock, active: () => !!st.lay[k] && st.sel === k}));
        const sw = (what, i) => { const y = what === "ink" ? (small ? 838 : 408) : (small ? 892 : 486); return small ? {x: 100 + i * 80, y, w: 72, h: 46} : {x: 36 + i * 42, y, w: 38, h: 38}; };
        for (const [what, set] of [["ink", M.INKS], ["fill", M.FILLS]]) set.forEach((color, i) => { const r = sw(what, i); stage.add({z: 700, hit: p => mock() && inside(r, p, 2), onClick: () => paint(what, i), draw(g, _s, {hovered}) { if (!mock()) return; const on = cur()?.[what] === i; g.fillStyle = color; kit.draw.roundRect(g, r.x, r.y, r.w, r.h, 9); g.fill(); g.lineWidth = on ? 4 : 1.5; g.strokeStyle = on ? "#1769a0" : hovered ? "#1f2a37" : "rgba(31,42,55,.4)"; g.stroke(); }}); });
        const zoneR = small ? {x: 466, y: 420, w: 122, h: 52} : {x: 36, y: 540, w: 248, h: 44};
        ui.button(zoneR, () => (small ? (st.zone ? "Zona ✓" : "Zona") : `Baş barmaq zonası${st.zone ? " ✓" : ""}`), () => setZone(!st.zone), {visible: () => st.mode === "mock", active: () => st.zone});
        ui.button(small ? {x: 466, y: 480, w: 122, h: 52} : {x: 36, y: 592, w: 120, h: 44}, () => HAND[st.hand], () => setHand(st.hand === "right" ? "left" : "right"), {visible: mock}); ui.button(small ? {x: 466, y: 540, w: 122, h: 52} : {x: 164, y: 592, w: 120, h: 44}, "Sil", drop, {visible: mock});
        ui.button(small ? {x: 466, y: 92, w: 122, h: 60} : {x: 36, y: 196, w: 248, h: 52}, () => (run?.playing ? "Gedir…" : "Başla"), () => { if (!run?.playing) start(); }, {visible: trial, kind: "primary"});
        Object.entries(POSE).forEach(([k, t], i) => ui.button(small ? {x: 466, y: 180 + i * 60, w: 122, h: 52} : {x: 36 + i * 128, y: 306, w: 120, h: 44}, t, () => setPose(k), {visible: trial, active: () => st.pose === k})); Object.entries(HAND).forEach(([k, t], i) => ui.button(small ? {x: 466, y: 320 + i * 60, w: 122, h: 52} : {x: 36 + i * 128, y: 402, w: 120, h: 44}, t, () => setHand(k), {visible: trial, active: () => st.hand === k}));
        ui.button(small ? {x: 466, y: 460, w: 122, h: 52} : {x: 36, y: 470, w: 248, h: 44}, () => (small ? (st.zone ? "Zona ✓" : "Zona") : `Baş barmaq zonası${st.zone ? " ✓" : ""}`), () => setZone(!st.zone), {visible: trial, active: () => st.zone});
        // oxlar
        const flow = is("flow"), cardAt = p => M.SCREENS.find(s => inside(D.cardOf(s.id), p, 4))?.id, cutAt = p => { let best = null, d = small ? 30 : 18; for (const e of st.edges) { const q = D.knob(e), k = Math.hypot(q.x - p.x, q.y - p.y); if (k < d) { d = k; best = e; } } return best; };
        stage.add({z: 300, hit: p => flow() && !!cutAt(p), onClick: p => { const e = cutAt(p); if (e) cut(e); }});
        stage.add({z: 200, cursor: "crosshair", hit: p => flow() && !!cardAt(p), onPointerDown(p0) { const from = cardAt(p0); return {move(p) { link = {from, x: p.x, y: p.y}; const t = cardAt(p); hot = t && t !== from ? t : null; }, up(p) { const to = cardAt(p); link = hot = null; if (to && to !== from) connect(from, to); }}; }});

        // ── yan panel ──
        const c = {}, secs = {}, sec = (id, title, modes) => { const s = ctx.side.section(title); s.modes = modes; return (secs[id] = s); };
        const read = ctx.side.section("Ölçmələr").readouts([{id: "a", label: "Seçilmiş komponent", wide: true}, {id: "size", label: "Ən kiçik hədəf"}, {id: "gap", label: "Ən dar ara"}, {id: "thumb", label: "Əsas düymə", wide: true}, {id: "con", label: "Ən zəif kontrast"}, {id: "flow", label: "Ən qısa yol", color: "#1d6b45"}, {id: "run", label: "Son sınaq", wide: true, color: "#c2452d"}]);
        c.mode = ctx.side.section("Rejim").chips({options: MODES, value: st.mode, onChange: setMode});
        const mk = sec("mock", "Seçilmiş komponent", ["mock"]); c.sel = mk.chips({label: "Komponent", options: M.KEYS.map(k => ({value: k, label: M.TYPES[k].name})), value: st.sel, onChange: k => (st.lay[k] ? select(k) : put(k))}); mk.button({label: "Komponenti sil", onClick: drop});
        for (const [k, label, max] of [["x", "Soldan", 360], ["y", "Yuxarıdan", 600], ["w", "En", 360], ["h", "Hündürlük", 360]]) c[k] = mk.slider({label, min: 0, max, step: 4, digits: 0, unit: "dp", onInput: v => { if (cur()) { st.lay[st.sel] = M.fit(st.sel, {...cur(), [k]: v}); touch(false); } }, onChange: () => touch()});
        c.ink = mk.chips({label: "Mətnin rəngi", options: M.INKS.map((color, value) => ({value, color, label: INK_NAMES[value]})), value: 0, onChange: i => paint("ink", i)}); c.fill = mk.chips({label: "Fonun rəngi", options: M.FILLS.map((color, value) => ({value, color, label: FILL_NAMES[value]})), value: 0, onChange: i => paint("fill", i)});
        const fl = sec("flow", "Oxlar", ["flow"]), names = M.SCREENS.map(s => ({value: s.id, label: s.name})); c.from = fl.chips({label: "Haradan", options: names.filter(n => n.value !== "done"), value: "home"}); c.to = fl.chips({label: "Haraya", options: names, value: "menu"}); const fr = fl.row(); fr.button({label: "Ox çək", kind: "primary", onClick: () => connect(c.from.get(), c.to.get())}); fr.button({label: "Oxu sil", onClick: () => cut(c.from.get() + ">" + c.to.get())}); fl.button({label: "İlkin axını qaytar", onClick: () => { st.edges = M.FLOW0(); relink(); }});
        const tr = sec("trial", "Sınağın şəraiti", ["trial"]); tr.button({label: "Sınağı başla", kind: "primary", onClick: () => { if (!run?.playing) start(); }}); c.pose = tr.chips({label: "Vəziyyət", options: Object.entries(POSE).map(([value, label]) => ({value, label})), value: st.pose, onChange: setPose});
        const hd = sec("hand", "Baş barmaq", ["mock", "trial"]); c.hand = hd.chips({label: "Telefonu tutan əl", options: Object.entries(HAND).map(([value, label]) => ({value, label})), value: st.hand, onChange: setHand}); c.zone = hd.toggle({label: "Zonanı göstər", value: st.zone, onChange: setZone});
        ctx.side.section("Necə işləyir").note("Ölçü vahidi dp-dir: ekranın sıxlığından asılı olmayan nöqtə. 44 (Apple) və 48 dp (Material Design) istehsalçıların tövsiyəsidir, barmağın ucu təxminən bu qədər yer tutur. Kontrast WCAG düsturu ilə, (L₁ + 0,05) / (L₂ + 0,05) kimi hesablanır. Baş barmaq zonası və istifadəçi modeli şərtidir: vaxt Fitts qanununun formasındadır (hədəf uzaq və kiçik olduqca vaxt artır), toxunuş isə hədəfin ortası ətrafında təsadüfi səpələnir. Real layihədə maket real insanlarla yoxlanılır.");
        const chart = ctx.bottom.chart({title: "Hər sınaqda səhv toxunuş, %", x: {label: "sınaq", min: 1}, y: {label: "%", min: 0}, series: [{id: "e", color: "#c2452d"}]}), table = ctx.bottom.table({columns: ["№", "Vəziyyət", "Əl", "Orta vaxt", "Səhv toxunuş", "Başqa hədəfə dəydi"], max: 30}); table.load(sv.rows); plot();
        function refresh() {
            list = rows(); const b = cur(), r = shown(), t = chk.thumb; read.set("a", b ? `${M.TYPES[st.sel].name}: ${b.w} × ${b.h} dp, kontrast ${fmt(M.contrast(M.INKS[b.ink], M.FILLS[b.fill]), 1)} : 1` : "—"); read.set("size", chk.least ? `${fmt(Math.min(chk.least.w, chk.least.h), 0)} dp` : "—"); read.set("gap", chk.hits.length ? "üst-üstə" : Number.isFinite(chk.gap.d) ? `${fmt(chk.gap.d, 0)} dp` : "—");
            read.set("thumb", t ? `sağ əl: ${REACH[t.right]}, sol əl: ${REACH[t.left]}` : "düymə yoxdur"); read.set("con", chk.ratios.length ? `${fmt(Math.min(...chk.ratios.map(q => q.c)), 1)} : 1` : "—"); read.set("flow", rep.way ? `${rep.way.cost} toxunuş` : "yoxdur"); read.set("run", r ? `${fmt(r.time, 1)} s, səhv ${fmt(r.err * 100, 1)} %` : "—");
            c.sel.set(b ? st.sel : null); if (b) { for (const k of ["x", "y", "w", "h"]) c[k].set(b[k]); c.ink.set(b.ink); c.fill.set(b.fill); }
        }
        for (const k in secs) show(secs[k], secs[k].modes.includes(st.mode)); refresh();
        return {
            save: () => ({mode: st.mode, lay: st.lay, edges: st.edges, sel: st.sel, hand: st.hand, pose: st.pose, zone: st.zone, rows: table.rows()}),
            /** «Sərgiyə göndər»: maket və axın, idarəetmə hissələri olmadan. */
            picture() { const wide = {stage: {W: 1200, H: 720, time: 0}, kit}, cv = offscreen(1600, 1000); createScene(wide, createUi(wide)).art(cv.getContext("2d"), st, rep); return cv; },
            reset() { Object.assign(st, START()); run = null; won.clear(); chk = M.inspect(st.lay); rep = M.flowReport(st.edges); table.clear(); plot(); c.hand.set("right"); c.pose.set("sit"); c.zone.set(false); setMode("mock"); },
            destroy() { unfit(); },
        };
    },
};
