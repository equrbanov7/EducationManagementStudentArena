/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-23: «seminar planı 15-dirsə 15-dən artıq yaza bilməsin». journal_lesson_kind_budget.js ƏSL DOM-da:
   * yeni dərsdə saatı dolmuş növ seçilmir, «Passiv» saat seçiləndə açılır;
   * seçili növ heç vaxt bağlanmır (bağlı variant formada göndərilmir) — əvəzində forma göndərilmir;
   * qalan saatdan böyük dərs göndərilmir, kiçiyi göndərilir;
   * alt qruplarda yalnız seçilmiş alt qrupun sətri sayılır;
   * redaktədə, başqa müəllimin adına açılan dərsdə və silmədə heç nə bağlanmır.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/js/journal_lesson_kind_budget.js"), "utf8");

const hint = ({ kind, left, group = "", kindFull = false }) =>
    `<small data-jd-kind-budget="${kind}" data-group="${group}" data-left="${left}" data-teacher="7"` +
    `${left ? "" : " data-full"}${kindFull ? " data-kind-full" : ""} hidden>x</small>`;

const DEFAULT = [
    { kind: "lecture", left: 10 },
    { kind: "seminar", left: 0, kindFull: true },
    { kind: "lab", left: 0, group: "1" },
    { kind: "lab", left: 1, group: "2" },
];

function page({ rows = DEFAULT, kind = "lecture" } = {}) {
    const option = (value) => `<option value="${value}"${value === kind ? " selected" : ""}>${value}</option>`;
    const dom = new JSDOM(
        "<!doctype html><html><body><div data-jd-lesson-modal><form data-jd-lesson-form>" +
            '<input type="hidden" data-jd-lesson-action value="add_lesson">' +
            '<input type="hidden" data-jd-lesson-instructor value="">' +
            `<select data-jd-lesson-kind>${["lecture", "seminar", "lab"].map(option).join("")}</select>` +
            rows.map(hint).join("") +
            "<small data-jd-kind-passive-hint hidden>p</small>" +
            '<select data-jd-lesson-hours><option value="2">2</option><option value="1">1</option><option value="p2">p2</option></select>' +
            '<select data-jd-lesson-lab-group><option value=""></option><option value="1">1</option><option value="2">2</option></select>' +
            '<button type="submit" name="go">ok</button><button type="submit" name="do_delete">del</button>' +
            "</form></div></body></html>",
        { runScripts: "outside-only" }
    );
    const { window } = dom;
    window.EMSReady = (fn) => fn();
    window.EMSReady.once = (key, fn) => fn();
    window.EMSDelegate = {
        on: (evt, selector, fn) =>
            window.document.addEventListener(evt, (event) => {
                const el = event.target.closest(selector);
                if (el) fn(event, el);
            }),
    };
    window.eval(SRC);
    const $ = (sel) => window.document.querySelector(sel);
    const set = (sel, value) => {
        $(sel).value = value;
        $(sel).dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const open = (action = "add_lesson") => {
        $("[data-jd-lesson-action]").value = action;
        $("[data-jd-lesson-modal]").dispatchEvent(new window.CustomEvent("jd:lesson-modal-open", { bubbles: true }));
    };
    const submit = (name = "go") => {
        const event = new window.Event("submit", { bubbles: true, cancelable: true });
        event.submitter = $(`button[name=${name}]`);
        $("form").dispatchEvent(event);
        return event.defaultPrevented ? "blocked" : "sent";
    };
    const disabled = () => [...$("[data-jd-lesson-kind]").options].filter((o) => o.disabled).map((o) => o.value);
    const shown = () =>
        [...window.document.querySelectorAll("[data-jd-kind-budget]")]
            .filter((el) => !el.hidden)
            .map((el) => el.getAttribute("data-jd-kind-budget") + el.getAttribute("data-group"));
    return { $, set, open, submit, disabled, shown };
}

test("new lesson: a full kind is disabled, a kind with a free subgroup is not", () => {
    const p = page();
    p.open();
    assert.deepEqual(p.disabled(), ["seminar"]);
    assert.deepEqual(p.shown(), ["lecture"]);
    assert.equal(p.$("[data-jd-kind-passive-hint]").hidden, false);
    assert.equal(p.submit(), "sent");
});

test("passive hours open the full kind; back to regular hours the selected full kind stays submittable but is refused", () => {
    const p = page();
    p.open();
    p.set("[data-jd-lesson-hours]", "p2");
    assert.deepEqual(p.disabled(), []);
    p.set("[data-jd-lesson-kind]", "seminar");
    assert.equal(p.submit(), "sent");
    p.set("[data-jd-lesson-hours]", "2");
    assert.deepEqual(p.disabled(), []);
    assert.equal(p.submit(), "blocked");
    assert.equal(p.$('[data-jd-kind-budget="seminar"]').getAttribute("role"), "alert");
});

test("lab subgroups: only the picked subgroup counts and the remainder limits the hours", () => {
    const p = page({ kind: "lab" });
    p.open();
    assert.deepEqual(p.shown(), ["lab1", "lab2"]);
    assert.equal(p.submit(), "sent"); // alt qrup seçilməyib — başqa yoxlamanın işidir
    p.set("[data-jd-lesson-lab-group]", "1");
    assert.deepEqual(p.shown(), ["lab1"]);
    assert.equal(p.submit(), "blocked");
    p.set("[data-jd-lesson-lab-group]", "2");
    assert.equal(p.submit(), "blocked"); // 1 saat qalıb, dərs 2 saatdır
    p.set("[data-jd-lesson-hours]", "1");
    assert.equal(p.submit(), "sent");
});

test("editing, another teacher's lesson and deletion are never blocked here", () => {
    const p = page({ kind: "seminar" });
    p.open("update_lesson");
    assert.deepEqual(p.disabled(), []);
    assert.equal(p.submit(), "sent");
    p.open();
    assert.equal(p.submit(), "blocked");
    assert.equal(p.submit("do_delete"), "sent");
    p.set("[data-jd-lesson-instructor]", "9");
    assert.equal(p.submit(), "sent");
    p.set("[data-jd-lesson-instructor]", "7");
    assert.equal(p.submit(), "blocked");
});

test("no budget rows (unknown plan): nothing is closed", () => {
    const p = page({ rows: [], kind: "seminar" });
    p.open();
    assert.deepEqual(p.disabled(), []);
    assert.equal(p.submit(), "sent");
});
