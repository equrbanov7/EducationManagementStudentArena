"use strict";
// Müəllimin turu (gallery/tours.js): qurmaq, saxlamaq, keçidlə açmaq və dayanacaqları gəzmək.
const {test, before, after, beforeEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
const ID = "11111111-2222-3333-4444-555555555555", ROOT_URL = "/labs/exhibitions/tours/";
let tmp, T, copied;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tours-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOT, "shared"), path.join(tmp, "shared"), {recursive: true});
    fs.mkdirSync(path.join(tmp, "gallery"));
    for (const f of fs.readdirSync(path.join(ROOT, "gallery")).filter(f => f.endsWith(".js"))) fs.copyFileSync(path.join(ROOT, "gallery", f), path.join(tmp, "gallery", f));
    T = await import(pathToFileURL(path.join(tmp, "gallery/tours.js")).href);
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
beforeEach(() => {
    const dom = new JSDOM('<!doctype html><body><div data-science-room data-page-url="/accounts/profile/lab/"></div><div class="gx-app"></div></body>', {url: "https://x.test/lab"});
    const proto = dom.window.HTMLDialogElement.prototype;
    proto.showModal = function () { this.open = true; };
    proto.close = function () { this.open = false; this.dispatchEvent(new dom.window.Event("close")); };
    globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.location = dom.window.location;
    copied = [];
    Object.defineProperty(globalThis, "navigator", {value: {clipboard: {writeText: async t => { copied.push(t); }}}, configurable: true});
});

const tick = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
const w = (id, more) => ({id, title: `Əsər ${id}`, author: "Aysel", status: "approved", ...more});
const IT = {hall: {id: "it", title: "Rəqəmsal əsr", builtin: true}, works: [w("it-a"), w("it-b"), w("it-c"), w("m-1", {plaque: "1"})]};
const HEROES = {hall: {id: "heroes", title: "Şəhidlər", builtin: true, solemn: true}, works: [w("heroes-x")]};
const YARD = {hall: {id: "h1", title: "Yaz", is_open: true, is_approved: true}, works: [w("w1"), w("w2", {status: "pending"})]};
function setup({canCreate = true, readOnly = false, tour = null, query = "", saved = {}, fail = "", list = {}, made = {}} = {}) {
    const all = {it: IT, heroes: HEROES, h1: YARD}, log = [], posts = [], toasts = [], root = document.querySelector(".gx-app"), box = {pack: IT};
    const host = {root, readOnly, saved, base: "/api/", builtin: [IT, HEROES], hall: () => box.pack.hall, works: () => box.pack.works, stopTour() {}, changed() {},
        ctx: {toast: t => toasts.push(t), announce() {}, startQuery: new URLSearchParams(query)}, hide: () => log.push("hide"), show: i => log.push(`show ${i}`),
        async openHall(id, {focus}) { log.push(`open ${id} ${focus}`); box.pack = all[id] || IT; },
        async api(url, {method = "GET", data} = {}) {
            if (method === "POST") { posts.push([url, data]); return {tour: {id: ID, title: data.title, stops: data.stops || [], ...made}}; }
            if (url === ROOT_URL) return {tours: [{id: ID, title: "Rəng", stops: 3}], can_create: canCreate, ...list};
            if (url === "/api/") return {halls: [YARD.hall, {id: "h9", title: "Bağlı zal", is_open: false}]};
            if (url === "/api/h1/") return YARD;
            if (fail) throw new Error(fail);
            return {tour};
        }};
    const tours = T.createTours(host); root.append(tours.button, tours.panel);
    return {tours, log, posts, toasts, root, box, host};
}
const byText = (root, text) => [...root.querySelectorAll("button")].filter(b => b.textContent === text).pop();
const TOUR = {id: ID, title: "Rəng", intro: "Giriş sözü", author: "Müəllim", stops: [
    {hall: "it", work: "it-b", note: "Bax", question: "Niyə?", available: true, title: ""},
    {hall: "heroes", work: "heroes-x", note: "", question: "", available: true, title: ""},
    {hall: "h1", work: "w1", note: "", question: "", available: true, title: "Əsər w1", hall_title: "Yaz"},
    {hall: "h1", work: "gone", note: "", question: "", available: true, title: "İtən", hall_title: "Yaz"}]};

