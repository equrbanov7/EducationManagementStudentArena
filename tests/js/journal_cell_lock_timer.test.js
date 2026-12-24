/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-07: «müəllim dəyişibsə itir — bal, i/e, q/b; bir dəqiqə sonra xana yenidən q/b olmuşdu, olmasın».
   journal_cell_lock_timer.js + journal_grid_autosave.js + journal_grid.js ƏSL DOM-da (jsdom):
   * server yazmadığı xana (`locked_cells`, 200 və 409) bazadakı dəyərə QAYIDIR, `orig__` saxlanmamış dəyərə
     yenilənmir, kilid nişanı + mətn çıxır;
   * vaxtı keçən yazıla bilən xana (`data-jd-lock-at`) taymerlə kilidlənir, saxlanmamış dəyər geri qaytarılır;
   * canlı mətn: «… 07.12.2026 10:14-də yazmısınız, 17 dəqiqə keçib …»;
   * `pageshow` (bfcache) → təzə səhifə.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const JS = (name) => fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/js", name), "utf8");
const GRID = JS("journal_grid_draft_store.js") + "\n" + JS("journal_grid.js");
const AUTOSAVE = ["journal_cell_state.js", "journal_vault_link.js", "journal_leave_beacon.js", "journal_grid_autosave.js"].map(JS).join("\n");
const TIMER = JS("journal_cell_lock_timer.js") + "\n" + JS("journal_cell_freeze.js");

// 07.12.2026 10:14 Bakı (UTC+4) = 06:14 UTC.
const WRITTEN = Date.UTC(2026, 11, 7, 6, 14) / 1000;
const TPL_TIME =
    "Bu xana kilidlənib: q/b yazıldıqdan 15 dəqiqə sonra dəyişdirilmir. Siz bunu {when}-{when_sfx} yazmısınız, " +
    "{elapsed} keçib. Düzəliş üçün RİM-ə müraciət edin.";

function cell(enrollment, att, { lockAt = "", written = "" } = {}) {
    const value = att === "absent" ? "qb" : att === "present" ? "ie" : "";
    const opt = (v, label) => '<option value="' + v + '"' + (v === value ? " selected" : "") + ">" + label + "</option>";
    return (
        "<td>" +
        '<input type="hidden" name="orig__L1__' + enrollment + '" value="' + (att ? att + "|" : "") + '" data-jd-orig>' +
        '<input type="hidden" name="att__L1__' + enrollment + '" value="' + att + '" data-jd-att data-jd-sem-att>' +
        '<div class="jd2-semselect"' +
        (lockAt ? ' data-jd-lock-at="' + lockAt + '" data-jd-lock-next="time"' : "") +
        (written ? ' data-jd-w="' + written + '"' : "") +
        '><select data-jd-semselect data-lesson="L1">' +
        (att ? "" : opt("", "—")) + opt("qb", "q/b") + opt("ie", "i/e") +
        "</select></div></td>"
    );
}

