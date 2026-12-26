// Virtual sərgi zalı: zal formaları (layout.js), gəzinti hərəkəti (motion.js), hazır sərgilər və mətn qaydaları — brauzersiz.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const FILES = fs.readdirSync(DIR).filter(f => f.endsWith(".js"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gallery-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
FILES.forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
for (const dir of ["shared", "materials"]) fs.cpSync(path.join(DIR, "..", dir), path.join(tmp, dir), {recursive: true});
const load = file => import(pathToFileURL(path.join(tmp, "gallery", file)).href);
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));

const FORM_IDS = ["wave", "vault", "hex", "rotunda", "museum"];
const works = n => Array.from({length: n}, (_, i) => ({width_cm: [90, 30, 400, 160][i % 4], ratio: [0.7, 1.4, 1, 2.6][i % 4]}));

test("yol: uzunluq düzgündür, yan nöqtə orta xəttdən düz lat qədər aralıdır, zal öz üstünə qayıtmır", async () => {
    const {createPath} = await load("layout.js");
    for (const form of FORM_IDS) {
        const p = createPath(160, form);
        let sum = 0, prev = p.at(0);
        for (let s = 0.5; s <= 160; s += 0.5) { const q = p.at(s); sum += Math.hypot(q.x - prev.x, q.z - prev.z); assert.ok(q.z < prev.z, form); prev = q; }
        assert.ok(Math.abs(sum - 160) < 0.2, form);
        for (const s of [3, 21.7, 58]) {
            const c = p.at(s), side = p.point(s, 2);
            assert.ok(Math.abs(Math.hypot(side.x - c.x, side.z - c.z) - 2) < 1e-9);
            assert.ok(Math.abs(p.nearest(c.x, c.z) - s) <= 0.25);
        }
    }
});

test("əsərlər üst-üstə düşmür, hamısı divardadır, tağ əsərin və etiketin üstünə çıxmır", async () => {
    const {arrange, formOf} = await load("layout.js");
    for (const form of FORM_IDS) for (const n of [0, 1, 2, 7, 13, 80]) {
        const {spots, ribs, length, intro} = arrange(works(n), form);
        assert.deepEqual(spots.map(s => s.index), [...Array(n).keys()]);
        for (const side of [-1, 1]) {
            const row = spots.filter(s => s.side === side);
            row.slice(1).forEach((s, i) => assert.ok(s.s - s.w / 2 - (row[i].s + row[i].w / 2) > 1, form));
            row.forEach(s => {
                assert.ok(s.s + s.w / 2 < length - 3 && s.y - s.h / 2 > 0.4 && s.y + s.h / 2 < formOf(form).wall - 0.2, form);
                if (side < 0) assert.ok(s.s - s.w / 2 > intro + 1.2, form + ": giriş lövhəsi");
                for (const r of ribs) assert.ok(r < s.s - s.w / 2 - 0.25 || r > s.s + s.w / 2 + 0.7, `${form}: tağ ${r}`);
            });
        }
        assert.ok(length >= 22);
    }
});

