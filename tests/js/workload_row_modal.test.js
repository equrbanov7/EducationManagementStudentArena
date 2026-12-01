/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-01: «Plan sətri əlavə et» — Fəsil semestrdən, İxtisas qruplardan törəyir; «Cəmi» = plan × say.
   `workload_row_modal.js` + `workload_distribution_forms.js` ƏSL DOM-da (jsdom).

   Müqavilə:
     • semestr seçiləndə gizli `season` dövrün fəsli olur, qeyd «Fəsil: Yaz — semestrdən götürülür»;
     • ixtisas qeydi seçilmiş qrupların ixtisaslarını sıra ilə göstərir; sətrin ixtisası qruplardan törəyənlə
       eynidirsə əl seçimi təmizlənir (avtomatik), fərqlidirsə saxlanılır və «Əlavə sahələr» açılır;
     • «Cəmi» plan × say ilə uyğun idisə avtomatik yenilənir, əl ilə fərqli yazılıbsa toxunulmur; lab sayı 0 —
       seminar sayı;
     • «Digər yüklər» hamısı 0 olanda yığılıdır, dəyər olanda açıqdır və cəmi göstərir;
     • plan təklifi seçiləndə semestr boşdursa təklifin fəslinə uyğun tədris ilinin dövrü seçilir.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const JS_DIR = path.resolve(__dirname, "..", "..", "apps/accounts/static/accounts/js/profile");
const FORMS = fs.readFileSync(path.join(JS_DIR, "workload_distribution_forms.js"), "utf8");
const MODAL = fs.readFileSync(path.join(JS_DIR, "workload_row_modal.js"), "utf8");

const HTML = `<!doctype html><html><body>
<section data-profile-section-panel="workload-distribution">
  <script id="wl-catalog" type="application/json">{"seasons":[{"key":"fall","label":"Payız"},{"key":"spring","label":"Yaz"}]}</script>
  <select data-wl-year><option value="2026/2027" selected>2026/2027</option></select>
  <form data-wl-row-form>
    <input type="hidden" name="row_id"><input type="hidden" name="season">
    <select name="subject_id"><option value=""></option></select><input name="subject_text">
    <select name="period_id"><option value=""></option><option value="p25">P25</option><option value="pf">PF</option><option value="ps">PS</option></select>
    <small data-wl-season-note data-template="Fəsil: %(season)s — semestrdən götürülür"
           data-fallback="Fəsil: %(season)s — semestr seçilməyib" data-empty="Fəsil avtomatik"></small>
    <select name="group_ids" multiple><option value="g1">G1</option><option value="g2">G2</option><option value="g3">G3</option></select>
    <small data-wl-specialty-note data-template="İxtisas: %(names)s — qruplardan götürülür"
           data-override="İxtisas: %(names)s — «Əlavə sahələr»də seçilib" data-empty="İxtisas avtomatik"></small>
    <select name="degree_level"><option value="bachelor">B</option></select>
    <input name="credits"><input type="number" name="credits_value" value="0">
    <table data-mismatch="Plan × say = %(hours)s s">
      <tr><td><input type="number" name="union_count" value="1" data-wl-count="lecture"></td>
          <td><input type="number" name="lecture_plan" value="0" data-wl-plan="lecture"></td>
          <td><input type="number" name="lecture_total" value="0" data-wl-total="lecture"></td></tr>
      <tr><td><input type="number" name="subgroup_count" value="1" data-wl-count="seminar"></td>
          <td><input type="number" name="seminar_plan" value="0" data-wl-plan="seminar"></td>
          <td><input type="number" name="seminar_total" value="0" data-wl-total="seminar"></td></tr>
      <tr><td><input type="number" name="lab_group_count" value="0" data-wl-count="lab"></td>
          <td><input type="number" name="lab_plan" value="0" data-wl-plan="lab"></td>
          <td><input type="number" name="lab_total" value="0" data-wl-total="lab"></td></tr>
    </table>
    <details data-wl-other-loads><summary>5 <span data-wl-other-sum data-template="cəmi %(hours)s s"></span></summary>
      <input type="number" name="consult_hours" value="0" data-wl-other><input type="number" name="exam_hours" value="0" data-wl-other>
    </details>
    <details data-wl-extra-fields><summary>Əlavə</summary>
      <select name="specialty_id"><option value=""></option><option value="spA">A</option><option value="spB">B</option><option value="spC">C</option></select>
    </details>
  </form>
</section></body></html>`;

