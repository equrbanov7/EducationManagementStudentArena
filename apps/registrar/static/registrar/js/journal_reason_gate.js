/* Köhnə dərsə qeyd: səbəb ƏVVƏL, qeyd SONRA (sahib 2026-12-24: «səbəb yazılmasa yazım olmasın — niyə saxlayırıq»).

   Səbəb tələb edən xanada (`th[data-jd-entry-reason]` — köhnə dərsin boş xanası; `[data-jd-reason]` — bağlı jurnal /
   kilidli xana; dolu xananın «—» edilməsi) müəllim dəyər seçəndə xana DƏRHAL əvvəlki dəyərinə qayıdır və səbəb
   pəncərəsi açılır: seçim nə göndərilir, nə qaralamaya düşür. Səbəb yazılanda seçilənlər xanalara qoyulur və adi
   avtomatik yazı ilə gedir; yazılmasa heç nə dəyişmir və bu açıq deyilir. Səbəb bu səhifədə bir dəfə yazılıbsa
   yenidən soruşulmur. Qapı yalnız UX-dir — server səbəbsiz yazını onsuz da qəbul etmir (journal_full_edit.js 409 yolu:
   səhifə açıq qalıb dərsin vaxtı keçəndə və bərpa olunan köhnə qaralamada işləyir). */
(function () {
    "use strict";

    var CELL = "form[data-jd-full-edit] select[data-jd-semselect]";
    var jobs = new WeakMap(); // form → səbəb gözləyən seçimlər

    function gate() {
        return window.EMSJournalFullEdit;
    }

    // Dəyişikliyi müəllim yox, səhifə özü edir: kilid geri qaytarır / brauzer nüsxəsi xanaya qoyulur.
    function automatic() {
        var lock = window.EMSJournalCellLock;
        var vault = window.EMSJournalVaultLink;
        return !!((lock && lock.reverting && lock.reverting()) || (vault && vault.placing && vault.placing()));
    }

    function needsReason(form, select, saved) {
        if (select.value === saved) return false;
        if (select.value === "" || select.closest("[data-jd-reason]")) return true;
        var head = document.getElementById("jd-lesson-" + select.getAttribute("data-lesson"));
        return saved === "" && !!head && head.hasAttribute("data-jd-entry-reason");
    }

    function put(select, value) {
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function toast(count) {
        var text = gate().message("refused").replace("{n}", String(count));
        if (text && window.EMSJournalCellLock) window.EMSJournalCellLock.toast(text);
    }

    function jobOf(form) {
        if (!jobs.has(form)) {
            var picked = [];
            jobs.set(form, {
                form: form,
                strict: true,
                add: function (select, value) {
                    picked = picked.filter(function (item) {
                        return item.select !== select;
                    });
                    picked.push({ select: select, value: value });
                },
                items: function () {
                    return picked;
                },
                confirm: function () {
                    picked.splice(0).forEach(function (item) {
                        if (form.contains(item.select) && !item.select.disabled) put(item.select, item.value);
                    });
                },
                discard: function (items) {
                    picked = [];
                    toast(items.length);
                },
            });
        }
        return jobs.get(form);
    }

    function guard(event) {
        var select = event.target;
        if (!gate() || !select || !select.matches || !select.matches(CELL) || automatic()) return;
        var form = select.closest("form");
        if (gate().reason(form)) return;
        var value = select.value;
        var saved = gate().saved(form, select);
        var job = jobOf(form);
        if (!needsReason(form, select, saved) || gate().busy(job)) return;
        event.stopImmediatePropagation();
        put(select, saved); // eyni dəyər — qapıdan keçir, xananın görünüşü də qayıdır
        job.add(select, value);
        gate().ask(job, gate().dates(job.items().map(function (item) {
            return item.select;
        })) || []);
    }

    if (!window.EMSReady) return;
    window.EMSReady(function () {
        window.EMSReady.once("journal-reason-gate", function () {
            window.addEventListener("change", guard, true); // xananın öz işləyicilərindən əvvəl
        });
    });
})();
