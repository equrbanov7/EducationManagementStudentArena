"use strict";
// «Sosiometriya» (Sosial iş otağı): sorğunun riyaziyyatı, statuslar, birlik indeksi, müdaxilənin təsiri və tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let M, E, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-soc-gram-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["experiments", "kit"]) fs.mkdirSync(path.join(tmp, dir));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("soc_sociogram"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    for (const f of ["fx.js", "draw.js"]) fs.copyFileSync(path.join(ROOM, "kit", f), path.join(tmp, "kit", f));
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/soc_sociogram_model.js"); E = (await load("experiments/soc_sociogram.js")).default;
    kit = {fx: await load("kit/fx.js"), draw: await load("kit/draw.js"), fmt: (v, d) => (typeof v === "number" ? v.toFixed(d ?? 0).replace(".", ",") : String(v))};
});
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

/** Saxta qabıq: panel idarələri etiketlə yazılır, səhnənin qarmaqları və obyektləri toplanır, kətan Proxy-dir. */
function shell(saved) {
    const any = () => new Proxy(function () {}, {get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any()), apply: () => any(), set: () => true});
    const ui = {buttons: {}, sliders: {}, chips: {}, toggles: {}, read: {}, done: [], toasts: [], hooks: {update: [], background: [], overlay: []}, objects: []};
    const panel = () => ({
        section: panel, row: panel, note: () => ({set() {}}), legend: () => ({}), readouts: () => ({set: (id, v) => { ui.read[id] = v; }}),
        button: o => { ui.buttons[o.label] = o; return {setLabel() {}, disable() {}}; }, slider: o => { ui.sliders[o.label] = o; return {set() {}, get: () => 0, disable() {}}; },
        chips: o => { ui.chips[o.label] = o; return {set() {}, get: () => 0}; }, toggle: o => { ui.toggles[o.label] = o; return {set() {}, get: () => false}; },
        chart: () => ({set() {}, guides() {}}), table: () => ({add() {}, clear() {}, rows: () => [], load() {}}),
    });
    const stage = {W: 1200, H: 720, time: 0, pointer: {x: 0, y: 0}, on: (k, fn) => ui.hooks[k].push(fn), add: o => (ui.objects.push(o), o), remove() {}, tween: (target, to) => { Object.assign(target, to); return Promise.resolve(); }, shake() {}, changed() {}};
    const ctx = {stage, kit, saved, side: panel(), bottom: panel(), changed() {}, toast: text => ui.toasts.push(text), hint() {}, announce() {}, complete: id => { if (!ui.done.includes(id)) ui.done.push(id); }, sound: {play() {}}};
    ui.inst = E.mount(ctx); ui.stage = stage;
    ui.frames = (n = 3) => { const g = any(); for (let k = 0; k < n; k++) { stage.time += 0.016; ui.hooks.update.forEach(fn => fn(0.016, 0.016)); ui.objects.forEach(o => o.update?.(0.016, stage, 0.016)); ui.hooks.background.forEach(fn => fn(g, stage)); ui.objects.forEach(o => o.draw?.(g, stage, {})); ui.hooks.overlay.forEach(fn => fn(g, stage)); } };
    ui.tap = p => { const o = ui.objects.find(x => x.onPointerDown && x.hit(p)); assert.ok(o, "toxunulan yerdə obyekt yoxdur"); o.onPointerDown(p).up(p); };
    ui.dragTo = (a, b) => { const o = ui.objects.find(x => x.onPointerDown && x.hit(a)), h = o.onPointerDown(a); h.move({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}); h.move(b); h.up(b); };
    return ui;
}
/** Bütün masalarda ortaq maraq bağlarını artıran plan (insanın da izlədiyi qayda). */
function linkPlan(cls) { let seats = cls.seats0.slice(), best = M.links(cls, seats).count, better = true; while (better) { better = false; for (let a = 0; a < M.N; a++) for (let b = a + 1; b < M.N; b++) { const s = M.swap(seats, a, b), v = M.links(cls, s).count; if (v > best) { best = v; seats = s; better = true; } } } return seats; }
/** Tək yerdəyişmə ilə təcrid olunmuşları ən çox azaldan plan. */
function bestSwap(cls) { let best = null; for (let a = 0; a < M.N; a++) for (let b = a + 1; b < M.N; b++) { const s = M.swap(cls.seats0, a, b), n = M.stats(M.survey(cls, [cls.seats0, s])).isolates.length; if (!best || n < best.n) best = {n, s, a, b}; } return best; }

