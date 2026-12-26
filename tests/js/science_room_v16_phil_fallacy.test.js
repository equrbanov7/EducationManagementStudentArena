"use strict";
// «Arqument xəritəsi» (Fəlsəfə otağı): halların bütövlüyü, toxumlu qarışdırma, xəritə / cavab hesabı, tapşırıqların əlçatanlığı.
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

test("hallar: ən azı 12 mübahisə, səkkiz növün hər biri iki dəfə, mətnlər tam və təkrarsız", async () => {
    const {CASES} = await load("experiments/phil_fallacy_cases.js"), M = await load("experiments/phil_fallacy_model.js");
    assert.ok(CASES.length >= 12); assert.equal(new Set(CASES.map(c => c.id)).size, CASES.length); assert.equal(M.KINDS.length, 8);
    for (const k of M.KIND_IDS) assert.equal(CASES.filter(c => c.kind === k).length, 2, k);
    const texts = new Set();
    for (const c of CASES) {
        assert.ok(M.KIND_IDS.includes(c.kind) && ["reason", "objection", "reply"].includes(c.weak), c.id); assert.ok(c.topic.length > 3 && c.why.length > 40, c.id);
        for (const r of M.ROLE_IDS) { assert.ok(typeof c[r] === "string" && c[r].length >= 20 && c[r].length <= 125, `${c.id}.${r}: ${c[r]?.length}`); assert.ok(/[.?!]$/.test(c[r]), `${c.id}.${r}`); texts.add(c[r]); }
    }
    assert.equal(texts.size, CASES.length * 4);
    for (const w of ["reason", "objection", "reply"]) assert.ok(CASES.filter(c => c.weak === w).length >= 4, "zəif həlqə həmişə eyni yerdə deyil: " + w);
});
test("toxumlu qarışdırma: eyni toxum eyni sıranı verir, hər dövrə tam yerdəyişmədir, masadakı sıra dəyişir", async () => {
    const M = await load("experiments/phil_fallacy_model.js");
    assert.deepEqual(M.deck(2026, 0, 16), M.deck(2026, 0, 16)); assert.notDeepEqual(M.deck(2026, 0, 16), M.deck(2026, 1, 16)); assert.notDeepEqual(M.deck(2026, 0, 16), M.deck(7, 0, 16));
    for (const r of [0, 1, 2]) assert.deepEqual([...M.deck(2026, r, 16)].sort((a, b) => a - b), Array.from({length: 16}, (_, i) => i));
    const rng = M.seeded(5), a = [rng(), rng(), rng()]; assert.ok(a.every(v => v >= 0 && v < 1) && new Set(a).size === 3);
    const orders = new Set(); for (let pos = 0; pos < 16; pos++) { const t = M.tray({seed: 2026, round: 0, pos}); assert.deepEqual([...t].sort(), [...M.ROLE_IDS].sort()); orders.add(t.join()); } assert.ok(orders.size >= 6);
});
test("xəritə və cavab: yarımçıq xəritə yoxlanmır, səhv kart masaya qayıdır, statistika düz sayılır", async () => {
    const M = await load("experiments/phil_fallacy_model.js"), {CASES} = await load("experiments/phil_fallacy_cases.js"), st = M.fresh(), it = CASES[M.caseIndex(st, CASES.length)];
    assert.deepEqual(M.checkMap(st), {ok: false, wrong: [], missing: 4}); assert.equal(st.tries, 0); assert.equal(M.answer(st, it), null);
    M.put(st, "thesis", "reason"); M.put(st, "reason", "reason"); assert.equal(st.place.thesis, null, "xanadakı əvvəlki kart masaya qayıdır"); M.put(st, "thesis", "objection"); M.put(st, "objection", "thesis"); M.put(st, "reply", "reply");
    const r = M.checkMap(st); assert.deepEqual(r.wrong.sort(), ["objection", "thesis"]); assert.equal(st.place.thesis, null); assert.equal(st.place.reason, "reason"); assert.equal(st.tries, 1); assert.equal(st.mapped, false);
    M.put(st, "thesis", "thesis"); M.put(st, "objection", "objection"); assert.ok(M.checkMap(st).ok); assert.deepEqual([st.stats.maps, st.stats.clean, st.tries], [1, 0, 2]); assert.equal(M.put(st, "thesis", null), false, "düz xəritə daha dəyişmir");
    assert.deepEqual(M.earned(st.stats), ["first-map"]); st.weak = it.weak; st.kind = it.kind; const a = M.answer(st, it); assert.deepEqual(a, {weakOk: true, kindOk: true, clean: false, perfect: false}); assert.equal(st.stats.streak, 0); assert.equal(M.answer(st, it), null);
    assert.ok(M.next(st, CASES.length)); assert.equal(st.pos, 1); assert.equal(st.mapped, false); assert.equal(M.next(st, CASES.length), false);
    for (const bad of [null, 4, {seed: "x", pos: 999, place: {thesis: "reply", reason: "reply", reply: "zz"}, mapped: true, weak: "reason", kind: "after", result: {}, stats: {maps: -5, named: {after: "q", person: 2, zzz: 9}, best: NaN}}]) { const s = M.restore(bad, 16); assert.ok(s.pos < 16 && !s.mapped && s.result === null && s.weak === null && s.stats.maps === 0); }
    assert.deepEqual(M.restore({stats: {named: {person: 2, zzz: 9}}}, 16).stats.named, {person: 2});
});
test("tapşırıqlar: təmiz model — səhv oyun heç nə qazandırmır, düzgün oyun bir dövrədə altısını da bağlayır", async () => {
    const M = await load("experiments/phil_fallacy_model.js"), {CASES} = await load("experiments/phil_fallacy_cases.js"), N = CASES.length;
    assert.deepEqual(M.earned(M.fresh().stats), []);
    const play = (st, good) => { const it = CASES[M.caseIndex(st, N)]; for (const r of M.ROLE_IDS) M.put(st, r, good ? r : M.ROLE_IDS[(M.ROLE_IDS.indexOf(r) + 1) % 4]); if (!M.checkMap(st).ok) { for (const r of M.ROLE_IDS) M.put(st, r, r); M.checkMap(st); } st.weak = good ? it.weak : "thesis"; st.kind = good ? it.kind : M.KIND_IDS.find(k => k !== it.kind); M.answer(st, it); M.next(st, N); };
    const bad = M.fresh(); for (let i = 0; i < N; i++) play(bad, false); assert.deepEqual(M.earned(bad.stats), ["first-map"]); assert.equal(bad.round, 1);
    const st = M.fresh(), seen = []; for (let i = 0; i < N; i++) { play(st, true); seen.push(M.earned(st.stats).length); }
    assert.deepEqual(M.earned(st.stats).sort(), ["all-eight", "clean-maps", "first-map", "name-five", "streak-four", "weak-link"]); assert.ok(seen[0] === 1 && seen[2] < 6, "tapşırıqlar tədricən bağlanır"); assert.equal(st.stats.best, N);
});
test("səhnə ilə: açılışda heç nə bağlanmır; sürükləmə, zəif həlqə və növ seçimi ilə altı tapşırıq bağlanır", async () => {
    const E = (await load("experiments/phil_fallacy.js")).default, M = await load("experiments/phil_fallacy_model.js"), {CASES} = await load("experiments/phil_fallacy_cases.js"), V = await load("experiments/phil_fallacy_scene.js"); contract(E, "phil_fallacy");
    const R = room(), m = E.mount(R.ctx); R.frames(); assert.deepEqual(R.done, []);
    const cards = () => R.objects.filter(o => o.card), card = role => cards().find(c => c.role === role), drop = (role, slot) => R.zones[M.ROLE_IDS.indexOf(slot)].onDrop(card(role));
    assert.equal(cards().length, 4); assert.equal(R.zones.length, 4); for (const c of cards()) assert.ok(V.TRAY.some(t => t.x === c.x && t.y === c.y), "kartlar əvvəlcə masadadır");
    R.buttons["Xəritəni yoxla"](); R.buttons["Cavabla"](); R.buttons["Növbəti mübahisə"](); assert.deepEqual(R.done, []); assert.equal(m.save().tries, 0);
    // səhv xəritə: kartlar masaya qayıdır
    drop("thesis", "reason"); drop("reason", "thesis"); drop("objection", "objection"); drop("reply", "reply"); assert.deepEqual([card("thesis").x, card("thesis").y], [V.SLOT.reason.x, V.SLOT.reason.y]);
    R.buttons["Xəritəni yoxla"](); R.frames(); assert.deepEqual(R.done, []); assert.ok(V.TRAY.some(t => t.x === card("thesis").x && t.y === card("thesis").y)); assert.equal(m.save().place.objection, "objection");
    card("reply").onDrop({x: 5, y: 5}, null, true); assert.equal(m.save().place.reply, null, "xanadan kənara buraxılan kart masaya qayıdır");
    const solve = () => {
        const s = m.save(), it = CASES[M.caseIndex(s, CASES.length)];
        for (const r of M.ROLE_IDS) drop(r, r); R.buttons["Xəritəni yoxla"](); assert.ok(m.save().mapped); R.frames(2);
        card(it.weak).onClick(); R.chips["Səhvin növü"][0].onChange(it.kind); R.buttons["Cavabla"](); R.frames(2); assert.ok(m.save().result.weakOk && m.save().result.kindOk); R.buttons["Növbəti mübahisə"](); R.frames(2);
    };
    solve(); assert.deepEqual(R.done, ["first-map"]); assert.equal(m.save().stats.streak, 0, "ikinci cəhdlə qurulan xəritə «tam düzgün» sayılmır");
    for (let i = 1; i < CASES.length; i++) solve();
    assert.deepEqual([...R.done].sort(), E.tasks.map(t => t.id).sort()); assert.equal(m.save().round, 1); assert.equal(m.save().rows.length, CASES.length);
    const s = JSON.parse(JSON.stringify(m.save())), R2 = room(s), m2 = E.mount(R2.ctx); R2.frames(); assert.deepEqual(m2.save().stats, s.stats); assert.deepEqual(R2.done, []); m2.reset(); assert.equal(m2.save().stats.solved, 0); m2.destroy();
    for (const bad of [null, "q", {seed: -4, place: 7, mapped: true, stats: "x", rows: [3, ["a"]]}]) { const R3 = room(bad), m3 = E.mount(R3.ctx); R3.frames(); assert.deepEqual(R3.done, []); m3.destroy(); }
});
