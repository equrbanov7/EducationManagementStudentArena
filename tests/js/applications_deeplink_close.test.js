"use strict";
// Sahib 2026-12-15: müraciət modalı bağlanıb səhifə yeniləndikdə yenidən açılmamalıdır.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const base = path.resolve(__dirname, "../../apps/accounts/static/accounts");
const read = name => fs.readFileSync(path.join(base, "js/profile", name), "utf8");

test("closing a deep-linked request removes ?application= so a reload does not reopen it", () => {
    const dom = new JSDOM('<main data-open-application="abc-123"></main>', {
        runScripts: "outside-only",
        url: "https://ems.example/accounts/profile/?section=applications&application=abc-123#top",
    });
    const w = dom.window;
    w.eval(read("applications_core.js"));
    const ns = w.EMSApplications;
    ns.i18n = {}; ns.rules = {}; ns.api = {}; ns.dialogs = { confirm() {} }; w.EMSDelegate = { on() {} };
    ns.root = w.document.querySelector("main");
    ns.root.innerHTML = '<div data-apx-detail><section data-apx-modal-panel></section></div>';
    w.eval(read("applications_detail.js"));
    ns.root.querySelector("[data-apx-detail]").hidden = false;
    assert.equal(ns.detail.requestClose(), true);
    assert.equal(w.location.search, "?section=applications");
    assert.equal(w.location.hash, "#top");
    assert.equal(ns.root.hasAttribute("data-open-application"), false);
    assert.equal(ns.root.querySelector("[data-apx-detail]").hidden, true);
    dom.window.close();
});
