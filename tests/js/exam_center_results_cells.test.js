/* ═══════════════════════════════════════════════════════════════════════════
   «Yekun imtahan nəticələri» — sətrin xanaları (exam_center_results_cells.js, sahib 2026-12-08).

   Yoxlanır: giriş / imtahan güzəştdən ƏVVƏL, apellyasiya dəyişikliyi, güzəşt «giriş / imtahan» + cəmi,
   25 % təkrar imtahan (+ apellyasiyası «12 → 18 +6»), təkrardan əvvəl → sonra yekun, «—» boş xanalar,
   əməliyyat xanası (vərəq linki + «Səhv var?»). Fayl OLDUĞU KİMİ icra olunur.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const CELLS = fs.readFileSync(path.join(ROOT, "apps/accounts/static/accounts/js/profile/exam_center_results_cells.js"), "utf8");

const T = {
    appeal_up: "artırılıb",
    appeal_down: "azaldılıb",
    appeal_same: "dəyişməyib",
    concession_title: "Güzəşt",
    concession_entry: "giriş",
    concession_exam: "imtahan",
    entry_with_concession: "Güzəştlə giriş balı",
    resit: "Təkrar imtahan balı",
    resit_appeal: "Təkrar imtahanın apellyasiyası",
    total_before: "Təkrar imtahandan əvvəl yekun",
    total_after: "təkrar imtahandan sonra",
    sheet: "Yekun bal vərəqi",
    sheet_student: "Tələbənin yekun bal vərəqi",
    report: "Səhv var?",
    report_title: "RİM-ə yaz"
};

function cells() {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", { runScripts: "outside-only" });
    dom.window.eval(CELLS);
    return dom.window.EMSFinalResultsCells;
}

const BASE = {
    entry: 42,
    entry_base: 40,
    exam: 48,
    main_exam: 40,
    appeal: 45,
    appeal_delta: 5,
    con_entry: 2,
    con_exam: 3,
    concession: true,
    resit: false,
    resit_score: null,
    resit_appeal: null,
    resit_appeal_delta: null,
    total_before: null,
    total: 95,
    offering: "11111111-1111-1111-1111-111111111111",
    student_id: "4242",
    subject: "Fənn"
};

test("entry and exam show scores before concession; title carries the final entry", () => {
    const C = cells();
    const entry = C.entry(BASE, T);
    assert.equal(entry.textContent, "40");
    assert.equal(entry.title, "Güzəştlə giriş balı: 42");
    assert.equal(C.exam(BASE, T).textContent, "40");
    assert.equal(C.entry({ entry: 30, entry_base: 30, con_entry: null }, T).title, "");
    assert.equal(C.exam({ exam: 33, main_exam: null }, T).textContent, "33");
});

test("appeal cell shows new score and signed delta", () => {
    const C = cells();
    const td = C.appeal(BASE, T);
    assert.equal(td.querySelector("b").textContent, "45");
    assert.equal(td.querySelector(".efr-delta").textContent, "+5");
    assert.ok(td.classList.contains("is-up"));
    assert.equal(C.appeal({ appeal: null }, T).textContent, "—");
    assert.equal(C.appeal({ appeal: 30, appeal_delta: 0 }, T).querySelector(".efr-delta"), null);
});

test("concession cell renders «entry / exam» and the sum", () => {
    const C = cells();
    const td = C.concession(BASE, T);
    assert.equal(td.querySelector("b").textContent, "2 / 3");
    assert.equal(td.querySelector(".efr-delta").textContent, "+5");
    assert.match(td.title, /giriş: \+2/);
    assert.match(td.title, /imtahan: \+3/);
    assert.equal(C.concession({ con_entry: null, con_exam: 2.5 }, T).querySelector("b").textContent, "0 / 2,5");
    assert.equal(C.concession({ con_entry: null, con_exam: null }, T).textContent, "—");
});

test("retake cell: score, appeal arrow and delta; dash when no retake", () => {
    const C = cells();
    assert.equal(C.retake(BASE, T).textContent, "—");
    const plain = C.retake({ resit: true, resit_score: 35, resit_appeal: null }, T);
    assert.equal(plain.textContent, "35");
    assert.ok(!plain.classList.contains("has-appeal"));
    const appealed = C.retake({ resit: true, resit_score: 12, resit_appeal: 18, resit_appeal_delta: 6 }, T);
    assert.equal(appealed.querySelectorAll("b")[1].textContent, "18");
    assert.equal(appealed.querySelector(".efr-arrow").textContent, "→");
    assert.equal(appealed.querySelector(".efr-delta").textContent, "+6");
    assert.ok(appealed.classList.contains("has-appeal"));
    assert.equal(appealed.title, "Təkrar imtahanın apellyasiyası: 12 → 18");
});

test("total cell: before → after only with a retake", () => {
    const C = cells();
    assert.equal(C.total(BASE, T).textContent, "95");
    const td = C.total({ resit: true, total_before: 30, total: 45 }, T);
    assert.equal(td.querySelector(".efr-total__before").textContent, "30");
    assert.equal(td.querySelector("b").textContent, "45");
    assert.ok(td.classList.contains("has-before"));
    assert.equal(C.total({ total: null }, T).textContent, "—");
});

test("actions cell links THIS student's sheet (?student=<User pk>) and carries the row for the report button", () => {
    const C = cells();
    const td = C.actions(BASE, T, "/sheet/00000000-0000-0000-0000-000000000000/xlsx/");
    const link = td.querySelector("a.efr-sheet");
    assert.equal(link.getAttribute("href"), "/sheet/11111111-1111-1111-1111-111111111111/xlsx/?student=4242");
    assert.equal(link.title, "Tələbənin yekun bal vərəqi — Fənn");
    assert.equal(link.getAttribute("aria-label"), "Tələbənin yekun bal vərəqi — Fənn");
    const button = td.querySelector("[data-efr-report]");
    assert.equal(button._efrRow, BASE);
    assert.equal(C.fmt(2.5), "2,5");
    assert.equal(C.fmt(null), "—");
});

test("row without a student id gets no sheet link (never the whole group's sheet)", () => {
    const C = cells();
    const td = C.actions({ ...BASE, student_id: null }, T, "/sheet/00000000-0000-0000-0000-000000000000/xlsx/");
    assert.equal(td.querySelector("a.efr-sheet"), null);
    assert.ok(td.querySelector("[data-efr-report]"));
});

test("sheetHref: whole sheet without a student, query appended safely with one", () => {
    const C = cells();
    const zero = "00000000-0000-0000-0000-000000000000";
    assert.equal(C.sheetHref(`/s/${zero}/`, "abc"), "/s/abc/");
    assert.equal(C.sheetHref(`/s/${zero}/`, "abc", 7), "/s/abc/?student=7");
    assert.equal(C.sheetHref(`/s/${zero}/?lang=az`, "abc", "7"), "/s/abc/?lang=az&student=7");
});
