"use strict";
// «Koalisiya hökuməti» (Diplomatiya və idarəçilik otağı): qalib / minimal / bağlı koalisiyalar, Qemson qaydası, Banzaf gücü,
// etimad səsverməsi, yaradılan parlamentlər, tapşırıqların əlçatanlığı və səhnənin saxta ctx ilə qurulması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOM, copyTree} = require("./science_room_helper");

let M, mod, kit, g;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-pol-coalition-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit"));
    fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (f.startsWith("pol_coalition")) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    global.window = dom.window; global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = () => 0;
    g = new Proxy({}, {get: (t, k) => (k === "measureText" ? () => ({width: 40}) : k in t ? t[k] : () => ({addColorStop() {}})), set: (t, k, v) => { t[k] = v; return true; }});
    dom.window.HTMLCanvasElement.prototype.getContext = () => g;
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/pol_coalition_model.js"); mod = (await load("experiments/pol_coalition.js")).default; kit = (await load("kit/index.js")).kit;
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const subsets = () => Array.from({length: 127}, (_, i) => M.IDS.filter((_, k) => (i + 1) & (1 << k)));

/** Saxta qabıq: səhnə obyektləri və qarmaqlar toplanır, kadr əl ilə çəkilir. */
function shell(saved = null) {
    const hooks = {update: [], background: [], overlay: []}, objects = [], done = new Set(), toasts = [];
    const side = document.createElement("div"), bottom = document.createElement("div");
    const stage = {W: 1200, H: 720, time: 0, objects, pointer: {x: 0, y: 0, inside: false}, add(o) { objects.push(o); return o; }, remove() {}, on(k, fn) { hooks[k].push(fn); return () => {}; },
        tween(target, to) { Object.assign(target, to); return Promise.resolve(); }, shake() {}, changed() {}};
    const ctx = {stage, kit, side: kit.createPanel(side), bottom: kit.createPanel(bottom), saved, changed() {}, toast: t => toasts.push(t), hint() {}, announce() {}, complete: id => done.add(id), sound: {play() {}}};
    const inst = mod.mount(ctx);
    const frame = (n = 1, dt = 0.03) => { for (let i = 0; i < n; i++) { stage.time += dt; hooks.update.forEach(f => f(dt, dt)); objects.forEach(o => o.update?.(dt, stage, dt)); hooks.background.forEach(f => f(g, stage)); objects.forEach(o => o.draw?.(g, stage, {})); } };
    const click = label => { const b = [...side.querySelectorAll("button")].find(x => x.textContent.trim() === label); assert.ok(b, "düymə yoxdur: " + label); b.click(); };
    const slide = (label, v) => { const w = [...side.querySelectorAll(".lab-slider")].find(x => x.querySelector("label").textContent.startsWith(label)); assert.ok(w, "sürgü yoxdur: " + label); const i = w.querySelector("input"); i.value = String(v); i.dispatchEvent(new window.Event("input")); i.dispatchEvent(new window.Event("change")); };
    const chip = (group, label) => { const w = [...side.querySelectorAll(".lab-chips-wrap")].find(x => x.querySelector(".lab-label")?.textContent.startsWith(group)); assert.ok(w, "çip qrupu yoxdur: " + group); const b = [...w.querySelectorAll(".lab-chip")].find(x => x.textContent.trim() === label); assert.ok(b, "çip yoxdur: " + label); b.click(); };
    const tap = (x, y) => { const o = objects.find(q => q.hit?.({x, y})); assert.ok(o, `səhnədə ${x},${y} nöqtəsində obyekt yoxdur`); o.onClick({x, y}); };
    const tick = () => new Promise(r => setTimeout(r, 0));
    return {inst, done, toasts, side, bottom, frame, click, slide, chip, tap, tick, stage};
}

