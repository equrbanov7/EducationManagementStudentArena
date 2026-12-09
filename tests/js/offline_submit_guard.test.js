/* ═══════════════════════════════════════════════════════════════════════════
   İnternet kəsiləndə tam səhifə POST-u brauzerin xəta səhifəsinə göndərilmir (sahib 2026-12-09).

   core/session_keepalive.js (capture `submit`):
   * `navigator.onLine === false` — göndəriş dayanır, «İnternet bağlantısı yoxdur …» toast-ı, forma `ems:offline-blocked`
     alır (qaralama dərhal yazılır); sessiya «bitib» sayılmır.
   * `data-ems-session-skip` / `data-ems-offline-own` (öz oflayn axını olan forma) — toxunulmur.
   * Uzun fasilədən sonra yoxlama pingi şəbəkə xətası verdisə — eyni oflayn mesajı, forma təkrar göndərilmir;
     ping uğurludursa forma əvvəlki kimi təkrar göndərilir.
   core/http.js `EMSCore.fetchJSON`: oflayn / `TypeError` → xətada `offline = true`; HTTP xətası və AbortError dəyişmir.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const SESSION = read("static/js/core/session_keepalive.js");
const HTTP = read("static/js/core/http.js");

function load({ online = true, form = 'method="post" action="/x/"', fetchImpl } = {}) {
    const html =
        "<!doctype html><html><body>" +
        '<div id="ems-session" hidden data-ems-session data-ping-url="/ping/" data-login-url="/login/" data-heartbeat="600"' +
        ' data-presence="60" data-msg-expired="expired" data-msg-offline="no internet — press again later">' +
        '<p data-ems-session-text></p><a data-ems-session-login href="/login/">in</a></div>' +
        '<div hidden data-ems-draft-i18n data-msg-offline-request="offline request"></div>' +
        `<form ${form}><textarea name="body">long text</textarea><button type="submit">go</button></form>` +
        "</body></html>";
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/x/", virtualConsole: new VirtualConsole() });
    const { window } = dom;
    let isOnline = online;
    Object.defineProperty(window.navigator, "onLine", { get: () => isOnline, configurable: true });
    const toasts = [];
    window.EMSToast = { show: (text, level) => toasts.push({ text, level }) };
    const pings = [];
    window.fetch = (url, options) => {
        pings.push(url);
        return fetchImpl ? fetchImpl(url, options) : Promise.resolve({ status: 200, ok: true, redirected: false, json: () => Promise.resolve({ authenticated: true, csrf_token: "t2" }) });
    };
    window.eval(SESSION);
    const formEl = window.document.querySelector("form");
    const reached = [];
    formEl.addEventListener("submit", (event) => {
        reached.push(event);
        event.preventDefault(); // jsdom-da naviqasiya yoxdur; «forma göndərildi» = bu dinləyiciyə çatdı
    });
    const blocked = [];
    formEl.addEventListener("ems:offline-blocked", () => blocked.push(1));
    return {
        window,
        form: formEl,
        toasts,
        pings,
        reached,
        blocked,
        setOnline: (value) => (isOnline = value),
    };
}

function submit(ctx) {
    const event = new ctx.window.Event("submit", { bubbles: true, cancelable: true });
    ctx.form.dispatchEvent(event);
    return event;
}

const settle = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

test("offline: a POST form is not sent; plain message in a toast; the data stays on the page", () => {
    const ctx = load({ online: false });
    const event = submit(ctx);
    assert.equal(event.defaultPrevented, true, "the browser does not navigate to an error page");
    assert.equal(ctx.reached.length, 0, "page handlers do not run either");
    assert.deepEqual(ctx.toasts, [{ text: "no internet — press again later", level: "warning" }]);
    assert.equal(ctx.blocked.length, 1, "the form is told so its draft is written immediately");
    assert.equal(ctx.form.querySelector("textarea").value, "long text");
    assert.equal(ctx.window.document.getElementById("ems-session").hidden, true, "no «session expired» dialog");
    assert.equal(ctx.window.EMSSession.isExpired(), false);
    assert.equal(ctx.window.EMSSession.isOffline(), true);
    ctx.window.close();
});

test("back online: the same button works again", () => {
    const ctx = load({ online: false });
    submit(ctx);
    ctx.setOnline(true);
    const event = submit(ctx);
    assert.equal(ctx.reached.length, 1);
    assert.equal(event.defaultPrevented, true); // test dinləyicisi
    ctx.window.close();
});

test("`data-ems-session-skip`, `data-ems-offline-own` and GET forms are left alone", () => {
    for (const form of ['method="post" data-ems-session-skip', 'method="post" data-ems-offline-own', 'method="get"']) {
        const ctx = load({ online: false, form });
        submit(ctx);
        assert.equal(ctx.reached.length, 1, form);
        assert.equal(ctx.toasts.length, 0, form);
        ctx.window.close();
    }
});

test("after a long pause the check ping fails with a network error → offline message, no resubmit, not «expired»", async () => {
    const ctx = load({ fetchImpl: () => Promise.reject(new TypeError("Failed to fetch")) });
    const realNow = ctx.window.Date.now();
    ctx.window.Date.now = () => realNow + 10 * 60 * 1000; // yuxu rejimindən sonra (presence/2 keçib)
    const event = submit(ctx);
    assert.equal(event.defaultPrevented, true);
    await settle();
    assert.equal(ctx.pings.length, 1, "connectivity probe sent");
    assert.equal(ctx.reached.length, 0, "the POST is not fired into a dead network");
    assert.equal(ctx.toasts.length, 1);
    assert.equal(ctx.window.EMSSession.isExpired(), false);
    assert.equal(ctx.window.document.getElementById("ems-session").hidden, true);
    ctx.window.close();
});

test("after a long pause with a working connection the form is still resubmitted (unchanged behaviour)", async () => {
    const ctx = load();
    let resubmitted = 0;
    ctx.form.requestSubmit = () => {
        resubmitted += 1;
        submit(ctx);
    };
    const realNow = ctx.window.Date.now();
    ctx.window.Date.now = () => realNow + 10 * 60 * 1000;
    submit(ctx);
    await settle();
    assert.equal(resubmitted, 1);
    assert.equal(ctx.reached.length, 1);
    assert.equal(ctx.toasts.length, 0);
    ctx.window.close();
});

/* ── core/http.js ─────────────────────────────────────────────────────────── */

