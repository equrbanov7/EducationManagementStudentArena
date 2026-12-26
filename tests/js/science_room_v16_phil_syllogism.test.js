"use strict";
// «Sillogizm və Venn dairələri» (Fəlsəfə otağı): keçərliliyin sahə-çoxluq hesabı, klassik qaydalar, diaqram və tapşırıqların əlçatanlığı.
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

test("Bul şərhində 256 formadan düz 15-i keçərlidir (ekzistensial fərziyyə ilə 24)", async () => {
    const M = await load("experiments/phil_syllogism_model.js"), all = M.allForms(), names = M.validForms().map(f => f.name).sort();
    assert.equal(all.length, 256); assert.equal(new Set(all.map(f => f.name)).size, 256); assert.equal(M.VALID_TOTAL, 15);
    assert.deepEqual(names, ["AAA-1", "AEE-2", "AEE-4", "AII-1", "AII-3", "AOO-2", "EAE-1", "EAE-2", "EIO-1", "EIO-2", "EIO-3", "EIO-4", "IAI-3", "IAI-4", "OAO-3"]);
    const old = M.validForms({existential: true}).map(f => f.name); assert.equal(old.length, 24);
    for (const n of names) assert.ok(old.includes(n)); for (const n of ["AAI-1", "EAO-1", "AAI-3", "EAO-3", "AEO-2", "EAO-2", "AEO-4", "EAO-4", "AAI-4"]) assert.ok(old.includes(n) && !names.includes(n), n);
});
test("hökmlərin mənası: A və E sahələri boşaldır, I və O dolu sahə tələb edir", async () => {
    const M = await load("experiments/phil_syllogism_model.js"), p = (type, s, pr) => ({type, s, p: pr});
    assert.deepEqual(M.cells(p("A", "S", "P")), [1, 3]); assert.deepEqual(M.cells(p("E", "S", "P")), [5, 7]); assert.deepEqual(M.cells(p("I", "M", "P")), [6, 7]); assert.deepEqual(M.cells(p("O", "P", "M")), [4, 5]);
    const w = 1 << 5; assert.ok(M.holds(p("I", "S", "P"), w) && !M.holds(p("E", "S", "P"), w) && M.holds(p("A", "S", "P"), w) && !M.holds(p("O", "S", "P"), w));
    assert.ok(M.holds(p("A", "S", "P"), 0) && !M.holds(p("I", "S", "P"), 0), "boş dünyada «bütün» doğru, «bəzi» yalandır");
});
test("klassik beş qayda hesabla tapılan 15 forma ilə üst-üstə düşür; məşhur səhvlər tanınır", async () => {
    const M = await load("experiments/phil_syllogism_model.js");
    for (const f of M.allForms()) assert.equal(M.faults(f).length === 0, M.valid(f), f.name);
    assert.deepEqual(M.faults(M.parseName("AAA-2")), ["middle"]); assert.deepEqual(M.faults(M.parseName("AAI-1")), ["existential"]); assert.deepEqual(M.faults(M.parseName("AEE-1")), ["major"]);
    assert.deepEqual(M.faults(M.parseName("AAA-3")), ["minor"]); assert.ok(M.faults(M.parseName("EEE-1")).includes("negatives")); assert.ok(M.faults(M.parseName("AAE-1")).includes("link"));
    for (const k of ["middle", "major", "minor", "negatives", "link", "existential"]) assert.ok(M.FAULT_TEXT[k] && M.FAULT_SHORT[k]);
});
test("diaqram: düzgün şəkil nəticəni yalnız keçərli formada göstərir; x açıq sahəyə, ikisi açıqdırsa xəttə düşür", async () => {
    const M = await load("experiments/phil_syllogism_model.js");
    for (const f of M.allForms()) { const d = M.canonical(f); assert.equal(M.reads(d, f.concl), M.valid(f), f.name); assert.equal(M.diagnose(d, f), null); assert.ok(d.xs.every(g => g.length >= 1)); assert.ok(M.reads(d, f.major) && M.reads(d, f.minor), f.name); }
    assert.deepEqual(M.canonical(M.parseName("AAA-1")), {shade: [1, 2, 3, 5], xs: []}); assert.deepEqual(M.canonical(M.parseName("AII-1")), {shade: [2, 3], xs: [[7]]}); assert.deepEqual(M.canonical(M.parseName("AII-2")), {shade: [4, 5], xs: [[3, 7]]});
    const f = M.parseName("AII-1"); assert.equal(M.diagnose({shade: [], xs: []}, f), "shade-missing"); assert.equal(M.diagnose({shade: [2, 3, 4], xs: [[7]]}, f), "shade-extra"); assert.equal(M.diagnose({shade: [2, 3], xs: [[3, 7]]}, f), "x-missing"); assert.equal(M.diagnose({shade: [2, 3], xs: [[7], [5]]}, f), "x-extra");
    let d = {shade: [], xs: []}; d = M.toggleShade(d, 2); d = M.toggleShade(d, 3); d = M.toggleX(d, 7); assert.ok(M.sameDiagram(d, M.canonical(f))); d = M.toggleX(d, 7); assert.deepEqual(d.xs, []); d = M.toggleX(d, 3, 7); assert.deepEqual(d.xs, [[3, 7]]); d = M.toggleX(d, 1, 6); assert.deepEqual(d.xs, [[1], [3, 7]]); assert.deepEqual(M.erase(d, 3), {shade: [2], xs: [[1]]});
    assert.deepEqual(M.clean({shade: [9, "a", 2, 2], xs: [[1, 6], [8], "x", [3, 1], [1, 3]]}), {shade: [2], xs: [[1, 3]]}); assert.deepEqual(M.clean(null), {shade: [], xs: []});
    assert.equal(M.reads({shade: [1, 3, 5, 7], xs: [[1]]}, f.concl), false, "ziddiyyətli diaqramdan heç nə oxunmur");
    assert.equal(M.sentence(f.major), "Bütün M-lər P-dir"); assert.equal(M.sentence(M.parseName("EIO-2").major), "Heç bir P M deyil"); assert.equal(M.sentence(M.parseName("EIO-2").concl), "Bəzi S-lər P deyil");
});
test("səhnə həndəsəsi: yeddi sahənin hər birinin mərkəzi öz sahəsindədir, 256 xana üst-üstə düşmür", async () => {
    const M = await load("experiments/phil_syllogism_model.js"), V = await load("experiments/phil_syllogism_scene.js");
    for (const r of M.REGIONS) assert.equal(V.regionAt(V.CENTER[r]), r); assert.equal(V.regionAt({x: 5, y: 5}), 0);
    const cells = M.allForms().map(f => { const q = V.gridCell(f); return `${q.x},${q.y}`; }); assert.equal(new Set(cells).size, 256);
    for (const f of M.allForms()) { const q = V.gridCell(f); assert.ok(q.x >= 740 && q.x + V.GRID.cell <= 1176 && q.y + V.GRID.cell <= 560, f.name); }
});
test("tapşırıqlar: açılışda və yarımçıq diaqramda heç biri bağlanmır, düzgün diaqramlarla altısı da bağlanır", async () => {
    const E = (await load("experiments/phil_syllogism.js")).default, M = await load("experiments/phil_syllogism_model.js"), V = await load("experiments/phil_syllogism_scene.js");
    contract(E, "phil_syllogism");
    const R = room(), m = E.mount(R.ctx); R.frames();
    R.buttons["Yoxla"](); R.tap(V.CENTER[1]); R.buttons["Yoxla"](); R.frames(); assert.deepEqual(R.done, [], "səhv diaqram tapşırıq bağlamır"); assert.equal(Object.keys(m.save().checked).length, 0);
    R.buttons["Diaqramı təmizlə"]();
    const solve = name => {
        const f = M.parseName(name), d = M.canonical(f);
        R.chips["Fiqur (orta terminin yeri)"][0].onChange(f.fig); R.chips["Böyük müqəddimə"][0].onChange(f.major.type); R.chips["Kiçik müqəddimə"][0].onChange(f.minor.type); R.chips["Nəticə (S və P haqqında)"][0].onChange(f.concl.type);
        R.buttons["Diaqramı təmizlə"](); R.chips["Alət"][0].onChange("shade"); for (const r of d.shade) R.tap(V.CENTER[r]);
        R.chips["Alət"][0].onChange("x"); for (const g of d.xs) R.tap(V.CENTER[g[0]], V.CENTER[g[g.length - 1]]);
        assert.deepEqual(m.save().d, d, name); R.buttons["Yoxla"](); R.frames(2);
    };
    solve("AAA-1"); assert.deepEqual(R.done, ["barbara"]);
    solve("AII-1"); assert.ok(R.done.includes("particular")); solve("AII-2"); assert.ok(R.done.includes("bar-x") && R.done.includes("undistributed")); solve("AAI-1"); assert.ok(R.done.includes("existential"));
    assert.ok(!R.done.includes("eight-valid")); for (const f of M.validForms().slice(0, 9)) solve(f.name);
    assert.deepEqual([...R.done].sort(), E.tasks.map(t => t.id).sort());
    // pozan alət və saxlanmış vəziyyət
    R.chips["Alət"][0].onChange("erase"); const s0 = m.save(); for (const r of s0.d.shade) R.tap(V.CENTER[r]); assert.deepEqual(m.save().d.shade, []);
    const s = JSON.parse(JSON.stringify(m.save())); assert.ok(Object.keys(s.checked).length >= 11 && s.rows.length === Object.keys(s.checked).length);
    const R2 = room(s), m2 = E.mount(R2.ctx); R2.frames(); assert.deepEqual(m2.save().checked, s.checked); assert.deepEqual(R2.done, [], "bərpa tapşırığı yenidən bağlamır");
    m2.reset(); assert.deepEqual(m2.save().checked, {}); m2.destroy();
    for (const bad of [null, "x", 7, {fig: 9, major: "Z", d: {shade: "q", xs: [[1, 2, 3], null]}, checked: {"ZZZ-9": 1, "AAA-1": 1}, rows: [1, [2]], last: {text: 5}}]) { const R3 = room(bad), m3 = E.mount(R3.ctx); R3.frames(); assert.ok(JSON.stringify(m3.save()).length < 20000); assert.deepEqual(R3.done, []); m3.destroy(); }
});
