/*
 * exam_score_entry_blank.js — «İmtahan balının daxil edilməsi»: yazılmış balın xanası boşaldılanda «bal silinmir» qeydi
 * (QA 2026-12-26). Boş xana serverdə «toxunma» deməkdir — operator balı silib yadda saxlayanda köhnə bal qalırdı və
 * bunu heç nə demirdi. Qayda dəyişmir, yalnız izah görünür: imtahan balı xanasının altında bir sətir.
 *
 * Mətn `#eseI18n[data-blank-kept]`. CSP: inline yoxdur. AJAX-safe: `EMSDelegate` (yalnız burada: `[data-ese-score]`
 * üçün `input` + `change`).
 */
(function (window, document) {
    "use strict";
    var delegate = window.EMSDelegate;
    if (!delegate) return;

    function sync(input) {
        var cell = input.closest("td");
        if (!cell) return;
        var note = cell.querySelector("[data-ese-blank-note]");
        var kept = !input.readOnly && !input.disabled && input.value === "" &&
            !!input.getAttribute("data-initial") && !(input.validity && input.validity.badInput);
        if (!kept) {
            if (note) note.remove();
            return;
        }
        if (note) return;
        var labels = document.getElementById("eseI18n");
        note = document.createElement("small");
        note.className = "ese-blank-note";
        note.setAttribute("data-ese-blank-note", "");
        note.setAttribute("role", "status");
        note.textContent = (labels && labels.getAttribute("data-blank-kept")) || "";
        cell.appendChild(note);
    }

    ["input", "change"].forEach(function (type) {
        delegate.on(type, "[data-ese-form] [data-ese-score]", function (event, input) {
            sync(input);
        });
    });
})(window, document);
