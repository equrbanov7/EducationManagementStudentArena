/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-23: «müəllimlərin yazdığı heç nə itməməlidir, heç vaxt».
   Auditin tapdığı 12 itki yolu — hər biri ƏSL DOM-da (jsdom), bütün jurnal skriptləri birgə. İki «səhifə açılışı»
   eyni localStorage-i paylaşır (`store`).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ALL, BAR, JS, VAULT, cell, fail, grid, ok, open } = require("./journal_harness.js");

test("a cell is in the vault the moment it is typed and leaves only after the server's safe answer", async () => {
    const p = open({ body: grid(cell("E1")) });
    p.choose(0, "qb");
    assert.deepEqual(p.kept(), ["L1__E1=absent|"], "before any request");
    p.tick(900);
    p.calls[0].resolve(ok({ safe: undefined }));
    await p.settle();
    assert.deepEqual(p.kept(), ["L1__E1=absent|"], "an answer without `safe` does not empty the vault");
    p.choose(0, "8");
    p.tick(900);
    p.calls[1].resolve(ok());
    await p.settle();
    assert.deepEqual(p.kept(), []);
    assert.equal(p.w.EMSJournalUnsent.list().length, 0);
});

test("1. opening another tab / filter of the journal no longer destroys unsent cells — they are sent from there", async () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "qb");
    a.tick(900);
    a.calls[0].reject(new TypeError("net"));
    await a.settle();
    const b = open({ body: "<p>Yekun</p>", store: a.dump() });
    assert.deepEqual(b.kept(), ["L1__E1=absent|"]);
    b.tick(130000);
    assert.equal(b.calls.length, 1);
    assert.equal(b.calls[0].url, "/j/o1/");
    assert.equal(b.calls[0].f.att__L1__E1, "absent");
    assert.equal(b.calls[0].f.page_user, "u1");
    assert.equal(b.calls[0].f.action, "save_marks");
    b.calls[0].resolve(ok());
    await b.settle();
    assert.deepEqual(b.kept(), []);
    assert.deepEqual(b.toasts, ["written 1"]);
});

test("1b. an old-format draft from before the vault is adopted, not deleted", () => {
    const draft = JSON.stringify({ orig__L9__E1: "", att__L9__E1: "absent", score__L9__E1: "", orig__L9__E2: "present|", att__L9__E2: "present", score__L9__E2: "", __at: Date.now() - 3600000 });
    const p = open({ body: grid(cell("E1")), store: { "jdDraft:u1:o1:t:old": draft } });
    assert.deepEqual(p.kept(), ["L9__E1=absent|"], "only the changed cell");
});

test("a page outside the journal delivers the cells too; another person's cells are never sent", async () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "9");
    const other = open({ journal: false, body: "<p>Kabinet</p>", store: a.dump(), user: "u2", scripts: [VAULT] });
    other.tick(600000);
    assert.equal(other.calls.length, 0, "u2 sends nothing of u1");
    const mine = open({ journal: false, body: "<p>Kabinet</p>", store: other.dump(), scripts: [VAULT] });
    mine.tick(130000);
    assert.equal(mine.calls.length, 1);
    mine.calls[0].reject(fail(409, { safe: true, code: "reason_required", unwritten_cells: ["L1__E1"] }));
    await mine.settle();
    assert.deepEqual(mine.toasts, ["kept 1"]);
    assert.deepEqual(mine.kept(), []);
});

test("2. a correction made while the first save is in flight and then leaving: the beacon names our own first send", () => {
    const p = open({ body: grid(cell("E1")) });
    p.choose(0, "8");
    p.tick(900);
    p.choose(0, "9");
    p.fire("pagehide");
    assert.equal(p.beacons.length, 1);
    assert.equal(p.beacons[0].score__L1__E1, "9");
    assert.ok(Number(p.beacons[0].chosen__L1__E1) > 0);
    assert.equal(p.beacons[0].age__L1__E1, "0");
    assert.ok(p.beacons[0].origsent__L1__E1.split(";").includes("present|8"));
    const again = open({ body: grid(cell("E1", "present|8")), store: p.dump() });
    assert.equal(again.selects[0].value, "9", "restored over our own earlier value");
    again.tick(900);
    assert.equal(again.calls[0].f.origsent__L1__E1, "present|8");
    assert.equal(again.calls[0].f.chosen__L1__E1, p.beacons[0].chosen__L1__E1);
});

test("3. a form without autosave: no refresh over it, no «all saved», the browser asks", () => {
    const form = '<form method="post"><input name="topic" value=""></form>';
    const p = open({ body: form });
    p.w.HTMLElement.prototype.getClientRects = () => [1];
    const input = p.w.document.querySelector("[name=topic]");
    p.w.EMSJournalFormGuard.mark(input.form);
    p.w.EMSJournalTabSync.received({ offering: "o1", tab: "other" });
    p.tick(60000);
    assert.equal(p.reloads.n, 0);
    assert.equal(p.fire("beforeunload").defaultPrevented, true);
    p.fire("submit", input.form);
    assert.equal(p.fire("beforeunload").defaultPrevented, false, "our own submit does not ask");
});

