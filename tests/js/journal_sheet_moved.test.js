/* Jurnal bir yerdən yazılır (sahib 2026-12-25): journal_sheet_moved.js + avtomatik yazı / seyfin `sheet_ms` göndərişi.
   Server 409 `moved` verəndə səhifə örtülür, yazmaq dayanır, düymə (və ya bir neçə saniyə) səhifəni yeniləyir;
   yazılan xanalar seyfdə qalır. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ALL, cell, fail, grid, ok, open } = require("./journal_harness.js");

const SHEET = "1800000000000";
const BOX =
    '<div data-jd-sheet-moved hidden><div role="alertdialog" aria-modal="true"><button type="button" data-jd-sheet-moved-reload>go</button></div></div>';
const sheetGrid = (cells) => grid(cells).replace("<table>", `<input type="hidden" name="sheet_ms" value="${SHEET}" data-jd-autosave-extra><table>`);
const moved = () => fail(409, { ok: false, code: "moved", message: "elsewhere", server_now_ms: 1 });

function page(options = {}) {
    const p = open({ extra: BOX, scripts: [...ALL, "journal_sheet_moved.js"], ...options });
    const reloads = { n: 0 };
    p.w.EMSJournalSheetMoved.reload = () => { reloads.n += 1; };
    const box = p.w.document.querySelector("[data-jd-sheet-moved]");
    const refuse = (code, target = p.w.document.querySelector("form") || p.w.document) =>
        target.dispatchEvent(new p.w.CustomEvent("jd:autosave-refused", { bubbles: true, detail: { code, status: 409 } }));
    return { ...p, box, reloads, refuse, jd: p.w.document.querySelector(".jd-page"), button: box.querySelector("button") };
}

test("the overlay appears on `moved`, the page becomes inert and the button reloads", () => {
    const p = page({ body: sheetGrid(cell("E1")) });
    p.refuse("locked");
    p.refuse("reason_required");
    assert.equal(p.box.hidden, true, "other refusals do not open it");
    assert.notEqual(p.jd.inert, true);

    p.refuse("moved");
    assert.equal(p.box.hidden, false);
    assert.equal(p.jd.inert, true, "nothing more can be typed");
    assert.ok(p.w.document.documentElement.classList.contains("jd-sheet-moved-locked"));
    assert.equal(p.w.document.activeElement, p.button);
    assert.equal(p.reloads.n, 0);

    p.button.click();
    assert.equal(p.reloads.n, 1);
    assert.equal(p.button.disabled, true);
    p.tick(60000);
    assert.equal(p.reloads.n, 1, "the automatic reload does not fire a second time");
});

test("the page reloads by itself after a few seconds — the teacher need not read it", () => {
    const p = page({ body: sheetGrid(cell("E1")) });
    p.refuse("moved");
    p.refuse("moved");
    p.tick(7900);
    assert.equal(p.reloads.n, 0);
    p.tick(200);
    assert.equal(p.reloads.n, 1);
});

test("an unsent form or an open window holds the automatic reload back; the button still works", () => {
    const p = page({ body: sheetGrid(cell("E1")) + '<div class="jd-modal" data-m><div role="dialog" aria-modal="true"></div></div>' });
    let dirty = true;
    p.w.EMSJournalFormGuard.dirty = () => dirty;
    p.refuse("moved");
    p.tick(30000);
    assert.equal(p.reloads.n, 0, "open lesson window");
    p.w.document.querySelector("[data-m]").hidden = true;
    p.tick(30000);
    assert.equal(p.reloads.n, 0, "dirty non-grid form");
    dirty = false;
    p.tick(2000);
    assert.equal(p.reloads.n, 1);

    const q = page({ body: sheetGrid(cell("E1")) });
    q.w.EMSJournalFormGuard.dirty = () => true;
    q.refuse("moved");
    q.button.click();
    assert.equal(q.reloads.n, 1);
});

test("autosave sends the page's sheet; a `moved` answer stops it, opens the overlay and keeps the cell in the vault", async () => {
    const p = page({ body: sheetGrid(cell("E1") + cell("E2")) });
    p.choose(0, "qb");
    p.tick(900);
    assert.equal(p.calls[0].f.sheet_ms, SHEET);
    p.calls[0].reject(moved());
    await p.settle();
    assert.equal(p.box.hidden, false);
    assert.equal(p.jd.inert, true);
    assert.deepEqual(p.kept(), ["L1__E1=absent|"], "re-sent after the reload");
    p.tick(5000);
    assert.equal(p.calls.length, 1, "the stale page does not write again");
});

test("the vault sends the sheet only for the journal open on this page and reports `moved` without dropping cells", async () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "qb");
    a.tick(900);
    a.calls[0].reject(new TypeError("net"));
    await a.settle();

    // Eyni jurnalın başqa bölməsi (xana ekranda yoxdur): seyf bu səhifənin vərəqi ilə göndərir.
    const hidden = `<form method="post"><input type="hidden" name="sheet_ms" value="${SHEET}" data-jd-autosave-extra></form>`;
    const b = page({ body: hidden, store: a.dump() });
    b.tick(130000);
    assert.equal(b.calls.length, 1);
    assert.equal(b.calls[0].f.sheet_ms, SHEET);
    b.calls[0].reject(moved());
    await b.settle();
    assert.equal(b.box.hidden, false);
    assert.deepEqual(b.kept(), ["L1__E1=absent|"]);

    // Başqa jurnalın səhifəsi: yetim xana vərəqsiz gedir (bu səhifə o jurnalın vərəqi deyil).
    const c = page({ body: hidden, store: a.dump(), offering: "o2" });
    c.tick(130000);
    assert.equal(c.calls[0].url, "/j/o1/");
    assert.equal("sheet_ms" in c.calls[0].f, false);
    c.calls[0].resolve(ok());
    await c.settle();
    assert.equal(c.box.hidden, true);
    assert.deepEqual(c.kept(), []);
});
