"use strict";
/* Sahib 2026-12-25: seçim təsdiq pəncərəsi GÖZLƏMƏDƏN yazılır; mövcud bal / q/b əvəz olunanda görünən bildiriş çıxır. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { ALL, cell, grid, ok, open } = require("./journal_harness.js");

const setup = (body) => open({ body, scripts: [...ALL, "journal_change_review.js"] });
const BULK = (mode) => `<table><thead><tr><th data-jd-hint-col="25.12"><button type="button" data-lesson="L1" data-jd-bulk="${mode}">x</button></th></tr></thead>`;

for (const [target, status, score] of [["qb", "absent", ""], ["ie", "present", ""], ["8", "present", "8"]]) {
    test("7 → " + target + " is written at once, with the value the sheet saw, and announced", async () => {
        const p = setup(grid(cell("E1", "present|7")));
        p.choose(0, target);
        p.tick(900);
        assert.equal(p.calls.length, 1);
        assert.equal(p.calls[0].f.orig__L1__E1, "present|7");
        assert.equal(p.calls[0].f.att__L1__E1, status);
        assert.equal(p.calls[0].f.score__L1__E1, score);
        assert.equal(p.toasts.length, 1);
        assert.match(p.toasts[0], /7 → /);
        p.calls[0].resolve(ok());
        await p.settle();
        assert.deepEqual(p.kept(), []);
    });
}
test("first attendance and adding a mark to attendance are not announced", () => {
    const p = setup(grid(cell("E1")));
    p.choose(0, "ie");
    p.choose(0, "7");
    assert.deepEqual(p.toasts, []);
    assert.deepEqual(p.kept(), ["L1__E1=present|7"]);
});
test("a correction made while the previous answer is on its way is sent after it, never dropped", async () => {
    const p = setup(grid(cell("E1", "present|7")));
    p.choose(0, "qb");
    p.tick(900);
    p.choose(0, "ie");
    p.calls[0].resolve(ok());
    await p.settle();
    p.tick(900);
    assert.equal(p.calls.length, 2);
    assert.equal(p.calls[1].f.orig__L1__E1, "absent|");
    assert.equal(p.calls[1].f.att__L1__E1, "present");
    p.calls[1].resolve(ok());
    await p.settle();
    assert.deepEqual(p.kept(), []);
    assert.equal(p.selects[0].value, "ie");
});
test("bulk attendance fills only empty cells", () => {
    const p = setup(grid(cell("E1") + cell("E2", "present|7") + cell("E3", "absent|")).replace("<table>", BULK("absent")));
    p.w.document.querySelector("[data-jd-bulk]").click();
    assert.deepEqual(Array.from(p.selects, s => s.value), ["qb", "7", "qb"]);
    assert.deepEqual(p.toasts, []);
});
test("a midterm zero is an existing mark: clearing it is announced", () => {
    const p = setup('<table><tr><td><div><select data-jd-kscore><option></option><option selected>0</option></select></div></td></tr></table>');
    const select = p.w.document.querySelector("select");
    select.value = "";
    select.dispatchEvent(new p.w.Event("change", { bubbles: true }));
    p.tick(700); // bildiriş son dəyər üçün, qısa sakitlikdən sonra çıxır (QA 2026-12-25)
    assert.match(p.toasts[0], /0 → —/);
});
test("empty cell navigation ignores zero, disabled and filled cells without making a mark", () => {
    const p = setup(grid(cell("E1") + cell("E2", "present|7") + cell("E3")).replace("</form>",
        '<button type="button" data-jd-empty-next><b></b></button></form>'));
    const button = p.w.document.querySelector("[data-jd-empty-next]");
    assert.equal(button.textContent, "2");
    const visited = [];
    p.selects.forEach(el => { el.scrollIntoView = () => visited.push(el); });
    button.click();
    assert.equal(visited[0], p.selects[0]);
    assert.deepEqual(p.kept(), []);
    p.selects[2].disabled = true;
    p.choose(0, "ie");
    p.tick(20);
    assert.equal(button.hidden, true);
});
test("a pending clear is not a blank cell for a bulk action", () => {
    const p = setup(grid(cell("E1", "present|7") + cell("E2")).replace("<table>", BULK("present")));
    p.choose(0, "");
    p.w.document.querySelector("[data-jd-bulk]").click();
    assert.deepEqual(Array.from(p.selects, s => s.value), ["", "ie"]);
});
test("bulk selection cannot spill into another table for the same lesson", () => {
    const p = setup(grid(cell("E1")).replace("<table>", BULK("absent")) + grid(cell("E2")));
    p.w.document.querySelector("[data-jd-bulk]").click();
    assert.deepEqual(Array.from(p.w.document.querySelectorAll("[data-jd-semselect]"), s => s.value), ["qb", ""]);
});
test("a value put back by the lock or the vault is not announced", () => {
    const p = setup(grid(cell("E1", "present|7")));
    p.w.EMSJournalCellLock.revert(p.selects[0], "absent|");
    assert.deepEqual(p.toasts, []);
});

/* QA 2026-12-25: bildiriş doğru və sakit — «→ —» deyilmir (server müəllimə boşaltmanı yazmır), ardıcıl seçimlər bir
   bildiriş verir, «nədən» tərəfi jurnaldakı dəyərdir. */
