/* ═══════════════════════════════════════════════════════════════════════════
   «İmtahan balının daxil edilməsi» — «Apellyasiya balı» təsdiq dialoqunda SƏNƏD (sahib 2026-12-15).

   Sahib: «İM işçiləri apellyasiya balı əlavə edərkən sənəd yükləmə məcburi olmasın, optional olsa da olar —
   midterm və final. Sistem tənzimləmələrindən idarə etmək olsun; hələlik söndür, sonra məcburi edəcəyik».
   Server açarı `exam.appeal_score_document_required` → kök atributu `data-appeal-doc-required`:
     * "0" — dialoqda sənəd sahəsi qalır, ulduz gizli, «(istəyə bağlı)» görünür; sənədsiz göndəriş KEÇİR;
     * "1" — ulduz görünür; sənədsiz göndəriş dayanır, «sənədi seçin» deyilir.
   Sahib 2026-12-15 (ardı): MİDTERMDƏ modal və səbəb yoxdur — yalnız apellyasiya xanası dəyişibsə «Yadda saxla» birbaşa
   yazır; FİNALDA xana modal açır: müəllimin adı (siyahıdan və ya «Digər» ilə) MƏCBURİ, səbəb istəyə bağlıdır.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + exam_score_entry + _columns + _keys + _appeal + _retake_appeal + _confirm).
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
const KEYS = read("apps/accounts/static/accounts/js/exam_score_entry_keys.js");
const MODAL = read("apps/accounts/static/accounts/js/exam_score_entry_retake_appeal.js");
const CLOCK = read("apps/accounts/static/accounts/js/exam_score_entry_clock.js"); // bağlantı yoxlaması + server saatı
const CONFIRM = read("apps/accounts/static/accounts/js/exam_score_entry_confirm.js");

/* Yekun (kilidli) sətir + «Apellyasiya balı» xanası — `_roster.html` atributları. */
function row(enrollment, value, max, modal) {
    const hidden = modal
        ? `<input type="hidden" name="appeal_teacher__${enrollment}" value="" data-ese-rt-appeal-teacher>` +
          `<input type="hidden" name="appeal_teacher_name__${enrollment}" value="" data-ese-rt-appeal-teacher-name>` +
          `<input type="hidden" name="appeal_note__${enrollment}" value="" data-ese-rt-appeal-note>`
        : "";
    const appealOptions = ['<option value="">—</option>']
        .concat(["10", "20", "25"].map((v) => `<option value="${v}">${v}</option>`))
        .join("");
    return (
        `<tr data-ese-row data-locked="0" data-enrollment="${enrollment}" data-student="Tələbə ${enrollment}" data-final="1"` +
        ` data-has-score="1" data-is-changed="0" data-barred="0" data-bonus="0" data-entry="20">` +
        `<td data-ese-qcell="1"><div data-ese-qwrap>` +
        `<select name="q__${enrollment}__1" disabled data-ese-q="1" data-initial="${value}" data-max="">` +
        `<option value="">—</option><option value="${value}" selected>${value}</option></select></div></td>` +
        `<td${modal ? " data-ese-appeal-cell" : ""}>${hidden}<div data-ese-qwrap><select name="appeal__${enrollment}" data-ese-appeal data-initial=""` +
        ` data-student="Tələbə ${enrollment}" data-appeal-max="${max}" data-max="">${appealOptions}</select>` +
        '<button type="button" class="bootstrap-single-select__toggle" data-ese-qtoggle>' +
        '<span class="bootstrap-single-select__label-text">—</span></button></div></td>' +
        `<td data-ese-final-cell><input type="number" name="score__${enrollment}" max="${max}" readonly value="${value}"` +
        ` data-ese-score data-initial="${value}" disabled><output data-ese-effective></output></td>` +
        "<td><span data-ese-status></span></td></tr>"
    );
}

