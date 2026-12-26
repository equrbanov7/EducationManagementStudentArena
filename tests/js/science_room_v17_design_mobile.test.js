"use strict";
// İnterfeys dizaynı (design_mobile): hədəf ölçüsü, aralıq, baş barmaq zonası, axının ən qısa yolu, şərti sınaq; 6 tapşırığın həlli.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let M, E, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-design_mobile-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOM, "kit"), path.join(tmp, "kit"), {recursive: true}); fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (/^(design_mobile|design_ui|design_color_model)/.test(f)) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, innerWidth: 1440, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0});
    dom.window.HTMLCanvasElement.prototype.getContext = () => fakeG();
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    kit = (await load("kit/index.js")).kit; M = await load("experiments/design_mobile_model.js"); E = (await load("experiments/design_mobile.js")).default;
});
/** Saxta 2D kontekst: bütün çəkmə çağırışlarını qəbul edir, sonsuz/NaN koordinatı isə tutur. */
function fakeG() {
    const grad = {addColorStop() {}};
    return new Proxy({}, {get: (t, k) => (k in t ? t[k] : k === "measureText" ? s => ({width: String(s).length * 9}) : /^create/.test(String(k)) ? () => grad : (...a) => { for (const v of a) if (typeof v === "number") assert.ok(Number.isFinite(v), `${String(k)}(${a})`); }), set: (t, k, v) => { t[k] = v; return true; }});
}
function fakeStage(W, H) {
    const hooks = {update: [], background: [], overlay: []}, g = fakeG(), box = document.createElement("div"), canvas = document.createElement("canvas"); box.append(canvas);
    const st = {W, H, canvas, time: 0, objects: [], pointer: {x: -1, y: -1, inside: false},
        add(o) { st.objects.push(o); return o; }, on(k, fn) { hooks[k].push(fn); }, tween(o, to) { Object.assign(o, to); return Promise.resolve(); }, shake() {},
        frames(n = 3, dt = 0.05) { for (let i = 0; i < n; i++) { st.time += dt; for (const f of hooks.update) f(dt, dt); for (const o of st.objects) o.update?.(dt, st, dt); for (const f of hooks.background) f(g, st); for (const o of st.objects) o.draw?.(g, st, {}); } },
        at: p => st.objects.filter(o => o.hit?.(p)).sort((a, b) => (b.z ?? 0) - (a.z ?? 0))[0] || null,
        tap(x, y) { const p = {x, y}, o = st.at(p); assert.ok(o, `(${x}, ${y}) nöqtəsində əşya yoxdur`); const h = o.onPointerDown?.(p, {}); if (h) h.up?.(p); else o.onClick?.(p); st.frames(1); },
        drag(a, b) { const o = st.at(a); assert.ok(o, "sürükləmək üçün əşya yoxdur"); const h = o.onPointerDown(a, {}); h.move({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}); h.move(b); h.up(b); st.frames(1); },
    };
    return st;
}
/** Təcrübəni saxta qabıqda açır: width — brauzerin eni (1440 və ya telefon, 390). Panel həqiqi kit/panel.js-dir. */
function open({width = 1440, saved = null} = {}) {
    global.innerWidth = width;
    const side = document.createElement("div"), bottom = document.createElement("div"), done = new Set(), toasts = [], stage = fakeStage(E.width, E.height);
    const inst = E.mount({kit, stage, side: kit.createPanel(side), bottom: kit.createPanel(bottom), saved, changed() {}, toast: t => toasts.push(t), hint() {}, announce() {}, sound: {play() {}}, complete: id => done.add(id)});
    const press = (label, group) => { const b = [...side.querySelectorAll("button")].find(x => x.textContent.trim() === label && (!group || x.closest(".lab-chips")?.getAttribute("aria-label") === group)); assert.ok(b, `düymə tapılmadı: ${label}`); b.click(); stage.frames(1); };
    stage.frames(2); return {inst, stage, side, done, toasts, press};
}
const GOOD = () => ({title: {x: 16, y: 20, w: 240, h: 40, ink: 0, fill: 0}, field: {x: 16, y: 76, w: 328, h: 48, ink: 0, fill: 0}, list: {x: 16, y: 180, w: 328, h: 168, ink: 0, fill: 1}, button: {x: 16, y: 440, w: 328, h: 56, ink: 1, fill: 3}, nav: {x: 0, y: 540, w: 360, h: 60, ink: 0, fill: 0}});

