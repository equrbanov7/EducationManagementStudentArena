"use strict";
// «Sərbəst otaq» (gallery/free_wall.js): qaydalar, sıçrayış, yazının ön baxışı, siyahı, şikayət, moderator, yenilənmə.
const {test, before, after, beforeEach, afterEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, F, A, dom, live = [];
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wall-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["shared", "gallery"]) fs.cpSync(path.join(ROOT, dir), path.join(tmp, dir), {recursive: true, filter: f => !path.extname(f) || f.endsWith(".js")});
    F = await import(pathToFileURL(path.join(tmp, "gallery/free_wall.js")).href);
    A = await import(pathToFileURL(path.join(tmp, "gallery/free_wall_art.js")).href);
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
beforeEach(() => {
    dom = new JSDOM("<!doctype html><body></body>", {pretendToBeVisual: true});
    Object.assign(globalThis, {window: dom.window, document: dom.window.document, Node: dom.window.Node});
    globalThis.requestAnimationFrame = dom.window.requestAnimationFrame; globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame;
    dom.window.HTMLCanvasElement.prototype.getContext = () => null;
    const D = dom.window.HTMLDialogElement.prototype;
    D.showModal = function () { this.open = true; };
    D.close = function () { this.open = false; this.dispatchEvent(new dom.window.Event("close")); };
});
afterEach(() => { live.forEach(w => w.destroy()); live = []; });

const URL_ = "/labs/exhibitions/wall/", tick = () => new Promise(r => setTimeout(r, 5));
const TEXT = {id: "t1", kind: "text", color: "red", size: "small", look: "marker", x: 0.5, y: 0.5, text: "Salam", mine: false};
function setup({state = {}, rules = true, readOnly = false, hall = {id: "h1"}, fail = null} = {}) {
    const log = [], root = document.createElement("div"), box = {hall, state: {version: "1", closed: false, moderator: false, can_write: true, week: "2026-12-21", weeks: ["2026-12-21"], marks: [TEXT], ...state}, fail};
    document.body.append(root);
    const host = {root, calm: true, saved: {wall: {rules}}, readOnly, hall: () => box.hall, changed: () => log.push("changed"), async api(url, {method = "GET", data} = {}) {
        log.push(`${method} ${url}${data ? ` ${JSON.stringify(data)}` : ""}`);
        if (method === "POST" && box.fail) throw box.fail;
        if (url.includes("journal/")) return {rows: [{id: "j1", at: "2026-12-27T10:00:00Z", author: "Nərmin", kind: "text", color: "red", text: "Pis söz", state: "rejected", reason: "care", reports: 0}, {id: "j2", at: "2026-12-27T09:00:00Z", author: "Rauf", kind: "text", color: "red", text: "Yazı", state: "reported", reason: "", reports: 3}], more: false, care: 1, closed: false};
        if (method === "POST") return url === URL_ ? {mark: {...data, id: "new", mine: true}} : {closed: true};
        return box.state;
    }};
    const wall = F.createFreeWall(host); live.push(wall); root.append(wall.button);
    return {wall, log, root, box, posts: () => log.filter(l => l.startsWith("POST"))};
}
const by = (root, text) => [...root.querySelectorAll("button")].filter(b => b.textContent === text).pop();
const press = (node, key) => node.dispatchEvent(new window.KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}));

test("ilk girişdə qaydalar: təsdiqləməyən otağa düşmür, təsdiq yadda qalır", async () => {
    const {wall, root, log} = setup({rules: false});
    wall.open();
    assert.match(root.textContent, /moderator kimin nə yazdığını görür/);
    root.querySelector(".gx-sheet .gx-x").click();
    assert.equal(root.querySelector("dialog"), null, "qaydaları bağlayan otaqdan çıxır");
    wall.open(); by(root, "Qaydaları oxudum").click();
    assert.ok(root.querySelector(".gx-fw")); assert.deepEqual(wall.save(), {rules: true}); assert.ok(log.includes("changed"));
    assert.equal(root.querySelector(".gx-fw-warning").textContent, F.WARNING);
});