function page({ cells, now = WRITTEN + 17 * 60 } = {}) {
    const html =
        '<div class="jd-page" data-offering-id="o1">' +
        '<form method="post" data-jd-draft="grid" data-jd-autosave data-jd-autosave-url="/jurnal/o1/" ' +
        'data-jd-lock-url="/muraciet/" data-jd-lock-msg-time="sabit" data-jd-lock-tpl-time="' + TPL_TIME + '" ' +
        'data-jd-now="' + now + '" data-jd-tz="Asia/Baku">' +
        '<input type="hidden" name="csrfmiddlewaretoken" value="tok">' +
        '<input type="hidden" name="action" value="save_marks">' +
        '<table><thead><tr><th>ad</th><th data-jd-end="' + (WRITTEN + 3600) + '">07.12</th></tr></thead><tbody>' +
        cells.map((c) => "<tr><td>s</td>" + c + "</tr>").join("") +
        "</tbody></table>" +
        '<span data-jd-autosave-status data-msg-saving="saving" data-msg-saved="saved" data-msg-partial="partial {n}" ' +
        'data-msg-conflict="conflict {n}" data-msg-retrying="retrying" data-msg-failed="failed"></span>' +
        '<button type="button" data-jd-autosave-retry hidden>retry</button></form></div>';
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    const { window } = dom;
    let clock = 0;
    const timers = new Map();
    let seq = 0;
    window.setTimeout = (fn, ms) => {
        seq += 1;
        timers.set(seq, { fn, at: clock + (ms || 0) });
        return seq;
    };
    window.clearTimeout = (id) => timers.delete(id);
    window.setInterval = () => 0;
    const tick = (ms) => {
        clock += ms;
        for (;;) {
            const due = [...timers.entries()].filter(([, t]) => t.at <= clock).sort((a, b) => a[1].at - b[1].at)[0];
            if (!due) break;
            timers.delete(due[0]);
            due[1].fn();
        }
    };
    const calls = [];
    window.EMSCore = {
        fetchJSON: (url, options) => new Promise((resolve, reject) => calls.push({ url, body: options.body, resolve, reject })),
    };
    const toasts = [];
    window.EMSToast = { show: (msg) => toasts.push(msg) };
    // static/js/ems_ajax_init.js kimi: eyni hadisə+seçici üçün yalnız SON işləyici qalır.
    const delegated = {};
    window.EMSDelegate = {
        on: (type, selector, fn) => {
            const key = type + "|" + selector;
            if (delegated[key]) {
                delegated[key].fn = fn;
                return;
            }
            const rec = { fn };
            delegated[key] = rec;
            window.document.addEventListener(type, (event) => {
                const match = event.target && event.target.closest && event.target.closest(selector);
                if (match) rec.fn(event, match);
            });
        },
    };
    window.EMSReady = (fn) => fn();
    window.EMSReady.once = (key, fn) => fn();
    window.gettext = (s) => s;
    window.eval(GRID);
    window.eval(AUTOSAVE);
    window.eval(TIMER);
    const selects = [...window.document.querySelectorAll("[data-jd-semselect]")];
    const choose = (i, value) => {
        selects[i].value = value;
        selects[i].dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const orig = (i) => window.document.querySelectorAll("input[data-jd-orig]")[i].value;
    const statusText = () => window.document.querySelector("[data-jd-autosave-status]").textContent;
    return { window, tick, calls, toasts, selects, choose, settle, orig, statusText };
}

const REFUSED = {
    key: "L1__E1",
    code: "time",
    value: "absent|",
    written_at: "2026-12-07T10:14:00+04:00",
    lock_at: "2026-12-07T10:29:00+04:00",
    message: "Bu xana kilidlənib: q/b … Düzəliş üçün RİM-ə müraciət edin.",
};

test("200 with locked_cells: refused cell returns to the server value, orig untouched, lock shown", async () => {
    const p = page({ cells: [cell("E1", "absent"), cell("E2", "")] });
    p.choose(0, "ie");
    p.choose(1, "qb");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    p.calls[0].resolve({ ok: true, sent: 2, written: 1, rejected: 0, skipped: 1, conflict: 0, locked: 1, locked_cells: [REFUSED] });
    await p.settle();
    assert.equal(p.selects[0].value, "qb", "screen shows what the server kept");
    assert.equal(p.orig(0), "absent|", "orig is NOT replaced by the unsaved value");
    assert.equal(p.orig(1), "absent|", "saved cell refreshes orig");
    const lock = p.window.document.querySelector('[data-jd-lock="time"]');
    assert.ok(lock, "locked marker replaces the select");
    assert.equal(lock.textContent, "q/b");
    assert.equal(p.toasts[0], REFUSED.message);
    assert.equal(p.statusText(), REFUSED.message);
    p.tick(900);
    assert.equal(p.calls.length, 1, "refused cell is not re-sent");
});

test("409 mark_locked with locked_cells reverts the same way", async () => {
    const p = page({ cells: [cell("E1", "absent")] });
    p.choose(0, "ie");
    p.tick(900);
    const err = new Error("409");
    err.status = 409;
    err.payload = { ok: false, code: "mark_locked", message: REFUSED.message, locked_cells: [REFUSED] };
    p.calls[0].reject(err);
    await p.settle();
    assert.equal(p.selects[0].value, "qb");
    assert.equal(p.orig(0), "absent|");
    assert.ok(p.window.document.querySelector('[data-jd-lock="time"]'));
});

test("«—» refusal (code clear) only reverts the value", async () => {
    const p = page({ cells: [cell("E1", "")] });
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].resolve({ ok: true, sent: 1, written: 0, rejected: 0, skipped: 1, conflict: 0, locked: 1,
        locked_cells: [{ key: "L1__E1", code: "clear", value: "present|", message: "silmək olmaz" }] });
    await p.settle();
    assert.equal(p.selects[0].value, "ie");
    assert.equal(p.window.document.querySelector("[data-jd-lock]"), null);
});

