/* ═══════════════════════════════════════════════════════════════════════════
   QA 2026-12-19 (G/B7): «Başa düşdüm» düyməsi requestFullscreen() promise-ini vaxt limitsiz gözləyirdi —
   promise heç bitməyəndə (bəzi daxili brauzerlər) spinner dayanmırdı və imtahan açılmırdı.
   İndi ACK_FULLSCREEN_TIMEOUT_MS-dən sonra təsdiq tamamlanır; tam ekran tələbi (force_fullscreen) dəyişmir.

   ƏSL kod (jsdom) — exam_supervision/*.js ES modulları import/export sətirləri atılıb bir skript kimi icra olunur.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const DIR = path.join(ROOT, "apps/exams/static/exams/js/exam_supervision");
const ORDER = ["state", "ui", "trial_notice", "event_capture", "scoring", "api", "intervention", "websocket", "network"];

function bundle() {
    return (
        ORDER.map((name) =>
            fs
                .readFileSync(path.join(DIR, name + ".js"), "utf8")
                .replace(/^import .*;$/gm, "")
                .replace(/^export var ExamSupervision =/m, "var ExamSupervision =")
                .replace(/^export default ExamSupervision;$/m, "")
        ).join("\n;\n") + "\n;window.ExamSupervision = ExamSupervision;"
    );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function load({ requestFullscreen, mobile = false }) {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
        runScripts: "outside-only",
        url: "http://localhost/exams/quiz/attempt/7/",
    });
    const { window } = dom;
    const logged = [];
    window.gettext = (s) => s;
    window.WebSocket = function () {
        return { readyState: 0, close() {} };
    };
    window.fetch = function (url, options) {
        const body = options && options.body ? JSON.parse(options.body) : null;
        if (body && body.event_type) logged.push(body.event_type);
        return Promise.resolve({
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: () => Promise.resolve({ supervision_status: "active", violation_count: 0, max_violations: 3 }),
        });
    };
    window.document.documentElement.requestFullscreen = requestFullscreen;
    window.eval(bundle());
    const ES = window.ExamSupervision;
    // jsdom-da Fullscreen API yoxdur — init-dən əvvəl qabiliyyəti «dəstəklənir» edirik ki,
    // force_fullscreen söndürülməsin (real brauzer kimi).
    const detect = ES._detectCapabilities.bind(ES);
    ES._detectCapabilities = function () {
        const caps = detect() || {};
        caps.fullscreen_supported = true;
        caps.is_mobile = mobile;
        return caps;
    };
    ES.ACK_FULLSCREEN_TIMEOUT_MS = 60;
    ES.init({
        config: { force_fullscreen: true, detect_tab_switch: true, grace_period_seconds: 15 },
        attemptId: 7,
        csrfToken: "t",
        logEndpoint: "/exams/supervision/api/log/7/",
        statusEndpoint: "/exams/supervision/api/status/7/",
        violationCount: 0,
        maxViolations: 3,
        supervised: true,
        supervisionStatus: "active",
    });
    const close = () => {
        ES.destroy();
        window.close();
    };
    return { window, ES, logged, close };
}

test("default timeout is 3 seconds", () => {
    const { ES, close } = load({ requestFullscreen: () => Promise.resolve() });
    try {
        // load() qısaldır — defolt dəyəri mənbədən yoxlayırıq.
        const source = fs.readFileSync(path.join(DIR, "ui.js"), "utf8");
        assert.match(source, /ACK_FULLSCREEN_TIMEOUT_MS: 3000/);
        assert.equal(typeof ES._showAcknowledgment, "function");
    } finally {
        close();
    }
});

test("a fullscreen request that never settles no longer leaves the spinner forever", async () => {
    const { window, ES, close } = load({ requestFullscreen: () => new Promise(() => {}) });
    try {
        const btn = window.document.getElementById("supervision-acknowledge-btn");
        assert.ok(btn);
        btn.onclick();
        assert.equal(btn.disabled, true);
        assert.ok(window.document.getElementById("supervision-acknowledgment"), "overlay still open while waiting");
        await sleep(120);
        assert.equal(window.document.getElementById("supervision-acknowledgment"), null, "overlay removed after timeout");
        assert.equal(ES._acknowledged, true);
        // Tam ekran tələbi dəyişmir — tam ekran yoxdur, adi xəbərdarlıq + güzəşt sayğacı.
        assert.equal(ES.config.force_fullscreen, true);
        assert.notEqual(ES.graceTimer, null);
    } finally {
        close();
    }
});

test("a timeout on mobile does not switch fullscreen enforcement off", async () => {
    const { window, ES, close } = load({ requestFullscreen: () => new Promise(() => {}), mobile: true });
    try {
        window.document.getElementById("supervision-acknowledge-btn").onclick();
        await sleep(120);
        assert.equal(ES._acknowledged, true);
        assert.equal(ES.config.force_fullscreen, true);
        assert.equal(ES._fullscreenDisabledByCapability, false);
    } finally {
        close();
    }
});

test("a rejected request on mobile still disables fullscreen for the session (unchanged)", async () => {
    const { window, ES, close } = load({ requestFullscreen: () => Promise.reject(new Error("denied")), mobile: true });
    try {
        window.document.getElementById("supervision-acknowledge-btn").onclick();
        await sleep(20);
        assert.equal(ES._acknowledged, true);
        assert.equal(ES.config.force_fullscreen, false);
    } finally {
        close();
    }
});

test("a fast fullscreen answer completes once, and the late timer does not run it again", async () => {
    const { window, ES, logged, close } = load({ requestFullscreen: () => Promise.resolve() });
    try {
        window.document.getElementById("supervision-acknowledge-btn").onclick();
        await sleep(20);
        assert.equal(ES._acknowledged, true);
        await sleep(120);
        assert.equal(logged.filter((name) => name === "student_acknowledged").length, 1);
    } finally {
        close();
    }
});
