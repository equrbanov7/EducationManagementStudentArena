/*
 * İki addımlı təsdiq (Authenticator / TOTP) səhifələri — sərtləşdirmə 2026-12-19.
 *
 * 1) `input[data-totp-code]` — yalnız rəqəm saxlanılır (yapışdırılan «123 456» → «123456»), 6 rəqəm yazılanda
 *    forma özü göndərilmir (istifadəçi düyməni basır — otp_send_guard.js ikiqat göndərişi bağlayır).
 * 2) `[data-totp-copy]` — əl ilə açarı (`[data-totp-key]`) boşluqsuz kopyalayır.
 *
 * AJAX-safe: hadisələr document-ə BİR dəfə delegasiya ilə bağlanır; qapı serverdədir, JS yalnız UX-dir.
 */
(function () {
    "use strict";

    if (window.__emsTotpBound) {
        return;
    }
    window.__emsTotpBound = true;

    document.addEventListener("input", function (event) {
        var field = event.target;
        if (!field || !field.hasAttribute || !field.hasAttribute("data-totp-code")) {
            return;
        }
        var digits = String(field.value || "").replace(/\D+/g, "").slice(0, 6);
        if (digits !== field.value) {
            field.value = digits;
        }
    });

    document.addEventListener("click", function (event) {
        var button = event.target && event.target.closest ? event.target.closest("[data-totp-copy]") : null;
        if (!button) {
            return;
        }
        var holder = button.parentElement ? button.parentElement.querySelector("[data-totp-key]") : null;
        if (!holder || !navigator.clipboard) {
            return;
        }
        var value = String(holder.textContent || "").replace(/\s+/g, "");
        navigator.clipboard.writeText(value).then(function () {
            var label = button.getAttribute("data-copied-label");
            if (label) {
                button.textContent = label;
            }
        });
    });
})();
