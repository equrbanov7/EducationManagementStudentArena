/* Jurnal: KİLİDLİ xana dialoqu (sahib 2026-10-25).

   «Müəllim kiməsə q/b və ya bal yazıbsa, yazdığından 15 dəqiqə sonra onu geri dəyişə bilməsin, olduğu kimi
   qalsın. Bunun üçün RİM-ə müraciət edib təqdimat yazmaq lazım olduğunu qeyd etsin.»

   Kilidli xana (`[data-jd-lock="time|legacy|entry|presence|score|empty"]`, _jd_grid.html; balsız i/e öz müddəti bitəndə —
   «presence», sahib 2026-11-21 — və ya yazma müddəti bitəndə — «entry») yalnız-oxu render olunur — kilidi SERVER
   məcburi edir (gradebook_marks.save_marks + DB trigger; avtomatik yadda saxlama 409 qaytarır). Bu fayl
   yalnız izah edir: klikdə EMSConfirm dialoqu açılır — mətn formanın
   `data-jd-lock-msg-<səbəb>` atributundan (xanaya mətn yazılmır: 555 × 20 xanada HTML böyüməsin), təsdiq
   düyməsi «RİM-ə müraciət yaz» → `data-jd-lock-url` (Müraciətlər, növ öncədən seçilmiş).

   Sahib 2026-12-09: müraciət boş gəlməsin — keçidə YALNIZ id-lər qoşulur: `jo` (jurnal, formanın
   `data-jd-lock-offering`), `jl` (dərs — sütun başlığının `id="jd-lesson-<id>"`), `je` (sətrin
   `data-jd-enrollment`). Tələbənin adı/kodu URL-ə düşmür; mövzu + mətni server id-lərdən qurur
   (apps/registrar/journal_cell_application.py) və yalnız jurnal müəllimin özününküdürsə.

   CSP/AJAX-safe: inline yoxdur; mətn yalnız `textContent` ilə (EMSConfirm); hadisə `EMSDelegate.on` ilə
   sənəd səviyyəsində BİR dəfə qoşulur — cədvəl yerində yenilənsə də işləyir. */
(function () {
    "use strict";

    var CELL = "[data-jd-lock]";

    function explain(cell) {
        // Midterm forması (`data-jd-lock-timer`, sahib 2026-12-18): müraciət keçidi yoxdur — səbəb toast ilə.
        var form = cell.closest("form[data-jd-lock-url], form[data-jd-lock-timer]");
        if (!form) return;
        var reason = cell.getAttribute("data-jd-lock") || "time";
        // 2026-12-07: canlı mətn — «… yazmısınız, N dəqiqə keçib» (journal_cell_lock_timer.js); yoxsa sabit mətn.
        var live = window.EMSJournalCellLock && window.EMSJournalCellLock.text(cell);
        var body = live || form.getAttribute("data-jd-lock-msg-" + reason) || form.getAttribute("data-jd-lock-msg-time") || "";
        var pending = cell.getAttribute("data-jd-pending"); // vaxtında seçilib, hələ göndərilməyib (journal_cell_freeze.js)
        if (pending) body += " " + pending;
        var url = form.hasAttribute("data-jd-lock-url") ? cellUrl(form, cell) : "";
        if (!url || !window.EMSConfirm || typeof window.EMSConfirm.open !== "function") {
            if (window.EMSToast && typeof window.EMSToast.show === "function") window.EMSToast.show(body, "warning", 8000);
            return;
        }
        window.EMSConfirm.open({
            title: form.getAttribute("data-jd-lock-title") || "",
            body: body,
            confirmLabel: form.getAttribute("data-jd-lock-confirm") || "",
            cancelLabel: form.getAttribute("data-jd-lock-cancel") || "",
        }).then(function (ok) {
            if (ok && url) api.go(url);
        });
    }

    /** Kilidli xananın id-ləri: sütun başlığından dərs, sətirdən tələbə; tapılmasa adi keçid. */
    function cellUrl(form, cell) {
        var url = form.getAttribute("data-jd-lock-url") || "";
        var offering = form.getAttribute("data-jd-lock-offering") || "";
        var td = cell.closest("td");
        var row = cell.closest("tr[data-jd-enrollment]");
        var table = cell.closest("table");
        var head = table && table.tHead && table.tHead.rows[0];
        var th = td && head ? head.cells[td.cellIndex] : null;
        var lesson = th && th.id && th.id.indexOf("jd-lesson-") === 0 ? th.id.slice("jd-lesson-".length) : "";
        var enrollment = row ? row.getAttribute("data-jd-enrollment") || "" : "";
        if (!url || !offering || !lesson || !enrollment) return url;
        return url + (url.indexOf("?") >= 0 ? "&" : "?") +
            "jo=" + encodeURIComponent(offering) +
            "&jl=" + encodeURIComponent(lesson) +
            "&je=" + encodeURIComponent(enrollment);
    }

    function wire() {
        window.EMSDelegate.on("click", CELL, function (event, cell) {
            event.preventDefault();
            explain(cell);
        });
    }

    var api = {
        explain: explain,
        cellUrl: cellUrl,
        go: function (url) {
            window.location.assign(url);
        },
    };
    window.EMSJournalMarkLock = api;
    if (window.EMSReady && window.EMSDelegate) {
        window.EMSReady(function () {
            if (window.EMSReady.once) window.EMSReady.once("journal-mark-lock", wire);
            else wire();
        });
    }
})();
