"use strict";
/* «Yönləndir» basılır, heç nə olmur (sahib 2026-12-20, MR-001995): şöbə seçilməyəndə səhv mesajı həm yanlış idi
 * («Ən azı 10 simvol — hazırda 77»), həm də sürüşdürülmüş pəncərənin görünməyən başında qalırdı. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { JSDOM } = require("jsdom");
const base = path.resolve(__dirname, "../../apps/accounts/static/accounts/js/profile");
const read = name => fs.readFileSync(path.join(base, name), "utf8");
const wait = () => new Promise(resolve => setTimeout(resolve, 80));
const NOTE = "Salam. Zəhmət olmasa, qeyd olunan müraciətə baxaraq müvafiq tədbir görəsiniz.";

async function setup(submit, reply) {
    const dom = new JSDOM('<div data-apx-modal-panel><textarea data-apx-reply>' + (reply || "") + '</textarea></div>' +
        '<div data-apx-dialog="forward" hidden><div class="apx-dlg__panel">' +
        '<div data-apx-forward-sub></div><ul data-apx-errors hidden></ul><div data-apx-unit-list></div>' +
        '<textarea data-apx-note></textarea><input type="checkbox" data-apx-keep>' +
        '<label data-apx-forward-reply hidden><input type="checkbox" data-apx-send-reply><i data-apx-reply-preview></i></label>' +
        '<button data-apx-forward-send></button></div></div>' +
        '<div data-apx-dialog="create" hidden><div class="apx-dlg__panel"><ul data-apx-errors hidden></ul>' +
        '<input data-apx-subject><textarea data-apx-body></textarea><div data-apx-counter></div>' +
        '<button data-apx-create-send></button></div></div>', { runScripts: "outside-only" });
    const w = dom.window;
    const scrolled = [];
    w.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this); };
    w.eval(read("applications_core.js"));
    const ns = w.EMSApplications;
    ns.root = w.document.body;
    ns.rules = { note: 10, subject: 5, body: 20 };
    ns.api = {};
    ns.toast = () => {};
    ns.i18n = { selectUnit: "Şöbəni seçin", forwardNoteShort: "Qeyd qısadır", selectKind: "Növü seçin",
        subjectShort: "Mövzu qısadır", bodyShort: "Mətn qısadır", error: "Xəta" };
    ns.catalog = { units: [{ code: "imtahan", name: "İmtahan Mərkəzi", note: "" }, { code: "rim", name: "RİM", note: "" }] };
    w.EMSReady = {};
    w.EMSDelegate = { on: (type, selector, callback) => w.document.addEventListener(type, event => {
        const node = event.target.closest(selector);
        if (node) callback(event, node);
    }) };
    const calls = [];
    ns.submitAction = (id, action, fields, files) => { calls.push({ id, action, fields, files }); return submit(); };
    w.eval(read("applications_dialogs.js"));
    w.eval(read("applications_forward_reply.js"));
    await wait();
    ns.dialogs.openForward({ id: "a1", number: "MR-1", subject: "Mövzu", current_unit: { code: "rim" } });
    const box = w.document.querySelector('[data-apx-dialog="forward"]');
    return { w, ns, box, calls, scrolled, errors: box.querySelector("[data-apx-errors]"),
        note: box.querySelector("[data-apx-note]"), send: box.querySelector("[data-apx-forward-send]") };
}

test("no department chosen: the message names the department and is scrolled into view", async () => {
    const { calls, scrolled, errors, note, send } = await setup(() => Promise.resolve());
    note.value = NOTE;
    send.click();
    assert.equal(calls.length, 0);
    assert.equal(errors.textContent, "Şöbəni seçin");
    assert.equal(scrolled.at(-1), errors);
});

test("choosing the department clears the error and sends once", async () => {
    let finish;
    const { box, calls, errors, note, send } = await setup(() => new Promise(resolve => { finish = resolve; }));
    note.value = NOTE;
    send.click();
    box.querySelector('[data-apx-pick-unit="imtahan"]').click();
    assert.equal(errors.hidden, true);
    send.click();
    send.click();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].fields.target_unit, "imtahan");
    finish({ number: "MR-1", current_unit: { name: "İmtahan Mərkəzi" } });
    await wait();
    assert.equal(box.hidden, true);
    assert.equal(send.disabled, false);
});

test("a server refusal is shown and the button works again", async () => {
    const { box, scrolled, errors, note, send } = await setup(() =>
        Promise.reject(Object.assign(new Error("x"), { payload: { errors: { scope: ["Kafedranı seçin."] } } })));
    note.value = NOTE;
    box.querySelector('[data-apx-pick-unit="imtahan"]').click();
    send.click();
    await wait();
    assert.equal(box.hidden, false);
    assert.equal(errors.textContent, "Kafedranı seçin.");
    assert.equal(scrolled.at(-1), errors);
    assert.equal(send.disabled, false);
});

test("new request: pressing send without a type says what is missing", async () => {
    const { w } = await setup(() => Promise.resolve());
    const box = w.document.querySelector('[data-apx-dialog="create"]');
    box.querySelector("[data-apx-subject]").value = "Uzun mövzu";
    box.querySelector("[data-apx-body]").value = "Bu kifayət qədər uzun müraciət mətnidir.";
    box.__mode = "create";
    box.querySelector("[data-apx-create-send]").click();
    assert.equal(box.querySelector("[data-apx-errors]").textContent, "Növü seçin");
});

test("the chosen card is marked even if building the extra person field fails", async () => {
    const { w, ns, box, calls, note, send } = await setup(() => new Promise(() => {}));
    ns.recipientPicker = () => { throw new Error("field failed"); };
    w.addEventListener("error", event => event.preventDefault());
    const card = box.querySelector('[data-apx-pick-unit="imtahan"]');
    card.click();
    assert.equal(card.getAttribute("aria-selected"), "true");
    note.value = NOTE;
    send.click();
    assert.equal(calls[0].fields.target_unit, "imtahan");
});

test("reopening the dialog for the same request keeps the department and the note; another request starts empty", async () => {
    const { ns, box, calls, note, send } = await setup(() => Promise.resolve({ number: "MR-1", current_unit: { name: "x" } }));
    const app = { id: "a1", number: "MR-1", subject: "Mövzu", current_unit: { code: "rim" } };
    const chosen = () => box.querySelectorAll('[aria-selected="true"]').length;
    note.value = NOTE;
    box.querySelector('[data-apx-pick-unit="imtahan"]').click();
    box.hidden = true;
    ns.dialogs.openForward(app);
    assert.equal(chosen(), 1);
    assert.equal(note.value, NOTE);
    ns.dialogs.openForward({ ...app, id: "a2" });
    assert.equal(chosen(), 0);
    assert.equal(note.value, "");
    ns.dialogs.openForward(app);
    note.value = NOTE;
    box.querySelector('[data-apx-pick-unit="imtahan"]').click();
    send.click();
    await wait();
    assert.equal(calls.length, 1);
    ns.dialogs.openForward(app);
    assert.equal(chosen(), 0);
    assert.equal(note.value, "");
});

test("the typed reply is shown in the dialog and goes together with the forward", async () => {
    const { w, ns, box, calls, note, send } = await setup(() => new Promise(() => {}), "Salam, İmtahan Mərkəzinə yönləndirirəm.");
    const row = box.querySelector("[data-apx-forward-reply]");
    w.document.querySelector("[data-apx-modal-panel]").__files = ["f1"];
    assert.equal(row.hidden, false);
    assert.equal(row.querySelector("[data-apx-reply-preview]").textContent, "Salam, İmtahan Mərkəzinə yönləndirirəm.");
    note.value = NOTE;
    box.querySelector('[data-apx-pick-unit="imtahan"]').click();
    send.click();
    assert.equal(calls[0].fields.reply, "Salam, İmtahan Mərkəzinə yönləndirirəm.");
    assert.equal(calls[0].files.length, 1);
    send.disabled = false;
    row.querySelector("[data-apx-send-reply]").checked = false;
    send.click();
    assert.equal(calls[1].fields.reply, "");
    assert.equal(calls[1].files.length, 0);
    w.document.querySelector("[data-apx-reply]").value = "";
    ns.dialogs.openForward({ id: "a3", number: "MR-3", subject: "x", current_unit: { code: "rim" } });
    assert.equal(row.hidden, true);
});
