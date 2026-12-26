/* Sahib 2026-12-25 (034 «Ümumi psixologiya-5»): bal yazılıb, sonra müəllimin öz köhnə «i/e»-si gəlib — xana qırmızı olmasın;
   həqiqətən yazılmayan xanada isə səbəb və nə etməli olduğu ekranda görünsün. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cell, grid, ok, open } = require("./journal_harness.js");

const WHY = '<span data-jd-save-why data-current="Jurnal" data-rejected="Yazılmayıb" hidden></span>';
const body = () => grid(cell("E1")).replace("</form>", WHY + "</form>");
const answer = (extra) =>
    ok({ written: 0, conflict: 1, conflict_cells: ["L1__E1"], conflict_values: { L1__E1: "present|9" }, ...extra });

async function send(extra) {
    const p = open({ body: body() });
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].resolve(answer(extra));
    await p.settle();
    p.tick(10);
    const doc = p.w.document;
    return {
        td: doc.querySelector('[data-jd-cell="L1__E1"]'),
        select: doc.querySelector("select"),
        bar: doc.querySelector("[data-jd-save-summary]"),
        status: doc.querySelector("[data-jd-autosave-status]"),
        why: doc.querySelector("[data-jd-save-why]"),
        kept: p.kept(),
    };
}

test("the teacher's own older copy leaves no red or amber cell and shows the saved score", async () => {
    const s = await send({ unwritten_cells: [], unwritten_notes: {}, outdated_cells: ["L1__E1"] });
    assert.equal(s.select.value, "9");
    assert.ok(!/unwritten|conflict/.test(s.td.className), s.td.className);
    assert.equal(s.bar.getAttribute("data-state"), "clean");
    assert.ok(!/conflict/.test(s.status.textContent), s.status.textContent);
    assert.equal(s.why.hidden, true);
    assert.deepEqual(s.kept, []);
});

test("a cell that really was not written stays red and says why and what to do", async () => {
    const s = await send({ unwritten_cells: ["L1__E1"], unwritten_notes: { L1__E1: "Səbəb. Nə etməli." }, outdated_cells: [] });
    assert.ok(s.td.classList.contains("jd-cell--unwritten"));
    assert.equal(s.bar.getAttribute("data-state"), "held");
    assert.equal(s.why.hidden, false);
    assert.equal(s.status.textContent, "Jurnal · 9  /  Yazılmayıb · i/e");
    assert.equal(s.why.textContent, "1 × Səbəb. Nə etməli.");
});
