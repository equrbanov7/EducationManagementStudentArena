/* ═══════════════════════════════════════════════════════════════════════════
   core/session_keepalive.js — QA 2026-12-19 (J/B3 b, D/B6).

   * «Bitib» halı DAİMİ deyil: başqa tabda yenidən daxil olandan sonra köhnə tab özünə gəlir — POST formasından əvvəl,
     tab görünəndə server yenidən soruşulur; sessiya varsa pəncərə bağlanır, `ems:session-restored`, təzə CSRF tokeni
     yazılır və forma göndərilir.
   * Server hələ də «yoxdur» deyirsə — forma göndərilmir, pəncərə yenidən açılır; arxa fon yoxlaması isə «Bu səhifədə
     qal»dan sonra pəncərəni təkrar açmır.
   * Səbəb məlum deyilsə (200 `authenticated:false`) neytral mətn; səbəbli mətn yalnız 401 cavabındadır.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const SESSION = fs.readFileSync(path.join(ROOT, "static/js/core/session_keepalive.js"), "utf8");

const OK = { status: 200, ok: true, authenticated: true, csrf_token: "fresh" };
const GONE = { status: 200, ok: true, authenticated: false, message: "IDLE TEXT" };

function load(server) {
    const html =
        "<!doctype html><html><body>" +
        '<div id="ems-session" hidden data-ems-session data-ping-url="/ping/" data-login-url="/login/" data-heartbeat="600"' +
        ' data-presence="0" data-msg-expired="NEUTRAL" data-msg-offline="offline">' +
        '<p data-ems-session-text></p><a data-ems-session-login href="/login/">in</a>' +
        "<button data-ems-session-stay>stay</button></div>" +
        '<form method="post" action="/x/"><input type="hidden" name="csrfmiddlewaretoken" value="old">' +
        '<button type="submit">go</button></form></body></html>';
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/x/", virtualConsole: new VirtualConsole() });
    const { window } = dom;
    Object.defineProperty(window.navigator, "onLine", { get: () => true, configurable: true });
    const pings = [];
    window.fetch = (url) => {
        pings.push(url);
        const reply = server.reply;
        return Promise.resolve({
            status: reply.status,
            ok: reply.status < 400,
            redirected: false,
            json: () => Promise.resolve(reply),
        });
    };
    window.eval(SESSION);
    const form = window.document.querySelector("form");
    const reached = [];
    form.addEventListener("submit", (event) => {
        reached.push(event);
        event.preventDefault();
    });
    form.requestSubmit = () => form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    const restored = [];
    window.document.addEventListener("ems:session-restored", () => restored.push(1));
    return { window, form, pings, reached, restored, dialog: window.document.getElementById("ems-session") };
}

const settle = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));
const submit = (ctx) => ctx.form.dispatchEvent(new ctx.window.Event("submit", { bubbles: true, cancelable: true }));
const text = (ctx) => ctx.dialog.querySelector("[data-ems-session-text]").textContent;

test("logged in again in another tab: the next submit re-checks, unlocks the tab and sends the form with a fresh token", async (t) => {
    const server = { reply: GONE };
    const ctx = load(server);
    t.after(() => ctx.window.close());
    ctx.window.EMSSession.expired();
    assert.equal(ctx.dialog.hidden, false);
    server.reply = OK; // başqa tabda yenidən daxil olub
    submit(ctx);
    assert.equal(ctx.reached.length, 0, "held until the server answers");
    await settle();
    assert.equal(ctx.pings.length, 1, "the server is asked even though the tab was «expired»");
    assert.equal(ctx.window.EMSSession.isExpired(), false);
    assert.equal(ctx.dialog.hidden, true, "the dialog closes");
    assert.equal(ctx.restored.length, 1, "ems:session-restored is fired");
    assert.equal(ctx.form.querySelector("[name=csrfmiddlewaretoken]").value, "fresh");
    assert.equal(ctx.reached.length, 1, "the same form is sent");
    assert.equal(ctx.window.document.documentElement.classList.contains("ems-session-locked"), false);
});

test("still logged out: the form is held and the dialog comes back", async (t) => {
    const ctx = load({ reply: GONE });
    t.after(() => ctx.window.close());
    ctx.window.EMSSession.expired();
    ctx.dialog.querySelector("[data-ems-session-stay]").click();
    assert.equal(ctx.dialog.hidden, true);
    submit(ctx);
    await settle();
    assert.equal(ctx.reached.length, 0);
    assert.equal(ctx.dialog.hidden, false);
    assert.equal(ctx.window.EMSSession.isExpired(), true);
});

test("tab becomes visible again: an expired tab re-checks; a quiet failure does not re-open the dialog", async (t) => {
    const server = { reply: GONE };
    const ctx = load(server);
    t.after(() => ctx.window.close());
    ctx.window.EMSSession.expired();
    ctx.dialog.querySelector("[data-ems-session-stay]").click();
    Object.defineProperty(ctx.window.document, "visibilityState", { value: "visible", configurable: true });
    ctx.window.document.dispatchEvent(new ctx.window.Event("visibilitychange"));
    await settle();
    assert.equal(ctx.pings.length, 1);
    assert.equal(ctx.dialog.hidden, true, "a background re-check does not nag the user again");
    server.reply = OK;
    ctx.window.document.dispatchEvent(new ctx.window.Event("visibilitychange"));
    await settle();
    assert.equal(ctx.window.EMSSession.isExpired(), false);
    assert.equal(ctx.restored.length, 1);
});

test("EMSSession.recheck resolves true once the server knows the user again", async (t) => {
    const server = { reply: GONE };
    const ctx = load(server);
    t.after(() => ctx.window.close());
    ctx.window.EMSSession.expired();
    assert.equal(await ctx.window.EMSSession.recheck(), false);
    server.reply = OK;
    assert.equal(await ctx.window.EMSSession.recheck(), true);
});

test("D/B6: an unknown cause (no session at all) shows the NEUTRAL text, not the idle claim", async (t) => {
    const ctx = load({ reply: GONE });
    t.after(() => ctx.window.close());
    await ctx.window.EMSSession.ping(true);
    assert.equal(ctx.window.EMSSession.isExpired(), true);
    assert.equal(text(ctx), "NEUTRAL");
});

test("D/B6: the server's own 401 reason text is still shown", async (t) => {
    const ctx = load({ reply: { status: 401, session_expired: true, authenticated: false, message: "IDLE TEXT" } });
    t.after(() => ctx.window.close());
    await ctx.window.EMSSession.ping(true);
    assert.equal(text(ctx), "IDLE TEXT");
});

test("the session partial's default text is neutral (no «long inactivity» claim)", () => {
    const partial = fs.readFileSync(path.join(ROOT, "templates/partials/_session_keepalive.html"), "utf8");
    const match = partial.match(/data-msg-expired="\{% trans '([^']+)'/);
    assert.ok(match, "data-msg-expired is translated");
    assert.doesNotMatch(match[1], /Uzun müddət/);
});