test("timer locks an expired writable cell and drops an unsaved value", () => {
    const p = page({ cells: [cell("E1", "absent", { written: WRITTEN })], now: WRITTEN + 20 * 60 });
    p.selects[0].value = "ie"; // saxlanmamış, avtomatik yazı dayanıb, brauzer nüsxəsi də yoxdur
    p.window.EMSJournalAutosave.state(p.window.document.querySelector("form")).stopped = true;
    const wrapper = p.window.document.querySelector(".jd2-semselect");
    wrapper.setAttribute("data-jd-lock-at", "2026-12-07T10:29:00+04:00"); // son an indicə keçib
    wrapper.setAttribute("data-jd-lock-next", "time");
    p.window.EMSJournalCellLock.tick();
    assert.equal(wrapper.hidden, true);
    assert.equal(p.selects[0].value, "qb");
    const lock = p.window.document.querySelector('[data-jd-lock="time"]');
    assert.equal(lock.getAttribute("data-jd-w"), String(WRITTEN));
});

test("timer leaves a cell alone before its deadline", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: "2026-12-07T10:29:00+04:00", written: WRITTEN })], now: WRITTEN + 60 });
    p.window.EMSJournalCellLock.tick();
    assert.equal(p.window.document.querySelector(".jd2-semselect").hidden, false);
});

test("live text: written time with Azerbaijani suffix and elapsed minutes", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: "2026-12-07T10:29:00+04:00", written: WRITTEN })] });
    p.window.EMSJournalCellLock.tick();
    const lock = p.window.document.querySelector('[data-jd-lock="time"]');
    assert.equal(
        p.window.EMSJournalCellLock.text(lock),
        "Bu xana kilidlənib: q/b yazıldıqdan 15 dəqiqə sonra dəyişdirilmir. Siz bunu 07.12.2026 10:14-də yazmısınız, " +
            "17 dəqiqə keçib. Düzəliş üçün RİM-ə müraciət edin."
    );
    assert.equal(p.window.EMSJournalCellLock.elapsed(26 * 3600 * 1000), "26 saat");
    assert.equal(p.window.EMSJournalCellLock.elapsed(50 * 3600 * 1000), "2 gün");
});

test("bfcache pageshow reloads the journal", () => {
    const p = page({ cells: [cell("E1", "")] });
    let reloaded = 0;
    p.window.EMSJournalAutosave.reload = () => {
        reloaded += 1;
    };
    const event = new p.window.Event("pageshow");
    Object.defineProperty(event, "persisted", { value: true });
    p.window.dispatchEvent(event);
    assert.equal(reloaded, 1);
});

