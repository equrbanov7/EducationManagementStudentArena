/* «IP blokları» (sahib 2026-12-15): «Bloku aç» prod-da 400 alırdı — sahəsiz FormData-nı Daphne qatı rədd edir
   (bax core_http_empty_formdata.test.js). Yoxlanır: revoke gövdəsiz POST-dur; blok yaratma və avtomatik blokun
   açılışı sahələri ötürür; təsdiq verilməsə sorğu getmir. Fayl OLDUĞU KİMİ icra olunur. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const SOURCE = fs.readFileSync(path.join(ROOT, "apps/accounts/static/accounts/js/monitoring/ip_blocks.js"), "utf8");
const API = "/api/superadmin/monitoring/ip-blocks/";
const DATA = {
    manual: [{ id: 7, network: "203.0.113.7", reason: "skan", created_at: "2026-12-15T10:00:00Z", active: true }],
    auto: [{ ip: "203.0.113.9", reason: "skan", level: 1, seconds_left: 600 }],
    attackers: [], history: [], shield: {},
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function load(confirmed) {
    const dom = new JSDOM(
        `<!doctype html><body><div data-profile-section-panel="ip-blocks"><div id="ipb-root" data-api-base="${API}" data-csrf="tok">` +
        '<form id="ipb-form"><input name="target"><input name="reason"><label><input type="radio" name="duration" value="1h" checked> 1 saat</label>' +
        '<p id="ipb-myip"></p><button type="submit">Blokla</button></form><p id="ipb-error" hidden></p><div id="ipb-body"></div></div>' +
        '<script id="ipb-i18n" type="application/json">{}</script></div></body>',
        { runScripts: "outside-only", url: "http://localhost/accounts/profile/" }
    );
    const w = dom.window;
    const posts = [];
    w.fetch = (url, init) => {
        if (init && init.method === "POST") posts.push({ url, body: init.body, csrf: init.headers["X-CSRFToken"] });
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ status: "ok", data: DATA }) });
    };
    w.EMSConfirm = { open: () => Promise.resolve(confirmed) };
    w.EMSReady = (fn) => fn();
    w.eval(SOURCE);
    await settle();
    return { w, posts, click: (selector) => w.document.querySelector(selector).click() };
}

test("«Bloku aç» gövdəsiz POST göndərir (boş FormData YOX)", async () => {
    const page = await load(true);
    page.click("[data-ipb-revoke]");
    await settle();
    assert.equal(page.posts.length, 1);
    assert.equal(page.posts[0].url, `${API}7/revoke/`);
    assert.equal(page.posts[0].body, undefined);
    assert.equal(page.posts[0].csrf, "tok");
});

test("avtomatik blokun açılışı IP-ni ötürür", async () => {
    const page = await load(true);
    page.click("[data-ipb-unblock]");
    await settle();
    assert.equal(page.posts[0].url, `${API}auto/unblock/`);
    assert.equal(page.posts[0].body.get("ip"), "203.0.113.9");
});

test("yeni blok bütün sahələri göndərir", async () => {
    const page = await load(true);
    const form = page.w.document.getElementById("ipb-form");
    form.elements.target.value = "203.0.113.8";
    form.elements.reason.value = "parol təxmini";
    form.dispatchEvent(new page.w.Event("submit", { bubbles: true, cancelable: true }));
    await settle();
    assert.equal(page.posts[0].url, `${API}create/`);
    assert.deepEqual(["target", "reason", "duration"].map((k) => page.posts[0].body.get(k)), ["203.0.113.8", "parol təxmini", "1h"]);
});

test("təsdiq verilməsə heç nə göndərilmir", async () => {
    const page = await load(false);
    page.click("[data-ipb-revoke]");
    await settle();
    assert.equal(page.posts.length, 0);
});
