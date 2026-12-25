"use strict";
// Laboratoriya v5 · «Bakteriyalar və antibiotik» — modelin yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "med-microbe-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "med_microbe_model.js"), path.join(tmp, "med_microbe_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "med_microbe_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b} (±${e})`);

test("temperature: optimum at 37 °C, no growth outside the cardinal limits", () => {
    near(M.doubling(37), 25, 1e-9);
    assert.equal(M.mu(5), 0); assert.equal(M.mu(46), 0);
    for (const T of [20, 30, 36, 38, 44]) assert.ok(M.mu(T) < M.mu(37), String(T));
    assert.ok(M.mu(44) < M.mu(42));
});

test("growth curve: lag, exponential slope μ and the plateau", () => {
    near(M.cells(0, 37), 1e5, 1e-6);
    const t = 4, slope = Math.log(M.cells(t + 0.5, 37) / M.cells(t, 37)) / 0.5;
    near(slope / M.mu(37), 1, 0.03);
    assert.ok(M.cells(0.4, 37) < 1e5 * Math.exp(M.mu(37) * 0.4) * 0.8);       // lag: ideal artımdan geridədir
    near(M.cells(40, 37) / M.G.Nmax, 1, 1e-6);
});

test("doubling time from two exponential points is within 10 %, lag and plateau points mislead", () => {
    for (const T of [20, 30, 37, 43]) for (let s = 1; s < 25; s++) {
        const p = M.samples(T, s).filter(q => q.N > 1e6 && q.N < 2e8), r = M.fromPair(p[0], p[p.length - 1]);
        assert.ok(r.n > 3); near(r.td / M.doubling(T), 1, 0.1);
    }
    const all = M.samples(37, 3); assert.ok(M.fromPair(all[0], all[40]).td > 1.4 * M.doubling(37));
});

test("plate counts: Poisson mean and the CFU formula", () => {
    const r = M.rng(9), C = 1.2e8; let sum = 0; for (let i = 0; i < 4000; i++) sum += M.plate(C, 5, r);
    near(sum / 4000, 120, 1);
    near(M.cfu(120, 5), 1.2e8, 1);
    let small = 0; for (let i = 0; i < 4000; i++) small += M.poisson(3, r); near(small / 4000, 3, 0.12);
    for (let s = 1; s < 300; s++) { const c = M.stock(s); assert.ok([4, 5, 6].some(k => M.countable(c * 10 ** -k * M.VOLUME)), "seed " + s); }
});

test("discs: zone falls with MIC, never below the disc; classes and MIC reading", () => {
    const A = M.DRUGS[0]; assert.equal(M.zone(A, 1), 26); assert.equal(M.zone(A, 2), 23); assert.equal(M.zone(A, 1e6), 6);
    const cls = M.STRAINS.map(s => M.DRUGS.map(d => M.classify(d, M.zone(d, s[d.id]))).join(""));
    assert.deepEqual(cls, ["SSIR", "RSSR"]);
    assert.equal(M.readMic(8), 8); assert.ok(M.grows(4, 8) && !M.grows(8, 8));
    assert.equal(M.STRAINS[1].A / M.STRAINS[0].A, 32);
});

test("course: untreated grows, a short course relapses enriched in resistant cells, a full one clears", () => {
    const none = M.course(0, 1), short = M.course(3, 1), full = M.course(7, 1), low = M.course(7, 0.5);
    assert.ok(!none.cured && none.share < 1e-4);
    assert.ok(!short.cured && short.share > 1000 * short.share0, String(short.share));
    assert.ok(full.cured && full.clearDay < 7, String(full.clearDay));
    assert.ok(!low.cured && low.share > 0.9);                                  // az doza: yalnız davamlılar qalır
    assert.equal(full.pts.length, M.B.days * 24 + 1);
});

test("the last task needs a relapse and a cure at the same dose", () => {
    const a = {days: 3, dose: 1, cured: false}, b = {days: 7, dose: 1, cured: true};
    assert.ok(M.courseDone([a, b])); assert.ok(!M.courseDone([b])); assert.ok(!M.courseDone([{...a, dose: 0.5}, b])); assert.ok(!M.courseDone([{...a, days: 0}, b]));
});
