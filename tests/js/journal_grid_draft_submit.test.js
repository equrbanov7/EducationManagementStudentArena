/* ═══════════════════════════════════════════════════════════════════════════
   Jurnal «Yadda saxla» (tam POST) — QA 2026-12-09: Wi-Fi var, internet yox. POST yolda qırılır, brauzer xəta
   səhifəsi açır; submit-də SİLİNƏN qaralama ilə müəllimin yazdıqları itirdi. İndi submit qaralamanı son vəziyyətdə
   YAZIR; uğurlu yazıdan sonra açılan səhifədə (fərq qalmayanda) qaralamanı `restoreDraft` özü silir.
   journal_grid.js ƏSL DOM-da (jsdom).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

// QA 2026-12-19: hər tabın öz qaralama açarı var (`jdDraft:o1:t:<tab>`) — testlər onu prefikslə tapır.
function draftItem(win, base = "jdDraft:o1") {
    for (let i = 0; i < win.localStorage.length; i += 1) {
        const key = win.localStorage.key(i);
        if (key === base || key.startsWith(base + ":t:")) return win.localStorage.getItem(key);
    }
    return null;
}

const ROOT = path.resolve(__dirname, "..", "..");
const SCRIPT = fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/js/journal_grid_draft_store.js"), "utf8") + "\n" + fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/js/journal_grid.js"), "utf8");
const KEY = "jdDraft:o1";

function page(t, { att = "", draft = null } = {}) {
    const html =
        '<div class="jd-page" data-offering-id="o1"><form data-jd-draft method="post">' +
        '<input type="hidden" name="csrfmiddlewaretoken" value="x">' +
        `<input type="hidden" name="orig__L1__E1" data-jd-orig value="${att}">` +
        `<input type="hidden" name="att__L1__E1" data-jd-att value="${att}">` +
        '<button type="submit">Yadda saxla</button></form></div>';
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    const { window } = dom;
    t.after(() => window.close());
    if (draft) window.localStorage.setItem(KEY, JSON.stringify(draft));
    window.gettext = (s) => s;
    window.interpolate = (s) => s;
    window.EMSDelegate = { on: () => {} };
    window.eval(SCRIPT);
    return window;
}

const field = (window) => window.document.querySelector('[name="att__L1__E1"]');

test("submit keeps the draft (with the latest value) — a broken POST no longer loses the marks", (t) => {
    const window = page(t);
    field(window).value = "absent";
    const form = window.document.querySelector("form[data-jd-draft]");
    form.addEventListener("submit", (event) => event.preventDefault()); // jsdom: gerçək naviqasiya yoxdur
    form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    const stored = JSON.parse(draftItem(window));
    assert.equal(stored["att__L1__E1"], "absent");
    assert.equal("csrfmiddlewaretoken" in stored, false);
});

test("after the POST failed: reopening restores the kept draft", (t) => {
    const window = page(t, { att: "", draft: { orig__L1__E1: "", att__L1__E1: "absent" } });
    assert.equal(field(window).value, "absent");
    assert.ok(draftItem(window), "kept until it is really written");
});

test("after the POST succeeded: the page already shows the value, the draft is removed", (t) => {
    const window = page(t, { att: "absent", draft: { orig__L1__E1: "", att__L1__E1: "absent" } });
    assert.equal(field(window).value, "absent");
    assert.equal(draftItem(window), null);
});

test("a stale draft (cell changed on the server since) is not restored and is removed", (t) => {
    const window = page(t, { att: "present", draft: { orig__L1__E1: "", att__L1__E1: "absent" } });
    assert.equal(field(window).value, "present");
    assert.equal(draftItem(window), null);
});
