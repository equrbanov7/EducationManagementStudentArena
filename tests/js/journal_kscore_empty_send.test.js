/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-25: Midterm xanasında cavabı itmiş BOŞ göndəriş (balın silinməsi).
   Ssenari: xana 15-dir, müəllim boşaldır (server silir), cavab itir, müəllim yenidən bal yazır.
   Əvvəl `rememberSent` boş dəyəri saxlamırdı:
   * yeni bal `korigsent__`-siz gedirdi → server bazadakı boş xananı «başqası dəyişib» sayıb rədd edirdi;
   * əvvəlki bala (15) qayıdış «dəyişməyib» sayılırdı və HEÇ GÖNDƏRİLMİRDİ — ekranda 15, bazada boş.
   İndi boş göndəriş `korigsent__`-də `-` kimi gedir (apps/registrar/kollokvium_version.py onu tanıyır).
   Dərs xanasında (`data-jd-semselect`) boş dəyər server tərəfindən yazılmır — orada `-` saxlanmır.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const JS = (name) => fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/js", name), "utf8");
const GRID = JS("journal_grid_draft_store.js") + "\n" + JS("journal_grid.js");
const AUTOSAVE = ["journal_cell_state.js", "journal_vault_link.js", "journal_leave_beacon.js", "journal_grid_autosave.js"].map(JS).join("\n");

const STATUS =
    '<span data-jd-autosave-status data-msg-saving="saving" data-msg-saved="saved" data-msg-partial="partial {n}" ' +
    'data-msg-conflict="conflict {n}" data-msg-retrying="retrying" data-msg-offline="offline" data-msg-failed="failed"></span>' +
    '<button type="button" data-jd-autosave-retry hidden>retry</button>';

function options(values, chosen) {
    return values
        .map((v) => '<option value="' + v + '"' + (v === chosen ? " selected" : "") + ">" + (v || "—") + "</option>")
        .join("");
}

function kcell(component, enrollment, score) {
    return (
        "<td>" +
        '<input type="hidden" name="korig__' + component + "__" + enrollment + '" value="' + score + '" data-jd-orig>' +
        '<div class="jd2-kselect"><select data-jd-kscore name="kscore__' + component + "__" + enrollment + '">' +
        options(["", "7", "12", "15", "18"], score) +
        "</select></div></td>"
    );
}

function page() {
    const html =
        '<div class="jd-page" data-offering-id="o1">' +
        // Dərs xanası: bazada i/e (present|).
        '<form method="post" data-jd-draft="grid" data-jd-autosave data-jd-autosave-url="/jurnal/o1/">' +
        '<input type="hidden" name="csrfmiddlewaretoken" value="tok"><input type="hidden" name="action" value="save_marks">' +
        "<table><tbody><tr><td>" +
        '<input type="hidden" name="orig__5__10" value="present|" data-jd-orig>' +
        '<input type="hidden" name="att__5__10" value="present" data-jd-att data-jd-sem-att>' +
        '<input type="hidden" name="score__5__10" value="" data-jd-sem-score>' +
        '<div class="jd2-semselect"><select data-jd-semselect name="sel__5__10">' + options(["", "ie", "qb", "9"], "ie") + "</select></div>" +
        "</td></tr></tbody></table>" + STATUS + "</form>" +
        '<form method="post" data-jd-draft="kollokvium" data-jd-autosave data-jd-autosave-url="/jurnal/o1/kollokvium/">' +
        '<input type="hidden" name="csrfmiddlewaretoken" value="tok">' +
        "<table><tbody><tr>" + kcell("5", "10", "") + kcell("5", "11", "15") + "</tr></tbody></table>" +
        '<div class="jd2-savebar">' + STATUS + '<button type="submit">save</button></div>' +
        "</form></div>";
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    const { window } = dom;
    let now = 0;
    let seq = 0;
    const timers = new Map();
    window.setTimeout = (fn, ms) => {
        seq += 1;
        timers.set(seq, { fn, at: now + (ms || 0) });
        return seq;
    };
    window.clearTimeout = (id) => timers.delete(id);
    const tick = (ms) => {
        now += ms;
        for (;;) {
            const due = [...timers.entries()].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at)[0];
            if (!due) break;
            timers.delete(due[0]);
            due[1].fn();
        }
    };
    const calls = [];
    window.EMSCore = {
        fetchJSON: (url, opts) =>
            new Promise((resolve, reject) => {
                calls.push({ url, body: opts.body, resolve, reject });
            }),
    };
    window.navigator.sendBeacon = () => true;
    window.EMSDelegate = {
        on: (type, selector, fn) => {
            window.document.addEventListener(type, (event) => {
                const match = event.target && event.target.closest && event.target.closest(selector);
                if (match) fn(event, match);
            });
        },
    };
    window.EMSReady = (fn) => fn();
    window.EMSReady.once = (key, fn) => fn();
    window.gettext = (s) => s;
    window.interpolate = (s) => s;
    window.eval(GRID);
    window.eval(AUTOSAVE);
    const q = (sel) => window.document.querySelector(sel);
    const choose = (name, value) => {
        const select = q("[name=" + name + "]");
        select.value = value;
        select.dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const fields = (call) => Object.fromEntries([...call.body.entries()]);
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const midterm = () => calls.filter((call) => call.url === "/jurnal/o1/kollokvium/");
    const statusText = () => q("[data-jd-draft=kollokvium] [data-jd-autosave-status]").textContent;
    return { window, tick, calls, q, choose, fields, settle, midterm, statusText };
}

