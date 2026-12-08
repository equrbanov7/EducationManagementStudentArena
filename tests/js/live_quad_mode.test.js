/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-08 — «×4 və ya sıfır» güc rejimi (sahib: «kimsə cavab verməsə sıfırlanır nəticəsi, amma düz
   cavab verənin nəticəsi 4x kimi hesablansın, bunu da göstər»). ƏSL göndərilən modullar jsdom-da:
   * səhnə: dok-un 3-cü ikonu, nişan, qayda banneri, reveal statistikası (neçə oyunçu sıfırlandı);
   * telefon: nişan + qayda sətri, `question_modifiers` ilə is_quad, nəticədə «×4 xal!» çipi və
     cavab verməyənə «Cavab vermədiniz — balınız sıfırlandı» (server `quad_missed`).
   Bal qaydası serverdədir (apps/live_exam/tests/test_quad_mode.py) — burada yalnız göstəriş.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const STATIC = path.join(ROOT, "apps/live_exam/static/js");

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
        `<!DOCTYPE html><html lang="az"><body class="lxp" data-lx-style="playful"><div id="lxpShell">
        <span id="questionChip"></span><span id="timerBox"><span id="timerText"></span></span>
        <button id="soundToggle"></button><div id="timeBar"><span id="timeBarFill"></span></div>
        <div id="netBanner"></div><main><div id="lxpViews"></div></main>
        <span id="playerAvatar"></span><span id="playerName"></span><span id="playerRank"></span>
        <strong id="playerScore"></strong><div id="lxpToast"></div><div id="lxpFx"></div><div id="lxpLive"></div>
        </div>
        <main id="gameArea"><div id="presentationStage"><div id="presentationContent"></div></div></main>
        <div id="finalPodium"></div><div id="hostReactionOverlay"></div>
        <p data-power-status></p>
        </body></html>`,
        { url: "http://127.0.0.1:8020/live/play/TESTPIN/", pretendToBeVisual: true }
    );
    const { window } = dom;
    window.LIVE_EXAM_PLAYER_BOOTSTRAP = {
        pin: "TESTPIN",
        answerUrl: "/live/play/TESTPIN/answer/",
        stateUrl: "/live/state/TESTPIN/",
        player: { id: 7, nickname: "Aysel", avatar_key: "avatar_8", accessory_key: "accessory_none", score: 1200 },
        sessionSettings: { presentation_style: "playful", finale_dance: true },
    };
    window.LIVE_EXAM_PLAYER_I18N = {};
    window.LIVE_EXAM_HOST_I18N = {};
    window.CONFIG = { pin: "TESTPIN", presentationOnly: true, controlsEnabled: true, urls: { settings: "/s/" }, sessionSettings: {} };
    for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage", "CONFIG"]) {
        Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true, writable: true });
    }
    globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);
    window.requestAnimationFrame = globalThis.requestAnimationFrame;
    globalThis.location = window.location;
    globalThis.WebSocket = window.WebSocket || function () {};
    globalThis.BroadcastChannel = undefined;
    vm.runInThisContext(fs.readFileSync(path.join(STATIC, "live_avatar_catalog.js"), "utf8"));
    vm.runInThisContext(fs.readFileSync(path.join(STATIC, "live_avatar_renderer.js"), "utf8"));
}

async function load(rel) {
    setupDom();
    return import(moduleUrl(path.join(STATIC, rel)));
}

const iso = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();
function question(extra) {
    return Object.assign(
        {
            id: 21,
            index: 3,
            total: 5,
            text: "×4 sualı?",
            started_at: iso(-9000),
            ready_ends_at: iso(-9000),
            answer_starts_at: iso(-4000),
            ends_at: iso(26000),
            options: [
                { id: 1, label: "A", shape: "triangle", text: "Bir" },
                { id: 2, label: "B", shape: "diamond", text: "İki" },
            ],
        },
        extra || {}
    );
}

