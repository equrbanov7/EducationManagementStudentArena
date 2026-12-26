/* ═══════════════════════════════════════════════════════════════════════════
   core/form_draft.js — uzun formaların brauzer qaralaması (sahib 2026-12-09: «internet gedəndə yazdığı itməsin»).

   * Yazdıqca qaralama `localStorage`-a düşür (istifadəçi + yol + açar); fayl/parol/gizli/CSRF düşmür.
   * Açılışda serverin dəyərindən fərqli qaralama bərpa olunur + «bərpa olundu» zolağı; «Ləğv et» server dəyərini
     qaytarır. Eyni / 7 gündən (server saatı ilə) köhnə qaralama silinir.
   * Silinir YALNIZ `ems:draft-clear` (AJAX uğuru) və ya server göndərişin nömrəsini `data-saved`-də təsdiqləyəndə
     (core/form_drafts.py, 2026-12-23): giriş səhifəsi / xəta səhifəsi / başqa səhifə qaralamanı silmir.
   * Sonradan açılan modal (`scan`), bir formada çox obyekt (`data-ems-draft-item` + `restore`).
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + core/form_draft).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const INIT = read("static/js/ems_ajax_init.js");
const DRAFT = read("static/js/core/form_draft_fields.js") + read("static/js/core/form_draft.js");

const URL = "http://localhost/appeals/create/7/";
const KEY = "ems-draft:u1:/appeals/create/7/:appeal-create-7";
const i18n = (saved) =>
    '<div hidden data-ems-draft-i18n data-user="u1" data-msg-restored="restored" data-msg-discard="discard" data-msg-lost="lost" data-msg-lost-close="close"' +
    ` data-msg-offline-request="offline" data-saved="${saved}"></div>`;

const FORM =
    '<form method="post" action="/appeals/create/7/" data-ems-draft="appeal-create-7">' +
    '<input type="hidden" name="csrfmiddlewaretoken" value="tok">' +
    '<input type="hidden" name="secret" value="s">' +
    '<input type="password" name="pw" value="">' +
    '<input type="file" name="doc">' +
    '<input type="text" name="title" value="server title">' +
    '<textarea name="comment">server comment</textarea>' +
    '<select name="kind"><option value="">—</option><option value="a">A</option><option value="b" selected>B</option></select>' +
    '<input type="checkbox" name="agree" value="1">' +
    '<button type="submit">send</button>' +
    "</form>";

function load({ body = FORM, url = URL, local = {}, saved = "", now = 0 } = {}) {
    const virtualConsole = new VirtualConsole(); // jsdom «form submission not implemented» səsini susdur
    const dom = new JSDOM("<!doctype html><html><body>" + i18n(saved) + body + "</body></html>", {
        runScripts: "outside-only",
        url,
        virtualConsole,
    });
    const { window } = dom;
    Object.entries(local).forEach(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)));
    if (now) window.EMSJournalUnsent = { known: () => true, now: () => now }; // server saatı (journal_unsent.js)
    window.eval(INIT);
    window.eval(DRAFT);
    return window;
}

const settle = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));
const $ = (window, selector) => window.document.querySelector(selector);
const stored = (window, key = KEY) => JSON.parse(window.localStorage.getItem(key) || "null");

function type(window, selector, value) {
    const field = $(window, selector);
    field.value = value;
    field.dispatchEvent(new window.Event("input", { bubbles: true }));
}

test("typing saves a debounced draft of the visible fields only (no csrf / hidden / password / file)", async () => {
    const window = load();
    await settle();
    type(window, '[name="comment"]', "my long explanation");
    assert.equal(stored(window), null, "debounced — nothing written yet");
    await settle(700);
    const draft = stored(window);
    assert.ok(draft && draft.at, "draft written with a timestamp");
    assert.equal(draft.values["comment#0"], "my long explanation");
    assert.equal(draft.values["title#0"], "server title");
    assert.equal(draft.values["kind#0"], "b");
    assert.equal(draft.values["agree=1"], false);
    const keys = Object.keys(draft.values).join(" ");
    assert.ok(!/csrf|secret|pw|doc/.test(keys), "skipped fields: " + keys);
    window.close();
});

test("going back to the server values removes the draft", async () => {
    const window = load();
    await settle();
    type(window, '[name="title"]', "changed");
    await settle(700);
    assert.ok(stored(window));
    type(window, '[name="title"]', "server title");
    await settle(700);
    assert.equal(stored(window), null);
    window.close();
});

test("a different draft is restored on load with a banner; «discard» brings back the server values", async () => {
    const window = load({
        local: { [KEY]: { values: { "title#0": "server title", "comment#0": "typed offline", "kind#0": "a", "agree=1": true }, at: Date.now() } },
    });
    let changes = 0;
    window.document.addEventListener("change", () => (changes += 1));
    await settle();
    assert.equal($(window, '[name="comment"]').value, "typed offline");
    assert.equal($(window, '[name="kind"]').value, "a");
    assert.equal($(window, '[name="agree"]').checked, true);
    assert.ok(changes >= 3, "change events let page widgets follow the restored values");
    const bar = $(window, "[data-ems-draft-bar]");
    assert.ok(bar, "banner shown");
    assert.match(bar.textContent, /restored/);
    assert.equal(bar.parentNode, $(window, "form"), "banner sits at the top of the form");

    $(window, "[data-ems-draft-discard]").click();
    assert.equal($(window, '[name="comment"]').value, "server comment");
    assert.equal($(window, '[name="kind"]').value, "b");
    assert.equal($(window, '[name="agree"]').checked, false);
    assert.equal($(window, "[data-ems-draft-bar]"), null);
    assert.equal(stored(window), null);
    window.close();
});

test("a draft equal to what the server shows, or older than 7 days, is dropped without a banner", async () => {
    const same = load({ local: { [KEY]: { values: { "title#0": "server title", "comment#0": "server comment" }, at: Date.now() } } });
    await settle();
    assert.equal(stored(same), null);
    assert.equal($(same, "[data-ems-draft-bar]"), null);
    same.close();

    const old = load({
        local: { [KEY]: { values: { "comment#0": "ancient" }, at: Date.now(), seen: Date.now() - 8 * 24 * 3600 * 1000 } },
        now: Date.now(),
    });
    await settle();
    assert.equal($(old, '[name="comment"]').value, "server comment");
    assert.equal(stored(old), null);
    old.close();
});

test("drafts are per user: another account's draft on the same browser is not restored", async () => {
    const other = "ems-draft:u2:/appeals/create/7/:appeal-create-7";
    const window = load({ local: { [other]: { values: { "comment#0": "someone else" }, at: Date.now() } } });
    await settle();
    assert.equal($(window, '[name="comment"]').value, "server comment");
    assert.ok(stored(window, other), "the other user's draft is left alone");
    window.close();
});

test("`ems:draft-clear` (AJAX success) removes the draft", async () => {
    const window = load();
    await settle();
    type(window, '[name="comment"]', "sent via fetch");
    await settle(700);
    assert.ok(stored(window));
    $(window, "form").dispatchEvent(new window.CustomEvent("ems:draft-clear", { bubbles: true }));
    assert.equal(stored(window), null);
    await settle(700);
    assert.equal(stored(window), null, "the cleared values are the new baseline");
    window.close();
});

const submit = (window) =>
    $(window, "form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));

/* Yazıb göndərir: {draft, id} — brauzerdə qalan qaralama və formanın apardığı göndəriş nömrəsi. */
async function send(body = FORM, text = "posted") {
    const window = load({ body });
    await settle();
    type(window, '[name="comment"]', text);
    submit(window);
    const sent = { draft: stored(window), id: $(window, '[name="ems_draft_id"]').value };
    window.close();
    return sent;
}

