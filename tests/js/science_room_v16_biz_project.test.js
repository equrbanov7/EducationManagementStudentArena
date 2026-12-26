"use strict";
// «Layihə qrafiki» (Biznes otağı): kritik yol üsulu, ehtiyat vaxt, işçi həddi, ən ucuz qısaltma, tapşırıqların əlçatanlığı və səhnənin kadrları.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {ROOM, copyTree} = require("./science_room_helper");
let M, E, S, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-biz-project-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit")); fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("biz_project"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/biz_project_model.js"); E = (await load("experiments/biz_project.js")).default; S = await load("experiments/biz_project_scene.js");
    kit = {draw: await load("kit/draw.js"), fx: await load("kit/fx.js"), fmt: (await load("kit/panel.js")).fmt};
});

/** Saxta qabıq: idarələr etiketlə qeydə alınır, kətan — hər çağırışı udan Proxy. */
function shell(saved) {
    const any = () => new Proxy(function () {}, {get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any()), apply: () => any(), set: () => true});
    const reg = {read: {}}, done = [], toasts = [], hooks = {update: [], background: [], overlay: []}, objects = [];
    const ctl = extra => o => { reg[o.label] = o; return {set() {}, get: () => 0, disable() {}, setLabel() {}, message() {}, focus() {}, ...extra}; };
    const panel = {section: () => panel, row: () => panel, note: () => ({set() {}}), legend() {}, slider: ctl(), chips: ctl(), toggle: ctl(), button: ctl(), input: ctl(),
        readouts: () => ({set(id, v) { reg.read[id] = v; }}), chart: () => ({set() {}, add() {}, clear() {}, guides() {}, axes() {}, load() {}, data: () => ({})}), table: () => ({add() {}, clear() {}, rows: () => [], load() {}})};
    const stage = {W: 1200, H: 720, time: 0, dragging: null, pointer: {x: -1, y: -1, inside: false}, on: (k, fn) => hooks[k].push(fn), add: o => (objects.push(o), o), remove() {}, tween: (t, to) => (Object.assign(t, to), Promise.resolve()), shake() {}, changed() {}};
    const ctx = {kit, stage, side: panel, bottom: panel, saved, changed() {}, toast: t => toasts.push(t), hint() {}, announce() {}, complete: id => { if (!done.includes(id)) done.push(id); }, sound: {play() {}}};
    const inst = E.mount(ctx), g = any();
    const frames = (n = 3) => { for (let i = 0; i < n; i++) { stage.time += 0.05; hooks.update.forEach(f => f(0.05, 0.05)); objects.forEach(o => o.update?.(0.05, stage, 0.05)); hooks.background.forEach(f => f(g, stage)); objects.forEach(o => o.draw?.(g, stage, {})); hooks.overlay.forEach(f => f(g, stage)); } };
    const click = p => { const o = objects.slice().reverse().find(q => q.onClick && q.hit?.(p)); assert.ok(o, "kliklənən obyekt yoxdur"); o.onClick(p); };
    return {reg, done, toasts, inst, frames, click, objects, stage};
}
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
/** Zolağı ortasından tutub yeni başlanğıc gününə çəkir. */
function dragBar(sh, id, day) {
    const s = sh.inst.save(), from = {x: S.dayX(s.starts[id] + s.durs[id] / 2), y: S.rowY(id) + 10}, o = sh.objects.slice().reverse().find(q => q.onPointerDown && q.hit?.(from)); assert.ok(o, "zolaq tapılmadı: " + id);
    const h = o.onPointerDown(from); h.move({x: S.dayX(day + s.durs[id] / 2), y: from.y}); h.up();
}

