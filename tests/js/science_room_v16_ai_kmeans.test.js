"use strict";
// «Süni intellekt» otağı · Klasterləşdirmə: k-ortanın riyaziyyatı, başlanğıc üsulları, dirsək, təmizlik
// və «ilkin vəziyyət heç bir tapşırığı bağlamır, düzgün həll bağlayır» (saxta səhnə ilə tam mount).
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, M, U, meta, kit;

before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-ai-kmeans-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["kit", "experiments"]) {
        fs.mkdirSync(path.join(tmp, dir));
        for (const f of fs.readdirSync(path.join(ROOM, dir))) if (dir === "kit" || f.startsWith("ai_")) fs.copyFileSync(path.join(ROOM, dir, f), path.join(tmp, dir, f));
    }
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: fn => setTimeout(fn, 0), cancelAnimationFrame: clearTimeout});
    dom.window.HTMLCanvasElement.prototype.getContext = fake2d;
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/ai_kmeans_model.js"); U = await load("experiments/ai_util.js");
    meta = (await load("experiments/ai_kmeans.js")).default; kit = (await load("kit/index.js")).kit;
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

test("seeded data: same seed gives the same points, every set stays inside the plane", () => {
    for (const id of Object.keys(M.DATASETS)) {
        const a = M.makeData(id), b = M.makeData(id);
        assert.deepEqual(a, b);
        assert.ok(a.pts.length >= 120 && a.pts.length === a.truth.length, id);
        assert.ok(a.pts.every(p => p[0] > 0 && p[0] < 10 && p[1] > 0 && p[1] < 10), id);
        assert.equal(new Set(a.truth).size, M.DATASETS[id].groups, id);
    }
    assert.notDeepEqual(M.makeData("blobs", 7).pts[0], M.makeData("blobs", 8).pts[0]);
});

test("assign / update / inertia on a hand-checked example", () => {
    const pts = [[0, 0], [2, 0], [10, 0], [10, 2]], cents = [[1, 1], [9, 1]];
    const labels = M.assign(pts, cents);
    assert.deepEqual(labels, [0, 0, 1, 1]);
    near(M.inertia(pts, labels, cents), 8);
    assert.deepEqual(M.update(pts, labels, cents), [[1, 0], [10, 1]]);
    near(M.inertia(pts, labels, [[1, 0], [10, 1]]), 4);
    assert.deepEqual(M.update(pts, [0, 0, 0, 0], cents)[1], [9, 1], "nöqtəsiz mərkəz yerində qalır");
    assert.deepEqual(M.sizes(labels, 3), [2, 2, 0]);
});

test("Lloyd never increases the inertia and stops at a fixed point", () => {
    for (const id of Object.keys(M.DATASETS)) {
        const {pts} = M.makeData(id), rng = U.mulberry(11);
        for (let k = 1; k <= 6; k++) {
            const r = M.run(pts, M.initRandom(pts, k, rng));
            for (let i = 1; i < r.trace.length; i++) assert.ok(r.trace[i] <= r.trace[i - 1] + 1e-9, `${id} k=${k}`);
            assert.ok(M.converged(pts, r.labels, r.cents) && r.iters < 60);
            near(r.J, M.inertia(pts, r.labels, r.cents));
        }
    }
});

test("k-means++ finds the best split of the blobs far more often than a random start", () => {
    const {pts, truth} = M.makeData("blobs"), b = M.best(pts, 4), rng = U.mulberry(5);
    let hr = 0, hp = 0;
    for (let t = 0; t < 120; t++) { if (M.run(pts, M.initRandom(pts, 4, rng)).J <= b * M.NEAR_BEST) hr++; if (M.run(pts, M.initPlusPlus(pts, 4, rng)).J <= b * M.NEAR_BEST) hp++; }
    assert.ok(hp > hr + 12 && hp >= 105 && hr < 100, `rand ${hr}, ++ ${hp}`);
    const good = M.run(pts, M.initPlusPlus(pts, 4, U.mulberry(1)));
    assert.equal(M.initPlusPlus(pts, 4, U.mulberry(1)).length, 4);
    assert.ok(M.purity(good.labels, truth, 4) > 0.98 || good.J > b * 1.1);
});

