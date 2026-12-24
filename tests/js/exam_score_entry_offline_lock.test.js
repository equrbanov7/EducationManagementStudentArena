/* İmtahan balı: internet kəsiləndə səhifə bağlanır, qayıdanda qaralama ilə təzə açılır (sahib 2026-12-24). */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const SCRIPTS = ["static/js/ems_ajax_init.js", "apps/accounts/static/accounts/js/exam_score_entry_offline_lock.js"]
    .map((rel) => fs.readFileSync(path.join(ROOT, rel), "utf8"));
const FLAG = "eseNetBack:o1:final";

async function page(t, { dirty = false, localOk = true, form = true, flag } = {}) {
    const dom = new JSDOM(
        '<!doctype html><body><section data-profile-section-panel="x"><div data-ese-root data-offering="o1" data-assessment="final">' +
        (form ? '<form data-ese-form><input data-ese-meta-field id="protocol" type="text"><input type="file"></form>' : "") + "</div>" +
        '<div class="ems-overlay" id="dlg" hidden></div>' +
        '<div data-ese-offline hidden data-ping-url="/p.css" data-msg-nothing="nothing" data-msg-kept="kept" data-msg-unsafe="unsafe" ' +
        'data-msg-checking="checking" data-msg-done="done" data-msg-draft="draft" data-msg-changed="changed" data-msg-stay="stay">' +
        "<div data-ese-offline-down></div><div data-ese-offline-back hidden></div><p data-ese-offline-status></p></div></section></body>",
        { runScripts: "outside-only", url: "http://localhost/", virtualConsole: new VirtualConsole() }
    );
    const w = dom.window;
    if (w.document.readyState === "loading") await new Promise((done) => w.addEventListener("load", done));
    t.after(() => w.close());
    let now = 1e12;
    let id = 0;
    const timers = new Map();
    w.Date.now = () => now;
    w.setTimeout = (fn, ms) => (timers.set((id += 1), { at: now + (ms || 0), fn }), id);
    w.clearTimeout = (key) => timers.delete(key);
    const net = { up: true, line: true };
    Object.defineProperty(w.navigator, "onLine", { get: () => net.line, configurable: true });
    Object.defineProperty(w.document, "visibilityState", { get: () => "visible", configurable: true });
    w.fetch = () => (net.up ? Promise.resolve({ status: 200 }) : Promise.reject(new Error("net")));
    const draft = { dirty, pending: false, saves: 0, bypass: false };
    w.EMSExamScoreEntryDraft = {
        dirty: () => draft.dirty,
        pending: () => draft.pending,
        persist: () => ((draft.saves += 1), localOk),
        bypass: (v) => (draft.bypass = v),
    };
    const toasts = [];
    w.EMSToast = { show: (text) => toasts.push(text) };
    if (flag) w.sessionStorage.setItem(FLAG, JSON.stringify({ at: now, dirty: flag === "dirty" }));
    SCRIPTS.forEach((code) => w.eval(code));
    const reloads = { n: 0 };
    w.EMSExamScoreEntryOfflineLock.reload = () => (reloads.n += 1);
    const go = async (ms) => {
        for (const end = now + ms; now < end; ) {
            now += 100;
            [...timers].filter(([, x]) => x.at <= now).forEach(([key, x]) => (timers.delete(key), x.fn()));
            for (let i = 0; i < 4; i += 1) await Promise.resolve();
        }
    };
    const el = w.document.querySelector("[data-ese-offline]");
    return {
        w, net, draft, toasts, reloads, go,
        cut: () => { net.up = net.line = false; w.dispatchEvent(new w.Event("offline")); },
        restore: () => { net.up = net.line = true; w.dispatchEvent(new w.Event("online")); },
        shown: () => !el.hidden,
        status: () => el.querySelector("[data-ese-offline-status]").textContent,
        inert: () => w.document.querySelector("[data-ese-root]").inert === true,
        flag: () => JSON.parse(w.sessionStorage.getItem(FLAG)),
    };
}

test("offline: dərhal bağlanır, qaralama saxlanır, klaviatura işləmir", async (t) => {
    const p = await page(t, { dirty: true });
    p.cut();
    assert.ok(p.shown() && p.inert());
    assert.equal(p.status(), "kept");
    assert.equal(p.draft.saves, 1);
    const key = new p.w.KeyboardEvent("keydown", { key: "8", bubbles: true, cancelable: true });
    p.w.document.body.dispatchEvent(key);
    assert.equal(key.defaultPrevented, true);
});

test("qayıdanda qaralama serverə çatandan SONRA yenilənir, brauzer sual vermir", async (t) => {
    const p = await page(t, { dirty: true });
    p.cut();
    p.draft.pending = true;
    p.restore();
    await p.go(3000);
    assert.equal(p.reloads.n, 0);
    assert.equal(p.status(), "checking");
    p.draft.pending = false;
    await p.go(1000);
    assert.equal(p.reloads.n, 1);
    assert.equal(p.draft.bypass, true);
    assert.equal(p.flag().dirty, true);
});

for (const [name, spoil] of [
    ["vərəq məlumatı yazılıb", (p) => { p.w.document.getElementById("protocol").value = "12"; }],
    ["dialoq açıqdır", (p) => { p.w.document.getElementById("dlg").hidden = false; }],
    ["forma göndərilir", (p) => { p.w.document.querySelector("[data-ese-root]").setAttribute("data-submitting", "1"); }],
]) {
    test(`${name} — səhifə yenilənmir, olduğu kimi açılır`, async (t) => {
        const p = await page(t, { dirty: true });
        spoil(p);
        p.cut();
        p.restore();
        await p.go(3000);
        assert.equal(p.reloads.n, 0);
        assert.equal(p.shown() || p.inert(), false);
        assert.deepEqual(p.toasts, ["stay"]);
    });
}

test("brauzer yaddaşı bağlıdırsa xəbərdarlıq edir və yenilənmir", async (t) => {
    const p = await page(t, { dirty: true, localOk: false });
    p.cut();
    assert.equal(p.status(), "unsafe");
    p.restore();
    await p.go(3000);
    assert.equal(p.reloads.n, 0);
});

test("Wi-Fi var, internet yox: iki uğursuz yoxlama bağlayır", async (t) => {
    const p = await page(t);
    p.net.up = false;
    await p.go(15100);
    assert.equal(p.shown(), false);
    await p.go(2500);
    assert.equal(p.shown(), true);
    assert.equal(p.status(), "nothing");
    p.net.up = true;
    await p.go(6000);
    assert.equal(p.reloads.n, 1);
});

test("siyahı açıq deyilsə bağlanmır", async (t) => {
    const p = await page(t, { form: false });
    p.cut();
    await p.go(20000);
    assert.equal(p.shown(), false);
});

test("yenilənmədən sonra: təmiz — «done», qaralama yerində — «draft», yox — «changed»", async (t) => {
    const clean = await page(t, { flag: "clean" });
    assert.deepEqual(clean.toasts, ["done"]);
    const kept = await page(t, { flag: "dirty" });
    await kept.go(500);
    kept.draft.dirty = true;
    await kept.go(500);
    assert.deepEqual(kept.toasts, ["draft"]);
    const gone = await page(t, { flag: "dirty" });
    await gone.go(7000);
    assert.deepEqual(gone.toasts, ["changed"]);
});