const OK = (extra) => Object.assign({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, conflict_cells: [] }, extra);
const LOST = () => new TypeError("Failed to fetch");

// 15 → boş göndərilir, cavab itir.
async function clearedAndLost() {
    const p = page();
    p.choose("kscore__5__11", "");
    p.tick(900);
    const first = p.fields(p.midterm()[0]);
    assert.equal(first.kscore__5__11, "");
    assert.equal(first.korig__5__11, "15");
    p.midterm()[0].reject(LOST());
    await p.settle();
    return p;
}

test("a cleared Midterm score whose reply was lost travels as korigsent «-» with the next score", async () => {
    const p = await clearedAndLost();
    assert.equal(p.q("[name=korigsent__5__11]").value, "-", "the empty send is remembered");
    p.choose("kscore__5__11", "12");
    p.q("[data-jd-draft=kollokvium] [data-jd-autosave-retry]").click();
    const sent = p.fields(p.midterm()[1]);
    assert.equal(sent.kscore__5__11, "12");
    assert.equal(sent.korig__5__11, "15");
    assert.equal(sent.korigsent__5__11, "-", "the server can tell its empty cell is our own clear");
    p.midterm()[1].resolve(OK());
    await p.settle();
    assert.equal(p.q("[name=korig__5__11]").value, "12");
    assert.equal(p.q("[name=korigsent__5__11]"), null, "answered — nothing is pending");
    assert.match(p.statusText(), /^saved/);
});

test("returning to the score the page saw after a lost clear IS sent (the database may be empty)", async () => {
    const p = await clearedAndLost();
    p.choose("kscore__5__11", "15");
    assert.doesNotMatch(p.statusText(), /^saved/, "nothing was confirmed by the server yet");
    p.q("[data-jd-draft=kollokvium] [data-jd-autosave-retry]").click();
    assert.equal(p.midterm().length, 2, "the value on screen is not assumed to be in the journal");
    const sent = p.fields(p.midterm()[1]);
    assert.equal(sent.kscore__5__11, "15");
    assert.equal(sent.korig__5__11, "15");
    assert.equal(sent.korigsent__5__11, "-");
    p.midterm()[1].resolve(OK());
    await p.settle();
    assert.equal(p.q("[name=korigsent__5__11]"), null);
    assert.match(p.statusText(), /^saved/);
    p.tick(60000);
    assert.equal(p.midterm().length, 2, "written once");
});

test("the clear itself keeps being retried and is settled by the server's answer", async () => {
    const p = await clearedAndLost();
    p.tick(2000); // geri çəkilmə ilə təkrar
    assert.equal(p.midterm().length, 2);
    const again = p.fields(p.midterm()[1]);
    assert.equal(again.kscore__5__11, "");
    assert.equal(again.korigsent__5__11, "-");
    p.midterm()[1].resolve(OK({ written: 0 }));
    await p.settle();
    assert.equal(p.q("[name=korig__5__11]").value, "");
    assert.equal(p.q("[name=korigsent__5__11]"), null);
    p.tick(60000);
    assert.equal(p.midterm().length, 2, "an answered clear is not sent again");
});

test("score → lost → clear → lost: both sends are remembered, the empty cell is still unanswered", async () => {
    const p = page();
    p.choose("kscore__5__10", "12");
    p.tick(900);
    p.midterm()[0].reject(LOST());
    await p.settle();
    p.choose("kscore__5__10", ""); // ekranda yenə boş (vərəqin gördüyü) — amma bazada 12 ola bilər
    p.q("[data-jd-draft=kollokvium] [data-jd-autosave-retry]").click();
    const second = p.fields(p.midterm()[1]);
    assert.equal(second.kscore__5__10, "");
    assert.equal(second.korigsent__5__10, "12");
    p.midterm()[1].reject(LOST());
    await p.settle();
    assert.equal(p.q("[name=korigsent__5__10]").value, "12;-");
    p.choose("kscore__5__10", "18");
    p.q("[data-jd-draft=kollokvium] [data-jd-autosave-retry]").click();
    const third = p.fields(p.midterm()[2]);
    assert.equal(third.kscore__5__10, "18");
    assert.equal(third.korig__5__10, "");
    assert.equal(third.korigsent__5__10, "12;-");
});

test("an ordinary lesson cell does not record an empty send (the server never writes one)", async () => {
    const p = page();
    p.choose("sel__5__10", "");
    p.tick(900);
    const grid = p.calls.filter((call) => call.url === "/jurnal/o1/");
    assert.equal(grid.length, 1);
    assert.equal(p.fields(grid[0]).att__5__10, "");
    grid[0].reject(LOST());
    await p.settle();
    assert.equal(p.q("[name=origsent__5__10]"), null);
});
