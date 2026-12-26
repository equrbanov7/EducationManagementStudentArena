// «Detalı tap» oyunu: tapşırıqların məlumatı, düzgün/səhv toxunuş qaydası, ipucu, ulduzlar və oyunun gedişi (siçan və klaviatura).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "find-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "gallery"));
fs.readdirSync(DIR).filter(f => f.endsWith(".js")).forEach(f => fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f)));
fs.cpSync(path.join(DIR, "../shared"), path.join(tmp, "shared"), {recursive: true});
const load = file => import(pathToFileURL(path.join(tmp, "gallery", file)).href);
const read = file => fs.readFileSync(path.join(DIR, file), "utf8");
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));
const seq = (...values) => { let i = 0; return () => values[i++ % values.length]; };

test("tapşırıqlar: say, əsərlər zaldadır, koordinat şəklin içindədir, mətn səliqəlidir", async () => {
    const {FINDS, findsOf} = await load("find_data.js"), {PAINTINGS} = await load("exhibit_painting_data.js"), {MUSEUM_PHOTOS} = await load("photos_museum.js");
    const keys = new Set(PAINTINGS.map(row => row[0])), list = findsOf("painting");
    assert.ok(list.length >= 24, `${list.length}`);
    assert.ok(new Set(list.map(t => t.work)).size >= 14);
    assert.equal(new Set(list.map(t => t.key)).size, list.length, "açar təkrarlanmır");
    assert.equal(FINDS.heroes, undefined, "ciddi zalda oyun yoxdur");
    assert.deepEqual(findsOf("yoxdur"), []);
    for (const t of list) {
        assert.ok(keys.has(t.work), `${t.key}: ${t.work}`);
        const [w, h] = MUSEUM_PHOTOS[`p_${t.work}`][3];
        assert.ok(t.x > 0 && t.x < 1 && t.y > 0 && t.y < 1, t.key);
        assert.ok(t.r >= 0.015 && t.r <= 0.15 && t.tall >= 0.5 && t.tall <= 4, t.key);
        assert.ok(Math.PI * t.r * t.r * t.tall * (w / h) < 0.09, `${t.key}: hədəf çox böyükdür`);
        assert.ok(t.ask.length >= 20 && t.ask.length <= 110, `${t.key}: ${t.ask.length}`);
        assert.ok(t.tell.length >= 80 && t.tell.length <= 260, `${t.key}: ${t.tell.length}`);
        assert.doesNotMatch(t.ask + t.tell, /—|[ыэё]|\btest\b|https?:/i, t.key);
    }
});

test("toxunuş: üstü, yaxını, uzağı; şəklin nisbəti, uzun fiqur və barmaq dözümü", async () => {
    const {judge, slackOf} = await load("find.js"), t = {x: 0.5, y: 0.5, r: 0.05, tall: 1};
    assert.equal(judge(t, 0.5, 0.5, 0.5), "hit");
    assert.equal(judge(t, 0.5, 0.59, 0.5), "hit", "enli şəkildə şaquli hissə daha azdır");
    assert.equal(judge(t, 0.5, 0.59, 1.5), "near");
    assert.equal(judge(t, 0.9, 0.5, 1), "miss");
    assert.equal(judge(t, 0.5, 0.59, 1), "near");
    assert.equal(judge({...t, tall: 2}, 0.5, 0.59, 1), "hit");
    assert.equal(judge({...t, tall: 2}, 0.59, 0.5, 1), "near", "eninə uzanmır");
    assert.equal(slackOf(t, 1000), 0);
    assert.ok(slackOf({r: 0.016}, 360) > 0.015 && slackOf({r: 0.001}, 100) === 0.02);
});

test("ulduz, ipucu və oyunun planı", async () => {
    const {starsOf, hintArea, planRound, ROUND} = await load("find.js"), {findsOf} = await load("find_data.js"), {MUSEUM_PHOTOS} = await load("photos_museum.js");
    assert.deepEqual([{}, {misses: 1}, {misses: 2}, {misses: 9}, {hints: 1}, {shown: true}].map(starsOf), [3, 2, 1, 1, 1, 0]);
    const list = findsOf("painting");
    for (const t of list) for (const turn of [0, 0.25, 0.5, 0.75]) {
        const ratio = MUSEUM_PHOTOS[`p_${t.work}`][3][1] / MUSEUM_PHOTOS[`p_${t.work}`][3][0], areas = [1, 2].map(step => hintArea(t, step, ratio, seq(turn, 1)));
        for (const a of areas) assert.ok(Math.hypot(a.x - t.x, (a.y - t.y) * ratio) + t.r * Math.max(1, t.tall) <= a.r + 1e-9, `${t.key}: hədəf dairədən çıxır`);
        assert.ok(areas[1].r < areas[0].r, `${t.key}: ikinci ipucu daralır`);
    }
    const plan = planRound(list, [], seq(0.3, 0.8, 0.1, 0.6));
    assert.equal(plan.length, ROUND); assert.equal(new Set(plan.map(t => t.work)).size, ROUND, "hər tapşırıq ayrı tablodadır");
    const left = list.slice(0, 2).map(t => t.key), again = planRound(list, list.slice(1).map(t => t.key), seq(0.9, 0.1));
    assert.ok(again.some(t => t.key === left[0]), "tapılmayan əvvəl gəlir");
    assert.equal(planRound(list.filter(t => ["athens", "jatte"].includes(t.work))).length, 6, "tablo azdırsa təkrarlanır");
});

