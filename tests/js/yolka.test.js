/* «Yeni il yolkası» (2026-12-25) — ƏSL göndərilən fayllar jsdom-da: apps/labs/static/labs/yolka/{draw,page,teaser}.js.
   Yoxlanır: yerin budaqda olması (server qaydası ilə eyni rəqəmlər), oyuncağın ölçüsü; ana səhifə bloku kətansız
   mühitdə də sınmır və AJAX swap-da iki dəfə bağlanmır; böyük otaqda yersiz göndəriş olmur, klaviatura ilə yer seçilir,
   «Oyuncağı as» düzgün gövdə ilə POST edir və arzular siyahısı mətn kimi (HTML kimi yox) yazılır. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");
const INIT = read("static/js/ems_ajax_init.js");
const DRAW = read("apps/labs/static/labs/yolka/draw.js");
const PAGE = read("apps/labs/static/labs/yolka/page.js");
const TEASER = read("apps/labs/static/labs/yolka/teaser.js");
// apps/labs/yolka/rules.py ilə eyni: LAYERS və kənar boşluqları (rules.geometry()).
const SPRITES = read("apps/labs/static/labs/yolka/sprites.js");
const VIEW = read("apps/labs/static/labs/yolka/view3d.js");
const GEO = {
    layers: [[120, 340, 150], [230, 510, 220], [390, 690, 290], [560, 880, 370]],
    inset: {tip: 34, hem: 8, edge: 14},
    kinds: ["ball", "bell", "cane", "snowflake", "gift", "lantern", "pomegranate", "crystal"],
    colors: ["red", "gold", "blue", "green", "violet", "silver"],
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function dom(html) {
    const d = new JSDOM("<!doctype html><body>" + html + "</body>", {runScripts: "outside-only", url: "https://ems.test/"});
    d.window.eval(INIT);
    d.window.eval(DRAW);
    return d;
}

test("yer yalnız budaqda qəbul olunur və oyuncaq yolka doldukca kiçilir", () => {
    const Y = dom("").window.EMSYolka;
    assert.equal(Y.onTree(GEO, 500, 300), true);
    assert.equal(Y.onTree(GEO, 250, 840), true);
    for (const [x, y] of [[500, 60], [40, 500], [960, 860], [500, 950], [80, 870]]) assert.equal(Y.onTree(GEO, x, y), false);
    assert.ok(Y.sizeFor(10) > Y.sizeFor(1000) && Y.sizeFor(1000) > Y.sizeFor(5000));
});

test("ana səhifə bloku kətansız mühitdə sınmır və swap-da bir dəfə bağlanır", async () => {
    const scene = {items: [[500, 300, 0, 0]], total: 1, mine: null};
    const d = dom(
        '<div data-yolka-teaser><script id="yolka-teaser-scene" type="application/json">' + JSON.stringify(scene) + "</script>" +
        "<canvas data-teaser-snow></canvas><canvas data-teaser-ornaments></canvas></div>"
    );
    d.window.eval(TEASER);
    await sleep(20);
    d.window.eval(TEASER);
    assert.equal(d.window.document.querySelector("[data-yolka-teaser]").dataset.yolkaBound, "1");
    assert.equal(d.window.__emsYolkaTeaser, true);
});

function pageHtml(state, wishes) {
    const radio = (name, value, index, extra) => '<input type="radio" name="' + name + '" value="' + value + '" data-index="' + index + '"' + (extra || "") + ">";
    return (
        '<main data-yolka data-hang-url="/hang/" data-remove-url="/remove/" data-star-url="/star/" data-wishes-url="/wishes/" data-view-as="">' +
        '<script id="yolka-state" type="application/json">' + JSON.stringify({...state, geometry: GEO}) + "</script>" +
        '<script id="yolka-i18n" type="application/json">{"pickSpot":"yer seçin","pickKind":"növ seçin","hang":"as","save":"saxla","hung":"asıldı","total":"{count} oyuncaq","mineYes":"var","mineNo":"yox","spot":"seçildi","hungBy":"Asdı: {name}","hungByNobody":"adsız","wishesCount":"{count} arzu","pageOf":"{page}/{pages}"}</script>' +
        '<canvas data-snow-back></canvas><div data-tree tabindex="0"><g data-yolka-star></g><canvas data-ornaments></canvas><span data-tip hidden></span></div><canvas data-snow-front></canvas>' +
        "<p data-total></p><p data-mine-status></p>" +
        "<form data-form>" + radio("kind", "ball", 0) + radio("kind", "crystal", 7, " disabled") + radio("color", "red", 0) + radio("color", "blue", 2) +
        '<button type="button" data-random>r</button><span data-spot-status></span><textarea data-wish></textarea>' +
        '<p data-feedback hidden></p><button type="submit" data-submit>as</button><button type="button" data-remove hidden>g</button></form>' +
        '<p data-star-status></p><button type="button" data-star-button hidden>u</button>' +
        (wishes ? '<section data-wishes><button data-wishes-load>g</button><p data-wishes-count></p><ol data-wishes-list></ol>' +
            '<div data-wishes-pager hidden><button data-wishes-prev></button><span data-wishes-page></span><button data-wishes-next></button></div></section>' : "") +
        "</main>"
    );
}

async function openPage(state, {wishes = false, respond} = {}) {
    const d = dom(pageHtml(state, wishes));
    const calls = [];
    d.window.EMSCore = {fetchJSON: (url, options) => { calls.push([url, options && options.data]); return Promise.resolve(respond(url)); }};
    d.window.eval(PAGE);
    await sleep(20); // EMSReady sənəd hazır olanda işə düşür
    const $ = sel => d.window.document.querySelector(sel);
    return {d, $, calls};
}

const EMPTY = {items: [], total: 0, star: null, mine: null, me: {student: true, average: null, kinds: ["ball"], can_star: false}};

test("böyük otaq: yersiz göndərilmir, klaviatura ilə yer seçilir və oyuncaq düzgün gövdə ilə asılır", async () => {
    const after = {...EMPTY, total: 1, mine: {kind: "ball", color: "red", x: 1, y: 1, has_wish: true, wish: "arzu"}};
    const {d, $, calls} = await openPage(EMPTY, {respond: () => ({success: true, state: after})});
    assert.equal($("[data-mine-status]").textContent, "yox");
    assert.equal($('input[value="ball"]').checked, true);
    const submitEvent = () => $("[data-form]").dispatchEvent(new d.window.Event("submit", {bubbles: true, cancelable: true}));
    submitEvent();
    assert.equal(calls.length, 0);
    assert.equal($("[data-feedback]").textContent, "yer seçin");
    $("[data-tree]").dispatchEvent(new d.window.KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
    assert.equal($("[data-spot-status]").textContent, "seçildi");
    $("[data-wish]").value = "arzu";
    submitEvent();
    await sleep(5);
    assert.equal(calls.length, 1);
    const [url, body] = calls[0];
    assert.equal(url, "/hang/");
    assert.deepEqual([body.kind, body.color, body.wish], ["ball", "red", "arzu"]);
    assert.equal(d.window.EMSYolka.onTree(GEO, body.x, body.y), true);
    assert.equal($("[data-mine-status]").textContent, "var");
    assert.equal($("[data-submit]").textContent, "saxla");
    assert.equal($("[data-remove]").hidden, false);
});

test("arzular siyahısı mətn kimi yazılır (HTML kimi yox)", async () => {
    const evil = '<img src=x onerror="window.hacked=1">';
    const list = {success: true, items: [{name: "Ad", username: "u1", wish: evil}], total: 1, page: 1, pages: 1};
    const {d, $, calls} = await openPage(EMPTY, {wishes: true, respond: () => list});
    $("[data-wishes-load]").click();
    await sleep(5);
    assert.equal(calls[0][0], "/wishes/?page=1");
    assert.equal($("[data-wishes-list] img"), null);
    assert.equal($(".yk-wish-text").textContent, evil);
    assert.equal(d.window.hacked, undefined);
    assert.equal($("[data-wishes-count]").textContent, "1 arzu");
});

test("oyuncağın üstünə gələndə asanın adı mətn kimi görünür, kənarda gizlənir", async () => {
    const name = "Aysel <b>Məmmədova</b>";
    const {d, $} = await openPage({...EMPTY, items: [[500, 300, 0, 0, name], [500, 700, 0, 0, ""]], total: 2}, {respond: () => ({})});
    const tree = $("[data-tree]"), tip = $("[data-tip]");
    tree.getBoundingClientRect = () => ({left: 0, top: 0, width: 1000, height: 1000});
    const at = (type, x, y) => tree.dispatchEvent(new d.window.MouseEvent(type, {clientX: x, clientY: y, bubbles: true}));
    at("pointermove", 505, 304);
    assert.equal(tip.hidden, false);
    assert.equal(tip.textContent, "Asdı: " + name);
    assert.equal(tip.querySelector("b"), null);
    at("pointermove", 700, 900);
    assert.equal(tip.hidden, true);
    at("click", 500, 700);
    assert.equal(tip.textContent, "adsız");
});

/* Kətanın sadə əvəzi: çəkmir, yalnız səhnənin hesabını (yer, seçim, fırlanma) yoxlamağa imkan verir. */
function dom3d(html) {
    const d = dom(html), proto = d.window.HTMLCanvasElement.prototype, gradient = {addColorStop() {}};
    const ctx = new Proxy({}, {get: (o, k) => (k in o ? o[k] : /Gradient$/.test(k) ? () => gradient : () => {}), set: (o, k, v) => { o[k] = v; return true; }});
    proto.getContext = () => ctx;
    d.window.requestAnimationFrame = () => 1;
    d.window.cancelAnimationFrame = () => {};
    d.window.HTMLElement.prototype.getBoundingClientRect = () => ({left: 0, top: 0, right: 800, bottom: 800, width: 800, height: 800});
    d.window.eval(SPRITES);
    d.window.eval(VIEW);
    return d;
}