test("targets: every list row and nav item is measured on its own", () => {
    const T = M.targets(GOOD()); assert.equal(T.length, 1 + 3 + 1 + 4);
    assert.deepEqual([T.find(t => t.id === "list1").y, T.find(t => t.id === "list1").h, T.find(t => t.id === "nav2").x, T.find(t => t.id === "nav2").w], [236, 56, 180, 90]);
    const l = GOOD(); l.list.h = 128; assert.equal(M.inspect(l).ok.size, false); l.list.h = 132; assert.equal(M.inspect(l).ok.size, true);
    l.button.h = 44; assert.equal(M.inspect(l).ok.size, false, "əsas düymə 48 dp tələb edir");
});
test("gap, overlap, reach and contrast rules", () => {
    const l = GOOD(); assert.ok(Object.values(M.inspect(l).ok).every(Boolean));
    l.field.y = 128; assert.equal(M.inspect(l).gap.d, 4); assert.equal(M.inspect(l).ok.gap, false); l.field.y = 140; assert.equal(M.inspect(l).hits.length, 1);
    assert.equal(M.distance({x: 0, y: 0, w: 10, h: 10}, {x: 13, y: 14, w: 5, h: 5}), 5);
    assert.deepEqual([M.reach(180, 480, "right"), M.reach(180, 480, "left"), M.reach(340, 500, "left"), M.reach(20, 40, "right")], [0, 0, 1, 2]);
    assert.ok(Math.abs(M.contrast("#ffffff", "#000000") - 21) < 1e-9); assert.ok(Math.abs(M.contrast("#777777", "#ffffff") - 4.48) < 0.01);
});
test("flow: the shortest way visits product, cart and payment in order", () => {
    assert.equal(M.shortest(M.FLOW0()).cost, 16); assert.equal(M.flowReport(M.FLOW0()).ok, false);
    assert.equal(M.shortest(["home>done"]), null, "vacib ekranlar keçilməlidir"); assert.equal(M.shortest(["home>cart", "cart>pay", "pay>done"]), null);
    const e = [...M.FLOW0(), "home>menu", "cart>pay", "cart>menu"], r = M.flowReport(e); assert.equal(r.way.cost, 7); assert.deepEqual(r.crowded, ["home"]);
    assert.equal(M.flowReport(e.filter(x => x !== "home>cart")).ok, true); assert.equal(M.flowReport(e.filter(x => x !== "home>cart" && x !== "cart>menu")).ok, false);
    for (const bad of ["home>home", "done>home", "x>home", "home", 5, "home>menu>item"]) assert.equal(M.isEdge(bad), false);
});
test("trial is repeatable and a better layout gives a better result", () => {
    const bad = M.trial(M.ROUGH()), good = M.trial(GOOD()); assert.deepEqual(M.trial(GOOD()), good);
    assert.ok(good.time < bad.time * (1 - M.TRIAL_GAIN) && good.err <= M.TRIAL_ERR && bad.err > M.TRIAL_ERR); assert.equal(good.per.length, 4);
    const walk = {pose: "walk", hand: "left"}; assert.ok(M.trial(M.ROUGH(), walk).err > M.WALK_ERR && M.trial(GOOD(), walk).err <= M.WALK_ERR);
    const min = GOOD(); min.field.h = 44; min.list.h = 132; min.button.h = 48; assert.ok(M.trial(min, walk).err > M.WALK_ERR, "yeriyəndə ən kiçik ölçü bəs etmir"); assert.equal(M.trial(M.START()), null);
});
for (const width of [1440, 390]) test(`mount at ${width}: nothing is done at start, a real solution closes all six`, () => {
    const a = open({width}); for (const m of ["Axın", "Sınaq", "Maket"]) { a.press(m); a.stage.frames(3); } assert.equal(a.done.size, 0); a.press("Sınaq"); a.press("Sınağı başla"); assert.match(a.toasts.at(-1), /sahə, naviqasiya/); a.press("Maket");
    a.press("Sahə"); a.press("Naviqasiya");
    const set = (k, v) => { a.press(M.TYPES[k].name, "Komponent"); const s = [...a.side.querySelectorAll("input[type=range]")]; for (const [q, i] of [["w", 2], ["h", 3], ["x", 0], ["y", 1]]) { s[i].value = v[q]; s[i].dispatchEvent(new window.Event("input")); s[i].dispatchEvent(new window.Event("change")); } };
    const G = GOOD(); a.press("Sınaq"); a.press("Sınağı başla"); a.stage.frames(130); assert.equal(a.done.size, 0, "xam maketlə sınaq tapşırığı bağlamır"); a.press("Maket"); for (const k of M.KEYS) set(k, G[k]); assert.deepEqual([...a.done].sort(), ["targets", "thumb"]);
    const ink = ["Tünd", "Ağ"], fill = {0: "Ağ", 1: "Krem", 3: "Kərpic"}; for (const k of M.KEYS) { a.press(M.TYPES[k].name, "Komponent"); a.press(ink[G[k].ink], "Mətnin rəngi"); a.press(fill[G[k].fill], "Fonun rəngi"); } assert.ok(a.done.has("contrast"));
    assert.deepEqual(a.inst.save().lay, G); a.press("Sınaq"); a.press("Sınağı başla"); a.stage.frames(130); assert.ok(a.done.has("trial") && !a.done.has("walk")); a.press("Yeriyərək"); a.press("Sol əl"); a.press("Sınağı başla"); a.stage.frames(130); assert.ok(a.done.has("walk"));
    a.press("Axın"); const link = (x, y, b) => { a.press(x, "Haradan"); a.press(y, "Haraya"); a.press(b); }; link("Ana səhifə", "Menyu", "Ox çək"); link("Səbət", "Ödəniş", "Ox çək"); link("Səbət", "Menyu", "Ox çək"); assert.ok(!a.done.has("flow")); link("Ana səhifə", "Səbət", "Oxu sil"); assert.equal(a.done.size, 6);
    const b = open({width, saved: JSON.parse(JSON.stringify(a.inst.save()))}); assert.deepEqual(b.inst.save(), a.inst.save()); b.inst.reset(); b.stage.frames(2); assert.deepEqual(b.inst.save().lay, M.START()); b.inst.destroy();
});
test("touch gestures: a component is dragged and resized, a flow arrow is drawn", () => {
    const a = open({width: 390}), k = 1.2, P = {x: 14, y: 96}, px = (x, y) => ({x: P.x + x * k, y: P.y + y * k}); a.stage.drag(px(250, 38), px(150, 438)); let b = a.inst.save().lay.button; assert.deepEqual([b.x, b.y], [132, 424]);
    a.stage.drag({x: px(244, 452).x + 6, y: px(244, 452).y + 6}, {x: px(300, 480).x + 6, y: px(300, 480).y + 6}); b = a.inst.save().lay.button; assert.deepEqual([b.w, b.h], [168, 56]);
    a.press("Axın"); a.stage.drag({x: 60, y: 160}, {x: 60, y: 360}); assert.ok(a.inst.save().edges.includes("home>menu"));
});
test("broken saves do not break the mount", () => { for (const saved of [{}, {lay: 5, edges: 7, rows: 3, sel: "x"}, {lay: {nav: null, field: {x: "a", h: -9, ink: 99}}, edges: [null, "a>b"], mode: "zz", hand: "toString"}]) open({saved}).stage.frames(3); });
test("picture() returns the work itself, long side 1600, on both screen sizes", () => { for (const width of [1440, 390]) { const a = open({width}), before = a.inst.save(), cv = a.inst.picture(); assert.equal(cv.tagName, "CANVAS"); assert.equal(Math.max(cv.width, cv.height), 1600); assert.ok(cv.height > 600); assert.notEqual(cv, a.stage.canvas); assert.deepEqual(a.inst.save(), before); } });
