/* «Cavab ver» qutusunda yazılmış mətn + yönləndirmə (sahib 2026-12-20, MR-001995).
 * Əvvəl yönləndirəndə yazılan cavab səssizcə itirdi. İndi dialoqda işarəli seçim çıxır və cavab
 * (sənədləri ilə) yönləndirmə ilə BİR sorğuda gedir — server ikisini bir əməliyyatda yazır. */
(function () {
    "use strict";
    var NS = (window.EMSApplications = window.EMSApplications || {});

    function composer() {
        var panel = NS.root && NS.root.querySelector("[data-apx-modal-panel]");
        var field = panel && panel.querySelector("[data-apx-reply]");
        return { text: field ? field.value.trim() : "", files: (panel && panel.__files) || [] };
    }

    /* Dialoq açılanda: yazılmış cavab varsa seçim və mətnin özü görünür. */
    function show(box) {
        var row = box.querySelector("[data-apx-forward-reply]");
        if (!row) { return; }
        var draft = composer();
        row.hidden = !draft.text;
        row.querySelector("[data-apx-send-reply]").checked = true;
        row.querySelector("[data-apx-reply-preview]").textContent = draft.text;
    }

    /* Göndərmə anında: `{ reply, files }`; seçim götürülübsə boşdur. */
    function take(box) {
        var row = box.querySelector("[data-apx-forward-reply]");
        if (!row || row.hidden || !row.querySelector("[data-apx-send-reply]").checked) {
            return { reply: "", files: [] };
        }
        var draft = composer();
        return { reply: draft.text, files: draft.files };
    }

    NS.forwardReply = { show: show, take: take, composer: composer };
})();
