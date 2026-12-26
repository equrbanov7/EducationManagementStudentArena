// «Heykəllər muzeyi» və «Məşhur tablolar»: hər əsərin məlumatı tamdır, şəkli var və açıq lisenziyalıdır, tablolar kəsilmir, muzey mövzuları serverə getmir.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery"), ROOT = path.join(__dirname, "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "museum-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
const load = file => import(pathToFileURL(path.join(tmp, "gallery", file)).href);
const read = file => fs.readFileSync(path.join(DIR, file), "utf8");
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));

/** WEBP faylının eni və hündürlüyü (VP8, VP8L, VP8X). */
function webpSize(file) {
    const b = fs.readFileSync(file), kind = b.toString("latin1", 12, 16);
    assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12), "RIFFWEBP", file);
    if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (kind === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}
const HALLS = ["sculpture", "painting"];
const SYMBOLIC = ["nizami", "azad", "natavan", "fuzuli", "uzeyir", "nesimi", "settar", "cavid", "qorqud"];

test("muzey zalları: say, açarlar, məcburi sahələr və mətnin uzunluğu", async () => {
    const {BUILTIN} = await load("demo.js");
    for (const id of HALLS) {
        const {works} = BUILTIN[id];
        assert.ok(works.length >= 26 && works.length <= 32, `${id}: ${works.length}`);
        assert.equal(new Set(works.map(w => w.id)).size, works.length, id);
        assert.equal(new Set(works.map(w => w.title)).size, works.length, id);
        for (const w of works) {
            for (const key of ["wiki", "title", "author", "description"]) assert.ok(w[key]?.trim(), `${w.id}: ${key}`);
            for (const key of ["year", "technique", "dims", "place"]) assert.equal(typeof w[key], "string", `${w.id}: ${key}`);
            assert.ok(w.description.length >= 180 && w.description.length <= 700, `${w.id}: ${w.description.length} hərf`);
            const sentences = w.description.replace(/\b(\d+|c|təx)\./g, "$1").match(/[.!?](?=\s|$)/g).length;
            assert.ok(sentences >= 3 && sentences <= 6, `${w.id}: ${sentences} cümlə`);
            assert.ok(w.title.length <= 120 && w.author.length <= 120 && w.technique.length <= 120, `${w.id}: köçürəndə server qəbul etməz`);
            assert.ok(w.width_cm >= 60 && w.width_cm <= 400, w.id);
            assert.doesNotMatch(JSON.stringify([w.title, w.author, w.description]), /—|[ыэё]|\bTODO\b|https?:/, w.id);
        }
    }
    const first = id => BUILTIN[id].works.slice(0, 5).map(w => w.id.split("-")[1]);
    assert.deepEqual(first("sculpture"), ["nizami", "ram", "azad", "natavan", "fuzuli"], "Azərbaycan heykəlləri girişdədir");
    assert.ok(first("painting").includes("qacqin"), "Azərbaycan tabloları girişdədir");
});

