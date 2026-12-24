"use strict";
// Kod otağı və CTF otağı (2026-12-25): alətlər (codec), qaralama təhlükəsizliyi və hər iki ekranın əsas axını (jsdom, saxta API).
const {test, before, after, afterEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOM, copyTree} = require("./science_room_helper");

let tmp, codec, drafts, browserTools, code, ctf;
const cleanups = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "science-code-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["shared", "codelab", "ctf", "experiments"]) copyTree(path.join(ROOM, dir), path.join(tmp, dir));
    const load = file => import(pathToFileURL(path.join(tmp, file)).href);
    codec = await load("ctf/codec.js");
    drafts = await load("codelab/drafts.js");
    browserTools = await load("ctf/tools.js");
    code = (await load("experiments/code_start.js")).default;
    ctf = (await load("experiments/ctf_crypto.js")).default;
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
afterEach(() => { while (cleanups.length) cleanups.pop()(); });

function page(api, {saved = null, readOnly = false} = {}) {
    const dom = new JSDOM('<!doctype html><body><div id="v"></div></body>', {url: "https://lab.test/"});
    Object.assign(global, {window: dom.window, document: dom.window.document, FormData: dom.window.FormData});
    const log = {done: [], toasts: [], changed: 0, calls: []};
    const ctx = {
        viewport: document.getElementById("v"), saved, readOnly, assets: {}, urls: {code: "/code/", ctf: "/ctf/"},
        changed: () => { log.changed++; }, toast: (text, options) => log.toasts.push({text, ...options}),
        complete: (id, o = {}) => log.done.push([id, !!o.quiet]),
        api: async (url, init = {}) => { log.calls.push([url, init.data]); return api(url, init.data); },
    };
    const inst = {current: null};
    cleanups.push(() => { inst.current?.destroy(); dom.window.close(); });
    const $ = sel => document.querySelector(sel);
    const button = text => [...document.querySelectorAll("button")].find(b => b.textContent.includes(text));
    const type = (node, value) => { node.value = value; node.dispatchEvent(new dom.window.Event("input", {bubbles: true})); };
    return {ctx, log, $, button, type, mount: async meta => { inst.current = meta.mount(ctx); await sleep(15); return inst.current; }};
}
const refuse = (status, payload) => { const err = new Error("x"); err.status = status; err.payload = payload; throw err; };

// ── alətlər ──────────────────────────────────────────────────────────────
test("codec: classic ciphers and encodings round-trip, bad input gives a readable error", () => {
    assert.equal(codec.caesarAll("Vdodp! WCU").find(v => v.key === 3).text, "Salam! TZR");
    assert.equal(codec.vigenere(codec.vigenere("Salam, dunya", "Kod", false), "kod"), "Salam, dunya");
    assert.equal(codec.b64decode(codec.b64encode("Gəncə ❄")), "Gəncə ❄");
    assert.equal(codec.fromBytes(codec.hexBytes(codec.hexEncode("şəbəkə"))), "şəbəkə");
    assert.equal(codec.binaryDecode(codec.binaryEncode("WCU")), "WCU");
    const secret = [...codec.toBytes("Hello, this is WCU{abc_01}")].map(b => b ^ 0x5a);
    assert.deepEqual([codec.xorAll(secret)[0].key, codec.xorAll(secret)[0].text], [0x5a, "Hello, this is WCU{abc_01}"]);
    assert.equal(codec.invisibleBits("a\u200bb\u200c\u200c"), "011");
    for (const bad of [() => codec.b64decode("@@"), () => codec.hexBytes("abc"), () => codec.binaryDecode("0101"), () => codec.invisibleBits("abc"), () => codec.vigenere("a", "123"), () => codec.rsaSolve("abc", "3", "1"), () => codec.rsaSolve("104729", "3", "1")]) {
        assert.throws(bad, err => /[a-zəöüçğış]{4,}.*\./i.test(err.message));
    }
});

test("codec: RSA, strings and signature repair", () => {
    const r = codec.rsaSolve("3233", "17", "2790\n3000");
    assert.deepEqual([r.p, r.q], [53, 61]);
    assert.equal(r.numbers[0], "65");
    assert.deepEqual(codec.strings(Uint8Array.from([0, 65, 66, 67, 68, 0, 69, 70, 0])), [{at: 1, text: "ABCD"}]);
    const broken = new Uint8Array(12).fill(7), fixed = codec.repair(broken, "PNG");
    assert.deepEqual([...fixed.slice(0, 4), fixed[8]], [0x89, 0x50, 0x4e, 0x47, 7]);
    assert.equal(broken[0], 7, "əsl baytlar dəyişmir");
});

