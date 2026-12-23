/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-23 («jurnala yazılan səssiz itməsin»): dərs redaktə pəncərəsi açılanda gördüyü dəyərləri `lesson_seen`
   gizli sahəsində aparır (server: apps/registrar/lesson_edit_version.py) və dərsin otağı siyahıda olmasa da seçimdə qalır.
   ƏSL göndərilən fayllar jsdom-da: journal_grid_lesson_modal.js + journal_lesson_room.js.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const JS = (name) => fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/js", name), "utf8");

function page(rooms) {
    const html =
        '<button id="add" data-jd-open-lesson-modal>+</button>' +
        '<button id="edit" data-jd-edit-lesson data-action-url="/l/1/" data-lesson-date="2026-10-13" data-lesson-kind="lecture"' +
        ' data-lesson-topic="Giriş" data-lesson-hours="p2" data-lesson-start="08:30" data-lesson-end="10:00"' +
        ' data-lesson-instructor="" data-lesson-room="r1" data-lesson-lab-group="" data-lesson-seminar-group="2">e</button>' +
        '<div data-jd-lesson-modal data-rooms-url="/rooms/" data-current-room-label="Dərsin hazırkı otağı" hidden>' +
        "<h3 data-jd-modal-title-add></h3><h3 data-jd-modal-title-edit hidden></h3>" +
        '<form data-jd-lesson-form data-add-url="/add/">' +
        '<input type="hidden" name="action" value="add_lesson" data-jd-lesson-action>' +
        '<input type="hidden" name="lesson_seen" value="" data-jd-lesson-seen>' +
        '<input name="lesson_date" value="2026-10-12" data-jd-lesson-date>' +
        '<input name="lesson_topic" data-jd-lesson-topic>' +
        '<select name="lesson_hours" data-jd-lesson-hours><option value="2">2</option><option value="p2">p</option></select>' +
        '<select name="lesson_time" data-jd-lesson-time><option value="08:30|10:00">08:30</option></select>' +
        '<select data-jd-lesson-building><option value=""></option></select>' +
        '<select name="lesson_room" data-jd-lesson-room><option value="">—</option></select>' +
        '<button type="submit" name="do_delete" value="1" data-jd-lesson-delete hidden>x</button>' +
        "</form></div>";
    const { window } = new JSDOM("<!doctype html><html><body>" + html + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/o1/",
    });
    window.gettext = (text) => text;
    window.EMSReady = (fn) => fn();
    window.EMSReady.once = (key, fn) => fn();
    window.EMSDelegate = { on() {} };
    window.fetch = () => rooms();
    window.EMSJournalGrid = {
        setStep() {},
        stepOfActiveTab: () => 0,
        showJdConfirm() {},
        lockPageScroll() {},
        unlockPageScroll() {},
        setSelectValue(select, value) {
            if (select) select.value = value || "";
        },
    };
    window.eval(JS("journal_grid_lesson_modal.js"));
    window.eval(JS("journal_lesson_room.js"));
    return { window, $: (selector) => window.document.querySelector(selector) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const list = (rows) => () => Promise.resolve({ ok: true, json: () => Promise.resolve(rows) });

test("editing carries every value seen at opening; «Yeni dərs» carries none", async () => {
    const { $ } = page(list([{ id: "r1", name: "33", building: "A" }]));
    $("#edit").click();
    assert.deepEqual(JSON.parse($("[data-jd-lesson-seen]").value), {
        topic: "Giriş",
        date: "2026-10-13",
        time: "08:30|10:00",
        kind: "lecture",
        hours: "p2",
        instructor: "",
        room: "r1",
        lab_group: "",
        seminar_group: "2",
    });
    $("#add").click();
    assert.equal($("[data-jd-lesson-seen]").value, "");
    await settle();
});

for (const [name, rooms] of [
    ["the list did not load", () => Promise.reject(new Error("offline"))],
    ["the server answered with an error", () => Promise.resolve({ ok: false, status: 503 })],
    ["the room is no longer in the list", list([{ id: "r9", name: "12", building: "B" }])],
]) {
    test("the lesson keeps its room when " + name, async () => {
        const { $ } = page(rooms);
        $("#edit").click();
        await settle();
        const select = $("[data-jd-lesson-room]");
        assert.equal(select.value, "r1");
        assert.equal(select.selectedOptions[0].textContent, "Dərsin hazırkı otağı");
        $("#add").click();
        await settle();
        assert.equal(select.value, "", "a new lesson does not inherit it");
    });
}
