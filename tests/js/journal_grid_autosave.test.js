/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-10-14: «yadda saxla click etməyi unudulsa da avtomatik yadda saxlanılsın».
   journal_grid_autosave.js ƏSL DOM-da (jsdom), journal_grid.js ilə birgə: debounce, yalnız dəyişən
   xanalar, eyni anda bir sorğu, 5xx-də geri çəkilmə ilə təkrar, 4xx-də dayanma, səhifə bağlananda
   sendBeacon, «Yadda saxla» tam POST-u avtomatik göndərişi ləğv edir, uğurdan sonra qaralama silinir.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

// QA 2026-12-19: hər tabın öz qaralama açarı var (`jdDraft:o1:t:<tab>`) — testlər onu prefikslə tapır.
function draftItem(win, base = "jdDraft:o1") {
    for (let i = 0; i < win.localStorage.length; i += 1) {
        const key = win.localStorage.key(i);
        if (key === base || key.startsWith(base + ":t:")) return win.localStorage.getItem(key);
    }
    return null;
}

const ROOT = path.resolve(__dirname, "..", "..");
const JS = (name) => fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/js", name), "utf8");
const GRID = JS("journal_grid_draft_store.js") + "\n" + JS("journal_grid.js");
const AUTOSAVE = ["journal_cell_state.js", "journal_vault_link.js", "journal_leave_beacon.js", "journal_grid_autosave.js"].map(JS).join("\n");

function cell(lesson, enrollment, att, orig) {
    const opt = (value, label) =>
        '<option value="' + value + '"' + ((att === "absent" ? "qb" : att === "present" ? "ie" : "") === value ? " selected" : "") + ">" + label + "</option>";
    return (
        "<td>" +
        (orig === undefined ? "" : '<input type="hidden" name="orig__' + lesson + "__" + enrollment + '" value="' + orig + '" data-jd-orig>') +
        '<input type="hidden" name="att__' + lesson + "__" + enrollment + '" value="' + att + '" data-jd-att data-jd-sem-att>' +
        '<div class="jd2-semselect"><select data-jd-semselect data-lesson="' + lesson + '">' +
        opt("", "—") + opt("qb", "q/b") + opt("ie", "i/e") +
        "</select></div></td>"
    );
}

function page({ draft, orig } = {}) {
    const html =
        '<div class="jd-page" data-offering-id="o1">' +
        '<form method="post" data-jd-draft="grid" data-jd-autosave data-jd-autosave-url="/jurnal/o1/">' +
        '<input type="hidden" name="csrfmiddlewaretoken" value="tok">' +
        '<input type="hidden" name="action" value="save_marks">' +
        "<table><tbody><tr>" +
        cell("L1", "E1", "", orig ? "" : undefined) +
        cell("L1", "E2", "absent", orig ? "absent|" : undefined) +
        cell("L1", "E3", "", orig ? "" : undefined) +
        "</tr></tbody></table>" +
        '<div class="jd2-savebar"><span data-jd-autosave-status data-msg-saving="saving" data-msg-saved="saved" ' +
        'data-msg-partial="partial {n}" data-msg-conflict="conflict {n}" data-msg-retrying="retrying" data-msg-offline="offline" data-msg-failed="failed"></span>' +
        '<button type="button" data-jd-autosave-retry hidden>retry</button>' +
        '<button type="submit">save</button></div>' +
        '</form><button type="button" data-jd-bulk="present" data-lesson="L1">i/e</button><input id="outside"></div>';
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    const { window } = dom;
    if (draft) window.localStorage.setItem("jdDraft:o1", JSON.stringify(draft));

    // İdarə olunan saat: taymerlər yalnız `tick(ms)` ilə işləyir.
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
                if (options.signal) {
                    options.signal.addEventListener("abort", () =>
                        reject(Object.assign(new Error("The operation was aborted"), { name: "AbortError" }))
                    );
                }
            }),
    };
    const beacons = [];
    window.navigator.sendBeacon = (url, body) => {
        beacons.push({ url, body });
        return true;
    };
    const handlers = [];
    window.EMSDelegate = {
        on: (type, selector, fn) => {
            window.document.addEventListener(type, (event) => {
                const match = event.target && event.target.closest && event.target.closest(selector);
                if (match) fn(event, match);
            });
            handlers.push(type);
        },
    };
    window.EMSReady = (fn) => fn();
    window.EMSReady.once = (key, fn) => fn();
    window.gettext = (s) => s;
    window.interpolate = (s) => s;
    window.eval(GRID);
    window.eval(AUTOSAVE);
    const selects = [...window.document.querySelectorAll("[data-jd-semselect]")];
    const choose = (i, value) => {
        selects[i].value = value;
        selects[i].dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const fields = (call) => Object.fromEntries([...call.body.entries()]);
    const statusText = () => window.document.querySelector("[data-jd-autosave-status]").textContent;
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const setOnline = (on) => {
        Object.defineProperty(window.navigator, "onLine", { value: on, configurable: true });
        window.dispatchEvent(new window.Event(on ? "online" : "offline"));
    };
    return { window, tick, calls, beacons, selects, choose, fields, statusText, settle, setOnline };
}

