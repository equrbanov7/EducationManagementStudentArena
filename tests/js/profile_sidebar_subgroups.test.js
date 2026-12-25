/* Sahib 2026-12-25: «Sistem tənzimləmələri» qrupunun içində açılan kateqoriyalar (iç-içə `<details>`).
   ui.js: AJAX keçidi aktiv bəndin kateqoriyasını açır, yığcam rejim hamısını açıb geri qaytarır;
   sidebar_filter.js: axtarış bağlı kateqoriyanın içindəki bəndi tapır, təmizlənəndə vəziyyət bərpa olunur. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const JS = "apps/accounts/static/accounts/js/profile/";

const link = (section, sub, label) =>
    `<li class="sidebar-menu-item"><a href="#" data-section="${section}"${sub ? ` data-section-sub="${sub}"` : ""} ` +
    `class="sidebar-menu-link js-profile-section-link"><span class="sidebar-menu-text">${label}</span></a></li>`;
const summary = (label, meta) =>
    `<summary class="sidebar-menu-group-toggle"><span class="sidebar-menu-group-text">${label}</span>` +
    `${meta ? '<span class="sidebar-menu-group-meta"></span>' : ""}</summary>`;
const subgroup = (code, label, items) =>
    `<li class="sidebar-subgroup-item" data-sidebar-subgroup="${code}"><details class="sidebar-subgroup">` +
    `${summary(label, false)}<ul class="sidebar-subgroup-items">${items}</ul></details></li>`;
const group = (key, label, items) =>
    `<li class="sidebar-menu-group" data-sidebar-group="${key}"><details class="sidebar-group">` +
    `${summary(label, true)}<ul class="sidebar-menu-group-items">${items}</ul></details></li>`;

function load() {
    const html =
        `<!doctype html><html><body><div class="profile-page"><aside class="profile-sidebar" id="profileSidebar">` +
        `<input type="search" data-sidebar-filter><nav class="sidebar-nav"><ul class="sidebar-menu">` +
        group("people", "Heyət", link("people", null, "Müəllimlər")) +
        group(
            "system-settings",
            "Sistem tənzimləmələri",
            link("system-settings", "overview", "Ümumi baxış") +
                subgroup("access", "Giriş və təhlükəsizlik", link("system-settings", "login", "Parol cəhdləri") + link("system-settings", "otp", "E-poçt kodu") + link("remote-journal-access", null, "Kənardan jurnal")) +
                subgroup("exams", "İmtahanlar", link("system-settings", "retake", "25% təkrar"))
        ) +
        `</ul><p data-sidebar-filter-status data-empty-text="yoxdur"></p></nav></aside>` +
        `<h1 id="profileSectionTitle"></h1><div id="profileSectionsContainer"></div></div></body></html>`;
    const win = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/accounts/profile/" }).window;
    win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
    win.requestAnimationFrame = () => 0;
    win.EMSReady = (fn) => fn();
    win.eval(read("static/js/search_fold.js"));
    win.eval(read(JS + "namespace.js"));
    win.eval(read(JS + "ui.js"));
    const ctx = win.EMSProfile.createContext();
    win.EMSProfile._installers.forEach((installer) => installer(ctx));
    ctx.initSidebarAccordionMenu();
    win.eval(read(JS + "sidebar_filter.js"));
    return { win, ctx };
}

function go({ win, ctx }, section, sub) {
    win.document.getElementById("profileSectionsContainer").innerHTML =
        `<section data-profile-section-panel="${section}"${sub ? ` data-profile-section-sub="${sub}"` : ""}></section>`;
    ctx.updateSidebarActiveState(section);
}

const sub = (win, code) => win.document.querySelector(`[data-sidebar-subgroup="${code}"] > details`);
const outer = (win, key) => win.document.querySelector(`[data-sidebar-group="${key}"] > details`);

function search(win, text) {
    const input = win.document.querySelector("[data-sidebar-filter]");
    input.value = text;
    input.dispatchEvent(new win.Event("input", { bubbles: true }));
}

function visible(win) {
    return Array.from(win.document.querySelectorAll(".sidebar-menu-item:not([hidden]) .sidebar-menu-text")).map((n) => n.textContent);
}

test("AJAX keçidi aktiv bəndin qrupunu və kateqoriyasını açır, qonşuya toxunmur", () => {
    const env = load();
    go(env, "system-settings", "otp");
    assert.equal(outer(env.win, "system-settings").open, true);
    assert.equal(sub(env.win, "access").open, true);
    assert.equal(sub(env.win, "access").classList.contains("has-active"), true);
    assert.equal(sub(env.win, "exams").open, false);

    go(env, "system-settings", "retake");
    assert.equal(sub(env.win, "exams").open, true);
    assert.equal(sub(env.win, "access").classList.contains("has-active"), false);

    go(env, "remote-journal-access", null);
    assert.equal(sub(env.win, "access").classList.contains("has-active"), true);
});

test("«Ümumi baxış» heç bir kateqoriyanı açmır; sayğac bütün bəndləri sayır", () => {
    const env = load();
    assert.equal(outer(env.win, "system-settings").querySelector(".sidebar-menu-group-meta").textContent, "5");
    go(env, "system-settings", "overview");
    assert.equal(outer(env.win, "system-settings").open, true);
    assert.equal(sub(env.win, "access").open || sub(env.win, "exams").open, false);
});

test("yığcam rejim kateqoriyaları açır, qayıdanda bərpa edir, aktivi açıq saxlayır", () => {
    const env = load();
    go(env, "system-settings", "otp");
    env.ctx.setSidebarCollapsed(true);
    assert.equal(sub(env.win, "access").open && sub(env.win, "exams").open, true);
    env.ctx.setSidebarCollapsed(false);
    assert.equal(sub(env.win, "access").open, true);
    assert.equal(sub(env.win, "exams").open, false);

    env.ctx.setSidebarCollapsed(true);
    go(env, "system-settings", "retake");
    env.ctx.setSidebarCollapsed(false);
    assert.equal(sub(env.win, "exams").open, true);
});

test("axtarış bağlı kateqoriyanın bəndini tapır və təmizlənəndə vəziyyəti qaytarır", () => {
    const { win } = load();
    search(win, "epoct");
    assert.deepEqual(visible(win), ["E-poçt kodu"]);
    assert.equal(outer(win, "system-settings").open && sub(win, "access").open, true);
    assert.equal(sub(win, "exams").parentElement.hidden, true);
    assert.equal(outer(win, "people").parentElement.hidden, true);

    search(win, "");
    assert.equal(sub(win, "access").open, false);
    assert.equal(outer(win, "system-settings").open, false);
    assert.equal(sub(win, "exams").parentElement.hidden, false);
    assert.equal(visible(win).length, 6);
});

test("kateqoriyanın adı ilə axtarış onun bütün bəndlərini göstərir", () => {
    const { win } = load();
    search(win, "tehlukesizlik");
    assert.deepEqual(visible(win), ["Parol cəhdləri", "E-poçt kodu", "Kənardan jurnal"]);
    search(win, "zzz");
    assert.equal(win.document.querySelector("[data-sidebar-filter-status]").textContent, "yoxdur");
});

test("axtarış zamanı bölmə dəyişsə, təmizlənəndə yeni aktiv bəndin kateqoriyası açıq qalır", () => {
    const env = load();
    search(env.win, "tekrar");
    go(env, "system-settings", "retake");
    search(env.win, "");
    assert.equal(outer(env.win, "system-settings").open && sub(env.win, "exams").open, true);
});
