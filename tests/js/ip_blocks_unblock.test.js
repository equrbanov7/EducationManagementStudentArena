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
// 2026-12-22: əl ilə bloklar + avtomatik blok tarixçəsi vahid, süzülən «Bloklar» siyahısına keçdi (ip_blocks_filters.js).
const FILTERS = fs.readFileSync(path.join(ROOT, "apps/accounts/static/accounts/js/monitoring/ip_blocks_filters.js"), "utf8");
const API = "/api/superadmin/monitoring/ip-blocks/";
const DATA = {
    manual: [{ id: 7, network: "203.0.113.7", reason: "skan", created_at: "2026-12-15T10:00:00Z", active: true }],
    auto: [{ ip: "203.0.113.9", reason: "skan", level: 1, seconds_left: 600 }],
    auto_history: [{ ip: "182.10.97.57", reason: "IP 15 dəqiqəlik avtomatik bloklandı", count: 1, last_seen: "2026-12-16T18:19:00Z", blocked: false }],
    attackers: [], history: [], shield: {},
};
const SEARCH = {
    blocks: {
        items: [
            { kind: "manual", id: 7, ip: "203.0.113.7", reason: "skan", when: "2026-12-15T10:00:00Z", active: true },
            { kind: "auto", ip: "182.10.97.57", reason: "IP 15 dəqiqəlik avtomatik bloklandı", hits: 1, when: "2026-12-16T18:19:00Z", active: false },
        ],
        total: 2, page: 1, pages: 1,
    },
    risky: { items: [], total: 0, page: 1, pages: 1 },
    actions: {},
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function load(confirmed) {
    const dom = new JSDOM(
        `<!doctype html><body><div data-profile-section-panel="ip-blocks"><div id="ipb-root" data-api-base="${API}" data-csrf="tok">` +
        '<form id="ipb-form"><input name="target"><input name="reason"><label><input type="radio" name="duration" value="1h" checked> 1 saat</label>' +
        '<p id="ipb-myip"></p><button type="submit">Blokla</button></form><p id="ipb-error" hidden></p><div id="ipb-body"></div>' +
        '<form id="ipb-filters"><input name="q"><input type="radio" name="period" value="7d" checked></form>' +
        '<div id="ipb-filtered"><div data-ipb-blocks></div><span data-ipb-blocks-total></span><div data-ipb-blocks-pager></div>' +
        '<div data-ipb-risky></div><span data-ipb-risky-total></span><div data-ipb-risky-pager></div></div></div>' +
        '<script id="ipb-i18n" type="application/json">{}</script></div></body>',
        { runScripts: "outside-only", url: "http://localhost/accounts/profile/" }
    );
    const w = dom.window;
    const posts = [];
    w.fetch = (url, init) => {
        if (init && init.method === "POST") posts.push({ url, body: init.body, csrf: init.headers["X-CSRFToken"] });
        const data = String(url).includes("search/") ? SEARCH : DATA;
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ status: "ok", data }) });
    };
    w.EMSConfirm = { open: () => Promise.resolve(confirmed) };
    w.EMSReady = (fn) => fn();
    w.eval(SOURCE);
    w.eval(FILTERS);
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

test("bitmiş avtomatik blok tarixçədə görünür və yenidən bloklamaq üçün formaya düşür", async () => {
    const page = await load(true);
    const row = page.w.document.querySelector('tr[data-ipb-detail="182.10.97.57"]');
    assert.match(row.textContent, /15 dəqiqəlik avtomatik bloklandı/);
    assert.match(row.textContent, /notActive/);
    page.w.HTMLElement.prototype.scrollIntoView = function () {};
    row.querySelector("[data-ipb-fill]").click();
    assert.equal(page.w.document.querySelector('[name="target"]').value, "182.10.97.57");
});