test("changes are debounced into ONE request carrying only the changed cells + csrf/action/autosave", async () => {
    const p = page();
    p.choose(0, "ie");
    p.tick(500);
    p.choose(2, "qb");
    p.tick(500);
    assert.equal(p.calls.length, 0, "still inside the 800 ms debounce");
    p.tick(400);
    assert.equal(p.calls.length, 1);
    assert.equal(p.calls[0].url, "/jurnal/o1/");
    const { until_ms: until, ...sent } = p.fields(p.calls[0]);
    assert.match(until, /^\d{13}$/, "how long the page waits for the answer");
    assert.deepEqual(sent, {
        csrfmiddlewaretoken: "tok",
        action: "save_marks",
        autosave: "1",
        att__L1__E1: "present",
        att__L1__E3: "absent",
    });
    assert.equal(p.statusText(), "saving");
});

test("bulk «i/e» fills empty cells and is saved in a single request", () => {
    const p = page();
    p.window.document.querySelector("[data-jd-bulk]").click();
    p.tick(900);
    assert.equal(p.calls.length, 1);
    const sent = p.fields(p.calls[0]);
    assert.equal(sent.att__L1__E1, "present");
    assert.equal(sent.att__L1__E3, "present");
    assert.ok(!("att__L1__E2" in sent), "the existing q/b is untouched and not re-sent");
});

test("one request in flight; a change made meanwhile goes in a second request after the reply", async () => {
    const p = page();
    p.choose(0, "ie");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    p.choose(2, "ie");
    p.tick(900);
    assert.equal(p.calls.length, 1, "no second request while the first is in flight");
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0 });
    await p.settle();
    p.tick(900);
    assert.equal(p.calls.length, 2);
    assert.deepEqual(Object.keys(p.fields(p.calls[1])).filter((k) => k.startsWith("att__")), ["att__L1__E3"]);
    p.calls[1].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0 });
    await p.settle();
    assert.match(p.statusText(), /^saved · \d\d:\d\d$/);
    assert.equal(draftItem(p.window), null, "draft cleared after a clean save");
    assert.equal(p.window.EMSJournalGrid.isDirty(), false);
});

test("a server-side skip (lock / lesson day) is reported, not hidden", async () => {
    const p = page();
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].resolve({ ok: true, safe: true, sent: 1, written: 0, rejected: 0, skipped: 1 });
    await p.settle();
    assert.equal(p.statusText(), "partial 1");
});

test("network / 5xx errors retry with backoff; the retry button forces an immediate attempt", async () => {
    const p = page();
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].reject(Object.assign(new Error("HTTP 502"), { status: 502 }));
    await p.settle();
    assert.equal(p.statusText(), "retrying");
    assert.equal(p.window.document.querySelector("[data-jd-autosave-retry]").hidden, false);
    p.tick(1500);
    assert.equal(p.calls.length, 1, "first retry waits 2 s");
    p.tick(600);
    assert.equal(p.calls.length, 2);
    p.calls[1].reject(new TypeError("Failed to fetch"));
    await p.settle();
    p.tick(3000);
    assert.equal(p.calls.length, 2, "second retry waits 4 s");
    p.window.document.querySelector("[data-jd-autosave-retry]").click();
    assert.equal(p.calls.length, 3);
    assert.equal(p.fields(p.calls[2]).att__L1__E1, "present");
});

