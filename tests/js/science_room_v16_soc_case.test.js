"use strict";
// «Sosial işçinin həftəsi» (Sosial iş otağı): risk və rifah hesabı, həftənin qaydaları, toxumlu hadisələr və tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let M, E, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-soc-case-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["experiments", "kit"]) fs.mkdirSync(path.join(tmp, dir));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("soc_case"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    for (const f of ["fx.js", "draw.js"]) fs.copyFileSync(path.join(ROOM, "kit", f), path.join(tmp, "kit", f));
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/soc_case_model.js"); E = (await load("experiments/soc_case.js")).default;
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

/** Düşünülmüş həftə planı: bağlana bilən iş → böhran → yüksək riskin qiymətləndirilməsi və təması → yönləndirmələr → qalan qiymətləndirmələr. */
function smart(state) {
    const plan = [], add = a => { if (!M.why(state, plan, a)) { plan.push(a); return true; } return false; }, total = c => c.known.reduce((s, v) => s + Math.max(0, v), 0);
    const order = state.cases.filter(c => !c.closed).sort((a, b) => M.shownRisk(b) - M.shownRisk(a));
    for (const c of order) if (c.assessed && !c.stale && c.known.every(v => v === 0)) add({t: "close", c: c.id});
    for (const c of order) if (c.known.some(v => v >= 3)) add({t: "crisis", c: c.id});
    for (const c of order) if (M.shownRisk(c) === 2 && !c.assessed) add({t: "assess", c: c.id});
    for (const c of order) if (M.shownRisk(c) === 2 && !plan.some(a => a.c === c.id && a.t !== "refer")) add({t: "visit", c: c.id});
    const needs = []; for (const c of order) c.known.forEach((v, d) => { if (v > 0) needs.push([v + M.shownRisk(c) * 0.1 + (c.assessed && total(c) <= 3 ? 2 : 0), c.id, d]); });
    for (const [, c, d] of needs.sort((a, b) => b[0] - a[0])) add({t: "refer", c, d});
    for (const c of order) if (!c.assessed) add({t: "assess", c: c.id});
    for (const c of [...order].reverse()) { if (plan.some(a => a.c === c.id && a.t !== "refer")) continue; const left = total(c) - plan.filter(a => a.t === "refer" && a.c === c.id).length; if (c.assessed && left === 0) add({t: "visit", c: c.id}); }
    for (const c of order) if (!plan.some(a => a.c === c.id && a.t !== "refer")) add({t: "visit", c: c.id});
    return plan;
}
const tasks = s => [M.taskAssess(s), M.taskMatch(s), M.taskAcute(s), M.taskWatch(s), M.taskClose(s), M.taskWelfare(s)];
const play = (seed, policy) => { const s = M.createMonth(seed), plans = []; while (!M.done(s)) { const p = policy(s); plans.push(p); M.step(s, p); } return {s, plans}; };

