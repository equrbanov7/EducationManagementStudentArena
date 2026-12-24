import { navigateAway } from './utils.js';

export function installApi(ctx) {
    ctx.requestJson = function requestJson(url, payload) {
        return fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRFToken": ctx.config.csrfToken || "",
                "X-Requested-With": "XMLHttpRequest"
            },
            body: JSON.stringify(payload || {})
        }).then(function (response) {
            return response.json().then(function (body) {
                if (!response.ok) {
                    var error = new Error(body.error || "Request failed");
                    error.payload = body;
                    throw error;
                }
                if (ctx.applyServerTime) ctx.applyServerTime(body); // qalan vaxt / əlavə vaxt (time_sync.js)
                return body;
            });
        });
    };

    // Sahib 2026-12-05: «imtahan atsa, kompu dəyişəsi olsa qaldığı yerdən davam etsin» — kod yalnız serverdə
    // saxlananda başqa kompüterdə bərpa olunur. Əvvəl uğursuz autosave heç vaxt təkrarlanmırdı, sual dəyişəndə
    // isə uğursuz sualın kodu itirdi. İndi hər sualın SON (saxlanmamış) vəziyyəti `pendingSaves`-də snapshot kimi
    // qalır, server təsdiq edənə qədər: şəbəkə qayıdanda (`online`), sual dəyişəndə və hər SAVE_RETRY_MS-də
    // yenidən göndərilir. Eyni sualın yeni redaktəsi köhnə snapshot-u əvəz edir (son yazılan qalib gəlir).
    var SAVE_RETRY_MS = 10000;
    ctx.pendingSaves = {};
    ctx.saveRetryTimer = null;

    ctx.hasPendingSaves = function hasPendingSaves() {
        return Object.keys(ctx.pendingSaves).length > 0;
    };

    function findQuestion(questionId) {
        return (ctx.questionStates || []).find(function (question) {
            return String(question.id) === String(questionId);
        });
    }

    function scheduleRetry() {
        clearTimeout(ctx.saveRetryTimer);
        if (!ctx.hasPendingSaves() || ctx.isSubmitting) return;
        ctx.saveRetryTimer = setTimeout(function () {
            ctx.autosave();
        }, SAVE_RETRY_MS);
    }

    function sendPending(questionId) {
        var payload = ctx.pendingSaves[questionId];
        return ctx.requestJson(ctx.config.autosaveUrl, payload).then(function (body) {
            // Göndərilən müddətdə sual yenidən redaktə olunubsa yeni snapshot qalır.
            if (ctx.pendingSaves[questionId] === payload) {
                delete ctx.pendingSaves[questionId];
            }
            if (body.finished && body.redirect_url) {
                navigateAway(body.redirect_url);
                return body;
            }
            var question = findQuestion(questionId);
            if (question) question.latestSubmission = body.submission || question.latestSubmission;
            return body;
        });
    }

    ctx.autosave = function autosave() {
        if (ctx.isSubmitting) {
            return Promise.resolve();
        }
        if (ctx.hasUnsavedChanges) {
            // Snapshot: `files` canlı massivdir — sonrakı redaktələr göndəriləni dəyişməsin.
            ctx.pendingSaves[ctx.currentQuestion().id] = JSON.parse(JSON.stringify(ctx.collectPayload()));
            ctx.hasUnsavedChanges = false;
        }
        if (!ctx.hasPendingSaves()) {
            return Promise.resolve();
        }
        clearTimeout(ctx.saveRetryTimer);
        ctx.setStatus(ctx.i18n.saving || "Saving...");
        return Promise.all(Object.keys(ctx.pendingSaves).map(sendPending))
            .then(function () {
                ctx.setStatus(ctx.i18n.autoSaved || "Auto-saved");
            })
            .catch(function (error) {
                if (error.payload && error.payload.redirect_url) {
                    navigateAway(error.payload.redirect_url);
                    return;
                }
                ctx.setStatus(error.message || "Save failed");
            })
            .finally(scheduleRetry);
    };

    window.addEventListener("online", function () {
        if (ctx.hasPendingSaves() || ctx.hasUnsavedChanges) ctx.autosave();
    });
}
