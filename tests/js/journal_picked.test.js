"use strict";
/* Sahib 2026-12-25: «seçilmə anı» (picked__) yalnız müəllimin öz hərəkətindən sonra gedir — toplu doldurma,
   seyfin bərpası və proqramın dəyişdiyi dəyər seçim sayılmır (server: journal_mark_version.later_pick). */
const test = require("node:test");
const assert = require("node:assert/strict");
const { ALL, cell, grid, ok, open } = require("./journal_harness.js");

const touch = (p, target) => target.dispatchEvent(new p.w.Event("pointerdown", { bubbles: true }));

test("a hand-picked value carries its pick moment; the confirmed write drops it", async () => {
    const p = open({ body: grid(cell("E1")), now: 1766650000 });
    touch(p, p.selects[0]);
    p.choose(0, "qb");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    assert.match(p.calls[0].f.picked__L1__E1, /^\d{13}$/);
    p.calls[0].resolve(ok({ server_now_ms: 1766650002000 }));
    await p.settle();
    assert.equal(p.td(0).querySelector("[data-jd-orig]").hasAttribute("data-picked"), false);
});

test("a value changed without any gesture (restore, script) is not a pick", () => {
    const p = open({ body: grid(cell("E1")) });
    p.choose(0, "qb");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    assert.equal("picked__L1__E1" in p.calls[0].f, false);
});

test("bulk fill is not a pick", async () => {
    const body = grid(cell("E1") + cell("E2")).replace("<table>",
        '<table><thead><tr><th><button type="button" data-lesson="L1" data-jd-bulk="absent">q/b</button></th></tr></thead>');
    const p = open({ body, scripts: [...ALL, "journal_change_review.js"] });
    const button = p.w.document.querySelector("[data-jd-bulk]");
    touch(p, button);
    button.click();
    await p.settle();
    p.tick(900);
    assert.equal(p.calls.length, 1);
    assert.equal(p.calls[0].f.att__L1__E1, "absent");
    assert.equal(Object.keys(p.calls[0].f).some((name) => name.startsWith("picked__")), false);
});

test("the pick moment survives a reload through the vault", () => {
    const first = open({ body: grid(cell("E1")), now: 1766650000 });
    touch(first, first.selects[0]);
    first.choose(0, "8");
    const at = first.td(0).querySelector("[data-jd-orig]").getAttribute("data-picked");
    assert.match(at, /^\d{13}$/);
    const next = open({ body: grid(cell("E1")), store: first.dump(), now: 1766650100 });
    assert.equal(next.selects[0].value, "8");
    assert.equal(next.td(0).querySelector("[data-jd-orig]").getAttribute("data-picked"), at);
    next.tick(900);
    assert.equal(next.calls[0].f.picked__L1__E1, at);
});