test("4. the session came back: a stopped autosave continues by itself; until then leaving asks", async () => {
    const p = open({ body: grid(cell("E1") + cell("E2")) });
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].reject(fail(401, { session_expired: true }));
    await p.settle();
    p.choose(1, "qb");
    p.tick(1000);
    assert.equal(p.summary(), "unsaved 2");
    assert.equal(p.fire("beforeunload").defaultPrevented, true);
    p.w.document.dispatchEvent(new p.w.CustomEvent("ems:session-restored"));
    assert.equal(p.calls.length, 2);
    assert.equal(p.calls[1].f.att__L1__E2, "absent");
});

test("5. «locked» without naming the cell: cells go one by one, only the really refused one is not written", async () => {
    const p = open({ body: grid(cell("E1") + cell("E2")) });
    p.choose(0, "ie");
    p.choose(1, "qb");
    p.tick(900);
    p.calls[0].reject(fail(409, { code: "mark_locked", message: "kilid" }));
    await p.settle();
    p.tick(900);
    assert.deepEqual(Object.keys(p.calls[1].f).filter((k) => k.startsWith("att__")), ["att__L1__E1"]);
    p.calls[1].resolve(ok());
    await p.settle();
    p.tick(900);
    assert.deepEqual(Object.keys(p.calls[2].f).filter((k) => k.startsWith("att__")), ["att__L1__E2"]);
    p.calls[2].reject(fail(409, { code: "mark_locked", message: "kilid", safe: true, unwritten_cells: ["L1__E2"] }));
    await p.settle();
    p.tick(60000);
    assert.equal(p.calls.length, 3, "no loop");
    assert.equal(p.summary(), "held 1");
});

test("6. a cell the server skipped is shown as NOT written", async () => {
    const p = open({ body: grid(cell("E1") + cell("E2")) });
    p.choose(0, "ie");
    p.choose(1, "ie");
    p.tick(900);
    p.calls[0].resolve(ok({ skipped: 1, unwritten_cells: ["L1__E2"] }));
    await p.settle();
    p.tick(1);
    assert.equal(p.summary(), "held 1");
    assert.ok(p.td(1).classList.contains("jd-cell--unwritten"));
    assert.ok(!p.td(0).classList.contains("jd-cell--unwritten"));
    assert.deepEqual(p.kept(), [], "kept on the server's list");
});

test("7. the lock timer closes the cell with the typed value on it; the value stays in the vault and is delivered", async () => {
    const now = Date.now();
    const at = new Date(now + 20000).toISOString();
    const q = open({ body: grid(cell("E1", "absent|", { lockAt: at }), `data-jd-lock-timer data-jd-now="${Math.floor(now / 1000)}"`) });
    q.choose(0, "ie");
    q.tick(900);
    q.calls[0].reject(new TypeError("net"));
    await q.settle();
    Object.defineProperty(q.w.navigator, "onLine", { value: false, configurable: true });
    for (let i = 0; i < 12; i += 1) {
        q.tick(5000);
        q.calls.forEach((c) => c.reject(new TypeError("net"))); // hər cəhd cavabsız qalır
        await q.settle();
    }
    assert.equal(q.selects[0].closest(".jd2-semselect").hidden, true, "locked in place");
    assert.equal(q.td(0).querySelector("[data-jd-lock]").textContent, "i/e", "the typed value is what the teacher sees");
    assert.deepEqual(q.kept(), ["L1__E1=present|"]);
    Object.defineProperty(q.w.navigator, "onLine", { value: true, configurable: true });
    const before = q.calls.length;
    q.tick(130000);
    assert.equal(q.calls.length, before + 1, "the locked cell is sent");
});

test("8. «Yadda saxla» stays on the page, sends everything and reports the server's answer", async () => {
    const p = open({ body: grid(cell("E1") + cell("E2")) });
    p.choose(0, "ie");
    const form = p.w.document.querySelector("form");
    assert.equal(p.fire("submit", form).defaultPrevented, true);
    assert.equal(p.calls.length, 1);
    assert.deepEqual(p.toasts, []);
    p.calls[0].resolve(ok());
    await p.settle();
    p.tick(1);
    assert.deepEqual(p.toasts, ["asked-ok"]);
    p.choose(1, "qb");
    p.tick(900);
    assert.equal(p.calls.length, 2, "autosave is still alive after the button");
    p.fire("submit", form);
    p.calls[1].reject(fail(500, null));
    await p.settle();
    p.tick(1);
    assert.equal(p.toasts.at(-1), "asked-bad 1");
});

test("9. a newer draft that never touched the cell does not hide the older draft's real mark", () => {
    const d = (e1, e2, at) => JSON.stringify({ orig__L1__E1: "", att__L1__E1: e1, score__L1__E1: "", orig__L1__E2: "", att__L1__E2: e2, score__L1__E2: "", __at: at });
    const p = open({ body: grid(cell("E1") + cell("E2")), store: { "jdDraft:u1:o1:t:a": d("absent", "", 1), "jdDraft:u1:o1:t:b": d("", "present", 2) } });
    assert.deepEqual(p.selects.map((s) => s.value), ["qb", "ie"]);
});

test("10. the grid script did not load: the cell still goes with its value", () => {
    const p = open({ body: grid(cell("E1")), scripts: [VAULT, "journal_cell_state.js", "journal_vault_link.js", "journal_leave_beacon.js", "journal_grid_autosave.js"] });
    p.choose(0, "8");
    p.tick(900);
    assert.equal(p.calls[0].f.att__L1__E1, "present");
    assert.equal(p.calls[0].f.score__L1__E1, "8");
});

test("10b. nothing loaded: the bar never claims «saved»", () => {
    const p = open({ body: grid(cell("E1")), scripts: [] });
    assert.equal(p.summary(), "loading");
});