test("şəkillər: fayl var, ölçüsü düzdür, lisenziya açıqdır, artıq fayl yoxdur, iki zal birlikdə 8 MB-dan azdır", async () => {
    const {BUILTIN} = await load("demo.js"), {creditOf, drawn} = await load("photos.js"), {MUSEUM_PHOTOS} = await load("photos_museum.js");
    const works = HALLS.flatMap(id => BUILTIN[id].works), files = fs.readdirSync(path.join(DIR, "museum")).filter(f => /^[sp]_/.test(f));
    let bytes = 0;
    for (const w of works.filter(x => x.src)) {
        const file = path.join(DIR, "museum", `${w.photo}.webp`);
        assert.ok(fs.existsSync(file), w.id); bytes += fs.statSync(file).size;
        assert.deepEqual(webpSize(file), w.size, `${w.id}: nisbət faylla eyni olmalıdır, yoxsa tablo dartılar`);
        assert.ok(Math.abs(w.ratio - w.size[1] / w.size[0]) < 1e-9);
        assert.ok(w.src.endsWith(`/museum/${w.photo}.webp`)); assert.equal(drawn(w), false, "şəkil birbaşa göstərilir");
        const credit = creditOf(w.photo);
        assert.match(credit.license, /^(ictimai mülkiyyət|CC0|CC BY 2\.5|CC BY 3\.0|CC BY-SA 3\.0|CC BY-SA 4\.0)$/, w.id);
        assert.match(credit.url, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:.+\.(jpe?g|png)$/i, w.id);
        if (credit.license.startsWith("CC")) assert.match(credit.licenseUrl, /^https:\/\/creativecommons\.org\//, w.id);
        if (credit.license.startsWith("CC BY")) assert.match(credit.text, /^\S{3,}/, `${w.id}: müəllif göstərilməlidir`);
    }
    assert.deepEqual(files.map(f => f.replace(".webp", "")).sort(), Object.keys(MUSEUM_PHOTOS).sort());
    assert.deepEqual(works.filter(w => w.src).map(w => w.photo).sort(), Object.keys(MUSEUM_PHOTOS).sort(), "hər şəkil bir əsərindir");
    assert.ok(bytes < 8 * 1024 * 1024, `${bytes}`);
    assert.ok(files.every(f => !/teaser|banner|ads/.test(f)), "reklam bloklayanlar belə adları kəsir");
});

test("müəllif hüququ: çağdaş abidələr yalnız çəkilmiş lövhə ilə göstərilir, kartda bu yazılır; tablo kəsilmir", async () => {
    const {BUILTIN} = await load("demo.js"), {MUSEUM_PHOTOS} = await load("photos_museum.js"), {FIGURES} = await load("exhibit_sculpture_art.js");
    assert.deepEqual(Object.keys(FIGURES).sort(), [...SYMBOLIC].sort());
    const drawnOnes = BUILTIN.sculpture.works.filter(w => !w.src);
    assert.deepEqual(drawnOnes.map(w => w.key).sort(), [...SYMBOLIC].sort());
    for (const w of drawnOnes) { assert.match(w.sign, /Simvolik rəsm/); assert.equal(MUSEUM_PHOTOS[w.photo], undefined, w.id); }
    assert.ok(BUILTIN.painting.works.every(w => w.src), "tabloların hamısı şəkildir");
    for (const w of BUILTIN.painting.works) assert.ok(!/kəsilib/.test(MUSEUM_PHOTOS[w.photo][0]) || ["maral", "heyat"].includes(w.key), `${w.id}: yalnız divar rəsmində kəsim olar`);
});

test("muzey mövzuları serverin siyahısında yoxdur: seçimdə görünmür, nüsxə çıxanda mövcud mövzuya düşür", async () => {
    const {THEMES} = await load("themes.js"), {BUILTIN} = await load("demo.js"), {FORMS} = await load("layout.js");
    const model = fs.readFileSync(path.join(ROOT, "apps/labs/models/exhibition.py"), "utf8");
    const allowed = [...model.match(/class Theme\(.*?\n((?:\s{8}.*\n)+)/)[1].matchAll(/=\s*"([a-z]+)"/g)].map(m => m[1]);
    assert.ok(allowed.includes("plaster") && allowed.includes("memorial"), allowed.join());
    for (const [id, theme] of Object.entries(THEMES)) {
        assert.equal(allowed.includes(id), !theme.builtin, id);
        if (theme.builtin) { assert.ok(allowed.includes(theme.copyAs), id); assert.ok(FORMS[theme.form], id); assert.match(read("gallery.css"), new RegExp(`\\.is-${id} \\{`)); }
    }
    assert.equal(BUILTIN.sculpture.hall.theme, "marble"); assert.equal(BUILTIN.painting.hall.theme, "museum");
    assert.match(read("forms.js"), /filter\(\(\[, t\]\) => !t\.builtin\)/);
    assert.match(read("app.js"), /theme: themeOf\(from\.theme\)\.copyAs \|\| from\.theme/);
});

test("yazısı düzəldilən muzey əsəri: müəllif və il yerində qalır, simaların «kim olub» sətri yaranmır", async () => {
    const {withEdits} = await load("plaques.js"), {BUILTIN} = await load("demo.js"), {works} = BUILTIN.painting;
    const row = {id: 9, version: 2, is_main: true, status: "approved", kind: "text", place: `exhibit:${works[3].id}`, title: "Yeni ad", years: "1530", role: "Müəllif", body: "Yeni mətn", source: ""};
    const [edited] = withEdits([works[3]], [row]);
    assert.deepEqual([edited.title, edited.year, edited.author, edited.description], ["Yeni ad", "1530", "Müəllif", "Yeni mətn"]);
    assert.ok(!edited.role && !edited.years); assert.equal(edited.src, works[3].src);
});

test("zalın yolu: əsərlər asılır, boş yerlər mərmər fiqur üçün qalır", async () => {
    const {arrange} = await load("layout.js"), {BUILTIN} = await load("demo.js"), {THEMES} = await load("themes.js"), {MARBLES} = await load("decor_museum.js");
    for (const id of HALLS) {
        const {hall, works} = BUILTIN[id], plan = arrange(works, THEMES[hall.theme].form);
        assert.equal(plan.spots.length, works.length); assert.ok(plan.niches.length >= 4, `${id}: ${plan.niches.length} boş yer`);
        assert.equal(new Set(plan.spots.map(s => s.index)).size, works.length);
    }
    assert.ok(MARBLES.length >= 6 && MARBLES.length <= 16); assert.equal(new Set(MARBLES.map(m => m.name)).size, MARBLES.length);
});

test("server siyahıları: iki zal materiallarda və musiqidə tanınır", () => {
    const py = file => fs.readFileSync(path.join(ROOT, "apps/labs/exhibition", file), "utf8");
    for (const id of HALLS) { assert.match(py("materials.py").match(/^HALLS = \([^)]*\)/m)[0], new RegExp(`"${id}"`)); assert.match(py("music.py").match(/^BUILTIN = \([^)]*\)/m)[0], new RegExp(`"${id}"`)); assert.ok(id.length <= 12); }
    assert.match(fs.readFileSync(path.join(DIR, "../materials/app.js"), "utf8"), /sculpture: "Heykəllər muzeyi", painting: "Məşhur tablolar"/);
});
