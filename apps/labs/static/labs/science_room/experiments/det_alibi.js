// Detektiv · «Alibi və vaxt xətti». Muzeydən astrolyab yoxa çıxıb: kamera saatını düzəldin, qeydləri vaxt xəttinə düzün, yolları ölçüb yalan ifadəni sübut edin.
import * as M from "./det_alibi_model.js";
import {SPOT, createDraw} from "./det_alibi_draw.js";
import {CHECK, CLEAR, LINE, MINUS, PLUS, PROVE, SETBTN, TABS, cardBox, cellBox, createViews, faceBox, flagBox, otherBox, recBox, sayBox, stillBox, tOf, tabBox, trayBox} from "./det_alibi_views.js";

const LEAD = {
    board: "Muzeydən astrolyab yoxa çıxıb. Dəlil kartına basıb baxın, sonra kamera saatını yoxlayın.", clock: "Bir adam eyni anda həm kadrda, həm qeyddədir. Bu cütü tapıb saat fərqini qoyun.", line: "Kartları adamın sətrinə, qeydin vaxtına sürüşdürün. Kadrı düzgün vaxtla qoyun.",
    map: "Kitabxanadan idman zalına ən tez yolu tapın: yerlərə ardıcıl basın.", say: "Hansı ifadə qeydlərə ziddir? Ona basın və neçə dəqiqə çatmadığını yazın.", grid: "Mümkün olmayan xanalara × qoyun, hər sətirdə bir ✓ qalsın.", who: "Astrolyabı götürəni və onu sübut edən iki qeydi seçin.",
};
const TASK = {clock: "clock", line: "timeline", map: "route", say: "lie", grid: "matrix", who: "proof"}, STEPS = Object.keys(TASK);

