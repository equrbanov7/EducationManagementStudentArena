// «Kosmos zalı»: hər əsərin məlumatı tamdır, şəkli var və açıq lisenziyalıdır, Azərbaycan hissəsi 3 əsərdən çox deyil, şərti rəng mətndə deyilir.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "space-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
// photos.js hələ SPACE_PHOTOS-u qoşmayıbsa, nüsxədə qoşulur: test zalın öz fayllarını yoxlayır.
const photosFile = path.join(tmp, "gallery/photos.js"), photosText = fs.readFileSync(photosFile, "utf8");
if (!photosText.includes("photos_space.js")) {
    const joined = photosText.replace('import {MUSEUM_PHOTOS} from "./photos_museum.js";', 'import {MUSEUM_PHOTOS as BASE} from "./photos_museum.js";\nimport {SPACE_PHOTOS} from "./photos_space.js";\nconst MUSEUM_PHOTOS = {...BASE, ...SPACE_PHOTOS};');
    assert.notEqual(joined, photosText, "photos.js-də import sətri dəyişib");
    fs.writeFileSync(photosFile, joined);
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
    const {spaceHall, spaceWorks} = await load("exhibit_space.js"), {THEMES} = await load("themes.js");
    assert.equal(spaceHall.id, "space"); assert.equal(spaceHall.title, "Kosmos zalı"); assert.ok(THEMES[spaceHall.theme]);
    assert.doesNotMatch(spaceHall.description, /—/);
    assert.ok(spaceWorks.length >= 22 && spaceWorks.length <= 28, `${spaceWorks.length}`);
    for (const key of ["key", "title"]) assert.equal(new Set(spaceWorks.map(w => w[key])).size, spaceWorks.length, key);
    for (const w of spaceWorks) {
        for (const key of ["wiki", "title", "author", "year", "technique", "place", "description"]) assert.ok(w[key]?.trim(), `${w.key}: ${key}`);
        assert.equal(typeof w.dims, "string");
        assert.ok(w.description.length >= 180 && w.description.length <= 700, `${w.key}: ${w.description.length} hərf`);
        const sentences = w.description.replace(/\b(\d+|c|təx)\./g, "$1").match(/[.!?](?=\s|$)/g).length;
        assert.ok(sentences >= 3 && sentences <= 6, `${w.key}: ${sentences} cümlə`);
        assert.ok([w.title, w.author, w.technique].every(s => s.length <= 120), `${w.key}: köçürəndə server qəbul etməz`);
        assert.ok(w.width_cm >= 60 && w.width_cm <= 400, w.key);
        assert.doesNotMatch(JSON.stringify([w.title, w.author, w.technique, w.dims, w.place, w.description]), /—|[а-яё]|\bTODO\b|https?:|\btest/i, w.key);
    }
});

test("aidiyyət və tarix: Azərbaycan 3 əsərlə girişdədir, hər əsər zaman xəttinə düşür", async () => {
    const {spaceHall, spaceWorks} = await load("exhibit_space.js"), {regionOf, yearOf} = await load("timeline_data.js");
    assert.deepEqual(spaceWorks.filter(w => w.region === "az").map(w => w.key), ["samaxi", "maraga", "azerspace"]);
    assert.deepEqual(spaceWorks.slice(0, 3).map(w => w.region), ["az", "az", "az"]);
    for (const w of spaceWorks) {
        assert.ok(["az", "world"].includes(w.region), w.key); assert.equal(regionOf(spaceHall, w), w.region, w.key);
        assert.equal(yearOf(w.year), Number(w.year), w.key);
    }
    const authors = spaceWorks.map(w => w.author).join(" ");
    for (const who of ["NASA", "SSRİ", "Avropa Kosmik Agentliyi", "Çin", "Hindistan", "Yaponiya"]) assert.ok(authors.includes(who), who);
    const planets = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"];
    assert.deepEqual(spaceWorks.filter(w => planets.includes(w.key)).map(w => w.key), planets, "planetlər Günəşdən uzaqlıq sırası ilə");
});

test("rəngi şərti və ya gücləndirilmiş kadrda bu yazılır, maket maket adlanır", async () => {
    const {spaceWorks} = await load("exhibit_space.js"), text = key => spaceWorks.find(w => w.key === key).description;
    for (const key of ["sun", "pillars", "m87"]) assert.match(text(key), /[Rr]əng\S* şərtidir/, key);
    assert.match(text("carina"), /rənglər alimlərin seçimidir/);
    assert.match(text("mars"), /rəng və kontrast gücləndirilib/); assert.match(text("venus"), /rəngi dəqiq saymayın/);
    assert.match(text("mangalyaan"), /maketini/); assert.match(text("sputnik"), /nüsxələri/);
});

test("şəkillər: fayl var, ölçüsü düzdür, lisenziya açıqdır, artıq fayl yoxdur, cəmi 4 MB-dan azdır", async () => {
    const {spaceWorks} = await load("exhibit_space.js"), {SPACE_PHOTOS} = await load("photos_space.js"), {creditOf, drawn} = await load("photos.js");
    const files = fs.readdirSync(path.join(DIR, "museum")).filter(f => f.startsWith("k_"));
    assert.deepEqual(files.map(f => f.replace(".webp", "")).sort(), [...Object.keys(SPACE_PHOTOS), "k_door"].sort());
    assert.deepEqual(spaceWorks.map(w => w.photo).sort(), Object.keys(SPACE_PHOTOS).sort());
    for (const w of spaceWorks) {
        assert.deepEqual(webpSize(path.join(DIR, "museum", `${w.photo}.webp`)), w.size, w.key);
        assert.ok(w.src.endsWith(`/museum/${w.photo}.webp`)); assert.equal(drawn(w), false);
        const credit = creditOf(w.photo);
        assert.match(credit.license, /^(ictimai mülkiyyət|CC0|CC BY 4\.0|CC BY-SA 3\.0( IGO)?|CC BY-SA 4\.0)$/, w.key);
        assert.match(credit.text, /^\S{3,}/, w.key); assert.match(credit.url, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:.+\.(jpe?g|png)$/i, w.key);
    }
    const bytes = files.reduce((sum, f) => sum + fs.statSync(path.join(DIR, "museum", f)).size, 0);
    assert.ok(bytes < 4 * 1024 * 1024, `${bytes}`);
    const [w, h] = webpSize(path.join(DIR, "museum/k_door.webp")); assert.ok(h > w, "qapı şəkli dikdir");
});