/* `_retake_appeal_body.html` + `_retake_appeal_foot.html` (ems_ui dialoqu başlığı `<id>-title`). */
const MODAL_HTML =
    '<div id="eseRetakeAppealDialog" hidden><h2 id="eseRetakeAppealDialog-title">Təkrar</h2>' +
    '<div data-ese-rt-appeal-body data-title-main="Apellyasiya balı" data-title-retake="Təkrar" data-msg-teacher="teacher"' +
    ' data-msg-score="score" data-msg-same="same"><b data-ese-rt-appeal-student></b>' +
    '<select data-ese-rt-appeal-teacher><option value="">—</option><option value="t1">Müəllim 1</option><option value="t2">Müəllim 2</option></select>' +
    '<button type="button" data-ese-rt-appeal-manual-toggle></button>' +
    '<label data-ese-rt-appeal-manual-wrap hidden><input data-ese-rt-appeal-manual></label>' +
    '<span data-ese-rt-appeal-max></span><input type="number" data-ese-rt-appeal-score>' +
    '<textarea data-ese-rt-appeal-reason></textarea><p data-ese-rt-appeal-error hidden></p></div>' +
    '<button type="button" data-ese-rt-appeal-confirm>ok</button></div>';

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
        "<table><tbody>" + row("e1", "10", max, assessment === "final") + row("e2", "12", max, assessment === "final") + "</tbody></table>" +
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
        "</form></div>" + (assessment === "final" ? MODAL_HTML : "") +
        '<div id="eseI18n" data-need-appeal="need-appeal" data-need-appeal-note="need-appeal-note" data-need-submission="need-submission"' +
        ' data-save-offline="offline" data-save-offline-direct="offline-direct" data-save-session="session" data-scan-ok="ok" data-scan-missing="missing"></div>' +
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
    const dialogOf = (ref) => (typeof ref === "string" ? window.document.getElementById(ref) : ref);
    window.EMSOverlay = { open: (ref) => { dialogOf(ref).hidden = false; }, close: (ref) => { dialogOf(ref).hidden = true; } };
    const sent = []; // faktiki göndərişlər (yoxlamadan keçən `submit`)
    window.addEventListener("submit", (event) => { if (!event.defaultPrevented) { sent.push(1); event.preventDefault(); } });
    window.eval(INIT);
    window.eval(ENTRY);
    window.eval(COLUMNS);
    window.eval(APPEAL);
    window.eval(KEYS);
    window.eval(MODAL);
    window.eval(CLOCK);
    window.eval(CONFIRM);
    return { window, pings, sent };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const $ = (window, selector) => window.document.querySelector(selector);

