/*
 * teacher_exam_detail.js — müəllimin imtahan detalı (Source: exams/teacher/teacher_exam_detail.html).
 * 2026-10-17 (Paket B): silmə / sınaq bloku / canlı sessiya dialoqları `ems_ui` overlay-dir
 * (window.EMSOverlay — fokus tələsi, Escape, fokusun qayıtması); sual forması modalı Bootstrap
 * olaraq qalır. Sehrbaz paketi teacher_exam_detail_lazy.js ilə tənbəl yüklənir.
 */
(function () {
    function overlayOpen(el) {
        if (!el) {
            return;
        }
        if (window.EMSOverlay && typeof window.EMSOverlay.open === "function") {
            window.EMSOverlay.open(el);
        } else {
            el.hidden = false;
        }
    }

    function overlayClose(el) {
        if (!el) {
            return;
        }
        if (window.EMSOverlay && typeof window.EMSOverlay.close === "function") {
            window.EMSOverlay.close(el);
        } else {
            el.hidden = true;
        }
    }

    if (window._TEACHER_EXAM_DETAIL_INIT) {
        return;
    }
    window._TEACHER_EXAM_DETAIL_INIT = true;

    document.addEventListener("DOMContentLoaded", function () {
        (function initLiveSessionResumeModal() {
            var modal = document.querySelector("[data-live-session-modal]");
            if (!modal) {
                return;
            }

            var returnBtn = modal.querySelector("[data-live-session-return]");
            var newBtn = modal.querySelector("[data-live-session-new]");
            var pinEl = modal.querySelector("[data-live-session-pin]");
            var createdEl = modal.querySelector("[data-live-session-created]");
            var activeTrigger = null;
            var probeInFlight = false;

            function openModal(trigger) {
                activeTrigger = trigger;
                if (pinEl) {
                    pinEl.textContent = trigger.getAttribute("data-live-pin") || "-";
                }
                if (createdEl) {
                    createdEl.textContent = trigger.getAttribute("data-live-created") || "-";
                }
                overlayOpen(modal);
                if (returnBtn) {
                    returnBtn.focus();
                }
            }

            function closeModal() {
                overlayClose(modal);
            }

            function withQueryParam(rawUrl, name, value) {
                try {
                    var parsed = new URL(rawUrl, window.location.origin);
                    parsed.searchParams.set(name, value);
                    return parsed.pathname + parsed.search + parsed.hash;
                } catch (error) {
                    return rawUrl + (rawUrl.indexOf("?") === -1 ? "?" : "&") + name + "=" + encodeURIComponent(value);
                }
            }

            // Audit 2026-09-28 EX28-10: canlı sessiya YARATMAQ yalnız CSRF-qorumalı POST-dur
            // (GET təsdiq səhifəsi göstərir). Ona görə keçid əvəzinə gizli forma göndərilir.
            function submitStartForm(targetUrl, forceNew) {
                if (!targetUrl) {
                    return;
                }
                var form = document.createElement("form");
                form.method = "post";
                form.action = targetUrl;
                form.hidden = true;

                var csrfInput = document.createElement("input");
                csrfInput.type = "hidden";
                csrfInput.name = "csrfmiddlewaretoken";
                // getCsrfToken: kuki (`csrftoken`) → DOM → meta (kuki adı mühitə görə dəyişə bilər).
                csrfInput.value = (window.EMSCore && window.EMSCore.getCsrfToken && window.EMSCore.getCsrfToken()) || "";
                form.appendChild(csrfInput);

                if (forceNew) {
                    var forceInput = document.createElement("input");
                    forceInput.type = "hidden";
                    forceInput.name = "force_new";
                    forceInput.value = "1";
                    form.appendChild(forceInput);
                }

                document.body.appendChild(form);
                form.submit();
            }

            function navigateToStart(trigger) {
                var targetUrl = trigger ? trigger.getAttribute("href") : "";
                submitStartForm(targetUrl, false);
            }

            function hydrateTriggerFromPayload(trigger, payload) {
                if (!trigger || !payload) {
                    return;
                }
                trigger.setAttribute("data-has-active-session", "1");
                trigger.setAttribute("data-live-return-url", payload.return_url || "");
                trigger.setAttribute("data-live-new-url", payload.new_url || "");
                trigger.setAttribute("data-live-pin", payload.pin || "");
                trigger.setAttribute("data-live-created", payload.created || "");
            }

            async function probeLiveSession(trigger) {
                var href = trigger.getAttribute("href") || "";
                if (!href) {
                    return null;
                }

                var response = await fetch(withQueryParam(href, "probe", "1"), {
                    headers: {
                        "X-Requested-With": "XMLHttpRequest",
                        "Accept": "application/json"
                    }
                });
                if (!response.ok) {
                    return null;
                }
                return response.json();
            }

            document.addEventListener("click", async function (event) {
                var trigger = event.target.closest("[data-live-start-trigger]");
                if (!trigger) {
                    return;
                }
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                    return;
                }
                event.preventDefault();

                if (trigger.getAttribute("data-has-active-session") === "1") {
                    openModal(trigger);
                    return;
                }

                if (probeInFlight) {
                    return;
                }
                probeInFlight = true;
                trigger.setAttribute("aria-busy", "true");

                try {
                    var payload = await probeLiveSession(trigger);
                    if (payload && payload.active) {
                        hydrateTriggerFromPayload(trigger, payload);
                        openModal(trigger);
                        return;
                    }
                    navigateToStart(trigger);
                } catch (error) {
                    navigateToStart(trigger);
                } finally {
                    probeInFlight = false;
                    trigger.removeAttribute("aria-busy");
                }
            });

            modal.addEventListener("click", function (event) {
                if (event.target.closest("[data-live-session-close]")) {
                    event.preventDefault();
                    closeModal();
                }
            });

            if (returnBtn) {
                returnBtn.addEventListener("click", function () {
                    var targetUrl = activeTrigger ? activeTrigger.getAttribute("data-live-return-url") : "";
                    if (targetUrl) {
                        window.location.href = targetUrl;
                    }
                });
            }

            if (newBtn) {
                newBtn.addEventListener("click", function () {
                    var targetUrl = activeTrigger ? activeTrigger.getAttribute("data-live-new-url") : "";
                    if (!targetUrl && activeTrigger) {
                        targetUrl = activeTrigger.getAttribute("href") || "";
                    }
                    submitStartForm(targetUrl, true);
                });
            }
        })();

        (function initOverlayDialogs() {
            var deleteModalElement = document.getElementById("examDetailDeleteConfirmModal");
            var deleteModalMessage = document.getElementById("examDetailDeleteConfirmMessage");
            var deleteModalTarget = document.getElementById("examDetailDeleteConfirmTarget");
            var deleteConfirmForm = document.getElementById("examDetailDeleteConfirmForm");
            var trialBlockedModalElement = document.getElementById("examDetailTrialRunBlockedModal");

            document.addEventListener("click", function (event) {
                // Sual yüklənməyib: "Sınaq keç" imtahanı başlatmır, izahlı dialoq açır.
                var trialBlockedTrigger = event.target.closest(".js-trial-run-blocked");
                if (trialBlockedTrigger) {
                    event.preventDefault();
                    overlayOpen(trialBlockedModalElement);
                    return;
                }

                var deleteTrigger = event.target.closest(".js-open-delete-confirm-modal");
                if (!deleteTrigger || !deleteModalElement || !deleteConfirmForm) {
                    return;
                }
                event.preventDefault();
                deleteConfirmForm.setAttribute("action", deleteTrigger.getAttribute("data-delete-action") || "");
                if (deleteModalMessage) {
                    deleteModalMessage.textContent = deleteTrigger.getAttribute("data-delete-message") || "";
                }
                if (deleteModalTarget) {
                    deleteModalTarget.textContent = deleteTrigger.getAttribute("data-delete-target") || "";
                    deleteModalTarget.hidden = !deleteModalTarget.textContent;
                }
                overlayOpen(deleteModalElement);
            });

            // «Sual əlavə et» CTA-sı sınaq dialoqunun içindədirsə, əvvəlcə dialoq bağlanır
            // (capture — sual modalının klik dinləyicisindən ƏVVƏL).
            document.addEventListener("click", function (event) {
                var cta = event.target.closest(".js-open-question-form-modal");
                if (cta && trialBlockedModalElement && trialBlockedModalElement.contains(cta)) {
                    overlayClose(trialBlockedModalElement);
                }
            }, true);
        })();

        (function initQuestionLazyLoading() {
            var loader = document.querySelector("[data-question-lazy]");
            var list = document.querySelector("[data-question-list]");
            if (!loader || !list) {
                return;
            }

            var trigger = loader.querySelector("[data-question-lazy-trigger]");
            var status = loader.querySelector("[data-question-lazy-status]");
            var root = loader.closest(".questions-section");
            var isLoading = false;
            var observer = null;

            function setLoading(loading) {
                isLoading = loading;
                loader.setAttribute("aria-busy", loading ? "true" : "false");
                if (trigger) {
                    trigger.disabled = loading;
                    trigger.hidden = loading;
                }
                if (status) {
                    status.hidden = !loading;
                }
            }

            function buildPageUrl() {
                var rawUrl = loader.getAttribute("data-load-url") || "";
                var url = new URL(rawUrl, window.location.origin);
                url.searchParams.set("offset", loader.getAttribute("data-next-offset") || "0");
                url.searchParams.set("limit", loader.getAttribute("data-page-size") || "20");
                return url.pathname + url.search;
            }

            function finish(hasMore, nextOffset) {
                if (!hasMore) {
                    if (observer) {
                        observer.disconnect();
                    }
                    loader.remove();
                    return;
                }
                loader.setAttribute(
                    "data-next-offset",
                    String(nextOffset || loader.getAttribute("data-next-offset") || "0")
                );
                setLoading(false);
            }

            async function loadMoreQuestions() {
                if (isLoading || !document.body.contains(loader)) {
                    return;
                }
                setLoading(true);
                try {
                    var response = await fetch(buildPageUrl(), {
                        headers: {
                            "X-Requested-With": "XMLHttpRequest",
                            "Accept": "application/json"
                        }
                    });
                    if (!response.ok) {
                        throw new Error("request_failed");
                    }
                    var payload = await response.json();
                    if (payload.html) {
                        list.insertAdjacentHTML("beforeend", payload.html);
                    }
                    finish(Boolean(payload.has_more), payload.next_offset);
                } catch (error) {
                    setLoading(false);
                }
            }

            if (trigger) {
                trigger.addEventListener("click", function (event) {
                    event.preventDefault();
                    loadMoreQuestions();
                });
            }

            if ("IntersectionObserver" in window) {
                observer = new IntersectionObserver(function (entries) {
                    entries.forEach(function (entry) {
                        if (entry.isIntersecting) {
                            loadMoreQuestions();
                        }
                    });
                }, {
                    root: root || null,
                    rootMargin: "120px 0px 120px 0px",
                    threshold: 0.01
                });
                observer.observe(loader);
            }
        })();

        if (typeof bootstrap === "undefined") {
            return;
        }

        var i18n = window.TEACHER_EXAM_DETAIL_I18N || {};
        var questionModalElement = document.getElementById("questionFormModal");
        var questionModalBody = document.getElementById("questionFormModalBody");
        var questionModalTitle = document.getElementById("questionFormModalTitle");
        var questionModalTrigger = null;
        var questionModal = null;
        var submitInFlight = false;

        if (questionModalElement && questionModalBody) {
            questionModal = bootstrap.Modal.getOrCreateInstance(questionModalElement);
        }

        function buildModalUrl(rawUrl) {
            try {
                var parsed = new URL(rawUrl, window.location.origin);
                parsed.searchParams.set("modal", "1");
                return parsed.pathname + parsed.search;
            } catch (error) {
                return rawUrl + (rawUrl.indexOf("?") === -1 ? "?modal=1" : "&modal=1");
            }
        }

        function getLoadingMarkup() {
            return '<div class="create-exam-modal-loading skeleton" aria-busy="true" role="status">' +
                '<span class="visually-hidden">' + (i18n.loadingForm || "Loading...") + "</span>" +
                '<div class="skeleton-line skeleton-line--lg"></div><div class="skeleton-line"></div><div class="skeleton-line"></div>' +
                '<div class="skeleton-line skeleton-line--sm"></div><div class="skeleton-line skeleton-line--lg"></div><div class="skeleton-line"></div>' +
                "</div>";
        }

        function getErrorMarkup() {
            return '<div class="create-exam-modal-error">' + (i18n.submitError || "Please try again.") + "</div>";
        }

        function applyQuestionModalMode(mode) {
            var isEdit = mode === "edit";
            if (questionModalTitle) {
                questionModalTitle.textContent = isEdit ? (i18n.questionEditTitle || "Edit question") : (i18n.questionCreateTitle || "Add question");
            }

            // 2026-10-10 redizayn: açıq başlıq — rejim yalnız modal modifikatoru ilə.
            if (questionModalElement) {
                questionModalElement.classList.toggle("is-edit", isEdit);
            }
        }

        function bindQuestionModalForm() {
            if (!questionModalBody) {
                return;
            }

            var formRoot = questionModalBody.querySelector(".js-exam-question-form-root");
            if (window.ExamQuestionForm && formRoot) {
                window.ExamQuestionForm.init(formRoot);
            }

            var closeInlineBtn = questionModalBody.querySelector(".js-close-question-form-modal");
            if (closeInlineBtn && questionModal) {
                closeInlineBtn.addEventListener("click", function () {
                    questionModal.hide();
                });
            }

            var form = questionModalBody.querySelector("form");
            if (!form) {
                return;
            }

            form.addEventListener("submit", async function (event) {
                event.preventDefault();
                if (submitInFlight) {
                    return;
                }

                submitInFlight = true;
                var submitButton = form.querySelector('button[type="submit"]');
                if (submitButton) {
                    submitButton.disabled = true;
                }

                try {
                    var response = await fetch(form.getAttribute("action"), {
                        method: "POST",
                        body: new FormData(form),
                        headers: {
                            "X-Requested-With": "XMLHttpRequest"
                        }
                    });

                    var contentType = response.headers.get("content-type") || "";

                    if (contentType.indexOf("application/json") !== -1) {
                        var payload = await response.json();
                        if (response.ok && payload.success) {
                            form.dispatchEvent(new CustomEvent("ems:draft-clear", { bubbles: true }));
                            if (questionModal) {
                                questionModal.hide();
                            }
                            window.location.reload();
                            return;
                        }
                        if (payload.html) {
                            questionModalBody.innerHTML = payload.html;
                            bindQuestionModalForm();
                            return;
                        }
                    }

                    var html = await response.text();
                    questionModalBody.innerHTML = html || getErrorMarkup();
                    bindQuestionModalForm();
                } catch (error) {
                    // İnternet yoxdur: forma yerində qalır (yazılan itmir), düymə yenidən açılır.
                    if (error && error.name === "TypeError" && window.EMSCore && window.EMSCore.notifyOffline && window.EMSCore.notifyOffline()) {
                        return;
                    }
                    questionModalBody.innerHTML = getErrorMarkup();
                } finally {
                    submitInFlight = false;
                    if (submitButton) {
                        submitButton.disabled = false;
                    }
                }
            });
        }

        async function openQuestionModal(rawUrl, mode) {
            if (!questionModal || !questionModalBody || !rawUrl) {
                return;
            }

            applyQuestionModalMode(mode);
            questionModalTrigger = document.activeElement;
            questionModalBody.innerHTML = getLoadingMarkup();
            questionModal.show();

            try {
                var response = await fetch(buildModalUrl(rawUrl), {
                    headers: {
                        "X-Requested-With": "XMLHttpRequest"
                    }
                });

                if (!response.ok) {
                    throw new Error("request_failed");
                }

                questionModalBody.innerHTML = await response.text();
                bindQuestionModalForm();
            } catch (error) {
                questionModalBody.innerHTML = getErrorMarkup();
            }
        }

        document.addEventListener("click", function (event) {
            var questionTrigger = event.target.closest(".js-open-question-form-modal");
            if (!questionTrigger) {
                return;
            }

            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
            }

            event.preventDefault();
            openQuestionModal(
                questionTrigger.getAttribute("data-question-modal-url") || questionTrigger.getAttribute("href"),
                questionTrigger.getAttribute("data-question-modal-mode") || "edit"
            );
        });

        // `?question_modal=create|edit` (crud.py yönləndirməsi): modal avtomatik açılır,
        // URL-dən parametr təmizlənir ki, yeniləmə modalı təkrar açmasın.
        (function autoOpenQuestionModal() {
            var root = document.querySelector("[data-exam-detail-root]");
            var url = root ? root.getAttribute("data-question-modal-autoopen-url") : "";
            if (!root || !url || !questionModal) {
                return;
            }
            openQuestionModal(url, root.getAttribute("data-question-modal-autoopen-mode") || "create");
            try {
                var clean = new URL(window.location.href);
                clean.searchParams.delete("question_modal");
                clean.searchParams.delete("question");
                window.history.replaceState({}, "", clean.pathname + clean.search + clean.hash);
            } catch (error) {
                /* URL API yoxdursa sadəcə keç */
            }
        })();

        if (questionModalElement) {
            questionModalElement.addEventListener("hidden.bs.modal", function () {
                submitInFlight = false;
                if (questionModalBody) {
                    questionModalBody.innerHTML = getLoadingMarkup();
                }
                // Fokus modalı açan düyməyə qayıdır (a11y).
                if (questionModalTrigger && document.contains(questionModalTrigger) && questionModalTrigger.focus) {
                    questionModalTrigger.focus();
                }
                questionModalTrigger = null;
            });
        }
    });
})();