test("a 4xx refusal (closed journal) stops retrying and shows the server message", async () => {
    const p = page();
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].reject(Object.assign(new Error("HTTP 409"), { status: 409, payload: { ok: false, message: "Jurnal bağlıdır" } }));
    await p.settle();
    assert.equal(p.statusText(), "Jurnal bağlıdır");
    p.choose(2, "ie");
    p.tick(60000);
    assert.equal(p.calls.length, 1, "no automatic retries after a refusal");
    assert.notEqual(draftItem(p.window), null, "the draft stays in the browser");
});

test("closing the page sends the pending cells with sendBeacon exactly once", () => {
    const p = page();
    p.choose(0, "qb");
    p.window.dispatchEvent(new p.window.Event("beforeunload"));
    p.window.dispatchEvent(new p.window.Event("pagehide"));
    assert.equal(p.beacons.length, 1);
    const sent = Object.fromEntries([...p.beacons[0].body.entries()]);
    assert.equal(sent.att__L1__E1, "absent");
    assert.equal(sent.autosave, "1");
    assert.equal(sent.csrfmiddlewaretoken, "tok");
    p.tick(900);
    assert.equal(p.calls.length, 0, "the debounced fetch was cancelled");
});

test("leaving the form (blur) flushes immediately", () => {
    const p = page();
    p.choose(0, "ie");
    p.selects[0].dispatchEvent(
        new p.window.FocusEvent("focusout", { bubbles: true, relatedTarget: p.window.document.getElementById("outside") })
    );
    assert.equal(p.calls.length, 1);
});

test("the manual «Yadda saxla» submit cancels the pending autosave", () => {
    const p = page();
    p.choose(0, "ie");
    const form = p.window.document.querySelector("form");
    form.dispatchEvent(new p.window.Event("submit", { bubbles: true, cancelable: true }));
    p.tick(5000);
    assert.equal(p.calls.length, 0);
});

test("a cell restored from the browser draft is saved automatically on load", () => {
    const p = page({ draft: { att__L1__E1: "absent", att__L1__E2: "absent", att__L1__E3: "" } });
    assert.equal(p.selects[0].value, "qb");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    const sent = p.fields(p.calls[0]);
    assert.equal(sent.att__L1__E1, "absent");
    assert.ok(!("att__L1__E2" in sent) && !("att__L1__E3" in sent));
});


// ── 2026-12-02: «gördüyüm dəyər» (orig__) — köhnə vərəq daha yeni dəyəri silməsin ──────────────────────────
test("the orig field travels with the cell and is refreshed after a confirmed save", async () => {
    const p = page({ orig: true });
    p.choose(0, "ie");
    p.tick(900);
    assert.equal(p.fields(p.calls[0]).orig__L1__E1, "");
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, conflict_cells: [] });
    await p.settle();
    assert.equal(p.window.document.querySelector("[name=orig__L1__E1]").value, "present|");
    p.choose(0, "qb");
    p.tick(900);
    assert.equal(p.fields(p.calls[1]).orig__L1__E1, "present|", "the next change is compared with the fresh value");
});

// MR-1169 (2026-12-04): səhvən q/b seçilib, sorğu uçuşdaykən düzəldilir — düzəliş toqquşma sayılıb atılmamalıdır.
test("a correction made while the first save is in flight is compared with the SENT value, not the screen", async () => {
    const p = page({ orig: true });
    p.choose(0, "qb");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    assert.equal(p.fields(p.calls[0]).att__L1__E1, "absent");
    p.choose(0, "ie");
    p.calls[0].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, conflict_cells: [] });
    await p.settle();
    assert.equal(p.window.document.querySelector("[name=orig__L1__E1]").value, "absent|", "orig = what the server stored");
    p.tick(900);
    assert.equal(p.calls.length, 2);
    assert.equal(p.fields(p.calls[1]).att__L1__E1, "present");
    assert.equal(p.fields(p.calls[1]).orig__L1__E1, "absent|", "the correction matches the server and is not a conflict");
});

