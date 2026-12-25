/* ═══════════════════════════════════════════════════════════════════════════
   «İmtahan balının daxil edilməsi» — brauzerin RƏQƏM SAYMADIĞI yazı (2026-12-25, yazı ardıcıllığı auditi).

   `<input type="number">`-a «7,5» / «12-» yazılanda (Firefox hər simvolu qəbul edir) brauzer `value`-nu BOŞ qaytarır və
   `validity.badInput` qoyur. Əvvəl sətir «toxunulmayıb» sayılırdı: ekranda yazı görünür, «Yadda saxla» isə onu
   səssizcə atırdı («yazdım, saxlanmadı»). İndi sətir XƏTALIDIR — say «xətalı»dır və yadda saxlama bloklanır.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + exam_score_entry).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const INIT = read("static/js/ems_ajax_init.js");
const ENTRY = read("apps/accounts/static/accounts/js/exam_score_entry.js");

function row(enrollment, score) {
    return (
        `<tr class="ese-row" data-ese-row data-locked="0" data-enrollment="${enrollment}" data-final="0"` +
        ` data-student="${enrollment}" data-has-score="${score ? 1 : 0}" data-is-changed="0" data-barred="0" data-bonus="0">` +
        `<td data-ese-final-cell><input type="number" name="score__${enrollment}" max="50" value="${score}"` +
        ` data-ese-score data-initial="${score}"><output data-ese-effective></output></td>` +
        "<td><span data-ese-status></span></td></tr>"
    );
}

async function makeWindow(rows) {
    const html =
        '<!doctype html><html><body><div class="ese" data-ese-root data-user="u1" data-offering="o1" data-assessment="final">' +
        '<form data-ese-form method="post"><table><tbody>' + rows.join("") + "</tbody></table>" +
        "<p data-ese-summary></p></form></div></body></html>";
    const { window } = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/accounts/profile/" });
    window.eval(INIT);
    window.eval(ENTRY);
    await new Promise((resolve) => setTimeout(resolve, 0));
    return window;
}

/* Brauzerin davranışı: rəqəm olmayan yazı — `value` boş, `validity.badInput` doğru. */
function typeGarbage(window, name) {
    const input = window.document.querySelector(`[name="${name}"]`);
    input.value = "";
    Object.defineProperty(input, "validity", { configurable: true, get: () => ({ badInput: true }) });
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    return input;
}

test("text the browser cannot read as a number makes the row invalid, not untouched", async () => {
    const window = await makeWindow([row("e1", ""), row("e2", "30")]);
    const api = window.EMSExamScoreEntry;
    const host = window.document.querySelector("[data-ese-root]");
    assert.equal(api.summarize(host).invalid, 0);

    const input = typeGarbage(window, "score__e1");
    const summary = api.summarize(host);
    assert.equal(summary.invalid, 1); // «Yadda saxla» bloklanır (`_confirm.js` `summary.invalid`)
    assert.equal(summary.untouched, 1);
    assert.equal(input.getAttribute("aria-invalid"), "true");
    assert.ok(input.closest("[data-ese-row]").classList.contains("is-invalid"));
    window.close();
});

test("an empty cell and 0 stay distinct: empty is untouched, 0 is a write", async () => {
    const window = await makeWindow([row("e1", ""), row("e2", "")]);
    const api = window.EMSExamScoreEntry;
    const host = window.document.querySelector("[data-ese-root]");
    const zero = window.document.querySelector('[name="score__e2"]');
    zero.value = "0";
    zero.dispatchEvent(new window.Event("input", { bubbles: true }));
    const summary = api.summarize(host);
    assert.deepEqual([summary.writes, summary.invalid, summary.untouched], [1, 0, 1]);
    assert.equal(api.rowState(zero.closest("[data-ese-row]")).value, "0");
    window.close();
});
