/* QA 2026-12-09: sessiya bitəndə AJAX POST girişə 302 alır, fetch onu izləyib giriş səhifəsinin HTML-ini 200 ilə
   qaytarırdı — jurnal «Yadda saxlanılmadı» deyirdi, sessiya pəncərəsi açılmırdı. İndi EMSCore.fetchJSON bunu
   401 `{session_expired: true}` xətası kimi atır və `EMSSession.expired()` çağırır. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const HTTP = fs.readFileSync(path.join(ROOT, "static/js/core/http.js"), "utf8");

function load(t, response, body = "") {
    const dom = new JSDOM(`<!doctype html><html><body>${body}</body></html>`, {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    const w = dom.window;
    t.after(() => w.close());
    const expired = [];
    w.EMSSession = { expired: () => expired.push(1) };
    w.fetch = () => Promise.resolve(response);
    w.EMSCore = { getCsrfToken: () => "tok" };
    w.eval(HTTP);
    return { w, expired };
}

const html = (url, text = "<html>login</html>") => ({
    ok: true,
    status: 200,
    redirected: true,
    url,
    headers: { get: () => "text/html" },
    text: () => Promise.resolve(text),
});

test("a POST redirected to the login page becomes a 401 session_expired error and opens the session dialog", async (t) => {
    const { w, expired } = load(t, html("http://localhost/accounts/login/?next=/jurnal/o1/autosave/"));
    await assert.rejects(w.EMSCore.fetchJSON("/jurnal/o1/autosave/", { method: "POST", data: { a: 1 } }), (error) => {
        assert.equal(error.status, 401);
        assert.equal(error.payload.session_expired, true);
        assert.equal(error.offline, undefined, "not confused with «no internet»");
        return true;
    });
    assert.equal(expired.length, 1);
});

test("the login URL comes from [data-ems-session] when present", async (t) => {
    const { w } = load(
        t,
        html("http://localhost/giris/?next=/x/"),
        '<div data-ems-session data-login-url="/giris/"></div>'
    );
    await assert.rejects(w.EMSCore.fetchJSON("/x/", { method: "POST", data: {} }), (error) => error.status === 401);
});

test("an ordinary redirect (not to login) is left alone", async (t) => {
    const { w, expired } = load(t, html("http://localhost/jurnal/o1/", "ok"));
    const payload = await w.EMSCore.fetchJSON("/jurnal/o1/x/", { method: "POST", data: {} });
    assert.equal(payload, "ok");
    assert.equal(expired.length, 0);
});

test("a JSON answer after a redirect is not treated as a login page", async (t) => {
    const { w } = load(t, html("http://localhost/accounts/login/done/", '{"ok": true}'));
    const payload = await w.EMSCore.fetchJSON("/x/", { method: "POST", data: {} });
    assert.equal(payload.ok, true);
});
