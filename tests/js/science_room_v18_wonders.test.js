// «Dünyanın möcüzələri»: məlumat tamdır, şəkillər açıq lisenziyalıdır, il düzgün əsrə düşür, itmiş möcüzə təsəvvür kimi göstərilir.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wonders-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
const load = file => import(pathToFileURL(path.join(tmp, "gallery", file)).href);
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));

function webpSize(file) {
    const b = fs.readFileSync(file), kind = b.toString("latin1", 12, 16);
    assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12), "RIFFWEBP", file);
    if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}
/** Əsərin zaman xəttində düşməli olduğu əsr; null: təbiət abidəsi, təqvim ili yoxdur. */
const CENTURIES = {
    giza: -26, stonehenge: -31, gardens: -7, parthenon: -5, pharos: -3, petra: 1, colosseum: 1, sofia: 6, borobudur: 8, chichen: 10, angkor: 12, nanmadol: 12, lalibela: 12,
    zimbabwe: 11, alhambra: 13, timbuktu: 14, wall: 14, machu: 15, himeji: 17, taj: 17, neuschwanstein: 19, eiffel: 19, canyon: null, victoria: null, reef: null, ross: null,
};

test("zal: əsərlər, məcburi sahələr, mətnin uzunluğu və dili", async () => {
    const {wondersHall, wondersWorks} = await load("exhibit_wonders.js"), {THEMES} = await load("themes.js"), {SCULPTURES} = await load("exhibit_sculpture_data.js");
    assert.equal(wondersHall.id, "wonders"); assert.equal(wondersHall.title, "Dünyanın möcüzələri"); assert.ok(THEMES[wondersHall.theme]);
    assert.deepEqual(wondersWorks.map(w => w.key).sort(), Object.keys(CENTURIES).sort());
    assert.equal(new Set(wondersWorks.map(w => w.title)).size, wondersWorks.length);
    const taken = new Set(SCULPTURES.map(row => row[1]));
    for (const w of wondersWorks) {
        for (const key of ["wiki", "title", "author", "year", "technique", "place", "description"]) assert.ok(w[key]?.trim(), `${w.key}: ${key}`);
        assert.equal(typeof w.dims, "string"); assert.ok(!taken.has(w.wiki), `${w.key}: «Heykəllər muzeyi»ndə var`);
        assert.ok(w.description.length >= 180 && w.description.length <= 700, `${w.key}: ${w.description.length} hərf`);
        const sentences = w.description.replace(/\b(\d+|c|təx|e)\./g, "$1").match(/[.!?](?=\s|$)/g).length;
        assert.ok(sentences >= 3 && sentences <= 6, `${w.key}: ${sentences} cümlə`);
        assert.ok([w.title, w.author, w.technique].every(s => s.length <= 120), w.key); assert.ok(w.width_cm >= 60 && w.width_cm <= 400, w.key);
        assert.doesNotMatch(JSON.stringify([w.title, w.author, w.year, w.technique, w.dims, w.place, w.description, wondersHall.description]), /—|[ыэё]|\btest\b|https?:/i, w.key);
    }
});

test("zaman xətti: hər il öz əsrinə düşür, hamısı dünya sırasındadır", async () => {
    const {wondersHall: hall, wondersWorks: works} = await load("exhibit_wonders.js"), {yearOf, centuryOf, regionOf, collect} = await load("timeline_data.js");
    for (const w of works) {
        const year = yearOf(w.year);
        assert.equal(year === null ? null : centuryOf(year), CENTURIES[w.key], `${w.key}: «${w.year}» → ${year}`);
        assert.equal(w.region, "world"); assert.equal(regionOf(hall, w), "world");
    }
    const {items, undated} = collect([{hall, works}]);
    assert.equal(items.length, 22); assert.equal(undated.length, 4);
});

test("şəkillər: fayl, ölçü, açıq lisenziya, müəllif; cəmi 4 MB-dan az", async () => {
    const {wondersWorks} = await load("exhibit_wonders.js"), {WONDER_PHOTOS} = await load("photos_wonders.js");
    const files = fs.readdirSync(path.join(DIR, "museum")).filter(f => f.startsWith("w_"));
    assert.deepEqual(files.map(f => f.replace(".webp", "")).sort(), [...Object.keys(WONDER_PHOTOS), "w_door"].sort());
    assert.deepEqual(wondersWorks.map(w => w.photo).sort(), Object.keys(WONDER_PHOTOS).sort());
    for (const [key, [text, license, file, size]] of Object.entries(WONDER_PHOTOS)) {
        assert.deepEqual(webpSize(path.join(DIR, "museum", `${key}.webp`)), size, key);
        assert.match(license, /^(ictimai mülkiyyət|CC0|CC BY 3\.0|CC BY 4\.0|CC BY-SA 3\.0|CC BY-SA 4\.0)$/, key);
        assert.match(file, /^\S+\.(jpe?g|png)$/i, key); assert.match(text, /^\S{3,}/, key);
    }
    assert.ok(files.reduce((sum, f) => sum + fs.statSync(path.join(DIR, "museum", f)).size, 0) < 4e6);
});

test("itmiş möcüzələr: mənbədə «Təsəvvür», izahda isə foto və real görünüş olmadığı yazılıb", async () => {
    const {wondersWorks} = await load("exhibit_wonders.js"), {WONDER_PHOTOS} = await load("photos_wonders.js");
    for (const key of ["gardens", "pharos"]) {
        const w = wondersWorks.find(x => x.key === key);
        assert.match(WONDER_PHOTOS[w.photo][0], /^Təsəvvür:/); assert.match(w.description, /^Bu, (foto|real görünüş) deyil/); assert.match(w.description, /təsəvvür/);
    }
});

test("photos.js-ə qoşulandan sonra şəkil birbaşa göstərilir; zalın yolunda hər əsərə yer var", async t => {
    const {wondersHall, wondersWorks} = await load("exhibit_wonders.js"), {creditOf, drawn} = await load("photos.js"), {arrange} = await load("layout.js"), {THEMES} = await load("themes.js"), {WONDER_PHOTOS} = await load("photos_wonders.js");
    const works = wondersWorks.map(w => { const [a, b] = WONDER_PHOTOS[w.photo][3]; return {...w, ratio: b / a}; }), plan = arrange(works, THEMES[wondersHall.theme].form);
    assert.equal(plan.spots.length, works.length); assert.equal(new Set(plan.spots.map(s => s.index)).size, works.length);
    if (!wondersWorks[0].src) { t.diagnostic("photos_wonders.js hələ photos.js-ə qoşulmayıb"); return; }
    for (const w of wondersWorks) { assert.ok(w.src.endsWith(`/museum/${w.photo}.webp`)); assert.equal(drawn(w), false); const c = creditOf(w.photo); assert.match(c.url, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/); if (c.license.startsWith("CC")) assert.ok(c.licenseUrl, w.key); }
});
