/* Öz filmi olmayan bölməyə keçəndə «Bölmənin videosu» gizlənir, «Addım-addım izah» qalır. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const LOADER = fs.readFileSync(
    path.resolve(__dirname, "../../apps/accounts/static/accounts/js/profile/section_loader.js"), "utf8"
);

test("the video button follows the list from the server", () => {
    const { window } = new JSDOM(
        '<!doctype html><html><body><a data-cabinet-section-steps href="/p/?section=faq&faq_topic=x"></a>' +
            '<a data-cabinet-section-help data-no-film="my-esign esd-documents" data-pattern="/faq/section/SECTIONKEY/"></a>' +
            '<div id="host"></div></body></html>',
        { runScripts: "outside-only", url: "http://localhost/p/?section=x" }
    );
    let install;
    window.EMSProfile = { register: (fn) => { install = fn; } };
    window.eval(LOADER);
    const ctx = {
        profilePage: window.document.body,
        sectionsHost: window.document.getElementById("host"),
        profileBaseUrl: "/p/",
        ajaxSafeSections: [],
        sectionPanels: [],
        updateSidebarActiveState() {},
        initDebouncedSearchForms() {},
        isMobileViewport: () => false,
    };
    install(ctx);
    const video = window.document.querySelector("[data-cabinet-section-help]");
    const steps = window.document.querySelector("[data-cabinet-section-steps]");
    for (const [section, noVideo, noSteps] of [
        ["my-esign", true, false],
        ["notifications", false, false],
        ["esign", false, false],
        ["faq", true, true],
    ]) {
        assert.equal(ctx.replaceSectionHtml(section, `<section data-profile-section-panel="${section}"></section>`, {}), true);
        assert.deepEqual([video.hidden, steps.hidden], [noVideo, noSteps], section);
    }
    window.close();
});
