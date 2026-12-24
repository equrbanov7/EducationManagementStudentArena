/* ═══════════════════════════════════════════════════════════════════════════
   QA 2026-12-19 (I/B3): «başqa cihazda dəyişib» toqquşmasından sonra xana rədd olunmuş dəyəri göstərməyə davam edirdi.
   İndi server toqquşan xananın BAZADAKI dəyərini qaytarır (`conflict_values`), journal_grid_autosave.js xananı ona
   qaytarır (EMSJournalCellLock.revert), `orig__` da bazadakıdır, narıncı işarə qalır; qaralama (per-tab açar)
   rədd olunmuş dəyəri yenidən açılışda TƏTBİQ ETMİR. Sorğu uçuşdaykən xana yenidən dəyişibsə ona toxunulmur.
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
const TIMER = JS("journal_cell_lock_timer.js");

// Per-tab qaralama açarı: `jdDraft:<user>:<offering>:t:<tab>`.
function draftItem(win, base = "jdDraft:u1:o1") {
    for (let i = 0; i < win.localStorage.length; i += 1) {
        const key = win.localStorage.key(i);
        if (key === base || key.startsWith(base + ":t:")) return win.localStorage.getItem(key);
    }
    return null;
}

function cell(enrollment, att, score) {
    const value = att === "absent" ? "qb" : score ? score : att === "present" ? "ie" : "";
    const opt = (v, label) => '<option value="' + v + '"' + (v === value ? " selected" : "") + ">" + label + "</option>";
    return (
        "<td>" +
        '<input type="hidden" name="orig__L1__' + enrollment + '" value="' + (att ? att + "|" + (score || "") : "") + '" data-jd-orig>' +
        '<input type="hidden" name="att__L1__' + enrollment + '" value="' + att + '" data-jd-att data-jd-sem-att>' +
        '<input type="hidden" name="score__L1__' + enrollment + '" value="' + (score || "") + '" data-jd-sem-score>' +
        '<div class="jd2-semselect"><select data-jd-semselect data-lesson="L1">' +
        opt("", "—") + opt("qb", "q/b") + opt("ie", "i/e") + opt("7", "7") + opt("9", "9") +
        "</select></div></td>"
    );
}

function page(storage, cells) {
    const html =
        '<div class="jd-page" data-offering-id="o1" data-user-id="u1">' +
        '<form method="post" data-jd-draft="grid" data-jd-autosave data-jd-autosave-url="/jurnal/o1/">' +
        '<input type="hidden" name="csrfmiddlewaretoken" value="tok">' +
        '<input type="hidden" name="action" value="save_marks">' +
        "<table><tbody><tr>" + (cells || [cell("E1", "", ""), cell("E2", "present", "")]).join("") + "</tr></tbody></table>" +
        '<span data-jd-autosave-status data-msg-saving="saving" data-msg-saved="saved" data-msg-partial="partial {n}" ' +
        'data-msg-conflict="conflict {n}" data-msg-retrying="retrying" data-msg-failed="failed"></span>' +
        '<button type="button" data-jd-autosave-retry hidden>retry</button></form></div>';
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    const { window } = dom;
    if (storage) Object.entries(storage).forEach(([k, v]) => window.localStorage.setItem(k, v));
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
    window.EMSToast = { show: () => {} };
    window.EMSDelegate = {
        on: (type, selector, fn) => {
            window.document.addEventListener(type, (event) => {
                const match = event.target && event.target.closest && event.target.closest(selector);
                if (match) fn(event, match);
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
    const field = (name) => window.document.querySelector("[name='" + name + "']");
    const statusText = () => window.document.querySelector("[data-jd-autosave-status]").textContent;
    return { window, tick, calls, selects, choose, settle, field, statusText };
}

const CONFLICT = (key, value) => ({
    ok: true, sent: 1, written: 0, rejected: 0, skipped: 0, conflict: 1, conflict_cells: [key],
    conflict_values: { [key]: value },
});

test("conflict cell reverts to the DB value, orig follows, orange flag + status stay, no resend loop", async () => {
    const p = page();
    p.choose(0, "qb"); // bu vərəq «—» görürdü; başqa cihaz artıq 7 yazıb
    p.tick(900);
    assert.equal(p.calls.length, 1);
    p.calls[0].resolve(CONFLICT("L1__E1", "present|7"));
    await p.settle();
    assert.equal(p.selects[0].value, "7", "cell shows the DB value, not the refused q/b");
    assert.equal(p.field("orig__L1__E1").value, "present|7", "orig = DB value — the next edit is not a conflict");
    assert.equal(p.field("att__L1__E1").value, "present");
    assert.ok(p.field("orig__L1__E1").closest("td").classList.contains("jd-cell--conflict"), "orange flag kept");
    assert.equal(p.statusText(), "conflict 1");
    p.tick(60000);
    assert.equal(p.calls.length, 1, "the reverted cell is clean — nothing re-sent");
});

test("a new edit after the revert is sent with the DB value as expected", async () => {
    const p = page();
    p.choose(0, "qb");
    p.tick(900);
    p.calls[0].resolve(CONFLICT("L1__E1", "absent|"));
    await p.settle();
    assert.equal(p.selects[0].value, "qb");
    p.choose(0, "ie");
    p.tick(900);
    assert.equal(p.calls.length, 2);
    const body = Object.fromEntries([...p.calls[1].body.entries()]);
    assert.equal(body.att__L1__E1, "present");
    assert.equal(body.orig__L1__E1, "absent|");
});

test("cleared-in-DB conflict value («») reverts the cell to empty", async () => {
    const p = page();
    p.choose(1, "qb"); // E2: i/e → q/b; başqa cihaz xananı silib
    p.tick(900);
    p.calls[0].resolve(CONFLICT("L1__E2", ""));
    await p.settle();
    assert.equal(p.selects[1].value, "");
    assert.equal(p.field("orig__L1__E2").value, "");
});

test("cell edited again while the request was in flight is NOT overwritten (flag only)", async () => {
    const p = page();
    p.choose(0, "qb");
    p.tick(900);
    p.choose(0, "9"); // istifadəçi cavabdan əvvəl yenidən dəyişdi
    p.calls[0].resolve(CONFLICT("L1__E1", "present|7"));
    await p.settle();
    assert.equal(p.selects[0].value, "9");
    assert.equal(p.field("orig__L1__E1").value, "", "orig untouched — the newer value is flagged, not silently based on DB");
    assert.ok(p.field("orig__L1__E1").closest("td").classList.contains("jd-cell--conflict"));
});

test("without conflict_values (kollokvium / old server) behaviour is unchanged", async () => {
    const p = page();
    p.choose(0, "qb");
    p.tick(900);
    p.calls[0].resolve({ ok: true, sent: 1, written: 0, conflict: 1, conflict_cells: ["L1__E1"] });
    await p.settle();
    assert.equal(p.selects[0].value, "qb");
    assert.equal(p.field("orig__L1__E1").value, "");
    assert.ok(p.field("orig__L1__E1").closest("td").classList.contains("jd-cell--conflict"));
});

test("the draft holds the DB value after the revert — reload does not re-apply the refused value", async () => {
    const p = page();
    p.choose(0, "qb");
    p.tick(900);
    p.calls[0].resolve(CONFLICT("L1__E1", "present|7"));
    await p.settle();
    const raw = draftItem(p.window);
    if (raw) assert.notEqual(JSON.parse(raw).att__L1__E1, "absent", "refused q/b is not in the draft");
    // Qaralama qəsdən köhnə vəziyyətdə qalıbsa da (məs. tab çökdü): rədd olunmuş q/b, köhnə orig «» ilə.
    const stale = { att__L1__E1: "absent", score__L1__E1: "", orig__L1__E1: "", __at: 1 };
    const storage = { "jdDraft:u1:o1:t:crashed": JSON.stringify(stale) };
    for (let i = 0; i < p.window.localStorage.length; i += 1) {
        const key = p.window.localStorage.key(i);
        storage[key] = p.window.localStorage.getItem(key);
    }
    // Yenidən açılış: server səhifəsi 7 göstərir (orig «present|7»).
    const q = page(storage, [cell("E1", "present", "7"), cell("E2", "present", "")]);
    assert.equal(q.selects[0].value, "7", "stale draft (orig differs) is not applied over the DB value");
    assert.equal(q.field("att__L1__E1").value, "present");
});
