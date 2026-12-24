/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-08: «bir tabda q/b kilid göstərir, digərində 15 dəq ərzində i/e etmişəm … kilidə düşüb bağlanmazdan
   əvvəl yoxlasın nə var və səhifə reload getsin; başqa tabda açıq ola bilər deyə orada da dəyişsin.»
   journal_grid.js + journal_cell_lock_timer.js + journal_tab_sync.js + journal_grid_autosave.js ƏSL DOM-da (jsdom),
   səhifədəki sıra ilə:
   * vaxtı çatan xana yerində kilidlənmir — səhifə təzə məlumatla açılır (yazılmamış xana, pəncərə, oflayn, təkrar
     dövrə halları ayrıca);
   * avtomatik yazı uğurlu olanda digər vərəqlərə xəbər gedir; xəbəri alan vərəq təhlükəsiz anda yenilənir.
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
const TIMER = JS("journal_cell_lock_timer.js");
const SYNC = JS("journal_tab_sync.js");
const AUTOSAVE = ["journal_cell_state.js", "journal_vault_link.js", "journal_leave_beacon.js", "journal_grid_autosave.js"].map(JS).join("\n");

const NOW = Date.UTC(2026, 11, 8, 10, 0) / 1000;
const FUTURE = new Date((NOW + 600) * 1000).toISOString();
const PAST = new Date((NOW - 60) * 1000).toISOString();

function cell(enrollment, att) {
    const value = att === "absent" ? "qb" : att === "present" ? "ie" : "";
    const opt = (v, label) => '<option value="' + v + '"' + (v === value ? " selected" : "") + ">" + label + "</option>";
    return (
        "<td>" +
        '<input type="hidden" name="orig__L1__' + enrollment + '" value="' + (att ? att + "|" : "") + '" data-jd-orig>' +
        '<input type="hidden" name="att__L1__' + enrollment + '" value="' + att + '" data-jd-att data-jd-sem-att>' +
        '<div class="jd2-semselect" data-jd-lock-at="' + FUTURE + '" data-jd-lock-next="time" data-jd-w="' + (NOW - 840) + '">' +
        '<select data-jd-semselect data-lesson="L1">' + opt("", "—") + opt("qb", "q/b") + opt("ie", "i/e") +
        "</select></div></td>"
    );
}