test("döngə və dairəvi salon: zal düz getmir, öz üstünə düşmür, salonun divarı həqiqi çevrədir", async () => {
    const {arrange, createPath, formOf, stand} = await load("layout.js");
    for (const form of [...FORM_IDS, "memorial"]) for (const n of [6, 13, 28, 41, 80]) {
        const {spots, features, length, niches} = arrange(works(n), form), path = createPath(length, form, features), {half, wall, top} = formOf(form), where = `${form} ${n}`;
        assert.ok(features.length >= (n > 20 ? 2 : 1), where);
        features.slice(1).forEach((f, i) => assert.ok(f.from > features[i].to + 3, where));
        const turns = features.filter(f => f.kind === "turn"); turns.slice(1).forEach((f, i) => assert.ok(f.angle * turns[i].angle < 0, where));
        for (const f of turns) { assert.ok((f.to - f.from) / Math.abs(f.angle) > half + 2, "daxili divar bükülmür"); assert.ok(niches.some(x => x.turn && x.s > f.from && x.s < f.to && x.side === -Math.sign(f.angle))); assert.ok(!spots.some(p => p.s > f.from && p.s < f.to), "döngədə əsər yoxdur"); }
        const cuts = path.samples(0.6); assert.ok(cuts[0] === 0 && cuts.at(-1) === length && cuts.every((s, i) => !i || s > cuts[i - 1]), where);
        for (let a = 0; a < length; a += 1) for (let b = a + 24; b < length; b += 1) { const p = path.at(a), q = path.at(b); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > half * (path.spread(a) + path.spread(b)) + 1, `${where}: ${a}/${b}`); }
        for (const f of features.filter(f => f.kind === "round")) {
            const c = path.at(f.c), here = spots.filter(p => p.round?.c === f.c); assert.ok(here.length >= 4 && here.length <= 6, where);
            assert.ok(Math.abs(path.spread(f.from + 0.02) - 1) < 0.05 && path.spread(f.c) > 1.8 && path.high(f.c, wall) === wall && (top === wall || path.high(f.c, top) > top + 1));
            for (const p of here) {
                const w = path.onWall(p.s, p.side), at = stand(p, 52, 1.2, half), eye = path.point(at.s, at.lat);
                assert.ok(Math.abs(Math.hypot(w.x - c.x, w.z - c.z) - f.r) < 1e-6, where);
                assert.ok(Math.abs(w.x + Math.sin(w.ry) * f.r - c.x) < 1e-6 && Math.abs(w.z + Math.cos(w.ry) * f.r - c.z) < 1e-6, "lövhənin üzü mərkəzə baxır");
                assert.ok(Math.abs(Math.hypot(w.x - eye.x, w.z - eye.z) - at.distance) < 1e-6 && Math.abs(eye.x + Math.sin(c.a + at.yaw) * at.distance - w.x) < 1e-6, "baxan lövhənin düz qarşısındadır");
            }
            for (const side of [-1, 1]) { const row = here.filter(p => p.side === side); row.slice(1).forEach((p, i) => assert.ok((p.round.t - row[i].round.t) * f.r - (p.w + row[i].w) / 2 > 1.2, where)); }
        }
    }
});

test("ölçü: nisbət dəyişmir, pozuq dəyər zalı sındırmır", async () => {
    const {wallSize} = await load("layout.js");
    for (const [w, r] of [[10, 1], [400, 5], [120, 0.66], ["x", null], [undefined, NaN]]) {
        const s = wallSize(w, r);
        assert.ok(Number.isFinite(s.w) && s.w > 0.15 && s.w <= 3.4 && s.h <= 2.31);
        if (Number(r)) assert.ok(Math.abs(s.h / s.w - r) < 1e-9);
    }
});

test("əsərin qarşısında: baxış divara dikdir və əks divardan keçmir", async () => {
    const {arrange, formOf, stand, step} = await load("layout.js");
    for (const form of FORM_IDS) for (const spot of arrange(works(8), form).spots) {
        const half = formOf(form).half, at = stand(spot, 52, 1.2, half);
        assert.equal(Math.sign(at.yaw), spot.side);
        assert.ok(Math.abs(at.lat) < half && at.distance >= 1.3);
    }
    assert.deepEqual([step(0, -1, 5), step(4, 1, 5), step(0, 1, 0)], [4, 0, -1]);
});

const walk = async (options = {}) => {
    const {createPath} = await load("layout.js"), {createWalker} = await load("motion.js");
    return createWalker(createPath(80, "hex"), {min: 1, max: 75, ...options});
};
const run = (w, seconds, fps = 60) => { const out = []; for (let i = 0; i < seconds * fps; i++) { w.update(1 / fps); out.push({s: w.now.s, v: w.speed, ...w.view()}); } return out; };

