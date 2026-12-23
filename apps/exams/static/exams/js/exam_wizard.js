/* =========================================================================
   exam_wizard.js — Yeni imtahan sehrbazı (4 addım) naviqasiyası + aydın xəta.

   exam_create_edit_modal.js form-u modal-a inject edəndə `bindModalForm()`
   bu modulun `window.EMSExamWizard.init(form)`-unu çağırır. Modul:
     • addımlar arası keçid (rail / Geri / Növbəti / Yadda saxla),
     • addım-əsaslı minimal validasiya (1-ci addımda ad mütləqdir),
     • server 400 qaytaranda `.field-error`-ları toplayıb yuxarıda AYDIN xəta
       xülasəsi qurur və ilk xətalı addıma keçirir, sahələri işıqlandırır.
   Heç bir sahə adı/ID dəyişdirilmir — yalnız görünüş/naviqasiya.
   ========================================================================= */
(function () {
    "use strict";

    function i18n(key, fallback) {
        var dict = window.EXAM_WIZARD_I18N || {};
        return dict[key] || fallback;
    }

    function clearTransientError(formGroup) {
        if (!formGroup) {
            return;
        }
        formGroup.classList.remove("is-invalid");
        var transient = formGroup.querySelector(".field-error[data-ew-transient]");
        if (transient) {
            transient.parentNode.removeChild(transient);
        }
    }

    function markInvalid(input, message) {
        if (!input) {
            return;
        }
        var formGroup = input.closest(".form-group") || input.parentNode;
        if (!formGroup) {
            return;
        }
        formGroup.classList.add("is-invalid");
        // Keçici mesaj təzələnir (R1: «bitmə < başlama» → «müddət pəncərədən uzun»
        // kimi dəyişə bilər); server xətası (transient olmayan) olduğu kimi qalır.
        var stale = formGroup.querySelector(".field-error[data-ew-transient]");
        if (stale && message && stale.textContent !== message) {
            stale.parentNode.removeChild(stale);
        }
        if (message && !formGroup.querySelector(".field-error")) {
            var div = document.createElement("div");
            div.className = "field-error";
            div.setAttribute("data-ew-transient", "1");
            div.textContent = message;
            formGroup.appendChild(div);
        }
    }

    function EMSExamWizardInit(form) {
        if (!form) {
            return;
        }
        var panels = Array.prototype.slice.call(form.querySelectorAll("[data-ew-panel]"));
        if (!panels.length) {
            return;
        }
        var steps = Array.prototype.slice.call(form.querySelectorAll("[data-ew-step-nav]"));
        var dots = Array.prototype.slice.call(form.querySelectorAll("[data-ew-mstep] .ew-msdot"));
        var titleEl = form.querySelector("[data-ew-title]");
        var descEl = form.querySelector("[data-ew-desc]");
        var progEl = form.querySelector("[data-ew-prog]");
        var backBtn = form.querySelector("[data-ew-back]");
        var nextBtn = form.querySelector("[data-ew-next]");
        var submitBtn = form.querySelector("[data-ew-submit]");
        var errBox = form.querySelector("[data-ew-errors]");
        var total = panels.length;
        var current = 0;
        // Redaktə rejimində Yadda saxla bütün addımlarda görünür (sonuncunu
        // gözləmədən saxlamaq olsun); yaratmada yalnız son addımda.
        var editing = form.getAttribute("data-editing") === "1";

        var stepWord = i18n("step", gettext("Addım"));

        /* «Təkrar imtahan (25%)» seçilibsə tələbə siyahısı modulu (retake_students.js), yoxsa null. */
        function retakeModule() {
            var api = window.EMSExamCreateEditModal && window.EMSExamCreateEditModal.retakeStudents;
            return api && api.isRetake(form) ? api : null;
        }

        function setTitleFor(index) {
            var panel = panels[index];
            if (titleEl && panel.getAttribute("data-ew-step-title")) {
                titleEl.textContent = panel.getAttribute("data-ew-step-title");
            }
            if (descEl && panel.getAttribute("data-ew-step-desc")) {
                descEl.textContent = panel.getAttribute("data-ew-step-desc");
            }
        }

        function render() {
            panels.forEach(function (panel, i) {
                panel.classList.toggle("is-active", i === current);
            });
            steps.forEach(function (step, i) {
                step.classList.toggle("is-active", i === current);
                step.classList.toggle("is-done", i < current);
                // Ekran oxuyucu üçün cari addım (ems_ui stepnav dili).
                if (i === current) {
                    step.setAttribute("aria-current", "step");
                } else {
                    step.removeAttribute("aria-current");
                }
            });
            dots.forEach(function (dot, i) {
                dot.classList.toggle("is-on", i === current);
                dot.classList.toggle("is-done", i < current);
            });
            setTitleFor(current);
            if (progEl) {
                progEl.textContent = stepWord + " " + (current + 1) + " / " + total;
            }
            var isLast = current === total - 1;
            if (backBtn) {
                backBtn.hidden = current === 0;
            }
            if (nextBtn) {
                nextBtn.hidden = isLast;
            }
            if (submitBtn) {
                submitBtn.hidden = !isLast && !editing;
            }
            if (isLast) {
                populateReview();
            }
        }

        /* ── yekun icmal: son addımda formanın xülasəsini göstər ── */
        function reviewFieldText(selector) {
            var el = form.querySelector(selector);
            if (!el) {
                return "";
            }
            /* Kilidli kateqoriya (yalnız «Sınaq»): gizli input xam dəyəri («quiz») daşıyır,
               xülasədə isə oxunan etiket görünməlidir (2026-10-14). */
            if (el.dataset && el.dataset.ewDisplay) {
                return el.dataset.ewDisplay.trim();
            }
            if (el.tagName === "SELECT") {
                var opt = el.options[el.selectedIndex];
                return opt ? (opt.textContent || "").trim() : "";
            }
            return (el.value || "").trim();
        }

        function populateReview() {
            var review = form.querySelector("[data-ew-review]");
            var grid = form.querySelector("[data-ew-review-grid]");
            if (!review || !grid) {
                return;
            }
            var dash = "—";
            var subjectSel = form.querySelector("[data-exam-subject-native]");
            var subjectOpt = subjectSel ? subjectSel.querySelector("option[value]") : null;
            var subjectText = subjectOpt ? (subjectOpt.textContent || "").trim() : "";
            var isPublic = form.querySelector('[name="is_public"]');
            // 2026-09-14 (W4 `w4wizard`, R2): reyestr qrupları + (varsa) köhnə kohortlar.
            var unitsCount = form.querySelector("#createExamUnitsCount");
            var groupsCount = form.querySelector("#createExamGroupsCount");
            var usersCount = form.querySelector("#createExamUsersCount");
            var supervision = form.querySelector('[name="supervision_enabled"]');
            var typeOption = form.querySelector(".js-create-exam-type-option:checked");
            var typeLabel = typeOption ? form.querySelector('label[for="' + typeOption.id + '"] .ew-tc-name') : null;

            var recipients;
            var retake = retakeModule();
            if (retake) {
                recipients = i18n("reviewStudents", gettext("Tələbələr")) + ": " + retake.selectedCount(form);
            } else if (isPublic && isPublic.checked) {
                recipients = i18n("reviewPublic", gettext("Hamıya açıq"));
            } else {
                var g = String((unitsCount ? parseInt(unitsCount.textContent, 10) || 0 : 0) +
                    (groupsCount ? parseInt(groupsCount.textContent, 10) || 0 : 0));
                var u = usersCount ? usersCount.textContent : "0";
                recipients = i18n("reviewGroups", gettext("Qruplar")) + ": " + g + " · " +
                    i18n("reviewStudents", gettext("Tələbələr")) + ": " + u;
            }

            var rows = [
                [i18n("reviewName", gettext("Ad")), reviewFieldText('[name="title"]') || dash],
                [i18n("reviewType", gettext("Tip")), (typeLabel ? typeLabel.textContent.trim() : "") || dash],
                [i18n("reviewCategory", gettext("Kateqoriya")), reviewFieldText('[name="exam_type_extended"]') || dash],
                [i18n("reviewSubject", gettext("Fənn")), subjectText || dash],
                [i18n("reviewStart", gettext("Başlama")), reviewFieldText('[name="start_datetime"]') || dash],
                [i18n("reviewEnd", gettext("Bitmə")), reviewFieldText('[name="end_datetime"]') || dash],
                [i18n("reviewDuration", gettext("Müddət (dəq)")), reviewFieldText('[name="total_duration_minutes"]') || dash],
                [i18n("reviewQuestions", gettext("Sual sayı")), reviewFieldText('[name="random_question_count"]') || dash],
                [i18n("reviewSupervision", gettext("Nəzarət")),
                    supervision && supervision.checked ? i18n("reviewOn", gettext("Aktiv")) : i18n("reviewOff", gettext("Deaktiv"))],
                [i18n("reviewRecipients", gettext("Alıcılar")), recipients]
            ];

            grid.innerHTML = "";
            rows.forEach(function (row) {
                var dt = document.createElement("dt");
                dt.textContent = row[0];
                var dd = document.createElement("dd");
                dd.textContent = row[1];
                grid.appendChild(dt);
                grid.appendChild(dd);
            });

            maybeWarnQuestionCount(review);
        }

        function maybeWarnQuestionCount(review) {
            var warn = review.querySelector("[data-ew-review-warn]");
            var url = review.getAttribute("data-available-count-url");
            if (!warn) {
                return;
            }
            var requestedInput = form.querySelector('[name="random_question_count"]');
            var requested = requestedInput ? parseInt(requestedInput.value, 10) : NaN;
            if (!url || isNaN(requested) || requested <= 0) {
                warn.hidden = true;
                return;
            }
            fetch(url, { headers: { "X-Requested-With": "XMLHttpRequest" } })
                .then(function (r) { return r.ok ? r.json() : { count: 0 }; })
                .then(function (data) {
                    var available = (data && data.count) || 0;
                    if (available && requested > available) {
                        warn.textContent = i18n("reviewCountWarn", gettext("Sistemdə yalnız {n} sual var."))
                            .replace("{n}", available);
                        warn.hidden = false;
                    } else {
                        warn.hidden = true;
                    }
                })
                .catch(function () { warn.hidden = true; });
        }

        function goTo(index) {
            current = Math.max(0, Math.min(index, total - 1));
            render();
            var body = form.querySelector(".ew-pane-body");
            if (body) {
                body.scrollTop = 0;
            }
        }

        /* ── vaxt / say əlaqəli qaydalar (R1) — yalnız hər iki dəyər dolu olanda ── */
        /* 2026-10-08: sahə artıq «gg.aa.iiii ss:dd» mətnidir (static/js/ems_datetime.js,
           EMSDateTime) — ISO da (köhnə render / API) qəbul olunur. */
        function parseLocalDateTime(input) {
            var value = input ? (input.value || "").trim() : "";
            var api = window.EMSDateTime;
            if (api && typeof api.parse === "function") {
                var res = api.parse(value);
                return res.ok ? api.toDate(res.parts) : null;
            }
            var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
            if (!m) {
                return null;
            }
            return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, 0);
        }

        /* Dolu, amma oxunmayan tarix-saat: «seçin» yox, NƏ səhv olduğunu de
           (format / belə tarix yoxdur / saat 24 formatında / saat yazılmayıb). */
        function requireDateTime(input, emptyMessage) {
            if (!input) {
                return null;
            }
            var value = (input.value || "").trim();
            if (!value) {
                markInvalid(input, emptyMessage);
                return input;
            }
            var api = window.EMSDateTime;
            if (api && typeof api.validate === "function") {
                var res = api.validate(input);
                if (!res.ok) {
                    markInvalid(input, res.message);
                    return input;
                }
            }
            var group = input.closest(".form-group");
            if (group) {
                clearTransientError(group);
            }
            return null;
        }

        function validateTimingRelations(startInput, endInput, durationInput, countInput) {
            var errors = [];
            var start = parseLocalDateTime(startInput);
            var end = parseLocalDateTime(endInput);
            var windowMinutes = null;
            if (start && end) {
                if (end.getTime() <= start.getTime()) {
                    errors.push({
                        input: endInput,
                        message: i18n("endAfterStart", gettext("Bitmə vaxtı başlama vaxtından sonra olmalıdır."))
                    });
                } else {
                    windowMinutes = Math.round((end.getTime() - start.getTime()) / 60000);
                }
            }
            var duration = durationInput && (durationInput.value || "").trim() !== "" ?
                Number(durationInput.value) : NaN;
            if (!isNaN(duration) && duration <= 0) {
                errors.push({
                    input: durationInput,
                    message: i18n("durationPositive", gettext("Müddət 0-dan böyük olmalıdır."))
                });
            } else if (!isNaN(duration) && windowMinutes !== null && duration > windowMinutes) {
                errors.push({
                    input: durationInput,
                    message: i18n("durationWithinWindow", gettext("Müddət imtahan pəncərəsindən ({n} dəq) uzun ola bilməz."))
                        .replace("{n}", String(windowMinutes))
                });
            }
            var count = countInput && (countInput.value || "").trim() !== "" ? Number(countInput.value) : NaN;
            if (!isNaN(count) && (count < 0 || Math.floor(count) !== count)) {
                errors.push({
                    input: countInput,
                    message: i18n("questionCountInvalid", gettext("Sual sayı mənfi ola bilməz (0 = bütün suallar)."))
                });
            }
            return errors;
        }

        /* ── addım-əsaslı məcburi sahələr ──
           Addım 1 (əsaslar): ad, imtahan növü (kateqoriya), fənn.
           Addım 2 (vaxt): başlama və son təhvil vaxtı.
           Sahə boş qalarsa növbəti addıma keçid bağlanır. */
        /* Fənn yalnız Final/Midterm kateqoriyasında məcburidir (sahib 2026-10-11) — ulduz da ona görə görünür. */
        var SUBJECT_REQUIRED_CATEGORIES = ["final", "midterm", "retake_25"];
        function subjectRequired() {
            var category = form.querySelector('[name="exam_type_extended"]');
            return !!category && SUBJECT_REQUIRED_CATEGORIES.indexOf(category.value) !== -1;
        }
        function syncSubjectRequired() {
            var star = form.querySelector("[data-ew-subject-req]");
            if (star) {
                star.hidden = !subjectRequired();
            }
            if (!subjectRequired()) {
                var group = form.querySelector("[data-ew-subject-group]");
                if (group && group.querySelector("[data-ew-transient]")) {
                    clearTransientError(group);
                }
            }
        }

        function validateStep(index) {
            var firstInvalid = null;

            function requireField(input, message, focusTarget) {
                if (!input) {
                    return;
                }
                var group = input.closest(".form-group");
                if (!(input.value || "").trim()) {
                    markInvalid(input, message);
                    if (!firstInvalid) {
                        firstInvalid = focusTarget || input;
                    }
                } else if (group) {
                    clearTransientError(group);
                }
            }

            if (index === 0) {
                requireField(
                    form.querySelector('[name="title"]'),
                    i18n("titleRequired", gettext("İmtahan adı mütləqdir."))
                );
                requireField(
                    form.querySelector('[name="exam_type_extended"]'),
                    i18n("categoryRequired", gettext("Kateqoriyanı seçin."))
                );
                /* Sahib 2026-10-11: fənn yalnız Final/Midterm-də məcburidir (jurnala bal yazılır — server
                   `ExamForm.clean` ilə eyni qayda); Sınaq və digərlərində fənnə bağlamaq istəyə görədir. */
                if (subjectRequired()) {
                    requireField(
                        form.querySelector("[data-exam-subject-native]"),
                        i18n("subjectRequired", gettext("Fənn seçilməlidir.")),
                        form.querySelector("#createExamSubjectSearch")
                    );
                }
            } else if (index === 1) {
                var startInput = form.querySelector('[name="start_datetime"]');
                var endInput = form.querySelector('[name="end_datetime"]');
                var durationInput = form.querySelector('[name="total_duration_minutes"]');
                var countInput = form.querySelector('[name="random_question_count"]');
                [
                    requireDateTime(startInput, i18n("startRequired", gettext("Başlama vaxtını seçin."))),
                    requireDateTime(endInput, i18n("endRequired", gettext("Bitmə vaxtını seçin.")))
                ].forEach(function (bad) {
                    if (bad && !firstInvalid) {
                        firstInvalid = bad;
                    }
                });
                requireField(durationInput, i18n("durationRequired", gettext("İmtahanın ümumi müddətini yazın.")));
                /* 2026-09-14 (W4 `w4wizard`, R1): əlaqəli qaydalar da KLİENTDƏ tutulur —
                   əvvəl «bitmə < başlama» server 400-ü ilə gəlib sehrbazı 1-ci addıma
                   qaytarırdı (xəta 2-ci addımındır). Qaydalar: bitmə > başlama;
                   müddət pəncərədən uzun olmasın; sual sayı mənfi olmasın (0 = bütün
                   suallar — server semantikası). */
                var relErrors = validateTimingRelations(startInput, endInput, durationInput, countInput);
                relErrors.forEach(function (item) {
                    markInvalid(item.input, item.message);
                    if (!firstInvalid) {
                        firstInvalid = item.input;
                    }
                });
            }

            var retakeList = index === 2 ? retakeModule() : null;
            if (retakeList && !retakeList.selectedCount(form)) {
                var retakeBlock = form.querySelector("[data-ew-retake-block]");
                firstInvalid = retakeBlock.querySelector("[data-rt-search]");
                markInvalid(firstInvalid, retakeBlock.getAttribute("data-text-required"));
            }

            /* Sahib 2026-12-23: 25% icazəsi olmayan seçilibsə — xəbərdarlıq pəncərəsi, irəli keçilmir. */
            if (retakeList && !firstInvalid && !retakeList.checkPermits(form)) {
                return false;
            }

            if (firstInvalid) {
                try {
                    firstInvalid.focus();
                } catch (err) {
                    /* gizli/oxunmayan sahə fokuslana bilməz — xəta xülasəsi bəsdir */
                }
                return false;
            }
            return true;
        }

        if (nextBtn) {
            nextBtn.addEventListener("click", function () {
                if (validateStep(current)) {
                    goTo(current + 1);
                }
            });
        }

        /* ── sahə düzəldilən kimi keçici xəta silinir (növbəti klikini gözləmir);
           serverdən gələn (transient olmayan) xəta isə qalır. Fənn/kateqoriya
           dəyəri gizli select-ə yazılıb `change` ilə bildirilir — o da tutulur. */
        function clearOnFix(event) {
            var field = event.target;
            if (!field || !field.closest) {
                return;
            }
            var group = field.closest(".form-group.is-invalid");
            if (!group) {
                return;
            }
            if (group.querySelector(".field-error:not([data-ew-transient])")) {
                return; // server xətası — yalnız yenidən göndərəndə təsdiqlənir
            }
            var control = group.querySelector("input:not([type=hidden]), select, textarea");
            var native = group.querySelector("[data-exam-subject-native]") || control;
            if (native && (native.value || "").trim()) {
                clearTransientError(group);
            }
        }
        form.addEventListener("input", clearOnFix);
        form.addEventListener("change", clearOnFix);
        form.addEventListener("change", function (event) {
            if (event.target && event.target.name === "exam_type_extended") {
                syncSubjectRequired();
            }
        });
        syncSubjectRequired();
        if (backBtn) {
            backBtn.addEventListener("click", function () {
                goTo(current - 1);
            });
        }
        steps.forEach(function (step, i) {
            step.addEventListener("click", function () {
                // İrəli getmək üçün cari addım keçərli olmalıdır; geriyə sərbəst.
                if (i > current && !validateStep(current)) {
                    return;
                }
                goTo(i);
            });
        });

        /* ── imtahan kodu: təsadüfi 6 rəqəm yarat ── */
        var genBtn = form.querySelector("[data-ew-gencode]");
        if (genBtn) {
            genBtn.addEventListener("click", function () {
                var codeInput = form.querySelector('[name="access_code"]');
                if (!codeInput) {
                    return;
                }
                codeInput.value = String(Math.floor(100000 + Math.random() * 900000));
                codeInput.dispatchEvent(new Event("input", { bubbles: true }));
                codeInput.focus();
            });
        }

        /* ── server 400: xətaları topla, xülasə qur, ilk xətalı addıma keç ── */
        function collectErrors() {
            var items = [];
            panels.forEach(function (panel, index) {
                panel.querySelectorAll(".field-error").forEach(function (errEl) {
                    var text = (errEl.textContent || "").trim();
                    if (!text) {
                        return;
                    }
                    var group = errEl.closest(".form-group");
                    if (group) {
                        group.classList.add("is-invalid");
                    }
                    var field = group ? group.querySelector("input, select, textarea") : null;
                    items.push({ panel: index, text: text, field: field });
                });
            });
            var nonField = form.querySelector(".ew-nonfield");
            if (nonField && nonField.textContent.trim()) {
                items.unshift({ panel: 0, text: nonField.textContent.trim(), field: null });
            }
            return items;
        }

        function showErrorSummary(items) {
            if (!errBox) {
                return;
            }
            var list = errBox.querySelector("[data-ew-errlist]");
            var head = errBox.querySelector("[data-ew-errcount]");
            if (head) {
                head.textContent = i18n("errorsTitle", gettext("Zəhmət olmasa aşağıdakı xətaları düzəldin:"));
            }
            if (list) {
                list.innerHTML = "";
                items.forEach(function (item) {
                    var li = document.createElement("li");
                    var a = document.createElement("a");
                    a.textContent = item.text;
                    a.addEventListener("click", function () {
                        goTo(item.panel);
                        if (item.field) {
                            item.field.focus();
                        }
                    });
                    li.appendChild(a);
                    list.appendChild(li);
                });
            }
            errBox.hidden = false;
        }

        var errors = collectErrors();
        /* R1: server 400 cavabı xətanın OLDUĞU addımı/sahəni bildirir
           (`data-ew-error-step` / `data-ew-error-field`, JSON-da `step`/`field`).
           Qeyri-sahə xətası (məs. «bitmə başlamadan sonra olmalıdır») əvvəl
           həmişə 1-ci addıma aparırdı — indi 2-ci addıma keçib bitmə sahəsini
           fokuslayır. */
        var serverStep = parseInt(form.getAttribute("data-ew-error-step"), 10);
        var serverField = form.getAttribute("data-ew-error-field") || "";
        if (errors.length) {
            showErrorSummary(errors);
            if (!isNaN(serverStep) && serverStep >= 0 && serverStep < total) {
                goTo(serverStep);
                var serverInput = serverField ? form.querySelector('[name="' + serverField + '"]') : null;
                if (serverInput) {
                    var serverGroup = serverInput.closest(".form-group");
                    if (serverGroup) {
                        serverGroup.classList.add("is-invalid");
                    }
                    try {
                        serverInput.focus();
                    } catch (err) {
                        /* gizli sahə (məs. çoxseçimli select) fokuslana bilməz */
                    }
                }
            } else {
                goTo(errors[0].panel);
            }
        } else {
            if (errBox) {
                errBox.hidden = true;
            }
            goTo(0);
        }
    }

    window.EMSExamWizard = { init: EMSExamWizardInit };
})();