function loadHttp({ online = true, fetchImpl } = {}) {
    const dom = new JSDOM(
        '<!doctype html><html><body><div hidden data-ems-draft-i18n data-msg-offline-request="offline request"></div></body></html>',
        { runScripts: "outside-only", url: "http://localhost/x/" }
    );
    const w = dom.window;
    Object.defineProperty(w.navigator, "onLine", { value: online, configurable: true });
    const calls = [];
    w.fetch = (url, init) => {
        calls.push(url);
        return fetchImpl(w);
    };
    w.EMSCore = { getCsrfToken: () => "tok" };
    const toasts = [];
    w.EMSToast = { show: (text, level) => toasts.push({ text, level }) };
    w.eval(HTTP);
    return { w, calls, toasts };
}

test("fetchJSON offline: rejects at once with `offline = true` and sends nothing", async () => {
    const { w, calls } = loadHttp({ online: false, fetchImpl: () => assert.fail("must not fetch") });
    await assert.rejects(w.EMSCore.fetchJSON("/api/", { method: "POST", data: { a: 1 } }), (err) => {
        assert.equal(err.offline, true);
        assert.equal(err.name, "TypeError", "same shape as a real network failure");
        assert.equal(w.EMSCore.isOffline(err), true);
        return true;
    });
    assert.equal(calls.length, 0);
    w.close();
});

test("fetchJSON network failure (TypeError) carries `offline = true`; the original error object is kept", async () => {
    let thrown;
    const { w } = loadHttp({ fetchImpl: (win) => Promise.reject((thrown = new win.TypeError("Failed to fetch"))) });
    await assert.rejects(w.EMSCore.fetchJSON("/api/"), (err) => {
        assert.equal(err, thrown);
        assert.equal(err.offline, true);
        return true;
    });
    w.close();
});

test("fetchJSON: AbortError and HTTP errors keep their old shape (no offline flag)", async () => {
    const abort = loadHttp({ fetchImpl: (win) => Promise.reject(new win.DOMException("aborted", "AbortError")) });
    await assert.rejects(abort.w.EMSCore.fetchJSON("/api/"), (err) => {
        assert.equal(err.name, "AbortError");
        assert.equal(err.offline, undefined);
        return true;
    });
    abort.w.close();

    const http = loadHttp({ fetchImpl: () => Promise.resolve({ ok: false, status: 500, text: () => Promise.resolve('{"error":"x"}') }) });
    await assert.rejects(http.w.EMSCore.fetchJSON("/api/"), (err) => {
        assert.equal(err.status, 500);
        assert.equal(err.payload.error, "x");
        assert.equal(err.offline, undefined);
        return true;
    });
    http.w.close();
});

test("EMSCore.offlineMessage / notifyOffline read the localized text from the page", () => {
    const { w, toasts } = loadHttp({ fetchImpl: () => Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve("") }) });
    assert.equal(w.EMSCore.offlineMessage(), "offline request");
    assert.equal(w.EMSCore.notifyOffline(), true);
    assert.deepEqual(toasts, [{ text: "offline request", level: "warning" }]);
    w.close();
});
