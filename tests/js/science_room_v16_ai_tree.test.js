"use strict";
// «Süni intellekt» otağı · Qərar ağacı və kNN: Cini, ən yaxşı kəsim, ağacın böyüməsi, kNN, qarışıqlıq matrisi
// və «ilkin vəziyyət heç bir tapşırığı bağlamır, düzgün həll bağlayır» (saxta səhnə ilə tam mount).
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, M, U, meta, kit;

before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-ai-tree-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["kit", "experiments"]) {
        fs.mkdirSync(path.join(tmp, dir));
        for (const f of fs.readdirSync(path.join(ROOM, dir))) if (dir === "kit" || f.startsWith("ai_")) fs.copyFileSync(path.join(ROOM, dir, f), path.join(tmp, dir, f));
    }
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: fn => setTimeout(fn, 0), cancelAnimationFrame: clearTimeout});
    dom.window.HTMLCanvasElement.prototype.getContext = fake2d;
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/ai_tree_model.js"); U = await load("experiments/ai_util.js");
    meta = (await load("experiments/ai_tree.js")).default; kit = (await load("kit/index.js")).kit;
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));

/** Saxta 2D kontekst: hər metod boş funksiyadır, ImageData və measureText real formadadır. */
function fake2d() {
    const store = {};
    return new Proxy(store, {
        get: (t, k) => (k === "createImageData" ? (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}) : k === "measureText" ? () => ({width: 40}) : k in t ? t[k] : () => ({addColorStop() {}})),
        set: (t, k, v) => { t[k] = v; return true; },
    });
}
/** Saxta səhnə + real yan panel: mount olunur, kadrlar əl ilə çəkilir, göstərici jestləri birbaşa çağırılır. */
function mount(saved = null) {
    const hooks = {update: [], background: [], overlay: []}, objects = [], g = fake2d();
    const stage = {W: 1200, H: 720, time: 0, paused: false, pointer: {x: -1, y: -1, inside: false}, objects, g,
        add(o) { objects.push(o); return o; }, remove() {}, on(kind, fn) { hooks[kind].push(fn); }, shake() {}, changed() {},
        tween(target, to) { Object.assign(target, to); return Promise.resolve(); }};
    const side = document.createElement("div"), bottom = document.createElement("div");
    const log = {done: [], toasts: [], hints: []};
    const ctx = {kit, stage, saved, side: kit.createPanel(side), bottom: kit.createPanel(bottom), sound: {play() {}}, changed() {}, announce() {},
        toast: text => log.toasts.push(text), hint: text => log.hints.push(text), complete: id => { if (!log.done.includes(id)) log.done.push(id); }};
    const inst = meta.mount(ctx);
    const frame = (n = 1, dt = 0.1) => { for (let i = 0; i < n; i++) { stage.time += dt; hooks.update.forEach(fn => fn(dt, dt)); objects.forEach(o => o.update?.(dt, stage, dt)); hooks.background.forEach(fn => fn(g, stage)); objects.forEach(o => o.draw?.(g, stage, {})); } };
    const button = text => [...side.querySelectorAll("button")].find(b => b.textContent.trim() === text) || assert.fail("düymə yoxdur: " + text);
    const slider = (label, v) => { const w = [...side.querySelectorAll(".lab-slider")].find(x => x.querySelector("label").textContent === label); const i = w.querySelector("input"); i.value = v; i.dispatchEvent(new window.Event("input")); };
    const plane = objects.find(o => o.onPointerDown);
    return {inst, log, frame, button, slider, plane, side, bottom, stage};
}
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("seeded data: train and validation are separate draws of the same fruit", () => {
    for (const id of Object.keys(M.DATASETS)) {
        const a = M.makeData(id), b = M.makeData(id);
        assert.deepEqual(a, b);
        assert.equal(a.train.length, M.N_EACH); assert.equal(a.val.length, M.N_EACH);
        for (const p of [...a.train, ...a.val]) assert.ok(p.x > 0 && p.x < 10 && p.y > 0 && p.y < 10 && (p.c === 0 || p.c === 1));
        assert.notDeepEqual(a.train[0], a.val[0]);
        const share = a.train.filter(p => p.c).length / M.N_EACH;
        assert.ok(share > 0.35 && share < 0.65, id);
    }
});