test("klaviatura ilə nişan alıb rəng atmaq", async () => {
    const {wall, root, posts} = setup();
    wall.open(); await tick();
    root.querySelector('[data-color="blue"]').click();
    const area = root.querySelector(".gx-fw-wall");
    press(area, "ArrowLeft"); press(area, "ArrowDown"); press(area, "Enter"); await tick();
    assert.equal(posts().length, 1);
    const sent = JSON.parse(posts()[0].split(" ").slice(2).join(" "));
    assert.deepEqual({...sent, x: +sent.x.toFixed(4), y: +sent.y.toFixed(4)}, {kind: "splash", color: "blue", size: "medium", x: 0.4875, y: 0.525});
    assert.match(root.querySelector(".gx-fw-status").textContent, /Mavi rəng divara dəydi/);
});

test("yazı: boş göndərilmir, əvvəl ön baxış, sonra «Divara yaz»", async () => {
    const {wall, root, posts} = setup();
    wall.open(); await tick(); by(root, "Yazı yaz").click();
    const area = root.querySelector(".gx-fw-wall"), input = root.querySelector(".gx-fw-input input"), bar = root.querySelector(".gx-fw-confirm");
    press(area, "Enter"); assert.equal(bar.hidden, true); assert.match(root.textContent, /Əvvəl yazını daxil edin/);
    assert.equal(input.maxLength, 80);
    input.value = "  Uğurlar   hamıya "; press(area, "Enter");
    assert.equal(bar.hidden, false); assert.match(bar.textContent, /«Uğurlar hamıya»/); assert.equal(posts().length, 0, "ön baxışda sorğu getmir");
    by(root, "Divara yaz").click(); by(root, "Divara yaz").click(); await tick();
    assert.equal(posts().length, 1, "iki dəfə basmaq bir yazıdır"); assert.match(posts()[0], /"text":"Uğurlar hamıya"/);
    assert.equal(input.value, ""); assert.ok(by(root, "Yazılar (2)"));
});

test("süzgəcin cavabı görünür, yazı itmir; özünə zərər mətni xəta kimi göstərilmir", async () => {
    const err = Object.assign(new Error("Tək qalmayın"), {status: 422, payload: {error: "care"}});
    const {wall, root} = setup({fail: err});
    wall.open(); await tick(); by(root, "Yazı yaz").click();
    const input = root.querySelector(".gx-fw-input input"); input.value = "mətn"; press(root.querySelector(".gx-fw-wall"), "Enter"); by(root, "Divara yaz").click(); await tick();
    const status = root.querySelector(".gx-fw-status");
    assert.equal(status.textContent, "Tək qalmayın"); assert.ok(status.classList.contains("is-care")); assert.ok(!status.classList.contains("is-error"));
    assert.equal(input.value, "mətn");
});

test("siyahı: şikayət, öz yazısını silmək; adi istifadəçidə ad və jurnal yoxdur", async () => {
    const {wall, root, posts} = setup({state: {marks: [TEXT, {...TEXT, id: "t2", text: "Mənimki", mine: true}]}});
    wall.open(); await tick();
    assert.equal(by(root, "Jurnal").hidden, true);
    by(root, "Yazılar (2)").click();
    assert.equal(by(root, "Gizlət"), undefined);
    assert.equal(by(root, "Şikayət et").getAttribute("aria-label"), "Şikayət et: Salam");
    by(root, "Şikayət et").click(); by(root, "Sil").click(); await tick();
    assert.deepEqual(posts(), [`POST ${URL_}t1/report/ {}`, `POST ${URL_}t2/delete/ {}`]);
});

test("moderator: jurnalda ad, səbəb və ayrıca diqqət işarəsi; rədd edilmişi qaytarmaq olmur", async () => {
    const {wall, root, posts} = setup({state: {moderator: true, marks: [{...TEXT, author: "Nərmin"}]}});
    wall.open(); await tick(); by(root, "Jurnal").click(); await tick();
    const [care, reported] = root.querySelectorAll(".gx-fw-list li");
    assert.ok(care.classList.contains("is-care")); assert.match(care.textContent, /Nərmin.*Süzgəc buraxmayıb: özünə zərər/); assert.equal(by(care, "Divara qaytar"), undefined);
    assert.match(root.querySelector(".gx-state").textContent, /1 yazı cəhdi/);
    by(reported, "Divara qaytar").click(); await tick();
    by(root, "Otağı bağla").click(); await tick();
    assert.deepEqual(posts(), [`POST ${URL_}j2/moderate/ {"action":"show"}`, `POST ${URL_}room/ {"closed":true}`]);
    assert.ok(by(root, "Otağı aç"));
});

