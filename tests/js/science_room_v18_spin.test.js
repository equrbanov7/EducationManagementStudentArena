// «3D bax»: skan faylları bütöv və yığcamdır, mənbə və lisenziya açıqdır, fırlatma / böyütmə hədləri düzdür, düymə yalnız modeli olan heykəldə çıxır.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "spin-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
for (const f of ["spin.js", "spin_data.js", "exhibit_sculpture_data.js"]) fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f));
fs.cpSync(path.join(DIR, "..", "shared"), path.join(tmp, "shared"), {recursive: true});
const load = file => import(pathToFileURL(path.join(tmp, "gallery", file)).href);
const bytes = key => { const b = fs.readFileSync(path.join(DIR, "models", `${key}.bin`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));

test("skan faylları: hər açarın faylı var, artıq fayl yoxdur, ölçü həddi, səth qapalıdır və üzlər çölə baxır", async () => {
    const {MODELS} = await load("spin_data.js"), {parseModel} = await load("spin.js");
    assert.deepEqual(fs.readdirSync(path.join(DIR, "models")).sort(), Object.keys(MODELS).map(k => `${k}.bin`).sort());
    for (const key of Object.keys(MODELS)) {
        const file = bytes(key), {position: p, index, size} = parseModel(file);
        assert.ok(file.byteLength <= 700 * 1024, key);
        assert.ok(index.length / 3 <= 60000 && index.length / 3 > 20000, key);
        assert.ok(Math.abs(size[1] - 1) < 1e-6 && Math.max(...size) < 3, `${key}: ${size}`);
        const edges = new Map(); let volume = 0;
        for (let i = 0; i < index.length; i += 3) {
            const t = [index[i], index[i + 1], index[i + 2]], [a, b, c] = t.map(v => p.subarray(v * 3, v * 3 + 3));
            volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
            for (let k = 0; k < 3; k++) { const [x, y] = [t[k], t[(k + 1) % 3]], id = Math.min(x, y) * 65536 + Math.max(x, y); edges.set(id, (edges.get(id) || 0) + 1); }
        }
        assert.ok(volume > 0, `${key}: üzlər içəri baxır`);
        assert.equal([...edges.values()].filter(n => n === 1).length, 0, `${key}: səthdə deşik var`);
    }
});

test("mənbə: zalda belə heykəl var, lisenziya açıqdır, ünvan modulun yanındadır", async () => {
    const {MODELS, modelOf} = await load("spin_data.js"), {SCULPTURES} = await load("exhibit_sculpture_data.js");
    const hall = new Set(SCULPTURES.map(row => row[0]));
    for (const key of Object.keys(MODELS)) {
        const m = modelOf({photo: `s_${key}`});
        assert.ok(hall.has(key), key);
        assert.ok(["ictimai mülkiyyət", "CC BY-SA 4.0"].includes(m.license) && m.licenseUrl.startsWith("https://creativecommons.org/"), key);
        assert.match(m.page, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+\.stl$/);
        assert.ok(m.src.endsWith(`/gallery/models/${key}.bin`) && ["marble", "bronze"].includes(m.tone) && m.author, key);
        assert.doesNotMatch(m.note, /—|[ыэё]/);
    }
    for (const work of [null, {}, {photo: "s_nizami"}, {photo: "s_constructor"}, {photo: "p_david"}, {photo: "david"}]) assert.equal(modelOf(work), null);
});

test("korlanmış fayl qəbul edilmir", async () => {
    const {parseModel} = await load("spin.js"), good = bytes("milo");
    assert.throws(() => parseModel(new ArrayBuffer(8)));
    assert.throws(() => parseModel(new TextEncoder().encode("<!doctype html><title>404</title>").buffer));
    assert.throws(() => parseModel(good.slice(0, good.byteLength - 6)));
    const bad = good.slice(0); new Uint8Array(bad).fill(255, bad.byteLength - 2);
    assert.throws(() => parseModel(bad), /indeks/);
});

test("normallar: kubun tinləri iti, hamar bükük isə hamar qalır", async () => {
    const {creaseMesh} = await load("spin.js");
    const fold = angle => creaseMesh(new Float32Array([0, 0, 0, 0, 1, 0, -1, 0, 0, Math.cos(angle), 0, -Math.sin(angle)]), new Uint16Array([0, 1, 2, 1, 0, 3])).normals;
    const sharp = fold(Math.PI / 2), soft = fold(0.3);
    assert.ok(Math.abs(sharp[0] * sharp[12] + sharp[1] * sharp[13] + sharp[2] * sharp[14]) < 1e-6, "90°: iki ayrı normal");
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(soft[k] - soft[12 + k]) < 1e-6, "0.3 rad: ortaq normal");
});

test("baxış: hədlər, böyüdəndə boy boyu gəzmə, ilkin vəziyyət", async () => {
    const {createOrbit, fitDistance} = await load("spin.js"), o = createOrbit(), s = o.state;
    o.lift(0.1); assert.ok(s.pitch > 0.08 && s.y === 0, "böyüdülməyib: kamera qalxır");
    o.lift(50); assert.equal(s.pitch, 1.1); o.lift(-50); assert.equal(s.pitch, -0.35);
    o.scale(100, 1); assert.equal(s.zoom, 6); assert.ok(s.y > 0.3 && s.y <= 0.5, "kursor yuxarıdadır, baxış başa gedir");
    o.lift(-99); assert.ok(s.y >= -0.5);
    o.scale(0.0001); assert.equal(s.zoom, 1); assert.ok(Math.abs(s.y) < 1e-9, "tam görünüşdə heykəl ortadadır");
    o.turn(100); assert.ok(Math.abs(s.yaw) < Math.PI * 2);
    o.reset(); assert.deepEqual({...s}, {yaw: 0, pitch: 0.08, zoom: 1, y: 0});
    assert.ok(fitDistance([1.6, 1, 0.7], 0.5) > fitDistance([1.6, 1, 0.7], 2), "dar ekranda enli heykəl üçün uzaqlaşır");
});

test("düymə: yalnız modeli olan heykəldə, ciddi zalda yoxdur", async () => {
    const {createSpin} = await load("spin.js");
    globalThis.document = {createElement: tag => ({tag, append(...c) { this.children = c; }, setAttribute() {}, addEventListener(name, fn) { this[name] = fn; }})};
    try {
        let hall = {};
        const spin = createSpin({hall: () => hall});
        const node = spin.button({photo: "s_david", title: "Davud"});
        assert.equal(node.children[0], "3D bax"); assert.equal(typeof node.click, "function");
        assert.equal(spin.button({photo: "s_nizami", title: "Nizami"}), null);
        hall = {solemn: true}; assert.equal(spin.button({photo: "s_david", title: "Davud"}), null);
        spin.hallChanged(); spin.destroy();
    } finally { delete globalThis.document; }
});

test("modul qaydaları: xarici ünvan və inline stil yoxdur, GPU yaddaşı boşaldılır", () => {
    const js = fs.readFileSync(path.join(DIR, "spin.js"), "utf8"), css = fs.readFileSync(path.join(DIR, "spin.css"), "utf8");
    assert.doesNotMatch(js, /https?:|innerHTML|\.style\b/);
    assert.match(js, /forceContextLoss\(\)/); assert.match(js, /new AbortController/);
    assert.doesNotMatch(css, /url\(|@import/);
    for (const line of css.split("\n").filter(l => /^\s*[.#a-z].*\{/.test(l))) assert.match(line, /\.gx-/, line);
});
