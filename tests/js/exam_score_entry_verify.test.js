/* ═══════════════════════════════════════════════════════════════════════════
   «İmtahan balının daxil edilməsi» — yadda saxlamadan sonra YOXLAMA (sahib 2026-12-12: «100 % əmin olaq ki,
   ballar bazaya yazılıb; yazılmayan varsa — bu tələbələrin balı yadda saxlanmadı, yenidən daxil edin»).

   * Göndəriş: dəyişmiş, boş olmayan xanalar sessionStorage-a düşür (toxunulmamış / boş / bağlı xana düşmür);
     başqa modul göndərişi dayandırıbsa heç nə yazılmır.
   * Növbəti açılış: serverin render etdiyi `data-initial` göndərilənlə eynidirsə — qeyd silinir, zolaq yoxdur;
     fərqlidirsə — zolaq ad-ad, sətir qırmızı, dəyər xanaya qaytarılır, qeyd qalır.
   * Serverin öz mesajı ilə rədd etdiyi sətir (`data-refused`) sayılmır; serverin tapdığı sətir də seçilir.
   * «Geri» (bfcache) — göndəriş alınmayıb: zolaq dərhal. «Bağla» — zolaq gizlənir, qeyd silinir.
   Fayllar OLDUĞU KİMİ icra olunur (ems_ajax_init + exam_score_entry + exam_score_entry_verify).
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
const ENTRY = read("apps/accounts/static/accounts/js/exam_score_entry.js");
const VERIFY = read("apps/accounts/static/accounts/js/exam_score_entry_verify.js");

const KEY = "ese-verify:u1:o1:final";

/* `_roster.html` ilə eyni atributlar: tək bal xanası (S-xanası yoxdur) + apellyasiya seçimi. */
function row(enrollment, name, score, { appeal = "", disabled = false } = {}) {
    const options = ['<option value="">—</option>']
        .concat(["30", "35", "40", "45"].map((v) => `<option value="${v}"${v === appeal ? " selected" : ""}>${v}</option>`))
        .join("");
    return (
        `<tr class="ese-row" data-ese-row data-locked="0" data-enrollment="${enrollment}" data-final="0"` +
        ` data-student="${name}" data-has-score="${score ? 1 : 0}" data-is-changed="0" data-barred="0" data-bonus="0">` +
        `<th scope="row"><span class="ese-student">${name}</span></th>` +
        `<td><div data-ese-qwrap><select name="appeal__${enrollment}" data-ese-appeal data-initial="${appeal}"` +
        ` data-student="${name}" data-appeal-max="50">${options}</select>` +
        `<button type="button" data-ese-qtoggle><span class="bootstrap-single-select__label-text">${appeal || "—"}</span></button></div></td>` +
        `<td data-ese-final-cell><input type="number" name="score__${enrollment}" max="50" value="${score}"` +
        ` data-ese-score data-initial="${score}"${disabled ? " disabled" : ""}><output data-ese-effective></output></td>` +
        "<td><span data-ese-status></span></td></tr>"
    );
}

async function makeWindow({ rows, stored, refused = "", serverList = "", beforeVerify } = {}) {
    const html =
        '<!doctype html><html><body><section data-profile-section-panel="exam-score-entry">' +
        '<div class="ese" data-ese-root data-user="u1" data-offering="o1" data-assessment="final">' +
        `<div class="ems-msg ese-verify" role="alert" data-ese-verify data-refused="${refused}"${serverList ? "" : " hidden"}>` +
        `<p>title</p><ul data-ese-verify-list>${serverList}</ul>` +
        '<button type="button" data-ese-verify-close>close</button></div>' +
        '<form data-ese-form method="post" action="/accounts/imtahan-bali/">' +
        "<table><tbody>" + rows.join("") + "</tbody></table>" +
        '<p data-ese-summary></p><button type="submit" data-ese-confirm>ok</button>' +
        "</form></div></section></body></html>";
    const virtualConsole = new VirtualConsole(); // jsdom «form submission not implemented» səsini susdur
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/accounts/profile/", virtualConsole });
    const { window } = dom;
    if (stored) window.sessionStorage.setItem(KEY, JSON.stringify(stored));
    window.eval(INIT);
    if (beforeVerify) beforeVerify(window);
    window.eval(ENTRY);
    window.eval(VERIFY);
    await new Promise((resolve) => setTimeout(resolve, 0)); // EMSReady → DOMContentLoaded
    return window;
}

const $ = (window, selector) => window.document.querySelector(selector);
const stored = (window) => JSON.parse(window.sessionStorage.getItem(KEY) || "null");

function submit(window) {
    const form = $(window, "[data-ese-form]");
    const event = new window.Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(event);
    return event;
}

function type(window, name, value) {
    const el = $(window, `[name="${name}"]`);
    el.value = value;
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
}

test("submitting stores only the changed, non-blank, enabled cells", async () => {
    const window = await makeWindow({
        rows: [row("e1", "Aysel", "30"), row("e2", "Bəxtiyar", "20"), row("e3", "Cavid", ""), row("e4", "Dilarə", "10", { disabled: true })],
    });
    type(window, "score__e1", "35"); // dəyişib
    type(window, "score__e3", ""); // boş = toxunma
    type(window, "appeal__e2", "40"); // apellyasiya xanası dəyişib
    submit(window);
    const snap = stored(window);
    assert.ok(snap && snap.at > 0);
    assert.deepEqual(
        snap.items.map((item) => [item.name, item.enrollment, item.student, item.value]),
        [
            ["score__e1", "e1", "Aysel", "35"],
            ["appeal__e2", "e2", "Bəxtiyar", "40"],
        ],
    );
    window.close();
});

