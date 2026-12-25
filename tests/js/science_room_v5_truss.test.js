"use strict";
// Körpü qur və sına (truss): sərtlik metodu, Eyler həddi, mexanizm, tros, qiymət, dağılma fizikası.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let T, F;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "truss-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const n of ["truss_model.js", "truss_fall.js"]) fs.copyFileSync(path.join(EXP, n), path.join(tmp, n));
    T = await import(pathToFileURL(path.join(tmp, "truss_model.js")).href);
    F = await import(pathToFileURL(path.join(tmp, "truss_fall.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
const M = (a, b, c, d, mat = "steel") => ({a: {c: a, r: b}, b: {c, r: d}, mat});
const delta = (s, loads) => { const a = s.solve(), b = s.solve(loads); return b.N.map((v, i) => v - a.N[i]); };

test("Warren truss: member forces equal the hand calculation (method of sections)", () => {
    const m = T.PRESETS.warren.make(), s = T.createSolver(m), P = 100e3;
    assert.ok(s.stable);
    const N = delta(s, new Map([[T.keyOf(4, 0), P]]));               // P aşırımın ortasında
    const f = (a, b, c, d) => N[m.findIndex(q => T.sameMember(q, {c: a, r: b}, {c, r: d}))];
    near(f(3, 1, 5, 1), -P * 24 / 4 / 3);                              // yuxarı qurşaq: M/h
    near(f(0, 0, 2, 0), P / 2);                                        // dayaq panelində: (P/2)·3/3
    near(f(0, 0, 1, 1), -P / 2 * Math.SQRT2);                          // dayaq dirəyi: V/sin45°
    near(f(3, 1, 4, 0), P / 2 * Math.SQRT2);
});

test("equilibrium holds in every joint, deflection is downward and linear in the load", () => {
    const m = T.PRESETS.pratt.make(), s = T.createSolver(m), k = T.keyOf(3, 0);
    const N1 = delta(s, new Map([[k, 5e4]])), N2 = delta(s, new Map([[k, 1e5]]));
    N1.forEach((v, i) => near(N2[i], 2 * v, 1e-6));
    for (const nd of s.nodes) {
        if (nd.sup) continue;
        let fx = 0, fy = nd.c === 3 && nd.r === 0 ? -5e4 : 0;
        s.bars.forEach((b, i) => { const q = b.i === nd ? 1 : b.j === nd ? -1 : 0; fx += q * N1[i] * b.cx; fy += q * N1[i] * b.cy; });
        assert.ok(Math.hypot(fx, fy) < 1e-3, `düyün ${nd.c},${nd.r}`);
    }
    assert.ok(Math.min(...s.solve().u.map(u => u.y)) < 0);
});

test("limits: yield force, Euler force and their crossover with length", () => {
    const short = T.limits(M(0, 0, 1, 0)), long = T.limits(M(0, 0, 2, 0));
    near(short.tension, 235e6 * 2.7e-3);
    near(long.euler, Math.PI ** 2 * 210e9 * 5.79e-6 / 36);
    near(short.euler / long.euler, 4);
    assert.equal(short.slender, false);
    assert.equal(long.slender, true);
    assert.equal(T.failMode(M(0, 0, 2, 0), -1), "buckle");
    assert.equal(T.failMode(M(0, 0, 1, 0), -1), "crush");
    assert.equal(T.failMode(M(0, 0, 2, 0), 1), "tension");
});

test("mechanisms are found and the free joint is named; missing road is reported", () => {
    const s = T.createSolver(T.starter());
    assert.equal(s.stable, false);
    assert.equal(s.free.name, "D4");
    const square = [M(0, 0, 1, 0), M(1, 0, 1, 1), M(0, 0, 0, 1), M(0, 1, 1, 1)];
    assert.equal(T.createSolver(square).stable, false);
    assert.equal(T.road(square).ok, false);
    assert.deepEqual(T.road(square).gap, {c: 1, r: 0});
    assert.equal(T.createSolver([]).stable, false);
    assert.equal(T.road(T.PRESETS.warren.make()).ok, true);
});

test("cables carry tension only and go slack under compression", () => {
    const m = [M(0, 0, 1, 0), M(1, 0, 2, 0), M(0, 0, 1, 1), M(1, 1, 2, 0), M(1, 0, 1, 1)];
    // Üst düyünə qüvvə: şaquli tros sıxılmalı idi — boşalır.
    const wide = [M(0, 0, 2, 0), M(2, 0, 4, 0), M(4, 0, 6, 0), M(6, 0, 8, 0), M(0, -2, 2, 0, "cable"), M(8, -2, 6, 0, "cable"), M(0, 0, 2, 1), M(2, 1, 4, 0), M(4, 0, 6, 1), M(6, 1, 8, 0), M(2, 0, 2, 1), M(6, 0, 6, 1), M(2, 1, 4, 1), M(4, 1, 6, 1), M(4, 0, 4, 1)];
    const r = T.createSolver(wide).solve(new Map([[T.keyOf(2, 0), 2e5]]));
    assert.ok(r.ok);
    wide.forEach((q, i) => { if (q.mat === "cable") assert.ok(r.N[i] >= 0); });
    assert.equal(r.N[4], 0);
    assert.ok(T.createSolver(m).free);                                  // sağ ucu dayaqsız: mexanizm
});

test("truck loads are shared by the lever rule and vanish outside the span", () => {
    const deck = T.road(T.PRESETS.pratt.make()).deck;
    const sum = x => [...T.truckLoads(deck, 20000, x).values()].reduce((a, b) => a + b, 0);
    near(sum(14), 20000 * 9.81 / 2);
    assert.equal(sum(-1), 0);
    assert.equal(sum(40), 0);
    near(T.AXLES.reduce((a, b) => a + b.k, 0), 1);
});

test("tasks are reachable: Warren carries 20 t, buckles at 40 t; cheap and light 30 t designs exist", () => {
    const warren = T.PRESETS.warren.make();
    assert.ok(T.envelope(warren, 20000).safety > 1.2);
    const over = T.envelope(warren, 40000);
    assert.ok(over.safety < 1);
    assert.equal(T.failMode(warren[over.worst], over.peak[over.worst].N), "buckle");
    const cheap = [], light = [];
    for (let c = 0; c < 8; c++) { cheap.push(M(c, 0, c + 1, 0, "timber")); light.push(M(c, 0, c + 1, 0, "timber")); }
    for (let c = 1; c < 8; c++) { cheap.push(M(c, 0, c, -1, "timber")); light.push(M(c, 0, c, -2, "steel")); }
    for (let c = 1; c < 7; c++) { cheap.push(M(c, -1, c + 1, -1, "cable")); light.push(M(c, -2, c + 1, -2, "cable")); }
    cheap.push(M(0, 0, 1, -1, "timber"), M(8, 0, 7, -1, "timber")); light.push(M(0, 0, 1, -2, "cable"), M(8, 0, 7, -2, "cable"));
    for (let c = 1; c < 4; c++) { cheap.push(M(c, -1, c + 1, 0, "timber"), M(8 - c, -1, 7 - c, 0, "timber")); light.push(M(c, 0, c + 1, -2, "timber"), M(8 - c, 0, 7 - c, -2, "timber")); }
    assert.ok(T.envelope(cheap, 30000).safety > 1 && T.totals(cheap).cost <= 9000);
    assert.ok(T.envelope(light, 30000).safety >= 2 && T.totals(light).mass <= 4500);
    // 60 t: birinci dağılan çubuq dartılmadan qırılır (əyilmədən yox).
    const sol = T.createSolver(cheap), deck = T.road(cheap).deck;
    let first = null;
    for (let x = 0; x < 30 && !first; x += 0.05) { const N = sol.solve(T.truckLoads(deck, 60000, x)).N; const i = cheap.findIndex((m, k) => T.ratio(m, N[k]) >= 1); if (i >= 0) first = T.failMode(cheap[i], N[i]); }
    assert.equal(first, "tension");
});

test("design editing: splitting at joints, length limit, broken saves", () => {
    let r = T.addMember([], {c: 0, r: 0}, {c: 2, r: 0}, "steel");
    r = T.addMember(r.list, {c: 1, r: 0}, {c: 1, r: 1}, "steel");
    assert.equal(r.list.length, 3, "uzun çubuq yeni düyündə bölünür");
    assert.equal(T.addMember(r.list, {c: 1, r: 0}, {c: 1, r: 1}, "timber").list.length, 3, "təkrar yoxdur");
    assert.equal(T.addMember([], {c: 0, r: 0}, {c: 4, r: 0}, "steel").ok, false);
    for (const bad of [null, "x", 5, {}]) assert.equal(T.cleanDesign(bad), null);
    assert.deepEqual(T.cleanDesign([null, [0, 0, 99, 0, 1], ["a"], [0, 0, 1, 0, 9], [0, 0, 0, 0, 1]]), []);
    const w = T.PRESETS.warren.make();
    assert.equal(T.cleanDesign(JSON.parse(JSON.stringify(T.packDesign(w)))).length, w.length);
    assert.equal(T.nameOf(3, 1), "D4");
    assert.deepEqual(T.parseName(" d4 "), {c: 3, r: 1});
    assert.equal(T.parseName("Z9"), null);
});

test("collapse physics: the span falls into the river, stays finite, timber floats", () => {
    const m = T.PRESETS.weak.make(), s = T.createSolver(m);
    const fall = F.createFall({members: m, nodes: s.nodes, u: s.rest.u, broken: [13], truck: {x: 14, speed: 4}});
    const seen = new Set();
    for (let i = 0; i < 60 * 9; i++) for (const e of fall.advance(1 / 60)) seen.add(e.kind + (e.car ? "-car" : ""));
    assert.ok(seen.has("break") && seen.has("splash") && seen.has("splash-car"));
    for (const p of fall.pts) assert.ok(Number.isFinite(p.x) && p.y >= F.BED - 0.01 && p.y < 5);
    assert.ok(fall.pts[fall.car.front].y < F.WATER);
});
