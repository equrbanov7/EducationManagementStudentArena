// «Zaman xətti»: il mətni rəqəmə düzgün çevrilir, heç bir əsər itmir, aidiyyət siyahı ilə təyin olunur, ciddi zal düşmür.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "timeline-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
const load = file => import(pathToFileURL(path.join(tmp, "gallery", file)).href);
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));

test("yearOf: il, aralıq, onillik, əsr və eramızdan əvvəl", async () => {
    const {yearOf} = await load("timeline_data.js");
    const cases = {
        "1919": 1919, "1503–1519": 1503, "təx. 1520–1530-cu illər": 1520, "təx. 176": 176, "1480-ci illərin ortası": 1485, "1970-ci illər": 1970, "nəşri 1869": 1869, "1961-ci ildə doğulub": 1961,
        "1880; iri variantı 1903–1904": 1880, "30.11.2022": 2022, "28 may 1918": 1918, "hicri 1124 (1712)": 1712, "XIX əsr": 1850, "19-cu əsr": 1850, "IX əsr": 850, "XIX əsrin əvvəli": 1810, "XVIII əsrin ikinci yarısı": 1775,
        "XIII–XVI əsrlər": 1250, "XIX əsr – 1924": 1850, "XV əsr (ö. 1478)": 1450, "e.ə. II əsr": -150, "II əsr e.ə.": -150, "e.ə. III əsrin sonu": -210, "e.ə. II minillik": -1500,
        "təx. e.ə. 2558–2532": -2558, "ilkini e.ə. 460–450": -460, "e.ə. V əsr və ya XI–XII əsrlər (mübahisəlidir)": -450,
    };
    for (const [text, year] of Object.entries(cases)) assert.equal(yearOf(text), year, text);
    for (const text of ["", null, undefined, "Antik dövr", "3000 il əvvəl", "12", "naməlum"]) assert.equal(yearOf(text), null, String(text));
});

test("əsrlər: sərhəd illəri, adlar və boş qalan əsrlərin sayı", async () => {
    const {byCentury, centuryName, centuryOf} = await load("timeline_data.js");
    assert.deepEqual([1900, 1901, 2000, 2001, 100, 1, -1, -100, -101].map(centuryOf), [19, 20, 20, 21, 1, 1, -1, -1, -2]);
    assert.deepEqual([-26, 4, 9, 14, 19, 21].map(centuryName), ["e.ə. XXVI əsr", "IV əsr", "IX əsr", "XIV əsr", "XIX əsr", "XXI əsr"]);
    const groups = byCentury([-40, 176, 1850, 1851].map(year => ({year, century: centuryOf(year), region: "az"})));
    assert.deepEqual(groups.map(g => [g.century, g.skipped, g.total]), [[-1, 0, 1], [2, 1, 1], [19, 16, 2]], "e.ə. I və II əsr arasında yalnız I əsr boşdur");
});

test("hazır zallar: hər əsər bir dəfə düşür, ili olmayan itmir, qəhrəmanlar zalı yoxdur", async () => {
    const {BUILTIN} = await load("demo.js"), {byCentury, collect, openHalls} = await load("timeline_data.js");
    const builtin = Object.values(BUILTIN), {items, undated} = collect(builtin), open = openHalls(builtin);
    assert.ok(!open.some(b => b.hall.id === "heroes" || b.hall.solemn)); assert.ok(open.some(b => b.hall.id === "history"));
    assert.deepEqual([...items, ...undated].map(i => i.work.id).sort(), open.flatMap(b => b.works.map(w => w.id)).sort());
    assert.ok(undated.every(i => !/\d{3}|əsr(?! saray)/.test((i.work.year || "").replace(/\d[\d–-]*\s+(min|milyon) il/g, ""))), "tarixi yazılan əsər xəttə düşməlidir");
    items.slice(1).forEach((item, i) => assert.ok(items[i].year <= item.year));
    const groups = byCentury(items);
    assert.equal(groups.reduce((sum, g) => sum + g.rows.az.length + g.rows.world.length + g.rows.other.length, 0), items.length);
    assert.equal(new Set(groups.map(g => g.century)).size, groups.length);
});

test("aidiyyət: muzey əsərlərinin hamısı siyahıdadır, bilinməyən zal təxmin edilmir, yeni zal öz sahəsini verir", async () => {
    const {BUILTIN} = await load("demo.js"), {regionOf} = await load("timeline_data.js");
    for (const id of ["history", "sculpture", "painting", "it", "ai"]) for (const w of BUILTIN[id].works) assert.notEqual(regionOf(BUILTIN[id].hall, w), "other", w.id);
    const of = id => { const hall = BUILTIN[id.split("-")[0]]; return regionOf(hall.hall, hall.works.find(w => w.id === id)); };
    assert.deepEqual(["sculpture-nizami", "sculpture-david", "painting-gayumars", "painting-wave", "history-tomris", "it-ada"].map(of), ["az", "world", "az", "world", "az", "world"]);
    assert.equal(regionOf({id: "yeni"}, {key: "x", place: "Bakı"}), "other");
    assert.equal(regionOf({id: "yeni", region: "az"}, {key: "x"}), "az");
    assert.equal(regionOf({id: "yeni", region: "az"}, {key: "x", region: "world"}), "world", "əsərin öz sahəsi üstündür");
    assert.equal(regionOf({id: "yeni"}, {key: "x", region: "Bakı"}), "other");
});

test("qısa izah cümlə ortasında kəsilmir", async () => {
    const {brief} = await load("timeline.js");
    assert.equal(brief("Qısa mətn."), "Qısa mətn.");
    const text = `${"Birinci cümlə burada bir az uzundur və oxucuya əsəri tanıdır, sonra bitir. ".repeat(6)}`;
    const cut = brief(text); assert.ok(cut.length <= 260 && cut.endsWith("bitir."), cut);
    assert.ok(brief("söz ".repeat(200)).endsWith("söz…"));
});