test("a submit prevented by another module stores nothing", async () => {
    const window = await makeWindow({
        rows: [row("e1", "Aysel", "30")],
        beforeVerify: (w) => w.document.addEventListener("submit", (event) => event.preventDefault()),
    });
    type(window, "score__e1", "35");
    submit(window);
    assert.equal(window.sessionStorage.getItem(KEY), null);
    window.close();
});

test("after the reload every submitted score is in the database: no banner, the record is cleared", async () => {
    const window = await makeWindow({
        rows: [row("e1", "Aysel", "35"), row("e2", "Bəxtiyar", "20", { appeal: "40" })],
        stored: {
            at: Date.now(),
            items: [
                { name: "score__e1", enrollment: "e1", student: "Aysel", value: "35" },
                { name: "appeal__e2", enrollment: "e2", student: "Bəxtiyar", value: "40" },
            ],
        },
    });
    assert.equal($(window, "[data-ese-verify]").hidden, true);
    assert.equal($(window, "[data-ese-verify-list]").children.length, 0);
    assert.equal(window.sessionStorage.getItem(KEY), null);
    window.close();
});

test("a score missing from the database is listed by name, the row is highlighted and the value is put back", async () => {
    const window = await makeWindow({
        rows: [row("e1", "Aysel", "35"), row("e2", "Bəxtiyar", "20")],
        stored: {
            at: Date.now(),
            items: [
                { name: "score__e1", enrollment: "e1", student: "Aysel", value: "35" },
                { name: "score__e2", enrollment: "e2", student: "Bəxtiyar", value: "28" }, // bazada hələ 20
            ],
        },
    });
    const banner = $(window, "[data-ese-verify]");
    assert.equal(banner.hidden, false);
    assert.equal(banner.getAttribute("role"), "alert");
    const items = Array.from(window.document.querySelectorAll("[data-ese-verify-list] li"));
    assert.deepEqual(items.map((li) => li.getAttribute("data-enrollment")), ["e2"]);
    assert.match(items[0].textContent, /Bəxtiyar/);
    assert.match(items[0].textContent, /28/);
    assert.ok($(window, '[data-ese-row][data-enrollment="e2"]').classList.contains("is-unsaved"));
    assert.ok(!$(window, '[data-ese-row][data-enrollment="e1"]').classList.contains("is-unsaved"));
    assert.equal($(window, '[name="score__e2"]').value, "28", "the entered score is restored into the cell");
    assert.deepEqual(stored(window).items.map((item) => item.name), ["score__e2"], "the warning survives a reload");
    window.close();
});

test("a row refused by the server with its own message is not listed again", async () => {
    const window = await makeWindow({
        rows: [row("e1", "Aysel", "30"), row("e2", "Bəxtiyar", "20")],
        refused: "e1",
        stored: {
            at: Date.now(),
            items: [{ name: "score__e1", enrollment: "e1", student: "Aysel", value: "35" }],
        },
    });
    assert.equal($(window, "[data-ese-verify]").hidden, true);
    assert.equal(window.sessionStorage.getItem(KEY), null);
    window.close();
});

test("rows found by the server check are highlighted and merged without duplicates", async () => {
    const window = await makeWindow({
        rows: [row("e1", "Aysel", "30"), row("e2", "Bəxtiyar", "20")],
        serverList: '<li data-enrollment="e1"><b>Aysel</b><span>35</span></li>',
        stored: {
            at: Date.now(),
            items: [
                { name: "score__e1", enrollment: "e1", student: "Aysel", value: "35" },
                { name: "appeal__e2", enrollment: "e2", student: "Bəxtiyar", value: "45" },
            ],
        },
    });
    const ids = Array.from(window.document.querySelectorAll("[data-ese-verify-list] li")).map((li) => li.getAttribute("data-enrollment"));
    assert.deepEqual(ids, ["e1", "e2"]);
    assert.ok($(window, '[data-ese-row][data-enrollment="e1"]').classList.contains("is-unsaved"));
    assert.ok($(window, '[data-ese-row][data-enrollment="e2"]').classList.contains("is-unsaved"));
    assert.equal($(window, '[name="appeal__e2"]').value, "45");
    window.close();
});

test("coming back with «Back» after a failed POST shows the warning at once", async () => {
    const window = await makeWindow({ rows: [row("e1", "Aysel", "30")] });
    type(window, "score__e1", "35");
    submit(window);
    assert.equal($(window, "[data-ese-verify]").hidden, true);
    const event = new window.Event("pageshow");
    event.persisted = true;
    window.dispatchEvent(event);
    assert.equal($(window, "[data-ese-verify]").hidden, false);
    assert.match($(window, "[data-ese-verify-list]").textContent, /Aysel/);
    window.close();
});

test("«close» hides the banner and forgets the record", async () => {
    const window = await makeWindow({
        rows: [row("e1", "Aysel", "30")],
        stored: { at: Date.now(), items: [{ name: "score__e1", enrollment: "e1", student: "Aysel", value: "35" }] },
    });
    assert.equal($(window, "[data-ese-verify]").hidden, false);
    $(window, "[data-ese-verify-close]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.equal($(window, "[data-ese-verify]").hidden, true);
    assert.equal(window.sessionStorage.getItem(KEY), null);
    window.close();
});

test("an expired record (older than 12 h) is ignored", async () => {
    const window = await makeWindow({
        rows: [row("e1", "Aysel", "30")],
        stored: { at: Date.now() - 13 * 60 * 60 * 1000, items: [{ name: "score__e1", enrollment: "e1", student: "Aysel", value: "35" }] },
    });
    assert.equal($(window, "[data-ese-verify]").hidden, true);
    assert.equal(window.sessionStorage.getItem(KEY), null);
    window.close();
});