function page({ broadcast = true, offering = "o1" } = {}) {
    const html =
        '<div class="jd-page" data-offering-id="' + offering + '">' +
        '<form method="post" data-jd-draft="grid" data-jd-autosave data-jd-autosave-url="/jurnal/o1/" ' +
        'data-jd-lock-url="/muraciet/" data-jd-now="' + NOW + '" data-jd-tz="Asia/Baku">' +
        '<input type="hidden" name="csrfmiddlewaretoken" value="tok">' +
        '<input type="hidden" name="action" value="save_marks">' +
        "<table><thead><tr><th>ad</th><th>08.12</th></tr></thead><tbody>" +
        "<tr><td>s</td>" + cell("E1", "absent") + "</tr><tr><td>s</td>" + cell("E2", "") + "</tr>" +
        "</tbody></table>" +
        '<span data-jd-autosave-status data-msg-saving="saving" data-msg-saved="saved" data-msg-retrying="retrying"' +
        ' data-msg-offline="offline" data-msg-failed="failed"></span>' +
        '<button type="button" data-jd-autosave-retry hidden>retry</button></form>' +
        '<input id="topic" type="text">' +
        '<div class="jd-modal" id="m1" hidden><div class="jd-modal-card" role="dialog" aria-modal="true">x</div></div></div>';
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    const { window } = dom;
    let clock = 0;
    let seq = 0;
    const timers = new Map();
    window.setTimeout = (fn, ms) => {
        seq += 1;
        timers.set(seq, { fn, at: clock + (ms || 0) });
        return seq;
    };
    window.clearTimeout = (id) => timers.delete(id);
    window.setInterval = () => 0;
    const advance = (ms) => {
        clock += ms;
        for (;;) {
            const due = [...timers.entries()].filter(([, t]) => t.at <= clock).sort((a, b) => a[1].at - b[1].at)[0];
            if (!due) break;
            timers.delete(due[0]);
            due[1].fn();
        }
    };
    const posts = [];
    const channels = [];
    if (broadcast) {
        window.BroadcastChannel = class {
            constructor(name) {
                this.name = name;
                channels.push(this);
            }
            postMessage(msg) {
                posts.push(msg);
            }
        };
    } else {
        window.BroadcastChannel = undefined;
    }
    const calls = [];
    window.EMSCore = {
        fetchJSON: (url, options) => new Promise((resolve, reject) => calls.push({ url, body: options.body, resolve, reject })),
    };
    window.EMSToast = { show: () => {} };
    window.EMSDelegate = {
        on: (type, selector, fn) =>
            window.document.addEventListener(type, (event) => {
                const match = event.target && event.target.closest && event.target.closest(selector);
                if (match) fn(event, match);
            }),
    };
    window.EMSReady = (fn) => fn();
    window.EMSReady.once = (key, fn) => fn();
    window.gettext = (s) => s;
    window.navigator.sendBeacon = () => true;
    window.eval(GRID);
    window.eval(TIMER);
    window.eval(SYNC);
    window.eval(AUTOSAVE);
    const reloads = [];
    window.EMSJournalTabSync.reload = () => reloads.push(clock);
    const doc = window.document;
    const wrappers = [...doc.querySelectorAll(".jd2-semselect")];
    const selects = [...doc.querySelectorAll("[data-jd-semselect]")];
    const expire = (i) => wrappers[i].setAttribute("data-jd-lock-at", PAST);
    const locked = (i) => wrappers[i].hidden === true;
    const choose = (i, value) => {
        selects[i].value = value;
        selects[i].dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const setOnline = (on) => Object.defineProperty(window.navigator, "onLine", { value: on, configurable: true });
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const lockTick = () => window.EMSJournalCellLock.tick();
    return { window, doc, advance, posts, channels, calls, reloads, expire, locked, choose, setOnline, settle, lockTick };
}

test("a cell reaching its lock time is locked at once AND the page reloads with fresh data (sahib 2026-12-18)", () => {
    const p = page();
    p.expire(0);
    p.lockTick();
    assert.equal(p.reloads.length, 1);
    assert.equal(p.locked(0), true, "locked in place right away — the screen never shows a changeable cell");
    assert.ok(p.window.sessionStorage.getItem("jdLockReload:o1"), "loop guard recorded");
});

test("nothing due → no reload", () => {
    const p = page();
    p.lockTick();
    assert.equal(p.reloads.length, 0);
});

test("loop guard: a tab reloaded for a lock in the last 30 s locks in place (no reload loop)", () => {
    const p = page();
    p.window.sessionStorage.setItem("jdLockReload:o1", String(Date.now()));
    p.expire(0);
    p.lockTick();
    assert.equal(p.reloads.length, 0);
    assert.equal(p.locked(0), true);
});

test("offline: the page would not load — lock in place as before", () => {
    const p = page();
    p.setOnline(false);
    p.expire(0);
    p.lockTick();
    assert.equal(p.reloads.length, 0);
    assert.equal(p.locked(0), true);
});

test("an unsaved cell is sent first; the reload waits for the confirmed save", async () => {
    const p = page();
    p.choose(1, "ie");
    p.expire(0);
    p.lockTick();
    assert.equal(p.reloads.length, 0, "never reload over an unsent cell");
    assert.equal(p.locked(0), true, "sahib 2026-12-18: the due (untouched) cell locks at once");
    p.advance(900); // autosave debounce sends the cell
    assert.equal(p.calls.length, 1);
    p.lockTick();
    assert.equal(p.reloads.length, 0, "still waiting for the reply");
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, conflict_cells: [] });
    await p.settle();
    p.lockTick();
    assert.equal(p.reloads.length, 1);
});

test("an open modal or typing in a text field postpones the reload — the cell is already locked in place", () => {
    const p = page();
    p.expire(0);
    p.doc.documentElement.classList.add("ems-modal-open");
    p.lockTick();
    assert.equal(p.reloads.length, 0);
    assert.equal(p.locked(0), true, "sahib 2026-12-18: lock does not wait for the reload");
    p.doc.documentElement.classList.remove("ems-modal-open");
    p.doc.getElementById("topic").focus();
    p.lockTick();
    assert.equal(p.reloads.length, 0);
    p.doc.getElementById("topic").blur();
    p.lockTick();
    assert.equal(p.reloads.length, 1);
});

