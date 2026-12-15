/* ═══════════════════════════════════════════════════════════════════════════
   «İmtahan balının daxil edilməsi» — «Apellyasiya balı» təsdiq dialoqunda SƏNƏD (sahib 2026-12-15).

   Sahib: «İM işçiləri apellyasiya balı əlavə edərkən sənəd yükləmə məcburi olmasın, optional olsa da olar —
   midterm və final. Sistem tənzimləmələrindən idarə etmək olsun; hələlik söndür, sonra məcburi edəcəyik».
   Server açarı `exam.appeal_score_document_required` → kök atributu `data-appeal-doc-required`:
     * "0" — dialoqda sənəd sahəsi qalır, ulduz gizli, «(istəyə bağlı)» görünür; sənədsiz göndəriş KEÇİR;
     * "1" — ulduz görünür; sənədsiz göndəriş dayanır, «sənədi seçin» deyilir.
   «Qeyd»də səbəb hər iki halda məcburidir (EXAMSCORE-02). Midterm və final eyni qaydadır.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + exam_score_entry + _columns + _appeal + _confirm).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const INIT = read("static/js/ems_ajax_init.js");
const ENTRY = read("apps/accounts/static/accounts/js/exam_score_entry.js");
const COLUMNS = read("apps/accounts/static/accounts/js/exam_score_entry_columns.js");
const APPEAL = read("apps/accounts/static/accounts/js/exam_score_entry_appeal.js");
const CONFIRM = read("apps/accounts/static/accounts/js/exam_score_entry_confirm.js");

/* Yekun (kilidli) sətir + «Apellyasiya balı» xanası — `_roster.html` atributları. */
function row(enrollment, value, max) {
    const appealOptions = ['<option value="">—</option>']
        .concat(["10", "20", "25"].map((v) => `<option value="${v}">${v}</option>`))
        .join("");
    return (
        `<tr data-ese-row data-locked="0" data-enrollment="${enrollment}" data-student="Tələbə ${enrollment}" data-final="1"` +
        ` data-has-score="1" data-is-changed="0" data-barred="0" data-bonus="0" data-entry="20">` +
        `<td data-ese-qcell="1"><div data-ese-qwrap>` +
        `<select name="q__${enrollment}__1" disabled data-ese-q="1" data-initial="${value}" data-max="">` +
        `<option value="">—</option><option value="${value}" selected>${value}</option></select></div></td>` +
        `<td><div data-ese-qwrap><select name="appeal__${enrollment}" data-ese-appeal data-initial=""` +
        ` data-student="Tələbə ${enrollment}" data-appeal-max="${max}" data-max="">${appealOptions}</select></div></td>` +
        `<td data-ese-final-cell><input type="number" name="score__${enrollment}" max="${max}" readonly value="${value}"` +
        ` data-ese-score data-initial="${value}" disabled><output data-ese-effective></output></td>` +
        "<td><span data-ese-status></span></td></tr>"
    );
}

