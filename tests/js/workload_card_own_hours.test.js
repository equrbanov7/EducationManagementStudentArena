/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-01 («Politologiya» kartı): «45 saat dersin oz sillabus yuku yoxdu burda» + patok nişanı yox idi.
   `workload_distribution_cards.js` + `workload_distribution_render.js` ƏSL DOM-da (jsdom).

   Müqavilə:
     • kart başlığında yük «Yük: 60 saat», yanında fənnin öz saatı «Fənn: 45 s · 30 mühazirə · 15 seminar»;
       təhsil forması fərqlidirsə «Fənn (Qiyabi): …» ayrıca nişan;
     • server `patok: true` verəndə başlıqda «Patok» nişanı; tək qruplu kartda yoxdur;
     • iki qrupu BİR sətirdə olan axının plan sətri «Patok · 2 qrup birlikdə» yazır (tərəfdaş sətrin
       «Patok · … ilə birlikdə» xətti kimi); tək qruplu sətir yazmır;
     • kartda «Yeni plan sətri» (yalnız səhifədə «Plan sətri əlavə et» icazəsi varsa) modalı fənnin ailə sahələri
       ilə doldurur: fənn, semestr, fəsil, ixtisas, kredit hazır; sətir id-si, qruplar, saatlar boş.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const JS_DIR = path.join(ROOT, "apps/accounts/static/accounts/js/profile");
const RENDER = fs.readFileSync(path.join(JS_DIR, "workload_distribution_render.js"), "utf8");
const CARDS = fs.readFileSync(path.join(JS_DIR, "workload_distribution_cards.js"), "utf8");
const FORMS = fs.readFileSync(path.join(JS_DIR, "workload_distribution_forms.js"), "utf8");

function boot(extra) {
    const dom = new JSDOM('<!doctype html><html><body>' + (extra || "") + '<div data-wl-rows></div></body></html>', {
        runScripts: "outside-only",
        url: "https://ems.test/",
    });
    dom.window.eval(RENDER);
    dom.window.eval(CARDS);
    return dom.window;
}

function row(id, groups, extra) {
    return Object.assign(
        {
            id, subject: "Politologiya", season_label: "Payız", specialty: "", groups: groups.map((name) => ({ id: name, name })),
            groups_text: groups.join(", "), total_hours: 60, credits: "3", activities: {}, assignments: [],
            patok_lecture: null, is_amend_target: false, teaching_complete: true,
        },
        extra || {}
    );
}

function politology(extra) {
    const rows = [row("r1", ["134 P", "134 T"])];
    return Object.assign(
        {
            id: "r1", key: "t|teaching|pol|fall|p|3", subject: "Politologiya", row_kind: "teaching", season_label: "Payız",
            period_label: "Payız · 2026/2027", credits: "3", groups: [{ id: "134 P", name: "134 P" }, { id: "134 T", name: "134 T" }],
            total_hours: 60, student_count: 0, specialties: [], teaching_complete: true, intensive: null, warnings: [],
            other: [], rows, patok: true,
            subject_hours: [{ lecture: 30, seminar: 15, lab: 0, total: 45, form: "" }],
            lecture: { plan: 30, load_hours: 30, without_groups: [], streams: [{
                lead_row_id: "r1", row_ids: ["r1"], groups: [{ id: "134 P", name: "134 P" }, { id: "134 T", name: "134 T" }],
                plan: 30, hours: 30, union_count: 1, assigned: 30, remaining: 0, is_complete: true, entries: [],
                orphan: false, warning: "",
            }] },
            seminar: { label: "Seminar/təcrübi", plan: 15, total: 30, lines: [] },
            lab: { label: "Laboratoriya", plan: 0, total: 0, lines: [] },
        },
        extra || {}
    );
}

function render(window, data) {
    const host = window.document.querySelector("[data-wl-rows]");
    window.EMSWorkloadRender.cards(host, [].concat(data), { lecture: "Mühazirə", seminar: "Seminar/təcrübi" }, {});
    return host;
}

test("kart başlığında yük və fənnin öz saatı ayrıca görünür", () => {
    const host = render(boot(), politology());
    const meta = host.querySelector(".wl-card__meta").textContent;
    assert.match(meta, /Yük: 60 saat/);
    assert.equal(host.querySelector(".wl-card__own").textContent, "Fənn: 45 s · 30 mühazirə · 15 seminar");
});

test("təhsil forması fərqlidirsə hər dəst öz nişanıdır, lab da yazılır", () => {
    const host = render(boot(), politology({
        subject_hours: [
            { lecture: 30, seminar: 15, lab: 0, total: 45, form: "Əyani" },
            { lecture: 10, seminar: 0, lab: 6, total: 16, form: "Qiyabi" },
        ],
    }));
    const own = [...host.querySelectorAll(".wl-card__own")].map((node) => node.textContent);
    assert.deepEqual(own, ["Fənn (Əyani): 45 s · 30 mühazirə · 15 seminar", "Fənn (Qiyabi): 16 s · 10 mühazirə · 6 laboratoriya"]);
});

