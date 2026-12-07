"use strict";
/* «Müraciəti bağla» (sahib 2026-12-08): düymə yalnız server `close_with_reason` icazəsi verəndə
 * görünür, səbəb dialoqu açılır, qısa səbəb göndərilmir, düzgün səbəb öz əməli ilə gedir. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { JSDOM } = require("jsdom");
const base = path.resolve(__dirname, "../../apps/accounts/static/accounts/js/profile");
const read = name => fs.readFileSync(path.join(base, name), "utf8");

function setup() {
    const dom = new JSDOM('<main data-max-close-reason="1000"></main>' +
        '<div data-apx-files-scope data-apx-dialog="reason" hidden><div class="apx-dlg__panel">' +
        '<h3 data-apx-reason-title></h3><div data-apx-reason-sub></div><ul data-apx-errors hidden></ul>' +
        '<label data-apx-reason-label></label><textarea data-apx-note></textarea><div data-apx-counter></div>' +
        '<div data-apx-reason-files><div data-apx-picked></div></div>' +
        '<button data-apx-reason-send></button></div></div>', { runScripts: "outside-only" });
    const w = dom.window;
    w.eval(read("applications_core.js"));
    const ns = w.EMSApplications;
    ns.root = w.document.body;
    ns.root.dataset.maxCloseReason = "1000";
    ns.rules = { note: 10 };
    ns.api = {};
    ns.i18n = { closeApplication: "Müraciəti bağla", closeReasonLabel: "Müraciət niyə bağlanır?" };
    w.EMSReady = {};
    w.EMSDelegate = { on: (type, selector, callback) => w.document.addEventListener(type, event => {
        const node = event.target.closest(selector);
        if (node) callback(event, node);
    }) };
    const calls = [];
    ns.submitAction = (id, action, fields) => { calls.push({ id, action, fields }); return Promise.resolve(); };
    w.eval(read("applications_dialogs.js"));
    w.eval(read("applications_content.js"));
    return { dom, w, ns, calls };
}

const wait = () => new Promise(resolve => setTimeout(resolve, 80));

test("close button follows the server's allowed_actions", async () => {
    const { dom, w, ns } = setup();
    await wait();
    const app = { id: "a1", number: "MR-1", subject: "Mövzu", content_actions: {}, allowed_actions: ["close_with_reason"] };
    w.document.querySelector("main").innerHTML = ns.contentButtons(app);
    const button = w.document.querySelector("[data-apx-close-application]");
    assert.ok(button);
    assert.equal(button.textContent, "Müraciəti bağla");
    app.allowed_actions = [];
    assert.equal(ns.contentButtons(app), "");
    dom.window.close();
});

test("close dialog demands a reason and sends close_with_reason", async () => {
    const { dom, w, ns, calls } = setup();
    await wait();
    const app = { id: "a1", number: "MR-1", subject: "Mövzu", content_actions: {}, allowed_actions: ["close_with_reason"] };
    ns.current = app;
    w.document.querySelector("main").innerHTML = ns.contentButtons(app);
    w.document.querySelector("[data-apx-close-application]").click();
    const box = w.document.querySelector('[data-apx-dialog="reason"]');
    assert.equal(box.hidden, false);
    assert.equal(box.querySelector("[data-apx-reason-title]").textContent, "Müraciəti bağla");
    assert.equal(box.querySelector("[data-apx-reason-send]").textContent, "Müraciəti bağla");
    const note = box.querySelector("[data-apx-note]");
    assert.equal(note.maxLength, 1000);
    note.value = "qısa";
    box.querySelector("[data-apx-reason-send]").click();
    assert.equal(calls.length, 0);
    assert.equal(box.querySelector("[data-apx-errors]").hidden, false);
    note.value = "  Problem həll olundu, köməyə ehtiyac yoxdur.  ";
    box.querySelector("[data-apx-reason-send]").click();
    await Promise.resolve();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].action, "close_with_reason");
    assert.equal(calls[0].id, "a1");
    assert.equal(calls[0].fields.text, "Problem həll olundu, köməyə ehtiyac yoxdur.");
    dom.window.close();
});
