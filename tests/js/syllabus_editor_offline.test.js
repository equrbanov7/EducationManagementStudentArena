/* ═══════════════════════════════════════════════════════════════════════════
   Sillabus redaktoru — internet kəsiləndə yazılanlar itmir (sahib 2026-12-09).

   * Göndərilməmiş bölmə `localStorage`-da (`syl-draft:<user>:<version>:<bölmə>`) saxlanılır.
   * Şəbəkə xətası «uğursuz» yox, «internet yoxdur» vəziyyətidir; `online` → növbə göndərilir.
   * Yenidən açılışda: revizya EYNİDİRSƏ nüsxə göndərilir və bölmə yenidən yüklənir; FƏRQLİDİRSƏ
     (serverdəki yenidir) üstünə yazılmır, silinir, bildiriş çıxır.
   * Göndərilməmiş dəyişiklik varkən `beforeunload` xəbərdarlığı.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + _fields + syllabus_editor + _offline).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const INIT = read("static/js/ems_ajax_init.js");
const FIELDS = read("apps/accounts/static/accounts/js/profile/syllabus_editor_fields.js");
const EDITOR = read("apps/accounts/static/accounts/js/profile/syllabus_editor.js");
const OFFLINE = read("apps/accounts/static/accounts/js/profile/syllabus_editor_offline.js");

const KEY_INFO = "syl-draft:u7:v1:info";

function html({ revision = 3, title = "Server" } = {}) {
    return (
        '<!doctype html><html><body><section data-profile-section-panel="syllabus-editor">' +
        '<div class="syl syl-editor" data-syllabus-editor data-profile-url="/accounts/profile/"' +
        ' data-save-url="/syl/v1/save/" data-action-url="/syl/v1/action/" data-version="v1" data-user="u7"' +
        ' data-readonly="0" data-active="info">' +
        '<span data-syl-save data-t-saving="saving" data-t-saved="saved" data-t-failed="failed"' +
        ' data-t-offline="offline" data-t-conflict="conflict" data-t-stale="stale"><span data-syl-save-text></span></span>' +
        '<div data-syl-banner="offline" hidden></div><div data-syl-banner="failed" hidden></div>' +
        `<div class="syl-panel is-on" data-syl-panel="info" data-revision="${revision}">` +
        `<h3>Info</h3><input data-field="title" value="${title}"></div>` +
        '<div class="syl-panel" data-syl-panel="desc" data-revision="1"><h3>Desc</h3>' +
        '<textarea data-field="description">d</textarea><textarea data-field="goal">g</textarea></div>' +
        '<button type="button" data-syl-save-now>save</button>' +
        '<div data-syl-toast hidden><span data-syl-toast-text></span></div>' +
        '<span data-syl-i18n hidden data-t-draft-restored="restored" data-t-draft-dropped="dropped"></span>' +
        "</div></section></body></html>"
    );
}

/* `fetchJSON` sorğuları əl ilə həll olunur: `calls[i].resolve(...)` / `.reject(...)`. */
function makeWindow({ online = true, local, revision, title } = {}) {
    const dom = new JSDOM(html({ revision, title }), { runScripts: "outside-only", url: "http://localhost/accounts/profile/" });
    const { window } = dom;
    Object.defineProperty(window.navigator, "onLine", { value: online, configurable: true, writable: true });
    if (local) {
        Object.keys(local).forEach((key) => window.localStorage.setItem(key, JSON.stringify(local[key])));
    }
    const calls = [];
    const reloads = [];
    window.EMSCore = {
        fetchJSON: (url, options) =>
            new Promise((resolve, reject) => {
                calls.push({ url, options, resolve, reject });
            }),
    };
    window.EMSProfileLoadSection = (section, url) => reloads.push({ section, url });
    window.eval(INIT);
    window.eval(FIELDS);
    window.eval(EDITOR);
    window.eval(OFFLINE);
    opened.push(window);
    return { window, calls, reloads };
}