test("3D yolka: istənilən bucaqdakı yer serverin budaq qaydasına uyğundur və geri eyni bucağa çevrilir", () => {
    const {EMSYolka: Y, EMSYolka3D: V} = dom3d("").window;
    for (let y = 100; y <= 900; y += 7) for (let a = -4; a <= 4; a += 0.21) {
        const at = V.spotOf(GEO, a, y);
        assert.ok(Number.isInteger(at.x) && Number.isInteger(at.y) && Y.onTree(GEO, at.x, at.y), JSON.stringify([a, y, at]));
        if (y > 300 && y < 860) {
            const off = V.angleOf(GEO, at.x, at.y) - a;
            assert.ok(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.1, JSON.stringify([a, y]));
        }
    }
    // Klaviatura ilə bir istiqamətə getdikdə yolkanın ətrafı tam dolanılır.
    let at = {x: 500, y: 600}, sides = new Set();
    for (let i = 0; i < 60; i++) { at = V.step(GEO, at, 1, 0, false); sides.add(Math.round(V.angleOf(GEO, at.x, at.y))); }
    assert.ok(sides.size >= 6 && at.y === 600);
});

test("3D yolka: toxunulan yer görünən tərəfdədir, fırlananda dəyişir, oyuncağın adı yerində tapılır", () => {
    const d = dom3d('<div id="b"></div>'), {EMSYolka: Y, EMSYolka3D: V} = d.window, box = d.window.document.getElementById("b");
    const view = V.create(box, {geo: GEO}), middle = {clientX: 400, clientY: 480};
    const front = view.pick(middle);
    assert.ok(Y.onTree(GEO, front.x, front.y) && Math.abs(V.angleOf(GEO, front.x, front.y)) < 0.1);
    assert.equal(view.pick({clientX: 5, clientY: 5}), null);
    view.set({items: [[front.x, front.y, 0, 0, "Aysel"]]}, null, null);
    view.destroy();
    const still = V.create(box, {geo: GEO, still: true});
    const here = still.pick(middle);
    still.set({items: [[here.x, here.y, 0, 0, "Aysel"]]}, null, null);
    assert.equal(still.itemAt(middle, 25).item[4], "Aysel");
    still.focus(GEO.layers[3][2] / 2 + 500, 800);
    assert.equal(still.itemAt(middle, 25), null);
    assert.notEqual(V.angleOf(GEO, still.pick(middle).x, still.pick(middle).y).toFixed(1), "0.0");
});
