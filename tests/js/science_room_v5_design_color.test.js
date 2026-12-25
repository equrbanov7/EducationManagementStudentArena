"use strict";
// Laboratoriya v5 · «Rəng laboratoriyası»: CIEDE2000, Kubelka–Munk, WCAG, harmoniya, rəng korluğu.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-dc-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "design_color_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("sRGB → Lab gives the published values of the primaries", () => {
    [["#ff0000", 53.24, 80.09, 67.2], ["#00ff00", 87.73, -86.18, 83.18], ["#0000ff", 32.3, 79.19, -107.86], ["#ffffff", 100, 0, 0]].forEach(([h, ...v]) => M.hexLab(h).forEach((x, i) => near(x, v[i], 0.06)));
    near(M.hexLab(M.grayHex(50))[0], 50, 0.3);
});
test("CIEDE2000 matches the reference pairs of Sharma et al.", () => {
    const P = [[[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0], [[50, 2.5, 0], [73, 25, -18], 27.1492], [[50, 2.5, 0], [50, 3.2592, 0.335], 1.0], [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644], [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082]];
    for (const [a, b, d] of P) { near(M.deltaE(a, b), d, 1e-4); near(M.deltaE(b, a), d, 1e-4); }
});
test("light adds linearly: R+G is yellow, R+G+B is white, half power is #bc", () => {
    assert.equal(M.lightMix([1, 1, 0]), "#ffff00"); assert.equal(M.lightMix([1, 1, 1]), "#ffffff"); assert.equal(M.lightMix([0.5, 0.5, 0.5]), "#bcbcbc");
});
test("Kubelka–Munk: K/S inverts, a perfect white is white, yellow + blue is green (not grey as with light)", () => {
    for (const R of [0.04, 0.3, 0.9]) near(M.unks(M.ks(R)), R, 1e-12);
    assert.equal(M.spectrumHex(M.NM.map(() => 1)), "#ffffff"); const pure = M.paintSpectrum([0, 1, 0, 0, 0, 0]); near(pure[35], 0.88, 0.01);
    const h = M.hexHsv(M.paintHex([0, 3, 0, 0, 1, 0])).h; assert.ok(h > 90 && h < 170, "ton " + h); assert.equal(M.paintHex([0, 0, 0, 0, 0, 0]), null);
    const v = M.hexHsv(M.paintHex([4, 0, 0, 2, 1, 0])).h; assert.ok(v > 240 && v < 330, "bənövşəyi " + v); assert.ok(M.luminance(M.paintHex([1, 1, 1, 1, 1, 0])) < 0.35);
});
test("every paint target is reachable from an empty pot and the targets differ", () => {
    M.TARGETS.forEach(t => assert.ok(M.diff(M.paintHex(t.parts), t.hex) < 0.01)); assert.ok(M.closest(M.TARGETS.map(t => t.hex)).d > 12);
});
test("WCAG: black on white 21, #777 on white 4,48, symmetric", () => {
    near(M.contrast("#000000", "#ffffff"), 21, 1e-9); near(M.contrast("#777777", "#ffffff"), 4.48, 0.005); near(M.contrast("#767676", "#ffffff"), 4.54, 0.005); assert.equal(M.contrast("#123456", "#fedcba"), M.contrast("#fedcba", "#123456"));
    assert.ok(M.contrast(M.hsvHex(220, 0.9, 0.3), M.hsvHex(45, 0.4, 1)) >= 7); assert.ok(M.isColored(M.hsvHex(220, 0.9, 0.3)) && !M.isColored("#101010"));
});
test("wheels: complement of red is cyan for light, green for a painter", () => {
    assert.equal(M.scheme("comp", 0, 1, 0.5, false)[1], "#00ffff"); assert.equal(M.scheme("comp", 0, 1, 0.5, true)[1], "#00ff00"); assert.deepEqual(M.scheme("triad", 0, 1, 0.5, false), ["#ff0000", "#00ff00", "#0000ff"]); near(M.rybToHue(M.hueToRyb(200)), 200, 1e-9);
});
test("colour blindness: greys stay grey, red/green get close, a safe palette exists", () => {
    for (const k of Object.keys(M.VISION)) assert.ok(M.diff(M.simulate("#808080", k), "#808080") < 1.5, k);
    const a = "#b8562a", b = "#6f8a1f"; assert.ok(M.diff(M.simulate(a, "deutan"), M.simulate(b, "deutan")) < 0.55 * M.diff(a, b));
    assert.ok(M.paletteReport(["#12233f", "#2f7fd0", "#f2c12e", "#f7f4ea"]).ok); assert.ok(!M.paletteReport(["#12233f", "#2f7fd0", "#f2c12e"]).ok); assert.ok(!M.paletteReport(["#b8562a", "#6f8a1f", "#f7f4ea", "#111111"]).ok);
});