test("a teacher's «—» on a filled cell is not announced: the server refuses it and the cell goes back", () => {
    const p = setup(grid(cell("E1", "present|0")));
    p.choose(0, "");
    p.tick(900);
    assert.deepEqual(p.toasts, []);
});
test("in «Data bərpası» (full edit) clearing a cell is a real change and is announced", () => {
    const p = setup(grid(cell("E1", "present|7"), "data-jd-full-edit"));
    p.choose(0, "");
    p.tick(900);
    assert.equal(p.toasts.length, 1);
    assert.match(p.toasts[0], /7 → —/);
});
test("quick choices on one cell give ONE notice — for the final value, from the value the journal holds", () => {
    const p = setup(grid(cell("E1", "present|7")));
    p.choose(0, "qb");
    p.tick(300);
    p.choose(0, "ie");
    p.tick(300);
    p.choose(0, "8");
    assert.deepEqual(p.toasts, [], "nothing while the teacher is still choosing");
    p.tick(900);
    assert.equal(p.toasts.length, 1);
    assert.match(p.toasts[0], /7 → 8$/, "not «q/b → i/e» or «i/e → 8» — those were never saved");
});
test("coming back to the value the journal holds is not announced at all", () => {
    const p = setup(grid(cell("E1", "present|7")));
    p.choose(0, "qb");
    p.tick(200);
    p.choose(0, "7");
    p.tick(900);
    assert.deepEqual(p.toasts, []);
});
test("after a save the next notice starts from the SAVED value", async () => {
    const p = setup(grid(cell("E1", "present|7")));
    p.choose(0, "qb");
    p.tick(900);
    assert.match(p.toasts[0], /7 → q\/b$/);
    p.calls[0].resolve(ok());
    await p.settle();
    p.choose(0, "8");
    p.tick(900);
    assert.equal(p.toasts.length, 2);
    assert.match(p.toasts[1], /q\/b → 8$/);
});
test("a pick the lock puts back before the notice is due is not announced", () => {
    const p = setup(grid(cell("E1", "present|7")));
    p.choose(0, "qb");
    p.tick(200);
    p.w.EMSJournalCellLock.revert(p.selects[0], "present|7");
    p.tick(900);
    assert.deepEqual(p.toasts, []);
});
test("two cells changed one after another are both announced", () => {
    const p = setup(grid(cell("E1", "present|7") + cell("E2", "absent|")));
    p.choose(0, "8");
    p.choose(1, "ie");
    p.tick(900);
    assert.equal(p.toasts.length, 2);
});
