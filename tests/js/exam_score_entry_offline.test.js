/* ═══════════════════════════════════════════════════════════════════════════
   «İmtahan balının daxil edilməsi» — internet kəsiləndə (sahib 2026-12-08: «internet gedə, save olmaya bilər —
   bax, yoxla, önünü al»).

   * Bərpa: server və brauzer qaralamasından YENİSİ seçilir (oflayn yazılan brauzer qaralaması təzədir).
   * Qaralama sətri `init` (o anda bazadakı dəyərlər) daşıyır — bazada sonradan dəyişmiş sətir bərpa OLUNMUR;
     heç nə bərpa olunmadısa banner yoxdur və köhnə brauzer qaralaması silinir.
   * Server qaralaması yazılmırsa zolaq «bu cihazda saxlanıldı» deyir.
   * «Təsdiq et» (tam səhifə POST) əvvəl bağlantını yoxlayır: yoxdursa göndəriş dayanır, dialoqda mətn çıxır.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + exam_score_entry + _columns + _confirm + _draft).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const INIT = read("static/js/ems_ajax_init.js");
const ENTRY = read("apps/accounts/static/accounts/js/exam_score_entry.js");
const COLUMNS = read("apps/accounts/static/accounts/js/exam_score_entry_columns.js");
const APPEAL = read("apps/accounts/static/accounts/js/exam_score_entry_appeal.js");
const CLOCK = read("apps/accounts/static/accounts/js/exam_score_entry_clock.js"); // bağlantı yoxlaması + server saatı
const CONFIRM = read("apps/accounts/static/accounts/js/exam_score_entry_confirm.js");
const WINDOW = read("apps/accounts/static/accounts/js/exam_score_entry_window.js");
const DRAFT = read("apps/accounts/static/accounts/js/exam_score_entry_draft_store.js") + "\n" + read("apps/accounts/static/accounts/js/exam_score_entry_draft.js");

const KEY = "ese-draft:u1:o1:midterm";

/* Açıq (yekun olmayan) sətir, tək sütun, midterm 30 — `_roster.html` atributları. */
function row(enrollment, value) {
    const options = ['<option value="">—</option>']
        .concat(["5", "10", "20", "25"].map((v) => `<option value="${v}"${v === value ? " selected" : ""}>${v}</option>`))
        .join("");
    return (
        `<tr data-ese-row data-locked="0" data-enrollment="${enrollment}" data-final="0" data-has-score="${value ? 1 : 0}"` +
        ' data-is-changed="0" data-barred="0" data-bonus="0">' +
        `<td data-ese-qcell="1"><div data-ese-qwrap>` +
        `<select name="q__${enrollment}__1" data-ese-q="1" data-initial="${value}" data-max="">${options}</select>` +
        `<button type="button" class="bootstrap-single-select__toggle" data-ese-qtoggle>` +
        `<span class="bootstrap-single-select__label-text">${value || "—"}</span></button></div></td>` +
        `<td data-ese-final-cell><input type="number" name="score__${enrollment}" max="30" readonly value="${value}"` +
        ` data-ese-score data-initial="${value}"><output data-ese-effective></output></td>` +
        "<td><span data-ese-status></span></td></tr>"
    );
}

