/* Kurs işi forması: siyahıdan tələbə seçiləndə mövcud qeydi (mövzu, bal, tarix) sahələrə yazır (sahib 2026-12-23).
   Əvvəl boş görünən sahə saxlanılan balı/tarixi silirdi. Müəllimin yazdığı sahəyə toxunulmur; əvvəlki tələbədən
   avtomatik dolan dəyər yenisi ilə əvəz olunur. `cw_filled` — forma hansı tələbənin qeydi ilə doludur: yalnız onda
   boş sahə «sil» deməkdir (server: coursework_save.py). ✎ düyməsinin doldurması — journal_grid.js. */
(function () {
    "use strict";
    if (!window.EMSReady) return;
    var FIELDS = { topic: "[data-jd-cw-topic]", score: "[data-jd-cw-score]", date: "[data-jd-cw-date]" };

    function fill(form, select) {
        var option = select.options[select.selectedIndex];
        var last = form.__cwFilled || {};
        var next = {};
        Object.keys(FIELDS).forEach(function (name) {
            var field = form.querySelector(FIELDS[name]);
            if (!field) return;
            next[name] = (option && option.getAttribute("data-cw-" + name)) || "";
            if (field.value === "" || field.value === (last[name] || "")) field.value = next[name];
        });
        form.__cwFilled = next;
        var filled = form.querySelector("[data-jd-cw-filled]");
        if (filled) filled.value = select.value;
    }

    window.EMSReady(function () {
        var form = document.querySelector("[data-jd-cw-form]");
        if (!form || form.__cwWired) return;
        form.__cwWired = true;
        form.addEventListener("change", function (event) {
            if (event.target.matches("[data-jd-cw-student]")) fill(form, event.target);
        });
        form.addEventListener("reset", function () {
            form.__cwFilled = {};
            var filled = form.querySelector("[data-jd-cw-filled]");
            if (filled) filled.value = "";
        });
    });
})();
