// Laboratoriya yarışının interfeysi (2026-12-25): zolaq, reytinq, viktorina, bildiriş, «ilk tapanlar» sətri.
// Qeyd: jsdom-da <dialog> showModal() yoxdur — testdə əvəzlənir. Server cavabları burada saxtadır, qaydalar pytest-dədir.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert");
const {JSDOM} = require("jsdom");
const {pathToFileURL} = require("node:url");

const ROOM = path.join(__dirname, "..", "..", "apps", "labs", "static", "labs", "science_room");
const STRINGS = fs.readFileSync(path.join(__dirname, "..", "..", "apps", "labs", "race", "strings.py"), "utf8");
const KEYS = [...STRINGS.matchAll(/^ {8}"(\w+)": pgettext/gm)].map(m => m[1]);
const TEXT = Object.fromEntries(KEYS.map(key => [key, `${key} {n}`]));
const pause = (ms = 0) => new Promise(done => setTimeout(done, ms));

function lab() {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "ems-race-"));
    for (const folder of ["race", "shared"]) fs.cpSync(path.join(ROOM, folder), path.join(temp, folder), {recursive: true});
    fs.writeFileSync(path.join(temp, "package.json"), '{"type":"module"}');
    return pathToFileURL(path.join(temp, "race", "app.js")).href;
}

const ME = {name: "Aysel Q", group: "235", faculty: "M", points: 150, week: 150, rank: 1, joined: false, display: "name", nickname: "", shown: ""};
const ROW = (rank, name, more = {}) => ({rank, name, group: "235", points: 100 - rank, move: 0, me: false, ...more});

async function mount(replies, url) {
    const dom = new JSDOM(`<!doctype html><html lang="az"><body><section data-science-room><div class="sr-room">
        <section class="rc-strip" data-race data-race-url="/race/" aria-busy="true"><script id="sr-race-strings" type="application/json">${JSON.stringify(TEXT)}</script>
        <div class="rc-cell"></div><div class="rc-cell"></div><div class="rc-cell"></div></section>
        <div data-lobby><article class="sr-card" data-experiment="pendulum" data-subject="physics" data-task-total="6"><span class="sr-subject">Fizika</span><strong>Rəqqas</strong></article></div>
        <div data-work><header class="sr-topbar"></header></div></div></section></body></html>`, {url: "http://localhost/"});
    const calls = [];
    const timers = [];
    global.window = dom.window; global.document = dom.window.document;
    dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new dom.window.Event("close")); };
    const every = dom.window.setInterval.bind(dom.window);
    dom.window.setInterval = (fn, ms) => { const id = every(fn, ms); timers.push(id); return id; };
    global.fetch = async (target, options) => {
        const key = target.replace("/race/", "").split("?")[0];
        calls.push({key, target, body: options.body ? JSON.parse(options.body) : null, method: options.method || "GET"});
        const reply = typeof replies[key] === "function" ? replies[key](calls.at(-1)) : replies[key];
        const {status = 200, ...data} = reply || {status: 404, error: "none", message: "yoxdur"};
        return {ok: status < 400, status, json: async () => ({success: status < 400, ...data})};
    };
    await import(`${url}?t=${Math.random()}`);
    await pause(20);
    return {dom, calls, $: s => dom.window.document.querySelector(s), $$: s => [...dom.window.document.querySelectorAll(s)], stop: () => { timers.forEach(id => dom.window.clearInterval(id)); dom.window.close(); }};
}

const overview = (more = {}) => ({student: true, staff: false, top: [ROW(1, "<b>Kvant</b>")], total: 1, me: ME, quiz: {state: "ready", answered: 0, total: 10, correct: 0, points: 0}, ...more});

test("bütün açarlar mövcuddur: JS yalnız strings.py-dəki mətni işlədir", () => {
    const js = ["app.js", "board.js", "quiz.js", "stats.js", "season.js", "common.js"].map(f => fs.readFileSync(path.join(ROOM, "race", f), "utf8")).join("\n");
    const used = new Set([...js.matchAll(/\bt\.([a-zA-Z]\w*)/g)].map(m => m[1]));
    assert.deepEqual([...used].filter(key => !KEYS.includes(key)), []);
    for (const key of ["toast1", "toast2", "toast3"]) assert.ok(KEYS.includes(key));
    assert.ok(!/style="|innerHTML|\son\w+="/.test(js), "innerHTML / inline stil yoxdur");
});

test("zolaq öz xalımı, viktorinanı və liderləri göstərir; ad HTML kimi işlənmir", async () => {
    const page = await mount({"": overview()}, lab());
    assert.equal(page.$(".rc-big").textContent, "150");
    assert.equal(page.$(".rc-leaders li span:nth-child(2)").textContent, "<b>Kvant</b>");
    assert.equal(page.$(".rc-leaders li b b"), null);
    assert.equal(page.$("[data-race]").hasAttribute("aria-busy"), false);
    page.stop();
});

