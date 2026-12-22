/*
 * exam_score_entry_chance.js — «İmtahan balının daxil edilməsi»: tələbənin ADINA klik → «İmtahan şansı» dialoqu
 * (sahib 2026-12-09). Final və midterm siyahısında (ad `data-ese-chance-open` daşıyırsa); 25 % səbəbi yalnız final.
 *
 *   · dialoq JSON-dan dolur (`GET accounts:exam_score_chance`): tələbə, 25 % xanasının vəziyyəti, verilmiş şanslar
 *     (kim / nə vaxt / sənəd), komponentin (final / midterm) imtahanları, səbəb kataloqu («Digər» sonda — mətn məcburi);
 *   · «Şansı ver» — multipart `EMSCore.fetchJSON` (`POST` eyni ünvan); server «İmtahan şansı ver» bölməsinin servisini
 *     işlədir (sənəd MƏCBURİ, səbəb qaydası, audit, bildiriş). Uğurda dialoq təzələnir və SƏTİR YERİNDƏ yenilənir:
 *     «Təkrar imtahan (25%)» xanası açılır (`data-on`, tooltip) — səhifə yenilənmir, heç bir bal toxunulmur;
 *   · erkən yoxlama (imtahan, səbəb, sənəd, qeyd, əmr) yalnız UX-dir — server eyni qaydanı tətbiq edir.
 *
 * CSP: inline yoxdur; mesajlar `[data-ese-chance-body]` data-atributlarından. AJAX-safe: `EMSDelegate` (açarlar
 * `click|[data-ese-chance-open]`, `keydown|[data-ese-chance-open]`, `change|[data-ese-chance-reason]`,
 * `submit|form[data-ese-chance-form]` — yalnız burada).
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;
    if (!DELEGATE) {
        return;
    }

    var current = { enrollment: "", data: null };

    function root() {
        return document.querySelector("[data-ese-root]");
    }

    function body() {
        return document.querySelector("[data-ese-chance-body]");
    }

    function msg(key) {
        var el = body();
        return el ? el.getAttribute("data-msg-" + key) || "" : "";
    }

    function attr(key) {
        var el = body();
        return el ? el.getAttribute("data-" + key) || "" : "";
    }

    function q(selector) {
        var el = body();
        return el ? el.querySelector(selector) : null;
    }

    function params() {
        var host = root();
        return {
            offering: host ? host.getAttribute("data-offering") || "" : "",
            org: host ? host.getAttribute("data-org") || "" : "",
            assessment: host ? host.getAttribute("data-assessment") || "final" : "final",
            enrollment: current.enrollment,
        };
    }

    function query() {
        var p = params();
        return Object.keys(p).map(function (key) {
            return encodeURIComponent(key) + "=" + encodeURIComponent(p[key]);
        }).join("&");
    }

    function show(el, on) {
        if (el) {
            el.hidden = !on;
        }
    }

    function setText(selector, text) {
        var el = q(selector);
        if (el) {
            el.textContent = text || "";
        }
        return el;
    }

    function error(text) {
        var el = setText("[data-ese-chance-error]", text);
        show(el, !!text);
    }

    function fillSelect(select, items, placeholder) {
        if (!select) {
            return;
        }
        select.textContent = "";
        var blank = document.createElement("option");
        blank.value = "";
        blank.textContent = placeholder || "—";
        select.appendChild(blank);
        items.forEach(function (item) {
            var option = document.createElement("option");
            option.value = String(item.value);
            option.textContent = item.label;
            option.disabled = !!item.disabled;
            select.appendChild(option);
        });
        select.value = items.length === 1 ? String(items[0].value) : "";
        if (window.EMSBootstrapSelect) {
            window.EMSBootstrapSelect.refresh(select);
        }
    }

    function grantItem(grant) {
        var li = document.createElement("li");
        li.className = "ese-history__item" + (grant.is_retake ? " is-correction" : "");
        var date = document.createElement("span");
        date.className = "ese-history__date";
        date.textContent = grant.date;
        li.appendChild(date);
        var badge = document.createElement("span");
        badge.className = "ems-badge " + (grant.is_retake ? "ems-badge--warning" : "ems-badge--info");
        badge.textContent = grant.reason;
        li.appendChild(badge);
        if (grant.by_document) {
            var basis = document.createElement("span");
            basis.className = "ems-badge ems-badge--neutral";
            basis.textContent = attr("label-by-document");
            li.appendChild(basis);
        }
        [grant.exam, grant.reference, grant.note].forEach(function (text) {
            if (text) {
                var span = document.createElement("span");
                span.className = "ese-history__note";
                span.textContent = text;
                li.appendChild(span);
            }
        });
        var by = document.createElement("span");
        by.className = "ese-history__by";
        by.textContent = attr("label-by") + ": " + (grant.by || "—");
        li.appendChild(by);
        [["document_url", "label-document"], ["receipt_url", "label-receipt"]].forEach(function (pair) {
            if (!grant[pair[0]]) {
                return;
            }
            var link = document.createElement("a");
            link.className = "ese-history__doc";
            link.href = grant[pair[0]];
            link.target = "_blank";
            link.rel = "noopener";
            link.textContent = attr(pair[1]);
            li.appendChild(link);
        });
        return li;
    }

    function reasonInfo() {
        var select = q("[data-ese-chance-reason]");
        var value = select ? select.value : "";
        return ((current.data && current.data.reasons) || []).filter(function (r) {
            return r.value === value;
        })[0] || null;
    }

    /* İmtahan siyahısı: bitmiş semestrdə 25 % üçün «Kağız üzərində təkrar imtahan» da seçilir. Seçim itmir. */
    function syncExams(form, info) {
        var data = current.data || {};
        var select = form.querySelector("[data-ese-chance-exam]");
        var exams = (data.exams || []).slice();
        if (data.paper_exam && info && info.is_retake) {
            exams.push(data.paper_exam);
        }
        var chosen = select ? select.value : "";
        fillSelect(select, exams.map(function (exam) {
            return { value: exam.id, label: exam.title + (exam.date ? " · " + exam.date : "") };
        }), exams.length ? "—" : msg("no-exam"));
        if (select && chosen && exams.some(function (exam) { return String(exam.id) === chosen; })) {
            select.value = chosen;
            if (window.EMSBootstrapSelect) {
                window.EMSBootstrapSelect.sync(select);
            }
        }
        return exams.length;
    }

    /* Seçilmiş səbəbə görə: 25 % qadağası (səbəbi), əmr sahələri, qeyd / «Digər» sərbəst mətni (məcburi). */
    function syncReason() {
        var form = q("form[data-ese-chance-form]");
        if (!form) {
            return;
        }
        var info = reasonInfo();
        var examCount = syncExams(form, info);
        var why = form.querySelector("[data-ese-chance-why]");
        if (why) {
            // Bağlıdırsa səbəbi; 25 % ödənişli müraciətsizdirsə sənəd yolunun izahı (sənəd məcburidir).
            var text = info ? (info.disabled ? info.why : info.hint || "") : "";
            why.textContent = text;
            show(why, !!text);
        }
        show(form.querySelector("[data-ese-chance-ref]"), !!(info && info.needs_reference));
        show(form.querySelector("[data-ese-chance-note-wrap]"), !!(info && info.needs_note));
        var label = form.querySelector("[data-ese-chance-note-label]");
        if (label) {
            label.textContent = attr(info && info.free_text ? "label-free-text" : "label-note");
        }
        var submit = form.querySelector("[data-ese-chance-submit]");
        if (submit) {
            submit.disabled = !!(info && info.disabled) || !examCount;
        }
        error("");
    }

    /* Sətri yerində yenilə: 25 % xanaları açılır / bağlanır, tooltip serverin səbəbidir. */
    function updateRow(state) {
        var host = root();
        if (!host || !state) {
            return;
        }
        var row = host.querySelector('[data-ese-row][data-enrollment="' + current.enrollment + '"]');
        if (!row) {
            return;
        }
        [["score", state.score_on, state.score_why, state.needs_mode], ["appeal", state.appeal_on, state.appeal_why, ""]].forEach(
            function (cell) {
                var select = row.querySelector('[data-ese-rt="' + cell[0] + '"]');
                if (!select) {
                    return;
                }
                select.setAttribute("data-on", cell[1] ? "1" : "0");
                select.setAttribute("data-why", cell[2] || "");
                select.setAttribute("data-rt-mode", cell[3] || "");
            }
        );
        row.classList.toggle("has-retake-chance", !!state.granted);
        if (window.EMSExamScoreEntryRetake) {
            window.EMSExamScoreEntryRetake.apply(host);
        }
    }

    function render(data) {
        current.data = data;
        setText("[data-ese-chance-student]", data.student ? data.student.name : "—");
        setText("[data-ese-chance-username]", data.student ? data.student.username : "");
        var row = data.row || {};
        setText("[data-ese-chance-status]", data.row ? (row.score_on ? attr("label-retake-on") : row.score_why || "") : "");
        var list = q("[data-ese-chance-grants]");
        if (list) {
            list.textContent = "";
            (data.grants || []).forEach(function (grant) {
                list.appendChild(grantItem(grant));
            });
        }
        var empty = setText("[data-ese-chance-empty]", msg("empty"));
        show(empty, !(data.grants || []).length);
        var form = q("form[data-ese-chance-form]");
        if (form) {
            show(form, !!data.can_grant);
            form.reset();
            fillSelect(form.querySelector("[data-ese-chance-reason]"), (data.reasons || []).map(function (r) {
                return { value: r.value, label: r.label + (r.disabled ? " — " + r.why : ""), disabled: r.disabled };
            }));
            var reason = form.querySelector("[data-ese-chance-reason]");
            if (reason) {
                reason.value = "";
                if (window.EMSBootstrapSelect) {
                    window.EMSBootstrapSelect.sync(reason);
                }
            }
            syncReason();
        }
        updateRow(row);
    }

    function load(enrollment) {
        current.enrollment = enrollment;
        var core = window.EMSCore;
        var url = attr("url");
        if (!core || !url) {
            return Promise.resolve(null);
        }
        return core.fetchJSON(url + "?" + query()).then(function (data) {
            render(data || {});
            return data;
        });
    }

    function open(trigger) {
        var enrollment = trigger.getAttribute("data-ese-chance-open") || "";
        var dialog = document.getElementById("eseChanceDialog");
        if (!enrollment || !dialog) {
            return;
        }
        show(q("[data-ese-chance-msg]"), false);
        load(enrollment).then(function () {
            if (window.EMSOverlay) {
                window.EMSOverlay.open(dialog);
            } else {
                dialog.hidden = false;
            }
        }).catch(function (err) {
            var text = (err && err.payload && err.payload.error) || msg("load");
            if (window.EMSToast) {
                window.EMSToast.show(text, "error");
            }
        });
    }

    DELEGATE.on("click", "[data-ese-chance-open]", function (event, trigger) {
        event.preventDefault();
        open(trigger);
    });

    DELEGATE.on("keydown", "[data-ese-chance-open]", function (event, trigger) {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open(trigger);
        }
    });

    DELEGATE.on("change", "[data-ese-chance-reason]", function () {
        syncReason();
        error("");
    });

    /* Erkən yoxlama — boş mətn = keçdi. Server eyni qaydanı yenidən tətbiq edir. */
    function validate(form) {
        var info = reasonInfo();
        if (!info) {
            return msg("reason");
        }
        if (info.disabled) {
            return info.why;
        }
        if (!(form.querySelector("[data-ese-chance-exam]") || {}).value) {
            return msg("exam");
        }
        var note = ((form.querySelector("[data-ese-chance-note]") || {}).value || "").trim();
        var minimum = Number((current.data && current.data.note_min) || 10);
        if (info.needs_note && note.length < minimum) {
            return msg(info.free_text ? "free-text" : "note").replace("__N__", String(minimum));
        }
        if (info.needs_reference) {
            var number = ((form.querySelector("[data-ese-chance-ref-number]") || {}).value || "").trim();
            if (!number || !(form.querySelector("[data-ese-chance-ref-date]") || {}).value) {
                return msg("reference");
            }
        }
        var file = form.querySelector("[data-ese-chance-document]");
        if (!file || !file.files || !file.files.length) {
            return msg("document");
        }
        return "";
    }

    DELEGATE.on("submit", "form[data-ese-chance-form]", function (event, form) {
        event.preventDefault();
        // İkiqat klik / Enter təkrarı: cavab gələnə qədər ikinci göndəriş yoxdur (server də idempotentdir).
        if (form.getAttribute("data-pending") === "1") {
            return;
        }
        var problem = validate(form);
        if (problem) {
            error(problem);
            return;
        }
        var core = window.EMSCore;
        if (!core) {
            return;
        }
        var data = new window.FormData(form);
        var p = params();
        Object.keys(p).forEach(function (key) {
            data.set(key, p[key]);
        });
        var submit = form.querySelector("[data-ese-chance-submit]");
        if (submit) {
            submit.disabled = true;
        }
        form.setAttribute("data-pending", "1");
        core.fetchJSON(attr("url"), { method: "POST", body: data }).then(function (result) {
            render(result || {});
            var box = setText("[data-ese-chance-msg]", (result && result.message) || "");
            show(box, !!(result && result.message));
        }).catch(function (err) {
            error((err && err.payload && err.payload.error) || msg("load"));
        }).then(function () {
            form.removeAttribute("data-pending");
            if (submit && current.data && current.data.can_grant) {
                syncReason();
            }
        });
    });

    window.EMSExamScoreEntryChance = { open: open, render: render, validate: validate };
})(window, document);
