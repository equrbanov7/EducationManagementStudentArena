"use strict";
// Laboratoriya otağı (2026-12-04): dəhliz / qapılar / otaq görünüşü, dərin keçid, «Yeni tabda aç» və
// DOM təcrübələri (İT laboratoriyası) üçün qabıq dəstəyi. room.js + room_lobby.js ƏSL DOM-da (jsdom) işə düşür;
// panel şablonu science_room_helper.renderPanel ilə HTML-ə çevrilir, təcrübə modulları isə kiçik stub-lardır.

const {test, before, after, afterEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOM, renderPanel, copyTree} = require("./science_room_helper");

let tmp, base, shell;
const windows = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const DOM_STUB = `
export default {
    id: "it_lan", title: "İlk ofis şəbəkəsi", goal: "Kommutatoru quraşdırın və ping ilə yoxlayın.",
    renderer: "dom", layout: "wide", exports: false,
    tasks: [{id: "mount", text: "Kommutatoru rack-ə quraşdırın"}, {id: "ping", text: "PC1-dən PC2-yə ping atın"}],
    mount(ctx) {
        const log = globalThis.__labLog;
        log.ctx = ctx;
        const term = document.createElement("div");
        term.tabIndex = 0; term.dataset.term = "1";
        ctx.viewport.append(term);
        return {save: () => ({ok: 1}), reset() { log.resets++; }, destroy() { log.destroyed++; }, onPause(p) { log.paused = p; }};
    },
};`;
const THREE_STUB = `
export default {
    id: "pendulum", title: "Rəqqas", goal: "Periodu ölçün.", renderer: "three",
    mount(ctx) {
        const log = globalThis.__labLog;
        const knob = document.createElement("div");
        knob.tabIndex = 0; knob.dataset.knob = "1";
        ctx.viewport.append(knob);
        return {save: () => ({}), reset() { log.resets++; }, destroy() {}};
    },
};`;

before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "science-lobby-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit"));
    for (const file of fs.readdirSync(ROOM).filter(f => /^room.*\.js$/.test(f))) fs.copyFileSync(path.join(ROOM, file), path.join(tmp, file));
    fs.cpSync(path.join(ROOM, "shared"), path.join(tmp, "shared"), {recursive: true});
    fs.mkdirSync(path.join(tmp, "stubs"));
    fs.writeFileSync(path.join(tmp, "stubs/dom_lab.js"), DOM_STUB);
    fs.writeFileSync(path.join(tmp, "stubs/three_lab.js"), THREE_STUB);
    fs.writeFileSync(path.join(tmp, "stubs/three.js"), "export const REVISION = 'stub';");
    base = pathToFileURL(tmp).href + "/";
    install(new JSDOM("<!doctype html><body></body>"));
    shell = await import(base + "room.js");
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
afterEach(() => { while (windows.length) windows.pop().close(); });

function install(dom) {
    global.window = dom.window;
    global.document = dom.window.document;
    global.requestAnimationFrame = fn => setTimeout(fn, 0);
    dom.window.requestAnimationFrame = global.requestAnimationFrame;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.CSS = dom.window.CSS || {escape: value => String(value).replace(/[^\w-]/g, "\\$&")};   // jsdom-da CSS.escape yoxdur
    dom.window.HTMLCanvasElement.prototype.getContext = () => null;
}

