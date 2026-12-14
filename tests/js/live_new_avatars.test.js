/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-15 — yeni seçilə bilən avatarlar (sahib: «Dinozavr olsun, tısbağa və s., bu əjdaha və s. — userlərin
   seçdiyi ikon üçün»). ƏSL göndərilən fayllar jsdom-da:
   * live_avatar_species.js — 6 növün rəsmi (id / xarici resurs yox; növə xas hissələr: alov, nərə, qabıq…);
   * gözləmə otağının seçicisi (wait_room_avatar_picker.js) 22 avatarı, yeni adlarla göstərir, seçim işləyir;
   * imza rəqsləri renderer-də icazəlidir, növün özünə xas hissəsini hərəkətə gətirir (live_avatar_species.css);
   * aparıcı: lobbiyə yeni gələn və lövhənin 1-ci yeri imza hərəkətini edir (mənbə naqilləri).
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const STATIC = path.join(ROOT, "apps/live_exam/static/js");
const CSS = path.join(ROOT, "apps/live_exam/static/css");
const NEW = {
    avatar_17: { species: "dinosaur", dance: "stomp", part: "lva-roar", name: "Dinozavr" },
    avatar_18: { species: "dragon", dance: "firebreath", part: "lva-flame", name: "Əjdaha" },
    avatar_19: { species: "turtle", dance: "shellpop", part: "lva-shell", name: "Tısbağa" },
    avatar_20: { species: "owl", dance: "hoot", part: "lva-tuft", name: "Bayquş" },
    avatar_21: { species: "penguin", dance: "waddle", part: "lva-mouth", name: "Pinqvin" },
    avatar_22: { species: "shark", dance: "chomp", part: "lva-fin", name: "Köpək balığı" },
};

function avatarWindow() {
    const dom = new JSDOM('<!doctype html><html><body><div id="grid"></div></body></html>', { runScripts: "outside-only", url: "http://localhost/live/wait/PIN/" });
    for (const file of ["live_avatar_catalog.js", "live_avatar_renderer.js", "live_avatar_species.js", "wait_room_avatar_picker.js"]) {
        dom.window.eval(fs.readFileSync(path.join(STATIC, file), "utf8"));
    }
    return dom.window;
}

