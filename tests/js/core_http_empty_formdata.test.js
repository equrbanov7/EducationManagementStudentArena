/* Sahib 2026-12-03: EMSCore.fetchJSON boş FormData-nı gövdəsiz göndərir.

   Brauzer sahəsiz FormData-nı `multipart/form-data` gövdəsi kimi göndərir; prod-un Daphne/Twisted qatı onu parse edə
   bilmir və sorğu Django-ya çatmadan boş «400 Bad Request» alır (nəzarət otağında «Bərpa et» belə ölü idi).
   Gövdəsiz POST eyni mənanı verir (request.POST boş) və hər serverdə keçir. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const HTTP = fs.readFileSync(path.join(ROOT, "static/js/core/http.js"), "utf8");

function load() {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/exams/q/supervision/",
    });
    const w = dom.window;
    const calls = [];
    w.fetch = (url, init) => {
        calls.push({ url, init });
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{"success": true}') });
    };
    w.EMSCore = { getCsrfToken: () => "tok" };
    w.eval(HTTP);
    return { w, calls };
}

test("fetchJSON: an empty FormData is sent as a body-less POST (never an empty multipart)", async () => {
    const { w, calls } = load();
    try {
        const payload = await w.EMSCore.fetchJSON("/x/resume/", { method: "POST", body: new w.FormData() });
        assert.equal(payload.success, true);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].init.method, "POST");
        assert.equal(calls[0].init.body, undefined);
        assert.equal(calls[0].init.headers["X-CSRFToken"], "tok");
    } finally { w.close(); }
});

test("fetchJSON: a FormData with fields is passed through unchanged", async () => {
    const { w, calls } = load();
    try {
        const body = new w.FormData();
        body.append("grant_extra_chance", "0");
        await w.EMSCore.fetchJSON("/x/resume/", { method: "POST", body: body });
        assert.equal(calls[0].init.body, body);
    } finally { w.close(); }
});

test("fetchJSON: JSON data and string bodies are untouched", async () => {
    const { w, calls } = load();
    try {
        await w.EMSCore.fetchJSON("/x/", { method: "POST", data: { a: 1 } });
        await w.EMSCore.fetchJSON("/y/", { method: "POST", body: "grant_extra_chance=1" });
        assert.equal(calls[0].init.body, '{"a":1}');
        assert.equal(calls[0].init.headers["Content-Type"], "application/json");
        assert.equal(calls[1].init.body, "grant_extra_chance=1");
    } finally { w.close(); }
});