test("a bad start is a local minimum; elbow, purity and the ring failure", () => {
    const blobs = M.makeData("blobs"), stuck = M.run(blobs.pts, [[2, 7.6], [2.6, 7.6], [7.5, 5.5], [3, 2.6]]);
    assert.ok(stuck.J > M.best(blobs.pts, 4) * 3 && M.converged(blobs.pts, stuck.labels, stuck.cents));
    for (const id of ["blobs", "density"]) { const {pts} = M.makeData(id); assert.equal(M.elbowK([1, 2, 3, 4, 5, 6].map(k => [k, M.best(pts, k)])), M.DATASETS[id].groups, id); }
    assert.equal(M.elbowK([[1, 5], [2, 3]]), null);
    const ring = M.makeData("ring"), rng = U.mulberry(3);
    for (let t = 0; t < 8; t++) assert.ok(M.purity(M.run(ring.pts, M.initRandom(ring.pts, 2, rng)).labels, ring.truth, 2) < 0.8);
    assert.ok(M.purity(M.run(ring.pts, M.initPlusPlus(ring.pts, 6, rng)).labels, ring.truth, 6) >= 0.95);
    near(M.purity([0, 0, 1, 1], [0, 0, 0, 1], 2), 0.75);
    const long = M.makeData("long"), r = M.run(long.pts, M.initPlusPlus(long.pts, 2, U.mulberry(2)));
    assert.ok(M.purity(r.labels, long.truth, 2) < 0.9, "uzunsov zolaqlar eninə kəsilir");
    assert.equal(M.ownCluster([0, 0, 1, 1, 1], [false, false, true, true, true], 2), true);
    assert.equal(M.ownCluster([0, 1, 1, 1, 1], [false, false, true, true, true], 2), false);
});

test("init comparison needs five runs of each kind and reports the more reliable one", () => {
    const row = (init, hit) => ({ds: "blobs", k: 4, init, hit});
    const log = [...Array(5).fill(row("pp", true)), ...Array(4).fill(row("rand", true))];
    assert.equal(M.compareInits(log).ready, false);
    assert.equal(M.compareInits([...log, row("rand", false)]).answer, "pp");
    assert.equal(M.compareInits([...log, row("rand", true)]).answer, "same");
    assert.equal(M.compareInits([...log, row("rand", true), {ds: "ring", k: 4, init: "rand", hit: false}, row("manual", false)]).answer, "same");
});

test("contract: six tasks, each id is completed somewhere in the sources", () => {
    assert.equal(meta.id, "ai_kmeans"); assert.equal(meta.tasks.length, 6); assert.equal(typeof meta.mount, "function");
    const src = fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("ai_kmeans")).map(f => fs.readFileSync(path.join(ROOM, "experiments", f), "utf8")).join("\n");
    for (const t of meta.tasks) assert.ok((src.match(new RegExp(`["']${t.id}["']`, "g")) || []).length >= 2, t.id);
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(x => x.startsWith("ai_"))) {
        const s = fs.readFileSync(path.join(ROOM, "experiments", f), "utf8");
        assert.ok(s.split("\n").length <= 600, f); assert.doesNotMatch(s, /\bfetch\(|XMLHttpRequest|https?:\/\//, f);
        if (f.endsWith("_model.js")) assert.doesNotMatch(s, /Math\.random|Date\.now|document\.|window\./, f);
    }
});