/* İM işçisi apellyasiya balını seçir, «Balları yadda saxla» → təsdiq dialoqu, «Qeyd» doldurulur. */
function openAppealDialog(window, { note = "Apellyasiya ərizəsi №7" } = {}) {
    const appeal = $(window, '[name="appeal__e1"]');
    const teacher = $(window, '[name="appeal_teacher__e1"]');
    if (teacher) {
        teacher.value = "t1"; // final: modal müəllimi yazıb
    }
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

function click(window, selector) {
    $(window, selector).dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
}

function pick(window, value, enrollment = "e1") {
    const appeal = $(window, `[name="appeal__${enrollment}"]`);
    appeal.value = value;
    appeal.dispatchEvent(new window.Event("change", { bubbles: true }));
}

test("midterm: only appeal cells changed — saved directly, no dialog, no reason", async () => {
    const { window, pings, sent } = makeWindow({ assessment: "midterm", required: false });
    await settle();
    pick(window, "25");
    pick(window, "20", "e2");
    assert.match($(window, "[data-ese-summary]").textContent, /· 2 .*· 0 /, "the footer counts appeal-only rows as scores to write");
    click(window, "[data-ese-save]");
    click(window, "[data-ese-save]"); // ikiqat klik — bir göndəriş
    await settle();
    await settle();
    assert.equal($(window, "#eseSaveDialog").hidden, true, "no modal");
    assert.equal(pings.length, 1, "the reachability check still runs");
    assert.equal(sent.length, 1, "the form is submitted once");
    window.close();
});

test("midterm: offline — the direct save is held and the reason is shown under the list", async () => {
    const { window, sent } = makeWindow({ assessment: "midterm", required: false });
    await settle();
    Object.defineProperty(window.navigator, "onLine", { value: false, configurable: true });
    pick(window, "25");
    click(window, "[data-ese-save]");
    await settle();
    assert.equal(sent.length, 0);
    // L2 (QA 2026-12-19): dialoqsuz göndərişdə «Təsdiq et» yoxdur — mətn «Balları yadda saxla» düyməsini göstərir.
    assert.equal($(window, "[data-ese-summary]").textContent, "offline-direct");
    Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
    click(window, "[data-ese-save]");
    await settle();
    await settle();
    assert.equal(sent.length, 1, "a retry goes through");
    window.close();
});

test("midterm: typing a digit writes the cell, no modal is involved", async () => {
    const { window } = makeWindow({ assessment: "midterm", required: false });
    await settle();
    const appeal = $(window, '[name="appeal__e1"]');
    const toggle = appeal.parentNode.querySelector("[data-ese-qtoggle]");
    toggle.dispatchEvent(new window.KeyboardEvent("keydown", { key: "9", bubbles: true, cancelable: true }));
    assert.equal(appeal.value, "9");
    window.close();
});

test("midterm: setting ON — the dialog asks for the document only", async () => {
    const { window, pings } = makeWindow({ assessment: "midterm", required: true });
    await settle();
    openAppealDialog(window, { note: "" });
    assert.equal($(window, "#eseSaveDialog").hidden, false);
    submit(window);
    await settle();
    assert.equal(pings.length, 0);
    assert.equal($(window, "[data-ese-dialog-error]").textContent, "need-appeal", "document, not the note");
    window.close();
});

test("midterm: finished period keeps the full submission dialog", async () => {
    const { window, pings } = makeWindow({ assessment: "midterm", required: false, submission: true });
    await settle();
    openAppealDialog(window, { note: "" });
    assert.equal($(window, "#eseSaveDialog").hidden, false);
    submit(window);
    await settle();
    assert.equal(pings.length, 0);
    window.close();
});

function fillModal(window, { teacher = "t2", manual = "", score = "33", reason = "Apellyasiya qərarı" } = {}) {
    if (manual) {
        click(window, "[data-ese-rt-appeal-manual-toggle]");
        $(window, "[data-ese-rt-appeal-manual]").value = manual;
    } else {
        $(window, "[data-ese-rt-appeal-body] [data-ese-rt-appeal-teacher]").value = teacher;
    }
    $(window, "[data-ese-rt-appeal-score]").value = score;
    $(window, "[data-ese-rt-appeal-reason]").value = reason;
    click(window, "[data-ese-rt-appeal-confirm]");
}

function openCell(window) {
    const toggle = $(window, '[name="appeal__e1"]').parentNode.querySelector("[data-ese-qtoggle]");
    toggle.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    return toggle;
}

test("final: the cell opens the modal; teacher + reason travel in the row, no shared note needed", async () => {
    const { window, pings, sent } = makeWindow({ assessment: "final", required: false });
    await settle();
    openCell(window);
    assert.equal($(window, "#eseRetakeAppealDialog").hidden, false);
    assert.equal($(window, "#eseRetakeAppealDialog-title").textContent, "Apellyasiya balı");
    fillModal(window, { teacher: "" });
    assert.equal($(window, "[data-ese-rt-appeal-error]").textContent, "teacher");
    fillModal(window, { manual: "Ay" }); // «Digər»: ad 3 simvoldan qısadır
    assert.equal($(window, "[data-ese-rt-appeal-error]").textContent, "teacher");
    click(window, "[data-ese-rt-appeal-manual-toggle]");
    fillModal(window);
    assert.equal($(window, "#eseRetakeAppealDialog").hidden, true);
    assert.equal($(window, '[name="appeal__e1"]').value, "33");
    assert.equal($(window, '[name="appeal_teacher__e1"]').value, "t2");
    assert.equal($(window, '[name="appeal_note__e1"]').value, "Apellyasiya qərarı");
    click(window, "[data-ese-save]");
    assert.equal($(window, "#eseSaveDialog").hidden, false, "final keeps the confirm dialog");
    assert.equal($(window, "[data-ese-just]").hidden, true, "no second reason");
    submit(window);
    await settle();
    await settle();
    assert.deepEqual([pings.length, sent.length], [1, 1]);
    window.close();
});

test("final: a typed teacher name counts; digits open the modal; Backspace clears the attribution", async () => {
    const { window } = makeWindow({ assessment: "final", required: false });
    await settle();
    const toggle = $(window, '[name="appeal__e1"]').parentNode.querySelector("[data-ese-qtoggle]");
    toggle.dispatchEvent(new window.KeyboardEvent("keydown", { key: "4", bubbles: true, cancelable: true }));
    assert.equal($(window, "#eseRetakeAppealDialog").hidden, false);
    assert.equal($(window, '[name="appeal__e1"]').value, "", "the digit never writes the score directly");
    assert.equal($(window, "[data-ese-rt-appeal-score]").value, "4");
    fillModal(window, { manual: "Aygün  Məmmədova" });
    assert.equal($(window, '[name="appeal_teacher_name__e1"]').value, "Aygün Məmmədova");
    click(window, "[data-ese-save]");
    assert.equal($(window, "[data-ese-just]").hidden, true);
    toggle.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));
    assert.equal($(window, '[name="appeal__e1"]').value, "");
    assert.equal($(window, '[name="appeal_teacher_name__e1"]').value, "");
    window.close();
});