test("11. leaving with 120 cells: beacons under the 64 KB limit; staying on the page sends them again", () => {
    const p = open({ body: grid([...Array(120)].map((_, i) => cell("E" + i)).join("")) });
    p.selects.forEach((_, i) => p.choose(i, "ie"));
    p.fire("beforeunload");
    p.fire("pagehide");
    const sent = p.beacons.flatMap((b) => Object.keys(b).filter((k) => k.startsWith("att__")));
    assert.equal(sent.length, 120);
    assert.equal(new Set(sent).size, 120, "chunks, and the second event does not repeat them");
    assert.equal(p.kept().length, 120, "a beacon is not a confirmation");
    p.tick(7000);
    assert.equal(p.calls.length, 1, "the page is still open (a download link) — the normal save goes on");
});

test("12. the browser cannot store anything: the bar says so and leaving asks", () => {
    const p = open({ body: grid(cell("E1")), throwing: true });
    p.choose(0, "qb");
    p.tick(1);
    assert.match(p.summary(), /nostore/);
    assert.equal(p.fire("beforeunload").defaultPrevented, true);
});

test("the teacher changing the cell back empties the vault; the lock's revert does not", () => {
    const p = open({ body: grid(cell("E1", "present|")) });
    p.choose(0, "8");
    assert.equal(p.kept().length, 1);
    p.choose(0, "ie");
    assert.equal(p.kept().length, 0);
});

test("a vault cell already written by the server is dropped, not sent forever", () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "8");
    const b = open({ body: grid(cell("E1", "present|8")), store: a.dump() });
    b.tick(130000);
    assert.deepEqual(b.kept(), []);
    assert.equal(b.calls.length, 0);
});

test("a value changed on the server meanwhile is not overwritten on screen; the server gets the old one to record", () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "8");
    const b = open({ body: grid(cell("E1", "absent|")), store: a.dump() });
    assert.equal(b.selects[0].value, "qb");
    b.tick(130000);
    assert.equal(b.calls.length, 1);
    assert.equal(b.calls[0].f.orig__L1__E1, "", "the server sees what the teacher saw → conflict → kept on the list");
});

test("a refusal without `safe` is retried with growing pauses, never dropped", async () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "8");
    const b = open({ journal: false, body: "", store: a.dump(), scripts: [VAULT] });
    b.tick(130000);
    b.calls[0].reject(fail(502, null));
    await b.settle();
    b.tick(3600000);
    for (let i = 1; i < 20 && b.calls[i]; i += 1) {
        b.calls[i].reject(fail(502, null));
        await b.settle();
        b.tick(3600000);
    }
    assert.deepEqual(b.kept(), ["L1__E1=present|8"]);
    assert.ok(b.calls.length >= 2 && b.calls.length < 20);
});

test("periodic refresh: only after work, in a quiet moment and with nothing unsent", async () => {
    const p = open({ body: grid(cell("E1")) });
    p.tick(1200000);
    assert.equal(p.reloads.n, 0, "an untouched page is left alone");
    p.fire("pointerdown", p.w.document.body);
    p.choose(0, "8");
    p.tick(900);
    p.tick(120000);
    assert.equal(p.reloads.n, 0, "an unanswered save blocks it");
    p.calls[0].resolve(ok());
    await p.settle();
    p.tick(16000);
    assert.ok(p.reloads.n >= 1);
    assert.ok(Number(p.w.sessionStorage.getItem("jdIdleLast:o1")) > 0, "the idle clock is carried over");
});

test("unwritten cells recorded earlier are marked when the page opens", async () => {
    const list = JSON.stringify([{ key: "L1__E2", kind: "mark", text: "q/b", author: "M", reason: "R", at: "23.12.2026 10:55" }]);
    const p = open({
        body: `<div data-jd-unwritten data-cell-tpl="{value} {author} {at} {reason}"></div><script id="jd-unwritten-cells" type="application/json">${list}</script>` + grid(cell("E1") + cell("E2")),
    });
    assert.ok(p.td(1).classList.contains("jd-cell--unwritten"));
    assert.equal(p.td(1).title, "q/b M 23.12.2026 10:55 R");
    assert.equal(p.summary(), "held 1", "the bar does not say «all written» next to a red cell");
    p.choose(1, "qb");
    assert.equal(p.w.document.querySelectorAll(".jd-cell--unwritten").length, 1);
    p.tick(900);
    p.calls[0].resolve(ok());
    await p.settle();
    p.tick(1);
    assert.equal(p.summary(), "clean");
});

test("an old entry returned from the vault carries its real age; a fresh one does not", () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "qb");
    const store = a.dump();
    const key = Object.keys(store).find((k) => k.startsWith("jdV:"));
    store[key] = JSON.stringify({ ...JSON.parse(store[key]), at: Date.now() - 7200000, s: undefined });
    const b = open({ body: grid(cell("E1") + cell("E2")), store });
    assert.equal(b.selects[0].value, "qb");
    b.choose(1, "ie");
    b.tick(900);
    assert.ok(Math.abs(Number(b.calls[0].f.age__L1__E1) - 7200) < 5);
    assert.equal(b.calls[0].f.age__L1__E2, undefined);
});

