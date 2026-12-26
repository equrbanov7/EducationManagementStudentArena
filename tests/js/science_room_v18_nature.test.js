// «Təbiət tarixi»: hər əsərin məlumatı tamdır, şəkli var və açıq lisenziyalıdır, sıra ən qədimdən bu günədir, milyon illik yaş zaman xəttində əsrə çevrilmir.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nature-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
// photos.js hələ NATURE_PHOTOS-u qoşmayıbsa, nüsxədə qoşulur: test zalın öz fayllarını yoxlayır.
const photosFile = path.join(tmp, "gallery/photos.js"), photosText = fs.readFileSync(photosFile, "utf8");
if (!photosText.includes("photos_nature.js")) {
    const joined = photosText.replace("const MUSEUM_PHOTOS = {", "const MUSEUM_PHOTOS = {...NATURE_PHOTOS, ");
    assert.notEqual(joined, photosText, "photos.js-də MUSEUM_PHOTOS sətri dəyişib");
    fs.writeFileSync(photosFile, `import {NATURE_PHOTOS} from "./photos_nature.js";\n${joined}`);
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
/** «təx. 567–550 milyon il əvvəl» → 558,5e6 (aralığın ortası); yaş belə yazılmayıbsa null. */
function ageOf(year) {
    const m = year.match(/([\d,]+)(?:–([\d,]+))? (min|milyon|milyard) il əvvəl/);
    if (!m) return null;
    const [from, to] = [m[1], m[2] || m[1]].map(s => Number(s.replace(",", ".")));
    return (from + to) / 2 * {min: 1e3, milyon: 1e6, milyard: 1e9}[m[3]];
}

test("zal və əsərlər: say, açarlar, məcburi sahələr, mətnin uzunluğu", async () => {
    const {natureHall, natureWorks} = await load("exhibit_nature.js"), {THEMES} = await load("themes.js");
    assert.equal(natureHall.id, "nature"); assert.equal(natureHall.title, "Təbiət tarixi"); assert.ok(THEMES[natureHall.theme]);
    assert.doesNotMatch(natureHall.description, /—/);
    assert.ok(natureWorks.length >= 22 && natureWorks.length <= 28, `${natureWorks.length}`);
    for (const key of ["key", "title"]) assert.equal(new Set(natureWorks.map(w => w[key])).size, natureWorks.length, key);
    for (const w of natureWorks) {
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

test("aidiyyət və sıra: Azərbaycan 4 əsərdən çox deyil, bütün qitələr var, sıra ən qədimdən bu günədir", async () => {
    const {natureHall, natureWorks} = await load("exhibit_nature.js"), {regionOf} = await load("timeline_data.js");
    assert.deepEqual(natureWorks.filter(w => w.region === "az").map(w => w.key), ["azix", "binagadi", "volcano", "seal"]);
    for (const w of natureWorks) { assert.ok(["az", "world"].includes(w.region), w.key); assert.equal(regionOf(natureHall, w), w.region, w.key); }
    const places = natureWorks.map(w => w.place).join(" ");
    for (const where of ["Namibiya", "Çin", "Avstraliya", "Antarktida", "Argentina", "Kanada", "Almaniya"]) assert.ok(places.includes(where), where);
    const ages = natureWorks.map(w => ageOf(w.year)), old = ages.filter(a => a !== null);
    assert.equal(old.length, 20); assert.ok(ages.slice(0, old.length).every(a => a !== null), "əvvəl qədim tapıntılar, sonra yaxın dövr");
    old.slice(1).forEach((a, i) => assert.ok(a <= old[i], `${natureWorks[i + 1].key}: ${old[i]} → ${a}`));
});

test("zaman xətti: milyon və min illik yaş əsrə çevrilmir, yaxın tarixlər öz əsrinə düşür", async () => {
    const {natureHall, natureWorks} = await load("exhibit_nature.js"), {collect, yearOf} = await load("timeline_data.js");
    for (const w of natureWorks.filter(x => ageOf(x.year) !== null || /yaşayan|fəaldır/.test(x.year))) assert.equal(yearOf(w.year), null, `${w.key}: «${w.year}» ${yearOf(w.year)}-ci il kimi oxunur`);
    const {items, undated} = collect([{hall: natureHall, works: natureWorks}]);
    assert.deepEqual(items.map(i => [i.work.key, i.year]), [["dodo", 1650], ["whale", 1891], ["thylacine", 1936]]);
    assert.equal(items.length + undated.length, natureWorks.length);
});

test("surət göstərilən əsərdə bu yazılır, mübahisəli yaş belə adlanır", async () => {
    const {natureWorks} = await load("exhibit_nature.js"), of = key => natureWorks.find(w => w.key === key);
    for (const key of ["dickinsonia", "tiktaalik", "dippy", "patagotitan", "sue", "lucy"]) assert.match(of(key).technique, /surət/, key);
    for (const key of ["dickinsonia", "dippy", "patagotitan", "sue", "lucy"]) assert.match(of(key).description, /surət/, key);
    assert.match(of("cryolopho").technique, /Bərpa/);
    for (const key of ["azix", "binagadi"]) assert.match(of(key).year, /mübahisəlidir/, key);
});

test("şəkillər: fayl var, ölçüsü düzdür, lisenziya açıqdır, artıq fayl yoxdur, cəmi 4 MB-dan azdır", async () => {
    const {natureWorks} = await load("exhibit_nature.js"), {NATURE_PHOTOS} = await load("photos_nature.js"), {creditOf, drawn} = await load("photos.js");
    const files = fs.readdirSync(path.join(DIR, "museum")).filter(f => f.startsWith("n_"));
    assert.deepEqual(files.map(f => f.replace(".webp", "")).sort(), [...Object.keys(NATURE_PHOTOS), "n_door"].sort());
    assert.deepEqual(natureWorks.map(w => w.photo).sort(), Object.keys(NATURE_PHOTOS).sort());
    for (const w of natureWorks) {
        assert.deepEqual(webpSize(path.join(DIR, "museum", `${w.photo}.webp`)), w.size, w.key);
        assert.ok(w.src.endsWith(`/museum/${w.photo}.webp`)); assert.equal(drawn(w), false);
        const credit = creditOf(w.photo);
        assert.match(credit.license, /^(ictimai mülkiyyət|CC BY 2\.5|CC BY 4\.0|CC BY-SA 3\.0|CC BY-SA 4\.0)$/, w.key);
        if (credit.license.startsWith("CC")) assert.match(credit.licenseUrl, /^https:\/\/creativecommons\.org\//, w.key);
        assert.match(credit.text, /^\S{3,}/, w.key); assert.match(credit.url, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:.+\.(jpe?g|png)$/i, w.key);
    }
    const bytes = files.reduce((sum, f) => sum + fs.statSync(path.join(DIR, "museum", f)).size, 0);
    assert.ok(bytes < 4 * 1024 * 1024, `${bytes}`);
    const [w, h] = webpSize(path.join(DIR, "museum/n_door.webp")); assert.ok(h > w, "qapı şəkli dikdir");
});

test("zalın yolu: bütün əsərlər asılır", async () => {
    const {natureHall, natureWorks} = await load("exhibit_nature.js"), {arrange} = await load("layout.js"), {THEMES} = await load("themes.js");
    const plan = arrange(natureWorks.map(w => ({...w, ratio: w.size[1] / w.size[0]})), THEMES[natureHall.theme].form);
    assert.equal(new Set(plan.spots.map(s => s.index)).size, natureWorks.length);
});
