"use strict";
// Səsli bələdçi (guide.js): mətnin tələffüzə hazırlanması, fayl və cihaz səsi, dayandırma, musiqinin zəifləməsi, heroes zalının susması.
const {test, before, after, beforeEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, G, D, V, el;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "guide-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["shared", "materials"]) fs.cpSync(path.join(ROOT, dir), path.join(tmp, dir), {recursive: true});
    fs.cpSync(path.join(ROOT, "gallery"), path.join(tmp, "gallery"), {recursive: true, filter: f => !/\.(webp|mp3)$/.test(f)});
    const load = f => import(pathToFileURL(path.join(tmp, f)).href);
    [G, D, V, {el}] = await Promise.all([load("gallery/guide.js"), load("gallery/demo.js"), load("gallery/voice/index.js"), load("shared/dom.js")]);
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
beforeEach(() => {
    const dom = new JSDOM("<!doctype html><body></body>");
    globalThis.window = dom.window; globalThis.document = dom.window.document;
    globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
});
const tick = () => new Promise(r => setImmediate(r)), wait = ms => new Promise(r => setTimeout(r, ms));
class FakeAudio extends EventTarget {
    constructor(ok = true) { super(); this.ok = ok; this.log = []; this.error = null; this.playing = false; }
    set src(url) { this.log.push(url); }
    play() { this.playing = this.ok; return this.ok ? Promise.resolve() : Promise.reject(new Error("404")); }
    pause() { this.playing = false; } load() {} removeAttribute() {}
}
class FakeSynth extends EventTarget {
    constructor(list) { super(); this.list = list; this.said = []; }
    getVoices() { return this.list; } cancel() {} speak(u) { this.said.push(u); }
}
const AZ = {lang: "az-AZ", localService: true}, NET = {lang: "az-AZ", localService: false};
const hallWork = (id, n) => ({hall: D.BUILTIN[id].hall, work: D.BUILTIN[id].works[n]});
function setup({hall, audio = new FakeAudio(), synth = null, files = [], stall}) {
    const ducks = [], toasts = [];
    const guide = G.createGuide({el, hall: () => hall, duck: on => ducks.push(on), ctx: {toast: t => toasts.push(t)}},
        {voices: Object.fromEntries(files.map(w => [w.id, G.textKey(w)])), makeAudio: () => audio, synth, stall});
    return {guide, ducks, toasts, audio};
}

test("qısaltmalar, rum rəqəmləri, tarixlər və ölçülər tələffüz üçün açılır", () => {
    for (const [from, to] of [
        ["təx. 1520 sm", "təxminən 1520 santimetr"], ["XIX əsr", "on doqquzuncu əsr"], ["XIII–XVI əsrlər", "on üçüncü-on altıncı əsrlər"],
        ["I Şah Abbas", "birinci Şah Abbas"], ["II Mehmedlə", "ikinci Mehmedlə"], ["e.ə. V əsr", "eramızdan əvvəl beşinci əsr"],
        ["26.12.2026 tarixinə", "26 dekabr 2026-cı il tarixinə"], ["3½ : 2½ hesabı", "3 yarım, 2 yarım hesabı"], ["4 : 1 hesabı", "4, 1 hesabı"],
        ["AXC-nin sədri", "Azərbaycan Xalq Cümhuriyyətinin sədri"], ["1969–1982-ci illərdə", "1969-1982-ci illərdə"], ["XIX əsr – 1924", "on doqquzuncu əsr, 1924"],
        ["77 × 53 sm", "77 vur 53 santimetr"], ["15% və s.", "15 faiz və sairə"], ["Birinci sətir\nikinci", "Birinci sətir. ikinci"],
        ["bir metr. Vİ, MİT, X", "bir metr. Vİ, MİT, X"], ["gətirib. ə. deyil", "gətirib. ə. deyil"],
    ]) assert.equal(G.spoken(from), to);
    assert.deepEqual([1911, 1906, 1919, 1920, 1910, 1940, 2000, 1900, 1503, 1990].map(G.ending), ["ci", "cı", "cu", "ci", "cu", "cı", "ci", "cü", "cü", "cı"]);
    assert.deepEqual(["IV", "IX", "X", "XX", "XXI", "VIII"].map(G.romanNth), ["dördüncü", "doqquzuncu", "onuncu", "iyirminci", "iyirmi birinci", "səkkizinci"]);
    assert.equal(G.romanNth("IIX"), "IIX");
});

test("scriptOf: ad, müəllif, dövr, izah; bütün hazır əsərlərdə açılmamış işarə qalmır", () => {
    const by = id => Object.values(D.BUILTIN).flatMap(h => h.works).find(w => w.id === id);
    assert.ok(G.scriptOf(by("painting-monalisa")).startsWith("Mona Liza. Müəllif: Leonardo da Vinçi. 1503-1519-cu illər. Dünyanın"));
    assert.match(G.scriptOf(by("sculpture-sphinx")), /təxminən eramızdan əvvəl 2558-2532-ci illər\./);
    assert.match(G.scriptOf(by("sculpture-thinker")), /1880-ci il; iri variantı 1903-1904-cü illər\./);
    assert.match(G.scriptOf(by("history-uzunhesen")), /on beşinci əsr, ölümü 1478-ci il\./);
    assert.match(G.scriptOf(by("it-turing")), /^Alan Türinq\. Riyaziyyatçı, 1912-1954-cü illər\. 1936-cı il\./);
    assert.match(G.scriptOf(by("ai-chatgpt")), /30 noyabr 2022-ci il\./);
    assert.doesNotMatch(G.scriptOf(by("demo-0")), /Nümunə əsər|Müəllif/);
    for (const [id, {works}] of Object.entries(D.BUILTIN)) if (id !== "heroes") for (const w of works) {
        const text = G.scriptOf(w);
        assert.doesNotMatch(text, /[–—«»()½№×%]|undefined|\bnull\b|\.\.|,,| il il|e\.ə|təx\.|(?<![\p{L}\p{N}])[IVX]{2,}(?![\p{L}\p{N}])/u, `${w.id}: ${text}`);
        assert.ok(G.pieces(text).every(p => p.length < 400), w.id);
        assert.equal(G.pieces(text).join(" "), text, w.id);
    }
});

test("siyahıdakı hər yazının faylı var və mətnə uyğundur", () => {
    for (const [id, key] of Object.entries(V.VOICES)) {
        const hall = Object.values(D.BUILTIN).find(h => h.works.some(w => w.id === id));
        assert.ok(hall && !hall.hall.solemn, id);
        assert.equal(key, G.textKey(hall.works.find(w => w.id === id)), `${id}: mətn dəyişib, yazı yenilənməlidir`);
        assert.ok(fs.existsSync(path.join(ROOT, "gallery/voice", hall.hall.id, `${id}.mp3`)), id);
    }
});

test("yazı və az səsi yoxdursa düymə gizlidir; heroes zalında heç vaxt görünmür", () => {
    const {hall, work} = hallWork("painting", 0);
    assert.equal(setup({hall}).guide.cardButton(work).hidden, true);
    assert.equal(setup({hall, synth: new FakeSynth([{lang: "tr-TR", localService: true}])}).guide.has(work), false, "başqa dilin səsi işlənmir");
    assert.equal(setup({hall, files: [work]}).guide.cardButton(work).hidden, false);
    assert.equal(setup({hall, files: [work]}).guide.has({...work, description: "dəyişib"}), false, "köhnə yazı yeni mətnə səslənmir");
    const own = {id: "h1", builtin: false};
    assert.equal(setup({hall: own, synth: new FakeSynth([NET])}).guide.has(work), false);
    assert.equal(setup({hall: own, synth: new FakeSynth([AZ])}).guide.has(work), true);
    const hero = hallWork("heroes", 0);
    assert.equal(setup({hall: hero.hall, files: [hero.work], synth: new FakeSynth([AZ])}).guide.cardButton(hero.work).hidden, true);
});

test("cihaz səsləri gec gələndə düymə açılır", () => {
    const {hall, work} = hallWork("painting", 0), synth = new FakeSynth([]), {guide} = setup({hall, synth}), node = guide.cardButton(work);
    assert.equal(node.hidden, true);
    synth.list = [AZ]; synth.dispatchEvent(new Event("voiceschanged"));
    assert.equal(node.hidden, false);
});

test("fayl: düymə, musiqinin zəifləməsi, bitmə və dayandırma", async () => {
    const {hall, work} = hallWork("painting", 0), {guide, ducks, audio} = setup({hall, files: [work]}), node = guide.cardButton(work);
    assert.equal(node.textContent, "▶ Dinlə");
    let how = guide.speak(work);
    assert.equal(node.textContent, "■ Dayan"); assert.deepEqual(ducks, [true]);
    assert.match(audio.log[0], new RegExp(`/gallery/voice/painting/${work.id}\\.mp3\\?v=${G.textKey(work)}$`));
    audio.dispatchEvent(new Event("ended"));
    assert.equal(await how, "ended"); assert.equal(node.textContent, "▶ Dinlə");
    how = guide.speak(work); node.click();
    assert.equal(await how, "stopped"); assert.equal(audio.playing, false);
    assert.deepEqual(ducks, [true], "qısa fasilədə musiqi titrəmir");
    await wait(800); assert.deepEqual(ducks, [true, false]);
});

test("eyni kart yenidən çəkiləndə səs davam edir, başqa kartda dayanır; destroy sözü həll edir", async () => {
    const {hall, work} = hallWork("painting", 0), other = D.BUILTIN.painting.works[1], {guide, ducks} = setup({hall, files: [work, other]});
    let how = guide.speak(work);
    assert.equal(guide.cardButton(work).textContent, "■ Dayan"); assert.equal(guide.speaking, work.id);
    guide.cardButton(other); assert.equal(await how, "stopped");
    how = guide.speak(other); guide.destroy();
    assert.equal(await how, "stopped"); assert.deepEqual(ducks, [true, false]); assert.equal(guide.has(other), false);
});

test("fayl açılmasa cihaz səsinə keçir, o da yoxdursa «failed» və bildiriş", async () => {
    const {hall, work} = hallWork("painting", 0), synth = new FakeSynth([AZ]);
    const a = setup({hall, files: [work], audio: new FakeAudio(false), synth}), how = a.guide.speak(work);
    await tick();
    for (let i = 0; i < synth.said.length; i += 1) synth.said[i].onend();
    assert.equal(await how, "ended");
    assert.equal(synth.said.map(u => u.text).join(" "), G.scriptOf(work));
    const b = setup({hall, files: [work], audio: new FakeAudio(false)}), node = b.guide.cardButton(work);
    node.click(); await tick(); await tick();
    assert.equal(b.toasts.length, 1); assert.equal(node.hidden, false, "təkrar cəhd mümkündür"); assert.equal(b.guide.speaking, null);
});

test("donmuş səs ilişmir", async () => {
    const {hall, work} = hallWork("painting", 0);
    assert.equal(await setup({hall, files: [work], stall: 20}).guide.speak(work), "failed");
});
