/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-14 — aparıcı ekranı: üst sıra səliqəsi + DİNOZAVR / ƏJDAHA personajları (sahib: «Bomba, 2x, 4x —
   yuxarıda, sualın üstündə, ortada»; «PİN az yer tutsun»; «soldakı səs / menyu iç-içə girib»;
   «dinozavr, əjdaha əlavə et, alov falan»). ƏSL göndərilən modullar jsdom-da:
   * creatures.js: reveal-də tək sual → əjdaha (alov), cüt sual → dinozavr (nərə), bomba partlayıbsa yox,
     eyni reveal təkrar gəlsə ikinci səhnə yox; final personajları; `creature_show=false` / «Rəsmi» üslub → yox;
   * creature_art.js: orijinal SVG — id / url() / xarici resurs yoxdur, animasiya hissələri qruplardır;
   * CSS: hər animation-name-in keyframes-i var, reduced-motion bloku, url()/@import yoxdur;
   * naqillər (mənbə): reveal.js / stage.js / presentation.js / settings.js, shell keçidləri, server ayarı,
     dok-un sual / reveal vaxtı üst ortada olması, kiçik PIN çipi.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const STATIC = path.join(ROOT, "apps/live_exam/static/js");
const CSS = path.join(ROOT, "apps/live_exam/static/css/host_lobby");

const urlCache = new Map();
function moduleUrl(file) {
    if (urlCache.has(file)) return urlCache.get(file);
    let src = fs.readFileSync(file, "utf8");
    src = src.replace(/from\s+'(\.{1,2}\/[\w./-]+?\.js)(?:\?v=[\w.-]+)?'/g, (match, rel) => `from '${moduleUrl(path.resolve(path.dirname(file), rel))}'`);
    const url = "data:text/javascript;base64," + Buffer.from(src).toString("base64");
    urlCache.set(file, url);
    return url;
}

let dom = null;
function setupDom() {
    if (dom) return;
    dom = new JSDOM(
        `<!DOCTYPE html><html lang="az"><body class="host-presentation-page has-controls" data-lx-style="playful">
        <main id="gameArea"><div id="presentationStage"><div id="presentationContent"></div></div></main>
        <div id="finalPodium"></div>
        </body></html>`,
        { url: "http://127.0.0.1:8018/live/host/TESTPIN/presentation/?controls=1", pretendToBeVisual: true }
    );
    const { window } = dom;
    window.LIVE_EXAM_HOST_I18N = {};
    window.CONFIG = { pin: "TESTPIN", presentationOnly: true, controlsEnabled: true, urls: {}, sessionSettings: {} };
    for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage", "CONFIG"]) {
        Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true, writable: true });
    }
    globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);
    window.requestAnimationFrame = globalThis.requestAnimationFrame;
    globalThis.location = window.location;
}

async function load(rel) {
    setupDom();
    return import(moduleUrl(path.join(STATIC, rel)));
}

const read = (file) => fs.readFileSync(file, "utf8");