test("a conflicting cell is flagged and reported, not shown as saved", async () => {
    const p = page({ orig: true });
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].resolve({ ok: true, sent: 1, written: 0, rejected: 0, skipped: 0, conflict: 1, conflict_cells: ["L1__E1"] });
    await p.settle();
    assert.equal(p.statusText(), "conflict 1");
    const td = p.window.document.querySelector("[name=orig__L1__E1]").closest("td");
    assert.ok(td.classList.contains("jd-cell--conflict"));
    assert.equal(p.window.document.querySelector("[name=orig__L1__E1]").value, "", "orig is not advanced on conflict");
    p.tick(60000);
    assert.equal(p.calls.length, 1, "the refused cell is not re-sent in a loop");
});

test("a locked-cell refusal (mark_locked) does not stop autosave for the rest of the page", async () => {
    const p = page({ orig: true });
    p.choose(1, "ie");
    p.tick(900);
    p.calls[0].reject(
        Object.assign(new Error("HTTP 409"), { status: 409, payload: { ok: false, safe: true, code: "mark_locked", message: "kilid" } })
    );
    await p.settle();
    assert.equal(p.statusText(), "kilid");
    p.choose(2, "qb");
    p.tick(900);
    assert.equal(p.calls.length, 2, "later changes are still saved");
    assert.equal(p.fields(p.calls[1]).att__L1__E3, "absent");
    assert.ok(!("att__L1__E2" in p.fields(p.calls[1])), "the locked cell is not re-sent");
});

test("a draft cell is NOT restored when the server value changed since the draft was written", () => {
    const p = page({
        orig: true,
        draft: { att__L1__E1: "present", orig__L1__E1: "", att__L1__E2: "present", orig__L1__E2: "present|" },
    });
    // E1: server still empty (orig "" === draft orig "") → restored and saved; E2: server now «absent|» ≠ draft «present|».
    assert.equal(p.window.document.querySelector("[name=att__L1__E1]").value, "present");
    assert.equal(p.window.document.querySelector("[name=att__L1__E2]").value, "absent");
    p.tick(900);
    const sent = p.fields(p.calls[0]);
    assert.equal(sent.att__L1__E1, "present");
    assert.ok(!("att__L1__E2" in sent));
});


// ── Sahib 2026-12-08: «internet olmasa yazılsa nə olacaq» ─────────────────────────────────────────────────────────
test("offline: the cell stays on screen and in the draft, the status says so, nothing is marked saved", async () => {
    const p = page({ orig: true });
    p.setOnline(false);
    p.choose(0, "qb");
    p.tick(900);
    p.calls[0].reject(new TypeError("Failed to fetch"));
    await p.settle();
    assert.equal(p.statusText(), "offline");
    assert.equal(p.selects[0].value, "qb", "the teacher's value is still on screen");
    const draft = JSON.parse(draftItem(p.window));
    assert.equal(draft.att__L1__E1, "absent", "kept in the browser draft");
    assert.equal(p.window.EMSJournalAutosave.changed(p.window.document.querySelector("form"), p.window.EMSJournalAutosave.state(p.window.document.querySelector("form"))).length, 1);
});

test("the moment the connection is back the pending cells are sent (no 30 s wait)", async () => {
    const p = page({ orig: true });
    p.setOnline(false);
    p.choose(0, "ie");
    p.tick(900);
    p.calls[0].reject(new TypeError("Failed to fetch"));
    await p.settle();
    p.tick(500);
    assert.equal(p.calls.length, 1, "the backoff timer has not fired yet");
    p.setOnline(true);
    assert.equal(p.calls.length, 2, "sent immediately on «online»");
    p.calls[1].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, conflict_cells: [] });
    await p.settle();
    assert.match(p.statusText(), /^saved/);
    assert.equal(draftItem(p.window), null);
});

test("a send whose reply was lost travels as origsent; a later correction is not a conflict", async () => {
    const p = page({ orig: true });
    p.choose(0, "ie"); // boş → i/e
    p.tick(900);
    assert.equal(p.fields(p.calls[0]).orig__L1__E1, "");
    p.calls[0].reject(new TypeError("Failed to fetch")); // sorğu çatmış ola bilər, cavab itdi
    await p.settle();
    p.choose(0, "qb"); // müəllim fikrini dəyişdi
    p.window.document.querySelector("[data-jd-autosave-retry]").click();
    const sent = p.fields(p.calls[1]);
    assert.equal(sent.att__L1__E1, "absent");
    assert.equal(sent.orig__L1__E1, "", "orig is still the last CONFIRMED value");
    assert.equal(sent.origsent__L1__E1, "present|", "the unconfirmed send goes along");
    p.calls[1].resolve({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, conflict_cells: [] });
    await p.settle();
    assert.equal(p.window.document.querySelector("[name=origsent__L1__E1]"), null, "cleared once the server answered");
    assert.equal(p.window.document.querySelector("[name=orig__L1__E1]").value, "absent|");
});

