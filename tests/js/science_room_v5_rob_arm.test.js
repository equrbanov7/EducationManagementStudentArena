"use strict";
// Robot əl (rob_arm): düz/tərs kinematika, Yakobian, momentlər, sürət profilləri, toqquşma, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rob-arm-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "rob_arm_model.js"), path.join(tmp, "rob_arm_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "rob_arm_model.js")).href);
});
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≈ ${b}`);
const D = Math.PI / 180;

test("forward kinematics: stretched, upright and a right-angle elbow", () => {
    near(M.fk([0, 0, 0]).t.x, 1.06, 1e-12); near(M.fk([Math.PI / 2, 0, 0]).t.z, 1.06, 1e-12);
    const f = M.fk([90 * D, -90 * D, -90 * D]);
    near(f.w.x, 0.42, 1e-12); near(f.w.z, 0.5, 1e-12); near(f.t.z, 0.36, 1e-12); near(f.phi, -Math.PI / 2, 1e-12);
});

test("inverse kinematics returns to the same point on both branches and flags unreachable points", () => {
    let n = 0;
    for (let x = -0.8; x <= 0.8; x += 0.1) for (let z = -0.5; z <= 0.7; z += 0.1) for (const br of [-1, 1]) {
        const s = M.ik({x, z}, br); if (!s.reach) continue;
        const t = M.fk(s.q).t; near(t.x, x, 1e-6); near(t.z, z, 1e-6); near(M.fk(s.q).phi, M.DOWN, 1e-9); assert.equal(Math.sign(s.q[1]), br); n++;
    }
    assert.ok(n > 200);
    const far = M.ik({x: 2, z: 0}); assert.equal(far.reach, false); near(Math.hypot(M.fk(far.q).w.x, M.fk(far.q).w.z), 0.92, 1e-5);
    assert.ok(M.ik({x: 0, z: -0.14}).q.every(Number.isFinite), "çiyin oynağının özü");
});

test("Jacobian: determinant, numeric derivative, singular pose, ellipse area", () => {
    const q = [40 * D, -70 * D, 0], h = 1e-6, J = M.jacobian(q);
    for (const j of [0, 1]) { const r = q.slice(); r[j] += h; near((M.fk(r).w.x - M.fk(q).w.x) / h, J[0][j], 1e-5); near((M.fk(r).w.z - M.fk(q).w.z) / h, J[1][j], 1e-5); }
    near(J[0][0] * J[1][1] - J[0][1] * J[1][0], M.det(q), 1e-12);
    const [a, b] = M.jointRates(q, 0.1, -0.05); near(J[0][0] * a + J[0][1] * b, 0.1, 1e-12); near(J[1][0] * a + J[1][1] * b, -0.05, 1e-12);
    const e = M.ellipse(q); near(e.a * e.b, Math.abs(M.det(q)), 1e-12);
    assert.equal(M.radialRate([0.3, 0, 0]), Infinity); assert.ok(M.radialRate([0.3, 5 * D, 0]) > 200); assert.ok(M.radialRate([0.3, 90 * D, 0]) < 40);
});

test("gravity torque equals the derivative of potential energy (virtual work)", () => {
    const U = (q, m) => { const {e, w, t} = M.fk(q), k = M.MASS; return M.G * (k.upper * e.z / 2 + k.elbow * e.z + k.fore * (e.z + w.z) / 2 + k.wrist * w.z + k.tool * (w.z + t.z) / 2 + m * t.z); };
    const q = [35 * D, -50 * D, -20 * D], h = 1e-6, tau = M.torques(q, 3);
    for (const j of [0, 1, 2]) { const a = q.slice(), b = q.slice(); a[j] += h; b[j] -= h; near((U(a, 3) - U(b, 3)) / (2 * h), tau[j], 1e-5); }
    near(M.torques([Math.PI / 2, 0, 0], 5)[0], 0, 1e-9); assert.ok(M.torques([0, 0, 0], 3)[0] > 75);
});

test("velocity profiles: trapezoid peaks at 4/3, cubic at 3/2 of the mean speed", () => {
    const q0 = M.ik(M.P).q, q1 = M.ik(M.Q).q;
    for (const k of ["trap", "cubic"]) {
        near(M.profile(k, 0.5), 0.5, 1e-12); near(M.profile(k, 1), 1, 1e-12);
        const m = M.measure(M.plan("line", q0, q1, k), 2); near(m.ratio, M.PEAK[k], 0.01, k); near(m.dev, 0, 1e-6); near(m.len, Math.hypot(0.5, 0.36), 1e-6);
    }
    assert.ok(M.measure(M.plan("joint", q0, q1), 2).dev > 0.02, "oynaq hərəkəti əyri yol verir");
    const p = M.plan("joint", [0, 1, 0], [150 * D, 1, 0]); near(p.tmin, 4 / 3, 0.02, "150° yolun 150 °/s həddi ilə vaxtı");
});

test("markers are reachable and collision free, both elbows at B", () => {
    for (const p of [M.P, M.Q, M.B]) { const s = M.ik(p, p.x > 0 ? -1 : 1); assert.ok(s.reach && M.inLimits(s.q)); assert.equal(M.collision(s.q), null); assert.equal(M.elbowUp(s.q), true); }
    const up = M.ik(M.B, 1).q, down = M.ik(M.B, -1).q;
    assert.equal(M.elbowUp(down), false); assert.equal(M.collision(down), null); assert.ok(M.inLimits(down)); assert.equal(M.sweep(M.plan("joint", up, down), false), null, "dirsəyi çevirmək olur");
    const a = M.ik(M.A, -1, -45 * D); assert.ok(a.reach); assert.equal(M.collision(a.q), null);
    assert.equal(M.collision(M.HOME), null); assert.ok(M.inLimits(M.HOME));
});

test("pick and place: the direct way hits the wall, going over it fits the takt", () => {
    const at = (p, dz = 0) => M.ik({x: p.x, z: p.z + dz}).q, up = 0.42;
    const pt = (q, grip, way = "line") => ({q, grip, way});
    const direct = M.simulate([pt(at(M.PICK, up), false), pt(at(M.PICK), false), pt(at(M.PICK), true), pt(at(M.PLACE), true), pt(at(M.PLACE), false)]);
    assert.equal(direct.hit.what, "wall");
    assert.equal(M.collision(M.ik(M.PICK, 1).q)?.what, "wall", "dirsək aşağı götürmək olmur");
    const over = [pt(at(M.PICK, up), false), pt(at(M.PICK), false), pt(at(M.PICK), true), pt(at(M.PICK, up), true), pt(at(M.PLACE, up), true), pt(at(M.PLACE), true), pt(at(M.PLACE), false)];
    const r = M.simulate(over, {load: 2}); assert.equal(r.hit, null); assert.ok(r.placed); assert.ok(r.T < M.TAKT * 0.8, `dövr ${r.T}`);
    assert.ok(M.simulate(over, {speed: 0.4}).T > M.TAKT, "yavaş proqram vaxta sığmır");
});

test("route finds a collision-free way between every pair of working poses", () => {
    const low = [M.PICK, M.PLACE].map(p => M.ik(p).q), set = [...low, M.HOME, M.ik(M.P).q, M.ik(M.Q).q, M.ik(M.B, 1).q, M.ik(M.B, -1).q, [0, 0, 0]];
    for (const a of set) for (const b of set) {
        const r = M.route(a, b); assert.ok(r, `${a.map(v => (v / D).toFixed(0))} → ${b.map(v => (v / D).toFixed(0))}`);
        let q = a; for (const p of r) { p.at(0).forEach((v, i) => near(M.wrap(v - q[i]), 0, 1e-6)); assert.equal(M.sweep(p, false), null); q = p.at(1); }
        q.forEach((v, i) => near(M.wrap(v - b[i]), 0, 1e-6));
    }
});
