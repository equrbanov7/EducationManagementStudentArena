/**
 * EMSCore.fetchJSON — layihə üçün standart fetch sarğısı (Faza 6.3).
 * ─────────────────────────────────────────────────────────────────────
 * YENİ kod fetch() əvəzinə bundan istifadə etməlidir (köhnə ~70 çağırış
 * tədricən miqrasiya olunur — docs/frontend/AJAX_SAFE_JS_PATTERN.md).
 *
 * Verir: CSRF başlığı (unsafe metodlarda avtomatik), X-Requested-With,
 * JSON body (options.data) + JSON parse, same-origin credentials,
 * normallaşdırılmış xəta (error.status / error.payload), AbortSignal və keepalive
 * (`options.keepalive: true` — səhifə tərk edilərkən də göndərilir) dəstəyi.
 * İnternet yoxdursa (`navigator.onLine === false`) və ya şəbəkə xətası (`TypeError`) — xətada `offline = true`
 * (sahib 2026-12-09); çağıran `EMSCore.offlineMessage()` ilə sadə mətn göstərə bilər. AbortError toxunulmur.
 * Girişə yönləndirilən sorğu (sessiya bitib) — 401 `{session_expired: true}` xətası + sessiya pəncərəsi (QA 2026-12-09).
 *
 * İstifadə:
 *   EMSCore.fetchJSON(url)                              // GET
 *   EMSCore.fetchJSON(url, { method: "POST", data: {...} })
 *     .then(function (payload) { ... })
 *     .catch(function (err) { err.status; err.payload; });
 */
