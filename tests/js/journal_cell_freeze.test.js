/* Sahib 2026-12-24: «15 dəqiqədən sonra müəllim ekranda kilid görsün — internet kəsilsə də, nə olsa da».
   journal_cell_freeze.js bütün jurnal skriptləri ilə birgə (jsdom): xana vaxtı bitəndə HƏMİŞƏ bağlanır, seçilmiş dəyər
   isə nə itir, nə də ekrandan silinir. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cell, fail, grid, ok, open } = require("./journal_harness.js");

const MIN = 60000;
const NOW = Math.floor(Date.now() / 1000) * 1000;
const iso = (ms) => new Date(ms).toISOString();
const ATTRS = 'data-jd-lock-url="/m/" data-jd-win="15" data-jd-lock-msg-time="kilid" data-jd-lock-msg-pending="gedəcək"';
const page = (cells, more = {}) => open({ body: grid(cells, ATTRS), now: NOW / 1000, ...more });
const offline = (p, off = true) => {
    Object.defineProperty(p.w.navigator, "onLine", { value: !off, configurable: true });
    p.fire(off ? "offline" : "online");
};
const wrap = (p, i = 0) => p.selects[i].closest(".jd2-semselect");
const badge = (p, i = 0) => p.td(i).querySelector("[data-jd-lock]");
const drop = async (p) => { for (const c of p.calls.splice(0)) c.reject(fail(0)); await p.settle(); };

test("offline: a new q/b closes 15 minutes after it was CHOSEN, though the server never answered", () => {
    const p = page(cell("E1", "", { lockAt: iso(NOW + 24 * 60 * MIN) }));
    offline(p);
    p.choose(0, "qb");
    p.tick(14 * MIN);
    assert.equal(wrap(p).hidden, false, "14 minutes: still open");
    p.tick(MIN);
    assert.equal(wrap(p).hidden, true, "15 minutes: closed");
    assert.equal(badge(p).textContent, "q/b", "the chosen value stays on the screen");
    assert.ok(badge(p).classList.contains("jd2-ro--pending"));
    assert.equal(p.kept().length, 1, "and is still kept for sending");
});

test("offline: q/b → i/e at minute 4 closes at minute 15 showing i/e; it is sent when the internet is back", async () => {
    const p = page(cell("E1", "absent|", { lockAt: iso(NOW + 11 * MIN) }));
    offline(p);
    p.choose(0, "ie");
    p.tick(12 * MIN);
    await drop(p);
    assert.equal(wrap(p).hidden, true);
    assert.equal(badge(p).textContent, "i/e");
    offline(p, false);
    p.tick(1000);
    const sent = p.calls.at(-1);
    assert.equal(sent.f.att__L1__E1, "present");
    assert.ok(Number(sent.f.age__L1__E1) >= 12 * 60 - 1);
    assert.ok(Math.abs(Number(sent.f.chosen__L1__E1) - NOW) < 2000, "the moment it was chosen, not sent");
    sent.resolve(ok({ cell_locks: { L1__E1: { lock_at: iso(NOW + 24 * 60 * MIN), lock_next: "presence" } }, server_now_ms: NOW + 12 * MIN }));
    await p.settle();
    p.tick(6000);
    assert.equal(wrap(p).hidden, false, "the server gave a new deadline — the cell opens again");
    assert.equal(p.td(0).querySelectorAll("[data-jd-lock]").length, 0);
    assert.equal(p.kept().length, 0);
});

test("the server refuses the held value: the stored one is shown under an ordinary lock", async () => {
    const p = page(cell("E1", "absent|", { lockAt: iso(NOW + MIN) }));
    p.choose(0, "ie");
    p.tick(2 * MIN);
    assert.equal(badge(p).textContent, "i/e");
    p.calls.at(-1).reject(fail(409, { ok: false, code: "mark_locked", message: "kilid", safe: true, unwritten_cells: ["L1__E1"],
        locked_cells: [{ key: "L1__E1", code: "time", value: "absent|", message: "kilid" }] }));
    await p.settle();
    assert.equal(p.td(0).querySelectorAll("[data-jd-lock]").length, 1);
    assert.equal(badge(p).textContent, "q/b");
    assert.ok(!badge(p).classList.contains("jd2-ro--pending"));
});

test("a request that hangs does not keep the cell open", () => {
    const p = page(cell("E1", "absent|", { lockAt: iso(NOW + 30000) }));
    p.choose(0, "ie");
    assert.equal(p.calls.length, 1);
    p.tick(28000);
    assert.equal(wrap(p).hidden, true);
    assert.equal(badge(p).textContent, "i/e");
});

test("the computer slept with the list open: a choice after the deadline is not taken", () => {
    for (const off of [false, true]) {
        const p = page(cell("E1", "absent|", { lockAt: iso(NOW + 5 * MIN) }));
        offline(p, off);
        p.jump(10 * MIN); // taymerlər işləməyib
        p.choose(0, "ie");
        assert.equal(p.selects[0].value, "qb");
        assert.equal(wrap(p).hidden, true);
        assert.equal(badge(p).textContent, "q/b");
        assert.equal(p.calls.length, 0);
        assert.equal(p.kept().length, 0);
    }
});

test("after sleep an earlier in-time choice survives a late second one", () => {
    const p = page(cell("E1", "absent|", { lockAt: iso(NOW + 5 * MIN) }));
    offline(p);
    p.choose(0, "ie");
    p.jump(10 * MIN);
    p.choose(0, "9");
    assert.equal(p.selects[0].value, "ie");
    assert.equal(badge(p).textContent, "i/e");
    assert.deepEqual([...p.kept()], ["L1__E1=present|"]);
});

test("the PC clock moved back does not reopen the time", () => {
    const p = page(cell("E1", "absent|", { lockAt: iso(NOW + 5 * MIN) }));
    const form = p.w.document.querySelector("form");
    form.setAttribute("data-jd-now", String(Math.floor(NOW / 1000)));
    let mono = 0;
    p.w.performance.now = () => mono;
    p.w.EMSJournalCellLock.serverNow(form);
    p.jump(-60 * MIN);
    mono = 6 * MIN;
    p.w.EMSJournalCellLock.tick();
    assert.equal(wrap(p).hidden, true);
});

test("choosing back the stored value restores the server's deadline", () => {
    const p = page(cell("E1", "present|", { lockAt: iso(NOW + 24 * 60 * MIN) }));
    offline(p);
    p.choose(0, "qb");
    assert.ok(Date.parse(wrap(p).getAttribute("data-jd-lock-at")) <= NOW + 15 * MIN + 1000);
    p.choose(0, "ie");
    assert.equal(wrap(p).getAttribute("data-jd-lock-at"), iso(NOW + 24 * 60 * MIN));
    p.tick(20 * MIN);
    assert.equal(wrap(p).hidden, false);
});

test("a note restored on a reloaded page keeps its own 15 minutes", () => {
    const first = page(cell("E1", "", { lockAt: iso(NOW + 24 * 60 * MIN) }));
    offline(first);
    first.choose(0, "qb");
    const p = page(cell("E1", "", { lockAt: iso(NOW + 24 * 60 * MIN) }), { store: first.dump() });
    offline(p);
    p.tick(15 * MIN);
    assert.equal(wrap(p).hidden, true);
    assert.equal(badge(p).textContent, "q/b");
});

test("RİM's own restore mode (no time limit) is never closed", () => {
    const p = open({ body: grid(cell("E1", "absent|", { lockAt: iso(NOW - MIN) }), ATTRS + " data-jd-full-edit-override"), now: NOW / 1000 });
    p.choose(0, "ie");
    p.tick(20 * MIN);
    assert.equal(wrap(p).hidden, false);
    assert.equal(p.selects[0].value, "ie");
});

test("a choice made AFTER the PC clock moved back still gets its full 15 minutes, by the server's time", () => {
    const p = page(cell("E1", "", { lockAt: iso(NOW + 24 * 60 * MIN) }));
    offline(p);
    let mono = 0;
    p.w.performance.now = () => mono;
    p.w.EMSJournalUnsent.sync(NOW);
    p.w.document.querySelector("form").setAttribute("data-jd-now", String(NOW / 1000));
    p.w.EMSJournalCellLock.serverNow(p.w.document.querySelector("form"));
    p.jump(-60 * MIN);
    mono = 30 * MIN;
    p.choose(0, "qb");
    const at = Date.parse(wrap(p).getAttribute("data-jd-lock-at"));
    assert.ok(Math.abs(at - (NOW + 45 * MIN)) < 5000, "12:30 + 15, not 11:30 + 15");
    p.w.EMSJournalCellLock.tick();
    assert.equal(wrap(p).hidden, false);
});

test("a wrong q/b corrected offline to i/e or a score does not keep the q/b deadline", () => {
    const p = page(cell("E1", "", { lockAt: iso(NOW + 24 * 60 * MIN) }));
    offline(p);
    p.choose(0, "qb");
    p.tick(MIN);
    p.choose(0, "ie");
    p.tick(20 * MIN);
    assert.equal(wrap(p).hidden, false);
});

test("giving the held value up removes the «will be sent» mark", () => {
    const p = page(cell("E1", "", {}));
    offline(p);
    p.choose(0, "qb");
    p.tick(16 * MIN);
    assert.equal(badge(p).textContent, "q/b");
    p.choose(0, "");
    assert.equal(wrap(p).hidden, false);
    assert.equal(badge(p), null);
    assert.equal(p.selects[0].value, "");
});

test("held cells do not make the page work every 250 ms", () => {
    const p = page(Array.from({ length: 6 }, (_, i) => cell("E" + i, "absent|", { lockAt: iso(NOW + MIN) })).join(""));
    offline(p);
    p.selects.forEach((s, i) => p.choose(i, "ie"));
    p.tick(2 * MIN);
    let scans = 0;
    const real = p.w.EMSJournalAutosave.changed;
    p.w.EMSJournalAutosave.changed = (...a) => { scans += 1; return real(...a); };
    p.tick(MIN);
    assert.ok(scans <= 12 * 10, `${scans} scans in a minute`);
});
