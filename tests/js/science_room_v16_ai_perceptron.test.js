"use strict";
// «Süni intellekt» otağı · Neyron şəbəkə meydançası: irəli keçid, geri yayılma (ədədi qradiyentlə tutuşdurulur), dağılma
// və «ilkin vəziyyət heç bir tapşırığı bağlamır, düzgün həll bağlayır» (saxta səhnə ilə tam mount).
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, M, U, meta, kit;

before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-ai-perceptron-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["kit", "experiments"]) {
        fs.mkdirSync(path.join(tmp, dir));
        for (const f of fs.readdirSync(path.join(ROOM, dir))) if (dir === "kit" || f.startsWith("ai_")) fs.copyFileSync(path.join(ROOM, dir, f), path.join(tmp, dir, f));
    }
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: fn => setTimeout(fn, 0), cancelAnimationFrame: clearTimeout});
    dom.window.HTMLCanvasElement.prototype.getContext = fake2d;
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/ai_perceptron_model.js"); U = await load("experiments/ai_util.js");
    meta = (await load("experiments/ai_perceptron.js")).default; kit = (await load("kit/index.js")).kit;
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

test("seeded data and seeded weights are reproducible; classes are balanced", () => {
    for (const id of Object.keys(M.DATASETS)) {
        const a = M.makeData(id);
        assert.deepEqual(a, M.makeData(id));
        assert.equal(a.length, M.N); assert.equal(a.filter(d => d[2]).length, M.N / 2);
        assert.ok(a.every(d => Math.abs(d[0]) < 1 && Math.abs(d[1]) < 1), id);
    }
    assert.deepEqual(M.createNet([4, 3], "tanh", 7), M.createNet([4, 3], "tanh", 7));
    assert.notDeepEqual(M.createNet([4], "tanh", 7).W, M.createNet([4], "tanh", 8).W);
    const net = M.createNet([9, 2, 5], "yox", 1);
    assert.deepEqual(net.sizes, [2, 6, 2, 1], "ən çoxu 2 gizli qat, hərəsində ən çoxu 6 neyron"); assert.equal(net.act, "tanh");
    assert.equal(M.paramCount(net), 6 * 3 + 2 * 7 + 3); assert.equal(M.paramCount(M.createNet([])), 3);
});

test("forward pass of a hand-made network", () => {
    const one = {sizes: [2, 1], act: "tanh", W: [[[2, -1]]], B: [[0.5]], steps: 0};
    near(M.predict(one, 1, 1), 1 / (1 + Math.exp(-1.5)));
    near(M.predict(one, 0, 0.5), 0.5);
    const two = {sizes: [2, 2, 1], act: "relu", W: [[[1, 0], [0, -1]], [[1, 2]]], B: [[0, 0], [-1]], steps: 0};
    assert.deepEqual(M.forward(two, 0.5, 0.25)[1], [0.5, 0]);                 // ReLU mənfini kəsir
    near(M.predict(two, 0.5, -0.5), 1 / (1 + Math.exp(-0.5)));                // 0,5 + 2·0,5 − 1
    near(M.unit(two, 0.5, -0.5, 1, 1), 0.5);
    near(M.loss(one, [[0, 0.5, 1], [0, 0.5, 0]]), Math.log(2));
    assert.equal(M.accuracy(one, [[1, 1, 1], [-1, 0, 0], [1, 1, 0]]), 2 / 3);
});

test("backprop equals the numerical gradient for every activation and depth", () => {
    for (const act of Object.keys(M.ACTS)) for (const hidden of [[], [3], [6], [4, 3], [6, 6]]) for (const ds of ["xor", "spiral"]) {
        const net = M.createNet(hidden, act, 5), data = M.makeData(ds);
        M.train(net, data, 0.1, 3);                                              // başlanğıcdan bir az kənarda
        // ReLU-nun sınıq nöqtəsində sonlu fərq yanılır: orada addım daha kiçik götürülür ki, heç bir nöqtə sınığı keçməsin.
        const g = M.grad(net, data), n = M.numGrad(net, data, act === "relu" ? 1e-8 : 1e-5);
        let err = 0, size = 0;
        g.W.forEach((l, a) => l.forEach((r, b) => r.forEach((v, c) => { err = Math.max(err, Math.abs(v - n.W[a][b][c])); size = Math.max(size, Math.abs(v)); })));
        g.B.forEach((l, a) => l.forEach((v, b) => { err = Math.max(err, Math.abs(v - n.B[a][b])); }));
        assert.ok(err < (act === "relu" ? 1e-6 : 1e-7), `${act} ${JSON.stringify(hidden)} ${ds}: xəta ${err}`);
        assert.ok(size > 1e-4, "qradiyent sıfır deyil");
        near(g.loss, M.loss(net, data), 1e-12);
    }
});

