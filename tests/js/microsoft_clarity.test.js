/* microsoft_clarity.js — jurnal yazılarının Clarity-də tapılması və əlçatmaz Clarity-nin izi (sahib 2026-12-23). */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const SRC = fs.readFileSync(path.resolve(__dirname, "../../static/js/microsoft_clarity.js"), "utf8");
const ID = "0d82dc92-f3b3-44b0-85a4-386b5036c5c6";

function run(url, data) {
    const dom = new JSDOM("<body><script></script></body>", { runScripts: "outside-only", url });
    const w = dom.window;
    const calls = [];
    w.fetch = (u) => { calls.push(u); return Promise.resolve(); };
    Object.defineProperty(w.document, "currentScript", { value: { dataset: data, src: "http://localhost/static/js/microsoft_clarity.js?v=1" } });
    w.eval(SRC);
    return { w, calls, queue: [...(w.clarity && w.clarity.q ? w.clarity.q : [])].map((args) => [...args]) };
}

test("the recording carries the user number and the journal id, nothing personal", () => {
    const p = run(`http://localhost/jurnal/${ID}/?jt=seminar`, { clarityId: "x", clarityUser: "42" });
    assert.deepEqual(p.queue.map((c) => c.join(" ")), ["identify 42", `set jurnal ${ID}`]);
    assert.equal(run("http://localhost/", { clarityId: "x" }).queue.length, 0);
    assert.equal(run("http://localhost/", { clarityId: "" }).w.clarity, undefined);
});

test("a computer that cannot reach Clarity leaves one line in our own server log", () => {
    const p = run("http://localhost/", { clarityId: "x" });
    const tag = p.w.document.querySelector("script[src*='clarity.ms']");
    tag.onerror();
    tag.onerror();
    assert.deepEqual(p.calls, ["http://localhost/static/js/microsoft_clarity.js?blocked=1"]);
});