test("a full-page submit flushes the draft and stamps it with the id the form carries", async () => {
    const { draft, id } = await send();
    assert.equal(draft.values["comment#0"], "posted");
    assert.match(id, /^[A-Za-z0-9-]{8,64}$/, "the server accepts only this shape (core/form_drafts.py)");
    assert.equal(draft.sent, id);
});

test("nothing saved: the login page, an error page and Home keep the draft; the form offers it again", async () => {
    const { draft } = await send();
    for (const url of ["http://localhost/accounts/login/", "http://localhost/"]) {
        const other = load({ body: "<p>another page</p>", url, local: { [KEY]: draft }, saved: "other-id-123" });
        await settle();
        assert.deepEqual(stored(other), draft, url);
        other.close();
    }
    const back = load({ local: { [KEY]: draft } });
    await settle();
    assert.equal($(back, '[name="comment"]').value, "posted");
    assert.ok($(back, "[data-ems-draft-bar]"));
    back.close();
});

test("the server's «saved» marker clears exactly that draft, on any page and even some pages later", async () => {
    const { draft, id } = await send();
    const elsewhere = load({ body: "<p>list</p>", url: "http://localhost/appeals/", local: { [KEY]: draft }, saved: `older-id-1 ${id} newer-id-1` });
    await settle();
    assert.equal(stored(elsewhere), null);
    elsewhere.close();
    const form = load({ local: { [KEY]: draft }, saved: id });
    await settle();
    assert.equal($(form, '[name="comment"]').value, "server comment", "a saved form does not offer the old draft");
    assert.equal($(form, "[data-ems-draft-bar]"), null);
    form.close();
});