test("gəzinti: addım yumşaq başlayır, sabit gedir, yumşaq dayanır; kadr tezliyi nəticəni dəyişmir", async () => {
    const w = await walk();
    w.held.move = 1;
    const go = run(w, 2);
    assert.ok(go[2].v < 0.4, "ani sıçrayış yoxdur");
    assert.ok(Math.abs(go.at(-1).v - 2.5) < 0.05, "gəzinti sürəti ≈ 2,5 m/s");
    go.slice(1).forEach((f, i) => assert.ok(f.s >= go[i].s && Math.abs(f.v - go[i].v) < 0.35, "sürət hamar dəyişir"));
    w.held.move = 0;
    const stop = run(w, 2);
    stop.slice(1).forEach((f, i) => assert.ok(f.s >= stop[i].s - 1e-9, "dayananda geri tullanmır"));
    assert.ok(stop[0].v > 1.5 && w.speed === 0 && w.update(1 / 60) === false, "sonda tam dayanır, boş kadr çəkilmir");
    const slow = await walk(); slow.held.move = 1; run(slow, 2, 24);
    assert.ok(Math.abs(slow.now.s - go.at(-1).s) < 0.25);
});

test("uzaqdakı əsərə gedəndə əvvəl yola, çatanda divara baxılır; hədəf ötülmür", async () => {
    const w = await walk();
    w.visit({s: 40, lat: 1, yaw: Math.PI / 2, y: 1.7});
    const trip = run(w, 9), half = trip.findIndex(f => f.s > 20);
    assert.ok(half > 0 && Math.abs(w.now.s - 40) < 0.02 && Math.max(...trip.map(f => f.s)) < 40.05);
    const away = await walk(); away.visit({s: 40, lat: 1, yaw: Math.PI / 2, y: 1.7}); run(away, (half + 1) / 60);
    assert.ok(Math.abs(away.now.yaw) < 0.2, "yolda yana baxmır");
    assert.ok(Math.abs(w.now.yaw - Math.PI / 2) < 0.01 && Math.abs(w.now.lat - 1) < 0.01);
    trip.slice(1).forEach((f, i) => assert.ok(Math.abs(f.yaw - trip[i].yaw) < 0.09, "baxış kəskin dönmür"));
});

test("hərəkəti azalt rejimi: yırğalanma və sürüşmə yoxdur, zalın ucundan kənara çıxmaq olmur", async () => {
    const w = await walk({calm: true});
    w.walk(500); w.update(1 / 60);
    assert.equal(w.now.s, 75);
    assert.equal(w.view().roll, 0);
    const x = await walk(); x.walk(-500); run(x, 1); assert.equal(x.now.s, 1);
});

test("hazır sərgilər: id-lər fərqlidir, hər lövhənin adı, izahı, ölçüsü və çəkilişi var", async () => {
    const {BUILTIN} = await load("demo.js"), {THEMES} = await load("themes.js");
    for (const id of ["demo", "history", "heroes", "sculpture", "painting", "it", "ai"]) assert.ok(BUILTIN[id], id);
    for (const [id, {hall}] of Object.entries(BUILTIN)) assert.equal(hall.id, id);
    const all = Object.values(BUILTIN).flatMap(b => b.works);
    assert.equal(new Set(all.map(w => w.id)).size, all.length);
    for (const {hall, works: list} of Object.values(BUILTIN)) {
        assert.ok(THEMES[hall.theme] && hall.description.length > 60 && list.length >= 10 && hall.works === list.length);
        for (const w of list) assert.ok(w.title && w.author && w.description.length > 40 && w.ratio > 0.3 && typeof w.draw === "function", w.title);
    }
    assert.notEqual(BUILTIN.history.hall.theme, BUILTIN.it.hall.theme);
});