test("saxlanan nəticə: pozuq dəyər atılır", async () => {
    const {cleanSaved} = await load("find.js"), empty = {best: {}, found: {}};
    for (const bad of [null, 5, "x", [], {best: [1], found: 3}, {best: {painting: 99}, found: {painting: ["yox"]}}, {best: {painting: "7"}, found: {zal: ["raphael"]}}]) assert.deepEqual(cleanSaved(bad), empty);
    assert.deepEqual(cleanSaved({best: {painting: 12}, found: {painting: ["raphael", "raphael", "yox"]}}), {best: {painting: 12}, found: {painting: ["raphael"]}});
});

async function stand(options = {}) {
    const dom = new JSDOM('<div class="gx-app"></div>', {pretendToBeVisual: true}), win = dom.window;
    global.window = win; global.document = win.document; global.ResizeObserver = undefined;
    win.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    win.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new win.Event("close")); };
    win.HTMLElement.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: 1000, height: 1000});
    const {createFind} = await load("find.js"), {PAINTINGS} = await load("exhibit_painting_data.js"), {museumWork} = await load("photos.js");
    const works = PAINTINGS.map(row => museumWork("p", row)).map(w => ({...w, id: `painting-${w.key}`, ratio: w.size[1] / w.size[0]}));
    const calls = {changed: 0, stop: 0, hide: 0, show: []}, state = {hall: {id: "painting"}, works, gone: new Set()};
    const host = {root: win.document.querySelector(".gx-app"), calm: true, saved: options.saved || {}, hall: () => state.hall, works: () => state.works, imageUrl: w => (state.gone.has(w.key) ? "" : w.src),
        changed: () => { calls.changed += 1; }, stopTour: () => { calls.stop += 1; }, hide: () => { calls.hide += 1; }, show: i => calls.show.push(i)};
    const find = createFind(host); host.root.append(find.button);
    const $ = s => win.document.querySelector(s), {findsOf} = await load("find_data.js");
    const task = () => findsOf("painting").find(t => t.ask === $(".gx-find h3").textContent), ratio = () => works.find(w => w.key === task().work).ratio;
    const tap = (px, py, dx = 0) => { const fire = (type, x) => { const e = new win.MouseEvent(type, {bubbles: true, clientX: x, clientY: py}); Object.defineProperty(e, "pointerId", {value: 1}); $(".gx-find-view").dispatchEvent(e); }; fire("pointerdown", px); if (dx) fire("pointermove", px + dx); fire("pointerup", px + dx); };
    /** Şəklin nöqtəsini böyüdülməmiş görünüşdə ekrana çevirir. */
    const at = (x, y) => { const q = ratio(), w = Math.min(1000, 1000 / q), h = w * q; return [(1000 - w) / 2 + x * w, (1000 - h) / 2 + y * h]; };
    const loaded = () => $(".gx-find-pic img").onload();
    const key = (name, extra = {}) => $(".gx-find-view").dispatchEvent(new win.KeyboardEvent("keydown", {key: name, bubbles: true, cancelable: true, ...extra}));
    const btn = text => [...win.document.querySelectorAll(".gx-find button")].find(b => !b.hidden && b.textContent === text);
    return {win, $, find, host, state, calls, task, tap, at, loaded, key, btn};
}

