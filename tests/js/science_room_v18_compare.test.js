// «Müqayisə et»: hazır cütlüklər, real ölçü, miqyas, rəng hesablaması və ciddi zal qaydası.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "compare-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
const load = file => import(pathToFileURL(path.join(tmp, "gallery", file)).href);
const find = async id => { const {BUILTIN} = await load("demo.js"); return Object.values(BUILTIN).flatMap(b => b.works).find(w => w.id === id); };
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));

test("hazır cütlüklər: 6–8 ədəd, hər iki əsər var, qəhrəmanlar zalından heç nə yoxdur", async () => {
    const {PAIRS} = await load("compare.js");
    assert.ok(PAIRS.length >= 6 && PAIRS.length <= 8);
    assert.equal(new Set(PAIRS.map(p => p[2])).size, PAIRS.length);
    for (const [a, b, name, look] of PAIRS) {
        assert.ok(await find(a), a); assert.ok(await find(b), b); assert.notEqual(a, b);
        assert.ok(!/^heroes/.test(a + b)); assert.ok(name && look); assert.doesNotMatch(name + look, /—/);
    }
});

test("sizeOf: real ölçü mətndən oxunur, bilinməyəndə null", async () => {
    const {sizeOf} = await load("compare.js");
    const of = async id => { const s = sizeOf(await find(id)); return s && [s.h, s.w]; };
    assert.deepEqual(await of("painting-venus"), [172.5, 278.5]); assert.deepEqual(await of("painting-monalisa"), [79.4, 53.4]); assert.deepEqual(await of("painting-fathali"), [33, 22.3]);
    assert.deepEqual(await of("sculpture-david"), [517, 0]); assert.deepEqual(await of("sculpture-nizami"), [600, 0], "postament heykələ qatılmır"); assert.deepEqual(await of("sculpture-nefertiti"), [49, 0]);
    assert.deepEqual(await of("sculpture-pieta"), [174, 195]); assert.deepEqual(await of("sculpture-thinker"), [189, 98]); assert.deepEqual(await of("sculpture-sphinx"), [2000, 7300]); assert.deepEqual(await of("sculpture-nike"), [275, 0]);
    const athens = await of("painting-athens"); assert.equal(athens[1], 770); assert.ok(athens[0] > 500 && athens[0] < 700);
    for (const id of ["sculpture-horseman", "sculpture-terracotta", "painting-momine", "history-nizami", "demo-0", "ai-siri"]) assert.equal(await of(id), null, id);
    assert.deepEqual(sizeOf({id: "carpet-x", dims: "120 × 180 sm", ratio: 1.5}), {h: 180, w: 120, flat: true}, "yastı əsərdə sıra şəklin nisbəti ilə düzəlir");
    assert.deepEqual(sizeOf({id: "abc", width_cm: 100, ratio: 1.5}), {h: 150, w: 100, flat: true}, "istifadəçinin əsəri");
});

test("tabloların mətn ölçüsü şəklin nisbətinə uyğundur", async () => {
    const {sizeOf} = await load("compare.js"), {BUILTIN} = await load("demo.js");
    for (const w of BUILTIN.painting.works) { const s = sizeOf(w); if (s) assert.ok(Math.abs(Math.log(s.h / s.w / w.ratio)) < 0.12, `${w.id}: ${s.h / s.w} / ${w.ratio}`); }
});

test("fitScale: eyni miqyas hündürlüyə və enə sığır", async () => {
    const {fitScale, lengthText} = await load("compare.js");
    assert.equal(fitScale([{h: 200, w: 10}, {h: 170, w: 60}], 1000, 400), 2);
    const boxes = [{h: 100, w: 800}, {h: 170, w: 60}, {h: 20, w: 5}], k = fitScale(boxes, 500, 400, 40), sum = boxes.reduce((s, b) => s + Math.max(40, b.w * k), 0);
    assert.ok(sum <= 500.01 && sum > 499, `${sum}`); assert.ok(170 * k <= 400);
    assert.deepEqual([517, 49, 53.4, 4605].map(lengthText).map(s => s.replace("\u00a0", " ")), ["5,17 m", "49 sm", "53,4 sm", "46,05 m"]);
});

test("rənglər: paylar və işıqlıq düzgündür, boş şəkil null verir", async () => {
    const {colorName, paletteOf} = await load("compare.js"), fill = (...parts) => Uint8ClampedArray.from(parts.flatMap(([n, ...rgba]) => Array.from({length: n}, () => rgba).flat()));
    const {colors, light} = paletteOf(fill([75, 200, 30, 30, 255], [25, 20, 40, 160, 255], [50, 0, 255, 0, 0]));
    assert.deepEqual(colors.map(c => [c.rgb, c.share]), [[[200, 30, 30], 0.75], [[20, 40, 160], 0.25]], "şəffaf piksel sayılmır"); assert.ok(light > 25 && light < 45);
    assert.ok(Math.abs(paletteOf(fill([9, 255, 255, 255, 255])).light - 100) < 0.5); assert.ok(paletteOf(fill([9, 0, 0, 0, 255])).light < 0.5);
    assert.equal(paletteOf(fill([4, 9, 9, 9, 0])), null);
    assert.deepEqual([[0, 0, 0], [255, 255, 255], [128, 128, 128], [200, 30, 30], [30, 60, 170], [40, 140, 60], [240, 210, 60], [110, 70, 35]].map(colorName), ["qara", "ağ", "boz", "qırmızı", "göy", "yaşıl", "açıq sarı", "qəhvəyi"]);
});

test("axtarış açarı və il fərqi", async () => {
    const {foldText, yearsApart} = await load("compare.js");
    assert.equal(foldText("Şəki XAN Sarayı"), "seki xan sarayi"); assert.equal(foldText("İRƏVANİ"), foldText("irevani")); assert.equal(foldText("QIŞQIRIQ"), "qisqiriq");
    assert.equal(yearsApart({year: "1831"}, {year: "1850"}), 19); assert.equal(yearsApart({year: "e.ə. 40"}, {year: "176"}), 215, "sıfırıncı il yoxdur");
    assert.equal(yearsApart({year: "1141–1209", role: "Şair"}, {year: "1949"}), null); assert.equal(yearsApart({year: ""}, {year: "1949"}), null);
});

test("ciddi zalda və təsdiqlənməmiş əsərdə düymə yoxdur", async () => {
    const {createCompare} = await load("compare.js"), {BUILTIN} = await load("demo.js");
    for (const hall of [BUILTIN.heroes.hall, {id: "yeni", solemn: true}]) assert.equal(createCompare({hall: () => hall, builtin: Object.values(BUILTIN)}).button(await find("painting-wave")), "");
    assert.equal(createCompare({hall: () => BUILTIN.painting.hall, builtin: []}).button({id: "7", status: "pending"}), "");
});

test("modul qaydaları: 600 sətirdən qısa, inline HTML və native select yoxdur, siniflər gx- ilə başlayır", () => {
    for (const file of ["compare.js", "timeline.js", "timeline_data.js"]) {
        const code = fs.readFileSync(path.join(DIR, file), "utf8");
        assert.ok(code.split("\n").length <= 600, file); assert.doesNotMatch(code, /innerHTML|insertAdjacentHTML|el\("(select|style|script)/, file);
    }
    for (const file of ["compare.css", "timeline.css"]) {
        const css = fs.readFileSync(path.join(DIR, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
        for (const [, name] of css.matchAll(/\.([a-z][\w-]*)(?=[^{}]*\{)/g)) assert.match(name, /^(gx-|is-|has-)/, `${file}: ${name}`);
    }
});