/** Yeni səhifə + qurulmuş qabıq. reduced: prefers-reduced-motion; attrs: kök elementin data-atributları. */
async function mount({reduced = true, attrs = {}, autosaves = []} = {}) {
    const dom = new JSDOM(`<!doctype html><body>${renderPanel(base)}</body>`, {url: "https://lab.test/accounts/profile/?section=science-room"});
    windows.push(dom.window);
    install(dom);
    dom.window.matchMedia = () => ({matches: reduced});
    dom.window.HTMLDialogElement.prototype.showModal = function () { globalThis.__labLog.dialogs++; this.setAttribute("open", ""); };
    globalThis.__labLog = {resets: 0, destroyed: 0, dialogs: 0, posts: [], ctx: null};
    global.fetch = async (url, init = {}) => {
        if (init.method === "POST") globalThis.__labLog.posts.push(JSON.parse(init.body));
        const body = String(url).includes("experiment=") ? {autosave: null} : {saves: [], autosaves};
        return {ok: true, status: 200, json: async () => body};
    };
    const root = document.querySelector("[data-science-room]");
    root.dataset.pageUrl = "/accounts/profile/lab/";
    root.dataset.threeUrl = base + "stubs/three.js";
    Object.entries(attrs).forEach(([key, value]) => { root.dataset[key] = value; });
    // Təcrübə modulları: İT ssenarisi və bir klassik təcrübə stub-la əvəzlənir (kətan jsdom-da yoxdur).
    root.querySelector('[data-experiment="it_lan"] [data-open]').dataset.src = base + "stubs/dom_lab.js";
    root.querySelector('[data-experiment="pendulum"] [data-open]').dataset.src = base + "stubs/three_lab.js";
    shell.setupRoom(root);
    await sleep(20);
    const $ = sel => root.querySelector(sel);
    const visibleCards = () => [...root.querySelectorAll(".sr-card")].filter(card => !card.hidden);
    const links = () => [...root.querySelectorAll("[data-newtab]")].map(a => a.getAttribute("href"));
    const key = (target, k) => target.dispatchEvent(new dom.window.KeyboardEvent("keydown", {key: k, bubbles: true, cancelable: true}));
    const openCard = async id => {
        $(`[data-experiment="${id}"] [data-open]`).click();
        for (let i = 0; i < 100 && $("[data-work]").hidden; i++) await sleep(10);
        assert.equal($("[data-work]").hidden, false, id + " açılmadı: " + $("[data-feedback]").textContent);
    };
    return {dom, root, $, visibleCards, links, key, openCard};
}

test("corridor: doors grouped into wings with experiment counts and summed task progress; cards stay hidden", async () => {
    const {root, $} = await mount({autosaves: [
        {experiment: "pendulum", tasks_done: 3}, {experiment: "circuit", tasks_done: 2}, {experiment: "it_lan", tasks_done: 99},
    ]});
    const doors = [...root.querySelectorAll("[data-door]")];
    assert.deepEqual(doors.map(d => d.dataset.door), ["physics", "chemistry", "mathematics", "biology", "astronomy", "ecology", "medicine", "agro", "it", "code", "ctf", "engineering", "robotics", "ai", "linguistics", "design", "architecture", "history", "philosophy", "literature", "economics", "psychology", "detective", "tourism", "business", "politics", "social"]);
    // İstiqamətlər: hər qapı bir bölmədədir, bölmənin adı var, sıranın sütun sayı qapı sayına bərabərdir.
    const wings = [...root.querySelectorAll("[data-wing]")];
    assert.deepEqual(wings.map(w => w.querySelectorAll("[data-door]").length), [8, 6, 6, 7]);
    for (const w of wings) {
        assert.ok(w.querySelector("h3").textContent.trim());
        assert.equal(Number(w.querySelector("ol").dataset.count), w.querySelectorAll("[data-door]").length);
    }
    assert.ok(doors.every(d => d.tagName === "BUTTON" && d.type === "button"), "qapılar düymədir");
    const physics = $('[data-door="physics"]');
    assert.equal(physics.querySelector("[data-door-count]").textContent, "11 təcrübə");
    assert.equal(physics.querySelector("[data-door-progress] b").textContent, "5/65 tapşırıq");
    // tasks_done kartın öz cəmini aşa bilməz (köhnə saxlamalar): it_lan üçün 99 yox, kartdakı data-task-total sayılır.
    const it = $('[data-door="it"]'), itCards = [...root.querySelectorAll('.sr-card[data-subject="it"]')];
    const itTotal = itCards.reduce((sum, card) => sum + Number(card.dataset.taskTotal || 0), 0); // sərgi zalı kartının tapşırığı yoxdur
    const lanTotal = Number($('[data-experiment="it_lan"]').dataset.taskTotal);
    assert.equal(it.querySelector("[data-door-progress] b").textContent, `${lanTotal}/${itTotal} tapşırıq`);
    assert.equal(it.querySelector("[data-door-count]").textContent, `${root.querySelectorAll('.sr-card[data-subject="it"]').length} təcrübə`);
    assert.equal($("[data-cards]").hidden, true);
    assert.equal($("[data-room-head]").hidden, true);
    assert.equal($("[data-lobby]").hidden, false);
    assert.equal(root.querySelectorAll("[data-filter]").length, 0, "fənn çipləri qapılarla əvəz olunub");
});

