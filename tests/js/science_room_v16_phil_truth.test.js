"use strict";
// «Doğruluq cədvəli» (Fəlsəfə otağı): parser və qiymətləndirici, tavtologiya / ekvivalentlik / arqument, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, kit;
const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-phil-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["kit", "experiments"]) fs.mkdirSync(path.join(tmp, dir));
    for (const f of ["fx.js", "draw.js", "panel.js"]) fs.copyFileSync(path.join(ROOM, "kit", f), path.join(tmp, "kit", f));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(n => n.startsWith("phil_"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const [fx, draw, panel] = await Promise.all(["fx.js", "draw.js", "panel.js"].map(f => load("kit/" + f)));
    kit = {fx, draw, fmt: panel.fmt, ease: fx.ease};
});
/** Saxta otaq: panel düymələri və çipləri adına görə yadda qalır, səhnə kadrları saxta 2D kontekstlə çəkilir. */
function room(saved) {
    const done = [], toasts = [], buttons = {}, chips = {}, hooks = {update: [], background: [], overlay: []}, objects = [], zones = [];
    const any = () => new Proxy(function () {}, {get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any()), apply: () => any(), set: () => true});
    const widget = () => ({el: {hidden: false}, set() {}, get() {}, disable() {}, setLabel() {}, load() {}, add() {}, clear() {}, rows: () => []});
    const panel = () => ({section: panel, row: panel, note: widget, readouts: widget, chart: widget, table: widget, slider: widget, legend: widget,
        button(o) { buttons[o.label] = o.onClick; return widget(); }, chips(o) { (chips[o.label] ??= []).push(o); return widget(); }});
    const stage = {W: 1200, H: 720, time: 0, pointer: {x: -1, y: -1, inside: false}, objects, zones, on(kind, fn) { hooks[kind].push(fn); }, add(o) { objects.push(o); o.home ??= {x: o.x, y: o.y}; return o; },
        zone(z) { zones.push(z); return z; }, tween(target, to) { Object.assign(target, to); return Promise.resolve(); }, shake() {}, returnHome(o) { o.x = o.home.x; o.y = o.home.y; }, changed() {}};
    const ctx = {stage, kit, saved, side: panel(), bottom: panel(), changed() {}, hint() {}, announce() {}, toast: text => toasts.push(text), complete: id => { if (!done.includes(id)) done.push(id); }, sound: {play() {}}};
    const frames = (n = 3, dt = 0.5) => { for (let i = 0; i < n; i++) { stage.time += dt; hooks.update.forEach(f => f(dt, dt)); objects.forEach(o => o.update?.(dt, stage, dt)); const g = any(); hooks.background.forEach(f => f(g, stage)); objects.forEach(o => o.draw?.(g, stage, {})); hooks.overlay.forEach(f => f(g, stage)); } };
    /** Səhnədə nöqtəyə toxunma (basıb buraxma və ya a → b sürüşdürmə). */
    const tap = (a, b = a) => { const o = objects.filter(x => x.hit?.(a) && (x.onPointerDown || x.onClick)).pop(); assert.ok(o, "toxunulan yerdə obyekt yoxdur"); if (o.onPointerDown) { const h = o.onPointerDown(a); h.move?.(b); h.up?.(b); } else o.onClick(b); };
    return {ctx, done, toasts, buttons, chips, stage, objects, zones, frames, tap};
}
const contract = (E, id) => { assert.equal(E.id, id); assert.ok(E.title && E.goal && typeof E.mount === "function"); assert.equal(E.tasks.length, 6); assert.equal(new Set(E.tasks.map(t => t.id)).size, 6); assert.deepEqual([E.width, E.height], [1200, 720]); };
const mk = M => s => { const r = M.parse(s); assert.ok(r.ok, `${s}: ${r.error}`); return r.ast; };