test("backdated lesson: live text uses the time the lesson was added (sahib 2026-12-08)", () => {
    const p = page({ cells: [cell("E1", "present")], now: WRITTEN + 130 * 60 });
    const f = p.window.document.querySelector("form");
    f.setAttribute(
        "data-jd-lock-tpl-backdated",
        "Bu xana kilidlənib: keçmiş tarixə əlavə olunmuş dərsdə i/e və «—» 2 saat sonra kilidlənir. Siz bu dərsi " +
            "{when}-{when_sfx} əlavə etmisiniz, {elapsed} keçib. Düzəliş üçün RİM-ə müraciət edin."
    );
    p.window.document.querySelectorAll("th")[1].setAttribute("data-jd-open", String(WRITTEN));
    const wrapper = p.window.document.querySelector(".jd2-semselect");
    p.window.EMSJournalCellLock.lock(wrapper, "backdated");
    const lock = p.window.document.querySelector('[data-jd-lock="backdated"]');
    assert.ok(lock);
    assert.equal(
        p.window.EMSJournalCellLock.text(lock),
        "Bu xana kilidlənib: keçmiş tarixə əlavə olunmuş dərsdə i/e və «—» 2 saat sonra kilidlənir. Siz bu dərsi " +
            "07.12.2026 10:14-də əlavə etmisiniz, 2 saat keçib. Düzəliş üçün RİM-ə müraciət edin."
    );
});

/* ── Sahib 2026-12-18: «15 dəq. olar-olmaz bloklansın — UI-da da dəyişə bilməsin» ─────────────────────────────── */

const ISO = (epochSec) => new Date(epochSec * 1000).toISOString();

test("autosave reply carries the NEW lock time: an empty cell turned q/b locks 15 min later, not after the old 24 h", async () => {
    const now = WRITTEN;
    const p = page({ cells: [cell("E1", "", { lockAt: ISO(now + 24 * 3600) })], now });
    p.window.document.querySelector(".jd2-semselect").setAttribute("data-jd-lock-next", "empty");
    p.choose(0, "qb");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    p.calls[0].resolve({
        ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, locked: 0, locked_cells: [],
        cell_locks: { L1__E1: { lock_at: ISO(now + 15 * 60), lock_next: "time", written_ts: now } },
    });
    await p.settle();
    const wrapper = p.window.document.querySelector(".jd2-semselect");
    assert.equal(wrapper.getAttribute("data-jd-lock-at"), ISO(now + 15 * 60));
    assert.equal(wrapper.getAttribute("data-jd-lock-next"), "time");
    assert.equal(wrapper.getAttribute("data-jd-w"), String(now));
    // Server saatı 15 dəq. irəli: xana bağlanır.
    p.window.document.querySelector("form").setAttribute("data-jd-now", String(now + 15 * 60));
    p.window.document.querySelector("form")._jdClockOffset = undefined;
    p.window.EMSJournalCellLock.tick();
    assert.equal(wrapper.hidden, true, "locked on time");
    const lock = p.window.document.querySelector('[data-jd-lock="time"]');
    assert.equal(lock.textContent, "q/b");
});

test("a reply without a deadline for the cell (rule off) removes the stale one", async () => {
    const p = page({ cells: [cell("E1", "", { lockAt: ISO(WRITTEN + 60) })], now: WRITTEN });
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, locked_cells: [],
        cell_locks: { L1__E1: { lock_at: "", lock_next: "" } } });
    await p.settle();
    assert.equal(p.window.document.querySelector(".jd2-semselect").hasAttribute("data-jd-lock-at"), false);
});

test("RİM data recovery (lock override) ignores cell_locks — RİM keeps editing", async () => {
    const p = page({ cells: [cell("E1", "absent")], now: WRITTEN });
    p.window.document.querySelector("form").setAttribute("data-jd-full-edit", "");
    p.window.document.querySelector("form").setAttribute("data-jd-full-edit-override", "");
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, locked_cells: [],
        cell_locks: { L1__E1: { lock_at: ISO(WRITTEN - 60), lock_next: "time" } } });
    await p.settle();
    assert.equal(p.window.document.querySelector(".jd2-semselect").hasAttribute("data-jd-lock-at"), false);
});