test("Gini impurity and the gain of a split, checked by hand", () => {
    near(M.gini(5, 5), 0.5); near(M.gini(10, 0), 0); near(M.gini(3, 1), 0.375); assert.equal(M.gini(0, 0), 0);
    const pts = [{x: 1, y: 1, c: 0}, {x: 2, y: 9, c: 0}, {x: 3, y: 2, c: 0}, {x: 7, y: 8, c: 1}, {x: 8, y: 1, c: 1}, {x: 9, y: 5, c: 0}];
    const r = M.root(pts);
    assert.deepEqual(r.n, [4, 2]);
    near(M.gain(r, pts, 0, 5), M.gini(4, 2) - 0.5 * M.gini(1, 2));          // sol 3 təmiz, sağ 1:2
    assert.equal(M.gain(r, pts, 0, 0.5), 0, "bir tərəf boşdur");
    const b = M.bestSplit(r, pts);
    assert.deepEqual([b.f, b.t], [0, 5]);
    assert.equal(M.splitLeaf(r, pts, 0, 0.5), false);
    assert.equal(M.splitLeaf(r, pts, 0, 5, true), true);
    assert.deepEqual(r.kids.map(k => k.n), [[3, 0], [1, 2]]);
    assert.deepEqual(r.kids[1].box, [5, 10, 0, 10]);
    assert.equal(M.bestSplit(r.kids[0], pts), null, "təmiz yarpaq bölünmür");
    assert.equal(M.leafAt(r, 8, 1), r.kids[1]); assert.equal(M.depth(r), 1); assert.equal(M.splits(r), 1);
    assert.deepEqual(M.plain(r), {f: 0, t: 5, m: 1, l: null, r: null});
    assert.deepEqual(M.plain(M.fromPlain(pts, M.plain(r))), M.plain(r));
    assert.equal(M.undo(r), true); assert.equal(r.kids, null); assert.equal(M.undo(r), false);
    assert.equal(M.plain(M.fromPlain(pts, {f: 0, t: "x", l: {f: 1, t: 3}})), null);
});

test("greedy tree: every split is the best one, training accuracy only grows with depth", () => {
    for (const id of Object.keys(M.DATASETS)) {
        const d = M.makeData(id), c = M.depthCurve(d);
        for (let i = 1; i < c.length; i++) assert.ok(c[i].train >= c[i - 1].train - 1e-9, id);
        assert.ok(c[M.DEPTH_MAX].train >= 0.98, id);
        const t = M.grow(d.train, 3);
        assert.ok(M.depth(t) <= 3);
        assert.equal(M.leaves(t).reduce((s, l) => s + l.idx.length, 0), M.N_EACH);
        const r = M.root(d.train), best = M.bestSplit(r, d.train);
        for (const f of [0, 1]) for (let v = 0.5; v < 10; v += 0.25) assert.ok(M.gain(r, d.train, f, v) <= best.gain + 1e-12);
        near(t.split.gain, best.gain);
    }
    const ch = M.makeData("checker"), fr = M.makeData("fruit");
    assert.ok(M.bestSplit(M.root(ch.train), ch.train).gain < 0.05 && M.bestSplit(M.root(fr.train), fr.train).gain > 0.2, "damada tək kəsim qazandırmır");
});