test("mounted: the initial state and plain auto-runs close nothing; real solutions close every task", () => {
    const p = mount();
    p.frame(5);
    assert.deepEqual(p.log.done, []);
    const P = {px: x => 46 + (x / 10) * 640, py: y => 24 + 640 - (y / 10) * 640};
    const drag = (from, to) => { const h = p.plane.onPointerDown({x: P.px(from[0]), y: P.py(from[1])}); assert.ok(h?.move, "mərkəz tutulmadı"); h.move({x: P.px(to[0]), y: P.py(to[1])}); h.up(); };
    const cents = () => p.inst.save().cents;
    const place = target => target.forEach((t, j) => drag(cents()[j], t));
    const auto = () => { p.button("Yığılana qədər işlət").click(); p.frame(80, 0.4); };
    const stepUntil = () => { for (let i = 0; i < 60 && !/yığıldı/.test(p.side.textContent); i++) { p.side.querySelector(".lab-btn.is-primary").click(); p.frame(1); } };
    // k = 3 ilə avtomatik işləmə heç nəyi bağlamır
    auto(); auto();
    assert.deepEqual(p.log.done, []);

    // 1) əl ilə addımlar, k = 4, yaxşı başlanğıc (mərkəzlər buludlardan kənarda → bir neçə iterasiya lazımdır)
    p.slider("Klaster sayı (k)", 4);
    place([[4, 6], [6, 6.5], [4.5, 4], [6, 4.5]]);
    stepUntil();
    assert.deepEqual(p.log.done, ["converge"]);
    // 2) pis başlanğıc: iki mərkəz bir buludda
    place([[2, 7.6], [2.6, 7.6], [7.5, 5.5], [3, 2.6]]);
    stepUntil();
    assert.deepEqual(p.log.done, ["converge", "local-min"]);
    // 3) başlanğıcların müqayisəsi: cavab jurnaldan hesablanır
    const chip = text => [...p.side.querySelectorAll(".lab-chip")].find(b => b.textContent === text);
    chip("Fərq yoxdur").click();
    assert.ok(!p.log.done.includes("plus-plus"), "5 + 5 işləmədən əvvəl cavab qəbul olunmur");
    p.button("Yeni başlanğıc").click();
    for (let i = 0; i < 6; i++) auto();
    chip("k-orta++").click();
    for (let i = 0; i < 6; i++) auto();
    const want = M.compareInits(p.inst.save().log).answer;
    [...p.side.querySelectorAll(".lab-chip")].filter(b => b.textContent === {rand: "Təsadüfi", pp: "k-orta++", same: "Fərq yoxdur"}[want]).at(-1).click();   // sual çipi (sonuncu)
    assert.ok(p.log.done.includes("plus-plus"));
    // 4) dirsək
    chip("Müxtəlif sıxlıq").click();
    chip("3").click();
    assert.ok(!p.log.done.includes("elbow"), "əyri tam deyil");
    for (let k = 1; k <= 6; k++) { p.slider("Klaster sayı (k)", k); auto(); }
    chip("4").click();
    assert.ok(!p.log.done.includes("elbow"));
    chip("3").click();
    assert.ok(p.log.done.includes("elbow"));
    // 5) halqa
    chip("Halqa").click();
    p.slider("Klaster sayı (k)", 6); auto();
    assert.ok(!p.log.done.includes("ring"), "əvvəlcə k = 2 ilə uğursuzluq görülməlidir");
    p.slider("Klaster sayı (k)", 2); auto();
    p.slider("Klaster sayı (k)", 7); auto(); auto();
    assert.ok(p.log.done.includes("ring"));
    // 6) öz buludu
    chip("Ayrı buludlar").click();
    p.side.querySelector(".lab-toggle").click();
    for (let i = 0; i < 14; i++) p.plane.onPointerDown({x: P.px(5 + (i % 4) * 0.15), y: P.py(5.2 + Math.floor(i / 4) * 0.15)}).up({x: P.px(5 + (i % 4) * 0.15), y: P.py(5.2 + Math.floor(i / 4) * 0.15)});
    p.slider("Klaster sayı (k)", 4); auto();
    assert.ok(!p.log.done.includes("own-cluster"), "k artırılmayıb");
    p.slider("Klaster sayı (k)", 5); for (let i = 0; i < 4 && !p.log.done.includes("own-cluster"); i++) auto();
    assert.equal(p.log.done.length, 6, p.log.done.join(","));

    // saxla → bərpa: istisna yoxdur, tapşırıqlar özbaşına bağlanmır
    const q = mount(JSON.parse(JSON.stringify(p.inst.save())));
    q.frame(3);
    assert.deepEqual(q.log.done, []);
    assert.equal(q.inst.save().extra.length, 14);
    q.inst.reset(); q.frame(2);
    assert.equal(q.inst.save().k, 3);
    mount({ds: "yox", k: "x", extra: [[1], null, [2, 3]], cents: "?", log: [{}], elbow: 5}).frame(2);
});
