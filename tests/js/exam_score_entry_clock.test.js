/* ═══════════════════════════════════════════════════════════════════════════
   İmtahan balı — pəncərə SERVER saatı ilə və VAXTINDA bağlanır (QA 2026-12-18, sahib: «server bağladığı anda ekran
   artıq bağlı olsun; server rədd edən dəyər ekranda yazılmış / dəyişdirilə bilən kimi görünməsin»).

   1. Sətir server saatı ilə, son andan 3 s ƏVVƏL bağlanır (cihaz saatı geridə olsa da); dəqiq taymer 1 s-lik
      addımı gözləmir; qaralama cavabındakı `server_now_ms` saatı dəqiqləşdirir.
   2. Bağlanan sətrin yazılmamış S-xanaları / balı bazadakı dəyərə qayıdır (əvvəl S1=25 qalırdı, cəm 10, «Yekun»).
   3. Vaxtı keçmiş xanaya klik — əvvəl bağlanır, hadisə komponentə çatmır.
   4. Təsdiq: yoxlama gedərkən dialoqun sadaladığı sətir bağlanırsa göndəriş dayanır, sətir adı ilə xətada.
   5. «Təkrar imtahan (25%)» xanası da server saatı + dəqiq taymerlə bağlanır, itən dəyişiklik zolağa düşür.
   Fayllar OLDUĞU KİMİ icra olunur.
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
    "apps/accounts/static/accounts/js/exam_score_entry_appeal.js",
    "apps/accounts/static/accounts/js/exam_score_entry_retake.js",
    "apps/accounts/static/accounts/js/exam_score_entry_clock.js",
    "apps/accounts/static/accounts/js/exam_score_entry_confirm.js",
    "apps/accounts/static/accounts/js/exam_score_entry_window.js",
    "apps/accounts/static/accounts/js/exam_score_entry_draft_store.js",
    "apps/accounts/static/accounts/js/exam_score_entry_draft.js",
].map(read);

const CONFIG = {
    letter_bands: [[91, "A"], [81, "B"], [71, "C"], [61, "D"], [51, "E"], [0, "F"]],
    min_final_exam_score: 17,
    pass_threshold: 51,
};

const iso = (ms) => new Date(ms).toISOString();

function row(enrollment, value, { until = "", retake = null } = {}) {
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
        '<td data-ese-entry="30">30</td>' +
        (retake !== null // 25 % xanası (`retake` — onun `data-edit-until`-i)
            ? '<td><div data-ese-rt-wrap><select name="retake__' + enrollment + '" data-ese-rt="score" data-on="1"' +
              ' data-rt-mode="" data-why="" data-initial="" data-rt-max="50" data-max="" data-student="Əliyev Əli"' +
              ` data-edit-until="${retake}"><option value="">—</option></select>` +
              '<button type="button" class="bootstrap-single-select__toggle" data-ese-rt-toggle>' +
              '<span class="bootstrap-single-select__label-text">—</span></button></div></td>'
            : "") +
        '<td><b data-ese-total></b><span data-ese-letter></span><span data-ese-status></span><span data-ese-window></span></td></tr>'
    );
}

function makeWindow(t, { rows, serverNowMs, serverReply = {} } = {}) {
    const html =
        '<!doctype html><html><body><section data-profile-section-panel="exam-score-entry">' +
        '<div class="ese" data-ese-root data-user="u1" data-offering="o1" data-assessment="final" data-org="g1"' +
        ` data-draft-url="/accounts/imtahan-bali/qaralama/" data-server-now-ms="${serverNowMs || ""}">` +
        `<script id="ese-confirm-config" type="application/json">${JSON.stringify(CONFIG)}</script>` +
        '<form data-ese-form method="post" action="/accounts/imtahan-bali/">' +
        '<input type="hidden" data-ese-question-maxes value="30">' +
        '<table><thead><tr><th data-ese-rt-head data-msg-invalid="etibarsız" data-msg-summary="25%"' +
        ' data-label-score="25%" data-label-appeal="25% apel."></th></tr></thead><tbody>' +
        rows +
        "</tbody></table>" +
        '<span data-ese-draft-status></span><p data-ese-summary></p>' +
        '<div id="eseSaveDialog"><p data-ese-dialog-error hidden></p>' +
        '<button type="submit" data-ese-confirm>ok</button></div>' +
        "</form></div>" +
        '<div id="eseI18n" data-draft-restored="restored" data-draft-saved="saved" data-draft-local="local"' +
        ' data-draft-discard="discard" data-save-offline="offline" data-save-session="session"' +
        ' data-window-closed="CLOSED:" data-window-closed-hint="HINT" data-window-left="left"></div>' +
        "</section></body></html>";
    const dom = new JSDOM(html, {
        runScripts: "outside-only",
        url: "http://localhost/accounts/imtahan-bali/",
        virtualConsole: new VirtualConsole(),
    });
    const { window } = dom;
    t.after(() => window.close());
    window.EMSCore = {
        fetchJSON: (url, options) => {
            if (!options || !options.method) {
                return Promise.resolve({ ok: true, draft: null, saved_at: "", ...serverReply });
            }
            return Promise.resolve({ ok: true });
        },
    };
    window.fetch = () => Promise.resolve({ status: 200, redirected: false, json: () => Promise.resolve({ ok: true }) });
    SCRIPTS.forEach((code) => window.eval(code));
    window.clearInterval(window.__eseCountdown); // 1 s addım yoxdur — yalnız dəqiq taymer / klik / test
    return window;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const $ = (window, selector) => window.document.querySelector(selector);

function choose(window, select, value) {
    if (!select.querySelector(`option[value="${value}"]`)) {
        const option = window.document.createElement("option");
        option.value = value;
        option.textContent = value;
        select.appendChild(option);
    }
    select.value = value;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
}

test("rows lock by the SERVER clock 3 s before the deadline, even when the PC clock is 10 min behind", async (t) => {
    const server = Date.now() + 10 * 60 * 1000;
    const window = makeWindow(t, {
        serverNowMs: server,
        rows: row("e1", "10", { until: iso(server + 2000) }) + row("e2", "10", { until: iso(server + 20000) }),
    });
    await wait(0);
    window.EMSExamScoreEntryDraft.tick();
    const [e1, e2] = window.document.querySelectorAll("[data-ese-row]");
    assert.equal(e1.getAttribute("data-final"), "1", "inside the 3 s margin — locked now");
    assert.equal($(window, '[name="q__e1__1"]').disabled, true);
    assert.equal(e2.getAttribute("data-final"), "0");
    assert.match(e2.querySelector("[data-ese-window]").textContent, /^0:1[67] · left$/, "countdown ends at the lock moment");
});

test("a precise timer locks the row on time without waiting for the 1 s step", async (t) => {
    const now = Date.now();
    const window = makeWindow(t, { serverNowMs: now, rows: row("e1", "10", { until: iso(now + 3000 + 250) }) });
    await wait(0);
    assert.equal($(window, "[data-ese-row]").getAttribute("data-final"), "0");
    await wait(600);
    assert.equal($(window, "[data-ese-row]").getAttribute("data-final"), "1");
});

test("draft replies with server_now_ms refine the clock (render time is only a lower bound)", async (t) => {
    const now = Date.now();
    const window = makeWindow(t, { serverNowMs: now, rows: row("e1", "10"), serverReply: { server_now_ms: now + 5 * 60 * 1000 } });
    await wait(10);
    const offset = window.EMSExamScoreEntryClock.now($(window, "[data-ese-root]")) - Date.now();
    assert.ok(Math.abs(offset - 5 * 60 * 1000) < 2000, `offset ${offset}`);
});

test("the window closes with an unsaved S-cell: cell, total and label go back to the stored value; banner keeps old → new", async (t) => {
    const now = Date.now();
    const window = makeWindow(t, { serverNowMs: now, rows: row("e1", "10", { until: iso(now + 60000) }) });
    await wait(0);
    const select = $(window, '[name="q__e1__1"]');
    choose(window, select, "25");
    assert.equal($(window, '[name="score__e1"]').value, "25");
    $(window, "[data-ese-row]").setAttribute("data-edit-until", iso(now - 1000));
    window.EMSExamScoreEntryDraft.tick();
    assert.equal(select.value, "10", "the S-cell shows what the server stores");
    assert.equal(select.disabled, true);
    assert.equal($(window, "[data-ese-qtoggle] .bootstrap-single-select__label-text").textContent, "10");
    assert.equal($(window, '[name="score__e1"]').value, "10");
    assert.equal($(window, "[data-ese-window-lost]").textContent, "CLOSED: Tələbə e1: 10 → 25. HINT");
});

test("clicking a cell whose window already passed locks it first; the click never reaches the component", async (t) => {
    const now = Date.now();
    const window = makeWindow(t, { serverNowMs: now, rows: row("e1", "10", { until: iso(now + 60000) }) });
    await wait(0);
    const select = $(window, '[name="q__e1__1"]');
    choose(window, select, "25");
    $(window, "[data-ese-row]").setAttribute("data-edit-until", iso(now - 1000)); // taymer hələ işləməyib
    let reached = 0;
    window.document.addEventListener("mousedown", () => {
        reached += 1;
    });
    const event = new window.MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
    $(window, "[data-ese-qtoggle]").dispatchEvent(event);
    assert.equal(reached, 0);
    assert.equal(event.defaultPrevented, true);
    assert.equal(select.disabled, true);
    assert.equal(select.value, "10");
});

test("confirm: a listed row whose window closes before the POST can land — submit stops and names it", async (t) => {
    const now = Date.now();
    const window = makeWindow(t, {
        serverNowMs: now,
        rows: row("e1", "10", { until: iso(now + 4500) }) + row("e2", ""), // e1: 1.5 s açıqdır, göndəriş gecikəcək
    });
    await wait(0);
    choose(window, $(window, '[name="q__e1__1"]'), "25");
    choose(window, $(window, '[name="q__e2__1"]'), "20");
    const host = $(window, "[data-ese-root]");
    $(window, "[data-ese-confirm]").click();
    await wait(10);
    const error = $(window, "[data-ese-dialog-error]");
    assert.equal(error.hidden, false);
    assert.equal(error.textContent, "CLOSED: Tələbə e1. HINT");
    assert.equal(host.getAttribute("data-submitting"), null, "nothing was posted");
    assert.equal($(window, '[name="q__e1__1"]').value, "10", "e1 reverted on screen");
    assert.equal($(window, '[name="q__e2__1"]').value, "20", "e2 untouched");
    assert.match($(window, "[data-ese-window-lost]").textContent, /Tələbə e1: 10 → 25/);
    $(window, "[data-ese-confirm]").click(); // yenidən — qalan sətir (e2) göndərilir
    await wait(10);
    assert.equal(host.getAttribute("data-submitting"), "1");
});

test("25% cell: locks by the SERVER clock on time (PC clock 10 min behind); the lost change goes to the banner", async (t) => {
    const server = Date.now() + 10 * 60 * 1000;
    const window = makeWindow(t, { serverNowMs: server, rows: row("e1", "40", { retake: iso(server + 3000 + 300) }) });
    await wait(0);
    const select = $(window, '[data-ese-rt="score"]');
    assert.equal(select.disabled, false, "open while the server window is open");
    choose(window, select, "35");
    await wait(600);
    assert.equal(select.disabled, true, "locked by the precise timer (device clock would keep it open 10 min)");
    assert.equal(select.value, "", "reverted to the stored value");
    assert.equal($(window, "[data-ese-rt-toggle] .bootstrap-single-select__label-text").textContent, "—");
    assert.match($(window, "[data-ese-window-lost]").textContent, /25% — Əliyev Əli: — → 35/);
});

test("25% lost change survives a reload: the kept banner is shown again while the database is unchanged", async (t) => {
    const server = Date.now();
    const lost = [{
        id: "e1:rt:score",
        row: "e1",
        name: "25% — Əliyev Əli",
        old: "",
        value: "35",
        init: { q: ["40"], score: "40", appeal: "", rt: { s: "", a: "" } },
    }];
    const window = makeWindow(t, {
        serverNowMs: server,
        rows: row("e1", "40", { retake: "" }),
        serverReply: { draft: { values: {}, lost }, saved_at: iso(server) },
    });
    await wait(10);
    assert.match($(window, "[data-ese-window-lost]").textContent, /25% — Əliyev Əli: — → 35/);
});
