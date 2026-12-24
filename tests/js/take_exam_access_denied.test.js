/* 2026-12-24: imtahan gedərkən giriş bağlananda (403) tələbə «internet yoxdur» görürdü və sonsuz təkrar gedirdi.
   İndi: bir CSRF yeniləməsi + bir təkrar, sonra daimi «giriş bağlanıb» sətri; qaralama brauzerdə qalır. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (name) => fs.readFileSync(path.join(ROOT, "apps/exams/static/exams/js/take_exam", name), "utf8");
const SCRIPTS = [
    "config.js", "sync_status.js", "writer.js", "retry.js", "draft.js", "draft_send.js",
    "resync.js", "offline_finish.js", "timers.js", "navigation.js",
];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PAGE = `<!doctype html><html><body>
  <form id="exam-form" data-exam-id="5" data-attempt-id="9" data-exam-type="written" data-autosave-interval-ms="60000">
    <input type="hidden" name="csrfmiddlewaretoken" value="old">
    <input type="hidden" name="autosave_revision" id="autosave-revision-field" value="0">
    <div class="question-slide" data-question-id="11">
      <textarea class="written-answer" name="q_11" data-question-id="11"></textarea>
    </div>
    <p id="exam-sync-status" hidden></p>
    <button type="button" id="exam-sync-reload" hidden></button>
    <button type="button" id="prev-btn"></button><button type="button" id="next-btn"></button>
    <button type="button" id="finish-btn"></button>
  </form>
  <div id="finishConfirmBackdrop"><p id="finishConfirmSummary"></p>
    <button type="button" id="cancelFinishBtn"></button><button type="button" id="confirmFinishBtn"></button></div>
  <div id="examOfflineFinish" hidden><h3 data-offline-finish-title></h3><p data-offline-finish-state></p>
    <button type="button" data-offline-finish-retry></button><button type="button" data-offline-finish-ok hidden></button></div>
  <script id="take-exam-script-data" type="application/json">{"i18n": {"accessDenied": "DENIED", "autosaveOffline": "OFFLINE", "autosaveRecovered": "RECOVERED", "saveError": "SAVE ERROR", "finishAllAnswered": "all", "finishUnansweredCount": "{count}"}}</script>
</body></html>`;

function response(status, body) {
    const isJson = body !== undefined;
    return {
        ok: status >= 200 && status < 300,
        status,
        redirected: false,
        headers: { get: (n) => (n.toLowerCase() === "content-type" ? (isJson ? "application/json" : "text/html") : null) },
        json: () => (isJson ? Promise.resolve(body) : Promise.reject(new Error("not json"))),
    };
}

function boot(script, session) {
    const dom = new JSDOM(PAGE, {
        runScripts: "outside-only",
        url: "http://localhost/exams/x/attempt/9/",
        virtualConsole: new VirtualConsole(),
    });
    const { window } = dom;
    const posts = [];
    const shown = [];
    window.EMSCore = { getCookie: () => null };
    window.EMSSession = session;
    window.fetch = (url, init) => {
        posts.push({
            action: init.body.get("submit_action"),
            token: init.body.get("csrfmiddlewaretoken"),
            header: init.headers["X-CSRFToken"],
            seq: init.body.get("autosave_seq"),
        });
        return sleep(1).then(() => script(posts.length, init.body));
    };
    window.EMSTakeExam = {};
    SCRIPTS.forEach((name) => window.eval(read(name)));
    const ns = window.EMSTakeExam;
    ns.notifications = { show: (message) => shown.push(message), hide: () => {} };
    ns.progress = { syncMarkedQuestionInput() {}, updateProgress() {}, getUnansweredCount: () => 0, isSlideAnswered: () => false };
    ns.navigation.showSlide = () => {};
    ns.navigation.prepareExamFinishNavigation = () => {};
    const ctx = ns.config.createContext();
    ns.writer.init(ctx);
    ns.draft.init(ctx);
    ns.resync.init(ctx);
    ns.syncStatus.init(ctx);
    ns.offlineFinish.init(ctx);
    ns.navigation.init(ctx);
    const area = window.document.querySelector("textarea");
    const type = (value) => {
        area.value = value;
        area.dispatchEvent(new window.Event("input"));
    };
    const el = (id) => window.document.getElementById(id);
    const draft = () => JSON.parse(window.sessionStorage.getItem(ctx.draftStorageKey) || "null");
    const autosave = () => ns.draft.sendDraft(ctx, "autosave", { silent: true }).then(() => null, (err) => err);
    return { window, ns, ctx, posts, shown, type, el, draft, autosave };
}

const session = (token) => {
    const calls = { count: 0 };
    return { calls, refreshToken: () => { calls.count += 1; return Promise.resolve(token); } };
};

test("autosave 403: one token refresh, one retry, then a persistent «access closed» state without re-queuing", async () => {
    const s = session("new");
    const env = boot(() => response(403), s);
    try {
        env.type("cavab");
        await env.autosave();
        assert.equal(s.calls.count, 1);
        assert.deepEqual(env.posts.map((p) => [p.token, p.header, p.seq]), [["old", "old", "1"], ["new", "new", "1"]]);
        assert.equal(env.el("exam-sync-status").textContent, "DENIED");
        assert.equal(env.el("exam-sync-status").hidden, false);
        assert.equal(env.el("exam-sync-reload").hidden, false);
        assert.equal(env.draft().textAnswers["11"], "cavab");

        env.type("cavab davamı"); // yazmağa davam: növbə yoxdur, mətn yenə lokal saxlanılır
        await sleep(450);
        assert.equal(env.draft().textAnswers["11"], "cavab davamı");
        env.window.dispatchEvent(new env.window.Event("offline"));
        assert.equal(env.el("exam-sync-status").textContent, "DENIED");
        await env.autosave();
        assert.equal(env.posts.length, 2);
    } finally {
        env.window.close();
    }
});

test("a rotated CSRF token is repaired by the retry — no message at all", async () => {
    const env = boot((n) => (n === 1 ? response(403) : response(200, { success: true, finished: false, server_revision: 1 })), session("new"));
    try {
        env.type("a");
        assert.equal(await env.autosave(), null);
        assert.equal(env.posts.length, 2);
        assert.equal(env.el("exam-sync-status").hidden, true);
        assert.equal(env.ctx.hasUnsavedChanges, false);
    } finally {
        env.window.close();
    }
});

test("no token (session is over): the request is not repeated and the server's JSON reason is shown", async () => {
    const env = boot(() => response(403, { success: false, error: "Bu imtahan başqa cihazda açılıb." }), session(null));
    try {
        env.type("a");
        await env.autosave();
        assert.equal(env.posts.length, 1);
        assert.equal(env.el("exam-sync-status").textContent, "Bu imtahan başqa cihazda açılıb.");
    } finally {
        env.window.close();
    }
});

test("«Bitir» 403: the dialog closes, the reason stays, and a later accepted save clears it", async () => {
    let open = false;
    const env = boot(() => (open ? response(200, { success: true, finished: false, server_revision: 1 }) : response(403)), session("new"));
    try {
        env.type("a");
        env.el("finish-btn").click();
        env.el("confirmFinishBtn").click();
        await sleep(60);
        assert.equal(env.el("finishConfirmBackdrop").style.display, "none");
        assert.equal(env.el("confirmFinishBtn").disabled, false);
        assert.equal(env.el("exam-sync-status").textContent, "DENIED");
        assert.ok(!env.shown.includes("SAVE ERROR"));

        open = true;
        env.el("confirmFinishBtn").click(); // tam forma göndərişi bloklanmır
        await sleep(60);
        assert.equal(env.ctx.accessDenied, false);
        assert.equal(env.el("exam-sync-status").textContent, "RECOVERED");
    } finally {
        env.window.close();
    }
});

test("network restored: autosave is tried again", async () => {
    let open = false;
    const env = boot(() => (open ? response(200, { success: true, finished: false, server_revision: 1 }) : response(403)), session("new"));
    try {
        env.type("a");
        await env.autosave();
        open = true;
        env.window.document.dispatchEvent(new env.window.Event("ems:network-restored"));
        await sleep(60);
        assert.equal(env.ctx.hasUnsavedChanges, false);
    } finally {
        env.window.close();
    }
});

test("time-up finish refused with 403 names the closed access, not the late submission", async () => {
    const env = boot(() => response(403), session("new"));
    try {
        env.type("a");
        env.ns.offlineFinish.start(env.ctx, "time_up", { delayMs: 0 });
        await sleep(80);
        assert.equal(env.window.document.querySelector("[data-offline-finish-state]").textContent, "DENIED");
        assert.equal(env.draft().textAnswers["11"], "a");
    } finally {
        env.window.close();
    }
});
