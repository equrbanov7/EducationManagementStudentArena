/* 2026-12-24: «kim sonra yazıb» sualı SERVER saatı ilə həll olunur — kompüterin saatı və iki cihaz fərq etmir. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { VAULT, cell, fail, grid, ok, open } = require("./journal_harness.js");

const T0 = 1793000000000;
const page = (cells) => grid(cells, `data-jd-seen="${T0}"`);

test("every cell says when the page saw it; after a save it is the server's answer time", async () => {
    const p = open({ body: page(cell("E1") + cell("E2")) });
    p.choose(0, "qb");
    p.tick(900);
    assert.equal(p.calls[0].f.seen__L1__E1, String(T0));
    p.calls[0].resolve(ok({ server_now_ms: T0 + 5000 }));
    await p.settle();
    p.choose(0, "8");
    p.choose(1, "9");
    p.tick(900);
    assert.equal(p.calls[1].f.seen__L1__E1, String(T0 + 5000), "own write is not a foreign change");
    assert.equal(p.calls[1].f.seen__L1__E2, String(T0));
});

test("a value restored from the vault keeps the moment it was seen, not the new page's", async () => {
    const a = open({ body: page(cell("E1", "present|")) });
    a.choose(0, "qb");
    a.tick(900);
    a.calls[0].reject(new TypeError("net"));
    await a.settle();
    const b = open({ body: grid(cell("E1", "present|"), `data-jd-seen="${T0 + 900000}"`), store: a.dump() });
    b.tick(900);
    assert.equal(b.calls[0].f.att__L1__E1, "absent");
    assert.equal(b.calls[0].f.seen__L1__E1, String(T0));
    // Server toqquşma deyir, xana bazadakı dəyərə qayıdır; müəllim yenidən yazsa bu, yeni qeyddir.
    b.calls[0].resolve(ok({ written: 0, conflict: 1, conflict_cells: ["L1__E1"], unwritten_cells: ["L1__E1"], conflict_values: { L1__E1: "present|" }, server_now_ms: T0 + 901000 }));
    await b.settle();
    assert.equal(b.selects[0].value, "ie");
    b.choose(0, "qb");
    b.tick(900);
    assert.equal(b.calls[1].f.seen__L1__E1, String(T0 + 901000));
});

test("a note kept by an older page version has no seen moment — the page does not invent one", async () => {
    const a = open({ body: grid(cell("E1", "present|")) });
    a.choose(0, "qb");
    const b = open({ body: page(cell("E1", "present|")), store: a.dump() });
    b.tick(900);
    assert.equal(b.calls[0].f.att__L1__E1, "absent");
    assert.ok(!("seen__L1__E1" in b.calls[0].f));
});

test("the PC clock corrected by 10 minutes does not change the age of a note", async () => {
    const a = open({ body: page(cell("E1")), now: T0 / 1000 });
    a.choose(0, "qb");
    a.tick(900);
    a.calls[0].reject(new TypeError("net"));
    await a.settle();
    a.tick(100000);
    a.jump(600000); // saat irəli çəkildi
    const last = a.calls.length;
    a.calls[last - 1].reject(fail(503, { ok: false, code: "expired", server_now_ms: T0 + 101000 }));
    await a.settle();
    a.tick(31000);
    const sent = a.calls[a.calls.length - 1].f;
    assert.ok(a.calls.length > last, "refused as late → sent again");
    assert.ok(Number(sent.age__L1__E1) < 200, "age " + sent.age__L1__E1);
    assert.ok(Math.abs(Number(sent.until_ms) - (T0 + 101000 + 20000)) < 40000, "clock re-synchronised");
});

test("sends carry the last moment the browser waits for — page and vault", () => {
    const a = open({ body: page(cell("E1")), now: T0 / 1000 });
    a.choose(0, "qb");
    const off = Number(a.w.EMSJournalUnsent.now());
    a.tick(900);
    assert.ok(Math.abs(Number(a.calls[0].f.until_ms) - (off + 800 + 20000)) < 1500); // performance.now() həqiqi saatdır
    const b = open({ journal: false, body: "<p>x</p>", store: a.dump(), scripts: [VAULT], now: T0 / 1000 });
    b.tick(130000);
    assert.ok(Number(b.calls[0].f.until_ms) > T0);
    assert.equal(b.calls[0].f.seen__L1__E1, String(T0));
});
