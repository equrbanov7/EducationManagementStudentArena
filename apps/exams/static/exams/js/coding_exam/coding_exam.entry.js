import { createCodingExamContext } from './context.js';
import { createCountdown } from './countdown.js?v=20261224-1';
import { bindCodingExamEvents } from './events.js';
import { installApi } from './api.js?v=20261224-1';
import { installPreview } from './preview.js';
import { installRunner } from './runner.js?v=20261220-1';
import { installStateHelpers } from './state.js';
import { createTimeSync, POLL_MS } from './time_sync.js';
import { installUi } from './ui.js';
import { formatTime } from './utils.js';

document.addEventListener("DOMContentLoaded", function () {
    var ctx = createCodingExamContext();
    if (!ctx) {
        return;
    }

    installStateHelpers(ctx);
    installUi(ctx);
    installApi(ctx);
    installPreview(ctx);
    installRunner(ctx);
    bindCodingExamEvents(ctx);

    if (ctx.timerValue && ctx.config.remainingSeconds !== null && ctx.config.remainingSeconds !== undefined) {
        // 2026-12-18 (QA #23): qalan vaxt deadline-dan hesablanır (bax countdown.js) — tik sayılmır.
        var countdown = createCountdown({
            seconds: ctx.config.remainingSeconds,
            onTick: function (remaining) {
                ctx.timerValue.textContent = formatTime(remaining);
                if (ctx.timerNode) {
                    ctx.timerNode.classList.toggle("is-danger", remaining > 0 && remaining <= 60);
                }
                if (ctx.timeWarning) {
                    ctx.timeWarning.maybeShow(remaining);
                }
            },
            onTimeUp: function () {
                ctx.setStatus(ctx.i18n.timeOver || "Time is over");
                timeSync.confirmTimeUp(ctx.submitCode);
            }
        });
        // 2026-12-24: əlavə vaxt / dəyişmiş müddət səhifə yenilənmədən görünür (bax time_sync.js).
        var timeSync = createTimeSync({
            countdown: countdown,
            extraTimeSeconds: ctx.config.extraTimeSeconds,
            isClosed: function () { return !!ctx.isSubmitting; },
            ask: ctx.config.timeUrl ? function () {
                return fetch(ctx.config.timeUrl, { headers: { "X-Requested-With": "XMLHttpRequest" }, cache: "no-store" })
                    .then(function (response) { return response.ok ? response.json() : null; });
            } : null,
            onAdded: function (minutes) {
                var text = (ctx.i18n.timeExtended || "").replace("%(minutes)s", String(minutes));
                if (text) {
                    ctx.setStatus(text);
                    if (window.EMSToast) window.EMSToast.show(text, "success", 8000);
                }
            }
        });
        ctx.applyServerTime = timeSync.apply;
        window.setInterval(timeSync.poll, POLL_MS);
        document.addEventListener("ems:exam-time-extended", function (event) {
            timeSync.apply({ extra_time_seconds: event && event.detail ? event.detail.extraTimeSeconds : "" });
        });
        document.addEventListener("visibilitychange", function () {
            if (!document.hidden) {
                countdown.tick();
                timeSync.poll();
            }
        });
        window.addEventListener("focus", countdown.tick);
        countdown.start();
    }

    if (ctx.languageSelect) {
        ctx.languageSelect.value = ctx.currentQuestion().selectedLanguage || ctx.currentQuestion().language || ctx.config.selectedLanguage;
        ctx.syncBootstrapSelect(ctx.languageSelect);
    }

    // Show a one-time tip about shortcuts so students discover Ctrl+Enter.
    if (ctx.i18n.shortcutHint) {
        ctx.setStatus(ctx.i18n.shortcutHint);
    }

    ctx.syncLanguageToCurrentFile();
    ctx.renderProblem();
    ctx.renderFiles();
    ctx.setEditorForCurrentFile();
    if (ctx.stdinNode) {
        ctx.stdinNode.value = ctx.currentQuestion().stdin || "";
    }
    ctx.updateStdinHint();
    ctx.updateLanguagePreviewVisibility();
});
