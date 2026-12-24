/* İnternet kəsiləndə jurnal bağlanır, qayıdanda göndərib yoxlayır və yenilənir (sahib 2026-12-24). */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { open, cell, grid, JS } = require("./journal_harness.js");

const BOX =
    '<div data-jd-offline hidden data-ping-url="/static/p.css" data-msg-nothing="nothing" data-msg-kept="kept {n}" data-msg-checking="checking" ' +
    'data-msg-done="done" data-msg-partial="partial"><div data-jd-offline-down></div><div data-jd-offline-back hidden></div>' +
    "<p data-jd-offline-status></p></div>";

function journal(cells = cell("A") + cell("B"), extra = "") {
    const p = open({ body: grid(cells), extra: BOX + extra });
    const net = { up: true, pings: 0 };
    Object.defineProperty(p.w.navigator, "onLine", { get: () => net.line !== false, configurable: true });
    p.w.fetch = () => { net.pings += 1; return net.up ? Promise.resolve({ status: 200 }) : Promise.reject(new Error("net")); };
    p.w.eval(JS("journal_offline_lock.js"));
    const reloads = { n: 0 };
    p.w.EMSJournalOfflineLock.reload = () => { reloads.n += 1; };
    const el = p.w.document.querySelector("[data-jd-offline]");
    const go = async (ms, step = 500) => { for (let t = 0; t < ms; t += step) { p.tick(step); await p.settle(); await p.settle(); } };
    return Object.assign(p, {
        net, el, go, reloads,
        cut: () => { net.up = false; net.line = false; p.fire("offline"); },
        restore: () => { net.up = true; net.line = true; p.fire("online"); },
        shown: () => !el.hidden,
        status: () => el.querySelector("[data-jd-offline-status]").textContent,
        inert: () => p.w.document.querySelector(".jd-page").inert === true,
    });
}
const answer = (call) => call.resolve({ ok: true, safe: true, saved: 1 });

test("offline: jurnal dərhal bağlanır, klaviatura da işləmir", async () => {
    const p = journal();
    assert.equal(p.shown(), false);
    p.cut();
    assert.ok(p.shown() && p.inert());
    assert.equal(p.status(), "nothing");
    const key = new p.w.KeyboardEvent("keydown", { key: "8", bubbles: true, cancelable: true });
    p.selects[0].dispatchEvent(key);
    assert.equal(key.defaultPrevented, true);
});

test("göndərilməmiş qeyd sayılır, qayıdanda yazılır və səhifə YALNIZ bundan sonra yenilənir", async () => {
    const p = journal();
    p.choose(0, "8");
    p.cut();
    assert.equal(p.status(), "kept 1");
    await p.go(6000);
    assert.equal(p.calls.length === 0 || p.reloads.n === 0, true);
    p.restore();
    await p.go(1500);
    assert.ok(p.shown(), "yoxlama bitməyib");
    assert.equal(p.reloads.n, 0);
    assert.ok(p.calls.length >= 1);
    p.calls.forEach(answer);
    await p.go(3000);
    p.calls.forEach(answer);
    await p.go(3000);
    assert.equal(p.reloads.n, 1);
    assert.deepEqual(p.kept(), []);
});

test("Wi-Fi var, internet yox: iki uğursuz yoxlama bağlayır, biri yox", async () => {
    const p = journal();
    p.net.up = false;
    await p.go(15000);
    assert.equal(p.shown(), false);
    await p.go(2500);
    assert.ok(p.shown());
    p.net.up = true;
    await p.go(6000);
    assert.equal(p.reloads.n, 1);
});

test("göndəriş cavabsız qalanda növbəti yoxlama gözlənilmir", async () => {
    const p = journal();
    p.net.up = false;
    p.w.document.dispatchEvent(new p.w.CustomEvent("jd:autosave-network"));
    await p.settle();
    await p.settle();
    assert.ok(p.shown());
});

test("bir dəfəlik ilişmə bağlamır", async () => {
    const p = journal();
    p.net.up = false;
    await p.go(15000);
    p.net.up = true;
    await p.go(40000);
    assert.equal(p.shown(), false);
    assert.equal(p.reloads.n, 0);
});

test("göndərilməmiş forma varsa səhifə yenilənmir, jurnal açılır", async () => {
    const p = journal();
    p.w.EMSJournalFormGuard.dirty = () => true;
    p.cut();
    p.restore();
    await p.go(4000);
    assert.equal(p.reloads.n, 0);
    assert.ok(!p.shown() && !p.inert());
    assert.deepEqual(p.toasts, ["partial"]);
});

test("server təsdiq vermirsə səhifə yenilənmir — qeyd ekranda və seyfdə qalır", async () => {
    const p = journal();
    p.choose(0, "8");
    p.cut();
    p.restore();
    await p.go(30000);
    assert.equal(p.reloads.n, 0);
    assert.equal(p.shown(), false);
    assert.equal(p.selects[0].value, "8");
    assert.equal(p.kept().length, 1);
});

test("hərəkətsizlikdən bağlanmış jurnal internet qayıdanda AÇILMIR", async () => {
    const p = journal();
    p.w.document.documentElement.classList.add("jd-idle-locked");
    p.cut();
    p.restore();
    await p.go(4000);
    assert.equal(p.reloads.n, 0);
    assert.ok(p.w.document.documentElement.classList.contains("jd-idle-locked"));
});

test("yenilənmədən sonra nəticə bir dəfə göstərilir", async () => {
    const p = open({ body: grid(cell("A")), extra: BOX });
    p.w.fetch = () => Promise.resolve({});
    p.w.sessionStorage.setItem("jdNetBack:o1", String(p.w.Date.now()));
    p.w.eval(JS("journal_offline_lock.js"));
    assert.deepEqual(p.toasts, ["done"]);
    assert.equal(p.w.sessionStorage.getItem("jdNetBack:o1"), null);
});

test("server qeydi yazmayıbsa «hamısı yazılıb» deyilmir və səhifə yenilənmir", async () => {
    const p = journal();
    p.choose(0, "8");
    p.cut();
    p.restore();
    await p.go(1500);
    p.calls.forEach((c) => c.resolve({ ok: true, safe: true, saved: 0, skipped: 1, locked_cells: [{ key: "L1__A", message: "vaxt bitib", code: "time" }] }));
    await p.go(4000);
    assert.equal(p.reloads.n, 0);
    assert.equal(p.shown(), false);
    assert.ok(p.toasts.includes("partial"));
});

test("yazılmamış qeyd siyahıda qalıbsa nəticə «partial»dır", async () => {
    const p = open({ body: grid(cell("A")), extra: BOX + '<script id="jd-unwritten-cells" type="application/json">[{"key":"L1__A"}]</script>' });
    p.w.fetch = () => Promise.resolve({});
    p.w.sessionStorage.setItem("jdNetBack:o1", String(p.w.Date.now()));
    p.w.eval(JS("journal_offline_lock.js"));
    assert.deepEqual(p.toasts, ["partial"]);
});