test("patok kartında başlıq nişanı və plan sətrində «Patok · 2 qrup birlikdə»", () => {
    const host = render(boot(), politology());
    assert.match(host.querySelector(".wl-card__head .wl-card__patok").textContent, /Patok/);
    const tag = host.querySelector('.wl-card__rows [data-row-id="r1"] .wl-row__patok');
    assert.ok(tag, "plan sətrində patok nişanı yoxdur");
    assert.equal(tag.textContent, "Patok · 2 qrup birlikdə");
});

test("tək qruplu kartda patok nişanı yoxdur", () => {
    const host = render(boot(), politology({
        patok: false,
        groups: [{ id: "235 KE", name: "235 KE" }],
        rows: [row("r1", ["235 KE"])],
        lecture: { plan: 30, load_hours: 30, without_groups: [], streams: [{
            lead_row_id: "r1", row_ids: ["r1"], groups: [{ id: "235 KE", name: "235 KE" }], plan: 30, hours: 30,
            union_count: 1, assigned: 30, remaining: 0, is_complete: true, entries: [], orphan: false, warning: "",
        }] },
    }));
    assert.equal(host.querySelector(".wl-card__patok"), null);
    assert.equal(host.querySelector(".wl-row__patok"), null);
});

test("kartda «Yeni plan sətri» yalnız əlavə icazəsi olanda — fənnin ilk sətri şablondur", () => {
    const allowed = render(boot('<button data-wl-open-row-modal></button>'), politology());
    const button = allowed.querySelector(".wl-card__actions [data-wl-open-row-modal]");
    assert.ok(button, "kartda «Yeni plan sətri» yoxdur");
    assert.equal(button.dataset.templateRow, "r1");
    assert.match(button.textContent, /Yeni plan sətri/);
    const denied = render(boot(), politology());
    assert.equal(denied.querySelector(".wl-card__actions [data-wl-open-row-modal]"), null);
});

test("şablon forması fənnin ailə sahələrini doldurur, qrup / ixtisas / saat / sətir id-si boş qalır", () => {
    const dom = new JSDOM(`<!doctype html><html><body><form>
      <input type="hidden" name="row_id"><select name="subject_id"></select><input name="subject_text">
      <select name="period_id"></select><select name="specialty_id"></select>
      <select name="season"><option value="">-</option><option value="fall">Payız</option></select>
      <select name="row_kind"><option value="teaching">T</option><option value="other">O</option></select>
      <select name="education_form"><option value="eyani">Ə</option><option value="qiyabi">Q</option></select>
      <select name="degree_level"><option value="bachelor">B</option><option value="master">M</option></select>
      <input name="credits"><input type="number" name="credits_value" value="0">
      <input type="number" name="student_count" value="0"><input type="number" name="union_count" value="1">
      <input type="number" name="lecture_plan" value="0"><input type="number" name="seminar_total" value="0">
      <select name="group_ids" multiple><option value="g9">999 X</option></select>
    </form></body></html>`, { runScripts: "outside-only" });
    dom.window.eval(FORMS);
    const form = dom.window.document.querySelector("form");
    const source = row("r1", ["534 Bİ az"], {
        subject_id: "s1", period_id: "p1", period_label: "Payız · 2026/2027", specialty_id: "sp1", specialty: "Biznesin idarə edilməsi",
        season: "fall", row_kind: "teaching", education_form: "qiyabi", degree_level: "master", credits: "6", student_count: 25,
        union_count: 2, hours: { lecture_plan: 45, seminar_total: 30, credits_value: 6 },
    });
    source.groups = [{ id: "g1", name: "534 Bİ az" }];
    dom.window.EMSWorkloadForms.fillTemplate(form, source);
    const v = (name) => form.elements[name].value;
    assert.deepEqual(
        [v("row_id"), v("subject_id"), v("subject_text"), v("period_id"), v("specialty_id"), v("season"), v("education_form"), v("degree_level"), v("credits"), v("credits_value")],
        // 2026-12-01: ixtisas köçürülmür — yeni sətrin qruplarından törəyir (server: `row_derivation`).
        ["", "s1", "Politologiya", "p1", "", "fall", "qiyabi", "master", "6", "6"]
    );
    assert.deepEqual([v("student_count"), v("union_count"), v("lecture_plan"), v("seminar_total")], ["0", "1", "0", "0"]);
    assert.deepEqual([...form.elements.group_ids.selectedOptions].map((o) => o.value), []);
});