/* jsdom obyektləri başqa «realm»-dandır — müqayisədən əvvəl sadə JSON-a çevrilir. */
const plain = (value) => JSON.parse(JSON.stringify(value));
const opened = [];
test.afterEach(() => {
    while (opened.length) opened.pop().close(); // uğursuz test də pəncərəni (və taymerləri) bağlasın
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const $ = (window, selector) => window.document.querySelector(selector);
const state = (window) => $(window, "[data-syllabus-editor]").getAttribute("data-save-state");
const stored = (window, key = KEY_INFO) => JSON.parse(window.localStorage.getItem(key) || "null");

function type(window, value) {
    const input = $(window, "[data-field='title']");
    input.value = value;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
}

function saveNow(window) {
    $(window, "[data-syl-save-now]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}

function unloadPrevented(window) {
    const event = new window.Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
}

test("typing offline keeps the section on this device, shows «offline» and warns before closing", async () => {
    const { window, calls } = makeWindow({ online: false });
    await settle();
    type(window, "Offline mətn");
    saveNow(window);
    await settle();
    assert.equal(calls.length, 0, "nothing is sent while offline");
    assert.equal(state(window), "offline");
    const entry = stored(window);
    assert.deepEqual(entry.data, { title: "Offline mətn" });
    assert.equal(entry.revision, 3, "the server revision the change started from");
    assert.equal(unloadPrevented(window), true);
});

test("a network error shows the offline banner (not «failed»); back online the queue is sent and the copy cleared", async () => {
    const { window, calls } = makeWindow();
    await settle();
    type(window, "Yeni");
    saveNow(window);
    await settle();
    assert.equal(calls.length, 1);
    calls[0].reject(new TypeError("Failed to fetch"));
    await settle();
    assert.equal(state(window), "offline");
    assert.equal($(window, "[data-syl-banner='offline']").hidden, false);
    assert.equal($(window, "[data-syl-banner='failed']").hidden, true);
    assert.ok(stored(window), "the copy survives the failed request");

    window.dispatchEvent(new window.Event("online"));
    await settle();
    assert.equal(calls.length, 2);
    assert.deepEqual(plain(calls[1].options.data), { section: "info", data: { title: "Yeni" }, revision: 3 });
    calls[1].resolve({ ok: true, revision: 4, completion: null });
    await settle();
    assert.equal(state(window), "saved");
    assert.equal(stored(window), null, "confirmed by the server — the device copy is removed");
    assert.equal(unloadPrevented(window), false);
});

test("an edit made while the request is in flight is not lost: the copy moves to the new revision and is sent again", async () => {
    const { window, calls } = makeWindow();
    await settle();
    type(window, "Bir");
    saveNow(window);
    await settle();
    type(window, "Bir iki");
    calls[0].resolve({ ok: true, revision: 4, completion: null });
    await settle();
    const entry = stored(window);
    assert.deepEqual(entry.data, { title: "Bir iki" });
    assert.equal(entry.revision, 4);
    assert.equal(calls.length, 2, "the newer text is sent right away");
    assert.deepEqual(plain(calls[1].options.data), { section: "info", data: { title: "Bir iki" }, revision: 4 });
});

test("on the next visit a copy whose revision still matches the server is sent and the section reloads", async () => {
    const { window, calls, reloads } = makeWindow({
        local: { [KEY_INFO]: { data: { title: "Cihazdakı" }, revision: 3, at: Date.now() } },
    });
    await settle();
    assert.equal(calls.length, 1);
    assert.deepEqual(plain(calls[0].options.data), { section: "info", data: { title: "Cihazdakı" }, revision: 3 });
    calls[0].resolve({ ok: true, revision: 4, completion: null });
    await settle();
    assert.equal(stored(window), null);
    assert.equal(reloads.length, 1, "the section is reloaded so the screen shows the saved text");
    // Bölmə yenidən yükləndi (EMSReady təkrar) — bildiriş indi görünür.
    window.document.dispatchEvent(new window.CustomEvent("profile:section:loaded"));
    await settle();
    assert.equal($(window, "[data-syl-toast-text]").textContent, "restored");
});

test("a copy started from an older revision is NOT written over newer server data", async () => {
    const { window, calls } = makeWindow({
        revision: 5,
        local: { [KEY_INFO]: { data: { title: "Köhnə" }, revision: 3, at: Date.now() } },
    });
    await settle();
    assert.equal(calls.length, 0);
    assert.equal($(window, "[data-field='title']").value, "Server");
    assert.equal(stored(window), null);
    assert.equal($(window, "[data-syl-toast-text]").textContent, "dropped");
});

test("a copy that the server already has (the answer was lost) is removed silently", async () => {
    const { window, calls } = makeWindow({
        revision: 5,
        title: "Eyni",
        local: { [KEY_INFO]: { data: { title: "Eyni" }, revision: 3, at: Date.now() } },
    });
    await settle();
    assert.equal(calls.length, 0);
    assert.equal(stored(window), null);
    assert.equal($(window, "[data-syl-toast-text]").textContent, "");
});

test("copies of another user or another version are left alone", async () => {
    const other = "syl-draft:u8:v1:info";
    const { window, calls } = makeWindow({
        local: { [other]: { data: { title: "Başqası" }, revision: 3, at: Date.now() } },
    });
    await settle();
    assert.equal(calls.length, 0);
    assert.ok(window.localStorage.getItem(other));
});

/* QA 2026-12-09 (Playwright lie-fi): göndərişin cavabı itdi, amma server onu YAZDI (revizya +1). Növbəti göndəriş 409
   alırdı → «toqquşma»; yenidən açılanda son düzəliş «köhnə revizya» sayılıb silinirdi. */
test("lost answer, then the next save gets 409: it is recognised as our own write — no «conflict», the section reloads", async () => {
    const { window, calls, reloads } = makeWindow();
    await settle();
    type(window, "Bir");
    saveNow(window);
    await settle();
    calls[0].reject(new TypeError("Failed to fetch")); // server yazdı, cavab itdi
    await settle();
    assert.deepEqual(stored(window).sent, { data: { title: "Bir" }, revision: 3 });
    type(window, "Bir iki");
    window.dispatchEvent(new window.Event("online"));
    await settle();
    const last = calls[calls.length - 1];
    const error = new Error("HTTP 409");
    error.status = 409;
    last.reject(error);
    await settle();
    assert.notEqual(state(window), "conflict");
    assert.equal(reloads.length, 1, "the section is reloaded to compare with the server");
    assert.deepEqual(stored(window).data, { title: "Bir iki" }, "the latest edit is still kept");
});

test("reopened after a lost answer: server = our lost write at revision+1 → the latest edit is sent on top of it", async () => {
    const { window, calls } = makeWindow({
        revision: 4,
        title: "Bir",
        local: {
            [KEY_INFO]: {
                data: { title: "Bir iki" },
                revision: 3,
                at: Date.now(),
                sent: { data: { title: "Bir" }, revision: 3 },
            },
        },
    });
    await settle();
    assert.equal(calls.length, 1, "not dropped as «older revision»");
    assert.deepEqual(plain(calls[0].options.data), { section: "info", data: { title: "Bir iki" }, revision: 4 });
    assert.equal($(window, "[data-syl-toast-text]").textContent, "");
});

test("someone else's change at revision+1 (not our lost write) is still protected", async () => {
    const { window, calls } = makeWindow({
        revision: 4,
        title: "Başqa cihaz",
        local: {
            [KEY_INFO]: {
                data: { title: "Bir iki" },
                revision: 3,
                at: Date.now(),
                sent: { data: { title: "Bir" }, revision: 3 },
            },
        },
    });
    await settle();
    assert.equal(calls.length, 0);
    assert.equal($(window, "[data-field='title']").value, "Başqa cihaz");
    assert.equal($(window, "[data-syl-toast-text]").textContent, "dropped");
});
