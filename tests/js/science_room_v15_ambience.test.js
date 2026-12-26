"use strict";
// Sərgi zallarının fon musiqisi (gallery/ambience.js): hər zalın ab-havası, səviyyə həddi, seçimin saxlanması, melodiya qaydaları, düymə və susma.
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const SOURCE = fs.readFileSync(path.join(DIR, "ambience.js"), "utf8"), APP = fs.readFileSync(path.join(DIR, "app.js"), "utf8");
const TABS = JSON.parse(APP.match(/const TABS = (\[[^\]]+\]);/)[1]);
let A, tmp;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ambience-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "ambience.js"), path.join(tmp, "ambience.js"));
    A = await import(pathToFileURL(path.join(tmp, "ambience.js")).href);
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));

const store = (start = {}, broken = false) => {
    const data = {...start};
    return {data, getItem(k) { if (broken) throw new Error("gizli rejim"); return k in data ? data[k] : null; }, setItem(k, v) { if (broken) throw new Error("gizli rejim"); data[k] = String(v); }};
};

test("halls with a mood keep it; other halls follow their theme and unknown ones stay neutral", () => {
    assert.ok(TABS.length >= 4 && ["heroes", "history", "it", "demo"].every(id => TABS.includes(id)));
    // Öz yazısı olmayan zal səssizdir (app.js): yeni muzey zalları üçün yaradılan ab-hava yazılmır.
    assert.match(fs.readFileSync(path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery/app.js"), "utf8"), /music\.button\.hidden = !musicOf\(hall\)/);
    const own = TABS.filter(id => Object.hasOwn(A.PROFILES, id));
    for (const id of own) {
        const p = A.profileFor({id});
        assert.equal(p.id, id); assert.equal(p, A.PROFILES[id]);
        assert.ok(p.label && p.scale.length >= 5 && p.drone.length >= 1, id);
    }
    assert.equal(new Set(own.map(id => A.profileFor({id}))).size, own.length);
    assert.equal(A.profileFor({id: "abc", theme: "memorial"}).id, "heroes");
    assert.equal(A.profileFor({id: "abc", solemn: true, theme: "plaster"}).id, "heroes");
    assert.equal(A.profileFor({id: "abc", theme: "heritage"}).id, "history");
    assert.equal(A.profileFor({id: "abc", theme: "tech"}).id, "it");
    assert.equal(A.profileFor({id: "abc", theme: "plaster"}).id, "demo");
    assert.equal(A.profileFor({id: "constructor"}).id, "demo");
    assert.equal(A.profileFor(null).id, "demo"); assert.equal(A.profileFor("heroes").id, "heroes");
});

test("music is off by default and the choice survives only as an explicit «on»", () => {
    assert.equal(A.readChoice(store()), false);
    assert.equal(A.readChoice(store({[A.MUSIC_KEY]: "0"})), false);
    assert.equal(A.readChoice(store({[A.MUSIC_KEY]: "true"})), false);
    assert.equal(A.readChoice(store({}, true)), false, "storage xətası = bağlı");
    assert.equal(A.readChoice(undefined), false);
    const s = store();
    assert.equal(A.writeChoice(s, true), true); assert.equal(s.data[A.MUSIC_KEY], "1"); assert.equal(A.readChoice(s), true);
    A.writeChoice(s, false); assert.equal(s.data[A.MUSIC_KEY], "0"); assert.equal(A.readChoice(s), false);
    assert.equal(A.writeChoice(store({}, true), true), false);
    assert.notEqual(A.MUSIC_KEY, "ems-lab-sound");
});

test("music never starts by itself: a stored «on» still waits for a gesture; pause, hidden tab, mute and teardown silence it", () => {
    assert.equal(A.shouldPlay({on: true, armed: false}), false);
    assert.equal(A.shouldPlay({on: false, armed: true}), false);
    assert.equal(A.shouldPlay({on: true, armed: true}), true);
    for (const stop of ["paused", "hidden", "muted", "dead"]) assert.equal(A.shouldPlay({on: true, armed: true, [stop]: true}), false, stop);
    assert.equal(A.labelOf(true), "Musiqi: açıq"); assert.equal(A.labelOf(false), "Musiqi: bağlı");
});

test("level never exceeds the small cap, which stays well below the effects level", () => {
    assert.ok(A.MUSIC_CAP >= 0.2 && A.MUSIC_CAP <= 0.55 / 2, "effektlərin ümumi səviyyəsi 0.55-dir");
    for (const [id, p] of Object.entries(A.PROFILES)) {
        assert.ok(A.levelOf(p) > 0 && A.levelOf(p) <= A.MUSIC_CAP, id);
        assert.ok(p.note.peak <= 0.5 && p.drone.every(d => d.gain > 0 && d.gain <= 0.5), id);
        assert.ok(p.drone.reduce((sum, d) => sum + d.gain, 0) <= 1.0001, `${id}: dəm cəmi`);
        assert.ok(p.echo.feedback < 0.6 && p.echo.mix <= 0.5 && p.echo.time > 0 && p.echo.time < 1.5, `${id}: əks-səda sönməlidir`);
        for (const ev of A.planNotes(p, 7, 200)) assert.ok(ev.peak > 0 && ev.peak <= p.note.peak, id);
    }
    assert.equal(A.levelOf({level: 5}), A.MUSIC_CAP); assert.equal(A.levelOf({level: -1}), 0); assert.equal(A.levelOf(null), 0); assert.equal(A.levelOf({level: "x"}), 0);
    assert.ok(A.levelOf(A.PROFILES.demo) < A.levelOf(A.PROFILES.heroes));
});

test("fades: about 1.5 s, near-instant but click-free with reduced motion", () => {
    assert.equal(A.fadeTime(false), A.FADE); assert.equal(A.FADE, 1.5);
    assert.ok(A.fadeTime(true) > 0 && A.fadeTime(true) <= 0.1);
});

test("scale maths: degrees wrap across octaves and frequencies follow equal temperament", () => {
    const shur = A.PROFILES.heroes.scale;
    assert.equal(A.centsOf(shur, 0), 0); assert.equal(A.centsOf(shur, 7), 1200); assert.equal(A.centsOf(shur, -1), -200); assert.equal(A.centsOf(shur, -7), -1200); assert.equal(A.centsOf(shur, 9), 1500);
    assert.equal(shur[2], 300, "xatirə zalı minor rəngdədir");
    assert.equal(A.PROFILES.history.scale[2], 400);
    assert.ok(Math.abs(A.freqOf(220, 1200) - 440) < 1e-9); assert.ok(Math.abs(A.freqOf(440, -1200) - 220) < 1e-9); assert.ok(Math.abs(A.freqOf(440, 700) - 659.2551) < 1e-3);
    for (const p of Object.values(A.PROFILES)) {
        assert.equal(p.scale[0], 0); assert.ok(p.scale.every((c, i) => c >= 0 && c < 1200 && (!i || c > p.scale[i - 1])), p.id);
        for (const d of p.drone) { const f = A.freqOf(p.root, d.cents); assert.ok(f >= 60 && f <= 600, `${p.id}: dəm ${f}`); }
    }
});

test("melody: deterministic, in range, gentle to the ear, returns to the tonic and breathes", () => {
    for (const [id, p] of Object.entries(A.PROFILES)) {
        const plan = A.planNotes(p, 42, 240);
        assert.deepEqual(A.planNotes(p, 42, 240), plan, id);
        assert.notDeepEqual(A.planNotes(p, 43, 240).map(e => e.degree), plan.map(e => e.degree), id);
        assert.equal(plan[0].at, 0);
        const least = p.grid || p.gap[0];
        plan.forEach((ev, i) => {
            assert.ok(ev.degree >= p.span[0] && ev.degree <= p.span[1], `${id}: pillə ${ev.degree}`);
            assert.ok(ev.freq >= 110 && ev.freq <= 1500, `${id}: ${ev.freq} Hs`);
            assert.ok(Math.abs(ev.freq - A.freqOf(p.root, ev.cents)) < 1e-9);
            assert.ok(ev.gap >= least - 1e-9, `${id}: fasilə ${ev.gap}`);
            if (i) { assert.ok(Math.abs(plan[i].at - plan[i - 1].at - plan[i - 1].gap) < 1e-9); assert.ok(Math.abs(ev.degree - plan[i - 1].degree) <= Math.max(2, Math.abs(plan[i - 1].degree)), `${id}: sıçrayış`); }
            if ((i + 1) % p.phrase === 0) { assert.equal(ev.degree, 0, `${id}: ifadə tonikada bitir`); assert.ok(ev.gap >= least + p.rest - 1e-9, `${id}: nəfəs`); }
        });
        if (p.grid) for (const ev of plan) assert.ok(Math.abs(ev.at / p.grid - Math.round(ev.at / p.grid)) < 1e-6, `${id}: bərabər addım`);
    }
});

test("moods differ as asked: memorial is the slowest and sparsest, the IT hall the lightest", () => {
    const pace = id => { const plan = A.planNotes(A.PROFILES[id], 5, 300); return plan.at(-1).at / plan.length; };
    assert.ok(pace("heroes") >= 6, "xatirə zalında səslər arasında ən azı ~6 san");
    assert.ok(pace("heroes") > pace("history") * 1.8 && pace("history") > pace("it") * 1.5);
    const h = A.PROFILES.heroes, falls = A.planNotes(h, 9, 400).filter((e, i, all) => i && e.degree < all[i - 1].degree).length;
    assert.ok(h.fall > 0.55 && falls > 180, "xatirə melodiyası əsasən enir");
    assert.ok(h.note.attack >= 1 && h.note.release >= 5 && h.echo.feedback >= 0.5, "yumşaq başlanğıc, uzun sönmə");
    assert.ok(A.PROFILES.it.grid > 0 && A.PROFILES.it.note.release < 2 && A.PROFILES.it.root > A.PROFILES.history.root && A.PROFILES.history.root > h.root);
    assert.ok(h.bright < A.PROFILES.history.bright && A.PROFILES.history.bright < A.PROFILES.it.bright);
});

test("module rules: the generated mood uses no files or addresses, no HTML strings, small enough; app wiring is in place", () => {
    assert.doesNotMatch(SOURCE, /innerHTML|insertAdjacentHTML|\beval\(|https?:\/\/|new Audio|createMediaElementSource|\.(ogg|mp3|wav)\b/);
    assert.doesNotMatch(SOURCE, /^import /m, "ambience.js asılılıqsızdır (el app.js-dən verilir)");
    assert.ok(SOURCE.split("\n").length <= 600);
    assert.ok(!fs.existsSync(path.join(DIR, "audio")), "səs faylı koda əlavə olunmur: zalın öz yazısı serverdən gəlir (track.js)");
    for (const piece of ['from "./ambience.js"', "music.button", "music.watch(root)", "music.setHall(", "createTracks()", "music.setPaused(", "music.destroy()"]) assert.ok(APP.includes(piece), piece);
    assert.match(SOURCE, /"aria-pressed"/); assert.match(SOURCE, /visibilitychange/);
});

test("controller in a fake page: silent until the button is pressed, remembers the choice, waits for a gesture, cross-fades and leaves nothing behind", async t => {
    const ctxs = [], timers = new Set();
    const param = () => ({value: 0, setValueAtTime() {}, linearRampToValueAtTime(v) { this.value = v; }, setTargetAtTime() {}, cancelScheduledValues() {}});
    class FakeNode { constructor(ac) { this.ac = ac; this.gain = param(); this.frequency = param(); this.detune = param(); this.Q = param(); this.delayTime = param(); this.threshold = param(); this.ratio = param(); this.attack = param(); } connect() {} disconnect() {} }
    class FakeOsc extends FakeNode { start() { this.ac.running.add(this); } stop() { this.ac.running.delete(this); } }
    class FakeAC {
        constructor() { this.state = "suspended"; this.currentTime = 0; this.destination = {}; this.running = new Set(); this.gains = []; ctxs.push(this); }
        createGain() { const n = new FakeNode(this); this.gains.push(n); return n; }
        createBiquadFilter() { return new FakeNode(this); } createDelay() { return new FakeNode(this); } createDynamicsCompressor() { return new FakeNode(this); }
        createOscillator() { return new FakeOsc(this); }
        resume() { this.state = "running"; return Promise.resolve(); } suspend() { this.state = "suspended"; return Promise.resolve(); } close() { this.state = "closed"; return Promise.resolve(); }
    }
    const target = () => { const map = new Map(); return {addEventListener(n, f) { map.set(n, f); }, removeEventListener(n, f) { if (map.get(n) === f) map.delete(n); }, fire(n, e = {}) { map.get(n)?.(e); }, count: () => map.size}; };
    const doc = Object.assign(target(), {hidden: false}), saved = store();
    const real = {window: globalThis.window, document: globalThis.document, localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"), setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout};
    let nextId = 1;
    const later = fn => { const id = {id: nextId++, fn}; timers.add(id); return id; }, forget = id => timers.delete(id);
    const flush = () => { for (const id of [...timers]) if (id.once) { timers.delete(id); id.fn(); } };
    globalThis.window = {AudioContext: FakeAC}; globalThis.document = doc;
    Object.defineProperty(globalThis, "localStorage", {value: saved, configurable: true, writable: true});
    globalThis.setInterval = later; globalThis.clearInterval = forget; globalThis.clearTimeout = forget;
    globalThis.setTimeout = fn => { const id = later(fn); id.once = true; return id; };
    t.after(() => { globalThis.window = real.window; globalThis.document = real.document; if (real.localStorage) Object.defineProperty(globalThis, "localStorage", real.localStorage); else delete globalThis.localStorage; Object.assign(globalThis, {setInterval: real.setInterval, clearInterval: real.clearInterval, setTimeout: real.setTimeout, clearTimeout: real.clearTimeout}); });

    const el = (spec, attrs) => { const attr = {}; return {spec, title: "", textContent: "", click: attrs.onclick, setAttribute(k, v) { attr[k] = v; }, getAttribute: k => attr[k], contains(x) { return x === this; }}; };
    const listeners = new Set(), sound = {enabled: true, setEnabled(v) { this.enabled = v; listeners.forEach(fn => fn(v)); }, onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }};
    const root = target();

    // 1) İlk dəfə: bağlıdır, zalda gəzmək və zal dəyişmək heç nə başlatmır, AudioContext belə yaranmır.
    let m = A.createAmbience({el, calm: false, sound});
    assert.equal(m.button.spec, "button.gx-btn.gx-music"); assert.equal(m.button.textContent, "Musiqi: bağlı"); assert.equal(m.button.getAttribute("aria-pressed"), "false");
    m.watch(root); assert.equal(root.count(), 0, "seçim bağlıdırsa jest gözlənilmir");
    m.setHall({id: "heroes"}); m.setHall({id: "it"});
    assert.equal(ctxs.length, 0); assert.equal(m.playing, false); assert.equal(m.on, false);

    // 2) Düymə basılır: səslənir, seçim yazılır, səviyyə həddi aşmır.
    m.setHall({id: "heroes"}); m.button.click();
    assert.equal(m.on, true); assert.equal(m.playing, true); assert.equal(saved.data[A.MUSIC_KEY], "1");
    assert.equal(m.button.textContent, "Musiqi: açıq"); assert.equal(m.button.getAttribute("aria-pressed"), "true"); assert.match(m.button.title, /kədərli/);
    assert.equal(ctxs.length, 1); assert.equal(ctxs[0].state, "running"); assert.ok(ctxs[0].running.size >= 7, "dəm səslənir");
    assert.ok(ctxs[0].gains.some(g => g.gain.value === A.levelOf(A.PROFILES.heroes)));
    const heroesOscs = new Set(ctxs[0].running);

    // 3) Zal dəyişir: köhnə səs sönüb təmizlənir, yenisi qalır; eyni zal yenidən çəkiləndə musiqi yenidən başlamır.
    m.setHall({id: "history"}); assert.equal(m.playing, true); assert.match(m.button.title, /isti/);
    flush();
    assert.ok([...heroesOscs].every(o => !ctxs[0].running.has(o)), "köhnə zalın osilyatorları dayanıb");
    const historyOscs = new Set(ctxs[0].running); assert.ok(historyOscs.size >= 7);
    m.setHall({id: "history"}); flush(); assert.deepEqual(new Set(ctxs[0].running), historyOscs);

    // 4) Fasilə, gizli vərəq və ümumi səsin bağlanması susdurur; qayıdanda davam edir.
    const silent = why => { flush(); assert.equal(m.playing, false, why); assert.equal(ctxs[0].running.size, 0, why); assert.equal(timers.size, 0, why); assert.equal(ctxs[0].state, "suspended", why); };
    m.setPaused(true); silent("fasilə"); m.setPaused(false); assert.equal(m.playing, true);
    doc.hidden = true; doc.fire("visibilitychange"); silent("gizli vərəq"); doc.hidden = false; doc.fire("visibilitychange"); assert.equal(m.playing, true);
    sound.enabled = false; listeners.forEach(fn => fn(false)); silent("səs bağlıdır"); assert.equal(m.button.textContent, "Musiqi: bağlı"); assert.equal(m.on, true);
    assert.equal(m.button.textContent, "Musiqi: bağlı", "eşidilmirsə «açıq» yazılmır"); assert.equal(m.button.getAttribute("aria-pressed"), "false");
    sound.enabled = true; listeners.forEach(fn => fn(true)); assert.equal(m.playing, true);

    // 4a) Ümumi səs bağlı ikən «Musiqi» basılır: seçim əvvəldən açıq olsa da, bağlı olsa da — səs də açılır və musiqi gəlir.
    for (const before of [true, false]) {
        if (!before) m.button.click();
        assert.equal(m.on, before);
        sound.setEnabled(false); flush(); assert.equal(m.playing, false);
        m.button.click();
        assert.equal(sound.enabled, true); assert.equal(m.on, true); assert.equal(m.playing, true); assert.equal(m.button.textContent, "Musiqi: açıq"); assert.equal(saved.data[A.MUSIC_KEY], "1");
    }
    m.button.click(); assert.equal(m.on, false); assert.equal(sound.enabled, true, "musiqini bağlamaq ümumi səsi bağlamır"); m.button.click(); flush();

    // 5) Bağlananda: heç nə qalmır.
    m.destroy();
    assert.equal(ctxs[0].state, "closed"); assert.equal(ctxs[0].running.size, 0); assert.equal(timers.size, 0); assert.equal(doc.count(), 0); assert.equal(listeners.size, 0);

    // 6) Yeni açılış, seçim «açıq» qalıb: yenə də özü başlamır — yalnız zaldakı ilk toxunuşdan sonra.
    m = A.createAmbience({el, calm: true, sound});
    assert.equal(m.on, true); assert.equal(m.button.getAttribute("aria-pressed"), "true");
    m.watch(root); m.setHall({id: "it"});
    assert.equal(ctxs.length, 1, "jestsiz AudioContext yaranmır"); assert.equal(m.playing, false); assert.equal(root.count(), 3);
    root.fire("pointerup", {target: m.button}); assert.equal(m.playing, false, "düymənin öz basılışı jest sayılmır — onu toggle həll edir");
    root.fire("pointerup", {target: {}});
    assert.equal(m.playing, true); assert.equal(ctxs.length, 2); assert.ok(ctxs[1].running.size >= 6);
    root.fire("keydown", {target: {}}); assert.equal(root.count(), 0, "jest dinləyiciləri yığışdırılır");

    // 7) Bağlamaq: sönür, seçim «bağlı» yazılır.
    m.button.click(); flush();
    assert.equal(m.on, false); assert.equal(m.playing, false); assert.equal(saved.data[A.MUSIC_KEY], "0"); assert.equal(ctxs[1].running.size, 0); assert.equal(timers.size, 0);
    m.destroy(); assert.equal(ctxs[1].state, "closed"); assert.equal(doc.count(), 0);
});
