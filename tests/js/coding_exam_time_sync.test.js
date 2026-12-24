"use strict";
/* Proqramlaşdırma imtahanı: əlavə vaxt səhifə yenilənmədən görünür, 00:00-da təhvildən əvvəl serverdən soruşulur (2026-12-24). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const DIR = path.join(__dirname, "..", "..", "apps", "exams", "static", "exams", "js", "coding_exam");
const load = (name) =>
    import("data:text/javascript;base64," + Buffer.from(fs.readFileSync(path.join(DIR, name), "utf8")).toString("base64"));

async function setup({ seconds = 600, extra = 0, ask } = {}) {
    const { createCountdown } = await load("countdown.js");
    const { createTimeSync } = await load("time_sync.js");
    const s = { now: 1e6, added: [], submits: 0, closed: false, timers: [], intervals: 0 };
    s.countdown = createCountdown({
        seconds,
        now: () => s.now,
        setInterval: () => ++s.intervals,
        clearInterval: () => {},
        onTick: () => {},
        onTimeUp: () => (s.confirming = s.sync.confirmTimeUp(() => { s.submits += 1; s.closed = true; })),
    });
    s.sync = createTimeSync({
        countdown: s.countdown,
        extraTimeSeconds: extra,
        isClosed: () => s.closed,
        ask,
        setTimeout: (fn) => s.timers.push(fn),
        onAdded: (minutes) => s.added.push(minutes),
    });
    s.countdown.start();
    s.pass = (sec) => { s.now += sec * 1000; s.countdown.tick(); };
    return s;
}

test("the answer to a save moves the clock and says how many minutes were added, once", async () => {
    const s = await setup();
    s.pass(100);
    s.sync.apply({ extra_time_seconds: 300, remaining_seconds: 800 });
    assert.equal(s.countdown.remaining(), 800);
    s.sync.apply({ extra_time_seconds: 300 }); // eyni xəbər nəzarət kanalından da gəlir
    assert.equal(s.countdown.remaining(), 800);
    assert.deepEqual(s.added, [5]);
});

test("extra time known only as a total still extends the clock", async () => {
    const s = await setup({ extra: 60 });
    s.sync.apply({ extra_time_seconds: 180 });
    assert.equal(s.countdown.remaining(), 720);
    assert.deepEqual(s.added, [2]);
});

test("small network differences do not make the clock jump; answers without time change nothing", async () => {
    const s = await setup();
    s.sync.apply({ remaining_seconds: 599 });
    s.sync.apply({ success: true });
    s.sync.apply(null);
    assert.equal(s.countdown.remaining(), 600);
});

test("at 00:00 the server is asked first: extra time given in the last seconds saves the student", async () => {
    const s = await setup({ seconds: 10, ask: () => Promise.resolve({ extra_time_seconds: 600, remaining_seconds: 598 }) });
    s.pass(11);
    await s.confirming;
    s.timers.forEach((fn) => fn());
    assert.equal(s.submits, 0);
    assert.equal(s.countdown.remaining(), 598);
    assert.equal(s.intervals, 2, "the clock runs again");
    s.sync.apply({ remaining_seconds: 0 });
    assert.equal(s.countdown.isDone(), true);
});

test("time really over, or no answer from the server: submitted exactly once", async () => {
    const over = await setup({ seconds: 5, ask: () => Promise.resolve({ extra_time_seconds: 0, remaining_seconds: 0 }) });
    over.pass(6);
    await over.confirming;
    over.timers.forEach((fn) => fn());
    assert.equal(over.submits, 1);

    const silent = await setup({ seconds: 5, ask: () => new Promise(() => {}) });
    silent.pass(6);
    silent.timers.forEach((fn) => fn());
    assert.equal(silent.submits, 1);

    const failed = await setup({ seconds: 5, ask: () => Promise.reject(new Error("offline")) });
    failed.pass(6);
    await failed.confirming;
    failed.timers.forEach((fn) => fn());
    assert.equal(failed.submits, 1);
});

test("nothing moves after the student has submitted; polls do not pile up", async () => {
    let asked = 0;
    const s = await setup({ ask: () => { asked += 1; return new Promise(() => {}); } });
    s.sync.poll();
    s.sync.poll();
    assert.equal(asked, 1);
    s.closed = true;
    s.sync.apply({ extra_time_seconds: 300, remaining_seconds: 5 });
    assert.equal(s.countdown.remaining(), 600);
});