test("the cell closes a few seconds BEFORE the server deadline (no request can land after it)", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 15 * 60), written: WRITTEN })],
        now: WRITTEN + 15 * 60 - 2 });
    p.window.EMSJournalCellLock.tick();
    assert.equal(p.window.document.querySelector(".jd2-semselect").hidden, true);
});

test("touching a cell whose time is up locks it before the list opens", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 3600), written: WRITTEN })],
        now: WRITTEN + 16 * 60 });
    const wrapper = p.window.document.querySelector(".jd2-semselect");
    assert.equal(wrapper.hidden, false);
    wrapper.setAttribute("data-jd-lock-at", ISO(WRITTEN + 15 * 60)); // son an indicə keçib, taymer hələ işləməyib
    const event = new p.window.MouseEvent("mousedown", { bubbles: true, cancelable: true });
    p.selects[0].dispatchEvent(event);
    assert.equal(wrapper.hidden, true);
    assert.equal(event.defaultPrevented, true);
    assert.equal(p.selects[0].disabled, true);
});

test("touching a cell still in time does nothing", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 15 * 60), written: WRITTEN })],
        now: WRITTEN + 60 });
    const event = new p.window.MouseEvent("mousedown", { bubbles: true, cancelable: true });
    p.selects[0].dispatchEvent(event);
    assert.equal(p.window.document.querySelector(".jd2-semselect").hidden, false);
    assert.equal(event.defaultPrevented, false);
});

test("a change less than a minute before the deadline is sent at once (no 800 ms debounce)", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 15 * 60), written: WRITTEN })],
        now: WRITTEN + 15 * 60 - 30 });
    p.choose(0, "ie");
    assert.equal(p.calls.length, 1, "sent synchronously");
});

test("a change far from the deadline keeps the normal debounce", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 15 * 60), written: WRITTEN })],
        now: WRITTEN + 60 });
    p.choose(0, "ie");
    assert.equal(p.calls.length, 0);
    p.tick(900);
    assert.equal(p.calls.length, 1);
});

test("teacher data recovery (no override) still applies cell_locks — q/b freezes after 15 min there too", async () => {
    const p = page({ cells: [cell("E1", "")], now: WRITTEN });
    p.window.document.querySelector("form").setAttribute("data-jd-full-edit", "");
    p.choose(0, "qb");
    p.tick(900);
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, locked_cells: [],
        cell_locks: { L1__E1: { lock_at: ISO(WRITTEN + 15 * 60), lock_next: "time", written_ts: WRITTEN } } });
    await p.settle();
    assert.equal(p.window.document.querySelector(".jd2-semselect").getAttribute("data-jd-lock-at"), ISO(WRITTEN + 15 * 60));
});

test("a retried save (same value, reply lost) still updates the deadline", async () => {
    const p = page({ cells: [cell("E1", "", { lockAt: ISO(WRITTEN + 24 * 3600) })], now: WRITTEN });
    p.choose(0, "qb");
    p.tick(900);
    const err = new Error("net");
    err.status = 0;
    p.calls[0].reject(err);
    await p.settle();
    p.tick(2500);
    assert.equal(p.calls.length, 2, "retried");
    p.calls[1].resolve({ ok: true, sent: 1, written: 0, rejected: 0, skipped: 0, conflict: 0, unchanged: 1, locked_cells: [],
        cell_locks: { L1__E1: { lock_at: ISO(WRITTEN + 15 * 60), lock_next: "time", written_ts: WRITTEN } } });
    await p.settle();
    assert.equal(p.window.document.querySelector(".jd2-semselect").getAttribute("data-jd-lock-at"), ISO(WRITTEN + 15 * 60));
});

