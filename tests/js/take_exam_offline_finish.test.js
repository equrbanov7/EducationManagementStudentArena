/* ═══════════════════════════════════════════════════════════════════════════
   Sahib 2026-12-05 («internet gedəndə yazdığı itməsin»): imtahanda bağlantı kəsiləndə «Bitir» basılırsa
   və ya vaxt bitirsə, brauzerdəki cavablar serverə çatana qədər TAM «bitir» `offline_flush=1` ilə
   yenidən göndərilir (take_exam/offline_finish.js). ƏSL göndərilən skriptlərlə (jsdom) yoxlanılır:
   kilid (disabled yox — POST-a düşür), sonsuz təkrar + `online`, «artıq bitib» → bir oflayn-bitirmə,
   rədd mesajı (qaralama qalır), 423 kilidində dayanma, asılı sorğunun vaxt limiti, əlavə vaxtda ləğv.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (name) => fs.readFileSync(path.join(ROOT, "apps/exams/static/exams/js/take_exam", name), "utf8");
const SCRIPTS = [
    "config.js",
    "sync_status.js",
    "writer.js",
    "retry.js",
    "draft.js",
    "draft_send.js",
    "resync.js",
    "offline_finish.js",
    "timers.js",
];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PAGE = `<!doctype html><html><body>
  <form id="exam-form" data-exam-id="5" data-attempt-id="9" data-exam-type="written" data-exam-type-extended="final"
        data-center-exam="0" data-autosave-interval-ms="60000">
    <input type="hidden" name="csrfmiddlewaretoken" value="tok">
    <input type="hidden" name="marked_question_ids" id="marked-question-ids-field" value="[]">
    <input type="hidden" name="autosave_revision" id="autosave-revision-field" value="0">
    <aside class="question-sidebar"><button type="button" id="finish-btn">Bitir</button></aside>
    <section class="question-stage"><div class="slides-wrapper">
      <div class="question-slide" data-question-id="11">
        <input type="hidden" name="q_present_11" value="1">
        <textarea class="written-answer" name="q_11" data-question-id="11"></textarea>
      </div>
    </div></section>
    <p id="exam-sync-status" hidden></p>
    <button type="button" id="exam-sync-reload" hidden></button>
    <button type="button" id="save-draft-btn">Save draft</button>
  </form>
  <div id="examOfflineFinish" data-mode="waiting" hidden>
    <h3 data-offline-finish-title></h3>
    <p data-offline-finish-state></p>
    <button type="button" data-offline-finish-retry>Retry</button>
    <button type="button" data-offline-finish-ok hidden>OK</button>
  </div>
</body></html>`;

function json(status, body) {
    return {
        ok: status >= 200 && status < 300,
        status,
        redirected: false,
        headers: { get: (name) => (name.toLowerCase() === "content-type" ? "application/json" : null) },
        json: () => Promise.resolve(body),
    };
}

// `script(form, init)` → Response | Error (atılır) | "hang" (cavab gəlmir, yalnız abort).
function boot(script) {
    const dom = new JSDOM(PAGE, {
        runScripts: "outside-only",
        url: "http://localhost/exams/x/attempt/9/",
        virtualConsole: new VirtualConsole(), // location.href/reload jsdom-da «not implemented»
    });
    const { window } = dom;
    const posts = [];
    window.EMSCore = { getCookie: () => "tok" };
    window.gettext = (s) => s;
    window.alert = () => {};
    window.Math.random = () => 0; // jitter/səpələnmə 0 — testlər deterministik
    window.fetch = (url, init) => {
        const form = init.body;
        posts.push({
            action: form.get("submit_action"),
            flush: form.get("offline_flush"),
            reason: form.get("offline_reason"),
            lockedAt: form.get("offline_locked_at"),
            answer: form.get("q_11"),
        });
        const outcome = script(form, posts.length);
        if (outcome === "hang") {
            return new Promise((resolve, reject) => {
                init.signal.addEventListener("abort", () => reject(new window.DOMException("aborted", "AbortError")));
            });
        }
        return sleep(5).then(() => {
            if (outcome instanceof Error) throw outcome;
            return outcome;
        });
    };
    window.EMSTakeExam = {};
    SCRIPTS.forEach((name) => window.eval(read(name)));
    const ns = window.EMSTakeExam;
    ns.notifications = { show: () => ({}), hide: () => {} };
    ns.progress = { syncMarkedQuestionInput: () => {}, updateProgress: () => {} };
    const nav = { finished: 0 };
    ns.navigation = {
        prepareExamFinishNavigation: (ctx) => {
            nav.finished += 1;
            ctx.isFinishingExam = true;
            ctx.finishRequestInFlight = false;
            ctx.hasUnsavedChanges = false;
        },
    };
    const ctx = ns.config.createContext();
    ctx.qTimerContainer = window.document.createElement("div");
    ns.writer.init(ctx);
    ns.draft.init(ctx);
    ns.resync.init(ctx);
    ns.offlineFinish.init(ctx);
    const type = (value) => {
        const area = window.document.querySelector('textarea[name="q_11"]');
        area.value = value;
        area.dispatchEvent(new window.Event("input"));
    };
    const draft = () => JSON.parse(window.sessionStorage.getItem(ctx.draftStorageKey) || "null");
    const panel = () => window.document.getElementById("examOfflineFinish");
    return { window, ns, ctx, posts, nav, type, draft, panel };
}

async function waitFor(predicate, ms) {
    const deadline = Date.now() + (ms || 4000);
    while (!predicate() && Date.now() < deadline) await sleep(10);
    return predicate();
}

const network = () => new TypeError("Failed to fetch");
const finished = (extra) => json(200, Object.assign({ success: true, finished: true, redirect_url: "/result/" }, extra));

test("time-up while offline: inputs lock (still posted), finish retries until it lands, reconnect retries at once", async () => {
    let online = false;
    const env = boot(() => (online ? finished({ offline_synced: true }) : network()));
    try {
        env.type("yazdığım cavab");
        env.ctx.examTimeUp = true;
        env.ns.offlineFinish.start(env.ctx, "time_up", { delayMs: 0 });
        const area = env.window.document.querySelector('textarea[name="q_11"]');
        assert.equal(area.readOnly, true);
        assert.equal(area.disabled, false, "disabled fields are dropped from FormData");
        assert.ok(env.window.document.querySelector(".slides-wrapper").hasAttribute("inert"));
        assert.ok(env.ctx.examForm.classList.contains("exam-form--offline-locked"));
        assert.equal(env.window.EXAM_SUPERVISION_NAVIGATING, true, "supervision must not leave before the flush");
        assert.ok(await waitFor(() => env.posts.length === 1 && !env.ctx.offlineFinish.inFlight));
        assert.equal(env.panel().hidden, false, "panel shows after the first failure");
        assert.equal(env.draft().textAnswers["11"], "yazdığım cavab", "draft persisted on this computer");
        assert.equal(env.ns.offlineFinish.isPending(env.ctx), true);
        // Bağlantı qayıtdı → backoff-u gözləmədən dərhal.
        online = true;
        env.window.dispatchEvent(new env.window.Event("online"));
        assert.ok(await waitFor(() => env.nav.finished === 1, 1500), "finish lands right after reconnect");
        assert.equal(env.posts.length, 2);
        env.posts.forEach((post) => {
            assert.equal(post.action, "finish");
            assert.equal(post.flush, "1");
            assert.equal(post.reason, "time_up");
            assert.equal(post.answer, "yazdığım cavab");
            assert.ok(Number(post.lockedAt) > 0);
        });
        assert.equal(env.draft(), null, "draft cleared only after a successful flush");
    } finally {
        env.window.close();
    }
});

test("«Bitir» with a network error is taken over: panel, retry button, no duplicate parallel finishes", async () => {
    let online = false;
    const env = boot(() => (online ? finished() : network()));
    try {
        env.type("cavab");
        env.ctx.finishRequestInFlight = true;
        const err = await env.ns.draft.sendDraft(env.ctx, "finish").catch((e) => e);
        assert.equal(env.ns.offlineFinish.takeOver(env.ctx, err), true);
        assert.equal(env.panel().hidden, false);
        assert.match(env.panel().querySelector("[data-offline-finish-state]").textContent, /\d/);
        // Bir neçə «İndi yenidən cəhd et» + «online» eyni anda — yolda yalnız BİR sorğu.
        const retry = env.panel().querySelector("[data-offline-finish-retry]");
        retry.click();
        retry.click();
        env.window.dispatchEvent(new env.window.Event("online"));
        await sleep(30);
        assert.equal(env.posts.length, 2, "one original + one retry, never parallel");
        online = true;
        retry.click();
        assert.ok(await waitFor(() => env.nav.finished === 1));
        assert.equal(env.posts[env.posts.length - 1].reason, "finish");
        assert.equal(env.posts[env.posts.length - 1].flush, "1");
    } finally {
        env.window.close();
    }
});

test("a 400 on «Bitir» keeps the old behaviour (no takeover)", async () => {
    const env = boot(() => json(400, { success: false, error: "bad" }));
    try {
        const err = await env.ns.draft.sendDraft(env.ctx, "finish").catch((e) => e);
        assert.equal(err.status, 400);
        assert.equal(env.ns.offlineFinish.takeOver(env.ctx, err), false);
        assert.equal(env.panel().hidden, true);
    } finally {
        env.window.close();
    }
});

test("autosave answered already_finished with unsynced answers → ONE offline flush, then redirect", async () => {
    const env = boot((form) =>
        form.get("offline_flush") === "1"
            ? finished({ already_finished: true, offline_synced: true })
            : finished({ already_finished: true })
    );
    try {
        env.type("son cümlə");
        await env.ns.draft.sendDraft(env.ctx, "autosave", { silent: true });
        assert.equal(env.nav.finished, 0, "no redirect before the flush");
        assert.ok(await waitFor(() => env.nav.finished === 1));
        assert.deepEqual(
            env.posts.map((p) => [p.action, p.flush, p.reason]),
            [
                ["autosave", null, null],
                ["finish", "1", "already_finished"],
            ]
        );
        assert.equal(env.posts[1].answer, "son cümlə");
    } finally {
        env.window.close();
    }
});

test("already_finished without unsynced answers redirects at once (no flush)", async () => {
    const env = boot(() => finished({ already_finished: true }));
    try {
        env.ctx.finishRequestInFlight = true;
        await env.ns.draft.sendDraft(env.ctx, "finish");
        assert.equal(env.nav.finished, 1);
        assert.equal(env.posts.length, 1);
    } finally {
        env.window.close();
    }
});

test("refused flush: server message shown, draft kept, OK leaves", async () => {
    const env = boot(() =>
        finished({ already_finished: true, offline_synced: false, offline_refused: "window_passed", message: "GEC" })
    );
    try {
        env.type("itməsin");
        env.ns.offlineFinish.start(env.ctx, "time_up", { delayMs: 0 });
        assert.ok(await waitFor(() => env.panel().getAttribute("data-mode") === "refused"));
        assert.equal(env.panel().hidden, false);
        assert.equal(env.panel().querySelector("[data-offline-finish-state]").textContent, "GEC");
        assert.equal(env.nav.finished, 0);
        assert.equal(env.draft().textAnswers["11"], "itməsin", "local draft is NOT cleared");
        const ok = env.panel().querySelector("[data-offline-finish-ok]");
        assert.equal(ok.hidden, false);
        ok.click();
        assert.equal(env.nav.finished, 1);
        assert.equal(env.draft().textAnswers["11"], "itməsin");
        assert.equal(env.posts.length, 1);
    } finally {
        env.window.close();
    }
});

test("a 423 (invigilator pause/lock) stops the loop instead of finishing on resume", async () => {
    const env = boot(() => json(423, { success: false, locked: true }));
    try {
        env.ctx.examTimeUp = true;
        env.ns.offlineFinish.start(env.ctx, "time_up", { delayMs: 0 });
        assert.ok(await waitFor(() => !env.ns.offlineFinish.isPending(env.ctx)));
        env.window.dispatchEvent(new env.window.Event("online"));
        await sleep(50);
        assert.equal(env.posts.filter((p) => p.action === "finish").length, 1, "no repeated finish while locked");
        assert.equal(env.panel().hidden, true);
        assert.equal(env.window.EXAM_SUPERVISION_NAVIGATING, false);
    } finally {
        env.window.close();
    }
});

test("a hanging request times out and is treated as a network error", async () => {
    let calls = 0;
    const env = boot(() => {
        calls += 1;
        return calls === 1 ? "hang" : finished();
    });
    const realSetTimeout = env.window.setTimeout.bind(env.window);
    env.window.setTimeout = (fn, ms) => realSetTimeout(fn, ms >= 20000 ? 20 : ms); // 45 s limiti → 20 ms
    try {
        env.ctx.finishRequestInFlight = true;
        const err = await env.ns.draft.sendDraft(env.ctx, "finish").catch((e) => e);
        assert.equal(err.name, "TimeoutError");
        assert.equal(env.ns.offlineFinish.isNetworkError(err), true);
        assert.equal(env.ns.offlineFinish.takeOver(env.ctx, err), true);
        env.panel().querySelector("[data-offline-finish-retry]").click();
        assert.ok(await waitFor(() => env.nav.finished === 1));
    } finally {
        env.window.close();
    }
});

test("extra time granted after time-up cancels the pending finish (page reloads with the draft)", async () => {
    const env = boot(() => network());
    try {
        env.type("davam");
        env.ctx.examTimeUp = true;
        env.ctx.examTimerDeadlineMs = Date.now();
        env.ns.offlineFinish.start(env.ctx, "time_up", { delayMs: 0 });
        assert.ok(await waitFor(() => env.posts.length === 1 && !env.ctx.offlineFinish.inFlight));
        assert.equal(env.ns.timers.applyExtraTime(env.ctx, 600), true);
        assert.equal(env.ctx.isFinishingExam, true, "reload path");
        assert.equal(env.draft().textAnswers["11"], "davam", "draft survives the reload");
        env.window.dispatchEvent(new env.window.Event("online"));
        await sleep(50);
        assert.equal(env.posts.length, 1, "no finish after the grant");
    } finally {
        env.window.close();
    }
});
