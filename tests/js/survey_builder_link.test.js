/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-08: sorğu qurucusu «Ayarlar» → «Sorğu linki» + «Kopyala»
   (apps/surveys/static/surveys/js/builder_link.js) ƏSL kodla, jsdom-da.

   * navigator.clipboard varsa link ona yazılır və «Kopyalandı» görünür;
   * clipboard rədd edəndə / yoxdursa sahə seçilir və execCommand("copy") sınanır;
   * hər ikisi alınmasa səhv mesajı çıxır, link seçili qalır.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const INIT = fs.readFileSync(path.join(ROOT, "static/js/ems_ajax_init.js"), "utf8");
const SCRIPT = fs.readFileSync(path.join(ROOT, "apps/surveys/static/surveys/js/builder_link.js"), "utf8");
const URL = "https://e.example.edu/sorgu/s/0f1e2d3c-4b5a-6978-8a9b-acbdcedfe0f1/";

const HTML =
    '<section data-svb-share data-copied="Kopyalandı" data-failed="Alınmadı">' +
    '<input type="text" readonly value="' + URL + '" data-svb-share-url>' +
    '<button type="button" data-svb-share-copy>Kopyala</button>' +
    '<p data-svb-share-status role="status" hidden></p></section>';

async function page({ clipboard, execCommand, secure = true }) {
    const dom = new JSDOM("<!doctype html><html><body>" + HTML + "</body></html>", {
        runScripts: "outside-only",
        url: "https://e.example.edu/accounts/profile/?section=surveys-builder",
    });
    const { window } = dom;
    if (window.document.readyState === "loading") {
        await new Promise((resolve) => window.document.addEventListener("DOMContentLoaded", resolve));
    }
    Object.defineProperty(window, "isSecureContext", { value: secure, configurable: true });
    Object.defineProperty(window.navigator, "clipboard", { value: clipboard, configurable: true });
    const execCalls = [];
    window.document.execCommand = function (name) {
        execCalls.push({ name });
        return execCommand ? execCommand(name) : false;
    };
    window.eval(INIT);
    window.eval(SCRIPT);
    return { window, execCalls };
}

async function clickCopy(window) {
    window.document.querySelector("[data-svb-share-copy]").click();
    // writeText Promise-i və then-zənciri bitsin.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    return window.document.querySelector("[data-svb-share-status]");
}

test("clipboard API: the link is written and «Kopyalandı» is shown", async () => {
    const written = [];
    const clipboard = { writeText: (text) => (written.push(text), Promise.resolve()) };
    const { window, execCalls } = await page({ clipboard });
    const status = await clickCopy(window);
    assert.deepEqual(written, [URL]);
    assert.equal(execCalls.length, 0, "clipboard işləyəndə execCommand çağırılmır");
    assert.equal(status.hidden, false);
    assert.equal(status.textContent, "Kopyalandı");
    assert.ok(status.classList.contains("is-ok"));
});

test("clipboard rejected: falls back to select + execCommand('copy')", async () => {
    const clipboard = { writeText: () => Promise.reject(new Error("NotAllowedError")) };
    const { window, execCalls } = await page({ clipboard, execCommand: () => true });
    const status = await clickCopy(window);
    assert.equal(execCalls.length, 1);
    assert.equal(execCalls[0].name, "copy");
    const input = window.document.querySelector("[data-svb-share-url]");
    assert.equal(window.document.activeElement, input, "fallback sahəni fokuslayıb seçir");
    assert.equal(status.textContent, "Kopyalandı");
});

test("no clipboard API (insecure context): uses execCommand directly", async () => {
    const written = [];
    const clipboard = { writeText: (text) => (written.push(text), Promise.resolve()) };
    const { window, execCalls } = await page({ clipboard, secure: false, execCommand: () => true });
    const status = await clickCopy(window);
    assert.deepEqual(written, [], "təhlükəsiz olmayan kontekstdə clipboard API işlədilmir");
    assert.equal(execCalls.length, 1);
    assert.equal(status.textContent, "Kopyalandı");
});

test("both paths fail: error message, link stays selected", async () => {
    const { window } = await page({ clipboard: undefined, execCommand: () => false });
    const status = await clickCopy(window);
    assert.equal(status.hidden, false);
    assert.equal(status.textContent, "Alınmadı");
    assert.ok(status.classList.contains("is-error"));
    const input = window.document.querySelector("[data-svb-share-url]");
    assert.equal(window.document.activeElement, input);
    assert.equal(input.selectionStart, 0);
    assert.equal(input.selectionEnd, URL.length);
});

test("delegation survives an AJAX swap of the settings panel", async () => {
    const written = [];
    const clipboard = { writeText: (text) => (written.push(text), Promise.resolve()) };
    const { window } = await page({ clipboard });
    // Redaktor XHR ilə yenidən render olunur — bölmə tamamilə əvəzlənir.
    window.document.body.innerHTML = HTML.replace(URL, URL + "?v=2");
    window.document.dispatchEvent(new window.CustomEvent("profile:section:loaded", { detail: { section: "x" } }));
    const status = await clickCopy(window);
    assert.deepEqual(written, [URL + "?v=2"]);
    assert.equal(status.textContent, "Kopyalandı");
});