test("final: the reason is optional — only the teacher and the score go through, no second question", async () => {
    const { window, pings, sent } = makeWindow({ assessment: "final", required: false });
    await settle();
    openCell(window);
    fillModal(window, { manual: "Aygün Məmmədova", reason: "" });
    assert.equal($(window, "#eseRetakeAppealDialog").hidden, true);
    assert.equal($(window, '[name="appeal_note__e1"]').value, "");
    click(window, "[data-ese-save]");
    assert.equal($(window, "#eseSaveDialog").hidden, false, "the confirm dialog opens");
    assert.equal($(window, "[data-ese-just]").hidden, true, "neither note nor document is asked");
    submit(window);
    await settle();
    await settle();
    assert.deepEqual([pings.length, sent.length], [1, 1]);
    window.close();
});

test("final: a score without a teacher (old draft) reopens the modal instead of the confirm dialog", async () => {
    const { window, sent } = makeWindow({ assessment: "final", required: false });
    await settle();
    pick(window, "25");
    click(window, "[data-ese-save]");
    assert.equal($(window, "#eseSaveDialog").hidden, true);
    assert.equal($(window, "#eseRetakeAppealDialog").hidden, false);
    assert.equal($(window, "[data-ese-rt-appeal-error]").textContent, "teacher");
    assert.equal(sent.length, 0);
    window.close();
});

test("final: confirming the already saved score says nothing will be written", async () => {
    const { window } = makeWindow({ assessment: "final", required: false });
    await settle();
    const appeal = $(window, '[name="appeal__e1"]');
    appeal.value = "25";
    appeal.setAttribute("data-initial", "25");
    openCell(window);
    fillModal(window, { score: "25" });
    assert.equal($(window, "[data-ese-rt-appeal-error]").textContent, "same");
    assert.equal($(window, "#eseRetakeAppealDialog").hidden, false);
    window.close();
});

test("final: setting ON — the document is required; no-file save is held", async () => {
    const { window, pings } = makeWindow({ assessment: "final", required: true });
    await settle();
    openAppealDialog(window, { note: "" });
    assert.equal($(window, "[data-ese-file-req]").hidden, false, "required star shown");
    assert.equal($(window, "[data-ese-file-opt]").hidden, true, "«(istəyə bağlı)» hidden");
    const ev = submit(window);
    await settle();
    assert.equal(ev.defaultPrevented, true);
    assert.equal(pings.length, 0, "nothing is sent");
    assert.equal($(window, "[data-ese-dialog-error]").textContent, "need-appeal");
    window.close();
});

test("midterm: a score typed while the direct save is being checked still asks for confirmation", async () => {
    const { window, sent } = makeWindow({ assessment: "midterm", required: false });
    await settle();
    let answer;
    window.fetch = () => new Promise((resolve) => { answer = resolve; });
    pick(window, "25");
    click(window, "[data-ese-save]");
    const score = $(window, '[name="q__e2__1"]');
    score.disabled = false;
    score.innerHTML += '<option value="15">15</option>';
    score.value = "15";
    score.dispatchEvent(new window.Event("change", { bubbles: true }));
    click(window, "[data-ese-save]"); // yoxlama gedir — klik gözləyir
    assert.equal($(window, "#eseSaveDialog").hidden, true);
    answer({ status: 200, redirected: false });
    await settle();
    await settle();
    assert.equal(sent.length, 0, "nothing is sent without a confirmation");
    assert.equal($(window, "#eseSaveDialog").hidden, false);
    window.close();
});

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