test("a cell the server could keep nowhere stays in the browser", async () => {
    const a = open({ body: grid(cell("E1") + cell("E2")) });
    a.choose(0, "qb");
    a.choose(1, "qb");
    a.tick(900);
    a.calls[0].resolve(ok({ skipped: 1, unwritten_cells: ["L1__E2"], unkept_cells: ["L1__E2"] }));
    await a.settle();
    assert.deepEqual(a.kept(), ["L1__E2=absent|"]);
});

// ── Müstəqil yoxlamanın tapdıqları (2026-12-23) ─────────────────────────────
const kcell = (e, v) =>
    `<td data-jd-cell="C1__${e}"><input type="hidden" name="korig__C1__${e}" value="${v}" data-jd-orig><div class="jd2-semselect">` +
    `<select data-jd-kscore name="kscore__C1__${e}">${["", "10", "15", "20"].map((o) => `<option value="${o}"${o === v ? " selected" : ""}>${o}</option>`).join("")}</select></div></td>`;
const kform = (c) =>
    '<form method="post" data-jd-draft="kollokvium" data-jd-autosave data-jd-autosave-url="/k/o1/">' +
    `<input type="hidden" name="csrfmiddlewaretoken" value="tok"><table><tbody><tr>${c}</tr></tbody></table>${BAR}</form>`;
const press = (p) => p.fire("submit", p.w.document.querySelector("form"));
const lockNow = (p) => Object.defineProperty(p.w.navigator, "onLine", { value: false, configurable: true });

test("a value that lives only in the browser vault is never reported as saved", async () => {
    const a = open({ body: grid(cell("E1")) });
    lockNow(a);
    a.choose(0, "qb");
    a.tick(900);
    if (a.calls[0]) { a.calls[0].reject(new TypeError("net")); await a.settle(); }
    a.selects[0].disabled = true; // kilid taymeri xananı bağlayıb
    a.w.EMSJournalSavebar.update(a.w.document.querySelector("form"));
    assert.deepEqual(a.kept(), ["L1__E1=absent|"]);
    assert.equal(a.summary(), "unsaved 1");
    assert.equal(a.fire("beforeunload").defaultPrevented, true);
    press(a);
    a.tick(10);
    assert.ok(!a.toasts.includes("asked-ok"));
});

test("«Yadda saxla» also delivers cells that are not on this page, then says so", async () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "qb");
    const b = open({ body: grid(cell("E9")), store: a.dump() });
    // QA 2026-12-25: əvvəlki səhifədən qalan, bu vərəqdə olmayan qeydi seyf ilk göndərişdə aparır — zolaq «yazılır» deyir.
    assert.equal(b.summary(), "pending 1");
    press(b);
    assert.equal(b.calls.length, 1, "at once, without the one-minute wait");
    b.calls[0].resolve(ok());
    await b.settle();
    b.tick(10);
    assert.equal(b.summary(), "clean");
    assert.ok(b.toasts.includes("asked-ok"));
});

test("changing back after a lost answer is sent — the wrong mark does not stay in the journal", async () => {
    const p = open({ body: grid(cell("E1", "present|")) });
    p.choose(0, "qb");
    p.tick(900);
    p.calls[0].reject(new TypeError("net")); // server yazıb, cavab itib
    await p.settle();
    p.choose(0, "ie");
    assert.notEqual(p.summary(), "clean");
    assert.deepEqual(p.kept(), ["L1__E1=present|"]);
    p.tick(5000);
    assert.equal(p.calls.at(-1).f.att__L1__E1, "present");
    assert.equal(p.calls.at(-1).f.origsent__L1__E1.includes("absent|"), true);
    const q = open({ body: grid(cell("E1", "absent|")), store: p.dump() });
    q.tick(1000);
    assert.equal(q.calls[0].f.att__L1__E1, "present", "the reopened journal finishes the correction");
    p.calls.at(-1).resolve(ok());
    await p.settle();
    p.tick(10);
    assert.equal(p.summary(), "clean");
    assert.deepEqual(p.kept(), []);
});

test("a Midterm conflict shows the journal's value; without one the cell stays unwritten", async () => {
    const answer = { written: 0, conflict: 1, conflict_cells: ["C1__E1"], unwritten_cells: ["C1__E1"] };
    const p = open({ body: kform(kcell("E1", "")) });
    p.choose(0, "15");
    press(p);
    p.calls[0].resolve(ok({ ...answer, conflict_values: { C1__E1: "10" } }));
    await p.settle();
    p.tick(1);
    assert.equal(p.selects[0].value, "10");
    assert.ok(!p.toasts.includes("asked-ok"), "a refused score is not «all saved»");
    const q = open({ body: kform(kcell("E1", "")) });
    q.choose(0, "15");
    press(q);
    q.calls[0].resolve(ok(answer));
    await q.settle();
    q.tick(1);
    assert.equal(q.summary(), "held 1");
});

