/* ═══════════════════════════════════════════════════════════════════════════
   Audit 2026-12-09 (HIGH): Midterm/kollokvium tabının «gördüyüm dəyər»i (`korig__`, apps/registrar/kollokvium_version.py).
   journal_grid_autosave.js + journal_grid.js ƏSL DOM-da (jsdom):
   * yalnız dəyişən xana göndərilir, `korig__` onunla gedir və təsdiqdən sonra GÖNDƏRİLƏN bala yenilənir
     (əvvəl `cellValue` Midterm xanası üçün "" qaytarırdı — növbəti düzəliş toqquşma olardı);
   * toqquşan xana işarələnir, `korig__` irəli çəkilmir;
   * cavabı itən göndəriş `korigsent__` kimi gedir;
   * qaralama: grid-in `orig__5__10`-u ilə Midterm-in `korig__5__10`-u (eyni id-lər) bir-birinə qarışmır; server
     dəyəri dəyişmiş Midterm xanası qaralamadan bərpa olunmur.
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

function kcell(component, enrollment, score) {
    const opts = ["", "7", "12", "15", "18"]
        .map((v) => '<option value="' + v + '"' + (v === score ? " selected" : "") + ">" + (v || "—") + "</option>")
        .join("");
    return (
        "<td>" +
        '<input type="hidden" name="korig__' + component + "__" + enrollment + '" value="' + score + '" data-jd-orig>' +
        '<div class="jd2-kselect"><select data-jd-kscore name="kscore__' + component + "__" + enrollment + '">' +
        opts +
        "</select></div></td>"
    );
}

function page({ draft } = {}) {
    const html =
        '<div class="jd-page" data-offering-id="o1">' +
        // Davamiyyət grid-i: dərs id-si 5, qeydiyyat 10 (Midterm komponenti də 5 — qaralamada toqquşma yoxlanır).
        '<form method="post" data-jd-draft="grid">' +
        '<input type="hidden" name="action" value="save_marks"><table><tbody><tr><td>' +
        '<input type="hidden" name="orig__5__10" value="" data-jd-orig>' +
        '<input type="hidden" name="att__5__10" value="" data-jd-att data-jd-sem-att>' +
        "</td></tr></tbody></table></form>" +
        '<form method="post" data-jd-draft="kollokvium" data-jd-autosave data-jd-autosave-url="/jurnal/o1/kollokvium/">' +
        '<input type="hidden" name="csrfmiddlewaretoken" value="tok">' +
        "<table><tbody><tr>" +
        kcell("5", "10", "") +
        kcell("5", "11", "15") +
        "</tr></tbody></table>" +
        '<div class="jd2-savebar">' + STATUS + '<button type="submit">save</button></div>' +
        "</form></div>";
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    const { window } = dom;
    if (draft) window.localStorage.setItem("jdDraft:o1", JSON.stringify(draft));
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
        fetchJSON: (url, options) =>
            new Promise((resolve, reject) => {
                calls.push({ url, body: options.body, resolve, reject });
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
    return { window, tick, calls, q, choose, fields, settle };
}

const OK = (extra) => Object.assign({ ok: true, sent: 1, written: 1, rejected: 0, skipped: 0, conflict: 0, conflict_cells: [] }, extra);

test("only the changed Midterm cell is sent, with its korig; korig advances to the SENT score", async () => {
    const p = page();
    p.choose("kscore__5__10", "12");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    const { until_ms: until, ...sent } = p.fields(p.calls[0]);
    assert.match(until, /^\d{13}$/, "how long the page waits for the answer");
    assert.deepEqual(sent, {
        csrfmiddlewaretoken: "tok",
        autosave: "1",
        korig__5__10: "",
        kscore__5__10: "12",
    });
    p.choose("kscore__5__10", "18"); // uçuşda düzəliş
    p.calls[0].resolve(OK());
    await p.settle();
    assert.equal(p.q("[name=korig__5__10]").value, "12", "korig = what the server stored, not the screen");
    p.tick(900);
    assert.equal(p.fields(p.calls[1]).korig__5__10, "12", "the correction is not a conflict");
    assert.equal(p.fields(p.calls[1]).kscore__5__10, "18");
});

test("a conflicting Midterm cell is flagged and its korig is not advanced", async () => {
    const p = page();
    p.choose("kscore__5__10", "7");
    p.tick(900);
    p.calls[0].resolve(OK({ written: 0, conflict: 1, conflict_cells: ["5__10"] }));
    await p.settle();
    assert.ok(p.q("[name=kscore__5__10]").closest("td").classList.contains("jd-cell--conflict"));
    assert.equal(p.q("[name=korig__5__10]").value, "");
    assert.equal(p.q("[data-jd-autosave-status]").textContent, "conflict 1");
});

test("a send whose reply was lost travels as korigsent", async () => {
    const p = page();
    p.choose("kscore__5__10", "12");
    p.tick(900);
    p.calls[0].reject(new TypeError("Failed to fetch"));
    await p.settle();
    p.choose("kscore__5__10", "15");
    p.q("[data-jd-autosave-retry]").click();
    const sent = p.fields(p.calls[1]);
    assert.equal(sent.korig__5__10, "");
    assert.equal(sent.korigsent__5__10, "12");
    assert.ok(!("origsent__5__10" in sent));
});

test("draft: a Midterm cell whose server score changed is NOT restored; same ids in the grid do not collide", () => {
    const p = page({
        draft: {
            // grid: dərs 5 / qeydiyyat 10 — server hələ boşdur, qaralama bərpa olunur
            orig__5__10: "",
            att__5__10: "present",
            // Midterm: qeydiyyat 10 — server dəyişməyib (boş) → bərpa; qeydiyyat 11 — server 15 oldu, qaralama 12 görürdü
            korig__5__10: "",
            kscore__5__10: "7",
            korig__5__11: "12",
            kscore__5__11: "18",
        },
    });
    assert.equal(p.q("[name=att__5__10]").value, "present");
    assert.equal(p.q("[name=kscore__5__10]").value, "7");
    assert.equal(p.q("[name=kscore__5__11]").value, "15", "stale Midterm draft is dropped");
    assert.equal(p.q("[name=korig__5__11]").value, "15", "korig is always the fresh render");
    p.tick(900);
    const sent = p.fields(p.calls[0]);
    assert.equal(sent.kscore__5__10, "7");
    assert.ok(!("kscore__5__11" in sent));
});

test("draft: a Midterm draft whose lost send reached the server is restored against the fresh korig", () => {
    const p = page({ draft: { korig__5__11: "", korigsent__5__11: "15", kscore__5__11: "18" } });
    assert.equal(p.q("[name=kscore__5__11]").value, "18");
    p.tick(900);
    const sent = p.fields(p.calls[0]);
    assert.equal(sent.korig__5__11, "15");
    assert.equal(sent.kscore__5__11, "18");
});
