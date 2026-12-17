"use strict";

/* Sahib 2026-12-18 — apellyasiya «seçmədiyim variant seçilib»:
   1) server sual taymeri bitdiyi üçün yazını atanda (`skipped_questions`) sual SAXLANMIŞ dəyərə qayıdır + mesaj;
   2) taymeri bitmiş (disabled) slide-ın son seçimi autosave-ə yenə daxil edilir (əvvəl: dəyərsiz gedib cavabı silirdi);
   3) ox düymələri variant seçimini dəyişmir (yalnız fokus), Enter fokusdakı variantı seçir, Space brauzerə qalır;
   4) sual şəkli yüklənənə qədər variantlar kliklənmir (media_guard.js), növbəti slide-ın şəkli əvvəlcədən yüklənir. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const DIR = path.join(__dirname, "..", "..", "apps/exams/static/exams/js/take_exam");
const read = (name) => fs.readFileSync(path.join(DIR, name), "utf8");
const SCRIPTS = ["config.js", "sync_status.js", "writer.js", "retry.js", "draft.js", "draft_send.js", "resync.js", "media_guard.js"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const QUESTIONS = { 11: ["tA", "tB", "tC"], 12: ["tD", "tE"] };

function pageHtml(answers) {
    const slides = Object.keys(QUESTIONS)
        .map((qid) => {
            const opts = QUESTIONS[qid]
                .map(
                    (tok) =>
                        `<label class="option-card"><input type="radio" name="q_${qid}" value="${tok}" data-question-id="${qid}"${
                            answers[qid] === tok ? " checked" : ""
                        }></label>`
                )
                .join("");
            return `<div class="question-slide" data-question-id="${qid}"><input type="hidden" name="q_present_${qid}" value="1">
                <img src="/media/q${qid}.png" loading="lazy" alt=""><div class="options-group">${opts}</div></div>`;
        })
        .join("");
    return `<!doctype html><html><body>
      <form id="exam-form" data-exam-id="5" data-attempt-id="9" data-exam-type="test" data-exam-type-extended="final"
            data-center-exam="0" data-autosave-interval-ms="3000" data-answers-state-url="/exams/x/attempt/9/answers-state/">
        <input type="hidden" name="csrfmiddlewaretoken" value="tok">
        <input type="hidden" name="marked_question_ids" id="marked-question-ids-field" value="[]">
        <input type="hidden" name="autosave_revision" id="autosave-revision-field" value="0">
        ${slides}
        <p id="exam-sync-status" hidden></p>
        <button type="button" id="exam-sync-reload" hidden></button>
        <button type="button" id="save-draft-btn">Save draft</button>
      </form></body></html>`;
}

/* Server: `expired` siyahısındakı sualların yazısını atır (grace keçib) və `skipped_questions` qaytarır. */
function makeServer() {
    const server = { rev: 0, answers: { 11: "", 12: "" }, expired: new Set(), posts: [] };
    server.fetch = function (window, url, init) {
        const respond = (status, body) => ({
            ok: status >= 200 && status < 300,
            status,
            redirected: false,
            headers: { get: (name) => (name.toLowerCase() === "content-type" ? "application/json" : null) },
            json: () => Promise.resolve(body),
        });
        if (!init || init.method === "GET") {
            return sleep(5).then(() => respond(200, { success: true, finished: false, server_revision: server.rev, writer: "", answers: server.answers }));
        }
        return sleep(20).then(() => {
            const form = init.body;
            const ids = form.getAll("changed_questions[]");
            const skipped = [];
            const sent = {};
            ids.forEach((qid) => {
                const value = form.getAll("q_" + qid).sort().join(",");
                sent[qid] = value;
                if (server.expired.has(String(qid))) {
                    if (value !== server.answers[qid]) skipped.push({ id: Number(qid), saved: server.answers[qid] });
                    return;
                }
                server.answers[qid] = value;
            });
            server.posts.push(sent);
            server.rev += 1;
            const body = { success: true, finished: false, server_revision: server.rev };
            if (skipped.length) {
                body.skipped_questions = skipped;
                body.skipped_message = "NOT SAVED";
            }
            return respond(200, body);
        });
    };
    return server;
}

