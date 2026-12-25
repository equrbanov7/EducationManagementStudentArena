"use strict";
// Mikrokontroller (rob_micro): blok icraçısı, sıçrayış, üzən giriş, PWM, sensor, işıqfor və bütün tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M, k;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rob-micro-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "rob_micro_model.js"), path.join(tmp, "rob_micro_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "rob_micro_model.js")).href); k = M.make;
});
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≈ ${b}`);
const rig = (list, wires = {}, o = {}) => { const m = M.createMachine({wires, pullup: false, dist: 10, ...o}); m.load(list); return m; };
const W = {btn: 2, R: 3, Y: 4, G: 5, P: 6};
const S = (key, v) => k("set", {pin: W[key], v}), wait = ms => k("wait", {ms});

test("blink: frequency and duty follow the wait blocks", () => {
    const m = rig([k("set"), wait(500), k("set", {v: 0}), wait(500)]); m.run(4600);
    const p = M.period(m.events[9]); near(p.f, 1, 0.001); near(p.duty, 0.5, 0.001); assert.ok(p.steady);
    const s = rig(M.starter()); s.run(2000); near(M.period(s.events[9]).f, 2.5, 0.01); assert.equal(M.period(s.events[9], 50), null);
});

test("structure: pairs, else, repeat, invalid programs, safe deletion", () => {
    assert.deepEqual(M.match([...M.group("ifpin")]).pair, [{else: 1, end: 2}, 0, 0]);
    assert.equal(M.match([k("end")]), null); assert.equal(M.match([k("ifpin")]), null); assert.equal(M.match([k("rep"), k("else"), k("end")]), null);
    const m = rig([k("rep", {times: 3}), k("add"), k("rep", {times: 2}), k("add"), k("end"), k("end"), wait(1000)]); m.run(500); assert.equal(m.n, 3 + 6);
    assert.equal(M.removeAt([k("ifpin"), k("add"), k("else"), k("zero"), k("end")], 4).map(b => b.type).join(), "add,zero");
    assert.equal(M.moveTo([k("rep"), k("add"), k("end")], 2, 0), null);
    assert.equal(M.cleanProgram([{type: "constructor"}]), null); assert.equal(M.cleanProgram([{type: "wait", ms: -5}])[0].ms, 500); assert.equal(M.insertAt(Array(30).fill(k("add")), 0, [k("add")]), null);
});

test("branching: button drives the LED, else branch included; open input floats", () => {
    const code = [k("ifpin"), k("set"), k("else"), k("set", {v: 0}), k("end")];
    const m = rig(code, {btn: 2, led: 9}, {pullup: true}); m.run(50); assert.equal(m.value(9), 0); m.press(true); m.run(50); assert.equal(m.value(9), 1); m.press(false); m.run(50); assert.equal(m.value(9), 0);
    const f = rig(code, {btn: 2, led: 9}); f.run(500); assert.ok(f.events[9].length > 20, "üzən giriş");
    const i = rig([k("pull"), ...code], {btn: 2, led: 9}); i.run(500); assert.ok((i.events[9] || []).length <= 1, "daxili rezistor kifayətdir");
});

test("contact bounce: naive counter overcounts, 20 ms filter counts exactly", () => {
    const press = (m, n) => { for (let i = 0; i < n; i++) { m.press(true); m.run(150); m.press(false); m.run(150); } };
    const a = rig([k("until"), k("add"), k("until", {v: 1})], {btn: 2}, {pullup: true}); press(a, 5); assert.ok(a.n > 5, `sayıldı ${a.n}`); assert.equal(a.presses, 5);
    const b = rig([k("until"), k("add"), wait(20), k("until", {v: 1}), wait(20)], {btn: 2}, {pullup: true}); press(b, 12); assert.equal(b.n, 12);
    const r = M.seeded(3); for (let i = 0; i < 200; i++) { const e = M.bounce(r); assert.ok(e.at(-1) < 10); assert.equal(e.length % 2, 1); }
});

test("PWM: average level equals the duty; sensor obeys inverse square and divider", () => {
    const m = rig([k("pwm", {duty: 25}), wait(1000)]); m.run(10); let on = 0; for (let i = 0; i < 4900; i++) on += m.level(9, i * M.PWM_T / 100); near(on / 4900, 0.25, 0.005);
    near(M.lux(10) / M.lux(20), 4, 1e-12); near(M.ldrOhm(100), 1e4, 1e-9); assert.equal(M.adc(100), 512);
    const s = rig([k("read"), k("pwm", {duty: "x"}), wait(10)], {ldr: 0}, {dist: 5}); s.run(100); assert.equal(s.x, M.adc(800)); near(s.value(9), s.x / 1023, 1e-12); assert.ok(M.adc(M.lux(5)) - M.adc(M.lux(40)) > 0.5 * 1023);
});

test("traffic light: full cycle accepted, wrong order or short green refused", () => {
    const cyc = g => [S("R", 1), wait(2000), S("Y", 1), wait(1000), S("R", 0), S("Y", 0), S("G", 1), wait(g), S("G", 0), S("Y", 1), wait(1000), S("Y", 0)];
    const run = c => { const m = rig(c, W); m.run(16000); return M.trafficOk(M.phases(m, W)); };
    assert.equal(run(cyc(3000)), true); assert.equal(run(cyc(1000)), false);
    assert.equal(run([S("R", 1), wait(2000), S("R", 0), S("G", 1), wait(3000), S("G", 0), S("Y", 1), wait(1000), S("Y", 0)]), false);
});

test("pedestrian crossing: waits for the button, safe order; conflict is found", () => {
    const code = [k("pull"), S("G", 1), k("until"), S("G", 0), S("Y", 1), wait(1500), S("Y", 0), S("R", 1), wait(1000), S("P", 1), wait(4000), S("P", 0), wait(1000), S("Y", 1), wait(1000), S("Y", 0), S("R", 0)];
    assert.ok(code.length <= M.MAX_BLOCKS && M.cleanProgram(code));
    const go = (c, idle) => { const m = rig(c, W); m.run(idle); const t = m.t; m.press(true); m.run(200); m.press(false); m.run(12000); return [M.phases(m, W), [t]]; };
    assert.equal(M.crossOk(...go(code, 6000)), true); assert.equal(M.crossOk(...go(code, 1000)), false, "yaşıl 5 s gözləməlidir");
    const bad = code.filter((b, i) => i !== 3), [ph] = go(bad, 6000); assert.ok(M.conflict(ph)); assert.equal(M.crossOk(ph, [6000]), false);
    const auto = code.filter(b => b.type !== "until"); assert.equal(M.crossOk(...go(auto, 6000)), false);
});
