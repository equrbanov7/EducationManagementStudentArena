(function (ns, window, document) {
    "use strict";

    // Take-exam yazı yolu (autosave / qaralama / bitir) — draft.js-dən ayrılıb (2026-10-21,
    // modul ölçüsü). Lokal draft, növbə və input bağlamaları draft.js-dədir.

    //: Şəbəkə xətasından sonra autosave-in yenidən cəhd fasiləsi (ms).
    var OFFLINE_RETRY_MS = 5000;

    // Sahib 2026-12-18: sual taymeri bitəndə slide-ın sahələri `disabled` olur. Son saniyədə seçilmiş (hələ
    // göndərilməmiş) cavabın autosave-i o zaman dəyərsiz gedirdi və server (grace daxilində) cavabı SİLİRDİ.
    // Vaxtı bitmiş slide-ın `q_*` dəyəri autosave-ə yenə daxil edilir; grace keçibsə server onu atır və
    // `skipped_questions` ilə bildirir (bax applySkipped).
    function expiredSlideField(field) {
        return Boolean(field.closest && field.closest('.question-slide[data-time-expired="true"]'));
    }

    function appendFieldToFormData(formData, field, includeExpired) {
        if (!field || !field.name) {
            return;
        }
        if (field.disabled && !(includeExpired && expiredSlideField(field))) {
            return;
        }

        if (field.type === "file") {
            Array.from(field.files || []).forEach(function (file) {
                formData.append(field.name, file);
            });
            return;
        }

        if ((field.type === "checkbox" || field.type === "radio") && !field.checked) {
            return;
        }

        formData.append(field.name, field.value);
    }

    function appendFieldsByName(ctx, formData, fieldName, includeExpired) {
        Array.from(ctx.examForm.elements).forEach(function (field) {
            if (field.name === fieldName) {
                appendFieldToFormData(formData, field, includeExpired);
            }
        });
    }

    function buildDraftFormData(ctx, action) {
        ns.progress.syncMarkedQuestionInput(ctx);
        ns.config.refreshFormCsrfToken(ctx);
        if (action !== "autosave") {
            var fullFormData = new FormData(ctx.examForm);
            if (ctx.markedQuestionIdsField) {
                fullFormData.set("marked_question_ids", ctx.markedQuestionIdsField.value);
            }
            fullFormData.set("csrfmiddlewaretoken", ns.config.getCsrfToken(ctx));
            fullFormData.append("submit_action", action);
            if (ns.writer) ns.writer.stamp(ctx, fullFormData);
            return fullFormData;
        }

        var formData = new FormData();
        formData.append("csrfmiddlewaretoken", ns.config.getCsrfToken(ctx));
        appendFieldsByName(ctx, formData, "return_to");
        appendFieldsByName(ctx, formData, "next");
        appendFieldsByName(ctx, formData, "from_section");
        appendFieldsByName(ctx, formData, "assigned_type");
        formData.append("submit_action", action);
        if (ctx.markedQuestionIdsField) {
            formData.append("marked_question_ids", ctx.markedQuestionIdsField.value);
        }
        // EXAM-P1-06: OCC — cari bildiyimiz server revision-u göndər.
        if (ctx.autosaveRevisionField) {
            formData.append("autosave_revision", ctx.autosaveRevisionField.value || "0");
        }
        if (ns.writer) ns.writer.stamp(ctx, formData);

        ctx.dirtyQuestionIds.forEach(function (questionId) {
            formData.append("changed_questions[]", questionId);
            appendFieldsByName(ctx, formData, "q_" + questionId, true);
            if (ctx.autoSaveBinaryUploadsEnabled) {
                // Sahib 2026-12-05 (kompüter dəyişəndə fayl/rəsm itməsin): fayllar YALNIZ seçimi dəyişən suala
                // göndərilir — server göndərilməyən faylı silmir, hər mətn autosave-i onları təkrar yükləmir.
                // Rəsm sahələri isə həmişə: `paint_enabled` olmasa server rəsmi silir.
                if (ctx.binaryDirtyQuestionIds.has(String(questionId))) {
                    appendFieldsByName(ctx, formData, "file_" + questionId + "[]");
                }
                appendFieldsByName(ctx, formData, "paint_enabled_" + questionId);
                appendFieldsByName(ctx, formData, "paint_clear_" + questionId);
                appendFieldsByName(ctx, formData, "paint_data_" + questionId);
            }
        });

        return formData;
    }

    function noop() {}

    // Sahib 2026-12-05: sorğular vaxt limiti ilə (offline_finish.js) — modul yoxdursa adi fetch.
    function send(url, init, action) {
        return ns.offlineFinish ? ns.offlineFinish.timedFetch(url, init, action) : fetch(url, init);
    }

    // 2026-12-24: 403 — əvvəl BİR dəfə CSRF tokenini yenilə (core/session_keepalive.js) və EYNİ sorğunu təkrar et
    // (rədd edilən sorğu heç nə yazmayıb). Token alınmırsa və ya yenə 403-dürsə çağıran «giriş bağlanıb» göstərir.
    function sendWithTokenRetry(url, init, action) {
        return send(url, init, action).then(function (res) {
            var session = window.EMSSession;
            if (res.status !== 403 || !session || typeof session.refreshToken !== "function") {
                return res;
            }
            return Promise.resolve(session.refreshToken()).then(null, noop).then(function (token) {
                if (!token) return res;
                init.body.set("csrfmiddlewaretoken", token);
                init.headers["X-CSRFToken"] = token;
                return send(url, init, action);
            });
        });
    }

    // Serverin 403 səbəbi yalnız JSON cavabda oxunur (PermissionDenied HTML səhifə də ola bilər).
    function deniedError(res) {
        var failure = new Error("access_denied");
        failure.status = 403;
        if ((res.headers.get("content-type") || "").indexOf("application/json") === -1) {
            return Promise.reject(failure);
        }
        return res.json().then(null, noop).then(function (data) {
            failure.reason = data && typeof data.error === "string" && /\s/.test(data.error) ? data.error : "";
            throw failure;
        });
    }

    function track(ctx, request) {
        var tracked = request.then(noop, noop).then(function () {
            if (ctx.saveInFlight === tracked) ctx.saveInFlight = null;
        });
        ctx.saveInFlight = tracked;
        return tracked;
    }

    function allQuestionIds() {
        return Array.prototype.map.call(document.querySelectorAll(".question-slide[data-question-id]"), function (slide) {
            return String(slide.dataset.questionId);
        });
    }

    var sendApi = {
        // Bütün yazılar (autosave / qaralama / bitir) TƏK növbədən keçir: eyni tabın iki sorğusu eyni
        // base revision ilə paralel getmir (2026-10-21 — «Qaralama saxla»/«Bitir» fonda gedən autosave
        // ilə toqquşub özünə «başqa tab» 409-u alırdı). Qaralama/bitir yolda olan yazını gözləyir,
        // formanı ondan SONRA (yeni revision ilə) qurur.
        sendDraft: function (ctx, action, options) {
            var effectiveAction = action || "autosave";
            var effectiveOptions = options || {};
            if (ctx.autosaveConflict) {
                if (effectiveAction !== "autosave" && ns.resync && !ctx.secondTabBlocked) {
                    // Bloklu tabda «Bitir»/«Qaralama» — səbəbi və «Səhifəni yenilə» düyməsini yenidən göstər.
                    ns.resync.block(ctx, ctx.conflictQuestionIds);
                }
                return Promise.reject(new Error("autosave_conflict"));
            }
            if (effectiveAction === "autosave" && (ctx.finishRequestInFlight || ctx.fullSaveQueued)) {
                return Promise.resolve(null);
            }
            if (effectiveAction === "autosave" && (!ctx.hasUnsavedChanges || ctx.accessDenied)) {
                return Promise.resolve(null);
            }
            if (effectiveAction === "autosave" && (ctx.autoSaveRequestInFlight || ctx.saveInFlight || ns.retry.remaining(ctx))) {
                ns.draft.queueAutoSave(ctx, ctx.autoSaveRequestInFlight || ctx.saveInFlight ? undefined : ns.retry.remaining(ctx));
                return Promise.resolve(null);
            }
            if (effectiveAction !== "autosave" && ctx.saveInFlight) {
                ctx.fullSaveQueued = (ctx.fullSaveQueued || 0) + 1;
                return ctx.saveInFlight.then(noop, noop).then(function () {
                    ctx.fullSaveQueued -= 1;
                    return ns.draft.sendDraft(ctx, effectiveAction, effectiveOptions);
                });
            }

            var request = ns.draft.performSend(ctx, effectiveAction, effectiveOptions);
            var tracked = track(ctx, request);
            return request.then(function (result) {
                if (!result || !result.resync) {
                    return result;
                }
                return tracked.then(function () {
                    return ns.draft.afterResync(ctx, effectiveAction, effectiveOptions, result.resync);
                });
            });
        },

        afterResync: function (ctx, action, options, outcome) {
            if (outcome.finished) {
                // 2026-12-05: cəhd bağlanıb, bu tabda isə serverə çatmamış cavab var → əvvəl oflayn-bitirmə.
                var offline = ns.offlineFinish;
                if (offline && !(options && options.offlineFlush) && ctx.hasUnsavedChanges && offline.flushBeforeLeave(ctx)) {
                    return null;
                }
                ns.draft.clearLocalDraft(ctx);
                ns.navigation.prepareExamFinishNavigation(ctx);
                if (outcome.redirectUrl) window.location.href = outcome.redirectUrl;
                return null;
            }
            if (outcome.offline) {
                // Sinxron alınmadı — cavablar draft-dadır, autosave adi qaydada yenidən sınayır.
                ctx.hasUnsavedChanges = true;
                ns.draft.persistLocalDraft(ctx);
                if (action === "autosave") ns.draft.queueAutoSave(ctx);
                throw new Error("Draft save failed");
            }
            if (outcome.block) {
                // Əvvəlcə başqa tabın toxunmadığı (təhlükəsiz) cavabları göndər, sonra blokla.
                // (konfliktli suallar merge-də dirty-dən çıxarılıb — onlar göndərilmir).
                var flush = Promise.resolve(null);
                if (ctx.hasUnsavedChanges && !ctx.blockFlushDone) {
                    ctx.blockFlushDone = true;
                    flush = ns.draft.performSend(ctx, "autosave", { silent: true });
                    track(ctx, flush);
                }
                return flush.then(noop, noop).then(function () {
                    ns.resync.block(ctx, outcome.conflicts);
                    throw new Error("autosave_conflict");
                });
            }
            if (action === "autosave" && !ctx.hasUnsavedChanges) {
                return null;
            }
            return ns.draft.sendDraft(ctx, action, options);
        },

        // Sahib 2026-12-18: server sual taymeri bitdiyi üçün yazını ATIBSA (`skipped_questions`) — həmin sual
        // serverdə SAXLANMIŞ dəyərə qaytarılır və tələbəyə görünən mesaj çıxır (əvvəl: səssiz «saxlanıldı»).
        applySkipped: function (ctx, data) {
            var skipped = data && Array.isArray(data.skipped_questions) ? data.skipped_questions : [];
            if (!skipped.length) {
                return [];
            }
            var ids = [];
            skipped.forEach(function (item) {
                if (!item || item.id === undefined || item.id === null) return;
                var key = String(item.id);
                var saved = item.saved === undefined || item.saved === null ? "" : String(item.saved);
                ids.push(key);
                if (ns.resync && ns.resync.applyValue) {
                    ns.resync.applyValue(key, saved);
                    ctx.syncedValues = ctx.syncedValues || {};
                    ctx.syncedValues[key] = saved;
                    if (ctx.maybeAppliedValues) delete ctx.maybeAppliedValues[key];
                }
                ctx.dirtyQuestionIds.delete(key);
                var slide = document.querySelector('.question-slide[data-question-id="' + key + '"]');
                if (slide) slide.setAttribute("data-answer-reverted", "1");
            });
            // Lokal qaralama da saxlanmış dəyərə qayıtsın — yenidən yükləmə atılmış seçimi geri gətirməsin.
            if (ns.draft.persistLocalDraft) ns.draft.persistLocalDraft(ctx);
            if (ns.progress && ns.progress.updateProgress) ns.progress.updateProgress(ctx);
            if (ns.notifications && data.skipped_message) {
                ns.notifications.show(data.skipped_message, "error", 10000);
            }
            return ids;
        },

        performSend: function (ctx, effectiveAction, effectiveOptions) {
            var sentRevision = ctx.answerRevision;
            var hadUnsynced = Boolean(ctx.hasUnsavedChanges);
            var sentDirtyQuestionIds = effectiveAction === "autosave" ? new Set(ctx.dirtyQuestionIds) : new Set();
            var formData = buildDraftFormData(ctx, effectiveAction);
            if (ns.offlineFinish) ns.offlineFinish.decorate(formData, effectiveOptions);
            var sentValues = ns.resync
                ? ns.resync.snapshot(effectiveAction === "autosave" ? Array.from(sentDirtyQuestionIds) : allQuestionIds())
                : {};

            if (effectiveAction === "autosave") {
                ctx.autoSaveRequestInFlight = true;
            }

            var notification = null;
            if (effectiveAction === "autosave" && !effectiveOptions.silent) {
                notification = ns.notifications.show(ctx.i18n.autosaveSaving, "info");
            }

            return sendWithTokenRetry(window.location.href, {
                method: "POST",
                headers: {
                    "X-Requested-With": "XMLHttpRequest",
                    "X-CSRFToken": ns.config.getCsrfToken(ctx)
                },
                body: formData
            }, effectiveAction)
                .then(function (res) {
                    ns.retry.noteResponse(ctx, res);
                    // EXAM-P1-06: OCC konflikti — başqa tab daha yeni yazıb.
                    if (res.status === 409) {
                        return res.json().then(function (data) {
                            if (notification) {
                                ns.notifications.hide(notification);
                            }
                            if (data.error === "question_timer_not_started") {
                                return ns.timers.handleTimerNotStarted(ctx, data, effectiveAction, effectiveOptions);
                            }
                            if (ns.resync) ns.resync.unconfirmed(ctx, sentValues);
                            if (!ns.resync) {
                                throw new Error("autosave_conflict");
                            }
                            // 2026-10-21 (sahib): zal imtahanında başqa tab yazırsa bu tab tam bloklanır (birləşmə yox).
                            if (ctx.isCenterExam && data.reason === "foreign_writer") {
                                ns.resync.blockSecondTab(ctx);
                                throw new Error("autosave_conflict");
                            }
                            // 2026-10-21: donmaq yerinə serverlə sinxronlaş (bax resync.js).
                            return ns.resync.reconcile(ctx, effectiveAction, data).then(function (outcome) {
                                return { resync: outcome };
                            });
                        });
                    }
                    if (res.status === 403) return deniedError(res);
                    if (!res.ok) {
                        var failure = new Error("Draft save failed");
                        failure.status = res.status;
                        throw failure;
                    }
                    var contentType = res.headers.get("content-type") || "";
                    if (contentType.indexOf("application/json") === -1) {
                        ns.draft.persistLocalDraft(ctx);
                        if (res.redirected && res.url) {
                            ns.navigation.prepareExamFinishNavigation(ctx);
                            window.location.href = res.url;
                        }
                        throw new Error("Unexpected non-JSON response");
                    }
                    return res.json();
                })
                .then(function (data) {
                    if (data && data.resync) {
                        if (notification) ns.notifications.hide(notification);
                        return data;
                    }
                    // 2026-12-05: «artıq bitib» + serverə çatmamış cavablar / oflayn-bitirmənin rəddi (offline_finish.js).
                    if (data && data.finished && ns.offlineFinish &&
                            ns.offlineFinish.interceptFinished(ctx, data, effectiveOptions, hadUnsynced)) {
                        if (notification) ns.notifications.hide(notification);
                        return data;
                    }
                    // EXAM-P1-06: serverin yeni revision-unu qəbul et (növbəti OCC üçün).
                    if (ctx.autosaveRevisionField && typeof data.server_revision !== "undefined") {
                        ctx.autosaveRevisionField.value = String(data.server_revision);
                    }
                    // Sahib 2026-11-17: nəzarətçinin verdiyi əlavə vaxt (cəm) — WS/status sorğusu olmasa da çatır.
                    if (data && data.extra_time_seconds !== undefined && ns.timers && ns.timers.applyExtraTime) {
                        ns.timers.applyExtraTime(ctx, data.extra_time_seconds);
                    }
                    if (ns.resync) ns.resync.confirm(ctx, sentValues);
                    ns.draft.applySkipped(ctx, data);
                    // QA #22: serverin qalan vaxtı ilə imtahan taymerini düzəlt (müddət dəyişib / saat sürüşüb).
                    if (data.remaining_seconds !== undefined && ns.timers && ns.timers.syncExamDeadline) {
                        ns.timers.syncExamDeadline(ctx, data.remaining_seconds);
                    }
                    if (sentRevision === ctx.answerRevision) {
                        if (effectiveAction === "autosave" && !ctx.autoSaveBinaryUploadsEnabled) {
                            sentDirtyQuestionIds.forEach(function (questionId) {
                                var normalizedQuestionId = String(questionId);
                                if (!ctx.binaryDirtyQuestionIds.has(normalizedQuestionId)) {
                                    ctx.dirtyQuestionIds.delete(normalizedQuestionId);
                                }
                            });
                            ctx.hasUnsavedChanges = ctx.dirtyQuestionIds.size > 0 || ctx.binaryDirtyQuestionIds.size > 0;
                            if (ctx.hasUnsavedChanges) {
                                ns.draft.persistLocalDraft(ctx);
                            } else {
                                ns.draft.clearLocalDraft(ctx);
                            }
                        } else {
                            ctx.hasUnsavedChanges = false;
                            ctx.dirtyQuestionIds.clear();
                            ctx.binaryDirtyQuestionIds.clear();
                            ns.draft.clearLocalDraft(ctx);
                        }
                    } else {
                        ctx.hasUnsavedChanges = true;
                        ns.draft.persistLocalDraft(ctx);
                        ns.draft.queueAutoSave(ctx);
                    }

                    if (notification) {
                        ns.notifications.hide(notification);
                    }
                    if (effectiveAction === "autosave" && !effectiveOptions.silent) {
                        ns.notifications.show(ctx.i18n.autosaveSaved, "success", 2000);
                    }

                    if (data.finished && data.redirect_url) {
                        localStorage.removeItem(ctx.storageKey);
                        localStorage.removeItem(ctx.markedStorageKey);
                        ns.draft.clearLocalDraft(ctx);
                        ns.navigation.prepareExamFinishNavigation(ctx);
                        window.location.href = data.redirect_url;
                        return undefined;
                    }

                    if (effectiveAction === "save_draft") {
                        var originalText = ctx.saveDraftBtn.innerHTML;
                        ctx.saveDraftBtn.innerHTML = '<i class="fas fa-check"></i> ' + ctx.i18n.draftSaved;
                        ctx.saveDraftBtn.disabled = true;
                        setTimeout(function () {
                            ctx.saveDraftBtn.innerHTML = originalText;
                            ctx.saveDraftBtn.disabled = false;
                        }, 2000);
                    }

                    return data;
                })
                .catch(function (err) {
                    if (notification) {
                        ns.notifications.hide(notification);
                    }
                    // EXAM-P1-06: OCC konflikti artıq öz mesajını göstərib —
                    // saveError göstərmə və auto-retry queue etmə (stale overwrite
                    // qarşısı; istifadəçi səhifəni yeniləyib davam etməlidir).
                    if (err && (err.message === "autosave_conflict" || err.message === "question_timer_sync_required")) {
                        throw err;
                    }
                    // Cavab gəlmədi — server yazmış ola bilər (resync bunu «bizimki» sayır).
                    if (ns.resync) ns.resync.unconfirmed(ctx, sentValues);
                    ctx.hasUnsavedChanges = true;
                    ns.draft.persistLocalDraft(ctx);
                    // 403 — giriş bağlanıb (imtahan deaktivdir, tələbə çıxarılıb, sessiya bitib): avtomatik təkrar yoxdur.
                    var denied = Boolean(err && err.status === 403);
                    if (denied) ctx.accessDenied = true;
                    if (ns.syncStatus) ns.syncStatus.failed(ctx, err);

                    if (effectiveAction === "autosave") {
                        // 2026-11-20: şəbəkə xətası (fetch düşdü) → 30 s-lik adi fasilə yox, tez-tez yoxla ki,
                        // bağlantı qayıdan kimi cavablar serverə çatsın (oflayn sorğu dərhal düşür, yük yoxdur).
                        var offline = ns.offlineFinish ? ns.offlineFinish.isNetworkError(err) : err && err.name === "TypeError";
                        ns.draft.queueAutoSave(ctx, offline ? OFFLINE_RETRY_MS : undefined);
                    }

                    if (!effectiveOptions.silent || effectiveAction === "save_draft") {
                        if (denied && ctx.i18n.accessDenied) {
                            ns.notifications.show(err.reason || ctx.i18n.accessDenied, "error", 10000);
                        } else {
                            ns.notifications.show(ctx.i18n.saveError, "error", 3000);
                        }
                    }

                    if (effectiveAction === "save_draft") {
                        alert(ctx.i18n.saveErrorRetry);
                    }
                    throw err;
                })
                .finally(function () {
                    if (effectiveAction === "autosave") {
                        ctx.autoSaveRequestInFlight = false;
                        if (!ctx.autosaveConflict && ctx.hasUnsavedChanges) {
                            ns.draft.queueAutoSave(ctx);
                        }
                    }
                });
        }
    };

    Object.keys(sendApi).forEach(function (name) {
        ns.draft[name] = sendApi[name];
    });
})(window.EMSTakeExam = window.EMSTakeExam || {}, window, document);
