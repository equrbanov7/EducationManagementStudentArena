/* «IP blokları»: IP-yə klik → «bu ünvandan kim daxil olub» modalı (sahib 2026-12-16). Fayllar OLDUĞU KİMİ icra olunur. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (name) => fs.readFileSync(path.join(ROOT, "apps/accounts/static/accounts/js/monitoring", name), "utf8");
const API = "/api/superadmin/monitoring/ip-blocks/";
const IP = "203.0.113.9";
const LIST = {
    manual: [], auto: [], history: [], shield: {},
    attackers: [{ ip: IP, hits: 5, types: ["skan"], last_seen: "2026-12-15T10:00:00Z", blocked: false }],
};
const DETAIL = {
    ip: IP, days: 90, internal: false, blocked: false, own: false,
    accounts: { total: 1, logins: 4, hidden: 0, items: [{ username: "telebe1", full_name: "Aysel Q", role: "Tələbə", active: true, count: 4, last_seen: "2026-12-15T10:00:00Z" }] },
    attempts: { truncated: false, items: [{ typed: "<img src=x onerror=1>", matched: false, tries: 3 }] },
    events: [{ type: "Skan", hits: 5 }],
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function load(detail, ok = true) {
    const dom = new JSDOM(
        `<!doctype html><body><div data-profile-section-panel="ip-blocks"><div id="ipb-root" data-api-base="${API}" data-csrf="tok">` +
        '<form id="ipb-form"><input name="target"><input name="reason"><p id="ipb-myip"></p></form><p id="ipb-error" hidden></p>' +
        '<div id="ipb-body"></div><div class="ems-overlay" id="ipb-detail" hidden><h2 id="ipb-detail-title"></h2>' +
        '<div data-ipb-detail-body></div><button type="button" data-ipb-fill="" hidden>Blokla</button></div></div>' +
        '<script id="ipb-i18n" type="application/json">{"detailTitle":"{ip} girişlər"}</script></div></body>',
        { runScripts: "outside-only", url: "http://localhost/accounts/profile/" }
    );
    const w = dom.window;
    const urls = [];
    w.fetch = (url) => {
        urls.push(url);
        const isDetail = url.includes("detail/");
        return Promise.resolve({
            ok: isDetail ? ok : true,
            json: () => Promise.resolve(isDetail && !ok ? { detail: "xəta mətni" } : { data: isDetail ? detail : LIST }),
        });
    };
    w.EMSOverlay = {
        open: (node) => { node.hidden = false; },
        close: (node) => { node.closest(".ems-overlay").hidden = true; },
    };
    w.Element.prototype.scrollIntoView = () => {};
    w.EMSReady = (fn) => fn();
    w.eval(read("ip_blocks_detail.js"));
    w.eval(read("ip_blocks.js"));
    await settle();
    const $ = (selector) => w.document.querySelector(selector);
    return { w, urls, $, dialog: $("#ipb-detail") };
}

test("IP-yə klik hesabları göstərir, hücumçunun yazdığı ad HTML kimi icra olunmur", async () => {
    const page = await load(DETAIL);
    page.$("button.ipb-ip").click();
    await settle();
    assert.equal(page.urls[1], `${API}detail/?ip=${IP}`);
    assert.equal(page.dialog.hidden, false);
    assert.equal(page.$("#ipb-detail-title").textContent, `${IP} girişlər`);
    assert.match(page.dialog.textContent, /Aysel Q/);
    assert.match(page.dialog.textContent, /telebe1/);
    assert.match(page.dialog.textContent, /15\.12\.2026 \d{2}:\d{2}/);
    assert.equal(page.dialog.querySelector("img"), null);
    assert.match(page.dialog.textContent, /<img src=x/);
});

test("sətrin özünə klik də açır; «Blokla» düyməsi sətirdə modal açmır", async () => {
    const page = await load(DETAIL);
    page.$("tr.ipb-row td.ipb-num").click();
    await settle();
    assert.equal(page.urls.length, 2);
    page.dialog.hidden = true;
    page.$("tr.ipb-row [data-ipb-fill]").click();
    await settle();
    assert.equal(page.urls.length, 2);
    assert.equal(page.w.document.getElementById("ipb-form").elements.target.value, IP);
});

test("modaldakı «Blokla» modalı bağlayıb formanı doldurur; öz ünvanında gizlidir", async () => {
    const page = await load(DETAIL);
    page.$("button.ipb-ip").click();
    await settle();
    const block = page.dialog.querySelector("[data-ipb-fill]");
    assert.equal(block.hidden, false);
    block.click();
    assert.equal(page.dialog.hidden, true);
    assert.equal(page.w.document.getElementById("ipb-form").elements.target.value, IP);

    const own = await load({ ...DETAIL, own: true });
    own.$("button.ipb-ip").click();
    await settle();
    assert.equal(own.dialog.querySelector("[data-ipb-fill]").hidden, true);
});

test("server xətası modalda görünür", async () => {
    const page = await load(DETAIL, false);
    page.$("button.ipb-ip").click();
    await settle();
    assert.match(page.dialog.textContent, /xəta mətni/);
});
