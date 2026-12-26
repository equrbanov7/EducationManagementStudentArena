"use strict";
// «Ayın tələbə işi» (gallery/vote.js): düymə nə vaxt görünür, səs necə dəyişir, qalib məlumatı.
const {test, before, after, beforeEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, V;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vote-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOT, "shared"), path.join(tmp, "shared"), {recursive: true});
    fs.mkdirSync(path.join(tmp, "gallery"));
    fs.copyFileSync(path.join(ROOT, "gallery/vote.js"), path.join(tmp, "gallery/vote.js"));
    V = await import(pathToFileURL(path.join(tmp, "gallery/vote.js")).href);
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
beforeEach(() => { const dom = new JSDOM("<!doctype html><body></body>"); globalThis.window = dom.window; globalThis.document = dom.window.document; });

const URL_ = "/labs/exhibitions/vote/", tick = () => new Promise(r => setImmediate(r));
function setup({state = {}, votable = ["a", "b"], hall = {id: "h1"}, readOnly = false, fail = ""} = {}) {
    const log = [], toasts = [], box = {hall};
    const host = {readOnly, hall: () => box.hall, ctx: {toast: t => toasts.push(t)}, async api(url, {method = "GET", data} = {}) {
        log.push(`${method} ${url}`);
        if (method === "POST") { if (fail) throw new Error(fail); return {mine: {work: data.work, title: `İş ${data.work}`}}; }
        return url === URL_ ? {month: "2026-12", can_vote: true, mine: null, winner: null, ...state} : {works: votable};
    }};
    return {vote: V.createVote(host), log, toasts, box};
}
const press = node => node.querySelector("button");

test("tələbə səs verir, sonra səsini başqa işə keçirir; say heç yerdə görünmür", async () => {
    const {vote, log, toasts} = setup();
    const card = vote.button({id: "a"}); document.body.append(card);
    assert.equal(card.hidden, true, "siyahı gələnə qədər düymə yoxdur");
    await vote.ready;
    assert.equal(card.hidden, false); assert.equal(press(card).textContent, "Ayın işi üçün səs ver");
    press(card).click(); press(card).click(); await tick();
    assert.equal(log.filter(l => l.startsWith("POST")).length, 1, "iki dəfə basmaq bir sorğudur");
    assert.deepEqual(toasts, ["Səsiniz qəbul olundu"]);
    assert.equal(press(card).disabled, true); assert.ok(card.classList.contains("is-mine"));
    const other = vote.button({id: "b"});
    assert.equal(press(other).textContent, "Səsimi bu işə keçir"); assert.match(other.textContent, /«İş a»/);
    assert.doesNotMatch(card.textContent + other.textContent, /\d/);
});

test("öz işi, müəllim, «adından bax», hazır və xatirə zalı: düymə yoxdur", async () => {
    const cases = [[{votable: ["b"]}, 2], [{state: {can_vote: false}}, 1], [{readOnly: true}, 1], [{hall: {id: "it", builtin: true}}, 1], [{hall: {id: "h1", solemn: true}}, 1]];
    for (const [options, calls] of cases) {
        const {vote, log} = setup(options), card = vote.button({id: "a"});
        await vote.ready;
        assert.equal(card.hidden, true, JSON.stringify(options)); assert.equal(log.length, calls);
    }
});

test("zal dəyişəndə köhnə zalın cavabı sonra gəlsə də nəzərə alınmır", async () => {
    const {vote, box} = setup({votable: ["a"]});
    await vote.ready;
    const card = vote.button({id: "a"});
    box.hall = {id: "h2"}; const late = vote.hallChanged();
    assert.equal(card.hidden, true);
    box.hall = {id: "it", builtin: true}; await vote.hallChanged(); await late;
    assert.equal(card.hidden, true);
});

test("xəta mesajı göstərilir və düymə yenidən açılır", async () => {
    const {vote, toasts} = setup({fail: "Öz işinizə səs vermək olmur."});
    await vote.ready;
    const card = vote.button({id: "a"});
    press(card).click(); await tick();
    assert.deepEqual(toasts, ["Öz işinizə səs vermək olmur."]); assert.equal(press(card).disabled, false);
});

test("qalib: ayın adı Azərbaycan dilində; qalib yoxdursa null", async () => {
    const works = [{id: "a", title: "Nar"}, {id: "b", title: "Gül"}];
    const won = setup({state: {winner: {month: "2026-11", votes: 4, works}}});
    assert.equal(won.vote.winner(), null);
    await won.vote.ready;
    assert.deepEqual(won.vote.winner(), {month: "2026-11", label: "noyabr 2026", votes: 4, works});
    const none = setup(); await none.vote.ready;
    assert.equal(none.vote.winner(), null);
    assert.equal(V.monthLabel("x"), "");
});