test("tələbədə və «adından bax» rejimində qurmaq düymələri yoxdur", async () => {
    for (const options of [{canCreate: false}, {readOnly: true}]) {
        const {tours} = setup(options), card = tours.cardButton(IT.works[0]);
        await tours.ready;
        assert.equal(tours.button.hidden, true); assert.equal(card.hidden, true);
    }
});

test("yalnız hamıya açıq, təsdiqlənmiş əsər tura düşür", () => {
    assert.equal(T.fits(IT.hall, IT.works[0]), true); assert.equal(T.fits(IT.hall, IT.works[3]), false);
    assert.equal(T.fits(YARD.hall, YARD.works[0]), true); assert.equal(T.fits(YARD.hall, YARD.works[1]), false);
    assert.equal(T.fits({...YARD.hall, is_approved: false}, YARD.works[0]), false);
});

test("kartdan seçilir, sıra və qeyd yazılır, yadda saxlanır, keçid kopyalanır", async () => {
    const {tours, posts, root, box, toasts} = setup();
    await tours.ready;
    for (const i of [0, 1]) tours.cardButton(IT.works[i]).click();
    box.pack = HEROES; const card = tours.cardButton(HEROES.works[0]); card.click();
    assert.equal(card.getAttribute("aria-pressed"), "true"); assert.equal(tours.button.textContent, "Turlar (3)");
    assert.deepEqual(tours.save().stops.map(s => [s.work, s.solemn]), [["it-a", false], ["it-b", false], ["heroes-x", true]]);
    tours.button.click(); byText(root, "Qaralamaya davam et").click();
    const rows = root.querySelectorAll(".gx-stops li");
    assert.equal(rows.length, 3); assert.equal(rows[2].querySelector("input"), null, "xatirə lövhəsində sual sahəsi yoxdur");
    byText(root, "Yadda saxla").click(); assert.equal(posts.length, 0); assert.match(root.textContent, /Turun adını yazın/);
    const type = (node, value) => { node.value = value; node.dispatchEvent(new window.Event("input", {bubbles: true})); };
    type(root.querySelector("dialog input"), "Rəng dərsi"); type(rows[1].querySelector("textarea"), "Bax"); type(rows[1].querySelector("input"), "Niyə?");
    rows[1].querySelector('[data-way="up"]').click();
    assert.match(document.activeElement.getAttribute("aria-label"), /^Əsər it-b/, "fokus daşınan əsərdə qalır");
    byText(root, "Yadda saxla").click(); await tick();
    assert.deepEqual(posts, [[ROOT_URL, {title: "Rəng dərsi", intro: "", stops: [{work: "it-b", note: "Bax", question: "Niyə?"}, {work: "it-a", note: "", question: ""}, {work: "heroes-x", note: "", question: ""}]}]]);
    [...root.querySelectorAll("dialog button")].find(b => b.textContent === "Keçidi kopyala").click(); await tick();
    assert.deepEqual(copied, [`https://x.test/accounts/profile/lab/?room=design&open=design_gallery&tour=${ID}`]);
    assert.ok(toasts.includes("Turun keçidi kopyalandı")); assert.equal(tours.save(), undefined, "qaralama boşalır");
});

test("pəncərədən seçim: bağlı zal və gözləyən əsər siyahıda yoxdur, 10-dan çox olmur", async () => {
    const {tours, root, toasts} = setup({saved: {tours: {title: "T", stops: Array.from({length: 9}, (_, i) => ({hall: "it", work: `it-z${i}`, title: "Z"}))}}});
    await tours.ready;
    tours.button.click(); byText(root, "Qaralamaya davam et").click(); byText(root, "+ Əsər seç").click(); await tick();
    assert.equal(byText(root, "Bağlı zal"), undefined);
    byText(root, "Yaz").click(); await tick();
    const rows = () => [...root.querySelectorAll(".gx-pick button")];
    assert.deepEqual(rows().map(b => b.querySelector("b").textContent), ["Əsər w1"]);
    rows()[0].click(); assert.equal(rows()[0].getAttribute("aria-pressed"), "true");
    byText(root, "Rəqəmsal əsr").click(); await tick(); rows()[0].click();
    assert.equal(rows()[0].getAttribute("aria-pressed"), "false"); assert.match(toasts.at(-1), /ən çox 10/);
});

