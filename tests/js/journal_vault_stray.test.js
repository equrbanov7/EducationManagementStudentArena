/* Əvvəlki səhifədən qalan, təzə səhifənin XANAYA QOYA BİLMƏDİYİ qeyd ilk göndərişdə gedir (QA 2026-12-25).

   «Jurnal başqa yerdə açılıb»dan sonra səhifə yenilənir; köhnə səhifənin rədd olunmuş qeydi seyfdədir, bazada isə
   xananın dəyəri arada dəyişib — qeyd xanaya qoyulmur. Əvvəl seyf onu yalnız 60 san. yaşı tamam olanda (və hər
   avtomatik yenilənmədən sonra yenidən 60 san.) aparırdı; bu müddətdə xana köhnə dəyəri, zolaq isə «bu səhifə
   köhnədir — yeniləyin» mətnini göstərirdi. journal_unsent.js `strays` / `soon`, journal_savebar.js `vaultDone`. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cell, fail, grid, ok, open } = require("./journal_harness.js");

const NOW = 1766650000;
const WHY = '<span data-jd-save-why hidden></span></form>';
const body = (e1, e2 = "") => grid(cell("E1", e1) + cell("E2", e2)).replace("</form>", WHY);
const listed = (rows) =>
    '<div data-jd-unwritten data-cell-tpl="{value} {reason}"></div>' +
    `<script id="jd-unwritten-cells" type="application/json">${JSON.stringify(rows)}</script>`;
const ROW = { id: "r1", key: "L1__E1", kind: "mark", text: "9", author: "A", reason: "moved", note: "OLD PAGE — reload", at: "", value: "present|9", mine: true };
const why = (p) => p.w.document.querySelector("[data-jd-save-why]");

// Köhnə səhifə: 9 yazılır, server «moved» deyir — qeyd seyfdə qalır.
async function moved() {
    const a = open({ body: body(""), now: NOW });
    a.choose(0, "9");
    a.tick(900);
    assert.equal(a.calls.length, 1);
    a.calls[0].reject(fail(409, { ok: false, code: "moved" }));
    await a.settle();
    assert.deepEqual(a.kept(), ["L1__E1=present|9"]);
    return a.dump();
}

test("a note the fresh page cannot place is sent at the first vault flush, not after 60 s", async () => {
    const p = open({ body: body("present|8"), store: await moved(), now: NOW + 5 });
    assert.equal(p.selects[0].value, "8", "the journal's value is on the screen — the note does not fit the cell");
    assert.equal(p.summary(), "pending 1", "the bar says the note is being written");
    p.tick(3900);
    assert.equal(p.calls.length, 0);
    p.tick(200);
    assert.equal(p.calls.length, 1, "first flush, 4 s after load");
    assert.equal(p.calls[0].f.score__L1__E1, "9");
    assert.equal(p.summary(), "pending 1");
    p.calls[0].resolve(ok({ server_now_ms: (NOW + 10) * 1000 }));
    await p.settle();
    p.tick(10);
    assert.equal(p.selects[0].value, "9", "the delivered note comes to the screen");
    assert.deepEqual(p.kept(), []);
    assert.equal(p.summary(), "clean");
});

test("each automatic reload does not push the delivery back: a failed try and its back-off do not hold the next page", async () => {
    const b = open({ body: body("present|8"), store: await moved(), now: NOW + 5 });
    b.tick(4100);
    b.calls[0].reject(fail(0));
    await b.settle();
    b.tick(30000);
    assert.equal(b.calls.length, 1, "one hurried try per page — then the ordinary back-off");
    assert.equal(b.summary(), "unsaved 1", "after a failed try the bar says it is not written yet");
    const c = open({ body: body("present|8"), store: b.dump(), now: NOW + 40 });
    c.tick(4100);
    assert.equal(c.calls.length, 1, "the reloaded page sends at its first flush");
});

test("a note the page DID place is left to the page's own autosave — the vault does not race it", async () => {
    const p = open({ body: body(""), store: await moved(), now: NOW + 5 });
    assert.equal(p.selects[0].value, "9");
    p.tick(900);
    assert.equal(p.calls.length, 1, "the page's autosave carries it, before the vault's first flush");
    assert.equal(p.calls[0].f.score__L1__E1, "9");
    p.tick(5000);
    assert.equal(p.calls.length, 1, "the vault sends nothing for a cell the page owns");
});

test("a note written on THIS page keeps the age rule (the page may still be sending it)", async () => {
    const p = open({ body: body("present|7"), now: NOW });
    p.choose(0, "9");
    p.tick(900);
    p.calls[0].reject(fail(409, { ok: false, code: "moved" })); // the page's own autosave stops; the note is in the vault
    await p.settle();
    p.tick(30000);
    assert.equal(p.calls.length, 1, "younger than 60 s and not left from an earlier page — the vault waits");
});

test("meanwhile the bar does not repeat «this page is old — reload»; afterwards it tells the server's new answer", async () => {
    const p = open({ body: body("present|8"), store: await moved(), now: NOW + 5, extra: listed([ROW]) });
    assert.equal(p.td(0).classList.contains("jd-cell--unwritten"), true);
    assert.equal(why(p).hidden, true, "the stale advice is not shown while the vault is delivering");
    assert.equal(p.summary(), "pending 1");
    p.tick(4100);
    p.calls[0].resolve(ok({ unwritten_cells: ["L1__E1"], unwritten_notes: { L1__E1: "changed elsewhere — check" }, conflict_cells: ["L1__E1"] }));
    await p.settle();
    p.tick(10);
    assert.equal(why(p).textContent, "1 × changed elsewhere — check");
    assert.equal(why(p).hidden, false);
    assert.equal(p.summary(), "held 1");
    assert.equal(p.selects[0].value, "8", "the journal's value stays on the screen");
});

test("a delivered note closes its list row on the screen: no red frame, no stale advice", async () => {
    const p = open({ body: body("present|8"), store: await moved(), now: NOW + 5, extra: listed([ROW]) });
    p.tick(4100);
    p.calls[0].resolve(ok({ server_now_ms: (NOW + 10) * 1000 }));
    await p.settle();
    p.tick(10);
    assert.equal(p.selects[0].value, "9");
    assert.equal(p.td(0).classList.contains("jd-cell--unwritten"), false);
    assert.equal(why(p).hidden, true);
    assert.equal(p.summary(), "clean");
});

test("offline the bar does not claim the note is being written", async () => {
    const p = open({ body: body("present|8"), store: await moved(), now: NOW + 5 });
    Object.defineProperty(p.w.navigator, "onLine", { value: false, configurable: true });
    p.fire("offline");
    assert.equal(p.summary(), "unsaved 1");
});