function makeWindow({ local, server, fetchImpl, online = true } = {}) {
    const html =
        '<!doctype html><html><body><section data-profile-section-panel="exam-score-entry">' +
        '<div class="ese" data-ese-root data-user="u1" data-offering="o1" data-assessment="midterm" data-org="g1"' +
        ' data-draft-url="/accounts/imtahan-bali/qaralama/">' +
        '<form data-ese-form method="post" action="/accounts/imtahan-bali/">' +
        '<input type="hidden" data-ese-question-maxes value="30">' +
        "<table><tbody>" + row("e1", "10") + row("e2", "") + "</tbody></table>" +
        '<span data-ese-draft-status></span><p data-ese-summary></p>' +
        '<div id="eseSaveDialog"><p data-ese-dialog-error hidden></p>' +
        '<button type="submit" data-ese-confirm>ok</button></div>' +
        "</form></div>" +
        '<div id="eseI18n" data-draft-restored="restored" data-draft-saved="saved" data-draft-local="local"' +
        ' data-draft-discard="discard" data-save-offline="offline" data-save-session="session"></div>' +
        "</section></body></html>";
    const virtualConsole = new VirtualConsole(); // jsdom «form submission not implemented» səsini susdur
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/accounts/imtahan-bali/", virtualConsole });
    const { window } = dom;
    Object.defineProperty(window.navigator, "onLine", { value: online, configurable: true });
    if (local) window.localStorage.setItem(KEY, JSON.stringify(local));
    const draftCalls = [];
    window.EMSCore = {
        fetchJSON: (url, options) => {
            draftCalls.push({ url, options: options || {} });
            if (!options || !options.method) return Promise.resolve({ ok: true, draft: server ? server.payload : null, saved_at: server ? server.saved_at : "" });
            return server === "down" ? Promise.reject(new TypeError("Failed to fetch")) : Promise.resolve({ ok: true });
        },
    };
    const pings = [];
    window.fetch = (url, options) => {
        pings.push(url);
        return fetchImpl ? fetchImpl(url, options) : Promise.resolve({ status: 200, redirected: false });
    };
    window.eval(INIT);
    window.eval(ENTRY);
    window.eval(COLUMNS);
    window.eval(APPEAL);
    window.eval(CLOCK);
    window.eval(CONFIRM);
    window.eval(WINDOW);
    window.eval(DRAFT);
    return { window, draftCalls, pings };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const $ = (window, selector) => window.document.querySelector(selector);
const init = (q, score) => ({ q: [q], score, appeal: "" });

test("the newer browser draft (written offline) wins over an older server draft", async () => {
    const { window } = makeWindow({
        server: { payload: { values: { e2: { q: ["5"], score: "5", appeal: "", init: init("", "") } } }, saved_at: "2026-12-08T10:00:00Z" },
        local: { payload: { values: { e2: { q: ["20"], score: "20", appeal: "", init: init("", "") } } }, saved_at: "2026-12-08T10:05:00Z" },
    });
    await settle();
    assert.equal($(window, '[name="q__e2__1"]').value, "20");
    assert.ok($(window, "[data-ese-draftbar]"), "the restore banner is shown");
    window.close();
});

test("the server draft still wins when it is the newer one", async () => {
    const { window } = makeWindow({
        server: { payload: { values: { e2: { q: ["25"], score: "25", appeal: "", init: init("", "") } } }, saved_at: "2026-12-08T10:09:00Z" },
        local: { payload: { values: { e2: { q: ["20"], score: "20", appeal: "", init: init("", "") } } }, saved_at: "2026-12-08T10:05:00Z" },
    });
    await settle();
    assert.equal($(window, '[name="q__e2__1"]').value, "25");
    window.close();
});

test("a row changed in the database since the draft (saved / corrected) is NOT restored; the stale local draft is dropped", async () => {
    // Qaralama yazılanda e1 bazada «5» idi; indi bazada «10» (uğurlu yazı) — köhnə qaralama tətbiq olunmamalıdır.
    const { window } = makeWindow({
        local: { payload: { values: { e1: { q: ["20"], score: "20", appeal: "", init: init("5", "5") } } }, saved_at: "2026-12-08T10:05:00Z" },
    });
    await settle();
    assert.equal($(window, '[name="q__e1__1"]').value, "10", "the database value stays");
    assert.equal($(window, "[data-ese-draftbar]"), null, "no misleading «draft restored» banner");
    assert.equal(window.localStorage.getItem(KEY), null, "the stale browser draft is removed");
    window.close();
});

test("an old draft without `init` is still restored as before", async () => {
    const { window } = makeWindow({
        local: { payload: { values: { e2: { q: ["20"], score: "20", appeal: "" } } }, saved_at: "2026-12-08T10:05:00Z" },
    });
    await settle();
    assert.equal($(window, '[name="q__e2__1"]').value, "20");
    window.close();
});

test("when the server draft cannot be written the bar says the draft is kept on this device", async () => {
    const { window } = makeWindow({ server: "down" });
    await settle();
    const select = $(window, '[name="q__e2__1"]');
    select.value = "20";
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
    window.EMSExamScoreEntryDraft.persist();
    await settle();
    assert.match($(window, "[data-ese-draft-status]").textContent, /^local · \d\d:\d\d$/);
    const local = JSON.parse(window.localStorage.getItem(KEY));
    assert.equal(local.payload.values.e2.q[0], "20");
    assert.deepEqual(local.payload.values.e2.init, { q: [""], score: "", appeal: "" });
    window.close();
});

test("«Təsdiq et» offline: the POST is held, the dialog explains, nothing is marked as submitting", async () => {
    const { window, pings } = makeWindow({ online: false });
    await settle();
    const form = $(window, "[data-ese-form]");
    const ev = new window.Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(ev);
    await settle();
    assert.equal(ev.defaultPrevented, true);
    assert.equal(pings.length, 0, "navigator.onLine=false is enough — no ping");
    const box = $(window, "[data-ese-dialog-error]");
    assert.equal(box.hidden, false);
    assert.equal(box.textContent, "offline");
    assert.equal($(window, "[data-ese-root]").getAttribute("data-submitting"), null);
    assert.equal($(window, "[data-ese-confirm]").disabled, false, "the teacher can press again later");
    window.close();
});

test("«Təsdiq et» with Wi-Fi but no internet: the ping fails, the POST is held", async () => {
    const { window, pings } = makeWindow({ fetchImpl: () => Promise.reject(new TypeError("Failed to fetch")) });
    await settle();
    const ev = new window.Event("submit", { bubbles: true, cancelable: true });
    $(window, "[data-ese-form]").dispatchEvent(ev);
    await settle();
    assert.equal(ev.defaultPrevented, true);
    assert.equal(pings.length, 1);
    assert.match(pings[0], /^\/accounts\/imtahan-bali\/qaralama\/\?offering=o1&assessment=midterm&org=g1$/);
    assert.equal($(window, "[data-ese-dialog-error]").textContent, "offline");
    window.close();
});

test("«Təsdiq et» after the session expired (login redirect) says so", async () => {
    const { window } = makeWindow({ fetchImpl: () => Promise.resolve({ status: 200, redirected: true }) });
    await settle();
    $(window, "[data-ese-form]").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await settle();
    assert.equal($(window, "[data-ese-dialog-error]").textContent, "session");
    window.close();
});

test("«Təsdiq et» online: after the ping the same form is submitted for real (once)", async () => {
    const { window, pings } = makeWindow();
    await settle();
    const form = $(window, "[data-ese-form]");
    const submits = [];
    form.addEventListener("submit", (event) => submits.push(event.defaultPrevented));
    form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await settle();
    await settle();
    assert.equal(pings.length, 1);
    assert.equal(submits.length, 2, "the held submit + the real one");
    assert.equal($(window, "[data-ese-root]").getAttribute("data-submitting"), "1");
    assert.equal($(window, "[data-ese-confirm]").disabled, true, "double submit is blocked");
    window.close();
});

test("coming back with «Back» (bfcache) re-enables the confirm button", async () => {
    const { window } = makeWindow();
    await settle();
    const host = $(window, "[data-ese-root]");
    host.setAttribute("data-submitting", "1");
    $(window, "[data-ese-confirm]").disabled = true;
    const ev = new window.Event("pageshow");
    Object.defineProperty(ev, "persisted", { value: true });
    window.dispatchEvent(ev);
    assert.equal(host.getAttribute("data-submitting"), null);
    assert.equal($(window, "[data-ese-confirm]").disabled, false);
    window.close();
});
