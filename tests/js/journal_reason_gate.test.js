/* Köhnə dərs: səbəb qeyddən ƏVVƏL soruşulur, səbəbsiz qeyd qəbul olunmur (sahib 2026-12-24) — journal_reason_gate.js. */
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
const FULL_EDIT = JS("journal_full_edit.js") + "\n" + JS("journal_reason_gate.js");

function cell(lesson, enrollment, att, orig = false) {
    const chosen = att === "absent" ? "qb" : att === "present" ? "ie" : "";
    const opt = (value, label) => '<option value="' + value + '"' + (chosen === value ? " selected" : "") + ">" + label + "</option>";
    return (
        "<td>" +
        (orig ? '<input type="hidden" name="orig__' + lesson + "__" + enrollment + '" value="' + (att ? att + "|" : "") + '" data-jd-orig>' : "") +
        '<input type="hidden" name="att__' + lesson + "__" + enrollment + '" value="' + att + '" data-jd-att data-jd-sem-att>' +
        '<div class="jd2-semselect"><select data-jd-semselect data-lesson="' + lesson + '">' +
        opt("", "—") + opt("qb", "q/b") + opt("ie", "i/e") +
        "</select></div></td>"
    );
}

function page({ fullEdit = true, orig = false } = {}) {
    const html =
        '<div class="jd-page" data-offering-id="o1">' +
        '<form method="post" data-jd-draft="grid"' + (fullEdit ? " data-jd-full-edit" : "") +
        ' data-jd-autosave data-jd-autosave-url="/jurnal/o1/">' +
        '<input type="hidden" name="csrfmiddlewaretoken" value="tok">' +
        '<input type="hidden" name="action" value="save_marks">' +
        (fullEdit ? '<input type="hidden" name="full_edit_reason" value="" data-jd-autosave-extra data-jd-fe-reason>' : "") +
        "<table><thead><tr><th id=\"jd-lesson-L1\" data-jd-entry-reason data-jd-hint-col=\"16.09.2026\"></th><th id=\"jd-lesson-L2\" data-jd-hint-col=\"24.12.2026\"></th></tr></thead><tbody><tr>" + cell("L1", "E1", "absent", orig) + cell("L1", "E2", "", orig) + cell("L2", "E1", "", orig) + "</tr></tbody></table>" +
        '<div class="jd2-savebar"><span data-jd-autosave-status data-msg-saving="saving" data-msg-saved="saved" ' +
        'data-msg-partial="partial {n}" data-msg-retrying="retrying" data-msg-failed="failed"></span>' +
        '<button type="button" data-jd-autosave-retry hidden>retry</button></div>' +
        "</form>" +
        '<div class="jd-modal" data-jd-fe-dialog hidden data-msg-refused="yazılmadı {n}"><div data-jd-fe-backdrop></div><button type="button" data-jd-fe-hide>x</button><p data-jd-fe-note="strict" hidden></p><p data-jd-fe-note="wait"></p><p data-jd-fe-dialog-lessons data-label="Dərslər:" hidden></p><textarea data-jd-fe-dialog-input data-min="3"></textarea>' +
        '<small data-jd-fe-dialog-error hidden>min</small>' +
        '<button type="button" data-jd-fe-cancel>no</button><button type="button" data-jd-fe-confirm>ok</button></div>' +
        "</div>";
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    const { window } = dom;
    let now = 0;
    let seq = 0;
    const timers = new Map();
    window.setTimeout = (fn, ms) => {
        seq += 1;
        timers.set(seq, { fn, at: now + (ms || 0) });
        return seq;
    };
    window.clearTimeout = (id) => timers.delete(id);
    const tick = (ms) => {
        now += ms;
        for (;;) {
            const due = [...timers.entries()].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at)[0];
            if (!due) break;
            timers.delete(due[0]);
            due[1].fn();
        }
    };
    const calls = [];
    window.EMSCore = {
        fetchJSON: (url, options) =>
            new Promise((resolve, reject) => {
                calls.push({ url, body: options.body, resolve, reject });
            }),
    };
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
    window.interpolate = (s) => s;
    window.eval(GRID);
    window.eval(AUTOSAVE);
    window.eval(FULL_EDIT);
    const doc = window.document;
    const selects = [...doc.querySelectorAll("[data-jd-semselect]")];
    const choose = (i, value) => {
        selects[i].value = value;
        selects[i].dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const fields = (call) => Object.fromEntries([...call.body.entries()]);
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const drafts = () => Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i)).filter((k) => k.startsWith("jdDraft:"));
    return { window, doc, tick, calls, choose, fields, settle, selects, drafts };
}


const open = (p) => !p.doc.querySelector("[data-jd-fe-dialog]").hidden;
const click = (p, name) => p.doc.querySelector("[data-jd-fe-" + name + "]").click();
const att = (p, key) => p.doc.querySelector('[name="att__' + key + '"]').value;

