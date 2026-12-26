"use strict";
// «Gecə muzeyi» (gallery/night.js): harada görünür, işıq nəyi izləyir, nə vaxt özü sönür.
const {test, before, after, beforeEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, M;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "night-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOT, "shared"), path.join(tmp, "shared"), {recursive: true});
    fs.mkdirSync(path.join(tmp, "gallery"));
    for (const name of ["night.js"]) fs.copyFileSync(path.join(ROOT, "gallery", name), path.join(tmp, "gallery", name));
    M = await import(pathToFileURL(path.join(tmp, "gallery/night.js")).href);
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
const tick = () => new Promise(done => { setTimeout(done, 5); });
let win;
beforeEach(() => {
    win = new JSDOM("<!doctype html><body></body>").window;
    globalThis.window = win; globalThis.document = win.document; globalThis.MutationObserver = win.MutationObserver;
    globalThis.requestAnimationFrame = run => setTimeout(run, 0); globalThis.cancelAnimationFrame = clearTimeout;
});
function setup({solemn = false, view = "walk", calm = false} = {}) {
    document.body.innerHTML = '<div class="gx-app"><div class="gx-main"><div class="gx-stage"><canvas></canvas></div><div class="gx-controls"><button></button></div><aside class="gx-card" hidden></aside></div></div>';
    const root = document.querySelector(".gx-app"), main = root.firstElementChild, canvas = root.querySelector("canvas"), card = root.querySelector(".gx-card"), state = {hall: {id: "h", solemn}};
    root.dataset.view = view; canvas.tabIndex = 0;
    main.getBoundingClientRect = () => ({left: 0, top: 0, width: 1000, height: 500});
    Object.defineProperties(main, {clientWidth: {value: 1000}, clientHeight: {value: 500}}); Object.defineProperties(card, {offsetWidth: {value: 368}, offsetHeight: {value: 500}});
    const night = M.createNight({root, main, calm, hall: () => state.hall, scene: () => ({canvas}), ctx: {announce() {}}}), beam = root.querySelector(".gx-night i");
    return {night, root, main, canvas, card, state, layer: root.querySelector(".gx-night"), at: () => ["x", "y", "k"].map(k => Number(beam.style.getPropertyValue(`--gx-${k}`)))};
}
const fire = (node, type, init = {}) => node.dispatchEvent(Object.assign(new win.Event(type, {bubbles: true}), init));

test("menyudan açılır, siçanı və oxları izləyir, bağlananda heç nə qalmır", async () => {
    const {night, root, canvas, layer, at} = setup();
    night.button.click(); await tick();
    assert.equal(layer.hidden, false); assert.ok(root.classList.contains("is-night")); assert.equal(night.button.getAttribute("aria-pressed"), "true"); assert.equal(document.activeElement, canvas);
    fire(canvas, "pointermove", {clientX: 250, clientY: 400}); await tick(); assert.deepEqual(at(), [0.25, 0.8, 1]);
    fire(canvas, "keydown", {key: "ArrowLeft"}); await tick(); assert.equal(at()[0], 0.3);
    fire(canvas, "keyup", {key: "ArrowLeft"}); await tick(); assert.equal(at()[0], 0.5);
    root.querySelector(".gx-night-bar button").click(); await tick();
    assert.equal(layer.hidden, true); assert.equal(root.classList.contains("is-night"), false);
    fire(canvas, "pointermove", {clientX: 10, clientY: 10}); await tick(); assert.equal(at()[0], 0.5, "söndürüləndən sonra hesab yoxdur");
    night.destroy(); assert.equal(root.querySelector(".gx-night, .gx-night-bar"), null);
});

test("kart açılanda işıq əsərin üstünə gəlir və genişlənir, bağlananda daralır", async () => {
    const {night, root, card, at} = setup();
    night.button.click();
    card.hidden = false; root.classList.add("has-card"); await tick(); await tick();
    const [x, , k] = at(); assert.equal(x, 0.316); assert.ok(k > 1);
    card.hidden = true; root.classList.remove("has-card"); await tick(); await tick(); assert.equal(at()[2], 1);
    night.destroy();
});

test("xatirə zalında və siyahıda yoxdur, ora keçəndə özü sönür; adi zaldan zala davam edir", async () => {
    assert.equal(setup({solemn: true}).night.button.hidden, true); assert.equal(setup({view: "list"}).night.button.hidden, true);
    const a = setup(); a.night.button.click(); a.state.hall = {id: "b"}; a.night.hallChanged(); assert.equal(a.night.on, true);
    a.root.dataset.view = "list"; await tick(); assert.equal(a.night.on, false); assert.equal(a.night.button.hidden, true);
    a.root.dataset.view = "walk"; await tick(); a.night.button.click(); assert.equal(a.night.on, true);
    a.state.hall = {id: "heroes", solemn: true}; a.night.hallChanged(); assert.equal(a.night.on, false); assert.equal(a.layer.hidden, true);
    a.night.button.click(); assert.equal(a.night.on, false, "ciddi zalda düymə basılsa da açılmır");
    a.night.destroy();
});

test("hərəkəti az istəyəndə sadə qaralmadır, işıq gəzmir", async () => {
    const {night, canvas, layer, at} = setup({calm: true});
    night.button.click(); fire(canvas, "pointermove", {clientX: 250, clientY: 400}); await tick();
    assert.ok(layer.classList.contains("is-calm")); assert.equal(layer.hidden, false); assert.deepEqual(at(), [0, 0, 0]);
    night.destroy();
});

test("işığın ölçüsü: telefonda və kompüterdə əsər işığa düşür", () => {
    assert.ok(M.radiusOf(390, 700) >= 100 && M.radiusOf(1440, 800) <= 260);
    const phone = M.aimOf(390, 700, 390, 322), wide = M.aimOf(1440, 800, 368, 800);
    assert.equal(phone.x, 0.5); assert.ok(phone.y < 0.3); assert.ok(wide.x < 0.4 && wide.k > 1 && wide.k <= 2.4);
});
