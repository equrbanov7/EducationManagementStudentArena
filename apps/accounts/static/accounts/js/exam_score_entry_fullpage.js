/*
 * exam_score_entry_fullpage.js — «İmtahan balının daxil edilməsi» tam səhifə rejimi (sahib 2026-12-09).
 *
 * Sahib: «sol menyu yer tutur — səhifə yeni tabda, tam endə açılsın». Sol menyudakı keçid səhifəni yeni tabda
 * `?section=exam-score-entry&ese_full=1` ilə açır; server `.profile-page--full` qoyur (CSS:
 * `exam_score_entry_table.css`). Bu fayl `<head>`-də SİNXRON yüklənir (`profile.html`, yalnız bu bölmədə) və:
 *   · URL-də `ese_full=1` → bu tab üçün yadda saxlayır (sessionStorage — digər tablara təsir etmir);
 *   · bayraq varsa `<html>`-ə `ese-full-page` əlavə edir — yadda saxlamadan sonrakı yönləndirmədə və filtr
 *     keçidlərində URL-də bayraq olmasa da menyu görünmür (yanıb-sönmə yoxdur, çünki gövdədən əvvəl işləyir);
 *   · «Menyunu göstər» / «Tam ekran» düyməsi (`data-ese-fullpage="off|on"`) rejimi bu tabda dəyişir.
 * CSP: inline yoxdur. AJAX-safe: klik `document` səviyyəsində bir dəfə qeydə alınır.
 */
(function (window, document) {
    "use strict";

    var KEY = "emsExamScoreEntryFull";
    var CLASS = "ese-full-page";

    function store(value) {
        try {
            if (value) {
                window.sessionStorage.setItem(KEY, "1");
            } else {
                window.sessionStorage.removeItem(KEY);
            }
        } catch (err) {
            /* gizli rejim / bloklanmış yaddaş — rejim yalnız URL ilə işləyir */
        }
    }

    function stored() {
        try {
            return window.sessionStorage.getItem(KEY) === "1";
        } catch (err) {
            return false;
        }
    }

    function apply(on) {
        document.documentElement.classList.toggle(CLASS, on);
        var page = document.querySelector(".profile-page");
        if (page) {
            page.classList.toggle("profile-page--full", on);
        }
    }

    var params = new window.URLSearchParams(window.location.search);
    if (params.get("ese_full") === "1") {
        store(true);
    } else if (params.get("ese_full") === "0") {
        store(false);
    }
    if (params.get("section") === "exam-score-entry" && stored()) {
        document.documentElement.classList.add(CLASS);
    }

    if (!window.__emsEseFullpageBound) {
        window.__emsEseFullpageBound = true;
        document.addEventListener("click", function (event) {
            var origin = event.target;
            var button = origin && origin.closest ? origin.closest("[data-ese-fullpage]") : null;
            if (!button) {
                return;
            }
            event.preventDefault();
            var on = button.getAttribute("data-ese-fullpage") === "on";
            store(on);
            apply(on);
        });
    }

    window.EMSExamScoreEntryFullpage = { KEY: KEY, apply: apply, stored: stored };
})(window, document);
