/* ═══════════════════════════════════════════════════════════════════════════
   «İmtahan balının daxil edilməsi» — «Təkrar imtahan (25%)» + apellyasiyası xanaları və tələbə «İmtahan şansı»
   dialoqu (sahib 2026-12-09).

   Yoxlanır: xana normalda bağlıdır (tooltip = səbəb), `data-rt-mode="correction"` xanası yalnız RİM rejimində açılır;
   dəyişiklik API-də görünür, yekun / hərf önbaxışı 25 % balından hesablanır (əsas imtahan balını əvəz edir);
   qaralama dəyərləri bərpa olunur; adına klik dialoqu JSON-la doldurur, «Digər» sərbəst mətn tələb edir, sənədsiz
   göndərmə dayandırılır, uğurdan sonra sətrin 25 % xanası YERİNDƏ açılır.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + exam_score_entry + _retake + _chance).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const INIT = read("static/js/ems_ajax_init.js");
const ENTRY = read("apps/accounts/static/accounts/js/exam_score_entry.js");
const RETAKE = read("apps/accounts/static/accounts/js/exam_score_entry_retake.js");
const CHANCE = read("apps/accounts/static/accounts/js/exam_score_entry_chance.js");

const CONFIG = {
    letter_bands: [[91, "A"], [81, "B"], [71, "C"], [61, "D"], [51, "E"], [0, "F"]],
    min_final_exam_score: 17,
    pass_threshold: 51,
};

function cell(kind, { on = "0", mode = "", initial = "", why = "Şans verilməyib" } = {}) {
    const name = kind === "score" ? "retake__e1" : "retake_appeal__e1";
    return (
        `<td><div data-ese-rt-wrap><select name="${name}" data-ese-rt="${kind}" data-on="${on}" data-rt-mode="${mode}"` +
        ` data-why="${why}" data-initial="${initial}" data-rt-max="50" data-max="" data-student="Əliyev Əli" disabled>` +
        `<option value="">—</option>${initial ? `<option value="${initial}" selected>${initial}</option>` : ""}</select>` +
        '<button type="button" class="bootstrap-single-select__toggle" data-ese-rt-toggle disabled>' +
        '<span class="bootstrap-single-select__label-text">—</span></button></div></td>'
    );
}

const CHANCE_BODY =
    '<div class="ems-overlay" id="eseChanceDialog" hidden><div data-ese-chance-body data-url="/accounts/imtahan-bali/sans/"' +
    ' data-msg-load="yüklənmədi" data-msg-exam="imtahan" data-msg-reason="səbəb" data-msg-document="sənəd lazımdır"' +
    ' data-msg-note="qeyd __N__" data-msg-free-text="Digər mətn __N__" data-msg-reference="əmr" data-msg-no-exam="yoxdur"' +
    ' data-msg-empty="boş" data-label-by="verən" data-label-document="sənəd" data-label-retake-on="açıqdır"' +
    ' data-label-note="Qeyd" data-label-free-text="Səbəbi yazın" data-label-by-document="sənədlə">' +
    "<b data-ese-chance-student></b><span data-ese-chance-username></span><p data-ese-chance-status></p>" +
    "<p data-ese-chance-msg hidden></p><ul data-ese-chance-grants></ul><p data-ese-chance-empty hidden></p>" +
    '<form data-ese-chance-form><select name="reason" data-ese-chance-reason></select><p data-ese-chance-why hidden></p>' +
    '<select name="exam_id" data-ese-chance-exam></select><div data-ese-chance-ref hidden>' +
    '<input name="reference_number" data-ese-chance-ref-number><input type="date" name="reference_date" data-ese-chance-ref-date></div>' +
    '<label data-ese-chance-note-wrap hidden><span data-ese-chance-note-label></span><textarea name="note" data-ese-chance-note></textarea></label>' +
    '<input type="file" name="document" data-ese-chance-document><p data-ese-chance-error hidden></p>' +
    '<button type="submit" data-ese-chance-submit>OK</button></form></div></div>';

function payload(overrides = {}) {
    return {
        ok: true,
        student: { name: "Əliyev Əli", username: "ali" },
        can_grant: true,
        exams: [{ id: 5, title: "CS201 yekun", date: "20.12.2026" }],
        reasons: [
            { value: "retake_25", label: "25% müraciəti", needs_reference: false, needs_note: false, free_text: false, disabled: false, why: "" },
            { value: "technical", label: "Texniki problem", needs_reference: false, needs_note: true, free_text: false, disabled: false, why: "" },
            { value: "other", label: "Digər", needs_reference: false, needs_note: true, free_text: true, disabled: false, why: "" },
        ],
        note_min: 10,
        grants: [],
        row: { score_on: false, score_why: "Şans verilməyib", needs_mode: "", appeal_on: false, appeal_why: "", granted: false },
        ...overrides,
    };
}

function makeWindow({ score = {}, appeal = {}, mode = "" } = {}) {
    const html =
        '<!doctype html><html><body><section data-profile-section-panel="exam-score-entry">' +
        `<div class="ese" data-ese-root data-offering="o1" data-org="" data-assessment="final" data-change-mode="${mode}">` +
        `<script id="ese-confirm-config" type="application/json">${JSON.stringify(CONFIG)}</script>` +
        '<table><thead><tr><th data-ese-rt-head data-msg-invalid="etibarsız" data-msg-summary="25% dəyişikliyi"' +
        ' data-label-score="Təkrar imtahan (25%)" data-label-appeal="Təkrar imtahan apellyasiyası"></th></tr></thead><tbody>' +
        '<tr data-ese-row data-enrollment="e1" data-bonus="0" data-barred="0" data-concession="0">' +
        '<td><span class="ese-student" data-ese-chance-open="e1" role="button" tabindex="0">Əliyev Əli</span></td>' +
        '<td data-ese-entry="30">30</td>' +
        `${cell("score", score)}${cell("appeal", appeal)}` +
        '<td><b data-ese-total data-initial="40">40</b><span data-ese-letter data-initial="F">F</span></td></tr>' +
        `</tbody></table>${CHANCE_BODY}</div></section></body></html>`;
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/accounts/profile/" });
    const { window } = dom;
    window.eval(INIT);
    window.eval(ENTRY);
    window.eval(RETAKE);
    window.eval(CHANCE);
    window.EMSOverlay = {
        opened: [],
        open(el) {
            el.hidden = false;
            this.opened.push(el.id);
        },
    };
    window.EMSReady && window.document.dispatchEvent(new window.Event("DOMContentLoaded"));
    window.EMSExamScoreEntryRetake.apply(window.document.querySelector("[data-ese-root]"));
    return window;
}

const $ = (window, selector) => window.document.querySelector(selector);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function choose(window, select, value) {
    if (!select.querySelector(`option[value="${value}"]`)) {
        const option = window.document.createElement("option");
        option.value = value;
        option.textContent = value;
        select.appendChild(option);
    }
    select.disabled = false;
    select.value = value;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
}

test("cells are closed by default with the reason as tooltip", () => {
    const window = makeWindow();
    const score = $(window, '[data-ese-rt="score"]');
    const toggle = score.closest("[data-ese-rt-wrap]").querySelector("[data-ese-rt-toggle]");
    assert.equal(score.disabled, true);
    assert.equal(toggle.disabled, true);
    assert.equal(toggle.getAttribute("title"), "Şans verilməyib");
    window.close();
});

test("open cell: change is listed and the total/letter preview uses the retake score", () => {
    const window = makeWindow({ score: { on: "1", why: "" } });
    const host = $(window, "[data-ese-root]");
    const score = $(window, '[data-ese-rt="score"]');
    assert.equal(score.disabled, false);
    choose(window, score, "41");
    const changes = window.EMSExamScoreEntryRetake.changes(host);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].value, "41");
    assert.equal(changes[0].appeal, false);
    assert.equal($(window, "[data-ese-total]").textContent, "71"); // 30 + 41 — əsas imtahan balı əvəz olunur
    assert.equal($(window, "[data-ese-letter]").textContent, "C");
    const preview = window.EMSExamScoreEntryRetake.preview($(window, "[data-ese-row]"), 10);
    assert.equal(preview.failed, true); // minimum imtahan balı (17) yoxdur
    window.close();
});

test("correction-only cell opens only in the RİM mode and reverts when the mode is left", async () => {
    const window = makeWindow({ score: { on: "1", mode: "correction", initial: "40", why: "pəncərə bitib" } });
    const host = $(window, "[data-ese-root]");
    const score = $(window, '[data-ese-rt="score"]');
    assert.equal(score.disabled, true);
    host.setAttribute("data-change-mode", "correction");
    window.EMSExamScoreEntryRetake.apply(host);
    assert.equal(score.disabled, false);
    choose(window, score, "45");
    assert.equal(window.EMSExamScoreEntryRetake.changes(host).length, 1);
    host.setAttribute("data-change-mode", "");
    window.EMSExamScoreEntryRetake.apply(host);
    assert.equal(score.disabled, true);
    assert.equal(score.value, "40");
    assert.equal(window.EMSExamScoreEntryRetake.changes(host).length, 0);
    window.close();
});

test("draft hooks: values, dirty and restore", () => {
    const window = makeWindow({ score: { on: "1", why: "" }, appeal: { on: "0" } });
    const row = $(window, "[data-ese-row]");
    const api = window.EMSExamScoreEntryRetake;
    assert.deepEqual({ ...api.initials(row) }, { s: "", a: "" });
    assert.equal(api.dirty(row), false);
    api.restore(row, { s: "38", a: "44" });
    assert.equal($(window, '[data-ese-rt="score"]').value, "38");
    assert.equal($(window, '[data-ese-rt="appeal"]').value, ""); // bağlı xana bərpa olunmur
    assert.equal(api.dirty(row), true);
    assert.equal(api.differs(row, { s: "38", a: "" }), false);
    window.close();
});

test("draft keeps the appeal teacher and reason of the retake cell", () => {
    const window = makeWindow({ score: { on: "1", why: "" }, appeal: { on: "1", why: "", initial: "" } });
    const row = $(window, "[data-ese-row]");
    let meta = ["", "Aygün Məmmədova", ""];
    window.EMSExamScoreEntryAppeal = {
        documented: () => !!(meta[0] || meta[1]),
        meta: (select, values) => (meta = values || meta),
    };
    const api = window.EMSExamScoreEntryRetake;
    const item = { ...api.values(row) };
    assert.deepEqual(item.m, ["", "Aygün Məmmədova", ""]);
    meta = ["", "", ""];
    const host = $(window, "[data-ese-root]");
    api.apply(host);
    api.restore(row, { s: "", a: "44" });
    assert.equal(api.invalid(host), $(window, '[data-ese-rt="appeal"]'), "a score without a teacher is held");
    api.restore(row, { ...item, a: "44" });
    assert.equal(meta[1], "Aygün Məmmədova");
    assert.equal(api.invalid(host), null);
    window.close();
});

test("name click opens the dialog; «Digər» needs text; document is mandatory; success opens the row cell", async () => {
    const window = makeWindow();
    const calls = [];
    window.EMSCore = {
        fetchJSON(url, options) {
            calls.push({ url, options });
            if (options && options.method === "POST") {
                return Promise.resolve(
                    payload({
                        message: "verildi",
                        row: { score_on: true, score_why: "", needs_mode: "", appeal_on: false, appeal_why: "", granted: true },
                        grants: [{ date: "09.12.2026 10:00", reason: "25% müraciəti", is_retake: true, exam: "CS201 yekun", by: "Mərkəz", note: "", reference: "", document_url: "/m/x.pdf" }],
                    })
                );
            }
            return Promise.resolve(payload());
        },
    };
    $(window, "[data-ese-chance-open]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await flush();
    assert.deepEqual(window.EMSOverlay.opened, ["eseChanceDialog"]);
    assert.match(calls[0].url, /enrollment=e1/);
    assert.match(calls[0].url, /assessment=final/);
    assert.equal($(window, "[data-ese-chance-student]").textContent, "Əliyev Əli");

    const api = window.EMSExamScoreEntryChance;
    const form = $(window, "form[data-ese-chance-form]");
    const reason = $(window, "[data-ese-chance-reason]");
    reason.value = "other";
    reason.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal($(window, "[data-ese-chance-note-wrap]").hidden, false);
    assert.equal($(window, "[data-ese-chance-note-label]").textContent, "Səbəbi yazın");
    assert.equal(api.validate(form), "Digər mətn 10");
    $(window, "[data-ese-chance-note]").value = "Tələbə ezamiyyətdə olub";
    assert.equal(api.validate(form), "sənəd lazımdır");

    reason.value = "retake_25";
    reason.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal($(window, "[data-ese-chance-note-wrap]").hidden, true);
    const blocked = new window.Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(blocked);
    assert.equal(calls.length, 1); // sənədsiz göndərilmir
    assert.equal($(window, "[data-ese-chance-error]").textContent, "sənəd lazımdır");

    // Sənədi «seç» (jsdom FileList yaratmır — validate-i keçmək üçün files xassəsini əvəz et).
    Object.defineProperty($(window, "[data-ese-chance-document]"), "files", { value: [{ name: "emr.pdf" }] });
    window.FormData = class {
        constructor() {
            this.data = {};
        }
        set(key, value) {
            this.data[key] = value;
        }
    };
    form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await flush();
    await flush();
    assert.equal(calls.length, 2);
    assert.equal(calls[1].options.method, "POST");
    assert.equal(calls[1].options.body.data.enrollment, "e1");
    const score = $(window, '[data-ese-rt="score"]');
    assert.equal(score.getAttribute("data-on"), "1");
    assert.equal(score.disabled, false); // sətir YERİNDƏ açıldı
    assert.equal($(window, "[data-ese-chance-grants]").children.length, 1);
    assert.equal($(window, "[data-ese-chance-msg]").textContent, "verildi");
    window.close();
});

test("a disabled 25% reason shows why and blocks submit", async () => {
    const window = makeWindow();
    const reasons = payload().reasons;
    reasons[0] = { ...reasons[0], disabled: true, why: "müraciət yoxdur" };
    window.EMSExamScoreEntryChance.render(payload({ reasons }));
    const reason = $(window, "[data-ese-chance-reason]");
    reason.value = "retake_25";
    reason.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal($(window, "[data-ese-chance-why]").hidden, false);
    assert.equal($(window, "[data-ese-chance-why]").textContent, "müraciət yoxdur");
    assert.equal($(window, "[data-ese-chance-submit]").disabled, true);
    window.close();
});

test("25% without a paid application is selectable: the document hint shows, the document stays mandatory", () => {
    const window = makeWindow();
    const reasons = payload().reasons;
    reasons[0] = { ...reasons[0], disabled: false, why: "", hint: "sənəd məcburidir" };
    const grants = [
        { date: "10.12.2026 10:00", reason: "25% müraciəti", is_retake: true, exam: "CS201 yekun", by: "Mərkəz", note: "", reference: "", document_url: "/m/x.pdf", by_document: true },
    ];
    window.EMSExamScoreEntryChance.render(payload({ reasons, grants }));
    const reason = $(window, "[data-ese-chance-reason]");
    const option = Array.from(reason.options).find((o) => o.value === "retake_25");
    assert.equal(option.disabled, false);
    reason.value = "retake_25";
    reason.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal($(window, "[data-ese-chance-why]").hidden, false);
    assert.equal($(window, "[data-ese-chance-why]").textContent, "sənəd məcburidir");
    assert.equal($(window, "[data-ese-chance-submit]").disabled, false);
    assert.equal(window.EMSExamScoreEntryChance.validate($(window, "form[data-ese-chance-form]")), "sənəd lazımdır");
    assert.match($(window, "[data-ese-chance-grants]").textContent, /sənədlə/);
    window.close();
});

/* ── Köhnə səhifə qoruyucusu (server auditi 2026-12-09): toxunulmamış xanalar göndərilmir ─────────────── */
const STALE = read("apps/accounts/static/accounts/js/exam_score_entry_stale.js");

