/* Bir jurnal — bir vərəq (sahib 2026-12-23): journal_tab_lock.js, saxta Web Locks + BroadcastChannel ilə iki vərəq. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const SRC = fs.readFileSync(path.resolve(__dirname, "../../apps/registrar/static/registrar/js/journal_tab_lock.js"), "utf8");
const settle = async () => { for (let i = 0; i < 6; i += 1) await new Promise((r) => setImmediate(r)); };

function browser() {
    const held = new Map();
    const queue = [];
    const channels = [];
    const grant = (item) => {
        const entry = { reject: null };
        held.set(item.name, entry);
        const stolen = new Promise((_, reject) => { entry.reject = reject; });
        const work = Promise.resolve(item.fn({}));
        const free = () => {
            if (held.get(item.name) !== entry) return;
            held.delete(item.name);
            const next = queue.findIndex((q) => q.name === item.name);
            if (next >= 0) grant(queue.splice(next, 1)[0]);
        };
        entry.free = free;
        Promise.race([work, stolen]).then((v) => { free(); item.resolve(v); }, item.reject);
    };
    const locks = {
        request: (name, options, fn) => new Promise((resolve, reject) => {
            const item = { name, fn, resolve, reject };
            if (options.ifAvailable && held.has(name)) { resolve(fn(null)); return; }
            if (options.steal && held.has(name)) {
                const old = held.get(name);
                held.delete(name);
                old.reject(new Error("AbortError"));
            }
            if (held.has(name)) queue.push(item);
            else grant(item);
        }),
    };
    function tab({ editable = true, user = "u1", clean = () => true, locksApi = locks } = {}) {
        const dom = new JSDOM(
            `<body><div class="jd-page" data-offering-id="o1" data-user-id="${user}"><form ${editable ? "data-jd-autosave" : ""}></form></div>` +
            '<div data-jd-tablock hidden><p data-jd-tablock-busy hidden>busy</p><button type="button" data-jd-tablock-take>x</button></div></body>',
            { runScripts: "outside-only", url: "http://localhost/" }
        );
        const w = dom.window;
        const timers = [];
        let now = 0;
        w.Date.now = () => now;
        let seq = 0;
        w.setTimeout = (fn, ms) => { seq += 1; timers.push({ fn, at: now + ms, id: seq }); return seq; };
        w.clearTimeout = (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); };
        Object.defineProperty(w.navigator, "locks", { value: locksApi });
        w.BroadcastChannel = class {
            constructor() { channels.push(this); }
            postMessage(data) { channels.filter((c) => c !== this).forEach((c) => c.onmessage && c.onmessage({ data })); }
        };
        const flushed = { n: 0 };
        w.EMSJournalAutosave = { flush: () => { flushed.n += 1; }, busy: () => !clean(), changed: () => [], state: () => ({}) };
        w.EMSDelegate = { on: (t, s, fn) => w.document.addEventListener(t, (e) => { if (e.target.closest(s)) fn(e, e.target.closest(s)); }) };
        w.EMSReady = (fn) => fn();
        w.EMSReady.once = (k, fn) => fn();
        w.eval(SRC);
        const reloads = { n: 0 };
        w.EMSJournalTabLock.reload = () => { reloads.n += 1; };
        const tick = (ms) => { now += ms; for (let i = 0; i < timers.length; i += 1) if (timers[i].at <= now) { const [t] = timers.splice(i, 1); i = -1; t.fn(); } };
        const box = w.document.querySelector("[data-jd-tablock]");
        return { w, tick, flushed, reloads, shown: () => !box.hidden, take: () => box.querySelector("button").click() };
    }
    return { tab, held };
}

test("the first tab writes; the second one shows the window and is not editable", async () => {
    const b = browser();
    const one = b.tab();
    await settle();
    one.tick(2000);
    assert.equal(one.shown(), false);
    const two = b.tab();
    await settle();
    assert.equal(two.shown(), false, "not at once — a reload of the same tab holds the lock for a moment");
    two.tick(1600);
    assert.equal(two.shown(), true);
    assert.equal(two.w.document.querySelector(".jd-page").inert, true);
});

test("«Burada davam et»: the old tab sends its cells first, then closes; the new one opens with fresh data", async () => {
    const b = browser();
    let clean = false;
    const one = b.tab({ clean: () => clean });
    await settle();
    const two = b.tab();
    await settle();
    two.tick(1600);
    two.take();
    assert.equal(one.flushed.n, 1);
    one.tick(200);
    await settle();
    assert.equal(two.reloads.n, 0, "still waiting for the old tab's save");
    clean = true;
    one.tick(200);
    await settle();
    assert.equal(one.shown(), true);
    assert.equal(two.reloads.n, 1);
});

test("a frozen tab does not block the journal: the lock is taken after a few seconds", async () => {
    const b = browser();
    const one = b.tab();
    await settle();
    one.w.EMSJournalAutosave.busy = () => true; // cavab vermir
    const two = b.tab();
    await settle();
    two.tick(1600);
    two.take();
    two.tick(6100);
    await settle();
    assert.equal(two.reloads.n, 1);
    assert.equal(one.shown(), true);
});

test("read-only pages, other people and old browsers are not limited", async () => {
    const b = browser();
    b.tab();
    await settle();
    const readOnly = b.tab({ editable: false });
    const other = b.tab({ user: "u2" });
    const old = b.tab({ locksApi: null });
    await settle();
    [readOnly, other, old].forEach((t) => { t.tick(5000); assert.equal(t.shown(), false); });
});

test("refreshing the working tab does not start a reload ping-pong with the waiting one", async () => {
    const b = browser();
    const one = b.tab();
    await settle();
    const two = b.tab();
    await settle();
    two.tick(1600);
    b.held.get("jd-tab:u1:o1").free(); // birinci vərəq yenilənir
    await settle();
    assert.equal(two.reloads.n, 0);
    assert.equal(b.held.size, 0, "the lock is given back at once");
    const again = b.tab();
    await settle();
    again.tick(2000);
    assert.equal(again.shown(), false);
    two.tick(4100);
    await settle();
    assert.equal(two.reloads.n, 0);
    b.held.get("jd-tab:u1:o1").free(); // indi həqiqətən bağlanıb
    await settle();
    two.tick(4100);
    await settle();
    assert.equal(two.reloads.n, 1, "a free journal opens by itself");
    assert.equal(one.reloads.n, 0);
});

test("an unsent lesson form in the working tab is not covered silently: warned first, taken on the second press", async () => {
    const b = browser();
    const one = b.tab();
    await settle();
    one.w.EMSJournalFormGuard = { dirty: () => true };
    const two = b.tab();
    await settle();
    two.tick(1600);
    const text = two.w.document.querySelector("[data-jd-tablock-busy]");
    two.take();
    await settle();
    two.tick(7000);
    await settle();
    assert.equal(one.shown(), false, "the form stays usable");
    assert.equal(two.reloads.n, 0);
    assert.equal(text.hidden, false);
    two.take();
    await settle();
    two.tick(7000);
    await settle();
    assert.equal(one.shown(), true);
    assert.equal(two.reloads.n, 1);
});