test("creature art: original inline SVG, no ids / url() / external refs, animated parts are groups", async () => {
    const art = await load("host_lobby/creature_art.js");
    for (const svg of [art.DINO_SVG, art.DRAGON_SVG]) {
        assert.match(svg, /^\s*<svg class="cr-art /);
        assert.doesNotMatch(svg, /\sid=|url\(|href=|<image|<script/i, "id / xarici resurs yoxdur (bir neçə nüsxə ola bilər)");
        assert.match(svg, /aria-hidden="true"/);
    }
    for (const part of ["cr-dino__tail", "cr-dino__leg--back", "cr-dino__leg--front", "cr-dino__head", "cr-dino__jaw", "cr-dino__eye", "cr-dino__arm"]) {
        assert.match(art.DINO_SVG, new RegExp(`<g class="[^"]*${part}`), part);
    }
    for (const part of ["cr-dragon__wing--back", "cr-dragon__wing--front", "cr-dragon__tail", "cr-dragon__head", "cr-dragon__jaw", "cr-dragon__eye"]) {
        assert.match(art.DRAGON_SVG, new RegExp(`<g class="[^"]*${part}`), part);
    }
    assert.equal((art.flameMarkup().match(/cr-flame__puff/g) || []).length, art.FLAME_PUFFS);
    assert.match(art.roarMarkup(), /class="cr-roar"/);
    assert.match(art.dustMarkup(), /class="cr-dust"/);
});

test("reveal: odd question → dragon flyby (fire), even → dino peek (roar); bomb / repeat / toggle-off → none", async () => {
    const { state } = await load("host_lobby/state.js");
    const c = await load("host_lobby/creatures.js");
    state.sessionSettings = { presentation_style: "playful", creature_show: true };
    state.sessionState = "reveal";
    assert.equal(c.creaturesEnabled(), true);
    assert.equal(c.creaturesOnReveal({ question_id: 1, revealed_at: "a" }, { index: 1 }), "dragon");
    assert.equal(c.creaturesOnReveal({ question_id: 1, revealed_at: "a" }, { index: 1 }), "", "eyni reveal (WS + snapshot) ikinci səhnə açmır");
    assert.equal(c.creaturesOnReveal({ question_id: 2, revealed_at: "b" }, { index: 2 }), "dino");
    assert.equal(c.creaturesOnReveal({ question_id: 3, revealed_at: "c", bomb_count: 2 }, { index: 3 }), "", "bomba partlayışı öz şousudur");
    state.sessionSettings = { presentation_style: "playful", creature_show: false };
    assert.equal(c.creaturesEnabled(), false);
    assert.equal(c.creaturesOnReveal({ question_id: 4, revealed_at: "d" }, { index: 5 }), "");
});

test("actor markup: dragon carries the flame, dino the roar + dust; walking right-to-left is mirrored", async () => {
    const c = await load("host_lobby/creatures.js");
    const dragon = c.actorMarkup("dragon", { scene: "flyby" });
    assert.match(dragon, /cr-actor--dragon cr-scene--flyby/);
    assert.match(dragon, /data-scene="flyby"/);
    assert.match(dragon, /cr-flame/);
    const dino = c.actorMarkup("dino", { scene: "walk", flip: true });
    assert.match(dino, /cr-scene--walk is-reverse/);
    assert.match(dino, /cr-actor__flip is-flipped/);
    assert.match(dino, /cr-roar/);
    assert.match(dino, /cr-dust/);
});

test("finale: both creatures appear on the pointer-less layer; toggle off / leaving the finale removes them", async () => {
    const { state } = await load("host_lobby/state.js");
    const c = await load("host_lobby/creatures.js");
    state.sessionSettings = { presentation_style: "playful", creature_show: true };
    state.sessionState = "finished";
    assert.equal(c.startFinaleCreatures(), true);
    const layer = document.querySelector(".hx-creatures");
    assert.ok(layer, "qat body-dədir");
    assert.equal(layer.getAttribute("aria-hidden"), "true");
    assert.ok(layer.classList.contains("is-finale"));
    assert.equal(layer.querySelectorAll("[data-finale]").length, 2);
    assert.ok(layer.querySelector(".cr-finale--dino [data-creature]") || layer.querySelector(".cr-finale--dino"));
    assert.ok(layer.querySelector(".cr-finale--dragon .cr-actor__flip.is-flipped"), "əjdaha sağda, sola baxır");
    c.startFinaleCreatures();
    assert.equal(layer.querySelectorAll("[data-finale]").length, 2, "təkrar çağırış dublikat yaratmır");

    state.sessionSettings = { presentation_style: "playful", creature_show: false };
    c.syncCreatures();
    assert.equal(layer.querySelectorAll("[data-finale]").length, 0, "keçid söndürülüb — dərhal yığışdırılır");
    assert.equal(c.startFinaleCreatures(), false);

    state.sessionSettings = { presentation_style: "playful", creature_show: true };
    c.startFinaleCreatures();
    state.sessionState = "lobby";
    c.syncCreatures();
    assert.equal(layer.querySelectorAll("[data-finale]").length, 0, "yeni oyun / lobbi — final personajları gedir");
    // lobbi ambiyans taymerini dayandır (keçid söndürülür) — proses açıq qalmasın
    state.sessionSettings = { presentation_style: "playful", creature_show: false };
    c.syncCreatures();
});

test.after(() => {
    dom?.window.close();
});

test("formal presentation style hides creatures entirely", async () => {
    const { state } = await load("host_lobby/state.js");
    const style = await load("host_lobby/style_mode.js");
    const c = await load("host_lobby/creatures.js");
    style.setPresentationStyle({ presentation_style: "formal" });
    state.sessionSettings = { presentation_style: "formal", creature_show: true };
    assert.equal(c.creaturesEnabled(), false);
    assert.equal(c.creaturesOnReveal({ question_id: 9, revealed_at: "z" }, { index: 1 }), "");
    style.setPresentationStyle({ presentation_style: "playful" });
});

test("creature CSS: every animation has keyframes, reduced-motion neutralises them, no url()/@import", () => {
    const css = read(path.join(CSS, "_creatures.css")) + read(path.join(CSS, "_creatures_fx.css"));
    assert.doesNotMatch(css, /url\(|@import/);
    const defined = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
    const used = new Set();
    for (const m of css.matchAll(/animation(?:-name)?\s*:\s*([^;]+);/g)) {
        for (const part of m[1].split(",")) {
            const name = part.trim().split(/\s+/).find((token) => /^cr[A-Z]/.test(token));
            if (name) used.add(name);
        }
    }
    assert.ok(used.size > 10);
    for (const name of used) assert.ok(defined.has(name), `@keyframes ${name}`);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.hx-creatures \*[\s\S]*animation: none !important/);
    assert.match(css, /\.hx-creatures \{[\s\S]*?pointer-events: none/, "personajlar heç bir düyməni bağlamır");
    assert.match(css, /body\[data-lx-style="formal"\] \.hx-creatures \{ display: none; \}/);
});

test("wiring: reveal / finale / state / settings hooks, shell toggles, server default, template switches", () => {
    const src = (rel) => read(path.join(STATIC, rel));
    assert.match(src("host_lobby/reveal.js"), /creaturesOnReveal\(state\.currentReveal, state\.currentQuestion\)/);
    const stage = src("host_lobby/stage.js");
    assert.match(stage, /startFinaleCreatures\(\)/);
    assert.match(stage, /stopFinaleCreatures\(\)/);
    assert.match(src("host_lobby/presentation.js"), /syncCreatures\(\)/);
    assert.match(src("host_lobby/settings.js"), /syncCreatures\(\)/);
    assert.match(src("host_lobby/host_lobby.entry.js"), /mountCreatures\(\)/);
    const shell = src("host_lobby_shell.js");
    assert.match(shell, /\["settingCreatureShow", "creature_show"\]/);
    assert.match(shell, /\["controlCreatureShow", "creature_show"\]/);
    const settings = read(path.join(ROOT, "apps/live_exam/session_settings.py"));
    assert.match(settings, /"creature_show": True,/);
    const tpl = read(path.join(ROOT, "apps/live_exam/templates/liveExam/_host_control_bar.html"));
    assert.match(tpl, /id="controlCreatureShow"[^>]*data-power-switch="creature_show"/);
    assert.match(read(path.join(ROOT, "apps/live_exam/templates/liveExam/_host_settings_drawer.html")), /id="settingCreatureShow"/);
});

test("top bar: power dock is top-centre during question / reveal, PIN is a small chip, toggle is icon-sized", () => {
    const hud = read(path.join(CSS, "_hud_top.css"));
    assert.match(hud, /body\.host-presentation-page\[data-session-state="question"\] \.hx-power-dock,\s*body\.host-presentation-page\[data-session-state="reveal"\] \.hx-power-dock \{[\s\S]*?left: 50%;[\s\S]*?transform: translateX\(-50%\);/);
    assert.match(hud, /\.has-controls \.hx-sound \{ left: calc\(16px \+ var\(--hx-topbar-h\) \+ 8px\); \}/, "səs panel düyməsinin altına girmir");
    assert.match(hud, /\.host-sidebar-edge-toggle \{[\s\S]*?width: var\(--hx-topbar-h\);/);
    assert.match(hud, /\.control-power \.control-power__item \{ grid-template-columns: 34px minmax\(0, 1fr\) auto; \}/);
    const question = read(path.join(STATIC, "host_lobby/question.js"));
    assert.match(question, /class="hx-pin-chip"/);
    assert.doesNotMatch(question, /hx-pill--pin/);
    const head = read(path.join(ROOT, "apps/live_exam/templates/liveExam/partials/_host_head_assets.html"));
    for (const file of ["_hud_top.css", "_creatures.css", "_creatures_fx.css"]) assert.match(head, new RegExp(`css/host_lobby/${file}' %\\}\\?v=`));
});
