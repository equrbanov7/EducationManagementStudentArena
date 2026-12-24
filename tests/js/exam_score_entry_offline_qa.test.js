/* ═══════════════════════════════════════════════════════════════════════════
   İmtahan balı — QA 2026-12-09 (Playwright oflayn sınağında tapılan 3 xəta, reqressiya):

   1. Cihazın saatı geridə: oflayn yazılan (serverə çatmamış) brauzer qaralaması daha «köhnə» vaxt damğası ilə
      serverdəki əvvəlki qaralamaya uduzurdu. İndi `synced:false` qaralama HƏMİŞƏ qalib gəlir.
   2. Düzəliş pəncərəsinin geri sayımı cihaz saatı ilə gedirdi (saat irəlidə → sətir vaxtından əvvəl «Yekun»).
      İndi `data-server-now` (server vaxtı) əsasdır.
   3. Pəncərə yazılmamış dəyişiklik varkən bağlananda dəyişiklik SƏSSİZ itirdi. İndi qalıcı xəbərdarlıq
      (ad, köhnə → yeni, yol) çıxır və tab yenidən açılanda da qalır.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + exam_score_entry + _columns + _clock + _confirm + _window + _draft).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const SCRIPTS = [
    "static/js/ems_ajax_init.js",
    "apps/accounts/static/accounts/js/exam_score_entry.js",
    "apps/accounts/static/accounts/js/exam_score_entry_columns.js",
    "apps/accounts/static/accounts/js/exam_score_entry_clock.js",
    "apps/accounts/static/accounts/js/exam_score_entry_confirm.js",
    "apps/accounts/static/accounts/js/exam_score_entry_window.js",
    "apps/accounts/static/accounts/js/exam_score_entry_draft_store.js",
    "apps/accounts/static/accounts/js/exam_score_entry_draft.js",
].map(read);

const KEY = "ese-draft:u1:o1:midterm";

function row(enrollment, value, { until = "" } = {}) {
    const options = ['<option value="">—</option>']
        .concat(["5", "10", "20", "25"].map((v) => `<option value="${v}"${v === value ? " selected" : ""}>${v}</option>`))
        .join("");
    return (
        `<tr data-ese-row data-locked="0" data-enrollment="${enrollment}" data-student="Tələbə ${enrollment}"` +
        ` data-final="0" data-has-score="${value ? 1 : 0}" data-edit-until="${until}"` +
        ' data-is-changed="0" data-barred="0" data-bonus="0">' +
        `<td data-ese-qcell="1"><div data-ese-qwrap>` +
        `<select name="q__${enrollment}__1" data-ese-q="1" data-initial="${value}" data-max="">${options}</select>` +
        `<button type="button" class="bootstrap-single-select__toggle" data-ese-qtoggle>` +
        `<span class="bootstrap-single-select__label-text">${value || "—"}</span></button></div></td>` +
        `<td data-ese-final-cell><input type="number" name="score__${enrollment}" max="30" readonly value="${value}"` +
        ` data-ese-score data-initial="${value}"><output data-ese-effective></output></td>` +
        '<td><span data-ese-status></span><span data-ese-window></span></td></tr>'
    );
}

function makeWindow(t, { local, server, rows, serverNow } = {}) {
    const html =
        '<!doctype html><html><body><section data-profile-section-panel="exam-score-entry">' +
        '<div class="ese" data-ese-root data-user="u1" data-offering="o1" data-assessment="midterm" data-org="g1"' +
        ` data-draft-url="/accounts/imtahan-bali/qaralama/"${serverNow ? ` data-server-now="${serverNow}"` : ""}>` +
        '<form data-ese-form method="post" action="/accounts/imtahan-bali/">' +
        '<input type="hidden" data-ese-question-maxes value="30">' +
        "<table><tbody>" + (rows || row("e1", "10") + row("e2", "")) + "</tbody></table>" +
        '<span data-ese-draft-status></span><p data-ese-summary></p>' +
        '<div id="eseSaveDialog"><p data-ese-dialog-error hidden></p>' +
        '<button type="submit" data-ese-confirm>ok</button></div>' +
        "</form></div>" +
        '<div id="eseI18n" data-draft-restored="restored" data-draft-saved="saved" data-draft-local="local"' +
        ' data-draft-discard="discard" data-draft-hidden="hidden %(n)s" data-save-offline="offline" data-save-session="session"' +
        ' data-window-closed="CLOSED:" data-window-closed-hint="HINT" data-window-left="left"></div>' +
        "</section></body></html>";
    const dom = new JSDOM(html, {
        runScripts: "outside-only",
        url: "http://localhost/accounts/imtahan-bali/",
        virtualConsole: new VirtualConsole(),
    });
    const { window } = dom;
    t.after(() => window.close()); // xəta olsa da pəncərə bağlanır (node test asılı qalmır)
    if (local) window.localStorage.setItem(KEY, JSON.stringify(local));
    window.EMSCore = {
        fetchJSON: (url, options) => {
            if (!options || !options.method) {
                return Promise.resolve({ ok: true, draft: server ? server.payload : null, saved_at: server ? server.saved_at : "" });
            }
            return Promise.resolve({ ok: true });
        },
    };
    window.fetch = () => Promise.resolve({ status: 200, redirected: false });
    SCRIPTS.forEach((code) => window.eval(code));
    window.clearInterval(window.__eseCountdown); // addımları test özü idarə edir
    return window;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const $ = (window, selector) => window.document.querySelector(selector);
const init = (q, score) => ({ q: [q], score, appeal: "" });
const values = (q) => ({ e2: { q: [q], score: q, appeal: "", init: init("", "") } });

test("clock behind: an UNSYNCED offline browser draft beats a server draft with a later timestamp", async (t) => {
    const window = makeWindow(t, {
        server: { payload: { values: values("5") }, saved_at: "2026-12-08T12:00:00Z" },
        local: { payload: { values: values("20") }, saved_at: "2026-12-08T10:00:00Z", synced: false },
    });
    await settle();
    assert.equal($(window, '[name="q__e2__1"]').value, "20");
});

test("a SYNCED browser draft still yields to a newer server draft (other device)", async (t) => {
    const window = makeWindow(t, {
        server: { payload: { values: values("25") }, saved_at: "2026-12-08T12:00:00Z" },
        local: { payload: { values: values("20") }, saved_at: "2026-12-08T10:00:00Z", synced: true },
    });
    await settle();
    assert.equal($(window, '[name="q__e2__1"]').value, "25");
});

test("the edit-window countdown follows the SERVER clock, not the device clock", async (t) => {
    // Cihaz saatı 70 dəq irəlidə: server vaxtına görə pəncərənin 50 dəqiqəsi qalıb.
    const serverNowSec = Math.floor((Date.now() - 70 * 60 * 1000) / 1000);
    const until = new Date((serverNowSec + 50 * 60) * 1000).toISOString();
    const window = makeWindow(t, { rows: row("e1", "10", { until }), serverNow: serverNowSec });
    await settle();
    window.EMSExamScoreEntryDraft.tick();
    const tr = $(window, "[data-ese-row]");
    assert.equal(tr.getAttribute("data-final"), "0", "the row must not turn final early");
    assert.match(tr.querySelector("[data-ese-window]").textContent, /^(49|50):\d\d · left$/);
});

test("window closes with an unsaved change: a lasting warning (name, old → new) instead of silent loss", async (t) => {
    const soon = new Date(Date.now() + 60 * 1000).toISOString();
    const window = makeWindow(t, { rows: row("e1", "10", { until: soon }) });
    await settle();
    const select = $(window, '[name="q__e1__1"]');
    select.value = "25";
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
    $(window, "[data-ese-row]").setAttribute("data-edit-until", new Date(Date.now() - 1000).toISOString());
    window.EMSExamScoreEntryDraft.tick();
    const warning = $(window, "[data-ese-window-lost]");
    assert.ok(warning, "warning is shown");
    assert.equal(warning.textContent, "CLOSED: Tələbə e1: 10 → 25. HINT");
    const stored = JSON.parse(window.localStorage.getItem(KEY));
    assert.equal(stored.payload.lost.length, 1, "the warning is kept in the draft for the next visit");
});

test("reopened later: the kept warning is shown again while the database still has the old value", async (t) => {
    const lost = [{ id: "e1", name: "Tələbə e1", old: "10", value: "25", init: init("10", "10") }];
    const window = makeWindow(t, {
        rows: row("e1", "10"),
        local: { payload: { values: {}, lost }, saved_at: "2026-12-08T10:00:00Z", synced: false },
    });
    await settle();
    const warning = $(window, "[data-ese-window-lost]");
    assert.ok(warning);
    assert.match(warning.textContent, /Tələbə e1: 10 → 25/);
});

/* ── Yoxlama 2026-12-24 ─────────────────────────────────────────────────────── */

