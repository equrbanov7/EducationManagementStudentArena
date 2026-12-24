/* Dərs pəncərəsi (2026-12-24): müəllimin seçimi gecikən ad cavabı ilə əvəz olunmur, ikiqat göndəriş getmir. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const JS = (name) => fs.readFileSync(path.resolve(__dirname, "../../apps/registrar/static/registrar/js", name), "utf8");
const dom = (body) => new JSDOM(`<body>${body}</body>`, { runScripts: "outside-only", url: "http://localhost/" }).window;

test("a teacher picked while the default name is still loading is kept", async () => {
    const w = dom('<div data-jd-lesson-modal><input type="hidden" value="1" data-jd-lesson-instructor data-search-url="/t/"><div class="js-jdt-teacher"></div></div>');
    let value = "";
    let changed = null;
    let answer = null;
    w.EMSSearchableSelect = {
        create: (root, options) => {
            changed = options.onChange;
            return { value: () => value, reset: () => { value = ""; changed(); }, setValue: (id) => { value = String(id); changed(); } };
        },
    };
    w.fetch = () => new Promise((resolve) => { answer = resolve; });
    w.eval(JS("journal_lesson_teacher_picker.js"));
    const hidden = w.document.querySelector("[data-jd-lesson-instructor]");
    w.EMSJournalLessonTeacher.show("1", "");
    assert.equal(hidden.value, "1");
    value = "2"; // müəllim özü seçir
    changed();
    assert.equal(hidden.value, "2");
    answer({ ok: true, json: () => Promise.resolve({ results: [{ id: 1, text: "A" }] }) });
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setImmediate(r));
    assert.equal(hidden.value, "2");
    assert.equal(value, "2");
});

test("the lesson form is sent once; the page coming back from the cache can send again", () => {
    const w = dom("<form data-jd-lesson-form><button type=submit>ok</button></form>");
    w.eval(JS("journal_submit_guard.js"));
    const form = w.document.querySelector("form");
    const submit = () => {
        const event = new w.Event("submit", { bubbles: true, cancelable: true });
        form.dispatchEvent(event);
        return !event.defaultPrevented;
    };
    assert.equal(submit(), true);
    assert.equal(submit(), false);
    const back = new w.Event("pageshow");
    Object.defineProperty(back, "persisted", { value: true });
    w.dispatchEvent(back);
    assert.equal(submit(), true);
});
