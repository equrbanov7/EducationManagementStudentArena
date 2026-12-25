/* «İnternet kəsilib» zolağı (sahib 2026-12-25) — static/js/core/net_guard.js + templates/partials/_net_guard.html */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const GUARD = read("static/js/core/net_guard.js");
const BAR = read("templates/partials/_net_guard.html")
    .replace(/{% comment %}[\s\S]*?{% endcomment %}/g, "")
    .replace(/{% trans '([^']*)'[^%]*%}/g, "$1")
    .replace(/{% static '([^']*)' %}/g, "/static/$1")
    .replace(/{%[^%]*%}/g, "")
    .replace(/<script[\s\S]*?<\/script>|<link[^>]*>/g, "");

function load({ url = "/accounts/profile/", body = "", online = true } = {}) {
    const dom = new JSDOM(`<!doctype html><body>${body}${BAR}</body>`, {
        runScripts: "outside-only",
        url: "http://localhost" + url,
        virtualConsole: new VirtualConsole(),
    });
    const { window } = dom;
    const ctx = { window, online, reach: online, doc: window.document };
    Object.defineProperty(window.navigator, "onLine", { get: () => ctx.online, configurable: true });
    window.Element.prototype.getClientRects = () => [1];
    window.fetch = () => (ctx.reach ? Promise.resolve({}) : Promise.reject(new TypeError("Failed to fetch")));
    window.eval(GUARD);
    ctx.bar = ctx.doc.querySelector("[data-ems-net]");
    ctx.text = () => ctx.doc.querySelector("[data-net-text]").textContent;
    ctx.cut = () => {
        ctx.online = ctx.reach = false;
        window.dispatchEvent(new window.Event("offline"));
    };
    ctx.restore = async () => {
        ctx.online = ctx.reach = true;
        window.dispatchEvent(new window.Event("online"));
        await new Promise((resolve) => setTimeout(resolve, 20));
    };
    ctx.fire = (el, type) => {
        const event = new window.MouseEvent(type, { bubbles: true, cancelable: true });
        el.dispatchEvent(event);
        return event;
    };
    return ctx;
}

const panel = (name, inner = "") => `<section data-profile-section-panel="${name}">${inner}</section>`;

test("kəsiləndə zolaq dərhal çıxır, qayıdanda yaşıl olur, səhifə yenilənmir", async () => {
    const ctx = load({ body: "<form method='post'><input id='a'></form>" });
    assert.equal(ctx.bar.hidden, true);
    ctx.fire(ctx.doc.getElementById("a"), "input");
    ctx.cut();
    assert.equal(ctx.bar.hidden, false);
    assert.match(ctx.text(), /Heç nə sistemə yazılmır/);
    await ctx.restore();
    assert.ok(ctx.bar.classList.contains("is-back"));
    assert.match(ctx.text(), /düyməni yenidən basın/);
    ctx.window.close();
});

test("hər riskli yerin öz mətni var; açıq pəncərə səhifədən üstündür", () => {
    const cases = [
        [{ body: '<div id="srpCorrect"></div>' + panel("applications") }, /Bal hələ düzəldilməyib/],
        [{ body: '<div id="srpCorrect" hidden></div>' + panel("applications") }, /Müraciət və cavablar/],
        [{ url: "/exams/abc/attempt/5/check/" }, /Verdiyiniz ballar/],
        [{ url: "/exams/question-bank/3/" }, /Sual və cavablar/],
        [{ url: "/exams/abc/edit/" }, /Sual və cavablar/],
        [{ url: "/exams/center/rooms/4/monitor/" }, /İmtahan zalında/],
        [{ url: "/appeals/create/7/" }, /Apellyasiya hələ/],
        [{ url: "/assignments/submission/2/grade/" }, /Verdiyiniz ballar/],
        [{ url: "/assignments/2/detail/" }, /Tapşırıq hələ/],
        [{ body: panel("workload-distribution") }, /Yük bölgüsü/],
        [{ body: panel("exam-chance") }, /Təkrar imtahan şansı/],
        [{ body: panel("system-settings") }, /Tənzimləmə dəyişmir/],
        [{ body: panel("faq") }, /Heç nə sistemə yazılmır/],
    ];
    cases.forEach(([options, expected]) => {
        const ctx = load(options);
        ctx.cut();
        assert.match(ctx.text(), expected, JSON.stringify(options));
        ctx.window.close();
    });
});

test("kəsilibsə forma göndərilmir və səhifədən çıxılmır; bağlantı varsa toxunulmur", async () => {
    const ctx = load({
        body: "<form id='p' method='post'></form><form id='g' method='get'></form><form id='o' method='post' data-ems-offline-own></form><a id='l' href='/x/'>x</a><a id='h' href='#t'>t</a>",
    });
    const reached = [];
    let blocked = 0;
    ["p", "g", "o", "l", "h"].forEach((id) => {
        ["submit", "click"].forEach((type) =>
            ctx.doc.getElementById(id).addEventListener(type, (event) => {
                reached.push(id);
                event.preventDefault();
            })
        );
    });
    ctx.doc.getElementById("p").addEventListener("ems:offline-blocked", () => (blocked += 1));
    const all = () => {
        ["p", "g", "o"].forEach((id) => ctx.fire(ctx.doc.getElementById(id), "submit"));
        ["l", "h"].forEach((id) => ctx.fire(ctx.doc.getElementById(id), "click"));
        return reached.splice(0).join("");
    };
    assert.equal(all(), "pgolh");
    ctx.cut();
    assert.equal(all(), "goh");
    assert.equal(blocked, 1);
    assert.ok(ctx.bar.classList.contains("is-flash"));
    await ctx.restore();
    assert.equal(all(), "pgolh");
    ctx.window.close();
});

test("Wi-Fi var, internet yox: sorğu alınmayanda dərhal yoxlanılır", async () => {
    const ctx = load();
    ctx.reach = false;
    ctx.doc.dispatchEvent(new ctx.window.CustomEvent("ems:net-fail"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(ctx.bar.hidden, false);
    ctx.window.close();
});

test("server xətası kəsilmə sayılmır və tələbənin imtahan səhifəsinə toxunulmur", async () => {
    const ctx = load();
    ctx.doc.dispatchEvent(new ctx.window.CustomEvent("ems:net-fail"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(ctx.bar.hidden, true);
    ctx.window.close();
    const exam = load({ url: "/exams/abc/attempt/5/" });
    exam.cut();
    assert.equal(exam.bar.hidden, true);
    exam.window.close();
});

test("cədvəldəki hər yerin şablonda mətni var", () => {
    const keys = [...GUARD.matchAll(/^ {8}\["(\w+)", /gm)].map((match) => match[1]);
    const ctx = load();
    assert.ok(keys.length > 15);
    keys.forEach((key) => assert.ok(ctx.doc.querySelector(`[data-net-place="${key}"]`).dataset.text, key));
    ctx.window.close();
});