test("an old lesson's cell stays empty and nothing is sent until a reason is written", () => {
    const p = page({ orig: true });
    p.choose(1, "ie");
    p.tick(5000);
    assert.equal(open(p), true);
    assert.equal(p.selects[1].value, "", "the choice is not shown as accepted");
    assert.equal(att(p, "L1__E2"), "");
    assert.equal(p.calls.length, 0);
    assert.equal(p.doc.querySelector('[data-jd-fe-note="strict"]').hidden, false);
    assert.equal(p.doc.querySelector('[data-jd-fe-note="wait"]').hidden, true);
    assert.match(p.doc.querySelector("[data-jd-fe-dialog-lessons]").textContent, /16\.09\.2026 \(1\)/);
});

test("the reason writes the chosen value and is sent with it; it is not asked twice", () => {
    const p = page({ orig: true });
    p.choose(1, "qb");
    p.doc.querySelector("[data-jd-fe-dialog-input]").value = "a";
    click(p, "confirm");
    assert.equal(open(p), true, "too short");
    p.doc.querySelector("[data-jd-fe-dialog-input]").value = "jurnal gec dolduruldu";
    click(p, "confirm");
    p.tick(900);
    assert.equal(open(p), false);
    assert.equal(p.selects[1].value, "qb");
    assert.equal(p.calls.length, 1);
    const sent = p.fields(p.calls[0]);
    assert.equal(sent.att__L1__E2, "absent");
    assert.equal(sent.full_edit_reason, "jurnal gec dolduruldu");
    p.choose(1, "ie");
    assert.equal(open(p), false);
    assert.equal(p.selects[1].value, "ie");
});

for (const way of ["cancel", "hide"]) {
    test("without a reason (" + way + ") the entry is dropped and the teacher is told", () => {
        const p = page({ orig: true });
        const told = [];
        p.window.EMSJournalCellLock = { toast: (text) => told.push(text) };
        p.choose(1, "ie");
        click(p, way);
        p.tick(5000);
        assert.equal(open(p), false);
        assert.equal(p.selects[1].value, "");
        assert.equal(p.calls.length, 0);
        assert.deepEqual(told, ["yazılmadı 1"]);
        p.choose(1, "qb");
        assert.equal(open(p), true, "asked again for the next entry");
    });
}

test("a stray click on the backdrop keeps the question and the choice", () => {
    const p = page({ orig: true });
    p.choose(1, "ie");
    click(p, "backdrop");
    assert.equal(open(p), true);
    p.doc.querySelector("[data-jd-fe-dialog-input]").value = "səbəb";
    click(p, "confirm");
    assert.equal(p.selects[1].value, "ie");
});

test("the free time runs out while the page is open: the reason is asked first from then on", () => {
    const p = page({ orig: true });
    let now = 1_000_000_000;
    p.window.EMSJournalCellLock = { serverNow: () => now, toast: () => {} };
    p.doc.getElementById("jd-lesson-L2").setAttribute("data-jd-entry-until", String((now + 60_000) / 1000));
    p.choose(2, "ie");
    assert.equal(open(p), false, "still free");
    p.choose(2, "");
    if (open(p)) click(p, "cancel");
    const q = page({ orig: true });
    q.window.EMSJournalCellLock = { serverNow: () => now, toast: () => {} };
    q.doc.getElementById("jd-lesson-L2").setAttribute("data-jd-entry-until", String((now + 60_000) / 1000));
    now += 61_000;
    q.choose(2, "ie");
    q.tick(5000);
    assert.equal(open(q), true);
    assert.equal(q.selects[2].value, "");
    assert.equal(q.calls.length, 0);
});

test("several cells at once (bulk) are asked about once and written together", () => {
    const p = page({ orig: true });
    p.doc.querySelector('[id="jd-lesson-L2"]').setAttribute("data-jd-entry-reason", "");
    p.choose(1, "ie");
    p.choose(2, "ie");
    p.doc.querySelector("[data-jd-fe-dialog-input]").value = "səbəb";
    click(p, "confirm");
    p.tick(900);
    const sent = p.fields(p.calls[0]);
    assert.equal(sent.att__L1__E2, "present");
    assert.equal(sent.att__L2__E1, "present");
});

test("today's lesson is written without any question", () => {
    const p = page({ orig: true });
    p.choose(2, "ie");
    p.tick(900);
    assert.equal(open(p), false);
    assert.equal(p.fields(p.calls[0]).att__L2__E1, "present");
});

test("emptying a filled cell asks for the reason first", () => {
    const p = page({ orig: true });
    p.choose(0, "");
    assert.equal(open(p), true);
    assert.equal(p.selects[0].value, "qb");
    p.doc.querySelector("[data-jd-fe-dialog-input]").value = "səhv yazılıb";
    click(p, "confirm");
    p.tick(900);
    assert.equal(p.fields(p.calls[0]).att__L1__E1, "clear");
});

test("a value the page itself restores is not treated as a new choice", () => {
    const p = page({ orig: true });
    p.window.EMSJournalVaultLink = Object.assign({}, p.window.EMSJournalVaultLink, { placing: () => true });
    p.choose(1, "ie");
    assert.equal(open(p), false);
    assert.equal(p.selects[1].value, "ie");
});
