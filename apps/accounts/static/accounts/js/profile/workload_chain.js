/* =========================================================================
   Dərs yükü zənciri — YALNIZ Excel idxalının MULTIPART yüklənməsi (ekran 12).

   NİYƏ AYRI FAYL?
   ---------------
   Ortaq `teaching_office.js` formanı `application/x-www-form-urlencoded` kimi
   göndərir — fayl ondan KEÇMİR. Burada yalnız `[data-wl-upload]` forması
   `FormData` ilə göndərilir; uğurda panel yenilənir (server addım 2-ni
   render edir). Dialoq doldurma, səbəb sayğacı, fokus tələsi və digər JSON
   POST-lar ORTAQ qatda qalır və TƏKRARLANMIR.

   AJAX-SAFE: yalnız `EMSDelegate` (sənəd səviyyəli); `[data-wl-upload]`
   yoxdursa heç nə etmir.
   ========================================================================= */
(function (window, document) {
    "use strict";

    if (window.EMSWorkloadChain) {
        return;
    }

    function csrfToken(form) {
        var field = form && form.querySelector('input[name="csrfmiddlewaretoken"]');
        if (field && field.value) {
            return field.value;
        }
        field = document.querySelector('input[name="csrfmiddlewaretoken"]');
        return (field && field.value) || "";
    }

    function showError(form, message) {
        var box = form.querySelector("[data-ems-form-error]");
        if (box) {
            box.textContent = message || "";
            box.hidden = !message;
        }
    }

    function reload(section) {
        if (!window.EMSTeachingOffice) {
            window.location.reload();
            return;
        }
        window.EMSTeachingOffice.reload(section, window.EMSTeachingOffice.sectionUrl(section, {}));
    }

    window.EMSDelegate.on("submit", "form[data-wl-upload]", function (event, form) {
        event.preventDefault();
        var section = form.getAttribute("data-wl-section") || "workload-center";
        var submit = form.querySelector('[type="submit"]');
        var idleLabel = submit ? submit.textContent : "";
        if (submit) {
            submit.disabled = true;
            // 2026-10-23: «Dərs yükü faylı» yoxlaması uzun çəkir — düymə nə baş verdiyini göstərsin.
            if (submit.getAttribute("data-wl-busy-label")) {
                submit.textContent = submit.getAttribute("data-wl-busy-label");
            }
        }
        showError(form, "");

        // ⚠️ `FormData` ilə `Content-Type` BAŞLIĞI ƏLLƏ QOYULMUR — brauzer
        // multipart sərhədini özü yazır (əl ilə qoyulsa server faylı görmür).
        window.EMSCore.fetchJSON(form.getAttribute("action"), {
            method: "POST",
            body: new FormData(form),
            headers: { "X-CSRFToken": csrfToken(form) },
        })
            .then(function () {
                reload(section);
            })
            .catch(function (err) {
                var payload = err && err.payload;
                showError(form, (payload && payload.message) || "");
                if (submit) {
                    submit.disabled = false;
                    submit.textContent = idleLabel;
                }
            });
    });

    /* 2026-12-20: bir faylda bir neçə kafedra — `[data-wl-bulk-run]` paneli görünən kimi kafedraları BİR-BİR
       (hərəsi ayrıca sorğu) yoxladır / yazdırır, sonda bölməni yeniləyir. Xəta olsa növbə dayanır və «Davam et»
       düyməsi çıxır: vəziyyət serverdədir, səhifə bağlanıb açılsa da qaldığı yerdən davam edir. */
    function runBulk(panel) {
        var url = panel.getAttribute("data-wl-action-url");
        var bar = panel.querySelector("[data-wl-bulk-bar]");
        var count = panel.querySelector("[data-wl-bulk-count]");
        var current = panel.querySelector("[data-wl-bulk-current]");
        var retry = panel.querySelector("[data-wl-bulk-retry]");
        var body = new FormData();
        body.append("action", "load_bulk_step");
        showError(panel, "");
        if (retry) {
            retry.hidden = true;
        }
        window.EMSCore.fetchJSON(url, {
            method: "POST",
            body: body,
            headers: { "X-CSRFToken": csrfToken(panel) },
        })
            .then(function (data) {
                if (!panel.isConnected) {
                    return;
                }
                if (data.done) {
                    reload("workload-center");
                    return;
                }
                if (bar) {
                    bar.value = data.processed;
                }
                if (count) {
                    count.textContent = data.processed + " / " + data.total;
                }
                if (current) {
                    current.textContent = data.next || "";
                }
                runBulk(panel);
            })
            .catch(function (err) {
                var payload = err && err.payload;
                showError(panel, (payload && payload.message) || panel.getAttribute("data-wl-error") || "");
                if (retry) {
                    retry.hidden = false;
                }
            });
    }

    function startBulk() {
        var panel = document.querySelector("[data-wl-bulk-run]");
        if (panel && !panel.hasAttribute("data-wl-bulk-started")) {
            panel.setAttribute("data-wl-bulk-started", "1");
            runBulk(panel);
        }
    }

    window.EMSDelegate.on("click", "[data-wl-bulk-retry]", function (event, btn) {
        event.preventDefault();
        runBulk(btn.closest("[data-wl-bulk-run]"));
    });
    window.EMSReady(startBulk);

    window.EMSWorkloadChain = { version: 2 };
})(window, document);
