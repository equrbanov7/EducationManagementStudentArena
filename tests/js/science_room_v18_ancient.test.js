// «Qədim dünya» zalı: hər əsər tamdır, şəkli və açıq lisenziyası var, il sətri zaman xəttində düzgün əsrə düşür, Azərbaycan əsəri 5-dən çox deyil.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ancient-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
// Şəkil siyahısı photos.js-ə hələ qoşulmayıbsa, yalnız müvəqqəti nüsxədə qoşulur ki, zal ayrıca yoxlana bilsin.
const photosFile = path.join(tmp, "gallery/photos.js"), photosText = fs.readFileSync(photosFile, "utf8");
if (!photosText.includes("photos_ancient.js")) {
    const wired = photosText.replace("const MUSEUM_PHOTOS = {", "const MUSEUM_PHOTOS = {...ANCIENT_PHOTOS, ");
    assert.notEqual(wired, photosText, "photos.js-də MUSEUM_PHOTOS tapılmadı");
    fs.writeFileSync(photosFile, `import {ANCIENT_PHOTOS} from "./photos_ancient.js";\n${wired}`);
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
// Gözlənilən əsr əl ilə yazılıb: il sətri dəyişəndə və ya yearOf onu səhv oxuyanda yoxlama dayanır.
const CENTURY = {
    yalli: -95, qayiq: -65, gemiqaya: -25, muncuq: -10, alban: 5, ishango: -185, urstandard: -26, urgame: -26, indus: -26, hammurabi: -18, eanasir: -18, rhind: -16, tut: -14,
    hittite: -13, oracle: -13, olmec: -12, worldmap: -6, croesus: -6, cyrus: -6, bells: -5, nok: -5, nazca: -5, rosetta: -2, antikythera: -2, vindolanda: 1, dresden: 11,
};

test("zal beynəlxalqdır: ad, say, aidiyyət və sıra", async () => {
    const {ancientHall, ancientWorks} = await load("exhibit_ancient.js"), {THEMES} = await load("themes.js"), {arrange} = await load("layout.js");
    assert.deepEqual([ancientHall.id, ancientHall.title], ["ancient", "Qədim dünya"]);
    assert.ok(ancientHall.id.length <= 12 && ancientHall.description.length > 60); assert.doesNotMatch(ancientHall.description, /—/);
    assert.ok(THEMES[ancientHall.theme], "mövzu mövcud olmalıdır");
    assert.ok(ancientWorks.length >= 24 && ancientWorks.length <= 28, `${ancientWorks.length}`);
    assert.ok(ancientWorks.every(w => ["az", "world"].includes(w.region)));
    const az = ancientWorks.filter(w => w.region === "az");
    assert.ok(az.length >= 1 && az.length <= 5, `Azərbaycan: ${az.length}`);
    assert.deepEqual(ancientWorks.slice(0, az.length), az, "Azərbaycan əsərləri girişdədir");
    const plan = arrange(ancientWorks, THEMES[ancientHall.theme].form);
    assert.equal(new Set(plan.spots.map(s => s.index)).size, ancientWorks.length);
});

test("mətnlər: məcburi sahələr, uzunluq, hərflər; heykəl zalı ilə təkrar yoxdur", async () => {
    const {ancientWorks} = await load("exhibit_ancient.js"), {sculptureWorks} = await load("exhibit_sculpture.js");
    assert.equal(new Set(ancientWorks.map(w => w.key)).size, ancientWorks.length);
    assert.equal(new Set(ancientWorks.map(w => w.title)).size, ancientWorks.length);
    const taken = new Set(sculptureWorks.flatMap(w => [w.title, w.wiki]));
    for (const w of ancientWorks) {
        for (const key of ["wiki", "title", "author", "year", "technique", "place", "description"]) assert.ok(w[key]?.trim(), `${w.key}: ${key}`);
        assert.equal(typeof w.dims, "string", w.key);
        assert.ok(!taken.has(w.title) && !taken.has(w.wiki), `${w.key}: heykəl zalında var`);
        assert.ok(w.description.length >= 180 && w.description.length <= 700, `${w.key}: ${w.description.length} hərf`);
        const sentences = w.description.match(/[.!?](?=\s|$)/g).length;
        assert.ok(sentences >= 3 && sentences <= 6, `${w.key}: ${sentences} cümlə`);
        assert.ok(w.title.length <= 120 && w.author.length <= 120 && w.technique.length <= 120, w.key);
        assert.ok(w.width_cm >= 60 && w.width_cm <= 400, w.key);
        assert.doesNotMatch(JSON.stringify([w.title, w.author, w.year, w.technique, w.dims, w.place, w.description]), /—|[\u0400-\u04ff]|\bTODO\b|\btest\b|https?:/i, w.key);
    }
});

test("zaman xətti: hər ilin əsri düzgündür, dünya əsərləri zaman ardıcıllığındadır", async () => {
    const {ancientWorks} = await load("exhibit_ancient.js"), {yearOf, centuryOf} = await load("timeline_data.js");
    assert.deepEqual(ancientWorks.map(w => w.key).sort(), Object.keys(CENTURY).sort());
    for (const w of ancientWorks) assert.equal(centuryOf(yearOf(w.year)), CENTURY[w.key], `${w.key}: «${w.year}» → ${yearOf(w.year)}`);
    const world = ancientWorks.filter(w => w.region === "world").map(w => centuryOf(yearOf(w.year)));
    assert.deepEqual(world, [...world].sort((a, b) => a - b));
});

test("şəkillər: fayl, ölçü, açıq lisenziya, müəllif; artıq fayl yoxdur, cəmi 4 MB-dan azdır", async () => {
    const {ancientWorks} = await load("exhibit_ancient.js"), {ANCIENT_PHOTOS} = await load("photos_ancient.js"), {creditOf, drawn} = await load("photos.js");
    const files = fs.readdirSync(path.join(DIR, "museum")).filter(f => f.startsWith("q_"));
    assert.deepEqual(files.map(f => f.replace(".webp", "")).sort(), Object.keys(ANCIENT_PHOTOS).sort());
    assert.deepEqual([...ancientWorks.map(w => w.photo), "q_door"].sort(), Object.keys(ANCIENT_PHOTOS).sort());
    for (const [key, row] of Object.entries(ANCIENT_PHOTOS)) {
        const size = webpSize(path.join(DIR, "museum", `${key}.webp`)), credit = creditOf(key);
        assert.deepEqual(size, row[3], key); assert.ok(Math.max(...size) <= 1100, key);
        assert.match(credit.license, /^(ictimai mülkiyyət|CC0|CC BY 3\.0|CC BY 4\.0|CC BY-SA 3\.0|CC BY-SA 4\.0)$/, key);
        assert.match(credit.url, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:.+\.(jpe?g|png|webp)$/i, key);
        if (credit.license.startsWith("CC")) assert.match(credit.licenseUrl, /^https:\/\/creativecommons\.org\//, key);
        assert.match(credit.text, /^\S{2,}/, `${key}: müəllif göstərilməlidir`);
    }
    for (const w of ancientWorks) { assert.ok(w.src.endsWith(`/museum/${w.photo}.webp`), w.key); assert.equal(drawn(w), false); }
    assert.ok(files.reduce((sum, f) => sum + fs.statSync(path.join(DIR, "museum", f)).size, 0) < 4 * 1024 * 1024);
    assert.ok(files.every(f => !/teaser|banner|ads/.test(f)));
});
