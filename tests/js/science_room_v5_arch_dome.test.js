"use strict";
// Memarlıq · Tağ və günbəz: zəncir, təzyiq xətti, dayanma həddi, dayaq, uçma, membran qüvvələri.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "arch-dome-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "arch_dome_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e, msg) => assert.ok(Math.abs(a - b) <= e, `${msg || ""} ${a} ≠ ${b}`);
const arch = (shape, t, P = 0, x = 0, rise = 4) => { const a = M.buildArch({shape, t, rise}), l = M.loadsOf(a, P, x); return {a, l, r: M.analyse(a, l)}; };

test("catenary: length and sag invert each other, and the relaxed rope hangs on that curve", () => {
    for (const f of [1.2, 3, 4.6]) near(M.sagOf(M.chainLength(f)), f, 1e-6);
    near(M.chainLength(0.05), 8 + 8 / 3 * 0.05 ** 2 / 8, 1e-4, "yastı zəncir: L ≈ l + 8f²/3l");
    const rope = M.createRope(11); rope.setLength(12.5);
    for (let i = 0; i < 1500; i++) rope.step(1 / 60);
    const f = M.sagOf(12.5), a = M.catenaryA(f); near(rope.sag(), f, 0.04);
    for (const p of rope.nodes) near(p.y, -f + a * (Math.cosh(p.x / a) - 1), 0.05);
});
test("semicircular arch: mass and the classical limit t/R ≈ 0.107 (Milankovitch, Heyman)", () => {
    const {a, r} = arch("round", 0.6); near(a.weight, Math.PI * 4 * 0.6 * M.GAMMA, 0.02 * a.weight);
    near(M.limitRatio(), 0.107, 0.0015); assert.ok(r.ok && r.low.H < r.best.H && r.best.H < r.high.H);
    near(r.best.V, a.weight / 2, 0.01 * a.weight, "simmetriya");
    assert.ok(!arch("round", 0.36).r.ok); assert.ok(arch("round", 0.46).r.ok, "tapşırıq həddi 0,115 çatandır");
});
test("an inverted chain carries itself along its centre line; other shapes do not", () => {
    for (const f of [2, 3, 4]) assert.ok(arch("chain", 0.3, 0, 0, f).r.need < 0.02);
    assert.ok(arch("round", 0.3).r.need > 1);
    const {r} = arch("chain", 0.4, 0, 0, 3), a = M.catenaryA(3), w = 0.4 * M.GAMMA; near(r.best.H, w * a, 0.04 * w * a, "zəncirin H = q·a");
});
test("the thrust line through three points satisfies equilibrium of moments", () => {
    const {a, l} = arch("round", 0.8, 50, -1.5), q = M.lineThrough(a, l, [0.2, -0.1, 0.4]);
    near(q.s[0], 0.2, 1e-9); near(q.s[M.SIDE], -0.1, 1e-9); near(q.s.at(-1), 0.4, 1e-9);
    const L = q.pts[0], R = q.pts.at(-1); near(l.reduce((s, p) => s + p.w * (p.x - L.x), 0), q.Vr * (R.x - L.x) - q.H * (R.y - L.y), 1e-6);
});
test("pointed arch pushes less; load at the side is worse; middle third can be reached by hand", () => {
    assert.ok(arch("pointed", 0.6).r.low.H < 0.8 * arch("round", 0.6).r.low.H);
    assert.ok(arch("round", 0.6, 60, 0).r.need > 1 && !arch("round", 0.6, 60, 0).r.ok);
    const a = M.buildArch({shape: "round", t: 1.5}), l = M.loadsOf(a); let hits = 0;
    for (let e = -0.4; e <= 0.4; e += 0.04) for (let c = -0.4; c <= 0.4; c += 0.04) { const q = M.lineThrough(a, l, [e, c, e]); if (q && q.worst <= 1 / 3) hits++; }
    assert.ok(hits >= 8, `əl ilə tapılan hallar: ${hits}`);
});
test("pier: overturning moments, wide pier or tie saves the arch", () => {
    const {a, r} = arch("round", 0.7), n = (pier, tie) => M.pierSafety(a, r.low, {pier, tall: 5, tie}).n;
    assert.ok(n(1) < 1 && n(2) > 1 && n(1, true) === Infinity);
    near(M.pierSafety(a, r.low, {pier: 1, tall: 5, tie: true}).tie, r.low.H, 1e-9);
});
test("collapse: five hinges alternate, energy falls, stones end on the ground", () => {
    const {a, r} = arch("round", 0.32), c = M.createCollapse(a, r, {tall: 3}); assert.equal(c.hinges.length, 5);
    const sg = c.hinges.map(i => Math.sign(r.best.s[i])); for (let i = 1; i < 5; i++) assert.notEqual(sg[i], sg[i - 1]);
    let k = 0; while (!c.done && k++ < 3000) c.step(1 / 60);
    assert.ok(c.done && c.body.every(b => Number.isFinite(b.x) && b.y < -2 && b.y >= -3));
    for (const x of [-3, -2, 2, 3]) { const q = arch("round", 0.5, 150, x), f = M.createCollapse(q.a, q.r, {tall: 3}); for (let i = 0; i < 400; i++) f.step(1 / 60); assert.ok(f.body.every(b => Number.isFinite(b.x + b.y + b.r)), `yük x = ${x}`); }
    const s = M.createCollapse(a, r, {tall: 3, spread: true}); for (let i = 0; i < 400; i++) s.step(1 / 60); assert.ok(s.body.every(b => Number.isFinite(b.x + b.y)));
});
test("dome membrane: hoop force changes sign at 51.83°, ring balances the half dome", () => {
    near(M.PHI0, 51.83, 0.01); near(M.shell(M.PHI0, 6, 0.3).hoop, 0, 1e-9); assert.ok(M.shell(40, 6, 0.3).hoop < 0 && M.shell(70, 6, 0.3).hoop > 0);
    const q = M.GAMMA * 0.3; near(M.shell(0, 6, 0.3).merid, -q * 6 / 2, 1e-9); near(M.shell(90, 6, 0.3).merid, -q * 6, 1e-9);
    let sum = 0; for (let p = M.PHI0; p < 90; p += 0.01) sum += M.shell(p, 6, 0.3).hoop * 6 * 0.01 * M.RAD; near(M.ringForce(90, 6, 0.3), sum, 0.05); near(M.edgeRing(90, 6, 0.3), 0, 1e-9);
    assert.equal(M.rodFor(M.ringForce(90, 6, 0.3)), 25); near(M.rodForce(25), 78.5, 0.1); assert.ok(M.hoopStress(90, 6, 0.3) > M.FT && M.hoopStress(90, 4, 0.3) < M.FT);
});
test("linear program solves a known corner and reports infeasibility", () => {
    const x = M.lp([1, 1, 1], [{a: [1, 0, 0], b: 1}, {a: [0, 1, 0], b: 2}, {a: [1, 1, 1], b: 5}, {a: [0, 0, 1], b: 4}]); near(x[0] + x[1] + x[2], 5, 1e-9);
    assert.equal(M.lp([1, 0, 0], [{a: [1, 0, 0], b: 1}, {a: [-1, 0, 0], b: -2}]), null);
});