test("a server-rejected cell (no lock, e.g. invalid value) goes back to the stored value", async () => {
    const p = page({ cells: [cell("E1", "absent")], now: WRITTEN });
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].resolve({ ok: true, sent: 1, written: 0, rejected: 1, skipped: 0, conflict: 0, locked: 0,
        locked_cells: [{ key: "L1__E1", code: "rejected", value: "absent|", message: "" }] });
    await p.settle();
    assert.equal(p.selects[0].value, "qb");
    assert.equal(p.orig(0), "absent|");
    assert.equal(p.window.document.querySelector("[data-jd-lock]"), null, "not a lock — only reverted");
});

test("a due cell locks even while another cell's save is in flight", async () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 3600), written: WRITTEN }), cell("E2", "")], now: WRITTEN + 16 * 60 });
    p.choose(1, "qb");
    p.tick(900);
    assert.equal(p.calls.length, 1, "E2 in flight");
    const first = p.window.document.querySelectorAll(".jd2-semselect")[0];
    first.setAttribute("data-jd-lock-at", ISO(WRITTEN + 15 * 60));
    p.window.EMSJournalCellLock.tick();
    assert.equal(first.hidden, true, "untouched due cell locked without waiting for the reply");
    assert.equal(p.window.document.querySelectorAll(".jd2-semselect")[1].hidden, false, "in-flight cell waits");
});

test("server_now_ms in a reply moves the clock forward (never backward)", async () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 15 * 60), written: WRITTEN }), cell("E2", "")], now: WRITTEN + 60 });
    p.choose(1, "qb");
    p.tick(900);
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, locked_cells: [],
        server_now_ms: (WRITTEN + 15 * 60) * 1000 });
    await p.settle();
    p.window.EMSJournalCellLock.tick();
    assert.equal(p.window.document.querySelectorAll(".jd2-semselect")[0].hidden, true, "server says the time is up");
});

test("Midterm cell (select[data-jd-kscore]) refused by time goes back to its stored SCORE and locks", () => {
    const p = page({ cells: [cell("E1", "absent")], now: WRITTEN });
    const tbody = p.window.document.querySelector("tbody");
    tbody.insertAdjacentHTML(
        "beforeend",
        '<tr><td>s</td><td><input type="hidden" name="korig__C1__E2" value="6" data-jd-orig>' +
            '<div class="jd2-semselect jd2-kselect"><select data-jd-kscore name="kscore__C1__E2">' +
            '<option value="">—</option><option value="6">6</option><option value="9">9</option></select></div></td></tr>'
    );
    const select = p.window.document.querySelector("select[data-jd-kscore]");
    select.value = "9";
    p.window.EMSJournalCellLock.refuse(select, { key: "C1__E2", code: "time", value: "6", written_at: "" });
    assert.equal(select.value, "6", "not '' — a Midterm value is a plain score");
    const span = select.closest("td").querySelector("[data-jd-lock]");
    assert.ok(span);
    assert.equal(span.textContent, "6");
});

test("RİM lock-override data recovery: due cells are never locked by the timer or a click", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 3 * 3600), written: WRITTEN })], now: WRITTEN + 2 * 3600 });
    const form = p.window.document.querySelector("form");
    form.setAttribute("data-jd-full-edit", "");
    form.setAttribute("data-jd-full-edit-override", "");
    const wrapper = p.window.document.querySelector(".jd2-semselect");
    wrapper.setAttribute("data-jd-lock-at", ISO(WRITTEN + 3600)); // vaxtı keçib
    p.window.EMSJournalCellLock.tick();
    assert.equal(wrapper.hidden, false);
    p.selects[0].dispatchEvent(new p.window.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    assert.equal(wrapper.hidden, false);
});