test("cancelling the reason withdraws the value from the server list", async () => {
    const dialog =
        '<div data-jd-fe-dialog hidden data-msg-reverted="rev {n}"><input data-jd-fe-dialog-input data-min="3">' +
        '<p data-jd-fe-dialog-error hidden></p><button data-jd-fe-cancel>c</button><button data-jd-fe-confirm>ok</button></div>';
    const p = open({ body: grid(cell("E1") + cell("E2"), "data-jd-full-edit"), scripts: [...ALL, "journal_full_edit.js"], extra: dialog });
    p.w.document.querySelector("[data-jd-vault]").setAttribute("data-withdraw-url", "/w/");
    p.choose(0, "qb");
    p.tick(900);
    p.calls[0].reject(fail(409, { ok: false, safe: true, code: "reason_required", reason_cells: ["L1__E1"], unwritten_cells: ["L1__E1"], written: 0 }));
    await p.settle();
    p.tick(1);
    p.w.document.querySelector("[data-jd-fe-cancel]").click();
    p.w.document.querySelector(".jd-sw-del__ok").click(); // «imtina» təsdiqlə olur (2026-12-23)
    p.tick(1);
    const sent = p.calls.filter((c) => c.url === "/w/");
    assert.equal(sent.length, 1);
    assert.deepEqual([sent[0].f.offering, sent[0].f.kind, sent[0].f.cell], ["o1", "mark", "L1__E1"]);
    assert.equal(sent[0].f.age, "0");
    sent[0].reject(new TypeError("net"));
    await p.settle();
    p.tick(20000);
    const again = p.calls.filter((c) => c.url === "/w/");
    assert.deepEqual([again.length, again[1].f.age], [2, "20"], "a late cancellation tells its age");
    assert.equal(p.summary(), "clean");
});

test("clearing a cell survives a network failure, in Midterm and in the RİM mode", async () => {
    const a = open({ body: kform(kcell("E1", "15")) });
    a.choose(0, "");
    a.tick(900);
    a.calls[0].reject(new TypeError("net"));
    await a.settle();
    const b = open({ body: "<p>Yekun</p>", store: a.dump() });
    b.tick(200000);
    assert.deepEqual([b.calls[0].f.kscore__C1__E1, b.calls[0].f.korig__C1__E1], ["", "15"]);
    const at = "data-jd-full-edit data-jd-full-edit-override";
    const scripts = [...ALL, "journal_full_edit.js"];
    const c = open({ body: grid(cell("E1", "present|8"), at), scripts });
    c.choose(0, "");
    c.tick(900);
    assert.equal(c.calls[0].f.att__L1__E1, "clear");
    c.calls[0].reject(new TypeError("net"));
    await c.settle();
    const d = open({ body: grid(cell("E1", "present|8"), at), scripts, store: c.dump() });
    d.tick(1000);
    assert.equal(d.calls[0].f.att__L1__E1, "clear");
});

test("«Yadda saxla» on a cell the server refuses does not say that everything is saved", async () => {
    const p = open({ body: grid(cell("E1", "present|")) });
    p.choose(0, "8");
    press(p);
    p.calls[0].reject(fail(409, {
        ok: false, safe: true, code: "mark_locked", message: "kilidli", unwritten_cells: ["L1__E1"],
        locked_cells: [{ key: "L1__E1", code: "time", value: "present|", message: "kilidli" }],
    }));
    await p.settle();
    p.tick(1000);
    assert.ok(p.toasts.includes("held 1"));
    assert.ok(!p.toasts.includes("asked-ok"));
});

test("an «ok» answer that skips a cell and does not confirm its safety keeps the cell and repeats", async () => {
    const p = open({ body: grid(cell("E1")) });
    p.choose(0, "8");
    p.tick(900);
    p.calls[0].resolve({ ok: true, written: 0, skipped: 1, rejected: 0, conflict: 0, conflict_cells: [] });
    await p.settle();
    p.tick(1);
    assert.equal(p.summary(), "unsaved 1");
    assert.deepEqual(p.kept(), ["L1__E1=present|8"]);
    p.tick(5000);
    assert.equal(p.calls.length, 2);
});

test("changing a cell and changing it back at once does not leave «saving…» on the screen", () => {
    const p = open({ body: grid(cell("E1", "present|")) });
    p.choose(0, "8");
    p.choose(0, "ie");
    p.tick(1000);
    assert.equal(p.calls.length, 0);
    assert.notEqual(p.w.document.querySelector("[data-jd-autosave-status]").textContent, "saving");
});

test("restoring a draft writes it once, not once per cell", () => {
    const cells = Array.from({ length: 40 }, (_, i) => cell("E" + i)).join("");
    const a = open({ body: grid(cells) });
    a.choose(0, "qb");
    const store = a.dump();
    const dom = open({ body: grid(cells), store, scripts: [] });
    let writes = 0;
    const real = dom.w.Storage.prototype.setItem;
    dom.w.Storage.prototype.setItem = function (k, v) { if (k.startsWith("jdDraft")) writes += 1; return real.call(this, k, v); };
    ["journal_grid_draft_store.js", "journal_grid.js"].forEach((name) => dom.w.eval(JS(name)));
    assert.ok(writes <= 2, String(writes));
});

test("a wrong computer clock does not delete fresh entries", () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "qb");
    const b = open({ body: "<p>x</p>", store: a.dump() });
    b.tick(400 * 86400000 / 1000); // qısa fasilə
    const key = Object.keys(a.dump()).find((k) => k.startsWith("jdV:"));
    const old = { ...a.dump(), [key]: JSON.stringify({ ...JSON.parse(a.dump()[key]), at: Date.now() - 400 * 86400000 }) };
    assert.deepEqual(open({ body: "<p>x</p>", store: old }).kept(), ["L1__E1=absent|"]);
});

