"use strict";
// Rəqəmsal sxemlər (logicgates): hadisəli simulyasiya, gecikmə, tanınan funksiyalar, tapşırıq yoxlayıcısı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let L;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "logic-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "logicgates_model.js"), path.join(tmp, "logicgates_model.js"));
    L = await import(pathToFileURL(path.join(tmp, "logicgates_model.js")).href);
});
const make = (types, wires) => { const c = L.emptyCircuit(); types.split(" ").forEach((t, i) => L.addPart(c, t, i * 20, 0)); wires.forEach(w => assert.ok(L.connect(c, ...w))); return c; };
const column = (c, i = 0) => L.truthTable(c).rows.map(r => r.out[i]).join("");
const NAND_XOR = () => make("switch switch nand nand nand nand led", [[1, 0, 3, 0], [2, 0, 3, 1], [1, 0, 4, 0], [3, 0, 4, 1], [3, 0, 5, 0], [2, 0, 5, 1], [4, 0, 6, 0], [5, 0, 6, 1], [6, 0, 7, 0]]);

test("every gate has the textbook truth table", () => {
    const want = {and: "0001", or: "0111", xor: "0110", nand: "1110", nor: "1000"};
    for (const [t, v] of Object.entries(want)) assert.equal(column(make(`switch switch ${t} led`, [[1, 0, 3, 0], [2, 0, 3, 1], [3, 0, 4, 0]])), v, t);
    assert.equal(column(make("switch not led", [[1, 0, 2, 0], [2, 0, 3, 0]])), "10");
});

test("propagation delay adds up along the path: 4 inverters = 4 gate delays", () => {
    const c = make("switch not not not not led", [[1, 0, 2, 0], [2, 0, 3, 0], [3, 0, 4, 0], [4, 0, 5, 0], [5, 0, 6, 0]]);
    const s = L.createSim(c);
    s.settle();
    const t0 = s.time; let last = 0;
    s.onChange = (p, i, v, t) => { last = t; };
    s.set(1, 1); s.settle();
    assert.ok(Math.abs(last - t0 - 4) < 0.1, String(last - t0));
});

test("inertial delay swallows glitches; loops oscillate without hanging the page", () => {
    const ring = make("not", [[1, 0, 1, 0]]), s = L.createSim(ring);
    let n = 0; s.onChange = () => n++;
    s.advance(1e7);                                                     // hadisə sayı məhduddur
    assert.ok(n > 100 && n <= 6000);
    assert.equal(s.settle(20), false);
    const latch = L.createSim(L.EXAMPLES.latch.make());
    assert.equal(latch.settle(), true, "simmetrik trigger bir vəziyyətə oturur");
    assert.notEqual(latch.output(3), latch.output(4));
});

test("D flip-flop writes only on the rising edge", () => {
    const s = L.createSim(make("switch switch dff led", [[1, 0, 3, 0], [2, 0, 3, 1], [3, 0, 4, 0]]));
    s.settle(); s.set(1, 1); s.settle();
    assert.equal(s.output(3, 0), 0);
    s.set(2, 1); s.settle(); assert.equal(s.output(3, 0), 1); assert.equal(s.output(3, 1), 0);
    s.set(1, 0); s.settle(); assert.equal(s.output(3, 0), 1);
    s.set(2, 0); s.settle(); assert.equal(s.output(3, 0), 1);
    s.set(2, 1); s.settle(); assert.equal(s.output(3, 0), 0);
});

