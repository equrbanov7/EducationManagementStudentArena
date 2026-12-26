"use strict";
// «İkili yazılış» (Biznes otağı): balans tənliyi, sınaq balansı, audit səhvləri, tapşırıqların əlçatanlığı və səhnənin kadrları.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {ROOM, copyTree} = require("./science_room_helper");
let M, E, S, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-biz-ledger-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit")); fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("biz_ledger"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/biz_ledger_model.js"); E = (await load("experiments/biz_ledger.js")).default; S = await load("experiments/biz_ledger_scene.js");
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
const tap = (sh, id, side) => { const s = S.slotOf(id); sh.click({x: s.x + (side === "dr" ? 20 : s.w - 20), y: s.y + 90}); };

test("əsas ay: əl hesabı ilə mənfəət 350, kassa 18 050, aktivlər 33 350 = öhdəlik + kapital", () => {
    const ops = M.makeMonth(1), t = M.totals(ops); assert.equal(ops.length, M.STEPS);
    near(t.revenue, 10000); near(t.expense, 6000 + 1500 + 1800 + 150 + 200); near(t.profit, 350); near(t.b.cash.bal, 18050); near(t.b.inv.bal, 2000); near(t.b.recv.bal, 1500);
    near(t.assets, 18050 + 1500 + 2000 + 12000 - 200); near(t.liab, 13000); near(t.equity, 20350); near(t.gap, 0); assert.ok(t.balanced);
});
test("hər yazılışdan sonra balans tənliyi qorunur; tək tərəfli yazılış onu pozur", () => {
    for (let seed = 1; seed <= 60; seed++) {
        const ops = M.makeMonth(seed);
        for (let i = 1; i <= ops.length; i++) { const t = M.totals(ops.slice(0, i)); near(t.gap, 0); assert.ok(t.balanced); for (const a of M.ACCOUNTS) assert.ok(t.b[a.id].bal >= 0, `toxum ${seed}, addım ${i}: ${a.id} mənfi`); }
        assert.ok(ops.every(o => o.amt > 0 && Number.isInteger(o.amt) && o.text.includes("₼")));
    }
    const t = M.totals([...M.makeMonth(1), {dr: "rent", cr: null, amt: 700}]); assert.ok(!t.balanced); near(t.gap, 700);
});
test("artma tərəfləri və sınaq balansı", () => {
    assert.deepEqual(["cash", "rent", "pay", "cap", "rev", "accdep"].map(M.normalSide), ["dr", "dr", "cr", "cr", "cr", "cr"]);
    const rows = M.trial(M.makeMonth(1)); near(rows.reduce((s, r) => s + r.dr, 0), rows.reduce((s, r) => s + r.cr, 0)); assert.equal(rows.find(r => r.id === "accdep").cr, 200);
});
test("yoxlama: düz, tərsinə, səhv hesab; izah və ipucu mətnləri", () => {
    const op = M.makeMonth(1)[4];
    assert.ok(M.check(op, {dr: "rent", cr: "cash"}).ok); assert.equal(M.check(op, {dr: "cash", cr: "rent"}).why, "swap"); assert.equal(M.check(op, {dr: "equip", cr: "cash"}).why, "dr");
    assert.equal(M.check(op, {dr: "rent", cr: "pay"}).why, "cr"); assert.equal(M.check(op, {dr: "wage", cr: "loan"}).why, "both"); assert.equal(M.check(op, {dr: "rent", cr: null}).why, "empty"); assert.equal(M.check(op, {dr: "rent", cr: "rent"}).why, "same");
    assert.match(M.explain(op), /xərc, artır → debet/); assert.match(M.explain(op), /aktiv, azalır → kredit/); for (const w of ["empty", "same", "swap", "dr", "cr", "both"]) assert.ok(M.hint(w).length > 20);
});
test("rəqəmlərin yerdəyişməsi 9-a bölünən fərq verir; pul mətninin oxunması", () => {
    for (const v of [2400, 3600, 8000, 4000, 1250]) { const t = M.transpose(v); assert.notEqual(t, v); assert.equal(Math.abs(t - v) % 9, 0); }
    near(M.parseMoney("1 250 ₼"), 1250); near(M.parseMoney("−50"), -50); near(M.parseMoney("12,5"), 12.5); assert.ok(Number.isNaN(M.parseMoney("on")));
    assert.equal(M.fmtMoney(18050), "18 050"); assert.equal(M.fmtMoney(-50), "−50");
});
test("audit: dörd müxtəlif səhv, tək tərəfli yazılış balansı pozur, düzəlişlər hamısını bağlayır", () => {
    for (let seed = 1; seed <= 40; seed++) {
        const a = M.makeAudit(seed), kinds = Object.values(a.errors).sort(); assert.deepEqual(kinds, ["account", "amount", "onesided", "swap"]);
        const s0 = M.auditScore(a, {}); assert.equal(s0.fixed, 0); assert.equal(s0.broken, 4); assert.ok(!s0.balanced && !s0.done && !s0.oneSidedFixed);
        const fixes = {}; for (const i of Object.keys(a.errors)) fixes[i] = {dr: a.ops[i].dr, cr: a.ops[i].cr};
        const s1 = M.auditScore(a, fixes); assert.ok(s1.done && s1.balanced && s1.oneSidedFixed); assert.equal(s1.alarms, 0); near(M.totals(M.auditLedger(a, fixes)).profit, M.totals(a.ops).profit);
        const one = Object.keys(a.errors).find(i => a.errors[i] === "onesided"), s2 = M.auditScore(a, {[one]: fixes[one]}); assert.ok(s2.oneSidedFixed && !s2.done); assert.equal(s2.fixed, 1);
        const ok = a.ops.findIndex((_, i) => !(i in a.errors)); assert.equal(M.auditScore(a, {...fixes, [ok]: {dr: a.ops[ok].dr, cr: a.ops[ok].cr}}).alarms, 1);
    }
});
test("tapşırıqlar: açılışda heç biri bağlanmır, düzgün yazılışlar və cavablar altısını da bağlayır", () => {
    const sh = shell(null); sh.frames(); assert.deepEqual(sh.done, []);
    const ops = M.makeMonth(1), post = () => sh.reg["Yazılışı keçir"].onClick();
    sh.reg["Ayın xalis mənfəəti, ₼"].onSubmit("350"); assert.deepEqual(sh.done, [], "ay bağlanmamış cavab qəbul olunmur");
    tap(sh, "cap", "dr"); tap(sh, "cash", "cr"); post(); assert.equal(sh.inst.save().step, 0); assert.equal(sh.inst.save().wrong, 1);          // tərsinə yazılış keçmir
    for (const op of ops) { tap(sh, op.dr, "dr"); tap(sh, op.cr, "cr"); post(); sh.frames(1); }
    assert.equal(sh.inst.save().step, 14); assert.deepEqual(sh.done, ["bes-yazilis", "ay-bagla"]);
    sh.reg["Ayın xalis mənfəəti, ₼"].onSubmit("400"); sh.reg["Aktivlərin cəmi, ₼"].onSubmit("33 550"); assert.equal(sh.done.length, 2);
    sh.reg["Ayın xalis mənfəəti, ₼"].onSubmit("350"); sh.reg["Aktivlərin cəmi, ₼"].onSubmit("33 350"); assert.deepEqual(sh.done.slice(2), ["menfeet", "balans-cemi"]);
    sh.reg.Rejim.onChange("audit"); sh.frames(); const a = M.makeAudit(1), row = i => sh.click({x: S.JOURNAL.x + 60, y: S.JOURNAL.top + i * S.JOURNAL.row + 10});
    const one = Number(Object.keys(a.errors).find(i => a.errors[i] === "onesided"));
    row(one); tap(sh, a.ops[one].dr, "dr"); tap(sh, a.ops[one].cr, "cr"); post(); assert.deepEqual(sh.done.slice(4), ["tek-teref"]);
    for (const i of Object.keys(a.errors).map(Number).filter(i => i !== one)) { row(i); sh.frames(1); tap(sh, a.ops[i].dr, "dr"); tap(sh, a.ops[i].cr, "cr"); post(); }
    assert.deepEqual(sh.done.slice(5), ["audit"]); sh.frames();
    const again = shell(JSON.parse(JSON.stringify(sh.inst.save()))); again.frames(); assert.deepEqual(again.inst.save(), sh.inst.save()); assert.deepEqual(again.done, []);
});
test("çox səhv cəhd ayı bağlamır; jeton sürüklənəndə hesab seçilir; pozulmuş yaddaş sındırmır", () => {
    const sh = shell(null), ops = M.makeMonth(1), post = () => sh.reg["Yazılışı keçir"].onClick();
    for (let k = 0; k < 4; k++) { tap(sh, "cap", "dr"); tap(sh, "cash", "cr"); post(); tap(sh, "cap", "dr"); tap(sh, "cash", "cr"); }
    const coin = sh.objects.find(o => o.draggable), s = S.slotOf("cash"); assert.ok(coin.hit({x: coin.x, y: coin.y}));
    assert.equal(coin.onDrop({x: s.x + 10, y: s.y + 80}), false); assert.equal(coin.onDrop({x: S.slotOf("cap").x + 150, y: s.y + S.GRID.rh + 80}), false); post(); assert.equal(sh.inst.save().step, 1);
    for (const op of ops.slice(1)) { tap(sh, op.dr, "dr"); tap(sh, op.cr, "cr"); post(); }
    assert.equal(sh.inst.save().step, 14); assert.ok(!sh.done.includes("ay-bagla")); assert.ok(sh.done.includes("bes-yazilis"));
    for (const bad of ["zzz", 7, {mode: "x", step: 99, fixes: {a: 1, 3: {dr: "__proto__", cr: "cash"}, 99: {dr: "cash", cr: "cap"}}, sel: 1e9, seed: NaN}, {mode: "audit", sel: 3, fixes: {2: {dr: "cash", cr: "cap"}}}]) {
        const b = shell(bad); b.frames(); assert.deepEqual(b.done, []); b.inst.reset(); b.frames(1); assert.equal(b.inst.save().step, 0); b.inst.destroy();
    }
});
