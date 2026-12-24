/* «Data bərpası» rejimi (journal.teacher_full_edit, sahib 2026-10-27) — yalnız UX; server həlledicidir.

   1) XANANI TƏMİZLƏMƏK: rejimdə (`form[data-jd-full-edit]`) dolu xananın seçimi «—» edilirsə gizli `att__…`
      sahəsi `clear` olur (journal_grid.js onu əvvəlcə «» edir — ona görə növbəti tikdə). Server yalnız rejim açıq
      olanda və səbəblə silir.
   2) SƏBƏB DİALOQU: avtomatik yadda saxlama 409 `reason_required` alanda (journal_grid_autosave.js
      `jd:autosave-refused` hadisəsi) dialoq açılır; yazılan səbəb formanın gizli `full_edit_reason` sahəsinə
      (`data-jd-autosave-extra`) düşür və «Yenidən cəhd et» ilə təkrar göndərilir. Səbəb səhifədə yadda qalır.
      Fon, ✕ və Escape pəncərəni yalnız gizlədir (zolaqda «Səbəb yaz (N)»); qeydləri yalnız təsdiqlənən «İmtina et»
      silir (sahib 2026-12-23).
   3) DƏRS MODALI: səbəb sahəsi yalnız adi qayda ilə bağlı olan əməldə (bağlı jurnal, redaktə vaxtı keçmiş dərs,
      yazma pəncərəsindən köhnə tarix) MƏCBURİ olur; silmə təsdiqi silinəcək qeyd sayını göstərir.
   CSP/AJAX-safe: inline yoxdur, mətnlər data-atributlardadır; hadisələr EMSDelegate / EMSReady.once ilə bir dəfə. */