test("«adından bax», bağlı otaq və köhnə həftə: alətlər yoxdur, toxunmaq heç nə göndərmir", async () => {
    for (const options of [{readOnly: true}, {state: {closed: true, can_write: false, marks: []}}, {state: {can_write: false, week: "2026-12-14", weeks: ["2026-12-21", "2026-12-14"]}}]) {
        const {wall, root, posts} = setup(options);
        wall.open(); await tick(); press(root.querySelector(".gx-fw-wall"), "Enter"); await tick();
        assert.equal(root.querySelector(".gx-fw-tools").hidden, true); assert.equal(root.querySelector(".gx-fw-note").hidden, false); assert.equal(posts().length, 0);
        if (options.readOnly) { by(root, "Yazılar (1)").click(); assert.equal(by(root, "Şikayət et"), undefined); }
    }
});

test("yenilənmə versiya ilə gedir, gizli səhifədə və bağlı otaqda dayanır; xatirə zalında düymə yoxdur", async t => {
    t.mock.timers.enable({apis: ["setTimeout"]});
    const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
    const {wall, log, box} = setup();
    wall.open(); await flush(); t.mock.timers.tick(12000); await flush();
    assert.deepEqual(log, [`GET ${URL_}`, `GET ${URL_}?week=2026-12-21&v=1`]);
    Object.defineProperty(document, "hidden", {value: true, configurable: true}); document.dispatchEvent(new window.Event("visibilitychange"));
    t.mock.timers.tick(60000); await flush(); assert.equal(log.length, 2);
    Object.defineProperty(document, "hidden", {value: false, configurable: true}); document.dispatchEvent(new window.Event("visibilitychange")); await flush();
    assert.equal(log.length, 3);
    document.querySelector(".gx-fw-head .gx-x").click(); t.mock.timers.tick(60000); await flush(); assert.equal(log.length, 3);
    box.hall = {id: "heroes", solemn: true}; wall.hallChanged(); assert.equal(wall.button.hidden, true);
});

test("rəsm: server siyahısı ilə eyni açarlar, sabit forma, sətirə bölmə, üst-üstə düşmə", () => {
    const py = fs.readFileSync(path.resolve(__dirname, "../../apps/labs/exhibition/free_wall.py"), "utf8");
    const list = name => [...py.match(new RegExp(`^${name} = \\((.*?)\\)`, "ms"))[1].matchAll(/"(\w+)"/g)].map(m => m[1]);
    assert.deepEqual([Object.keys(A.COLORS), Object.keys(A.SIZES), Object.keys(A.LOOKS)], [list("COLORS"), list("SIZES"), list("LOOKS")]);
    assert.equal(A.rng("a")(), A.rng("a")()); assert.notEqual(A.rng("a")(), A.rng("b")());
    assert.deepEqual(A.wrap("bir iki üç", s => s.length <= 7), ["bir iki", "üç"]);
    assert.deepEqual(A.wrap("aaaaaaaaaa b", s => s.length <= 4), ["aaaa", "aaaa", "aa b"]);
    const c = {measureText: s => ({width: s.length * 30})}, box = A.layoutText(c, {...TEXT, x: 1, y: 0});
    assert.ok(box.x + box.w <= A.W && box.y >= 0, "kənarda yazı divardan çıxmır");
    assert.equal(A.covers([box], {...box, y: box.y + 10}), true); assert.equal(A.covers([box], {...box, y: box.y + 300}), false);
    assert.equal(A.hit([box], box.x + 5, box.y + 5), box); assert.equal(A.hit([box], 10, 900), undefined);
});