// ── İkinci müstəqil yoxlama (2026-12-23, yayımdan sonra) ────────────────────
test("a tab that gave the journal away neither sends nor rewrites its old value", async () => {
    const p = open({ body: grid(cell("E1")) });
    p.choose(0, "8");
    p.tick(900);
    p.calls[0].reject(fail(502, null));
    await p.settle();
    p.w.document.documentElement.classList.add("jd-tab-locked");
    const key = Object.keys(p.dump()).find((k) => k.startsWith("jdV:"));
    const newer = { ...JSON.parse(p.dump()[key]), v: "present|9" }; // başqa vərəqdə 9 yazılıb
    p.w.localStorage.setItem(key, JSON.stringify(newer));
    p.tick(50000);
    p.fire("pagehide");
    assert.equal(p.calls.length, 1);
    assert.equal(p.beacons.length, 0);
    assert.deepEqual(p.kept(), ["L1__E1=present|9"]);
});

test("a value refused as a conflict stays visible in the bar until the teacher retypes the cell", async () => {
    const p = open({ body: grid(cell("E1") + cell("E2")) });
    p.choose(0, "8");
    p.tick(900);
    p.calls[0].resolve(ok({ written: 0, conflict: 1, conflict_cells: ["L1__E1"], conflict_values: { L1__E1: "present|7" }, unwritten_cells: ["L1__E1"] }));
    await p.settle();
    p.tick(1);
    assert.equal(p.selects[0].value, "7");
    assert.equal(p.summary(), "held 1");
    p.choose(1, "ie");
    p.tick(900);
    p.calls[1].resolve(ok());
    await p.settle();
    p.tick(1);
    assert.equal(p.summary(), "held 1", "the next successful save does not hide it");
    p.choose(0, "9");
    p.tick(900);
    p.calls[2].resolve(ok());
    await p.settle();
    p.tick(1);
    assert.equal(p.summary(), "clean");
    assert.ok(!p.td(0).classList.contains("jd-cell--conflict"));
});

test("an entry the server never confirms is reported once a day and never deleted", async () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "8");
    const b = open({ journal: false, body: "", store: a.dump(), scripts: [VAULT] });
    for (let i = 0; i < 200; i += 1) {
        b.tick(86400000);
        for (const call of b.calls.splice(0)) call.reject(fail(404, null));
        await b.settle();
    }
    assert.deepEqual(b.kept(), ["L1__E1=present|8"]);
    const said = b.toasts.filter((t) => t === "stuck 1").length;
    assert.ok(said > 100 && said <= 201, String(said));
});

test("retyping a value the journal has moved past is a new entry, not an old one", () => {
    const a = open({ body: grid(cell("E1", "present|7")) });
    a.choose(0, "8");
    const store = a.dump();
    const key = Object.keys(store).find((k) => k.startsWith("jdV:"));
    store[key] = JSON.stringify({ ...JSON.parse(store[key]), at: Date.now() - 172800000, next: Date.now() + 7200000 });
    Object.keys(store).filter((k) => k.startsWith("jdDraft:")).forEach((k) => delete store[k]);
    const b = open({ body: grid(cell("E1", "present|9")), store });
    assert.equal(b.selects[0].value, "9");
    b.choose(0, "8");
    b.tick(900);
    assert.equal(b.calls[0].f.att__L1__E1, "present");
    assert.equal(b.calls[0].f.age__L1__E1, undefined);
});

test("an entry from a fast computer clock is still delivered from other pages", () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "8");
    const store = a.dump();
    const key = Object.keys(store).find((k) => k.startsWith("jdV:"));
    store[key] = JSON.stringify({ ...JSON.parse(store[key]), at: Date.now() + 172800000, s: undefined, next: Date.now() + 172800000 });
    const b = open({ journal: false, body: "", store, scripts: [VAULT] });
    b.tick(5000);
    assert.equal(b.calls.length, 1);
    assert.equal(b.calls[0].f.age__L1__E1, "0");
});

test("«locked» without a cell name and without `safe` is retried, not called «kept on the list»", async () => {
    const p = open({ body: grid(cell("E1")) });
    p.choose(0, "8");
    p.tick(900);
    p.calls[0].reject(fail(409, { ok: false, code: "mark_locked", message: "x" }));
    await p.settle();
    p.tick(1);
    assert.equal(p.summary(), "unsaved 1");
    p.tick(5000);
    assert.equal(p.calls.length, 2);
});

test("when the connection returns, waiting entries go at once", async () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "8");
    const store = a.dump();
    const key = Object.keys(store).find((k) => k.startsWith("jdV:"));
    store[key] = JSON.stringify({ ...JSON.parse(store[key]), n: 9, next: Date.now() + 18000000 });
    const b = open({ journal: false, body: "", store, scripts: [VAULT] });
    b.tick(120000);
    assert.equal(b.calls.length, 0);
    b.fire("online");
    b.tick(1600);
    assert.equal(b.calls.length, 1);
});

// ── Üçüncü yoxlama (2026-12-23): brauzerin yaddaşı dolu olanda köhnə vərəqin qaralaması ──────────────────────
const OLD_DRAFT = "jdDraft:u1:o1:t:old";
const oldDraft = () => ({ [OLD_DRAFT]: JSON.stringify({ orig__L9__E1: "", att__L9__E1: "absent", score__L9__E1: "", __at: Date.now() - 3600000 }) });