test("text typed after the submit is a new draft: the old marker does not clear it", async () => {
    const window = load();
    await settle();
    type(window, '[name="comment"]', "first");
    submit(window);
    const id = $(window, '[name="ems_draft_id"]').value;
    window.dispatchEvent(new window.Event("pagehide"));
    assert.equal(stored(window).sent, id, "leaving the page keeps the id");
    type(window, '[name="comment"]', "first and more");
    await settle(700);
    const draft = stored(window);
    assert.equal(draft.sent, undefined);
    window.close();
    const next = load({ local: { [KEY]: draft }, saved: id });
    await settle();
    assert.equal($(next, '[name="comment"]').value, "first and more");
    next.close();
});

test("a rejected form that comes back with the typed text keeps the draft, also when it is sent again", async () => {
    const { draft } = await send();
    const echoed = FORM.replace("server comment", "posted");
    const window = load({ body: echoed, local: { [KEY]: draft } });
    await settle();
    assert.ok(stored(window), "the server shows the text, but it is not written yet");
    submit(window);
    assert.equal(stored(window).values["comment#0"], "posted");
    window.close();
});

test("a prevented submit (client validation / AJAX) is not treated as sent", async () => {
    const window = load();
    await settle();
    type(window, '[name="comment"]', "typed");
    $(window, "form").addEventListener("submit", (event) => event.preventDefault());
    submit(window);
    assert.equal($(window, '[name="ems_draft_id"]'), null);
    await settle(700);
    assert.equal(stored(window).sent, undefined);
    window.close();
});

test("a form inserted later (AJAX modal) is restored by `EMSFormDraft.scan` and on first focus", async () => {
    const key = "ems-draft:u1:/profile/:appeal-review-5";
    const window = load({
        body: '<div id="modal"></div>',
        url: "http://localhost/profile/",
        local: { [key]: { values: { "response_1#0": "half-written reply" }, at: Date.now() } },
    });
    await settle();
    const host = $(window, "#modal");
    host.innerHTML = '<form data-ems-draft="appeal-review-5"><textarea name="response_1"></textarea></form>';
    window.EMSFormDraft.scan(host);
    assert.equal($(window, '[name="response_1"]').value, "half-written reply");
    assert.ok($(window, "[data-ems-draft-bar]"));

    host.innerHTML = '<form data-ems-draft="appeal-review-5"><textarea name="response_1"></textarea></form>';
    $(window, '[name="response_1"]').dispatchEvent(new window.FocusEvent("focusin", { bubbles: true }));
    assert.equal($(window, '[name="response_1"]').value, "half-written reply", "restored on first focus too");
    window.close();
});

test("one modal for many objects: `data-ems-draft-item` + `restore()` keep drafts apart; manual containers wait", async () => {
    const base = "ems-draft:u1:/journal/9/:jd-lesson-9";
    const window = load({
        url: "http://localhost/journal/9/",
        body:
            '<div data-ems-draft="jd-lesson-9" data-ems-draft-manual data-ems-draft-fields="topic off_*">' +
            '<div data-ems-draft-banner></div><input name="topic" value=""><textarea name="off_reason"></textarea>' +
            '<input name="room" value=""></div>',
        local: { [base + ":/lesson/2/"]: { values: { "topic#0": "Lesson two topic" }, at: Date.now() } },
    });
    await settle();
    const box = $(window, "[data-ems-draft]");
    assert.equal($(window, '[name="topic"]').value, "", "manual: nothing restored on page load");

    box.setAttribute("data-ems-draft-item", "/lesson/1/");
    window.EMSFormDraft.restore(box);
    assert.equal($(window, '[name="topic"]').value, "");
    type(window, '[name="topic"]', "Lesson one topic");
    type(window, '[name="room"]', "A-101");
    await settle(700);
    assert.deepEqual(stored(window, base + ":/lesson/1/").values, { "topic#0": "Lesson one topic", "off_reason#0": "" });

    $(window, '[name="topic"]').value = ""; // JS modal refills for another lesson
    box.setAttribute("data-ems-draft-item", "/lesson/2/");
    window.EMSFormDraft.restore(box);
    assert.equal($(window, '[name="topic"]').value, "Lesson two topic");
    assert.ok($(window, "[data-ems-draft-banner] [data-ems-draft-bar]"), "banner goes into the slot");
    window.close();
});

test("`ems:offline-blocked` writes the draft immediately (no debounce wait)", async () => {
    const window = load();
    await settle();
    $(window, '[name="comment"]').value = "typed just before the click";
    $(window, "form").dispatchEvent(new window.CustomEvent("ems:offline-blocked", { bubbles: true }));
    assert.equal(stored(window).values["comment#0"], "typed just before the click");
    window.close();
});

