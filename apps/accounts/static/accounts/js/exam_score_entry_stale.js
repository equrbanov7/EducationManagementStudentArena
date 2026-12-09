/*
 * exam_score_entry_stale.js — «İmtahan balının daxil edilməsi»: TOXUNULMAMIŞ xanalar göndərilmir (server auditi,
 * 2026-12-09 — «köhnə səhifə» üstələməsi).
 *
 * Forma əvvəl HƏR sətrin cari dəyərini göndərirdi; düzəliş / RİM rejimində köhnə səhifə başqasının sonradan yazdığı
 * balı geri qaytara bilərdi. Göndəriş anında (`formdata` hadisəsi — DOM-a toxunmur, göndəriş saxlanılsa da xanalar
 * kilidlənmir) dəyəri `data-initial`-a bərabər olan xanalar siyahıdan çıxarılır: imtahan balı + S-xanaları (sətir
 * bütövlükdə toxunulmayıbsa), «Apellyasiya balı», «Təkrar imtahan (25%)» və onun apellyasiyası. `orig__…` gizli
 * sahələri (səhifə açılanda bazadakı dəyər) qalır — server (`registrar/exam_score_stale.py`) başqasının dəyişdiyi
 * sətri rədd edir, qalan sətirlər yazılır. Bu fayl yalnız birinci qatdır; qayda serverdədir.
 *
 * CSP: inline yoxdur. AJAX-safe: dinləyici sənəddə BİR dəfə (`EMSReady.once`), forma `form[data-ese-form]`.
 */
(function (window, document) {
    "use strict";

    function initial(el) {
        return el.getAttribute("data-initial") || "";
    }

    function unchanged(el) {
        return (el.value || "") === initial(el);
    }

    /* `formData`-dan toxunulmamış xanaları çıxar; çıxarılan sahə adlarını qaytarır (test / diaqnostika). */
    function prune(formData, form) {
        var removed = [];
        function drop(el) {
            if (el && el.name && formData.has(el.name)) {
                formData.delete(el.name);
                removed.push(el.name);
            }
        }
        form.querySelectorAll("[data-ese-row]").forEach(function (row) {
            var score = row.querySelector("[data-ese-score]");
            var questions = Array.prototype.slice.call(row.querySelectorAll("[data-ese-q]"));
            if ((!score || unchanged(score)) && questions.every(unchanged)) {
                drop(score);
                questions.forEach(drop);
            }
            row.querySelectorAll("[data-ese-appeal], [data-ese-rt]").forEach(function (select) {
                if (unchanged(select)) {
                    drop(select);
                }
            });
        });
        return removed;
    }

    function onFormData(event) {
        var form = event.target;
        if (!form || !form.matches || !form.matches("form[data-ese-form]") || !event.formData) {
            return;
        }
        prune(event.formData, form);
    }

    function install() {
        document.addEventListener("formdata", onFormData, true); // `formdata` köpüklənmir — capture
    }

    if (window.EMSReady && typeof window.EMSReady.once === "function") {
        window.EMSReady.once("ese-stale-formdata", install);
    } else if (!window.__eseStaleInstalled) {
        window.__eseStaleInstalled = true;
        install();
    }

    window.EMSExamScoreEntryStale = { prune: prune };
})(window, document);
