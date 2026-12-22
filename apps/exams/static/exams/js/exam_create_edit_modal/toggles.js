/* Exam create/edit form toggles and type picker helpers. */
(function (ns, window) {
    "use strict";

    function initAccessToggle(form) {
        if (!form) {
            return;
        }

        var isPublicCheckbox = form.querySelector('input[name="is_public"]');
        var accessBlock = form.querySelector("#createExamAccessRestrictions");
        if (!isPublicCheckbox || !accessBlock) {
            return;
        }

        function syncAccessBlock() {
            accessBlock.classList.toggle("is-hidden", isPublicCheckbox.checked);
        }

        syncAccessBlock();
        isPublicCheckbox.addEventListener("change", syncAccessBlock);
    }

    // Şablon izahı paneli: görünürlük `hidden`, sol zolağın rəngi sinif
    // modifikatoru ilə (CSP: inline style yazılmır — bax exam_wizard.css).
    var TEMPLATE_INFO_MODIFIERS = ["light", "medium", "strict"];

    function showModalTemplateInfo(form, templateSelect) {
        var infoPanel = form.querySelector("#modalSupervisionTemplateInfo");
        var infoTitle = form.querySelector("#modalSupervisionTemplateInfoTitle");
        var infoDesc = form.querySelector("#modalSupervisionTemplateInfoDesc");
        var infoFeatures = form.querySelector("#modalSupervisionTemplateInfoFeatures");
        if (!infoPanel || !templateSelect) {
            return;
        }

        var val = templateSelect.value;
        var templates =
            typeof window.MODAL_SUPERVISION_TPL_INFO === "object"
                ? window.MODAL_SUPERVISION_TPL_INFO
                : {};
        var tpl = templates[val];
        TEMPLATE_INFO_MODIFIERS.forEach(function (name) {
            infoPanel.classList.toggle("supervision-template-info--" + name, name === val);
        });
        if (!tpl || val === "custom") {
            infoPanel.hidden = true;
            return;
        }
        infoTitle.textContent = tpl.title || "";
        infoDesc.textContent = tpl.desc || "";
        infoFeatures.innerHTML = "";
        (tpl.features || []).forEach(function (f) {
            var li = document.createElement("li");
            li.textContent = f;
            infoFeatures.appendChild(li);
        });
        infoPanel.hidden = false;
    }

    function initSupervisionToggle(form) {
        if (!form) {
            return;
        }

        var enabledCheckbox = form.querySelector('input[name="supervision_enabled"]');
        var settingsBlock = form.querySelector("#modalSupervisionSettings");
        var templateSelect = form.querySelector('select[name="supervision_template"]');
        var customBlock = form.querySelector("#modalSupervisionCustomSettings");

        if (!enabledCheckbox || !settingsBlock) {
            return;
        }

        function syncSupervisionSettings() {
            settingsBlock.hidden = !enabledCheckbox.checked;
        }

        function syncSupervisionCustom() {
            if (!templateSelect || !customBlock) {
                return;
            }
            customBlock.hidden = templateSelect.value !== "custom";
        }

        syncSupervisionSettings();
        enabledCheckbox.addEventListener("change", syncSupervisionSettings);
        enabledCheckbox.addEventListener("click", function () {
            setTimeout(syncSupervisionSettings, 0);
        });

        if (templateSelect) {
            syncSupervisionCustom();
            templateSelect.addEventListener("change", syncSupervisionCustom);
            templateSelect.addEventListener("change", function () {
                showModalTemplateInfo(form, templateSelect);
            });
            showModalTemplateInfo(form, templateSelect);
        }
    }

    // Final/midterm imtahanlarında hər sual üçün standart vaxt (Kahoot tipli
    // canlı axın üçündür) məntiqsizdir — kateqoriya seçiminə görə gizlədirik.
    var SECURE_CATEGORY_VALUES = { final: true, midterm: true, retake_25: true };

    function initCategoryVisibility(form) {
        if (!form) {
            return;
        }

        // Kateqoriyadan ƏVVƏL: adi müəllimdə kateqoriya gizli sahədir (seçim yoxdur), yazılı say ona da lazımdır.
        initMixedCounts(form);

        var categorySelect = form.querySelector('select[name="exam_type_extended"]');
        if (!categorySelect) {
            return;
        }

        var hideForSecure = [
            form.querySelector("[data-ew-qtime-group]")
        ];

        function syncCategoryVisibility() {
            var isSecure = Boolean(SECURE_CATEGORY_VALUES[categorySelect.value]);
            hideForSecure.forEach(function (el) {
                if (el) {
                    el.hidden = isSecure;
                }
            });
        }

        syncCategoryVisibility();
        categorySelect.addEventListener("change", syncCategoryVisibility);
        initQuestionCountAutofill(form, categorySelect);
    }

    /* «Test + Yazılı» (sahib 2026-12-20): yazılı sual sayı sahəsi yalnız bu tipdə görünür; altında canlı
       bölgü («15 test + 5 yazılı sual»). Sərhədi server yoxlayır (exam_mixed_fields.py). */
    function initMixedCounts(form) {
        var group = form.querySelector("[data-mixed-count-group]");
        var typeSelect = form.querySelector('select[name="exam_type"]');
        if (!group || !typeSelect || group.getAttribute("data-mixed-bound") === "1") {
            return;
        }
        group.setAttribute("data-mixed-bound", "1");
        var written = group.querySelector('input[name="written_question_count"]');
        var total = form.querySelector('input[name="random_question_count"]');
        var split = group.querySelector("[data-mixed-split]");

        function sync() {
            group.hidden = typeSelect.value !== "mixed";
            if (!split || !written || !total) {
                return;
            }
            var all = parseInt(total.value, 10) || 0;
            var part = parseInt(written.value, 10) || 0;
            split.hidden = !(part > 0 && all > part);
            if (!split.hidden) {
                split.textContent = (split.getAttribute("data-template") || "")
                    .replace("{test}", String(all - part)).replace("{written}", String(part));
            }
        }

        typeSelect.addEventListener("change", sync);
        [written, total].forEach(function (input) {
            if (input) {
                input.addEventListener("input", sync);
                input.addEventListener("change", sync);
            }
        });
        sync();
    }

    /* Sahib 2026-10-21: «midterm seçərkən özü 30 sual gəlsin, yaddan çıxa bilər». Kateqoriya dəyişəndə
       sual sayı «Sistem tənzimləmələri»ndəki dəyərə (input-un `data-qcount-final` / `data-qcount-midterm`,
       ExamForm verir) qoyulur — YALNIZ son avtomatik doldurmadan (`data-qcount-auto`) bəri əl ilə başqa
       rəqəm yazılmayıbsa. Əl ilə yazılmış say saxlanır; server də eyni qaydanı tətbiq edir
       (apps/exams/forms/exam_question_count.py). İpucu: «Midterm üçün 30 sual (Sistem tənzimləmələri)». */
    function initQuestionCountAutofill(form, categorySelect) {
        var input = form.querySelector('input[name="random_question_count"]');
        if (!input || input.getAttribute("data-qcount-bound") === "1") {
            return;
        }
        input.setAttribute("data-qcount-bound", "1");
        var hint = form.querySelector("[data-qcount-hint]");
        var hintText = hint ? hint.querySelector("[data-qcount-hint-text]") : null;

        function categoryCount(category) {
            var raw = input.getAttribute("data-qcount-" + category);
            return SECURE_CATEGORY_VALUES[category] && raw ? raw : "";
        }

        function syncHint(category) {
            if (!hint) {
                return;
            }
            var text = SECURE_CATEGORY_VALUES[category] ? input.getAttribute("data-qcount-hint-" + category) || "" : "";
            if (hintText) {
                hintText.textContent = text;
            }
            hint.hidden = !text;
        }

        function isAuto() {
            var value = String(input.value || "").trim();
            return value === "" || (input.hasAttribute("data-qcount-auto") && value === input.getAttribute("data-qcount-auto"));
        }

        categorySelect.addEventListener("change", function () {
            var category = categorySelect.value;
            var target = categoryCount(category);
            if (target && isAuto()) {
                input.setAttribute("data-qcount-auto", target);
                if (String(input.value).trim() !== target) {
                    input.value = target;
                    input.dispatchEvent(new Event("input", { bubbles: true }));
                }
            }
            syncHint(category);
        });
        syncHint(categorySelect.value);
    }

    function initExamTypePicker(form) {
        if (!form) {
            return;
        }

        var nativeSelect = form.querySelector('select[name="exam_type"]');
        var picker = form.querySelector("[data-create-exam-type-picker]");
        if (!nativeSelect || !picker) {
            return;
        }

        var typeOptions = picker.querySelectorAll(".js-create-exam-type-option");
        var paintCheckbox = form.querySelector('input[name="enable_paint"]');
        var paintGroup = form.querySelector("[data-exam-paint-group]");
        var paintLabel = paintCheckbox ? paintCheckbox.closest(".modal-check-label--paint") : null;
        var randomQuestionGroup = form.querySelector("[data-random-question-group], [data-test-random-question-group]");
        var randomQuestionInput = form.querySelector('input[name="random_question_count"]');

        function syncExamTypeVisibility(examType) {
            if (!paintCheckbox) {
                if (randomQuestionGroup) {
                    randomQuestionGroup.hidden = false;
                }
                if (randomQuestionInput) {
                    randomQuestionInput.disabled = false;
                }
                return;
            }

            var isWritten = examType === "written" || examType === "mixed";
            if (randomQuestionGroup) {
                randomQuestionGroup.hidden = false;
            }
            if (randomQuestionInput) {
                randomQuestionInput.disabled = false;
            }

            if (!isWritten) {
                paintCheckbox.checked = false;
            }
            paintCheckbox.disabled = !isWritten;

            if (paintGroup) {
                paintGroup.hidden = !isWritten;
            }
            if (paintLabel) {
                paintLabel.classList.toggle("is-disabled", !isWritten);
            }
        }

        function syncPickerFromSelect() {
            var selectedType = nativeSelect.value || "test";
            typeOptions.forEach(function (option) {
                option.checked = option.value === selectedType;
            });
            syncExamTypeVisibility(selectedType);
        }

        typeOptions.forEach(function (option) {
            option.addEventListener("change", function () {
                if (!option.checked) {
                    return;
                }

                nativeSelect.value = option.value;
                syncExamTypeVisibility(option.value);
                nativeSelect.dispatchEvent(new Event("change", { bubbles: true }));
            });
        });

        nativeSelect.addEventListener("change", syncPickerFromSelect);
        syncPickerFromSelect();
    }

    ns.toggles = {
        initAccessToggle: initAccessToggle,
        initCategoryVisibility: initCategoryVisibility,
        initExamTypePicker: initExamTypePicker,
        initSupervisionToggle: initSupervisionToggle,
        showModalTemplateInfo: showModalTemplateInfo
    };
})(window.EMSExamCreateEditModal = window.EMSExamCreateEditModal || {}, window);