test("oyun: 6 tapşırıq ilk cəhddən tapılır, 18 ulduz yazılır, əsərə keçid işləyir", async () => {
    const s = await stand();
    assert.equal(s.find.button.hidden, false); s.find.button.click();
    assert.deepEqual([s.calls.stop, s.calls.hide], [1, 1]);
    for (let i = 0; i < 6; i++) {
        assert.equal(s.$(".gx-find-top strong").textContent, `Tapşırıq ${i + 1} / 6`);
        const t = s.task(), spot = s.at(t.x, t.y);
        s.tap(...spot); assert.equal(s.$(".is-found"), null, "şəkil gəlməmiş toxunuş sayılmır");
        s.loaded(); s.tap(...spot, 60); assert.equal(s.$(".is-found, .is-miss"), null, "sürüşdürmə cəhd deyil");
        s.key("0"); s.tap(...s.at(t.x, t.y)); assert.ok(s.$(".is-found"), t.key);
        assert.match(s.$(".is-found").textContent, /Tapıldı/, "rəngdən başqa yazı da var");
        assert.ok(s.$(".gx-find-extra").textContent.includes(t.tell)); assert.match(s.$(".gx-find-extra").textContent, /3 ulduzdan 3/);
        s.btn(i < 5 ? "Növbəti tapşırıq" : "Nəticəyə bax").click();
    }
    assert.equal(s.$(".gx-find h3").textContent, "18 ulduzdan 18"); assert.equal(s.find.save().best.painting, 18); assert.equal(s.find.save().found.painting.length, 6);
    assert.equal(s.calls.changed, 7);
    s.btn("Əsərə get").click();
    assert.equal(s.$("dialog"), null); assert.equal(s.calls.show.length, 1);
    s.find.button.click(); assert.ok(s.$("dialog"), "yenidən açılır"); s.find.destroy(); assert.equal(s.$("dialog"), null);
});

test("səhv cəhdlər: yumşaq cavab, 2 səhvdən sonra ipucu daralır, axırda yeri göstərilir", async () => {
    const s = await stand({saved: {find: {best: {painting: 10}, found: {}}}});
    s.find.button.click(); s.loaded();
    const t = s.task(), wrong = s.at(t.x > 0.5 ? 0.02 : 0.98, t.y > 0.5 ? 0.02 : 0.98);
    s.tap(...wrong); assert.match(s.$(".gx-find-say").textContent, /Burada deyil/); assert.equal(s.btn("İpucu"), undefined);
    s.tap(...wrong); s.btn("İpucu").click(); assert.equal(s.win.document.querySelectorAll(".is-area").length, 1);
    s.btn("Daha dar göstər").click(); assert.equal(s.win.document.querySelectorAll(".is-area").length, 1);
    s.btn("Yerini göstər").click();
    assert.match(s.$(".is-found").textContent, /Buradadır/); assert.match(s.$(".gx-find-extra").textContent, /3 ulduzdan 0/);
    assert.deepEqual(s.find.save(), {best: {painting: 10}, found: {}}, "göstərilən detal tapılmış sayılmır");
    s.find.destroy();
});

test("klaviatura: oxlar nişanı aparır, Enter seçir; zalın düymələri işə düşmür", async () => {
    const s = await stand(); let leaked = 0;
    s.host.root.addEventListener("keydown", () => { leaked += 1; });
    s.find.button.click(); s.loaded();
    const t = s.task(), work = s.state.works.find(w => w.key === t.work), w = Math.min(1000, 1000 / work.ratio), h = w * work.ratio;
    s.key("Enter"); assert.equal(s.$(".gx-find-aim").hidden, false, "birinci Enter nişanı göstərir"); assert.equal(s.$(".is-miss"), null);
    const go = (d, size, minus, plus) => { for (let i = 0; i < Math.round(Math.abs(d) * size / 16); i++) s.key(d < 0 ? minus : plus); };
    go(t.x - 0.5, w, "ArrowLeft", "ArrowRight"); go(t.y - 0.5, h, "ArrowUp", "ArrowDown"); s.key("+");
    s.key("Enter"); assert.ok(s.$(".is-found"), t.key); assert.equal(leaked, 0);
    s.find.destroy();
});

test("düymə: ciddi zalda, tapşırıqsız zalda və şəkli dəyişən əsərlərdə görünmür", async () => {
    const s = await stand();
    s.find.button.click(); s.state.hall = {id: "painting", solemn: true}; s.find.hallChanged(); assert.equal(s.find.button.hidden, true); assert.equal(s.$("dialog"), null, "zal dəyişəndə oyun bağlanır");
    s.state.hall = {id: "demo"}; s.find.hallChanged(); assert.equal(s.find.button.hidden, true);
    s.state.hall = {id: "painting"}; s.state.gone = new Set(["athens"]); s.find.hallChanged(); assert.equal(s.find.button.hidden, false);
    s.state.gone = new Set(s.state.works.map(w => w.key)); s.find.hallChanged(); assert.equal(s.find.button.hidden, true);
});

test("fayllar: 600 sətirdən qısa, inline HTML yoxdur, siniflər gx- ilədir", () => {
    for (const f of ["find.js", "find_data.js"]) { const text = read(f); assert.ok(text.split("\n").length <= 600); assert.doesNotMatch(text, /innerHTML|<select|style:/); }
    const css = read("find.css").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, name] of css.matchAll(/\.([a-z][\w-]*)/g)) assert.match(name, /^(gx-|is-)/, name);
});