function reveal(extra) {
    return Object.assign(
        {
            type: "reveal",
            question_id: 21,
            revealed_at: iso(0),
            correct_option_ids: [1],
            distribution: { total_answers: 1, counts: [{ option_id: 1, count: 1 }] },
            is_bomb: false,
            is_double: false,
            is_quad: true,
            points_multiplier: 4,
            bomb_count: 0,
            quad_reset_count: 1,
            result_duration_ms: 3500,
            leaderboard_duration_ms: 5000,
            leaderboard_starts_at: iso(3500),
            next_question_at: iso(8500),
        },
        extra || {}
    );
}

/* ── Səhnə (aparıcı) ─────────────────────────────────────────────── */

test("host markup: quad badge, banner with the owner's rule, scene class and hourglass art", async () => {
    const m = await load("host_lobby/power_markup.js");
    assert.equal(m.powerBadgesMarkup(question()), "");
    assert.equal(m.quadBannerMarkup(question()), "");
    const badges = m.powerBadgesMarkup(question({ is_quad: true }));
    assert.match(badges, /hx-badge--quad/);
    assert.match(badges, /×4 və ya sıfır/);
    assert.match(m.quadBannerMarkup(question({ is_quad: true })), /Bu sualda: düz cavab ×4, cavabsız qalan — bal sıfırlanır/);
    assert.match(m.quadSceneMarkup(question({ is_quad: true })), /hx-quad__art/);
    assert.equal(m.powerSceneClass(question({ is_bomb: true, is_quad: true })), " is-bomb is-quad");
});

