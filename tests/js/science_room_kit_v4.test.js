"use strict";
// Laboratoriya otağı v4 (2026-11-29): kit/mathexpr (riyazi ifadə oxuyucusu, eval-sız) və
// kit/chem (düstur/tənlik oxuyucusu + əmsal tarazlayıcı) — «öz funksiyanı / reaksiyanı yaz».

const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const KIT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/kit");
let M, C;

before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "science-kit-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const name of ["mathexpr.js", "chem.js"]) fs.copyFileSync(path.join(KIT, name), path.join(tmp, name));
    M = await import(pathToFileURL(path.join(tmp, "mathexpr.js")).href);
    C = await import(pathToFileURL(path.join(tmp, "chem.js")).href);
});

const near = (got, want) => assert.ok(Math.abs(got - want) < 1e-6, `${got} ≠ ${want}`);
const value = (src, x, scope) => { const c = M.compile(src); assert.ok(c.ok, `${src}: ${c.error}`); return c.fn(x, scope); };

test("mathexpr reads school notation: comma decimals, implicit products, powers, modulus, roots", () => {
    near(value("y = 2x + 1", 3), 7);
    near(value("0,5x − 2", 4), 0);
    near(value("2x² − 3x + 1", 2), 3);
    near(value("-x^2", 3), -9);
    near(value("(x+1)(x-2)", 3), 4);
    near(value("3sin(2x)", Math.PI / 4), 3);
    near(value("sin 2x + 1", Math.PI / 4), 2);
    near(value("sin^2 x + cos^2 x", 1.234), 1);
    near(value("|x - 3| + 2|x|", -1), 6);
    near(value("√(x+1)", 8), 3);
    near(value("x/2 + 3:2", 4), 3.5);
    near(value("f(x) = x^3", 2), 8);
    near(value("x^(1/3)", -8), -2);
    near(value("2π", 0), 2 * Math.PI);
    near(value("kx + b", 2, {k: 3, b: 1}), 7);
    assert.deepEqual(M.compile("a*x^2 + b*x + c").params, ["a", "b", "c"]);
});

test("mathexpr prints the function back the way a textbook writes it", () => {
    assert.equal(M.compile("y = 2x^2 - 3x + 1").text, "2x² − 3x + 1");
    assert.equal(M.compile("0.5x-2").text, "0,5x − 2");
    assert.equal(M.compile("3sin(2x)+|x|").text, "3sin(2x) + |x|");
    assert.equal(M.compile("(x+1)/(x-2)").text, "(x + 1)/(x − 2)");
    assert.equal(M.compile("a*sin(x) + c").text, "a·sin(x) + c");
    assert.equal(M.compile("(2/3)x").text, "(2/3)x");
    assert.equal(M.compile("3sin(2x)").text, "3sin(2x)");
});

test("mathexpr rejects broken input with an Azerbaijani message and never evaluates code", () => {
    for (const bad of ["2x +", "sin", "(x+1", "x $ 2", "y = y + 1", "", "x; x", "x = 1 = 2", "window.x", "абв"]) {
        const c = M.compile(bad);
        assert.equal(c.ok, false, bad);
        assert.ok(typeof c.error === "string" && c.error.length > 3, bad);
    }
    // Hərflər yalnız parametrdir: «alert(1)» a·l·e·r·t·(1) hasilidir, heç bir kod çağırılmır.
    const sneaky = M.compile("alert(1)");
    assert.ok(sneaky.ok);
    assert.deepEqual(sneaky.params, ["a", "l", "r", "t"]);
    assert.ok(Number.isNaN(sneaky.fn(1)));
});

test("mathexpr analysis: linear detection, zeros, extrema, intersections, integral, asymptote breaks", () => {
    assert.deepEqual(M.asLinear(M.compile("2(x+1) - x/2").fn), {k: 1.5, b: 2});
    assert.equal(M.asLinear(M.compile("x^2").fn), null);
    assert.deepEqual(M.zeros(M.compile("x^2 - 4").fn, -10, 10).map(v => +v.toFixed(6)), [-2, 2]);
    assert.deepEqual(M.zeros(M.compile("x^2").fn, -10, 10).map(v => Math.abs(+v.toFixed(4))), [0]);
    assert.deepEqual(M.zeros(M.compile("1/x").fn, -5, 5), []);
    assert.deepEqual(M.extrema(M.compile("x^3 - 3x").fn, -5, 5).map(e => [+e.x.toFixed(4), +e.y.toFixed(4), e.kind]), [[-1, 2, "max"], [1, -2, "min"]]);
    assert.deepEqual(M.intersections(M.compile("x^2").fn, M.compile("x+2").fn, -10, 10).map(p => [+p.x.toFixed(4), +p.y.toFixed(4)]), [[-1, 1], [2, 4]]);
    near(M.integrate(M.compile("x^2").fn, 0, 3), 9);
    assert.equal(M.segments(M.compile("1/x").fn, -5, 5, -5, 5).length, 2);
});

test("chem parses formulas: brackets, hydrates, charges, states", () => {
    assert.deepEqual(C.parseFormula("Ca(OH)2").atoms, {Ca: 1, O: 2, H: 2});
    assert.equal(C.parseFormula("Fe2(SO4)3").text, "Fe₂(SO₄)₃");
    assert.deepEqual(C.parseFormula("CuSO4·5H2O").atoms, {Cu: 1, S: 1, O: 9, H: 10});
    assert.equal(C.parseFormula("SO4^2-").charge, -2);
    assert.equal(C.parseFormula("Fe^3+").text, "Fe³⁺");
    assert.equal(+C.parseFormula("H2O").mass.toFixed(2), 18.02);
    for (const bad of ["Xx2", "nacl", "H2(SO4", ""]) assert.equal(C.parseFormula(bad).ok, false, bad);
});

test("chem balances molecular and ionic equations and refuses impossible ones", () => {
    const run = src => { const e = C.parseEquation(src); assert.ok(e.ok, e.error); const b = C.balance(e.left, e.right); return b.ok ? C.equationText(e.left, e.right, {coefs: b.coefs}) : b.reason; };
    assert.equal(run("H2 + O2 -> H2O"), "2H₂ + O₂ → 2H₂O");
    assert.equal(run("Zn + HCl = ZnCl2 + H2"), "Zn + 2HCl → ZnCl₂ + H₂");
    assert.equal(run("KMnO4 + HCl → KCl + MnCl2 + Cl2 + H2O"), "2KMnO₄ + 16HCl → 2KCl + 2MnCl₂ + 5Cl₂ + 8H₂O");
    assert.equal(run("C3H8 + O2 -> CO2 + H2O"), "C₃H₈ + 5O₂ → 3CO₂ + 4H₂O");
    assert.equal(run("Al + H2SO4 -> Al2(SO4)3 + H2↑"), "2Al + 3H₂SO₄ → Al₂(SO₄)₃ + 3H₂↑");
    assert.equal(run("Fe^2+ + MnO4^- + H^+ -> Fe^3+ + Mn^2+ + H2O"), "5Fe²⁺ + MnO₄⁻ + 8H⁺ → 5Fe³⁺ + Mn²⁺ + 4H₂O");
    assert.equal(run("2H2 + O2 -> H2O"), "2H₂ + O₂ → 2H₂O");
    assert.equal(run("H2 + O2 -> CO2"), "none");
    assert.equal(C.parseEquation("Na + H2O").right.length, 0);
    const e = C.parseEquation("2H2 + O2 = 2H2O");
    assert.deepEqual([C.isBalanced(e.left, e.right), C.isBalanced(e.left, e.right, [1, 1, 1])], [true, false]);
});
