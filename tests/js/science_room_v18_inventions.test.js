// «Dünyanı dəyişən ixtiralar»: hər əsərin məlumatı tamdır, şəkli var və açıq lisenziyalıdır, mübahisəli müəlliflik və şəklin nə olduğu yazılıb, mövzu başqa zalda təkrarlanmır.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inventions-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
// photos.js hələ INVENTION_PHOTOS-u qoşmayıbsa, nüsxədə qoşulur: test zalın öz fayllarını yoxlayır.
const photosFile = path.join(tmp, "gallery/photos.js"), photosText = fs.readFileSync(photosFile, "utf8");
if (!photosText.includes("photos_inventions.js")) {
    const joined = photosText.replace("const MUSEUM_PHOTOS = {", "const MUSEUM_PHOTOS = {...INVENTION_PHOTOS, ");
    assert.notEqual(joined, photosText, "photos.js-də MUSEUM_PHOTOS sətri dəyişib");
    fs.writeFileSync(photosFile, `import {INVENTION_PHOTOS} from "./photos_inventions.js";\n${joined}`);
}
const load = file => import(pathToFileURL(path.join(tmp, "gallery", file)).href);
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));

/** WEBP faylının eni və hündürlüyü (VP8, VP8L, VP8X). */
function webpSize(file) {
    const b = fs.readFileSync(file), kind = b.toString("latin1", 12, 16);
    assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12), "RIFFWEBP", file);
    if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (kind === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

test("zal və əsərlər: say, açarlar, məcburi sahələr, mətnin uzunluğu", async () => {
    const {inventionsHall, inventionsWorks} = await load("exhibit_inventions.js"), {THEMES} = await load("themes.js");
    assert.equal(inventionsHall.id, "inventions"); assert.equal(inventionsHall.title, "Dünyanı dəyişən ixtiralar"); assert.ok(THEMES[inventionsHall.theme]);
    assert.doesNotMatch(inventionsHall.description, /—/);
    assert.ok(inventionsWorks.length >= 22 && inventionsWorks.length <= 28, `${inventionsWorks.length}`);
    for (const key of ["key", "title"]) assert.equal(new Set(inventionsWorks.map(w => w[key])).size, inventionsWorks.length, key);
    for (const w of inventionsWorks) {
        for (const key of ["wiki", "title", "author", "year", "technique", "place", "description"]) assert.ok(w[key]?.trim(), `${w.key}: ${key}`);
        assert.equal(typeof w.dims, "string");
        assert.ok(w.description.length >= 180 && w.description.length <= 700, `${w.key}: ${w.description.length} hərf`);
        const sentences = w.description.replace(/\b(\d+|c|təx)\./g, "$1").match(/[.!?](?=\s|$)/g).length;
        assert.ok(sentences >= 3 && sentences <= 6, `${w.key}: ${sentences} cümlə`);
        assert.ok([w.title, w.author, w.technique].every(s => s.length <= 120), `${w.key}: köçürəndə server qəbul etməz`);
        assert.ok(w.width_cm >= 60 && w.width_cm <= 400, w.key);
        assert.doesNotMatch(JSON.stringify([w.title, w.author, w.year, w.technique, w.dims, w.place, w.description]), /—|[а-яё]|\bTODO\b|https?:|\btest/i, w.key);
    }
});

test("aidiyyət və sıra: Azərbaycan üç əsərdən çox deyil, dünya hissəsi zaman ardıcıllığı ilədir", async () => {
    const {inventionsHall, inventionsWorks} = await load("exhibit_inventions.js"), {regionOf, yearOf} = await load("timeline_data.js");
    assert.deepEqual(inventionsWorks.filter(w => w.region === "az").map(w => w.key), ["well", "tanker", "rocks"]);
    for (const w of inventionsWorks) { assert.equal(regionOf(inventionsHall, w), w.region, w.key); assert.notEqual(yearOf(w.year), null, `${w.key}: ${w.year}`); }
    const text = inventionsWorks.map(w => w.description + w.place).join(" ");
    for (const where of ["Çin", "İslam dünyası", "ABŞ", "Yaponiya", "Almaniya", "İtaliya"]) assert.ok(text.includes(where), where);
    const years = inventionsWorks.filter(w => w.region === "world").map(w => yearOf(w.year));
    years.slice(1).forEach((y, i) => assert.ok(y >= years[i], `${years[i]} → ${y}`));
});

test("zalın yolu: hər əsər bir dəfə asılır", async () => {
    const {inventionsHall, inventionsWorks} = await load("exhibit_inventions.js"), {arrange} = await load("layout.js"), {THEMES} = await load("themes.js");
    const plan = arrange(inventionsWorks.map(w => ({...w, ratio: w.size[1] / w.size[0]})), THEMES[inventionsHall.theme].form);
    assert.equal(new Set(plan.spots.map(s => s.index)).size, inventionsWorks.length); assert.equal(plan.spots.length, inventionsWorks.length);
});

test("şəkillər: fayl var, ölçüsü düzdür, lisenziya açıqdır, artıq fayl yoxdur, cəmi 4 MB-dan azdır", async () => {
    const {inventionsWorks} = await load("exhibit_inventions.js"), {INVENTION_PHOTOS} = await load("photos_inventions.js"), {creditOf} = await load("photos.js");
    const files = fs.readdirSync(path.join(DIR, "museum")).filter(f => f.startsWith("x_"));
    for (const w of inventionsWorks) {
        assert.ok(w.src.endsWith(`/museum/${w.photo}.webp`), w.key);
        assert.deepEqual(webpSize(path.join(DIR, "museum", `${w.photo}.webp`)), w.size, `${w.key}: nisbət faylla eyni olmalıdır`);
        const credit = creditOf(w.photo);
        assert.match(credit.license, /^(ictimai mülkiyyət|CC0|CC BY 3\.0|CC BY 4\.0|CC BY-SA 3\.0|CC BY-SA 4\.0)$/, w.key);
        assert.match(credit.url, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:.+\.(jpe?g|png)$/i, w.key); assert.match(credit.text, /^\S{3,}/, w.key);
        if (credit.license.startsWith("CC")) assert.match(credit.licenseUrl, /^https:\/\/creativecommons\.org\//, w.key);
    }
    assert.deepEqual(files.map(f => f.replace(".webp", "")).sort(), [...Object.keys(INVENTION_PHOTOS), "x_door"].sort());
    assert.deepEqual(inventionsWorks.map(w => w.photo).sort(), Object.keys(INVENTION_PHOTOS).sort());
    const bytes = files.reduce((sum, f) => sum + fs.statSync(path.join(DIR, "museum", f)).size, 0);
    assert.ok(bytes < 4 * 1024 * 1024, `${bytes}`);
});

test("dürüstlük: hər izah şəklin nə olduğunu deyir, mübahisəli ixtirada bu yazılır", async () => {
    const {inventionsWorks} = await load("exhibit_inventions.js"), of = key => inventionsWorks.find(w => w.key === key);
    for (const w of inventionsWorks) assert.match(w.description, /[Şş]əkil/, w.key);
    for (const key of ["phone", "radio", "microscope"]) assert.match(of(key).author, /[Mm]übahisəlidir/, key);
    assert.match(of("well").description, /mübahisəlidir/); assert.match(of("well").description, /ilk quyu deyil/);
    assert.match(of("tanker").description, /1878-ci ilin gəmisi deyil/); assert.match(of("press").description, /nüsxə/);
    assert.match(of("lamp").description, /Lodıgin, Suon/); assert.match(of("car").description, /fotoşəkil deyil/);
});

test("başqa zalın mövzusu təkrarlanmır: transistor, kompüter, internet, peyk burada yoxdur", async () => {
    const {inventionsWorks} = await load("exhibit_inventions.js"), {itWorks} = await load("exhibit_it.js"), {aiWorks} = await load("exhibit_ai.js");
    const taken = new Set([...itWorks, ...aiWorks].flatMap(w => [w.key, w.title, w.wiki]));
    for (const w of inventionsWorks) for (const v of [w.key, w.title, w.wiki]) assert.ok(!taken.has(v), `${w.key}: ${v}`);
    for (const w of inventionsWorks) assert.doesNotMatch(w.title, /tran[sz]istor|kompüter|internet|peyk/i, w.key);
});
