/*
 * exam_score_entry_concession.js — «İmtahan balının daxil edilməsi»: «Güzəşt» xanası və dialoqu (sahib 2026-12-08).
 *
 * Sahib: «Güzəşt o balın üzərinə gəlir, yekunu keçməsin — tələbə 70 yığıb, güzəşt 2 → 72».
 * Server qaydası `apps/registrar/exam_score_concession.py`-dadır; bu fayl yalnız UX-dir:
 *   · sətrin «+» / «+2» düyməsi (`data-ese-concession-open="grant|revoke"`) dialoqu sətrin data-atributları ilə
 *     doldurub açır (`EMSOverlay`);
 *   · canlı önbaxış «İmtahan: 31 → 33 · Yekun: 70 → 72» və tavan: komponent + güzəşt ≤ maks, yekun ≤ 100 —
 *     aşanda «Ən çox N bal güzəşt verilə bilər» (server eyni mesajla rədd edir);
 *   · göndərmədən əvvəl yoxlama: məbləğ, qərar verən, SƏNƏD (məcburi); ləğvdə qeyd məcburi.
 *   · `window.EMSExamScoreEntryConcession` — saf hesab funksiyaları (jsdom testi).
 *
 * CSP: inline yoxdur. AJAX-safe: yalnız `EMSDelegate` (sənəd səviyyəsində, təkrar qeydiyyat yığılmır).
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;

    function roundHalfUp(value) {
        return Math.floor(value + 0.5);
    }

    function clampTotal(value) {
        return roundHalfUp(Math.max(0, Math.min(100, value)));
    }

    /* Verilə biləcək ən böyük güzəşt: min(tavan − cari, ⌊100 − yekunun clamp-sız cəmi⌋), mənfi deyil. */
    function maxAmount(current, cap, rawTotal) {
        var byCap = Number(cap) - Number(current);
        var byTotal = Math.floor(100 - Number(rawTotal));
        return Math.max(0, Math.min(byCap, byTotal));
    }

    /* {ok, max, error, component: [köhnə, yeni], total: [köhnə, yeni]} — `amount` boşdursa ok=false, error="". */
    function preview(state, rawAmount) {
        var current = Number(state.current) || 0;
        var rawTotal = Number(state.rawTotal) || 0;
        var max = maxAmount(current, Number(state.cap) || 0, rawTotal);
        var text = String(rawAmount == null ? "" : rawAmount).trim();
        var result = { ok: false, max: max, error: "", component: [current, current], total: [clampTotal(rawTotal), clampTotal(rawTotal)] };
        if (text === "") {
            return result;
        }
        if (!/^\d+$/.test(text) || Number(text) < 1) {
            result.error = "amount";
            return result;
        }
        var amount = Number(text);
        if (amount > max) {
            result.error = "cap";
            return result;
        }
        result.ok = true;
        result.component = [current, current + amount];
        result.total = [clampTotal(rawTotal), clampTotal(rawTotal + amount)];
        return result;
    }

    function capMessage(body, max) {
        return (body.getAttribute("data-msg-cap") || "").replace("__N__", String(max));
    }

    function formOf(dialog) {
        return dialog ? dialog.querySelector("form") : null;
    }

    function showError(form, message) {
        var box = form ? form.querySelector("[data-ems-form-error]") : null;
        if (box) {
            box.textContent = message || "";
            box.hidden = !message;
        }
    }

    function stateOf(body) {
        return {
            current: body.getAttribute("data-current") || "0",
            cap: body.getAttribute("data-cap") || "0",
            rawTotal: body.getAttribute("data-raw-total") || "0"
        };
    }

    function paintPreview(body) {
        var input = body.querySelector("[data-ese-con-amount]");
        var out = body.querySelector("[data-ese-con-preview]");
        var limit = body.querySelector("[data-ese-con-limit]");
        var result = preview(stateOf(body), input ? input.value : "");
        if (limit) {
            limit.textContent = capMessage(body, result.max);
        }
        if (input) {
            input.setAttribute("max", String(result.max));
            input.classList.toggle("is-invalid", Boolean(result.error));
        }
        if (out) {
            var label = body.getAttribute("data-label-component") || "";
            var total = body.getAttribute("data-label-total") || "";
            out.textContent =
                label + ": " + result.component[0] + " → " + result.component[1] + " · " + total + ": " + result.total[0] + " → " + result.total[1];
            out.classList.toggle("is-invalid", Boolean(result.error));
        }
        return result;
    }

    function setText(root, selector, value) {
        var el = root.querySelector(selector);
        if (el) {
            el.textContent = value;
        }
        return el;
    }

    function fill(dialog, button, mode) {
        var form = formOf(dialog);
        var body = dialog.querySelector("[data-ese-concession-body]");
        if (!form || !body) {
            return;
        }
        form.reset();
        showError(form, "");
        var enrollment = form.querySelector("[data-ese-con-enrollment]");
        if (enrollment) {
            enrollment.value = button.getAttribute("data-enrollment") || "";
        }
        setText(body, "[data-ese-con-student]", button.getAttribute("data-student") || "—");
        if (mode === "revoke") {
            setText(body, "[data-ese-con-current]", button.getAttribute("data-concession") || "");
            var decider = button.getAttribute("data-decider") || "";
            setText(body, "[data-ese-con-decider]", decider);
            var line = body.querySelector("[data-ese-con-decider-line]");
            if (line) {
                line.hidden = !decider;
            }
            return;
        }
        body.setAttribute("data-current", button.getAttribute("data-current") || "0");
        body.setAttribute("data-cap", button.getAttribute("data-cap") || "0");
        body.setAttribute("data-raw-total", button.getAttribute("data-raw-total") || "0");
        var select = body.querySelector("[data-ese-con-decider]");
        if (select && window.EMSBootstrapSelect && select.dataset.bootstrapSelectReady === "true") {
            window.EMSBootstrapSelect.sync(select);
        }
        paintPreview(body);
    }

    function validate(form) {
        var body = form.querySelector("[data-ese-concession-body]");
        if (!body) {
            return "";
        }
        if (body.getAttribute("data-ese-concession-body") === "revoke") {
            var note = form.querySelector("[data-ese-con-note]");
            return note && note.value.trim() ? "" : body.getAttribute("data-msg-note") || "";
        }
        var amount = form.querySelector("[data-ese-con-amount]");
        var result = preview(stateOf(body), amount ? amount.value : "");
        if (!result.ok) {
            return result.error === "cap" ? capMessage(body, result.max) : body.getAttribute("data-msg-amount") || "";
        }
        var decider = form.querySelector("[data-ese-con-decider]");
        if (!decider || !decider.value) {
            return body.getAttribute("data-msg-decider") || "";
        }
        var file = form.querySelector("[data-ese-con-evidence]");
        if (!file || !file.files || !file.files.length) {
            return body.getAttribute("data-msg-document") || "";
        }
        return "";
    }

    if (DELEGATE) {
        DELEGATE.on("click", "[data-ese-concession-open]", function (event, button) {
            var mode = button.getAttribute("data-ese-concession-open") === "revoke" ? "revoke" : "grant";
            var dialog = document.getElementById(mode === "revoke" ? "eseConcessionRevokeDialog" : "eseConcessionDialog");
            if (!dialog) {
                return;
            }
            event.preventDefault();
            fill(dialog, button, mode);
            if (window.EMSOverlay) {
                window.EMSOverlay.open(dialog);
            } else {
                dialog.hidden = false;
            }
        });
        DELEGATE.on("input", "[data-ese-con-amount]", function (event, input) {
            var body = input.closest("[data-ese-concession-body]");
            if (body) {
                paintPreview(body);
            }
        });
        DELEGATE.on("submit", "[data-ese-concession-form]", function (event, form) {
            var message = validate(form);
            showError(form, message);
            if (message) {
                event.preventDefault();
            }
        });
    }

    window.EMSExamScoreEntryConcession = { maxAmount: maxAmount, preview: preview, validate: validate };
})(window, document);
