/* «Yazılmamış qeydlər» siyahısı: seçim sayğacı və təsdiqli əməllər (registrar/journal_unwritten.html). */
(function () {
    "use strict";

    function rows(form) {
        return Array.prototype.slice.call(form.querySelectorAll("[data-jun-row]"));
    }

    function refresh(form) {
        var all = rows(form);
        var picked = all.filter(function (box) {
            return box.checked;
        }).length;
        var master = form.querySelector("[data-jun-all]");
        if (master) {
            master.checked = picked > 0 && picked === all.length;
            master.indeterminate = picked > 0 && picked < all.length;
        }
        var count = form.querySelector("[data-jun-count]");
        if (count) count.textContent = picked ? count.getAttribute("data-label") + " " + picked : "";
        form.querySelectorAll("[data-jun-do]").forEach(function (button) {
            button.disabled = !picked;
        });
    }

    if (!window.EMSDelegate) return;
    window.EMSDelegate.on("change", "[data-jun-all]", function (event, box) {
        var form = box.closest("[data-jun-form]");
        rows(form).forEach(function (row) {
            row.checked = box.checked;
        });
        refresh(form);
    });
    window.EMSDelegate.on("change", "[data-jun-row]", function (event, box) {
        refresh(box.closest("[data-jun-form]"));
    });
    window.EMSDelegate.on("click", "[data-jun-do]", function (event, button) {
        var form = button.closest("[data-jun-form]");
        window.EMSConfirm.open({ body: button.getAttribute("data-confirm") }).then(function (ok) {
            if (!ok) return;
            form.querySelector("[data-jun-action]").value = button.getAttribute("data-jun-do");
            form.submit();
        });
    });
})();
