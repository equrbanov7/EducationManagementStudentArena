/* ═══════════════════════════════════════════════════════════════════════════
   «Təkrar imtahan (25%)» sehrbazı — 25% icazəsi olmayan tələbələr üçün xəbərdarlıq pəncərəsi (sahib 2026-12-23).

   Yoxlanır: pəncərə «Növbəti»də və «Yadda saxla»da açılır, adlar jurnal üzrə qruplaşır (1 nəfər / bir neçə),
   keçid tələbələri ön-seçir, «Seçimdən çıxar» yalnız icazəsizləri çıxarır, vərəqə qayıdanda siyahı yenilənir və
   seçim itmir. Fayllar OLDUĞU KİMİ icra olunur (exam_wizard + retake_students), mətnlər əsl şablondandır.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const WIZARD = read("apps/exams/static/exams/js/exam_wizard.js");
const RETAKE = read("apps/exams/static/exams/js/exam_create_edit_modal/retake_students.js");
const PARTIAL = read("apps/exams/templates/exams/teacher/partials/_exam_retake_students.html")
    .replace(/\{% comment %\}[\s\S]*?\{% endcomment %\}/, "")
    .replace(/\{% trans ['"](.*?)['"] context .*? %\}/g, "$1")
    .replace(/\{% url .*? %\}/, "/retake/")
    .replace(/\{% for[\s\S]*?endfor %\}|\{% if[\s\S]*?endif %\}|\{%.*?%\}|\{\{.*?\}\}/g, "");

const student = (id, name, journal, permitted) => ({
    id, name, username: "u" + id, group: "", period: "", subject_code: "", main_score: "10", retake_score: "",
    reason: "", block: "", selected: false, locked: false, journal, permitted,
});
const JOURNALS = { j1: { label: "101 · Yaz", url: "/p/?g=1" }, j2: { label: "102 · Yaz", url: "/p/?g=2" } };

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function page(students) {
    const dom = new JSDOM(
        '<!doctype html><body><div class="modal-content"><form id="f"><section data-ew-panel="0"></section>' +
        '<section data-ew-panel="1"></section><section data-ew-panel="2">' + PARTIAL + "</section>" +
        '<section data-ew-panel="3"></section><select name="exam_type_extended"><option value="retake_25" selected></option>' +
        '<option value="final"></option></select><input name="title" value="x">' +
        '<select data-exam-subject-native><option value="s1" selected>Fənn</option></select>' +
        '<button type="button" data-ew-step-nav></button><button type="button" data-ew-step-nav></button>' +
        '<button type="button" data-ew-step-nav></button><button type="button" data-ew-step-nav></button>' +
        '<button type="button" data-ew-next></button></form></div></body>',
        { runScripts: "outside-only", url: "http://localhost/" }
    );
    const { window } = dom;
    const server = { students, calls: 0 };
    window.gettext = (s) => s;
    window.fetch = () => {
        server.calls += 1;
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ students: server.students, journals: JOURNALS }) });
    };
    window.eval(RETAKE);
    window.eval(WIZARD);
    const form = window.document.getElementById("f");
    window.EMSExamCreateEditModal.retakeStudents.init(form);
    let submitted = 0;
    form.addEventListener("submit", (event) => { event.preventDefault(); submitted += 1; });
    await tick();
    const $ = (selector) => window.document.querySelector(selector);
    return {
        window, form, server, $,
        dialog: () => $("[data-rt-permit-dialog]"),
        pick: (...ids) => ids.forEach((id) => {
            const box = form.querySelector('[data-rt-list] input[value="' + id + '"]');
            box.checked = true;
            box.dispatchEvent(new window.Event("change", { bubbles: true }));
        }),
        picked: () => [...form.querySelectorAll('[data-rt-list] input:checked')].map((box) => box.value),
        check: () => window.EMSExamCreateEditModal.retakeStudents.checkPermits(form),
        submit: () => { form.dispatchEvent(new window.Event("submit", { cancelable: true, bubbles: true })); return submitted; },
    };
}

const LIST = () => [student(1, "Əliyev Əli", "j1", true), student(2, "Vəliyev Vəli", "j1", false), student(3, "Quliyev Qulu", "j2", false)];

test("permitted students pass without a dialog", async () => {
    const p = await page(LIST());
    p.pick(1);
    assert.equal(p.check(), true);
    assert.equal(p.dialog(), null);
    assert.equal(p.submit(), 1);
});

test("one student without permission: named, with a preselecting link", async () => {
    const p = await page(LIST());
    p.pick(1, 2);
    assert.equal(p.submit(), 0, "göndəriş dayanır");
    const dialog = p.dialog();
    assert.match(dialog.querySelector("h4").textContent, /^Bu tələbəyə/);
    assert.match(dialog.textContent, /Vəliyev Vəli/);
    assert.doesNotMatch(dialog.textContent, /Əliyev Əli/);
    const link = dialog.querySelector("a");
    assert.equal(link.getAttribute("href"), "/p/?g=1&chance_student=2");
    assert.deepEqual([link.target, link.rel], ["_blank", "noopener"]);
});

test("several students are all listed, grouped by journal", async () => {
    const p = await page(LIST());
    p.pick(1, 2, 3);
    assert.equal(p.check(), false);
    assert.match(p.dialog().querySelector("h4").textContent, /^2 tələbəyə/);
    assert.deepEqual([...p.dialog().querySelectorAll("a")].map((a) => a.getAttribute("href")),
        ["/p/?g=1&chance_student=2", "/p/?g=2&chance_student=3"]);
    p.check();
    assert.equal(p.window.document.querySelectorAll("[data-rt-permit-dialog]").length, 1);
});

test("drop removes only the students without permission", async () => {
    const p = await page(LIST());
    p.pick(1, 2, 3);
    p.check();
    p.$("[data-rt-permit-drop]").click();
    assert.deepEqual([p.dialog(), p.picked()], [null, ["1"]]);
    assert.equal(p.submit(), 1);
});

test("returning to the tab refreshes permissions and keeps the selection", async () => {
    const p = await page(LIST());
    p.pick(1, 2, 3);
    p.check();
    p.server.students = LIST().map((row) => ({ ...row, permitted: row.id !== 3 }));
    p.window.dispatchEvent(new p.window.Event("focus"));
    await tick();
    assert.match(p.dialog().querySelector("h4").textContent, /^Bu tələbəyə/);
    p.server.students = LIST().map((row) => ({ ...row, permitted: true }));
    p.$("[data-rt-permit-retry]").click();
    await tick();
    assert.equal(p.dialog(), null);
    assert.deepEqual(p.picked(), ["1", "2", "3"]);
    const calls = p.server.calls;
    p.window.dispatchEvent(new p.window.Event("focus"));
    assert.equal(p.server.calls, calls, "pəncərə bağlıdırsa sorğu getmir");
});

test("the wizard does not leave the students step", async () => {
    const p = await page(LIST());
    p.window.EMSExamWizard.init(p.form);
    const active = () => [...p.form.querySelectorAll("[data-ew-panel]")].findIndex((el) => el.classList.contains("is-active"));
    p.form.querySelectorAll("[data-ew-step-nav]")[2].click();
    assert.equal(active(), 2);
    p.pick(2);
    p.$("[data-ew-next]").click();
    assert.equal(active(), 2);
    assert.ok(p.dialog());
    p.$("[data-rt-permit-back]").click();
    assert.deepEqual([p.dialog(), p.picked()], [null, ["2"]]);
});

test("other exam categories are not checked", async () => {
    const p = await page(LIST());
    p.pick(2);
    p.form.querySelector('[name="exam_type_extended"]').value = "final";
    assert.equal(p.submit(), 1);
    assert.equal(p.dialog(), null);
});
