/* ═══════════════════════════════════════════════════════════════════════════
   «İmtahan balının daxil edilməsi» — «Güzəşt» dialoqu (sahib 2026-12-08).

   Sahib: «Güzəşt o balın üzərinə gəlir, yekunu keçməsin — tələbə 70 yığıb, güzəşt 2 → 72».
   Yoxlanır: tavan (komponent maks + yekun ≤ 100) və «Ən çox N bal güzəşt verilə bilər» mesajı; sətir düyməsi
   dialoqu sətrin data-atributları ilə doldurur, canlı önbaxış «İmtahan: 31 → 33 · Yekun: 70 → 72»; göndərmədə
   sənədsiz / tavanı aşan məbləğ dayandırılır; ləğvdə qeyd məcburi; `grade()` güzəşti yekuna əlavə edir.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + exam_score_entry + _concession).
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
const CONCESSION = read("apps/accounts/static/accounts/js/exam_score_entry_concession.js");

const BODY_ATTRS =
    'data-label-component="İmtahan" data-label-total="Yekun" data-msg-cap="Ən çox __N__ bal güzəşt verilə bilər."' +
    ' data-msg-amount="tam ədəd" data-msg-document="sənəd" data-msg-decider="qərar" data-msg-note="qeyd"' +
    ' data-msg-name="ad soyad" data-msg-reason="səbəb" data-msg-type="tip" data-msg-size="ölçü"' +
    ' data-msg-no-score="əvvəlcə balı yadda saxlayın" data-msg-locked="kilidli"' +
    ' data-doc-required="1" data-accept=".pdf,.doc,.docx,.jpg" data-max-mb="25"';

function dialogs() {
    return (
        '<div class="ems-overlay" id="eseConcessionDialog" hidden><form data-ese-concession-form="grant">' +
        '<p data-ems-form-error hidden></p><input type="hidden" name="enrollment_id" value="" data-ese-con-enrollment>' +
        `<div data-ese-concession-body="grant" ${BODY_ATTRS}><b data-ese-con-student></b>` +
        '<p data-ese-con-blocked hidden></p><div data-ese-con-fields><p data-ese-con-dirty hidden></p>' +
        '<input type="number" name="amount" data-ese-con-amount><span data-ese-con-limit></span>' +
        '<select name="decided_by" data-ese-con-decider><option value="">yoxdur</option><option value="7" selected>İM</option></select>' +
        '<input type="text" name="granter_name" data-ese-con-granter>' +
        '<p data-ese-con-preview></p><input type="file" name="evidence" data-ese-con-evidence>' +
        '<textarea name="note" data-ese-con-note></textarea></div></div><button type="submit">OK</button></form></div>' +
        '<div class="ems-overlay" id="eseConcessionRevokeDialog" hidden><form data-ese-concession-form="revoke">' +
        '<p data-ems-form-error hidden></p><input type="hidden" name="enrollment_id" value="" data-ese-con-enrollment>' +
        `<div data-ese-concession-body="revoke" ${BODY_ATTRS}><b data-ese-con-student></b><span data-ese-con-current></span>` +
        '<p data-ese-con-blocked hidden></p><div data-ese-con-fields>' +
        '<p data-ese-con-decider-line hidden><span data-ese-con-decider></span></p>' +
        '<textarea name="note" data-ese-con-note></textarea></div></div><button type="submit">OK</button></form></div>'
    );
}

async function makeWindow() {
    const html =
        '<!doctype html><html><body><section data-profile-section-panel="exam-score-entry">' +
        '<div class="ese" data-ese-root><table><tbody>' +
        '<tr data-ese-row data-enrollment="e1" data-bonus="0" data-barred="0" data-concession="2">' +
        '<td data-ese-entry="37">37</td><td><button type="button" data-ese-concession-open="revoke" data-enrollment="e1"' +
        ' data-student="Əliyev Əli" data-concession="+2" data-decider="Rəhbər R.">+2</button></td></tr>' +
        '<tr data-ese-row data-enrollment="e2" data-bonus="0" data-barred="0" data-concession="0">' +
        '<td data-ese-entry="39">39</td><td><button type="button" data-ese-concession-open="grant" data-enrollment="e2"' +
        ' data-student="Məmmədova Leyla" data-current="31" data-cap="50" data-raw-total="70" data-max="19" data-blocked="">+</button></td></tr>' +
        '<tr data-ese-row class="is-dirty" data-enrollment="e3" data-bonus="0" data-barred="0" data-concession="0">' +
        '<td data-ese-entry="20">20</td><td><button type="button" data-ese-concession-open="grant" data-enrollment="e3"' +
        ' data-student="Həsənov Orxan" data-current="" data-cap="" data-raw-total="" data-max="" data-blocked="no_score"' +
        ' id="unsaved">+</button></td></tr>' +
        `</tbody></table>${dialogs()}</div></section></body></html>`;
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/accounts/profile/" });
    const { window } = dom;
    window.eval(INIT);
    window.eval(ENTRY);
    window.eval(CONCESSION);
    window.EMSOverlay = {
        opened: [],
        open(el) {
            el.hidden = false;
            this.opened.push(el.id);
        },
    };
    return window;
}

const $ = (window, selector) => window.document.querySelector(selector);
const click = (window, el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

function typeAmount(window, value) {
    const input = $(window, "#eseConcessionDialog [data-ese-con-amount]");
    input.value = value;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
}

function submit(window, id) {
    const form = $(window, `#${id} form`);
    const event = new window.Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(event);
    return { prevented: event.defaultPrevented, error: form.querySelector("[data-ems-form-error]") };
}

test("max amount respects component cap and the 100-point total", async () => {
    const window = await makeWindow();
    const api = window.EMSExamScoreEntryConcession;
    assert.equal(api.maxAmount(31, 50, 70), 19);
    assert.equal(api.maxAmount(48, 50, 60), 2);
    assert.equal(api.maxAmount(40, 50, 99), 1);
    assert.equal(api.maxAmount(29, 30, 55.5), 1);
    assert.equal(api.maxAmount(50, 50, 80), 0);
    const ok = api.preview({ current: 31, cap: 50, rawTotal: 70 }, "2");
    assert.equal(ok.ok, true);
    assert.deepEqual(Array.from(ok.component), [31, 33]);
    assert.deepEqual(Array.from(ok.total), [70, 72]);
    assert.equal(api.preview({ current: 40, cap: 50, rawTotal: 99 }, "2").error, "cap");
    assert.equal(api.preview({ current: 40, cap: 50, rawTotal: 90 }, "1.5").error, "amount");
    assert.equal(api.preview({ current: 40, cap: 50, rawTotal: 90 }, "").ok, false);
    window.close();
});

test("grant button fills the dialog and shows the live preview «70 → 72»", async () => {
    const window = await makeWindow();
    click(window, $(window, '[data-ese-concession-open="grant"][data-enrollment="e2"]'));
    assert.deepEqual(window.EMSOverlay.opened, ["eseConcessionDialog"]);
    assert.equal($(window, "#eseConcessionDialog [data-ese-con-enrollment]").value, "e2");
    assert.equal($(window, "#eseConcessionDialog [data-ese-con-student]").textContent, "Məmmədova Leyla");
    assert.equal($(window, "[data-ese-con-limit]").textContent, "Ən çox 19 bal güzəşt verilə bilər.");
    typeAmount(window, "2");
    assert.equal($(window, "[data-ese-con-preview]").textContent, "İmtahan: 31 → 33 · Yekun: 70 → 72");
    typeAmount(window, "25");
    assert.equal($(window, "[data-ese-con-preview]").classList.contains("is-invalid"), true);
    window.close();
});

function setFile(window, file) {
    const input = $(window, "#eseConcessionDialog [data-ese-con-evidence]");
    Object.defineProperty(input, "files", { configurable: true, value: file ? [file] : [] });
}

test("submit is blocked over the cap, without name / reason / document, and for a wrong file type", async () => {
    const window = await makeWindow();
    click(window, $(window, '[data-ese-concession-open="grant"][data-enrollment="e2"]'));
    typeAmount(window, "20");
    let result = submit(window, "eseConcessionDialog");
    assert.equal(result.prevented, true);
    assert.equal(result.error.textContent, "Ən çox 19 bal güzəşt verilə bilər.");
    assert.equal(result.error.hidden, false);
    typeAmount(window, "2");
    // Siyahıda «yoxdur» seçilib, ad yazılmayıb → ad soyad.
    $(window, "#eseConcessionDialog [data-ese-con-decider]").value = "";
    assert.equal(submit(window, "eseConcessionDialog").error.textContent, "ad soyad");
    $(window, "#eseConcessionDialog [data-ese-con-granter]").value = "Vüsalə";
    assert.equal(submit(window, "eseConcessionDialog").error.textContent, "ad soyad");
    $(window, "#eseConcessionDialog [data-ese-con-granter]").value = "Vüsalə  Məmmədova";
    assert.equal(submit(window, "eseConcessionDialog").error.textContent, "səbəb");
    $(window, "#eseConcessionDialog [data-ese-con-note]").value = "Rektorun əmri";
    assert.equal(submit(window, "eseConcessionDialog").error.textContent, "sənəd");
    setFile(window, { name: "qerar.xlsx", size: 100 });
    assert.equal(submit(window, "eseConcessionDialog").error.textContent, "tip");
    setFile(window, { name: "qerar.pdf", size: 26 * 1024 * 1024 });
    assert.equal(submit(window, "eseConcessionDialog").error.textContent, "ölçü");
    setFile(window, { name: "Qerar.DOCX", size: 2048 });
    result = submit(window, "eseConcessionDialog");
    assert.equal(result.prevented, false);
    assert.equal(result.error.hidden, true);
    window.close();
});

test("2026-12-15: setting OFF — no document is needed, name and reason still are, a chosen file is still checked", async () => {
    const window = await makeWindow();
    $(window, "#eseConcessionDialog [data-ese-concession-body]").setAttribute("data-doc-required", "0");
    click(window, $(window, '[data-ese-concession-open="grant"][data-enrollment="e2"]'));
    typeAmount(window, "2");
    $(window, "#eseConcessionDialog [data-ese-con-decider]").value = "";
    assert.equal(submit(window, "eseConcessionDialog").error.textContent, "ad soyad");
    $(window, "#eseConcessionDialog [data-ese-con-granter]").value = "Vüsalə Məmmədova";
    assert.equal(submit(window, "eseConcessionDialog").error.textContent, "səbəb");
    $(window, "#eseConcessionDialog [data-ese-con-note]").value = "əmr";
    setFile(window, { name: "qerar.xlsx", size: 100 });
    assert.equal(submit(window, "eseConcessionDialog").error.textContent, "tip");
    setFile(window, null);
    assert.equal(submit(window, "eseConcessionDialog").prevented, false);
    window.close();
});

test("selected person from the list is enough without typing a name", async () => {
    const window = await makeWindow();
    click(window, $(window, '[data-ese-concession-open="grant"][data-enrollment="e2"]'));
    typeAmount(window, "2");
    $(window, "#eseConcessionDialog [data-ese-con-note]").value = "əmr";
    setFile(window, { name: "q.doc", size: 10 });
    assert.equal(submit(window, "eseConcessionDialog").prevented, false);
    window.close();
});

test("REGRESSION 2026-12-09: unsaved row opens the dialog with a clear message instead of doing nothing", async () => {
    const window = await makeWindow();
    click(window, $(window, "#unsaved"));
    assert.deepEqual(window.EMSOverlay.opened, ["eseConcessionDialog"]);
    const blocked = $(window, "#eseConcessionDialog [data-ese-con-blocked]");
    assert.equal(blocked.hidden, false);
    assert.equal(blocked.textContent, "əvvəlcə balı yadda saxlayın");
    assert.equal($(window, "#eseConcessionDialog [data-ese-con-fields]").hidden, true);
    assert.equal($(window, '#eseConcessionDialog [type="submit"]').disabled, true);
    assert.equal(submit(window, "eseConcessionDialog").prevented, true);
    // Sonra adi sətir — mesaj gizlənir, sahələr və «Təsdiq» qayıdır.
    click(window, $(window, '[data-ese-concession-open="grant"][data-enrollment="e2"]'));
    assert.equal(blocked.hidden, true);
    assert.equal($(window, "#eseConcessionDialog [data-ese-con-fields]").hidden, false);
    assert.equal($(window, '#eseConcessionDialog [type="submit"]').disabled, false);
    window.close();
});

test("pure helpers: name and document checks", async () => {
    const window = await makeWindow();
    const api = window.EMSExamScoreEntryConcession;
    assert.equal(api.nameOk(" Ali   Veli "), true);
    assert.equal(api.nameOk("Ali"), false);
    assert.equal(api.documentError(null, ".pdf,.docx", 25), "missing");
    assert.equal(api.documentError({ name: "a.DOCX", size: 1 }, ".pdf,.docx", 25), "");
    assert.equal(api.documentError({ name: "a.exe", size: 1 }, ".pdf,.docx", 25), "type");
    assert.equal(api.documentError({ name: "a.pdf", size: 30 * 1048576 }, ".pdf,.docx", 25), "size");
    window.close();
});

test("revoke dialog shows the concession and needs a note", async () => {
    const window = await makeWindow();
    click(window, $(window, '[data-ese-concession-open="revoke"]'));
    assert.deepEqual(window.EMSOverlay.opened, ["eseConcessionRevokeDialog"]);
    assert.equal($(window, "#eseConcessionRevokeDialog [data-ese-con-current]").textContent, "+2");
    assert.equal($(window, "#eseConcessionRevokeDialog [data-ese-con-decider-line]").hidden, false);
    assert.equal($(window, "#eseConcessionRevokeDialog [data-ese-con-enrollment]").value, "e1");
    let result = submit(window, "eseConcessionRevokeDialog");
    assert.equal(result.prevented, true);
    assert.equal(result.error.textContent, "qeyd");
    $(window, "#eseConcessionRevokeDialog [data-ese-con-note]").value = "Qərar geri alındı";
    result = submit(window, "eseConcessionRevokeDialog");
    assert.equal(result.prevented, false);
    assert.equal(result.error.hidden, true);
    window.close();
});

test("grade() adds the row's concession to the total", async () => {
    const window = await makeWindow();
    const cfg = { letter_bands: [[91, "A"], [51, "E"], [0, "F"]], pass_threshold: 51, min_final_exam_score: 17 };
    const rows = window.document.querySelectorAll("[data-ese-row]");
    const withConcession = window.EMSExamScoreEntry.grade(rows[0], 31, cfg);
    assert.equal(withConcession.total, 70); // 37 + 31 + 2
    const plain = window.EMSExamScoreEntry.grade(rows[1], 31, cfg);
    assert.equal(plain.total, 70); // 39 + 31
    // Güzəşt minimum imtahan həddinə də sayılır: 16 + 2 ≥ 17.
    assert.equal(window.EMSExamScoreEntry.grade(rows[0], 16, cfg).failed, false);
    window.close();
});
