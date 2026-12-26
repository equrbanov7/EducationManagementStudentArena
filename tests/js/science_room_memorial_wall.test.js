"use strict";
// Xatirə divarı: siyahının tamlığı, axtarış, hissə-hissə göstərmə və itkin düşənlərin ayrılması.
const {test, before, after, beforeEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room"), DIR = path.join(ROOT, "gallery");
const DATA = JSON.parse(fs.readFileSync(path.join(DIR, "memorial/people.json"), "utf8"));
let tmp, W, dom, root;
const tick = () => new Promise(r => setTimeout(r, 0));
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wall-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.mkdirSync(path.join(tmp, "gallery"));
    for (const f of fs.readdirSync(DIR).filter(f => f.endsWith(".js"))) fs.copyFileSync(path.join(DIR, f), path.join(tmp, "gallery", f));
    for (const d of ["shared", "materials"]) fs.cpSync(path.join(ROOT, d), path.join(tmp, d), {recursive: true});
    W = await import(pathToFileURL(path.join(tmp, "gallery/wall.js")).href);
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
beforeEach(() => {
    dom = new JSDOM("<!doctype html><body><div class='gx-app'></div></body>", {url: "https://x.test/", pretendToBeVisual: true});
    const D = dom.window.HTMLDialogElement.prototype;
    D.showModal = function () { this.open = true; }; D.close = function () { this.open = false; this.dispatchEvent(new dom.window.Event("close")); };
    globalThis.window = dom.window; globalThis.document = dom.window.document; root = document.querySelector(".gx-app");
    globalThis.fetch = async () => ({ok: true, json: async () => DATA});
});
const type = (box, text) => { const i = box.querySelector("input"); i.value = text; i.dispatchEvent(new dom.window.Event("input")); };
const names = box => [...box.querySelectorAll(".gx-wall-tile strong")].map(n => n.textContent);

test("the list is complete: every person has a name, rank, dates and a photo file of their own", () => {
    const people = W.readPeople(DATA), ids = people.map(p => p.id).filter(Boolean);
    assert.equal(people.length, 2914); assert.equal(people.filter(p => p.missing).length, 6); assert.equal(people.filter(p => p.ours).length, 5);
    assert.equal(new Set(ids).size, ids.length); assert.equal(people.length - ids.length, 2, "eyni şəkil iki ada düşən cüt şəkilsizdir");
    assert.deepEqual(fs.readdirSync(path.join(DIR, "memorial/p")).map(f => parseInt(f, 10)).sort((a, b) => a - b), ids.sort((a, b) => a - b));
    for (const p of people) {
        assert.ok(p.name && p.rank && p.branch, p.name); assert.match(p.birth, /^\d\d\.\d\d\.\d{4}$/, p.name);
        assert.match(p.death, p.missing ? /^$/ : /^(\d\d\.\d\d\.|(oktyabr|noyabr) )?20\d\d$/, p.name);
        const [d, m, y] = p.death.split(".");
        if (y) assert.ok(`${y}-${m}-${d}` >= "2020-09-27", `${p.name}: müharibədən əvvəlki tarix göstərilmir`);
    }
});

test("search ignores word order and letters missing from the keyboard, and matches word beginnings only", () => {
    const key = " " + W.plain("İslamov Cəlal Ağahüseyn");
    for (const q of ["celal islamov", "İSLAMOV", "Cəlal", "agahuseyn cel", ""]) assert.ok(W.matcher(q)(key), q);
    for (const q of ["lamov", "celal quliyev"]) assert.ok(!W.matcher(q)(key), q);
});

test("the wall shows people in portions, finds a person and separates the missing", async () => {
    await W.openWall(root);
    const box = root.querySelector(".gx-wall"), more = [...box.querySelectorAll("button")].find(b => b.textContent === "Daha çox göstər");
    assert.equal(names(box).length, 60); assert.match(names(box)[0], /Röyad/); assert.equal(box.querySelector("[role=status]").textContent, "2908 şəhid, 6 itkin");
    more.click(); assert.equal(names(box).length, 120);
    type(box, "islamov celal"); assert.deepEqual(names(box), ["İslamov Cəlal Ağahüseyn"]); assert.ok(more.hidden);
    box.querySelector(".gx-wall-tile").click();
    assert.match(root.querySelector(".gx-sheet").textContent, /Şəhid olub.*oktyabr 2020/);
    type(box, "feyzullayev aydın zakir");
    assert.equal(box.querySelector("h4").textContent, "İtkin düşənlər"); assert.match(box.querySelector(".gx-wall-tile").textContent, /1995 doğumlu/);
    type(box, "qqqq"); assert.match(box.querySelector("[role=status]").textContent, /tapılmadı/);
    box.close(); assert.equal(root.querySelector(".gx-wall"), null);
});

test("a failed download offers another try", async () => {
    const fresh = await import(pathToFileURL(path.join(tmp, "gallery/wall.js")).href + "?fresh");
    globalThis.fetch = async () => ({ok: false, status: 503});
    await fresh.openWall(root);
    const box = root.querySelector(".gx-wall"), again = [...box.querySelectorAll("button")].find(b => b.textContent === "Yenidən yoxla");
    assert.ok(again); globalThis.fetch = async () => ({ok: true, json: async () => DATA});
    again.click(); await tick(); await tick(); assert.equal(names(box).length, 60);
});
