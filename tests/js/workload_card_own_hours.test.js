/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-01 («Politologiya» kartı): «45 saat dersin oz sillabus yuku yoxdu burda» + patok nişanı yox idi.
   `workload_distribution_cards.js` + `workload_distribution_render.js` ƏSL DOM-da (jsdom).

   Müqavilə:
     • kart başlığında yük «Yük: 60 saat», yanında fənnin öz saatı «Fənn: 45 s · 30 mühazirə · 15 seminar»;
       təhsil forması fərqlidirsə «Fənn (Qiyabi): …» ayrıca nişan;
     • server `patok: true` verəndə başlıqda «Patok» nişanı; tək qruplu kartda yoxdur;
     • iki qrupu BİR sətirdə olan axının plan sətri «Patok · 2 qrup birlikdə» yazır (tərəfdaş sətrin
       «Patok · … ilə birlikdə» xətti kimi); tək qruplu sətir yazmır.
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

function boot() {
    const dom = new JSDOM('<!doctype html><html><body><div data-wl-rows></div></body></html>', {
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
