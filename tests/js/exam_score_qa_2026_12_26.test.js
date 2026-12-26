/* İmtahan balı və birgə jurnal: yazılmış, hələ yadda saxlanmamış dəyər səssiz itmir (QA 2026-12-26).
   Birgə jurnalda vaxtı bitən xana, azad olunanların qaralaması, Excel tətbiqinin ön baxış balları, «bal silinmir» qeydi. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");
const ROOT = path.join(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const JOINT = read("apps/registrar/static/registrar/js/joint_journal.js");
const DRAFT = read("static/js/core/form_draft_fields.js") + read("static/js/core/form_draft.js");
const NOW = 1797540200;

function joint(lockIn) {
    const cell = (id, lock) =>
        `<td><div data-joint-cell data-ems-draft-label="Tələbə ${id}"${lock ? ` data-joint-lock-at="${new Date((NOW + lock) * 1000).toISOString()}"` : ""}>` +
        `<input type="hidden" name="orig__L__${id}" value="present|4">` +
        `<select data-joint-attendance name="att__L__${id}"><option value="present" selected>i/e</option><option value="absent">q/b</option></select>` +
        `<input data-joint-score type="number" min="0" max="10" step="1" name="score__L__${id}" value="4"></div></td>`;
    const dom = new JSDOM(
        `<!doctype html><body><main data-joint-journal><form method="post" data-joint-marks-form data-ems-draft="joint-marks" data-ems-draft-cells data-joint-now="${NOW}" data-joint-lock-title="Xana kilidlidir" data-joint-unsaved="Yadda saxlanmayıb:"><table><tr>${cell("E1", lockIn)}${cell("E2", 0)}</tr></table><button type="submit">Yadda saxla</button></form></main></body>`,
        { runScripts: "outside-only", url: "http://localhost/jurnal/birge/x/seminar/", virtualConsole: new VirtualConsole() }
    );
    const { window } = dom;
    window.eval(DRAFT);
    window.eval(JOINT);
    return window;
}
const type = (w, name, value) => {
    const el = w.document.querySelector(`[name="${name}"]`);
    el.value = value;
    el.dispatchEvent(new w.Event("input", { bubbles: true }));
    el.dispatchEvent(new w.Event("change", { bubbles: true }));
};
const boot = () => new Promise((r) => setTimeout(r, 30));

test("vaxtı bitən xananın yazılmış balı göndərilir və səhifədə görünür", async (t) => {
    const w = joint(600);
    t.after(() => w.close());
    await boot();
    type(w, "score__L__E1", "9");
    const editor = w.document.querySelector("[data-joint-cell]");
    editor.setAttribute("data-joint-lock-at", new Date((NOW - 1) * 1000).toISOString()); // müddət bitdi
    const form = w.document.querySelector("form");
    let sent = null;
    w.addEventListener("submit", (event) => {
        sent = new w.FormData(form);
        event.preventDefault();
    });
    type(w, "score__L__E2", "8");
    form.dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
    assert.equal(sent.get("score__L__E1"), "9");
    assert.equal(sent.get("score__L__E2"), "8");
    assert.equal(editor.hidden, true, "xana bağlıdır");
    assert.equal(w.document.querySelector(".joint-unsaved-mark").textContent, "Yadda saxlanmayıb: i/e · 9");
});

test("düzgün olmayan bal vaxt bitəndə göndərişi dayandırmır, amma görünür", async (t) => {
    const w = joint(600);
    t.after(() => w.close());
    await boot();
    type(w, "score__L__E1", "11");
    w.document.querySelector("[data-joint-cell]").setAttribute("data-joint-lock-at", new Date((NOW - 1) * 1000).toISOString());
    const form = w.document.querySelector("form");
    let sent = null;
    w.addEventListener("submit", (event) => {
        sent = new w.FormData(form);
        event.preventDefault();
    });
    form.dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
    assert.equal(sent.has("score__L__E1"), false);
    assert.equal(form.checkValidity(), true);
    assert.match(w.document.querySelector(".joint-unsaved-mark").textContent, /11/);
});

test("toxunulmamış xana vaxt bitəndə göndərilmir, qeyd çıxmır", async (t) => {
    const w = joint(-1);
    t.after(() => w.close());
    await boot();
    const sent = new w.FormData(w.document.querySelector("form"));
    assert.equal(sent.has("score__L__E1"), false);
    assert.equal(w.document.querySelector(".joint-unsaved-mark"), null);
});

test("nəzarət: müddəti bitməyən xana göndərilir", async (t) => {
    const w = joint(600);
    t.after(() => w.close());
    await boot();
    type(w, "score__L__E1", "9");
    const form = w.document.querySelector("form");
    let sent = null;
    w.addEventListener("submit", (event) => {
        sent = new w.FormData(form);
        event.preventDefault();
    });
    form.dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
    assert.equal(sent.get("score__L__E1"), "9");
});

test("kilidlənən xananın dəyəri brauzer qaralamasında qalır", async (t) => {
    const w = joint(600);
    t.after(() => w.close());
    await boot();
    type(w, "score__L__E1", "9");
    w.document.querySelector("[data-joint-cell]").setAttribute("data-joint-lock-at", new Date((NOW - 1) * 1000).toISOString());
    type(w, "score__L__E2", "8");
    const form = w.document.querySelector("form");
    form.addEventListener("submit", () => {});
    form.dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
    const stored = Object.keys(w.localStorage).map((k) => w.localStorage.getItem(k)).join("");
    assert.match(stored, /"score__L__E2[^"]*":"8"/, "qaralama işləyir: " + stored);
    assert.match(stored, /"score__L__E1[^"]*":"9"/, "9 qaralamada yoxdur: " + stored);
});

/* Azad olunanların forması: yazılmamış dəyər varkən səhifədən çıxanda xəbərdarlıq. */
const ESE = ["static/js/ems_ajax_init.js"].concat(
    ["", "_columns", "_appeal", "_clock", "_confirm", "_window", "_draft_store", "_draft", "_draft_guard"].map(
        (n) => `apps/accounts/static/accounts/js/exam_score_entry${n}.js`
    )
);
function ese(t) {
    const dom = new JSDOM(
        '<!doctype html><body><section data-profile-section-panel="exam-score-entry"><div data-ese-root data-user="u1" data-offering="o1" data-assessment="final" data-org="g1" data-draft-url="/d/">' +
            '<form data-ese-form method="post"><input type="hidden" data-ese-question-maxes value=""><table><tbody>' +
            '<tr data-ese-row data-locked="0" data-enrollment="e1" data-student="A" data-final="0" data-has-score="0" data-edit-until="" data-is-changed="0" data-barred="0" data-bonus="0"><td data-ese-final-cell><input type="number" name="score__e1" max="50" value="" data-ese-score data-initial=""><output data-ese-effective></output></td><td><span data-ese-status></span></td></tr>' +
            "</tbody></table><p data-ese-summary></p></form>" +
            '<form method="post" data-ese-exempt-form data-ems-draft="ese-exempt:o1" data-ems-draft-cells data-ems-draft-fields="exempt__*"><input type="number" name="exempt__x1" value=""><input type="hidden" name="orig__exempt__x1" value=""></form></div><div id="eseI18n" data-blank-kept="Bal silinmir"></div></section></body>',
        { runScripts: "outside-only", url: "http://localhost/accounts/imtahan-bali/", virtualConsole: new VirtualConsole() }
    );
    const { window } = dom;
    t.after(() => window.close());
    window.EMSCore = { fetchJSON: () => Promise.resolve({ ok: true, draft: null }) };
    window.fetch = () => Promise.resolve({ status: 200 });
    ESE.map(read).forEach((code) => window.eval(code));
    window.eval(DRAFT);
    window.eval(read("apps/accounts/static/accounts/js/exam_score_entry_blank.js"));
    window.clearInterval(window.__eseCountdown);
    return window;
}
const leaving = (w) => {
    const event = new w.Event("beforeunload", { cancelable: true });
    w.dispatchEvent(event);
    return event.defaultPrevented;
};
test("nəzarət: əsas siyahıda yazılmamış bal çıxışda soruşulur", async (t) => {
    const w = ese(t);
    await boot();
    type(w, "score__e1", "30");
    assert.equal(leaving(w), true);
});
test("azad olunanların yazılmamış yekunu brauzer qaralamasına düşür", async (t) => {
    const w = ese(t);
    await boot();
    type(w, "exempt__x1", "85");
    w.dispatchEvent(new w.Event("pagehide")); // səhifədən çıxış — gözləyən qaralama dərhal yazılır
    const stored = Object.keys(w.localStorage).map((k) => w.localStorage.getItem(k)).join("");
    assert.match(stored, /"exempt__x1[^"]*":"85"/, stored);
});

test("yazılmış bal boşaldılanda «bal silinmir» qeydi çıxır, bal qayıdanda gedir", async (t) => {
    const w = ese(t);
    await boot();
    const input = w.document.querySelector('[name="score__e1"]');
    type(w, "score__e1", "");
    assert.equal(w.document.querySelector("[data-ese-blank-note]"), null, "bazada bal yoxdur");
    input.setAttribute("data-initial", "30");
    type(w, "score__e1", "");
    assert.equal(w.document.querySelectorAll("[data-ese-blank-note]").length, 1);
    assert.equal(w.document.querySelector("[data-ese-blank-note]").textContent, "Bal silinmir");
    type(w, "score__e1", "30");
    assert.equal(w.document.querySelector("[data-ese-blank-note]"), null);
});
