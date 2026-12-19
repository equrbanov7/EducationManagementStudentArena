/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-19 (QA D/B5): dərs modalında bazar / bayram günü bağlıdır, yeni dərsin mövzusu məcburidir.
   journal_lesson_day_rules.js ƏSL DOM-da (jsdom):
   * bazar və bayram (adı ilə) günləri rədd, «iş gününə köçürülmüş» bazar və adi gün açıq;
   * tarix seçicisinin gün düymələri bağlanır, klik / Enter seçmir, səbəb sahənin altında;
   * yazılmış / seçilmiş tarix → mətn + customValidity; forma göndərilmir;
   * REDAKTƏDƏ dərsin öz (dəyişməyən) tarixi bağlanmır; başqa bağlı günə köçürmə rədd;
   * yeni dərsdə mövzu boşdursa forma göndərilmir; redaktədə mövzu tələbi yoxdur;
   * JSON adası yoxdursa heç nə etmir.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/js/journal_lesson_day_rules.js"), "utf8");
const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "İyun", "İyul", "Avqust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"];
const CAL = {
    holidays: { "2026-11-09": "Dövlət Bayrağı Günü" },
    workdays: ["2026-12-06"],
    messages: {
        sunday: "{date} bazar günüdür — bazar günü dərs əlavə etmək olmaz.",
        holiday: "{date} — «{name}» (bayram / qeyri-iş günü).",
        topic: "Dərsin mövzusu tələb olunur",
    },
};

