// «Dünya xalqları» zalı: hər əşyanın məlumatı tamdır, şəkli var və açıq lisenziyalıdır, bütün qitələr təmsil olunur, mətn hörmətlidir.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cultures-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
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

test("zal: say, açarlar, məcburi sahələr və mətnin uzunluğu", async () => {
    const {culturesHall, culturesWorks: works} = await load("exhibit_cultures.js"), {THEMES} = await load("themes.js");
    assert.equal(culturesHall.id, "cultures"); assert.equal(culturesHall.title, "Dünya xalqları"); assert.ok(THEMES[culturesHall.theme]);
    assert.equal(works.length, 24);
    for (const field of ["key", "title", "wiki"]) assert.equal(new Set(works.map(w => w[field])).size, 24, field);
    for (const w of works) {
        for (const key of ["wiki", "title", "author", "description"]) assert.ok(w[key]?.trim(), `${w.key}: ${key}`);
        for (const key of ["year", "technique", "dims", "place"]) assert.equal(typeof w[key], "string", `${w.key}: ${key}`);
        assert.ok(w.description.length >= 180 && w.description.length <= 700, `${w.key}: ${w.description.length} hərf`);
        const sentences = w.description.replace(/\b(\d+|c|təx)\./g, "$1").match(/[.!?](?=\s|$)/g).length;
        assert.ok(sentences >= 3 && sentences <= 6, `${w.key}: ${sentences} cümlə`);
        assert.ok(w.title.length <= 120 && w.author.length <= 120 && w.technique.length <= 120, w.key);
        assert.ok(w.width_cm >= 60 && w.width_cm <= 400, w.key);
        assert.doesNotMatch(JSON.stringify([w.title, w.author, w.technique, w.place, w.description]), /—|[а-яё]|\bTODO\b|https?:/i, w.key);
    }
});

test("Azərbaycan girişdədir və ən çoxu iki əşyadır, altı qitə var, sözlər hörmətlidir, Benin lövhəsinin yolu düz yazılıb", async () => {
    const {culturesWorks: works} = await load("exhibit_cultures.js"), keys = works.map(w => w.key);
    assert.deepEqual(works.map(w => w.region), [...Array(2).fill("az"), ...Array(22).fill("world")]);
    for (const [name, sample] of Object.entries({Asiya: ["noh", "patola", "wayang"], Avropa: ["bauta", "kokoshnik"], Afrika: ["kente", "mblo", "zulu"], "Şimali Amerika": ["blanket", "talavera"], "Cənubi Amerika": ["poncho"], Okeaniya: ["stickchart"]}))
        for (const key of sample) assert.ok(keys.includes(key), `${name}: ${key}`);
    assert.doesNotMatch(JSON.stringify(works.map(w => [w.title, w.description])), /ekzotik|primitiv|vəhşi|geridə qalmış/i);
    const benin = works.find(w => w.key === "benin").description;
    assert.match(benin, /1897/); assert.match(benin, /qarət/); assert.match(benin, /qaytarılmasını/);
});

test("şəkillər: fayl var, ölçüsü düzdür, lisenziya və mənbə açıqdır, artıq fayl yoxdur, cəmi 4 MB-dan azdır", async () => {
    const {CULTURES_PHOTOS: photos} = await load("photos_cultures.js"), {culturesWorks: works} = await load("exhibit_cultures.js");
    const files = fs.readdirSync(path.join(DIR, "museum")).filter(f => f.startsWith("u_"));
    assert.deepEqual(works.map(w => w.photo).sort(), Object.keys(photos).sort(), "hər şəkil bir əşyanındır");
    assert.deepEqual(files.map(f => f.replace(".webp", "")).sort(), [...Object.keys(photos), "u_door"].sort());
    let bytes = 0;
    for (const file of files) { bytes += fs.statSync(path.join(DIR, "museum", file)).size; assert.doesNotMatch(file, /teaser|banner|ads/); }
    assert.ok(bytes < 4 * 1024 * 1024, `${bytes}`);
    for (const [key, [text, license, source, size]] of Object.entries(photos)) {
        assert.deepEqual(webpSize(path.join(DIR, "museum", `${key}.webp`)), size, `${key}: nisbət faylla eyni olmalıdır`);
        assert.ok(text.trim().length > 3, key); assert.match(license, /^(ictimai mülkiyyət|CC0|CC BY-SA 3\.0|CC BY-SA 4\.0)$/, key);
        if (source.startsWith("https:")) { assert.match(source, /^https:\/\/(clevelandart\.org\/art\/[\d.]+|www\.metmuseum\.org\/art\/collection\/search\/\d+)$/, key); assert.equal(license, "CC0", key); }
        else assert.match(source, /\.(jpe?g|png)$/i, key);
    }
});

test("photos.js-ə qoşulandan sonra əsərin şəkli və mənbə keçidi düzdür", async t => {
    const {creditOf} = await load("photos.js"), {culturesWorks: works} = await load("exhibit_cultures.js");
    if (!creditOf("u_noh")) return t.skip("photos_cultures.js hələ photos.js-ə qoşulmayıb");
    for (const w of works) {
        assert.ok(w.src.endsWith(`/museum/${w.photo}.webp`), w.key); assert.equal(w.size.length, 2);
        assert.match(creditOf(w.photo).url, /^https:\/\/(clevelandart\.org|www\.metmuseum\.org|commons\.wikimedia\.org\/wiki\/File:(?!https))/, w.key);
    }
});
