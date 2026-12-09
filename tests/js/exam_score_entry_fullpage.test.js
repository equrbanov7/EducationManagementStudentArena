/* ═══════════════════════════════════════════════════════════════════════════
   «İmtahan balının daxil edilməsi» — tam səhifə rejimi (sahib 2026-12-09: «sol menyu yer tutur, yeni tabda
   tam endə açılsın»). Yoxlanır: `ese_full=1` bayrağı tab üçün yadda qalır (sessionStorage), yönləndirmədən
   sonra URL-də bayraq olmasa da `<html>`-ə sinif qoyulur, başqa bölmədə qoyulmur; düymə rejimi dəyişir.
   Fayl OLDUĞU KİMİ icra olunur.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(ROOT, "apps/accounts/static/accounts/js/exam_score_entry_fullpage.js"), "utf8");

function load(url, storage) {
    const dom = new JSDOM(
        '<!doctype html><html><body><div class="profile-page"><aside class="profile-sidebar"></aside>' +
            '<button type="button" data-ese-fullpage="off" id="off">menyu</button>' +
            '<button type="button" data-ese-fullpage="on" id="on">tam</button></div></body></html>',
        { runScripts: "outside-only", url }
    );
    const { window } = dom;
    if (storage) {
        for (const [key, value] of Object.entries(storage)) {
            window.sessionStorage.setItem(key, value);
        }
    }
    window.eval(SRC);
    return window;
}

const html = (window) => window.document.documentElement.classList.contains("ese-full-page");

test("ese_full=1 turns the mode on and remembers it for this tab", () => {
    const window = load("http://localhost/accounts/profile/?section=exam-score-entry&ese_full=1");
    assert.equal(html(window), true);
    assert.equal(window.sessionStorage.getItem("emsExamScoreEntryFull"), "1");
    window.close();
});

test("after a redirect without the flag the remembered mode still applies", () => {
    const window = load("http://localhost/accounts/profile/?section=exam-score-entry&ese_offering=x", {
        emsExamScoreEntryFull: "1",
    });
    assert.equal(html(window), true);
    window.close();
});

test("other sections and plain tabs keep the sidebar", () => {
    let window = load("http://localhost/accounts/profile/?section=dashboard", { emsExamScoreEntryFull: "1" });
    assert.equal(html(window), false);
    window.close();
    window = load("http://localhost/accounts/profile/?section=exam-score-entry");
    assert.equal(html(window), false);
    window.close();
});

test("buttons switch the mode in place", () => {
    const window = load("http://localhost/accounts/profile/?section=exam-score-entry&ese_full=1");
    window.document.getElementById("off").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.equal(html(window), false);
    assert.equal(window.document.querySelector(".profile-page").classList.contains("profile-page--full"), false);
    assert.equal(window.sessionStorage.getItem("emsExamScoreEntryFull"), null);
    window.document.getElementById("on").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.equal(html(window), true);
    assert.equal(window.sessionStorage.getItem("emsExamScoreEntryFull"), "1");
    window.close();
});