test("a hanging request is aborted after 20 s and retried", async () => {
    const p = page({ orig: true });
    p.choose(0, "ie");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    p.tick(20000);
    await p.settle();
    assert.equal(p.statusText(), "offline", "a hanging request reads as a lost connection, not a generic error");
    p.tick(2000);
    assert.equal(p.calls.length, 2, "retried after the abort");
    assert.equal(p.fields(p.calls[1]).origsent__L1__E1, "present|");
});

test("leaving the page offline with unsaved cells asks first and does not fake a beacon", async () => {
    const p = page({ orig: true });
    p.setOnline(false);
    p.choose(0, "qb");
    const ev = new p.window.Event("beforeunload", { cancelable: true });
    p.window.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, true, "the browser shows «Leave site?»");
    p.window.dispatchEvent(new p.window.Event("pagehide"));
    assert.equal(p.beacons.length, 0, "an offline beacon would go nowhere");
    assert.notEqual(draftItem(p.window), null, "the draft survives for the next visit");
});

test("leaving the page online does not ask (the beacon carries the cells)", () => {
    const p = page({ orig: true });
    p.choose(0, "qb");
    const ev = new p.window.Event("beforeunload", { cancelable: true });
    p.window.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, false);
    assert.equal(p.beacons.length, 1);
});

test("after a reload, a draft cell whose lost send DID reach the server is restored and saved against the fresh value", () => {
    // Server artıq «present|» saxlayır (cavabı itən göndəriş çatmışdı); qaralamada sonrakı düzəliş — q/b.
    const p = page({
        orig: true,
        draft: { att__L1__E2: "present", orig__L1__E2: "", origsent__L1__E2: "absent|" },
    });
    // E2-nin təzə render olunmuş orig-i «absent|» — qaralamanın origsent-i ilə eynidir → köhnəlməyib.
    assert.equal(p.window.document.querySelector("[name=att__L1__E2]").value, "present");
    assert.equal(p.window.document.querySelector("[name=orig__L1__E2]").value, "absent|", "fresh orig is kept");
    p.tick(900);
    const sent = p.fields(p.calls[0]);
    assert.equal(sent.att__L1__E2, "present");
    assert.equal(sent.orig__L1__E2, "absent|");
});

test("a network failure while the browser claims to be online shows the reassuring offline text", async () => {
    const p = page({ orig: true });
    p.choose(0, "qb");
    p.tick(900);
    p.calls[0].reject(new TypeError("Failed to fetch"));
    await p.settle();
    assert.equal(p.statusText(), "offline");
});

test("reload with unsent cells: the beacon does NOT wipe the draft (live test 2026-12-08: 3 cells lost)", async () => {
    const p = page({ orig: true });
    p.choose(0, "qb");
    p.tick(900);
    p.calls[0].reject(new TypeError("Failed to fetch"));
    await p.settle();
    p.window.dispatchEvent(new p.window.Event("beforeunload", { cancelable: true }));
    p.window.dispatchEvent(new p.window.Event("pagehide"));
    Object.defineProperty(p.window.document, "visibilityState", { value: "hidden", configurable: true });
    p.window.document.dispatchEvent(new p.window.Event("visibilitychange"));
    await p.settle();
    const draft = JSON.parse(draftItem(p.window));
    assert.equal(draft.att__L1__E1, "absent", "the unsent cell survives for the next visit");
});

test("leaving online: the beacon goes out but the draft is kept until a confirmed save", () => {
    const p = page({ orig: true });
    p.choose(0, "qb");
    p.window.dispatchEvent(new p.window.Event("pagehide"));
    assert.equal(p.beacons.length, 1);
    Object.defineProperty(p.window.document, "visibilityState", { value: "hidden", configurable: true });
    p.window.document.dispatchEvent(new p.window.Event("visibilitychange"));
    assert.notEqual(draftItem(p.window), null);
});
