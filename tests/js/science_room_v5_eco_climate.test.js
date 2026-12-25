"use strict";
// Yerin iqlim balansı (eco_climate): çılpaq planet, CO₂-nin ikiqat artması, əks əlaqələr, donmuş Yer, karbon dövranı, 100 il.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "climate-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "eco_climate_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≈ ${b}`);

test("bare planet is 255 K: (S(1−α)/4σ)^¼", () => {
    const T = M.equilibrium({air: false, ice: false}); near(T, Math.pow(1361 * 0.7 / 4 / 5.670374e-8, 0.25), 0.05); near(T, 254.6, 0.3);
});

test("pre-industrial Earth is balanced at 13.7 °C with 238 W/m² in and out", () => {
    near(M.absorbed(M.T0, {}), 238.2, 0.1); near(M.net(M.T0, {}), 0, 1e-6); near(M.equilibrium({}, 280), M.T0, 0.05);
});

test("CO₂ doubling: 3.7 W/m², 1.1 K without feedbacks, 2–4 K with them, logarithmic", () => {
    near(M.forcing(560), 3.71, 0.01);
    const off = M.equilibrium({C: 560, vapor: false, ice: false}) - M.T0, on = M.equilibrium({C: 560}) - M.T0;
    near(off, 1.11, 0.03); assert.ok(on > 2.3 && on < 4 && on > 2 * off, `ECS ${on}`);
    near(M.forcing(1120) - M.forcing(560), M.forcing(560), 1e-9);
});

test("snowball Earth has hysteresis", () => {
    const frozen = M.equilibrium({sun: 0.88}); assert.ok(frozen < 235);
    assert.ok(M.equilibrium({sun: 1}, frozen) < 240, "günəş 100 %-ə qayıdanda buz əriməir");
    assert.ok(M.equilibrium({sun: 1.38}, frozen) > 290, "çox güclü günəş əridir");
});

test("carbon cycle: starts at 425 ppm, about half of the emission stays in the air, falls after zero emission", () => {
    near(M.ppm(M.startCarbon()), 425, 1e-6);
    const flat = M.project(M.PATHS.flat), grow = flat[10][2] - flat[0][2], emitted = 10 * 41.5 / 3.664 / 2.124; near(grow / emitted, 0.5, 0.12);
    const zero = M.project(M.PATHS.zero); assert.ok(zero[100][2] < zero[25][2]); assert.ok(Math.abs(zero[100][1] - zero[25][1]) < 0.4);
});

test("two-box ocean: warming lags behind the equilibrium", () => {
    const s = {T: M.T0, D: M.T0}; for (let i = 0; i < 200; i++) M.step(s, {C: 560}, 0.1);
    const eq = M.equilibrium({C: 560}) - M.T0; assert.ok(s.T - M.T0 > 0.3 * eq && s.T - M.T0 < 0.85 * eq);
});

test("tasks are reachable: clouds compensate, the 1.7 °C path exists and the default path misses it", () => {
    let ok = false; for (let c = 50.5; c < 60; c += 0.5) if (Math.abs(M.equilibrium({C: 560, cloud: c}) - M.T0) <= 0.3) ok = true; assert.ok(ok);
    const max = p => Math.max(...M.project(p).map(r => r[1])), good = [41.5, 25, 8, 0, 0];
    assert.ok(max(good) <= 1.7 && M.steepest(good) <= 0.7); assert.ok(max(M.PATHS.flat) > 1.8 && max(M.PATHS.rise) > 3); assert.ok(M.steepest(M.PATHS.zero) > 0.7);
});
