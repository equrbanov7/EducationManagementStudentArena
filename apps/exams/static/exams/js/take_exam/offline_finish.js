(function (ns, window, document) {
    "use strict";

    // Sahib 2026-12-05 («internet gedəndə yazdığı itməsin», «problem çıxarmasın»): imtahanda bağlantı
    // kəsiləndə tələbə yazmağa davam edir, amma «Bitir» basanda və ya vaxt bitəndə son cavablar serverə
    // çatmırdı — vaxt bitmə təhvili cəmi 5×3 s sınanırdı, «Bitir» düyməsi isə səhv göstərib geri açılırdı;
    // bağlantı qayıdanda cəhd artıq bağlanmışdı və brauzerdəki cavablar itirdi.
    //
    // Bu modul «oflayn bitirmə» axınıdır (server müqaviləsi: `offline_flush=1`, Agent A):
    //   • vaxt bitdi / «Bitir» şəbəkə xətası ilə qayıtdı / server «artıq bitib» dedi, amma bu tabda serverə
    //     çatmamış cavab var → cavab sahələri kilidlənir (disabled YOX — disabled sahə POST-a düşmür),
    //     lokal qaralama dərhal yazılır və TAM «bitir» formu `offline_flush=1` ilə göndərilir;
    //   • alınmasa: tab açıq qaldıqca SONSUZ yenidən cəhd (2→4→8…30 s + jitter, Retry-After nəzərə alınır),
    //     `online` / `ems:network-restored` gələn kimi dərhal (zalda 200 kompüter eyni anda vurmasın deyə
    //     0–3 s səpələnmə ilə); paralel ikinci «bitir» yoxdur (tək yazı növbəsi + `inFlight`);
    //   • sakit, bloklayan panel (#examOfflineFinish): «səhifəni bağlamayın», canlı vəziyyət, geri sayım,
    //     «İndi yenidən cəhd et»;
    //   • server cavabları qəbul etmədisə (`offline_refused`) — onun mesajı göstərilir, qaralama SİLİNMİR,
    //     «Tamam» və ya 15 s sonra nəticə səhifəsinə keçilir;
    //   • bütün sorğular vaxt limiti ilə (AbortController) — asılı qalan bağlantı şəbəkə xətası sayılır.
    // Vaxt bitəndən sonra nəzarətçi əlavə vaxt verərsə `timers.applyExtraTime` səhifəni yeniləyir
    // (`isFinishingExam`) — gözləyən bitirmə bir daha göndərilmir.

    var BASE_DELAY_MS = 2000;
    var MAX_DELAY_MS = 30000;
    var RECONNECT_SPREAD_MS = 3000;
    var SLOW_REQUEST_MS = 4000;
    var REFUSED_REDIRECT_MS = 15000;
    //: Sorğu vaxt limiti: autosave 20 s, qaralama/bitir 45 s + fayl həcminə görə (~20 KB/s yavaş zal şəbəkəsi).
    var TIMEOUT_AUTOSAVE_MS = 20000;
    var TIMEOUT_FULL_MS = 45000;
    var UPLOAD_BYTES_PER_MS = 20;
    var MAX_TIMEOUT_MS = 600000;
    // 423 = nəzarətçi pauzası/kilidi: yenidən sınanmır — bərpada server pauza vaxtını qaytarır
    // (applyExtraTime → reload); kor-koranə təkrar «bitir» tələbənin qalan vaxtını yandırardı.
    var RETRYABLE_STATUSES = [0, 408, 425, 429];
    var LOCKED_STATUS = 423;

    function state(ctx) {
        if (!ctx.offlineFinish) {
            ctx.offlineFinish = {
                active: false,
                reason: "",
                lockedAt: 0,
                failures: 0,
                inFlight: false,
                httpError: false,
                timer: null,
                tick: null,
                slowTimer: null,
                redirectTimer: null,
                nextAt: 0,
                visible: false
            };
        }
        return ctx.offlineFinish;
    }

    function panel() {
        return document.getElementById("examOfflineFinish");
    }

    function part(name) {
        var root = panel();
        return root ? root.querySelector("[data-offline-finish-" + name + "]") : null;
    }

    function text(ctx, key, fallback) {
        var value = ctx.i18n && ctx.i18n[key];
        return value && String(value).trim() ? String(value) : fallback || "";
    }

    function setText(name, value) {
        var el = part(name);
        if (el) el.textContent = value || "";
    }

    function payloadBytes(body) {
        var total = 0;
        if (body && typeof body.forEach === "function") {
            body.forEach(function (value) {
                if (value && typeof value === "object" && typeof value.size === "number") total += value.size;
            });
        }
        return total;
    }

    // 2 → 4 → 8 … 30 s + 0–1 s jitter; server Retry-After (429/503, retry.js) ondan uzundursa ona əməl et.
    function backoff(ctx, failures) {
        var exp = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * Math.pow(2, Math.max(0, failures - 1)));
        var delay = exp + Math.random() * 1000;
        var serverHint = ns.retry && ns.retry.remaining ? ns.retry.remaining(ctx) : 0;
        return Math.max(delay, serverHint);
    }

    function clearTimers(st) {
        window.clearTimeout(st.timer);
        window.clearTimeout(st.slowTimer);
        window.clearInterval(st.tick);
        st.timer = null;
        st.slowTimer = null;
        st.tick = null;
    }

    // Cavab sahələri kilidlənir, amma POST-a düşür: `inert` (fokus/klik/klaviatura yox) + readOnly + CSS sinfi.
    function lockInputs(ctx) {
        var form = ctx.examForm;
        if (!form || form.classList.contains("exam-form--offline-locked")) return;
        form.classList.add("exam-form--offline-locked");
        form.querySelectorAll(".slides-wrapper, .question-sidebar").forEach(function (el) {
            el.setAttribute("inert", "");
        });
        form.querySelectorAll('textarea[name^="q_"]').forEach(function (field) {
            field.readOnly = true;
        });
        ["finish-btn", "save-draft-btn"].forEach(function (id) {
            var button = document.getElementById(id);
            if (button) button.disabled = true;
        });
        var active = document.activeElement;
        if (active && form.contains(active) && typeof active.blur === "function") active.blur();
    }

    function unlockInputs(ctx) {
        var form = ctx.examForm;
        if (!form || !form.classList.contains("exam-form--offline-locked")) return;
        form.classList.remove("exam-form--offline-locked");
        form.querySelectorAll("[inert]").forEach(function (el) {
            el.removeAttribute("inert");
        });
        form.querySelectorAll('textarea[name^="q_"]').forEach(function (field) {
            field.readOnly = false;
        });
        ["finish-btn", "save-draft-btn"].forEach(function (id) {
            var button = document.getElementById(id);
            if (button) button.disabled = false;
        });
        var confirmButton = document.getElementById("confirmFinishBtn");
        if (confirmButton) confirmButton.disabled = false;
        // 2026-12-18: sual taymeri bitmiş slide-lar da `inert` ilə kilidlidir — onlar açılmır.
        if (ns.timers && ns.timers.relockExpiredSlides) ns.timers.relockExpiredSlides();
    }

    function render(ctx, mode) {
        var st = state(ctx);
        var root = panel();
        if (!root) return;
        var title = st.reason === "time_up"
            ? text(ctx, "offlineFinishTimeUpTitle", "İmtahan vaxtı bitdi")
            : text(ctx, "offlineFinishTitle", "İnternet bağlantısı yoxdur");
        if (mode === "refused") title = text(ctx, "offlineFinishRefusedTitle", "Cavablar qəbul edilmədi");
        setText("title", title);
        root.setAttribute("data-mode", mode);
        var retry = part("retry");
        var ok = part("ok");
        if (retry) retry.hidden = mode === "refused";
        if (ok) ok.hidden = mode !== "refused";
        if (mode === "sending") {
            setText("state", text(ctx, "offlineFinishSending", "Cavablar göndərilir…"));
        } else if (mode === "waiting") {
            var seconds = Math.max(0, Math.ceil((st.nextAt - Date.now()) / 1000));
            var template = st.httpError
                ? text(ctx, "offlineFinishWaitingServer", "Server hələ cavab vermir. Növbəti cəhd: %(seconds)s saniyə sonra.")
                : text(ctx, "offlineFinishWaiting", "Bağlantı gözlənilir. Növbəti cəhd: %(seconds)s saniyə sonra.");
            setText("state", template.replace("%(seconds)s", String(seconds)));
        }
    }

    function show(ctx) {
        var st = state(ctx);
        var root = panel();
        if (!root || st.visible) return;
        st.visible = true;
        root.hidden = false;
        root.classList.add("is-visible");
        document.body.classList.add("exam-offline-finish-open");
    }

    function hide(ctx) {
        var st = state(ctx);
        var root = panel();
        st.visible = false;
        if (!root) return;
        root.hidden = true;
        root.classList.remove("is-visible");
        document.body.classList.remove("exam-offline-finish-open");
    }

    function schedule(ctx, delayMs) {
        var st = state(ctx);
        clearTimers(st);
        st.nextAt = Date.now() + Math.max(0, delayMs);
        st.timer = window.setTimeout(function () {
            st.timer = null;
            attempt(ctx);
        }, Math.max(0, delayMs));
        if (st.visible && delayMs > 0) {
            render(ctx, "waiting");
            st.tick = window.setInterval(function () {
                render(ctx, "waiting");
            }, 1000);
        }
    }

    function leave(ctx, redirectUrl) {
        try {
            window.localStorage.removeItem(ctx.storageKey);
            window.localStorage.removeItem(ctx.markedStorageKey);
        } catch (error) {
            // yaddaş xətası naviqasiyanı saxlamamalıdır
        }
        ns.navigation.prepareExamFinishNavigation(ctx);
        if (redirectUrl) {
            window.location.href = redirectUrl;
        } else {
            window.location.reload();
        }
    }

    function attempt(ctx) {
        var st = state(ctx);
        if (!st.active || st.inFlight || ctx.isFinishingExam || ctx.secondTabBlocked) return;
        clearTimers(st);
        st.inFlight = true;
        ctx.finishRequestInFlight = true;
        ns.draft.persistLocalDraft(ctx);
        if (st.visible) {
            render(ctx, "sending");
        } else {
            // Onlayn halda adi bitirmə bir anlıqdır — panel yalnız xəta və ya yavaş cavabda görünür.
            st.slowTimer = window.setTimeout(function () {
                if (st.inFlight && st.active) {
                    show(ctx);
                    render(ctx, "sending");
                }
            }, SLOW_REQUEST_MS);
        }
        ns.draft
            .sendDraft(ctx, "finish", {
                silent: true,
                offlineFlush: { reason: st.reason, lockedAt: st.lockedAt }
            })
            .then(
                function () {
                    st.inFlight = false;
                    window.clearTimeout(st.slowTimer);
                    if (!st.active || ctx.isFinishingExam) return;
                    // Cavab gəldi, amma cəhd bağlanmadı (məs. server əlavə vaxt bildirib) — yenə sına.
                    st.failures += 1;
                    st.httpError = false;
                    schedule(ctx, backoff(ctx, st.failures));
                },
                function (err) {
                    st.inFlight = false;
                    window.clearTimeout(st.slowTimer);
                    if (!st.active || ctx.isFinishingExam) return;
                    if ((err && err.message === "autosave_conflict") || (err && err.status === LOCKED_STATUS)) {
                        // Həqiqi konflikt / ikinci tab: resync bannerı + «Səhifəni yenilə»; nəzarətçi kilidi: öz
                        // overlay-i var, bərpa/əlavə vaxt səhifəni idarə edir.
                        ns.offlineFinish.stop(ctx);
                        return;
                    }
                    // 400/403/404 (giriş sessiyası ləğv / şəbəkə qapısı / cəhd tapılmadı) — təkrar mənasızdır:
                    // dayanılır, tələbəyə nəzarətçiyə müraciət mesajı, qaralama saxlanılır (rəy 2026-12-05).
                    if (err && [400, 403, 404].indexOf(Number(err.status)) !== -1) {
                        // 2026-12-24: 403-də «vaxt bitdikdən sonra» yox, girişin bağlandığı deyilir.
                        var denied = Number(err.status) === 403 && (err.reason || text(ctx, "accessDenied"));
                        ns.offlineFinish.refused(ctx, denied ? { message: denied } : null);
                        return;
                    }
                    st.failures += 1;
                    st.httpError = Boolean(err && err.status);
                    show(ctx);
                    schedule(ctx, backoff(ctx, st.failures));
                }
            );
    }

    ns.offlineFinish = {
        isNetworkError: function (err) {
            if (!err) return false;
            return err.name === "TypeError" || err.name === "TimeoutError" || err.name === "AbortError" || err.status === 0;
        },

        // «Bitir» düyməsinin xətası oflayn axına keçməlidirmi? (400/403/404 — köhnə davranış: düymə açılır.)
        isRetryable: function (err) {
            if (!err) return false;
            if (ns.offlineFinish.isNetworkError(err) || err.message === "Unexpected non-JSON response") return true;
            var status = Number(err.status);
            return RETRYABLE_STATUSES.indexOf(status) !== -1 || (status >= 500 && status <= 599);
        },

        isPending: function (ctx) {
            return Boolean(ctx && ctx.offlineFinish && ctx.offlineFinish.active);
        },

        // fetch + vaxt limiti: asılı qalan bağlantı (Wi-Fi var, internet yox) şəbəkə xətası kimi qayıdır.
        timedFetch: function (url, init, action) {
            if (typeof window.AbortController !== "function") {
                return window.fetch(url, init);
            }
            var base = action === "autosave" ? TIMEOUT_AUTOSAVE_MS : TIMEOUT_FULL_MS;
            var ms = Math.min(MAX_TIMEOUT_MS, base + payloadBytes(init && init.body) / UPLOAD_BYTES_PER_MS);
            var controller = new window.AbortController();
            var timedOut = false;
            var timer = window.setTimeout(function () {
                timedOut = true;
                controller.abort();
            }, ms);
            var options = Object.assign({}, init || {}, { signal: controller.signal });
            return window.fetch(url, options).then(
                function (res) {
                    window.clearTimeout(timer);
                    return res;
                },
                function (err) {
                    window.clearTimeout(timer);
                    if (timedOut) {
                        var timeout = new Error("request_timeout");
                        timeout.name = "TimeoutError";
                        throw timeout;
                    }
                    throw err;
                }
            );
        },

        // Tam «bitir» formuna oflayn-bitirmə sahələri (server müqaviləsi, common.md).
        decorate: function (formData, options) {
            var flush = options && options.offlineFlush;
            if (!flush || !formData) return;
            formData.set("offline_flush", "1");
            formData.set("offline_reason", flush.reason || "finish");
            formData.set("offline_locked_at", String(flush.lockedAt || Date.now()));
        },

        // reason: time_up | finish | already_finished. options.delayMs — ilk göndərişə qədər gözləmə.
        start: function (ctx, reason, options) {
            var effective = options || {};
            var st = state(ctx);
            if (ctx.secondTabBlocked || ctx.isFinishingExam || ctx.autosaveConflict) return false;
            if (!st.active) {
                st.active = true;
                st.reason = reason || "finish";
                st.lockedAt = Date.now();
                st.failures = effective.failures || 0;
            }
            ctx.finishRequestInFlight = true;
            // Nəzarət sorğusu «cəhd bitib» görüb nəticəyə aparmasın — əvvəl bu tabın cavabları çatmalıdır.
            window.EXAM_SUPERVISION_NAVIGATING = true;
            if (ctx.autoSaveTimer) {
                window.clearTimeout(ctx.autoSaveTimer);
                ctx.autoSaveTimer = null;
            }
            lockInputs(ctx);
            ns.draft.persistLocalDraft(ctx);
            if (effective.showNow) {
                st.httpError = Boolean(effective.error && effective.error.status);
                show(ctx);
            }
            if (!st.inFlight) {
                schedule(ctx, effective.delayMs !== undefined ? effective.delayMs : backoff(ctx, st.failures || 1));
            }
            return true;
        },

        // «Bitir» uğursuz oldu: şəbəkə/server xətasıdırsa oflayn axın götürür (true), yoxsa köhnə davranış.
        takeOver: function (ctx, err) {
            if (!ns.offlineFinish.isRetryable(err)) return false;
            return ns.offlineFinish.start(ctx, "finish", { showNow: true, failures: 1, error: err });
        },

        // Server «artıq bitib» dedi, bu tabda isə serverə çatmamış cavab var → BİR tam oflayn-bitirmə, sonra keçid.
        flushBeforeLeave: function (ctx) {
            if (ctx.secondTabBlocked || ctx.isFinishingExam || ns.offlineFinish.isPending(ctx)) return false;
            ctx.hasUnsavedChanges = true;
            ns.draft.persistLocalDraft(ctx);
            // Yazı növbəsi cari sorğunu bitirsin — sonra (deadlock-suz) göndər.
            window.setTimeout(function () {
                ns.offlineFinish.start(ctx, "already_finished", { delayMs: 0 });
            }, 0);
            return true;
        },

        // draft_send.performSend: `finished:true` cavabı. true → cavab burada emal olunub (adi keçid yox).
        interceptFinished: function (ctx, data, options, hadUnsynced) {
            var st = state(ctx);
            if (options && options.offlineFlush) {
                if (data.offline_refused) {
                    ns.offlineFinish.refused(ctx, data);
                    return true;
                }
                st.active = false;
                clearTimers(st);
                return false;
            }
            if (data.already_finished && hadUnsynced) {
                return ns.offlineFinish.flushBeforeLeave(ctx);
            }
            return false;
        },

        // Server cavabları qəbul etmədi: mesaj + «Tamam»; lokal qaralama saxlanılır (silinmir).
        refused: function (ctx, data) {
            var st = state(ctx);
            st.active = false;
            clearTimers(st);
            ns.draft.persistLocalDraft(ctx);
            var message = (data && data.message) || text(
                ctx,
                "offlineFinishRefused",
                "Cavablarınız vaxt bitdikdən sonra qəbul edilə bilmədi. Zəhmət olmasa, nəzarətçiyə xəbər verin."
            );
            var redirectUrl = (data && data.redirect_url) || "";
            show(ctx);
            render(ctx, "refused");
            setText("state", message);
            var go = function () {
                window.clearTimeout(st.redirectTimer);
                st.redirectTimer = null;
                leave(ctx, redirectUrl);
            };
            var ok = part("ok");
            if (ok) {
                ok.onclick = go;
                if (typeof ok.focus === "function") ok.focus();
            }
            st.redirectTimer = window.setTimeout(go, REFUSED_REDIRECT_MS);
        },

        // Konflikt / nəzarətçi kilidi: dövr dayanır, panel gizlənir. Vaxt hələ bitməyibsə sahələr açılır.
        stop: function (ctx) {
            var st = state(ctx);
            st.active = false;
            clearTimers(st);
            ctx.finishRequestInFlight = false;
            window.EXAM_SUPERVISION_NAVIGATING = false;
            hide(ctx);
            if (!ctx.examTimeUp) unlockInputs(ctx);
        },

        retryNow: function (ctx, spreadMs) {
            var st = state(ctx);
            if (!st.active || st.inFlight) return;
            schedule(ctx, spreadMs ? Math.random() * spreadMs : 0);
        },

        init: function (ctx) {
            var st = state(ctx);
            if (st.bound) return;
            st.bound = true;
            var reconnect = function () {
                ns.offlineFinish.retryNow(ctx, RECONNECT_SPREAD_MS);
            };
            window.addEventListener("online", reconnect);
            document.addEventListener("ems:network-restored", reconnect);
            var retry = part("retry");
            if (retry) {
                retry.addEventListener("click", function () {
                    ns.offlineFinish.retryNow(ctx, 0);
                });
            }
            // Lokal qaralama: tab gizlənəndə / səhifə gedəndə sinxron yazılır (uğurlu bitirmədən sonra YOX).
            var persist = function () {
                if (ctx.isFinishingExam || ctx.secondTabBlocked) return;
                if (ctx.hasUnsavedChanges || state(ctx).active) ns.draft.persistLocalDraft(ctx);
            };
            window.addEventListener("pagehide", persist);
            document.addEventListener("visibilitychange", function () {
                if (document.visibilityState === "hidden") persist();
            });
        }
    };
})(window.EMSTakeExam = window.EMSTakeExam || {}, window, document);
