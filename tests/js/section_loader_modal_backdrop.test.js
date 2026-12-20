/* Bölmə açıq pəncərənin içindəki linklə dəyişəndə qara pərdə səhifədə qalmamalıdır
   (sahib 2026-12-20: «bildirişdə keçidə klikləyəndə səhifə donur, refresh lazımdır»).
   Göndərilən section_modals.js və section_loader.js OLDUĞU KİMİ icra olunur. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const read = (name) =>
    fs.readFileSync(path.resolve(__dirname, "../../apps/accounts/static/accounts/js/profile", name), "utf8");
const MODALS = read("section_modals.js");
const LOADER = read("section_loader.js");

function makePage({ hideWorks }) {
    const dom = new JSDOM(
        '<!doctype html><html><body class="modal-open" style="overflow: hidden; padding-right: 15px">' +
            '<div id="host"><section data-profile-section-panel="notifications" class="is-active">' +
            '<div class="modal fade show" id="m"></div></section></div>' +
            '<div class="modal-backdrop fade show"></div></body></html>',
        { runScripts: "outside-only", url: "http://localhost/accounts/profile/?section=notifications" }
    );
    const { window } = dom;
    const calls = [];
    window.bootstrap = {
        Modal: { getInstance: (el) => ({ hide: () => { calls.push(el.id); if (hideWorks) { el.classList.remove("show"); } } }) },
    };
    let install;
    window.EMSProfile = { register: (fn) => { install = fn; } };
    window.eval(MODALS);
    window.eval(LOADER);
    const ctx = {
        profilePage: window.document.body,
        sectionsHost: window.document.getElementById("host"),
        profileBaseUrl: "/accounts/profile/",
        ajaxSafeSections: [],
        sectionPanels: [],
        updateSidebarActiveState() {},
        initDebouncedSearchForms() {},
        isMobileViewport: () => false,
    };
    install(ctx);
    return { window, ctx, calls };
}

const NEXT = '<section data-profile-section-panel="system-monitoring"><p>yeni</p></section>';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

for (const hideWorks of [true, false]) {
    test(`swap closes the open modal and sweeps the orphan backdrop (hide ${hideWorks ? "ok" : "rejected"})`, async () => {
        const { window, ctx, calls } = makePage({ hideWorks });
        assert.equal(ctx.replaceSectionHtml("system-monitoring", NEXT, {}), true);
        assert.deepEqual(calls, ["m"]);
        await wait(450);
        assert.equal(window.document.querySelector(".modal-backdrop"), null);
        assert.equal(window.document.body.classList.contains("modal-open"), false);
        assert.equal(window.document.body.style.overflow, "");
        assert.ok(window.document.querySelector('[data-profile-section-panel="system-monitoring"]'));
        window.close();
    });
}

test("a modal opened by the new section keeps its backdrop", async () => {
    const { window, ctx } = makePage({ hideWorks: true });
    ctx.replaceSectionHtml("system-monitoring", '<section data-profile-section-panel="system-monitoring"><div class="modal show"></div></section>', {});
    await wait(450);
    assert.ok(window.document.querySelector(".modal-backdrop"));
    window.close();
});
