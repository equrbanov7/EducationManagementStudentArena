/* ═══════════════════════════════════════════════════════════════════════════
   «Mənim elektron imzam» və «Elektron imza mərkəzi» formaları (apps/digital_signatures/static/…/js):
   serverə nə gedir, yanlış imza parolundan sonra təsdiqin təkrar istənilməməsi, ləğv formasının məlumatı.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const STATIC = path.resolve(__dirname, "..", "..", "apps/digital_signatures/static/digital_signatures/js");
const read = (name) => fs.readFileSync(path.join(STATIC, name), "utf8");
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function load(html, script, reply) {
    const { window } = new JSDOM(html, { runScripts: "outside-only", url: "http://127.0.0.1/accounts/profile/" });
    const calls = [];
    window.EMSCore = {
        offlineMessage: () => "",
        fetchJSON: (url, options) => {
            calls.push({ url: url, data: JSON.parse(JSON.stringify(options.data)) });
            return Promise.resolve().then(() => reply(url));
        },
    };
    window.EMSDelegate = {
        on: (type, selector, handler) => window.document.addEventListener(type, (event) => {
            const node = event.target.closest(selector);
            if (node) { handler(event, node); }
        }),
    };
    window.EMSReady = (run) => run();
    window.EMSOverlay = { open: () => {}, close: () => {} };
    window.eval(read("esign_common.js"));
    return { window, calls, start: () => window.eval(read(script)) };
}

const send = (window, form) => {
    form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    return settle();
};

const SAMPLE = `<div data-esign-root data-msg-wrong="yanlış" data-msg-same="fərqli olsun" data-msg-required="doldurun"
  data-msg-generic="alınmadı"><div data-esign-dialog="sample" data-start-url="/start" data-finish-url="/finish"><form>
  <p data-ems-form-error hidden></p><input data-esign-field="signature"><input data-esign-field="account">
  <input data-esign-field="code"><button type="submit">İmzala</button></form></div></div>`;

test("imza parolu serverə getmir; yanlış paroldan sonra hesab təsdiqi təkrar istənilmir", async () => {
    const { window, calls, start } = load(SAMPLE, "my_esign.js", (url) => {
        if (url === "/start") { return { prepared: { transaction: "t1" } }; }
        throw Object.assign(new Error("409"), { payload: { errors: { __all__: ["Vaxt keçib."] } } });
    });
    window.EMSPersonalSign = {
        isSupported: () => true,
        sign: async ({ password }) => {
            if (password !== "düz imza parolu") { throw Object.assign(new Error("x"), { code: "wrong_password" }); }
            return { signature: "c2ln" };
        },
    };
    start();
    const form = window.document.querySelector("form");
    const error = form.querySelector("[data-ems-form-error]");
    const [signature, account, code] = form.querySelectorAll("input");

    await send(window, form);
    assert.equal(error.textContent, "doldurun");
    signature.value = account.value = "eyni";
    code.value = "123456";
    await send(window, form);
    assert.equal(error.textContent, "fərqli olsun");
    assert.equal(calls.length, 0);

    signature.value = "səhv parol";
    account.value = "hesab";
    await send(window, form);
    assert.equal(error.textContent, "yanlış");
    signature.value = "düz imza parolu";
    await send(window, form);
    assert.equal(error.textContent, "Vaxt keçib.");
    assert.equal(form.querySelector("button").disabled, false);
    assert.deepEqual(calls, [
        { url: "/start", data: { password: "hesab", code: "123456" } },
        { url: "/finish", data: { transaction: "t1", signature: "c2ln" } },
    ]);
});

const CENTRE = `<div data-esign-centre data-msg-cause="səbəbi seçin" data-msg-generic="alınmadı">
  <button data-esign-open="d" data-url="/revoke" data-who="Aysel" data-cause="" data-date="2026-12-01"></button>
  <div class="ems-overlay" id="d"><form><p data-ems-form-error hidden></p><p data-esign-who></p>
  <input type="radio" name="esign_cause" value="left"><input type="radio" name="esign_cause" value="misuse">
  <div data-esign-misuse hidden><input type="date" data-esign-field="compromised_from"></div>
  <textarea data-ems-reason-field></textarea><button type="submit">Ləğv et</button></form></div></div>`;

test("ləğv: səbəb seçilməlidir, tarix yalnız təhlükəli halda göndərilir", async () => {
    const { window, calls, start } = load(CENTRE, "esign_centre.js", () => { throw new Error("dayan"); });
    start();
    const doc = window.document;
    const form = doc.querySelector("form");
    const [left, misuse] = form.querySelectorAll('[name="esign_cause"]');
    doc.querySelector("[data-esign-open]").click();
    assert.equal(doc.querySelector("[data-esign-who]").textContent, "Aysel");
    form.querySelector("textarea").value = "işdən çıxıb";
    await send(window, form);
    assert.equal(form.querySelector("[data-ems-form-error]").textContent, "səbəbi seçin");
    assert.equal(calls.length, 0);

    left.click();
    assert.equal(form.querySelector("[data-esign-misuse]").hidden, true);
    await send(window, form);
    misuse.click();
    assert.equal(form.querySelector("[data-esign-misuse]").hidden, false);
    await send(window, form);
    assert.deepEqual(calls.map((call) => call.data), [
        { reason: "işdən çıxıb", cause: "left", compromised_from: "" },
        { reason: "işdən çıxıb", cause: "misuse", compromised_from: "2026-12-01" },
    ]);
});