test("sorğu: hər şagird özündən başqa 3 müxtəlif nəfəri seçir, toxum eyni nəticəni verir", () => {
    const cls = M.createClass(2033), S = M.survey(cls, [cls.seats0]), again = M.survey(M.createClass(2033), [cls.seats0]);
    assert.deepEqual(S, again); assert.equal(S.pos.length, M.N);
    S.pos.forEach((list, i) => { assert.equal(new Set(list).size, M.PICKS); assert.ok(!list.includes(i) && S.neg[i] !== i && !list.includes(S.neg[i])); });
});
test("göstəricilər: alınan seçimlərin cəmi N·d, qarşılıqlı cütlər və birlik indeksi əl hesabı ilə eynidir", () => {
    const cls = M.createClass(2033), S = M.survey(cls, [cls.seats0]), T = M.stats(S);
    assert.equal(T.rp.reduce((a, b) => a + b, 0), M.N * M.PICKS); assert.equal(T.rn.reduce((a, b) => a + b, 0), S.neg.filter(j => j >= 0).length);
    let pairs = 0; for (let i = 0; i < M.N; i++) for (let j = i + 1; j < M.N; j++) if (S.pos[i].includes(j) && S.pos[j].includes(i)) pairs++;
    assert.equal(T.pairs.length, pairs); near(T.cohesion, pairs / 36); near(M.cohesionOf(18), 0.5); near(T.status[3], T.rp[3] / 23);
    for (const i of T.isolates) assert.equal(T.rp[i], 0); for (const i of T.stars) assert.ok(T.rp[i] >= M.STAR); for (const i of T.rejected) assert.ok(T.rn[i] >= M.REJECT && T.rn[i] > T.rp[i]);
    for (const c of T.cliques) { assert.ok(c.length >= 3); for (const i of c) assert.ok(T.pairs.some(([a, b]) => (a === i && c.includes(b)) || (b === i && c.includes(a)))); }
});
test("əl ilə qurulmuş sorğu: ulduz, təcrid olunmuş, rədd edilən və qruplaşma düzgün tanınır", () => {
    const pos = Array.from({length: M.N}, (_, i) => [0, 1, 2].filter(j => j !== i).concat(i < 3 ? [3] : []).slice(0, 3)), neg = Array(M.N).fill(-1); [5, 6, 7, 8].forEach(i => { neg[i] = 23; });
    const T = M.stats({pos, neg}); assert.deepEqual(T.stars, [0, 1, 2]); assert.deepEqual(T.rejected, [23]); assert.equal(T.kind[3], "accepted"); assert.equal(T.isolates.length, 19); assert.deepEqual(T.cliques, [[0, 1, 2, 3]]); assert.equal(T.pairs.length, 6);
    assert.deepEqual(M.judge([0, 1], T.stars), {ok: false, extra: 0, missing: 1}); assert.ok(M.judge([2, 1, 0], T.stars).ok); assert.ok(M.cliqueOk([3, 2, 0, 1], T) && !M.cliqueOk([0, 1, 2], T)); assert.ok(M.cohesionAnswer(6, 17, T) && !M.cohesionAnswer(6, 12, T) && !M.cohesionAnswer(5, 17, T));
});
test("oturma planı: yerdəyişmə permutasiyanı saxlayır, pozulmuş plan qəbul edilmir, bağlar sayılır", () => {
    const cls = M.createClass(2033), s = M.swap(cls.seats0, 0, 23); assert.equal(new Set(s).size, M.N); assert.ok(M.movedCount(cls.seats0, s) === 0 || M.movedCount(cls.seats0, s) === 2);
    for (const bad of [null, [1, 2], Array(24).fill(0), "x"]) assert.deepEqual(M.cleanSeats(bad, cls.seats0), cls.seats0);
    const L = M.links(cls, cls.seats0); assert.ok(L.count >= 0 && L.count <= 36); for (const i of L.alone) assert.ok(M.mates(cls.seats0, i).every(j => M.shared(cls, i, j) === 0));
});
test("müdaxilə: plan dəyişməyəndə sorğu dəyişmir, ortaq marağı olanları bir masaya yığmaq təcridi aradan qaldırır", () => {
    for (const seed of M.SEEDS) {
        const cls = M.createClass(seed), first = M.stats(M.survey(cls, [cls.seats0])); assert.ok(M.teachable(cls), `sinif ${seed}`);
        assert.deepEqual(M.survey(cls, [cls.seats0, cls.seats0, cls.seats0]).pos, M.survey(cls, [cls.seats0]).pos);
        assert.ok(first.isolates.length >= 3 && first.stars.length >= 1 && first.rejected.length === 1 && first.cliques[0].length > (first.cliques[1]?.length || 0));
        const plan = linkPlan(cls), after = M.stats(M.survey(cls, [cls.seats0, plan])); assert.ok(M.included(after, 2), `sinif ${seed}: plan təcridi aradan qaldırmır`); assert.ok(!M.included(first, 1));
        const one = bestSwap(cls); assert.ok(M.targeted(M.stats(M.survey(cls, [cls.seats0, one.s])), first, M.movedCount(cls.seats0, one.s)), `sinif ${seed}: nöqtəli müdaxilə`);
        assert.ok(!M.targeted(first, first, 0) && !M.targeted(after, first, M.MOVES + 1));
    }
});
test("yaylı düzülüş düyünləri lövhədən çıxarmır və sakitləşir", () => {
    const cls = M.createClass(2033), S = M.survey(cls, [cls.seats0]), box = {x: 80, y: 96, w: 1040, h: 540}, pos = M.circle(cls.seats0, box); let last = 0;
    for (let k = 0; k < 600; k++) last = M.relax(pos, S, box, 0.016); for (const p of pos) assert.ok(p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h && Number.isFinite(p.x));
    assert.ok(last < 40, `hərəkət ${last}`); const d = (a, b) => Math.hypot(pos[a].x - pos[b].x, pos[a].y - pos[b].y), T = M.stats(S), [a, b] = T.pairs[0]; assert.ok(d(a, b) < 400);
});
test("modul müqaviləsi və ekran: açılışda tapşırıq bağlanmır, pozulmuş yaddaş sındırmır", () => {
    assert.equal(E.id, "soc_sociogram"); assert.ok(E.title && E.goal && typeof E.mount === "function"); assert.equal(E.tasks.length, 6);
    for (const saved of [undefined, null, "zz", {ix: 99, hist: [[1], "q"], seats: 7, marks: {iso: [99, "a"]}, pos: [1, 2], mode: "?", pairs: "x"}]) { const ui = shell(saved); ui.frames(4); ui.chips["Lövhə"].onChange("seats"); ui.frames(2); assert.ok(JSON.stringify(ui.inst.save()).length < 20000); ui.inst.reset(); ui.frames(2); ui.inst.destroy(); assert.deepEqual(ui.done, []); }
});
test("ekran: bütün tapşırıqlar idarələrlə həll olunur, səhv cavablar bağlamır", () => {
    const ui = shell(null), cls = M.createClass(M.SEEDS[0]), S = M.survey(cls, [cls.seats0]), T = M.stats(S), pos = () => ui.inst.save().pos, tapAll = list => list.forEach(i => ui.tap(pos()[i]));
    ui.buttons["İşarələri yoxla"].onClick(); ui.buttons["İndeksi yoxla"].onClick(); assert.deepEqual(ui.done, []);
    // səhv işarə: bir nəfər artıq
    tapAll([...T.isolates, T.stars[0]]); ui.buttons["İşarələri yoxla"].onClick(); assert.deepEqual(ui.done, []); ui.tap(pos()[T.stars[0]]); ui.buttons["İşarələri yoxla"].onClick(); assert.deepEqual(ui.done, ["isolated"]);
    ui.chips["Nəyi işarələyirəm"].onChange("star"); tapAll(T.stars); ui.buttons["İşarələri yoxla"].onClick(); assert.ok(!ui.done.includes("stars"));
    ui.chips["Nəyi işarələyirəm"].onChange("rej"); tapAll(T.rejected); ui.buttons["İşarələri yoxla"].onClick(); assert.ok(ui.done.includes("stars"));
    ui.chips["Nəyi işarələyirəm"].onChange("clique"); tapAll(T.cliques[0].slice(1)); ui.buttons["İşarələri yoxla"].onClick(); assert.ok(!ui.done.includes("clique")); ui.tap(pos()[T.cliques[0][0]]); ui.buttons["İşarələri yoxla"].onClick(); assert.ok(ui.done.includes("clique"));
    ui.sliders["Qarşılıqlı cütlərin sayı"].onInput(T.pairs.length); ui.sliders["Birlik indeksi"].onInput(Math.round(100 * T.cohesion) + 5); ui.buttons["İndeksi yoxla"].onClick(); assert.ok(!ui.done.includes("cohesion"));
    ui.sliders["Birlik indeksi"].onInput(Math.round(100 * T.cohesion)); ui.buttons["İndeksi yoxla"].onClick(); assert.ok(ui.done.includes("cohesion"));
    // plan dəyişmədən sorğu: müdaxilə tapşırıqları bağlanmır
    ui.buttons["Növbəti sorğu"].onClick(); assert.ok(!ui.done.includes("targeted") && !ui.done.includes("include")); ui.buttons["İlk sorğuya qayıt"].onClick();
    // nöqtəli müdaxilə: oturma planında bir yerdəyişmə (sürükləmə ilə)
    const scene = {seat: s => ({x: 240 + (Math.floor(s / 4) % 3) * 360 + (s % 4 % 2 ? 96 : -96), y: 280 + Math.floor(Math.floor(s / 4) / 3) * 250 + (s % 4 < 2 ? -58 : 58)})};
    ui.chips["Lövhə"].onChange("seats"); const one = bestSwap(cls); ui.dragTo(scene.seat(cls.seats0.indexOf(one.a)), scene.seat(cls.seats0.indexOf(one.b))); assert.deepEqual(ui.inst.save().seats, one.s); ui.frames(2);
    ui.buttons["Növbəti sorğu"].onClick(); assert.ok(ui.done.includes("targeted")); ui.frames(2);
    // tam plan: iki toxunuşla yerdəyişmələr
    ui.buttons["İlk sorğuya qayıt"].onClick(); const plan = linkPlan(cls); let cur = ui.inst.save().seats;
    for (let s = 0; s < M.N; s++) if (cur[s] !== plan[s]) { ui.tap(scene.seat(s)); ui.tap(scene.seat(cur.indexOf(plan[s]))); cur = ui.inst.save().seats; }
    assert.deepEqual(cur, plan); ui.buttons["Növbəti sorğu"].onClick(); ui.frames(3); assert.equal(ui.done.length, 6);
    const back = shell(ui.inst.save()); back.frames(2); assert.deepEqual(back.inst.save().hist, ui.inst.save().hist); assert.deepEqual(back.done, []);
});