test("a small step lowers the loss; a single neuron learns the line but never XOR", () => {
    for (const ds of Object.keys(M.DATASETS)) { const net = M.createNet([4], "tanh", 2), data = M.makeData(ds), before = M.loss(net, data); M.step(net, data, 0.05); assert.ok(M.loss(net, data) < before, ds); assert.equal(net.steps, 1); }
    const lin = M.makeData("linear"), xor = M.makeData("xor");
    for (const seed of [1, 2, 3, 4]) {
        assert.ok(M.train(M.createNet([], "tanh", seed), lin, 1, 100).acc >= M.GOAL.linear);
        assert.ok(M.train(M.createNet([], "tanh", seed), xor, 1, 600).acc < 0.7);
        assert.ok(M.train(M.createNet([4], "tanh", seed), xor, 1, 400).acc >= M.GOAL.xor);
    }
    assert.ok(M.train(M.createNet([], "tanh", 1), lin, 0.03, 100).acc < M.GOAL.linear, "ilkin sürət 100 addıma bəs etmir");
});

test("circle needs three hidden neurons, the spiral yields to two hidden layers", () => {
    const circle = M.makeData("circle"), spiral = M.makeData("spiral");
    for (const seed of [1, 2, 3]) {
        assert.ok(M.train(M.createNet([2], "tanh", seed), circle, 3, 1500).acc < M.GOAL.circle, "iki neyron dairəni qapaya bilmir");
        assert.ok(M.train(M.createNet([3], "tanh", seed), circle, 3, 700).acc >= M.GOAL.circle);
    }
    assert.ok(M.train(M.createNet([], "tanh", 1), spiral, 1, 800).acc < 0.75);
    assert.ok(M.train(M.createNet([6, 6], "tanh", 1), spiral, 1, 1500).acc >= M.GOAL.spiral);
});

test("too large a learning rate diverges, a moderate one does not", () => {
    const calmRun = [0.7, 0.6, 0.5, 0.4, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3];
    assert.equal(M.diverged([]), false); assert.equal(M.diverged(calmRun), false);
    assert.equal(M.diverged([...calmRun, 6, 0.3, 0.3]), false, "tək sıçrayış dağılma deyil");
    assert.equal(M.diverged([0.7, 0.3, 2, 3, 2, 3, 2, 3, 2, 3]), true); assert.equal(M.diverged([0.7, NaN]), true);
    assert.equal(M.diverged([1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5]), false, "əvvəldən pis olan itki böyüməyib");
    for (const ds of ["xor", "circle", "spiral"]) for (const act of Object.keys(M.ACTS)) {
        const data = M.makeData(ds), wild = M.createNet([4], act, 1), calm = M.createNet([4], act, 1), hw = [], hc = [];
        let blew = false;
        for (let i = 0; i < 60 && !blew; i++) { hw.push(M.step(wild, data, M.LR_MAX)); blew = M.diverged(hw) || !M.finite(wild); }
        assert.ok(blew, `${ds} ${act}: η = ${M.LR_MAX} dağılmalıdır`);
        for (let i = 0; i < 300; i++) { hc.push(M.step(calm, data, 0.3)); assert.ok(!M.diverged(hc), `${ds} ${act}: η = 0,3 dağılmamalıdır`); }
        assert.ok(M.finite(calm) && M.maxWeight(calm) < 50);
    }
});

test("contract: six tasks, each id is completed somewhere in the sources", () => {
    assert.equal(meta.id, "ai_perceptron"); assert.equal(meta.tasks.length, 6); assert.equal(typeof meta.mount, "function");
    const src = fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("ai_perceptron")).map(f => fs.readFileSync(path.join(ROOM, "experiments", f), "utf8")).join("\n");
    for (const t of meta.tasks) assert.ok((src.match(new RegExp(`["']${t.id}["']`, "g")) || []).length >= 2, t.id);
    assert.doesNotMatch(src, /\btest\b/i);
});