test("a due cell whose save is in flight closes with the CHOSEN value — the reply decides (sahib 2026-12-24)", async () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 3600), written: WRITTEN })], now: WRITTEN + 3600 - 30 });
    p.choose(0, "ie"); // < 60 s left → sent at once
    assert.equal(p.calls.length, 1);
    p.window.document.querySelector(".jd2-semselect").setAttribute("data-jd-lock-at", ISO(WRITTEN));
    p.window.EMSJournalCellLock.tick();
    assert.equal(p.window.document.querySelector(".jd2-semselect").hidden, true, "closed at once");
    assert.equal(p.window.document.querySelector("[data-jd-lock]").textContent, "i/e");
    assert.equal(p.selects[0].value, "ie");
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, locked_cells: [],
        cell_locks: { L1__E1: { lock_at: ISO(WRITTEN + 3600 + 86400), lock_next: "presence", written_ts: WRITTEN + 3600 } } });
    await p.settle();
    p.window.EMSJournalCellLock.tick();
    assert.equal(p.window.document.querySelector(".jd2-semselect").hidden, false, "server kept i/e with a new 24 h deadline");
});

test("409 mark_locked reply still carries the resent cell's new deadline", async () => {
    const p = page({ cells: [cell("E1", "", { lockAt: ISO(WRITTEN + 24 * 3600) }), cell("E2", "absent")], now: WRITTEN });
    p.choose(0, "qb");
    p.choose(1, "ie");
    p.tick(900);
    const err = new Error("409");
    err.status = 409;
    err.payload = { ok: false, code: "mark_locked", message: "kilid",
        locked_cells: [{ key: "L1__E2", code: "time", value: "absent|", written_at: "", message: "kilid" }],
        cell_locks: { L1__E1: { lock_at: ISO(WRITTEN + 15 * 60), lock_next: "time", written_ts: WRITTEN } } };
    p.calls[0].reject(err);
    await p.settle();
    assert.equal(p.window.document.querySelector(".jd2-semselect").getAttribute("data-jd-lock-at"), ISO(WRITTEN + 15 * 60));
});

// Sahib 2026-12-18: «müəllim səbəbini görsün — kiçik modal açılsın, 15 dəq. keçib».
test("touching a cell whose time is up opens the explanation dialog at once (reason + elapsed time)", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 3600), written: WRITTEN })],
        now: WRITTEN + 16 * 60 });
    const shown = [];
    p.window.EMSJournalMarkLock = { explain: (span) => shown.push(p.window.EMSJournalCellLock.text(span)) };
    const wrapper = p.window.document.querySelector(".jd2-semselect");
    wrapper.setAttribute("data-jd-lock-at", ISO(WRITTEN + 15 * 60));
    p.selects[0].dispatchEvent(new p.window.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    assert.equal(wrapper.hidden, true);
    assert.equal(shown.length, 1);
    assert.match(shown[0], /yazmısınız, 16 dəqiqə keçib/);
});

test("without the dialog script the reason still shows as a toast", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 3600), written: WRITTEN })],
        now: WRITTEN + 16 * 60 });
    const wrapper = p.window.document.querySelector(".jd2-semselect");
    wrapper.setAttribute("data-jd-lock-at", ISO(WRITTEN + 15 * 60));
    p.selects[0].dispatchEvent(new p.window.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    assert.equal(p.toasts.length, 1);
    assert.match(p.toasts[0], /15 dəqiqə sonra dəyişdirilmir/);
});

test("the timer tells the reason when it locks the cell the teacher just touched — and stays quiet otherwise", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 3600), written: WRITTEN }),
        cell("E2", "absent", { lockAt: ISO(WRITTEN + 3600), written: WRITTEN })], now: WRITTEN + 16 * 60 });
    const wrappers = p.window.document.querySelectorAll(".jd2-semselect");
    p.selects[0].dispatchEvent(new p.window.Event("focusin", { bubbles: true })); // still in time → just remembered
    assert.equal(wrappers[0].hidden, false);
    wrappers.forEach((w) => w.setAttribute("data-jd-lock-at", ISO(WRITTEN + 15 * 60)));
    p.window.EMSJournalCellLock.tick();
    assert.equal(wrappers[0].hidden, true);
    assert.equal(wrappers[1].hidden, true);
    assert.equal(p.toasts.length, 1, "one toast, for the touched cell only");
    assert.match(p.toasts[0], /keçib/);
});

