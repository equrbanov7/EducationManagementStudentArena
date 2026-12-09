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
    assert.equal(box.scrollLeft, 960, "◀ enin 80 %-i qədər sola");
    assert.equal(track().scrollLeft, 960);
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

/* ── Kənar oxları (‹ ›): qutunun sol / sağ kənarında, görünən hissənin ortasında ── */

const arrows = (win) => ({
    prev: win.document.querySelector(".ems-hscroll-arrow--prev"),
    next: win.document.querySelector(".ems-hscroll-arrow--next"),
});

test("edge arrows: real buttons, centred in the visible part, hidden at the matching edge", async () => {
    const { win, box, api, io } = await start();
    const a = arrows(win);
    assert.equal(win.document.querySelectorAll(".ems-hscroll-arrow").length, 2);
    assert.equal(a.prev.tagName, "BUTTON");
    assert.equal(a.prev.type, "button");
    assert.equal(a.prev.getAttribute("aria-label"), "Sola sürüşdür");
    assert.equal(a.next.getAttribute("aria-label"), "Sağa sürüşdür");
    assert.equal(a.prev.querySelector("svg").getAttribute("aria-hidden"), "true");
    assert.equal(a.prev.hidden, true, "IO hələ «ekrandadır» deməyib");
    assert.equal(a.next.hidden, true);

    io().fire(true);
    api.flush();
    assert.equal(a.prev.hidden, true, "başlanğıcda sol ox gizli");
    assert.equal(a.next.hidden, false);
    // Qutu 100..900, görünən hissə 200..748 (768 − alt zolaq 20) → orta 474, ox 36px.
    assert.equal(a.prev.style.left, "108px");
    assert.equal(a.next.style.left, "856px");
    assert.equal(a.next.style.top, "456px");

    box.scrollLeft = 700;
    assert.equal(a.prev.hidden, false, "ortada hər iki ox");
    assert.equal(a.next.hidden, false);
    box.scrollLeft = 1600;
    assert.equal(a.prev.hidden, false);
    assert.equal(a.next.hidden, true, "sonda sağ ox gizli");
});

test("edge arrows scroll by ~80% of the visible width and skip the sticky name column", async () => {
    const body =
        '<div class="wrap" id="g" data-ems-hscroll><table>' +
        '<thead><tr><th class="name" style="position: sticky; left: 0">Ad</th><th>1</th><th>2</th></tr></thead>' +
        '<tbody><tr><th class="name" style="position: sticky; left: 0">Əli</th><td>5</td><td>6</td></tr></tbody>' +
        "</table></div>";
    const { win, box, api, io } = await start(body);
    win.document.querySelectorAll(".name").forEach((el) => {
        el.getBoundingClientRect = () => rect(200, 240, 100, 180); // ad sütunu 180px
    });
    io().fire(true);
    api.flush();
    const a = arrows(win);
    assert.equal(a.prev.getAttribute("aria-controls"), "g");
    assert.equal(a.prev.style.left, 100 + 180 + 8 + "px", "sol ox ad sütununun sağında");
    assert.equal(a.next.style.left, "856px");

    a.next.click();
    assert.equal(box.scrollLeft, Math.round((800 - 180) * 0.8), "sağ ox: sürüşən enin 80 %-i");
    assert.equal(a.prev.hidden, false);
    a.prev.click();
    assert.equal(box.scrollLeft, 0);
    assert.equal(a.prev.hidden, true);
});

test("edge arrows: hidden without overflow, shown on touch, stay below a sticky header", async () => {
    const { win, g, api, io } = await start(TABLE, { fine: false });
    io().fire(true);
    api.flush();
    const a = arrows(win);
    assert.equal(win.document.querySelector(".ems-hscroll").hidden, true, "toxunmada alt zolaq yox");
    assert.equal(a.next.hidden, false, "oxlar toxunmada da var");
    assert.equal(a.next.style.top, Math.round((200 + 768 - 36) / 2) + "px", "zolaq yoxdursa ekranın altınadək");

    const header = win.document.createElement("header");
    header.className = "blog-header";
    header.getBoundingClientRect = () => rect(0, 64, 0, 1024);
    win.document.body.prepend(header);
    g.rect = rect(-400, 1400, 100, 800); // cədvəlin başı ekranın yuxarısından keçib
    api.flush();
    assert.equal(a.next.style.top, Math.round((64 + 768 - 36) / 2) + "px", "yapışqan başlığın altı sayılır");

    g.rect = rect(740, 1400, 100, 800); // cədvəldən yalnız 28px görünür — ox sığmır
    api.flush();
    assert.equal(a.next.hidden, true);
    g.rect = rect(200, 1400, 100, 800);
    api.flush();
    assert.equal(a.next.hidden, false);

    g.scrollWidth = 800; // daşma yoxdur
    api.flush();
    assert.equal(a.prev.hidden, true);
    assert.equal(a.next.hidden, true);
});

test("edge arrows are removed together with the container after an AJAX swap", async () => {
    const { win, api, io } = await start('<section id="s">' + TABLE + "</section>");
    io().fire(true);
    api.flush();
    assert.equal(win.document.querySelectorAll(".ems-hscroll-arrow").length, 2);
    win.document.getElementById("s").innerHTML = "";
    await new Promise((r) => setTimeout(r, 0));
    api.flush();
    assert.equal(win.document.querySelectorAll(".ems-hscroll-arrow").length, 0);
});
