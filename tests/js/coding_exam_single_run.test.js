/* Praktiki imtahan: bir əməliyyat = bir icra (QA 2026-12-20).
   Terminalın son sətrində təkrar Enter və ya «icraçı məşğuldur» gözləməsində düymə ikinci icranı başladırdı.
   Göndərilən runner.js OLDUĞU KİMİ yüklənir (ES modul → data: URL). */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const DIR = path.resolve(__dirname, "../../apps/exams/static/exams/js/coding_exam");
const asModule = (code) => "data:text/javascript;base64," + Buffer.from(code, "utf8").toString("base64");

async function loadRunner() {
    const utils = asModule(fs.readFileSync(path.join(DIR, "utils.js"), "utf8"));
    const source = fs.readFileSync(path.join(DIR, "runner.js"), "utf8");
    const linked = source.replace(/from\s+'\.\/utils\.js[^']*'/, `from '${utils}'`);
    assert.notEqual(linked, source, "utils import tapılmadı");
    return (await import(asModule(linked))).installRunner;
}

async function makeContext(respond) {
    const dom = new JSDOM('<!doctype html><pre id="out"></pre><button id="run"></button>', { url: "http://localhost/" });
    const timers = [];
    global.document = dom.window.document;
    global.window = { setTimeout: (fn, ms) => timers.push({ fn, ms }), location: dom.window.location };
    const calls = [];
    const noop = () => {};
    const ctx = {
        i18n: {},
        config: { runUrl: "/run/" },
        files: [],
        outputNode: dom.window.document.getElementById("out"),
        runBtn: dom.window.document.getElementById("run"),
        currentQuestion: () => ({ id: 1, files: [{ name: "main.py", content: 'a = input("a: ")', is_main: true }] }),
        currentFile: () => null,
        getSelectedLanguage: () => "python",
        collectPayload: () => ({}),
        shouldRunInBrowser: () => false,
        requestJson: (url) => {
            calls.push(url);
            return respond(calls.length);
        },
        syncEditorToFile: noop,
        syncStdinToQuestion: noop,
        setStatus: noop,
        setConsoleMeta: noop,
        switchTab: noop,
        updateStdinHint: noop,
    };
    (await loadRunner())(ctx);
    ctx.applyRunResult = noop;
    ctx.setTerminalText = noop;
    return { dom, ctx, calls, timers };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("a second Enter in the finished terminal does not start another run", async () => {
    const { dom, ctx, calls } = await makeContext(() => new Promise(() => {}));
    ctx.runCode();
    const input = dom.window.document.querySelector("input");
    assert.ok(input, "terminal giriş xanası açılmalıdır");
    input.value = "5";
    const enter = () => input.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter" }));
    enter();
    enter();
    assert.equal(calls.length, 1);
});

test("the Run button stays locked while an automatic retry is waiting", async () => {
    const busy = Object.assign(new Error("busy"), { payload: { retry_after_seconds: 2 } });
    const { ctx, calls, timers } = await makeContext((n) => (n === 1 ? Promise.reject(busy) : Promise.resolve({})));
    ctx.performBackendRun();
    await settle();
    await settle();
    assert.equal(ctx.runBtn.disabled, true);
    ctx.runCode();
    assert.equal(calls.length, 1, "gözləmə vaxtı əl ilə ikinci icra başlamamalıdır");

    timers.find((timer) => timer.ms === 2000).fn();
    await settle();
    await settle();
    assert.equal(calls.length, 2);
    assert.equal(ctx.runBtn.disabled, false);
});