test("door → room: only that subject's cards, room header, announcement, links; back returns focus to the door", async () => {
    const {root, $, visibleCards, links} = await mount();
    $('[data-door="chemistry"]').click();
    assert.equal($("[data-lobby]").hidden, true);
    assert.equal($("[data-room-head]").hidden, false);
    assert.equal($("[data-room-head]").dataset.subject, "chemistry");
    assert.equal($("[data-room-title]").textContent, "Kimya laboratoriyası");
    assert.equal($("[data-room-number]").textContent, "Otaq 102");
    assert.equal(document.activeElement, $("[data-room-title]"));
    assert.equal(visibleCards().length, 9);
    assert.ok(visibleCards().every(card => card.dataset.subject === "chemistry"));
    assert.equal($("[data-room-count]").textContent, "9 təcrübə");
    assert.deepEqual([...new Set(links())], ["/accounts/profile/lab/?room=chemistry"]);
    assert.equal(links().length, 3, "dəhliz, otaq və təcrübə başlığında «Yeni tabda aç»");
    for (const a of root.querySelectorAll("[data-newtab]")) assert.deepEqual([a.tagName, a.target, a.rel, a.hidden], ["A", "_blank", "noopener", false]);
    await sleep(60);
    assert.equal($("[data-lobby-announce]").textContent, "Kimya laboratoriyasına daxil oldunuz");
    // Qapıların hamısı yerindədir (otaq başlığının doldurulması dəhlizin DOM-una toxunmur).
    assert.equal(root.querySelectorAll(".sr-door [data-door]").length, 27);

    $("[data-room-search]").value = "titr";
    $("[data-room-search]").dispatchEvent(new window.Event("input"));
    assert.deepEqual(visibleCards().map(card => card.dataset.experiment), ["titration"]);

    $("[data-leave]").click();
    assert.equal($("[data-lobby]").hidden, false);
    assert.equal($("[data-room-head]").hidden, true);
    assert.equal($("[data-cards]").hidden, true);
    assert.equal(document.activeElement, $('[data-door="chemistry"]'));
    assert.deepEqual([...new Set(links())], ["/accounts/profile/lab/"]);
    await sleep(60);
    assert.equal($("[data-lobby-announce]").textContent, "Dəhlizə qayıtdınız");
});

test("animated entry: the door swings open first, the room appears after the transition; back closes it again", async () => {
    const {$, visibleCards} = await mount({reduced: false});
    const door = $('[data-door="biology"]'), cell = door.closest(".sr-door"), stage = $("[data-lobby-stage]");
    door.click();
    assert.ok(cell.classList.contains("is-open") && stage.classList.contains("is-entering"));
    assert.equal($("[data-room-head]").hidden, true, "keçid bitənə qədər dəhliz görünür");
    $('[data-door="physics"]').click();            // animasiya zamanı ikinci klik nəzərə alınmır
    await sleep(900);
    assert.equal($("[data-room-head]").hidden, false);
    assert.equal($("[data-room-title]").textContent, "Biologiya laboratoriyası");
    assert.ok(!cell.classList.contains("is-open") && !stage.classList.contains("is-entering"));
    assert.ok(visibleCards().every(card => card.dataset.subject === "biology"));
    $("[data-leave]").click();
    await sleep(260);
    assert.equal($("[data-lobby]").hidden, false);
    assert.ok(stage.classList.contains("is-returning"));
    await sleep(700);
    assert.ok(!cell.classList.contains("is-open") && !stage.classList.contains("is-returning"));
    assert.equal(document.activeElement, door);
});

test("corridor search: a flat result list from all rooms replaces the doors; arrow keys walk the doors", async () => {
    const {$, visibleCards, key} = await mount();
    const search = $("[data-search]");
    search.value = "orbit";
    search.dispatchEvent(new window.Event("input"));
    assert.equal($("[data-lobby-stage]").hidden, true);
    assert.equal($("[data-cards]").hidden, false);
    assert.deepEqual(visibleCards().map(card => card.dataset.experiment).sort(), ["kepler", "moonphase", "seasons", "transit"]);
    assert.equal($("[data-count]").textContent, "4 təcrübə");
    search.value = "qqqqzzz";
    search.dispatchEvent(new window.Event("input"));
    assert.equal($("[data-empty]").hidden, false);
    key(search, "Escape");
    assert.equal(search.value, "");
    assert.equal($("[data-lobby-stage]").hidden, false);
    assert.equal($("[data-cards]").hidden, true);
    assert.equal($("[data-empty]").hidden, true);
    $('[data-door="physics"]').focus();
    key($('[data-door="physics"]'), "ArrowRight");
    assert.equal(document.activeElement, $('[data-door="chemistry"]'));
    key($('[data-door="chemistry"]'), "ArrowLeft");
    key($('[data-door="physics"]'), "ArrowLeft");
    assert.equal(document.activeElement, $('[data-door="social"]'));
});

