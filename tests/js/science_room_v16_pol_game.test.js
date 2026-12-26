"use strict";
// «Etimad oyunu» (Diplomatiya və idarəçilik otağı): Neş tarazlıqları, Markov zənciri ilə dəqiq qazanc, küy və gələcəyin kölgəsi,
// turnir və replikator dinamikası, tapşırıqların əlçatanlığı və səhnənin saxta ctx ilə qurulması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOM, copyTree} = require("./science_room_helper");

let M, mod, kit, g;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-pol-game-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit"));
    fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (f.startsWith("pol_game")) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    global.window = dom.window; global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = () => 0;
    g = new Proxy({}, {get: (t, k) => (k === "measureText" ? () => ({width: 40}) : k in t ? t[k] : () => ({addColorStop() {}})), set: (t, k, v) => { t[k] = v; return true; }});
    dom.window.HTMLCanvasElement.prototype.getContext = () => g;
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/pol_game_model.js"); mod = (await load("experiments/pol_game.js")).default; kit = (await load("kit/index.js")).kit;
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const S = id => M.strat(id);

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

test("one-shot games: Nash equilibria of the prisoner's dilemma, stag hunt and chicken", () => {
    assert.deepEqual(M.nashCells(M.GAMES.pd), [3]); assert.deepEqual(M.nashCells(M.GAMES.stag), [0, 3]); assert.deepEqual(M.nashCells(M.GAMES.chicken), [1, 2]);
    assert.ok(M.nashRight(M.GAMES.stag, [3, 0]) && !M.nashRight(M.GAMES.stag, [0]) && !M.nashRight(M.GAMES.pd, [0]) && !M.nashRight(M.GAMES.chicken, [1, 2, 3]));
    near(M.shadowLimit(M.GAMES.pd), 0.5);
});
test("exact payoffs: closed forms, symmetry, discounting", () => {
    const pd = M.GAMES.pd;
    near(M.exact(S("allc"), S("allc"), {w: 0.7}).a, pd.R); near(M.exact(S("alld"), S("alld"), {w: 0.7}).a, pd.P); near(M.exact(S("tft"), S("tft"), {w: 0.9}).a, pd.R);
    for (const w of [0, 0.3, 0.5, 0.9]) { const r = M.exact(S("alld"), S("tft"), {w}); near(r.a, (1 - w) * pd.T + w * pd.P, 1e-9); near(r.b, (1 - w) * pd.S + w * pd.P, 1e-9); }
    near(M.exact(S("alld"), S("tft"), {w: 0.5}).a, M.exact(S("tft"), S("tft"), {w: 0.5}).a, 1e-9);            // hədd: w* = (T − R)/(T − P)
    for (const [a, b] of [["tft", "rnd"], ["grim", "pavlov"], ["gtft", "alld"]]) { const x = M.exact(S(a), S(b), {eps: 0.07, w: 0.85}), y = M.exact(S(b), S(a), {eps: 0.07, w: 0.85}); near(x.a, y.b, 1e-9); near(x.coopA, y.coopB, 1e-9); near(x.dist.reduce((s, v) => s + v, 0), 1, 1e-9); }
    near(M.exact(S("rnd"), S("rnd"), {w: 0.9}).a, 2.25, 1e-9); near(M.exact(S("allc"), S("alld"), {eps: 0.5, w: 0.6}).a, 2.25, 1e-9);
    const calm = M.exact(S("tft"), S("tft"), {eps: 0.05, w: 0.9}).a, kind = M.exact(S("gtft"), S("gtft"), {eps: 0.05, w: 0.9}).a; assert.ok(calm < 2.7 && kind > 2.8 && kind < 3, `${calm} ${kind}`);
    near(M.exact(S("tft"), S("allc"), {game: M.GAMES.stag, w: 0.5}).a, 4);
});
test("step-by-step play is seeded, honours manual moves and noise; simulation matches the exact value", () => {
    const a = M.createMatch({a: "rnd", b: "pavlov", eps: 0.1, seed: 5}), b = M.createMatch({a: "rnd", b: "pavlov", eps: 0.1, seed: 5});
    for (let i = 0; i < 40; i++) assert.deepEqual(M.step(a), M.step(b)); assert.equal(a.hist.length, 40); near(M.average(a)[0], a.score[0] / 40);
    const m = M.createMatch({a: "tft", b: "tft", seed: 3}); assert.deepEqual([M.step(m, false).s, M.step(m, true).s, M.step(m, true).s], [2, 1, 0]);                   // mən xəyanət → o cavab verir → barışıq
    const n = M.createMatch({a: "allc", b: "allc", eps: 0.5, seed: 9}); for (let i = 0; i < 400; i++) M.step(n); const slips = n.hist.filter(r => r.slipA).length; assert.ok(slips > 150 && slips < 250); assert.ok(n.hist.every(r => r.ca === !r.slipA));
    let pay = 0, rounds = 0; const rng = M.seeded(77), w = 0.8;
    for (let k = 0; k < 6000; k++) { const g2 = M.createMatch({a: "tft", b: "alld", eps: 0.05, seed: 1000 + k}); do { pay += M.step(g2).ua; rounds++; } while (rng() < w); }
    near(pay / rounds, M.exact(S("tft"), S("alld"), {eps: 0.05, w}).a, 0.04);
});
test("hidden opponents: a short probe tells the five strategies apart", () => {
    const probe = [true, false, true, true, false, false, true, true], seen = new Set();
    for (const id of M.HIDDEN) { const m = M.createMatch({a: "tft", b: id, seed: 1}); seen.add(probe.map(c => (M.step(m, c).cb ? "Ə" : "X")).join("")); }
    assert.equal(seen.size, M.HIDDEN.length); assert.ok(!M.HIDDEN.includes("rnd") && !M.HIDDEN.includes("gtft"));
    assert.deepEqual([7, 8, 9, 10, 11].map(M.hiddenOf), ["tft", "allc", "grim", "alld", "pavlov"]);
});
test("tournament and evolution: the shadow of the future decides who wins", () => {
    assert.equal(M.tournament({w: 0.3})[0].id, "alld"); assert.ok(["tft", "gtft", "grim", "pavlov"].includes(M.tournament({w: 0.9})[0].id)); assert.equal(M.tournament({w: 0.9, eps: 0.05})[0].id, "alld");
    const {A} = M.payoffMatrix({w: 0.9}); assert.equal(A.length, 7); near(A[1][2], M.exact(S("alld"), S("tft"), {w: 0.9}).a);
    const sh = M.startShares(0.5); near(sh.reduce((s, v) => s + v, 0), 1); near(sh[1], 0.5); near(sh[0], 0.5 / 6);
    const dark = M.evolve(M.startShares(0.2), {w: 0.3}), bright = M.evolve(M.startShares(0.5), {w: 0.9}); assert.equal(dark.length, M.GENS + 1);
    for (const r of [...dark, ...bright]) { near(r.shares.reduce((s, v) => s + v, 0), 1, 1e-9); assert.ok(r.coop >= -1e-9 && r.coop <= 1 + 1e-9); }
    assert.ok(dark[M.GENS].shares[1] > 0.99 && dark[M.GENS].coop < 0.02); assert.ok(bright[M.GENS].coop > 0.95 && bright[10].shares[1] < bright[0].shares[1]);
});
test("tasks: defaults close nothing, the right settings do", () => {
    assert.ok(!M.shadowFound("pd", 0, 0.3) && !M.shadowFound("pd", 0, 0.49) && M.shadowFound("pd", 0, 0.5) && M.shadowFound("pd", 0, 0.52) && !M.shadowFound("pd", 0, 0.53) && !M.shadowFound("pd", 0.01, 0.5) && !M.shadowFound("stag", 0, 0.5));
    const row = (a, eps, w) => { const r = M.exact(S(a), S(a), {eps, w}); return {game: "pd", eps, w, a, b: a, ua: r.a, ub: r.b}; };
    assert.ok(!M.noiseShown([row("tft", 0, 0.3), row("gtft", 0, 0.3)])); assert.ok(!M.noiseShown([row("tft", 0.05, 0.9)])); assert.ok(!M.noiseShown([row("tft", 0.05, 0.5), row("gtft", 0.05, 0.9)]));
    assert.ok(M.noiseShown([row("tft", 0.05, 0.9), row("gtft", 0.05, 0.9)])); assert.ok(M.noiseShown([row("gtft", 0.1, 0.95), row("tft", 0.1, 0.95)]));
    const win = (w, eps = 0, game = "pd") => ({game, eps, w, winner: M.tournament({game: M.GAMES[game], w, eps})[0].id});
    assert.ok(!M.bothWinners([win(0.3)]) && !M.bothWinners([win(0.3), win(0.5)]) && M.bothWinners([win(0.3), win(0.9)]) && !M.bothWinners([win(0.3), win(0.9, 0, "stag")]));
    assert.ok(!M.evolutionWon(0.2, M.evolve(M.startShares(0.2), {w: 0.9})), "xəyanətkarların payı 50 %-dən az sayılmır"); assert.ok(!M.evolutionWon(0.5, M.evolve(M.startShares(0.5), {w: 0.3})));
    assert.ok(M.evolutionWon(0.5, M.evolve(M.startShares(0.5), {w: 0.9}))); assert.ok(!M.evolutionWon(0.5, M.evolve(M.startShares(0.5), {w: 0.9, eps: 0.1})));
});
test("module contract, mount with a fake shell, every task closes through the panel and the stage", async () => {
    assert.equal(mod.id, "pol_game"); assert.ok(mod.title && mod.goal && mod.tasks.length === 6 && typeof mod.mount === "function");
    const s = shell(), cell = i => [936 + (i & 1) * 114 + 57, 100 + (i >> 1) * 84 + 42]; s.frame(5);
    // ilkin vəziyyətdə düymələr heç nəyi bağlamır
    for (const b of ["Tarazlığı yoxla", "Həddi yoxla (w)", "Təxmini yoxla", "Jurnala yaz", "Turniri keçir", "Təkamülü başlat"]) { s.click(b); await s.tick(); s.frame(2); } assert.equal(s.done.size, 0);
    s.chip("Rejim", "Duel");
    s.tap(...cell(0)); s.click("Tarazlığı yoxla"); assert.ok(!s.done.has("nash")); s.tap(...cell(0)); s.tap(...cell(3)); s.click("Tarazlığı yoxla");
    s.chip("Qazanc matrisi", "Maral ovu"); s.tap(...cell(0)); s.tap(...cell(3)); s.click("Tarazlığı yoxla"); assert.ok(!s.done.has("nash"));
    s.chip("Qazanc matrisi", "Toyuq oyunu"); s.tap(...cell(1)); s.tap(...cell(2)); s.click("Tarazlığı yoxla"); assert.ok(s.done.has("nash")); s.chip("Qazanc matrisi", "Məhbus dilemması");
    // gizli rəqib: səhv təxmin rəqibi dəyişir, düzgün təxmin bağlayır
    s.chip("Mərcanya", "Gizli rəqib"); s.click("Təxmini yoxla"); assert.ok(!s.done.has("detect"), "8 raund oynanılmayıb");
    const play = () => { const seen = []; for (const c of [true, false, true, true, false, false, true, true]) { s.click(c ? "Tərksilah" : "Silahlan"); s.frame(3); seen.push(s.side.querySelector(".lab-readouts").textContent); } };
    const guess = id => { play(); s.chip("Gizli rəqib kimdir?", M.strat(id).short); s.click("Təxmini yoxla"); };
    const first = s.inst.save().hseed; guess(M.hiddenOf(first) === "alld" ? "allc" : "alld"); assert.ok(!s.done.has("detect")); assert.equal(s.inst.save().hseed, first + 1);
    guess(M.hiddenOf(first + 1)); assert.ok(s.done.has("detect"));
    s.slide("Gələcəyin kölgəsi", 0.5); s.click("Həddi yoxla (w)"); assert.ok(s.done.has("shadow"));
    s.slide("Gələcəyin kölgəsi", 0.9); s.slide("Küy", 0.05);
    for (const n of ["Gözə göz", "Bağışlayan"]) { s.chip("Tuncar", n); s.chip("Mərcanya", n); s.click("10 raund"); s.frame(40); s.click("Jurnala yaz"); } assert.ok(s.done.has("noise"));
    s.slide("Küy", 0); s.slide("Gələcəyin kölgəsi", 0.3); s.click("Turniri keçir"); s.frame(3); assert.ok(!s.done.has("tournament")); s.slide("Gələcəyin kölgəsi", 0.9); s.click("Turniri keçir"); s.frame(3); assert.ok(s.done.has("tournament"));
    s.slide("Xəyanətkarların", 0.5); s.click("Təkamülü başlat"); await s.tick(); s.frame(3); assert.ok(s.done.has("evolution")); assert.equal(s.done.size, 6);
    assert.equal(s.bottom.querySelectorAll("tbody tr").length, 7);                 // 2 duel + 3 turnir + 2 təkamül
    const data = JSON.parse(JSON.stringify(s.inst.save())), again = shell(data); again.frame(3); assert.equal(again.bottom.querySelectorAll("tbody tr").length, 5); assert.equal(again.done.size, 0);
    shell({mode: "x", game: 5, a: null, b: "?", marks: [9, "a"], duels: [{}, 3], leagues: "z", w: 7, eps: -1}).frame(2);
    s.inst.reset(); s.frame(2); assert.equal(s.inst.save().duels.length, 0); s.inst.destroy();
});
