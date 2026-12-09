/* ═══════════════════════════════════════════════════════════════════════════
   Yapışqan üfüqi zolaq (sahib 2026-12-09): static/js/core/sticky_hscroll.js
   `data-ems-hscroll` qutusu ekrandadır, öz zolağı ekranın altındadırsa — üzən zolaq
   görünür, scrollLeft iki tərəfli sinxrondur; daşma yoxdursa / öz zolağı görünürsə /
   toxunma ekranıdırsa — gizlidir; AJAX swap-dan sonra təkrar init idempotentdir.
   jsdom-da layout yoxdur — ölçülər, IntersectionObserver və matchMedia saxtalaşdırılır.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const INIT = fs.readFileSync(path.join(ROOT, "static/js/ems_ajax_init.js"), "utf8");
const SCRIPT = fs.readFileSync(path.join(ROOT, "static/js/core/sticky_hscroll.js"), "utf8");

const TABLE = '<div class="wrap" data-ems-hscroll=".savebar"><table><tr><td>x</td></tr></table></div>';

function rect(top, bottom, left, width) {
    return { top, bottom, left, right: left + width, width, height: bottom - top, x: left, y: top };
}

function load(body, opts) {
    const o = Object.assign({ fine: true }, opts);
    const dom = new JSDOM("<!doctype html><html><body>" + body + "</body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/jurnal/",
    });
    const win = dom.window;
    const ios = [];
    win.matchMedia = (q) => ({ matches: q.includes("pointer: fine") ? o.fine : false, media: q });
    win.IntersectionObserver = class {
        constructor(cb) { this.cb = cb; this.targets = []; ios.push(this); }
        observe(el) { this.targets.push(el); }
        disconnect() { this.targets = []; this.dead = true; }
        fire(isIntersecting) { this.cb(this.targets.map((target) => ({ target, isIntersecting }))); }
    };
    win.ResizeObserver = class { observe() {} disconnect() {} };
    // jsdom-da scroll mövqeyi yoxdur — saxlanılan dəyər + `scroll` hadisəsi (brauzer kimi).
    const pos = new WeakMap();
    Object.defineProperty(win.HTMLElement.prototype, "scrollLeft", {
        configurable: true,
        get() { return pos.get(this) || 0; },
        set(v) {
            const max = Math.max(0, (this.scrollWidth || 0) - (this.clientWidth || 0));
            const next = Math.max(0, Math.min(max, v));
            if (next === (pos.get(this) || 0)) return;
            pos.set(this, next);
            this.dispatchEvent(new win.Event("scroll"));
        },
    });
    win.HTMLElement.prototype.scrollBy = function (arg) { this.scrollLeft = this.scrollLeft + arg.left; };
    win.eval(INIT);
    return { win, ios };
}

async function ready(win) {
    if (win.document.readyState === "loading") {
        await new Promise((r) => win.document.addEventListener("DOMContentLoaded", r));
    }
}

function geometry(win, el, g) {
    Object.defineProperty(el, "scrollWidth", { configurable: true, get: () => g.scrollWidth });
    Object.defineProperty(el, "clientWidth", { configurable: true, get: () => g.clientWidth });
    el.getBoundingClientRect = () => g.rect;
}

async function start(body, opts) {
    const env = load(body || TABLE, opts);
    const { win } = env;
    await ready(win);
    const box = win.document.querySelector("[data-ems-hscroll]");
    const g = { scrollWidth: 2400, clientWidth: 800, rect: rect(200, 1400, 100, 800) }; // innerHeight 768
    if (box) geometry(win, box, g);
    win.eval(SCRIPT);
    const api = win.EMSStickyHScroll;
    api.flush();
    const bar = () => win.document.querySelector(".ems-hscroll");
    const track = () => bar().querySelector(".ems-hscroll__track");
    if (bar()) {
        // Zolağın öz sürüşmə ölçüləri (JS spacer enini track.clientWidth + aralıq yazır).
        Object.defineProperty(track(), "clientWidth", { configurable: true, get: () => 750 });
        Object.defineProperty(track(), "scrollWidth", {
            configurable: true,
            get: () => parseInt(track().firstElementChild.style.width, 10) || 0,
        });
    }
    const io = () => env.ios.filter((o) => !o.dead).at(-1);
    return { win, box, g, api, bar, track, io };
}

test("visible when the table overflows, is on screen and its own scrollbar is below the fold", async () => {
    const { bar, api, io, win } = await start();
    assert.equal(win.document.querySelectorAll(".ems-hscroll").length, 1);
    assert.equal(bar().hidden, true, "IO hələ «ekrandadır» deməyib");
    io().fire(true);
    api.flush();
    assert.equal(bar().hidden, false);
    assert.equal(bar().style.left, "100px");
    assert.equal(bar().style.width, "800px");
    assert.equal(bar().style.bottom, "0px");
    assert.equal(bar().getAttribute("aria-hidden"), "true");
    assert.equal(bar().querySelector(".ems-hscroll__btn--prev").disabled, true);
    assert.equal(bar().querySelector(".ems-hscroll__btn--next").disabled, false);
});

test("scrollLeft syncs both directions without feedback loops", async () => {
    const { box, bar, track, api, io } = await start();
    io().fire(true);
    api.flush();
    assert.equal(track().firstElementChild.style.width, 750 + 1600 + "px", "aralıq qutununku ilə eynidir");
    box.scrollLeft = 640;
    assert.equal(track().scrollLeft, 640, "qutu → zolaq");
    track().scrollLeft = 1200;
    assert.equal(box.scrollLeft, 1200, "zolaq → qutu");
    assert.equal(track().scrollLeft, 1200);
    box.scrollLeft = 1600;
    assert.equal(bar().querySelector(".ems-hscroll__btn--next").disabled, true, "sonda ▶ söndürülür");
    bar().querySelector(".ems-hscroll__btn--prev").click();
    assert.equal(box.scrollLeft, 1000, "◀ ¾ en qədər sola");
    assert.equal(track().scrollLeft, 1000);
});

test("hidden when there is no horizontal overflow", async () => {
    const { g, bar, api, io } = await start();
    io().fire(true);
    api.flush();
    assert.equal(bar().hidden, false);
    g.scrollWidth = 800;
    api.flush();
    assert.equal(bar().hidden, true);
});

test("hidden when the native scrollbar is visible or the table is off screen", async () => {
    const { g, bar, api, io } = await start();
    io().fire(true);
    api.flush();
    assert.equal(bar().hidden, false);
    g.rect = rect(-600, 700, 100, 800); // cədvəlin sonu ekranda — öz zolağı görünür
    api.flush();
    assert.equal(bar().hidden, true);
    g.rect = rect(200, 1400, 100, 800);
    api.flush();
    assert.equal(bar().hidden, false);
    io().fire(false); // IntersectionObserver: qutu ekrandan çıxıb
    api.flush();
    assert.equal(bar().hidden, true);
    io().fire(true);
    g.rect = rect(740, 1800, 100, 800); // cədvəlin yalnız başı görünür — zolaq lazım deyil
    api.flush();
    assert.equal(bar().hidden, true);
});

test("sits above a bottom-stuck save bar and stays off on touch screens", async () => {
    const env = await start(TABLE + '<div class="savebar">Yadda saxla</div>');
    env.win.document.querySelector(".savebar").getBoundingClientRect = () => rect(712, 768, 0, 1024);
    env.io().fire(true);
    env.api.flush();
    assert.equal(env.bar().style.bottom, "56px");

    const touch = await start(TABLE, { fine: false });
    touch.io().fire(true);
    touch.api.flush();
    assert.equal(touch.bar().hidden, true);
});

test("re-init after an AJAX swap is idempotent and drops the stale bar", async () => {
    const { win, api, io } = await start('<section id="s">' + TABLE + "</section>");
    api.scan();
    api.scan();
    win.document.dispatchEvent(new win.CustomEvent("profile:section:loaded", { detail: {} }));
    api.flush();
    assert.equal(win.document.querySelectorAll(".ems-hscroll").length, 1);
    const oldIo = io();
    const oldBar = win.document.querySelector(".ems-hscroll");

    win.document.getElementById("s").innerHTML = TABLE; // AJAX swap — yeni qutu
    await new Promise((r) => setTimeout(r, 0)); // MutationObserver
    api.flush();
    const bars = win.document.querySelectorAll(".ems-hscroll");
    assert.equal(bars.length, 1);
    assert.notEqual(bars[0], oldBar);
    assert.equal(oldIo.dead, true, "köhnə qutunun observer-i ayrılıb");
    assert.equal(api.instances().length, 1);

    win.document.getElementById("s").innerHTML = "";
    await new Promise((r) => setTimeout(r, 0));
    api.flush();
    assert.equal(win.document.querySelectorAll(".ems-hscroll").length, 0);
    assert.equal(api.instances().length, 0);
});
