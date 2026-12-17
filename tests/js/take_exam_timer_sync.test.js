"use strict";

/* 2026-12-18 — QA tapıntıları 20–23 (take_exam/timers.js, offline_finish.js, coding_exam/countdown.js):
   #20 sual taymeri bitəndə slide `inert` ilə kilidlənir (disabled YOX) — son cavab / q_present / paint_enabled
       autosave və «bitir» sorğusuna düşür;
   #21 gövdəsi serverdən gəlməmiş sualın sayımı server təsdiqinə qədər başlamır (423 / şəbəkə xətası);
   #22 imtahan taymeri serverin `remaining_seconds` dəyəri ilə düzəlir; 00:00-da server «vaxt var» deyirsə yenilənir;
   #23 praktiki imtahan taymeri tik saymır — deadline-dan hesablayır. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const STATIC = path.join(__dirname, "..", "..", "apps/exams/static/exams/js");
const read = (name) => fs.readFileSync(path.join(STATIC, "take_exam", name), "utf8");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function boot(html) {
    const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
        runScripts: "outside-only",
        url: "http://localhost/exams/x/attempt/9/",
        virtualConsole: new VirtualConsole(),
    });
    const { window } = dom;
    window.gettext = (s) => s;
    window.EMSTakeExam = {};
    window.eval(read("timers.js"));
    const ns = window.EMSTakeExam;
    const calls = { shown: [], slides: [], offline: [], persisted: 0, seen: [] };
    ns.config = {
        getSecondsUntil: (ms) => Math.max(0, Math.ceil((ms - Date.now()) / 1000)),
        formatTime: (s) => String(s),
        getCsrfToken: () => "tok",
        refreshFormCsrfToken: () => {},
    };
    ns.notifications = { show: (msg, type) => calls.shown.push({ msg, type }), hide: () => {} };
    ns.progress = { syncMarkedQuestionInput: () => {}, updateProgress: () => {} };
    ns.draft = { persistLocalDraft: () => (calls.persisted += 1), bindAnswerInputs: () => {} };
    ns.navigation = { showSlide: (ctx, index) => calls.slides.push(index) };
    ns.offlineFinish = { start: (ctx, reason) => calls.offline.push(reason), stop: () => calls.offline.push("stop") };
    const doc = window.document;
    const ctx = {
        qTimerContainer: doc.getElementById("qt"),
        qTimerValue: doc.getElementById("qtv"),
        questionSeenUrl: "/seen/",
        currentIndex: 0,
        totalSlides: 2,
        i18n: {},
        examForm: doc.getElementById("exam-form"),
    };
    return { window, ns, ctx, calls, doc };
}

const TIMER = '<div id="qt"><span id="qtv"></span></div>';

test("#20: an expired slide is locked with inert/readOnly, never `disabled` — FormData still carries the last answer", () => {
    const env = boot(`${TIMER}<form id="exam-form">
        <div class="question-slide" id="s1" data-question-id="11" data-time-limit="1">
          <input type="hidden" name="q_present_11" value="1">
          <input type="hidden" name="paint_enabled_11" value="1">
          <input type="radio" name="q_11" value="tA"><input type="radio" name="q_11" value="tB" checked>
          <textarea name="q_11_note">son cümlə</textarea>
        </div></form>`);
    try {
        env.window.fetch = () => new Promise(() => {});
        const slide = env.doc.getElementById("s1");
        env.ctx.totalSlides = 1; // SON sual: vaxt bitəndə avtomatik təhvil
        env.ns.timers.startQuestionTimer(env.ctx, slide);
        env.ctx.questionTimerDeadlineMs = Date.now() - 10;
        env.ctx.questionTimerTick();

        assert.equal(slide.getAttribute("data-time-expired"), "true");
        assert.equal(slide.hasAttribute("inert"), true);
        assert.equal(slide.classList.contains("question-slide--time-expired"), true);
        assert.equal(slide.querySelectorAll(":disabled").length, 0, "heç bir sahə disabled deyil");
        assert.equal(slide.querySelector("textarea").readOnly, true);
        assert.deepEqual(env.calls.offline, ["question_time_up"]);

        const form = new env.window.FormData(env.ctx.examForm); // «bitir» sorğusunun gövdəsi
        assert.equal(form.get("q_11"), "tB");
        assert.equal(form.get("q_present_11"), "1");
        assert.equal(form.get("paint_enabled_11"), "1");
        assert.equal(form.get("q_11_note"), "son cümlə");

        // offline_finish.unlockInputs bütün inert-ləri götürəndən sonra vaxtı bitmiş slide yenidən kilidlənir.
        slide.removeAttribute("inert");
        env.ns.timers.relockExpiredSlides();
        assert.equal(slide.hasAttribute("inert"), true);
    } finally {
        env.window.close();
    }
});

test("#21: an undelivered timed question does not count down or expire while the server refuses (423) or is unreachable", async () => {
    const env = boot(`${TIMER}<form id="exam-form">
        <div class="question-slide" id="s2" data-question-id="12" data-time-limit="1" data-server-delivery="1">loading</div></form>`);
    try {
        const responses = [
            () => Promise.resolve({ ok: false, status: 423, json: () => Promise.resolve({ success: false }) }),
            () => Promise.reject(new TypeError("network")),
        ];
        env.window.fetch = (url, init) => {
            env.calls.seen.push(init.body.get("question_id"));
            const next = responses.shift();
            if (next) return next();
            return Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve({ success: true, remaining_seconds: 30, html: '<input type="radio" name="q_12" value="tD">' }),
            });
        };
        const slide = env.doc.getElementById("s2");
        env.ns.timers.startQuestionTimer(env.ctx, slide);
        assert.equal(env.ctx.questionTimerDeadlineMs, null, "sayım başlamayıb");
        assert.equal(env.ctx.questionTimerInterval, null);

        await sleep(1600); // lokal limit (1 s) keçdi; 423-dən sonra 1 s-lik təkrar da uğursuz (şəbəkə)
        assert.equal(slide.getAttribute("data-time-expired"), null, "görünməmiş sual «yanmır»");
        assert.deepEqual(env.calls.slides, [], "növbəti suala avtomatik keçid yoxdur");
        assert.deepEqual(env.calls.offline, [], "avtomatik təhvil yoxdur");
        assert.ok(env.calls.seen.length >= 2, "server yenidən soruşulur");

        const deadline = Date.now() + 6000; // 2-ci təkrar (2 s sonra) uğurludur
        while (!env.ctx.questionTimerDeadlineMs && Date.now() < deadline) await sleep(50);
        assert.ok(env.ctx.questionTimerDeadlineMs, "server təsdiqindən sonra sayım başlayır");
        assert.equal(slide.getAttribute("data-server-delivery"), "hydrated");
        assert.ok(env.ctx.questionTimerInterval);
        const left = Math.round((env.ctx.questionTimerDeadlineMs - Date.now()) / 1000);
        assert.ok(left >= 28 && left <= 30, "qalıq serverdən gəlir, lokal 1 s deyil");
        env.ns.timers.stopQuestionTimer(env.ctx);
    } finally {
        env.window.close();
    }
});

test("#22: the exam timer follows the server's remaining_seconds; at 00:00 with server time left the page resyncs", () => {
    const env = boot(`${TIMER}<form id="exam-form"></form><div id="exam-timer-container"><span id="timer-value"></span></div>`);
    try {
        const { ctx, ns } = env;
        ctx.remainingSeconds = 600;
        ns.timers.initExamTimer(ctx);
        const initial = ctx.examTimerDeadlineMs;

        assert.equal(ns.timers.syncExamDeadline(ctx, 598), false, "kiçik fərq (şəbəkə gecikməsi) taymeri titrətmir");
        assert.equal(ctx.examTimerDeadlineMs, initial);

        assert.equal(ns.timers.syncExamDeadline(ctx, 2400), true, "müəllim müddəti uzadıb");
        assert.ok(Math.abs(ctx.examTimerDeadlineMs - (Date.now() + 2400000)) < 1500);
        assert.equal(env.doc.getElementById("timer-value").textContent, "2400");

        assert.equal(ns.timers.syncExamDeadline(ctx, 120), true, "müddət qısaldılıb / saat geri qalıb");
        assert.ok(Math.abs(ctx.examTimerDeadlineMs - (Date.now() + 120000)) < 1500);

        // Brauzer 00:00-a çatıb (cavablar kilidli), server isə 1799 s qaldığını deyir → yenilənmə (sonsuz təkrar yox).
        // jsdom-da `location.reload` əvəzlənə bilmir — yenilənmə yolunun digər addımları yoxlanılır.
        ctx.examTimeUp = true;
        assert.equal(ns.timers.syncExamDeadline(ctx, 3), false, "server də bitib deyirsə adi təhvil davam edir");
        assert.equal(ns.timers.syncExamDeadline(ctx, 1799), true);
        assert.equal(ctx.isFinishingExam, true);
        assert.equal(env.calls.persisted, 1, "qaralama yenilənmədən əvvəl yazılır");
        assert.deepEqual(env.calls.offline, ["stop"], "oflayn «bitir» təkrarları dayandırılır");
        clearInterval(ctx.examTimerInterval);
    } finally {
        env.window.close();
    }
});

test("#22: draft_send passes remaining_seconds to the timer after applyExtraTime; offline unlock re-locks expired slides", () => {
    const send = read("draft_send.js");
    const extra = send.indexOf("ns.timers.applyExtraTime(ctx, data.extra_time_seconds)");
    const sync = send.indexOf("ns.timers.syncExamDeadline(ctx, data.remaining_seconds)");
    assert.ok(extra > 0 && sync > extra, "əlavə vaxt artımı əvvəl, mütləq qalıq sonra (ikiqat uzatma olmasın)");
    assert.match(read("offline_finish.js"), /ns\.timers\.relockExpiredSlides\(\)/);
});

test("#23: the coding countdown is computed from a deadline, not from interval ticks", async () => {
    const src = fs.readFileSync(path.join(STATIC, "coding_exam", "countdown.js"), "utf8");
    const mod = await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"));
    let nowMs = 1000000;
    const ticks = [];
    let timeUp = 0;
    let cleared = 0;
    const countdown = mod.createCountdown({
        seconds: 600,
        now: () => nowMs,
        setInterval: () => 7,
        clearInterval: () => (cleared += 1),
        onTick: (left) => ticks.push(left),
        onTimeUp: () => (timeUp += 1),
    });
    countdown.start();
    assert.deepEqual(ticks, [600]);
    nowMs += 480 * 1000; // tab 8 dəqiqə gizli/yatmış idi: yalnız BİR tik gəlir
    countdown.tick();
    assert.equal(ticks[ticks.length - 1], 120, "qalan vaxt real vaxta uyğundur (əvvəl 599 göstərərdi)");
    countdown.extend(60); // nəzarətçinin əlavə vaxtı
    assert.equal(countdown.remaining(), 180);
    nowMs += 181 * 1000;
    countdown.tick();
    countdown.tick();
    assert.equal(timeUp, 1, "vaxt bitəndə təhvil bir dəfə çağırılır");
    assert.equal(cleared, 1);
    assert.equal(countdown.isDone(), true);

    const runner = fs.readFileSync(path.join(STATIC, "coding_exam", "runner.js"), "utf8");
    assert.match(runner, /body\.late_refused/);
    assert.ok(runner.indexOf("body.late_refused") < runner.indexOf('ctx.i18n.submitSuccess || "Submission successful"'));
});
