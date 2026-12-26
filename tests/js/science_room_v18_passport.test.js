"use strict";
// «Muzey pasportu» (gallery/passport.js): möhür nə vaxt vurulur, xatirə zalı, yeni zallar, saxlanan vəziyyət.
const {test, before, after, beforeEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, M;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "passport-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOT, "shared"), path.join(tmp, "shared"), {recursive: true});
    fs.mkdirSync(path.join(tmp, "gallery"));
    for (const name of ["passport.js", "themes.js"]) fs.copyFileSync(path.join(ROOT, "gallery", name), path.join(tmp, "gallery", name));
    M = await import(pathToFileURL(path.join(tmp, "gallery/passport.js")).href);
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
beforeEach(() => {
    const dom = new JSDOM("<!doctype html><body></body>");
    globalThis.window = dom.window; globalThis.document = dom.window.document;
    dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    dom.window.HTMLDialogElement.prototype.close = function () { if (!this.open) return; this.open = false; this.dispatchEvent(new dom.window.Event("close")); };
});

const hallOf = (id, count = 8, extra = {}) => ({hall: {id, title: `Zal ${id}`, builtin: true, ...extra}, works: Array.from({length: count}, (_, i) => ({id: `${id}-${i}`}))});
function setup({builtin = [hallOf("heroes", 8, {solemn: true}), hallOf("history"), hallOf("tiny", 3)], hall = "history", saved, readOnly = false} = {}) {
    const root = document.createElement("div"), main = document.createElement("div"), log = {changed: 0, opened: []};
    root.append(main); document.body.append(root);
    const box = {id: hall}, host = {root, main, readOnly, calm: true, builtin, saved: {passport: saved}, ctx: {announce() {}, toast() {}}, changed: () => { log.changed += 1; },
        hall: () => builtin.find(b => b.hall.id === box.id)?.hall || {id: box.id, title: "Müəllim zalı"}, scene: () => null, openHall: id => log.opened.push(id)};
    const pass = M.createPassport(host);
    return {pass, root, main, log, go: id => { box.id = id; pass.hallChanged(); }, see: (...list) => list.forEach(i => pass.cardButton({id: `${box.id}-${i}`}))};
}

test("möhür 5 fərqli əsərdən sonra vurulur, təkrar baxış sayılmır", () => {
    const {pass, main, log, see} = setup();
    see(0, 0, 1, 1, 2, 3);
    assert.deepEqual(pass.save(), {seen: {history: ["history-0", "history-1", "history-2", "history-3"]}, stamps: {}});
    assert.equal(main.querySelector(".gx-pass-note"), null);
    see(4);
    assert.match(pass.save().stamps.history, /^\d{4}-\d\d-\d\d$/); assert.deepEqual(pass.save().seen, {});
    assert.match(main.querySelector(".gx-pass-note").textContent, /Zal history.*1 \/ 2/);
    const before = log.changed; see(5); assert.equal(log.changed, before, "vurulmuş möhür dəyişmir");
    assert.deepEqual(pass.cardButton({id: "history-6"}), [], "karta düymə əlavə olunmur");
    pass.destroy(); assert.equal(main.querySelector(".gx-pass-note"), null);
});

test("xatirə zalı, müəllim zalı, təsdiqlənməmiş əsər və «adından bax» sayılmır", () => {
    const a = setup({hall: "heroes"});
    a.see(0, 1, 2, 3, 4, 5); assert.deepEqual(a.pass.save(), {seen: {}, stamps: {}}); assert.equal(a.pass.button.hidden, true);
    a.go("u-1"); a.see(0, 1, 2, 3, 4); assert.deepEqual(a.pass.save().stamps, {}); assert.equal(a.pass.button.hidden, false);
    a.go("history"); a.pass.cardButton({id: "x", status: "pending"}); assert.deepEqual(a.pass.save().seen, {});
    const b = setup({readOnly: true}); b.see(0, 1, 2, 3, 4); assert.deepEqual(b.pass.save(), {seen: {}, stamps: {}});
});

test("pasport: say host.builtin-dəndir, xatirə zalı yoxdur, «Zala keç» işləyir, yükləmə yalnız hamısı yığılanda", () => {
    const names = ["heroes", ..."history sculpture painting it ai demo carpet architecture instruments space nature ancient inventions wonders cultures illusions".split(" "), "yeni"];
    const {pass, root, log} = setup({builtin: names.map(id => hallOf(id)), saved: {stamps: {it: "2026-12-20"}, seen: {ai: ["a", "b"]}}});
    pass.button.click();
    const box = root.querySelector("dialog.gx-pass"), rows = [...box.querySelectorAll(".gx-pass-entry")], row = id => rows.find(r => r.textContent.includes(`Zal ${id}`));
    assert.equal(rows.length, 17); assert.match(box.querySelector(".gx-pass-count").textContent, /^1 \/ 17/);
    assert.equal(box.querySelectorAll(".gx-pass-page:not(.is-blank)").length, 5); assert.doesNotMatch(box.textContent, /heroes/);
    assert.match(row("it").textContent, /Möhür: 20\.12\.2026/); assert.match(row("ai").textContent, /2 \/ 5/); assert.match(row("history").textContent, /Bu zaldasınız/);
    assert.equal([...box.querySelectorAll("button")].find(b => /PNG/.test(b.textContent)).hidden, true);
    row("space").querySelector("button").click();
    assert.deepEqual(log.opened, ["space"]); assert.equal(root.querySelector("dialog"), null);
    const all = setup({saved: {stamps: {history: "2026-12-20", tiny: "2026-12-21"}}}); all.pass.open();
    assert.equal([...all.root.querySelectorAll("button")].find(b => /PNG/.test(b.textContent)).hidden, false);
});

test("işarələr: hər məlum zalın özününküdür, tanınmayan zal ümumi işarə alır; kiçik zalda hamısı bəsdir", () => {
    const ids = "history sculpture painting it ai demo carpet architecture instruments space nature ancient inventions wonders cultures illusions".split(" "), other = M.signOf("yeni");
    assert.equal(new Set(ids.map(M.signOf)).size, ids.length); assert.ok(ids.every(id => M.signOf(id) !== other)); assert.equal(M.signOf("constructor"), other);
    const {pass, see} = setup({hall: "tiny"}); see(0, 1, 2); assert.ok(pass.save().stamps.tiny);
});

test("pozuq saxlanmış vəziyyət atılır", () => {
    for (const bad of [null, [], "x", 5, {stamps: [], seen: 3}]) assert.deepEqual(M.cleanPassport(bad), {seen: {}, stamps: {}});
    assert.deepEqual(M.cleanPassport({stamps: {it: "2026-12-20", heroes: "2026-12-20", ai: "dünən"}, seen: {it: ["a"], ai: ["a", "a", 4, "b"], demo: "x"}}), {seen: {ai: ["a", "b"]}, stamps: {it: "2026-12-20"}});
});