function makeWindow({ assessment, required, submission = false, changeRequired = false }) {
    const max = assessment === "midterm" ? "30" : "50";
    const html =
        '<!doctype html><html><body><section data-profile-section-panel="exam-score-entry">' +
        `<div class="ese" data-ese-root data-user="u1" data-offering="o1" data-assessment="${assessment}" data-org="g1"` +
        ` data-submission-required="${submission ? 1 : 0}" data-doc-optional="0"` +
        ` data-appeal-doc-required="${required ? 1 : 0}" data-change-doc-required="${changeRequired ? 1 : 0}"` +
        ' data-draft-url="/accounts/imtahan-bali/qaralama/">' +
        '<form data-ese-form method="post" action="/accounts/imtahan-bali/">' +
        `<input type="hidden" data-ese-question-maxes value="${max}">` +
        "<table><tbody>" + row("e1", "10", max) + "</tbody></table>" +
        '<p data-ese-summary></p><button type="button" data-ese-save>save</button>' +
        '<div id="eseSaveDialog" hidden><ul data-ese-dialog-summary></ul><p data-ese-dialog-error hidden></p>' +
        `<table><tbody data-ese-confirm-rows data-midterm="${assessment === "midterm" ? 1 : 0}"></tbody></table>` +
        '<div data-ese-just hidden><span data-ese-just-text="appeal" hidden></span>' +
        '<div data-ese-just-reason-wrap><select data-ese-reason><option value="">—</option><option value="technical">t</option></select></div>' +
        '<span>Sənəd <span data-ese-file-req>*</span> <span data-ese-file-opt hidden>(istəyə bağlı)</span></span>' +
        '<label data-ese-just-drop><input type="file" name="justification_file" data-ese-just-file>' +
        '<span data-ese-just-file-name data-empty="—"></span></label>' +
        '<textarea data-ese-note></textarea><p data-ese-scan-status></p></div>' +
        '<button type="submit" data-ese-confirm>ok</button></div>' +
        "</form></div>" +
        '<div id="eseI18n" data-need-appeal="need-appeal" data-need-appeal-note="need-appeal-note" data-need-submission="need-submission"' +
        ' data-save-offline="offline" data-save-session="session" data-scan-ok="ok" data-scan-missing="missing"></div>' +
        "</section></body></html>";
    const virtualConsole = new VirtualConsole(); // jsdom «form submission not implemented» səsini susdur
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/accounts/imtahan-bali/", virtualConsole });
    const { window } = dom;
    Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
    const pings = [];
    window.fetch = (url) => {
        pings.push(url);
        return Promise.resolve({ status: 200, redirected: false });
    };
    window.EMSOverlay = { open: (id) => { window.document.getElementById(id).hidden = false; } };
    window.eval(INIT);
    window.eval(ENTRY);
    window.eval(COLUMNS);
    window.eval(APPEAL);
    window.eval(CONFIRM);
    return { window, pings };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const $ = (window, selector) => window.document.querySelector(selector);

/* İM işçisi apellyasiya balını seçir, «Balları yadda saxla» → təsdiq dialoqu, «Qeyd» doldurulur. */
function openAppealDialog(window, { note = "Apellyasiya ərizəsi №7" } = {}) {
    const appeal = $(window, '[name="appeal__e1"]');
    appeal.value = "25";
    appeal.dispatchEvent(new window.Event("change", { bubbles: true }));
    $(window, "[data-ese-save]").dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
    $(window, "[data-ese-note]").value = note;
}

function submit(window) {
    const ev = new window.Event("submit", { bubbles: true, cancelable: true });
    $(window, "[data-ese-form]").dispatchEvent(ev);
    return ev;
}

for (const assessment of ["midterm", "final"]) {
    test(`${assessment}: setting OFF — the document field stays but is optional; no-file save goes through`, async () => {
        const { window, pings } = makeWindow({ assessment, required: false });
        await settle();
        openAppealDialog(window);
        assert.equal($(window, "#eseSaveDialog").hidden, false, "the confirm dialog opens");
        assert.equal($(window, "[data-ese-just]").hidden, false, "the appeal block is shown");
        assert.ok($(window, "[data-ese-just-file]"), "the file field is still there");
        assert.equal($(window, "[data-ese-file-req]").hidden, true, "no required star");
        assert.equal($(window, "[data-ese-file-opt]").hidden, false, "«(istəyə bağlı)» is shown");
        assert.equal($(window, "[data-ese-scan-status]").hidden, true, "no «file missing» status");
        const ev = submit(window);
        await settle();
        assert.equal($(window, "[data-ese-dialog-error]").hidden, true, "no «choose the document» error");
        assert.equal(pings.length, 1, "the submit proceeds to the pre-POST reachability check");
        assert.equal(ev.defaultPrevented, true); // ping first, then the same form is re-submitted
        window.close();
    });

    test(`${assessment}: setting ON — the document is required; no-file save is held`, async () => {
        const { window, pings } = makeWindow({ assessment, required: true });
        await settle();
        openAppealDialog(window);
        assert.equal($(window, "[data-ese-file-req]").hidden, false, "required star shown");
        assert.equal($(window, "[data-ese-file-opt]").hidden, true, "«(istəyə bağlı)» hidden");
        const ev = submit(window);
        await settle();
        assert.equal(ev.defaultPrevented, true);
        assert.equal(pings.length, 0, "nothing is sent");
        assert.equal($(window, "[data-ese-dialog-error]").textContent, "need-appeal");
        window.close();
    });

    test(`${assessment}: the written reason is required in both states`, async () => {
        for (const required of [false, true]) {
            const { window, pings } = makeWindow({ assessment, required });
            await settle();
            openAppealDialog(window, { note: "  " });
            const ev = submit(window);
            await settle();
            assert.equal(ev.defaultPrevented, true);
            assert.equal(pings.length, 0);
            assert.equal($(window, "[data-ese-dialog-error]").textContent, "need-appeal-note");
            window.close();
        }
    });
}

/* 2026-12-15 (sahib): RİM düzəlişi / bitmiş dövr — `data-change-doc-required`; səbəb və qeyd məcburi qalır. */
for (const changeRequired of [false, true]) {
    test(`finished period: change document ${changeRequired ? "required" : "optional"}`, async () => {
        const { window, pings } = makeWindow({ assessment: "final", required: false, submission: true, changeRequired });
        await settle();
        openAppealDialog(window, { note: "" });
        assert.equal($(window, "[data-ese-file-req]").hidden, !changeRequired);
        assert.equal($(window, "[data-ese-file-opt]").hidden, changeRequired);
        submit(window);
        await settle();
        assert.equal(pings.length, 0, "reason and note are still required");
        $(window, "[data-ese-reason]").value = "technical";
        $(window, "[data-ese-note]").value = "Təqdimat №5";
        submit(window);
        await settle();
        assert.equal(pings.length, changeRequired ? 0 : 1);
        window.close();
    });
}