test("new species render their own original SVG (no ids / external refs) with species parts and CSS hooks", () => {
    const window = avatarWindow();
    const R = window.LiveAvatarRenderer;
    for (const [key, meta] of Object.entries(NEW)) {
        for (const crop of ["full", "portrait"]) {
            const html = R.renderAvatarMarkup({ avatar_key: key, accessory_key: "crown" }, { size: 140, crop });
            const host = window.document.createElement("div");
            host.innerHTML = html;
            const svg = host.querySelector("svg.lva");
            assert.equal(svg.getAttribute("data-species"), meta.species, `${key} → ${meta.species} (tülkü ehtiyatına düşmür)`);
            assert.equal(host.querySelector(".live-avatar").dataset.avatar, key);
            for (const hook of [".lva-rig", ".lva-head", ".lva-eye", ".lva-arm--l", ".lva-arm--r", ".lva-accessory--crown"]) {
                assert.ok(host.querySelector(hook), `${key}: ${hook}`);
            }
            assert.ok(host.querySelector(`.${meta.part}`), `${key}: növə xas hissə .${meta.part}`);
            assert.doesNotMatch(html, /\sid=|url\(|href=|<image|<script/i);
        }
        // data-URL variantı (lobbi / lövhə <img>) da eyni növü çəkir
        const url = R.renderAvatarDataUrl({ avatar_key: key });
        assert.match(decodeURIComponent(url), new RegExp(meta.part === "lva-mouth" ? "lva-mouth" : meta.part));
    }
    // dragon wings / dino spikes / shark fin
    const dragon = R.renderAvatarSvg({ avatar_key: "avatar_18" }, { crop: "full" });
    assert.match(dragon, /class="lva-wing lva-wing--l"/);
    assert.match(dragon, /class="lva-wing lva-wing--r"/);
    assert.match(R.renderAvatarSvg({ avatar_key: "avatar_17" }, { crop: "full" }), /class="lva-spikes"/);
});

test("signature dances of the new species are accepted by the renderer", () => {
    const window = avatarWindow();
    const R = window.LiveAvatarRenderer;
    for (const [key, meta] of Object.entries(NEW)) {
        const html = R.renderAvatarMarkup({ avatar_key: key }, { size: 120, crop: "full", dance: meta.dance });
        assert.match(html, new RegExp(`data-dance="${meta.dance}"`), `${key}: ${meta.dance}`);
    }
});

test("wait-room picker lists all 22 avatars incl. the new ones with translated names, and selection works", () => {
    const window = avatarWindow();
    const root = window.document.getElementById("grid");
    const labels = Object.fromEntries(Object.entries(NEW).map(([key, meta]) => [key, meta.name]));
    let changed = "";
    const picker = new window.LiveWaitRoomAvatarPicker(root, { value: "avatar_1", labels, onChange: (value) => { changed = value; } });
    picker.render();
    const buttons = root.querySelectorAll("[data-avatar-key]");
    assert.equal(buttons.length, 22);
    for (const [key, meta] of Object.entries(NEW)) {
        const button = root.querySelector(`[data-avatar-key="${key}"]`);
        assert.ok(button, key);
        assert.equal(button.getAttribute("aria-label"), meta.name);
        assert.equal(button.querySelector("svg.lva").getAttribute("data-species"), meta.species);
    }
    root.querySelector('[data-avatar-key="avatar_18"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.equal(changed, "avatar_18");
    assert.equal(root.querySelector('[data-avatar-key="avatar_18"]').getAttribute("aria-pressed"), "true");
    assert.equal(root.querySelector('[data-avatar-key="avatar_1"]').getAttribute("aria-pressed"), "false");
});

test("species CSS: each signature dance animates the species part; effect layers hidden by default; reduced motion", () => {
    const css = fs.readFileSync(path.join(CSS, "live_avatar_species.css"), "utf8");
    assert.doesNotMatch(css, /url\(|@import/);
    assert.match(css, /\.live-avatar \.lva-roar,\s*\.live-avatar \.lva-flame \{ opacity: 0; \}/);
    assert.match(css, /\[data-dance="stomp"\] \.lva-roar \{ animation: lvaRoarLines/);
    assert.match(css, /\[data-dance="firebreath"\] \.lva-flame \{ animation: lvaFlameBurst/);
    assert.match(css, /\[data-dance="shellpop"\] \.lva-head \{ animation-name: lvaShellPop/);
    assert.match(css, /\[data-dance="chomp"\] \.lva-mouth \{ animation: lvaJawOpen/);
    for (const species of ["dinosaur", "dragon", "turtle", "owl", "penguin", "shark"]) {
        assert.match(css, new RegExp(`data-species="${species}"`), `${species}: boş dayanma hərəkəti`);
    }
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    for (const part of ["lva-wing", "lva-flame", "lva-roar", "lva-mouth", "lva-spikes", "lva-fin", "lva-tuft"]) {
        assert.match(reduced, new RegExp(`\\.live-avatar \\.${part}`), `reduced-motion: .${part}`);
    }
});

test("host: lobby join pop-in and leaderboard leader play the signature move; player finale uses danceFor", () => {
    const lobby = fs.readFileSync(path.join(STATIC, "host_lobby/lobby.js"), "utf8");
    assert.match(lobby, /celebrateJoin\(el, player\)/);
    assert.match(lobby, /dance: signatureDance\(player\?\.avatar_key\)/);
    assert.match(lobby, /CELEBRATE_MAX = 6/);
    const board = fs.readFileSync(path.join(STATIC, "host_lobby/scoreboard.js"), "utf8");
    assert.match(board, /if \(index !== 0\) return avatarImageMarkup/);
    assert.match(board, /dance: signatureDance\(row\?\.avatar_key\)/);
    const finale = fs.readFileSync(path.join(STATIC, "player/finale.js"), "utf8");
    assert.match(finale, /danceFor\(place \|\| 4, phrase, state\.player\.avatar_key\)/);
});