const type = (window, name, value) => {
    const select = $(window, `[name="${name}"]`);
    select.value = value;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
};

test("a filtered list keeps the unsaved scores of the students that are not shown", async (t) => {
    const payload = { values: { ...values("20"), e9: { q: ["25"], score: "25", appeal: "", init: init("", "") } } };
    const window = makeWindow(t, { server: { payload, saved_at: "2026-12-24T01:00:00Z" } });
    await settle();
    assert.match($(window, "[data-ese-draft-status]").textContent, /hidden 1/);
    type(window, "q__e1__1", "25");
    window.EMSExamScoreEntryDraft.save();
    const kept = () => JSON.parse(window.localStorage.getItem(KEY)).payload.values;
    assert.deepEqual(Object.keys(kept()).sort(), ["e1", "e2", "e9"]);
    assert.equal(kept().e9.score, "25");
    type(window, "q__e1__1", "10");
    type(window, "q__e2__1", "");
    window.EMSExamScoreEntryDraft.save();
    assert.deepEqual(Object.keys(kept()), ["e9"], "a clean page does not delete the hidden rows");
});

test("a local draft of hidden rows survives even when nothing on the page is restored", async (t) => {
    const e9 = { q: ["25"], score: "25", appeal: "", init: init("", "") };
    const window = makeWindow(t, { local: { payload: { values: { e9 } }, saved_at: "2026-12-24T01:00:00Z", synced: true } });
    await settle();
    assert.ok(window.localStorage.getItem(KEY));
    type(window, "q__e2__1", "5");
    window.EMSExamScoreEntryDraft.save();
    assert.deepEqual(Object.keys(JSON.parse(window.localStorage.getItem(KEY)).payload.values).sort(), ["e2", "e9"]);
});

