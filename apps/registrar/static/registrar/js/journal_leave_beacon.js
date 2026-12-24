/* Səhifədən çıxılarkən cavabsız göndəriş — journal_grid_autosave.js-dən ƏVVƏL yüklənir (2026-12-24, ölçü büdcəsi).
   Brauzerin 64 KB həddi bir sorğuya yox, eyni anda yolda olanların CƏMİNƏ aiddir: əvvəl 50-lik hissələrin ikincisindən
   sonrakılar səssiz atılırdı. İndi gövdə yığcamdır (`URLSearchParams`), cəm sayılır; sığmayan xana seyfdə qalır və növbəti
   səhifədən gedir (journal_unsent.js), çox olanda isə brauzer çıxışdan əvvəl soruşur (`fits`). */
(function () {
    "use strict";

    var LIMIT = 60000;
    var CELLS = 25;
    var FITS = 130; // bir xana ≈ 350–450 bayt
    var used = 0;

    function push(url, body) {
        try {
            if (navigator.sendBeacon && navigator.sendBeacon(url, body)) return;
        } catch (e) { /* aşağıda fetch */ }
        if (!window.fetch) return;
        try {
            window.fetch(url, { method: "POST", body: body, credentials: "same-origin", keepalive: true }).catch(function () {});
        } catch (e) { /* seyf qalır */ }
    }

    // `build(part)` — hissənin `FormData`-sı; `sent(select)` — göndərilən hər xana üçün.
    function send(url, controls, build, sent) {
        for (var i = 0; i < controls.length; i += CELLS) {
            var part = controls.slice(i, i + CELLS);
            var body = new URLSearchParams();
            build(part).forEach(function (value, name) {
                body.append(name, value);
            });
            var size = body.toString().length;
            if (used + size > LIMIT) return;
            used += size;
            part.forEach(sent);
            push(url, body);
        }
    }

    window.EMSJournalBeacon = {
        send: send,
        fits: function (count) {
            return count <= FITS;
        },
        reset: function () {
            used = 0;
        },
    };
})();