test("host dock has a third clickable ×4 icon wired like bomb / ×2 (powerups.js source)", () => {
    // powerups.js host qrafında dövri importdadır (data: URL-lə yüklənmir) — naqillər mənbədən yoxlanır;
    // saf markup (power_markup.js) yuxarıda real icra olunur.
    const src = fs.readFileSync(path.join(STATIC, "host_lobby/powerups.js"), "utf8");
    assert.match(src, /const KEYS = \["bomb_mode", "double_mode", "quad_mode"\]/);
    assert.match(src, /quad_mode: isQuadQuestion/, "dok vəziyyəti cari sualın dondurulmuş is_quad-ı");
    assert.match(src, /button\("quad_mode", `<span class="hx-power__glass">\$\{QUAD_SVG\}<\/span>`\)/);
    assert.match(src, /is_quad: Boolean\(data\.is_quad\)/, "question_modifiers is_quad-ı tətbiq edir");
    assert.match(src, /stage\.classList\.toggle\("is-quad"/);
    assert.match(src, /sandOut\(key, resetCount\)/, "reveal-də sıfırlananlar varsa effekt");
    const shell = fs.readFileSync(path.join(STATIC, "host_lobby_shell.js"), "utf8");
    assert.match(shell, /\["settingQuadMode", "quad_mode"\]/);
    assert.match(shell, /\["controlQuadMode", "quad_mode"\]/);
});

test("host reveal stat shows ×4 and how many unanswered players were reset", async () => {
    const p = await load("host_lobby/power_markup.js");
    assert.equal(p.quadStatMarkup(reveal({ is_quad: false })), "");
    const two = p.quadStatMarkup(
        reveal({
            quad_reset_count: 5,
            quad_resets: [{ nickname: "Ali" }, { nickname: "Nərmin" }, { nickname: "Ruslan" }, { nickname: "X" }],
        })
    );
    assert.match(two, /hx-stat--quad/);
    assert.match(two, /5 oyunçu cavab vermədi — balları sıfırlandı/);
    assert.match(two, /Ali, Nərmin, Ruslan \+2/);
    assert.match(p.quadStatMarkup(reveal({ quad_reset_count: 1, quad_resets: [{ nickname: "Ali" }] })), /1 oyunçu cavab vermədi — balı sıfırlandı/);
    assert.match(p.quadStatMarkup(reveal({ quad_reset_count: 0 })), /Heç kimin balı sıfırlanmadı/);
});

/* ── Telefon (oyunçu) ───────────────────────────────────────────── */

test("player badges, rule line, view key and ×4 chip follow the server flags", async () => {
    const p = await load("player/powerups.js");
    assert.equal(p.modsKey(question()), "--", "köhnə açar dəyişmir");
    assert.equal(p.modsKey(question({ is_quad: true })), "--q");
    assert.equal(p.quadRuleMarkup(question()), "");
    assert.match(p.quadRuleMarkup(question({ is_quad: true })), /Bu sualda: düz cavab ×4, cavabsız qalan — bal sıfırlanır/);
    assert.match(p.powerBadgesMarkup(question({ is_quad: true })), /lxp-badge--quad/);
    assert.match(p.powerKickerMarkup(question({ is_quad: true })), /lxp-quad-rule/);
    assert.match(p.powerArtMarkup(question({ is_quad: true })), /class="lxp-quad"/);
    assert.equal(p.powerClass(question({ is_quad: true })), " is-quad");
    assert.match(p.doubleChipMarkup({ awarded_points: 3200 }, { points_multiplier: 4 }), /lxp-pill--quad[\s\S]*×4 xal!/);
    assert.match(p.doubleChipMarkup({ awarded_points: 1600 }, { points_multiplier: 2 }), /×2 xal!/);
    assert.equal(p.doubleChipMarkup({ awarded_points: 0 }, { points_multiplier: 4 }), "");
});

test("player question view shows the ×4 rule after question_modifiers applies it", async () => {
    const flow = await load("player/flow.js");
    const { state } = await load("player/state.js");
    flow.applyQuestion(question(), null);
    const views = document.getElementById("lxpViews");
    assert.equal(views.querySelectorAll(".lxp-view:not(.is-leaving) .lxp-quad-rule").length, 0);
    flow.handleSocketMessage({ type: "question_modifiers", question_id: 21, applied: true, is_bomb: false, is_double: false, is_quad: true });
    assert.equal(state.currentQuestion.is_quad, true);
    const view = views.querySelector(".lxp-view:not(.is-leaving)");
    assert.ok(view.querySelector(".lxp-round.is-quad"));
    assert.equal(view.querySelectorAll(".lxp-quad-rule").length, 1);
    assert.equal(view.querySelectorAll(".lxp-badge--quad").length, 1);
});

test("player who did not answer sees «Cavab vermədiniz — balınız sıfırlandı» and score 0", async () => {
    const flow = await load("player/flow.js");
    const { state } = await load("player/state.js");
    flow.applyQuestion(question({ id: 22, is_quad: true }), null);
    state.currentAnswer = null;
    flow.applyReveal(reveal({ question_id: 22, quad_missed: true, quad_reset_amount: 1200, total_score: 0, rank: 4 }));
    const result = document.querySelector(".lxp-view:not(.is-leaving) .lxp-result");
    assert.ok(result, "nəticə görünüşü");
    assert.ok(result.classList.contains("is-quad-reset"));
    assert.equal(result.dataset.outcome, "none");
    assert.match(result.querySelector(".lxp-result__title").textContent, /Cavab vermədiniz — balınız sıfırlandı/);
    assert.match(result.querySelector(".lxp-result__points").textContent, /−1[\s ,.]?200 xal/);
    assert.equal(state.player.score, 0, "telefonun balı sıfırlandı (animasiya ilə 0-a enir)");
});

test("player with a correct answer on a ×4 question sees the ×4 chip, not the reset", async () => {
    const flow = await load("player/flow.js");
    flow.applyQuestion(question({ id: 23, is_quad: true }), null);
    flow.applyReveal(
        reveal({
            question_id: 23,
            player_answer: { player_id: 7, choice_ids: [1], is_correct: true, awarded_points: 3600, points_multiplier: 4, total_score: 4800, answer_ms: 900, streak: 1 },
            rank: 1,
        })
    );
    const result = document.querySelector(".lxp-view:not(.is-leaving) .lxp-result");
    assert.ok(result);
    assert.equal(result.classList.contains("is-quad-reset"), false);
    assert.equal(result.querySelectorAll(".lxp-pill--quad").length, 1);
    assert.ok(result.querySelector(".lxp-result__points.is-double"));
});
