"use strict";

/** «Musiqi alətləri» zalı: məlumat, şəkil və səs faylları uyğundur; «Səsini dinlə» düyməsi eyni vaxtda bir səs oynadır, zalın musiqisini zəiflədib geri qaytarır. */
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {test, before, after} = require("node:test");

const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room"), GALLERY = path.join(ROOM, "gallery");
let tmp, data, photos, exhibit, listen, layout;

before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gx-instruments-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["gallery", "shared", "materials"]) {
        fs.mkdirSync(path.join(tmp, dir));
        for (const f of fs.readdirSync(path.join(ROOM, dir))) if (f.endsWith(".js")) fs.copyFileSync(path.join(ROOM, dir, f), path.join(tmp, dir, f));
    }
    const load = f => import(pathToFileURL(path.join(tmp, "gallery", f)));
    [data, photos, exhibit, listen, layout] = await Promise.all(["exhibit_instruments_data.js", "photos_instruments.js", "exhibit_instruments.js", "listen.js", "layout.js"].map(load));
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));

function webpSize(file) {
    const b = fs.readFileSync(file), kind = b.toString("latin1", 12, 16);
    if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    const n = b.readUInt32LE(21);
    return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1];
}

test("hər alətin şəkli var, ölçüsü və həcmi düzdür", () => {
    const keys = data.INSTRUMENTS.map(r => `i_${r[0]}`).sort();
    assert.deepEqual(Object.keys(photos.INSTRUMENT_PHOTOS).sort(), keys);
    assert.deepEqual(fs.readdirSync(path.join(GALLERY, "museum")).filter(f => f.startsWith("i_")).sort(), keys.map(k => `${k}.webp`));
    for (const [key, [text, license, file, size]] of Object.entries(photos.INSTRUMENT_PHOTOS)) {
        const full = path.join(GALLERY, "museum", `${key}.webp`);
        assert.deepEqual(webpSize(full), size, key);
        assert.ok(Math.max(...size) <= 1100 && fs.statSync(full).size <= 180 * 1024, key);
        assert.ok(text && file, key);
        assert.match(license, /^(CC0|CC BY(-SA)? [34]\.0|ictimai mülkiyyət)$/, key);
    }
});

test("mətnlər: 14–20 alət, 3–6 cümlə, uzun tire və kiril hərfi yoxdur", () => {
    assert.ok(data.INSTRUMENTS.length >= 14 && data.INSTRUMENTS.length <= 20);
    assert.equal(new Set(data.INSTRUMENTS.map(r => r[0])).size, data.INSTRUMENTS.length);
    for (const row of data.INSTRUMENTS) {
        const [key, wiki, title, kind, year, material, dims, width, place, text, more] = row;
        assert.equal(row.length, 11, key);
        assert.ok(wiki && title && kind && year && material, key);
        for (const s of [title, kind, year, material, dims, place, more.build, more.players, more.unesco]) assert.ok(typeof s === "string" && s.length <= 120, `${key}: ${s}`);
        assert.ok(width >= 60 && width <= 400, key);
        assert.ok(text.length >= 180 && text.length <= 700, `${key}: ${text.length}`);
        const sentences = text.split(/[.!?](?:\s|$)/).filter(Boolean).length;
        assert.ok(sentences >= 3 && sentences <= 6, `${key}: ${sentences} cümlə`);
        assert.doesNotMatch(JSON.stringify(row), /—|[а-яё]|\btest\b/i, key);
    }
});

test("səs faylları siyahı ilə eynidir, hər birinin müəllifi, açıq lisenziyası və mənbəyi var", () => {
    const keys = Object.keys(data.SOUNDS).sort(), all = data.INSTRUMENTS.map(r => r[0]);
    assert.deepEqual(fs.readdirSync(path.join(GALLERY, "sounds")).sort(), keys.map(k => `${k}.mp3`));
    for (const key of keys) {
        assert.ok(all.includes(key), key);
        const [credit, license, url, note] = data.SOUNDS[key], size = fs.statSync(path.join(GALLERY, "sounds", `${key}.mp3`)).size, seconds = size * 8 / 112000;
        assert.ok(credit && note, key);
        assert.match(license, /^(CC0|CC BY(-SA)? [34]\.0)$/, key);
        assert.match(url, /^https:\/\/(freesound\.org\/people\/|commons\.wikimedia\.org\/wiki\/File:)/, key);
        assert.ok(seconds >= 10 && seconds <= 26, `${key}: ${seconds}`);
    }
});

test("zal: ünvanlar modulun yanından qurulur, səssiz alətdə sound null-dur, hamısı divara yerləşir", () => {
    const {instrumentsHall: hall, instrumentsWorks: works} = exhibit;
    assert.equal(hall.id, "instruments");
    assert.ok(hall.id.length <= 12 && hall.title && hall.description);
    assert.equal(works.length, data.INSTRUMENTS.length);
    for (const [i, w] of works.entries()) {
        const key = data.INSTRUMENTS[i][0];
        assert.ok(w.src.endsWith(`/gallery/museum/i_${key}.webp`), w.src);
        assert.deepEqual(w.size, photos.INSTRUMENT_PHOTOS[`i_${key}`][3]);
        assert.equal(Boolean(w.sound), key in data.SOUNDS, key);
        if (w.sound) assert.ok(w.sound.src.endsWith(`/gallery/sounds/${key}.mp3`) && w.sound.licenseUrl, key);
        assert.ok(w.facts.every(([k, v]) => k && v) && w.facts.length >= 3 && w.role && w.years, key);
    }
    const plan = layout.arrange(works.map((w, i) => ({...w, id: `instruments-${i}`, ratio: w.size[1] / w.size[0]})), "hall");
    assert.ok(plan);
});

