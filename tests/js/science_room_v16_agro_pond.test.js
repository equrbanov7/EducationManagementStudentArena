"use strict";
// «Balıq gölməçəsi»: oksigenin doyması, NH₃ payı, gecə-gündüz oksigen dövrü, yem əmsalı (FCR), kütlə uçotu,
// tapşırıqların əlçatanlığı və səhnənin saxta kətanda qurulması (jsdom).
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOM, copyTree} = require("./science_room_helper");

let tmp, M, meta, kit;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-agro-pond-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit"));
    fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(n => n.startsWith("agro_pond"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const load = file => import(pathToFileURL(path.join(tmp, file)).href);
    M = await load("experiments/agro_pond_model.js");
    meta = (await load("experiments/agro_pond.js")).default;
    kit = (await load("kit/index.js")).kit;
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const DEFAULT = {feed: 3, aer: "off", exch: 0};
const tasks = (dens, plan) => M.seasonTasks(M.summary(M.runSeason(dens, plan)));
const stepped = (aer, exch) => (day, S) => ({feed: S.w < 120 ? 3.5 : S.w < 250 ? 2.8 : 2.3, aer, exch});

test("water chemistry: oxygen saturation falls with temperature, toxic NH₃ share follows Emerson", () => {
    near(M.satDO(20), 9.09, 0.12); near(M.satDO(25), 8.26, 0.12); near(M.satDO(30), 7.56, 0.12); assert.ok(M.satDO(10) > M.satDO(20));
    near(M.nh3Share(25, 8), 0.0537, 0.002); near(M.nh3Share(25, 7), 0.0057, 0.0004); assert.ok(M.nh3Share(30, 8) > M.nh3Share(20, 8) && M.nh3Share(25, 9) > 0.3);
    near(M.light(12), 1); near(M.light(3), 0); near(M.light(21), 0); assert.ok(M.light(9) > 0.5);
    for (let d = 0; d <= M.DAYS; d += 10) for (let h = 0; h < 24; h++) assert.ok(M.temp(d, h) >= 18.4 && M.temp(d, h) <= 27.6);
    assert.ok(M.temp(60, 15) > M.temp(60, 3) && M.temp(60, 12) > M.temp(0, 12));
    assert.deepEqual(["off", "night", "night", "night", "always"].map((m, i) => M.aeratorOn(m, [2, 2, 12, 21, 12][i])), [false, true, false, true, true]);
});
test("fish: appetite shrinks with size and with bad water; overfeeding lowers conversion", () => {
    assert.ok(M.appetite(50, 25, 7, 0) > M.appetite(400, 25, 7, 0) && M.appetite(200, 25, 7, 0) > M.appetite(200, 18, 7, 0));
    near(M.appetite(200, 25, 1.5, 0), 0); assert.ok(M.appetite(200, 25, 3, 0) < M.appetite(200, 25, 6, 0) && M.appetite(200, 25, 7, 0.2) < M.appetite(200, 25, 7, 0.02));
    near(M.conversion(0), 0.9); assert.ok(M.conversion(1) < M.conversion(0.6));
    const c = M.cleanCtl({feed: 99, aer: "x", exch: -5}); assert.deepEqual([c.feed, c.aer, c.exch], [8, "off", 0]); assert.equal(M.cleanDensity(3.3), 3.5); assert.equal(M.cleanDensity(99), 6);
});
test("oxygen has a day–night cycle: afternoon peak, dawn minimum", () => {
    const S = M.createPond(4), plan = {feed: 3, aer: "night", exch: 15}; while (S.t < 60 * 24 + 5) M.step(S, plan);
    const dawn = S.DO; while (S.t < 60 * 24 + 16) M.step(S, plan); const noon = S.DO;
    assert.ok(noon - dawn >= 3, `${dawn} → ${noon}`); assert.ok(noon > M.satDO(S.T), "günorta su oksigenlə həddən artıq doyur");
    for (const d of S.days.slice(20)) assert.ok(d.max > d.min + 1);
    for (const p of S.hours) assert.ok(p[1] >= 0 && p[1] <= 2.2 * p[2] + 1e-9);
});
test("season accounts: FCR = feed / gain, uneaten feed fouls the water, money adds up", () => {
    const S = M.runSeason(2, {feed: 3, aer: "night", exch: 5}), s = M.summary(S);
    near(s.fcr, s.feed / s.gain); near(s.gain, s.B - 2 * M.AREA * M.W0 / 1000); assert.ok(S.eaten <= S.feed + 1e-9 && s.fcr > 1.5 && s.fcr < 2.2);
    near(s.cost, M.PRICE.fixed + 2000 * M.PRICE.fry + s.feed * M.PRICE.feed + S.aerH * M.PRICE.power + S.water * M.PRICE.water); near(s.profit, s.B * M.PRICE.fish - s.cost);
    assert.equal(S.aerH, 11 * M.DAYS); near(S.water, 0.05 * M.VOL * M.DAYS, 1e-6); assert.equal(S.days.length, M.DAYS); assert.ok(M.done(S)); const t = S.t; M.step(S, DEFAULT); assert.equal(S.t, t);
    const over = M.runSeason(2, {feed: 6, aer: "always", exch: 10}), o = M.summary(over);
    assert.ok(over.eaten < 0.8 * over.feed && o.fcr > 3 && over.org > 2 * S.org && o.maxNH3 > 3 * s.maxNH3 && o.minDO < s.minDO);
    const lean = M.summary(M.runSeason(2, {feed: 1.5, aer: "night", exch: 0})); assert.ok(lean.fcr > s.fcr - 0.2 && lean.w < 150);
});
test("oxygen crash kills: default pond loses fish at dawn, an aerator saves them", () => {
    const S = M.runSeason(2, DEFAULT), s = M.summary(S); assert.ok(s.dead > 500 && s.minDO < 1 && s.n + s.dead === 2000);
    const worst = S.days.reduce((a, d) => (d.min < a.min ? d : a)); assert.ok(worst.min < 1);
    assert.equal(M.summary(M.runSeason(2, {...DEFAULT, aer: "night"})).dead, 0);
    assert.ok(M.summary(M.runSeason(4, {feed: 3, aer: "night", exch: 0})).dead > 100, "sıx hovuzda təkcə gecə aerasiyası çatmır");
});
test("replay from the decision log reproduces the pond", () => {
    const A = M.createPond(3), log = []; let ctl = M.cleanCtl(null);
    const plan = t => (t < 300 ? {feed: 3.5, aer: "off", exch: 0} : t < 900 ? {feed: 2.8, aer: "night", exch: 10} : {feed: 2.3, aer: "always", exch: 20});
    for (let t = 0; t < 1500; t++) { const next = M.cleanCtl(plan(t)); if (!log.length || JSON.stringify(next) !== JSON.stringify(ctl)) log.push({t, ...next}); ctl = next; M.step(A, ctl); }
    const B = M.replay(3, log, 1500); assert.equal(log.length, 3); near(B.DO, A.DO); near(B.w, A.w); near(B.TAN, A.TAN); near(B.n, A.n); assert.equal(B.t, 1500);
    assert.equal(M.replay(3, "junk", 0).t, 0); assert.equal(M.replay(2, [], 1e9).t, M.DAYS * 24);
});
test("tasks: the default season closes nothing, each goal has a working plan", () => {
    assert.deepEqual(tasks(2, DEFAULT), []); assert.deepEqual(M.seasonTasks(M.summary(M.createPond(2))), [], "bitməmiş mövsüm sayılmır");
    assert.deepEqual(tasks(2, {feed: 3, aer: "night", exch: 0}), ["season"]);
    assert.ok(tasks(2, stepped("night", 5)).includes("fcr")); for (const f of [2.6, 2.8, 2.9, 3, 3.4]) assert.ok(!tasks(2, {feed: f, aer: "night", exch: 5}).includes("fcr"), `sabit ${f} % ilə FCR tapşırığı bağlanmamalıdır`);
    const fcr = M.summary(M.runSeason(2, stepped("night", 5))); assert.ok(fcr.fcr <= M.GOAL.fcr - 0.005 && fcr.w >= M.GOAL.w + 5, `${fcr.fcr} / ${fcr.w}`);
    assert.ok(tasks(4, {feed: 3, aer: "night", exch: 5}).includes("night") && !tasks(4, {feed: 3, aer: "night", exch: 0}).includes("night") && !tasks(4, {feed: 3, aer: "off", exch: 10}).includes("night"));
    assert.ok(tasks(4, {feed: 3, aer: "night", exch: 15}).includes("ammonia") && !tasks(4, {feed: 3, aer: "night", exch: 5}).includes("ammonia") && !tasks(3, {feed: 3, aer: "night", exch: 30}).includes("ammonia"));
    assert.ok(tasks(6, {feed: 3, aer: "night", exch: 15}).includes("profit")); assert.ok(M.summary(M.runSeason(6, {feed: 3, aer: "night", exch: 15})).profit >= M.GOAL.profit * 1.05);
    for (const d of [2, 3, 4, 5]) assert.ok(!tasks(d, {feed: 3, aer: "night", exch: 10}).includes("profit"), `sıxlıq ${d}`);
    assert.ok(!tasks(6, {feed: 3, aer: "off", exch: 0}).includes("profit") && !tasks(6, {feed: 6, aer: "always", exch: 20}).includes("profit"));
});
test("journal task: dawn and afternoon readings of the same day, at least 4 mg/l apart", () => {
    const S = M.createPond(3), plan = {feed: 3, aer: "night", exch: 0}, rows = [], rec = () => rows.push({day: M.dayOf(S), hour: M.hourOf(S), DO: S.DO});
    while (S.t < 90 * 24 + 5) M.step(S, plan); rec(); assert.ok(!M.swingFound(rows));
    while (S.t < 90 * 24 + 16) M.step(S, plan); rec(); assert.ok(M.swingFound(rows), JSON.stringify(rows));
    assert.ok(!M.swingFound([{day: 3, hour: 5, DO: 4}, {day: 4, hour: 16, DO: 12}]) && !M.swingFound([{day: 3, hour: 5, DO: 6}, {day: 3, hour: 16, DO: 9}]) && !M.swingFound([{day: 3, hour: 10, DO: 4}, {day: 3, hour: 16, DO: 12}]));
    const early = M.createPond(2), first = []; while (early.t < 5) M.step(early, DEFAULT); first.push({day: 1, hour: 5, DO: early.DO}); while (early.t < 16) M.step(early, DEFAULT); first.push({day: 1, hour: 16, DO: early.DO});
    assert.ok(!M.swingFound(first), "ilk gündə yosun azdır, fərq kiçikdir");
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
    const slide = (label, value) => { const lab = [...dom.window.document.querySelectorAll("label")].find(l => l.textContent === label), inp = dom.window.document.getElementById(lab.htmlFor); inp.value = value; inp.dispatchEvent(new dom.window.Event("input")); inp.dispatchEvent(new dom.window.Event("change")); };
    return {dom, ctx, log, stage, run, press, button, slide, drawn: () => drawn, close: () => { stage.destroy(); dom.window.close(); }};
}
test("contract: id, title, goal, 6 unique tasks, mount", () => {
    assert.equal(meta.id, "agro_pond"); assert.ok(meta.title.length > 3 && meta.goal.length > 20 && typeof meta.mount === "function");
    assert.equal(meta.tasks.length, 6); assert.equal(new Set(meta.tasks.map(t => t.id)).size, 6);
});
test("scene mounts on a fake canvas; controls, journal and whole seasons close the tasks; state restores", () => {
    const P = page(), inst = meta.mount(P.ctx), doc = P.dom.window.document; P.run(30);
    assert.ok(P.drawn() > 3000, "səhnə çəkilməyib"); assert.equal(P.log.done.size, 0, "ilkin vəziyyətdə tapşırıq bağlanmamalıdır");
    const chip = text => [...doc.querySelectorAll("button.lab-chip")].find(b => b.textContent === text), toggle = () => doc.querySelector("button.lab-toggle");
    const days = n => { for (let i = 0; i < n; i++) P.button("+1 gün").click(); };
    // susmaya görə mövsüm: gecə böhranı, itki, heç bir tapşırıq
    days(120); P.run(3); assert.equal(P.log.done.size, 0); assert.equal(inst.save().seasons.length, 1); assert.ok(Number(inst.save().seasons[0][2]) > 500);
    assert.ok(P.log.toasts.some(t => /tələf/.test(t.text)));
    // itkisiz mövsüm + gecə-gündüz ölçməsi
    P.button("Yeni mövsüm").click(); chip("Gecə (20–07)").click(); days(70);
    for (let i = 0; i < 5; i++) P.button("+1 saat").click(); P.button("Ölçməni jurnala yaz").click(); assert.ok(!P.log.done.has("swing"));
    P.button("+6 saat").click(); for (let i = 0; i < 5; i++) P.button("+1 saat").click(); P.button("Ölçməni jurnala yaz").click();
    assert.deepEqual(inst.save().rows.map(r => r.hour), [5, 16]);
    days(50); assert.deepEqual([...P.log.done].sort(), ["season"], "2 balıq/m² hovuzda fərq 4 mq/l-ə çatmır");
    // sıx hovuz: gecə aerasiyası + su dəyişimi; fərq böyükdür
    P.slide("Balıq sıxlığı", 4); P.button("Yeni mövsüm").click(); P.slide("Su dəyişimi (həcmin %-i gündə)", 15); days(70);
    for (let i = 0; i < 5; i++) P.button("+1 saat").click(); P.button("Ölçməni jurnala yaz").click(); P.button("+6 saat").click(); for (let i = 0; i < 5; i++) P.button("+1 saat").click(); P.button("Ölçməni jurnala yaz").click();
    assert.ok(P.log.done.has("swing")); days(50); assert.ok(P.log.done.has("night") && P.log.done.has("ammonia"));
    // yem əmsalı: balıq böyüdükcə yem payı azaldılır
    P.slide("Balıq sıxlığı", 2); P.button("Yeni mövsüm").click(); P.slide("Su dəyişimi (həcmin %-i gündə)", 5); P.slide("Yem norması (çəkinin %-i gündə)", 3.5); days(40);
    P.slide("Yem norması (çəkinin %-i gündə)", 2.8); days(40); P.slide("Yem norması (çəkinin %-i gündə)", 2.3); days(40); assert.ok(P.log.done.has("fcr"), JSON.stringify(inst.save().seasons.at(-1)));
    // mənfəət: avtomatik sürətli gediş
    P.slide("Balıq sıxlığı", 6); P.button("Yeni mövsüm").click(); P.slide("Yem norması (çəkinin %-i gündə)", 3); P.slide("Su dəyişimi (həcmin %-i gündə)", 15);
    chip("Sürətli").click(); toggle().click(); P.run(400);
    assert.deepEqual([...P.log.done].sort(), ["ammonia", "fcr", "night", "profit", "season", "swing"]); assert.equal(inst.save().seasons.length, 5);
    const snap = JSON.parse(JSON.stringify(inst.save())); inst.destroy(); P.close();
    const Q = page(snap), again = meta.mount(Q.ctx); Q.run(5); assert.deepEqual(again.save(), snap); again.reset(); assert.equal(again.save().t, 0); assert.equal(again.save().seasons.length, 0); again.destroy(); Q.close();
    // mövsümün ortasında saxlanıb bərpa
    const A = page(), mid = meta.mount(A.ctx); A.slide("Yem norması (çəkinin %-i gündə)", 2.5); for (let i = 0; i < 9; i++) A.button("+1 gün").click(); A.button("+6 saat").click();
    const half = JSON.parse(JSON.stringify(mid.save())); assert.equal(half.t, 222); mid.destroy(); A.close();
    const B = page(half), back = meta.mount(B.ctx); B.run(3); assert.deepEqual(back.save(), half); back.destroy(); B.close();
    const R = page({dens: "x", ctl: {aer: 7}, log: [null, {t: "a"}, {t: 5, feed: 99}], t: 1e9, rows: [3, {day: 1}], seasons: ["x", [1, 2]], speed: "warp"}), odd = meta.mount(R.ctx); R.run(5);
    assert.equal(odd.save().rows.length, 0); assert.equal(odd.save().t, M.DAYS * 24); odd.destroy(); R.close();
});
