/* ═══════════════════════════════════════════════════════════════════════════
   Vahid səhifələmə (sahib 2026-11-29): static/js/ems_pager.js — JS-lə qurulan pager
   server partial-ı (templates/partials/_pagination.html) ilə EYNİ sıranı və markup-ı verir.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const SCRIPT = fs.readFileSync(path.join(ROOT, "static/js/ems_pager.js"), "utf8");

function load() {
    const dom = new JSDOM('<div id="p"></div>', { runScripts: "outside-only" });
    dom.window.eval(SCRIPT);
    return dom.window;
}

const seq = (win, page, pages) => JSON.parse(JSON.stringify(win.EMSPager.items(page, pages).map((i) => (i.gap ? "…" : i.number))));

test("items mirror Django get_elided_page_range(on_each_side=1, on_ends=1)", () => {
    const win = load();
    assert.deepEqual(seq(win, 5, 27), [1, "…", 4, 5, 6, "…", 27]);
    assert.deepEqual(seq(win, 1, 27), [1, 2, "…", 27]);
    assert.deepEqual(seq(win, 27, 27), [1, "…", 26, 27]);
    assert.deepEqual(seq(win, 4, 7), [1, 2, 3, 4, 5, 6, 7]);
    assert.deepEqual(seq(win, 2, 4), [1, 2, 3, 4]);
});

test("render builds the shared markup and reports clicks", () => {
    const win = load();
    const box = win.document.getElementById("p");
    const clicked = [];
    win.EMSPager.render(box, { page: 3, pages: 9, total: 90, first: 21, last: 30, onPage: (n) => clicked.push(n) });
    assert.ok(box.querySelector("nav.ems-pager[data-ems-pager]"));
    assert.equal(box.querySelector('[aria-current="page"]').textContent, "3");
    assert.match(box.querySelector(".ems-pager__summary").textContent, /90 nəticədən 21–30/);
    box.querySelector('[data-ems-page="4"]').click();
    box.querySelector(".ems-pager__btn[data-ems-page]").click();
    assert.deepEqual(clicked, [4, 2]);
    // Təkrar render dinləyicini ikiləşdirmir, son onPage işləyir.
    win.EMSPager.render(box, { page: 1, pages: 9, onPage: (n) => clicked.push(n * 10) });
    assert.ok(box.querySelector(".ems-pager__btn:disabled"));
    box.querySelector('[data-ems-page="2"]').click();
    assert.deepEqual(clicked, [4, 2, 20]);
    win.EMSPager.render(box, { page: 1, pages: 1 });
    assert.equal(box.hidden, true);
    assert.equal(box.children.length, 0);
});