export default {
    id: "det_alibi",
    title: "Alibi və vaxt xətti",
    goal: "Kamera kadrlarını, biletləri, kart jurnalını və zəngləri vaxt xəttinə düzün, yol vaxtlarını hesablayın və hansı ifadənin yalan olduğunu sübut edin.",
    width: 1200, height: 720,
    tasks: [
        {id: "clock", text: "Eyni hadisəni kadrda və başqa qeyddə tapıb kamera saatının fərqini düzəldin"},
        {id: "timeline", text: "Doqquz qeydin hamısını adamların sətirlərinə və düzgün vaxta yerləşdirin"},
        {id: "route", text: "Xəritədə kitabxanadan idman zalına ən qısa yolu tapın"},
        {id: "lie", text: "Qeydlərə zidd olan ifadəni seçib neçə dəqiqə çatmadığını hesablayın"},
        {id: "matrix", text: "Məntiq cədvəlini doldurub vitrin açılanda hər kəsin harada olduğunu tapın"},
        {id: "proof", text: "Astrolyabı götürəni göstərin və bunu sübut edən iki qeydi seçin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt} = kit, D = createDraw(kit), V = createViews(kit, D), obj = v => (v && typeof v === "object" ? v : {}), sv = obj(ctx.saved), int = (v, a, b, d) => (Number.isInteger(v) && v >= a && v <= b ? v : d), play = (n, o) => ctx.sound?.play(n, o);
        const dust = stage.add(kit.fx.createParticles({z: 60})), S = {t: 0, view: "board", hot: "", drag: null, cool: 0, zoom: null, zoomT: 0, own: i => S.c.records.filter(r => r.who === i && !r.anchor).sort((a, b) => a.time - b.time)}; let c = {};

        function fresh(src = {}) {
            const d = obj(src.done), P = Object.keys(M.PLACES); S.c = M.makeCase(int(src.seed, 1, 99999, 1 + Math.floor(Math.random() * 99998))); S.cams = S.c.records.filter(r => r.src === "cam").map(r => r.id); S.others = S.c.records.filter(r => r.src !== "cam").map(r => r.id); S.done = {}; let ok = true;
            for (const k of STEPS) S.done[k] = d[k] === true; for (const k of ["line", "say", "grid", "who"]) { ok = k === "line" ? S.done.clock : ok; S.done[k] = S.done[k] && ok; if (k === "line") ok = S.done.line; if (k === "grid") ok = S.done.say && S.done.grid; }
            const p = Array.isArray(src.pair) ? src.pair : []; S.pair = [S.cams.includes(p[0]) ? p[0] : null, S.others.includes(p[1]) ? p[1] : null]; S.shift = S.done.clock ? S.c.shift : int(src.shift, -20, 20, 0); S.put = {}; const q = obj(src.put); for (const r of S.c.records) { const v = q[r.id]; if (S.done.line) S.put[r.id] = [r.who, r.time]; else if (Array.isArray(v) && int(v[0], 0, 3, null) != null && int(v[1], LINE.t0, LINE.t0 + 100, null) != null) S.put[r.id] = [v[0], v[1]]; }
            S.route = ["L"]; for (const id of Array.isArray(src.route) ? src.route.slice(1, 8) : []) if (P.includes(id) && !S.route.includes(id) && M.roadOf(S.c, S.route.at(-1), id) != null) S.route.push(id); S.accused = S.done.say ? S.c.thief : int(src.accused, 0, 3, null); const mk = Array.isArray(src.marks) ? src.marks : []; S.marks = Array.from({length: 16}, (_, i) => (S.done.grid ? (S.c.at[Math.floor(i / 4)] === M.HALLS[i % 4] ? 2 : 1) : int(mk[i], 0, 2, 0)));
            S.pick = S.done.who ? S.c.thief : int(src.pick, 0, 3, null); S.ev = S.done.who ? S.c.proof.slice() : [...new Set((Array.isArray(src.ev) ? src.ev : []).filter(x => int(x, 0, 8, null) != null))].slice(0, 2); S.bad = []; S.cur = 0; S.cool = 0; S.drag = null; S.zoom = null;
        }
        function go(v) { if (v !== S.view) play("whoosh", {volume: 0.3}); S.view = v; S.zoom = null; S.drag = null; ctx.hint(S.done.who && v === "board" ? "İş bağlandı: astrolyab yerindədir. Sapların hansı adama getdiyinə baxın." : LEAD[v]); c.view.set(v); sync(); ctx.changed(); }
        const NEXT = {clock: "Saat düzəldi. İndi 2-ci bölmədə qeydləri vaxt xəttinə düzün.", line: "Xətt qurulub. Yolların vaxtını 3-cü bölmədə tapın.", map: "Yolların cədvəli açıldı. İndi 4-cü bölmədə ifadələri yoxlayın.", say: "Yalan tapıldı. Bəs o an kim harada idi? 5-ci bölmədə cədvəli doldurun.", grid: "Hər kəsin yeri bəllidir. 6-cı bölmədə sübutu tamamlayın."};
        function win(k, x = 600, y = 320) { S.done[k] = true; play("ding"); dust.emit({x, y, count: 36, kind: "spark", speed: 300, spread: 6.28, life: 0.9, size: 3, color: "#ffd84f", gravity: 360}); ctx.complete?.(TASK[k]); if (NEXT[k]) ctx.hint(NEXT[k]); sync(); charts(); ctx.changed(); }
        const no = t => { play("error", {volume: 0.6}); ctx.toast(t, {kind: "warn"}); }, wrong = t => { S.cool = 6; stage.shake(4, 0.25); no(t); }, wait = () => (S.cool > 0 ? (ctx.toast("Tələsməyin: qeydlərə bir də baxın, sonra cavab verin.", {kind: "warn"}), true) : false), name = i => S.c.people[i].name;

        // ── addımlar ──────────────────────────────────────────────────────
        function setShift(v) { if (S.done.clock) return c.shift.set(S.c.shift); S.shift = M.clamp(Math.round(v), -20, 20); sync(); }
        function choose(slot, id) { if (S.done.clock) return; S.pair[slot] = S.pair[slot] === id ? null : id; play("click"); sync(); ctx.changed(); }
        function checkClock() {
            if (S.done.clock) return; const [a, b] = S.pair; if (a == null || b == null) return no("Əvvəl bir kadr və eyni hadisəni göstərən bir qeyd seçin."); if (wait()) return; const p = S.c.records[a], q = S.c.records[b];
            if (p.who !== q.who) return wrong("Kadrdakı adam bu qeyddəki adam deyil. Paltoya və üzə baxın."); if (p.place !== q.place) return wrong("Yerlər fərqlidir: bu, eyni hadisə deyil."); if (S.shift !== p.shown - q.time) return wrong("Cüt düzdür, fərq yox. Kadrdakı vaxtdan qeydin vaxtını çıxın.");
            row("Kamera", `${name(p.who)}: kadr ${M.clock(p.shown)}, jurnal ${M.clock(q.time)}`, `${Math.abs(S.shift)} dəq ${S.shift > 0 ? "irəlidə" : "geridə"}`); win("clock", 952, 260);
        }
        function put(id, who, t) { if (S.done.line) return; S.put[id] = [who, t]; S.bad = S.bad.filter(x => x !== id); play("click"); S.cur = S.c.records.find(r => !S.put[r.id])?.id ?? id; sync(); ctx.changed(); }
        function checkLine() {
            if (S.done.line) return; if (!S.done.clock) return no("Əvvəl kamera saatını düzəldin: kadrların vaxtı yanlışdır."); const n = Object.keys(S.put).length; if (n < 9) return no(`Hələ ${9 - n} qeyd yerləşdirilməyib.`); if (wait()) return;
            S.bad = S.c.records.filter(r => S.put[r.id][0] !== r.who || Math.abs(S.put[r.id][1] - r.time) > 1).map(r => r.id); if (S.bad.length) return wrong(`Səhv yerləşən qeyd: ${S.bad.length}. Qırmızı çərçivəyə baxın${S.bad.some(id => S.cams.includes(id)) ? "; kadrı düzgün vaxtla qoyun" : ""}.`); for (const r of S.c.records) S.put[r.id] = [r.who, r.time]; row("Vaxt xətti", "9 qeyd", "hamısı yerindədir"); win("line", 640, 380);
        }
        function step(id) { if (S.done.map) return; const R = S.route; if (id === R.at(-1)) { if (R.length > 1) R.pop(); } else if (R.includes(id)) return no("Bu yerdən artıq keçmisiniz."); else if (M.roadOf(S.c, R.at(-1), id) == null) return no("Bu iki yer arasında birbaşa yol yoxdur."); else R.push(id); play("tick"); sync(); ctx.changed(); }
        function checkRoute() { if (S.done.map) return; if (S.route.at(-1) !== "G") return no("Marşrut idman zalında bitməlidir."); if (wait()) return; const t = M.routeTime(S.c, S.route), way = S.route.map(p => M.PLACES[p].name).join(" → "); row("Marşrut", way, `${t} dəq`); if (t > S.c.times.LG) return wrong(`Bu yol ${t} dəqiqədir, amma daha qısası var.`); win("map", 480, 400); }
        function accuse(i) { if (S.done.say) return; S.accused = i; play("tick"); charts(); sync(); ctx.changed(); }
        function checkLie(txt) {
            if (S.done.say) return; const v = Number(String(txt).replace(/[^\d]/g, "") || NaN); if (S.accused == null) return no("Əvvəl şübhəli ifadəni seçin."); if (!S.done.line) return no("Əvvəl vaxt xəttini qurun."); if (!(v > 0)) return c.lie.message("Çatmayan dəqiqəni yazın.", "error"); if (wait()) return; const i = S.accused;
            if (i !== S.c.thief) { row("İfadə", name(i), "qeydlərə uyğundur"); return wrong(`${name(i)}: hər iki yola vaxt çatır, bu ifadə mümkündür.`); } if (v !== S.c.short) { c.lie.message("İfadə doğru seçilib, hesab yox. Lazım olan yol vaxtından var olan vaxtı çıxın.", "error"); return wrong("Çatmayan dəqiqə uyğun gəlmir."); }
            c.lie.message("Ziddiyyət sübut olundu.", "ok"); row("İfadə", `${name(i)}: ${M.PLACES[S.c.says[i]].name}`, `${v} dəq çatmır`); win("say", 982, 440);
        }
        function mark(i, j, v) { if (S.done.grid) return; const k = i * 4 + j; S.marks[k] = v ?? (S.marks[k] + 1) % 3; play("tick"); sync(); ctx.changed(); }
        function checkGrid() {
            if (S.done.grid) return; if (!S.done.line) return no("Əvvəl vaxt xəttini qurun: cədvəl ona əsaslanır."); const y = S.c.people.map((_, i) => M.HALLS.filter((_, j) => S.marks[i * 4 + j] === 2)); if (y.some(l => l.length !== 1)) return no("Hər sətirdə düz bir ✓ olmalıdır."); if (new Set(y.flat()).size < 4) return no("Bir zalda iki nəfər alındı, sayğac isə bir nəfər göstərir."); if (wait()) return;
            const opt = M.options(S.c), k = y.findIndex(([h], i) => !opt[i].includes(h)); if (k >= 0) return wrong(`${name(k)} o anda ${M.PLACES[y[k][0]].at} ola bilməzdi: yol vaxtı çatmır.`); if (y.some(([h], i) => h !== S.c.at[i])) return wrong("Bu düzülüş qeydlərə uyğun deyil."); row("Cədvəl", S.c.people.map((p, i) => `${p.name}: ${M.PLACES[S.c.at[i]].name}`).join("; "), "yeganə həll"); win("grid", 584, 360);
        }
        function face(i) { if (S.done.who) return; S.pick = i; play("tick"); sync(); ctx.changed(); }
        function evid(i) { if (S.done.who) return; S.ev = S.ev.includes(i) ? S.ev.filter(x => x !== i) : [...S.ev, i].slice(-2); play("tick"); sync(); ctx.changed(); }
        function prove() {
            if (S.done.who) return; if (!S.done.say || !S.done.grid) return no("Əvvəl yalan ifadəni və məntiq cədvəlini tamamlayın."); if (S.pick == null || S.ev.length < 2) return no("Bir adam və iki qeyd seçin."); if (wait()) return; if (S.pick !== S.c.thief) return wrong(`${name(S.pick)} o anda muzeydə deyildi: cədvələ baxın.`); if (!S.c.proof.every(x => S.ev.includes(x))) return wrong("Bu qeydlər sübut etmir. Həmin adamın vitrin açılmazdan əvvəlki və sonrakı qeydini seçin.");
            row("Sübut", name(S.pick), S.c.proof.map(x => `${M.clock(S.c.records[x].time)} ${M.PLACES[S.c.records[x].place].name}`).join(", ")); win("who", 110, 220); play("chime", {delay: 0.4}); ctx.hint(`${name(S.pick)} etiraf etdi: astrolyabı icazəsiz emalatxanaya aparıb, təmizləyib sürpriz etmək istəyirdi. Əşya yerinə qayıtdı.`);
        }

        // ── göstərici ─────────────────────────────────────────────────────
        const inBox = (p, b, m = 0) => p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m, tap = fn => () => ({up: fn}), find = (p, n, box, m) => { for (let i = 0; i < n; i++) if (inBox(p, box(i), m)) return i; return -1; };
        const grab = id => p => { S.drag = {id, x: p.x, y: p.y, pos: null}; S.cur = id; play("pickup", {volume: 0.4}); return {move(q) { const w = Math.floor((q.y - LINE.y) / LINE.h), d = S.drag; if (!d) return; d.x = q.x; d.y = q.y; d.pos = w >= 0 && w < 4 && q.x > LINE.x0 - 12 ? [w, tOf(q.x)] : null; }, up() { const d = S.drag; S.drag = null; if (!d) return; if (d.pos) put(id, ...d.pos); else { if (Math.hypot(d.x - p.x, d.y - p.y) > 20) delete S.put[id]; sync(); ctx.changed(); } }}; };
        function target(p) {
            let i = find(p, 7, tabBox, 3); if (i >= 0) return {id: "t" + TABS[i][0], down: tap(() => go(TABS[i][0]))}; const v = S.view;
            if (v === "board") { if (S.zoom != null) return {id: "zoom", down: tap(() => { S.zoom = null; })}; if ((i = find(p, 9, cardBox)) >= 0) return {id: "card" + i, down: tap(() => { S.zoom = i; S.zoomT = 0; play("whoosh", {volume: 0.3}); })}; }
            if (v === "clock") { if ((i = find(p, 2, stillBox)) >= 0) return {id: "still" + i, down: tap(() => choose(0, S.cams[i]))}; if ((i = find(p, 7, otherBox)) >= 0) return {id: "oth" + i, down: tap(() => choose(1, S.others[i]))}; for (const [id, b, d] of [["minus", MINUS, -1], ["plus", PLUS, 1]]) if (inBox(p, b, 4)) return {id, down: tap(() => { setShift(S.shift + d); play("tick"); ctx.changed(); })}; if (inBox(p, SETBTN)) return {id: "set", down: tap(checkClock)}; }
            if (v === "line") { if (inBox(p, CHECK)) return {id: "check", down: tap(checkLine)}; if (!S.done.line) { for (const id of Object.keys(S.put).reverse()) if (inBox(p, flagBox(S.c, S.c.records[id], S.put[id]))) return {id: "flag" + id, cursor: "grab", down: grab(+id)}; i = find(p, 9, trayBox); if (i >= 0 && !S.put[i]) return {id: "tray" + i, cursor: "grab", down: grab(i)}; } }
            if (v === "map" && !S.done.map) { if (inBox(p, CHECK)) return {id: "check", down: tap(checkRoute)}; if (inBox(p, CLEAR)) return {id: "clear", down: tap(() => { S.route = ["L"]; sync(); ctx.changed(); })}; for (const id in SPOT) if (Math.abs(p.x - SPOT[id][0]) < 76 && Math.abs(p.y - SPOT[id][1] - 6) < 66) return {id: "spot" + id, down: tap(() => step(id))}; }
            if (v === "say" && (i = find(p, 4, sayBox)) >= 0) return {id: "say" + i, down: tap(() => accuse(i))};
            if (v === "grid") { if (inBox(p, CHECK)) return {id: "check", down: tap(checkGrid)}; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (inBox(p, cellBox(a, b))) return {id: `cell${a}${b}`, down: tap(() => mark(a, b))}; }
            if (v === "who") { if ((i = find(p, 4, faceBox)) >= 0) return {id: "face" + i, down: tap(() => face(i))}; if ((i = find(p, 9, recBox)) >= 0) return {id: "rec" + i, down: tap(() => evid(i))}; if (inBox(p, PROVE)) return {id: "prove", down: tap(prove)}; }
            return null;
        }
        const pad = stage.add({x: 0, y: 0, z: 10, cursor: "pointer", hit(p) { const q = target(p); this.cursor = q?.cursor || "pointer"; return !!q; }, onPointerDown(p) { const q = target(p); S.hot = q?.id || ""; return q?.down(p); }});
        stage.on("update", dt => { const p = stage.pointer; S.hot = p.inside && !S.drag ? target(p)?.id || "" : ""; if (!dt) return; S.t += dt; S.zoomT += dt; S.cool = Math.max(0, S.cool - dt); });
        stage.on("background", g => { V[S.view](g, S); V.bar(g, S); });

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "t0", label: "Vitrin açılıb", color: "#c8372d"}, {id: "n", label: "Addımlar"}, {id: "shift", label: "Kamera saatının fərqi", wide: true, color: "#16a34a"}, {id: "now", label: "Bu bölmədə", wide: true}]); c.view = ctx.side.section("Nəyə baxaq?").chips({options: TABS.map(([value, label]) => ({value, label})), value: "board", onChange: go});
        const sec = {}, box = (k, t) => (sec[k] = ctx.side.section(t)), dyn = {}, list = (n, f) => Array.from({length: n}, (_, i) => ({value: i, label: f(i)}));
        const s1 = box("clock", "Kamera saatı"); dyn.cam = s1.row(); dyn.oth = s1.row(); c.shift = s1.slider({label: "Kamera nə qədər irəlidədir", min: -20, max: 20, step: 1, value: 0, unit: "dəq", digits: 0, onInput: setShift, onChange: () => ctx.changed()}); s1.button({label: "Fərqi təsdiq et", kind: "primary", onClick: checkClock}); s1.note("Mənfi ədəd kameranın geridə qaldığını bildirir.");
        const s2 = box("line", "Qeydi yerləşdir"); c.rec = s2.chips({label: "Qeyd", options: list(9, i => String(i + 1)), value: 0, onChange: i => { S.cur = i; sync(); }}); c.recNote = s2.note(""); dyn.row = s2.row(); c.time = s2.slider({label: "Vaxt", min: LINE.t0, max: LINE.t0 + 100, step: 1, value: 1080, format: v => M.clock(v), onInput: v => { S.time = v; }}); s2.note("Vaxtı qoyun, sonra adamın adına basın."); s2.button({label: "Xətti yoxla", kind: "primary", onClick: checkLine});
        const s3 = box("map", "Marşrut"); c.route = s3.note(""); const m3 = s3.row(); Object.keys(M.PLACES).forEach(id => m3.button({label: M.PLACES[id].name, onClick: () => step(id)})); s3.button({label: "Təmizlə", onClick: () => { if (!S.done.map) S.route = ["L"]; sync(); ctx.changed(); }}); s3.button({label: "Ən qısa budur", kind: "primary", onClick: checkRoute});
        const s4 = box("say", "Yalan ifadə"); dyn.say = s4.row(); c.lie = s4.input({label: "Neçə dəqiqə çatmır?", placeholder: "məsələn, 3", maxLength: 3, submitLabel: "Yoxla", onSubmit: checkLie, onInput: () => c.lie.message("")});
        const s5 = box("grid", "Məntiq cədvəli"); c.gp = 0; c.gh = 0; dyn.grid = s5.row(); c.hall = s5.chips({label: "Yer", options: M.HALLS.map((h, j) => ({value: j, label: M.PLACES[h].name})), value: 0, onChange: j => { c.gh = j; }}); const m5 = s5.row(); [["×", 1], ["✓", 2], ["Sil", 0]].forEach(([label, v]) => m5.button({label, onClick: () => mark(c.gp, c.gh, v)})); c.gnote = s5.note(""); s5.button({label: "Cədvəli yoxla", kind: "primary", onClick: checkGrid});
        const s6 = box("who", "Sübut"); dyn.who = s6.row(); s6.note("Sübut olan iki qeyd:"); const m6 = s6.row(); for (let i = 0; i < 9; i++) m6.button({label: String(i + 1), onClick: () => evid(i)}); c.wnote = s6.note(""); s6.button({label: "Sübut et", kind: "primary", onClick: prove});
        const vr = ctx.side.section("Variant"), vn = vr.note(""); vr.button({label: "Yeni iş", onClick: () => { api.reset(); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Alibi o halda mümkündür ki, əvvəlki qeyddən dediyi yerə və oradan növbəti qeydə çatmağa vaxt olsun: yol ≤ vaxt fərqi. Ən qısa yol bütün marşrutların ən kiçik cəmidir. Kamera saatının fərqi eyni hadisənin iki mənbədəki vaxtlarının fərqidir. Sadələşdirmə: hamı eyni sürətlə, yalnız çəkilmiş yollarla gedir, qalan saatlar dəqiqdir. Adamlar və hadisə uydurmadır.");
        const table = ctx.bottom.table({columns: ["#", "Addım", "Nə yoxlandı", "Nəticə"], empty: "Yoxladığınız nəticələr burada görünəcək."}); table.load((Array.isArray(sv.rows) ? sv.rows : []).filter(r => Array.isArray(r) && r.length === 4).slice(-40)); const row = (...a) => table.add([(parseInt(table.rows().at(-1)?.[0], 10) || 0) + 1, ...a]);
        const ch1 = ctx.bottom.chart({title: "Seçilmiş ifadə: muzeydən uzaqlıq və vaxt", x: {label: "vitrin anından, dəq", min: -45, max: 45}, y: {label: "muzeyə yol, dəq", min: 0, max: 15}, series: [{id: "path", color: "#c8372d"}, {id: "rec", color: "#2563eb", type: "dots"}, {id: "say", color: "#c8372d", type: "dots"}]}); ch1.el.append(ctx.bottom.legend([{label: "qeydlər", color: "#2563eb"}, {label: "ifadəyə görə hərəkət", color: "#c8372d"}]).el);
        const ch2 = ctx.bottom.chart({title: "Kamera saatı: kadrdakı və düzgün vaxt", x: {label: "düzgün vaxt, 18:00-dan dəq", min: -40, max: 60}, y: {label: "kadrda, dəq", min: -60, max: 80}, series: [{id: "true", color: "#94a3b8"}, {id: "cam", color: "#16a34a"}, {id: "dots", color: "#16a34a", type: "dots"}]}); ch2.el.append(ctx.bottom.legend([{label: "dəqiq saat", color: "#94a3b8"}, {label: "bizim kamera", color: "#16a34a"}]).el);
        function charts() {
            const k = S.c; ch1.clear(); if (S.accused != null && S.done.line) { const [a, b] = S.own(S.accused), p = r => [r.time - k.t0, k.times["M" + r.place]], s = [0, k.times["M" + k.says[S.accused]]]; ch1.set("rec", [p(a), p(b)]); ch1.set("say", [s]); ch1.set("path", [p(a), s, p(b)]); }
            ch2.set("true", [[-40, -40], [60, 60]]); ch2.set("cam", S.done.clock ? [[-40, -40 + k.shift], [60, 60 + k.shift]] : []); ch2.set("dots", S.done.clock ? S.cams.map(i => [k.records[i].time - 1080, k.records[i].shown - 1080]) : []);
        }
        const desc = r => `${r.src === "cam" ? "kadr" : r.src === "phone" ? `zəng ··${S.c.people[r.who].phone}` : name(r.who)}, ${M.PLACES[r.place].name}, ${M.clock(r.shown)}`;
        function sync() {
            const v = S.view; for (const k in sec) sec[k].host.hidden = k !== v; read.set("t0", M.clock(S.c.t0)); read.set("n", `${Object.values(S.done).filter(Boolean).length} / 6`); read.set("shift", S.done.clock ? `${fmt(Math.abs(S.c.shift), 0)} dəq ${S.c.shift > 0 ? "irəlidə" : "geridə"}` : "məlum deyil"); c.shift.set(S.shift); c.rec.set(S.cur); c.recNote.set(`Qeyd ${S.cur + 1}: ${desc(S.c.records[S.cur])}`); c.route.set(`${S.route.map(p => M.PLACES[p].name).join(" → ")}: ${M.routeTime(S.c, S.route)} dəq`);
            c.gnote.set(S.c.people.map((p, i) => `${p.name}: ${M.HALLS.map((_, j) => ["·", "×", "✓"][S.marks[i * 4 + j]]).join(" ")}`).join("; ")); c.wnote.set(`Seçilib: ${S.pick == null ? "adam yoxdur" : name(S.pick)}; ${S.ev.length ? S.ev.map(i => desc(S.c.records[i])).join(" və ") : "qeyd yoxdur"}`);
            read.set("now", {board: "9 qeyd, 4 nəfər", clock: S.pair.every(x => x != null) ? "cüt seçilib" : "cüt axtarılır", line: `${Object.keys(S.put).length} / 9 qeyd yerləşib`, map: `marşrut ${M.routeTime(S.c, S.route)} dəq`, say: S.accused == null ? "ifadə seçilməyib" : `seçilib: ${name(S.accused)}`, grid: `✓ qoyulub: ${S.marks.filter(x => x === 2).length} / 4`, who: `qeyd seçilib: ${S.ev.length} / 2`}[v]); vn.set(`İş № ${S.c.seed}. Yeni işdə adamlar, vaxtlar, yollar və kamera fərqi dəyişir.`);
        }
        function lists() {                                                       // adlar variantdan asılıdır
            for (const k in dyn) dyn[k].clear(); S.cams.forEach((id, i) => dyn.cam.button({label: `Kadr ${i + 1}: ${M.clock(S.c.records[id].shown)}`, onClick: () => choose(0, id)})); S.others.forEach(id => dyn.oth.button({label: desc(S.c.records[id]), onClick: () => choose(1, id)}));
            S.c.people.forEach((p, i) => { dyn.row.button({label: p.name, onClick: () => put(S.cur, i, S.time ?? 1080)}); dyn.say.button({label: p.name, onClick: () => accuse(i)}); dyn.grid.button({label: p.name, onClick: () => { c.gp = i; ctx.toast(`Sətir: ${p.name}`, {}); }}); dyn.who.button({label: p.name, onClick: () => face(i)}); });
        }
        fresh(sv); lists(); if (TABS.some(t => t[0] === sv.view)) S.view = sv.view; c.view.set(S.view); charts(); sync(); ctx.hint(LEAD[S.view]);
        const api = {
            save: () => ({seed: S.c.seed, view: S.view, done: S.done, pair: S.pair, shift: S.shift, put: S.put, route: S.route, accused: S.accused, marks: S.marks, pick: S.pick, ev: S.ev, rows: table.rows().slice(-40)}),
            reset() { dust.clear(); S.view = "board"; fresh({}); lists(); c.lie.set(""); c.lie.message(""); table.clear(); charts(); c.view.set("board"); sync(); ctx.hint(LEAD.board); },
            destroy() { stage.remove(pad); stage.remove(dust); },
        };
        return api;
    },
};
