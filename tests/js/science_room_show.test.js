"use strict";
/* «Sərgiyə göndər» və «Sərgidəki işlərim» (science_room/room_show.js) + gecə növbəsinin bal zolağı. */
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");

const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "science-show-"));      // repo «commonjs»-dir: ES modulları «type: module» qovluğundan yüklənir
fs.writeFileSync(path.join(TMP, "package.json"), '{"type":"module"}');
for (const part of ["room_show.js", "shared", "itlab"]) fs.cpSync(path.join(ROOM, part), path.join(TMP, part), {recursive: true});
const load = file => import(pathToFileURL(path.join(TMP, file)));
const pause = (ms = 10) => new Promise(done => setTimeout(done, ms));

function world() {
    const {window} = new JSDOM("<main></main>", {url: "https://lab.example/"});
    window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event("close")); };
    const old = {};
    const set = {document: window.document, requestAnimationFrame: fn => setTimeout(fn, 0), FormData: window.FormData, File: window.File};
    for (const key of Object.keys(set)) { old[key] = globalThis[key]; globalThis[key] = set[key]; }
    URL.createObjectURL = () => "blob:is"; URL.revokeObjectURL = () => {};
    const canvas = {width: 1200, height: 720, toBlob: fn => fn(new window.Blob(["png"], {type: "image/png"}))};
    return {window, root: window.document.querySelector("main"), canvas, end() { Object.assign(globalThis, old); window.close(); }};
}

test("yalnız dizayn və memarlıq kətanı sərgiyə göndərilir; başqasının adından baxanda — yox", async () => {
    const {canShow} = await load("room_show.js");
    assert.equal(canShow("design", {renderer: "2d"}, false), true);
    assert.equal(canShow("design", {renderer: "three"}, false), true);
    assert.equal(canShow("design", {renderer: "dom"}, false), false);
    assert.equal(canShow("design", {}, true), false);
    assert.equal(canShow("physics", {}, false), false);
});

test("göndərmə: yalnız iş qəbul edən zallar təklif olunur, işin adı və şəkli gedir, server xətası pəncərədə qalır", async () => {
    const w = world(), {createShow} = await load("room_show.js"), sent = [], toasts = [];
    let fail = true;
    globalThis.fetch = async (url, options) => { sent.push([url, options.body]); return fail ? {ok: false, json: async () => ({message: "Yoxlanılmamış əsəriniz çoxdur."})} : {ok: true, json: async () => ({work: {status: "pending"}})}; };
    const halls = [{id: "a", title: "<b>Tələbə işləri</b>", accepts_works: true, is_open: true, is_approved: true}, {id: "b", title: "Qapalı", accepts_works: false, is_open: true, is_approved: true}, {id: "c", title: "Gözləyir", accepts_works: true, is_open: true, is_approved: false}];
    const show = createShow({root: w.root, api: async () => ({halls, me: "Aysel"}), url: "/x/", csrf: () => "t", toast: text => toasts.push(text), openHall() {}});
    await show.send({canvas: w.canvas, title: "Plakat"});
    assert.deepEqual([...w.root.querySelectorAll(".sr-show-hall strong")].map(x => x.textContent), ["<b>Tələbə işləri</b>"]);
    const go = () => w.root.querySelector("form").dispatchEvent(new w.window.Event("submit", {cancelable: true}));
    go(); await pause();
    assert.equal(w.root.querySelector(".sr-dialog-error").textContent, "Yoxlanılmamış əsəriniz çoxdur.");
    fail = false; go(); await pause();
    assert.equal(sent[1][0], "/x/a/works/");
    assert.deepEqual(["title", "author", "technique"].map(key => sent[1][1].get(key)), ["Plakat", "Aysel", "Rəqəmsal"]);
    assert.equal(sent[1][1].get("image").type, "image/png");
    assert.equal(w.root.querySelector("dialog"), null);
    assert.match(toasts[0], /təsdiqə göndərildi/);
    w.end();
});

test("iş qəbul edən zal yoxdursa, forma açılmır; portfolio işləri vəziyyəti ilə göstərir", async () => {
    const w = world(), {createShow} = await load("room_show.js"), opened = [];
    const base = {hall: "h", hall_title: "Yaz", hall_open: true, version: 1};
    const works = [{...base, id: "1", title: "Nar", status: "approved", year: 2026, review_note: ""}, {...base, id: "2", title: "Buta", status: "rejected", review_note: "Kənarları kəsin"}];
    const show = createShow({root: w.root, api: async url => (url.endsWith("mine/") ? {works} : {halls: []}), url: "/x/", csrf: () => "t", toast() {}, openHall: id => opened.push(id)});
    await show.send({canvas: w.canvas, title: "Plakat"});
    assert.equal(w.root.querySelector("form"), null);
    assert.match(w.root.querySelector('[role="status"]').textContent, /zalı yoxdur/);
    w.root.querySelector("dialog").close();
    await show.mine();
    assert.deepEqual([...w.root.querySelectorAll(".sr-folio b")].map(x => x.textContent), ["Divardadır", "Geri qaytarılıb"]);
    assert.match(w.root.querySelector(".is-rejected p").textContent, /Kənarları/);
    w.root.querySelector(".sr-folio button").click();
    assert.deepEqual(opened, ["h"]);
    w.end();
});

test("gecə növbəsi: qazanılan və itirilən bal birlikdə biletin tam balını verir", async () => {
    const scenario = (await load("itlab/scenarios/it_oncall.js")).default, blank = scenario.score({flags: {}}, {});
    assert.ok(blank.rows.every(row => row.state === "open" && row.max === 100 && !row.lost.length));
    const seen = [], probe = new Proxy({}, {get: (_, key) => { seen.push(key); return undefined; }});
    scenario.score({flags: probe}, {});
    const keys = [...new Set(seen)], ids = blank.rows.map(row => row.id);
    const flags = Object.fromEntries(keys.map((key, i) => [key, {at: 5 + i * 30, sol: i === 2}]));
    const {rows} = scenario.score({flags}, {hintsUsed: {[ids[0]]: 1, [ids[1]]: 3}});
    for (const row of rows) assert.equal(row.points + row.lost.reduce((sum, x) => sum + x.n, 0), row.max, row.label);
    assert.deepEqual(rows[2].lost, [{why: "hazır həll", n: 60}]);
});