test("largest remainder shares seats and portfolios", () => {
    assert.deepEqual(M.largestRemainder([9, 27, 12, 6], 12), [2, 6, 3, 1]); assert.deepEqual(M.largestRemainder([1, 1, 1], 12), [4, 4, 4]); assert.deepEqual(M.largestRemainder([50, 30, 20], 7), [4, 2, 1]);
    assert.equal(M.largestRemainder([3, 5, 7, 11], 101).reduce((a, b) => a + b, 0), 101);
});
test("default parliament: winning, minimal, connected and minimal connected coalitions", () => {
    const par = M.parliament(0); assert.equal(par.seats.reduce((a, b) => a + b, 0), M.SEATS); assert.ok(Math.max(...par.seats) < M.QUOTA); assert.equal(M.largest(par), "cinar");
    assert.equal(M.seatsOf(par, ["cinar", "gunes"]), 51); assert.ok(M.winning(par, ["cinar", "gunes"]) && !M.winning(par, ["cinar", "korpu", "bulaq"]));
    assert.ok(M.minimal(par, ["cinar", "gunes"]) && !M.minimal(par, ["cinar", "gunes", "bulaq"]) && !M.minimal(par, ["cinar"]));
    assert.ok(M.connected(["cinar", "korpu", "bulaq"]) && !M.connected(["cinar", "gunes"]) && M.connected(["dag"]) && !M.connected([]));
    assert.ok(M.minimalConnected(par, ["cinar", "korpu", "bulaq", "gunes"]) && !M.minimalConnected(par, ["cinar", "korpu", "bulaq", "gunes", "dag"]) && !M.minimalConnected(par, ["cinar", "gunes"]));
    near(M.range(["cinar", "gunes"]), 3.5); near(M.range(["dag"]), 0); assert.equal(M.minimumSeats(par), 51); near(M.bestRange(par), 3.5);
    assert.ok(M.isBestConnected(par, ["korpu", "bulaq", "gunes", "dag"]) && !M.isBestConnected(par, ["bulaq", "gunes", "dag", "deniz"]) && M.minimalConnected(par, ["bulaq", "gunes", "dag", "deniz"]));
});
test("Banzhaf: swings counted by definition, power differs from seat share", () => {
    const par = M.parliament(0), t = M.banzhaf(par); near(t.reduce((s, r) => s + r.power, 0), 1);
    for (const r of t) { const mine = subsets().filter(ids => ids.includes(r.id) && M.winning(par, ids) && !M.winning(par, ids.filter(x => x !== r.id))).length; assert.equal(r.swings, mine, r.id); }
    const by = Object.fromEntries(t.map(r => [r.id, r])); assert.equal(by.bulaq.swings, by.deniz.swings); assert.notEqual(by.bulaq.seats, by.deniz.seats); assert.ok(M.equalPower(par, "bulaq", "deniz") && !M.equalPower(par, "cinar", "gunes") && !M.equalPower(par, "bulaq", "bulaq"));
    for (const a of t) for (const b of t) if (a.seats > b.seats) assert.ok(a.swings >= b.swings, "çox yer az güc vermir");
    const classic = M.banzhaf({seats: [50, 50, 1, 0, 0, 0, 0]}); assert.deepEqual(classic.map(r => r.swings / classic[0].swings), [1, 1, 1, 0, 0, 0, 0]);         // 1 yerli partiya 50 yerli qədər güclüdür
});
test("Gamson rule: proportional portfolios, ties accepted either way", () => {
    const par = M.parliament(0), co = ["yarpaq", "cinar", "korpu", "bulaq"]; assert.deepEqual(M.gamson(par, co), {yarpaq: 2, cinar: 6, korpu: 3, bulaq: 1});
    assert.ok(M.isGamson(par, co, {yarpaq: 2, cinar: 6, korpu: 3, bulaq: 1})); assert.ok(!M.isGamson(par, co, {yarpaq: 3, cinar: 3, korpu: 3, bulaq: 3})); assert.ok(!M.isGamson(par, co, {yarpaq: 2, cinar: 6, korpu: 2, bulaq: 2})); assert.ok(!M.isGamson(par, co, {yarpaq: 2, cinar: 6, korpu: 3}));
    const tie = {seats: [10, 10, 10, 10, 10, 0, 0]}, five = M.IDS.slice(0, 5); assert.ok(M.isGamson(tie, five, {yarpaq: 3, cinar: 3, korpu: 2, bulaq: 2, gunes: 2}) && M.isGamson(tie, five, {yarpaq: 2, cinar: 2, korpu: 2, bulaq: 3, gunes: 3}) && !M.isGamson(tie, five, {yarpaq: 4, cinar: 2, korpu: 2, bulaq: 2, gunes: 2}));
    assert.ok(!M.gamsonDone(par, ["cinar", "gunes"], M.gamson(par, ["cinar", "gunes"])), "ən azı üç partiya"); assert.ok(M.gamsonDone(par, co, M.gamson(par, co)));
});
test("confidence vote: distance from the cabinet's centre and unfair portfolios cost votes", () => {
    const par = M.parliament(0), two = ["cinar", "gunes"], v2 = M.vote(par, two, M.gamson(par, two)); assert.equal(v2.yes + v2.no, M.SEATS); assert.ok(!v2.pass && v2.yes < 51, "iki ən böyük partiyanın 51 yeri bəs etmir");
    const co = ["yarpaq", "cinar", "korpu", "bulaq"], fair = M.vote(par, co, M.gamson(par, co)), unfair = M.vote(par, co, {yarpaq: 3, cinar: 3, korpu: 3, bulaq: 3}); assert.ok(fair.pass && !unfair.pass && unfair.rebels.cinar > fair.rebels.cinar);
    near(fair.centre, (9 * 1 + 27 * 3 + 12 * 4.5 + 6 * 5.5) / 54); assert.equal(M.vote(par, [], {}).yes, 0);
    assert.ok(M.confidenceWon(par, co, M.gamson(par, co)) && !M.confidenceWon(par, two, M.gamson(par, two)) && !M.confidenceWon(par, [...co, "gunes"], M.gamson(par, [...co, "gunes"])) && !M.confidenceWon(par, co, {yarpaq: 2, cinar: 6}));
});
test("generated parliaments are deterministic, have no single-party majority and keep every task solvable", () => {
    for (let e = 1; e <= 12; e++) {
        const par = M.parliament(e); assert.deepEqual(par.seats, M.parliament(e).seats); assert.equal(par.seats.reduce((a, b) => a + b, 0), M.SEATS); assert.ok(Math.max(...par.seats) <= 40 && Math.min(...par.seats) >= 3);
        assert.equal(par.seats.filter(v => v === Math.max(...par.seats)).length, 1); assert.ok(M.solvable(par), "seçki " + e);
        assert.ok(subsets().some(ids => M.isMinimum(par, ids)) && subsets().some(ids => M.isBestConnected(par, ids)) && subsets().some(ids => M.gamsonDone(par, ids, M.gamson(par, ids))));
    }
    assert.notDeepEqual(M.parliament(1).seats, M.parliament(2).seats);
});
test("tasks: nothing is closed by the empty or the obvious coalition", () => {
    const par = M.parliament(0), big = ["cinar", "gunes"];
    assert.ok(!M.withoutLargest(par, []) && !M.isMinimum(par, []) && !M.isBestConnected(par, []) && !M.gamsonDone(par, [], {}) && !M.confidenceWon(par, [], {}));
    assert.ok(!M.withoutLargest(par, big) && !M.isBestConnected(par, big) && !M.confidenceWon(par, big, M.gamson(par, big)) && M.isMinimum(par, big));
    assert.ok(M.withoutLargest(par, ["korpu", "gunes", "dag"]) && !M.isMinimum(par, ["yarpaq", "cinar", "korpu", "bulaq"]));
});
test("module contract, mount with a fake shell, every task closes through the stage and the panel", async () => {
    assert.equal(mod.id, "pol_coalition"); assert.ok(mod.title && mod.goal && mod.tasks.length === 6 && typeof mod.mount === "function");
    const s = shell(), at = id => [60 + M.PARTIES.find(p => p.id === id).pos * 70, 520], pick = ids => { s.click("Boşalt"); for (const id of ids) s.tap(...at(id)); s.frame(2); }; s.frame(5);
    for (const b of ["Jurnala yaz", "Etimad səsverməsi", "Qemson qaydasını yoxla", "Gücləri tutuşdur", "Banzaf gücünü hesabla"]) { s.click(b); await s.tick(); s.frame(2); } assert.equal(s.done.size, 0);
    pick(["cinar", "gunes"]); s.click("Gücləri tutuşdur"); s.click("Jurnala yaz"); assert.deepEqual([...s.done], ["minimum"]);
    for (const [id, n] of [["cinar", 6], ["gunes", 6]]) s.slide(M.PARTIES.find(p => p.id === id).name, n); s.click("Etimad səsverməsi"); await s.tick(); s.frame(3); assert.ok(!s.done.has("confidence"), "iki ən böyük partiya etimad ala bilmir");
    pick(["korpu", "gunes", "dag"]); s.click("Jurnala yaz"); assert.ok(s.done.has("majority"));
    pick(["bulaq", "gunes", "dag", "deniz"]); s.click("Jurnala yaz"); assert.ok(!s.done.has("connected")); pick(["cinar", "korpu", "bulaq", "gunes"]); s.click("Jurnala yaz"); assert.ok(s.done.has("connected"));
    pick(["yarpaq", "cinar", "korpu", "bulaq"]); for (const p of M.PARTIES.slice(0, 4)) s.slide(p.name, 3); s.click("Qemson qaydasını yoxla"); assert.ok(!s.done.has("gamson"));
    s.click("Etimad səsverməsi"); await s.tick(); assert.ok(!s.done.has("confidence"), "bərabər bölgü ən böyük partiyanı narazı salır");
    for (const [name, n] of [["Yarpaq", 2], ["Bulaq", 1], ["Çinar", 6], ["Körpü", 3]]) s.slide(name, n); s.click("Qemson qaydasını yoxla"); assert.ok(s.done.has("gamson"));
    s.click("Etimad səsverməsi"); s.frame(3); await s.tick(); s.frame(3); assert.ok(s.done.has("confidence"));
    pick(["bulaq", "deniz"]); s.chip("Partiyalar", "Dağ"); s.chip("Partiyalar", "Dağ"); s.click("Gücləri tutuşdur"); assert.ok(s.done.has("banzhaf")); assert.equal(s.done.size, 6);
    assert.equal(s.inst.save().sel.join(), "bulaq,deniz"); assert.ok(s.bottom.querySelectorAll("tbody tr").length >= 7);
    const data = JSON.parse(JSON.stringify(s.inst.save())), again = shell(data); again.frame(3); assert.deepEqual(again.inst.save().sel, data.sel); assert.equal(again.bottom.querySelectorAll("tbody tr").length, data.rows.length);
    s.click("Yeni seçki"); s.frame(3); assert.equal(s.inst.save().election, 1); assert.deepEqual(s.inst.save().sel, []);
    shell({election: "x", sel: "abc", alloc: {cinar: 99, x: 1}, rows: [1, [2]]}).frame(2);
    s.inst.reset(); s.frame(2); assert.equal(s.inst.save().election, 0); s.inst.destroy();
});