test("parser: üstünlük sırası ¬ > ∧ > ∨ > → > ↔, → sağdan birləşir, mötərizə və ASCII yazılış", async () => {
    const M = await load("experiments/phil_truth_model.js"), P = mk(M);
    assert.equal(M.show(P("p∧q∨r")), "p ∧ q ∨ r"); assert.equal(P("p∧q∨r").op, "or"); assert.equal(P("p∨q∧r").b.op, "and"); assert.equal(P("¬p∧q").op, "and"); assert.equal(P("p→q→r").b.op, "imp"); assert.equal(P("(p→q)→r").a.op, "imp");
    assert.equal(P("p↔q→r").op, "iff"); assert.equal(M.show(P("p -> q <-> ~q -> !p")), "p → q ↔ ¬q → ¬p"); assert.equal(M.show(P("p & q | r")), "p ∧ q ∨ r");
    for (const s of ["p→q→r", "(p→q)→r", "¬(p∧q)", "¬¬p", "p∧(q∨r)", "(p∨q)∧¬(p∧q)", "p↔(q↔r)", "(p↔q)↔r", "p∧(q∧r)", "¬(p→q)→r"]) { const a = P(s), b = P(M.show(a)); assert.deepEqual(b, a, s); }
    for (const s of ["", "   ", "p q", "p∧", "(p", "p)", "∧p", "()", "x", "p¬q", "p→→q", "pq", "p∧q∧p∧q∧p∧q∧p∧q∧p∧q∧p∧q"]) { const r = M.parse(s); assert.ok(!r.ok && r.error.length > 5, s); }
    assert.equal(M.parse("p→q; alert(1)").ok, false);
});
test("qiymətləndirici: beş əməlin cədvəli, sətirlərin sırası və dəyişənlərin siyahısı", async () => {
    const M = await load("experiments/phil_truth_model.js"), P = mk(M), col = s => M.table([P(s)]).rows.map(r => (r.out[0] ? "D" : "Y")).join("");
    assert.equal(col("p∧q"), "DYYY"); assert.equal(col("p∨q"), "DDDY"); assert.equal(col("p→q"), "DYDD"); assert.equal(col("p↔q"), "DYYD"); assert.equal(col("¬p"), "YD");
    assert.deepEqual(M.vars(P("r∧p")), ["p", "r"]); const t = M.table([P("p∧q∧r")]); assert.equal(t.rows.length, 8); assert.deepEqual(t.rows[0].env, {p: true, q: true, r: true}); assert.deepEqual(t.rows[7].env, {p: false, q: false, r: false});
    for (let i = 0; i < 8; i++) assert.equal(M.rowOf(["p", "q", "r"], M.envAt(["p", "q", "r"], i)), i); assert.equal(M.rowOf(["p", "q"], {p: false, q: true, r: true}), 2);
});
test("tavtologiya, ziddiyyət, ekvivalentlik (De Morqan, kontrapozisiya) və arqumentin keçərliliyi", async () => {
    const M = await load("experiments/phil_truth_model.js"), P = mk(M);
    for (const s of ["p∨¬p", "p→(q→p)", "(p∧q)→p", "(p→q)∧(q→r)→(p→r)", "¬(p∧q)↔¬p∨¬q", "(p→q)↔(¬q→¬p)"]) assert.equal(M.classify(P(s)), "taut", s);
    for (const s of ["p∧¬p", "(p∧q)∧¬p", "¬(p→p)"]) assert.equal(M.classify(P(s)), "contra", s); assert.equal(M.classify(P("p→q")), "cont");
    assert.ok(M.equivalent(P("¬(p∧q)"), P("¬p∨¬q")) && M.equivalent(P("¬(p∨q)"), P("¬p∧¬q")) && M.equivalent(P("p→q"), P("¬q→¬p")) && M.equivalent(P("p→q"), P("¬p∨q")));
    assert.ok(!M.equivalent(P("p→q"), P("q→p")) && !M.equivalent(P("p→q"), P("¬p→¬q")) && !M.equivalent(P("¬(p∧q)"), P("¬p∧¬q")));
    const arg = (pr, c) => M.argument(pr.map(P), P(c));
    assert.ok(arg(["p→q", "p"], "q").valid && arg(["p→q", "¬q"], "¬p").valid && arg(["p→q", "q→r"], "p→r").valid && arg(["p∨q", "¬p"], "q").valid);
    assert.deepEqual(arg(["p→q", "q"], "p").counter, [2]); assert.deepEqual(arg(["p→q", "¬p"], "¬q").counter, [2]);
    assert.equal(M.verdict("one", [P("p∨¬p")]).kind, "taut"); assert.equal(M.verdict("eq", [P("p→q"), P("q→p")]).kind, "differ"); assert.equal(M.verdict("arg", [P("p→q"), P("q"), P("p")]).kind, "invalid"); assert.equal(M.verdict("arg", [P("p→q"), P("p"), P("q")]).good, true);
});
test("judge: hər tapşırığın şərti dəqiqdir, hazır nümunələr və ilkin düstur heç nəyi bağlamır", async () => {
    const M = await load("experiments/phil_truth_model.js"), P = mk(M), J = (mode, f, full = true, claim = null) => M.judge({mode, asts: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, P(v)])), full, claim});
    assert.deepEqual(J("one", {a: "p→(q→p)"}), ["tautology"]); assert.deepEqual(J("one", {a: "p→(q→p)"}, false), []); assert.deepEqual(J("one", {a: "p∨¬p"}), []); assert.deepEqual(J("one", {a: "p→p"}), []); assert.deepEqual(J("one", {a: "p→q"}), []);
    assert.deepEqual(J("one", {a: "p∧q∧¬p"}), ["contradiction"]); assert.deepEqual(J("one", {a: "p∧¬p"}), []);
    assert.deepEqual(J("eq", {a: "¬(p∧q)", b: "¬p∨¬q"}), ["de-morgan"]); assert.deepEqual(J("eq", {a: "¬(p∨q)", b: "¬p∧¬q"}), ["de-morgan"]); assert.deepEqual(J("eq", {a: "¬(p∧q)", b: "¬p∧¬q"}), []); assert.deepEqual(J("eq", {a: "¬(p∧q)", b: "¬(q∧p)"}), []);
    assert.deepEqual(J("eq", {a: "p→q", b: "¬q→¬p"}), ["contrapositive"]); assert.deepEqual(J("eq", {a: "p→q", b: "¬p→¬q"}), []); assert.deepEqual(J("eq", {a: "p→q", b: "¬p∨q"}), []); assert.deepEqual(J("eq", {a: "(p∧r)→q", b: "¬q→¬(p∧r)"}), ["contrapositive"]);
    assert.deepEqual(J("arg", {p1: "p→q", p2: "¬q", c: "¬p"}), ["modus-tollens"]); assert.deepEqual(J("arg", {p1: "¬q", p2: "p→q", c: "¬p"}), ["modus-tollens"]); assert.deepEqual(J("arg", {p1: "p→q", p2: "¬q", c: "¬p"}, false), []); assert.deepEqual(J("arg", {p1: "p→q", p2: "¬p", c: "¬q"}), []);
    assert.deepEqual(J("arg", {p1: "p→q", p2: "q", c: "p"}, false, 2), ["affirming"]); assert.deepEqual(J("arg", {p1: "p→q", p2: "q", c: "p"}, true, null), []); assert.deepEqual(J("arg", {p1: "p→q", p2: "q", c: "p"}, true, 0), []); assert.deepEqual(J("arg", {p1: "p→q", p2: "p", c: "q"}, true, 2), []);
    for (const s of M.SAMPLES) assert.deepEqual(J(s.mode, s.f, true, 0), [], s.id);
});
test("tapşırıqlar: açılışda heç biri bağlanmır; düymələrlə yığıb cədvəli dolduranda altısı da bağlanır", async () => {
    const E = (await load("experiments/phil_truth.js")).default, V = await load("experiments/phil_truth_scene.js"); contract(E, "phil_truth");
    const R = room(), m = E.mount(R.ctx); R.frames();
    const slot = id => R.chips["Hansı düsturu yığıram"].find(c => c.options.some(o => o.value === id)).onChange(id);
    const type = s => { R.buttons["Sil"](); for (const ch of s) R.buttons[ch](); }, fill = () => { R.buttons["Cədvəli doldur"](); R.frames(12); };
    const sw = name => R.tap({x: V.SWITCH.x + 40, y: V.SWITCH.y(["p", "q", "r"].indexOf(name)) + 40});
    fill(); assert.deepEqual(R.done, [], "ilkin p → q yerinə yetiriləndir"); assert.equal(m.save().seen, 15); assert.equal(m.save().rows.length, 1);
    for (const s of M_SAMPLES) { R.buttons[s](); fill(); } assert.deepEqual(R.done, [], "hazır nümunələr tapşırıq bağlamır");
    R.chips["Nəyi yoxlayırıq"][0].onChange("one"); type("p→(q→p)"); R.frames(); assert.deepEqual(R.done, [], "cədvəl dolmayınca hökm yoxdur"); fill(); assert.deepEqual(R.done, ["tautology"]);
    type("(p∧q)∧¬p"); sw("p"); sw("q"); sw("p"); assert.equal(m.save().seen, 0b0111); assert.ok(!R.done.includes("contradiction")); R.tap({x: V.TABLE.x + 50, y: V.TABLE.y + V.TABLE.head + 3 * V.TABLE.row + 10}); assert.ok(R.done.includes("contradiction"), "cədvəl əl ilə də dolur");
    R.chips["Nəyi yoxlayırıq"][0].onChange("eq"); slot("a"); type("¬(p∧q)"); slot("b"); type("¬p∧¬q"); fill(); assert.ok(!R.done.includes("de-morgan")); type("¬p∨¬q"); fill(); assert.ok(R.done.includes("de-morgan"));
    slot("a"); type("p→q"); slot("b"); type("q→p"); fill(); assert.ok(!R.done.includes("contrapositive")); type("¬q→¬p"); fill(); assert.ok(R.done.includes("contrapositive"));
    R.chips["Nəyi yoxlayırıq"][0].onChange("arg"); slot("p1"); type("p→q"); slot("p2"); type("¬q"); slot("c"); type("¬p"); fill(); assert.ok(R.done.includes("modus-tollens"));
    slot("p2"); type("q"); slot("c"); type("p"); R.buttons["Əks-nümunə budur"](); assert.ok(!R.done.includes("affirming"), "p, q doğru olan sətir əks-nümunə deyil");
    const env = m.save().env; if (env.p) sw("p"); if (!env.q) sw("q"); R.buttons["Əks-nümunə budur"](); assert.deepEqual([...R.done].sort(), E.tasks.map(t => t.id).sort());
    // uzunluq həddi, silmə, bərpa, pozulmuş yaddaş
    slot("c"); for (let i = 0; i < 40; i++) R.buttons["¬"](); assert.equal(m.save().f.c.length, 21); R.buttons["⌫"](); assert.equal(m.save().f.c.length, 20); R.frames();
    const s = JSON.parse(JSON.stringify(m.save())), R2 = room(s), m2 = E.mount(R2.ctx); R2.frames(); assert.deepEqual(m2.save().f, s.f); assert.equal(m2.save().mode, "arg"); assert.deepEqual(R2.done, []);
    m2.reset(); assert.deepEqual(m2.save().f.a, ["p", "→", "q"]); m2.destroy();
    for (const bad of [null, 5, "zz", {mode: "??", slot: 3, f: {a: ["x", 7, "alert(1)"], b: "q", c: Array(99).fill("p")}, env: 4, seen: 1e9, claim: 77, rows: [[1], 2]}]) { const R3 = room(bad), m3 = E.mount(R3.ctx); R3.frames(); assert.ok(JSON.stringify(m3.save()).length < 5000); R3.buttons["Cədvəli doldur"](); R3.frames(12); assert.deepEqual(R3.done, []); m3.destroy(); }
});
const M_SAMPLES = ["Modus ponens", "İkiqat inkar", "Tərsinə çevirmə"];