const OPTIONS = {
    specialties: [{ id: "spA", name: "Biznesin idarə edilməsi" }, { id: "spB", name: "Marketinq" }, { id: "spC", name: "İqtisadiyyat" }],
    groups: [{ id: "g1", name: "G1", specialty_id: "spA" }, { id: "g2", name: "G2", specialty_id: "spB" }, { id: "g3", name: "G3", specialty_id: "spB" }],
    periods: [
        { id: "p25", academic_year: "2025/2026", season: "spring", season_label: "Yaz" },
        { id: "pf", academic_year: "2026/2027", season: "fall", season_label: "Payız" },
        { id: "ps", academic_year: "2026/2027", season: "spring", season_label: "Yaz" },
    ],
};

function boot() {
    const dom = new JSDOM(HTML, { runScripts: "outside-only", pretendToBeVisual: true });
    const { window } = dom;
    window.EMSReady = Object.assign(function (fn) { fn(); }, { once: function (key, fn) { fn(); } });
    window.EMSDelegate = {
        on(type, selector, handler) {
            window.document.addEventListener(type, (event) => {
                const el = event.target.closest && event.target.closest(selector);
                if (el) handler(event, el);
            });
        },
    };
    window.eval(FORMS);
    window.eval(MODAL);
    window.EMSWorkloadRowModal.setOptions(OPTIONS);
    const form = window.document.querySelector("form");
    return { window, form };
}

