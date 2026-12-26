/* Avtomatik yadda saxlanmayan jurnal formaları (sərbəst iş, yaradıcı iş, kurs işi, dərs pəncərəsi, birgə jurnal …) —
   yazılmamış dəyişiklik səssiz itməsin (sahib 2026-12-23).

   `EMSJournalFormGuard.dirty()` — görünən formada istifadəçinin göndərmədiyi dəyişiklik var. Ondan istifadə edirlər:
     * journal_tab_sync.js  — başqa vərəqin xəbəri / vaxtaşırı yenilənmə formanın üstündən səhifəni yeniləmir;
     * journal_idle_close.js — «hamısı yadda saxlanılıb» demir;
     * bu fayl              — səhifədən çıxanda brauzer soruşur.
   Pəncərə bağlananda (gizli forma) dəyişiklik ləğv edilmiş sayılır. CSP: inline yoxdur. */
(function () {
    "use strict";

    if (window.EMSJournalFormGuard) return;

    var SCOPE = ".jd-page form, form[data-joint-marks-form]";
    var TOUCH_MS = 2000;
    var changed = new Set();
    var touch = { form: null, at: 0 };

    function guarded(form) {
        return !!form && form.matches(SCOPE) && form.method === "post" && !form.hasAttribute("data-jd-autosave");
    }

    function dirty() {
        var found = false;
        changed.forEach(function (form) {
            if (!document.contains(form)) changed.delete(form);
            else if (!form.closest("[hidden]") && form.getClientRects().length) found = true;
        });
        return found;
    }

    function touched(event) {
        if (!event.isTrusted) return;
        var form = event.target && event.target.closest ? event.target.closest("form") : null;
        touch = { form: form, at: Date.now() };
    }

    // Skriptin öz doldurması (pəncərə açılanda sahələrin yazılması) dəyişiklik sayılmır: istifadəçinin toxunuşu olmalıdır.
    function edited(event) {
        var form = event.target && event.target.closest ? event.target.closest("form") : null;
        if (!guarded(form)) return;
        if (event.isTrusted || (touch.form === form && Date.now() - touch.at < TOUCH_MS)) changed.add(form);
    }

    function clean(form) {
        changed.delete(form);
    }

    window.EMSJournalFormGuard = { dirty: dirty, clean: clean, mark: function (form) { if (guarded(form)) changed.add(form); } };

    // Qaralamadan qayıdan sərbəst iş balları yazılmayıb (journal_grid_draft_store.js `announce` bu fayldan əvvəl işləyir).
    document.querySelectorAll("form[data-jd-restored]").forEach(window.EMSJournalFormGuard.mark);

    ["pointerdown", "keydown"].forEach(function (type) {
        document.addEventListener(type, touched, true);
    });
    document.addEventListener("input", edited);
    document.addEventListener("change", edited);
    document.addEventListener("click", function (event) {
        // Sərbəst işin 1/0 çipi gizli sahəni dəyişir — «change» hadisəsi yoxdur.
        var chip = event.target && event.target.closest ? event.target.closest("[data-jd-sw-chip]") : null;
        if (chip && guarded(chip.closest("form"))) changed.add(chip.closest("form"));
    });
    document.addEventListener("submit", function (event) {
        clean(event.target);
    });
    document.addEventListener("reset", function (event) {
        clean(event.target);
    });
    // `form.submit()` «submit» hadisəsi vermir (təsdiq pəncərələri) — öz göndərişimizdə brauzer çıxış sualı verməsin.
    var native = window.HTMLFormElement.prototype.submit;
    window.HTMLFormElement.prototype.submit = function () {
        clean(this);
        return native.apply(this, arguments);
    };
    window.addEventListener("beforeunload", function (event) {
        if (!dirty()) return;
        event.preventDefault();
        event.returnValue = "";
    });
})();