test("overfitting: validation accuracy peaks early and falls for deep trees; kNN with k = 1 memorises", () => {
    for (const id of Object.keys(M.DATASETS)) {
        const d = M.makeData(id), c = M.depthCurve(d), top = Math.max(...c.map(p => p.val));
        assert.ok(c[M.DEPTH_MAX].val <= top - M.OVERFIT_DROP, id);
        assert.ok(M.bestDepths(c).every(x => x >= 1 && x <= 5), id + ": " + M.bestDepths(c));
        assert.equal(M.knnScore(d, 1).train, 1, id);
        assert.ok(Math.max(...[3, 5, 7, 9, 11, 15].map(k => M.knnScore(d, k).val)) >= M.knnScore(d, 1).val + M.KNN_GAIN, id);
    }
    assert.deepEqual(M.bestDepths(M.depthCurve(M.makeData("fruit"))), [2]);
    assert.equal(M.depthsSeen([1, 2, 3, 4, 5, 6, 7]), false); assert.equal(M.depthsSeen([8, 7, 6, 5, 4, 3, 2, 1, 0]), true);
});

test("kNN votes, neighbour grid, confusion matrix, precision and recall", () => {
    const train = [{x: 1, y: 1, c: 0}, {x: 2, y: 1, c: 0}, {x: 8, y: 8, c: 1}, {x: 9, y: 8, c: 1}, {x: 3, y: 1, c: 1}];
    assert.equal(M.knnProb(train, 1.2, 1, 1), 0); near(M.knnProb(train, 2.6, 1, 3), 1 / 3); near(M.knnProb(train, 5, 5, 5), 0.6);
    assert.deepEqual(M.neighbours(train, 9, 9, 2), [3, 2]);
    const grid = M.knnGrid(train, 4, 3);
    assert.equal(grid.length, 48); assert.deepEqual([...grid.slice(0, 3)].sort(), [0, 0, 1]);   // yuxarı sol xana: (1,25; 8,75)
    const m = M.confusion((x, y) => M.knnProb(train, x, y, 1), [{x: 1, y: 1, c: 0}, {x: 8, y: 8, c: 1}, {x: 8.5, y: 8, c: 0}, {x: 1.4, y: 1, c: 1}, {x: 3, y: 1.2, c: 1}]);
    assert.deepEqual(m, {tp: 2, fp: 1, fn: 1, tn: 1});
    near(M.precision(m), 2 / 3); near(M.recall(m), 2 / 3); near(M.accuracy(m), 0.6);
    assert.equal(M.precision({tp: 0, fp: 0, fn: 3, tn: 2}), 1);
    assert.equal(M.prGoal({tp: 19, fp: 10, fn: 1, tn: 10}), "recall"); assert.equal(M.prGoal({tp: 12, fp: 0, fn: 8, tn: 20}), "precision");
    assert.equal(M.prGoal({tp: 20, fp: 20, fn: 0, tn: 0}), null, "hamısına «armud» demək sayılmır"); assert.equal(M.prGoal({tp: 15, fp: 5, fn: 5, tn: 15}), null);
    // adi hədlə (0,5) meyvə dəstində heç bir avtomatik model dəqiqlik–tamlıq hədəfinə çatmır
    const d = M.makeData("fruit");
    for (let k = 1; k <= M.K_MAX; k += 2) assert.equal(M.prGoal(M.confusion((x, y) => M.knnProb(d.train, x, y, k), d.val)), null, "k=" + k);
    for (let dd = 0; dd <= M.DEPTH_MAX; dd++) { const t = M.grow(d.train, dd); assert.equal(M.prGoal(M.confusion((x, y) => M.treeProb(t, x, y), d.val)), null, "d=" + dd); }
});

test("contract: six tasks, each id is completed somewhere in the sources; UI never says «test dəsti»", () => {
    assert.equal(meta.id, "ai_tree"); assert.equal(meta.tasks.length, 6); assert.equal(typeof meta.mount, "function");
    const src = fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("ai_tree")).map(f => fs.readFileSync(path.join(ROOM, "experiments", f), "utf8")).join("\n");
    for (const t of meta.tasks) assert.ok((src.match(new RegExp(`["']${t.id}["']`, "g")) || []).length >= 2, t.id);
    assert.doesNotMatch(src, /\btest\b/i);
    assert.match(src, /yoxlama dəsti/);
});

