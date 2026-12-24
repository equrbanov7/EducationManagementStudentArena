(function (ns, window, document) {
    "use strict";

    // 2026-12-18 (QA #20): vaxtı bitmiş slide `disabled` ilə YOX, `inert` + readOnly ilə kilidlənir
    // (offline_finish.lockInputs kimi). `disabled` sahə FormData-ya düşmür — son saniyədə seçilmiş, hələ
    // göndərilməmiş cavab autosave/«bitir» sorğusuna dəyərsiz gedir və server (grace daxilində) saxlanmış
    // cavabı / rəsmi SİLİRDİ; son sualda isə avtomatik təhvil cavabı ümumiyyətlə daşımırdı.
    function disableSlideInputs(slideElement) {
        slideElement.setAttribute("inert", "");
        slideElement.classList.add("question-slide--time-expired");
        slideElement.querySelectorAll("textarea").forEach(function (field) {
            field.readOnly = true;
        });
        var active = document.activeElement;
        if (active && slideElement.contains(active) && typeof active.blur === "function") {
            active.blur();
        }
    }

    // Server çatdırması gözlənən (hələ gövdəsi gəlməmiş) vaxtlı sual: geri sayım YALNIZ server
    // «sual göstərildi»ni təsdiqləyəndən sonra başlayır (QA #21).
    function awaitsServerDelivery(slideElement) {
        return slideElement.getAttribute("data-server-delivery") === "1";
    }

    function runQuestionCountdown(ctx, slideElement) {
        ctx.questionTimerTick = function () {
            var secondsLeft = syncQuestionTimerState(ctx);
            ctx.qTimerValue.textContent = ns.config.formatTime(secondsLeft);
            ctx.qTimerContainer.classList.toggle("danger", secondsLeft > 0 && secondsLeft <= 10);

            if (secondsLeft <= 0) {
                handleQuestionTimerExpiry(ctx, slideElement);
            }
        };

        ctx.questionTimerTick();
        if (ctx.questionTimerSlide) {
            ctx.questionTimerInterval = setInterval(ctx.questionTimerTick, 1000);
        }
    }

    function syncQuestionTimerState(ctx) {
        if (!ctx.questionTimerSlide || !ctx.questionTimerDeadlineMs) {
            return 0;
        }

        var secondsLeft = ns.config.getSecondsUntil(ctx.questionTimerDeadlineMs);
        ctx.questionTimerSlide.setAttribute("data-time-limit", String(secondsLeft));
        return secondsLeft;
    }

    // 2026-11-20 → Sahib 2026-12-05: vaxt bitəndə bağlantı yox idisə avtomatik təhvil itirdi (əvvəl 5×3 s).
    // İndi cavab sahələri dərhal kilidlənir, qaralama yazılır və TAM «bitir» `offline_flush=1` ilə tab açıq
    // qaldıqca yenidən göndərilir (offline_finish.js). Modul yoxdursa (köhnə keş) — bir dəfəlik adi təhvil.
    var TIME_UP_SEND_DELAY_MS = 1500;
    // Şəbəkə gecikməsi / yuvarlaqlaşdırma taymeri «titrətməsin»: yalnız bundan böyük fərq düzəldilir.
    var EXAM_DRIFT_TOLERANCE_MS = 5000;
    var EXAM_RESYNC_MIN_SECONDS = 5;

    // reason: "time_up" — imtahanın ÜMUMİ taymeri 00:00 (server deadline-ı hələ gəlməyibsə cəhdi bağlamır, əlavə vaxt
    // bildirir); "question_time_up" — bütün sualların vaxtı bitib, imtahan adi qaydada bağlanır (rəy 2026-12-05).
    function sendTimeUpFinish(ctx, delayMs, reason) {
        if (ns.offlineFinish) {
            ns.offlineFinish.start(ctx, reason || "time_up", { delayMs: delayMs });
            return;
        }
        setTimeout(function () {
            if (ctx.isFinishingExam) return;
            ctx.finishRequestInFlight = true;
            ns.draft.sendDraft(ctx, "finish").catch(function () {
                ctx.finishRequestInFlight = false;
            });
        }, delayMs);
    }

    function isOpenSlide(slide) {
        return slide.getAttribute("data-time-expired") !== "true";
    }

    // Vaxtı bitməmiş ilk sual (əvvəlcə cavabsız olan); heç biri qalmayıbsa ``-1``.
    function firstOpenSlide(ctx) {
        var slides = Array.from(ctx.slides || []);
        var unanswered = slides.findIndex(function (slide) {
            return isOpenSlide(slide) && !ns.progress.isSlideAnswered(slide);
        });
        return unanswered >= 0 ? unanswered : slides.findIndex(isOpenSlide);
    }

    function handleQuestionTimerExpiry(ctx, slideElement) {
        ns.timers.stopQuestionTimer(ctx);
        slideElement.setAttribute("data-time-limit", "0");
        slideElement.setAttribute("data-time-expired", "true");
        ctx.qTimerContainer.style.display = "flex";
        ctx.qTimerValue.textContent = "00:00";
        ctx.qTimerContainer.classList.add("danger");
        disableSlideInputs(slideElement);

        // Sahib 2026-12-24: «əvvəl soruşsun, sonra bitsin» — vaxtı qalan sual varkən imtahan özü təhvil verilmir (əvvəl
        // son suala baxıb geri qayıdan tələbə ora ikinci dəfə keçən kimi imtahan təsdiqsiz bağlanırdı).
        var next = Array.from(ctx.slides || []).findIndex(function (slide, index) {
            return index > ctx.currentIndex && isOpenSlide(slide);
        });
        var open = firstOpenSlide(ctx);
        if (next >= 0) {
            ns.navigation.showSlide(ctx, next);
        } else if (open >= 0) {
            ns.navigation.askTimeUpFinish(ctx, open);
        } else {
            ns.progress.syncMarkedQuestionInput(ctx);
            ns.config.refreshFormCsrfToken(ctx);
            ns.draft.persistLocalDraft(ctx);
            sendTimeUpFinish(ctx, 0, "question_time_up");
        }
        ns.progress.updateProgress(ctx);
    }

    // 2026-10-08 (strict delivery, offline dayanıqlıq): yer tutucu slide-ın gövdəsi şəbəkə
    // xətası/5xx səbəbindən gəlmədisə, slide hələ açıq ikən artan fasilə ilə (1→2→4…15 s)
    // yenidən istənir. Server tərəfi idempotentdir — İLK başlanğıc anı saxlanılır.
    function scheduleDeliveryRetry(ctx, slideElement) {
        if (!slideElement || slideElement.getAttribute("data-server-delivery") !== "1") {
            return;
        }
        var attempt = parseInt(slideElement.getAttribute("data-delivery-retry") || "0", 10) + 1;
        slideElement.setAttribute("data-delivery-retry", String(attempt));
        var delayMs = Math.min(15000, 1000 * Math.pow(2, Math.min(attempt - 1, 4)));
        setTimeout(function () {
            if (ctx.questionTimerSlide === slideElement && slideElement.getAttribute("data-server-delivery") === "1") {
                ns.timers.syncQuestionTimerWithServer(ctx, slideElement);
            }
        }, delayMs);
    }

    function refreshVisibleTimers(ctx) {
        if (!document.hidden) {
            if (typeof ctx.questionTimerTick === "function") {
                ctx.questionTimerTick();
            }
            if (typeof ctx.examTimerTick === "function") {
                ctx.examTimerTick();
            }
        }
    }

    ns.timers = {
        initTimeWarning: function (ctx) {
            ctx.examTimeWarning = window.ExamTimeWarning
                ? window.ExamTimeWarning.init({
                    storageKey: ctx.timeWarningStorageKey,
                    thresholdSeconds: 300,
                    autoCloseMs: 5000
                })
                : null;
        },

        stopQuestionTimer: function (ctx) {
            syncQuestionTimerState(ctx);

            if (ctx.questionTimerInterval) {
                clearInterval(ctx.questionTimerInterval);
            }

            ctx.questionTimerInterval = null;
            ctx.questionTimerTick = null;
            ctx.questionTimerSlide = null;
            ctx.questionTimerDeadlineMs = null;
            ctx.qTimerContainer.classList.remove("danger");
        },

        // EXAM-P1-04 strict delivery: server-dən gələn təhlükəsiz sual gövdəsini
        // yer tutucuya inject et və dinamik input/mark düymələrini yenidən bağla.
        injectServerDeliveredBody: function (ctx, slideElement, html) {
            if (!html || !slideElement || slideElement.getAttribute("data-server-delivery") !== "1") {
                return;
            }
            slideElement.innerHTML = html;
            slideElement.setAttribute("data-server-delivery", "hydrated");

            if (ns.draft && typeof ns.draft.bindAnswerInputs === "function") {
                ns.draft.bindAnswerInputs(ctx, slideElement);
            }
            // 2026-10-08: yazılı sualın cavab sahəsi — mövcud faylların sayı (progress) və
            // rəsm kartı (paint_answer.js) inject olunan gövdə üçün də qoşulur.
            slideElement.querySelectorAll(".file-preview-area").forEach(function (container) {
                container.dataset.existingFileCount = String(container.querySelectorAll(".file-preview-item").length);
            });
            if (window.EMSPaintAnswer && typeof window.EMSPaintAnswer.initWithin === "function") {
                window.EMSPaintAnswer.initWithin(slideElement);
            }
            if (ns.mediaGuard && slideElement.classList.contains("active")) {
                ns.mediaGuard.guard(slideElement);
            }

            var markButton = slideElement.querySelector("[data-mark-question]");
            if (markButton) {
                var questionId = String(markButton.dataset.questionId || "");
                var isMarked = ctx.markedQuestionIds && ctx.markedQuestionIds.has(questionId);
                markButton.classList.toggle("is-marked", !!isMarked);
                markButton.setAttribute("aria-pressed", isMarked ? "true" : "false");
                var icon = markButton.querySelector("i");
                var label = markButton.querySelector("[data-mark-label]");
                if (icon) { icon.className = isMarked ? "fas fa-bookmark" : "far fa-bookmark"; }
                if (label) { label.textContent = isMarked ? ctx.i18n.marked : ctx.i18n.mark; }
                markButton.addEventListener("click", function () {
                    ns.progress.toggleMarkedQuestion(ctx, markButton.dataset.questionId);
                });
            }

            ns.progress.updateProgress(ctx);
        },

        // EXAM-P1-04: serverə "sual göstərildi" siqnalı — server İLK göstərilməni
        // qeyd edir və countdown-un SERVER qalığını qaytarır; local deadline onunla
        // əvəzlənir (devtools ilə uzatma, reload-da sıfırlanma aradan qalxır).
        syncQuestionTimerWithServer: function (ctx, slideElement) {
            // 2026-10-21: bloklu ikinci tab serverdə heç nə yazmır (sual taymerini də başlatmır).
            if (!ctx.questionSeenUrl || !window.fetch || ctx.secondTabBlocked) {
                return Promise.resolve(null);
            }
            var questionId = slideElement ? slideElement.getAttribute("data-question-id") : "";
            if (!questionId) {
                return Promise.resolve(null);
            }
            var formData = new FormData();
            formData.append("question_id", questionId);
            formData.append("csrfmiddlewaretoken", ns.config.getCsrfToken(ctx));
            return fetch(ctx.questionSeenUrl, {
                method: "POST",
                body: formData,
                credentials: "same-origin"
            })
                .then(function (res) {
                    if (!res.ok && (res.status === 0 || res.status >= 500)) {
                        throw new Error("question_seen_unavailable");
                    }
                    return res.ok ? res.json() : null;
                })
                .then(function (data) {
                    if (!data || !data.success) {
                        // 423 (nəzarətçi pauzası) / 409 / 4xx: server sualı BAŞLATMAYIB və gövdəni verməyib —
                        // lokal sayım da başlamır; slide açıq qaldıqca yenidən soruşulur (QA #21).
                        if (awaitsServerDelivery(slideElement)) {
                            scheduleDeliveryRetry(ctx, slideElement);
                        }
                        return data;
                    }
                    slideElement.removeAttribute("data-delivery-retry");
                    // Strict delivery: təhlükəsiz gövdəni yer tutucuya inject et
                    // (slide görünür olmasa da — məzmun bir dəfə hidrat olunsun).
                    if (data.html) {
                        ns.timers.injectServerDeliveredBody(ctx, slideElement, data.html);
                    }
                    // Slide bu arada dəyişibsə köhnə countdown-u tətbiq etmə.
                    if (ctx.questionTimerSlide !== slideElement) {
                        return data;
                    }
                    var hasRemaining = data.remaining_seconds !== null && data.remaining_seconds !== undefined;
                    if (!hasRemaining) {
                        if (!ctx.questionTimerDeadlineMs) {
                            // Gözləyən sual üçün server qalıq vermədi — səhifədəki limitlə başla.
                            var fallback = parseInt(slideElement.getAttribute("data-time-limit"), 10) || 0;
                            if (fallback > 0) {
                                ctx.questionTimerDeadlineMs = Date.now() + (fallback * 1000);
                                runQuestionCountdown(ctx, slideElement);
                            } else {
                                ctx.qTimerContainer.style.display = "none";
                            }
                        }
                        return data;
                    }
                    var wasPending = !ctx.questionTimerDeadlineMs;
                    ctx.questionTimerDeadlineMs = Date.now() + (data.remaining_seconds * 1000);
                    if (wasPending) {
                        runQuestionCountdown(ctx, slideElement);
                    } else if (typeof ctx.questionTimerTick === "function") {
                        ctx.questionTimerTick();
                    }
                    return data;
                })
                .catch(function () {
                    // Şəbəkə xətasında local countdown davam edir (geriyə-uyğun).
                    scheduleDeliveryRetry(ctx, slideElement);
                    return null;
                });
        },

        startQuestionTimer: function (ctx, slideElement) {
            ns.timers.stopQuestionTimer(ctx);

            if (slideElement.getAttribute("data-time-expired") === "true") {
                ctx.qTimerContainer.style.display = "flex";
                ctx.qTimerValue.textContent = "00:00";
                ctx.qTimerContainer.classList.add("danger");
                disableSlideInputs(slideElement);
                return;
            }

            var timeLimit = parseInt(slideElement.getAttribute("data-time-limit"), 10) || 0;

            if (timeLimit > 0) {
                ctx.qTimerContainer.style.display = "flex";
                ctx.questionTimerSlide = slideElement;
                if (awaitsServerDelivery(slideElement) && ctx.questionSeenUrl && window.fetch && !ctx.secondTabBlocked) {
                    // 2026-12-18 (QA #21): gövdəsi hələ serverdən gəlməmiş sualın vaxtı brauzerdə «yanmır».
                    // Əvvəl pauza (423) / bağlantı kəsilməsi zamanı görünməmiş suallar bir-bir 00:00 olur,
                    // son sualda isə imtahan avtomatik təhvil verilirdi. Sayım server təsdiqindən sonra başlayır.
                    ctx.questionTimerDeadlineMs = null;
                    ctx.qTimerValue.textContent = ns.config.formatTime(timeLimit);
                    ctx.qTimerContainer.classList.remove("danger");
                    ns.timers.syncQuestionTimerWithServer(ctx, slideElement);
                    return;
                }
                ctx.questionTimerDeadlineMs = Date.now() + (timeLimit * 1000);
                ns.timers.syncQuestionTimerWithServer(ctx, slideElement);
                runQuestionCountdown(ctx, slideElement);
            } else {
                ctx.qTimerContainer.style.display = "none";
            }
        },

        // Sahib 2026-11-17: nəzarətçi BU tələbəyə əlavə vaxt verib. `totalSeconds` serverdəki CƏMDİR
        // (WS `time_extended`, nəzarət status sorğusu, autosave cavabı) — yalnız artım (fərq) lokal
        // deadline-a əlavə olunur, ona görə eyni xəbərin təkrar gəlməsi vaxtı ikiqat uzatmır və brauzer
        // saatının fərqi rol oynamır. Taymer artıq 00:00-a çatıbsa (avtomatik təhvil başlayıb) heç nə edilmir.
        applyExtraTime: function (ctx, totalSeconds) {
            var total = parseInt(totalSeconds, 10);
            var known = parseInt(ctx.extraTimeSeconds, 10) || 0;
            if (isNaN(total) || total <= known) {
                return false;
            }
            ctx.extraTimeSeconds = total;
            if (ctx.examTimeUp && ctx.examTimerDeadlineMs && !ctx.isFinishingExam) {
                // 2026-11-20: müəllimin pauzası zamanı taymer 00:00-a çatmışdı, bərpada server pauza vaxtını
                // qaytardı — səhifə serverdən təzə qalan vaxtı alsın (cavablar lokal qaralamadan bərpa olunur).
                ns.draft.persistLocalDraft(ctx);
                ctx.isFinishingExam = true;
                window.location.reload();
                return true;
            }
            if (!ctx.examTimerDeadlineMs || ctx.examTimeUp || typeof ctx.examTimerTick !== "function") {
                return false;
            }
            var added = total - known;
            ctx.examTimerDeadlineMs += added * 1000;
            var timerContainer = document.getElementById("exam-timer-container");
            if (timerContainer && ns.config.getSecondsUntil(ctx.examTimerDeadlineMs) >= 60) {
                timerContainer.style.backgroundColor = "";
                timerContainer.style.color = "";
            }
            ctx.examTimerTick();
            var template = (ctx.i18n.timeExtended || "").trim();
            if (template) {
                ns.notifications.show(template.replace("%(minutes)s", String(Math.round(added / 60))), "success", 8000);
            }
            return true;
        },

        // 2026-12-18 (QA #22): server hər autosave / təxirə salınmış təhvil cavabında QALAN vaxtı qaytarır.
        // Müəllim imtahan müddətini/bitmə vaxtını dəyişibsə və ya kompüterin saatı sürüşübsə brauzer taymeri
        // serverlə uyğunlaşdırılır (hər iki istiqamətdə). Brauzer artıq 00:00-dadırsa, server isə vaxtın
        // qaldığını deyirsə — səhifə yenilənir (cavablar lokal qaralamadan bərpa olunur), sonsuz təkrar yoxdur.
        syncExamDeadline: function (ctx, remainingSeconds) {
            var remaining = parseInt(remainingSeconds, 10);
            if (isNaN(remaining) || !ctx.examTimerDeadlineMs || ctx.isFinishingExam) {
                return false;
            }
            if (ctx.examTimeUp) {
                if (remaining <= EXAM_RESYNC_MIN_SECONDS) {
                    return false;
                }
                ns.draft.persistLocalDraft(ctx);
                ctx.isFinishingExam = true;
                if (ns.offlineFinish && ns.offlineFinish.stop) {
                    ns.offlineFinish.stop(ctx);
                }
                window.location.reload();
                return true;
            }
            var serverDeadlineMs = Date.now() + (remaining * 1000);
            if (Math.abs(serverDeadlineMs - ctx.examTimerDeadlineMs) < EXAM_DRIFT_TOLERANCE_MS) {
                return false;
            }
            ctx.examTimerDeadlineMs = serverDeadlineMs;
            if (typeof ctx.examTimerTick === "function") {
                ctx.examTimerTick();
            }
            return true;
        },

        // offline_finish.unlockInputs bütün `inert`-ləri götürür — vaxtı bitmiş suallar kilidli qalmalıdır.
        relockExpiredSlides: function () {
            document.querySelectorAll('.question-slide[data-time-expired="true"]').forEach(disableSlideInputs);
        },

        bindTimeExtension: function (ctx) {
            if (ctx.timeExtensionBound) {
                return;
            }
            ctx.timeExtensionBound = true;
            document.addEventListener("ems:exam-time-extended", function (event) {
                var detail = event && event.detail;
                if (detail && detail.extraTimeSeconds !== undefined) {
                    ns.timers.applyExtraTime(ctx, detail.extraTimeSeconds);
                }
            });
        },

        initExamTimer: function (ctx) {
            if (ctx.remainingSeconds === null || ctx.remainingSeconds === undefined) {
                return;
            }

            var remainingSeconds = parseInt(ctx.remainingSeconds, 10);

            if (!isNaN(remainingSeconds) && remainingSeconds > 0) {
                var timerValueElement = document.getElementById("timer-value");
                var timerContainer = document.getElementById("exam-timer-container");
                // 2026-11-17: deadline ctx-dədir ki, əlavə vaxt (applyExtraTime) onu yerində uzada bilsin.
                ctx.examTimerDeadlineMs = Date.now() + (remainingSeconds * 1000);
                ns.timers.bindTimeExtension(ctx);

                ctx.examTimerTick = function () {
                    remainingSeconds = ns.config.getSecondsUntil(ctx.examTimerDeadlineMs);
                    timerValueElement.textContent = ns.config.formatTime(remainingSeconds);
                    if (ctx.examTimeWarning) {
                        ctx.examTimeWarning.maybeShow(remainingSeconds);
                    }

                    if (remainingSeconds <= 0) {
                        ctx.examTimeUp = true;
                        if (ctx.examTimerInterval) {
                            clearInterval(ctx.examTimerInterval);
                            ctx.examTimerInterval = null;
                        }
                        ns.timers.stopQuestionTimer(ctx);
                        timerValueElement.textContent = "00:00";

                        var timeUpMsg = (ctx.i18n.timeUpMessage || "").trim();
                        if (!timeUpMsg) {
                            timeUpMsg = "\u23F0 Time is up!";
                        }
                        ns.notifications.show(timeUpMsg, "error", 0);

                        ns.progress.syncMarkedQuestionInput(ctx);
                        ns.config.refreshFormCsrfToken(ctx);
                        ns.draft.persistLocalDraft(ctx);

                        sendTimeUpFinish(ctx, TIME_UP_SEND_DELAY_MS);
                        return;
                    }

                    if (remainingSeconds < 60) {
                        timerContainer.style.backgroundColor = "#fee2e2";
                        timerContainer.style.color = "#dc2626";
                    }
                };

                ctx.examTimerTick();
                ctx.examTimerInterval = setInterval(ctx.examTimerTick, 1000);
            } else {
                document.getElementById("timer-value").textContent = "00:00";
                // 2026-12-05: səhifə vaxt bitmiş halda açıldı (server grace pəncərəsi, cəhd hələ açıqdır) —
                // lokal qaralama bərpa olunsun (navigation.init), sonra təhvil (əvvəl heç nə göndərilmirdi).
                if (!isNaN(remainingSeconds) && ns.offlineFinish) {
                    ctx.examTimeUp = true;
                    // Pauza/əlavə vaxt gəlsə applyExtraTime səhifəni yeniləsin (təhvil göndərilmir).
                    ctx.examTimerDeadlineMs = Date.now();
                    ns.timers.bindTimeExtension(ctx);
                    // start() qaralamanı YAZIR — bərpadan (navigation.init, settled-dən sonra) əvvəl çağırılmamalıdır.
                    ns.writer.settled(ctx).then(function () {
                        setTimeout(function () {
                            sendTimeUpFinish(ctx, 0);
                        }, TIME_UP_SEND_DELAY_MS);
                    });
                }
            }
        },

        // 409 `question_timer_not_started` (draft.js-dən köçürülüb, 2026-10-21): server start-ı
        // təsdiqləyəndə dirty cavab qısa gecikmə ilə eyni revision-dan yenidən sınanır.
        handleTimerNotStarted: function (ctx, data, action, options) {
            ns.notifications.show(
                data.message || gettext("Sual taymeri serverlə sinxronlaşmayıb; yenidən yoxlanılır."),
                "error",
                8000
            );
            ctx.hasUnsavedChanges = true;
            ns.draft.persistLocalDraft(ctx);
            var timerSlide = document.querySelector(
                '.question-slide[data-question-id="' + String(data.question_id || "") + '"]'
            );
            return ns.timers.syncQuestionTimerWithServer(ctx, timerSlide).then(function (syncData) {
                if (syncData && syncData.success) {
                    if (action === "autosave") {
                        ctx.autoSaveTimer = setTimeout(function () {
                            ctx.autoSaveTimer = null;
                            ns.draft.flushAutoSave(ctx);
                        }, 500);
                    } else {
                        setTimeout(function () {
                            ns.draft.sendDraft(ctx, action, options).catch(function () {});
                        }, 500);
                    }
                } else {
                    ns.draft.queueAutoSave(ctx);
                }
                throw new Error("question_timer_sync_required");
            });
        },

        initVisibilityRefresh: function (ctx) {
            document.addEventListener("visibilitychange", function () {
                refreshVisibleTimers(ctx);
            });
            window.addEventListener("focus", function () {
                refreshVisibleTimers(ctx);
            });
        }
    };
})(window.EMSTakeExam = window.EMSTakeExam || {}, window, document);
