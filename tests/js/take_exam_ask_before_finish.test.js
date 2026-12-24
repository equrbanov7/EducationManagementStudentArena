"use strict";

/* Sahib 2026-12-24: «əvvəl soruşsun, sonra bitsin». Hər sualı ayrıca vaxtlı imtahanda son suala baxıb geri qayıdan
   tələbə ora yenidən keçəndə (vaxtı artıq bitib) imtahan soruşmadan təhvil verilirdi. Vaxtı qalan sual varsa indi
   təsdiq pəncərəsi açılır; yalnız BÜTÜN sualların vaxtı bitəndə imtahan özü bağlanır. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const DIR = path.join(__dirname, "..", "..", "apps/exams/static/exams/js/take_exam");
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

function boot({ remaining, answered = [] }) {
    const slides = remaining
        .map((_, i) => `<div class="question-slide" data-question-id="${i + 1}" data-time-limit="60"><textarea></textarea></div>`)
        .join("");
    const dom = new JSDOM(
        `<!doctype html><body><div id="qt"><span id="qtv"></span></div>${slides}
         <b id="num"></b><button id="prev"></button><button id="next"></button><button id="finish"></button>
         <div id="finishConfirmBackdrop" style="display:none"><p id="finishConfirmTimeUp" hidden>note</p>
         <p id="finishConfirmSummary"></p><button id="cancelFinishBtn"></button><button id="confirmFinishBtn"></button></div></body>`,
        { runScripts: "outside-only", url: "http://localhost/exams/x/attempt/9/", virtualConsole: new VirtualConsole() }
    );
    const { window } = dom;
    const doc = window.document;
    const el = (id) => doc.getElementById(id);
    window.EMSTakeExam = {};
    ["timers.js", "navigation.js"].forEach((name) => window.eval(fs.readFileSync(path.join(DIR, name), "utf8")));
    const ns = window.EMSTakeExam;
    const sent = [];
    ns.config = {
        getSecondsUntil: (ms) => Math.max(0, Math.ceil((ms - Date.now()) / 1000)),
        formatTime: String,
        getCsrfToken: () => "tok",
        refreshFormCsrfToken: () => {},
    };
    ns.progress = {
        syncMarkedQuestionInput: () => {},
        updateProgress: () => {},
        getUnansweredCount: () => 1,
        isSlideAnswered: (slide) => answered.includes(Number(slide.dataset.questionId)),
    };
    ns.draft = {
        persistLocalDraft: () => {},
        restoreLocalDraft: () => {},
        sendDraft: (_ctx, action) => { sent.push(action); return Promise.resolve(); },
    };
    ns.offlineFinish = { start: (_ctx, reason) => sent.push(reason), isPending: () => false, takeOver: () => false };
    window.fetch = (_url, options) => {
        const id = Number(options.body.get("question_id"));
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true, remaining_seconds: remaining[id - 1] }) });
    };
    const all = doc.querySelectorAll(".question-slide");
    const ctx = {
        slides: all, totalSlides: all.length, currentIndex: 0, storageKey: "k", questionSeenUrl: "/seen/",
        qTimerContainer: el("qt"), qTimerValue: el("qtv"), currentQNum: el("num"),
        prevBtn: el("prev"), nextBtn: el("next"), finishBtn: el("finish"),
        questionNavButtons: [], markButtons: [], i18n: { finishUnansweredCount: "{count}", finishAllAnswered: "all" },
    };
    window.localStorage.setItem("k", "0");
    ns.navigation.init(ctx);
    return { window, ns, ctx, sent, el, open: () => el("finishConfirmBackdrop").style.display === "flex" };
}

async function run(options, body) {
    const env = boot(options);
    try {
        await settle();
        await body(env);
    } finally {
        env.ns.timers.stopQuestionTimer(env.ctx);
        env.window.close();
    }
}

test("returning to an expired last question asks; «no» goes back to a question that still has time", () =>
    run({ remaining: [50, 50, 0], answered: [1] }, async ({ ns, ctx, sent, el, open }) => {
        ns.navigation.showSlide(ctx, 2);
        await settle();
        assert.equal(open(), true);
        assert.equal(el("finishConfirmTimeUp").hidden, false);
        assert.deepEqual(sent, [], "nothing is handed in before the answer");
        el("cancelFinishBtn").click();
        assert.equal(open(), false);
        assert.equal(ctx.currentIndex, 1, "the first unanswered open question");
        assert.deepEqual(sent, []);
    }));

test("«yes» hands the exam in", () =>
    run({ remaining: [50, 0] }, async ({ ns, ctx, sent, el }) => {
        ns.navigation.showSlide(ctx, 1);
        await settle();
        el("confirmFinishBtn").click();
        assert.deepEqual(sent, ["finish"]);
    }));

test("when every question has run out the exam closes by itself, exactly once", () =>
    run({ remaining: [0, 0, 0] }, async ({ sent, open }) => {
        await settle();
        await settle();
        assert.deepEqual(sent, ["question_time_up"]);
        assert.equal(open(), false);
    }));

test("an expired middle question moves to the next one with time and does not ask", () =>
    run({ remaining: [50, 0, 50] }, async ({ ns, ctx, sent, open }) => {
        ns.navigation.showSlide(ctx, 1);
        await settle();
        assert.equal(ctx.currentIndex, 2);
        assert.equal(open(), false);
        assert.deepEqual(sent, []);
    }));

test("the ordinary finish button shows no time-up note and «no» stays on the same question", () =>
    run({ remaining: [50, 50] }, async ({ ctx, el, open }) => {
        el("finish").click();
        assert.equal(open(), true);
        assert.equal(el("finishConfirmTimeUp").hidden, true);
        el("cancelFinishBtn").click();
        assert.equal(ctx.currentIndex, 0);
    }));