function page({ calendar = CAL } = {}) {
    const island = calendar ? '<script id="jdLessonDayCalendar" type="application/json">' + JSON.stringify(calendar) + "</script>" : "";
    const days = [6, 7, 12, 13, 14]
        .map((d) => {
            const wd = ["Bazar", "Bazar ertəsi", "Çərşənbə axşamı", "Çərşənbə", "Cümə axşamı", "Cümə", "Şənbə"][new Date(2026, 11, d).getDay()];
            return '<button type="button" data-ems-dt-day="' + d + '" aria-label="' + d + " Dekabr 2026, " + wd + '">' + d + "</button>";
        })
        .join("");
    const html =
        '<div data-jd-lesson-modal><form data-jd-lesson-form action="/x/">' +
        '<input type="hidden" data-jd-lesson-action value="add_lesson">' +
        '<span class="ems-dt" data-ems-dt><input type="text" data-ems-dt-input>' +
        '<input type="text" name="lesson_date" hidden data-ems-dt-iso data-jd-lesson-date><div class="pop">' + days + "</div></span>" +
        '<small data-jd-lesson-day-error hidden></small>' + island +
        '<input type="text" name="lesson_topic" data-jd-lesson-topic><small data-jd-lesson-topic-error hidden></small>' +
        '<select name="lesson_hours" data-jd-lesson-hours><option value="">std</option><option value="2">2</option><option value="p2">p2</option></select>' +
        '<button type="submit" name="go">ok</button><button type="submit" name="do_delete" value="1">del</button>' +
        "</form></div>";
    const dom = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", { runScripts: "outside-only" });
    const { window } = dom;
    window.EMSReady = (fn) => fn();
    window.EMSReady.once = (key, fn) => fn();
    window.EMSDateTime = { _internal: { texts: () => ({ months: MONTHS }) }, validate: () => ({ ok: true }) };
    const picked = [];
    window.document.addEventListener("click", (e) => {
        if (e.target.matches && e.target.matches("[data-ems-dt-day]")) picked.push(e.target.getAttribute("data-ems-dt-day"));
    });
    window.eval(SRC);
    const $ = (sel) => window.document.querySelector(sel);
    const modal = $("[data-jd-lesson-modal]");
    const open = (detail) => {
        $("[data-jd-lesson-action]").value = detail ? "update_lesson" : "add_lesson";
        modal.dispatchEvent(new window.CustomEvent("jd:lesson-modal-open", { detail: detail || null, bubbles: true }));
    };
    const setDate = (iso) => {
        $("[data-jd-lesson-date]").value = iso;
        $("[data-jd-lesson-date]").dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const submit = (name = "go") => {
        const btn = $("button[name=" + name + "]");
        const ev = new window.Event("submit", { bubbles: true, cancelable: true });
        ev.submitter = btn;
        $("form").dispatchEvent(ev); // jsdom forma göndərişini icra etmir — yalnız `defaultPrevented` yoxlanır
        return ev.defaultPrevented ? "blocked" : "sent";
    };
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    return { window, $, modal, open, setDate, submit, picked, settle };
}

test("dayError: every Sunday (even a declared workday) and named holiday refused; Saturday allowed", () => {
    const p = page();
    const api = p.window.EMSJournalLessonDay;
    assert.match(api.dayError("2026-12-13"), /^13\.12\.2026 bazar günüdür/);
    assert.match(api.dayError("2026-11-09"), /«Dövlət Bayrağı Günü»/);
    assert.match(api.dayError("2026-12-06"), /bazar günüdür/); // sahib 2026-12-20
    assert.equal(api.dayError("2026-12-12"), "");
    assert.equal(api.dayError(""), "");
});

test("new lesson on a Sunday: hint + customValidity, submit blocked; a weekday clears it", () => {
    const p = page();
    p.open(null);
    p.$("[data-jd-lesson-topic]").value = "Giriş";
    p.setDate("2026-12-13");
    const hint = p.$("[data-jd-lesson-day-error]");
    assert.equal(hint.hidden, false);
    assert.match(hint.textContent, /bazar günüdür/);
    assert.match(p.$("[data-ems-dt-input]").validationMessage, /bazar günüdür/);
    assert.equal(p.submit(), "blocked");
    p.setDate("2026-12-14");
    assert.equal(hint.hidden, true);
    assert.equal(p.$("[data-ems-dt-input]").validationMessage, "");
    assert.equal(p.submit(), "sent");
});

test("holiday date is refused with its name", () => {
    const p = page();
    p.open(null);
    p.$("[data-jd-lesson-topic]").value = "Giriş";
    p.setDate("2026-11-09");
    assert.match(p.$("[data-jd-lesson-day-error]").textContent, /Dövlət Bayrağı Günü/);
    assert.equal(p.submit(), "blocked");
});

test("picker day buttons: Sunday disabled with reason, click does not pick it; other days pickable", async () => {
    const p = page();
    p.open(null);
    await p.settle();
    // Seçici günləri sonradan çəkir — müşahidəçi təzə düymələri bəzəyir.
    const pop = p.$(".pop");
    pop.innerHTML = pop.innerHTML; // yenidən render
    await p.settle();
    const sun = p.$('[data-ems-dt-day="13"]');
    assert.ok(sun.classList.contains("is-disabled"));
    assert.equal(sun.getAttribute("aria-disabled"), "true");
    assert.match(sun.title, /bazar günüdür/);
    assert.ok(p.$('[data-ems-dt-day="6"]').classList.contains("is-disabled"), "declared workday Sunday is closed too");
    assert.ok(!p.$('[data-ems-dt-day="12"]').classList.contains("is-disabled"));
    sun.click();
    p.$('[data-ems-dt-day="14"]').click();
    assert.deepEqual(p.picked, ["14"]);
    assert.match(p.$("[data-jd-lesson-day-error]").textContent, /bazar günüdür/);
    const key = new p.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    sun.dispatchEvent(key);
    assert.equal(key.defaultPrevented, true);
});

test("editing keeps the lesson's own Sunday date usable but refuses moving to another Sunday", () => {
    const p = page();
    p.setDate("2026-12-13");
    p.open({ date: "2026-12-13" });
    assert.equal(p.$("[data-jd-lesson-day-error]").hidden, true);
    assert.equal(p.submit(), "sent", "old Sunday lesson stays editable (topic not required on edit)");
    p.setDate("2026-11-09");
    assert.equal(p.submit(), "blocked");
    assert.equal(p.submit("do_delete"), "sent", "delete is never blocked");
});

test("new lesson without a topic is blocked with the message; required attribute set", () => {
    const p = page();
    p.open(null);
    p.setDate("2026-12-14");
    assert.equal(p.$("[data-jd-lesson-topic]").required, true);
    assert.equal(p.submit(), "blocked");
    assert.match(p.$("[data-jd-lesson-topic-error]").textContent, /mövzusu tələb olunur/);
    p.$("[data-jd-lesson-topic]").value = "  Giriş ";
    p.$("[data-jd-lesson-topic]").dispatchEvent(new p.window.Event("input", { bubbles: true }));
    assert.equal(p.$("[data-jd-lesson-topic-error]").hidden, true);
    assert.equal(p.submit(), "sent");
    p.open({ date: "2026-12-14" });
    assert.equal(p.$("[data-jd-lesson-topic]").required, false);
});

test("without the calendar island the module is inert", () => {
    const p = page({ calendar: null });
    p.open(null);
    p.setDate("2026-12-13");
    assert.equal(p.$("[data-jd-lesson-day-error]").hidden, true);
    assert.equal(p.submit(), "sent");
});

test("passive lesson (p… hours) needs no topic; switching back to a normal lesson requires it again (owner 2026-12-20)", () => {
    const p = page();
    p.open(null);
    p.setDate("2026-12-14");
    const hours = p.$("[data-jd-lesson-hours]");
    hours.value = "p2";
    hours.dispatchEvent(new p.window.Event("change", { bubbles: true }));
    assert.equal(p.$("[data-jd-lesson-topic]").required, false);
    assert.equal(p.submit(), "sent");
    hours.value = "2";
    hours.dispatchEvent(new p.window.Event("change", { bubbles: true }));
    assert.equal(p.$("[data-jd-lesson-topic]").required, true);
    assert.equal(p.submit(), "blocked");
});
