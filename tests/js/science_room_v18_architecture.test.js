// «Azərbaycan memarlığı» zalı: hər abidənin məlumatı tamdır, foto açıq lisenziyalıdır, qorunan binalar yalnız çertyojla göstərilir.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "architecture-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
// photos.js zalın şəkillərini hələ tanımırsa, müvəqqəti nüsxədə qoşulur: test modulun özünü yoxlayır.
const photosFile = path.join(tmp, "gallery/photos.js"), photosSource = fs.readFileSync(photosFile, "utf8");
if (!photosSource.includes("photos_architecture.js")) {
    const patched = photosSource.replace("const MUSEUM_PHOTOS = {", "const MUSEUM_PHOTOS = {...ARCHITECTURE_PHOTOS, ");
    assert.notEqual(patched, photosSource, "photos.js-də şəkil siyahısının yeri dəyişib");
    fs.writeFileSync(photosFile, `import {ARCHITECTURE_PHOTOS} from "./photos_architecture.js";\n${patched}`);
}
const load = file => import(pathToFileURL(path.join(tmp, "gallery", file)).href);
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));

const DRAWN = ["alov", "heydar", "hokumet", "xalca"];
const ROMAN = {IV: 4, V: 5, XI: 11, XII: 12, XIV: 14, XV: 15, XVII: 17, XVIII: 18, XIX: 19};
/** Abidənin başlanğıc ili (sıranı yoxlamaq üçün təxmini). */
function startYear(year) {
    const exact = year.match(/\b(1\d{3}|20\d{2})\b/), roman = year.match(/\b[XVI]+\b/);
    return exact && !(roman && roman.index < exact.index) ? Number(exact[1]) : (ROMAN[roman[0]] - 1) * 100;
}
function webpSize(file) {
    const b = fs.readFileSync(file), kind = b.toString("latin1", 12, 16);
    assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12), "RIFFWEBP", file);
    if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (kind === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

test("abidələr: say, açarlar, məcburi sahələr, mətnin uzunluğu və dili", async () => {
    const {architectureHall: hall, architectureWorks: works} = await load("exhibit_architecture.js"), {THEMES} = await load("themes.js");
    assert.equal(hall.id, "architecture"); assert.ok(hall.id.length <= 12); assert.ok(THEMES[hall.theme]);
    assert.ok(works.length >= 22 && works.length <= 28, `${works.length}`);
    for (const field of ["key", "title", "wiki"]) assert.equal(new Set(works.map(w => w[field])).size, works.length, field);
    for (const w of works) {
        for (const field of ["wiki", "title", "author", "year", "technique", "site", "description"]) assert.ok(w[field]?.trim(), `${w.key}: ${field}`);
        assert.equal(typeof w.dims, "string", w.key); assert.ok(w.place.startsWith(w.site) && w.place.endsWith(w.unesco || w.site), w.key);
        assert.ok(w.description.length >= 250 && w.description.length <= 700, `${w.key}: ${w.description.length} hərf`);
        const sentences = w.description.replace(/\b(\d+|c|təx)\./g, "$1").match(/[.!?](?=\s|$)/g).length;
        assert.ok(sentences >= 3 && sentences <= 6, `${w.key}: ${sentences} cümlə`);
        assert.match(w.description, /Nəyə diqqət edin: /, w.key);
        assert.ok([w.title, w.author, w.technique].every(t => t.length <= 120), `${w.key}: köçürəndə server qəbul etməz`);
        assert.ok(w.width_cm >= 60 && w.width_cm <= 400, w.key);
        assert.doesNotMatch(JSON.stringify([w.title, w.author, w.year, w.technique, w.dims, w.place, w.description]), /—|[а-яё]|\bTODO\b|https?:|\btest\b/i, w.key);
    }
});

test("sıra dövr sırasıdır, mübahisəli tarix və təyinat açıq yazılır", async () => {
    const {architectureWorks: works} = await load("exhibit_architecture.js"), by = key => works.find(w => w.key === key);
    const years = works.filter(w => w.key !== "ramana").map(w => [w.key, startYear(w.year)]);
    for (let i = 1; i < years.length; i++) assert.ok(years[i][1] >= years[i - 1][1] - 110, `${years[i - 1]} → ${years[i]}`);
    for (const key of ["qum", "kis", "qizqalasi", "xudaferin", "saray", "atesgah", "ramana"]) assert.match(JSON.stringify(by(key)), /mübahisəli/i, key);
    assert.match(by("qizqalasi").description, /heç biri qəti sübut olunmayıb/);
});

test("UNESCO: siyahıda olan və namizəd olan abidələr qarışdırılmır", async () => {
    const {architectureWorks: works} = await load("exhibit_architecture.js"), listed = works.filter(w => /Ümumdünya irsi/.test(w.unesco)).map(w => w.key).sort();
    assert.deepEqual(listed, ["icheri", "qizqalasi", "saray", "seki"]);
    for (const w of works.filter(x => x.unesco && !listed.includes(x.key))) assert.match(w.unesco, /^UNESCO-nun ilkin siyahısı \((1998|2001|2021)/, w.key);
});

test("şəkillər: fayl var, ölçüsü düzdür, yüngüldür, müəllif və lisenziya göstərilir, artıq fayl yoxdur", async () => {
    const {architectureWorks: works} = await load("exhibit_architecture.js"), {ARCHITECTURE_PHOTOS} = await load("photos_architecture.js"), {creditOf} = await load("photos.js");
    const files = fs.readdirSync(path.join(DIR, "museum")).filter(f => f.startsWith("a_")).map(f => f.replace(".webp", "")).sort();
    assert.deepEqual(files, Object.keys(ARCHITECTURE_PHOTOS).sort());
    assert.deepEqual(files, works.filter(w => w.src).map(w => w.photo).sort());
    for (const w of works.filter(x => x.src)) {
        const file = path.join(DIR, "museum", `${w.photo}.webp`), credit = creditOf(w.photo);
        assert.deepEqual(webpSize(file), w.size, `${w.key}: nisbət faylla eyni olmalıdır`);
        assert.ok(Math.max(...w.size) <= 1100 && fs.statSync(file).size <= 184320, w.key);
        assert.match(credit.license, /^(ictimai mülkiyyət|CC0|CC BY 4\.0|CC BY-SA 3\.0|CC BY-SA 4\.0)$/, w.key);
        assert.match(credit.url, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:.+\.jpe?g$/i, w.key); assert.match(credit.text, /^\S{3,}/, w.key);
        if (credit.license.startsWith("CC")) assert.match(credit.licenseUrl, /^https:\/\/creativecommons\.org\//, w.key);
    }
});

test("müəllif hüququ: müasir binaların fotosu yoxdur, çertyoj çəkilir və kartda bu yazılır", async () => {
    const {architectureWorks: works} = await load("exhibit_architecture.js"), {BUILDINGS} = await load("exhibit_architecture_art.js"), {ARCHITECTURE_PHOTOS} = await load("photos_architecture.js");
    assert.deepEqual(Object.keys(BUILDINGS).sort(), DRAWN);
    assert.deepEqual(works.filter(w => !w.src).map(w => w.key).sort(), DRAWN);
    for (const key of DRAWN) {
        const w = works.find(x => x.key === key), texts = [], calls = {save: 0, restore: 0};
        assert.equal(ARCHITECTURE_PHOTOS[`a_${key}`], undefined); assert.match(w.sign, /Simvolik çertyoj/); assert.deepEqual(w.size, [1200, 900]);
        assert.match(w.description, /çertyoj/i, `${key}: kartda çertyoj olduğu yazılır`);
        const g = new Proxy({}, {
            get: (t, name) => (name in t ? t[name] : name === "measureText" ? text => ({width: String(text).length * 24}) : (...a) => { if (name === "fillText") texts.push(a[0]); if (name in calls) calls[name] += 1; for (const v of a) if (typeof v === "number") assert.ok(Number.isFinite(v), `${key}: ${String(name)}`); return {addColorStop() {}}; }),
            set: (t, name, value) => { t[name] = value; return true; },
        });
        w.draw(g, 1200, 900);
        assert.ok(texts.includes(w.title), `${key}: ${texts}`); assert.ok(texts.some(t => /simvolik çertyoj/i.test(t))); assert.equal(calls.save, calls.restore);
    }
});
