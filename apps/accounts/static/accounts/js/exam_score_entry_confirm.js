/*
 * exam_score_entry_confirm.js — İmtahan Mərkəzi: balların TƏSDİQ dialoqu (2026-09-14, sahibin rəyi).
 * `exam_score_entry.js`-in QARDAŞIDIR; ortaq vəziyyət `window.EMSExamScoreEntry` API-sindəndir (əvvəl yüklənir).
 *
 * Nə edir:
 *   · «Balları yadda saxla» → dialoq: növ + tarix + yoxlayan başlıqda, yazılacaq
 *     hər tələbə (server şkalası ilə); xətalı sətir varsa dialoq açılmır;
 *   · K>0 dəyişiklik → növ + səbəb + qeyd + skan tələb olunur; skan dialoqun öz fayl sahəsində və ya vərəq
 *     kartında seçilir — server eyni qaydanı yenidən tətbiq edir, bu yalnız erkən UX;
 *   · `data-submission-required="1"` (RİM düzəliş rejimi / 60 gündən köhnə dövr) — HƏR yazı təqdimat tələb edir;
 *   · 2026-10-25 (sahib): YEKUN TƏSDİQ — fənn/semestr/qrup/yoxlayan/yoxlanma tarixi/daxil edən; cədvəl tələbə ×
 *     sual balları × cəm. «RİM təqdimatı» və bitmiş dövr — səbəb + qeyd + sənəd; 15 dəq pəncərəsində heç biri.
 *     Sütunların cəmi tavana bərabər deyilsə dialoq açılmır (`EMSExamScoreEntryColumns.invalid`).
 *   · «Apellyasiya balı» xanası (`exam_score_entry_appeal.js`): xülasədə sayı + «köhnə → yeni». 2026-12-15 (sahib):
 *     midtermdə yalnız apellyasiya dəyişibsə dialoq AÇILMIR, birbaşa yazılır; finalda səbəb xananın modalındadır.
 *   · 2026-12-08 (sahib: «internet gedə, save olmaya bilər — önünü al»): «Təsdiq et» tam səhifə POST-dur — bağlantı
 *     yoxdursa brauzer xəta səhifəsi açılır, seçilmiş sənəd itir. Göndərişdən ƏVVƏL qaralama ünvanına qısa yoxlama
 *     (≤ 8 san.): cavab yoxdursa göndəriş dayanır, dialoqda «bağlantı yoxdur — ballar bu cihazda saxlanılıb» yazılır;
 *     sessiya bitibsə (girişə yönləndirmə) bunu deyir. «Geri» ilə (bfcache) qayıdanda təsdiq düyməsi yenidən açılır.
 *   · QA 2026-12-18: yoxlama gedərkən dialoqun sadaladığı sətrin 15 dəq pəncərəsi bağlanıbsa (və ya göndəriş serverə
 *     çatana qədər bağlanacaqsa) göndəriş DAYANIR — sətir adı ilə dialoqun xətasında; əvvəl səssiz düşürdü.
 *
 * CSP: inline yoxdur; i18n `#eseI18n`. AJAX-safe: `EMSDelegate` (açarlar yalnız burada).
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;
    if (!DELEGATE) {
        return;
    }

    function api() {
        return window.EMSExamScoreEntry || null;
    }

    function root() {
        return document.querySelector("[data-ese-root]");
    }

    var reach = { ok: false, busy: false, direct: false }; // direct — dialoqsuz göndəriş (midterm apellyasiyası)

    function clock() {
        return window.EMSExamScoreEntryClock || null;
    }

    /* Bağlantı + sessiya yoxlaması (qaralama ünvanına GET) + server saatı — `exam_score_entry_clock.js` `ping`.
       Qaytarır: "" | "offline" | "session". */
    function checkReach(host) {
        return clock() ? clock().ping(host) : Promise.resolve("");
    }

    /* L2: dialoqsuz (midterm apellyasiyası) göndərişdə «Təsdiq et» düyməsi yoxdur — mətn «Balları yadda saxla» deyir.
       J/B3: sessiya bitibsə ümumi sessiya qatı xəbər tutur — başqa tabda daxil olandan sonra növbəti göndəriş əvvəl
       serveri yoxlayır və köhnə CSRF tokenini yeniləyir («Səhifə köhnəlib» səhifəsi açılmır). */
    function reachText(problem) {
        if (problem === "session") {
            if (window.EMSSession && typeof window.EMSSession.expired === "function" && !window.EMSSession.isExpired()) {
                window.EMSSession.expired();
            }
            return t("save-session");
        }
        return (reach.direct && t("save-offline-direct")) || t("save-offline");
    }

    function keepDraft() {
        if (window.EMSExamScoreEntryDraft && typeof window.EMSExamScoreEntryDraft.persist === "function") {
            window.EMSExamScoreEntryDraft.persist();
        }
    }

    function t(key) {
        var el = document.getElementById("eseI18n");
        return el ? el.getAttribute("data-" + key) || "" : "";
    }

    function fileOf(host, selector) {
        var input = host.querySelector(selector);
        return input && input.files && input.files.length ? input.files[0] : null;
    }

    /* Skan: dialoqun öz fayl sahəsi (2026-09-26) VƏ YA vərəq kartındakı fayl. */
    function scanSelected(host) {
        return !!(fileOf(host, "[data-ese-just-file]") || fileOf(host, "[data-ese-meta-file]"));
    }

    /* HƏR yazı təqdimatlıdır — RİM düzəliş rejimi və ya 60 gündən köhnə bitmiş
       dövrə ilk köçürmə (server `data-submission-required`-i eyni qaydadan qurur). */
    function submissionRequired(host) {
        return host.getAttribute("data-submission-required") === "1";
    }

    function changeMode(host) {
        return window.EMSExamScoreEntryColumns ? window.EMSExamScoreEntryColumns.mode(host) : "";
    }

    /* «Apellyasiya balı» xanasının dəyişiklikləri (2026-11-17). */
    function appealChanges(host) {
        var appeal = window.EMSExamScoreEntryAppeal;
        return appeal ? appeal.changes(host) : [];
    }

    /* «Təkrar imtahan (25%)» + apellyasiyası (2026-12-09, `exam_score_entry_retake.js`): [{name, old, value, appeal, label}]. */
    function retakeChanges(host) {
        var retake = window.EMSExamScoreEntryRetake;
        return retake ? retake.changes(host) : [];
    }

    /* Hansı təqdimat lazımdır — {kind: "period" | "appeal" | "correction" | "", note}; qayda `_appeal.js` `need`-dədir. */
    function justification(host, summary) {
        return window.EMSExamScoreEntryAppeal.need(host, summary, {
            retakes: retakeChanges(host),
            mode: changeMode(host),
            period: submissionRequired(host),
            file: docRequired(host, "appeal"),
        });
    }

    function syncScanStatus(host) {
        var requiredDrop = host.querySelector("[data-ese-just-drop].is-required");
        if (requiredDrop && scanSelected(host)) {
            requiredDrop.classList.remove("is-required"); // sənəd seçildi — qırmızı çərçivə götürülür
        }
        var status = host.querySelector("[data-ese-scan-status]");
        var own = fileOf(host, "[data-ese-just-file]");
        var meta = fileOf(host, "[data-ese-meta-file]");
        var name = host.querySelector("[data-ese-just-file-name]");
        if (name) {
            name.textContent = own ? own.name : name.getAttribute("data-empty") || "";
        }
        var drop = host.querySelector("[data-ese-just-drop]");
        if (drop) {
            drop.classList.toggle("is-filled", !!own);
        }
        if (!status) {
            return;
        }
        var ok = !!(own || meta);
        var text = ok ? "✓ " + t("scan-ok") : "✗ " + t("scan-missing");
        if (!own && meta) {
            text += " — " + meta.name + " (" + t("scan-from-meta") + ")";
        }
        status.textContent = text;
        status.classList.toggle("is-ok", ok);
        status.classList.toggle("is-missing", !ok);
    }

    function docRequired(host, need) {
        return host.getAttribute(need === "appeal" ? "data-appeal-doc-required" : "data-change-doc-required") === "1";
    }

    function appealNoteFilled(host) {
        var note = host.querySelector("[data-ese-note]");
        return !justification(host, api().summarize(host)).note || !!(note && (note.value || "").trim());
    }

    function justificationComplete(host, need) {
        // Superadmin (sahib 2026-10-27): səbəb / qeyd / skan istəyə bağlıdır — server avtomatik qeyd yazır.
        if (host.getAttribute("data-doc-optional") === "1") {
            return true;
        }
        var note = host.querySelector("[data-ese-note]");
        if (need === "appeal") {
            // Sənəd açara görədir (`data-appeal-doc-required`); «Qeyd» yalnız rejimdə məcburidir.
            return appealNoteFilled(host) && (!docRequired(host, need) || scanSelected(host));
        }
        var reason = host.querySelector("[data-ese-reason]");
        return !!(reason && reason.value && note && (note.value || "").trim() && (!docRequired(host, need) || scanSelected(host)));
    }

    /* Təqdimat blokunun görünüşü. */
    function showJustification(host, need) {
        var just = host.querySelector("[data-ese-just]");
        if (just) {
            just.hidden = !need;
        }
        host.querySelectorAll("[data-ese-just-text]").forEach(function (span) {
            span.hidden = span.getAttribute("data-ese-just-text") !== need;
        });
        var reasonWrap = host.querySelector("[data-ese-just-reason-wrap]");
        if (reasonWrap) {
            reasonWrap.hidden = need === "appeal";
        }
        var noteMark = host.querySelector("[data-ese-note-req]");
        if (noteMark) {
            noteMark.hidden = !justification(host, api().summarize(host)).note;
        }
        var optionalDoc = !!need && !docRequired(host, need);
        host.querySelectorAll("[data-ese-file-req], [data-ese-file-opt]").forEach(function (mark) {
            mark.hidden = mark.hasAttribute("data-ese-file-opt") ? !optionalDoc : optionalDoc;
        });
        var scanStatus = host.querySelector("[data-ese-scan-status]");
        if (scanStatus) {
            scanStatus.hidden = optionalDoc; // «✗ sənəd seçilməyib» opsional halda göstərilmir
        }
    }

    function checkedOnValid(host) {
        var input = host.querySelector("[data-ese-checked-on]");
        if (!input) {
            return true;
        }
        var value = input.value || "";
        if (!value) {
            return true; // 2026-11-17: istəyə bağlı — boşdursa server bu günü yazır
        }
        var max = input.getAttribute("max") || "";
        return /^\d{4}-\d{2}-\d{2}$/.test(value) && (!max || value <= max);
    }

    function summaryItem(list, count, label, warning) {
        var item = document.createElement("li");
        if (warning) {
            item.className = "is-warning";
        }
        var num = document.createElement("b");
        num.textContent = String(count);
        item.appendChild(num);
        item.appendChild(document.createTextNode(label));
        list.appendChild(item);
    }

    function showDialogError(host, message) {
        var box = host.querySelector("[data-ese-dialog-error]");
        if (box) {
            box.textContent = message || "";
            box.hidden = !message;
        }
        if (message && reach.direct) {
            saveLine(host, message); // dialoqsuz göndəriş — xəta siyahının altındakı sətirdə
        }
    }

    function cell(text, numeric) {
        var td = document.createElement("td");
        if (numeric) {
            td.className = "ems-table__num ese-td--num";
        }
        td.textContent = text;
        return td;
    }

    function selectedLabel(select) {
        var option = select && select.options[select.selectedIndex];
        return option ? option.textContent.trim() : "";
    }

    function formatDate(iso) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
        return m ? m[3] + "." + m[2] + "." + m[1] : "—";
    }

    /* Sətrin sual balları mətni — «6 + 5 + 7» (sual rejimi deyilsə «—»). */
    function questionsText(row) {
        var parts = [];
        row.querySelectorAll("[data-ese-q]").forEach(function (select) {
            if (!select.disabled) {
                parts.push(select.value === "" ? "0" : select.value);
            }
        });
        return parts.length ? parts.join(" + ") : "—";
    }

    /* Dialoqun başlığı + cədvəli: yazılacaq hər tələbə × sual balları × cəm (final: giriş/yekun/hərf). */
    function fillConfirm(host, summary) {
        var cfg = api().config();
        var body = host.querySelector("[data-ese-confirm-rows]");
        var midterm = body && body.getAttribute("data-midterm") === "1";
        var failedBox = host.querySelector("[data-ese-confirm-failed]");
        var failedCount = host.querySelector("[data-ese-confirm-failed-count]");
        var failed = 0;
        if (body) {
            body.textContent = "";
            api().rows(host).forEach(function (row) {
                var state = api().rowState(row);
                if (!state.dirty || state.invalid) {
                    return;
                }
                var tr = document.createElement("tr");
                var th = document.createElement("th");
                th.scope = "row";
                th.textContent = row.getAttribute("data-student") || "";
                tr.appendChild(th);
                tr.appendChild(cell(questionsText(row), true));
                var scoreTd = cell("", true);
                var strong = document.createElement("b");
                strong.textContent = state.value;
                scoreTd.appendChild(strong);
                tr.appendChild(scoreTd);
                if (!midterm) {
                    var result = api().grade(row, Number(state.value), cfg);
                    tr.className = result.failed ? "is-failed" : "";
                    tr.appendChild(cell(String(result.entry), true));
                    tr.appendChild(cell(String(result.total), true));
                    var letterTd = document.createElement("td");
                    letterTd.className = "ems-table__num ese-td--num";
                    var badge = document.createElement("span");
                    badge.className = "ems-badge ese-letter-badge " + (result.failed ? "ems-badge--danger" : "ems-badge--success");
                    badge.textContent = result.letter;
                    letterTd.appendChild(badge);
                    tr.appendChild(letterTd);
                    if (result.failed) {
                        failed += 1;
                    }
                }
                body.appendChild(tr);
            });
        }
        if (failedBox) {
            failedBox.hidden = failed === 0;
        }
        if (failedCount) {
            failedCount.textContent = String(failed);
        }
        var kind = host.querySelector("[data-ese-confirm-kind]");
        var kindInput = host.querySelector("[data-ese-exam-kind]");
        if (kind) {
            kind.textContent = kindInput ? kindInput.getAttribute("data-ese-exam-kind-label") || "" : "";
        }
        var date = host.querySelector("[data-ese-confirm-date]");
        var dateInput = host.querySelector('[name="exam_date"]');
        if (date) {
            date.textContent = formatDate(dateInput ? dateInput.value : "");
        }
        var examiner = host.querySelector("[data-ese-confirm-examiner]");
        if (examiner) {
            examiner.textContent = selectedLabel(host.querySelector("[data-ese-examiner]")) || "—";
        }
        var title = document.getElementById("eseSaveDialog-title");
        if (title) {
            title.textContent = t("dialog-title") + " — " + summary.writes + " " + t("summary-writes");
        }
    }

    /* Midterm: yalnız apellyasiya xanaları dəyişib — dialoqsuz yazılır (sahib 2026-12-15). */
    function directSave(host, summary) {
        return !summary.writes && window.EMSExamScoreEntryAppeal.simple(host) && !justification(host, summary).kind;
    }

    function resubmit(form, submitter) {
        if (typeof form.requestSubmit === "function") {
            form.requestSubmit(submitter && submitter.form === form ? submitter : undefined);
        } else if (submitter) {
            submitter.click();
        }
    }

    /* Xülasədə apellyasiya sətri: «ad: köhnə → yeni». */
    function appealLine(list, name, item) {
        var li = document.createElement("li");
        li.className = "ese-summary__appeal";
        li.textContent = name + ": " + (item.old || "—") + " → " + item.value;
        list.appendChild(li);
    }

    function saveLine(host, text) {
        var line = host.querySelector("[data-ese-summary]");
        if (line) {
            line.textContent = text;
            line.classList.add("is-dirty");
        }
    }

    DELEGATE.on("click", "[data-ese-save]", function (event) {
        event.preventDefault();
        var host = root();
        if (!host || reach.busy) {
            return; // göndəriş yoxlanılır — ikinci klik gözləyir (2026-12-15)
        }
        var columns = window.EMSExamScoreEntryColumns;
        if (columns && (columns.sync(host) === false || columns.invalid(host))) {
            saveLine(host, t("cols-blocked"));
            var colInput = host.querySelector("[data-ese-col-max].is-invalid, [data-ese-col-max]");
            if (colInput) {
                colInput.focus();
            }
            return;
        }
        var summary = api().syncAll(host);
        if (summary.invalid) {
            saveLine(host, summary.overCap ? t("question-sum") : api().questionCount(host) > 0 ? t("question-invalid") : t("invalid"));
            var badRow = host.querySelector("[data-ese-row].is-invalid");
            var bad = badRow ? badRow.querySelector(".bootstrap-single-select__toggle, [data-ese-score]") : null;
            if (bad) {
                bad.focus();
            }
            return;
        }
        var appealApi = window.EMSExamScoreEntryAppeal;
        var retakeApi = window.EMSExamScoreEntryRetake;
        var badCell = appealApi.invalid(host) || (retakeApi ? retakeApi.invalid(host) : null);
        if (badCell) {
            if (!appealApi.opensModal(badCell)) { // finalın apellyasiyası: səhv bal və ya müəllim adı yoxdur — modal
                saveLine(host, badCell.hasAttribute("data-ese-rt") ? retakeApi.message("msg-invalid", host) : t("appeal-invalid"));
                badCell.focus();
            }
            return;
        }
        var appeals = appealChanges(host);
        var retakes = retakeChanges(host);
        if (!summary.writes && !appeals.length && !retakes.length) {
            saveLine(host, t("nothing"));
            return;
        }
        var confirm = host.querySelector("[data-ese-confirm]");
        reach.direct = directSave(host, summary);
        if (reach.direct && confirm) {
            confirm.disabled = false;
            resubmit(confirm.form, confirm);
            return;
        }
        var list = host.querySelector("[data-ese-dialog-summary]");
        if (list) {
            list.textContent = "";
            summaryItem(list, summary.students, t("summary-students"));
            summaryItem(list, summary.writes, t("summary-writes"));
            if (summary.changes) {
                summaryItem(list, summary.changes, t("summary-changes"), true);
            }
            if (appeals.length) {
                summaryItem(list, appeals.length, t("summary-appeals"), true);
                appeals.forEach(function (item) {
                    appealLine(list, item.name, item);
                });
            }
            if (retakes.length) {
                summaryItem(list, retakes.length, retakeApi.message("msg-summary", host), true);
                retakes.forEach(function (item) {
                    appealLine(list, item.label + " — " + item.name, item);
                });
            }
            summaryItem(list, summary.untouched, t("summary-untouched"));
        }
        fillConfirm(host, summary);
        showJustification(host, justification(host, summary).kind);
        showDialogError(host, "");
        syncScanStatus(host);
        if (confirm) {
            confirm.disabled = false;
        }
        if (window.EMSOverlay) {
            window.EMSOverlay.open("eseSaveDialog");
        }
    });

    DELEGATE.on("change", "[data-ese-meta-file], [data-ese-just-file]", function () {
        var host = root();
        if (host) {
            syncScanStatus(host);
            showDialogError(host, "");
        }
    });

    DELEGATE.on("dragover", "[data-ese-just-drop]", function (event, drop) {
        event.preventDefault();
        drop.classList.add("is-over");
    });

    DELEGATE.on("dragleave", "[data-ese-just-drop]", function (event, drop) {
        if (!drop.contains(event.relatedTarget)) {
            drop.classList.remove("is-over");
        }
    });

    DELEGATE.on("drop", "[data-ese-just-drop]", function (event, drop) {
        event.preventDefault();
        drop.classList.remove("is-over");
        var input = drop.querySelector("[data-ese-just-file]");
        if (input && event.dataTransfer && event.dataTransfer.files.length) {
            input.files = event.dataTransfer.files;
            input.dispatchEvent(new Event("change", { bubbles: true }));
        }
    });

    DELEGATE.on("submit", "form[data-ese-form]", function (event, form) {
        var host = root();
        if (!host) {
            return;
        }
        var dialog = document.getElementById("eseSaveDialog");
        if (dialog && dialog.hidden && !reach.direct) {
            event.preventDefault(); // yalnız təsdiq dialoqunun düyməsi göndərir
            return;
        }
        var summary = api().summarize(host);
        if (summary.invalid) {
            event.preventDefault();
            showDialogError(host, t("invalid"));
            return;
        }
        if (!checkedOnValid(host)) {
            event.preventDefault();
            showDialogError(host, t("need-checked-on"));
            var checkedOn = host.querySelector("[data-ese-checked-on]");
            if (checkedOn) {
                checkedOn.focus();
            }
            return;
        }
        var need = justification(host, summary).kind;
        if (need && !justificationComplete(host, need)) {
            event.preventDefault();
            var appealKey = appealNoteFilled(host) ? "need-appeal" : "need-appeal-note";
            showDialogError(host, t(need === "period" ? "need-submission" : need === "appeal" ? appealKey : "need-justification"));
            if (need === "appeal" && !appealNoteFilled(host)) {
                var noteField = host.querySelector("[data-ese-note]");
                if (noteField) {
                    noteField.focus();
                }
                return;
            }
            syncScanStatus(host);
            // 2026-11-19: sənəd seçilməyibsə fayl sahəsi görünən yerə gətirilir (əvvəl dialoqun altında itirdi).
            var drop = host.querySelector("[data-ese-just-drop]");
            if (drop && docRequired(host, need) && !scanSelected(host) && drop.scrollIntoView) {
                drop.scrollIntoView({ block: "center" });
                drop.classList.add("is-required");
            }
            var reason = host.querySelector("[data-ese-reason]");
            if (reason && !reason.value) {
                var toggle = form.querySelector(".ese-just .bootstrap-single-select__toggle");
                (toggle || reason).focus();
            }
            return;
        }
        var confirm = form.querySelector("[data-ese-confirm]");
        // Bağlantı yoxlanılmayıbsa — əvvəl yoxla, sonra eyni düymə ilə yenidən göndər (2026-12-08).
        if (!reach.ok) {
            event.preventDefault();
            if (reach.busy) {
                return;
            }
            reach.busy = true;
            if (confirm) {
                confirm.disabled = true;
            }
            var submitter = event.submitter || confirm;
            var listed = clock() ? clock().listed(host) : []; // dialoqun yazacağı pəncərəli sətirlər / 25 % xanaları
            checkReach(host).then(function (problem) {
                reach.busy = false;
                if (confirm) {
                    confirm.disabled = false;
                }
                if (problem) {
                    keepDraft();
                    showDialogError(host, reachText(problem));
                    return;
                }
                if (reach.direct && !directSave(host, api().summarize(host))) {
                    host.querySelector("[data-ese-save]").click(); // gözləyərkən bal yazılıb — dialoq təsdiq istəyir
                    return;
                }
                var closed = clock() ? clock().closing(host, listed) : [];
                if (closed.length) { // sətir geri qaytarılıb və «yazılmadı» zolağındadır — göndəriş dayanır
                    showDialogError(host, t("window-closed") + " " + closed.join("; ") + ". " + t("window-closed-hint"));
                    return;
                }
                showDialogError(host, "");
                reach.ok = true;
                resubmit(form, submitter);
            });
            return;
        }
        reach.ok = false;
        // İkiqat göndərişin qarşısı: təsdiq düyməsi kilidlənir; «Yadda saxlamamısınız» xəbərdarlığı susur.
        host.setAttribute("data-submitting", "1");
        if (confirm) {
            confirm.disabled = true;
        }
    });

    // «Geri» ilə (bfcache) qayıdanda — göndəriş alınmayıb ola bilər: təsdiq düyməsi və xəbərdarlıq yenidən işləsin.
    window.EMSReady.once("ese-confirm-pageshow", function () {
        window.addEventListener("pageshow", function (event) {
            if (!event.persisted) {
                return;
            }
            var host = root();
            if (!host) {
                return;
            }
            host.removeAttribute("data-submitting");
            reach = { ok: false, busy: false, direct: false };
            var confirm = host.querySelector("[data-ese-confirm]");
            if (confirm) {
                confirm.disabled = false;
            }
        });
    });

    window.EMSReady(function () {
        var host = root();
        if (host && api()) {
            syncScanStatus(host);
        }
    });
})(window, document);