test("risk və rifah: hədlər və düstur", () => {
    assert.equal(M.risk([0, 0, 1, 1, 0]), 0); assert.equal(M.risk([0, 2, 0, 0, 0]), 1); assert.equal(M.risk([1, 1, 1, 0, 0]), 1); assert.equal(M.risk([3, 0, 0, 0, 0]), 2); assert.equal(M.risk([2, 2, 2, 0, 0]), 2); assert.equal(M.risk([-1, -1, 1, -1, -1]), 0);
    near(M.welfare([0, 0, 0, 0, 0]), 100); near(M.welfare([1, 0, 2, 0, 1]), 50); near(M.welfare([3, 3, 3, 3, 3]), 0); near(M.welfare([-1, 2, -1, 0, 0]), 75);
    const s = M.createMonth(M.BASE_SEED); assert.equal(s.cases.length, 7); near(M.meanWelfare(s), s.cases.reduce((a, c) => a + M.welfare(c.true), 0) / 7); near(s.history[0].welfare, M.meanWelfare(s));
    for (const c of s.cases) { assert.equal(c.known.filter(v => v >= 0).length, 1); assert.equal(c.known[c.reason], c.true[c.reason]); assert.equal(M.shownRisk(c), M.risk(c.true)); }
});
test("planın qaydaları: saat, xidmət yerləri, təkrar, böhran və bağlanma şərtləri", () => {
    const s = M.createMonth(M.BASE_SEED), plan = []; const add = a => { const no = M.why(s, plan, a); if (!no) plan.push(a); return no; };
    assert.equal(add({t: "assess", c: 0}), ""); assert.ok(add({t: "assess", c: 0})); assert.ok(add({t: "crisis", c: 0})); assert.equal(add({t: "crisis", c: 1}), ""); assert.ok(add({t: "close", c: 5})); assert.ok(add({t: "fly", c: 1})); assert.ok(add({t: "refer", c: 1, d: 9}));
    assert.equal(add({t: "refer", c: 0, d: 3}), ""); assert.equal(add({t: "refer", c: 3, d: 3}), ""); assert.ok(add({t: "refer", c: 6, d: 3}).includes("2 nəfər")); assert.deepEqual(M.slotsOf(plan), [0, 0, 0, 2, 0]); assert.equal(M.hoursOf(plan), 3 + 5 + 1 + 1);
    for (const c of [1, 2, 3, 4, 5, 6]) add({t: "assess", c}); assert.ok(M.hoursOf(plan) <= M.HOURS); assert.ok(add({t: "visit", c: 6}).includes("Vaxt çatmır"));
    assert.deepEqual(M.cleanPlan(s, [...plan, null, {t: "x"}, {t: "assess", c: 0}, {t: "refer", c: "a"}]), plan.map(a => (a.t === "refer" ? a : {t: a.t, c: a.c})));
});
test("həftə: uyğun yönləndirmə bir dərəcə azaldır, uyğunsuz boşa gedir, böhran 3 → 2, təmas məlumatı təzələyir", () => {
    const s = M.createMonth(M.BASE_SEED), t0 = s.cases.map(c => c.true.slice()), rep = M.step(s, [{t: "crisis", c: 1}, {t: "refer", c: 0, d: 3}, {t: "refer", c: 5, d: 0}, {t: "assess", c: 2}]);
    assert.equal(rep.matched, 1); assert.equal(rep.mismatch, 1); assert.deepEqual(rep.eased, [[1, 4]]); assert.equal(s.week, 2); assert.equal(rep.hours, 5 + 1 + 1 + 3);
    const worse = (i, d) => rep.events.filter(e => e.kind === "worse" && e.c === i && e.d === d).length;
    s.cases.forEach((c, i) => c.true.forEach((v, d) => assert.equal(v, t0[i][d] - (i === 0 && d === 3 ? 1 : 0) - (i === 1 && d === 4 ? 1 : 0) + worse(i, d), `iş ${i}, sahə ${d}`)));
    assert.ok(s.cases[2].assessed && !s.cases[2].stale); assert.deepEqual(s.cases[2].known, s.cases[2].true); assert.ok(!s.cases[1].assessed && !s.cases[1].stale && s.cases[1].known[1] === -1 && s.cases[1].known[4] === s.cases[1].true[4]);
    assert.ok(s.cases[0].stale && s.cases[3].stale); assert.equal(s.cases[0].known[3], s.cases[0].true[3]); assert.deepEqual(rep.neglect, []); assert.deepEqual(rep.acuteMissed, [[2, 0]]); near(rep.welfare, M.meanWelfare(s));
});
test("toxum: eyni planlar eyni ayı verir; təmassız qalan işlər daha çox ağırlaşır", () => {
    const a = play(2031, smart), b = M.replay(2031, a.plans); assert.deepEqual(b.cases, a.s.cases); assert.deepEqual(b.totals, a.s.totals); assert.equal(M.step(a.s, []), null);
    let lazy = 0, cared = 0; for (let seed = 1; seed <= 60; seed++) { lazy += play(seed, () => []).s.log.reduce((n, r) => n + r.events.length, 0); cared += play(seed, s => s.cases.map(c => ({t: "visit", c: c.id}))).s.log.reduce((n, r) => n + r.events.length, 0); }
    assert.ok(lazy > 2 * cared, `${lazy} / ${cared}`);
});
test("iş yalnız qiymətləndirilmiş, təzə məlumatlı və ehtiyacsız olanda bağlanır", () => {
    const s = M.createMonth(M.BASE_SEED); M.step(s, [{t: "assess", c: 5}, {t: "refer", c: 5, d: 4}]); const c = s.cases[5];
    assert.ok(M.why(s, [], {t: "close", c: 5})); const plan = c.known.map((v, d) => (v > 0 ? {t: "refer", c: 5, d} : null)).filter(Boolean); M.step(s, [...plan, {t: "visit", c: 5}]);
    if (c.known.every(v => v === 0)) { assert.equal(M.why(s, [], {t: "close", c: 5}), ""); M.step(s, [{t: "close", c: 5}]); assert.ok(c.closed && s.totals.closed === 1); assert.ok(M.why(s, [], {t: "visit", c: 5}).includes("bağlanıb")); }
    else assert.ok(M.why(s, [], {t: "close", c: 5}));
});
test("tapşırıqlar: heç nə etməmək və kor-koranə yönləndirmə bağlamır, düşünülmüş plan altısını da bağlayır", () => {
    for (const seed of [M.BASE_SEED, 2027, 2028, 2029, 2030, 2031, 2032, 2033]) {
        assert.deepEqual(tasks(play(seed, () => []).s), Array(6).fill(false));
        const blind = play(seed, s => { const p = []; for (const c of s.cases) c.known.forEach((v, d) => { const a = {t: "refer", c: c.id, d}; if (v > 0 && !M.why(s, p, a)) p.push(a); }); return p; }).s; assert.deepEqual(tasks(blind), Array(6).fill(false), `kor plan, toxum ${seed}`);
        const good = play(seed, smart).s; assert.deepEqual(tasks(good), Array(6).fill(true), `toxum ${seed}: ${tasks(good)}`); assert.ok(good.log.every(r => r.hours <= M.HOURS));
    }
    const s = M.createMonth(M.BASE_SEED); M.step(s, smart(s)); assert.ok(M.taskAssess(s) && !M.taskWatch(s) && !M.taskAcute(s) && !M.taskWelfare(s));
});
test("modul müqaviləsi və ekran: açılışda tapşırıq bağlanmır, pozulmuş yaddaş sındırmır", () => {
    assert.equal(E.id, "soc_case"); assert.ok(E.title && E.goal && typeof E.mount === "function"); assert.equal(E.tasks.length, 6);
    for (const saved of [undefined, null, "q", {run: -4, plans: [7, [{t: "zz", c: 99}], [null]], draft: [{t: "close", c: 1}, {t: "assess", c: 2}], sel: 44, svc: "x"}]) { const ui = shell(saved); ui.frames(4); assert.ok(JSON.stringify(ui.inst.save()).length < 20000); ui.inst.reset(); ui.frames(2); ui.inst.destroy(); assert.deepEqual(ui.done, []); }
});
test("ekran: ay idarələrlə keçilir və altı tapşırıq bağlanır; yaddaşdan bərpa eyni vəziyyəti qaytarır", () => {
    const ui = shell(null), model = M.createMonth(M.BASE_SEED), house = i => [{x: 130, y: 250}, {x: 345, y: 215}, {x: 560, y: 250}, {x: 775, y: 215}, {x: 215, y: 540}, {x: 470, y: 562}, {x: 720, y: 540}][i], service = d => ({x: 1070, y: 118 + d * 126});
    const label = {assess: "Qiymətləndir · 3 saat", visit: "Baş çək · 2 saat", crisis: "Böhran müdaxiləsi · 5 saat", close: "İşi bağla · 1 saat"};
    ui.buttons["Həftəni bağla"].onClick(); ui.frames(3); assert.deepEqual(ui.done, []); ui.buttons["Ayı yenidən başla"].onClick();
    ui.chips["İş"].onChange("0"); ui.buttons[label.crisis].onClick(); assert.deepEqual(ui.inst.save().draft, []);         // kəskin ehtiyac yoxdur: addım qəbul edilmir
    let k = 0;
    while (!M.done(model)) {
        const plan = smart(model);
        for (const a of plan) {
            if (a.t !== "refer") { ui.tap(house(a.c)); ui.buttons[label[a.t]].onClick(); }
            else if (k++ % 3 === 0) ui.dragTo(house(a.c), service(a.d));                                                    // sürükləmə
            else if (k % 3 === 1) { ui.tap(house(a.c)); ui.tap(service(a.d)); }                                             // iki toxunuş
            else { ui.chips["İş"].onChange(String(a.c)); ui.chips["Xidmət"].onChange(String(a.d)); ui.buttons["Yönləndir · 1 saat"].onClick(); }
        }
        assert.deepEqual(ui.inst.save().draft, plan); ui.frames(2); M.step(model, plan); ui.buttons["Həftəni bağla"].onClick(); ui.frames(6);
    }
    assert.equal(ui.done.length, 6); assert.equal(ui.read.week, "ay bitdi"); assert.equal(ui.read.closed, String(model.totals.closed));
    const back = shell(ui.inst.save()); back.frames(2); assert.equal(back.read.wel, ui.read.wel); assert.deepEqual(back.inst.save().plans, ui.inst.save().plans); assert.deepEqual(back.done, []);
    ui.buttons["Yeni ay"].onClick(); ui.frames(2); assert.equal(ui.inst.save().run, 1); assert.equal(ui.read.week, "1 / 4");
});
