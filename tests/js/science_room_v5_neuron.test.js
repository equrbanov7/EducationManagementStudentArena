"use strict";
// Laboratoriya v5 · «Neyronun impulsu» — Hodckin–Haksli modelinin məlum nəticələrlə yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "neuron-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "neuron_model.js"), path.join(tmp, "neuron_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "neuron_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b} (±${e})`);
const run = (o) => M.trial({mode: "single", I: 15, gap: 10, T: 6.3, ttx: 0, tea: 0, ...o});

test("resting state: about −65 mV with the textbook gates m 0,053, h 0,596, n 0,318", () => {
    const s = M.rest({T: 6.3});
    near(s[0], -65, 0.05); near(s[1], 0.053, 0.001); near(s[2], 0.596, 0.002); near(s[3], 0.318, 0.001);
    near(M.rates(-40).am, 1, 1e-6); near(M.rates(-55).an, 0.1, 1e-6);          // 0/0 nöqtələri
});

test("threshold for a 1 ms pulse is ~7 µA/cm²; the response is all-or-none", () => {
    const th = M.threshold();
    assert.ok(th > 5.5 && th < 8, String(th));
    assert.equal(run({I: th - 0.3}).spikes.length, 0);
    const peaks = [th + 1, 2 * th, 4 * th].map(I => run({I}).spikes[0].V);
    assert.ok(peaks.every(v => v > 30 && v < 50), peaks.join());
    assert.ok(Math.max(...peaks) - Math.min(...peaks) < 10, peaks.join());
    assert.ok(run({I: th - 0.3}).max < -40);
});

test("the undershoot goes below rest but never below E_K", () => {
    const r = run({}), min = Math.min(...r.V);
    assert.ok(min < -70 && min > M.HH.EK, String(min));
});

test("refractory period: a short gap gives one spike, a long one gives two", () => {
    const n = gap => run({mode: "double", gap, I: 12}).spikes.length;
    assert.equal(n(5), 1); assert.equal(n(25), 2);
});

test("sustained current: silence, then about 50–110 Hz, rising with current", () => {
    assert.equal(run({mode: "step", I: 4}).freq, 0);
    const f = [8, 12, 20, 35].map(I => run({mode: "step", I}).freq);
    near(run({mode: "step", I: 10}).freq, 68, 4);                               // məlum qiymət ≈ 68 Hs
    assert.ok(f[0] > 45 && f[3] < 130 && f[0] < f[1] && f[1] < f[2] && f[2] < f[3], f.join());
});

test("TTX abolishes the spike, TEA widens it, warmth shortens it", () => {
    assert.equal(run({I: 40, ttx: 1}).spikes.length, 0);
    const w = run({}).width;
    assert.ok(run({tea: 0.8}).width > 1.3 * w, `${w} → ${run({tea: 0.8}).width}`);
    assert.ok(run({T: 18.5, I: 20}).width < w / 2);
});

test("conduction: squid-like fibre ≈ 20 m/s, myelin is far faster, saltatory delay is stepwise", () => {
    near(M.speed({myelin: false, d: 500, T: 18.5}), 19.7, 1);                   // ölçülmüş 18,8–21 m/s
    near(M.speed({myelin: true, d: 10, T: 37}), 60, 1e-9);
    const a = {myelin: true, d: 10, T: 6.3};
    near(M.delay(20, a), 20 / M.speed(a), 1e-9);
    near(M.delay(5, a), M.delay(5.3, a), 1e-9);
    const tr = run({}), ax = {myelin: false, d: 10, T: 6.3}, t = tr.spikes[0].t + M.delay(10, ax);
    near(M.axonV(tr, 10, t, ax), tr.spikes[0].V, 0.5);                          // sönmür
    const weak = run({I: 4}); assert.ok(Math.abs(M.axonV(weak, 10, 4, ax) - weak.V0) < 0.1);
});
