"use strict";
// PID tənzimləyici (pid): dron fizikası, qalıq xəta, pillə cavabının ölçüləri, yığılma, külək, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pid-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "pid_model.js"), path.join(tmp, "pid_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "pid_model.js")).href);
});
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≈ ${b}`);
const step = (o, a = 3, b = 6) => M.analyseStep(M.simulate({z0: a, target: b, ...o}).samples, a, b);
const GOOD = {kp: 30, ki: 15, kd: 12};

test("hovering needs exactly m·g; terminal fall speed is sqrt(m·g/c)", () => {
    const d = M.createDrone({z: 5}); d.T = 1.2 * 9.81;
    for (let i = 0; i < 500; i++) d.step({T: 1.2 * 9.81}, {x: 0, z: 0}, 0.01);
    near(d.z, 5, 1e-9);
    const f = M.createDrone({z: 13}); let v = 0;
    for (let i = 0; i < 900; i++) { f.z = 13; f.step({T: 0}, {x: 0, z: 0}, 0.01); v = f.vz; }
    near(-v, Math.sqrt(1.2 * 9.81 / M.DRONE.cz), 0.05);
});

test("thrust is limited and lags behind the command (63 % after one time constant)", () => {
    const d = M.createDrone({z: 5});
    for (let i = 0; i < 7; i++) d.step({T: 999}, {x: 0, z: 0}, 0.01);
    near(d.T / M.DRONE.tMax, 0.63, 0.02);
    for (let i = 0; i < 100; i++) d.step({T: 999}, {x: 0, z: 0}, 0.01);
    assert.ok(d.T <= M.DRONE.tMax);
});

test("P-only control leaves the steady error m·g/Kp, integral removes it", () => {
    for (const kp of [12, 24, 40]) near(step({kp, ki: 0, kd: 8}).error, M.theoryError(kp, 1.2), 0.01, `Kp ${kp}`);
    const heavy = M.simulate({kp: 24, ki: 0, kd: 8, z0: 6, target: 6, parcelAt: 1}).samples.at(-1)[1];
    near(6 - heavy, 1.7 * 9.81 / 24, 0.01, "bağlama ilə");
    near(step(GOOD).error, 0, 0.01);
    assert.equal(M.theoryError(0, 1), Infinity);
});

test("step metrics match an analytic second-order response", () => {
    const z = 0.4, w = 2, wd = w * Math.sqrt(1 - z * z), s = [];
    for (let t = 0; t <= 12; t += 0.01) s.push([t, 2 + 3 * (1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z / Math.sqrt(1 - z * z) * Math.sin(wd * t)))]);
    const a = M.analyseStep(s, 2, 5);
    near(a.overshoot, 100 * Math.exp(-Math.PI * z / Math.sqrt(1 - z * z)), 0.1);
    near(a.error, 0, 0.001);
    assert.ok(a.settling > 3 && a.settling < 4.2 && a.steady);
    const down = M.analyseStep(s.map(([t, y]) => [t, 7 - y]), 5, 2);
    near(down.overshoot, a.overshoot, 1e-6);
    assert.equal(M.analyseStep(s.slice(0, 100), 2, 5).settling, null, "hələ qərarlaşmayıb");
});

test("tuning, parcel and gust tasks are reachable even with sensor noise", () => {
    const n = {...GOOD, noise: M.DRONE.noise, rng: M.seeded(5)}, a = step(n);
    assert.ok(a.overshoot < 10 && a.settling < 3 && Math.abs(a.error) < 0.05, JSON.stringify(a));
    const dev = o => M.simulate({z0: 6, target: 6, ...o}).samples.map(([t, y]) => [t, Math.abs(6 - y)]);
    const parcel = dev({...n, parcelAt: 1}).filter(p => p[1] > 0.1).at(-1)[0];
    assert.ok(parcel - 1 < 3, String(parcel));
    assert.ok(Math.max(...dev({...n, gustT: 1, gust: -12}).map(p => p[1])) < 0.5);
    assert.ok(Math.max(...dev({kp: 12, ki: 4, kd: 5, gustT: 1, gust: -12}).map(p => p[1])) > 0.5, "zəif ayar küləyə davam gətirmir");
    assert.ok(step({kp: 40, ki: 0, kd: 0}).overshoot > 30, "söndürməsiz dron yellənir");
});

test("integral wind-up: the same large step overshoots far more without protection", () => {
    const on = step({...GOOD, time: 12}, 3, 10), off = step({...GOOD, anti: false, time: 12}, 3, 10);
    assert.ok(off.overshoot - on.overshoot > 15, `${on.overshoot} ${off.overshoot}`);
});

test("PID terms: derivative acts on the measurement, output is clamped, gust is a smooth pulse", () => {
    const p = M.createPid({kp: 1, ki: 0, kd: 5, lo: 0, hi: 30});
    p.step(0, 2, 0.01);
    assert.equal(p.step(20, 2, 0.01), 18, "hədəf atlayanda D zərbə vermir");
    assert.equal(p.step(100, 2, 0.01), 30); assert.ok(p.sat);
    assert.equal(M.gustAt(-1, 9), 0); near(M.gustAt(0.8, 9), 9, 1e-9); assert.equal(M.gustAt(2, 9), 0);
});

test("horizontal wind is held by tilting into it", () => {
    const d = M.createDrone({z: 5, x: 8}), px = M.createPid({kp: 8, ki: 3, kd: 10, lo: -25, hi: 25}), pz = M.createPid({...GOOD, lo: 0, hi: 30});
    for (let i = 0; i < 3000; i++) d.step({T: pz.step(5, d.z, 0.01) / Math.cos(d.tilt * Math.PI / 180), tilt: px.step(8, d.x, 0.01)}, {x: 8, z: 0}, 0.01);
    near(d.x, 8, 0.05); near(d.z, 5, 0.05);
    near(Math.tan(d.tilt * Math.PI / 180), -M.DRONE.cx * 64 / (1.2 * 9.81), 0.02);
});
