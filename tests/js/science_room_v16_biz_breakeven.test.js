"use strict";
// «Zərərsizlik nöqtəsi» (Biznes otağı): CVP düsturları, toxumlu ay, cavabların yoxlanması, tapşırıqların əlçatanlığı və səhnənin kadrları.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {ROOM, copyTree} = require("./science_room_helper");
let M, E, S, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-biz-breakeven-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit")); fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("biz_breakeven"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/biz_breakeven_model.js"); E = (await load("experiments/biz_breakeven.js")).default; S = await load("experiments/biz_breakeven_scene.js");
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
const drag = (sh, from, to) => { const o = sh.objects.slice().reverse().find(q => q.onPointerDown && q.hit?.(from)); assert.ok(o, "tutulan obyekt yoxdur"); const h = o.onPointerDown(from); h.move?.(to); h.up?.(to); };

test("CVP əl hesabı ilə: marja 1,80, zərərsizlik 3 333 ədəd / 10 000 ₼, hədəf və təhlükəsizlik marjası", () => {
    const o = M.clean({}), c = M.cvp(o); near(c.cm, 1.8); near(c.ratio, 0.6); near(c.bepUnits, 6000 / 1.8); near(c.bepRevenue, 10000, 1e-6);
    near(M.profitAt(o, c.bepUnits), 0, 1e-6); near(M.targetUnits(o, 3000), 5000); near(M.targetRevenue(o, 3000), 15000, 1e-6); near(M.profitAt(o, M.targetUnits(o, 3000)), 3000, 1e-6);
    near(M.safety(o, 4000), (4000 - 6000 / 1.8) / 4000); near(M.leverage(o, 5000), 9000 / 3000); assert.equal(M.cvp(M.clean({p: 2, v: 2.5})).bepUnits, Infinity);
});
test("iki məhsul: ölçülmüş orta marja; maşın: laqeydlik nöqtəsində mənfəətlər bərabərdir", () => {
    const o = M.clean({mix: true, share: 0.7}), c = M.cvp(o); near(c.cm, 0.7 * 1.8 + 0.3 * 3); near(c.bepUnits, 6000 / 2.16); near(c.bepCoffee, 0.7 * 6000 / 2.16);
    near(M.profitAt(o, c.bepUnits), 0, 1e-6); assert.ok(M.cvp(M.clean({mix: true, share: 0.5})).bepUnits < c.bepUnits, "marjası böyük məhsulun payı artanda nöqtə aşağı düşür");
    const q = M.indifference(), a = M.clean({}), b = M.clean({machine: true}); near(q, 3750); near(M.profitAt(a, q), M.profitAt(b, q), 1e-6); assert.ok(M.profitAt(b, q + 500) > M.profitAt(a, q + 500) && M.profitAt(b, q - 500) < M.profitAt(a, q - 500));
});
test("simulyasiya toxumludur, gözlənilənə yaxındır və hesabları düz yığır", () => {
    const o = M.clean({p: 3.8}), a = M.simulate(o, 5), b = M.simulate(o, 5); assert.deepEqual(a, b); assert.notDeepEqual(M.simulate(o, 6).days, a.days); assert.equal(a.days.length, M.DAYS);
    near(a.q, a.days.reduce((x, y) => x + y, 0)); near(a.profit, a.revenue - a.varCost - o.F, 1e-6); near(a.cum.at(-1), a.profit, 1e-6); assert.ok(a.cum[a.bepDay - 1] >= 0 && a.cum[a.bepDay - 2] < 0);
    let sum = 0; for (let s = 1; s <= 200; s++) sum += M.simulate(o, s).q; near(sum / 200, M.expected(o).q, M.expected(o).q * 0.01);
    const m = M.simulate(M.clean({mix: true, share: 0.6}), 3); assert.equal(m.coffee + m.pastry, m.q); assert.ok(!m.std); assert.equal(M.simulate(M.clean({p: 6}), 1).bepDay, 0);
});
test("parametrlər hədlərə salınır; rəqəm mətni oxunur; dəqiqlik hədləri", () => {
    const o = M.clean({p: 99, v: -3, F: "x", share: 7, mix: 1}); assert.deepEqual([o.p, o.v, o.F, o.share, o.mix, o.machine], [6, 0.6, 3000, 0.95, false, false]); assert.deepEqual(M.clean(null), M.clean({}));
    near(M.parseNum("3 333"), 3333); near(M.parseNum("21,5 %"), 21.5); assert.ok(Number.isNaN(M.parseNum("çox")));
    assert.ok(M.closeRel(3300, 3333.3) && !M.closeRel(3290, 3333.3) && M.closeAbs(20.6, 21.5) && !M.closeAbs(19, 21.5) && !M.closeRel(NaN, 5));
});
test("tapşırıq hədləri: standart qiymət ayı qazandırmır, ən yaxşı qiymət qazandırır", () => {
    const best = M.bestPrice(); assert.ok(best > 3.5 && best < 4.2); assert.ok(M.expected(M.clean({})).profit < M.PROFIT_GOAL);
    for (let s = 1; s <= 30; s++) { assert.ok(!M.monthWon(M.simulate(M.clean({}), s)), `toxum ${s}`); assert.ok(M.monthWon(M.simulate(M.clean({p: best}), s)), `toxum ${s}`); }
    assert.ok(!M.monthWon(M.simulate(M.clean({p: best, F: 3000}), 1)), "xərci azaltmaq sayılmır"); assert.ok(!M.monthWon(null));
    assert.ok(M.machineFound(M.clean({machine: true}), 3750) && M.machineFound(M.clean({machine: true}), 3800) && !M.machineFound(M.clean({machine: true}), 3850) && !M.machineFound(M.clean({}), 3750));
});
test("tapşırıqlar: açılışda heç biri bağlanmır, hesablama və hərəkətlər altısını da bağlayır", () => {
    const sh = shell(null); sh.frames(); assert.deepEqual(sh.done, []);
    const I = k => sh.reg[k].onSubmit, set = (k, v) => sh.reg[k].onInput(v);
    I("Təhlükəsizlik marjası, %")("20"); I("Zərərsizlik nöqtəsi, ədəd")("3000"); I("Hədəf üçün gəlir, ₼")("5000"); I("Zərərsizlikdə qəhvə, fincan")("1944"); sh.reg["Həcmi qeyd et"].onClick(); assert.deepEqual(sh.done, []);
    sh.reg["Ayı başlat"].onClick(); sh.frames(120); assert.equal(sh.inst.save().rows.length, 1); assert.deepEqual(sh.done, [], "3 ₼-lıq qiymətlə ay hədəfə çatmır");
    I("Zərərsizlik nöqtəsi, ədəd")("3 333"); assert.deepEqual(sh.done, ["bep-hesabla"]);
    set("Qəhvənin qiyməti", M.bestPrice()); sh.reg["Ayı başlat"].onClick(); sh.frames(10); sh.reg["Ayı başlat"].onClick(); assert.deepEqual(sh.done.slice(1), ["ay-menfeet"]);
    const r = M.simulate(M.clean({p: M.bestPrice()}), 2); I("Təhlükəsizlik marjası, %")(String(Math.round(r.safety * 100 + 3))); assert.equal(sh.done.length, 2);
    I("Təhlükəsizlik marjası, %")(String(Math.round(r.safety * 1000) / 10).replace(".", ",")); assert.deepEqual(sh.done.slice(2), ["tehluke-marjasi"]);
    const o = M.clean({p: M.bestPrice()}); I("Hədəf üçün gəlir, ₼")(String(Math.round(M.targetUnits(o, 3000)))); assert.equal(sh.done.length, 3, "ədəd gəlir deyil");
    I("Hədəf üçün gəlir, ₼")(String(Math.round(M.targetRevenue(o, 3000)))); assert.deepEqual(sh.done.slice(3), ["hedef-gelir"]);
    sh.reg["İki məhsul: qəhvə və şirniyyat"].onChange(true); set("Qəhvənin satışdakı payı", 70); sh.frames();
    const mx = M.cvp(M.clean({...o, mix: true, share: 0.7})); I("Zərərsizlikdə qəhvə, fincan")(String(Math.round(mx.bepUnits))); assert.equal(sh.done.length, 4); I("Zərərsizlikdə qəhvə, fincan")(String(Math.round(mx.bepCoffee))); assert.deepEqual(sh.done.slice(4), ["qarisiq-bep"]);
    sh.reg["İki məhsul: qəhvə və şirniyyat"].onChange(false); sh.reg[Object.keys(sh.reg).find(k => k.startsWith("Qəhvə maşını"))].onChange(true); sh.frames();
    drag(sh, {x: S.qToX(1000), y: 300}, {x: S.qToX(5000), y: 300}); sh.reg["Həcmi qeyd et"].onClick(); assert.equal(sh.done.length, 5);
    drag(sh, {x: S.qToX(5000), y: 300}, {x: S.qToX(3760), y: 310}); assert.equal(sh.inst.save().q, 3750); sh.reg["Həcmi qeyd et"].onClick(); assert.deepEqual(sh.done.slice(5), ["masin-qerari"]); sh.frames();
    const again = shell(JSON.parse(JSON.stringify(sh.inst.save()))); again.frames(); assert.deepEqual(again.inst.save(), sh.inst.save()); assert.deepEqual(again.done, []);
});
test("sabit xərc dəstəyi sürüklənir; pozulmuş yaddaş sındırmır; sıfırlama ilkin vəziyyətə qaytarır", () => {
    const sh = shell(null); drag(sh, {x: S.CH.x, y: S.mToY(6000)}, {x: S.CH.x, y: S.mToY(9000)}); assert.equal(sh.inst.save().o.F, 9000); sh.frames();
    for (const bad of ["zzz", 5, {o: {p: "a", F: 1e9}, q: -4, rows: [1, [1, 2]], last: {seed: "x"}, ok: 3}, {o: {p: 4, mix: true, machine: true}, last: {o: {p: 6}, seed: 4}, ok: {bep: true}}]) {
        const b = shell(bad); b.frames(); assert.deepEqual(b.done, []); b.inst.reset(); b.frames(1); assert.deepEqual(b.inst.save().o, M.clean({})); assert.equal(b.inst.save().last, null); b.inst.destroy();
    }
});