test("a full browser storage: the older tab's draft is not deleted, the bar does not say «clean», the mark is still delivered", async () => {
    const p = open({ body: grid(cell("E1")), store: oldDraft(), throwing: true });
    assert.ok(p.dump()[OLD_DRAFT], "the draft is the only copy — it stays");
    assert.equal(p.summary(), "unsaved 1 nostore");
    assert.equal(p.fire("beforeunload").defaultPrevented, true);
    p.tick(130000);
    assert.equal(p.calls.length, 1, "delivered from memory");
    assert.equal(p.calls[0].f.att__L9__E1, "absent");
    p.calls[0].reject(fail(502, null));
    await p.settle();
    assert.ok(p.dump()[OLD_DRAFT], "no confirmation — still kept");
    p.tick(130000);
    p.calls[1].resolve(ok());
    await p.settle();
    assert.equal(p.dump()[OLD_DRAFT], undefined, "removed only after the server's safe answer");
    p.tick(1);
    assert.equal(p.summary(), "clean");
});

test("a partly full storage: confirming the one stored mark does not delete the draft that holds the other two", async () => {
    const three = { __at: Date.now() - 3600000 };
    ["E1", "E2", "E3"].forEach((e) => Object.assign(three, { [`orig__L9__${e}`]: "", [`att__L9__${e}`]: "absent", [`score__L9__${e}`]: "" }));
    const a = open({ body: grid(cell("E1")), store: { [OLD_DRAFT]: JSON.stringify(three) }, throwing: (k) => /:L9__E[23]$/.test(k) });
    assert.equal(a.kept().length, 3);
    const b = open({ journal: false, scripts: [VAULT], store: a.dump() }); // vərəq bağlanıb, başqa səhifə açılıb
    b.tick(130000);
    assert.deepEqual([b.calls.length, b.calls[0].f.att__L9__E1, b.calls[0].f.att__L9__E2], [1, "absent", undefined]);
    b.calls[0].resolve(ok());
    await b.settle();
    assert.ok(b.dump()[OLD_DRAFT], "the draft is the only copy of the other two");
    const c = open({ body: grid(cell("E1")), store: b.dump() }); // jurnal yenidən açılır, yer var
    assert.ok(c.kept().includes("L9__E2=absent|") && c.kept().includes("L9__E3=absent|"));
    assert.equal(c.dump()[OLD_DRAFT], undefined);
});

test("a draft with nothing unsent is still removed when the storage is full", () => {
    const same = { [OLD_DRAFT]: JSON.stringify({ orig__L9__E1: "present|", att__L9__E1: "present", score__L9__E1: "", __at: 1 }) };
    const p = open({ body: grid(cell("E1")), store: same, throwing: true });
    assert.equal(p.dump()[OLD_DRAFT], undefined);
    assert.equal(p.summary(), "clean");
});

test("a newer value typed while the storage is full wins over the older stored one", () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "7");
    const b = open({ body: grid(cell("E1")), store: a.dump(), throwing: true });
    b.choose(0, "9");
    assert.deepEqual(b.kept(), ["L1__E1=present|9"]);
    b.choose(0, "");
    assert.deepEqual(b.kept(), []);
});

/* ── 2026-12-24: tapıntıların ikinci dəstəsi ─────────────────────────────── */

test("a mark taken back in the owning tab does not return from another tab's copy", async () => {
    const a = open({ body: grid(cell("E1")) });
    a.choose(0, "qb");
    a.tick(900);
    a.calls[0].reject(new TypeError("net"));
    await a.settle();
    assert.deepEqual(Object.keys(a.dump()).filter((k) => k.startsWith("jdDraft:")), [], "one copy only — the vault");
    const b = open({ body: grid(cell("E1")), store: a.dump() });
    assert.equal(b.selects[0].value, "qb");
    assert.deepEqual(Object.keys(b.dump()).filter((k) => k.startsWith("jdDraft:")), []);
});

test("more cells than one leave can carry: the browser asks and the bytes stay under the limit", () => {
    const uuid = (i) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
    const p = open({ body: grid([...Array(260)].map((_, i) => cell(uuid(i), "", { lesson: uuid(9) })).join("")) });
    p.selects.forEach((_, i) => p.choose(i, "ie"));
    assert.equal(p.fire("beforeunload").defaultPrevented, true);
    p.fire("pagehide");
    const bytes = p.beacons.reduce((n, b) => n + new URLSearchParams(b).toString().length, 0);
    assert.ok(bytes > 30000 && bytes <= 60000, String(bytes));
    assert.equal(p.kept().length, 260);
});

test("a pick made after a cancelled leave goes out with the next one", () => {
    const p = open({ body: grid(cell("E1") + cell("E2")) });
    p.choose(0, "ie");
    p.fire("beforeunload");
    p.tick(2000);
    p.choose(1, "qb");
    p.tick(300);
    p.fire("pagehide");
    assert.equal(p.beacons.length, 2);
    assert.equal(p.beacons[1].att__L1__E2, "absent");
    assert.equal("att__L1__E1" in p.beacons[1], false);
});

test("the phone goes to the background while a save is in flight: the next pick is sent at once", () => {
    const p = open({ body: grid(cell("E1") + cell("E2")) });
    p.choose(0, "ie");
    p.tick(900);
    p.choose(1, "qb");
    Object.defineProperty(p.w.document, "visibilityState", { value: "hidden", configurable: true });
    p.fire("visibilitychange", p.w.document);
    assert.equal(p.beacons.length, 1);
    assert.deepEqual(Object.keys(p.beacons[0]).filter((k) => k.startsWith("att__")), ["att__L1__E2"]);
});

