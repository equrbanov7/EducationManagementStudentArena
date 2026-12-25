// Detektiv · Muzeydə oğurluq. Üç mərhələ: 1) qaranlıq zalda dörd alətlə gizli izləri tapmaq; 2) şüşənin əmsalını və
// lampanın soyumasını ölçmək; 3) lövhədə zəncir qurub yalnız kifayət qədər dəlillə ittiham etmək. Hər iş seed ilə qurulur.
import * as M from "./det_museum_model.js";
import {BEAM, createHall} from "./det_museum_hall.js";
import {BTN, HK, LIST, PLOT, PX, PY, RAIL, createBench, inside, plotDeg, plotT, railT} from "./det_museum_bench.js";
import {CARD, TIME, TRAY, accuseBtn, createBoard, person, slotRect} from "./det_museum_board.js";

const MODES = [["hall", "1. Zal"], ["bench", "2. Ölçmə"], ["board", "3. Lövhə"]], TOOLBAR = {x: 688, y: 658, w: 122, h: 48, gap: 126};
const HINT = {hall: "Alətləri dəyişin, gizli izi görəndə üstünə basın.", bench: "Qırıq yağda itənə qədər qızdırıcını çəkin.", board: "Kartı addıma və ya şəxsin vərəqinə çəkin."};
const SEEN = {shoe: "Tozda ayaq izi qalıb. Yan işıq naxışı kölgə ilə göstərir.", lock: "Kilidin ətrafında təzə metal cızıqları: kilidi yastı uclu alətlə açıblar.", fibre: "Vitrinin kənarına ilişmiş liflər: rəngi hələ parlaqdır.", box: "Konsolun üstündə tozsuz düzbucaqlı: buraya oturacağı belə olan çanta qoyulub.", ink: "Qapı dəstəyində barmaqla sürtülmüş marker boyası, yalnız UB-də işıq saçır.", glass: "Qapının yanında təzə şüşə qırığı. Vitrindəndirmi? Bunu ölçmə masasında yoxlayın.", varnish: "Tablonun köhnə lak ləkəsi UB-də parlayır, amma üstünü toz örtüb.", hair: "Boz tük. Üstündə qalın toz var, çoxdan burada qalıb.", crack: "Boya qatında çatlar. Onların içinə də toz dolub."};
const fin = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