/* ---- düymə: brauzer olmadan, kiçik DOM əvəzi ilə ---- */
function fakeDom() {
    const observers = [];
    class Node extends EventTarget {
        constructor(tag) { super(); this.tag = tag; this.attrs = {}; this.kids = []; this.isConnected = true; this.hidden = false; this.textContent = ""; }
        setAttribute(k, v) { this.attrs[k] = String(v); }
        closest() { return this.hiddenParent ? {} : null; }
        click() { this.attrs.onclick(); }
    }
    const el = (spec, attrs = {}, ...kids) => {
        const n = new Node(spec);
        for (const [k, v] of Object.entries(attrs)) { if (k === "hidden") n.hidden = v; else n.attrs[k] = v; }
        n.kids = kids.flat(); if (kids.length === 1 && typeof kids[0] === "string") n.textContent = kids[0];
        return n;
    };
    globalThis.document = Object.assign(new EventTarget(), {hidden: false});
    globalThis.MutationObserver = class { constructor(fn) { this.fn = fn; } observe() { observers.push(this); } disconnect() { observers.splice(observers.indexOf(this), 1); } };
    class Audio extends EventTarget {
        constructor(src) { super(); this.src = src; this.paused = true; this.currentTime = 0; this.duration = 20; Audio.all.push(this); }
        play() { this.paused = false; return Audio.fail ? Promise.reject(new Error("x")) : Promise.resolve(); }
        pause() { this.paused = true; }
        removeAttribute() { this.src = ""; }
        load() {}
    }
    Audio.all = [];
    const ducks = [], host = {el, main: {}, duck: on => ducks.push(on), stopTour() {}};
    return {host, Audio, ducks, observers, api: listen.createListen(host, url => new Audio(url))};
}
const work = (id, sound = true) => ({id, title: id, sound: sound && {src: `/s/${id}.mp3`, credit: "a", license: "CC0", url: "https://x", label: "x", note: "n"}});
const playOf = node => node.kids.find(k => k.tag?.startsWith("button"));

test("səsi olmayan əsərdə düymə yoxdur", () => {
    const {api} = fakeDom();
    assert.equal(api.button(work("a", null)), null);
    assert.equal(api.button(null), null);
});

test("eyni vaxtda bir səs; dayandıranda, bitəndə və kart bağlananda musiqi geri qayıdır", () => {
    const {api, Audio, ducks, observers} = fakeDom();
    const a = api.button(work("a")), b = api.button(work("b"));
    playOf(a).click();
    assert.equal(api.playing, "a"); assert.deepEqual(ducks, [true]);
    Audio.all[0].dispatchEvent(new Event("playing"));
    assert.equal(playOf(a).attrs["aria-pressed"], "true"); assert.match(playOf(a).textContent, /Dayandır/);
    playOf(b).click();
    assert.equal(api.playing, "b"); assert.equal(Audio.all[0].paused, true); assert.equal(Audio.all[1].paused, false);
    assert.equal(playOf(a).attrs["aria-pressed"], "false"); assert.equal(ducks.at(-1), true);
    Audio.all[1].dispatchEvent(new Event("ended"));
    assert.equal(api.playing, null); assert.equal(ducks.at(-1), false);
    playOf(b).click(); playOf(b).click();
    assert.equal(api.playing, null); assert.equal(ducks.at(-1), false);
    playOf(a).click(); a.isConnected = false; observers[0].fn();
    assert.equal(api.playing, null); assert.equal(ducks.at(-1), false); assert.equal(observers.length, 0);
});

test("kart yenidən çəkiləndə səs davam edir, gizli səhifədə və destroy-da dayanır", () => {
    const {api, Audio, ducks} = fakeDom();
    playOf(api.button(work("a"))).click();
    Audio.all[0].currentTime = 3;
    const again = api.button(work("a"));
    assert.equal(api.playing, "a"); assert.match(playOf(again).textContent, /Dayandır/);
    document.hidden = true; document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(api.playing, null); assert.equal(ducks.at(-1), false);
    document.hidden = false; playOf(again).click(); api.destroy();
    assert.equal(api.playing, null); assert.equal(api.button(work("a")), null);
});

test("səs açılmasa anlaşılan xəbər çıxır və musiqi qayıdır", async () => {
    const {api, Audio, ducks} = fakeDom();
    Audio.fail = true;
    const node = api.button(work("a"));
    playOf(node).click();
    await new Promise(setImmediate);
    assert.equal(api.playing, null); assert.equal(ducks.at(-1), false);
    assert.match(node.kids.find(k => k.tag === "span.gx-listen-status").textContent, /Səs açılmadı/);
});