(function (window, document) {
    "use strict";

    var EMSCore = (window.EMSCore = window.EMSCore || {});
    var UNSAFE_METHOD = /^(POST|PUT|PATCH|DELETE)$/i;

    function notifyViewAsBlocked(detail) {
        var text = detail || "";
        if (!text) { return; }
        if (window.EMSToast && typeof window.EMSToast.show === "function") {
            window.EMSToast.show(text, "warning");
            return;
        }
        // Toast qatı hələ yüklənməyibsə səbəb yenə də itməməlidir.
        if (window.console && window.console.warn) { window.console.warn(text); }
    }

    function isEmptyFormData(body) {
        if (typeof window.FormData === "undefined" || !(body instanceof window.FormData)) return false;
        if (typeof body.keys !== "function") return false;
        return body.keys().next().done === true;
    }

    /* Brauzerdə başqa hesaba daxil olunub (core/session_keepalive.js): sorğu onun adı ilə getməsin. Server cavabının
       forması ilə eynidir (`user_changed`, apps/registrar/journal_autosave.py) — jurnal yazını saxlayır. */
    function userChanged() {
        return !!(window.EMSSession && typeof window.EMSSession.userChanged === "function" && window.EMSSession.userChanged());
    }

    function userChangedError(url) {
        var error = new Error("HTTP 409 — " + url);
        error.status = 409;
        error.payload = { ok: false, code: "user_changed", message: window.EMSSession.changedMessage() };
        return error;
    }

    function retryWithFreshToken(url, options) {
        var session = window.EMSSession;
        if (!session || typeof session.refreshToken !== "function") return null;
        return session.refreshToken().then(function (token) {
            if (userChanged()) throw userChangedError(url);
            token = token || EMSCore.getCsrfToken() || "";
            var body = options.body;
            // Gövdədəki `csrfmiddlewaretoken` başlıqdan ÜSTÜNDÜR (Django əvvəl POST sahəsinə baxır) — onu da yenilə.
            if (body && typeof body.set === "function" && typeof body.has === "function" && body.has("csrfmiddlewaretoken")) {
                body.set("csrfmiddlewaretoken", token);
            }
            var headers = Object.assign({}, options.headers || {}, { "X-CSRFToken": token });
            return EMSCore.fetchJSON(url, Object.assign({}, options, { headers: headers, body: body, _csrfRetried: true }));
        });
    }

    function markOffline(error) {
        if (error && error.name === "TypeError") {
            try {
                error.offline = true;
            } catch (ignore) {
                /* dondurulmuş obyekt — xəta olduğu kimi qalır */
            }
            // core/net_guard.js bağlantını dərhal yoxlasın («Wi-Fi var, internet yox»).
            if (typeof window.CustomEvent === "function") document.dispatchEvent(new window.CustomEvent("ems:net-fail"));
        }
        return error;
    }

    /* Sorğu girişə yönləndirildi (sessiya bitib, view `login_required` ilə 302 verir; fetch onu izləyib giriş
       səhifəsinin HTML-ini 200 ilə qaytarır). QA 2026-12-09: jurnal bunu «Yadda saxlanılmadı» kimi göstərirdi, sessiya
       pəncərəsi açılmırdı — indi 401 `session_expired` kimi qaytarılır. */
    function loginRedirect(response, payload) {
        if (!response.redirected || !response.url || (payload && typeof payload === "object")) return false;
        var root = document.querySelector("[data-ems-session]");
        var login = (root && root.getAttribute("data-login-url")) || "/accounts/login/";
        try {
            var path = new window.URL(response.url, window.location.href).pathname;
            return path.indexOf(new window.URL(login, window.location.href).pathname) === 0;
        } catch (err) {
            return false;
        }
    }

    EMSCore.isOffline = function isOffline(error) {
        return !!(error && error.offline);
    };

    /* «İnternet bağlantısı yoxdur …» — templates/partials/_form_draft.html (yalnız daxil olmuşa render olunur). */
    EMSCore.offlineMessage = function offlineMessage() {
        var el = document.querySelector("[data-ems-draft-i18n]");
        return el ? el.getAttribute("data-msg-offline-request") || "" : "";
    };

    /* Toast ilə göstərir; mətn və ya toast qatı yoxdursa `false` (çağıran öz yolu ilə davam edir). */
    EMSCore.notifyOffline = function notifyOffline() {
        var text = EMSCore.offlineMessage();
        if (!text || !window.EMSToast || typeof window.EMSToast.show !== "function") return false;
        window.EMSToast.show(text, "warning", 9000);
        return true;
    };

    EMSCore.fetchJSON = function fetchJSON(url, options) {
        options = options || {};
        if (window.navigator && window.navigator.onLine === false) {
            // Brauzer şəbəkənin olmadığını bilir — sorğu göndərilmir, çağıran dərhal «oflayn» xətası alır.
            var offline = new TypeError("Failed to fetch");
            offline.offline = true;
            return Promise.reject(offline);
        }
        var method = (options.method || "GET").toUpperCase();
        if (UNSAFE_METHOD.test(method) && userChanged()) {
            return window.EMSSession.recheck().then(function () {
                if (userChanged()) throw userChangedError(url);
                return EMSCore.fetchJSON(url, options);
            });
        }
        var headers = Object.assign(
            { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
            options.headers || {}
        );
        var body = options.body;
        if (options.data !== undefined && body === undefined) {
            headers["Content-Type"] = headers["Content-Type"] || "application/json";
            body = JSON.stringify(options.data);
        }
        if (isEmptyFormData(body)) {
            // Boş FormData brauzerdə sahəsiz `multipart/form-data` gövdəsi olur; prod-un Daphne/Twisted qatı onu
            // Django-ya çatmadan «400 Bad Request» ilə rədd edir (sahib 2026-12-03: nəzarət otağında «Bərpa et»).
            // Gövdəsiz POST eyni mənanı verir (request.POST boşdur) və hər serverdə keçir.
            body = undefined;
        }
        if (UNSAFE_METHOD.test(method) && !headers["X-CSRFToken"]) {
            headers["X-CSRFToken"] = EMSCore.getCsrfToken() || "";
        }
        return window
            .fetch(url, {
                method: method,
                headers: headers,
                body: body,
                credentials: "same-origin",
                signal: options.signal,
                // Səhifə tərk edilərkən də çatmalı sorğular (məs. elan popup-unda «keçid = təsdiq»).
                keepalive: options.keepalive === true,
            })
            .then(null, function (networkError) {
                throw markOffline(networkError); // şəbəkə qatı (cavab gəlməyib); HTTP xətaları aşağıda
            })
            .then(function (response) {
                return response.text().then(function (text) {
                    var payload = null;
                    if (text) {
                        try {
                            payload = JSON.parse(text);
                        } catch (parseError) {
                            payload = text;
                        }
                    }
                    if (loginRedirect(response, payload)) {
                        var gone = new Error("HTTP 401 — " + url);
                        gone.status = 401;
                        gone.payload = { session_expired: true, code: "session_expired" };
                        gone.response = response;
                        if (window.EMSSession && typeof window.EMSSession.expired === "function") window.EMSSession.expired();
                        throw gone;
                    }
                    if (!response.ok) {
                        var error = new Error("HTTP " + response.status + " — " + url);
                        error.status = response.status;
                        error.payload = payload;
                        error.response = response;
                        // «Başqasının adından» rejimində bloklanan yazma: server
                        // 403 + {view_as_blocked:true} qaytarır. Hər çağırış yeri
                        // bunu ayrıca tutmadığı üçün istifadəçi səbəbi görmür və
                        // «məni jurnaldan atdı» hissi yaranır (sahib şikayəti
                        // 2026-09-06) — səbəbi MƏRKƏZDƏ bir dəfə göstəririk.
                        if (response.status === 403 && payload && payload.view_as_blocked) {
                            notifyViewAsBlocked(payload.detail);
                        }
                        // Sahib 2026-10-27: köhnəlmiş CSRF tokeni — təzə tokenlə BİR dəfə avtomatik təkrar
                        // (istifadəçi «səhifəni yeniləyin» görmür). Bitmiş sessiya — lokallaşdırılmış pəncərə
                        // (core/session_keepalive.js). Hər iki halda çağıran yenə xətanı alır.
                        if (response.status === 403 && payload && payload.csrf_failed && !options._csrfRetried) {
                            var retry = retryWithFreshToken(url, options);
                            if (retry) return retry;
                        }
                        if (response.status === 401 && payload && payload.session_expired && window.EMSSession) {
                            window.EMSSession.expired(payload.message);
                        }
                        throw error;
                    }
                    return payload;
                });
            });
    };
})(window, document);
