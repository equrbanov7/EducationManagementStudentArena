/* Brauzer yoxlamasının (2026-12-26) tapıntıları: yazılmayan seçim «yazıldı» kimi görünməsin, səbəb adla deyilsin,
   internet qayıdandan sonra nəticə itməsin, telefonda cədvəl yana sürüşsün. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");
const { JS, ROOT, cell, fail, grid, ok, open } = require("./journal_harness.js");

const WHY =
    '<button type="button" data-jd-save-why-toggle aria-expanded="false" hidden>why</button>' +
    '<span data-jd-save-why data-current="Jurnal" data-rejected="Yazılmayıb" data-one-tpl="{student}: {current} qalır, {rejected} yazılmadı" ' +
    'data-ie-tpl="{student}: i/e yazılmadı, artıq {current} var" data-ie-many="{n} i/e yazılmadı" hidden></span>';
const page = (cells) => grid(cells).replace("<tr>", '<tr><td><span class="jd2-stu-name" data-jd-hint-name>Əliyev  Əli</span></td>').replace("</form>", WHY + "</form>");
const FORM = "form[data-jd-autosave]";

// Müəllimin öz əli: toxunuş, dərhal sonra seçim.
function pick(p, i, value) {
    p.fire("pointerdown", p.selects[i]);
    p.choose(i, value);
}

async function answer(p, body) {
    p.tick(900);
    p.calls[p.calls.length - 1].resolve(body);
    await p.settle();
    p.tick(10);
}

const text = (p, sel) => p.w.document.querySelector(sel).textContent;
const outdated = (value) =>
    ok({ written: 0, conflict: 1, conflict_cells: ["L1__E1"], conflict_values: { L1__E1: value }, unwritten_cells: [], outdated_cells: ["L1__E1"] });

test("əl ilə seçilən i/e başqasının balına görə yazılmayanda müəllimə deyilir, xana yaşıl olmur", async () => {
    const p = open({ body: page(cell("E1")) });
    pick(p, 0, "ie");
    await answer(p, outdated("present|9"));
    assert.equal(p.selects[0].value, "9");
    assert.ok(!/written|conflict/.test(p.td(0).className), p.td(0).className);
    assert.equal(text(p, "[data-jd-autosave-status]"), "Əliyev Əli: i/e yazılmadı, artıq 9 var");
    assert.ok(p.toasts.includes("Əliyev Əli: i/e yazılmadı, artıq 9 var"));
});

test("əl ilə seçilməyən köhnə i/e nüsxəsi susur və yaşıl da olmur", async () => {
    const p = open({ body: page(cell("E1")) });
    p.choose(0, "ie");
    await answer(p, outdated("present|9"));
    assert.equal(p.selects[0].value, "9");
    assert.ok(!/written|conflict/.test(p.td(0).className), p.td(0).className);
    assert.ok(!/yazılmadı/.test(text(p, "[data-jd-autosave-status]") + p.toasts.join()));
});

test("bir neçə i/e yazılmayanda say deyilir", async () => {
    const p = open({ body: page(cell("E1") + cell("E2")) });
    pick(p, 0, "ie");
    pick(p, 1, "ie");
    const keys = ["L1__E1", "L1__E2"];
    await answer(p, ok({ written: 0, conflict: 2, conflict_cells: keys, conflict_values: { L1__E1: "present|9", L1__E2: "present|7" }, outdated_cells: keys }));
    assert.equal(text(p, "[data-jd-autosave-status]"), "2 i/e yazılmadı");
});

test("«—» rədd olunub geri qayıdan xana yaşıl olmur, həqiqətən yazılan xana olur", async () => {
    const p = open({ body: page(cell("E1", "present|8") + cell("E2")) });
    p.choose(0, "");
    p.choose(1, "7");
    await answer(p, ok({ locked_cells: [{ key: "L1__E1", code: "clear", value: "present|8", message: "olmaz" }] }));
    assert.equal(p.selects[0].value, "8");
    assert.ok(!p.td(0).classList.contains("jd-cell--written"));
    assert.ok(p.td(1).classList.contains("jd-cell--written"));
});

test("«—» 409 ilə rədd olunanda da yaşıl olmur", async () => {
    const p = open({ body: page(cell("E1", "present|8")) });
    p.choose(0, "");
    p.tick(900);
    p.calls[0].reject(fail(409, { ok: false, safe: true, code: "mark_locked", message: "olmaz", locked_cells: [{ key: "L1__E1", code: "clear", value: "present|8", message: "olmaz" }] }));
    await p.settle();
    p.tick(10);
    assert.equal(p.selects[0].value, "8");
    assert.ok(!p.td(0).classList.contains("jd-cell--written"));
});

test("toqquşmada tələbənin adı və hər iki qeyd deyilir; telefon düyməsi izahı açır", async () => {
    const p = open({ body: page(cell("E1")) });
    pick(p, 0, "8");
    await answer(p, ok({ written: 0, conflict: 1, conflict_cells: ["L1__E1"], conflict_values: { L1__E1: "present|7" }, unwritten_cells: ["L1__E1"], unwritten_notes: { L1__E1: "Səbəb." } }));
    assert.equal(text(p, "[data-jd-autosave-status]"), "Əliyev Əli: 7 qalır, 8 yazılmadı");
    const button = p.w.document.querySelector(FORM + " [data-jd-save-why-toggle]");
    const why = p.w.document.querySelector("[data-jd-save-why]");
    assert.equal(button.hidden, false);
    button.click();
    assert.ok(why.classList.contains("is-open"));
    assert.equal(button.getAttribute("aria-expanded"), "true");
    button.click();
    assert.equal(button.getAttribute("aria-expanded"), "false");
});

test("toast skripti jurnaldan sonra yüklənəndə də internet nəticəsi deyilir", () => {
    const box = '<div data-jd-offline hidden data-ping-url="/p.css" data-msg-done="done" data-msg-partial="partial"></div>';
    const p = open({ body: page(cell("E1")), extra: box });
    const shown = [];
    const toast = { show: (m) => shown.push(m) };
    delete p.w.EMSToast;
    Object.defineProperty(p.w.document, "readyState", { configurable: true, value: "loading" });
    p.w.fetch = () => Promise.resolve({});
    p.w.sessionStorage.setItem("jdNetBack:o1", String(p.w.Date.now()));
    p.w.eval(JS("journal_offline_lock.js"));
    assert.ok(p.w.sessionStorage.getItem("jdNetBack:o1"), "nəticə göstərilməmiş işarə silinməsin");
    p.w.EMSToast = toast;
    p.fire("load");
    assert.deepEqual(shown, ["done"]);
    assert.equal(p.w.sessionStorage.getItem("jdNetBack:o1"), null);
    p.fire("load");
    assert.equal(shown.length, 1);
});

function menuAt(left, width) {
    const dom = new JSDOM(
        '<!doctype html><style>.dropdown-menu{min-width:108px}</style><div data-live-search-inputmode="numeric"><div class="bootstrap-single-select"><select data-bootstrap-select>' +
        [0, 1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}">${n}</option>`).join("") + "</select></div></div>",
        { runScripts: "outside-only", url: "http://localhost/" },
    );
    const w = dom.window;
    w.innerWidth = 375;
    w.eval(fs.readFileSync(path.join(ROOT, "static/js/bootstrap_select.js"), "utf8"));
    w.EMSBootstrapSelect.init(w.document);
    const toggle = w.document.querySelector(".bootstrap-single-select__toggle");
    toggle.getBoundingClientRect = () => ({ left, width, right: left + width, top: 100, bottom: 130, height: 30 });
    toggle.dispatchEvent(new w.Event("show.bs.dropdown", { bubbles: true }));
    return w.document.querySelector(".bootstrap-single-select__menu");
}

test("telefonda bal menyusu ekrandan kənara çıxmır və axtarışda rəqəm klaviaturası açılır", () => {
    const menu = menuAt(310, 60);
    assert.ok(parseFloat(menu.style.left) + parseFloat(menu.style.width) <= 375 - 8, menu.style.cssText);
    assert.equal(menu.querySelector("input[type=search]").getAttribute("inputmode"), "numeric");
    assert.equal(menuAt(40, 60).style.left, "40px");
});

test("CSS qoruması: dar ekranda sütun cədvəlin eninə açılmır, zolaq üçün `clip` qalır", () => {
    const css = (name) => fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/css", name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const layout = css("journal_layout.css");
    const autosave = css("journal_autosave.css");
    assert.match(layout, /@media \(max-width: 1100px\) \{\s*\.jd2-split,\s*\.jd2-split--cw \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    assert.match(autosave, /\.jd2-gridcol:has\(\[data-jd-save-summary\]\) \{ overflow: clip; \}/);
    assert.match(autosave, /\.jd2-gridcol \{ min-width: 0; \}/);
    assert.doesNotMatch(autosave, /is-saving, \.is-saved\) \{ display: none/);
});