function type(window, input, value) {
    input.value = String(value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
}

function row(extra) {
    return Object.assign({
        id: "r1", subject_id: "", subject: "Menecment", period_id: "ps", season: "fall", specialty_id: "spB",
        groups: [{ id: "g1", name: "G1" }, { id: "g2", name: "G2" }, { id: "g3", name: "G3" }],
        union_count: 1, subgroup_count: 2, lab_group_count: 0,
        hours: { lecture_plan: 30, lecture_total: 30, seminar_plan: 15, seminar_total: 30, lab_plan: 0, lab_total: 0 },
    }, extra || {});
}

test("fəsil semestrdən: gizli season dövrün fəsli olur, qeyd onu göstərir", () => {
    const { window, form } = boot();
    window.EMSWorkloadForms.fillRow(form, row());
    assert.equal(form.elements.season.value, "spring");
    const note = form.querySelector("[data-wl-season-note]");
    assert.equal(note.textContent, "Fəsil: Yaz — semestrdən götürülür");
    form.elements.period_id.value = "pf";
    form.elements.period_id.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal(form.elements.season.value, "fall");
    assert.match(note.textContent, /Payız/);
    // Semestrsiz sətir öz fəslini saxlayır (boş göndərilmir).
    window.EMSWorkloadForms.fillRow(form, row({ period_id: "", season: "spring" }));
    assert.equal(window.EMSWorkloadForms.values(form).season, "spring");
    assert.equal(note.textContent, "Fəsil: Yaz — semestr seçilməyib");
    // Yeni boş forma əvvəlki sətrin id-sini və fəslini daşımır.
    window.EMSWorkloadForms.fillRow(form, null);
    const blank = window.EMSWorkloadForms.values(form);
    assert.deepEqual([blank.row_id, blank.season], ["", ""]);
});

test("ixtisas qruplardan: qruplardan törəyən dəyər «avtomatik»ə qaytarılır, qeyd hamısını sadalayır", () => {
    const { window, form } = boot();
    window.EMSWorkloadForms.fillRow(form, row());
    assert.equal(form.elements.specialty_id.value, ""); // spB = ən çox təkrarlanan (G2, G3) — əl seçimi deyil
    assert.equal(form.querySelector("[data-wl-extra-fields]").open, false);
    assert.equal(
        form.querySelector("[data-wl-specialty-note]").textContent,
        "İxtisas: Biznesin idarə edilməsi, Marketinq — qruplardan götürülür"
    );
    assert.equal(window.EMSWorkloadRowModal.groupSpecialties(form).derived, "spB");
});

test("fərqli (əl ilə) ixtisas saxlanılır və «Əlavə sahələr» açılır", () => {
    const { window, form } = boot();
    window.EMSWorkloadForms.fillRow(form, row({ specialty_id: "spC" }));
    assert.equal(form.elements.specialty_id.value, "spC");
    assert.equal(form.querySelector("[data-wl-extra-fields]").open, true);
    assert.equal(form.querySelector("[data-wl-specialty-note]").textContent, "İxtisas: İqtisadiyyat — «Əlavə sahələr»də seçilib");
});

test("bərabərlikdə seçimdəki ilk qrupun ixtisası törəyir (server qaydası ilə eyni)", () => {
    const { window, form } = boot();
    window.EMSWorkloadForms.fillRow(form, row({ specialty_id: "spA", groups: [{ id: "g1", name: "G1" }, { id: "g2", name: "G2" }] }));
    assert.equal(window.EMSWorkloadRowModal.groupSpecialties(form).derived, "spA");
    assert.equal(form.elements.specialty_id.value, "");
});

test("«Cəmi» = plan × say; əl ilə fərqli cəm saxlanılır; lab sayı 0 olanda seminar sayı", () => {
    const { window, form } = boot();
    window.EMSWorkloadForms.fillRow(form, row());
    const el = form.elements;
    type(window, el.lecture_plan, 45);
    assert.equal(el.lecture_total.value, "45");
    type(window, el.union_count, 2);
    assert.equal(el.lecture_total.value, "90");
    type(window, el.lecture_total, 100);
    assert.ok(el.lecture_total.classList.contains("is-manual"));
    assert.match(el.lecture_total.title, /90/);
    type(window, el.lecture_plan, 30);
    assert.equal(el.lecture_total.value, "100");
    type(window, el.lab_plan, 15);
    assert.equal(el.lab_total.value, "30"); // 15 × seminar sayı (2)
    type(window, el.subgroup_count, 3);
    assert.equal(el.seminar_total.value, "45");
    assert.equal(el.lab_total.value, "45");
    type(window, el.lab_group_count, 1);
    assert.equal(el.lab_total.value, "15");
});

test("idxal olunmuş kənarlaşma (cəm ≠ plan × say) açılışda əl dəyəri sayılır və dəyişmir", () => {
    const { window, form } = boot();
    window.EMSWorkloadForms.fillRow(form, row({ hours: { seminar_plan: 15, seminar_total: 37 } }));
    assert.ok(form.elements.seminar_total.classList.contains("is-manual"));
    type(window, form.elements.subgroup_count, 4);
    assert.equal(form.elements.seminar_total.value, "37");
});

test("«Digər yüklər» 0 olanda yığılı, dəyər olanda açıq və cəmi ilə", () => {
    const { window, form } = boot();
    const box = form.querySelector("[data-wl-other-loads]");
    window.EMSWorkloadForms.fillRow(form, row());
    assert.equal(box.open, false);
    window.EMSWorkloadForms.fillRow(form, row({ hours: { exam_hours: 4, consult_hours: 2 } }));
    assert.equal(box.open, true);
    assert.equal(box.querySelector("[data-wl-other-sum]").textContent, "cəmi 6 s");
    type(window, form.elements.exam_hours, 0);
    assert.equal(box.querySelector("[data-wl-other-sum]").textContent, "cəmi 2 s");
});

test("plan təklifi: semestr boşdursa təklifin fəslinə uyğun cari ilin dövrü seçilir", () => {
    const { window, form } = boot();
    window.EMSWorkloadForms.fillRow(form, null);
    const select = window.document.createElement("select");
    select.dataset.placeholder = "Seç";
    form.appendChild(select);
    window.EMSWorkloadForms.planChoices(select, [{
        subject_id: "s1", subject_name: "Menecment", specialty_id: "spA", specialty_name: "Biznes",
        season: "spring", degree_level: "bachelor", credits: "5", credits_value: 5,
    }], (r) => r.subject_name);
    select.selectedIndex = 1;
    window.EMSWorkloadForms.applyPlanChoice(form, select);
    assert.equal(form.elements.period_id.value, "ps"); // 2026/2027 Yaz — keçən ilin «p25»-i yox
    assert.equal(form.elements.season.value, "spring");
    assert.match(form.querySelector("[data-wl-season-note]").textContent, /Yaz/);
    // Operator artıq semestr seçibsə dəyişmir.
    form.elements.period_id.value = "pf";
    window.EMSWorkloadForms.applyPlanChoice(form, select);
    assert.equal(form.elements.period_id.value, "pf");
    assert.equal(form.elements.season.value, "fall");
});