test("Midterm form (no application link): a click on a locked cell explains with a toast", () => {
    const html = '<form data-jd-lock-timer data-jd-lock-msg-time="Midterm balı yazıldıqdan 15 dəqiqə sonra dəyişdirilmir.">' +
        '<table><tbody><tr><td><span data-jd-lock="time">6</span></td></tr></tbody></table></form>';
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", { runScripts: "outside-only" });
    const { window } = dom;
    const toasts = [];
    window.EMSToast = { show: (msg) => toasts.push(msg) };
    window.EMSConfirm = { open: () => { throw new Error("no dialog without a link"); } };
    window.EMSDelegate = { on: (type, selector, fn) => window.document.addEventListener(type, (event) => {
        const match = event.target.closest(selector);
        if (match) fn(event, match);
    }) };
    window.EMSReady = (fn) => fn();
    window.eval(JS("journal_mark_lock.js"));
    window.document.querySelector("[data-jd-lock]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.deepEqual(toasts, ["Midterm balı yazıldıqdan 15 dəqiqə sonra dəyişdirilmir."]);
});

test("timer lock followed by a reload: the reason is kept and the dialog opens on the reloaded page", () => {
    const cellHtml = cell("E1", "absent", { lockAt: ISO(WRITTEN + 3600), written: WRITTEN });
    const p = page({ cells: [cellHtml], now: WRITTEN + 16 * 60 });
    const doc = p.window.document;
    doc.querySelector("tbody tr").setAttribute("data-jd-enrollment", "E1");
    doc.querySelectorAll("th")[1].id = "jd-lesson-L1";
    p.window.EMSJournalTabSync = { beforeLock: () => true }; // reload gəlir
    const wrapper = doc.querySelector(".jd2-semselect");
    p.selects[0].dispatchEvent(new p.window.Event("focusin", { bubbles: true }));
    wrapper.setAttribute("data-jd-lock-at", ISO(WRITTEN + 15 * 60));
    p.window.EMSJournalCellLock.tick();
    const saved = JSON.parse(p.window.sessionStorage.getItem("jdLockNotice"));
    assert.equal(saved.enr, "E1");
    assert.equal(saved.lesson, "jd-lesson-L1");
    assert.match(saved.msg, /keçib/);
    // «yenidən açılmış» səhifə: xana artıq kilidlidir; replay izah dialoqunu açır və qeydi silir
    const shown = [];
    p.window.EMSJournalMarkLock = { explain: (span) => shown.push(span.getAttribute("data-jd-lock")) };
    p.window.EMSJournalCellLock.replay();
    assert.deepEqual(shown, ["time"]);
    assert.equal(p.window.sessionStorage.getItem("jdLockNotice"), null);
});

test("no reload (offline): the reason is shown at once and nothing is kept for later", () => {
    const p = page({ cells: [cell("E1", "absent", { lockAt: ISO(WRITTEN + 3600), written: WRITTEN })], now: WRITTEN + 16 * 60 });
    p.window.EMSJournalTabSync = { beforeLock: () => false };
    const wrapper = p.window.document.querySelector(".jd2-semselect");
    p.selects[0].dispatchEvent(new p.window.Event("focusin", { bubbles: true }));
    wrapper.setAttribute("data-jd-lock-at", ISO(WRITTEN + 15 * 60));
    p.window.EMSJournalCellLock.tick();
    assert.equal(p.toasts.length, 1);
    assert.equal(p.window.sessionStorage.getItem("jdLockNotice"), null);
});

test("a cell closed a few seconds early still says «15 dəqiqə keçib», an i/e «24 saat keçib»", () => {
    const p = page({ cells: [cell("E1", "absent")], now: WRITTEN });
    const api = p.window.EMSJournalCellLock;
    assert.equal(api.elapsed(15 * 60000 - 3000), "15 dəqiqə");
    assert.equal(api.elapsed(24 * 3600000 - 3000), "24 saat");
    assert.equal(api.elapsed(16 * 60000 + 10000), "16 dəqiqə");
});
