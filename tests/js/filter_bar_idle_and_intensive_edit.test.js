/* Sahib 2026-12-16:
     • süzgəc/axtarış yükləməsi açıq dialoqu və ya axtarışlı siyahını silmir — bağlanana qədər gözləyir;
     • «İntensiv kurs» sətrində «Redaktə et»: saat/kredit `intensive_hours` əməli ilə göndərilir. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");
const ROOT = path.resolve(__dirname, "../..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function boot(html) {
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/accounts/profile/" });
    const { window } = dom;
    if (window.document.readyState === "loading") {
        await new Promise((resolve) => window.document.addEventListener("DOMContentLoaded", resolve));
    }
    window.eval(read("static/js/ems_ajax_init.js"));
    return window;
}

const FILTER = `<form data-ems-filters data-section="teaching-handover" data-param-prefix="th_" data-ems-filters-auto="1">
  <select name="th_teacher" data-ems-filter data-applied=""><option value="">-</option><option value="7">A</option></select></form>`;

async function settled(promise, ms) {
    return Promise.race([promise.then(() => true), wait(ms).then(() => false)]);
}

test("nəticə açıq dialoq və ya açıq siyahı bağlanana qədər gözləyir", async () => {
    const window = await boot(`<div data-tof-root>${FILTER}<div class="ems-overlay" id="dlg" hidden><input></div>
        <div class="bootstrap-single-select__menu" id="menu"></div></div>`);
    try {
        const calls = [];
        window.EMSProfileLoadSection = (section, url, options) => calls.push({ section, url, options });
        window.eval(read("static/js/ems_ui/filter_bar.js"));
        const form = window.document.querySelector("form");
        form.querySelector("select").value = "7";
        window.EMSFilterBar.apply(form, { quiet: true });
        assert.equal(calls[0].options.quiet, true);

        assert.equal(await settled(calls[0].options.ready(), 100), true, "heç nə açıq deyil → dərhal");
        const dialog = window.document.getElementById("dlg");
        dialog.hidden = false;
        const held = calls[0].options.ready();
        assert.equal(await settled(held, 400), false, "dialoq açıqdır → gözləyir");
        dialog.hidden = true;
        assert.equal(await settled(held, 600), true);

        const menu = window.document.getElementById("menu");
        menu.classList.add("show");
        const heldMenu = calls[0].options.ready();
        assert.equal(await settled(heldMenu, 400), false, "siyahıda yazılır → gözləyir");
        menu.classList.remove("show");
        assert.equal(await settled(heldMenu, 600), true);
    } finally { window.close(); }
});

test("süzgəcin öz pəncərəsi yükləməni dondurmur", async () => {
    const window = await boot(`<div class="ems-overlay">${FILTER}</div>`);
    try {
        window.eval(read("static/js/ems_ui/filter_bar.js"));
        assert.equal(await settled(window.EMSFilterBar.whenIdle(window.document.querySelector("form")), 100), true);
    } finally { window.close(); }
});

const NAMES = ["official_lecture_hours", "official_seminar_hours", "official_lab_hours"];
const EDIT = `<button data-wl-intensive-edit data-row-id="r1" data-title="Marketinq" data-starts="2026-12-01" data-ends="" data-hours='{"lecture_total":0,"seminar_total":20,"credits_value":5}'></button>
<div data-wlie-modal data-action-url="/a/" data-text-reason="REASON" data-text-error="ERR"><form data-wlie-form>
<input type="hidden" name="row"><p data-wlie-subject></p>
${NAMES.map((n) => `<input name="${n}" data-wlie-official>`).join("")}
${["lecture_hours", "seminar_hours", "lab_hours"].map((n) => `<input name="${n}" data-wlie-plan>`).join("")}
<output data-wlie-sum="official"></output><output data-wlie-sum="plan"></output>
<input name="credits"><input name="starts_on" type="date"><input name="ends_on" type="date"><input name="reason"><p data-wlie-error hidden></p></form><button data-wlie-submit></button></div>`;

test("intensivin saatı sətirdən dolur və səbəblə göndərilir", async () => {
    const window = await boot(EDIT);
    try {
        const sent = [];
        window.bootstrap = { Modal: { getOrCreateInstance: () => ({ show() {}, hide() {} }) } };
        window.EMSCore = { fetchJSON: (url, options) => { sent.push(options.body); return Promise.resolve({ ok: true }); } };
        window.eval(read("apps/accounts/static/accounts/js/profile/workload_intensive_edit.js"));
        const doc = window.document;
        const field = (name) => doc.querySelector(`[name="${name}"]`);
        doc.querySelector("[data-wl-intensive-edit]").click();
        assert.equal(field("seminar_hours").value, "20");
        assert.equal(field("starts_on").value, "2026-12-01"); // sahib 2026-12-19: tarix redaktə olunur
        assert.equal(doc.querySelector('[data-wlie-sum="plan"]').textContent, "20");
        field("lecture_hours").value = "10";
        field("seminar_hours").value = "10";

        doc.querySelector("[data-wlie-submit]").click();
        assert.equal(sent.length, 0, "səbəbsiz göndərilmir");
        assert.equal(doc.querySelector("[data-wlie-error]").textContent, "REASON");

        field("reason").value = "20 saat = 10 + 10";
        doc.querySelector("[data-wlie-submit]").click();
        await wait(0);
        const body = sent[0];
        assert.equal(body.get("action"), "intensive_hours");
        assert.deepEqual([body.get("row"), body.get("lecture_hours"), body.get("seminar_hours"), body.get("credits")], ["r1", "10", "10", "5"]);
        NAMES.forEach((name) => assert.equal(body.has(name), false, "yazılmamış adi saat göndərilmir"));
    } finally { window.close(); }
});

test("intensiv kart: saat bölgüsü, kredit və «Redaktə et» görünür, müraciət nömrəsi yox", async () => {
    const window = await boot("<div></div>");
    try {
        window.eval(read("apps/accounts/static/accounts/js/profile/workload_distribution_render.js"));
        window.document.body.innerHTML = window.EMSWorkloadRender.rowHtml({
            id: "r1", subject: "Marketinq", total_hours: 20, groups_text: "2529 T", assignments: [],
            hours: { lecture_total: 10, seminar_total: 10, lab_total: 0, credits_value: 5 },
            intensive: { students: 1, note: "İntensiv, 2529 T (MR-000495)", starts_on: "18.11.2026", ends_on: "31.01.2027" },
        }, {}, "");
        const meta = window.document.querySelector(".wl-row__meta").textContent;
        assert.match(meta, /20 saat · 10 mühazirə · 10 seminar/);
        assert.match(meta, /5 kredit/);
        assert.doesNotMatch(meta, /MR-/);
        const edit = window.document.querySelector("[data-wl-intensive-edit]");
        assert.equal(JSON.parse(edit.dataset.hours).lecture_total, 10);
    } finally { window.close(); }
});
