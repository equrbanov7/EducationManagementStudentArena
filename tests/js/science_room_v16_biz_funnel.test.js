"use strict";
// «Marketinq hunisi» (Biznes otağı): azalan gəlir və optimal bölgü, CAC / ROAS / LTV, z-sınağı, A/B toxumları, tapşırıqların əlçatanlığı və kadrlar.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {ROOM, copyTree} = require("./science_room_helper");
let M, E, S, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-biz-funnel-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit")); fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("biz_funnel"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/biz_funnel_model.js"); E = (await load("experiments/biz_funnel.js")).default; S = await load("experiments/biz_funnel_scene.js");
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

test("huni əl hesabı ilə: baxış → klik → səbət → alış, CAC, ROAS, LTV", () => {
    const c = M.CHANNELS[0], x = M.channel(c, 5000); near(x.views, 150000 * (1 - Math.exp(-1))); near(x.clicks, x.views * 0.04); near(x.carts, x.clicks * 0.1); near(x.orders, x.carts * 0.3 * 1.2);
    assert.equal(M.channel(c, 0).orders, 0); assert.equal(M.LTV, 100);
    const f = M.funnel(M.START); near(f.cost, 10000); near(f.orders, M.CHANNELS.reduce((s, k) => s + M.channel(k, M.START[k.id]).orders, 0)); near(f.cac, 10000 / f.orders); near(f.roas, f.orders * 40 / 10000); near(f.ratio, 100 / f.cac); near(f.rates.cart, 0.1);
    near(f.rates.ctr * f.rates.cart * f.rates.buy * f.views, f.orders, 1e-6);
});
test("azalan gəlir: hər növbəti 100 ₼ az alış gətirir; əyri doyur", () => {
    for (const c of M.CHANNELS) { let last = Infinity; for (let b = 0; b < M.BMAX; b += 100) { const m = M.marginal(c, b); assert.ok(m > 0 && m < last, c.id); last = m; } assert.ok(M.channel(c, 1e7).views <= c.reach); }
});
test("optimal bölgü: acgöz addımlar tam seçmə ilə üst-üstə düşür, son manatların faydası bərabərləşir", () => {
    const o = M.optimal(3000); let best = 0;
    for (let a = 0; a <= 3000; a += 100) for (let b = 0; a + b <= 3000; b += 100) for (let c = 0; a + b + c <= 3000; c += 100) best = Math.max(best, M.funnel({search: a, social: b, blog: c, mail: 3000 - a - b - c}).orders);
    near(o.orders, best, 1e-9); assert.equal(M.spend(o.alloc), 3000);
    const full = M.optimal(), m = M.CHANNELS.map(c => M.marginal(c, full.alloc[c.id])); assert.ok(Math.max(...m) / Math.min(...m) < 1.03); assert.equal(M.spend(full.alloc), M.BUDGET);
    for (let i = 0; i < 200; i++) { const r = M.seeded(i + 1), a = {search: 0, social: 0, blog: 0, mail: 0}; for (let k = 0; k < 100; k++) a[M.IDS[Math.floor(r() * 4)]] += 100; assert.ok(M.funnel(a).orders <= full.orders + 1e-9); }
});
test("tapşırıq hədləri: ilkin bölgü keçmir, optimal keçir; LTV : CAC üçün büdcəni azaltmaq lazımdır", () => {
    assert.ok(M.shareOfBest(M.START) < 0.9 && !M.splitDone(M.START)); assert.ok(M.splitDone(M.optimal().alloc)); assert.ok(!M.splitDone(M.optimal(9000).alloc), "büdcə tam 10 000 olmalıdır");
    const p = M.ratioPlan(); assert.ok(p.total >= 7000 && p.total < M.BUDGET && p.need > 200); assert.ok(!M.ratioDone(M.START) && !M.ratioDone(M.optimal().alloc) && !M.ratioDone(M.optimal(4000).alloc)); assert.ok(M.ratioDone(M.optimal(p.total).alloc));
    assert.ok(M.funnel(M.optimal(p.total + 100).alloc).ratio < M.RATIO_GOAL);
});
test("təkmilləşdirmə: ən böyük bənd ən böyük fayda deyil; nəticə bölgüdən asılıdır", () => {
    const g = M.fixGains(M.START); assert.equal(M.bestFix(M.START), "page"); assert.ok(g.page > g.pay && g.page > g.ad && g.ad > 0);
    assert.equal(M.bestFix({search: 0, social: 10000, blog: 0, mail: 0}), "ad"); near(M.funnel(M.START, "page").orders / M.funnel(M.START).orders, 1.3, 1e-9); near(M.funnel(M.START, "pay").orders / M.funnel(M.START).orders, 1.2, 1e-9);
    assert.equal(M.cleanFix("__proto__"), "none"); assert.deepEqual(M.cleanAlloc({search: 1e9, social: -5, blog: 149, mail: "x"}), {search: 10000, social: 0, blog: 100, mail: 1000});
});
test("z-sınağı: məlum dəyərlər, simmetriya, intervallar və seçmə düsturu", () => {
    near(M.phi(0), 0.5, 1e-7); near(M.phi(1.96), 0.975, 1e-4); near(M.phi(-1.6449), 0.05, 1e-4);
    const r = M.compare(400, 8000, 480, 8000); near(r.pA, 0.05); near(r.pB, 0.06); near(r.z, 0.01 / Math.sqrt(0.055 * 0.945 * 2 / 8000), 1e-9); assert.ok(r.p < 0.01); near(r.lift, 0.2);
    near(M.compare(480, 8000, 400, 8000).p, r.p, 1e-12); near(M.compare(50, 1000, 50, 1000).p, 1, 1e-7); assert.equal(M.compare(0, 0, 0, 0).p, 1); assert.ok(r.ciA[0] < 0.05 && r.ciA[1] > 0.05);
    assert.equal(M.sampleSize(0.05, 0.01), 7600); assert.equal(M.NEED_DAYS, 16);
});
test("A/B toxumları: 1-ci sınaqda real fərq təsdiqlənir, 2-cidə erkən yalançı qalib sonda yox olur", () => {
    for (let k = 0; k < 4; k++) {
        const b = M.abRun("button", M.abSeed("button", k)), t = M.abRun("title", M.abSeed("title", k)); assert.deepEqual(b, M.abRun("button", M.abSeed("button", k)));
        assert.equal(M.judge("button", b[15], "B"), "win"); assert.equal(M.judge("button", b[15], "none"), "wrong"); assert.equal(M.judge("button", b[15], "A"), "wrong"); assert.equal(M.judge("button", b[0], "none"), "wait");
        const trap = t.slice(1, 7).find(r => r.p < 0.05); assert.ok(trap && trap.n < M.AB.need); assert.equal(M.judge("title", trap, "B"), "trap"); assert.equal(M.judge("title", t[15], "none"), "win"); assert.equal(M.judge("title", t[15], "B"), "wrong"); assert.equal(M.judge("title", t[2], "A"), "early");
        assert.equal(b[15].n, 8000); assert.ok(b.every((r, i) => !i || (r.a >= b[i - 1].a && r.b >= b[i - 1].b)));
    }
    let fp = 0; for (let s = 1; s <= 300; s++) if (M.abRun("title", s, 16)[15].p < 0.05) fp++; assert.ok(fp / 300 > 0.01 && fp / 300 < 0.1, "fərq olmayanda yalançı həyəcan təxminən 5 %-dir");
    let peek = 0; for (let s = 1; s <= 300; s++) if (M.abRun("title", s, 16).some(r => r.p < 0.05)) peek++; assert.ok(peek > fp * 2, "hər gün baxmaq yalançı həyəcanı çoxaldır");
});
test("tapşırıqlar: açılışda heç biri bağlanmır, hesab, sürükləmə və düzgün qərarlar altısını da bağlayır", () => {
    const sh = shell(null); sh.frames(); assert.deepEqual(sh.done, []);
    sh.reg["Bölgünü yoxla"].onClick(); sh.reg["Qərarı elan et"].onClick(); sh.reg["Bir müştərinin qiyməti (CAC), ₼"].onSubmit("0,96"); assert.deepEqual(sh.done, []);
    sh.reg["Bir müştərinin qiyməti (CAC), ₼"].onSubmit(String(Math.round(M.funnel(M.START).cac * 10) / 10).replace(".", ",")); assert.deepEqual(sh.done, ["cac-hesabla"]);
    sh.reg["Təkmilləşdirmə (yalnız biri)"].onChange("pay"); sh.reg["Tətbiq et"].onClick(); assert.equal(sh.done.length, 1); sh.reg["Ləğv et"].onClick();
    sh.reg["Təkmilləşdirmə (yalnız biri)"].onChange("page"); sh.reg["Tətbiq et"].onClick(); assert.deepEqual(sh.done.slice(1), ["sizinti"]); sh.reg["Ləğv et"].onClick(); sh.frames();
    const best = M.optimal().alloc; M.IDS.forEach((id, i) => drag(sh, {x: S.STACK.xs[i], y: S.stackTop(M.START[id])}, {x: S.STACK.xs[i], y: S.stackTop(best[id])})); assert.deepEqual(sh.inst.save().alloc, best);
    assert.equal(sh.done.length, 2); sh.reg["Bölgünü yoxla"].onClick(); assert.deepEqual(sh.done.slice(2), ["bolgu"]); sh.frames();
    const plan = M.optimal(M.ratioPlan().total).alloc; for (const c of M.CHANNELS) { sh.reg[c.name].onInput(plan[c.id]); sh.reg[c.name].onChange(); } assert.deepEqual(sh.done.slice(3), ["ltv-cac"]);
    for (let i = 0; i < 3; i++) sh.reg["Gün keçir"].onClick(); sh.reg.Qərar.onChange("B"); sh.reg["Qərarı elan et"].onClick(); assert.equal(sh.done.length, 4, "erkən qərar sayılmır"); assert.equal(sh.inst.save().ab.button.wrong, true);
    for (let i = 0; i < 4; i++) sh.reg["4 gün"].onClick(); sh.reg["Qərarı elan et"].onClick(); assert.equal(sh.done.length, 4, "səhv edilmiş sınaq sayılmır");
    sh.reg["Yenidən başlat"].onClick(); for (let i = 0; i < 4; i++) sh.reg["4 gün"].onClick(); sh.frames(); sh.reg["Qərarı elan et"].onClick(); assert.deepEqual(sh.done.slice(4), ["ab-ehemiyyet"]);
    sh.reg.Sınaq.onChange("title"); for (let i = 0; i < 4; i++) sh.reg["4 gün"].onClick(); sh.reg["Qərarı elan et"].onClick(); assert.equal(sh.done.length, 5); assert.equal(sh.inst.save().ab.title.wrong, true);
    sh.reg["Yenidən başlat"].onClick(); for (let i = 0; i < 4; i++) sh.reg["4 gün"].onClick(); sh.reg.Qərar.onChange("none"); sh.reg["Qərarı elan et"].onClick(); assert.deepEqual(sh.done.slice(5), ["ab-tele"]); sh.frames();
    const again = shell(JSON.parse(JSON.stringify(sh.inst.save()))); again.frames(); assert.deepEqual(again.inst.save(), sh.inst.save()); assert.deepEqual(again.done, []);
});
test("pozulmuş yaddaş sındırmır; sıfırlama ilkin bölgüyə qaytarır; 30 gündən sonra sınaq dayanır", () => {
    const sh = shell(null); for (let i = 0; i < 12; i++) sh.reg["4 gün"].onClick(); assert.equal(sh.inst.save().ab.button.day, 30); sh.frames();
    for (const bad of ["zzz", 5, {alloc: {search: "a"}, fix: "zz", ab: {button: {day: 999, k: -4, verdict: {kind: "x"}}, title: 7}, rows: [3, [1, 2]], sc: "q", choice: 9}, {alloc: null, ab: null, fix: "pay", sc: "title"}]) {
        const b = shell(bad); b.frames(); assert.deepEqual(b.done, []); b.inst.reset(); b.frames(1); assert.deepEqual(b.inst.save().alloc, M.START); assert.equal(b.inst.save().ab.title.day, 0); b.inst.destroy();
    }
});