test("gizli buta: yol zala və günə bağlıdır, ipucu adı açıqlamır, az əsərli zalda oyun yoxdur", async () => {
    const {planHunt, clueOf, areaOf, clock, STEPS} = await load("hunt.js"), {BUILTIN} = await load("demo.js");
    for (const {hall, works: list} of Object.values(BUILTIN)) {
        const plan = planHunt(list, hall.id + "|2026-12-25");
        assert.equal(plan.length, STEPS, hall.id);
        assert.deepEqual(plan, planHunt(list, hall.id + "|2026-12-25"), "eyni gün eyni yol");
        assert.notDeepEqual(plan.map(p => p.index), planHunt(list, hall.id + "|2026-12-26").map(p => p.index));
        assert.equal(new Set(plan.map(p => p.index)).size, STEPS);
        for (const work of list) {
            const clue = clueOf(work);
            assert.ok(clue.length <= 230, work.title);
            for (const w of work.title.match(/\p{L}{4,}/gu) || []) assert.ok(!clue.toLocaleLowerCase("az").includes(w.toLocaleLowerCase("az")), `${work.title}: ${clue}`);
        }
        assert.ok(plan.every(p => p.clue && p.spot >= 0 && p.spot < 4));
    }
    const plain = Array.from({length: 6}, (_, i) => ({title: "Bağ " + i, author: "Aysel", description: "Səhər işığında köhnə bağın divarı və nar ağacı görünür."}));
    assert.equal(planHunt(plain.slice(0, 3), "a").length, 0);
    assert.equal(planHunt(plain.map(w => ({...w, description: ""})), "a").length, 0);
    assert.equal(planHunt(plain.map((w, i) => ({...w, status: i ? "pending" : "approved"})), "a").length, 0, "yoxlanılmamış əsər ipucu olmur");
    assert.deepEqual([areaOf(0, 12).third, areaOf(6, 12).third, areaOf(11, 12).third], ["əvvəlində", "ortasında", "sonunda"]);
    assert.equal(clock(125000), "2:05");
});

