"use strict";
// Zalın öz musiqisi: yazının səsləndirilməsi (track.js), ab-hava ilə əvəzlənməsi (ambience.js) və forma qaydaları (music_form.js).
const {test, before, after, beforeEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, T, A, F, dom;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hall-music-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOT, "shared"), path.join(tmp, "shared"), {recursive: true});
    fs.mkdirSync(path.join(tmp, "gallery"));
    for (const f of ["track.js", "ambience.js", "music_form.js"]) fs.copyFileSync(path.join(ROOT, "gallery", f), path.join(tmp, "gallery", f));
    const load = f => import(pathToFileURL(path.join(tmp, "gallery", f)).href);
    [T, A, F] = await Promise.all([load("track.js"), load("ambience.js"), load("music_form.js")]);
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
beforeEach(() => {
    dom = new JSDOM("<!doctype html><body></body>", {url: "https://x.test/", pretendToBeVisual: true});
    dom.window.HTMLMediaElement.prototype.pause = () => {};
    globalThis.window = dom.window; globalThis.document = dom.window.document;
    Object.defineProperty(globalThis, "localStorage", {value: dom.window.localStorage, configurable: true, writable: true});
});

const param = () => ({value: 0, setValueAtTime() {}, linearRampToValueAtTime(v) { this.value = v; }, setTargetAtTime() {}, cancelScheduledValues() {}});
class Node_ { constructor() { for (const k of ["gain", "frequency", "detune", "Q", "delayTime", "threshold", "ratio", "attack"]) this[k] = param(); } connect() {} disconnect() {} start() {} stop() {} }
class FakeAC {
    constructor() { this.state = "running"; this.currentTime = 0; this.osc = 0; }
    createGain() { return new Node_(); } createBiquadFilter() { return new Node_(); } createDelay() { return new Node_(); } createDynamicsCompressor() { return new Node_(); }
    createOscillator() { this.osc += 1; return new Node_(); } createMediaElementSource() { return new Node_(); }
    resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } close() { this.state = "closed"; return Promise.resolve(); }
}
class FakeAudio extends EventTarget {
    constructor(url, ok = true) { super(); this.url = url; this.ok = ok; this.currentTime = 0; this.playing = false; }
    play() { this.playing = this.ok; return this.ok ? Promise.resolve() : Promise.reject(new Error("format")); }
    pause() { this.playing = false; } load() {} removeAttribute() {}
}
const el = (spec, attrs) => { const n = document.createElement("button"); n.addEventListener("click", attrs.onclick); return n; };
const own = (id, url) => ({id, music: {title: "Segah", source: "Tar", url}});
const tick = () => new Promise(r => setImmediate(r));

test("the hall's own recording replaces the generated mood, stays put on redraw and gives way to the next hall", async t => {
    const made = [], acs = [];
    window.AudioContext = class extends FakeAC { constructor() { super(); acs.push(this); } };
    const m = A.createAmbience({el, calm: true, sound: null, track: T.createTracks(url => { const a = new FakeAudio(url); made.push(a); return a; })});
    t.after(() => m.destroy());
    m.setHall(own("heroes", "/m?v=1"));
    assert.equal(made.length, 0, "jestsiz fayl belə yüklənmir");
    m.button.click(); await tick();
    assert.equal(made.length, 1); assert.ok(made[0].playing); assert.equal(acs[0].osc, 0, "ab-hava eyni anda səslənmir");
    assert.match(m.button.title, /Segah, Tar/);
    m.setHall(own("heroes", "/m?v=1")); assert.equal(made.length, 1, "eyni zal yenidən çəkiləndə musiqi baştan başlamır");
    m.setHall(own("heroes", "/m?v=2")); assert.equal(made.length, 2, "yeni fayl dərhal əvəz edir");
    m.setHall({id: "history"}); assert.ok(acs[0].osc > 0, "öz musiqisi olmayan zalda ab-hava qalır");
});

test("a recording that cannot play falls back to the generated mood once, without a loop", async t => {
    const made = [], acs = [];
    window.AudioContext = class extends FakeAC { constructor() { super(); acs.push(this); } };
    const m = A.createAmbience({el, calm: true, track: T.createTracks(url => { const a = new FakeAudio(url, false); made.push(a); return a; })});
    t.after(() => m.destroy());
    m.setHall(own("it", "/bad")); m.button.click(); await tick(); await tick();
    assert.equal(made.length, 1); assert.equal(m.playing, true); assert.ok(acs[0].osc > 0); assert.match(m.button.title, /müasir/);
    m.setHall(own("it", "/bad")); await tick(); assert.equal(made.length, 1, "pozuq fayl təkrar yoxlanılmır");
});

test("a track remembers its place and cleans up", () => {
    const made = [], ac = new FakeAC(), track = T.createTracks(url => { const a = new FakeAudio(url); made.push(a); return a; });
    let gone = 0;
    const first = track(ac, {}, {url: "/a"}, () => { gone += 1; }); first.start(0); made[0].currentTime = 42; first.kill(); first.kill();
    assert.equal(gone, 1); assert.equal(made[0].playing, false);
    const second = track(ac, {}, {url: "/a"}); second.start(0); made[1].dispatchEvent(new Event("loadedmetadata"));
    assert.equal(made[1].currentTime, 42); second.kill();
    assert.ok(T.TRACK_LEVEL > A.MUSIC_CAP && T.TRACK_LEVEL < 0.55);
});

test("form: nothing changed, renamed, removed, replaced", () => {
    globalThis.URL.createObjectURL = () => "blob:x"; globalThis.URL.revokeObjectURL = () => {};
    assert.equal(F.musicField(null).change(), null);
    const field = F.musicField({title: "Segah", source: "Tar"}, "/m"), [title] = field.node.querySelectorAll(".gx-two input");
    assert.equal(field.change(), null);
    title.value = "Şur"; assert.deepEqual(field.change(), {title: "Şur", source: "Tar"});
    title.value = " "; assert.throws(() => field.change(), /adını yazın/);
    field.node.querySelector("button.gx-link").click(); assert.deepEqual(field.change(), {remove: true});
    const fresh = F.musicField(null), drop = fresh.node.querySelector("label.gx-drop"), give = file => { const e = new window.Event("drop", {cancelable: true}); e.dataTransfer = {files: [file]}; drop.dispatchEvent(e); };
    give({name: "x.wav", size: 5}); assert.match(fresh.node.querySelector(".gx-error").textContent, /MP3/); assert.equal(fresh.change(), null);
    const file = {name: "bayati_shiraz.mp3", size: 5};
    give(file); assert.deepEqual(fresh.change(), {title: "bayati shiraz", source: "", file});
    assert.match(F.fileProblem({name: "a.mp3", size: 16 * 1024 * 1024}), /15 MB/);
});

test("the exhibition has one sound button: the lab's own is hidden there and the M key turns the music", () => {
    const room = fs.readFileSync(path.join(ROOT, "room.js"), "utf8"), app = fs.readFileSync(path.join(ROOT, "gallery/app.js"), "utf8");
    assert.match(room, /soundBtn\.hidden = !!cur\.inst\.toggleSound/); assert.match(room, /m: \(\) => \(cur\?\.inst\?\.toggleSound \? cur\.inst\.toggleSound\(\)/);
    assert.match(app, /toggleSound: \(\) => music\.button\.click\(\)/); assert.match(app, /if \(music\.on\) ctx\.sound\?\.play/, "musiqi bağlıdırsa oyunun səsləri də susur");
});
