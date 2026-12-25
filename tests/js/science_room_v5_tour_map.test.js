// «Xəritə və relyef» modeli: maillik, horizontal, miqyas, su axını, zirvələr, görünmə və saxlama məlum qiymətlərlə.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), {pathToFileURL} = require("node:url");
const SRC = path.join(__dirname, "../../apps/labs/static/labs/science_room/experiments/tour_map_model.js");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tour-map-")); fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}'); fs.copyFileSync(SRC, path.join(dir, "m.js"));
const load = import(pathToFileURL(path.join(dir, "m.js")).href); test.after(() => fs.rmSync(dir, {recursive: true, force: true}));
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≠ ${b}`);

test("maili müstəvi: 100 % = 45°, 10 % = 5,71°, yerdəki uzunluq Pifaqorla", async () => {
    const M = await load, z = M.grid(x => x * 0.1), r = M.profile(z, [[1000, 1000], [2000, 1000]]); near(M.gradient(z, 2000, 1500).tan, 0.1, 1e-4); near(M.degrees(0.1), 5.7106, 1e-3); near(M.degrees(1), 45, 1e-9); near(r.flat, 1000, 1e-6); near(r.ground, Math.hypot(1000, 100), 0.01); near(r.mean, 0.1, 1e-5); near(r.worst, 0.1, 1e-4);
    const s = M.grid(x => Math.min(1500, x)); near(M.profile(s, [[200, 800], [1200, 800]]).stretch, Math.SQRT2 - 1, 1e-4); assert.ok(M.steepLine(M.profile(s, [[200, 800], [1200, 800]]))); assert.ok(!M.steepLine(r));
});
test("yamacı çəpinə keçmək mailliyi azaldır", async () => { const M = await load, z = M.grid(x => x * 0.2), r = M.profile(z, [[1000, 500], [2000, 2232.05]]); near(r.mean, 0.1, 1e-3); });
test("konusun horizontalı çevrədir", async () => { const M = await load, z = M.grid((x, y) => 1200 - Math.hypot(x - 2400, y - 1600) * 0.8), c = M.contour(z, 600); assert.ok(c.length > 100); for (let i = 0; i < c.length; i += 2) near(Math.hypot(c[i] - 2400, c[i + 1] - 1600), 750, 3); });
test("miqyas: 1 : 25 000-də 1 km 4 sm-dir", async () => { const M = await load; near(M.onMap(1000, 25000), 4, 1e-12); near(M.onMap(1000, 50000), 2, 1e-12); });
test("su yalnız aşağı axır, çuxurdan daşır, hövzələr ərazini tam bölür", async () => {
    const M = await load; for (const k of Object.keys(M.PRESETS)) { const z = M.grid(M.PRESETS[k].f), F = M.flow(z); let sum = 0; for (let i = 0; i < F.to.length; i++) { if (F.to[i] < 0) sum += F.acc[i]; else assert.ok(F.fill[F.to[i]] < F.fill[i]); assert.ok(F.fill[i] >= z[i] - 1e-3); } assert.equal(sum, M.NX * M.NY); }
    const pit = M.grid((x, y) => 500 - 300 * Math.exp(-((x - 2400) ** 2 + (y - 1600) ** 2) / 2e5)), t = M.trickle(M.flow(pit), 2400, 1600); const [x, y] = M.cellXY(t.at(-1)); assert.ok(!x || !y || x === M.W || y === M.H);
});
test("ikimailli dam: suayırıcının iki tərəfi ayrı çıxışa gedir", async () => {
    const M = await load, F = M.flow(M.grid(x => 900 - Math.abs(x - 2400) * 0.3)), d = x => ({x, y: 1500, out: M.trickle(F, x, 1500).at(-1)}); assert.ok(M.divide([d(2300), d(2500)])); assert.ok(!M.divide([d(2200), d(2300)])); assert.ok(!M.divide([d(1000), d(3800)])); near(M.basin(F, d(2300).out).area, F.acc[d(2300).out] * M.CELL ** 2, 1);
});
test("nisbi hündürlük: iki konus, yəhər", async () => {
    const M = await load, cone = (x, y, a, h) => h - Math.hypot(x - a, y - 1600), z = M.grid((x, y) => Math.max(100, cone(x, y, 1500, 1200), cone(x, y, 3100, 1000))), p = M.peaks(z); assert.equal(p.length, 2); near(p[0].h, 1200, 0.1); near(p[1].h, 1000, 0.1); near(p[1].prom, 700, 26); assert.ok(M.twinPeaks(p)); assert.ok(!M.twinPeaks(M.peaks(M.grid(M.PRESETS.ridge.f))));
});
test("görünmə: düzdə hər yer, divarın arxası yox, əyrilik 10 km-də 6,8 m", async () => {
    const M = await load; near(M.drop(10000), 6.83, 0.01); const f = M.grid(() => 100); assert.equal(M.viewshed(f, 2400, 1600, 10).share, 1); const w = M.grid(x => (Math.abs(x - 2400) < 60 ? 400 : 100)); assert.ok(!M.sees(w, 1000, 1600, 10, 4000, 1600)); assert.ok(M.sees(w, 1000, 1600, 10, 2000, 1600)); assert.ok(!M.wideView(1, f));
});
test("yoğurmaq hədləri keçmir, hamarlamaq fərqi azaldır; saxlama itkisi 0,6 m, xarab mətn rədd olunur", async () => {
    const M = await load, z = M.grid(M.PRESETS.ridge.f), b = M.relief(z); M.sculpt(z, 2400, 1600, 400, 9000); assert.ok(z.every(v => v >= 0 && v <= M.ZMAX)); const h = M.relief(z); for (let i = 0; i < 30; i++) M.smooth(z, 2400, 1600, 800, 1); assert.ok(M.relief(z) < h && b > 0);
    const s = M.pack(z), u = M.unpack(s); assert.ok(s.length < 20000); assert.ok(u.every((v, i) => Math.abs(v - z[i]) <= 0.61)); for (const x of [null, 5, "", "zz", "!".repeat(s.length), {}]) assert.equal(M.unpack(x), null);
});
test("yol şərti: düz qalxma keçmir, dönüşlü keçir", async () => { const M = await load, z = M.grid((x, y) => 1200 - y * 0.32), a = [600, 2800]; assert.ok(!M.roadOk(M.profile(z, [a, [600, 1500]]))); assert.ok(M.roadOk(M.profile(z, [a, [2600, 2100], [600, 1400]]))); });