export default {
    id: "det_museum",
    title: "Muzeydə oğurluq",
    goal: "Qaranlıq zalda gizli izləri tapın, şüşəni və oğurluğun vaxtını ölçün, əsəri kimin götürdüyünü dəlillərlə sübut edin.",
    width: 1200, height: 720,
    tasks: [
        {id: "tools", text: "UB lampa, yan işıq və böyüdücünün hər biri ilə ən azı bir gizli iz tapın"},
        {id: "fresh", text: "Oğurluqdan qalan altı təzə izin hamısını tapın (toz altındakı köhnə izlər sayılmır)"},
        {id: "glass", text: "Vitrin şüşəsinin və qapının yanındakı qırığın sındırma əmsalını ±0,0004 dəqiqliklə ölçüb müqayisə edin"},
        {id: "time", text: "Lampanı ən azı dörd dəfə ölçün və soyuma əyrisi ilə oğurluğun vaxtını ±4 dəqiqə dəqiqliklə tapın"},
        {id: "chain", text: "Lövhədə hadisənin zəncirini qurun: giriş, kilidin açılması, götürmə, çıxış"},
        {id: "accuse", text: "Ən azı altı uyğun dəlillə (şüşə və vaxt daxil) günahkarı göstərin, ittihamda ziddiyyət qalmasın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, fmt} = kit, H = createHall(), B = createBench(kit), V = createBoard(kit, B), IDS = Object.keys(M.TRACES);
        const fresh = (seed = 1 + Math.floor(Math.random() * 1e5)) => ({seed, mode: "hall", tool: "torch", found: [], slots: {}, links: [], T: 30, cur: "ref", meas: {}, reads: 0, t0: 1320, k: 0.012, time: null, solved: false, sel: null});
        const st = Object.assign(fresh(), restore(ctx.saved));
        let c = M.makeCase(st.seed), beam = {x: 600, y: 360, tx: 600, ty: 360, idle: true}, flash = 0, pop = null, drag = null, verdict = null, hot = null, live = null, over = -1, miss = null;
        const sparks = fx.createParticles({z: 90}), is = m => st.mode === m, m = () => ({T: st.meas, t0: st.time}), points = () => Array.from({length: st.reads}, (_, i) => M.reading(c, i));

        function restore(s) {
            if (!s || typeof s !== "object" || !Number.isFinite(s.seed)) return {};
            const o = {seed: Math.max(1, Math.abs(Math.round(s.seed)) % 1e6)}, C = M.makeCase(o.seed), arr = v => (Array.isArray(v) ? v : []);
            if (MODES.some(v => v[0] === s.mode)) o.mode = s.mode; if (M.TOOLS.some(v => v.id === s.tool)) o.tool = s.tool;
            o.found = [...new Set(arr(s.found).filter(id => typeof id === "string" && Object.hasOwn(M.TRACES, id)))]; o.slots = {};
            if (s.slots && typeof s.slots === "object") for (const id of o.found) if (M.STEPS.some(q => q.id === s.slots[id]) && Object.values(o.slots).filter(v => v === s.slots[id]).length < 2) o.slots[id] = s.slots[id];
            o.T = fin(s.T, M.OIL.min, M.OIL.max, 30); o.meas = {}; if (s.meas && typeof s.meas === "object") for (const id of M.SAMPLES) if (M.measuredOk(C, id, s.meas[id]) && (id !== "glass" || o.found.includes("glass"))) o.meas[id] = s.meas[id];
            if (M.SAMPLES.includes(s.cur)) o.cur = s.cur; o.reads = Math.round(fin(s.reads, 0, M.READS, 0)); o.t0 = fin(s.t0, 1225, 1330, 1320); o.k = fin(s.k, 0.005, 0.06, 0.012);
            o.time = Number.isFinite(s.time) && Math.abs(s.time - C.truth.time) <= M.T_TOL ? s.time : null; o.links = [...new Set(arr(s.links).filter(l => typeof l === "string" && /^[a-z]+[0-3]$/.test(l) && (o.found.includes(l.slice(0, -1)) || (l.startsWith("time") && o.time != null))))];
            o.solved = s.solved === true && M.judge(C, C.thief, o.links, o.slots, {T: o.meas, t0: o.time}).ok; return o;
        }
        const win = (id, text, x = 600, y = 300) => { ctx.sound?.play("ding"); if (text) ctx.hint(text); ctx.complete?.(id); sparks.emit({x, y, count: 26, kind: "spark", spread: 6.283, speed: 320, life: 0.8, size: 4, color: "#ffd98a", gravity: 360, drag: 1.4}); };

        // ── 1. zal ──────────────────────────────────────────────────────
        const traces = tool => IDS.filter(id => M.TRACES[id].tool === tool).map(id => ({id, ...c.spots[id], done: st.found.includes(id)}));
        function collect() {
            const t = traces(st.tool).find(q => Math.hypot(q.x - beam.x, q.y - beam.y) < 34);
            if (!t) { miss = {x: beam.x, y: beam.y, t: 1.4}; ctx.sound?.play("tick", {volume: 0.4}); return; }
            if (t.done) { ctx.toast("Bu iz artıq götürülüb.", {}); return; }
            st.found.push(t.id); flash = 1; miss = null; pop = {id: t.id, t: 7}; ctx.sound?.play("clink"); ctx.sound?.play("click"); const T = M.TRACES[t.id], v = M.value(c, t.id, m());
            table.add([T.name, M.TOOLS.find(q => q.id === T.tool).name, v]); note.set(`${T.name}: ${v}. ${SEEN[t.id]}`); ctx.hint("");
            if (["uv", "rake", "lens"].every(q => st.found.some(id => M.TRACES[id].tool === q))) ctx.complete?.("tools");
            if (!M.TRACES[t.id].old && M.FRESH.every(id => st.found.includes(id))) win("fresh", "Altı təzə iz tapıldı. İndi «2. Ölçmə»yə keçin.", t.x, t.y);
            st.sel = t.id; sync(); ctx.changed();
        }
        stage.add({z: 2, cursor: "none", hit: p => is("hall") && p.y > 54 && p.y < TOOLBAR.y - 6, onPointerDown(p) {
            aim(p.x, p.y); let far = false; return {move(q) { if (Math.hypot(q.x - p.x, q.y - p.y) > 14) far = true; aim(q.x, q.y); }, up() { if (!far && Math.hypot(beam.x - beam.tx, beam.y - beam.ty) < 14) collect(); }};
        }});
        function aim(x, y) { beam.idle = false; beam.tx = Math.max(10, Math.min(1190, x)); beam.ty = Math.max(60, Math.min(650, y)); bx.set(beam.tx); by.set(beam.ty); }
        let lastP = null;
        stage.on("update", (dt, real) => {
            const p = stage.pointer; if (is("hall") && p.inside && p !== lastP && p.y > 54 && p.y < TOOLBAR.y - 6 && lastP) aim(p.x, p.y); lastP = p;
            if (beam.idle) { beam.tx = 600 + Math.sin(stage.time * 0.55) * 330; beam.ty = 330 + Math.sin(stage.time * 0.83) * 130; }
            const q = Math.min(1, real * 13); beam.x += (beam.tx - beam.x) * q; beam.y += (beam.ty - beam.y) * q; flash = Math.max(0, flash - real * 2.6); if (pop && (pop.t -= real) <= 0) pop = null; if (miss && (miss.t -= real) <= 0) miss = null; sparks.update(dt);
        });
        const toolRect = i => ({x: TOOLBAR.x + i * TOOLBAR.gap, y: TOOLBAR.y, w: TOOLBAR.w, h: TOOLBAR.h});
        function toolIcon(g, id, x, y, on) { g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = on ? "#2a1b04" : "#e9d9b0"; g.lineWidth = 2.4; g.lineCap = "round"; if (id === "lens") { g.beginPath(); g.arc(-2, -3, 7, 0, 6.283); g.moveTo(3, 2); g.lineTo(9, 9); g.stroke(); } else { if (id === "rake") g.rotate(0.9); g.fillRect(-9, -4, 11, 8); g.beginPath(); g.moveTo(2, -4); g.lineTo(8, -7); g.lineTo(8, 7); g.lineTo(2, 4); g.fill(); g.strokeStyle = id === "uv" ? "#a183ff" : on ? "#fff" : "#ffd98a"; g.beginPath(); g.moveTo(12, -5); g.lineTo(16, -7); g.moveTo(12, 0); g.lineTo(17, 0); g.moveTo(12, 5); g.lineTo(16, 7); g.stroke(); } g.restore(); }
        stage.add({z: 60, cursor: "pointer", hit(p) { over = is("hall") ? M.TOOLS.findIndex((_, i) => inside(toolRect(i), p)) : -1; return over >= 0; }, onClick(p) { const i = M.TOOLS.findIndex((_, j) => inside(toolRect(j), p)); if (i >= 0) setTool(M.TOOLS[i].id); }, draw(g, s, o) {
            if (!is("hall")) return; B.box(g, TOOLBAR.x - 8, TOOLBAR.y - 7, 520 - 4, TOOLBAR.h + 13, 12, "rgba(42,24,12,.92)", "rgba(240,205,116,.45)");
            M.TOOLS.forEach((t, i) => { const r = toolRect(i), on = st.tool === t.id; B.box(g, r.x, r.y, r.w, r.h, 9, on ? "#f0cd74" : o.hovered && over === i ? "#6a4524" : "#4a2e18", "rgba(255,230,170,.35)"); toolIcon(g, t.id, r.x + 20, r.y + 24, on); B.text(g, t.name, r.x + 40, r.y + 29, 13.5, on ? "#2a1b04" : "#f6ead0", "left", 800); });
        }});
        function drawHall(g) {
            H.dark(g); if (!st.solved || st.tool !== "torch") H.beam(g, st.tool, beam.x, beam.y, traces(st.tool), c, stage.time);
            if (st.tool !== "lens" && !beam.idle) { g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.5; g.beginPath(); g.arc(beam.x, beam.y, 5, 0, 6.283); g.stroke(); }
            if (miss) kit.draw.tag(g, "burada bu işıqda iz görünmür", Math.max(130, Math.min(1070, miss.x)), miss.y - 40, {bg: "rgba(20,14,8,.86)", color: "#f6ead0", border: "rgba(255,230,170,.4)"});
            B.box(g, 1054, 10, 134, 36, 9, "rgba(42,24,12,.92)", "rgba(240,205,116,.45)"); B.text(g, `Təzə izlər: ${st.found.filter(id => !M.TRACES[id].old).length}/6`, 1121, 33, 14, "#f0cd74", "center", 800);
            if (pop) { const k = Math.min(1, (7 - pop.t) * 5, pop.t * 3), right = c.spots[pop.id].x < 600; g.save(); g.globalAlpha = Math.max(0, k); g.translate(right ? 1010 : 60, 210); g.scale(1.45, 1.45); V.card(g, c, pop.id, 0, 0, m()); g.restore(); g.globalAlpha = Math.max(0, k); const px = right ? 958 : 20; g.font = kit.draw.font(14, 600); const ls = wrap(g, SEEN[pop.id], 204).slice(0, 5); g.fillStyle = "#f7f0df"; g.fillRect(px, 372, 222, 14 + ls.length * 19); g.fillStyle = "#2b1a08"; g.textAlign = "center"; ls.forEach((l, i) => g.fillText(l, px + 111, 394 + i * 19)); g.globalAlpha = 1; }
            if (flash > 0) { g.fillStyle = `rgba(255,255,255,${flash * 0.7})`; g.fillRect(0, 0, 1200, 720); }
        }

        // ── 2. ölçmə ─────────────────────────────────────────────────────
        const names = () => M.SAMPLES.map(id => ({id, name: id === "ref" ? "Vitrin şüşəsi" : id === "glass" ? "Zaldakı qırıq" : `Paltar: ${c.people[+id[1]].name}`, lock: id === "glass" && !st.found.includes("glass"), n: st.meas[id] != null ? M.oilN(st.meas[id]) : null}));
        const usable = () => !(st.cur === "glass" && !st.found.includes("glass"));
        function setT(T) { st.T = T; tS.set(T); }
        function noteGlass() {
            if (!usable()) return ctx.toast("Bu qırığı əvvəlcə zalda tapın.", {kind: "warn"});
            if (!M.measuredOk(c, st.cur, st.T)) { ctx.sound?.play("error"); return ctx.toast("Qırığın konturu hələ görünür. Tam itənə qədər temperaturu dəyişin.", {kind: "warn"}); }
            st.meas[st.cur] = st.T; const it = names().find(q => q.id === st.cur); table.add([it.name, `${fmt(st.T, 1)} °C-də itir`, `n = ${fmt(M.oilN(st.T), 4)}`]); ctx.sound?.play("pop");
            const a = st.meas.ref, b = st.meas.glass; if ((st.cur === "ref" || st.cur === "glass") && a != null && b != null) win("glass", `Fərq ${fmt(Math.abs(M.oilN(a) - M.oilN(b)), 4)}: qırıq vitrindəndir. İndi paltarlar.`, 246, 312);
            sync(); ctx.changed();
        }
        function read() { if (st.reads >= M.READS) return ctx.toast("Ölçmələr bitib: lampa artıq soyuyub.", {}); st.reads++; const p = M.reading(c, st.reads - 1); ctx.sound?.play("tick"); live = {T: p.T + 3}; stage.tween(live, {T: p.T}, 0.5); sync(); ctx.changed(); if (st.reads === 4) ctx.hint("İki dəstəklə əyrini nöqtələrdən keçirin."); }
        function noteTime() {
            const pts = points(); if (pts.length < 4) return ctx.toast("Ən azı dörd ölçmə lazımdır.", {kind: "warn"});
            if (!M.timeOk(c, pts, st.t0, st.k)) { ctx.sound?.play("error"); return ctx.toast(M.rms(c, pts, st.t0, st.k) > 0.5 ? "Əyri nöqtələrdən keçmir. Hər iki dəstəyi tənzimləyin." : "Əyri yaxındır, amma dəqiq deyil. Daha çox ölçmə aparıb fərqi azaldın.", {kind: "warn"}); }
            st.time = Math.round(st.t0); table.add(["Lampa", `${pts.length} ölçmə, k = ${fmt(st.k, 4)} 1/dəq`, `söndü: ${M.clock(st.time)}`]); win("time", `Vitrinin açılma vaxtı: ${M.clock(st.time)}.`, PX(st.t0), 220); sync(); ctx.changed();
        }
        const kHandle = () => ({x: PX(HK), y: PY(M.cool(HK, st.t0, st.k, c.lamp.T0, c.lamp.Ta))});
        function setFit(t0, k) { st.t0 = fin(Math.round(t0 * 2) / 2, 1225, 1330, st.t0); st.k = fin(Math.round(k * 5000) / 5000, 0.005, 0.06, st.k); t0S.set(st.t0); kS.set(st.k); lnChart(); }
        const benchHit = p => { const h = kHandle(); if (Math.hypot(p.x - h.x, p.y - h.y) < 24) return "k"; if (Math.hypot(p.x - PX(st.t0), p.y - PY(c.lamp.T0)) < 26 || (Math.abs(p.x - PX(st.t0)) < 12 && p.y > PLOT.y0 && p.y < 556)) return "t0"; if (p.x > RAIL.x0 - 20 && p.x < RAIL.x1 + 20 && Math.abs(p.y - RAIL.y) < 24) return "T"; for (const b in BTN) if (inside(BTN[b], p)) return b; const i = Math.floor((p.y - LIST.y) / LIST.gap); return p.x > LIST.x && p.x < LIST.x + LIST.w && i >= 0 && i < 6 ? "s" + i : null; };
        stage.add({z: 4, cursor: "pointer", hit(p) { if (!is("bench")) return false; hot = benchHit(p); return !!hot; }, onPointerDown(p) {
            const h = benchHit(p); if (h === "T") { setT(railT(p.x)); return {move(q) { setT(railT(q.x)); }, up() { ctx.changed(); }}; }
            if (h === "t0") return {move(q) { hot = h; setFit(plotT(q.x), st.k); }, up() { ctx.changed(); }};
            if (h === "k") return {move(q) { hot = h; const u = (plotDeg(q.y) - c.lamp.Ta) / (c.lamp.T0 - c.lamp.Ta); setFit(st.t0, u > 0.01 && u < 0.99 ? -Math.log(u) / (HK - st.t0) : st.k); }, up() { ctx.changed(); }};
            return {up(q) { if (benchHit(q) !== h) return; if (h === "note") noteGlass(); else if (h === "read") read(); else if (h === "time") noteTime(); else setSample(M.SAMPLES[+h[1]]); }};
        }});
        function setSample(id) { st.cur = id; sC.set(id); if (!usable()) ctx.toast("Bu qırığı əvvəlcə zalda tapın.", {}); }

        // ── 3. lövhə ─────────────────────────────────────────────────────
        const cards = () => [...st.found, ...(st.time != null ? ["time"] : [])], linksOf = i => cards().filter(id => st.links.includes(id + i));
        function layout() {
            const o = {}; M.STEPS.forEach((s, i) => { const l = st.found.filter(id => st.slots[id] === s.id), q = slotRect(i); l.forEach((id, j) => { o[id] = {x: l.length === 1 ? q.x + 65 : q.x + 12 + j * 106, y: q.y + 30}; }); });
            st.found.filter(id => !st.slots[id]).forEach((id, j) => { o[id] = {x: TRAY.x + 16 + j * 116, y: TRAY.y + 13}; }); if (st.time != null) o.time = {x: TIME.x + 62, y: TIME.y + 30}; return o;
        }
        const cardAt = p => { const o = layout(); return Object.keys(o).find(id => inside({...o[id], ...CARD}, p)) || null; }, personAt = p => [0, 1, 2, 3].find(i => inside(person(i), p)) ?? -1;
        function toggleLink(id, i) { const key = id + i; verdict = null; if (st.links.includes(key)) st.links = st.links.filter(l => l !== key); else { st.links.push(key); ctx.sound?.play("pop", {volume: 0.6}); } sync(); ctx.changed(); }
        function place(id, step) {
            if (id === "time") return ctx.toast("Vaxt kartı öz yerindədir. Onu şəxsə bağlayın.", {}); if (step && st.slots[id] !== step && Object.values(st.slots).filter(v => v === step).length >= 2) return ctx.toast("Bu addımda yer yoxdur.", {kind: "warn"});
            if (step) st.slots[id] = step; else delete st.slots[id]; verdict = null; ctx.sound?.play("tick"); const r = M.chain(st.slots);
            if (step && r.ok) win("chain", "Zəncir quruldu. İndi kartları şəxslərə çəkin.", 480, 130); else if (step && !r.wait) ctx.toast(r.why, {kind: "warn"}); sync(); ctx.changed();
        }
        function accuse(i) {
            const r = M.judge(c, i, st.links, st.slots, m()); verdict = {...r, i}; ctx.announce?.(r.why); table.add([`İttiham: ${c.people[i].name}`, `${linksOf(i).length} ip`, r.ok ? "sübut olundu" : r.kind === "wrong" ? "ziddiyyət var" : "dəlil çatmır"]);
            if (r.ok) { st.solved = true; H.build(c, true); ctx.sound?.play("thud"); stage.shake(5, 0.3); win("accuse", `${c.item.name} vitrinə qayıtdı.`, person(i).x + 140, 560); } else { ctx.sound?.play("error"); ctx.toast(r.kind === "wrong" ? "İttiham qəbul edilmədi: ziddiyyət var." : "İttiham qəbul edilmədi.", {kind: "warn"}); }
            sync(); ctx.changed();
        }
        stage.add({z: 4, cursor: "grab", hit(p) { if (!is("board")) return false; hot = cardAt(p); if (!hot) { const i = [0, 1, 2, 3].find(j => inside(accuseBtn(j), p)); hot = i == null ? null : "a" + i; } return !!hot; }, onPointerDown(p) {
            const id = cardAt(p); if (!id) { const i = [0, 1, 2, 3].find(j => inside(accuseBtn(j), p)); return {up(q) { if (i != null && inside(accuseBtn(i), q)) accuse(i); }}; }
            const o = layout()[id]; st.sel = id; sync(); drag = {id, x: o.x, y: o.y, dx: p.x - o.x, dy: p.y - o.y, moved: false, i: -1};
            return {move(q) { drag.moved = true; drag.x = q.x - drag.dx; drag.y = q.y - drag.dy; drag.i = personAt(q); }, up(q) {
                const d = drag; drag = null; if (!d.moved) return; const i = personAt(q); if (i >= 0) { if (st.links.includes(d.id + i)) ctx.toast("İp çıxarıldı.", {}); toggleLink(d.id, i); return; }
                const s = M.STEPS.findIndex((_, j) => inside(slotRect(j), q)); if (s >= 0) place(d.id, M.STEPS[s].id); else if (inside(TRAY, q) && st.slots[d.id]) place(d.id, null);
            }};
        }});
        function drawBoard(g) {
            const o = layout(), ids = Object.keys(o), chainOk = M.chain(st.slots).ok; V.frame(g, st.slots, st.time, chainOk);
            for (let i = 0; i < 4; i++) V.suspect(g, c, i, m(), {links: linksOf(i), stamp: st.solved && i === c.thief, target: drag?.i === i});
            for (const l of st.links) { const id = l.slice(0, -1), i = +l.slice(-1), a = o[id]; if (!a) continue; const q = person(i), bad = verdict && verdict.i === i && verdict.bad === id; V.string(g, a.x + CARD.w / 2, a.y + CARD.h, q.x + 45, q.y + 10, bad, Math.sin(stage.time * 1.4 + i + id.length) * 3); }
            if (!st.found.length) B.text(g, "Lövhə boşdur: izləri zalda tapın, onlar bura kart kimi düzüləcək.", 600, TRAY.y + 72, 17, "#fff3d6", "center", 700); else if (!st.found.some(id => !st.slots[id])) B.text(g, "Bütün izlər zəncirdədir.", 600, TRAY.y + 72, 16, "#fff3d6", "center", 700);
            for (const id of ids) if (id !== drag?.id) V.card(g, c, id, o[id].x, o[id].y, m(), {on: id === st.sel}); if (st.time == null) { B.text(g, "«2. Ölçmə» lövhəsində", TIME.x + TIME.w / 2, TIME.y + 78, 14, "#3d2408", "center"); B.text(g, "lampanı ölçün", TIME.x + TIME.w / 2, TIME.y + 96, 14, "#3d2408", "center"); }
            if (verdict) { g.fillStyle = "rgba(30,14,2,.4)"; g.fillRect(66, 354, 1074, 54); g.fillStyle = verdict.ok ? "#e2f2dc" : "#fbe6df"; g.fillRect(62, 349, 1074, 54); g.font = kit.draw.font(15, 700); g.fillStyle = verdict.ok ? "#1f5a33" : "#8c231b"; g.textAlign = "center"; wrap(g, verdict.why, 1040).slice(0, 2).forEach((l, i, a) => g.fillText(l, 599, (a.length > 1 ? 371 : 381) + i * 21)); }
            if (drag) V.card(g, c, drag.id, drag.x, drag.y, m(), {lift: true, on: true});
        }
        function wrap(g, s, w) { const out = [""]; for (const t of s.split(" ")) { const q = out[out.length - 1]; if (g.measureText(q + " " + t).width > w) out.push(t); else out[out.length - 1] = q ? q + " " + t : t; } return out; }

        // ── ümumi rəsm, lövhəciklər ─────────────────────────────────────
        stage.on("background", g => { if (is("hall")) return drawHall(g); if (is("board")) return drawBoard(g);
            g.drawImage(B.base, 0, 0, 1200, 720); const ok = usable(); B.micro(g, c, {id: ok ? st.cur : null, T: st.T, rel: ok ? M.relief(c, st.cur, st.T) : 0, hot: hot === "T", time: stage.time}); B.list(g, names(), st.cur, hot?.[0] === "s" ? +hot[1] : -1); B.button(g, BTN.note, "Qırıq itdi, yaz", true);
            const pts = points(); B.lamp(g, c, {pts, t0: st.t0, k: st.k, hot, ok: pts.length >= 4 && M.rms(c, pts, st.t0, st.k) <= 0.5, live: live?.T ?? pts[pts.length - 1]?.T, time: stage.time}); });
        stage.on("overlay", g => { sparks.draw(g); if (is("bench")) { const p = points(); readB.set("d", p.length ? M.rms(c, p, st.t0, st.k) : "—"); readB.set("n", M.oilN(st.T)); } });
        const tab = i => ({x: 14 + i * 98, y: 11, w: 94, h: 36});
        stage.add({z: 80, cursor: "pointer", hit: p => MODES.some((_, i) => inside(tab(i), p)), onClick(p) { const i = MODES.findIndex((_, j) => inside(tab(j), p)); if (i >= 0) setMode(MODES[i][0]); }, draw(g) { MODES.forEach(([id, label], i) => { const t = tab(i), on = is(id); B.box(g, t.x, t.y, t.w, t.h, 9, on ? "#f0cd74" : "rgba(42,24,12,.92)", "rgba(240,205,116,.5)"); B.text(g, label, t.x + t.w / 2, t.y + 23, 14, on ? "#2a1b04" : "#f6ead0", "center", 800); }); }});

        // ── panel ──────────────────────────────────────────────────────
        const meas = ctx.side.section("Ölçmələr"), readA = meas.readouts([{id: "f", label: "Təzə izlər", color: "#b45309"}, {id: "g", label: "Qırığın əmsalı n", color: "#0f766e"}, {id: "t", label: "Oğurluğun vaxtı", color: "#b91c1c"}, {id: "l", label: "Lövhədə iplər", digits: 0}]);
        const modeC = ctx.side.section("Mərhələ").chips({options: MODES.map(([value, label]) => ({value, label})), value: st.mode, onChange: setMode});
        const Ph = ctx.side.section("Zal"), toolC = Ph.chips({label: "Alət", options: M.TOOLS.map(t => ({value: t.id, label: t.name})), value: st.tool, onChange: setTool});
        const bx = Ph.slider({label: "Şüa: sağa-sola", min: 10, max: 1190, step: 5, value: 600, digits: 0, format: v => `${Math.round(v / 12)} %`, onInput: v => aim(v, beam.ty)}), by = Ph.slider({label: "Şüa: aşağı-yuxarı", min: 60, max: 650, step: 5, value: 360, digits: 0, format: v => `${Math.round((v - 60) / 5.9)} %`, onInput: v => aim(beam.tx, v)});
        Ph.button({label: "Buradakı izi götür", kind: "primary", onClick: () => { beam.x = beam.tx; beam.y = beam.ty; collect(); }}); const note = Ph.note("Son tapıntı burada izah olunacaq.");
        const Pm = ctx.side.section("Ölçmə masası"), readB = Pm.readouts([{id: "n", label: "Yağın əmsalı n", digits: 4, color: "#0f766e"}, {id: "d", label: "Əyridən orta fərq", unit: "°C", digits: 2, color: "#b91c1c"}]);
        const sC = Pm.chips({label: "Nümunə", options: M.SAMPLES.map((id, i) => ({value: id, label: ["Vitrin", "Zaldakı qırıq", "Paltar 1", "Paltar 2", "Paltar 3", "Paltar 4"][i]})), value: st.cur, onChange: v => { setSample(v); ctx.changed(); }});
        const tS = Pm.slider({label: "Yağın temperaturu", min: M.OIL.min, max: M.OIL.max, step: 0.5, value: st.T, unit: "°C", digits: 1, onInput: v => { st.T = v; }, onChange: () => ctx.changed()}); Pm.button({label: "Qırıq itdi, yaz", onClick: noteGlass});
        Pm.button({label: "Lampanın temperaturunu ölç", onClick: read}); const t0S = Pm.slider({label: "Lampanın sönmə vaxtı", min: 1225, max: 1330, step: 0.5, value: st.t0, format: v => M.clock(v), onInput: v => setFit(v, st.k), onChange: () => ctx.changed()}), kS = Pm.slider({label: "Soyuma sürəti k", min: 0.005, max: 0.06, step: 0.0002, value: st.k, unit: "1/dəq", digits: 4, onInput: v => setFit(st.t0, v), onChange: () => ctx.changed()}); Pm.button({label: "Vaxtı yaz", onClick: noteTime});
        const Pb = ctx.side.section("Sübut lövhəsi"), selN = Pb.note("Dəlil seçilməyib."); Pb.button({label: "Növbəti dəlil", onClick() { const l = cards(); if (!l.length) return ctx.toast("Hələ dəlil yoxdur.", {}); st.sel = l[(l.indexOf(st.sel) + 1) % l.length]; sync(); }});
        const stepC = Pb.chips({label: "Zəncirdə yeri", options: [...M.STEPS.map(s => ({value: s.id, label: s.name})), {value: "", label: "Zəncirdə deyil"}], value: "", onChange: v => { if (st.sel) place(st.sel, v || null); }});
        const rowB = [0, 1, 2, 3].map(i => { const r = Pb.row(); return [r.button({label: "İp", onClick: () => { if (st.sel) toggleLink(st.sel, i); }}), r.button({label: "İttiham et", kind: "danger", onClick: () => accuse(i)})]; });
        const Pc = ctx.side.section("İş"), story = Pc.note(""); Pc.button({label: "Yeni iş", onClick() { load(fresh()); table.clear(); ctx.toast("Yeni iş: izlər, şəxslər və günahkar dəyişdi.", {}); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Hər alət yalnız öz izini göstərir: UB lampa flüoressensiyanı, yan işıq kölgə salan relyefi, böyüdücü xırda lif və qırıqları. Şüşə yağda onların sındırma əmsalları bərabər olanda itir; qızdıqca yağın n-i 1 °C-yə 0,00041 azalır (şüşənin öz dəyişməsi nəzərə alınmır). Lampa Nyuton qanunu ilə soyuyur: T = Tₕ + (T₀ − Tₕ)·e^(−k(t − t₀)). Hər ayrı dəlil ən azı iki nəfərə uyğun gəlir, yalnız hamısı birlikdə bir nəfəri göstərir. İş və şəxslər uydurmadır.");
        const table = ctx.bottom.table({columns: ["Nə", "Necə", "Nəticə"], empty: "Jurnal boşdur. Tapılan izlər, ölçmələr və ittihamlar bura yazılır."}); if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows.slice(-40));
        const nC = ctx.bottom.chart({title: "Şüşələrin sındırma əmsalı: 1 vitrin, 2 qırıq, 3–6 paltarlar", x: {label: "nümunə", min: 0, max: 8}, y: {label: "(n − 1,5) · 10⁴", min: 100, max: 280}, series: [{id: "n", color: "#0f766e", type: "dots"}]});
        const lnC = ctx.bottom.chart({title: "Soyuma loqarifmik miqyasda: düz xətt", x: {label: "dəqiqə (20:20-dən)", min: 0, max: 140}, y: {label: "ln((T − Tₕ)/(T₀ − Tₕ))", min: -2.4, max: 0.4}, series: [{id: "f", color: "#c0392b"}, {id: "p", color: "#1f5f8f", type: "dots"}]});
        function lnChart() { const L = c.lamp; lnC.set("p", points().map(p => [p.t - 1220, Math.log((p.T - L.Ta) / (L.T0 - L.Ta))])); lnC.set("f", [[0, 0], [st.t0 - 1220, 0], [140, -st.k * (1360 - st.t0)]]); }

        function setTool(id) { st.tool = id; toolC.set(id); ctx.sound?.play("click", {volume: 0.5}); ctx.changed(); }
        function setMode(v) { st.mode = v; hot = null; drag = null; ctx.hint(HINT[v]); sync(); ctx.changed(); }
        function sync() {
            modeC.set(st.mode); Ph.host.hidden = !is("hall"); Pm.host.hidden = !is("bench"); Pb.host.hidden = !is("board");
            readA.set("f", `${st.found.filter(id => !M.TRACES[id].old).length} / 6`); readA.set("g", st.meas.glass != null ? fmt(M.oilN(st.meas.glass), 4) : "—"); readA.set("t", st.time != null ? M.clock(st.time) : "—"); readA.set("l", st.links.length);
            if (st.sel && !cards().includes(st.sel)) st.sel = null; const s = st.sel; selN.set(s ? `Seçilib: ${s === "time" ? "oğurluğun vaxtı" : M.TRACES[s].name.toLowerCase()}, ${M.value(c, s, m())}. ${SEEN[s] || ""}` : "Dəlil seçilməyib."); stepC.set(s && s !== "time" ? st.slots[s] || "" : null);
            rowB.forEach(([a, b], i) => { a.setLabel(`${s && st.links.includes(s + i) ? "İpi çıxar" : "İp çək"}: ${c.people[i].name}`); a.disable(!s); b.el.title = `İttiham et: ${c.people[i].name}`; b.el.setAttribute("aria-label", b.el.title); });
            nC.set("n", M.SAMPLES.map((id, i) => (st.meas[id] != null ? [i + 1, (M.oilN(st.meas[id]) - 1.5) * 1e4] : null)).filter(Boolean)); lnChart();
        }
        function load(s) {
            Object.assign(st, s); c = M.makeCase(st.seed); verdict = pop = drag = live = null; beam = {x: 600, y: 360, tx: 600, ty: 360, idle: true}; H.build(c, st.solved); tS.set(st.T); t0S.set(st.t0); kS.set(st.k); sC.set(st.cur); toolC.set(st.tool); note.set("Son tapıntı burada izah olunacaq.");
            story.set(`Gecə növbəsi zamanı vitrindən «${c.item.name}» götürülüb. Zalda işləyən dörd nəfər: ${c.people.map(p => `${p.name} (${p.role})`).join(", ")}. Kim olduğunu izlər göstərməlidir.`); ctx.hint(st.solved ? `${c.item.name} vitrinə qayıtdı.` : HINT[st.mode]); sync();
        }
        load({});
        return {
            save: () => ({seed: st.seed, mode: st.mode, tool: st.tool, found: st.found, slots: st.slots, links: st.links, T: st.T, cur: st.cur, meas: st.meas, reads: st.reads, t0: st.t0, k: st.k, time: st.time, solved: st.solved, rows: table.rows()}),
            reset() { table.clear(); load(fresh()); }, destroy() { sparks.clear(); },
        };
    },
};