test("qayda: istifadəçi mətni HTML kimi yazılmır, native select və xarici ünvan yoxdur", () => {
    for (const file of FILES) {
        const code = fs.readFileSync(path.join(DIR, file), "utf8");
        // Mənbə və lisenziya keçidləri (Commons, Creative Commons, Vikipediya, universitet) istisnadır: onlar yalnız keçiddir, şəkil öz serverimizdən gəlir.
        const own = code.replace(/https:\/\/(commons\.wikimedia|creativecommons|\$\{lang \|\| "az"\}\.wikipedia)\.org\/|https:\/\/(wcu\.edu\.az|freesound\.org|clevelandart\.org|www\.metmuseum\.org)\//g, "").replaceAll("http://www.w3.org/2000/svg", "");   // SVG ad fəzası ünvan deyil, sorğu getmir
        assert.doesNotMatch(own, /innerHTML|insertAdjacentHTML|\beval\(|https?:\/\/|"select"/, file);
        assert.ok(code.split("\n").length <= 600, file);
    }
});

test("portretlər: hər açarın faylı, mənbəyi və lisenziyası var; artıq fayl yoxdur", async () => {
    const {creditOf, photoKeys} = await load("photos.js"), {BUILTIN} = await load("demo.js");
    const used = [...BUILTIN.history.works, ...BUILTIN.heroes.works, ...BUILTIN.it.works].map(w => w.photo);
    assert.ok(BUILTIN.history.works.every(w => photoKeys.includes(w.photo)));
    assert.ok(used.every(Boolean) && photoKeys.every(k => used.includes(k)) && new Set(used).size === used.length);
    assert.deepEqual(fs.readdirSync(path.join(DIR, "portraits")).sort(), photoKeys.map(k => `${k}.webp`).sort());
    for (const key of photoKeys) {
        const c = creditOf(key);
        // Universitetin şəhidləri: şəkil universitetin öz plakatındandır, keçid universitetin səhifəsinədir.
        if (key.startsWith("wcu")) { assert.ok(c.text && c.license && c.url.startsWith("https://wcu.edu.az/") && c.label, key); continue; }
        assert.ok(c.text && c.license && c.url.startsWith("https://commons.wikimedia.org/wiki/File:"), key);
        if (c.license.startsWith("CC")) assert.ok(c.licenseUrl, key);
    }
    assert.equal(creditOf(undefined), null);
});

test("hazır zallar: sabit id, Vikipediya mənbəyi; xatirə zalında oyun yoxdur və adlar lövhəsi tamdır", async () => {
    const {BUILTIN} = await load("demo.js"), {wikiUrl} = await load("photos.js");
    for (const id of ["history", "heroes", "it", "ai"]) for (const w of BUILTIN[id].works) {
        assert.match(`exhibit:${w.id}`, /^exhibit:(history|it|heroes|ai)-[a-z0-9-]{1,40}$/);
        assert.match(wikiUrl(w.wiki), /^https:\/\/(az|en)\.wikipedia\.org\/wiki\/\S+$/, w.title);
    }
    assert.deepEqual(BUILTIN.history.works.slice(0, 3).map(w => w.id), ["history-heydar", "history-ilham", "history-tomris"], "girişdə həmişə bu iki lövhə");
    assert.ok(BUILTIN.history.works.length >= 34, "15 əvvəlki + yeni simalar");
    assert.ok(BUILTIN.history.works.some(w => w.id === "history-resulzade"), "Məhəmməd Əmin Rəsulzadə zaldadır");
    assert.deepEqual(BUILTIN.heroes.works.slice(0, 5).map(w => w.id), ["wcuroyad", "wcualirza", "wcupervin", "wcuilkin", "wcucelal"].map(k => `heroes-${k}`), "universitetin şəhidləri ən öndədir");
    const order = fs.readFileSync(path.join(DIR, "exhibit_history.js"), "utf8").match(/const ORDER = \[([^\]]+)\]/)[1];
    for (const w of BUILTIN.history.works.slice(2)) assert.ok(order.includes(`"${w.photo}"`), `${w.photo}: tarix sırasında yeri yoxdur`);
    assert.equal(BUILTIN.heroes.hall.solemn, true);
    assert.equal(wikiUrl("en:ARPANET"), "https://en.wikipedia.org/wiki/ARPANET");
    const rows = fs.readFileSync(path.join(DIR, "exhibit_heroes.js"), "utf8").match(/\["[^"]+", "\d\d\.\d\d\.\d{4} – \d\d\.\d\d\.2020"\]/g);
    assert.equal(rows.length, 34); assert.equal(new Set(rows).size, 34);
});

test("materiallar: lövhəyə yalnız təsdiqlənmiş əsas şəkil qoyulur, zal şəkli ayrıca asılır", async () => {
    const {mainImages, wallImages} = await load("extras.js");
    const row = (id, place, more) => ({id, place, kind: "image", status: "approved", is_main: true, ratio: 1.4, title: id, body: "", source: "", ...more});
    const works = [{id: "heroes-elif", photo: "elif"}, {id: "heroes-riad", photo: "riad"}];
    const rows = [row("a", "exhibit:heroes-elif", {status: "pending"}), row("b", "exhibit:heroes-elif"), row("c", "exhibit:heroes-riad", {is_main: false}), row("d", "hall:heroes", {is_main: false}), row("e", "hall:heroes", {status: "pending", is_main: false}), row("f", "hall:heroes", {kind: "file"})];
    assert.deepEqual(mainImages(works, rows).map(m => [m.key, m.row.id]), [["elif", "b"]]);
    const wall = wallImages({id: "heroes"}, rows, (id, thumb) => `/f/${id}${thumb ? "?t" : ""}`);
    assert.deepEqual(wall.map(w => [w.id, w.src, w.thumb]), [["m-d", "/f/d", "/f/d?t"]]);
});

test("lövhə səhifədən: düzəliş yalnız təsdiqdən sonra görünür, ən son olanı götürülür; ilkin lövhə dəyişmir", async () => {
    const {withEdits, editOf} = await load("plaques.js"), {BUILTIN} = await load("demo.js");
    const row = (id, more) => ({id, place: "exhibit:history-nizami", kind: "text", status: "approved", is_main: true, title: id, years: "1141", role: "Şair", body: "Mətn", source: "Kitab", version: 1, ...more});
    const {works} = BUILTIN.history, at = works.findIndex(w => w.id === "history-nizami"), before = works[at].title;
    const rows = [row("a"), row("b", {years: ""}), row("c", {status: "pending"}), row("d", {is_main: false}), row("e", {kind: "image"})];
    const out = withEdits(works, rows);
    assert.deepEqual([out[at].title, out[at].years, out[at].description, out[at].source, out[at].wiki], ["b", "", "Mətn", "Kitab", works[at].wiki]);
    assert.equal(editOf(works[at], rows, "image").id, "e");
    assert.equal(works[at].title, before); assert.equal(out.length, works.length);
    assert.ok(out.every((w, i) => i === at || w === works[i]), "qalan lövhələr eynidir");
    assert.ok(out[at].edited && out[at].draw !== works[at].draw, "köhnə kətan göstərilmir");
    for (const id of ["history", "heroes", "it", "ai"]) for (const w of BUILTIN[id].works) { assert.ok(w.photo, w.id); assert.equal(typeof w.remake(w.title, w.years || ""), "function", w.id); }
});

test("lövhə səhifədən: yeni lövhə seçilən yerdə və zalın ölçüsündə asılır; girişdəki iki lövhə yerində qalır", async () => {
    const {newPlaques, hang, spots} = await load("plaques.js"), {BUILTIN} = await load("demo.js"), {wallImages} = await load("extras.js");
    const row = (id, after, more) => ({id, after, place: "hall:history", kind: "text", status: "approved", is_main: true, title: id, years: "", role: "", body: "Mətn", source: "", version: 1, ...more});
    const {hall, works} = BUILTIN.history;
    const rows = [row("son", ""), row("lider", "history-heydar"), row("x", "history-nizami", {kind: "image"}), row("y", "history-nizami"), row("itib", "history-yoxdur"), row("gözləyir", "", {status: "pending"}), row("başqa", "", {place: "hall:it"})];
    const fresh = newPlaques(hall, rows), ids = hang(hall, works, fresh).map(w => w.id), n = ids.indexOf("history-nizami");
    assert.deepEqual(ids.slice(0, 3), ["history-heydar", "history-ilham", "m-lider"]);
    assert.deepEqual(ids.slice(n + 1, n + 3), ["m-x", "m-y"]); assert.deepEqual(ids.slice(-2), ["m-son", "m-itib"]);
    assert.equal(ids.length, works.length + 5);
    assert.ok(fresh.every(w => w.ratio === works[0].ratio && w.width_cm === 135 && typeof w.draw === "function"));
    assert.deepEqual(wallImages(hall, rows, String), [], "lövhə iki dəfə asılmır");
    assert.deepEqual(spots(hall, works).slice(0, 2).map(s => s.id), ["end", "history-ilham"]);
    assert.deepEqual(newPlaques(BUILTIN.demo.hall, [row("z", "", {place: "hall:demo"})]), []);
});

test("materiallar: fayl növü və ad fayldan düzgün götürülür", async () => {
    const {kindOf, nameOf, sizeText} = await import(pathToFileURL(path.join(tmp, "materials/api.js")).href);
    assert.deepEqual(["a.JPG", "b.pdf", "c.Docx", "d.exe", "e.svg"].map(kindOf), ["image", "file", "file", "", ""]);
    assert.deepEqual(["IMG_2041.jpg", "WhatsApp Image 2026-12-25 at 10.31.jpeg", "Ada.png", "nizami_gencevi.pdf"].map(nameOf), ["", "", "Ada", "nizami gencevi"]);
    assert.equal(sizeText(1572864), "1,5 MB");
    for (const file of fs.readdirSync(path.join(DIR, "../materials"))) assert.doesNotMatch(fs.readFileSync(path.join(DIR, "../materials", file), "utf8"), /innerHTML|insertAdjacentHTML|\beval\(|"select"/, file);
});

test("bəzək yerləri: əsərə, etiketə, tağa və giriş lövhəsinə dəymir, istənilən sayda işləyir", async () => {
    const {arrange, createPath, formOf, profile} = await load("layout.js");
    for (const form of ["wave", "vault", "hex", "memorial"]) for (const n of [0, 1, 3, 12, 15, 24, 25, 80]) {
        const plan = arrange(works(n), form), {spots, ribs, niches, length, intro} = plan;
        assert.deepEqual(plan, arrange(works(n), form), "eyni əsərlər — eyni zal");
        for (const x of niches) {
            const lo = x.s - x.w / 2, hi = x.s + x.w / 2, where = `${form} ${n}: ${x.s}`;
            assert.ok(lo > 0 && hi < length - 3, where);
            for (const p of spots.filter(p => p.side === x.side)) {
                const left = p.s - p.w / 2 - (p.side > 0 ? 0.65 : 0.05), right = p.s + p.w / 2 + (p.side < 0 ? 0.65 : 0.05);   // etiket baxana görə sağda
                assert.ok(hi < left + 0.01 || lo > right - 0.01, where);
            }
            if (x.side < 0) assert.ok(lo > intro + 1.2, `${where}: giriş lövhəsi`);
            for (const r of ribs) assert.ok(r < lo - 0.2 || r > hi + 0.2, `${where}: tağ`);
        }
    }
    for (const form of ["vault", "hex"]) for (const n of [13, 20, 28, 42]) { const p = arrange(works(n), form); assert.ok(p.niches.length + p.features.filter(f => f.kind === "round").length >= (n > 13 ? 3 : 1), `${form} ${n}: bəzəksiz qalmır`); }
    const {half, wall, top} = formOf("memorial"), line = profile("memorial");
    assert.deepEqual([line[0], line.at(-1)], [[half, 0], [0, top]]);
    assert.ok(top > wall && createPath(60, "memorial").at(60).a === 0);
    for (const s of arrange(works(20), "memorial").spots) assert.ok(s.y + s.h / 2 < wall - 0.2);
});

test("zalın görünüşləri: hər mövzunun forması var, xatirə zalı tünddür; bəzək hər dəfə eyni qurulur", async () => {
    const {THEMES} = await load("themes.js"), {FORMS} = await load("layout.js"), {HERITAGE, TECH} = await load("decor_objects.js");
    for (const t of Object.values(THEMES)) assert.ok(t.name && (!t.form || FORMS[t.form]), t.name);
    assert.deepEqual([THEMES.memorial.name, THEMES.memorial.dark], ["Xatirə", true]);
    assert.ok(Object.keys(THEMES.heritage).every(k => k in THEMES.memorial));
    for (const list of [HERITAGE, TECH]) { assert.equal(new Set(list.map(i => i.name)).size, 5); assert.ok(list.every(i => typeof i.draw === "function")); }
    for (const file of ["decor.js", "decor_art.js", "decor_objects.js", "layout.js", "themes.js"]) assert.doesNotMatch(fs.readFileSync(path.join(DIR, file), "utf8"), /Math\.random|Date\.now|new Date/, file);
});

test("telefon: girişdəki ilk iki lövhə zal açılanda kadrdadır; geniş ekranda düzülüş dəyişmir", async () => {
    const {arrange, leadFor, formOf} = await load("layout.js"), {BUILTIN} = await load("demo.js");
    const {half} = formOf("vault"), works = BUILTIN.history.works;
    assert.equal(leadFor(1.6, 66, half), 0);
    for (const aspect of [0.5, 0.62, 0.8]) {
        const {spots, length} = arrange(works, "vault", leadFor(aspect, 66, half)), reach = Math.tan((33 * Math.PI) / 180) * aspect;
        for (const spot of spots.slice(0, 2)) assert.ok((spot.s - spot.w / 2 - 0.9) * reach > half, `${works[spot.index].title}, ${aspect}`);
        assert.ok(length < 60 + works.length * 2, "zal əsərlərin sayına görə uzanır, boş yerə yox");
    }
});