test("deep link: room only → that room; unknown values → corridor", async () => {
    const room = await mount({attrs: {initialRoom: "astronomy"}});
    assert.equal(room.$("[data-room-title]").textContent, "Yer və kosmos laboratoriyası");
    assert.equal(room.visibleCards().length, 4);
    assert.equal(room.$("[data-work]").hidden, true);
    const unknown = await mount({attrs: {initialRoom: "alchemy", initialOpen: "nope"}});
    assert.equal(unknown.$("[data-lobby]").hidden, false);
    assert.equal(unknown.$("[data-room-head]").hidden, true);
    assert.equal(unknown.$("[data-work]").hidden, true);
});

test("deep link with open=: the DOM experiment mounts in a wide stage (no canvas, no export, no speed)", async () => {
    const {root, $, links} = await mount({attrs: {initialOpen: "it_lan"}});
    for (let i = 0; i < 100 && $("[data-work]").hidden; i++) await sleep(10);
    const work = $("[data-work]"), log = globalThis.__labLog;
    assert.equal(work.hidden, false);
    assert.deepEqual([work.dataset.layout, work.dataset.renderer, work.dataset.subject], ["wide", "dom", "it"]);
    assert.equal($("[data-stage] canvas"), null);
    const viewport = $("[data-stage] > .sr-dom");
    assert.ok(viewport, "DOM təcrübəsinin qutusu");
    assert.equal(log.ctx.stage, null);
    assert.equal(log.ctx.viewport, viewport);
    assert.equal(viewport.children.length, 1, "qutu yalnız təcrübənin öz DOM-unu saxlayır");
    assert.ok($("[data-stage] [data-toasts]") && $("[data-lab] > [data-hint]"), "bildiriş / ipucu qatları yerindədir");
    assert.equal($("[data-speed]").hidden, true);
    assert.equal($("[data-export]").hidden, true);
    for (const sel of ["[data-play]", "[data-reset]", "[data-save]", "[data-fullscreen]", "[data-sound]"]) assert.equal($(sel).hidden, false, sel);
    assert.equal($("[data-task-pill-label]").textContent, "0/2 tapşırıq");
    assert.deepEqual([...new Set(links())], ["/accounts/profile/lab/?room=it&open=it_lan"]);
    // ctx.complete tapşırığı sayır və avtomatik saxlamaya düşür.
    log.ctx.complete("ping");
    assert.equal($("[data-task-pill-label]").textContent, "1/2 tapşırıq");

    // Geri: təcrübə sökülür, İT otağının kartları görünür.
    $("[data-back]").click();
    for (let i = 0; i < 100 && !work.hidden; i++) await sleep(10);
    assert.equal(log.destroyed, 1);
    assert.equal($("[data-stage] .sr-dom"), null);
    assert.equal(work.dataset.layout, undefined);
    assert.equal($("[data-room-title]").textContent, "İT laboratoriyası");
    assert.equal($("[data-catalog]").hidden, false);
    assert.deepEqual([...new Set(links())], ["/accounts/profile/lab/?room=it"]);
    assert.deepEqual(log.posts.at(-1)?.state.tasks, ["ping"]);
    // Klassik təcrübədə sürət və ixrac geri qayıdır.
    $("[data-leave]").click();
    $('[data-door="physics"]').click();
    $('[data-experiment="pendulum"] [data-open]').click();
    for (let i = 0; i < 100 && work.hidden; i++) await sleep(10);
    assert.deepEqual([$("[data-speed]").hidden, $("[data-export]").hidden, work.dataset.layout], [false, false, undefined]);
    assert.equal(root.querySelectorAll("[data-stage] .sr-dom").length, 0);
});

test("shortcuts never fire while focus is inside a DOM experiment's stage; toolbar / body still work", async () => {
    const {$, key, openCard} = await mount();
    $('[data-door="it"]').click();
    await openCard("it_lan");
    const log = globalThis.__labLog, term = $("[data-stage] [data-term]"), play = $("[data-play]");
    term.focus();
    for (const k of [" ", "s", "S", "r", "f", "m"]) key(term, k);
    assert.equal(play.getAttribute("aria-pressed"), "false", "boşluq fasilə vermir");
    assert.deepEqual([log.resets, log.dialogs], [0, 0], "«r» sıfırlamır, «s» saxlama pəncərəsini açmır");
    // Fokus alət panelində və ya səhifənin özündə: qısayollar işləyir.
    key($("[data-title]"), "r");
    assert.equal(log.resets, 1);
    key(document.body, " ");
    assert.equal(play.getAttribute("aria-pressed"), "true");
    assert.equal(log.paused, true);
    key(document.body, "s");
    assert.equal(log.dialogs, 1);
});

