/* «IP blokları» → «İcazəli IP-lər» (sahib 2026-12-23): siyahı, əlavə, çıxarma, «İzlə». Fayllar OLDUĞU KİMİ icra olunur. */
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
    items: [{ id: 5, network: IP, label: "<img src=x onerror=1> Pentest", active: true, expires_at: "2026-12-30T10:00:00Z", created_by: "rim", created_at: "2026-12-23T10:00:00Z" }],
    history: [{ id: 4, network: "203.0.113.0/28", label: "Köhnə", active: false, revoked_at: "2026-12-20T10:00:00Z", revoked_by: "rim" }],
};
const ACTIVITY = {
    requests: {
        status: "ok", total: 100, errors: 10, limit: 200, message: "",
        items: [{ ts: Date.parse("2026-12-23T10:00:07Z"), ip: IP, method: "GET", path: "/<script>x</script>", status: 404 }],
    },
    events: [{ type: "Skan", message: "Kəşfiyyat yolu", hits: 3, last_seen: "2026-12-23T10:00:00Z" }],
    accounts: { hidden: 1, items: [{ username: "tester1", full_name: "", role: "", active: true, count: 2 }] },
    attempts: { items: [{ typed: "admin", tries: 4 }] },
};
const TEXT = {
    requestsSummary: "cəmi {total} xəta {errors}", requestsUnavailable: "log yoxdur", activityTitle: "{ip} fəaliyyəti",
    confirmRemoveBody: "{target} çıxır", accountsHidden: "gizli {count}",
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function load({ confirmed = true, activity = () => ACTIVITY, fail = null } = {}) {
    const dom = new JSDOM(
        `<!doctype html><body><div id="ipb-root" data-api-base="${API}" data-csrf="tok"><section id="ipa-card">` +
        '<form id="ipa-form"><input name="target"><input name="label"><select name="duration"><option value="1d"></option>' +
        '<option value="7d" selected></option></select><button type="submit"></button></form><p data-ipa-error hidden></p>' +
        '<div data-ipa-list></div><details data-ipa-history hidden><div data-ipa-history-list></div></details></section>' +
        '<div class="ems-overlay" id="ipa-activity" hidden><h2 id="ipa-activity-title"></h2><form data-ipa-range>' +
        '<input type="radio" name="range" value="1h"><input type="radio" name="range" value="24h" checked></form>' +
        '<div data-ipa-activity-body></div><button type="button" data-ipa-refresh></button></div>' +
        `<script id="ipa-i18n" type="application/json">${JSON.stringify(TEXT)}</script></div></body>`,
        { runScripts: "outside-only", url: "http://localhost/accounts/profile/" }
    );
    const w = dom.window;
    const calls = [];
    const confirms = [];
    let refreshed = 0;
    w.fetch = async (url, init) => {
        const post = Boolean(init && init.method === "POST");
        calls.push({ url, post, body: init && init.body, csrf: init.headers["X-CSRFToken"] });
        if (post && fail) return { ok: false, json: async () => ({ detail: fail }) };
        const data = url.includes("/activity/") ? await activity(url) : LIST;
        return { ok: true, json: async () => ({ status: "ok", data }) };
    };
    w.EMSOverlay = { open: (node) => { node.hidden = false; }, close() {} };
    w.EMSConfirm = { open: (options) => { confirms.push(options); return Promise.resolve(confirmed); } };
    w.document.getElementById("ipb-root").addEventListener("ipb:refresh", () => { refreshed += 1; });
    w.EMSReady = (fn) => { fn(); fn(); }; // təkrar çağırış dinləyiciləri çoxaltmasın
    w.eval(read("ip_blocks_detail.js"));
    w.eval(read("ip_allow.js"));
    await settle();
    const $ = (selector) => w.document.querySelector(selector);
    return { w, calls, confirms, $, dialog: $("#ipa-activity"), refreshed: () => refreshed, posts: () => calls.filter((call) => call.post) };
}

test("siyahı bir dəfə yüklənir; mətn HTML kimi icra olunmur; tarixçədə yalnız «İzlə» var", async () => {
    const page = await load();
    assert.deepEqual(page.calls.map((call) => call.url), [`${API}allow/`]);
    const list = page.$("[data-ipa-list]");
    assert.equal(list.querySelector("img"), null);
    assert.match(list.textContent, /<img src=x/);
    assert.match(list.textContent, /30\.12\.2026 \d{2}:\d{2}/);
    assert.ok(list.querySelector('[data-ipa-remove="5"]'));
    const history = page.$("[data-ipa-history]");
    assert.equal(history.hidden, false);
    assert.ok(history.querySelector('[data-ipa-watch="4"]'));
    assert.equal(history.querySelector("[data-ipa-remove]"), null);
});

test("əlavə bütün sahələri göndərir, formanı təmizləyir və səhifənin qalanını təzələyir", async () => {
    const page = await load();
    const form = page.$("#ipa-form");
    form.elements.target.value = ` ${IP} `;
    form.elements.label.value = "Pentest";
    form.dispatchEvent(new page.w.Event("submit", { bubbles: true, cancelable: true }));
    await settle();
    const [post] = page.posts();
    assert.equal(post.url, `${API}allow/create/`);
    assert.equal(post.csrf, "tok");
    assert.deepEqual(["target", "label", "duration"].map((key) => post.body.get(key)), [IP, "Pentest", "7d"]);
    assert.equal(form.elements.target.value, "");
    assert.equal(page.refreshed(), 1);
    assert.equal(form.querySelector("button").disabled, false);
});

test("server rədd edəndə səbəb görünür və yazılan itmir", async () => {
    const page = await load({ fail: "Şəbəkə çox genişdir" });
    const form = page.$("#ipa-form");
    form.elements.target.value = "203.0.0.0/8";
    form.dispatchEvent(new page.w.Event("submit", { bubbles: true, cancelable: true }));
    await settle();
    assert.equal(page.$("[data-ipa-error]").hidden, false);
    assert.equal(page.$("[data-ipa-error]").textContent, "Şəbəkə çox genişdir");
    assert.equal(form.elements.target.value, "203.0.0.0/8");
});

test("çıxarma təsdiq istəyir və gövdəsiz POST göndərir", async () => {
    const refused = await load({ confirmed: false });
    refused.$('[data-ipa-remove="5"]').click();
    await settle();
    assert.equal(refused.confirms[0].body, `${IP} çıxır`);
    assert.equal(refused.posts().length, 0);

    const page = await load();
    page.$('[data-ipa-remove="5"]').click();
    await settle();
    assert.equal(page.posts()[0].url, `${API}allow/5/revoke/`);
    assert.equal(page.posts()[0].body, undefined);
});

test("«İzlə» sorğuları, hadisələri və hesabları göstərir; yol HTML kimi icra olunmur", async () => {
    const page = await load();
    page.$('[data-ipa-watch="5"]').click();
    await settle();
    assert.equal(page.calls.at(-1).url, `${API}allow/5/activity/?range=24h`);
    assert.equal(page.dialog.hidden, false);
    assert.equal(page.$("#ipa-activity-title").textContent, `${IP} fəaliyyəti`);
    const text = page.dialog.textContent;
    for (const expected of [/cəmi 100 xəta 10/, /<script>x/, /:\d{2}:07/, /Kəşfiyyat yolu/, /tester1/, /gizli 1/, /admin/]) {
        assert.match(text, expected);
    }
    assert.equal(page.dialog.querySelector("script"), null);
});

test("log xidməti yoxdursa bu açıq yazılır, digər bölmələr qalır", async () => {
    const page = await load({ activity: () => ({ ...ACTIVITY, requests: { status: "degraded", total: null, items: [], message: "" } }) });
    page.$('[data-ipa-watch="5"]').click();
    await settle();
    assert.match(page.dialog.textContent, /log yoxdur/);
    assert.match(page.dialog.textContent, /tester1/);
});

test("dövr dəyişəndə köhnə (gec gələn) cavab yenisini əvəz etmir", async () => {
    const page = await load({
        activity: async (url) => {
            const slow = url.endsWith("24h");
            await new Promise((resolve) => setTimeout(resolve, slow ? 30 : 1));
            return { ...ACTIVITY, requests: { ...ACTIVITY.requests, total: slow ? 777 : 11 } };
        },
    });
    page.$('[data-ipa-watch="5"]').click();
    const hour = page.dialog.querySelector('[value="1h"]');
    hour.checked = true;
    hour.dispatchEvent(new page.w.Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.match(page.dialog.textContent, /cəmi 11 /);
    assert.doesNotMatch(page.dialog.textContent, /777/);
});
