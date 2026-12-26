"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const dir = path.resolve(__dirname, "../../apps/accounts/static/accounts/js/profile");
const read = name => fs.readFileSync(path.join(dir, name), "utf8");
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

function setup(fetchJSON) {
    const dom = new JSDOM('<div id="box"><div data-apx-unit-list></div></div>', { runScripts: "outside-only" });
    const toasts = [];
    dom.window.EMSApplications = { t: key => key, toast: text => toasts.push(text) };
    dom.window.EMSCore = { fetchJSON };
    dom.window.eval(read("applications_recipients.js"));
    dom.window.eval(read("applications_teachers.js"));
    return { dom, toasts, box: dom.window.document.getElementById("box"), pick: dom.window.EMSApplications.recipientPicker };
}
const unit = { code: "muellim", requires_recipient: true, recipients: [], recipients_url: "/teachers/" };

test("müəllim siyahısı bir dəfə yüklənir və seçiciyə yazılır", async () => {
    let calls = 0;
    const { dom, box, pick } = setup(async () => {
        calls += 1;
        return { results: [{ id: "7", name: "Əliyeva <b>Aysel</b>", title: "Kafedra A" }] };
    });
    pick(box, unit);
    pick(box, unit);
    await settle();
    const select = box.querySelector("select");
    assert.equal(calls, 1);
    assert.equal(select.options.length, 2);
    assert.equal(select.options[0].textContent, "selectTeacher");
    assert.equal(select.options[1].textContent, "Əliyeva <b>Aysel</b>");
    assert.equal(select.options[1].getAttribute("data-subtext"), "Kafedra A");
    assert.equal(select.getAttribute("data-live-search"), "true");
    assert.equal(select.required, true);
    dom.window.close();
});

test("başqa şöbə seçiləndə gec gələn siyahı ora yazılmır", async () => {
    const { dom, box, pick } = setup(async () => ({ results: [{ id: "7", name: "Ad" }] }));
    pick(box, unit);
    pick(box, { requires_recipient: true, recipients: [{ id: "1", name: "Prorektor" }] });
    await settle();
    assert.deepEqual([...box.querySelector("select").options].map(o => o.value), ["", "1"]);
    dom.window.close();
});

test("yükləmə alınmasa xəbər verilir və təkrar seçimdə yenidən cəhd olunur", async () => {
    let calls = 0;
    const { dom, box, pick, toasts } = setup(async () => {
        calls += 1;
        if (calls === 1) { throw new Error("offline"); }
        return { results: [{ id: "7", name: "Ad" }] };
    });
    pick(box, unit);
    await settle();
    assert.deepEqual(toasts, ["teachersFailed"]);
    pick(box, unit);
    await settle();
    assert.equal(box.querySelector("select").options.length, 2);
    dom.window.close();
});