function staleWindow() {
    const row = (id, score, appeal, rt) =>
        `<tr data-ese-row data-enrollment="${id}"><td>` +
        `<select name="q__${id}__1" data-ese-q data-initial="${score}"><option value="">—</option>` +
        `<option value="${score}" selected>${score}</option><option value="9">9</option></select>` +
        `<input name="score__${id}" data-ese-score data-initial="${score}" value="${score}">` +
        `<input type="hidden" name="orig__score__${id}" value="${score}">` +
        `<select name="appeal__${id}" data-ese-appeal data-initial="${appeal}"><option value="">—</option>` +
        `<option value="7">7</option></select><input type="hidden" name="orig__appeal__${id}" value="${appeal}">` +
        `<select name="retake__${id}" data-ese-rt="score" data-initial="${rt}"><option value="">—</option>` +
        `<option value="40">40</option></select><input type="hidden" name="orig__retake__${id}" value="${rt}">` +
        "</td></tr>";
    const html =
        '<!doctype html><html><body><form data-ese-form><input name="kind" value="correction"><table><tbody>' +
        row("x", "5", "", "") +
        row("y", "6", "", "") +
        "</tbody></table></form></body></html>";
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/accounts/profile/" });
    dom.window.eval(INIT);
    dom.window.eval(STALE);
    return dom.window;
}

test("stale guard: only the touched row and cells are submitted; orig__ fields stay", () => {
    const window = staleWindow();
    const form = window.document.querySelector("form");
    const y = window.document.querySelector('[name="q__y__1"]');
    y.value = "9";
    window.document.querySelector('[name="score__y"]').value = "9";
    window.document.querySelector('[name="retake__x"]').value = "40";
    const data = new window.FormData(form);
    window.EMSExamScoreEntryStale.prune(data, form);
    const names = Array.from(data.keys());
    assert.equal(names.includes("score__x"), false); // X toxunulmayıb — köhnə 5 geri yazılmır
    assert.equal(names.includes("q__x__1"), false);
    assert.equal(names.includes("appeal__x"), false);
    assert.equal(names.includes("score__y"), true);
    assert.equal(names.includes("q__y__1"), true);
    assert.equal(names.includes("retake__x"), true);
    assert.equal(names.includes("retake__y"), false);
    assert.equal(names.includes("orig__score__x"), true);
    assert.equal(data.get("kind"), "correction");
    window.close();
});
