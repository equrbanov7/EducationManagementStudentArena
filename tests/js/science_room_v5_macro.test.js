"use strict";
// «Mərkəzi Bank kreslosu»: gecikmələr, Teylor qaydası, sıfır həddi, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-macro-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "macro_model.js"), path.join(tmp, "macro_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "macro_model.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const fill = (list, n = 16) => [...list, ...Array(n).fill(list.at(-1))].slice(0, n);
const ever = (k, id, rates) => { const p = M.simulate(id, rates); for (let q = 1; q <= rates.length; q++) if (M.checks[k](id, p.slice(0, q + 1))) return q; return 0; };

test("Taylor rule: neutral 7 %, reacts more than one-for-one, never below zero", () => {
    near(M.taylor({pi: 4, y: 0}), 7); near(M.taylor({pi: 6, y: 0}), 10); near(M.taylor({pi: 4, y: 2}), 8);
    assert.equal(M.taylor({pi: -3, y: -8}), 0);
});
test("steady state: on target with a neutral rate the economy stays put", () => {
    let s = {t: 100, pi: 4, y: 0, e: 4, c: 0.8, i: 7};
    for (let k = 0; k < 60; k++) s = M.step(s, 7, "calm");
    near(s.pi, 4, 0.7); near(s.y, 0, 0.7);
});
test("policy lags: output moves after 1 quarter, inflation after 2, both down when the rate rises", () => {
    for (const id of ["calm", "boom", "oil"]) {
        const im = M.impulse(id, [12, 12, 12, 12]);
        assert.deepEqual(M.lags(im), {y: 1, pi: 2});
        near(im.y[1], -0.22, 1e-9); near(im.pi[1], 0, 1e-9); assert.ok(im.pi[4] < im.pi[2]);
    }
    const down = M.impulse("boom", [2, 2, 2]); assert.ok(down.d < 0 && down.y[1] < 0);
    assert.equal(M.impulse("calm", [9.5, 10]), null);
});
test("loss, unemployment, basket and sacrifice ratio", () => {
    near(M.loss({pi: 6, y: -3}), 13); near(M.unemployment({y: -4}), 8);
    near(M.basket([{pi: 9}, {pi: 4}, {pi: 4}, {pi: 4}, {pi: 4}]), 100 * 1.01 ** 4);
    near(M.sacrifice([{pi: 14, y: 0}, {pi: 10, y: -4}, {pi: 4, y: -4}]), 0.2);
    assert.equal(M.sacrifice([{pi: 4, y: 0}, {pi: 4, y: 0}]), null);
});
test("rate is clamped at zero and at the ceiling", () => {
    assert.equal(M.step(M.startState("zero"), -5, "zero").i, 0);
    assert.equal(M.step(M.startState("high"), 99, "high").i, M.I_MAX);
});
test("every scenario task is reachable, and doing nothing does not solve it", () => {
    const plans = {
        soft: ["calm", [15.75, 14.75, 13.5, 12, 10.5, 9.25, 8, 7.5, 7, 7, 6.5, 6.5, 6.75, 6.75]], boom: ["boom", [9, 12, 12, 11, 10, 8, 7, 7, 7, 7]],
        disinflation: ["high", [22, 20, 18, 15, 13, 11, 9, 8, 7]], zero: ["zero", [0, 0, 0, 0, 0, 1, 4, 5, 6]], better: ["oil", fill([8, 2, 1, 3, 5, 6, 7])],
    };
    for (const [k, [id, rates]] of Object.entries(plans)) {
        assert.ok(ever(k, id, rates), `${k} alınmadı: ` + M.simulate(id, rates).map(s => `${s.pi.toFixed(1)}/${s.y.toFixed(1)}`).join(" "));
        assert.equal(ever(k, id, Array(16).fill(M.SCENARIOS[id].start.i)), 0, k + ": heç nə etmədən alınır");
    }
    assert.equal(ever("zero", "zero", M.taylorPath("zero").slice(1).map(s => s.i)), 0);
});
test("headlines exist for every state and scenario", () => {
    for (const id of Object.keys(M.SCENARIOS)) for (let q = 0; q <= 16; q++) { const h = M.headline(id, M.taylorPath(id, q)); assert.ok(h.title.length > 8 && h.sub.length > 5 && h.title.length < 75, h.title + "|" + h.sub); }
});