test("the checker accepts correct circuits by function and rejects near misses", () => {
    assert.deepEqual(L.checkTasks(NAND_XOR()), ["xor"]);
    assert.deepEqual(L.checkTasks(make("switch switch xor led", [[1, 0, 3, 0], [2, 0, 3, 1], [3, 0, 4, 0]])), [], "XOR elementi NAND tapşırığı deyil");
    const broken = NAND_XOR(); broken.wires.pop(); L.connect(broken, 4, 0, 7, 0);
    assert.deepEqual(L.checkTasks(broken), []);
    for (const k of ["half", "full", "latch", "counter"]) assert.deepEqual(L.checkTasks(L.EXAMPLES[k].make()), [k]);
    const maj = make("switch switch switch and and and or or led", [[1, 0, 4, 0], [2, 0, 4, 1], [1, 0, 5, 0], [3, 0, 5, 1], [2, 0, 6, 0], [3, 0, 6, 1], [4, 0, 7, 0], [5, 0, 7, 1], [7, 0, 8, 0], [6, 0, 8, 1], [8, 0, 9, 0]]);
    assert.deepEqual(L.checkTasks(maj), ["majority"]);
    const nandLatch = make("switch switch nand nand led", [[1, 0, 3, 0], [4, 0, 3, 1], [3, 0, 4, 0], [2, 0, 4, 1], [3, 0, 5, 0]]);
    assert.deepEqual(L.checkTasks(nandLatch), ["latch"], "NAND trigeri (aktiv 0) də qəbul olunur");
    const down = L.EXAMPLES.counter.make(); down.wires = down.wires.filter(w => !(w.a === 2 && w.b === 3)); L.connect(down, 2, 0, 3, 1);
    assert.deepEqual(L.checkTasks(down), [], "geriyə sayan sayğac 00-01-10-11 deyil");
    assert.deepEqual(L.checkTasks(L.starter()), [], "başlanğıcda heç nə yerinə yetirilməyib");
    assert.deepEqual(L.checkTasks(L.emptyCircuit()), []);
});

test("functions are recognised and named with the real switch letters", () => {
    const name = (c, i = 0) => { const n = L.names(c); return L.recognise(L.truthTable(c), i, p => n.get(p.id)); };
    assert.equal(name(NAND_XOR()), "A ⊕ B");
    const full = L.EXAMPLES.full.make();
    assert.equal(name(full, 0), "A ⊕ B ⊕ C");
    assert.equal(name(full, 1), "çoxluq(A, B, C)");
    // B açarı nəticəyə təsir etmir: yalnız A və C görünür
    assert.equal(name(make("switch switch switch and or led led", [[1, 0, 4, 0], [3, 0, 4, 1], [4, 0, 6, 0], [2, 0, 5, 0], [2, 0, 5, 1], [5, 0, 7, 0]])), "A · C");
    assert.equal(name(make("switch switch and led", [[1, 0, 3, 0], [2, 0, 3, 1], [2, 0, 4, 0]])), "B");
});

test("circuit edits and saves are validated", () => {
    const c = NAND_XOR();
    assert.equal(L.connect(c, 7, 0, 1, 0), null);
    assert.equal(L.connect(c, 1, 0, 3, 5), null);
    const n = c.wires.length; L.connect(c, 2, 0, 3, 0);
    assert.equal(c.wires.length, n, "girişdə bir naqil qalır");
    L.removePart(c, 3);
    assert.ok(!c.wires.some(w => w.a === 3 || w.b === 3));
    assert.deepEqual(L.pack(L.unpack(JSON.parse(JSON.stringify(L.pack(c))))), L.pack(c));
    for (const bad of [null, 3, {}, {p: 1, w: []}]) assert.equal(L.unpack(bad), null);
    const odd = L.unpack({p: [[1, "and", NaN, 0], [2, "constructor", 1, 1], [3, "or", 9999, -5], [3, "or", 1, 1], "x"], w: [[3, 0, 99, 0], null, ["a"]]});
    assert.deepEqual(odd.parts.map(p => [p.id, p.x, p.y]), [[3, 1200, 0]]);
    const many = L.emptyCircuit();
    for (let i = 0; i < 60; i++) L.addPart(many, "not", 0, 0);
    assert.equal(many.parts.length, L.MAX_PARTS);
});
