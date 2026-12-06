/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-06: «İntensiv kurs» dialoqu — fənnin ADİ saatı + passiv sütunu (`workload_intensive.js`, jsdom).

   Müqavilə:
     • fənn seçiləndə `intensive_norm` çağırılır; tapılan saat «Fənnin adi saatı: 75 saat · 45 mühazirə · 30 seminar»
       kimi göstərilir və «Fənnin adi saatı» sütununa yazılır;
     • passiv = adi − intensivdə (növ üzrə), cəmi sətri və xülasə canlı yenilənir;
     • intensivin saatı adidən çoxdursa sətir və xülasə xəbərdarlıq verir;
     • yaratma sorğusu `official_*_hours` sahələrini göndərir.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const JS = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "apps/accounts/static/accounts/js/profile/workload_intensive.js"),
    "utf8"
);

const HTML = `<!doctype html><html><body>
<select data-wl-chair><option value="c1" selected>C1</option></select>
<button data-wl-open-intensive>open</button>
<div data-wli-modal data-lookup-url="/l/" data-action-url="/a/" data-text-ok="OK" data-text-error="ERR" data-text-done="DONE">
  <form data-wli-form>
    <div class="js-wli-subject"></div><div class="js-wli-teacher"></div><div class="js-wli-students"></div>
    <p data-wli-norm data-template="Fənnin adi saatı: %(total)s saat · %(lecture)s mühazirə · %(seminar)s seminar"
       data-lab="(%(lab)s lab)" data-missing="MISSING" data-loading="LOADING" data-empty="EMPTY">EMPTY</p>
    <ul data-wli-students></ul>
    <table>
      <tr data-wli-kind="lecture"><td><input name="official_lecture_hours" value="0" data-wli-official></td>
        <td><input name="lecture_hours" value="0" data-wli-plan></td><td><output data-wli-passive>0</output></td></tr>
      <tr data-wli-kind="seminar"><td><input name="official_seminar_hours" value="0" data-wli-official></td>
        <td><input name="seminar_hours" value="10" data-wli-plan></td><td><output data-wli-passive>0</output></td></tr>
      <tr><td><output data-wli-sum="official">0</output></td><td><output data-wli-sum="plan">0</output></td>
        <td><output data-wli-sum="passive">0</output></td></tr>
    </table>
    <p data-wli-summary data-template="T=%(teacher)s P=%(passive)s" data-none="NONE" data-empty="FILL"
       data-over="%(kind)s OVER" data-lecture="Mühazirə" data-seminar="Seminar"></p>
    <input name="note" value="x">
    <p data-wli-error hidden></p>
  </form>
  <button data-wli-submit>go</button>
</div></body></html>`;

function boot(normHours) {
    const dom = new JSDOM(HTML, { runScripts: "outside-only", pretendToBeVisual: true });
    const { window } = dom;
    const calls = [];
    window.EMSReady = function (fn) { fn(); };
    window.EMSDelegate = {
        on(type, selector, handler) {
            window.document.addEventListener(type, (event) => {
                const el = event.target.closest && event.target.closest(selector);
                if (el) handler(event, el);
            });
        },
    };
    const pickers = {};
    window.EMSSearchableSelect = {
        create(el, opts) {
            const state = { value: "", values: [], listeners: [] };
            const picker = {
                el,
                value: () => state.value,
                values: () => state.values,
                reset() { state.value = ""; state.values = []; },
                on(evt, cb) { state.listeners.push(cb); },
                pick(value) { state.value = value; state.values = [value]; state.listeners.forEach((cb) => cb()); },
            };
            pickers[opts.url.split("kind=")[1]] = picker;
            return picker;
        },
    };
    window.EMSCore = {
        fetchJSON(url, init) {
            const body = {};
            init.body.forEach((value, key) => { body[key] = value; });
            calls.push(body);
            if (body.action === "intensive_norm") return Promise.resolve({ ok: true, hours: normHours });
            if (body.action === "intensive_preview") return Promise.resolve({ ok: true, students: [] });
            return Promise.resolve({ ok: true });
        },
    };
    window.bootstrap = { Modal: { getOrCreateInstance: () => ({ show() {}, hide() {} }) } };
    window.eval(JS);
    window.document.querySelector("[data-wl-open-intensive]").click();
    return { window, pickers, calls, $: (sel) => window.document.querySelector(sel) };
}

function type(window, input, value) {
    input.value = String(value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("fənn seçiləndə adi saat göstərilir və «Fənnin adi saatı» sütununa yazılır", async () => {
    const { window, pickers, calls, $ } = boot({ lecture: 45, seminar: 30, lab: 0, total: 75, source: "curriculum" });
    pickers.subjects.pick("s1");
    await tick();
    assert.equal($("[data-wli-norm]").textContent, "Fənnin adi saatı: 75 saat · 45 mühazirə · 30 seminar");
    assert.ok($("[data-wli-norm]").classList.contains("is-found"));
    assert.equal($('[name="official_lecture_hours"]').value, "45");
    assert.equal($('[name="official_seminar_hours"]').value, "30");
    assert.ok(calls.some((body) => body.action === "intensive_norm" && body.subject === "s1" && body.chair === "c1"));
    type(window, $('[name="lecture_hours"]'), 15);
    const passive = [...window.document.querySelectorAll("[data-wli-passive]")].map((node) => node.textContent);
    assert.deepEqual(passive, ["30", "20"]);
    assert.equal($('[data-wli-sum="passive"]').textContent, "50");
    assert.equal($('[data-wli-sum="plan"]').textContent, "25");
    assert.equal($("[data-wli-summary]").textContent, "T=25 P=50");
});

test("tapılmayan saat — xəbərdarlıq; intensiv adidən çox — sətir işarələnir", async () => {
    const { window, pickers, $ } = boot({ lecture: 0, seminar: 0, lab: 0, total: 0, source: "" });
    pickers.subjects.pick("s1");
    await tick();
    assert.equal($("[data-wli-norm]").textContent, "MISSING");
    assert.equal($("[data-wli-summary]").textContent, "FILL");
    type(window, $('[name="official_seminar_hours"]'), 6);
    assert.ok($('[data-wli-kind="seminar"]').classList.contains("is-over"));
    assert.equal($("[data-wli-summary]").textContent, "Seminar OVER");
    type(window, $('[name="official_seminar_hours"]'), 10);
    assert.equal($("[data-wli-summary]").textContent, "NONE");
});

test("yaratma sorğusu rəsmi saat sahələrini göndərir", async () => {
    const { pickers, calls, $ } = boot({ lecture: 45, seminar: 30, lab: 10, total: 85, source: "workload" });
    pickers.subjects.pick("s1");
    await tick();
    assert.match($("[data-wli-norm]").textContent, /\(10 lab\)$/);
    $("[data-wli-submit]").click();
    await tick();
    const create = calls.find((body) => body.action === "intensive_create");
    assert.equal(create.official_lecture_hours, "45");
    assert.equal(create.official_seminar_hours, "30");
    assert.equal(create.seminar_hours, "10");
});