test("classic (non-DOM) experiments keep their stage shortcuts", async () => {
    const {$, key, openCard} = await mount();
    $('[data-door="physics"]').click();
    await openCard("pendulum");
    const knob = $("[data-stage] [data-knob]");
    knob.focus();
    key(knob, "r");
    assert.equal(globalThis.__labLog.resets, 1);
    key(knob, " ");
    assert.equal($("[data-play]").getAttribute("aria-pressed"), "true");
});

test("opening from the corridor search remembers the card's room; «Yeni tabda aç» inside an experiment saves and returns", async () => {
    const {$, openCard, links} = await mount();
    $("[data-search]").value = "ofis";
    $("[data-search]").dispatchEvent(new window.Event("input"));
    await openCard("it_lan");
    assert.equal(links()[0], "/accounts/profile/lab/?room=it&open=it_lan");
    globalThis.__labLog.ctx.changed();
    const link = $("[data-work] [data-newtab]");
    link.addEventListener("click", e => e.preventDefault());       // jsdom naviqasiya etmir
    link.click();
    for (let i = 0; i < 100 && !$("[data-work]").hidden; i++) await sleep(10);
    assert.equal($("[data-work]").hidden, true, "bu tabda təcrübə bağlanır — iş yeni tabda davam edir");
    assert.equal($("[data-room-title]").textContent, "İT laboratoriyası");
    const post = globalThis.__labLog.posts.at(-1);
    assert.deepEqual([post.experiment, post.autosave, post.state.data], ["it_lan", true, {ok: 1}]);
});

test("standalone page: «Yeni tabda aç» is hidden and the address bar follows the room / experiment", async () => {
    const {root, $, openCard} = await mount({attrs: {standalone: "1"}});
    assert.ok([...root.querySelectorAll("[data-newtab]")].every(a => a.hidden));
    $('[data-door="mathematics"]').click();
    assert.equal(window.location.pathname + window.location.search, "/accounts/profile/lab/?room=mathematics");
    $("[data-leave]").click();
    $('[data-door="it"]').click();
    await openCard("it_lan");
    assert.equal(window.location.search, "?room=it&open=it_lan");
});

test("view-as: nothing is written even after changes in a DOM experiment", async () => {
    const {$, openCard} = await mount({attrs: {viewAs: "1"}});
    $('[data-door="it"]').click();
    await openCard("it_lan");
    globalThis.__labLog.ctx.changed();
    $("[data-back]").click();
    await sleep(60);
    assert.deepEqual(globalThis.__labLog.posts, []);
});

test("Tarix otağının sərgi kartları: zalı birbaşa açır, geri qayıdanda Tarix otağı qalır; keçid zalı da saxlayır", async () => {
    const page = await mount({attrs: {standalone: "1"}});
    const cards = [...page.root.querySelectorAll('.sr-card[data-hall]')];
    assert.deepEqual(cards.map(c => `${c.dataset.subject}:${c.dataset.hall}`).sort(), ["design:painting", "design:sculpture", "history:heroes", "history:history", "it:ai"]);
    const button = cards.find(c => c.dataset.hall === "heroes").querySelector("[data-open]");
    button.dataset.src = page.root.querySelector('[data-experiment="it_lan"] [data-open]').dataset.src;
    button.click();
    for (let i = 0; i < 100 && page.$("[data-work]").hidden; i++) await sleep(10);
    assert.equal(page.$("[data-work]").dataset.experiment, "design_gallery");
    assert.equal(page.$("[data-work]").dataset.subject, "history");
    page.$("[data-back]").click(); await sleep(30);
    assert.equal(page.$("[data-room-head]").dataset.subject, "history");

    // Dəhlizdə ən üstdəki xatirə lövhəsi eyni zalı açır.
    assert.equal(page.$("[data-lobby]").firstElementChild.dataset.hallLink, "heroes");

    const cabinet = await mount();
    let opened = "";
    globalThis.window.open = url => { opened = url; return {}; };
    cabinet.root.querySelector('[data-hall="heroes"] [data-open]').click();
    assert.match(opened, /\?room=history&open=design_gallery&hall=heroes$/);
    opened = "";
    cabinet.$("[data-hall-link]").click();
    assert.match(opened, /hall=heroes$/);
});
