/*
 * exam_score_entry_confirm.js — İmtahan Mərkəzi: balların TƏSDİQ dialoqu
 * (2026-09-14, sahibin rəyi). `exam_score_entry.js`-in QARDAŞIDIR (modul-ölçü
 * büdcəsi, SOFT_CAP=600); ortaq vəziyyət funksiyaları `window.EMSExamScoreEntry`
 * API-sindən gəlir (əsas fayl `defer` ilə BUNDAN ƏVVƏL yüklənir).
 *
 * Nə edir:
 *   · «Balları yadda saxla» → dialoq: növ + tarix + yoxlayan başlıqda, yazılacaq
 *     hər tələbə (ad, giriş, imtahan, yekun, hərf — server şkalası; F qırmızı,
 *     kəsilən sayı başlıqda); xətalı sətir varsa dialoq açılmır;
 *   · K>0 dəyişiklik → növ + səbəb + qeyd + skan tələb olunur; skan DİALOQUN
 *     öz fayl sahəsində (`data-ese-just-file`, 2026-09-26) və ya vərəq kartında
 *     seçilir — server eyni qaydanı yenidən tətbiq edir, bu yalnız erkən UX;
 *   · `data-submission-required="1"` (RİM düzəliş rejimi və ya 60 gündən köhnə
 *     bitmiş dövr) — HƏR yazı (ilk daxiletmə də) eyni təqdimatı tələb edir;
 *   · YALNIZ dialoqun «Təsdiq et» düyməsi POST edir (Enter / kənar submit bloklanır).
 *   · 2026-10-25 (sahib): YEKUN TƏSDİQ — fənn/semestr/qrup/yoxlayan/YOXLANMA TARİXİ (məcburi, gələcək olmaz)/
 *     daxil edən; cədvəl tələbə × sual balları × cəm. Təqdimat tələbi rejimdən: «Apellyasiya» — yalnız SƏNƏD,
 *     «RİM təqdimatı» və bitmiş dövr — səbəb + qeyd + sənəd; 15 dəq pəncərəsində heç biri. Sütunların cəmi
 *     tavana bərabər deyilsə dialoq açılmır (`EMSExamScoreEntryColumns.invalid`).
 *
 *   · 2026-11-17 (sahib): «Apellyasiya balı» xanası (`exam_score_entry_appeal.js`) — dəyişən xana varsa yalnız
 *     onlar olsa belə dialoq açılır, xülasədə sayı + «köhnə → yeni», apellyasiya SƏNƏDİ tələb olunur.
 *
 *   · 2026-12-08 (sahib: «internet gedə, save olmaya bilər — önünü al»): «Təsdiq et» tam səhifə POST-dur — bağlantı
 *     yoxdursa brauzer xəta səhifəsi açılır, seçilmiş sənəd itir. Göndərişdən ƏVVƏL qaralama ünvanına qısa yoxlama
 *     (≤ 8 san.): cavab yoxdursa göndəriş dayanır, dialoqda «bağlantı yoxdur — ballar bu cihazda saxlanılıb» yazılır;
 *     sessiya bitibsə (girişə yönləndirmə) bunu deyir. «Geri» ilə (bfcache) qayıdanda təsdiq düyməsi yenidən açılır.
 *
 * CSP: inline yoxdur; i18n `#eseI18n`. AJAX-safe: `EMSDelegate` (açarlar
 * `data-ese-save`, `data-ese-meta-file`, `form[data-ese-form]` — yalnız burada).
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

    var PING_TIMEOUT_MS = 8000;
    var reach = { ok: false, busy: false };

    /* Bağlantı + sessiya yoxlaması: qaralama ünvanına GET (yan təsirsiz). Qaytarır: "" | "offline" | "session". */
    function checkReach(host) {
        if (window.navigator && window.navigator.onLine === false) {
            return Promise.resolve("offline");
        }
        var url = host.getAttribute("data-draft-url") || "";
        if (!url || typeof window.fetch !== "function") {
            return Promise.resolve("");
        }
        url += "?offering=" + encodeURIComponent(host.getAttribute("data-offering") || "") +
            "&assessment=" + encodeURIComponent(host.getAttribute("data-assessment") || "") +
            "&org=" + encodeURIComponent(host.getAttribute("data-org") || "");
        var options = { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } };
        var timer = 0;
        if (typeof window.AbortController === "function") {
            var controller = new window.AbortController();
            options.signal = controller.signal;
            timer = window.setTimeout(function () {
                controller.abort();
            }, PING_TIMEOUT_MS);
        }
        return window.fetch(url, options).then(function (response) {
            window.clearTimeout(timer);
            if (response.redirected || response.status === 401) {
                return "session";
            }
            return response.status >= 500 ? "offline" : "";
        }, function () {
            window.clearTimeout(timer);
            return "offline";
        });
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

    /* Hansı təqdimat lazımdır: "period" (bitmiş dövr), "appeal", "correction" və ya "" (heç biri). */
    function justificationNeed(host, summary) {
        var retakes = retakeChanges(host);
        // 2026-12-13: apellyasiya modalı müəllim + səbəbi sətir-sətir daşıyır (`selfDoc`) → ortaq «Qeyd» tələb etmir.
        var retakeAppeals = retakes.filter(function (item) { return item.appeal && !item.selfDoc; }).length;
        var retakeChangesCount = retakes.filter(function (item) { return !item.appeal && item.old !== ""; }).length;
        var appeals = appealChanges(host).length + retakeAppeals;
        if (submissionRequired(host) && (summary.writes || appeals || retakes.length)) {
            return "period";
        }
        var mode = changeMode(host);
        if (mode && (summary.changes || retakeChangesCount)) {
            return mode;
        }
        return appeals ? "appeal" : "";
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
        return !!(note && (note.value || "").trim());
    }

    function justificationComplete(host, need) {
        // Superadmin (sahib 2026-10-27): səbəb / qeyd / skan istəyə bağlıdır — server avtomatik qeyd yazır.
        if (host.getAttribute("data-doc-optional") === "1") {
            return true;
        }
        var note = host.querySelector("[data-ese-note]");
        if (need === "appeal") {
            // Sahib 2026-11-19/12-15: sənəd defolt opsional (`data-appeal-doc-required` ← exam.appeal_score_document_required).
            // 2026-12-12 (təhlükəsizlik auditi, EXAMSCORE-02): «Qeyd»də yazılı səbəb məcburidir.
            return appealNoteFilled(host) && (!docRequired(host, need) || scanSelected(host));
        }
        var reason = host.querySelector("[data-ese-reason]");
        return !!(reason && reason.value && note && (note.value || "").trim() && (!docRequired(host, need) || scanSelected(host)));
    }

    /* Təqdimat blokunun görünüşü: apellyasiyada səbəb gizli, qeyd opsional; mətn rejimə görə. */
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
        // 2026-12-12: apellyasiyada da «Qeyd» məcburidir — ulduz görünür.
        var optionalDoc = !!need && !docRequired(host, need);
        // 2026-12-15 (sahib): söndürülü açarda sənəd sahəsi qalır — ulduz əvəzinə «(istəyə bağlı)».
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

    /* Dialoqun başlığı + cədvəli: yazılacaq hər tələbə, hərf, kəsilən sayı. */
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
        if (!host) {
            return;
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
        var badAppeal = appealApi ? appealApi.invalid(host) : null;
        if (badAppeal) {
            saveLine(host, t("appeal-invalid"));
            badAppeal.focus();
            return;
        }
        var retakeApi = window.EMSExamScoreEntryRetake;
        var badRetake = retakeApi ? retakeApi.invalid(host) : null;
        if (badRetake) {
            saveLine(host, retakeApi.message("msg-invalid", host));
            badRetake.focus();
            return;
        }
        var appeals = appealChanges(host);
        var retakes = retakeChanges(host);
        if (!summary.writes && !appeals.length && !retakes.length) {
            saveLine(host, t("nothing"));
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
                    var li = document.createElement("li");
                    li.className = "ese-summary__appeal";
                    li.textContent = item.name + ": " + (item.old || "—") + " → " + item.value;
                    list.appendChild(li);
                });
            }
            if (retakes.length) {
                summaryItem(list, retakes.length, retakeApi.message("msg-summary", host), true);
                retakes.forEach(function (item) {
                    var li = document.createElement("li");
                    li.className = "ese-summary__appeal";
                    li.textContent = item.label + " — " + item.name + ": " + (item.old || "—") + " → " + item.value;
                    list.appendChild(li);
                });
            }
            summaryItem(list, summary.untouched, t("summary-untouched"));
        }
        fillConfirm(host, summary);
        showJustification(host, justificationNeed(host, summary));
        showDialogError(host, "");
        syncScanStatus(host);
        var confirm = host.querySelector("[data-ese-confirm]");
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
        if (dialog && dialog.hidden) {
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
        var need = justificationNeed(host, summary);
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
            checkReach(host).then(function (problem) {
                reach.busy = false;
                if (confirm) {
                    confirm.disabled = false;
                }
                if (problem) {
                    keepDraft();
                    showDialogError(host, t(problem === "session" ? "save-session" : "save-offline"));
                    return;
                }
                showDialogError(host, "");
                reach.ok = true;
                if (typeof form.requestSubmit === "function") {
                    form.requestSubmit(submitter && submitter.form === form ? submitter : undefined);
                } else if (submitter) {
                    submitter.click();
                }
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
            reach.ok = false;
            reach.busy = false;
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
