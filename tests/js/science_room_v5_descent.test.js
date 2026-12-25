"use strict";
// Laboratoriya v5 · «Qradiyent enişi» — optimallaşdırıcılar nəzəriyyə ilə tutuşdurulur.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "descent-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "descent_model.js"), path.join(tmp, "descent_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "descent_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b} (±${e})`);
const go = (s, p, start, seed = 1) => M.run(M.SURF[s], start || M.SURF[s].start, {opt: "gd", lr: 0.1, beta: 0.9, sigma: 1, ...p}, M.mulberry(seed));

test("analytic gradients agree with finite differences, minima are real", () => {
    const rng = M.mulberry(3), e = 1e-5;
    for (const [id, s] of Object.entries(M.SURF)) {
        const [x0, x1, y0, y1] = s.dom;
        for (let i = 0; i < 40; i++) {
            const x = x0 + rng() * (x1 - x0), y = y0 + rng() * (y1 - y0), [a, b] = s.g(x, y);
            near(a, (s.f(x + e, y) - s.f(x - e, y)) / (2 * e), 1e-3); near(b, (s.f(x, y + e) - s.f(x, y - e)) / (2 * e), 1e-3);
            assert.ok(s.f(x, y) >= s.f0 - 1e-9, id);
        }
        near(Math.hypot(...s.g(...s.min)), 0, 1e-8);
    }
    near(M.SURF.rosen.min[0], 1, 1e-9);
});

test("one GD step on a quadratic multiplies the error by (1 − ηL)", () => {
    const s = M.SURF.bowl, r = M.runner(s, [1, 0], {opt: "gd", lr: 0.1});
    M.step(s, r); near(r.x, 1 - 0.1 * 2.5, 1e-12);
});

test("critical rate is exactly 2/L: just below converges, just above flies off", () => {
    near(M.critical(M.SURF.bowl), 0.8, 1e-12); near(M.critical(M.SURF.valley), 0.25, 1e-12);
    assert.equal(go("bowl", {lr: 0.79}).state, "ok"); assert.equal(go("bowl", {lr: 0.81}).state, "off");
    assert.equal(go("valley", {lr: 0.24}).state, "ok"); assert.equal(go("valley", {lr: 0.26}).state, "off");
});

test("valley: tiny rate crawls, the best rate 2/(L+µ) needs under 50 steps", () => {
    assert.ok(go("valley", {lr: 0.02}).n > 200);
    const best = go("valley", {lr: 2 / 8.4}); assert.equal(best.state, "ok"); assert.ok(best.n < 50, String(best.n));
});

test("local minimum: GD is trapped, momentum rolls over the barrier", () => {
    const s = M.SURF.wells, a = go("wells", {lr: 0.02}); assert.equal(a.state, "flat"); near(a.x, s.local[0], 0.01);
    const b = go("wells", {opt: "mom", lr: 0.02, beta: 0.9}); assert.equal(b.state, "ok"); near(b.x, s.min[0], 0.06);
});

test("saddle: on the ridge GD stops at (0; 0), noisy gradient escapes", () => {
    const a = go("saddle", {lr: 0.1}); assert.equal(a.state, "flat"); near(a.x, 0, 0.01); near(a.y, 0, 1e-12);
    for (const seed of [1, 2, 3, 4]) assert.equal(go("saddle", {opt: "sgd", lr: 0.05, sigma: 0.5}, null, seed).state, "ok", String(seed));
});

test("Adam's first step has length η in each coordinate", () => {
    const s = M.SURF.rosen, r = M.runner(s, [-1.3, 0.6], {opt: "adam", lr: 0.05}); M.step(s, r);
    near(Math.abs(r.x + 1.3), 0.05, 1e-6); near(Math.abs(r.y - 0.6), 0.05, 1e-6);
});

test("race winner is the first to arrive; without arrivals the lowest one", () => {
    assert.equal(M.winner([{state: "ok", n: 90, f: 0}, {state: "ok", n: 40, f: 0}, {state: "off", n: 3, f: 9}]).n, 40);
    assert.equal(M.winner([{state: "limit", n: 500, f: 2}, {state: "limit", n: 500, f: 1}, {state: "off", n: 3, f: 0}]).f, 1);
});

test("regression: analytic line, MSE gradient, GD reaches 1 %, degenerate data refused", () => {
    const pts = [[1, 3], [2, 5], [3, 7], [4, 9]], s = M.fit(pts); near(s.k, 2, 1e-12); near(s.b, 1, 1e-12);
    const r = M.regression([[0.5, 1.2], [1.2, 1.9], [2, 2.1], [3, 3.4], [4, 3.6], [4.6, 4.6]]);
    near(Math.hypot(...r.g(...r.min)), 0, 1e-9);
    const q = M.run(r, [-1, 4], {opt: "gd", lr: 0.09}, M.mulberry(1)); assert.equal(q.state, "ok");
    assert.equal(M.run(r, [-1, 4], {opt: "gd", lr: 2.1 / r.L}, M.mulberry(1)).state, "off");
    assert.equal(M.regression([[1, 1], [1, 3]]), null);
});