test("mounted: the initial state closes nothing; real solutions close every task", () => {
    const p = mount();
    p.frame(4);
    assert.deepEqual(p.log.done, []);
    const d = M.makeData("fruit"), P = {px: x => 46 + (x / 10) * 620, py: y => 24 + 620 - (y / 10) * 620};
    const chip = text => [...p.side.querySelectorAll(".lab-chip")].find(b => b.textContent === text) || assert.fail("çip yoxdur: " + text);
    const cut = (f, t, at) => { chip(f ? "Üfüqi: rəng" : "Şaquli: çəki").click(); const q = f ? {x: P.px(at), y: P.py(t)} : {x: P.px(t), y: P.py(at)}; const h = p.plane.onPointerDown(q); h.move(q); h.up(q); p.frame(1); };
    // pis kök kəsimi: qazanc azdır → heç nə bağlanmır
    cut(0, 1.2, 5);
    assert.deepEqual(p.log.done, []);
    p.button("Son kəsimi geri al").click();
    // 1) kök üçün ən yaxşı kəsim əl ilə
    const ref = M.grow(d.train, 2);
    cut(ref.split.f, ref.split.t, 5);
    assert.deepEqual(p.log.done, ["gini"]);
    // 2) daha iki əl kəsimi: alqoritmin 2 səviyyəli ağacı ilə eyni yerlərdə
    for (const kid of ref.kids) if (kid.kids) { const [x0, x1, y0, y1] = kid.box; cut(kid.split.f, kid.split.t, kid.split.f ? (x0 + x1) / 2 : (y0 + y1) / 2); }
    assert.deepEqual(p.log.done, ["gini", "manual-split"]);
    // 3) + 4) dərinlik əyrisi
    chip("2").click();
    assert.ok(!p.log.done.includes("best-depth"), "əyri dolmamış cavab qəbul olunmur");
    for (let k = 1; k <= 8; k++) p.slider("Acgöz ağacın dərinliyi", k);
    assert.ok(p.log.done.includes("overfit"));
    chip("7").click();
    assert.ok(!p.log.done.includes("best-depth"));
    chip("2").click();
    assert.ok(p.log.done.includes("best-depth"));
    // 5) kNN
    chip("kNN").click(); p.frame(2);
    assert.ok(!p.log.done.includes("knn"));
    for (const k of [3, 7, 9, 11]) p.slider("Qonşu sayı (k)", k);
    assert.ok(!p.log.done.includes("knn"), "k = 1 yoxlanmayıb");
    p.slider("Qonşu sayı (k)", 1);
    assert.ok(!p.log.done.includes("knn"), "k = 1-in özü sayılmır");
    p.slider("Qonşu sayı (k)", 5);
    assert.ok(p.log.done.includes("knn"));
    const h = p.plane.onPointerDown({x: 300, y: 300}); h.move({x: 320, y: 280}); h.up(); p.frame(2);
    // 6) dəqiqlik – tamlıq
    p.slider("Qonşu sayı (k)", 9);
    p.slider("«Armud» demək üçün hədd", 0.2);
    assert.ok(!p.log.done.includes("precision-recall"), "yalnız tamlıq hədəfi");
    p.slider("«Armud» demək üçün hədd", 0.7);
    assert.equal(p.log.done.length, 6, p.log.done.join(","));
    p.button("Nəticəni cədvələ yaz").click();
    for (const id of ["Dama", "Aypara"]) { chip(id).click(); p.frame(2); chip("Qərar ağacı").click(); p.button("Ən yaxşı kəsim (Cini)").click(); p.button("Bir səviyyə böyüt").click(); p.frame(2); chip("kNN").click(); p.frame(1); }

    const q = mount(JSON.parse(JSON.stringify(p.inst.save())));
    q.frame(3);
    assert.deepEqual(q.log.done, []);
    assert.equal(q.inst.save().rows.length, 1);
    q.inst.reset(); q.frame(2);
    assert.equal(q.inst.save().tree, null);
    mount({ds: "fruit", tree: {f: 0, t: 4, l: {f: 1, t: "?"}, r: 7}, seen: {fruit: "x"}, tried: null, pr: 3, probe: ["a"], k: 4}).frame(2);
});