test("a confirmed autosave tells the other tabs of the same journal", async () => {
    const p = page();
    assert.equal(p.channels.length, 1);
    p.choose(1, "qb");
    p.advance(900);
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, conflict_cells: [] });
    await p.settle();
    assert.equal(p.posts.length, 1);
    assert.equal(p.posts[0].offering, "o1");
});

test("a failed save is NOT announced", async () => {
    const p = page();
    p.choose(1, "qb");
    p.advance(900);
    p.calls[0].reject(new TypeError("Failed to fetch"));
    await p.settle();
    assert.equal(p.posts.length, 0);
});

test("the other tab reloads shortly after the message (lets the save commit first)", () => {
    const p = page();
    p.channels[0].onmessage({ data: { offering: "o1", tab: "other", at: 1 } });
    p.advance(1000);
    assert.equal(p.reloads.length, 0);
    p.advance(600);
    assert.equal(p.reloads.length, 1);
});

test("messages from another journal or from this same tab are ignored", () => {
    const p = page();
    p.channels[0].onmessage({ data: { offering: "o2", tab: "other", at: 1 } });
    p.advance(10000);
    assert.equal(p.reloads.length, 0);
    assert.equal(p.window.EMSJournalTabSync.isStale(), false);
});

test("the receiving tab with an unsent cell waits until it is saved, then refreshes", async () => {
    const p = page();
    p.choose(1, "ie");
    p.channels[0].onmessage({ data: { offering: "o1", tab: "other", at: 1 } });
    p.advance(1600);
    assert.equal(p.reloads.length, 0, "never reload over an unsent cell");
    assert.equal(p.calls.length, 1, "its own debounce sent the cell");
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, conflict_cells: [] });
    await p.settle();
    p.advance(5000);
    assert.equal(p.reloads.length, 1);
});

test("without BroadcastChannel the localStorage «storage» event carries the message", () => {
    const p = page({ broadcast: false });
    p.window.EMSJournalTabSync.announce();
    assert.ok(p.window.localStorage.getItem("jdSync:o1"));
    const ev = new p.window.StorageEvent("storage", {
        key: "jdSync:o1",
        newValue: JSON.stringify({ offering: "o1", tab: "other", at: 2 }),
    });
    p.window.dispatchEvent(ev);
    p.advance(1600);
    assert.equal(p.reloads.length, 1);
});

test("an unsent cell whose debounce was cancelled is flushed by the lock check, not reloaded over", () => {
    const p = page();
    p.choose(1, "ie");
    const auto = p.window.EMSJournalAutosave;
    const form = p.doc.querySelector("form");
    p.window.clearTimeout(auto.state(form).timer);
    auto.state(form).timer = 0;
    p.expire(0);
    p.lockTick();
    assert.equal(p.reloads.length, 0);
    assert.equal(p.calls.length, 1, "pending cells flushed immediately");
});

test("closed modals (cards inside a hidden .jd-modal) do not block; an open one does", () => {
    const p = page();
    p.expire(0);
    p.doc.getElementById("m1").hidden = false;
    p.lockTick();
    assert.equal(p.reloads.length, 0, "open modal → wait");
    p.doc.getElementById("m1").hidden = true;
    p.lockTick();
    assert.equal(p.reloads.length, 1, "hidden modal cards are ignored");
});

test("the open «Mövzular» sidebar toggle (aria-expanded=true) is not an open list — lock-time reload still happens", () => {
    const p = page();
    p.doc.querySelector(".jd-page").insertAdjacentHTML(
        "afterbegin",
        '<button type="button" data-jd-topics-toggle aria-expanded="true">Mövzular</button>'
    );
    p.expire(0);
    p.lockTick();
    assert.equal(p.locked(0), true);
    assert.equal(p.reloads.length, 1, "QA 2026-12-18: this toggle used to block every lock/reload since 12-10");
});

test("a real open dropdown still postpones the reload", () => {
    const p = page();
    p.doc.querySelector(".jd-page").insertAdjacentHTML(
        "afterbegin",
        '<button type="button" class="dropdown-toggle" aria-expanded="true">x</button>'
    );
    p.expire(0);
    p.lockTick();
    assert.equal(p.locked(0), true, "cell locked anyway");
    assert.equal(p.reloads.length, 0);
});