test("an untouched row whose visible parts do not add up keeps its total and does not send the parts", async (t) => {
    const partial = row("e1", "10").replace(/(name="score__e1"[^>]*) value="10"/, '$1 value="45"').replace(/(data-ese-score data-initial=)"10"/, '$1"45"').replace('max="30"', 'max="50"');
    const window = makeWindow(t, { rows: partial });
    await settle();
    const tr = $(window, "[data-ese-row]");
    const total = $(window, '[name="score__e1"]');
    const select = tr.querySelector("[data-ese-q]");
    assert.equal(total.value, "45");
    assert.equal(tr.classList.contains("is-dirty"), false);
    assert.equal(select.hasAttribute("name"), false, "the server must not recompute the total from part of the cells");
    select.value = "20";
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal(select.name, "q__e1__1");
    assert.equal(total.value, "20");
});

test("typing above the maximum says so", async (t) => {
    const window = makeWindow(t);
    $(window, "#eseI18n").setAttribute("data-msg-over-max", "at most %(max)s");
    const shown = [];
    window.EMSToast = { show: (text) => shown.push(text) };
    window.eval(read("apps/accounts/static/accounts/js/exam_score_entry_keys.js"));
    await settle();
    const toggle = $(window, "[data-ese-qtoggle]");
    ["3", "5"].forEach((key) => toggle.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
    assert.deepEqual(shown, ["at most 30"]);
});