(function () {
    "use strict";

    if (!window.EMSDelegate || !window.EMSReady) return;

    var FORM = "form[data-jd-full-edit]";

    function serverValue(select) {
        for (var i = 0; i < select.options.length; i += 1) {
            if (select.options[i].defaultSelected) return select.options[i].value;
        }
        return "";
    }

    // ── 1) «—» → clear ───────────────────────────────────────────────────
    window.EMSDelegate.on("change", FORM + " select[data-jd-semselect]", function (event, select) {
        window.setTimeout(function () {
            var cell = select.closest("td");
            var att = cell && cell.querySelector("[data-jd-sem-att]");
            if (!att) return;
            if (select.value === "" && serverValue(select) !== "") att.value = "clear";
        }, 0);
    });

    // ── 2) Səbəb dialoqu ─────────────────────────────────────────────────
    // `target` — səbəbi gözləyən iş: vərəqin xanaları (`gridTarget`) və ya başqa cihazdan qalan qeydlər
    // (journal_unwritten_banner.js): { form, items() → siyahı, confirm(səbəb), discard(siyahı) }.
    var BACKDROP_MS = 800; // pəncərə özü açılır — müəllimin növbəti kliki fona düşə bilər
    var target = null;
    var quietUntil = 0;
    var targets = new WeakMap(); // form → onun hədəfi
    var lastLessons = new WeakMap(); // form → serverin son dediyi dərslər
    var snoozed = new WeakSet(); // müəllim pəncərəni gizlədib — hər qeyddə yenidən açılmır, düymə gözləyir
    var retried = new WeakSet(); // yazılmış səbəblə bir dəfə avtomatik təkrar olunub

    function dialog() {
        return document.querySelector("[data-jd-fe-dialog]");
    }

    function part(name) {
        var box = dialog();
        return box ? box.querySelector("[data-jd-fe-" + name + "]") : null;
    }

    function storedReason(form) {
        var field = form ? form.querySelector("[data-jd-fe-reason]") : null;
        return field ? field.value.trim() : "";
    }

    function closeDialog() {
        var box = dialog();
        if (box) box.hidden = true;
        target = null;
    }

    // Fon, ✕, Escape: pəncərə yalnız GİZLƏNİR — xanalar ekranda, brauzerdə və server siyahısında qalır, yazılan mətn də
    // (sahib 2026-12-23: əvvəl hər üçü bütün gözləyən qeydləri silirdi).
    function hideDialog(refocus) {
        if (target && target.strict) {
            askDiscard(); // heç nə yazılmayıb, saxlanan da yoxdur — bağlamaq «yazılmasın» deməkdir
            return;
        }
        var form = target && target.form;
        if (form) snoozed.add(form);
        closeDialog();
        var button = form ? form.querySelector("[data-jd-fe-reopen]") : null;
        if (form) refresh(form);
        if (refocus && button && !button.hidden) button.focus({ preventScroll: true });
    }

    // Hansı dərslərin xanası səbəb gözləyir: «08.12.2026 (1), 15.12.2026 (3)» — müəllim köhnə qaralamanı tanısın.
    function showLessons(lessons) {
        var line = part("dialog-lessons");
        if (!line) return;
        var list = (lessons || []).map(function (item) {
            return item.date + " (" + item.count + ")";
        });
        line.hidden = !list.length;
        line.textContent = (line.getAttribute("data-label") || "") + " " + list.join(", ");
    }

    // Səbəb qeyddən ƏVVƏL soruşulur (`strict`, journal_reason_gate.js): «gözləyən qeydlər itmir» mətni burada düz deyil.
    function showNote(strict) {
        var box = dialog();
        Array.prototype.forEach.call(box.querySelectorAll("[data-jd-fe-note]"), function (note) {
            note.hidden = (note.getAttribute("data-jd-fe-note") === "strict") !== !!strict;
        });
    }

    function openDialog(next, lessons) {
        var box = dialog();
        if (!box) return;
        var input = part("dialog-input");
        var error = part("dialog-error");
        if (!box.hidden && target) {
            // Müəllim artıq yazır: mətnə, fokusa toxunulmur — yalnız gözləyən dərslər yenilənir.
            if (target === next) showLessons(lessons);
            return;
        }
        target = next;
        if (input && !input.value.trim()) input.value = storedReason(next.form);
        if (error) error.hidden = true;
        showLessons(lessons);
        showNote(next.strict);
        quietUntil = Date.now() + BACKDROP_MS;
        box.hidden = false;
        if (input) input.focus();
    }

    function confirmDialog() {
        var input = part("dialog-input");
        var error = part("dialog-error");
        if (!target) return;
        var min = parseInt((input && input.getAttribute("data-min")) || "3", 10);
        var text = input ? input.value.replace(/\s+/g, " ").trim() : "";
        if (text.length < min) {
            if (error) error.hidden = false;
            if (input) input.focus();
            return;
        }
        var job = target;
        var form = job.form || document.querySelector(FORM);
        var stored = form ? form.querySelector("[data-jd-fe-reason]") : null;
        if (stored) stored.value = text; // səhifədəki sonrakı köhnə tarixli qeydlər də bu səbəblə gedir
        closeDialog();
        job.confirm(text);
    }

    // «İmtina et» — qeydləri silən YEGANƏ yol: neçə qeydin yazılmayacağı deyilir, yalnız təsdiqdən sonra.
    function askDiscard() {
        var box = dialog();
        var job = target;
        if (!box || !job) return;
        var items = job.items();
        if (!items.length) {
            closeDialog();
            return;
        }
        if (job.strict) {
            if (part("dialog-input")) part("dialog-input").value = "";
            closeDialog();
            job.discard(items);
            return;
        }
        var ask = window.EMSJournalGrid && window.EMSJournalGrid.showJdConfirm;
        if (typeof ask !== "function") {
            hideDialog(true); // soruşa bilmiriksə silmirik
            return;
        }
        var question = document.createElement("div");
        ["title", "body", "ok", "back"].forEach(function (name) {
            question.setAttribute("data-confirm-" + (name === "back" ? "cancel" : name), (box.getAttribute("data-discard-" + name) || "").replace("{n}", String(items.length)));
        });
        ask(question, function () {
            var input = part("dialog-input");
            if (input) input.value = "";
            closeDialog();
            job.discard(items);
        });
    }

    // ── Vərəqin öz xanaları ──
    function api(name, form) {
        var auto = window.EMSJournalAutosave;
        return auto && typeof auto[name] === "function" ? auto[name](form) : [];
    }

    function savedValue(form, select) {
        var auto = window.EMSJournalAutosave;
        return auto && typeof auto.savedValue === "function" ? auto.savedValue(form, select) : serverValue(select);
    }

    function retry(form) {
        var button = form.querySelector("[data-jd-autosave-retry]");
        if (button) button.click();
    }

    // Səbəb gözləyən xanalar + silinməsi istənən («clear») dolu xanalar, dəyərləri ilə birgə.
    function waitingCells(form) {
        var waiting = api("parkedCells", form);
        return Array.prototype.filter
            .call(form.querySelectorAll("select[data-jd-semselect]"), function (select) {
                var cell = select.closest("td");
                var att = cell && cell.querySelector("[data-jd-sem-att]");
                return waiting.indexOf(select) >= 0 || (att && att.value === "clear" && select.value !== savedValue(form, select));
            })
            .map(function (select) {
                return { select: select, value: select.value };
            });
    }

    // QA 2026-12-19 (D/B3), 2026-12-23: imtina edilən xanalar bazadakı dəyərə qayıdır (qaralamada qalıb hər açılışda yadda
    // saxlamanı dayandırmasın), server siyahısındakı sətirləri bağlanır (journal_vault_link.js `undone`), yazı davam edir.
    // Yalnız təsdiqdə SAYILAN xanalar: arada dəyişən xanaya toxunulmur.
    function revertCells(form, items) {
        var box = dialog();
        var count = 0;
        items.forEach(function (item) {
            if (item.select.value !== item.value || !form.contains(item.select)) return;
            item.select.value = savedValue(form, item.select);
            item.select.dispatchEvent(new Event("change", { bubbles: true }));
            count += 1;
        });
        var note = (box && box.getAttribute("data-msg-reverted")) || "";
        if (count && note && window.EMSJournalCellLock) window.EMSJournalCellLock.toast(note.replace("{n}", String(count)));
        retry(form);
        refresh(form);
    }

    function gridTarget(form) {
        if (!targets.has(form)) {
            targets.set(form, {
                form: form,
                items: function () {
                    return waitingCells(form);
                },
                confirm: function () {
                    retry(form);
                },
                discard: function (items) {
                    revertCells(form, items);
                },
            });
        }
        return targets.get(form);
    }

    // Gözləyən xanaların dərsləri vərəqin başlığından («08.12.2026 · Seminar»); başlıq yoxdursa serverin son cavabı.
    function lessonsOf(form) {
        return datesOf(api("parkedCells", form)) || lastLessons.get(form) || [];
    }

    function datesOf(selects) {
        var counts = {};
        var order = [];
        var whole = selects.every(function (select) {
            var head = document.getElementById("jd-lesson-" + select.getAttribute("data-lesson"));
            var date = head && head.getAttribute("data-jd-hint-col");
            if (!date) return false;
            if (!counts[date]) order.push(date);
            counts[date] = (counts[date] || 0) + 1;
            return true;
        });
        if (!whole || !order.length) return null;
        return order.map(function (date) {
            return { date: date, count: counts[date] };
        });
    }

    // Vəziyyət zolağındakı «Səbəb yaz (N)» düyməsi.
    function refresh(form) {
        var button = form.querySelector("[data-jd-fe-reopen]");
        if (!button) return;
        var count = api("parkedCells", form).length;
        var label = button.querySelector("[data-jd-fe-reopen-text]") || button;
        var text = (button.getAttribute("data-label") || "").replace("{n}", String(count));
        button.hidden = !count;
        if (label.textContent !== text) label.textContent = text;
    }

    function refused(form, lessons) {
        lastLessons.set(form, lessons || []);
        refresh(form);
        // Sorğu səbəb yazılmamışdan əvvəl yola çıxıb — yazılmış səbəblə bir dəfə özü təkrar olunur, yenidən soruşulmur.
        if (storedReason(form) && !retried.has(form)) {
            retried.add(form);
            retry(form);
            return;
        }
        if (!snoozed.has(form)) openDialog(gridTarget(form), lessonsOf(form));
    }

    window.EMSDelegate.on("click", "[data-jd-fe-cancel]", askDiscard);
    window.EMSDelegate.on("click", "[data-jd-fe-confirm]", confirmDialog);
    window.EMSDelegate.on("click", "[data-jd-fe-hide]", function () {
        hideDialog(true);
    });
    window.EMSDelegate.on("click", "[data-jd-fe-backdrop]", function () {
        var now = Date.now();
        var quiet = now >= quietUntil;
        quietUntil = now + BACKDROP_MS;
        if (target && target.strict) {
            if (part("dialog-input")) part("dialog-input").focus(); // yanlış klik seçimi ləğv etməsin
            return;
        }
        if (quiet) hideDialog(false);
    });
    window.EMSDelegate.on("click", "[data-jd-fe-reopen]", function (event, button) {
        var form = button.closest(FORM);
        if (!form) return;
        snoozed.delete(form);
        openDialog(gridTarget(form), lessonsOf(form));
    });
    // Müəllim özü yadda saxlayır — səbəb lazımdırsa pəncərə yenə açılır (submit CAPTURE-də dayandırılır, ona görə klik).
    window.EMSDelegate.on("click", FORM + " [type='submit'], " + FORM + " [data-jd-autosave-retry]", function (event, button) {
        snoozed.delete(button.closest(FORM));
    });

    window.EMSJournalFullEdit = {
        ask: openDialog,
        revert: revertCells,
        reason: storedReason,
        saved: savedValue,
        dates: datesOf,
        busy: function (next) {
            var box = dialog();
            return !box || (!box.hidden && target !== next);
        },
        message: function (name) {
            var box = dialog();
            return (box && box.getAttribute("data-msg-" + name)) || "";
        },
    };

    // ── 3) Dərs modalı: səbəbin məcburiliyi + silmə təsdiqi ──────────────
    var editing = null; // açıq redaktənin düyməsi (yeni dərsdə null)

    function lessonModal() {
        return document.querySelector("[data-jd-lesson-modal]");
    }

    function syncLessonReason() {
        var modal = lessonModal();
        var reason = modal && modal.querySelector("[data-jd-fe-lesson-reason]");
        if (!reason) return;
        var dateInput = modal.querySelector("[data-jd-lesson-date]");
        var normalMin = modal.getAttribute("data-fe-normal-min") || "";
        var needed = modal.getAttribute("data-fe-journal-locked") === "1";
        if (editing && editing.getAttribute("data-lesson-fe") === "1") needed = true;
        var date = dateInput ? dateInput.value : "";
        var unchanged = editing && date === editing.getAttribute("data-lesson-date");
        if (date && normalMin && date < normalMin && !unchanged) needed = true;
        reason.required = needed;
    }

    function syncDeleteConfirm() {
        var modal = lessonModal();
        var del = modal && modal.querySelector("[data-jd-lesson-delete]");
        var template = modal && modal.getAttribute("data-fe-delete-body");
        if (!del || !template || !editing) return;
        var count = editing.getAttribute("data-lesson-marks") || "0";
        del.setAttribute("data-confirm-body", template.replace("{n}", count));
    }

    function init() {
        // Modal açılır (journal_grid_lesson_modal.js `jd:lesson-modal-open`): redaktədə düyməni tap.
        window.EMSReady.once("journal-full-edit", function () {
            document.addEventListener("jd:lesson-modal-open", function (event) {
                var data = event.detail;
                editing = null;
                if (data && data.actionUrl) {
                    var buttons = document.querySelectorAll("[data-jd-edit-lesson]");
                    for (var i = 0; i < buttons.length; i += 1) {
                        if (buttons[i].getAttribute("data-action-url") === data.actionUrl) editing = buttons[i];
                    }
                }
                syncLessonReason();
                syncDeleteConfirm();
            });
            // Avtomatik yadda saxlama səbəb istəyir → dialoq.
            document.addEventListener("jd:autosave-refused", function (event) {
                var detail = event.detail || {};
                var form = event.target && event.target.closest ? event.target.closest(FORM) : null;
                if (form && detail.code === "reason_required") refused(form, detail.lessons);
            });
            ["jd:autosave-state", "jd:autosave-saved"].forEach(function (name) {
                document.addEventListener(name, function (event) {
                    var form = event.target && event.target.closest ? event.target.closest(FORM) : null;
                    if (!form) return;
                    if (name === "jd:autosave-saved") retried.delete(form);
                    window.setTimeout(function () {
                        refresh(form); // cavabın bütün xanaları emal olunsun
                    }, 0);
                });
            });
            document.addEventListener("keydown", function (event) {
                var box = dialog();
                if (event.key !== "Escape" || !box || box.hidden) return;
                if (document.querySelector(".jd-sw-del-overlay")) return; // üstdəki təsdiq sualı bağlanır
                hideDialog(true);
            });
        });
    }

    window.EMSDelegate.on("change", "[data-jd-lesson-modal] [data-jd-lesson-date]", function () {
        syncLessonReason();
    });

    window.EMSReady(init);
})();