test("mounted: the initial state closes nothing; real solutions close every task", () => {
    const p = mount();
    p.frame(5);
    assert.deepEqual(p.log.done, []);
    const chip = text => [...p.side.querySelectorAll(".lab-chip")].find(b => b.textContent === text) || assert.fail("çip yoxdur: " + text);
    const lr = v => p.slider("Öyrənmə sürəti (η)", Math.log10(v));
    const playing = () => p.side.querySelector(".lab-btn.is-primary").textContent === "Dayandır";
    const learn = frames => { if (!playing()) p.button("Öyrət").click(); p.frame(frames); if (playing()) p.button("Dayandır").click(); };
    const fresh = () => p.button("Çəkiləri sıfırla").click();
    // ilkin sürətlə (0,03) 100 addım bəs etmir, 100-dən sonra isə tapşırıq daha sayılmır
    learn(60);
    assert.deepEqual(p.log.done, []);
    assert.ok(p.inst.save().net.steps >= 200);
    // 1) xətti: sürəti artır
    fresh(); lr(1); learn(12);
    assert.deepEqual(p.log.done, ["linear"]);
    // 2) XOR tək neyronla alınmır
    chip("XOR").click(); learn(70);
    assert.ok(!p.log.done.includes("xor-fail"), "300 addım keçməyib");
    learn(10);
    assert.deepEqual(p.log.done, ["linear", "xor-fail"]);
    // 3) gizli qat həll edir
    chip("1").click(); learn(60);
    assert.deepEqual(p.log.done, ["linear", "xor-fail", "xor-solve"]);
    // 4) dairə: 2 neyron bəs etmir, 3 bəs edir
    chip("Dairə").click(); p.slider("1-ci gizli qatda neyron", 2); lr(3); learn(200);
    assert.ok(!p.log.done.includes("circle-min"));
    p.slider("1-ci gizli qatda neyron", 3); learn(200);
    assert.ok(p.log.done.includes("circle-min"));
    // 5) dağılma və bərpa
    fresh(); lr(30); p.button("Öyrət").click(); p.frame(20);
    assert.ok(/dağıldı/.test(p.log.toasts.join("|")) && !playing(), "η = 30 ilə öyrətmə dağılır və dayanır");
    p.button("Bir addım").click(); p.button("Öyrət").click(); p.frame(3);
    assert.ok(!playing() && !p.log.done.includes("diverge"), "dağılmış şəbəkə öyrədilmir");
    fresh(); lr(3); learn(250);
    assert.ok(p.log.done.includes("diverge"));
    // 6) spiral: iki gizli qat
    chip("Spiral").click(); chip("2").click(); p.slider("1-ci gizli qatda neyron", 6); p.slider("2-ci gizli qatda neyron", 6); p.slider("Kadr başına addım", 12); lr(1);
    learn(40);
    assert.ok(!p.log.done.includes("spiral"), "480 addım bəs etmir");
    learn(260);
    assert.equal(p.log.done.length, 6, p.log.done.join(","));
    // neyrona toxunuş: onun səthi açılır, istisna yoxdur
    const node = p.stage.objects.find(o => o.onClick), spot = {x: 676 + 20 + 24 + 14 + (460 - 76) / 3, y: 76 + 150 - 2.5 * 48};
    assert.ok(node.hit(spot), "1-ci gizli qatın ilk neyronu"); node.onClick(spot); p.frame(2);
    for (const a of ["Sigmoid", "ReLU"]) { chip(a).click(); learn(5); }

    const q = mount(JSON.parse(JSON.stringify(p.inst.save())));
    q.frame(3);
    assert.deepEqual(q.log.done, []);
    assert.deepEqual(q.inst.save().net, p.inst.save().net);
    q.inst.reset(); q.frame(2);
    assert.equal(q.inst.save().layers, 0);
    mount({ds: "xor", layers: 2, h: [3, "x"], net: {W: [[[1, 2]]], B: [[0]]}, lr: -4, rows: 5}).frame(2);
    mount({layers: 0, net: {W: [[[1, NaN]]], B: [[0]]}}).frame(2);
});
