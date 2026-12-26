// «Azərbaycan xalçaları»: hər xalçanın məlumatı tamdır, şəkli var, açıq lisenziyalıdır və dartılmır; məktəblər və naxış izahları yerindədir.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "carpet-"));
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

test("xalçalar: say, açarlar, məcburi sahələr və mətnin uzunluğu", async () => {
    const {carpetHall, carpetWorks: works} = await load("exhibit_carpet.js"), {THEMES} = await load("themes.js");
    assert.equal(carpetHall.id, "carpet"); assert.ok(THEMES[carpetHall.theme]);
    assert.ok(works.length >= 20 && works.length <= 28, `${works.length}`);
    for (const key of ["key", "title"]) assert.equal(new Set(works.map(w => w[key])).size, works.length, key);
    for (const w of works) {
        for (const key of ["wiki", "title", "author", "technique", "description"]) assert.ok(w[key]?.trim(), `${w.key}: ${key}`);
        for (const key of ["year", "dims", "place"]) assert.equal(typeof w[key], "string", `${w.key}: ${key}`);
        assert.ok(w.description.length >= 180 && w.description.length <= 700, `${w.key}: ${w.description.length} hərf`);
        const sentences = w.description.replace(/\b(\d+)\./g, "$1").match(/[.!?](?=\s|$)/g).length;
        assert.ok(sentences >= 3 && sentences <= 6, `${w.key}: ${sentences} cümlə`);
        assert.match(w.description, /Nəyə diqqət edin: /, w.key);
        for (const key of ["title", "author", "technique", "place"]) assert.ok(w[key].length <= 120, `${w.key}: ${key}`);
        assert.ok(w.width_cm >= 60 && w.width_cm <= 400, w.key);
        assert.ok(["az", "world"].includes(w.region), w.key);
        assert.doesNotMatch(JSON.stringify([w.title, w.author, w.technique, w.place, w.description]), /—|[ыэё]|\bTODO\b|https?:/, w.key);
    }
});

test("şəkillər: fayl var, ölçüsü cədvəllə eynidir, lisenziya açıqdır, həcm həddindədir", async () => {
    const {CARPET_PHOTOS} = await load("photos_carpet.js"), {CARPETS} = await load("exhibit_carpet_data.js");
    const keys = CARPETS.map(row => `c_${row[0]}`).sort();
    assert.deepEqual(Object.keys(CARPET_PHOTOS).sort(), keys);
    const files = fs.readdirSync(path.join(DIR, "museum")).filter(f => /^c_/.test(f)).map(f => f.replace(".webp", ""));
    assert.deepEqual(files.sort(), [...keys, "c_door"].sort(), "artıq və ya çatışmayan fayl yoxdur");
    for (const [key, [text, license, name, size]] of Object.entries(CARPET_PHOTOS)) {
        const file = path.join(DIR, "museum", `${key}.webp`);
        assert.deepEqual(webpSize(file), size, `${key}: nisbət faylla eyni olmalıdır, yoxsa xalça dartılar`);
        assert.ok(Math.max(...size) <= 1100 && fs.statSync(file).size <= 180 * 1024, `${key}: çox böyükdür`);
        assert.match(license, /^(ictimai mülkiyyət|CC0|CC BY-SA 3\.0|CC BY-SA 4\.0)$/, key);
        assert.match(name, /^[^\s/]+\.(jpe?g|png)$/i, key);
        assert.match(text, /^Foto/, key);
        if (license.startsWith("CC BY")) assert.match(text, /^Foto: \S{3,}/, `${key}: müəllif göstərilməlidir`);
    }
});

test("ölçü: yazılan real ölçü şəklin nisbəti ilə uyğundur və divardakı en ondan götürülüb", async () => {
    const {CARPET_PHOTOS} = await load("photos_carpet.js"), {CARPETS} = await load("exhibit_carpet_data.js");
    let checked = 0;
    for (const [key, , , , , , dims, width] of CARPETS) {
        const m = dims.match(/^([\d,]+) × ([\d,]+) sm$/); if (!m) continue;
        const [h, w] = m.slice(1).map(v => Number(v.replace(",", "."))), [pw, ph] = CARPET_PHOTOS[`c_${key}`][3];
        assert.ok(Math.abs(Math.log((h / w) / (ph / pw))) < 0.16, `${key}: ${h / w} / ${ph / pw}`);
        assert.ok(Math.abs(width - Math.min(400, Math.max(60, w))) <= 1, `${key}: ${width}`);
        checked++;
    }
    assert.ok(checked >= 12, `${checked}`);
});

test("məzmun: yeddi məktəb, xovsuz növlər, naxış mənaları və mübahisəli mənşə açıq yazılıb", async () => {
    const {CARPETS} = await load("exhibit_carpet_data.js"), all = JSON.stringify(CARPETS), row = key => CARPETS.find(r => r[0] === key);
    for (const word of ["Bakı", "Quba", "Şirvan", "Gəncə", "Qazax", "Qarabağ", "Təbriz", "Kilim", "Vərni", "Sumax", "Zili", "Şəddə", "Buta", "əjdaha", "Göl"]) assert.ok(all.includes(word), word);
    for (const key of ["ardabil", "paziriq", "ejdaha", "malibeyli"]) assert.match(row(key)[9], /mübahisəli/, key);
    for (const key of ["bellini", "ejdaha"]) assert.match(row(key)[9], /«Qafqaz»/, `${key}: muzeyin yazdığı mənşə gizlədilmir`);
    assert.match(row("anhalt")[9], /«İran»/);
});
