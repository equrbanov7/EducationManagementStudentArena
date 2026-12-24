/*
 * exam_score_entry_concession.js — «İmtahan balının daxil edilməsi»: «Güzəşt» xanası və dialoqu (sahib 2026-12-08).
 *
 * Sahib: «Güzəşt o balın üzərinə gəlir, yekunu keçməsin — tələbə 70 yığıb, güzəşt 2 → 72».
 * Server qaydası `apps/registrar/exam_score_concession.py` (+ `_input.py`); bu fayl yalnız UX-dir:
 *   · sətrin «+» / «+2» düyməsi (`data-ese-concession-open="grant|revoke"`) dialoqu sətrin data-atributları ilə
 *     doldurub açır (`EMSOverlay`). 2026-12-09 (prod: xana «—», klik heç nə etmirdi): düymə HƏR sətirdədir;
 *     `data-blocked="no_score|locked"` olduqda sahələr gizlənir, aydın mesaj görünür, «Təsdiq» söndürülür;
 *   · canlı önbaxış «İmtahan: 31 → 33 · Yekun: 70 → 72» və tavan: komponent + güzəşt ≤ maks, yekun ≤ 100 —
 *     aşanda «Ən çox N bal güzəşt verilə bilər» (server eyni mesajla rədd edir);
 *   · «Kim daxil edib / kimin qərarı ilə» siyahısı (layihənin select komponenti) + şəxs siyahıda yoxdursa sərbəst
 *     «ad soyad» (`granter_name`, yazılıbsa seçimdən üstündür);
 *   · göndərmədən əvvəl yoxlama: məbləğ, şəxs (seçim və ya ad + soyad), səbəb, SƏNƏD (PDF / Word / şəkil, ölçü);
 *     ləğvdə qeyd məcburi.
 *   · `window.EMSExamScoreEntryConcession` — saf funksiyalar (jsdom testi).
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

    /* Ad + soyad: boşluqları sıxışdır, ən azı iki söz. */
    function cleanName(raw) {
        return String(raw == null ? "" : raw).split(/\s+/).filter(Boolean).join(" ");
    }

    function nameOk(raw) {
        return cleanName(raw).split(" ").length >= 2;
    }

    /* Sənəd: "" (qaydasındadır) | "missing" | "type" | "size". `accept` — ".pdf,.doc,.docx". */
    function documentError(file, accept, maxMb) {
        if (!file) {
            return "missing";
        }
        var name = String(file.name || "").toLowerCase();
        var allowed = String(accept || "").split(",").filter(Boolean);
        var okType = allowed.some(function (ext) {
            return name.slice(-ext.length) === ext.trim().toLowerCase();
        });
        if (!okType) {
            return "type";
        }
        if (Number(maxMb) > 0 && Number(file.size) > Number(maxMb) * 1024 * 1024) {
            return "size";
        }
        return "";
    }

    function msg(body, key) {
        return body.getAttribute("data-msg-" + key) || "";
    }

    function capMessage(body, max) {
        return msg(body, "cap").replace("__N__", String(max));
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

    /* `data-blocked` → mesaj; sahələr gizlənir, «Təsdiq» söndürülür (klik heç vaxt «heç nə» etmir). */
    function applyBlock(form, body, blocked) {
        var message = blocked === "no_score" ? msg(body, "no-score") : blocked === "locked" ? msg(body, "locked") : "";
        var box = body.querySelector("[data-ese-con-blocked]");
        if (box) {
            box.textContent = message;
            box.hidden = !message;
        }
        var fields = body.querySelector("[data-ese-con-fields]");
        if (fields) {
            fields.hidden = Boolean(message);
        }
        var submit = form.querySelector('[type="submit"]');
        if (submit) {
            submit.disabled = Boolean(message);
        }
        body.setAttribute("data-blocked", message ? blocked : "");
    }

    function rowIsDirty(button) {
        var row = button.closest ? button.closest("[data-ese-row]") : null;
        return Boolean(row && row.classList.contains("is-dirty"));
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
        /* 2026-12-24: 25% balının güzəşti eyni dialoqdadır — düymə hədəfi və önbaxışın adını verir. */
        var target = form.querySelector("[data-ese-con-target]");
        if (target) {
            target.value = button.getAttribute("data-target-score") || "";
        }
        if (!body.hasAttribute("data-label-default")) {
            body.setAttribute("data-label-default", body.getAttribute("data-label-component") || "");
        }
        body.setAttribute("data-label-component", button.getAttribute("data-label") || body.getAttribute("data-label-default"));
        setText(body, "[data-ese-con-student]", button.getAttribute("data-student") || "—");
        applyBlock(form, body, button.getAttribute("data-blocked") || "");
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
        var dirty = body.querySelector("[data-ese-con-dirty]");
        if (dirty) {
            dirty.hidden = !rowIsDirty(button);
        }
        paintPreview(body);
    }

    function validate(form) {
        var body = form.querySelector("[data-ese-concession-body]");
        if (!body) {
            return "";
        }
        var blocked = body.getAttribute("data-blocked") || "";
        if (blocked) {
            return blocked === "locked" ? msg(body, "locked") : msg(body, "no-score");
        }
        if (body.getAttribute("data-ese-concession-body") === "revoke") {
            var revokeNote = form.querySelector("[data-ese-con-note]");
            return revokeNote && revokeNote.value.trim() ? "" : msg(body, "note");
        }
        var amount = form.querySelector("[data-ese-con-amount]");
        var result = preview(stateOf(body), amount ? amount.value : "");
        if (!result.ok) {
            return result.error === "cap" ? capMessage(body, result.max) : msg(body, "amount");
        }
        var granter = form.querySelector("[data-ese-con-granter]");
        var typed = granter ? cleanName(granter.value) : "";
        var decider = form.querySelector("[data-ese-con-decider]");
        if (typed ? !nameOk(typed) : !(decider && decider.value)) {
            return msg(body, "name");
        }
        var note = form.querySelector("[data-ese-con-note]");
        if (!note || !note.value.trim()) {
            return msg(body, "reason");
        }
        var input = form.querySelector("[data-ese-con-evidence]");
        var file = input && input.files && input.files.length ? input.files[0] : null;
        if (!file && body.getAttribute("data-doc-required") !== "1") {
            return ""; // 2026-12-15 (sahib): sənəd könüllüdür — server eyni açarı yoxlayır
        }
        var problem = documentError(file, body.getAttribute("data-accept"), body.getAttribute("data-max-mb"));
        if (problem) {
            return msg(body, problem === "missing" ? "document" : problem);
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

    window.EMSExamScoreEntryConcession = {
        maxAmount: maxAmount,
        preview: preview,
        validate: validate,
        nameOk: nameOk,
        documentError: documentError
    };
})(window, document);
