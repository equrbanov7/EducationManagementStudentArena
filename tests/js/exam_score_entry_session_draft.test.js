/* ═══════════════════════════════════════════════════════════════════════════
   İmtahan balı — sessiya bitəndə qaralama + çıxış qoruyucusu (QA 2026-12-19, J/B3 + J/L1, L5, L6).

   * «Yenidən daxil ol» (sessiya pəncərəsinin keçidi) «Yadda saxlamamısınız» qoruyucusuna DÜŞMÜR — əvvəl EMSConfirm
     sessiya pəncərəsinin ARXASINDA açılırdı və düymə «ölü» görünürdü. Qaralama brauzerə yazılır, `beforeunload` susur.
   * Sessiya pəncərəsi açıq olarkən heç bir keçid üçün EMSConfirm açılmır; adi halda qoruyucu əvvəlki kimidir.
   * Qaralama sorğusu girişə yönləndirilibsə (401) zolaq «sessiya başa çatıb» deyir, «Bağlantı yoxdur» yox.
   * L5: sorğu gedərkən «saxlanılır…», cavab gecikəndə «server cavab vermir — bu cihazda saxlanıldı».
   * L1: serverə çatmamış brauzer qaralaması bərpa olunanda (server cavab verir) dərhal serverə göndərilir.
   * L6: başqa istifadəçinin 14 gündən köhnə `ese-draft:*` açarları silinir, tətbiq edilmir; təzələri və özününkü qalır.
   * Təsdiq yoxlaması «sessiya» tapanda ümumi sessiya qatına xəbər verir (sonrakı göndəriş əvvəl serveri yoxlayır).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const SCRIPTS = [
    "static/js/ems_ajax_init.js",
    "apps/accounts/static/accounts/js/exam_score_entry.js",
    "apps/accounts/static/accounts/js/exam_score_entry_columns.js",
    "apps/accounts/static/accounts/js/exam_score_entry_appeal.js",
    "apps/accounts/static/accounts/js/exam_score_entry_clock.js",
    "apps/accounts/static/accounts/js/exam_score_entry_confirm.js",
    "apps/accounts/static/accounts/js/exam_score_entry_window.js",
    "apps/accounts/static/accounts/js/exam_score_entry_draft_store.js",
    "apps/accounts/static/accounts/js/exam_score_entry_draft.js",
    "apps/accounts/static/accounts/js/exam_score_entry_draft_guard.js",
].map(read);

const KEY = "ese-draft:u1:o1:midterm";
const DAY = 24 * 3600 * 1000;

function row(enrollment, value) {
    const options = ['<option value="">—</option>']
        .concat(["5", "10", "20", "25"].map((v) => `<option value="${v}"${v === value ? " selected" : ""}>${v}</option>`))
        .join("");
    return (
        `<tr data-ese-row data-locked="0" data-enrollment="${enrollment}" data-student="Tələbə ${enrollment}"` +
        ` data-final="0" data-has-score="${value ? 1 : 0}" data-edit-until=""` +
        ' data-is-changed="0" data-barred="0" data-bonus="0">' +
        `<td data-ese-qcell="1"><div data-ese-qwrap>` +
        `<select name="q__${enrollment}__1" data-ese-q="1" data-initial="${value}" data-max="">${options}</select>` +
        `<button type="button" class="bootstrap-single-select__toggle" data-ese-qtoggle>` +
        `<span class="bootstrap-single-select__label-text">${value || "—"}</span></button></div></td>` +
        `<td data-ese-final-cell><input type="number" name="score__${enrollment}" max="30" readonly value="${value}"` +
        ` data-ese-score data-initial="${value}"><output data-ese-effective></output></td>` +
        '<td><span data-ese-status></span><span data-ese-window></span></td></tr>'
    );
}

function makeWindow(t, { local, foreign, draftPost, getDraft, pingStatus = 200, slowTimers } = {}) {
    const html =
        '<!doctype html><html><body><section data-profile-section-panel="exam-score-entry">' +
        '<a id="side" href="/accounts/profile/?section=other">other</a>' +
        '<div class="ese" data-ese-root data-user="u1" data-offering="o1" data-assessment="midterm" data-org="g1"' +
        ' data-draft-url="/accounts/imtahan-bali/qaralama/">' +
        '<form data-ese-form method="post" action="/accounts/imtahan-bali/">' +
        '<input type="hidden" data-ese-question-maxes value="30">' +
        "<table><tbody>" + row("e1", "10") + row("e2", "") + "</tbody></table>" +
        '<span data-ese-draft-status></span><p data-ese-summary></p>' +
        '<div id="eseSaveDialog"><p data-ese-dialog-error hidden></p>' +
        '<button type="submit" data-ese-confirm>ok</button></div>' +
        "</form></div>" +
        '<div id="eseI18n" data-draft-restored="restored" data-draft-saved="saved" data-draft-local="local"' +
        ' data-draft-none="none" data-draft-saving="saving" data-draft-slow="slow" data-draft-session="session-local"' +
        ' data-draft-session-none="session-none" data-draft-discard="discard" data-save-offline="offline"' +
        ' data-save-session="save-session" data-leave-title="leave"></div>' +
        "</section>" +
        '<div id="ems-session" hidden data-ems-session><a data-ems-session-login href="/accounts/login/?next=/x/">in</a></div>' +
        "</body></html>";
    const dom = new JSDOM(html, {
        runScripts: "outside-only",
        url: "http://localhost/accounts/imtahan-bali/",
        virtualConsole: new VirtualConsole(),
    });
    const { window } = dom;
    t.after(() => window.close());
    if (local) window.localStorage.setItem(KEY, JSON.stringify(local));
    Object.entries(foreign || {}).forEach(([key, value]) => window.localStorage.setItem(key, JSON.stringify(value)));
    const posts = [];
    window.EMSCore = {
        fetchJSON: (url, options) => {
            if (!options || !options.method) {
                return getDraft ? getDraft() : Promise.resolve({ ok: true, draft: null, saved_at: "" });
            }
            posts.push(options);
            return draftPost ? draftPost(options) : Promise.resolve({ ok: true });
        },
    };
    window.fetch = () => Promise.resolve({ status: pingStatus, redirected: pingStatus === 401 });
    const confirms = [];
    window.EMSConfirm = { open: (opts) => (confirms.push(opts), new Promise(() => {})) };
    const sessionCalls = [];
    window.EMSSession = { expired: () => sessionCalls.push("expired"), isExpired: () => false };
    const timers = [];
    if (slowTimers) {
        const real = window.setTimeout.bind(window);
        window.setTimeout = (fn, ms) => (ms === 10000 ? timers.push(fn) : real(fn, ms));
    }
    SCRIPTS.forEach((code) => window.eval(code));
    window.clearInterval(window.__eseCountdown);
    return { window, posts, confirms, sessionCalls, timers };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const $ = (window, selector) => window.document.querySelector(selector);

function type(window, value) {
    const select = $(window, '[name="q__e2__1"]');
    select.value = value;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
}

function click(window, el) {
    const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    el.dispatchEvent(event);
    return event;
}

function beforeUnload(window) {
    const event = new window.Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
}

test("J/B3: «Yenidən daxil ol» is not intercepted by the unsaved-scores guard; the draft is kept locally", async (t) => {
    const { window, confirms } = makeWindow(t);
    await settle();
    type(window, "20");
    $(window, "#ems-session").hidden = false;
    window.document.documentElement.classList.add("ems-session-locked");
    const event = click(window, $(window, "[data-ems-session-login]"));
    assert.equal(event.defaultPrevented, false, "the login link navigates");
    assert.equal(confirms.length, 0, "no confirm hidden behind the session dialog");
    const stored = JSON.parse(window.localStorage.getItem(KEY));
    assert.equal(stored.payload.values.e2.q[0], "20", "the typed score is in the browser draft");
    assert.equal(beforeUnload(window), false, "no extra «leave site?» prompt — the draft is restored after login");
});

test("J/B3: while the session dialog is open no link opens a confirm behind it", async (t) => {
    const { window, confirms } = makeWindow(t);
    await settle();
    type(window, "20");
    window.document.documentElement.classList.add("ems-session-locked");
    click(window, $(window, "#side"));
    assert.equal(confirms.length, 0);
});

test("the ordinary «Yadda saxlamamısınız» guard still works", async (t) => {
    const { window, confirms } = makeWindow(t);
    await settle();
    type(window, "20");
    const event = click(window, $(window, "#side"));
    assert.equal(event.defaultPrevented, true);
    assert.equal(confirms.length, 1);
    assert.equal(confirms[0].title, "leave");
    assert.equal(beforeUnload(window), true, "a dirty page still asks before unload");
});

test("J/B3 (c): a draft POST redirected to login says the SESSION ended, not «no connection»", async (t) => {
    const { window } = makeWindow(t, {
        draftPost: () => Promise.reject(Object.assign(new Error("HTTP 401"), { status: 401 })),
    });
    await settle();
    window.EMSExamScoreEntryDraft.persist();
    assert.equal($(window, "[data-ese-draft-status]").textContent, "", "nothing dirty yet");
    type(window, "20");
    window.EMSExamScoreEntryDraft.persist();
    await settle();
    await settle();
    assert.match($(window, "[data-ese-draft-status]").textContent, /^session-local · \d\d:\d\d$/);
});

test("a plain network failure keeps the «no connection — saved on this device» text", async (t) => {
    const { window } = makeWindow(t, { draftPost: () => Promise.reject(new TypeError("Failed to fetch")) });
    await settle();
    type(window, "20");
    window.EMSExamScoreEntryDraft.persist();
    await settle();
    await settle();
    assert.match($(window, "[data-ese-draft-status]").textContent, /^local · /);
});

test("L5: a hanging draft request shows «saving…», then «server does not answer — kept on this device»", async (t) => {
    const { window, timers } = makeWindow(t, { draftPost: () => new Promise(() => {}), slowTimers: true });
    await settle();
    type(window, "20");
    window.EMSExamScoreEntryDraft.persist();
    assert.equal($(window, "[data-ese-draft-status]").textContent, "saving");
    assert.equal(timers.length, 1);
    timers[0]();
    assert.match($(window, "[data-ese-draft-status]").textContent, /^slow · \d\d:\d\d$/);
});

test("L1: an unsynced browser draft restored after reload is pushed to the server at once", async (t) => {
    const values = { e2: { q: ["25"], score: "25", appeal: "", init: { q: [""], score: "", appeal: "" } } };
    const { window, posts } = makeWindow(t, {
        local: { payload: { values }, saved_at: "2026-12-19T10:00:00Z", synced: false },
    });
    await settle();
    await settle();
    assert.equal($(window, '[name="q__e2__1"]').value, "25", "restored");
    assert.equal(posts.length, 1, "sent to the server without waiting for a keystroke");
    assert.equal(posts[0].data.payload.values.e2.q[0], "25");
});

test("L1: a synced (already on the server) draft is not re-sent", async (t) => {
    const values = { e2: { q: ["25"], score: "25", appeal: "", init: { q: [""], score: "", appeal: "" } } };
    const { posts } = makeWindow(t, {
        local: { payload: { values }, saved_at: "2026-12-19T10:00:00Z", synced: true },
    });
    await settle();
    await settle();
    assert.equal(posts.length, 0);
});

test("L6: another user's stale drafts are removed (not applied); fresh ones and own drafts stay", async (t) => {
    const old = new Date(Date.now() - 15 * DAY).toISOString();
    const fresh = new Date(Date.now() - 2 * DAY).toISOString();
    const other = { payload: { values: { e2: { q: ["5"], score: "5", appeal: "" } } }, saved_at: old, synced: true };
    const { window } = makeWindow(t, {
        foreign: {
            "ese-draft:u2:o9:final": other,
            "ese-draft:u3:o1:midterm": { ...other, saved_at: fresh },
            "ese-draft:u1:o9:final": { ...other, saved_at: old },
            "unrelated:key": { saved_at: old },
        },
    });
    await settle();
    assert.equal(window.localStorage.getItem("ese-draft:u2:o9:final"), null, "stale foreign draft removed");
    assert.notEqual(window.localStorage.getItem("ese-draft:u3:o1:midterm"), null, "fresh foreign draft kept");
    assert.notEqual(window.localStorage.getItem("ese-draft:u1:o9:final"), null, "own draft kept");
    assert.notEqual(window.localStorage.getItem("unrelated:key"), null);
    assert.equal($(window, '[name="q__e2__1"]').value, "", "nothing foreign is applied");
});

test("confirm: a «session» reach problem tells the global session layer (next submit re-checks first)", async (t) => {
    const { window, sessionCalls } = makeWindow(t, { pingStatus: 401 });
    await settle();
    $(window, "[data-ese-form]").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await settle();
    await settle();
    assert.deepEqual(sessionCalls, ["expired"]);
    assert.equal($(window, "[data-ese-dialog-error]").textContent, "save-session");
});

test("səhifə açılan kimi yazılan bal gec gələn qaralama cavabından sonra da qaralamadadır (2026-12-24)", async (t) => {
    let fail;
    const old = { payload: { values: { e2: { q: ["5"], score: "5", init: { q: ["20"], score: "20", appeal: "" } } } }, saved_at: "2026-01-01T00:00:00Z", synced: true };
    const { window } = makeWindow(t, { local: old, getDraft: () => new Promise((_, reject) => { fail = reject; }) });
    while (!fail) await settle(); // qaralama sorğusu gedib
    type(window, "25");
    fail(new Error("net"));
    await settle();
    await settle();
    const kept = JSON.parse(window.localStorage.getItem(KEY));
    assert.deepEqual(kept.payload.values.e2.q, ["25"]);
});