test("tools panel: result follows the input and the chosen tool; markup in the input stays text", () => {
    const {ctx, $, button, type} = page(() => ({}));
    ctx.viewport.append(browserTools.createTools({toast() {}}).node);
    type($(".cf-tool-in"), codec.b64encode("<b>salam</b>"));
    assert.equal($(".cf-tool-out").textContent, "<b>salam</b>");
    assert.equal($(".cf-tool-out b"), null);
    button("Sezar").click();
    type($(".cf-tool-in"), "Vdodp");
    assert.equal(document.querySelectorAll(".cf-try").length, 25);
    button("Hex").click();
    assert.ok($(".cf-tool-out").classList.contains("is-err"));
});

// ── qaralamalar ──────────────────────────────────────────────────────────
function memory(initial = {}) {
    const data = {...initial};
    return {data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; }};
}
test("drafts: the newer copy wins, both ways", () => {
    const storage = memory({k: JSON.stringify({"a|python": {c: "yeni", at: 20}, "b|python": {c: "köhnə", at: 1}})});
    const d = drafts.createDrafts({"a|python": {c: "server", at: 10}, "b|python": {c: "server", at: 5}, bad: 3}, {storage});
    d.attach("k");
    assert.deepEqual([d.get("a", "python"), d.get("b", "python")], ["yeni", "server"]);
    assert.equal(JSON.parse(storage.data.k)["b|python"].c, "server");
});
test("drafts: text typed before the server answers is kept; a broken or full storage never throws", () => {
    let t = 100;
    const d = drafts.createDrafts({"a|python": {c: "server", at: 10}}, {storage: {getItem: () => "{pozuq", setItem() { throw new Error("quota"); }}, now: () => ++t});
    d.set("a", "python", "yazılan");
    d.attach("k");
    assert.equal(d.get("a", "python"), "yazılan");
});
test("drafts: reset can be undone and survives a later merge; trimming drops only the oldest", () => {
    let t = 100;
    const storage = memory(), d = drafts.createDrafts({}, {storage, now: () => ++t});
    d.attach("k");
    d.set("a", "python", "print(1)");
    assert.equal(d.clear("a", "python"), true);
    assert.equal(d.get("a", "python"), "");
    assert.equal(d.restore(), true);
    assert.equal(d.get("a", "python"), "print(1)");
    assert.equal(d.restore(), false);
    const kept = drafts.trimDrafts({old: {c: "x".repeat(600), at: 1}, fresh: {c: "y".repeat(600), at: 2}}, 1000);
    assert.deepEqual(Object.keys(kept), ["fresh"]);
});

// ── kod otağı ────────────────────────────────────────────────────────────
const TASK = (id, title, extra = {}) => ({id, set: "start", title, text: "Mətn", input: "Ad", output: "Salam", level: 1, points: 10, hints: ["i1", "i2", "i3"], samples: [{input: "Aysel\n", output: "Salam"}], tests: 3, solved: false, ...extra});
const STATE = () => ({draft_key: "u1", paused: "", tasks: [TASK("salam", "Adla", {solved: true}), TASK("cem", "Cəm"), {...TASK("x", "Başqa"), set: "middle"}]});