test("qoşulmaq yalnız formadan sonra göndərilir; ləqəb və süzgəclər işləyir", async () => {
    let joined = false;
    const me = () => ({...ME, joined, shown: joined ? "Neytron" : ""});
    const page = await mount({
        "": () => overview({me: me()}),
        "board/": () => ({rows: [ROW(1, "A"), ROW(2, "B"), ROW(3, "C"), ROW(4, "D", {me: true, move: 2})], total: 4, me: {joined, points: 20, rank: 4, gap: 5}}),
        "join/": call => (call.body.nickname === "x" ? {status: 400, error: "race", message: "qısadır"} : (joined = true, overview({me: me()}))),
    }, lab());
    page.$$(".rc-strip .rc-btn").find(b => b.textContent.startsWith("join")).click();
    await pause(20);
    assert.ok(page.$(".rc-join"));
    assert.equal(page.calls.filter(c => c.method === "POST").length, 0, "razılıqdan əvvəl heç nə göndərilmir");
    assert.equal(page.$$(".rc-podium li").length, 3);
    assert.equal(page.$(".rc-table tr.is-me .rc-move").textContent.includes("2"), true);
    page.$('.rc-seg[data-value="nick"]').click();
    page.$("#rc-nick").value = "x";
    page.$(".rc-join").dispatchEvent(new page.dom.window.Event("submit", {bubbles: true, cancelable: true}));
    await pause(20);
    assert.equal(page.$(".rc-error").textContent, "qısadır");
    page.$("#rc-nick").value = "Neytron";
    page.$(".rc-join").dispatchEvent(new page.dom.window.Event("submit", {bubbles: true, cancelable: true}));
    await pause(20);
    assert.deepEqual(page.calls.findLast(c => c.key === "join/").body, {display: "nick", nickname: "Neytron"});
    assert.equal(page.$(".rc-me strong").textContent, "Neytron");
    page.$('.rc-seg[data-value="month"]').click();
    await pause(10);
    assert.match(page.calls.at(-1).target, /period=month&scope=all&room=/);
    page.stop();
});

test("viktorina: klaviatura ilə cavab, izah, təkrar cavab göndərilmir", async () => {
    const question = {room: "physics", text: "Sual?", options: ["a", "b", "c", "d"], elapsed: 0};
    const state = more => ({quiz: {state: "active", answered: 0, total: 10, correct: 0, points: 0, marks: [], ...more}});
    const page = await mount({
        "": overview(), "quiz/": () => ({quiz: {state: "ready", answered: 0, total: 10}}), "quiz/start/": () => state({question}),
        "quiz/answer/": () => ({...state({answered: 1, marks: [true], correct: 1, points: 10}), result: {...question, picked: 1, right: 1, ok: true, points: 10, why: "Çünki"}}),
    }, lab());
    page.$$(".rc-strip .rc-btn").find(b => b.textContent.startsWith("start")).click();
    await pause(20);
    page.$(".rc-intro .rc-btn").click();
    await pause(20);
    assert.equal(page.$(".rc-dialog").textContent.includes("Çünki"), false);
    const key = () => page.$(".rc-question").dispatchEvent(new page.dom.window.KeyboardEvent("keydown", {key: "2", bubbles: true, cancelable: true}));
    key(); key();
    await pause(20);
    const sent = page.calls.filter(c => c.key === "quiz/answer/");
    assert.deepEqual(sent.map(c => c.body), [{number: 0, pick: 1}]);
    assert.ok(page.$(".rc-verdict.is-right").textContent.includes("Çünki"));
    key();
    await pause(10);
    assert.equal(page.calls.filter(c => c.key === "quiz/answer/").length, 1);
    page.stop();
});

test("yeni xal bildirişi və təcrübə səhifəsindəki ilk tapanlar", async () => {
    const page = await mount({"": overview(), "firsts/": {firsts: {pendulum: {places: [{place: 1, name: "Aysel", group: "235", me: false}], free: [3]}}}}, lab());
    const work = page.$("[data-work]");
    work.dataset.experiment = "pendulum";
    page.$("[data-science-room]").dispatchEvent(new page.dom.window.CustomEvent("lab:open", {detail: {experiment: "pendulum"}}));
    await pause(20);
    assert.equal(page.$(".rc-line").hidden, false);
    assert.ok(page.$(".rc-line").textContent.includes("Aysel"));
    page.dom.window.document.dispatchEvent(new page.dom.window.CustomEvent("lab:race", {detail: {experiment: "pendulum", earned: 100, finished: true, place: 2}}));
    assert.ok(page.$(".rc-toast").textContent.includes("toast2"));
    page.stop();
});

