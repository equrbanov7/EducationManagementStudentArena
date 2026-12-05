/* =========================================================================
   «Yekun imtahan nəticələri» — «Səhv var? RİM-ə yaz» modalı (sahib 2026-12-06).

   Əsas skript (exam_center_results.js) kökdə `efr:report` hadisəsi yayır: `detail = {row, period}`
   (row = cədvəl sətri və ya ümumi müraciət üçün null). Bu fayl `#efr-apply` dialoqunu doldurub açır və
   göndərəndə `applications:create`-ə (`kind=texniki` → RİM, «Texniki problem») POST edir.
   AJAX-SAFE: EMSReady (idempotent: kök `_efrApplyBound`), null-safe.
   ========================================================================= */
(function (window, document) {
    "use strict";

    function readI18n() {
        var node = document.getElementById("efr-i18n");
        try {
            return node ? JSON.parse(node.textContent) : {};
        } catch (error) {
            return {};
        }
    }

    function el(tag, text) {
        var node = document.createElement(tag);
        node.textContent = text === undefined || text === null ? "" : String(text);
        return node;
    }

    function fmt(value) {
        if (value === null || value === undefined || value === "") {
            return "—";
        }
        return String(value).replace(".", ",");
    }

    function csrf(form) {
        var token = form.querySelector("input[name='csrfmiddlewaretoken']");
        if (token) {
            return token.value;
        }
        return window.EMSCore && window.EMSCore.getCookie ? window.EMSCore.getCookie("csrftoken") : "";
    }

    function setup(root) {
        if (!root || root._efrApplyBound) {
            return;
        }
        var dialog = document.getElementById("efr-apply");
        var form = dialog ? dialog.querySelector("form") : null;
        if (!form) {
            return;
        }
        root._efrApplyBound = true;
        var T = readI18n();
        var current = { row: null, period: null };
        var error = form.querySelector("[data-ems-form-error]");
        var text = form.querySelector("[data-efr-apply-text]");
        var subject = form.querySelector("[data-efr-apply-subject]");
        var ctx = form.querySelector("[data-efr-apply-context]");

        function showError(message) {
            if (error) {
                error.textContent = message || "";
                error.hidden = !message;
            }
        }

        function contextLines() {
            var row = current.row;
            var lines = [];
            if (current.period) {
                lines.push([T.ctx_period, current.period.label]);
            }
            if (row) {
                lines.push([T.ctx_student, row.name + " (" + row.username + ")"]);
                lines.push([T.ctx_group, row.group || "—"]);
                lines.push([T.ctx_subject, row.subject + (row.kind_label ? " — " + row.kind_label : "")]);
                var total = fmt(row.total) + (row.letter ? " (" + row.letter + ")" : "");
                lines.push([T.ctx_scores, [fmt(row.entry), fmt(row.exam), fmt(row.appeal), total].join(" / ")]);
            }
            return lines;
        }

        function open(detail) {
            if (!window.EMSOverlay) {
                return;
            }
            current = { row: (detail && detail.row) || null, period: (detail && detail.period) || null };
            var lines = contextLines();
            if (ctx) {
                ctx.textContent = "";
                lines.forEach(function (pair) {
                    ctx.appendChild(el("dt", pair[0]));
                    ctx.appendChild(el("dd", pair[1]));
                });
                ctx.hidden = !lines.length;
            }
            if (subject) {
                subject.value = current.row
                    ? (T.subject_prefix + ": " + current.row.name + " — " + current.row.subject).slice(0, 190)
                    : T.general_subject;
            }
            showError("");
            if (text) {
                text.value = "";
            }
            window.EMSOverlay.open(dialog);
            if (text) {
                text.focus();
            }
        }

        root.addEventListener("efr:report", function (event) {
            open(event.detail);
        });

        form.addEventListener("submit", function (event) {
            event.preventDefault();
            var message = ((text && text.value) || "").trim();
            if (message.length < 20) {
                showError(T.too_short);
                return;
            }
            var lines = contextLines().map(function (pair) {
                return pair[0] + ": " + pair[1];
            });
            var data = new FormData();
            data.append("kind", "texniki");
            data.append("subject", (subject && subject.value) || T.general_subject);
            data.append("body", (lines.length ? lines.join("\n") + "\n\n" : "") + message);
            var submit = form.querySelector("button[type='submit']");
            if (submit) {
                submit.disabled = true;
            }
            fetch(root.getAttribute("data-apply-url"), {
                method: "POST",
                body: data,
                credentials: "same-origin",
                headers: { "X-Requested-With": "XMLHttpRequest", "X-CSRFToken": csrf(form) }
            })
                .then(function (response) {
                    return response.json().catch(function () { return { ok: false }; });
                })
                .then(function (payload) {
                    if (submit) {
                        submit.disabled = false;
                    }
                    if (payload && payload.ok) {
                        window.EMSOverlay.close(dialog);
                        if (window.EMSToast) {
                            window.EMSToast.show(T.sent, "success");
                        }
                        return;
                    }
                    var messages = [];
                    var errors = (payload && payload.errors) || {};
                    Object.keys(errors).forEach(function (key) {
                        if (key !== "code") {
                            messages = messages.concat(errors[key]);
                        }
                    });
                    showError(messages.join(" ") || T.send_failed);
                })
                .catch(function () {
                    if (submit) {
                        submit.disabled = false;
                    }
                    showError(T.send_failed);
                });
        });
    }

    function init() {
        document.querySelectorAll("[data-efr]").forEach(setup);
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(init);
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})(window, document);
