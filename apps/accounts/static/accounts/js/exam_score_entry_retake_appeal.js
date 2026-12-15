/*
 * exam_score_entry_retake_appeal.js — «İmtahan balının daxil edilməsi»: TƏKRAR İMTAHAN APELLYASİYASI xanasının modalı
 * (sahib 2026-12-13). Apellyasiya xanasına klik (`exam_score_entry_retake.js` yönləndirir) bu modalı açır:
 *
 *   · (a) apellyasiya düzəlişini EDƏN müəllim seçilir (siyahı `s.appeal_teachers` — açılış müəllimi + paylaşımlar,
 *     sonra təşkilatın müəllimləri; az/eng-tolerant axtarış `data-live-search` → `EMSSearch`). Tapılmasa
 *     «Digər» düyməsi ad, soyad sahəsini açır (gizli `retake_appeal_teacher_name__`, id-siz),
 *     (b) bal yazılır; müəllim MƏCBURİDİR, səbəb istəyə bağlıdır (sahib 2026-12-15);
 *   · «Təsdiq et» AYRI POST ETMİR — sətrin gizli sahələrini (`retake_appeal_teacher__`, `retake_appeal_note__`) və
 *     apellyasiya seçimini (`EMSExamScoreEntryRetake.setAppeal`) doldurur; yadda saxlama normal «Balları yadda saxla»
 *     axını ilə (append-only, audit). Server eyni qaydanı (rol, tamamlanmış nəticə, müəllim adı və çoxluğu) yoxlayır.
 *
 * 2026-12-15 (sahib): eyni modal FİNALIN əsas «Apellyasiya balı» xanasınadır (`[data-ese-appeal-cell]`, gizli sahələr
 * `appeal_teacher__` / `appeal_teacher_name__` / `appeal_note__`; `exam_score_entry_appeal.js` açır). Midtermdə modal
 * yoxdur. Müəllimin adı yalnız qeyddir — heç kimə bildiriş getmir.
 *
 * CSP: inline yoxdur; mesajlar `[data-ese-rt-appeal-body]` data-atributlarından. AJAX-safe: `EMSDelegate` (açar
 * `click|[data-ese-rt-appeal-confirm]` — yalnız burada), modul API `open(select)` retake faylından çağırılır.
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;
    if (!DELEGATE) {
        return;
    }

    var current = { select: null, cell: null, max: 0 };

    function dialog() {
        return document.getElementById("eseRetakeAppealDialog");
    }

    function body() {
        var dlg = dialog();
        return dlg ? dlg.querySelector("[data-ese-rt-appeal-body]") : null;
    }

    function q(selector) {
        var el = body();
        return el ? el.querySelector(selector) : null;
    }

    function msg(key) {
        var el = body();
        return el ? el.getAttribute("data-msg-" + key) || "" : "";
    }

    function setError(text) {
        var el = q("[data-ese-rt-appeal-error]");
        if (el) {
            el.textContent = text || "";
            el.hidden = !text;
        }
    }

    function setText(selector, text) {
        var el = q(selector);
        if (el) {
            el.textContent = text || "";
        }
    }

    function teacherSelect() {
        return q("[data-ese-rt-appeal-teacher]");
    }

    function setTeacher(value) {
        var select = teacherSelect();
        if (!select) {
            return;
        }
        select.value = value || "";
        if (window.EMSBootstrapSelect) {
            window.EMSBootstrapSelect.sync(select);
        }
    }

    function manualInput() {
        return q("[data-ese-rt-appeal-manual]");
    }

    /* «Digər» rejimi: ad sahəsi açılır, siyahı seçimi təmizlənir (ikisi birlikdə göndərilmir). */
    function setManual(on, name) {
        var wrap = q("[data-ese-rt-appeal-manual-wrap]");
        var toggle = q("[data-ese-rt-appeal-manual-toggle]");
        var input = manualInput();
        if (wrap) {
            wrap.hidden = !on;
        }
        if (toggle) {
            toggle.setAttribute("aria-expanded", on ? "true" : "false");
        }
        if (input) {
            input.value = on ? name || input.value || "" : "";
        }
        if (on) {
            setTeacher("");
        }
    }

    function manualOn() {
        var wrap = q("[data-ese-rt-appeal-manual-wrap]");
        return !!wrap && !wrap.hidden;
    }

    function cleanName(text) {
        return String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);
    }

    function isMain(select) {
        return select.hasAttribute("data-ese-appeal");
    }

    function hidden(name) {
        return current.cell ? current.cell.querySelector(name) : null;
    }

    /* `typed` — xanada basılan rəqəm (klaviatura ilə açılış): bal sahəsinə köçür, yazı davam edir. */
    function open(select, typed) {
        if (!select || select.disabled) {
            return; // apellyasiya xanası bağlıdır (server: əvvəlcə 25% nəticəsi) — modal açılmır
        }
        current.select = select;
        current.cell = select.closest('[data-ese-rt-cell="appeal"], [data-ese-appeal-cell]');
        current.max = Number(select.getAttribute(isMain(select) ? "data-appeal-max" : "data-rt-max") || "0") || 0;
        var dlg = dialog();
        if (!dlg || !body()) {
            return;
        }
        setError("");
        var title = document.getElementById("eseRetakeAppealDialog-title");
        var titleText = body().getAttribute(isMain(select) ? "data-title-main" : "data-title-retake");
        if (title && titleText) {
            title.textContent = titleText;
        }
        setText("[data-ese-rt-appeal-student]", select.getAttribute("data-student") || "—");
        setText("[data-ese-rt-appeal-max]", String(current.max));
        var currentValue = (select.value || select.getAttribute("data-initial") || "").trim();
        var score = q("[data-ese-rt-appeal-score]");
        if (score) {
            score.max = String(current.max);
            score.value = typed || currentValue;
        }
        var teacherHidden = hidden("[data-ese-rt-appeal-teacher]");
        var nameHidden = hidden("[data-ese-rt-appeal-teacher-name]");
        var noteHidden = hidden("[data-ese-rt-appeal-note]");
        // Əvvəlki seçim (bu sessiyada doldurulmuşsa) bərpa olunur; yoxdursa tək müəllim avtomatik seçilir.
        var select0 = teacherSelect();
        var only = select0 && select0.options.length === 2 ? select0.options[1].value : "";
        var manualName = nameHidden && !(teacherHidden && teacherHidden.value) ? nameHidden.value : "";
        if (manualName) {
            setManual(true, manualName);
        } else {
            setManual(false);
            setTeacher((teacherHidden && teacherHidden.value) || only || "");
        }
        var reason = q("[data-ese-rt-appeal-reason]");
        if (reason) {
            reason.value = (noteHidden && noteHidden.value) || "";
        }
        if ((select.value || "") !== (select.getAttribute("data-initial") || "") && !manualName && !(teacherHidden && teacherHidden.value)) {
            setError(msg("teacher")); // bal yazılıb, müəllim yoxdur (köhnə qaralama) — «Yadda saxla» modala qaytarır
        }
        if (window.EMSOverlay) {
            window.EMSOverlay.open(dlg);
        } else {
            dlg.hidden = false;
        }
        if (score) {
            score.focus();
        }
    }

    function validate(teacher, name, scoreText) {
        // Müəllim MƏCBURİDİR: ya siyahıdan seçilir, ya «Digər» ilə ad, soyad yazılır (≥ 3 simvol).
        if (!teacher && name.length < 3) {
            return msg("teacher");
        }
        if (!/^\d+$/.test(scoreText) || Number(scoreText) < 0 || Number(scoreText) > current.max) {
            return msg("score");
        }
        return "";
    }

    DELEGATE.on("click", "[data-ese-rt-appeal-confirm]", function () {
        if (!current.select || !current.cell) {
            return;
        }
        var manual = manualOn();
        var teacher = manual ? "" : (teacherSelect() || {}).value || "";
        var name = manual ? cleanName((manualInput() || {}).value) : "";
        var scoreText = (((q("[data-ese-rt-appeal-score]") || {}).value) || "").trim();
        var reason = (((q("[data-ese-rt-appeal-reason]") || {}).value) || "").trim();
        var problem = validate(teacher, name, scoreText);
        var saved = current.select.getAttribute("data-initial") || "";
        if (!problem && saved && scoreText === saved && (current.select.value || "") === saved) {
            problem = msg("same"); // eyni bal heç nə yazmır — müəllim düzəlişi səssiz itməsin
        }
        if (problem) {
            setError(problem);
            return;
        }
        var teacherHidden = hidden("[data-ese-rt-appeal-teacher]");
        var noteHidden = hidden("[data-ese-rt-appeal-note]");
        var nameHidden = hidden("[data-ese-rt-appeal-teacher-name]");
        if (teacherHidden) {
            teacherHidden.value = teacher;
        }
        if (nameHidden) {
            nameHidden.value = name;
        }
        if (noteHidden) {
            noteHidden.value = reason;
        }
        if (isMain(current.select)) {
            if (window.EMSExamScoreEntryAppeal) {
                window.EMSExamScoreEntryAppeal.set(current.select, scoreText);
            }
        } else if (window.EMSExamScoreEntryRetake) {
            window.EMSExamScoreEntryRetake.setAppeal(current.select, scoreText);
        }
        var dlg = dialog();
        if (dlg && window.EMSOverlay) {
            window.EMSOverlay.close(dlg);
        } else if (dlg) {
            dlg.hidden = true;
        }
    });

    DELEGATE.on("click", "[data-ese-rt-appeal-manual-toggle]", function () {
        setManual(!manualOn());
        setError("");
        var input = manualInput();
        if (manualOn() && input) {
            input.focus();
        }
    });

    // Siyahıdan müəllim seçilsə əl ilə ad rejimi bağlanır (ikisi birlikdə olmur).
    DELEGATE.on("change", "[data-ese-rt-appeal-body] [data-ese-rt-appeal-teacher]", function (event) {
        if (event.target && event.target.value && manualOn()) {
            setManual(false);
        }
    });

    window.EMSExamScoreEntryRetakeAppeal = { open: open };
})(window, document);