test("keçid turu açır: zal lazım olanda dəyişir, itən əsər izah olunur, sonda tur bağlanır", async () => {
    const {tours, log, root, host} = setup({canCreate: false, tour: TOUR, query: `hall=it&tour=${ID}`});
    assert.equal(await tours.openLink(), true); assert.equal(host.ctx.startQuery.get("tour"), null);
    const {panel} = tours, next = panel.querySelector(".is-primary");
    assert.equal(panel.hidden, false); assert.match(panel.textContent, /Rəng · 1 \/ 4/); assert.match(panel.textContent, /Giriş sözü/); assert.match(panel.textContent, /Əsər it-b/); assert.match(panel.textContent, /Düşünün: Niyə\?/);
    assert.deepEqual(log, ["show 1"], "eyni zalda səhnə yenidən qurulmur");
    for (let i = 0; i < 3; i++) { next.click(); await tick(); }
    assert.deepEqual(log.slice(1), ["open heroes heroes-x", "open h1 w1", "open h1 gone", "hide"]);
    assert.match(panel.textContent, /zalda tapılmadı/); assert.equal(next.textContent, "Turu bitir");
    next.click(); assert.equal(panel.hidden, true); assert.equal(root.classList.contains("is-touring"), false);
});

test("təsdiqləyən gözləyən turu oxuyub təsdiqləyir; müəllif olmasa da düymə görünür", async () => {
    const list = {is_approver: true, pending: [{id: ID, title: "Rəng", author: "Leyla", stops: 4}]}, tour = {...TOUR, is_approved: false, can_approve: true, version: "v7"};
    const {tours, posts, root} = setup({canCreate: false, list, tour});
    await tours.ready;
    assert.equal(tours.button.hidden, false); assert.equal(tours.button.textContent, "Turlar: 1 təsdiq gözləyir");
    await tours.open(ID); assert.match(tours.panel.textContent, /Təsdiq gözləyir/);
    tours.button.click(); assert.equal(byText(root, "+ Yeni tur"), undefined);
    byText(root.querySelector("dialog"), "Bax və təsdiqlə").click(); await tick();
    const box = [...root.querySelectorAll("dialog")].pop();
    assert.match(box.textContent, /Əsər it-b/); assert.match(box.textContent, /Sual: Niyə\?/); assert.equal(posts.length, 0, "oxumadan təsdiq yoxdur");
    byText(box, "Təsdiqlə").click(); await tick();
    assert.deepEqual(posts, [[`${ROOT_URL}${ID}/approve/`, {version: "v7"}]]);
    assert.equal(tours.button.textContent, "Turlar"); assert.doesNotMatch(tours.panel.textContent, /Təsdiq gözləyir/);
});

test("müəllimin turu təsdiqə gedir və bunu görür", async () => {
    const stops = IT.works.slice(0, 3).map(x => ({hall: "it", work: x.id, title: x.title}));
    const {tours, root} = setup({saved: {tours: {title: "T", stops}}, made: {is_approved: false}});
    await tours.ready; tours.button.click();
    assert.match(root.textContent, /3 əsər, təsdiq gözləyir/);
    byText(root, "Qaralamaya davam et").click(); byText(root, "Yadda saxla").click(); await tick();
    assert.match(root.textContent, /Tur təsdiqə göndərildi/);
});

test("səhv və silinmiş keçid adi başlanğıca qaytarır", async () => {
    assert.equal(await setup({query: "tour=abc"}).tours.openLink(), false);
    const {tours, toasts} = setup({query: `tour=${ID}`, fail: "Belə tur yoxdur və ya silinib."});
    assert.equal(await tours.openLink(), false); assert.deepEqual(toasts, ["Belə tur yoxdur və ya silinib."]);
    const empty = setup({query: `tour=${ID}`, tour: {...TOUR, stops: []}});
    assert.equal(await empty.tours.openLink(), false); assert.equal(empty.tours.panel.hidden, true);
});

test("saxlanmış qaralama pozuq olsa da oxunur", () => {
    assert.deepEqual(T.readDraft(null), T.emptyDraft());
    const d = T.readDraft({id: "x", title: 5, stops: [null, {work: 1}, {work: "a", hall: "b", solemn: true, question: "S"}]});
    assert.deepEqual([d.id, d.title, d.stops.length, d.stops[0].question], ["", "", 1, ""]);
    assert.deepEqual(T.move([1, 2, 3], 0, 1), [2, 1, 3]); assert.deepEqual(T.move([1, 2], 0, -1), [1, 2]);
});
