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

async function page(students, options = {}) {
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
    const server = { students, calls: 0, posts: [], canGrant: options.canGrant === true, refuse: "" };
    window.EMSCore = {
        fetchJSON: (url, { body }) => {
            server.posts.push({ url, body });
            if (server.refuse === body.get("offering")) {
                return Promise.reject(Object.assign(new Error("400"), { payload: { error: "Limit dolub" } }));
            }
            const ids = body.getAll("student_ids").map(Number);
            server.students = server.students.map((row) => ({ ...row, permitted: row.permitted || ids.includes(row.id) }));
            return Promise.resolve({ ok: true });
        },
    };
    window.gettext = (s) => s;
    window.fetch = () => {
        server.calls += 1;
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ students: server.students, journals: JOURNALS, can_grant: server.canGrant }) });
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
    p.window.dispatchEvent(new p.window.Event("focus"));
    assert.equal(p.server.calls, 1, "keçid açılmayıbsa təzələnmir (fayl pəncərəsi də focus verir)");
    p.$("[data-rt-permit-dialog] a").click();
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

/* ── Şansı elə pəncərədə vermək (sahib 2026-12-24) ── */

const settle = async () => { for (let i = 0; i < 6; i += 1) await tick(); };

test("without the decision right there is no grant form", async () => {
    const p = await page(LIST());
    p.pick(2);
    p.check();
    assert.equal(p.$("[data-rt-grant-note]"), null);
    assert.equal(p.$("[data-rt-grant-title]"), null);
});

test("the chance is granted in the dialog: reason required, document optional, one request per journal", async () => {
    const p = await page(LIST(), { canGrant: true });
    p.pick(1, 2, 3);
    p.check();
    p.$("[data-rt-grant-note]").value = " qısa ";
    p.$("[data-rt-grant-title]").click();
    assert.equal(p.server.posts.length, 0);
    assert.equal(p.$("[data-rt-grant-error]").hidden, false);
    p.$("[data-rt-grant-note]").value = "Rektorluğun qərarı";
    p.$("[data-rt-grant-title]").click();
    p.$("[data-rt-grant-title]").click();
    await settle();
    assert.deepEqual(
        p.server.posts.map(({ body }) => [body.get("offering"), body.get("exam_id"), body.get("reason"), body.get("note"), body.getAll("student_ids"), body.has("document")]),
        [["j1", "later", "retake_25", "Rektorluğun qərarı", ["2"], false], ["j2", "later", "retake_25", "Rektorluğun qərarı", ["3"], false]]
    );
    assert.equal(p.dialog(), null);
    assert.deepEqual(p.picked(), ["1", "2", "3"]);
    assert.equal(p.submit(), 1);
});

test("a refused journal stays in the dialog with the server's reason and the typed text", async () => {
    const p = await page(LIST(), { canGrant: true });
    p.pick(2, 3);
    p.check();
    p.server.refuse = "j2";
    p.$("[data-rt-grant-note]").value = "Rektorluğun qərarı";
    p.$("[data-rt-grant-title]").click();
    await settle();
    assert.match(p.dialog().querySelector("h4").textContent, /^Bu tələbəyə/);
    assert.equal(p.$("[data-rt-grant-error]").textContent, "Limit dolub");
    assert.equal(p.$("[data-rt-grant-note]").value, "Rektorluğun qərarı");
    assert.equal(p.$("[data-rt-grant-title]").disabled, false);
});

test("grant fields have no names: they never travel with the exam form", async () => {
    const p = await page(LIST(), { canGrant: true });
    p.pick(2);
    p.check();
    assert.deepEqual([...p.dialog().querySelectorAll("input, textarea")].map((el) => el.name), ["", ""]);
});
