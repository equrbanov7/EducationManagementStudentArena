/* ═══════════════════════════════════════════════════════════════════════════
   Sorğu forması — internet kəsiləndə cavablar itmir (sahib 2026-12-09).

   * Cavabların cihazdakı nüsxəsi (localStorage) — şəxsli və anonim sorğuda; anonimdə serverə heç nə getmir.
   * Server qaralaması yazılmırsa status «İnternet yoxdur …», `online` → təkrar göndərilir.
   * Bərpa: yalnız serverdəki dəyəri nüsxənin `base`-inə bərabər olan sahələr (sonradan dəyişən toxunulmaz).
   * Göndəriş offline / bağlantısız saxlanılır (mətn çıxır, cavablar səhifədə qalır); bağlantı varsa əsl göndəriş.
   * «Təşəkkür» səhifəsi nüsxəni silir.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + survey_form + respond / respond_done).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const INIT = read("static/js/ems_ajax_init.js");
const FORM = read("apps/surveys/static/surveys/js/survey_form.js");
const RESPOND = read("apps/surveys/static/surveys/js/respond.js");
const DONE = read("apps/surveys/static/surveys/js/respond_done.js");

const KEY = "ems-survey-s1-u7";
const URL_TAKE = "http://localhost/surveys/s1/";

function page({ named, text = "", serverRadio = "" }) {
    const radios = ["1", "2", "3"]
        .map((v) => `<input type="radio" name="q_r" value="${v}"${v === serverRadio ? " checked" : ""}>`)
        .join("");
    return (
        '<!doctype html><html><body><div class="svf">' +
        '<span data-svr-status></span><progress data-svr-progress-bar></progress><span data-svr-progress-label></span>' +
        '<form method="post" data-svy-form data-svr-form novalidate' +
        ` data-draft-url="${named ? "/surveys/s1/draft/" : ""}" data-storage-key="${KEY}"` +
        ' data-label-saved="saved" data-label-local="local" data-label-offline="offline-status"' +
        ' data-label-restored="restored" data-label-required="req">' +
        `<fieldset data-svr-q data-kind="text"><textarea name="q_t">${text}</textarea><p data-svr-error hidden></p></fieldset>` +
        `<fieldset data-svr-q data-kind="single">${radios}<p data-svr-error hidden></p></fieldset>` +
        '<fieldset data-svr-q data-kind="multi"><input type="checkbox" name="q_m" value="a">' +
        '<input type="checkbox" name="q_m" value="b"><p data-svr-error hidden></p></fieldset>' +
        '<div class="svf-submit"><p data-svr-offline hidden>offline-submit</p>' +
        '<button type="submit" data-svy-submit>send</button></div>' +
        "</form></div></body></html>"
    );
}

const opened = [];
test.afterEach(() => {
    while (opened.length) opened.pop().close();
});

function makeWindow({ named = false, online = true, local, session, text, serverRadio, ping } = {}) {
    const virtualConsole = new VirtualConsole(); // «form submission not implemented» səsini susdur
    const dom = new JSDOM(page({ named, text, serverRadio }), { runScripts: "outside-only", url: URL_TAKE, virtualConsole });
    const { window } = dom;
    opened.push(window);
    Object.defineProperty(window.navigator, "onLine", { value: online, configurable: true, writable: true });
    if (local) window.localStorage.setItem(KEY, JSON.stringify(local));
    if (session) window.sessionStorage.setItem(KEY, JSON.stringify(session));
    const calls = [];
    window.EMSCore = {
        fetchJSON: (url, options) =>
            new Promise((resolve, reject) => {
                calls.push({ url, options, resolve, reject });
            }),
    };
    const pings = [];
    window.fetch = (url, options) => {
        pings.push({ url, method: options && options.method });
        return ping ? ping() : Promise.resolve({ status: 405 });
    };
    window.eval(INIT);
    window.eval(FORM);
    window.eval(RESPOND);
    return { window, calls, pings };
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const $ = (window, selector) => window.document.querySelector(selector);
const stored = (window) => JSON.parse(window.localStorage.getItem(KEY) || "null");
const plain = (value) => JSON.parse(JSON.stringify(value));

function typeText(window, value) {
    const area = $(window, "[name='q_t']");
    area.value = value;
    area.dispatchEvent(new window.Event("input", { bubbles: true }));
}

function submit(window) {
    const event = new window.Event("submit", { bubbles: true, cancelable: true });
    $(window, "form").dispatchEvent(event);
    return event;
}

test("named survey: a failed draft save says «offline», keeps a device copy and is retried when back online", async () => {
    const { window, calls } = makeWindow({ named: true });
    await settle();
    typeText(window, "Cavabım");
    assert.deepEqual(stored(window).data, { q_t: "Cavabım", q_m: [] });
    await settle(1300);
    assert.equal(calls.length, 1);
    calls[0].reject(new TypeError("Failed to fetch"));
    await settle();
    const status = $(window, "[data-svr-status]");
    assert.equal(status.textContent, "offline-status");
    assert.ok(status.classList.contains("is-offline"));

    window.dispatchEvent(new window.Event("online"));
    await settle();
    assert.equal(calls.length, 2, "retried as soon as the connection is back");
    assert.deepEqual(plain(calls[1].options.data), { data: { q_t: "Cavabım", q_m: [] } });
    calls[1].resolve({ ok: true, saved_at: "10:05" });
    await settle();
    assert.equal(status.textContent, "saved · 10:05");
    assert.deepEqual(stored(window).base, { q_t: "Cavabım", q_m: [] }, "the server now has it");
});

test("named survey offline: no request is attempted, the status says offline", async () => {
    const { window, calls } = makeWindow({ named: true, online: false });
    await settle();
    typeText(window, "Yol");
    await settle(1300);
    assert.equal(calls.length, 0);
    assert.equal($(window, "[data-svr-status]").textContent, "offline-status");
    assert.equal(stored(window).data.q_t, "Yol");
});

test("anonymous survey: answers go only to this device (localStorage), never to the server", async () => {
    const { window, calls } = makeWindow();
    await settle();
    typeText(window, "Gizli");
    $(window, "[name='q_r'][value='2']").click();
    await settle(1300);
    assert.equal(calls.length, 0);
    assert.deepEqual(stored(window).data, { q_t: "Gizli", q_r: "2", q_m: [] });
    assert.equal(window.sessionStorage.getItem(KEY), null);
    assert.equal($(window, "[data-svr-status]").textContent, "local");
});

test("anonymous survey: the device copy is restored after the tab was closed", async () => {
    const { window, calls } = makeWindow({
        local: { data: { q_t: "Əvvəlki", q_r: "3", q_m: ["b"] }, base: {}, at: Date.now() },
    });
    await settle();
    assert.equal($(window, "[name='q_t']").value, "Əvvəlki");
    assert.equal($(window, "[name='q_r'][value='3']").checked, true);
    assert.equal($(window, "[name='q_m'][value='b']").checked, true);
    assert.equal($(window, "[data-svr-status]").textContent, "restored");
    await settle(1300);
    assert.equal(calls.length, 0, "anonymous — still nothing sent");
});

test("an old tab-only (sessionStorage) anonymous draft is taken over once", async () => {
    const { window } = makeWindow({ session: { q_t: "Köhnə tab" } });
    await settle();
    assert.equal($(window, "[name='q_t']").value, "Köhnə tab");
    assert.equal(window.sessionStorage.getItem(KEY), null);
    assert.equal(stored(window).data.q_t, "Köhnə tab");
});

test("named survey: a field changed on the server since the copy began is NOT overwritten; untouched ones are restored", async () => {
    const { window, calls } = makeWindow({
        named: true,
        text: "Başqa cihazdan",
        local: { data: { q_t: "Bu cihazdan", q_r: "2", q_m: [] }, base: { q_t: "Köhnə", q_m: [] }, at: Date.now() },
    });
    await settle();
    assert.equal($(window, "[name='q_t']").value, "Başqa cihazdan");
    assert.equal($(window, "[name='q_r'][value='2']").checked, true);
    await settle(1300);
    assert.equal(calls.length, 1, "the restored answers are saved to the server");
    assert.deepEqual(plain(calls[0].options.data), { data: { q_t: "Başqa cihazdan", q_r: "2", q_m: [] } });
});

test("an expired device copy is dropped", async () => {
    const { window } = makeWindow({
        local: { data: { q_t: "Çox köhnə" }, base: {}, at: Date.now() - 30 * 24 * 3600 * 1000 },
    });
    await settle();
    assert.equal($(window, "[name='q_t']").value, "");
    assert.equal(stored(window), null);
});

test("submit offline: held, message shown, button usable again, answers stay on the page and device", async () => {
    const { window, pings } = makeWindow({ online: false });
    await settle();
    typeText(window, "Göndərilməli");
    const event = submit(window);
    await settle();
    assert.equal(event.defaultPrevented, true);
    assert.equal(pings.length, 0, "navigator.onLine=false is enough");
    assert.equal($(window, "[data-svr-offline]").hidden, false);
    assert.equal($(window, "[data-svy-submit]").disabled, false);
    assert.equal($(window, "form").getAttribute("data-svy-sending"), null);
    assert.equal($(window, "[name='q_t']").value, "Göndərilməli");
    assert.equal(stored(window).data.q_t, "Göndərilməli");

    window.dispatchEvent(new window.Event("online"));
    await settle();
    assert.equal($(window, "[data-svr-offline]").hidden, true, "the message goes away once back online");
});

test("submit with Wi-Fi but no internet: the check fails and the POST is held", async () => {
    const { window, pings } = makeWindow({ ping: () => Promise.reject(new TypeError("Failed to fetch")) });
    await settle();
    const event = submit(window);
    await settle();
    assert.equal(event.defaultPrevented, true);
    assert.equal(pings.length, 1);
    assert.equal(pings[0].method, "HEAD");
    assert.equal(pings[0].url, URL_TAKE);
    assert.equal($(window, "[data-svr-offline]").hidden, false);
});

test("submit online: after the check the same form is really submitted (once)", async () => {
    const { window, pings } = makeWindow();
    await settle();
    const seen = [];
    // Sənəd səviyyəsində, skriptlərdən SONRA — deleqasiya olunmuş işləyicilərin qərarını görür.
    window.document.addEventListener("submit", (event) => seen.push(event.defaultPrevented));
    submit(window);
    await settle();
    await settle();
    assert.equal(pings.length, 1);
    assert.deepEqual(seen, [true, false], "the held submit + the real one");
    assert.equal($(window, "[data-svr-offline]").hidden, true);
});

test("the thanks page clears the device copy (both storages)", async () => {
    const dom = new JSDOM(`<!doctype html><section data-svr-done="${KEY}"></section>`, { runScripts: "outside-only", url: URL_TAKE });
    opened.push(dom.window);
    dom.window.localStorage.setItem(KEY, "{}");
    dom.window.localStorage.setItem("other", "{}");
    dom.window.sessionStorage.setItem(KEY, "{}");
    dom.window.eval(INIT);
    dom.window.eval(DONE);
    await settle();
    assert.equal(dom.window.localStorage.getItem(KEY), null);
    assert.equal(dom.window.sessionStorage.getItem(KEY), null);
    assert.equal(dom.window.localStorage.getItem("other"), "{}");
});
