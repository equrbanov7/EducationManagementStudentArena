"use strict";
// Telefon (2026-12-25): barmaqla toxunuşun ehtiyat məsafəsi, tam ekranın iPhone əvəzi və telefon üslubunun sırası.

const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");

const ROOT = path.resolve(__dirname, "../../apps/labs");
const ROOM = path.join(ROOT, "static/labs/science_room");
let tmp, createStage, dom;

before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "science-phone-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOM, "kit"), path.join(tmp, "kit"), {recursive: true});
    dom = new JSDOM("<!doctype html><div id='box'><canvas></canvas></div>");
    global.window = dom.window; global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = () => 0; global.cancelAnimationFrame = () => {};
    dom.window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, {get: () => () => ({addColorStop() {}}), set: () => true});
    dom.window.HTMLCanvasElement.prototype.setPointerCapture = () => {};
    dom.window.Element.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: 360, height: 216});
    ({createStage} = await import(pathToFileURL(path.join(tmp, "kit/stage.js")).href));
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));

test("telefonda kiçik əşyanın yanına toxunanda da əşya tutulur; siçan və uzaq toxunuş üçün qayda dəyişmir", () => {
    const canvas = document.querySelector("canvas"), stage = createStage(canvas, {width: 1200, height: 720});   // miqyas 0,3
    const ball = {x: 600, y: 360, w: 30, h: 30, anchorY: 0.5, draggable: true, clicks: 0, onClick() { this.clicks += 1; }};
    stage.add(ball);
    const fire = (type, x, pointerType) => { const e = new dom.window.Event(type, {cancelable: true}); Object.assign(e, {clientX: x, clientY: 108, pointerType, pointerId: 1, button: 0}); canvas.dispatchEvent(e); };
    const tap = (x, kind) => { fire("pointerdown", x, kind); fire("pointerup", x, kind); return ball.clicks; };
    assert.equal(tap(180, "mouse"), 1, "tam üstünə");
    assert.equal(tap(195, "mouse"), 1, "siçan yanından tutmur");
    assert.equal(tap(195, "touch"), 2, "barmaq 15 px yandan tutur");
    assert.equal(tap(230, "touch"), 2, "50 px uzaqdan tutmur");
    fire("pointerdown", 195, "touch"); fire("pointermove", 225, "touch");
    assert.ok(Math.abs(ball.x - 700) < 1, `əşya barmaqla eyni qədər gedir: ${ball.x}`);
});

test("telefon üslubu ən sonda yüklənir; tam ekranı olmayan brauzerdə iş sahəsi pəncərəni tutur", () => {
    const html = fs.readFileSync(path.join(ROOT, "templates/labs/science_room/panel.html"), "utf8");
    const sheets = [...html.matchAll(/science_room\/([\w/]+\.css)/g)].map(m => m[1]);
    assert.equal(sheets.at(-1), "room_phone.css");
    const css = fs.readFileSync(path.join(ROOM, "room_phone.css"), "utf8"), js = fs.readFileSync(path.join(ROOM, "room.js"), "utf8");
    assert.match(css, /\.is-immersive \{ position: fixed/);
    assert.match(js, /else immerse\(\)/);
});
