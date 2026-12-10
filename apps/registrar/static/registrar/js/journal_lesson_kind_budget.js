/* Dərs modalı — növ üzrə fənnin saatı göstəricisi (sahib 2026-12-11).

   «DƏRS TİPİ» seçiminin altında seçilmiş növün sətri görünür: «Seminar: 28 / 30 saat keçilib — qalan 2 saat (1 dərs)»
   və ya «… hamısı doldurulub, yeni dərs əlavə olunmur». Mətnlər serverdədir (lesson_hours_cap.modal_budgets — həddi
   yoxlayan EYNİ hesab); JS yalnız seçilmiş növün sətrini göstərir. Növün planı yoxdursa sətir yoxdur.
   AJAX-safe: EMSDelegate (dəyişiklik) + EMSReady.once (modal açılışı). */
(function () {
    "use strict";

    var MODAL = "[data-jd-lesson-modal]";

    function sync(modal) {
        if (!modal) return;
        var select = modal.querySelector("[data-jd-lesson-kind]");
        var kind = select ? select.value : "";
        Array.prototype.forEach.call(modal.querySelectorAll("[data-jd-kind-budget]"), function (hint) {
            var show = hint.getAttribute("data-jd-kind-budget") === kind;
            if (hint.hidden === show) hint.hidden = !show;
        });
    }

    window.EMSDelegate.on("change", MODAL + " [data-jd-lesson-kind]", function (event, field) {
        sync(field.closest(MODAL));
    });

    function bind() {
        document.addEventListener("jd:lesson-modal-open", function (event) {
            var modal = event.target;
            if (modal && modal.matches && modal.matches(MODAL)) sync(modal);
        });
    }

    if (window.EMSReady && typeof window.EMSReady.once === "function") {
        window.EMSReady.once("jd-lesson-kind-budget", bind);
    } else {
        bind();
    }
})();