test("CPM əl hesabı ilə: 23 gün, kritik yol A-B-C-F-G-I, ehtiyatlar D 3, E 10, H 9", () => {
    const c = M.cpm(); assert.equal(c.length, 23); assert.deepEqual(c.critical, ["A", "B", "C", "F", "G", "I"]); assert.deepEqual([c.slack.D, c.slack.E, c.slack.H], [3, 10, 9]);
    assert.deepEqual([c.es.F, c.es.G, c.es.I, c.ls.H, c.ls.D, c.ls.E], [15, 18, 22, 16, 6, 13]);
    for (const t of M.TASKS) { assert.equal(c.ef[t.id], c.es[t.id] + t.dur); assert.ok(c.slack[t.id] >= 0); for (const p of t.pred) assert.ok(M.IDS.indexOf(p) < M.IDS.indexOf(t.id), "topoloji sıra"); }
});
test("kritik yol ən uzun zəncirdir (bütün yolların tam seçməsi ilə)", () => {
    const paths = [], walk = (id, len, path) => { const next = M.TASKS.filter(t => t.pred.includes(id)); if (!next.length) paths.push([len, path.join("")]); for (const n of next) walk(n.id, len + n.dur, [...path, n.id]); };
    walk("A", 3, ["A"]); paths.sort((a, b) => b[0] - a[0]); assert.deepEqual(paths[0], [23, "ABCFGI"]); assert.equal(paths.length, 4); assert.equal(paths[1][0], 20);
});
test("qrafik: ardıcıl düzülüş 43 gün, pozuntular, işçi profili", () => {
    const d = M.normalDurs(), s = M.serial(d), c = M.cpm(d); assert.equal(M.finish(s, d), 43); assert.ok(M.valid(s, d)); assert.equal(M.peak(s, d), 4);
    assert.ok(M.valid(c.es, d)); assert.equal(M.finish(c.es, d), 23); assert.equal(M.peak(c.es, d), 9); near(M.profile(c.es, d).reduce((a, b) => a + b, 0), M.TASKS.reduce((a, t) => a + t.dur * t.crew, 0));
    assert.deepEqual(M.violations({...c.es, F: 13}, d), [{task: "F", pred: "C"}]); assert.ok(M.valid(c.ls, d) && M.finish(c.ls, d) === 23);
});
test("işçi həddi: 6 nəfərlə 23 gün mümkün deyil, 24 gün mümkündür", () => {
    const b = M.bestLeveled(M.CREW_LIMIT); assert.equal(b.length, M.LIMIT_GOAL); assert.ok(M.levelDone(b.starts, M.normalDurs())); assert.equal(M.bestLeveled(9).length, 23); assert.equal(M.bestLeveled(7).length, 23);
    assert.ok(!M.levelDone(M.cpm().es, M.normalDurs()) && !M.levelDone(M.serial(), M.normalDurs()));
});
test("qısaltma: 19 günün ən ucuz yolu 1 100 ₼-dır (C üç gün, G bir gün); kritik olmayan işə pul boşa gedir", () => {
    const b = M.cheapestCrash(M.CRASH_GOAL); assert.equal(b.cost, M.CRASH_BUDGET); assert.deepEqual([b.durs.C, b.durs.G], [5, 3]); assert.equal(M.cheapestCrash(20).cost, 750); assert.equal(M.cheapestCrash(23).cost, 0);
    const d = {...M.normalDurs(), E: 3, H: 4}; assert.equal(M.cpm(d).length, 23); assert.equal(M.crashCost(d), 400);
    assert.ok(M.crashDone(M.cpm(b.durs).es, b.durs)); assert.ok(!M.crashDone(M.cpm().es, M.normalDurs())); const greedy = {...M.normalDurs(), C: 5, A: 2}; assert.equal(M.cpm(greedy).length, 19); assert.ok(!M.crashDone(M.cpm(greedy).es, greedy), "bahalı yol büdcəni keçir");
    assert.equal(M.cheapestCrash(10), null);
});
test("gecikmə: D-nin 3 günlük ehtiyatı 4 günün üçünü udur; yaddaş təmizlənir", () => {
    assert.equal(M.delayed(M.normalDurs(), "D", 4), 24); assert.equal(M.delayed(M.normalDurs(), "D", 3), 23); assert.equal(M.delayed(M.normalDurs(), "C", 2), 25);
    const d = M.cleanDurs({A: -5, C: 99, G: "x", zz: 1}); assert.deepEqual([d.A, d.C, d.G], [2, 8, 4]); const s = M.cleanStarts({A: 1e9, B: -3, C: 2.4}, d); assert.deepEqual([s.A, s.B, s.C], [M.HORIZON - 2, 0, 2]); assert.equal(s.D, M.serial(d).D);
});
test("tapşırıqlar: açılışda heç biri bağlanmır, sürükləmə və hesab altısını da bağlayır", () => {
    const sh = shell(null); sh.frames(); assert.deepEqual(sh.done, []); const c = M.cpm();
    sh.reg["Kritik yolu yoxla"].onClick(); sh.reg["Ən erkənə sıx"].onClick(); assert.deepEqual(sh.done, []); assert.equal(sh.inst.save().starts.I, 42, "düymə hələ bağlıdır");
    for (const id of M.IDS) { dragBar(sh, id, c.es[id]); sh.frames(1); } assert.deepEqual(sh.inst.save().starts, c.es); assert.deepEqual(sh.done, ["erken-plan"]);
    for (const id of ["A", "B", "C", "D"]) sh.click({x: S.NODE.at[id][0], y: S.NODE.at[id][1]}); sh.reg["Kritik yolu yoxla"].onClick(); assert.equal(sh.done.length, 1);
    sh.click({x: S.NODE.at.D[0], y: S.NODE.at.D[1]}); for (const id of ["F", "G", "I"]) sh.click({x: S.NODE.at[id][0] + 20, y: S.NODE.at[id][1] - 10}); sh.reg["Kritik yolu yoxla"].onClick(); assert.deepEqual(sh.done.slice(1), ["kritik-yol"]); sh.frames();
    dragBar(sh, "H", 14); assert.equal(sh.done.length, 2); dragBar(sh, "H", 16); assert.deepEqual(sh.done.slice(2), ["gec-baslangic"]);
    const lv = M.bestLeveled().starts; for (const id of M.IDS.slice().reverse()) dragBar(sh, id, lv[id]); assert.deepEqual(sh.done.slice(3), ["resurs-heddi"]); sh.frames();
    sh.reg["Ən erkənə sıx"].onClick(); sh.reg["Seçilmiş iş"].onChange("E"); sh.reg["Qısalt: −1 gün"].onClick(); assert.equal(sh.inst.save().durs.E, 4); sh.reg["Uzat: +1 gün"].onClick(); sh.reg["Uzat: +1 gün"].onClick(); assert.equal(sh.inst.save().durs.E, 5);
    sh.reg["Seçilmiş iş"].onChange("C"); for (let i = 0; i < 4; i++) sh.reg["Qısalt: −1 gün"].onClick(); assert.equal(sh.inst.save().durs.C, 5); sh.reg["Seçilmiş iş"].onChange("G"); sh.reg["Qısalt: −1 gün"].onClick(); assert.equal(sh.done.length, 4, "zolaqlar hələ köhnə yerdədir");
    sh.reg["Ən erkənə sıx"].onClick(); assert.deepEqual(sh.done.slice(4), ["qisalt"]); sh.frames();
    const ask = sh.reg[Object.keys(sh.reg).find(k => k.startsWith("D 4 gün"))].onSubmit; ask("19"); ask("gün"); assert.equal(sh.done.length, 5); ask(String(M.delayed(sh.inst.save().durs, "D", 4))); assert.deepEqual(sh.done.slice(5), ["gecikme"]);
    const again = shell(JSON.parse(JSON.stringify(sh.inst.save()))); again.frames(); assert.deepEqual(again.inst.save(), sh.inst.save()); assert.deepEqual(again.done, []);
});
test("başlanğıc sürgüsü də işləyir; pozulmuş yaddaş sındırmır; sıfırlama ardıcıl düzülüşə qaytarır", () => {
    const sh = shell(null); sh.reg["Seçilmiş iş"].onChange("B"); sh.reg["Başlanğıc günü"].onInput(1); sh.frames(); assert.equal(sh.inst.save().starts.B, 1); assert.deepEqual(M.violations(sh.inst.save().starts, M.normalDurs()), [{task: "B", pred: "A"}]);
    sh.click({x: 60, y: S.rowY("F") + 10}); assert.equal(sh.inst.save().sel, "F");
    for (const bad of ["zzz", 5, {durs: {A: "q"}, starts: {A: -9, I: 1e9}, marks: ["A", "A", "Z", 4], sel: "Q"}, {durs: null, starts: 7, marks: "A"}]) {
        const b = shell(bad); b.frames(); assert.deepEqual(b.done, []); b.inst.reset(); b.frames(1); assert.deepEqual(b.inst.save().starts, M.serial()); assert.deepEqual(b.inst.save().marks, []); b.inst.destroy();
    }
});
