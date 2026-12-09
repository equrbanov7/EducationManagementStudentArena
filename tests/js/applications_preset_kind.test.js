"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { JSDOM } = require("jsdom");

const scripts = path.resolve(__dirname, "../../apps/accounts/static/accounts/js/profile");

async function openCabinet(code, canCreate) {
    const dom = new JSDOM(`<main data-apx-root data-new-kind="${code}" data-can-create="${canCreate ? 1 : 0}">
        <div data-apx-dialog="create" hidden>
            <div><div data-apx-kind-list></div></div><div data-apx-route></div>
            <input data-apx-subject><textarea data-apx-body></textarea>
        </div></main>`, { runScripts: "outside-only" });
    const { window } = dom;
    for (const file of ["applications_core.js", "applications_dialogs.js", "applications.js"]) {
        window.eval(readFileSync(path.join(scripts, file), "utf8"));
    }
    const applications = window.EMSApplications;
    applications.api.catalog = async () => ({ kinds: [{ code: "transkript", label: "Transkript sorğusu" }] });
    applications.api.kpis = async () => ({});
    applications.boot();
    await new Promise(resolve => setImmediate(resolve));
    return dom;
}

test("a known application deep link opens its create dialog with the catalog choice selected", async () => {
    const dom = await openCabinet("transkript", true);
    try {
        const dialog = dom.window.document.querySelector("[data-apx-dialog=create]");
        assert.equal(dialog.hidden, false);
        assert.equal(dialog.querySelector('[data-apx-pick-kind="transkript"]').getAttribute("aria-selected"), "true");
        assert.equal(dom.window.document.querySelector("main").dataset.newKind, "");
    } finally {
        dom.window.close();
    }
});

test("unknown and unauthorized presets leave the application dialog closed", async () => {
    for (const [code, canCreate] of [["unknown", true], ["transkript", false]]) {
        const dom = await openCabinet(code, canCreate);
        try {
            assert.equal(dom.window.document.querySelector("[data-apx-dialog=create]").hidden, true);
        } finally {
            dom.window.close();
        }
    }
});

test("a locked journal cell link fills the subject and body, and the teacher can still edit them", async () => {
    const dom = new JSDOM(`<main data-apx-root data-new-kind="texniki" data-can-create="1"
        data-new-subject="Jurnal düzəlişi: Məmmədova Aysel — Fizika, 26.11.2026"
        data-new-body="Tələbə: Məmmədova Aysel&#10;Hazırkı qeyd: q/b">
        <div data-apx-dialog="create" hidden>
            <div><div data-apx-kind-list></div></div><div data-apx-route></div>
            <input data-apx-subject><textarea data-apx-body></textarea>
        </div></main>`, { runScripts: "outside-only" });
    const { window } = dom;
    try {
        for (const file of ["applications_core.js", "applications_dialogs.js", "applications.js"]) {
            window.eval(readFileSync(path.join(scripts, file), "utf8"));
        }
        const applications = window.EMSApplications;
        applications.api.catalog = async () => ({ kinds: [{ code: "texniki", label: "Texniki problem" }] });
        applications.api.kpis = async () => ({});
        applications.boot();
        await new Promise(resolve => setImmediate(resolve));
        const dialog = window.document.querySelector("[data-apx-dialog=create]");
        const subject = dialog.querySelector("[data-apx-subject]");
        const body = dialog.querySelector("[data-apx-body]");
        assert.equal(dialog.hidden, false);
        assert.equal(subject.value, "Jurnal düzəlişi: Məmmədova Aysel — Fizika, 26.11.2026");
        assert.equal(body.value, "Tələbə: Məmmədova Aysel\nHazırkı qeyd: q/b");
        assert.match(dialog.getAttribute("data-ems-draft-item"), /^cell-/);
        subject.value = "Öz mövzum";
        assert.equal(subject.value, "Öz mövzum");
        const root = window.document.querySelector("main");
        assert.equal(root.dataset.newSubject, "");
        assert.equal(root.dataset.newBody, "");
    } finally {
        window.close();
    }
});
