"use strict";
// «Ağac ölçmə (taksasiya)»: klinometrin triqonometriyası, 1,3 m-də diametr, V = g·h·f, hektara ehtiyat,
// tapşırıqların əlçatanlığı və səhnənin saxta kətanda qurulması (jsdom).
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOM, copyTree} = require("./science_room_helper");

let tmp, M, meta, kit;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-agro-tree-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit"));
    fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(n => n.startsWith("agro_tree"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const load = file => import(pathToFileURL(path.join(tmp, file)).href);
    M = await load("experiments/agro_tree_model.js");
    meta = (await load("experiments/agro_tree.js")).default;
    kit = (await load("kit/index.js")).kit;
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
/** Tələbənin düzgün iş üsulu: ağacdan hündürlüyü qədər aralı durur, lenti 1,3 m-ə qoyur, düsturları tətbiq edir. */
function careful(tree) {
    const xo = tree.x + tree.H <= M.XMAX ? tree.x + tree.H : tree.x - tree.H, m = M.measure(tree, xo);
    const h = M.heightFrom(m.D, m.topP, m.baseP), d = M.tape(tree, M.BH) / Math.PI;
    return M.makeRow(tree, xo, M.BH, {h, d, v: M.volume(d, h, M.species(tree.sp).f)});
}

test("trigonometry: h = D·(tg α − tg β) recovers the height; percent scale is 100·tg", () => {
    near(M.heightFrom(20, 100, -8), 21.6);
    for (const seed of [7, 8, 9, 10, 11]) for (const t of M.createPlot(seed)) {
        const m = M.measure(t, t.x + t.H <= M.XMAX ? t.x + t.H : t.x - t.H);
        assert.ok(m.top > 35 && m.top < 50 && m.base < 0, `${m.top}`);
        assert.ok(Math.abs(M.relErr(M.heightFrom(m.D, m.topP, m.baseP), t.H)) <= 0.04, `seed ${seed} tree ${t.i}`);
        near(m.topP, 100 * Math.tan((m.top * Math.PI) / 180), 2.5);
    }
});
test("standing too close inflates the height; forgetting the eye level loses it", () => {
    const trees = M.createPlot(7); let inflated = 0;
    for (const t of trees) {
        const D = (t.H - M.EYE) / Math.tan((72 * Math.PI) / 180), m = M.measure(t, t.x + D);
        assert.ok(m.top >= 68, `${m.top}`); if (M.relErr(M.heightFrom(m.D, m.topP, m.baseP), t.H) > 0.05) inflated++;
        const far = M.measure(t, t.x + t.H <= M.XMAX ? t.x + t.H : t.x - t.H);
        assert.ok(M.relErr((far.D * far.topP) / 100, t.H) < -0.04, "göz səviyyəsi nəzərə alınmayıb");
    }
    assert.ok(inflated >= 5, `yalnız ${inflated} ağacda şişdi`);
});
test("diameter: tape at 1,3 m gives d = C / π, butt swell below spoils it", () => {
    const trees = M.createPlot(7);
    for (const t of trees) {
        near(M.tape(t, M.BH) / Math.PI, t.d, 0.03);
        assert.ok(M.diameterAt(t, 0.5) > t.d * 1.1 && M.diameterAt(t, 2) < t.d && M.diameterAt(t, t.H) === 0);
        assert.ok(!M.dbhOk(M.makeRow(t, 5, 0.5, {d: M.tape(t, 0.5) / Math.PI}), trees), "0,5 m-də ölçülən diametr qəbul olunmur");
        assert.ok(M.dbhOk(M.makeRow(t, 5, M.BH, {d: M.tape(t, M.BH) / Math.PI}), trees));
    }
});
test("basal area, stem volume and stock per hectare", () => {
    near(M.basal(40), Math.PI * 0.04); near(M.volume(40, 25, 0.5), Math.PI * 0.04 * 25 * 0.5);
    const trees = M.createPlot(7); near(M.stockPerHa(trees), trees.reduce((s, t) => s + M.trueVolume(t), 0) * 20, 1e-9);
    assert.equal(trees.length, M.COUNT); near(M.PLOT.ha, ((M.PLOT.x1 - M.PLOT.x0) * M.PLOT.depth) / 10000);
    assert.ok(M.stockPerHa(trees) > 80 && M.stockPerHa(trees) < 600 && M.basalPerHa(trees) > 5);
    assert.deepEqual(M.createPlot(7), M.createPlot(7)); assert.notDeepEqual(M.createPlot(7), M.createPlot(8));
});
test("parseNum reads decimal commas and rejects junk", () => {
    near(M.parseNum("21,4"), 21.4); near(M.parseNum(" 0.85 "), 0.85); assert.ok(Number.isNaN(M.parseNum("abc"))); assert.ok(Number.isNaN(M.parseNum("-3"))); assert.ok(Number.isNaN(M.parseNum("")));
});
test("tasks: nothing is done at the start, careful measurement closes everything", () => {
    for (const seed of [7, 8, 9, 10]) {
        const trees = M.createPlot(seed), none = [];
        assert.ok(!none.some(r => M.heightOk(r, trees)) && !M.angleTask(none, trees) && !M.tallyDone(none, trees) && !M.stockOk(0, trees) && !M.stockOk(NaN, trees));
        const blank = [M.makeRow(trees[0], 6, 0.8)];                                   // yalnız göstəricilər, hesab yoxdur
        assert.ok(!M.heightOk(blank[0], trees) && !M.dbhOk(blank[0], trees) && !M.volumeOk(blank[0], trees) && !M.tallyDone(blank, trees));
        const rows = trees.map(careful);
        for (const r of rows) assert.ok(M.heightOk(r, trees) && M.dbhOk(r, trees) && M.volumeOk(r, trees), `seed ${seed} tree ${r.t}`);
        assert.ok(M.tallyDone(rows, trees) && !M.tallyDone(rows.slice(1), trees));
        const mine = rows.reduce((s, r) => s + r.v, 0) / M.PLOT.ha; assert.ok(M.stockOk(mine, trees) && !M.stockOk(mine / 20, trees) && !M.stockOk(mine * 1.2, trees));
        // bucaq tapşırığı: yaxşı ölçmə + dik baxışdan (öz göstəricilərinə görə) hesablanmış ölçmə
        const t = trees[0], D = (t.H - M.EYE) / Math.tan((72 * Math.PI) / 180), xo = t.x + D, m = M.measure(t, xo);
        const steep = M.makeRow(t, xo, M.BH, {h: M.heightFrom(m.D, m.topP, m.baseP)});
        assert.ok(!M.angleTask([rows[0]], trees) && !M.angleTask([steep], trees) && M.angleTask([rows[0], steep], trees));
    }
});

// ── səhnə: saxta kətan ───────────────────────────────────────
function page(saved = null) {
    const dom = new JSDOM('<!doctype html><body><div id="host"><canvas></canvas></div><div id="side"></div><div id="bottom"></div></body>', {pretendToBeVisual: true});
    const frames = [], grad = {addColorStop() {}}, store = {};
    let drawn = 0;
    const g = new Proxy(store, {get: (t, k) => (k in t ? t[k] : k === "measureText" ? s => ({width: String(s).length * 7}) : /^create\w+Gradient$/.test(String(k)) ? () => grad : () => { drawn++; }), set: (t, k, v) => { t[k] = v; return true; }});
    dom.window.HTMLCanvasElement.prototype.getContext = () => g;
    Object.defineProperty(dom.window.HTMLElement.prototype, "offsetParent", {get() { return this.parentNode; }});
    class RO { observe() {} disconnect() {} }
    const raf = fn => frames.push(fn);
    Object.assign(dom.window, {ResizeObserver: RO, requestAnimationFrame: raf, cancelAnimationFrame() {}});
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: RO, requestAnimationFrame: raf, cancelAnimationFrame() {}});
    const $ = id => dom.window.document.getElementById(id), stage = kit.createStage($("host").firstChild, {width: meta.width, height: meta.height});
    const log = {done: new Set(), toasts: [], changed: 0};
    const ctx = {stage, kit, side: kit.createPanel($("side")), bottom: kit.createPanel($("bottom")), saved, changed: () => { log.changed++; }, toast: (text, o) => log.toasts.push({text, ...o}), hint() {}, announce() {}, complete: id => log.done.add(id)};
    let now = 0;
    const run = n => { for (let i = 0; i < n; i++) for (const fn of frames.splice(0)) fn((now += 40)); };
    const press = (p, moves = []) => { const o = stage.objects.filter(q => q.hit?.(p)).sort((a, b) => (b.z ?? 0) - (a.z ?? 0))[0]; assert.ok(o, `heç nə tutulmadı: ${p.x}, ${p.y}`); const h = o.onPointerDown(p); for (const q of moves) h.move?.(q); h.up?.(moves[moves.length - 1] || p); };
    const button = text => [...dom.window.document.querySelectorAll("button")].find(b => b.textContent.trim() === text);
    const type = (label, value) => { const lab = [...dom.window.document.querySelectorAll("label")].find(l => l.textContent === label); dom.window.document.getElementById(lab.htmlFor).value = value; };
    return {dom, ctx, log, stage, run, press, button, type, drawn: () => drawn, close: () => { stage.destroy(); dom.window.close(); }};
}
test("contract: id, title, goal, 6 unique tasks, mount", () => {
    assert.equal(meta.id, "agro_tree"); assert.ok(meta.title.length > 3 && meta.goal.length > 20 && typeof meta.mount === "function");
    assert.equal(meta.tasks.length, 6); assert.equal(new Set(meta.tasks.map(t => t.id)).size, 6);
});
test("scene mounts on a fake canvas, drags work, the journal closes tasks, state restores", () => {
    const P = page(), inst = meta.mount(P.ctx); P.run(30);
    assert.ok(P.drawn() > 3000, "səhnə çəkilməyib");
    assert.equal(P.log.done.size, 0, "ilkin vəziyyətdə tapşırıq bağlanmamalıdır");
    const trees = M.createPlot(7), t = trees[0], px = x => 30 + x * 19;
    // müşahidəçini (x = 6 m) ağacdan hündürlüyü qədər araya sürükləyirik, lenti 1,3 m-ə çəkirik
    const xo = Math.round((t.x + t.H) * 10) / 10; P.press({x: px(6), y: 640}, [{x: px(xo), y: 640}]);
    P.press({x: 200, y: 300 - 0.8 * 118}, [{x: 200, y: 300 - 1.3 * 118}]); P.run(5);
    const s1 = inst.save(); near(s1.xo, xo, 0.051); near(s1.th, 1.3, 1e-9);
    const m = M.measure(t, s1.xo), h = M.heightFrom(m.D, m.topP, m.baseP), d = M.tape(t, 1.3) / Math.PI, v = M.volume(d, h, M.species(t.sp).f);
    P.button("Jurnala yaz").click(); assert.equal(P.log.done.size, 0, "boş sətir tapşırıq bağlamır");
    P.type("Hündürlük h, m", h.toFixed(1).replace(".", ",")); P.type("Diametr d, sm", d.toFixed(1).replace(".", ",")); P.type("Gövdənin həcmi V, m³", v.toFixed(3).replace(".", ","));
    P.button("Jurnala yaz").click(); P.run(5);
    assert.deepEqual([...P.log.done].sort(), ["dbh", "height", "volume"]);
    P.type("Hündürlük h, m", "abc"); P.button("Jurnala yaz").click(); assert.equal(inst.save().rows.length, 2, "səhv ədəd yazılmır");
    P.press({x: px(trees[3].x), y: 600}); assert.equal(inst.save().sel, 3);
    const stock = [...P.dom.window.document.querySelectorAll("button")].find(b => b.textContent === "Yoxla");
    P.type("Ehtiyat, m³/ha", "1"); stock.click(); assert.ok(!P.log.done.has("stock"));
    P.type("Ehtiyat, m³/ha", M.stockPerHa(trees).toFixed(1).replace(".", ",")); stock.click(); assert.ok(P.log.done.has("stock"));
    const snap = JSON.parse(JSON.stringify(inst.save())); inst.reset(); P.run(3); assert.equal(inst.save().rows.length, 0); inst.destroy(); P.close();
    const Q = page(snap), again = meta.mount(Q.ctx); Q.run(10); assert.deepEqual(again.save(), snap); again.destroy(); Q.close();
    const R = page({seed: "x", rows: [{t: 99}, null, 5], xo: 1e9, th: -4, sel: 44}), odd = meta.mount(R.ctx); R.run(5); assert.equal(odd.save().rows.length, 0); odd.destroy(); R.close();
});