function boot(server, answers) {
    const dom = new JSDOM(pageHtml(answers || {}), {
        runScripts: "outside-only",
        url: "http://localhost/exams/x/attempt/9/",
        virtualConsole: new VirtualConsole(),
    });
    const { window } = dom;
    window.EMSCore = { getCookie: () => "tok" };
    window.gettext = (s) => s;
    window.alert = () => {};
    window.fetch = (url, init) => server.fetch(window, url, init);
    window.EMSTakeExam = {};
    SCRIPTS.forEach((name) => window.eval(read(name)));
    const ns = window.EMSTakeExam;
    const shown = [];
    ns.notifications = { show: (msg, type) => (shown.push({ msg, type }), {}), hide: () => {} };
    ns.progress = { syncMarkedQuestionInput: () => {}, updateProgress: () => {} };
    ns.navigation = { prepareExamFinishNavigation: () => {} };
    ns.timers = { handleTimerNotStarted: () => Promise.reject(new Error("question_timer_sync_required")) };
    const ctx = ns.config.createContext();
    ns.writer.init(ctx);
    ns.draft.init(ctx);
    ns.resync.init(ctx);
    const radio = (qid, token) => window.document.querySelector(`input[name="q_${qid}"][value="${token}"]`);
    const pick = (qid, token) => {
        const input = radio(qid, token);
        input.checked = true;
        input.dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const checked = (qid) => {
        const input = window.document.querySelector(`input[name="q_${qid}"]:checked`);
        return input ? input.value : "";
    };
    const key = (input, name) => {
        const event = new window.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
        input.dispatchEvent(event);
        return event;
    };
    return { window, ns, ctx, shown, pick, radio, checked, key };
}

async function waitFor(predicate, ms) {
    const deadline = Date.now() + (ms || 6000);
    while (!predicate() && Date.now() < deadline) await sleep(10);
    return predicate();
}
const idle = (env) => waitFor(() => !env.ctx.hasUnsavedChanges && !env.ctx.saveInFlight && !env.ctx.autoSaveRequestInFlight);

test("write dropped by the question timer: the question returns to the SAVED answer and the student is told", async () => {
    const server = makeServer();
    const env = boot(server);
    try {
        env.pick(11, "tC");
        assert.ok(await idle(env));
        assert.equal(server.answers[11], "tC");

        server.expired.add("11"); // serverdə sualın vaxtı (grace daxil) bitib
        env.pick(11, "tA");
        assert.ok(await waitFor(() => env.shown.some((n) => n.msg === "NOT SAVED")));
        assert.ok(await idle(env));
        assert.equal(server.answers[11], "tC");
        assert.equal(env.checked(11), "tC", "ekran serverdə saxlanmış cavaba qayıdır");
        assert.equal(env.shown.find((n) => n.msg === "NOT SAVED").type, "error");
        assert.equal(env.ctx.dirtyQuestionIds.has("11"), false);
        assert.equal(env.window.document.querySelector('.question-slide[data-question-id="11"]').getAttribute("data-answer-reverted"), "1");

        // Təkrar göndəriş dövrü yoxdur: başqa sualın yazısı 11-i bir də göndərmir.
        const before = server.posts.length;
        env.pick(12, "tD");
        assert.ok(await idle(env));
        assert.equal(server.posts.length, before + 1);
        assert.deepEqual(Object.keys(server.posts[server.posts.length - 1]), ["12"]);
    } finally {
        env.window.close();
    }
});

test("local timer expiry disables the slide: the pending last choice is still SENT, not posted as an empty answer", async () => {
    const server = makeServer();
    const env = boot(server);
    try {
        env.pick(11, "tB");
        assert.ok(await idle(env));
        env.pick(11, "tC"); // son saniyədə dəyişiklik — hələ göndərilməyib
        const slide = env.window.document.querySelector('.question-slide[data-question-id="11"]');
        slide.setAttribute("data-time-expired", "true"); // timers.js handleQuestionTimerExpiry
        slide.querySelectorAll("input").forEach((input) => (input.disabled = true));
        assert.ok(await idle(env));
        assert.equal(server.posts[server.posts.length - 1]["11"], "tC");
        assert.equal(server.answers[11], "tC", "cavab silinmir");
    } finally {
        env.window.close();
    }
});

test("arrow keys on a focused option only move focus; Enter selects the focused option; Space is left to the browser", async () => {
    const server = makeServer();
    const env = boot(server, { 11: "tA" });
    try {
        const first = env.radio(11, "tA");
        first.focus();
        const down = env.key(first, "ArrowDown");
        assert.equal(down.defaultPrevented, true, "brauzerin «ox = qonşu variantı seç» davranışı ləğv olunur");
        assert.equal(env.checked(11), "tA");
        assert.equal(env.window.document.activeElement, env.radio(11, "tB"));
        assert.equal(env.key(env.radio(11, "tB"), "ArrowRight").defaultPrevented, true);
        assert.equal(env.window.document.activeElement, env.radio(11, "tC"));
        assert.equal(env.key(env.radio(11, "tC"), "ArrowDown").defaultPrevented, true);
        assert.equal(env.window.document.activeElement, first, "sondan başa dövr edir");
        assert.equal(env.key(first, "ArrowUp").defaultPrevented, true);
        assert.equal(env.window.document.activeElement, env.radio(11, "tC"));
        assert.equal(env.checked(11), "tA", "heç bir ox seçimi dəyişmədi");
        assert.equal(env.ctx.hasUnsavedChanges, false);

        assert.equal(env.key(env.radio(11, "tC"), " ").defaultPrevented, false, "Space brauzerin öz seçimidir");
        assert.equal(env.key(env.radio(11, "tC"), "Tab").defaultPrevented, false);

        const enter = env.key(env.radio(11, "tC"), "Enter");
        assert.equal(enter.defaultPrevented, true);
        assert.equal(env.checked(11), "tC");
        assert.ok(await idle(env));
        assert.equal(server.answers[11], "tC");
    } finally {
        env.window.close();
    }
});

test("media guard: options are not clickable until the slide's images load; the next slide is preloaded", async () => {
    const env = boot(makeServer());
    try {
        const slides = env.window.document.querySelectorAll(".question-slide");
        const img = slides[0].querySelector("img");
        assert.equal(img.complete, false);
        env.ns.mediaGuard.guard(slides[0]);
        env.ns.mediaGuard.prime(slides[1]);
        assert.equal(slides[0].classList.contains("is-media-loading"), true);
        assert.equal(img.getAttribute("loading"), "eager");
        assert.equal(slides[1].querySelector("img").getAttribute("loading"), "eager");
        assert.equal(slides[1].classList.contains("is-media-loading"), false);
        img.dispatchEvent(new env.window.Event("load"));
        assert.equal(slides[0].classList.contains("is-media-loading"), false);

        // Şəkli artıq yüklənmiş (və ya şəkilsiz) slide heç vaxt bloklanmır.
        slides[1].querySelector("img").remove();
        env.ns.mediaGuard.guard(slides[1]);
        assert.equal(slides[1].classList.contains("is-media-loading"), false);

        const css = fs.readFileSync(path.join(DIR, "..", "..", "css/take_exam/ux.css"), "utf8");
        assert.match(css, /\.question-slide\.is-media-loading \.options-group\s*\{[^}]*pointer-events:\s*none/);
    } finally {
        env.window.close();
    }
});