test("a table form keeps only edited cells and never puts an old value over a newer one", async () => {
    const table = (one, two) =>
        '<form method="post" data-ems-draft="appeal-create-7" data-ems-draft-cells>' +
        `<input name="score__L__E1" value="${one}"><input name="score__L__E2" value="${two}"></form>`;
    const a = load({ body: table("", "7") });
    type(a, "[name=score__L__E1]", "8");
    await settle(700);
    assert.deepEqual(Object.keys(stored(a).values), ["score__L__E1#0"]);
    const b = load({ body: table("", "9"), local: { [KEY]: stored(a) } }); // başqası E2-ni 9 edib
    await settle();
    assert.deepEqual([$(b, "[name=score__L__E1]").value, $(b, "[name=score__L__E2]").value], ["8", "9"]);
    const c = load({ body: table("5", "7"), local: { [KEY]: stored(a) } }); // E1 özü dəyişib
    await settle();
    assert.equal($(c, "[name=score__L__E1]").value, "5");
    assert.ok($(c, "[data-ems-draft-bar]"), "the teacher is told");
});

/* Dərs passiv edilib / xana kilidlənib / tələbə çıxıb: xana səhifədən yox olur (birgə jurnal, sahib 2026-12-26). */
const joint = (cells) => '<form method="post" data-ems-draft="appeal-create-7" data-ems-draft-cells>' + cells + "</form>";
const editor = (id, att = "", score = "") =>
    `<div data-ems-draft-label="Student ${id} — 25.12.2026"><select name="att__${id}">` +
    [["", "—"], ["present", "i/e"], ["absent", "q/b"]]
        .map(([v, t]) => `<option value="${v}"${v === att ? " selected" : ""}>${t}</option>`)
        .join("") +
    `</select><input name="score__${id}" value="${score}"></div>`;

async function typedJoint() {
    const page = load({ body: joint(editor("L__E1") + editor("L__E2")) });
    await settle();
    type(page, "[name=att__L__E1]", "present");
    type(page, "[name=score__L__E1]", "7");
    await settle(700);
    return stored(page);
}

test("a typed cell that is no longer editable stays in the draft and is shown until it is dismissed", async () => {
    const draft = await typedJoint();
    const a = load({ body: joint(editor("L__E2")), local: { [KEY]: draft } });
    await settle();
    assert.match($(a, "[data-ems-draft-lost]").textContent, /lost.*Student L__E1 — 25\.12\.2026: i\/e · 7/);
    assert.equal($(a, "[data-ems-draft-bar]"), null, "nothing was restored");
    type(a, "[name=score__L__E2]", "5"); // başqa xana yazılır və ləğv olunur — itən yazı qalır
    await settle(700);
    assert.equal(stored(a).values["score__L__E1#0"], "7");
    type(a, "[name=score__L__E2]", "");
    await settle(700);
    assert.deepEqual(stored(a).lost, ["L__E1"]);
    const b = load({ body: joint(editor("L__E2")), local: { [KEY]: stored(a) } }); // səhifə yenə yenilənir
    await settle();
    $(b, "[data-ems-draft-lost-close]").click();
    assert.equal($(b, "[data-ems-draft-lost]"), null);
    assert.equal(stored(b), null);
});

test("the server's «saved» for the other cells does not delete the lost cell", async () => {
    const a = load({ body: joint(editor("L__E2")), local: { [KEY]: await typedJoint() } });
    await settle();
    type(a, "[name=score__L__E2]", "5");
    $(a, "form").dispatchEvent(new a.Event("submit", { bubbles: true, cancelable: true }));
    const sent = $(a, "[name=ems_draft_id]").value;
    const b = load({ body: joint(editor("L__E2", "present", "5")), local: { [KEY]: stored(a) }, saved: sent });
    await settle();
    assert.deepEqual(Object.keys(stored(b).values).sort(), ["att__L__E1#0", "score__L__E1#0"]);
    assert.ok($(b, "[data-ems-draft-lost]"));
});

test("a lost cell that becomes editable again is restored; one already in the journal is not called lost", async () => {
    const draft = await typedJoint();
    const gone = load({ body: joint(editor("L__E2")), local: { [KEY]: draft } });
    await settle();
    const back = load({ body: joint(editor("L__E1") + editor("L__E2")), local: { [KEY]: stored(gone) } });
    await settle();
    assert.equal($(back, "[name=score__L__E1]").value, "7");
    assert.equal($(back, "[data-ems-draft-lost]"), null);
    const cell = (score) => `<span data-ems-draft-now="L__E1" data-att="present" data-score="${score}">x</span>`;
    const same = load({ body: joint(cell("7")), local: { [KEY]: draft } });
    await settle();
    assert.equal($(same, "[data-ems-draft-lost]"), null);
    assert.equal(stored(same), null);
    const other = load({ body: joint(cell("4")), local: { [KEY]: draft } });
    await settle();
    assert.ok($(other, "[data-ems-draft-lost]"));
});