test("code room: opens the first unsolved task, runs, shows output as text and keeps the draft", async () => {
    const p = page((url, data) => (url === "/code/" ? STATE() : {result: {ok: true, status: "success", output: "<i>7</i>", error: "", time_ms: 12, stdin: data.stdin}}));
    const inst = await p.mount(code);
    assert.deepEqual(p.log.done, [["salam", true]]);
    assert.equal(document.querySelectorAll(".cl-task").length, 2, "yalnız bu otağın tapşırıqları");
    assert.equal(p.$(".cl-statement h3").textContent, "Cəm");
    assert.equal(p.$(".cl-stdin").value, "Aysel\n");
    p.type(p.$(".cl-plain"), "print(7)");
    p.button("İşlət").click();
    await sleep(10);
    assert.deepEqual(p.log.calls.at(-1), ["/code/run/", {language: "python", code: "print(7)", stdin: "Aysel\n"}]);
    assert.equal(p.$(".cl-output pre").textContent, "<i>7</i>");
    p.button("C++").click();
    assert.match(p.$(".cl-plain").value, /#include/);
    p.button("Python").click();
    assert.equal(p.$(".cl-plain").value, "print(7)", "dil dəyişəndə kod itmir");
    assert.equal(inst.save().drafts["cem|python"].c, "print(7)");
    inst.reset();
    assert.notEqual(p.$(".cl-plain").value, "print(7)");
    p.log.toasts.at(-1).action.onClick();
    assert.equal(p.$(".cl-plain").value, "print(7)");
});

test("code room: a solved check completes the task and offers the next one; a failed one never does", async () => {
    let ok = false;
    const p = page(url => (url === "/code/" ? STATE() : {solved: ok, passed: ok ? 3 : 1, total: 3, status: ok ? "success" : "wrong_answer", error: "", task: TASK("cem", "Cəm", {solved: ok})}));
    await p.mount(code);
    p.button("Yoxla").click();
    await sleep(10);
    assert.match(p.$(".cl-status").textContent, /1\/3/);
    assert.equal(p.log.done.length, 1);
    ok = true;
    p.button("Yoxla").click();
    await sleep(10);
    assert.deepEqual(p.log.done.at(-1), ["cem", false]);
    assert.match(p.$(".cl-status").textContent, /Həll olundu/);
});

test("code room: exam pause, rate limit and network loss keep the code and explain themselves", async () => {
    let mode = "rate";
    const p = page(url => {
        if (url === "/code/") return STATE();
        if (mode === "net") throw new Error("offline");
        return refuse(429, mode === "rate" ? {error: "rate", message: "Tez-tez", retry_after: 30} : {error: "paused", message: "İmtahan gedir"});
    });
    await p.mount(code);
    p.type(p.$(".cl-plain"), "x = 1");
    p.button("İşlət").click();
    await sleep(10);
    assert.match(p.$(".cl-output").textContent, /Tez-tez/);
    assert.ok(p.button("30 s").disabled);
    assert.equal(p.$(".cl-plain").value, "x = 1");

    const q = page(url => (url === "/code/" ? {...STATE(), paused: "Söndürülüb"} : {}));
    await q.mount(code);
    assert.equal(q.$(".cl-notice").textContent, "Söndürülüb");
    assert.ok(q.button("İşlət").disabled);

    mode = "net";
    const r = page(url => { if (url === "/code/") return STATE(); throw new Error("offline"); });
    await r.mount(code);
    r.button("İşlət").click();
    await sleep(10);
    assert.match(r.$(".cl-output").textContent, /saxlanılıb/);
    assert.equal(r.button("İşlət").disabled, false);
});

test("code room: text that the editor reads with a delay is still what gets sent", async () => {
    const p = page((url, data) => (url === "/code/" ? STATE() : {result: {ok: true, status: "success", output: data.code, error: "", time_ms: 1}}));
    let value = "", listener = null;
    window.CodeMirror = {modes: {python: true}, fromTextArea: () => ({
        getOption: () => ({}), setOption() {}, getInputField: () => document.createElement("textarea"), refresh() {}, clearHistory() {}, toTextArea() {}, focus() {},
        on(name, fn) { if (name === "change") listener = fn; }, getValue: () => value, setValue(v) { value = v; },
    })};
    await p.mount(code);
    setTimeout(() => { value = "print(2)"; listener(); }, 60);      // yazılıb, amma redaktor hələ oxumayıb
    p.button("İşlət").click();
    await sleep(200);
    assert.equal(p.log.calls.at(-1)[1].code, "print(2)");
});

test("code room: view-as cannot run", async () => {
    const p = page(() => STATE(), {readOnly: true});
    await p.mount(code);
    assert.ok(p.button("İşlət").disabled && p.button("Yoxla").disabled);
});

// ── CTF otağı ────────────────────────────────────────────────────────────
const ITEM = (id, extra = {}) => ({id, level: 1, points: 50, title: id.toUpperCase(), story: "Hekayə", format: "WCU{…}", hints_total: 3, has_file: false, solved: false, hints: [], hints_used: 0, attempts: 0, worth: 50, locked_for: 0, ...extra});
const LIST = items => ({score: 0, solved: 0, total: 24, max_score: 2700, hint_cost: 20, wrong_limit: 5, challenges: items});
const PARTS = [
    {kind: "text", label: "Məktub", body: "Vdodp <b>"}, {kind: "code", label: "Kod", body: "a = 1\nb = 2\n"}, {kind: "lamps", label: "Lampalar", rows: ["01010111"]},
    {kind: "packets", label: "Trafik", rows: [{no: 1, time: "0.1", src: "10.0.0.1", dst: "10.0.0.2", proto: "DNS", length: 60, info: "sorğu", data: "ad"}, {no: 2, time: "0.2", src: "10.0.0.3", dst: "10.0.0.2", proto: "TCP", length: 60, info: "[SYN]", data: ""}]},
    {kind: "web", host: "magaza.example", start: "/"},
];

test("ctf: material is drawn, a wrong answer explains the limit, the right one opens the explanation", async () => {
    let items = [ITEM("a"), ITEM("b")];
    const p = page((url, data) => {
        if (url.startsWith("/ctf/?")) return LIST(items);
        if (url.endsWith("/answer/")) {
            const solved = data.answer === "WCU{x}";
            const state = solved ? {solved, why: "Çünki", protect: "Belə", worth: 50, hints: ["1", "2", "3"], locked_for: 0} : {solved, attempts: 1, locked_for: 0};
            if (solved) items = [{...items[0], ...state}, items[1]];
            return {result: solved ? "correct" : "wrong", state};
        }
        if (url.endsWith("/sim/")) return {page: {status: 200, blocks: [{type: "heading", text: "<Mağaza>"}, {type: "link", text: "Qayda", href: "/r"}, {type: "form", action: "/g", button: "Gir", fields: [{name: "ad", label: "Ad"}]}], cookies: {s: "1"}, source: "<!-- src -->"}};
        return {parts: PARTS};
    });
    await p.mount(ctf);
    await sleep(10);
    assert.equal(p.$(".cf-text").textContent, "Vdodp <b>");
    assert.equal(document.querySelectorAll(".cf-code li").length, 2);
    assert.equal(document.querySelectorAll(".cf-lamps i.is-on").length, 5);
    p.type(p.$(".cf-part input[type=search]"), "syn");
    assert.equal(document.querySelectorAll(".cf-table tbody tr").length, 1);
    assert.equal(p.$(".cf-web-screen h5").textContent, "<Mağaza>");
    p.button("Kukilər").click();
    assert.equal(p.$(".cf-cookie textarea").value, "1");
    p.button("Səhifə").click();
    p.type(p.$(".cf-web-form input"), "admin");
    p.button("Gir").click();
    await sleep(10);
    assert.deepEqual(p.log.calls.at(-1)[1], {path: "/g", cookies: {s: "1"}, method: "POST", form: {ad: "admin"}});

    const answer = async value => { p.type(p.$(".cf-answer input"), value); p.button("Yoxla").click(); await sleep(15); };
    await answer("WCU{y}");
    assert.match(p.$(".cf-status").textContent, /5 səhv/);
    assert.equal(p.$(".cf-answer input").value, "WCU{y}", "səhv cavab silinmir");
    assert.deepEqual(p.log.done, []);
    await answer("WCU{x}");
    assert.deepEqual(p.log.done, [["a", false]]);
    assert.match(p.$(".cf-solved").textContent, /Çünki.*Belə/);
    p.button("Növbəti").click();
    assert.equal(p.$(".cf-head h3").textContent, "B");
});

test("ctf: lock countdown disables the form; hints open one by one with their price", async () => {
    const p = page(url => {
        if (url.startsWith("/ctf/?")) return LIST([ITEM("a", {locked_for: 65}), ITEM("b")]);
        if (url.endsWith("/hint/")) return {state: {hints: ["Birinci"], hints_used: 1, worth: 40}};
        return {parts: []};
    });
    await p.mount(ctf);
    assert.match(p.$(".cf-status").textContent, /1:05/);
    assert.ok(p.button("Yoxla").disabled);
    document.querySelectorAll(".cf-item")[1].click();
    p.button("İpucu aç (−10 xal)").click();
    await sleep(10);
    assert.equal(p.$(".cf-hints li").textContent, "Birinci");
    assert.match(document.querySelectorAll(".cf-item")[1].textContent, /40 xal/);
});