test("a new pick made while a refused «—» is in flight stays and is sent", async () => {
    const p = open({ body: grid(cell("E1", "present|")) });
    p.choose(0, "");
    p.tick(900);
    p.choose(0, "qb");
    p.calls[0].reject(fail(409, { code: "mark_locked", safe: true, uncleared_cells: ["L1__E1"], locked_cells: [{ key: "L1__E1", code: "clear", value: "present|", message: "x" }] }));
    await p.settle();
    assert.equal(p.selects[0].value, "qb");
    p.tick(1000);
    assert.equal(p.calls[1].f.att__L1__E1, "absent");
});

test("a withdrawal that did not arrive is repeated from the next page", async () => {
    const p = open({ body: "" });
    const root = p.w.document.querySelector("[data-jd-vault]");
    root.setAttribute("data-withdraw-url", "/w/");
    p.w.EMSJournalUnsent.withdraw("o1", "mark", ["L1__E1"]);
    p.calls[0].reject(fail(401, {}));
    await p.settle();
    const store = p.dump();
    const key = Object.keys(store).find((k) => k.startsWith("jdW:"));
    const [a, b, c, d, at] = key.split(":");
    const q = open({ body: "", store: { [[a, b, c, d, Number(at) - 200000].join(":")]: store[key] } });
    q.w.document.querySelector("[data-jd-vault]").setAttribute("data-withdraw-url", "/w/");
    q.tick(5000);
    assert.equal(q.calls.length, 1);
    assert.equal(q.calls[0].f.cell, "L1__E1");
    q.calls[0].resolve({ ok: true, closed: 1 });
    await q.settle();
    assert.deepEqual(Object.keys(q.dump()).filter((k) => k.startsWith("jdW:")), []);
});

test("a value typed while the previous one was in flight is not «older» than the page's own write", async () => {
    const p = open({ body: grid(cell("E1", "present|")) });
    p.choose(0, "7");
    p.tick(900);
    p.choose(0, "8");
    p.tick(30000);
    p.calls[0].resolve(ok());
    await p.settle();
    p.tick(900);
    p.calls[1].reject(new TypeError("net"));
    await p.settle();
    p.tick(45000);
    const last = p.calls.at(-1);
    assert.equal(last.f.score__L1__E1, "8");
    assert.ok(!last.f.age__L1__E1 || Number(last.f.age__L1__E1) <= 46, String(last.f.age__L1__E1));
});

test("the vault delivered a mark while the sheet was stopped: the next edit is not a conflict with it", async () => {
    const p = open({ body: grid(cell("E1") + cell("E2")) });
    p.choose(1, "qb");
    p.tick(900);
    p.calls[0].reject(fail(403, { code: "share_scope", safe: true, unwritten_cells: ["L1__E2"] }));
    await p.settle();
    p.choose(0, "7");
    for (let i = 0; i < 4 && !p.calls.some((c, n) => n && c.f.att__L1__E1); i += 1) p.tick(60000);
    const sent = p.calls.find((c, n) => n && c.f.att__L1__E1);
    sent.resolve(ok());
    await p.settle();
    p.choose(0, "8");
    const known = p.td(0).querySelector("input[name^=orig__]").value + ";" + ((p.td(0).querySelector("input[name^=origsent__]") || {}).value || "");
    assert.match(known, /present\|7/);
});

test("a very large sheet goes out in parts", async () => {
    const p = open({ body: grid([...Array(320)].map((_, i) => cell("E" + i)).join("")) });
    p.selects.forEach((_, i) => p.choose(i, "ie"));
    p.tick(900);
    const count = (c) => Object.keys(c.f).filter((k) => k.startsWith("att__")).length;
    assert.equal(count(p.calls[0]), 300);
    p.calls[0].resolve(ok({ written: 300 }));
    await p.settle();
    p.tick(900);
    assert.equal(count(p.calls[1]), 20);
});

test("a self-work draft waits for its own section; a view-as page touches no draft", () => {
    const key = "jdDraft:u1:o1:t:old";
    const store = { [key]: JSON.stringify({ sw__T1__E1: "1", __at: Date.now() }) };
    const p = open({ body: grid(cell("E1")), store });
    assert.ok(key in p.dump());
    const old = open({ body: grid(cell("E1")), store: { [key]: JSON.stringify({ sw__T1__E1: "1", __seen: Date.now() - 8 * 86400000 }) }, now: Math.floor(Date.now() / 1000) }); // 7 gün server saatı ilə
    assert.ok(!(key in old.dump()));
});

test("«Export» waits for the unsent marks and says how many are missing", async () => {
    const link = '<a data-jd-export-guard data-msg-unsaved="missing {n}" href="http://localhost/file.xlsx">x</a>';
    const p = open({ body: grid(cell("E1")), extra: link, scripts: [...ALL, "journal_export_guard.js"] });
    const opened = [];
    p.w.EMSJournalExportGuard.open = (href) => opened.push(href);
    const anchor = p.w.document.querySelector("a");
    const press = () => { const e = new p.w.MouseEvent("click", { bubbles: true, cancelable: true }); anchor.dispatchEvent(e); return e.defaultPrevented; };
    p.choose(0, "qb");
    assert.equal(press(), true);
    p.calls[0].resolve(ok());
    await p.settle();
    p.tick(400);
    assert.deepEqual(opened, ["http://localhost/file.xlsx"]);
    p.choose(0, "ie");
    assert.equal(press(), true);
    p.calls.at(-1).reject(new TypeError("net"));
    await p.settle();
    p.tick(9000);
    assert.equal(opened.length, 1);
    assert.ok(p.toasts.includes("missing 1"), JSON.stringify(p.toasts));
});