test("söndürülmüş yarış zolağı gizlədir; heyətə viktorina və qoşulma yoxdur", async () => {
    const off = await mount({"": {status: 404, error: "off", message: "söndürülüb"}}, lab());
    assert.equal(off.$("[data-race]").hidden, true);
    off.stop();
    const staff = await mount({"": overview({student: false, me: undefined, quiz: undefined, staff: true}), "staff/": {people: {players: 1, joined: 0, active: 1}, quiz: {played: 0}, rooms: [{room: "physics", students: 1, finished: 1, tasks: 6}], labs: []}}, lab());
    assert.equal(staff.$$(".rc-cell")[1].hidden, true);
    staff.$$(".rc-strip .rc-btn").find(b => b.textContent.startsWith("tabStaff")).click();
    await pause(20);
    assert.deepEqual(staff.$$(".rc-tabbtn").map(b => b.id), ["rc-tab-board", "rc-tab-season", "rc-tab-firsts", "rc-tab-staff"]);
    assert.ok(staff.$("#rc-panel-staff").textContent.includes("Fizika"));
    staff.stop();
});

test("qaliblər vərəqi: semestrin üçlüyü, fakültələr cədvəli, otaq çempionları; keçən semestrə keçid", async () => {
    const season = (which, more = {}) => ({season: {which, kind: "fall", year: "2026/2027", start: "2026-09-01", end: "2027-01-31", over: which === "previous", days_left: which === "previous" ? 0 : 36},
        podium: [ROW(1, "<i>A</i>"), ROW(2, "B", {me: true}), ROW(3, "C")], rooms: [{room: "physics", name: "B", group: "235", points: 60, me: true}],
        faculties: [{rank: 1, name: "Mühəndislik", points: 900, players: 9, average: 100, mine: false}, {rank: 2, name: "İqtisadiyyat", points: 300, players: 2, average: 150, mine: true}], ...more});
    const page = await mount({"": overview(), "season/": call => (call.target.includes("which=previous") ? season("previous", {podium: [], rooms: [], faculties: []}) : season("current"))}, lab());
    page.$$(".rc-strip .rc-btn").find(b => b.textContent.startsWith("tabSeason")).click();
    await pause(20);
    page.$('.rc-seg[data-value="current"]').click();      // semestrin ilk iki həftəsi keçən semestrlə açılır
    await pause(20);
    assert.equal(page.$$(".rc-season .rc-podium li").length, 3);
    assert.equal(page.$$(".rc-season .rc-cup").length, 1, "kubok yalnız birincidədir");
    assert.match(page.$(".rc-faculties tbody tr").getAttribute("style"), /--hue/);
    assert.equal(page.$(".rc-season .rc-step.is-1 strong").textContent, "<i>A</i>", "ad mətn kimi yazılır");
    assert.ok(page.$(".rc-season .rc-step.is-2.is-me"));
    assert.ok(page.$(".rc-season-head").textContent.includes("36"));
    assert.equal(page.$$(".rc-faculties tbody tr").length, 2);
    assert.ok(page.$(".rc-faculties tr.is-me").textContent.includes("İqtisadiyyat"));
    assert.equal(page.$(".rc-champions li.is-me .rc-champ-room").textContent, "Fizika");
    page.$('.rc-seg[data-value="previous"]').click();
    await pause(20);
    assert.ok(page.$(".rc-season-head.is-over"));
    assert.equal(page.$$(".rc-season .rc-empty").length, 2);
    assert.equal(page.$(".rc-champions"), null);
    page.stop();
});

test("həftənin marşrutu zolağın altında görünür, bitən addım işarələnir, heyətə göstərilmir", async () => {
    const route = {week: "2026-12-21", items: [{experiment: "pendulum", room: "physics", done: true}, {experiment: "yoxdur", room: "chemistry", done: false}], done: 1, total: 2, points: 60, claimed: false};
    const page = await mount({"": overview({route})}, lab());
    assert.equal(page.$(".rc-route").hidden, false);
    assert.equal(page.$$(".rc-route li").length, 2);
    assert.ok(page.$(".rc-route li.is-done strong").textContent.includes("Rəqqas"));
    assert.equal(page.$$(".rc-route-step")[1].disabled, true, "kartı olmayan təcrübənin düyməsi sönükdür");
    assert.ok(page.$(".rc-route .rc-label").textContent.includes("1/2"));
    page.stop();
    const staff = await mount({"": overview({student: false, me: null, quiz: null})}, lab());
    assert.equal(staff.$(".rc-route").hidden, true);
    staff.stop();
});
