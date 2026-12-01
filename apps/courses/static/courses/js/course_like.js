/*
 * courses/js/course_like.js — kurs başlığında «Bəyən» düyməsi (2026-12-02).
 *
 * Optimistik UI: klikdə vəziyyət və say DƏRHAL dəyişir, `POST /courses/<id>/like/` (CSRF — EMSCore.fetchJSON)
 * nəticəsi ilə sinxronlaşır; xətada əvvəlki vəziyyət qaytarılır və toast göstərilir. İstənən vəziyyət açıq
 * göndərilir (`action=like|unlike`) — ikiqat klik / təkrar sorğu eyni nəticəni verir.
 * AJAX-safe: document səviyyəsində EMSDelegate ilə bir dəfə bağlanır; dinamik dəyərlər data-* atributlarındadır.
 */
(function () {
    "use strict";

    if (window.__emsCourseLike || !window.EMSDelegate || !window.EMSCore) {
        return;
    }
    window.__emsCourseLike = true;

    function setState(button, liked, count) {
        button.setAttribute("aria-pressed", liked ? "true" : "false");
        var countEl = button.querySelector("[data-like-count]");
        if (countEl) {
            countEl.textContent = String(Math.max(0, count));
        }
        var labelEl = button.querySelector("[data-like-label]");
        if (labelEl) {
            labelEl.textContent = liked ? button.dataset.labelLiked : button.dataset.labelLike;
        }
    }

    function pulse(button) {
        button.classList.remove("is-pulse");
        // reflow — animasiyanı yenidən başlat
        void button.offsetWidth;
        button.classList.add("is-pulse");
        window.setTimeout(function () {
            button.classList.remove("is-pulse");
        }, 180);
    }

    window.EMSDelegate.on("click", "[data-course-like]", function (event, button) {
        event.preventDefault();
        if (button.disabled || !button.dataset.likeUrl) {
            return;
        }
        var wasLiked = button.getAttribute("aria-pressed") === "true";
        var countEl = button.querySelector("[data-like-count]");
        var previous = countEl ? Number(countEl.textContent) || 0 : 0;

        setState(button, !wasLiked, previous + (wasLiked ? -1 : 1));
        if (!wasLiked) {
            pulse(button);
        }
        button.disabled = true;

        var body = new FormData();
        body.append("action", wasLiked ? "unlike" : "like");
        window.EMSCore.fetchJSON(button.dataset.likeUrl, { method: "POST", body: body })
            .then(function (payload) {
                if (!payload || !payload.ok) {
                    throw payload || new Error("like_failed");
                }
                setState(button, Boolean(payload.liked), Number(payload.like_count) || 0);
            })
            .catch(function (error) {
                setState(button, wasLiked, previous);
                var message =
                    (error && error.payload && error.payload.error) ||
                    (error && error.error) ||
                    button.dataset.errorText ||
                    "";
                if (message && window.EMSToast) {
                    window.EMSToast.show(message, "error");
                }
            })
            .finally(function () {
                button.disabled = false;
            });
    });
})();
